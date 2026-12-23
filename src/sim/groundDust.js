import { airAt } from './airAt.js';
import { MAT } from './materials.js';
import { addDust, stampMark } from './groundMarks.js';
import { tiersOf } from '../render/quality.js';
import { depositLayer } from './dustLayer.js';

/**
 * Dust raised off the ground as a volume, one for every scene (PLAN3 DT): what wheels and tracks
 * raise off dry ground, a bike's roost, a blast in sand, a runner's feet on dry sand, carried by
 * the wind and the air's own motion (sim/airAt.js: a rotor's wash, a fire's draught), spreading,
 * settling out and laid on the ground as a thin layer (sim/groundMarks.js addDust); drawn lit and
 * self-shadowed by render/groundDust.js.
 *
 * w.groundDust: a box of cells round where the eye is (setDustFocus; else where dust was first
 * raised), its size by the quality tier (DUST_TIERS: setDustTier): per cell the dust's density
 * rho (kg/m³) and its colour (cr, cg, cb: colour × rho, so mixing keeps the share of each ground's
 * dust). Each step (DUST_TIERS hz a second; only over the cells that hold dust and a margin):
 *  - advected (semi-Lagrangian) by the air there (airAt at every other column: the weather's wind
 *    with its profile, or the air grid's own velocity where it is awake) and a settling speed
 *    (DUST.settle: the fine fraction that hangs, ~30 µm; the coarse falls out at once);
 *  - mixed by the turbulence of the surface layer (DUST.diff, m²/s);
 *  - what settles into the lowest cell over the ground laid down there (addDust), what leaves the
 *    box lost.
 * Its optical depth: DUST.K m²/kg (mineral dust, ~0.6 m²/g): a plume 3 m through of 0.5 g/m³ is
 * about τ 1.
 *
 *   raiseDust(w, p, kg, { color, v, r })   dust raised at p (kg; colour 0..1 linear; v its throw, m/s; r its spread, m)
 *   roost(w, { x, y, z, fx, fz, v, m3, color, kind, dt })  a spinning wheel's roost: clods and stones
 *          as debris (sim/vessels.js stepDebris: they fly and land; an effect, no lying trail: a big one
 *          lands with a scuff through sim/groundMarks.js stampMark) and grit as dust
 *   stepDust(w, dt)    each step (sim/simulation.js)
 *   dustStats(w)       { kg aloft, cells, raised, laid, lost, ms }
 */
export const DUST = {
  K: 600, // m²/kg: mass extinction of mineral dust
  settle: 0.06, // m/s: the hanging fraction's fall speed
  fallout: 10, // s: the coarser fraction falling out of it (1/e), laid on the ground
  diff: 0.6, // m²/s: eddy diffusion near the ground (a vehicle's wake stirs it)
  bulk: 1300, // kg/m³ of dust laid (loose)
  clodMax: 160, // clods in flight at most
};
/**
 * The box by quality tier (render/quality.js levels): cell (m), cells along x, y, z, steps a second
 * (semi-Lagrangian: steady at any step; the wisps finer than a cell are the renderer's noise).
 */
export const DUST_TIERS = tiersOf('dust'); // (render/quality.js: the presets' `dust`)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function build(w, T) {
  const [nx, ny, nz] = T.n;
  const n = nx * ny * nz;
  return {
    cell: T.cell, nx, ny, nz, ox: 0, oy: 0, oz: 0, placed: false,
    rho: new Float32Array(n), cr: new Float32Array(n), cg: new Float32Array(n), cb: new Float32Array(n),
    tmp: new Float32Array(n), tr: new Float32Array(n), tg: new Float32Array(n), tb: new Float32Array(n),
    vel: new Float32Array(Math.ceil(nx / 2) * ny * Math.ceil(nz / 2) * 3),
    ground: new Float32Array(nx * nz), groundV: -1,
    bounds: [nx, 0, ny, 0, nz, 0], empty: true, acc: 0, version: 0, focus: null, tier: T,
    raised: 0, laid: 0, lost: 0, ms: 0, seed: 777,
  };
}

/** The dust's box of a world (made when first needed, at the tier set: medium's in node). */
export function dustOf(w) {
  if (w.groundDust?.rho) return w.groundDust;
  w.groundDust = build(w, DUST_TIERS[w.groundDustTier ?? 'medium'] ?? DUST_TIERS.medium);
  if (w.groundDustFocus) w.groundDust.focus = w.groundDustFocus;
  return w.groundDust;
}

