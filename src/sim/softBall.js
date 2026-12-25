/**
 * The football as a soft body (ENG-16, WP-BALL; the numbers: src/files/rules/softBall.json). Its rigid physics stays
 * the hollow shell's on the rigid-body core (sim/groundProps.js, ground-props.rig.json football.core: its mass, a thin
 * shell's inertia, its rolling); on top of it the shell squashes where it bears and springs back:
 *
 *   - a patch: the shell flattened on a plane d in from its round (a² = 2·R·d − d² its radius), bearing its inner
 *     pressure over the patch's area and the shell's own stiffness: F(d) = p·π·(2·R·d − d²) + ks·d (~67 kN/m);
 *   - a hit (a bounce, a wall, a kick): the patch a spring and a damper against the ball's mass from the closing speed
 *     (impactSquash: m·d'' = −F(d) − c·d', until the contact pulls no more); its peak the squash, what is left of the
 *     speed its restitution (e = v_out / v_in: the bounce's lost energy is the damper's), what is left of the squash
 *     when it lets go rung out (the ring: a damped wobble along the hit's axis, drawn slowed);
 *   - a load (a foot on its top, its weight on the ground): the patch where F(d) = the load (staticSquash), eased.
 *
 * Its restitution on the core (physics/world.js mixes it with the ground's, √(e·e), as every contact) is the same
 * spring and damper's at patch.restitutionAt: the squash and the bounce agree. The drawing (render/groundProps.js)
 * moves the ball's own mesh by deformPoint. No three.js.
 *
 *   softBallOf(R, m, rules)     → S: the ball's numbers (k, c, ω, ζ, its restitution, ...)
 *   patchForce(S, d)            → N the patch bears squashed d m
 *   staticSquash(S, F)          → m squashed by a steady load F N
 *   impactSquash(S, v)          → { peak, tPeak, contact, vOut, e, kept, residual } a hit at v m/s
 *   softState()                 → a ball's squash now ({ hit, foot }: on the prop, not saved)
 *   softHit(st, S, u, v, now)   a hit at v m/s on its side u (unit, from its middle to the contact) → the hit or null
 *   softFoot(st, S, load, dt)   a foot's load (N; 0: none) on its top, eased
 *   softShape(st, S, now, onGround) → { patches: [{ u, d }], ring: { u, a } | null, drop, depth }
 *   deformPoint(p, shape, S)    → a point of its round (from its middle, the patches' axes) where the squash puts it
 *   springBackTime(S, peak, residual) → s from a hit until its drawn squash is under 5 % of its peak
 */
import RULES from '../files/rules/softBall.json' with { type: 'json' };

export const SOFT_BALL = RULES;
const G = 9.81;

/** The ball's numbers: radius R (m), mass m (kg), its rules (src/files/rules/softBall.json). */
export function softBallOf(R, m, rules = RULES) {
  const p = rules.shell.pressure, ks = rules.shell.stiffness, c = rules.shell.damping;
  const k = 2 * Math.PI * R * p + ks; // (its stiffness at a small squash)
  const omega = Math.sqrt(k / m), zeta = c / (2 * Math.sqrt(k * m));
  const S = {
    R, m, p, ks, c, k, omega, zeta,
    max: Math.min(rules.patch.max, R * 0.9), bulge: rules.patch.bulge, impactMin: rules.patch.impactMin,
    ring: rules.ring, foot: rules.foot,
  };
  S.e = impactSquash(S, rules.patch.restitutionAt).e;
  return S;
}

/** The force (N) the patch bears squashed d m: its pressure over its area and the shell's stiffness. */
export const patchForce = (S, d) => {
  const q = Math.max(0, Math.min(d, S.R));
  return S.p * Math.PI * (2 * S.R * q - q * q) + S.ks * q;
};

/** How far (m) a steady load F (N) squashes it: F = p·π·(2·R·d − d²) + ks·d, its smaller root, at most S.max. */
export function staticSquash(S, F) {
  if (!(F > 0)) return 0;
  const A = S.p * Math.PI, B = 2 * S.p * Math.PI * S.R + S.ks;
  if (A === 0) return Math.min(F / S.ks, S.max);
  const disc = B * B - 4 * A * F;
  if (disc < 0) return S.max;
  // (the smaller root, written so it stays exact at small loads)
  return Math.min((2 * F) / (B + Math.sqrt(disc)), S.max);
}

/**
 * A hit closing at v m/s: the patch a spring F(d) and a damper c·d' against its mass, from d = 0 at d' = v, until the
 * contact would pull (F(d) + c·d' ≤ 0: it lets go). → { peak (m), tPeak, contact (s), vOut (m/s), e (vOut / v),
 * kept (e²: the share of its energy kept), residual (m: squashed still as it lets go), resV (m/s: its rate then) }.
 */
export function impactSquash(S, v) {
  if (!(v > 0)) return { peak: 0, tPeak: 0, contact: 0, vOut: 0, e: 1, kept: 1, residual: 0, resV: 0 };
  const h = Math.min(2e-5, 0.01 / S.omega);
  let d = 0, dv = v, t = 0, peak = 0, tPeak = 0;
  for (let i = 0; i < 200000; i++) {
    const a = -(patchForce(S, d) + S.c * dv) / S.m;
    dv += a * h;
    d += dv * h;
    t += h;
    if (d > peak) (peak = d), (tPeak = t);
    if (d <= 0 || patchForce(S, d) + S.c * dv <= 0) break;
  }
  const vOut = Math.max(0, -dv);
  return { peak, tPeak, contact: t, vOut, e: vOut / v, kept: (vOut / v) ** 2, residual: Math.max(0, d), resV: dv };
}

