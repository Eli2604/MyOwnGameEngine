import { raiseDust } from './groundDust.js';
import { windAt } from './wind.js';
import { F_LIQUID } from './world.js';
import { tiersOf } from '../render/quality.js';

/**
 * Dust, sand and snow settled on things (PLAN3 EW): the thin layer that lies on every surface that
 * faces up, thicker in a still room, in the corners and near what raises dust; blown off by the wind,
 * a draught, a blast, a passing body or someone blowing on it; wiped off by a hand; washed off by
 * the rain; what is lifted rises as a little cloud (the shared dust volume, sim/groundDust.js, and
 * puffs for the shared particles) that drifts and settles again, on it or elsewhere.
 *
 * By level of detail (render/dustLayer.js, render/settleCover.js):
 *  - far off the layer is baked into the material (the scene's cover: `w.dustLayer.cover`, a mask in
 *    the material library's shared patch: what faces up dusted, a patch's own mean over its area);
 *  - close up (render/quality.js `dustLayer`: near m) a patch is a live layer: a heightfield of the
 *    dust's thickness per cell over the voxels' tops in its area (the floor, the steps, the altar's
 *    top), drawn with its edges and its thinning where it was blown or wiped.
 *
 * `w.dustLayer` = { patches, cover: { kind, amount, color }, puffs, version, ms, tier }. A patch
 * (addDustCover): { x0, z0, nx, nz, cell, y0, y1, kind, color, base (m: the top it lies on, NaN
 * none), t (mm of it), open (0/1: under the sky), still (0..1: sheltered), under: [what lies under it:
 * { label, x0, z0, x1, z1, found }] }.
 *
 *   addDustCover(w, o)           a patch over [o.min, o.max] (x, z) on the tops between o.y0 and o.y1:
 *                                o.mm thick (more in corners, less where exposed), o.kind ('dust',
 *                                'sand', 'snow'), o.color, o.rate (mm a year it settles), o.under
 *   setSettleCover(w, o)         the scene's baked cover { kind, amount 0..1, color, fromSnow (the shared snow's cover) }
 *   stepDustLayer(sim, dt)       each step: settling, the wind and the draughts, rain, melt, the reveal
 *   gustDust(w, o)               a jet of air over it (o: p, dir, speed m/s at p, r0 m, reach m, dt):
 *                                the player's breath, a fan, a door's draught
 *   blastDustLayer(w, p, E)      a blast's wind (sim/blast.js)
 *   stepOnDust(w, x, y, z, yaw, speed)   a foot (sim/groundMarks.js footfall): a print, a puff
 *   wipeDust(w, p, dir, o)       a hand or a cloth wiped along dir from p
 *   depositLayer(w, x, y, z, mm, half)   dust settling out of the air (sim/groundDust.js)
 *   dustRay(w, o, d, reach)      where a ray meets a patch's surface: { patch, i, p } or null
 *   layerAt(w, x, y, z)          mm lying there (the nearest patch cell's), or 0
 *   uncovered(patch, k)          the share of its k-th hidden thing uncovered (0..1)
 *   dustLayerStats(w)            { patches, cells, mm, kg, ms, lifted }
 */

/**
 * The kinds: bulk kg/m³ (loose, as it lies), opaque mm (the thickness that hides what is under it:
 * 1 − e⁻¹), lift m/s (the air's speed over it that starts to move it), fines (the share of what is
 * lifted that hangs as a cloud; the rest is carried a little way and falls), carry (m it is carried
 * at the lift speed, × the speed's ratio), wash (× how fast rain takes it), repose (°: steeper piles
 * slide), melt (°C·s per mm: snow melts in warm air).
 */
export const LAYER_KINDS = {
  dust: { bulk: 500, opaque: 0.12, lift: 0.9, fines: 0.07, carry: 0.06, wash: 1, repose: 40, color: [0.55, 0.51, 0.45] },
  sand: { bulk: 1500, opaque: 0.4, lift: 4.5, fines: 0.01, carry: 0.1, wash: 0.4, repose: 33, color: [0.74, 0.64, 0.46] },
  snow: { bulk: 120, opaque: 1.5, lift: 3.2, fines: 0.03, carry: 0.12, wash: 2, repose: 50, melt: 400, color: [0.92, 0.94, 0.97] },
};
export const LAYER_KIND_NAMES = Object.keys(LAYER_KINDS);

/** The tiers (render/quality.js `dustLayer`): cell m, hz steps a second, near m drawn live, cells at most a patch, puffs a frame. */
export const DUST_LAYER_TIERS = tiersOf('dustLayer');

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const PUFF_MAX = 400;
/** The residual film (mm) that sticks whatever blows. */
const FILM = 0.008;

/** The world's settled layer (made when first needed). */
export function layerOf(w) {
  return (w.dustLayer ??= { patches: [], cover: { kind: 'dust', amount: 0, color: LAYER_KINDS.dust.color.slice() }, puffs: [], version: 0, ms: 0, stepMs: 0, gustMs: 0, lifted: 0, tier: w.dustLayerTier ?? 'medium', acc: 0 });
}

/** The scene's baked cover (what is far off, and everything that faces up outside the patches): { kind, amount 0..1, color }. */
export function setSettleCover(w, o = {}) {
  const L = layerOf(w);
  const K = LAYER_KINDS[o.kind ?? L.cover.kind] ?? LAYER_KINDS.dust;
  // (fromSnow: the cover the shared snow's on what stands out in it, sim/snow.js: render/dustLayer.js reads it)
  L.cover = { kind: o.kind ?? L.cover.kind, amount: clamp(o.amount ?? L.cover.amount, 0, 1), color: (o.color ?? K.color).slice(), fromSnow: !!(o.fromSnow ?? L.cover.fromSnow) };
  L.version++;
  return L.cover;
}

