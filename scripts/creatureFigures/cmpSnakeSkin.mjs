// FEAT-208 (PLAN3 HM): the snakes' skin on their spine's bones against the rings written each frame (render/animals.js
// at REV, the commit before): an adder and a grass snake posed through 24 states (slithering at three speeds and
// turning, basking, alert, coiling, risen, striking); at each every world vertex of its body (the skinned one's as
// the GPU places it) side by side. Prints the worst difference, and poseSnake's time old and new (µs a call).
//   REV=<commit> node scripts/creatureFigures/cmpSnakeSkin.mjs
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? 'HEAD';
const O = await oldModule(REV, 'src/render/animals.js');
const N = await repo('src/render/animals.js');
const v = new THREE.Vector3();
const verts = (F) => {
  const m = F.mesh, P = m.geometry.attributes.position, out = new Float32Array(P.count * 3);
  F.root.updateMatrixWorld(true);
  if (m.isSkinnedMesh) m.skeleton.update();
  for (let i = 0; i < P.count; i++) {
    if (m.isSkinnedMesh) m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
    else v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
    v.toArray(out, i * 3);
  }
  return out;
};
const STATES = [];
for (const [anim, speed, turn] of [['move', 0.1, 0], ['move', 0.3, 0.4], ['move', 0.6, -0.3], ['bask', 0, 0], ['alert', 0, 0], ['coil', 0, 0], ['rise', 0, 0], ['strike', 0, 0]])
  for (let r = 0; r < 3; r++) STATES.push({ anim, speed, turn });
let worst = 0, n = 0;
const timeOf = {};
for (const sp of ['adder', 'grassSnake']) {
  const FO = O.buildAnimal(sp), FN = N.buildAnimal(sp);
  if (!FO || !FN) throw new Error(sp + ': its figure not read');
  const a = { species: sp, p: [10, 0, 10], yaw: 0, anim: 'move', speed: 0, wave: 0, tongue: true };
  let t = 0;
  for (const S of STATES) {
    for (let i = 0; i < 20; i++) {
      t += 1 / 30;
      Object.assign(a, { anim: S.anim, speed: S.speed });
      a.yaw += S.turn / 30;
      a.p = [a.p[0] + Math.sin(a.yaw) * S.speed / 30, 0, a.p[2] + Math.cos(a.yaw) * S.speed / 30];
      a.wave = (a.wave ?? 0) + S.speed / 30;
      O.poseAnimal(FO, { ...a, p: a.p.slice() }, t, 1 / 30);
      N.poseAnimal(FN, { ...a, p: a.p.slice() }, t, 1 / 30);
    }
    const A = verts(FO), B = verts(FN);
    if (A.length !== B.length) throw new Error(`${sp}: ${A.length / 3} vs ${B.length / 3} vertices`);
    for (let i = 0; i < A.length; i += 3) worst = Math.max(worst, Math.hypot(A[i] - B[i], A[i + 1] - B[i + 1], A[i + 2] - B[i + 2]));
    n++;
  }
  const time = (M, F) => {
    const t0 = performance.now();
    for (let i = 0; i < 3000; i++) M.poseAnimal(F, { ...a, anim: 'move', speed: 0.3, p: [a.p[0] + i * 0.001, 0, a.p[2]] }, t + i / 60, 1 / 60);
    return ((performance.now() - t0) / 3000) * 1000;
  };
  timeOf[sp] = [time(O, FO), time(N, FN), time(O, FO), time(N, FN)].map((x) => +x.toFixed(1));
}
console.log('snakes (skinned) against', REV, 'over', n, 'poses: worst difference', worst.toExponential(2), 'm');
console.log('poseAnimal (a snake) µs a call [old, new, old, new]:', JSON.stringify(timeOf));
