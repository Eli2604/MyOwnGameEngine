import { cityPlace } from './cityPlace.js';
import { furnishData } from './furnish.js';
import { streetsData } from './streetsLayout.js';
import { cityBuildingFileId } from './cityBuildingDesign.js';
import { buildingRig } from '../../../models/buildingFile.js';
import { floorBand } from '../../../models/cityBuilding.js';
import { GYM_SIZE } from '../../../sim/climbGymLayout.js';
import { liftPlaces } from '../../../models/composite.js';
import { bakeCityZone, unbakeCityZone } from './cityBake.js';

/**
 * The city generator as a tool (FEAT-205 (e) 8, PLAN3 HI): what a scene's city place holds, made again from its seed
 * and the rules (src/files/rules/cityRules.json) as tools/authoring/makeCity.mjs writes it into the scene's file, so the scene reads it
 * and nothing is generated as it opens. Not loaded by the page (only the script and the tests).
 *
 *   cityOfZone(zd, key) → { zone, interiors, layout }: the city place zd (the scene's zone `key`, with a `city` and its
 *                       cityStreets) made
 *                       again: its layout (src/world/gen/city/layout.js), its streets (their `layout`: world/gen/city/streetsLayout.js
 *                       streetsData), its trees, its buildings (each its file's id, `file`), their insides as places of
 *                       their own (each building's furniture where it stands, `furniture`: src/world/gen/city/furnish.js
 *                       furnishData), the rest of the zone's objects (its land, the climbing gym, the signposts, the
 *                       railway) kept where they were; interiors: the insides lifted as the scene's file keeps them
 *                       ({ key: place }, each with `within` and `box`)
 *
 * The zone's city: its seed, size, station and centre its streets' params; its insides' keys its buildings' doors'
 * (`city-`, `eastgate-`); what stands on a car park (the climbing gym: sim/climbGymLayout.js GYM_SIZE) its bays left out
 * and a block its people go round (`extraBlocks`: src/world/life/crowd.js), as the Port city's builder did.
 */
const GENERATED = new Set(['cityStreets', 'tree', 'cityBuilding']);
// (made by it too: the parks' library objects, each marked with its park: ./parks.js parkObjects; FEAT-479)
const generated = (o) => GENERATED.has(o.type) || o.park != null;

export function cityOfZone(zd, key) {
  const streets = zd.objects.find((o) => o.type === 'cityStreets');
  if (!streets) throw new Error('cityOfZone: no city streets in the place');
  const p = streets.params;
  const first = zd.objects.find((o) => o.type === 'cityBuilding' && o.params?.doorTo);
  // (a place's own prefix, `city.insides`: several cities in one scene, the region's, FEAT-272)
  const keyPrefix = zd.city?.insides ?? (first ? first.params.doorTo.replace(/b\d+$/, '') : 'city-');
  const built = cityPlace({
    seed: p.seed,
    size: [p.width, p.depth],
    origin: zd.origin?.slice() ?? [0, 0, 0],
    h: zd.world.h,
    keyPrefix,
    ...(p.rail ? { rail: { from: p.rail, name: p.station || undefined } } : {}),
    ...(p.centreX || p.centreZ ? { centre: [p.centreX, p.centreZ] } : {}),
  });
  const L = built.layout;
  // what stands on a car park: its bays under it left out, a block the people on foot go round
  for (const o of zd.objects) {
    if (o.type !== 'climbGym') continue;
    const { W, D } = GYM_SIZE;
    const r = [o.x - W / 2 - 1.5, o.z - D / 2 - 1.5, o.x + W / 2 + 1.5, o.z + D / 2 + 1.5];
    for (const lot of L.parking ?? []) if (lot.spaces) lot.spaces = lot.spaces.filter((s) => s.p[0] < r[0] || s.p[0] > r[2] || s.p[1] < r[1] || s.p[1] > r[3]);
    (L.extraBlocks ??= []).push([r[0] + 1.5, r[1] + 1.5, r[2] - 1.5, r[3] - 1.5]);
  }
  // each building its file; its plan read from there by its people (src/world/gen/city/indoor.js)
  for (const b of L.buildings) b.file = cityBuildingFileId({ kind: b.kind, width: b.width, depth: b.depth, floors: b.floors, floorH: b.floorH, mixed: b.mixed, seed: b.seed % 999999 || 1 });
  const objects = built.objects;
  for (const o of objects) {
    if (o.type === 'cityStreets') o.params = { ...o.params, layout: streetsData(L) };
    if (o.type === 'cityBuilding') fileOf(o.params);
    for (const c of o.children ?? []) for (const q of c.objects ?? []) if (q.type === 'cityBuilding') furnish(fileOf(q.params));
  }
  // its objects: the generated ones where they were in it, the rest kept
  const kept = zd.objects.filter((o) => !generated(o));
  const at = Math.max(0, zd.objects.findIndex(generated));
  const before = zd.objects.slice(0, at).filter((o) => !generated(o));
  const zone = {
    ...zd,
    world: { ...zd.world, ...built.world },
    city: { ...zd.city, layout: L },
    objects: [...before, ...objects, ...kept.slice(before.length)],
  };
  // its insides lifted as the file keeps them besides (their place in the world: `within` and `box`, on them where
  // they are in their buildings too)
  const lifted = liftPlaces({ zones: { [key]: zone } }).zones;
  const interiors = {};
  for (const b of built.interiors) for (const k of b.keys) interiors[k] = lifted[k];
  return { zone, interiors, layout: L };
}

