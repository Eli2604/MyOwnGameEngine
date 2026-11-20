import { ROUTES, routeAt, pieces, overlaps, TRAIN_LEN, otherRoute } from './route.js';
import { stepMotion, EMU, PLAN_B } from './dynamics.js';
import { runProfile, schedulePos, profileT, depAt, routeOf, trainNo, DWELL_MIN, departures, runTime, hm, DAY } from './timetable.js';
import { railLine } from './line.js';
import { dayOf } from '../sim/sky.js';
import { syncWorld } from './aboard.js';
import { stepRiders, riderRecords } from './riders.js';

/**
 * The trains running (PLAN: the Port city world's railway; no three.js): the units of the
 * timetable (src/rail/timetable.js) on their routes (src/rail/route.js), the signals and their
 * blocks, the level crossing, the doors, the people aboard. One service for the whole world of
 * places (like a city kept going: src/city/life.js), stepped by whichever of the line's places
 * is the one running (only the place you are in is simulated: main.js activateZone).
 *
 *   railService()                     the service (made once; resetRail() for the tests)
 *   attachRail(sim, place, origin)    the service in that place's simulation (world.rail)
 *   stepRail(sim, dt)                 (sim/simulation.js, each step, while world.rail is there)
 *
 * Level of detail:
 *  - a unit whose way (from its tail to well past its head: it must see the signals ahead in
 *    time) is not in the place you are in is where the timetable has it (schedulePos: the run's
 *    profile, shifted by its delay): pure arithmetic, no physics, no signals;
 *  - in the place (or coming into it) its dynamics run (src/rail/dynamics.js): the traction, the
 *    brakes, the resistance, the grade, driven by its automatic driver (or by you, from its cab)
 *    to the limits, the signals and the stop at the platform. Leaving the place it goes back to
 *    the timetable, its delay what it is then (how far behind its profile it is).
 *
 * Signals (fixed block): each signal protects the block from it to the next (the last to the
 * buffers): pieces of track. A unit coming up to a signal asks for its block; it is given it
 * (the signal clears for it) when no other unit stands on any of those pieces or holds a block
 * sharing one (the crossover in a station's throat and the platform road are shared by the two
 * routes). A unit given no block stops at the signal; it lets each block go once its tail is
 * past its end. The starters clear at the departure time, the doors shut. The crossing's
 * signals clear only with its barriers down.
 *
 * The level crossing (the lane across the line in the railway place): its lights flash and its
 * barriers come down when a unit comes within reach (its braking distance and 16 s more, or
 * about to leave a platform near it), stay down while a unit is on it or coming, and lift once
 * they are all past. Cars on the lane (a few, the railway place's: svc.lane) stop at its stop
 * lines while they are not up.
 */

export const RAIL = {
  pitch: 20.5, // (src/rail/trainData.js TRAIN.pitch)
  cars: 3,
  bogies: 7.0, // ± from a car's middle (TRAIN.bogies)
  substep: 0.05, // s: the dynamics' step
  ahead: 520, // m past the head a unit must be simulated (its braking distance from the line's speed and the signals' sighting)
  behind: 30,
  sight: 650, // m: how far ahead the driver asks for the blocks
  overlap: 8, // m: where short of a red signal a unit stops
  // the doors: open after the stop, the chime and the closing before the departure
  doorOpenAfter: 2,
  doorMove: 2.5,
  chimeBefore: 18,
  closeBefore: 12,
  // the crossing
  warn: 4,
  lower: 6,
  raise: 6,
  strike: 16,
  reach: 260, // m: the least strike-in distance
  hold: 4, // s: the barriers kept down after the last unit is past, before they lift
};

let SVC = null;
/** The service (one for the world). */
export function railService() {
  return (SVC ??= makeService());
}
/** A fresh service (the tests; a new world). */
export function resetRail() {
  SVC = null;
}