/** The quality tier's box (render/view.js setQuality): the box made again at its size when it changes (what is aloft is let go). */
export function setDustTier(w, level) {
  if (!w) return;
  const T = DUST_TIERS[level] ?? DUST_TIERS.medium;
  w.groundDustTier = level;
  const D = w.groundDust;
  // (no box yet: made at this tier when dust is first raised)
  if (!D?.rho || (D.tier.cell === T.cell && D.nx === T.n[0] && D.ny === T.n[1])) return;
  const focus = D?.focus;
  w.groundDust = build(w, T);
  if (focus) w.groundDust.focus = focus;
}

/** Where the eye is (render/view.js, each frame): the box kept round it. */
export function setDustFocus(w, p) {
  if (!w) return;
  // (kept for the box when there is none yet: no box, no memory, until dust is raised)
  const f = (w.groundDustFocus ??= [0, 0, 0]);
  (f[0] = p[0]), (f[1] = p[1]), (f[2] = p[2]);
  if (w.groundDust?.rho) w.groundDust.focus = f;
}

/** The box laid round (x, z): its corner on whole cells, its floor a cell under the lowest ground in it. */
function place(w, D, x, z) {
  const c = D.cell;
  const ox = Math.floor(x / c - D.nx / 2) * c, oz = Math.floor(z / c - D.nz / 2) * c;
  const dx = Math.round((ox - D.ox) / c), dz = Math.round((oz - D.oz) / c);
  if (D.placed && !dx && !dz) return;
  if (D.placed && !D.empty) shift(D, dx, dz);
  D.ox = ox;
  D.oz = oz;
  D.placed = true;
  groundOf(w, D, true);
}

/** The ground under each column of the box (m), and the box's floor under the lowest of it. */
function groundOf(w, D, force = false) {
  // (under a roof, a vault, the rock over a cellar: the floor under where the eye is, or the dust was raised,
  // not the roof's top; PLAN3 EW: a crypt's dust stays in the crypt)
  const ref = D.focus ? D.focus[1] + 0.5 : D.refY ?? Infinity;
  const refK = Number.isFinite(ref) ? Math.round(ref / D.cell) : 1e9;
  if (!force && D.groundV === w.geomVersion && D.groundRef === refK) return;
  D.groundV = w.geomVersion;
  D.groundRef = refK;
  const { nx, nz, cell } = D;
  const h = w.h;
  const yRef = Number.isFinite(ref) ? Math.floor(ref / h) : 1e9;
  let lo = Infinity;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const cx = Math.floor((D.ox + (x + 0.5) * cell) / h), cz = Math.floor((D.oz + (z + 0.5) * cell) / h);
      let y = 0;
      if (cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz && w.colTop) {
        let top = w.colTop[cx + w.nx * cz];
        if (top >= yRef && w.mat) {
          // the highest solid at or under the reference with air over it
          top = -1;
          for (let yy = Math.min(yRef, w.ny - 2); yy >= 0; yy--) {
            const i = w.idx(cx, yy, cz);
            if (w.mat[i] && !w.mat[i + w.nx]) {
              top = yy;
              break;
            }
          }
        }
        y = (top + 1) * h;
      }
      if (!(y > 0)) y = 0;
      D.ground[x + nx * z] = y;
      if (y < lo) lo = y;
    }
  const oy = Math.floor((lo - cell * 0.5) / cell) * cell;
  if (D.placed && D.oy !== oy && !D.empty) shiftY(D, Math.round((oy - D.oy) / cell));
  D.oy = oy;
}

/** What is aloft moved with the box (dx, dz cells: the box moves that way, the dust stays where it is). */
function shift(D, dx, dz) {
  D.velB = null;
  const { nx, ny, nz } = D;
  for (const a of [D.rho, D.cr, D.cg, D.cb]) {
    const t = D.tmp;
    t.fill(0);
    for (let z = 0; z < nz; z++) {
      const sz = z + dz;
      if (sz < 0 || sz >= nz) continue;
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const sx = x + dx;
          if (sx < 0 || sx >= nx) continue;
          t[x + nx * (y + ny * z)] = a[sx + nx * (y + ny * sz)];
        }
    }
    a.set(t);
  }
  D.bounds = [0, nx - 1, 0, ny - 1, 0, nz - 1];
}
function shiftY(D, dy) {
  D.velB = null;
  const { nx, ny, nz } = D;
  for (const a of [D.rho, D.cr, D.cg, D.cb]) {
    const t = D.tmp;
    t.fill(0);
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++) {
        const sy = y + dy;
        if (sy < 0 || sy >= ny) continue;
        for (let x = 0; x < nx; x++) t[x + nx * (y + ny * z)] = a[x + nx * (sy + ny * z)];
      }
    a.set(t);
  }
  D.bounds = [0, nx - 1, 0, ny - 1, 0, nz - 1];
}

