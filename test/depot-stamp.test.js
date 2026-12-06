import assert from 'node:assert/strict';
import { test } from 'node:test';
import { depotRefillProgress } from '../public/depot-stamp.js';

test('the depot ring tracks both cooldowns and disappears at the ready time', () => {
  const started = 100_000;
  for (const duration of [15_000, 30_000]) {
    const depot = { started, ready: started + duration };
    assert.equal(depotRefillProgress(depot, started - 100), 0);
    assert.equal(depotRefillProgress(depot, started), 0);
    assert.equal(depotRefillProgress(depot, started + duration / 2), .5);
    assert.equal(depotRefillProgress(depot, depot.ready), 1);
    assert.equal(depotRefillProgress(depot, depot.ready + 100), 1);
  }
  assert.equal(depotRefillProgress({ started: 0, ready: 0 }, 500), 1);
});
