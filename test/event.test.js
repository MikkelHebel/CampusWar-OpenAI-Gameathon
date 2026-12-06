import test from 'node:test';
import assert from 'node:assert/strict';
import { EventGame, buildingPrices, deadline } from '../src/event.js';
import fs from 'node:fs';
const spec=JSON.parse(fs.readFileSync(new URL('../public/map.json',import.meta.url)));
const tiles=fs.readFileSync(new URL('../public/terrain.bin',import.meta.url));
const start=deadline-100000;
const timedLane={width:80,height:1,homes:[0,79],depots:[13],landmarks:[],claimMode:'timed'};
const timedTerrain=new Uint8Array(timedLane.width).fill(128);

test('depot count scales with playable land on the same size grid',()=>{
 const map={width:200,height:120,homes:[201,397],landmarks:[{tile:500}],depots:[601,797]};
 const reserved=new Set([...map.homes,map.landmarks[0].tile]);
 for(const [land,expected] of [[10000,57],[15000,85],[20000,113]]){
  const terrain=new Uint8Array(map.width*map.height).fill(128,0,land);
  const game=new EventGame(map,terrain,start);
  const locations=game.depots.map(depot=>depot.tile);
  assert.equal(game.world.land,land);
  assert.equal(locations.length,expected);
  assert.equal(new Set(locations).size,expected);
  assert.deepEqual(locations.slice(0,map.depots.length),map.depots);
  assert.ok(locations.every(tile=>game.world.grid.playable(tile)&&!reserved.has(tile)));
 }
});

test('timed expansion spends per tile, survives reload, and stops when soldiers run out',()=>{
 const game=new EventGame(timedLane,timedTerrain,start);
 game.act('p','Player',{type:'join',team:1},start);
 const player=game.people.p;
 player.soldiers=2;
 const click={type:'click',tile:45};
 assert.deepEqual(game.applyActions('p','Player',[click],start),{cues:[null],error:''});
 assert.equal(game.world.grid.owner(12),0);
 assert.equal(game.tick(start+399),false);
 assert.match(game.act('p','Player',click,start+399),/already advancing/);
 assert.equal(game.tick(start+400),true);
 assert.equal(game.world.grid.owner(12),1);
 assert.equal(game.world.grid.owner(13),0);
 assert.equal(player.soldiers,1);
 assert.equal(player.money,1);
 const resumed=new EventGame(timedLane,timedTerrain,start+500,game.save());
 resumed.tick(start+800);
 assert.equal(resumed.world.grid.owner(13),1);
 assert.equal(resumed.world.grid.owner(14),0);
 assert.equal(resumed.people.p.soldiers,0);
 assert.deepEqual(resumed.people.p.claimResult,{seq:1,cue:'crate'});
 assert.match(resumed.act('p','Player',click,start+800),/Out of soldiers/);
 resumed.tick(start+1499);
 assert.equal(resumed.people.p.soldiers,0);
 resumed.tick(start+1500);
 assert.equal(resumed.people.p.soldiers,1);
 assert.equal(resumed.act('p','Player',click,start+1500),'');
 resumed.tick(start+1900);
 assert.equal(resumed.world.grid.owner(14),1);
 assert.equal(resumed.people.p.soldiers,0);
});

