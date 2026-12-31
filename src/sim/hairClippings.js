import RULES from '../files/rules/barber.json' with { type: 'json' };

/**
 * Cut hair falling off him, as at a barber (WP-BARBER, FEAT-419; the user's answer 668, 2026-12-30: "shaving makes the hair
 * fall off as if someone is actually at a barber"). Each clipping is a short stick of two points (Verlet): it drops with
 * gravity against the air's drag (a hair falls slowly, with a flutter), is pushed out of his body and clothes by the caller's
 * colliders and slides off them with friction, lands on the floor, lies there for a while, fades and is gone.
 *
 *   new ClipSim({ rules, seed })
 *   spawn(p, dir, len, rgb, v) → index   a clipping from p along dir (its length len, m), coloured rgb (0..1), its speed v
 *   step(dt, collide, floorY)            dt s; collide(p) pushes the point p ([x, y, z], his frame) out of him: → whether it moved
 *   write(pos, col) → n                  the clippings as line segments (2 points each, rgba with the fade): n drawn
 *   count, clear()
 *   fitCollider(pts, C) → a collider (operator/hairChains.js pushOut's: a, b, u, L, ex, ez, rx, rz, ry, cap) round the points
 *                        pts (flat [x, y, z, …]): its axes the points' own (their spread's), its radii the share C.q of them
 *                        inside along each, × C.scale (WP-APEFUR: a creature's part, its clippings kept off it); null: too few
 *   clusterPoints(pts, k) → [[x, y, z, …] …] the points in k clusters (k-means from the farthest points: a boneless mesh's parts)
 *
 * Numbers: src/files/rules/barber.json clippings. No three.js here (the drawing: operator/hairClippings.js).
 */
export const CLIP = RULES.clippings;

/** A small seeded random (mulberry32): the same clippings for the same strokes (tests). */
export function rng(seed = 1) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ClipSim {
  constructor({ rules = CLIP, seed = 7 } = {}) {
    this.R = rules;
    this.rand = rng(seed);
    this.list = [];
  }
  get count() {
    return this.list.length;
  }
  clear() {
    this.list.length = 0;
  }
  /** A clipping from p along dir (normalized here), len m long, rgb 0..1; v its first speed ([x, y, z] m/s, default still). */
  spawn(p, dir, len, rgb, v = null) {
    const R = this.R;
    const L = Math.min(R.len[1], Math.max(R.len[0], len));
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const a = [p[0], p[1], p[2]], b = [p[0] + (dir[0] / dl) * L, p[1] + (dir[1] / dl) * L, p[2] + (dir[2] / dl) * L];
    // (its speed as a step back of the previous positions; set at the first step's dt)
    const c = { a, b, pa: a.slice(), pb: b.slice(), L, age: 0, rest: -1, rgb: rgb.slice(0, 3), v: v ? v.slice(0, 3) : null };
    if (this.list.length >= R.max) this.list.shift();
    this.list.push(c);
    return this.list.length - 1;
  }
  /** dt s on: gravity, drag, flutter; the stick kept its length; pushed out of him (collide) and off the floor; aged, gone. */
  step(dt, collide = null, floorY = this.R.floor) {
    const R = this.R;
    if (!(dt > 0) || !this.list.length) return;
    const n = Math.max(1, Math.ceil(dt / R.dtMax)), h = dt / n;
    const keep = 1 - Math.min(0.95, R.drag * h), g = -R.gravity * h * h, fl = R.flutter * h * h;
    for (let s = 0; s < n; s++)
      for (const c of this.list) {
        if (c.rest >= 0) continue;
        if (c.v) {
          for (let k = 0; k < 3; k++) (c.pa[k] = c.a[k] - c.v[k] * h), (c.pb[k] = c.b[k] - c.v[k] * h);
          c.v = null;
        }
        const fx = (this.rand() - 0.5) * 2 * fl, fz = (this.rand() - 0.5) * 2 * fl;
        verlet(c.a, c.pa, keep, g, fx, fz);
        verlet(c.b, c.pb, keep, g, -fx, -fz);
        stick(c);
        if (collide) {
          slide(c.a, c.pa, collide, R.friction);
          slide(c.b, c.pb, collide, R.friction);
        }
        const ga = ground(c.a, c.pa, floorY, R.groundFriction), gb = ground(c.b, c.pb, floorY, R.groundFriction);
        if (ga && gb) {
          // (on the floor and still: it lies there)
          const sp = Math.max(dist(c.a, c.pa), dist(c.b, c.pb)) / h;
          if (sp < R.rest) c.rest = 0;
        }
      }
    for (const c of this.list) {
      c.age += dt;
      if (c.rest >= 0) c.rest += dt;
    }
    this.list = this.list.filter((c) => c.age < R.maxAge && c.rest < R.life);
  }
  /** Into pos (Float32Array, 6 a clipping) and col (8: rgba at both ends; the alpha its fade): → the clippings written. */
  write(pos, col) {
    const R = this.R, n = Math.min(this.list.length, Math.floor(pos.length / 6), Math.floor(col.length / 8));
    for (let i = 0; i < n; i++) {
      const c = this.list[i];
      pos.set(c.a, i * 6);
      pos.set(c.b, i * 6 + 3);
      const left = Math.min(c.rest >= 0 ? R.life - c.rest : Infinity, R.maxAge - c.age);
      const al = Math.max(0, Math.min(1, left / R.fade));
      col.set([c.rgb[0], c.rgb[1], c.rgb[2], al, c.rgb[0], c.rgb[1], c.rgb[2], al], i * 8);
    }
    return n;
  }
}

