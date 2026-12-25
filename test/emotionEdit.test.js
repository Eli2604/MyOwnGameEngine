// FEAT-375 (WP-EMOTE): the emotions edited: a new emotion by name (a pose of the face's channels) and a built-in one tweaked,
// in faceLife.json's one table so the face, the face test, faces.html, crowds and the assistant take it by name; kept in the
// browser and exported as src/files/rules/faceEmotions.json; the face's control points (handles) dragged as an overlay:
// the emotion's channels (pose) or the face's sliders (the parts' places at rest).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const FE = await import('../src/sim/faceEmotions.js');
const { LIFE, EXPRESSIONS, FACE_LIFE, FaceAnim, expressionOf } = await import('../src/operator/faceAnim.js');
const { faceShapeWeights } = await import('../src/operator/faceShapes.js');
const { FACE_TEST_EXPRESSIONS, voiceOf } = await import('../src/rig/faceTest.js');
const { emotionEditor } = await import('../src/rig/emotionEditor.js');
const { faceOverlay, toScreen } = await import('../src/ui/faceOverlay.js');
const { FACE_FIELDS } = await import('../src/sim/faceSculpt.js');
const { emotionMethods, EMOTION_TOOLS } = await import('../src/editor/assistantEmotions.js');
const { TOOLS, TOOL_GROUPS, pickToolGroups } = await import('../src/editor/assistantTools.js');
const FILE = JSON.parse(readFileSync(new URL('../src/files/rules/faceEmotions.json', import.meta.url), 'utf8'));
const SHIPPED = JSON.parse(readFileSync(new URL('../src/files/rules/faceLife.json', import.meta.url), 'utf8'));
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

/** A storage as the browser's. */
const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('the file: every handle names real channels and real face sliders, the ranges are every channel\'s, no emotion shipped yet', () => {
  assert.deepEqual(Object.keys(FILE.ranges).sort(), [...FE.EMOTION_KEYS].sort());
  for (const [k, H] of Object.entries(FILE.handles)) {
    assert.equal(H.at.length, 3, k);
    for (const [ax, m] of Object.entries(H.pose ?? {})) assert.ok(['x', 'y'].includes(ax) && FE.EMOTION_KEYS.includes(m[0]) && Number.isFinite(m[1]) && m[1] !== 0, `${k} pose ${ax}`);
    for (const [ax, m] of Object.entries(H.rest ?? {})) assert.ok(['x', 'y'].includes(ax) && FACE_FIELDS[m[0]] && Number.isFinite(m[1]) && m[1] !== 0, `${k} rest ${ax}`);
  }
  for (const k of ['browIn', 'browOut', 'lid', 'cheek', 'corner', 'jaw']) assert.ok(FILE.handles[k], k);
  assert.equal(typeof FILE.kept, 'string');
  // (mirrored: one each side, the right's x the left's mirrored)
  const L = FE.FACE_HANDLES.find((H) => H.id === 'corner_L'), R = FE.FACE_HANDLES.find((H) => H.id === 'corner_R');
  assert.ok(L.at[0] > 0 && near(R.at[0], -L.at[0]) && L.side === 1 && R.side === -1);
  assert.equal(FE.FACE_HANDLES.find((H) => H.id === 'jaw').side, 0);
});

