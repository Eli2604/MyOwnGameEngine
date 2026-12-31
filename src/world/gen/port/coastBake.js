import { startTakeover } from '../terrain/groundTakeover.js';
import { flattenObjects } from '../../../models/composite.js';
import { emptyLayer, decodeLayer, encodeLayer, normalizeRoute } from '../terrain/terrainLayer.js';
import { HW, HARBOUR, HIGHWAY, ROAD_Z, GATE_X, CROSS, SLIP, SEA_Y } from '../../../files/coastFile.js';
import { terrainField } from '../terrain/terrain.js';
import ROADS from '../../../files/rules/coastRoads.json' with { type: 'json' };
import LAND_RULES from '../../../files/rules/coastLand.json' with { type: 'json' };

/**
 * The Port city's coast places baked into terrains (FEAT-269, WP-PORTCITY2): the harbour, the highway and the railway
 * stood on a window of the coast (the portLand model before round 460, now tools/authoring/lands/portCoast.js coastLand:
 * the coast's one surface function voxelised in each place; FEAT-488 made the engine's portLand the sea only). Baked, each place's ground is a terrain (world/gen/terrain/terrain.js) with a height map (world/gen/terrain/terrainHeightmap.js):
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
 *                                  on it keeps its height; its voxels the authoring tool's coastLand: withCoastLand)
 *   isBakedCoast(zone)           → its ground a baked coast's terrain
 *   coastRoads(key)              → the place's coast roads as road routes (its frame; WP-PORTDECK): on the highway its
 *                                  two carriageways, one way each between their edge lines (the coast's cross-section,
 *                                  src/files/coastFile.js HW), from the harbour's gate road to the city's edge; in the
 *                                  harbour the access road from the yard's middle lane out through the gate, two way;
 *                                  the interchange's four slip roads (one way) and its crossroad (its deck a route at
 *                                  the bridge's height, over the carriageways) too (WP-PORTROUTES: interchangeRoads).
 *                                  Their lanes, names, surface and traffic src/files/rules/coastRoads.json; their lines
 *                                  the ground's own (`painted`). [] for another place
 *   roadCoastZone(zone, key)     → the zone with its coast roads on its baked terrain (its layer's routes, in the
 *                                  terrain's frame; the same ids laid again replace them), the ground untouched (the
 *                                  height map is what it is: the routes are only kept, as a sea route is), so the
 *                                  routing pane and the traffic (world/transport/routes/flow.js) see them
 *
 *   coastLandPatches(scene)      → the land drawn round the places from their baked terrains (WP-PORTROUTES): one patch a
 *                                  baked coast place, { box (world x0, z0, x1, z1), margin (src/files/rules/coastLand.json),
 *                                  height(x, z) (m over the sea; null where its terrain has no ground: the sea), key (its
 *                                  terrain's as edited) }: world/gen/terrain/archipelago.js draws the land there as its terrain has
 *                                  it (a brush stroke, an area: edited), past its edge its edge's ground eased into the
 *                                  coast's land (its heightmap, public/library/lands/portCoast.land.json) over the margin,
 *                                  not the land over it
 *   coastArchSpec(scene)         → the scene's archipelago with its coast's patches (main.js: the view's; null: none)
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
    // (each carriageway with a node where its slip roads leave and join it: the route net's junctions, WP-PORTROUTES)
    const at = [SLIP.u0, SLIP.u1].filter((u) => u > 0 && u < L);
    const way = (id, name, side, us) => ({ id, name, kind: 'road', points: us.map((u) => [u, r2(z + side * mid)]), width, shoulder: 0, lanes: H.lanes, oneway: true, painted: true, surface: H.surface, streetlight: H.streetlight, traffic: { ...H.traffic } });
    const out = [way('coast-highway-east', `${H.name} (eastbound)`, 1, [0, ...at, L]), way('coast-highway-west', `${H.name} (westbound)`, -1, [L, ...at.slice().reverse(), 0])];
    if (at.length < 2 || !R.slip || !R.crossroad) return out;
    return [...out, ...interchangeRoads(R, z, mid)];
  }
  if (key === 'harbour') {
    const A = R.access, z = ROAD_Z - HARBOUR.origin[2];
    const x0 = Math.max(0, A.from - HARBOUR.origin[0]), x1 = HARBOUR.size[0];
    if (!(x1 > x0) || !(GATE_X > A.from)) return [];
    return [{ id: 'coast-access-road', name: A.name, kind: 'road', points: [[x0, z], [x1, z]], width: A.width, shoulder: 0, lanes: A.lanes, painted: true, surface: A.surface, streetlight: A.streetlight, traffic: { ...A.traffic } }];
  }
  return [];
}

/**
 * The interchange's roads (WP-PORTROUTES; the highway's frame, z its axis, mid a carriageway's middle off it): the four
 * slip roads, one way each, leaving and joining the carriageways at the coast's SLIP u0 and u1 (out to their own line,
 * SLIP.near off the axis, over `taper` m), along it and out to SLIP.out where they cross the crossroad at the land's level
 * (a junction each side); and the crossroad across the highway at the middle of CROSS (u0..u1), from the place's edge
 * up its embankments (ground-sampled: height 0) to the bridge, whose deck (from |v| CROSS.ramp0 in) is a route of its own
 * at the bridge's height (HW.bridge: the net's pass over the carriageways, no junction with them). Driven on the right.
 */
