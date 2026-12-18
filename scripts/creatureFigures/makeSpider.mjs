// The giant spider's figure from its old renderer (render/giantSpider.js before GY part 3): each part's geometry once —
// the carapace, the abdomen, a chelicera, a fang, an eye, each kind of leg segment (coxa, femur, tibia, metatarsus: near
// and far) and the cocoon — with their own attributes (a segment's aV, aJ, aShell); the eyes' places on the ocular mound
// and the segments' profiles in its data. The renderer instances each segment over the legs and palps, placed by the
// sim's IK each frame (as before).
//   node scripts/creatureFigures/makeSpider.mjs <out.glb>
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ROOT, repo, oldModule } from './lib.mjs';
export const SPIDER_REV = process.env.REV ?? 'af7ba84b';
const { writeFigure } = await repo('src/objects/figureFile.js');
const O = await oldModule(SPIDER_REV, 'src/render/giantSpider.js');
const R = new O.GiantSpiderRenderer({ add() {}, remove() {} });
R.makeShared();
const S = R.shared;
// (the eyes' table: [x, y, z, r] on the mound, the carapace's frame, for a 3.4 m spider)
const src = execFileSync('git', ['show', `${SPIDER_REV}:src/render/giantSpider.js`], { cwd: ROOT, encoding: 'utf8' });
const EYES = new Function(`return ${/const EYES = (\[[\s\S]*?\]);/.exec(src)[1]}`)();
const geometries = { carapace: S.carapaceG, abdomen: S.abdomenG, chelicera: S.cheliG, fang: S.fangG, eye: S.eyeG, cocoon: S.cocoonG };
for (const k of Object.keys(O.SEGS)) (geometries[k] = S.segG[k]), (geometries[`${k}Far`] = S.segLite[k]);
const out = writeFigure({
  name: 'giantSpider',
  geometries,
  data: { kind: 'spider', unit: 'metres for a 3.4 m spider (× its size k)', default: 'spider', variants: { spider: { geometries: Object.keys(geometries) } }, eyes: EYES, segments: O.SEGS, far: Object.fromEntries(Object.keys(O.SEGS).map((k) => [k, `${k}Far`])) },
});
const dest = process.argv[2];
if (!dest) throw new Error('usage: makeSpider.mjs <out.glb>');
writeFileSync(dest, out);
console.log('giant spider: geometries', Object.keys(geometries).length, 'bytes', out.length);
