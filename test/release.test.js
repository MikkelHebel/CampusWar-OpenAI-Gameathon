import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {matchesLive} from '../tools/check-live.mjs';
import worker from '../dist/server/index.js';

test('public release endpoint identifies the main checkout included in the build',async()=>{
  const response=await worker.fetch(new Request('https://site.test/release.json'),{});
  const data=await response.json();
  const expected=existsSync('SOURCE_COMMIT')?readFileSync('SOURCE_COMMIT','utf8').trim():execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  assert.equal(data.commit,expected);
  assert.match(data.digest,/^[a-f0-9]{64}$/);
  assert.equal(data.application,'CampusWar');
});

test('deployment records require the same revision, digest and a public working game',async()=>{
  const release={application:'CampusWar',commit:'a'.repeat(40),digest:'1'.repeat(64)};
  const verify=(metadata,game)=>matchesLive('https://example.chatgpt.site',release,async url=>
    Response.json(url.pathname==='/release.json'?metadata:game));
  const live={state:'AQID',scores:[0,1,2]};
  assert.equal(await verify(release,live),true);
  assert.equal(await verify({...release,commit:'b'.repeat(40)},live),false);
  assert.equal(await verify({...release,digest:'2'.repeat(64)},live),false);
  assert.equal(await verify(release,{error:'Sign in first'}),false);
});
