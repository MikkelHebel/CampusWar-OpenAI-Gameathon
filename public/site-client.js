import {Atlas} from './atlas.js';
import {MatchSocket} from './match-socket.js';
import {LiveBoard} from './live-board.js';
import {World} from '/practice/world.js';
import {modelNames} from './sunlit.js';
import {setupMonumentGuide} from './monuments.js';
import {setupMascotBriefing} from './tutorial.js';
import {mountAudio} from './audio.js';
import {playEffect,playActionEffects,unlockEffects} from './effects.js';
import {matchEffects} from './game-audio.js';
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
const canvas=$('atlas'), mapMenu=$('mapMenu');
const setMusicScene=mountAudio($('audio-controls'));
const confirmEffects=matchEffects(playActionEffects);
let unlocked,matchClosed=false;
function updateMusic(){
 setMusicScene(matchClosed?'results':document.querySelector('dialog[open]')?'lobby':'map');
}
const menuChanges=new MutationObserver(updateMusic);
for(const dialog of document.querySelectorAll('dialog'))menuChanges.observe(dialog,{attributes:true,attributeFilter:['open']});
for(const event of ['pointerdown','pointerup','keydown']){
 document.addEventListener(event,e=>{if(e.isTrusted)unlocked=unlockEffects();},{capture:true,passive:true});
}
updateMusic();
let refreshPanels=()=>{};
function openMapMenu(){
 if(!document.querySelector('dialog[open]')){mapMenu.showModal();refreshPanels();}
}
function returnToMap(){
 document.querySelector('dialog[open]')?.close();
 canvas.focus({preventScroll:true});
}
$('keyboardMenu').onclick=openMapMenu;
canvas.addEventListener('contextmenu',event=>{
 event.preventDefault();
 openMapMenu();
});
document.addEventListener('keydown',event=>{
 if(event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.target.closest?.('input, select, textarea'))return;
 const menuKey=event.key.toLowerCase()==='m'||event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10');
 if(!menuKey)return;
 event.preventDefault();
 if(document.querySelector('dialog[open]'))returnToMap();
 else openMapMenu();
});
for(const dialog of document.querySelectorAll('dialog')){
 dialog.addEventListener('close',()=>{
  if(!document.querySelector('dialog[open]'))canvas.focus({preventScroll:true});
 });
}
for(const [button,dialog] of [['commandMenu','command'],['landmarkMenu','landmarks'],['guideTab','guide']]){
 $(button).onclick=()=>{mapMenu.close();$(dialog).showModal();refreshPanels();};
}
function updateFullscreen(){
 const button=$('fullscreen');
 button.hidden=!document.fullscreenEnabled;
 const label=document.fullscreenElement?'Exit fullscreen':'Enter fullscreen';
 button.textContent=label;button.setAttribute('aria-label',label);
}
$('fullscreen').onclick=async()=>{
 try{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
 }catch{displayMessage('Fullscreen is unavailable in this browser view.');}
};
document.addEventListener('fullscreenchange',updateFullscreen);updateFullscreen();
function displayMessage(text){
 $('gameMessage').textContent=text;
 $('menuMessage').textContent=text;
}

