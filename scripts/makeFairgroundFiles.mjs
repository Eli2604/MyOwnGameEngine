/**
 * The fairground (models/fairground.js: its path, the balloon seller's cart, the darts stall and board, the jellies'
 * table, the water bed's shop and frame) as a library file (FEAT-200, WP-E, code-to-files): its old builder at REV run
 * for the scene's parameters and its defaults (no parameter shapes it: one file a voxel size,
 * generated/fairground/<hash>-h<cm>: scripts/primFiles.mjs), which models/fairground.js reads; its soft bodies, its man
 * and its run stay code (its pass).
 *
 *   node scripts/makeFairgroundFiles.mjs           write it
 *   node scripts/makeFairgroundFiles.mjs --check   the old builder's voxels against the file's, voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? 'e381db53';
await runMaker({
  model: 'fairground', rev: REV, def: {}, size: [26, 6, 14], extra: [
    { scene: 'fewer balloons, no man, quicker darts', params: { balloons: 3, board: 5, dartEvery: 1.5, carried: false }, h: 0.15, owner: 0 },
  ],
});
