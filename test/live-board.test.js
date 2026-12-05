import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveBoard } from '../public/live-board.js';
import { World } from '../src/world.js';
import { GuestPractice } from '../src/practice.js';

const click = tile => ({type:'click', tile});
const claims = (first, last, owner = 1) =>
  Array.from({length:last - first + 1}, (_, offset) => [first + offset, owner]);

function fixture() {
  const spec = {width:64, height:1, homes:[0,63]};
  const terrain = new Uint8Array(spec.width).fill(128);
  const display = new Uint8Array(spec.width);
  const initial = Uint8Array.from(display);
  initial[0] = 1;
  initial[63] = 2;
  let predictions = 0;
  class TrackedWorld extends World {
    captureArea(...args) {
      predictions++;
      return super.captureArea(...args);
    }
  }
  const board = new LiveBoard(spec, terrain, display, TrackedWorld);
  return {board, display, initial, calls:() => predictions};
}

test('the first authoritative snapshot loads in place and repeat clicks predict up to eight more tiles', () => {
  const {board, display, initial} = fixture();
  assert.equal(board.predict(click(51), 1), false);
  assert.equal(board.applyFrame({state:Buffer.from(initial).toString('base64'), me:{team:1,soldiers:24,expansionLimit:8}}), true);
  assert.deepEqual(display, initial);
  const first = click(51);
  const second = click(51);
  assert.equal(board.predict(first, 1), true);
  assert.equal(board.predict(first, 1), false);
  assert.equal(board.predict(second, 1), true);
  assert.ok(display.subarray(1,17).every(owner => owner === 1));
  assert.equal(display[17], 0);

  assert.equal(board.applyFrame({tiles:claims(1,8)}, [first]), false);
  assert.ok(display.subarray(9,17).every(owner => owner === 1));
  assert.equal(board.applyFrame({}, [second]), true);
  assert.ok(display.subarray(1,9).every(owner => owner === 1));
  assert.ok(display.subarray(9,17).every(owner => owner === 0));
  assert.equal(board.applyFrame({}, [first,second]), false);
});

test('a competing authoritative claim wins and invalidates the disconnected path', () => {
  const {board, display, initial} = fixture();
  board.applyFrame({state:initial, me:{team:1,soldiers:24,expansionLimit:8}});
  const first = click(51);
  const second = click(50);
  board.predict(first, 1);
  board.predict(second, 1);

  assert.equal(board.applyFrame({tiles:[[4,6]]}), true);
  assert.equal(display[4], 6);
  assert.ok(display.subarray(5,17).every(owner => owner === 0));
  assert.ok(display.subarray(1,4).every(owner => owner === 0));
  assert.equal(board.predict(click(4),1), false);
  assert.equal(board.predict({type:'launch', tile:4}, 1), false);
});

test('if an earlier click is rejected, a queued click can only advance from the confirmed front', () => {
  const {board, display, initial} = fixture();
  board.applyFrame({state:initial, me:{team:1,soldiers:24,expansionLimit:8}});
  const first = click(48);
  const second = click(48);
  board.predict(first, 1);
  board.predict(second, 1);
  assert.equal(board.applyFrame({}, [first]), true);
  assert.ok(display.subarray(1,9).every(owner => owner === 1));
  assert.ok(display.subarray(9,17).every(owner => owner === 0));
  assert.equal(board.applyFrame({tiles:claims(1,8)}, [second]), false);
});

test('an unrelated delta patches packed state without replaying pending claims', () => {
  const {board, display, initial, calls} = fixture();
  board.applyFrame({state:initial, me:{team:1,soldiers:24,expansionLimit:8}});
  const move = click(45);
  board.predict(move, 1);
  assert.equal(calls(), 1);
  assert.equal(board.applyFrame({tiles:[[58,10],[1,1]]}), true);
  assert.equal(calls(), 1);
  assert.equal(display[58], 10);
  assert.equal(display[8], 1);
  assert.equal(board.applyFrame({tiles:[[58,10]]}), false);
});

test('a reconnect snapshot or intervening rebase cannot replay an already observed click', () => {
  const {board, display, initial} = fixture();
  board.applyFrame({state:initial, me:{team:1,soldiers:24,expansionLimit:8}});
  const first = click(52);
  board.predict(first, 1);
  board.applyFrame({tiles:claims(1,8)});
  const snapshot = initial.slice();
  snapshot.fill(1,1,9);
  board.applyFrame({state:snapshot, me:{team:1,soldiers:24,expansionLimit:8}});
  assert.deepEqual(display,snapshot);
  assert.equal(board.applyFrame({}, [first]), false);
  assert.equal(board.predict(click(52),1), true);
  assert.equal(display[16], 1);
  assert.equal(display[17], 0);
});

test('membership loss and closure clear local guesses and reject late predictions', () => {
  const {board, display, initial} = fixture();
  board.applyFrame({state:initial, me:{team:1,soldiers:24,expansionLimit:8}});
  board.predict(click(52), 1);
  assert.equal(board.applyFrame({me:null}), true);
  assert.deepEqual(display,initial);
  assert.equal(board.predict(click(52), 1), false);

  board.applyFrame({me:{team:2,soldiers:24,expansionLimit:8}});
  assert.equal(board.predict(click(10),2), true);
  assert.equal(display[55], 2);
  assert.equal(board.applyFrame({closed:true}), true);
  assert.deepEqual(display,initial);
  assert.equal(board.predict(click(12),2), false);
});

test('guest practice paints a snapshot once, then only changed tiles for claims and silo launches', () => {
  const spec = {width:80, height:1, homes:[0,79], depots:[], landmarks:[]};
  const terrain = new Uint8Array(80).fill(128);
  const display = new Uint8Array(80);
  const board = new LiveBoard(spec, terrain, display, World);
  const practice = new GuestPractice(spec, terrain);
  board.applyFrame(practice.update([{type:'join',team:1}]));
  assert.equal(display[79], 2);
  const claim = practice.update([click(34)]);
  assert.equal(claim.state, undefined);
  assert.equal(claim.tiles.length, 8);
  assert.deepEqual(claim.cues, ['capture']);
  board.applyFrame(claim);
  practice.game.people.guest.crates.push(0);
  const build = practice.update([{type:'build',tile:1,kind:'Missile Silo'}]);
  assert.equal(build.error, '');
  assert.deepEqual(build.cues, ['build']);
  const launch = practice.update([{type:'launch',from:1,tile:72}]);
  assert.equal(launch.error, '');
  assert.deepEqual(launch.cues, ['launch']);
  assert.equal(launch.tiles.length, 3);
  board.applyFrame(launch);
  assert.equal(Buffer.from(display).toString('base64'), practice.game.save().board);
});

test('rapid clicks reserve the available soldiers before confirmation', () => {
  const {board,display,initial}=fixture();
  board.applyFrame({state:initial,me:{team:1,soldiers:10,expansionLimit:8}});
  assert.equal(board.predict(click(40),1),true);
  assert.equal(board.predict(click(40),1),true);
  assert.equal(board.predict(click(40),1),false);
  assert.equal(display.filter(owner=>owner===1).length,11);
});
