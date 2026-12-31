import CLOCK from '../../files/rules/clock.json' with { type: 'json' };
import BLANK from '../../files/rules/blankPerson.json' with { type: 'json' };
import { LIVE as QUALITY } from '../../render/quality.js';
import { rng } from '../gen/city/layout.js';
import { buildStreets, footOf, pedRoute, pedNear, fleeField, freeSlot, walkOf } from '../gen/city/streets.js';
import { routeNetFromCityLayout, cityLayoutRoutes } from '../transport/routes/routeNet.js';
import { buildingIn, indoorWay, entranceFor, unitRooms, spotIn, framed } from '../gen/city/indoor.js';
import { timetableBus, busTimetableOf } from '../transport/routes/cityBus.js';
import { initTraffic, addCar, addBus, driveCar, stepTraffic, carPose, syncPhysics, dispatch, busEta, busAtStop, setDriver, handOver, letGo, setOff, GET_IN } from '../transport/routes/traffic.js';
import { boardSequence, exitSequence } from '../../sim/occupants.js';
import { leaveCar } from '../../sim/cars.js';
import { yearSeconds, hourOfDay, timeOf } from '../../sim/clock.js';
import { toggleDoor } from '../../sim/doors.js';
import { DOOR_WALK, startDoorWalk, stepDoorWalk } from '../../sim/doorWalk.js';
import { F_BURNING } from '../../sim/world.js';
import { furnitureSpot } from '../../sim/furniture.js';
import { initPolice, stepPolice, policeCall } from './police.js';
import { stepRiots } from './riot.js';
import { startAmbulance, stepAmbulances, hurtResident, hurtPlayer } from './ambulance.js';
// (FEAT-467: the fire engine's crew lays its hose from the hydrant and puts the fire out)
import { startFireCrew, stepFireCrews } from './fireCrew.js';
import { agentsLod, agentRecs, avoidCrowd } from './crowd.js';
import { railService } from '../transport/rail/trains.js';
import { railTrip } from '../transport/rail/riders.js';
import { cursor, eventsOf } from '../../sim/events.js';
import CITY_RULES from '../../files/rules/cityRules.json' with { type: 'json' };
import ALARM_RULES from '../../files/rules/cityAlarm.json' with { type: 'json' };
import { newFlowRun, stepFlowSettled } from '../../ai/groupFlow.js';
import { cityFlow } from '../../ai/groupFlowPresets.js';
import { SEATS, seatYaw } from '../../files/seats.js';
import { residentPhone } from '../../sim/phoneCalls.js';
import { PARK_RULES } from '../gen/city/parks.js';
// (FEAT-481: the dog walkers, their dogs on a lead or free; src/files/rules/animalLink.json crowd)
import { giveDogs, stepDogWalkers, dropDog } from './dogWalkers.js';
import { LINK } from '../../sim/animalLink.js';

/**
 * The city's life (PLAN3: "people really live in it, have day and night chores and traffic"):
 * its residents, their days by the world's clock, and its traffic (src/world/transport/routes/traffic.js), on the
 * city's layout (src/world/gen/city/layout.js) placed in the world at `origin`.
 *
 *   const city = cityLife(sim, layout, { residents: 400, cars: 120, seed: 1, origin: [x, y, z] })
 *   stepCity(sim, dt)      (sim/simulation.js, each step, while world.city is there)
 *
 * The residents (civilians: side 'neutral', nobody's enemy): each has a home (a flat, a house:
 * a bed in it), most adults a job (an office desk, a shop's counter, a classroom, a ward, the
 * police or the fire station), the children their school, some a car (parked near home). Each day
 * a plan by the clock (sim.weather's time and date: the day of the week from the date):
 *   - a working day: up, cooking and breakfast, to work (on foot; by car if it is far and the car
 *     is near), work at the desk, lunch (at the desk or in a café), work, maybe the shop or the
 *     park on the way home, cooking and dinner, the evening (the TV on the sofa, reading), bed;
 *   - shifts: the hospital's and the police's early, late and night shifts (the night: 22:00 to
 *     06:00, then home to sleep in the day), the fire station's 24 hours every third day (sleeping
 *     in its dormitory);
 *   - children: school from 08:30 to 15:15 on weekdays; the retired and those without a job: a
 *     walk in the park, the shops, a café, a nap; the weekend: up late, the shops, the park.
 * They go from place to place on their ways: inside, from their spot through the rooms' doors
 * and down the stairs (src/world/gen/city/indoor.js) to the building's door, along the pavements, over
 * the crossings (on a lit one when it is theirs to cross; a zebra when no car is close), in at
 * the other door and up to where they are going. They sit at desks, tables and sofas (sitChair,
 * deskSit), lie in bed (sleep), stand at a counter or a stove.
 *
 * Danger: a fire (seen by its burning voxels, a hot or smoky spot where one is, an ignition), an
 * explosion, gunfire (ai/perception.js noises): those within its reach run from it, out of their
 * building and along the pavements to a safe distance (a flee field: from every pavement point,
 * the way to safety), wait there a while and only go back once it is over; the first to see it
 * calls the fire brigade or the police (world.events: { type: 'call', service }), who come
 * (src/world/transport/routes/traffic.js dispatch; the police: the nearest free patrol car, src/world/life/police.js).
 * A riot (src/world/life/riot.js): those out of doors near it go indoors (home, if it is near, else
 * the nearest shop), those right by it run.
 *
 * The police and crime (src/world/life/police.js): patrol cars round the districts, a few of the
 * residents who commit a felony now and then (a burglary, a car stolen, a robbery, an assault),
 * the calls and the officers' work. A resident the police have hold of (`r.ctl`: chased down,
 * arrested, in the cells) is off his plan: his place (`r.cur.place`) is theirs to set, until they
 * let him go (releaseResident).
 *
 * Commuters (a city on the railway: opts.railCity, its key in the line, src/world/transport/rail/line.js): some of
 * the day workers have their job in the other city (r.job.away). Their working day: to the
 * station (its entrance on the north street), by train (src/world/transport/rail/trains.js railTrip: through the
 * hall to the platform, waiting there for the train, in through a door to a seat, or standing
 * when the seats are taken, out at the other end and away into that city), work there (away: not
 * in this city), and back the same way in the evening, from the train home.
 *
 * Level of detail: every resident's place is a function of the clock (where it is in its plan:
 * at a spot, or s along a way at its walking speed: no pathfinding, no physics); the nearest to
 * the player (within ~80 m, at most 32) are also people of the world (world.enemies records,
 * drawn by render/enemies.js as civilians), who wait at the crossings, open the doors they pass
 * and are hurt like anyone. Switching keeps the place (the s along the way). Likewise the cars:
 * the nearest under the world's car dynamics (traffic.js syncPhysics), the rest on their lanes.
 */

export const LIFE = { nearR: 80, maxNear: 32, lodEvery: 0.25, walk: [1.15, 1.5], run: 3.3, physR: 70, maxPhys: 4 };
/**
 * The buses (src/world/transport/routes/traffic.js addBus): a resident takes one when it gets him there sooner than
 * his feet would, his liking for it counted (the old and the children like it more; in the rain
 * everyone): from the stop nearest his door (within `reach` m) to the one nearest where he goes,
 * the bus's real time to his stop counted as his wait. At most `seats` aboard; given up after
 * `giveUp` s at the stop (he walks).
 */
export const BUS = { minDist: 140, reach: 170, seats: 60, giveUp: 1500, ride: 6, like: { retired: 1.2, child: 0.8, adult: 0.35 } };
const DAY = 86400;
const hyp = Math.hypot;
const NAMES = ['Anna', 'Ben', 'Clara', 'David', 'Emma', 'Felix', 'Grace', 'Hugo', 'Iris', 'Jack', 'Kate', 'Leo', 'Mia', 'Noah', 'Olivia', 'Paul', 'Rosa', 'Sam', 'Tara', 'Victor', 'Wendy', 'Yusuf', 'Zoe', 'Omar', 'Lena', 'Marco', 'Nina', 'Eli', 'Sofia', 'Tom', 'Lucy', 'Jonas', 'Amira', 'Pieter', 'Hana', 'Ivan', 'Julia', 'Kofi', 'Lars', 'Maya'];
const SURN = ['Smith', 'Jansen', 'Rossi', 'Novak', 'Khan', 'Garcia', 'Müller', 'Dubois', 'Peeters', 'Kowalski', 'Silva', 'Brown', 'Nguyen', 'Haddad', 'Larsen', 'Moreau', 'Costa', 'Ivanov', 'Okafor', 'Bakker'];
const SKIN = ['light', 'medium', 'tan', 'dark'];
const HAIR = ['short', 'long', 'ponytail', 'short', 'beard', 'none'];
const CLOTH = [[0.2, 0.24, 0.36], [0.45, 0.12, 0.12], [0.32, 0.32, 0.3], [0.15, 0.3, 0.2], [0.55, 0.45, 0.3], [0.12, 0.12, 0.14], [0.6, 0.6, 0.62], [0.25, 0.35, 0.55], [0.5, 0.3, 0.4], [0.4, 0.42, 0.2]];
/** A civilian's kit (ai/loadout.js): nothing in his hands, no armour, no pack; the blank person's with his IFAK and water (WP-REBASE stage 2: src/files/rules/blankPerson.json everyday). */
export const CIVIL_KIT = { ...BLANK.everyday };

/* ------------------------------------------------------------------ setting up */

export function cityLife(sim, layout, o = {}) {
  const w = sim?.world ?? null;
  // (a city kept going while one is away from it: the same city again, its people where they are)
  const key = o.persist ? `${o.seed ?? 1}|${layout.size ?? ''}|${layout.buildings?.length}` : null;
  // (its settings as the scene has them now: where its cars become flow, its buses' hours: FEAT-247 (6), (9))
  if (key && LIVE.has(key)) return attach(settle(LIVE.get(key), o), sim, null);
  // (each building with its frame: a contract-only layout's from its footprint)
  layout = { ...layout, buildings: (layout.buildings ?? []).map(framed) };
  const opts = { residents: 300, cars: 100, seed: 1, origin: [0, 0, 0], buses: true, ...o };
  const S = buildStreets(layout, opts.origin);
  // (the city's roads as the shared route network: AI routing, traffic and the HUD mini map)
  const routeNet = routeNetFromCityLayout(layout, { origin: opts.origin });
  const routes = cityLayoutRoutes(layout, { origin: opts.origin });
  const city = {
    sim, layout, S, routeNet, routes, opts, rand: rng(opts.seed * 7919 + 13), seed: opts.seed,
    residents: [], incidents: [], events: [], cross: new Map(), stats: { near: 0, phys: 0 },
    year: sim?.weather?.year ?? 2026, lodT: 0, noiseSeen: w?.noises?.length ?? 0,
    floorLift: opts.floorLift ?? 0,
  };
  city.t = clockOf(sim, city) ?? 10 * 3600;
  initTraffic(city);
  places(city);
  populate(city);
  if (opts.police !== false) initPolice(city);
  if (w) {
    w.city = city;
    w.cars ??= [];
  }
  // (its dangers read from its making on, as evSeen did before the cursors: started on its first
  // step instead, an event pushed between its making and that step was never seen)
  cursor(city, 'dangers', { from: 'now' }).reset(eventsOf(w));
  city.view = null;
  if (key) LIVE.set(key, city);
  return city;
}

/**
 * A city kept going given the scene's settings again (the editor changed them): where its cars become flow
 * (flowNear), its buses' timetable (buses: { every, first, last }; none: they stand their time at each stop).
 */
export function settle(city, o = {}) {
  city.opts.flowNear = o.flowNear;
  const was = JSON.stringify(city.opts.buses ?? null), now = JSON.stringify(o.buses ?? null);
  if (o.buses !== undefined && was !== now) {
    city.opts.buses = o.buses;
    const tt = busTimetableOf(o.buses);
    for (const b of city.cars) if (b.kind === 'bus' && b.stops) tt ? timetableBus(b, tt) : delete b.timetable;
  }
  return city;
}

/** The cities kept going (persist: a world of places, the Port city's file), by their seed and size. */
const LIVE = new Map();

/**
 * The city stepped by another simulation: its own place again (view null), or the inside of
 * one of its buildings (a place of its own: src/world/gen/city/cityPlace.js interiorPlaces, zone
 * `city-<building id>`, a band of floors from `lo`). Its people and traffic go on by their
 * plans; the near ones are those in that building on those floors (their records in the
 * interior's frame: the building unturned, its middle at (W/2 + 2, D/2 + 1.5), floor lo on the
 * interior's ground).
 */
function attach(city, sim, view) {
  const w = sim?.world;
  for (const c of city.cars) if (c.phys) dropPhysicsOf(c);
  for (const a of city.agents ?? []) a.rec = null;
  for (const r of city.residents) {
    if (r.rec && !r.dead) {
      const L = r.trip?.legs[r.trip.li];
      if (L && L.kind !== 'drive') L.t0 = city.t - L.s / L.speed;
      r.near = false;
      r.waiting = false;
    }
    r.rec = null;
  }
  city.sim = sim;
  city.view = view;
  cursor(city, 'dangers', { from: 'now' }).reset(eventsOf(w));
  city.noiseSeen = w?.noises?.length ?? 0;
  city.fireScan = null;
  city.doorsOpened = [];
  if (w) {
    w.city = city;
    w.cars ??= [];
  }
  return city;
}
function dropPhysicsOf(c) {
  const P = c.phys, w = P.world;
  const k = w?.cars?.indexOf(P) ?? -1;
  if (k >= 0) w.cars.splice(k, 1);
  c.v = Math.max(0, P.u);
  c.phys = null;
}

/**
 * The live city whose building `zoneKey` (`city-<id>` or `city-<id>-<lo>`) is: its inside now
 * the simulation's world (o.ground: the interior's ground level; o.floors: the band's). Returns
 * the city, or null (no such city going).
 */
export function cityInterior(sim, zoneKey, o = {}) {
  const m = /^city-(.+?)(?:-(\d+))?$/.exec(zoneKey ?? '');
  if (!m) return null;
  for (const city of LIVE.values()) {
    const bi = city.layout.buildings.findIndex((b) => b.id === m[1]);
    if (bi < 0) continue;
    const b = city.layout.buildings[bi];
    const B = buildingIn(city, bi);
    const lo = Number(m[2] ?? 0), n = Math.max(1, o.floors ?? b.floors - lo);
    const y0 = o.ground ?? 0;
    const a = ((b.rotation ?? 0) * Math.PI) / 180;
    const view = {
      kind: 'interior', bi, lo, hi: lo + n,
      to: (p) => {
        const q = B.toB(p[0], p[2]);
        return [q[0] + b.width / 2 + 2, y0 + p[1] - B.y0 - lo * B.H, q[1] + b.depth / 2 + 1.5];
      },
      from: (p) => {
        const q = B.W(p[0] - b.width / 2 - 2, p[2] - b.depth / 2 - 1.5);
        return [q[0], p[1] - y0 + B.y0 + lo * B.H, q[1]];
      },
      yaw: -a,
      has: (r) => {
        const q = B.toB(r.p[0], r.p[2]);
        const f = (r.p[1] - B.y0) / B.H;
        return Math.abs(q[0]) < b.width / 2 + 0.3 && Math.abs(q[1]) < b.depth / 2 + 0.3 && f > lo - 0.3 && f < lo + n - 0.05;
      },
    };
    return attach(city, sim, view);
  }
  return null;
}
/** A point of the city (its place's frame) in the frame of the world stepping it now, and back. */
const toView = (city, p) => (city.view ? city.view.to(p) : p);
const fromView = (city, p) => (city.view ? city.view.from(p) : p);

/** The world's clock as seconds since the year's first midnight (null: no clock; sim/clock.js). */
function clockOf(sim, city) {
  const W = sim?.weather;
  if (W && Number.isFinite(W.time)) city.year = W.year ?? city.year;
  return yearSeconds(W);
}
/** The day of the week (0 Sunday) of the clock's day index (0: 1 January). */
export function weekday(city, dayIdx) {
  return new Date(Date.UTC(city.year, 0, dayIdx + 1)).getUTCDay();
}

