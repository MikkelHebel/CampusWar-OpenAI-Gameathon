import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from '../dist/server/index.js';
import {localDB} from '../tools/local-db.js';
import {deadline, EventGame} from '../src/event.js';
const session=crypto.randomUUID();
test('the Site serves all three original soundtrack files and the CampusWar branding',async()=>{
  for(const scene of ['lobby','map','results']){
    const name='campus-'+scene+'.mp3';
    const response=await worker.fetch(new Request('https://campus.test/'+name),{});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'audio/mpeg');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),await readFile(new URL('../public/'+name,import.meta.url)));
  }
  for(const name of ['campuswar-icon.png','campuswar-logo.png']){
    const response=await worker.fetch(new Request('https://campus.test/'+name),{});
    assert.equal(response.headers.get('content-type'),'image/png');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),await readFile(new URL('../design-review/branding/'+name,import.meta.url)));
  }
});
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
 const finalLobby=await worker.fetch(new Request('https://campus.test/api/live/lobby'),env).then(r=>r.json());
 assert.equal(finalLobby.closed,true);
 assert.deepEqual(finalLobby.scores,after.scores);
});

test('a first join reaching the database at cutoff leaves the final board empty',async t=>{
 const clock=t.mock.method(Date,'now',()=>deadline-1);
 const db=localDB();
 t.after(()=>db.close());
 const DB={
   prepare(sql){
     const statement=db.prepare(sql);
     if(!sql.startsWith('INSERT OR IGNORE INTO campus_event'))return statement;
     return {bind(...args){
       const query=statement.bind(...args);
       return {run(){
         clock.mock.mockImplementation(()=>deadline);
         return query.run();
       }};
     }};
   }
 };
 const joined=await req({DB},'late-player',[{type:'join',team:1}]);
 assert.equal(Date.now(),deadline);
 assert.equal(joined.closed,true);
 assert.equal(joined.error,'Match finished');
 assert.equal(joined.me,null);
 assert.equal(await db.prepare('SELECT revision FROM campus_event WHERE id=1').first(),undefined);
});

test('the front page is a lobby and both match URLs open a dedicated battlefield', async () => {
 const page=path=>worker.fetch(new Request('https://campus.test'+path),{}).then(r=>r.text());
 for(const path of ['/','/?world=classic','/index.html']){
   const lobby=await page(path);
   assert.match(lobby,/src="\/lobby.js"/);
   assert.match(lobby,/name="team"/);
   assert.doesNotMatch(lobby,/id="tutorialTab"/);
   assert.doesNotMatch(lobby,/id="welcome(?:Tutorial)?"/);
   assert.match(lobby,/<dialog id="enlist"/);
   assert.match(lobby,/id="standings-title">Territory standings/);
   assert.doesNotMatch(lobby,/id="(?:games-title|welcomeLogin|sign-in|game-(?:sunlit|classic))"|world=classic|Players online|Varsity League/i);
   const header=lobby.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0]??'';
   assert.match(header,/<[^>]*\bid="audio-controls"[^>]*>/);
   assert.doesNotMatch(lobby,/id="(?:browseLobbies|entryLink|connection)"|<footer\b/);
   assert.match(lobby,/href="\/clans"/);
   assert.doesNotMatch(lobby,/Build fort/);
   assert.doesNotMatch(lobby,/<canvas|src="\/site-client.js"/);
 }
 for(const path of ['/?world=default','/?world=default&practice=2','/sunlit','/battle']){
   const match=await page(path);
   assert.match(match,/<canvas id="atlas"/);
   assert.match(match,/href="\/game.css"/);
   assert.match(match,/src="\/site-client.js"/);
   assert.match(match,/<dialog id="supplyDraw"/);
   assert.match(match,/<aside id="command"/);
   assert.doesNotMatch(match,/id="(?:mapMenu|keyboardMenu|botCount)"/);
   assert.match(match,/<div id="mapAudio">\s*<div id="audio-controls"/);
   assert.equal(match.match(/id="audio-controls"/g)?.length,1);
   assert.doesNotMatch(match,/name="team"|src="\/lobby.js"/);
 }
 for(const asset of ['lobby.js','launch.js','lobby.css','site-client.js','game.css','tutorial.js','goose.svg','bear.svg','practice/practice.js']){
   assert.equal((await worker.fetch(new Request('https://campus.test/'+asset),{})).status,200,asset);
 }
 for(const logo of ['apple','nvidia','velocity']){
   const image=await worker.fetch(new Request('https://campus.test/company-'+logo+'.webp'),{});
   assert.equal(image.status,200,logo);
   assert.equal(image.headers.get('Content-Type'),'image/webp');
 }
});

