/**
 * The carrier's below decks (models/carrier.js carrierBelow: passageways, the gas line, sprinklers, the server room) as
 * library files (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scenes' parameters and its defaults,
 * a file each (generated/carrierBelow/<hash>: scripts/primFiles.mjs), which models/carrier.js now reads.
 *
 *   node scripts/makeCarrierBelowFiles.mjs           write them
 *   node scripts/makeCarrierBelowFiles.mjs --check   the old builder's voxels against the file's, voxel by voxel (exit 1 past 10 %)
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? 'a464b647';
// (and its fire, gas line and systems set otherwise: test/carrier.test.js's rack fire after 1 s; the burst elsewhere, no sprinklers)
const extra = [
  { scene: 'test: rack fire after 1 s', params: { rackFireAfter: 1 }, h: 0.2, owner: 0 },
  { scene: 'burst at 0.7, no sprinklers', params: { gasPipeBurstAt: 0.7, gasPipePower: 300000, gasPipeBurstAfter: 60, sprinklers: false, inertSystem: false }, h: 0.2, owner: 0 },
  { scene: 'gas line only by fire', params: { gasPipeBurst: 'only by fire or blast' }, h: 0.2, owner: 0 },
  // (a second carrier's below decks: models/carrier.js gives its ladder down its own zone, test/carrierObject.test.js)
  { scene: 'a second carrier', params: { downTo: 'lower2', upTo: '..' }, h: 0.2, owner: 0 },
];
await runMaker({ model: 'carrierBelow', rev: REV, def: { module: 'carrier' }, extra });
