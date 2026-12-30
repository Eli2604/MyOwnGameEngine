// FEAT-316, WP-BENCHOBJ: the objects on the Rig's bench, next: a man's pick-up, carry and put-down played in the world
// on a placed crate; the gizmo moving an object and its grip points on the stage; the grip points edited; a person's own
// pick-up clip keyed with it; the grab's moment read from his clip without playing it through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { BP, addBenchProp, keyProp, propEvent, propPose, handsFrame, defaultGrips } from '../src/rig/benchProps.js';
import { ownClipCarrier, sampledCarrier, firstCarrier, grabMoment } from '../src/rig/benchClips.js';
import { benchPlaysFor, benchAnchor, startBenchPlay, stepBenchPlay, benchPlayPose, putDownPlace } from '../src/rig/benchPlay.js';
import { startObjectPlay, stepWorldBenchPlays, benchPlayable } from '../src/rig/benchPlayWorld.js';
import { benchPropsStage } from '../src/rig/benchPropsStage.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';

const CRATE = JSON.parse(fs.readFileSync(new URL('../public/library/objects/props/containers/crate/entry.json', import.meta.url), 'utf8'));
const near = (a, b, e = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) < e);

// (his hands through a pick-up: low by the crate at 1 s, lifted to his chest by 2 s)
const handsAt = (t) => {
  const u = Math.max(0, Math.min(1, t - 1));
  return { L: [0.31, 0.45 + 0.75 * u, 0.55 - 0.25 * u], R: [-0.31, 0.45 + 0.75 * u, 0.55 - 0.25 * u] };
};
const carrier = (bone, t) => (bone === 'hands' ? handsFrame(handsAt(t).L, handsAt(t).R) : null);

function pickUp() {
  let D = { id: 'human', animations: [{ id: 'lift', name: 'Lift', length: 3, target: 'agent', clip: 'pickup' }] };
  D = addBenchProp(D, { object: CRATE.id, label: CRATE.name, shape: CRATE.shape });
  const id = D.benchProps[0].id;
  D = keyProp(D, 'lift', id, 0, { at: [0, 0, 0.55], rot: [0, 0, 0] });
  D = propEvent(D, 'lift', id, { t: 1, type: 'grab', bone: 'hands' });
  D = propEvent(D, 'lift', id, { t: 2.5, type: 'release' });
  return { D, id };
}
// (a person's own clip: his hands pinned by keys in his figure's frame, down to the crate's sides at half way)
const OWN = { id: 'c_lift', name: 'myLift', label: 'My lift', length: 2, loop: false, ik: {
  handL: { keys: [[0, 0.3, 1.0, 0.1, 1], [0.5, 0.29, 0.36, 0.55, 1], [1, 0.25, 1.1, 0.3, 1]] },
  handR: { keys: [[0, -0.3, 1.0, 0.1, 1], [0.5, -0.29, 0.36, 0.55, 1], [1, -0.25, 1.1, 0.3, 1]] } } };

test('WP-BENCHOBJ: his own clip read for the grab: his hands where its keys put them, the grab at its moment', () => {
  const c = ownClipCarrier(OWN);
  assert.ok(near(c('handL', 1).p, [0.29, 0.36, 0.55]), 'his left hand at half way, as keyed (no playing through)');
  assert.ok(near(c('hands', 1).p, [0, 0.36, 0.55]), 'between his hands');
  assert.equal(ownClipCarrier({ id: 'c_x', length: 1, ik: {} }), null, 'no hands pinned: nothing to read');
  let D = { id: 'human', animations: [{ id: 'mine', name: 'Mine', length: 2, target: 'agent', clip: 'c_lift' }] };
  D = addBenchProp(D, { object: CRATE.id, shape: CRATE.shape });
  const id = D.benchProps[0].id;
  D = keyProp(D, 'mine', id, 0, { at: [0, 0, 0.55], rot: [0, 0, 0] });
  const g = grabMoment(D, 'mine', id, c);
  assert.ok(Math.abs(g.t - 1) < BP.sampleStep + 1e-6, `his hands nearest its grips at half way (${g.t} s)`);
  assert.ok(g.d < BP.reachTol, `near enough to grab (${g.d} m)`);
  assert.equal(firstCarrier(() => null, c)('handR', 1).p[0], -0.29);
});

test('WP-BENCHOBJ: any clip sampled on a copy of his skeleton: his bones untouched', () => {
  const root = new THREE.Bone(); root.name = 'Root';
  const hand = new THREE.Bone(); hand.name = 'L_Hand';
  root.add(hand);
  const clip = new THREE.AnimationClip('lift', 2, [new THREE.VectorKeyframeTrack('L_Hand.position', [0, 2], [0, 1, 0, 0, 0.4, 0.6])]);
  const base = new THREE.Matrix4().makeTranslation(0, 0.1, 0);
  const S = sampledCarrier(root, clip, { bones: { handL: 'L_Hand' }, base });
  assert.ok(near(S('handL', 1).p, [0, 0.8, 0.3]), 'half way, in the item\'s frame');
  assert.ok(near(S('handL', 2).p, [0, 0.5, 0.6]));
  assert.ok(near(hand.position.toArray(), [0, 0, 0]), 'his own bone not moved');
});

