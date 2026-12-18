// The kraken's sucker cup from its figure against the code that turned it (render/kraken.js at KRAKEN_REV), to the bit;
// and the renderer's cups drawn with it (a kraken's look loaded: krakenModel).
//   node scripts/creatureFigures/cmpKraken.mjs
import { repo } from './lib.mjs';
import { oldCupGeometry } from './makeKraken.mjs';
const { partFigure } = await repo('src/render/partFigures.js');
const { krakenModel } = await repo('src/render/kraken.js');
const a = oldCupGeometry(), F = partFigure('creatures/fantasy/kraken').geometries.cup, M = await krakenModel();
let n = 0;
for (const at of ['position', 'normal', 'uv', 'color']) {
  const x = a.attributes[at].array, y = F.attributes[at].array;
  if (x.length !== y.length || x.some((v, i) => !Object.is(v, y[i]))) throw new Error(`cup ${at} differs`);
  n += x.length;
}
if (!a.index.array.every((v, i) => v === F.index.array[i]) || a.index.count !== F.index.array.length) throw new Error('cup triangles differ');
if (M.cup !== F) throw new Error('the renderer does not draw the file’s cup');
console.log(`kraken cup compared: ${n + a.index.count} numbers the same to the bit; the renderer's model holds it`);
