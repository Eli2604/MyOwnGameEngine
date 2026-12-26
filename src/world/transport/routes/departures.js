import CLOCK from '../../../files/rules/clock.json' with { type: 'json' };
import { hhmm } from '../../../sim/sky.js';

/**
 * The coming departures of a scene's services (FEAT-301, the time pane: src/ui/timePane.js): every line's trips
 * (flights, trains, buses, ferries: world/transport/routes/service.js) from the clock on, and the vehicle of one to
 * follow. Pure.
 *
 *   comingDepartures(svc, t, n)   [{ trip, line, kind, mode, from, to, dep, time: 'hh:mm', started }], the next n
 *   departureJump(dep)            the clock to jump to for it (lead s before: clock.json `lead`)
 *   tripVehicle(svc, tripId)      the vehicle running that trip now ({ id, x, y?, z, heading, phase }) or null
 */
export function comingDepartures(svc, t = svc?.t ?? 0, n = CLOCK.departures) {
  if (!svc) return [];
  const out = [];
  for (const trip of svc.trips) {
    if (trip.done || trip.dep < t) continue;
    const L = trip.L;
    const st = (j) => L.st[trip.ord[j]];
    out.push({
      trip: trip.id,
      line: L.line.name,
      kind: L.line.vehicle?.kind ?? null,
      mode: L.line.mode ?? null,
      from: st(0).name,
      to: st(trip.ord.length - 1).name,
      dep: trip.dep,
      time: hhmm((trip.dep % 86400) / 3600),
      started: !!trip.vehicle,
      voyage: svc.voyageLines?.has(L.line.id) ?? false,
    });
  }
  return out.sort((a, b) => a.dep - b.dep).slice(0, n);
}

/** The clock to jump to for a departure at `dep`: a little before it (rules `lead`). */
export const departureJump = (dep) => dep - CLOCK.lead;

/** The vehicle running trip `tripId` now (its trip's vehicle while on it), or null. */
export function tripVehicle(svc, tripId) {
  const trip = svc?.trips.find((q) => q.id === tripId);
  const v = trip?.vehicle;
  if (!v || v.trip !== trip) return null;
  return { id: v.id, x: v.x, z: v.z, y: v.air ? v.y : null, heading: v.heading, phase: v.phase };
}
