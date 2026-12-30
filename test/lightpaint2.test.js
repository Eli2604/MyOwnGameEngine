// FEAT-365 (WP-LIGHTPAINT2): light painting beyond the Rig's stage: a held prop's tip read from the 📦 object in his
// hand (its file's tip node or extras, else its bounds' far end; the fixed tip only while his hand is empty), and the
// effects on the men in Play and in a film's world scene (rig/vfxWorld.js: everyone or the men named, the world never
// dimmed, a man gone: his effects gone).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import LP from '../src/files/rules/lightPaint.json' with { type: 'json' };
import { tipFromBounds, isTipName, tipExtras, normalizeWorld, vfxOnMan, attachLocal, normalizeAttach, VFX_PROPS } from '../src/rig/vfxTrail.js';
import { createVfx, normalizeVfx, saveVfxLibrary } from '../src/rig/vfx.js';
import { attachWorld, attachSource, heldOn, heldTip } from '../src/rig/vfxStage.js';
import { WorldVfxLayer, stepWorldVfx, worldEffects } from '../src/rig/vfxWorld.js';
import { VfxLibraryReader } from '../src/rig/vfxStage.js';
import { scenePlans } from '../src/editor/assistantSceneTools.js';

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

/** A figure with an arm: its hand a bone 0.5 m below the shoulder that turns. */
function figure() {
  const group = new THREE.Group();
  const shoulder = new THREE.Bone();
  shoulder.position.set(0, 1.4, 0);
  const handR = new THREE.Bone();
  handR.name = 'handR';
  handR.position.set(0, -0.5, 0);
  shoulder.add(handR);
  group.add(shoulder);
  return { group, shoulder, bones: { handR }, carried: [] };
}

/** A 📦 object in his right hand as objects/carry.js hangs it: a holder on the bone, the model in it (a rod along +z, len m). */
function holdRod(F, { len = 0.5, tipNode = false, extras = null } = {}) {
  const holder = new THREE.Group();
  holder.userData.carry = { object: 'rod', at: 'handR', grip: 'one', offset: [0, 0, 0], rot: [0, 0, 0], scale: 1 };
  holder.position.set(0.01, -0.08, 0.03);
  F.bones.handR.add(holder);
  const model = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.02, 0.02, len);
  geo.translate(0, 0, len / 2 - 0.05); // (held 5 cm from its back end)
  model.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
  if (tipNode) {
    const t = new THREE.Object3D();
    t.name = 'Tip';
    t.position.set(0, 0.03, 0.2);
    model.add(t);
  }
  if (extras) model.userData.tip = extras;
  holder.add(model);
  F.carried.push(holder);
  return holder;
}

test('the tip from an object\'s bounds: the far end of its longest axis from the grip, inset by the rules', () => {
  const at = tipFromBounds([-0.01, -0.01, -0.05], [0.01, 0.01, 0.45]);
  assert.ok(near(at[0], 0) && near(at[1], 0));
  assert.ok(near(at[2], 0.45 - 0.5 * LP.heldTip.inset, 1e-5), `${at}`);
  // (held at its other end: the tip at the minimum)
  const back = tipFromBounds([-0.01, -0.01, -0.45], [0.01, 0.01, 0.05]);
  assert.ok(near(back[2], -0.45 + 0.5 * LP.heldTip.inset, 1e-5), `${back}`);
  // (a tall object: its y axis)
  const up = tipFromBounds([-0.02, 0, -0.02], [0.02, 0.6, 0.02]);
  assert.ok(up[1] > 0.55 && near(up[0], 0));
  assert.equal(tipFromBounds([0, 0, 0], [-1, 0, 0]), null, 'an empty box');
  // the names and extras a file gives its tip by
  assert.ok(isTipName('Tip') && isTipName(' lens ') && isTipName('muzzle'));
  assert.ok(!isTipName('handle') && !isTipName(''));
  assert.deepEqual(tipExtras({ tip: [0, '0.1', 0.3] }), [0, 0.1, 0.3]);
  assert.equal(tipExtras({ tip: [0, 1] }), null);
  assert.equal(tipExtras(null), null);
});

