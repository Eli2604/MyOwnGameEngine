// A person from a picture (FEAT-166): the operator's bones fitted to a mesh (objects/humanFit.js), its joints from the
// photo lifted onto it, its skin by bone segments, the Rig's clips retargeted onto it (render/fittedPerson.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { fitHuman, facingOf, liftPhoto, humanWeights, humanSummary, normalizeHuman, toHumanFrame, personHeight, restTurns, fromTo, depthAt, turnY, HUMAN_BONES, HUMAN_PARENT, HUMAN_CLIPS, PHOTO_LM } from '../src/objects/humanFit.js';
import { normalizeRig, rigBoneList, rigWeights, RIG_CLIPS, describeRig } from '../src/objects/rigFit.js';
import { normalizeEntry } from '../src/models/modelLibrary.js';
import { rigTargetForEntry, rigListLabel } from '../src/rig/objects.js';
import { subjectBox, normalizePhotoPose, wholeBody } from '../src/objects/photoPose.js';
import { personPose, opOf, boneFrameMatrix } from '../src/render/fittedPerson.js';
import { readGlb } from '../src/objects/glb.js';

/** Points on a capsule's surface from a to b, radius r (rings of 16, every 1.5 cm), plus its caps. */
function capsule(out, a, b, r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const L = d.length();
  d.normalize();
  const u = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(d).normalize() : new THREE.Vector3(1, 0, 0).cross(d).normalize();
  const v = d.clone().cross(u);
  const rings = Math.max(2, Math.ceil(L / 0.015));
  for (let i = 0; i <= rings; i++) {
    const c = A.clone().addScaledVector(d, (L * i) / rings);
    for (let j = 0; j < 16; j++) {
      const t = (j / 16) * Math.PI * 2;
      out.push(...c.clone().addScaledVector(u, r * Math.cos(t)).addScaledVector(v, r * Math.sin(t)).toArray());
    }
  }
  for (const [c, s] of [[A, -1], [B, 1]]) for (let j = 0; j < 8; j++) out.push(...c.clone().addScaledVector(d, s * r * 0.7).addScaledVector(u, 0.6 * r * Math.cos(j)).addScaledVector(v, 0.6 * r * Math.sin(j)).toArray());
}

/**
 * A person 1.8 m tall facing +z (its left +x): arms 'down' (hanging a little out), 'T' (out level) or 'A' (45° down).
 * → { pos, J (its joints as built) }.
 */
function person(arms = 'down') {
  const out = [];
  const J = {
    hips: [0, 0.98, 0], chest: [0, 1.3, 0], neck: [0, 1.5, 0], head: [0, 1.62, 0.01],
    thighL: [0.1, 0.95, 0], shinL: [0.11, 0.52, 0.02], footL: [0.12, 0.09, 0], toeL: [0.12, 0.02, 0.18],
  };
  const sh = [0.2, 1.43, 0];
  const dir = arms === 'T' ? [1, 0, 0] : arms === 'A' ? [Math.SQRT1_2, -Math.SQRT1_2, 0] : [0.12, -1, 0];
  const n = Math.hypot(...dir);
  const at = (d) => sh.map((v, k) => v + (dir[k] / n) * d);
  Object.assign(J, { upperArmL: sh, foreArmL: at(0.29), handL: at(0.56), handTipL: at(0.74) });
  for (const k of Object.keys(J)) if (/L$/.test(k)) J[k.slice(0, -1) + 'R'] = [-J[k][0], J[k][1], J[k][2]];
  capsule(out, [0, 0.9, 0], [0, 1.45, 0], 0.15); // trunk
  capsule(out, J.neck, [0, 1.58, 0], 0.05);
  capsule(out, [0, 1.6, 0.01], [0, 1.7, 0.01], 0.1); // head
  for (const s of ['L', 'R']) {
    capsule(out, J['upperArm' + s], J['foreArm' + s], 0.045);
    capsule(out, J['foreArm' + s], J['hand' + s], 0.038);
    capsule(out, J['hand' + s], J['handTip' + s], 0.03);
    capsule(out, J['thigh' + s], J['shin' + s], 0.07);
    capsule(out, J['shin' + s], J['foot' + s], 0.05);
    capsule(out, [J['foot' + s][0], 0.05, -0.04], [J['foot' + s][0], 0.04, 0.18], 0.04);
  }
  return { pos: Float32Array.from(out), J };
}
const near = (a, b, tol, what) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < tol, `${what}: ${a.map((v) => v.toFixed(3))} vs ${b.map((v) => v.toFixed(3))}`);

