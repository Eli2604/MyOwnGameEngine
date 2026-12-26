import { MATERIALS } from '../sim/materials.js';
import HORIZON from '../files/rules/horizon.json' with { type: 'json' };

/**
 * The land to the horizon (FEAT-335, the AAA roadmap's A11): a ring of terrain round a scene's box, from its edge out
 * to the haze, that carries the land on as it is at the edge (its heights along it, its relief) instead of the flat
 * plane at one level it was (render/edgeGround.js edgeRing). Plain numbers (no three.js): render/view.js layGround
 * makes the mesh, a node test checks it. Its numbers: src/files/rules/horizon.json farLand.
 *
 *   edgeLoop(world)               the ground's top (m) at every column round the box's edge, as one loop (gaps
 *                                 filled from their neighbours), and that loop smoothed: { raw, smooth, n, at(x, z) }
 *   farLand(world, tier, opts)    the ring: { pos: [x, y, z, ...] (the world's frame), idx, rows, loop (points
 *                                 round), reach (m), heightAt(x, z), tris } or null (no ground along the edge)
 *   farLandCost(tier)             its triangles at a tier (the same for every box)
 *   smoothLoop(values, r)         a closed loop's running mean over 2r + 1 entries
 *
 * The ring's first row lies on the box's edge (each point at the ground's top there, a hair under it: no step), the
 * rows spaced out wider and wider to `reach`; its corners round arcs. Out from the edge the heights hold for `hold` m,
 * then ease to the edge's smoothed line and the land's own relief grows in (two noises, their size the world's own
 * relief's: a flat field stays nearly flat, hills roll on as hills), never higher than the box's top. Every point is
 * outside the box or on its edge: it never covers the place you play in. The ring is built once with the world (no
 * level of detail switched as you move: nothing pops); a tier changes only its density, never where it ends.
 */
export const FAR_LAND = HORIZON.farLand;

/** The tier's numbers (an unknown tier: medium's). */
export const farTier = (tier) => FAR_LAND.tiers[tier] ?? FAR_LAND.tiers.medium;

/** A closed loop's running mean: entry i the mean of values[i − r … i + r], the indices wrapped round. */
export function smoothLoop(values, r) {
  const n = values.length;
  if (!n) return [];
  if (r <= 0) return values.slice();
  if (2 * r + 1 >= n) {
    let s = 0;
    for (const v of values) s += v;
    return new Array(n).fill(s / n);
  }
  const out = new Array(n);
  let sum = 0;
  for (let k = -r; k <= r; k++) sum += values[((k % n) + n) % n];
  for (let i = 0; i < n; i++) {
    out[i] = sum / (2 * r + 1);
    sum += values[(i + r + 1) % n] - values[(((i - r) % n) + n) % n];
  }
  return out;
}

const GROUND = new Set(FAR_LAND.ground);
/** The column's ground top (m): its highest voxel of a ground's stuff (rules' ground: a tree's, a wall's, a roof's voxels over it passed through); null: none, or water over it. */
function groundTop(world, cx, cz) {
  const { nx, ny, mat, h } = world;
  for (let y = ny - 1; y >= 0; y--) {
    const m = mat[cx + nx * (y + ny * cz)];
    if (!m) continue;
    const M = MATERIALS[m];
    if (!M || M.fluidity >= 0.5) return null;
    if (GROUND.has(M.name)) return (y + 1) * h;
  }
  return null;
}

/**
 * The ground's top at every column round the box's edge as one loop (counter-clockwise seen from above: along z = 0
 * to +x, x = W to +z, z = D to −x, x = 0 to −z), and `at(x, z)`: the loop's value at the edge point nearest (x, z)
 * (interpolated between columns), raw or smoothed.
 */
