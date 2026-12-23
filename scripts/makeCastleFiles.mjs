/**
 * The castle (models/castle.js: its curtain wall, towers, gatehouse, portcullis and gates, keep, hall, stables, well,
 * hoarding) as library files (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scenes' parameters and
 * its defaults, a file each (generated/castle/<hash>-h<cm>: scripts/primFiles.mjs), which models/castle.js reads; its
 * portcullis's and gates' state stay the placement's (its pass).
 *
 *   node scripts/makeCastleFiles.mjs           write them
 *   node scripts/makeCastleFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '482bb6a5';
const fantasy = { width: 24, depth: 26, keepHeight: 11, well: false, hall: false, foundation: 6 };
await runMaker({
  model: 'castle', rev: REV, def: {}, size: [44, 22, 44], extra: [
    // (test/fantasy.test.js's: the fantasy castle with its portcullis down; its gates shut)
    { scene: 'the fantasy castle, portcullis down, gates shut', params: { ...fantasy, portcullisDown: true, gateOpen: false }, h: 0.3, owner: 1 },
  ],
});