test('a standing person: which way it looks (its shoulders across, its toes ahead), turned any way', () => {
  const { pos } = person('down');
  assert.equal(facingOf(pos), '+z');
  assert.equal(facingOf(turnY(pos, Math.PI)), '-z');
  // (turnY by -π/2 takes +z to +x: makeRotationY's)
  assert.equal(facingOf(turnY(pos, Math.PI / 2)), '+x');
  assert.equal(facingOf(turnY(pos, -Math.PI / 2)), '-x');
});

test('the fit from its shape alone: legs, trunk and arms (hanging, out level, half way) where the mesh has them', () => {
  for (const arms of ['down', 'T', 'A']) {
    const { pos, J } = person(arms);
    const rig = fitHuman(pos);
    assert.equal(rig.kind, 'human');
    assert.equal(rig.forward, '+z');
    assert.equal(rig.from, 'shape');
    assert.ok(Math.abs(rig.height - 1.77) < 0.02, `height ${rig.height}`);
    for (const b of HUMAN_BONES) assert.ok(rig.bones[b].every(Number.isFinite), b);
    near(rig.bones.shinL, J.shinL, 0.08, `${arms}: left knee`);
    near(rig.bones.shinR, J.shinR, 0.08, `${arms}: right knee`);
    near(rig.bones.footL, J.footL, 0.08, `${arms}: left ankle`);
    near(rig.ends.handTipL, J.handTipL, 0.12, `${arms}: left fingertips`);
    near(rig.ends.handTipR, J.handTipR, 0.12, `${arms}: right fingertips`);
    near(rig.bones.handL, J.handL, 0.14, `${arms}: left wrist`);
    assert.ok(rig.bones.upperArmL[0] > 0 && rig.bones.upperArmR[0] < 0, 'its left is +x');
    assert.ok(rig.bones.chest[1] > rig.bones.spine[1] && rig.bones.spine[1] > rig.bones.hips[1] && rig.bones.head[1] > rig.bones.neck[1], 'the trunk goes up');
  }
});

test('the fit of one turned, smaller (a TRELLIS shell: 1 unit tall, looking along -x): made 1.75 m, looking its way', () => {
  const { pos, J } = person('T');
  const small = turnY(pos, Math.PI / 2 + Math.PI).map((v) => v / 1.8);
  for (let k = 1; k < small.length; k += 3) small[k] += 0.3; // (lifted off the ground: its floor kept)
  assert.equal(personHeight(small), 1.75);
  const rig = fitHuman(small, { height: personHeight(small) });
  assert.equal(rig.forward, '-x');
  assert.ok(Math.abs(rig.height - 1.75) < 0.02);
  assert.ok(Math.abs(rig.floor - 0.3) < 0.01, `floor ${rig.floor}`);
  near(rig.ends.handTipL, J.handTipL.map((v) => (v * 1.75) / 1.8), 0.12, 'its fingertips, scaled');
  // (its vertices in the bones' frame as the fit read them: its feet on the ground)
  const P = toHumanFrame(small, rig);
  let y0 = Infinity;
  for (let k = 1; k < P.length; k += 3) y0 = Math.min(y0, P[k]);
  assert.ok(Math.abs(y0) < 1e-3);
  // (the figure's matrix does the same: render/fittedPerson.js)
  const M = boneFrameMatrix(rig);
  const v = new THREE.Vector3(small[0], small[1], small[2]).applyMatrix4(M);
  near(v.toArray(), [P[0], P[1], P[2]], 1e-4, 'its matrix and toHumanFrame agree');
});

