/**
 * The service (FEAT-238 RT2, FEAT-236 SR2; no three.js, no DOM): one runtime for every line of a scene, of any mode —
 * a bus or a tram on a road, a train or a metro on a railway, a ferry on a sea route, a flight on an air route (its
 * phases, its gates and the runway's occupancy: world/transport/air/flights.js, WP-RT5). It runs vehicles between the stations of each line (world/transport/routes/schedule.js) at the times of its
 * schedules, along the routes the stations stand on (world/transport/routes/routes.js), keeps them to time (a vehicle in
 * early waits for its time; one in late leaves as soon as its least dwell is over and runs a little faster until it is
 * back on time), and passengers arrive at the stations, board the vehicle going their way and leave it at theirs.
 *
 * The railway's trains and the boats' voyages are users of the same model: their departures are schedules
 * (rail/timetable.js RAIL_SCHEDULES; a voyage's `timetable`, sea/voyages.js) and they keep to time by the same
 * keepToTime; their own motion (the train's dynamics and signals, the boat's helmsman on the water) stays theirs.
 *
 *   makeService({ routes, transport, t })   routes: the scene's route records (in the world's frame); transport:
 *                                         scene.transport ({ lines, firstWeekday }); t: the clock (s since the year's
 *                                         first midnight). → svc
 *   stepService(svc, dt)                  the clock on by dt (s), in steps of SERVICE.step at most
 *   serviceVehicles(svc)                  what to draw: [{ id, line, kind, x, z, heading, phase, station, load, delay }]
 *                                         (a flight also y, pitch, flight (its phase: air/flightPhases.js), ground, gate)
 *   boardAt(svc, stationId, t?, n?)       a station's departure board: [{ line, time, expected, to, vehicle }]
 *   holdVehicle(svc, id, s)               a vehicle held where it is s seconds (a red signal, a blocked road: the tests)
 *   arriveAt(svc, stationId, { secs, inside })   a ferry coming in to a station in about secs s: put on its last leg
 *                                         (the ferry start, WP-FALKLANDS2: world/transport/routes/ferryArrival.js)
 *   stepTransit(sim, dt)                  a world's service (world.transit = { transport, routes }: world/transport/routes/transitRoutes.js)
 *                                         made the first time and stepped by the sky's clock while it runs, else by dt
 *   worldSea(world, transit)              the world's sea for its sea legs (carried services too: carryService.js)
 *   svc.log                               [{ t, what: 'depart' | 'arrive' | 'late', line, vehicle, station, late }]
 *                                         (an arrival also off, on: the passengers who got off and on there)
 *   svc.stats                             { trips, boarded, alighted, waitSum, maxLoad, lateMax }
 *
 * makeService also takes `year` (the world's: the year's first weekday by the calendar unless the scene sets its own,
 * schedule.js firstWeekdayOf) and `voyageLines` (the ids of the lines the voyages' boats run, ferryVoyages.js: their
 * trips are laid out for the boards, the service runs no vehicle of its own on them; svc.voyageBoats, set by stepTransit,
 * are shown by serviceVehicles with `voyage: true`), and `wind` ({ speed m/s, dir rad towards }: the airports take
 * off and land into it, air/flights.js runwayEndOf; stepTransit sets it from the world's weather each step).
 *
 * A leg between two stations on one route runs along the route between their places (a loop route: on round it);
 * between stations on two routes it runs along the routes of its mode that join them (network.js networkWay: where
 * they cross or one's end meets the other), straight across only when none do (WP-TR2). Its scheduled run is its time at cruise with the time to speed up and slow down, plus SERVICE.recovery,
 * rounded up to SERVICE.round seconds.
 */
import { stationsOf, polyline, pointAt, stopPlace, VEHICLE_KINDS } from './routes.js';
import { normalizeSceneTransport, departureTimes, dayKindOf, keepToTime, firstWeekdayOf, DAY, hhmm } from './schedule.js';
import { routeNetwork, networkWay } from './network.js';
import { yearSeconds } from '../../../sim/clock.js';
import { airLeg, parkAt, startFlight, stepFlight } from '../air/flights.js';
import { ferryFleet, stepFerries, isFerryLine, ferryAfloat } from './ferryAfloat.js';
import { voyageRiders, voyageLoad, voyageExpected } from './voyageLine.js';
import { seaRoutePath } from '../sea/drawnRoute.js';
import { voxelDepth } from '../sea/route.js';
import { MATERIALS } from '../../../sim/materials.js';
import SEA_STOPS from '../../../files/rules/seaStops.json' with { type: 'json' };
import CLOCK from '../../../files/rules/clock.json' with { type: 'json' };