function makeService() {
  const line = railLine();
  const svc = {
    line,
    routes: ROUTES(),
    t: null,
    rate: 1,
    units: [],
    lc: makeCrossing(line),
    lane: { cars: [], next: 5, seq: 0 },
    place: null,
    origin: [0, 0, 0],
    events: [],
    stats: { physics: 0, timetable: 0, ms: 0, steps: 0, max: 0 },
    seq: 0,
  };
  for (let k = 0; k < 2; k++) svc.units.push(makeUnit(k));
  return svc;
}

function makeUnit(k) {
  return {
    k,
    name: `Unit ${k + 1}`,
    mode: 'timetable',
    route: 'east2',
    g: 0,
    x: 0,
    v: 0,
    a: 0,
    phase: 'dwell',
    dep: 0,
    delay: 0,
    arrived: null,
    flip: false,
    notch: 0,
    brake: 0,
    emergency: false,
    driver: 'auto',
    load: 0,
    blocks: new Set(),
    doors: { side: null, k: 0, state: 'closed', chimed: false, held: 0 },
    cars: Array.from({ length: RAIL.cars }, (_, p) => ({ p, origin: [0, 0, 0], yaw: 0, x: 0, world: [0, 0, 0] })),
    pax: [],
    log: [],
  };
}

/* ------------------------------------------------------------------ the place */

/** The places the line runs through (their names in the Port city world). */
export const LINE_PLACES = new Set(['city', 'railway', 'city2']);

/**
 * The service in a place's simulation: world.rail = { svc, place, origin } (the place's origin:
 * the line is in the world's frame, the simulation in the place's). Its units put where they
 * are now (the walk bodies, the seats in this world).
 */
export function attachRail(sim, place, origin = [0, 0, 0]) {
  const svc = railService();
  const w = sim.world;
  w.rail = { svc, place, origin: origin.slice() };
  if (svc.t == null) svc.t = clockOf(sim) ?? 11 * 3600;
  svc.place = place;
  svc.origin = origin.slice();
  // (those by the timetable where it has them; those under their dynamics go on as they are: the
  // next step puts each by what the new place needs)
  for (const u of svc.units) if (u.mode !== 'physics') placeByTimetable(svc, u);
  for (const u of svc.units) poses(svc, u);
  syncWorld(sim, svc);
  svc.hooks?.attach?.(sim, svc);
  return w.rail;
}

/** The world's clock as seconds since the year's first midnight (as src/city/life.js counts it). */
export function clockOf(sim) {
  const W = sim?.weather;
  if (!W || !Number.isFinite(W.time)) return null;
  const day = Number.isFinite(W.day) ? W.day : dayOf(W);
  return (day - 1) * DAY + W.time * 3600;
}

/* ------------------------------------------------------------------ the step */

/** The railway on by dt (the world's seconds) in a place's simulation. */
export function stepRail(sim, dt) {
  const R = sim?.world?.rail;
  if (!R || !(dt > 0)) return;
  const svc = R.svc;
  if (svc.place !== R.place) {
    // (another place's simulation stepping it: this one is now the place)
    svc.place = R.place;
    svc.origin = R.origin.slice();
  }
  const t0 = now();
  // the clock: the world's when it runs (a jump of it: everything where the timetable has it), else on by dt
  const W = sim.weather;
  const rate = W?.clock === 'running' ? Math.max(0, W.timeSpeed ?? 60) : 1;
  let dtc = dt * rate;
  const wt = W?.clock === 'running' ? clockOf(sim) : null;
  if (wt != null && svc.t != null && Math.abs(wt - svc.t) > Math.max(600, dtc * 4)) {
    svc.t = wt;
    for (const u of svc.units) {
      u.delay = 0;
      if (u.mode === 'physics') toTimetable(svc, u);
      placeByTimetable(svc, u);
    }
  }
  svc.rate = rate;
  advanceRail(svc, dtc, rate > 8);
  // the bodies, the seats, the signals, the boards in this world; the people
  syncWorld(sim, svc);
  riderRecords(sim, svc);
  svc.hooks?.step?.(sim, svc, dtc);
  const ms = now() - t0;
  const S = svc.stats;
  S.steps++;
  S.ms += ms;
  S.max = Math.max(S.max * 0.999, ms);
  S.last = ms;
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * The service on by dtc clock seconds (the tests drive it): each unit by the timetable or its
 * dynamics, the signals, the crossing, the lane's cars. fast: the clock running fast (every
 * unit by the timetable).
 */