/** The photo of it from the front (an orthographic camera, 1000 × 800 px, the person 0.8 of its height): its landmarks. */
function photoOf(J, o = {}) {
  const asp = 1000 / 800, k = 0.8 / 1.8, top = 0.1, cx = 0.5 * asp;
  // (a person facing the camera: its left on the image's right)
  const px = (p) => ({ x: (cx + p[0] * k) / asp, y: top + (1.8 - p[1]) * k, visibility: 0.99 });
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.01 }));
  const set = (name, p) => (lm[PHOTO_LM[name]] = px(p));
  for (const s of ['L', 'R']) {
    set('shoulder' + s, J['upperArm' + s]);
    set('elbow' + s, J['foreArm' + s]);
    set('wrist' + s, J['hand' + s]);
    set('index' + s, J['handTip' + s].map((v, i) => J['hand' + s][i] + (v - J['hand' + s][i]) * 0.66));
    set('pinky' + s, J['handTip' + s].map((v, i) => J['hand' + s][i] + (v - J['hand' + s][i]) * 0.66));
    set('hip' + s, J['thigh' + s]);
    set('knee' + s, J['shin' + s]);
    set('ankle' + s, J['foot' + s]);
    set('toe' + s, J['toe' + s]);
    set('ear' + s, [J.head[0] + (s === 'L' ? 0.07 : -0.07), J.head[1] + 0.03, 0]);
  }
  if (o.swap) for (const n of Object.keys(PHOTO_LM)) if (/L$/.test(n)) [lm[PHOTO_LM[n]], lm[PHOTO_LM[n.slice(0, -1) + 'R']]] = [lm[PHOTO_LM[n.slice(0, -1) + 'R']], lm[PHOTO_LM[n]]];
  if (o.hide) for (const n of o.hide) lm[PHOTO_LM[n]].visibility = 0.1;
  // (its bounds in the image: the mesh's front view, 0..1)
  return { lm, box: [(cx - 0.8 * k) / asp, top, (cx + 0.8 * k) / asp, top + 1.8 * k], aspect: asp };
}

test('the joints from the photo, lifted onto the mesh by its front view and its depth there', () => {
  const { pos, J } = person('A');
  // (the box: the subject's real bounds, measured as subjectBox would from its matte)
  let x0 = Infinity, x1 = -Infinity;
  for (let k = 0; k < pos.length; k += 3) (x0 = Math.min(x0, pos[k])), (x1 = Math.max(x1, pos[k]));
  const photo = photoOf(J);
  const k = 0.8 / 1.8, asp = 1000 / 800;
  photo.box[0] = (0.5 * asp + x0 * k) / asp;
  photo.box[2] = (0.5 * asp + x1 * k) / asp;
  // (the photo's mesh height is the mesh's own: 1.8 tall from y = 0, as fitHuman sets it)
  const L = liftPhoto(pos, photo);
  assert.ok(L && L.seen >= 20, 'its landmarks seen');
  for (const n of ['upperArmL', 'foreArmL', 'handL', 'foreArmR', 'shinL', 'shinR', 'thighL']) near(L.joints[n], J[n], 0.04, `lifted ${n}`);
  const rig = fitHuman(pos, { photo });
  assert.equal(rig.from, 'photo');
  assert.ok(rig.photo, 'its photo kept on its rig');
  near(rig.bones.foreArmL, J.foreArmL, 0.04, 'the elbow from the photo');
  near(rig.bones.shinR, J.shinR, 0.04, 'the knee from the photo');
  // (labelled the wrong way round: its left is still +x)
  const swapped = fitHuman(pos, { photo: photoOf(J, { swap: true }) });
  near(swapped.bones.foreArmL, J.foreArmL, 0.06, 'its left elbow, the labels swapped');
  // (an elbow not seen: the other side's, mirrored)
  const hid = fitHuman(pos, { photo: photoOf(J, { hide: ['elbowR'] }) });
  near(hid.bones.foreArmR, J.foreArmR, 0.06, 'the right elbow, mirrored from the left');
  // (no person in it: its shape's fit)
  assert.equal(fitHuman(pos, { photo: { lm: [], box: [0, 0, 1, 1] } }).from, 'shape');
  // (a pose kept made whole; a whole body seen)
  const kept = normalizePhotoPose(photo);
  assert.equal(kept.lm.length, 33);
  assert.ok(wholeBody(kept));
  assert.equal(wholeBody(normalizePhotoPose(photoOf(J, { hide: ['kneeL', 'ankleL'] }))), false);
});

