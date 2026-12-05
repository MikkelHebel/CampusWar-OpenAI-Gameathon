// Exercise the production HTTP upgrade, WebSocket framing, fanout and resync.
// STREAM_TEST=1 uses paired Node streams on machines that prohibit TCP listeners.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { streamConnection } from './transport.js';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { createArena } from '../src/server.js';
const arena=createArena(), w=arena.world;
const streamMode=process.env.STREAM_TEST==='1';
let url='ws://127.0.0.1/live';
if(!streamMode){
 arena.server.listen(0,'127.0.0.1');await once(arena.server,'listening');
 url='ws://127.0.0.1:'+arena.server.address().port+'/live';
}
// Grow an actual land route to an active frontline before applying contention.
const prev=new Map([[w.homes[0],null]]);
for(const t of prev.keys()){if(t===w.homes[1])break;for(const n of w.grid.neighbors(t))if(w.grid.playable(n)&&!prev.has(n))prev.set(n,t);}
const path=[];for(let t=w.homes[1];t!==null;t=prev.get(t))path.unshift(t);
const mid=Math.floor(path.length/2),target=path[mid];
for(const t of path.slice(0,mid+1))w.click(1,t);
for(const t of path.slice(mid+1).reverse())w.click(2,t);
const clients=[],timings=[];let sent=0;
function join(team){
 return new Promise((resolve,reject)=>{
  const socket=new WebSocket(url,streamMode?{createConnection:()=>streamConnection(arena.server)}:{});
  const c={socket,team,id:0,times:new Map()};socket.on('error',reject);
  socket.on('message',raw=>{
   const m=JSON.parse(raw);
   if(m.type==='snapshot'){c.state=Buffer.from(m.state,'base64');c.rev=m.revision;socket.send(JSON.stringify({type:'join',team}));}
   if(m.type==='joined')resolve(c);
   if(m.type==='delta'){assert.equal(m.revision,++c.rev);for(const [t,v] of m.tiles)c.state[t]=v;}
   if(m.type==='applied'){assert.equal(m.revision,c.rev);timings.push(performance.now()-c.times.get(m.id));c.times.delete(m.id);}
  });
 });
}
function click(c,t){c.times.set(++c.id,performance.now());c.socket.send(JSON.stringify({type:'click',id:c.id,tile:t}));sent++;}
try{
 for(let batch=0;batch<20;batch++)clients.push(...await Promise.all(Array.from({length:25},(_,i)=>join(1+(batch*25+i)%2))));
 const started=performance.now();
 for(let round=0;round<25;round++){
  const border=[[],[],[]];for(let t=0;t<w.grid.state.length;t++)if(!w.grid.owner(t)&&w.grid.playable(t)){
   for(const team of [1,2])if(w.hasNeighbor(t,team))border[team].push(t);
  }
  clients.forEach((c,i)=>{const options=border[c.team];click(c,i%3&&options.length?options[(i+round*13)%options.length]:target);});
  await delay(Math.max(0,started+(round+1)*200-performance.now()));
 }
 await delay(250);const wanted=Buffer.from(w.snapshot(),'base64');for(const c of clients)assert.deepEqual(c.state,wanted);
 const old=clients.pop();const gone=once(old.socket,'close');old.socket.close();await gone;
 const late=await join(old.team);clients.push(late);assert.deepEqual(late.state,wanted);
 timings.sort((a,b)=>a-b);assert.ok(timings.length>1000);const p95=timings[Math.floor(timings.length*.95)];
 console.log(JSON.stringify({transport:streamMode?'in-memory HTTP/WebSocket':'TCP/WebSocket',clients:clients.length,clicks:sent,acceptedSamples:timings.length,p95ClientApplyMs:+p95.toFixed(1),reconnect:'matched',allMaps:'matched'}));
 assert.ok(p95<200,'p95 client update exceeded 200 ms');
}finally{for(const c of clients)c.socket.terminate();await arena.close();}
