/**
 * The spaceship (models/spaceship.js: her pressure hull, compartments, docking port, the engine room's cable fire) as
 * library files (FEAT-200, WP-E, code-to-files): her old builder at REV run for the scenes' parameters and her defaults,
 * a file each (generated/spaceship/<hash>: scripts/primFiles.mjs), which models/spaceship.js now reads. (Her drawing is
 * her own file, vehicles/air/spaceship: render/spaceship.js, over these voxels.)
 *
 *   node scripts/makeSpaceshipFiles.mjs           write them
 *   node scripts/makeSpaceshipFiles.mjs --check   the old builder's voxels against the file's, voxel by voxel (exit 1 past 10 %)
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '7190ba42';
// (and her fire, cargo and sealing set otherwise: they read the same file)
const extra = [
  { scene: 'no fire, no cargo, no sealing', params: { fireAfter: 0, cargo: false, autoSeal: false }, h: 0.2, owner: 0 },
  { scene: 'a fire after 5 s', params: { fireAfter: 5 }, h: 0.2, owner: 0 },
  // (test/spaceshipDrawn.test.js: a ship of another size, drawn as her voxels)
  { scene: 'the tests\' 24 m ship', params: { length: 24, fireAfter: 0 }, h: 0.2, owner: 0 },
];
await runMaker({ model: 'spaceship', rev: REV, extra, size: [40, 8, 20] });