export function edgeLoop(world, smoothM = FAR_LAND.smooth) {
  const { nx, nz, h } = world;
  const n = 2 * (nx + nz);
  const raw = new Array(n).fill(null);
  for (let cx = 0; cx < nx; cx++) {
    raw[cx] = groundTop(world, cx, 0);
    raw[nx + nz + (nx - 1 - cx)] = groundTop(world, cx, nz - 1);
  }
  for (let cz = 0; cz < nz; cz++) {
    raw[nx + cz] = groundTop(world, nx - 1, cz);
    raw[2 * nx + nz + (nz - 1 - cz)] = groundTop(world, 0, cz);
  }
  const have = raw.filter((v) => v != null);
  if (have.length < n * 0.6) return null;
  // (gaps, water at the edge: from the last ground before them, round the loop)
  let k0 = raw.findIndex((v) => v != null);
  let last = raw[k0];
  for (let j = 1; j <= n; j++) {
    const i = (k0 + j) % n;
    if (raw[i] == null) raw[i] = last;
    else last = raw[i];
  }
  const smooth = smoothLoop(raw, Math.max(1, Math.round(smoothM / h)));
  const W = nx * h, D = nz * h;
  // the loop's (fractional) index of the edge point nearest (x, z)
  const indexAt = (x, z) => {
    const px = Math.max(0, Math.min(W, x)), pz = Math.max(0, Math.min(D, z));
    const fx = Math.max(0, Math.min(nx - 1, px / h - 0.5)), fz = Math.max(0, Math.min(nz - 1, pz / h - 0.5));
    // (the side whose line is nearest; a corner's region: by the angle round the corner)
    const dz0 = pz, dx1 = W - px, dz1 = D - pz, dx0 = px;
    const m = Math.min(dz0, dx1, dz1, dx0);
    if (m === dz0) return fx;
    if (m === dx1) return nx + fz;
    if (m === dz1) return nx + nz + (nx - 1 - fx);
    return 2 * nx + nz + (nz - 1 - fz);
  };
  const lerpAt = (arr, f) => {
    const i = Math.floor(f), t = f - i;
    return arr[((i % n) + n) % n] * (1 - t) + arr[(((i + 1) % n) + n) % n] * t;
  };
  return { raw, smooth, n, indexAt, at: (x, z, which = 'raw') => lerpAt(which === 'raw' ? raw : smooth, indexAt(x, z)) };
}

const hash = (a, b) => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
function vnoise(a, b) {
  const ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib;
  const ua = fa * fa * (3 - 2 * fa), ub = fb * fb * (3 - 2 * fb);
  const p = hash(ia, ib), q = hash(ia + 1, ib), r = hash(ia, ib + 1), t = hash(ia + 1, ib + 1);
  return p + (q - p) * ua + (r - p) * ub + (p - q - r + t) * ua * ub;
}
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The world's own relief (m): the standard deviation of its ground's tops over a coarse grid of its columns. */
export function worldRelief(world) {
  const { nx, nz } = world;
  const step = Math.max(1, Math.round(Math.max(nx, nz) / 48));
  let s = 0, s2 = 0, n = 0;
  for (let cz = 0; cz < nz; cz += step)
    for (let cx = 0; cx < nx; cx += step) {
      const y = groundTop(world, cx, cz);
      if (y == null) continue;
      s += y;
      s2 += y * y;
      n++;
    }
  return n ? Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) : 0;
}

/** The ring's rows' distances out from the edge (m): the first on it, the last at reach. */
export function farRows(rows, reach, spacing = FAR_LAND.spacing) {
  return Array.from({ length: rows }, (_, k) => reach * (k / (rows - 1)) ** spacing);
}

