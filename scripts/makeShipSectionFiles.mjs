/**
 * The ship section (models/shipSection.js: a box ship's hull, two decks of corridors and cabins, their doors, the stair,
 * the fuel line and the sea-water main) as library files (FEAT-200, WP-E, code-to-files): its old builder at REV run
 * for the scenes' and the tests' parameters and its defaults, a file each (generated/shipSection/<hash>-h<cm>:
 * scripts/primFiles.mjs), which models/shipSection.js reads; its burst, sprinklers, stores and ladder stay code (pass).
 *
 *   node scripts/makeShipSectionFiles.mjs           write them
 *   node scripts/makeShipSectionFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '39ad647f';
await runMaker({
  model: 'shipSection', rev: REV, def: {}, size: [20, 8, 10], extra: [
    // (test/decompression.test.js's and test/rooms.test.js's)
    { scene: 'the tests\' 12 m section', params: { length: 12, beam: 6, burstAfter: 9999 }, h: 0.2, owner: 0 },
    { scene: 'sprinklers, no stores, no blast, no ladder, a cooler burst', params: { sprinklers: true, cargo: false, burstBlast: 0, upTo: '', burstPower: 80000, burstAfter: 5 }, h: 0.2, owner: 0 },
    { scene: 'unfurnished', params: { furnished: false }, h: 0.2, owner: 0 },
  ],
});