test('a new emotion by name: in the one table, the face eases to it, the face test and faces.html list it, crowds take it by name', () => {
  assert.equal(FE.emotionName('9lives'), null);
  assert.equal(FE.emotionName('smirk'), 'smirk');
  const e = FE.defineEmotion('smirk', { pose: { corner: 0.6, squint: 0.3, browOut: 2 }, life: { flush: 0.1 }, shapes: { mouthDimple: 0.4 } }, { keep: false });
  assert.equal(e.pose.browOut, 1, 'kept in its range');
  assert.equal(LIFE.emotions.smirk, e);
  assert.equal(EXPRESSIONS.smirk.corner, 0.6);
  assert.equal(EXPRESSIONS.smirk.jaw, 0, 'every channel');
  assert.ok(near(FACE_LIFE.smirk.flush, 0.1));
  assert.ok(FACE_TEST_EXPRESSIONS.includes('smirk'));
  assert.deepEqual(FACE_TEST_EXPRESSIONS, Object.keys(LIFE.emotions));
  assert.equal(expressionOf({ expression: 'smirk' }), 'smirk', 'a person\'s or a crowd\'s expression by name');
  assert.equal(voiceOf('smirk'), 'neutral', 'no voice of its own: the neutral one');
  const F = new FaceAnim(1);
  F.setState('smirk');
  for (let i = 0; i < 120; i++) F.update(1 / 60);
  assert.ok(F.B[2] > 0.5, `the corners up (${F.B[2]})`);
  // (its shapes on the ICT head by its share of the face)
  const w = faceShapeWeights({ ew: { smirk: 1 } }, ['mouthDimple_L', 'mouthDimple_R']);
  assert.ok(near(w[0], 0.4) && near(w[1], 0.4));
  // (changed live: the face follows; taken away: gone everywhere, a face showing it falls back to calm)
  FE.defineEmotion('smirk', { ...e, pose: { corner: -0.4 } }, { keep: false });
  for (let i = 0; i < 120; i++) F.update(1 / 60);
  assert.ok(F.B[2] < -0.3, 'edited live');
  assert.equal(FE.removeEmotion('smirk', { keep: false }), true);
  assert.equal(EXPRESSIONS.smirk, undefined);
  assert.equal(LIFE.emotions.smirk, undefined);
  assert.ok(!FACE_TEST_EXPRESSIONS.includes('smirk'));
  F.update(1 / 60);
  assert.equal(FE.removeEmotion('smirk'), false);
});

test('a built-in tweaked keeps its life and shapes; put back as faceLife.json has it', () => {
  FE.defineEmotion('fear', { pose: { browIn: 0.5, lid: -0.4 } }, { keep: false });
  assert.equal(EXPRESSIONS.fear.browIn, 0.5);
  assert.equal(EXPRESSIONS.fear.jaw, 0, 'its pose whole, as given');
  assert.deepEqual(LIFE.emotions.fear.shapes, SHIPPED.emotions.fear.shapes, 'its shapes kept');
  assert.ok(near(FACE_LIFE.fear.flare, SHIPPED.emotions.fear.life.flare), 'its life kept');
  assert.ok(FE.isEdited('fear') && FE.isBuiltIn('fear'));
  FE.removeEmotion('fear', { keep: false });
  assert.deepEqual(LIFE.emotions.fear, SHIPPED.emotions.fear);
  assert.equal(EXPRESSIONS.fear.browIn, SHIPPED.emotions.fear.pose.browIn);
});

test('kept in this browser and read back; the exported file has them, the rest of the file as it is', () => {
  const S = memStore();
  FE.defineEmotion('awe', { pose: { jaw: 0.3, browIn: 0.8, browOut: 0.8, lid: -0.5 }, voice: 'surprised' }, { storage: S });
  assert.ok(S.m.get(FILE.kept).includes('"awe"'));
  const file = FE.emotionFile();
  assert.deepEqual(file.handles, FILE.handles);
  assert.equal(file.emotions.awe.pose.jaw, 0.3);
  assert.equal(JSON.parse(FE.emotionFileText()).emotions.awe.voice, 'surprised');
  assert.equal(voiceOf('awe'), 'surprised', 'the face test speaks it in its voice');
  // (gone, then read back from the browser)
  FE.removeEmotion('awe', { keep: false });
  assert.equal(EXPRESSIONS.awe, undefined);
  assert.equal(FE.loadKeptEmotions(S), 1);
  assert.equal(EXPRESSIONS.awe.browIn, 0.8);
  FE.removeEmotion('awe', { storage: S });
  assert.ok(!S.m.get(FILE.kept).includes('"awe"'));
});

