import RULES from '../files/rules/seaShelter.json' with { type: 'json' };
import { fetchLimited } from './seaState.js';

/**
 * Sheltered water (FEAT-46): how open each point of a world's sea is to the waves. The weather's
 * waves (sim/buoyancy.js waveSpectrum) are the open sea's; inside a harbour, behind a breakwater or
 * a quay, in a basin closed to the wind, they are lower and shorter.
 *
 *  - The sea at the still level (seaLayer): the empty cells of that layer joined to one open to
 *    the sky (under a pier or a quay's deck is joined to the open water; a void under the land is not sea).
 *  - A coarse grid over it (cell m a side; rules in src/files/rules/seaShelter.json): water where
 *    most of a cell's columns are sea (a pier's piles let the water through).
 *  - The fetch: from each water cell rays go upwind over the water at a spread of angles round the
 *    waves' way. A ray that reaches land after F m carries the fetch-limited sea of F (sim/seaState.js
 *    fetchLimited); one that leaves the world over water, or runs on maxFetch m, the open sea's.
 *    Their energies, weighted by the waves' directional spread, give the cell's height factor.
 *  - The diffraction: round a breakwater's head and in through a basin's mouth the waves spread
 *    into the lee, falling off by e per ~0.3 wavelength of water between (a chamfer sweep over the grid).
 *
 * Read by sim/waveSpray.js waveField and stepWaveSpray (the impacts, the overtopping surge, the
 * spray), sim/buoyancy.js waveHeight (what the boats, the frigate, the sub and the wreck ride) and the
 * floats' own waves; the drawn sea (render/ocean.js) is still the open sea's.
 */
export const SHELTER = RULES;

/**
 * The sea in the layer at the still level: { yL, sea (Uint8Array nx × nz: 1 the sea), filled(i) }
 * or null (no layer in the world). What floats is not land (a boat's voxels go where it goes); a
 * ship's own sea (its box) is not sea.
 */
export function seaLayer(w) {
  const { nx, ny, nz, h, mat } = w;
  if (!mat || !(nx > 0) || !(nz > 0) || !(h > 0) || !w.sea) return null; // (no voxels: a bare sea's)
  const level = w.sea.level;
  const yL = Math.floor((level - 1e-3) / h);
  if (!(yL >= 0 && yL < ny)) return null;
  const [bx0, bz0, bx1, bz1] = w.sea.box ?? [0, 0, 0, 0];
  const hull = bx1 - bx0 > 0.01 && bz1 - bz0 > 0.01;
  const L = nx * nz;
  const at = (x, y, z) => x + nx * (y + ny * z);
  const fl = [];
  for (const f of w.floats ?? []) if (f.mb?.cells?.size) fl.push(f.mb.cells);
  const filled = fl.length ? (i) => mat[i] !== 0 && !fl.some((s) => s.has(i)) : (i) => mat[i] !== 0;
  const inHull = (x, z) => hull && (x + 0.5) * h > bx0 && (x + 0.5) * h < bx1 && (z + 0.5) * h > bz0 && (z + 0.5) * h < bz1;
  // (seeded only where open to the sky, at the world's edge too: a void under the land that reached the
  // edge was taken for the sea, its sides for faces, and waves "broke over" a village street)
  const sea = new Uint8Array(L);
  const stack = [];
  const colTop = w.colTop;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const c = x + nx * z;
      if (filled(at(x, yL, z)) || inHull(x, z)) continue;
      let open;
      if (colTop) open = colTop[c] < yL;
      else {
        open = true;
        for (let y = yL + 1; y < ny; y++)
          if (mat[at(x, y, z)]) {
            open = false;
            break;
          }
      }
      if (open) {
        sea[c] = 1;
        stack.push(c);
      }
    }
  while (stack.length) {
    const c = stack.pop();
    const x = c % nx, z = (c / nx) | 0;
    const nb = [x > 0 ? c - 1 : -1, x < nx - 1 ? c + 1 : -1, z > 0 ? c - nx : -1, z < nz - 1 ? c + nx : -1];
    for (const d of nb) {
      if (d < 0 || sea[d]) continue;
      const dx = d % nx, dz = (d / nx) | 0;
      if (filled(at(dx, yL, dz)) || inHull(dx, dz)) continue;
      sea[d] = 1;
      stack.push(d);
    }
  }
  return { yL, sea, filled, at };
}

/**
 * How far from (x, z) along the unit way (dx, dz) the water runs on the grid (m): to the first land
 * cell; Infinity when it leaves the grid over water (the sea goes on past the world's edge) or runs
 * maxDist m.
 */
