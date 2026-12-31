import RIDE from '../files/rules/animalRide.json' with { type: 'json' };
import { TACK, tackKind, tackWorn, tackScale } from './animalTack.js';
import { ANIMAL_TACK } from '../ai/agentKit.js';

/**
 * Riders on an animal's seats (FEAT-480, WP-ANIMALRIDE; the user: "allow adding an animal as a vehicle for the people (eg.
 * elephant with many people on it in a saddle)"): the seats of the tack it wears that has seats (kit.json animalTack:
 * seats, the elephant's howdah), each an anchor of src/files/rules/animalTack.json (anchors.elephant: the mahout's on its
 * neck, seat1 to seat6 on the howdah's benches) and its rider's way of sitting (src/files/rules/animalRide.json seats).
 * The renderer puts each anchor where the animal's bones carry it each frame it is drawn (render/animalTack.js publish:
 * e.tackLocal, in the animal's own frame, so a rider follows its gait's rise and fall and its roll, and stays on it however
 * it moves after); where it is not drawn (far off, a test, the server) the anchor's rest place. Pure logic, no three.js.
 *
 *   RIDE                     the rules (src/files/rules/animalRide.json)
 *   seatTack(a)              the key of the tack it wears that has seats ('howdah'), or null
 *   rideSeats(a)             its seats ([{ anchor, role, how, label, face }]), or null
 *   seatAnchor(a, name)      an anchor's world place now: its posed place in its own frame (e.tackLocal) turned and moved
 *                            with it, else its rest place
 *   seatPlace(a, k)          where its rider of seat k goes: { hips, root (his feet's level), yaw, anim, how, role } or null
 *   astrideSeat(a, k)        a rider astride at seat k (the mahout): { hips, feet: { L, R }, knee: { L, R }, thigh, across }
 *                            (sim/mounts.js astrideOn's shape: render/enemies.js mountIK), or null
 */
export { RIDE };
const DEG = Math.PI / 180;

/** The key of the tack it wears that has seats (the howdah), or null. */
export function seatTack(a) {
  if (!a || typeof a !== 'object' || !tackKind(a)) return null;
  for (const t of tackWorn(a)) if (ANIMAL_TACK[t.key]?.seats && Array.isArray(RIDE.seats[t.key])) return t.key;
  return null;
}
/** Its seats, or null (no tack with seats). */
export const rideSeats = (a) => {
  const k = seatTack(a);
  return k ? RIDE.seats[k] : null;
};

/** A point of its own frame (m; its left +x, ahead +z) in the world, turned by its yaw. */
function ownPoint(a, q) {
  const y = a.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  return [a.p[0] + q[0] * c + q[2] * s, a.p[1] + q[1], a.p[2] - q[0] * s + q[2] * c];
}
/** A world point in its own frame (the inverse of ownPoint). */
export function toOwn(a, P) {
  const y = a.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  const dx = P[0] - a.p[0], dz = P[2] - a.p[2];
  return [dx * c - dz * s, P[1] - a.p[1], dx * s + dz * c];
}

/** An anchor's place in its own frame: the renderer's posed one (e.tackLocal) near its rest, else its rest (× its scale). */
function ownAnchor(a, name) {
  const kind = tackKind(a);
  const A = TACK.anchors[kind]?.[name];
  if (!A) return null;
  const s = tackScale(a);
  const rest = [A.rest[0] * s, A.rest[1] * s, A.rest[2] * s];
  const P = a.tackLocal?.[name];
  if (Array.isArray(P) && Math.hypot(P[0] - rest[0], P[1] - rest[1], P[2] - rest[2]) < 0.5 * s + 0.2) return P;
  return rest;
}
/** An anchor's world place now (see the top), or null. */
export function seatAnchor(a, name) {
  if (!a?.p) return null;
  const q = ownAnchor(a, name);
  return q ? ownPoint(a, q) : null;
}

/** Where its rider of seat k goes (see the top), or null (no seats; a seat with no anchor: the horse's own saddle). */
export function seatPlace(a, k = 0) {
  const S = rideSeats(a);
  if (!S?.length) return null;
  const s = S[Math.max(0, Math.min(k, S.length - 1))];
  if (!s.anchor) return null;
  const hips = seatAnchor(a, s.anchor);
  if (!hips) return null;
  const astride = s.how === 'astride';
  const drop = RIDE.sit.drop;
  return {
    hips,
    root: [hips[0], hips[1] - drop, hips[2]],
    yaw: (a.yaw ?? 0) + (s.face ?? 0) * DEG,
    anim: astride ? RIDE.astride.anim : RIDE.sit.anim,
    how: s.how,
    role: s.role,
  };
}

/** A rider astride at seat k (the mahout on its neck; see the top), or null. */
export function astrideSeat(a, k = 0) {
  const S = rideSeats(a);
  const s = S?.[k];
  if (!s || s.how !== 'astride' || !s.anchor) return null;
  const hips = seatAnchor(a, s.anchor);
  if (!hips) return null;
  const T = RIDE.astride, St = T.stirrup, K = T.knee;
  const sz = a.size ?? 1, y = a.yaw ?? 0, c = Math.cos(y), sn = Math.sin(y);
  const dir = (q) => {
    const v = [q[0] * c + q[2] * sn, q[1], -q[0] * sn + q[2] * c];
    const n = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / n, v[1] / n, v[2] / n];
  };
  // (his feet: across and ahead by its size; their height under his hips his leg's, as a horse's stirrups)
  const foot = (x) => {
    const p = ownPoint(a, [x * sz, 0, St[2] * sz]);
    p[1] = hips[1] - St[1];
    return p;
  };
  return { hips, feet: { L: foot(St[0]), R: foot(-St[0]) }, knee: { L: dir(K), R: dir([-K[0], K[1], K[2]]) }, thigh: T.thigh, across: St[0] * sz };
}
