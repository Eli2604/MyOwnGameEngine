import { lanePos, laneEnd, laneStart, dirFrom, turnPath, alongPath, lightOf, carRoute, turnSide, freeSlot, footOf, CROSS_W } from '../../gen/city/streets.js';
import { newCar, boardCar, leaveCar } from '../../../sim/cars.js';
import { driveTo } from '../../../ai/carDriver.js';
import { routePathEdges } from '../../../models/routeNet.js';
import { surfaceGrip } from '../../../sim/groundContact.js';
import { windHeading } from '../../../sim/wind.js';
// (a bus on a timetable keeps to it the service's way: FEAT-238, world/transport/routes/cityBus.js)
import { busDue, nextBusAt, BUS_DWELL } from './cityBus.js';
import { keepToTime } from './schedule.js';
// (the road traffic's model: the far cars as flow, MOBIL near; its numbers the rules file's: WP-TRAFFIC2)
import { farSpeed, queueOf } from './flow.js';
import { TRAFFIC_RULES } from './flowSpec.js';
// (the drivers keep to the posted limit; a fire engine couples to the nearest hydrant: FEAT-412)
import { STREET_KIT, nearestHydrant, hydrantStop } from '../../gen/city/streetKit.js';

/**
 * The city's traffic (no three.js): cars, buses and the emergency services on the road graph of
 * src/world/gen/city/streets.js, keeping right, at each road's speed.
 *
 *  - A car on the move is on a lane (edge, dir, lane) at s along it, or turning into the next one
 *    (s < 0: on the turn's curve through the junction). Its speed by the intelligent driver
 *    model (IDM: a free road's acceleration towards the road's speed; braking for the car in
 *    front, with a gap of 2.5 m + 1.3 s; for a red or amber light at the stop line; to give way;
 *    for people on a crossing it would cross; at the end of its way), stepped in sub-steps of at
 *    most 0.25 s of the clock: a queue forms behind a stopped car and moves off as it does.
 *  - Junctions: a red light holds it at the stop line, an amber one if it can still stop; at a
 *    give-way it waits while a car is in the junction or one on the through road is less than
 *    4 s off; it does not go into a junction it cannot get out of (its way out queued back).
 *  - Lanes: on a road of two lanes each way it takes the inner one to turn left, the outer to
 *    turn right (each lane's choice made for its whole way when it sets off).
 *  - Parking: in a bay (a kerb bay or a car park's: streets.js slots) it pulls out when the lane
 *    is clear behind it, and in at the end of its way, along the bay's way in.
 *  - Buses: round a loop of the city's roads, stopping at its stops (20 s).
 *  - The emergency services: a fire engine or a police car from its station to where it is
 *    called (lights flashing: through red lights, a little faster), a quarter of an hour there,
 *    back to the station. A fire engine stops beside the hydrant nearest the fire, within its hose's reach (c.hydrant,
 *    c.hose m; src/world/gen/city/streetKit.js nearestHydrant, FEAT-412).
 *  - The speed limit (FEAT-412): a road's speed is its posted limit's (streets.js E.limit, km/h, what its signs say);
 *    an ordinary driver's own pace at most src/files/rules/streetKit.json drivers.over over it (a speeder, police.js,
 *    and the emergency services above it as before).
 *  - Patrols (src/world/life/police.js): a police car round a loop of the roads (patrolLoop: from where
 *    it is through a few junctions of its district and back), on until it is called; then with
 *    lights and siren to the scene (`siren`: the cars ahead of it on its lane slow, pull over to
 *    the kerb and wait for it to pass; it goes by them), and round its loop again after.
 *  - Near the player (and the clock at real time): a car is the world's own car (sim/cars.js,
 *    its dynamics, ai/carDriver.js at its wheel along the lane's points, its speed set by this
 *    model): it collides, skids, can be hit, stops for a man in the road. Further off it is only
 *    its lane position (a few multiplications a step).
 *  - On the road traffic's model (world/transport/routes/flow.js, WP-TRAFFIC2; the numbers src/files/rules/traffic.json `city` and
 *    `model`): an ordinary car (not a bus, a patrol, the emergency services, a stolen or chased one) further than
 *    `city.near` m from the focus (back within near − margin) is flow: its speed the far model's (flow.js farSpeed:
 *    the room to what is ahead of it — the car in front, a red light's stop line, a junction it cannot get out of, the
 *    end of its way — less its gap, over its time gap), no acceleration of its own; it keeps its lane, its route and
 *    its place, so near again it drives on where it is. No focus (a test, a headless city): all near, as before.
 *    Near, on a straight through a street of two lanes a way, a driver changes lane by MOBIL (its gain, the braking it
 *    asks of the one behind, politeness and threshold the model's), eased across (lat). cityTrafficCounts: the
 *    streets' live counts as the routes' (vehicles, near and as flow, average speed, queues).
 *  - The road's state (roadCondition, every 5 s of the clock): the grip at a dozen points of its
 *    lanes (sim/groundContact.js: snow lying, slush, frost, black ice, a wet road): on a slippery
 *    road its drivers go slower (to half the road's speed on ice), keep longer gaps (to ~3 s), pull
 *    away and brake more gently. A strong side wind's gusts nudge them across their lane (a bus,
 *    a van, a fire engine more); those under the world's dynamics feel the real wind.
 */

const IDM = { a: 1.4, b: 2.2, T: 1.3, s0: 2.5 };
const CITY = TRAFFIC_RULES.city, MODEL = TRAFFIC_RULES.model;
/** Getting into and out of a city's car by the world's (FEAT-328, WP-PORTGETIN): src/files/rules/traffic.json city.getIn. */
export const GET_IN = CITY.getIn ?? { startAt: 6, keepParked: 3 };
/** A driver's own pace at most this × the road's speed, its posted limit's (streetKit.json drivers.over; a speeder's set apart: police.js). */
const KEEP_TO = 1 + (STREET_KIT.drivers?.over ?? 0);
/** An ordinary car (one the flow model may take far off, MOBIL near): not a bus, a patrol, an emergency, a stolen or chased one. */
const plainCar = (c) => (c.kind === 'car' || c.kind === 'suv' || c.kind === 'van') && !c.emergency && !c.siren && !c.flee && !c.thief && !c.pursuing && !c.patrol && !c.loop && !(c.aside > 0);
/** The driver model on the road as it is now (roadCondition: city.cond), during a step. */
let K = IDM;
const SUB = 0.25; // s of the clock a sub-step, at most
const BAY_SPEED = 2.2; // m/s along its way into or out of a bay
export const CAR_KINDS = {
  car: { len: 4.4, w: 1.8, h: 1.45 },
  suv: { len: 4.8, w: 1.95, h: 1.7 },
  bus: { len: 12, w: 2.5, h: 3.1 },
  police: { len: 4.8, w: 1.9, h: 1.5 },
  van: { len: 5.4, w: 2.0, h: 2.3 },
  fire: { len: 8.5, w: 2.5, h: 3.1 },
  ambulance: { len: 5.6, w: 2.0, h: 2.4 }, // (WP-GROUPFLOW3: called to the hurt, from the hospital)
};
const COLOURS = ['#c8c8c8', '#1d1d1f', '#f2f2f0', '#7a1d1d', '#1f3d6b', '#4a4f55', '#2f5d3a', '#9a8a6a', '#b05a1a', '#3b3b6d'];
const hyp = Math.hypot;
const laneKey = (e, dir, lane) => (e * 2 + (dir > 0 ? 0 : 1)) * 4 + lane;

export function initTraffic(city) {
  city.cars = [];
  city.lanes = new Map();
  city.carN = 0;
  city.t ??= 0;
}

