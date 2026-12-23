/**
 * The castle's court (models/castleCourt.js: the pond and its fountain wall, the ditch, the drawbridge and its windlass)
 * as library files (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scenes' and the tests' parameters
 * and its defaults, a file each (generated/castleCourt/<hash>-h<cm>: scripts/primFiles.mjs), which
 * models/castleCourt.js reads; its spouts' flow and its drawbridge up or down stay the placement's (its pass).
 *
 *   node scripts/makeCastleCourtFiles.mjs           write them
 *   node scripts/makeCastleCourtFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '8d06aff6';
await runMaker({
  model: 'castleCourt', rev: REV, def: {}, size: [44, 12, 30], extra: [
    // (test/castleCourt.test.js's and test/shores.test.js's: the defaults at 0.3 m, put up 4.5 m)
    { scene: 'the tests\' court, put up 4.5 m', params: {}, h: 0.3, owner: 0, y: 4.5 },
    { scene: 'raised, its spouts pouring harder', params: { raised: true, spoutRate: 1.5 }, h: 0.3, owner: 0, y: 4.5 },
  ],
});
