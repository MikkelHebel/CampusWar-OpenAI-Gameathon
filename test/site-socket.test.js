import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import worker,{connectMatchSocket} from '../dist/server/index.js';
import {deadline} from '../src/event.js';
import {localDB} from '../tools/local-db.js';

const origin='https://campus.test';
const session=crypto.randomUUID();

class TestSocket extends EventEmitter {
  readyState=1;
  bufferedAmount=0;
  frames=[];
  waiters=[];

  addEventListener(type,listener){this.on(type,listener);}
  send(raw){
    const frame=JSON.parse(raw), waiter=this.waiters.shift();
    if(waiter)waiter(frame);
    else this.frames.push(frame);
  }
  next(){
    if(this.frames.length)return Promise.resolve(this.frames.shift());
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Expected a server socket frame')),1500);
      this.waiters.push(frame=>{clearTimeout(timer);resolve(frame);});
    });
  }
  close(){this.readyState=3;this.emit('close');}
  message(message){this.emit('message',{data:JSON.stringify(message)});}
}

function request(user,world='live',init={}){
  const headers=new Headers(init.headers);
  if(user)headers.set('oai-authenticated-user-id',user);
  return new Request(origin+'/api/'+world+'/socket',{...init,headers});
}

async function connect(t,env,user,world='live'){
  const socket=new TestSocket();
  t.after(()=>socket.close());
  await connectMatchSocket(request(user,world),env,socket,world==='sunlit');
  const first=await socket.next();
  assert.equal(first.type,'snapshot');
  assert.ok(first.state);
  return {socket,first};
}

function batch(seq,actions,edition){
  return {session,seq,actions,edition};
}

function reduceBoard(previous,frame){
  if(frame.type==='snapshot')return frame.state;
  assert.equal(frame.type,'delta');
  assert.equal('state' in frame,false);
  const board=Buffer.from(previous,'base64');
  for(const [tile,value] of frame.tiles)board[tile]=value;
  return board.toString('base64');
}

test('Worker match socket routes reject cross-origin or non-upgrade requests',async()=>{
  for(const world of ['live','sunlit']){
    const wrong=request('player',world,{headers:{Origin:'https://other.test',Upgrade:'websocket'}});
    assert.equal((await worker.fetch(wrong,{})).status,403);
    const regular=await worker.fetch(request(null,world),{});
    assert.equal(regular.status,426);
    assert.equal(regular.headers.get('Upgrade'),'websocket');
  }
});

test('one accepted action broadcasts an ordered terrain delta with responses private to each player',async t=>{
  t.mock.method(Date,'now',()=>deadline-60_000);
  const db=localDB();t.after(()=>db.close());
  let reads=0;
  const env={DB:{prepare(sql){if(sql.startsWith('SELECT'))reads++;return db.prepare(sql);}}};
  const {socket:a,first}=await connect(t,env,'alice');
  const {socket:b}=await connect(t,env,'bob');
  a.message(batch(1,[{type:'join',team:1}]));
  const [joinA,pushA]=await Promise.all([a.next(),b.next()]);
  assert.deepEqual(joinA.ack,{session,seq:1});
  assert.deepEqual(joinA.cues,['confirm']);
  assert.equal(joinA.me.team,1);
  assert.equal(pushA.ack,undefined);
  assert.equal(pushA.me,null);
  assert.equal(joinA.revision,pushA.revision);
  b.message(batch(1,[{type:'join',team:2}]));
  const [pushB,joinB]=await Promise.all([a.next(),b.next()]);
  assert.equal(pushB.me.team,1);
  assert.equal(joinB.me.team,2);
  const readsBefore=reads;
  const clicks=[5080,5081,joinB.depots[0].tile].map(tile=>({type:'click',tile}));
  a.message(batch(2,clicks));
  const [move,push]=await Promise.all([a.next(),b.next()]);
  assert.equal(reads,readsBefore+1);
  assert.equal(move.type,'delta');
  assert.ok(move.tiles.length);
  assert.equal(move.baseRevision,joinB.revision);
  assert.deepEqual(move.ack,{session,seq:2});
  assert.equal(push.ack,undefined);
  assert.equal(move.cues.length,clicks.length);
  assert.ok(move.cues.includes('crate'));
  assert.equal(push.cues,undefined);
  assert.ok(move.me.crates.length);
  assert.equal(push.me.crates.length,0);
  assert.deepEqual(move.tiles,push.tiles);
  const live=await worker.fetch(new Request(origin+'/api/live'),env).then(r=>r.json());
  assert.equal(reduceBoard(first.state,move),live.state);

  a.close();
  const {socket:resumed,first:resumedBoard}=await connect(t,env,'alice');
  resumed.message(batch(2,clicks));
  const replay=await resumed.next();
  assert.deepEqual(replay.ack,{session,seq:2});
  assert.deepEqual(replay.cues,move.cues);
  assert.deepEqual(replay.me,resumedBoard.me);
  assert.equal(replay.revision,resumedBoard.revision);
});

