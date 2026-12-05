const settingKey = 'campuswar-sound-effects';
const clickCues = new Set(['claim', 'contest', 'reward']);
const orderCues = new Set(['build', 'upgrade', 'recruit', 'launch', 'gift']);
// Start, duration, start pitch, end pitch, level, texture. The short envelopes
// keep these fallback cues distinct when several moves resolve close together.
const fallbackNotes = {
  claim: [[0, .08, 370, 415, .31, .03], [.044, .11, 555, 622, .32, 0]],
  contest: [[0, .12, 173, 104, .48, .32], [.057, .08, 252, 171, .21, .24]],
  reward: [[0, .11, 523, 523, .37, 0], [.054, .12, 659, 659, .32, 0], [.109, .18, 784, 784, .31, 0]],
  build: [[0, .08, 264, 198, .41, .12], [.061, .15, 352, 441, .35, .04]],
  upgrade: [[0, .10, 294, 392, .34, 0], [.055, .15, 494, 659, .36, 0]],
  recruit: [[0, .10, 221, 221, .38, .08], [.082, .13, 294, 330, .37, .08]],
  launch: [[0, .22, 114, 75, .46, .22], [.05, .27, 295, 88, .21, .52]],
  gift: [[0, .10, 392, 440, .31, 0], [.059, .14, 587, 523, .31, 0]]
};

export function synthesizeCue(context, cue) {
  if (!Object.hasOwn(fallbackNotes, cue)) return null;
  const notes = fallbackNotes[cue];
  const rate = context.sampleRate;
  const duration = Math.max(...notes.map(([start, length]) => start + length));
  const buffer = context.createBuffer(1, Math.ceil(duration * rate), rate);
  const data = buffer.getChannelData(0);
  let seed = 617;
  for (const [start, length, from, to, level, texture] of notes) {
    const offset = Math.round(start * rate);
    const samples = Math.min(data.length - offset, Math.floor(length * rate));
    let phase = 0;
    let noise = 0;
    for (let i = 0; i < samples; i++) {
      const progress = i / samples;
      const envelope = Math.min(1, i / (rate * .007)) * (1 - progress) ** 2;
      phase += 2 * Math.PI * (from + (to - from) * progress) / rate;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      noise = .75 * noise + .25 * (seed / 2147483648 - 1);
      const tone = .79 * Math.sin(phase) + .18 * Math.sin(phase * 2) + .03 * Math.sin(phase * 3);
      data[offset + i] += envelope * level * (tone * (1 - texture) + noise * texture);
    }
  }
  return buffer;
}

function soundStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

function browserAudioContext() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return Context ? new Context() : null;
}

export class GameAudio {
  #enabled = true;
  #context;
  #master;
  #resuming;
  #epoch = 0;
  #confirmed = new WeakSet();
  #sources = new Set();
  #samples = new Map();
  #createContext;
  #loadCue;

  constructor(button, {input = document, storage = soundStorage(), createContext = browserAudioContext, loadCue = synthesizeCue} = {}) {
    this.#createContext = createContext;
    this.#loadCue = loadCue;
    const label = button.querySelector('[aria-hidden="true"]');
    try { this.#enabled = storage?.getItem(settingKey) !== 'off'; } catch {}
    const reflect = () => {
      button.setAttribute('aria-pressed', String(this.#enabled));
      label.textContent = this.#enabled ? 'On' : 'Off';
    };
    const unlock = event => {
      if (event.isTrusted && this.#enabled) this.#unlock();
    };
    input.addEventListener('pointerdown', unlock, {capture:true, passive:true});
    input.addEventListener('pointerup', unlock, {capture:true, passive:true});
    input.addEventListener('keydown', unlock, true);
    button.addEventListener('click', event => {
      this.#enabled = !this.#enabled;
      try { storage?.setItem(settingKey, this.#enabled ? 'on' : 'off'); } catch {}
      reflect();
      if (this.#enabled) {
        unlock(event);
      } else {
        this.#epoch++;
        for (const source of this.#sources) source.stop();
        this.#sources.clear();
      }
    });
    reflect();
  }

  confirm(frame, actions) {
    if (!Array.isArray(frame?.cues) || frame.cues.length !== actions.length) return;
    for (const [index, action] of actions.entries()) {
      if (!action || typeof action !== 'object' || this.#confirmed.has(action)) continue;
      this.#confirmed.add(action);
      const cue = frame.cues[index];
      if (action.type === 'click' ? clickCues.has(cue) : cue === action.type && orderCues.has(cue)) {
        void this.#play(cue);
      }
    }
  }

  #unlock() {
    try {
      if (!this.#context) {
        const context = this.#createContext();
        if (!context) return;
        this.#context = context;
        this.#master = context.createGain();
        this.#master.gain.value = .31;
        this.#master.connect(context.destination);
      }
      if (this.#context.state !== 'running' && !this.#resuming) {
        this.#resuming = this.#context.resume().catch(() => {}).finally(() => { this.#resuming = null; });
      }
    } catch {}
  }

  async #play(cue) {
    if (!this.#enabled || !this.#context) return;
    const epoch = this.#epoch;
    try {
      if (this.#resuming) await this.#resuming;
      if (!this.#enabled || epoch !== this.#epoch || this.#context.state !== 'running') return;
      if (!this.#samples.has(cue)) this.#samples.set(cue, this.#loadCue(this.#context, cue));
      const buffer = await this.#samples.get(cue);
      if (!buffer || !this.#enabled || epoch !== this.#epoch || this.#context.state !== 'running') return;
      const source = this.#context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.#master);
      source.onended = () => {
        this.#sources.delete(source);
        source.disconnect();
      };
      if (this.#sources.size >= 4) {
        const oldest = this.#sources.values().next().value;
        this.#sources.delete(oldest);
        oldest.stop();
      }
      this.#sources.add(source);
      source.start();
    } catch {
      // An unavailable asset or blocked output must never interrupt the match.
      this.#samples.delete(cue);
    }
  }
}
