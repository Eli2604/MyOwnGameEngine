// FEAT-316: other objects on the Rig's bench animated with the item: a man picks up a crate. Added from the 📦
// library, its transform keyed in the clip, grabbed (attached to his hands at its grip points) and released, the
// hands' IK targets on it, saved in the rig file, drawn and posed on the stage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { BP, addBenchProp, keyProp, propEvent, propPose, gripTargets, propTrack, removeBenchProp, defaultGrips, handsFrame } from '../src/rig/benchProps.js';
import { benchPropsStage } from '../src/rig/benchPropsStage.js';
import { rigFile, withRigEdits, rigFileText, readRigFile, RIG_EDIT_KEYS } from '../src/rig/rigFiles.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';

const CRATE = JSON.parse(fs.readFileSync(new URL('../public/library/objects/props/containers/crate/entry.json', import.meta.url), 'utf8'));
const near = (a, b, e = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) < e);
const sub = (a, b) => a.map((v, i) => v - b[i]);

// (his hands through a pick-up: low by the crate at 1 s, lifted to his chest by 2 s, still at 3 s)
const handsAt = (t) => {
  const u = Math.max(0, Math.min(1, t - 1));
  const y = 0.45 + 0.75 * u, z = 0.55 - 0.25 * u;
  return { L: [0.31, y, z], R: [-0.31, y, z] };
};
const carrier = (bone, t) => (bone === 'hands' ? handsFrame(handsAt(t).L, handsAt(t).R) : null);

function pickUp() {
  let D = { id: 'human', animations: [{ id: 'lift', name: 'Lift', length: 3 }] };
  D = addBenchProp(D, { object: CRATE.id, label: CRATE.name, shape: CRATE.shape });
  const id = D.benchProps[0].id;
  D = keyProp(D, 'lift', id, 0, { at: [0, 0, 0.55], rot: [0, 0, 0] });
  D = propEvent(D, 'lift', id, { t: 1, type: 'grab', bone: 'hands' });
  D = propEvent(D, 'lift', id, { t: 2.5, type: 'release' });
  return { D, id };
}

test('FEAT-316: ＋ Add object: a library crate on the bench, its grip points on its sides', () => {
  const { D, id } = pickUp();
  assert.equal(D.benchProps.length, 1);
  assert.equal(D.benchProps[0].object, 'props/containers/crate');
  const g = defaultGrips(CRATE.shape);
  assert.ok(g.L[0] > 0 && g.R[0] < 0, 'the left grip on his left (+x), the right on his right');
  assert.ok(Math.abs(g.L[1] - CRATE.shape.size[1] * BP.gripHeight) < 1e-3);
  assert.deepEqual(propTrack(D, 'lift', id).events.map((e) => e.type), ['grab', 'release']);
  let E = D;
  for (let i = 1; i < BP.max; i++) E = addBenchProp(E, { object: CRATE.id });
  assert.throws(() => addBenchProp(E, { object: CRATE.id }), /At most/);
  assert.equal(removeBenchProp(D, id).benchProps.length, 0);
});

test('FEAT-316: a pick-up clip: the crate keyed on the floor, then it follows the hands between grab and release, then stays', () => {
  const { D, id } = pickUp();
  const before = propPose(D, 'lift', id, 0.5, carrier);
  assert.ok(near(before.at, [0, 0, 0.55]), 'on the floor, as keyed');
  assert.equal(before.held, null);
  const grabbed = propPose(D, 'lift', id, 1, carrier);
  const off = sub(grabbed.at, carrier('hands', 1).p);
  for (const t of [1.25, 1.5, 2, 2.4]) {
    const P = propPose(D, 'lift', id, t, carrier);
    assert.equal(P.held, 'hands', `held at ${t}`);
    assert.ok(near(sub(P.at, carrier('hands', t).p), off), `it follows the hands at ${t} s`);
  }
  assert.ok(propPose(D, 'lift', id, 2, carrier).at[1] > 0.7, 'lifted');
  const let_go = propPose(D, 'lift', id, 2.5, carrier);
  const after = propPose(D, 'lift', id, 3, carrier);
  assert.equal(after.held, null);
  assert.ok(near(after.at, let_go.at), 'left where it was released');
  // (the hands' IK targets on its grip points: reaching from BP.reach s before the grab, full while held)
  assert.equal(gripTargets(D, 'lift', id, 1 - BP.reach - 0.01, carrier), null, 'not yet');
  const half = gripTargets(D, 'lift', id, 1 - BP.reach / 2, carrier);
  assert.ok(Math.abs(half.w - 0.5) < 1e-3, 'reaching');
  const held = gripTargets(D, 'lift', id, 1.5, carrier);
  assert.equal(held.w, 1);
  const P = propPose(D, 'lift', id, 1.5, carrier);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...P.at), new THREE.Quaternion(...P.q), new THREE.Vector3(1, 1, 1));
  assert.ok(near(held.L, new THREE.Vector3(...D.benchProps[0].grip.L).applyMatrix4(m).toArray()), 'the left hand on its left grip');
  assert.ok(held.L[0] > held.R[0]);
  assert.equal(gripTargets(D, 'lift', id, 2.5 + BP.reach + 0.01, carrier), null, 'let go');
});

