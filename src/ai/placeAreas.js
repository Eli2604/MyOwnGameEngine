/**
 * Places in the world for agents (PLAN FEAT-232): the terrain's ◩ Areas (world/gen/terrain/terrain.js) as the
 * one area kind a placed group's home and a patrol keep to. An area is drawn or picked in the Terrain
 * mode's Areas tool (a "Place" area: height 0, its surface kept, changes nothing of the ground) and
 * named by its id (stable: given when it is made, editor/terrainPanel.js) or, for an older area
 * without one, its name. Several groups and patrols may name one.
 *
 * Who names one: the `homeArea` param (ai/patrol.js PATROL_PARAMS) of a squad, a guard post, a camp
 * patrol and a placed group (library/models/agentGroup.json; the Groups editor's Home area: `home.area` of the
 * group, copied into the placed group's homeArea, ai/groups.js groupParams). Empty: not linked, today's
 * behaviour (the drawn patrol, or the group's radius or polygon round where it stands).
 *
 * Resolved in world coordinates when the world is built (models/voxelizer.js buildScene → linkPlaces):
 *  - a patrol (the guards' e.area, ai/patrol.js drawnPatrol marks it `place`): an area of the place's
 *    outline (random spots in it, or its sweep), or a drawn path's zone (the leash) when it has a path;
 *  - a group's animals (a herd, a flock, a pack's beasts): their homeArea, the place's outline (sim/herds.js,
 *    sim/animals.js keep their goals in it), their home its middle and their range its reach;
 *  - the Groups editor's preview (ai/groupBehaviour.js): a home of { shape: 'polygon', points } (placeHome).
 * A name no area of the scene has: a warning, and they keep to a circle round where they stand.
 *
 * Pure logic (no three.js, no DOM).
 */
import { DEFAULT_AREAS, resolveArea, areaPolygon, fromArea, newAreaId } from '../world/gen/terrain/terrain.js';
import { rotationMatrix } from '../models/composite.js';
import { pointInPolygon, randomInPoly } from './patrol.js';

const r2 = (v) => +(+v).toFixed(2);

export { newAreaId };
/** How an area is named by a link: its id, else its name. */
export const areaRef = (a) => a?.id || a?.name || '';

/** An area's outline in its terrain's frame ([[x, z]…]: a rectangle's 4 corners, an ellipse's 24, a polygon's own). */
export function areaCorners(a0) {
  const a = resolveArea(a0);
  let C;
  if (a.shape === 'ellipse') C = Array.from({ length: 24 }, (_, k) => [(Math.cos((k / 24) * 2 * Math.PI) * a.width) / 2, (Math.sin((k / 24) * 2 * Math.PI) * a.depth) / 2]);
  else if (a.shape === 'polygon') C = areaPolygon(a);
  else C = [[-a.width / 2, -a.depth / 2], [a.width / 2, -a.depth / 2], [a.width / 2, a.depth / 2], [-a.width / 2, a.depth / 2]];
  return C.map(([x, z]) => fromArea(a, x, z));
}

/** A place: { id, name, ref, terrain (its name), poly (world [[x, z]…]), centre [x, z], radius (m) }. */
function placeOf(a, terrainName, toWorld) {
  const poly = areaCorners(a).map(([x, z]) => {
    const p = toWorld(x, 0, z);
    return [r2(p[0]), r2(p[2])];
  });
  const cx = poly.reduce((s, q) => s + q[0], 0) / poly.length;
  const cz = poly.reduce((s, q) => s + q[1], 0) / poly.length;
  const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
  return { id: a.id ?? null, name: a.name ?? 'Area', ref: areaRef(a), terrain: terrainName, poly, centre: [r2(cx), r2(cz)], radius: r2(radius) };
}

/**
 * The places of a built world: every terrain's areas (world.objectTree's records, world.origins: where
 * the voxelizer put each terrain, as the editor's terrainFrame), in world coordinates.
 */
export function worldPlaces(world) {
  const out = [];
  (world?.objectTree ?? []).forEach((e, k) => {
    const rec = e?.rec;
    const o = world.origins?.[k];
    if (rec?.type !== 'terrain' || !o) return;
    const R = rotationMatrix(rec.rotation, rec.tiltX, rec.tiltZ);
    const toWorld = (x, y, z) => [o[0] + R[0] * x + R[1] * y + R[2] * z, o[1] + R[3] * x + R[4] * y + R[5] * z, o[2] + R[6] * x + R[7] * y + R[8] * z];
    const areas = Array.isArray(rec.params?.areas) ? rec.params.areas : DEFAULT_AREAS;
    for (const a of areas) if (a) out.push(placeOf(a, rec.params?.name || 'Terrain', toWorld));
  });
  return out;
}

