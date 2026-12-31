import { startTakeover } from '../terrain/groundTakeover.js';
import { flattenObjects } from '../../../models/composite.js';
import { emptyLayer, decodeLayer, encodeLayer, normalizeRoute } from '../terrain/terrainLayer.js';
import { HW, HARBOUR, HIGHWAY, ROAD_Z, GATE_X } from '../../../models/portCoast.js';
import ROADS from '../../../files/rules/coastRoads.json' with { type: 'json' };

/**
 * The Port city's coast places baked into terrains (FEAT-269, WP-PORTCITY2): the harbour, the highway and the railway
 * stood on a window of the coast (models/portCoast.js portLand: the coast's one surface function voxelised in each
 * place). Baked, each place's ground is a terrain (world/gen/terrain/terrain.js) with a height map (world/gen/terrain/terrainHeightmap.js):
 * its columns as the coast laid them (the quay and its wall down to the floor, the yard's paving, the highway's
 * asphalt and lines, the crane rails and the spur's rails flush in their ground, the railway's bed, its embankment and
 * cutting, the river's channel: their tops, depths, materials and colours), which the Terrain mode's brushes, areas,
 * roads and water then edit. The coast object stays for the sea only (`seaOnly`: the sea's level, and on the highway the
 * walk boxes of the ramp up to the city), as in the cities. The world built from the terrain is the coast's voxel for
 * voxel (test/coastBake.test.js).
 *
 *   coastTerrain(world, owner)   → the terrain (`baked: 'coast'`) of a world's coast: every voxel of the coast object
 *                                  (its owner index) its ground (world/gen/terrain/groundTakeover.js startTakeover, `owners`)
 *   bakeCoastZone(zone, world)   → the zone baked: its coast object `seaOnly`, the terrain after its objects; what stood on the
 *                                  coast (y 'auto') put at the height it stood at in `world` (the terrain is laid
 *                                  after the place's objects, models/voxelizer.js: they would find no ground under them)
 *   unbakeCoastZone(zone)        → the zone on its coast land again (the terrain out, the coast object whole; what stood
 *                                  on it keeps its height)
 *   isBakedCoast(zone)           → its ground a baked coast's terrain
 *   coastRoads(key)              → the place's coast roads as road routes (its frame; WP-PORTDECK): on the highway its
 *                                  two carriageways, one way each between their edge lines (the coast's cross-section,
 *                                  models/portCoast.js HW), from the harbour's gate road to the city's edge; in the
 *                                  harbour the access road from the yard's middle lane out through the gate, two way.
 *                                  Their lanes, names, surface and traffic src/files/rules/coastRoads.json; their lines
 *                                  the ground's own (`painted`). [] for another place
 *   roadCoastZone(zone, key)     → the zone with its coast roads on its baked terrain (its layer's routes, in the
 *                                  terrain's frame; the same ids laid again replace them), the ground untouched (the
 *                                  height map is what it is: the routes are only kept, as a sea route is), so the
 *                                  routing pane and the traffic (world/transport/routes/flow.js) see them
 *
 * Run by tools/authoring/makePortFiles.mjs `terrain` (it builds each place's world first). Pure but for the world
 * given: no DOM, no three.js.
 */
export const isBakedCoast = (zone) => !!zone?.objects?.some((o) => o?.type === 'terrain' && o.baked === 'coast');

/** The terrain of a world's coast (see the head of the file). */
export function coastTerrain(world, owner, name = 'the coast') {
  const T = startTakeover(world, { name, owners: [owner] });
  while (!T.step(64).done);
  const { object } = T.result();
  return { ...object, baked: 'coast', params: { ...object.params, name: `${name}: the coast's ground` } };
}