export const SERVICE = {
  /** The longest step (s). */
  step: 0.5,
  /** Recovery time added to each run (share of it), and the round-up of a scheduled run (s). */
  recovery: 0.06,
  round: 30,
  /** How much faster than its cruise a late vehicle runs (×). */
  recover: 1.12,
  /** Speeding up and braking (m/s²) by mode. */
  accel: { road: 1.0, rail: 0.7, sea: 0.15, air: 1.5 },
  brake: { road: 1.3, rail: 0.8, sea: 0.2, air: 1.5 },
  /** Late by more than this (s) it counts as late (the boards' "+n min", the log's 'late'). */
  late: 30,
  /** A trip not yet given a vehicle this long after its time is dropped (s). */
  drop: 3600,
};

const r2 = (v) => Math.round(v * 100) / 100;

/* ------------------------------------------------------------------ the lines' legs */

/** The way from s0 to s1 along a route (a loop: on round from s0), as a line of points. */
function subPath(route, s0, s1) {
  const { pts, cum, length } = polyline(route);
  const at = (s) => {
    const p = pointAt(route, s);
    return [p.x, p.z];
  };
  const out = [at(s0)];
  const forward = route.loop ? true : s1 >= s0;
  if (forward) {
    const end = route.loop && s1 < s0 ? s1 + length : s1;
    for (let lap = 0; lap < 2; lap++) {
      for (let i = 0; i < pts.length; i++) {
        const s = cum[i] + lap * length;
        if (s > s0 + 1e-6 && s < end - 1e-6) out.push(pts[i].slice());
      }
    }
  } else {
    for (let i = pts.length - 1; i >= 0; i--) if (cum[i] < s0 - 1e-6 && cum[i] > s1 + 1e-6) out.push(pts[i].slice());
  }
  out.push(at(s1));
  return out;
}

/** The keel's depth a sea line's legs are planned for: its vehicle's (a ferry's its rig's; seaStops.json draught). */
function seaDraught(line) {
  if (isFerryLine(line)) return ferryAfloat().draught;
  return SEA_STOPS.draught[line.vehicle?.kind] ?? SEA_STOPS.draught.boat;
}

/**
 * A sea line's leg (WP-SEASTOP): from its station's moor point (its place off the line: routes.js stopPlace) along the
 * route both stand on to the next's moor point; on two routes the way of the routes that join them, else straight
 * across. With the world's sea (svc.depthAt) and the leg inside its box, what crosses land or shallows for the line's
 * vessel is the sea planner's way round (drawnRoute.js seaRoutePath): where the user drew no way between two stops,
 * the planner fills it in. The planned ways kept (svc.ways) while the world is the same.
 */
function seaPoints(svc, a, b, line) {
  let points;
  if (a.route === b.route) {
    points = subPath(a.route, a.s, b.s);
    if (Math.hypot(points[0][0] - a.x, points[0][1] - a.z) > 0.5) points.unshift([a.x, a.z]);
    if (Math.hypot(points.at(-1)[0] - b.x, points.at(-1)[1] - b.z) > 0.5) points.push([b.x, b.z]);
  } else {
    const net = (svc.nets.sea ??= routeNetwork(svc.routes, { modes: ['sea'] }));
    points = networkWay(net, a, b) ?? [[a.x, a.z], [b.x, b.z]];
  }
  const D = svc.depthAt, box = svc.box, m = SEA_STOPS.planBox;
  if (!D || !box || !points.every(([x, z]) => x > box[0] + m && z > box[1] + m && x < box[2] - m && z < box[3] - m)) return points;
  const draught = seaDraught(line);
  const key = JSON.stringify([points, draught]);
  let way = svc.ways.get(key);
  if (!way) svc.ways.set(key, (way = seaRoutePath({ kind: 'sea', points, draught, loop: false }, D).pts));
  return way.map((p) => p.slice());
}

