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

test("the 😀 Face tab: its sliders, presets, iris swatches and teeth set his face live and save it in his looks; the brushes on his head; he speaks; a woman's build gives her own head", async () => {
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  // (WP-PERSON2: his own face alone, not a person's under it: person false)
  fig.setLooks({ hair: 'short', person: false, face: { eyeSize: 0.3 } });
  const U = fig.mat.userData.garment.uFX;
  assert.ok(Math.abs(U.value[8] - 0.3) < 1e-6, 'his face from his looks');
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), enabled: true, update() {} };
  const man = { name: 'Faced', fig, body: null, looks: fig.looks };
  let saved = null;
  const ui = openSculpt({ renderer: { domElement: doc.createElement('canvas') }, camera, controls, scene, man, setBody: (b) => fig.setBody(b), setLooks: (L) => ((saved = L), fig.setLooks(L)), anatomy: () => {}, anatomyMode: () => 'off' });
  await ui.ready;
  ui.setTab('face');
  const body = doc.body.querySelector('.ov-body');
  assert.ok(body.querySelector('[data-id="tab-face"]').className.includes('on'));
  assert.ok(body.querySelector('[data-id="faceTab"]'));
  for (const g of ['eyes', 'mouth', 'teeth', 'brows', 'face']) assert.ok(body.querySelector(`[data-id="faceGroup-${g}"]`), g);
  for (const k of ['pull', 'push', 'smooth', 'mask']) assert.ok(body.querySelector(`[data-id="brush-${k}"]`), 'the brushes on his head: ' + k);
  // his face framed close
  const head = fig.bones.head.getWorldPosition(new THREE.Vector3());
  assert.ok(camera.position.distanceTo(head) < 0.8 && controls.target.distanceTo(head) < 0.08, 'his face framed');
  // a slider: shown at once (the material's uniforms), saved as it ends
  const nose = body.querySelector('[data-id="face-noseLength"]').querySelector('input');
  nose.value = 0.6;
  nose.dispatch('input');
  assert.ok(Math.abs(U.value[40] - 0.6) < 1e-6, 'live');
  nose.dispatch('change');
  assert.equal(saved.face.noseLength, 0.6);
  assert.equal(saved.face.eyeSize, 0.3, 'what he had kept');
  // an iris, a tooth out, an eye shape, a brow shape
  body.querySelector('[data-id="iris-green"]').click();
  assert.equal(saved.face.iris, '#4f7a4a');
  assert.equal(U.value[3], 1);
  body.querySelector('[data-id="tooth-4"]').click();
  assert.deepEqual(saved.face.missing, [4]);
  assert.equal(U.value[28], 16);
  // a teeth set (FEAT-233 T1): the strip's missing teeth and gold its, the toggles cleared; back to the base
  const ts = body.querySelector('[data-id="faceTeethSet"]');
  ts.value = 'anatomy/teeth/pirate';
  ts.dispatch('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(saved.face.teeth, 'anatomy/teeth/pirate');
  assert.equal(saved.face.missing, undefined);
  assert.equal(U.value[28], (1 << 2) | (1 << 5) | (1 << 11) | (1 << 16), "the pirate's missing teeth");
  assert.equal(U.value[51], 1 << 7, 'his gold one');
  body.querySelector('[data-id="faceTeethSet"]').value = '';
  body.querySelector('[data-id="faceTeethSet"]').dispatch('change');
  assert.equal(saved.face.teeth, undefined);
  assert.equal(U.value[28], 0);
  body.querySelector('[data-id="preset-mono"]').click();
  assert.equal(U.value[15], 1);
  body.querySelector('[data-id="preset-arched"]').click();
  assert.ok(U.value[29] > 0.8);
  assert.equal(ui.face.face.noseLength, 0.6, 'a part laid over his face');
  // the material's program the same as every figure's (no program of its own)
  assert.equal(fig.mat.customProgramCacheKey(), new OperatorFigure(A).mat.customProgramCacheKey());
  // he speaks: his jaw opens (his teeth shown), on his sculpted face
  body.querySelector('[data-id="faceSpeak"]').click();
  let jaw = 0;
  for (let i = 0; i < 60; i++) (fig.update(1 / 60), (jaw = Math.max(jaw, fig.face.A[0])));
  assert.ok(jaw > 0.3, 'his lips move');
  // a woman's build: her own head (unless her face says), and back
  fig.setBody(bodyPreset('woman'));
  assert.equal(U.value[39], 1, "the woman's head");
  assert.ok(U.value[45] < -0.4, 'her jaw');
  fig.setBody(null);
  assert.equal(U.value[39], 0);
  // the base face again
  body.querySelector('[data-id="faceReset"]').click();
  assert.equal(saved.face, undefined);
  assert.ok(U.value.every((v) => v === 0));
  ui.close();
});