test('the supply drop lab is served independently of the live match',async()=>{
 const response=await worker.fetch(new Request('https://campus.test/progression-lab.html'),{});
 assert.equal(response.status,200);
 assert.match(await response.text(),/Roll for a building/);
});

test('a fresh match seeds its animal outposts and leaves the previous edition intact',async t=>{
 t.mock.method(Date,'now',()=>deadline-60_000);
 const DB=localDB(),env={DB};
 t.after(()=>DB.close());
 const old=JSON.stringify({previousMatch:true});
 await DB.prepare('INSERT INTO sunlit_world (id,revision,state) VALUES (?,7,?)').bind('sunlit-quad-v2',old).run();
 const board=await worker.fetch(new Request('https://campus.test/api/sunlit'),env).then(r=>r.json());
 assert.equal(board.edition,'sunlit-quad-v3');
 assert.equal(board.outposts.length,15);
 assert.ok(board.outposts.every(bot=>bot.territory.length===1&&bot.territory[0]===bot.tile));
 assert.equal(board.me,null);
 const row=await DB.prepare('SELECT revision,state FROM sunlit_world WHERE id=?').bind('sunlit-quad-v2').first();
 assert.deepEqual({...row},{revision:7,state:old});
});
test('joining from the Sunlit lobby resumes the same match and campus', async t => {
 t.mock.method(Date,'now',()=>deadline-60000);
 const DB=localDB();t.after(()=>DB.close());const env={DB};
 const url='https://campus.test/api/sunlit';
 const spec=await worker.fetch(new Request('https://campus.test/sunlit-data/map.json'),env).then(r=>r.json());
 const first=await worker.fetch(new Request(url),env).then(r=>r.json());
 assert.equal(first.land,16543);
 assert.equal(atob(first.state).length,spec.width*spec.height);
 const lobby=await worker.fetch(new Request(url+'/lobby'),env).then(r=>r.json());
 assert.equal(lobby.land,first.land);assert.equal(lobby.authenticated,false);assert.equal(lobby.me,null);
 assert.equal(lobby.edition,spec.edition);assert.equal(lobby.state,undefined);
 const body=JSON.stringify({edition:spec.edition,session,seq:1,actions:[{type:'join',team:1}]});
 const headers={'oai-authenticated-user-id':'sunlit-player','content-type':'application/json'};
 const joined=await worker.fetch(new Request(url,{method:'POST',headers,body}),env).then(r=>r.json());
 assert.equal(joined.me.team,1);
 assert.equal(joined.edition,spec.edition);
 const resumed=await worker.fetch(new Request(url+'/lobby',{headers}),env).then(r=>r.json());
 assert.deepEqual(resumed.me,{team:1});assert.equal(resumed.authenticated,true);
 assert.equal((await worker.fetch(new Request(url+'/lobby',{method:'POST',headers,body}),env)).status,405);
 assert.equal((await req(env,'sunlit-player')).me,null);
});


