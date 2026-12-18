// The sea creatures' figure (render/seaLife.js before GY part 5 built them in code): the octopus (its mantle, head, eye
// and its arms' six segments, tapering), the shark (its body of revolution, fins and tail, grey over white by vertex),
// the jellyfish (its bell and its tentacles), the crab and the ray; each geometry as the renderer drew it, taken from
// the old renderer built over a reef (seaGolden.mjs seaPoses). A variant a creature.
//   node scripts/creatureFigures/makeSeaCreatures.mjs <out.glb>
import { writeFileSync } from 'node:fs';
import { repo, oldModule } from './lib.mjs';
import { seaPoses } from './seaGolden.mjs';
export const SEA_REV = process.env.REV ?? 'd6cc48a5';
export const SEA_VARIANTS = {
  octopus: ['octopusMantle', 'octopusHead', 'octopusEye', 'octopusArm0', 'octopusArm1', 'octopusArm2', 'octopusArm3', 'octopusArm4', 'octopusArm5'],
  shark: ['shark'],
  jellyfish: ['jellyBell', 'jellyTentacles'],
  crab: ['crab'],
  ray: ['ray'],
};
/** The geometries the renderer R built (its first octopus's, its shark's, its instanced jellies', crabs', rays'): key → BufferGeometry. */
export async function seaCreatureGeometries(R) {
  let G = null;
  await seaPoses(R, 1, (r) => {
    const F = r.octopi.values().next().value;
    const [mantle, head, eye] = F.root.children;
    G = {
      octopusMantle: mantle.geometry, octopusHead: head.geometry, octopusEye: eye.geometry,
      ...Object.fromEntries(F.segMeshes.map((m, j) => [`octopusArm${j}`, m.geometry])),
      shark: r.sharkGeo,
      jellyBell: r.small.jelly.geometry, jellyTentacles: r.small.tent.geometry, crab: r.small.crab.geometry, ray: r.small.ray.geometry,
    };
  });
  return G;
}
/** The old renderer's geometries (seaLife.js at SEA_REV). */
export const oldSeaCreatures = async (rev = SEA_REV) => seaCreatureGeometries((await oldModule(rev, 'src/render/seaLife.js')).SeaLifeRenderer);

if (process.argv[1]?.endsWith('makeSeaCreatures.mjs')) {
  const dest = process.argv[2];
  if (!dest) throw new Error('usage: makeSeaCreatures.mjs <out.glb>');
  const { writeFigure } = await repo('src/objects/figureFile.js');
  const G = await oldSeaCreatures();
  const variants = Object.fromEntries(Object.entries(SEA_VARIANTS).map(([k, g]) => [k, { geometries: g }]));
  const out = writeFigure({
    name: 'sea-creatures',
    geometries: G,
    data: {
      kind: 'seaCreatures',
      unit: 'the octopus in its own frame (× 1.6 × 0.85 × its size), its arm segments 0.07 long along +x from their joint; the shark 1 long along +z (× its length); the jellyfish’s bell and the crab and ray 1 across (× theirs)',
      default: 'octopus',
      variants,
    },
  });
  writeFileSync(dest, out);
  console.log('sea creatures: geometries', Object.keys(G).length, 'bytes', out.length);
}
