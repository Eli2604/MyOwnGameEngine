/**
 * The service carried from one place of a world of places into the next (FEAT-272, WP-REGION2; no three.js, no DOM).
 * Each place's world runs every line of the world (world/transport/routes/transitRoutes.js placesTransitRoutes: all places' routes in
 * its frame) with a service of its own (service.js stepTransit). One begun from the clock (warmService) puts the
 * vehicles where the timetable has them, but not as the place you came from had them: a train two minutes late, a
 * flight held short of the runway, a bus with its riders, a vehicle given a trip and numbered in its own order. So
 * when another place becomes the one that runs (main.js activateZone), its service is the one it takes over from,
 * moved into its frame: every vehicle on the same trip, at the same distance along the same leg (its place less the
 * offset between the two places' origins), as late, with its riders; the same trips, those waiting at each station,
 * the runways' bookings and the gates. The new place's own service is let go, so nothing is doubled: one vehicle a
 * trip, under the ids it had.
 *
 *   carryService(from, base, d)   from: the service of the place left; base: a service of the same lines in the new
 *                                 place's frame (its own, or one made for it: its lines' legs are kept, nothing else);
 *                                 d: the new place's origin less the old one's ([x, y, z]). → the carried service, or
 *                                 null when the two do not run the same lines (the new place keeps its own)
 *   carryTransit(fromWorld, toWorld, d)   the same for two places' worlds (their `transit`): the new place's service
 *                                 made when it has none yet, its travellers told (world/life/travellers.js
 *                                 travellersCarried); → the carried service or null
 *
 * A flight's plan moves with it (its legs' points, its descent, its landing; its runway and gate the new frame's), its
 * airports' layouts are the new place's. A ferry afloat (ferryAfloat.js) is let go and floated again by the new place
 * where it lies. The carried service's log begins empty (the boards and the travellers read on from there).
 */
import { makeService, worldSea } from './service.js';
import { runwayUse } from '../air/flightPhases.js';
import { airState } from '../air/flights.js';
import { travellersCarried } from '../../life/travellers.js';

/** The two services run the same lines, leg for leg: a map from the old one's lines to the new one's, else null. */
function sameLines(from, base) {
  const byId = new Map(base.lines.map((L) => [L.line.id, L]));
  const out = new Map();
  for (const L of from.lines) {
    const M = byId.get(L.line.id);
    if (!M || M.legs.length !== L.legs.length || M.legs.some((g, k) => g.length !== L.legs[k].length)) return null;
    out.set(L, M);
  }
  return out;
}

/** A flight's plan moved by (dx, dz) into the frame of ctx (its leg's there): its runway and gate that frame's. */
function carryFlight(fl, ctx, dx, dz) {
  const p3 = (p) => [p[0] - dx, p[1], p[2] - dz];
  const legs = (list) => list.map((g) => ({ ...g, points: g.points.map(p3) }));
  const useIn = (U, AP) => {
    const rw = U && AP?.runways?.find((r) => r.id === U.id);
    return rw ? runwayUse(rw, U.way) : U;
  };
  const out = { ...fl, ctx, legs: legs(fl.legs), use: useIn(fl.use, ctx.from) };
  if (fl.gate) out.gate = ctx.from.gates.find((g) => g.id === fl.gate.id) ?? fl.gate;
  if (fl.booking) out.booking = { ...fl.booking };
  if (fl.landing) out.landing = { ...fl.landing };
  if (fl.descent) out.descent = { ...fl.descent, points: fl.descent.points.map(p3) };
  if (fl.arrival) out.arrival = { ...fl.arrival, legs: legs(fl.arrival.legs), stop: fl.arrival.stop ? [fl.arrival.stop[0] - dx, fl.arrival.stop[1] - dz] : fl.arrival.stop, use: useIn(fl.arrival.use, ctx.to) };
  return out;
}

export function carryService(from, base, d = [0, 0, 0]) {
  if (!from || !base || from.preview) return null;
  const lines = sameLines(from, base);
  if (!lines) return null;
  const dx = +d[0] || 0, dz = +d[2] || 0;
  // (a service of its own: the new frame's lines, legs, stations, networks and sea ways kept; the rest the old one's)
  const svc = {
    ...base,
    t: from.t,
    year: from.year,
    wind: from.wind,
    firstWeekday: from.firstWeekday,
    voyageBoats: null,
    trips: [],
    vehicles: [],
    waiting: new Map([...from.waiting].map(([k, q]) => [k, q.slice()])),
    log: [],
    errors: base.errors.slice(),
    start: from.start,
    planned: from.planned,
    seq: from.seq,
    pseq: from.pseq,
    stats: { ...from.stats },
  };
  for (const [L, M] of lines) M.acc = L.acc.slice();
  // the trips: the same (their ids, times, done), each of the new frame's line
  const trips = new Map();
  for (const q of from.trips) {
    const c = { ...q, L: lines.get(q.L), ord: q.ord.slice(), times: q.times.map((x) => ({ ...x })), vehicle: null };
    trips.set(q.id, c);
    svc.trips.push(c);
  }
  // the runways' bookings, the gates and the ends in use: the old service's (the airports' layouts the new frame's;
  // its flights' plans ask base's air state for the end in use, so that one is given the old one's state)
  if (from.air) {
    const A = airState(base);
    A.runways.runways = new Map([...from.air.runways.runways].map(([k, list]) => [k, list.map((b) => ({ ...b }))]));
    A.gates = new Map([...from.air.gates].map(([k, G]) => [k, new Map(G)]));
    A.ends = new Map([...from.air.ends].map(([k, e]) => [k, { ...e }]));
    svc.air = A;
  }
  // the vehicles: each on its trip, at its distance along its leg, its place moved into the new frame
  for (const u of from.vehicles) {
    const L = lines.get(u.L);
    const v = { ...u, L, riders: u.riders.slice(), trip: null, leg: null, fl: null, afloat: undefined, x: u.x - dx, z: u.z - dz };
    if (u.trip) {
      let trip = trips.get(u.trip.id);
      if (!trip) svc.trips.push((trip = { ...u.trip, L, ord: u.trip.ord.slice(), times: u.trip.times.map((x) => ({ ...x })) }));
      trip.vehicle = v;
      v.trip = trip;
      if (u.leg) {
        const k = u.L.legs[u.trip.dir].indexOf(u.leg);
        v.leg = k >= 0 ? L.legs[u.trip.dir][k] : null;
      }
    }
    if (u.fl && v.leg?.air) v.fl = carryFlight(u.fl, v.leg.air, dx, dz);
    else if (u.fl) v.fl = u.fl;
    svc.vehicles.push(v);
  }
  svc.trips.sort((a, b) => a.dep - b.dep);
  return svc;
}

export function carryTransit(fromWorld, toWorld, d) {
  const F = fromWorld?.transit, T = toWorld?.transit;
  if (!F?.svc || !T || F.svc.preview || F === T) return null;
  const old = T.svc && !T.svc.preview ? T.svc : null;
  const base = old ?? makeService({ routes: T.routes, transport: T.transport, t: F.svc.t, year: F.svc.year, voyageLines: T.voyageLines, wind: F.svc.wind, ...worldSea(toWorld, T) });
  const svc = carryService(F.svc, base, d);
  if (!svc) return null;
  T.svc = svc;
  travellersCarried(toWorld.travellers, old, svc);
  return svc;
}