/** A car parked in bay q (kind car | suv | bus | police | fire). */
export function addCar(city, q, o = {}) {
  const K = CAR_KINDS[o.kind ?? 'car'];
  const c = {
    id: ++city.carN, kind: o.kind ?? 'car', len: K.len, w: K.w, h: K.h, color: o.color ?? COLOURS[(city.carN * 7) % COLOURS.length],
    state: 'parked', slot: q, e: q?.e ?? 0, dir: q?.dir ?? 1, lane: 0, s: 0, v: 0, route: null, ri: 0, lanes: null, turns: [],
    man: null, x: q?.x ?? 0, z: q?.z ?? 0, yaw: q?.yaw ?? 0, owner: o.owner ?? null, vf: Math.min(KEEP_TO, 0.92 + ((city.carN * 37) % 17) / 100),
    emergency: !!o.emergency, phys: null, dest: null, wait: 0, log: [],
  };
  if (q) q.car = c;
  city.cars.push(c);
  return c;
}

/** Send a car (parked, or on the move) to a bay or to a lane point { e, dir, s }. onArrive(c) when it is there. */
export function driveCar(city, c, to, o = {}) {
  const dest = to.path ? { e: to.e, dir: to.dir, s: to.s, slot: to } : { e: to.e, dir: to.dir, s: to.s, slot: null };
  if (dest.slot) {
    if (dest.slot.car && dest.slot.car !== c) return false;
    dest.slot.car = c;
  }
  c.dest = dest;
  c.onArrive = o.onArrive ?? null;
  c.urgent = !!o.urgent;
  c.log.push('off to ' + (dest.slot ? 'bay ' + dest.slot.id : 'lane ' + dest.e));
  if (c.state === 'parked') {
    c.state = 'out';
    c.wait = 0;
    c.man = null;
  } else if (c.state === 'drive' || c.state === 'stop') {
    c.state = 'drive';
    planRoute(city, c);
  }
  return true;
}

/** Its way from the lane it is on to its destination's lane (round the block when that is behind it). */
function planRoute(city, c) {
  const S = city.S, D = c.dest;
  let r = null;
  if (D.e === c.e && D.dir === c.dir && D.s > c.s + 4) r = [[c.e, c.dir]];
  else {
    const n = laneEnd(S, c.e, c.dir);
    for (const e2 of S.nodes[n].edges) {
      if (e2 === c.e && S.nodes[n].deg > 1) continue;
      const q = carRoute(S, e2, dirFrom(S, e2, n), D.e, D.dir);
      if (q && (!r || q.length < r.length - 1)) r = [[c.e, c.dir], ...q];
    }
    // (the shared route network's shortest way over its waypoints, when it has one)
    const net = city.routeNet;
    if (net) {
      const pe = routePathEdges(net, n, laneStart(S, D.e, D.dir));
      if (pe) {
        const rn = [[c.e, c.dir]];
        let ok = true;
        for (const step of pe) {
          const ei = S.edgeIdx.get(net.edges[step.edge]?.cityEdge);
          if (ei == null) {
            ok = false;
            break;
          }
          // (the shared net uses the layout's node ids; the street edges use them too)
          rn.push([ei, S.edges[ei].a === step.from ? 1 : -1]);
        }
        // (no turning back along its own street where it could go on: the net knows no lanes, carRoute's rule above)
        if (ok && rn.length > 1 && rn[1][0] === c.e && S.nodes[n].deg > 1) ok = false;
        if (ok) {
          const last = rn[rn.length - 1];
          if (!(last[0] === D.e && last[1] === D.dir)) rn.push([D.e, D.dir]);
          if (!r || rn.length <= r.length) r = rn;
        }
      }
    }
  }
  r ??= [[c.e, c.dir]];
  c.route = r;
  c.ri = 0;
  c.turns = [];
  // each lane's lane: the inner to turn left, the outer to turn right (or to park), else as it likes
  c.lanes = r.map(([e, d], i) => {
    const P = S.edges[e].perDir;
    if (P <= 1) return 0;
    if (i === r.length - 1) return D.slot || c.kind === 'bus' ? P - 1 : c.id % P;
    const ts = turnSide(S, e, d, r[i + 1][0], r[i + 1][1]);
    return ts < 0 ? 0 : ts > 0 ? P - 1 : c.id % P;
  });
  if (c.state === 'drive' && c.lane !== c.lanes[0]) {
    // (a lane change where it is: across to the one it wants)
    moveLane(city, c, c.e, c.dir, c.lanes[0]);
  }
}

function laneList(city, e, dir, lane) {
  const k = laneKey(e, dir, lane);
  let L = city.lanes.get(k);
  if (!L) city.lanes.set(k, (L = []));
  return L;
}
function moveLane(city, c, e, dir, lane) {
  if (c.inLane) {
    const L = laneList(city, c.e, c.dir, c.lane);
    const k = L.indexOf(c);
    if (k >= 0) L.splice(k, 1);
  }
  c.e = e;
  c.dir = dir;
  c.lane = lane;
  const L = laneList(city, e, dir, lane);
  let k = 0;
  while (k < L.length && L[k].s > c.s) k++;
  L.splice(k, 0, c);
  c.inLane = true;
}
function leaveLanes(city, c) {
  if (!c.inLane) return;
  const L = laneList(city, c.e, c.dir, c.lane);
  const k = L.indexOf(c);
  if (k >= 0) L.splice(k, 1);
  c.inLane = false;
  if (c.inBox != null) {
    city.S.nodes[c.inBox].box--;
    c.inBox = null;
  }
}

/** The turn into route item i (from item i - 1), made once. */
function turnInto(city, c, i) {
  if (c.turns[i]) return c.turns[i];
  const [e1, d1] = c.route[i - 1], [e2, d2] = c.route[i];
  return (c.turns[i] = turnPath(city.S, e1, d1, c.lanes[i - 1], e2, d2, c.lanes[i]));
}

/* ------------------------------------------------------------------ the driver model */

function idmAcc(v, v0, gap, dv) {
  v0 *= K.vf ?? 1;
  const free = 1 - (v / Math.max(0.1, v0)) ** 4;
  if (gap === Infinity) return K.a * free;
  if (gap <= 0.05) return -9;
  const ss = K.s0 + Math.max(0, v * K.T + (v * dv) / (2 * Math.sqrt(K.a * K.b)));
  return Math.max(-9, K.a * (free - (ss / gap) ** 2));
}

/**
 * The road's state for the traffic (city.cond), from the grip at a dozen points of its lanes
 * (sampled every 5 s of the clock): { mu (the lowest of the middle half: the road as it mostly is,
 * its worst patches counted), vf (× the road's speed), a, b, T, s0 (the IDM's) }. Black ice counts
 * as a little better than it is (the drivers do not all see it), and a frost makes them wary.
 */
export function roadCondition(city, t) {
  const w = city.sim?.world;
  if (!w?.mat) return (city.cond = null);
  if (city.cond && t - (city.condT ?? -1e9) < 5) return city.cond;
  city.condT = t;
  const S = city.S, E = S.edges;
  if (!E?.length) return (city.cond = null);
  const mus = [];
  const p = [0, 0, 0, 0];
  for (let k = 0; k < 12; k++) {
    const e = (k * 7919 + Math.floor(t / 5) * 31) % E.length;
    lanePos(S, e, k % 2 ? 1 : -1, 0, E[e].laneLen * ((k * 0.37) % 1), p);
    const g = surfaceGrip(w, p[0], p[1], { y: (S.y ?? 0) + 2 });
    if (!g) continue;
    mus.push(g.surface === 'ice' && g.label === 'black ice' ? Math.max(g.mu, 0.25) : g.mu);
  }
  if (!mus.length) return (city.cond = null);
  mus.sort((a, b) => a - b);
  let mu = mus[Math.floor(mus.length * 0.25)];
  if ((city.sim.weather?.ambient ?? 10) < 2) mu = Math.min(mu, 0.8);
  const bad = Math.min(1, Math.max(0, 1 - mu / 0.8));
  city.cond = {
    mu, vf: Math.min(1, Math.max(0.45, 0.45 + 0.7 * mu)),
    a: IDM.a * Math.max(0.35, 1 - bad), b: IDM.b * Math.max(0.35, 1 - 0.8 * bad), T: IDM.T * (1 + 1.4 * bad), s0: IDM.s0 + 1.5 * bad,
  };
  return city.cond;
}