export function advanceRail(svc, dtc, fast = false) {
  svc.t += dtc;
  const t = svc.t;
  let nPhys = 0;
  for (const u of svc.units) {
    const want = !fast && (u.driver === 'player' || u.force === 'physics' || (u.force !== 'timetable' && inPlace(svc, u)));
    if (want && u.mode !== 'physics') toPhysics(svc, u);
    else if (!want && u.mode === 'physics') toTimetable(svc, u);
  }
  // the physics units in substeps (the signals and the doors each one)
  const phys = svc.units.filter((u) => u.mode === 'physics');
  nPhys = phys.length;
  if (phys.length) {
    const n = Math.max(1, Math.ceil(dtc / RAIL.substep));
    const h = dtc / n;
    for (let i = 0; i < n; i++) {
      const ti = t - dtc + (i + 1) * h;
      for (const u of phys) stepUnit(svc, u, h, ti);
      stepCrossing(svc, h, ti);
    }
  } else stepCrossing(svc, dtc, t);
  for (const u of svc.units) if (u.mode !== 'physics') placeByTimetable(svc, u);
  for (const u of svc.units) poses(svc, u);
  if (svc.place === 'railway') stepLane(svc, dtc);
  // the people taking the trains (src/rail/riders.js)
  stepRiders(svc, dtc);
  svc.stats.physics = nPhys;
  svc.stats.timetable = svc.units.length - nPhys;
}

/** Is any of a unit's way (tail to well ahead of its head) in the place one is in? */
function inPlace(svc, u) {
  const R = svc.routes[u.route];
  const a = u.x - TRAIN_LEN - RAIL.behind, b = u.x + RAIL.ahead;
  for (const P of R.places) if (P.place === svc.place && P.x1 > a && P.x0 < b) return true;
  // (standing at the platform: the place it stands in)
  return false;
}

/* ------------------------------------------------------------------ by the timetable */

function placeByTimetable(svc, u) {
  const S = schedulePos(u.k, svc.t, u.delay);
  let route = S.route, g = S.g, x = S.x, phase = S.phase, dep = S.dep;
  if (S.phase === 'in') {
    // in at the far end: it is the next trip's unit, waiting at its departure platform
    g = S.g + 1;
    route = routeOf(u.k, g);
    x = svc.routes[route].dep;
    phase = 'dwell';
    dep = S.dep;
    u.arrived = S.arrived;
  } else if (S.phase === 'dwell' && u.g !== g) u.arrived = depAt(g - 1) + u.delay + runProfile(routeOf(u.k, g - 1)).T;
  u.route = route;
  u.g = g;
  u.x = x;
  u.v = S.v ?? 0;
  u.a = 0;
  u.phase = phase;
  u.dep = dep;
  u.flip = g % 2 === 1;
  if (phase === 'run') {
    u.doors.state = 'closed';
    u.doors.k = 0;
    u.doors.side = null;
  } else {
    // (in at the platform: doors open after the stop, shut before it leaves)
    const t = svc.t;
    const open = t >= (u.arrived ?? -Infinity) + RAIL.doorOpenAfter && t < dep - RAIL.closeBefore;
    u.doors.side = platformSide(svc, u);
    u.doors.state = open ? 'open' : 'closed';
    u.doors.k = open ? 1 : 0;
  }
}

function toPhysics(svc, u) {
  placeByTimetable(svc, u);
  u.mode = 'physics';
  u.notch = 0;
  u.brake = 0;
  u.blocks.clear();
  // (a unit coming into the place at speed: its blocks as far as it could see, clear by the timetable)
  if (u.phase === 'run') {
    const R = svc.routes[u.route];
    for (const B of R.blocks) if (B.x1 > u.x - TRAIN_LEN && B.x0 < u.x + RAIL.sight && B.x0 <= u.x + 1) tryReserve(svc, u, B);
  }
  log(svc, u, `physics at ${u.route} ${u.x.toFixed(1)} m, ${u.v.toFixed(1)} m/s`);
}

