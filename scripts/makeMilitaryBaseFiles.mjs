/**
 * The military base's buildings (models/militaryBase.js: the headquarters, the barracks huts, the helipad, the guard post
 * at the gate) as library files (FEAT-200, WP-E, code-to-files): their old builders at REV run for the scenes' parameters
 * and their defaults, a file each (generated/<model>/<hash>-h<cm>: scripts/primFiles.mjs), which militaryBase.js reads.
 * (Its blast walls and roads stay code: kinds of any length, a box or two each: a layout with parameters, as the
 * brazier's, would be their way.)
 *
 *   node scripts/makeMilitaryBaseFiles.mjs [model…]           write them (all four, or those named)
 *   node scripts/makeMilitaryBaseFiles.mjs [model…] --check   the old builders' voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? 'f015e5af';
const MODELS = {
  hqBuilding: { size: [30, 14, 20], extra: [{ scene: 'a door to nowhere', params: { width: 14, depth: 8, doorX: -3, doorTo: '' }, h: 0.5, owner: 6 }] },
  barracks: { size: [20, 8, 14] },
  helipad: { size: [20, 6, 20] },
  guardPost: { size: [16, 8, 16], extra: [{ scene: 'Kilo, no remote, lockdown', params: { roadWidth: 6, side: '-z', unit: 'Kilo', remote: false, lockdown: true }, h: 0.5, owner: 14 }] },
};
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
for (const [model, o] of Object.entries(MODELS)) if (!only.length || only.includes(model)) await runMaker({ model, rev: REV, def: { module: 'militaryBase' }, ...o });