export function rayFetch(water, gw, gd, cell, x, z, dx, dz, maxDist) {
  const step = cell * 0.5;
  for (let d = step; d < maxDist; d += step) {
    const i = Math.floor((x + dx * d) / cell), j = Math.floor((z + dz * d) / cell);
    if (i < 0 || j < 0 || i >= gw || j >= gd) return Infinity;
    if (water[i + gw * j] === 0) return d;
  }
  return Infinity;
}

/**
 * The shelter grid of world w for the waves spec (sim/buoyancy.js waveSpectrum: its Hs, Tp, U, dir,
 * Lp): { cell, gw, gd, f (height factor per cell, 0..1), t (period factor), water }. null without a
 * sea, for a ship's own sea or an open-sea place (no land to shelter it).
 */
export function buildShelter(w, spec, R = RULES) {
  if (!w.sea || w.vacuum || w.sea.deep || !(spec?.Hs > 0)) return null;
  const [bx0, bz0, bx1, bz1] = w.sea.box ?? [0, 0, 0, 0];
  if (bx1 - bx0 > 0.01 && bz1 - bz0 > 0.01) return null;
  const S = seaLayer(w);
  if (!S) return null;
  const { nx, nz, h } = w;
  const cell = Math.max(R.cell, h, (Math.max(nx, nz) * h) / R.maxCells);
  const gw = Math.max(1, Math.ceil((nx * h) / cell)), gd = Math.max(1, Math.ceil((nz * h) / cell));
  const water = new Uint8Array(gw * gd);
  // (a cell's columns sampled at most 4 × 4)
  const per = cell / h, stride = Math.max(1, Math.floor(per / 4));
  let any = 0;
  for (let j = 0; j < gd; j++)
    for (let i = 0; i < gw; i++) {
      const x0 = Math.floor(i * per), z0 = Math.floor(j * per);
      const x1 = Math.min(nx, Math.floor((i + 1) * per)), z1 = Math.min(nz, Math.floor((j + 1) * per));
      let n = 0, s = 0;
      for (let z = z0; z < z1; z += stride)
        for (let x = x0; x < x1; x += stride) {
          n++;
          s += S.sea[x + nx * z];
        }
      if (n && s / n > 1 - R.landShare) {
        water[i + gw * j] = 1;
        any++;
      }
    }
  const N = gw * gd;
  const f = new Float32Array(N).fill(1), t = new Float32Array(N).fill(1);
  if (!any) return { cell, gw, gd, f, t, water };
  // the rays: upwind, round the waves' way (spec.dir: the way they run)
  const U = Math.max(2, spec.U ?? 0);
  const rays = R.rays.map((a) => {
    const r = spec.dir + (a * Math.PI) / 180;
    return { dx: -Math.cos(r), dz: -Math.sin(r), wt: Math.cos((a * Math.PI) / 180) ** R.spread };
  });
  const wsum = rays.reduce((s, r) => s + r.wt, 0);
  const memo = new Map(); // (the fetch-limited sea by its fetch, a metre's step)
  const limited = (F) => {
    const k = Math.round(F);
    let v = memo.get(k);
    if (!v) {
      const L = fetchLimited(U, Math.max(1, k) / 1000);
      v = [Math.min(1, L.Hs / spec.Hs), Math.min(1, L.Tp / spec.Tp)];
      memo.set(k, v);
    }
    return v;
  };
  for (let j = 0; j < gd; j++)
    for (let i = 0; i < gw; i++) {
      const c = i + gw * j;
      if (!water[c]) continue;
      const px = (i + 0.5) * cell, pz = (j + 0.5) * cell;
      let E = 0, ET = 0;
      for (const r of rays) {
        const F = rayFetch(water, gw, gd, cell, px, pz, r.dx, r.dz, R.maxFetch);
        const [hr, tr] = F === Infinity ? [1, 1] : limited(F);
        E += r.wt * hr * hr;
        ET += r.wt * hr * hr * tr;
      }
      f[c] = Math.sqrt(E / wsum);
      t[c] = E > 0 ? ET / E : 0;
    }
  // the diffraction: -ln f carried over the water, + step / Ld (forward and back, twice)
  const Ld = Math.max(R.diffractMin, R.diffract * (spec.Lp ?? 20));
  const g = new Float32Array(N);
  for (let c = 0; c < N; c++) g[c] = water[c] ? -Math.log(Math.max(1e-6, f[c])) : Infinity;
  const c1 = cell / Ld, c2 = (cell * Math.SQRT2) / Ld;
  const relax = (c, n, cost) => {
    if (water[n] && g[n] + cost < g[c]) {
      g[c] = g[n] + cost;
      t[c] = t[n];
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < gd; j++)
      for (let i = 0; i < gw; i++) {
        const c = i + gw * j;
        if (!water[c]) continue;
        if (i > 0) relax(c, c - 1, c1);
        if (j > 0) relax(c, c - gw, c1);
        if (i > 0 && j > 0) relax(c, c - gw - 1, c2);
        if (i < gw - 1 && j > 0) relax(c, c - gw + 1, c2);
      }
    for (let j = gd - 1; j >= 0; j--)
      for (let i = gw - 1; i >= 0; i--) {
        const c = i + gw * j;
        if (!water[c]) continue;
        if (i < gw - 1) relax(c, c + 1, c1);
        if (j < gd - 1) relax(c, c + gw, c1);
        if (i < gw - 1 && j < gd - 1) relax(c, c + gw + 1, c2);
        if (i > 0 && j < gd - 1) relax(c, c + gw - 1, c2);
      }
  }
  for (let c = 0; c < N; c++) {
    if (!water[c]) continue;
    f[c] = Math.max(R.floor, Math.exp(-g[c]));
    t[c] = Math.max(Math.sqrt(R.floor), Math.min(1, t[c]));
  }
  // the land's cells take their water neighbours' (a face's waterline lies on its land cell): the
  // most open of them, out two cells; inland, the open sea's (nothing reads it there)
  const done = Uint8Array.from(water);
  for (let ring = 0; ring < 2; ring++) {
    const next = done.slice();
    for (let j = 0; j < gd; j++)
      for (let i = 0; i < gw; i++) {
        const c = i + gw * j;
        if (done[c]) continue;
        let best = -1, bt = 1;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= gw || jj >= gd) continue;
            const n = ii + gw * jj;
            if (done[n] && f[n] > best) {
              best = f[n];
              bt = t[n];
            }
          }
        if (best >= 0) {
          f[c] = best;
          t[c] = bt;
          next[c] = 1;
        }
      }
    done.set(next);
  }
  return { cell, gw, gd, f, t, water };
}

