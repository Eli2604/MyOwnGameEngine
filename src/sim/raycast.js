import { MATERIALS } from './materials.js';

/**
 * One ray through the voxels (PLAN3 EF): the Amanatides–Woo walk every voxel ray in the engine
 * takes, a bullet's, a line of sight's, the laser's, a fragment's, a sound's, a rigid body's cast
 * against the grid, the blast's shadow. One walk, each user its own rule for what stops it.
 *
 *   walkCells(h, from, d, maxT, visit, origin?)   the walk itself: every cell the ray from `from`
 *       along unit d crosses up to maxT m, in order, starting with the one holding `from` (cells
 *       off any grid too: the caller says what they are). visit(x, y, z, t0, t1, axis): the cell,
 *       the ray's way into and out of it (m), the axis it came in across (-1 for the first cell);
 *       return true to stop (walkCells then returns true). `origin`: the grid's corner (0, 0, 0
 *       when left out).
 *   rayVoxels(w, from, dir, max, o)   a ray through a world's voxels: what stops it (o.stop: a
 *       predicate (i, mat, M) or a set of words: 'solid' (default), 'glass', 'water', 'fluid'),
 *       what it reports: { hit: { i, t, p, n, mat } (the face it went in by, its normal) or null,
 *       layers: [{ i, mat, t0, t1, len }] (o.layers: every voxel it crossed, the stop's included),
 *       thickness (m of solid crossed, by each voxel's fill), exit: { t, p, n } (o.through: it
 *       goes on through up to that many m of solid and reports where it came out) }.
 *   faceNormal(axis, d)   the normal of the face a ray along d came in across.
 *
 * Built on it: ai/sight.js traceVoxels (the lines of sight, the laser, friendly fire, the tank's
 * gunner), sim/wounds.js raySolid (bullets, fragments, the scorch, the blast's cover) and
 * layerAlong (what a round goes through), audio/acoustics.js castRay and occlusion,
 * physics/voxelCollider.js rayGrid, sim/blast.js blastShadow.
 */
export function walkCells(h, from, d, maxT, visit, origin = null) {
  const o0 = origin ? origin[0] : 0, o1 = origin ? origin[1] : 0, o2 = origin ? origin[2] : 0;
  const f0 = from[0] - o0, f1 = from[1] - o1, f2 = from[2] - o2;
  let x = Math.floor(f0 / h), y = Math.floor(f1 / h), z = Math.floor(f2 / h);
  const d0 = d[0], d1 = d[1], d2 = d[2];
  const sx = d0 > 1e-12 ? 1 : d0 < -1e-12 ? -1 : 0;
  const sy = d1 > 1e-12 ? 1 : d1 < -1e-12 ? -1 : 0;
  const sz = d2 > 1e-12 ? 1 : d2 < -1e-12 ? -1 : 0;
  let tx = sx > 0 ? ((x + 1) * h - f0) / d0 : sx < 0 ? (x * h - f0) / d0 : Infinity;
  let ty = sy > 0 ? ((y + 1) * h - f1) / d1 : sy < 0 ? (y * h - f1) / d1 : Infinity;
  let tz = sz > 0 ? ((z + 1) * h - f2) / d2 : sz < 0 ? (z * h - f2) / d2 : Infinity;
  const dx = sx ? h / Math.abs(d0) : Infinity, dy = sy ? h / Math.abs(d1) : Infinity, dz = sz ? h / Math.abs(d2) : Infinity;
  let t = 0, axis = -1;
  for (let guard = 0; guard < 200000; guard++) {
    // the way out of this cell: across the nearest of its three faces
    const a = tx < ty ? (tx < tz ? 0 : 2) : ty < tz ? 1 : 2;
    const tn = a === 0 ? tx : a === 1 ? ty : tz;
    if (visit(x, y, z, t, tn < maxT ? tn : maxT, axis)) return true;
    if (tn >= maxT) return false;
    t = tn;
    axis = a;
    if (a === 0) (x += sx), (tx += dx);
    else if (a === 1) (y += sy), (ty += dy);
    else (z += sz), (tz += dz);
  }
  return false;
}

/** The normal of the face a ray along d came into a cell across (axis), or −d (it started there: -1). */
export function faceNormal(axis, d, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  if (axis < 0) {
    out[0] = -d[0];
    out[1] = -d[1];
    out[2] = -d[2];
  } else out[axis] = d[axis] > 0 ? -1 : 1;
  return out;
}

const STOPS = { solid: true };
function stopRule(o) {
  if (typeof o.stop === 'function') return o.stop;
  const s = o.stop ? Object.fromEntries((Array.isArray(o.stop) ? o.stop : [o.stop]).map((k) => [k, true])) : STOPS;
  // solid: what is not a fluid (water, a liquid: fluidity 0.95 and up); glass among them unless left out
  return (i, m, M) => {
    if (M.fluidity >= 0.95) return s.fluid || (s.water && M.name === 'water');
    if (M.shatterTemp !== Infinity && M.shatterTemp != null) return o.glass ?? !!(s.glass || s.solid);
    return !!s.solid;
  };
}

/**
 * A ray through w's voxels from `from` along dir (normalised here) up to max m: see the module's
 * note. o: { stop, glass (false: glass does not stop it), layers (true: report every voxel crossed), through (m of solid it goes on
 * through before it stops), skipFirst (the voxel it starts in is not met) }.
 */
export function rayVoxels(w, from, dir, max, o = {}) {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / l, dir[1] / l, dir[2] / l];
  const out = { hit: null, layers: o.layers ? [] : null, thickness: 0, exit: null };
  if (!w?.mat || !w.size) return out;
  const stop = stopRule(o);
  const { nx, ny, nz, mat, dens } = w;
  const through = o.through ?? 0;
  let inside = false;
  walkCells(w.h, from, d, max, (x, y, z, t0, t1, axis) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) {
      // off the grid: nothing more to meet once it is leaving it
      return (sxOut(x, d[0], nx) || sxOut(y, d[1], ny) || sxOut(z, d[2], nz));
    }
    if (axis < 0 && o.skipFirst) return false;
    const i = x + nx * (y + ny * z);
    const m = mat[i];
    const M = m ? MATERIALS[m] : null;
    const stops = !!M && stop(i, m, M);
    if (!stops) {
      if (inside && out.hit) {
        out.exit = { t: t0, p: [from[0] + d[0] * t0, from[1] + d[1] * t0, from[2] + d[2] * t0], n: faceNormal(axis, d).map((v) => -v) };
        return true;
      }
      return false;
    }
    const len = (t1 - t0) * (dens ? Math.min(1, dens[i] || 1) : 1);
    if (out.layers) out.layers.push({ i, mat: m, t0, t1, len });
    if (!out.hit) {
      const n = faceNormal(axis < 0 ? dominant(d) : axis, d);
      const p = [from[0] + d[0] * t0, from[1] + d[1] * t0, from[2] + d[2] * t0];
      out.hit = { i, t: t0, p, n, mat: m };
    }
    out.thickness += len;
    inside = true;
    return out.thickness > through;
  });
  return out;
}

const sxOut = (c, dc, n) => (c < 0 && dc <= 0) || (c >= n && dc >= 0);
const dominant = (d) => (Math.abs(d[0]) >= Math.abs(d[1]) && Math.abs(d[0]) >= Math.abs(d[2]) ? 0 : Math.abs(d[1]) >= Math.abs(d[2]) ? 1 : 2);