function rnd(D) {
  D.seed = (D.seed * 1103515245 + 12345) & 0x7fffffff;
  return D.seed / 0x7fffffff;
}

/**
 * Dust raised at p (m): kg of it, its colour (0..1, the ground's), thrown with v (m/s: carried
 * that way ~a quarter second before it is let into the air), spread over r m. → kg taken in.
 * o.trail [x, z]: laid along a line from p that far back (m) as well, not in one blob: what a wheel
 * raised over the frame's path, or threw back off its spin, is a plume trailing behind it (PLAN3 EB:
 * the motocross's dust read as puffs round a slow or spinning bike).
 */
export function raiseDust(w, p, kg, o = {}) {
  if (!(kg > 0) || !w) return 0;
  const T = o.trail;
  if (T && (T[0] || T[1])) {
    const len = Math.hypot(T[0], T[1]);
    const c0 = dustOf(w).cell || 0.6;
    const n = Math.max(1, Math.min(8, Math.ceil(len / (c0 * 0.75))));
    if (n > 1) {
      let got = 0;
      const q = { ...o, trail: null };
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n;
        // (the far end of the line thinner, higher: older dust, risen)
        const share = (2 * (1 - f) + 0.5) / (n * 1.25);
        got += raiseDust(w, [p[0] + T[0] * f, p[1] + 0.25 * f, p[2] + T[1] * f], kg * share, q);
      }
      return got;
    }
  }
  const D = dustOf(w);
  // (no eye to keep the box round: the floor found under where it was raised)
  if (!D.focus && D.empty) D.refY = p[1] + 0.5;
  if (!D.placed || (D.empty && !D.focus)) place(w, D, p[0], p[2]);
  groundOf(w, D);
  const c = D.cell;
  const v = o.v ?? [0, 0.5, 0];
  const px = p[0] + v[0] * 0.25, py = p[1] + Math.max(0, v[1]) * 0.25, pz = p[2] + v[2] * 0.25;
  const r = Math.max(c * 0.6, o.r ?? 0.4);
  const gx = (px - D.ox) / c, gy = (py - D.oy) / c, gz = (pz - D.oz) / c;
  const n = Math.ceil(r / c);
  const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
  if (ix < -n || iz < -n || ix >= D.nx + n || iz >= D.nz + n || iy >= D.ny + n) {
    D.lost += kg;
    return 0;
  }
  const col = o.color ?? [0.45, 0.38, 0.3];
  // (dust is paler than the ground it came off: its fines)
  const cr = Math.min(1, col[0] * 1.15 + 0.08), cg = Math.min(1, col[1] * 1.15 + 0.07), cb = Math.min(1, col[2] * 1.15 + 0.06);
  let wsum = 0;
  const cells = [];
  for (let z = iz - n; z <= iz + n; z++) {
    if (z < 0 || z >= D.nz) continue;
    for (let y = Math.max(0, iy - n); y <= Math.min(D.ny - 1, iy + n); y++)
      for (let x = ix - n; x <= ix + n; x++) {
        if (x < 0 || x >= D.nx) continue;
        const dx = (x + 0.5 - gx) * c, dy = (y + 0.5 - gy) * c, dz = (z + 0.5 - gz) * c;
        const q = Math.exp(-(dx * dx + dy * dy * 1.5 + dz * dz) / (r * r));
        if (q < 0.05) continue;
        if (D.oy + (y + 0.5) * c < D.ground[x + D.nx * z] - c * 0.25) continue; // (not under the ground)
        cells.push(x + D.nx * (y + D.ny * z), q);
        wsum += q;
      }
  }
  if (!(wsum > 0)) {
    D.lost += kg;
    return 0;
  }
  const vol = c * c * c;
  for (let k = 0; k < cells.length; k += 2) {
    const i = cells[k], m = (kg * cells[k + 1]) / wsum / vol;
    D.rho[i] += m;
    D.cr[i] += m * cr;
    D.cg[i] += m * cg;
    D.cb[i] += m * cb;
    const x = i % D.nx, y = ((i / D.nx) | 0) % D.ny, z = (i / (D.nx * D.ny)) | 0;
    const B = D.bounds;
    if (x < B[0]) B[0] = x;
    if (x > B[1]) B[1] = x;
    if (y < B[2]) B[2] = y;
    if (y > B[3]) B[3] = y;
    if (z < B[4]) B[4] = z;
    if (z > B[5]) B[5] = z;
  }
  D.empty = false;
  D.raised += kg;
  D.version++;
  return kg;
}