test('credits buy common buildings and crate draws grant matching upgrades or new buildings',()=>{
 const map={...timedLane,depots:[],buildingKinds:['Factory','Hospital','Missile Silo']};
 const game=new EventGame(map,timedTerrain,start);
 game.act('p','Player',{type:'join',team:1},start);
 const player=game.people.p;
 const build={type:'build',tile:1,kind:'Factory'};
 const click={type:'click',tile:45};
 assert.match(game.act('p','Player',build,start),/20 credits/);
 assert.equal(game.act('p','Player',click,start),'');
 game.tick(start+3200);
 assert.equal(player.money,8);
 player.money=buildingPrices.Factory;
 player.crates.push(2);
 assert.equal(game.act('p','Player',build,start+3200),'');
 assert.deepEqual(game.buildings[1],{kind:'Factory',level:1,rarity:0,player:'p',ready:0});
 assert.equal(player.money,0);
 assert.deepEqual(player.crates,[2]);
 assert.equal(game.act('p','Player',build,start+3200),'Choose an empty tile and a building');
 const now=start+3200;
 const act=action=>game.act('p','Player',action,now);
 assert.match(act({type:'upgrade',tile:1}),/matching blueprint/);
 assert.equal(act({type:'open-crate',tier:2}),'');
 const draw=player.crateDraw;
 assert.equal(new Set(draw.offers).size,3);
 assert.match(act({type:'open-crate',tier:2}),/your open crate/);
 assert.match(act({type:'choose-blueprint',draw:draw.id,kind:'Gift'}),/your open crate/);
 const reloaded=new EventGame(map,timedTerrain,now,JSON.parse(JSON.stringify(game.save())));
 assert.deepEqual(reloaded.people.p.crateDraw,draw);
 assert.equal(act({type:'choose-blueprint',draw:draw.id,kind:'Factory'}),'');
 assert.match(act({type:'choose-blueprint',draw:draw.id,kind:'Factory'}),/your open crate/);
 assert.equal(act({type:'upgrade',tile:1,blueprint:draw.id}),'');
 assert.equal(game.buildings[1].level,5);
 assert.equal(game.buildings[1].rarity,2);
 assert.equal(player.crates.length,0);

 player.crates.push(3);
 assert.equal(act({type:'open-crate',tier:3}),'');
 const hospital=player.crateDraw.id;
 assert.equal(act({type:'choose-blueprint',draw:hospital,kind:'Hospital'}),'');
 assert.match(act({type:'upgrade',tile:1,blueprint:hospital}),/Choose a Hospital/);
 const neutral=game.world.grid.state.findIndex(value=>value===0);
 for(const tile of [neutral,timedLane.homes[1]]){
  assert.match(act({type:'build',tile,blueprint:hospital}),/your campus controls/);
  assert.match(act({type:'build',tile,kind:'Hospital'}),/your campus controls/);
 }
 assert.equal(player.blueprints.length,1);
 assert.equal(act({type:'build',tile:timedLane.homes[0],blueprint:hospital}),'');
 assert.equal(game.buildings[timedLane.homes[0]].level,8);
 assert.equal(player.blueprints.length,0);
 assert.equal(player.money,0);
});
test('sailing spends soldiers once and claims a neutral coast only on arrival',()=>{
 const spec={width:20,height:6,homes:[0,19],depots:[],landmarks:[],claimMode:'timed'};
 const terrain=new Uint8Array(120);
 for(let row=0;row<6;row++){
  terrain.fill(128,row*20,row*20+3);
  terrain.fill(128,row*20+16,row*20+20);
 }
 const game=new EventGame(spec,terrain,start);
 game.act('p','Player',{type:'join',team:1},start);
 const player=game.people.p, destination=96;
 player.soldiers=3;
 assert.match(game.act('p','Player',{type:'sail',tile:destination},start),/four|4 soldiers/i);
 player.soldiers=4;
 assert.ok(game.act('p','Player',{type:'sail',tile:70},start));
 assert.equal(game.act('p','Player',{type:'sail',tile:destination},start),'');
 assert.equal(player.soldiers,0);
 game.tick(start+2399);
 assert.equal(game.world.grid.owner(destination),0);
 const restored=new EventGame(spec,terrain,start+2400,game.save());
 restored.tick(start+2400);
 assert.equal(restored.world.grid.owner(destination),1);
 assert.equal(restored.people.p.money,1);
 assert.match(restored.people.p.claimResult.message,/Beachhead/);
});

test('all fifteen animal outposts spawn once and destroying an opponent pays a bounty',()=>{
 const spec={width:80,height:60,homes:[0,79],landmarks:[],namedOutposts:true,claimMode:'timed'};
 const terrain=new Uint8Array(4800).fill(128);
 const game=new EventGame(spec,terrain,start);
 assert.equal(game.tick(start),true);
 assert.equal(game.botRoster.units.length,15);
 assert.ok(game.botRoster.units.every(bot=>bot.soldiers===500));
 assert.equal(new Set(game.botRoster.units.map(bot=>bot.name)).size,15);
 assert.equal(new Set(game.botRoster.units.map(bot=>bot.tile)).size,15);
 game.act('p','Player',{type:'join',team:1},start);
 const now=start+9000;
 game.tick(now);
 assert.ok(game.botRoster.units[0].front.length>1);
 assert.equal(game.botRoster.units[0].soldiers,499);
 const bot=game.botRoster.units.find(unit=>unit.team===2);
 const adjacent=game.world.grid.neighbors(bot.tile).find(tile=>!game.world.grid.owner(tile));
 assert.ok(game.world.claimNeutral(1,adjacent));
 assert.equal(game.act('p','Player',{type:'click',tile:bot.tile},now),'');
 game.tick(now+1200);
 assert.ok(bot.defeated);
 assert.equal(game.people.p.money,16);
 assert.equal(game.defeatOutpost(game.people.p,bot.tile),undefined);
 assert.equal(game.people.p.money,16);
 const restored=new EventGame(spec,terrain,now+2000,game.save());
 assert.ok(restored.botRoster.units.find(unit=>unit.tile===bot.tile).defeated);
});
test('team reserves start at 1,000 and teammates share spending and one refill',()=>{
 const game=new EventGame({...timedLane,startingTeamSoldiers:1000,depots:[]},timedTerrain,start);
 for(const [id,team] of [['a',1],['b',1],['c',2]])game.act(id,id,{type:'join',team},start);
 const [a,b,c]=['a','b','c'].map(id=>game.people[id]);
 assert.deepEqual([a,b,c].map(p=>game.soldiersFor(p)),[1000,1000,1000]);
 game.act('a','a',{type:'click',tile:45},start);
 game.tick(start+400);
 assert.deepEqual([a,b,c].map(p=>game.soldiersFor(p)),[999,999,1000]);
 game.tick(start+1600);
 assert.equal(game.soldiersFor(b),996);
 const reloaded=new EventGame(game.spec,timedTerrain,start+1900,game.save());
 reloaded.tick(start+1900);
 assert.equal(reloaded.soldiersFor(reloaded.people.b),997);
 reloaded.act('d','d',{type:'join',team:1},start+1900);
 assert.equal(reloaded.soldiersFor(reloaded.people.d),997);
});
test('opening bots stagger their first claim and advance only one tile per turn',()=>{
 const game=new EventGame(timedLane,timedTerrain,start);
 game.act('p','Player',{type:'join',team:1},start);
 game.tick(start+2999);assert.deepEqual(game.world.counts,[0,12,12]);
 game.tick(start+3000);assert.deepEqual(game.world.counts,[0,13,12]);
 game.tick(start+5000);assert.deepEqual(game.world.counts,[0,13,13]);
 game.tick(start+7000);assert.deepEqual(game.world.counts,[0,14,13]);
});

