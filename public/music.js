const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
export const audioAvailable = Boolean(AudioContext);
const crossfadeSeconds = 1.5;
const musicVolume = .20;
let context, resuming;

export function getAudioContext() {
  return context ??= audioAvailable ? new AudioContext() : null;
}

export function resumeAudioContext() {
  const active = getAudioContext();
  if (!active || active.state === 'running') return Promise.resolve();
  return resuming ??= active.resume().finally(() => { resuming = null; });
}

export function setupMusic(button) {
  if (!audioAvailable) {
    button.hidden = true;
    return () => {};
  }

  const buffers = new Map();
  let master, current, retiring;
  let scene = 'lobby';
  let enabled = false;
  let request = 0;
  let activation = 0;

  function loadTrack(key) {
    if (!buffers.has(key)) {
      buffers.set(key, fetch('/campus-' + key + '.mp3')
        .then(response => {
          if (!response.ok) throw new Error('Track unavailable');
          return response.arrayBuffer();
        })
        .then(bytes => context.decodeAudioData(bytes))
        .catch(error => {
          buffers.delete(key);
          throw error;
        }));
    }
    return buffers.get(key);
  }

  function fadeOut(track, end) {
    if (!track) return;
    const now = context.currentTime;
    const fraction = Math.max(0, Math.min(1, (now - track.start) / track.fadeIn));
    track.gain.gain.cancelScheduledValues(now);
    track.gain.gain.setValueAtTime(fraction, now);
    track.gain.gain.linearRampToValueAtTime(0, end);
    track.source.stop(end);
  }

  function retireCurrent(end) {
    if (retiring) {
      retiring.source.stop();
      retiring = null;
    }
    if (current) {
      retiring = current;
      fadeOut(retiring, end);
    }
  }

  function startTrack(key, buffer) {
    const start = context.currentTime;
    const fadeIn = current ? crossfadeSeconds : .28;
    const end = start + fadeIn;
    retireCurrent(end);

    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(1, end);
    gain.connect(master);

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    const track = { key, source, gain, start, fadeIn };
    source.onended = () => {
      if (retiring === track) retiring = null;
      source.disconnect();
      gain.disconnect();
    };
    source.start(start);
    current = track;
  }

  function setLabel(text) {
    button.textContent = text;
    button.setAttribute('aria-pressed', String(enabled));
  }

  function stopMusic(label = 'Music off') {
    enabled = false;
    request++;
    activation++;
    if (master) master.gain.setTargetAtTime(0, context.currentTime, .04);
    if (context) retireCurrent(context.currentTime + .18);
    current = null;
    setLabel(label);
  }

  async function syncMusic() {
    const key = scene;
    const ticket = ++request;
    if (current?.key === key) return;
    try {
      const buffer = await loadTrack(key);
      if (enabled && ticket === request) startTrack(key, buffer);
    } catch {
      if (enabled && ticket === request) stopMusic('Retry music');
    }
  }

  button.addEventListener('click', async () => {
    if (enabled) {
      stopMusic();
      return;
    }
    enabled = true;
    const attempt = ++activation;
    setLabel('Music loading…');
    try {
      if (!master) {
        getAudioContext();
        master = context.createGain();
        master.gain.value = musicVolume;
        master.connect(context.destination);
      }

      // Call resume from the button action so browsers allow playback.
      const resumed = resumeAudioContext();
      master.gain.setTargetAtTime(musicVolume, context.currentTime, .12);
      const synced = syncMusic();
      const ticket = request;
      await Promise.all([resumed, synced]);
      if (enabled && ticket === request) setLabel('Music on');
    } catch {
      if (enabled && attempt === activation) stopMusic('Retry music');
    }
  });

  return next => {
    if (next === scene) return;
    scene = next;
    if (enabled) void syncMusic().then(() => {
      if (enabled && current) setLabel('Music on');
    });
  };
}
