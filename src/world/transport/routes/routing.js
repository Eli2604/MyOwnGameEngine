/**
 * The routing panel's model (FEAT-238 RT4; no three.js, no DOM): what editor/routingPanel.js shows and the assistant's
 * transport tools (editor/assistantTransport.js) read, from a scene's routes (world/transport/routes/routes.js) and lines
 * (world/transport/routes/schedule.js) through the one service (world/transport/routes/service.js).
 *
 *   networkOf(routes, transport)            the network: routes by mode (their stations), stations (the lines calling
 *                                           there), lines (their stations' names, vehicle, timetable in words)
 *   lineTable(routes, transport, lineId, o) a line's timetable for one day: its stations with their distance along it,
 *                                           and each direction's trips, each station's arrival and departure (s)
 *                                           o: { day (the day's index: its midnight day × 86400), dayKind, year (the
 *                                           world's: its first weekday by the calendar unless the scene sets one) }
 *   timeDistance(table)                     the time–distance graph's series: [{ trip, dir, points: [[t, d], …] }]
 *   graphPaths(td, { w, h, t0, t1 })        the graph drawn in a box: SVG paths a trip, the stations' rows, the hours
 *   previewService(routes, transport, t, year)   a service run up to clock t (what is on the way then: its vehicles placed)
 *   departures(svc, station, t, n)          a station's departure board: [{ line, to, time, expected, delay, vehicle }]
 *   stationBoards(svc, t, n)                every station's board with its place (a sign in the world reads it)
 *   liveCounts(svc, window)                 vehicles (running, at a station), on-time share and average delay of the
 *                                           departures of the last `window` s, passengers boarded and waiting
 *   moveLineStop, insertLineStop, removeLineStop   a line's stations changed (the panel's edits; any route's station)
 *   registerRoadTraffic(api), roadTraffic() the road traffic's hook (WP-RT3, world/life/): its density curve and mix of
 *                                           a road and its live counts, shown by the panel when it is registered
 *
 * Times are clock seconds (since the year's first midnight); clock text by schedule.js hhmm.
 */
import { stationsOf, routeStops, polyline, pointAt, MODE_OF_KIND, TRANSPORT_MODES, STOP_KINDS, VEHICLE_KINDS } from './routes.js';
import { normalizeSceneTransport, dayKindOf, firstWeekdayOf, hhmm, DAY } from './schedule.js';
import { makeService, stepService, boardAt, SERVICE } from './service.js';

const r1 = (v) => Math.round(v * 10) / 10;

/** A schedule in words: 'every 10 min 06:00–22:00 (daily)' or '07:15 08:15 (weekday)'. */
export const scheduleText = (q) => `${q.times ? q.times.join(' ') : `every ${q.every} min ${q.first}–${q.last}`} (${q.days})`;

/** The network: { modes: { rail: [route…], … }, routes, stations, lines } (stations and lines by name, with their ids). */
export function networkOf(routes = [], transport = {}) {
  const T = normalizeSceneTransport(transport);
  const st = stationsOf(routes);
  const callsAt = new Map();
  for (const l of T.lines) for (const q of l.stops) (callsAt.get(q.station) ?? callsAt.set(q.station, []).get(q.station)).push(l.name);
  const R = routes
    .filter((r) => r?.points?.length >= 2)
    .map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      mode: r.mode ?? MODE_OF_KIND[r.kind] ?? 'road',
      length: Math.round(polyline(r).length),
      loop: !!r.loop,
      stations: routeStops(r).map((q) => ({ id: q.id, name: q.name, kind: q.kind, s: q.s })),
    }));
  const modes = Object.fromEntries(TRANSPORT_MODES.map((m) => [m, R.filter((r) => r.mode === m)]));
  const stations = [...st.values()].map(({ stop, route }) => ({ id: stop.id, name: stop.name, kind: stop.kind, label: STOP_KINDS[stop.kind]?.label ?? stop.kind, route: route.name, routeId: route.id, platforms: stop.platforms, dwell: stop.dwell, lines: callsAt.get(stop.id) ?? [] }));
  const lines = T.lines.map((l) => ({
    id: l.id,
    name: l.name,
    mode: l.mode,
    vehicle: l.vehicle.kind,
    capacity: l.vehicle.capacity,
    pattern: l.pattern,
    stations: l.stops.map((q) => st.get(q.station)?.stop.name ?? `${q.station} (missing)`),
    stationIds: l.stops.map((q) => q.station),
    missing: l.stops.filter((q) => !st.has(q.station)).map((q) => q.station),
    timetable: l.schedules.map(scheduleText).join('; ') || 'no departures',
    fleet: l.fleet,
    demand: l.demand,
  }));
  return { modes, routes: R, stations, lines };
}

