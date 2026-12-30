// FEAT-213 (WP-LIPAUDIO): lip sync from a recorded line. A WAV read in pure JS, its frames' loudness and bands
// (faceAnswer.js soundFeatures) → Rhubarb's shapes (A–H, X) → viseme keys mouthAt plays; optionally on a transcript;
// saved with an object's head (headFace.audioTrack), played on its morph targets or its jaw's vertices; a figure's
// FaceAnim.speak takes the track. All on synthetic signals: sine bursts, silence, a vowel-like formant mix, a hiss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import RULES from '../src/files/rules/lipAudio.json' with { type: 'json' };
import { parseWav, fft, analyseFrames, shapeOfFrame, lipTrackFromAudio, shapeAt, RHUBARB_SHAPES } from '../src/audio/lipAudio.js';
import { normalizeSpeechTrack, normalizeObjectHead, resolveObjectHead, jawVertices, VISEMES, mouthAt } from '../src/objects/headFace.js';
import { attachHeadPlayback } from '../src/operator/objectHead.js';
import { FaceAnim } from '../src/operator/faceAnim.js';
import { primitive } from '../src/objects/design.js';
import { piecesOf } from '../src/objects/pieces.js';

const SR = 16000;
/** A signal from parts: [seconds, (t) => sample] (null: silence). */
function signal(parts) {
  const n = parts.reduce((a, [s]) => a + Math.round(s * SR), 0);
  const out = new Float32Array(n);
  let at = 0;
  for (const [s, f] of parts) {
    const m = Math.round(s * SR);
    if (f) for (let i = 0; i < m; i++) out[at + i] = f(i / SR);
    at += m;
  }
  return out;
}
const sine = (hz, a) => (t) => a * Math.sin(2 * Math.PI * hz * t);
const mix = (...fs) => (t) => fs.reduce((s, f) => s + f(t), 0);
// silence .3 | an oo-like low tone .4 | a short gap .06 | an aa-like formant pair .4 | silence .3 | a hiss .3 | silence .3
const PARTS = [
  [0.3, null],
  [0.4, sine(400, 0.3)],
  [0.06, null],
  [0.4, mix(sine(800, 0.3), sine(2000, 0.3))],
  [0.3, null],
  [0.3, mix(sine(4500, 0.1), sine(5500, 0.1), sine(6500, 0.1))],
  [0.3, null],
];
const at = (k) => PARTS.slice(0, k).reduce((a, [s]) => a + s, 0);
const mid = (k) => at(k) + PARTS[k][0] / 2;

/** A 16-bit PCM WAV of channels (each a Float32Array). */
function wav16(chs, sr) {
  const n = chs[0].length, c = chs.length;
  const b = new ArrayBuffer(44 + n * c * 2), dv = new DataView(b);
  const w = (o, s) => [...s].forEach((ch, i) => dv.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * c * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, c, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * c * 2, true); dv.setUint16(32, c * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, n * c * 2, true);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) dv.setInt16(44 + (i * c + k) * 2, Math.round(Math.max(-1, Math.min(1, chs[k][i])) * 32767), true);
  return b;
}

test('WP-LIPAUDIO: a WAV read in pure JS (16-bit stereo mixed to mono); not a WAV: null', () => {
  const L = Float32Array.from({ length: 800 }, (_, i) => Math.sin(i / 10) * 0.5);
  const R = Float32Array.from({ length: 800 }, (_, i) => Math.sin(i / 10) * 0.3);
  const W = parseWav(wav16([L, R], 22050));
  assert.equal(W.sr, 22050);
  assert.equal(W.channels, 2);
  assert.equal(W.data.length, 800);
  for (const i of [5, 100, 333]) assert.ok(Math.abs(W.data[i] - (L[i] + R[i]) / 2) < 1e-3, `sample ${i}`);
  assert.equal(parseWav(new Uint8Array(100).buffer), null);
});

test('WP-LIPAUDIO: the FFT finds a sine\'s bin', () => {
  const N = 256, re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = Math.sin((2 * Math.PI * 20 * i) / N);
  fft(re, im);
  let best = 0;
  for (let i = 1; i < N / 2; i++) if (Math.hypot(re[i], im[i]) > Math.hypot(re[best], im[best])) best = i;
  assert.equal(best, 20);
  assert.ok(Math.abs(Math.hypot(re[20], im[20]) - N / 2) < 1e-6);
});

test('WP-LIPAUDIO: silence is the mouth at rest (X), every key rest', () => {
  const T = lipTrackFromAudio(new Float32Array(SR), SR);
  assert.ok(Math.abs(T.dur - 1) < 0.01);
  assert.deepEqual([...new Set(T.shapes.map((r) => r.s))], ['X']);
  assert.ok(T.keys.length >= 1 && T.keys.every((k) => k.v === 'rest'));
  const { frames } = analyseFrames(new Float32Array(SR), SR);
  assert.ok(frames.length > 90 && frames.every((f) => !f.on && shapeOfFrame(f) === 'X'));
});

