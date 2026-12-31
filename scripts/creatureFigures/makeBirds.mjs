// The birds' figures (a file a species, a variant a coat and sex) from the old buildBird (render/animals.js before c380a42c).
//   node scripts/creatureFigures/makeBirds.mjs <outDir> [species ...]      writes <outDir>/<species>.glb
import { mkdirSync, writeFileSync } from 'node:fs';
import { repo, oldModule } from './lib.mjs';
import { makeWriter, capture, plainDesc, write } from './capture.mjs';
const REV = process.env.REV ?? 'c380a42c^';
const { SPECIES } = await repo('src/files/creatures.js');
const A = await oldModule(REV, 'src/render/animals.js');
const outDir = process.argv[2];
if (!outDir) throw new Error('usage: makeBirds.mjs <outDir> [species ...]');
mkdirSync(outDir, { recursive: true });
const only = process.argv.slice(3);

for (const [sp, S] of Object.entries(SPECIES)) {
  if (S.kind !== 'bird' || (only.length && !only.includes(sp))) continue;
  const Wr = makeWriter();
  for (const coat of [...new Set([...S.coats, ...(S.maleCoat ? [S.maleCoat] : [])]), '*'])
    for (const male of [0, 1]) {
      const a = { male: !!male, winter: 0 };
      const F1 = A.buildAnimal(sp, coat, 1, a), F2 = A.buildAnimal(sp, coat, 2, a);
      const desc = (m, m2, linOf) => {
        const f = m.userData.feather;
        if (!f) return plainDesc(m);
        const g = m2.userData.feather;
        return { kind: 'feather', part: f.part, L: linOf(f.L, g.L), span0: f.span0, spanK: f.spanK, fold: f.fold ?? 0 };
      };
      capture(Wr, `${coat}|${male}`, F1, F2, desc, { skip: ['clipKey', 'phase', 'species', 'coat', 'pl', 'plumage', '_bones', 'kind'] });
    }
  const out = write(Wr, sp, `${S.coats[0]}|0`, { unit: 'its size (x = its size; its length and span × it)' });
  writeFileSync(`${outDir}/${sp}.glb`, out);
  console.log(sp, 'geometries', Object.keys(Wr.geos).length, 'bytes', out.length, Object.keys(Wr.variants).length, 'variants');
}