/** The leg from station a to station b: { from, to, path (a route-like line), len, run (s, scheduled) }. */
function legOf(svc, a, b, speed, mode, line) {
  // (a flight between two airports: its phases' plan, WP-RT5: air/flights.js)
  if (mode === 'air') return airLeg(svc, a, b, line, SERVICE);
  let points;
  if (mode === 'sea') points = seaPoints(svc, a, b, line);
  else if (a.route === b.route) points = subPath(a.route, a.s, b.s);
  else {
    // (stations on two routes: along the routes that join them, WP-TR2: network.js; none join them: straight across)
    const net = (svc.nets[mode] ??= routeNetwork(svc.routes, { modes: [mode, ...(VEHICLE_KINDS[line.vehicle.kind]?.also ?? [])] }));
    points = networkWay(net, a, b) ?? [[a.x, a.z], [b.x, b.z]];
  }
  const path = { points };
  const len = polyline(path).length;
  const acc = SERVICE.accel[mode] ?? 1, brk = SERVICE.brake[mode] ?? 1;
  const T = len / speed + speed / (2 * acc) + speed / (2 * brk);
  const run = Math.max(SERVICE.round, Math.ceil((T * (1 + SERVICE.recovery)) / SERVICE.round) * SERVICE.round);
  return { from: a.id, to: b.id, path, len, run };
}

function buildLine(svc, line) {
  const st = [];
  for (const q of line.stops) {
    const S = svc.stations.get(q.station);
    if (!S) {
      svc.errors.push(`${line.name}: no station ${q.station}`);
      continue;
    }
    // (a sea line's station: its moor point and the way its boat lies there, WP-SEASTOP; the others on the route's line)
    const sea = line.mode === 'sea';
    const p = sea ? stopPlace(S.route, S.stop) : pointAt(S.route, S.stop.s);
    st.push({ id: S.stop.id, name: S.stop.name, route: S.route, s: S.stop.s, x: p.x, z: p.z, ...(sea ? { heading: p.heading } : {}), dwell: q.dwell ?? S.stop.dwell, platforms: S.stop.platforms });
  }
  if (st.length < 2) {
    svc.errors.push(`${line.name}: fewer than two stations`);
    return null;
  }
  const V = line.vehicle;
  const order0 = st.map((_, i) => i);
  const dirs = line.pattern === 'loop' ? [[...order0, 0]] : line.pattern === 'one-way' ? [order0] : [order0, order0.slice().reverse()];
  const legs = dirs.map((ord) => ord.slice(1).map((j, k) => legOf(svc, st[ord[k]], st[j], V.speed, line.mode, line)));
  // (its fleet: the line's; a ferry line's when it gives none, two there and back, one on a loop: ferryAfloat.js ferryFleet)
  return { line, st, dirs, legs, acc: st.map(() => 0), kind: VEHICLE_KINDS[V.kind], fleet: line.fleet || ferryFleet(line) };
}

/* ------------------------------------------------------------------ the service */

export function makeService({ routes = [], transport = {}, t = 6 * 3600, year = 2026, voyageLines = null, wind = null, depthAt = null, box = null, ways = null } = {}) {
  const T = normalizeSceneTransport(transport);
  const svc = {
    t,
    year,
    // (the wind: { speed m/s, dir rad (towards) }, the airports' runway ends into it; stepTransit sets the world's)
    wind,
    // (the year's first weekday: the scene's if it sets one, else the calendar's for the world's year, WP-TR2)
    firstWeekday: firstWeekdayOf(T, year),
    routes,
    nets: {},
    // (the world's sea: a sea line's legs planned where they cross land, inside its box [x0, z0, x1, z1]; kept ways)
    depthAt,
    box,
    ways: ways ?? new Map(),
    // (lines whose boats are the voyages' (a ferry line in a world with a sea, WP-TR2: ferryVoyages.js): their trips
    // laid out for the boards, no vehicle of the service's run on them; the voyages' boats shown in their place)
    voyageLines: new Set(voyageLines ?? []),
    voyageBoats: null,
    stations: stationsOf(routes),
    lines: [],
    trips: [],
    vehicles: [],
    waiting: new Map(),
    log: [],
    errors: [],
    // (the service begins at t: what leaves from then on; a day's late ones from yesterday past midnight included)
    start: t,
    planned: Math.floor(t / DAY) - 2,
    seq: 0,
    pseq: 0,
    stats: { trips: 0, boarded: 0, alighted: 0, waitSum: 0, maxLoad: 0, lateMax: 0 },
  };
  for (const line of T.lines) {
    const L = buildLine(svc, line);
    if (L) svc.lines.push(L);
  }
  plan(svc);
  return svc;
}