/* ---------- (WP-APEFUR, FEAT-377) a creature's body as colliders for its clippings ---------- */

/** The symmetric 3 × 3 m ([xx, xy, xz, yy, yz, zz]) by Jacobi: → [[λ, [x, y, z]] × 3], the largest first. */
function eigen3(m) {
  const A = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]];
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 24; it++) {
    let p = 0, q = 1;
    if (Math.abs(A[0][2]) > Math.abs(A[p][q])) (p = 0), (q = 2);
    if (Math.abs(A[1][2]) > Math.abs(A[p][q])) (p = 1), (q = 2);
    if (Math.abs(A[p][q]) < 1e-14) break;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) {
      const a = A[k][p], b = A[k][q];
      A[k][p] = c * a - s * b;
      A[k][q] = s * a + c * b;
    }
    for (let k = 0; k < 3; k++) {
      const a = A[p][k], b = A[q][k];
      A[p][k] = c * a - s * b;
      A[q][k] = s * a + c * b;
    }
    for (let k = 0; k < 3; k++) {
      const a = V[k][p], b = V[k][q];
      V[k][p] = c * a - s * b;
      V[k][q] = s * a + c * b;
    }
  }
  return [0, 1, 2].map((i) => [A[i][i], [V[0][i], V[1][i], V[2][i]]]).sort((x, y) => y[0] - x[0]);
}
/** The q-th share of the values (sorted in place). */
function quantile(v, q) {
  v.sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))] ?? 0;
}
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function fitCollider(pts, C = CLIP.coat.collide) {
  const n = Math.floor(pts.length / 3);
  if (n < Math.max(4, C.minPoints ?? 4)) return null;
  const c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += pts[i * 3 + k] / n;
  const m = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3] - c[0], y = pts[i * 3 + 1] - c[1], z = pts[i * 3 + 2] - c[2];
    m[0] += x * x;
    m[1] += x * y;
    m[2] += x * z;
    m[3] += y * y;
    m[4] += y * z;
    m[5] += z * z;
  }
  const E = eigen3(m.map((v) => v / n));
  const h = E.map(([, e]) => {
    const d = new Array(n);
    for (let i = 0; i < n; i++) d[i] = Math.abs((pts[i * 3] - c[0]) * e[0] + (pts[i * 3 + 1] - c[1]) * e[1] + (pts[i * 3 + 2] - c[2]) * e[2]);
    return Math.max(1e-4, quantile(d, C.q ?? 0.85) * (C.scale ?? 1));
  });
  const u = E[0][1], ex = E[1][1], ez = cross3(ex, u);
  // (a capsule along its longest axis: its caps as deep as its other two radii's mean, its straight part the rest)
  const ry = Math.min(h[0], (h[1] + h[2]) / 2), hl = Math.max(0, h[0] - ry);
  const a = [c[0] - u[0] * hl, c[1] - u[1] * hl, c[2] - u[2] * hl], b = [c[0] + u[0] * hl, c[1] + u[1] * hl, c[2] + u[2] * hl];
  return { a, b, u: u.slice(), L: 2 * hl, ex: ex.slice(), ez, rx: h[1], rz: h[2], ry, cap: true };
}

