import { Atlas } from './atlas.js';
import { mountAudio } from './audio.js';
import { unlockEffects, playEffect } from './effects.js';

const $=id=>document.getElementById(id);
const paths={
  map:'M2 5l6-2 8 3 6-2v15l-6 2-8-3-6 2z M8 3v15 M16 6v15',book:'M3 4q5-2 9 2 4-4 9-2v14q-5-2-9 2-4-4-9-2z M12 6v14',
  globe:'M12 2a10 10 0 1 0 .01 0 M2 12h20 M12 2c-5 5-5 15 0 20 5-5 5-15 0-20',users:'M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2 M9 4a3 3 0 1 0 .01 0 M16 4a3 3 0 0 1 0 6 M18 14a4 4 0 0 1 3 4v2',
  layers:'M2 8l10-5 10 5-10 5z M2 12l10 5 10-5 M2 16l10 5 10-5',flag:'M5 22V3q3-2 7 0t7 0v11q-3 2-7 0t-7 0',
  chart:'M3 20h18 M6 15v-4 M12 15V5 M18 15V8',fit:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  target:'M12 4a8 8 0 1 0 .01 0 M12 1v5 M12 18v5 M1 12h5 M18 12h5 M12 10a2 2 0 1 0 .01 0',zoom:'M10 3a7 7 0 1 0 .01 0 M15 15l6 6',pan:'M12 2v20 M2 12h20 M9 5l3-3 3 3 M9 19l3 3 3-3 M5 9l-3 3 3 3 M19 9l3 3-3 3',download:'M12 2v13 M6 10l6 6 6-6 M3 17v4h18v-4'
};
for(const i of document.querySelectorAll('[data-icon]'))i.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[i.dataset.icon]+'"/></svg>';

