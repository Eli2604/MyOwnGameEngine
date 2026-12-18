// The fishes' figure from the code that lofted them (render/fishLook.js fishGeometry before GY part 5): one figure, a
// variant a species at a quality tier's detail ('sardine@1.25' … 'wrasse@0.5': rings along the body, points round each,
// the fins' and eyes' steps), each its mesh as the renderer draws it: position, normal (as computeVertexNormals made
// it: stored, not made again), aFish (part, u, h, finT) and its triangles. The shapes' numbers the loft was made from
// in its data (shapes: root, deep, at, wide, ped, snout, arch, belly, mouth, fork, tailH, dorsal, anal, pect, pelv, eye).
//   node scripts/creatureFigures/makeFish.mjs <out.glb>
import { writeFileSync } from 'node:fs';
import { repo, oldModule } from './lib.mjs';
export const FISH_REV = process.env.REV ?? '0a7d1c00';
/** The quality tiers' details (render/quality.js `fish`): ultra, high, medium, low, lowest. */
export const FISH_DETAILS = [1.25, 1, 0.8, 0.6, 0.5];
const { writeFigure } = await repo('src/objects/figureFile.js');
const O = await oldModule(FISH_REV, 'src/render/fishLook.js');
const species = Object.keys(O.FISH_LOOKS);
const geometries = {}, variants = {};
for (const k of species)
  for (const d of FISH_DETAILS) {
    const g = O.fishGeometry(k, d);
    const key = `${k}@${d}`;
    geometries[key] = {
      attributes: { position: g.attributes.position, normal: g.attributes.normal, aFish: g.attributes.aFish },
      index: { array: Uint16Array.from(g.index.array) },
    };
    variants[key] = { geometries: [key] };
  }
const out = writeFigure({
  name: 'fish',
  geometries,
  data: {
    kind: 'fish',
    unit: 'a fish one long: the snout at z +0.5, the tail fin’s tips at −0.5 (× its length when drawn)',
    default: 'sardine@1',
    species,
    details: FISH_DETAILS,
    variants,
    shapes: Object.fromEntries(species.map((k) => [k, O.FISH_LOOKS[k].shape])),
  },
});
const dest = process.argv[2];
if (!dest) throw new Error('usage: makeFish.mjs <out.glb>');
writeFileSync(dest, out);
console.log('fish: species', species.length, 'variants', Object.keys(variants).length, 'bytes', out.length);
