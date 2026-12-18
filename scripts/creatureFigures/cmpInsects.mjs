// The insects from their figure against the code that built them (render/insects.js at INSECTS_REV): every kind's
// positions, normals, colours and triangles to the bit, and the renderer's instanced meshes drawn with them.
//   node scripts/creatureFigures/cmpInsects.mjs
import * as THREE from 'three';
import { repo } from './lib.mjs';
import { oldInsects, INSECT_KINDS } from './makeInsects.mjs';
const { partFigure } = await repo('src/render/partFigures.js');
const { InsectRenderer, INSECTS_FIGURE } = await repo('src/render/insects.js');
const O = oldInsects(), F = partFigure(INSECTS_FIGURE);
const R = new InsectRenderer(new THREE.Group());
R.update({ insects: { bees: [{ p: [0, 1, 0], v: [0, 0, 0] }], flies: [], ants: [] } }, 0, [0, 1, 2]);
const drawn = { bee: R.beeMesh, fly: R.flyMesh, wing: R.wingMesh, ant: R.antMesh, beetle: R.beetleMesh };
let n = 0;
for (const k of INSECT_KINDS) {
  const a = O[k];
  for (const g of [F.geometries[k], drawn[k].geometry]) {
    const attrs = g.attributes;
    if (Object.keys(attrs).sort().join() !== Object.keys(a.attributes).sort().join()) throw new Error(`${k}: attributes ${Object.keys(attrs)}`);
    for (const at of Object.keys(a.attributes)) {
      const x = a.attributes[at].array, y = attrs[at].array;
      if (x.length !== y.length || x.some((v, i) => !Object.is(v, y[i]))) throw new Error(`${k} ${at} differs`);
      n += x.length;
    }
    const xi = a.index?.array, yi = g.index?.array;
    if (!!xi !== !!yi || (xi && (xi.length !== yi.length || xi.some((v, i) => v !== yi[i])))) throw new Error(`${k}: triangles differ`);
  }
}
console.log(`insects compared: ${INSECT_KINDS.length} kinds, ${n} numbers (the file's and the drawn meshes') the same to the bit`);
