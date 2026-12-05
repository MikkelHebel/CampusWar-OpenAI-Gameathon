import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import WebSocket from 'ws';
import {createArena} from '../src/server.js';
import {World} from '../src/world.js';
import {streamConnection} from './transport.js';

test('live clients expand, defend, flip, late join and reconnect through the production protocol',{timeout:5000},async()=>{
 const arena=createArena(new World({width:7,height:1,homes:[0,6]},new Uint8Array(7).fill(128),1));
 const clients=[];
 async function join(team){
  const socket=new WebSocket('ws://arena/live',{createConnection:()=>streamConnection(arena.server)});
  const c={socket,revision:-1,id:0};clients.push(c);
  const ready=once(socket,'joined');
  socket.on('message',data=>{
   const m=JSON.parse(data);
   if(m.type==='snapshot'){c.state=Buffer.from(m.state,'base64');c.revision=m.revision;socket.send(JSON.stringify({type:'join',team}));}
   if(m.type==='joined')socket.emit('joined');
   if(m.type==='delta'){assert.equal(m.revision,++c.revision);for(const [t,v] of m.tiles)c.state[t]=v;socket.emit('updated');}
  });
  await ready;return c;
 }
 async function until(c,condition){while(!condition())await once(c.socket,'updated');}
 function press(c,t){c.socket.send(JSON.stringify({type:'click',id:++c.id,tile:t}));}
 try{
  const a=await join(1),b=await join(2);
  for(const t of [1,2,3])press(a,t);
  for(const t of [5,4])press(b,t);
  await until(b,()=>b.state[3]===1&&b.state[4]===2);
  press(b,3);press(b,3);
  await until(a,()=>a.state[3]===9);
  const late=await join(1);assert.equal(late.state[3],9);
  press(late,3);await until(b,()=>b.state[3]===5);
  press(b,3);press(b,3);await until(a,()=>a.state[3]===2);
  const closed=once(b.socket,'close');b.socket.close();await closed;
  const back=await join(2);assert.deepEqual(back.state,a.state);
 }finally{for(const {socket} of clients)socket.terminate();await arena.close();}
});
