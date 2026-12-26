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
 *    cell when the voxels change, near a light or a glowing cell that changed; the nearest to the camera first, so
 *    many a tick;
 *  - the fire's light, the lamps and the glowing voxels (FEAT-343 WP-GI2): what a ray meets is lit by the near point
 *    and spot lights too (each with its own shadow ray), and a glowing cell sends its own light: their bounce, kept
 *    apart long enough to give the probe its share over the open sky (the shader's ceiling, render/probeGI.js);
 *  - a probe inside a solid moved to the nearest free point of its cell (relocation), flagged only if there is none;
 *  - the probe's free box: how far it sees along ±x, ±y, ±z before a closed cell (the leak test of the weighted
 *    lookup: a point beyond a wall from the probe does not take its light).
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
/**
 * A probe's 20 numbers: R, G, B and the visibility, 4 harmonics each; then its free box (three packed numbers: the
 * free run towards − and + of each axis, packBox) and its local light's share (the most the near lights' and the
 * glowing cells' bounce adds over the open sky's, on any axis and channel).
 */
export const PROBE_FLOATS = 20;
/** A free box's axis that sees past the probe's neighbours both ways (as packBox(1.44, 1.44)): the open, a probe not traced yet. */
export const BOX_OPEN = 1023;

/**
 * An axis of the free box packed into one exact half float: a and b the free run from the probe's cell centre towards
 * − and + in probe spacings (−0.5 .. 1.44, in sixteenths), as a·32 + b (at most 1023: exact in a half float).
 */
export function packBox(a, b) {
  const q = (v) => Math.max(0, Math.min(31, Math.round((v + 0.5) * 16)));
  return q(a) * 32 + q(b);
}
/** packBox undone: [a, b] in spacings. */
export const unpackBox = (v) => [Math.floor(v / 32) / 16 - 0.5, (v - 32 * Math.floor(v / 32)) / 16 - 0.5];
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
const LHIT = new Float32Array(3);
const LSH = new Float32Array(12);

/**
 * The light the near point and spot lights throw on the face (normal nx, ny, nz) of cell c, the ray come from cell
 * (qx, qy, qz), times the cell's colour over π (into LHIT). opt.lights: 16 numbers a light (x y z m, r g b, reach m,
 * decay, cutoff m, dir x y z, cos outer, cos inner (outer < −1: a point light)); opt.near its nl indices.
 */
function lightHit(G, c, qx, qy, qz, nx, ny, nz, opt) {
  LHIT[0] = LHIT[1] = LHIT[2] = 0;
  const cs = G.cs, L = opt.lights;
  const hx = (qx + 0.5 - 0.5 * nx) * cs, hy = (qy + 0.5 - 0.5 * ny) * cs, hz = (qz + 0.5 - 0.5 * nz) * cs;
  for (let k = 0; k < opt.nl; k++) {
    const b = opt.near[k] * 16;
    let lx = L[b] - hx, ly = L[b + 1] - hy, lz = L[b + 2] - hz;
    const d = Math.hypot(lx, ly, lz);
    if (d > L[b + 6] || d < 1e-4) continue;
    lx /= d;
    ly /= d;
    lz /= d;
    const cos = nx * lx + ny * ly + nz * lz;
    if (cos <= 0) continue;
    // (three's punctual falloff: 1 / d^decay, windowed by the cutoff; a spot's cone)
    let E = cos / Math.max(d ** L[b + 7], 0.01);
    if (L[b + 8] > 0) E *= Math.max(0, 1 - (d / L[b + 8]) ** 4) ** 2;
    if (L[b + 12] >= -1) E *= smooth(L[b + 12], L[b + 13], -(lx * L[b + 9] + ly * L[b + 10] + lz * L[b + 11]));
    if (E <= 0) continue;
    E *= transmit(G, qx + 0.5, qy + 0.5, qz + 0.5, lx, ly, lz, d / cs - 0.5, opt.stop);
    LHIT[0] += L[b + 3] * E;
    LHIT[1] += L[b + 4] * E;
    LHIT[2] += L[b + 5] * E;
  }
  const a = G.alb;
  for (let ch = 0; ch < 3; ch++) LHIT[ch] *= a[c * 3 + ch] / 255 / Math.PI;
}

