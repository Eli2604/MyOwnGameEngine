import car from './car.js';
import { tuningTable } from '../rig/rigTuning.js';

// its size and tank: the placement's defaults are its rig file's (public/examples/rigs/suv.rig.json, tuning 'body.*';
// FEAT-206: sim/suvDynamics.js reads the same)
const BODY = tuningTable('suv#suv');
const body = (k) => BODY[`body.${k}`].value;

/**
 * A large luxury SUV (docs/plans/history/PLAN1.md 11): the class of a ~4.93 m, 2.1 t all-wheel-drive SUV with a turbo
 * V6, an 8-speed automatic and air suspension; an original vehicle ("Luxury SUV"), no brand's.
 *
 * Its body is the car model's (models/car.js) at its size; it drives on its own dynamics, per
 * wheel (sim/suvDynamics.js: its corners, tyres, converter, gearbox, coupling, ABS, ESP). Its
 * parts (`SUV_PARTS`: what it is made of, each with its mass and where it is) are the list its
 * hits, dents and detachment will go by.
 */
export const SUV_PARTS = [
  { id: 'body', kind: 'shell', mass: 420, box: [[-2.47, 0.3, -0.99], [2.47, 1.0, 0.99]] },
  { id: 'cabin', kind: 'glasshouse', mass: 60, box: [[-1.6, 1.0, -0.9], [1.0, 1.7, 0.9]] },
  { id: 'doorFL', kind: 'door', mass: 32, box: [[0.05, 0.35, -0.99], [1.05, 1.15, -0.85]], hinge: 'front' },
  { id: 'doorFR', kind: 'door', mass: 32, box: [[0.05, 0.35, 0.85], [1.05, 1.15, 0.99]], hinge: 'front' },
  { id: 'doorRL', kind: 'door', mass: 28, box: [[-1.0, 0.35, -0.99], [0.05, 1.15, -0.85]], hinge: 'front' },
  { id: 'doorRR', kind: 'door', mass: 28, box: [[-1.0, 0.35, 0.85], [0.05, 1.15, 0.99]], hinge: 'front' },
  { id: 'bonnet', kind: 'bonnet', mass: 18, box: [[1.0, 0.95, -0.9], [2.4, 1.05, 0.9]], hinge: 'rear' },
  { id: 'tailgate', kind: 'tailgate', mass: 30, box: [[-2.47, 0.6, -0.85], [-2.3, 1.65, 0.85]], hinge: 'top' },
  { id: 'bumperF', kind: 'bumper', mass: 9, box: [[2.35, 0.25, -0.99], [2.47, 0.6, 0.99]] },
  { id: 'bumperR', kind: 'bumper', mass: 9, box: [[-2.47, 0.25, -0.99], [-2.35, 0.6, 0.99]] },
  { id: 'engine', kind: 'engine', mass: 190, box: [[1.2, 0.4, -0.5], [2.2, 0.95, 0.5]] },
  { id: 'gearbox', kind: 'gearbox', mass: 85, box: [[0.6, 0.3, -0.25], [1.2, 0.7, 0.25]] },
  { id: 'radiator', kind: 'radiator', mass: 8, box: [[2.2, 0.4, -0.6], [2.32, 0.85, 0.6]] },
  { id: 'tank', kind: 'tank', mass: 15, box: [[-1.4, 0.3, -0.6], [-0.6, 0.55, 0.6]] },
  ...['FL', 'FR', 'RL', 'RR'].map((c, i) => ({ id: 'corner' + c, kind: 'corner', mass: 45, corner: i, box: [[(i < 2 ? 1 : -1) * 1.45 - 0.37, 0, (i % 2 ? 1 : -1) * 0.835 - 0.15], [(i < 2 ? 1 : -1) * 1.45 + 0.37, 0.74, (i % 2 ? 1 : -1) * 0.835 + 0.15]] })),
];

export default {
  label: 'Luxury SUV (per-wheel dynamics)',
  params: {
    crewBoard: { value: 'seated', options: ['seated', 'walk in'], label: 'Its crew at the start: in their seats, or walking up and getting in (door open, in, door shut)' },
    belts: { value: 'on', options: ['on', 'off'], label: 'Seat belts (off: in a hard crash they go through the windscreen)' },
    crewMen: { value: 0, min: 0, max: 4, step: 1, label: "Soldiers of its side in it (the first drives: round its drawn route, Route below)" },
    ...car.params,
    length: { ...car.params.length, value: body('length') },
    width: { ...car.params.width, value: body('width') },
    height: { ...car.params.height, value: body('height') },
    bodyColor: { ...car.params.bodyColor, value: '#3a3f45' },
    fuelLiters: { ...car.params.fuelLiters, value: body('tank') },
    powertrain: { ...car.params.powertrain, value: 'petrol', options: ['petrol'] },
    drivetrain: { ...car.params.drivetrain, value: 'awd', options: ['awd'] },
    esp: { value: true, label: 'Stability and traction control (ESP, TC)' },
    abs: { value: true, label: 'ABS' },
  },
  build(p, ctx) {
    const built = car.build(p, ctx);
    // (held together as built: its seats and dashboard inside the shell do not drop as loose blocks
    // before it is taken up as its body; sim/cars.js, drawn by its mesh)
    return { ...built, prims: built.prims.map((q) => ({ ...q, anchored: true })), suvParts: SUV_PARTS };
  },
};

/** The vehicle zone (models/vehicleZones.js car) a part's hit counts in (null: only the part's own). */
export const PART_ZONE = { corner: 'tyres', engine: 'engine', gearbox: 'engine', radiator: 'engine', tank: 'fuel', door: 'cabin', glasshouse: 'cabin' };

/** The part a ray (in the SUV's frame: from lf along unit ld, up to max m) meets first: { part, zone, t, p } or null. */
export function suvPartRay(lf, ld, max) {
  let best = null;
  for (const P of SUV_PARTS) {
    let t0 = 0, t1 = max;
    let ok = true;
    for (let i = 0; i < 3 && ok; i++) {
      const lo = P.box[0][i], hi = P.box[1][i];
      if (Math.abs(ld[i]) < 1e-9) {
        if (lf[i] < lo || lf[i] > hi) ok = false;
        continue;
      }
      let a = (lo - lf[i]) / ld[i], b = (hi - lf[i]) / ld[i];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
      if (t0 > t1) ok = false;
    }
    if (!ok) continue;
    // (the body shell is round all the rest: a part inside it is what the round reaches if it is on the line)
    const rank = P.kind === 'shell' ? 1 : 0;
    if (!best || t0 < best.t - 0.02 || (Math.abs(t0 - best.t) <= 0.02 && rank < best.rank)) best = { part: P, zone: PART_ZONE[P.kind] ?? null, t: t0, p: [lf[0] + ld[0] * t0, lf[1] + ld[1] * t0, lf[2] + ld[2] * t0], rank };
  }
  return best;
}
