/**
 * A siege catapult (PLAN2 H): a mangonel on a timber frame, its throwing arm on an axle between two
 * uprights (a padded crossbar stops it), wound down by a windlass at the back against twisted rope
 * springs; a cup at the arm's end takes a bolt (an iron-headed shaft, its head wrapped in pitch
 * tow); a pile of bolts behind it, a brazier to light them.
 *
 * Its crew (sim/catapult.js): two men haul the arm down on the windlass, one carries a bolt from the
 * pile and loads it, one lights its head at the brazier and holds the torch to it, the commander
 * calls "Loose!", and one cuts the release cord: the arm swings by the springs' energy, the bolt
 * flies (burning: it sets what it hits alight). It faces +z: it throws that way.
 */
import brazierModel from './brazier.js';
import { primModel } from './primFile.js';

/** A model's parts moved by d (its prims' points, its heaters; a file's prim, its bounds and tests: the brazier's). */
function moved(built, d) {
  const add = (p) => (p ? [p[0] + d[0], p[1] + d[1], p[2] + d[2]] : p);
  const sh = (f) => (f ? (x, y, z) => f(x - d[0], y - d[1], z - d[2]) : f);
  return {
    prims: built.prims.map((q) => ({
      ...q,
      ...(q.min ? { min: add(q.min), max: add(q.max) } : {}),
      ...(q.a ? { a: add(q.a), b: add(q.b) } : {}),
      ...(q.c ? { c: add(q.c) } : {}),
      ...(q.bounds ? { bounds: q.bounds.map(add) } : {}),
      ...(q.test ? { test: sh(q.test) } : {}),
      ...(q.densityAt ? { densityAt: sh(q.densityAt) } : {}),
    })),
    heaters: (built.heaters ?? []).map((h) => ({ ...h, pos: add(h.pos) })),
  };
}

// (its frame's shape is a file now: FEAT-200, WP-E; what its builder laid at 24d18cbb (the brazier left out: its own
// file), generated/catapult/<hash>-h<cm>: scripts/makeCatapultFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js.
// Drawn from 📦 vehicles/siege/catapult-frame over its voxels, hidden, as before: render/catapult.js)
export default primModel('catapult', {
  label: 'Catapult (a mangonel, with its crew)',
  params: {
    arm: { value: 4.2, min: 2.5, max: 7, step: 0.1, label: 'Arm length (m)' },
    power: { value: 20000, min: 2000, max: 100000, step: 500, label: 'Spring energy (J)' },
    release: { value: 52, min: 30, max: 75, step: 1, label: 'Release at (° from the vertical, forward)' },
    interval: { value: 30, min: 10, max: 300, step: 1, label: 'A shot every (s)' },
    burning: { value: true, label: 'Burning bolts' },
    crew: { value: true, label: 'Its crew (5 men)' },
    side: { value: 'red', options: ['red', 'blue', 'green'], label: 'Side' },
  },
  // (its arm, spring, release, rate, bolts, crew and side do not shape its frame: its file the same for all; its crew,
  // its brazier (its own file, models/brazier.js) and what sim/catapult.js works it by are put in here)
  free: ['arm', 'power', 'release', 'interval', 'burning', 'crew', 'side'],
  pass(out, p, { h }) {
    const W = 0.8, L = 2.4, AX = 1.5; // half width, half length, the axle's height
    // the crew: two at the windlass, the loader at the pile, the torch at the brazier, the commander
    // to the side, the release man by the arm
    out.enemies = p.crew
      ? [
          { role: 'winder', p: [-W - 0.7, 0, -L + 0.4] },
          { role: 'winder', p: [W + 0.7, 0, -L + 0.4] },
          { role: 'loader', p: [-1.2, 0, -L - 1.6] },
          { role: 'torch', p: [2.4, 0, -1.2] },
          { role: 'commander', p: [-3.0, 0, 1.0] },
          { role: 'release', p: [W + 0.6, 0, 0.0] },
        ].map((c, k) => ({ p: c.p, catapultCrew: { role: c.role, k }, guardCtl: true, loadout: 'unarmed', kit: { primary: 'none' }, side: p.side }))
      : [];
    // the brazier the bolts are lit at (models/brazier.js, a hot charcoal fire)
    const br = moved(brazierModel.build({ height: 0.9, radius: 0.3, lit: true, smoke: 0.2 }, { h }), [2.4, 0, -2.6]);
    out.prims.push(...br.prims);
    out.heaters = br.heaters;
    out.catapult = { pivot: [0, AX, -0.5], arm: p.arm, power: p.power, release: p.release, interval: p.interval, burning: p.burning, side: p.side, pile: [0, 0.35, -L - 2.8], brazier: [2.4, 0.9, -2.6], windlass: [0, 1.02, -L + 0.4] };
    return out;
  },
});
