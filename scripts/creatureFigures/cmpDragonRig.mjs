// FEAT-208 (PLAN3 HM): the dragon's wings and legs on bones (the membrane a skin on a bone a ray, the legs' parts on
// their IK's bones) against the parts placed and the membrane written each frame (render/dragon.js at REV): a bronze
// dragon on the ground and a koi one in the air, 24 poses each (as cmpDragonSkin.mjs). Prints the worst difference of
// every world vertex by material, the membrane's apart (its slotted tips apart: their place between the two rays is the
// open wing's), the membrane's normals' angle (mean and 95th percentile), pose()'s time old and new and the meshes.
//   REV=<commit> node scripts/creatureFigures/cmpDragonRig.mjs
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? 'HEAD';
const O = await oldModule(REV, 'src/render/dragon.js');
const N = await repo('src/render/dragon.js');
const { createSimulation } = await repo('src/sim/createSimulation.js');
const PAL = { back: '#1d3830', flank: '#7d6d3e', belly: '#ddd6bd', fin: '#4f3a22', ray: '#1e140a', iris: ['#ffe06a', '#d88a14', '#5a2a04'] };
const KINDS = ['skin', 'body', 'fin', 'mouth', 'tooth', 'claw', 'horn', 'tongue', 'eye'];
const mats = () => ({ pal: PAL, ...Object.fromEntries(KINDS.map((k) => [k, new THREE.MeshBasicMaterial({ name: k })])) });
const renderer = (M) => {
  const R = new M.DragonRenderer(new THREE.Group(), null);
  R.mats = { bronze: mats(), koi: mats() };
  for (const m of Object.values(R.mats)) m.body.userData.glow = { value: 0 };
  R.stainTex = new THREE.Texture();
  return R;
};
const ro = renderer(O), rn = renderer(N);
const sim = createSimulation({
  world: { size: [120, 3, 120], h: 0.4, ground: 'soil' },
  objects: [{ type: 'dragon', params: { start: 'ground' }, x: 40, z: 60, rotation: 90 }, { type: 'dragon', params: { start: 'fly', colours: 'koi', length: 8.6 }, x: 80, z: 60, rotation: 0 }],
  noFire: true,
});
const w = sim.world;
w.dragons[0].colours = 'bronze';
w.dragons[1].colours = 'koi';
const v = new THREE.Vector3(), nv = new THREE.Vector3();
const dump = (R) => {
  const out = {};
  R.scene.updateMatrixWorld(true);
  R.scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const P = o.geometry.attributes.position, W = (out[[o.material].flat()[0].name] ??= []);
    for (let i = 0; i < P.count; i++) {
      if (o.isSkinnedMesh) o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      else v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
      W.push(v.x, v.y, v.z);
    }
  });
  return out;
};
/** A skinned vertex's normal as the shader turns it (the weighed bones' 3 × 3 on its normal). */
const skinNormal = (m, i, out) => {
  const g = m.geometry, I = g.attributes.skinIndex, Wt = g.attributes.skinWeight, n0 = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i);
  out.set(0, 0, 0);
  const sk = m.skeleton, M = new THREE.Matrix4();
  for (let s = 0; s < 4; s++) {
    const wt = Wt.getComponent(i, s);
    if (!wt) continue;
    M.multiplyMatrices(sk.bones[I.getComponent(i, s)].matrixWorld, sk.boneInverses[I.getComponent(i, s)]);
    const e = M.elements;
    const x = n0.x, y = n0.y, z = n0.z;
    out.x += wt * (e[0] * x + e[4] * y + e[8] * z);
    out.y += wt * (e[1] * x + e[5] * y + e[9] * z);
    out.z += wt * (e[2] * x + e[6] * y + e[10] * z);
  }
  return out.normalize();
};
const worst = {}, memb = { all: 0, slot: 0 }, ang = [], angAir = [];
for (let step = 0; step < 24; step++) {
  for (let i = 0; i < 10; i++) {
    w.time += 0.05;
    sim.dragonAI.step(0.05);
  }
  if (step === 8) w.dragons[0].breathT = 1;
  ro.update(w, w.time, 0.5);
  rn.update(w, w.time, 0.5);
  const A = dump(ro), B = dump(rn);
  for (const k of Object.keys(A)) {
    if (A[k].length !== B[k]?.length) throw new Error(`step ${step}: ${k} ${A[k].length / 3} vs ${B[k]?.length / 3} vertices`);
    let e = 0;
    for (let i = 0; i < A[k].length; i += 3) e = Math.max(e, Math.hypot(A[k][i] - B[k][i], A[k][i + 1] - B[k][i + 1], A[k][i + 2] - B[k][i + 2]));
    worst[k] = Math.max(worst[k] ?? 0, e);
  }
  // the membrane, vertex by vertex (its slotted tips apart), and its normals
  for (let n = 0; n < 2; n++)
    for (let s = 0; s < 2; s++) {
      const Wo = ro.figures[n].wings[s], Wn = rn.figures[n].wings[s], NR = Wo.rays.length;
      const Po = Wo.geo.attributes.position, No = Wo.geo.attributes.normal;
      for (let i = 0; i < Po.count; i++) {
        const p = Math.floor(i / 15), r = Math.floor((i % 15) / 3), c = i % 3;
        v.fromBufferAttribute(Po, i).applyMatrix4(Wo.skin.matrixWorld);
        Wn.skin.getVertexPosition(i, nv).applyMatrix4(Wn.skin.matrixWorld);
        const e = v.distanceTo(nv), slot = p < NR - 1 && p >= NR - 6 && r / 4 > 0.55 && c > 0;
        if (slot) memb.slot = Math.max(memb.slot, e);
        else memb.all = Math.max(memb.all, e);
        const a = new THREE.Vector3().fromBufferAttribute(No, i), b = skinNormal(Wn.skin, i, new THREE.Vector3());
        if (a.lengthSq() > 0.5) (n ? angAir : ang).push(Math.acos(Math.min(1, Math.abs(a.dot(b)))) * (a.dot(b) < 0 ? -1 : 1));
      }
    }
}
const time = (R) => {
  const f = R.figures[0], d = w.dragons[0];
  for (let i = 0; i < 200; i++) R.pose(f, d, w, w.time, 1 / 60);
  const t0 = performance.now();
  for (let i = 0; i < 2000; i++) R.pose(f, d, w, w.time, 1 / 60);
  return ((performance.now() - t0) / 2000) * 1000;
};
const draws = (R) => { let n = 0; R.scene.traverse((o) => o.isMesh && n++); return n; };
const deg = (x) => ((x * 180) / Math.PI).toFixed(1);
const A2 = ang.map(Math.abs).sort((a, b) => a - b);
console.log('dragon rig against', REV, 'over 24 poses of 2 dragons: worst m by material', Object.fromEntries(Object.entries(worst).map(([k, e]) => [k, +e.toExponential(2)])));
console.log('membrane: worst m', memb.all.toExponential(2), '| its slotted tips', memb.slot.toExponential(2), '| normals° mean', deg(A2.reduce((a, b) => a + b, 0) / A2.length), 'p95', deg(A2[Math.floor(A2.length * 0.95)]), 'flipped', ang.filter((x) => x < 0).length, 'of', ang.length);
console.log('pose() µs a call (no flames): old', [time(ro), time(ro), time(ro)].map((x) => x.toFixed(1)).join(' '), '| new', [time(rn), time(rn), time(rn)].map((x) => x.toFixed(1)).join(' '));
console.log('meshes (draws before culling): old', draws(ro), '| new', draws(rn));
const B2 = angAir.map(Math.abs).sort((a, b) => a - b);
console.log('membrane normals° by dragon: on the ground mean', deg(A2.reduce((a, b) => a + b, 0) / A2.length), 'p95', deg(A2[Math.floor(A2.length * 0.95)]), 'flipped', ang.filter((x) => x < 0).length, '| in the air mean', deg(B2.reduce((a, b) => a + b, 0) / B2.length), 'p95', deg(B2[Math.floor(B2.length * 0.95)]), 'flipped', angAir.filter((x) => x < 0).length);
