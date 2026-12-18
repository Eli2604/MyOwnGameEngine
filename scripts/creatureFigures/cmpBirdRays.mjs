// FEAT-208 (PLAN3 HM): the birds' hands a bone a ray (render/animals.js birdBones: the hand's panel skinned on its
// feathers' rays, bent under the air by the beat) against the hand as one rigid panel (render/animals.js at REV, the
// commit before). Each species built both ways and merged (mergeCreature: as the world draws it), posed through the
// same acts (flapping through its beat, taking off, landing, gliding, soaring, standing, walking, pecking) and every
// world vertex of its skinned meshes compared (as the GPU places them). Twice: with the rays' bend off (tipFlex 0:
// the same pose, to float precision) and as tuned (how far the bend takes the hand's vertices). Prints the pose's time
// (µs a call, old and new).
//   REV=<commit> node scripts/creatureFigures/cmpBirdRays.mjs [species ...]
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? 'HEAD';
const O = await oldModule(REV, 'src/render/animals.js');
const N = await repo('src/render/animals.js');
const { SPECIES } = await repo('src/models/animal.js');
const { retune, tuningTable } = await repo('src/rig/rigTuning.js');
const birds = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SPECIES).filter((k) => SPECIES[k].kind === 'bird');
await N.animalFiguresReady(birds);
const v = new THREE.Vector3();
const world = (F) => {
  F.root.updateMatrixWorld(true);
  const out = [];
  for (const m of F.merged) {
    m.skeleton.update();
    for (let j = 0; j < m.geometry.attributes.position.count; j++) out.push(m.getVertexPosition(j, v).applyMatrix4(m.matrixWorld).clone());
  }
  return out;
};
const ACTS = [
  ['flap', true, 12],
  ['takeoff', true, 6],
  ['land', true, 6],
  ['glide', true, 2],
  ['soar', true, 2],
  ['stand', false, 2],
  ['walk', false, 4, 0.6],
  ['peck', false, 3],
];
const table = (() => {
  const T = {};
  for (const [k, e] of Object.entries(tuningTable('animals#bird'))) T[k] = { ...e };
  return T;
})();
const time = { old: 0, new: 0, n: 0 };
for (const flex of [0, table.tipFlex.value]) {
  retune('animals#bird', { ...table, tipFlex: { ...table.tipFlex, value: flex } });
  let worst = 0, n = 0, moved = 0;
  for (const sp of birds) {
    const a = { male: false, winter: 0 };
    const A = O.buildAnimal(sp, undefined, 1, a), B = N.buildAnimal(sp, undefined, 1, a);
    O.mergeCreature(A);
    N.mergeCreature(B);
    for (const [anim, air, steps, speed = 0] of ACTS) {
      const d = { species: sp, anim, air, speed, p: [1, 2, 3], yaw: 0.4, pitch: 0.05, roll: 0.1, seed: 0.3 };
      for (let s = 0; s < steps; s++) {
        const t = 1 + s * 0.037, dt = 0.037;
        for (const [F, M, k] of [[A, O, 'old'], [B, N, 'new']]) {
          F.root.position.set(...d.p);
          F.root.rotation.set(d.pitch, d.yaw, d.roll, 'YXZ');
          const t0 = performance.now();
          M.poseAnimal(F, d, t, dt);
          time[k] += performance.now() - t0;
        }
        time.n++;
        const P = world(A), Q = world(B);
        if (P.length !== Q.length) throw new Error(`${sp}: ${P.length} vertices vs ${Q.length}`);
        for (let j = 0; j < P.length; j++) {
          const e = P[j].distanceTo(Q[j]);
          worst = Math.max(worst, e);
          if (e > 1e-4) moved++;
          n++;
        }
      }
    }
  }
  console.log(`tipFlex ${flex}: ${birds.length} species, ${n} vertices compared, worst ${(worst * 1000).toFixed(4)} mm, ${((100 * moved) / n).toFixed(2)} % moved over 0.1 mm`);
}
retune('animals#bird', table);
console.log(`poseAnimal a bird: old ${((1000 * time.old) / time.n).toFixed(1)} µs, new ${((1000 * time.new) / time.n).toFixed(1)} µs (${time.n} calls each)`);