test('the handles: a screen drag into the head\'s frame, a drag moves the channels (out on either side), the sliders at rest, where each is drawn', () => {
  // (+1 cm head x 20 px right, +1 cm head y 20 px up the screen)
  assert.deepEqual(FE.screenToHead([20, 0], [0, -20], [10, -40]).map((v) => +v.toFixed(6)), [0.005, 0.02]);
  assert.equal(FE.screenToHead([20, 0], [40, 0], [1, 1]), null, 'edge on');
  const H = (id) => FE.FACE_HANDLES.find((h) => h.id === id);
  // (the inner brow up 5 mm: browIn up by the file's units)
  const g = FILE.handles.browIn.pose.y[1];
  assert.ok(near(FE.dragPose({}, H('browIn_L'), [0, 0.005]).browIn, Math.min(1, 0.005 * g)));
  // (each mouth corner out from the middle: wide on both; up: corner)
  const wl = FE.dragPose({}, H('corner_L'), [0.002, 0]).wide, wr = FE.dragPose({}, H('corner_R'), [-0.002, 0]).wide;
  assert.ok(wl > 0 && near(wl, wr), 'out is out on both sides');
  assert.ok(FE.dragPose({}, H('corner_R'), [0, 0.003]).corner > 0);
  // (the lid down closes it; the jaw down opens it; clamped)
  assert.ok(FE.dragPose({}, H('lid_L'), [0, -0.003]).lid > 0);
  assert.equal(FE.dragPose({}, H('jaw'), [0, -1]).jaw, 1);
  // (at rest: the face's sliders, in their ranges)
  const f = FE.dragFace({ jaw: 0.2 }, H('corner_L'), [0.002, 0.002], FACE_FIELDS);
  assert.ok(f.corners > 0 && f.mouthWidth > 0 && f.jaw === 0.2);
  assert.equal(FE.dragFace({}, H('browIn_R'), [0, 1], FACE_FIELDS).browHeight, FACE_FIELDS.browHeight.max);
  // (drawn where it has moved to: the pose's and the sliders')
  const at = FE.handleAt(H('browIn_L'), { browIn: 0.5 }, {});
  assert.ok(near(at[1], H('browIn_L').at[1] + 0.5 / g));
  const atR = FE.handleAt(H('corner_R'), {}, { mouthWidth: 0.4 });
  assert.ok(atR[0] < H('corner_R').at[0], 'the right corner further right');
});

/** A face for the editor: his head bone, headPoint as the figure's (head-local to the world). */
function fakeFig() {
  const group = new THREE.Group(), head = new THREE.Object3D();
  head.position.set(0, 1.6, 0);
  group.add(head);
  group.updateMatrixWorld(true);
  const looks = { face: {} };
  return { group, bones: { head }, looks, face: { expr: 'calm' }, headPoint: (x, y, z, out = new THREE.Vector3()) => head.localToWorld(out.set(x, y, z)) };
}

