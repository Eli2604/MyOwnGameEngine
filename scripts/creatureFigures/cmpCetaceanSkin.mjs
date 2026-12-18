// FEAT-208 (PLAN3 HM): a dolphin and a whale on a spine of bones (render/cetaceans.js cetFigure, cetWave: the swimming
// wave carried by CET_BONES bones down it, a whale's pectorals on their pivots' bones) against the wave the vertex
// shader made (the cetacean material before: each vertex moved by cDyF and cDxF at its aS, a pectoral in its pivot's
// frame). Through a beat (its phase round), its amplitude, the bend into a turn and a whale's arch, every vertex of its
// near level in the world (the skinned one's as the GPU places it, the old one's as its shader did), in metres at its
// length (a bottlenose 2.6 m, a humpback 14 m). Prints the update's time.
//   node scripts/creatureFigures/cmpCetaceanSkin.mjs
import * as THREE from 'three';
import { repo } from './lib.mjs';
const C = await repo('src/render/cetaceans.js');
await C.cetaceanLook('dolphin');
await C.cetaceanLook('whale');
const v = new THREE.Vector3();
const TAU = Math.PI * 2;
const LEN = { dolphin: 2.6, whale: 14 };
const R = new C.CetaceanRenderer(new THREE.Group());
const d = { p: [0, -2, 0], yaw: 0.3, pitch: 0.1, roll: 0, len: LEN.dolphin, ph: 0, amp: 1, turnRate: 0 };
const wh = { p: [60, -6, 0], yaw: -0.4, pitch: 0, roll: 0.3, len: LEN.whale, ph: 0, mode: 'swim', arch: 0, pec: 0 };
const world = { time: 0, marine: { pods: [{ c: d.p, n: 1, members: [d] }], whales: [wh] }, splashFx: [] };
const eye = new THREE.Vector3(3, -1, 3);
R.update(world, 0, 1 / 30, eye);
/** The old shader's place of a vertex (its unit frame) of position P[j], aS S[j], by F4, under matrix M. */
const old = (P, S, j, F4, M) => {
  const [dx, dy] = C.cetWaveAt(S.getX(j), F4);
  return v.set(P.getX(j) + dx, P.getY(j) + dy, P.getZ(j)).applyMatrix4(M).clone();
};
const res = { dolphin: { worst: 0, sum: 0, n: 0 }, whale: { worst: 0, sum: 0, n: 0 } };
let ms = 0, frames = 0;
for (const amp of [0.4, 1, 1.6])
  for (const bend of [0, 0.5])
    for (const arch of [0, 1])
      for (let k = 0; k < 12; k++) {
        const ph = (k / 12) * TAU;
        Object.assign(d, { ph, amp, turnRate: -bend / 0.25 });
        Object.assign(wh, { ph, arch, mode: amp > 1.2 ? 'air' : 'swim', pec: bend });
        const t0 = performance.now();
        R.update(world, k / 30, 1 / 30, eye);
        ms += performance.now() - t0;
        frames++;
        // the dolphin (the nearest: on its skeleton)
        const D = R.near[0];
        D.root.updateMatrixWorld(true);
        D.mesh.skeleton.update();
        const F4d = [ph, amp, Math.max(-0.6, Math.min(0.6, bend)), 0];
        const Ld = C.cetaceanLookNow('dolphin').levels[0].body;
        for (let j = 0; j < Ld.attributes.position.count; j++) {
          const e = old(Ld.attributes.position, Ld.attributes.aS, j, F4d, D.root.matrixWorld).distanceTo(D.mesh.getVertexPosition(j, v).applyMatrix4(D.mesh.matrixWorld));
          const r = res.dolphin;
          (r.worst = Math.max(r.worst, e)), (r.sum += e), r.n++;
        }
        // the whale: its body, then its pectorals in their pivots' frames as they were
        const W = R.whales.get(wh);
        W.root.updateMatrixWorld(true);
        W.mesh.skeleton.update();
        const F4w = [ph, wh.mode === 'air' ? 0.3 : 0.8, 0, arch];
        const Lw = C.cetaceanLookNow('whale').levels[0];
        const parts = [[Lw.body, W.root.matrixWorld], ...W.pecs.map((P, i) => {
          const piv = new THREE.Object3D();
          piv.position.set(P.sd * 0.075, -0.055, 0.5 - 0.27);
          piv.quaternion.copy(P.piv.quaternion);
          W.root.add(piv);
          piv.updateMatrixWorld(true);
          W.root.remove(piv);
          return [Lw.pecs[i], piv.matrixWorld.clone()];
        })];
        let j0 = 0;
        for (const [g, M] of parts) {
          for (let j = 0; j < g.attributes.position.count; j++) {
            const e = old(g.attributes.position, g.attributes.aS, j, F4w, M).distanceTo(W.mesh.getVertexPosition(j0 + j, v).applyMatrix4(W.mesh.matrixWorld));
            const r = res.whale;
            (r.worst = Math.max(r.worst, e)), (r.sum += e), r.n++;
          }
          j0 += g.attributes.position.count;
        }
      }
for (const [k, r] of Object.entries(res)) console.log(`${k} (${LEN[k]} m): ${r.n} vertices compared, worst ${(r.worst * 1000).toFixed(1)} mm, mean ${((r.sum / r.n) * 1000).toFixed(2)} mm`);
console.log(`update (a dolphin skinned, a whale): ${((1000 * ms) / frames).toFixed(0)} µs a frame; draws: a whale ${R.whales.get(wh).root.children.filter((o) => o.isMesh).length} (were 3)`);
