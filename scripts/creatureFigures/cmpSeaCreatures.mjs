// The sea creatures from their figure (render/seaLife.js now) against the code that built them (seaLife.js at SEA_REV):
// every geometry the renderer draws them with (the octopus's mantle, head, eye and arm segments, the shark, the
// jellyfish's bell and tentacles, the crab, the ray), every attribute and triangle, to the bit.
//   node scripts/creatureFigures/cmpSeaCreatures.mjs
import { repo } from './lib.mjs';
import { SEA_REV, SEA_VARIANTS, oldSeaCreatures, seaCreatureGeometries } from './makeSeaCreatures.mjs';
const N = await repo('src/render/seaLife.js');
const A = await oldSeaCreatures(), B = await seaCreatureGeometries(N.SeaLifeRenderer);
let n = 0;
for (const k of Object.values(SEA_VARIANTS).flat()) {
  const a = A[k], b = B[k];
  const names = Object.keys(a.attributes).sort();
  if (names.join() !== Object.keys(b.attributes).sort().join()) throw new Error(`${k}: attributes ${names} vs ${Object.keys(b.attributes)}`);
  for (const at of names) {
    const x = a.attributes[at], y = b.attributes[at];
    if (x.itemSize !== y.itemSize || x.count !== y.count || x.normalized !== y.normalized) throw new Error(`${k} ${at}: layout differs`);
    if (x.array.length !== y.array.length || x.array.some((v, i) => !Object.is(v, y.array[i]))) throw new Error(`${k} ${at} differs`);
    n += x.array.length;
  }
  if (!!a.index !== !!b.index) throw new Error(`${k}: indexed ${!!a.index} vs ${!!b.index}`);
  if (a.index) {
    if (a.index.count !== b.index.count || a.index.array.some((v, i) => v !== b.index.array[i])) throw new Error(`${k}: triangles differ`);
    n += a.index.count;
  }
}
console.log(`sea creatures: ${Object.values(SEA_VARIANTS).flat().length} geometries, ${n} numbers the same to the bit as ${SEA_REV}`);
