import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import WebSocket from 'ws';
import {createArena} from '../src/server.js';
import {World} from '../src/world.js';
import {streamConnection} from './transport.js';

test('live clients expand, defend, flip, late join and reconnect through the production protocol',{timeout:5000},async()=>{
 const arena=createArena(new World({width:21,height:1,homes:[0,20]},new Uint8Array(21).fill(128),1));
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
  press(a,3);
  await until(b,()=>b.state[8]===1);
  assert.deepEqual([...b.state.slice(1,10)],[1,1,1,1,1,1,1,1,0]);
  press(b,17);
  await until(a,()=>a.state[12]===2);
  press(a,11);
  await until(b,()=>b.state[11]===1&&b.state[12]===2);
  press(b,11);press(b,11);
  await until(a,()=>a.state[11]===9);
  const late=await join(1);assert.equal(late.state[11],9);
  press(late,11);await until(b,()=>b.state[11]===5);
  press(b,11);press(b,11);await until(a,()=>a.state[11]===2);
  const closed=once(b.socket,'close');b.socket.close();await closed;
  const back=await join(2);assert.deepEqual(back.state,a.state);
 }finally{for(const {socket} of clients)socket.terminate();await arena.close();}
});