/** The trips of the days up to tomorrow (a day's late ones past midnight in it). */
function plan(svc) {
  const last = Math.floor(svc.t / DAY) + 1;
  for (let d = svc.planned + 1; d <= last; d++) {
    const kind = dayKindOf(d * DAY + 1, svc.firstWeekday);
    for (const L of svc.lines) {
      for (const tau of departureTimes(L.line.schedules, kind)) {
        if (d * DAY + tau < svc.start) continue;
        L.dirs.forEach((ord, dir) => svc.trips.push(makeTrip(svc, L, dir, d * DAY + tau)));
      }
    }
  }
  svc.planned = Math.max(svc.planned, last);
  svc.trips.sort((a, b) => a.dep - b.dep);
}

function makeTrip(svc, L, dir, dep) {
  const ord = L.dirs[dir];
  const times = [{ arr: null, dep }];
  for (let k = 1; k < ord.length; k++) {
    const arr = times[k - 1].dep + L.legs[dir][k - 1].run;
    times.push({ arr, dep: k === ord.length - 1 ? arr : arr + L.st[ord[k]].dwell });
  }
  return { id: `${L.line.id}@${hhmm(dep)}${dir ? 'b' : ''}#${Math.floor(dep / DAY)}`, L, dir, ord, dep, times, vehicle: null, done: false };
}

export function stepService(svc, dt) {
  let left = dt;
  while (left > 1e-9) {
    const h = Math.min(SERVICE.step, left);
    left -= h;
    svc.t += h;
    if (Math.floor(svc.t / DAY) + 1 > svc.planned) plan(svc);
    arrivals(svc, h);
    assign(svc);
    for (const v of svc.vehicles) stepVehicle(svc, v, h);
  }
  // (its log kept short: the last few thousand)
  if (svc.log.length > 5000) svc.log.splice(0, svc.log.length - 4000);
}

/* ------------------------------------------------------------------ passengers */

/** The passengers arriving at each line's stations (demand an hour), each for another of its stations. */
function arrivals(svc, h) {
  for (const L of svc.lines) {
    const rate = L.line.demand / 3600;
    if (!rate) continue;
    const n = L.st.length;
    for (let i = 0; i < n; i++) {
      L.acc[i] += rate * h;
      while (L.acc[i] >= 1) {
        L.acc[i] -= 1;
        // (where to: another station of the line, in turn; one-way: one further on)
        const k = svc.pseq++;
        let to;
        if (L.line.pattern === 'one-way') {
          if (i === n - 1) continue;
          to = i + 1 + (k % (n - 1 - i));
        } else to = (i + 1 + (k % (n - 1))) % n;
        const q = waitingAt(svc, L.st[i].id);
        q.push({ line: L.line.id, from: i, to, since: svc.t });
      }
    }
  }
}
const waitingAt = (svc, id) => {
  let q = svc.waiting.get(id);
  if (!q) svc.waiting.set(id, (q = []));
  return q;
};

/** At stop k of its trip: those for here off, those going its way on (as many as it has room for). */
function exchange(svc, v) {
  const trip = v.trip;
  const i = trip.ord[v.k];
  const here = v.L.st[i];
  const before = v.riders.length;
  v.riders = v.riders.filter((p) => p.to !== i);
  const off = before - v.riders.length;
  svc.stats.alighted += off;
  const ahead = new Set(trip.ord.slice(v.k + 1));
  const q = svc.waiting.get(here.id);
  let on = 0;
  if (q?.length) {
    for (let j = 0; j < q.length && v.riders.length < v.capacity; ) {
      const p = q[j];
      if (p.line === v.L.line.id && ahead.has(p.to)) {
        q.splice(j, 1);
        svc.stats.waitSum += svc.t - p.since;
        v.riders.push(p);
        on++;
      } else j++;
    }
  }
  svc.stats.boarded += on;
  svc.stats.maxLoad = Math.max(svc.stats.maxLoad, v.riders.length);
  return { on, off };
}

/* ------------------------------------------------------------------ vehicles */

