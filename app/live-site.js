// Build injects siteAssets, campusMap and campusTerrain into the worker module.
const assetTypes={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',webp:'image/webp',png:'image/png',mp3:'audio/mpeg',svg:'image/svg+xml',bin:'application/octet-stream',gz:'application/gzip',md:'text/plain',txt:'text/plain'};
const cachedTerrain=Uint8Array.from(atob(campusTerrain),c=>c.charCodeAt(0));
const sunlitSpec=JSON.parse(siteAssets['sunlit-data/map.json']);
const sunlitTerrain=Uint8Array.from(atob(siteAssets['sunlit-data/terrain.bin']),c=>c.charCodeAt(0));
function reply(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store'}});}
const classicMatch={spec:campusMap,terrain:cachedTerrain,table:'campus_event',key:1};
const sunlitMatch={spec:sunlitSpec,terrain:sunlitTerrain,table:'sunlit_world',key:sunlitSpec.edition};
const matchFor=sunlit=>sunlit?sunlitMatch:classicMatch;

async function liveIdentity(request){
  const user=await identity(request);
  if(!user)return {id:'',name:''};
  if(!user.authenticated)return user;
  return {id:await sha256Hex(user.id),name:request.headers.get('oai-authenticated-user-full-name')||'Player'};
}

async function campusMembership(db,id){
  return id?await db.prepare('SELECT team, welcomed FROM campus_membership WHERE user_id=?').bind(id).first():null;
}
async function lockCampus(db,id,team){
  await db.prepare('INSERT INTO campus_membership(user_id,team,welcomed) VALUES (?,?,1) ON CONFLICT(user_id) DO UPDATE SET team=excluded.team, welcomed=1 WHERE campus_membership.team IS NULL').bind(id,team).run();
  return (await campusMembership(db,id)).team;
}
async function onboarding(request,db){
  const id=(await liveIdentity(request)).id;
  if(request.method==='GET')return reply({authenticated:!!id, team:(await campusMembership(db,id))?.team??null});
  if(request.method!=='POST')return reply({error:'Method unavailable'},405);
  if(!id)return reply({error:'Reload CampusWar with cookies enabled to choose a campus.'},401);
  const body=await postBody(request,new URL(request.url));
  if(body instanceof Response)return body;
  if(body?.welcome===true){
    const result=await db.prepare('INSERT INTO campus_membership(user_id,welcomed) VALUES (?,1) ON CONFLICT(user_id) DO UPDATE SET welcomed=1 WHERE campus_membership.welcomed=0').bind(id).run();
    return reply({first:!!result.meta.changes});
  }
  if(![1,2].includes(body?.team))return reply({error:'Choose a campus'},400);
  return reply({team:await lockCampus(db,id,body.team)});
}
function crossOrigin(request){
  const origin=request.headers.get('Origin');
  return !!origin&&origin!==new URL(request.url).origin;
}

function parseMatchMessage(raw,match){
  if(typeof raw!=='string')return {status:415,error:'Expected JSON'};
  if(raw.length>32000)return {status:413,error:'Batch too large'};
  let cmd;
  try{cmd=JSON.parse(raw);}catch{return {status:400,error:'Invalid JSON'};}
  const ack=typeof cmd?.session==='string'&&/^[a-f0-9-]{36}$/.test(cmd.session)&&
      Number.isSafeInteger(cmd.seq)&&cmd.seq>=1?{session:cmd.session,seq:cmd.seq}:undefined;
  if(cmd?.type==='sync')return {sync:true};
  if(match.spec.edition!==undefined&&cmd?.edition!==match.spec.edition)
    return {status:409,error:'The map changed. Reload to continue.',ack};
  if(!ack||!Array.isArray(cmd.actions)||!cmd.actions.length||cmd.actions.length>100)
    return {status:400,error:'Invalid move batch',ack};
  return {cmd,ack};
}

async function advanceMatch(env,{spec,terrain,table,key},{id,name},cmd){
  for(let attempt=0;attempt<8;attempt++){
    const row=await env.DB.prepare(`SELECT revision, state FROM ${table} WHERE id=?`).bind(key).first();
    const now=Date.now(),closed=now>=deadline;
    const persisted=row?JSON.parse(row.state):null;
    const game=new EventGame(spec,terrain,now,persisted);
    let changed=game.tick(now),lastError='',cues;
    const player=game.people[id];
    if(player&&!closed&&!player.campusVerified){
      const membership=await campusMembership(env.DB,id);
      if(membership?.team){player.team=membership.team;player.campusVerified=true;changed=true;}
    }
    if(player&&!closed&&now-player.seen>=10000){player.seen=now;changed=true;}
    if(cmd&&!closed){
      const prev=player?.sessions?.[cmd.session];
      if(prev&&cmd.seq<=prev.seq){
        lastError=prev.error;
        if(cmd.seq===prev.seq)cues=prev.cues;
      }
      else{
        cues=[];
        for(const action of cmd.actions){
          if(action?.type==='join'&&[1,2].includes(action.team)&&await lockCampus(env.DB,id,action.team)!==action.team){
            lastError='Your campus is already set';cues.push('blocked');continue;
          }
          const outcome=game.applyActions(id,name,[action],now);
          if(outcome.error)lastError=outcome.error;
          else if(action.type==='join')game.people[id].campusVerified=true;
          cues.push(...outcome.cues);
        }
        const p=game.people[id];if(p){p.sessions??={};p.sessions[cmd.session]={seq:cmd.seq,error:lastError,cues};}
        changed=true;
      }
    }
    let saved,revision=row?.revision??0;
    if(!closed&&(!row||changed)){
      saved=game.save();
      const json=JSON.stringify(saved);
      const result=row?await env.DB.prepare(`UPDATE ${table} SET state=?,revision=revision+1 WHERE id=? AND revision=? AND unixepoch()< ?`).bind(json,key,revision,deadline/1000).run()
        :await env.DB.prepare(`INSERT OR IGNORE INTO ${table}(id,revision,state) SELECT ?,1,? WHERE unixepoch()< ?`).bind(key,json,deadline/1000).run();
      if(!result.meta.changes)continue;
      revision++;
    }
    return {game,board:(saved??persisted??game.save()).board,revision,now,cues,error:closed&&cmd?'Match finished':lastError};
  }
  return null;
}

function matchView(result,id){
  const cached=result.version;
  return {...eventView(result.game,result.board,id,result.now,cached?cached.outposts??=outpostView(result.game):undefined),
    revision:result.revision,authenticated:!!id};
}

// Socket groups only accelerate delivery inside this instance. A sync always
// checks D1, so clients converge even when the host assigns different isolates.
const matchConnections=new WeakMap();
const sendBufferLimit=512*1024;

function connectionGroup(env,match){
  let matches=matchConnections.get(env.DB);
  if(!matches){matches=new Map();matchConnections.set(env.DB,matches);}
  if(!matches.has(match))matches.set(match,{peers:new Set(),latest:null});
  return matches.get(match);
}

function boardDelta(previous,next){
  if(next.revision>previous.revision+1)return null;
  if(previous.board===next.board)return [];
  if(next.revision!==previous.revision+1)return null;
  const comparisons=next.comparisons??=new WeakMap();
  if(comparisons.has(previous))return comparisons.get(previous);
  const before=previous.bytes??=atob(previous.board),after=next.bytes??=atob(next.board);
  let tiles=[];
  if(before.length!==after.length)return null;
  for(let tile=0;tile<after.length;tile++){
    const packed=after.charCodeAt(tile);
    if(before.charCodeAt(tile)!==packed)tiles.push([tile,packed]);
  }
  if(JSON.stringify(tiles).length+32>=next.board.length)tiles=null;
  comparisons.set(previous,tiles);
  return tiles;
}

function sendMatchFrame(peer,result,ack,error='',cues){
  const socket=peer.socket;
  if(socket.readyState!==1)return false;
  if(socket.bufferedAmount>sendBufferLimit){
    peer.previous=null;
    if(ack)socket.close(1013,'Match send buffer full');
    return false;
  }
  const previous=peer.previous;
  const version=result.version;
  const tiles=previous&&version.revision>=previous.revision?boardDelta(previous,version):null;
  const {state,...view}=matchView(result,peer.id);
  const frame=tiles?{...view,type:'delta',baseRevision:previous.revision,tiles,error,ack}:
    {...view,type:'snapshot',state,error,ack};
  version.outpostSignature??=JSON.stringify(view.outposts);
  if(tiles&&previous.outpostSignature===version.outpostSignature)delete frame.outposts;
  if(ack && cues)frame.cues=cues;
  try{socket.send(JSON.stringify(frame));}catch{
    // A Worker host may disallow pushes across request contexts. Leave this
    // connection's baseline intact and its own heartbeat will catch it up.
    return false;
  }
  peer.previous=version;
  return true;
}

function publishMatch(env,match,result,origin,ack){
  const group=connectionGroup(env,match);
  const previous=group.latest;
  const newer=!previous||result.revision>previous.revision;
  result.version=previous?.revision===result.revision?previous.version:{revision:result.revision,board:result.board};
  if(newer||(result.revision===previous.revision&&result.now>=previous.now))group.latest=result;
  const latest=group.latest;
  if(origin&&sendMatchFrame(origin,latest,ack,result.error,result.cues))group.peers.add(origin);
  if(newer){
    for(const peer of group.peers){
      if(peer!==origin)sendMatchFrame(peer,latest);
    }
  }
}

export function authorizeMatchSocket(request){
  if(request.method!=='GET')return reply({error:'Method unavailable'},405);
  if(crossOrigin(request))return reply({error:'Invalid origin'},403);
  return null;
}

// Accepts an already-open server socket from WebSocketPair or the local shim.
export function connectMatchSocket(request,env,socket,sunlit=false){
  if(authorizeMatchSocket(request)){socket.close(1008,'Match socket request rejected');return Promise.resolve();}
  const match=matchFor(sunlit),group=connectionGroup(env,match);
  const identity=liveIdentity(request);
  const peer={socket,id:'',previous:null};
  let ended=false,pending=0,queue=Promise.resolve();
  const remove=()=>{ended=true;group.peers.delete(peer);};
  const fail=(status,error,ack)=>{
    if(socket.readyState!==1)return;
    try{socket.send(JSON.stringify({type:'error',status,error,...ack}));}catch{remove();}
  };
  const update=async(cmd,ack)=>{
    const result=await advanceMatch(env,match,await identity,cmd);
    if(result)publishMatch(env,match,result,ended?undefined:peer,ack);
    else fail(503,'World busy; retry this batch',ack);
  };
  const enqueue=(job,ack)=>{
    if(ended)return queue;
    if(pending>=16){remove();socket.close(1013,'Match request queue full');return queue;}
    pending++;
    queue=queue.then(async()=>{
      if(!ended)await job();
    }).catch(error=>{
      console.error('Match socket request failed',error);
      fail(503,'World unavailable; try again',ack);
    }).finally(()=>pending--);
    return queue;
  };
  socket.addEventListener('close',remove);
  socket.addEventListener('error',remove);
  socket.addEventListener('message',({data})=>{
    const parsed=parseMatchMessage(data,match);
    enqueue(()=>{
      if(parsed.error)return fail(parsed.status,parsed.error,parsed.ack);
      if(parsed.cmd&&!peer.id)return fail(401,'Reload CampusWar with cookies enabled to join.',parsed.ack);
      return update(parsed.cmd,parsed.ack);
    },parsed.ack);
  });
  return enqueue(async()=>{
    peer.id=(await identity).id;
    await update();
  });
}

async function live(request,env,sunlit=false,lobby=false){
  const match=matchFor(sunlit);
  const identity=await liveIdentity(request);
  let cmd;
  if(request.method==='POST'&&!lobby){
    if(!identity.id)return reply({error:'Reload CampusWar with cookies enabled to join.'},401);
    if(crossOrigin(request))return reply({error:'Invalid origin'},403);
    if(!request.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'Expected JSON'},415);
    const parsed=parseMatchMessage(await request.text(),match);
    if(!parsed.cmd)return reply({error:parsed.error??'Invalid move batch'},parsed.status??400);
    cmd=parsed.cmd;
  }else if(request.method!=='GET')return reply({error:'Method unavailable'},405);
  const result=await advanceMatch(env,match,identity,cmd);
  if(!result)return reply({error:'World busy; retry this batch'},503);
  publishMatch(env,match,result);
  if(lobby){
    const {game,now}=result, me=game.people[identity.id];
    return reply({campus:me?.team??(await campusMembership(env.DB,identity.id))?.team??null,edition:match.spec.edition,closed:now>=deadline,deadline,authenticated:!!identity.id,
      me:me?{team:me.team}:null,land:game.world.land,players:game.online(now),scores:game.scores()});
  }
  return reply({...matchView(result,identity.id),error:result.error,...(cmd?{cues:result.cues??[]}: {})});
}

async function clanAccount(request, url, db) {
  try {
    const user = await identity(request);
    if (!user) return reply({ error: 'Reload CampusWar with cookies enabled to access your profile and clans.' }, 401);
    if (url.pathname === '/api/groups') return await handleClans(request, url, db, user);
    if (request.method === 'GET') return reply(await readProfile(db, user));
    const body = await postBody(request, url);
    return body instanceof Response ? body : await renamePlayer(db, user, body.name);
  } catch (error) {
    console.error(error);
    return reply({ error: 'Clan services are temporarily unavailable. Try again shortly.' }, 503);
  }
}

export default {async fetch(request,env,ctx){
  const url=new URL(request.url),path=url.pathname;
  if(path==='/api/onboarding')return onboarding(request,env.DB);
  if(path==='/api/groups'||path==='/api/profile')return clanAccount(request,url,env.DB);
  if(path==='/api/live/socket'||path==='/api/sunlit/socket'){
    const denial=authorizeMatchSocket(request); if(denial)return denial;
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
      return new Response('Expected WebSocket upgrade',{status:426,headers:{Upgrade:'websocket'}});
    if(typeof WebSocketPair==='undefined')return reply({error:'WebSocket upgrade unavailable'},501);
    const {0:client,1:server}=new WebSocketPair();
    server.accept();
    const connected=connectMatchSocket(request,env,server,path==='/api/sunlit/socket');
    ctx?.waitUntil(connected);
    return new Response(null,{status:101,webSocket:client});
  }
  if(path==='/api/live')return live(request,env);
  if(path==='/api/sunlit')return live(request,env,true);
  if(path==='/api/live/lobby')return live(request,env,false,true);
  if(path==='/api/sunlit/lobby')return live(request,env,true,true);
  const playing=path==='/sunlit'||path==='/battle'||(path==='/'&&url.searchParams.get('world')==='default');
  const file=playing?'game.html':path==='/'?'index.html':path==='/clans'?'clans.html':path.slice(1);
  const data=siteAssets[file];if(!Object.hasOwn(siteAssets,file))return new Response('Not found',{status:404});
  const ext=file.split('.').pop();const bytes=['webp','png','bin','gz','mp3'].includes(ext)?Uint8Array.from(atob(data),x=>x.charCodeAt(0)):data;
  const headers=new Headers({'Content-Type':assetTypes[ext]||'text/plain','Cache-Control':ext==='html'?'private, no-store':'no-cache'});
  const cookie=ext==='html'&&pageGuestCookie(request);
  if(cookie)headers.set('Set-Cookie',cookie);
  return new Response(bytes,{headers});
}};
