import { beginMatch } from './launch.js';
import { setupMascotChooser, guestCampus, onboardingRequest, practiceCampus, queueFirstBriefing } from './tutorial.js';

const byId = id => document.getElementById(id);
const root = byId('lobby');
const search = new URLSearchParams(location.search);
const classic = search.get('world') === 'classic';
const route = classic ? '/battle' : '/sunlit';
const endpoint = classic ? '/api/live' : '/api/sunlit';
const teams = { 1: 'Waterloo', 2: 'Berkeley' };
const number = new Intl.NumberFormat('en-US');
const eventTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Toronto', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
});
const form = byId('entry-form');
const campusChoices = byId('campuses');
const start = byId('start');
const watch = byId('watch');

let snapshot = null;
let request = null;
let available = false;
let launching = false;
let poll;

if (classic) {
  document.title = 'CampusWar · Classic battlefield';
  byId('world-title').textContent = 'Classic battlefield';
  byId('other-world').href = '/';
  byId('other-world').firstChild.textContent = 'Sunlit Quad ';
  byId('world-image').src = '/sunlit-board.webp';
  byId('world-image').alt = 'Classic territory board, showing North America and the Great Lakes';
  byId('world-image').closest('.preview').classList.add('classic');
  byId('preview-greenland').hidden = true;
  byId('preview-landmarks').hidden = true;
  byId('world-tiles').textContent = 'Playable tiles loading';
}
watch.href = route;
byId('welcomeLogin').href = byId('sign-in').href = '/signin-with-chatgpt?return_to=' + encodeURIComponent(classic ? '/?world=classic' : '/');

const welcome = byId('welcome');
const welcomeKey = 'campuswar-welcome-v1';
async function startPractice(choice,tutorial){
  const account=await onboardingRequest();
  const team=await practiceCampus(choice,account);
  const search = new URLSearchParams({ practice: String(team) });
  if(tutorial)queueFirstBriefing(team);
  await enter({ path: route + '?' + search, practice: true });
}
const chooseMascot=setupMascotChooser(byId('enlist'),startPractice);

function rememberWelcome() {
  try {
    localStorage.setItem(welcomeKey, '1');
  } catch {
    try { sessionStorage.setItem(welcomeKey, '1'); } catch {}
  }
}
function hasSeenWelcome() {
  try { if (localStorage.getItem(welcomeKey) === '1') return true; } catch {}
  try {
    return sessionStorage.getItem(welcomeKey) === '1' || sessionStorage.getItem('campuswar-entry-seen') === '1';
  } catch { return false; }
}

function openMascots(tutorial) {
  if (launching) return;
  rememberWelcome();
  if (welcome.open) welcome.close();
  const team=snapshot?.campus||snapshot?.me?.team||guestCampus();
  if(team){void startPractice(team,tutorial).catch(error=>message(error.message));return;}
  chooseMascot(tutorial);
}

welcome.addEventListener('close', rememberWelcome);
byId('welcomeLogin').addEventListener('click', rememberWelcome);
byId('welcomeGuest').addEventListener('click', () => openMascots(false));
byId('practiceGuest').addEventListener('click', () => openMascots(false));
byId('welcomeTutorial').addEventListener('click', () => openMascots(true));
async function offerWelcome(){
  if(!root.isConnected||launching||!snapshot||snapshot.me||snapshot.campus||guestCampus()||hasSeenWelcome())return;
  if(snapshot.authenticated&&!(await onboardingRequest({welcome:true})).first){rememberWelcome();return;}
  if(!root.isConnected||launching||document.querySelector('dialog[open]')||hasSeenWelcome())return;
  rememberWelcome();
  welcome.showModal();
}

const selectedTeam = () => Number(form.querySelector('input:checked')?.value) || 0;

