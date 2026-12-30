// WP-RIGFIX5 (round 343, FEAT-445): the user's Rig check on the foot soldier. The force test's box picked, moved, taken
// off and in his way (rig/stageObjects.js, rig/stageObstacles.js, rig/rigBench.js); not opened with the human's rig file
// (rig/rigWorkbenchPanel.js forcesOnOpen); the Weapon field the weapon in his hands (rig/heldWeapon.js); the Face view
// with his head (rig/sculptPanel.js: the ICT head and its eyes not his kit); his worn garments pulled
// (operator/garmentWear.js setGarmentPull, garmentGrab).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);

const { probeOf, standOn, pushOut, handContact, OBSTACLE_RULES: R } = await import('../src/rig/stageObstacles.js');
const { stageObjects } = await import('../src/rig/stageObjects.js');
const { heldPrimary, heldKit, weaponChoices } = await import('../src/rig/heldWeapon.js');
const { HAND_WEAPONS, WEAPON_GROUPS } = await import('../src/ai/agentKit.js');
const { fullKit, PRIMARY } = await import('../src/ai/loadout.js');

/** The force test's crate (rig/rigForcesBench.js: 0.6 m) as the bench draws it. */
function crate(at = [0, 0.3, 2]) {
  const B = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshBasicMaterial());
  B.position.fromArray(at);
  B.userData = { test: 'wristLock', size: [0.6, 0.6, 0.6], forceObject: true, home: null, placed: false };
  B.updateMatrixWorld(true);
  return B;
}
const box = (c, h, yaw = 0) => ({ c, h, yaw, id: 'b' });

test('the stage\'s obstacles: a box under his feet is ground, one too tall pushes him out, a low one is stood on, a palm on its top is a table', () => {
  const B = box([0, 0.3, 2], [0.3, 0.3, 0.3]);
  const probe = probeOf([B]);
  const top = probe(0, 2, 2, 3);
  assert.ok(Math.abs(top.y - 0.6) < 1e-6, 'its top under his feet');
  assert.ok(Math.abs(probe(3, 3, 2, 3).y) < 1e-6, 'the stage elsewhere');
  const [x, z] = pushOut([B], 0, 2.05, 0);
  const out = Math.max(Math.abs(x), Math.abs(z - 2));
  assert.ok(out >= 0.3 + R.bodyR - 1e-6, `out of it by his body (${out})`);
  const low = box([0, 0.1, 0], [0.5, 0.1, 0.5]);
  assert.ok(Math.abs(standOn([low], 0, 0, 0) - 0.2) < 1e-6, 'a step stood on');
  assert.equal(standOn([B], 0, 2, 0), 0, 'not onto one taller than a step');
  const c = handContact([B], [0.1, 0.61, 2]);
  assert.equal(c?.kind, R.kinds.top);
  assert.ok(Math.abs(c.p[1] - 0.6) < 1e-6 && c.n[1] > 0.99);
  const s = handContact([B], [0.31, 0.3, 2]);
  assert.equal(s?.kind, R.kinds.side);
  assert.equal(handContact([B], [2, 2, 2]), null);
});

test('the force test\'s box on the stage: picked by a click on it, an obstacle to him, taken off with ✕ / Delete', () => {
  const scene = new THREE.Scene();
  const B = crate();
  scene.add(B);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
  camera.position.set(0, 0.3, 6);
  camera.lookAt(0, 0.3, 2);
  camera.updateMatrixWorld(true);
  let stopped = 0, removed = null, wired = null;
  const bench = {
    forceObject: () => (B.parent ? B : null),
    forceObstacle: () => (B.parent ? { c: B.position.toArray(), h: [0.3, 0.3, 0.3], yaw: 0, id: 'forceObject' } : null),
    placeForceObject: () => null,
  };
  // (the obstacles are taken once a frame: the renderer's frame count)
  const renderer = { domElement: null, info: { render: { frame: 0 } } };
  const O = stageObjects({ scene, camera, renderer, bench: () => bench, props: () => null, propsWire: () => ({ gizmo: (id) => (wired = id), off() {} }), panel: () => ({ stopForces: () => (stopped++, B.removeFromParent()), removeProp: (id) => (removed = id) }) });
  const s = O.pickAt([0, 0]);
  assert.equal(s?.kind, 'force', 'the box picked by a click on it');
  assert.equal(O.pickAt([0.95, 0.95]), null, 'nothing beside it');
  // in his way: his root out of it, his feet's IK on the stage's ground and its top
  const man = { fig: { groundProbe: null, motionNear: undefined }, d: { p: [0, 0, 2.1] } };
  O.keepOut(man);
  assert.ok(Math.hypot(man.d.p[0], man.d.p[2] - 2) >= 0.3 + R.bodyR - 1e-6, 'not inside the box');
  assert.equal(typeof man.fig.groundProbe, 'function');
  assert.ok(Math.abs(man.fig.groundProbe(0, 2, 2, 3).y - 0.6) < 1e-6, 'his feet on its top');
  assert.equal(man.fig.motionNear, true);
  // a bench object picked: the workbench's ✥ on it; ✕ takes it off the bench
  O.select({ kind: 'prop', id: 'crate1', label: 'crate1' });
  assert.equal(wired, 'crate1');
  assert.ok(O.remove());
  assert.equal(removed, 'crate1');
  // the force test stopped (✕ on its box: panel.stopForces), its box gone: his feet back on the stage's own ground
  // (its own gizmo is three's TransformControls, made by select(): the browser's check, the test plan's)
  bench.forceObstacle().id === 'forceObject' && B.removeFromParent();
  renderer.info.render.frame++;
  O.keepOut(man);
  assert.equal(man.fig.groundProbe, null, 'his own probe back once the box is gone');
});

