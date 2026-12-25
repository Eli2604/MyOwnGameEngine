/**
 * A line the voyages' boats sail, seen from the service (FEAT-236, WP-SEASTOP; no three.js, no DOM): its passengers
 * aboard them and a late boat's expected time on the boards. The boats are sea/voyages.js's (ferryVoyages.js makes
 * their specs); the service (service.js) lays the line's trips out and keeps its passengers, and stepTransit hands it
 * the boats each step (svc.voyageBoats), the voyages' own clock (svc.voyageT) and how many clock seconds a second of
 * theirs is (svc.voyageRate: the sky's speed while its clock runs, as the voyages keep their timetable).
 *
 *  - Its passengers: at each stop a boat comes to, those for that station get off (once a call), and while it lies
 *    there those waiting for its line get on, going to a station it calls at before it is back at this one (the way
 *    it is going), as many as its line's vehicle has places. The service's stats and log count them as its own
 *    vehicles' (an 'arrive' with off and on, `voyage: true`).
 *  - The boards: a trip from one of the line's ends is the boat's that will be there for it (the one lying there with
 *    that slot, else the line's boats in the order they can be there: the one lying there now, then those on their way
 *    by when they come in and their stay); it leaves at its time, or when that boat can (its arrival and its stay).
 *    At the trip's further stations its time is later by as much as its start, or, once a boat has left on it, by
 *    when that boat comes to them.
 *
 *   voyageRiders(svc)                    each step (stepTransit): the boats' passengers off and on
 *   voyageLoad(svc, id)                  the passengers aboard boat id
 *   voyageExpected(svc, trip, k, time)   the expected departure (clock s) of a voyage line's trip from its k-th station
 *   voyageEta(svc, V, station)           when boat V comes to a station: clock s from now (0: lying there), or null
 */

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const ridersOf = (svc) => (svc.voyageRiders ??= new Map());

/** The station a boat lies at (not under way), or null. */
const lyingAt = (V) => (V.phase === 'underway' || V.phase === 'lost' || V.phase === 'done' ? null : V.route?.stops?.[V.stop]?.station ?? null);

/** The stations (indices into L.st) boat V calls at from where it is before it is back at `here`: the way it is going. */
function aheadOf(V, L, here) {
  const S = V.route?.stops ?? [];
  const out = new Set();
  for (let j = 1; j < S.length; j++) {
    const id = S[(V.stop + j) % S.length]?.station;
    if (id === here) break;
    const i = L.st.findIndex((q) => q.id === id);
    if (i >= 0) out.add(i);
  }
  return out;
}

/** voyageRiders: see the head of the file. */
export function voyageRiders(svc) {
  const R = ridersOf(svc);
  for (const V of svc.voyageBoats ?? []) {
    const L = svc.lines.find((q) => q.line.id === V.line);
    if (!L) continue;
    let B = R.get(V.id);
    if (!B) R.set(V.id, (B = { riders: [], at: null, here: null, slot: null, from: null, trip: null }));
    const here = lyingAt(V);
    if (!here) {
      // (just left: from the station of its slot, a new trip, the one of its line from there at that time; else on its own)
      if (B.at && B.slot != null && B.from === B.here) {
        B.trip = svc.trips.find((q) => q.L === L && q.dep === B.slot && L.st[q.ord[0]].id === B.from)?.id ?? null;
        B.slot = null;
      }
      B.at = null;
      continue;
    }
    const i = L.st.findIndex((q) => q.id === here);
    if (i < 0) continue;
    const call = `${V.stop}|${V.legs ?? 0}`;
    if (B.at !== call) {
      // (in at a station: those for here off)
      B.at = call;
      B.here = here;
      const before = B.riders.length;
      B.riders = B.riders.filter((p) => p.to !== i);
      const off = before - B.riders.length;
      svc.stats.alighted += off;
      B.entry = { t: svc.t, what: 'arrive', line: L.line.id, vehicle: V.id, station: here, off, on: 0, voyage: true };
      svc.log.push(B.entry);
    }
    // (its slot here, kept for the trip it leaves on)
    if (typeof V.slot === 'number') (B.slot = V.slot), (B.from = here);
    // (those waiting going its way on, while it lies here)
    const q = svc.waiting.get(here);
    if (!q?.length) continue;
    const cap = Math.max(1, L.line.vehicle?.capacity ?? 1);
    const ahead = aheadOf(V, L, here);
    let on = 0;
    for (let j = 0; j < q.length && B.riders.length < cap; ) {
      const p = q[j];
      if (p.line === L.line.id && ahead.has(p.to)) {
        q.splice(j, 1);
        svc.stats.waitSum += svc.t - p.since;
        B.riders.push(p);
        on++;
      } else j++;
    }
    if (on) {
      svc.stats.boarded += on;
      svc.stats.maxLoad = Math.max(svc.stats.maxLoad, B.riders.length);
      if (B.entry) B.entry.on += on;
    }
  }
}

