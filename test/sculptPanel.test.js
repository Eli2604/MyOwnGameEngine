import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { normalizeBody, bodyPreset } from '../src/sim/body.js';
import { layersPreset } from '../src/sim/bodyLayers.js';

const doc = installFakeDom();
// (the sculpt's flash texture: a canvas that does nothing)
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { mountBodySection } = await import('../src/rig/bodyPanel.js');
const { openSculpt } = await import('../src/rig/sculptPanel.js');
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

test('the Body section keeps his muscle, fat and sculpt through its bone sliders and opens the sculpt mode', () => {
  let B = normalizeBody({ ...bodyPreset('tallLean'), layers: layersPreset('heavy'), sculpt: { layers: [{ name: 'L', k: 1, d: 'AQMAAIA5AQEAAAA=' }] } });
  let opened = 0;
  const el = doc.createElement('div');
  mountBodySection(el, { get: () => B, set: (b) => (B = b), sculpt: () => opened++ });
  const thigh = el.querySelectorAll('input').find((i) => i.dataset?.body === 'thigh');
  thigh.value = 1.1;
  thigh.dispatch('input');
  assert.equal(B.thigh, 1.1);
  assert.ok(B.layers && B.sculpt, 'his flesh kept');
  assert.match(el.querySelector('[data-id="bodyStats"]').textContent, /% fat/);
  el.querySelector('[data-id="openSculpt"]').click();
  assert.equal(opened, 1);
});

test('the sculpt mode: on his bare body, all he carries hidden, brushes, view and layers in the panel, the brush painted on him, a stroke saved into his body; all put back on close', async () => {
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  for (let i = 0; i < 4; i++) fig.update(1 / 30);
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), enabled: true, update() {} };
  const canvas = doc.createElement('canvas');
  const man = { name: 'Sculpted', fig, body: normalizeBody({ layers: layersPreset('lean') }) };
  const set = [];
  const ui = openSculpt({ renderer: { domElement: canvas }, camera, controls, scene, man, setBody: (b, o) => set.push([b, o]), anatomy: () => {}, anatomyMode: () => 'off' });
  const body = doc.body.querySelector('.ov-body');
  for (const k of ['pull', 'push', 'smooth', 'inflate', 'pinch', 'flatten', 'crease', 'grab', 'mask', 'unmask']) assert.ok(body.querySelector(`[data-id="brush-${k}"]`), k);
  assert.ok(body.querySelectorAll('.sc-layer').length === 1);
  // (hidden by their layers: the figure's own per-frame visibility cannot bring them back)
  const drawn = (o) => o.layers.mask !== 0;
  assert.equal(drawn(fig.parts.helmet), false, 'his kit off');
  for (const o of [fig.parts.rifle, fig.parts.pack, fig.parts.carrier, fig.parts.secondary, fig.sling].filter(Boolean)) assert.equal(drawn(o), false, o.name);
  if (fig.sling) fig.sling.visible = true;
  assert.equal(fig.mat.userData.uSkL.value[3], 1, 'his skin shown');
  for (const k of ['view-front', 'view-side', 'view-back', 'frame', 'frameBrush']) assert.ok(body.querySelector(`[data-id="${k}"]`), k);
  // the bare body: his person's meshes are the bare body's, the legs' mesh hidden (the bare body has its own)
  await ui.ready;
  assert.ok(ui.api.bare, 'on the bare body');
  const legs = fig.lod.find(([, k, i]) => k === 'person' && i === 1)[0];
  assert.equal(legs.visible, false);
  assert.ok(ui.api.meshes[0].mesh.geometry.attributes.position.count > 100);
  // the views: front, side, back round him; framed
  ui.view('side');
  const toCam = camera.position.clone().sub(controls.target).normalize();
  assert.ok(Math.abs(toCam.x) > 0.9, 'from his side');
  ui.frame('all');
  assert.ok(camera.position.distanceTo(controls.target) > 1.5, 'all of him in view');
  ui.view('front');
  // a stroke on his chest
  fig.group.updateMatrixWorld(true);
  const h = ui.api.pick([0.08, 1.3, 3], [0, 0, -1]);
  assert.ok(h);
  // the brush painted on his skin under the mouse, gone off him
  ui.paintCursor(h);
  ui.paintCursor(null);
  ui.api.begin();
  ui.api.stroke(ui.state.brush, h);
  ui.api.end();
  assert.ok(ui.api.doc.bytes() > 20);
  ui.close();
  const [B, o] = set[set.length - 1];
  assert.equal(o.live, false);
  assert.ok(B.sculpt?.layers[0].d.length > 10 && B.layers, 'saved: his sculpt and his layers');
  assert.deepEqual(man.body, B);
  assert.equal(drawn(fig.parts.helmet), true, 'his kit back');
  assert.equal(legs.visible, true, 'his legs back');
  assert.equal(drawn(fig.parts.rifle), true);
  assert.equal(fig.mat.userData.uSkL.value[3], 0);
  assert.equal(controls.enabled, true);
});

