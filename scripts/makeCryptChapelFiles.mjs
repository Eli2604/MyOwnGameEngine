/**
 * The crypt chapel (models/cryptChapel.js: the underground church by the catacombs, its rock, nave, vault, apse, altar,
 * benches and torches) as library files (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scenes'
 * parameters and its defaults, a file each (generated/cryptChapel/<hash>-h<cm>: scripts/primFiles.mjs), which
 * models/cryptChapel.js reads.
 *
 *   node scripts/makeCryptChapelFiles.mjs           write them
 *   node scripts/makeCryptChapelFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '3b48ab19';
await runMaker({ model: 'cryptChapel', rev: REV, def: {}, size: [40, 8, 30], extra: [{ scene: 'no benches, a short passage', params: { benches: 0, passage: 3 }, h: 0.2, owner: 0 }] });
