import { scatter, hasVegetation, VEG_KEYS, VEG_PARAMS } from '../../../models/vegetation.js';
import { reefCell, REEF_DEFAULTS, REEF_SURFACES } from './reef.js';
import { duneField } from './dunes.js';
import { DUNE_SURFACES, DUNE_SURFACE_KEYS, DUNE_DEFAULTS, duneFieldOptions } from './dunePaint.js';
import { applySwarm, eraseSwarms, normalizeSwarm, copySwarm } from './swarmPaint.js';
// (the ivy's kinds and defaults are the ivy model's own, world/gen/terrain/ivyPaint.js: one place for both)
import { IVY_KINDS, IVY_DEFAULTS } from './ivyPaint.js';
import { normalizeTransport } from '../../transport/routes/routes.js';
import { normalizeSeaRoute } from '../../transport/sea/drawnRoute.js';
import { normalizePathFields, pathHasLevels, pathFlow, pathSpeeds, pathProfile, profileAt, PATH_KIND_DEFAULTS, LINING_SURFACE, LINING_BANK } from './waterPaths.js';

/**
 * The brush layer of a terrain (world/gen/terrain/terrain.js): what the Terrain mode's brushes did to it
 * (editor/terrainMode.js), kept as a grid over the terrain and applied when it builds, after its
 * areas. Per cell (`cell` metres, in the terrain's frame: x and z from its centre, the grid
 * aligned on whole cells, cell (i, k) about x0 + (i + ½) cell):
 *
 *   h  a height delta (cm: raised +, lowered −; smoothing, flattening and roads write it too),
 *      laid over the ground smoothly (bilinear between the cells' centres);
 *   s  a painted surface (0: the areas' own; else 1 + its index in `surfaces`, a palette of the
 *      surface names of world/gen/terrain/terrain.js SURFACES, so saved scenes keep their meaning);
 *   v  painted vegetation (0: none; else 1 + its index in `vegs`: the settings of a stroke, trees
 *      by kind or a mix, their density and age, shrubs, flowers, stones as in models/vegetation.js;
 *      a painted cell's vegetation replaces the areas' there, an empty setting clears it: a road).
 *
 * Saved as the terrain's `params.layer` with the scene: the three channels run-length coded as
 * text ("0*812,25,31,0*40": a value, times how many), `water`: the level painted water stands at
 * (m above the base ground; a painted pond is dug at least 40 cm under it).
 *
 * The strokes (pure: the editor gives them the ground as it is now): raise, lower, smooth,
 * flatten, noise, paint (a surface), vegetation, erase, and roads (a polyline: a strip of a
 * surface, flattened along its smoothed line, its shoulders blending into the ground), and reefs
 * (PLAN3 HG: only under water, the bed shaped and its zones painted, world/gen/terrain/reef.js; each kept in
 * `reefs`: { id, name, points, radius, depth, crest, level, life, seed, box, area }, its sea life
 * made from it when the terrain builds), and dunes (the Dunes brush: rows shaped by the wind, a
 * blow-out, paths, marram grass, of a material, world/gen/terrain/dunePaint.js; each kept in `dunes`), and
 * swarms (the Swarm brush, PLAN3 HM d: insects or small fish schools as a population in a painted
 * region, world/gen/terrain/swarmPaint.js; each kept in `swarms`: { id, name, kind, discs, density, mix, seed,
 * box, area, near }; fish only under water; laid out when the terrain builds, spawned near the eye).
 */

export const LAYER_TOOLS = ['raise', 'lower', 'smooth', 'flatten', 'noise', 'paint', 'vegetation', 'erase', 'road', 'river', 'route', 'reef', 'dune', 'ivy', 'lava', 'lavaStream', 'lavaRiver', 'snow', 'avalanche', 'swarm'];
/** A river's limits: width (m), depth of its bed under the painted water (m), flow (m³/s; 0: by its fall, world/gen/terrain/waterPaths.js). */
export const RIVER_LIMITS = { width: [0.5, 60], depth: [0.2, 6], flow: [0, 1000] };
const clamp = (v, [lo, hi], d) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : d));
/** One river kept clean: { id, name, points: [[x, z], …], width, depth, flow, bank }. */
export function normalizeRiver(r = {}, k = 0) {
  const pts = (Array.isArray(r.points) ? r.points : []).map((p) => (Array.isArray(p) ? [+p[0], +p[1]] : [0, 0])).filter((p) => p.every(Number.isFinite));
  const name = String(r.name ?? `River ${k + 1}`).trim().slice(0, 60) || `River ${k + 1}`;
  return {
    id: String(r.id ?? '').trim() || `river-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || k + 1}`,
    name,
    points: pts,
    width: clamp(r.width, RIVER_LIMITS.width, 4),
    depth: clamp(r.depth, RIVER_LIMITS.depth, 0.8),
    flow: clamp(r.flow, RIVER_LIMITS.flow, 8),
    bank: String(r.bank ?? 'mud'),
    // (FEAT-235 W1: a water path's kind, banks, lining, levels, flow's source and mouth, each waypoint's own: world/gen/terrain/waterPaths.js)
    ...normalizePathFields(r, pts.length),
  };
}
/** The flow speed a river's cross-section gives (m/s): v = flow / (width × depth × 0.6) (flow 0: by its fall; no source: still). */
export function riverSpeed(r) {
  const a = Math.max(0.1, (r.width ?? 4) * (r.depth ?? 0.8) * 0.6);
  const Q = r.source === 'none' ? 0 : (r.flow ?? 8) > 0 ? r.flow ?? 8 : pathFlow(r);
  return Math.min(12, Q / a);
}
/** A route's kinds (the Terrain editor's Route tool): a highway (a wide paved strip), a railway
 *  (a ballast strip for tracks), a path (a narrow dirt strip) and a canal (a dug water channel); a sea route and an air
 *  route change no ground (their line only: ferries, ships, flights; world/transport/routes/routes.js). */
export const ROUTE_KINDS = ['road', 'railway', 'path', 'river', 'sea', 'air'];
/** Each route kind's defaults: width (m), shoulder (m, blending in), surface, depth (canal, m). */
export const ROUTE_DEFAULTS = {
  road: { width: 12, shoulder: 2, surface: 'paving', depth: 0.8, lanes: 4 },
  railway: { width: 4, shoulder: 1.5, surface: 'gravel', depth: 0.8, lanes: 2 },
  path: { width: 1.5, shoulder: 1, surface: 'soil', depth: 0.8, lanes: 1 },
  river: { width: 6, shoulder: 1, surface: 'water', depth: 1.2, lanes: 1 },
  sea: { width: 30, shoulder: 0, surface: 'water', depth: 3, lanes: 2 },
  air: { width: 60, shoulder: 0, surface: 'grass', depth: 0.8, lanes: 2 },
};
/** A route's limits: width (m), shoulder (m), depth of a canal's bed under the water (m), lanes, height (m). */
export const ROUTE_LIMITS = { width: [0.5, 60], shoulder: [0, 10], depth: [0.2, 6], lanes: [1, 8], height: [-30, 60] };
/** The route's waypoint features (the Terrain editor's Route and Railway tools; world/transport/routes/routeNet.js). */
export const ROUTE_STATIONS = ['none', 'bus', 'train'];
export const ROUTE_LIGHTS = ['none', 'right', 'middle'];
const ROUTE_SURFACES = ['grass', 'soil', 'mud', 'sand', 'gravel', 'paving', 'rock', 'volcanic', 'ash', 'snow', 'water', 'whiteSand', 'asphalt'];
/** One route kept clean: { id, name, kind, points: [[x, z], …], width, shoulder, surface, depth,
 *  lanes, height, station, roundabout, crossing, streetlight, waypoints, showcase }. The fields
 *  after depth are the route's waypoint features: lanes (how many lanes it has), height (m above
 *  the base: a bridge over what crosses under it; below 0: an underground way), station (none |
 *  bus | train), roundabout and crossing (procedurally generated at its waypoint: world/transport/routes/routeNet.js),
 *  streetlight (none | right | middle: lights along it), waypoints (waypoints for AI routing),
 *  showcase (a showcase object's name at its waypoint). Then its transport fields (FEAT-236 SR2 / FEAT-238 RT1,
 *  world/transport/routes/routes.js normalizeTransport): mode (rail | road | sea | air), vehicles, stops, loop, altitude. */
