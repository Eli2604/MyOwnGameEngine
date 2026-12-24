/**
 * The walk-in start on any floor (FEAT-263, WP-BRUSH): where "Walk through" puts you, set by a click
 * on whatever surface is under the pointer (a voxel or a mesh drawn over its voxels, or a thing drawn
 * only: a deck), not only the terrain's ground. The user, 2026-12-24: "scene catacombs shows that we're
 * not able to set the walk-in point for every scene?!"
 *
 *  - On a floor (a surface facing up): there, unless the place is enclosed (underground, indoors) and
 *    what was clicked is the roof over it seen from above (the catacombs' rock over its galleries):
 *    then the floor under it, or the nearest covered floor within reach.
 *  - On a wall: the floor at its foot, a step out from it.
 *  - On a ceiling (seen from under it): the floor under it.
 *  - The start is kept in the place it was set in (a world of places: its zone; else the scene), and so
 *    saved in the scene file; createSimulation takes it (sim/createSimulation.js prepareScene: the
 *    zone's walk-in start, also when the page builds the zone it runs).
 *
 * No DOM, no three.js: test/walkStart.test.js.
 */
import RULES from '../files/rules/surfaceBrushes.json' with { type: 'json' };
import { MAT } from '../sim/materials.js';

export const WALK = RULES.walkIn;

/** Is the voxel at (x, y, z) m solid (not air, not water)? Out of the world: not. */
export function solidAt(w, x, y, z) {
  const i = w.voxelAt(x, y, z);
  if (i < 0) return false;
  const m = w.mat[i];
  return m !== 0 && m !== MAT.water;
}

/** Free room over a floor at y (m): no solid from y up to y + need (the world's top is open). */
export function roomOver(w, x, y, z, need = WALK.headroom) {
  const h = w.h;
  for (let q = y + h * 0.5; q < y + need; q += h) {
    if (q >= w.size[1]) return true;
    if (solidAt(w, x, q, z)) return false;
  }
  return true;
}

/** Is there something solid over y in the column (x, z): a roof, a ceiling, rock? */
export function coveredAt(w, x, y, z) {
  const h = w.h;
  for (let q = y + h * 0.5; q < w.size[1]; q += h) if (solidAt(w, x, q, z)) return true;
  return false;
}

/**
 * The first floor at or below fromY (m) in the column (x, z) with room to stand over it: its top (m),
 * or null. The world's ground layer counts; a column with nothing solid under fromY has none.
 */
export function floorBelow(w, x, z, fromY, need = WALK.headroom) {
  const h = w.h;
  if (x < 0 || z < 0 || x >= w.size[0] || z >= w.size[2]) return null;
  let y = Math.min(w.size[1] - h * 0.5, fromY - h * 0.5);
  for (; y >= 0; y -= h) {
    if (!solidAt(w, x, y, z)) continue;
    const top = (Math.floor(y / h) + 1) * h;
    if (roomOver(w, x, top, z, need)) return top;
  }
  return null;
}

/**
 * The covered floors (a roof or rock over them) of every column under a top (m), within `reach` m of
 * (x, z): the nearest one → [x, y, z] or null. A column's floors from the top down: the first one
 * with room over it that is covered.
 */
export function nearestCoveredFloor(w, x, z, top, reach = WALK.reach) {
  const h = w.h;
  let best = null, bd = Infinity;
  const n = Math.ceil(reach / h);
  for (let dz = -n; dz <= n; dz++)
    for (let dx = -n; dx <= n; dx++) {
      const d = Math.hypot(dx, dz) * h;
      if (d > reach || d >= bd) continue;
      const cx = x + dx * h, cz = z + dz * h;
      let from = top;
      for (let guard = 0; guard < 64; guard++) {
        const f = floorBelow(w, cx, cz, from);
        if (f == null) break;
        if (coveredAt(w, cx, f, cz)) {
          bd = d;
          best = [cx, f, cz];
          break;
        }
        from = f - h;
      }
    }
  return best;
}

/**
 * Where a click puts the walk-in start: hit { point, normal, voxel (-1: a thing drawn only) } in the
 * world's frame, cam [x, y, z] (you face the way the camera looks), enclosed: the place is underground
 * or indoors. → { p: [x, y, z] (y: the floor's top), yaw, on: 'floor' | 'under the roof' | 'at the wall'
 * | 'under the ceiling' | 'on it' } or { refused: why }.
 */
export function walkStartFromHit(w, hit, cam, { enclosed = false } = {}) {
  if (!hit?.point) return { refused: 'Nothing under the pointer: click a floor, the ground, a deck or a wall.' };
  const [px, py, pz] = hit.point;
  const n = hit.normal ?? [0, 1, 0];
  const yaw = Math.atan2(pz - cam[2], px - cam[0]);
  const out = (p, on) => ({ p: p.map((v) => Math.round(v * 100) / 100), yaw: Math.round(yaw * 1000) / 1000, on });
  const inside = px >= 0 && pz >= 0 && px < w.size[0] && pz < w.size[2];
  if (!inside || hit.voxel < 0) {
    // (a thing drawn only, a deck afloat: you stand where you clicked if it faces up)
    if (n[1] > 0.5) return out([px, py, pz], 'on it');
    if (!inside) return { refused: 'That is outside this place: click inside it.' };
  }
  if (n[1] > 0.5) {
    // a floor, a roof, the ground: under it a covered floor, in a place underground or indoors, when you
    // clicked the roof over it from above
    if (enclosed && !coveredAt(w, px, py, pz)) {
      const f = nearestCoveredFloor(w, px, pz, py - w.h);
      if (f) return out(f, 'under the roof');
    }
    const top = floorBelow(w, px, pz, py + w.h * 0.6);
    return out([px, top ?? py, pz], 'floor');
  }
  if (n[1] < -0.5) {
    // a ceiling seen from under it: the floor under it
    const f = floorBelow(w, px, pz, py - w.h * 0.6);
    if (f != null) return out([px, f, pz], 'under the ceiling');
    return { refused: 'No floor under that ceiling.' };
  }
  // a wall: the floor at its foot, a step out from it
  const l = Math.hypot(n[0], n[2]) || 1;
  const sx = px + (n[0] / l) * WALK.wallStep, sz = pz + (n[2] / l) * WALK.wallStep;
  const f = floorBelow(w, sx, sz, py + w.h * 0.5);
  if (f != null) return out([sx, f, sz], 'at the wall');
  return { refused: 'No floor at the foot of that wall.' };
}

/** The place a scene's walk-in start belongs to: the zone it is in (a world of places), else the scene. */
export function walkHost(scene) {
  return scene?.zones ? scene.zones[scene.zone ?? scene.startZone] ?? scene : scene;
}
/** The scene's walk-in start where it is now (its zone's), or null. */
export function walkStartOf(scene) {
  return walkHost(scene)?.walkStart ?? null;
}
/** Keep a walk-in start in the scene (its zone's, in a world of places): saved with it. */
export function setWalkStart(scene, start) {
  const host = walkHost(scene);
  if (!host) return null;
  host.walkStart = { p: start.p.slice(), yaw: start.yaw ?? 0 };
  return host.walkStart;
}

/** The text said when it is set. */
export function walkStartMessage(r) {
  if (r.refused) return `📍 ${r.refused}`;
  const [x, y, z] = r.p;
  const where = { floor: 'on the floor', 'under the roof': 'on the floor under the roof you clicked', 'at the wall': 'at the foot of the wall', 'under the ceiling': 'on the floor under the ceiling', 'on it': 'on what you clicked' }[r.on] ?? '';
  return `📍 Walk-in start set ${where} at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) m: saved with the scene.`;
}