test('a held prop\'s tip read from the 📦 object in his hand (bounds, then its file); the fixed tip with an empty hand', () => {
  const F = figure();
  const A = { prop: 'torch', offset: [0, 0, 0] };
  // (an empty hand: the rules' fixed tip in the hand's frame)
  assert.equal(attachSource(F, A), 'fixed');
  const fixed = attachWorld(F, A).toArray();
  const L = attachLocal(A);
  assert.ok(near(fixed[2], L.at[2]) && near(fixed[1], 0.9 + L.at[1]), `${fixed}`);
  // (a 50 cm rod in his hand: its far end)
  const H = holdRod(F, { len: 0.5 });
  assert.equal(heldOn(F, 'handR'), H);
  assert.equal(heldOn(F, 'handL'), null);
  assert.equal(attachSource(F, A), 'object');
  const T = heldTip(H);
  assert.equal(T.from, 'bounds');
  assert.ok(near(T.at.z, 0.45 - 0.5 * LP.heldTip.inset, 1e-5), `tip ${T.at.toArray()}`);
  let p = attachWorld(F, A);
  assert.ok(near(p.z, 0.03 + T.at.z, 1e-5) && near(p.y, 0.9 - 0.08, 1e-5), `world ${p.toArray()}`);
  // (the arm raised forward: the tip goes with the hand)
  F.shoulder.rotation.x = -Math.PI / 2;
  p = attachWorld(F, A);
  assert.ok(p.y > 1.4 + 0.3, `raised ${p.toArray()}`);
  F.shoulder.rotation.x = 0;
  // (an offset: still in the bone's frame, added to the object's tip)
  const q = attachWorld(F, { prop: 'torch', offset: [0, 0.1, 0] });
  assert.ok(near(q.y, 0.9 - 0.08 + 0.1, 1e-5), `offset ${q.toArray()}`);
  // (its file names its tip: a node called Tip; read again when the object changes)
  F.carried.length = 0;
  F.bones.handR.remove(H);
  const H2 = holdRod(F, { len: 0.5, tipNode: true });
  assert.equal(heldTip(H2).from, 'file');
  p = attachWorld(F, A);
  assert.ok(near(p.z, 0.03 + 0.2, 1e-5) && near(p.y, 0.9 - 0.08 + 0.03, 1e-5), `file tip ${p.toArray()}`);
  // (a tip in the file's extras)
  F.carried.length = 0;
  F.bones.handR.remove(H2);
  const H3 = holdRod(F, { len: 0.5, extras: [0, 0, 0.3] });
  assert.ok(near(heldTip(H3).at.z, 0.3, 1e-6));
  // (a model not loaded yet: the fixed tip)
  H3.remove(H3.children[0]);
  assert.equal(attachSource(F, A), 'fixed');
  // a bone attachment never reads the object
  assert.equal(attachSource(F, { bone: 'handR', offset: [0, 0, 0] }), 'bone');
});

test('the held prop: the object in his hand, his palm with none; the left hand\'s own palm', () => {
  assert.ok(VFX_PROPS.includes('held'));
  assert.deepEqual(normalizeAttach({ prop: 'held' }), { bone: 'handR', prop: 'held', offset: [0, 0, 0] });
  assert.deepEqual(attachLocal({ prop: 'held' }).at, LP.props.held.at);
  assert.deepEqual(attachLocal({ prop: 'held', bone: 'handL' }).at, LP.props.held.atL);
  assert.deepEqual(attachLocal({ prop: 'torch', bone: 'handL' }).at, LP.props.torch.at, 'no atL: the right hand\'s tip');
});

test('who wears it in the world: everyone, the men named, nobody; kept only with an attachment', () => {
  assert.equal(normalizeWorld(null), null);
  assert.deepEqual(normalizeWorld(true), { all: true });
  assert.deepEqual(normalizeWorld({ names: [' Ann ', 'Bob', 'Ann', ''] }), { names: ['Ann', 'Bob'] });
  assert.equal(normalizeWorld({ names: [] }), null);
  assert.equal(normalizeWorld({ names: Array.from({ length: 20 }, (_, i) => `m${i}`) }).names.length, LP.world.maxNames);
  const d = { attach: { bone: 'handR', offset: [0, 0, 0] }, world: { names: ['Ann'] } };
  assert.ok(vfxOnMan(d, { name: 'ann' }));
  assert.ok(!vfxOnMan(d, { name: 'Bob' }));
  assert.ok(!vfxOnMan(d, {}));
  assert.ok(vfxOnMan({ ...d, world: { all: true } }, { name: 'Bob' }));
  // (everyone with a held prop: only those holding an object in that hand)
  const torch = { attach: { bone: 'handR', prop: 'torch', offset: [0, 0, 0] }, world: { all: true } };
  assert.ok(!vfxOnMan(torch, { name: 'x' }, () => false));
  assert.ok(vfxOnMan(torch, { name: 'x' }, (b) => b === 'handR'));
  assert.ok(!vfxOnMan({ ...d, world: null }, { name: 'Ann' }), 'the Rig stage only');
  // (normalizeVfx keeps it with an attach only)
  const v = createVfx('lightpaint', 'Wand');
  assert.deepEqual(normalizeVfx({ ...v, world: { all: 1 } }).world, { all: true });
  assert.equal(normalizeVfx({ ...v, attach: undefined, world: { all: true } }).world, undefined);
});

