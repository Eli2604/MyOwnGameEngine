import { FAILURE } from '../sim/failure.js';

/**
 * A thin voxel drawn at its thickness (FEAT-363 stage 3; docs/engine/physics/destruction.md). A sheet of the one failure
 * rule (sim/failure.js isSheet: a voxel filled less than its cell, h · dens ≤ 6 cm: plasterboard, a plaster skin, a
 * board, a pane, a tile, a sheet of metal) was drawn a whole cube; it is drawn as a slab of its thickness across its
 * plane, and round a hole punched in it (w.torn, sim/crush.js ramStructure) its edge torn: each cell on the hole's side
 * drawn short of it by a ragged share. Pure (no three.js): render/voxels.js reads it for its instances' matrices, the
 * same for WebGL and WebGPU, no more instances than before.
 *
 *   sheetAt(w, i)        is voxel i a sheet (drawn thin when its plane is found)
 *   thinCell(w, i, out?) → null (a whole cube) or { s: [sx, sy, sz] (share of h each way), o: [ox, oy, oz] (its middle's
 *                        offset, share of h), axis (0 x, 1 y, 2 z: across it), torn }
 *
 * Its plane: of the three axes, the one with the fewest cells of the same sheet within two cells either way (a wall's
 * across it); only an upright sheet is drawn thin (a floor's boards, a ceiling, a roof's tiles, a flake lying: a cube as
 * before, its top where it is walked on). A block filled at a share of its mass (a kitchen unit's
 * 0.3) has its own kind round it every way: a cube still. Across it the slab lies against what it is laid on (tiles on
 * boards), away from its twin (a stud wall's two skins in cells side by side: on their outer faces), else in the middle.
 */
const S = FAILURE.sheet;
const REACH = 2;

export function sheetAt(w, i) {
  const d = w.dens?.[i] ?? 1;
  return d < S.maxFill && (w.h ?? 1) * d <= S.maxThickness;
}

const hash = (i, k) => {
  let x = (i * 374761393 + k * 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/** Is j a cell of the same sheet as i (its material, thin)? */
const twin = (w, i, j) => j >= 0 && j < w.mat.length && w.mat[j] === w.mat[i] && sheetAt(w, j);

export function thinCell(w, i, out = { s: [1, 1, 1], o: [0, 0, 0], axis: -1, torn: false }) {
  if (!w.dens || !sheetAt(w, i)) return null;
  const { nx, ny, nz } = w;
  const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
  const step = [1, nx, nx * ny], at = [x, y, z], n = [nx, ny, nz];
  // (how much of its own sheet lies along each axis, two cells either way)
  let best = -1, bestN = Infinity;
  for (const a of [1, 0, 2]) {
    let c = 0;
    for (let k = 1; k <= REACH; k++) {
      if (at[a] + k < n[a] && twin(w, i, i + k * step[a])) c++;
      if (at[a] - k >= 0 && twin(w, i, i - k * step[a])) c++;
    }
    // (ties to the up axis first: a lone flake lies flat; then x before z)
    if (c < bestN) (bestN = c), (best = a);
  }
  // (a floor, a ceiling, a roof's layer, a flake lying: a cube as before, its top where it is walked on)
  if (bestN > 1 || best === 1) return null;
  const a = best;
  const t = Math.max(0.04, Math.min(1, w.dens[i]));
  out.s[0] = out.s[1] = out.s[2] = 1;
  out.o[0] = out.o[1] = out.o[2] = 0;
  out.axis = a;
  out.s[a] = t;
  // across it: away from its twin, against what it lies on, else in the middle
  const lo = at[a] > 0 ? i - step[a] : -1, hi = at[a] + 1 < n[a] ? i + step[a] : -1;
  const tLo = twin(w, i, lo), tHi = twin(w, i, hi);
  const sLo = lo >= 0 && !!w.mat[lo], sHi = hi >= 0 && !!w.mat[hi];
  let side = 0;
  if (tLo !== tHi) side = tLo ? 1 : -1;
  else if (sLo !== sHi) side = sLo ? -1 : 1;
  out.o[a] = side * (1 - t) / 2;
  // round a hole punched in it: its edge torn (the cells on the hole's side drawn short of it, by a ragged share)
  out.torn = !!w.torn?.[i];
  if (out.torn)
    for (const b of [0, 1, 2]) {
      if (b === a) continue;
      const bl = at[b] > 0 ? i - step[b] : -1, bh = at[b] + 1 < n[b] ? i + step[b] : -1;
      const ol = bl < 0 || !w.mat[bl], oh = bh < 0 || !w.mat[bh];
      if (ol === oh) continue;
      const s = 0.35 + 0.55 * hash(i, b);
      out.s[b] = s;
      out.o[b] = (ol ? 1 : -1) * (1 - s) / 2;
    }
  return out;
}