export function normalizeRoute(r = {}, k = 0) {
  const legacy = { highway: 'road', rail: 'railway', canal: 'river' };
  const raw = legacy[r.kind] ?? r.kind;
  // (a sea route, FEAT-236 SR1: a line over the water for the boats, the ground untouched; world/transport/sea/drawnRoute.js)
  // (with the transport fields every route has, WP-TR: its mode, vessels, named stops)
  if (raw === 'sea') { const sea = normalizeSeaRoute(r, k); return { ...sea, ...normalizeTransport({ ...r, points: sea.points }, 'sea'), loop: sea.loop }; }
  const kind = ROUTE_KINDS.includes(raw) ? raw : 'road';
  const def = ROUTE_DEFAULTS[kind];
  const pts = (Array.isArray(r.points) ? r.points : []).map((p) => (Array.isArray(p) ? [+p[0], +p[1]] : [0, 0])).filter((p) => p.every(Number.isFinite));
  const label = kind[0].toUpperCase() + kind.slice(1);
  const name = String(r.name ?? `${label} ${k + 1}`).trim().slice(0, 60) || `${label} ${k + 1}`;
  const bool = (v) => v === true || v === 'true' || v === 'yes' || v === 1 || v === '1';
  return {
    id: String(r.id ?? '').trim() || `route-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || k + 1}`,
    name,
    kind,
    points: pts,
    width: clamp(r.width, ROUTE_LIMITS.width, def.width),
    shoulder: clamp(r.shoulder, ROUTE_LIMITS.shoulder, def.shoulder),
    surface: ROUTE_SURFACES.includes(r.surface) ? r.surface : def.surface,
    depth: clamp(r.depth, ROUTE_LIMITS.depth, def.depth),
    lanes: Math.round(clamp(r.lanes ?? def.lanes, ROUTE_LIMITS.lanes, def.lanes ?? 2)),
    height: clamp(r.height, ROUTE_LIMITS.height, 0),
    station: ROUTE_STATIONS.includes(r.station) ? r.station : 'none',
    roundabout: bool(r.roundabout),
    crossing: bool(r.crossing),
    trafficLights: bool(r.trafficLights ?? r.trafficLight),
    trafficLight: bool(r.trafficLights ?? r.trafficLight),
    streetlight: ROUTE_LIGHTS.includes(r.streetlight) ? r.streetlight : 'none',
    waypoints: bool(r.waypoints),
    showcase: String(r.showcase ?? '').trim().slice(0, 40),
    // (one way along its points whatever its lanes, a dual carriageway's half; its markings the ground's own, not drawn
    // over it: the Port city's coast roads, src/world/gen/port/coastBake.js coastRoads; kept only when set)
    ...(bool(r.oneway) ? { oneway: true } : {}),
    ...(bool(r.painted) ? { painted: true } : {}),
    ...normalizeTransport({ ...r, points: pts }, kind),
    // (its traffic, FEAT-238 RT3: { on, curve, mix, limit }, kept as it is: world/transport/routes/flowSpec.js reads it)
    // (false kept as none: a road with no traffic set has the defaults, WP-TRAFFIC2)
    ...(r.traffic === true ? { traffic: { on: true } } : r.traffic === false ? { traffic: { on: false } } : r.traffic && typeof r.traffic === 'object' ? { traffic: JSON.parse(JSON.stringify(r.traffic)) } : {}),
  };
}
/** The flow strength of a river as 0..1 (for colours: 0 slow, 1 fast). */
export const riverStrength = (r) => Math.min(1, riverSpeed(r) / 5);
/** Arrows along a river (every ~ 1.5 m): { x, z, dx, dz, speed, flow, strength }. */
export function riverArrows(r, spacing = 1.5) {
  const R = normalizeRiver(r);
  const out = [];
  const P = R.points;
  // (each waypoint's own speed, FEAT-235 W1: faster where it is narrower or shallower; still with no source)
  const V = pathSpeeds(R);
  const W = pathProfile(R).map((q) => q.width);
  let carry = spacing * 0.5;
  for (let n = 1; n < P.length; n++) {
    const [ax, az] = P[n - 1], [bx, bz] = P[n];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const dx = (bx - ax) / L, dz = (bz - az) / L;
    let s = carry;
    while (s <= L) {
      const x = ax + dx * s, z = az + dz * s;
      const t = s / L, speed = V[n - 1] + (V[n] - V[n - 1]) * t;
      out.push({ x, z, dx, dz, speed, flow: R.flow, strength: Math.min(1, speed / 5), width: W[n - 1] + (W[n] - W[n - 1]) * t });
      s += spacing;
    }
    carry = s - L;
    if (carry === 0) carry = spacing;
  }
  return out;
}
/** A painted cell counts from this much of the brush's weight (the paint has a crisp edge). */
const PAINT_AT = 0.4;
/** The vegetation of a cleared cell (a road): nothing, replacing the areas'. */
export const BARE = { trees: 'none', shrubs: 0, flowers: 0, stones: 0, mushrooms: 0, grassTufts: 0, deadWood: 0, webs: 0, corn: 0 };

/* ---------------- run-length text ---------------- */
/** An array of whole numbers as run-length text: "v*n" runs (n 1: just "v"), comma separated. */
export function encodeRle(a) {
  const out = [];
  for (let i = 0; i < a.length; ) {
    const v = a[i];
    let j = i + 1;
    while (j < a.length && a[j] === v) j++;
    out.push(j - i > 1 ? `${v}*${j - i}` : `${v}`);
    i = j;
  }
  return out.join(',');
}
/** Run-length text back into an array of n (of type T; what it leaves short: 0). */
export function decodeRle(t, n, T = Int16Array) {
  const a = new T(n);
  if (!t) return a;
  let i = 0;
  for (const tok of String(t).split(',')) {
    const star = tok.indexOf('*');
    const v = star < 0 ? +tok : +tok.slice(0, star);
    const c = star < 0 ? 1 : +tok.slice(star + 1);
    if (!Number.isFinite(v) || !(c > 0)) continue;
    const end = Math.min(n, i + c);
    if (v) a.fill(v, i, end);
    i = end;
    if (i >= n) break;
  }
  return a;
}

/* ---------------- the layer: saved form and working form ---------------- */
/** The cell size for a terrain (m): half a metre, a metre over a big one. */
export const layerCell = (p) => ((p.width ?? 30) * (p.depth ?? 30) > 10000 ? 1 : 0.5);

/** An empty working layer over a terrain (its params: width, depth). */
export function emptyLayer(p, cell = layerCell(p)) {
  const hx = Math.ceil((p.width ?? 30) / 2 / cell);
  const hz = Math.ceil((p.depth ?? 30) / 2 / cell);
  const nx = 2 * hx, nz = 2 * hz, N = nx * nz;
  return { cell, nx, nz, x0: -hx * cell, z0: -hz * cell, dh: new Float32Array(N), surf: new Uint8Array(N), veg: new Uint8Array(N), ivy: new Uint8Array(N), surfaces: [], vegs: [], water: p.level ?? -0.2, rivers: [], routes: [], reefs: [], dunes: [], ivies: [], lavaStreams: [], swarms: [] };
}

let cache = null; // (the last decoded: a terrain is built, then sampled, many times over)
/** The working form of a saved layer (typed arrays; heights in metres). */
export function decodeLayer(L) {
  if (!L || !(L.cell > 0) || !(L.nx > 0) || !(L.nz > 0)) return null;
  if (cache && cache.L === L) return cache.D;
  if (cache && cache.h === L.h && cache.s === L.s && cache.v === L.v && cache.i === L.i && cache.meta === meta(L)) return cache.D;
  const N = L.nx * L.nz;
  const cm = decodeRle(L.h, N, Int32Array);
  const dh = new Float32Array(N);
  for (let c = 0; c < N; c++) dh[c] = cm[c] / 100;
  const D = { cell: L.cell, nx: L.nx, nz: L.nz, x0: L.x0, z0: L.z0, dh, surf: decodeRle(L.s, N, Uint8Array), veg: decodeRle(L.v, N, Uint8Array), ivy: decodeRle(L.i, N, Uint8Array), surfaces: [...(L.surfaces ?? [])], vegs: (L.vegs ?? []).map((v) => ({ ...v })), water: L.water ?? -0.2, rivers: (L.rivers ?? []).map((r, k) => normalizeRiver(r, k)), routes: (L.routes ?? []).map((r, k) => normalizeRoute(r, k)), reefs: (L.reefs ?? []).map(copyReef), dunes: (L.dunes ?? []).map(copyDune), ivies: (L.ivies ?? []).map(copyIvy), lavaStreams: (L.lavaStreams ?? []).map((r, k) => normalizeLavaStream(r, k)), swarms: (L.swarms ?? []).map((r, k) => normalizeSwarm(r, k)) };
  cache = { L, h: L.h, s: L.s, v: L.v, i: L.i, meta: meta(L), D };
  return D;
}
const meta = (L) => `${L.cell}|${L.nx}|${L.nz}|${L.x0}|${L.z0}|${JSON.stringify(L.surfaces ?? [])}|${JSON.stringify(L.vegs ?? [])}|${L.water}|${JSON.stringify(L.rivers ?? [])}|${JSON.stringify(L.routes ?? [])}|${JSON.stringify(L.reefs ?? [])}|${JSON.stringify(L.dunes ?? [])}|${JSON.stringify(L.ivies ?? [])}|${JSON.stringify(L.lavaStreams ?? [])}|${JSON.stringify(L.swarms ?? [])}`;

