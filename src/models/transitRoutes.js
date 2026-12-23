/**
 * The scene's transport routes in the world's frame (FEAT-238; world/transport/routes/routes.js): every route drawn on the
 * scene's terrains (their brush layers' D.routes, models/terrainLayer.js), moved to the terrain's place in the world as
 * the route network does (models/routeNet.js worldRouteNet), their stations with them. What the service
 * (world/transport/routes/service.js) runs on: models/voxelizer.js gives a world with lines (scene.transport) its
 * `world.transit = { transport, routes }`, sim/simulation.js steps it (stepTransit), render/transit.js draws it.
 *
 *   worldTransitRoutes(world)   [route, …] in the world's frame
 *   transitOf(scene, world)     { transport, routes } when the scene has lines, else null
 *
 * Pure: no DOM, no three.js.
 */
import { terrainRoutes } from './routeNet.js';

export function worldTransitRoutes(world) {
  const out = [];
  for (const r of world?.objectTree ?? []) {
    const rec = r?.rec ?? r;
    const layer = rec?.params?.layer;
    if (!layer || rec.type !== 'terrain') continue;
    const ox = rec.x ?? 0, oz = rec.z ?? 0;
    for (const q of terrainRoutes({ layer })) out.push({ ...q, points: q.points.map(([x, z]) => [x + ox, z + oz]) });
  }
  return out;
}

export function transitOf(scene, world) {
  if (!scene?.transport?.lines?.length) return null;
  return { transport: scene.transport, routes: worldTransitRoutes(world) };
}
