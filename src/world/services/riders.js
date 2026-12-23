import { TRAIN } from '../../vehicles/train/trainData.js';
import { routeAt } from '../routes/railRoute.js';
import { bodiesOf } from '../../vehicles/train/aboard.js';
import { STATIONS } from '../routes/railLine.js';
import { STATION } from '../gen/railPlan.js';
import { footbridgeBoxes } from '../../models/rail.js';
import { depAt, slotAt, trainNo, DAY, routeOf, unitOn } from './timetable.js';
import { fromBody } from '../../sim/walkBodies.js';
import { CIVIL_KIT } from '../life/life.js';

/**
 * The people who take the trains (no three.js): travellers (each departure's few, more in the
 * rush hours) and the cities' commuters (src/world/life/life.js: a resident whose job is in the other
 * city goes by train: railTrip). Each one, by the clock:
 *
 *   toPlatform  in at the station's entrance, through the hall (in the Port city over the
 *               footbridge to platform 2), to a spot on the platform the trains leave from, where
 *               a door of the train will be (the trains stop at their mark: their doors are);
 *   waiting     there, until a unit stands at the platform with its doors open;
 *   boarding    to the nearest door, in, along the car to a free seat (or, the seats all taken,
 *               a place to stand in a vestibule or the aisle);
 *   aboard      in the car (its frame): sitting or standing, moving with it;
 *   alighting   at the other end, once the doors open: out of the nearest door, along the platform
 *               (over the footbridge) and out of the station's entrance: done (a commuter's city
 *               has him again: onArrive).
 *
 * Their places are a function of the clock and the train (no physics); those near you are
 * people of the world (world.enemies records, civilians: drawn and seen like the city's).
 */

export const RIDERS = { speed: 1.35, nearR: 70, maxNear: 40, early: [120, 420] };
const HW = TRAIN.width / 2;
const lerp = (a, b, f) => a + (b - a) * f;

/* ------------------------------------------------------------------ the stations' ways */

/** The departure platform of a terminus: its station record in line.js (Port city: platform 2; Eastgate: 1). */
const DEP_TRACK = { city: 'A@city', city2: 'B@city2' };

/**
 * The way (world points) from a station's entrance to a spot on one of its platforms (x: the
 * spot's, along it; back: its distance back from the edge): through the hall onto platform 1 (by
 * the building); to platform 2 on from there up the footbridge, over the tracks and down.
 */
export function stationWay(city, x, back = 2.5, platform = 1) {
  const C = STATIONS[city];
  const P = C.P, plan = C.plan, S = STATION;
  const lvl = P.origin[1] + 2; // (the city's level: the platforms' top, world)
  const W = (lx, ly, lz) => [P.origin[0] + lx, P.origin[1] + ly, P.origin[2] + lz];
  const mid = plan.mid;
  const pts = [W(mid, 2, S.forecourt[1] + 0.5), W(mid, 2, S.hall[1] - 1), W(mid, 2, S.hall[0] + 0.6), W(mid, 2, (S.platS[0] + S.platS[1]) / 2 + 0.5)];
  const lx = x - P.origin[0];
  if (platform === 2) {
    // over the footbridge: platform 1's stair (z mid of it), up, across the deck, down platform 2's
    const F = footbridgeBoxes(plan);
    const d = plan.stairDir;
    const zs1 = (F.stairs[1][0] + F.stairs[1][1]) / 2, zs2 = (F.stairs[0][0] + F.stairs[0][1]) / 2;
    const deckY = S.footbridge.deck;
    const landA = F.foot - d * F.half * F.tread, landB = F.foot - d * (F.half * F.tread + F.land), landY = 2 + F.half * F.r;
    const xd = plan.footbridge - d * (S.footbridge.width / 2);
    pts.push(W(F.foot + d * 1.2, 2, zs1), W(F.foot, 2, zs1), W(landA, landY, zs1), W(landB, landY, zs1), W(plan.footbridge, deckY, zs1), W(xd, deckY, zs1));
    pts.push(W(xd, deckY, zs2), W(plan.footbridge, deckY, zs2), W(landB, landY, zs2), W(landA, landY, zs2), W(F.foot, 2, zs2), W(F.foot + d * 1.2, 2, zs2));
    pts.push(W(lx, 2, S.platN[1] - back));
  } else pts.push(W(lx, 2, S.platS[0] + back));
  void lvl;
  return pts;
}

