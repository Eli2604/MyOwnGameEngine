import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { createSimulation } = await import('../src/sim/createSimulation.js');
const { DragonRenderer } = await import('../src/render/dragon.js');
const BC = await import('../src/rig/beastClips.js');

// FEAT-208 (PLAN3 HM): the dragon's wings and legs on bones (the membrane a skin on a bone a ray, the legs' parts on the
// bones their IK sets), and clips by keys over the trail's spine (layered, added) and over the wingbeat by its phase
// (scripts/creatureFigures/cmpDragonRig.mjs compares the whole figure with the parts placed each frame).

const KINDS = ['skin', 'body', 'fin', 'mouth', 'tooth', 'claw', 'horn', 'tongue', 'eye'];
const PAL = { back: '#1d3830', flank: '#7d6d3e', belly: '#ddd6bd', fin: '#4f3a22', ray: '#1e140a', iris: ['#ffe06a', '#d88a14', '#5a2a04'] };
const stage = (start = 'ground') => {
  const sim = createSimulation({ world: { size: [60, 3, 60], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: { start }, x: 30, z: 30, rotation: 90 }], noFire: true });
  const w = sim.world, d = w.dragons[0];
  d.colours = 'bronze';
  const R = new DragonRenderer(new THREE.Group(), null);
  R.mats = { bronze: { pal: PAL, ...Object.fromEntries(KINDS.map((k) => [k, new THREE.MeshBasicMaterial({ name: k })])) } };
  R.mats.bronze.body.userData.glow = { value: 0 };
  R.stainTex = new THREE.Texture();
  for (let i = 0; i < 40; i++) (w.time += 0.05), sim.dragonAI.step(0.05);
  R.update(w, w.time, 0.5);
  return { sim, w, d, R, f: R.figures[0] };
};
const at = (o, v = new THREE.Vector3()) => v.setFromMatrixPosition(o.matrixWorld);

test('the wings skinned on a bone a ray, the legs on the bones their IK sets', () => {
  const { R, f } = stage('fly');
  R.scene.updateMatrixWorld(true);
  for (const W of f.wings) {
    assert.ok(W.skin.isSkinnedMesh, 'the membrane skinned');
    assert.equal(W.rayB.length, W.rays.length, 'a bone a ray');
    assert.equal(W.skin.geometry.attributes.position.usage, THREE.StaticDrawUsage, 'not written each frame');
    // its vertices on the rays (the first column): at (t, t², 0) in the ray's bone
    W.skin.skeleton.update();
    const v = new THREE.Vector3(), want = new THREE.Vector3();
    let worst = 0;
    for (let p = 0; p < W.rays.length - 1; p++)
      for (let r = 0; r < 5; r++) {
        const t = r / 4, e = W.rayB[p].matrixWorld.elements;
        want.set(e[12] + e[0] * t + e[4] * t * t, e[13] + e[1] * t + e[5] * t * t, e[14] + e[2] * t + e[6] * t * t);
        W.skin.getVertexPosition(p * 15 + r * 3, v).applyMatrix4(W.skin.matrixWorld);
        worst = Math.max(worst, v.distanceTo(want));
      }
    assert.ok(worst < 1e-5, `the skin on the rays (${worst} m off)`);
    for (const b of W.arm) assert.ok(b.matrixAutoUpdate && b.isBone, 'the arm keyable');
  }
  for (const L of f.legs) {
    assert.ok(L.skin.length && L.skin.every((m) => m.isSkinnedMesh), 'its parts skinned');
    assert.ok(L.thigh.parent === L.hip && L.foot.parent === L.shin, 'a chain');
    // the thigh's bone from the hip to the knee, as long as its segment (the IK's)
    assert.ok(Math.abs(at(L.hip).distanceTo(at(L.knee)) - L.a) < 1e-6);
  }
});

test('a clip added over the trail’s spine swings it; the front feet stay planted (IK on top)', () => {
  const { w, d, R, f } = stage('ground');
  BC._resetClipCache();
  store.clear();
  // the tail's bones turned by keys: a sway added over the trail's pose
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.05);
  const keyed = (a) => Object.fromEntries(Object.keys(f.rig.b).filter((n) => /^spine\d+$/.test(n) && +n.slice(5) > f.hub).map((n) => [n, new THREE.Quaternion().slerp(q, a).toArray()]));
  BC.saveClip('species:dragon', { id: 'rest', len: 1, loop: true, sync: 'time', blend: 'add', keys: [{ t: 0, q: keyed(0) }, { t: 0.5, q: keyed(1) }] });
  f.act = null;
  R.pose(f, d, w, 0, 1 / 60);
  const tail0 = at(f.bones.at(-1)).clone(), feet0 = f.legs.map((L) => at(L.foot).clone());
  f.act = 'rest';
  R.pose(f, d, w, 0.5, 1 / 60);
  const tail1 = at(f.bones.at(-1)).clone();
  assert.ok(tail1.distanceTo(tail0) > 0.3, `the tail swung by the keys (${tail1.distanceTo(tail0).toFixed(2)} m)`);
  f.legs.forEach((L, i) => L.front && assert.ok(at(L.foot).distanceTo(feet0[i]) < 1e-6, 'a front foot stays planted'));
  // the frames the legs and wings hang from follow the bones
  const hind = f.frames[d.iHip * 2], e = f.bones[d.iHip * 2].userData.R.elements;
  assert.ok(Math.hypot(hind.p.x - e[12], hind.p.y - e[13], hind.p.z - e[14]) < 1e-9);
  f.act = null;
  store.clear();
  BC._resetClipCache();
});

test('a wingbeat clip plays by the wingbeat’s phase: the same pose at the same phase, whatever the time', () => {
  const { w, d, R, f } = stage('fly');
  BC._resetClipCache();
  store.clear();
  const W = f.wings[0], q = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a).toArray();
  BC.saveClip('species:dragon', { id: 'wingbeat', len: 1, loop: true, blend: 'add', keys: [{ t: 0, q: { wingL0: q(0) } }, { t: 0.5, q: { wingL0: q(0.6) } }] });
  const tipAt = (phase, time) => {
    d.flapPhase = phase;
    R.pose(f, d, w, time, 1 / 60);
    return at(W.arm[2]).clone();
  };
  const a = tipAt(0.3, 1), b = tipAt(0.3, 7.77);
  assert.ok(a.distanceTo(b) < 1e-9, 'by the phase, not the time');
  store.clear();
  BC._resetClipCache();
  const c = tipAt(0.3, 1);
  assert.ok(a.distanceTo(c) > 0.05, `the keys turn the arm (${a.distanceTo(c).toFixed(3)} m)`);
});