/** Each trip due given a vehicle: one of its line standing at its first station, else a new one (up to its fleet). */
function assign(svc) {
  for (const trip of svc.trips) {
    if (trip.vehicle || trip.done) continue;
    // (a line the voyages' boats run: its trip on the boards till its last departure is a minute gone, a late boat's
    // expected one when it is late: voyageLine.js, WP-SEASTOP)
    if (svc.voyageLines.has(trip.L.line.id)) {
      const k = trip.ord.length - 2;
      if (svc.t - trip.times[k].dep > 60 && svc.t - voyageExpected(svc, trip, k, trip.times[k].dep) > 60) trip.done = true;
      else if (trip.dep - 2 * 3600 > svc.t) break;
      continue;
    }
    const first = trip.L.st[trip.ord[0]];
    // (at the station its dwell before its time: the doors open for those waiting)
    if (trip.dep - first.dwell > svc.t) {
      if (trip.dep - 2 * 3600 > svc.t) break;
      continue;
    }
    if (svc.t - trip.dep > SERVICE.drop) {
      trip.done = true;
      svc.log.push({ t: svc.t, what: 'dropped', line: trip.L.line.id, trip: trip.id });
      continue;
    }
    let v = null;
    for (const u of svc.vehicles) if (u.L === trip.L && u.phase === 'idle' && u.at === first.id && (!v || u.readyAt < v.readyAt)) v = u;
    const fleet = trip.L.fleet;
    if (!v && (!fleet || svc.vehicles.filter((u) => u.L === trip.L).length < fleet)) v = newVehicle(svc, trip.L, first);
    if (!v) continue;
    startTrip(svc, v, trip);
  }
  // (done trips out of the list, now and then)
  if (svc.trips.length > 400 && svc.trips[0].done) svc.trips = svc.trips.filter((q) => !q.done);
}

function newVehicle(svc, L, at) {
  const V = L.line.vehicle;
  const n = svc.vehicles.filter((u) => u.L === L).length + 1;
  const v = {
    id: `${L.line.id}#${n}`, name: `${L.line.name} ${n}`, L, kind: V.kind, capacity: V.capacity, speed: V.speed,
    phase: 'idle', at: at.id, readyAt: svc.t, trip: null, k: 0, leg: null, s: 0, v: 0, x: at.x, z: at.z, heading: 0,
    riders: [], delay: 0, holdUntil: -Infinity, departAt: null, trips: 0,
  };
  svc.vehicles.push(v);
  if (L.line.mode === 'air') parkAt(svc, v, at.id);
  return v;
}

function startTrip(svc, v, trip) {
  trip.vehicle = v;
  v.trip = trip;
  v.k = 0;
  v.phase = 'dwell';
  v.trips++;
  svc.stats.trips++;
  const first = trip.L.st[trip.ord[0]];
  v.at = first.id;
  // (in at its first station now, or since it came in: it leaves at its time, or after its least dwell when late)
  v.arrived = Math.max(v.readyAt ?? svc.t, Math.min(svc.t, trip.dep - first.dwell));
  v.departAt = keepToTime(trip.dep, v.arrived, Math.min(first.dwell, 15));
  exchange(svc, v);
}

/** Where a trip should be on leg k at time t: its scheduled share of the leg (for the late check). */
const behind = (v, t) => {
  const trip = v.trip;
  const leg = v.leg;
  const T0 = trip.times[v.k].dep, T1 = trip.times[v.k + 1].arr;
  const due = T0 + ((T1 - T0) * v.s) / Math.max(1e-6, leg.len);
  return t - due;
};

function stepVehicle(svc, v, h) {
  const t = svc.t;
  if (v.phase === 'idle') return;
  if (v.phase === 'dwell') {
    // (those coming to the station while it stands there: on as they come)
    if (svc.waiting.get(v.at)?.length) exchange(svc, v);
    if (t < v.departAt || v.holdUntil > t) return;
    const trip = v.trip;
    v.phase = 'run';
    v.leg = trip.L.legs[trip.dir][v.k];
    v.s = 0;
    v.v = 0;
    const late = t - trip.times[v.k].dep;
    v.delay = Math.max(0, late);
    svc.log.push({ t, what: 'depart', line: trip.L.line.id, vehicle: v.id, station: v.at, late: r2(late), trip: trip.id });
    v.at = null;
    if (trip.L.line.mode === 'air') startFlight(svc, v);
    return;
  }
  // a flight: through its phases (air/flights.js)
  if (v.fl) {
    if (stepFlight(svc, v, h)) arrive(svc, v);
    return;
  }
  // under way along its leg
  const leg = v.leg;
  if (v.holdUntil > t) {
    v.v = 0;
  } else if (v.afloat) {
    // (a ferry afloat in the place that runs (WP-FERRY, ferryAfloat.js): its way along the leg its hull's, in when it is
    // alongside the berth; till its master has this leg, where it lies)
    const A = v.afloat;
    v.v = A.leg === leg ? A.v : 0;
    v.s = A.leg !== leg ? 0 : A.docked ? leg.len : Math.max(0, Math.min(leg.len - 0.5, A.s));
  } else {
    const mode = v.L.line.mode;
    const a = SERVICE.accel[mode] ?? 1, b = SERVICE.brake[mode] ?? 1;
    const lateBy = behind(v, t);
    const top = v.speed * (lateBy > 5 ? SERVICE.recover : 1);
    const rest = Math.max(0, leg.len - v.s);
    const vt = Math.min(top, Math.sqrt(2 * b * rest));
    const dv = Math.max(-b * h, Math.min(a * h, vt - v.v));
    const v0 = v.v;
    v.v = Math.max(0, v0 + dv);
    v.s = Math.min(leg.len, v.s + ((v0 + v.v) / 2) * h);
    // (crawling the last few centimetres: in)
    if (leg.len - v.s < 0.05 || (v.v < 0.05 && rest < 0.5)) v.s = leg.len;
  }
  const p = pointAt(leg.path, v.s);
  v.x = p.x;
  v.z = p.z;
  v.heading = p.heading;
  if (v.s >= leg.len) arrive(svc, v);
}

