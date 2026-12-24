/**
 * The scene's transport routes in the world's frame (FEAT-238; world/transport/routes/routes.js): every route drawn on the
 * scene's terrains (their brush layers' D.routes, models/terrainLayer.js), moved to the terrain's place in the world as
 * the route network does (models/routeNet.js worldRouteNet), their stations with them. What the service
 * (world/transport/routes/service.js) runs on: models/voxelizer.js gives a world with lines (scene.transport) its
 * `world.transit = { transport, routes }`, sim/simulation.js steps it (stepTransit), render/transit.js draws it.
 *
 *   worldTransitRoutes(world)   [route, …] in the world's frame (the placed airports' included)
 *   transitOf(scene, world)     { transport, routes } when the scene has lines, else null
 *   placedAirportRoutes(objects, taken)   the scene's placed 📦 airports (WP-AIR2): each an air route of its own (two
 *                               points along its runway's way, `placed: true`) with one stop of kind airport, its layout
 *                               the object's (its entry's `airport`, carried in its params: models/imported.js), turned
 *                               and moved with it. The station's id: its params' `airport.station` (stamped when it is
 *                               placed: stampAirportStation), else one made from its name. Flights name it as any.
 *   stampAirportStation(node, objects)    a placed airport's station id made unique in the scene (at placement)
 *
 * Pure: no DOM, no three.js.
 */
import { terrainRoutes } from './routeNet.js';
import { normalizeStop, routeStops, stopId } from '../world/transport/routes/routes.js';

export function worldTransitRoutes(world) {
  const out = [];
  const objects = [];
  for (const r of world?.objectTree ?? []) {
    const rec = r?.rec ?? r;
    if (rec?.type === 'imported' && rec.params?.airport?.custom) objects.push(rec);
    const layer = rec?.params?.layer;
    if (!layer || rec.type !== 'terrain') continue;
    const ox = rec.x ?? 0, oz = rec.z ?? 0;
    for (const q of terrainRoutes({ layer })) out.push({ ...q, points: q.points.map(([x, z]) => [x + ox, z + oz]) });
  }
  if (objects.length) out.push(...placedAirportRoutes(objects, new Set(out.flatMap((q) => routeStops(q).map((s) => s.id)))));
  return out;
}

/** A placed airport's route and station (see the head of this file); taken: the station ids already in the scene. */
export function placedAirportRoutes(objects = [], taken = new Set()) {
  const out = [];
  for (const r of objects) {
    const rec = r?.rec ?? r;
    const A = rec?.params?.airport;
    if (rec?.type !== 'imported' || !A?.custom) continue;
    const name = String(A.name ?? rec.params.name ?? 'Airport').slice(0, 60);
    let id = typeof A.station === 'string' && A.station.trim() ? A.station.trim().slice(0, 60) : stopId(name, taken);
    if (taken.has(id)) id = stopId(name, taken);
    taken.add(id);
    // (its frame turned as the object: rotation° about y, its +x the runway's way: heading −rotation)
    const h = (-(+rec.rotation || 0) * Math.PI) / 180;
    const x = +rec.x || 0, z = +rec.z || 0;
    const route = { id: `airport:${id}`, name, kind: 'air', mode: 'air', vehicles: ['plane', 'helicopter'], points: [[x, z], [x + Math.cos(h) * 10, z + Math.sin(h) * 10]], loop: false, altitude: Math.max(0, +A.altitude || 0), placed: true };
    const gates = Array.isArray(A.custom.gates) ? A.custom.gates.length : 1;
    const stop = normalizeStop({ id, name, kind: 'airport', s: 0, lat: 0, platforms: Math.max(1, gates), dwell: A.dwell, layout: { heading: h, elev: +A.elev || +rec.y || 0, custom: A.custom, object: rec.params.id } }, 0, route);
    out.push({ ...route, stops: [stop] });
  }
  return out;
}

/** A placed airport's station id stamped on it, unique among the scene's stations (its objects' routes and airports). */
export function stampAirportStation(node, objects = []) {
  const A = node?.params?.airport;
  if (!A?.custom) return node;
  const others = worldTransitRoutes({ objectTree: (objects ?? []).filter((o) => o !== node) });
  const taken = new Set(others.flatMap((q) => routeStops(q).map((s) => s.id)));
  A.station = stopId(A.name ?? node.params.name ?? 'Airport', taken);
  return node;
}

export function transitOf(scene, world) {
  if (!scene?.transport?.lines?.length) return null;
  return { transport: scene.transport, routes: worldTransitRoutes(world) };
}