/** Where the city's work, shops and parks are. */
function places(city) {
  // (the railway station: its entrance on the north street, for the commuters)
  const st = city.layout.stations?.[0];
  if (st?.entrances?.[0]) {
    const e = st.entrances[0].p;
    city.station = { p: [e[0] + city.S.O[0], city.S.y, e[1] + city.S.O[2]], name: st.name };
  }
  const L = city.layout;
  city.jobs = [];
  city.homes = [];
  city.shops = [];
  city.schools = [];
  L.buildings.forEach((b, bi) => {
    for (const u of b.units ?? []) {
      const use = u.use ?? (u.kind === 'flat' ? 'home' : u.kind);
      if (u.kind === 'flat' || use === 'home') city.homes.push({ bi, unit: u.id, beds: Math.max(1, u.beds ?? 1) });
      else if (use === 'shop') {
        city.shops.push({ bi, unit: u.id, centre: b.district === 'centre' });
        city.jobs.push({ bi, unit: u.id, kind: 'shop', n: 2 });
      } else if (use === 'classroom') {
        city.schools.push({ bi, unit: u.id });
        city.jobs.push({ bi, unit: u.id, kind: 'teacher', n: 1 });
      } else if (use === 'ward') city.jobs.push({ bi, unit: u.id, kind: 'nurse', n: 3 });
      else if (use === 'reception') city.jobs.push({ bi, unit: u.id, kind: b.kind === 'hospital' ? 'nurse' : 'office', n: 2 });
      else if (use === 'cells') continue;
      else if (b.kind === 'police') city.jobs.push({ bi, unit: u.id, kind: 'police', n: Math.max(2, Math.min(6, u.desks ?? 2)) });
      else if (b.kind === 'fire') city.jobs.push({ bi, unit: u.id, kind: 'fire', n: 4 });
      else city.jobs.push({ bi, unit: u.id, kind: 'office', n: Math.max(1, Math.min(12, u.desks ?? 2)) });
    }
  });
  city.parks = (L.parks ?? []).map((p) => p.poly);
  if (!city.parks.length) city.parks = (L.blocks ?? []).filter((b) => b.use === 'park').map((b) => b.poly);
  // (its benches along the paths, in the world's frame: those resting in the park sit on them, render/cityProps.js draws them;
  // a park laid out by its layout file (its plan, src/world/gen/city/parks.js, FEAT-479) its plan's benches, lamps and bins,
  // its rounds walked and run, its play areas and water: parkPlace)
  const O = city.S.O, y = city.S.y;
  city.parkPlans = (L.parks ?? []).filter((p) => p.plan).map((p) => parkInWorld(p.plan, O, y));
  city.benches = (L.parks?.length ? L.parks : city.parks.map((poly) => ({ poly }))).flatMap((p) => (p.plan ? city.parkPlans.find((q) => q.id === p.plan.id).benches : parkBenches(p.poly, O, y)));
  city.parkLamps = city.parkPlans.flatMap((q) => q.lamps);
  city.parkBins = city.parkPlans.flatMap((q) => q.bins);
}

/**
 * A park's plan (src/world/gen/city/parks.js parkPlan: in the layout's frame) in the world's (O the city's origin, y its
 * level): its benches with their seats (as parkBenches gives them), its lamps and bins, its rounds as points with their
 * lengths (walked and run: parkPlace, loopAt), its play areas and water, its centre (a fly-through's, FEAT-478).
 */
export function parkInWorld(plan, O = [0, 0, 0], y = 0, B = CITY_RULES.bake, seat = SEATS[CITY_PROP_BENCH]) {
  const P = B.parkBenches, out0 = seat?.out ?? 0;
  const w = ([x, z]) => [x + O[0], z + O[2]];
  const benches = plan.benches.map((b) => {
    const [fx, fz] = b.facing, tx = -fz, tz = fx;
    const sx = b.x + fx * out0, sz = b.z + fz * out0;
    return { x: b.x + O[0], z: b.z + O[2], yaw: seatYaw(seat, [fx, fz]), facing: [fx, fz], seats: P.seats.map((s) => [sx + O[0] + tx * s, y, sz + O[2] + tz * s]), park: plan.id };
  });
  const round = (L) => {
    if (!L?.points?.length) return null;
    const pts = L.points.map((q) => { const [x, z] = w(q); return [x, y, z]; });
    if (L.closed) pts.push(pts[0].slice());
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
    return { pts, cum, len: cum.at(-1), closed: !!L.closed };
  };
  const area = (q) => ({ id: q.id, role: q.role, c: w(q.c), half: q.half.slice() });
  return {
    id: plan.id,
    size: plan.size,
    centre: w(plan.centre),
    benches,
    lamps: plan.lamps.map((q) => ({ x: q.x + O[0], z: q.z + O[2], side: q.side })),
    bins: plan.bins.map((q) => ({ x: q.x + O[0], z: q.z + O[2], side: q.side })),
    rounds: { stroll: round(plan.loops?.stroll), jog: round(plan.loops?.jog) },
    play: (plan.play ?? []).map(area),
    water: (plan.water ?? []).map(area),
    life: plan.life ?? {},
  };
}

/** A point s m along a round (its points and lengths; open: there and back), into out [x, y, z, dx, dz]. */
export function roundAt(R, s, out = [0, 0, 0, 0, 1]) {
  let d = 1;
  if (R.len <= 0) s = 0;
  else if (R.closed) s = ((s % R.len) + R.len) % R.len;
  else {
    const m = ((s % (2 * R.len)) + 2 * R.len) % (2 * R.len);
    if (m > R.len) (s = 2 * R.len - m), (d = -1);
    else s = m;
  }
  let i = 1;
  while (i < R.cum.length - 1 && R.cum[i] < s) i++;
  const a = R.pts[i - 1], b = R.pts[i] ?? a;
  const L = R.cum[i] - R.cum[i - 1] || 1;
  const t = Math.max(0, Math.min(1, (s - R.cum[i - 1]) / L));
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  out[3] = ((b[0] - a[0]) / L) * d;
  out[4] = ((b[2] - a[2]) / L) * d;
  return out;
}

/** A resident at a place on a round (walking or running it, playing): where he is on it at t (from when he started it). */
function loopAt(r, pl, t) {
  const Lp = pl.loop;
  if (r.loopOf !== Lp) {
    r.loopOf = Lp;
    r.loopT0 = t;
  }
  roundAt(Lp.round, Lp.phase + (t - r.loopT0) * Lp.speed, _r);
  r.p[0] = _r[0];
  r.p[1] = _r[1];
  r.p[2] = _r[2];
  r.yaw = Math.atan2(_r[3], _r[4]);
  // (where he leaves it from: here, not where he came in)
  pl.p[0] = _r[0];
  pl.p[2] = _r[2];
  pl.yaw = r.yaw;
  return r.p;
}
const _r = [0, 0, 0, 0, 1];

/** The park's bench: the library's (render/cityProps.js draws it). */
const CITY_PROP_BENCH = 'props/city/bench';

/**
 * The benches of a park (its polygon in the layout's frame; O the city's origin, y its level): along both sides of its two
 * paths across its middle (src/world/gen/city/cityBake.js lays them), every `spacing` m, facing the path, none where they
 * cross (src/files/rules/cityRules.json bake.parkBenches). Its front and where one sits on it are the bench object's
 * (public/library/objects/props/city/bench entry.json `seat`, files/seats.js: its seat faces its -x; FEAT-319, it stood
 * with its back to the path and its sitters faced that back). → [{ x, z, yaw (the object's, as render/cityProps.js turns
 * it: its front along facing), facing [x, z] (its seat's way, to the path), seats: [[x, y, z], …] (where a sitter's feet
 * are: his hips over the seat, facing as the bench does) }]
 */
export function parkBenches(poly, O = [0, 0, 0], y = 0, B = CITY_RULES.bake, seat = SEATS[CITY_PROP_BENCH]) {
  const P = B.parkBenches;
  const out0 = seat?.out ?? 0;
  const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, off = B.parkPath / 2 + P.fromPath;
  const out = [];
  const bench = (x, z, fx, fz) => {
    const tx = -fz, tz = fx;
    const sx = x + fx * out0, sz = z + fz * out0;
    out.push({ x: x + O[0], z: z + O[2], yaw: seatYaw(seat, [fx, fz]), facing: [fx, fz], seats: P.seats.map((s) => [sx + O[0] + tx * s, y, sz + O[2] + tz * s]) });
  };
  // (along the path running west–east, on both sides of it; then the one running north–south)
  for (const [a0, a1, c, alongX] of [[x0, x1, mx, true], [z0, z1, mz, false]]) {
    const n = Math.floor((a1 - a0 - 2) / P.spacing);
    for (let k = 1; k <= n; k++) {
      const s = a0 + 1 + k * P.spacing - P.spacing / 2;
      if (Math.abs(s - c) < P.clearCentre + off) continue;
      for (const side of [-1, 1]) {
        if (alongX) bench(s, mz + side * off, 0, -side);
        else bench(mx + side * off, s, -side, 0);
      }
    }
  }
  return out;
}

/** The residents: households in the homes, jobs, schools, cars; and the other cars and the buses. */
function populate(city) {
  const R = city.rand, o = city.opts, S = city.S;
  const homes = city.homes.slice();
  for (let k = homes.length - 1; k > 0; k--) {
    const m = Math.floor(R() * (k + 1));
    [homes[k], homes[m]] = [homes[m], homes[k]];
  }
  const jobs = [];
  for (const j of city.jobs) for (let k = 0; k < j.n; k++) jobs.push({ ...j, k });
  for (let k = jobs.length - 1; k > 0; k--) {
    const m = Math.floor(R() * (k + 1));
    [jobs[k], jobs[m]] = [jobs[m], jobs[k]];
  }
  let ji = 0, hi = 0, schoolK = 0;
  const N = o.residents;
  while (city.residents.length < N && homes.length) {
    const h = homes[hi++ % homes.length];
    const size = Math.max(1, Math.min(h.beds + (R() < 0.3 ? 1 : 0), 1 + Math.floor(R() * 4)));
    for (let m = 0; m < size && city.residents.length < N; m++) {
      const i = city.residents.length;
      const age = m === 0 ? (R() < 0.18 ? 'senior' : 'adult') : R() < 0.35 ? 'child' : R() < 0.15 ? 'senior' : 'adult';
      const r = {
        id: `r${i}`, i, name: `${NAMES[Math.floor(R() * NAMES.length)]} ${SURN[Math.floor(R() * SURN.length)]}`, age,
        home: { bi: h.bi, unit: h.unit }, hh: m, seed: Math.floor(R() * 1e9), job: null, school: null, car: null,
        speed: age === 'senior' ? 1.0 + R() * 0.2 : LIFE.walk[0] + R() * (LIFE.walk[1] - LIFE.walk[0]),
        looks: { skin: SKIN[Math.floor(R() * 4)], hair: age === 'senior' && R() < 0.5 ? 'short' : HAIR[Math.floor(R() * HAIR.length)], hairColour: age === 'senior' ? '#b8b4ac' : ['#2a1d12', '#5a3a1e', '#c9a25a', '#151210', '#7a3a1a'][Math.floor(R() * 5)], tattoos: false },
        cloth: CLOTH[Math.floor(R() * CLOTH.length)],
        p: [0, 0, 0], yaw: 0, plan: [], planDay: -1, cur: null, trip: null, rec: null, near: false, inside: true, log: [], dead: false,
      };
      if (age === 'adult' && ji < jobs.length && R() < 0.88) {
        const J = jobs[ji++];
        const shift = J.kind === 'nurse' || J.kind === 'police' ? ['early', 'late', 'night'][J.k % 3] : J.kind === 'fire' ? '24h' : 'day';
        r.job = { ...J, shift, rota: J.k % 3 };
      }
      if (age === 'child' && city.schools.length) r.school = { ...city.schools[schoolK % city.schools.length], k: Math.floor(schoolK++ / city.schools.length) };
      city.residents.push(r);
    }
  }
  // the commuters (a city on the railway): about one in twelve of the office workers works in the other city
  if (o.railCity && city.station) {
    for (const r of city.residents) {
      if (r.job?.kind !== 'office' || r.job.shift !== 'day') continue;
      if (((r.seed >>> 7) % 1000) / 1000 < (o.commuters ?? 0.085)) r.job = { ...r.job, away: o.railCity === 'city' ? 'city2' : 'city' };
    }
  }
  // dog owners, their dogs on a lead or free (FEAT-481: by their own seeds, the others as they were; world/life/dogWalkers.js)
  giveDogs(city);
  // cars: about 60% of them the residents' (those with a job first), parked near home; the rest drive about
  const owners = city.residents.filter((r) => r.age === 'adult' && r.hh === 0 && r.job).concat(city.residents.filter((r) => r.age === 'adult' && r.hh === 0 && !r.job));
  const nOwn = Math.min(owners.length, Math.round(o.cars * 0.6));
  for (let k = 0; k < nOwn; k++) {
    const r = owners[k];
    const B = buildingIn(city, r.home.bi);
    const E = entranceFor(B, r.home.unit);
    const q = freeSlot(S, E.p[0], E.p[1], 60);
    if (!q) break;
    r.car = addCar(city, q, { kind: R() < 0.3 ? 'suv' : 'car', owner: r });
  }
  for (let k = city.cars.length; k < o.cars; k++) {
    const b = city.layout.buildings[Math.floor(R() * city.layout.buildings.length)];
    const q = b && freeSlot(S, b.x + S.O[0], b.z + S.O[2], 60);
    if (!q) break;
    const c = addCar(city, q, { kind: R() < 0.25 ? 'suv' : 'car' });
    c.ambient = true;
    c.wait = city.t + R() * 900;
  }
  if (o.buses && S.edges.length > 8) {
    const b1 = addBus(city, 0);
    const b2 = b1 && S.nodes.length > 12 ? addBus(city, Math.floor(S.nodes.length / 2)) : null;
    // (a timetable from the scene: `buses: { every, first, last }` (the Port city's: hourly), WP-TR2: cityBus.js)
    const tt = busTimetableOf(o.buses);
    if (tt) for (const b of [b1, b2]) if (b) timetableBus(b, tt);
  }
  // their stops (the residents ride them: byBus)
  city.busStops = city.cars.filter((c) => c.kind === 'bus' && c.stops).flatMap((c) => c.stops);
  for (const r of city.residents) resync(city, r, city.t);
}

/* ------------------------------------------------------------------ places */

function pick(R, list) {
  return list[Math.floor(R() * list.length)];
}

/** A resident's place at home for what he is doing: { kind: 'in', bi, unit, room, p, yaw, anim }. */
function homePlace(city, r, what) {
  const H = (r.homeAt ??= {});
  return (H[what] ??= homeSpot(city, r, what));
}
function homeSpot(city, r, what) {
  const B = buildingIn(city, r.home.bi);
  const rooms = unitRooms(B, r.home.unit);
  const by = (k) => rooms.filter((q) => q.kind === k);
  const beds = rooms.filter((q) => q.beds > 0 && (q.kind === 'bedroom' || q.kind === 'living'));
  const living = by('living')[0] ?? rooms[0];
  const kitchen = by('kitchen')[0] ?? living;
  let room, spot;
  if (what === 'sleep') {
    room = beds.length ? beds[Math.floor(r.hh / 2) % beds.length] : living;
    spot = spotIn(B, room, 'bed');
    // (two to a bed: side by side)
    if (r.hh % 2) spot.p = [spot.p[0] + Math.cos(spot.yaw) * 0.7, spot.p[1], spot.p[2] - Math.sin(spot.yaw) * 0.7];
    spot.p[1] += 0.45;
  } else if (what === 'cook') {
    room = kitchen;
    spot = spotIn(B, room, 'cook');
  } else if (what === 'meal') {
    room = by('living').length ? living : kitchen;
    spot = spotIn(B, room, 'table', r.hh);
    spot.p = [spot.p[0] + (r.hh - 1) * 0.6, spot.p[1], spot.p[2]];
  } else if (what === 'read') {
    room = by('study')[0] ?? living;
    spot = spotIn(B, room, 'read', r.hh);
  } else {
    room = living;
    spot = spotIn(B, room, 'sofa', r.hh);
    spot.p = [spot.p[0] + Math.sin(spot.yaw + Math.PI / 2) * (r.hh - 1) * 0.55, spot.p[1], spot.p[2] + Math.cos(spot.yaw + Math.PI / 2) * (r.hh - 1) * 0.55];
  }
  return { kind: 'in', bi: r.home.bi, unit: r.home.unit, room: room.id, p: spot.p, yaw: spot.yaw, anim: what === 'sleep' ? 'sleep' : spot.anim };
}

