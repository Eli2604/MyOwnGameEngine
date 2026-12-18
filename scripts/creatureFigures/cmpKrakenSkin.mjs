// FEAT-208 (PLAN3 HM): the kraken's arms skinned on a bone at each ring against the rings written each frame
// (render/kraken.js at REV, the commit before). The frigate's attack (?scenario=kraken, seeded) run once; at moments
// through it (trailing, rising, seizing, round her masts, crushing, dragging her down) both renderers draw the same
// kraken at each level of detail (near, mid, far) and every world vertex of its arms is compared (the skinned one's as
// the GPU places it), with the normals' angles. The difference is the old squeeze (the inside of a curl tighter than
// the arm is thick, round a mast, pressed flat): reported where it is, and the share of vertices it moved.
// Prints the update's time a frame old and new (µs, near level).
//   REV=<commit> node scripts/creatureFigures/cmpKrakenSkin.mjs
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? 'HEAD';
const O = await oldModule(REV, 'src/render/kraken.js');
const N = await repo('src/render/kraken.js');
const { diskSceneTable, cloneScene } = await repo('src/editor/sceneKeys.js');
const SCENARIOS = diskSceneTable(['kraken', 'krakenStorm']);
const { createSimulation } = await repo('src/sim/createSimulation.js');
const { seedRandom } = await repo('src/sim/rng.js');
await O.krakenModel();
await N.krakenModel();
const v = new THREE.Vector3(), nv = new THREE.Vector3();
const armsOf = (R, K) => [...R.items.values()][0];
/** The arms' world vertices and normals now (the level drawn). */
function arms(it) {
  const m = it.arms, g = m.geometry, P = g.attributes.position, Nm = g.attributes.normal;
  const pos = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3);
  if (m.isSkinnedMesh) m.skeleton.update();
  m.updateMatrixWorld(true);
  const nm = new THREE.Matrix3();
  const sk = new THREE.Matrix4();
  for (let i = 0; i < P.count; i++) {
    if (m.isSkinnedMesh) {
      // (the vertex as the shader places it: squeezed in its ring's frame by its bend where it has one, uKBend, then by its bone)
      const b = g.attributes.skinIndex.getX(i);
      sk.multiplyMatrices(m.skeleton.bones[b].matrixWorld, m.skeleton.boneInverses[b]);
      v.fromBufferAttribute(P, i);
      const B = process.env.NOBEND ? null : it.bend;
      if (B) {
        const nx = Nm.getX(i), ny = Nm.getY(i), inw = nx * B[b * 4] + ny * B[b * 4 + 1], rr = (v.x - 0.08 * nx) * nx + v.y * ny;
        if (inw > 0.05 && rr * inw > B[b * 4 + 2]) v.set(nx * (B[b * 4 + 2] / inw) + 0.08 * nx, ny * (B[b * 4 + 2] / inw), v.z);
      }
      v.applyMatrix4(sk);
      nv.fromBufferAttribute(Nm, i).transformDirection(sk);
    } else {
      v.fromBufferAttribute(P, i);
      nv.fromBufferAttribute(Nm, i);
    }
    v.applyMatrix4(m.matrixWorld).toArray(pos, i * 3);
    nv.normalize().toArray(nor, i * 3);
  }
  return { pos, nor };
}
const S = seedRandom(1);
const sim = createSimulation(cloneScene(SCENARIOS.kraken));
sim.world.eye = [-5000, 0, -5000];
const w = sim.world;
sim.step(sim.dt);
const K = w.krakens[0];
const RO = new O.KrakenRenderer(new THREE.Group()), RN = new N.KrakenRenderer(new THREE.Group());
const LV = { near: 40, mid: 300, far: 1500 };
const out = { near: [], mid: [], far: [] };
const states = new Set();
let t = 0;
const timeOf = { old: 0, new: 0, n: 0 };
for (let k = 0; k < 1500; k++) {
  sim.step(sim.dt);
  t += sim.dt;
  if (k < 60 || k % 30) continue;
  states.add(K.state);
  for (const [lv, dd] of Object.entries(LV)) {
    const cam = { x: K.p[0] + dd, y: K.p[1] + 10, z: K.p[2] };
    RO.update(w, t, sim.dt, cam, {});
    RN.update(w, t, sim.dt, cam, {});
    const io = armsOf(RO), inn = armsOf(RN);
    if (!io || !inn || io.stats.lod !== lv || inn.stats.lod !== lv) continue;
    const A = arms(io), B = arms(inn);
    if (A.pos.length !== B.pos.length) throw new Error(`${lv}: ${A.pos.length / 3} vs ${B.pos.length / 3} vertices`);
    for (let i = 0; i < A.pos.length; i += 3) {
      const d = Math.hypot(A.pos[i] - B.pos[i], A.pos[i + 1] - B.pos[i + 1], A.pos[i + 2] - B.pos[i + 2]);
      const c = A.nor[i] * B.nor[i] + A.nor[i + 1] * B.nor[i + 1] + A.nor[i + 2] * B.nor[i + 2];
      out[lv].push([d, Math.acos(Math.max(-1, Math.min(1, c))) * 57.2958, K.state]);
    }
    if (lv === 'near') {
      const time = (R) => {
        const t0 = performance.now();
        for (let i = 0; i < 50; i++) R.update(w, t, 0, cam, {});
        return ((performance.now() - t0) / 50) * 1000;
      };
      timeOf.old += time(RO) + time(RO);
      timeOf.new += time(RN) + time(RN);
      timeOf.n += 2;
    }
  }
}
S.restore();
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
for (const [lv, L] of Object.entries(out)) {
  if (!L.length) continue;
  const d = L.map((x) => x[0]).sort((a, b) => a - b), an = L.map((x) => x[1]).sort((a, b) => a - b);
  const moved = L.filter((x) => x[0] > 1e-3);
  const by = {};
  for (const x of moved) by[x[2]] = (by[x[2]] ?? 0) + 1;
  console.log(`${lv}: ${L.length} vertices compared; position mean ${(d.reduce((s, x) => s + x, 0) / d.length).toExponential(2)} m, p95 ${q(d, 0.95).toExponential(2)}, p99.9 ${q(d, 0.999).toFixed(3)}, worst ${d.at(-1).toFixed(3)} m; moved > 1 mm: ${((100 * moved.length) / L.length).toFixed(2)} % (${JSON.stringify(by)}); normals mean ${(an.reduce((s, x) => s + x, 0) / an.length).toFixed(2)}°, p99 ${q(an, 0.99).toFixed(1)}°`);
}
console.log('states sampled', [...states].join(', '));
console.log(`update (near, a kraken) µs a frame: old ${(timeOf.old / timeOf.n).toFixed(0)}, new ${(timeOf.new / timeOf.n).toFixed(0)}`);
