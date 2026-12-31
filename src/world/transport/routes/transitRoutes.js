/**
 * The scene's transport routes in the world's frame (FEAT-238; world/transport/routes/routes.js): every route drawn on the
 * scene's terrains (their brush layers' D.routes, world/gen/terrain/terrainLayer.js), moved to the terrain's place in the world as
 * the route network does (world/transport/routes/routeNet.js worldRouteNet), their stations with them. What the service
 * (world/transport/routes/service.js) runs on: models/voxelizer.js gives a world with lines (scene.transport) its
 * `world.transit = { transport, routes }`, sim/simulation.js steps it (stepTransit), render/transit.js draws it.
 *
 *   worldTransitRoutes(world)   [route, …] in the world's frame (the placed airports' included)
 *   transitOf(scene, world)     { transport, routes } when the scene has lines, else null; in a world of places (the
 *                               region, FEAT-272) the routes of all its places in the frame of the one built
 *                               (scene.transitRoutes when the description carries them, main.js zoneDesc)
 *   placesTransitRoutes(scene, key)   every place's routes (its terrains' and placed airports') in the frame of place
 *                               `key` (its origin less theirs): a line runs from a station in one place to one in another
 *   sceneTransitRoutes(scene)   the routes the editor's pane and the assistant read: the place's and its world's
 *   placedAirportRoutes(objects, taken)   the scene's placed 📦 airports (WP-AIR2): each an air route of its own (two
 *                               points along its runway's way, `placed: true`) with one stop of kind airport, its layout
 *                               the object's (its entry's `airport`, carried in its params: library/models/imported.json), turned
 *                               and moved with it. The station's id: its params' `airport.station` (stamped when it is
 *                               placed: stampAirportStation), else one made from its name. Flights name it as any.
 *   stampAirportStation(node, objects)    a placed airport's station id made unique in the scene (at placement)
 *
 * Pure: no DOM, no three.js.
 */
import { terrainRoutes } from './routeNet.js';
import { normalizeRoute } from '../../gen/terrain/terrainLayer.js';
import { normalizeStop, routeStops, stopId } from './routes.js';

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
  // (a world of places: the routes of all its places, in this one's frame; the description's own when it carries them)
  const key = scene.zone ?? scene.startZone;
  const routes = Array.isArray(scene.transitRoutes) ? scene.transitRoutes : scene.zones?.[key]?.origin && Object.keys(scene.zones).length > 1 ? placesTransitRoutes(scene, key) : worldTransitRoutes(world);
  return { transport: scene.transport, routes };
}

/** A terrain's routes read from its saved layer (its routes only: the layer's cells are not decoded). */
const layerRoutes = (rec) => (rec?.type === 'terrain' && Array.isArray(rec.params?.layer?.routes) ? rec.params.layer.routes.map((r, k) => normalizeRoute(r, k)) : []);

export function placesTransitRoutes(scene, key) {
  const Z = scene?.zones ?? {};
  const o0 = Z[key]?.origin ?? [0, 0, 0];
  const out = [];
  for (const [k, z] of Object.entries(Z)) {
    if (!Array.isArray(z?.origin) || z.interior || z.indoor) continue;
    const dx = z.origin[0] - o0[0], dz = z.origin[2] - o0[2];
    const airports = [];
    for (const rec of z.objects ?? []) {
      if (rec?.type === 'imported' && rec.params?.airport?.custom) airports.push(rec);
      const ox = (rec?.x ?? 0) + dx, oz = (rec?.z ?? 0) + dz;
      for (const q of layerRoutes(rec)) out.push({ ...q, points: q.points.map(([x, zz]) => [x + ox, zz + oz]), place: k });
    }
    if (airports.length) for (const q of placedAirportRoutes(airports.map((r) => ({ ...r, x: (+r.x || 0) + dx, z: (+r.z || 0) + dz })), new Set(out.flatMap((q) => routeStops(q).map((s) => s.id))))) out.push({ ...q, place: k });
  }
  return out;
}

export function sceneTransitRoutes(scene) {
  const key = scene?.zone ?? scene?.startZone;
  if (scene?.zones?.[key]?.origin && Object.keys(scene.zones).length > 1) return placesTransitRoutes(scene, key);
  return worldTransitRoutes({ objectTree: scene?.objects ?? [] });
}