test('Sunlit adds depots to an existing match and preserves its cooldowns', async t => {
 const now=deadline-60000;
 t.mock.method(Date,'now',()=>now);
 const DB=localDB();t.after(()=>DB.close());const env={DB};
 const get=path=>worker.fetch(new Request('https://campus.test'+path),env);
 const spec=await (await get('/sunlit-data/map.json')).json();
 const terrain=new Uint8Array(await (await get('/sunlit-data/terrain.bin')).arrayBuffer());
 const previous=new EventGame(spec,terrain,now);
 const layout=previous.depots.map(depot=>depot.tile);
 assert.equal(layout.length,94);
 assert.deepEqual(layout.slice(0,spec.depots.length),spec.depots);
 previous.act('player','Player',{type:'join',team:1},now);
 previous.act('player','Player',{type:'click',tile:previous.depots[0].tile},now);
 assert.ok(previous.depots[0].ready>now);
 const saved=previous.save();
 saved.depots=saved.depots.slice(0,spec.depots.length);
 await DB.prepare('INSERT INTO sunlit_world (id,revision,state) VALUES (?,1,?)')
   .bind(spec.edition,JSON.stringify(saved)).run();

 const restored=await (await get('/api/sunlit')).json();
 assert.equal(restored.state,saved.board);
 assert.deepEqual(restored.depots.map(depot=>depot.tile),layout);
 assert.deepEqual(restored.depots.slice(0,saved.depots.length),saved.depots);
 assert.ok(restored.depots.slice(saved.depots.length).every(depot=>depot.ready===0));
});


test('geographic Sunlit keeps mainland landmarks and persists a building’s highest rarity', async () => {
 const origin='https://campus.test/sunlit-data/';
 const spec=await worker.fetch(new Request(origin+'map.json'),{}).then(r=>r.json());
 const terrain=new Uint8Array(await worker.fetch(new Request(origin+'terrain.bin'),{}).then(r=>r.arrayBuffer()));
 const now=deadline-60000, game=new EventGame(spec,terrain,now);
 assert.deepEqual(spec.buildingKinds,['Factory','Hospital','Missile Silo']);
 assert.equal(game.world.land,16543);
 const land=new Set([spec.homes[0]]);
 for(const tile of land){
   for(const neighbor of game.world.grid.neighbors(tile))if(game.world.grid.playable(neighbor))land.add(neighbor);
 }
 assert.equal(land.size,15000);
 assert.equal(new Set(spec.landmarks.filter(landmark=>!landmark.logo).map(landmark=>landmark.tile)).size,12);
 assert.ok(spec.landmarks.every(landmark=>land.has(landmark.tile)));
 const id='test-player', tile=spec.homes[0];
 assert.equal(game.act(id,'Player',{type:'join',team:1},now),'');
 game.people[id].crates.push(2,4,1);
 game.people[id].money=25;
 assert.ok(game.act(id,'Player',{type:'build',tile,kind:'Gift'},now));
 assert.equal(game.people[id].crates.length,3);
 assert.equal(game.act(id,'Player',{type:'build',tile,kind:'Hospital'},now),'');
 assert.equal(game.buildings[tile].rarity,0);
 for(const tier of [2,4]){
  assert.equal(game.act(id,'Player',{type:'open-crate',tier},now),'');
  const draw=game.people[id].crateDraw;
  assert.equal(game.act(id,'Player',{type:'choose-blueprint',draw:draw.id,kind:'Hospital'},now),'');
  assert.equal(game.act(id,'Player',{type:'upgrade',tile,blueprint:draw.id},now),'');
 }
 const restored=new EventGame(spec,terrain,now,game.save());
 assert.equal(restored.buildings[tile].rarity,4);
 assert.equal(restored.buildings[tile].level,21);
});

