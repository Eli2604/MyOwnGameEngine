import { ROUTES, routeAt, limitAt, TRAIN_LEN } from './route.js';
import { stepMotion, drive, EMU } from '../../../vehicles/train/dynamics.js';
import { departureTimes, depAt as slotTime, slotAt as lastSlot, keepToTime } from '../routes/schedule.js';

/**
 * The railway's timetable (no three.js): a clock-face service both ways between the Port city
 * and Eastgate, by the world's clock (seconds since the year's first midnight, as the city's
 * life counts them: src/world/life/life.js).
 *
 *  - departures from both termini at the same minutes: every 15 minutes from 06:00 to 22:00,
 *    every 30 in the early morning (05:00–06:00) and the late evening (22:00–01:00), none from
 *    01:00 to 05:00 (the units stabled at the platforms);
 *  - two units: at each departure the one at the Port city leaves east and the one at Eastgate
 *    west; they pass on the line and each turns round at the other end, waiting there for its
 *    next departure (doors open: one boards it as soon as it is in);
 *  - the run: the unit's dynamics driven by the automatic driver over the route with nothing in
 *    its way (runProfile: the same code that drives it in the place one is in), its time
 *    rounded up to the half minute with a little recovery time: the scheduled arrival.
 *
 * Its departures are a schedule of the one service model (world/transport/routes/schedule.js: RAIL_SCHEDULES, written as a
 * line's schedules are), its slots and its keeping to time (a unit leaves at its time, or its least dwell after it came
 * in when it is late: keepToTime) that model's.
 *
 * A train is late when it is held (a red signal, the barriers not down, doors held, the player
 * at its controls); its delay carries on to its next departure, less what its turn-round makes
 * up (it leaves no sooner than DWELL_MIN after it came in). Off the place one is in, a train is
 * where the timetable puts it (schedulePos: the run profile, shifted by its delay).
 */

export const DAY = 86400;
/** The departures of a day (seconds after midnight; those after midnight belong to the day before's service). */
/** The railway's schedules, as a line's (world/transport/routes/schedule.js): every 30 minutes early and late, every 15 by day. */
export const RAIL_SCHEDULES = [
  { days: 'daily', every: 30, first: '05:00', last: '05:30' },
  { days: 'daily', every: 15, first: '06:00', last: '21:45' },
  { days: 'daily', every: 30, first: '22:00', last: '24:30' },
];
export const DAY_DEPS = departureTimes(RAIL_SCHEDULES, 'weekday');
export const N_DEPS = DAY_DEPS.length;
export const SETS = 2;
/** The least time between a train's arrival and its next departure (s): the passengers off and on. */
export const DWELL_MIN = 45;
/** Recovery time added to the run (s) before it is rounded up to the half minute. */
export const RECOVERY = 6;

/** The clock time of departure slot g (g: N_DEPS a day from day 0's first). */
export const depAt = (g) => slotTime(DAY_DEPS, g);
/** The last slot departing at or before t (yesterday's late ones past midnight included). */
export const slotAt = (t) => lastSlot(DAY_DEPS, t);
/** The route unit k runs on slot g. */
/** Each unit's platform at both ends (unit 1 platform 2, unit 2 platform 1): a station's departures alternate between its two. */
export const PLATFORM = [2, 1];
/** The way unit k runs on slot g. */
export const dirOfSlot = (k, g) => ((((k + g) % 2) + 2) % 2 === 0 ? 'east' : 'west');
/** The route unit k runs on slot g (its way and its platforms: route.js ROUTES). */
export const routeOf = (k, g) => dirOfSlot(k, g) + PLATFORM[k];
/** A train's number for slot g on a route (shown on the boards). */
export const trainNo = (g, route) => 6400 + 2 * (((g % N_DEPS) + N_DEPS) % N_DEPS) + (route.startsWith('east') ? 1 : 2);

/* ------------------------------------------------------------------ the run profile */

const PROFILES = {};
/**
 * The run of a unit over a route, alone on the line: [t, x, v] every 0.5 s from the start at
 * its departure platform to the stop at its arrival one; T its time. (Each route's once.)
 */
export function runProfile(routeId) {
  if (PROFILES[routeId]) return PROFILES[routeId];
  const R = ROUTES()[routeId];
  const tr = { x: R.dep, v: 0, notch: 0, brake: 0, load: 40 };
  const ts = [0], xs = [tr.x], vs = [0];
  const dt = 0.05;
  let t = 0;
  const at = {};
  while (t < 900) {
    for (let k = 0; k < 10; k++) {
      routeAt(R, tr.x, at);
      tr.grade = at.grade;
      driveStep(R, tr, dt, []);
      stepMotion(tr, dt, at.grade);
      t += dt;
    }
    ts.push(Math.round(t * 100) / 100);
    xs.push(tr.x);
    vs.push(tr.v);
    if (tr.v === 0 && Math.abs(tr.x - R.arr) < 0.5) break;
  }
  return (PROFILES[routeId] = { T: t, ts, xs, vs });
}