test('WP-LIPAUDIO: sine bursts and formant mixes → Rhubarb shapes: oo F, aa D, a short gap A, a hiss B, silence X', () => {
  const data = signal(PARTS);
  const T = lipTrackFromAudio(data, SR, { src: 'synthetic.wav' });
  assert.equal(T.src, 'synthetic.wav');
  assert.equal(shapeAt(T, mid(0)), 'X', 'leading silence');
  assert.equal(shapeAt(T, mid(1)), 'F', 'a low tone (the first band): puckered');
  assert.equal(shapeAt(T, mid(2)), 'A', 'a short silence inside the speech: the lips closed');
  assert.equal(shapeAt(T, mid(3)), 'D', 'a loud open-vowel formant pair: wide open');
  assert.equal(shapeAt(T, mid(4)), 'X', 'a long silence: at rest');
  assert.equal(shapeAt(T, mid(5)), 'B', 'a hiss: teeth together');
  assert.equal(shapeAt(T, mid(6)), 'X', 'trailing silence');
  for (const r of T.shapes) assert.ok(RHUBARB_SHAPES.includes(r.s));
  // (the keys: one per run, in order, visemes mouthAt knows, by the rules' shapes table)
  assert.equal(T.keys.length, T.shapes.length);
  for (let i = 1; i < T.keys.length; i++) assert.ok(T.keys[i].t >= T.keys[i - 1].t);
  for (const k of T.keys) assert.ok(VISEMES[k.v], k.v), assert.equal(k.v, RULES.shapes[k.s]);
  // (the jaw: open on the aa, shut on the gap and in the silences)
  const m = {};
  assert.ok(mouthAt(T, mid(3), m).jaw > 0.4, 'aa open');
  assert.ok(mouthAt(T, mid(0), m).jaw < 0.05, 'silence shut');
  // (louder means a wider jaw: the amp of a soft copy is smaller)
  const soft = lipTrackFromAudio(data.map((x) => x * 0.05), SR);
  const kLoud = T.keys.find((k) => k.s === 'D'), kSoft = soft.keys.find((k) => Math.abs(k.t - kLoud.t) < 0.1 && k.s !== 'X' && k.s !== 'A');
  assert.ok(kSoft && kSoft.amp < kLoud.amp, 'softer, less open');
});

test('WP-LIPAUDIO: with its words the keys follow the spelling, timed in the voiced spans; rests in the silences', () => {
  const data = signal(PARTS);
  const T = lipTrackFromAudio(data, SR, { text: 'Who, are you?' });
  assert.equal(T.text, 'Who, are you?');
  const voiced = T.shapes.filter((r) => r.s !== 'X');
  const inVoice = (t) => voiced.some((r) => t >= r.t0 - 1e-3 && t <= r.t1 + 1e-3);
  const spoken = T.keys.filter((k) => !k.s);
  assert.ok(spoken.length >= 4, 'the text\'s visemes');
  assert.ok(spoken.some((k) => k.v === 'OO'), 'who / you: oo');
  for (const k of spoken) assert.ok(inVoice(k.t), `${k.v} at ${k.t} in the voiced time`);
  assert.ok(T.keys.some((k) => k.v === 'rest' && Math.abs(k.t - mid(4)) < 0.05), 'a rest in the long silence');
});

test('WP-LIPAUDIO: the track is saved with the object (cleaned), the head plays it', () => {
  assert.equal(normalizeSpeechTrack(null), null);
  assert.equal(normalizeSpeechTrack({ dur: 1, keys: [{ t: 0.5, v: 'nope' }] }), null, 'no known viseme');
  const S = normalizeSpeechTrack({ dur: 1, keys: [{ t: 0.7, v: 'AA', amp: 9 }, { t: 0.2, v: 'OO' }, { t: 5, v: 'EH' }], src: 'a.wav', text: 'hi' });
  assert.deepEqual(S.keys.map((k) => k.v), ['OO', 'AA'], 'sorted, the one past its end dropped');
  assert.equal(S.keys[1].amp, 2, 'amp clamped');
  assert.equal(S.src, 'a.wav');
  const h = normalizeObjectHead({ v: 1, audioTrack: { ...S, junk: 1 } });
  assert.ok(h?.audioTrack && !('junk' in h.audioTrack), 'kept with the head, cleaned');
  assert.equal(resolveObjectHead({ headFace: h }, [], null).audioTrack.keys.length, 2);
  // (a full analysis round-trips through the cleaner without losing keys)
  const T = lipTrackFromAudio(signal(PARTS), SR);
  assert.equal(normalizeSpeechTrack(T).keys.length, T.keys.length);
});

