// The phoenix from its figure against the old PhoenixRenderer.build (render/phoenix.js before fe62ce64, its feathers'
// seeds from the same seeded generator): four acts, every vertex, the feathers' seeds, the wing tips.
//   node scripts/creatureFigures/cmpPhoenix.mjs
import * as THREE from 'three';
import { repo, oldModule, mulberry32, dumpTree, compareDumps } from './lib.mjs';
const REV = process.env.REV ?? 'fe62ce64^';
const O = await oldModule(REV, 'src/render/phoenix.js');
const N = await repo('src/render/phoenix.js');
const rnd = Math.random;
Math.random = mulberry32(20261217);
const ro = new O.PhoenixRenderer(new THREE.Group(), null);
const bo = ro.build();
Math.random = rnd;
const rn = new N.PhoenixRenderer(new THREE.Group(), null);
const bn = rn.build();
const v = new THREE.Vector3();
const dump = (b) => {
  const out = dumpTree(THREE, [b.g, b.ash], (o) => {
    const s = o.geometry.getAttribute('aSeed');
    return [s ? s.array[0] : -1, o.renderOrder, o.visible ? 1 : 0];
  });
  out.push(b.tips.length, b.wings.length, ...b.wings.flatMap((w) => w.feathers.map((f) => f.spread + f.fold)));
  b.tips.forEach((t) => {
    t.obj.updateMatrixWorld(true);
    v.setFromMatrixPosition(t.obj.matrixWorld);
    out.push(v.x, v.y, v.z, t.tail ? 1 : 0);
  });
  return out;
};
let worst = 0;
const f = { look: [2, 1.5, 3], ash: [0.5, 0, 0.5], pos: [0, 1, 0], yaw: 0.3, pitch: 0, bank: 0, state: 'fly', t: 0, size: 1, flap: 1 };
for (const [state, t] of [['fly', 0], ['perched', 0.5], ['fly', 1.3], ['reborn', 1]]) {
  for (const [b, R] of [[bo, ro], [bn, rn]]) {
    R.uniforms.uTime.value = t;
    R.pose(b, { ...f, state, t }, t, 1 / 60);
  }
  worst = Math.max(worst, compareDumps(dump(bo), dump(bn), state));
}
console.log('phoenix: the same, worst difference', worst);