/** The points round the box's edge the ring's rows are laid from: { x, z, nx, nz } (the outward normal; a corner several, its arc). */
export function farLoop(W, D, side, corner) {
  const sides = [
    { a: [0, 0], b: [W, 0], th: -Math.PI / 2 },
    { a: [W, 0], b: [W, D], th: 0 },
    { a: [W, D], b: [0, D], th: Math.PI / 2 },
    { a: [0, D], b: [0, 0], th: Math.PI },
  ];
  const out = [];
  for (const S of sides) {
    // (the corner at its start: the normal turning from the side before's to this side's)
    for (let c = 0; c <= corner; c++) {
      const th = S.th - Math.PI / 2 + (Math.PI / 2) * (corner ? c / corner : 1);
      out.push({ x: S.a[0], z: S.a[1], nx: Math.cos(th), nz: Math.sin(th) });
    }
    for (let t = 1; t < side; t++) {
      const f = t / side;
      out.push({ x: S.a[0] + (S.b[0] - S.a[0]) * f, z: S.a[1] + (S.b[1] - S.a[1]) * f, nx: Math.cos(S.th), nz: Math.sin(S.th) });
    }
  }
  return out;
}

/** The ring's triangles at a tier. */
export function farLandCost(tier) {
  const T = farTier(tier);
  const P = 4 * (T.corner + 1) + 4 * (T.side - 1);
  return { tris: 2 * P * (T.rows - 1), verts: P * T.rows };
}

/**
 * The ring round the box (see the top of this file). opts: { snow (m lying along the edge: the land raised by it),
 * diag (the box's diagonal, m; by default its size's) }.
 */
export function farLand(world, tier = 'medium', { snow = 0, diag = null } = {}) {
  const { nx, nz, h } = world;
  if (!nx || !nz || !world.mat) return null;
  const E = edgeLoop(world);
  if (!E) return null;
  const F = FAR_LAND, T = farTier(tier);
  const W = nx * h, D = nz * h;
  const top = (world.size?.[1] ?? world.ny * h) - F.topMargin;
  const reach = Math.max(F.minReach, (diag ?? Math.hypot(W, world.ny * h, D)) * F.reach);
  const amp = Math.max(F.ampMin, Math.min(F.ampMax, worldRelief(world) * F.amp));
  const [w0, w1] = F.wave;
  // the height at (x, z), d m out from the edge
  const heightOf = (x, z, d) => {
    const e0 = E.at(x, z, 'raw'), eS = E.at(x, z, 'smooth');
    const base = e0 + (eS - e0) * smoothstep(F.hold, F.hold + F.settle, d);
    const rel = (vnoise(x / w0, z / w0) * 0.65 + vnoise(x / w1 + 5.3, z / w1 - 2.1) * 0.35 - 0.5) * 2 * amp;
    let y = base + snow + rel * smoothstep(F.hold, F.hold + F.grow, d) - F.under;
    // (eased under the box's top over its last knee m: a hill rounds off below it, never a flat cut at it)
    if (y > top - F.knee && y > base + snow - F.under) y = Math.max(base + snow - F.under, top - F.knee * Math.exp(-(y - (top - F.knee)) / F.knee));
    return Math.min(top, y);
  };
  const heightAt = (x, z) => {
    const d = Math.hypot(Math.max(0, -x, x - W), Math.max(0, -z, z - D));
    return heightOf(x, z, d);
  };
  const loop = farLoop(W, D, T.side, T.corner);
  const rows = farRows(T.rows, reach);
  const pos = [];
  for (const P of loop)
    for (const d of rows) {
      const x = P.x + P.nx * d, z = P.z + P.nz * d;
      // (on the edge itself the loop's own column, not the nearest side's by a corner's arc)
      pos.push(x, d === 0 ? heightOf(P.x, P.z, 0) : heightOf(x, z, d), z);
    }
  const R = rows.length, L = loop.length, idx = [];
  // (each quad between two points round and two rows out, wound to face up: the loop runs +x along z = 0, the
  // rows out to −z there, so (a, b, a + 1) has its normal's y = dx·d > 0)
  for (let i = 0; i < L; i++) {
    const j = (i + 1) % L;
    for (let r = 0; r < R - 1; r++) {
      const a = i * R + r, b = j * R + r;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { pos, idx, rows, loop: L, reach, amp, heightAt, edge: E, tris: idx.length / 3 };
}
