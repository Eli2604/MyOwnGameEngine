// The dogs from their figure against the old buildDog (render/dogs.js before c7ab3e65): every breed, three sizes,
// five acts; every vertex, the coat's colour and fur length, the shadow.
//   node scripts/creatureFigures/cmpDogs.mjs
import * as THREE from 'three';
import { repo, oldModule, dumpTree, compareDumps } from './lib.mjs';
const REV = process.env.REV ?? 'c7ab3e65^';
const O = await oldModule(REV, 'src/render/dogs.js', { siblings: ['src/render/animals.js'] });
const N = await repo('src/render/dogs.js');
const { BREEDS } = await repo('src/models/dog.js');
const extra = (o) => [o.visible ? 1 : 0, o.material.color?.getHex?.() ?? -1, o.material.userData.fur?.furLen ?? -1, o.castShadow ? 1 : 0];
let worst = 0, n = 0;
for (const k of Object.keys(BREEDS))
  for (const size of [1, 0.8, 1.25])
    for (const anim of ['stand', 'walk', 'sit', 'howl', 'bite']) {
      const a = O.buildDog(k, size), b = N.buildDog(k, size);
      const d = { anim, speed: anim === 'walk' ? 1.2 : 0, mood: null };
      for (let t = 0; t < 3; t++) {
        O.poseDog(a, d, t * 0.3, 0.05);
        N.poseDog(b, d, t * 0.3, 0.05);
      }
      worst = Math.max(worst, compareDumps(dumpTree(THREE, a.root, extra), dumpTree(THREE, b.root, extra), `${k} ${size} ${anim}`));
      n++;
    }
console.log('dogs compared', n, 'worst difference', worst);