/** The day (its index) of a kind (weekday | weekend) nearest after day 0; any other kind: day 0. */
function dayOfKind(kind, firstWeekday) {
  if (kind !== 'weekday' && kind !== 'weekend') return 0;
  for (let d = 0; d < 7; d++) if (dayKindOf(d * DAY + 1, firstWeekday) === kind) return d;
  return 0;
}

/**
 * A line's timetable for one day: { line, day, dayKind, length (m, there), stations: [{ id, name, d }], dirs: [{ dir,
 * order: [names], trips: [{ id, dep, times: [{ station, name, d, arr, dep }] }] }], errors }. null: no such line.
 * The times are the service's own (its legs' scheduled runs, the stations' dwells), clock seconds of that day.
 */
export function lineTable(routes = [], transport = {}, lineId, o = {}) {
  const T = normalizeSceneTransport(transport);
  const line = T.lines.find((l) => l.id === lineId || l.name === lineId);
  if (!line) return null;
  // (the year's first weekday: the scene's, else the calendar's for o.year, WP-TR2)
  const fw = firstWeekdayOf(T, o.year);
  const day = Number.isFinite(+o.day) && o.day !== null && o.day !== '' ? Math.max(0, Math.floor(+o.day)) : dayOfKind(o.dayKind, fw);
  const svc = makeService({ routes, transport: { ...T, lines: [line] }, t: day * DAY, year: o.year });
  const L = svc.lines[0];
  const out = { line: line.name, id: line.id, day, dayKind: dayKindOf(day * DAY + 1, fw), length: 0, stations: [], dirs: [], errors: svc.errors.slice() };
  if (!L) return out;
  // (the distance along the line of each station, its first direction's legs)
  const d = [0];
  L.legs[0].forEach((leg, k) => (d[k + 1] = d[k] + leg.len));
  const length = d[d.length - 1];
  out.length = Math.round(length);
  out.stations = L.st.map((s, i) => ({ id: s.id, name: s.name, d: Math.round(d[i]) }));
  out.dirs = L.dirs.map((ord, dir) => {
    // (along the line: the first direction's k-th stop (a loop's last, its first again: the whole length); the way
    // back each station at its own distance from the first, so both directions share one axis)
    const at = ord.map((i, k) => (dir === 0 ? d[k] : d[i]));
    const trips = svc.trips
      .filter((q) => q.L === L && q.dir === dir && Math.floor(q.dep / DAY) === day)
      .map((q) => ({ id: q.id, dep: q.dep, times: q.times.map((tt, k) => ({ station: L.st[ord[k]].id, name: L.st[ord[k]].name, d: Math.round(at[k]), arr: tt.arr, dep: tt.dep })) }));
    return { dir, order: ord.map((i) => L.st[i].name), trips };
  });
  return out;
}

/**
 * The time–distance graph of a timetable: each trip a line of [t, d] points (its run between stations, its dwell at
 * each: a flat step), and the axes: { series: [{ trip, dir, points }], t0, t1, length, stations: [{ name, d }] }.
 */
export function timeDistance(table) {
  const series = [];
  let t0 = Infinity, t1 = -Infinity;
  for (const D of table?.dirs ?? []) {
    for (const trip of D.trips) {
      const pts = [];
      for (const s of trip.times) {
        if (s.arr != null) pts.push([s.arr, s.d]);
        if (s.dep != null && s.dep !== s.arr) pts.push([s.dep, s.d]);
      }
      for (const [t] of pts) (t0 = Math.min(t0, t)), (t1 = Math.max(t1, t));
      series.push({ trip: trip.id, dir: D.dir, points: pts });
    }
  }
  return { series, t0: Number.isFinite(t0) ? t0 : 0, t1: Number.isFinite(t1) ? t1 : 0, length: table?.length ?? 0, stations: (table?.stations ?? []).map((s) => ({ name: s.name, d: s.d })) };
}

