/**
 * Lines and schedules (FEAT-238 RT2, FEAT-236 SR2; no three.js, no DOM): a line is an ordered list of stations (stops
 * on routes: world/transport/routes/routes.js) run by one kind of vehicle; its schedules give its departures by the clock,
 * every N minutes between two times of the day or a list of times, per kind of day. The scene keeps its lines in
 * `scene.transport` (saved with it, undone and redone with it); the service (world/transport/routes/service.js) runs them,
 * and the railway's timetable (world/transport/rail/timetable.js) and the boats' voyages
 * (world/transport/sea/voyages.js) read their departures and keep to time with the same functions.
 *
 *   scene.transport = { lines: [line, …], firstWeekday }   firstWeekday: absent (null) by the calendar of the world's year
 *   line = { id, name, mode,                 mode: rail | road | sea | air (a flight: 'air', between airports)
 *            vehicle: { kind, capacity, speed },  VEHICLE_KINDS' (routes.js), its own capacity and speed (m/s) if given
 *            stops: [{ station, dwell? }],  the stations in order (their ids: routes.js stop ids); dwell: this line's
 *                                           least time there (s), else the station's
 *            pattern,                       'there-and-back' (departures from both ends at the scheduled times), 'loop'
 *                                           (from the first round to the first again), 'one-way'
 *            schedules: [schedule, …],
 *            fleet,                         its vehicles (0: as many as the timetable needs)
 *            demand }                       passengers an hour arriving at each of its stations (0: none)
 *   schedule = { days, every, first, last } (departures every `every` minutes from `first` to `last` inclusive, 'hh:mm';
 *              past midnight: '24:30') | { days, times: ['hh:mm', …] }; days: daily | weekday | weekend
 *
 *   toSeconds('hh:mm'), hhmm(s)            clock times (s after midnight; a day's service may run past 24:00)
 *   dayKindOf(t, firstWeekday)             'weekday' | 'weekend' of clock t (s since the year's first midnight)
 *   calendarFirstWeekday(year)             the weekday of the year's 1 January (0 Monday … 6 Sunday)
 *   firstWeekdayOf(T, year)                the scene's firstWeekday if it sets one, else the calendar's (WP-TR2)
 *   departureTimes(schedules, dayKind)     a day's departures (s after its midnight), sorted, unique
 *   normalizeSchedule, normalizeLine, normalizeSceneTransport
 *   depAt(deps, g), slotAt(deps, t)        a daily list's slot g (N a day from day 0's first) and the last slot at or before t
 *   keepToTime(scheduled, arrived, least)  when a vehicle in at `arrived` leaves: not before its time (it waits when
 *                                          early), not before its least dwell is over (late: it leaves as soon as it can)
 */
import { VEHICLE_KINDS, kindsOfMode, TRANSPORT_MODES } from './routes.js';

export const DAY = 86400;
export const DAY_KINDS = ['daily', 'weekday', 'weekend'];
export const PATTERNS = ['there-and-back', 'loop', 'one-way'];
const DEFAULT_KIND = { rail: 'train', road: 'bus', sea: 'ferry', air: 'plane' };

const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

/** 'hh:mm' (or 'hh:mm:ss', or seconds) → seconds after midnight; null when it is none. */
export function toSeconds(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = /^\s*(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*$/.exec(String(v ?? ''));
  if (!m) return null;
  const s = +m[1] * 3600 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0);
  return s <= 2 * DAY ? s : null;
}
/** Seconds → 'hh:mm' of its day. */
export function hhmm(t) {
  const s = ((Math.round(t) % DAY) + DAY) % DAY;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
}
/** The weekday of a year's 1 January by the calendar (0 Monday … 6 Sunday; the Gregorian calendar, UTC). */
export function calendarFirstWeekday(year = 2026) {
  const y = Number.isFinite(+year) ? Math.round(+year) : 2026;
  return (new Date(Date.UTC(y, 0, 1)).getUTCDay() + 6) % 7;
}
/**
 * The year's first weekday a scene's transport keeps (WP-TR2: the first day by the calendar): its own `firstWeekday`
 * when it sets one (0 Monday … 6 Sunday), else the calendar's for the world's year.
 */
export function firstWeekdayOf(T, year = 2026) {
  const f = T?.firstWeekday;
  return Number.isInteger(f) && f >= 0 && f <= 6 ? f : calendarFirstWeekday(year);
}

/** 'weekday' or 'weekend' of clock t (the year's first day the weekday firstWeekday: 0 Monday … 6 Sunday). */
export function dayKindOf(t, firstWeekday = 0) {
  const d = Math.floor(t / DAY);
  const wd = (((d + firstWeekday) % 7) + 7) % 7;
  return wd >= 5 ? 'weekend' : 'weekday';
}