/** At work: a desk, a counter, by a bed in a ward, a classroom's front; the fire station's dormitory at night. */
function jobPlace(city, J, k = 0, what = null) {
  const C = (J.at ??= {});
  return (C[`${k}|${what}`] ??= jobSpot(city, J, k, what));
}
function jobSpot(city, J, k, what) {
  const B = buildingIn(city, J.bi);
  const rooms = unitRooms(B, J.unit);
  const R0 = rooms.find((q) => ['office', 'classroom', 'ward', 'shop', 'garage', 'dorm', 'cell'].includes(q.kind)) ?? rooms[0];
  let spot;
  if (what === 'sleep') {
    const dorm = [...B.rooms.values()].find((q) => q.kind === 'dorm') ?? R0;
    spot = spotIn(B, dorm, 'rowBed', k);
    spot.anim = 'sleep';
    spot.p[1] += 0.45;
    return { kind: 'in', bi: J.bi, unit: J.unit, room: dorm.id, p: spot.p, yaw: spot.yaw, anim: 'sleep' };
  }
  if (J.kind === 'office' || J.kind === 'police') spot = spotIn(B, R0, 'desk', k);
  else if (J.kind === 'teacher') spot = spotIn(B, R0, 'counter', k);
  else if (J.kind === 'shop') spot = spotIn(B, R0, k ? 'stand' : 'counter', k);
  else if (J.kind === 'nurse') spot = spotIn(B, R0, 'bedside', k);
  else spot = spotIn(B, R0, 'stand', k);
  if (J.kind === 'teacher') spot.anim = 'idle';
  return { kind: 'in', bi: J.bi, unit: J.unit, room: spot.room, p: spot.p, yaw: spot.yaw, anim: spot.anim };
}

function schoolPlace(city, r) {
  const s = r.school;
  const B = buildingIn(city, s.bi);
  const room = unitRooms(B, s.unit).find((q) => q.kind === 'classroom') ?? unitRooms(B, s.unit)[0];
  const spot = spotIn(B, room, 'desk', s.k);
  return { kind: 'in', bi: s.bi, unit: s.unit, room: room.id, p: spot.p, yaw: spot.yaw, anim: 'deskSit' };
}

/** A shop (the nearest few to `near`, one of them), browsing its aisles; a café: a table in a shop of the centre. */
function shopPlace(city, R, near, cafe = false) {
  const list = cafe ? city.shops.filter((q) => q.centre).concat(city.shops).slice(0, Math.max(3, city.shops.filter((q) => q.centre).length)) : city.shops;
  if (!list.length) return null;
  const L = city.layout.buildings;
  const O = city.S.O;
  const sorted = list.map((q) => [hyp(L[q.bi].x + O[0] - near[0], L[q.bi].z + O[2] - near[2]), q]).sort((a, b) => a[0] - b[0]);
  const q = sorted[Math.floor(R() * Math.min(3, sorted.length))][1];
  const B = buildingIn(city, q.bi);
  const room = unitRooms(B, q.unit)[0];
  const spot = spotIn(B, room, cafe ? 'table' : 'stand', Math.floor(R() * 50));
  return { kind: 'in', bi: q.bi, unit: q.unit, room: room.id, p: spot.p, yaw: spot.yaw, anim: cafe ? 'sitChair' : 'idle' };
}

/**
 * A spot in the park (a bench: sitting on one of its benches, or standing about), else on a pavement nearby. A park laid
 * out by its layout file (city.parkPlans, FEAT-479): by the rules' shares (src/files/rules/cityParks.json life) sitting on
 * one of its benches facing the walk, strolling its walking round, jogging its running round, playing (round a pitch or
 * a court's middle, at the playground: a child mostly), or standing by the water; `evening` (after dinner): a jog or a
 * walk. r: who goes (his age), optional.
 */
function parkPlace(city, R, r = null, when = 'day') {
  const pl = parkPlaceOf(city, R, r, when);
  // (a dog owner's time in a park: with his dog, FEAT-481 world/life/dogWalkers.js)
  if (pl && r?.dog) pl.dog = true;
  return pl;
}
function parkPlaceOf(city, R, r, when) {
  const O = city.S.O;
  if (!city.parks.length) return null;
  if (city.parkPlans?.length) return planPlace(city, R, r, when);
  // (sitting: on a bench's seat, facing the path; FEAT-292: they sat on the grass's air)
  if (city.benches?.length && R() < 0.5) {
    const b = pick(R, city.benches);
    const s = b.seats[Math.floor(R() * b.seats.length)];
    return { kind: 'out', p: s.slice(), yaw: Math.atan2(b.facing[0], b.facing[1]), anim: 'sitChair', bench: true };
  }
  const poly = pick(R, city.parks);
  const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const x = x0 + 3 + R() * Math.max(0, x1 - x0 - 6), z = z0 + 3 + R() * Math.max(0, z1 - z0 - 6);
  return { kind: 'out', p: [x + O[0], city.S.y, z + O[2]], yaw: R() * 6.28, anim: 'idle' };
}


/** A spot in a park laid out by its layout file (parkPlace). */
function planPlace(city, R, r, when) {
  const LR = PARK_RULES.life, y = city.S.y;
  const P = pick(R, city.parkPlans);
  const F = P.life;
  const w = when === 'evening'
    ? { jog: P.rounds.jog || P.rounds.stroll ? LR.eveningJog : 0, stroll: P.rounds.stroll ? 1 - LR.eveningJog : 0 }
    : {
        sit: P.benches.length ? LR.sit * (F.sit ?? 1) : 0,
        stroll: P.rounds.stroll ? LR.stroll * (F.stroll ?? 1) : 0,
        jog: P.rounds.jog || P.rounds.stroll ? LR.jog * (F.jog ?? 0) : 0,
        play: P.play.length ? LR.play * (F.play ?? 0) : 0,
        pond: P.water.length ? LR.pond * (F.pond ?? 0) : 0,
      };
  if (r?.age === 'child') w.jog = 0;
  let what = null;
  // (a dog owner walks it round the walking round, most of them: FEAT-481, animalLink.json crowd.walkShare)
  if (r?.dog && w.stroll && R() < LINK.crowd.walkShare) what = 'stroll';
  else if (r?.age === 'child' && w.play && R() < LR.childPlay) what = 'play';
  else if (r?.age === 'senior' && w.sit && R() < LR.seniorSit) what = 'sit';
  else {
    const sum = Object.values(w).reduce((a, b) => a + b, 0);
    let x = R() * sum;
    for (const [k, v] of Object.entries(w)) if ((x -= v) < 0 && v > 0) { what = k; break; }
  }
  const onRound = (round, speed, anim) => {
    const phase = R() * round.len;
    roundAt(round, phase, _r);
    return { kind: 'out', p: [_r[0], y, _r[2]], yaw: Math.atan2(_r[3], _r[4]), anim, park: P.id, loop: { round, speed, phase } };
  };
  if (what === 'sit' || !what) {
    const b = pick(R, P.benches.length ? P.benches : city.benches);
    if (!b) return null;
    const s = b.seats[Math.floor(R() * b.seats.length)];
    return { kind: 'out', p: s.slice(), yaw: Math.atan2(b.facing[0], b.facing[1]), anim: 'sitChair', bench: true, park: P.id };
  }
  if (what === 'stroll') return onRound(P.rounds.stroll, LR.speed.stroll * (0.9 + R() * 0.2), 'walk');
  if (what === 'jog') return onRound(P.rounds.jog ?? P.rounds.stroll, LR.speed.jog * (0.9 + R() * 0.2), 'run');
  if (what === 'pond') {
    const q = pick(R, P.water);
    const a = R() * Math.PI * 2, out = 1.4;
    const x = q.c[0] + Math.cos(a) * (q.half[0] + out), z = q.c[1] + Math.sin(a) * (q.half[1] + out);
    return { kind: 'out', p: [x, y, z], yaw: Math.atan2(q.c[0] - x, q.c[1] - z), anim: 'idle', park: P.id };
  }
  // (playing: at the playground standing about it; on a pitch or a court running a ring round its middle)
  const q = pick(R, P.play);
  if (q.role === 'playground') {
    const x = q.c[0] + (R() - 0.5) * q.half[0] * 1.4, z = q.c[1] + (R() - 0.5) * q.half[1] * 1.4;
    return { kind: 'out', p: [x, y, z], yaw: R() * 6.28, anim: 'idle', park: P.id };
  }
  const k = LR.playRing, n = 12;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([q.c[0] + Math.cos(a) * q.half[0] * k * 2, y, q.c[1] + Math.sin(a) * q.half[1] * k * 2]);
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  return onRound({ pts, cum, len: cum.at(-1), closed: true }, LR.speed.play * (0.8 + R() * 0.4), 'run');
}

/* ------------------------------------------------------------------ the day's plan */

/**
 * The plan of one day (dayIdx: days since 1 January) for a resident: activities { kind, place,
 * from, to } (clock seconds), from midnight to midnight, each one's `to` the moment he sets off
 * for the next.
 */
export function dayPlan(city, r, dayIdx) {
  const R = rng((r.seed ^ (dayIdx * 2654435761)) >>> 0);
  const dow = weekday(city, dayIdx);
  const weekend = dow === 0 || dow === 6;
  const t0 = dayIdx * DAY;
  const out = [];
  const j = (m) => (R() - 0.5) * 2 * m; // ±m hours
  const home = (w) => homePlace(city, r, w);
  const add = (kind, place, from, to) => {
    if (!place) return;
    if (out.length) out.at(-1).to = Math.max(out.at(-1).from + 60, t0 + from * 3600);
    out.push({ kind, place, from: t0 + from * 3600, to: t0 + to * 3600 });
  };
  const homeXZ = home('tv').p;
  const travel = (to) => (to ? hyp(to.p[0] - homeXZ[0], to.p[2] - homeXZ[2]) / 3600 / 1.0 + 0.04 : 0.1);
  const evening = (from, bed) => {
    add('cook', home('cook'), from, from + 0.35);
    add('dinner', home('meal'), from + 0.35, from + 0.9);
    let t = from + 0.9;
    // (a few out again after dinner: a jog or a walk in the park, few at night; FEAT-479, src/files/rules/cityParks.json life)
    const LR = PARK_RULES.life;
    // (a dog owner's: his dog's evening walk, most evenings; FEAT-481)
    if (city.parkPlans?.length && r.age !== 'child' && t < bed - LR.eveningLength - 0.6 && R() < (r.dog ? LINK.crowd.evening : LR.evening)) {
      add('park', parkPlace(city, R, r, 'evening'), t + 0.1, t + 0.1 + LR.eveningLength);
      t += 0.2 + LR.eveningLength;
    }
    if (t < bed - 0.5) add(R() < 0.6 ? 'tv' : 'reading', home(R() < 0.6 ? 'tv' : 'read'), t, bed);
    t = bed;
    add('sleep', home('sleep'), t, 24);
  };
  const J = r.job;
  // the fire station's 24 hours (every third day, 08:00 to 08:00)
  if (J?.kind === 'fire') {
    const on = (dayIdx + J.rota) % 3 === 0, was = (dayIdx - 1 + J.rota) % 3 === 0;
    if (was) {
      add('sleep', jobPlace(city, J, J.k, 'sleep'), 0, 6.5);
      add('work', jobPlace(city, J, J.k), 6.5, 8);
    } else add('sleep', home('sleep'), 0, on ? 6.6 : 8 + j(0.5));
    if (on) {
      if (!was) add('breakfast', home('meal'), 6.6, 7.4);
      add('work', jobPlace(city, J, J.k), 8, 22.5);
      add('sleep', jobPlace(city, J, J.k, 'sleep'), 22.5, 24);
    } else {
      add('breakfast', home('meal'), 8.5 + j(0.3), 9.2);
      if (R() < 0.6) add('shopping', shopPlace(city, R, homeXZ), 10.5, 11.2);
      add('reading', home('read'), 11.5, 13);
      if (R() < 0.5) add('park', parkPlace(city, R, r), 14, 15.5);
      evening(18 + j(0.4), 22.8 + j(0.4));
    }
    return finish(out);
  }
  // the shifts (hospital, police): early 06:00–14:00, late 14:00–22:00, night 22:00–06:00, five days a week
  if (J && J.shift !== 'day') {
    const works = (d) => (weekday(city, d) + J.rota) % 7 < 5;
    if (J.shift === 'night') {
      if (works(dayIdx - 1)) {
        add('work', jobPlace(city, J, J.k), 0, 6);
        add('sleep', home('sleep'), 6.6, 14 + j(0.5));
      } else add('sleep', home('sleep'), 0, 9 + j(0.6));
      add('breakfast', home('meal'), 14.3, 14.9);
      if (R() < 0.5) add('shopping', shopPlace(city, R, homeXZ), 15.6, 16.2);
      if (R() < 0.4) add('park', parkPlace(city, R, r), 16.5, 17.5);
      if (works(dayIdx)) {
        add('cook', home('cook'), 18.5, 18.9);
        add('dinner', home('meal'), 18.9, 19.5);
        add('tv', home('tv'), 19.5, 21.3 - travel(jobPlace(city, J, J.k)));
        add('work', jobPlace(city, J, J.k), 22, 24);
      } else evening(18.5, 23 + j(0.5));
      return finish(out);
    }
    const early = J.shift === 'early';
    const start = early ? 6 : 14, end = early ? 14 : 22;
    const wp = jobPlace(city, J, J.k);
    if (works(dayIdx)) {
      const wake = early ? 4.9 : 8.5 + j(0.5);
      add('sleep', home('sleep'), 0, wake);
      add('cook', home('cook'), wake, wake + 0.2);
      add('breakfast', home('meal'), wake + 0.2, early ? start - 0.25 - travel(wp) : wake + 0.8);
      if (!early) {
        add('reading', home('read'), wake + 0.8, 11.5);
        add('lunch', home('meal'), 12, start - 0.25 - travel(wp));
      }
      add('work', wp, start, end);
      if (early) {
        if (R() < 0.5) add('shopping', shopPlace(city, R, wp.p), end + 0.3, end + 0.8);
        add('nap', home('tv'), 15.5, 17.5);
        evening(18.3 + j(0.3), 22 + j(0.3));
      } else {
        add('tv', home('tv'), 22.6, 23.6);
        add('sleep', home('sleep'), 23.6, 24);
      }
      return finish(out);
    }
    // (a day off)
    add('sleep', home('sleep'), 0, 8.5 + j(0.7));
    return dayOff(city, r, R, out, add, evening, homeXZ, home, j);
  }
  // children: school days
  if (r.age === 'child') {
    if (!weekend && r.school) {
      add('sleep', home('sleep'), 0, 7 + j(0.2));
      add('breakfast', home('meal'), 7.3, 8.05);
      add('school', schoolPlace(city, r), 8.4, 15.25);
      if (R() < 0.3) add('park', parkPlace(city, R, r), 15.6, 16.6);
      add('tv', home('tv'), 16.8, 18.2);
      add('dinner', home('meal'), 18.4, 19);
      add('reading', home('read'), 19, 20.3 + j(0.3));
      add('sleep', home('sleep'), 20.6 + j(0.3), 24);
      return finish(out);
    }
    add('sleep', home('sleep'), 0, 8.5 + j(0.5));
    add('breakfast', home('meal'), 8.8, 9.4);
    add('tv', home('tv'), 9.4, 11);
    if (R() < 0.6) add('park', parkPlace(city, R, r), 11.2, 12.6);
    add('lunch', home('meal'), 12.9, 13.4);
    add('reading', home('read'), 13.4, 15.5);
    if (R() < 0.4) add('park', parkPlace(city, R, r), 15.8, 17);
    add('dinner', home('meal'), 18.3, 19);
    add('tv', home('tv'), 19, 21);
    add('sleep', home('sleep'), 21.3, 24);
    return finish(out);
  }
  // the day workers (an office, a shop, a school): the shops six days a week
  const works = J && (J.kind === 'shop' ? dow !== 0 : !weekend);
  if (works && J.away && city.station) {
    // (a job in the other city: by train there and back; the trip's time from the timetable's run and the walks)
    const wp = { kind: 'away', p: city.station.p.slice(), yaw: 0, anim: 'idle', city: J.away };
    const start = 8.5 + j(0.5), end = start + 8.5 + j(0.4);
    const go = start - travel(wp) - 0.55;
    add('sleep', home('sleep'), 0, go - 1.1 + j(0.15));
    add('cook', home('cook'), go - 1.0, go - 0.75);
    add('breakfast', home('meal'), go - 0.75, go);
    add('work', wp, go, end);
    evening(Math.max(end + 0.8, 18.2) + j(0.2), 22.6 + j(0.5));
    return finish(out);
  }
  if (works) {
    const wp = jobPlace(city, J, J.k);
    const start = J.kind === 'teacher' ? 8 : J.kind === 'shop' ? 8.75 : 8.5 + j(0.5);
    const end = J.kind === 'teacher' ? 16 : J.kind === 'shop' ? 18 : start + 8.5 + j(0.4);
    const go = start - travel(wp) - 0.1;
    add('sleep', home('sleep'), 0, go - 1.1 + j(0.15));
    add('cook', home('cook'), go - 1.0, go - 0.75);
    add('breakfast', home('meal'), go - 0.75, go);
    add('work', wp, start, 12 + j(0.4));
    const lunchOut = R() < 0.35 && city.shops.length;
    const l0 = out.at(-1).to / 3600 - dayIdx * 24;
    if (lunchOut) {
      add('lunch', shopPlace(city, R, wp.p, true), l0 + 0.08, l0 + 0.6);
      add('work', wp, l0 + 0.7, end);
    } else {
      add('lunch', { ...wp, anim: 'sitChair' }, l0, l0 + 0.5);
      add('work', wp, l0 + 0.5, end);
    }
    let t = end;
    if (R() < 0.4) {
      add('shopping', shopPlace(city, R, wp.p), t + 0.25, t + 0.6);
      t += 0.6;
    } else if (R() < 0.2) {
      add(R() < 0.5 ? 'park' : 'café', R() < 0.5 ? parkPlace(city, R, r) : shopPlace(city, R, wp.p, true), t + 0.3, t + 1.3);
      t += 1.3;
    }
    evening(Math.max(t + 0.3, 18.2) + j(0.2), 22.6 + j(0.5));
    return finish(out);
  }
  // the weekend, the retired, those without work
  add('sleep', home('sleep'), 0, (r.age === 'senior' ? 7 : 8.7) + j(0.6));
  return dayOff(city, r, R, out, add, evening, homeXZ, home, j);
}