function tierOf(w) {
  return DUST_LAYER_TIERS[w.dustLayerTier ?? 'medium'] ?? DUST_LAYER_TIERS.medium;
}

/** Is the voxel (x, y, z) solid (not air, not liquid)? */
function solid(w, x, y, z) {
  if (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) return false;
  const i = w.idx(x, y, z);
  return w.mat[i] !== 0 && !(w.flags[i] & F_LIQUID);
}

/** Small value noise (0..1) for the layer's own unevenness. */
function vn(x, z, s) {
  const H = (i, k) => {
    let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x), k = Math.floor(z);
  const fx = x - i, fz = z - k;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  return (H(i, k) * (1 - ux) + H(i + 1, k) * ux) * (1 - uz) + (H(i, k + 1) * (1 - ux) + H(i + 1, k + 1) * ux) * uz;
}

/**
 * The surface a patch lies on: per cell the top of the highest solid voxel between y0 and y1 with
 * air over it (NaN: none), whether the sky is over it, how sheltered it is (walls round it: the
 * corners hold more).
 */
function layout(w, P) {
  const { nx, nz, cell } = P;
  const h = w.h;
  const n = nx * nz;
  P.base = new Float32Array(n).fill(NaN);
  P.open = new Uint8Array(n);
  P.still = new Float32Array(n);
  const ylo = Math.max(0, Math.floor((P.y0 - 1e-6) / h) - 1), yhi = Math.min(w.ny - 1, Math.floor(P.y1 / h));
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = P.x0 + (i + 0.5) * cell, z = P.z0 + (j + 0.5) * cell;
      const cx = Math.floor(x / h), cz = Math.floor(z / h);
      if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
      let top = -1;
      for (let y = yhi; y >= ylo; y--)
        if (solid(w, cx, y, cz)) {
          if (!solid(w, cx, y + 1, cz)) top = y;
          break;
        }
      if (top < 0) continue;
      const k = i + nx * j;
      P.base[k] = (top + 1) * h;
      // under the sky: nothing over it up to the world's top
      let open = 1;
      for (let y = top + 2; y < w.ny; y++)
        if (solid(w, cx, y, cz)) {
          open = 0;
          break;
        }
      P.open[k] = open;
      // walls round it at its height (within ~2 voxels): the dust lies thicker in the corners
      let walls = 0;
      const r = Math.max(1, Math.round(0.25 / h));
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        for (let s = 1; s <= r; s++)
          if (solid(w, cx + dx * s, top + 1, cz + dz * s)) {
            walls += 1 - (s - 1) / r;
            break;
          }
      P.still[k] = clamp((open ? 0.4 : 0.85) + 0.3 * walls, 0, 1.6);
    }
  P.geomV = w.geomVersion;
}

/** The thickness at (x, z) of a patch's old grid (bilinear, its own cells only). */
function sampleT(P, x, z) {
  const fx = (x - P.x0) / P.cell - 0.5, fz = (z - P.z0) / P.cell - 0.5;
  const i0 = clamp(Math.floor(fx), 0, P.nx - 1), j0 = clamp(Math.floor(fz), 0, P.nz - 1);
  const i1 = Math.min(P.nx - 1, i0 + 1), j1 = Math.min(P.nz - 1, j0 + 1);
  const ax = clamp(fx - i0, 0, 1), az = clamp(fz - j0, 0, 1);
  const t = P.t, n = P.nx;
  return (t[i0 + n * j0] * (1 - ax) + t[i1 + n * j0] * ax) * (1 - az) + (t[i0 + n * j1] * (1 - ax) + t[i1 + n * j1] * ax) * az;
}

/** A patch's grid at a cell size (the tier's), what lay on it kept (resampled). */
function grid(w, P, cell) {
  const sx = P.x1 - P.x0, sz = P.z1 - P.z0;
  const T = tierOf(w);
  // (no more cells than the tier lets a patch have: a big floor coarser)
  const c = Math.max(cell, Math.sqrt((sx * sz) / Math.max(1000, T.cells ?? 40000)));
  const old = P.t ? { x0: P.x0, z0: P.z0, nx: P.nx, nz: P.nz, cell: P.cell, t: P.t } : null;
  P.cell = c;
  P.nx = Math.max(1, Math.round(sx / c));
  P.nz = Math.max(1, Math.round(sz / c));
  P.cell = sx / P.nx;
  // (square cells: z in whole cells of x's size)
  P.nz = Math.max(1, Math.round(sz / P.cell));
  P.z1 = P.z0 + P.nz * P.cell;
  layout(w, P);
  const n = P.nx * P.nz;
  P.t = new Float32Array(n);
  P.add = new Float32Array(n);
  if (old) {
    for (let j = 0; j < P.nz; j++)
      for (let i = 0; i < P.nx; i++) {
        const k = i + P.nx * j;
        if (P.base[k] === P.base[k]) P.t[k] = sampleT(old, P.x0 + (i + 0.5) * P.cell, P.z0 + (j + 0.5) * P.cell);
      }
  }
  P.version = (P.version ?? 0) + 1;
  P.geomV = w.geomVersion;
}

