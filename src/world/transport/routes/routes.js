/**
 * The one route record of every transport kind (FEAT-236 SR2, FEAT-238 RT1; no three.js, no DOM): a railway, a road a
 * bus or a tram takes, a sea route a ferry or a ship sails, an air route a flight flies. A route is drawn in the
 * Terrain editor (Terrain › Polyline: ⛙ Route, 🛤 Railway, ⛴ Sea route; editor/terrainMode.js) and kept in its
 * terrain's brush layer (world/gen/terrain/terrainLayer.js D.routes, normalizeRoute), in the terrain's frame. This module is the
 * transport side of that record: its mode, the vehicles it takes, its stops (the stations on it), the geometry along
 * it (a point at s m along it, the nearest point to a place) and the snapping of a station to it.
 *
 * The record (world/gen/terrain/terrainLayer.js normalizeRoute: the terrain's fields first, then these):
 *
 *   { id, name, kind,                   kind: the terrain's (road | path | railway | river | sea | air)
 *     points: [[x, z], …], width, …     the terrain's fields (shoulder, surface, depth, lanes, height, station …)
 *     mode,                             the transport kind: rail | road | sea | air (MODE_OF_KIND[kind])
 *     vehicles: ['bus', …],             the vehicle kinds it takes (VEHICLE_KINDS of its mode; default: the mode's)
 *     stops: [stop, …],                 the stations on it, by their place along it (normalizeStop)
 *     loop,                             its last point joins its first (a circle line, a round voyage)
 *     altitude }                        an air route's cruising height (m over the sea; 0 for the others)
 *
 *   stop: { id, name, kind, s, lat, platforms, dwell, heading? }
 *     id         unique in the scene (lines refer to it: world/transport/routes/schedule.js)
 *     name       shown in the editor, on the boards, to the assistant
 *     kind       STOP_KINDS: railStation | metroStation | tramStop | busStop | port | pier | landingStage | beach |
 *                anchorage | airport
 *     s, lat     its place: s m along the route from its first point, lat m to its left (+) or right (−)
 *     platforms  its platforms (a station), berths (a port, a pier), gates (an airport): how many vehicles at once
 *     dwell      the least time a vehicle stands there (s): the passengers off and on
 *     heading    a stop on a sea route: the way its boat lies there (rad, atan2(dz, dx)); its place (s, lat) is its moor
 *                point, the water alongside its quay (WP-SEASTOP: world/transport/sea/seaStops.js)
 *
 * An old record (no mode, vehicles or stops) reads as one with none of its own: its mode from its kind, its mode's
 * vehicles, its stops [] — and its old `station: 'bus' | 'train'` (a station at each end) as two stops at its ends
 * (routeStops: derived, not written into it).
 *
 * Airports (WP-RT5, built on this): an airport is a stop of kind 'airport' on an 'air' route (its platforms its
 * gates), placed at the route's ends; its runways, taxiways and stands are an optional `layout` of the stop
 * (air/layout.js: by parameters, or its own), and a flight a line of mode 'air' (world/transport/routes/schedule.js) whose
 * service vehicle (world/transport/routes/service.js) flies the phases of a flight (air/flights.js, air/flightPhases.js).
 *
 *   MODE_OF_KIND, TRANSPORT_MODES, VEHICLE_KINDS, STOP_KINDS
 *   normalizeTransport(r, kind)    the transport fields of a record (world/gen/terrain/terrainLayer.js normalizeRoute spreads them)
 *   normalizeStop(q, k, route)     one stop kept clean
 *   routeStops(route)              its stops, the old station at its ends included
 *   polyline(route)                { pts, cum, length } (its loop closed)
 *   pointAt(route, s, lat)         { x, z, heading (rad, atan2(dz, dx)), dx, dz }
 *   nearestOn(route, x, z)         { s, lat, d } (d: the distance to its line)
 *   snapToRoute(routes, x, z, reach, mode?)   the route nearest within reach (m beyond its half width): { route, s, lat, d } | null
 *   stopPlace(route, stop)         where a stop stands: { x, z, heading }
 *   addStop(route, stop)           a new route with the stop on it (its id made unique), the stops in their order along it
 *   stationsOf(routes)             Map id → { stop, route }: every station of a scene's routes (lines name them)
 *   stopId(name, taken)            an id for a new stop
 */

