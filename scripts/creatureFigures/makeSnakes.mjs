// The snakes' figures (the adder's and the grass snake's) from the old buildSnake (render/animals.js before c380a42c):
// its rings' spacing and radius along it, its tube's rings (their topology and uv: the positions written each frame),
// its eyes and tongue.
//   node scripts/creatureFigures/makeSnakes.mjs <outDir>                   writes <outDir>/<species>.glb
import { mkdirSync, writeFileSync } from 'node:fs';
import { repo, oldModule } from './lib.mjs';
import { makeWriter, capture, plainDesc, write } from './capture.mjs';
const REV = process.env.REV ?? 'c380a42c^';
const { SPECIES } = await repo('src/files/creatures.js');
const A = await oldModule(REV, 'src/render/animals.js');
const outDir = process.argv[2];
if (!outDir) throw new Error('usage: makeSnakes.mjs <outDir>');
mkdirSync(outDir, { recursive: true });
for (const [sp, S] of Object.entries(SPECIES)) {
  if (S.kind !== 'snake') continue;
  const Wr = makeWriter();
  for (const coat of [...S.coats, '*']) {
    const F1 = A.buildAnimal(sp, coat, 1), F2 = A.buildAnimal(sp, coat, 2);
    const body = new Set([F1.mesh.material, F2.mesh.material]);
    const desc = (m) => (body.has(m) ? { kind: 'snake' } : plainDesc(m));
    capture(Wr, coat, F1, F2, desc, { skip: ['clipKey', 'phase', 'species', '_bones', 'trail', 'kind', 'world', 'coilK', 'riseK', 'amp'] });
  }
  const out = write(Wr, sp, S.coats[0], { unit: 'its size (x = its size; its length and radius × it)' });
  writeFileSync(`${outDir}/${sp}.glb`, out);
  console.log(sp, 'geometries', Object.keys(Wr.geos).length, 'bytes', out.length, Object.keys(Wr.variants));
}