/**
 * A patch of the layer over the tops in [o.min, o.max] (x, z: m) between heights o.y0 and o.y1,
 * o.mm thick where it is still (the corners more, under the sky less), its unevenness by o.seed.
 * o: { min, max, y0, y1, mm, kind, color, rate (mm a year it settles), under: [{ label, min, max }],
 * label }. → the patch.
 */
export function addDustCover(w, o = {}) {
  const L = layerOf(w);
  const kind = LAYER_KINDS[o.kind] ? o.kind : 'dust';
  const K = LAYER_KINDS[kind];
  const P = {
    label: o.label ?? kind, kind, color: (o.color ?? K.color).slice(), mm: o.mm ?? 1, rate: o.rate ?? 0.01, seed: o.seed ?? 7,
    x0: Math.min(o.min[0], o.max[0]), z0: Math.min(o.min[1], o.max[1]), x1: Math.max(o.min[0], o.max[0]), z1: Math.max(o.min[1], o.max[1]),
    y0: o.y0 ?? 0, y1: o.y1 ?? (w.ny ?? 10) * (w.h ?? 0.1), owner: o.owner ?? null,
    under: (o.under ?? []).map((u) => ({ label: u.label ?? 'something', x0: Math.min(u.min[0], u.max[0]), z0: Math.min(u.min[1], u.max[1]), x1: Math.max(u.min[0], u.max[0]), z1: Math.max(u.min[1], u.max[1]), found: false, share: 0 })),
    version: 0, lifted: 0, laid: 0, active: false,
  };
  grid(w, P, tierOf(w).cell);
  // laid: o.mm where it is still (the corners more), patchy at the scale of a hand and of a room
  for (let j = 0; j < P.nz; j++)
    for (let i = 0; i < P.nx; i++) {
      const k = i + P.nx * j;
      if (!(P.base[k] === P.base[k])) continue;
      const x = P.x0 + (i + 0.5) * P.cell, z = P.z0 + (j + 0.5) * P.cell;
      const n = 0.75 + 0.35 * vn(x * 1.3, z * 1.3, P.seed) + 0.15 * vn(x * 9, z * 9, P.seed + 1) - 0.12;
      P.t[k] = P.mm * P.still[k] * n;
    }
  L.patches.push(P);
  L.version++;
  return P;
}

/**
 * The models' covers laid once the world is whole (models/voxelizer.js queues them: w.dustCoversPending,
 * w.settleCover; a model built later would find the voxels of those after it missing). → the layer or null.
 */
export function layPending(w) {
  if (!w) return null;
  if (w.settleCover) {
    setSettleCover(w, w.settleCover);
    w.settleCover = null;
  }
  if (w.dustCoversPending?.length && w.idx) {
    const list = w.dustCoversPending;
    w.dustCoversPending = null;
    for (const o of list) addDustCover(w, o);
  }
  return w.dustLayer ?? null;
}

/** The quality tier (render/view.js setQuality): the patches' grids resampled to its cell. */
export function setDustLayerTier(w, level) {
  if (!w) return;
  w.dustLayerTier = level;
  const L = w.dustLayer;
  if (!L) return;
  L.tier = level;
  const T = tierOf(w);
  for (const P of L.patches) if (Math.abs(P.cell - T.cell) > 1e-6) grid(w, P, T.cell);
  L.version++;
}

/** The patch cell under (x, z) whose surface is within `dy` of y: its index, or -1. */
function cellAt(P, x, y, z, dy = 0.35) {
  const i = Math.floor((x - P.x0) / P.cell), j = Math.floor((z - P.z0) / P.cell);
  if (i < 0 || j < 0 || i >= P.nx || j >= P.nz) return -1;
  const k = i + P.nx * j;
  const b = P.base[k];
  if (!(b === b) || Math.abs(b - y) > dy) return -1;
  return k;
}

/** mm lying at (x, y, z) (the patch whose surface there is nearest y), 0 where there is none. */
export function layerAt(w, x, y, z) {
  for (const P of w.dustLayer?.patches ?? []) {
    const k = cellAt(P, x, y, z, 0.25);
    if (k >= 0) return P.t[k];
  }
  return 0;
}

/** The share of a patch's k-th hidden thing uncovered (its cells thinner than 0.7 of the opaque: half seen through). */
export function uncovered(P, k = 0) {
  const u = P.under[k];
  if (!u) return 0;
  const op = LAYER_KINDS[P.kind].opaque;
  const i0 = clamp(Math.floor((u.x0 - P.x0) / P.cell), 0, P.nx - 1), i1 = clamp(Math.ceil((u.x1 - P.x0) / P.cell) - 1, 0, P.nx - 1);
  const j0 = clamp(Math.floor((u.z0 - P.z0) / P.cell), 0, P.nz - 1), j1 = clamp(Math.ceil((u.z1 - P.z0) / P.cell) - 1, 0, P.nz - 1);
  let n = 0, c = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const q = i + P.nx * j;
      if (!(P.base[q] === P.base[q])) continue;
      n++;
      if (P.t[q] < op * 0.7) c++;
    }
  return n ? c / n : 0;
}

/* ------------------------------------------------------------------ moving it */