function render() {
  const team = snapshot?.me?.team || snapshot?.campus || guestCampus();
  const closed = Boolean(snapshot?.closed);
  const signedIn = Boolean(snapshot?.authenticated);
  const knownGuest = available && snapshot && !signedIn && !closed;
  const canEnter = available && signedIn && !closed && !launching;
  const watching = available && (!team || closed);
  const feedback = byId('feedback');

  byId('entry-title').textContent = closed ? 'Match complete' : team ? 'Your campus' : 'Join the match';
  if (closed) {
    const [ , waterloo, berkeley ] = snapshot.scores;
    byId('entry-note').textContent = waterloo === berkeley ? 'The match ended in a tie.' :
      teams[waterloo > berkeley ? 1 : 2] + ' won the match.';
  } else if (team) {
    byId('entry-note').textContent = 'You joined ' + teams[team] + '.';
  } else {
    byId('entry-note').textContent = knownGuest ? 'Sign in with ChatGPT to select a campus and join.' :
      'Choose a campus to play on its side.';
  }

  form.hidden = Boolean(closed || knownGuest);
  campusChoices.hidden = Boolean(team);
  campusChoices.disabled = !canEnter || Boolean(team);
  start.disabled = !canEnter || !(team || selectedTeam());
  start.firstChild.textContent = team ? 'Resume match ' : 'Start game ';
  byId('sign-in').hidden = !knownGuest;
  byId('sign-in').setAttribute('aria-disabled', String(launching));
  watch.hidden = !watching;
  watch.firstChild.textContent = closed ? 'View final board ' : 'Watch match ';
  watch.setAttribute('aria-disabled', String(launching));
  byId('retry').hidden = available || request !== null;
  byId('retry').disabled = launching;
  feedback.closest('.entry-panel').setAttribute('aria-busy', String(launching));

  if (!snapshot) return;
  byId('world-tiles').textContent = number.format(snapshot.land) + ' playable tiles';
  byId('waterloo-score').textContent = number.format(snapshot.scores[1]);
  byId('berkeley-score').textContent = number.format(snapshot.scores[2]);

  const deadline = new Date(snapshot.deadline);
  const validDeadline = !Number.isNaN(deadline.valueOf()) && snapshot.deadline != null;
  byId('event-timing').hidden = !validDeadline;
  if (validDeadline) {
    byId('deadline-label').textContent = closed ? 'Match ended' : 'Match ends';
    byId('deadline').dateTime = deadline.toISOString();
    byId('deadline').textContent = eventTime.format(deadline);
  }
}

function message(text) {
  const feedback = byId('feedback');
  if (feedback.textContent !== text) feedback.textContent = text;
}

async function json(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function validate(payload) {
  if (!payload || typeof payload.authenticated !== 'boolean' ||
      typeof payload.closed !== 'boolean' || !Number.isSafeInteger(payload.land) ||
      ![payload.players, payload.scores].every(values =>
        Number.isFinite(values?.[1]) && Number.isFinite(values?.[2])) ||
      (!classic && typeof payload.edition !== 'string')) {
    throw new Error('The lobby returned an invalid snapshot.');
  }
  return payload;
}

async function refresh() {
  if (request || launching || !root.isConnected || snapshot?.closed) return;
  const controller = new AbortController();
  request = controller;
  const timeout = setTimeout(() => controller.abort(), 8000);
  render();
  try {
    const response = await fetch(endpoint + '/lobby', { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Connection interrupted.');
    const result = validate(await json(response));
    if (request !== controller || !root.isConnected) return;
    if (!available) message('');
    snapshot = result;
    available = true;
    if (snapshot.closed) clearInterval(poll);
    await offerWelcome();
  } catch {
    if (request !== controller || !root.isConnected) return;
    available = false;
    message('The lobby is unavailable. Retry to check the match.');
  } finally {
    clearTimeout(timeout);
    if (request === controller) {
      request = null;
      if (root.isConnected) render();
    }
  }
}

async function join(team) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      edition: snapshot.edition, session: crypto.randomUUID(), seq: 1,
      actions: [{ type: 'join', team }]
    })
  });
  const result = await json(response);
  if (!response.ok || result?.error) {
    throw new Error(result?.error || 'The match did not accept your request. Try again.');
  }
  if (!teams[result?.me?.team]) throw new Error('The match did not confirm your campus. Please retry.');
  snapshot = validate(result);
}

async function enter({ path = route, authorize, practice = false } = {}) {
  if (launching || (!practice && !available)) return;
  launching = true;
  const activeRequest = request;
  request = null;
  activeRequest?.abort();
  message('Opening battlefield…');
  render();
  let failed = false;
  try {
    await beginMatch(path, authorize);
  } catch (error) {
    failed = true;
    if (!root.isConnected) return;
    if (practice) throw error;
    message(error instanceof Error ? error.message : 'The battlefield did not open. Try again.');
  } finally {
    launching = false;
    if (root.isConnected) {
      render();
      if (failed) void refresh();
    } else clearInterval(poll);
  }
}

form.addEventListener('change', render);
form.addEventListener('submit', event => {
  event.preventDefault();
  if (start.disabled) return;
  const team = snapshot?.campus || guestCampus() || selectedTeam();
  void enter({ authorize: snapshot.me ? undefined : () => join(team) });
});

watch.addEventListener('click', event => {
  if (launching) {
    event.preventDefault();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void enter();
});
byId('sign-in').addEventListener('click', event => {
  if (launching) event.preventDefault();
});
byId('retry').addEventListener('click', () => void refresh());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refresh();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) void refresh();
});
poll = setInterval(() => {
  if (!root.isConnected) clearInterval(poll);
  else if (!document.hidden) void refresh();
}, 10000);
void refresh();
