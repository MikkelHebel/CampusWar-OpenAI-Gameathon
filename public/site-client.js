import {Atlas} from './atlas.js';
import {setupMonumentGuide} from './monuments.js';
import {MatchSocket} from './match-socket.js';
import {LiveBoard} from './live-board.js';
import {World} from '/practice/world.js';
import {buildingPrices,voyageCost} from '/practice/event.js';
import {modelNames} from './sunlit.js';
import {setupMascotBriefing,onboardingRequest,practiceCampus,takeFirstBriefing} from './tutorial.js';
import {mountAudio} from './audio.js';
import {playEffect,playActionEffects,unlockEffects} from './effects.js';
import {matchEffects} from './game-audio.js';
import {flyCrateToSupply} from './crate-flight.js';
import {setupCrateDraw} from './crate-draw.js';
const $=id=>document.getElementById(id);
const params = new URLSearchParams(location.search);
if(location.pathname!=='/' || params.get('world')!=='default'){
 params.set('world','default');
 history.replaceState(history.state,'','/?'+params+location.hash);
}
let practiceTeam = Number(params.get('practice'));
const isPractice = practiceTeam === 1 || practiceTeam === 2;
const canvas=$('atlas');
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
for(const dialog of document.querySelectorAll('dialog')){
 dialog.addEventListener('close',()=>{
  if(!document.querySelector('dialog[open]'))canvas.focus({preventScroll:true});
 });
}
$('guideTab').onclick=()=>$('guide').showModal();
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
const dataPath='/sunlit-data/';
const spec=await fetch(dataPath+'map.json').then(r=>r.json());
const names=['','Waterloo','Berkeley'],rarities=['Common','Uncommon','Rare','Epic','Legendary'];
const kinds=spec.buildingKinds??modelNames;
let atlas,view,practice,matchSocket,liveBoard,mode=null;