function toTimetable(svc, u) {
  // its delay: how far behind its profile it is now
  if (u.phase === 'run') {
    const P = runProfile(u.route);
    u.delay = Math.max(0, svc.t - depAt(u.g) - profileT(P, u.x));
  } else u.delay = Math.max(0, u.dep - depAt(u.g));
  u.mode = 'timetable';
  u.blocks.clear();
  u.driver = 'auto';
  log(svc, u, `timetable, ${Math.round(u.delay)} s late`);
}

/* ------------------------------------------------------------------ by its dynamics */

const _at = {};
function stepUnit(svc, u, h, t) {
  const R = svc.routes[u.route];
  routeAt(R, u.x, _at);
  u.grade = _at.grade;
  if (u.phase === 'dwell') {
    stepDoors(svc, u, h, t);
    // away at the departure time, the doors shut and locked, the starter clear for it
    const starter = R.blocks.find((B) => B.x0 > u.x - 1);
    if (t >= u.dep && u.doors.state === 'closed' && u.doors.k === 0 && (u.driver !== 'player' || u.notch > 0)) {
      if (!starter || u.blocks.has(starter.id) || tryReserve(svc, u, starter)) {
        u.phase = 'run';
        u.departed = t;
        u.delay = Math.max(0, t - depAt(u.g));
        log(svc, u, `departs ${hm(t)} (${Math.round(u.delay)} s late)`);
        svc.events.push({ type: 'trainDeparts', unit: u.k, no: trainNo(u.g, u.route), from: R.from, t });
      }
    }
    if (u.phase === 'dwell') {
      u.v = 0;
      return;
    }
  }
  // the signals ahead: their blocks asked for; the reds where it must stop
  const reds = signalsAhead(svc, u, R, t);
  if (u.driver === 'player') playerControls(svc, u, R, reds, h);
  else autoDrive(R, u, h, reds);
  // the doors stay shut while it moves (no traction with a door open: they are, here)
  stepMotion(u, h, u.grade);
  // its blocks let go as its tail clears them
  const tail = u.x - TRAIN_LEN;
  for (const B of R.blocks) if (u.blocks.has(B.id) && tail > B.x1 + 0.5) u.blocks.delete(B.id);
  // in at the platform: stopped at its mark
  if (u.v === 0 && Math.abs(u.x - R.arr) < 1.0 && u.phase === 'run') arrive(svc, u, t);
}

function autoDrive(R, u, h, reds) {
  // the same driver the run profile is made with (timetable.js driveStep)
  driveStepRed(R, u, h, reds);
}
import { driveStep } from './timetable.js';
const driveStepRed = (R, u, h, reds) => driveStep(R, u, h, reds);

/** The signals ahead: their blocks asked for (as far as one sees), the x short of each red one. */
function signalsAhead(svc, u, R, t) {
  const reds = [];
  for (const B of R.blocks) {
    const sx = B.x0;
    if (sx < u.x - 0.5) continue; // (passed)
    if (sx - u.x > RAIL.sight) break;
    const sg = R.signals.find((s) => s.id === B.signal);
    let clear = u.blocks.has(B.id) || tryReserve(svc, u, B);
    // the crossing's signal: clear with the barriers down too
    if (sg.kind === 'crossing' && svc.lc.state !== 'down') clear = false;
    if (!clear) {
      reds.push(sx - RAIL.overlap);
      break; // (nothing past a red counts)
    }
  }
  u.red = reds[0] ?? null;
  return reds;
}

/** Give block B to unit u if nothing else is on it or holds a block sharing its track. */
export function tryReserve(svc, u, B) {
  for (const o of svc.units) {
    if (o === u) continue;
    if (overlaps(B.pieces, footprint(svc, o))) return false;
    const RO = svc.routes[o.route];
    for (const id of o.blocks) {
      const OB = RO.blocks.find((b) => b.id === id);
      if (OB && overlaps(B.pieces, OB.pieces)) return false;
    }
  }
  u.blocks.add(B.id);
  return true;
}