test('the director increases the trailing bot’s pace and stops before the final score',()=>{
 const game=new EventGame(timedLane,timedTerrain,start);
 game.act('p','Player',{type:'join',team:1},start);
 game.world.captureArea(1,30,12);
 const now=start+20000;
 assert.deepEqual(game.scores(),game.territoryScores());
 game.tick(now);
 assert.deepEqual(game.botOpening.next.slice(1),[now+5000,now+3000]);
 const before=game.world.counts.slice();
 game.tick(deadline-15000);
 assert.deepEqual(game.world.counts,before);
});

test('a rival tile changes hands only after timed hits and each one consumes a soldier',()=>{
 const spec={...timedLane,width:26,homes:[0,25],depots:[]};
 const game=new EventGame(spec,new Uint8Array(spec.width).fill(128),start);
 game.act('p','Player',{type:'join',team:1},start);
 game.world.click(1,12);game.world.click(2,13);
 assert.equal(game.act('p','Player',{type:'click',tile:13},start),'');
 game.tick(start+800);
 assert.equal(game.world.grid.owner(13),2);
 assert.equal(game.world.progress[13],2);
 assert.equal(game.people.p.soldiers,14);
 game.tick(start+1200);
 assert.equal(game.world.grid.owner(13),1);
 assert.equal(game.people.p.soldiers,13);
});
test('sound receipts follow each resolved order in a mixed batch',()=>{
  const lane={width:26,height:1,homes:[0,25],depots:[],landmarks:[]};
  const game=new EventGame(lane,new Uint8Array(26).fill(128),start);
  game.act('p','Player',{type:'join',team:1},start);
  const click=tile=>({type:'click',tile});
  const result=game.applyActions('p','Player',[
    click(0),click(12),click(14),click(14),click(14),{type:'recruit'},click(-1)
  ],start);
  assert.deepEqual(result.cues,['blocked','capture','hit','hit','capture','blocked','blocked']);
  assert.equal(result.error,'Choose land');
});
test('a distant neutral order plays the landmark sound if the advancing front actually reaches it',()=>{
  const lane={width:60,height:1,homes:[0,59],depots:[],landmarks:[{tile:24,points:10}]};
  const game=new EventGame(lane,new Uint8Array(60).fill(128),start);
  game.act('p','Player',{type:'join',team:1},start);
  const order={type:'click',tile:40};
  assert.deepEqual(game.applyActions('p','Player',[order,order],start).cues,['capture','landmark']);
  assert.equal(game.world.grid.owner(40),0);
});

