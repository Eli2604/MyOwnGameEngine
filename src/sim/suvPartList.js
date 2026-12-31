/**
 * The luxury SUV's parts (docs/plans/history/PLAN1.md 11): what it is made of, each with its mass and where it is, the
 * list its hits, dents and detachment go by (sim/suvParts.js, sim/ordnance.js, render/cars.js). Its numbers:
 * src/files/rules/suvParts.json (were models/suv.js's; the SUV's placement is a model file, library/models/suv.json,
 * FEAT-200 WP-MODELFILES4B).
 *
 *   SUV_PARTS              [{ id, kind, mass, box: [[x, y, z], [x, y, z]], hinge?, corner? }] in its frame
 *   PART_ZONE              { kind: the vehicle zone (models/vehicleZones.js car) a part's hit counts in }
 *   suvPartRay(lf, ld, max)  the part a ray meets first: { part, zone, t, p } or null
 *
 * Pure: no three.js, no DOM.
 */
import PARTS from '../files/rules/suvParts.json' with { type: 'json' };

export const SUV_PARTS = PARTS.parts;

/** The vehicle zone (models/vehicleZones.js car) a part's hit counts in (null: only the part's own). */
export const PART_ZONE = PARTS.partZone;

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