/** The pieces of track a unit stands on. */
export function footprint(svc, u) {
  return pieces(svc.routes[u.route], u.x - TRAIN_LEN, u.x, (u._fp ??= []));
}

function arrive(svc, u, t) {
  const R = svc.routes[u.route];
  u.arrived = t;
  u.arrivedX = u.x;
  u.stopError = u.x - R.arr;
  const sched = depAt(u.g) + runTime(u.route);
  log(svc, u, `in at ${R.arrStation} ${hm(t)}, ${(u.stopError * 100).toFixed(0)} cm off the mark, ${Math.round(t - sched)} s against the timetable`);
  svc.events.push({ type: 'trainArrives', unit: u.k, no: trainNo(u.g, u.route), at: R.to, platform: R.platform, t, late: t - sched, stopError: u.stopError });
  // the turn round: the next trip, out the other way from where it stands
  u.blocks.clear();
  u.g += 1;
  u.route = routeOf(u.k, u.g);
  u.x = svc.routes[u.route].dep;
  u.flip = !u.flip;
  u.phase = 'dwell';
  u.dep = Math.max(depAt(u.g), t + DWELL_MIN);
  u.delay = u.dep - depAt(u.g);
  u.doors.state = 'closed';
  u.doors.k = 0;
  u.doors.chimed = false;
  u.doors.side = platformSide(svc, u);
  svc.hooks?.arrived?.(svc, u, R.to, t);
}

/** The doors at the platform: open after the stop, the chime, shut before the departure; held by one in the doorway. */
function stepDoors(svc, u, h, t) {
  const D = u.doors;
  D.side ??= platformSide(svc, u);
  const wantOpen = u.v === 0 && t >= (u.arrived ?? -Infinity) + RAIL.doorOpenAfter && t < u.dep - RAIL.closeBefore;
  if (!D.chimed && t >= u.dep - RAIL.chimeBefore && t < u.dep) {
    D.chimed = true;
    svc.events.push({ type: 'doorChime', unit: u.k, t });
  }
  if (wantOpen || (D.held > 0 && D.state !== 'closed')) {
    if (D.state !== 'open') D.state = 'opening';
    D.k = Math.min(1, D.k + h / RAIL.doorMove);
    if (D.k >= 1) D.state = 'open';
  } else if (D.k > 0) {
    D.state = 'closing';
    D.k = Math.max(0, D.k - h / RAIL.doorMove);
    if (D.k <= 0) D.state = 'closed';
  } else D.state = 'closed';
  D.held = Math.max(0, D.held - h);
}

/** The side (of the physical cars: 'left' or 'right' of car 0's +x) the platform is on, where the unit stands. */
export function platformSide(svc, u) {
  const R = svc.routes[u.route];
  const L = svc.line;
  // (the platform it stands at: the station on the track under its middle)
  routeAt(R, u.x - TRAIN_LEN / 2, _at);
  const st = L.stations.find((s) => s.track === _at.track && _at.s >= s.from - 5 && _at.s <= s.to + 5);
  if (!st) return null;
  const T = L.tracks.find((q) => q.id === st.track);
  const d = [T.points.at(-1)[0] - T.points[0][0], T.points.at(-1)[2] - T.points[0][2]];
  const n = Math.hypot(d[0], d[1]) || 1;
  // the platform to the track's left: (d.z, −d.x)
  const side = st.platformSide === 'right' ? -1 : 1;
  const px = (d[1] / n) * side, pz = (-d[0] / n) * side;
  // car 0's right (+z of its frame) in the world: (sin yaw, cos yaw)
  const yaw = carYaw(R, u, 0);
  return Math.sin(yaw) * px + Math.cos(yaw) * pz > 0 ? 'right' : 'left';
}

/* ------------------------------------------------------------------ you at the controls */