function dayOff(city, r, R, out, add, evening, homeXZ, home, j) {
  const t = out.at(-1).to / 3600 - Math.floor(out.at(-1).to / DAY) * 24;
  add('cook', home('cook'), t, t + 0.25);
  add('breakfast', home('meal'), t + 0.25, t + 0.8);
  let h = Math.max(t + 1, 9.5);
  const a = R();
  // (a dog owner's morning: a walk in the park with it, FEAT-481)
  if (a < 0.45 || r.dog) add('park', parkPlace(city, R, r), h, h + 1.2 + j(0.3));
  else if (a < 0.7) add('café', shopPlace(city, R, homeXZ, true), h, h + 0.9);
  else add('reading', home('read'), h, h + 1.5);
  h = Math.max(h + 1.6, 11.3);
  if (R() < 0.7) add('shopping', shopPlace(city, R, homeXZ), h, h + 0.5);
  add('lunch', home('meal'), 12.8 + j(0.2), 13.5);
  add(r.age === 'senior' ? 'nap' : 'tv', home('tv'), 13.5, 15 + j(0.3));
  if (R() < 0.5) add(R() < 0.6 ? 'park' : 'café', R() < 0.6 ? parkPlace(city, R, r) : shopPlace(city, R, homeXZ, true), 15.6, 17 + j(0.3));
  evening(18 + j(0.4), (r.age === 'senior' ? 22 : 23.2) + j(0.5));
  return finish(out);
}

function finish(out) {
  // (in time order, none shorter than a minute; the day's last to midnight)
  for (let k = 1; k < out.length; k++) if (out[k].from < out[k - 1].from + 60) out[k].from = out[k - 1].from + 60;
  for (let k = 0; k + 1 < out.length; k++) out[k].to = Math.max(out[k].from + 60, Math.min(out[k].to, out[k + 1].from));
  return out;
}

/** The activity of the plan at (or next after) clock second t, the plan made as far as it needs. */
function activityAt(city, r, t) {
  const d = Math.floor(t / DAY);
  // (the clock set back days, before the plan's first: made again from then, else everyone keeps the first of it)
  if (r.plan.length && r.plan[0].from > t) {
    r.plan = [];
    r.planDay = d - 2;
  }
  if (r.planDay < d + 1) {
    // (from yesterday on: a night shift's work runs over midnight)
    const from = Math.max(r.planDay + 1, d - 1);
    for (let k = from; k <= d + 1; k++) r.plan.push(...dayPlan(city, r, k));
    r.planDay = d + 1;
    r.plan = r.plan.filter((a) => a.to > t - DAY);
  }
  for (const a of r.plan) if (a.to > t) return a;
  return r.plan.at(-1);
}

/** The plans made ahead, a few residents a step (not all at midnight): two days ahead. */
function planAhead(city, t, n = 6) {
  const R = city.residents;
  if (!R.length) return;
  const d = Math.floor(t / DAY);
  for (let k = 0; k < n; k++) {
    const r = R[(city.planI = ((city.planI ?? 0) + 1) % R.length)];
    if (r.planDay >= 0 && r.planDay < d + 2) {
      r.plan.push(...dayPlan(city, r, ++r.planDay));
      if (r.plan.length > 40) r.plan = r.plan.filter((a) => a.to > t - DAY / 2);
    }
  }
}

/* ------------------------------------------------------------------ ways */

const samePlace = (a, b) => (a.kind === 'away' && b.kind === 'away') || (a.kind === 'in' && b.kind === 'in' && a.bi === b.bi && a.room === b.room && hyp(a.p[0] - b.p[0], a.p[2] - b.p[2]) < 0.05);

/** A walk along points [[x, y, z]…] with its marks ({ i: point index, kind, … }) and outdoor stretches. */
function walkLeg(pts, marks, outs, speed, kind = 'walk') {
  const n = pts.length;
  const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), cum = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = pts[i][0];
    y[i] = pts[i][1];
    z[i] = pts[i][2];
    if (i) cum[i] = cum[i - 1] + hyp(x[i] - x[i - 1], y[i] - y[i - 1], z[i] - z[i - 1]);
  }
  return { kind, x, y, z, cum, len: cum[n - 1] || 0, marks: marks.map((m) => ({ ...m, s: cum[m.i] })), outs: outs.map(([a, b]) => [cum[a], cum[b]]), speed, s: 0, t0: 0, mi: 0 };
}
const _q = [0, 0, 0, 0];
/** The point s along a walk (out: [x, y, z, ux, uz, slope]). */
function walkAt(L, s, out) {
  const { x, y, z, cum } = L;
  const n = cum.length - 1;
  if (n <= 0) {
    out[0] = x[0];
    out[1] = y[0];
    out[2] = z[0];
    out[5] = 0;
    return out;
  }
  s = Math.max(0, Math.min(cum[n], s));
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= s) lo = m;
    else hi = m;
  }
  const d = cum[hi] - cum[lo] || 1e-9;
  const t = (s - cum[lo]) / d;
  out[0] = x[lo] + (x[hi] - x[lo]) * t;
  out[1] = y[lo] + (y[hi] - y[lo]) * t;
  out[2] = z[lo] + (z[hi] - z[lo]) * t;
  const hz = hyp(x[hi] - x[lo], z[hi] - z[lo]);
  if (hz > 1e-4) {
    out[3] = (x[hi] - x[lo]) / hz;
    out[4] = (z[hi] - z[lo]) / hz;
  }
  out[5] = (y[hi] - y[lo]) / Math.max(1e-4, hz);
  return out;
}