test('WP-BENCHOBJ: played in the world: he stands where the clip meets the placed crate, carries it, puts it down', () => {
  const { D, id } = pickUp();
  const plays = benchPlaysFor(CRATE.id, [D, { id: 'other', benchProps: [] }]);
  assert.equal(plays.length, 1);
  assert.equal(plays[0].clip, 'pickup');
  // (the crate placed at (10, 0, 5), turned 90°)
  const yaw = Math.PI / 2;
  const A = benchAnchor(D, 'lift', id, { at: [10, 0, 5], yaw });
  assert.ok(Math.abs(A.yaw - yaw) < 1e-4, 'he faces as the crate is turned (keyed unturned)');
  assert.ok(near(A.p, [10 - 0.55, 0, 5]), 'stood 0.55 m behind it, as on the bench');
  const play = startBenchPlay({ def: D, anim: 'lift', prop: id, at: [10, 0, 5], yaw });
  assert.ok(near(benchPlayPose(play, carrier).at, [10, 0, 5]), 'at the start: on the placed crate');
  stepBenchPlay(play, 2);
  const held = benchPlayPose(play, carrier);
  assert.equal(held.held, 'hands');
  assert.ok(held.at[1] > 0.7, 'lifted, in the world');
  assert.equal(stepBenchPlay(play, 5), true, 'through');
  const P = putDownPlace(play, carrier);
  assert.ok(Math.abs(P.rot - 90) < 0.01, 'left turned as he holds it');
});

test('WP-BENCHOBJ: the world: the placed crate lifted out, put back where it is left; the man on his clip', () => {
  const { D } = pickUp();
  const w = { time: 0, objectTree: [{ rec: { type: 'imported', params: { id: CRATE.id }, x: 10, z: 5, rotation: 0 } }, { rec: { type: 'imported', params: { id: 'props/other' } } }], origins: [[10, 0, 5], [0, 0, 0]] };
  assert.deepEqual(benchPlayable(w, null, [D]).map((c) => c.k), [0]);
  const lifted = [], put = [];
  const m = { id: 'a1', p: [8, 0, 8], yaw: 0, anim: 'idle' };
  const play = startObjectPlay(w, m, { rigs: [D], lift: (W, ks) => lifted.push(...ks) });
  assert.deepEqual(lifted, [0], 'the placed crate taken out (drawn in his hands meanwhile)');
  assert.ok(near(m.p, [10, 0, 5 - 0.55]), 'he stands behind it');
  assert.equal(m.anim, 'pickup', 'on his clip');
  assert.equal(m.benchPlay, play);
  assert.throws(() => startObjectPlay(w, m, { rigs: [D], lift: () => {} }), /already/);
  play.last = { at: [10.2, 0.4, 5.1], q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4).toArray() };
  stepWorldBenchPlays(w, 1, { put: (W, a) => (put.push(a), 7) });
  assert.equal(put.length, 0, 'not through yet');
  stepWorldBenchPlays(w, 3, { put: (W, a) => (put.push(a), 7) });
  assert.equal(put.length, 1);
  assert.equal(put[0].spawnObject, CRATE.id);
  assert.deepEqual(put[0].at, [10.2, 5.1], 'put down where it was left (on what is under it)');
  assert.ok(Math.abs(put[0].rot - 45) < 0.01);
  assert.equal(m.benchPlay, null);
  assert.equal(m.anim, 'idle', 'his clip off');
  assert.equal(w.benchPlays.length, 0);
  assert.ok(w.events.some((e) => e.type === 'benchPlayDone' && e.index === 7));
});

