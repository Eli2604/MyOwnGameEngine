/**
 * The sea colossus's place (models/seaColossus.js: the stone giant on its rock, the causeway out to it, the waystone on
 * the shore) as library files (FEAT-200, WP-E, code-to-files): their old builders at REV run for the scenes' parameters
 * and their defaults, a file each (generated/<model>/<hash>: scripts/primFiles.mjs), which models/seaColossus.js reads.
 *
 *   node scripts/makeSeaColossusFiles.mjs [model…]           write them (all three, or those named)
 *   node scripts/makeSeaColossusFiles.mjs [model…] --check   the old builders' voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '9c705e08';
const MODELS = {
  seaColossus: { size: [50, 46, 50], extra: [{ scene: 'its torch out', params: { sea: 8.75, bed: 7.5, rock: 9.5, lit: false }, h: 0.5, owner: 1 }] },
  causeway: { size: [180, 14, 20] },
  waystone: { size: [10, 6, 10], extra: [{ scene: 'a marker, unlit, no start', params: { lit: false, to: '', start: false }, h: 0.5, owner: 3 }, { scene: 'to the harbour, facing east', params: { to: 'harbour', label: 'Waystone: the harbour', facing: 90 }, h: 0.25, owner: 0 }] },
};
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
for (const [model, o] of Object.entries(MODELS)) if (!only.length || only.includes(model)) await runMaker({ model, rev: REV, def: { module: 'seaColossus' }, ...o });
