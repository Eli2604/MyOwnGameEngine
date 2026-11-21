/**
 * A climbable rock face (docs/plans/PLAN1.md 5): a signed distance field (SDF) built from a base slab of
 * rock leaning at an angle (`lean`: 0 a vertical cliff, + an overhang, - a slab) with features
 * on its face: jugs (round lips), crimps (thin edges), foot ledges, pockets (holes), slopers
 * (round bulges), cracks (slots) and a fine roughness.
 *
 * It is voxelised coarsely for the simulation (a custom shape: collision, fire, paths) and its
 * holds are found from the SDF (`extractHolds`): what a hand or foot can use, each with where it
 * is, which way it holds (its normal: the force it can give), what kind it is and how good.
 * The climber (ai/climb.js) works in the rock's own frame.
 *
 * Local frame: x across the face, y up, the face looking along +z; the foot of the face at the
 * origin. The face plane: z = y·tan(lean). N (its outward normal) = (0, -sin lean, cos lean),
 * U (up along it) = (0, cos lean, sin lean).
 */
export const ROCK_KINDS = {
  cliff: { lean: 0, label: 'Cliff (vertical)' },
  slab: { lean: -40, label: 'Slab (leaning back)' },
  overhang: { lean: 25, label: 'Overhang (leaning out)' },
  boulder: { lean: 10, label: 'Boulder (a little steep)' },
};
/** The mix of features per grade: weights of jug, crimp, ledge, pocket, sloper, crack. */
export const GRADES = {
  easy: { jug: 6, crimp: 1, ledge: 3, pocket: 1, sloper: 1, crack: 0.5 },
  medium: { jug: 3, crimp: 3, ledge: 2, pocket: 2, sloper: 2, crack: 1 },
  hard: { jug: 1, crimp: 5, ledge: 1, pocket: 3, sloper: 3, crack: 1 },
};

export default {
  label: 'Climbing rock (a face with holds)',
  params: {
    kind: { value: 'cliff', options: Object.keys(ROCK_KINDS), label: 'Kind (cliff, slab, overhang, boulder)' },
    width: { value: 4, min: 1.5, max: 12, step: 0.5, label: 'Width (m)' },
    height: { value: 6, min: 2, max: 20, step: 0.5, label: 'Height (m)' },
    lean: { value: null, min: -60, max: 50, step: 1, label: 'Lean (°; + overhangs; empty: the kind’s)' },
    grade: { value: 'medium', options: Object.keys(GRADES), label: 'Grade (the holds: easy jugs … hard crimps and slopers)' },
    depth: { value: null, min: 0.8, max: 20, step: 0.5, label: 'Depth (m: how far back its top goes; empty: from its height)' },
    spacing: { value: 0.38, min: 0.2, max: 0.8, step: 0.02, label: 'Spacing of the holds (m)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Variation' },
    topRope: { value: 'none', options: ['none', 'top rope'], label: 'A top rope over each lane (a climber is tied in: a fall is caught, ai/topRope.js)' },
  },
  build(p) {
    const spec = rockSpec(p);
    const sdf = rockSDF(spec);
    const b = rockBounds(spec);
    return {
      // (simulated as stone voxels; drawn as its fine mesh: render/climbRock.js)
      prims: [{ shape: 'custom', bounds: b, test: (x, y, z) => sdf(x, y, z) <= 0, material: 'stone', anchored: true, hidden: true, color: [0.52, 0.5, 0.47], variation: 0.08 }],
      climbRocks: [{ spec }],
    };
  },
};

/** A small seeded random (mulberry32). */
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The face's frame for a lean (radians). */
export function faceFrame(lean) {
  return { N: [0, -Math.sin(lean), Math.cos(lean)], U: [0, Math.cos(lean), Math.sin(lean)], t: Math.tan(lean) };
}
/** The point on the face plane at (u across, v up): v is the height y. */
export const facePoint = (F, u, v) => [u, v, v * F.t];

/**
 * The rock's spec: its size, lean, depth and its features (placed on rows up the face, with a
 * random spread). Each feature: { type, u, v, size } (u across, v the height).
 */