/** A working layer as it is saved (the terrain's params.layer). */
export function encodeLayer(D) {
  const N = D.nx * D.nz;
  const cm = new Int32Array(N);
  for (let c = 0; c < N; c++) cm[c] = Math.round(D.dh[c] * 100);
  return { cell: D.cell, nx: D.nx, nz: D.nz, x0: D.x0, z0: D.z0, h: encodeRle(cm), s: encodeRle(D.surf), v: encodeRle(D.veg), surfaces: [...D.surfaces], vegs: D.vegs.map((v) => ({ ...v })), water: D.water, ...(D.rivers?.length ? { rivers: D.rivers.map((r) => ({ ...r, points: r.points.map((P) => P.slice()) })) } : {}), ...(D.routes?.length ? { routes: D.routes.map((r) => ({ ...r, points: r.points.map((P) => P.slice()) })) } : {}), ...(D.reefs?.length ? { reefs: D.reefs.map(copyReef) } : {}), ...(D.dunes?.length ? { dunes: D.dunes.map(copyDune) } : {}), ...(D.ivies?.length ? { i: encodeRle(D.ivy), ivies: D.ivies.map(copyIvy) } : {}), ...(D.lavaStreams?.length ? { lavaStreams: D.lavaStreams.map(copyLavaStream) } : {}), ...(D.swarms?.length ? { swarms: D.swarms.map(copySwarm) } : {}) };
}

/** Nothing on it? */
export function layerEmpty(D) {
  return !D || (D.dh.every((v) => Math.abs(v) < 0.005) && D.surf.every((v) => !v) && D.veg.every((v) => !v) && (D.ivy ?? []).every((v) => !v) && !D.rivers?.length && !D.routes?.length && !D.reefs?.length && !D.dunes?.length && !D.ivies?.length && !D.lavaStreams?.length && !D.swarms?.length);
}

/**
 * The working layer of a terrain (its params), a copy to change: its saved one, grown to cover
 * the terrain if that has grown since (the cells keep their place), or an empty one.
 */
export function layerFor(p) {
  const old = decodeLayer(p.layer);
  if (!old) return emptyLayer(p);
  const D = { ...old, dh: old.dh.slice(), surf: old.surf.slice(), veg: old.veg.slice(), ivy: old.ivy.slice(), ivies: (old.ivies ?? []).map(copyIvy), surfaces: [...old.surfaces], vegs: old.vegs.map((v) => ({ ...v })), rivers: (old.rivers ?? []).map((r) => ({ ...r, points: r.points.map((P) => P.slice()) })), routes: (old.routes ?? []).map((r) => ({ ...r, points: r.points.map((P) => P.slice()) })), reefs: (old.reefs ?? []).map(copyReef), dunes: (old.dunes ?? []).map(copyDune), lavaStreams: (old.lavaStreams ?? []).map(copyLavaStream), swarms: (old.swarms ?? []).map(copySwarm) };
  const want = emptyLayer(p, D.cell);
  if (want.x0 >= D.x0 && want.z0 >= D.z0 && want.nx <= D.nx && want.nz <= D.nz) return D;
  // (larger: a grid round both, the old cells copied in at their place)
  const x0 = Math.min(want.x0, D.x0), z0 = Math.min(want.z0, D.z0);
  const nx = Math.round((Math.max(want.x0 + want.nx * D.cell, D.x0 + D.nx * D.cell) - x0) / D.cell);
  const nz = Math.round((Math.max(want.z0 + want.nz * D.cell, D.z0 + D.nz * D.cell) - z0) / D.cell);
  const G = { ...D, nx, nz, x0, z0, dh: new Float32Array(nx * nz), surf: new Uint8Array(nx * nz), veg: new Uint8Array(nx * nz), ivy: new Uint8Array(nx * nz), rivers: D.rivers, routes: D.routes, reefs: D.reefs, dunes: D.dunes, ivies: D.ivies, lavaStreams: D.lavaStreams, swarms: D.swarms };
  const oi = Math.round((D.x0 - x0) / D.cell), ok = Math.round((D.z0 - z0) / D.cell);
  for (let k = 0; k < D.nz; k++)
    for (let i = 0; i < D.nx; i++) {
      const a = i + D.nx * k, b = i + oi + nx * (k + ok);
      G.dh[b] = D.dh[a];
      G.surf[b] = D.surf[a];
      G.veg[b] = D.veg[a];
      G.ivy[b] = D.ivy[a];
    }
  return G;
}

/** The cell a point is in (−1: outside the grid). */
export function cellAt(D, x, z) {
  const i = Math.floor((x - D.x0) / D.cell);
  const k = Math.floor((z - D.z0) / D.cell);
  return i < 0 || k < 0 || i >= D.nx || k >= D.nz ? -1 : i + D.nx * k;
}
/** A cell's centre ([x, z]). */
export const cellCentre = (D, c) => [D.x0 + ((c % D.nx) + 0.5) * D.cell, D.z0 + (Math.floor(c / D.nx) + 0.5) * D.cell];

/** The height delta at a point (m): bilinear between the cells' centres (0 off the grid). */
export function deltaAt(D, x, z) {
  const fx = (x - D.x0) / D.cell - 0.5;
  const fz = (z - D.z0) / D.cell - 0.5;
  const i = Math.floor(fx), k = Math.floor(fz);
  const tx = fx - i, tz = fz - k;
  const g = (a, b) => (a < 0 || b < 0 || a >= D.nx || b >= D.nz ? 0 : D.dh[a + D.nx * b]);
  const top = g(i, k) + (g(i + 1, k) - g(i, k)) * tx;
  const bot = g(i, k + 1) + (g(i + 1, k + 1) - g(i, k + 1)) * tx;
  return top + (bot - top) * tz;
}

/* ---------------- applied when the terrain builds ---------------- */
/**
 * The layer over a terrain's height field (world/gen/terrain/terrain.js terrainField, after its areas): the
 * height deltas added, the painted surfaces put (S: { SURFACES, SURFACE_KEYS }), a painted pond
 * dug under its level.
 */
export function applyLayer(F, p, S) {
  const D = decodeLayer(p.layer);
  if (!D) return;
  const { nx, nz, hx, hz, h, ground, surf, moist, tall, fluid, snow } = F;
  const idx = D.surfaces.map((n) => S.SURFACE_KEYS.indexOf(n));
  const base = p.base ?? 1;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = (i - hx) * h, z = (k - hz) * h;
      const c = i + nx * k;
      ground[c] += deltaAt(D, x, z);
      const lc = cellAt(D, x, z);
      const s = lc < 0 ? 0 : D.surf[lc];
      const si = s ? idx[s - 1] : -1;
      if (si < 0) continue;
      const Sf = S.SURFACES[S.SURFACE_KEYS[si]];
      surf[c] = si;
      if (F.spec) F.spec[c] = 0; // (painted over a taken-over ground: the surface's own materials now)
      moist[c] = p.moisture ?? 0.2;
      tall[c] = Sf.grass ? p.tall ?? 0 : 0;
      snow[c] = Sf.snow ? p.snow ?? 0.3 : 0;
      // (a reef's cells: its water's level, the sea's or a lake's, PLAN3 HG; else the painted water's)
      // (a water path's cells: the level it holds there, falling along it: FEAT-235 W1)
      const lvl = Sf.fluid ? reefLevel(D, x, z) ?? pathLevelAt(D, x, z, base) ?? base + D.water : -Infinity;
      fluid[c] = lvl;
      if (Sf.fluid) ground[c] = Math.min(ground[c], lvl - 0.4);
      // (PLAN3 CW: a hot ground's or hot spring's heat, a glacier's snow that stays; the areas' characters leave it)
      if (F.heat) F.heat[c] = Sf.heat ?? 0;
      if (F.keep) F.keep[c] = Sf.keep ? p.snow ?? 0.3 : 0;
      if (F.painted) F.painted[c] = 1;
    }
}

/**
 * The layer's painted vegetation: painted(x, z) (a cell with vegetation of its own: the areas'
 * gives way there), and the objects it puts down (at(x, z): the terrain's point in the world).
 */
export function layerVegetation(p) {
  const D = decodeLayer(p?.layer);
  if (!D || !D.vegs.length) return null;
  const painted = (x, z) => {
    const c = cellAt(D, x, z);
    return c >= 0 && D.veg[c] > 0;
  };
  const objects = (at) => {
    const out = [];
    D.vegs.forEach((v, j) => {
      if (!hasVegetation(v)) return;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let c = 0; c < D.veg.length; c++) {
        if (D.veg[c] !== j + 1) continue;
        const [x, z] = cellCentre(D, c);
        x0 = Math.min(x0, x - D.cell / 2);
        z0 = Math.min(z0, z - D.cell / 2);
        x1 = Math.max(x1, x + D.cell / 2);
        z1 = Math.max(z1, z + D.cell / 2);
      }
      if (!(x1 > x0)) return;
      out.push(...scatter(v, (x, z) => D.veg[cellAt(D, x, z)] === j + 1, [x0, z0, x1, z1], at));
    });
    return out;
  };
  return { painted, objects };
}

