/**
 * The sea colossus of the Fantasy world (the Fantasy world's file, its place `colossus`) and the way
 * out to it: a robed giant of carved stone on a rock in the sea, a causeway of stone blocks out
 * to it, awash, and the waystone on the beach where it starts.
 *
 *  - seaColossus: the rock (weathered, from the sea floor up out of the water; barnacles in a
 *    pale crust round the waterline, weed under it, dark and wet where the waves wash), a dressed
 *    stone pedestal on it with a ledge round the giant's feet, a landing on its landward side a
 *    quarter metre over the still sea and steps from it up to the ledge. On the pedestal the
 *    giant: a hooded figure in a long robe, its cloak down its back, its right arm raised with a
 *    torch whose bowl burns (a heater with its light: a beacon over the sea), its left hand on
 *    the pommel of a sword standing point down before it. Sandstone, weathered grey-green and
 *    stained green at its hem: it takes heat and soot, cracks and spalls, and pieces broken off
 *    it fall (only its lowest layer is held, as the scanned statue's: models/statue.js).
 *    Its frame: x, z from the giant's centre, facing +x (rotation turns it); y up from the
 *    place's floor; `sea` the still sea's level in that frame, `bed` the sea's depth round the
 *    rock. The rock and the pedestal are what the sea's waves break on (they stand in it).
 *  - causeway: blocks of stone along +x from its start (at the landing) for `length` metres,
 *    their tops a quarter metre under the still sea (`top`), every few a higher one that stays
 *    dry (the waves wash over it); a stone post now and then along its side to keep to at high
 *    water. Solid down to its frame's floor (the sea floor under it).
 *  - waystone: a carved standing stone with a fire burning in an iron basket on it (a heater
 *    with its light), where the way out starts; with `to`, a portal (as a signpost's: E there
 *    takes you on). Where you come ashore in its place (its walk-in start), a few steps inland of
 *    it, facing out along `facing`.
 */
import { primModel } from './primFile.js';

// (its shape is files now: FEAT-200, WP-E; what its builder made at 9c705e08 for the scenes' parameters and its defaults,
// generated/seaColossus/<hash>: scripts/makeSeaColossusFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export const seaColossus = primModel('seaColossus', {
  label: 'Sea colossus (a stone giant on a rock in the sea)',
  // (its torch burning or not does not shape it: made burning, put out here)
  free: ['lit'],
  bake: { lit: true },
  pass(out, p) {
    if (!p.lit) out.heaters = [];
    return out;
  },
  params: {
    sea: { value: 9.25, min: 0, max: 30, step: 0.05, label: "The sea's level (its frame, m)" },
    bed: { value: 7.5, min: 2, max: 20, step: 0.1, label: "The sea's depth round the rock (m)" },
    rock: { value: 9.5, min: 5, max: 16, step: 0.1, label: 'The rock: radius (m)' },
    ledge: { value: 3.25, min: 1, max: 8, step: 0.05, label: 'The ledge at its feet: over the sea (m)' },
    scale: { value: 1.1, min: 0.3, max: 1.6, step: 0.05, label: 'The giant: scale (1 = 22 m to the crown)' },
    lit: { value: true, label: 'Its torch burning' },
  },
});

// (its shape is files now: FEAT-200, WP-E; what its builder made at 9c705e08 for the scenes' parameters and its defaults,
// generated/causeway/<hash>: scripts/makeSeaColossusFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export const causeway = primModel('causeway', {
  label: 'Causeway (stone blocks out through the sea, awash)',
  params: {
    length: { value: 80, min: 4, max: 200, step: 0.5, label: 'Length (m, along +x)' },
    width: { value: 3, min: 1, max: 6, step: 0.1, label: 'Width (m)' },
    sea: { value: 9.25, min: 0, max: 30, step: 0.05, label: "The sea's level (its frame, m)" },
    top: { value: -0.25, min: -1, max: 1, step: 0.05, label: 'Its top: over the still sea (m)' },
    dry: { value: 4, min: 0, max: 20, step: 1, label: 'Every so many blocks a dry one (0: none)' },
    posts: { value: 12, min: 0, max: 50, step: 1, label: 'A post along its side every (m; 0: none)' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Seed' },
  },
});

// (its shape is files now: FEAT-200, WP-E; what its builder made at 9c705e08 for the scenes' parameters and its defaults,
// generated/waystone/<hash>: scripts/makeSeaColossusFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export const waystone = primModel('waystone', {
  label: 'Waystone (a carved standing stone with a fire on it)',
  // (its fire, where it takes you and where you come ashore do not shape it: made with them all, the placement's here)
  free: ['lit', 'to', 'label', 'start', 'facing'],
  bake: { lit: true, to: 'there', start: true },
  pass(out, p, { h }) {
    if (!p.lit) out.heaters = [];
    out.portals = p.to ? out.portals.map((q) => ({ ...q, r: Math.max(1.2, h * 3), to: p.to, label: p.label })) : [];
    if (p.start) out.spawn = { ...out.spawn, yaw: (p.facing * Math.PI) / 180 };
    else delete out.spawn;
    return out;
  },
  params: {
    height: { value: 2.4, min: 1, max: 5, step: 0.1, label: 'Height (m)' },
    lit: { value: true, label: 'Its fire burning' },
    to: { value: '', label: 'Place it takes you to (none: a marker)' },
    label: { value: 'Waystone', label: 'What it says (its hint)' },
    start: { value: true, label: 'Where you come ashore in its place (walk-in start)' },
    facing: { value: 180, min: -180, max: 180, step: 5, label: 'Coming ashore: facing (degrees)' },
  },
});
