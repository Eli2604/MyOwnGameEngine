// FEAT-208 (PLAN3 HM): the giant spider's legs skinned on a bone a segment against its legs drawn as an InstancedMesh a
// kind of segment (render/giantSpider.js at REV, the commit before). A spider walked and hunting (seeded, as
// scripts/creatureFigures/poseGolden.mjs spiderPoses); at moments through it both renderers draw it near and far
// and every world vertex of its legs is compared (the skinned one's as the GPU places it), with its normals' angles
// (an instance's normal: by its matrix, each axis by its scale's inverse; the skinned one's the same by its bone).
// Prints the update's time a frame old and new (µs).
//   REV=<commit> node scripts/creatureFigures/cmpSpiderSkin.mjs
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? 'HEAD';
const O = await oldModule(REV, 'src/render/giantSpider.js');
const N = await repo('src/render/giantSpider.js');
const { createSimulation } = await repo('src/sim/createSimulation.js');
const { seedSim, seedRandom } = await repo('src/sim/rng.js');
const { partFigure } = await repo('src/render/partFigures.js');
partFigure(N.SPIDER_FIGURE);
seedSim(5);
seedRandom(5);
const sim = createSimulation({
  world: { size: [26, 12, 24], h: 0.25, ground: 'grass' },
  weather: { windSpeed: 0 },
  noFire: true,
  objects: [{ type: 'giantSpider', params: { cocoons: 0, lair: false, state: 'ground', seed: 3 }, x: 9.5, z: 10.2, y: 'auto' }],
});
const v = new THREE.Vector3(), n = new THREE.Vector3(), M3 = new THREE.Matrix3(), M4 = new THREE.Matrix4();
/** An instance's normal as three.js turns it: each axis of its matrix by its scale's inverse. */
const instNormal = (M, nv) => {
  const e = M.elements;
  const s = [e[0] ** 2 + e[1] ** 2 + e[2] ** 2, e[4] ** 2 + e[5] ** 2 + e[6] ** 2, e[8] ** 2 + e[9] ** 2 + e[10] ** 2];
  nv.set(nv.x / s[0], nv.y / s[1], nv.z / s[2]);
  return nv.applyMatrix3(M3.setFromMatrix4(M)).normalize();
};
/** The old legs' world vertices and normals, kind by kind, instance by instance. */
function oldLegs(it) {
  const pos = [], nor = [];
  for (const kind of ['coxa', 'femur', 'tibia', 'meta']) {
    const m = it.legs[kind], g = m.geometry, P = g.attributes.position, Nm = g.attributes.normal;
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M4);
      for (let j = 0; j < P.count; j++) {
        pos.push(...v.fromBufferAttribute(P, j).applyMatrix4(M4).toArray());
        nor.push(...instNormal(M4, n.fromBufferAttribute(Nm, j)).toArray());
      }
    }
  }
  return { pos, nor };
}
/** The new legs', in the same order: the slots of a kind, leg by leg then the palps (as the instances were written). */
function newLegs(it, slots) {
  const m = it.legs, g = m.geometry, P = g.attributes.position, Nm = g.attributes.normal, SI = g.attributes.skinIndex;
  m.skeleton.update();
  const per = new Map();
  for (let j = 0; j < P.count; j++) {
    const b = SI.getX(j);
    if (!per.has(b)) per.set(b, []);
    per.get(b).push(j);
  }
  const pos = [], nor = [];
  for (const kind of ['coxa', 'femur', 'tibia', 'meta'])
    slots.forEach((k, b) => {
      if (k !== kind) return;
      const B = m.skeleton.bones[b].matrixWorld;
      if (Math.abs(B.determinant()) < 1e-12) return; // (a segment not there)
      for (const j of per.get(b)) {
        m.getVertexPosition(j, v);
        pos.push(...v.applyMatrix4(m.matrixWorld).toArray());
        nor.push(...instNormal(B, n.fromBufferAttribute(Nm, j)).toArray());
      }
    });
  return { pos, nor };
}
const RO = new O.GiantSpiderRenderer(new THREE.Group()), RN = new N.GiantSpiderRenderer(new THREE.Group());
const rows = [];
const time = { old: 0, new: 0, n: 0 };
let worst = 0, worstN = 0, sumN = 0, cnt = 0;
for (let k = 0; k < 150; k++) {
  sim.step(sim.dt);
  const S = sim.world.giantSpiders?.[0];
  if (!S) continue;
  if (k === 2) (S.goal = [18, S.p[1], 18]), (S.state = 'hunt');
  if (k % 10) continue;
  for (const [lv, d] of [['near', 6], ['far', 80]]) {
    const eye = new THREE.Vector3(S.p[0] + d, S.p[1] + 2, S.p[2]);
    // (each timed over 20 updates; the first frame's, its shared geometry made, not counted)
    const reps = k ? 20 : 1;
    let t0 = performance.now();
    for (let r = 0; r < reps; r++) RO.update(sim.world, k * sim.dt, sim.dt, eye);
    if (k) time.old += (performance.now() - t0) / reps;
    t0 = performance.now();
    for (let r = 0; r < reps; r++) RN.update(sim.world, k * sim.dt, sim.dt, eye);
    if (k) (time.new += (performance.now() - t0) / reps), time.n++;
    const io = [...RO.items.values()][0], inn = [...RN.items.values()][0];
    inn.group.updateMatrixWorld(true);
    const A = oldLegs(io), B = newLegs(inn, N.LEG_SLOTS);
    if (A.pos.length !== B.pos.length) throw new Error(`frame ${k} ${lv}: ${A.pos.length / 3} vertices old, ${B.pos.length / 3} new`);
    let dmax = 0, amax = 0;
    for (let i = 0; i < A.pos.length; i += 3) {
      dmax = Math.max(dmax, Math.hypot(A.pos[i] - B.pos[i], A.pos[i + 1] - B.pos[i + 1], A.pos[i + 2] - B.pos[i + 2]));
      const c = Math.min(1, A.nor[i] * B.nor[i] + A.nor[i + 1] * B.nor[i + 1] + A.nor[i + 2] * B.nor[i + 2]);
      const a = Math.acos(c) * 57.2958;
      amax = Math.max(amax, a);
      sumN += a;
      cnt++;
    }
    worst = Math.max(worst, dmax);
    worstN = Math.max(worstN, amax);
    rows.push(`${k} ${S.state} ${lv}: ${A.pos.length / 3} vertices, ${(dmax * 1e6).toFixed(2)} µm, normals ${amax.toFixed(4)}° at most; calls old ${io.stats.calls} new ${inn.stats.calls}`);
  }
}
console.log(rows.join('\n'));
console.log(`legs: every vertex within ${(worst * 1e6).toFixed(2)} µm; normals ${(sumN / cnt).toFixed(5)}° mean, ${worstN.toFixed(4)}° at most`);
console.log(`update a frame (both levels, the lair none; the mean of 20 at each moment): old ${((time.old / time.n) * 1000).toFixed(0)} µs, new ${((time.new / time.n) * 1000).toFixed(0)} µs`);
