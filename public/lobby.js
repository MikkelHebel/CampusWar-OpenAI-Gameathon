import { beginMatch } from './launch.js';
import { setupMascotChooser } from './tutorial.js';
import { mountAudio } from './audio.js';
import { playActionEffects, playEffect } from './effects.js';

const byId = id => document.getElementById(id);
const root = byId('lobby');
const setMusicScene = mountAudio(byId('audio-controls'));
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
const joinButton = byId('join');
const enterButton = byId('enter');
const watch = byId('watch');

let snapshot = null;
let request = null;
let available = false;
let busy = false;
let poll;

if (classic) {
  document.title = 'CampusWar · Classic battlefield lobby';
  byId('game-sunlit').removeAttribute('aria-current');
  byId('game-classic').setAttribute('aria-current', 'true');
  byId('active-game').textContent = 'Classic battlefield';
}
watch.href = route;
byId('welcomeLogin').href = byId('sign-in').href = '/signin-with-chatgpt?return_to=' + encodeURIComponent(classic ? '/?world=classic' : '/');

const welcome = byId('welcome');
const welcomeKey = 'campuswar-welcome-v1';
const chooseMascot = setupMascotChooser(byId('enlist'), async (team, tutorial) => {
  const search = new URLSearchParams({ practice: String(team) });
  if (tutorial) search.set('tutorial', '1');
  await runLobbyAction('Opening local bot practice…', () => beginMatch(route + '?' + search), { practice: true });
});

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
  if (busy) return;
  rememberWelcome();
  if (welcome.open) welcome.close();
  chooseMascot(tutorial);
}

welcome.addEventListener('close', rememberWelcome);
byId('welcomeLogin').addEventListener('click', rememberWelcome);
byId('welcomeGuest').addEventListener('click', () => openMascots(false));
byId('practiceGuest').addEventListener('click', () => openMascots(false));
byId('welcomeTutorial').addEventListener('click', () => openMascots(true));
byId('tutorialTab').addEventListener('click', () => openMascots(true));
byId('browseLobbies').addEventListener('click', () => {
  welcome.close();
  document.querySelector('.game-option[aria-current]').focus();
});

// Preserve the earlier session-only preference and honor the tutorial link from Clans.
if (hasSeenWelcome()) rememberWelcome();
if (search.get('tutorial') === '1') {
  const url = new URL(location.href);
  url.searchParams.delete('tutorial');
  history.replaceState(history.state, '', url);
  openMascots(true);
}

// Give returning campus members direct access to their match.
let welcomeChecked = false;
function showWelcome() {
  if (welcomeChecked) return;
  welcomeChecked = true;
  if (hasSeenWelcome()) return;
  rememberWelcome();
  if (snapshot?.me || document.activeElement !== document.body) return;
  byId('welcomeLogin').hidden = Boolean(snapshot?.authenticated || snapshot?.closed);
  if (snapshot?.closed) {
    byId('welcome-help').textContent = 'Multiplayer has ended. Browse the final boards or play locally against bots.';
  }
  welcome.showModal();
}

const selectedTeam = () => Number(form.querySelector('input:checked')?.value) || 0;

function render() {
  const team = snapshot?.me?.team;
  const closed = Boolean(snapshot?.closed);
  setMusicScene(closed ? 'results' : 'lobby');
  const signedIn = Boolean(snapshot?.authenticated);
  const knownGuest = available && snapshot && !signedIn && !closed;
  const canEnter = available && signedIn && !closed && !busy;
  const watching = available && (!team || closed);
  const feedback = byId('feedback');
  const entryNote = byId('entry-note');
  let note;

  if (closed) {
    const [ , waterloo, berkeley ] = snapshot.scores;
    note = waterloo === berkeley ? 'The match ended in a tie.' :
      teams[waterloo > berkeley ? 1 : 2] + ' won the match.';
  } else if (team) {
    note = 'You joined ' + teams[team] + '. Enter the game when you’re ready.';
  } else if (!available) {
    note = request ? 'Connecting to multiplayer…' : 'Multiplayer is unavailable.';
  } else {
    note = knownGuest ? 'Sign in with ChatGPT to join a campus.' :
      'Choose a campus to join this lobby.';
  }

  if (entryNote.textContent !== note) entryNote.textContent = note;
  form.hidden = !signedIn || closed || Boolean(team);
  campusChoices.disabled = !canEnter || Boolean(team);
  joinButton.disabled = campusChoices.disabled || !selectedTeam();
  enterButton.hidden = !team || closed;
  enterButton.disabled = !canEnter;
  byId('sign-in').hidden = !knownGuest;
  byId('sign-in').setAttribute('aria-disabled', String(busy));
  watch.hidden = !watching;
  watch.firstChild.textContent = closed ? 'View final board ' : 'Watch match ';
  watch.setAttribute('aria-disabled', String(busy));
  byId('retry').hidden = available || request !== null;
  byId('retry').disabled = busy;
  byId('practiceGuest').disabled = busy;
  byId('tutorialTab').disabled = busy;
  feedback.closest('.entry-panel').setAttribute('aria-busy', String(busy));

  if (!snapshot) return;
  byId(classic ? 'classic-tiles' : 'sunlit-tiles').textContent = number.format(snapshot.land) + ' playable tiles';
  byId('online').textContent = number.format(snapshot.players[1] + snapshot.players[2]);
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
  if (request || busy || !root.isConnected || snapshot?.closed) return;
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
  } catch {
    if (request !== controller || !root.isConnected) return;
    available = false;
    message('The lobby is unavailable. Retry to check the match.');
  } finally {
    clearTimeout(timeout);
    if (request === controller) {
      request = null;
      if (root.isConnected) {
        render();
        showWelcome();
      }
    }
  }
}

async function join(team) {
  const response = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(12000),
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
  playActionEffects(result.cues);
}

async function runLobbyAction(label, action, { practice = false } = {}) {
  if (busy || (!practice && !available)) return;
  busy = true;
  const activeRequest = request;
  request = null;
  activeRequest?.abort();
  message(label);
  render();
  let failed = false;
  try {
    await action();
    if (root.isConnected) message('');
  } catch (error) {
    failed = true;
    if (!root.isConnected) return;
    playEffect('blocked');
    if (practice) {
      message('');
      throw error; // The mascot chooser displays the error and enables another attempt.
    }
    message(error instanceof Error ? error.message : 'The battlefield did not open. Try again.');
  } finally {
    busy = false;
    if (root.isConnected) {
      render();
      if (failed) void refresh();
    } else clearInterval(poll);
  }
}

form.addEventListener('change', render);
form.addEventListener('submit', event => {
  event.preventDefault();
  if (joinButton.disabled || snapshot?.me) return;
  const team = selectedTeam();
  void runLobbyAction('Joining ' + teams[team] + '…', () => join(team)).then(() => {
    if (root.isConnected && snapshot?.me && !enterButton.hidden) enterButton.focus();
  });
});

function enter() {
  void runLobbyAction('Opening battlefield…', () => beginMatch(route));
}
enterButton.addEventListener('click', enter);
watch.addEventListener('click', event => {
  if (busy) {
    event.preventDefault();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  enter();
});
byId('sign-in').addEventListener('click', event => {
  if (busy) event.preventDefault();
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
