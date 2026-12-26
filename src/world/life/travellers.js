import AIRPORTS from '../../files/rules/airports.json' with { type: 'json' };
import { CIVIL_KIT } from './life.js';

/**
 * An airport's travellers (FEAT-272, WP-REGION; the user, 2026-12-24: "there needs to be city life going in and out,
 * flights coming in and out"): the people of the scene's flights at a converted airport (its terminal and parking tower
 * library objects, src/world/gen/airport/airportConvert.js), on the service's clock (world/transport/routes/service.js),
 * so they keep to its flights, buses and trains:
 *
 *  - leaving: for each flight that leaves the airport, some of its passengers (`perFlight`) come before it (`early`):
 *    by car (up the landside road, into the parking tower and up its ramps to a bay on a deck, then on foot by the lift
 *    and out of its door on foot), by bus or by train (off the next one of the service in at the terminal's stop); in at
 *    a door of the terminal, to a check-in desk, through a security lane, maybe into a shop of the mall, to the flight's
 *    gate (the gate its aircraft stands at); there they are the service's passengers (in its queue for the line: on when
 *    the aircraft stands there and has room) and walk out to it when they are on;
 *  - arriving: for each flight in, some of those off it (`arriving`, at most as many as got off: the service's log)
 *    walk from its gate through the terminal and out of a door to the bus or rail stop (gone with the next that leaves)
 *    or to a car parked in the tower (one left there by a traveller, else one of its bays), which drives down and out
 *    along the road.
 *
 * Each one's place is a function of the clock (a list of moves: walking from a point to the next at his speed, standing
 * at one, out of sight in a car, a lift, a bus): no pathfinding, no physics, as the city's residents far off. The nearest
 * (`maxNear` within `nearR` of the player or the camera) are people of the world (world.enemies records, civilians,
 * drawn by render/enemies.js); the cars are drawn by render/transit.js (`world.travellers.cars`, `parked`).
 *
 *   attachTravellers(sim, def)      the place's airport (its zone's `travellers`, written by tools/authoring/makeRegion.mjs:
 *                                   its stop, its doors, desks, lanes, shops and gates, its stops' places, its tower's
 *                                   way in, ramps and bays, the landside road; in the place's frame)
 *   stepTravellers(sim, dt)         each step (sim/simulation.js), on the world's service
 *   makeTravellers(def, rules?, seed?) / travellersStep(T, svc)   the same without a simulation (the tests)
 *   travellersCarried(T, old, svc)   the service carried over from another place's (world/transport/routes/carryService.js,
 *                         FEAT-272 WP-REGION2): their flights' trips the new one's, its log read from its start, those
 *                         waiting at a gate in its queue again
 *   travellerAt(T, a, t)            { p, yaw, anim, hidden } of a traveller at clock t
 *   carPoses(T, t)                  [{ x, y, z, heading }] the cars moving and parked
 *
 * Its numbers: src/files/rules/airports.json `travellers`. Pure: no three.js, no DOM.
 */
export const TRAVELLERS = AIRPORTS.travellers;