export function rockSpec(p = {}) {
  const kind = ROCK_KINDS[p.kind] ? p.kind : 'cliff';
  const leanDeg = p.lean ?? ROCK_KINDS[kind].lean;
  const w = p.width ?? 4;
  const h = p.height ?? 6;
  const grade = GRADES[p.grade] ? p.grade : 'medium';
  const sp = p.spacing ?? 0.38;
  const R = rng(p.seed ?? 1);
  const mix = Object.entries(GRADES[grade]);
  const tot = mix.reduce((s, [, k]) => s + k, 0);
  const pick = () => {
    let r = R() * tot;
    for (const [t, k] of mix) if ((r -= k) <= 0) return t;
    return mix[0][0];
  };
  const features = p.features ? p.features.map((f) => ({ ...f })) : [];
  if (!p.features)
    for (let v = 0.25; v < h - 0.15; v += sp * (0.8 + 0.4 * R())) {
      for (let u = -w / 2 + 0.2 + R() * sp; u < w / 2 - 0.2; u += sp * (0.9 + 0.6 * R())) {
        // (the low rows: ledges for the feet more often)
        const type = v < 0.9 && R() < 0.35 ? 'ledge' : pick();
        features.push({ type, u: +u.toFixed(3), v: +(v + (R() - 0.5) * sp * 0.4).toFixed(3), size: 0.8 + 0.4 * R() });
      }
    }
  return { kind, lean: (leanDeg * Math.PI) / 180, w, h, depth: p.depth ?? Math.max(0.8, h * 0.25 + Math.abs(Math.tan((leanDeg * Math.PI) / 180)) * h * 0.5), grade, seed: p.seed ?? 1, rough: p.rough ?? 0.003, features, topRope: p.topRope === 'top rope' || p.topRope === true };
}

/** The bounds of the rock (local), for the voxelizer. */
export function rockBounds(S) {
  const t = Math.tan(S.lean);
  const zs = [0, S.h * t, -S.depth, S.h * t - S.depth].map((z) => z);
  return [
    [-S.w / 2 - 0.05, -0.05, Math.min(...zs) - 0.1],
    [S.w / 2 + 0.05, S.h + 0.05, Math.max(...zs) + 0.25],
  ];
}

const smin = (a, b, k) => {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
};
const smax = (a, b, k) => -smin(-a, -b, k);
/** Distance to a segment-capsule (a, b, r). */
function capsule(x, y, z, a, b, r) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - r;
}
/** Distance to a box (centre c, axes X U N, half sizes hx hu hn), rounded by rr. */
function obox(x, y, z, c, U, N, hx, hu, hn, rr = 0) {
  const dx = x - c[0], dy = y - c[1], dz = z - c[2];
  const qx = Math.abs(dx) - hx + rr;
  const qu = Math.abs(dx * 0 + dy * U[1] + dz * U[2]) - hu + rr;
  const qn = Math.abs(dy * N[1] + dz * N[2]) - hn + rr;
  return Math.hypot(Math.max(qx, 0), Math.max(qu, 0), Math.max(qn, 0)) + Math.min(Math.max(qx, qu, qn), 0) - rr;
}
/** A cheap smooth 3D value noise in [-1, 1]. */
function noise3(x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const ux = x - fx, uy = y - fy, uz = z - fz;
  const sx = ux * ux * (3 - 2 * ux), sy = uy * uy * (3 - 2 * uy), sz = uz * uz * (3 - 2 * uz);
  const hsh = (i, j, k) => {
    let n = (i * 374761393 + j * 668265263 + k * 1274126177) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) & 0xffff) / 32767.5 - 1;
  };
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hsh(fx, fy, fz), hsh(fx + 1, fy, fz), sx), l(hsh(fx, fy + 1, fz), hsh(fx + 1, fy + 1, fz), sx), sy),
    l(l(hsh(fx, fy, fz + 1), hsh(fx + 1, fy, fz + 1), sx), l(hsh(fx, fy + 1, fz + 1), hsh(fx + 1, fy + 1, fz + 1), sx), sy),
    sz,
  );
}

