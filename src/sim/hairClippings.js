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