function rngOf(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const dist = (a, b) => Math.hypot(b[0] - a[0], (b[1] ?? 0) - (a[1] ?? 0), b[2] - a[2]);
const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const pick = (R, list) => list[Math.floor(R() * list.length) % list.length];
const nearest = (list, p) => list.reduce((b, q) => (!b || dist(q, p) < dist(b, p) ? q : b), null);

export function makeTravellers(def, rules = TRAVELLERS, seed = 1) {
  return { def, R: rules, rng: rngOf(seed), people: [], cars: [], parked: [], bays: new Set(), spawned: new Set(), cursor: 0, seq: 0, t: null, focus: null, stats: { left: 0, arrived: 0, boarded: 0, atGate: 0, byCar: 0, byBus: 0, byTrain: 0, carsIn: 0, carsOut: 0 } };
}

export function attachTravellers(sim, def) {
  if (!def?.airport) return null;
  return (sim.world.travellers = makeTravellers(def, TRAVELLERS, (def.seed ?? 1) + 7));
}

/* ------------------------------------------------------------------ the moves */

/** A traveller's moves from t on: walk along points (at his speed), then stand. */
function walk(a, t, pts) {
  let t0 = t;
  let from = a.end ?? pts[0];
  for (const q of pts) {
    const d = dist(from, q);
    if (d < 1e-3) continue;
    const t1 = t0 + d / a.speed;
    a.moves.push({ kind: 'walk', from, to: q, t0, t1 });
    from = q;
    t0 = t1;
  }
  a.end = from;
  return t0;
}
/** Stand at his last point s seconds (hidden: out of sight, in a car, a lift, a bus). */
function stay(a, t, s, hidden = false, anim = 'idle') {
  a.moves.push({ kind: 'stay', at: a.end, t0: t, t1: t + s, hidden, anim });
  return t + s;
}
/** Somewhere near a point (spread m either side across, not along the way). */
const about = (T, p) => [p[0] + (T.rng() - 0.5) * 2 * T.R.spread, p[1], p[2] + (T.rng() - 0.5) * 2 * T.R.spread];

export function travellerAt(T, a, t) {
  const M = a.moves;
  let m = M[M.length - 1];
  for (const q of M) if (t < q.t1) {
    m = q;
    break;
  }
  if (!m) return { p: a.end ?? [0, 0, 0], yaw: 0, anim: 'idle', hidden: true };
  if (t < M[0].t0) return { p: M[0].from ?? M[0].at, yaw: 0, anim: 'idle', hidden: true };
  if (m.kind === 'walk') {
    const f = Math.max(0, Math.min(1, (t - m.t0) / Math.max(1e-6, m.t1 - m.t0)));
    const yaw = Math.atan2(m.to[0] - m.from[0], m.to[2] - m.from[2]);
    return { p: lerp(m.from, m.to, f), yaw, anim: t < m.t1 ? 'walk' : 'idle', hidden: false };
  }
  return { p: m.at, yaw: a.yaw ?? 0, anim: m.anim ?? 'idle', hidden: !!m.hidden };
}

/* ------------------------------------------------------------------ cars */

/** A car's way: { pts, t0, cum, len, speed } and where it ends (parked at a bay, or gone off the road). */
function carWay(pts, t0, speed) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  return { pts, t0, cum, len: cum[cum.length - 1], speed, t1: t0 + cum[cum.length - 1] / speed };
}
function carAt(W, t) {
  const s = Math.max(0, Math.min(W.len, (t - W.t0) * W.speed));
  let i = 1;
  while (i < W.cum.length - 1 && W.cum[i] < s) i++;
  const a = W.pts[i - 1], b = W.pts[i];
  const L = W.cum[i] - W.cum[i - 1];
  const f = L > 0 ? (s - W.cum[i - 1]) / L : 1;
  const p = lerp(a, b, f);
  return { x: p[0], y: p[1], z: p[2], heading: Math.atan2(b[2] - a[2], b[0] - a[0]) };
}
/** A free bay of the tower: { k (its index), deck, at }. */
function freeBay(T) {
  const B = T.def.tower?.bays ?? [];
  const free = [];
  for (let k = 0; k < B.length; k++) if (!T.bays.has(k)) free.push(k);
  if (!free.length) return null;
  // (the lower decks first: the nearest free bay to the way in, by deck)
  const k = free[Math.floor(T.rng() * Math.min(free.length, 12))];
  return { k, deck: B[k].deck, at: B[k].at };
}
/** The way from the road's far end up to a bay (in), or from a bay down and away (out). */
function wayIn(T, bay) {
  const D = T.def;
  return [...D.road.in, ...(D.tower.up[bay.deck] ?? []), bay.at];
}
function wayOut(T, bay) {
  const D = T.def;
  return [bay.at, ...(D.tower.up[bay.deck] ?? []).slice().reverse(), ...D.road.out];
}

