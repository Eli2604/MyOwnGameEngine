// The ground cover's and the web spider's figures from the code that built them (render/groundCoverMeshes.js before
// PLAN3 HN part 1): the mushrooms (fly agaric, porcini, chanterelle, honey fungus, champignon, bracket), the grass tufts
// (tussock, seed heads, sedge, fescue), the wild flowers (daisy, poppy, cornflower, buttercup, bluebell, clover,
// foxglove; their reference heights in its data), the garden spider in its web and what lies on a reef's bed (the
// cowrie, conch, clam, scallop, urchin's test, coral rubble, sponge and stone: render/seabed/*, their label, sim
// material, sizes, colours and zones in its data), a geometry a kind as the renderers instanced them (position, normal,
// color and their triangles, in metres), beside their 📦 objects: nature/plants/mushrooms, nature/plants/grass-tufts,
// nature/plants/flower-bed, nature/spider-web-orb, nature/sea/sea-bed.
//   node scripts/creatureFigures/makeGroundCover.mjs <outDir> [--install]   (--install: put each beside its object)
//   node scripts/creatureFigures/makeGroundCover.mjs --check               (each file against the old code, to the bit)
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { oldModule, repo, ROOT } from './lib.mjs';

export const GROUND_COVER_REV = process.env.REV ?? '1fe886e9';
const FIGS = {
  mushrooms: { id: 'nature/plants/mushrooms', set: 'MUSHROOM_MESHES', unit: 'metres, each standing on y 0' },
  grass: { id: 'nature/plants/grass-tufts', set: 'GRASS_MESHES', unit: 'metres, each standing on y 0' },
  flowers: { id: 'nature/plants/flower-bed', set: 'FLOWER_MESHES', unit: 'metres, each standing on y 0; drawn at its height over refH', refH: true },
  spider: { id: 'nature/spider-web-orb', one: 'spiderGeometry', unit: 'metres: a garden spider head down, its legs in the plane of its web (z its normal)' },
  seabed: { id: 'nature/sea/sea-bed', unit: 'a unit long (scaled to its size per instance), lying on y 0' },
};
export const SEABED_REV = process.env.SEABED_REV ?? GROUND_COVER_REV;
const SEABED_FILES = ['cowrie', 'conch', 'clam', 'scallop', 'urchinTest', 'rubble', 'sponge', 'stone'].map((k) => `src/render/seabed/${k}.js`);

async function made() {
  const M = await oldModule(GROUND_COVER_REV, 'src/render/groundCoverMeshes.js');
  const out = {};
  for (const [k, F] of Object.entries(FIGS)) {
    if (k === 'seabed') {
      const { SEABED_KINDS } = await oldModule(SEABED_REV, 'src/render/seabed/index.js', { siblings: SEABED_FILES });
      const geos = Object.fromEntries(SEABED_KINDS.map((K) => [K.id, K.geometry()]));
      const kinds = SEABED_KINDS.map(({ id, label, material, size, colours, zones }) => ({ id, label, material, size, colours, zones }));
      out[k] = { F, geos, data: { kind: k, unit: F.unit, kinds: kinds.map((K) => K.id), bed: kinds } };
      continue;
    }
    const geos = F.one ? { spider: M[F.one]() } : Object.fromEntries(Object.entries(M[F.set]).map(([n, f]) => [n, f()]));
    out[k] = { F, geos, data: { kind: k, unit: F.unit, kinds: Object.keys(geos), ...(F.refH ? { refH: M.FLOWER_REF_H } : {}) } };
  }
  return out;
}

const args = process.argv.slice(2);
if (process.argv[1]?.endsWith('makeGroundCover.mjs') && args[0] !== '--check') {
  const { writeFigure } = await repo('src/objects/figureFile.js');
  const dir = args[0];
  if (!dir) throw new Error('usage: makeGroundCover.mjs <outDir> [--install] | --check');
  mkdirSync(dir, { recursive: true });
  const { installFigure } = await import('./installFigure.mjs');
  for (const [k, { F, geos, data }] of Object.entries(await made())) {
    const bytes = writeFigure({ name: k, geometries: geos, data: { ...data, default: k, variants: { [k]: { geometries: data.kinds } } } });
    const f = join(dir, `${k}.glb`);
    writeFileSync(f, bytes);
    console.log(k, 'geometries', data.kinds.length, 'bytes', bytes.length);
    if (args.includes('--install')) installFigure(F.id, f);
  }
}
if (args[0] === '--check') {
  const { readFigure } = await repo('src/objects/figureFile.js');
  let bad = 0, n = 0;
  for (const [k, { F, geos, data }] of Object.entries(await made())) {
    const fig = readFigure(new Uint8Array(readFileSync(join(ROOT, 'public/library/objects', F.id, 'figure.glb'))));
    if (JSON.stringify(fig.data.refH ?? null) !== JSON.stringify(data.refH ?? null)) (bad++, console.error(k, 'refH differs'));
    if (JSON.stringify(fig.data.bed ?? null) !== JSON.stringify(data.bed ?? null)) (bad++, console.error(k, 'the bed kinds differ'));
    for (const [name, g] of Object.entries(geos)) {
      const G = fig.geometries[name];
      const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
      for (const a of Object.keys(g.attributes)) {
        n++;
        if (!same(g.attributes[a].array, G?.attributes[a]?.array)) (bad++, console.error(`${k}/${name}: ${a} differs`));
      }
      if (!!g.index !== !!G?.index || (g.index && !same(g.index.array, G.index.array))) (bad++, console.error(`${k}/${name}: index differs`));
    }
  }
  console.log(`ground cover figures: ${n} attributes, ${bad} differ`);
  process.exit(bad ? 1 : 0);
}