/** Must car c stop at the end of its lane (its light, the give-way, a crossing in use, its way out full)? */
function mustStop(city, c, t, toLine) {
  const S = city.S;
  const n = laneEnd(S, c.e, c.dir);
  const N = S.nodes[n];
  // (a stolen car fleeing the police runs the lights too: src/ai/commanders/pursuit.js)
  if (c.emergency || c.flee) return false;
  if (crossBusy(city, n, c.e)) return true;
  if (N.ctrl === 'signal') {
    const L = lightOf(S, n, c.e, t);
    if (L === 'red') return true;
    if (L === 'amber' && toLine > (c.v * c.v) / (2 * 3.5) + 1) return true;
  } else if (N.ctrl === 'giveway' && !N.major.has(c.e)) {
    if (N.box > 0) return true;
    for (const e of N.major) {
      const E = S.edges[e];
      const d = E.b === n ? 1 : -1;
      for (let l = 0; l < E.perDir; l++) {
        const L = city.lanes.get(laneKey(e, d, l));
        const q = L?.[0];
        if (q && q.s > E.laneLen - 45 && (E.laneLen - q.s) / Math.max(q.v, 1.5) < 4) return true;
      }
    }
  }
  // (not into a junction it cannot get out of)
  if (c.ri + 1 < c.route.length && toLine < 12) {
    const [e2, d2] = c.route[c.ri + 1];
    const L2 = city.lanes.get(laneKey(e2, d2, c.lanes[c.ri + 1]));
    const last = L2?.at(-1);
    if (last && last !== c && last.s < c.len + 1 && last.v < 2) return true;
  }
  return false;
}
const crossBusy = (city, n, e) => (city.cross?.get(n * 100000 + e) ?? 0) > 0;

/** The acceleration car c wants now. */
function wantAcc(city, c, t) {
  const S = city.S, E = S.edges[c.e];
  const v0 = (c.emergency ? E.speed * 1.25 : c.flee ? E.speed * 1.15 : E.speed * c.vf) * (c.kind === 'bus' ? 0.85 : 1);
  let a = idmAcc(c.v, v0, Infinity, 0);
  const L = laneList(city, c.e, c.dir, c.lane);
  const k = L.indexOf(c);
  const last = c.ri >= c.route.length - 1;
  const front = c.s + c.len / 2;
  // the car in front, on this lane or (near its end) on the next
  // (a car pulled over for a siren is no obstacle to the one with its siren on: it goes by; nor a police car stopped at the kerb at its call to anyone)
  let kq = k - 1;
  while (kq >= 0 && L[kq].aside > 0.5 && (c.siren || c.flee || L[kq].state === 'scene')) kq--;
  if (kq >= 0) {
    const q = L[kq];
    // (a patrol car after a stolen car keeps close behind it: a gap of 1 m + 0.35 s, src/ai/commanders/pursuit.js)
    const gap = q.s - c.s - (q.len + c.len) / 2;
    a = Math.min(a, idmAcc(c.v, v0, c.pursuing === q ? gap + c.v * (K.T - 0.35) + (K.s0 - 1) : gap, c.v - q.v));
  } else if (!last && E.laneLen - c.s < 70) {
    const [e2, d2] = c.route[c.ri + 1];
    const L2 = city.lanes.get(laneKey(e2, d2, c.lanes[c.ri + 1]));
    const q = L2?.at(-1);
    if (q && q !== c) a = Math.min(a, idmAcc(c.v, v0, E.laneLen - c.s + turnInto(city, c, c.ri + 1).len + q.s - (q.len + c.len) / 2, c.v - q.v));
  }
  // a police car across the road ahead (a roadblock: every lane of its side, src/ai/commanders/pursuit.js)
  if (city.blocks?.length) for (const q of city.blocks) if (q !== c && q.e === c.e && q.dir === c.dir && q.s > c.s) a = Math.min(a, idmAcc(c.v, v0, q.s - c.s - (q.len + c.len) / 2 - 0.5, c.v));
  // the stop line (not once it is over it)
  if (!last && c.s >= 0 && front < E.laneLen - 0.2) {
    const toLine = E.laneLen - front;
    if (toLine < 80 && mustStop(city, c, t, toLine)) a = Math.min(a, idmAcc(c.v, v0, toLine + IDM.s0 - 0.6, c.v));
  }
  // in a junction: people on the crossing it is turning across
  if (c.s < 0 && c.inBox != null && crossBusy(city, c.inBox, c.e)) {
    const stop = -(CROSS_W + 1.2);
    if (front < stop) a = Math.min(a, idmAcc(c.v, v0, stop - front + IDM.s0 - 0.6, c.v));
  }
  // a bus stop
  if (c.kind === 'bus' && c.stops) {
    const st = c.stops.find((q) => q.ri === c.loopI && q.s > c.s - 0.5);
    if (st && !c.dwellDone?.has(st)) a = Math.min(a, idmAcc(c.v, v0, st.s - c.s + IDM.s0, c.v));
  }
  // the end of its way
  if (last && c.dest && !(c.kind === 'bus')) a = Math.min(a, idmAcc(c.v, v0, c.dest.s - c.s + IDM.s0 - 0.3, c.v));
  // pulled over for a siren behind it: to a stop at the kerb
  if (c.yieldUntil > t) a = Math.min(a, -Math.min(4, c.v * 1.5 + 0.5));
  return a;
}

/** Who is at the wheel of a car under the world's dynamics (a thief who has come near: he, seated in it). */
export function setDriver(c, m) {
  const P = c.phys;
  if (!P || c.driver === m) return;
  if (c.driver) {
    leaveCar(P, c.driver);
    if (c.driver.inCar === P) c.driver.inCar = null;
  }
  boardCar(P, m, 0);
  m.inCar = P;
  c.driver = m;
}