export function carPoses(T, t = T.t ?? 0) {
  const out = [];
  for (const c of T.cars) if (t >= c.way.t0 && t <= c.way.t1) out.push({ ...carAt(c.way, t), id: c.id });
  for (const q of T.parked) out.push({ x: q.at[0], y: q.at[1], z: q.at[2], heading: q.heading, id: q.id, parked: true });
  return out;
}

/* ------------------------------------------------------------------ leaving */

/** The service's line of a trip and where the airport is in it (its place in the stations; -1: not there, or its last). */
function tripHere(trip, station) {
  const k = trip.ord.findIndex((i, j) => trip.L.st[i].id === station && j < trip.ord.length - 1);
  return k;
}
const modeOf = (T) => {
  const S = T.R.share;
  const r = T.rng() * (S.car + S.bus + S.train);
  return r < S.car ? 'car' : r < S.car + S.bus ? 'bus' : 'train';
};
/** Does a line of the service stop at a station? (a stop no bus calls at: its travellers come at their time) */
const served = (svc, station) => !!station && svc.lines.some((L) => L.st.some((s) => s.id === station));

function spawnLeaving(T, svc, trip, k) {
  const D = T.def, R = T.R;
  const dep = trip.times[k].dep;
  const n = Math.min(R.perFlight, trip.L.line.vehicle?.capacity ?? R.perFlight);
  const to = trip.ord[trip.ord.length - 1];
  const from = trip.ord[k];
  for (let j = 0; j < n; j++) {
    const lead = (R.early[1] + T.rng() * (R.early[0] - R.early[1])) * 60;
    const a = { id: `tr${++T.seq}`, dir: 'out', mode: modeOf(T), line: trip.L.line.id, trip, from, to, dep, speed: R.walk[0] + T.rng() * (R.walk[1] - R.walk[0]), moves: [], end: null, stage: 'come', ts: Math.max(svc.t, dep - lead), name: `traveller ${T.seq}`, cloth: [0.2 + T.rng() * 0.6, 0.2 + T.rng() * 0.6, 0.2 + T.rng() * 0.6] };
    T.stats.left++;
    T.stats[a.mode === 'car' ? 'byCar' : a.mode === 'bus' ? 'byBus' : 'byTrain']++;
    if (a.mode === 'car' && D.tower?.bays?.length) {
      const bay = freeBay(T);
      if (bay) {
        T.bays.add(bay.k);
        const way = carWay(wayIn(T, bay), a.ts, R.car.speed);
        const car = { id: `car${T.seq}`, way, bay, owner: a.id };
        T.cars.push(car);
        T.stats.carsIn++;
        a.car = car;
        // (off at the bay when it is in: by the deck's lift down, out of the tower's door on foot)
        a.end = bay.at;
        let t = stay(a, a.ts, way.t1 - a.ts, true);
        t = walk(a, t, [D.tower.lifts[bay.deck] ?? D.tower.lifts[0]]);
        t = stay(a, t, R.car.lift, true);
        a.end = D.tower.lifts[0];
        t = walk(a, t, [D.tower.foot]);
        intoTerminal(T, a, t);
        T.people.push(a);
        continue;
      }
      a.mode = 'bus';
    }
    // by bus or train: off the next one in at the terminal's stop (it waits, out of sight, till one comes)
    const stop = a.mode === 'train' ? D.rail : D.bus;
    a.stop = stop;
    if (!served(svc, stop?.station)) {
      a.end = about(T, stop?.at ?? D.doors[0]);
      intoTerminal(T, a, stay(a, a.ts, 0.01, true));
    } else {
      a.end = about(T, stop.at);
      stay(a, a.ts, 1e9, true);
      a.stage = 'onWay';
    }
    T.people.push(a);
  }
}