function arrive(svc, v) {
  const t = svc.t;
  const trip = v.trip;
  v.k++;
  v.v = 0;
  const i = trip.ord[v.k];
  const here = trip.L.st[i];
  v.at = here.id;
  const late = t - trip.times[v.k].arr;
  v.delay = Math.max(0, late);
  svc.stats.lateMax = Math.max(svc.stats.lateMax, late);
  // (how many got off and on: the airport's travellers walk off a flight by it, world/life/travellers.js)
  const entry = { t, what: 'arrive', line: trip.L.line.id, vehicle: v.id, station: here.id, late: r2(late), trip: trip.id };
  svc.log.push(entry);
  const ex = exchange(svc, v);
  entry.off = ex.off;
  entry.on = ex.on;
  if (v.k >= trip.ord.length - 1) {
    // its trip done: it stands at the terminus for its next one (all off)
    entry.off += v.riders.length;
    svc.stats.alighted += v.riders.length;
    v.riders = [];
    trip.done = true;
    v.trip = null;
    v.leg = null;
    v.phase = 'idle';
    v.readyAt = t + Math.min(here.dwell, 60);
    return;
  }
  v.phase = 'dwell';
  v.arrived = t;
  v.departAt = keepToTime(trip.times[v.k].dep, t, here.dwell);
}

/**
 * How far a ferry coming in to a station along its line's last leg runs inside(x, z) (this world's water), up to want m:
 * the longest of its ways in (0: none; the ferry start, ferryArrival.js, goes straight in when it is short).
 */
export function legRunInside(svc, stationId, want, inside, step = 5) {
  let best = 0;
  for (const L of svc?.lines ?? []) {
    if (!isFerryLine(L.line) || svc.voyageLines?.has(L.line.id)) continue;
    const i = L.st.findIndex((q) => q.id === stationId);
    if (i < 0) continue;
    for (let dir = 0; dir < L.dirs.length; dir++) {
      const k = L.dirs[dir].indexOf(i);
      if (k < 1) continue;
      const leg = L.legs[dir][k - 1];
      let s = Math.max(0, leg.len - want);
      while (s < leg.len - step && !inside(pointAt(leg.path, s).x, pointAt(leg.path, s).z)) s += step;
      const p = pointAt(leg.path, s);
      if (inside(p.x, p.z)) best = Math.max(best, leg.len - s);
    }
  }
  return best;
}

/**
 * A ferry coming in to a station (the ferry start: you walk in on its deck as it arrives, WP-FALKLANDS2,
 * world/transport/routes/ferryArrival.js): on a sea line of ferries calling there (not the voyages' boats), a trip made
 * for it that arrives in about secs s at its cruise, and one of the line's vehicles (one not under way, else its first,
 * else a new one) put on that trip's last leg that far out, under way; inside(x, z): where it may start (on this world's
 * water: from that far out in along the leg till it holds); from [x, z]: it starts there instead (off the leg's line,
 * straight in). Its vehicle marked `arriving` (its leg; arriveFrom): ferryAfloat.js brings it straight in. → { vehicle,
 * trip, s, len, secs } or null (no such line).
 */
