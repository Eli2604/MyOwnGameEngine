/**
 * Traffic on the routes, its data (FEAT-238 RT3): what a road's traffic is, read from files, and how it is kept with
 * the scene. The engine that runs it is world/transport/routes/flow.js.
 *
 *  - The vehicle kinds (src/files/rules/traffic.json `kinds`): car, van, truck, bus, motorcycle, bicycle, each a
 *    library vehicle whose size and road manners are its rig file's `tuning` (rig/rigTuning.js): the cars', vans'
 *    and trucks' shaped-cars.rig.json, the bus's bus.rig.json, the motorcycle's and the bicycle's motorcycle.rig.json
 *    (their groups motorcycleTraffic and bicycleTraffic; their sizes their dynamics' groups). Its size: the tuning's length/width/height (or L/W/H), else the rig's `made`; its manners:
 *    cruise (m/s), accel and decel (m/s², the car-following model's a and b), headway (s, T), gap (m, s0).
 *  - A road's traffic (a route's `traffic`, saved with the scene in its terrain layer's route):
 *      { on: true, curve: [24 numbers: vehicles an hour entering the road at each of its open ends, by hour 0..23],
 *        mix: { kind: share } (normalized to 1), limit: km/h (optional: the road's own speed limit) }
 *    with the rules file's `defaults` for what is not set (a morning and an evening peak; mostly cars).
 *
 *   trafficKinds()                      { kind: { kind, name, object, rig, len, w, h, cruise, accel, decel, headway, gap } }
 *   normalizeTrafficSpec(spec)          the spec kept clean (null: off, or scaled to 0); true → the defaults
 *   trafficSetting(raw)                 undefined: not set (the defaults); null: none, said so; else the spec
 *   effectiveTraffic(raw, defaults, kind)   the spec in effect (every road has the defaults unless it says none; a
 *                                       road left alone its kind's density: kindScale, a side street less)
 *   keptTraffic(spec)                   what a route keeps for a spec (off kept as off, with its curve and scale)
 *   curveAt(curve, hour)                vehicles an hour at that hour (between the hours' values, linearly; the day wraps)
 *   layerRouteTraffic(layer, routeId)   a saved terrain layer's route's traffic in effect (null: none)
 *   layerWithRouteTraffic(layer, routeId, spec)   a copy of the layer with that route's traffic set (undefined: unset)
 *
 * Every road has traffic (WP-TRAFFIC2, the user 2026-12-23: "if the setting determines a road has no traffic it has
 * none"): a road whose `traffic` is not set has the defaults; `{ on: false }`, `false`, `scale: 0` or a curve of
 * zeros is none. `scale` (0..SCALE_MAX, the density slider) multiplies the curve.
 *
 * Pure: no three.js, no DOM.
 */
import RULES from '../../../files/rules/traffic.json' with { type: 'json' };
import { rigRef } from '../../../rig/rigFiles.js';
import { tuningOf } from '../../../rig/rigTuning.js';
import { densityScale } from './densityScale.js';

export const TRAFFIC_RULES = RULES;
/** The kinds a mix may name, in the rules file's order. */
export const TRAFFIC_KINDS = Object.keys(RULES.kinds);
const MANNERS = ['cruise', 'accel', 'decel', 'headway', 'gap'];

let KINDS = null;
/**
 * Every kind's numbers, read from its rig (once; trafficKinds(true) reads them again, after a workbench edit).
 * A kind whose rig lacks a number is left out, with a warning (the file is the source: no number in code).
 */
export function trafficKinds(fresh = false) {
  if (KINDS && !fresh) return KINDS;
  const out = {};
  for (const [kind, def] of Object.entries(RULES.kinds)) {
    const R = rigRef(def.rig);
    if (!R?.rig) {
      console.warn(`road traffic: ${kind}'s rig ${def.rig} not found`);
      continue;
    }
    const T = tuningOf(R.rig, {}, { group: def.group ?? null });
    // (its size: its own group's, or another's of the rig (the bikes' sizes are their dynamics' group), else made)
    const Z = def.sizeGroup ? tuningOf(R.rig, {}, { group: def.sizeGroup }) : T;
    const made = Array.isArray(R.rig.made) ? R.rig.made : [];
    const len = +(Z.length ?? Z.L ?? made[0]), w = +(Z.width ?? Z.W ?? made[1]), h = +(Z.height ?? Z.H ?? made[2]);
    const K = { kind, name: def.name ?? kind, object: def.object ?? R.rig.object ?? null, rig: def.rig, len, w, h };
    for (const k of MANNERS) K[k] = +T[k];
    const bad = ['len', 'w', 'h', ...MANNERS].filter((k) => !(K[k] > 0));
    if (bad.length) {
      console.warn(`road traffic: ${kind}'s rig ${def.rig} has no ${bad.join(', ')}`);
      continue;
    }
    out[kind] = K;
  }
  return (KINDS = out);
}

const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);

/** The density slider's top (× the road's curve; FEAT-238 WP-TRAFFIC2): the rules file's. */
export const SCALE_MAX = RULES.slider?.max ?? 3;

/**
 * A road's traffic kept clean: { on, curve: [24], mix: { kind: share } (sums to 1), limit?, scale? } or null (none:
 * off, or its density scaled to 0). `scale` multiplies the curve (the slider; 1 is left out).
 */
