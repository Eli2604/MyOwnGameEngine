/**
 * The city's buses on a timetable (FEAT-238 RT2; no three.js): a bus of the city's traffic (world/transport/routes/traffic.js
 * addBus: round a loop of the roads, stopping at its stops) given departures from each of its stops by the clock, as a
 * line's (world/transport/routes/schedule.js); at a stop it keeps to them the service's way (keepToTime: in early it waits for
 * its time, late it leaves after its least dwell). With no timetable it stands its 20 s at each stop, as before.
 *
 *   timetableBus(c, { every, t0, first, last })   bus c leaves its first stop every `every` minutes from t0 (s of the
 *                                    city's clock; at least its round's time apart: one bus can do one round at a time);
 *                                    its other stops' times by its round at BUS_PACE and 20 s a stop, rounded up to 10 s;
 *                                    first, last ('hh:mm' or s of the day): its day's first and last departure (none:
 *                                    round the clock). The scene gives it (WP-TR2: a city's `buses: { every, first,
 *                                    last }`, world/life/life.js; the Port city's hourly)
 *   busTimetableOf(spec)            a city's `buses` setting → timetableBus's options, or null (true/false: none)
 *   nextBusAt(c, st, t)              its next scheduled departure from stop st at or after t (null: no timetable)
 *   busDue(c, st, t)                 its scheduled departure from stop st, in at t (at its first stop: a round begun)
 *   scheduledAt(c, st)               the same on the round it is on, nothing changed
 *   BUS_DWELL                        its least time at a stop (s)
 */
import { toSeconds, DAY } from './schedule.js';

export const BUS_DWELL = 20;
/** Its pace between stops in the timetable (m/s): slower than its cruise, for the lights and the junctions (in early, it waits). */
export const BUS_PACE = 4;

export function timetableBus(c, { every = 10, t0 = 0, first = null, last = null } = {}) {
  if (!c?.stops?.length || !(c.loopLen > 0)) return null;
  const round = c.loopLen / BUS_PACE + c.stops.length * BUS_DWELL;
  const period = Math.max(every * 60, Math.ceil(round / 60) * 60);
  // (from its first stop: the run to each, the stops between, its dwell there)
  const at0 = c.stops[0].at;
  const offs = c.stops.map((st, k) => {
    const run = (((st.at - at0) % c.loopLen) + c.loopLen) % c.loopLen;
    return Math.ceil((run / BUS_PACE + k * BUS_DWELL) / 10) * 10 + (k ? BUS_DWELL : 0);
  });
  const day = (v) => (v == null ? null : toSeconds(v));
  c.timetable = { t0, period, offs, first: day(first), last: day(last) };
  return c.timetable;
}

/** How late (s) a bus may come to its first stop and still take that round's slot; later, it takes the next. */
export const BUS_LATE = 120;

/**
 * Its scheduled departure from stop st, the bus in at t: at its first stop the round it now begins (the first slot not
 * more than BUS_LATE behind t, after the round it did last), at the others that round's. Null: no timetable, or no round
 * begun yet.
 */
export function busDue(c, st, t) {
  const T = c?.timetable;
  const off = T?.offs?.[st?.k];
  if (off == null) return null;
  if (st.k === 0 && !(Math.abs(t - (T.lapT ?? -Infinity)) < 1)) {
    T.lap = inHours(T, Math.max((T.lap ?? -1) + 1, Math.ceil((t - BUS_LATE - T.t0 - off) / T.period)));
    T.lapT = t;
  }
  return scheduledAt(c, st);
}
/** The first round from lap on that leaves its first stop within its day's hours (first..last). */
function inHours(T, lap) {
  if (T.first == null && T.last == null) return lap;
  const a = T.first ?? 0, b = T.last ?? DAY;
  for (let k = 0; k < 2000; k++, lap++) {
    const tod = (((T.t0 + lap * T.period) % DAY) + DAY) % DAY;
    if (tod >= a - 1e-6 && tod <= b + 1e-6) return lap;
  }
  return lap;
}

/** Its next scheduled departure from stop st at or after t (its rounds in its hours); null: no timetable. */
export function nextBusAt(c, st, t) {
  const T = c?.timetable;
  const off = T?.offs?.[st?.k];
  if (off == null) return null;
  const lap = inHours(T, Math.max(T.lap ?? 0, Math.ceil((t - T.t0 - off) / T.period)));
  return T.t0 + lap * T.period + off;
}

/** A city's `buses` setting (scene data) → timetableBus's options: { every (min), first, last }; null: none (true, false). */
export function busTimetableOf(spec) {
  if (!spec || typeof spec !== 'object') return null;
  const every = +spec.every;
  if (!(every > 0)) return null;
  const first = toSeconds(spec.first ?? null);
  return { every, t0: first ?? 0, first: first ?? null, last: toSeconds(spec.last ?? null) };
}

/** Its scheduled departure from stop st on the round it is on (null: none begun). */
export function scheduledAt(c, st) {
  const T = c?.timetable;
  const off = T?.offs?.[st?.k];
  if (off == null || !(T.lap >= 0)) return null;
  return T.t0 + T.lap * T.period + off;
}
