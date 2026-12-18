// The dragon from its figure against its old renderer (render/dragon.js at REV): a bronze dragon on the ground and a
// koi one (k 8.6 / 9) in the air, stepped by the sim through its moves; at each pose every mesh's every world vertex,
// its colours, uv (where a map reads them), glow and triangles side by side (a tooth's as a set). Prints the worst difference (the parts' places kept to 1e-9 m, a
// part's geometry at k = 1 scaled by the dragon's k: float32's rounding), and poseBody's time old and new.
//   node scripts/creatureFigures/cmpDragon.mjs
import * as THREE from 'three';
import { repo, oldModule, compareDumps } from './lib.mjs';
const REV = process.env.REV ?? '0a7d1c00';
const O = await oldModule(REV, 'src/render/dragon.js');
const N = await repo('src/render/dragon.js');
const { createSimulation } = await repo('src/sim/createSimulation.js');
const PALS = {
  bronze: { back: '#1d3830', flank: '#7d6d3e', belly: '#ddd6bd', fin: '#4f3a22', ray: '#1e140a', iris: ['#ffe06a', '#d88a14', '#5a2a04'] },
  koi: { back: '#7c1a0a', flank: '#e27a2a', belly: '#f6ecda', fin: '#c4561e', ray: '#4a1406', iris: ['#fff0a0', '#e0a020', '#603008'] },
};
// (stand-in materials: no canvas in node; the same names for both renderers)
const KINDS = ['skin', 'body', 'fin', 'mouth', 'tooth', 'claw', 'horn', 'tongue', 'eye'];
const mats = (pal) => ({ pal, ...Object.fromEntries(KINDS.map((k) => [k, new THREE.MeshBasicMaterial({ name: k })])) });
const renderer = (M) => {
  const R = new M.DragonRenderer(new THREE.Group(), null);
  R.mats = { bronze: mats(PALS.bronze), koi: mats(PALS.koi) };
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
console.log('the dragons: k', w.dragons.map((d) => d.k).join(', '), 'modes', w.dragons.map((d) => d.mode).join(', '));
const v = new THREE.Vector3();
// the farthest any corner of one point list lies from the other's nearest (both ways)
const apart = (A, B) => {
  let e = 0;
  for (const [X, Y] of [[A, B], [B, A]])
    for (let i = 0; i < X.length; i += 3) {
      let d = Infinity;
      for (let j = 0; j < Y.length && d > 0; j += 3) d = Math.min(d, Math.hypot(X[i] - Y[j], X[i + 1] - Y[j + 1], X[i + 2] - Y[j + 2]));
      e = Math.max(e, d);
    }
  return e;
};
const dump = (R, teeth) => {
  const out = [];
  R.scene.updateMatrixWorld(true);
  R.scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const g = o.geometry, P = g.attributes.position;
    out.push(P.count, g.index?.count ?? -1, ...[o.material].flat().map((m) => KINDS.indexOf(m.name)), ...(g.index?.array ?? []));
    // (uv where a map reads them: the skin's, the body's, the fins'; a tooth's and the tongue's have none)
    const mapped = [o.material].flat().some((m) => ['skin', 'body', 'fin', 'eye'].includes(m.name));
    for (const a of ['color', mapped ? 'uv' : null, 'glow']) if (a && g.attributes[a]) out.push(...g.attributes[a].array);
    // (its groups where they choose a material: a single one's are three.js's own, unused)
    if (Array.isArray(o.material)) for (const q of g.groups) out.push(q.start, q.count, q.materialIndex);
    const W = [];
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
      W.push(v.x, v.y, v.z);
    }
    // (a tooth's flat sides: its shape triangulated by earcut, whose diagonals follow the numbers' rounding at the size;
    // the old koi's lower teeth came out short of triangles (area 7.278e-3 for the k² × 8.108e-3 = 7.404e-3 of k = 1's,
    // which the figure's keep), so a tooth's corners are set aside: compared as sets, each to the other's nearest)
    if (o.material.name === 'tooth' && !g.index) teeth.push(W);
    else out.push(...W);
  });
  return out;
};
let worst = 0, n = 0;
for (let step = 0; step < 24; step++) {
  for (let i = 0; i < 10; i++) {
    w.time += 0.05;
    sim.dragonAI.step(0.05);
  }
  if (step === 8) w.dragons[0].breathT = 1; // (breathing fire: the throat's glow)
  ro.update(w, w.time, 0.5);
  rn.update(w, w.time, 0.5);
  const tO = [], tN = [];
  worst = Math.max(worst, compareDumps(dump(ro, tO), dump(rn, tN), `step ${step}`, 1e-5));
  if (tO.length !== tN.length) throw new Error(`step ${step}: ${tO.length} teeth vs ${tN.length}`);
  tO.forEach((W, i) => {
    const e = apart(W, tN[i]);
    if (!(e <= 1e-5)) throw new Error(`step ${step}: tooth ${i} corners ${e} apart`);
    worst = Math.max(worst, e);
  });
  n++;
}
// poseBody's time: each renderer's figure posed again and again
const time = (R) => {
  const f = R.figures[0], d = w.dragons[0];
  for (let i = 0; i < 200; i++) R.poseBody(f, d);
  const t0 = performance.now();
  for (let i = 0; i < 4000; i++) R.poseBody(f, d);
  return ((performance.now() - t0) / 4000) * 1000;
};
const tO = [time(ro), time(ro), time(ro)], tN = [time(rn), time(rn), time(rn)];
console.log('dragon compared', n, 'poses of', w.dragons.length, 'dragons, worst difference', worst);
console.log('poseBody µs a call: old', tO.map((x) => x.toFixed(1)).join(' '), '| new', tN.map((x) => x.toFixed(1)).join(' '));
