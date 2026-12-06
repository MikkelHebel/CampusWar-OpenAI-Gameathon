import http from 'node:http';
import { readFileSync, createReadStream } from 'node:fs';
import { dirname, resolve, extname, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { WebSocketServer, WebSocket } from 'ws';
import { botCounts, botTurn } from './bots.js';
import { World } from './world.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(readFileSync(resolve(root,'public/map.json')));
const terrain = readFileSync(resolve(root,'public/terrain.bin'));
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webp':'image/webp', '.mp3':'audio/mpeg', '.txt':'text/plain', '.md':'text/plain', '.svg':'image/svg+xml'};
const publicFiles = new Set(['arena.html','audio.js','music.js','effects.js','campus-lobby.mp3','campus-map.mp3','campus-results.mp3','style.css','app.js','atlas.js','map.json','relief.webp','terrain.bin','mark.svg','sunlit.js','monuments.js','depot-stamp.js','monument-toronto.webp','monument-golden-gate.webp','monument-niagara.webp','monument-campus-hall.webp','monument-san-francisco.webp','company-apple.webp','company-nvidia.webp','company-velocity.webp']);

function serve(req, res) {
  const path = req.url.split('?')[0];
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  if (path === '/source.tar.gz') {
    res.writeHead(200, {'Content-Type':'application/gzip','Content-Disposition':'attachment; filename=campuswar-source.tar.gz'});
    if (req.method === 'HEAD') { res.end(); return; }
    const tar = spawn('tar',['-czf','-','LICENSE','licenses','public','src','tools','test','README.md','package.json','package-lock.json'],{cwd:root});
    tar.stdout.pipe(res);
    res.on('close',()=>tar.kill());
    tar.on('error',()=>res.destroy());
    return;
  }
  const name = path === '/' || path === '/index.html' ? 'arena.html' : path.slice(1);
  const allowedLicense = ['LICENSE','licenses/MAP.md','licenses/OpenFront-credits.md','licenses/OpenFront-assets.txt'].includes(name);
  if (!allowedLicense && (!publicFiles.has(name) || basename(name) !== name)) { res.writeHead(404).end(); return; }
  const file = createReadStream(resolve(root,allowedLicense ? '' : 'public',name));
  file.on('error',()=>{ if (!res.headersSent) res.writeHead(404); res.end(); });
  file.on('open',()=>{
    res.writeHead(200,{'Content-Type':types[extname(name)] || (name === 'LICENSE' ? 'text/plain':'application/octet-stream'),'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    if (req.method === 'HEAD') { file.destroy(); res.end(); } else file.pipe(res);
  });
}

export function createArena(world = new World(spec, terrain)) {
  const server = http.createServer(serve);
  const sockets = new WebSocketServer({server, path:'/live',maxPayload:1024,perMessageDeflate:false});
  const players = [0,0,0];
  let revision = 0, presenceChanged = false;
  function snapshot(ws) {
    ws.send(JSON.stringify({type:'snapshot',revision, state:world.snapshot(), counts:world.counts, land:world.land, players,bots:botCounts(players),team:ws.team}));
  }
  sockets.on('connection',ws=>{
    ws.team = 0;
    ws.lastClick = 0;
    snapshot(ws);
    ws.on('error',()=>ws.terminate());
    ws.on('message',(raw,binary)=>{
      if (binary) return;
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'join' && !ws.team && (msg.team === 1 || msg.team === 2)) {
        ws.team = msg.team;
        players[ws.team]++;
        presenceChanged = true;
        ws.send(JSON.stringify({type:'joined',team:ws.team}));
      } else if (msg.type === 'click' && ws.team && Number.isSafeInteger(msg.id) && msg.id > ws.lastClick) {
        ws.lastClick = msg.id;
        const neutral = world.grid.playable(msg.tile) && !world.grid.owner(msg.tile);
        const applied = neutral ? world.captureArea(ws.team,msg.tile).length > 0 : world.click(ws.team,msg.tile);
        if (applied) ws.accepted = msg.id;
      } else if (msg.type === 'sync') snapshot(ws);
    });
    ws.on('close',()=>{ if (ws.team) { players[ws.team]--; presenceChanged = true; } });
  });
  const timer = setInterval(()=>{
    if (!world.dirty.size && !presenceChanged) return;
    const tiles = Array.from(world.dirty,t=>[t,world.packed(t)]);
    world.dirty.clear();
    presenceChanged = false;
    const delta = JSON.stringify({type:'delta',revision:++revision,tiles,counts:world.counts,players,bots:botCounts(players)});
    for (const ws of sockets.clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (ws.bufferedAmount > 1024*1024) { ws.terminate(); continue; }
      ws.send(delta);
      if (ws.accepted) {
        ws.send(JSON.stringify({type:'applied',id:ws.accepted,revision}));
        ws.accepted = 0;
      }
    }
  },50);
  const botTimer = setInterval(()=>{
    if (sockets.clients.size) botTurn(world,botCounts(players));
  },1000);
  function close() {
    clearInterval(botTimer);
    clearInterval(timer);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
    return new Promise(resolveClose=>server.close(resolveClose));
  }
  return {server,world,close};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const arena = createArena();
  const port = Number(process.env.PORT || 4173);
  arena.server.listen(port, process.env.HOST || '0.0.0.0',()=>console.log('CampusWar is live at http://localhost:'+arena.server.address().port));
}
