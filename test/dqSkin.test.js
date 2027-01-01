// FEAT-494 WP-SKINNING: the figure's volume-keeping skinning (operator/dqSkin.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SKINNING, DQ_MAGIC, dqRoom, figureJoints, writeSkinState, skinPoint, skinMatrix, dqSkinPatch, DQ_PARS } from '../src/operator/dqSkin.js';

// a two-bone limb along x: bone a at the origin, bone b (the joint) at x = 1
function limb() {
  const a = new THREE.Bone(), b = new THREE.Bone(), c = new THREE.Bone();
  a.name = 'a', b.name = 'b', c.name = 'c';
  b.position.x = 1, c.position.x = 1;
  a.add(b), b.add(c);
  a.updateMatrixWorld(true);
  const skel = new THREE.Skeleton([a, b, c]);
  skel.update();
  dqRoom(skel, 1);
  return skel;
}
const LINEAR = (skel) => writeSkinState(skel, [], 0);
const DQ = (skel, J = []) => writeSkinState(skel, J, 1);
function pose(skel, q) {
  skel.bones[1].quaternion.copy(q);
  skel.bones[0].updateMatrixWorld(true);
  skel.update();
}
const ring = (x, r = 0.05, n = 32) => Array.from({ length: n }, (_, i) => [x, r * Math.cos((i / n) * Math.PI * 2), r * Math.sin((i / n) * Math.PI * 2)]);
const IDX = [0, 1, 0, 0], HALF = [0.5, 0.5, 0, 0];
const lbs = (bm, idx, w, p) => {
  const o = [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    if (!(w[k] > 0)) continue;
    const m = idx[k] * 16;
    for (let r = 0; r < 3; r++) o[r] += w[k] * (bm[m + r] * p[0] + bm[m + 4 + r] * p[1] + bm[m + 8 + r] * p[2] + bm[m + 12 + r]);
  }
  return o;
};
// the radius about the line through the joint along dir
const radius = (p, dir = new THREE.Vector3(1, 0, 0), at = new THREE.Vector3(1, 0, 0)) => {
  const v = new THREE.Vector3(...p).sub(at);
  return v.sub(dir.clone().multiplyScalar(v.dot(dir))).length();
};

test('the state sits after the bones in the bone texture, marked', () => {
  const skel = limb();
  DQ(skel);
  const bm = skel.boneMatrices, T = bm.length / 4;
  assert.equal(bm[(T - 1) * 4 + 3], DQ_MAGIC);
  assert.ok(T >= skel.bones.length * 4 + 4);
  assert.equal(skel.boneTexture.image.data, bm);
});

test('a cylinder twisted 180° keeps its radius mid-way (linear collapses)', () => {
  const skel = limb();
  pose(skel, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.999));
  const pts = ring(1);
  LINEAR(skel);
  const rl = Math.min(...pts.map((p) => radius(skinPoint(skel.boneMatrices, IDX, HALF, p, null))));
  assert.ok(rl < 0.005, 'linear collapses: ' + rl);
  // pure dual quaternion at the wrist (its rules' blend 1): the whole radius
  const save = SKINNING.blend;
  SKINNING.blend = 1;
  DQ(skel);
  const rd = Math.min(...pts.map((p) => radius(skinPoint(skel.boneMatrices, IDX, HALF, p, null))));
  SKINNING.blend = save;
  assert.ok(rd > 0.9 * 0.05, 'dq keeps it: ' + rd);
  // the rules' blend still keeps most of it
  DQ(skel);
  const rb = Math.min(...pts.map((p) => radius(skinPoint(skel.boneMatrices, IDX, HALF, p, null))));
  assert.ok(rb > SKINNING.blend * 0.9 * 0.05, 'the blend: ' + rb);
});

