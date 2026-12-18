// The octopuses' arms drawn instanced (render/seaLife.js, PLAN3 HK 602e1e91) against a mesh a segment (the code at
// OCTOPUS_REV): per octopus, arm and segment, each frame its octopus is drawn, the segment's world matrix (the old
// mesh's matrixWorld; now the octopus's matrixWorld × its instance's matrix). An instance's matrix is kept in 32-bit floats (the
// GPU's, as the old mesh's was when drawn), so the numbers agree to ~1e-7 (float32's step), not 1e-9: the worst is printed.
//   node scripts/creatureFigures/cmpOctopus.mjs [rev]
import * as THREE from 'three';
import { repo, oldModule } from './lib.mjs';
import { seaPoses } from './seaGolden.mjs';

export const OCTOPUS_REV = 'eb394ad9';
const rev = process.argv[2] ?? OCTOPUS_REV;
const m = new THREE.Matrix4();
/** Per frame, per drawn octopus: its 8 × 6 segments' world matrices. */
const armsOf = (instanced) => {
  const out = [];
  const probe = (r, f) => {
    for (const [o, F] of r.octopi) {
      if (!F.root.visible) continue;
      const segs = [];
      F.arms.forEach((A, i) => A.segs.forEach((s, j) => {
        if (instanced) {
          F.segMeshes[j].getMatrixAt(i, m);
          segs.push([...m.premultiply(F.root.matrixWorld).elements]);
        } else segs.push([...s.children[0].matrixWorld.elements]);
      }));
      out.push({ f, segs });
    }
  };
  return { out, probe };
};
const N = await repo('src/render/seaLife.js');
const O = await oldModule(rev, 'src/render/seaLife.js');
const a = armsOf(false), b = armsOf(true);
await seaPoses(O.SeaLifeRenderer, 40, a.probe);
await seaPoses(N.SeaLifeRenderer, 40, b.probe);
if (a.out.length !== b.out.length) throw new Error(`drawn octopuses: ${a.out.length} vs ${b.out.length}`);
let worst = 0, rel = 0, n = 0;
a.out.forEach((x, k) => {
  const y = b.out[k];
  if (x.f !== y.f) throw new Error(`octopus ${k}: frame ${x.f} vs ${y.f}`);
  x.segs.forEach((e, s) => e.forEach((v, i) => {
    const d = Math.abs(v - y.segs[s][i]);
    if (!(d <= 1e-6)) throw new Error(`frame ${x.f}, arm ${s / 6 | 0}, segment ${s % 6}, element ${i}: ${v} vs ${y.segs[s][i]}`);
    worst = Math.max(worst, d);
    rel = Math.max(rel, d / Math.max(1, Math.abs(v)));
    n++;
  }));
});
console.log(`octopus arms: ${a.out.length} octopus-frames × 48 segments, ${n} numbers compared with ${rev}, worst difference ${worst} (relative ${rel})`);