/** From where he is at t: in at the nearest door, to a desk, a lane, maybe a shop, and on to the gates' side. */
function intoTerminal(T, a, t) {
  const D = T.def, R = T.R;
  const door = nearest(D.doors, a.end);
  t = walk(a, t, [door]);
  const desk = about(T, pick(T.rng, D.checkin));
  t = walk(a, t, [desk]);
  t = stay(a, t, R.checkin[0] + T.rng() * (R.checkin[1] - R.checkin[0]));
  t = walk(a, t, [about(T, pick(T.rng, D.security))]);
  t = stay(a, t, R.security[0] + T.rng() * (R.security[1] - R.security[0]));
  if (D.shops?.length && T.rng() < R.shop.chance) {
    t = walk(a, t, [about(T, pick(T.rng, D.shops))]);
    t = stay(a, t, R.shop.dwell[0] + T.rng() * (R.shop.dwell[1] - R.shop.dwell[0]));
  }
  a.stage = 'toGate';
  a.gateT = t;
  return t;
}

/** The gate his flight's aircraft stands at (its vehicle parked here), else the one he goes to wait at. */
function gateOf(T, a) {
  const v = a.trip?.vehicle;
  if (v && v.gateAt === T.def.airport && T.def.gates[v.gate]) return v.gate;
  if (a.gate && T.def.gates[a.gate]) return a.gate;
  const ids = Object.keys(T.def.gates);
  return ids[Math.abs(hashOf(a.line)) % ids.length];
}
const hashOf = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

/* ------------------------------------------------------------------ arriving */

function spawnArriving(T, svc, e) {
  const D = T.def, R = T.R;
  const v = svc.vehicles.find((u) => u.id === e.vehicle);
  const gid = v?.gate && D.gates[v.gate] ? v.gate : Object.keys(D.gates)[0];
  const g = D.gates[gid];
  const n = Math.min(R.arriving, e.off ?? R.arriving);
  for (let j = 0; j < n; j++) {
    const a = { id: `tr${++T.seq}`, dir: 'in', mode: modeOf(T), line: e.line, gate: gid, speed: R.walk[0] + T.rng() * (R.walk[1] - R.walk[0]), moves: [], end: null, stage: 'off', name: `traveller ${T.seq}`, cloth: [0.2 + T.rng() * 0.6, 0.2 + T.rng() * 0.6, 0.2 + T.rng() * 0.6] };
    T.stats.arrived++;
    // (off the aircraft one after another: from its door out on the apron to the gate, through the terminal, out a door)
    a.end = [g[0] + D.out[0] * R.toPlane, g[1], g[2] + D.out[1] * R.toPlane];
    let t = stay(a, svc.t, j * 4, true);
    t = walk(a, t, [about(T, g)]);
    // (out by the door nearest where he goes: the tower's, or the stop's)
    const goal = a.mode === 'car' ? D.tower?.foot : (a.mode === 'train' ? D.rail : D.bus)?.at;
    t = walk(a, t, [nearest(D.doors, goal ?? g)]);
    if (a.mode === 'car' && D.tower?.bays?.length) {
      // (to the tower on foot, up by the lift, to a car left there (else one of its bays), and away in it)
      let q = T.parked.length ? T.parked.splice(Math.floor(T.rng() * T.parked.length), 1)[0] : null;
      let bay = q?.bay ?? freeBay(T);
      if (bay) {
        T.bays.add(bay.k);
        t = walk(a, t, [D.tower.foot, D.tower.lifts[0]]);
        t = stay(a, t, R.car.lift, true);
        a.end = D.tower.lifts[bay.deck] ?? D.tower.lifts[0];
        t = walk(a, t, [bay.at]);
        const way = carWay(wayOut(T, bay), t, R.car.speed);
        T.cars.push({ id: q?.id ?? `car${T.seq}`, way, bay, out: true });
        T.stats.carsOut++;
        stay(a, t, way.t1 - t, true);
        a.goneAt = t;
        T.people.push(a);
        continue;
      }
      a.mode = 'bus';
    }
    const stop = a.mode === 'train' ? D.rail : D.bus;
    t = walk(a, t, [about(T, stop?.at ?? D.doors[0])]);
    a.stop = stop;
    a.stage = 'leaving';
    a.atStop = t;
    stay(a, t, R.stopWait);
    a.goneAt = t + R.stopWait;
    T.people.push(a);
  }
}