test("the depth of a column: an arm held in front of the body is the arm's", () => {
  const P = Float32Array.from([0, 1, 0.3, 0, 1, 0.24, 0, 1, 0.1, 0, 1, -0.2]);
  assert.ok(Math.abs(depthAt(P, 0, 1, 0.01) - 0.05) < 1e-6, 'all of it: its middle');
  assert.ok(Math.abs(depthAt(P, 0, 1, 0.01, 0.08) - 0.26) < 1e-6, 'a limb\'s thickness from the front');
  assert.ok(Number.isNaN(depthAt(P, 1, 1, 0.01)), 'nothing there');
});

test('its skin by bone segments: an arm against the body goes with the arm, the body beside it with the body; legs apart', () => {
  const { pos, J } = person('down');
  const rig = fitHuman(pos);
  const W = humanWeights(pos, rig);
  const n = pos.length / 3;
  for (let k = 0; k < n; k++) {
    const s = W.weight[k * 4] + W.weight[k * 4 + 1] + W.weight[k * 4 + 2] + W.weight[k * 4 + 3];
    assert.ok(Math.abs(s - 1) < 1e-4, 'its weights sum to 1');
  }
  const top = (x, y, z) => {
    let best = 0, bd = Infinity;
    for (let k = 0; k < n; k++) {
      const d = (pos[k * 3] - x) ** 2 + (pos[k * 3 + 1] - y) ** 2 + (pos[k * 3 + 2] - z) ** 2;
      if (d < bd) (bd = d), (best = k);
    }
    return HUMAN_BONES[W.index[best * 4]];
  };
  assert.match(top(J.foreArmL[0] + 0.04, J.foreArmL[1] - 0.1, 0), /ArmL$/, 'the outside of the left forearm');
  assert.match(top(-0.15, 1.15, 0), /^(spine|hips|chest)$/, "the body's side under the right arm");
  assert.equal(top(J.shinL[0], 0.3, 0.05), 'shinL', 'the left shin');
  assert.equal(top(J.shinR[0], 0.3, 0.05), 'shinR', 'the right shin');
  assert.equal(top(0, 1.66, 0.1), 'head', 'its face');
  const share = humanSummary(W);
  assert.ok(share.arms > 0.15 && share.legs > 0.2 && share.trunk > 0.1 && share.head > 0.02, JSON.stringify(share));
  // (rigFit's rigWeights hands a person's to it)
  assert.deepEqual(Array.from(rigWeights(pos, rig).index.slice(0, 40)), Array.from(W.index.slice(0, 40)));
});

test("a person's rig in the library: kept whole by its entry, its bones listed, its clips, the Rig opens it on its stand-in", () => {
  const { pos } = person('T');
  const rig = fitHuman(pos);
  const R = normalizeRig(rig);
  assert.equal(R.kind, 'human');
  assert.equal(normalizeHuman({ ...rig, bones: { ...rig.bones, handL: [0, 1] } }), null, 'a bone missing: none');
  const list = rigBoneList(R);
  assert.deepEqual(list.map((b) => b.name), HUMAN_BONES);
  for (const b of list) if (b.parent) assert.ok(list.findIndex((q) => q.name === b.parent) < list.indexOf(b), 'parents first');
  assert.ok(RIG_CLIPS.human.walk && RIG_CLIPS.human.stand, 'its clips');
  assert.match(describeRig(R), /person/);
  const E = normalizeEntry({ id: 'imported/person', name: 'Person', rig });
  assert.equal(E.rig.kind, 'human');
  assert.equal(E.motion?.rig?.kind, 'human');
  const T = rigTargetForEntry(E);
  assert.equal(T.standIn.kind, 'rigged');
  assert.equal(T.standIn.rigged.kind, 'human');
  assert.equal(rigListLabel(E), 'rigged as a person');
});

