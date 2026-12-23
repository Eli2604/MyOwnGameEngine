/**
 * The building hallway (models/hallway.js: the gas pipe burst, the offices, the camp headquarters' corridor) as library
 * files (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scenes' parameters and its defaults, a file
 * each (generated/hallway/<hash>: scripts/primFiles.mjs), which models/hallway.js now reads.
 *
 *   node scripts/makeHallwayFiles.mjs           write them
 *   node scripts/makeHallwayFiles.mjs --check   the old builder's voxels against the file's, voxel by voxel (exit 1 past 10 %)
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '96ffe937';
// (and its burst, way out, extinguisher and sprinklers set otherwise: they read the same file)
const extra = [
  { scene: 'burst by fire only, powder, no way out', params: { burstTrigger: 'only by fire or blast', extinguisher: 'powder', sprinklers: false }, h: 0.1, owner: 0 },
  { scene: 'burst after 5 s at 300 kW, a way out', params: { burstAfter: 5, burstPower: 300000, exitTo: 'street', exitLabel: 'Door: the street' }, h: 0.1, owner: 0 },
];
// (and the tests' hallways: test/hallway.test.js, gpuAir.test.js, rooms.test.js)
for (const params of [{ length: 7 }, { length: 7, pipeIn: 'wall', ceiling: 'plain' }, { length: 6 }, { length: 8 }]) extra.push({ scene: `the tests' ${JSON.stringify(params)}`, params, h: 0.1, owner: 0 });
await runMaker({ model: 'hallway', rev: REV, extra, size: [40, 8, 30] });