/** Lifted dust gathered by where it goes up (bins of ~0.5 m) and sent into the shared volume once per call. */
function liftBins() {
  return new Map();
}
function binAdd(bins, P, k, kg, vx, vz) {
  const i = k % P.nx, j = (k / P.nx) | 0;
  const x = P.x0 + (i + 0.5) * P.cell, z = P.z0 + (j + 0.5) * P.cell;
  const key = Math.floor(x * 2) * 7919 + Math.floor(z * 2);
  let b = bins.get(key);
  if (!b) bins.set(key, (b = { x: 0, y: 0, z: 0, kg: 0, vx: 0, vz: 0, P }));
  b.x += x * kg;
  b.y += P.base[k] * kg;
  b.z += z * kg;
  b.vx += vx * kg;
  b.vz += vz * kg;
  b.kg += kg;
}
/** The bins into the dust's volume (sim/groundDust.js) and as puffs for the particles (render/dustLayer.js). */
function binsOut(w, bins) {
  const L = w.dustLayer;
  for (const b of bins.values()) {
    if (!(b.kg > 0)) continue;
    const x = b.x / b.kg, y = b.y / b.kg, z = b.z / b.kg, vx = b.vx / b.kg, vz = b.vz / b.kg;
    raiseDust(w, [x, y + 0.08, z], b.kg, { color: b.P.color, v: [vx * 0.4, 0.25, vz * 0.4], r: 0.25 });
    if (L.puffs.length < PUFF_MAX) L.puffs.push({ p: [x, y + 0.02, z], v: [vx * 0.35, 0.15 + Math.min(0.4, Math.hypot(vx, vz) * 0.08), vz * 0.35], kg: b.kg, color: b.P.color, kind: b.P.kind });
    L.lifted += b.kg;
    b.P.lifted += b.kg;
  }
}

/**
 * Air blowing over cell k at u m/s (along (fx, fz), the way it goes over the surface) for dt s: what
 * moves of it (the excess over the lift speed; a film always stays), the fines to the bins, the rest
 * carried downstream (into P.add) and falling there: off an edge onto what is lower, against a step or
 * a wall it piles.
 */
function erode(P, K, k, u, fx, fz, dt, bins) {
  const t = P.t[k];
  if (t <= FILM || u <= K.lift) return 0;
  const rate = Math.min(8, 2.5 * (u / K.lift - 1));
  const mm = (t - FILM) * (1 - Math.exp(-rate * dt));
  if (!(mm > 0)) return 0;
  P.t[k] = t - mm;
  const area = P.cell * P.cell;
  const fines = K.fines * Math.min(2, u / K.lift / 2);
  const up = mm * Math.min(0.6, fines);
  binAdd(bins, P, k, (up / 1000) * K.bulk * area, fx * u, fz * u);
  // the rest carried along the surface and falling again
  const rest = mm - up;
  const fl = Math.hypot(fx, fz) || 1;
  const dist = Math.min(0.8, K.carry * (u / K.lift));
  const i = k % P.nx, j = (k / P.nx) | 0;
  const steps = Math.max(1, Math.round(dist / P.cell));
  let q = k;
  for (let s = 1; s <= steps; s++) {
    const ii = Math.round(i + (fx / fl) * s), jj = Math.round(j + (fz / fl) * s);
    if (ii < 0 || jj < 0 || ii >= P.nx || jj >= P.nz) {
      q = -1; // (off the patch: gone onto what is round it)
      break;
    }
    const nq = ii + P.nx * jj;
    const b = P.base[nq];
    if (!(b === b)) {
      q = -1; // (off an edge into what the patch does not hold)
      break;
    }
    if (b > P.base[q] + P.cell * 0.75) break; // (a step up, a wall: it piles against it)
    q = nq;
    if (b < P.base[k] - P.cell * 0.75) break; // (fell off an edge: it lies at its foot)
  }
  if (q >= 0) P.add[q] += rest;
  return mm;
}

/** P.add laid on (what was carried this step), the version on. */
function settleAdds(P) {
  const { t, add } = P;
  for (let k = 0; k < t.length; k++)
    if (add[k] !== 0) {
      t[k] += add[k];
      add[k] = 0;
    }
  P.version++;
}

/** A patch's cells in a box (x, z: m) → [i0, i1, j0, j1] or null. */
function boxOf(P, x0, z0, x1, z1) {
  const i0 = Math.max(0, Math.floor((x0 - P.x0) / P.cell)), i1 = Math.min(P.nx - 1, Math.floor((x1 - P.x0) / P.cell));
  const j0 = Math.max(0, Math.floor((z0 - P.z0) / P.cell)), j1 = Math.min(P.nz - 1, Math.floor((z1 - P.z0) / P.cell));
  return i0 > i1 || j0 > j1 ? null : [i0, i1, j0, j1];
}

/**
 * A jet of air over the layer: from p along dir (unit), speed m/s where it leaves (a radius r0 m),
 * slowing as a round jet does (u ∝ 6 r0 / x past six radii), spreading (its half width ~0.11 x);
 * reach m; for dt s. The player's breath (~8 m/s through the lips, r0 ~1.2 cm: it moves dust ~0.5 m
 * off), a fan, a door's draught. Webs in it sway (their air: sim/webs.js). → mm moved in all.
 */