test('a 90° elbow keeps its cross-section within 10 %', () => {
  const skel = limb();
  pose(skel, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
  const area = (P) => {
    // (the ring's polygon area in its own best plane: |Σ p_i × p_i+1| / 2 about its centre)
    const c = P.reduce((s, p) => s.add(new THREE.Vector3(...p)), new THREE.Vector3()).divideScalar(P.length);
    const A = new THREE.Vector3();
    P.forEach((p, i) => A.add(new THREE.Vector3(...p).sub(c).cross(new THREE.Vector3(...P[(i + 1) % P.length]).sub(c))));
    return A.length() / 2;
  };
  const rest = area(ring(1));
  LINEAR(skel);
  const aL = area(ring(1).map((p) => skinPoint(skel.boneMatrices, IDX, HALF, p, null)));
  DQ(skel);
  const aD = area(ring(1).map((p) => skinPoint(skel.boneMatrices, IDX, HALF, p, null)));
  assert.ok(aL / rest < 0.75, 'linear pinches: ' + aL / rest);
  assert.ok(Math.abs(aD / rest - 1) < 0.1, 'kept: ' + aD / rest);
});

test('antipodal quaternions do not flip the surface', () => {
  const skel = limb();
  // bone a turned 170°, bone b 190° about x (b's world: a's × its local 20°): the blend a 180° turn, not a collapse
  skel.bones[0].quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (170 / 180) * Math.PI);
  pose(skel, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (20 / 180) * Math.PI));
  const save = SKINNING.blend;
  SKINNING.blend = 1;
  DQ(skel);
  for (const p of ring(1)) {
    const s = skinPoint(skel.boneMatrices, IDX, HALF, p, null);
    assert.ok(Math.abs(radius(s) - 0.05) < 1e-4);
    // (the 180° turn: y and z negated)
    assert.ok(Math.abs(s[1] + p[1]) < 1e-3 && Math.abs(s[2] + p[2]) < 1e-3, JSON.stringify([p, s]));
  }
  SKINNING.blend = save;
});

test('off: identical to linear, to the bit; one bone: identical whatever the switch', () => {
  const skel = limb();
  pose(skel, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, -0.4, 1.1)));
  LINEAR(skel);
  for (const p of ring(1.2)) assert.deepEqual(skinPoint(skel.boneMatrices, IDX, [0.3, 0.7, 0, 0], p, [0, 1, 0]), lbs(skel.boneMatrices, IDX, [0.3, 0.7, 0, 0], p));
  DQ(skel);
  for (const p of ring(1.2)) {
    const a = skinPoint(skel.boneMatrices, [1, 0, 0, 0], [1, 0, 0, 0], p, null), b = lbs(skel.boneMatrices, [1, 0, 0, 0], [1, 0, 0, 0], p);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-6);
  }
});

test('a scaled bone: exact for one bone (its stretch before the turn)', () => {
  const skel = limb();
  skel.bones[1].scale.set(1.3, 0.8, 1.1);
  pose(skel, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.5, -0.2)));
  DQ(skel);
  for (const p of ring(1.5)) {
    const a = skinPoint(skel.boneMatrices, [1, 0, 0, 0], [1, 0, 0, 0], p, null), b = lbs(skel.boneMatrices, [1, 0, 0, 0], [1, 0, 0, 0], p);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-5, `${a} ${b}`);
  }
});

test('the corrective: the crease drawn in, the point kept, nothing straight or off', () => {
  const skel = limb();
  const J = figureJoints(skel, { elbowT: ['elbow', 'a', 'b', 'c'] });
  assert.equal(J.length, 1);
  pose(skel, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.6));
  const plain = (p) => {
    const s = SKINNING.joints.elbow, keep = { ...s };
    Object.assign(s, { inner: 0, outer: 0 });
    DQ(skel, J);
    const r = skinPoint(skel.boneMatrices, IDX, HALF, p, null);
    Object.assign(s, keep);
    return r;
  };
  // (bending toward +y: the inner side's normal +y, the outer -y)
  const pin = [1, 0.05, 0], pout = [1, -0.05, 0];
  DQ(skel, J);
  const inn = skinPoint(skel.boneMatrices, IDX, HALF, pin, [0, 1, 0]), out = skinPoint(skel.boneMatrices, IDX, HALF, pout, [0, -1, 0]);
  const elbow = new THREE.Vector3(1, 0, 0);
  assert.ok(new THREE.Vector3(...inn).distanceTo(elbow) < new THREE.Vector3(...plain(pin)).distanceTo(elbow), 'the crease drawn in');
  assert.ok(new THREE.Vector3(...out).distanceTo(elbow) > new THREE.Vector3(...plain(pout)).distanceTo(elbow), 'the point kept');
  // straight: nothing
  pose(skel, new THREE.Quaternion());
  DQ(skel, J);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(skinPoint(skel.boneMatrices, IDX, HALF, pin, [0, 1, 0])[i] - pin[i]) < 1e-9);
});

