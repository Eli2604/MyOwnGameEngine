// WP-EMOTE2 (FEAT-375): sided expressions and emotions edited. A pose's channels may have a side of their own (browInL,
// cornerR, …: added on his left or his right only, on the ICT head's paired shapes), so a smirk and one raised brow are
// emotions; the editor's ⇔ Mirror (on: as before, both sides; off: a handle moves its own side); an emotion's life
// (flare, flush, tears, red, blush, its ease) and its own shapes edited and saved as that emotion, ↺ Revert to the
// built-in. Every built-in emotion's weights exactly as before (test/fixtures/emotionWeightsGolden.json, made before).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const FE = await import('../src/sim/faceEmotions.js');
const { LIFE, EXPRESSIONS, FACE_LIFE, FaceAnim } = await import('../src/operator/faceAnim.js');
const { faceShapeWeights, sidedOf } = await import('../src/operator/faceShapes.js');
const { emotionEditor } = await import('../src/rig/emotionEditor.js');
const { FACE_FIELDS } = await import('../src/sim/faceSculpt.js');
const { emotionMethods } = await import('../src/editor/assistantEmotions.js');
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const GOLD = read('./fixtures/emotionWeightsGolden.json');
const FILE = read('../src/files/rules/faceEmotions.json');
const SHIPPED = read('../src/files/rules/faceLife.json');
const HEAD = read('../public/library/objects/anatomy/heads/ict-face/head.json');
const NAMES = HEAD.exprs.map((e) => e.name);
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const W = (w, n) => w[NAMES.indexOf(n)];

test('every built-in emotion exactly as before: the face\'s arrays and the 55 ICT weights (the golden made before the sides)', () => {
  assert.deepEqual(GOLD.names, NAMES);
  // every built-in one the golden knows still shipped (new built-in ones may be added: the user's swallow, 2026-12-29)
  for (const e of Object.keys(GOLD.emotions)) assert.ok(e in SHIPPED.emotions, `${e} still built in`);
  for (const e of Object.keys(GOLD.emotions)) {
    let i = 0;
    for (const amt of [1, 0.6]) {
      const F = new FaceAnim({ seed: 3 });
      F.setState(e, amt);
      for (const n of [20, 70]) {
        for (let k = 0; k < n; k++) F.update(1 / 60);
        const g = GOLD.emotions[e][i++];
        assert.deepEqual(F.A.map(r6), g.A, `${e} ${amt} A`);
        assert.deepEqual(F.B.map(r6), g.B, `${e} ${amt} B`);
        assert.deepEqual(F.G.map(r6), g.G, `${e} ${amt} G`);
        assert.deepEqual(F.T.map(r6), g.T, `${e} ${amt} T`);
        assert.deepEqual(Array.from(faceShapeWeights(F, NAMES), r6), g.w, `${e} ${amt} weights`);
      }
    }
    assert.equal(FE.isSided(LIFE.emotions[e].pose), false, `${e} has no side of its own`);
  }
});

test('the file: the sided channels are pose channels whose ICT shapes come in pairs; the ease as the face had it; the shapes to add are the head\'s', () => {
  for (const k of FE.SIDE_KEYS) {
    assert.ok(FE.EMOTION_KEYS.includes(k), k);
    const rows = SHIPPED.pose.filter((r) => r.terms && k in r.terms);
    assert.ok(rows.length && rows.some((r) => r.sides), `${k} reaches a paired shape`);
    for (const r of rows.filter((q) => q.sides)) assert.ok(NAMES.includes(r.shape + '_L') && NAMES.includes(r.shape + '_R'), r.shape);
  }
  assert.deepEqual(FE.SIDED_KEYS.slice(0, 2), ['browInL', 'browInR']);
  assert.equal(FE.sideKey('corner', 1), 'cornerL');
  assert.equal(FE.sideKey('corner', -1), 'cornerR');
  assert.equal(FE.sideKey('jaw', 1), null, 'the jaw has no side');
  assert.equal(FE.sideKey('corner', 0), null);
  // (the ease: 11/s for pain, fear, shout and surprise, 5/s else, as faceAnim.js had it in code)
  for (const e of Object.keys(SHIPPED.emotions)) assert.equal(FE.easeOf(e), ['pain', 'fear', 'shout', 'surprise'].includes(e) ? 11 : 5, e);
  for (const n of FE.SHAPE_CHOICES) assert.ok(NAMES.includes(n) || (NAMES.includes(n + '_L') && NAMES.includes(n + '_R')), n);
  assert.deepEqual(FE.LIFE_RANGES.flush, [-1, 1]);
});