test('the editor: a new emotion made from the one shown and shown; a handle dragged on the screen moves it; move points moves his face; revert, export', async () => {
  const fig = fakeFig(), shown = [], faces = [];
  const camera = new THREE.PerspectiveCamera(24, 760 / 1048, 0.05, 50);
  camera.position.set(0, 1.6, 0.6);
  camera.lookAt(0, 1.6, 0);
  camera.updateMatrixWorld(true);
  const canvas = doc.createElement('canvas');
  let saved = null;
  const E = emotionEditor({
    figs: () => [fig], camera, canvas, fields: FACE_FIELDS, express: (n) => (shown.push(n), (fig.face.expr = n)), current: () => fig.face.expr,
    face: () => fig.looks.face, setFace: (F) => (faces.push(F), (fig.looks.face = F)), save: async (t, n) => ((saved = [t, n]), 'link'),
  });
  const box = E.panel();
  for (const id of ['emoPick', 'emoName', 'emoNew', 'emoHandles', 'emoModePose', 'emoModeRest', 'emoRevert', 'emoExport', 'emoCh-browIn']) assert.ok(box.querySelector(`[data-id="${id}"]`), id);
  assert.equal(E.create('fear'), null, 'a taken name');
  assert.equal(E.create('wonder'), 'wonder');
  assert.equal(shown.at(-1), 'wonder');
  assert.ok(EXPRESSIONS.wonder && FACE_TEST_EXPRESSIONS.includes('wonder'));
  // (the handles drawn on his face; the inner brow dragged 30 px up the screen: browIn up)
  E.show(true);
  const dot = E.overlay.el.querySelector('[data-id="handle-browIn_L"]');
  assert.ok(dot, 'drawn');
  assert.ok(Number(dot.getAttribute('cx')) > 0 && Number(dot.getAttribute('cy')) > 0);
  E.dragScreen('browIn_L', [0, -30]);
  assert.ok(EXPRESSIONS.wonder.browIn > 0.1, `browIn ${EXPRESSIONS.wonder.browIn}`);
  // (through the overlay's own pointer events)
  const b0 = EXPRESSIONS.wonder.corner;
  const c = E.overlay.el.querySelector('[data-id="handle-corner_L"]');
  c.dispatch('pointerdown', { clientX: 100, clientY: 100, pointerId: 1 });
  c.dispatch('pointermove', { clientX: 100, clientY: 80, pointerId: 1 });
  c.dispatch('pointerup', { pointerId: 1 });
  assert.ok(EXPRESSIONS.wonder.corner > b0, 'the corner up');
  // (a channel's slider)
  E.setChannel('jaw', 0.4);
  assert.equal(EXPRESSIONS.wonder.jaw, 0.4);
  // (move points: his face's sliders, not the emotion)
  E.mode('rest');
  const before = { ...EXPRESSIONS.wonder };
  E.dragHandle('corner_L', [0, 0.004]);
  assert.ok(faces.at(-1).corners > 0);
  assert.deepEqual(EXPRESSIONS.wonder, before);
  assert.ok(!E.overlay.el.querySelector('[data-id="handle-lipUp"]') || FILE.handles.lipUp.rest, 'only handles with something to move');
  // (export: the file with it)
  await E.exportFile();
  assert.equal(saved[1], 'faceEmotions.json');
  assert.ok(JSON.parse(saved[0]).emotions.wonder);
  // (revert: a new one taken away, back to calm)
  E.mode('pose');
  assert.equal(E.revert(), true);
  assert.equal(EXPRESSIONS.wonder, undefined);
  assert.equal(shown.at(-1), 'calm');
  E.close();
});

test('the overlay: points projected over the canvas, lines through points, hidden behind the camera', () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
  camera.position.set(0, 0, 2);
  camera.updateMatrixWorld(true);
  const s = toScreen(new THREE.Vector3(0, 0, 0), camera, { width: 200, height: 100 });
  assert.deepEqual(s, [100, 50]);
  assert.equal(toScreen(new THREE.Vector3(0, 0, 5), camera, { width: 200, height: 100 }), null);
  const canvas = doc.createElement('canvas');
  const O = faceOverlay({ canvas, camera, run: false, points: () => [{ id: 'a', at: new THREE.Vector3(0, 0, 0) }, { id: 'b', at: new THREE.Vector3(0, 0, 5) }], lines: () => [{ id: 'g', pts: [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, 0.1, 0)] }] });
  O.show(true);
  assert.equal(O.el.querySelector('[data-id="handle-a"]').getAttribute('cx'), '380.0');
  assert.equal(O.el.querySelector('[data-id="handle-b"]').style.display, 'none');
  assert.ok(O.el.querySelector('polyline').getAttribute('points').split(' ').length === 2);
  O.dispose();
});

test('the assistant: the emotions listed, a new one made from another with its channels, a built-in tweaked and put back', () => {
  assert.ok(EMOTION_TOOLS.every((t) => TOOLS.some((T) => T.name === t.name)));
  assert.deepEqual(TOOL_GROUPS.emotions.tools, ['listEmotions', 'defineEmotion']);
  assert.ok(pickToolGroups('make a new emotion called smirk').includes('emotions'));
  const L = emotionMethods.listEmotions();
  assert.ok(L.emotions.some((e) => e.name === 'joy' && e.builtIn));
  assert.deepEqual(L.channels, FILE.ranges);
  const r = emotionMethods.defineEmotion({ name: 'glee', from: 'joy', pose: { jaw: 0.4 } });
  assert.equal(r.pose.jaw, 0.4);
  assert.equal(r.pose.corner, SHIPPED.emotions.joy.pose.corner, 'from joy');
  assert.deepEqual(r.shapes, SHIPPED.emotions.joy.shapes);
  assert.equal(expressionOf({ expression: 'glee' }), 'glee');
  assert.throws(() => emotionMethods.defineEmotion({ name: 'glee', pose: { nose: 1 } }), /channels/);
  emotionMethods.defineEmotion({ name: 'joy', pose: { corner: 0.5 } });
  assert.equal(EXPRESSIONS.joy.corner, 0.5);
  assert.equal(emotionMethods.defineEmotion({ name: 'joy', remove: true }).now.pose.corner, SHIPPED.emotions.joy.pose.corner);
  assert.equal(emotionMethods.defineEmotion({ name: 'glee', remove: true }).removed, true);
  assert.equal(emotionMethods.listEmotions().emotions.some((e) => e.name === 'glee'), false);
});