/** Ground kinds and the stuff their clods and stones are (for the debris' material and colour). */
const CLOD_MAT = { soil: 'soil', soilWet: 'soil', grass: 'soil', grassWet: 'soil', gravel: 'pebbles', sand: 'beachSand', sandWet: 'beachSand', tephra: 'tephra', mud: 'mud' };

/**
 * A spinning wheel's roost at (x, y, z), thrown back along (fx, fz) at about v m/s: m3 of the
 * ground dug out this frame, its colour. Dry: clods and stones flying as debris (they land and are
 * gone: an effect leaves no trail of its own; a big one scuffs the ground, stampMark) and the grit as dust. (Wet ground's spray is
 * sim/groundContact.js emitSpray's.)
 */
export function roost(w, o) {
  const D = dustOf(w);
  const col = o.color ?? [0.4, 0.31, 0.21];
  const kgAll = o.m3 * 1500;
  // the grit as dust, thrown with the roost
  raiseDust(w, [o.x, o.y + 0.2, o.z], kgAll * 0.012, { color: col, v: [o.fx * o.v * 0.6, 1 + o.v * 0.3, o.fz * o.v * 0.6], r: 0.5 });
  if (!w.debris) return;
  // clods: a handful a frame, by what was dug (each ~1–5 cm)
  D.clodAcc = (D.clodAcc ?? 0) + o.m3 * 6e4;
  let n = 0;
  for (const d of w.debris) if (d.clod) n++;
  const matName = CLOD_MAT[o.kind] ?? 'soil';
  const mat = MAT[matName] ?? MAT.soil ?? 1;
  const tint = col.map((v) => Math.round(Math.sqrt(clamp(v, 0, 1)) * 255));
  while (D.clodAcc >= 1 && n < DUST.clodMax) {
    D.clodAcc -= 1;
    n++;
    const a = (rnd(D) - 0.5) * 0.9;
    const ca = Math.cos(a), sa = Math.sin(a);
    const dx = o.fx * ca - o.fz * sa, dz = o.fx * sa + o.fz * ca;
    const sp = o.v * (0.6 + 0.7 * rnd(D));
    const stone = o.kind === 'gravel' || rnd(D) < 0.15;
    const size = stone ? 0.012 + 0.02 * rnd(D) : 0.015 + 0.035 * rnd(D) ** 2;
    const shade = 0.75 + 0.35 * rnd(D);
    w.debris.push({
      p: [o.x + (rnd(D) - 0.5) * 0.1, o.y, o.z + (rnd(D) - 0.5) * 0.1], v: [dx * sp, sp * (0.45 + 0.5 * rnd(D)) + 0.8, dz * sp],
      mat: stone ? MAT.pebbles ?? mat : mat, temp: 15, skin: 15, fuel: 0, moist: 0, melt: 0, char: 0, flags: 0, dens: 1, owner: 0,
      tint: stone ? [150, 146, 138].map((v) => Math.round(v * shade)) : tint.map((v) => Math.min(255, Math.round(v * shade))), age: 0,
      flake: true, clod: true, size, kind: o.kind, silent: true,
    });
  }
  if (D.clodAcc > 4) D.clodAcc = 4;
}

/**
 * A clod (debris) landed (sim/vessels.js stepDebris): gone (FEAT-218: the roost is an effect, it leaves
 * no line of lumps lying behind the wheel); a big one landing hard scuffs the ground through the one
 * stamp (stampMark 'scuff': the surface decides), a puff of dust off a dry one.
 */
