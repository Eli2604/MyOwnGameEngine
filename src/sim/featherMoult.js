/**
 * The moult's gaps and the feathers a hit sheds (WP-BIRDS3, AAA-11; numbers in src/files/rules/coats.json feathers.moult
 * and feathers.shed; docs/engine/creatures/animal-life.md, the moult and shed feathers):
 *
 *   moultWindow(species)                 → [first day, last day] of its moult (the north's days of the year)
 *   moultProgress(day, species, share)   → how far through its moult a bird is (0..1), or -1 out of it; share 0..1 its
 *                                          own (each bird a little apart from the others: spread days)
 *   moultLength(card, m, seed, species)  → the share of its length a feather has now (1 whole, 0 dropped, between: a pin
 *                                          feather growing in). card: { tract ('primaries', 'secondaries', 'tail',
 *                                          'coverts', 'back', 'breast', or null: the head's, the neck's), k (0..1 along
 *                                          its row), outer (a tail feather's 0 centre .. 1 outer), x, y, z (its root) }
 *   shedBurst(n, from, seed, opts)       → n loose feathers thrown off a bird hit at `from` [x, y, z] (its ground under:
 *                                          opts.ground; opts.vel the bird's own): [{ p, v, t, ground, phase, spin, tumble,
 *                                          contour }]
 *   shedCount(kg, dead)                  → how many a hit sheds
 *   stepShed(f, dt, wind)                → a loose feather this step (falling, rocking, drifting with the wind [vx, vz];
 *                                          lying once down); → false when it is gone
 *
 * Pure: no three.js, no DOM; nothing from render/ or models/.
 */
import RULES from '../files/rules/coats.json' with { type: 'json' };

export const FEATHER_MOULT = RULES.feathers.moult;
export const FEATHER_SHED = RULES.feathers.shed;

const TAU = Math.PI * 2;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const frac = (x) => x - Math.floor(x);
const hash = (a, b = 0, c = 0) => frac(Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453);

/** A species' moult's window (days of the year). */
export const moultWindow = (species, M = FEATHER_MOULT) => M.window[species] ?? M.window.default;

/** How far through its moult a bird is on day `day` (0..1), or -1 when it is not moulting. share: its own 0..1. */
export function moultProgress(day, species, share = 0.5, M = FEATHER_MOULT) {
  const [a0, b0] = moultWindow(species, M);
  const shift = (share - 0.5) * 2 * M.spread;
  const a = a0 + shift, b = b0 + shift;
  const len = (b - a + 365) % 365 || 365;
  const d = (((day - a) % 365) + 365) % 365;
  return d <= len ? d / len : -1;
}

/** A feather's share of its length at time t of its own drop (t0): whole before, gone for gap, regrowing over grow. */
function regrow(m, t0, M) {
  if (m < t0) return 1;
  const u = m - t0;
  if (u < M.gap) return 0;
  return Math.min(1, M.pin + ((1 - M.pin) * (u - M.gap)) / M.grow);
}

/** The share of its length a feather has now in a moult m (0..1; -1: none, whole). */
export function moultLength(card, m, seed = 0, species = null, M = FEATHER_MOULT) {
  if (!(m >= 0) || !card) return 1;
  const span = Math.max(0, 1 - M.gap - M.grow);
  const all = species && M.simultaneous.includes(species);
  switch (card.tract) {
    case 'primaries':
      // (from the wrist out: k 0 at the wrist)
      return regrow(m, all ? 0.1 : (card.k ?? 0) * span, M);
    case 'secondaries':
      // (from the wrist in: the layout's k 0 is the outer one, at the wrist)
      return regrow(m, all ? 0.1 : (card.k ?? 0) * span, M);
    case 'tail':
      // (from the centre out, a pair at a time)
      return regrow(m, (card.outer ?? 0) * span, M);
    default: {
      // the body's, the coverts', the head's: patchy, each by its own seed; a share of them out at any time
      const h = hash(seed * 13.1, (card.x ?? 0) * 517 + (card.k ?? 0) * 3.3, (card.y ?? 0) * 233 + (card.z ?? 0) * 97);
      if (h > M.share / Math.max(1e-3, M.patch)) return 1;
      // (its own drop within the moult)
      const t0 = hash(h * 91.7, seed) * Math.max(0, 1 - M.patch);
      if (m < t0 || m > t0 + M.patch) return 1;
      const u = (m - t0) / M.patch;
      return u < 0.3 ? 0 : Math.min(1, M.pin + ((1 - M.pin) * (u - 0.3)) / 0.7);
    }
  }
}

/** How many feathers a hit sheds (its mass: a heavier bird more; dead: its own count). */
export function shedCount(kg = 0.5, dead = false, S = FEATHER_SHED) {
  return Math.min(S.max, Math.round((dead ? S.dead : S.count) + S.perKg * Math.max(0, kg)));
}

/** n loose feathers thrown off a bird at `from` (opts: ground (the ground under it), vel (its own), seed). */
export function shedBurst(n, from, seed = 0, { ground = from[1], vel = [0, 0, 0] } = {}, S = FEATHER_SHED) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i, 1) * TAU, s = S.speed * (0.4 + 0.6 * hash(seed, i, 2));
    out.push({
      p: [from[0] + Math.cos(a) * 0.04, from[1] + 0.05 * hash(seed, i, 3), from[2] + Math.sin(a) * 0.04],
      v: [vel[0] * 0.5 + Math.cos(a) * s, vel[1] * 0.5 + S.up * (0.3 + 0.7 * hash(seed, i, 4)), vel[2] * 0.5 + Math.sin(a) * s],
      t: 0,
      ground,
      phase: hash(seed, i, 5) * TAU,
      spin: (hash(seed, i, 6) - 0.5) * 2 * S.spin,
      tumble: (hash(seed, i, 7) - 0.5) * S.spin,
      yaw: a,
      contour: hash(seed, i, 8) < S.contour,
      down: -1,
      i,
    });
  }
  return out;
}

/**
 * A loose feather this step: its throw damped fast by the air (it is light), then falling at its terminal speed,
 * rocking side to side as it falls (swing at hz), carried by the wind (drift ×); once on the ground it lies there,
 * fading after life s. → false when gone. f.rock: its rock now (−1..1, for its tilt); f.fade 0..1.
 */
export function stepShed(f, dt, wind = [0, 0], S = FEATHER_SHED) {
  f.t += dt;
  if (f.down >= 0) {
    f.down += dt;
    f.fade = clamp01((f.down - S.life) / S.fade);
    return f.down < S.life + S.fade;
  }
  // (the throw damped by the air: a feather's drag is most of its weight at a walking pace)
  const k = Math.exp(-dt * 6);
  f.v[0] = f.v[0] * k + wind[0] * S.drift * (1 - k);
  f.v[2] = f.v[2] * k + wind[1] * S.drift * (1 - k);
  f.v[1] = f.v[1] * k - S.fall * (1 - k);
  f.rock = Math.sin(f.phase + TAU * S.hz * f.t);
  const sx = Math.cos(f.yaw) * S.swing * TAU * S.hz * Math.cos(f.phase + TAU * S.hz * f.t);
  const sz = Math.sin(f.yaw) * S.swing * TAU * S.hz * Math.cos(f.phase + TAU * S.hz * f.t);
  f.p[0] += (f.v[0] + sx) * dt;
  f.p[1] += f.v[1] * dt;
  f.p[2] += (f.v[2] + sz) * dt;
  f.yaw += f.spin * dt * 0.3;
  f.fade = 0;
  if (f.p[1] <= f.ground) (f.p[1] = f.ground), (f.down = 0), (f.rock = 0);
  return true;
}