test('the world layer: a trail on the man named as he moves, none on the others, the world not dimmed, gone with him', () => {
  const store = memory();
  const d = createVfx('lightpaint', 'Paint');
  d.attach = normalizeAttach({ bone: 'handR', offset: [0, 0, 0] });
  d.world = { names: ['Ann'] };
  saveVfxLibrary({ items: { [d.id]: normalizeVfx(d) } }, store);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  scene.add(sun);
  const A = figure(), B = figure();
  scene.add(A.group, B.group);
  const ann = { name: 'Ann', p: [0, 0, 0] }, bob = { name: 'Bob', p: [3, 0, 0] };
  const figs = new Map([[ann, A], [bob, B]]);
  const W = new WorldVfxLayer(scene, new VfxLibraryReader());
  for (let i = 0; i < 120; i++) {
    A.shoulder.rotation.x = -i / 40;
    W.step([ann, bob], (e) => figs.get(e), 1 / 60, { storage: store, cam: [0, 2, 5] });
  }
  let r = W.readout();
  assert.equal(r.men, 1, 'Ann only');
  assert.equal(r.effects, 1);
  assert.ok(r.points > 10 && r.points < 120, `points ${r.points}`);
  assert.ok(r.quads > 5, 'a ribbon drawn');
  assert.equal(sun.intensity, 2, 'the world is never dimmed (dark: the Rig\'s stage only)');
  // (hidden: the pen lifted, no new points; far from the camera: the same)
  A.group.visible = false;
  const n = r.points;
  for (let i = 0; i < 30; i++) {
    A.shoulder.rotation.x = 1 + i / 20;
    W.step([ann, bob], (e) => figs.get(e), 1 / 60, { storage: store, cam: [0, 2, 5] });
  }
  assert.ok(W.readout().points <= n + 1, 'no painting while hidden');
  A.group.visible = true;
  const m = W.readout().points;
  for (let i = 0; i < 30; i++) {
    A.shoulder.rotation.x = -i / 20;
    W.step([ann, bob], (e) => figs.get(e), 1 / 60, { storage: store, cam: [0, 2, 5 + LP.world.far * 2] });
  }
  assert.ok(W.readout().points <= m + 1, 'no painting beyond far');
  W.clear();
  assert.equal(W.readout().points, 0);
  // (Ann gone from the world: her effects gone)
  W.step([bob], (e) => figs.get(e), 1 / 60, { storage: store });
  r = W.readout();
  assert.equal(r.men, 0);
  assert.equal(W.group.children.length, 0, 'its meshes taken out');
  W.dispose();
});

test('stepWorldVfx: nothing set for the world, no layer; everyone with a held prop: only the man holding one', () => {
  const store = memory();
  const scene = new THREE.Scene();
  const d = createVfx('sparks', 'Sparkler');
  d.attach = normalizeAttach({ prop: 'sparkler' });
  saveVfxLibrary({ items: { [d.id]: normalizeVfx(d) } }, store);
  assert.equal(worldEffects({ items: { [d.id]: normalizeVfx(d) } }).length, 0);
  assert.equal(stepWorldVfx(scene, [], () => null, 1 / 60, { storage: store }), null, 'no layer made');
  const W = new WorldVfxLayer(scene, new VfxLibraryReader());
  saveVfxLibrary({ items: { [d.id]: normalizeVfx({ ...d, world: { all: true } }) } }, store);
  const A = figure(), B = figure();
  holdRod(A);
  const a = { name: 'A', p: [0, 0, 0] }, b = { name: 'B', p: [1, 0, 0] };
  const figs = new Map([[a, A], [b, B]]);
  for (let i = 0; i < 10; i++) W.step([a, b], (e) => figs.get(e), 1 / 60, { storage: store });
  assert.equal(W.readout().men, 1, 'only A holds an object');
  W.dispose();
});

test('the assistant: setVfx world (everyone, the men named, off), only with an attachment', () => {
  const lib = { items: {} };
  let r = scenePlans.setVfx.call({}, { op: 'create', preset: 'sparks', name: 'Torch', attach: { prop: 'held' }, world: { names: ['Ann'] } }, { lib });
  const id = r.result.effect;
  assert.deepEqual(lib.items[id].world, { names: ['Ann'] });
  assert.equal(lib.items[id].attach.prop, 'held');
  r = scenePlans.setVfx.call({}, { op: 'update', effect: id, world: { all: true } }, { lib });
  assert.deepEqual(lib.items[id].world, { all: true });
  r = scenePlans.setVfx.call({}, { op: 'update', effect: id, world: false }, { lib });
  assert.equal(lib.items[id].world, undefined);
  scenePlans.setVfx.call({}, { op: 'update', effect: id, attach: false }, { lib });
  assert.throws(() => scenePlans.setVfx.call({}, { op: 'update', effect: id, world: { all: true } }, { lib }), /attach/);
});