/** The layout's entrance (place frame + its road) nearest a point (world). */
function roadOfDoor(city, bi, x, z) {
  const b = city.layout.buildings[bi];
  const O = city.S.O;
  let best = null, bd = Infinity;
  for (const e of b.entrances ?? []) {
    const d = hyp(e.p[0] + O[0] - x, e.p[1] + O[2] - z);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best?.road ?? null;
}

/** Out of a place to the pavement: its points (from the spot, through the building's door), the door mark, the foot. */
function wayOut(city, pl, pts, marks) {
  const y = city.S.y;
  if (pl.kind === 'out') {
    const f = footOf(city.S, pl.p[0], pl.p[2]);
    pts.push(pl.p.slice(), [f.x, y, f.z]);
    return f;
  }
  const B = buildingIn(city, pl.bi);
  const E = entranceFor(B, pl.unit);
  const inside = [E.p[0] - E.n[0] * 0.8, B.y0, E.p[1] - E.n[1] * 0.8];
  for (const q of indoorWay(B, { room: pl.room, p: pl.p }, { room: E.room, p: inside })) pts.push(q);
  marks.push({ i: pts.length, kind: 'door', dir: 'out', bi: pl.bi, door: E.id });
  pts.push([E.p[0], B.y0, E.p[1]]);
  pts.push([E.p[0] + E.n[0] * 1.2, y, E.p[1] + E.n[1] * 1.2]);
  const f = footOf(city.S, E.p[0] + E.n[0] * 1.2, E.p[1] + E.n[1] * 1.2, roadOfDoor(city, pl.bi, E.p[0], E.p[1]));
  pts.push([f.x, y, f.z]);
  return f;
}
/** From the pavement into a place: the reverse. */
function wayIn(city, pl) {
  const pts = [], marks = [];
  const f = wayOut(city, pl, pts, marks);
  pts.reverse();
  const n = pts.length;
  return { f, pts, marks: marks.map((m) => ({ ...m, i: n - 1 - m.i, dir: 'in' })) };
}

/** The trip from one place to another: its legs (a walk; or a walk to the car, the drive, a walk from it). */
function tripLegs(city, r, from, to, t) {
  const S = city.S;
  // by train: to the station and away to the other city; back from it and home from the station
  if (to.kind === 'away' || from.kind === 'away') {
    const st = { kind: 'out', p: city.station.p.slice(), yaw: 0, anim: 'idle' };
    const home = city.opts.railCity;
    if (to.kind === 'away') return [walkBetween(city, r, from, st), { kind: 'train', from: home, to: to.city }];
    return [{ kind: 'train', from: from.city, to: home }, walkBetween(city, r, st, to)];
  }
  if (from.kind === 'in' && to.kind === 'in' && from.bi === to.bi) {
    const B = buildingIn(city, from.bi);
    return [walkLeg(indoorWay(B, { room: from.room, p: from.p }, { room: to.room, p: to.p }), [], [], r.speed)];
  }
  // by car: far, the car parked near, an adult who has one
  const c = r.car;
  const dist = hyp(to.p[0] - from.p[0], to.p[2] - from.p[2]);
  if (c && c.state === 'parked' && c.slot && dist > 170 + (r.seed % 7) * 25 && hyp(c.x - from.p[0], c.z - from.p[2]) < 160) {
    const dp = to.kind === 'in' ? entranceFor(buildingIn(city, to.bi), to.unit).p : [to.p[0], to.p[2]];
    const q = freeSlot(S, dp[0], dp[1], 70);
    if (q && q !== c.slot) {
      const carPl = { kind: 'out', p: [c.x, S.y, c.z] };
      const slotPl = { kind: 'out', p: [q.x, S.y, q.z] };
      const a = walkBetween(city, r, from, carPl);
      const b = walkBetween(city, r, slotPl, to);
      q.car = c; // (kept for it)
      return [a, { kind: 'drive', car: c, slot: q, t0: t }, b];
    }
  }
  const bus = byBus(city, r, from, to, dist);
  if (bus) return bus;
  return [walkBetween(city, r, from, to)];
}

/**
 * By bus, if one gets him there sooner (his liking counted): the walk to the stop, the bus (its
 * wait, the ride), the walk from the stop it lets him off at. Null: he walks.
 */
function byBus(city, r, from, to, dist) {
  if (!city.busStops?.length || dist < BUS.minDist || r.ctl) return null;
  const S = city.S, y = S.y;
  const like = (BUS.like[r.age === 'child' ? 'child' : r.age === 'senior' ? 'retired' : 'adult'] ?? 0.35) + (city.sim?.weather?.rain > 0.2 ? 0.8 : 0) + ((r.seed >>> 3) % 10) / 20;
  const walkT = (dist * 1.25) / r.speed;
  let best = null, bt = walkT * (1 + like) - 30;
  for (const A of city.busStops) {
    const da = hyp(A.foot.x - from.p[0], A.foot.z - from.p[2]);
    if (da > BUS.reach) continue;
    const c = A.bus;
    for (const B of c.stops) {
      if (B === A) continue;
      const db = hyp(B.foot.x - to.p[0], B.foot.z - to.p[2]);
      if (db > BUS.reach || db + da > dist) continue;
      const ride = (((B.at - A.at) % c.loopLen) + c.loopLen) % c.loopLen;
      if (ride > dist * 2.5 + 150) continue;
      const tt = ((da + db) * 1.25) / r.speed + Math.max(0, busEta(c, A, city.t) - (da * 1.25) / r.speed) + ride / BUS.ride + 20 * c.stops.filter((q) => q !== A && (((q.at - A.at) % c.loopLen) + c.loopLen) % c.loopLen < ride).length;
      if (tt < bt) {
        bt = tt;
        best = { A, B };
      }
    }
  }
  if (!best) return null;
  const { A, B } = best;
  const at = (st) => ({ kind: 'out', p: [st.foot.x, y, st.foot.z], yaw: 0, anim: 'idle' });
  return [walkBetween(city, r, from, at(A)), { kind: 'bus', bus: A.bus, from: A, to: B, state: 'wait', t0: 0 }, walkBetween(city, r, at(B), to)];
}
function walkBetween(city, r, from, to) {
  const pts = [], marks = [];
  const fa = wayOut(city, from, pts, marks);
  const W = wayIn(city, to);
  const pr = pedRoute(city.S, fa, W.f);
  const y = city.S.y;
  const base = pts.length;
  for (const m of pr.marks) marks.push({ i: base + m.i, kind: 'cross', node: m.node, edge: m.edge });
  for (const q of pr.pts) pts.push([q[0], y, q[1]]);
  const b0 = pts.length;
  for (const m of W.marks) marks.push({ ...m, i: b0 + m.i });
  for (const q of W.pts) pts.push(q);
  // outdoors: from the door out (or the start, out of doors) to the door in
  const first = marks.find((m) => m.kind === 'door' && m.dir === 'out');
  const last = marks.findLast((m) => m.kind === 'door' && m.dir === 'in');
  const outs = [[first ? first.i : 0, last ? last.i : pts.length - 1]];
  return walkLeg(pts, marks, outs, r.speed);
}

/* ------------------------------------------------------------------ the step */

/** Put a resident where his plan has him at clock second t (at the start; after the clock jumps). */
function resync(city, r, t) {
  if (r.dead || r.ctl) return;
  if (r.trip?.legs?.[r.trip.li]?.kind === 'drive') return; // (on the road: the traffic has him)
  const a = activityAt(city, r, t);
  dropTrip(r);
  r.cur = a;
  r.p = a.place.p.slice();
  r.yaw = a.place.yaw;
  r.anim = a.place.anim;
  r.inside = a.place.kind === 'in' || a.place.kind === 'away';
}

/** A trip given up (a flight from danger, the clock set): the bay kept for its car let go. */
function dropTrip(r) {
  for (const L of r.trip?.legs ?? []) {
    // (getting into the world's car, given up: out of it again, the car the traffic's, its bay as it was)
    const wasIn = L.kind === 'drive' && L.phase === 'getIn';
    if (L.kind === 'drive' && L.phase) endHandOver(r, L);
    if (wasIn) L.started = false;
    if (L.kind === 'drive' && !L.started && L.slot.car === L.car) L.slot.car = null;
    if (L.kind === 'bus') L.bus.riders?.delete(r);
  }
  r.inBus = null;
  r.trip = null;
}

function startTrip(city, r, to, t, o = {}) {
  dropTrip(r);
  const from = r.cur?.place ?? { kind: 'out', p: r.p.slice(), yaw: r.yaw, anim: 'idle' };
  const legs = o.legs ?? tripLegs(city, r, from, to.place, t);
  // (his dog with him on the way to a walk with it and home again, or running from danger off one: FEAT-481 world/life/dogWalkers.js)
  r.trip = { legs, li: 0, to, flee: o.flee ?? null, ...(r.dog && (from.dog || to.place?.dog) ? { dog: true } : {}) };
  r.cur = null;
  beginLeg(city, r, t);
}
function beginLeg(city, r, t) {
  const L = r.trip.legs[r.trip.li];
  if (L.kind === 'train') return beginTrain(city, r, L, t);
  if (L.kind === 'bus') {
    // (at the stop: waiting for the bus; the bus's own stop and dwell let him on: stepBus)
    L.t0 = t;
    L.state = 'wait';
    r.log.push(`${clockText(t)} at the bus stop (line ${L.bus.line})`);
    return;
  }
  if (L.kind !== 'drive') {
    L.t0 = t;
    L.s = 0;
    L.mi = 0;
    return;
  }
  // near the camera, his car within the world cars' reach: in by the world's car, step by step (FEAT-328)
  if (!L.started && getIn(city, r, L)) return;
  startDrive(city, r, L, t);
}

/** The drive: the car to its bay near where he is going (he is in it; the traffic has it, or the world's dynamics near). */
function startDrive(city, r, L, t, seated = null) {
  const c = L.car;
  L.started = true;
  r.inCar = c;
  c.log.push(`${r.name} drives`);
  driveCar(city, c, L.slot, {
    onArrive: (car, tt) => {
      if (r.trip?.legs[r.trip.li] !== L) return;
      // (there, near the camera, in the world's car: out of it step by step, FEAT-328)
      if (getOut(city, r, L)) return;
      // (not stepped out of: out of its seat at once, as before)
      const P = car.phys;
      if (P && r.rec && P.seats.some((s) => s.who === r.rec)) {
        leaveCar(P, r.rec);
        if (r.rec.inCar === P) r.rec.inCar = null;
        if (car.driver === r.rec) car.driver = null;
      }
      r.inCar = null;
      r.trip.li++;
      if (r.trip.li < r.trip.legs.length) beginLeg(city, r, tt);
    },
  });
  // (the world's car he got into: on its way, he at its wheel)
  if (c.phys) setOff(city, c, seated);
}

/*
 * Into and out of his car by the world's (FEAT-328, WP-PORTGETIN). The traffic's cars are not the world's until
 * near, and a resident used to be put in his car (and out of it) at once. Now, near the camera (a person of the
 * world) with his car within the world cars' reach, the car is handed over to the world where it stands
 * (traffic.js handOver) and he gets in by sim/occupants.js boardSequence: round it to its door, the handle, the
 * door, one leg, the seat, the other leg, the door shut (sim/carEntry.js). Then the traffic drives it (its world car
 * under the world's dynamics, kept while it pulls out near); arrived near, he gets out the same (exitSequence) and
 * walks on from where he stands; far off it is the traffic's again (syncPhysics).
 */
function canHand(city, r, c) {
  const sim = city.sim, e = r.rec;
  if (!e || e.dead || !r.near || !sim?.world || city.view || city.opts.physics === false || (city.rate ?? 1) > 1.5) return false;
  if (c.thief || c.dead || !(c.state === 'parked' || c.phys)) return false;
  const F = focusOf(city, sim);
  return !!F && hyp(c.x - F[0], c.z - F[2]) < (city.opts.physR ?? LIFE.physR);
}
function getIn(city, r, L) {
  const c = L.car;
  if (!canHand(city, r, c) || c.state !== 'parked') return false;
  const P = handOver(city, city.sim, c, 'in');
  if (!P) return false;
  if (!boardSequence(P, r.rec, 'drive')) {
    letGo(c);
    return false;
  }
  L.phase = 'getIn';
  L.rec = r.rec;
  L.started = true;
  r.inCar = c;
  r.log.push(`${clockText(city.t)} gets into his car`);
  return true;
}
function getOut(city, r, L) {
  const c = L.car, P = c.phys, e = r.rec;
  if (!P || !e || c.driver !== e || !P.seats.some((s) => s.who === e) || !canHand(city, r, c)) return false;
  handOver(city, city.sim, c, 'out');
  P.running = false;
  P.mode = 'P';
  if (!exitSequence(P, e)) {
    letGo(c);
    return false;
  }
  L.phase = 'getOut';
  L.rec = e;
  c.driver = null;
  r.log.push(`${clockText(city.t)} gets out of his car`);
  return true;
}
/** A get-in or -out given up or over: he out of its seat if he is still in it (not driving), the car let go. */
function endHandOver(r, L) {
  const e = L.rec, P = L.car.phys;
  if (e && P) {
    const B = e.boarding;
    if (B?.car === P) {
      if (P.seats[B.seat]?.coming === e) P.seats[B.seat].coming = null;
      e.boarding = null;
    }
    if (e.alighting?.car === P) e.alighting = null;
    if (P.seats.some((s) => s.who === e)) leaveCar(P, e);
    if (e.inCar === P) e.inCar = null;
    e.doorHand = e.carIK = null;
    if (P.doorOpen) for (const k of Object.keys(P.doorOpen)) P.doorOpen[k] = 0;
  }
  letGo(L.car);
  L.phase = null;
  L.rec = null;
}
/** Getting in: sim/occupants.js has him till he is seated with the door shut; then off (or, given up, into it at once as before). */
function stepGetIn(city, r, T, L, t) {
  const e = L.rec, P = L.car.phys;
  if (e && P && r.rec === e && !e.dead && e.boarding?.car === P) {
    r.inside = false;
    return;
  }
  const seated = !!(e && P && r.rec === e && !e.dead && P.seats.some((s) => s.who === e));
  if (seated) {
    L.phase = null;
    L.rec = null;
  } else endHandOver(r, L);
  startDrive(city, r, L, t, seated ? e : null);
}
/** Getting out: sim/occupants.js has him till he stands by the shut door; then he walks on from there. */
function stepGetOut(city, r, T, L, t) {
  const e = L.rec;
  if (e && r.rec === e && !e.dead && e.alighting) {
    r.inside = false;
    return;
  }
  endHandOver(r, L);
  r.inCar = null;
  T.li++;
  if (T.li >= T.legs.length) return;
  beginLeg(city, r, t);
  const N = T.legs[T.li];
  if (e && r.rec === e && (N.kind === 'walk' || N.kind === 'run')) fromHere(N, e.p);
}
/** A walk begun from p (where he stands), on to its first point: no jump to it. */
function fromHere(L, p) {
  const d = hyp(L.x[0] - p[0], L.y[0] - p[1], L.z[0] - p[2]);
  if (!(d > 1e-3)) return;
  const n = L.x.length;
  const grow = (A, v0) => {
    const B = new Float64Array(n + 1);
    B[0] = v0;
    B.set(A, 1);
    return B;
  };
  L.x = grow(L.x, p[0]);
  L.y = grow(L.y, p[1]);
  L.z = grow(L.z, p[2]);
  L.cum = grow(L.cum.map((c) => c + d), 0);
  L.len += d;
  for (const m of L.marks) {
    m.i += 1;
    m.s += d;
  }
  L.outs = L.outs.map(([a, b]) => [a === 0 ? 0 : a + d, b + d]);
}

/**
 * The train leg (src/world/transport/rail/trains.js railTrip): the railway has him from his station's entrance to
 * the other's (the platform, the train, the other station); then on (his trip's next leg, or there).
 * No railway running (a city alone): the ride as a quarter of an hour.
 */
function beginTrain(city, r, L, t) {
  L.t0 = t;
  L.s = 0;
  L.len = 0;
  L.marks = [];
  L.outs = [];
  L.started = true;
  const svc = railService();
  const next = (tt) => {
    if (r.trip?.legs[r.trip.li] !== L) return;
    L.done = tt;
    r.log.push(`${clockText(tt)} off the train at ${L.to}`);
    r.trip.li++;
    if (r.trip.li < r.trip.legs.length) beginLeg(city, r, r.near ? city.t : tt);
    else {
      r.cur = r.trip.to;
      r.trip = null;
    }
  };
  r.log.push(`${clockText(t)} by train ${L.from} → ${L.to}`);
  if (svc.t == null) {
    L.until = t + 900;
    L.next = next;
    return;
  }
  L.rider = railTrip(svc, L.from, L.to, { who: r, resident: r, onArrive: (tt) => next(Math.max(tt, city.t)) });
}

/** How far along its walk a resident is at t (the far ones: by the clock; the near ones: as they went). */
function legS(r, L, t) {
  return r.near ? L.s : Math.min(L.len, Math.max(0, (t - L.t0) * L.speed));
}

/** A resident at clock second t, dtc clock seconds since the last step. */
function stepResident(city, r, t, dtc, dt = 0) {
  if (r.dead) return;
  if (r.rec?.dead) {
    r.dead = true;
    r.log.push('dead');
    return;
  }
  if (r.ctl) return; // (the police have him: src/world/life/police.js moves him)
  if (!r.trip) {
    if (t < r.cur.to) return;
    // set off for what is next (not back into the danger while it lasts)
    let next = activityAt(city, r, t);
    if (next === r.cur) return;
    if (dangerAt(city, next.place.p, t)) {
      r.cur.to = t + 300;
      return;
    }
    if (samePlace(r.cur.place, next.place)) {
      r.cur = next;
      return;
    }
    r.log.push(`${clockText(t)} ${r.cur.kind} → ${next.kind}`);
    if (r.log.length > 40) r.log.splice(0, 10);
    startTrip(city, r, next, t);
    return;
  }
  const T = r.trip;
  const L = T.legs[T.li];
  if (L.kind === 'train') {
    // (the railway has him: out of this city's sight; on when he is off at the other end)
    r.inside = true;
    if (L.until != null && t >= L.until) L.next(t);
    else if (L.rider?.state === 'gone' && !L.done) L.rider.onArrive?.(L.rider.done ?? t);
    return;
  }
  if (L.kind === 'bus') return stepBus(city, r, T, L, t);
  if (L.kind === 'drive') {
    if (L.phase === 'getIn') return stepGetIn(city, r, T, L, t);
    if (L.phase === 'getOut') return stepGetOut(city, r, T, L, t);
    // (in the car: where it is; the car's arrival moves him on: beginLeg's onArrive)
    r.p[0] = L.car.x;
    r.p[1] = city.S.y + 0.1;
    r.p[2] = L.car.z;
    r.inside = false;
    if (L.car.state === 'parked' && L.car.slot === L.slot && r.inCar) {
      // (arrived while nobody was listening: on)
      r.inCar = null;
      T.li++;
      if (T.li < T.legs.length) beginLeg(city, r, t);
    }
    return;
  }
  // (near the camera, at a door of the world: up to it, by its handle, through, closed behind him or left; his walk on
  // from where that left him: sim/doorWalk.js, FEAT-456 WP-DOORS2)
  if (r.near && r.rec?.doorWalk) return stepResidentDoor(city, r, L, dt);
  if (r.near && residentDoorAhead(city, r, L, dtc)) return;
  if (r.near) walkNear(city, r, L, t, dtc);
  else L.s = legS(r, L, t);
  // the marks passed (the doors, logged; the crossings)
  while (L.mi < L.marks.length && L.marks[L.mi].s <= L.s) {
    const m = L.marks[L.mi++];
    if (m.kind === 'door') {
      r.log.push(`${clockText(t)} door ${m.dir} ${city.layout.buildings[m.bi]?.id ?? m.bi}`);
      // (one he walked through by its handle is as he left it)
      if (r.near && !m.through) openDoor(city, r, L, m);
    }
  }
  // (near his car, near the camera: round it to its door himself, and in by the world's car: FEAT-328)
  const N = T.legs[T.li + 1];
  if (r.near && N?.kind === 'drive' && !N.started && L.len - L.s < GET_IN.startAt && canHand(city, r, N.car) && N.car.state === 'parked') {
    T.li++;
    beginLeg(city, r, t);
    return;
  }
  if (L.s >= L.len - 1e-6) {
    T.li++;
    if (T.li < T.legs.length) {
      beginLeg(city, r, r.near ? t : L.t0 + L.len / L.speed);
      return;
    }
    // there
    r.trip = null;
    r.cur = T.to;
    r.log.push(`${clockText(t)} at ${T.to.kind}`);
  }
}

/**
 * The bus leg: waiting at the stop (standing about, a little apart from the others) until his bus
 * stands at it with a seat free, then aboard (where the bus is, out of sight in it) until it
 * stands at his stop: off, and on with his trip. Given up after BUS.giveUp s: he walks.
 */
function stepBus(city, r, T, L, t) {
  const c = L.bus;
  if (L.state === 'wait') {
    stopSpot(L.from, r, r.p, city.S.y);
    r.inside = false;
    r.waiting = true;
    if (busAtStop(c, L.from) && c.riders.size < BUS.seats) {
      L.state = 'ride';
      L.boarded = t;
      c.riders.add(r);
      r.inBus = c;
      r.waiting = false;
      r.log.push(`${clockText(t)} on the bus (line ${c.line})`);
      (city.stats.busRides = (city.stats.busRides ?? 0) + 1);
    } else if (t - L.t0 > BUS.giveUp) {
      // (no bus: on foot from the stop)
      r.log.push(`${clockText(t)} no bus: walks`);
      r.waiting = false;
      const here = { kind: 'out', p: [L.from.foot.x, city.S.y, L.from.foot.z], yaw: 0, anim: 'idle' };
      T.legs.splice(T.li, 2, walkBetween(city, r, here, T.to.place));
      beginLeg(city, r, t);
    }
    return;
  }
  // aboard
  r.p[0] = c.x;
  r.p[1] = city.S.y + 0.6;
  r.p[2] = c.z;
  r.inside = true;
  if (busAtStop(c, L.to)) {
    c.riders.delete(r);
    r.inBus = null;
    L.done = t;
    r.log.push(`${clockText(t)} off the bus`);
    (city.stats.busTrips = (city.stats.busTrips ?? 0) + 1);
    T.li++;
    if (T.li < T.legs.length) beginLeg(city, r, t);
    else {
      r.trip = null;
      r.cur = T.to;
    }
  }
}
/** Where one waits at a stop: by its post on the pavement, the waiting a little apart. */
function stopSpot(st, r, out, y) {
  const k = (r.seed ?? 0) % 7;
  const a = k * 0.9;
  out[0] = st.foot.x + Math.cos(a) * (0.6 + (k % 3) * 0.5);
  out[1] = y;
  out[2] = st.foot.z + Math.sin(a) * (0.6 + (k % 3) * 0.5);
  return out;
}

/** A near resident's walk: on at his pace, but waiting at a crossing until it is his to cross. */
function walkNear(city, r, L, t, dtc) {
  let ds = L.speed * dtc;
  r.waiting = false;
  const m = L.marks[L.mi];
  if (m?.kind === 'cross' && L.s < m.s && L.s + ds >= m.s - 0.4) {
    if (!mayCross(city, m, t)) {
      L.s = Math.max(L.s, m.s - 0.4);
      r.waiting = true;
      ds = 0;
    }
  }
  L.s = Math.min(L.len, L.s + ds);
}

/**
 * A near resident coming to a shut door of the world on his walk (its door mark within doorWalk.json residents.lead m):
 * his walk through it begun (sim/doorWalk.js, FEAT-456 WP-DOORS2; at the world's own pace only: a fast clock opens it as
 * before). → whether it has him now.
 */
function residentDoorAhead(city, r, L, dtc) {
  const sim = city.sim, w = sim?.world, e = r.rec;
  if (!e || e.dead || !w?.doors?.length || (city.rate ?? 1) > 1.5 || L.kind !== 'walk') return false;
  const m = L.marks[L.mi];
  if (m?.kind !== 'door' || m.walked || L.s + L.speed * dtc < m.s - (DOOR_WALK.residents?.lead ?? 1.4)) return false;
  m.walked = true;
  const k = worldDoorOf(city, L, m);
  const d = k >= 0 ? w.doors[k] : null;
  if (!d || d.open || d.locked) return false;
  // (his own seed: the same resident closes the same doors behind him)
  const u = (((r.seed ?? 0) * 0.6180339887 + L.mi * 0.371) % 1 + 1) % 1;
  if (!startDoorWalk(sim, e, k, { rand: () => u })) return false;
  r.doorAt = { m, k };
  r.waiting = false;
  return true;
}

/** His walk through the door on; through it: on along his walk from where it left him (the walk's nearest point past it). */
function stepResidentDoor(city, r, L, dt) {
  const e = r.rec, plan = e.doorWalk;
  const res = stepDoorWalk(city.sim, e, dt);
  e.state = 'calm';
  if (!res.done) return;
  const m = r.doorAt?.m;
  if (m) {
    m.through = true;
    L.s = Math.max(L.s, sAlong(L, fromView(city, e.p), m.i));
  }
  if (res.left && plan) (city.doorsOpened ??= []).push({ k: plan.k, until: city.t + (DOOR_WALK.residents?.closer ?? 4) });
  r.doorAt = null;
}

/** How far along walk L the point p is (its nearest point from point i0 on, the next few segments). */
function sAlong(L, p, i0 = 0) {
  const n = L.cum.length - 1;
  let best = L.cum[Math.min(n, Math.max(0, i0))], bd = Infinity;
  for (let i = Math.max(0, i0 - 1); i < Math.min(n, i0 + 6); i++) {
    const ax = L.x[i], az = L.z[i], bx = L.x[i + 1], bz = L.z[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
    const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[2] - az) * dz) / l2));
    const d = hyp(ax + dx * u - p[0], az + dz * u - p[2]) + Math.abs(L.y[i] + (L.y[i + 1] - L.y[i]) * u - p[1]) * 0.5;
    if (d < bd) {
      bd = d;
      best = L.cum[i] + (L.cum[i + 1] - L.cum[i]) * u;
    }
  }
  return best;
}