/** A polyline's lengths: { pts, cum, len }. */
function polyline(pts) {
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));
  return { pts, cum, len: cum.at(-1) };
}
/** The point at s along a polyline, and the way it heads (yaw, as the people's: atan2(dx, dz)). */
function along(L, s, out) {
  const { pts, cum } = L;
  s = Math.max(0, Math.min(L.len, s));
  let k = 1;
  while (k < pts.length - 1 && cum[k] < s) k++;
  const a = pts[k - 1], b = pts[k];
  const f = cum[k] > cum[k - 1] ? (s - cum[k - 1]) / (cum[k] - cum[k - 1]) : 1;
  out[0] = lerp(a[0], b[0], f);
  out[1] = lerp(a[1], b[1], f);
  out[2] = lerp(a[2], b[2], f);
  out[3] = Math.atan2(b[0] - a[0], b[2] - a[2]);
  return out;
}

/* ------------------------------------------------------------------ the people */

const NAMES = ['Anouk', 'Bram', 'Chloé', 'Daan', 'Elif', 'Finn', 'Greet', 'Hamid', 'Ines', 'Joris', 'Kaat', 'Lotte', 'Mats', 'Nora', 'Otto', 'Pia', 'Ruben', 'Saar', 'Thijs', 'Ula', 'Vic', 'Wout', 'Yara', 'Zeno'];
const SKIN = ['light', 'medium', 'tan', 'dark'];
const HAIR = ['short', 'long', 'ponytail', 'short', 'beard', 'none'];
const CLOTH = [[0.2, 0.24, 0.36], [0.45, 0.12, 0.12], [0.32, 0.32, 0.3], [0.15, 0.3, 0.2], [0.55, 0.45, 0.3], [0.12, 0.12, 0.14], [0.6, 0.6, 0.62], [0.25, 0.35, 0.55]];
const hash = (n) => {
  n = (n ^ 61) ^ (n >>> 16);
  n = (n + (n << 3)) | 0;
  n ^= n >>> 4;
  n = Math.imul(n, 0x27d4eb2d);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
};

/** The service's riders (made once). */
function riders(svc) {
  return (svc.riders ??= { list: [], seq: 0, spawned: new Set() });
}

/**
 * A trip by train (a commuter's: src/world/life/life.js) from city `from` to `to`, starting now at its
 * station's entrance: { who: { name, looks, cloth }, onArrive(t) } -> the rider (rider.done: the
 * time he came out of the other station's entrance).
 */
export function railTrip(svc, from, to, o = {}) {
  const RS = riders(svc);
  const id = ++RS.seq;
  // (for the first train he can get to: its platform)
  const r = makeRider(svc, id, from, to, svc.t, o.who, platformOf(svc, from, slotAt(svc.t + 150) + 1));
  r.resident = o.resident ?? null;
  r.onArrive = o.onArrive ?? null;
  RS.list.push(r);
  return r;
}

/** The platform slot g's train leaves a terminus from (the timetable's: its unit's). */
function platformOf(svc, city, g) {
  const dir = city === 'city' ? 'east' : 'west';
  return svc.routes[routeOf(unitOn(g, dir), g)].platform;
}

