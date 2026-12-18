// The birds and snakes from their figures against the old buildBird / buildSnake (render/animals.js before c380a42c):
// every coat (and one they have not), male and female, three sizes, eleven acts; every vertex, its material's look.
//   node scripts/creatureFigures/cmpBirds.mjs <species ...>
import * as THREE from 'three';
import { repo, oldModule, dumpTree, compareDumps } from './lib.mjs';
const REV = process.env.REV ?? 'c380a42c^';
const O = await oldModule(REV, 'src/render/animals.js');
const N = await repo('src/render/animals.js');
const { SPECIES } = await repo('src/models/animal.js');
const extra = (o) => {
  const f = o.material.userData.fur, q = o.material.userData.feather;
  return [o.visible ? 1 : 0, o.material.color?.getHex?.() ?? -1, o.material.emissive?.getHex?.() ?? -1, o.material.roughness, f?.furLen ?? -1, f?.part ?? -1, f?.s ?? -1, f?.density ?? -1, f?.axis ?? -1, f?.off ?? -1, o.castShadow ? 1 : 0, o.isInstancedMesh ? 1 : 0, q?.part ?? -1, q?.L ?? -1, q?.span0 ?? -1, q?.spanK ?? -1, q?.fold ?? -1, o.geometry.index?.count ?? -1];
};
let worst = 0, n = 0;
const sps = process.argv.slice(2);
for (const sp of sps)
  for (const coat of [...SPECIES[sp].coats, ...(SPECIES[sp].maleCoat ? [SPECIES[sp].maleCoat] : []), 'nonsense'])
    for (const size of [1, 0.7, 1.3])
      for (const male of [false, true])
        for (const anim of ['stand', 'walk', 'fly', 'glide', 'perch', 'peck', 'slither', 'coil', 'strike', 'swim', 'eat']) {
          const ag = { male, winter: 0 };
          const a = O.buildAnimal(sp, coat, size, ag), b = N.buildAnimal(sp, coat, size, ag);
          const d = { species: sp, anim, speed: anim === 'walk' ? 0.8 : 0, p: [0, 0, 0], yaw: 0 };
          for (let t = 0; t < 3; t++) {
            O.poseAnimal(a, d, t * 0.3, 0.05);
            N.poseAnimal(b, d, t * 0.3, 0.05);
          }
          worst = Math.max(worst, compareDumps(dumpTree(THREE, a.root, extra), dumpTree(THREE, b.root, extra), `${sp} ${coat} ${size} ${anim}`));
          n++;
        }
console.log(sps.join(','), 'compared', n, 'worst difference', worst);
