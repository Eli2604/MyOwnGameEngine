/**
 * The voxel irradiance probes' tracer (FEAT-343, the AAA roadmap's A4; docs/engine/rendering/probe-gi.md). Pure: no
 * three.js, no DOM; run in a worker (render/probeGI.worker.js) and, where there is none (node, the tests), in the page
 * (render/probeGI.js). What it does:
 *
 *  - the probes' grid over the world's box (planProbes): spacing by the tier, coarser until there are at most so many;
 *  - the grid the rays march (TraceGridBuilder): the voxels gathered into cells of at least one voxel, each cell an
 *    opacity (a wall one voxel thick across a cell closes it; leaves, water, glass let light partly through) and a
 *    colour, built a slice of the world's solids at a time;
 *  - a probe traced (traceProbe): rays over a Fibonacci sphere marched cell by cell (Amanatides-Woo); what a ray meets
 *    gives back the light that falls on it (the sun, with its own shadow ray, and the sky) times its colour over π;
 *    what it escapes to is the sky (above the horizon) or the ground's colour (below), as the hemisphere light has
 *    them; the radiance and the ray's visibility projected onto L1 spherical harmonics (4 numbers a channel);
 *  - the open sky's harmonics (openSH) with the same rays: the shader's reference (the old ambient's light);
 *  - which probes to trace again (ProbeTracer): all when the sun or the sky's balance moves, those near a changed
 *    cell when the voxels change; the nearest to the camera first, so many a tick.
 *
 * Units: the light in three's (a hemisphere's colour × intensity is an irradiance: a sky of radiance L gives πL),
 * divided by the sky's luminance by the caller (render/probeGI.js probeEnv), so the probes do not go stale when the
 * sky only brightens.
 */

export const SH_Y0 = 0.282095;
export const SH_Y1 = 0.488603;
/** The irradiance's cosine-lobe weights for L1: π·Y0 and (2π/3)·Y1. */
export const SH_E0 = 0.886227;
export const SH_E1 = 1.023328;
/** A probe's 16 numbers: R, G, B and the visibility, 4 harmonics each. */
export const PROBE_FLOATS = 16;
/** The visibility's first harmonic of a probe inside a solid is stored this much higher (render/probeGI.js: the lookup skips it). */
export const INVALID_BIAS = 8;

/** n unit vectors spread evenly over the sphere (the golden angle's spiral), x y z interleaved. */
export function fibonacciSphere(n) {
  const result = new Float32Array(3 * n);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(1 - y * y);
    const phi = i * goldenAngle;
    result[i * 3] = Math.cos(phi) * r;
    result[i * 3 + 1] = y;
    result[i * 3 + 2] = Math.sin(phi) * r;
  }
  return result;
}

/** The irradiance on the unit normal (nx, ny, nz) of the L1 harmonics c[o..o+3] (projected from radiance). */
export function shIrradiance(c, o, nx, ny, nz) {
  return SH_E0 * c[o] + SH_E1 * (c[o + 1] * ny + c[o + 2] * nz + c[o + 3] * nx);
}

/** Add radiance L from the unit direction (dx, dy, dz) to the harmonics c[o..o+3], weighted by w (4π / rays). */
export function shAdd(c, o, L, dx, dy, dz, w) {
  const k = L * w;
  c[o] += k * SH_Y0;
  c[o + 1] += k * SH_Y1 * dy;
  c[o + 2] += k * SH_Y1 * dz;
  c[o + 3] += k * SH_Y1 * dx;
}

/** The grid of probes over a box of `size` m: res (x at least 5: the texture's header row; y, z at least 2), spacing m a axis. */
export function planProbes(size, spacing, maxProbes) {
  let s = Math.max(1e-3, spacing);
  for (let k = 0; k < 200; k++) {
    const res = size.map((L, a) => Math.max(a === 0 ? 5 : 2, Math.ceil(L / s)));
    if (res[0] * res[1] * res[2] <= maxProbes || k === 199) return { res, spacing: size.map((L, a) => L / res[a]), nominal: s };
    s *= 1.15;
  }
}