/** Its point and heading now (into c.x, c.z, c.yaw). */
const _p = [0, 0, 0, 0];
export function carPose(city, c) {
  const S = city.S;
  if (c.man) {
    const m = c.man;
    alongPath(m.path, m.s, _p);
    c.x = _p[0];
    c.z = _p[1];
    // (backing out of a car park's bay: its nose the other way)
    const back = m.s < (m.back ?? 0) ? -1 : 1;
    if (hyp(_p[2], _p[3]) > 0.5) c.yaw = Math.atan2(-_p[3] * back, _p[2] * back);
    return;
  }
  if (c.state === 'parked' || !c.route) return;
  if (c.s < 0 && c.ri > 0) {
    const T = turnInto(city, c, c.ri);
    alongPath(T, T.len + c.s, _p);
  } else lanePos(S, c.e, c.dir, c.lane, c.s, _p);
  c.x = _p[0];
  c.z = _p[1];
  // (a lane change eased across: lat m right of its lane)
  if (c.lat && c.s >= 0) {
    c.x += -_p[3] * c.lat;
    c.z += _p[2] * c.lat;
  }
  // (pulled over for a siren: towards the kerb, on its right)
  if (c.aside > 0 && c.s >= 0) {
    const E = S.edges[c.e];
    const off = c.aside * ((E.perDir - c.lane - 0.5) * E.laneW * 0.8 + 0.5);
    c.x += -_p[3] * off;
    c.z += _p[2] * off;
  }
  c.yaw = Math.atan2(-_p[3], _p[2]);
  // a strong side wind's gusts: nudged across its lane (high-sided: more)
  const W = city.sim?.weather;
  if (W?.windSpeed > 6 && c.s >= 0 && !c.phys) {
    const n = Math.hypot(_p[2], _p[3]) || 1;
    const [ux, uz] = windHeading(W);
    const cross = (ux * -_p[3] + uz * _p[2]) * (W.windSpeed / n);
    const tt = city.t ?? 0;
    const gust = Math.max(0, Math.sin(0.9 * tt + c.id * 1.7) * Math.sin(0.37 * tt + c.id));
    const off = Math.max(-0.5, Math.min(0.5, 0.012 * cross * gust * (c.h > 2 ? 1.8 : 1)));
    c.nudge = off;
    c.x += (-_p[3] / n) * off;
    c.z += (_p[2] / n) * off;
  } else c.nudge = 0;
}

/** On along its way by ds (to the next lane at the end of this one). */
function advance(city, c, ds) {
  const S = city.S;
  c.s += ds;
  if (c.inBox != null && c.s >= 0) {
    S.nodes[c.inBox].box--;
    c.inBox = null;
  }
  const E = S.edges[c.e];
  if (c.s > E.laneLen && c.ri + 1 < c.route.length) {
    const T = turnInto(city, c, c.ri + 1);
    const over = c.s - E.laneLen;
    const n = laneEnd(S, c.e, c.dir);
    c.ri++;
    const [e2, d2] = c.route[c.ri];
    c.s = over - T.len;
    moveLane(city, c, e2, d2, c.lanes[c.ri]);
    if (c.inBox != null) S.nodes[c.inBox].box--;
    c.inBox = n;
    S.nodes[n].box++;
    if (c.s >= 0) {
      S.nodes[n].box--;
      c.inBox = null;
    }
    // a bus (a patrol car) round its loop: the loop again
    if (c.loop) {
      c.loopI = (c.loopI + 1) % c.loopN;
      if (c.ri >= c.route.length - 2) extendLoop(c);
    }
  }
}

/** The traffic, dtc s of the clock on, at clock second t. */
export function stepTraffic(city, dtc, t) {
  const n = Math.max(1, Math.ceil(dtc / SUB - 1e-9));
  const h = dtc / n;
  K = roadCondition(city, t) ?? IDM;
  flowLod(city);
  try {
    for (let k = 0; k < n; k++) subStep(city, h, t - dtc + (k + 1) * h);
  } finally {
    K = IDM;
  }
}

function subStep(city, h, t) {
  const S = city.S;
  for (const L of city.lanes.values()) if (L.length > 1) L.sort((p, q) => q.s - p.s);
  for (const c of city.cars) {
    if (c.state === 'parked') {
      if (c.ambient && t >= c.wait) {
        const q = freeSlot(S, ...randomPoint(city));
        if (q) driveCar(city, c, q);
        else c.wait = t + 300;
      }
      continue;
    }
    if (c.state === 'out') {
      stepOut(city, c, h, t);
      continue;
    }
    if (c.state === 'in') {
      const m = c.man;
      m.s += BAY_SPEED * h;
      if (m.s >= m.path.len) {
        c.man = null;
        c.state = 'parked';
        c.v = 0;
        const q = c.dest.slot;
        c.slot = q;
        c.x = q.x;
        c.z = q.z;
        c.yaw = q.yaw;
        c.log.push('parked');
        if (c.ambient) c.wait = t + 300 + city.rand() * 2400;
        const cb = c.onArrive;
        c.onArrive = null;
        c.dest = null;
        cb?.(c, t);
      }
      continue;
    }
    if (c.state === 'scene') {
      if (t >= c.wait) goBack(city, c);
      continue;
    }
    if (c.phys) continue; // (the world's dynamics move it: syncPhysics)
    if (c.state === 'stop') {
      c.v = 0;
      if (t >= c.wait) {
        c.state = 'drive';
        c.dwellDone.add(c.stopAt);
      }
      continue;
    }
    if (c.lat) c.lat = Math.abs(c.lat) < 0.02 ? 0 : c.lat * Math.max(0, 1 - 1.5 * h);
    // far off: as flow (the road traffic's far model)
    if (c.flow) {
      farStep(city, c, h, t);
      continue;
    }
    // drive (a siren behind it on its lane: pull over and let it by)
    yieldTo(city, c, h, t);
    mobil(city, c, t);
    const a = wantAcc(city, c, t);
    const v = Math.max(0, c.v + a * h);
    advance(city, c, ((c.v + v) / 2) * h);
    c.v = v;
    arrived(city, c, t);
  }
}

/* ------------------------------------------------------------------ on the flow model (WP-TRAFFIC2) */

/**
 * Where a city's car becomes flow (m from the focus): the city's own `flowNear` (the scene's: its place's city, set in
 * the editor's ⛰ Terrain › City life and by the assistant's setCityLife, FEAT-247 (6)), else the rules file's city.near.
 */
export const flowNearOf = (city) => (city?.opts?.flowNear > 0 ? Math.max(CITY.margin + 1, +city.opts.flowNear) : CITY.near);
/** Which cars are flow now: the ordinary ones on the move beyond flowNearOf(city) m of the focus (city.flowFocus). */
function flowLod(city) {
  const F = city.flowFocus;
  for (const c of city.cars) {
    if (!F || c.state !== 'drive' || c.phys || c.man || !plainCar(c)) {
      c.flow = false;
      continue;
    }
    const d = hyp(c.x - F[0], c.z - F[2]);
    const near = flowNearOf(city);
    c.flow = d > (c.flow ? near - CITY.margin : near);
  }
}

/** A car as flow: the far model's speed by its room to what is ahead of it; its lane, route and place kept. */
function farStep(city, c, h, t) {
  const E = city.S.edges[c.e];
  const v0 = E.speed * c.vf * (K.vf ?? 1);
  let v = farSpeed(roomAhead(city, c, t), K.s0, K.T, v0);
  if (c.yieldUntil > t) v = Math.max(0, c.v - 4 * h);
  advance(city, c, v * h);
  c.v = v;
  arrived(city, c, t);
}

/** Its room (m, bumper to bumper) to the nearest of what it stops for: as wantAcc's (an ordinary car's). */
function roomAhead(city, c, t) {
  const S = city.S, E = S.edges[c.e];
  let room = Infinity;
  const L = laneList(city, c.e, c.dir, c.lane);
  const k = L.indexOf(c);
  const last = c.ri >= c.route.length - 1;
  const front = c.s + c.len / 2;
  if (k > 0) room = L[k - 1].s - c.s - (L[k - 1].len + c.len) / 2;
  else if (!last && E.laneLen - c.s < 70) {
    const [e2, d2] = c.route[c.ri + 1];
    const q = city.lanes.get(laneKey(e2, d2, c.lanes[c.ri + 1]))?.at(-1);
    if (q && q !== c) room = E.laneLen - c.s + turnInto(city, c, c.ri + 1).len + q.s - (q.len + c.len) / 2;
  }
  if (city.blocks?.length) for (const q of city.blocks) if (q !== c && q.e === c.e && q.dir === c.dir && q.s > c.s) room = Math.min(room, q.s - c.s - (q.len + c.len) / 2 - 0.5);
  if (!last && c.s >= 0 && front < E.laneLen - 0.2) {
    const toLine = E.laneLen - front;
    if (toLine < 80 && mustStop(city, c, t, toLine)) room = Math.min(room, toLine + IDM.s0 - 0.6);
  }
  if (c.s < 0 && c.inBox != null && crossBusy(city, c.inBox, c.e)) {
    const stop = -(CROSS_W + 1.2);
    if (front < stop) room = Math.min(room, stop - front + IDM.s0 - 0.6);
  }
  if (last && c.dest) room = Math.min(room, c.dest.s - c.s + IDM.s0 - 0.3);
  return room;
}