test('the human\'s rig file opens with no force test (no box at his feet); the kraken\'s still plays its forces on open', () => {
  const human = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8'));
  const kraken = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/kraken.rig.json', import.meta.url), 'utf8'));
  for (const R of Object.values(human.rigs ?? {})) assert.notEqual(R.forcesOnOpen, true);
  assert.equal(kraken.rigs.kraken.forcesOnOpen, true);
  const src = fs.readFileSync(new URL('../src/rig/rigWorkbenchPanel.js', import.meta.url), 'utf8');
  assert.match(src, /forcesOnOpen === true/, 'the preview on open is the rig file\'s choice');
});

test('the Weapon field: the weapon in his hands (his kit\'s when it is the one drawn), every primary a choice', async () => {
  // the foot soldier: a rifle in his hands
  assert.equal(heldPrimary(fullKit('rifleman', { primary: 'rifle' }), 'rifle', 'rifle'), 'rifle');
  // a kit given apart from his loadout (a squad's member, the Gear tab's primary): his hands win
  assert.equal(heldPrimary({ primary: 'none' }, 'rifle', 'rifle'), 'rifle');
  assert.equal(heldPrimary({ primary: 'rifle' }, 'mg', 'mg'), 'mg');
  assert.equal(heldPrimary({ primary: 'rifle' }, 'torch', 'torch'), 'flamer');
  assert.equal(heldPrimary({ primary: 'rifle' }, 'unarmed', 'rifle'), 'none');
  // drawn by his loadout: a sword by bare hands, a flintlock by the pistol's
  assert.equal(heldPrimary({ primary: 'longsword' }, 'unarmed', 'rifle'), 'longsword');
  assert.equal(heldPrimary({ primary: 'flintlock' }, 'pistol', 'pistol'), 'flintlock');
  const K = { primary: 'rifle', helmet: true };
  assert.equal(heldKit(K, 'rifle', 'rifle'), K, 'the same kit when it already names it');
  assert.equal(heldKit(K, 'torch', 'torch').primary, 'flamer');
  // every primary of the kit is an option (the flame gun was a blank field)
  const keys = weaponChoices(HAND_WEAPONS, WEAPON_GROUPS).filter(Array.isArray).map(([k]) => k);
  for (const k of Object.keys(PRIMARY)) assert.ok(keys.includes(k), k);
  // the section: his rifle chosen, an option of the select
  const { mountKitSection } = await import('../src/rig/agentKitPanel.js');
  let kit = fullKit('rifleman', { primary: 'rifle' });
  const el = doc.createElement('div');
  doc.body.append(el);
  const ui = mountKitSection(el, { part: 'gear', kit: () => kit, setKit: (k) => (kit = fullKit(undefined, k)), looks: () => ({}), setLooks() {}, body: () => null, setBody() {}, openTab: () => {} });
  const values = (n, out = []) => {
    for (const c of n.children ?? []) (c.tagName === 'OPTION' && out.push(c.value), values(c, out));
    return out;
  };
  let s = el.querySelector('[data-kit="primary"]');
  assert.equal(s.value, 'rifle', 'shows the rifle in his hands');
  assert.ok(values(s).includes('rifle') && values(s).includes('flamer'));
  // changed on the stage (his kit there): the section drawn again shows it
  kit = fullKit(undefined, { primary: 'mg' });
  ui.refresh();
  s = el.querySelector('[data-kit="primary"]');
  assert.equal(s.value, 'mg');
  // changed in the field: his kit's primary (the stage's setKit draws it in his hands: wearKit)
  s.value = 'shotgun';
  s.dispatch('change');
  assert.equal(kit.primary, 'shotgun');
  // the stage refreshes the sections when his kit changes, and its kit() is the one in his hands
  const stage = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(stage, /agentUI\?\.refreshKit\?\.\(\)/);
  assert.match(stage, /const currentKit = \(e\) => heldKit\(/);
});

test('the Face view (sculpt mode): his ICT head and its eyes, teeth and brows are not his kit: drawn; his worn garments cut nothing away while hidden', async () => {
  const { openSculpt } = await import('../src/rig/sculptPanel.js');
  const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  for (let i = 0; i < 2; i++) fig.update(1 / 30);
  // (his realistic head as the close rung adds it: operator/rig.js ictMeshOn, in the 'person' group; its eyes 'mh-…')
  const person = fig.lod.find(([, k]) => k === 'person')[0].parent;
  const ict = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.25, 0.2), new THREE.MeshBasicMaterial());
  ict.name = 'ictHead';
  const eyes = new THREE.Mesh(new THREE.SphereGeometry(0.012), new THREE.MeshBasicMaterial());
  eyes.name = 'mh-eyes';
  person.add(ict, eyes);
  fig.ictMesh = ict;
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), enabled: true, update() {} };
  const man = { name: 'Foot soldier', fig, body: null, looks: fig.looks };
  const ui = openSculpt({ renderer: { domElement: doc.createElement('canvas') }, camera, controls, scene, man, setBody: (b) => fig.setBody(b), setLooks: (L) => fig.setLooks(L), anatomy: () => {}, anatomyMode: () => 'off' });
  await ui.ready;
  ui.setTab('face');
  const drawn = (o) => o.layers.mask !== 0;
  assert.ok(drawn(ict), 'his head drawn in the Face view');
  assert.ok(drawn(eyes), 'his eyes drawn');
  if (fig.parts?.helmet) assert.equal(drawn(fig.parts.helmet), false, 'his kit hidden');
  assert.equal(fig.kitHidden, true, 'his worn garments cut nothing away while hidden');
  const gw = fs.readFileSync(new URL('../src/operator/garmentWear.js', import.meta.url), 'utf8');
  assert.match(gw, /setCover\(fig, fig\.kitHidden \? null : K\.cover\)/);
  ui.close();
  assert.equal(fig.kitHidden, false, 'put back on close');
});