/** May one step onto this crossing now (lit: his phase; a zebra: no car coming within 3 s or in the junction)? */
function mayCross(city, m, t) {
  const S = city.S, N = S.nodes[m.node];
  if (N.ctrl === 'signal') return walkOf(S, m.node, m.edge, t);
  if (N.box > 0) return false;
  const E = S.edges[m.edge];
  for (const dir of [1, -1]) {
    const toward = (dir > 0 ? E.b : E.a) === m.node;
    for (let l = 0; l < E.perDir; l++) {
      const Lc = city.lanes.get((m.edge * 2 + (dir > 0 ? 0 : 1)) * 4 + l);
      if (!Lc) continue;
      for (const c of Lc) {
        // (a car coming up to it; or one just leaving the junction over it)
        const d = toward ? E.laneLen - c.s : c.s;
        if (d > -2 && d < Math.max(10, c.v * 3)) return false;
      }
    }
  }
  return true;
}

/** The door of the world at a walk's door mark (the nearest within 1.6 m of its point), or −1. */
function worldDoorOf(city, L, m) {
  const w = city.sim?.world;
  if (!w?.doors?.length) return -1;
  if (m.wdoorW !== w) {
    m.wdoorW = w;
    m.wdoor = -1;
    let bd = 1.6;
    const p = toView(city, [L.x[m.i], L.y[m.i], L.z[m.i]]);
    w.doors.forEach((d, k) => {
      const c = d.center;
      if (!c) return;
      const dd = hyp(c[0] - p[0], c[2] - p[2]);
      if (dd < bd && Math.abs(c[1] - p[1] - 1) < 1.6) {
        bd = dd;
        m.wdoor = k;
      }
    });
  }
  return m.wdoor;
}

/** A near resident at a door of the world: opened as he comes, closed behind him (if it was closed). */
function openDoor(city, r, L, m) {
  const sim = city.sim, w = sim?.world;
  if (worldDoorOf(city, L, m) < 0) return;
  const d = w.doors[m.wdoor];
  if (!d.open && !d.locked) {
    toggleDoor(sim, m.wdoor, true);
    (city.doorsOpened ??= []).push({ k: m.wdoor, until: city.t + 4 });
  }
}

/* ------------------------------------------------------------------ danger */

/**
 * A danger's numbers (src/files/rules/cityAlarm.json, moved from the code unchanged: WP-GROUPFLOW2) and who runs it:
 * cityAlarm.json `driver` 'graph' (the Groups editor's graph of it, ai/groupFlowPresets.js alarmFlow, or a group's copy
 * set to drive the city's dangers: its acts pick what the residents do and whom they call) or 'code' (the loop below on
 * its own). city.opts.alarmDriver overrides the file's (the tests compare the two).
 */
export const ALARM = JSON.parse(JSON.stringify(ALARM_RULES.alarm));
const alarmDriver = (city) => city.opts?.alarmDriver ?? ALARM_RULES.driver;
const SERVICES = new Set(Object.values(ALARM.services).flat());
/** The kinds of danger its graph knows as flags (cityAlarm.json reach's and services' kinds; 'other' apart). */
const ALARM_KINDS = [...new Set([...Object.keys(ALARM.reach), ...Object.keys(ALARM.services)])].filter((k) => k !== 'other');
/** Whom a call goes to, in words. */
const SERVICE_WORDS = { fire: 'fire brigade', police: 'police', ambulance: 'ambulance' };

/** Is p in reach of a danger still going on (an incident of the last ALARM.dangerFor s)? */
function dangerAt(city, p, t) {
  for (const I of city.incidents) if (t - I.t < ALARM.dangerFor && hyp(p[0] - I.p[0], p[2] - I.p[2]) < I.r) return I;
  return null;
}

/**
 * A danger at p (kind fire | explosion | gunfire | riot | hurt: someone hurt | crash: a car crash | fall: someone fell
 * from height, WP-GROUPFLOW6): the residents within its reach run (a riot: in off the street; the hurt, a crash, a fall:
 * nobody runs); onlookers a little further off stop and watch (cityAlarm.json onlookers, WP-GROUPFLOW3); the first calls
 * for help (the fire brigade, the police, an ambulance: its kind's services). o: { r, why, suspect, noCall, hurt: the
 * resident hurt there (the ambulance's crew carries him away: world/life/ambulance.js) }.
 */
export function alarm(city, kind, p, o = {}) {
  const t = city.t;
  const r0 = o.r ?? ALARM.reach[kind] ?? ALARM.reach.other;
  // (the same danger again: the one already known, kept up)
  let I = city.incidents.find((q) => q.kind === kind && hyp(q.p[0] - p[0], q.p[2] - p[2]) < ALARM.same && t - q.t < ALARM.sameFor);
  if (I) {
    I.t = t;
    I.r = Math.max(I.r, r0);
  } else {
    I = { id: (city.incN = (city.incN ?? 0) + 1), kind, p: p.slice(), r: r0, t, t0: t, called: new Set(), field: null, why: o.why ?? kind, suspect: o.suspect ?? null };
    city.incidents.push(I);
    city.events.push({ type: 'incident', kind, pos: p.slice(), t });
  }
  if (o.suspect && !I.suspect) I.suspect = o.suspect;
  if (o.hurt && !I.hurt) I.hurt = o.hurt;
  if (o.noCall) for (const s of ['fire', 'police']) I.called.add(s);
  // what they do (run; a riot: in, those right by it run) and whom they call: the graph's, or the code's own
  const how = alarmGraph(city, I, kind, o) ?? { respond: kind === 'riot' ? 'indoors' : ALARM.stay.includes(kind) ? null : 'flee', watch: ALARM.onlookers.kinds.includes(kind), services: ALARM.services[kind] ?? ALARM.services.other };
  for (const r of city.residents) {
    if (r.dead || r.ctl || (r.trip?.flee && t - r.trip.fleeT < ALARM.refleeAfter)) continue;
    if (r.trip?.legs[r.trip.li]?.kind === 'drive' || r.inBus) continue; // (driving, or on a bus: on, away)
    const q = posNow(city, r, t);
    const d = hyp(q[0] - p[0], q[2] - p[2]);
    if (d > I.r) {
      // (onlookers: a little further off, out of doors, some stop and watch)
      if (how.watch && d <= I.r + ALARM.onlookers.beyond) onlooker(city, r, I, t, q);
      continue;
    }
    // (a riot: those right by it run; the others out of doors go in, those in stay in)
    if (how.respond === 'indoors') {
      if (r.inside) continue;
      if (d > ALARM.riotRun) {
        if (!r.shelterFrom || r.shelterFrom !== I.id) goIndoors(city, r, I, t);
      } else flee(city, r, I, t);
    } else if (how.respond === 'flee') flee(city, r, I, t);
    else if (how.watch) onlooker(city, r, I, t, q);
    for (const service of how.services) {
      if (I.called.has(service)) continue;
      I.called.add(service);
      call(city, r, service, I);
    }
  }
  return I;
}

/**
 * The graph of a danger (cityAlarm.json driver 'graph'): its run on the incident (I.flow), stepped with this alarm
 * (a 'danger' event; its kind as flags: fire, explosion, gunfire, riot, hurt, other (a kind cityAlarm.json's services
 * do not name), noCall), and what its acts that fired ask: respond 'flee' (a flee act), 'indoors' (a move act: in off
 * the street, those within riotRun m running) or null; watch: an order 'watch' (onlookers stop and watch,
 * WP-GROUPFLOW3); services: its call acts' groups ('fire', 'police', 'ambulance'), in order. null: the code runs it
 * (driver 'code').
 */
function alarmGraph(city, I, kind, o) {
  if (alarmDriver(city) !== 'graph') return null;
  if (!I.flow) {
    I.flow = newFlowRun(cityFlow('alarm'), { seed: I.id });
    I.flowT = city.t;
  }
  const F = I.flow;
  for (const k of ALARM_KINDS) F.flags[k] = kind === k;
  F.flags.other = !ALARM.services[kind];
  if (o.noCall) I.noCall = true;
  F.flags.noCall = !!I.noCall;
  const did = stepIncident(city, I, [{ type: 'danger', kind, why: I.why, pos: I.p.slice() }]);
  const services = [];
  // (whom the city can call: the services cityAlarm.json names: the fire brigade, the police, an ambulance)
  for (const a of did) if (a.call !== undefined && SERVICES.has(String(a.call)) && !services.includes(String(a.call))) services.push(String(a.call));
  return { respond: did.some((a) => a.move !== undefined) ? 'indoors' : did.some((a) => a.flee !== undefined) ? 'flee' : null, watch: did.some((a) => a.order === 'watch'), services };
}
/** A danger's graph on to the city's clock (the calls made since, as 'called' events; 'quiet' once nothing is seen of it for dangerFor s): the acts that fired. */
function stepIncident(city, I, events = []) {
  const F = I.flow;
  const dt = Math.max(0, city.t - (I.flowT ?? city.t));
  I.flowT = city.t;
  F.flags.quiet = city.t - I.t >= ALARM.dangerFor;
  const evs = [...(I.flowEvents ?? []), ...events];
  I.flowEvents = [];
  const ctx = { name: 'alarm', members: () => [], events: () => evs, share: () => 0, centre: [I.p[0], I.p[1], I.p[2]], threat: [I.p[0], I.p[2]] };
  return stepFlowSettled(F, dt, ctx).did;
}
/** The dangers' graphs on with the clock (their 'over' once quiet), until a minute past it (a city step). */
function stepIncidents(city) {
  for (const I of city.incidents) {
    if (!I.flow || I.flowDone) continue;
    stepIncident(city, I);
    if (city.t - I.t > ALARM.dangerFor + 60) I.flowDone = true;
  }
}

/** A resident calls the fire brigade, the police or an ambulance (world.events) and they come. */
function call(city, r, service, I) {
  const w = city.sim?.world;
  I.callN = (I.callN ?? 0) + 1;
  if (I.flow) (I.flowEvents ??= []).push({ type: 'called', service });
  // (the police: their dispatch, src/world/life/police.js: the nearest free patrol car)
  if (service === 'police' && city.police) {
    const crime = I.kind === 'riot' ? 'riot' : I.why === 'gunfire' ? 'shooting' : I.kind;
    I.policeCrime = policeCall(city, { crime, at: I.p, by: r, suspect: I.suspect ?? null, why: I.why });
    r.log.push(`${clockText(city.t)} called the police`);
    return;
  }
  const name = `${r.name} calls the ${SERVICE_WORDS[service] ?? service}: ${I.why === 'gunfire' ? 'shots fired' : I.kind === 'hurt' ? 'someone hurt' : I.kind} near ${I.p[0].toFixed(0)}, ${I.p[2].toFixed(0)}`;
  const ev = { type: 'call', service, pos: I.p.slice(), time: w?.time ?? 0, name, by: r.id };
  w?.events?.push(ev);
  city.events.push(ev);
  r.log.push(`${clockText(city.t)} called the ${service}`);
  if (city.opts.dispatch !== false) I[service + 'Car'] = dispatch(city, service, I.p);
  // (WP-GROUPFLOW6: the ambulance's crew there carries the hurt to it and takes him to the hospital)
  if (service === 'ambulance' && I.ambulanceCar) startAmbulance(city, I, I.ambulanceCar);
  // (WP-RESCUEGEAR: the fire engine's crew couples a hose to the hydrant it stopped by and puts the fire out)
  if (service === 'fire' && I.fireCar) startFireCrew(city, I, I.fireCar);
}

/**
 * A car crash a danger (WP-GROUPFLOW6; cityAlarm.json crash): a world 'crash' event (sim/occupants.js: a car under the
 * world's dynamics, its crash pulse at least crash.dv m/s). The city's car there (within crash.near m) hit hard
 * (crash.hurtDv): its driver, a resident, out of it and down beside his door (hurt), the wreck left where it stands,
 * towed away after crash.tow s. Onlookers, an ambulance and the police (cityAlarm.json services.crash).
 */
function crashDanger(city, ev) {
  const C = ALARM.crash;
  if (!((ev.dv ?? 0) >= C.dv)) return null;
  const p = fromView(city, ev.pos);
  let car = null, bd = C.near;
  for (const c of city.cars) {
    const d = hyp(c.x - p[0], c.z - p[2]);
    if (d < bd) {
      bd = d;
      car = c;
    }
  }
  const r = car && ev.dv >= C.hurtDv ? city.residents.find((q) => q.inCar === car && !q.dead && !q.ctl) : null;
  if (r) {
    // (out of the world's car's seat first, as at the end of his drive)
    const P = car.phys;
    if (P && r.rec && P.seats?.some((s) => s.who === r.rec)) {
      leaveCar(P, r.rec);
      if (r.rec.inCar === P) r.rec.inCar = null;
      if (car.driver === r.rec) car.driver = null;
    }
    if (car.state === 'drive') {
      car.state = 'stop';
      car.wait = Infinity;
      car.v = 0;
      car.onArrive = null;
    }
    car.towAt = city.t + C.tow;
    hurtResident(city, r, { p: [car.x + Math.cos(car.yaw) * C.door, p[1], car.z - Math.sin(car.yaw) * C.door], why: 'a car crash' });
  }
  return alarm(city, 'crash', p, { why: `${ev.name ?? 'a car'} crashed`, hurt: r ?? null });
}

/** Is a world event a fall from height (cityAlarm.json fall: a landing at fall.speed m/s or more; a rope's fall, thrown off)? */
const isFall = (ev) => (ev.type === 'impact' && ev.kind === 'landing' && (ev.speed ?? 0) >= ALARM.fall.speed) || ALARM.fall.events.includes(ev.type);
/**
 * Someone fell (WP-GROUPFLOW6): a resident there (within fall.near m, a person of the world) down, hurt; you, when you are
 * there (the landing yours: nobody else hurt); onlookers, an ambulance. You badly hurt (FEAT-471: your health at most
 * ambulance.player.badly, or not known): down where you fell till the crew carry you on the stretcher to the ambulance and
 * treat you there (world/life/ambulance.js hurtPlayer); else they treat you on the spot.
 */