/** A ball's squash now: the last hit, a foot's load. (On the prop, not saved: made again.) */
export const softState = () => ({ hit: null, foot: { load: 0, want: 0 }, hits: 0 });

const unit = (u) => {
  const L = Math.hypot(u[0], u[1], u[2]) || 1;
  return [u[0] / L, u[1] / L, u[2] / L];
};

/** A hit at v m/s (closing) on its side u (from its middle toward the contact) at time now: its squash, rung out after. */
export function softHit(st, S, u, v, now) {
  if (!st || !(v >= S.impactMin)) return null;
  const I = impactSquash(S, v);
  // the ring starts from what is left when it lets go, at least ring.least of its peak (so a little wobble is seen)
  const ring = Math.max(I.residual, (S.ring.least ?? 0) * I.peak);
  st.hit = { u: unit(u), v, peak: I.peak, t: now, contact: I.contact, residual: I.residual, ring, e: I.e };
  st.hits++;
  return st.hit;
}

/** A foot's load on its top (N; 0: none), eased in and out over foot.ease s. */
export function softFoot(st, S, load, dt) {
  if (!st) return 0;
  st.foot.want = Math.max(0, load || 0);
  const k = dt > 0 ? 1 - Math.exp(-dt / Math.max(1e-3, S.foot.ease)) : 1;
  st.foot.load += (st.foot.want - st.foot.load) * k;
  if (st.foot.load < 0.5 && st.foot.want === 0) st.foot.load = 0;
  return st.foot.load;
}

/** The ring's squash (m along the hit's axis; < 0 stretched) age s after the hit's hold. */
function ringAt(S, hit, age) {
  const w = 2 * Math.PI * S.ring.hz, z = S.ring.zeta;
  return hit.ring * Math.exp(-z * w * age) * Math.cos(w * Math.sqrt(1 - z * z) * age);
}

/**
 * Its shape now: the patches flattened (a hit's while it holds, a foot's on its top, its weight's on the ground under
 * it: { u, d }), the ring after a hit ({ u, a }: a > 0 flattened along u, < 0 stretched), how far its middle is lowered
 * (drop: its patches on the ground under it) and its deepest squash (depth: the largest of them).
 */
export function softShape(st, S, now, onGround = true) {
  const patches = [];
  let ring = null;
  const H = st?.hit;
  if (H) {
    const age = now - H.t;
    const hold = S.ring.hold;
    if (age >= 0 && age < hold) patches.push({ u: H.u, d: Math.min(H.peak, S.max), hit: true });
    else if (age >= hold) {
      const a = ringAt(S, H, age - hold);
      if (Math.abs(a) > 1e-5 || age - hold < 0.05) ring = { u: H.u, a };
      else st.hit = null;
    }
  }
  const load = st?.foot.load ?? 0;
  if (load > 0) patches.push({ u: [0, 1, 0], d: staticSquash(S, load), foot: true });
  if (onGround && !patches.some((q) => q.hit && q.u[1] < -0.7)) patches.push({ u: [0, -1, 0], d: staticSquash(S, S.m * G + load), ground: true });
  let drop = 0, depth = ring ? Math.abs(ring.a) : 0;
  for (const q of patches) {
    drop = Math.max(drop, q.d * Math.max(0, -q.u[1]));
    depth = Math.max(depth, q.d);
  }
  if (ring && ring.u[1] < -0.7 && onGround) drop = Math.max(drop, ring.a * -ring.u[1] * 0.5);
  return { patches, ring, drop, depth };
}

/**
 * A point p of its round (m from its middle, in the patches' axes) where its squash puts it: the ring first (along its
 * axis by −a/2 of the way at the poles, out by a/4 at the waist: an ellipsoid of about its volume), then each patch
 * flattening what is past its plane onto it, and its sides pushed out by bulge × d (most at the patch's waist).
 */
export function deformPoint(p, shape, S) {
  let [x, y, z] = p;
  const R = S.R;
  const r = shape.ring;
  if (r && r.a) {
    const h = x * r.u[0] + y * r.u[1] + z * r.u[2];
    const sAlong = 1 - r.a / (2 * R), sAcross = 1 + r.a / (4 * R);
    const px = x - h * r.u[0], py = y - h * r.u[1], pz = z - h * r.u[2];
    x = px * sAcross + h * sAlong * r.u[0];
    y = py * sAcross + h * sAlong * r.u[1];
    z = pz * sAcross + h * sAlong * r.u[2];
  }
  for (const q of shape.patches) {
    if (!(q.d > 0)) continue;
    const u = q.u;
    const h = x * u[0] + y * u[1] + z * u[2];
    const plane = R - q.d;
    if (h > plane) {
      x -= (h - plane) * u[0];
      y -= (h - plane) * u[1];
      z -= (h - plane) * u[2];
    } else {
      // (the sides out, most at the waist across the patch: the air pushed from the patch)
      const px = x - h * u[0], py = y - h * u[1], pz = z - h * u[2];
      const L = Math.hypot(px, py, pz);
      if (L > 1e-9) {
        const s = (S.bulge * q.d * Math.max(0, 1 - (h / R) ** 2)) / L;
        x += px * s;
        y += py * s;
        z += pz * s;
      }
    }
  }
  return [x, y, z];
}

/** The time (s) from a hit until its drawn squash is under 5 % of its peak: the hold, then the ring rung down. */
export function springBackTime(S, peak, ring) {
  if (!(peak > 0)) return 0;
  const w = 2 * Math.PI * S.ring.hz, z = S.ring.zeta;
  const below = 0.05 * peak;
  return S.ring.hold + (ring > below ? Math.log(ring / below) / (z * w) : 0);
}