/**
 * You drive (u.driver 'player'): u.lever (−1 the full brake .. 0 .. 1 full power, as you set it
 * in the cab: walk/trainRide.js). The train protection is not yours to switch off: coming up to a
 * red too fast to stop within its overlap, or past one, the emergency brake (TPWS); over the limit by more than 10% the brake until it is under it;
 * the vigilance: no hand on the lever for 60 s, its alarm, 5 s more, the emergency brake.
 */
function playerControls(svc, u, R, reds, h) {
  const lv = u.lever ?? 0;
  u.notch = lv > 0 ? lv : 0;
  u.brake = lv < 0 ? -lv * EMU.service : 0;
  // coming up to a red too fast to stop within its overlap (the protection's overspeed sensor, TPWS):
  // the emergency brake
  if (reds.length) {
    const d = reds[0] + RAIL.overlap + 40 - u.x;
    if (u.v * u.v > 2 * 1.2 * Math.max(0.1, d) && !u.emergency) {
      u.emergency = true;
      svc.events.push({ type: 'trainProtection', unit: u.k, why: 'overspeed at a red', t: svc.t });
    }
  }
  // past a red signal: the train protection trips
  const B = R.blocks.find((b) => b.x0 >= u.x - 2 && b.x0 <= u.x + 0.2);
  if (B && !u.blocks.has(B.id) && !tryReserve(svc, u, B)) {
    if (!u.emergency) svc.events.push({ type: 'trainProtection', unit: u.k, why: 'SPAD', t: svc.t });
    u.emergency = true;
  }
  const lim = limitNow(R, u);
  if (u.v > lim * 1.1 + 0.3) {
    u.overspeed = true;
    u.notch = 0;
    u.brake = Math.max(u.brake, 0.7);
  } else u.overspeed = false;
  // the vigilance
  u.vigil = (u.vigil ?? 0) + h;
  if (u.v > 1 && u.vigil > 60) {
    u.vigilAlarm = true;
    if (u.vigil > 65) u.emergency = true;
  } else if (u.vigil <= 60) u.vigilAlarm = false;
  if (u.emergency && u.v === 0 && lv <= -0.99) u.emergency = false; // (reset: the brake lever full back at a stand)
  if (u.emergency) u.notch = 0;
}
/** The limit over the unit's length (held till its tail is out of a lower one). */
export function limitNow(R, u) {
  let m = Infinity;
  for (const r of R.limits) if (r.x1 > u.x - TRAIN_LEN && r.x0 < u.x) m = Math.min(m, r.max);
  return Number.isFinite(m) ? m : 8.3;
}

/* ------------------------------------------------------------------ the level crossing */

function makeCrossing(line) {
  const R = ROUTES();
  const parts = [];
  for (const id of Object.keys(R)) for (const c of R[id].crossings) parts.push({ route: id, x: c.x, half: c.half, id: c.id });
  const c0 = line.crossings[0];
  return { id: 'lane', road: c0?.road ?? 'lane', parts, state: 'up', k: 0, timer: 0, lights: false, log: [] };
}

/** Is the crossing wanted down: a unit on it, or coming within reach (or about to leave a platform near it)? */
export function crossingWanted(svc, t = svc.t) {
  const lc = svc.lc;
  for (const u of svc.units) {
    for (const p of lc.parts) {
      if (p.route !== u.route) continue;
      const d = p.x - u.x; // (head to the crossing)
      if (d < -(TRAIN_LEN + p.half + 1)) continue; // (all past it)
      if (d <= p.half) return true; // (on it)
      if (u.phase === 'dwell') {
        if (t >= u.dep - 15 && d < 400) return true;
        continue;
      }
      // (its braking distance and the strike-in time at its speed; at least the reach of a unit just away from a platform)
      const v = u.v;
      if (d < Math.max(RAIL.reach, (v * v) / (2 * PLAN_B) + RAIL.strike * v + 60)) return true;
    }
  }
  return false;
}

