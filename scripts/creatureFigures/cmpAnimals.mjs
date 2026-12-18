// The cats and small furred ones from their figures against the old builders (render/animals.js before c7ab3e65):
// every coat (and one they have not), three sizes, nine acts; every vertex, the fur's and materials' numbers.
//   node scripts/creatureFigures/cmpAnimals.mjs <species ...>
import * as THREE from 'three';
import { repo, oldModule, dumpTree, compareDumps } from './lib.mjs';
const REV = process.env.REV ?? 'c7ab3e65^';
const O = await oldModule(REV, 'src/render/animals.js');
const N = await repo('src/render/animals.js');
const { SPECIES } = await repo('src/models/animal.js');
const extra = (o) => {
  const f = o.material.userData.fur;
  return [o.visible ? 1 : 0, o.material.color?.getHex?.() ?? -1, o.material.emissive?.getHex?.() ?? -1, o.material.roughness, f?.furLen ?? -1, f?.part ?? -1, f?.s ?? -1, f?.density ?? -1, f?.axis ?? -1, f?.off ?? -1, o.castShadow ? 1 : 0, o.isInstancedMesh ? 1 : 0];
};
let worst = 0, n = 0;
const sps = process.argv.slice(2);
for (const sp of sps)
  for (const coat of [...SPECIES[sp].coats, 'nonsense'])
    for (const size of [1, 0.7, 1.3])
      for (const anim of ['stand', 'walk', 'sit', 'lie', 'groom', 'stalk', 'hop', 'climb', 'eat']) {
        const a = O.buildAnimal(sp, coat, size), b = N.buildAnimal(sp, coat, size);
        const d = { species: sp, anim, speed: anim === 'walk' ? 0.8 : 0, p: [0, 0, 0], yaw: 0 };
        for (let t = 0; t < 3; t++) {
          O.poseAnimal(a, d, t * 0.3, 0.05);
          N.poseAnimal(b, d, t * 0.3, 0.05);
        }
        worst = Math.max(worst, compareDumps(dumpTree(THREE, a.root, extra), dumpTree(THREE, b.root, extra), `${sp} ${coat} ${size} ${anim}`));
        n++;
      }
console.log(sps.join(','), 'compared', n, 'worst difference', worst);