/**
 * MOBIL on the city's streets (near, an ordinary car on a straight through a street of two lanes a way, not near
 * its end): to the lane beside it when its gain (and the politeness share of the others') is over the threshold
 * and the new one behind it need not brake harder than safeBrake. Its turn's lane is kept (planRoute chose it).
 */
function mobil(city, c, t) {
  if (!plainCar(c) || c.s < 0 || c.yieldUntil > t || c.ri >= c.route.length - 1 || t < (c.thinkT ?? 0)) return;
  const S = city.S, E = S.edges[c.e];
  if (E.perDir < 2 || E.laneLen - c.s < 40) return;
  c.thinkT = t + MODEL.think * (0.7 + 0.6 * ((c.id * 0.618 + t) % 1));
  const [e2, d2] = c.route[c.ri + 1];
  if (turnSide(S, c.e, c.dir, e2, d2) !== 0) return;
  const v0 = (b) => S.edges[b.e].speed * b.vf;
  const gapTo = (b, q) => (q ? q.s - b.s - (q.len + b.len) / 2 : Infinity);
  const L = laneList(city, c.e, c.dir, c.lane);
  const k = L.indexOf(c);
  const fOld = k > 0 ? L[k - 1] : null, oOld = L[k + 1] ?? null;
  const aOld = idmAcc(c.v, v0(c), gapTo(c, fOld), fOld ? c.v - fOld.v : 0);
  // (the old one behind: its gain when c has gone)
  const oGain = oOld ? idmAcc(oOld.v, v0(oOld), gapTo(oOld, fOld), fOld ? oOld.v - fOld.v : 0) - idmAcc(oOld.v, v0(oOld), gapTo(oOld, c), oOld.v - c.v) : 0;
  let best = -1, bestGain = MODEL.threshold;
  for (const l2 of [c.lane - 1, c.lane + 1]) {
    if (l2 < 0 || l2 >= E.perDir) continue;
    const A = laneList(city, c.e, c.dir, l2);
    let f = null, b = null;
    for (const q of A) {
      if (q.s > c.s) f = q;
      else if (!b) b = q;
    }
    if (f && gapTo(c, f) < K.s0 * 0.5) continue;
    if (b && gapTo(b, c) < K.s0 * 0.5) continue;
    let bGain = 0;
    if (b) {
      const bNew = idmAcc(b.v, v0(b), gapTo(b, c), b.v - c.v);
      if (bNew < -MODEL.safeBrake) continue;
      bGain = bNew - idmAcc(b.v, v0(b), gapTo(b, f), f ? b.v - f.v : 0);
    }
    const gain = idmAcc(c.v, v0(c), gapTo(c, f), f ? c.v - f.v : 0) - aOld + MODEL.politeness * (bGain + oGain);
    if (gain > bestGain) (bestGain = gain), (best = l2);
  }
  if (best < 0) return;
  c.lat = (c.lat ?? 0) + (c.lane - best) * E.laneW;
  moveLane(city, c, c.e, c.dir, best);
  c.lanes[c.ri] = best;
  c.turns[c.ri + 1] = undefined;
  c.log.push('lane change');
}

/**
 * The city's streets' live counts, as the routes' (flow.js flowCounts' shape, in part): { vehicles (on the move),
 * near, flow, avgSpeed, routes: { 'city-<edge id>': { name, vehicles, speed, queue } }, queues: [{ route, name,
 * length, vehicles }] }.
 */
export function cityTrafficCounts(city) {
  const S = city.S;
  let n = 0, flow = 0, vs = 0;
  const routes = {}, queues = [];
  for (const c of city.cars) {
    if (c.state !== 'drive') continue;
    n++;
    vs += c.v;
    if (c.flow) flow++;
  }
  for (const [key, L] of city.lanes) {
    if (!L.length) continue;
    const ei = Math.floor(key / 8), E = S.edges[ei];
    const id = `city-${E.id}`;
    const R = (routes[id] ??= { name: `${E.kind} ${E.id}`, vehicles: 0, speedSum: 0, queue: 0 });
    R.vehicles += L.length;
    for (const c of L) R.speedSum += c.v;
    const [ql, qn] = queueOf({ vehs: L, limit: E.speed });
    if (ql > 0) queues.push({ route: id, name: R.name, length: ql, vehicles: qn });
    R.queue = Math.max(R.queue, ql);
  }
  for (const R of Object.values(routes)) (R.speed = R.vehicles ? R.speedSum / R.vehicles : null), delete R.speedSum;
  return { vehicles: n, near: n - flow, flow, avgSpeed: n ? vs / n : null, routes, queues };
}

/** At the end of its way: into its bay, or there (a bus at its stop; the emergency services on the scene). */
function arrived(city, c, t) {
  if (c.kind === 'bus' && c.stops) {
    const st = c.stops.find((q) => q.ri === c.loopI && Math.abs(q.s - c.s) < 1.5);
    if (st && c.v < 0.3 && !c.dwellDone.has(st)) {
      c.state = 'stop';
      c.stopAt = st;
      c.wait = keepToTime(busDue(c, st, t), t, BUS_DWELL);
      c.log.push('stop');
    }
    if (c.dwellDone.size > 0 && !st) c.dwellDone.clear();
    return;
  }
  if (c.ri < c.route.length - 1 || !c.dest) return;
  if (c.s < c.dest.s - 1.2 || c.v > 0.6) return;
  if (c.dest.slot) {
    leaveLanes(city, c);
    c.state = 'in';
    c.v = 0;
    c.man = { path: c.dest.slot.path, s: 0 };
    c.log.push('parking');
  } else if (c.patrol) {
    // (a patrol car at its call: there until src/world/life/police.js sends it on)
    c.state = 'scene';
    c.v = 0;
    c.aside = 1; // (at the kerb)
    c.wait = Infinity;
    c.log.push('on scene');
    const cb = c.onArrive;
    c.onArrive = null;
    cb?.(c, t);
  } else if (c.emergency) {
    c.state = 'scene';
    c.v = 0;
    c.aside = 1; // (at the kerb, as a patrol car at its call: the traffic goes by, not stuck behind it)
    c.wait = t + 900;
    c.log.push('on scene');
    c.onArrive?.(c, t);
  } else {
    c.state = 'stop';
    c.v = 0;
    c.wait = Infinity;
    const cb = c.onArrive;
    c.onArrive = null;
    cb?.(c, t);
  }
}

