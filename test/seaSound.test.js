import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IntroSound, eventSound } from '../src/audio/introSound.js';
import { diskSceneFile } from '../src/files/sceneKeys.js';
import { CHANTY, CHANTY_BEATS, chantyAt, midiHz, BEDS } from '../src/audio/seaVoices.js';
import { SoundScape } from '../src/audio/sound.js';
import { INTRO_SCRIPT } from './introFrame.mjs';

// (each beat's ambience the intro's film's data since FEAT-492: its scene file's film.sound)
// (the intro a world on the Fantasy world, FEAT-493: its file read with its base's)
const INTRO_AMBIENCE = diskSceneFile('intro').scene.film.sound.ambience;
// (what the world's events sound as: the intro's film's data, FEAT-492 WP-PAGESCENES2)
const INTRO_EVENTS = diskSceneFile('intro').scene.film.sound.events;
const introEventSound = (e) => eventSound(INTRO_EVENTS, e);

/** A Web Audio stand-in that counts the nodes made (as in gunSound.test.js). */
function fakeAudio() {
  const param = (v = 0) => ({ value: v, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime(x) { if (!Number.isFinite(x) || x <= 0) throw new Error(`ramp to ${x}`); }, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  const st = { made: 0 };
  const node = () => {
    st.made++;
    return {
      connect: (n) => n, disconnect() {}, start() {}, stop() {},
      gain: param(1), frequency: param(440), Q: param(1), playbackRate: param(1), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), detune: param(),
      positionX: param(), positionY: param(), positionZ: param(), buffer: null, loop: false, type: '', getChannelData: () => new Float32Array(8),
    };
  };
  class Ctx {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 4;
      this.state = 'running';
      this.destination = node();
      this.listener = { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(), upX: param(), upY: param(), upZ: param() };
    }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createPanner() { return node(); }
    createDynamicsCompressor() { return node(); }
    createConvolver() { return node(); }
    createBuffer() { return node(); }
    close() {}
  }
  return { Ctx, st };
}

test('the intro has sound: each beat its ambience, the world\'s guns and the kraken heard, a voice under each line', () => {
  // every beat of the film has its ambience, of beds that exist
  for (const B of INTRO_SCRIPT.beats) {
    const A = INTRO_AMBIENCE[B.id];
    assert.ok(A, `ambience for ${B.id}`);
    for (const k of Object.keys(A.beds)) assert.ok(BEDS[k], `${B.id}: bed ${k}`);
  }
  assert.ok(INTRO_AMBIENCE.dock.every.gull && INTRO_AMBIENCE.dock.every.creak, 'gulls and creaking at the dock');
  assert.ok(INTRO_AMBIENCE.night.every.thunder && INTRO_AMBIENCE.night.beds.storm, 'the storm and thunder');
  assert.ok(INTRO_AMBIENCE.morning.beds.surf, 'the morning surf');
  assert.equal(introEventSound({ type: 'cannon' }), 'gun');
  assert.equal(introEventSound({ type: 'kraken', kind: 'surfaced' }), 'roar');
  assert.equal(introEventSound({ type: 'kraken', kind: 'crack' }), 'crack');
  assert.equal(introEventSound({ type: 'kraken', kind: 'mastSnapped' }), 'crackBig');
  const { Ctx, st } = fakeAudio();
  const S = new IntroSound({ Ctx, ambience: INTRO_AMBIENCE, events: INTRO_EVENTS }).start();
  assert.ok(S.ctx);
  for (const B of INTRO_SCRIPT.beats) {
    const m0 = st.made;
    for (let k = 0; k < 600; k++) {
      S.ctx.currentTime += 1 / 30;
      S.update(1 / 30, B.id, k === 10 ? [{ type: 'cannon', pos: [0, 0, 0] }, { type: 'kraken', kind: 'surfaced', pos: [0, 0, 0] }, { type: 'kraken', kind: 'mastSnapped', pos: [0, 0, 0] }] : []);
    }
    assert.equal(S.beds.size, Object.keys(INTRO_AMBIENCE[B.id].beds).length, `${B.id}: its beds`);
    assert.ok(st.made - m0 > 50, `${B.id}: sounds made (${st.made - m0})`);
  }
  for (const k of ['gull', 'creak', 'rope', 'pawl', 'thunder', 'thunderNear', 'distantGuns', 'gun', 'roar', 'groan', 'shriek', 'crack', 'crackBig']) S.play(k);
  const m1 = st.made;
  S.line({ who: 'agent', name: 'Captain', text: 'All hands! Make sail, and lively there!' });
  assert.ok(st.made > m1 + 10, 'a voice');
  S.stop();
  assert.equal(S.ctx, null);
});

test('the chanty and the fiddle at the capstan; the pawls; the kraken in the walk-through\'s sound', () => {
  assert.equal(CHANTY_BEATS, CHANTY.reduce((s, n) => s + n[1], 0));
  assert.equal(chantyAt(0).midi, 69);
  assert.equal(chantyAt(CHANTY_BEATS).i, 0, 'it repeats');
  assert.ok(Math.abs(midiHz(69) - 440) < 1e-9);
  for (let b = 0; b < CHANTY_BEATS * 2; b += 0.25) {
    const N = chantyAt(b);
    assert.ok(N.start <= b + 1e-9 && b < N.start + N.len + 1e-9, `beat ${b}`);
  }
  const { Ctx, st } = fakeAudio();
  globalThis.window = { AudioContext: Ctx };
  try {
    const S = new SoundScape();
    S.start();
    const ship = { capstan: { rate: 0.4, def: { at: [0, 2, 0] } }, toWorld: (p) => p };
    const w = { frigates: [{ ship, crew: { tasks: [{ fiddler: {}, done: false }] } }], krakens: [{ state: 'seize', p: [30, 0, 0] }], events: [] };
    const state = { listener: { pos: [2, 2, 2], forward: [0, 0, -1], up: [0, 1, 0] }, world: w, events: w.events, enemies: [], boats: [], cars: [], helis: [] };
    S.state = state;
    const m0 = st.made;
    for (let k = 0; k < 300; k++) {
      S.ctx.currentTime += 1 / 30;
      S.updateSea(w, S.ctx.currentTime);
    }
    assert.ok(w.frigates[0]._chanty?.beat > 10, 'the tune goes on with the heaving');
    assert.ok(st.made - m0 > 100, `notes sung and fiddled (${st.made - m0} nodes)`);
    const m1 = st.made;
    S.krakenEvent({ kind: 'surfaced', pos: [10, 0, 0] });
    S.krakenEvent({ kind: 'crack', pos: [10, 0, 0] });
    assert.ok(st.made > m1 + 10, 'its roar, the timbers');
    // (no fiddler, the capstan still: no tune)
    w.frigates[0].crew.tasks[0].done = true;
    S.updateSea(w, (S.ctx.currentTime += 1));
    assert.equal(w.frigates[0]._chanty, null);
  } finally {
    delete globalThis.window;
  }
});
