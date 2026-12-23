/**
 * Structures on water paths (FEAT-235 W2): a sluice gate, a weir, a water wheel, a lock or a culvert put on a path of a
 * terrain (models/waterPaths.js) keeps a link to it, `onPath: { path: <its id>, s: <m along it>, lat?: <m to its left>,
 * terrain?: <the terrain's index among the scene's objects> }`, and is placed by it whenever the scene is built
 * (models/voxelizer.js buildScene → followPaths): on the path's line at s, on its bed, turned so its x runs with the
 * flow (across it: its gate, its sill, its wheel's axle), its width and height the path's there (a gate's width the
 * channel's, a wheel no wider than it and, undershot, its axle at the water level). A path edited (a waypoint dragged,
 * its width changed) moves and fits what is on it; a structure dragged near a path in Edit world snaps to it.
 *
 *   PATH_STRUCTURES                     the kinds that go on a path: { type: { label, fit(q, params, near) → params } }
 *                                       (near(ds): the path ds m on from it)
 *   followPaths(objects, h)             every linked structure placed by its path (→ how many); in place
 *   linkToPath(objects, o, h, reach)    o linked to the nearest path within reach of it (its link, or null: unlinked)
 *   pathPlace(T, link, h)               where a link puts a structure: { x, y, z, rotation, q (the path there) } | null
 *   pathsOf(T)                          a terrain object's water paths (its layer's rivers)
 *
 * Pure: no DOM, no three.js.
 */
import { decodeLayer } from './terrainLayer.js';
import { pathProfile, profileAt } from './waterPaths.js';
import { rotationMatrix } from './composite.js';

const r3 = (v) => Math.round(v * 1000) / 1000;

/** The kinds that go on a path, and how each takes the path's size where it stands (q: the path there). */
export const PATH_STRUCTURES = {
  sluice: { label: 'Sluice gate', fit: (q) => ({ gateWidth: r3(q.width), wallHeight: r3(q.depth + Math.max(0.2, q.bankHeight)), length: 0 }) },
  weir: { label: 'Weir', fit: (q, p) => ({ width: r3(q.width), height: r3(Math.min(p.height ?? 0.6, q.depth + q.bankHeight)) }) },
  waterWheel: { label: 'Water wheel', fit: (q, p) => ({ width: r3(Math.max(0.3, Math.min(p.width ?? 0.8, q.width - 0.3))), axleHeight: p.kind === 'overshot' ? 0 : r3(q.depth), raceLength: 0 }) },
  // (its walls and gates as high as the upper reach's banks: the path may step down within its chamber)
  canalLock: { label: 'Lock (two gates)', fit: (q, p, near) => { const up = near?.(-(p.length ?? 12) / 2) ?? q; return { width: r3(q.width), wallHeight: r3(Math.max(q.depth + Math.max(0.3, q.bankHeight), up.level - q.bed + Math.max(0.3, up.bankHeight))) }; } },
  culvert: { label: 'Culvert', fit: (q, p) => ({ width: r3(q.width), height: r3(Math.max(p.height ?? 1, q.depth + 0.3)) }) },
};

/** A terrain object's water paths (its layer's rivers, normalized), or []. */
export function pathsOf(T) {
  if (T?.type !== 'terrain') return [];
  return decodeLayer(T.params?.layer)?.rivers ?? [];
}
const waterOf = (T) => decodeLayer(T.params?.layer)?.water ?? -0.2;

/** The path's values at s m along it: as profileAt gives them (its line's point, direction, width, depth, level, bed …). */
export function profileAtS(prof, s) {
  if (prof.length < 2) return null;
  const L = prof[prof.length - 1].s;
  const t0 = Math.max(0, Math.min(L, s));
  let k = 0;
  while (k < prof.length - 2 && prof[k + 1].s < t0) k++;
  const a = prof[k], b = prof[k + 1];
  const t = b.s > a.s ? (t0 - a.s) / (b.s - a.s) : 0;
  const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
  const q = profileAt(prof, x, z);
  return q && { ...q, x, z };
}

/** A terrain's origin in the world as the voxelizer puts it (snapped to a voxel's middle), its turn's matrix. */
function frameOf(T, h) {
  const ox = (Math.floor((T.x ?? 0) / h) + 0.5) * h, oz = (Math.floor((T.z ?? 0) / h) + 0.5) * h;
  return { ox, oz, oy: typeof T.y === 'number' ? T.y : 0, R: rotationMatrix(T.rotation, 0, 0), rot: T.rotation ?? 0 };
}