function stepCrossing(svc, h, t) {
  const lc = svc.lc;
  const want = crossingWanted(svc, t);
  const was = lc.state;
  lc.timer += h;
  switch (lc.state) {
    case 'up':
      if (want) (lc.state = 'warn'), (lc.timer = 0);
      break;
    case 'warn':
      if (lc.timer >= RAIL.warn) (lc.state = 'lowering'), (lc.timer = 0);
      break;
    case 'lowering':
      lc.k = Math.min(1, lc.k + h / RAIL.lower);
      if (lc.k >= 1) (lc.state = 'down'), (lc.timer = 0);
      break;
    case 'down':
      if (want) lc.timer = 0;
      else if (lc.timer >= RAIL.hold) (lc.state = 'raising'), (lc.timer = 0);
      break;
    case 'raising':
      if (want) lc.state = 'lowering';
      else {
        lc.k = Math.max(0, lc.k - h / RAIL.raise);
        if (lc.k <= 0) lc.state = 'up';
      }
      break;
  }
  lc.lights = lc.state !== 'up';
  if (lc.state !== was) {
    lc.log.push(`${hm(t)} ${lc.state}`);
    if (lc.log.length > 30) lc.log.splice(0, 10);
    svc.events.push({ type: 'crossing', state: lc.state, t });
  }
}

/* ------------------------------------------------------------------ the lane's cars */

/** The lane across the line (the railway place): its x, its ends, the stop lines (world z), from the tracks. */
export function laneGeometry(svc = railService()) {
  const L = svc.line;
  const R = svc.routes.east2;
  const c = R.crossings[0];
  const p = routeAt(R, c.x).p;
  const zs = L.tracks.filter((q) => q.place === 'railway').map((q) => q.points[0][2]);
  const zN = Math.min(...zs) - 2.2, zS = Math.max(...zs) + 2.2;
  return { x: p[0], z0: -125, z1: -65, stopN: zN - 3.5, stopS: zS + 3.5, zN, zS, y: p[1] - 0.2 };
}

const LANE_V = 12;
function stepLane(svc, dt) {
  const G = (svc.laneG ??= laneGeometry(svc));
  const lane = svc.lane;
  lane.next -= dt;
  if (lane.next <= 0 && lane.cars.length < 6) {
    lane.next = 12 + ((lane.seq * 37) % 29);
    const dir = lane.seq % 2 ? 1 : -1;
    lane.cars.push({ id: lane.seq, dir, z: dir > 0 ? G.z0 : G.z1, v: LANE_V, color: ['#a33', '#36a', '#ddd', '#333', '#6a4', '#cc8'][lane.seq % 6] });
    lane.seq++;
  }
  const up = svc.lc.state === 'up';
  for (const c of lane.cars) {
    // the stop line ahead of it (if it has not passed it), the car ahead
    const stop = c.dir > 0 ? G.stopN : G.stopS;
    const d = (stop - c.z) * c.dir;
    // (short of its stop line it stops there while they are not up; past it, it drives on and clears the crossing)
    let vt = LANE_V;
    if (!up && d > 0) vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * 4 * Math.max(0, d - 0.5))));
    for (const o of lane.cars) {
      if (o === c || o.dir !== c.dir) continue;
      const gap = (o.z - c.z) * c.dir - 5.5;
      if (gap > -4 && gap < 40) vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * 3 * Math.max(0, gap - 1))));
    }
    c.v += Math.max(-8, Math.min(2, (vt - c.v) * 3)) * dt;
    if (!up && d > 0 && d < c.v * dt) c.v = 0; // (at the line)
    c.v = Math.max(0, c.v);
    c.z += c.dir * c.v * dt;
    c.waiting = c.v < 0.3 && !up;
  }
  lane.cars = lane.cars.filter((c) => (c.dir > 0 ? c.z < G.z1 + 2 : c.z > G.z0 - 2));
}

/* ------------------------------------------------------------------ poses */