test('faces.html and the Rig\'s face test carry the editor', () => {
  const html = readFileSync(new URL('../faces.html', import.meta.url), 'utf8');
  assert.match(html, /emotionEditor\(/);
  assert.match(html, /dataset\.id = 'faceEmotions'/);
  const ft = readFileSync(new URL('../src/rig/faceTest.js', import.meta.url), 'utf8');
  assert.match(ft, /emotionEditor\(/);
  assert.match(readFileSync(new URL('../src/rig/sculptPanel.js', import.meta.url), 'utf8'), /faceTest\(\{[^}]*canvas/);
});

test('the overlay frame after frame (WP-FIX9, ENG-139): nothing moved, nothing written to the page; update() inside update() not recursed', () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
  camera.position.set(0, 0, 2);
  camera.updateMatrixWorld(true);
  const canvas = doc.createElement('canvas');
  const at = new THREE.Vector3(0, 0, 0);
  let calls = 0, O = null;
  O = faceOverlay({ canvas, camera, run: false, points: () => (calls++, O.update(), [{ id: 'a', at, label: 'A' }, { id: 'b', at: new THREE.Vector3(0.1, 0, 0), label: 'B' }]), lines: () => [{ id: 'g', pts: [at, new THREE.Vector3(0.1, 0.1, 0)] }] });
  O.show(true);
  assert.equal(calls, 1, 'points() asked once: its update() ignored');
  const w0 = O.writes;
  assert.ok(w0 > 0);
  for (let i = 0; i < 10; i++) O.update();
  assert.equal(O.writes, w0, 'a still face: no DOM written');
  at.x = 0.05;
  O.update();
  assert.ok(O.writes > w0 && O.writes <= w0 + 3, 'a moved point: its place (and the line) only');
  assert.equal(calls, 12);
  O.dispose();
});

test('faces.html\'s &emote=1 (WP-FIX9, ENG-139): the editor shown on a face, frames run: the handles\' overlay drawn once a frame, no emotion or list touched', () => {
  const fig = fakeFig();
  const camera = new THREE.PerspectiveCamera(24, 1.5, 0.05, 50);
  camera.position.set(0, 1.6, 0.45);
  camera.lookAt(0, 1.6, 0);
  camera.updateMatrixWorld(true);
  const canvas = doc.createElement('canvas');
  const raf = [];
  const was = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  globalThis.requestAnimationFrame = (f) => raf.push(f);
  globalThis.cancelAnimationFrame = () => {};
  let changed = 0, express = 0, notes = 0;
  const off = FE.onEmotionChange(() => notes++);
  try {
    const E = emotionEditor({ figs: () => [fig], camera, canvas, fields: FACE_FIELDS, express: () => express++, current: () => fig.face.expr, face: () => fig.looks.face, setFace: () => {}, changed: () => changed++ });
    doc.body.append(E.panel());
    E.show(true);
    for (let i = 0; i < 20; i++) {
      const q = raf.splice(0);
      assert.equal(q.length, 1, 'one frame asked for at a time');
      q.forEach((f) => f());
    }
    const w = E.overlay.writes;
    raf.splice(0).forEach((f) => f());
    assert.equal(E.overlay.writes, w, 'a still face: nothing written');
    assert.deepEqual([changed, express, notes], [0, 0, 0], 'showing it changes nothing');
    E.show(false);
    assert.equal(raf.length, 1);
    raf.splice(0).forEach((f) => f());
    assert.equal(raf.length, 0, 'hidden: its frames stop');
    E.close();
  } finally {
    off();
    [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = was;
  }
});
