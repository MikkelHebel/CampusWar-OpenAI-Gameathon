import test from 'node:test';
import assert from 'node:assert/strict';
import {MatchSocket} from '../public/match-socket.js';

function client(t) {
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const sockets=[], frames=[], statuses=[];
  class Transport {
    static OPEN=1;
    constructor(url){this.url=url;this.readyState=1;this.sent=[];sockets.push(this);}
    send(text){this.sent.push(JSON.parse(text));}
    frame(data){this.onmessage({data:JSON.stringify(data)});}
    close(){if(this.readyState===3)return;this.readyState=3;this.onclose();}
  }
  const originals=[globalThis.WebSocket,globalThis.location];
  globalThis.WebSocket=Transport;
  globalThis.location=new URL('https://campus.test/sunlit');
  const match=new MatchSocket('/api/sunlit/socket','edition',
    (frame,settled,error)=>frames.push({frame,settled,error}), status=>statuses.push(status));
  t.after(()=>{match.stop();globalThis.WebSocket=originals[0];globalThis.location=originals[1];});
  const snapshot=(ws,revision)=>ws.frame({type:'snapshot',edition:'edition',revision,me:{team:1}});
  return {sockets,frames,statuses,match,snapshot};
}

test('a peer update never acknowledges a local click and retries preserve batch identity',t=>{
  const {sockets,frames,match,snapshot}=client(t),first=sockets[0];
  snapshot(first,4);
  const click={type:'click',tile:44}, second={type:'click',tile:45};
  assert.ok(match.submit(click));assert.ok(match.submit(second));
  const sent=first.sent[0];
  first.frame({type:'delta',revision:5,baseRevision:4,tiles:[[40,2]]});
  assert.equal(first.sent.length,1);
  assert.equal(frames.at(-1).settled.length,0);
  first.close();t.mock.timers.tick(250);
  const next=sockets[1];snapshot(next,6);
  assert.deepEqual(next.sent,[sent]);
  next.frame({type:'delta',edition:'edition',revision:6,baseRevision:6,me:{team:1},tiles:[],ack:{session:sent.session,seq:sent.seq}});
  assert.equal(frames.at(-1).settled[0],click);
  assert.deepEqual(next.sent[1].actions,[second]);
  assert.equal(next.sent[1].seq,sent.seq+1);
});

test('a missing delta forces a full resync, and rejected actions settle only their batch',t=>{
  const {sockets,frames,match,snapshot}=client(t);
  snapshot(sockets[0],10);
  sockets[0].frame({type:'delta',edition:'edition',revision:13,baseRevision:12,tiles:[]});
  assert.equal(frames.length,1);t.mock.timers.tick(250);
  snapshot(sockets[1],13);
  const a={type:'build',tile:8};match.submit(a);
  const {seq,session}=sockets[1].sent[0];
  sockets[1].frame({type:'error',status:400,error:'Invalid order',session,seq});
  assert.equal(frames.at(-1).settled[0],a);
  assert.equal(frames.at(-1).error,'Invalid order');
  assert.equal(match.pending,null);
});
