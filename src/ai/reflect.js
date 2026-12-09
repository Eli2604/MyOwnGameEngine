/**
 * Seeing by reflection: mirrors, polished metal, dark glass, shop windows, a car's wing mirrors,
 * still water. Pure logic (no three.js), for ai/perception.js (perceive: a sight line may take one
 * bounce off a reflective surface), the guards and the squads (who see round a corner in a convex
 * mirror, or a man behind them in a shop window at night), and sim/surveil.js (who breaks a mirror
 * he thinks he is watched through).
 *
 * A surface (w.mirrors; models/mirror.js places them, sim/surveil.js adds the cars' wing mirrors):
 *   { kind, c (the middle of its face), n (unit, out of it), u (unit, across it), v (unit, up it),
 *     hw, hh (half its width and height, m), broken, backLight? (the light behind a pane: glass) }
 *
 * The bounce (bounceOf): a flat one by the law of reflection (the target mirrored through its
 * plane; the line from the eye to that image meets the plane inside the surface, or there is no
 * bounce); a convex one (a corner mirror, a car's wing mirror) shows a wide field: the point on its
 * dome whose normal halves the angle between eye and target, within CONVEX_FIELD of its axis, the
 * image small (it counts as further off: `shrink`).
 *
 * How well it shows (quality, 0..1): the surface's reflectance (a mirror ~0.9, polished steel ~0.55,
 * water and glass by the Fresnel term: little head on, much at a grazing angle), the angle (a flat
 * mirror seen edge-on shows less), its size as seen from the eye (a car's wing mirror from 4 m is
 * a speck), and for glass and water the light: the reflection is seen against what is behind the
 * pane, so a window shows little by day against a lit room and much at night against a dark one
 * (glassContrast). What is seen this way is less sure (REFLECT_K on the exposure: it takes longer
 * to make out, and where he is is a guess off the mirror's angle) and it works both ways: the
 * geometry is the same from either end, so whoever an agent sees in a mirror can see him in it.
 */

const { hypot, max, min, sqrt, abs } = Math;

/** The kinds of surface: reflectance (head on), how sharp the image is, flat or convex, how much it shrinks the image. */
export const REFLECTORS = {
  mirror: { label: 'Wall mirror', R: 0.9, sharp: 1, convex: false, shrink: 1 },
  convex: { label: 'Convex corner mirror', R: 0.85, sharp: 0.85, convex: true, shrink: 2.2 },
  metal: { label: 'Polished metal panel', R: 0.6, sharp: 0.55, convex: false, shrink: 1 },
  glass: { label: 'Glass pane', R: 0.08, sharp: 0.9, convex: false, shrink: 1, fresnel: true, glass: true },
  shopWindow: { label: 'Shop window', R: 0.1, sharp: 0.9, convex: false, shrink: 1, fresnel: true, glass: true },
  carMirror: { label: "A car's wing mirror", R: 0.85, sharp: 0.8, convex: true, shrink: 1.6 },
  carPaint: { label: "A car's dark paint", R: 0.06, sharp: 0.4, convex: false, shrink: 1.2, fresnel: true },
  water: { label: 'Still water', R: 0.02, sharp: 0.7, convex: false, shrink: 1, fresnel: true, water: true },
};
/** A reflected sighting's exposure against a direct one (less of him, less sharp, less sure). */
export const REFLECT_K = 0.6;
/** The furthest a reflected sighting counts (m, the way there and on). */
export const REFLECT_RANGE = 60;
/** How far off its axis a convex mirror still shows (rad). */
export const CONVEX_FIELD = 1.25;
/** Below this, nothing worth the name shows in it. */
export const MIN_Q = 0.03;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A surface from a centre, a normal and a size (u horizontal across it, v up it; water: flat). */
export function makeSurface(kind, c, n, width = 1, height = 1, extra = {}) {
  n = norm(n);
  let u = abs(n[1]) > 0.9 ? [1, 0, 0] : norm([n[2], 0, -n[0]]);
  const v = norm([n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]);
  return { kind, c: c.slice(), n, u, v, hw: width / 2, hh: height / 2, broken: false, ...extra };
}

/**
 * Where a sight line from eye to at bounces off S: { b (on its face), d1 (eye to it), d2 (it to
 * the target), cosI (the angle of incidence's cosine) } or null (no bounce on it: behind it, off
 * its edge, or out of a convex one's field).
 */
