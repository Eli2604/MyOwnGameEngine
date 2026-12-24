/**
 * The aircraft a flight flies, and the airports' rules (FEAT-238 RT5; no three.js, no DOM). A flight line's vehicle
 * kind (world/transport/routes/routes.js VEHICLE_KINDS: plane, helicopter) is a library aircraft whose numbers are its rig
 * file's tuning (src/files/rules/airports.json `aircraft`: plane → the library's airliner, airliner.rig.json's
 * 'flight.*' (WP-AIR2), helicopter →
 * heli.rig.json's 'heli.*'): the speeds and rates of each phase of a flight. The runway's rules (separation, the
 * longest hold, a go-around's time), the approach fix and an airport's layout by parameters are the rules file's.
 *
 *   aircraftOf(kind)      { kind, vtol, object, pushback, taxi, rotate, takeoffAccel, climbRate, climbSpeed, cruise,
 *                           descentRate, approach, landingDecel, departAlt } (m, s, m/s, m/s²)
 *   AIR_RULES             the rules file ({ aircraft, runway, approach, layout })
 */
import RULES from '../../../files/rules/airports.json' with { type: 'json' };
import { tuningOf } from '../../../rig/rigTuning.js';

export const AIR_RULES = RULES;

/** What a flight needs of its aircraft when its file has no value for it (a file always should: its check). */
const FALLBACK = {
  pushback: 1.5, taxi: 8, rotate: 75, takeoffAccel: 2.5, climbRate: 12, climbSpeed: 120, cruise: 200,
  descentRate: 10, approach: 75, landingDecel: 2.5, departAlt: 30,
};

const cache = new Map();

/** The aircraft of a vehicle kind, its numbers its rig file's (read once a kind). */
export function aircraftOf(kind = 'plane') {
  if (cache.has(kind)) return cache.get(kind);
  const A = RULES.aircraft[kind] ?? RULES.aircraft.plane;
  let T = {};
  try {
    T = tuningOf(A.rig, {}, { group: A.group });
  } catch (e) {
    console.warn('aircraft rig', A.rig, e?.message ?? e);
  }
  const out = { kind, vtol: !!A.vtol, object: A.object ?? null, rig: A.rig };
  for (const k of Object.keys(FALLBACK)) {
    const key = A.keys?.[k] ?? k;
    out[k] = Number.isFinite(+T[key]) && +T[key] > 0 ? +T[key] : FALLBACK[k];
  }
  if (out.vtol) {
    // (a helicopter: along at its cruise in the climb and the descent too; its approach its cruise's half)
    out.climbSpeed = out.cruise * 0.8;
    out.approach = out.cruise * 0.5;
  }
  cache.set(kind, out);
  return out;
}
