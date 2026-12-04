import { walkCells } from '../sim/raycast.js';

/**
 * Walking a line of sight voxel by voxel (sim/raycast.js walkCells, the one walk): every voxel the
 * segment from a to b passes through, in order, with the length of the segment in it. Sampling the
 * line at steps instead misses a thin wall or roof met at a slant (a single course of tiles, the
 * corner of two stones): a dragon on the hill saw in through the church roof that way.
 *
 * `visit(i, len, t)` gets the voxel index (or -1 outside the world), the length of the line
 * in it and how far along it is (0..1); return true to stop. Returns whether it was stopped.
 * The voxels holding a and b themselves are skipped (the eye and what it looks at).
 */
export function traceVoxels(w, a, b, visit) {
  const h = w.h;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (L < 1e-6) return false;
  const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L];
  const ex = Math.floor(b[0] / h), ey = Math.floor(b[1] / h), ez = Math.floor(b[2] / h);
  const { nx, ny, nz } = w;
  let stopped = false;
  walkCells(h, a, d, L, (x, y, z, t0, t1, axis) => {
    if (axis < 0) return false; // (the eye's own voxel)
    if (t0 >= L || (x === ex && y === ey && z === ez)) return true; // (what it looks at)
    const i = x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ? -1 : x + nx * (y + ny * z);
    if (visit(i, t1 - t0, t0 / L)) return (stopped = true);
    return false;
  });
  return stopped;
}
