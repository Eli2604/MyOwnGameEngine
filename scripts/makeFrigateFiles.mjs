/**
 * The frigate's hull at her berth (models/frigate.js: her keel, planking and hold, gunports, decks, ladders, masts'
 * feet, guns, capstan, galley, wheel and boat, all hidden: drawn by render/frigate.js) as library files (FEAT-200,
 * WP-E, code-to-files): her old builder at REV run for the scenes' parameters and her defaults, a file each
 * (generated/frigate/<hash>-h<cm>: scripts/primFiles.mjs), which models/frigate.js reads. At sea (`hull` off) she lays
 * nothing: no file. Her flag, sails, crew, load and boat's way stay the placement's (her pass).
 *
 *   node scripts/makeFrigateFiles.mjs           write them
 *   node scripts/makeFrigateFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? 'ba9d7d29';
await runMaker({
  model: 'frigate', rev: REV, def: { module: 'frigate' }, size: [60, 16, 20], extra: [
    // (test/frigate.test.js's; and her gear, load and crew, which do not shape her)
    { scene: 'the test\'s, at 0.25 m', params: {}, h: 0.25, owner: 0 },
    { scene: 'British, veteran crew, rum aboard, her boat to the village', params: { nation: 'britain', crewLevel: 'veteran', cargo: 'rum', cargoKg: 20000, powder: 3000, boatTo: 'village', boatLabel: 'Ashore', sails: 'furled' }, h: 0.25, owner: 2 },
    { scene: 'unfurnished', params: { furnished: false }, h: 0.25, owner: 0 },
  ],
});