test('✋ Pull the cloth takes what he wears of his kit: every part live while it is on, held by a ray', async () => {
  const { setGarmentPull, garmentGrab, garmentDrag, garmentLetGo } = await import('../src/operator/garmentWear.js');
  // a worn garment's part as wearGarment keeps it (its live cloth faked: a net of one point at his chest)
  const holds = [];
  const sim = { pos: new Float32Array([0, 1.3, 0.12]), nearest: (o, d, r) => ({ v: 0, t: 1 }), hold: (v, p) => holds.push([v, p]), release: (v) => holds.push(['off', v]) };
  const part = { D: { n: 1 }, mesh: { visible: true }, near: true, loose: false, sim: null, liveMesh: null };
  const fig = { rung: 0, kitGear: { garments: [{ live: [part] }] } };
  assert.equal(garmentGrab(fig, [0, 1.3, 2], [0, 0, -1]), null, 'nothing taken while the pull is off');
  setGarmentPull(fig, true);
  assert.equal(fig.kitGear.pull, true);
  part.sim = sim;
  part.liveMesh = { visible: true };
  const h = garmentGrab(fig, [0, 1.3, 2], [0, 0, -1]);
  assert.ok(h && h.t === 1, 'taken');
  garmentDrag(fig, [0, 1.3, 0.3]);
  garmentLetGo(fig);
  assert.deepEqual(holds.at(-1), ['off', 0]);
  setGarmentPull(fig, false);
  assert.equal(part.sim, null, 'its simulation made again (the loose cloth only)');
  const stage = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(stage, /garmentGrab\(fig, o, d\)/, 'the stage\'s pull takes worn garments');
});

test('his face\'s skin pull: the head\'s bounding sphere made again for each grab (a rung\'s or a pose\'s older one missed him)', () => {
  const src = fs.readFileSync(new URL('../src/rig/skinPull.js', import.meta.url), 'utf8');
  assert.match(src, /f\.ictMesh\.boundingSphere = null;[\s\S]{0,80}intersectObject\(f\.ictMesh/);
});