/**
 * The automatic driver's step on a route: the limit over the train's length now, the lower
 * limits ahead, the stop at the platform, and the stops at the given red signals ([x]).
 */
export function driveStep(R, tr, dt, reds) {
  const head = tr.x, tail = head - TRAIN_LEN;
  let now = Infinity;
  const targets = [];
  for (const r of R.limits) {
    if (r.x1 > tail && r.x0 < head) now = Math.min(now, r.max);
    else if (r.x0 >= head && r.x0 - head < 900) targets.push({ x: r.x0, v: r.max });
  }
  if (!Number.isFinite(now)) now = limitAt(R, head);
  if (tr.limitCap != null) now = Math.min(now, tr.limitCap);
  targets.push({ x: R.arr, v: 0 });
  for (const x of reds) targets.push({ x, v: 0 });
  return drive(tr, now, targets, dt);
}

/** The time (s from departure) the profile reaches x; and x and v at time τ. */
export function profileT(P, x) {
  const { ts, xs } = P;
  if (x <= xs[0]) return 0;
  let lo = 0, hi = xs.length - 1;
  if (x >= xs[hi]) return ts[hi];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (xs[m] <= x) lo = m;
    else hi = m;
  }
  // (a stand within the profile: the earliest time at that x)
  const f = xs[hi] > xs[lo] ? (x - xs[lo]) / (xs[hi] - xs[lo]) : 0;
  return ts[lo] + f * (ts[hi] - ts[lo]);
}
export function profileAt(P, tau, out = {}) {
  const { ts, xs, vs } = P;
  if (tau <= 0) return Object.assign(out, { x: xs[0], v: 0 });
  const n = ts.length - 1;
  if (tau >= ts[n]) return Object.assign(out, { x: xs[n], v: 0 });
  const k = Math.min(n - 1, Math.floor(tau / 0.5));
  const f = (tau - ts[k]) / (ts[k + 1] - ts[k]);
  out.x = xs[k] + f * (xs[k + 1] - xs[k]);
  out.v = vs[k] + f * (vs[k + 1] - vs[k]);
  return out;
}

/** The scheduled run time of a route (s): the profile's, with recovery, rounded up to the half minute. */
export function runTime(routeId) {
  return Math.ceil((runProfile(routeId).T + RECOVERY) / 30) * 30;
}

/* ------------------------------------------------------------------ where the timetable has a unit */

/**
 * Unit k at clock t, `delay` s behind its timetable: its slot g (the trip it is on or waiting
 * for), the route, x and v on it, its phase ('dwell' at the departure platform before it leaves,
 * 'run', 'in': at the arrival platform, before it turns round for the next slot).
 */
export function schedulePos(k, t, delay = 0, out = {}) {
  const g = slotAt(t - delay);
  const route = routeOf(k, g);
  const P = runProfile(route);
  const tau = t - depAt(g) - delay;
  out.k = k;
  out.g = g;
  if (tau < P.T) {
    out.route = route;
    out.dep = depAt(g) + delay;
    profileAt(P, tau, out);
    out.phase = tau <= 0 ? 'dwell' : 'run';
    return out;
  }
  // in at the other end: it is the next slot's (the other route's) unit there, waiting
  const R = ROUTES()[route];
  out.route = route;
  out.x = R.arr;
  out.v = 0;
  out.phase = 'in';
  out.arrived = depAt(g) + delay + P.T;
  out.dep = keepToTime(depAt(g + 1), out.arrived, DWELL_MIN);
  return out;
}

/** The departures from a terminus ('city' or 'city2') from clock t on: [{ g, time, no, to, platform, route }]. */
export function departures(city, t, n = 6) {
  const out = [];
  let g = Math.max(0, slotAt(t - 120));
  const dir = city === 'city' ? 'east' : 'west';
  while (out.length < n) {
    const time = depAt(g);
    if (time >= t - 120) {
      const unit = unitOn(g, dir);
      const route = routeOf(unit, g);
      out.push({ g, time, no: trainNo(g, route), route, to: dir === 'east' ? 'Eastgate' : 'Port City Central', platform: ROUTES()[route].platform, arr: time + runTime(route), unit });
    }
    g++;
  }
  return out;
}
/** The unit that runs slot g's trip the given way ('east', 'west'; or a route's id). */
export const unitOn = (g, dir) => Array.from({ length: SETS }, (_, k) => k).find((k) => dir.startsWith(dirOfSlot(k, g)));

/** Seconds of the clock as hh:mm. */
export function hm(t) {
  const s = ((t % DAY) + DAY) % DAY;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
export { EMU };