test('WP-LIPAUDIO: the recording\'s track drives jawOpen on a mesh with morph targets', () => {
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
  mesh.morphTargetDictionary = { jawOpen: 0, mouthFunnel: 1 };
  mesh.morphTargetInfluences = [0, 0];
  root.add(mesh);
  const track = { dur: 1, keys: [{ t: 0.2, v: 'OO', amp: 1 }, { t: 0.5, v: 'AA', amp: 1 }] };
  const h = attachHeadPlayback(root, { speech: 'mm' }, { loop: false, track, t0: performance.now() - 500 });
  assert.ok(h?.playing);
  mesh.onBeforeRender();
  assert.ok(mesh.morphTargetInfluences[0] > 0.4, 'aa: the jaw open');
  h.stop();
  // (a saved audioTrack plays before the stored speech line)
  const h2 = attachHeadPlayback(root, { speech: 'mm', audioTrack: track }, { loop: false, t0: performance.now() - 200 });
  mesh.onBeforeRender();
  assert.ok(mesh.morphTargetInfluences[1] > 0.5, 'oo: the lips funnelled');
  h2.stop();
});

/** A sphere bust: its top half the head, its bottom half (optionally) a jaw piece. */
function bust(withJaw) {
  const mesh = primitive('sphere', { size: 0.4 });
  const P = mesh.pos, I = mesh.idx;
  let mn = Infinity, mx = -Infinity;
  for (let i = 1; i < P.length; i += 3) (mn = Math.min(mn, P[i])), (mx = Math.max(mx, P[i]));
  const midY = (mn + mx) / 2, top = [], bottom = [];
  for (let t = 0; t < I.length / 3; t++) {
    let y = 0;
    for (let q = 0; q < 3; q++) y += P[I[t * 3 + q] * 3 + 1] / 3;
    (y > midY ? top : bottom).push(t);
  }
  const entry = { name: 'Bust', pieces: withJaw
    ? [{ name: 'Head', regions: [], faces: top, tags: ['head'] }, { name: 'Jaw', regions: [], faces: bottom, tags: ['head'] }]
    : [{ name: 'Head', regions: [0], faces: [...top, ...bottom], tags: ['head'] }] };
  return { mesh, entry, pieces: piecesOf(entry, mesh), midY, mn };
}

test('WP-LIPAUDIO: a head with no morph targets opens its jaw by its vertices (a jaw piece whole; else under the mouth), and shuts again on stop', () => {
  const A = bust(true);
  const J = jawVertices(A.entry, A.pieces, A.mesh);
  assert.ok(J?.verts.length > 0 && [...J.w].every((w) => w === 1), 'the jaw piece turns whole');
  assert.ok(Math.abs(J.maxRad - (RULES.jaw.maxDeg * Math.PI) / 180) < 1e-9);
  const B = bust(false);
  const K = jawVertices(B.entry, B.pieces, B.mesh);
  const mouthY = B.mn + (Math.max(...[...B.mesh.pos].filter((_, i) => i % 3 === 1)) - B.mn) * RULES.jaw.mouth;
  assert.ok(K?.verts.length > 0, 'some head vertices under the mouth');
  for (const v of K.verts) assert.ok(B.mesh.pos[v * 3 + 1] < mouthY + 1e-9, 'none above the mouth');
  // (played: drawn one vertex each, the jaw's vertices move with an aa and come back on stop)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(A.mesh.pos), 3));
  g.setIndex([...A.mesh.idx]);
  const view = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  const before = Float32Array.from(g.getAttribute('position').array);
  const track = { dur: 1, keys: [{ t: 0.5, v: 'AA', amp: 1 }] };
  const h = attachHeadPlayback(view, {}, { loop: false, track, jaw: J, t0: performance.now() - 500 });
  view.onBeforeRender();
  const after = g.getAttribute('position').array;
  const v0 = J.verts[0];
  const moved = [...J.verts].some((v) => Math.abs(after[v * 3 + 1] - before[v * 3 + 1]) > 1e-4 || Math.abs(after[v * 3 + 2] - before[v * 3 + 2]) > 1e-4);
  assert.ok(moved, 'the jaw turned');
  const still = new Set(J.verts);
  for (let v = 0; v < before.length / 3; v++) if (!still.has(v)) assert.equal(after[v * 3 + 1], before[v * 3 + 1]);
  h.stop();
  assert.ok(Math.abs(g.getAttribute('position').array[v0 * 3 + 1] - before[v0 * 3 + 1]) < 1e-6, 'shut again');
});

test('WP-LIPAUDIO: a figure\'s face takes a recording\'s track (FaceAnim.speak(track)), once', () => {
  const F = new FaceAnim({ seed: 3 });
  const T = lipTrackFromAudio(signal(PARTS), SR);
  F.speak(T);
  assert.equal(F.track.keys, T.keys, 'played as it is');
  assert.equal(F.track.dur, T.dur);
  F.speechT = 1;
  F.speak(T);
  assert.equal(F.speechT, 1, 'the same track is said once');
  // (a key's amp scales its jaw)
  const m1 = mouthAt({ dur: 1, keys: [{ t: 0.5, v: 'AA', amp: 1 }] }, 0.5, {}), m2 = mouthAt({ dur: 1, keys: [{ t: 0.5, v: 'AA', amp: 0.5 }] }, 0.5, {});
  assert.ok(Math.abs(m2.jaw - m1.jaw / 2) < 1e-9);
});