function fallDanger(city, sim, ev) {
  const p = fromView(city, ev.pos);
  const me = sim?.ai?.player?.p;
  const mine = me && hyp(me[0] - ev.pos[0], me[2] - ev.pos[2]) < ALARM.fall.near;
  let r = null, bd = ALARM.fall.near;
  if (!mine) for (const q of city.residents) {
    if (!q.near || q.dead || q.ctl) continue;
    const d = hyp(q.p[0] - p[0], q.p[2] - p[2]);
    if (d < bd) {
      bd = d;
      r = q;
    }
  }
  if (r) hurtResident(city, r, { why: 'a fall' });
  let hurt = r;
  if (mine) {
    const H = sim.ai.player.health;
    if ((H == null || H <= ALARM.ambulance.player.badly) && !city.playerHurt) {
      const me = fromView(city, sim.ai.player.p);
      hurtPlayer(city, { p: [me[0], city.S.y, me[2]], yaw: (sim.ai.player.faceYaw ?? 0) - (city.view?.yaw ?? 0), why: ev.name ?? 'a fall' });
      hurt = 'player';
    }
  }
  return alarm(city, 'fall', p, { why: ev.name ?? 'a fall', hurt });
}

/** Run from danger I: out of the building he is in, along the pavements to safety; then wait there. */
function flee(city, r, I, t) {
  const S = city.S, y = S.y;
  I.field ??= fleeField(S, I.p, I.r + ALARM.fieldPad);
  const F = I.field;
  const pts = [], marks = [];
  const here = posNow(city, r, t);
  if (r.inside) {
    // out by the nearest door: from the activity's spot, or back along the way he was walking
    let pl = r.cur?.place;
    if (!pl && r.trip) {
      const L = r.trip.legs[r.trip.li];
      const ms = L.marks?.filter((m) => m.kind === 'door') ?? [];
      const m = ms.sort((a, b) => Math.abs(a.s - L.s) - Math.abs(b.s - L.s))[0];
      if (m) {
        const dir = m.s >= L.s ? 1 : -1;
        const q = [0, 0, 0, 0, 0, 0];
        for (let s = L.s; dir > 0 ? s < m.s + 2.5 : s > m.s - 2.5; s += dir * 1.0) pts.push(walkAt(L, s, q).slice(0, 3));
        marks.push({ i: Math.max(0, pts.length - 3), kind: 'door', dir: 'out', bi: m.bi });
        pl = null;
      }
    }
    if (pl?.kind === 'in') wayOut(city, pl, pts, marks);
  }
  if (!pts.length) pts.push(here.slice());
  const last = pts.at(-1);
  // the pavement point to start from: near, and not the way of the danger
  let k0 = -1, best = Infinity;
  for (const [k, d] of pedNear(S, last[0], last[2], 60)) {
    const c = d + F.dist[k];
    if (c < best) {
      best = c;
      k0 = k;
    }
  }
  const o0 = pts.length - 1;
  if (k0 >= 0) {
    for (let k = k0, n = 0; k >= 0 && n < 400; k = F.next[k], n++) {
      const L = F.via[k];
      pts.push([S.ped.x[k], y, S.ped.z[k]]);
      if (F.next[k] >= 0 && L?.via) for (const v of L.via) pts.push([v[0], y, v[1]]);
      if (F.dist[k] === 0) break;
    }
  }
  const leg = walkLeg(pts, marks, [[o0, pts.length - 1]], LIFE.run, 'run');
  const end = pts.at(-1);
  const shelter = {
    kind: 'shelter',
    place: { kind: 'out', p: [end[0] + (city.rand() - 0.5) * 3, y, end[2] + (city.rand() - 0.5) * 3], yaw: Math.atan2(I.p[0] - end[0], I.p[2] - end[2]), anim: 'idle' },
    from: t, to: t + ALARM.shelter[0] + city.rand() * ALARM.shelter[1],
  };
  const fromPl = { kind: 'out', p: here };
  r.cur = { kind: 'fleeing', place: fromPl, from: t, to: t };
  startTrip(city, r, shelter, t, { legs: [leg], flee: I.id });
  r.trip.fleeT = t;
  // (the near ones: on from where they are)
  if (r.near) leg.s = 0;
  r.log.push(`${clockText(t)} flees the ${I.kind}`);
}

/**
 * An onlooker (WP-GROUPFLOW3; cityAlarm.json onlookers): out of doors, not watching this one already, cityAlarm.json's
 * share of them gather round the danger (FEAT-471, WP-CITYRESCUE, the user's answer 845): each walks to a spot of a
 * loose ring round it (ringSpot), turned to it, and watches a while (an activity 'watching': watch [s, s more], so they
 * drift off one by one), then on with his day.
 */
function onlooker(city, r, I, t, here) {
  const O = ALARM.onlookers;
  if (r.inside || r.watching === I.id || r.trip?.flee) return;
  if (city.rand() >= O.share) return;
  r.watching = I.id;
  const q = ringSpot(city, I, here);
  const yaw = Math.atan2(I.p[0] - q[0], I.p[2] - q[2]);
  const place = { kind: 'out', p: q, yaw, anim: 'idle' };
  const act = { kind: 'watching', place, from: t, to: t + O.watch[0] + city.rand() * O.watch[1] };
  // (on foot from where he is: no car, no bus for a few dozen metres)
  if (r.trip) r.cur = { kind: 'walking', place: { kind: 'out', p: here.slice(), yaw: r.yaw, anim: 'idle' }, from: t, to: t };
  const from = r.cur?.place ?? { kind: 'out', p: here.slice(), yaw: r.yaw, anim: 'idle' };
  startTrip(city, r, act, t, { legs: [walkBetween(city, r, from, place)] });
  r.log.push(`${clockText(t)} gathers to watch (${I.why ?? I.kind})`);
}

/**
 * A spot of the loose ring of onlookers round danger I for one who comes from `here` (cityAlarm.json onlookers.ring):
 * someone hurt, a crash, a fall (the kinds nobody runs from) ring.near [m, m more] round it, the others ring.pad m past
 * its reach; on his side of it (turned up to ring.jitter rad), ring.gap m from the others' (turned along the ring, ring.tries
 * times at most). The spots taken: I.ring. Returns [x, y, z].
 */
function ringSpot(city, I, here) {
  const G = ALARM.onlookers.ring;
  const close = ALARM.stay.includes(I.kind);
  const R = (close ? G.near[0] : I.r + G.pad) + city.rand() * G.near[1];
  const a0 = Math.atan2(here[0] - I.p[0], here[2] - I.p[2]) + (city.rand() * 2 - 1) * G.jitter;
  const taken = (I.ring ??= []);
  const step = G.gap / Math.max(R, 1e-3);
  let q = null;
  for (let k = 0; k < G.tries; k++) {
    // (0, +1, −1, +2, −2 … steps of gap along the ring)
    const a = a0 + step * Math.ceil(k / 2) * (k % 2 ? 1 : -1);
    q = [I.p[0] + Math.sin(a) * R, I.p[2] + Math.cos(a) * R];
    if (!taken.some((s) => hyp(s[0] - q[0], s[1] - q[1]) < G.gap)) break;
  }
  taken.push(q);
  return [q[0], city.S.y, q[1]];
}

/** In off the street (a riot near): home if it is near, else the nearest shop; a while there. */
function goIndoors(city, r, I, t) {
  const here = posNow(city, r, t).slice();
  const home = homePlace(city, r, 'tv');
  const pl = hyp(home.p[0] - here[0], home.p[2] - here[2]) < ALARM.homeNear ? home : shopPlace(city, city.rand, here) ?? home;
  r.shelterFrom = I.id;
  if (r.trip || !r.cur) r.cur = { kind: 'walking', place: { kind: 'out', p: here, yaw: r.yaw, anim: 'idle' }, from: t, to: t };
  startTrip(city, r, { kind: 'indoors', place: pl, from: t, to: t + ALARM.indoors[0] + city.rand() * ALARM.indoors[1] }, t);
  r.log.push(`${clockText(t)} goes indoors (${I.kind})`);
}

/* ------------------------------------------------------------------ for the police and the riots */

/** A resident sent off to a place (an activity of `kind` there for `dur` clock s, then his plan again). */
export function sendResident(city, r, place, kind, dur, o = {}) {
  const t = city.t;
  const here = posNow(city, r, t).slice();
  if (r.trip) r.cur = { kind: 'walking', place: { kind: 'out', p: here, yaw: r.yaw, anim: 'idle' }, from: t, to: t };
  const act = { kind, place, from: t, to: t + dur, ...o };
  startTrip(city, r, act, t);
  return act;
}
/** A resident runs from p (along the pavements, away: as from a danger, without one). */
export function runFrom(city, r, p, rr = 40) {
  const I = { id: `run${(city.runN = (city.runN ?? 0) + 1)}`, kind: 'crime', p: p.slice(), r: rr, field: null };
  flee(city, r, I, city.t);
}
/**
 * A resident taken off his plan (the police have hold of him: `kind` 'questioned', 'arrested',
 * 'custody', ...): where he is now, his place theirs to move (r.cur.place: p, yaw, anim, kind).
 */
export function holdResident(city, r, kind, anim = 'idle') {
  const t = city.t;
  const p = posNow(city, r, t).slice();
  dropTrip(r);
  r.inCar = null;
  r.ctl = kind;
  r.cur = { kind, place: { kind: 'out', p, yaw: r.yaw, anim }, from: t, to: Infinity };
  r.inside = false;
  r.log.push(`${clockText(t)} ${kind}`);
  return r.cur.place;
}
/** A resident the police (or anyone) had hold of let go: where his plan has him now. */
export function releaseResident(city, r) {
  r.ctl = null;
  dropTrip(r);
  r.cur = null;
  resync(city, r, city.t);
}
/** His home's spot for what (sleep, tv, meal, ...): { kind: 'in', bi, unit, room, p, yaw, anim }. */
export const homeSpotOf = (city, r, what = 'tv') => homePlace(city, r, what);
/** A shop near p (one of the nearest few): its place inside. */
export const shopNear = (city, p, cafe = false) => shopPlace(city, city.rand, p, cafe);

/** The dangers the world shows: blasts and fires in its events, gunfire in its noises, burning voxels, a hot smoky spot by a near resident. */
function senseDangers(city, sim, dtSim) {
  const w = sim?.world;
  if (!w) return;
  for (const ev of cursor(city, 'dangers', { from: 'now' }).read(w)) {
    if (!ev?.pos) continue;
    if (ev.type === 'explosion') alarm(city, 'explosion', fromView(city, ev.pos), { why: ev.name ?? 'explosion' });
    else if (ev.type === 'ignition' || ev.type === 'fire') alarm(city, 'fire', fromView(city, ev.pos), { why: 'fire' });
    // (WP-GROUPFLOW6: a car crash, a fall from height)
    else if (ev.type === 'crash') crashDanger(city, ev);
    else if (isFall(ev)) fallDanger(city, sim, ev);
  }
  if ((w.noises?.length ?? 0) < city.noiseSeen) city.noiseSeen = 0;
  for (; city.noiseSeen < (w.noises?.length ?? 0); city.noiseSeen++) {
    const n = w.noises[city.noiseSeen];
    if (!n?.p) continue;
    // (a 'gunshot' is yours: sim/wounds.js shoot; a soldier's is 'enemy')
    if (n.kind === 'gunshot' || n.kind === 'enemy' || n.kind === 'explosion' || n.kind === 'flashbang')
      alarm(city, n.kind === 'explosion' ? 'explosion' : 'gunfire', fromView(city, n.p), { r: Math.min(130, Math.max(40, n.loud ?? 100)), why: 'gunfire', suspect: n.kind === 'gunshot' || (n.source && n.source === sim.ai?.player) ? 'player' : null });
  }
  // burning voxels (a slice of the solids each step; the fires found once round)
  if (w.solids && w.flags && (sim.stats?.burning ?? 0) > 0) {
    const F = (city.fireScan ??= { i: 0, bins: new Map() });
    const n = w.solidCount ?? w.solids.length;
    const end = Math.min(n, F.i + 60000);
    const nx = w.nx, nxy = w.nx * w.ny, h = w.h;
    for (let k = F.i; k < end; k++) {
      const i = w.solids[k];
      if (!(w.flags[i] & F_BURNING)) continue;
      const x = (i % nx) * h, z = Math.floor(i / nxy) * h, y = Math.floor((i % nxy) / nx) * h;
      const key = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
      const B = F.bins.get(key) ?? { n: 0, p: [x, y, z] };
      B.n++;
      F.bins.set(key, B);
    }
    F.i = end;
    if (F.i >= n) {
      for (const B of F.bins.values()) if (B.n >= 4) alarm(city, 'fire', fromView(city, B.p), { why: 'fire' });
      F.i = 0;
      F.bins.clear();
    }
  }
  // the near ones: heat and smoke where they are
  city.hazT = (city.hazT ?? 0) + dtSim;
  if (city.hazT > 0.5 && sim.ai?.hazard && w.airT) {
    city.hazT = 0;
    for (const r of city.residents) {
      if (!r.near || r.dead || r.trip?.flee) continue;
      let hz = 0;
      try {
        const q = r.rec?.p ?? toView(city, r.p);
        hz = sim.ai.hazard(q[0], q[1], q[2]);
      } catch {
        hz = 0;
      }
      if (hz > 1.2) alarm(city, 'fire', r.p, { r: 30, why: 'fire' });
    }
  }
}

/* ------------------------------------------------------------------ level of detail */

/** Where a resident is at t (into r.p, r.yaw, r.inside; r.anim). */
export function posNow(city, r, t = city.t) {
  if (r.dead && r.rec) return r.rec.p;
  if (!r.trip) {
    const pl = r.cur.place;
    // (walking or running a park's round, playing: along it from when he began; FEAT-479)
    if (pl.loop) {
      loopAt(r, pl, t);
      r.anim = pl.anim;
      r.inside = false;
      return r.p;
    }
    r.p[0] = pl.p[0];
    r.p[1] = pl.p[1];
    r.p[2] = pl.p[2];
    r.yaw = pl.yaw;
    r.anim = pl.anim;
    r.inside = pl.kind === 'in' || pl.kind === 'away';
    return r.p;
  }
  const L = r.trip.legs[r.trip.li];
  if (L.kind === 'train') {
    // (by train: at the station, as far as this city knows; out of its sight)
    r.p[0] = city.station.p[0];
    r.p[1] = city.station.p[1];
    r.p[2] = city.station.p[2];
    r.anim = 'idle';
    r.inside = true;
    return r.p;
  }
  if (L.kind === 'drive') {
    // (getting in or out by the world's car: where sim/occupants.js has him, FEAT-328)
    const e = r.rec;
    if (L.phase && e && e === L.rec) {
      r.p[0] = e.p[0];
      r.p[1] = e.p[1];
      r.p[2] = e.p[2];
      r.yaw = e.yaw;
      r.anim = e.anim;
      r.inside = false;
      return r.p;
    }
    r.p[0] = L.car.x;
    r.p[1] = city.S.y + 0.1;
    r.p[2] = L.car.z;
    r.yaw = L.car.yaw + Math.PI / 2;
    r.anim = 'carDrive';
    // (at the wheel of a world car: seen in it; of the traffic's: out of sight)
    r.inside = !L.car.phys;
    return r.p;
  }
  if (L.kind === 'bus') {
    if (L.state === 'ride') {
      // (aboard: in it, out of sight)
      r.p[0] = L.bus.x;
      r.p[1] = city.S.y + 0.6;
      r.p[2] = L.bus.z;
      r.anim = 'sitChair';
      r.inside = true;
    } else {
      // (at the stop, facing the road)
      stopSpot(L.from, r, r.p, city.S.y);
      r.yaw = Math.atan2(L.from.x - L.from.foot.x, L.from.z - L.from.foot.z);
      r.anim = 'idle';
      r.waiting = true;
      r.inside = false;
    }
    return r.p;
  }
  const s = legS(r, L, t);
  walkAt(L, s, _w);
  r.p[0] = _w[0];
  r.p[1] = _w[1];
  r.p[2] = _w[2];
  r.yaw = Math.atan2(_w[3], _w[4]);
  r.slope = _w[5];
  r.inside = !L.outs.some(([a, b]) => s >= a && s <= b);
  r.anim = r.waiting ? 'idle' : L.kind === 'run' ? 'run' : _w[5] > 0.3 ? 'stairsUp' : _w[5] < -0.3 ? 'stairsDown' : 'walk';
  return r.p;
}
const _w = [0, 0, 0, 0, 1, 0];