test('a build switched (woman, then average) and his hairstyle and beard changed: still his bare body, the skeleton the build\'s, no old beard; Heavy weighs what the Body section says', async () => {
  const { bodyStats, presetBody } = await import('../src/sim/body.js');
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  for (let i = 0; i < 4; i++) fig.update(1 / 30);
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), enabled: true, update() {} };
  const man = { name: 'Switched', fig, body: null, looks: { hair: 'short', beard: 'none' } };
  fig.setLooks(man.looks);
  // (as the stage does: his body and looks set on his figure live)
  const ui = openSculpt({ renderer: { domElement: doc.createElement('canvas') }, camera, controls, scene, man, setBody: (b) => ((man.body = b), fig.setBody(b)), setLooks: (L) => fig.setLooks(L), anatomy: () => {}, anatomyMode: () => 'off' });
  await ui.ready;
  const body = doc.body.querySelector('.ov-body');
  const person = () => fig.lod.find(([, k, i]) => k === 'person' && i === 0)[0].geometry;
  const bare = person();
  const settle = () => new Promise((r) => setTimeout(r, 350));
  const choose = (v) => {
    const s = body.querySelectorAll('select').find((s) => [...(s.options ?? s.children)].some((o) => o.value === v));
    s.value = v;
    s.dispatch('change');
  };
  choose('woman');
  await settle();
  assert.ok(bodyStats(man.body).stature < 1.72, 'the woman\'s skeleton');
  choose('average');
  await settle();
  assert.ok(Math.abs(bodyStats(man.body).stature - 1.8) < 0.01, `back to the average man's bones (${bodyStats(man.body).stature.toFixed(2)} m)`);
  assert.equal(person(), bare, 'still his bare body (not his clothed meshes drawn as skin)');
  ui.setTab('groom');
  choose('long');
  await settle();
  choose('full');
  await settle();
  assert.ok(ui.api.bare && person() === bare, 'a style changed: still the bare body');
  assert.ok(!fig.beardMesh || fig.beardMesh.layers.mask === 0, 'the old beard shell kept off');
  ui.setTab('body');
  choose('heavy');
  await settle();
  assert.equal(Math.round(bodyStats(man.body).mass), Math.round(bodyStats(presetBody('heavy')).mass), 'Heavy: the same mass as the Body section\'s');
  ui.close();
});

test('a dog\'s Groom panel is titled by its name or its breed, not the human default', async () => {
  const { creatureTitle } = await import('../src/rig/groomPanel.js');
  const M = { BREEDS: { shepherd: { label: 'German shepherd' } } };
  assert.equal(creatureTitle({ kind: 'dog', name: 'Soldier', dog: { breed: 'shepherd' } }, M), 'German shepherd');
  assert.match(creatureTitle({ kind: 'dog', name: 'Rex', dog: { breed: 'shepherd' } }, M), /^Rex/);
});
