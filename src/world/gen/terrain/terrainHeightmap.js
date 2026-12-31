import { encodeRle, decodeRle } from './terrainLayer.js';

/**
 * The height map of a terrain (world/gen/terrain/terrain.js `params.heightmap`): a ground taken over from a
 * scene built in code (editor/terrainMode.js "Take over this ground", world/gen/terrain/groundTakeover.js
 * samples it from the voxels), kept as a grid of nodes `cell` metres apart in the terrain's frame
 * (node (i, k) at x0 + i·cell, z0 + k·cell: on the voxel columns' centres it was sampled at, so it
 * builds back voxel for voxel at that voxel size). Per node:
 *
 *   top    the ground's top (whole cells: the surface at top·cell m above the world's ground
 *          layer, the terrain's frame); saved as the step from the node to its left (a row's
 *          first: itself), so flat and gently sloping ground packs into a few runs
 *   depth  how deep its column goes under the top (cells; the generator's own shell)
 *   s      its surface: 1 + an index in `palette` (0: no ground here: a building's footprint, the sea)
 *   fl     water standing on it (cells above the top; 0: none)
 *
 * The palette: what a column is made of, as the generator laid it: { surface (the nearest of
 * world/gen/terrain/terrain.js SURFACES: what the editor calls it), top (its top material), layers: from the
 * top down, { m (material), n (cells thick; the last one 0: the rest of the column), color, v (its
 * colour variation) }, moisture (grass) }. A column of more than four layers keeps the top three,
 * the rest as the fourth. The four channels run-length coded as text (world/gen/terrain/terrainLayer.js
 * encodeRle), saved with the scene like any parameter.
 *
 * The height map is the ground under the areas and the brush layer: the terrain's field starts from
 * it (no ground where it has none), its areas and brush strokes then raise, dig, paint and plant
 * as on any terrain.
 */

/** A working height map as it is saved. */
export function encodeHeightmap(M) {
  const N = M.nx * M.nz;
  const d = new Int32Array(N);
  for (let c = 0; c < N; c++) d[c] = c % M.nx ? M.top[c] - M.top[c - 1] : M.top[c];
  return {
    cell: M.cell, nx: M.nx, nz: M.nz, x0: M.x0, z0: M.z0,
    top: encodeRle(d), depth: encodeRle(M.depth), s: encodeRle(M.s), fl: encodeRle(M.fl),
    palette: M.palette.map((e) => ({ ...e })),
    ...(M.from ? { from: { ...M.from } } : {}),
  };
}

let cache = null; // (the last decoded: a terrain is built, then sampled, many times over)
/** The working form of a saved height map (typed arrays), or null. */
export function decodeHeightmap(H) {
  if (!H || !(H.cell > 0) || !(H.nx > 0) || !(H.nz > 0)) return null;
  if (cache && (cache.H === H || (cache.top === H.top && cache.depth === H.depth && cache.s === H.s && cache.fl === H.fl && cache.meta === meta(H)))) return cache.M;
  const N = H.nx * H.nz;
  const d = decodeRle(H.top, N, Int32Array);
  const top = new Int16Array(N);
  for (let c = 0; c < N; c++) top[c] = c % H.nx ? top[c - 1] + d[c] : d[c];
  const M = { cell: H.cell, nx: H.nx, nz: H.nz, x0: H.x0, z0: H.z0, top, depth: decodeRle(H.depth, N, Int16Array), s: decodeRle(H.s, N, Uint16Array), fl: decodeRle(H.fl, N, Int16Array), palette: (H.palette ?? []).map((e) => ({ ...e })), from: H.from };
  cache = { H, top: H.top, depth: H.depth, s: H.s, fl: H.fl, meta: meta(H), M };
  return M;
}
const meta = (H) => `${H.cell}|${H.nx}|${H.nz}|${H.x0}|${H.z0}|${JSON.stringify(H.palette ?? [])}`;

/** How big a saved height map is: its text (bytes) and its working arrays (bytes). */
export function heightmapSize(H) {
  const text = JSON.stringify(H).length;
  const N = H.nx * H.nz;
  return { text, working: N * (2 + 2 + 2 + 2), nodes: N };
}

/**
 * The height map into a terrain's height field (world/gen/terrain/terrain.js terrainField, before its areas):
 * per cell of the field (centres at (i − hx)·h), the nearest node's surface, depth and water; its
 * height the node's (on the nodes: exact), between nodes bilinear over the ones with ground.
 * F: { nx, nz, hx, hz, h, ground, surf, fluid, spec, depth }; S: { SURFACE_KEYS }.
 */
export function applyHeightmap(F, M, S) {
  const { nx, nz, hx, hz, h, ground, surf, fluid, spec, depth, ground0 } = F;
  const idx = M.palette.map((e) => Math.max(0, S.SURFACE_KEYS.indexOf(e.surface)));
  const cs = M.cell;
  const has = (i, k) => i >= 0 && k >= 0 && i < M.nx && k < M.nz && M.s[i + M.nx * k] > 0;
  for (let k = 0; k < nz; k++) {
    const fz = ((k - hz) * h - M.z0) / cs;
    const kn = Math.round(fz);
    for (let i = 0; i < nx; i++) {
      const fx = ((i - hx) * h - M.x0) / cs;
      const in_ = Math.round(fx);
      if (!has(in_, kn)) continue;
      const n = in_ + M.nx * kn;
      const c = i + nx * k;
      let y = M.top[n] * cs;
      if (Math.abs(fx - in_) > 1e-6 || Math.abs(fz - kn) > 1e-6) {
        // (between nodes: bilinear over the four round it that have ground)
        const i0 = Math.floor(fx), k0 = Math.floor(fz);
        const tx = fx - i0, tz = fz - k0;
        let sum = 0, wsum = 0;
        for (const [a, b, w] of [[i0, k0, (1 - tx) * (1 - tz)], [i0 + 1, k0, tx * (1 - tz)], [i0, k0 + 1, (1 - tx) * tz], [i0 + 1, k0 + 1, tx * tz]]) {
          if (w <= 0 || !has(a, b)) continue;
          sum += M.top[a + M.nx * b] * cs * w;
          wsum += w;
        }
        if (wsum > 0) y = sum / wsum;
      }
      const e = M.s[n] - 1;
      ground[c] = y;
      surf[c] = idx[e];
      spec[c] = e + 1;
      depth[c] = M.depth[n] * cs;
      if (ground0) ground0[c] = y;
      fluid[c] = M.fl[n] > 0 ? (M.top[n] + M.fl[n]) * cs : -Infinity;
    }
  }
}
