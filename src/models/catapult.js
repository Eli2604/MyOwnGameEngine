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

export default {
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
  build(p, ctx = {}) {
    const oak = { material: 'oak', color: [0.42, 0.3, 0.18], density: 0.8 };
    const dark = { material: 'oak', color: [0.3, 0.21, 0.12], density: 0.8 };
    const iron = { material: 'steel', color: [0.22, 0.22, 0.23] };
    const W = 0.8, L = 2.4, AX = 1.5; // half width, half length, the axle's height
    const prims = [
      // the base frame: two long beams, cross beams
      { shape: 'box', min: [-W, 0.3, -L], max: [-W + 0.25, 0.55, L], ...oak },
      { shape: 'box', min: [W - 0.25, 0.3, -L], max: [W, 0.55, L], ...oak },
      { shape: 'box', min: [-W, 0.3, -L], max: [W, 0.55, -L + 0.25], ...oak },
      { shape: 'box', min: [-W, 0.3, L - 0.25], max: [W, 0.55, L], ...oak },
      { shape: 'box', min: [-W, 0.3, 0.3], max: [W, 0.55, 0.55], ...oak },
      // the wheels
      ...[-1, 1].flatMap((s) => [-1, 1].map((f) => ({ shape: 'box', min: [s * (W + 0.02) - (s > 0 ? 0 : 0.12), 0, f * 1.7 - 0.3], max: [s * (W + 0.02) + (s > 0 ? 0.12 : 0), 0.6, f * 1.7 + 0.3], ...dark }))),
      // the uprights and the crossbar (the stop, padded)
      { shape: 'box', min: [-W, 0.55, 0.3], max: [-W + 0.22, AX + 1.6, 0.55], ...oak },
      { shape: 'box', min: [W - 0.22, 0.55, 0.3], max: [W, AX + 1.6, 0.55], ...oak },
      { shape: 'box', min: [-W, AX + 1.4, 0.3], max: [W, AX + 1.62, 0.55], ...oak },
      { shape: 'box', min: [-W + 0.22, AX + 1.36, 0.25], max: [W - 0.22, AX + 1.46, 0.3], material: 'fabric', color: [0.5, 0.42, 0.3] },
      // the axle bearers, the windlass at the back
      { shape: 'box', min: [-W, AX - 0.15, -0.6], max: [W, AX + 0.05, -0.4], ...dark },
      { shape: 'box', min: [-W - 0.1, 0.55, -L + 0.3], max: [-W + 0.12, 1.2, -L + 0.5], ...oak },
      { shape: 'box', min: [W - 0.12, 0.55, -L + 0.3], max: [W + 0.1, 1.2, -L + 0.5], ...oak },
      { shape: 'box', min: [-W - 0.4, 0.95, -L + 0.33], max: [W + 0.4, 1.1, -L + 0.47], ...iron },
      // the bolt pile behind it, the brazier beside it
      { shape: 'box', min: [-0.7, 0, -L - 3.2], max: [0.7, 0.35, -L - 2.4], material: 'oak', color: [0.5, 0.36, 0.22], density: 0.4 },
    ];
    // (drawn from its file, 📦 vehicles/siege/catapult-frame, render/catapult.js: its voxels hidden under it, simulated still;
    // where they burn or are blown away the file gives way to them. The pile drawn as bolts, render/catapult.js)
    for (const q of prims) q.hidden = true;
    // the crew: two at the windlass, the loader at the pile, the torch at the brazier, the commander
    // to the side, the release man by the arm
    const crew = p.crew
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
    const br = moved(brazierModel.build({ height: 0.9, radius: 0.3, lit: true, smoke: 0.2 }, { h: ctx.h }), [2.4, 0, -2.6]);
    return {
      prims: [...prims, ...br.prims],
      enemies: crew,
      heaters: br.heaters,
      catapult: { pivot: [0, AX, -0.5], arm: p.arm, power: p.power, release: p.release, interval: p.interval, burning: p.burning, side: p.side, pile: [0, 0.35, -L - 2.8], brazier: [2.4, 0.9, -2.6], windlass: [0, 1.02, -L + 0.4] },
    };
  },
};
