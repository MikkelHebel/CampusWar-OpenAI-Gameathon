import test from 'node:test';
import assert from 'node:assert/strict';
import {matchEffects} from '../public/game-audio.js';

test('effects wait for audio activation, play once on local settlement and ignore other players', async () => {
  const played = [];
  const confirm = matchEffects(effects => played.push(effects));
  const action = {type:'click',tile:12};
  let activate;
  const unlocked = new Promise(resolve => { activate = resolve; });
  const pending = confirm(['landmark'], [action], unlocked);
  await confirm(['landmark'], [action], unlocked);
  await confirm(['capture'], []);
  assert.deepEqual(played, []);
  activate();
  await pending;
  const build = {type:'build',kind:'Factory'};
  await confirm(['build-factory'], [build]);
  await confirm([null], [{type:'click'}]);
  assert.deepEqual(played, [['landmark'], ['build-factory']]);
});