function interchangeRoads(R, z, mid) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const S = R.slip, C = R.crossroad;
  const uc = r2((CROSS.u0 + CROSS.u1) / 2), north = -z, south = HIGHWAY.size[2] - z;
  const t = Math.max(0, Math.min(S.taper, SLIP.out0 - SLIP.u0, SLIP.u1 - SLIP.in1));
  const P = (u, v) => [r2(u), r2(z + v)];
  const slip = (id, name, pts) => ({ id, name: `${S.name} (${name})`, kind: 'road', points: pts, width: HW.slip, shoulder: 0, lanes: S.lanes, oneway: true, painted: true, surface: S.surface, streetlight: S.streetlight, traffic: { ...S.traffic } });
  const cross = (id, name, vs, height = 0) => ({ id, name: `${C.name}${name}`, kind: 'road', points: vs.map((v) => P(uc, v)), width: C.width, shoulder: 0, lanes: C.lanes, height, painted: true, surface: C.surface, streetlight: C.streetlight, traffic: { ...C.traffic } });
  const n = SLIP.near, o = SLIP.out;
  return [
    // (eastbound, the south side +v: off before the bridge, on after it)
    slip('coast-slip-east-off', 'eastbound exit', [P(SLIP.u0, mid), P(SLIP.u0 + t, n), P(SLIP.out0, n), P(SLIP.out1, o), P(uc, o)]),
    slip('coast-slip-east-on', 'eastbound entry', [P(uc, o), P(SLIP.in0, o), P(SLIP.in1, n), P(SLIP.u1 - t, n), P(SLIP.u1, mid)]),
    // (westbound, the north side −v: off at u1, on again at u0)
    slip('coast-slip-west-off', 'westbound exit', [P(SLIP.u1, -mid), P(SLIP.u1 - t, -n), P(SLIP.in1, -n), P(SLIP.in0, -o), P(uc, -o)]),
    slip('coast-slip-west-on', 'westbound entry', [P(uc, -o), P(SLIP.out1, -o), P(SLIP.out0, -n), P(SLIP.u0 + t, -n), P(SLIP.u0, -mid)]),
    cross('coast-crossroad-north', ' (north)', [north, -o, -CROSS.ramp0]),
    cross('coast-crossroad-bridge', ' (on the bridge)', [-CROSS.ramp0, CROSS.ramp0], HW.bridge),
    cross('coast-crossroad-south', ' (south)', [CROSS.ramp0, o, south]),
  ];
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

/* ------------------------------------------------------------------ the land drawn round the places (WP-PORTROUTES) */

// (a terrain's field kept by its layer as saved: an edit lays a new one; the height map is the bake's)
const FIELDS = new WeakMap();
/** A string's hash (FNV-1a, hex): a terrain's edits told apart. */
function hash(t) {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}
/** coastLandPatches: see the head of the file. */
export function coastLandPatches(scene, R = LAND_RULES) {
  const out = [];
  for (const [key, zone] of Object.entries(scene?.zones ?? {})) {
    if (!isBakedCoast(zone) || !zone.origin) continue;
    const T = zone.objects.find((o) => o?.type === 'terrain' && o.baked === 'coast');
    const p = T.params, h = zone.world?.h ?? 1;
    const tag = p.layer ?? p;
    let E = FIELDS.get(tag);
    if (!E || E.h !== h || E.areas !== JSON.stringify(p.areas ?? [])) {
      E = { h, areas: JSON.stringify(p.areas ?? []), F: terrainField(p, h), key: hash(JSON.stringify(p.layer ?? null) + JSON.stringify(p.areas ?? [])) };
      FIELDS.set(tag, E);
    }
    const F = E.F;
    const [ox, oy, oz] = zone.origin;
    const cx = ox + (T.x ?? 0), cz = oz + (T.z ?? 0), top = oy + (T.y ?? 0) + h - SEA_Y;
    const box = [cx - p.width / 2, cz - p.depth / 2, cx + p.width / 2, cz + p.depth / 2];
    const height = (x, z) => {
      const i = Math.max(0, Math.min(F.nx - 1, Math.round((x - cx) / h) + F.hx));
      const k = Math.max(0, Math.min(F.nz - 1, Math.round((z - cz) / h) + F.hz));
      const c = i + F.nx * k;
      // (no ground there as baked and none laid since: the sea, the coast's own floor under it)
      if (F.ground0 && F.ground0[c] < 0 && !(F.ground[c] > 0)) return null;
      return F.ground[c] + top;
    };
    out.push({ place: key, box, margin: R.margin, height, key: `${key}:${E.key}` });
  }
  return out;
}
/** coastArchSpec: see the head of the file. */
export function coastArchSpec(scene, R = LAND_RULES) {
  const A = scene?.archipelago;
  if (!A) return null;
  const patches = coastLandPatches(scene, R);
  return patches.length ? { ...A, patches, patchKey: patches.map((q) => q.key).join('|') } : A;
}