import { normalizeAirportLayout } from '../air/layout.js';

/** The transport kinds, and each terrain kind's. */
export const TRANSPORT_MODES = ['rail', 'road', 'sea', 'air'];
export const MODE_OF_KIND = { railway: 'rail', road: 'road', path: 'road', river: 'sea', sea: 'sea', air: 'air' };

/** The vehicle kinds by mode: cruise speed (m/s), seats and standing room (capacity), length (m). */
export const VEHICLE_KINDS = {
  bus: { mode: 'road', label: 'Bus', speed: 10, capacity: 70, length: 12 },
  coach: { mode: 'road', label: 'Coach', speed: 20, capacity: 50, length: 13 },
  tram: { mode: 'road', label: 'Tram', speed: 9, capacity: 160, length: 30, also: ['rail'] },
  train: { mode: 'rail', label: 'Train', speed: 22.2, capacity: 300, length: 61.5 },
  metro: { mode: 'rail', label: 'Metro', speed: 16, capacity: 600, length: 90 },
  ferry: { mode: 'sea', label: 'Ferry', speed: 5, capacity: 200, length: 40 },
  boat: { mode: 'sea', label: 'Boat', speed: 2, capacity: 10, length: 6 },
  ship: { mode: 'sea', label: 'Ship', speed: 6, capacity: 400, length: 60 },
  plane: { mode: 'air', label: 'Plane', speed: 70, capacity: 76, length: 31.7 },
  helicopter: { mode: 'air', label: 'Helicopter', speed: 50, capacity: 12, length: 17 },
};
/** The kinds a mode takes. */
export const kindsOfMode = (mode) => Object.keys(VEHICLE_KINDS).filter((k) => VEHICLE_KINDS[k].mode === mode || VEHICLE_KINDS[k].also?.includes(mode));
const DEFAULT_VEHICLES = { rail: ['train'], road: ['bus'], sea: ['ferry'], air: ['plane'] };

/** The station kinds: the modes they stand on, their platforms (berths, gates) and dwell (s) by default. */
export const STOP_KINDS = {
  railStation: { label: 'Railway station', modes: ['rail'], platforms: 2, dwell: 45 },
  metroStation: { label: 'Metro station', modes: ['rail'], platforms: 2, dwell: 25 },
  tramStop: { label: 'Tram stop', modes: ['road', 'rail'], platforms: 1, dwell: 20 },
  busStop: { label: 'Bus stop', modes: ['road'], platforms: 1, dwell: 20 },
  port: { label: 'Port (quay)', modes: ['sea'], platforms: 2, dwell: 300 },
  pier: { label: 'Pier', modes: ['sea'], platforms: 1, dwell: 120 },
  landingStage: { label: 'Landing stage', modes: ['sea'], platforms: 1, dwell: 90 },
  beach: { label: 'Beach', modes: ['sea'], platforms: 1, dwell: 120 },
  anchorage: { label: 'Anchorage', modes: ['sea'], platforms: 4, dwell: 600 },
  airport: { label: 'Airport', modes: ['air'], platforms: 4, dwell: 2700 },
};
/** A mode's own station kind (a new stop's, and an old route's ends). */
export const STOP_OF_MODE = { rail: 'railStation', road: 'busStop', sea: 'pier', air: 'airport' };

const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const bool = (v) => v === true || v === 'true' || v === 'yes' || v === 1 || v === '1';
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