function makeRider(svc, id, from, to, t, who = null, platform = 2) {
  const u = hash(id * 7919 + 17);
  // a spot by one of the doors the trains will have there (their stop is exact)
  const doors = platformDoors(svc, from, platform);
  const D = doors[Math.floor(hash(id * 31 + 5) * doors.length)];
  const along = D.x + (hash(id * 13 + 3) - 0.5) * 2.4;
  const way = polyline(stationWay(from, along, 1.8 + hash(id * 17 + 1) * 1.8, platform));
  return {
    id,
    name: who?.name ?? `${NAMES[Math.floor(u * NAMES.length)]}`,
    looks: who?.looks ?? { skin: SKIN[id % 4], hair: HAIR[(id * 7) % 6], female: hash(id * 3) < 0.5 },
    cloth: who?.cloth ?? CLOTH[(id * 5) % CLOTH.length],
    from,
    to,
    platform,
    state: 'toPlatform',
    t0: t,
    way,
    s: 0,
    speed: RIDERS.speed * (0.85 + 0.3 * hash(id * 11)),
    p: [0, 0, 0],
    yaw: 0,
    anim: 'walk',
    unit: null,
    seat: null,
    stand: null,
    log: [],
  };
}

/** Where the departure platform's doors will be (world points by the edge, x along it), from the route out of it. */
function platformDoors(svc, city, platform) {
  const C = (svc._doors ??= {});
  const key = city + platform;
  if (C[key]) return C[key];
  const R = svc.routes[(city === 'city' ? 'east' : 'west') + platform];
  const out = [];
  // (a unit at its departure mark: each car's middle, its doors either way along it)
  for (let k = 0; k < TRAIN.cars; k++) {
    const xc = R.dep - (k + 0.5) * TRAIN.pitch;
    for (const dx of TRAIN.doors) out.push({ x: xAt(R, xc + dx) });
  }
  return (C[key] = out);
}
const xAt = (R, x) => routeAt(R, x).p[0];

/** Travellers for each departure (2–4 by day, 6–10 in the rush hours, 1–2 late), at the entrance a few minutes before it. */
function spawnTravellers(svc, t) {
  const RS = riders(svc);
  for (const city of ['city', 'city2']) {
    for (const g of [slotAt(t) + 1, slotAt(t) + 2]) {
      const key = `${city}:${g}`;
      if (RS.spawned.has(key)) continue;
      const dep = depAt(g);
      if (dep - t > RIDERS.early[1] + 30) continue;
      RS.spawned.add(key);
      const h = (dep % DAY) / 3600;
      const rush = (h >= 7 && h < 9.5) || (h >= 16 && h < 19);
      const base = rush ? 6 : h >= 20 || h < 6.5 ? 1 : 2;
      const n = base + Math.floor(hash(g * 97 + (city === 'city' ? 1 : 2)) * (rush ? 5 : 3));
      for (let k = 0; k < n; k++) {
        const id = ++RS.seq;
        const lead = RIDERS.early[0] + hash(id * 5 + 9) * (RIDERS.early[1] - RIDERS.early[0]);
        const r = makeRider(svc, id, city, city === 'city' ? 'city2' : 'city', Math.max(t, dep - lead), null, platformOf(svc, city, g));
        r.traveller = true;
        RS.list.push(r);
      }
    }
  }
  if (RS.spawned.size > 200) RS.spawned = new Set([...RS.spawned].slice(-60));
}

/* ------------------------------------------------------------------ the step */

const _q = [0, 0, 0, 0];

/** The riders on by the clock (svc.t), each by his state (src/world/services/trains.js advanceRail). */
export function stepRiders(svc, dtc) {
  const RS = riders(svc);
  const t = svc.t;
  if (svc.travellers !== false) spawnTravellers(svc, t);
  for (const r of RS.list) stepRider(svc, r, t, dtc);
  // (the done: out of the list; their records go with the next records())
  if (RS.list.some((r) => r.state === 'gone')) {
    RS.gone = (RS.gone ?? []).concat(RS.list.filter((r) => r.state === 'gone' && r.rec));
    RS.list = RS.list.filter((r) => r.state !== 'gone');
  }
}

/** The near ones as people of the world (sim's: the place you are in), the others none. */
export function riderRecords(sim, svc) {
  const RS = riders(svc);
  const w = sim.world;
  // (another world than last time: the records out of that one)
  if (RS.world && RS.world !== w) {
    for (const r of RS.list) if (r.rec) dropRec({ world: RS.world }, r);
  }
  RS.world = w;
  for (const r of RS.gone ?? []) dropRec(sim, r);
  RS.gone = [];
  records(sim, svc, RS);
}