/** The trace grid's cell, in voxels a side: at most spacing / div, at least 1, grown until the grid has at most maxCells. */
export function traceCellVoxels(dims, h, spacing, div, maxCells) {
  let f = Math.max(1, Math.floor(spacing / div / h + 1e-6));
  while (Math.ceil(dims[0] / f) * Math.ceil(dims[1] / f) * Math.ceil(dims[2] / f) > maxCells) f++;
  return f;
}

/**
 * The trace grid built from a world's solids, a slice at a time (step(n) → done). The world: { nx, ny, nz, h, mat,
 * tint, solids, solidCount }; seeW: a voxel's weight by its material id (1 opaque); colorOf(id) → [r, g, b] 0..1 for
 * a voxel without its own tint. result(): { cx, cy, cz, cs, occ (0..255), alb (rgb 0..255), top: null (columnTops) }.
 */
export class TraceGridBuilder {
  constructor(world, f, seeW, colorOf, opaque = 0.5) {
    this.w = world;
    this.f = f;
    this.seeW = seeW;
    this.colorOf = colorOf;
    this.opaque = opaque;
    this.cx = Math.ceil(world.nx / f);
    this.cy = Math.ceil(world.ny / f);
    this.cz = Math.ceil(world.nz / f);
    const n = this.cx * this.cy * this.cz;
    this.acc = new Float32Array(n);
    this.occ = new Uint8Array(n);
    this.area = f * f;
    this.cnt = new Uint16Array(n);
    this.alb = new Uint8Array(n * 3);
    this.k = 0;
    this.end = world.solidCount ?? world.solids?.length ?? 0;
  }
  step(maxSolids = Infinity) {
    const { w, f, seeW, acc, cnt, alb, occ, area, cx, cy } = this;
    const { nx, ny, mat, tint, solids } = w;
    const stop = Math.min(this.end, this.k + maxSolids);
    for (let k = this.k; k < stop; k++) {
      const i = solids[k];
      const m = mat[i];
      if (!m) continue;
      const x = i % nx;
      const r = (i - x) / nx;
      const y = r % ny;
      const z = (r - y) / ny;
      const c = ((x / f) | 0) + cx * (((y / f) | 0) + cy * ((z / f) | 0));
      acc[c] += seeW[m] ?? 1;
      occ[c] = Math.min(255, Math.round((255 * acc[c]) / area));
      let tr = tint ? tint[i * 3] : 0, tg = tint ? tint[i * 3 + 1] : 0, tb = tint ? tint[i * 3 + 2] : 0;
      if (tr + tg + tb === 0) {
        const col = this.colorOf(m);
        tr = col[0] * 255;
        tg = col[1] * 255;
        tb = col[2] * 255;
      }
      const n = ++cnt[c];
      const o = c * 3;
      // (the cell's colour: the running mean of its voxels')
      alb[o] += (tr - alb[o]) / n;
      alb[o + 1] += (tg - alb[o + 1]) / n;
      alb[o + 2] += (tb - alb[o + 2]) / n;
    }
    this.k = stop;
    return stop >= this.end;
  }
  /** The grid (its arrays its own: the builder is done with them; the columns' tops made where it is used: columnTops). */
  result() {
    const { f, cx, cy, cz } = this;
    return { cx, cy, cz, cs: f * this.w.h, occ: this.occ, alb: this.alb, top: null };
  }
}

