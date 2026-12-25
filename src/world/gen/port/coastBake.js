import { startTakeover } from '../../../models/groundTakeover.js';
import { flattenObjects } from '../../../models/composite.js';

/**
 * The Port city's coast places baked into terrains (FEAT-269, WP-PORTCITY2): the harbour, the highway and the railway
 * stood on a window of the coast (models/portCoast.js portLand: the coast's one surface function voxelised in each
 * place). Baked, each place's ground is a terrain (models/terrain.js) with a height map (models/terrainHeightmap.js):
 * its columns as the coast laid them (the quay and its wall down to the floor, the yard's paving, the highway's
 * asphalt and lines, the crane rails and the spur's rails flush in their ground, the railway's bed, its embankment and
 * cutting, the river's channel: their tops, depths, materials and colours), which the Terrain mode's brushes, areas,
 * roads and water then edit. The coast object stays for the sea only (`seaOnly`: the sea's level, and on the highway the
 * walk boxes of the ramp up to the city), as in the cities. The world built from the terrain is the coast's voxel for
 * voxel (test/coastBake.test.js).
 *
 *   coastTerrain(world, owner)   → the terrain (`baked: 'coast'`) of a world's coast: every voxel of the coast object
 *                                  (its owner index) its ground (models/groundTakeover.js startTakeover, `owners`)
 *   bakeCoastZone(zone, world)   → the zone baked: its coast object `seaOnly`, the terrain after its objects; what stood on the
 *                                  coast (y 'auto') put at the height it stood at in `world` (the terrain is laid
 *                                  after the place's objects, models/voxelizer.js: they would find no ground under them)
 *   unbakeCoastZone(zone)        → the zone on its coast land again (the terrain out, the coast object whole; what stood
 *                                  on it keeps its height)
 *   isBakedCoast(zone)           → its ground a baked coast's terrain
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