export function gustDust(w, o) {
  const L = w?.dustLayer;
  const t0 = now();
  const p = o.p, d = o.dir, U0 = o.speed ?? 8, r0 = o.r0 ?? 0.012, reach = o.reach ?? Math.max(0.6, r0 * 6 * (U0 / 0.5)), dt = o.dt ?? 1 / 30;
  const dl = Math.hypot(d[0], d[1], d[2]) || 1;
  const dx = d[0] / dl, dy = d[1] / dl, dz = d[2] / dl;
  let moved = 0;
  if (L?.patches.length) {
    const bins = liftBins();
    const ex = p[0] + dx * reach, ez = p[2] + dz * reach;
    const wid = r0 + 0.11 * reach + 0.05;
    for (const P of L.patches) {
      const K = LAYER_KINDS[P.kind];
      const B = boxOf(P, Math.min(p[0], ex) - wid, Math.min(p[2], ez) - wid, Math.max(p[0], ex) + wid, Math.max(p[2], ez) + wid);
      if (!B) continue;
      let any = 0;
      for (let j = B[2]; j <= B[3]; j++)
        for (let i = B[0]; i <= B[1]; i++) {
          const k = i + P.nx * j;
          const b = P.base[k];
          if (!(b === b) || P.t[k] <= FILM) continue;
          const qx = P.x0 + (i + 0.5) * P.cell - p[0], qy = b + 0.01 - p[1], qz = P.z0 + (j + 0.5) * P.cell - p[2];
          const x = qx * dx + qy * dy + qz * dz;
          if (x <= 0 || x > reach) continue;
          const rx = qx - x * dx, ry = qy - x * dy, rz = qz - x * dz;
          const r2 = rx * rx + ry * ry + rz * rz;
          const bw = r0 + 0.11 * x;
          // the jet on the surface: its centre speed there, by how far off its axis; turned along the surface
          const u = U0 * Math.min(1, (6 * r0) / x) * Math.exp(-r2 / (bw * bw * 2));
          if (u <= K.lift) continue;
          // the way it goes over the surface: the jet's own, and outwards from where it strikes
          let fx = dx + (rx / (Math.sqrt(r2) + 1e-3)) * 0.6, fz = dz + (rz / (Math.sqrt(r2) + 1e-3)) * 0.6;
          const fl = Math.hypot(fx, fz) || 1;
          fx /= fl;
          fz /= fl;
          moved += erode(P, K, k, u, fx, fz, dt, bins);
          any++;
        }
      if (any) {
        settleAdds(P);
        P.active = true;
      }
    }
    binsOut(w, bins);
    L.gustMs = (L.gustMs ?? 0) * 0.8 + (now() - t0) * 0.2;
  }
  // the webs in it sway (their air, sim/webs.js: the hub's followed over a second)
  for (const web of w?.webs ?? []) {
    if (!web.ok || web.burnt) continue;
    const qx = web.p[0] - p[0], qy = web.p[1] - p[1], qz = web.p[2] - p[2];
    const x = qx * dx + qy * dy + qz * dz;
    if (x <= 0 || x > reach * 1.5) continue;
    const r2 = qx * qx + qy * qy + qz * qz - x * x;
    const bw = r0 + 0.11 * x + web.radius * 0.5;
    const u = U0 * Math.min(1, (6 * r0) / x) * Math.exp(-r2 / (bw * bw * 2));
    if (u < 0.05) continue;
    const a = (web.air ??= [0, 0, 0]);
    const k = Math.min(1, dt * 4);
    a[0] += (dx * u - a[0]) * k;
    a[1] += (dy * u - a[1]) * k;
    a[2] += (dz * u - a[2]) * k;
  }
  // light fresh snow lying (the shared snow, sim/snow.js) blown off too
  if (w?.snow?.depth && U0 > 2) blowSnowField(w.snow, p, [dx, dy, dz], U0, r0, reach, dt);
  return moved;
}

/** The jet over the shared snow's field: fresh light snow (≲ 200 kg/m³) thinned where it is fast enough. */
function blowSnowField(S, p, d, U0, r0, reach, dt) {
  const lift = LAYER_KINDS.snow.lift;
  const ex = p[0] + d[0] * reach, ez = p[2] + d[2] * reach;
  const wid = r0 + 0.11 * reach;
  const i0 = Math.max(0, Math.floor((Math.min(p[0], ex) - wid) / S.sh)), i1 = Math.min(S.sx - 1, Math.floor((Math.max(p[0], ex) + wid) / S.sh));
  const j0 = Math.max(0, Math.floor((Math.min(p[2], ez) - wid) / S.sh)), j1 = Math.min(S.sz - 1, Math.floor((Math.max(p[2], ez) + wid) / S.sh));
  let changed = false;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = i + S.sx * j;
      if (!(S.depth[k] > 0) || S.rho[k] > 200) continue;
      const qx = (i + 0.5) * S.sh - p[0], qy = S.base[k] + S.depth[k] - p[1], qz = (j + 0.5) * S.sh - p[2];
      const x = qx * d[0] + qy * d[1] + qz * d[2];
      if (x <= 0 || x > reach) continue;
      const r2 = qx * qx + qy * qy + qz * qz - x * x;
      const bw = r0 + 0.11 * x;
      const u = U0 * Math.min(1, (6 * r0) / x) * Math.exp(-r2 / (bw * bw * 2));
      if (u <= lift) continue;
      S.depth[k] *= Math.exp(-Math.min(8, 2.5 * (u / lift - 1)) * dt * 0.3);
      changed = true;
    }
  if (changed) S.version++;
}

/**
 * A blast's wind over the layer (sim/blast.js): outwards from p, its speed falling with the scaled
 * distance (~18 m/s a metre off a grenade, a few m/s at five), for the fraction of a second it lasts.
 */
