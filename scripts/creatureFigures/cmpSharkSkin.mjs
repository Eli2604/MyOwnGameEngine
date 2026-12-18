// FEAT-208 (PLAN3 HM): the shark skinned on its spine's bones (render/seaLife.js sharkWave) against its tail's wave as the
// vertex shader made it (the commit before: x += sin(phase − z·wave) · (swayHead + swayTail · tail(z)) · min(wag, 2)),
// the same phase given to both: the reef's sea life stepped by the sim (seaGolden.mjs seaPoses, the shark cruising,
// then dashing), each frame every vertex of its skin placed as the GPU places it, against the shader's wave on its rest.
// The shader's phase was the world's time plus one hashed from where it was (it jumped from frame to frame as it swam:
// printed too); the bones' runs on by its beat.
//   node scripts/creatureFigures/cmpSharkSkin.mjs
import * as THREE from 'three';
import { repo } from './lib.mjs';
import { seaPoses } from './seaGolden.mjs';
const N = await repo('src/render/seaLife.js');
const S = N.SEA_TUNING.shark;
const v = new THREE.Vector3(), r = new THREE.Vector3();
let worst = 0, sum = 0, cnt = 0, frames = 0, oldJump = 0, newJump = 0;
let lastOld = null, lastNew = null;
const fract = (x) => x - Math.floor(x);
await seaPoses(N.SeaLifeRenderer, 40, (R, f) => {
  for (const [a, mesh] of R.sharks) {
    if (!mesh.userData.F.root.visible) continue;
    const F = mesh.userData.F, g = mesh.geometry, P = g.attributes.position;
    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();
    const wag = mesh.material.userData.U.uWag.value, amp = Math.min(wag, 2), L = mesh.userData.F.root.scale.x;
    for (let i = 0; i < P.count; i++) {
      r.fromBufferAttribute(P, i);
      const x = Math.min(1, Math.max(0, (r.z - 0.35) / (-0.85))), tail = x * x * (3 - 2 * x);
      r.x += Math.sin(F.ph - r.z * S.wave) * (S.swayHead + S.swayTail * tail) * amp;
      mesh.getVertexPosition(i, v);
      const d = v.distanceTo(r) * L;
      worst = Math.max(worst, d);
      sum += d;
      cnt++;
    }
    // (the phase from one step to the next: the part of the shader's hashed from its place, and the bones' whole one)
    const hashPh = fract(Math.sin(a.p[0] * 12.9898 + a.p[2] * 78.233) * 43758.5453) * 2 * Math.PI;
    const wrap = (d) => Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    if (lastOld != null) (oldJump = Math.max(oldJump, wrap(hashPh - lastOld))), (newJump = Math.max(newJump, wrap(F.ph - lastNew)));
    lastOld = hashPh;
    lastNew = F.ph;
    frames++;
  }
});
console.log(`the shark, ${frames} frames, ${cnt} vertices: its skin within ${(worst * 1000).toFixed(2)} mm of the shader's wave (mean ${((sum / cnt) * 1000).toFixed(3)} mm)`);
console.log(`its tail's phase from one step to the next (the sim's step), at most: the shader's part hashed from its place ${oldJump.toFixed(2)} rad (of π: at random), the bones' all of it ${newJump.toFixed(3)} rad (its beat × the step)`);