/** The focus of the detail: the player (walking), else the city's own (the camera: render/cityLife.js sets it). */
function focusOf(city, sim) {
  const pl = sim?.ai?.player?.p;
  return pl ?? city.focus ?? null;
}

function lod(city, sim, t) {
  const w = sim?.world;
  const F = focusOf(city, sim);
  const near = [];
  const V = city.view;
  for (const r of city.residents) {
    posNow(city, r, t);
    if (!F || r.dead) continue;
    // (in the city's place: those out of doors, the buildings there shells; inside a building: those in it)
    if (V ? !V.has(r) : r.inside) continue;
    const q = toView(city, r.p);
    const d = hyp(q[0] - F[0], q[2] - F[2]) + Math.abs(q[1] - F[1]) * 2;
    if (d < (r.near ? LIFE.nearR + 8 : LIFE.nearR)) near.push([d, r]);
  }
  near.sort((a, b) => a[0] - b[0]);
  const want = new Set(near.slice(0, city.opts.maxNear ?? Math.round(LIFE.maxNear * QUALITY.crowdNear)).map((q) => q[1]));
  for (const r of city.residents) {
    if (r.dead) continue;
    if (r.near && !want.has(r)) toFar(city, r, t, w);
    else if (!r.near && want.has(r)) toNear(city, r, t, w);
  }
  city.stats.near = want.size;
}

function toNear(city, r, t, w) {
  const L = r.trip?.legs[r.trip.li];
  if (L?.kind === 'walk' || L?.kind === 'run') L.s = legS(r, L, t);
  r.near = true;
  if (!w) return;
  r.rec = {
    p: r.p.slice(), yaw: r.yaw, side: 'neutral', civilian: true, actTask: 'city', guardCtl: true, anim: r.anim ?? 'idle', moving: false, speed: 0,
    health: 100, name: r.name, looks: r.looks, outfit: { id: 'civilian', cloth: r.cloth, mix: 1 }, kitGiven: true, kit: CIVIL_KIT,
    loadout: 'unarmed', resident: r.id, mass: r.age === 'child' ? 35 : 72, kitKg: 0,
  };
  w.enemies.push(r.rec);
}
function toFar(city, r, t, w) {
  const L = r.trip?.legs[r.trip.li];
  // (the walk's clock start set so that the clock gives the s he has got to: no jump)
  if (L?.kind === 'walk' || L?.kind === 'run') L.t0 = t - L.s / L.speed;
  r.near = false;
  r.waiting = false;
  // (off his walk through a door: the clock has him again, the door as it is)
  if (r.rec?.doorWalk) r.rec.doorWalk = null;
  r.doorAt = null;
  if (r.rec && w) {
    const k = w.enemies.indexOf(r.rec);
    if (k >= 0) w.enemies.splice(k, 1);
  }
  // (his dog too, FEAT-481)
  if (r.dogRec && w) dropDog(w, r);
  r.rec = null;
}

/** The near ones' records from their places (their clip by what they do; on stairs, waiting, running). */
function updateRecs(city, sim, t) {
  const ai = sim?.ai, w = sim?.world;
  const snap = ai?.floorAt && w?.mat && w.size;
  for (const r of city.residents) {
    const e = r.rec;
    if (!e || e.dead) continue;
    // (getting into or out of a world car: sim/occupants.js moves him, FEAT-328; through a door: sim/doorWalk.js, WP-DOORS2)
    if (e.boarding || e.alighting || e.doorWalk) continue;
    posNow(city, r, t);
    const L = r.trip?.legs[r.trip.li];
    if (L?.kind === 'drive' && !L.phase) {
      // at the wheel of the world's car: seated in it (sim/cars.js placeAboard), the car kept for him to get out of
      // near; in a car of the traffic: out of sight in it
      if (L.car.phys) {
        if (L.car.driver !== e) setDriver(L.car, e);
        L.car.handed = true;
        e.anim = 'carDrive';
      } else toFar(city, r, t, w);
      continue;
    }
    // a car thief at the wheel of the stolen car (src/world/life/police.js): he drives it, seated in it
    const sc = r.ctl === 'driving' ? r.drivingCar : null;
    if (sc?.phys) {
      setDriver(sc, e);
      e.anim = 'carDrive';
      continue;
    }
    if (e.inCar && !sc) e.inCar = null;
    const q = toView(city, r.p);
    let y = q[1];
    if (snap && r.anim !== 'sleep' && r.anim !== 'carDrive') {
      const f = ai.floorAt(q[0], q[2], y + 0.6);
      if (f != null && Math.abs(f - y) < 0.8) y = f;
    }
    // (on a park's round: walking or running it, FEAT-479)
    const round = !r.trip && r.cur?.place?.loop;
    const moving = (!!L && L.kind !== 'drive' && !r.waiting) || !!round;
    e.p = [q[0], y, q[2]];
    e.yaw = r.yaw + (city.view?.yaw ?? 0);
    e.anim = r.anim;
    // (standing about at his place: now and then a call taken or a text written, if he stays long enough for it; off
    // his place the phone is gone: sim/phoneCalls.js, FEAT-458)
    const standing = !moving && !r.trip && r.anim === 'idle' && !r.ctl;
    const left = Number.isFinite(r.cur?.to) ? (r.cur.to - t) / Math.max(1e-6, Number.isFinite(city.rate) ? city.rate : 1) : Infinity;
    const ph = e.phone || standing ? residentPhone(e, w?.time ?? 0, { standing, left, id: r.id, age: r.age }) : null;
    if (ph) e.anim = ph;
    // sitting or asleep: on the seat or the bed that is there (the furniture's bodies: sim/furniture.js)
    // (on a park's bench: its seat is where his place is, not a piece of the world's furniture)
    if (w?.furniture?.length && !(r.cur?.place?.bench && !r.trip)) onFurniture(w, e, moving);
    e.moving = moving;
    e.speed = moving ? (round ? round.speed : L.speed) : 0;
    e.state = L?.kind === 'run' ? 'flee' : 'calm';
  }
}

/**
 * A resident at rest sitting (a sofa, a table's chair, a desk) or asleep: on the nearest seat or bed
 * of the building's furniture (bodies, sim/furniture.js) that nobody else has, where it is now and
 * facing as it does; a chair knocked over, burning or gone is not sat on (he stands about there
 * instead), and a bed gone neither. On his way again, it is free for the next.
 */
export function onFurniture(w, e, moving) {
  const what = e.anim === 'sleep' ? 'sleep' : e.anim === 'sitChair' || e.anim === 'deskSit' ? 'sit' : null;
  const was = e.furnSpot;
  if (moving || !what) {
    if (was) {
      if (was.by === e) was.by = null;
      e.furnSpot = null;
    }
    return;
  }
  const isBed = !!was && was.piece?.bedSpot === was;
  let s = was && was.usable && (!was.by || was.by === e) && isBed === (what === 'sleep') ? was : null;
  if (!s) {
    if (was?.by === e) was.by = null;
    s = furnitureSpot(w, e.p, what, what === 'sleep' ? 3.5 : 3, e);
  }
  e.furnSpot = s;
  if (!s) {
    // (no seat there now: knocked over, burnt, gone) he stands about instead; (no bed) he lies where his bed was
    if (what === 'sit') e.anim = 'idle';
    return;
  }
  s.by = e;
  if (what === 'sleep') {
    e.p = [s.p[0], s.p[1], s.p[2]];
    e.yaw = s.yaw;
  } else {
    e.p = [s.p[0], s.p[1] - 0.47, s.p[2]];
    e.yaw = Math.atan2(s.facing[0], s.facing[2]);
  }
}

/* ------------------------------------------------------------------ the city's step */

/**
 * One step of the city (sim/simulation.js while world.city is there): its clock (the world's:
 * sim.weather's time and date; it runs at the weather clock's speed when that runs, else at
 * `timeSpeed`, default real time), the dangers, the residents, the traffic, the level of detail.
 */
export function stepCity(sim, dt) {
  const city = sim?.world?.city;
  if (!city || !(dt > 0)) return;
  const W = sim.weather;
  const rate = W?.clock === 'running' ? timeOf(sim).speed : city.opts.timeSpeed ?? 1;
  let dtc = dt * rate;
  // (the world's clock when it runs; else, in a world with a railway, the railway's: one clock for the
  // places, a city one comes back to after a while where its people's plans have them by then)
  const wt = W?.clock === 'running' ? clockOf(sim, city) : sim.world?.rail?.svc?.t ?? null;
  let t = city.t + dtc;
  if (wt != null) {
    // (following the world's clock: a jump of it (a new time set) puts everyone where they should be; and the city's
    // first step: those on their way at the clock on their way, not all at their places till the next ends, FEAT-319)
    if (!city.warmed || Math.abs(wt - t) > Math.max(600, dtc * 4)) {
      warmCity(city, sim, wt);
      return;
    }
    t += (wt - t) * 0.05;
  }
  dtc = t - city.t;
  city.rate = rate;
  // (a fast clock (the time pane's 600×, FEAT-301): its life in sub-steps of at most subStep clock seconds, at most
  // subMax of them, so its cars and people do not jump through the crossings; files/rules/clock.json `city`)
  const S = CLOCK.city;
  const n = Math.max(1, Math.min(S.subMax, Math.ceil(dtc / S.subStep)));
  for (let k = 0; k < n; k++) {
    city.t += dtc / n;
    advanceCity(city, sim, dt / n, dtc / n);
  }
  city.t = t;
}

/**
 * The city put at the clock t warm: everyone where his plan has him `warm` clock seconds before it (files/rules/clock.json
 * `city`), then its life run up to t in sub-steps of `subStep` with nobody near (the far model: a few ms), so that at t
 * those who set off in that time are on their way, its cars on the road (at real time a city put all at its places had
 * next to nobody out for its first minutes; FEAT-319).
 */
function warmCity(city, sim, t) {
  const S = CLOCK.city;
  const t0 = t - (S.warm ?? 0);
  for (const r of city.residents) resync(city, r, t0);
  city.t = t0;
  const rate = city.rate;
  city.rate = Infinity; // (no car under the world's dynamics while it runs ahead: syncPhysics)
  while (city.t < t - 1e-6) {
    const d = Math.min(S.subStep, t - city.t);
    city.t += d;
    advanceCity(city, sim, 0, d);
  }
  city.t = t;
  city.rate = rate;
  city.warmed = true;
}

/**
 * The traffic's exhaust (sim/exhaust.js stepExhaust puts it into the air): each car on the move
 * that is only its lane position (the world's own cars give off their own), its speed and how hard
 * it pulls away. Over the world's ground only.
 */
function trafficExhaust(city, sim, dtc) {
  const w = sim?.world;
  if (!w?.colTop) return;
  const out = (w.trafficExhaust ??= []);
  out.length = 0;
  const [sx, , sz] = w.size ?? [w.nx * w.h, 0, w.nz * w.h];
  for (const c of city.cars) {
    const v0 = c.vPrev ?? c.v;
    c.vPrev = c.v;
    if (c.state === 'parked' || c.phys || !(c.x >= 0 && c.z >= 0 && c.x < sx && c.z < sz)) continue;
    const col = w.colTop[Math.floor(c.x / w.h) + w.nx * Math.floor(c.z / w.h)];
    out.push({ x: c.x, z: c.z, y: col >= 0 ? (col + 1) * w.h : 0, yaw: c.yaw, v: c.v, a: dtc > 0 ? (c.v - v0) / dtc : 0, kind: c.kind, len: c.len });
  }
}

/** The city on by dtc clock seconds (dt of the world's): the step without the world's clock (the tests drive it). */
export function advanceCity(city, sim, dt, dtc) {
  const t = city.t;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
  const t0 = now();
  const P = (city.prof ??= { senses: 0, residents: 0, traffic: 0, lod: 0, recs: 0, n: 0 });
  P.n++;
  senseDangers(city, sim, dt);
  // (the dangers' graphs on with the clock: WP-GROUPFLOW2)
  stepIncidents(city);
  let tp = now();
  P.senses += tp - t0;
  // the crossings people are on (the cars wait for them)
  city.cross.clear();
  for (const r of city.residents) {
    if (!r.near || !r.trip) continue;
    const L = r.trip.legs[r.trip.li];
    const m = L.marks?.[L.mi - 1];
    if (m?.kind === 'cross' && L.s < m.s + 2 * (city.S.edges[m.edge].halfW + city.S.edges[m.edge].pave / 2) - 1) {
      const k = m.node * 100000 + m.edge;
      city.cross.set(k, (city.cross.get(k) ?? 0) + 1);
    }
  }
  planAhead(city, t);
  for (const r of city.residents) stepResident(city, r, t, dtc, dt);
  P.residents += now() - tp;
  tp = now();
  // (the ordinary cars far from the focus as flow: world/transport/routes/traffic.js on world/transport/routes/flow.js's far model)
  city.flowFocus = focusOf(city, sim);
  stepTraffic(city, dtc, t);
  for (const c of city.cars) carPose(city, c);
  trafficExhaust(city, sim, dtc);
  P.traffic += now() - tp;
  tp = now();
  // the police (patrols, crimes, calls, officers on foot) and the riots (src/world/life/police.js, riot.js)
  stepPolice(city, sim, dtc, dt);
  stepRiots(city, sim, dtc, dt);
  // the ambulances' crews: the hurt carried away (src/world/life/ambulance.js, WP-GROUPFLOW6)
  stepAmbulances(city, dtc);
  stepFireCrews(city, dtc);
  // (the people on foot round each other and the cars standing still: crowd.js avoidCrowd)
  avoidCrowd(city);
  P.police = (P.police ?? 0) + now() - tp;
  tp = now();
  // the detail: who is a person of the world, which cars the world's dynamics drive
  city.lodT += dt;
  if (city.lodT >= LIFE.lodEvery) {
    city.lodT = 0;
    lod(city, sim, t);
    agentsLod(city, sim, focusOf(city, sim));
    const F = focusOf(city, sim);
    syncPhysics(city, sim, F, { r: city.opts.physR ?? LIFE.physR, max: city.opts.maxPhys ?? LIFE.maxPhys, real: (city.rate ?? 1) <= 1.5 && city.opts.physics !== false && !city.view });
    city.stats.phys = city.cars.filter((c) => c.phys).length;
  } else if (city.cars.some((c) => c.phys)) syncPhysics(city, sim, focusOf(city, sim), { r: city.opts.physR ?? LIFE.physR, max: city.opts.maxPhys ?? LIFE.maxPhys, real: (city.rate ?? 1) <= 1.5 && city.opts.physics !== false && !city.view });
  P.lod += now() - tp;
  tp = now();
  updateRecs(city, sim, t);
  // (the near dog walkers' dogs, out with them: FEAT-481)
  stepDogWalkers(city, sim);
  agentRecs(city, sim);
  P.recs += now() - tp;
  // doors opened by the near ones: shut again behind them
  if (city.doorsOpened?.length && sim?.world) {
    city.doorsOpened = city.doorsOpened.filter((q) => {
      if (city.t < q.until) return true;
      const d = sim.world.doors[q.k];
      const c = d?.center;
      if (c && city.residents.some((r) => r.near && hyp(r.p[0] - c[0], r.p[2] - c[2]) < 1.5)) {
        q.until = city.t + 2;
        return true;
      }
      if (d?.open) toggleDoor(sim, q.k, false);
      return false;
    });
  }
  city.stats.ms = now() - t0;
}

/** Set the city's clock (hours, a day index optional) and put everyone where they should be then. */
export function setCityTime(city, hours, dayIdx = Math.floor(city.t / DAY)) {
  city.t = dayIdx * DAY + hours * 3600;
  for (const r of city.residents) resync(city, r, city.t);
}

export function clockText(t) {
  const h = hourOfDay(t);
  return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
}

/** What a resident is doing now, in words (an inspector, a test's message). */
export function describe(city, r) {
  if (r.dead) return `${r.name}: dead`;
  if (r.trip) {
    const L = r.trip.legs[r.trip.li];
    return `${r.name}: ${L.kind === 'drive' ? 'driving' : r.trip.flee ? 'fleeing' : 'walking'} to ${r.trip.to.kind}`;
  }
  return `${r.name}: ${r.cur.kind} (${clockText(r.cur.from)}–${clockText(r.cur.to)})`;
}