/**
 * A service run up to clock t from far enough before it that every vehicle on the way at t is (its longest trip and
 * half an hour, at most four hours): the preview of a time of day. → svc (svc.preview true).
 */
export function previewService(routes = [], transport = {}, t = 8 * 3600, year = 2026) {
  let longest = 0;
  const probe = makeService({ routes, transport, t: Math.floor(t / DAY) * DAY, year });
  for (const L of probe.lines) for (const legs of L.legs) longest = Math.max(longest, legs.reduce((s, g) => s + g.run, 0) + L.st.reduce((s, q) => s + q.dwell, 0));
  const back = Math.min(4 * 3600, longest + 1800);
  const svc = makeService({ routes, transport, t: Math.max(0, t - back), year });
  stepService(svc, t - svc.t);
  svc.preview = true;
  return svc;
}

/** A station (id or name) of a service: its id, or null. */
export function stationIdOf(svc, key) {
  if (svc.stations.has(key)) return key;
  const k = String(key ?? '').trim().toLowerCase();
  for (const [id, { stop }] of svc.stations) if (stop.name.toLowerCase() === k) return id;
  return null;
}

/**
 * A station's departure board from clock t: [{ line, to, time ('hh:mm'), expected ('hh:mm'), delay (whole minutes
 * late; 0 on time), vehicle }], the next n.
 */
export function departures(svc, station, t = svc.t, n = 6) {
  const id = stationIdOf(svc, station);
  if (!id) return [];
  // (the service's board, world/transport/routes/service.js boardAt, its expected time also from how far behind a vehicle on
  // its way is now: one held at a signal shows late before it comes in)
  return boardAt(svc, id, t, n).map((b) => {
    const v = b.vehicle ? svc.vehicles.find((u) => u.id === b.vehicle) : null;
    const expected = Math.max(b.expected, b.time + (v ? lateNow(svc, v) : 0));
    const late = Math.max(0, expected - b.time);
    return { line: b.line, to: b.to, time: hhmm(b.time), expected: hhmm(expected), delay: late > SERVICE.late ? Math.round(late / 60) || 1 : 0, vehicle: b.vehicle };
  });
}
/** How late a vehicle on its way is now (s): the clock past where its timetable has it on its leg. */
function lateNow(svc, v) {
  if (v.phase !== 'run' || !v.trip || !v.leg) return 0;
  const T0 = v.trip.times[v.k].dep, T1 = v.trip.times[v.k + 1].arr;
  const due = T0 + ((T1 - T0) * v.s) / Math.max(1e-6, v.leg.len);
  return Math.max(0, svc.t - due);
}

/** Every station's board with its place (the world's frame): [{ station, name, kind, x, z, heading, rows }]. */
export function stationBoards(svc, t = svc.t, n = 4) {
  const out = [];
  for (const [id, { stop, route }] of svc.stations) {
    const rows = departures(svc, id, t, n);
    const p = pointAt(route, stop.s, stop.lat);
    out.push({ station: id, name: stop.name, kind: stop.kind, x: r1(p.x), z: r1(p.z), heading: p.heading, rows });
  }
  return out;
}

/**
 * The live counts of a service: { vehicles, running, atStations, onTime (share of the departures of the last `window`
 * s that left within SERVICE.late of their time; null: none), avgDelay (s, of those), departures, boarded, alighted,
 * waiting, byLine: [{ line, vehicles, avgDelay }] }.
 */
export function liveCounts(svc, window = 3600) {
  if (!svc) return null;
  const V = svc.vehicles;
  const dep = svc.log.filter((e) => e.what === 'depart' && e.t >= svc.t - window);
  const late = dep.map((e) => Math.max(0, e.late));
  let waiting = 0;
  for (const q of svc.waiting.values()) waiting += q.length;
  const byLine = svc.lines.map((L) => {
    const mine = V.filter((v) => v.L === L);
    const d = dep.filter((e) => e.line === L.line.id).map((e) => Math.max(0, e.late));
    return { line: L.line.name, vehicles: mine.length, running: mine.filter((v) => v.phase === 'run').length, avgDelay: d.length ? r1(d.reduce((a, b) => a + b, 0) / d.length) : 0 };
  });
  return {
    vehicles: V.length,
    running: V.filter((v) => v.phase === 'run').length,
    atStations: V.filter((v) => v.phase === 'dwell').length,
    onTime: dep.length ? r1((100 * late.filter((x) => x <= SERVICE.late).length) / dep.length) / 100 : null,
    avgDelay: late.length ? r1(late.reduce((a, b) => a + b, 0) / late.length) : 0,
    departures: dep.length,
    boarded: svc.stats.boarded,
    alighted: svc.stats.alighted,
    waiting,
    byLine,
  };
}

