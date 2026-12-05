import {Atlas} from './atlas.js';
import {modelNames} from './sunlit.js';
import {setupMonumentGuide} from './monuments.js';
import {setupMascotBriefing} from './tutorial.js';
const $=id=>document.getElementById(id);
const sunlit=location.pathname==='/sunlit';
const lobbyPath=sunlit?'/':'/?world=classic';
const params = new URLSearchParams(location.search);
const practiceTeam = Number(params.get('practice'));
const isPractice = practiceTeam === 1 || practiceTeam === 2;
const tutorialPractice = isPractice && params.get('tutorial') === '1';
const matchName=(sunlit?'Sunlit Quad':'Campus event') + (isPractice ? ' practice' : '');
$('matchTitle').textContent=matchName;
document.title=matchName+' · CampusWar';
$('backLobby').href=$('chooseCampus').href=lobbyPath;
$('commandHome').href=lobbyPath;
$('commandTutorial').href=lobbyPath+(sunlit?'?':'&')+'tutorial=1';
function showCommand(active,moveFocus=true){
 $('viewport').inert=active;
 $('viewport').style.visibility=active?'hidden':'';
 $('command').hidden=!active;
 $('commandTheme').media=active?'all':'not all';
 const url=new URL(location.href);
 url.hash=active?'command':'';
 if(url.href!==location.href)history.replaceState(history.state,'',url);
 document.title=(active?'Command post · ':'')+matchName+' · CampusWar';
 if(moveFocus)$(active?'commandTitle':'atlas').focus({preventScroll:true});
}
$('commandMenu').onclick=()=>showCommand(true);
$('returnBattle').onclick=()=>showCommand(false);
showCommand(location.hash==='#command',location.hash==='#command');
for(const [button,dialog] of [['landmarkMenu','landmarks'],['guideTab','guide']]){
 $(button).onclick=()=>$(dialog).showModal();
}
function updateFullscreen(){
 const button=$('fullscreen');
 button.hidden=!document.fullscreenEnabled;
 const label=document.fullscreenElement?'Exit fullscreen':'Enter fullscreen';
 button.title=label;button.setAttribute('aria-label',label);
}
$('fullscreen').onclick=async()=>{
 try{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
 }catch{displayMessage('Fullscreen is unavailable in this browser view.');}
};
document.addEventListener('fullscreenchange',updateFullscreen);updateFullscreen();
let messageTimer;
function displayMessage(text){
 clearTimeout(messageTimer);
 const message=$('gameMessage');
 message.textContent=text;message.hidden=false;
 messageTimer=setTimeout(()=>{message.hidden=true;},6000);
}