test('FEAT-316: saved in the rig file (its props and their keys and grabs) and read again', () => {
  assert.ok(RIG_EDIT_KEYS.includes('benchProps') && RIG_EDIT_KEYS.includes('propTracks'));
  const { D, id } = pickUp();
  const F = withRigEdits(rigFile('human'), { human: D });
  const back = readRigFile(rigFileText(F)).rigs.human;
  assert.deepEqual(back.benchProps, D.benchProps);
  assert.deepEqual(propTrack(back, 'lift', id), propTrack(D, 'lift', id));
});

test('FEAT-316: the workbench: ＋ Add object, ◆ Key, ✊ Grab, ✋ Release at the transport’s time; the stage told', () => {
  installFakeDom();
  const dock = document.createElement('div');
  document.body.append(dock);
  const told = [];
  const P = mountRigWorkbenchPanel({
    dock, storage: { m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { this.m.set(k, v); } }, itemId: 'human', kindOf: () => 'human',
    libraryObjects: () => [{ id: CRATE.id, name: CRATE.name }], objectName: () => CRATE.name, objectShape: () => CRATE.shape,
    onProps: (def) => told.push(def.benchProps?.length ?? 0),
  });
  P.setItem('human', 'human');
  P.addAnimation({ name: 'Lift', length: 3 });
  // (WP-RIGLAYOUT: Objects with it, the sub navigation's 📦 Objects pane)
  P.openPane('objects');
  const byAttr = (k, v) => P.paneEl('objects').querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
  assert.ok(byAttr('data-id', 'wbPropAdd'), '＋ Add object');
  const p = P.addProp(CRATE.id);
  assert.equal(p.label, 'Wooden crate');
  assert.ok(byAttr('data-prop', p.id), 'its row');
  const anim = P.propAnim();
  P.setTransport({ anim, t: 0, playing: false });
  P.keyPropAt(p.id, { at: [0, 0, 0.55], rot: [0, 0, 0] });
  P.setTransport({ t: 1 });
  P.propGrab(p.id, 'hands');
  P.setTransport({ t: 2.5 });
  P.propRelease(p.id);
  const T = propTrack(P.curRig(), anim, p.id);
  assert.deepEqual(T.keys.map((k) => k.t), [0]);
  assert.deepEqual(T.events.map((e) => [e.type, e.t]), [['grab', 1], ['release', 2.5]]);
  assert.ok(told.at(-1) === 1, 'the stage told');
  assert.ok(byAttr('data-prop-track', p.id), 'its keys and events listed');
});

test('FEAT-316: on the stage: the crate drawn beside him, on his hands while held', async () => {
  const { D, id } = pickUp();
  const scene = new THREE.Scene();
  const S = benchPropsStage({ scene, load: async () => new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6)) });
  S.set(D);
  await new Promise((r) => setTimeout(r, 0));
  const group = new THREE.Group();
  group.position.set(3, 0, 0);
  const bones = { handL: new THREE.Object3D(), handR: new THREE.Object3D() };
  group.add(bones.handL, bones.handR);
  scene.add(group);
  const fig = { group, bones };
  const poseAt = (t) => {
    const H = handsAt(t);
    bones.handL.position.set(...H.L);
    bones.handR.position.set(...H.R);
    group.updateMatrixWorld(true);
  };
  const h = S.holders.get(id);
  assert.ok(h.group.children.filter((c) => !c.userData.benchGrip).length === 1, 'its model loaded (beside its grip balls)');
  for (const t of [0, 0.5, 1, 1.5, 2]) {
    poseAt(t);
    S.step({ def: D, anim: 'lift', t, fig });
  }
  const p = new THREE.Vector3().setFromMatrixPosition(h.group.matrix);
  const mid = bones.handL.getWorldPosition(new THREE.Vector3()).add(bones.handR.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
  const off = new THREE.Vector3(...propPose(D, 'lift', id, 1, carrier).at).sub(new THREE.Vector3(...carrier('hands', 1).p));
  assert.ok(p.distanceTo(mid.add(off)) < 1e-3, 'with his hands, in his frame (the world)');
  assert.ok(near(S.now(id).at, propPose(D, 'lift', id, 2, carrier).at));
  S.set({ benchProps: [] });
  assert.equal(S.holders.size, 0, 'gone when taken off');
});
