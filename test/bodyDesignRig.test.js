import { test } from 'node:test';
import { ageOf } from '../src/sim/ageYears.js';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { normalizeBody, bodyPreset, bodyStats, BODY_FIELDS } from '../src/sim/body.js';
import { layersPreset, FAT_RANGE } from '../src/sim/bodyLayers.js';
import { designBody, DESIGN_KEYS, buildOf, groupOf, LAYER_VIEW_KEYS } from '../src/sim/bodyDesign.js';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { mountDesignSection } = await import('../src/rig/bodyDesignPanel.js');
const { mountBodySection } = await import('../src/rig/bodyPanel.js');
const { openSculpt } = await import('../src/rig/sculptPanel.js');
const { BONE_HANDLES, dragFactor } = await import('../src/rig/boneHandles.js');
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

const byId = (el, id) => el.querySelector(`[data-id="${id}"]`);
const slide = (el, id, v, done = true) => {
  const i = byId(el, id);
  assert.ok(i, 'the slider ' + id);
  i.value = v;
  i.dispatch('input');
  if (done) i.dispatch('change');
};
const settle = (ms = 350) => new Promise((r) => setTimeout(r, ms));

test('the design block: whole designs, a random body, the build, body fat, age, muscle by group, fat by region, posture; what follows read out; reset', () => {
  let B = null, sets = 0;
  const el = doc.createElement('div');
  let view = 'clothes', clothes = 0;
  const ui = mountDesignSection(el, { get: () => B, set: (b) => ((B = b), sets++), view: () => view, setView: (k) => (view = k), openClothes: () => clothes++, seed: () => 'Tester', open: new Set(['muscle', 'fat', 'posture']) });
  // a whole design
  const sel = byId(el, 'designPreset');
  assert.deepEqual([...sel.children].map((o) => o.value).filter(Boolean), DESIGN_KEYS);
  sel.value = 'strongman';
  sel.dispatch('change');
  assert.deepEqual(B, designBody('strongman'));
  assert.match(byId(el, 'designRead').textContent, /kg \(lean \d+, fat \d+: 22 %\).*strength ×2\.\d+.*floats|sinks/);
  assert.match(byId(el, 'designRead').textContent, /swings \d+ %.*voice: a man’s/);
  // the build, body fat, age
  slide(el, 'designBuild', 0.2);
  assert.ok(Math.abs(buildOf(B) - 0.2) < 0.03);
  slide(el, 'designFat', 0.3);
  assert.equal(B.layers.fat.total, 0.3);
  // (FEAT-355: the age in years, kept 0..1: sim/ageYears.js)
  slide(el, 'designAge', 58);
  assert.equal(B.layers.skin.age, +ageOf(58).toFixed(3));
  // a muscle group, a fat region, posture, his left against his right
  slide(el, 'muscle-arms', 0.9);
  assert.equal(groupOf(B, 'arms').v, 0.9);
  slide(el, 'def-abs', 0.8);
  assert.equal(B.layers.muscle.abs.d, 0.8);
  slide(el, 'fat-buttocks', 1.6);
  assert.equal(B.layers.fat.buttocks, 1.6);
  slide(el, 'fat-thighs', 0.5);
  assert.equal(B.layers.fat.thighs, 0.5);
  slide(el, 'posture-stoop', 0.5);
  slide(el, 'posture-sway', -0.4);
  assert.deepEqual(B.posture, { stoop: 0.5, sway: -0.4 });
  slide(el, 'asym-armW', 0.1);
  assert.equal(B.asym.armW, 0.1);
  assert.equal(B.shoulders, designBody('strongman').shoulders, 'his bones kept through it');
  // the layers shown; the clothes' editor
  for (const k of LAYER_VIEW_KEYS) assert.ok(byId(el, 'layers-' + k), k);
  byId(el, 'layers-muscle').click();
  assert.equal(view, 'muscle');
  assert.ok(byId(el, 'layers-muscle').className.includes('on'));
  byId(el, 'designClothes').click();
  assert.equal(clothes, 1);
  // a random body: plausible, another each press; a man, a woman
  byId(el, 'designRandom').click();
  const r1 = B;
  byId(el, 'designRandom').click();
  assert.notDeepEqual(B, r1);
  byId(el, 'designRandomWoman').click();
  assert.equal(B.preset, 'woman');
  assert.ok(bodyStats(B).stature < 1.9 && B.layers.fat.total >= FAT_RANGE[0]);
  byId(el, 'designRandomMan').click();
  assert.equal(B.preset, 'average');
  // reset: the average man, his brush sculpt kept
  B = normalizeBody({ ...B, sculpt: { layers: [{ name: 'L', k: 1, d: 'AQMAAIA5AQEAAAA=' }] } });
  ui.refresh();
  byId(el, 'designReset').click();
  assert.ok(B.sculpt && !B.layers && !B.posture && bodyStats(B).stature === 1.8);
  assert.ok(sets > 12);
});