/** A car's middle's x along its route (car p, the physical one: flipped, it is p from the tail). */
export function carX(u, p) {
  const i = u.flip ? RAIL.cars - 1 - p : p;
  return u.x - (i + 0.5) * RAIL.pitch;
}
const _b0 = {}, _b1 = {};
/** A car's yaw (car 0's +x towards the head when not flipped; turned round when it is). */
function carYaw(R, u, p) {
  const xc = carX(u, p);
  const a = routeAt(R, xc + RAIL.bogies, _b0).p, b = routeAt(R, xc - RAIL.bogies, _b1).p;
  const yaw = Math.atan2(-(a[2] - b[2]), a[0] - b[0]);
  return u.flip ? yaw + Math.PI : yaw;
}

/** Each car's pose (its middle between its bogies, on the rails' top; its yaw) in the world and in the place's frame. */
function poses(svc, u) {
  const R = svc.routes[u.route];
  const O = svc.origin;
  for (const c of u.cars) {
    const xc = carX(u, c.p);
    const a = routeAt(R, xc + RAIL.bogies, _b0).p, b = routeAt(R, xc - RAIL.bogies, _b1).p;
    c.x = xc;
    c.world[0] = (a[0] + b[0]) / 2;
    c.world[1] = (a[1] + b[1]) / 2;
    c.world[2] = (a[2] + b[2]) / 2;
    const yaw = Math.atan2(-(a[2] - b[2]), a[0] - b[0]);
    c.yaw = u.flip ? yaw + Math.PI : yaw;
    c.pitch = Math.atan2(a[1] - b[1], Math.hypot(a[0] - b[0], a[2] - b[2])) * (u.flip ? -1 : 1);
    c.origin[0] = c.world[0] - O[0];
    c.origin[1] = c.world[1] - O[1];
    c.origin[2] = c.world[2] - O[2];
  }
}

/* ------------------------------------------------------------------ what the boards show */

/**
 * The departures board of a terminus ('city', 'city2'): the next trains, their expected times
 * (the unit's delay, if it is late), the platform, what it is doing.
 */
export function board(svc, city, n = 5) {
  const t = svc.t;
  const deps = departures(city, t, n + 2);
  const out = [];
  for (const d of deps) {
    const u = svc.units[d.unit];
    let exp = d.time, status = 'On time';
    if (u.g === d.g && u.route === d.route) {
      exp = Math.max(d.time, u.phase === 'dwell' ? u.dep : u.departed ?? u.dep);
      if (u.phase === 'run') status = 'Departed';
      else if (u.doors.state === 'open' || u.doors.state === 'opening') status = 'Boarding';
      else if (t >= u.dep - RAIL.chimeBefore) status = 'Doors closing';
    } else if (u.g < d.g) {
      // (its unit still on its way in: its turn round from when it will be in)
      if (u.g === d.g - 1) exp = Math.max(d.time, expectedIn(svc, u) + DWELL_MIN);
    }
    const late = Math.round((exp - d.time) / 60);
    if (late >= 1 && status !== 'Departed') status = `Exp ${hm(exp)} (+${late})`;
    if (status === 'Departed' && t - (u.departed ?? t) > 90) continue;
    out.push({ time: hm(d.time), no: d.no, to: d.to, platform: d.platform, status, late, exp });
    if (out.length >= n) break;
  }
  return out;
}

/** When a unit is expected in at the end of its trip: what is left of its run's profile from where it is (now, or from its departure). */
export function expectedIn(svc, u) {
  const P = runProfile(u.route);
  if (u.phase !== 'run') return Math.max(svc.t, u.dep) + P.T;
  return svc.t + Math.max(0, P.T - profileT(P, u.x));
}

/** Where a unit is, in words (the HUD, the tests). */
export function unitText(svc, u) {
  const R = svc.routes[u.route];
  return `${u.name} ${trainNo(u.g, u.route)} ${R.from}→${R.to} ${u.phase} x ${u.x.toFixed(1)} v ${(u.v * 3.6).toFixed(0)} km/h ${u.mode}${u.delay > 30 ? ` +${Math.round(u.delay / 60)} min` : ''}`;
}

function log(svc, u, s) {
  u.log.push(`${hm(svc.t)} ${s}`);
  if (u.log.length > 40) u.log.splice(0, 10);
}

export { otherRoute };