async function startBattle(){
const dataPath=sunlit?'/sunlit-data/':'/';
const spec=await fetch(dataPath+'map.json').then(r=>r.json());
const names=['','Waterloo','Berkeley'],rarities=['Common','Uncommon','Rare','Epic','Legendary'];
const kinds=spec.buildingKinds??modelNames;
let atlas,refreshGuide,view,practice,matchSocket,liveBoard,mode=null;

const panel=document.createElement('section');panel.className='side-panel works';panel.hidden=true;
panel.innerHTML='<h2>Progression</h2><p id="funds"></p><button id="recruit" data-game-order>Recruit 5 soldiers · 10 credits</button><p id="crate"></p><div class="blueprint"><span id="buildingModel" role="img" aria-label="Building model"></span><label>Building<select id="kind" aria-label="Building"></select></label></div> <button id="place">Build</button> <button id="upgrade">Upgrade</button><p id="function"></p><button id="fire">Launch silo</button><details><summary>Gift a teammate</summary><select id="recipient" aria-label="Recipient"></select><label> Credits <input id="credits" type="number" min="0" value="0"></label><label> Soldiers <input id="troops" type="number" min="0" value="0"></label><button id="send" data-game-order>Send gift</button></details><p id="feedback" role="status"></p>';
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
function note(text){$('feedback').textContent=text;if(!$('command').open)displayMessage(text);}
function selectMode(type,msg){mode={type};$('command').close();$('atlas').focus({preventScroll:true});note(msg);}
$('place').onclick=()=>selectMode('build','Choose any empty land tile. Buildings operate on land your campus holds.');
$('upgrade').onclick=()=>selectMode('upgrade','Click one of your buildings.');
$('fire').onclick=()=>selectMode('silo','Click one of your missile silos.');
$('send').onclick=()=>action({type:'gift',to:$('recipient').value,money:$('credits').valueAsNumber,soldiers:$('troops').valueAsNumber});
function action(a){
 if(!view?.me||view.closed)return;
 if(practice){receive(practice.update([a]),[a]);return;}
 if(!matchSocket?.submit(a)){note('Waiting for a live connection.');return;}
 if(liveBoard.predict(a,view.me.team))atlas.queueDraw();
}
function tileClick(tile){
 if(!view?.me||view.closed||document.querySelector('dialog[open]'))return;
 if(mode?.type==='silo'){const b=view.buildings.find(b=>b.mine&&b.tile===tile&&b.kind==='Missile Silo');if(!b){note('Choose your missile silo.');return;}mode={type:'launch',from:tile};note('Click an enemy tile.');return;}
 const a=mode?{...mode,tile,kind:$('kind').value}:{type:'click',tile};mode=null;action(a);
}
const eventLabel=$('eventStatus');
let lastObjects='';
function receive(frame,settled=[],error=''){
 void confirmEffects(frame?.cues,settled,unlocked);
 const changed=liveBoard.applyFrame(frame??{},settled);
 let redraw=changed;
 if(frame){
  const wasTeam=atlas.team;
  const ended=Boolean(frame.closed && view && !view.closed);
  view={...view,...frame};
  if(matchClosed!==Boolean(view.closed)){matchClosed=Boolean(view.closed);updateMusic();}
  if(ended && view.me && view.scores[view.me.team]>view.scores[3-view.me.team])playEffect('win');
  // Keep the encoded wire board out of subsequent UI updates.
  delete view.state;delete view.tiles;delete view.cues;
  atlas.team=view.me?.team||0;
  const objects=[...view.depots.map(d=>({tile:d.tile,depot:true,ready:d.ready<=view.now,name:d.ready<=view.now?'Ready crate':'Refilling depot'})),
   ...view.buildings.map(b=>({tile:b.tile,kind:b.kind,rarity:b.rarity,name:b.kind+' · level '+b.level}))];
  const key=JSON.stringify(objects);
  if(key!==lastObjects){lastObjects=key;atlas.objects=objects;redraw=true;}
  if(wasTeam!==atlas.team)redraw=true;
  $('connection').textContent=isPractice?'Guest practice':view.closed?'Final':'Live';
  document.body.classList.add('connected');
  if(document.querySelector('dialog[open]'))refreshPanels();
 }
 if(redraw)atlas.queueDraw();
 if(error||frame?.error)note(error||frame.error);
 else if(settled.some(a=>a.type!=='click'))note('Action applied.');
}
refreshPanels=()=>{
 if(!view)return;
 const m=view;
 if($('landmarks').open){refreshGuide(atlas.state);return;}
 const bots = m.bots[1] + m.bots[2];
 $('online').textContent = (isPractice ? '' : (m.players[1]+m.players[2]) + ' online · ') + bots + ' bots';
 $('wCount').textContent=m.scores[1]+' pts';$('bCount').textContent=m.scores[2]+' pts';
 const winner=m.scores[1]===m.scores[2]?'Tie':names[m.scores[1]>m.scores[2]?1:2]+' wins';
 eventLabel.textContent=m.closed?'Final score · '+winner+' · Waterloo '+m.scores[1]+' — Berkeley '+m.scores[2]:(sunlit?'Sunlit Quad':'Campus event')+' · Ends Dec 5 at 10:00 p.m. Toronto time';
 if (isPractice) eventLabel.textContent = 'Guest practice · Played in this tab';
 $('spectator').hidden=!!m.me||m.closed;
 $('joined').hidden=!m.me;panel.hidden=!m.me||m.closed;$('front').hidden=!m.me;
 if(m.me){
  $('teamTitle').textContent='Your campus · '+names[m.me.team];
  $('funds').textContent=m.me.money+' credits · '+m.me.soldiers+' soldiers';
  const drops=m.me.crates;buildingPreview();$('crate').textContent=drops.length?rarities[drops[0]]+' crate · '+drops.length+' available':'Capture a ▣ supply depot to earn a crate.';
  $('place').disabled=$('upgrade').disabled=!drops.length;
  const prev=$('recipient').value;$('recipient').replaceChildren(...m.teammates.map(p=>new Option(p.name,p.id)));
  if(m.teammates.some(p=>p.id===prev))$('recipient').value=prev;
 }
};
const getImage=async url=>{
 const image=new Image();image.src=url;await image.decode();return image;
};
const [terrain,image,models]=await Promise.all([
 fetch(dataPath+'terrain.bin').then(r=>r.arrayBuffer()),
 getImage(dataPath+'sunlit-board.webp'),
 getImage(spec.buildingKinds?dataPath+'building-rarities.webp':'/sunlit-buildings.webp')
]);
const bytes=new Uint8Array(terrain);
atlas=new Atlas(canvas,spec,bytes,image,tileClick);atlas.models=models;atlas.onMenu=openMapMenu;
liveBoard=new LiveBoard(spec,bytes,atlas.state,World);
refreshGuide=setupMonumentGuide(atlas,$('landmarkList'));
const list=$('landmarkList').querySelector('details');
list.open=true;list.querySelector('summary').hidden=true;
$('landmarkList').addEventListener('click',e=>{
 if(e.target.closest('.monument-row')){$('landmarks').close();$('atlas').focus({preventScroll:true});}
});
for(const [button,move] of [
 ['zoomIn',()=>atlas.scale(1.4)],['zoomOut',()=>atlas.scale(1/1.4)],
 ['fit',()=>atlas.fit()],['front',()=>atlas.focus(atlas.team)]
]){
 $(button).onclick=()=>{move();returnToMap();};
}
$('focus').onclick=()=>{$('command').close();atlas.focus(atlas.team);$('atlas').focus({preventScroll:true});};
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
if(!document.querySelector('dialog[open]'))canvas.focus({preventScroll:true});
if(isPractice){
 const {GuestPractice}=await import('/practice/practice.js');
 practice=new GuestPractice(spec,bytes);
 receive(practice.update([{type:'join',team:practiceTeam}]));
 if(tutorialPractice){atlas.focus(practiceTeam);setupMascotBriefing($)(practiceTeam);}
 setInterval(()=>{if(!document.hidden)receive(practice.update());},1000);
}else{
 const path=sunlit?'/api/sunlit/socket':'/api/live/socket';
 matchSocket=new MatchSocket(path,spec.edition,receive,status=>{
  $('connection').textContent=status;
  document.body.classList.remove('connected');
 });
 window.addEventListener('pagehide',()=>matchSocket.stop());
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
}
}
startBattle().catch(error=>{
 $('connection').textContent='Map unavailable';
 displayMessage('Could not load the map. Reload to reconnect.');
 openMapMenu();
 console.error(error);
});
