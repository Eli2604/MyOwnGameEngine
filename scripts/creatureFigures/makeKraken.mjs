// The kraken's figure (its suckers' cup) from the code that turned it (render/kraken.js cupGeometry before GY part 5): a
// lathe of a raised rim round a hollow, one unit across, its colours by its vertices (the hollow dark and red, the rim a
// muddy cream); position, normal, uv, color and its triangles as the renderer drew them. Its body and eyes were already
// its object's (object.glb, lod1, lod2); its arms are the simulation's chains, meshed each frame (their length and
// radius profile in its rig file's body).
//   node scripts/creatureFigures/makeKraken.mjs <out.glb>
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { ROOT, repo } from './lib.mjs';
export const KRAKEN_REV = process.env.REV ?? 'eb394ad9';
const { writeFigure } = await repo('src/objects/figureFile.js');
/** The old builder's cupGeometry, taken from its source at the revision (it was not exported). */
export function oldCupGeometry(rev = KRAKEN_REV) {
  const src = execFileSync('git', ['show', `${rev}:src/render/kraken.js`], { cwd: ROOT, encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const sm = /const sm = [\s\S]*?\n};\n/.exec(src)[0];
  const fn = /function cupGeometry\(\) \{[\s\S]*?\n}\n/.exec(src)[0];
  return new Function('THREE', `${sm}\n${fn}\nreturn cupGeometry();`)(THREE);
}
if (process.argv[1]?.endsWith('makeKraken.mjs')) {
  const g = oldCupGeometry();
  const out = writeFigure({
    name: 'kraken',
    geometries: { cup: g },
    data: { kind: 'kraken', unit: 'a sucker’s cup one across (× its size where the arm puts it)', default: 'kraken', variants: { kraken: { geometries: ['cup'] } } },
  });
  const dest = process.argv[2];
  if (!dest) throw new Error('usage: makeKraken.mjs <out.glb>');
  writeFileSync(dest, out);
  console.log('kraken: geometries 1, bytes', out.length);
}
