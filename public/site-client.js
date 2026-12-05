import {Atlas} from './atlas.js';
import {modelNames} from './sunlit.js';
import {setupMonumentGuide} from './monuments.js';
const $=id=>document.getElementById(id);
const sunlit=location.pathname==='/sunlit';
const dataPath=sunlit?'/sunlit-data/':'/';
const spec=await fetch(dataPath+'map.json').then(r=>r.json());
if(sunlit){
  document.querySelector('h1').textContent='Sunlit Quad';
  document.title='Sunlit Quad · CampusWar';
  $('sunlitLaunch').href='/';
  $('sunlitLaunch').textContent='Back to event map';
  $('choose').querySelector('p').textContent='Choose your campus to enter the 15,000-tile battlefield.';
}
const names=['','Waterloo','Berkeley'],rarities=['Common','Uncommon','Rare','Epic','Legendary'];
const kinds=spec.buildingKinds??modelNames;
let atlas,refreshGuide,view,mode=null,seq=0,pending=null,working=false,lastTeam=0,lastTutorial=0;
const queue=[],session=crypto.randomUUID();
const panel=document.createElement('section');panel.className='side-panel works';panel.hidden=true;
panel.innerHTML='<h2>Progression</h2><p id="funds"></p><button id="recruit">Recruit 5 soldiers · 10 credits</button><p id="crate"></p><div class="blueprint"><span id="buildingModel" role="img" aria-label="Building model"></span><label>Building<select id="kind" aria-label="Building"></select></label></div> <button id="place">Build</button> <button id="upgrade">Upgrade</button><p id="function"></p><button id="fire">Launch silo</button><details><summary>Gift a teammate</summary><select id="recipient" aria-label="Recipient"></select><label> Credits <input id="credits" type="number" min="0" value="0"></label><label> Soldiers <input id="troops" type="number" min="0" value="0"></label><button id="send">Send gift</button></details><p id="feedback" role="status"></p>';
document.querySelector('aside').append(panel);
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
$('kind').onchange=buildingPreview;buildingPreview();
function note(text){$('feedback').textContent=text;}
function selectMode(type,msg){mode={type};note(msg);}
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
const eventLabel=document.createElement('p');eventLabel.className='event-status';document.querySelector('.page-heading').after(eventLabel);
for(let team=1;team<=2;team++){
 const b=document.createElement('button');b.className='campus '+(team===2?'blue':'');b.innerHTML='<small>'+(team===1?'Ontario':'California')+'</small><strong>'+names[team]+'</strong><span aria-hidden="true">→</span>';b.setAttribute('aria-label','Join '+names[team]);b.disabled=true;b.onclick=()=>action({type:'join',team});$('teams').append(b);
}
const sign=document.createElement('a');sign.href='/signin-with-chatgpt?return_to='+encodeURIComponent(location.pathname);sign.target='_top';sign.textContent='Sign in with ChatGPT to play';sign.hidden=true;$('choose').append(sign);
const tutorial=document.createElement('div');tutorial.className='side-panel mascot';tutorial.hidden=true;tutorial.setAttribute('role','status');$('viewport').append(tutorial);
function showTutorial(team){if(lastTutorial===team)return;lastTutorial=team;
 try{if(localStorage.getItem('campuswar-tutorial-'+team))return;localStorage.setItem('campuswar-tutorial-'+team,'1');}catch{}
 tutorial.hidden=false;tutorial.textContent=(team===1?'King Warrior':'Oski')+' says: Tap the border. Capture a crate. Place your building.';
 tutorial.onclick=()=>tutorial.hidden=true;setTimeout(()=>tutorial.hidden=true,8000);
}
function paint(m){
 view=m;atlas.state=Uint8Array.from(atob(m.state),c=>c.charCodeAt(0));atlas.team=m.me?.team||0;
 atlas.objects=[...m.depots.map(d=>({tile:d.tile,depot:true,ready:d.ready<=m.now,label:d.ready<=m.now?'▣':'◷',name:d.ready<=m.now?'Ready crate':'Crate refills in '+Math.ceil((d.ready-m.now)/1000)+'s'})),...m.buildings.map(b=>({tile:b.tile,kind:b.kind,rarity:b.rarity,label:{Factory:'F',Hospital:'+',Gift:'G','Auto Collect':'A','Missile Silo':'M'}[b.kind],name:b.kind+' · level '+b.level}))];
 $('online').textContent=(m.players[1]+m.players[2])+' online · '+(m.bots[1]+m.bots[2])+' bots';$('connection').textContent=m.closed?'Final':'Live';document.body.classList.add('connected');
 $('wCount').textContent=m.scores[1]+' pts';$('bCount').textContent=m.scores[2]+' pts';
 $('wm').style.width=(m.counts[1]/m.land*100)+'%';$('bm').style.width=(m.counts[2]/m.land*100)+'%';
 $('neutralCount').textContent='Land + landmarks + campus rally bonus';
 const winner=m.scores[1]===m.scores[2]?'Tie':names[m.scores[1]>m.scores[2]?1:2]+' wins';
 eventLabel.textContent=m.closed?'Final score · '+winner+' · Waterloo '+m.scores[1]+' — Berkeley '+m.scores[2]:(sunlit?'Sunlit Quad':'Campus event')+' · Ends Dec 5 at 10:00 p.m. Toronto time';
 sign.hidden=m.authenticated||m.closed;$('choose').hidden=!!m.me||m.closed;$('teams').hidden=!m.authenticated;
 for(const b of $('teams').children)b.disabled=m.closed||!m.authenticated;
 $('joined').hidden=!m.me;panel.hidden=!m.me||m.closed;$('front').hidden=!m.me;
 if(m.me){
  if(lastTeam!==m.me.team){lastTeam=m.me.team;atlas.focus(lastTeam);if(!m.closed)showTutorial(lastTeam);}
  $('teamTag').textContent='YOUR CAMPUS';$('teamTitle').textContent=names[m.me.team];
  $('funds').textContent=m.me.money+' credits · '+m.me.soldiers+' soldiers';
  const drops=m.me.crates;buildingPreview();$('crate').textContent=drops.length?rarities[drops[0]]+' crate · '+drops.length+' available':'Capture a ▣ supply depot to earn a crate.';
  $('place').disabled=$('upgrade').disabled=!drops.length;
  const prev=$('recipient').value;$('recipient').replaceChildren(...m.teammates.map(p=>new Option(p.name,p.id)));
  if(m.teammates.some(p=>p.id===prev))$('recipient').value=prev;
 }
 if(m.error)note(m.error);refreshGuide(atlas.state);atlas.queueDraw();
}
async function refresh(){
 if(working||!atlas)return;working=true;
 if(!pending&&queue.length)pending={session,seq:++seq,edition:spec.edition,actions:queue.splice(0,100)};
 try{
  const response=await fetch(sunlit?'/api/sunlit':'/api/live',pending?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending)}:{});
  if(!response.ok){if(response.status<500)pending=null;throw Error('Connection interrupted');}
  const m=await response.json();if(sunlit&&m.edition!==spec.edition){pending=null;queue.length=0;note('The map changed. Reload to continue.');return;}if(pending&&!m.error&&pending.actions.some(a=>a.type!=='click'))note('Action applied.');
  pending=null;paint(m);
 }catch{$('connection').textContent='Reconnecting';}finally{working=false;}
 if(queue.length&&!pending)setTimeout(refresh,0);
}
$('fit').textContent='⤢';$('front').textContent='◎';
const terrain=await fetch(dataPath+'terrain.bin').then(r=>r.arrayBuffer());
const image=new Image();image.src=dataPath+'sunlit-board.webp';await image.decode();
const models=new Image();models.src=spec.buildingKinds?dataPath+'building-rarities.webp':'/sunlit-buildings.webp';await models.decode();
atlas=new Atlas($('atlas'),spec,new Uint8Array(terrain),image,tileClick);atlas.models=models;refreshGuide=setupMonumentGuide(atlas,document.querySelector('aside'));
$('zoomIn').onclick=()=>atlas.scale(1.4);$('zoomOut').onclick=()=>atlas.scale(1/1.4);$('fit').onclick=$('battleTab').onclick=()=>atlas.fit();$('front').onclick=$('focus').onclick=()=>atlas.focus(atlas.team);
$('guideTab').onclick=()=>$('guide').showModal();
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
await refresh();setInterval(()=>{if(!view?.closed)void refresh();},700);
