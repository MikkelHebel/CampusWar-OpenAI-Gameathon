import test from 'node:test';
import assert from 'node:assert/strict';
import { botCounts, botTurn } from '../src/bots.js';
import { World } from '../src/world.js';

test('opening rosters fill both sides and bots yield places to humans',()=>{
 assert.deepEqual(botCounts([0,0,0]),[0,3,3]);
 assert.deepEqual(botCounts([0,2,1]),[0,1,2]);
 assert.deepEqual(botCounts([0,10,3]),[0,0,3]);
 assert.deepEqual(botCounts([0,10,10]),[0,0,0]);
});
test('bots use legal clicks to expand and contest territory while homes remain protected',()=>{
 const w=new World({width:13,height:1,homes:[0,12]},new Uint8Array(13).fill(128),1);
 const trace=[];const click=w.click.bind(w);
 w.click=(team,t)=>{assert.ok(click(team,t));trace.push([team,t]);};
 botTurn(w,[0,3,3],()=>.5);
 assert.deepEqual(w.counts,[0,4,4]);assert.equal(trace.length,6);
 for(let i=0;i<8;i++)botTurn(w,[0,3,1],()=>.5);
 assert.equal(w.grid.owner(0),1);assert.equal(w.grid.owner(12),2);assert.ok(w.counts[1]>4);
});

test('watching the lobby activates bots before anyone picks a campus', {timeout:4000}, async()=>{
 const {createArena}=await import('../src/server.js');
 const {streamConnection}=await import('./transport.js');
 const {once}=await import('node:events');
 const {default: WebSocket}=await import('ws');
 const arena=createArena();
 const socket=new WebSocket('ws://arena/live',{createConnection:()=>streamConnection(arena.server)});
 try {
  const message=async()=>JSON.parse((await once(socket,'message'))[0]);
  const opening=await message();assert.deepEqual(opening.bots,[0,3,3]);
  const turn=await message();assert.equal(turn.type,'delta');assert.deepEqual(turn.players,[0,0,0]);
  assert.equal(turn.counts[1],opening.counts[1]+3);assert.equal(turn.counts[2],opening.counts[2]+3);
  socket.send(JSON.stringify({type:'join',team:1}));await message();
  assert.deepEqual((await message()).bots,[0,2,3]);
 } finally {socket.terminate();await arena.close();}
});
