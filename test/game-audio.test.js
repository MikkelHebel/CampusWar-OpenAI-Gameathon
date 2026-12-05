import test from 'node:test';
import assert from 'node:assert/strict';
import {GameAudio, synthesizeCue} from '../public/game-audio.js';

const nextTurn = () => new Promise(resolve => setImmediate(resolve));
const click = () => ({type:'click'});

function fixture(preference = new Map()) {
  const attributes = new Map();
  const label = {};
  let contexts = 0;
  const started = [];
  const stopped = [];
  class Input {
    listeners = new Map();
    addEventListener(type, listener) { this.listeners.set(type, listener); }
    emit(type, isTrusted = true) { this.listeners.get(type)?.({isTrusted}); }
  }
  const button = Object.assign(new Input(), {
    querySelector:() => label,
    setAttribute:(key, value) => attributes.set(key,value)
  });
  const input = new Input();
  const context = {
    sampleRate:24_000,
    state:'suspended',
    async resume() { this.state = 'running'; },
    createGain:() => ({gain:{value:0},connect(){}}),
    createBuffer(_channels, size) {
      const samples = new Float32Array(size);
      return {getChannelData:() => samples};
    },
    createBufferSource() {
      return {
        connect(){}, disconnect(){},
        start(){started.push(this);},
        stop(){stopped.push(this);this.onended?.();}
      };
    }
  };
  const audio = new GameAudio(button, {
    input,
    storage:{getItem:key => preference.get(key),setItem:(key,value) => preference.set(key,value)},
    createContext:() => {contexts++;return context;}
  });
  return {audio, button, input, label, attributes, context, started, stopped, contexts:() => contexts};
}

test('fallback effects synthesize distinct finite, audible buffers without clipping', () => {
  const {context} = fixture();
  const signatures = new Set();
  for (const cue of ['claim','contest','reward','build','upgrade','recruit','launch','gift']) {
    const samples = synthesizeCue(context,cue).getChannelData(0);
    const peak = samples.reduce((max,value) => Math.max(max,Math.abs(value)),0);
    assert.ok(samples.length > 2000 && samples.length < 10_000,cue);
    assert.ok(Number.isFinite(peak) && peak > .10 && peak < 1,cue);
    signatures.add(String(peak) + ':' + samples.length);
  }
  assert.equal(signatures.size,8);
  assert.equal(synthesizeCue(context,'unknown'),null);
});

test('trusted input unlocks audio, with one cue for each correctly matched local receipt', async () => {
  const {audio,input,started,contexts} = fixture();
  audio.confirm({cues:['claim']},[click()]);
  input.emit('pointerdown',false);
  assert.equal(contexts(),0);
  input.emit('pointerdown');
  input.emit('keydown');
  assert.equal(contexts(),1);

  const order = click();
  audio.confirm({},[order]); // Optimistic updates provide no cue.
  audio.confirm({cues:['claim','reward']},[order]); // A mismatched batch is ignored.
  audio.confirm({cues:['claim']},[order]);
  audio.confirm({cues:['claim']},[order]); // Retry after the same receipt.
  audio.confirm({cues:['claim']},[]); // Another player's action.
  audio.confirm({cues:[null]},[click()]);
  audio.confirm({cues:['build']},[click()]);
  audio.confirm({cues:['reward',null,'build']},[click(),click(),{type:'build'}]);
  await nextTurn();
  assert.equal(started.length,3);
});

test('the persistent sound toggle stops active sources and requires a new gesture to enable playback', async () => {
  const preference = new Map();
  let view = fixture(preference);
  view.input.emit('pointerup');
  view.audio.confirm({cues:['contest']},[click()]);
  await nextTurn();
  assert.equal(view.started.length,1);
  view.button.emit('click');
  assert.equal(view.label.textContent,'Off');
  assert.equal(view.attributes.get('aria-pressed'),'false');
  assert.equal(view.stopped.length,1);
  view.audio.confirm({cues:['contest']},[click()]);
  await nextTurn();
  assert.equal(view.started.length,1);

  view = fixture(preference);
  assert.equal(view.label.textContent,'Off');
  view.input.emit('pointerdown');
  assert.equal(view.contexts(),0);
  view.button.emit('click');
  assert.equal(view.label.textContent,'On');
  view.audio.confirm({cues:['recruit']},[{type:'recruit'}]);
  await nextTurn();
  assert.equal(view.started.length,1);
});
