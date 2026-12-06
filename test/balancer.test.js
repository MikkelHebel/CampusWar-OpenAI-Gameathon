import test from 'node:test';
import assert from 'node:assert/strict';
import { EventGame, deadline } from '../src/event.js';
import { eventView } from '../src/event-view.js';
import { balancerActorId } from '../src/balancer-moves.js';

const start = deadline - 240_000;
const spec = {width: 130, height: 1, homes: [0,129], depots: [23,106], landmarks: []};
const terrain = new Uint8Array(spec.width).fill(128);
const join = (game, id, team) => game.act(id, id, {type:'join',team}, start);

test('both directors reach a depot on starter soldiers and fund production through normal orders', () => {
  const game = new EventGame(spec, terrain, start);
  const firstFunds = new Set();
  const act = game.act.bind(game);
  game.act = (id, name, order, now) => {
    const player = game.people[id];
    const soldiers = player?.soldiers, own = game.world.counts[order.team ?? player?.team];
    const result = act(id, name, order, now);
    if (order.type === 'click') {
      assert.ok(soldiers - player.soldiers >= game.world.counts[player.team] - own);
      if (player.crates.length) firstFunds.add(id);
    }
    return result;
  };
  for (let second = 1; second <= 70; second++) game.tick(start + second * 1000);
  for (const team of [1,2]) {
    const id = balancerActorId(team);
    assert.ok(firstFunds.has(id));
    assert.ok(Object.values(game.buildings).some(b => b.kind === 'Factory' && b.player === id));
    assert.ok(game.world.counts[team] > 28);
  }
  join(game, 'guest', 1);
  const frame = eventView(game, undefined, 'guest', start + 70_000);
  assert.ok(!JSON.stringify(frame).includes('@balancer/'));
  assert.deepEqual(game.online(start + 70_000), [0,0,0]);
});

test('the director protects every tile actually changed by a distant order after reload', () => {
  const game = new EventGame(spec, terrain, start);
  join(game, 'guest', 1);
  game.act('guest','Guest',{type:'click',tile:90},start);
  const reloaded = new EventGame(spec, terrain, start, JSON.parse(JSON.stringify(game.save())));
  const plan = reloaded.botPlan(start+1000);
  assert.deepEqual([...plan.humans[1].protected].sort((a,b)=>a-b), [12,13,14,15,16,17,18,19]);
  assert.ok(!plan.humans[1].protected.has(90));
  for(let seconds=1; seconds<12; seconds++) reloaded.tick(start+seconds*1000);
  for(let tile=12; tile<=19; tile++) assert.equal(reloaded.world.packed(tile),1);
});

test('both directors leave the closing fifteen seconds to players', () => {
  const game = new EventGame(spec, terrain, deadline-16_000);
  const original = game.save().board;
  game.tick(deadline-15_000);
  assert.equal(game.save().board,original);
  assert.deepEqual(game.botPlan(deadline-15_000).counts,[0,0,0]);
  assert.deepEqual(Object.keys(game.people),[]);
});