test('one event closes at exactly 10 pm Toronto; all actions and bot ticks freeze',()=>{
 assert.equal(new Date(deadline).toISOString(),'2026-12-06T03:00:00.000Z');
 const g=new EventGame(spec,tiles,start);g.act('p','Player',{type:'join',team:1},start);
 const before=JSON.stringify(g.save());assert.ok(g.act('p','Player',{type:'join',team:2},deadline));g.tick(deadline+100);
 assert.equal(JSON.stringify(g.save()),before);
});
test('crate cooldown, placement, upgrading and player inventory survive a reload',()=>{
 const g=new EventGame(spec,tiles,start);g.act('p','Player',{type:'join',team:1},start);
 const d=g.depots[0];g.world.grid.setOwner(d.tile,1);
 assert.equal(g.act('p','Player',{type:'click',tile:d.tile},start),'');
 const p=g.people.p;assert.equal(p.crates.length,1);g.act('p','Player',{type:'click',tile:d.tile},start);assert.equal(p.crates.length,1);
 assert.deepEqual(p.collections,[{id:1,tile:d.tile}]);
 assert.equal(d.started,start);
 assert.ok([15_000,30_000].includes(d.ready-d.started));
 const t=spec.homes[0];assert.equal(g.act('p','Player',{type:'build',kind:'Factory',tile:t},start),'');
 assert.equal(g.buildings[t].kind,'Factory');p.crates.push(1);
 assert.equal(g.act('p','Player',{type:'upgrade',tile:t},start),'');assert.equal(g.buildings[t].level>=3,true);
 const h=new EventGame(spec,tiles,start,g.save());assert.deepEqual(h.save(),g.save());
});
test('asset effects support production, spending, gifting, supply collection and ranged disruption',()=>{
 const g=new EventGame(spec,tiles,start);
 for(const [id,team] of [['a',1],['b',1],['c',2]])g.act(id,id,{type:'join',team},start);
 const beforeGift=g.people.b.soldiers;
 const p=g.people.a;p.crates=[0,1,0,0];const own=g.world.grid.state.map(v=>v&4095);
 const held=[];own.forEach((o,t)=>{if(o===1)held.push(t);});
 for(const [i,kind] of ['Factory','Auto Collect','Gift','Missile Silo'].entries()){
  assert.equal(g.act('a','a',{type:'build',kind,tile:held[i]},start),'');
 }
 const d=g.depots[0];g.world.grid.setOwner(d.tile,1);g.tick(start+1000);
 assert.ok(p.soldiers>=1);assert.ok(p.crates.length);
 assert.equal(g.act('a','a',{type:'recruit'},start+1000),'');
 assert.equal(g.act('a','a',{type:'gift',to:'b',money:0,soldiers:3},start+1000),'');assert.equal(g.people.b.soldiers,beforeGift+3);
 assert.ok(g.act('a','a',{type:'gift',to:'c',money:0,soldiers:1},start));
 const enemy=g.world.grid.neighbors(spec.homes[1]).find(t=>g.world.grid.owner(t)===2);
 assert.equal(g.act('a','a',{type:'launch',from:held[3],tile:enemy},start),'');assert.equal(g.world.grid.owner(enemy),0);
 assert.ok(g.act('a','a',{type:'launch',from:held[3],tile:enemy},start));assert.equal(g.world.grid.owner(spec.homes[1]),2);
 const scores=g.scores().slice(1);assert.ok(Math.min(...scores)>=.9*Math.max(...scores));
});

test('only reachable captures are charged and an empty army cannot expand',()=>{
 const lane={width:26,height:1,homes:[0,25],depots:[],landmarks:[]};
 const game=new EventGame(lane,new Uint8Array(26).fill(128),start);
 game.act('p','Player',{type:'join',team:1},start);
 const p=game.people.p;
 assert.equal(p.soldiers,16);
 const click=tile=>game.act('p','Player',{type:'click',tile},start);
 click(25);assert.equal(p.soldiers,16);
 click(12);assert.equal(p.soldiers,14); // Only two neutral tiles on this board.
 p.soldiers=0;
 const before=game.save().board;
 assert.match(click(14),/soldiers/);
 assert.equal(game.save().board,before);
});

test('a same-tick landmark capture switches catch-up pace to the new trailing team',()=>{
 const map={...timedLane,namedOutposts:true,landmarks:[{tile:79,points:6},{tile:12,points:20}]};
 const game=new EventGame(map,timedTerrain,start);
 const unit=(name,team,tile)=>({name,id:'@outpost/'+name,team,tile,front:[tile],next:start,soldiers:5,money:0,crates:[]});
 const first=unit('Fox',1,11),second=unit('Elk',2,68);
 game.botRoster={nextSpawn:deadline,units:[first,second]};
 assert.deepEqual(game.territoryScores().slice(1),[12,18]);
 game.advanceOpeningBots(start);
 assert.equal(game.world.grid.owner(12),1);
 assert.ok(game.territoryScores()[1]>game.territoryScores()[2]);
 assert.equal(first.next,start+5000);
 assert.equal(second.next,start+5000);
 assert.deepEqual([first.soldiers,second.soldiers],[4,4]);
});
