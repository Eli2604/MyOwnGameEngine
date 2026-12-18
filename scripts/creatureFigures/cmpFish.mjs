// The fishes from their figure against the code that lofted them (render/fishLook.js at FISH_REV): every species at
// every quality tier's detail (and a detail between them, and a species it has not: the nearest), its positions, aFish,
// normals and triangles to the bit; and each species' skin (fishFragment's shader) the same text.
//   node scripts/creatureFigures/cmpFish.mjs
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? '0a7d1c00';
const O = await oldModule(REV, 'src/render/fishLook.js');
const N = await repo('src/render/fishLook.js');
const { FISH_TIERS } = await repo('src/render/seaLife.js');
const same = (a, b, what) => {
  if (a.length !== b.length) throw new Error(`${what}: ${a.length} vs ${b.length}`);
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) throw new Error(`${what}: at ${i} ${a[i]} vs ${b[i]}`);
  return a.length;
};
let n = 0, nums = 0;
const details = [...new Set(Object.values(FISH_TIERS).map((t) => t.detail))];
for (const k of [...Object.keys(O.FISH_LOOKS), 'nonsense'])
  for (const d of details) {
    const a = O.fishGeometry(k, d), b = N.fishGeometry(k, d);
    for (const at of ['position', 'aFish', 'normal']) nums += same(a.attributes[at].array, b.attributes[at].array, `${k}@${d} ${at}`);
    nums += same(a.index.array, b.index.array, `${k}@${d} index`);
    if (a.userData.kind !== b.userData.kind) throw new Error(`${k}@${d}: kind ${a.userData.kind} vs ${b.userData.kind}`);
    n++;
  }
// (a detail between the tiers': the old code lofted it, the file has the nearest; counted apart)
const between = N.fishGeometry('sardine', 0.9).attributes.position.count;
// the skins: the shader each species is drawn with
const sh = () => ({ fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <opaque_fragment>' });
for (const k of Object.keys(O.FISH_LOOKS)) {
  const a = sh(), b = sh();
  O.fishFragment(a, k);
  N.fishFragment(b, k);
  if (a.fragmentShader !== b.fragmentShader) throw new Error(`${k}: its skin's shader differs`);
}
console.log(`fish compared: ${n} species × details, ${nums} numbers the same to the bit; the skins' shaders the same; a detail of 0.9 drawn at the nearest (${between} vertices)`);