/** Each feature's shape: its SDF (added: 'add'; cut: 'cut') and its reach (for the buckets). */
function featureShape(f, F) {
  const s = f.size ?? 1;
  const P = facePoint(F, f.u, f.v);
  const at = (n, u = 0) => [P[0], P[1] + F.N[1] * n + F.U[1] * u, P[2] + F.N[2] * n + F.U[2] * u];
  switch (f.type) {
    case 'jug': {
      // a round lip across the face (radius ~3.5 cm, out ~4.5 cm), 14–24 cm long
      const r = 0.035 * s, L = 0.19 * s;
      const c = at(r * 0.3);
      const a = [c[0] - L / 2, c[1], c[2]], b = [c[0] + L / 2, c[1], c[2]];
      return { op: 'add', k: 0.012, reach: L / 2 + r + 0.05, ru: L / 2 + r + 0.02, rv: r + 0.03, d: (x, y, z) => capsule(x, y, z, a, b, r) };
    }
    case 'crimp': {
      // a thin edge: out ~1.5 cm, 1.4 cm thick, 10–15 cm long
      const L = 0.12 * s;
      const c = at(0.0, 0);
      return { op: 'add', k: 0.004, reach: L / 2 + 0.05, ru: L / 2 + 0.02, rv: 0.035, d: (x, y, z) => obox(x, y, z, c, F.U, F.N, L / 2, 0.007, 0.016, 0.002) };
    }
    case 'ledge': {
      // a foot ledge: wide and flat, out ~3.5 cm
      const L = 0.32 * s;
      const c = at(0.0, -0.02);
      return { op: 'add', k: 0.006, reach: L / 2 + 0.05, ru: L / 2 + 0.02, rv: 0.06, d: (x, y, z) => obox(x, y, z, c, F.U, F.N, L / 2, 0.025, 0.035, 0.004) };
    }
    case 'pocket': {
      // a hole for two or three fingers, its floor to stand the fingers on
      const r = 0.035 * s;
      const c = at(-0.012);
      return { op: 'cut', k: 0.006, reach: r + 0.05, ru: r + 0.01, rv: r + 0.02, d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r };
    }
    case 'sloper': {
      // a round bulge: a ball of 18 cm, its centre 11 cm into the face (out ~7 cm, no edge)
      const r = 0.18 * s;
      const c = at(-0.11 * s);
      return { op: 'add', k: 0.02, reach: r + 0.05, ru: r * 0.85, rv: r + 0.02, d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r };
    }
    case 'crack': {
      // a slot up the face: 2.6 cm wide, 9 cm deep, 50–70 cm long
      const L = 0.6 * s;
      const c = at(0, 0);
      return { op: 'cut', k: 0.004, reach: L / 2 + 0.05, ru: 0.03, rv: L / 2 + 0.02, d: (x, y, z) => obox(x, y, z, c, F.U, F.N, 0.013, L / 2, 0.09, 0.002) };
    }
    default:
      return null;
  }
}

/**
 * The rock's SDF (local; negative inside). Features in buckets of 0.5 m on the face, so each
 * call looks only at those near.
 */
export function rockSDF(S) {
  const F = faceFrame(S.lean);
  const cl = Math.cos(S.lean);
  const shapes = S.features.map((f) => ({ f, ...featureShape(f, F) })).filter((s) => s.d);
  const B = 0.5;
  const buckets = new Map();
  for (const s of shapes) {
    const r = s.reach;
    for (let i = Math.floor((s.f.u - r) / B); i <= Math.floor((s.f.u + r) / B); i++)
      for (let j = Math.floor((s.f.v - r) / B); j <= Math.floor((s.f.v + r) / B); j++) {
        const k = i * 4096 + j;
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(s);
      }
  }
  const rough = S.rough ?? 0.003;
  const sdf = (x, y, z) => {
    // the slab: in front of the face (+), behind its back, its sides, the ground, the top
    const face = (z - y * F.t) * cl;
    let d = Math.max(face, -face - S.depth, Math.abs(x) - S.w / 2, -y, y - S.h);
    if (rough) d += rough * noise3(x * 9, y * 9, z * 9);
    // (the features: on the face only)
    if (face > 0.3 || face < -0.25) return d;
    const list = buckets.get(Math.floor(x / B) * 4096 + Math.floor(y / B));
    if (!list) return d;
    for (const s of list) {
      const e = s.d(x, y, z);
      d = s.op === 'add' ? smin(d, e, s.k) : smax(d, -e, s.k);
    }
    return d;
  };
  sdf.frame = F;
  sdf.spec = S;
  return sdf;
}