export function bounceOf(S, eye, at) {
  const K = REFLECTORS[S.kind] ?? REFLECTORS.mirror;
  const dE = dot(sub(eye, S.c), S.n), dA = dot(sub(at, S.c), S.n);
  if (dE < 0.05 || dA < 0.05) return null; // (both in front of it)
  let b;
  if (K.convex) {
    // the point of the dome whose normal halves the way to the eye and to the target
    const e = norm(sub(eye, S.c)), a = norm(sub(at, S.c));
    const h = norm([e[0] + a[0], e[1] + a[1], e[2] + a[2]]);
    if (dot(h, S.n) < Math.cos(CONVEX_FIELD)) return null;
    const r = min(S.hw, S.hh) * 0.5;
    b = [S.c[0] + h[0] * r * 0.3, S.c[1] + h[1] * r * 0.3, S.c[2] + h[2] * r * 0.3];
    const d1 = len(sub(b, eye)), d2 = len(sub(at, b));
    return { b, d1, d2, cosI: max(0, dot(h, e)) };
  }
  // flat: the target's image behind the plane, the line to it from the eye
  const t = dE / (dE + dA);
  b = [eye[0] + (at[0] - 2 * dA * S.n[0] - eye[0]) * t, eye[1] + (at[1] - 2 * dA * S.n[1] - eye[1]) * t, eye[2] + (at[2] - 2 * dA * S.n[2] - eye[2]) * t];
  const r = sub(b, S.c);
  if (abs(dot(r, S.u)) > S.hw || abs(dot(r, S.v)) > S.hh) return null;
  const d1 = len(sub(b, eye)), d2 = len(sub(at, b));
  return { b, d1, d2, cosI: dE / max(1e-6, d1) };
}

/** Schlick's Fresnel term: what a dielectric (glass, water, paint) reflects at an angle. */
export const fresnel = (R0, cosI) => R0 + (1 - R0) * (1 - max(0, min(1, cosI))) ** 5;

/**
 * Glass (a window, a shop window, a car's paint) shows a reflection against what is behind it: the
 * reflected light of this side (lightFront) against the light coming through it from the other
 * (lightBack): faint by day against a lit room, clear at night against a dark one. 0..1.
 */
export function glassContrast(R, lightFront, lightBack, T = 0.9) {
  const r = R * max(0.02, lightFront), t = T * max(0, lightBack);
  return r / (r + t + 1e-6);
}

/**
 * How well S shows the target to the eye at bounce g (0..1): its reflectance at that angle, the
 * angle, its size from the eye; glass against its back light (o.lightFront: the light this side,
 * default 1); still water only when it is still (S.ripple 0..1, or o.wind m/s).
 */
export function quality(S, g, o = {}) {
  if (!g || S.broken) return 0;
  const K = REFLECTORS[S.kind] ?? REFLECTORS.mirror;
  let R = K.fresnel ? fresnel(K.R, g.cosI) : K.R;
  if (K.glass || S.kind === 'carPaint') {
    // (the reflection seen against what shows through it)
    const front = o.lightFront ?? 1, back = S.backLight ?? (K.glass ? 0.35 : 0.05);
    R = glassContrast(R, front, back) * (0.6 + 0.4 * fresnel(0.04, g.cosI));
  }
  if (K.water) {
    const ripple = S.ripple ?? min(1, max(0, (o.wind ?? 0) - 1) / 4) + (o.rain ? 0.6 : 0);
    R *= max(0, 1 - ripple);
  }
  // seen edge-on a flat one shows less of itself; a convex one keeps its round face
  const angK = K.convex ? 1 : sqrt(max(0, g.cosI));
  // its size from the eye: a small mirror far off shows next to nothing
  const ang = (2 * min(S.hw, S.hh) * (K.convex ? 1 : max(0.2, g.cosI))) / max(0.3, g.d1);
  const sizeK = min(1, ang / 0.06);
  // (a cracked glass: S.clear, the web across the image)
  return max(0, min(1, R * K.sharp * angK * sizeK * (S.clear ?? 1)));
}

/** The effective distance of what is seen in it (m): the way there and on, a convex one's image smaller. */
export function reflectedDistance(S, g) {
  const K = REFLECTORS[S.kind] ?? REFLECTORS.mirror;
  return (g.d1 + g.d2) * K.shrink;
}

/** The point to trace the two legs to (just off its face, so its own voxel does not stop them). */
export function offFace(S, g, h = 0.25) {
  const k = min(0.1, 0.4 * h);
  return [g.b[0] + S.n[0] * k, g.b[1] + S.n[1] * k, g.b[2] + S.n[2] * k];
}