function drawCampus(canvas,team){
  const g=canvas.getContext('2d');g.scale(2,2);g.strokeStyle=team===1?'#c8aa70':'#9abacf';g.lineWidth=.8;
  function line(points){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();}
  if(team===1){
    line([[2,65],[2,39],[43,28],[75,36],[75,62]]);line([[4,38],[44,32],[75,39]]);line([[43,29],[43,64]]);
    line([[48,30],[48,21],[70,14],[99,23],[99,64]]);line([[70,14],[70,34]]);line([[74,37],[107,30],[107,65]]);
    for(let x=8;x<43;x+=5)line([[x,41-(x-8)*.21],[x,63]]);
    for(let y=42;y<65;y+=5){line([[3,y],[43,y-8],[74,y-2]]);line([[77,y],[106,y-7]]);}
    for(let x=78;x<108;x+=5)line([[x,38-(x-78)*.22],[x,65]]);
  }else{
    line([[24,65],[27,55],[32,55],[32,50],[50,50],[50,55],[55,55],[57,65]]);
    line([[35,50],[36,19],[34,18],[35,15],[41,2],[47,15],[48,18],[46,19],[47,50]]);
    line([[35,15],[47,15]]);line([[36,19],[46,19]]);line([[38,30],[44,30]]);line([[39,32],[39,47]]);line([[43,32],[43,47]]);
    g.beginPath();g.arc(41,25,2.6,0,2*Math.PI);g.stroke();
    for(let x=58;x<102;x+=6)line([[x,58],[x,64]]);
    line([[51,57],[63,49],[96,49],[106,56],[53,56]]);line([[5,64],[5,55],[14,49],[24,54],[24,62]]);
  }
}
let ws,atlas,team=0,id=0,revision=0,ready=false,retry=400;
const setMusicScene = mountAudio($('audio-controls'));
function updateMusicScene() {
  setMusicScene(team && !$('guide').open ? 'map' : 'lobby');
}
let preferred=0;
try{preferred=Number(localStorage.getItem('campus-front-team'));}catch{}
const names=['','Waterloo','Berkeley'];
for(let i=1;i<=2;i++){
  const btn=document.createElement('button');btn.className='campus '+(i===2?'blue':'');btn.disabled=true;
  btn.innerHTML='<span class="region">'+(i===1?'Ontario':'California')+'</span><strong>'+names[i]+'</strong><span aria-hidden="true" class="arrow">→</span><canvas aria-hidden="true" width="216" height="132"></canvas>';
  btn.setAttribute('aria-label','Join '+names[i]);drawCampus(btn.querySelector('canvas'),i);
  btn.addEventListener('click',()=>{if(ready)ws.send(JSON.stringify({type:'join',team:i}));});$('teams').append(btn);
}
function status(label,live){$('connection').textContent=label;document.body.classList.toggle('connected',live);for(const b of $('teams').children)b.disabled=!live;}
function scoreboard(m){
  $('online').textContent=(m.players[1]+m.players[2])+' online'+(m.bots ? ' · '+(m.bots[1]+m.bots[2])+' bots' : '');
  $('wCount').textContent=m.counts[1].toLocaleString()+' tiles';$('bCount').textContent=m.counts[2].toLocaleString()+' tiles';
  $('wm').style.width=(100*m.counts[1]/atlas.landCount)+'%';$('bm').style.width=(100*m.counts[2]/atlas.landCount)+'%';
  $('neutralCount').textContent=(atlas.landCount-m.counts[1]-m.counts[2]).toLocaleString()+' neutral land tiles';
}
function joined(next){
  const first=team!==next;team=next;atlas.team=team;preferred=team;
  try{localStorage.setItem('campus-front-team',String(team));}catch{}
  $('choose').hidden=true;$('joined').hidden=false;$('front').hidden=false;
  $('teamTag').textContent='YOUR CAMPUS';$('teamTag').style.color=team===1?'var(--gold)':'var(--blue)';
  $('teamTitle').textContent=team===1?'University of Waterloo':'UC Berkeley';
  if(first){atlas.focus(team);updateMusicScene();playEffect('confirm');}
}
function connect(){
  const socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/live');ws=socket;
  socket.onmessage=e=>{
    if(socket!==ws)return;
    const m=JSON.parse(e.data);
    if(m.type==='snapshot'){
      atlas.state=Uint8Array.from(atob(m.state),s=>s.charCodeAt(0));atlas.landCount=m.land;revision=m.revision;
      ready=true;retry=400;status('Live',true);scoreboard(m);atlas.queueDraw();
      if(!m.team&&(preferred===1||preferred===2))socket.send(JSON.stringify({type:'join',team:preferred}));
    }else if(m.type==='joined')joined(m.team);
    else if(m.type==='applied')playEffect('hit');
    else if(m.type==='delta'){
      if(!ready)return;
      if(m.revision!==revision+1){ready=false;socket.send('{"type":"sync"}');return;}
      revision=m.revision;for(const [tile,val] of m.tiles)atlas.state[tile]=val;
      scoreboard(m);atlas.queueDraw();
    }
  };
  socket.onclose=()=>{if(socket!==ws)return;ready=false;status('Reconnecting',false);setTimeout(connect,retry);retry=Math.min(4000,retry*2);};
}
const guide=$('guide');$('guideTab').onclick=()=>{guide.showModal();updateMusicScene();};
guide.addEventListener('close',updateMusicScene);
$('battleTab').onclick=()=>{guide.close();atlas?.fit();};
guide.addEventListener('click',e=>{if(e.target===guide)guide.close();});
async function start(){
  const relief=new Image();relief.src='/relief.webp';
  const [spec,bytes]=await Promise.all([fetch('/map.json').then(r=>r.json()),fetch('/terrain.bin').then(r=>r.arrayBuffer()),relief.decode()]);
  atlas=new Atlas($('atlas'),spec,new Uint8Array(bytes),relief,tile=>{
    unlockEffects();
    if(!team){$('teams').firstElementChild.focus();return;}
    if(ready&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:'click',tile,id:++id}));
  });
  $('zoomIn').onclick=()=>atlas.scale(1.4);$('zoomOut').onclick=()=>atlas.scale(1/1.4);$('fit').onclick=()=>atlas.fit();$('front').onclick=$('focus').onclick=()=>atlas.focus(team);
  connect();
}
start().catch(error=>{status('Map unavailable',false);console.error(error);});