/** Each column's highest cell at least `opaque` closed, + 1 (0: none): what stands over a surface (G.top, in place). */
export function columnTops(G, opaque = 0.5) {
  const { cx, cy, cz, occ } = G;
  const top = new Int16Array(cx * cz);
  const lim = opaque * 255;
  for (let z = 0; z < cz; z++)
    for (let x = 0; x < cx; x++) {
      let t = 0;
      for (let y = cy - 1; y >= 0; y--)
        if (occ[x + cx * (y + cy * z)] >= lim) {
          t = y + 1;
          break;
        }
      top[x + cx * z] = t;
    }
  G.top = top;
  return top;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The light from direction dy where nothing is in the way: the sky above the horizon, the ground's below (radiance: /π). */
function envL(env, dy, ch) {
  const w = smooth(-0.08, 0.08, dy);
  return (env.ground[ch] * (1 - w) + env.sky[ch] * w) / Math.PI;
}

/** The open sky's harmonics with the rays `dirs`: 12 numbers (R, G, B × 4): what the old ambient stands for. */
export function openSH(dirs, env, out = new Float32Array(12)) {
  out.fill(0);
  const n = dirs.length / 3;
  const w = (4 * Math.PI) / n;
  for (let r = 0; r < n; r++) {
    const dx = dirs[r * 3], dy = dirs[r * 3 + 1], dz = dirs[r * 3 + 2];
    for (let ch = 0; ch < 3; ch++) shAdd(out, ch * 4, envL(env, dy, ch), dx, dy, dz, w);
  }
  return out;
}

/** How much light gets from cell-space point (ux, uy, uz) along (dx, dy, dz) through maxT cells (the start cell not counted). */
export function transmit(G, ux, uy, uz, dx, dy, dz, maxT, stop = 0.03) {
  const { cx, cy, cz, occ } = G;
  let ix = Math.floor(ux), iy = Math.floor(uy), iz = Math.floor(uz);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  const ddx = ax > 1e-9 ? 1 / ax : Infinity, ddy = ay > 1e-9 ? 1 / ay : Infinity, ddz = az > 1e-9 ? 1 / az : Infinity;
  let tx = ax > 1e-9 ? (sx > 0 ? ix + 1 - ux : ux - ix) * ddx : Infinity;
  let ty = ay > 1e-9 ? (sy > 0 ? iy + 1 - uy : uy - iy) * ddy : Infinity;
  let tz = az > 1e-9 ? (sz > 0 ? iz + 1 - uz : uz - iz) * ddz : Infinity;
  let T = 1;
  for (;;) {
    let t;
    if (tx <= ty && tx <= tz) {
      t = tx;
      ix += sx;
      tx += ddx;
    } else if (ty <= tz) {
      t = ty;
      iy += sy;
      ty += ddy;
    } else {
      t = tz;
      iz += sz;
      tz += ddz;
    }
    if (t > maxT || ix < 0 || iy < 0 || iz < 0 || ix >= cx || iy >= cy || iz >= cz) return T;
    const o = occ[ix + cx * (iy + cy * iz)];
    if (o) {
      T *= 1 - o / 255;
      if (T < stop) return 0;
    }
  }
}

const HIT = new Float32Array(3);

/** The light a cell (its colour) sends back from its face with normal (nx, ny, nz), the ray come from cell (qx, qy, qz). */
function bounce(G, c, qx, qy, qz, nx, ny, nz, env, opt) {
  const a = G.alb;
  const cosS = nx * env.sunDir[0] + ny * env.sunDir[1] + nz * env.sunDir[2];
  let sunV = 0;
  if (cosS > 0 && env.sunDir[1] > 0 && env.sun[0] + env.sun[1] + env.sun[2] > 0) sunV = cosS * transmit(G, qx + 0.5, qy + 0.5, qz + 0.5, env.sunDir[0], env.sunDir[1], env.sunDir[2], opt.sunCells, opt.stop);
  const open = qx >= 0 && qz >= 0 && qx < G.cx && qz < G.cz && qy < G.top[qx + G.cx * qz] ? opt.openUnder : 1;
  const up = 0.5 + 0.5 * ny;
  for (let ch = 0; ch < 3; ch++) {
    const E = env.sun[ch] * sunV + env.sky[ch] * open * up + env.ground[ch] * (1 - up);
    HIT[ch] = ((a[c * 3 + ch] / 255) * E) / Math.PI;
  }
}

/**
 * One probe at world-local metres (px, py, pz), traced through G with the rays `dirs`; its 16
 * numbers into out[o..]: R, G, B, visibility (L1 each). opt: { reachCells, sunCells, stop, openUnder, invalid }.
 * Returns false (out zeros, the visibility's first harmonic + INVALID_BIAS) for a probe inside a solid.
 */
export function traceProbe(G, px, py, pz, dirs, env, opt, out, o = 0) {
  for (let k = 0; k < PROBE_FLOATS; k++) out[o + k] = 0;
  const { cx, cy, cz, occ, cs } = G;
  const ux = px / cs, uy = py / cs, uz = pz / cs;
  const i0 = Math.floor(ux), j0 = Math.floor(uy), k0 = Math.floor(uz);
  if (i0 >= 0 && j0 >= 0 && k0 >= 0 && i0 < cx && j0 < cy && k0 < cz && occ[i0 + cx * (j0 + cy * k0)] >= opt.invalid * 255) {
    out[o + 12] = INVALID_BIAS;
    return false;
  }
  const n = dirs.length / 3;
  const w = (4 * Math.PI) / n;
  const maxT = opt.reachCells;
  for (let r = 0; r < n; r++) {
    const dx = dirs[r * 3], dy = dirs[r * 3 + 1], dz = dirs[r * 3 + 2];
    let ix = i0, iy = j0, iz = k0;
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
    const ddx = ax > 1e-9 ? 1 / ax : Infinity, ddy = ay > 1e-9 ? 1 / ay : Infinity, ddz = az > 1e-9 ? 1 / az : Infinity;
    let tx = ax > 1e-9 ? (sx > 0 ? ix + 1 - ux : ux - ix) * ddx : Infinity;
    let ty = ay > 1e-9 ? (sy > 0 ? iy + 1 - uy : uy - iy) * ddy : Infinity;
    let tz = az > 1e-9 ? (sz > 0 ? iz + 1 - uz : uz - iz) * ddz : Infinity;
    let T = 1, Lr = 0, Lg = 0, Lb = 0;
    for (;;) {
      const qx = ix, qy = iy, qz = iz;
      let t, nx = 0, ny = 0, nz = 0;
      if (tx <= ty && tx <= tz) {
        t = tx;
        ix += sx;
        tx += ddx;
        nx = -sx;
      } else if (ty <= tz) {
        t = ty;
        iy += sy;
        ty += ddy;
        ny = -sy;
      } else {
        t = tz;
        iz += sz;
        tz += ddz;
        nz = -sz;
      }
      if (t > maxT || ix < 0 || iy < 0 || iz < 0 || ix >= cx || iy >= cy || iz >= cz) break;
      const c = ix + cx * (iy + cy * iz);
      const oc = occ[c];
      if (!oc) continue;
      const a = oc / 255;
      bounce(G, c, qx, qy, qz, nx, ny, nz, env, opt);
      const k = T * a;
      Lr += k * HIT[0];
      Lg += k * HIT[1];
      Lb += k * HIT[2];
      T *= 1 - a;
      if (T < opt.stop) {
        T = 0;
        break;
      }
    }
    if (T > 0) {
      Lr += T * envL(env, dy, 0);
      Lg += T * envL(env, dy, 1);
      Lb += T * envL(env, dy, 2);
    }
    shAdd(out, o, Lr, dx, dy, dz, w);
    shAdd(out, o + 4, Lg, dx, dy, dz, w);
    shAdd(out, o + 8, Lb, dx, dy, dz, w);
    shAdd(out, o + 12, T, dx, dy, dz, w);
  }
  return true;
}

/** Per probe-grid cell, 1 where a changed trace cell lies; then grown by `reach` probes along each axis (separable). */
export function dirtyFromChanges(changed, G, probes, reachM) {
  const [rx, ry, rz] = probes.res;
  const sp = probes.spacing;
  let mark = new Uint8Array(rx * ry * rz);
  const { cx, cy, cs } = G;
  for (const c of changed) {
    const x = c % cx;
    const r = (c - x) / cx;
    const y = r % cy;
    const z = (r - y) / cy;
    const px = Math.min(rx - 1, Math.floor(((x + 0.5) * cs) / sp[0]));
    const py = Math.min(ry - 1, Math.floor(((y + 0.5) * cs) / sp[1]));
    const pz = Math.min(rz - 1, Math.floor(((z + 0.5) * cs) / sp[2]));
    mark[px + rx * (py + ry * pz)] = 1;
  }
  const R = [0, 1, 2].map((a) => Math.ceil(reachM / sp[a]));
  const strides = [1, rx, rx * ry];
  const dims = [rx, ry, rz];
  for (let a = 0; a < 3; a++) {
    const out = new Uint8Array(mark.length);
    const s = strides[a], d = dims[a], rr = R[a];
    for (let i = 0; i < mark.length; i++) {
      if (!mark[i]) continue;
      const p = Math.floor(i / s) % d;
      for (let q = Math.max(0, p - rr); q <= Math.min(d - 1, p + rr); q++) out[i + (q - p) * s] = 1;
    }
    mark = out;
  }
  return mark;
}

/** The cells whose opacity or colour differ between two trace grids of the same size (null: another size). */
export function changedCells(A, B, colourStep = 24) {
  if (!A || !B || A.cx !== B.cx || A.cy !== B.cy || A.cz !== B.cz || A.cs !== B.cs) return null;
  const out = [];
  for (let c = 0; c < A.occ.length; c++) {
    if (A.occ[c] !== B.occ[c]) {
      out.push(c);
      continue;
    }
    if (!A.occ[c]) continue;
    const o = c * 3;
    if (Math.abs(A.alb[o] - B.alb[o]) + Math.abs(A.alb[o + 1] - B.alb[o + 1]) + Math.abs(A.alb[o + 2] - B.alb[o + 2]) > colourStep) out.push(c);
  }
  return out;
}

/**
 * The probes' state in the worker: the grid, the trace grid, the light, which probes are dirty; tick(n, cam) traces
 * the n nearest dirty ones to cam (world-local m) and returns { idx, sh, valid, ms }.
 */
export class ProbeTracer {
  constructor() {
    this.G = null;
    this.probes = null;
    this.env = null;
    this.opt = null;
    this.dirs = null;
    this.dirty = null;
    this.order = null;
    this.cursor = 0;
    this.sortedAt = null;
    this.ndirty = 0;
  }
  /** The grid of probes ({ res, spacing }) and the tier ({ rays, reach, sunReach }) and the trace rules: every probe dirty. */
  setup(probes, tier, rules = {}) {
    this.probes = probes;
    this.tier = tier;
    this.rules = rules;
    this.dirs = fibonacciSphere(Math.max(4, tier.rays | 0));
    const n = probes.res[0] * probes.res[1] * probes.res[2];
    this.dirty = new Uint8Array(n);
    this.markAll();
    this.makeOpt();
  }
  makeOpt() {
    if (!this.G || !this.tier) return;
    const r = this.rules;
    this.opt = { reachCells: this.tier.reach / this.G.cs, sunCells: this.tier.sunReach / this.G.cs, stop: r.stop ?? 0.03, openUnder: r.openUnder ?? 0.3, invalid: r.invalid ?? 0.5 };
  }
  markAll() {
    if (!this.dirty) return;
    this.dirty.fill(1);
    this.ndirty = this.dirty.length;
    this.order = null;
  }
  /** A new trace grid: the probes near what changed dirty (all if its size changed or too much changed). Returns how many. */
  setGrid(G, { dirtyReach = 8, dirtyAll = 60000 } = {}) {
    if (!G.top) columnTops(G, this.rules?.invalid ?? 0.5);
    const ch = changedCells(this.G, G);
    this.G = G;
    this.makeOpt();
    if (!this.dirty) return 0;
    if (ch === null || ch.length > dirtyAll) {
      this.markAll();
      return this.dirty.length;
    }
    if (!ch.length) return 0;
    const m = dirtyFromChanges(ch, G, this.probes, dirtyReach);
    let k = 0;
    for (let i = 0; i < m.length; i++)
      if (m[i] && !this.dirty[i]) {
        this.dirty[i] = 1;
        this.ndirty++;
        k++;
      }
    this.order = null;
    return k;
  }
  setEnv(env, all = true) {
    this.env = env;
    if (all) this.markAll();
  }
  /** The dirty probes by their distance to cam (sorted again when cam moved past `move` m or the set changed). */
  sortDirty(cam) {
    const [rx, ry] = this.probes.res;
    const sp = this.probes.spacing;
    const idx = [];
    for (let i = 0; i < this.dirty.length; i++) if (this.dirty[i]) idx.push(i);
    const d = new Float32Array(this.dirty.length);
    for (const i of idx) {
      const x = i % rx;
      const r = (i - x) / rx;
      const y = r % ry;
      const z = (r - y) / ry;
      d[i] = ((x + 0.5) * sp[0] - cam[0]) ** 2 + ((y + 0.5) * sp[1] - cam[1]) ** 2 + ((z + 0.5) * sp[2] - cam[2]) ** 2;
    }
    idx.sort((a, b) => d[a] - d[b]);
    this.order = Int32Array.from(idx);
    this.cursor = 0;
    this.sortedAt = cam.slice();
  }
  tick(n, cam = [0, 0, 0], move = 8) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.G || !this.env || !this.dirty || !this.ndirty || n <= 0) return null;
    const moved = this.sortedAt && Math.hypot(cam[0] - this.sortedAt[0], cam[1] - this.sortedAt[1], cam[2] - this.sortedAt[2]) > move;
    if (!this.order || moved || this.cursor >= this.order.length) this.sortDirty(cam);
    const pick = [];
    while (pick.length < n && this.cursor < this.order.length) {
      const i = this.order[this.cursor++];
      if (this.dirty[i]) pick.push(i);
    }
    const [rx, ry] = this.probes.res;
    const sp = this.probes.spacing;
    const sh = new Float32Array(pick.length * PROBE_FLOATS);
    const valid = new Uint8Array(pick.length);
    for (let k = 0; k < pick.length; k++) {
      const i = pick[k];
      const x = i % rx;
      const r = (i - x) / rx;
      const y = r % ry;
      const z = (r - y) / ry;
      valid[k] = traceProbe(this.G, (x + 0.5) * sp[0], (y + 0.5) * sp[1], (z + 0.5) * sp[2], this.dirs, this.env, this.opt, sh, k * PROBE_FLOATS) ? 1 : 0;
      this.dirty[i] = 0;
      this.ndirty--;
    }
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return { idx: Int32Array.from(pick), sh, valid, ms: t1 - t0, left: this.ndirty };
  }
}