/** The zone with its coast baked into a terrain (see the head of the file). */
export function bakeCoastZone(zone, world) {
  if (isBakedCoast(zone)) return zone;
  const flat = flattenObjects(zone.objects);
  const at = flat.findIndex((e) => e.node.type === 'portLand' && !e.node.params?.seaOnly);
  if (at < 0) throw new Error('bakeCoastZone: no coast land in the place');
  const terrain = coastTerrain(world, at, zone.label ?? zone.name ?? 'the coast');
  const h = world.h;
  const pin = new Map();
  for (const [i, e] of flat.entries()) if (e.node.y === 'auto' && world.origins?.[i]) pin.set(e.node, Math.round((world.origins[i][1] - h) * 1000) / 1000);
  const copy = (o) => {
    const c = { ...o, ...(pin.has(o) ? { y: pin.get(o) } : {}) };
    if (o === flat[at].node) c.params = { ...o.params, seaOnly: true };
    if (o.children?.length) c.children = o.children.map(copy);
    return c;
  };
  // (the terrain last: the place's objects keep their numbers, so their seeds and looks)
  return { ...zone, objects: [...zone.objects.map(copy), terrain] };
}

/** The zone on its coast land again (see the head of the file). */
export function unbakeCoastZone(zone) {
  if (!isBakedCoast(zone)) return zone;
  const objects = zone.objects.filter((o) => !(o?.type === 'terrain' && o.baked === 'coast')).map((o) => (o?.type === 'portLand' && o.params?.seaOnly ? { ...o, params: { ...o.params, seaOnly: false } } : o));
  return { ...zone, objects };
}

/** coastRoads: see the head of the file. */
export function coastRoads(key, R = ROADS) {
  const r2 = (v) => Math.round(v * 100) / 100;
  if (key === 'highway') {
    const H = R.highway, L = HIGHWAY.size[0], z = ROAD_Z - HIGHWAY.origin[2];
    // (a carriageway's middle: between its inner and outer edge lines, |v| from the axis; driven on the right: east on the south side, +z)
    const mid = HW.edge + HW.lane, width = 2 * HW.lane;
    const way = (id, name, side, from, to) => ({ id, name, kind: 'road', points: [[from, r2(z + side * mid)], [to, r2(z + side * mid)]], width, shoulder: 0, lanes: H.lanes, oneway: true, painted: true, surface: H.surface, streetlight: H.streetlight, traffic: { ...H.traffic } });
    return [way('coast-highway-east', `${H.name} (eastbound)`, 1, 0, L), way('coast-highway-west', `${H.name} (westbound)`, -1, L, 0)];
  }
  if (key === 'harbour') {
    const A = R.access, z = ROAD_Z - HARBOUR.origin[2];
    const x0 = Math.max(0, A.from - HARBOUR.origin[0]), x1 = HARBOUR.size[0];
    if (!(x1 > x0) || !(GATE_X > A.from)) return [];
    return [{ id: 'coast-access-road', name: A.name, kind: 'road', points: [[x0, z], [x1, z]], width: A.width, shoulder: 0, lanes: A.lanes, painted: true, surface: A.surface, streetlight: A.streetlight, traffic: { ...A.traffic } }];
  }
  return [];
}

/** roadCoastZone: see the head of the file. */
export function roadCoastZone(zone, key, R = ROADS) {
  const roads = coastRoads(key, R);
  const at = zone?.objects?.findIndex((o) => o?.type === 'terrain' && o.baked === 'coast') ?? -1;
  if (!roads.length || at < 0) return zone;
  const t = zone.objects[at];
  const tx = t.x ?? 0, tz = t.z ?? 0;
  const D = decodeLayer(t.params.layer) ?? emptyLayer(t.params);
  const ids = new Set(roads.map((r) => r.id));
  const routes = (D.routes ?? []).filter((r) => !ids.has(r.id));
  // (in the terrain's frame: the place's less the terrain's middle)
  for (const r of roads) routes.push(normalizeRoute({ ...r, points: r.points.map(([x, z]) => [Math.round((x - tx) * 100) / 100, Math.round((z - tz) * 100) / 100]) }, routes.length));
  const objects = zone.objects.slice();
  objects[at] = { ...t, params: { ...t.params, layer: encodeLayer({ ...D, routes }) } };
  return { ...zone, objects };
}