/** Out of its bay: when the lane is clear behind, along its way in backwards, and on to the lane. */
function stepOut(city, c, h, t) {
  const q = c.man?.from ?? c.slot;
  if (!c.man) {
    if (!q) {
      // (no bay: straight onto its lane)
      c.state = 'drive';
      planRoute(city, c);
      moveLane(city, c, c.e, c.dir, c.lanes[0]);
      return;
    }
    // the lane clear for 25 m behind where it joins it
    const L = laneList(city, q.e, q.dir, city.S.edges[q.e].perDir - 1);
    if (L.some((o) => o.s > q.joinS - 25 && o.s < q.joinS + 8)) return;
    c.man = { path: q.out, s: 0, back: q.backOut, from: q };
    q.car = null;
    c.slot = null;
    c.log.push('pulling out');
  }
  const m = c.man;
  m.s += BAY_SPEED * h;
  if (m.s >= m.path.len) {
    c.man = null;
    c.e = q.e;
    c.dir = q.dir;
    c.s = q.joinS;
    c.v = 2;
    c.state = 'drive';
    planRoute(city, c);
    moveLane(city, c, c.e, c.dir, c.lanes[0]);
    c.log.push('driving');
  }
}

/** A point somewhere in the city (for a car going nowhere in particular). */
function randomPoint(city) {
  const B = city.layout.buildings;
  const b = B[Math.floor(city.rand() * B.length)];
  return b ? [b.x + city.S.O[0], b.z + city.S.O[2]] : [city.S.nodes[0].x, city.S.nodes[0].z];
}

/* ------------------------------------------------------------------ buses */

/** A bus round a loop of the roads (out to the farthest junction from its start and back), stops every ~180 m. */
export function addBus(city, n0 = 0) {
  const S = city.S;
  const N = S.nodes;
  let far = 0, fd = 0;
  for (const n of N) {
    const d = hyp(n.x - N[n0].x, n.z - N[n0].z);
    if (d > fd && n.deg >= 2) {
      fd = d;
      far = n.i;
    }
  }
  const e0 = N[n0].edges[0];
  const d0 = dirFrom(S, e0, n0);
  const eb = N[far].edges[0];
  const go = carRoute(S, e0, d0, eb, -dirFrom(S, eb, far));
  const back = go && carRoute(S, eb, dirFrom(S, eb, far), e0, -d0);
  if (!go || !back || go.length + back.length < 4) return null;
  const loop = [...go, ...back];
  const c = addCar(city, null, { kind: 'bus', color: '#d8a21a' });
  c.e = e0;
  c.dir = d0;
  c.s = 2;
  c.state = 'drive';
  c.loop = loop;
  c.route = loop.slice();
  c.loopN = loop.length;
  c.loopI = 0;
  c.dest = null;
  c.lanes = c.route.map(([e]) => S.edges[e].perDir - 1);
  c.turns = [];
  c.stops = [];
  let acc = 0;
  loop.forEach(([e], i) => {
    const L = S.edges[e].laneLen;
    if (L > 25 && acc > 150) {
      c.stops.push({ ri: i, s: L * 0.55 });
      acc = 0;
    }
    acc += L;
  });
  c.dwellDone = new Set();
  c.riders = new Set();
  c.line = (city.lines = (city.lines ?? 0) + 1);
  // (its loop measured: each item's start along it, its stops' places at the kerb)
  c.loopCum = [];
  let cum = 0;
  for (const [e] of loop) {
    c.loopCum.push(cum);
    cum += S.edges[e].laneLen;
  }
  c.loopLen = cum;
  const p = [0, 0, 0, 0];
  c.stops.forEach((st, k) => {
    const [e, d] = loop[st.ri];
    lanePos(S, e, d, S.edges[e].perDir - 1, st.s, p);
    st.k = k;
    st.at = c.loopCum[st.ri] + st.s;
    st.x = p[0];
    st.z = p[1];
    st.bus = c;
    st.foot = footOf(S, p[0] - p[3] * 3, p[1] + p[2] * 3); // (its kerb: on its right)
  });
  moveLane(city, c, e0, d0, c.lanes[0]);
  return c;
}

/** How far a bus is round its loop now (m from its start). */
export function busAt(c) {
  return (c.loopCum?.[c.loopI] ?? 0) + Math.max(0, c.s);
}
/**
 * Seconds until bus c is at its stop st (round its loop at ~6 m/s, 20 s at each stop between); a bus on a timetable not
 * before its next scheduled departure from there less its dwell (t: the city's clock; WP-TR2: an hourly bus waits).
 */
export function busEta(c, st, t = null) {
  const d = (((st.at - busAt(c)) % c.loopLen) + c.loopLen) % c.loopLen;
  const between = c.stops.filter((q) => q !== st && (((q.at - busAt(c)) % c.loopLen) + c.loopLen) % c.loopLen < d).length;
  const run = d / 6 + between * 20;
  const due = t == null ? null : nextBusAt(c, st, t + run);
  return due == null ? run : Math.max(run, due - BUS_DWELL - t);
}
/** Is bus c standing at its stop st now (its doors open)? */
export const busAtStop = (c, st) => c.state === 'stop' && c.stopAt === st;
function extendLoop(c) {
  // (its route the loop over again: the items it has done dropped, the turns' cache with them)
  const done = c.ri;
  c.route = [...c.route.slice(done), ...c.loop];
  c.lanes = [...c.lanes.slice(done), ...(c.loopLanes ?? c.loop.map(() => c.lanes[0]))];
  c.turns = c.turns.slice(done);
  c.ri = 0;
}

/* ------------------------------------------------------------------ the emergency services */

/**
 * Send the fire brigade, the police or an ambulance (service 'fire' | 'police' | 'ambulance') to point p: from its
 * station (a building of that kind; an ambulance: the hospital; its door's road) to the road nearest p. Returns the
 * vehicle.
 */
export function dispatch(city, service, p) {
  const S = city.S;
  const home = service === 'ambulance' ? 'hospital' : service;
  const st = city.layout.buildings.findIndex((b) => b.kind === home);
  const b = city.layout.buildings[st];
  const at = b ? [b.entrances?.[0]?.p?.[0] ?? b.x, b.entrances?.[0]?.p?.[1] ?? b.z] : [S.nodes[0].x - S.O[0], S.nodes[0].z - S.O[2]];
  const f0 = footOf(S, at[0] + S.O[0], at[1] + S.O[2], b?.entrances?.[0]?.road);
  const c = addCar(city, null, { kind: service, color: service === 'fire' ? '#b3141b' : service === 'ambulance' ? '#f2f0e6' : '#f4f4f4', emergency: true });
  c.e = f0.e;
  c.dir = f0.side === 0 ? 1 : -1;
  const E = S.edges[c.e];
  c.s = Math.max(1, Math.min(E.laneLen - 1, c.dir > 0 ? f0.t - E.trimA : E.len - f0.t - E.trimB));
  c.home = { e: c.e, dir: c.dir, s: c.s };
  // (the fire brigade to the hydrant nearest the fire, within its hose's reach: it stops in the lane beside it and
  // couples to it, FEAT-412 (src/world/gen/city/streetKit.js); else, and the others, to the road nearest p)
  const hy = service === 'fire' ? nearestHydrant(S, p) : null;
  if (hy) {
    const q = hydrantStop(S, hy.H);
    c.dest = { e: q.e, dir: q.dir, s: q.s, slot: null };
    c.hydrant = hy.H.id;
    c.hose = +hy.d.toFixed(1);
  } else {
    const f1 = footOf(S, p[0], p[2]);
    const E1 = S.edges[f1.e];
    const d1 = f1.side === 0 ? 1 : -1;
    const s1 = Math.max(4, Math.min(E1.laneLen - 4, d1 > 0 ? f1.t - E1.trimA : E1.len - f1.t - E1.trimB));
    c.dest = { e: f1.e, dir: d1, s: s1, slot: null };
  }
  c.state = 'drive';
  planRoute(city, c);
  moveLane(city, c, c.e, c.dir, c.lanes[0]);
  c.log.push(`dispatched to ${p.map((v) => v.toFixed(0)).join(', ')}`);
  city.events?.push({ type: 'dispatch', service, pos: p.slice(), car: c.id, ...(c.hydrant != null ? { hydrant: c.hydrant, hose: c.hose } : {}) });
  return c;
}
function goBack(city, c) {
  c.state = 'drive';
  c.aside = 0;
  c.dest = { ...c.home, slot: null };
  c.onArrive = (car) => removeCar(city, car);
  planRoute(city, c);
  if (!c.inLane) moveLane(city, c, c.e, c.dir, c.lanes[0]);
}
/* ------------------------------------------------------------------ patrols */