/**
 * A probe inside a solid given its valid neighbours' mean (the hardware trilinear path reads it; the weighted path
 * skips it by its flag). sh: every probe's 16 numbers; valid: 1 a probe traced in the open. In place; returns how many.
 */
export function dilateInvalid(sh, valid, res, list) {
  const [rx, ry, rz] = res;
  let n = 0;
  const acc = new Float32Array(12);
  for (const i of list) {
    if (valid[i]) continue;
    const x = i % rx;
    const r = (i - x) / rx;
    const y = r % ry;
    const z = (r - y) / ry;
    acc.fill(0);
    let k = 0;
    const nb = [x > 0 ? i - 1 : -1, x < rx - 1 ? i + 1 : -1, y > 0 ? i - rx : -1, y < ry - 1 ? i + rx : -1, z > 0 ? i - rx * ry : -1, z < rz - 1 ? i + rx * ry : -1];
    for (const j of nb) {
      if (j < 0 || valid[j] !== 1) continue;
      for (let q = 0; q < 12; q++) acc[q] += sh[j * PROBE_FLOATS + q];
      k++;
    }
    if (!k) continue;
    for (let q = 0; q < 12; q++) sh[i * PROBE_FLOATS + q] = acc[q] / k;
    n++;
  }
  return n;
}