test('ships can land in Greenland and continue expanding across the island', async () => {
 const origin='https://campus.test/sunlit-data/';
 const spec=await worker.fetch(new Request(origin+'map.json'),{}).then(r=>r.json());
 const terrain=new Uint8Array(await worker.fetch(new Request(origin+'terrain.bin'),{}).then(r=>r.arrayBuffer()));
 const now=deadline-14_000;
 const game=new EventGame(spec,terrain,now);
 const {grid}=game.world;
 const [column,row]=spec.labels.find(label=>label.name==='Greenland').anchor.map(Math.floor);
 const interior=row*spec.width+column;
 const island=new Set([interior]);
 for(const tile of island){
   for(const neighbor of grid.neighbors(tile))if(grid.playable(neighbor))island.add(neighbor);
 }
 assert.equal(island.size,1543);
 assert.ok(spec.homes.every(tile=>!island.has(tile)));
 const landing=Math.max(...island);
 assert.ok(grid.neighbors(landing).some(tile=>terrain[tile]===0));
 const inland=grid.neighbors(landing).find(tile=>island.has(tile));
 const id='sailor';
 assert.equal(game.act(id,'Sailor',{type:'join',team:2},now),'');
 assert.match(game.act(id,'Sailor',{type:'click',tile:inland},now),/reachable/);
 assert.match(game.act(id,'Sailor',{type:'sail',tile:interior},now),/neutral coastal tile/);
 const scenery=terrain.indexOf(0x9f);
 assert.ok(scenery>=0);
 assert.equal(grid.playable(scenery),false);
 assert.ok(game.act(id,'Sailor',{type:'sail',tile:scenery},now));
 assert.ok(game.world.waterDistance(2,landing)>0);
 assert.equal(game.act(id,'Sailor',{type:'sail',tile:landing},now),'');
 assert.equal(grid.owner(landing),0);
 const arrival=game.people[id].claim.next;
 const restored=new EventGame(spec,terrain,arrival,game.save());
 restored.tick(arrival);
 assert.equal(restored.world.grid.owner(landing),2);
 assert.equal(restored.act(id,'Sailor',{type:'click',tile:inland},arrival),'');
 restored.tick(arrival+400);
 assert.equal(restored.world.grid.owner(inland),2);
});

test('clans use the existing school rows, access policies, colors and profile names', async t => {
 const DB=localDB();t.after(()=>DB.close());
 const call=async (path, id, body) => {
   const headers=new Headers();
   if(id) headers.set('oai-authenticated-user-id',id);
   if(body) headers.set('content-type','application/json');
   const response=await worker.fetch(new Request('https://campus.test/api/'+path,{
     headers, method:body?'POST':'GET', body:body&&JSON.stringify(body)
   }),{DB});
   return { status:response.status, data:await response.json() };
 };
 assert.equal((await call('groups')).status,401);
 assert.equal((await call('profile')).status,401);
 const schoolRows=(await call('groups','owner')).data.groups;
 assert.deepEqual(schoolRows.map(({name,color})=>[name,color]),[['Berkeley','#002676'],['Waterloo','#ffd54f']]);

 const created=await call('groups','owner',{
   action:'create',kind:'clan',name:'Night Shift',description:'Campus team',
   category:'Competitive',joinPolicy:'invite',color:'#443399'
 });
 assert.equal(created.status,201);
 const id=created.data.id;
 assert.equal((await call('groups','visitor',{action:'join',id})).status,403);
 const { code }=(await call('groups','owner',{action:'invite',id})).data;
 assert.equal((await call('groups','visitor',{action:'join',id,code})).status,200);
 assert.equal((await call('profile','visitor',{name:'Campus Fox'})).status,200);
 assert.equal((await call('profile','visitor',{name:'Other Fox'})).status,429);
 assert.equal((await call('groups','visitor',{action:'color',id,color:'#ffffff'})).status,403);
 assert.equal((await call('groups','owner',{action:'color',id,color:'#552299'})).status,200);
 const memberView=(await call('groups','visitor')).data.groups[0];
 assert.equal(memberView.id,id);
 assert.equal(memberView.count,2);
 assert.equal(memberView.color,'#552299');
 assert.ok(memberView.members.some(member=>member.isYou&&member.display_name==='Campus Fox'));
 assert.equal((await call('groups','owner',{action:'leave',id})).status,200);
 assert.equal((await call('groups','visitor')).data.groups[0].isOwner,1);
});