/** One schedule kept clean: { days, every, first, last } or { days, times }. Null when it gives no departure. */
export function normalizeSchedule(q = {}) {
  const days = DAY_KINDS.includes(q.days) ? q.days : 'daily';
  if (Array.isArray(q.times)) {
    const times = [...new Set(q.times.map(toSeconds).filter((s) => s != null))].sort((a, b) => a - b).map(clockText);
    return times.length ? { days, times } : null;
  }
  const first = toSeconds(q.first ?? q.from);
  if (first == null) return null;
  const last = toSeconds(q.last ?? q.to) ?? first;
  const every = clampN(num(q.every, 10), 1, 24 * 60);
  return { days, every, first: clockText(first), last: clockText(Math.max(first, last)) };
}
/** Seconds → 'hh:mm' (past midnight kept: '24:30'). */
const clockText = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;

/** A day's departures (s after its midnight) by its schedules of that kind of day (and the daily ones), sorted, unique. */
export function departureTimes(schedules = [], dayKind = 'weekday') {
  const out = new Set();
  for (const q0 of schedules) {
    const q = q0?.days && (q0.times || q0.first) ? q0 : normalizeSchedule(q0);
    if (!q || (q.days !== 'daily' && q.days !== dayKind)) continue;
    if (q.times) for (const t of q.times) out.add(toSeconds(t));
    else {
      const a = toSeconds(q.first), b = toSeconds(q.last), step = q.every * 60;
      for (let t = a; t <= b + 1e-6; t += step) out.add(Math.round(t));
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** The clock time of slot g of a daily list of departures (N a day, g counted from day 0's first). */
export const depAt = (deps, g) => {
  const N = deps.length;
  return Math.floor(g / N) * DAY + deps[((g % N) + N) % N];
};
/**
 * The last slot of a daily list departing at or before t (a day's late ones past midnight included; the list's last
 * before the next day's first, so the slots' times rise with g).
 */
export function slotAt(deps, t) {
  const N = deps.length;
  const d = Math.floor(t / DAY);
  for (let dd = d; dd >= d - 2; dd--) for (let k = N - 1; k >= 0; k--) if (dd * DAY + deps[k] <= t) return dd * N + k;
  return (d - 2) * N;
}

/**
 * When a vehicle in at `arrived` leaves a stop: at its scheduled time (it waits when early), or as soon as its least
 * dwell is over when it is late (it recovers what it can on the next run). scheduled null: as soon as it can.
 */
export function keepToTime(scheduled, arrived, least = 0) {
  const ready = arrived + Math.max(0, least);
  return scheduled == null || !Number.isFinite(scheduled) ? ready : Math.max(scheduled, ready);
}

/** One line kept clean (k: its place in the list). Its stations as given (the service drops ids it cannot find). */
export function normalizeLine(l = {}, k = 0) {
  const mode = TRANSPORT_MODES.includes(l.mode) ? l.mode : (VEHICLE_KINDS[l.vehicle?.kind]?.mode ?? 'road');
  const kinds = kindsOfMode(mode);
  const kind = kinds.includes(l.vehicle?.kind) ? l.vehicle.kind : DEFAULT_KIND[mode];
  const V = VEHICLE_KINDS[kind];
  const name = String(l.name ?? '').trim().slice(0, 60) || `Line ${k + 1}`;
  const stops = (Array.isArray(l.stops) ? l.stops : [])
    .map((q) => (typeof q === 'string' ? { station: q } : q))
    .filter((q) => q && String(q.station ?? '').trim())
    .map((q) => ({ station: String(q.station).trim(), ...(Number.isFinite(+q.dwell) && q.dwell !== null && q.dwell !== '' ? { dwell: clampN(+q.dwell, 0, 6 * 3600) } : {}) }));
  return {
    id: String(l.id ?? '').trim() || `line-${slug(name) || k + 1}`,
    name,
    mode,
    vehicle: {
      kind,
      capacity: Math.round(clampN(num(l.vehicle?.capacity, V.capacity), 1, 5000)),
      speed: clampN(num(l.vehicle?.speed, V.speed), 0.5, 350),
    },
    stops,
    pattern: PATTERNS.includes(l.pattern) ? l.pattern : 'there-and-back',
    schedules: (Array.isArray(l.schedules) ? l.schedules : []).map(normalizeSchedule).filter(Boolean),
    fleet: Math.round(clampN(num(l.fleet, 0), 0, 200)),
    demand: clampN(num(l.demand, 0), 0, 10000),
  };
}

/**
 * The scene's transport data kept clean: { lines, firstWeekday } (an old scene with none: no lines). firstWeekday null:
 * by the calendar (the world's year: firstWeekdayOf); a number 0..6 the scene's own.
 */
export function normalizeSceneTransport(t = {}) {
  const lines = (Array.isArray(t?.lines) ? t.lines : []).map((l, k) => normalizeLine(l, k));
  const seen = new Set();
  for (const l of lines) {
    let id = l.id;
    for (let n = 2; seen.has(id); n++) id = `${l.id}-${n}`;
    l.id = id;
    seen.add(id);
  }
  const f = num(t?.firstWeekday, null);
  return { lines, firstWeekday: f == null ? null : Math.round(clampN(f, 0, 6)) };
}
