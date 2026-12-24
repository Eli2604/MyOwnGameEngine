/**
 * The road traffic's side of the routing hook (FEAT-238: WP-RT4's registerRoadTraffic, world/transport/routes/routing.js,
 * filled from WP-RT3's model, flow.js and flowSpec.js). A road's traffic is kept on its route in the terrain's saved
 * layer (params.layer.routes[k].traffic: { on, curve: [24], mix, limit, scale }); the routing panel calls the curve
 * its density. Every road has traffic unless its setting says none (WP-TRAFFIC2): a road left alone has the defaults
 * (read gives them, `default: true`); its density slider (`scale`, × the curve, 0: none) and its on/off are kept
 * with it. Imported for its effect (editor/routingPanel.js): it registers itself.
 */
import { registerRoadTraffic } from './routing.js';
import { layerRouteTraffic, layerWithRouteTraffic, trafficSetting, normalizeTrafficSpec, kindScale, SCALE_MAX } from './flowSpec.js';
import { flowCounts, setRouteTraffic } from './flow.js';
import { cityTrafficCounts } from './traffic.js';

/** Every terrain node of a scene's object tree (children too). */
function* terrains(list) {
  for (const o of list ?? []) {
    if (o?.type === 'terrain' && o.params?.layer) yield o;
    if (o?.children?.length) yield* terrains(o.children);
  }
}
/** The terrain node whose saved layer has the route (by id or name), or null. */
function terrainWith(scene, routeId) {
  for (const o of terrains(scene?.objects)) if ((o.params.layer.routes ?? []).some((r) => r?.id === routeId || r?.name === routeId)) return o;
  return null;
}

/**
 * A road's traffic as the panel reads it: { density: [24] (the curve, unscaled), mix, limit?, scale (the slider: ×
 * the curve), on (false: off, said so), default (true: not set, the defaults) }, or null (no such road).
 */
export function readRoadTraffic(scene, routeId) {
  const o = terrainWith(scene, routeId);
  if (!o) return null;
  const raw = layerRouteTraffic(o.params.layer, routeId, { raw: true });
  const set = trafficSetting(raw);
  // (off or scaled to 0: its kept curve and mix shown, the defaults where it kept none)
  const S = set ?? normalizeTrafficSpec({ ...(raw && typeof raw === 'object' ? raw : {}), on: true, scale: 1 }) ?? normalizeTrafficSpec(true);
  const shown = set === undefined ? normalizeTrafficSpec(true) : S;
  // (not set: its kind's density, FEAT-247 (5))
  const kind = (o.params.layer.routes ?? []).find((r) => r?.id === routeId || r?.name === routeId)?.kind ?? 'road';
  const scale = raw && typeof raw === 'object' && raw.scale != null ? +raw.scale : set === undefined ? kindScale(kind) : 1;
  return {
    density: shown.curve.slice(), mix: { ...shown.mix }, ...(shown.limit ? { limit: shown.limit } : {}),
    scale, on: !(raw === false || raw?.on === false), default: set === undefined, none: set === null, max: SCALE_MAX,
  };
}

/**
 * A road's density curve, mix, limit, density slider (scale: × the curve, 0: none) or on/off changed (the rest
 * kept; a road whose traffic is not set starts from the defaults); `reset: true`: not set again (the defaults). The
 * terrain's params.layer is replaced (not changed in place: the caller's undo keeps the old one). A live world
 * (o.world) has its traffic on that road changed at once. False: no such road.
 */
export function writeRoadTraffic(scene, routeId, { density, mix, limit, on, scale, reset } = {}, o = {}) {
  const node = terrainWith(scene, routeId);
  if (!node) return false;
  let spec;
  if (reset) spec = undefined;
  else {
    const raw = layerRouteTraffic(node.params.layer, routeId, { raw: true });
    const kind = (node.params.layer.routes ?? []).find((r) => r?.id === routeId || r?.name === routeId)?.kind ?? 'road';
    const was = raw && typeof raw === 'object' ? raw : raw === true || raw == null ? normalizeTrafficSpec({ scale: kindScale(kind) }) ?? {} : {};
    spec = { ...was, ...(density ? { curve: density } : {}), ...(mix ? { mix } : {}), ...(limit != null ? { limit } : {}), ...(scale != null ? { scale } : {}) };
    if (on != null) spec.on = !!on;
    else if (raw === false) spec.on = false;
  }
  const L = layerWithRouteTraffic(node.params.layer, routeId, spec);
  if (!L) return false;
  node.params = { ...node.params, layer: L };
  const T = o.world?.roadTraffic;
  if (T) setRouteTraffic(T, routeId, layerRouteTraffic(L, routeId));
  return true;
}

/**
 * The live counts the panel shows in Play: { avgSpeed (m/s), vehicles, queues: [{ route, name, length, vehicles }] },
 * or null: the routes' traffic and the city's own streets' (world.city: world/transport/routes/traffic.js cityTrafficCounts).
 */
export function roadTrafficCounts(world) {
  const T = world?.roadTraffic, city = world?.city?.lanes ? world.city : null;
  if (!T && !city) return null;
  const C = T ? flowCounts(T) : { vehicles: 0, avgSpeed: 0, queues: [], routes: {} };
  const Y = city ? cityTrafficCounts(city) : { vehicles: 0, avgSpeed: 0, queues: [] };
  const n = C.vehicles + Y.vehicles;
  return {
    avgSpeed: n ? ((C.avgSpeed ?? 0) * C.vehicles + (Y.avgSpeed ?? 0) * Y.vehicles) / n : 0,
    vehicles: n,
    queues: [...C.queues.map((q) => ({ route: q.route, name: C.routes[q.route]?.name ?? String(q.route), length: q.length, vehicles: q.vehicles })), ...Y.queues],
  };
}

registerRoadTraffic({ read: readRoadTraffic, write: (scene, routeId, v, o) => writeRoadTraffic(scene, routeId, v, o), counts: roadTrafficCounts });