test('a smirk and one raised brow shipped: one side moves, the other stays', () => {
  for (const n of ['smirk', 'skeptical']) assert.ok(FE.emotionOf(n) && FILE.emotions[n], n);
  const shown = (e) => {
    const F = new FaceAnim({ seed: 5 });
    F.setState(e);
    for (let k = 0; k < 90; k++) F.update(1 / 60);
    F.blinkV = 0;
    return faceShapeWeights(F, NAMES);
  };
  const s = shown('smirk');
  assert.ok(W(s, 'mouthSmile_L') > 0.5 && W(s, 'mouthSmile_R') < 0.1, `smile L ${W(s, 'mouthSmile_L')} R ${W(s, 'mouthSmile_R')}`);
  assert.ok(W(s, 'eyeSquint_L') > 0.2 && W(s, 'eyeSquint_R') === 0);
  const b = shown('skeptical');
  assert.ok(W(b, 'browOuterUp_L') > 0.8 && W(b, 'browOuterUp_R') === 0, 'his left brow up');
  assert.ok(W(b, 'browDown_R') > 0.3 && W(b, 'browDown_L') === 0, 'his right brow down');
  // (a bare pose, no emotion shown: no sides)
  assert.equal(sidedOf({ A: [0, 0, 0, 0], B: [0, 0, 0, 0] }), null);
  // (a captured face has its own sides)
  assert.equal(sidedOf({ ew: { smirk: 1 }, cap: {} }), null);
});

test('the sides ease with the emotion\'s share, and the lid\'s fades under a blink', () => {
  FE.defineEmotion('wink', { pose: { lidL: 1 } }, { keep: false });
  const D = sidedOf({ ew: { wink: 0.5 } });
  assert.deepEqual(D.lid, [0.5, 0]);
  assert.deepEqual(sidedOf({ ew: { wink: 1 }, blinkV: 1 }).lid, [0, 0]);
  const w = faceShapeWeights({ ew: { wink: 1 }, A: [0, 0, 0, 0] }, NAMES);
  assert.ok(near(W(w, 'eyeBlink_L'), 1) && W(w, 'eyeBlink_R') === 0, 'his left eye shut');
  // (a side beyond its range: kept in it)
  assert.equal(FE.defineEmotion('wink', { pose: { lidL: 9 } }, { keep: false }).pose.lidL, FE.SIDE_RANGE[1]);
  FE.removeEmotion('wink', { keep: false });
});

test('the handles: mirror on moves the channel both sides have, off moves the handle\'s own side; drawn where its side is', () => {
  const H = (id) => FE.FACE_HANDLES.find((h) => h.id === id);
  const g = FILE.handles.corner.pose.y[1];
  const on = FE.dragPose({}, H('corner_L'), [0, 0.003]);
  assert.ok(near(on.corner, r6(0.003 * g)) && on.cornerL === undefined);
  const off = FE.dragPose({}, H('corner_L'), [0, 0.003], { sided: true });
  assert.ok(near(off.cornerL, r6(0.003 * g)) && off.corner === undefined && off.cornerR === undefined);
  const out = FE.dragPose({}, H('corner_R'), [-0.002, 0], { sided: true });
  assert.ok(near(out.wideR, r6(0.002 * FILE.handles.corner.pose.x[1])) && out.wide === undefined, 'out from the middle');
  assert.ok(near(FE.dragPose({}, H('jaw'), [0, -0.005], { sided: true }).jaw, 0.2), 'the jaw has no side');
  const at = FE.handleAt(H('corner_L'), { corner: 0.2, cornerL: 0.3 });
  assert.ok(near(at[1], H('corner_L').at[1] + 0.5 / g));
  assert.ok(near(FE.handleAt(H('corner_R'), { corner: 0.2, cornerL: 0.3 })[1], H('corner_R').at[1] + 0.2 / g), 'the other side only the shared');
});

function fakeFig() {
  const group = new THREE.Group(), head = new THREE.Object3D();
  head.position.set(0, 1.6, 0);
  group.add(head);
  group.updateMatrixWorld(true);
  return { group, looks: { face: {} }, face: { expr: 'joy' }, headPoint: (x, y, z, out = new THREE.Vector3()) => head.localToWorld(out.set(x, y, z)) };
}

