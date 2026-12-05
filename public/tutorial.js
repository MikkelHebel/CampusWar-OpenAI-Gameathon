export function setupTutorial($,join,schedule=setTimeout){
  const enlist=$('enlist');
  const choices=[...enlist.querySelectorAll('[data-team]')];
  const joinStatus=enlist.querySelector('.join-status');
  let offered=false,joining=false;
  function openChooser(){
   if(!enlist.open)enlist.showModal();
  }
  const chooseMascot=document.createElement('button');
  chooseMascot.className='action';
  chooseMascot.textContent='Choose your mascot';
  chooseMascot.onclick=openChooser;
  $('teams').append(chooseMascot);
  for(const button of choices){
   button.onclick=()=>{
    if(joining)return;
    joining=true;
    for(const choice of choices)choice.disabled=true;
    joinStatus.textContent='Joining '+(button.dataset.team==='1'?'Waterloo':'Berkeley')+'…';
    join(Number(button.dataset.team));
   };
  }
  $('spectate').onclick=()=>enlist.close();
  const briefing=$('briefing');
  $('viewport').append(briefing);
  function dismissBriefing(){
   if(briefing.contains(document.activeElement))$('atlas').focus({preventScroll:true});
   briefing.hidden=true;
  }
  $('dismissTip').onclick=dismissBriefing;
  function showBriefing(team){
   const waterloo=team===1;
   $('guidePortrait').src=waterloo?'/goose.svg':'/bear.svg';
   $('guideName').textContent=waterloo?'Waterloo Goose':'Oski the Bear';
   $('guideTip').textContent=waterloo?'Honk! Tap land touching our border. Claim as much territory as you can. Landmarks score extra!':'Go Bears! Tap land touching our border. Take as much territory as you can. Landmarks score extra!';
   briefing.hidden=false;
   schedule(dismissBriefing,8000);
  }
  function updateEnlistment(m){
   if(!m.authenticated||m.closed||m.me){
    if(enlist.open)enlist.close();
    if(joining&&m.me&&!m.closed)showBriefing(m.me.team);
    joining=false;
    if(m.closed)briefing.hidden=true;
   }else if(!offered){
    offered=true;
    openChooser();
   }
  }
  function resetJoin(message){
   joining=false;
   for(const choice of choices)choice.disabled=false;
   joinStatus.textContent=message;
  }
  return {updateEnlistment,resetJoin};
}
