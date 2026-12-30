import RULES from '../files/rules/hairSwing.json' with { type: 'json' };

/**
 * Hair that swings as he walks, runs, jumps and turns, and blows in the wind (FEAT-289, WP-HAIRSWING). Pure (no three.js):
 * stepped by operator/hairChains.js HairChainSim on its links, its numbers in src/files/rules/hairSwing.json.
 *
 * Each point (a chain's link) is a free point in the world, a damped spring towards where his pose puts it (the target:
 * figure space, carried into the world by his figure's matrix). Nothing but the spring and the air acts on it: gravity is in
 * the pose already, so when his body accelerates the point lags (a step's bob, a run's swing, a turn swinging it out) and in
 * the air of a jump, his body falling with it, it lifts off its rest; landing, it is thrown down and settles. The wind (the
 * same as his cloth's, gusting) less the point's own speed pulls it (quadratic drag): running into still air streams it back.
 * In his figure's frame its offset from the target is held within max (by its share down the chain), then the caller keeps it
 * at its length and out of the body and hands the result back (commit): the world point moved there, its speed by that move.
 *
 *   swingParams(style, wet, R)            → { k, c, drag, max } (each [root, tip]; wet: heavier, stiffer)
 *   swingLevel(simMode, dist, R, reach)   → 'chain' | 'sway' | 'none' (the detail level: hairStyles.json sim.modes' mode)
 *   swingReach(step, R)                   → { chain, sway } m: how far the tier's step swings fully and sways cheaply
 *   gustK(t, gust, R)                     → × the wind of the gusts then (the cloth's swell)
 *   affineInverse(M, out)                 → a 4 × 4's inverse (column-major; rotation, scale, translation)
 *   HairSwing(n)                          → begin(h, world, wind, par, o) · point(i, target, u, phase, out) · commit(i, q)
 */
export const SWING = RULES;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (r, t) => r[0] + (r[1] - r[0]) * t;

/** A style's swing (hairSwing.json styles, default for the rest), wet hair heavier and stiffer (wet 0..1). */
export function swingParams(style, wet = 0, R = RULES) {
  const S = R.styles[style] ?? R.styles.default, w = clamp(wet), X = R.wet;
  return {
    k: S.k.map((x) => x * (1 + X.k * w)),
    c: S.c.map((x) => x * (1 + X.c * w)),
    drag: S.drag * (1 - X.drag * w),
    max: S.max.map((x) => x * (1 - X.max * w)),
  };
}

/**
 * (WP-HAIRCHAINS) How far the hair swings fully (chain, m) and sways cheaply (sway, m) at a tier: the step of render/quality.js
 * figureLadder.hairSwing (0 lowest .. 3 ultra; none: lod.steps.default) read in lod.steps. No table: lod.chainDist, swayDist.
 */
export function swingReach(step, R = RULES) {
  const T = R.lod.steps;
  if (!T) return { chain: R.lod.chainDist, sway: R.lod.swayDist };
  const s = Math.max(0, Math.min(Object.keys(T).filter((k) => k !== 'default').length - 1, Math.round(step ?? T.default ?? 2)));
  return T[String(s)];
}
/**
 * The swing by the level of detail: the chains' simulation mode (dyn, settle, rigid) by lod.modes, then the distance (m): within
 * reach.chain every link sprung, within reach.sway one spring for all, none past (reach: swingReach's; none: lod.chainDist, swayDist).
 */
export function swingLevel(simMode, dist = 0, R = RULES, reach = null) {
  const L = R.lod, m = L.modes[simMode] ?? 'none', d = dist ?? 0, c = reach?.chain ?? L.chainDist, w = reach?.sway ?? L.swayDist;
  if (m === 'chain' && d < c) return 'chain';
  if ((m === 'chain' || m === 'sway') && d < w) return 'sway';
  return 'none';
}

/** × the wind of the gusts at time t (s): gust the wind's 0..1 (its fourth component), the cloth's swell. */
export function gustK(t, gust = 0, R = RULES) {
  const G = R.wind.gust;
  return 1 + (gust || 0) * G.amp * Math.sin(t * G.f[0]) * Math.sin(t * G.f[1] + G.ph);
}

/** A 4 × 4 affine's inverse (column-major 16; rotation and scale, translation) into out. */
export function affineInverse(m, out = new Float64Array(16)) {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1e-12, s = 1 / det;
  out[0] = A * s;
  out[1] = -(b * i - c * h) * s;
  out[2] = (b * f - c * e) * s;
  out[3] = 0;
  out[4] = B * s;
  out[5] = (a * i - c * g) * s;
  out[6] = -(a * f - c * d) * s;
  out[7] = 0;
  out[8] = C * s;
  out[9] = -(a * h - b * g) * s;
  out[10] = (a * e - b * d) * s;
  out[11] = 0;
  const tx = m[12], ty = m[13], tz = m[14];
  out[12] = -(out[0] * tx + out[4] * ty + out[8] * tz);
  out[13] = -(out[1] * tx + out[5] * ty + out[9] * tz);
  out[14] = -(out[2] * tx + out[6] * ty + out[10] * tz);
  out[15] = 1;
  return out;
}
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/**
 * n free points, each sprung towards its target. Each frame: begin (the step, his figure's world matrix, the wind at him
 * [x, y, z, gust] m/s world, the style's swing (swingParams), o { shelter (× the wind), t }), then for each point
 * point(i, target (figure space), u (0 root .. 1 tip: its share of k, c, max), phase (its chain's: the flutter), out (figure
 * space: where it swings to)), the caller's constraints, then commit(i, q (figure space, where it ended)).
 */