/* ------------------------------------------------------------------ the step */

export function travellersStep(T, svc) {
  if (!svc) return;
  const D = T.def, R = T.R;
  const t = svc.t;
  T.t = t;
  const me = D.airport;
  // the flights leaving: their travellers made when the earliest of them would set off
  for (const trip of svc.trips) {
    if (trip.done || T.spawned.has(trip.id) || trip.L.line.mode !== 'air') continue;
    const k = tripHere(trip, me);
    if (k < 0) continue;
    if (trip.times[k].dep - R.early[0] * 60 > t) continue;
    T.spawned.add(trip.id);
    if (trip.times[k].dep < t - 60) continue;
    spawnLeaving(T, svc, trip, k);
  }
  // what the service did since: flights in (their travellers off), buses and trains in and out at the terminal's stops
  const L = svc.log;
  if (T.cursor > L.length) T.cursor = 0;
  for (; T.cursor < L.length; T.cursor++) {
    const e = L[T.cursor];
    if (e.what === 'arrive' && e.station === me && svc.lines.find((q) => q.line.id === e.line)?.line.mode === 'air') spawnArriving(T, svc, e);
    else if (e.what === 'arrive') for (const a of T.people) {
      // (those on the way by this bus or train: off it now, into the terminal)
      if (a.stage !== 'onWay' || a.stop?.station !== e.station || a.ts > t) continue;
      a.moves.length = 0;
      a.end = about(T, a.stop.at);
      intoTerminal(T, a, stay(a, e.t, 2 + T.rng() * 20, false));
    } else if (e.what === 'depart') for (const a of T.people) {
      // (those waiting at the stop for it: gone with it)
      if (a.stage === 'leaving' && a.stop?.station === e.station && a.atStop <= e.t) a.goneAt = Math.min(a.goneAt, e.t);
    }
  }
  // to the gate, waiting there (the service's passenger), on board
  for (const a of T.people) {
    if (a.stage === 'toGate' && t >= a.gateT) {
      a.gate = gateOf(T, a);
      const g = D.gates[a.gate];
      a.moves = a.moves.filter((m) => m.t1 <= t);
      const tg = walk(a, t, [about(T, g)]);
      stay(a, tg, 1e9);
      a.stage = 'gate';
      a.atGateT = tg;
    } else if (a.stage === 'gate' && t >= a.atGateT) {
      // (his flight's aircraft at another gate now: he walks over to it)
      const gid = gateOf(T, a);
      if (gid !== a.gate) {
        a.gate = gid;
        a.moves = a.moves.filter((m) => m.t1 <= t);
        a.end = travellerAt(T, a, t).p;
        a.atGateT = walk(a, t, [about(T, D.gates[gid])]);
        stay(a, a.atGateT, 1e9);
        continue;
      }
      if (!a.pax) {
        // (in the service's queue for his line: on when the aircraft stands here with room)
        a.pax = { line: a.line, from: a.from, to: a.to, since: t, traveller: a.id };
        let q = svc.waiting.get(me);
        if (!q) svc.waiting.set(me, (q = []));
        q.push(a.pax);
        T.stats.atGate++;
      } else if (!(svc.waiting.get(me) ?? []).includes(a.pax)) {
        // on: out of the gate's door to the aircraft
        T.stats.boarded++;
        a.stage = 'board';
        a.moves = a.moves.filter((m) => m.t1 <= t);
        const g = D.gates[a.gate];
        a.end = travellerAt(T, a, t).p;
        a.goneAt = walk(a, t, [g, [g[0] + D.out[0] * R.toPlane, g[1], g[2] + D.out[1] * R.toPlane]]);
      }
    }
  }
  // the cars in at their bays: parked there (their owner's), till one takes it out
  for (let i = T.cars.length - 1; i >= 0; i--) {
    const c = T.cars[i];
    if (t < c.way.t1) continue;
    T.cars.splice(i, 1);
    if (c.out) T.bays.delete(c.bay.k);
    else {
      const P = c.way.pts;
      const a0 = P[P.length - 2] ?? P[0], a1 = P[P.length - 1];
      T.parked.push({ id: c.id, bay: c.bay, at: c.bay.at, heading: Math.atan2(a1[2] - a0[2], a1[0] - a0[0]) });
    }
  }
  // gone: on board, away in a car, a bus or a train
  T.people = T.people.filter((a) => {
    if (a.goneAt != null && t >= a.goneAt) {
      a.gone = true;
      return false;
    }
    return true;
  });
}