function stepRider(svc, r, t, dtc) {
  if (t < r.t0) {
    r.hidden = true;
    return;
  }
  r.hidden = false;
  switch (r.state) {
    case 'toPlatform': {
      r.s = Math.min(r.way.len, (t - r.t0) * r.speed);
      along(r.way, r.s, _q);
      setP(r, _q, 'walk');
      if (r.s >= r.way.len) {
        r.state = 'waiting';
        r.anim = 'idle';
        // (facing the track)
        r.yaw = r.platform === 2 ? 0 : Math.PI;
      }
      break;
    }
    case 'waiting': {
      r.anim = 'idle';
      const u = svc.units.find((q) => q.phase === 'dwell' && svc.routes[q.route].from === r.from && svc.routes[q.route].platform === r.platform && q.doors.state === 'open' && t < q.dep - 14);
      if (u) startBoarding(svc, r, u, t);
      break;
    }
    case 'boarding': {
      const u = svc.units[r.unit];
      // the doors shutting before he is in: back to wait for the next one
      if (u.phase !== 'dwell' || (u.doors.state !== 'open' && r.s < r.atDoor)) {
        if (r.s < r.atDoor) {
          freeSpot(svc, r);
          r.state = 'waiting';
          r.unit = null;
          break;
        }
      }
      r.s = Math.min(r.atDoor + r.inWay.len, r.s + dtc * r.speed);
      if (r.s < r.atDoor) {
        along(r.way, r.s, _q);
        setP(r, _q, 'walk');
      } else {
        // (in the car: its frame)
        along(r.inWay, r.s - r.atDoor, _q);
        carPoint(svc, r, _q, 'walk');
      }
      if (r.s - r.atDoor >= r.inWay.len - 1e-6) {
        r.state = 'aboard';
        r.log.push(`aboard ${trainNo(u.g, u.route)} ${r.seat ? 'seated' : 'standing'}`);
      }
      break;
    }
    case 'aboard': {
      const u = svc.units[r.unit];
      const q = r.seat ? r.seat.local : r.stand;
      _q[0] = q[0];
      _q[1] = r.seat ? q[1] - 0.46 : TRAIN.floor;
      _q[2] = q[2];
      _q[3] = r.seat ? (r.seat.lf > 0 ? Math.PI / 2 : -Math.PI / 2) : r.standYaw ?? 0;
      carPoint(svc, r, _q, r.seat ? 'sitChair' : 'idle', true);
      // in at his station, the doors open: off
      const R = svc.routes[u.route];
      if (u.phase === 'dwell' && R.from === r.to && u.doors.k >= 1 && t >= (u.arrived ?? -Infinity)) startAlighting(svc, r, u, t);
      break;
    }
    case 'alighting': {
      r.s += dtc * r.speed;
      if (r.s < r.inWay.len) {
        along(r.inWay, r.s, _q);
        carPoint(svc, r, _q, 'walk');
      } else {
        along(r.way, r.s - r.inWay.len, _q);
        setP(r, _q, 'walk');
      }
      if (r.s >= r.inWay.len + r.way.len) {
        r.state = 'gone';
        r.done = t;
        r.log.push(`out at ${r.to}`);
        r.onArrive?.(t, r);
      }
      break;
    }
  }
}

const setP = (r, q, anim) => {
  r.p[0] = q[0];
  r.p[1] = q[1];
  r.p[2] = q[2];
  r.yaw = q[3];
  r.anim = anim;
  r.frame = 'world';
};
/** A point of his car's frame (and a heading there) as his place in the world. */
function carPoint(svc, r, q, anim, fixedYaw = false) {
  const u = svc.units[r.unit];
  const c = u.cars[r.car];
  const p = fromBody({ origin: c.world, yaw: c.yaw }, q[0], q[1], q[2]);
  r.p[0] = p[0];
  r.p[1] = p[1];
  r.p[2] = p[2];
  // (a heading in the car's frame, as the people's atan2(dx, dz), turned with the car)
  const hx = Math.sin(q[3]), hz = Math.cos(q[3]);
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  r.yaw = Math.atan2(cy * hx + sy * hz, -sy * hx + cy * hz);
  r.anim = anim;
  r.frame = 'car';
  void fixedYaw;
}

