// Build injects siteAssets, campusMap and campusTerrain into the worker module.
const assetTypes={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',webp:'image/webp',svg:'image/svg+xml',bin:'application/octet-stream',gz:'application/gzip',md:'text/plain',txt:'text/plain'};
const cachedTerrain=Uint8Array.from(atob(campusTerrain),c=>c.charCodeAt(0));
const sunlitSpec=JSON.parse(siteAssets['sunlit-data/map.json']);
const sunlitTerrain=Uint8Array.from(atob(siteAssets['sunlit-data/terrain.bin']),c=>c.charCodeAt(0));
function reply(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store'}});}
async function memberId(request){
  const uid=request.headers.get('oai-authenticated-user-id');
  return uid?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uid))),x=>x.toString(16).padStart(2,'0')).join(''):'';
}
async function campusMembership(db,id){
  return id?await db.prepare('SELECT team, welcomed FROM campus_membership WHERE user_id=?').bind(id).first():null;
}
async function lockCampus(db,id,team){
  await db.prepare('INSERT INTO campus_membership(user_id,team,welcomed) VALUES (?,?,1) ON CONFLICT(user_id) DO UPDATE SET team=excluded.team, welcomed=1 WHERE campus_membership.team IS NULL').bind(id,team).run();
  return (await campusMembership(db,id)).team;
}
async function onboarding(request,db){
  const id=await memberId(request);
  if(request.method==='GET')return reply({authenticated:!!id, team:(await campusMembership(db,id))?.team??null});
  if(request.method!=='POST'||!id)return reply({error:'Sign in required'},403);
  const body=await postBody(request,new URL(request.url));
  if(body instanceof Response)return body;
  if(body?.welcome===true){
    const result=await db.prepare('INSERT INTO campus_membership(user_id,welcomed) VALUES (?,1) ON CONFLICT(user_id) DO UPDATE SET welcomed=1 WHERE campus_membership.welcomed=0').bind(id).run();
    return reply({first:!!result.meta.changes});
  }
  if(![1,2].includes(body?.team))return reply({error:'Choose a campus'},400);
  return reply({team:await lockCampus(db,id,body.team)});
}
async function live(request,env,sunlit=false,lobby=false){
  const spec=sunlit?sunlitSpec:campusMap, terrain=sunlit?sunlitTerrain:cachedTerrain;
  const table=sunlit?"sunlit_world":"campus_event", key=sunlit?spec.edition:1;
  const uid=request.headers.get('oai-authenticated-user-id');
  const name=request.headers.get('oai-authenticated-user-full-name')||'Player';
  const id=await memberId(request);
  let cmd=null;
  if(lobby&&request.method!=='GET')return reply({error:'Method unavailable'},405);
  if(request.method==='POST'){
    if(!id)return reply({error:'Sign in to join'},401);
    if(request.headers.get('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin)return reply({error:'Invalid origin'},403);
    if(!request.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'Expected JSON'},415);
    const raw=await request.text();if(raw.length>32000)return reply({error:'Batch too large'},413);
    try{cmd=JSON.parse(raw);}catch{return reply({error:'Invalid JSON'},400);}
    if(sunlit && cmd?.edition!==spec.edition)return reply({error:'The map changed. Reload to continue.'},409);
    if(!cmd||!Array.isArray(cmd.actions)||!cmd.actions.length||cmd.actions.length>100||!/^[a-f0-9-]{36}$/.test(cmd.session)||!Number.isSafeInteger(cmd.seq)||cmd.seq<1)return reply({error:'Invalid move batch'},400);
  }else if(request.method!=='GET')return reply({error:'Method unavailable'},405);
  for(let attempt=0;attempt<8;attempt++){
    const row=await env.DB.prepare(`SELECT revision, state FROM ${table} WHERE id=?`).bind(key).first();
    const now=Date.now(),closed=now>=deadline;
    const game=new EventGame(spec,terrain,now,row?JSON.parse(row.state):null);
    let changed=game.tick(now),lastError='';
    const player=game.people[id];
    if(player&&!closed&&!player.campusVerified){
      const membership=await campusMembership(env.DB,id);
      if(membership?.team){player.team=membership.team;player.campusVerified=true;changed=true;}
    }
    if(player&&!closed&&now-player.seen>=10000){player.seen=now;changed=true;}
    if(cmd&&!closed){
      const prev=player?.sessions?.[cmd.session];
      if(prev&&cmd.seq<=prev.seq){lastError=prev.error;}
      else{
        for(const a of cmd.actions){
          if(a?.type==='join'&&[1,2].includes(a.team)&&await lockCampus(env.DB,id,a.team)!==a.team){lastError='Your campus is already set';continue;}
          const e=game.act(id,name,a,now);if(e)lastError=e;}
        const p=game.people[id];if(p){p.sessions??={};p.sessions[cmd.session]={seq:cmd.seq,error:lastError};}
        changed=true;
      }
    }
    let saved,revision=row?.revision??0;
    if(!row||changed){
      saved=game.save();
      const json=JSON.stringify(saved);
      const result=row?await env.DB.prepare(`UPDATE ${table} SET state=?,revision=revision+1 WHERE id=? AND revision=? AND unixepoch()< ?`).bind(json,key,revision,deadline/1000).run()
        :await env.DB.prepare(`INSERT OR IGNORE INTO ${table}(id,revision,state) VALUES (?,1,?)`).bind(key,json).run();
      if(!result.meta.changes)continue;
      revision++;
    }
    const me=game.people[id];const players=game.online(now);
    if(lobby)return reply({campus:me?.team??(await campusMembership(env.DB,id))?.team??null,edition:spec.edition,closed,deadline,authenticated:!!uid,
      me:me?{team:me.team}:null,land:game.world.land,players,scores:game.scores()});
    return reply({
      ...eventView(game, (saved??game.save()).board, id, now),
      revision, authenticated: !!uid, error: closed && cmd ? 'Match finished' : lastError
    });
  }
  return reply({error:'World busy; retry this batch'},503);
}
async function clanAccount(request, url, db) {
  const signedIn = request.headers.get('oai-authenticated-user-id');
  try {
    const user = signedIn ? await identity(request) : null;
    if (url.pathname === '/api/groups') return await handleClans(request, url, db, user);
    if (request.method === 'GET') {
      if (user) return reply(await readProfile(db, user));
      return reply({ authenticated: false, name: null, nextChangeAt: 0, now: Date.now() });
    }
    if (!user) return reply({ error: 'Sign in with ChatGPT to change your username.' }, 403);
    const body = await postBody(request, url);
    return body instanceof Response ? body : await renamePlayer(db, user, body.name);
  } catch (error) {
    console.error(error);
    return reply({ error: 'Clan services are temporarily unavailable. Try again shortly.' }, 503);
  }
}

export default {async fetch(request,env){
  const url = new URL(request.url);
  const path = url.pathname;
  if(path==='/api/onboarding')return onboarding(request,env.DB);
  if (path === '/api/groups' || path === '/api/profile') return clanAccount(request, url, env.DB);
  if(path==='/api/live')return live(request,env);
  if(path==='/api/sunlit')return live(request,env,true);
  if(path==='/api/live/lobby')return live(request,env,false,true);
  if(path==='/api/sunlit/lobby')return live(request,env,true,true);
  const file=path==='/'?'index.html':
    path==='/sunlit'||path==='/battle'?'game.html':path==='/clans'?'clans.html':path.slice(1);
  const data=siteAssets[file];if(!Object.hasOwn(siteAssets,file))return new Response('Not found',{status:404});
  const ext=file.split('.').pop();const bytes=['webp','bin','gz'].includes(ext)?Uint8Array.from(atob(data),x=>x.charCodeAt(0)):data;
  return new Response(bytes,{headers:{'Content-Type':assetTypes[ext]||'text/plain','Cache-Control':'no-cache'}});
}};
