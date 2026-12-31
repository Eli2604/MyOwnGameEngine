/**
 * Walk bodies: what you walk on and are stopped by that is not voxels (world.walkBodies). A
 * railway car (src/vehicles/train/trainData.js carColliders: its floor, walls, doors, seats), a station's
 * stairs and footbridge (library/models/rail*.json): modelled things with a collision body of boxes, where
 * a voxel grid (a city's metre) could not give a step 0.17 m high or a floor 0.8 m over the rails.
 *
 *   world.walkBodies = [{ boxes: [{ min, max, kind, door? }], origin: [x, y, z], yaw, open?: { [door]: true }, r? }]
 *
 * A body's boxes are in its own frame (turned by yaw about y, as three.js turns: x' = c x + s z,
 * z' = −s x + c z; then moved to origin). A moving body (a train's car) is moved by setting its
 * origin and yaw; a door box is left out while its `open[door]` is true. A body that heels and
 * pitches as well (a ship under way: src/vehicles/ship/frigateWorld.js) gives its whole rotation, `R` (3×3,
 * row-major, its frame to the world's), used in place of yaw (yaw is still kept, for turning what
 * rides on it): its decks slope as hers do, and its floor under (x, z) is where the world's
 * vertical through (x, z) meets a box's top.
 *
 *   bodySolidAt(w, x, y, z)        is (x, y, z) inside any body's box
 *   bodyFloorAt(w, x, z, from)     the highest top of a box under (x, z) at or below `from`, or −Infinity
 *   bodyAt(w, x, y, z)             the body whose floor is under (x, y, z) (standing in a car), or null
 *   groundBodyTop(w, x, z)         the highest top under (x, z) of a body marked `ground` (its boxes stand on the
 *                                  floor: a mat, a pavement thinner than a voxel), or null: the ragdolls' heightfield
 *                                  (physics/voxelCollider.js fromWorld { floors: true }; FEAT-267)
 *
 * The walk-through (player/walk.js) takes the voxels' floor or a body's, whichever is higher, and is
 * stopped by either.
 */

const EPS = 1e-6;

function prep(b) {
  if (b._r == null) {
    let r = 0;
    for (const q of b.boxes) for (const x of [q.min[0], q.max[0]]) for (const z of [q.min[2], q.max[2]]) r = Math.max(r, Math.hypot(x, z));
    let y0 = Infinity, y1 = -Infinity;
    for (const q of b.boxes) (y0 = Math.min(y0, q.min[1])), (y1 = Math.max(y1, q.max[1]));
    Object.defineProperty(b, '_r', { value: r, writable: true, enumerable: false });
    Object.defineProperty(b, '_y', { value: [y0, y1], writable: true, enumerable: false });
  }
  return b;
}

/** (x, y, z) of the world in a body's frame. */
export function toBody(b, x, y, z) {
  const dx = x - b.origin[0], dz = z - b.origin[2];
  const R = b.R;
  if (R) {
    const dy = y - b.origin[1];
    return [R[0] * dx + R[3] * dy + R[6] * dz, R[1] * dx + R[4] * dy + R[7] * dz, R[2] * dx + R[5] * dy + R[8] * dz];
  }
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  return [c * dx - s * dz, y - b.origin[1], s * dx + c * dz];
}
/** A point of a body's frame in the world. */
export function fromBody(b, lx, ly, lz) {
  const R = b.R;
  if (R) return [b.origin[0] + R[0] * lx + R[1] * ly + R[2] * lz, b.origin[1] + R[3] * lx + R[4] * ly + R[5] * lz, b.origin[2] + R[6] * lx + R[7] * ly + R[8] * lz];
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  return [b.origin[0] + c * lx + s * lz, b.origin[1] + ly, b.origin[2] - s * lx + c * lz];
}

const near = (b, x, z) => {
  prep(b);
  // (a heeled body leans out over its footprint: up to a third of its height)
  const m = b._r + 0.5 + (b.R ? 0.35 * Math.max(-b._y[0], b._y[1]) : 0);
  return Math.abs(x - b.origin[0]) <= m && Math.abs(z - b.origin[2]) <= m;
};

export function bodySolidAt(w, x, y, z) {
  const B = w?.walkBodies;
  if (!B?.length) return false;
  for (const b of B) {
    if (!near(b, x, z)) continue;
    const [lx, ly, lz] = toBody(b, x, y, z);
    if (ly < b._y[0] || ly > b._y[1]) continue;
    for (const q of b.boxes) {
      if (q.door && b.open?.[q.door]) continue;
      if (lx > q.min[0] && lx < q.max[0] && ly >= q.min[1] && ly < q.max[1] && lz > q.min[2] && lz < q.max[2]) return true;
    }
  }
  return false;
}

export function bodyFloorAt(w, x, z, from) {
  const B = w?.walkBodies;
  let best = -Infinity;
  if (!B?.length) return best;
  for (const b of B) {
    if (!near(b, x, z)) continue;
    if (b.R) {
      best = Math.max(best, tiltedFloor(b, x, z, from));
      continue;
    }
    const [lx, , lz] = toBody(b, x, 0, z);
    const top = from - b.origin[1];
    for (const q of b.boxes) {
      if (q.door && b.open?.[q.door]) continue;
      if (q.max[1] > top + EPS) continue;
      if (lx >= q.min[0] && lx <= q.max[0] && lz >= q.min[2] && lz <= q.max[2] && b.origin[1] + q.max[1] > best) best = b.origin[1] + q.max[1];
    }
  }
  return best;
}

/** A heeled body's floor: down the world's vertical from (x, from, z) to the highest box top it meets. */
function tiltedFloor(b, x, z, from) {
  const R = b.R;
  const p = toBody(b, x, from, z);
  // (the world's up in the body's frame: R's middle row)
  const ux = R[3], uy = R[4], uz = R[5];
  if (uy < 0.2) return -Infinity;
  let best = -Infinity;
  for (const q of b.boxes) {
    if (q.door && b.open?.[q.door]) continue;
    // t: how far up (the world's metres) from `from` the vertical meets this box's top
    const t = (q.max[1] - p[1]) / uy;
    if (t > EPS || from + t <= best) continue;
    const lx = p[0] + ux * t, lz = p[2] + uz * t;
    if (lx >= q.min[0] && lx <= q.max[0] && lz >= q.min[2] && lz <= q.max[2]) best = from + t;
  }
  return best;
}

export function bodyAt(w, x, y, z) {
  for (const b of w?.walkBodies ?? []) {
    if (!near(b, x, z)) continue;
    const f = bodyFloorAt({ walkBodies: [b] }, x, z, y + 0.05);
    if (f > y - 0.3) return b;
  }
  return null;
}

/** The highest top under (x, z) of the boxes of the bodies marked `ground` (standing on the floor), or null. */
export function groundBodyTop(w, x, z) {
  let best = null;
  for (const b of w?.walkBodies ?? []) {
    if (!b.ground || !near(b, x, z)) continue;
    const [lx, , lz] = toBody(b, x, 0, z);
    for (const q of b.boxes) {
      const top = b.origin[1] + q.max[1];
      if (lx >= q.min[0] && lx <= q.max[0] && lz >= q.min[2] && lz <= q.max[2] && (best == null || top > best)) best = top;
    }
  }
  return best;
}