/** Where a link puts a structure in the scene's frame: { x, y (m over the world's ground layer, as a placement's y), z, rotation (°), q } | null. */
export function pathPlace(T, link, h) {
  const r = pathsOf(T).find((p) => p.id === link?.path);
  if (!r || r.points.length < 2) return null;
  const prof = pathProfile(r, waterOf(T));
  const q = profileAtS(prof, +link.s || 0);
  if (!q) return null;
  const F = frameOf(T, h);
  // (to its left by lat: + the path's left, as profileAt's lat)
  const lat = +link.lat || 0;
  const lx = q.x - q.tz * lat, lz = q.z + q.tx * lat;
  const R = F.R;
  const x = F.ox + R[0] * lx + R[2] * lz, z = F.oz + R[6] * lx + R[8] * lz;
  // (its x along the flow: the model's local x is the world's (cos θ, −sin θ) for a turn θ)
  const tx = R[0] * q.tx + R[2] * q.tz, tz = R[6] * q.tx + R[8] * q.tz;
  const rotation = r3((Math.atan2(-tz, tx) * 180) / Math.PI) || 0;
  // (on its bed: the terrain's base ground plus the bed's height, on a voxel's top)
  const base = T.params?.base ?? 1;
  const y = r3(F.oy + Math.round((base + q.bed) / h) * h);
  // (the path near it, ds m on from it: a lock's fit reads its upper end)
  const near = (ds) => profileAtS(prof, (+link.s || 0) + ds);
  return { x: r3(x), y, z: r3(z), rotation, q, near };
}

/** The terrain a link is on (its index, else the first whose paths have its path), or null. */
function terrainFor(objects, link) {
  const T = Number.isInteger(link?.terrain) ? objects[link.terrain] : null;
  if (T?.type === 'terrain' && pathsOf(T).some((p) => p.id === link.path)) return T;
  return objects.find((o) => o?.type === 'terrain' && pathsOf(o).some((p) => p.id === link?.path)) ?? null;
}

/** One structure placed by its link on terrain T and fitted to the path there (in place). → placed? */
function placeOn(o, T, h) {
  const at = T && pathPlace(T, o.onPath, h);
  if (!at) return false;
  Object.assign(o, { x: at.x, y: at.y, z: at.z, rotation: at.rotation });
  o.params = { ...(o.params ?? {}), ...PATH_STRUCTURES[o.type].fit(at.q, o.params ?? {}, at.near) };
  return true;
}

/** Every structure linked to a path placed by it and fitted to it (in place). → how many were placed. */
export function followPaths(objects = [], h = 0.1) {
  let n = 0;
  if (!objects.some((o) => o?.onPath)) return 0;
  for (const o of objects) if (o?.onPath && PATH_STRUCTURES[o.type] && placeOn(o, terrainFor(objects, o.onPath), h)) n++;
  return n;
}

/**
 * o linked to the path nearest to where it stands (o.x, o.z) within reach (m beyond the path's half width), its s
 * there, then placed by it (followPaths); out of reach of any: its link dropped. → its link, or null.
 */
export function linkToPath(objects, o, h = 0.1, reach = 2) {
  if (!PATH_STRUCTURES[o?.type]) return null;
  let best = null;
  objects.forEach((T, ti) => {
    if (T?.type !== 'terrain') return;
    const F = frameOf(T, h), R = F.R;
    // (the structure's place in the terrain's frame: its turn undone)
    const dx = (o.x ?? 0) - F.ox, dz = (o.z ?? 0) - F.oz;
    const lx = R[0] * dx + R[6] * dz, lz = R[2] * dx + R[8] * dz;
    for (const r of pathsOf(T)) {
      if (r.points.length < 2) continue;
      const q = profileAt(pathProfile(r, waterOf(T)), lx, lz);
      if (!q || q.d > q.width / 2 + reach) continue;
      if (!best || q.d < best.d) best = { d: q.d, link: { path: r.id, s: r3(q.s), terrain: ti } };
    }
  });
  if (!best) {
    delete o.onPath;
    return null;
  }
  o.onPath = best.link;
  placeOn(o, objects[best.link.terrain], h);
  return o.onPath;
}

/** Does any object of the scene stand on a path (so a path's change must build the scene again)? */
export const hasPathLinks = (objects = []) => objects.some((o) => o?.onPath);