export function arriveAt(svc, stationId, { secs = 90, inside = null, step = 5, from = null } = {}) {
  for (const L of svc.lines) {
    if (!isFerryLine(L.line) || svc.voyageLines.has(L.line.id)) continue;
    const i = L.st.findIndex((q) => q.id === stationId);
    if (i < 0) continue;
    for (let dir = 0; dir < L.dirs.length; dir++) {
      const k = L.dirs[dir].indexOf(i);
      if (k < 1) continue;
      const leg = L.legs[dir][k - 1];
      const speed = Math.max(0.5, L.line.vehicle.speed);
      let s = Math.max(0, leg.len - secs * speed);
      // (from a point given, on this world's water off the leg's line: that far out, straight in from there)
      const st = L.st[i];
      if (from) s = Math.max(0, leg.len - Math.hypot(st.x - from[0], st.z - from[1]));
      else if (inside) {
        while (s < leg.len - step) {
          const p = pointAt(leg.path, s);
          if (inside(p.x, p.z)) break;
          s += step;
        }
        const p = pointAt(leg.path, s);
        if (!inside(p.x, p.z)) continue;
      }
      const due = svc.t + (leg.len - s) / speed;
      const probe = makeTrip(svc, L, dir, 0);
      const trip = makeTrip(svc, L, dir, due - probe.times[k].arr);
      trip.id += '~arriving';
      let v = svc.vehicles.find((u) => u.L === L && u.phase !== 'run') ?? svc.vehicles.find((u) => u.L === L) ?? newVehicle(svc, L, L.st[L.dirs[dir][k - 1]]);
      if (v.trip && v.trip !== trip) (v.trip.vehicle = null), (v.trip.done = true);
      trip.vehicle = v;
      Object.assign(v, { trip, k: k - 1, phase: 'run', leg, s, v: speed, at: null, delay: 0, holdUntil: -Infinity, departAt: null, arriving: leg, arriveFrom: from ? [from[0], from[1]] : null });
      v.trips++;
      const p = from ? { x: from[0], z: from[1], heading: Math.atan2(st.z - from[1], st.x - from[0]) } : pointAt(leg.path, s);
      v.x = p.x;
      v.z = p.z;
      v.heading = p.heading;
      svc.trips.push(trip);
      svc.trips.sort((a, b) => a.dep - b.dep);
      svc.log.push({ t: svc.t, what: 'arriving', line: L.line.id, vehicle: v.id, station: stationId, trip: trip.id });
      return { vehicle: v.id, trip: trip.id, s: r2(s), len: r2(leg.len), secs: r2((leg.len - s) / speed) };
    }
  }
  return null;
}

/** A vehicle held where it is (stopped) for s seconds. */
export function holdVehicle(svc, id, s) {
  const v = svc.vehicles.find((u) => u.id === id);
  if (v) v.holdUntil = Math.max(v.holdUntil, svc.t + s);
  return !!v;
}

/** What to draw: each vehicle of the service now. */
export function serviceVehicles(svc) {
  const own = svc.vehicles.map((v) => ({ id: v.id, line: v.L.line.id, lineName: v.L.line.name, kind: v.kind, ...(v.kind !== 'ferry' && isFerryLine(v.L.line) ? { look: 'ferry' } : {}), x: v.x, z: v.z, heading: v.heading, phase: v.phase, station: v.at, load: v.riders.length, capacity: v.capacity, delay: v.delay, speed: v.v, ...(v.afloat?.body?.pose ? { pose: v.afloat.body.pose } : {}), ...(v.air ? { y: v.y, pitch: v.pitch, flight: v.airPhase, ground: v.ground, gate: v.gate } : {}) }));
  // (a line's boats that are the voyages': where each is, `voyage` set: render/voyages.js draws them, not render/transit.js)
  for (const V of svc.voyageBoats ?? []) {
    const L = svc.lines.find((q) => q.line.id === V.line);
    if (!L) continue;
    const stop = V.route?.stops?.[V.stop];
    own.push({
      id: V.id, line: V.line, lineName: L.line.name, kind: L.line.vehicle.kind, x: V.pos[0], z: V.pos[1],
      // (a voyage's heading is the boat's yaw, its bow along (cos, −sin): the service's is atan2(dz, dx))
      heading: -(V.heading ?? 0), phase: V.phase === 'underway' ? 'run' : 'dwell', station: V.phase === 'underway' ? null : stop?.station ?? null,
      load: voyageLoad(svc, V.id), capacity: L.line.vehicle.capacity, delay: 0, speed: V.phase === 'underway' ? V.cruise ?? 0 : 0, voyage: true,
    });
  }
  return own;
}

/**
 * A station's departure board from clock t: [{ line, time (scheduled), expected, to (the trip's last station's name),
 * vehicle }], the next n.
 */
