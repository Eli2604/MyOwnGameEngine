import { rigOf, builtinRigFile } from '../rig/rigFiles.js';
import { compileRigForces, rigTrack, rigContact, keyValue } from './rigForces.js';
import { rigRam } from './rigRam.js';

/**
 * The vehicles' rams from their rig files (FEAT-201, PLAN3 GX): what a vehicle pushes on what it drives into is
 * a contact and a force clip of its rig, landed by sim/rigForceSinks.js rigRam (one sim/crush.js ramStructure).
 *   - a car (any vehicle but the tank): public/examples/rigs/vehicle.rig.json `bumper`, clip `ram` (its share of
 *     ½ m v² into the structure: its crumple zone takes the rest), sim/cars.js rammed
 *   - the tank: tank.rig.json `hull`, clip `ram` (sim/cars.js rammed, at speed), and `glacis`, clip `crush`: its
 *     tracks' push (N) through what gives, the work it does broken out (sim/tankCrush.js)
 * A kept copy of a rig file without them: the built-in file's.
 *
 *   vehicleRam(tracked)            → { track, contact } of the ram
 *   TANK_CRUSH                     { track, contact, push } of the tank's push through what gives
 *   ramFace(C, S, front)           → { lo, hi, width, outline } of a contact on a vehicle of spec S (front: it hit with its
 *                                  front; outline { width, height, up }: its whole front against a sheet, sheetHiOfH)
 *   landRam(sim, C, q, n, E, o)    the sinks' rigRam (sim/rigRam.js, as the dragon's), the vehicles' own voxels skipped (o.skip)
 */
const forcesOf = (file, id, has) => {
  const r = rigOf(file, id);
  return compileRigForces(r.contacts?.[has] ? r : builtinRigFile(file).rigs[id]);
};
const CAR = forcesOf('vehicle', 'vehicle', 'bumper');
const TANK = forcesOf('tank', 'tank', 'glacis');
const pick = (R, clip, kind) => {
  const track = rigTrack(R, clip, { kind });
  return { track, contact: rigContact(R, track.contact) };
};
const CAR_RAM = pick(CAR, 'ram', 'ram');
const TANK_RAM = pick(TANK, 'ram', 'ram');
const crush = pick(TANK, 'crush', 'push');
export const TANK_CRUSH = { ...crush, push: keyValue(crush.track.kt, crush.track.kv, 0) };
export const vehicleRam = (tracked) => (tracked ? TANK_RAM : CAR_RAM);

/** The face a vehicle's contact presses with, for its size (spec S: W, L, H). */
export function ramFace(C, S, front) {
  const width = Math.min(front ? S.W : S.L * (C.sideOfL ?? 0.7), C.widthMax ?? 3.5) * (C.widthOf ?? 0.85);
  const hi = C.hiOfH != null ? Math.max(C.hiMin ?? 0, Math.min(S.H * C.hiOfH, C.hi)) : Math.min(S.H, C.hi);
  const lo = C.lo ?? 0;
  // (against a sheet: its whole front, bumper to roof, its full width: FEAT-363, sim/crush.js ramStructure outline)
  const top = C.sheetHiOfH != null ? Math.max(hi, S.H * C.sheetHiOfH) : null;
  const outline = top != null ? { width: Math.min(front ? S.W : S.L * (C.sideOfL ?? 0.7), C.widthMax ?? 3.5), height: top - lo, up: (top - hi) / 2, margin: C.sheetMargin ?? 0 } : null;
  return { lo, hi, width, outline };
}

export const landRam = (sim, C, q, n, E, o) => rigRam(sim, C, 1, q, n, E, o);
