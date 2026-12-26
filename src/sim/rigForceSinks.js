import { flungHit } from './flung.js';
import { contactAt, contactRim, contactFace } from './rigForces.js';
import { part, strengthLeft } from './lines.js';
import { sheetAnswer, clothLine } from './failure.js';
import { pressSheet } from './crush.js';
export { rigRam } from './rigRam.js';

/**
 * Where a rig's forces land in the simulation (FEAT-201, PLAN3 GV): the shared damage and destruction paths a
 * contact of a rig file (sim/rigForces.js) is handed to. Nothing here breaks or hurts by itself:
 *
 *   rigRam(sim, contact, k, q, dir, E, o)    what is built at q, pushed along dir with E J over the contact's face
 *                                            (its width and height at k, its least patch; o.into: how deep, a
 *                                            wall's thickness): one sim/crush.js ramStructure (the voxels broken out
 *                                            nearest first by their work, the rest cracked; the debris, the dust,
 *                                            the load check; o.skip: owners left alone). → its { broke, cracked, used }
 *                                            (in sim/rigRam.js, next to sim/crush.js: no import cycle for a vehicle's)
 *   rigBlow(sim, man, contact, o)            a strike by the contact on a man: his part (o.part) struck at o.v m/s
 *                                            by the contact's mass, through the anatomy (sim/flung.js flungHit:
 *                                            the injuries, his harm). → its { harm, injuries }
 *   rigTear(N, contact, F, pos, o)           a contact pressing on a sheet with F N at pos: a cloth's, a sail's or a
 *                                            soft body's skin (a sim/lines.js net): its line load F / rim (N/m) on
 *                                            the threads under the contact against the sheet's strength (its cloth's,
 *                                            wet or dry; each thread's damage, heat, the net's weakness; a seam's
 *                                            toughness): the ones over it part ('load': a balloon bursts, a hold
 *                                            is holed, a sail's tear runs on from there by its own tearFront).
 *                                            → { q, strength, over, parted, held }
 *   rigTearAt(w, contact, F, pos, o)         the same on whatever sheet of the world's nets is at pos (a hanging
 *                                            cloth, a balloon: a missed blow going on into it, sim/closeCombat.js)
 *                                            → the threads parted
 *   rigPress(sim, contact, k, q, dir, F, o) a contact pressing with F N on a sheet of what is built (plasterboard, a board):
 *                                            the same rule as rigTear (F / rim against σt · t, sim/failure.js),
 *                                            punched out over it (sim/crush.js pressSheet) → { tears, q, strength, broke }
 *   contactMass(contact, k)                  the kg behind a contact's strike at scale k
 */
export const contactMass = (contact, k = 1) => contactAt(contact, k).mass;

/** A sheet's strength (N/m) now: its cloth's (a skin's tear), wet or dry (CLOTHS wetStrength): the one rule's line strength (sim/failure.js clothLine). */
export function sheetStrength(N) {
  return clothLine(N.M ?? {}, N.wetNow ?? N.wet ?? 0);
}

/**
 * A contact pressing with F N on what is built at q along dir (FEAT-363): a sheet there (plasterboard, a 2 cm
 * partition, a board: thinner than its cell) by the same rule as a cloth (rigTear): F over the face's rim against
 * its line strength σt · t; over it, the face's patch punched out (its pieces and dust). → sim/crush.js pressSheet's.
 */
export function rigPress(sim, contact, k, q, dir, F, o = {}) {
  const face = contactFace(contact, k, sim.world.h, o.into ?? 0, o);
  return pressSheet(sim, q, dir, F, { width: face.width, height: face.height, depth: face.depth, speed: o.speed, skip: o.skip });
}

export function rigTear(N, contact, F, pos, o = {}) {
  const rim = contactRim(contact, o.k ?? 1);
  const out = sheetAnswer(F, rim, sheetStrength(N));
  out.parted = 0;
  out.held = true;
  if (!(F > 0) || !N?.nc) return out;
  // the threads under it: within its radius (the rim's) and half their own length of pos; else the nearest within a cell
  const R = rim / (2 * Math.PI), x = N.x, a = N.a, B = N.broken, S = N.strength, tough = N.tough;
  const end = (N.structEnd ?? N.nc) - (N.nStr ?? 0);
  let near = -1, nd = Infinity, hit = 0;
  for (let pass = 0; pass < 2 && !hit; pass++)
    for (let c = 0; c < end; c++) {
      if (B[c] || !(S[c] > 0)) continue;
      const i = a[c * 2] * 3, j = a[c * 2 + 1] * 3;
      const L = Math.hypot(x[j] - x[i], x[j + 1] - x[i + 1], x[j + 2] - x[i + 2]);
      const d = Math.hypot((x[i] + x[j]) / 2 - pos[0], (x[i + 1] + x[j + 1]) / 2 - pos[1], (x[i + 2] + x[j + 2]) / 2 - pos[2]);
      if (pass === 0) {
        if (d > R + 0.5 * L) {
          if (d < nd && d <= R + L) (nd = d), (near = c);
          continue;
        }
      } else if (c !== near) continue;
      hit++;
      if (out.q > out.strength * strengthLeft(N, c) * (tough ? tough[c] || 1 : 1)) {
        part(N, c, 'load');
        out.parted++;
      }
      if (pass === 1) break;
    }
  if (hit) (N.asleep = false), (N.stir = Math.max(N.stir ?? 0, 60));
  out.held = out.parted === 0;
  return out;
}

/**
 * A contact pressing with F N at pos (the world's) on whatever sheet of the world's nets is there (world.lines: a
 * hanging cloth, a curtain, laundry on a line, a balloon's or a water bed's skin): the net with a point within the
 * contact's radius and `reach` m of pos, rigTear on it. → the threads parted (all nets).
 */
export function rigTearAt(w, contact, F, pos, o = {}) {
  if (!(F > 0) || !w?.lines?.length) return 0;
  const R = contactRim(contact, o.k ?? 1) / (2 * Math.PI) + (o.reach ?? 0.15);
  let parted = 0;
  for (const N of w.lines) {
    if ((N.type !== 'cloth' && N.type !== 'soft') || !N.nc || N.popped) continue;
    const x = N.x;
    let near = false;
    for (let i = 0, n = N.n ?? x.length / 3; i < n && !near; i++) near = Math.hypot(x[i * 3] - pos[0], x[i * 3 + 1] - pos[1], x[i * 3 + 2] - pos[2]) <= R;
    if (!near) continue;
    parted += rigTear(N, contact, F, pos, o).parted;
  }
  return parted;
}

export function rigBlow(sim, man, contact, o = {}) {
  return flungHit(sim, man, { part: o.part, v: o.v, surface: o.surface ?? 'flesh', mass: contactMass(contact, o.k ?? 1) || 5, kind: o.kind ?? 'blow', bruise: o.bruise ?? false, event: o.event ?? false, at: o.at ?? null, name: o.name });
}
