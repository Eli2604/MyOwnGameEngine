import RULES from '../files/rules/seaDisplace.json' with { type: 'json' };

/**
 * No sea inside an open hull (FEAT-320). A boat dipping on the waves has the sea's surface higher
 * than its bottom boards inside it; the water drawn there is the sea's surface, not water in the
 * boat. So every water's surface is cut away inside every hull near the eye, by the same path for
 * every boat and ship: the hull's own shape (its half-breadth half(x, y) over its keel, the shape
 * sim/buoyancy.js floats it by), sampled into a small table (the mask), drawn by the water's
 * shaders (render/waterOptics.js DRY_GLSL, set by render/waterFx.js).
 *
 * Water comes into it only where it is let in: holed below the waterline (sim/boats.js holeBoat,
 * shot, burnt planking) or green water over the gunwale, the water aboard (b.water) lies in it at
 * its level (sim/buoyancy.js waterAboard) and the sea shows inside up to there; swamped, sunk, or
 * more than RULES.hullMask.swamp of its open inside full, the sea is in it: no mask.
 *
 *   hullMask(hull)               { x0, x1, D, nx, ny, half: Float32Array(nx·ny) } (station-major:
 *                                half[i·ny + j] at x_i, y_j = D·(j/(ny−1))², padded; over the gunwale
 *                                there its breadth at the gunwale, up to D, its highest sheer)
 *   maskHalf(M, x, y)            its half-breadth there (m), as the shader reads it (0: outside)
 *   inDry(M, x, y, z, wetY)      the point (hull frame) is in its dry inside: the sea not drawn there
 *   wetLevel(b, pose)            the hull-frame height under which the sea shows inside it
 *                                (−Infinity: dry; Infinity: no mask)
 */
export const MASK = RULES.hullMask;

/** The mask of a hull (its frame: x along it, y up from its keel's lowest, z across). */
export function hullMask(hull, o = {}) {
  const nx = o.nx ?? MASK.nx, ny = o.ny ?? MASK.ny, pad = o.pad ?? MASK.pad;
  const x0 = hull.x0, x1 = hull.x1;
  let D = hull.D;
  for (let i = 0; i < nx; i++) D = Math.max(D, hull.sheer ? hull.sheer(x0 + ((x1 - x0) * i) / (nx - 1)) : D);
  const half = new Float32Array(nx * ny);
  for (let i = 0; i < nx; i++) {
    // (the ends' stations a hair inside them: the stem's and the transom's own breadth)
    const x = x0 + (x1 - x0) * Math.min(1 - 1e-4, Math.max(1e-4, i / (nx - 1)));
    // (over its gunwale there, its breadth at the gunwale: the sea that high in it is over its sides, it is swamped)
    const top = (hull.sheer ? hull.sheer(x) : D) - 1e-3;
    for (let j = 0; j < ny; j++) {
      const y = D * (j / (ny - 1)) ** 2;
      const h = hull.half(x, Math.min(y, top));
      half[i * ny + j] = h > 0 ? h + pad : 0;
    }
  }
  return { x0, x1, D, nx, ny, half };
}

/** Its half-breadth at (x, y) in the hull frame, bilinear (y by √(y/D), as the rows are laid). */
export function maskHalf(M, x, y) {
  if (!(x > M.x0 && x < M.x1) || !(y >= 0 && y < M.D)) return 0;
  const u = ((x - M.x0) / (M.x1 - M.x0)) * (M.nx - 1);
  const i = Math.min(M.nx - 2, Math.floor(u)), fu = u - i;
  const v = Math.sqrt(y / M.D) * (M.ny - 1);
  const j = Math.min(M.ny - 2, Math.floor(v)), fv = v - j;
  const H = M.half, n = M.ny;
  const a = H[i * n + j] * (1 - fv) + H[i * n + j + 1] * fv;
  const b = H[(i + 1) * n + j] * (1 - fv) + H[(i + 1) * n + j + 1] * fv;
  return a * (1 - fu) + b * fu;
}

/** Whether the point (hull frame) lies in its dry inside: inside the hull and over the water in it (wetY). */
export function inDry(M, x, y, z, wetY = -Infinity) {
  if (!(y > wetY)) return false;
  return Math.abs(z) < maskHalf(M, x, y);
}

/**
 * The height in its frame (over the keel) under which the sea is let show inside it: none of it
 * dry (−Infinity), the water aboard's level (holed, green water), or all of it (Infinity: swamped,
 * sunk, filled past RULES.hullMask.swamp). b: its floating body (sim/buoyancy.js); pose: framePose(b).
 */
export function wetLevel(b, pose, waterAboard = null) {
  if (!b) return -Infinity;
  if (b.sunk || b.swamped) return Infinity;
  const V = b.water ?? 0;
  if (!(V > 1e-4)) return -Infinity;
  const cap = b.cells?.Vin ?? b.Vcap ?? 0;
  if (cap > 0 && V > MASK.swamp * cap) return Infinity;
  const wa = waterAboard ? waterAboard(b, { Y: b.Y, roll: b.roll, pitch: b.pitch }) : null;
  if (!wa || !pose) return -Infinity;
  // (its level in the hull frame: over the keel amidships, as it lies there)
  return wa.level - pose.p[1];
}