/** voyageLoad: see the head of the file. */
export const voyageLoad = (svc, id) => svc.voyageRiders?.get(id)?.riders.length ?? 0;

/** voyageEta: see the head of the file. */
export function voyageEta(svc, V, station) {
  const R = V.route, S = R?.stops;
  if (!S?.length) return null;
  const n = S.length;
  const rate = svc.voyageRate ?? 1;
  const cruise = Math.max(0.1, +V.cruise || 1);
  const legLen = (k) => R.legs?.length ? R.legs[((k % R.legs.length) + R.legs.length) % R.legs.length].length : dist(S[k % n].p, S[(k + 1) % n].p);
  let t, j;
  if (V.phase === 'underway') {
    t = Math.max(0, legLen(V.leg ?? V.stop) - (+V.s || 0)) / cruise;
    j = (V.stop + 1) % n;
  } else {
    if (S[V.stop]?.station === station) return 0;
    // (lying at a stop: its wait there (till its slot there, a clock time, when it has one), then the leg on)
    const slot = typeof V.slot === 'number' ? (V.slot - svc.t) / rate : 0;
    t = Math.max(0, (+V.until || 0) - (svc.voyageT ?? 0), slot) + legLen(V.stop) / cruise;
    j = (V.stop + 1) % n;
  }
  for (let m = 0; m < n; m++) {
    if (S[j].station === station) return t * rate;
    t += (+S[j].stay || 0) + legLen(j) / cruise;
    j = (j + 1) % n;
  }
  return null;
}

/** When each of a line's boats can leave a station (clock s): lying there now, else coming in and its stay. */
function readyAt(svc, L, station) {
  const out = [];
  const rate = svc.voyageRate ?? 1;
  for (const V of svc.voyageBoats ?? []) {
    if (V.line !== L.line.id) continue;
    const eta = voyageEta(svc, V, station);
    if (eta == null) continue;
    const stay = eta > 0 ? +(V.route.stops.find((q) => q.station === station)?.stay ?? 0) * rate : 0;
    out.push({ V, at: svc.t + eta + stay, slot: lyingAt(V) === station && typeof V.slot === 'number' ? V.slot : null });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The expected departure of a trip from its first station (see the head). */
function startExpected(svc, trip) {
  const L = trip.L;
  const station = L.st[trip.ord[0]].id;
  const ready = readyAt(svc, L, station);
  // (the boat lying there with this slot: its time)
  if (ready.some((r) => r.slot === trip.dep)) return trip.dep;
  const free = ready.filter((r) => r.slot == null || r.slot > trip.dep);
  // (this trip's place among the line's coming ones from here not yet a boat's)
  const taken = new Set(ready.map((r) => r.slot).filter((s) => s != null));
  let rank = 0;
  for (const q of svc.trips) {
    if (q === trip) break;
    if (q.done || q.L !== L || L.st[q.ord[0]].id !== station || taken.has(q.dep)) continue;
    rank++;
  }
  const r = free[rank];
  return r ? Math.max(trip.dep, r.at) : trip.dep;
}

/** voyageExpected: see the head of the file. */
export function voyageExpected(svc, trip, k, time) {
  if (!svc.voyageBoats?.length) return time;
  // (a boat on its way on this trip: when it comes to the station, and its stay)
  for (const [id, B] of svc.voyageRiders ?? []) {
    if (B.trip !== trip.id) continue;
    // (gone from its first station: it left then)
    if (k === 0) return time;
    const V = svc.voyageBoats.find((q) => q.id === id);
    if (!V) continue;
    const station = trip.L.st[trip.ord[k]].id;
    const eta = voyageEta(svc, V, station);
    if (eta == null) break;
    const stay = eta > 0 ? +(V.route.stops.find((q) => q.station === station)?.stay ?? 0) * (svc.voyageRate ?? 1) : 0;
    return Math.max(time, svc.t + eta + stay);
  }
  const start = startExpected(svc, trip);
  return Math.max(time, time + (start - trip.dep));
}
