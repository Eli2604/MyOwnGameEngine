/**
 * The birds' small doings (WP-BIRDS3, AAA-11; numbers in src/files/rules/birds.json; docs/engine/creatures/animal-life.md,
 * the magpie and the mallard):
 *
 *   perchSpot(topAt, p, seed, P)        → a raised top near p a grounded bird can flutter up onto (a fence's rail, a
 *                                         perch, a roost, a wall's top): [x, y, z] or null. topAt(x, z, fromY) → the
 *                                         top under fromY there (sim/animals.js groundAt), or null.
 *   downSpot(topAt, p, seed, P, away)   → the ground within reach below a perched bird ([x, y, z] or null; away: a
 *                                         way [dx, dz] to prefer, from a fright)
 *   flutterLeap(from, to, P, perch)     → a.leap for the hop: { from, to, t, T, h, kind: 'flutter', perch }
 *   flutterAt(L, P)                     → where it is along it and how its wings go: { p, f, anim, done }
 *   preenStroke(t, seed, P)             → the beak's stroke through a feather: { side, k (0..1 along it, root to tip),
 *                                         on (in a stroke), which (0..1 along the wing's row: which feather), yaw, pitch }
 *   floatY(surface, size, P)            → a swimming bird's feet's height on water
 *
 * Pure: no three.js, no DOM; nothing from render/ or models/.
 */
import RULES from '../files/rules/birds.json' with { type: 'json' };

export const PERCH_HOP = RULES.perchHop;
export const BIRD_PREEN = RULES.preen;
export const BIRD_SWIM = RULES.swim;

const TAU = Math.PI * 2;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, k) => a + (b - a) * k;
const frac = (x) => x - Math.floor(x);

/** The spots on its rings round p (each ring's turn by its seed: two birds do not try the same spots). */
function* ringSpots(p, seed, P) {
  const n = Math.max(3, P.around | 0);
  for (let r = 0; r < P.rings.length; r++) {
    const R = Math.min(P.rings[r], P.reach);
    const turn = frac((seed ?? 0.37) * 7.31 + r * 0.379) * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU;
      yield [p[0] + Math.cos(a) * R, p[2] + Math.sin(a) * R, R];
    }
  }
}

/** A raised top minUp..maxUp m over its feet within reach (the nearest ring first), or null. */
export function perchSpot(topAt, p, seed, P = PERCH_HOP) {
  for (const [x, z] of ringSpots(p, seed, P)) {
    const y = topAt(x, z, p[1] + P.maxUp + 0.15);
    if (y == null) continue;
    const up = y - p[1];
    if (up >= P.minUp && up <= P.maxUp) return [x, y, z];
  }
  return null;
}

/** The ground below a perched bird within reach (at least minDown below; away from a fright first), or null. */
export function downSpot(topAt, p, seed, P = PERCH_HOP, away = null) {
  let best = null;
  for (const [x, z, R] of ringSpots(p, seed, P)) {
    const y = topAt(x, z, p[1] - P.minDown + 0.05);
    if (y == null || p[1] - y < P.minDown || p[1] - y > P.maxUp + 0.6) continue;
    // (away from the fright the best; else the nearest)
    const score = away ? ((x - p[0]) * away[0] + (z - p[2]) * away[1]) / R : -R;
    if (!best || score > best.score) best = { p: [x, y, z], score };
    if (!away) break;
  }
  return best?.p ?? null;
}

/** The hop up (or down) as a leap along an arc (sim/animals.js steps it: flutterAt). perch: what it lands on ('roost' or null). */
export function flutterLeap(from, to, P = PERCH_HOP, perch = null) {
  const rise = Math.abs(to[1] - from[1]);
  return { from: from.slice(), to: to.slice(), t: 0, T: P.time + P.perM * rise, h: P.arc + Math.max(0, to[1] - from[1]) * 0.25, kind: 'flutter', perch };
}

/** Where it is along its hop now (L.t its time), and its wings: beating hard (takeoff) then spread to land. */
export function flutterAt(L, P = PERCH_HOP) {
  const f = clamp01(L.t / Math.max(1e-3, L.T));
  // (the arc over the line from its start to its end: up early, settling onto it)
  const e = 1 - (1 - f) * (1 - f);
  const lift = 4 * (L.h ?? P.arc) * f * (1 - f);
  const p = [lerp(L.from[0], L.to[0], f), lerp(L.from[1], L.to[1], e) + lift, lerp(L.from[2], L.to[2], f)];
  return { p, f, anim: f < P.flapUntil ? 'takeoff' : 'land', done: f >= 1 };
}

/**
 * The beak's stroke through one feather (preening): a stroke of `stroke` s from its root to its tip, a pause, the next
 * feather along the row; the side (its wing: 1 its left, -1 its right) changing every `turn` strokes, by its seed.
 */
export function preenStroke(t, seed = 0.37, P = BIRD_PREEN) {
  const cyc = P.stroke + P.pause;
  const s = t / cyc + frac(seed * 3.7) * 7;
  const n = Math.floor(s), u = (s - n) * cyc;
  const on = u < P.stroke;
  const k = on ? u / P.stroke : 1 - (u - P.stroke) / Math.max(1e-3, P.pause);
  const side = Math.floor(n / Math.max(1, P.turn) + seed * 5) % 2 === 0 ? 1 : -1;
  // (the feathers in turn along the row, a different one each stroke)
  const which = frac(n * 0.618 + seed * 1.3);
  const kk = clamp01(k);
  return { side, k: kk, on, which, n, yaw: lerp(P.yaw[0], P.yaw[1], kk), pitch: lerp(P.pitch[0], P.pitch[1], kk) + (on ? P.nibble * Math.sin(t * TAU * P.nibbleHz) : 0) };
}

/** A swimming bird's feet's height on water (its feet under the surface by its draft, × its size; a bob on the ripples). */
export function floatY(surface, size = 1, t = 0, seed = 0, P = BIRD_SWIM) {
  return surface - P.draft * size + P.bob * Math.sin(TAU * P.bobHz * t + seed * 11);
}
