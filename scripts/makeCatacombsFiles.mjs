/**
 * The catacombs (models/catacombs.js) as library files (FEAT-200, WP-E, code-to-files): its old builder at REV run for each
 * set of parameters the scenes place it with (the fantasy island's and the intro's catacombs under the church), its prims
 * a file each (generated/catacombs/<hash>: scripts/primFiles.mjs), which models/catacombs.js now reads.
 *
 *   node scripts/makeCatacombsFiles.mjs           write them
 *   node scripts/makeCatacombsFiles.mjs --check   the old builder's voxels against the file's, by material (exit 1 past 10 %)
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? 'fc89c188';
await runMaker({ model: 'catacombs', rev: REV, size: [44, 6, 44] });