/**
 * The shelter grid for the waves now (cached in w.seaShelter): worked out again when the voxels
 * changed (at most every rebuild s), the sea's level moved a voxel layer (the tide), or the wind
 * turned or changed past the rules' steps.
 */
export function seaShelter(w, spec) {
  if (!w.sea || !w.mat || !(w.h > 0) || !(spec?.Hs > 0)) return null;
  const C = w.seaShelter;
  const now = w.time ?? 0;
  const yL = Math.floor((w.sea.level - 1e-3) / w.h);
  if (C) {
    const turned = Math.abs(Math.atan2(Math.sin(spec.dir - C.dir), Math.cos(spec.dir - C.dir))) > (RULES.turn * Math.PI) / 180;
    const blown = Math.abs((spec.U ?? 0) - C.U) > RULES.windStep;
    const moved = C.version !== w.geomVersion || C.yL !== yL;
    if (!turned && !blown && (!moved || now - C.at < RULES.rebuild)) return C.grid;
  }
  const grid = buildShelter(w, spec);
  w.seaShelter = { grid, dir: spec.dir, U: spec.U ?? 0, version: w.geomVersion, yL, at: now };
  return grid;
}

/** The height factor of the waves at world (x, z) on grid G (bilinear over its cells); 1 without one. */
export function shelterAt(G, x, z) {
  if (!G) return 1;
  const u = x / G.cell - 0.5, v = z / G.cell - 0.5;
  const i0 = Math.max(0, Math.min(G.gw - 1, Math.floor(u))), j0 = Math.max(0, Math.min(G.gd - 1, Math.floor(v)));
  const i1 = Math.min(G.gw - 1, i0 + 1), j1 = Math.min(G.gd - 1, j0 + 1);
  const a = Math.max(0, Math.min(1, u - i0)), b = Math.max(0, Math.min(1, v - j0));
  const F = G.f, W = G.gw;
  return (F[i0 + W * j0] * (1 - a) + F[i1 + W * j0] * a) * (1 - b) + (F[i0 + W * j1] * (1 - a) + F[i1 + W * j1] * a) * b;
}

/** The period's factor at world (x, z) on grid G (its cell's); 1 without one. */
export function shelterPeriod(G, x, z) {
  if (!G) return 1;
  const i = Math.max(0, Math.min(G.gw - 1, Math.floor(x / G.cell))), j = Math.max(0, Math.min(G.gd - 1, Math.floor(z / G.cell)));
  return G.t[i + G.gw * j];
}
