import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { CUE_SOUNDS, cuesCrossed, fireCues, setCueSink, normalizeCues, addAudio, MAX_AUDIO_BYTES } from '../src/audio/cues.js';
import { normalizeClip, normalizeLibrary, saveCustom, loadCustom, exportAll, importAll, overrideId } from '../src/ai/customAnims.js';
import { partClip, setPartLibrary, savePartLibrary, loadPartLibrary, partLibrary, normalizePartClip } from '../src/rig/rigParts.js';
import { startRun, stepRun } from '../src/sim/boarding.js';
import { mountSoundtrack } from '../src/editor/soundtrackPanel.js';
import { CUE_SYNTHS } from '../src/audio/cueSounds.js';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, IDLE } from '../src/operator/rig.js';
import { installCustom } from '../src/ai/customAnims.js';

/** A figure as test/customAnims.test.js makes one (boxes for its meshes). */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return new OperatorFigure(A, { zones: false, loadout: 'rifle' });
}

const memStore = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('cues fire at their times: once each as the clip passes them, round the end of a loop, none while held', () => {
  const cues = normalizeCues([{ t: 0, sound: 'doorOpen' }, { t: 0.5, sound: 'footstep' }, { t: 1.2, sound: 'doorSlam' }], 1.5);
  const heard = [];
  setCueSink(({ cue }) => heard.push(cue.sound));
  const c = { length: 1.5, loop: false, cues };
  // played on in steps of 1/30 s from its start
  let t = -1;
  for (let k = 0; k <= 45; k++) {
    const t1 = Math.min(1.5, k / 30);
    fireCues(c, t, t1);
    t = t1;
  }
  assert.deepEqual(heard, ['doorOpen', 'footstep', 'doorSlam'], 'each once, in order');
  // held (paused): none
  heard.length = 0;
  fireCues(c, 0.7, 0.7);
  assert.equal(heard.length, 0);
  // round a loop's end: the one at 0 and the one at 0.5 again
  assert.deepEqual(cuesCrossed(cues, 1.4, 0.6, 1.5, true).map((q) => q.sound), ['doorOpen', 'footstep']);
  assert.deepEqual(cuesCrossed(cues, 1.4, 0.6, 1.5, false), [], 'a once clip does not wrap');
  // a loop cue lasts to the clip's end
  let got = null;
  setCueSink((x) => (got = x));
  fireCues({ length: 4, cues: normalizeCues([{ t: 1, sound: 'engineIdle', loop: true }], 4) }, 0.9, 1.1);
  assert.ok(Math.abs(got.dur - 3) < 1e-9, `to the end (${got.dur})`);
  setCueSink(null);
  // every library sound has its synth
  for (const k of Object.keys(CUE_SOUNDS)) assert.equal(typeof CUE_SYNTHS[k], 'function', k);
});

test('a figure playing a clip with a soundtrack (a custom clip, a built-in edited): its cues heard as he passes them, where he is', () => {
  const heard = [];
  setCueSink(({ cue, at, by }) => heard.push([cue.sound, at, by]));
  const c = normalizeClip({ name: 'Knock knock', base: 'idle', length: 1, loop: false, cues: [{ t: 0.1, sound: 'woodKnock' }, { t: 0.6, sound: 'doorCreak' }] });
  installCustom({ clips: { [c.id]: c }, overrides: { wipeBar: { length: 2, cues: [{ t: 0.5, sound: 'glass' }] } } });
  const f = figure();
  f.group.position.set(3, 0, -2);
  f.group.updateMatrixWorld(true);
  f.play(c.id, { fade: 0, restart: true });
  // (its base, idle, one round IDLE.period s (4.2 s since WP-HEADP 2, FEAT-254: one slow breath; human.rig.json's
  // idle.period): a little less than one round)
  for (let i = 0; i < Math.round(IDLE.period * 0.87 * 60); i++) f.update(1 / 60);
  assert.deepEqual(heard.map((h) => h[0]), ['woodKnock', 'doorCreak'], 'each once, in order');
  assert.ok(Math.abs(heard[0][1][0] - 3) < 1e-6 && heard[0][2] === f, 'at him, by him');
  heard.length = 0;
  f.play('wipeBar', { fade: 0, restart: true });
  for (let i = 0; i < 130; i++) f.update(1 / 60);
  assert.ok(heard.length >= 1 && heard.every((h) => h[0] === 'glass'), 'an override of a built-in sounds where the built-in plays');
  installCustom({});
  setCueSink(null);
});

test('the boarding clips sound as they play: the door, the steps, the slam, at their times', () => {
  setPartLibrary({});
  const heard = [];
  setCueSink(({ cue, at }) => heard.push([+R.t.toFixed(3), cue.sound, !!at]));
  let R = null;
  R = startRun({ kind: 'car', clip: 'in', at: [0.12, 0.48, -0.43], toWorld: (l) => l });
  while (stepRun(R, 1 / 60));
  const c = partClip('car.getIn');
  assert.deepEqual(heard.map((h) => h[1]), c.cues.map((q) => q.sound));
  for (const [i, q] of c.cues.entries()) assert.ok(heard[i][0] >= q.t - 1e-9 && heard[i][0] < q.t + 2 / 60, `${q.sound} at ${q.t} (${heard[i][0]})`);
  assert.ok(heard.every((h) => h[2]), 'where he is');
  assert.ok(['doorOpen', 'doorSlam', 'footstep'].every((s) => heard.some((h) => h[1] === s)), 'door, steps, slam by default');
  assert.ok(partClip('tank.getIn').cues.some((q) => q.sound === 'engineStart'), 'the tank starts up');
  setCueSink(null);
});