/** The free seats of a unit's car k (the seat objects of its body: you sit on them too), or standing spots. */
function seatsOf(u, k) {
  return bodiesOf(u)[k].seats;
}
const STANDS = (() => {
  const out = [];
  for (const dx of TRAIN.doors) for (const ox of [-0.5, 0.5]) for (const z of [-0.6, 0.6]) out.push([dx + ox, z]);
  for (const x of [-2.8, -0.9, 0.9, 2.8]) out.push([x, 0]);
  return out;
})();

function startBoarding(svc, r, u, t) {
  // the door nearest him (the platform's side), the car it is in
  const side = u.doors.side === 'right' ? 1 : -1;
  let best = null, bd = Infinity;
  u.cars.forEach((c, k) => {
    for (const dx of TRAIN.doors) {
      const q = fromBody({ origin: c.world, yaw: c.yaw }, dx, TRAIN.floor, side * (HW + 0.6));
      const d = Math.hypot(q[0] - r.p[0], q[2] - r.p[2]);
      if (d < bd) (bd = d), (best = { k, dx, q });
    }
  });
  if (!best) return;
  // a free seat in that car (else the next car's), else a place to stand
  let seat = null, car = best.k;
  for (const k of [best.k, ...u.cars.map((c, i) => i).filter((i) => i !== best.k)]) {
    const free = seatsOf(u, k).filter((s) => !s.by && !s.driver).sort((a, b) => Math.abs(a.local[0] - best.dx) - Math.abs(b.local[0] - best.dx));
    if (free.length) {
      seat = free[Math.floor(hash(r.id * 23) * Math.min(4, free.length))];
      car = k;
      break;
    }
  }
  r.unit = u.k;
  r.car = car;
  if (seat) {
    seat.by = r;
    r.seat = seat;
  } else {
    // (standing: a spot nobody stands on yet, in the vestibules or the aisle)
    const taken = new Set(riders(svc).list.filter((o) => o.unit === u.k && o.car === car && o.stand).map((o) => o.stand.key));
    const k = STANDS.findIndex((s, i) => !taken.has(i));
    const sp = STANDS[k >= 0 ? k : r.id % STANDS.length];
    r.stand = [sp[0], TRAIN.floor, sp[1]];
    r.stand.key = k;
    r.standYaw = sp[1] ? (sp[1] > 0 ? 0 : Math.PI) : Math.PI / 2;
  }
  // the way: to the door outside, (in the car's frame) in through it, along to the seat's front or the spot
  const c = u.cars[best.k];
  const out = fromBody({ origin: c.world, yaw: c.yaw }, best.dx, TRAIN.floor, side * (HW + 0.6));
  r.way = polyline([[r.p[0], r.p[1], r.p[2]], [out[0], r.p[1], out[2]]]);
  r.atDoor = r.way.len;
  const dest = seat ? [seat.local[0] + seat.lf * 0.45, TRAIN.floor, seat.local[2]] : r.stand;
  // (through the door of his car: if his seat is in another car, along the gangway to it)
  const inPts = [[best.dx, TRAIN.floor, side * (HW + 0.6)], [best.dx, TRAIN.floor, side * (HW - 0.7)], [best.dx, TRAIN.floor, 0]];
  if (car !== best.k) {
    // (car frames differ: walk to the gangway end of his own car frame: approximate by the door of the seat's car)
    inPts.length = 0;
    inPts.push([best.dx, TRAIN.floor, side * (HW - 0.7)], [best.dx, TRAIN.floor, 0]);
  }
  inPts.push([dest[0], TRAIN.floor, 0], dest);
  r.inWay = polyline(inPts);
  r.s = 0;
  r.state = 'boarding';
  r.log.push(`boards ${trainNo(u.g, u.route)} at ${t.toFixed(0)}`);
}