/**
 * The nearest free cell's centre (cell units) to (ux, uy, uz) within half[a] cells of it on each axis (the probe's own
 * cell, shrunk by the rules' relocate); null: none.
 */
export function relocate(G, ux, uy, uz, half, lim) {
  const { cx, cy, cz, occ } = G;
  let best = Infinity, bx = 0, by = 0, bz = 0;
  for (let z = Math.max(0, Math.floor(uz - half[2])); z <= Math.min(cz - 1, Math.floor(uz + half[2])); z++)
    for (let y = Math.max(0, Math.floor(uy - half[1])); y <= Math.min(cy - 1, Math.floor(uy + half[1])); y++)
      for (let x = Math.max(0, Math.floor(ux - half[0])); x <= Math.min(cx - 1, Math.floor(ux + half[0])); x++) {
        const dx = x + 0.5 - ux, dy = y + 0.5 - uy, dz = z + 0.5 - uz;
        if (Math.abs(dx) > half[0] || Math.abs(dy) > half[1] || Math.abs(dz) > half[2] || occ[x + cx * (y + cy * z)] >= lim) continue;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best) (best = d2), (bx = x + 0.5), (by = y + 0.5), (bz = z + 0.5);
      }
  return best < Infinity ? [bx, by, bz] : null;
}

/** Cells from cell (i, j, k) along axis a, way s, to the first at least lim closed (Infinity: none within max, or the grid's edge). */
function freeRun(G, i, j, k, a, s, max, lim) {
  const { cx, cy, cz, occ } = G;
  for (let m = 1; m <= max; m++) {
    const x = a === 0 ? i + s * m : i, y = a === 1 ? j + s * m : j, z = a === 2 ? k + s * m : k;
    if (x < 0 || y < 0 || z < 0 || x >= cx || y >= cy || z >= cz) return Infinity;
    if (occ[x + cx * (y + cy * z)] >= lim) return m;
  }
  return Infinity;
}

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
 * One probe at world-local metres (px, py, pz), traced through G with the rays `dirs`; its 20 numbers into out[o..]:
 * R, G, B, visibility (L1 each), the free box, the local light's share. opt: { reachCells, sunCells, stop, openUnder,
 * invalid; reloc: the half cell in cells a axis (null: no relocation); sp: the probe spacing m a axis; boxCells;
 * lights, near, nl (lightHit); emitOn (a flag a cell), emitVal (cell → [r, g, b] radiance); open (the open sky's
 * harmonics), maxShare }. A probe inside a solid is moved to the nearest free point of its cell; returns false (out
 * zeros, the visibility's first harmonic + INVALID_BIAS) if there is none.
 */
export function traceProbe(G, px, py, pz, dirs, env, opt, out, o = 0) {
  for (let k = 0; k < PROBE_FLOATS; k++) out[o + k] = 0;
  const { cx, cy, cz, occ, cs } = G;
  const lim = opt.invalid * 255;
  let ux = px / cs, uy = py / cs, uz = pz / cs;
  let i0 = Math.floor(ux), j0 = Math.floor(uy), k0 = Math.floor(uz);
  if (i0 >= 0 && j0 >= 0 && k0 >= 0 && i0 < cx && j0 < cy && k0 < cz && occ[i0 + cx * (j0 + cy * k0)] >= lim) {
    const p = opt.reloc ? relocate(G, ux, uy, uz, opt.reloc, lim) : null;
    if (!p) {
      out[o + 12] = INVALID_BIAS;
      return false;
    }
    [ux, uy, uz] = p;
    i0 = Math.floor(ux);
    j0 = Math.floor(uy);
    k0 = Math.floor(uz);
  }
  // the free box, from where the probe is (moved or not), kept from its cell's centre (the shader knows only that)
  if (opt.sp) {
    const u = [ux, uy, uz], nom = [px / cs, py / cs, pz / cs];
    for (let a = 0; a < 3; a++) {
      const k = cs / opt.sp[a], off = (u[a] - nom[a]) * k, fl = Math.floor(u[a]);
      const m = freeRun(G, i0, j0, k0, a, -1, opt.boxCells[a], lim), p = freeRun(G, i0, j0, k0, a, 1, opt.boxCells[a], lim);
      out[o + 16 + a] = packBox((u[a] - (fl - m + 1)) * k - off, (fl + p - u[a]) * k + off);
    }
  } else out[o + 16] = out[o + 17] = out[o + 18] = BOX_OPEN;
  const local = opt.nl > 0 || !!opt.emitOn;
  if (local) LSH.fill(0);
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
    let T = 1, Lr = 0, Lg = 0, Lb = 0, Er = 0, Eg = 0, Eb = 0;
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
      if (local) {
        if (opt.nl > 0) {
          lightHit(G, c, qx, qy, qz, nx, ny, nz, opt);
          Er += k * LHIT[0];
          Eg += k * LHIT[1];
          Eb += k * LHIT[2];
        }
        if (opt.emitOn && opt.emitOn[c]) {
          const e = opt.emitVal.get(c);
          if (e) (Er += k * e[0]), (Eg += k * e[1]), (Eb += k * e[2]);
        }
      }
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
    shAdd(out, o, Lr + Er, dx, dy, dz, w);
    shAdd(out, o + 4, Lg + Eg, dx, dy, dz, w);
    shAdd(out, o + 8, Lb + Eb, dx, dy, dz, w);
    shAdd(out, o + 12, T, dx, dy, dz, w);
    if (local && Er + Eg + Eb > 0) {
      shAdd(LSH, 0, Er, dx, dy, dz, w);
      shAdd(LSH, 4, Eg, dx, dy, dz, w);
      shAdd(LSH, 8, Eb, dx, dy, dz, w);
    }
  }
  if (local && opt.open) out[o + 19] = localShare(LSH, opt.open, opt.maxShare ?? 24);
  return true;
}