/* ---------------- strokes ---------------- */
/** How much of the brush a point d metres from its centre gets (falloff 0: a hard edge .. 1: from the centre out). */
export function brushWeight(d, radius, falloff = 0.5) {
  if (d >= radius) return 0;
  const f = Math.max(0, Math.min(1, falloff));
  const inner = radius * (1 - f);
  if (d <= inner) return 1;
  const t = (radius - d) / (radius - inner);
  return t * t * (3 - 2 * t);
}

/**
 * The cells a stroke touches and how much (Map cell → weight 0..1): along its points (dabs every
 * quarter radius between them), each cell the most any dab gave it; so a stroke raises by its
 * strength however slowly it is drawn.
 */
export function strokeCells(D, points, radius, falloff = 0.5, into = new Map()) {
  const r = Math.max(radius, D.cell * 0.5);
  const dabs = [];
  points.forEach((q, n) => {
    if (n === 0) return void dabs.push(q);
    const p0 = points[n - 1];
    const L = Math.hypot(q[0] - p0[0], q[1] - p0[1]);
    const m = Math.max(1, Math.ceil(L / (r / 4)));
    for (let s = 1; s <= m; s++) dabs.push([p0[0] + ((q[0] - p0[0]) * s) / m, p0[1] + ((q[1] - p0[1]) * s) / m]);
  });
  for (const [px, pz] of dabs) {
    const i0 = Math.max(0, Math.floor((px - r - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((px + r - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((pz - r - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((pz + r - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
        const w = brushWeight(Math.hypot(x - px, z - pz), r, falloff);
        if (w <= 0) continue;
        const c = i + D.nx * k;
        if (w > (into.get(c) ?? 0)) into.set(c, w);
      }
  }
  return into;
}

/** The index (1 + in the palette) of a surface in the layer, added if new. */
export function surfaceId(D, name) {
  let j = D.surfaces.indexOf(name);
  if (j < 0) (j = D.surfaces.length), D.surfaces.push(name);
  return j + 1;
}
/** The index (1 + in vegs) of a vegetation setting, the same setting reused (one scatter for all its strokes). */
export function vegId(D, v0) {
  const v = Object.fromEntries(VEG_KEYS.map((k) => [k, v0?.[k] ?? (k in BARE ? BARE[k] : VEG_PARAMS[k].value)]));
  const key = JSON.stringify({ ...v, vegSeed: 0 });
  let j = D.vegs.findIndex((u) => JSON.stringify({ ...u, vegSeed: 0 }) === key);
  if (j < 0) {
    if (v0?.vegSeed == null) v.vegSeed = D.vegs.length + 1;
    j = D.vegs.length;
    D.vegs.push(v);
  }
  return j + 1;
}

// value noise for the noise brush (-1..1, ~2 m and ~0.8 m)
const hash = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x, z, s) {
  const i = Math.floor(x), k = Math.floor(z);
  let fx = x - i, fz = z - k;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash(i, k, s) + (hash(i + 1, k, s) - hash(i, k, s)) * fx;
  const b = hash(i, k + 1, s) + (hash(i + 1, k + 1, s) - hash(i, k + 1, s)) * fx;
  return a + (b - a) * fz;
}
const bumps = (x, z, s) => (vnoise(x / 2, z / 2, s) - 0.5) * 1.4 + (vnoise(x / 0.8, z / 0.8, s + 5) - 0.5) * 0.6;

/**
 * A stroke into the working layer. stroke: { tool, points: [[x, z], …] (the terrain's frame),
 * radius, strength (m: raise, lower, noise; smooth, flatten: 1 all the way), falloff, surface
 * (paint), veg (vegetation: its settings), target (flatten: the height to level at; else the
 * ground where it began), seed (noise); a road: width, shoulder, surface; a reef: depth, crest,
 * life }. ground(x, z): the ground as it is now (m, the terrain's frame); water(x, z): the level of
 * the water over it (m; -Infinity: none; the reef's). → the cells it changed (Map cell → weight; a
 * reef's: .refused 'land' when none of it was under water, .land the cells on land it left).
 */
export function applyStroke(D, stroke, ground, water = null) {
  const s = stroke;
  if (s.tool === 'road') return applyRoad(D, s, ground);
  if (s.tool === 'river') return applyRiver(D, s, ground);
  if (s.tool === 'route') return applyRoute(D, s, ground);
  if (s.tool === 'reef') return applyReef(D, s, ground, water);
  if (s.tool === 'dune') return applyDunes(D, s, ground);
  if (s.tool === 'swarm') return applySwarm(D, s, ground, water);
  if (s.tool === 'ivy') return applyIvy(D, s, ground);
  if (s.tool === 'lava' || s.tool === 'lavaStream' || s.tool === 'lavaRiver') return applyLavaStream(D, s, ground);
  if (s.tool === 'snow' || s.tool === 'avalanche' || s.tool === 'snowAvalanche') { s.tool = 'paint'; s.surface = 'snow'; }
  const pts = s.points ?? [];
  if (!pts.length) return new Map();
  const cells = strokeCells(D, pts, s.radius ?? 2, s.falloff ?? 0.5);
  const str = s.strength ?? 0.5;
  const amt = Math.max(0, Math.min(1, str));
  const target = s.tool === 'flatten' ? s.target ?? ground(pts[0][0], pts[0][1]) : 0;
  const rs = Math.max(2 * D.cell, (s.radius ?? 2) * 0.35);
  const sid = s.tool === 'paint' ? surfaceId(D, s.surface ?? 'grass') : 0;
  const vid = s.tool === 'vegetation' ? vegId(D, s.veg ?? {}) : 0;
  // (the ground before the stroke, for smoothing: all cells read before any is written)
  const before = new Map();
  if (s.tool === 'smooth' || s.tool === 'flatten')
    for (const c of cells.keys()) {
      const [x, z] = cellCentre(D, c);
      before.set(c, ground(x, z));
    }
  const avg = new Map();
  if (s.tool === 'smooth')
    for (const c of cells.keys()) {
      const [x, z] = cellCentre(D, c);
      let sum = 0, n = 0;
      for (let a = 0; a < 12; a++)
        for (const rr of [rs * 0.5, rs]) {
          sum += ground(x + Math.cos((a * Math.PI) / 6) * rr, z + Math.sin((a * Math.PI) / 6) * rr);
          n++;
        }
      avg.set(c, (sum + before.get(c) * 2) / (n + 2));
    }
  for (const [c, w] of cells) {
    const [x, z] = cellCentre(D, c);
    switch (s.tool) {
      case 'raise':
        D.dh[c] += str * w;
        break;
      case 'lower':
        D.dh[c] -= str * w;
        break;
      case 'noise':
        D.dh[c] += str * w * bumps(x, z, s.seed ?? 1);
        break;
      case 'smooth':
        D.dh[c] += (avg.get(c) - before.get(c)) * w * amt;
        break;
      case 'flatten':
        D.dh[c] += (target - before.get(c)) * w * amt;
        break;
      case 'paint':
        if (w >= PAINT_AT) D.surf[c] = sid;
        break;
      case 'vegetation':
        if (w >= PAINT_AT) D.veg[c] = vid;
        break;
      case 'erase':
        D.dh[c] *= 1 - w;
        if (w >= PAINT_AT) D.surf[c] = D.veg[c] = D.ivy[c] = 0;
        break;
    }
  }
  // (a reef or dunes erased: its area counted again, gone when none of it is left)
  if (s.tool === 'erase') {
    if (D.reefs?.length) recountReefs(D);
    if (D.dunes?.length) recountDunes(D);
    if (D.ivies?.length) recountIvies(D);
    if (D.lavaStreams?.length) recountLavaStreams(D);
    if (D.swarms?.length) eraseSwarms(D, pts, s.radius ?? 2);
  }
  return cells;
}

/** The nearest point of a polyline to (x, z): its distance and how far along it (m). */
export function polylineNearest(P, x, z) {
  let best = { d: Infinity, along: 0 };
  let run = 0;
  for (let n = 1; n < P.length; n++) {
    const [ax, az] = P[n - 1], [bx, bz] = P[n];
    const ex = bx - ax, ez = bz - az;
    const L2 = ex * ex + ez * ez;
    const L = Math.sqrt(L2);
    const t = L2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2)) : 0;
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best.d) best = { d, along: run + t * L };
    run += L;
  }
  if (P.length === 1) best = { d: Math.hypot(x - P[0][0], z - P[0][1]), along: 0 };
  return best;
}

/**
 * A river, a water path (FEAT-235 W1): a water channel along a polyline. The bed is dug under the
 * water's level to the path's depth (each waypoint's own width, depth, level or bed, bank height
 * and lining between them: world/gen/terrain/waterPaths.js; a path with no levels of its own stands at the
 * painted water level D.water, as before), the water surface is painted (under a stone or timber
 * lining the lining's surface, a square section; an earth bed rounded), the vegetation cleared;
 * its banks: an earth bank eased down to the water, or raised to the bank height where the land is
 * lower (a levee); a lined path's walls and towpath at the bank height. The path is kept in
 * D.rivers (normalizeRiver) for the flow arrows, its properties and the simulation's current.
 * stroke: { points, width, depth, flow, bank, id, name, base, kind, bankHeight, lining, level,
 * fall, source, sourceArea, mouth, mouthArea, wp, bankWidth, was }. was: the path as it was before (laid again: a
 * waypoint moved, its width changed): its old channel filled first (fillRiver), then this one dug.
 */
export function applyRiver(D, s, ground) {
  const P = (s.points ?? []).map((p) => [r2v(p[0]), r2v(p[1])]);
  const cells = new Map();
  if (P.length < 2) return cells;
  const id = s.id || `river-${D.rivers.length + 1}`;
  const { tool, base: _b, was, ...fields } = s;
  const river = normalizeRiver({ ...fields, id, name: s.name ?? s.id ?? `River ${D.rivers.length + 1}`, points: P, width: Math.max(0.6, s.width ?? 4), bank: s.bank ?? s.surface ?? 'mud' }, D.rivers.length);
  const base = Number.isFinite(+s.base) ? +s.base : 1;
  // (laid again: the old channel filled, the ground read through what the fill raised)
  const fill = was?.points?.length >= 2 ? fillRiver(D, was, s.bankWidth) : null;
  if (fill?.size) {
    const g0 = ground;
    ground = (x, z) => {
      const i = Math.floor((x - D.x0) / D.cell), k = Math.floor((z - D.z0) / D.cell);
      return g0(x, z) + (i >= 0 && k >= 0 && i < D.nx && k < D.nz ? fill.get(i + D.nx * k) ?? 0 : 0);
    };
  }
  const bank = Math.max(0, Math.min(4, s.bankWidth ?? PATH_KIND_DEFAULTS[river.kind].bankWidth));
  const prof = pathProfile(river, D.water ?? -0.2);
  const vid = vegId(D, BARE);
  const wide = Math.max(...prof.map((q) => q.width)) / 2;
  const R = Math.max(0.3, wide) + bank;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of P) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
  const i0 = Math.max(0, Math.floor((x0 - R - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 + R - D.x0) / D.cell));
  const k0 = Math.max(0, Math.floor((z0 - R - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 + R - D.z0) / D.cell));
  for (let k = k0; k <= k1; k++)
    for (let i = i0; i <= i1; i++) {
      const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
      const q = profileAt(prof, x, z);
      const half = Math.max(0.3, q.width / 2);
      const d = q.d;
      if (d >= half + bank) continue;
      const c = i + D.nx * k;
      const waterY = base + q.level;
      const g = ground(x, z);
      const lined = q.lining !== 'earth';
      if (d <= half) {
        // (the bed: an earth bed rounded across the channel, a lined one flat, at the water level less the depth)
        const t = lined ? q.depth : q.depth * (0.35 + 0.65 * Math.sqrt(Math.max(0, 1 - (d / half) ** 2)));
        D.dh[c] += (waterY - t - g) * (lined ? 1 : 0.9);
        D.surf[c] = surfaceId(D, LINING_SURFACE[q.lining] ?? 'water');
        D.veg[c] = vid;
        cells.set(c, 1);
      } else {
        // (the bank: an earth one eased down to the water's edge, or raised to the bank height where
        // the land is lower; a lined one's wall and towpath at the bank height)
        const w = 1 - (d - half) / bank;
        const ww = w * w * (3 - 2 * w);
        const top = waterY + q.bankHeight;
        if (lined) D.dh[c] += (top - g) * Math.min(1, ww * 2);
        else if (g < top) D.dh[c] += (top - g) * ww;
        else D.dh[c] += Math.min(0, waterY - 0.05 - g) * ww * 0.4;
        if (ww > 0.4) D.veg[c] = vid;
        if (lined && ww > 0.4 && LINING_BANK[q.lining]) D.surf[c] = surfaceId(D, LINING_BANK[q.lining]);
        cells.set(c, ww);
      }
    }
  // (keep or update the river in the list)
  const at = D.rivers.findIndex((r) => r.id === river.id || (s.name && r.name === s.name));
  if (at >= 0) D.rivers[at] = river;
  else D.rivers.push(river);
  return cells;
}

/**
 * A path's channel filled again (FEAT-235 W4: a waypoint moved left the old one dug): each cell of its bed and banks
 * (not another path's) given the layer's height change of the ground beyond its banks, interpolated across it
 * (fillAcross; the layer's, not the ground's: the terrain's own shape under it comes back, and a bed dug down to the
 * world's floor reads true), its water, lining and bank surfaces taken off (the vegetation stays cleared). r: the
 * path as it was laid. → Map of cell → the height it was changed by (the ground read before the fill is that much off).
 */
export function fillRiver(D, r, bankWidth) {
  const out = new Map();
  const prof = pathProfile(r, D.water ?? -0.2);
  if (prof.length < 2) return out;
  const bank = Math.max(0, Math.min(4, bankWidth ?? PATH_KIND_DEFAULTS[r.kind]?.bankWidth ?? 1));
  const others = (D.rivers ?? []).filter((q) => q.id !== r.id && (q.points?.length ?? 0) >= 2).map((q) => pathProfile(q, D.water ?? -0.2));
  const wetIds = new Set(['water', 'channelStone', 'channelTimber', 'masonry', 'planking'].map((n) => D.surfaces.indexOf(n) + 1).filter((j) => j > 0));
  const R = Math.max(...prof.map((q) => q.width)) / 2 + bank;
  const dhAt = (x, z) => {
    const i = Math.floor((x - D.x0) / D.cell), k = Math.floor((z - D.z0) / D.cell);
    return i >= 0 && k >= 0 && i < D.nx && k < D.nz ? D.dh[i + D.nx * k] : 0;
  };
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const q of prof) (x0 = Math.min(x0, q.x)), (z0 = Math.min(z0, q.z)), (x1 = Math.max(x1, q.x)), (z1 = Math.max(z1, q.z));
  const i0 = Math.max(0, Math.floor((x0 - R - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 + R - D.x0) / D.cell));
  const k0 = Math.max(0, Math.floor((z0 - R - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 + R - D.z0) / D.cell));
  for (let k = k0; k <= k1; k++)
    for (let i = i0; i <= i1; i++) {
      const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
      const q = profileAt(prof, x, z);
      const half = Math.max(0.3, q.width / 2);
      if (q.d >= half + bank) continue;
      // (where another path runs, its channel kept)
      if (others.some((P) => { const o = profileAt(P, x, z); return o && o.d < Math.max(0.3, o.width / 2) + bank; })) continue;
      const c = i + D.nx * k;
      const dz = fillAcross(q, x, z, half + bank + D.cell * 1.5, dhAt) - D.dh[c];
      D.dh[c] += dz;
      if (wetIds.has(D.surf[c])) D.surf[c] = 0;
      out.set(c, dz);
    }
  return out;
}

/**
 * The ground across a path's line at (x, z), from the ground e m out each side of it (q: profileAt there; lat + left,
 * its left normal (−tz, tx)): the left side's at lat = e, the right's at −e, in a straight line between.
 */
export function fillAcross(q, x, z, e, ground) {
  const { lat, tx, tz } = q;
  const px = x + lat * tz, pz = z - lat * tx;
  const left = ground(px - e * tz, pz + e * tx);
  const right = ground(px + e * tz, pz - e * tx);
  const t = (Math.max(-e, Math.min(e, lat)) + e) / (2 * e);
  return right + (left - right) * t;
}

/**
 * The water's level (m in the terrain's frame) a water path holds at (x, z) when it sets its own
 * (world/gen/terrain/waterPaths.js); null: none there (the layer's painted water level holds).
 */
const PROFS = new WeakMap(); // (a path's profile, once per decoded path)
export function pathLevelAt(D, x, z, base = 1) {
  for (const r of D.rivers ?? []) {
    if (!pathHasLevels(r) || (r.points?.length ?? 0) < 2) continue;
    let prof = PROFS.get(r);
    if (!prof) PROFS.set(r, (prof = pathProfile(r, D.water ?? -0.2)));
    const q = profileAt(prof, x, z);
    if (q && q.d <= q.width / 2 + 0.6) return base + q.level;
  }
  return null;
}
const r2v = (v) => Math.round(v * 100) / 100;

/**
 * A road (or a path): a strip `width` metres wide along the polyline of its surface (cleared of
 * vegetation), the ground across it levelled to its line's height (that height smoothed along it
 * over some metres, so it rises and falls gently), blending back over `shoulder` metres each side.
 */
export function applyRoad(D, s, ground) {
  const P = s.points ?? [];
  const cells = new Map();
  if (P.length < 2) return cells;
  const half = Math.max(0.2, (s.width ?? 3) / 2);
  const shoulder = Math.max(0, s.shoulder ?? 1.5);
  // the line's height every half metre, smoothed along it (±3 m)
  let total = 0;
  for (let n = 1; n < P.length; n++) total += Math.hypot(P[n][0] - P[n - 1][0], P[n][1] - P[n - 1][1]);
  const step = 0.5;
  const m = Math.max(2, Math.ceil(total / step) + 1);
  const at = (u) => {
    let run = 0;
    for (let n = 1; n < P.length; n++) {
      const L = Math.hypot(P[n][0] - P[n - 1][0], P[n][1] - P[n - 1][1]);
      if (u <= run + L || n === P.length - 1) {
        const t = L > 0 ? Math.max(0, Math.min(1, (u - run) / L)) : 0;
        return [P[n - 1][0] + (P[n][0] - P[n - 1][0]) * t, P[n - 1][1] + (P[n][1] - P[n - 1][1]) * t];
      }
      run += L;
    }
    return P[0];
  };
  let H = Array.from({ length: m }, (_, j) => ground(...at((j * total) / (m - 1))));
  const win = Math.max(1, Math.round(3 / step));
  for (let pass = 0; pass < 2; pass++)
    H = H.map((_, j) => {
      let sum = 0, n = 0;
      for (let q = Math.max(0, j - win); q <= Math.min(m - 1, j + win); q++) (sum += H[q]), n++;
      return sum / n;
    });
  const lineAt = (u) => {
    const f = Math.max(0, Math.min(m - 1, (u / (total || 1)) * (m - 1)));
    const j = Math.min(m - 2, Math.floor(f));
    return H[j] + (H[j + 1] - H[j]) * (f - j);
  };
  const sid = surfaceId(D, s.surface ?? 'gravel');
  const vid = vegId(D, BARE);
  const R = half + shoulder;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of P) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
  const i0 = Math.max(0, Math.floor((x0 - R - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 + R - D.x0) / D.cell));
  const k0 = Math.max(0, Math.floor((z0 - R - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 + R - D.z0) / D.cell));
  for (let k = k0; k <= k1; k++)
    for (let i = i0; i <= i1; i++) {
      const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
      const { d, along } = polylineNearest(P, x, z);
      if (d >= R) continue;
      const c = i + D.nx * k;
      const t = d <= half ? 1 : shoulder > 0 ? 1 - (d - half) / shoulder : 0;
      const w = t * t * (3 - 2 * t);
      D.dh[c] += (lineAt(along) - ground(x, z)) * w;
      if (d <= half) {
        D.surf[c] = sid;
        D.veg[c] = vid;
      }
      cells.set(c, w);
    }
  return cells;
}

/**
 * A route (the Terrain editor's Route tool): a kept polyline with a kind. A highway, a railway
 * and a path are a flattened strip of their surface (like a road), cleared of vegetation; a
 * canal is a dug water channel (like a river, but kept in D.routes). The route is kept in
 * D.routes (points, kind, width, shoulder, surface, depth) for its name and properties.
 * stroke: { points, kind, width, shoulder, surface, depth, base, id, name }.
 */
export function applyRoute(D, s, ground) {
  const legacy = { highway: 'road', rail: 'railway', canal: 'river' };
  const raw = legacy[s.kind] ?? s.kind;
  if (raw === 'sea') {
    // (a sea route: only kept in the list, the ground untouched)
    const sea = normalizeRoute({ ...s, kind: 'sea', points: (s.points ?? []).map((p) => [r2v(p[0]), r2v(p[1])]) }, (D.routes ?? []).length);
    if (sea.points.length < 2) return new Map();
    D.routes ??= [];
    const at = D.routes.findIndex((r) => r.id === sea.id || (s.name && r.name === sea.name));
    if (at >= 0) D.routes[at] = sea;
    else D.routes.push(sea);
    return new Map();
  }
  const kind = ROUTE_KINDS.includes(raw) ? raw : 'road';
  const def = ROUTE_DEFAULTS[kind];
  const P = (s.points ?? []).map((p) => [r2v(p[0]), r2v(p[1])]);
  const cells = new Map();
  if (P.length < 2) return cells;
  const R0 = normalizeRoute({ ...s, kind, points: P }, (D.routes ?? []).length);
  const half = Math.max(0.25, R0.width / 2);
  const route = { ...R0, id: String(s.id ?? '').trim() || R0.id };
  // (laid again over a kept one with no stops of its own given: its stations kept, normalized to its new line)
  const was = (D.routes ?? []).find((r) => r.id === route.id || (s.name && r.name === route.name));
  if (was?.stops?.length && !Array.isArray(s.stops)) route.stops = normalizeRoute({ ...route, stops: was.stops }).stops;
  if (kind === 'sea' || kind === 'air') {
    // (a sea or an air route: its line only, no ground changed)
  } else if (kind === 'river') {
    const base = Number.isFinite(+s.base) ? +s.base : 1;
    const bank = Math.max(0, Math.min(2, route.shoulder));
    const sid = surfaceId(D, 'water');
    const vid = vegId(D, BARE);
    const waterY = base + (D.water ?? -0.2);
    const R = half + bank;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of P) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
    const i0 = Math.max(0, Math.floor((x0 - R - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 + R - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((z0 - R - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 + R - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
        const { d } = polylineNearest(P, x, z);
        if (d >= R) continue;
        const c = i + D.nx * k;
        if (d <= half) {
          const t = route.depth * (0.35 + 0.65 * Math.sqrt(Math.max(0, 1 - (d / half) ** 2)));
          const bed = waterY - t;
          D.dh[c] += (bed - ground(x, z)) * 0.9;
          D.surf[c] = sid;
          D.veg[c] = vid;
          cells.set(c, 1);
        } else {
          const w = bank > 0 ? 1 - (d - half) / bank : 0;
          const ww = Math.max(0, Math.min(1, w));
          const smooth = ww * ww * (3 - 2 * ww);
          D.dh[c] += Math.min(0, waterY - 0.05 - ground(x, z)) * smooth * 0.4;
          if (smooth > 0.4) D.veg[c] = vid;
          cells.set(c, smooth);
        }
      }
  } else if (route.height >= 0.5) {
    // (a bridge: its deck is drawn above the ground by render/routeProps.js, so the ground under it is left untouched and the lower route keeps its own level. Only the vegetation under the bridge is cleared.)
    const half = Math.max(0.25, route.width / 2);
    const shoulder = Math.max(0, route.shoulder ?? 1.5);
    const R = half + shoulder;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of P) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
    const i0 = Math.max(0, Math.floor((x0 - R - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 + R - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((z0 - R - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 + R - D.z0) / D.cell));
    const vid = vegId(D, BARE);
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
        const { d } = polylineNearest(P, x, z);
        if (d >= R) continue;
        const c = i + D.nx * k;
        const t = d <= half ? 1 : shoulder > 0 ? 1 - (d - half) / shoulder : 0;
        const w = t * t * (3 - 2 * t);
        D.veg[c] = vid;
        cells.set(c, w);
      }
  } else {
    // (a dry route: the road's flattening, with its own width, shoulder and surface)
    const dry = applyRoad(D, { points: P, width: route.width, shoulder: route.shoulder, surface: route.surface }, ground);
    // (its height: an underground way cut below the ground)
    if (route.height) for (const [c, w] of dry) D.dh[c] += route.height * w;
    for (const [c, w] of dry) cells.set(c, w);
  }
  D.routes ??= [];
  const at = D.routes.findIndex((r) => r.id === route.id || (s.name && r.name === route.name));
  if (at >= 0) D.routes[at] = route;
  else D.routes.push(route);
  return cells;
}

/* ---------------- reefs (PLAN3 HG) ---------------- */
const copyReef = (r) => ({ ...r, points: (r.points ?? []).map((P) => P.slice()), box: (r.box ?? [0, 0, 0, 0]).slice() });
/** The level of the water a reef was painted under at a point (m), or null: none there. */
function reefLevel(D, x, z) {
  for (const r of D.reefs ?? []) {
    const B = r.box;
    if (B && x >= B[0] && x <= B[2] && z >= B[1] && z <= B[3] && Number.isFinite(r.level)) return r.level;
  }
  return null;
}
/** Each reef's area again (the cells in its box painted one of a reef's zones); those with none left dropped. */
export function recountReefs(D) {
  const ids = new Set(REEF_SURFACES.map((n) => D.surfaces.indexOf(n) + 1).filter((j) => j > 0));
  D.reefs = (D.reefs ?? []).filter((r) => {
    const [x0, z0, x1, z1] = r.box;
    let n = 0;
    const i0 = Math.max(0, Math.floor((x0 - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((z0 - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (ids.has(D.surf[i + D.nx * k])) n++;
    r.area = Math.round(n * D.cell * D.cell);
    return n > 0;
  });
}

/**
 * A reef (the Terrain mode's Reef brush): along the stroke's points, only where there is water over
 * the ground (water(x, z) over ground(x, z) by REEF_MIN_WATER): its bed shaped and its zones painted
 * (world/gen/terrain/reef.js reefCell: the flat at `depth` under the water, outcrops, a crest along the seaward
 * edge, the slope back to the deep water; coral, reef sand, sea grass, kelp). Kept in D.reefs (a new
 * one, or the one it overlaps grown): its sea life when the terrain builds. On land it does nothing:
 * → cells (empty, .refused = 'land'), else the cells it changed (.land: those it left on land).
 */
export function applyReef(D, s, ground, water) {
  const pts = s.points ?? [];
  const out = new Map();
  out.land = 0;
  if (!pts.length) return out;
  const radius = s.radius ?? 6;
  const cells = strokeCells(D, pts, radius, s.falloff ?? 0.6);
  const depth = Math.max(0.6, Math.min(10, +(s.depth ?? REEF_DEFAULTS.depth) || REEF_DEFAULTS.depth));
  const crest = Math.max(0, Math.min(4, +(s.crest ?? REEF_DEFAULTS.crest) || 0));
  const life = Math.max(0, Math.min(3, Number.isFinite(+s.life) ? +s.life : REEF_DEFAULTS.life));
  // (its strength, 0..1: how far a stroke takes the bed to the reef's shape; strokes over it again go further, FEAT-207)
  const strength = Math.max(0.02, Math.min(1, Number.isFinite(+s.strength) ? +s.strength : 1));
  const seed = (s.seed ?? 1) | 0 || 1;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const levels = [];
  const plan = [];
  for (const [c, w] of cells) {
    const [x, z] = cellCentre(D, c);
    const g = ground(x, z);
    const lv = water ? water(x, z) : -Infinity;
    const r = reefCell({ x, z, g, lv, w: w * strength, depth, crest, seed });
    if (!r) {
      out.land++;
      continue;
    }
    plan.push([c, w, x, z, g, r, lv]);
    levels.push(lv);
  }
  if (!plan.length) {
    out.refused = 'land';
    return out;
  }
  const zoneIds = new Set(REEF_SURFACES.map((n) => D.surfaces.indexOf(n) + 1).filter((j) => j > 0));
  for (const [c, w, x, z, g, r, lv] of plan) {
    // (painted over a reef already: its crest and outcrops kept, not worn down again to the flat)
    const y = zoneIds.has(D.surf[c]) ? Math.max(r.y, Math.min(g, lv - 0.35)) : r.y;
    D.dh[c] += y - g;
    if (r.paint) D.surf[c] = surfaceId(D, r.surface);
    out.set(c, w);
    (box[0] = Math.min(box[0], x - D.cell / 2)), (box[1] = Math.min(box[1], z - D.cell / 2)), (box[2] = Math.max(box[2], x + D.cell / 2)), (box[3] = Math.max(box[3], z + D.cell / 2));
  }
  levels.sort((a, b) => a - b);
  const level = r2v(levels[levels.length >> 1]);
  // (kept: the reef it overlaps grown, or a new one)
  D.reefs ??= [];
  const B = box.map(r2v);
  let R = D.reefs.find((q) => !(q.box[2] < B[0] || q.box[0] > B[2] || q.box[3] < B[1] || q.box[1] > B[3]) && Math.abs((q.level ?? level) - level) < 0.3);
  if (R) {
    R.box = [Math.min(R.box[0], B[0]), Math.min(R.box[1], B[1]), Math.max(R.box[2], B[2]), Math.max(R.box[3], B[3])];
    R.points = [...R.points, ...pts.map((p) => [r2v(p[0]), r2v(p[1])])].slice(-200);
    Object.assign(R, { depth, crest, life });
  } else {
    const n = D.reefs.length + 1;
    R = { id: String(s.id ?? '').trim() || `reef-${n}`, name: String(s.name ?? `Reef ${n}`).slice(0, 60), points: pts.map((p) => [r2v(p[0]), r2v(p[1])]), radius: r2v(radius), depth, crest, level, life, seed, box: B, area: 0 };
    D.reefs.push(R);
  }
  recountReefs(D);
  return out;
}

/* ---------------- dunes (world/gen/terrain/dunePaint.js) ---------------- */
const copyDune = (r) => ({ ...r, points: (r.points ?? []).map((P) => P.slice()), box: (r.box ?? [0, 0, 0, 0]).slice() });
export function recountLavaStreams(D) {
  const ids = new Set([D.surfaces.indexOf('lava') + 1].filter((j) => j > 0));
  D.lavaStreams = (D.lavaStreams ?? []).filter((r) => {
    const [x0, z0, x1, z1] = r.box ?? [0,0,0,0];
    let n = 0;
    const i0 = Math.max(0, Math.floor((x0 - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((z0 - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (ids.has(D.surf[i + D.nx * k])) n++;
    r.area = Math.round(n * D.cell * D.cell);
    return n > 0;
  });
}
const copyLavaStream = (r) => ({ ...r, points: (r.points ?? []).map((P) => P.slice()), box: (r.box ?? [0, 0, 0, 0]).slice() });
export function normalizeLavaStream(r = {}, k = 0) {
  const pts = (Array.isArray(r.points) ? r.points : []).map((p) => (Array.isArray(p) ? [+p[0], +p[1]] : [0, 0])).filter((p) => p.every(Number.isFinite));
  const name = String(r.name ?? `Lava stream ${k + 1}`).trim().slice(0, 60) || `Lava stream ${k + 1}`;
  return {
    id: String(r.id ?? '').trim() || `lava-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || k + 1}`,
    name,
    points: pts,
    width: clamp(r.width, RIVER_LIMITS.width, 4),
    depth: clamp(r.depth, RIVER_LIMITS.depth, 0.8),
    flow: clamp(r.flow, RIVER_LIMITS.flow, 8),
    bank: 'basalt',
    box: (r.box ?? [0, 0, 0, 0]).slice(),
    area: r.area ?? 0,
  };
}
/** Each dune stroke's area again (the cells in its box painted a dune material); those with none left dropped. */
export function recountDunes(D) {
  const ids = new Set(DUNE_SURFACE_KEYS.map((n) => D.surfaces.indexOf(n) + 1).filter((j) => j > 0));
  D.dunes = (D.dunes ?? []).filter((r) => {
    const [x0, z0, x1, z1] = r.box;
    let n = 0;
    const i0 = Math.max(0, Math.floor((x0 - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((z0 - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (ids.has(D.surf[i + D.nx * k])) n++;
    r.area = Math.round(n * D.cell * D.cell);
    return n > 0;
  });
}

/**
 * Dunes (the Terrain mode's Dunes brush): along the stroke's points, a field of dunes shaped by the
 * wind (world/gen/terrain/dunePaint.js, the Dunes scene's own dunes: world/gen/terrain/dunes.js duneField): rows of
 * ridges across the wind towards `dir` (degrees), a gentle windward slope and a steep slip face, a
 * blow-out through the first row, paths through the ridges, marram grass on the crests and sides,
 * over a surface of the chosen material (sand, white sand, black sand, pebbles, desert sand). The
 * ground rises by the dunes (the brush's falloff blends the edges) and the material is painted
 * where the brush's weight is enough. Kept in D.dunes (its tufts made when the terrain builds,
 * world/gen/terrain/terrain.js terrainMarram). stroke: { points, radius, falloff, rows, height, dir, blowout,
 * paths, marram, surface, seed }. → the cells it changed (Map cell → weight).
 */
export function applyDunes(D, s, ground) {
  const pts = s.points ?? [];
  const out = new Map();
  if (!pts.length) return out;
  const radius = Math.max(0.5, +(s.radius ?? 6) || 6);
  const falloff = Math.max(0, Math.min(1, +(s.falloff ?? 0.6)));
  const cells = strokeCells(D, pts, radius, falloff);
  const rows = Math.max(1, Math.min(6, Math.round(+(s.rows ?? DUNE_DEFAULTS.rows) || DUNE_DEFAULTS.rows)));
  const height = Math.max(0.05, Math.min(8, +(s.height ?? DUNE_DEFAULTS.height) || DUNE_DEFAULTS.height));
  const dir = Number.isFinite(+s.dir) ? +s.dir : DUNE_DEFAULTS.dir;
  const blowout = s.blowout === undefined ? DUNE_DEFAULTS.blowout : !(s.blowout === false || s.blowout === 'false' || s.blowout === 0);
  const paths = Math.max(0, Math.min(4, Math.round(+(s.paths ?? DUNE_DEFAULTS.paths) || 0)));
  const marram = Math.max(0, Math.min(1, Number.isFinite(+s.marram) ? +s.marram : DUNE_DEFAULTS.marram));
  const surface = DUNE_SURFACE_KEYS.includes(s.surface) ? s.surface : DUNE_DEFAULTS.surface;
  const seed = ((s.seed ?? 1) | 0) || 1;
  const r = (dir * Math.PI) / 180, co = Math.cos(r), si = Math.sin(r);
  // (the field's frame: u along the wind, v across it; its extends from the stroke's points by the radius)
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const [x, z] of pts) {
    const u = x * co + z * si, v = -x * si + z * co;
    (uMin = Math.min(uMin, u)), (uMax = Math.max(uMax, u)), (vMin = Math.min(vMin, v)), (vMax = Math.max(vMax, v));
  }
  const u0 = uMin - radius;
  const depth = uMax + radius - u0;
  const v0 = (vMin + vMax) / 2;
  const half = (vMax + radius - (vMin - radius)) / 2;
  const o = duneFieldOptions({ depth, rows, height, blowout, paths, seed, half });
  const sid = surfaceId(D, surface);
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [c, w] of cells) {
    const [x, z] = cellCentre(D, c);
    const u = x * co + z * si, v = -x * si + z * co;
    const d = duneField(u - u0, v - v0, o);
    if (d.y > 0) D.dh[c] += d.y * w;
    if (w >= 0.25) {
      D.surf[c] = sid;
      (box[0] = Math.min(box[0], x - D.cell / 2)), (box[1] = Math.min(box[1], z - D.cell / 2)), (box[2] = Math.max(box[2], x + D.cell / 2)), (box[3] = Math.max(box[3], z + D.cell / 2));
    }
    out.set(c, w);
  }
  if (!Number.isFinite(box[0])) return out;
  D.dunes ??= [];
  const n = D.dunes.length + 1;
  D.dunes.push({
    id: String(s.id ?? '').trim() || `dunes-${n}`,
    name: String(s.name ?? `Dunes ${n}`).slice(0, 60),
    points: pts.map((q) => [r2v(q[0]), r2v(q[1])]),
    radius: r2v(radius), falloff, dir, rows, height, blowout, paths, marram, surface, seed,
    u0: r2v(u0), v0: r2v(v0), depth: r2v(depth), half: r2v(half),
    box: box.map(r2v), area: 0,
  });
  recountDunes(D);
  return out;
}

/** A lava stream: a channel of molten lava along a polyline (like a river, but lava). Kept in D.lavaStreams. */
export function applyLavaStream(D, s, ground) {
  const P = (s.points ?? []).map((p) => [r2v(p[0]), r2v(p[1])]);
  const cells = new Map();
  if (P.length < 2) return cells;
  const half = Math.max(0.3, (s.width ?? 4) / 2);
  const depth = clamp(s.depth, RIVER_LIMITS.depth, 0.8);
  const base = Number.isFinite(+s.base) ? +s.base : 1;
  const bank = Math.max(0, Math.min(2, s.bankWidth ?? 1));
  const sid = surfaceId(D, 'lava');
  const vid = vegId(D, BARE);
  const lavaY = base + (D.water ?? -0.2);
  const R = half + bank;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of P) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
  const i0 = Math.max(0, Math.floor((x0 - R - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 + R - D.x0) / D.cell));
  const k0 = Math.max(0, Math.floor((z0 - R - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 + R - D.z0) / D.cell));
  for (let k = k0; k <= k1; k++)
    for (let i = i0; i <= i1; i++) {
      const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
      const { d } = polylineNearest(P, x, z);
      if (d >= R) continue;
      const c = i + D.nx * k;
      (box[0] = Math.min(box[0], x - D.cell / 2)), (box[1] = Math.min(box[1], z - D.cell / 2)), (box[2] = Math.max(box[2], x + D.cell / 2)), (box[3] = Math.max(box[3], z + D.cell / 2));
      if (d <= half) {
        const t = depth * (0.35 + 0.65 * Math.sqrt(Math.max(0, 1 - (d / half) ** 2)));
        const bed = lavaY - t;
        D.dh[c] += (bed - ground(x, z)) * 0.9;
        D.surf[c] = sid;
        D.veg[c] = vid;
        cells.set(c, 1);
      } else {
        const w = 1 - (d - half) / bank;
        const ww = w * w * (3 - 2 * w);
        D.dh[c] += Math.min(0, lavaY - 0.05 - ground(x, z)) * ww * 0.4;
        if (ww > 0.4) D.veg[c] = vid;
        cells.set(c, ww);
      }
    }
  D.lavaStreams ??= [];
  const id = s.id || `lava-${D.lavaStreams.length + 1}`;
  const stream = normalizeLavaStream({ id, name: s.name ?? id ?? `Lava stream ${D.lavaStreams.length + 1}`, points: P, width: half * 2, depth, flow: s.flow ?? 8, box: box.map(r2v), area: 0 }, D.lavaStreams.length);
  const at = D.lavaStreams.findIndex((r) => r.id === stream.id || (s.name && r.name === s.name));
  if (at >= 0) D.lavaStreams[at] = stream;
  else D.lavaStreams.push(stream);
  return cells;
}

/* ---------------- ivy (climbing plants, world/gen/terrain/ivyPaint.js) ---------------- */
const copyIvy = (r) => ({ ...r, points: (r.points ?? []).map((P) => P.slice()), box: (r.box ?? [0, 0, 0, 0]).slice() });
/** One ivy stroke kept clean: { id, name, points, radius, falloff, kind, density, climb, seed, box, cells }. */
export function normalizeIvy(r = {}, k = 0) {
  const pts = (Array.isArray(r.points) ? r.points : []).map((p) => (Array.isArray(p) ? [+p[0], +p[1]] : [0, 0])).filter((p) => p.every(Number.isFinite));
  const name = String(r.name ?? `Ivy ${k + 1}`).trim().slice(0, 60) || `Ivy ${k + 1}`;
  return {
    id: String(r.id ?? '').trim() || `ivy-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || k + 1}`,
    name,
    points: pts,
    radius: r2v(clamp(r.radius, [0.3, 40], 3)),
    falloff: clamp(r.falloff, [0, 1], 0.6),
    kind: IVY_KINDS.includes(r.kind) ? r.kind : IVY_DEFAULTS.kind,
    density: clamp(r.density, [0.05, 1], IVY_DEFAULTS.density),
    climb: !(r.climb === false || r.climb === 0 || r.climb === 'false'),
    seed: ((r.seed ?? 1) | 0) || 1,
    box: (r.box ?? [0, 0, 0, 0]).map(r2v),
    cells: r.cells ?? 0,
  };
}
/** Each ivy's painted cells counted again (in its box); those with none left dropped, the others' ids moved down to match. */
export function recountIvies(D) {
  if (!D.ivies?.length) return;
  const keep = [], remap = new Map();
  D.ivies.forEach((r, j) => {
    const [x0, z0, x1, z1] = r.box ?? [0, 0, 0, 0];
    let n = 0;
    const i0 = Math.max(0, Math.floor((x0 - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((z0 - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (D.ivy[i + D.nx * k] === j + 1) n++;
    r.cells = Math.round(n * D.cell * D.cell * 100) / 100;
    if (n > 0) (remap.set(j + 1, keep.length + 1), keep.push(r));
  });
  if (keep.length !== D.ivies.length) {
    for (let c = 0; c < D.ivy.length; c++) {
      const v = D.ivy[c];
      if (v) D.ivy[c] = remap.get(v) ?? 0;
    }
  }
  D.ivies = keep;
}

/**
 * Ivy (the Terrain mode's Ivy brush): along the stroke's points, the painted cells take the ivy
 * (world/gen/terrain/ivyPaint.js grows vines over them, leaves and, on a steep cliff face, a climbable rock
 * face there, when the terrain builds). Kept in D.ivies, a new one per stroke; painted cells of
 * another ivy it covers become its own. stroke: { points, radius, falloff, kind, density, climb,
 * seed, id, name }. → the cells it changed (Map cell → weight).
 */
export function applyIvy(D, s, ground) {
  const pts = s.points ?? [];
  const out = new Map();
  if (!pts.length) return out;
  const radius = clamp(s.radius, [0.3, 40], 3);
  const falloff = clamp(s.falloff, [0, 1], 0.6);
  const cells = strokeCells(D, pts, radius, falloff);
  const seed = ((s.seed ?? 1) | 0) || 1;
  D.ivies ??= [];
  D.ivy ??= new Uint8Array(D.nx * D.nz);
  const ivy = normalizeIvy({ id: s.id, name: s.name ?? `Ivy ${D.ivies.length + 1}`, points: pts, radius, falloff, kind: s.kind, density: s.density, climb: s.climb, seed }, D.ivies.length);
  const at = D.ivies.findIndex((r) => r.id === ivy.id || (s.name && r.name === s.name));
  const old = at >= 0 ? D.ivies[at] : null;
  if (old) D.ivies[at] = { ...old, ...ivy, id: old.id, name: old.name, box: old.box, points: old.points };
  else D.ivies.push(ivy);
  const idx = at >= 0 ? at : D.ivies.length - 1;
  const vid = idx + 1;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [c, w] of cells) {
    if (w < PAINT_AT) continue;
    const [x, z] = cellCentre(D, c);
    if (!Number.isFinite(ground(x, z))) continue;
    D.ivy[c] = vid;
    (box[0] = Math.min(box[0], x - D.cell / 2)), (box[1] = Math.min(box[1], z - D.cell / 2)), (box[2] = Math.max(box[2], x + D.cell / 2)), (box[3] = Math.max(box[3], z + D.cell / 2));
    out.set(c, w);
  }
  if (!out.size) {
    if (!old) D.ivies.pop();
    return out;
  }
  const R = D.ivies[idx];
  const B = box.map(r2v);
  R.box = R.box && R.box[2] > R.box[0] ? [Math.min(R.box[0], B[0]), Math.min(R.box[1], B[1]), Math.max(R.box[2], B[2]), Math.max(R.box[3], B[3])] : B;
  R.points = [...R.points, ...pts.map((p) => [r2v(p[0]), r2v(p[1])])].slice(-200);
  recountIvies(D);
  return out;
}