/** The gradient (outward normal) of the SDF at p. */
export function sdfNormal(sdf, x, y, z, e = 0.0015) {
  const nx = sdf(x + e, y, z) - sdf(x - e, y, z);
  const ny = sdf(x, y + e, z) - sdf(x, y - e, z);
  const nz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/** March a ray (o, unit d) to the surface; null if it misses within maxT. */
export function march(sdf, o, d, maxT = 0.6) {
  let t = 0;
  for (let i = 0; i < 96 && t < maxT; i++) {
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const s = sdf(p[0], p[1], p[2]);
    if (s < 0.0004) return p;
    t += Math.max(s * 0.8, 0.0006);
  }
  return null;
}

/** How a hand grips each kind: friction μ, the most one hand can hold (× body weight, a regular climber), the pump rate. */
export const HOLD_KIND = {
  jug: { mu: 1.3, cap: 0.85, pump: 0.7 },
  ledge: { mu: 1.2, cap: 0.8, pump: 0.8 },
  pocket: { mu: 1.1, cap: 0.5, pump: 1.2 },
  crimp: { mu: 1.0, cap: 0.42, pump: 1.6 },
  sloper: { mu: 0.75, cap: 0.4, pump: 1.4 },
  pinch: { mu: 1.0, cap: 0.5, pump: 1.3 },
  crack: { mu: 1.1, cap: 0.6, pump: 1.0 },
  sidepull: { mu: 0.9, cap: 0.5, pump: 1.2 },
  undercling: { mu: 1.0, cap: 0.55, pump: 1.1 },
  smear: { mu: 1.1, cap: 0, pump: 0 },
};

/**
 * The holds of a rock, from its SDF: rays at the face round each feature (from the front, from
 * above, below and the sides, every centimetre), the surface they hit and its normal, grouped
 * into patches of one way of facing:
 *  - facing up (an edge to pull down on): its top flat (a jug, a ledge, a crimp by how deep it
 *    is; a pocket if it lies behind the face), or only rounded (a sloper: no edge);
 *  - facing down: an undercling; facing sideways: a side-pull, two facing each other close: a pinch.
 * Each: { id, p, n, pullDir (= n: the way the hold pushes on the hand), kind, size, depth, mu,
 * cap, quality, foot }. A spatial hash (`holdsNear`).
 */
export function extractHolds(S, sdf = rockSDF({ ...S, rough: 0 })) {
  const F = sdf.frame ?? faceFrame(S.lean);
  // (up and down: against the face's own facing, so a slab's face is not a hold)
  const UP = Math.max(0.5, F.N[1] + 0.3), DOWN = Math.min(-0.5, F.N[1] - 0.3);
  const STEP = 0.01;
  const dirs = {
    front: [0, -F.N[1], -F.N[2]],
    above: norm([0, -F.N[1] * 0.55 - F.U[1] * 0.83, -F.N[2] * 0.55 - F.U[2] * 0.83]),
    below: norm([0, -F.N[1] * 0.55 + F.U[1] * 0.83, -F.N[2] * 0.55 + F.U[2] * 0.83]),
    left: norm([0.83, -F.N[1] * 0.55, -F.N[2] * 0.55]),
    right: norm([-0.83, -F.N[1] * 0.55, -F.N[2] * 0.55]),
  };
  const pts = [];
  const seen = new Set();
  for (const f of S.features) {
    const sh = featureShape(f, F);
    const RU = sh?.ru ?? 0.2, RV = sh?.rv ?? 0.2;
    for (let u = f.u - RU; u <= f.u + RU; u += STEP * 1.5)
      for (let v = f.v - RV; v <= f.v + RV; v += STEP) {
        for (const [name, d] of Object.entries(dirs)) {
          const P = facePoint(F, u, v);
          const o = [P[0] - d[0] * 0.25, P[1] - d[1] * 0.25, P[2] - d[2] * 0.25];
          const hit = march(sdf, o, d, 0.5);
          if (!hit) continue;
          const key = cellKey(Math.round(hit[0] / 0.006), Math.round(hit[1] / 0.006), Math.round(hit[2] / 0.006), 0);
          if (seen.has(key)) continue;
          seen.add(key);
          const n = sdfNormal(sdf, hit[0], hit[1], hit[2]);
          // how far it is out from the face plane (+ in front, - behind)
          const off = (hit[2] - hit[1] * F.t) * Math.cos(S.lean);
          const cls = n[1] > UP ? 'up' : n[1] < DOWN ? 'down' : Math.abs(n[0]) > 0.65 ? (n[0] > 0 ? 'sideL' : 'sideR') : null;
          if (!cls || Math.abs(off) > 0.25) continue;
          void name;
          pts.push({ p: hit, n, off, cls, f });
        }
      }
  }
  // patches: the points of one class in touching cells of a 2 cm grid (union-find over the cells)
  const G = 0.02;
  const cellOf = new Map(); // key -> index of the cell
  const cells = [];
  for (const q of pts) {
    const gx = Math.floor(q.p[0] / G), gy = Math.floor(q.p[1] / G), gz = Math.floor(q.p[2] / G);
    const k = cellKey(gx, gy, gz, CLS[q.cls]);
    let ci = cellOf.get(k);
    if (ci === undefined) {
      ci = cells.length;
      cellOf.set(k, ci);
      cells.push({ gx, gy, gz, c: CLS[q.cls], pts: [] });
    }
    cells[ci].pts.push(q);
  }
  const parent = cells.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  cells.forEach((C, i) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const j = cellOf.get(cellKey(C.gx + a, C.gy + b, C.gz + c, C.c));
          if (j !== undefined && j > i) parent[find(j)] = find(i);
        }
  });
  const groups = new Map();
  cells.forEach((C, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(...C.pts);
  });
  let holds = [];
  const split = [];
  for (const g of groups.values()) {
    // a long side patch (a crack's wall): in pieces of 15 cm up it, each a hold
    if ((g[0].cls === 'sideL' || g[0].cls === 'sideR') && g[0].f.type === 'crack') {
      const lo = Math.min(...g.map((q) => q.p[1]));
      const parts = new Map();
      for (const q of g) {
        const k = Math.floor((q.p[1] - lo) / 0.15);
        if (!parts.has(k)) parts.set(k, []);
        parts.get(k).push(q);
      }
      split.push(...parts.values());
    } else split.push(g);
  }
  for (const g of split) {
    if (g.length < 4) continue;
    const cls0 = g[0].cls;
    // (the ends of a lip, a pocket's sides: not holds of their own; a crack's are)
    if ((cls0 === 'sideL' || cls0 === 'sideR') && g[0].f.type !== 'crack') continue;
    const c = [0, 0, 0], n = [0, 0, 0];
    let maxUp = -1, minOff = Infinity, maxOff = -Infinity, minX = Infinity, maxX = -Infinity, off = 0;
    // its curvature across the edge (in the face's up-out plane): how quickly the facing turns
    let thMin = Infinity, thMax = -Infinity, sMin = Infinity, sMax = -Infinity, oMin = Infinity, oMax = -Infinity;
    for (const q of g) {
      const nu = q.n[1] * F.U[1] + q.n[2] * F.U[2], nn2 = q.n[1] * F.N[1] + q.n[2] * F.N[2];
      const th = Math.atan2(nu, nn2);
      thMin = Math.min(thMin, th);
      thMax = Math.max(thMax, th);
      const su = q.p[1] * F.U[1] + q.p[2] * F.U[2];
      sMin = Math.min(sMin, su);
      sMax = Math.max(sMax, su);
      oMin = Math.min(oMin, q.off);
      oMax = Math.max(oMax, q.off);
    }
    const arc = Math.hypot(sMax - sMin, oMax - oMin);
    const curv = arc > 1e-4 ? (thMax - thMin) / arc : 99;
    for (const q of g) {
      for (let k = 0; k < 3; k++) {
        c[k] += q.p[k] / g.length;
        n[k] += q.n[k];
      }
      maxUp = Math.max(maxUp, q.n[1]);
      minOff = Math.min(minOff, q.off);
      maxOff = Math.max(maxOff, q.off);
      minX = Math.min(minX, q.p[0]);
      maxX = Math.max(maxX, q.p[0]);
      off += q.off / g.length;
    }
    const nn = norm(n);
    const size = maxX - minX;
    const depth = maxOff - minOff;
    const cls = g[0].cls;
    let kind;
    if (cls === 'up') {
      if (off < -0.008) kind = 'pocket';
      // (rounded: its facing turns a lot, slowly; flat or a sharp edge is something to hold)
      else if (curv < 7) kind = 'sloper';
      else if (depth >= 0.022) kind = size >= 0.26 ? 'ledge' : 'jug';
      else kind = 'crimp';
    } else if (cls === 'down') kind = 'undercling';
    else kind = g[0].f.type === 'crack' ? 'crack' : 'sidepull';
    if (kind === 'undercling' && (depth < 0.018 || size < 0.05 || nn[1] > -0.75)) continue;
    if (size < 0.02 && kind !== 'pocket' && cls === 'up') continue;
    // (a crack's ends: nothing to hold)
    if (g[0].f.type === 'crack' && (cls === 'up' || cls === 'down')) continue;
    void maxUp;
    holds.push({ curv: +curv.toFixed(1), turn: +(thMax - thMin).toFixed(2), p: c, n: nn, pullDir: nn, kind, size: +Math.max(size, 0.02).toFixed(3), depth: +depth.toFixed(3), off, foot: cls === 'up', cls, from: g[0].f.type });
  }
  // pinches: two side-pulls facing each other, close (a crack's walls, a flake's two sides)
  const sides = holds.filter((h) => h.kind === 'sidepull');
  for (const a of sides)
    for (const b of sides) {
      if (a === b || a.pinch || b.pinch || a.n[0] * b.n[0] > 0) continue;
      // facing each other: a's normal points at b
      const dx = b.p[0] - a.p[0];
      if (Math.sign(dx) !== Math.sign(a.n[0]) || Math.hypot(dx, b.p[1] - a.p[1], b.p[2] - a.p[2]) > 0.12) continue;
      a.pinch = b.pinch = true;
      holds.push({ p: mid(a.p, b.p), n: norm([0, 0.3 + Math.max(0, a.n[1] + b.n[1]) / 2, 1]), pullDir: [0, 1, 0], kind: 'pinch', size: Math.abs(dx), depth: 0.05, off: 0, foot: false, cls: 'pinch', from: a.from });
    }
  holds = holds.filter((h) => !(h.kind === 'sidepull' && h.pinch));
  // (a crack's two walls: one jam where both are)
  const cracks = holds.filter((h) => h.kind === 'crack');
  for (const a of cracks)
    for (const b of cracks)
      if (a !== b && !a.gone && !b.gone && a.n[0] * b.n[0] < 0 && Math.abs(a.p[1] - b.p[1]) < 0.08 && Math.abs(a.p[0] - b.p[0]) < 0.05) {
        a.p = mid(a.p, b.p);
        a.n = norm([0, 0.2, 1]);
        a.pullDir = [0, 1, 0];
        b.gone = true;
      }
  holds = holds.filter((h) => !h.gone);
  holds.forEach((h, i) => {
    const K = HOLD_KIND[h.kind];
    h.id = i;
    h.mu = K.mu;
    h.cap = K.cap;
    // quality: bigger and deeper is better, for its kind
    h.quality = +Math.min(1, (K.cap / 0.85) * (0.6 + Math.min(1, h.size / 0.2) * 0.2 + Math.min(1, h.depth / 0.04) * 0.2)).toFixed(3);
  });
  return indexHolds({ spec: S, holds });
}