/**
 * The graph drawn: each series clipped to the window [t0, t1] and scaled to a box w × h (time across, distance down
 * from the first station at the top): [{ trip, dir, d: 'M x y L …' }], and the stations' rows [{ name, y }].
 */
export function graphPaths(td, { w = 360, h = 180, t0 = td.t0, t1 = td.t1 } = {}) {
  const span = Math.max(60, t1 - t0), len = Math.max(1, td.length);
  const X = (t) => r1(((t - t0) / span) * w), Y = (d) => r1((d / len) * h);
  const out = [];
  for (const S of td.series) {
    const P = S.points;
    if (!P.length || P[P.length - 1][0] < t0 || P[0][0] > t1) continue;
    out.push({ trip: S.trip, dir: S.dir, d: P.map(([t, d], k) => `${k ? 'L' : 'M'}${X(t)} ${Y(d)}`).join(' ') });
  }
  return { paths: out, rows: td.stations.map((s) => ({ name: s.name, y: Y(s.d) })), ticks: hourTicks(t0, t1).map((t) => ({ t, x: X(t), label: hhmm(t) })) };
}
/** The whole hours in [t0, t1] (at most 12: every other one, or every third, when the window is wide). */
function hourTicks(t0, t1) {
  const out = [];
  const step = (t1 - t0) / 3600 > 12 ? 3 * 3600 : (t1 - t0) / 3600 > 6 ? 2 * 3600 : 3600;
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) out.push(t);
  return out;
}

/* ------------------------------------------------------------------ a line's stations, changed (the panel's edits) */

/** The scene's transport with line lineId's stations changed by fn(stops) → stops; null: no such line. */
function withStops(transport, lineId, fn) {
  const T = normalizeSceneTransport(transport);
  const l = T.lines.find((q) => q.id === lineId);
  if (!l) return null;
  l.stops = fn(l.stops.map((q) => ({ ...q })));
  return normalizeSceneTransport(T);
}
/** Its station at i moved to j. */
export const moveLineStop = (transport, lineId, i, j) =>
  withStops(transport, lineId, (S) => {
    if (i < 0 || i >= S.length || j < 0 || j >= S.length) return S;
    const [q] = S.splice(i, 1);
    S.splice(j, 0, q);
    return S;
  });
/** A station (of any route: a line may cross from one route to another) put in at `at` (default: its end). */
export const insertLineStop = (transport, lineId, station, at = Infinity) =>
  withStops(transport, lineId, (S) => (S.splice(Math.max(0, Math.min(S.length, at)), 0, { station }), S));
/** Its station at i taken out (a line keeps two at least). */
export const removeLineStop = (transport, lineId, i) => withStops(transport, lineId, (S) => (S.length > 2 ? S.filter((_, k) => k !== i) : S));

/* ------------------------------------------------------------------ the road traffic's hook (WP-RT3) */

let TRAFFIC = null;
/**
 * The road traffic (WP-RT3, world/life/) registers here what the routing panel shows of a road and in Play:
 *   api = {
 *     read(scene, routeId)         → { density: [24 numbers: vehicles an hour by the hour], mix: { car: share, … } } | null
 *     write(scene, routeId, { density?, mix? })   a road's curve or mix changed (the panel's edit; one undo step its caller's)
 *     counts(world)                → { avgSpeed (m/s), queues: [{ route, name, length (m), vehicles }] } | null
 *   }
 * Each is optional. registerRoadTraffic(null) takes it away.
 */
export function registerRoadTraffic(api) {
  TRAFFIC = api && typeof api === 'object' ? api : null;
}
/** The road traffic's api, or null (not built yet: the panel says so). */
export const roadTraffic = () => TRAFFIC;

/** The vehicle kinds' labels (the panel's). */
export const vehicleLabel = (k) => VEHICLE_KINDS[k]?.label ?? k;