test('CPU skinning lands on the drawn surface: getVertexPosition and the hit matrix agree within a millimetre', () => {
  const skel = limb();
  const P = ring(1).concat(ring(0.8), ring(1.3));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap((p) => new THREE.Vector3(0, p[1], p[2]).normalize().toArray()), 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(P.flatMap(() => IDX), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(P.flatMap((p) => { const t = Math.min(1, Math.max(0, p[0] - 0.5)); return [1 - t, t, 0, 0]; }), 4));
  const m = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  m.add(skel.bones[0]);
  m.bind(skel, new THREE.Matrix4());
  pose(skel, new THREE.Quaternion().setFromEuler(new THREE.Euler(2.5, 0, 1.2)));
  const J = figureJoints(skel, { elbowT: ['elbow', 'a', 'b', 'c'] });
  DQ(skel, J);
  const v = new THREE.Vector3();
  for (let i = 0; i < P.length; i++) {
    m.getVertexPosition(i, v);
    const idx = [0, 1, 2, 3].map((k) => g.attributes.skinIndex.getComponent(i, k)), w = [0, 1, 2, 3].map((k) => g.attributes.skinWeight.getComponent(i, k));
    const n = [g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i)];
    const s = skinPoint(skel.boneMatrices, idx, w, P[i], n);
    assert.ok(v.distanceTo(new THREE.Vector3(...s)) < 1e-3);
    // the hit's matrix (no corrective): the same point but the corrective's few mm
    const M = new THREE.Matrix4().fromArray(Array.from(skinMatrix(skel.boneMatrices, idx, w)));
    const h = new THREE.Vector3(...P[i]).applyMatrix4(M), s0 = skinPoint(skel.boneMatrices, idx, w, P[i], null);
    assert.ok(h.distanceTo(new THREE.Vector3(...s0)) < 1e-5);
  }
  // linear: three's own
  LINEAR(skel);
  m.getVertexPosition(5, v);
  const l = lbs(skel.boneMatrices, [0, 1, 0, 0], [0.5, 0.5, 0, 0], P[5]);
  assert.ok(v.distanceTo(new THREE.Vector3(...l)) < 1e-6);
});

test('the shader text: three\'s chunks kept (the velocity finds them), the blend round them', () => {
  const sh = { vertexShader: THREE.ShaderLib.physical.vertexShader };
  dqSkinPatch(sh);
  const v = sh.vertexShader;
  for (const inc of ['skinning_pars_vertex', 'skinbase_vertex', 'skinnormal_vertex', 'skinning_vertex']) assert.ok(v.includes(`#include <${inc}>`), inc);
  const at = (s) => v.indexOf(s);
  assert.ok(at('#include <skinbase_vertex>') < at('DqS dqS=dqBlend'));
  assert.ok(at('vec3 dqN0=objectNormal') < at('#include <skinnormal_vertex>'));
  assert.ok(at('transformed+=dqS.off') < at('#include <skinning_vertex>') && at('#include <skinning_vertex>') < at('/*dqSkinPost*/'));
  assert.ok(!/vel/i.test(v), 'nothing of the velocity without its hook');
  assert.ok(DQ_PARS.includes(String(DQ_MAGIC)));
  // the depth programs (no skinnormal outside the displacement map) patch too
  const d = { vertexShader: THREE.ShaderLib.depth.vertexShader };
  dqSkinPatch(d);
  assert.ok(d.vertexShader.includes('dqBlend('));
  // a missing anchor throws, not silently linear
  assert.throws(() => dqSkinPatch({ vertexShader: 'void main(){}' }));
});