export function clodLanded(w, d, y) {
  const vv = Math.hypot(d.v[0], d.v[1], d.v[2]);
  if ((d.size ?? 0) > 0.03 && vv > 4) stampMark(w, { kind: 'scuff', by: 'roost', ax: d.p[0], az: d.p[2], r: d.size, y, press: 0.002, crush: 0.3, bermW: 0.03 });
  if (d.size > 0.02 && Math.hypot(d.v[0], d.v[1], d.v[2]) > 3) raiseDust(w, [d.p[0], y + 0.05, d.p[2]], 0.0004, { color: d.tint.map((v) => (v / 255) ** 2), v: [0, 0.3, 0], r: 0.2 });
}

/** The air's velocity for each other column of the box over its live part (airAt). */
function sampleVel(w, D, b) {
  const { nx, ny, cell } = D;
  const hx = Math.ceil(nx / 2);
  const hz = Math.ceil(D.nz / 2);
  const A = D._air ?? (D._air = {});
  const P = [0, 0, 0];
  for (let z = b[4] >> 1; z <= b[5] >> 1; z++)
    for (let y = b[2]; y <= b[3]; y++)
      for (let x = b[0] >> 1; x <= b[1] >> 1; x++) {
        P[0] = D.ox + (x * 2 + 1) * cell;
        P[1] = D.oy + (y + 0.5) * cell;
        P[2] = D.oz + (z * 2 + 1) * cell;
        const g = D.ground[Math.min(nx - 1, x * 2 + 1) + nx * Math.min(D.nz - 1, z * 2 + 1)];
        const hgt = Math.max(0.05, P[1] - g);
        if (w.anx) airAt(w, P, A);
        else A.vx = A.vy = A.vz = 0;
        // (outside the air grid or asleep near the ground: the weather's wind with the log profile it has there)
        if (!w.anx || !A.inside) {
          const wn = w.windNow ?? [0, 0];
          const prof = Math.min(1.3, Math.pow(hgt / 2, 0.2));
          A.vx = wn[0] * prof;
          A.vz = wn[1] * prof;
        }
        const k = (x + hx * (y + ny * z)) * 3;
        D.vel[k] = A.vx;
        D.vel[k + 1] = A.vy;
        D.vel[k + 2] = A.vz;
        void hz;
      }
}