const CLS = { up: 0, down: 1, sideL: 2, sideR: 3 };
/** A number for a grid cell and a class. */
const cellKey = (i, j, k, c) => (((i + 8192) * 16384 + (j + 8192)) * 16384 + (k + 8192)) * 4 + c;
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

const CELL = 0.25;
/** A spatial hash over the holds. */
export function indexHolds(H) {
  H.hash = new Map();
  for (const h of H.holds) {
    const k = `${Math.floor(h.p[0] / CELL)},${Math.floor(h.p[1] / CELL)}`;
    if (!H.hash.has(k)) H.hash.set(k, []);
    H.hash.get(k).push(h);
  }
  return H;
}
/** The holds within r of p (local), nearest first. */
export function holdsNear(H, p, r, filter = null) {
  const out = [];
  const n = Math.ceil(r / CELL);
  const ci = Math.floor(p[0] / CELL), cj = Math.floor(p[1] / CELL);
  for (let i = ci - n; i <= ci + n; i++)
    for (let j = cj - n; j <= cj + n; j++)
      for (const h of H.hash.get(`${i},${j}`) ?? []) {
        const d = Math.hypot(h.p[0] - p[0], h.p[1] - p[1], h.p[2] - p[2]);
        if (d <= r && (!filter || filter(h))) out.push([d, h]);
      }
  return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
