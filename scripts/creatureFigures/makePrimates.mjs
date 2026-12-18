// The apes' and monkeys' figures as sculpt prims (decided 2026-12-18, PLAN3 GY part 3): a file a species, a variant a
// build, each holding what the mesher needs and nothing it makes — the build's numbers (its coat, skin and face colours,
// fur, saddle …), its bones' rest, its prims (body, head, hands, feet, joints: ellipsoids and capsules, each its blend,
// colour, fur, bareness and bone) and its face's parts. The mesher (render/sculpt.js, creatureSculpt.js) meshes them
// at each tier's grid in the worker, as before. Taken from render/apeAnatomy.js and monkeyAnatomy.js at REV (the
// revision before their builders were deleted; '' = the working tree).
//   node scripts/creatureFigures/makePrimates.mjs <outDir>      writes <outDir>/<species>.glb
import { mkdirSync, writeFileSync } from 'node:fs';
import { repo, oldModule } from './lib.mjs';
const REV = process.env.REV ?? '0a7d1c00';
const load = (p) => (REV ? oldModule(REV, p) : repo(p));
const { writeFigure } = await repo('src/objects/figureFile.js');
const A = await load('src/render/apeAnatomy.js');
const M = await load('src/render/monkeyAnatomy.js');
const outDir = process.argv[2];
if (!outDir) throw new Error('usage: makePrimates.mjs <outDir>');
mkdirSync(outDir, { recursive: true });
const SPECIES = {
  gorilla: { kind: 'ape', builds: ['silverback', 'blackback', 'female', 'young'], def: 'silverback' },
  chimpanzee: { kind: 'ape', builds: ['chimpanzee', 'chimpanzeeFemale', 'chimpanzeeYoung'], def: 'chimpanzee' },
  macaque: { kind: 'monkey', builds: ['macaque'], def: 'macaque' },
  capuchin: { kind: 'monkey', builds: ['capuchin'], def: 'capuchin' },
  langur: { kind: 'monkey', builds: ['langur'], def: 'langur' },
};
for (const [sp, S] of Object.entries(SPECIES)) {
  const variants = {};
  for (const b of S.builds)
    variants[b] =
      S.kind === 'ape'
        ? { build: A.BUILDS[b], rest: A.restOf(b), prims: A.primsOf(b), face: A.faceOf(b) }
        : { build: M.MONKEY_BUILDS[b], rest: M.monkeyRest(b), prims: M.monkeyPrims(b), face: M.monkeyFace(b) };
  const out = writeFigure({ name: sp, geometries: {}, data: { kind: 'sculpt', sculpt: S.kind, default: S.def, unit: 'metres (a size-1 build)', bones: (S.kind === 'ape' ? A.BONES : M.MBONES).map(([n]) => n), variants } });
  writeFileSync(`${outDir}/${sp}.glb`, out);
  console.log(sp, S.builds.length, 'builds', out.length, 'bytes');
}