async function startBattle(){
const dataPath=sunlit?'/sunlit-data/':'/';
const spec=await fetch(dataPath+'map.json').then(r=>r.json());
const names=['','Waterloo','Berkeley'],rarities=['Common','Uncommon','Rare','Epic','Legendary'];
const kinds=spec.buildingKinds??modelNames;
let atlas,refreshGuide,view,practice,mode=null,seq=0,pending=null,working=false,lastTutorial=0;
const queue=[],session=crypto.randomUUID();
const panel=document.createElement('section');panel.className='side-panel works standings-panel';panel.hidden=true;
panel.innerHTML='<h2>Progression</h2><p id="funds"></p><button id="recruit">Recruit 5 soldiers · 10 credits</button><p id="crate"></p><div class="blueprint"><span id="buildingModel" role="img" aria-label="Building model"></span><label>Building<select id="kind" aria-label="Building"></select></label></div> <button id="place">Build</button> <button id="upgrade">Upgrade</button><p id="function"></p><button id="fire">Launch silo</button><details><summary>Gift a teammate</summary><select id="recipient" aria-label="Recipient"></select><label> Credits <input id="credits" type="number" min="0" value="0"></label><label> Soldiers <input id="troops" type="number" min="0" value="0"></label><button id="send">Send gift</button></details><p id="feedback" role="status"></p>';
$('progression').append(panel);
$('recruit').onclick=()=>action({type:'recruit'});
const tips={Factory:'Each active factory produces one soldier per level per second. Your strongest active factory sets how many soldiers a click can spend.',Hospital:'Defenders within 2 + level tiles gain 20% effective defense while your campus controls the hospital.','Missile Silo':'Select your silo, then an enemy tile. Recharges in 30 seconds.','Auto Collect':'Collects ready crates from nearby depots your campus holds.',Gift:'Transfer up to 50 credits and soldiers per station level to a teammate.'};
for(const k of kinds)$('kind').add(new Option(k,k));
function buildingPreview(){
 const icon=$('buildingModel'),kind=$('kind').value;
 const tier=spec.buildingKinds ? view?.me?.crates[0]??0 : 0;
 icon.style.backgroundPositionX=(100*kinds.indexOf(kind)/(kinds.length-1))+'%';
 icon.style.backgroundPositionY=(tier*25)+'%';
 icon.setAttribute('aria-label',rarities[tier]+' '+kind);
 $('function').textContent=tips[kind];
}
if(spec.buildingKinds){
 $('buildingModel').classList.add('rarity-sprite');
 panel.querySelector('details').hidden=true;
}
if (isPractice) panel.querySelector('details').hidden = true;
$('kind').onchange=buildingPreview;buildingPreview();
function note(text){$('feedback').textContent=text;if($('command').hidden)displayMessage(text);}
function selectMode(type,msg){mode={type};showCommand(false);note(msg);}
$('place').onclick=()=>selectMode('build','Choose any empty land tile. Buildings operate on land your campus holds.');
$('upgrade').onclick=()=>selectMode('upgrade','Click one of your buildings.');
$('fire').onclick=()=>selectMode('silo','Click one of your missile silos.');
$('send').onclick=()=>action({type:'gift',to:$('recipient').value,money:$('credits').valueAsNumber,soldiers:$('troops').valueAsNumber});
function action(a){if(view?.closed)return;queue.push(a);void refresh();}
function tileClick(tile){
 if(!view?.me||view.closed)return;
 if(mode?.type==='silo'){const b=view.buildings.find(b=>b.mine&&b.tile===tile&&b.kind==='Missile Silo');if(!b){note('Choose your missile silo.');return;}mode={type:'launch',from:tile};note('Click an enemy tile.');return;}
 const a=mode?{...mode,tile,kind:$('kind').value}:{type:'click',tile};mode=null;action(a);
}
const eventLabel=$('eventStatus');
const showBriefing = setupMascotBriefing($);
function showTutorial(team) {
 if (lastTutorial === team) return;
 lastTutorial = team;
 if (isPractice && !tutorialPractice) return;
 if (!isPractice) {
  try {
   const key = 'campuswar-tutorial-' + team;
   if (localStorage.getItem(key)) return;
   localStorage.setItem(key, '1');
  } catch {}
 }
 showBriefing(team);
}
function paint(m){
 view=m;atlas.state=Uint8Array.from(atob(m.state),c=>c.charCodeAt(0));atlas.team=m.me?.team||0;
 atlas.objects=[...m.depots.map(d=>({tile:d.tile,depot:true,ready:d.ready<=m.now,label:d.ready<=m.now?'▣':'◷',name:d.ready<=m.now?'Ready crate':'Crate refills in '+Math.ceil((d.ready-m.now)/1000)+'s'})),...m.buildings.map(b=>({tile:b.tile,kind:b.kind,rarity:b.rarity,label:{Factory:'F',Hospital:'+',Gift:'G','Auto Collect':'A','Missile Silo':'M'}[b.kind],name:b.kind+' · level '+b.level}))];
 const bots = m.bots[1] + m.bots[2];
 $('online').textContent = (isPractice ? '' : (m.players[1]+m.players[2]) + ' online · ') + bots + ' bots';
 $('connection').textContent = isPractice ? 'Guest practice' : m.closed ? 'Final' : 'Live';
 document.body.classList.add('connected');
 $('wCount').textContent=m.scores[1]+' pts';$('bCount').textContent=m.scores[2]+' pts';
 const winner=m.scores[1]===m.scores[2]?'Tie':names[m.scores[1]>m.scores[2]?1:2]+' wins';
 eventLabel.textContent=m.closed?'Final score · '+winner+' · Waterloo '+m.scores[1]+' — Berkeley '+m.scores[2]:(sunlit?'Sunlit Quad':'Campus event')+' · Ends Dec 5 at 10:00 p.m. Toronto time';
 if (isPractice) eventLabel.textContent = 'Guest practice · Played in this tab';
 $('spectator').hidden=!!m.me||m.closed;
 $('joined').hidden=!m.me;panel.hidden=!m.me||m.closed;$('front').hidden=!m.me;
 if(m.me){
  if(!m.closed&&$('command').hidden)showTutorial(m.me.team);
  $('teamTitle').textContent='Your campus · '+names[m.me.team];
  $('funds').textContent=m.me.money+' credits · '+m.me.soldiers+' soldiers';
  const drops=m.me.crates;buildingPreview();$('crate').textContent=drops.length?rarities[drops[0]]+' crate · '+drops.length+' available':'Capture a ▣ supply depot to earn a crate.';
  $('place').disabled=$('upgrade').disabled=!drops.length;
  const prev=$('recipient').value;$('recipient').replaceChildren(...m.teammates.map(p=>new Option(p.name,p.id)));
  if(m.teammates.some(p=>p.id===prev))$('recipient').value=prev;
 }
 if(m.error)note(m.error);refreshGuide(atlas.state);atlas.queueDraw();
}
async function refresh(){
 if (!atlas) return;
 if (practice) {
  paint(practice.update(queue.splice(0)));
  return;
 }
 if(working)return;working=true;
 if(!pending&&queue.length)pending={session,seq:++seq,edition:spec.edition,actions:queue.splice(0,100)};
 try{
  const response=await fetch(sunlit?'/api/sunlit':'/api/live',pending?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending)}:{});
  if(!response.ok){if(response.status<500)pending=null;throw Error('Connection interrupted');}
  const m=await response.json();if(sunlit&&m.edition!==spec.edition){pending=null;queue.length=0;note('The map changed. Reload to continue.');return;}if(pending&&!m.error&&pending.actions.some(a=>a.type!=='click'))note('Action applied.');
  pending=null;paint(m);
 }catch{$('connection').textContent='Reconnecting';}finally{working=false;}
 if(queue.length&&!pending)setTimeout(refresh,0);
}
const terrain=await fetch(dataPath+'terrain.bin').then(r=>r.arrayBuffer());
const image=new Image();image.src=dataPath+'sunlit-board.webp';await image.decode();
const models=new Image();models.src=spec.buildingKinds?dataPath+'building-rarities.webp':'/sunlit-buildings.webp';await models.decode();
atlas=new Atlas($('atlas'),spec,new Uint8Array(terrain),image,tileClick);atlas.models=models;
refreshGuide=setupMonumentGuide(atlas,$('landmarkList'));
const list=$('landmarkList').querySelector('details');
list.open=true;list.querySelector('summary').hidden=true;
$('landmarkList').addEventListener('click',e=>{
 if(e.target.closest('.monument-row')){$('landmarks').close();$('atlas').focus({preventScroll:true});}
});
$('zoomIn').onclick=()=>atlas.scale(1.4);$('zoomOut').onclick=()=>atlas.scale(1/1.4);$('fit').onclick=()=>atlas.fit();
$('front').onclick=()=>atlas.focus(atlas.team);
$('focus').onclick=()=>{showCommand(false);atlas.focus(atlas.team);};
const odds=document.createElement('p');odds.textContent='Crate tiers: Common, Uncommon, Rare, Epic and Legendary. Rare or better: at least 20%. Legendary: at least 1%. Each tier doubles your build or upgrade strength.';$('guide').append(odds);
const legend=document.createElement('p');legend.textContent='▣ Ready depot · ◷ Refilling · F Factory · M Silo · A Collector · + Hospital · G Gift';$('guide').append(legend);
if(spec.buildingKinds){
 const gallery=document.createElement('section');gallery.className='rarity-gallery';gallery.id='rarities';
 const title=document.createElement('h2');title.textContent='Building rarities';gallery.append(title);
 for(const [tier,name] of rarities.entries()){
  const row=document.createElement('div');row.className='rarity-row';
  const label=document.createElement('h3');label.textContent=name;row.append(label);
  for(const [column,kind] of kinds.entries()){
   const model=document.createElement('figure'),sprite=document.createElement('span'),caption=document.createElement('figcaption');
   sprite.className='rarity-sprite';sprite.style.backgroundPosition=(column*50)+'% '+(tier*25)+'%';
   sprite.setAttribute('aria-hidden','true');caption.textContent=kind;model.append(sprite,caption);row.append(model);
  }
  gallery.append(row);
 }
 $('guide').append(gallery);
 legend.textContent='▣ Ready depot · ◷ Refilling. Gold monument markers are neutral. Red markers belong to rivals. Your campus’s markers clear on capture.';
}
if (isPractice) {
 const { GuestPractice } = await import('/practice/practice.js');
 practice = new GuestPractice(spec, new Uint8Array(terrain));
 queue.push({ type: 'join', team: practiceTeam });
}
await refresh();
if (isPractice) atlas.focus(practiceTeam);
setInterval(()=>{if(!view?.closed&&!document.hidden)void refresh();},700);
}
startBattle().catch(error=>{
 $('connection').textContent='Map unavailable';
 displayMessage('Could not load the map. Reload to reconnect.');
 console.error(error);
});
