// FEAT-208 (PLAN3 HM): the dragon's skin on its spine's bones against the tube rebuilt each frame (render/dragon.js at
// REV, the commit before): a bronze dragon on the ground and a koi one in the air, stepped by the sim through 24 poses
// (as cmpDragon.mjs); at each pose every mesh's every world vertex (a skinned one's as the GPU places it:
// SkinnedMesh.getVertexPosition) side by side. Prints the worst difference per part (the body, the fins, the rest),
// and poseBody's time old and new (µs a call).
//   REV=<commit> node scripts/creatureFigures/cmpDragonSkin.mjs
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
const v = new THREE.Vector3();
/** Every mesh's world vertices, by its material's name (a skinned one's skinned). */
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
const worst = {};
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
}
const time = (R) => {
  const f = R.figures[0], d = w.dragons[0];
  for (let i = 0; i < 200; i++) R.poseBody(f, d);
  const t0 = performance.now();
  for (let i = 0; i < 4000; i++) R.poseBody(f, d);
  return ((performance.now() - t0) / 4000) * 1000;
};
const draws = (R) => { let n = 0; R.scene.traverse((o) => o.isMesh && n++); return n; };
console.log('dragon (skinned) against', REV, 'over 24 poses of 2 dragons: worst m by part', Object.fromEntries(Object.entries(worst).map(([k, e]) => [k, +e.toExponential(2)])));
console.log('poseBody µs a call: old', [time(ro), time(ro), time(ro)].map((x) => x.toFixed(1)).join(' '), '| new', [time(rn), time(rn), time(rn)].map((x) => x.toFixed(1)).join(' '));
console.log('meshes (draws before culling): old', draws(ro), '| new', draws(rn));