const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The most the local light's harmonics L add over the open sky's (open) on any axis and channel, at most max. */
export function localShare(L, open, max = 24) {
  let s = 0;
  for (const n of AXES)
    for (let ch = 0; ch < 3; ch++) {
      const e = shIrradiance(L, ch * 4, n[0], n[1], n[2]);
      if (e > 0) s = Math.max(s, e / Math.max(1e-3, shIrradiance(open, ch * 4, n[0], n[1], n[2])));
    }
  return Math.min(max, s);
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
    this.lights = new Float32Array(0);
    this.emitVal = null;
    this.emitOn = null;
    this.open = null;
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
    const cs = this.G.cs, sp = this.probes.spacing;
    this.opt = {
      reachCells: this.tier.reach / cs,
      sunCells: this.tier.sunReach / cs,
      stop: r.stop ?? 0.03,
      openUnder: r.openUnder ?? 0.3,
      invalid: r.invalid ?? 0.5,
      reloc: r.relocate > 0 ? sp.map((s) => (0.5 * s * r.relocate) / cs) : null,
      sp,
      boxCells: sp.map((s) => Math.ceil((1.5 * s) / cs) + 1),
      lights: this.lights,
      near: new Int32Array(Math.max(1, r.lights?.perProbe ?? 4)),
      nl: 0,
      emitOn: this.emitOn,
      emitVal: this.emitVal,
      open: this.open,
      maxShare: r.lights?.maxShare ?? 24,
    };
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
    if (ch === null) this.emitOn = this.emitVal = null; // (another size: the glowing cells sent again for it)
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
    if (this.dirs) this.open = openSH(this.dirs, env);
    if (this.opt) this.opt.open = this.open;
    if (all) this.markAll();
  }

  /** Mark the probes within r m of (x, y, z) dirty; returns how many. */
  dirtyNear(x, y, z, r) {
    if (!this.dirty) return 0;
    const [rx, ry, rz] = this.probes.res;
    const sp = this.probes.spacing;
    const lo = [x, y, z].map((v, a) => Math.max(0, Math.floor((v - r) / sp[a] - 0.5)));
    const hi = [x, y, z].map((v, a) => Math.min([rx, ry, rz][a] - 1, Math.ceil((v + r) / sp[a] - 0.5)));
    let n = 0;
    for (let k = lo[2]; k <= hi[2]; k++)
      for (let j = lo[1]; j <= hi[1]; j++)
        for (let i = lo[0]; i <= hi[0]; i++) {
          if (((i + 0.5) * sp[0] - x) ** 2 + ((j + 0.5) * sp[1] - y) ** 2 + ((k + 0.5) * sp[2] - z) ** 2 > r * r) continue;
          const p = i + rx * (j + ry * k);
          if (!this.dirty[p]) (this.dirty[p] = 1), this.ndirty++, n++;
        }
    if (n) this.order = null;
    return n;
  }

  /**
   * The near lights (16 numbers each, lightHit; in the sky's units, as env): the probes round a light that came, went,
   * moved or changed (sameLight) dirty, within its reach and the rules' lights.probeReach. Returns how many.
   */
  setLights(L) {
    const old = this.lights;
    const pr = this.rules?.lights?.probeReach ?? 8;
    let n = 0;
    const mark = (A, B) => {
      for (let a = 0; a < A.length; a += 16) {
        let same = false;
        for (let b = 0; b < B.length && !same; b += 16) same = sameLight(A, a, B, b, this.rules?.lights);
        if (!same) n += this.dirtyNear(A[a], A[a + 1], A[a + 2], A[a + 6] + pr);
      }
    };
    mark(old, L);
    mark(L, old);
    this.lights = L;
    if (this.opt) this.opt.lights = L;
    return n;
  }

  /** The glowing cells (cells, their radiance rgb ×3, in the sky's units): those that changed dirty the probes within reach m. */
  setEmit(cells, rgb, reach = 8, step = 0.3) {
    if (!this.G) return 0;
    const N = this.G.occ.length;
    const next = new Map();
    for (let k = 0; k < cells.length; k++) if (cells[k] < N) next.set(cells[k], [rgb[k * 3], rgb[k * 3 + 1], rgb[k * 3 + 2]]);
    const changed = [];
    const was = this.emitVal ?? new Map();
    for (const [c, e] of next) {
      const p = was.get(c);
      const a = e[0] + e[1] + e[2], b = p ? p[0] + p[1] + p[2] : 0;
      if (!p || Math.abs(a - b) > step * Math.max(a, b)) changed.push(c);
    }
    for (const c of was.keys()) if (!next.has(c)) changed.push(c);
    const on = new Uint8Array(N);
    for (const c of next.keys()) on[c] = 1;
    this.emitVal = next.size ? next : null;
    this.emitOn = next.size ? on : null;
    if (this.opt) (this.opt.emitOn = this.emitOn), (this.opt.emitVal = this.emitVal);
    if (!changed.length || !this.dirty) return 0;
    const m = dirtyFromChanges(changed, this.G, this.probes, reach);
    let k = 0;
    for (let i = 0; i < m.length; i++) if (m[i] && !this.dirty[i]) (this.dirty[i] = 1), this.ndirty++, k++;
    if (k) this.order = null;
    return k;
  }

  /** The lights near probe-local point (x, y, z) into opt.near (the strongest by I / d², at most perProbe); their count. */
  nearLights(x, y, z) {
    const L = this.lights, opt = this.opt, pr = this.rules?.lights?.probeReach ?? 8, cap = opt.near.length;
    let nl = 0;
    const sc = (this._sc ??= new Float32Array(cap));
    for (let b = 0; b < L.length; b += 16) {
      const d2 = (L[b] - x) ** 2 + (L[b + 1] - y) ** 2 + (L[b + 2] - z) ** 2;
      if (d2 > (L[b + 6] + pr) ** 2) continue;
      const s = (L[b + 3] + L[b + 4] + L[b + 5]) / (1 + d2);
      let at = nl < cap ? nl++ : -1;
      if (at < 0) {
        let min = 0;
        for (let q = 1; q < cap; q++) if (sc[q] < sc[min]) min = q;
        if (sc[min] >= s) continue;
        at = min;
      }
      opt.near[at] = b / 16;
      sc[at] = s;
    }
    opt.nl = nl;
    return nl;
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
    // (n is a cost: a probe 1, + lights.cost for each light near it, whose shadow rays it traces too)
    const [rx, ry] = this.probes.res;
    const sp = this.probes.spacing;
    const lc = this.rules?.lights?.cost ?? 0.5;
    const pick = [];
    const shA = new Float32Array(n * PROBE_FLOATS);
    const validA = new Uint8Array(n);
    let cost = 0;
    while (cost < n && pick.length < n && this.cursor < this.order.length) {
      const i = this.order[this.cursor++];
      if (!this.dirty[i]) continue;
      const x = i % rx;
      const r = (i - x) / rx;
      const y = r % ry;
      const z = (r - y) / ry;
      const px = (x + 0.5) * sp[0], py = (y + 0.5) * sp[1], pz = (z + 0.5) * sp[2];
      const nl = this.lights.length ? this.nearLights(px, py, pz) : (this.opt.nl = 0);
      const k = pick.length;
      validA[k] = traceProbe(this.G, px, py, pz, this.dirs, this.env, this.opt, shA, k * PROBE_FLOATS) ? 1 : 0;
      pick.push(i);
      cost += 1 + lc * nl;
      this.dirty[i] = 0;
      this.ndirty--;
    }
    const sh = shA.slice(0, pick.length * PROBE_FLOATS);
    const valid = validA.slice(0, pick.length);
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return { idx: Int32Array.from(pick), sh, valid, ms: t1 - t0, left: this.ndirty };
  }
}

