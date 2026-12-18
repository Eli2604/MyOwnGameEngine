// The insects' figure from the code that built them (render/insects.js before GY part 5): one figure, a geometry a kind
// — the honeybee, the house fly, the wood ant, the ground beetle (their parts' ellipsoids and legs merged, coloured by
// vertex) and one wing (a thin oval from its hinge) — as the renderer instanced them: position, normal, color (the
// wing: position, normal) and their triangles, in metres.
//   node scripts/creatureFigures/makeInsects.mjs <out.glb>
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOT, repo } from './lib.mjs';
export const INSECTS_REV = process.env.REV ?? 'eb394ad9';
export const INSECT_KINDS = ['bee', 'fly', 'ant', 'beetle', 'wing'];
/** The old builders (ellipsoid … wingGeometry), taken from their source at the revision (they were not exported). */
export function oldInsects(rev = INSECTS_REV) {
  const src = execFileSync('git', ['show', `${rev}:src/render/insects.js`], { cwd: ROOT, encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const body = src.slice(src.indexOf('/** A low ellipsoid'), src.indexOf('const _m = new THREE.Matrix4()'));
  const f = new Function('THREE', 'mergeGeometries', `${body}\nreturn { bee: beeGeometry, fly: flyGeometry, ant: antGeometry, beetle: beetleGeometry, wing: wingGeometry };`)(THREE, mergeGeometries);
  return Object.fromEntries(INSECT_KINDS.map((k) => [k, f[k]()]));
}
if (process.argv[1]?.endsWith('makeInsects.mjs')) {
  const { writeFigure } = await repo('src/objects/figureFile.js');
  const G = oldInsects();
  const out = writeFigure({
    name: 'insects',
    geometries: G,
    data: { kind: 'insects', unit: 'metres, each along +z (an ant and a beetle their feet on y 0; a wing from its hinge out along +x)', default: 'insects', variants: { insects: { geometries: INSECT_KINDS } }, kinds: INSECT_KINDS },
  });
  const dest = process.argv[2];
  if (!dest) throw new Error('usage: makeInsects.mjs <out.glb>');
  writeFileSync(dest, out);
  console.log('insects: geometries', INSECT_KINDS.length, 'bytes', out.length);
}