/** One step of the dust: carried by the air, settling, mixing, laid down where it reaches the ground. */
function stepOnce(w, D, dt) {
  const { nx, ny, nz, cell } = D;
  const B = D.bounds;
  // the live part and a margin (the dust spreads into it)
  const m = 1;
  const b = [Math.max(0, B[0] - m), Math.min(nx - 1, B[1] + m), Math.max(0, B[2] - m), Math.min(ny - 1, B[3] + m), Math.max(0, B[4] - m), Math.min(nz - 1, B[5] + m)];
  if (!D.velB || (D.velN = (D.velN ?? 0) + 1) % 2 === 0 || b.some((v, k) => (k & 1 ? v > D.velB[k] : v < D.velB[k]))) {
    sampleVel(w, D, b);
    D.velB = b;
  }
  const hx = Math.ceil(nx / 2);
  const { rho, cr, cg, cb, tmp, tr, tg, tb, ground } = D;
  const sy = nx, sz = nx * ny;
  const vs = DUST.settle;
  const inv = dt / cell;
  // advection: from where each cell's air came (trilinear)
  const nb = [nx, 0, ny, 0, nz, 0];
  let total = 0;
  for (let z = b[4]; z <= b[5]; z++)
    for (let y = b[2]; y <= b[3]; y++)
      for (let x = b[0]; x <= b[1]; x++) {
        const i = x + sy * y + sz * z;
        const k = ((x >> 1) + hx * (y + ny * (z >> 1))) * 3;
        const ux = D.vel[k], uy = D.vel[k + 1] - vs, uz = D.vel[k + 2];
        let fx = x - ux * inv, fy = y - uy * inv, fz = z - uz * inv;
        fx = clamp(fx, 0, nx - 1.001);
        fy = clamp(fy, 0, ny - 1.001);
        fz = clamp(fz, 0, nz - 1.001);
        const x0 = fx | 0, y0 = fy | 0, z0 = fz | 0;
        const ax = fx - x0, ay = fy - y0, az = fz - z0;
        const j = x0 + sy * y0 + sz * z0;
        const w000 = (1 - ax) * (1 - ay) * (1 - az), w100 = ax * (1 - ay) * (1 - az), w010 = (1 - ax) * ay * (1 - az), w110 = ax * ay * (1 - az);
        const w001 = (1 - ax) * (1 - ay) * az, w101 = ax * (1 - ay) * az, w011 = (1 - ax) * ay * az, w111 = ax * ay * az;
        // (inlined: a closure per cell was a third of the step)
        const j1 = j + 1, j2 = j + sy, j3 = j2 + 1, j4 = j + sz, j5 = j4 + 1, j6 = j4 + sy, j7 = j6 + 1;
        const r = rho[j] * w000 + rho[j1] * w100 + rho[j2] * w010 + rho[j3] * w110 + rho[j4] * w001 + rho[j5] * w101 + rho[j6] * w011 + rho[j7] * w111;
        tmp[i] = r;
        if (r > 1e-9) {
          tr[i] = cr[j] * w000 + cr[j1] * w100 + cr[j2] * w010 + cr[j3] * w110 + cr[j4] * w001 + cr[j5] * w101 + cr[j6] * w011 + cr[j7] * w111;
          tg[i] = cg[j] * w000 + cg[j1] * w100 + cg[j2] * w010 + cg[j3] * w110 + cg[j4] * w001 + cg[j5] * w101 + cg[j6] * w011 + cg[j7] * w111;
          tb[i] = cb[j] * w000 + cb[j1] * w100 + cb[j2] * w010 + cb[j3] * w110 + cb[j4] * w001 + cb[j5] * w101 + cb[j6] * w011 + cb[j7] * w111;
        } else tr[i] = tg[i] = tb[i] = 0;
      }
  // mixing (one smoothing pass, its weight by the eddy diffusion) and the ground: what settles into
  // the lowest cell over it is laid down
  const kd = Math.min(0.14, (DUST.diff * dt) / (cell * cell));
  const area = cell * cell;
  for (let z = b[4]; z <= b[5]; z++)
    for (let y = b[2]; y <= b[3]; y++)
      for (let x = b[0]; x <= b[1]; x++) {
        const i = x + sy * y + sz * z;
        let r = tmp[i];
        let R = tr[i], Gc = tg[i], Bc = tb[i];
        if (kd > 0) {
          let s = 0, sr = 0, sg = 0, sb = 0, nn = 0;
          if (x > b[0]) (s += tmp[i - 1]), (sr += tr[i - 1]), (sg += tg[i - 1]), (sb += tb[i - 1]), nn++;
          if (x < b[1]) (s += tmp[i + 1]), (sr += tr[i + 1]), (sg += tg[i + 1]), (sb += tb[i + 1]), nn++;
          if (y > b[2]) (s += tmp[i - sy]), (sr += tr[i - sy]), (sg += tg[i - sy]), (sb += tb[i - sy]), nn++;
          if (y < b[3]) (s += tmp[i + sy]), (sr += tr[i + sy]), (sg += tg[i + sy]), (sb += tb[i + sy]), nn++;
          if (z > b[4]) (s += tmp[i - sz]), (sr += tr[i - sz]), (sg += tg[i - sz]), (sb += tb[i - sz]), nn++;
          if (z < b[5]) (s += tmp[i + sz]), (sr += tr[i + sz]), (sg += tg[i + sz]), (sb += tb[i + sz]), nn++;
          if (nn) {
            r += kd * (s - nn * tmp[i]);
            R += kd * (sr - nn * tr[i]);
            Gc += kd * (sg - nn * tg[i]);
            Bc += kd * (sb - nn * tb[i]);
          }
        }
        const gy = ground[x + nx * z];
        const yc = D.oy + (y + 0.5) * cell;
        if (yc < gy - cell * 0.5) r = 0; // (under the ground: none)
        else if (yc < gy + cell * 0.5 && r > 1e-9) {
          // the lowest cell over the ground: its share settles out onto it this step
          const f = Math.min(1, (vs * 2.5 * dt) / cell);
          const kg = r * f * cell * area;
          D.laid += kg;
          addDust(w, D.ox + (x + 0.5) * cell, D.oz + (z + 0.5) * cell, ((kg / DUST.bulk / area) * 1000) * 40);
          // (and on the settled layer where there is one: the floor, the steps, an altar's top; sim/dustLayer.js, mm at its own bulk)
          if (w.dustLayer) depositLayer(w, D.ox + (x + 0.5) * cell, gy, D.oz + (z + 0.5) * cell, (kg / 500 / area) * 1000, cell / 2);
          R *= 1 - f;
          Gc *= 1 - f;
          Bc *= 1 - f;
          r *= 1 - f;
        }
        // (the coarser grains falling out over seconds, wherever they are)
        const fo = Math.exp(-dt / DUST.fallout);
        r *= fo;
        R *= fo;
        Gc *= fo;
        Bc *= fo;
        if (r < 2e-7) r = R = Gc = Bc = 0;
        // (at the box's walls it leaves)
        if ((x === 0 || x === nx - 1 || z === 0 || z === nz - 1 || y === ny - 1) && r > 0) {
          D.lost += r * cell * area * 0.2;
          r *= 0.8;
          R *= 0.8;
          Gc *= 0.8;
          Bc *= 0.8;
        }
        rho[i] = r;
        cr[i] = Math.max(0, R);
        cg[i] = Math.max(0, Gc);
        cb[i] = Math.max(0, Bc);
        if (r > 0) {
          total += r;
          if (x < nb[0]) nb[0] = x;
          if (x > nb[1]) nb[1] = x;
          if (y < nb[2]) nb[2] = y;
          if (y > nb[3]) nb[3] = y;
          if (z < nb[4]) nb[4] = z;
          if (z > nb[5]) nb[5] = z;
        }
      }
  D.bounds = nb;
  D.empty = !(total > 0);
  D.aloft = total * cell * area;
  D.version++;
}