/** Whether light a of A and light b of B are the same for the probes: moved at most moveM, its strength within step. */
export function sameLight(A, a, B, b, rules = {}) {
  const mv = rules.moveM ?? 0.5, st = rules.step ?? 0.3;
  if ((A[a] - B[b]) ** 2 + (A[a + 1] - B[b + 1]) ** 2 + (A[a + 2] - B[b + 2]) ** 2 > mv * mv) return false;
  for (let c = 3; c < 6; c++) if (Math.abs(A[a + c] - B[b + c]) > st * Math.max(A[a + c], B[b + c], 1e-3)) return false;
  return (A[a + 12] < -1) === (B[b + 12] < -1);
}

/**
 * A probe inside a solid given its valid neighbours' mean (the hardware trilinear path reads it; the weighted path
 * skips it by its flag), the local light's share too. sh: every probe's 20 numbers; valid: 1 a probe traced in the open. In place; returns how many.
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
    let k = 0, share = 0;
    const nb = [x > 0 ? i - 1 : -1, x < rx - 1 ? i + 1 : -1, y > 0 ? i - rx : -1, y < ry - 1 ? i + rx : -1, z > 0 ? i - rx * ry : -1, z < rz - 1 ? i + rx * ry : -1];
    for (const j of nb) {
      if (j < 0 || valid[j] !== 1) continue;
      for (let q = 0; q < 12; q++) acc[q] += sh[j * PROBE_FLOATS + q];
      share += sh[j * PROBE_FLOATS + 19];
      k++;
    }
    if (!k) continue;
    for (let q = 0; q < 12; q++) sh[i * PROBE_FLOATS + q] = acc[q] / k;
    sh[i * PROBE_FLOATS + 19] = share / k;
    n++;
  }
  return n;
}