/**
 * The city generator run once and its city baked into the scene (FEAT-269, WP-CITY: src/world/gen/city/cityBake.js): the
 * zone made again as cityOfZone makes it (a baked zone taken back to the streets it was made from first), its streets
 * then the terrain's routes, its blocks the terrain's areas. → { zone, interiors, layout }, as cityOfZone.
 */
export function bakeCity(zd, key) {
  const { zone, interiors, layout } = cityOfZone(unbakeCityZone(zd), key);
  return { zone: bakeCityZone(zone, key), interiors, layout };
}

/**
 * A city placed in the editor (its city streets object: seed, size, station, centre; no layout of its own) laid out by
 * the generator once and baked as the Port city is: → { objects, city } — the terrain (its streets and railway as
 * routes, its blocks as areas), its trees and buildings (each its library file's id), moved to where the streets object
 * stood (its middle at its x, z), and the place's `city` (its layout, `baked`, `blocks`). Their insides with them
 * (WP-PORTCITY2, FEAT-269): each building's inside places its children (keys `keyPrefix` and its id: its door a portal
 * into it, as the Port city's), furnished where its file is read (else by its rooms' kinds as it is built, and written
 * as the scene is saved: world/gen/city/citySaved.js); `interiors: false` none.
 */
export function bakePlacedCity(node, { h = 1, key = 'city', interiors = true, keyPrefix = `${key}-` } = {}) {
  const p = node.params ?? {};
  const w = p.width ?? 400, d = p.depth ?? 400;
  const built = cityPlace({ seed: p.seed ?? 1, size: [w, d], h, interiors, keyPrefix, ...(p.rail ? { rail: { from: p.rail, name: p.station || undefined } } : {}), ...(p.centreX || p.centreZ ? { centre: [p.centreX, p.centreZ] } : {}) });
  const L = built.layout;
  for (const b of L.buildings) b.file = cityBuildingFileId({ kind: b.kind, width: b.width, depth: b.depth, floors: b.floors, floorH: b.floorH, mixed: b.mixed, seed: b.seed % 999999 || 1 });
  for (const o of built.objects) {
    if (o.type !== 'cityBuilding') continue;
    fileOf(o.params);
    // (its inside's building: its file named, its furniture where the file is read)
    for (const c of o.children ?? []) for (const q of c.objects ?? []) if (q.type === 'cityBuilding') furnishIfRead(fileOf(q.params));
  }
  const st = built.objects.find((o) => o.type === 'cityStreets');
  st.params = { ...st.params, lights: p.lights ?? true };
  const zone = bakeCityZone({ objects: built.objects, city: { layout: L, seed: p.seed ?? 1 } }, key);
  const dx = (node.x ?? w / 2) - w / 2, dz = (node.z ?? d / 2) - d / 2;
  const objects = zone.objects.map((o) => ({ ...o, x: (o.x ?? 0) + dx, z: (o.z ?? 0) + dz }));
  return { objects, city: { ...zone.city, ...(dx || dz ? { at: [dx, dz] } : {}) } };
}

/** A building's params given its file's id. */
function fileOf(params) {
  params.file = cityBuildingFileId(params);
  return params;
}

/** furnish, where its file is read (the page's library, or made in memory); else as it is (furnished by its rooms as it is built). */
function furnishIfRead(params) {
  if (buildingRig(params.file)?.plan) furnish(params);
  return params;
}

/** A building's inside given its furniture where it stands (its band of floors). */
function furnish(params) {
  const P = buildingRig(params.file)?.plan;
  if (!P) throw new Error(`cityOfZone: no file for ${params.file} (node tools/authoring/makeCity.mjs buildings first)`);
  params.furniture = furnishData(P, params.seed, floorBand(params, P.floors));
  return params;
}
