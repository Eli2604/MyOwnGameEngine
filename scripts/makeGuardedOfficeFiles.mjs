/**
 * The guarded office (models/surveillance.js guardedOffice: its floor, walls, roof, rooms, windows and doors) as library
 * files (FEAT-200, WP-E, code-to-files): its old builder at REV run for the scene's parameters and its defaults, a file
 * each (generated/guardedOffice/<hash>-h<cm>: scripts/primFiles.mjs), which models/surveillance.js reads. (The
 * cameras, cabinets, racks, monitors and mirrors stay code: a box or two each, shaped by their many parameters.)
 *
 *   node scripts/makeGuardedOfficeFiles.mjs           write them
 *   node scripts/makeGuardedOfficeFiles.mjs --check   the old builder's voxels against the files', voxel by voxel
 */
import { runMaker } from './primFiles.mjs';

export const REV = process.env.REV ?? '7ee04adf';
await runMaker({
  model: 'guardedOffice', rev: REV, def: { module: 'surveillance', export: 'SURVEIL_MODELS.guardedOffice' }, size: [18, 6, 12], extra: [
    { scene: 'brick, red', params: { wallMaterial: 'brick', color: '#a05040' }, h: 0.25, owner: 0 },
    { scene: 'at 0.2 m', params: {}, h: 0.2, owner: 0 },
  ],
});