/**
 * The best reflected sight line from eye to at over the surfaces: { S, g, q, d (effective), trans,
 * b } or null. los(a, b) → bool or { clear, trans } (the same test as a direct line, each leg);
 * range: the most it may count as (m); view(b): how well the eye sees the bounce (0: not at all,
 * behind him: the mirror must be in his field of view); o: the light, wind (quality), h.
 */
export function reflectedSight(surfaces, eye, at, los, o = {}) {
  if (!surfaces?.length) return null;
  const range = o.range ?? Infinity;
  let best = null;
  const tries = [];
  for (const S of surfaces) {
    if (S.broken) continue;
    // (quick: both ends within range of it)
    const de = hypot(S.c[0] - eye[0], S.c[1] - eye[1], S.c[2] - eye[2]);
    if (de > range) continue;
    const g = bounceOf(S, eye, at);
    if (!g) continue;
    const d = reflectedDistance(S, g);
    if (d > range) continue;
    const view = o.view ? o.view(g.b) : 1;
    if (view <= 0) continue;
    const q = quality(S, g, o) * view;
    if (q < MIN_Q) continue;
    tries.push({ S, g, q, d });
  }
  // (the best first: at most a few traced)
  tries.sort((a, b) => b.q / (1 + b.d / 30) - a.q / (1 + a.d / 30));
  for (const T of tries.slice(0, o.maxTries ?? 3)) {
    const b = offFace(T.S, T.g, o.h);
    const r1 = los ? los(eye, b) : true;
    if (!(typeof r1 === 'object' ? r1.clear : r1)) continue;
    const r2 = los ? los(b, at) : true;
    if (!(typeof r2 === 'object' ? r2.clear : r2)) continue;
    const trans = (typeof r1 === 'object' ? r1.trans ?? 1 : 1) * (typeof r2 === 'object' ? r2.trans ?? 1 : 1);
    best = { ...T, trans, b };
    break;
  }
  return best;
}

/**
 * Whose view a point p is in through which surfaces, from the places `from` (the eyes of those
 * who might watch, or where the enemy is thought to be): [{ S, from, q }]. A man sneaking keeps
 * out of these (his own reflection), and one who thinks he is watched breaks the mirror.
 */
export function shownIn(surfaces, p, from, los, o = {}) {
  const out = [];
  for (const f of from) {
    const r = reflectedSight(surfaces, f, p, los, o);
    if (r) out.push({ S: r.S, from: f, q: r.q, d: r.d });
  }
  return out;
}

/** How much a point is on show in the surfaces to the watchers (0..1: the best of them). */
export function reflectionRisk(surfaces, p, from, los, o = {}) {
  let k = 0;
  for (const s of shownIn(surfaces, p, from, los, o)) k = max(k, s.q * (1 / (1 + s.d / 25)));
  return k;
}

/** Of the candidate points, the one least on show in the surfaces (ties: the first). */
export function leastShown(surfaces, cands, from, los, o = {}) {
  let best = cands[0], bk = Infinity;
  for (const c of cands) {
    const k = reflectionRisk(surfaces, c, from, los, o);
    if (k < bk - 1e-6) (bk = k), (best = c);
  }
  return { p: best, risk: bk };
}

/**
 * A car's reflective parts, in the world, from its pose (sim/cars.js: x, y (the ground), z, yaw;
 * its spec's length, width): the two wing mirrors (convex, facing back along its sides) and its
 * dark paint along each side. Its forward (cos yaw, −sin yaw), its right (sin yaw, cos yaw): sim/cars.js.
 */
export function carSurfaces(c) {
  const L = c.spec?.length ?? 4.4, W = c.spec?.width ?? 1.8;
  const yaw = c.yaw ?? 0;
  const f = [Math.cos(yaw), 0, -Math.sin(yaw)], r = [Math.sin(yaw), 0, Math.cos(yaw)];
  const y = (c.y ?? 0) + 1.05;
  const out = [];
  for (const s of [-1, 1]) {
    const p = [c.x + f[0] * L * 0.18 + r[0] * s * (W / 2 + 0.12), y, c.z + f[2] * L * 0.18 + r[2] * s * (W / 2 + 0.12)];
    out.push(makeSurface('carMirror', p, [-f[0] + r[0] * s * 0.35, 0, -f[2] + r[2] * s * 0.35], 0.2, 0.13, { car: c }));
    const q = [c.x + r[0] * s * (W / 2), (c.y ?? 0) + 0.7, c.z + r[2] * s * (W / 2)];
    out.push(makeSurface('carPaint', q, [r[0] * s, 0, r[2] * s], L * 0.8, 0.6, { car: c, backLight: 0.02 }));
  }
  return out;
}
