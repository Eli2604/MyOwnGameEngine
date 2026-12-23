/**
 * The city's buses on a timetable (FEAT-238 RT2; no three.js): a bus of the city's traffic (world/transport/routes/traffic.js
 * addBus: round a loop of the roads, stopping at its stops) given departures from each of its stops by the clock, as a
 * line's (world/transport/routes/schedule.js); at a stop it keeps to them the service's way (keepToTime: in early it waits for
 * its time, late it leaves after its least dwell). With no timetable it stands its 20 s at each stop, as before.
 *
 *   timetableBus(c, { every, t0 })   bus c leaves its first stop every `every` minutes from t0 (s of the city's clock;
 *                                    at least its round's time apart: one bus can do one round at a time); its other
 *                                    stops' times by its round at BUS_PACE and 20 s a stop, rounded up to 10 s
 *   busDue(c, st, t)                 its scheduled departure from stop st, in at t (at its first stop: a round begun)
 *   scheduledAt(c, st)               the same on the round it is on, nothing changed
 *   BUS_DWELL                        its least time at a stop (s)
 */
export const BUS_DWELL = 20;
/** Its pace between stops in the timetable (m/s): slower than its cruise, for the lights and the junctions (in early, it waits). */
export const BUS_PACE = 4;

export function timetableBus(c, { every = 10, t0 = 0 } = {}) {
  if (!c?.stops?.length || !(c.loopLen > 0)) return null;
  const round = c.loopLen / BUS_PACE + c.stops.length * BUS_DWELL;
  const period = Math.max(every * 60, Math.ceil(round / 60) * 60);
  // (from its first stop: the run to each, the stops between, its dwell there)
  const at0 = c.stops[0].at;
  const offs = c.stops.map((st, k) => {
    const run = (((st.at - at0) % c.loopLen) + c.loopLen) % c.loopLen;
    return Math.ceil((run / BUS_PACE + k * BUS_DWELL) / 10) * 10 + (k ? BUS_DWELL : 0);
  });
  c.timetable = { t0, period, offs };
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
    T.lap = Math.max((T.lap ?? -1) + 1, Math.ceil((t - BUS_LATE - T.t0 - off) / T.period));
    T.lapT = t;
  }
  return scheduledAt(c, st);
}
/** Its scheduled departure from stop st on the round it is on (null: none begun). */
export function scheduledAt(c, st) {
  const T = c?.timetable;
  const off = T?.offs?.[st?.k];
  if (off == null || !(T.lap >= 0)) return null;
  return T.t0 + T.lap * T.period + off;
}