export class HairSwing {
  constructor(n, R = RULES) {
    this.n = n;
    this.R = R;
    this.x = new Float64Array(n * 3);
    this.v = new Float64Array(n * 3);
    this.P = new Float64Array(n * 3);
    this.on = new Uint8Array(n);
    this.W = Float64Array.from(IDENT);
    this.Wi = Float64Array.from(IDENT);
    this.t = 0;
    this.h = 0;
    this.steps = 0;
    this.wind = [0, 0, 0];
  }
  /** Start again: every point where its target is, still. */
  reset() {
    this.on.fill(0);
    this.v.fill(0);
  }
  begin(h, world, wind, par, o = {}) {
    this.h = Math.max(0, h);
    this.t += this.h;
    this.par = par;
    this.W.set(world ?? IDENT);
    affineInverse(this.W, this.Wi);
    const g = gustK(this.t, wind?.[3] ?? 0, this.R) * (o.shelter ?? 1);
    this.wind[0] = (wind?.[0] ?? 0) * g;
    this.wind[1] = (wind?.[1] ?? 0) * g;
    this.wind[2] = (wind?.[2] ?? 0) * g;
    this.steps++;
  }
  /** Point i stepped towards its target b (figure space): where it swings to (figure space) into out. */
  point(i, b, u, phase, out) {
    const W = this.W, Wi = this.Wi, x = this.x, v = this.v, P = this.P, o = i * 3, R = this.R, par = this.par, h = this.h;
    // its target in the world
    const px = W[0] * b[0] + W[4] * b[1] + W[8] * b[2] + W[12], py = W[1] * b[0] + W[5] * b[1] + W[9] * b[2] + W[13], pz = W[2] * b[0] + W[6] * b[1] + W[10] * b[2] + W[14];
    const jump = this.on[i] ? Math.hypot(px - P[o], py - P[o + 1], pz - P[o + 2]) : Infinity;
    if (!(h > 0) || jump > R.teleport) {
      // (first seen, or a cut: where its target is, still)
      x[o] = P[o] = px;
      x[o + 1] = P[o + 1] = py;
      x[o + 2] = P[o + 2] = pz;
      v[o] = v[o + 1] = v[o + 2] = 0;
      this.on[i] = 1;
      out[0] = b[0];
      out[1] = b[1];
      out[2] = b[2];
      return out;
    }
    const k = lerp(par.k, u), c = lerp(par.c, u), F = R.wind.flutter;
    const drag = par.drag * (1 + F.amp * Math.sin(this.t * F.rate + phase * F.phase));
    // (the target's own speed: the damping is against moving with it, not against moving at all)
    const Vx = (px - P[o]) / h, Vy = (py - P[o + 1]) / h, Vz = (pz - P[o + 2]) / h;
    const n = Math.max(1, Math.ceil(h / R.step)), dt = h / n, Wm = R.wind.max;
    for (let s = 1; s <= n; s++) {
      const f = s / n, tx = P[o] + (px - P[o]) * f, ty = P[o + 1] + (py - P[o + 1]) * f, tz = P[o + 2] + (pz - P[o + 2]) * f;
      // the air through it: the wind less its own speed (quadratic, at most wind.max)
      const rx = this.wind[0] - v[o], ry = this.wind[1] - v[o + 1], rz = this.wind[2] - v[o + 2], rl = Math.hypot(rx, ry, rz);
      let ax = drag * rl * rx, ay = drag * rl * ry, az = drag * rl * rz;
      const al = drag * rl * rl;
      if (al > Wm) (ax *= Wm / al), (ay *= Wm / al), (az *= Wm / al);
      ax += -k * (x[o] - tx) - c * (v[o] - Vx);
      ay += -k * (x[o + 1] - ty) - c * (v[o + 1] - Vy);
      az += -k * (x[o + 2] - tz) - c * (v[o + 2] - Vz);
      v[o] += ax * dt;
      v[o + 1] += ay * dt;
      v[o + 2] += az * dt;
      x[o] += v[o] * dt;
      x[o + 1] += v[o + 1] * dt;
      x[o + 2] += v[o + 2] * dt;
    }
    P[o] = px;
    P[o + 1] = py;
    P[o + 2] = pz;
    // back in his figure's frame, within max of the target
    const qx = Wi[0] * x[o] + Wi[4] * x[o + 1] + Wi[8] * x[o + 2] + Wi[12], qy = Wi[1] * x[o] + Wi[5] * x[o + 1] + Wi[9] * x[o + 2] + Wi[13], qz = Wi[2] * x[o] + Wi[6] * x[o + 1] + Wi[10] * x[o + 2] + Wi[14];
    let dx = qx - b[0], dy = qy - b[1], dz = qz - b[2];
    const dl = Math.hypot(dx, dy, dz), mx = lerp(par.max, u);
    if (dl > mx) (dx *= mx / dl), (dy *= mx / dl), (dz *= mx / dl);
    out[0] = b[0] + dx;
    out[1] = b[1] + dy;
    out[2] = b[2] + dz;
    return out;
  }
  /** Point i ended at q (figure space: kept at its length, out of the body): the world point moved there, its speed by the move. */
  commit(i, q) {
    const W = this.W, x = this.x, v = this.v, o = i * 3, h = this.h;
    const nx = W[0] * q[0] + W[4] * q[1] + W[8] * q[2] + W[12], ny = W[1] * q[0] + W[5] * q[1] + W[9] * q[2] + W[13], nz = W[2] * q[0] + W[6] * q[1] + W[10] * q[2] + W[14];
    if (h > 0) {
      v[o] += (nx - x[o]) / h;
      v[o + 1] += (ny - x[o + 1]) / h;
      v[o + 2] += (nz - x[o + 2]) / h;
    }
    x[o] = nx;
    x[o + 1] = ny;
    x[o + 2] = nz;
  }
}
