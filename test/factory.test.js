import test from 'node:test';
import assert from 'node:assert/strict';
import { EventGame, deadline } from '../src/event.js';

const start = deadline - 60_000;
const spec = { width: 160, height: 20, homes: [805, 920], landmarks: [] };
const terrain = new Uint8Array(spec.width * spec.height).fill(128);

function fixture(tier = 0) {
  const game = new EventGame(spec, terrain, start);
  for (const team of [1, 2]) {
    for (let i = 0; i < 3; i++) {
      game.act(team + '-' + i, 'Player', { type: 'join', team }, start);
    }
  }
  const id = '1-0';
  const player = game.people[id];
  const tile = spec.homes[0] + 1;
  player.soldiers=0;
  player.crates.push(tier);
  assert.equal(game.act(id, 'Player', { type: 'build', kind: 'Factory', tile }, start), '');
  return { game, player, id, tile };
}

function neutralFront(game) {
  const grid = game.world.grid;
  for (let t = 0; t < grid.state.length; t++) {
    if (grid.owner(t) === 0 && game.world.hasNeighbor(t, 1) && !game.depots.some(d => d.tile === t)) return t;
  }
  assert.fail('Fixture has no neutral frontier');
}

test('factory production follows elapsed whole seconds under uneven polling and a saved-game reload', () => {
  const { game, player, id } = fixture(2);
  game.tick(start + 1400);
  assert.equal(player.soldiers, 4);
  const resumed = new EventGame(spec, terrain, start + 2200, game.save());
  resumed.tick(start + 2200);
  assert.equal(resumed.people[id].soldiers, 8);
  resumed.tick(start + 4999);
  assert.equal(resumed.people[id].soldiers, 16);
  resumed.tick(start + 5000);
  assert.equal(resumed.people[id].soldiers, 20);
  resumed.tick(deadline);
  assert.equal(resumed.people[id].soldiers, 20);
});

test('rare factory boosts successive clicks without a cooldown, using only the soldiers actually needed', () => {
  const { game, id, player } = fixture(2);
  player.soldiers = 18;
  for (const [gained, remaining] of [[12, 6], [6, 0], [0, 0]]) {
    const before = game.world.counts[1];
    game.act(id, 'Player', { type: 'click', tile: neutralFront(game) }, start);
    assert.equal(game.world.counts[1] - before, gained);
    assert.equal(player.soldiers, remaining);
  }
});

test('a player receives a depot reward found along a neutral area route', () => {
  const { game, id, player } = fixture();
  const grid = game.world.grid;
  const target = neutralFront(game);
  player.soldiers=8;
  const route = Array.from({length:7}, (_, i) => target - i * spec.width);
  const depotTile = route.find(tile => grid.playable(tile) && tile !== target && !grid.owner(tile));
  assert.ok(Number.isInteger(depotTile));
  game.depots = [{tile:depotTile, ready:0}];
  game.act(id, 'Player', {type:'click',tile:target}, start);
  assert.equal(grid.owner(depotTile), 1);
  assert.equal(player.soldiers, 0);
  assert.equal(player.crates.length, 1);
  assert.ok(game.depots[0].ready > start);
});

test('upgrades increase output and click power; loss of the factory suspends both until recapture', () => {
  const { game, id, player, tile } = fixture();
  player.crates.push(1);
  assert.equal(game.act(id, 'Player', {type:'upgrade',tile},start),'');
  game.tick(start + 1000);
  assert.equal(player.soldiers, 3);
  // Stage a loss of ownership with the contested factory still on the board.
  const setOwner = team => {
    game.world.counts[game.world.grid.owner(tile)]--;
    game.world.grid.setOwner(tile, team);
    game.world.counts[team]++;
  };
  setOwner(2);
  game.tick(start + 2000);
  assert.equal(player.soldiers, 3);
  game.act(id, 'Player', {type:'click',tile:neutralFront(game)},start + 2000);
  assert.equal(player.soldiers, 0);
  setOwner(1);
  game.tick(start + 3000);
  assert.equal(player.soldiers, 3);
  game.act(id, 'Player', {type:'click',tile:neutralFront(game)},start + 3000);
  assert.equal(player.soldiers, 0);
  game.act(id, 'Player', {type:'click',tile:spec.homes[1]},start + 3000);
  assert.equal(player.soldiers, 0);
});

test('soldiers finish the clicked enemy tile first and collect a depot reached during the same expansion', () => {
  const { game, player, id } = fixture(2);
  const grid = game.world.grid;
  const target = neutralFront(game);
  grid.setOwner(target, 2);
  game.world.counts[2]++;
  const depotTile = grid.neighbors(target).find(n => grid.playable(n) && !grid.owner(n));
  assert.ok(Number.isInteger(depotTile));
  game.depots = [{tile:depotTile, ready:0}];
  player.soldiers = 4;
  game.act(id, 'Player', {type:'click',tile:target}, start);
  assert.equal(grid.owner(target), 1);
  assert.equal(grid.owner(depotTile), 1);
  assert.equal(player.soldiers, 0);
  assert.equal(player.crates.length, 1);
  assert.ok(game.depots[0].ready > start);
});
