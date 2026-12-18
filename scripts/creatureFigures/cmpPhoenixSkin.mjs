// FEAT-208 (PLAN3 HM): the phoenix's parts a skeleton, drawn skinned (render/phoenix.js phoenixSkin: a bone a part and a
// feather, one skinned mesh a material) against its parts drawn a mesh each (render/phoenix.js at REV, the commit
// before). Its stage's own phoenix (rig/phoenixStage.js, ai/phoenix.js) through every act; at each moment both
// renderers pose it and every world vertex of every part shown is compared (the skinned one's as the GPU places it,
// before the feathers' flicker, which is the same shader's on both). Prints the draws a phoenix and the pose's time.
//   REV=<commit> node scripts/creatureFigures/cmpPhoenixSkin.mjs
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? 'HEAD';
const O = await oldModule(REV, 'src/render/phoenix.js');
const N = await repo('src/render/phoenix.js');
const { createPhoenixStage, PHOENIX_ACTS } = await repo('src/rig/phoenixStage.js');
await N.phoenixFigureReady();
const v = new THREE.Vector3();
const shown = (o, top) => {
  for (let p = o; p && p !== top; p = p.parent) if (!p.visible) return false;
  return true;
};
/** The old parts' world vertices by material in the order the skinned meshes hold them; null where a part is hidden. */
function oldVerts(b) {
  b.g.updateMatrixWorld(true);
  const meshes = [];
  b.g.traverse((o) => o.isMesh && meshes.push(o));
  const mats = [...new Set(meshes.map((m) => m.material))];
  const out = [];
  for (const mt of mats)
    for (const m of meshes.filter((q) => q.material === mt)) {
      const ok = shown(m, b.g), P = m.geometry.attributes.position;
      for (let j = 0; j < P.count; j++) out.push(ok ? v.fromBufferAttribute(P, j).applyMatrix4(m.matrixWorld).clone() : null);
    }
  return out;
}
function newVerts(b) {
  b.g.updateMatrixWorld(true);
  const out = [];
  for (const m of b.skinned) {
    m.skeleton.update();
    for (let j = 0; j < m.geometry.attributes.position.count; j++) out.push(m.getVertexPosition(j, v).applyMatrix4(m.matrixWorld).clone());
  }
  return out;
}
const draws = (b) => {
  let n = 0;
  b.g.traverse((o) => o.isMesh && shown(o, b.g) && n++);
  return n;
};
const st = createPhoenixStage();
const RO = new O.PhoenixRenderer(new THREE.Group(), null), RN = new N.PhoenixRenderer(new THREE.Group(), null);
const time = { old: 0, new: 0, n: 0 };
let worst = 0, n = 0, moments = 0, dOld = 0, dNew = 0;
for (const act of Object.keys(PHOENIX_ACTS)) {
  st.play(act);
  for (let k = 0; k < 24; k++) {
    st.step(1 / 30);
    const w = st.world;
    for (const [R, key] of [[RO, 'old'], [RN, 'new']]) {
      const t0 = performance.now();
      R.update(w, w.time, 1 / 30, null);
      time[key] += performance.now() - t0;
    }
    time.n++;
    if (k % 4) continue;
    const bo = RO.birds[0], bn = RN.birds[0];
    if (!bo?.g.visible) continue;
    const A = oldVerts(bo), B = newVerts(bn);
    if (A.length !== B.length) throw new Error(`${act}: ${A.length} vertices vs ${B.length}`);
    for (let j = 0; j < A.length; j++) {
      if (!A[j]) continue;
      worst = Math.max(worst, A[j].distanceTo(B[j]));
      n++;
    }
    moments++;
    dOld = Math.max(dOld, draws(bo));
    dNew = Math.max(dNew, draws(bn));
  }
}
console.log(`${Object.keys(PHOENIX_ACTS).length} acts, ${moments} moments, ${n} vertices compared: worst ${(worst * 1e6).toFixed(2)} µm`);
console.log(`draws a phoenix: ${dOld} before, ${dNew} after; update: old ${((1000 * time.old) / time.n).toFixed(1)} µs, new ${((1000 * time.new) / time.n).toFixed(1)} µs a frame (${time.n})`);