test('the editor: ⇔ Mirror off moves one side; the life, the ease and the shapes edited and saved as the emotion; ↺ Revert to the built-in', () => {
  const fig = fakeFig();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  camera.position.set(0, 1.6, 0.6);
  camera.lookAt(0, 1.6, 0);
  camera.updateMatrixWorld(true);
  const E = emotionEditor({ figs: () => [fig], camera, canvas: doc.createElement('canvas'), fields: FACE_FIELDS, express: (n) => (fig.face.expr = n), current: () => fig.face.expr, face: () => ({}), setFace: () => {} });
  const box = E.panel();
  assert.equal(E.state.name, 'joy');
  assert.equal(E.state.mirror, true, 'on for a built-in (no side of its own)');
  for (const id of ['emoOneSide', 'emoLife-flare', 'emoLife-flush', 'emoLife-tears', 'emoLife-red', 'emoLife-blush', 'emoEase', 'emoShape-cheekRaiser', 'emoShapePick', 'emoShapeAdd']) assert.ok(box.querySelector(`[data-id="${id}"]`), id);
  assert.equal(box.querySelector('[data-id="emoCh-cornerL"]'), null, 'the sides\' sliders hidden with the mirror on');
  // (mirror on: as before, the channel both sides have)
  E.dragHandle('browOut_L', [0, 0.002]);
  assert.ok(EXPRESSIONS.joy.browOut > SHIPPED.emotions.joy.pose.browOut);
  assert.equal(FE.isSided(LIFE.emotions.joy.pose), false);
  // (mirror off: the handle's own side only)
  E.mirror(false);
  assert.ok(box.querySelector('[data-id="emoCh-cornerL"]'), 'the sides\' sliders');
  const c0 = LIFE.emotions.joy.pose.corner;
  E.dragHandle('corner_R', [0, -0.004]);
  assert.equal(LIFE.emotions.joy.pose.corner, c0, 'the shared corner kept');
  assert.ok(LIFE.emotions.joy.pose.cornerR < 0, 'his right corner down');
  assert.equal(LIFE.emotions.joy.pose.cornerL, undefined);
  E.setChannel('browInL', 0.7);
  assert.equal(LIFE.emotions.joy.pose.browInL, 0.7);
  // (the life: saved as joy, read by every face)
  E.setLife('tears', 0.6);
  assert.ok(near(FACE_LIFE.joy.tears, 0.6));
  assert.ok(near(FACE_LIFE.joy.flare, SHIPPED.emotions.joy.life.flare), 'the rest of its life kept');
  E.setEase(2);
  assert.equal(FE.easeOf('joy'), 2);
  // (a slower ease: a face part of the way after the same time)
  const F = new FaceAnim({ seed: 2 });
  F.setState('joy');
  for (let k = 0; k < 12; k++) F.update(1 / 60);
  assert.ok(F.cur.corner < 0.5 * LIFE.emotions.joy.pose.corner, `eased slower (${F.cur.corner})`);
  // (its shapes: one changed, one added, one taken away)
  E.setShape('cheekRaiser', 0.9);
  assert.equal(LIFE.emotions.joy.shapes.cheekRaiser, 0.9);
  assert.equal(E.setShape('noSuchShape', 0.5), false);
  E.setShape('mouthDimple_L', 0.5);
  assert.ok(box.querySelector('[data-id="emoShape-mouthDimple_L"]'), 'its slider');
  E.setShape('mouthDimple', 0);
  assert.equal(LIFE.emotions.joy.shapes.mouthDimple, undefined);
  const w = faceShapeWeights({ ew: { joy: 1 } }, NAMES);
  assert.ok(near(W(w, 'mouthDimple_L'), 0.5) && W(w, 'mouthDimple_R') === 0);
  // (kept as that emotion: the exported file has the tweak whole)
  const saved = JSON.parse(FE.emotionFileText()).emotions.joy;
  assert.equal(saved.life.tears, 0.6);
  assert.equal(saved.ease, 2);
  assert.equal(saved.pose.browInL, 0.7);
  assert.equal(saved.shapes.mouthDimple_L, 0.5);
  // (↺ Revert: the built-in back; WP-FACEEDIT: the switch as the user left it, turned back to both sides here)
  assert.equal(E.revert(), true);
  E.oneSide(false);
  assert.deepEqual(LIFE.emotions.joy, SHIPPED.emotions.joy);
  assert.equal(FE.easeOf('joy'), 5);
  assert.ok(near(FACE_LIFE.joy.tears, 0));
  assert.equal(E.state.mirror, true);
  // (WP-FACEEDIT: picking a sided one keeps both sides, its sides' sliders shown)
  E.select('smirk');
  assert.equal(E.state.mirror, true);
  E.select('calm');
  E.close();
});

test('kept in this browser with its sides, life and shapes, and read back', () => {
  const mem = new Map();
  const S = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  FE.defineEmotion('anger', { pose: { ...SHIPPED.emotions.anger.pose, browOutL: 0.6 }, life: { flare: 0.2 }, shapes: { noseSneer_L: 0.5 }, ease: 8 }, { storage: S });
  FE.removeEmotion('anger', { keep: false });
  assert.equal(LIFE.emotions.anger.pose.browOutL, undefined);
  assert.ok(FE.loadKeptEmotions(S) >= 1);
  assert.equal(LIFE.emotions.anger.pose.browOutL, 0.6);
  assert.equal(LIFE.emotions.anger.shapes.noseSneer_L, 0.5);
  assert.equal(FE.easeOf('anger'), 8);
  FE.removeEmotion('anger', { storage: S });
  assert.deepEqual(LIFE.emotions.anger, SHIPPED.emotions.anger);
});

test('the assistant: a side\'s own channel taken; listEmotions names the sides', () => {
  const L = emotionMethods.listEmotions();
  assert.deepEqual(L.sides.channels, FE.SIDE_KEYS);
  // (WP-FACEEDIT: a side's own channel only with its side named)
  const r = emotionMethods.defineEmotion({ name: 'halfSmile', from: 'calm', side: 'left', pose: { cornerL: 0.5 } });
  assert.equal(r.pose.cornerL, 0.5);
  assert.throws(() => emotionMethods.defineEmotion({ name: 'halfSmile', pose: { cornerL: 0.5 } }), /side/);
  assert.throws(() => emotionMethods.defineEmotion({ name: 'halfSmile', pose: { jawL: 1 } }), /channels/);
  emotionMethods.defineEmotion({ name: 'halfSmile', remove: true });
});
