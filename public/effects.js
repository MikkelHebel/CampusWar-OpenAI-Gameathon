import { audioAvailable, getAudioContext, resumeAudioContext } from './music.js';

const preference = 'campuswar-effects';
const cues = {
  tap(at) {
    texture(at, .027, 'bandpass', 2300, .65, .12);
    tone(at, 280, 220, .028, .026);
  },
  blocked(at) {
    knock(at, 145, .065, .09);
    knock(at + .063, 115, .075, .066);
  },
  hit(at) {
    knock(at, 128, .095, .13);
    texture(at + .007, .078, 'bandpass', 730, .6, .13);
  },
  capture(at) {
    knock(at, 155, .075, .105);
    texture(at + .026, .074, 'bandpass', 920, .6, .11);
    tone(at + .05, 462, 430, .095, .038);
  },
  landmark(at) {
    knock(at, 120, .15, .16);
    metal(at + .035, 330, .37, .08);
    metal(at + .13, 495, .46, .077);
  },
  crate(at) {
    // Wooden lid, hinge drag, and loose hardware settling in the box.
    knock(at, 206, .085, .135);
    texture(at + .052, .15, 'bandpass', 1420, .72, .11);
    knock(at + .145, 257, .11, .09);
    metal(at + .16, 610, .15, .054);
    metal(at + .215, 710, .1, .031);
  },
  build(at) {
    knock(at, 97, .24, .19);
    texture(at + .016, .19, 'bandpass', 540, .55, .17);
    knock(at + .096, 175, .12, .12);
  },
  'build-factory'(at) {
    // Weight lands first. The higher body and delayed steel help on laptop speakers.
    tone(at, 110, 59, .31, .29);
    tone(at, 202, 146, .19, .16, 'triangle');
    texture(at, .19, 'lowpass', 510, .7, .25);
    texture(at + .017, .125, 'bandpass', 1330, .66, .15);
    metal(at + .035, 385, .29, .11);
    metal(at + .114, 510, .16, .054);
    knock(at + .17, 132, .14, .083);
  },
  upgrade(at) {
    texture(at, .11, 'bandpass', 1680, .85, .12);
    metal(at + .045, 445, .14, .09);
    metal(at + .106, 535, .18, .12);
    knock(at + .145, 172, .1, .105);
  },
  launch(at) {
    texture(at, .31, 'bandpass', 990, .55, .20);
    tone(at + .05, 91, 47, .31, .20);
    texture(at + .07, .32, 'lowpass', 390, .7, .26);
  },
  confirm(at) {
    texture(at, .035, 'bandpass', 1550, .68, .10);
    metal(at + .032, 437, .15, .07);
  },
  win(at) {
    // The round result still gets a brief musical cue.
    for (const [offset, frequency] of [[0, 392], [.10, 523.25], [.20, 659.25], [.30, 783.99]]) {
      tone(at + offset, frequency, frequency, .24, .10, 'triangle');
    }
  }
};

// In a fast click burst, one cue should represent the most significant result.
const cuePriority = ['landmark', 'crate', 'launch', 'upgrade', 'build-factory', 'build', 'confirm', 'capture', 'hit', 'blocked'];
let context, bus, noiseBuffer, starting;
let enabled = true;
const lastPlayed = new Map();
try { enabled = (localStorage.getItem(preference) ?? localStorage.getItem('campuswar-sound-effects')) !== 'off'; } catch {}

export function unlockEffects() {
  if (!enabled || !audioAvailable) return;
  try {
    if (!context) {
      context = getAudioContext();
      bus = context.createGain();
      bus.gain.value = .7;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.ratio.value = 3;
      bus.connect(compressor);
      compressor.connect(context.destination);
    }
    if (context.state !== 'running' && !starting) {
      starting = resumeAudioContext().catch(() => {}).finally(() => { starting = null; });
    }
  } catch {
    // Audio is optional. The game can still be played without it.
  }
  return starting;
}

function voice(source, at, duration, volume, filter) {
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.linearRampToValueAtTime(volume, at + .002);
  envelope.gain.exponentialRampToValueAtTime(Math.max(.0001, volume * .16), at + duration * .4);
  envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
  if (filter) {
    source.connect(filter);
    filter.connect(envelope);
  } else {
    source.connect(envelope);
  }
  envelope.connect(bus);
  source.onended = () => {
    source.disconnect();
    filter?.disconnect();
    envelope.disconnect();
  };
}

function tone(at, frequency, endFrequency, duration, volume, type = 'sine') {
  const source = context.createOscillator();
  source.type = type;
  source.frequency.setValueAtTime(frequency, at);
  source.frequency.exponentialRampToValueAtTime(endFrequency, at + duration * .7);
  voice(source, at, duration, volume);
  source.start(at);
  source.stop(at + duration);
}

function texture(at, duration, type, frequency, resonance, volume) {
  if (!noiseBuffer) {
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = resonance;
  voice(source, at, duration, volume, filter);
  source.start(at, Math.random() * (noiseBuffer.duration - duration), duration);
}

function knock(at, pitch, duration, volume) {
  const variedPitch = pitch * (.94 + Math.random() * .12);
  tone(at, variedPitch, variedPitch * .56, duration, volume, 'triangle');
  texture(at, duration * .7, 'bandpass', variedPitch * 4, .65, volume);
}

function metal(at, pitch, duration, volume) {
  // Inharmonic partials evoke a plate ringing rather than a pitched note.
  tone(at, pitch, pitch * .98, duration, volume * .55);
  tone(at, pitch * 1.57, pitch * 1.56, duration * .65, volume * .30);
  tone(at, pitch * 2.39, pitch * 2.36, duration * .36, volume * .22);
  texture(at, duration * .22, 'bandpass', pitch * 4, 1.1, volume * .6);
}

export function playEffect(cue) {
  if (!enabled || context?.state !== 'running' || !Object.hasOwn(cues, cue)) return;
  const now = context.currentTime;
  if (now - (lastPlayed.get(cue) ?? -1) < .09) return;
  lastPlayed.set(cue, now);
  cues[cue](now + .005);
}

export function playActionEffects(effects) {
  const cue = cuePriority.find(key => effects?.includes(key));
  if (cue) playEffect(cue);
}

export function setupEffects(toggle) {
  if (!audioAvailable) {
    toggle.hidden = true;
    return;
  }
  const update = () => {
    toggle.textContent = enabled ? 'Sound on' : 'Sound off';
    toggle.setAttribute('aria-pressed', String(enabled));
    if (bus) bus.gain.setTargetAtTime(enabled ? .7 : 0, context.currentTime, .01);
  };
  update();
  toggle.addEventListener('click', () => {
    enabled = !enabled;
    update();
    try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch {}
  });
  document.addEventListener('click', event => {
    const control = event.target.closest?.('button, summary, a[href], input[type=radio]');
    if (!control || control.disabled || control.hasAttribute('data-game-order') || !enabled) return;
    unlockEffects();
    if (starting) void starting.then(() => playEffect('tap'));
    else playEffect('tap');
  });
}
