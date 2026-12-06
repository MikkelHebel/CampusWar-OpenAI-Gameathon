const guestKey='campuswar-guest-campus';
let memoryTeam=0;
export function guestCampus(){
  try{return Number(localStorage.getItem(guestKey))||memoryTeam;}catch{return memoryTeam;}
}
export async function onboardingRequest(body){
  const response=await fetch('/api/onboarding',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(!response.ok)throw Error('Could not confirm your campus. Please retry.');
  return response.json();
}
export async function practiceCampus(requested,account){
  if(account.authenticated)return account.team||(await onboardingRequest({team:guestCampus()||requested})).team;
  memoryTeam=guestCampus()||requested;
  try{localStorage.setItem(guestKey,String(memoryTeam));}catch{}
  return memoryTeam;
}
export function queueFirstBriefing(team){
  try{sessionStorage.setItem('campuswar-brief-once',String(team));}catch{}
}
export function takeFirstBriefing(team){
  try{
    if(sessionStorage.getItem('campuswar-brief-once')!==String(team))return false;
    sessionStorage.removeItem('campuswar-brief-once');
    return true;
  }catch{return false;}
}
// Mascot selection and timed briefing adapted from campuswar-mascot-tutorial.
export function setupMascotChooser(dialog, onChoose) {
  const choices = [...dialog.querySelectorAll('[data-team]')];
  const status = dialog.querySelector('.join-status');
  let choosing = false;
  let tutorial;

  function reset(message = '') {
    choosing = false;
    for (const choice of choices) choice.disabled = false;
    status.textContent = message;
  }

  for (const button of choices) {
    button.addEventListener('click', async () => {
      if (choosing) return;
      choosing = true;
      for (const choice of choices) choice.disabled = true;
      status.textContent = 'Opening the battlefield…';
      try {
        await onChoose(Number(button.dataset.team), tutorial);
      } catch (error) {
        reset(error.message);
      }
    });
  }

  dialog.addEventListener('cancel', event => {
    if (choosing) event.preventDefault();
  });
  dialog.querySelector('#spectate').addEventListener('click', () => {
    if (!choosing) dialog.close();
  });

  return function open(withTutorial) {
    if (dialog.open) return;
    tutorial = withTutorial;
    dialog.querySelector('h2').textContent = withTutorial ? 'Choose your campus' : 'Choose your mascot';
    dialog.querySelector('#enlist-help').textContent = withTutorial
      ? 'Join the live Waterloo vs. Berkeley match. Your mascot will show you how to play.'
      : 'Your campus choice is permanent.';
    reset();
    dialog.showModal();
  };
}

export function setupMascotBriefing($) {
  const briefing = $('briefing');
  let timer;

  function dismiss() {
    clearTimeout(timer);
    if (briefing.contains(document.activeElement)) $('atlas').focus({ preventScroll: true });
    briefing.hidden = true;
  }

  $('dismissTip').addEventListener('click', dismiss);
  return function showBriefing(team) {
    dismiss();
    const waterloo = team === 1;
    $('guidePortrait').src = waterloo ? '/goose.svg' : '/bear.svg';
    $('guideName').textContent = waterloo ? 'Waterloo Goose' : 'Oski the Bear';
    $('guideTip').textContent = (waterloo ? 'Honk!' : 'Go Bears!') +
      ' Tap neutral land to expand from our border. Spend the credits you earn on buildings. Landmarks score extra!';
    briefing.hidden = false;
    timer = setTimeout(dismiss, 8000);
  };
}