export function blastDustLayer(w, p, E) {
  const L = w?.dustLayer;
  if (!L?.patches.length || !(E > 0)) return 0;
  const W = Math.cbrt(E / 4.184e6);
  const R = Math.min(40, 9 * W * 4);
  const bins = liftBins();
  let moved = 0;
  for (const P of L.patches) {
    const K = LAYER_KINDS[P.kind];
    const B = boxOf(P, p[0] - R, p[2] - R, p[0] + R, p[2] + R);
    if (!B) continue;
    for (let j = B[2]; j <= B[3]; j++)
      for (let i = B[0]; i <= B[1]; i++) {
        const k = i + P.nx * j;
        if (!(P.base[k] === P.base[k])) continue;
        const qx = P.x0 + (i + 0.5) * P.cell - p[0], qy = P.base[k] - p[1], qz = P.z0 + (j + 0.5) * P.cell - p[2];
        const r = Math.max(0.3, Math.hypot(qx, qy, qz));
        const u = Math.min(150, 25 * (W / 0.74) * Math.pow(r, -1.5) * 0.74 * 1.35);
        if (u <= K.lift) continue;
        const h = Math.hypot(qx, qz) || 1;
        moved += erode(P, K, k, u, qx / h, qz / h, 0.25, bins);
      }
    settleAdds(P);
    P.active = true;
  }
  binsOut(w, bins);
  return moved;
}

/**
 * A foot on the layer at (x, y, z) heading yaw, at speed m/s (sim/groundMarks.js footfall): the sole's
 * print pressed into it (thinner under it, pushed out round it), a puff of it at the feet, more running.
 */
export function stepOnDust(w, x, y, z, yaw = 0, speed = 1.4) {
  const L = w?.dustLayer;
  if (!L?.patches.length) return false;
  const c = Math.sin(yaw), s = Math.cos(yaw);
  let hit = false;
  const bins = liftBins();
  for (const P of L.patches) {
    if (cellAt(P, x, y, z, 0.3) < 0) continue;
    const K = LAYER_KINDS[P.kind];
    const B = boxOf(P, x - 0.2, z - 0.2, x + 0.2, z + 0.2);
    if (!B) continue;
    for (let j = B[2]; j <= B[3]; j++)
      for (let i = B[0]; i <= B[1]; i++) {
        const k = i + P.nx * j;
        if (!(P.base[k] === P.base[k]) || Math.abs(P.base[k] - y) > 0.3) continue;
        const qx = P.x0 + (i + 0.5) * P.cell - x, qz = P.z0 + (j + 0.5) * P.cell - z;
        // in the sole's frame: along the foot, across it
        const a = qx * c + qz * s, b = qx * s - qz * c;
        const e = (a / 0.14) ** 2 + (b / 0.055) ** 2;
        if (e < 1) {
          const t = P.t[k];
          const m = t * 0.6;
          P.t[k] = t - m;
          // pushed out to the print's rim, a share lifted (more running)
          const up = m * clamp(0.03 + 0.05 * (speed - 1.5), 0.02, 0.25);
          binAdd(bins, P, k, (up / 1000) * K.bulk * P.cell * P.cell, qx * 2, qz * 2);
          const ri = Math.round(i + (qx / (Math.hypot(qx, qz) + 1e-3)) * (0.08 / P.cell)), rj = Math.round(j + (qz / (Math.hypot(qx, qz) + 1e-3)) * (0.08 / P.cell));
          if (ri >= 0 && rj >= 0 && ri < P.nx && rj < P.nz && P.base[ri + P.nx * rj] === P.base[ri + P.nx * rj]) P.add[ri + P.nx * rj] += m - up;
          hit = true;
        }
      }
    if (hit) {
      settleAdds(P);
      P.active = true;
    }
  }
  if (hit) binsOut(w, bins);
  return hit;
}

/**
 * A hand or a cloth wiped over the layer from p along dir (o: { r m its half width, len m the stroke,
 * cloth: takes more of it }): most of it pushed ahead into a ridge at the stroke's end, a little lifted,
 * some on the hand. → mm taken off.
 */
export function wipeDust(w, p, dir, o = {}) {
  const L = w?.dustLayer;
  if (!L?.patches.length) return 0;
  const r = o.r ?? 0.07, len = o.len ?? 0.3;
  const dl = Math.hypot(dir[0], dir[2]) || 1;
  const fx = dir[0] / dl, fz = dir[2] / dl;
  const ex = p[0] + fx * len, ez = p[2] + fz * len;
  let took = 0;
  const bins = liftBins();
  for (const P of L.patches) {
    const K = LAYER_KINDS[P.kind];
    const B = boxOf(P, Math.min(p[0], ex) - r, Math.min(p[2], ez) - r, Math.max(p[0], ex) + r, Math.max(p[2], ez) + r);
    if (!B) continue;
    let any = false;
    // the stroke's end: where what it pushes ends up
    const endK = cellAt(P, ex, p[1], ez, 0.2);
    for (let j = B[2]; j <= B[3]; j++)
      for (let i = B[0]; i <= B[1]; i++) {
        const k = i + P.nx * j;
        if (!(P.base[k] === P.base[k]) || Math.abs(P.base[k] - p[1]) > 0.15) continue;
        const qx = P.x0 + (i + 0.5) * P.cell - p[0], qz = P.z0 + (j + 0.5) * P.cell - p[2];
        const a = clamp(qx * fx + qz * fz, 0, len);
        const d = Math.hypot(qx - a * fx, qz - a * fz);
        if (d > r) continue;
        const m = Math.max(0, P.t[k] - FILM) * (o.cloth ? 0.98 : 0.9) * (1 - (d / r) ** 4);
        if (!(m > 0)) continue;
        P.t[k] -= m;
        took += m;
        const up = m * 0.1;
        binAdd(bins, P, k, (up / 1000) * K.bulk * P.cell * P.cell, fx * 0.8, fz * 0.8);
        if (endK >= 0) P.add[endK] += (m - up) * (o.cloth ? 0.3 : 0.6);
        any = true;
      }
    if (any) {
      // the ridge: what was pushed spread over the end's cells a little
      settleAdds(P);
      P.active = true;
    }
  }
  binsOut(w, bins);
  return took;
}