/**
 * The areas a scene names (no world needed: the editor's lists, the assistant): [{ ref, id, name, terrain,
 * node (the terrain), index (in its areas), own (false: the terrain is on the model's default areas) }],
 * every terrain's, nested ones too.
 */
export function sceneAreaList(objects = []) {
  const out = [];
  const walk = (L) => {
    for (const o of L ?? []) {
      const own = Array.isArray(o?.params?.areas);
      if (o?.type === 'terrain') (own ? o.params.areas : DEFAULT_AREAS).forEach((a, index) => a && out.push({ ref: areaRef(a), id: a.id ?? null, name: a.name ?? 'Area', terrain: o.params?.name || 'Terrain', node: o, index, own }));
      if (o?.children) walk(o.children);
    }
  };
  walk(objects);
  return out;
}

/** The place a link names among places (or a list of areas): by id, then by name (as typed, then any case); or null. */
export function findPlace(places, ref) {
  if (!ref || !places?.length) return null;
  const s = String(ref).trim();
  const lo = s.toLowerCase();
  return places.find((p) => p.id && p.id === s) ?? places.find((p) => p.name === s) ?? places.find((p) => String(p.name ?? '').toLowerCase() === lo) ?? null;
}

/** A place as a group's home (ai/groups.js homePolygon / inHome take it): a polygon in world coordinates. */
export const placeHome = (P) => ({ shape: 'polygon', points: P.poly.map((q) => q.slice()), r: P.radius, area: P.ref });
/** Is (x, z) in the place? */
export const inPlace = (P, x, z) => pointInPolygon(P.poly, x, z);
/** A random spot in the place ([x, z]). */
export const spotInPlace = (P, rnd) => randomInPoly(P.poly, rnd);

/** A circle round (x, z) as a polygon: where they keep to when the place they name is not there. */
const circleAt = (x, z, r = 12) => Array.from({ length: 16 }, (_, k) => [r2(x + Math.cos((k / 16) * 2 * Math.PI) * r), r2(z + Math.sin((k / 16) * 2 * Math.PI) * r)]);

/**
 * The places named in a built world linked (models/voxelizer.js buildScene, after every object is placed):
 * the guards' areas marked `place` (ai/patrol.js drawnPatrol) and the animals' `place`. Returns
 * { linked, missing: [refs] }.
 */
export function linkPlaces(world) {
  const places = worldPlaces(world);
  const missing = new Set();
  let linked = 0;
  // (a place not found: one circle per object, round its first man, so its men stay one team: ai/enemies.js keys a team by its area's corners)
  const fallback = new Map();
  for (const e of world.enemies ?? []) {
    const a = e.area;
    if (!a?.place) continue;
    const P = findPlace(places, a.place);
    if (!P) missing.add(a.place);
    const y = a.corners?.[0]?.[1] ?? e.p?.[1] ?? 0;
    const fk = e.objIndex ?? a.place;
    if (!P && !fallback.has(fk)) fallback.set(fk, circleAt(e.home?.[0] ?? e.p[0], e.home?.[2] ?? e.p[2]));
    const pts = (P ? P.poly : fallback.get(fk)).map(([x, z]) => [x, y, z]);
    if (a.mode === 'route') a.zone = pts;
    else (a.corners = pts), delete a.sweepPts;
    a.placeName = P?.name ?? null;
    linked++;
  }
  for (const an of world.animals ?? []) {
    if (!an.place) continue;
    const P = findPlace(places, an.place);
    if (!P) {
      missing.add(an.place);
      continue;
    }
    an.homeArea = P.poly.map((q) => q.slice());
    an.home = [P.centre[0], an.home?.[1] ?? an.p[1], P.centre[1]];
    an.range = Math.max(4, P.radius);
    linked++;
  }
  if (missing.size && typeof console !== 'undefined') console.warn(`[places] no area named ${[...missing].map((m) => `"${m}"`).join(', ')} in this scene's terrains: kept to a circle round where they stand`);
  return { linked, missing: [...missing] };
}