/** An id for a new stop: 'stop-<its name>', made unique against the ids taken (a Set or an array). */
export function stopId(name, taken = []) {
  const T = taken instanceof Set ? taken : new Set(taken);
  const base = `stop-${slug(name) || 'x'}`;
  let id = base;
  for (let n = 2; T.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** One stop kept clean (k: its place in the list; route: the route it is on, for its default kind and its length). */
export function normalizeStop(q = {}, k = 0, route = null) {
  const mode = route?.mode ?? MODE_OF_KIND[route?.kind] ?? 'road';
  const kind = STOP_KINDS[q.kind] && STOP_KINDS[q.kind].modes.includes(mode) ? q.kind : STOP_OF_MODE[mode];
  const def = STOP_KINDS[kind];
  const name = String(q.name ?? '').trim().slice(0, 60) || `${def.label} ${k + 1}`;
  const L = route?.points?.length >= 2 ? polyline(route).length : Infinity;
  return {
    id: String(q.id ?? '').trim().slice(0, 60) || stopId(name),
    name,
    kind,
    s: r3(clampN(num(q.s, 0), 0, L)),
    lat: r3(clampN(num(q.lat, 0), -200, 200)),
    platforms: Math.round(clampN(num(q.platforms, def.platforms), 1, 64)),
    dwell: r3(clampN(num(q.dwell, def.dwell), 0, 6 * 3600)),
    // (an airport's runways, taxiways and gates: by its parameters or a layout of its own, WP-RT5: air/layout.js)
    ...(kind === 'airport' && q.layout && typeof q.layout === 'object' ? { layout: normalizeAirportLayout(q.layout) } : {}),
    // (a stop on a sea route: the way its boat lies at its moor point (rad, as a route's heading), WP-SEASTOP: sea/seaStops.js)
    ...(mode === 'sea' && q.heading != null && q.heading !== '' && Number.isFinite(+q.heading) ? { heading: r3(Math.atan2(Math.sin(+q.heading), Math.cos(+q.heading))) || 0 } : {}),
  };
}

/**
 * The transport fields of a route record of terrain kind `kind` (world/gen/terrain/terrainLayer.js normalizeRoute spreads them
 * after its own): mode, vehicles, stops, loop, altitude.
 */
export function normalizeTransport(r = {}, kind = r.kind) {
  const mode = MODE_OF_KIND[kind] ?? 'road';
  const ok = kindsOfMode(mode);
  const vehicles = [...new Set((Array.isArray(r.vehicles) ? r.vehicles : []).filter((v) => ok.includes(v)))];
  const base = { kind, mode, points: r.points ?? [] };
  const stops = (Array.isArray(r.stops) ? r.stops : []).map((q, k) => normalizeStop(q, k, base));
  // (ids unique within the route: a pasted stop gets a new one)
  const seen = new Set();
  for (const q of stops) {
    if (seen.has(q.id)) q.id = stopId(q.name, seen);
    seen.add(q.id);
  }
  stops.sort((a, b) => a.s - b.s);
  return {
    mode,
    vehicles: vehicles.length ? vehicles : DEFAULT_VEHICLES[mode].slice(),
    stops,
    loop: bool(r.loop),
    altitude: mode === 'air' ? r3(clampN(num(r.altitude, 900), 30, 13000)) : 0,
  };
}

/** A route's stops: its own, else (an old record) its station at its ends. */
export function routeStops(route) {
  if (route?.stops?.length) return route.stops;
  const st = route?.station;
  if (!st || st === 'none' || !(route.points?.length >= 2)) return [];
  const kind = st === 'train' ? 'railStation' : 'busStop';
  const L = polyline(route).length;
  return [0, L].map((s, k) => ({ id: `${route.id}:end${k}`, name: `${route.name} ${k ? 'end' : 'start'}`, kind, s: r3(s), lat: 0, platforms: STOP_KINDS[kind].platforms, dwell: STOP_KINDS[kind].dwell, legacy: true }));
}

/* ------------------------------------------------------------------ geometry along a route */

const LINES = new WeakMap();
/** Its points as a line: { pts, cum (m along it at each point), length } (a loop: closed back to its first point). */
export function polyline(route) {
  const P = route?.points ?? [];
  const hit = LINES.get(P);
  // (kept per points array; a point moved in place since: made again)
  if (hit && hit.loop === !!route.loop && hit.n === P.length && hit.key === `${P[0]}|${P[P.length - 1]}|${P[P.length >> 1]}`) return hit;
  const pts = P.map((p) => [+p[0], +p[1]]);
  if (route?.loop && pts.length > 2) pts.push(pts[0].slice());
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const out = { pts, cum, length: cum[cum.length - 1] ?? 0, loop: !!route?.loop, n: P.length, key: `${P[0]}|${P[P.length - 1]}|${P[P.length >> 1]}` };
  if (Array.isArray(P)) LINES.set(P, out);
  return out;
}

/** The point s m along a route, lat m to its left: { x, z, heading, dx, dz } (dx, dz: its way there, unit). */
export function pointAt(route, s, lat = 0, out = {}) {
  const { pts, cum, length } = polyline(route);
  if (pts.length < 2) return Object.assign(out, { x: pts[0]?.[0] ?? 0, z: pts[0]?.[1] ?? 0, heading: 0, dx: 1, dz: 0 });
  const t = route.loop && length > 0 ? ((s % length) + length) % length : clampN(s, 0, length);
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= t) lo = m;
    else hi = m;
  }
  const a = pts[lo], b = pts[hi];
  const L = cum[hi] - cum[lo];
  const f = L > 0 ? (t - cum[lo]) / L : 0;
  const dx = L > 0 ? (b[0] - a[0]) / L : 1, dz = L > 0 ? (b[1] - a[1]) / L : 0;
  // (its left: +z is south, so the left of the way (dx, dz) seen from above is (dz, −dx))
  out.x = a[0] + (b[0] - a[0]) * f + dz * lat;
  out.z = a[1] + (b[1] - a[1]) * f - dx * lat;
  out.dx = dx;
  out.dz = dz;
  out.heading = Math.atan2(dz, dx);
  return out;
}