test('the Agent tab\'s Body section: the design above the bones; posture and layers kept through a bone\'s slider; a layer view opens the sculpt mode on it', () => {
  let B = normalizeBody({ ...bodyPreset('tallLean'), layers: layersPreset('heavy'), posture: { stoop: 0.4 }, asym: { arm: 0.03 } });
  const views = [], tabs = [];
  const sculpt = { setLayerView: (k) => views.push(k), setTab: (t) => tabs.push(t), state: {} };
  let opened = 0;
  const el = doc.createElement('div');
  mountBodySection(el, { get: () => B, set: (b) => (B = b), sculpt: () => (opened++, sculpt) });
  assert.ok(byId(el, 'bodyDesign'), 'the design block');
  const thigh = el.querySelectorAll('input').find((i) => i.dataset?.body === 'thigh');
  thigh.value = 1.1;
  thigh.dispatch('input');
  assert.equal(B.thigh, 1.1);
  assert.deepEqual(B.posture, { stoop: 0.4 });
  assert.deepEqual(B.asym, { arm: 0.03 });
  assert.ok(B.layers);
  // the design's slider: his bones kept
  slide(el, 'designFat', 0.12);
  assert.equal(B.layers.fat.total, 0.12);
  assert.equal(B.thigh, 1.1);
  // a whole design: its bones in the bone sliders
  const sel = byId(el, 'designPreset');
  sel.value = 'shortWoman';
  sel.dispatch('change');
  assert.deepEqual(B, designBody('shortWoman'));
  assert.equal(+el.querySelectorAll('input').find((i) => i.dataset?.body === 'thigh').value, designBody('shortWoman').thigh);
  // the layers shown and the clothes: the sculpt mode's
  byId(el, 'layers-skeleton').click();
  byId(el, 'designClothes').click();
  assert.deepEqual(views, ['skeleton']);
  assert.deepEqual(tabs, ['cloth']);
  assert.equal(opened, 2);
  // (the sculpt mode's own copy of the bones: no design inside it again)
  const el2 = doc.createElement('div');
  mountBodySection(el2, { get: () => B, set: () => {}, design: false });
  assert.equal(byId(el2, 'bodyDesign'), null);
});