test('the photo pose: the subject\'s bounds from its matte', () => {
  const w = 10, h = 8, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 2; y < 6; y++) for (let x = 3; x < 5; x++) data[(y * w + x) * 4 + 3] = 255;
  assert.deepEqual(subjectBox({ data, w, h }), [0.3, 0.25, 0.5, 0.75]);
  assert.deepEqual(subjectBox({ data: new Uint8ClampedArray(w * h * 4), w, h }), [0, 0, 1, 1]);
});

/** Its joints' world places (its bones' frame) for local turns q and the hips' place: forward kinematics. */
function fk(rig, q, hips) {
  const W = {}, P = {};
  for (const n of HUMAN_BONES) {
    const par = HUMAN_PARENT[n];
    const off = par ? new THREE.Vector3(...rig.bones[n]).sub(new THREE.Vector3(...rig.bones[par])) : new THREE.Vector3(...rig.bones[n]);
    if (n === 'hips') off.copy(hips);
    W[n] = par ? W[par].clone().multiply(q[n]) : q[n].clone();
    P[n] = par ? P[par].clone().add(off.applyQuaternion(W[par])) : off;
  }
  return { W, P };
}

test("the operator's clips on it: each limb points where his points, its bones their own length, its hips as his scaled", () => {
  const { pos } = person('T');
  const rig = fitHuman(pos);
  // (the operator's skeleton, as operator/rig.js BONES has it: his arms bent on the rifle)
  const OPB = [['root', null, [0, 0, 0]], ['hips', 'root', [0, 0.97, 0]], ['spine', 'hips', [0, 1.1, 0]], ['chest', 'spine', [0, 1.28, 0]], ['neck', 'chest', [0, 1.47, 0.005]], ['head', 'neck', [0, 1.6, 0.01]],
    ['upperArmR', 'chest', [-0.215, 1.42, 0.01]], ['foreArmR', 'upperArmR', [-0.349, 1.183, 0.11]], ['handR', 'foreArmR', [-0.123, 1.202, 0.258]], ['upperArmL', 'chest', [0.215, 1.42, 0.02]], ['foreArmL', 'upperArmL', [0.272, 1.159, 0.133]], ['handL', 'foreArmL', [0.099, 1.029, 0.295]],
    ['weapon', 'chest', [-0.24, 1.37, 0.15]], ['thighR', 'hips', [-0.1, 0.95, 0]], ['shinR', 'thighR', [-0.115, 0.52, 0.045]], ['footR', 'shinR', [-0.125, 0.1, 0]], ['thighL', 'hips', [0.1, 0.95, 0]], ['shinL', 'thighL', [0.115, 0.52, 0.045]], ['footL', 'shinL', [0.125, 0.1, 0]]];
  const R = { BONES: OPB, REST: Object.fromEntries(OPB.map(([n, , p]) => [n, new THREE.Vector3(...p)])), operatorClips: () => C };
  // a clip: his right arm swung forward and up, his left thigh lifted, his hips down 10 cm
  const qa = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.1, 0.3, 0.2));
  const qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, 0, 0.1));
  const clip = new THREE.AnimationClip('test', 1, [
    new THREE.QuaternionKeyframeTrack('upperArmR.quaternion', [0, 1], [...qa.toArray(), ...qa.toArray()]),
    new THREE.QuaternionKeyframeTrack('thighL.quaternion', [0, 1], [...qt.toArray(), ...qt.toArray()]),
    new THREE.VectorKeyframeTrack('hips.position', [0, 1], [0, 0.87, 0, 0, 0.87, 0]),
  ]);
  const C = { test: clip };
  const op = opOf(R, rig);
  const P = personPose(rig, op, clip, 0.5);
  const { P: J } = fk(rig, P.q, P.hips);
  // (the operator's own, by the same forward kinematics)
  const opW = {}, opJ = {};
  for (const [n, par, p] of OPB) {
    const local = n === 'upperArmR' ? qa : n === 'thighL' ? qt : new THREE.Quaternion();
    const off = new THREE.Vector3(...p).sub(par ? R.REST[par] : new THREE.Vector3());
    if (n === 'hips') off.set(0, 0.87, 0);
    opW[n] = par ? opW[par].clone().multiply(local) : local.clone();
    opJ[n] = par ? opJ[par].clone().add(off.applyQuaternion(opW[par])) : off;
  }
  const dirOf = (A, a, b) => A[b].clone().sub(A[a]).normalize();
  for (const [a, b] of [['upperArmR', 'foreArmR'], ['foreArmR', 'handR'], ['upperArmL', 'foreArmL'], ['thighL', 'shinL'], ['shinL', 'footL'], ['thighR', 'shinR'], ['spine', 'chest']]) {
    assert.ok(dirOf(J, a, b).dot(dirOf(opJ, a, b)) > 0.999, `${a}→${b} points as his`);
    const len = Math.hypot(...rig.bones[b].map((v, i) => v - rig.bones[a][i]));
    assert.ok(Math.abs(J[b].distanceTo(J[a]) - len) < 1e-4, `${a}→${b} keeps its length`);
  }
  // (its hips down by 10 cm × its hips' height over his)
  assert.ok(Math.abs(J.hips.y - (rig.bones.hips[1] - (0.1 * rig.bones.hips[1]) / 0.97)) < 1e-4, `hips ${J.hips.y}`);
  // (restTurns: a direction onto another; the least turn)
  const q = fromTo([1, 0, 0], [0, 1, 0]);
  assert.ok(new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(...q)).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6);
  const back = fromTo([0, 0, 1], [0, 0, -1]);
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...back)).distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-6, 'opposite');
  assert.equal(Object.keys(restTurns(rig, Object.fromEntries(OPB.map(([n, , p]) => [n, p])))).length, HUMAN_BONES.length);
  assert.ok(Object.keys(HUMAN_CLIPS).every((k) => RIG_CLIPS.human[k].len > 0));
});

