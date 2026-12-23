/**
 * The water works (models/waterWorks.js: the spout, the hose jet, the sluice and its pond, the water wheel and its race,
 * the tipping trough's frame) as library files (FEAT-200, WP-E, code-to-files): their old builders at REV run for the
 * scenes' and the tests' parameters and their defaults, a file each (generated/<model>/<hash>-h<cm>:
 * scripts/primFiles.mjs), which models/waterWorks.js reads; their water (spouts, jets, gates, ponds, mills) stays code.
 *
 *   node scripts/makeWaterWorksFiles.mjs [model…]           write them (all five, or those named)
 *   node scripts/makeWaterWorksFiles.mjs [model…] --check   the old builders' voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '3b48ab19';
// (test/waterForce.test.js's at h 0.25)
const t = (scene, params, owner = 0) => ({ scene, params, h: 0.25, owner });
const MODELS = {
  spout: { size: [6, 6, 6], extra: [t('a pipe pouring wide, from 5 s to 60 s', { kind: 'pipe', flow: 3, speed: 1.2, spread: 0.8, from: 5, until: 60 })] },
  hoseJet: { size: [8, 6, 6], extra: [t('the test\'s jet aimed down', { from: 1, elevation: -6 }), t('the test\'s jet level', { from: 1, elevation: 0, height: 1.25 }, 2)] },
  sluice: { size: [40, 8, 40], extra: [
    t('the test\'s pond', { openAt: 4, length: 12, width: 9, depth: 1.6, wallHeight: 2, gateWidth: 2.4 }),
    t('a flushing gate with a stream in, a yard and its walls', { refill: 400, reclose: true, apron: 6, apronWalls: 0.6 }),
  ] },
  waterWheel: { size: [50, 10, 12], extra: [
    t('the test\'s undershot', { kind: 'undershot', flow: 120, raceLength: 14 }),
    t('the test\'s overshot', { kind: 'overshot', flow: 30, load: 400 }),
  ] },
  tipFrame: { size: [6, 6, 6] },
};
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
for (const [model, o] of Object.entries(MODELS)) if (!only.length || only.includes(model)) await runMaker({ model, rev: REV, def: { module: 'waterWorks' }, ...o });