/**
 * A car on the road where it is (no bay): on lane point { e, dir, s } (a station's door), its
 * kind's ('police'). Returns the car (state 'drive', going nowhere yet: patrolLoop or driveCar).
 */
export function carOnRoad(city, at, o = {}) {
  const c = addCar(city, null, o);
  c.e = at.e;
  c.dir = at.dir;
  c.s = at.s;
  c.state = 'drive';
  c.route = [[c.e, c.dir]];
  c.lanes = [0];
  c.turns = [];
  c.ri = 0;
  moveLane(city, c, c.e, c.dir, 0);
  carPose(city, c);
  return c;
}

/**
 * Car c round a loop from the lane it is on through junctions `via` (node indices) and back to
 * that lane, over and over (as a bus goes round its loop). Returns false if there is no way round.
 */
export function patrolLoop(city, c, via) {
  const S = city.S;
  let at = [c.e, c.dir];
  const loop = [];
  for (const n of [...via, null]) {
    let seg = null;
    if (n == null) seg = carRoute(S, at[0], at[1], c.e, c.dir);
    else {
      // (to the junction: out of it along any of its roads but the one we came in by)
      for (const e2 of S.nodes[n].edges) {
        const q = carRoute(S, at[0], at[1], e2, dirFrom(S, e2, n));
        if (q && q.length > 1 && (!seg || q.length < seg.length)) seg = q;
      }
    }
    if (!seg) return false;
    loop.push(...(loop.length ? seg.slice(1) : seg));
    at = seg.at(-1);
  }
  // (the last item is the lane it started on: the loop's first again)
  if (loop.length > 1) loop.pop();
  if (loop.length < 3) return false;
  c.loop = loop;
  c.loopN = loop.length;
  c.loopI = 0;
  c.loopLanes = loop.map(([e], i) => {
    const P = S.edges[e].perDir;
    if (P <= 1) return 0;
    const nx = loop[(i + 1) % loop.length];
    const ts = turnSide(S, e, loop[i][1], nx[0], nx[1]);
    return ts > 0 ? P - 1 : 0;
  });
  c.dest = null;
  c.onArrive = null;
  c.route = loop.slice();
  c.lanes = c.loopLanes.slice();
  c.turns = [];
  c.ri = 0;
  if (c.state !== 'drive') c.state = 'drive';
  if (c.lane !== c.lanes[0] || !c.inLane) moveLane(city, c, c.e, c.dir, c.lanes[0]);
  extendLoop(c);
  return true;
}

/** Send a car that is on the road (on a loop, at a scene) to a lane point; its loop dropped. */
export function sendCar(city, c, to, o = {}) {
  c.loop = null;
  c.loopLanes = null;
  c.dest = { e: to.e, dir: to.dir, s: to.s, slot: null };
  c.onArrive = o.onArrive ?? null;
  c.state = 'drive';
  c.wait = 0;
  planRoute(city, c);
  if (!c.inLane) moveLane(city, c, c.e, c.dir, c.lanes[0]);
  c.aside = 0;
  c.log.push(`sent to lane ${to.e}`);
}

/** The lane point nearest (x, z) (world): on the near side of the nearest road, s kept off its ends. */
export function lanePointNear(S, x, z, edgeId = null) {
  const f = footOf(S, x, z, edgeId);
  const E = S.edges[f.e];
  const dir = f.side === 0 ? 1 : -1;
  const s = Math.max(4, Math.min(E.laneLen - 4, dir > 0 ? f.t - E.trimA : E.len - f.t - E.trimB));
  return { e: f.e, dir, s, x: f.x, z: f.z };
}

/** A car pulls over (to the kerb, stopped) while one with its siren on comes up behind it on its road. */
function yieldTo(city, c, h, t) {
  if (c.siren || c.emergency || c.flee) {
    c.aside = 0;
    return;
  }
  if (city.sirenN > 0 && c.s >= 0) {
    const E = city.S.edges[c.e];
    for (let l = 0; l < E.perDir && !(c.yieldUntil > t); l++) {
      const L = city.lanes.get(laneKey(c.e, c.dir, l));
      if (!L) continue;
      for (const q of L) if (q.siren && q.s < c.s && c.s - q.s < 45) c.yieldUntil = t + 2.5;
    }
  }
  const want = c.yieldUntil > t ? 1 : 0, a = c.aside ?? 0;
  if (a !== want) c.aside = a + Math.sign(want - a) * Math.min(Math.abs(want - a), h * 0.9);
}

export function removeCar(city, c) {
  leaveLanes(city, c);
  if (c.slot) c.slot.car = null;
  if (c.dest?.slot) c.dest.slot.car = null;
  if (c.phys) dropPhysics(city, c);
  city.cars.splice(city.cars.indexOf(c), 1);
}

/* ------------------------------------------------------------------ near the player: the world's car */

/**
 * The cars within `r` m of the focus driven by the world's car dynamics (sim/cars.js), at most
 * `max` of them (the nearest; only while the clock runs at real time); the others by the lane
 * model. The switch keeps its place, heading and speed.
 */
export function syncPhysics(city, sim, focus, { r = 90, max = 8, real = true } = {}) {
  const w = sim?.world;
  if (!w) return;
  const want = new Set();
  if (real && focus) {
    const near = [], kept = [];
    for (const c of city.cars) {
      const d = hyp(c.x - focus[0], c.z - focus[2]);
      // (one a resident has got into or out of: the world's while it stands or pulls in and out of its bay near, FEAT-328)
      if (c.phys && c.handed && !c.held && (c.state !== 'drive' || c.man)) {
        if (d < r + 10) kept.push([d, c]);
        continue;
      }
      if (c.state !== 'drive' || c.man) continue;
      // (a stolen car first: its thief is seen at its wheel only under the world's dynamics)
      if (d < (c.phys ? r + 10 : r)) near.push([c.thief ? d - 1000 : d, c]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < Math.min(max, near.length); k++) want.add(near[k][1]);
    kept.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < Math.min(GET_IN.keepParked, kept.length); k++) want.add(kept[k][1]);
  }
  // (one he is getting into or out of: the world's till he is done, whatever the clock or the camera do)
  for (const c of city.cars) if (c.phys && c.held) want.add(c);
  for (const c of city.cars) {
    if (c.phys && !want.has(c)) dropPhysics(city, c);
    else if (!c.phys && want.has(c)) makePhysics(city, sim, c);
  }
  for (const c of city.cars) if (c.phys) (c.state === 'drive' && !c.man ? followPhysics(city, c) : poseFromLane(city, c));
}

/** The world's car for the city's car c where it is (its size its kind's: a van the van's body and its sliding doors). */
function worldCarFor(city, sim, c) {
  const w = sim.world;
  initCarsOnce(w);
  const K = CAR_KINDS[c.kind] ?? CAR_KINDS.car;
  const P = newCar({ powertrain: 'electric', bodyColor: c.color, length: K.len, width: K.w, height: K.h }, { x: c.x, y: city.S.y, z: c.z, yaw: c.yaw, id: `city-${c.id}`, suv: false });
  P.world = w;
  P.city = c;
  return P;
}
/** Somebody at the wheel of a world car whose resident is out of sight (far, or no record of the world). */
const standIn = (c, y) => ({ mass: 75, p: [c.x, y, c.z], health: 100, cityDriver: true, side: 'neutral' });