test('the velocity pass skins last frame the same way, at the marks', async () => {
  const { inlineVelocity } = await import('../src/render/velocity.js');
  const sh = { vertexShader: THREE.ShaderLib.physical.vertexShader };
  dqSkinPatch(sh);
  // (three's includes resolved as the renderer hands them on)
  const src = sh.vertexShader.replace(/#include <(\w+)>/g, (m, k) => THREE.ShaderChunk[k] ?? m);
  const out = inlineVelocity(src);
  const at = (t) => out.indexOf(t);
  assert.ok(at('vec3 dqV0') > 0 && at('vec3 dqV0') < at('velPrevBone( skinIndex.x ) * velSkinV'));
  assert.ok(at('DqS dqQ') > at('transformed=mix(transformed'));
  assert.ok(!out.includes('/*dqSkinPre*/') && !out.includes('/*dqSkinPost*/'));
});

test('the operator\'s joints all found on his skeleton', async () => {
  const { BONES } = await import('../src/operator/rig.js').catch(() => ({}));
  if (!BONES) return;
  const skel = new THREE.Skeleton(BONES.map(([n]) => Object.assign(new THREE.Bone(), { name: n })));
  assert.equal(figureJoints(skel).length, Object.keys(SKINNING.figure).length);
});

test('on the figure: his skeleton carries the state, the close and near rungs on (WebGPU too), the far one linear', async () => {
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { RUNG, rungAllows } = await import('../src/render/people.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  fig.update(1 / 60);
  fig.skel.update();
  const bm = () => fig.skel.boneMatrices, hdr = () => bm()[bm().length - 4];
  assert.equal(bm()[bm().length - 1], DQ_MAGIC);
  fig.bones.foreArmR.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.4);
  fig.bones.handR.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 2.6);
  fig.group.updateMatrixWorld(true);
  // (a vertex blended between the forearm and the hand (the wrist), else the upper arm and the forearm (the elbow))
  let body = null, vi = -1;
  for (const [p, c] of [[7, 8], [6, 7]])
    for (const [m, k] of fig.lod) {
      if (k !== 'person' || vi >= 0 || !m.geometry.attributes.skinIndex) continue;
      const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      for (let i = 0; i < si.count && vi < 0; i++) {
        const b = [0, 1, 2, 3].map((k) => si.getComponent(i, k)), w = [0, 1, 2, 3].map((k) => sw.getComponent(i, k));
        const a = b.indexOf(p), h = b.indexOf(c);
        if (a >= 0 && h >= 0 && w[a] > 0.25 && w[h] > 0.25) (vi = i), (body = m);
      }
    }
  assert.ok(vi >= 0, 'a wrist or elbow vertex');
  const at = () => body.getVertexPosition(vi, new THREE.Vector3());
  for (const [rung, on] of [[RUNG.NEAR, 1], [RUNG.CLOSE, 1], [RUNG.FIGURE, 0]]) {
    fig.rung = rung;
    fig.rungAllows = rungAllows(rung, { skin: 2, dq: 1 });
    fig.skel.update();
    assert.equal(hdr(), on, `rung ${rung}`);
  }
  // (the vertex's own skeleton updated too, as the renderer does each: since WP-SCRIPTRUN4 (wristShare) the first wrist vertex
  // is the bare hands' mesh's, on the close rung's digit skeleton (figureDetail.js), not his own)
  const upd = () => (fig.skel.update(), body.skeleton !== fig.skel && body.skeleton.update());
  fig.rung = RUNG.FIGURE;
  fig.rungAllows = rungAllows(RUNG.FIGURE, { skin: 2, dq: 1 });
  upd();
  const lin = at();
  fig.rung = RUNG.NEAR;
  fig.rungAllows = rungAllows(RUNG.NEAR, { skin: 2, dq: 1 });
  upd();
  const dq = at();
  assert.ok(lin.distanceTo(dq) > 1e-4, 'the twisted wrist drawn otherwise: ' + lin.distanceTo(dq));
  // (the tier off: linear)
  fig.rungAllows = rungAllows(RUNG.NEAR, { skin: 2, dq: 0 });
  fig.skel.update();
  assert.equal(hdr(), 0);
  // (drawn by a WebGPU renderer: the same, its TSL skinning the port, render/tslSkinDQ.js; WP-DQGPU)
  fig.rungAllows = rungAllows(RUNG.NEAR, { skin: 2, dq: 1 });
  fig.skinGpu = true;
  fig.skel.update();
  assert.equal(hdr(), 1);
});