test('spectators sync across instances without private state, action writes, or stale deltas',async t=>{
  t.mock.method(Date,'now',()=>deadline-60_000);
  const db=localDB();t.after(()=>db.close());
  const envA={DB:db},envB={DB:{prepare:sql=>db.prepare(sql)}};
  const {socket:writer,first}=await connect(t,envA,'writer','sunlit');
  const {socket:viewer,first:snapshot}=await connect(t,envB,null,'sunlit');
  assert.equal(first.edition,snapshot.edition);
  assert.equal(snapshot.authenticated,false);
  assert.equal(snapshot.me,null);
  viewer.message(batch(1,[{type:'join',team:2}],snapshot.edition));
  assert.deepEqual(await viewer.next(),{type:'error',status:401,error:'Reload CampusWar with cookies enabled to join.',session,seq:1});

  writer.message(batch(1,[{type:'join',team:1}],'wrong-edition'));
  assert.equal((await writer.next()).status,409);
  writer.message(batch(1,[{type:'join',team:1}],first.edition));
  const joined=await writer.next();
  assert.equal(joined.me.team,1);
  writer.message(batch(2,[{type:'click',tile:56683}],first.edition));
  const newer=await writer.next();
  assert.equal(viewer.frames.length,0);
  viewer.message({type:'sync'});
  const sync=await viewer.next();
  assert.equal(sync.revision,newer.revision);
  assert.equal(sync.type,'snapshot');
  assert.equal(sync.ack,undefined);
  assert.equal(sync.me,null);
  assert.equal(sync.teammates.length,0);
  assert.equal(sync.players[2],0);

  Date.now.mock.mockImplementation(()=>deadline);
  writer.message(batch(3,[{type:'click',tile:56684}],first.edition));
  const closed=await writer.next();
  assert.equal(closed.closed,true);
  assert.equal(closed.error,'Match finished');
  assert.deepEqual(closed.ack,{session,seq:3});
  assert.equal(closed.revision,newer.revision);
  viewer.message({type:'sync'});
  const final=await viewer.next();
  assert.equal(final.closed,true);
  assert.deepEqual(final.scores,closed.scores);
});

test('a backlogged peer resynchronizes with a full snapshot once able to read',async t=>{
  t.mock.method(Date,'now',()=>deadline-60_000);
  const db=localDB();t.after(()=>db.close());
  const env={DB:db};
  const {socket:writer}=await connect(t,env,'writer');
  const {socket:slow}=await connect(t,env,null);
  slow.bufferedAmount=600_000;
  writer.message(batch(1,[{type:'join',team:1}]));
  const joined=await writer.next();
  assert.equal(slow.frames.length,0);
  slow.bufferedAmount=0;
  slow.message({type:'sync'});
  const synced=await slow.next();
  assert.equal(synced.type,'snapshot');
  assert.equal(synced.revision,joined.revision);
  assert.equal(synced.me,null);
});