function makePhysics(city, sim, c) {
  const w = sim.world;
  const y = city.S.y;
  const P = worldCarFor(city, sim, c);
  P.vx = c.v * Math.cos(c.yaw);
  P.vz = -c.v * Math.sin(c.yaw);
  P.u = c.v;
  P.running = true;
  P.mode = 'D';
  const driver = c.thief?.rec ?? c.owner?.rec ?? standIn(c, y);
  boardCar(P, driver, 0);
  c.driver = driver;
  if (c.thief?.rec === driver) driver.inCar = P;
  driveTo(P, [c.x, y, c.z], { speed: c.v, radius: 0.5, through: true });
  w.cars.push(P);
  c.phys = P;
  c.physPathAt = -1e9;
  c.log.push('dynamics on');
}

/**
 * The city's car c handed over to the world where it stands (FEAT-328, WP-PORTGETIN): its world car (parked: no
 * driver, the engine off), held the world's while `why` holds ('in': a resident getting in step by step, 'out':
 * getting out); after that the world's while near (syncPhysics keeps it), back to the traffic when far. Its world car.
 */
export function handOver(city, sim, c, why = 'in') {
  if (!sim?.world) return null;
  if (!c.phys) {
    const P = worldCarFor(city, sim, c);
    P.running = false;
    P.mode = 'P';
    driveTo(P, [c.x, city.S.y, c.z], { speed: 0, radius: 0.5, through: true });
    sim.world.cars.push(P);
    c.phys = P;
    c.driver = null;
    c.physPathAt = -1e9;
    c.physPathS = null;
    c.log.push('handed over');
  }
  c.held = why;
  c.handed = true;
  return c.phys;
}
/** No longer held (he is in, or out): the world's while near, as syncPhysics keeps it. */
export function letGo(c) {
  c.held = null;
}
/** The world car of c on its way (driveCar has sent it): its engine on, m at its wheel (seated by his getting in) or a stand-in. */
export function setOff(city, c, m = null) {
  const P = c.phys;
  if (!P) return;
  c.held = null;
  P.running = true;
  P.mode = 'D';
  if (m && P.seats.some((s) => s.who === m)) {
    c.driver = m;
    m.inCar = P;
  } else if (!c.driver) {
    const d = standIn(c, city.S.y);
    boardCar(P, d, 0);
    c.driver = d;
  }
  c.physPathS = null;
}
/** The world car of c put where the lane model has it: pulling out of or into its bay (its path), or standing in it. */
function poseFromLane(city, c) {
  const P = c.phys;
  if (P.drive) P.drive.speed = 0;
  const dx = c.x - P.x, dz = c.z - P.z;
  const dt = city.t - (c.poseT ?? city.t);
  c.poseT = city.t;
  const moved = c.man ? BAY_SPEED * Math.max(dt, 0) : 0;
  const gap = Math.hypot(dx, dz);
  if (!c.man && gap < 0.05) return; // (standing in its bay: left be, as he gets in or out)
  // (eased onto the lane model's way, not snapped: where it stopped is up to a metre off the bay's path, GET_IN.catchUp)
  const k = gap > 1e-6 ? Math.min(1, (moved + (GET_IN.catchUp ?? 1.5) * Math.max(dt, 0)) / gap) : 1;
  let dy = c.yaw - P.yaw;
  dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
  P.x += dx * k;
  P.z += dz * k;
  P.yaw += dy * k;
  // (put there, not moved on by its own dynamics after: no speed of its own)
  P.vx = P.vz = P.wz = P.u = 0;
}

function dropPhysics(city, c) {
  const P = c.phys;
  const w = P.world;
  if (w?.cars) {
    const k = w.cars.indexOf(P);
    if (k >= 0) w.cars.splice(k, 1);
  }
  if (c.driver) leaveCar(P, c.driver);
  if (c.driver?.inCar === P) c.driver.inCar = null;
  if (c.state === 'drive') c.v = Math.max(0, P.u);
  c.phys = null;
  c.held = null;
  c.handed = false;
  c.driver = null;
  c.log.push('dynamics off');
}

function initCarsOnce(w) {
  w.cars ??= [];
}

/** Its lane position from where the dynamics have put it; its route ahead and the speed it should go to the driver. */
function followPhysics(city, c) {
  const S = city.S, P = c.phys;
  c.poseT = city.t; // (poseFromLane's clock: from here, onto its way into a bay)
  c.x = P.x;
  c.z = P.z;
  c.yaw = P.yaw;
  c.v = Math.max(0, P.u);
  // where it is along its lane (or the turn into it)
  const st = lanePos(S, c.e, c.dir, c.lane, 0);
  const sl = (P.x - st[0]) * st[2] + (P.z - st[1]) * st[3];
  let s;
  if (c.s < 0 && c.ri > 0 && sl < 0) {
    const T = turnInto(city, c, c.ri);
    let bi = 0, bd = Infinity;
    for (let i = 0; i < T.x.length; i++) {
      const d = hyp(T.x[i] - P.x, T.z[i] - P.z);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    s = T.cum[bi] - T.len;
  } else s = sl;
  advance(city, c, s - c.s);
  // the speed it should go (the lane model's), and its points ahead
  const a = wantAcc(city, c, city.t);
  const D = P.drive;
  D.speed = Math.max(0, Math.min(S.edges[c.e].speed * (c.emergency || c.flee ? 1.3 : 1.1), c.v + a * 0.8));
  if (a < -3 && c.v < 2) D.speed = 0;
  // (stopped where it is: a patrol car at its scene, a stolen car boxed in or spun out: src/ai/commanders/pursuit.js)
  if (c.state === 'scene' || c.state === 'stop') D.speed = 0;
  if (Math.abs(c.s - (c.physPathS ?? -1e9)) > 12 || c.ri !== c.physPathRi || D.done) {
    const pts = aheadPoints(city, c, 70);
    D.path = pts;
    D.i = 0;
    D.target = pts.at(-1).slice();
    D.done = false;
    D.gates = [];
    D.gi = 0;
    c.physPathS = c.s;
    c.physPathRi = c.ri;
  }
  arrived(city, c, city.t);
}

/** Points along its way from where it is, `dist` m on: [[x, y, z]…]. */
function aheadPoints(city, c, dist) {
  const S = city.S, y = S.y;
  const out = [];
  let ri = c.ri, s = c.s, left = dist;
  const p = [0, 0, 0, 0];
  while (left > 0 && ri < c.route.length) {
    const [e, d] = c.route[ri];
    if (s < 0 && ri > 0) {
      const T = turnInto(city, c, ri);
      for (let q = T.len + s; q < T.len && left > 0; q += 3, left -= 3) {
        alongPath(T, q, p);
        out.push([p[0], y, p[1]]);
      }
      s = 0;
    }
    const L = S.edges[e].laneLen;
    const end = ri === c.route.length - 1 && c.dest ? Math.min(L, c.dest.s) : L;
    for (; s <= end && left > 0; s += 5, left -= 5) {
      lanePos(S, e, d, c.lanes[ri], s, p);
      out.push([p[0], y, p[1]]);
    }
    if (ri + 1 >= c.route.length) break;
    ri++;
    s = -turnInto(city, c, ri).len;
  }
  if (out.length < 2) {
    lanePos(S, c.e, c.dir, c.lane, c.s + 3, p);
    out.push([p[0], y, p[1]]);
  }
  return out;
}
