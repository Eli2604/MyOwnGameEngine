// The apes and monkeys sculpted from their figures' prims against the code that built them (render/creatureSculpt.js
// with render/apeAnatomy.js and monkeyAnatomy.js at REV): every build at the grids the tiers and levels use; every
// array of the sculpt (positions, normals, triangles, weights, colours, fur, bareness) and the bones' rest, to the bit.
//   node scripts/creatureFigures/cmpPrimates.mjs
import { repo, oldModule, compareDumps } from './lib.mjs';
const REV = process.env.REV ?? '0a7d1c00';
const O = await oldModule(REV, 'src/render/creatureSculpt.js', { siblings: ['src/render/apeAnatomy.js', 'src/render/monkeyAnatomy.js'] });
const OA = await oldModule(REV, 'src/render/apeAnatomy.js', { siblings: ['src/render/creatureSculpt.js', 'src/render/monkeyAnatomy.js'] });
const OM = await oldModule(REV, 'src/render/monkeyAnatomy.js', { siblings: ['src/render/creatureSculpt.js', 'src/render/apeAnatomy.js'] });
const N = await repo('src/render/creatureSculpt.js');
const NA = await repo('src/render/apeAnatomy.js');
const NM = await repo('src/render/monkeyAnatomy.js');
const KEYS = ['position', 'normal', 'index', 'skinIndex', 'skinWeight', 'color', 'fur', 'bare'];
const dump = (M) => [M.vertices, M.triangles, ...KEYS.flatMap((k) => [M[k].length, ...M[k]])];
const APES = ['silverback', 'blackback', 'female', 'young', 'chimpanzee', 'chimpanzeeFemale', 'chimpanzeeYoung'];
const MONKEYS = ['macaque', 'capuchin', 'langur'];
// (the grids: the tiers' cells × the levels' coarsening, render/quality.js apes / monkeys; the library object's 1.6 and 1.9)
const KS = process.argv.includes('--quick') ? [2.2, 4.2] : [1, 1.6, 2.2, 4.2, 8.4];
let worst = 0, n = 0, t0 = Date.now();
const same = (a, b, what) => {
  worst = Math.max(worst, compareDumps(a, b, what, 0));
  n++;
};
for (const b of APES) {
  same(OA.restOf(b).flat(), NA.restOf(b).flat(), `${b} rest`);
  same(Object.values(OA.BUILDS[b]).flat().map(Number), Object.values(NA.buildNumbers(b)).flat().map(Number), `${b} numbers`);
  for (const k of KS) same(dump(O.apeSculpt(b, k)), dump(N.apeSculpt(b, k)), `${b} k ${k}`);
}
for (const b of MONKEYS) {
  same(OM.monkeyRest(b).flat(), NM.monkeyRest(b).flat(), `${b} rest`);
  for (const k of KS) same(dump(O.monkeySculpt(b, k)), dump(N.monkeySculpt(b, k)), `${b} k ${k}`);
}
console.log('apes and monkeys compared:', n, 'checks, worst difference', worst, `(${Date.now() - t0} ms)`);
