/**
 * The altar crypt under the dust (models/dustyAltar.js: its rock, gallery, chamber, steps, dais, altar, candle stands
 * and torches) as library files (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scene's parameters
 * and its defaults, a file each (generated/dustyAltar/<hash>-h<cm>: scripts/primFiles.mjs), which models/dustyAltar.js
 * reads; its dust, the map under it and its cobwebs stay the placement's (its pass).
 *
 *   node scripts/makeDustyAltarFiles.mjs           write them
 *   node scripts/makeDustyAltarFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '16f1383c';
await runMaker({
  model: 'dustyAltar', rev: REV, def: {}, size: [14, 6, 24], extra: [
    { scene: 'thick dust, no map, no webs, a clean gallery', params: { dust: 5, map: false, webs: false, galleryDust: 0 }, h: 0.1, owner: 0 },
    { scene: 'no torches, a short gallery', params: { torches: false, gallery: 2 }, h: 0.1, owner: 0 },
  ],
});