export function clusterPoints(pts, k) {
  const n = Math.floor(pts.length / 3);
  k = Math.max(1, Math.min(k, n));
  if (k <= 1) return [Array.from(pts)];
  const P = (i) => [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // (the first centre the first point, each next the farthest from those chosen: the same every time)
  const cs = [P(0)];
  const near = new Float64Array(n).fill(Infinity);
  while (cs.length < k) {
    let far = 0, fi = 0;
    for (let i = 0; i < n; i++) {
      near[i] = Math.min(near[i], d2(P(i), cs[cs.length - 1]));
      if (near[i] > far) (far = near[i]), (fi = i);
    }
    cs.push(P(fi));
  }
  const of = new Int32Array(n);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < n; i++) {
      const p = P(i);
      let best = 0, bd = Infinity;
      for (let j = 0; j < k; j++) {
        const d = d2(p, cs[j]);
        if (d < bd) (bd = d), (best = j);
      }
      of[i] = best;
    }
    const s = cs.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) (s[of[i]][q] += pts[i * 3 + q]), q === 0 && s[of[i]][3]++;
    for (let j = 0; j < k; j++) if (s[j][3]) cs[j] = [s[j][0] / s[j][3], s[j][1] / s[j][3], s[j][2] / s[j][3]];
  }
  const out = cs.map(() => []);
  for (let i = 0; i < n; i++) out[of[i]].push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  return out.filter((c) => c.length);
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function verlet(p, pp, keep, g, fx, fz) {
  const vx = (p[0] - pp[0]) * keep, vy = (p[1] - pp[1]) * keep, vz = (p[2] - pp[2]) * keep;
  pp[0] = p[0];
  pp[1] = p[1];
  pp[2] = p[2];
  p[0] += vx + fx;
  p[1] += vy + g;
  p[2] += vz + fz;
}
function stick(c) {
  const d = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1e-9;
  const k = (l - c.L) / l / 2;
  for (let i = 0; i < 3; i++) (c.a[i] += d[i] * k), (c.b[i] -= d[i] * k);
}
const _q = [0, 0, 0];
/** p pushed out by collide; its speed into the surface taken off, the rest slowed by friction (it slides off). */
function slide(p, pp, collide, friction) {
  _q[0] = p[0];
  _q[1] = p[1];
  _q[2] = p[2];
  if (!collide(p)) return false;
  const nx = p[0] - _q[0], ny = p[1] - _q[1], nz = p[2] - _q[2], nl = Math.hypot(nx, ny, nz) || 1;
  let vx = _q[0] - pp[0], vy = _q[1] - pp[1], vz = _q[2] - pp[2];
  const vn = (vx * nx + vy * ny + vz * nz) / nl;
  if (vn < 0) (vx -= (nx / nl) * vn), (vy -= (ny / nl) * vn), (vz -= (nz / nl) * vn);
  const f = 1 - friction;
  pp[0] = p[0] - vx * f;
  pp[1] = p[1] - vy * f;
  pp[2] = p[2] - vz * f;
  return true;
}
function ground(p, pp, y, friction) {
  if (p[1] > y) return false;
  const vx = (p[0] - pp[0]) * (1 - friction), vz = (p[2] - pp[2]) * (1 - friction);
  p[1] = y;
  pp[0] = p[0] - vx;
  pp[1] = y;
  pp[2] = p[2] - vz;
  return true;
}