test('cues are saved with the clip: custom clips and overrides (and their imported files), part clips', () => {
  const audio = { 'creak.ogg': 'data:audio/ogg;base64,T2dnUw==' };
  const clip = normalizeClip({ name: 'Wave', length: 2, cues: [{ t: 0.4, sound: 'whoosh', volume: 0.6 }, { t: 1, file: 'creak.ogg', loop: true }, { t: 1.5, sound: 'musicCalm', track: 'Bed' }, { t: 1, file: 'gone.mp3' }], audio });
  assert.equal(clip.cues.length, 3, 'a cue of a file not kept is dropped');
  assert.equal(clip.cues[2].music, true);
  const lib = { clips: { [clip.id]: clip }, overrides: { walk: { length: 1, cues: [{ t: 0.25, sound: 'footstep' }] } } };
  const store = memStore();
  assert.ok(saveCustom(lib, store));
  const back = loadCustom(store);
  assert.deepEqual(back.clips[clip.id].cues, clip.cues);
  assert.deepEqual(back.clips[clip.id].audio, audio);
  assert.equal(back.overrides.walk.cues[0].sound, 'footstep');
  assert.equal(back.overrides.walk.id, overrideId('walk'));
  // in the library's export too
  assert.deepEqual(importAll(exportAll({ custom: back })).custom.clips[clip.id].cues, clip.cues);
  // a clip without cues stays as it was (no empty cues)
  assert.equal('cues' in normalizeClip({ name: 'Plain' }), false);
  assert.deepEqual(normalizeLibrary(lib).clips[clip.id].cues, clip.cues);
  // a part clip's
  const ps = memStore();
  setPartLibrary({});
  const pc = normalizePartClip({ ...partClip('van.getIn'), cues: [{ t: 0.1, sound: 'slideRun' }, { t: 3.4, sound: 'slideThud', volume: 1.3 }] });
  savePartLibrary({ clips: { [pc.id]: pc } }, ps);
  setPartLibrary({});
  loadPartLibrary(ps);
  assert.deepEqual(partLibrary().clips['van.getIn'].cues, pc.cues);
  assert.equal(partClip('van.getIn').cues[1].volume, 1.3);
  setPartLibrary({});
  // imported files: kept with the clip, within the size
  const c2 = {};
  assert.equal(addAudio(c2, 'a.wav', 'data:audio/wav;base64,AAAA'), 'a.wav');
  assert.equal(addAudio(c2, 'a.wav', 'data:audio/wav;base64,BBBB'), 'a.wav (2)');
  assert.equal(addAudio(c2, 'big.wav', 'data:audio/wav;base64,' + 'A'.repeat(MAX_AUDIO_BYTES * 2)), null);
  assert.equal(addAudio(c2, 'x.png', 'data:image/png;base64,AAAA'), null);
});

test('the Soundtrack panel: add a sound at the time shown, set its time, volume and loop, a music track, an imported file, take one out', async () => {
  installFakeDom();
  const el = document.createElement('div');
  document.body.append(el);
  const clip = { id: 'c_x', label: 'X', length: 3, cues: [] };
  let now = 1.25, changed = 0, heard = null, sought = null;
  const ui = mountSoundtrack(el, { get: () => clip, changed: () => changed++, time: () => now, length: () => 3, seek: (t) => (sought = t), preview: (q) => (heard = q), readFile: async () => 'data:audio/mpeg;base64,SUQz' });
  assert.match(el.querySelector('.stHead').textContent, /No sound yet/);
  el.querySelector('[data-id="stAddSound"]').value = 'doorSlam';
  el.querySelector('[data-id="stAdd"]').click();
  assert.equal(clip.cues.length, 1);
  assert.deepEqual([clip.cues[0].t, clip.cues[0].sound], [1.25, 'doorSlam']);
  assert.ok(changed > 0, 'the clip marked edited');
  // its row: time, volume, loop
  const row = () => el.querySelector('.stRow');
  const t = row().querySelector('[data-id="stTime"]');
  t.value = '2.5';
  t.dispatch('change');
  assert.equal(clip.cues[0].t, 2.5);
  const v = row().querySelector('[data-id="stVol"]');
  v.value = '0.4';
  v.dispatch('change');
  assert.equal(clip.cues[0].volume, 0.4);
  const lp = row().querySelector('[data-id="stLoop"]');
  lp.checked = true;
  lp.dispatch('change');
  assert.equal(clip.cues[0].loop, true);
  row().querySelector('[data-id="stHear"]').click();
  assert.equal(heard?.sound, 'doorSlam');
  // the mark on the strip: a click goes to its time
  el.querySelector('.stMark').click();
  assert.equal(sought, 2.5);
  // a music track from the time shown
  now = 0.5;
  el.querySelector('[data-id="stTrackName"]').value = 'Theme';
  el.querySelector('[data-id="stAddMusicBtn"]').click();
  const mus = clip.cues.find((q) => q.music);
  assert.deepEqual([mus.t, mus.track, mus.dur], [0.5, 'Theme', 2.5]);
  assert.equal(el.querySelectorAll('.stMark.music').length, 1, 'on its lane');
  // an imported file: kept with the clip
  const cue = await ui.importFile({ name: 'engine.mp3', size: 2000 });
  assert.equal(cue.file, 'engine.mp3');
  assert.ok(clip.audio['engine.mp3'].startsWith('data:audio/'));
  assert.equal(await ui.importFile({ name: 'huge.wav', size: MAX_AUDIO_BYTES + 1 }), null);
  assert.match(el.querySelector('[data-id="stNote"]').textContent, /more than/);
  assert.equal(clip.cues.length, 3);
  assert.match(el.querySelector('.stHead').textContent, /3 cues \(1 music\)/);
  // taken out
  el.querySelectorAll('.stRow')[0].querySelector('[data-id="stDel"]').click();
  assert.equal(clip.cues.length, 2);
});