test('a delayed sync cannot move a peer backward after a newer push',async t=>{
  t.mock.method(Date,'now',()=>deadline-60_000);
  const db=localDB();t.after(()=>db.close());
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  let pauseRead=false;
  const env={DB:{prepare(sql){
    const stmt=db.prepare(sql);
    if(!sql.startsWith('SELECT'))return stmt;
    return {bind(...parameters){
      const bound=stmt.bind(...parameters);
      return {async first(){
        const row=await bound.first();
        if(pauseRead){
          pauseRead=false;
          entered.resolve();
          await release.promise;
        }
        return row;
      }};
    }};
  }}};
  const {socket:writer}=await connect(t,env,'writer');
  const {socket:viewer}=await connect(t,env,null);
  pauseRead=true;
  viewer.message({type:'sync'});
  await entered.promise;
  writer.message(batch(1,[{type:'join',team:1}]));
  const [accepted,push]=await Promise.all([writer.next(),viewer.next()]);
  release.resolve();
  const resumed=await viewer.next();
  assert.equal(resumed.revision,accepted.revision);
  assert.equal(resumed.revision,push.revision);
  assert.equal(resumed.baseRevision,push.revision);
  assert.deepEqual(resumed.tiles,[]);
  assert.equal(resumed.ack,undefined);
});

test('a guest socket joins the same player session as HTTP',async t=>{
  t.mock.method(Date,'now',()=>deadline-60_000);
  const DB=localDB();t.after(()=>DB.close());
  const env={DB};
  const page=await worker.fetch(new Request(origin+'/battle'),env);
  const cookie=page.headers.get('set-cookie').split(';')[0];
  const socket=new TestSocket();t.after(()=>socket.close());
  await connectMatchSocket(request(null,'live',{headers:{cookie}}),env,socket);
  assert.equal((await socket.next()).authenticated,true);
  socket.message(batch(1,[{type:'join',team:1}]));
  assert.equal((await socket.next()).me.team,1);
  const lobby=await worker.fetch(new Request(origin+'/api/live/lobby',{headers:{cookie}}),env);
  assert.deepEqual((await lobby.json()).me,{team:1});
});

test('opposing guests joining from the Sunlit lobby see the same live capture', async t=>{
  t.mock.method(Date,'now',()=>deadline-60_000);
  const DB=localDB(), env={DB};
  t.after(()=>DB.close());
  const spec=await worker.fetch(new Request(origin+'/sunlit-data/map.json'),env).then(r=>r.json());
  const terrain=new Uint8Array(await worker.fetch(new Request(origin+'/sunlit-data/terrain.bin'),env).then(r=>r.arrayBuffer()));
  async function enlist(team){
    const landing=await worker.fetch(new Request(origin),env);
    const headers={cookie:landing.headers.get('set-cookie').split(';')[0],'content-type':'application/json'};
    const joined=await worker.fetch(new Request(origin+'/api/sunlit',{
      method:'POST',headers,body:JSON.stringify(batch(1,[{type:'join',team}],spec.edition))
    }),env).then(r=>r.json());
    assert.equal(joined.me.team,team);
    const socket=new TestSocket();
    t.after(()=>socket.close());
    await connectMatchSocket(new Request(origin+'/api/sunlit/socket',{headers}),env,socket,true);
    const initial=await socket.next();
    assert.equal(initial.me.team,team);
    return {socket,initial};
  }
  const a=await enlist(1), b=await enlist(2);
  const board=Buffer.from(b.initial.state,'base64');
  const tile=board.findIndex((value,i)=>terrain[i] && !value &&
    [i-1,i+1,i-spec.width,i+spec.width].some(n=>(board[n]&3)===1));
  assert.ok(tile>=0);
  a.socket.message(batch(2,[{type:'click',tile}],spec.edition));
  let capture=await a.socket.next();
  while(!capture.ack)capture=await a.socket.next();
  const peer=await b.socket.next();
  assert.equal(capture.error,'');
  assert.equal(capture.revision,peer.revision);
  assert.deepEqual(capture.tiles,peer.tiles);
  assert.equal(capture.expanding,true);
  assert.equal(capture.me.soldiers,a.initial.me.soldiers);
  assert.equal(peer.tiles.length,0);
  assert.equal(peer.me.soldiers,b.initial.me.soldiers);
  Date.now.mock.mockImplementation(()=>deadline-59_600);
  a.socket.message({type:'sync'});
  const [step,seen]=await Promise.all([a.socket.next(),b.socket.next()]);
  assert.deepEqual(step.tiles,seen.tiles);
  assert.ok(seen.tiles.some(([at,packed])=>at===tile && (packed&3)===1));
  assert.equal(step.me.soldiers,a.initial.me.soldiers-1);
  assert.equal(step.me.money,a.initial.me.money+1);
  assert.equal(seen.me.soldiers,b.initial.me.soldiers);
});
