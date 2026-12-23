/**
 * The road traffic's side of the routing hook (FEAT-238: WP-RT4's registerRoadTraffic, world/transport/routing.js,
 * filled from WP-RT3's model, flow.js and flowSpec.js). A road's traffic is kept on its route in the terrain's saved
 * layer (params.layer.routes[k].traffic: { on, curve: [24], mix, limit }); the routing panel calls the curve its
 * density. Imported for its effect (editor/routingPanel.js): it registers itself.
 */
import { registerRoadTraffic } from '../transport/routing.js';
import { layerRouteTraffic, layerWithRouteTraffic } from './flowSpec.js';
import { flowCounts, setRouteTraffic } from './flow.js';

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

/** A road's traffic as the panel reads it: { density: [24], mix }, or null (no traffic on it). */
export function readRoadTraffic(scene, routeId) {
  const o = terrainWith(scene, routeId);
  const S = o ? layerRouteTraffic(o.params.layer, routeId) : null;
  return S ? { density: S.curve.slice(), mix: { ...S.mix }, ...(S.limit ? { limit: S.limit } : {}) } : null;
}

/**
 * A road's density curve or mix changed (the other kept; a road without traffic gets the defaults for what is not
 * given). The terrain's params.layer is replaced (not changed in place: the caller's undo keeps the old one). A live
 * world (o.world) has its traffic on that road changed at once. False: no such road.
 */
export function writeRoadTraffic(scene, routeId, { density, mix, limit, on } = {}, o = {}) {
  const node = terrainWith(scene, routeId);
  if (!node) return false;
  const was = layerRouteTraffic(node.params.layer, routeId) ?? {};
  const spec = on === false ? null : { ...was, ...(density ? { curve: density } : {}), ...(mix ? { mix } : {}), ...(limit != null ? { limit } : {}) };
  const L = layerWithRouteTraffic(node.params.layer, routeId, spec);
  if (!L) return false;
  node.params = { ...node.params, layer: L };
  const T = o.world?.roadTraffic;
  if (T) setRouteTraffic(T, routeId, layerRouteTraffic(L, routeId));
  return true;
}

/** The live counts the panel shows in Play: { avgSpeed (m/s), queues: [{ route, name, length, vehicles }] }, or null. */
export function roadTrafficCounts(world) {
  const T = world?.roadTraffic;
  if (!T) return null;
  const C = flowCounts(T);
  return {
    avgSpeed: C.avgSpeed ?? 0,
    vehicles: C.vehicles,
    queues: C.queues.map((q) => ({ route: q.route, name: C.routes[q.route]?.name ?? String(q.route), length: q.length, vehicles: q.vehicles })),
  };
}

registerRoadTraffic({ read: readRoadTraffic, write: (scene, routeId, v) => writeRoadTraffic(scene, routeId, v), counts: roadTrafficCounts });