test('a browser guest keeps their match, profile and clan on reload', async t => {
 const DB=localDB();t.after(()=>DB.close());
 t.mock.method(Date,'now',()=>deadline-60_000);
 const origin='https://campus.test';
 const fetchPage=(path, init)=>worker.fetch(new Request(origin+path,init),{DB});
 const page=await fetchPage('/');
 const cookie=page.headers.get('set-cookie').split(';')[0];
 const call=(path,body,sessionCookie=cookie)=>fetchPage('/api/'+path,{
   method:body?'POST':'GET',
   headers:{cookie:sessionCookie,'content-type':'application/json'},
   body:body&&JSON.stringify(body)
 });
 assert.equal((await fetchPage('/clans',{headers:{cookie}})).headers.get('set-cookie'),null);
 assert.match((await fetchPage('/battle')).headers.get('set-cookie'),/^__Host-CampusWarGuest=/);
 const move={session,seq:1,actions:[{type:'join',team:2}]};
 for(const [path,body] of [['live',move],['profile',{name:'Guest Fox'}],['groups',{action:'join'}],['onboarding',{team:2}]]){
   assert.equal((await call(path,body,'')).status,401);
 }
 assert.equal((await (await call('onboarding',{team:2})).json()).team,2);
 assert.equal((await (await call('live',move)).json()).me.team,2);
 assert.equal((await (await call('live/lobby')).json()).me.team,2);
 const named=await (await call('profile',{name:'Guest Fox'})).json();
 assert.equal(named.authenticated,false);assert.equal(named.name,'Guest Fox');
 const clans=await (await call('groups')).json();
 assert.equal((await call('groups',{action:'join',id:clans.groups[0].id})).status,200);
 assert.ok((await (await call('groups')).json()).groups[0].members.some(member=>member.display_name==='Guest Fox'&&member.isYou));
 const other=(await fetchPage('/')).headers.get('set-cookie').split(';')[0];
 assert.equal((await (await call('live/lobby',null,other)).json()).me,null);
});

test('welcome is offered once per account and one campus applies across both maps', async t=>{
 t.mock.method(Date,'now',()=>deadline-60000);
 const DB=localDB();t.after(()=>DB.close());const env={DB};
 const headers={'oai-authenticated-user-id':'one-campus','content-type':'application/json'};
 const post=async(path,data)=>worker.fetch(new Request('https://campus.test'+path,{method:'POST',headers,body:JSON.stringify(data)}),env).then(r=>r.json());
 const offers=await Promise.all([post('/api/onboarding',{welcome:true}),post('/api/onboarding',{welcome:true})]);
 assert.equal(offers.filter(x=>x.first).length,1);
 assert.equal((await post('/api/onboarding',{team:2})).team,2);
 assert.equal((await post('/api/onboarding',{team:1})).team,2);
 for(const path of ['/api/live','/api/sunlit']){
  const lobby=await worker.fetch(new Request('https://campus.test'+path+'/lobby',{headers}),env).then(r=>r.json());
  assert.equal(lobby.campus,2);
  const join=team=>post(path,{edition:lobby.edition,session,seq:team,actions:[{type:'join',team}]});
  assert.equal((await join(1)).error,'Your campus is already set');
  assert.equal((await join(2)).me.team,2);
 }
});

test('Sunlit technology objectives award 8 points each to the campus holding their tiles', async () => {
 const url='https://campus.test/sunlit-data/';
 const spec=await worker.fetch(new Request(url+'map.json'),{}).then(r=>r.json());
 const terrain=new Uint8Array(await worker.fetch(new Request(url+'terrain.bin'),{}).then(r=>r.arrayBuffer()));
 const companies=spec.landmarks.filter(landmark=>landmark.logo);
 assert.deepEqual(companies.map(({logo,points})=>[logo,points]),[['apple',8],['nvidia',8],['velocity',8]]);
 const tiles=new Set(companies.map(company=>company.tile));
 const now=deadline-60000;
 const game=new EventGame(spec,terrain,now);
 for(const tile of tiles){
   assert.ok(game.world.grid.playable(tile));
   assert.ok(!spec.homes.includes(tile));
   assert.ok(!spec.depots.includes(tile));
   const owner=game.world.grid.owner(tile);
   if(owner)game.world.counts[owner]--;
   game.world.grid.setOwner(tile,0);
 }
 const neutral=game.territoryScores();
 for(const tile of tiles){
   game.world.grid.setOwner(tile,1);
   game.world.counts[1]++;
 }
 assert.deepEqual(game.territoryScores(),[0,neutral[1]+tiles.size+24,neutral[2]]);
 for(const tile of tiles){
   game.world.grid.setOwner(tile,2);
   game.world.counts[1]--;
   game.world.counts[2]++;
 }
 assert.deepEqual(game.territoryScores(),[0,neutral[1],neutral[2]+tiles.size+24]);
});