/**
 * Dust settling out of the air onto the layer (sim/groundDust.js, where it lays it on the ground):
 * mm onto the cells in the square of half side `half` round (x, z) whose surface is near y.
 */
export function depositLayer(w, x, y, z, mm, half = 0.3) {
  const L = w?.dustLayer;
  if (!L?.patches.length || !(mm > 0)) return;
  for (const P of L.patches) {
    const B = boxOf(P, x - half, z - half, x + half, z + half);
    if (!B) continue;
    let any = false;
    for (let j = B[2]; j <= B[3]; j++)
      for (let i = B[0]; i <= B[1]; i++) {
        const k = i + P.nx * j;
        const b = P.base[k];
        if (!(b === b) || Math.abs(b - y) > half + 0.6) continue;
        P.t[k] += mm * (P.still[k] > 1 ? 1.15 : 1);
        any = true;
      }
    if (any) {
      P.laid += mm;
      P.versionLaid = (P.versionLaid ?? 0) + 1;
      // (thin settling redrawn a few times a second, not each time)
      if (P.versionLaid % 4 === 0) P.version++;
    }
  }
}

/**
 * Where a ray from o along d (unit) first meets a patch's surface within reach m: { patch, k, p } or
 * null (marched at a quarter cell; the surface is its cells' tops plus what lies on them).
 */
export function dustRay(w, o, d, reach = 1.2) {
  const L = w?.dustLayer;
  if (!L?.patches.length) return null;
  let best = null;
  for (const P of L.patches) {
    const st = P.cell * 0.4;
    for (let s = 0; s <= reach; s += st) {
      const x = o[0] + d[0] * s, y = o[1] + d[1] * s, z = o[2] + d[2] * s;
      const i = Math.floor((x - P.x0) / P.cell), j = Math.floor((z - P.z0) / P.cell);
      if (i < 0 || j < 0 || i >= P.nx || j >= P.nz) continue;
      const k = i + P.nx * j;
      const b = P.base[k];
      if (!(b === b)) continue;
      if (y <= b + P.t[k] / 1000 + 0.004 && y > b - 0.2) {
        if (!best || s < best.s) best = { patch: P, k, p: [x, b, z], s };
        break;
      }
    }
  }
  return best;
}

/* ------------------------------------------------------------------ each step */

const AIR = {}, AIR2 = {};
/**
 * Each step (sim/simulation.js): at the tier's rate, per patch: what settles (its rate, the stiller
 * the more), the wind and the draughts over it (sim/wind.js windAt: the weather's under the sky, the
 * air grid's where it runs), the rain washing what is under the sky, snow melting in warm air and
 * falling on what is open, what slides off a pile too steep; what was hidden found as it is uncovered.
 */