/** The nearest point of a route's line to (x, z): { s, lat (+: its left), d }. */
export function nearestOn(route, x, z) {
  const { pts, cum } = polyline(route);
  let best = { s: 0, lat: 0, d: Infinity };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const L2 = ex * ex + ez * ez;
    const f = L2 > 0 ? clampN(((x - a[0]) * ex + (z - a[1]) * ez) / L2, 0, 1) : 0;
    const px = a[0] + ex * f, pz = a[1] + ez * f;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) {
      const L = Math.sqrt(L2) || 1;
      // (left of the way, as pointAt: (dz, −dx))
      const lat = ((x - px) * ez - (z - pz) * ex) / L;
      best = { s: cum[i - 1] + f * L, lat, d };
    }
  }
  return { s: r3(best.s), lat: r3(best.lat), d: best.d };
}

/**
 * The route nearest to (x, z) within reach (m beyond its half width), of a mode if given: { route, s, lat, d } | null
 * (as a water structure snaps to a water path: world/gen/terrain/pathStructures.js linkToPath). Its lat is kept within its half
 * width plus the platform's edge (a station beside the line, not off in a field).
 */
export function snapToRoute(routes = [], x, z, reach = 6, mode = null) {
  let best = null;
  for (const r of routes) {
    if (!(r?.points?.length >= 2)) continue;
    if (mode && (r.mode ?? MODE_OF_KIND[r.kind]) !== mode) continue;
    const q = nearestOn(r, x, z);
    const half = (r.width ?? 4) / 2;
    if (q.d > half + reach) continue;
    if (!best || q.d - half < best.d - (best.route.width ?? 4) / 2) best = { route: r, ...q };
  }
  if (best) {
    const edge = (best.route.width ?? 4) / 2 + 3;
    best.lat = r3(clampN(best.lat, -edge, edge));
  }
  return best;
}

/**
 * Where a stop stands: on its route s m along it, lat m to its left; heading the route's there, or the stop's own (a stop
 * on a sea route: the way its boat lies at its moor point, WP-SEASTOP).
 */
export function stopPlace(route, stop) {
  const p = pointAt(route, +stop?.s || 0, +stop?.lat || 0);
  return { x: r3(p.x), z: r3(p.z), heading: Number.isFinite(stop?.heading) ? stop.heading : p.heading };
}

/** The route with the stop added (normalized, its id unique among the stops given in `taken` and its own), in order along it. */
export function addStop(route, stop, taken = []) {
  const T = new Set([...(taken instanceof Set ? taken : taken), ...(route.stops ?? []).map((q) => q.id)]);
  const q = normalizeStop(stop, route.stops?.length ?? 0, route);
  if (T.has(q.id) || !stop.id) q.id = stopId(q.name, T);
  const stops = [...(route.stops ?? []), q].sort((a, b) => a.s - b.s);
  return { ...route, stops };
}

/** Every station of a scene's routes: Map id → { stop, route } (an old route's ends included). */
export function stationsOf(routes = []) {
  const out = new Map();
  for (const r of routes) for (const q of routeStops(r)) if (!out.has(q.id)) out.set(q.id, { stop: q, route: r });
  return out;
}
