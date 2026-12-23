/**
 * The catapult's frame (models/catapult.js: its beams, wheels, uprights, crossbar, axle bearers, windlass and bolt pile,
 * hidden voxels under 📦 vehicles/siege/catapult-frame) as a library file (FEAT-200, WP-E, code-to-files): its old
 * builder at REV run for the scenes' parameters and its defaults (none shapes it: one file a voxel size,
 * generated/catapult/<hash>-h<cm>: scripts/primFiles.mjs), the brazier left out (its own file, models/brazier.js, which
 * the catapult's pass puts beside it with its crew and what sim/catapult.js works it by).
 *
 *   node scripts/makeCatapultFiles.mjs           write it
 *   node scripts/makeCatapultFiles.mjs --check   the old builder's voxels against the file's and the brazier's, voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '24d18cbb';
// (its frame: the old builder's first 18 prims; the brazier's after them)
const FRAME = 18;
await runMaker({
  model: 'catapult', rev: REV, def: { strip: (b) => ({ ...b, prims: b.prims.slice(0, FRAME), heaters: [] }) }, size: [12, 6, 16], extra: [
    { scene: 'no crew, a blue one, cold bolts', params: { crew: false, side: 'blue', burning: false, arm: 5, power: 40000 }, h: 0.25, owner: 0 },
  ],
});
