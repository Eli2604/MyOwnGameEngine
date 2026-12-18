// FEAT-208 (PLAN3 HM): the rays' wings on bones, all the rays one skinned mesh (render/seaLife.js raysFigure, rayWave)
// against their wings' ripple as the vertex shader made it (the commit before: y += sin(phase − |x|·wave) · amp · x²,
// each ray an instance), the same phase given to both: the reef's sea life stepped by the sim (seaGolden.mjs seaPoses,
// a ray gliding, then flapping), each frame every vertex of each ray placed as the GPU places it, against the shader's
// ripple on its rest under the ray's place. The shader's phase was the world's time plus one hashed from where the ray
// was (it jumped as it swam: printed too); the bones' runs on by its rate.
//   node scripts/creatureFigures/cmpRaySkin.mjs
import * as THREE from 'three';
import { repo } from './lib.mjs';
import { seaPoses } from './seaGolden.mjs';
const N = await repo('src/render/seaLife.js');
const R = N.SEA_TUNING.ray;
const v = new THREE.Vector3(), r = new THREE.Vector3();
const fract = (x) => x - Math.floor(x);
let worst = 0, sum = 0, cnt = 0, oldJump = 0, newJump = 0, rays = 0, calls = 0;
const last = new Map();
await seaPoses(N.SeaLifeRenderer, 40, (S, f) => {
  const { mesh, rays: list } = S.rays;
  mesh.updateMatrixWorld(true);
  mesh.skeleton.update();
  const P = mesh.geometry.attributes.position, nv = P.count / list.length;
  rays = list.length;
  calls = S.group.children.filter((o) => o === S.rays.root).length;
  list.forEach((F, k) => {
    if (!F.root.visible) return;
    F.root.updateMatrixWorld(true);
    const L = F.root.scale.x;
    for (let i = 0; i < nv; i++) {
      r.fromBufferAttribute(P, k * nv + i);
      const x = Math.abs(r.x);
      r.y += Math.sin(F.ph - x * R.rippleWave) * R.rippleAmp * x * x;
      r.applyMatrix4(F.root.matrixWorld);
      mesh.getVertexPosition(k * nv + i, v).applyMatrix4(mesh.matrixWorld);
      const d = v.distanceTo(r);
      worst = Math.max(worst, d);
      sum += d;
      cnt++;
    }
    // (the phase from one frame to the next: the shader's from its place, the bones' run on)
    const p = F.root.position, hashPh = fract(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453) * 2 * Math.PI;
    const was = last.get(F);
    if (was) {
      const wrap = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      oldJump = Math.max(oldJump, wrap(hashPh - was.hash));
      newJump = Math.max(newJump, wrap(F.ph - was.ph));
    }
    last.set(F, { hash: hashPh, ph: F.ph });
    void L;
  });
  void f;
});
console.log(`${rays} rays, ${cnt} vertices compared: worst ${(worst * 1000).toFixed(2)} mm, mean ${((sum / cnt) * 1000).toFixed(3)} mm; one skinned draw for them all`);
console.log(`the phase from a step to the next: the shader's hashed one up to ${oldJump.toFixed(2)} rad, the bones' ${newJump.toFixed(2)} rad`);
