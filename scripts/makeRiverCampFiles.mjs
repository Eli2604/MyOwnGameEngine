/**
 * The river patrol base (models/riverCamp.js: its tents, fire ring, sandbags, jetty and footbridge) as library files
 * (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scenes' parameters and its defaults, a file each
 * (generated/riverCamp/<hash>-h<cm>: scripts/primFiles.mjs), which models/riverCamp.js reads.
 *
 *   node scripts/makeRiverCampFiles.mjs           write them
 *   node scripts/makeRiverCampFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '16f1383c';
await runMaker({ model: 'riverCamp', rev: REV, def: {}, size: [40, 10, 60] });
