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

test('front page launches a separate 15,000-tile Sunlit event', async t => {
 t.mock.method(Date,'now',()=>deadline-60000);
 const DB=localDB();t.after(()=>DB.close());const env={DB};
 const root=await worker.fetch(new Request('https://campus.test/'),env);
 assert.match(await root.text(),/href="\/sunlit">Start Sunlit Quad/);
 const page=await worker.fetch(new Request('https://campus.test/sunlit'),env);
 assert.equal(page.status,200);
 const url='https://campus.test/api/sunlit';
 const spec=await worker.fetch(new Request('https://campus.test/sunlit-data/map.json'),env).then(r=>r.json());
 const first=await worker.fetch(new Request(url),env).then(r=>r.json());
 assert.equal(first.land,15000);
 assert.equal(atob(first.state).length,spec.width*spec.height);
 const body=JSON.stringify({edition:spec.edition,session,seq:1,actions:[{type:'join',team:1}]});
 const headers={'oai-authenticated-user-id':'sunlit-player','content-type':'application/json'};
 const joined=await worker.fetch(new Request(url,{method:'POST',headers,body}),env).then(r=>r.json());
 assert.equal(joined.me.team,1);
 assert.equal(joined.edition,spec.edition);
 assert.equal((await req(env,'sunlit-player')).me,null);
});