export function boardAt(svc, stationId, t = svc.t, n = 6) {
  const out = [];
  for (const trip of svc.trips) {
    if (trip.done) continue;
    const k = trip.ord.findIndex((i, j) => trip.L.st[i].id === stationId && j < trip.ord.length - 1);
    if (k < 0) continue;
    const time = trip.times[k].dep;
    // (a line the voyages' boats run: its boat's expected time, a late one's later, WP-SEASTOP: voyageLine.js)
    const voy = svc.voyageLines.has(trip.L.line.id);
    if (time < t - 60 && !voy) continue;
    const v = trip.vehicle;
    const expected = voy ? voyageExpected(svc, trip, k, time) : v && v.trip === trip ? Math.max(time, (v.departAt ?? time), time + (v.k <= k ? v.delay : 0)) : time;
    if (expected < t - 60) continue;
    out.push({ line: trip.L.line.name, time, expected, to: trip.L.st[trip.ord[trip.ord.length - 1]].name, vehicle: v?.id ?? null });
  }
  return out.sort((a, b) => a.time - b.time).slice(0, n);
}

/**
 * A service begun at t with what is under way then where the timetable has it (FEAT-301: clock.json `service.warm`):
 * made that long before t and run up to it, the vehicles already out on their routes, not all at their first
 * stations. The log of the run-up kept out of the service's (its departures were before t).
 */
export function warmService(opts, warm = CLOCK.service.warm) {
  const t = opts.t;
  const svc = makeService({ ...opts, t: t - warm });
  if (warm > 0) stepService(svc, warm);
  svc.log.length = 0;
  svc.start = t;
  return svc;
}

/** The world's sea for the service's sea legs: { depthAt, box, ways } (none: no sea, no voxels; WP-SEASTOP). */
export function worldSea(w, T) {
  if (!w?.sea || !w.mat || typeof w.idx !== 'function' || !w.size) return {};
  const wat = new Set();
  MATERIALS.forEach((m, i) => (m?.fluidity ?? 0) >= 0.95 && wat.add(i));
  const level = +w.sea.level || 0;
  return { depthAt: voxelDepth(w, level, (i) => w.mat[i] && !wat.has(w.mat[i])), box: [0, 0, w.size[0], w.size[2]], ways: (T.seaWays ??= new Map()) };
}

/** A world's service (sim/simulation.js, each step): made the first time; the sky's clock it keeps to while it runs. */
export function stepTransit(sim, dt) {
  const T = sim.world.transit;
  const W = sim.weather;
  const clock = W?.clock === 'running' ? yearSeconds(W) : null;
  // (the clock set back, or jumped ahead (the time pane, FEAT-301): the service begun again from it)
  if (T.svc && clock != null && (clock < T.svc.t - 60 || clock > T.svc.t + CLOCK.service.rebuildAhead)) T.svc = null;
  // (the routing panel's preview of a time of day, world/transport/routes/routing.js: Play begins its own)
  if (T.svc?.preview) T.svc = null;
  if (!T.svc) {
    // (a sea line's legs planned where they cross land: the world's sea, its ways kept with the world's transit, WP-SEASTOP)
    const sea = worldSea(sim.world, T);
    T.svc = warmService({ routes: T.routes, transport: T.transport, t: clock ?? yearSeconds(W) ?? 8 * 3600, year: W?.year ?? 2026, voyageLines: T.voyageLines, ...sea });
  }
  // (the lines the voyages' boats run: their boats, where they are now: sea/voyages.js, ferryVoyages.js; their
  // passengers off and on, the voyages' clock and how many clock seconds one of theirs is (sea/voyages.js rateOf),
  // WP-SEASTOP: voyageLine.js)
  T.svc.voyageBoats = T.voyageLines?.length ? (sim.world.voyages?.svc?.voyages ?? []).filter((V) => V.line) : null;
  if (T.svc.voyageBoats) {
    T.svc.voyageT = sim.world.voyages?.svc?.t ?? 0;
    T.svc.voyageRate = W?.clock === 'running' ? Math.max(1, W.timeSpeed ?? 60) : 1;
    voyageRiders(T.svc);
  }
  // (the wind over the ground: the airports' runway ends into it, WP-AIR2: air/flights.js runwayEndOf)
  T.svc.wind = W ? { speed: Math.max(0, +W.windSpeed || 0), dir: ((+W.windDir || 0) * Math.PI) / 180 } : null;
  // (the clock running faster than the simulation: the service caught up with it, at most ten minutes a step)
  const by = clock != null ? Math.max(0, Math.min(600, clock - T.svc.t)) : dt;
  if (by > 0) stepService(T.svc, by);
  // (its ferries afloat on this place's water, WP-FERRY: ferryAfloat.js)
  stepFerries(sim, T, by, dt);
}