export function stepDustLayer(sim, dt) {
  const w = sim.world ?? sim;
  const L = layPending(w);
  if (!L?.patches.length) return;
  const T = tierOf(w);
  L.acc += dt;
  const step = 1 / (T.hz ?? 10);
  if (L.acc < step) return;
  const h = Math.min(L.acc, 0.5);
  L.acc = 0;
  const t0 = now();
  const W = sim.weather ?? {};
  const rain = Math.max(0, W.rain ?? 0);
  const amb = W.ambient ?? 15;
  const bins = liftBins();
  for (const P of L.patches) {
    if (P.geomV !== w.geomVersion) {
      // what it lay on changed (a blast, a wall built): laid out again, what lay where nothing is now gone
      const old = P.t;
      layout(w, P);
      for (let k = 0; k < old.length; k++) if (!(P.base[k] === P.base[k])) old[k] = 0;
    }
    const K = LAYER_KINDS[P.kind];
    const n = P.t.length;
    let changed = false;
    // settling: mm a year (centuries of it are its laid thickness), the stiller the more (laid every few seconds)
    P._settleS = (P._settleS ?? 0) + h;
    let settle = 0;
    if (P._settleS >= 5) {
      settle = (P.rate / 3.156e7) * P._settleS;
      P._settleS = 0;
    }
    // the air over it: sampled at a few points (a draught through a door, the wind under the sky)
    const g = (P._air ??= { n: 3, u: new Float32Array(9), x: new Float32Array(9), z: new Float32Array(9), at: -1 });
    let umax = 0;
    if ((P._airT = (P._airT ?? 0) - h) <= 0) {
      P._airT = 0.5;
      for (let b = 0; b < 3; b++)
        for (let a = 0; a < 3; a++) {
          const x = P.x0 + ((a + 0.5) / 3) * (P.x1 - P.x0), z = P.z0 + ((b + 0.5) / 3) * (P.z1 - P.z0);
          const k = Math.min(n - 1, Math.floor(((a + 0.5) / 3) * P.nx) + P.nx * Math.floor(((b + 0.5) / 3) * P.nz));
          const y = (P.base[k] === P.base[k] ? P.base[k] : P.y0) + 0.05;
          const S = sim.world ? sim : { world: w, weather: W };
          windAt(S, x, y, z, AIR, { above: 0.05, gusts: true });
          let vx = AIR.vx, vz = AIR.vz;
          // (under the sky the weather's wind at least: the air's grid asleep near the ground, or not run)
          if (P.open[k]) {
            windAt(S, x, y, z, AIR2, { above: 0.05, gusts: true, air: false });
            if (Math.hypot(AIR2.vx, AIR2.vz) > Math.hypot(vx, vz)) (vx = AIR2.vx), (vz = AIR2.vz);
          }
          const sp = Math.hypot(vx, vz);
          // (a centimetre or two over the surface: the profile's share of the 2 m wind, a little less)
          g.u[a + 3 * b] = sp * 0.7;
          g.x[a + 3 * b] = sp > 1e-4 ? vx / sp : 0;
          g.z[a + 3 * b] = sp > 1e-4 ? vz / sp : 0;
        }
    }
    for (let k = 0; k < 9; k++) umax = Math.max(umax, g.u[k]);
    const windy = umax > K.lift * 0.9;
    const wet = rain > 0.05 && !(P.kind === 'snow' && amb < 0.5);
    const snowing = P.kind === 'snow' && rain > 0.05 && amb < 0.5;
    const melting = P.kind === 'snow' && amb > 0.5;
    if (settle > 0 || windy || wet || snowing || melting) {
      for (let j = 0; j < P.nz; j++) {
        const bz = Math.min(2, Math.floor((j / P.nz) * 3));
        for (let i = 0; i < P.nx; i++) {
          const k = i + P.nx * j;
          if (!(P.base[k] === P.base[k])) continue;
          let t = P.t[k] + settle * P.still[k];
          if (P.open[k]) {
            // rain under the sky: washes it off (mm/h × the kind's)
            if (wet) t = Math.max(0, t - K.wash * (rain / 10) * 0.03 * h * (P.kind === 'snow' ? 3 : 1));
            // snow on it: ~10 mm of snow a mm of water
            if (snowing) t += (rain / 3600) * 10 * h;
          }
          if (melting) t = Math.max(0, t - ((amb - 0.5) / K.melt) * h * (P.open[k] ? 1 : 0.4));
          P.t[k] = t;
          if (windy) {
            const bx = Math.min(2, Math.floor((i / P.nx) * 3));
            const s = bx + 3 * bz;
            // (sheltered in a corner: the air over it slower)
            const u = g.u[s] / Math.max(0.6, P.still[k]);
            if (u > K.lift) erode(P, K, k, u, g.x[s], g.z[s], h, bins);
          }
        }
      }
      changed = true;
    }
    // what was moved this last second slides where it piles too steep (each step while it is active)
    if (P.active) {
      if (slide(P, K)) changed = true;
      else P.active = false;
    }
    if (changed) settleAdds(P);
    // what lies under it, found when it shows
    for (let u = 0; u < P.under.length; u++) {
      const U = P.under[u];
      U.share = uncovered(P, u);
      if (!U.found && U.share > 0.45) {
        U.found = true;
        w.events?.push({ type: 'dustRevealed', name: U.label, pos: [(U.x0 + U.x1) / 2, P.y1, (U.z0 + U.z1) / 2], time: w.time ?? 0 });
      }
    }
  }
  binsOut(w, bins);
  L.stepMs = L.stepMs * 0.9 + (now() - t0) * 0.1;
}

/** One pass of sliding: a cell more than the repose's rise over a neighbour on the same surface sheds the excess to it. → any moved. */
function slide(P, K) {
  const lim = Math.tan((K.repose * Math.PI) / 180) * P.cell * 1000; // mm of rise a cell
  const { nx, nz, t, base, add } = P;
  let moved = false;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = i + nx * j;
      const b = base[k];
      if (!(b === b) || t[k] < lim * 0.5) continue;
      for (const q of [i + 1 < nx ? k + 1 : -1, j + 1 < nz ? k + nx : -1]) {
        if (q < 0 || base[q] !== b) continue;
        const dlt = t[k] - t[q];
        if (Math.abs(dlt) <= lim) continue;
        const m = (Math.abs(dlt) - lim) * 0.25;
        if (dlt > 0) (add[k] -= m), (add[q] += m);
        else (add[q] -= m), (add[k] += m);
        moved = true;
      }
    }
  return moved;
}

/** { patches, cells (with something on them), mm (mean), kg, lifted (kg ever), stepMs, gustMs }. */
export function dustLayerStats(w) {
  const L = w?.dustLayer;
  if (!L) return { patches: 0, cells: 0, mm: 0, kg: 0, lifted: 0, stepMs: 0, gustMs: 0 };
  let cells = 0, mm = 0, kg = 0;
  for (const P of L.patches) {
    const K = LAYER_KINDS[P.kind];
    for (let k = 0; k < P.t.length; k++)
      if (P.base[k] === P.base[k]) {
        cells++;
        mm += P.t[k];
        kg += (P.t[k] / 1000) * K.bulk * P.cell * P.cell;
      }
  }
  return { patches: L.patches.length, cells, mm: cells ? mm / cells : 0, kg, lifted: L.lifted, stepMs: L.stepMs, gustMs: L.gustMs ?? 0 };
}

/** The mean cover (0..1, as the baked mask has it) of a patch: what its area shows from afar. */
export function patchCover(P) {
  const op = LAYER_KINDS[P.kind].opaque;
  let n = 0, s = 0;
  const stride = Math.max(1, Math.floor(P.t.length / 400));
  for (let k = 0; k < P.t.length; k += stride)
    if (P.base[k] === P.base[k]) {
      n++;
      s += 1 - Math.exp(-P.t[k] / op);
    }
  return n ? s / n : 0;
}
