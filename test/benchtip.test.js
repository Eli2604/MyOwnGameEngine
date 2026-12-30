// FEAT-365 (WP-BENCHTIP): an object of the Rig's bench (rig/benchPropsStage.js) held by his hands gives a held prop's
// tip to the VFX as the 📦 object he carries does (rig/vfxStage.js heldOn, heldTip): its bounds' far end from that
// hand's grip point, only between its grab and its release; the object he carries first; gone with the stage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import LP from '../src/files/rules/lightPaint.json' with { type: 'json' };
import { addBenchProp, keyProp, propEvent } from '../src/rig/benchProps.js';
import { benchPropsStage } from '../src/rig/benchPropsStage.js';
import { attachWorld, attachSource, heldOn, heldTip } from '../src/rig/vfxStage.js';

const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;

/** A wand: a 60 cm rod along +z from its origin. */
function wand() {
  const geo = new THREE.BoxGeometry(0.02, 0.02, 0.6);
  geo.translate(0, 0, 0.3);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
}

/** A bench with the wand: keyed on the table, grabbed by his right hand (or bone) at 1 s, let go at 2 s. */
function swing(bone = 'handR') {
  let D = { id: 'human', animations: [{ id: 'swing', name: 'Swing', length: 3 }] };
  D = addBenchProp(D, { object: 'props/tools/wand', label: 'Wand', shape: { min: [-0.01, -0.01, 0], max: [0.01, 0.01, 0.6] } });
  const P = D.benchProps[0];
  // (his right hand holds it at its back end)
  D = { ...D, benchProps: [{ ...P, grip: { L: [0, 0, 0.05], R: [0, 0, 0] } }] };
  D = keyProp(D, 'swing', P.id, 0, { at: [0.3, 0.9, 0.4], rot: [0, 0, 0] });
  D = propEvent(D, 'swing', P.id, { t: 1, type: 'grab', bone });
  D = propEvent(D, 'swing', P.id, { t: 2, type: 'release' });
  return { D, id: P.id };
}

function figure(scene) {
  const group = new THREE.Group();
  const handR = new THREE.Bone();
  handR.name = 'handR';
  handR.position.set(-0.3, 0.9, 0.4);
  const handL = new THREE.Bone();
  handL.name = 'handL';
  handL.position.set(0.3, 0.9, 0.4);
  group.add(handR, handL);
  scene.add(group);
  group.updateMatrixWorld(true);
  return { group, bones: { handR, handL }, carried: [] };
}

test('WP-BENCHTIP: a bench object in his hand gives the held prop its tip; before the grab and after the release, the fixed tip', async () => {
  const { D, id } = swing();
  const scene = new THREE.Scene();
  const S = benchPropsStage({ scene, load: async () => wand() });
  S.set(D);
  await new Promise((r) => setTimeout(r, 0));
  const F = figure(scene);
  const A = { prop: 'held', offset: [0, 0, 0] };
  // (on the table: not in his hand)
  S.step({ def: D, anim: 'swing', t: 0.5, fig: F });
  assert.deepEqual(F.benchHeld, []);
  assert.equal(heldOn(F, 'handR'), null);
  assert.equal(attachSource(F, A), 'fixed');
  // (grabbed by his right hand: its far end from his grip; the grab's moment recorded as the clip passes it)
  S.step({ def: D, anim: 'swing', t: 1, fig: F });
  const g = S.holders.get(id).group;
  assert.equal(heldOn(F, 'handR'), g);
  assert.equal(heldOn(F, 'handL'), null, 'the right hand only');
  assert.equal(attachSource(F, A), 'object');
  const T = heldTip(g, 'handR');
  assert.equal(T.from, 'bounds');
  assert.ok(near(T.at.z, 0.6 - 0.6 * LP.heldTip.inset), `tip ${T.at.toArray()}`);
  g.updateMatrixWorld(true);
  const want = T.at.clone().applyMatrix4(g.matrixWorld);
  assert.ok(attachWorld(F, A).distanceTo(want) < 1e-4, 'in the world where the object is drawn');
  // (his hand moved: the tip with it)
  F.bones.handR.position.y += 0.5;
  F.group.updateMatrixWorld(true);
  S.step({ def: D, anim: 'swing', t: 1.6, fig: F });
  assert.ok(attachWorld(F, A).y > want.y + 0.4, 'the tip follows his hand');
  // (the grip point at its other end: the tip at the other end)
  const D2 = { ...D, benchProps: [{ ...D.benchProps[0], grip: { L: [0, 0, 0.05], R: [0, 0, 0.6] } }] };
  S.step({ def: D2, anim: 'swing', t: 1.6, fig: F });
  assert.ok(near(heldTip(g, 'handR').at.z, 0.6 * LP.heldTip.inset), 'read again from the new grip');
  // (let go: on the table again)
  S.step({ def: D, anim: 'swing', t: 2.5, fig: F });
  assert.equal(heldOn(F, 'handR'), null);
  assert.equal(attachSource(F, A), 'fixed');
  // (gone with the stage)
  S.step({ def: D, anim: 'swing', t: 1.5, fig: F });
  assert.ok(heldOn(F, 'handR'));
  S.dispose();
  assert.equal(F.benchHeld, undefined);
});

test('WP-BENCHTIP: held by both hands, either hand reads it; what he carries wins; a hidden object is not read', async () => {
  const { D, id } = swing('hands');
  const scene = new THREE.Scene();
  const S = benchPropsStage({ scene, load: async () => wand() });
  S.set(D);
  await new Promise((r) => setTimeout(r, 0));
  const F = figure(scene);
  S.step({ def: D, anim: 'swing', t: 1, fig: F });
  S.step({ def: D, anim: 'swing', t: 1.5, fig: F });
  const g = S.holders.get(id).group;
  assert.equal(heldOn(F, 'handR'), g);
  assert.equal(heldOn(F, 'handL'), g);
  // (the look bench's shot hides the objects: not read)
  g.visible = false;
  assert.equal(heldOn(F, 'handR'), null);
  g.visible = true;
  // (a 📦 object he carries in that hand: that one)
  const holder = new THREE.Group();
  holder.userData.carry = { object: 'rod', at: 'handR' };
  holder.add(wand());
  F.bones.handR.add(holder);
  F.carried.push(holder);
  assert.equal(heldOn(F, 'handR'), holder);
  assert.equal(heldOn(F, 'handL'), g);
  // (another figure on the stage: the old one no longer told)
  const F2 = figure(scene);
  S.step({ def: D, anim: 'swing', t: 1.5, fig: F2 });
  assert.equal(F.benchHeld, undefined);
  assert.equal(heldOn(F2, 'handL'), g);
  S.dispose();
});