test('a real person-shaped mesh of the library (the pirate) fitted from its shape', () => {
  const url = new URL('../public/library/objects/creatures/humans/pirate/object.glb', import.meta.url);
  const { json, bin } = readGlb(fs.readFileSync(url));
  const out = [];
  for (const m of json.meshes)
    for (const p of m.primitives) {
      const a = json.accessors[p.attributes.POSITION], bv = json.bufferViews[a.bufferView];
      const o = bin.byteOffset + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
      out.push(...new Float32Array(bin.buffer.slice(o, o + a.count * 12)));
    }
  const pos = Float32Array.from(out);
  const rig = fitHuman(pos, { height: 1.8 });
  const B = rig.bones;
  assert.equal(rig.forward, '+z');
  assert.ok(B.head[1] > B.neck[1] && B.neck[1] > B.chest[1] && B.chest[1] > B.hips[1] && B.hips[1] > B.shinL[1] && B.shinL[1] > B.footL[1], 'standing');
  assert.ok(B.upperArmL[0] > 0.1 && B.upperArmR[0] < -0.1, 'its shoulders out');
  assert.ok(B.handL[1] < B.foreArmL[1] && B.foreArmL[1] < B.upperArmL[1], 'its arms hang');
  const share = humanSummary(humanWeights(toHumanFrame(pos, rig), rig));
  assert.ok(share.arms > 0.1 && share.legs > 0.15 && share.trunk > 0.15 && share.head > 0.05, JSON.stringify(share));
});