function startAlighting(svc, r, u, t) {
  const side = u.doors.side === 'right' ? 1 : -1;
  const q = r.seat ? [r.seat.local[0] + r.seat.lf * 0.45, TRAIN.floor, r.seat.local[2]] : r.stand;
  // the nearest door of his car
  const dx = TRAIN.doors.reduce((a, b) => (Math.abs(b - q[0]) < Math.abs(a - q[0]) ? b : a));
  r.inWay = polyline([q, [q[0], TRAIN.floor, 0], [dx, TRAIN.floor, 0], [dx, TRAIN.floor, side * (HW - 0.7)], [dx, TRAIN.floor, side * (HW + 0.8)]]);
  freeSpot(svc, r);
  // out: the platform to the entrance (the station's way, backwards from beside the door)
  const c = u.cars[r.car];
  const out = fromBody({ origin: c.world, yaw: c.yaw }, dx, TRAIN.floor, side * (HW + 0.8));
  const back = stationWay(r.to, out[0], 1.5, svc.routes[u.route].platform).reverse();
  back.unshift([out[0], out[1], out[2]]);
  r.way = polyline(back);
  r.s = 0;
  r.state = 'alighting';
  r.log.push(`alights at ${r.to} ${t.toFixed(0)}`);
}

function freeSpot(svc, r) {
  if (r.seat?.by === r) r.seat.by = null;
  r.seat = null;
}

/* ------------------------------------------------------------------ the near ones as people of the world */

function records(sim, svc, RS) {
  const w = sim.world;
  const O = svc.origin;
  const F = sim.ai?.player?.p ?? w.rail?.focus ?? null;
  const near = [];
  if (F) {
    for (const r of RS.list) {
      if (r.hidden || r.state === 'gone') continue;
      const lx = r.p[0] - O[0], ly = r.p[1] - O[1], lz = r.p[2] - O[2];
      if (lx < -5 || lz < -5 || lx > w.size[0] + 5 || lz > w.size[2] + 5) continue;
      const d = Math.hypot(lx - F[0], lz - F[2]) + Math.abs(ly - F[1]);
      if (d < RIDERS.nearR) near.push([d, r]);
    }
  }
  near.sort((a, b) => a[0] - b[0]);
  const want = new Set(near.slice(0, RIDERS.maxNear).map((q) => q[1]));
  for (const r of RS.list) {
    if (r.rec && !want.has(r)) dropRec(sim, r);
    else if (!r.rec && want.has(r)) {
      r.rec = {
        p: [0, 0, 0], yaw: 0, side: 'neutral', civilian: true, actTask: 'rail', guardCtl: true, anim: 'idle', moving: false, speed: 0,
        health: 100, name: r.name, looks: r.looks, outfit: { id: 'civilian', cloth: r.cloth, mix: 1 }, kitGiven: true, kit: CIVIL_KIT,
        loadout: 'unarmed', rider: r.id, mass: 72, kitKg: 0,
      };
      (w.enemies ??= []).push(r.rec);
    }
    const e = r.rec;
    if (!e) continue;
    e.p[0] = r.p[0] - O[0];
    e.p[1] = r.p[1] - O[1];
    e.p[2] = r.p[2] - O[2];
    e.yaw = r.yaw;
    e.anim = r.anim;
    e.moving = r.anim === 'walk';
    e.speed = e.moving ? r.speed : 0;
  }
  svc.stats.riders = RS.list.length;
  svc.stats.near = want.size;
}

function dropRec(sim, r) {
  const E = sim?.world?.enemies;
  if (E) {
    const k = E.indexOf(r.rec);
    if (k >= 0) E.splice(k, 1);
  }
  r.rec = null;
}

/** The world's records of the riders taken out (the place left: another world). */
export function dropRecords(sim, svc) {
  for (const r of svc.riders?.list ?? []) if (r.rec) dropRec(sim, r);
}
