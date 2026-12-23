/**
 * Catacombs (after the quarries under Paris): galleries cut into the limestone
 * bedrock on a grid, low and flat-ceilinged (or vaulted), with a sandy floor and
 * the black guide line along the ceiling. Long stretches are lined with ossuary
 * walls of stacked bones up to just under the ceiling (drawn as bones by
 * render/ossuary.js), others with masonry or bare rock; engraved tablets, some on
 * white pedestals; burial chambers at some crossings with bone walls, a round
 * pillar of bones ("tonneau") and coffins, niches in the walls with bones and old cloth, wooden coffins,
 * wooden doors (one locked), and burning torches on the walls every few metres
 * (each a small flame that lights its surroundings and uses oxygen: with the
 * entrance closed, the air slowly goes bad and the torches dim).
 *
 * A phoenix (`phoenix`): a dungeon cell at the far end of the catacombs, a short
 * dead-end gallery closed by a locked iron-barred gate, with a stone perch on which
 * the bird sits (it is a creature, not voxels: see ai/phoenix.js and
 * render/phoenix.js). The gate takes the jailer's key (models/enemy.js `key`).
 *
 * Walls are only a couple of voxels thick around each passage, so the
 * solid volume (and the simulation) stays small.
 */
/*
 * Its shape is files now (FEAT-200, WP-E, code-to-files): what this model's builder made (at fc89c188) for each set of
 * parameters the scenes place it with, generated/catacombs/<hash> (scripts/makeCatacombsFiles.mjs,
 * scripts/primFiles.mjs), its voxels and what else it built read from the file (models/primFile.js). Another set of
 * parameters wants its file made (the script, with it added to the scenes or its cases).
 */
import { primModel } from './primFile.js';

export default primModel('catacombs', {
  label: 'Catacombs',
  // (where its stairs lead does not shape it: its portal's `to` the placement's, none when it leads nowhere)
  free: ['exitTo'],
  bake: { exitTo: 'up' },
  pass(out, p) {
    out.portals = p.exitTo ? (out.portals ?? []).map((q) => ({ ...q, to: p.exitTo })) : [];
    return out;
  },
  params: {
    cellsX: { value: 4, min: 1, max: 6, step: 1, label: 'Passages along X' },
    cellsZ: { value: 4, min: 1, max: 6, step: 1, label: 'Passages along Z' },
    cell: { value: 5, min: 3, max: 8, step: 0.5, label: 'Spacing (m)' },
    width: { value: 1.8, min: 1, max: 3, step: 0.1, label: 'Passage width (m)' },
    ossuary: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Share of walls of stacked bones (ossuary)' },
    height: { value: 2.3, min: 2, max: 4, step: 0.1, label: 'Height (m)' },
    ceiling: { value: 'flat', options: ['flat', 'vaulted'], label: 'Ceiling' },
    masonry: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Share of the other walls in masonry (else bare rock)' },
    torchSpacing: { value: 4, min: 2, max: 10, step: 0.5, label: 'Torch spacing (m)' },
    entranceOpen: { value: true, label: 'Entrance open to the surface' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Random seed' },
    exitTo: { value: '', label: 'Zone the entrance stairs lead up to (empty: none)' },
    phoenix: { value: true, label: 'A phoenix locked in a dungeon cell (needs ~5.5 m free beyond the far end)' },
  },
});