const panel=$('progression');
const supply=setupCrateDraw({ $,rarities,kinds,hasRaritySprites:Boolean(spec.buildingKinds),action,deploy:selectBlueprint });
let blueprintKey;
function selectedBlueprint(){
 return view?.me?.blueprints.find(item=>item.id===$('keptBlueprint').value);
}
function refreshBlueprints(){
 const blueprints=view.me.blueprints;
 const key=blueprints.map(item=>item.id).join(',');
 const picker=$('keptBlueprint');
 if(key!==blueprintKey){
  blueprintKey=key;
  const previous=picker.value;
  picker.replaceChildren(...blueprints.map(item=>new Option(rarities[item.tier]+' '+item.kind,item.id)));
  if(blueprints.some(item=>item.id===previous))picker.value=previous;
 }
 const blueprint=selectedBlueprint();
 $('keptBlueprintRow').hidden=$('deployBlueprint').hidden=$('upgrade').hidden=!blueprint;
 $('upgrade').disabled=!blueprint||!view.buildings.some(b=>b.mine&&b.kind===blueprint.kind);
}
$('keptBlueprint').onchange=refreshBlueprints;
$('deployBlueprint').onclick=()=>selectBlueprint('build',selectedBlueprint());
$('recruit').onclick=()=>action({type:'recruit'});
const tips={Factory:'Each active factory produces one soldier per level per second. Your strongest active factory sets how many soldiers a click can spend.',Hospital:'Defenders within 2 + level tiles gain 20% effective defense while your campus controls the hospital.','Missile Silo':'Select your silo, then an enemy tile. Recharges in 30 seconds.','Auto Collect':'Collects ready crates from nearby depots your campus holds.',Gift:'Transfer up to 50 credits and soldiers per station level to a teammate.'};
for(const k of kinds)$('kind').add(new Option(k,k));
function buildingPreview(){
 const icon=$('buildingModel'),kind=$('kind').value;
 const tier=0;
 icon.style.backgroundPositionX=(100*kinds.indexOf(kind)/(kinds.length-1))+'%';
 icon.style.backgroundPositionY=(tier*25)+'%';
 icon.setAttribute('aria-label',rarities[tier]+' '+kind);
 $('kind').title=tips[kind];
 const button=$('place'), price=buildingPrices[kind];
 button.textContent='Build · '+price+' credits';
 button.disabled=!view?.me || view.me.money<price;
}
if(spec.buildingKinds){
 $('buildingModel').classList.add('rarity-sprite');
 panel.querySelector('details').hidden=true;
}
if (isPractice) panel.querySelector('details').hidden = true;
$('kind').onchange=buildingPreview;buildingPreview();
function note(text){displayMessage(text);}
function selectMode(type,msg,blueprint){mode=blueprint?{type,blueprint:blueprint.id}:{type};$('atlas').focus({preventScroll:true});note(msg);}
function selectBlueprint(type,blueprint){
 if(!blueprint)return;
 const message=type==='build'
  ? 'Choose an empty tile your campus controls for your '+blueprint.kind+'.'
  : 'Choose a '+blueprint.kind+' you own to add '+2**blueprint.tier+' levels.';
 selectMode(type,message,blueprint);
}
canvas.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&mode){mode=null;note('Map order canceled.');}
});
$('place').onclick=()=>selectMode('build','Choose an empty tile your campus controls.');
$('upgrade').onclick=()=>selectBlueprint('upgrade',selectedBlueprint());
$('fire').onclick=()=>selectMode('silo','Click one of your missile silos.');
$('sail').onclick=()=>selectMode('sail','Choose a neutral coast across connected water.');
$('send').onclick=()=>action({type:'gift',to:$('recipient').value,money:$('credits').valueAsNumber,soldiers:$('troops').valueAsNumber});
function action(a){
 if(!view?.me||view.closed)return;
 if(practice){receive(practice.update([a]),[a]);return;}
 if(!matchSocket?.submit(a)){const message='Waiting for a live connection.';supply.fail([a],message);note(message);}
}
function tileClick(tile){
 if(!view?.me||view.closed||document.querySelector('dialog[open]'))return;
 if(mode?.type==='silo'){const b=view.buildings.find(b=>b.mine&&b.tile===tile&&b.kind==='Missile Silo');if(!b){note('Choose your missile silo.');return;}mode={type:'launch',from:tile};note('Click an enemy tile.');return;}
 if(mode?.type==='build'){
  if(!atlas.land(tile)||(atlas.state[tile]&3)!==view.me.team){note('Build on a tile your campus controls.');return;}
  if(view.buildings.some(b=>b.tile===tile)){note('Choose an empty tile.');return;}
 }
 if(mode?.type==='upgrade'){
  const blueprint=view.me.blueprints.find(item=>item.id===mode.blueprint);
  if(!blueprint||!view.buildings.some(b=>b.tile===tile&&b.mine&&b.kind===blueprint.kind)){
   note(blueprint?'Choose a '+blueprint.kind+' you own.':'Choose a kept blueprint in Command.');
   return;
  }
 }
 const a=mode?{...mode,tile,kind:$('kind').value}:{type:'click',tile};mode=null;action(a);
}
const eventLabel=$('eventStatus');
eventLabel.hidden=isPractice;
const pointFormat=new Intl.NumberFormat('en-US');
function paintScores(scores,previous){
 const total=scores[1]+scores[2];
 $('scoreShare').style.width=(total?100*scores[1]/total:50)+'%';
 for(const [team,countId,spriteId,direction] of [[1,'wCount','gooseRival',1],[2,'bCount','bearRival',-1]]){
  if(previous&&scores[team]===previous[team])continue;
  const score=$(countId);
  score.textContent=pointFormat.format(scores[team]);
  score.setAttribute('aria-label',names[team]+', '+score.textContent+' points');
  if(!previous||scores[team]<=previous[team]||window.matchMedia('(prefers-reduced-motion: reduce)').matches)continue;
  const sprite=$(spriteId);
  if(!sprite.animate||sprite.getAnimations().length)continue;
  sprite.animate([
   {transform:'none'},
   {transform:'translate('+direction*6+'px, -4px) rotate('+direction*7+'deg)',offset:.4},
   {transform:'none'}
  ],{duration:360,easing:'ease-out'});
 }
}
let lastObjects='',lastOutposts='',lastCollectionId,lastSnapshotAt=0;
function receive(frame,settled=[],error=''){
 void confirmEffects(frame?.cues,settled,unlocked);
 const changed=liveBoard.applyFrame(frame??{},settled);
 let redraw=changed;
 if(frame){
  const wasTeam=atlas.team;
  const ended=Boolean(frame.closed && view && !view.closed);
  if(frame.scores)paintScores(frame.scores,view?.scores);
  const claimResult=frame.me?.claimResult;
  if(view?.me && claimResult && claimResult.seq>(view.me.claimResult?.seq??0)){
   playEffect(claimResult.cue);
   if(claimResult.message)note(claimResult.message);
  }
  view={...view,...frame};
  if(frame.now!==undefined)lastSnapshotAt=performance.now();
  if(matchClosed!==Boolean(view.closed)){matchClosed=Boolean(view.closed);updateMusic();}
  if(ended && view.me && view.scores[view.me.team]>view.scores[3-view.me.team])playEffect('win');
  // Keep the encoded wire board out of subsequent UI updates.
  delete view.state;delete view.tiles;delete view.cues;
  atlas.team=view.me?.team||0;
  if(frame.outposts){
   const signature=JSON.stringify(frame.outposts);
   if(signature!==lastOutposts){
    lastOutposts=signature;
    const territory=new Uint8Array(atlas.state.length);
    for(const bot of frame.outposts)for(const tile of bot.territory??[])territory[tile]=1;
    atlas.botTerritory=territory;
    redraw=true;
   }
  }
  const buildingTiles=new Set(view.buildings.map(building=>building.tile));
  const objects=[
   ...view.buildings.map(b=>({tile:b.tile,kind:b.kind,rarity:b.rarity,name:b.kind+' · level '+b.level})),
   ...(view.outposts??[]).map(({team,tile,name})=>({team,tile,name,outpost:true})),
   ...view.depots.map(depot=>({...depot,depot:true,shared:buildingTiles.has(depot.tile)}))
  ];
  const key=JSON.stringify(objects);
  if(key!==lastObjects){lastObjects=key;atlas.objects=objects;redraw=true;}
  if(wasTeam!==atlas.team){
   redraw=true;
   if(atlas.team && !isPractice && !view.closed && takeFirstBriefing(atlas.team)){
    atlas.focus(atlas.team);
    setupMascotBriefing($)(atlas.team);
   }
  }
  document.body.classList.add('connected');
  refreshPanels();
  supply.render({...view,error:error||frame.error},settled);
  const collections=view.me?.collections??[];
  if(lastCollectionId!==undefined&&!view.closed){
   const collected=collections.filter(crate=>crate.id>lastCollectionId).slice(-4);
   for(const crate of collected)flyCrateToSupply(atlas,crate.tile,$('supplyMenu'));
  }
  lastCollectionId=view.me?(collections.at(-1)?.id??0):undefined;
 }
 if(!frame&&settled.length)supply.fail(settled,error||'Supply changed. Open it again to continue.');
 if(redraw){
  if($('guide').open)refreshLandmarks(atlas.state);
  atlas.queueDraw();
 }
 if(error||frame?.error)note(error||frame.error);
 else if(settled.some(a=>!['click','open-crate','choose-blueprint'].includes(a.type)))note('Action applied.');
}
function refreshPanels(){
 if(!view)return;
 const m=view;
 $('command').dataset.campus=names[atlas.team].toLowerCase();
 const winner=m.scores[1]===m.scores[2]?'Tie':names[m.scores[1]>m.scores[2]?1:2]+' wins';
 if(!isPractice)eventLabel.textContent=m.closed?'Final score · '+winner+' · Waterloo '+m.scores[1]+' — Berkeley '+m.scores[2]:'CampusWar · Ends Dec 5 at 10:00 p.m. Toronto time';
 $('spectator').hidden=!!m.me||m.closed;
 $('joined').hidden=!m.me;panel.hidden=!m.me||m.closed;$('front').hidden=!m.me;
 if(m.me){
  $('teamTitle').textContent=names[m.me.team];
  const funds=m.me.money+' credits · '+pointFormat.format(m.me.soldiers)+' campus soldiers'+(m.me.sailing?' · Sailing':m.me.advancing?' · Advancing':'');
  if($('funds').textContent!==funds)$('funds').textContent=funds;
  const drops=m.me.crates;buildingPreview();$('crate').textContent=drops.length?rarities[drops[0]]+' crate · '+drops.length+' banked':'Capture a depot to earn a supply crate.';
  refreshBlueprints();
  $('sail').disabled=m.me.soldiers<voyageCost || !!m.me.advancing;
  if(!panel.querySelector('details').hidden){
   const prev=$('recipient').value;$('recipient').replaceChildren(...m.teammates.map(p=>new Option(p.name,p.id)));
   if(m.teammates.some(p=>p.id===prev))$('recipient').value=prev;
  }
 }
}
const getImage=async url=>{
 const image=new Image();image.src=url;await image.decode();return image;
};
const [terrain,image,models]=await Promise.all([
 fetch(dataPath+'terrain.bin').then(r=>r.arrayBuffer()),
 getImage(dataPath+'sunlit-board.webp'),
 getImage(spec.buildingKinds?dataPath+'building-rarities.webp':'/sunlit-buildings.webp')
]);
const bytes=new Uint8Array(terrain);
atlas=new Atlas(canvas,spec,bytes,image,tileClick);atlas.models=models;
atlas.depotClock=()=>{
 if(!view)return 0;
 const elapsed=view.closed?0:Math.max(0,performance.now()-lastSnapshotAt);
 return Math.min(view.deadline,view.now+elapsed);
};
setInterval(()=>{
 if(!document.hidden&&!view?.closed&&atlas.refillingInView)atlas.queueDraw(false);
},125);
const landmarks=$('guideLandmarks');
const refreshLandmarks=setupMonumentGuide(atlas,landmarks);
refreshLandmarks(atlas.state);
$('guideTab').onclick=()=>{
 refreshLandmarks(atlas.state);
 $('guide').showModal();
};
landmarks.addEventListener('click',event=>{
 if(event.target.closest('.monument-row'))$('guide').close();
});
liveBoard=new LiveBoard(spec,bytes,atlas.state,World,(tile,team,oldOwner)=>atlas.animateClaim(tile,team,oldOwner));
for(const [button,move] of [
 ['zoomIn',()=>atlas.scale(1.4)],['zoomOut',()=>atlas.scale(1/1.4)],
 ['fit',()=>atlas.fit()],['front',()=>atlas.focus(atlas.team)]
]){
 $(button).onclick=()=>{move();canvas.focus({preventScroll:true});};
}
$('focus').onclick=()=>{atlas.focus(atlas.team);$('atlas').focus({preventScroll:true});};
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
 $('guideModels').append(gallery);
}
if(!document.querySelector('dialog[open]'))canvas.focus({preventScroll:true});
if(isPractice){
 practiceTeam=await practiceCampus(practiceTeam,await onboardingRequest());
 const url=new URL(location.href);
 url.searchParams.set('practice',String(practiceTeam));
 url.searchParams.delete('tutorial');
 history.replaceState(history.state,'',url);
 const {GuestPractice}=await import('/practice/practice.js');
 practice=new GuestPractice(spec,bytes);
 receive(practice.update([{type:'join',team:practiceTeam}]));
 atlas.focus(practiceTeam);
 if(takeFirstBriefing(practiceTeam))setupMascotBriefing($)(practiceTeam);
 setInterval(()=>{if(!document.hidden)receive(practice.update());},200);
}else{
 const path='/api/sunlit/socket';
 matchSocket=new MatchSocket(path,spec.edition,receive,status=>{
  note(status);
  document.body.classList.remove('connected');
 });
 window.addEventListener('pagehide',()=>matchSocket.stop());
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
}
}
startBattle().catch(error=>{
 displayMessage('Could not load the map. Reload to reconnect.');
 console.error(error);
});