/** Each step (sim/simulation.js): the box kept round the eye, the dust stepped at its tier's rate. */
export function stepDust(w, dt) {
  const D = w.groundDust;
  if (!D?.rho) return;
  if (D.focus) {
    const c = D.cell;
    const cx = D.ox + (D.nx * c) / 2, cz = D.oz + (D.nz * c) / 2;
    if (Math.abs(D.focus[0] - cx) > D.nx * c * 0.2 || Math.abs(D.focus[2] - cz) > D.nz * c * 0.2 || !D.placed) place(w, D, D.focus[0], D.focus[2]);
  }
  if (D.empty) return;
  groundOf(w, D);
  D.acc += dt;
  const step = 1 / (D.tier.hz ?? 10);
  if (D.acc < step) return;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // (one step for what has gathered, at most a third of a second of it)
  const h = Math.min(D.acc, 0.34);
  D.acc = 0;
  stepOnce(w, D, h);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  D.ms = D.ms * 0.9 + (t1 - t0) * 0.1;
}

/** { kg aloft, cells with dust, raised, laid, lost (kg), ms a step (smoothed), box [x0, y0, z0, x1, y1, z1] }. */
export function dustStats(w) {
  const D = w.groundDust;
  if (!D?.rho) return { kg: 0, cells: 0, raised: 0, laid: 0, lost: 0, ms: 0 };
  let n = 0, kg = 0;
  const v = D.cell ** 3;
  for (let i = 0; i < D.rho.length; i++)
    if (D.rho[i] > 1e-7) {
      n++;
      kg += D.rho[i] * v;
    }
  return { kg, cells: n, raised: D.raised, laid: D.laid, lost: D.lost, ms: D.ms, box: [D.ox, D.oy, D.oz, D.ox + D.nx * D.cell, D.oy + D.ny * D.cell, D.oz + D.nz * D.cell] };
}

/** The dust's density (kg/m³) at p, and its colour (out: { rho, color }). */
export function dustAt(w, p, out = {}) {
  const D = w.groundDust;
  out.rho = 0;
  out.color = null;
  if (!D?.rho || D.empty) return out;
  const c = D.cell;
  const x = Math.floor((p[0] - D.ox) / c), y = Math.floor((p[1] - D.oy) / c), z = Math.floor((p[2] - D.oz) / c);
  if (x < 0 || y < 0 || z < 0 || x >= D.nx || y >= D.ny || z >= D.nz) return out;
  const i = x + D.nx * (y + D.ny * z);
  out.rho = D.rho[i];
  if (out.rho > 0) out.color = [D.cr[i] / out.rho, D.cg[i] / out.rho, D.cb[i] / out.rho];
  return out;
}