test('the sculpt mode: the layers shown (skeleton, muscle, skin, clothes), a design set whole, bones dragged by their handles; his own body kept through the views', async (t) => {
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  for (let i = 0; i < 4; i++) fig.update(1 / 30);
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  camera.updateMatrixWorld(true);
  const controls = { target: new THREE.Vector3(0, 1, 0), enabled: true, update() {} };
  const start = designBody('heavyMan');
  const man = { name: 'Designed', fig, body: start };
  fig.setBody(start);
  const anat = [];
  const ui = openSculpt({ renderer: { domElement: doc.createElement('canvas') }, camera, controls, scene, man, setBody: (b) => ((man.body = b), fig.setBody(b)), setLooks: (L) => fig.setLooks(L), anatomy: (m) => (anat.push(m), fig.showAnatomy(m)), anatomyMode: () => anat[anat.length - 1] ?? 'off' });
  // (closed even when a check fails: its handles' and loops' frames would keep the file running till the suite's limit)
  t.after(() => ui.close());
  await ui.ready;
  const body = doc.body.querySelector('.ov-body');
  assert.ok(byId(body, 'bodyDesign') && byId(body, 'dragBones'), 'the design block and the bones\' handles in the Body tab');
  const drawn = (o) => o.layers.mask !== 0;
  const person = () => fig.lod.filter(([, k]) => k === 'person').map(([m]) => m).filter((m) => m.visible);
  const U = fig.mat.userData.uSkL.value;
  assert.equal(ui.state.layerView, 'skin');
  assert.equal(U[3], 1);
  // held in a close-up while he is designed (the ladder's close rung), and moved so the swing shows
  assert.equal(fig.faceCloseUp, true);
  byId(body, 'move-run').click();
  assert.equal(fig.shown, 'run');
  assert.equal(ui.state.hold, false);
  for (let i = 0; i < 30; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  assert.equal(fig.rung, 0, 'the close rung');
  assert.ok(fig.jig?.live && fig.mat.userData.uJig.value[3] === 1, 'his fat and muscle swinging in the preview');
  ui.setMove(null);
  // (held at a phase of his run of our choosing: play starts a looping clip at a random one (operator/rig.js), and
  // held where his left shin points at the camera the ankle's drag below could not lengthen it; at 0.8 it is across the view)
  fig.setPhase(0.8).update(1 / 60);
  assert.equal(ui.state.hold, true);
  // the skeleton alone
  ui.setLayerView('skeleton');
  assert.equal(anat[anat.length - 1], 'xray');
  assert.ok(fig.anatomyParts.length > 0 && fig.anatomyParts.every(drawn), 'his bones drawn');
  assert.ok(person().every((m) => !drawn(m)), 'his body\'s meshes hidden');
  assert.equal(drawn(fig.parts.helmet), false);
  // + muscle: his own muscle under the least fat, drawn as muscle; nothing of it kept
  ui.setLayerView('muscle');
  assert.equal(anat[anat.length - 1], 'off');
  assert.ok(person().every(drawn), 'his body back');
  assert.equal(U[3], 2, 'drawn as muscle');
  assert.ok(ui.api.bare);
  await settle();
  assert.equal(man.body.layers.fat.total, start.layers.fat.total, 'his own fat still his');
  // + fat and skin
  ui.setLayerView('skin');
  assert.equal(U[3], 1);
  assert.equal(drawn(fig.parts.helmet), false);
  // + clothes: dressed, his kit on
  ui.setLayerView('clothes');
  assert.equal(U[3], 0);
  assert.equal(ui.state.clothes, true);
  assert.equal(drawn(fig.parts.helmet), true);
  assert.ok(!ui.api.bare);
  // the old Clothes button is the same switch
  byId(body.ownerDocument?.body ?? doc.body, 'clothes')?.click();
  ui.setLayerView('skin');
  await settle();
  // a design set whole: bones, layers, posture on him
  ui.setDesign(designBody('oldMan'));
  await settle();
  assert.deepEqual({ ...man.body, sculpt: undefined }, { ...designBody('oldMan'), sculpt: undefined });
  assert.ok(fig.postQ?.length, 'his stoop on the figure');
  ui.setDesign(designBody('strongman'));
  await settle();
  assert.equal(man.body.shoulders, designBody('strongman').shoulders);
  assert.equal(fig.postQ, null);
  // bones dragged: the elbow along the upper arm, a shoulder out, the crown up; within the field's range
  assert.equal(BONE_HANDLES.length, 16);
  assert.equal(dragFactor('thigh', 1, 0.43, 0.043), 1.1);
  assert.equal(dragFactor('thigh', 1, 0.43, 5), BODY_FIELDS.thigh.max);
  assert.equal(dragFactor('thigh', 1, 0.43, -5), BODY_FIELDS.thigh.min);
  ui.handles.show(true);
  fig.group.updateMatrixWorld(true);
  const elbow = ui.handles.at('upperArmL'), sh = fig.bones.upperArmL.getWorldPosition(new THREE.Vector3());
  assert.ok(elbow.distanceTo(fig.bones.foreArmL.getWorldPosition(new THREE.Vector3())) < 1e-6, 'the handle on his elbow');
  const ax = elbow.clone().sub(sh).normalize();
  const f0 = man.body.upperArm;
  ui.handles.drag('upperArmL', ax.clone().multiplyScalar(0.02).toArray());
  await settle();
  assert.ok(man.body.upperArm > f0 + 0.04, `the upper arm longer (${f0} → ${man.body.upperArm})`);
  const w0 = man.body.hips;
  ui.handles.drag('hipsL', [0.01, 0, 0]);
  await settle();
  assert.ok(man.body.hips > w0, 'a hip dragged out: wider');
  const n0 = man.body.neck;
  ui.handles.drag('neck', [0, -0.01, 0]);
  await settle();
  assert.ok(man.body.neck < n0, 'the head\'s joint dragged down: a shorter neck');
  // by the pointer: down on a handle takes it, a move drags, up sets it (the pointer moved to where the ankle 2 cm
  // further down his shin is drawn: held in his run, his shin is not upright)
  const ank = ui.handles.at('shinL'), P = ank.clone().project(camera);
  const P2 = ank.clone().addScaledVector(ank.clone().sub(fig.bones.shinL.getWorldPosition(new THREE.Vector3())).normalize(), 0.02).project(camera);
  const away = { x: ((P2.x - P.x) / 2) * 800, y: ((P.y - P2.y) / 2) * 800 };
  const canvas = ui.env.renderer.domElement;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 800 });
  const ev = (dx = 0, dy = 0) => ({ clientX: ((P.x + 1) / 2) * 800 + dx, clientY: ((1 - P.y) / 2) * 800 + dy, button: 0, target: canvas });
  assert.equal(ui.handles.down(ev(200, 0)), false, 'beside every handle: not taken');
  assert.equal(ui.handles.down(ev()), true);
  assert.ok(ui.handles.dragging);
  const s0 = man.body.shin ?? 1;
  ui.handles.move(ev(away.x, away.y));
  ui.handles.up();
  await settle();
  assert.ok((man.body.shin ?? 1) > s0, 'the ankle dragged away from the knee: a longer shin');
  assert.ok(!ui.handles.dragging);
  ui.close();
  assert.equal(drawn(fig.parts.helmet), true);
  assert.equal(fig.faceCloseUp, false);
  assert.equal(U[3], 0);
  assert.ok(person().every(drawn));
  assert.equal(man.body.shoulders, designBody('strongman').shoulders, 'saved: the design, as dragged');
});
