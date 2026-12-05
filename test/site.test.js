import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {localDB} from '../tools/local-db.js';
import {deadline} from '../src/event.js';
const session=crypto.randomUUID();
function req(env,id,actions,seq=1){
 const headers={'oai-authenticated-user-id':id,'content-type':'application/json'};
 const init=actions?{method:'POST',headers,body:JSON.stringify({session,seq,actions})}:{headers};
 return worker.fetch(new Request('https://campus.test/api/live',init),env).then(r=>r.json());
}
test('Site persists one board across players and reloads, deduplicates retries, freezes at cutoff',async t=>{
 t.mock.method(Date,'now',()=>deadline-60000);
 const DB=localDB();t.after(()=>DB.close());const env={DB};
 const [a,b]=await Promise.all([req(env,'a',[{type:'join',team:1}]),req(env,'b',[{type:'join',team:2}])]);
 assert.equal(a.me.team,1);assert.equal(b.me.team,2);
 const moves=[5080,5081,a.depots[0].tile].map(tile=>({type:'click',tile}));
 const s=await req(env,'a',moves,2),retry=await req(env,'a',moves,2);
 assert.deepEqual(retry.me,s.me);assert.equal(retry.state,s.state);
 assert.ok(s.me.crates.length);assert.equal((await req(env,'b')).state,s.state);
 const build=await req(env,'a',[{type:'build',tile:5239,kind:'Factory'}],3);
 assert.equal(build.buildings[0].kind,'Factory');assert.equal((await req(env,'b')).buildings[0].mine,false);
 Date.now.mock.mockImplementation(()=>deadline);
 const after=await req(env,'b',[{type:'click',tile:7075}],2);
 assert.equal(after.closed,true);assert.deepEqual(after.scores,build.scores);assert.equal(after.state,build.state);
 assert.equal((await req(env,'c',[{type:'join',team:1}])).me,null);
 const root=await worker.fetch(new Request('https://campus.test/'),env);
 assert.match(await root.text(),/src="\/site-client.js"/);
});