export function normalizeTrafficSpec(spec) {
  if (spec == null || spec === false) return null;
  const S = spec === true ? {} : typeof spec === 'object' ? spec : null;
  if (!S || S.on === false) return null;
  const scale = densityScale(S.scale, SCALE_MAX);
  if (scale === 0) return null;
  const D = RULES.defaults;
  let curve = Array.isArray(S.curve) && S.curve.length ? S.curve.map((v) => Math.max(0, Math.min(20000, num(v, 0)))) : D.curve.slice();
  // (fewer than 24 values: spread over the day, each held for its share of it)
  if (curve.length !== 24) curve = Array.from({ length: 24 }, (_, h) => curve[Math.min(curve.length - 1, Math.floor((h * curve.length) / 24))]);
  const mix0 = S.mix && typeof S.mix === 'object' ? S.mix : D.mix;
  const mix = {};
  let sum = 0;
  for (const k of TRAFFIC_KINDS) {
    const v = Math.max(0, num(mix0[k], 0));
    if (v > 0) (mix[k] = v), (sum += v);
  }
  if (!(sum > 0)) return normalizeTrafficSpec({ ...S, mix: D.mix });
  for (const k of Object.keys(mix)) mix[k] = Math.round((mix[k] / sum) * 1e6) / 1e6;
  const out = { on: true, curve, mix };
  const lim = num(S.limit, NaN);
  if (lim > 0) out.limit = Math.min(200, lim);
  if (scale !== 1) out.scale = scale;
  return out;
}

/**
 * What a route's saved `traffic` says (every road has traffic unless its setting says none):
 *   undefined  not set: the defaults (a road drawn and left alone has the rules file's curve and mix)
 *   null       none, said so: false, { on: false }, its density scaled to 0 (`scale: 0`), or a curve of zeros
 *   a spec     normalized
 */
export function trafficSetting(raw) {
  if (raw === undefined || raw === null) return undefined;
  if (raw === false) return null;
  if (typeof raw === 'object' && Array.isArray(raw.curve) && raw.curve.length && raw.curve.every((v) => !(+v > 0))) return null;
  return normalizeTrafficSpec(raw);
}

/**
 * A road kind's default density (FEAT-247 (5): the rules file's defaults.kindScale, × the defaults' curve; a side
 * street less than a main road): 1 for a kind it does not name.
 */
export function kindScale(kind) {
  const v = RULES.defaults?.kindScale?.[kind];
  return Number.isFinite(+v) && v !== null ? densityScale(+v, SCALE_MAX) : 1;
}
/** The defaults for a road of that kind: the rules file's curve and mix, its kind's density. */
export const kindDefaults = (kind = 'road') => normalizeTrafficSpec({ scale: kindScale(kind) });

/** A route's traffic in effect: its own setting, else (not set) the defaults (for its kind) when `defaults` (true), else none. */
export function effectiveTraffic(raw, defaults = true, kind = 'road') {
  const S = trafficSetting(raw);
  return S === undefined ? (defaults ? kindDefaults(kind) : null) : S;
}

/**
 * What a route keeps as its `traffic` for a spec (undefined: nothing kept, the defaults again). Off is kept as off,
 * with its curve, mix and scale (switched on again, they come back): { on: false, curve, mix, scale? }; a scale of 0
 * likewise ({ on: true, scale: 0, … }: none). Else the normalized spec.
 */
export function keptTraffic(spec) {
  if (spec === undefined) return undefined;
  if (spec === null || spec === false) return { on: false };
  if (spec === true) return normalizeTrafficSpec(true);
  if (typeof spec !== 'object') return undefined;
  const scale = densityScale(spec.scale, SCALE_MAX);
  const base = normalizeTrafficSpec({ ...spec, on: true, scale: 1 });
  return { ...base, on: spec.on !== false, ...(scale !== 1 ? { scale } : {}) };
}

/** Vehicles an hour at `hour` (0..24, any day): each hour's value at its middle, linearly between them, round midnight. */
export function curveAt(curve, hour) {
  const n = curve.length;
  const x = ((((hour - 0.5) % 24) + 24) % 24) * (n / 24);
  const i = Math.floor(x), f = x - i;
  return curve[i % n] * (1 - f) + curve[(i + 1) % n] * f;
}

/** A saved terrain layer's (its params.layer) route by id or name. */
const routeIn = (layer, routeId) => (Array.isArray(layer?.routes) ? layer.routes.findIndex((r) => r?.id === routeId || r?.name === routeId) : -1);

/**
 * The traffic a saved terrain layer's route has in effect (normalized), or null (none: said so, or no such route).
 * A road whose traffic is not set has the defaults (o.defaults false: none). o.raw: what it keeps, as it is.
 */
export function layerRouteTraffic(layer, routeId, o = {}) {
  const i = routeIn(layer, routeId);
  if (i < 0) return null;
  const raw = layer.routes[i].traffic;
  if (o.raw) return raw;
  const kind = layer.routes[i].kind ?? 'road';
  return ROAD_KINDS.has(kind) ? effectiveTraffic(raw, o.defaults ?? true, kind) : normalizeTrafficSpec(raw);
}
/** The route kinds that carry road traffic (world/transport/routes/flow.js's links). */
export const ROAD_KINDS = new Set(['road', 'highway', 'street', 'avenue']);

/**
 * A copy of a saved terrain layer (a terrain's params.layer) with one route's traffic set: spec undefined: not set
 * (the defaults again); null or { on: false }: none, kept as said; else the spec (keptTraffic). The layer's other
 * fields are shared with the old one (only its routes list is new). Null: no such route.
 */
export function layerWithRouteTraffic(layer, routeId, spec) {
  const i = routeIn(layer, routeId);
  if (i < 0) return null;
  const T = keptTraffic(spec);
  const routes = layer.routes.slice();
  const r = { ...routes[i] };
  if (T) r.traffic = T;
  else delete r.traffic;
  routes[i] = r;
  return { ...layer, routes };
}