/**
 * A place's travellers when its service is carried over from another place's (world/transport/routes/carryService.js,
 * FEAT-272 WP-REGION2): the trips of their flights the new service's (by id), its log read from its start (a carried
 * service begins with none), and those waiting at a gate in its queue for their line again (they were in the old one's).
 */
export function travellersCarried(T, old, svc) {
  if (!T || !svc) return;
  const trips = new Map(svc.trips.map((q) => [q.id, q]));
  for (const a of T.people) if (a.trip) a.trip = trips.get(a.trip.id) ?? a.trip;
  T.cursor = 0;
  const me = T.def.airport;
  const was = old?.waiting?.get(me) ?? [];
  for (const a of T.people) {
    if (!a.pax || !was.includes(a.pax)) continue;
    let q = svc.waiting.get(me);
    if (!q) svc.waiting.set(me, (q = []));
    if (!q.includes(a.pax)) q.push(a.pax);
  }
}

/* ------------------------------------------------------------------ the world's people */

export function stepTravellers(sim, dt) {
  const T = sim.world.travellers;
  const svc = sim.world.transit?.svc;
  if (!T || !svc) return;
  travellersStep(T, svc);
  recs(T, sim);
}

/** The nearest are people of the world (civilians: world.enemies records), the rest only the clock's. */
function recs(T, sim) {
  const w = sim.world;
  const F = sim.ai?.player?.p ?? T.focus;
  const t = T.t;
  const want = new Set();
  if (F) {
    const near = [];
    for (const a of T.people) {
      const s = travellerAt(T, a, t);
      a.now = s;
      if (s.hidden) continue;
      const d = Math.hypot(s.p[0] - F[0], s.p[2] - F[2]);
      if (d < T.R.nearR) near.push([d, a]);
    }
    near.sort((p, q) => p[0] - q[0]);
    for (const [, a] of near.slice(0, T.R.maxNear)) want.add(a);
  }
  // (gone, far or out of sight: off the world's list)
  for (const e of (T.recs ??= new Map()).values()) e.mark = false;
  for (const a of want) {
    let e = T.recs.get(a.id);
    if (!e) {
      e = { p: a.now.p.slice(), yaw: a.now.yaw, side: 'neutral', civilian: true, actTask: 'city', guardCtl: true, anim: 'idle', moving: false, speed: 0, health: 100, name: a.name, outfit: { id: 'civilian', cloth: a.cloth, mix: 1 }, kitGiven: true, kit: CIVIL_KIT, loadout: 'unarmed', traveller: a.id, mass: 72, kitKg: 0 };
      T.recs.set(a.id, e);
      w.enemies.push(e);
    }
    e.mark = true;
    let y = a.now.p[1];
    if (sim.ai?.floorAt && w.mat) {
      const f = sim.ai.floorAt(a.now.p[0], a.now.p[2], y + 0.6);
      if (f != null && Math.abs(f - y) < 0.8) y = f;
    }
    e.p = [a.now.p[0], y, a.now.p[2]];
    e.yaw = a.now.yaw;
    e.anim = a.now.anim;
    e.moving = e.anim === 'walk';
    e.speed = e.moving ? a.speed : 0;
  }
  for (const [id, e] of T.recs) {
    if (e.mark) continue;
    const k = w.enemies.indexOf(e);
    if (k >= 0) w.enemies.splice(k, 1);
    T.recs.delete(id);
  }
}