test('WP-BENCHOBJ: the gizmo on the stage: the object moved and its grip point moved, read back in their frames', async () => {
  const { D, id } = pickUp();
  const scene = new THREE.Scene();
  const S = benchPropsStage({ scene, load: async () => new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6)) });
  S.set(D);
  await new Promise((r) => setTimeout(r, 0));
  const group = new THREE.Group();
  group.position.set(3, 0, 0);
  scene.add(group);
  const fig = { group, bones: {} };
  S.step({ def: D, anim: 'lift', t: 0, fig });
  const h = S.handle(id, 'move');
  assert.ok(near(h.position.toArray(), [3, 0, 0.55]), 'the handle on the object');
  S.setDragging(true);
  h.position.set(3.2, 0, 0.9);
  h.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  S.step({ def: D, anim: 'lift', t: 0, fig });
  assert.ok(near(new THREE.Vector3().setFromMatrixPosition(S.holders.get(id).group.matrix).toArray(), [3.2, 0, 0.9]), 'it follows the handle while dragged');
  const v = S.handleValue();
  assert.ok(near(v.at, [0.2, 0, 0.9]) && Math.abs(v.rot[1] - 90) < 0.01, 'read back in his frame');
  S.setDragging(false);
  S.letGo();
  // (a grip point: its ball moved, read in the object's own frame)
  S.step({ def: D, anim: 'lift', t: 0, fig });
  const g = S.handle(id, 'L');
  assert.ok(S.holders.get(id).balls.L.visible, 'its grip balls shown');
  S.setDragging(true);
  g.position.add(new THREE.Vector3(0, 0.1, 0));
  S.step({ def: D, anim: 'lift', t: 0, fig });
  const gv = S.handleValue();
  assert.equal(gv.mode, 'L');
  assert.ok(near(gv.grip, [D.benchProps[0].grip.L[0], D.benchProps[0].grip.L[1] + 0.1, D.benchProps[0].grip.L[2]]), 'its own frame');
  // (his clip read for the carriers: before the live bones)
  S.letGo();
  S.step({ def: D, anim: 'lift', t: 0, fig, clipCarrier: (b) => (b === 'hands' ? { p: [9, 9, 9], q: [0, 0, 0, 1] } : null) });
  assert.deepEqual(S.carrier('hands', 5).p, [9, 9, 9], 'his clip read where the clip has not been played through');
  S.dispose();
});

test('WP-BENCHOBJ: the workbench: moved by the gizmo, grips edited, his own clip picked, ✊ at his reach', () => {
  installFakeDom();
  const dock = document.createElement('div');
  document.body.append(dock);
  const gizmo = [];
  const P = mountRigWorkbenchPanel({
    dock, storage: { m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { this.m.set(k, v); } }, itemId: 'human', kindOf: () => 'human',
    libraryObjects: () => [{ id: CRATE.id, name: CRATE.name }], objectName: () => CRATE.name, objectShape: () => CRATE.shape,
    onProps: () => {}, onPropGizmo: (id, mode) => gizmo.push([id, mode]),
    ownClips: () => [{ id: OWN.id, label: OWN.label, length: OWN.length }],
    clipCarrier: (anim) => (P.curRig().animations.find((a) => a.id === anim)?.clip === OWN.id ? ownClipCarrier(OWN, 2) : null),
  });
  P.setItem('human', 'human');
  P.addAnimation({ name: 'Lift', length: 3 });
  // (WP-RIGLAYOUT: Objects with it, the sub navigation's 📦 Objects pane)
  P.openPane('objects');
  const byAttr = (k, v) => P.paneEl('objects').querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
  const p = P.addProp(CRATE.id);
  const anim = P.propAnim();
  // (moved with nothing keyed: put there; keyed: keyed at the transport's time)
  P.propMoved(p.id, { at: [0.1, 0, 0.6], rot: [0, 30, 0] });
  assert.deepEqual(P.benchProps()[0].at, [0.1, 0, 0.6]);
  P.setTransport({ anim, t: 0, playing: false });
  P.keyPropAt(p.id, { at: [0, 0, 0.55], rot: [0, 0, 0] });
  P.setTransport({ t: 0.5 });
  P.propMoved(p.id, { at: [0, 0, 0.6], rot: [0, 0, 0] });
  assert.deepEqual(P.curRig().propTracks[anim][p.id].keys.map((k) => k.t), [0, 0.5], 'keyed where it was moved to');
  P.unkeyPropAt(p.id, 0.5);
  byAttr('data-id', 'wbPropMove').click();
  byAttr('data-id', 'wbGripL').click();
  assert.deepEqual(gizmo, [[p.id, 'move'], [p.id, 'L']], 'the stage\'s gizmo asked for');
  // (the grips: edited, reset to its sides)
  P.setGrip(p.id, 'L', [0.2, 0.3, 0.05]);
  assert.deepEqual(P.benchProps()[0].grip.L, [0.2, 0.3, 0.05]);
  assert.ok(byAttr('data-prop-grips', p.id), 'its grips row');
  P.resetGrips(p.id);
  assert.deepEqual(P.benchProps()[0].grip, defaultGrips(CRATE.shape));
  // (his own clip: the objects' clip plays it, its length his)
  assert.ok(byAttr('data-id', 'wbPropClip'), 'his clips to pick');
  P.propClip(OWN.id);
  const a = P.curRig().animations.find((x) => x.id === anim);
  assert.equal(a.clip, OWN.id);
  assert.equal(a.target, 'agent');
  assert.equal(a.length, 2);
  // (the grab at the moment his clip brings his hands to it: read from his clip)
  const g = P.grabAtReach(p.id);
  assert.ok(Math.abs(g.t - 1) <= BP.sampleStep + 1e-6, `at his reach (${g.t} s)`);
  assert.deepEqual(P.curRig().propTracks[anim][p.id].events.map((e) => e.type), ['grab']);
  assert.equal(P.transport.t, g.t);
  const pose = propPose(P.curRig(), anim, p.id, 1.5, ownClipCarrier(OWN, 2));
  assert.equal(pose.held, 'hands', 'held from there');
});
