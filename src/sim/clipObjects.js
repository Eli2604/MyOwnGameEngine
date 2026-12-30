/**
 * Clips that keep their object (FEAT-456 WP-SKILLDOOR; docs/engine/editor/animation-editor.md#clips-that-keep-their-object):
 * the interaction clips (a curtain drawn aside, a door opened by its handle or slid, walked through, closed behind him,
 * a car got into and out of) each name the object they are played with, where it stands in the clip's frame and how it
 * moves over the clip. The data: src/files/rules/clipObjects.json. Pure: no three.js.
 *
 * The clip's frame is the figure's at the clip's start: x his left, y up from his feet, z ahead (m). The figure is
 * played in place (the Rig, the clip editor); the step the clip carries him is its travel, and what is drawn with it
 * (rig/clipObjectPreview.js) is moved back by it, so the object goes by him as it would; in the world the walk
 * (sim/doorWalk.js) moves him by it.
 *
 *   CLIP_OBJECT_RULES          the rules file
 *   CLIP_OBJECT_CLIPS          the clip names that keep an object
 *   clipObjectOf(name)         → the clip's entry ({ label, object, open, gather, travel, hand }) or null
 *   clipLength(name)           its length (s); startOf(K, up) when a track first rises (falls)
 *   keyAt(K, t)                a [[t, v]] track at t, eased (smoothstep) between its keys, held past its ends
 *   travelAt(K, t)             a [[t, x, z]] track at t → [x, z]
 *   clipObjectState(name, t)   → { type, open, gather, travel: [x, z], hand: { s, w } | null } or null
 *   leafToClip(obj, q)         a point of the door's leaf frame (x along it from the hinge, z its swing side) → the clip's frame
 *   handleAt(name, t)          the door's handle at t, in his frame at t (the clip's frame less its travel) → [x, y, z] or null
 *   handTarget(name, t)        the wrist's target and weight at t: { s, p, w } (p kept within the arm's reach) or null
 */
import RULES from '../files/rules/clipObjects.json' with { type: 'json' };

export const CLIP_OBJECT_RULES = RULES;
export const CLIP_OBJECT_CLIPS = Object.keys(RULES.clips ?? {});

const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const num = (v, d = 0) => (Number.isFinite(+v) && v !== null ? +v : d);

/** The clip's entry, or null. */
export function clipObjectOf(name) {
  return (name && RULES.clips?.[name]) || null;
}

/** A clip's length (s): its tracks' last key (a car's clip: its span). */
export function clipLength(name) {
  const C = clipObjectOf(name);
  if (!C) return 0;
  let L = C.object?.span ?? 0;
  for (const k of ['open', 'gather', 'travel']) for (const q of C[k] ?? []) L = Math.max(L, q[0]);
  for (const q of C.hand?.w ?? []) L = Math.max(L, q[0]);
  return L;
}

/** The time a track first starts to rise from its first value (up) or to fall (down): when the door begins to move. */
export function startOf(K, up = true) {
  if (!Array.isArray(K)) return 0;
  for (let i = 1; i < K.length; i++) if (up ? K[i][1] > K[i - 1][1] : K[i][1] < K[i - 1][1]) return K[i - 1][0];
  return 0;
}

/** A track's value at t ([[t, v], …]): eased between keys, held before the first and after the last. */
export function keyAt(K, t, d = 0) {
  if (!Array.isArray(K) || !K.length) return d;
  if (t <= K[0][0]) return num(K[0][1], d);
  for (let i = 1; i < K.length; i++) {
    if (t <= K[i][0]) {
      const [t0, v0] = K[i - 1], [t1, v1] = K[i];
      return v0 + (v1 - v0) * sm((t - t0) / (t1 - t0 || 1));
    }
  }
  return num(K[K.length - 1][1], d);
}

/** The travel at t ([[t, x, z], …] → [x, z]). */
export function travelAt(K, t) {
  if (!Array.isArray(K) || !K.length) return [0, 0];
  return [keyAt(K.map((k) => [k[0], k[1]]), t), keyAt(K.map((k) => [k[0], k[2]]), t)];
}

/** What the clip's object is doing at t: { type, open, gather, travel, hand } (null: the clip keeps none). */
export function clipObjectState(name, t) {
  const C = clipObjectOf(name);
  if (!C) return null;
  return {
    type: C.object?.type ?? null,
    open: keyAt(C.open, t),
    gather: keyAt(C.gather, t),
    travel: travelAt(C.travel, t),
    hand: C.hand ? { s: C.hand.s === 'R' ? 'R' : 'L', w: Math.max(0, Math.min(1, keyAt(C.hand.w, t))) } : null,
  };
}

/** A point of the door's leaf frame (x along the leaf from its hinge, y up, z its swing side) in the clip's frame. */
export function leafToClip(obj, q) {
  const p = obj?.pivot ?? [0, 0, 0];
  const back = Math.abs(num(obj?.turn) % 360) === 180;
  return back ? [p[0] - q[0], p[1] + q[1], p[2] - q[2]] : [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
}

/** Which face of the leaf he is on at the clip's start (−1: the side it swings away from, +1: the side it swings to). */
function faceSide(obj) {
  const p = obj?.pivot ?? [0, 0, 0];
  const back = Math.abs(num(obj?.turn) % 360) === 180;
  // (his place at the clip's start, the origin, in the leaf's frame)
  const z = back ? p[2] : -p[2];
  return Math.sign(z) || -1;
}

/** The door's handle at t in his frame at t (the clip's frame less his travel), or null (no door). */
export function handleAt(name, t) {
  const C = clipObjectOf(name);
  const T = C?.object?.type;
  if (T !== 'door' && T !== 'doorSliding') return null;
  const D = RULES.door;
  const u = keyAt(C.open, t);
  const r = D.W - D.handleIn;
  const f = faceSide(C.object) * D.face;
  let q;
  if (T === 'door') {
    const a = D.openAngle * u;
    q = [r * Math.cos(a) - f * Math.sin(a), D.handleY, r * Math.sin(a) + f * Math.cos(a)];
  } else q = [r - D.slide * D.W * u, D.handleY, f];
  const p = leafToClip(C.object, q);
  const [tx, tz] = travelAt(C.travel, t);
  return [p[0] - tx, p[1], p[2] - tz];
}

/** The wrist's target at t: the handle, within the arm's reach of his shoulder, and how much the hand is on it. */
export function handTarget(name, t) {
  const C = clipObjectOf(name);
  const h = handleAt(name, t);
  if (!C?.hand || !h) return null;
  const s = C.hand.s === 'R' ? 'R' : 'L';
  const [sx, sy] = RULES.shoulder ?? [0.19, 1.42];
  const sh = [s === 'L' ? sx : -sx, sy, 0];
  const d = [h[0] - sh[0], h[1] - sh[1], h[2] - sh[2]];
  const L = Math.hypot(d[0], d[1], d[2]) || 1;
  const k = Math.min(1, (RULES.reach ?? 0.66) / L);
  return { s, p: [sh[0] + d[0] * k, sh[1] + d[1] * k, sh[2] + d[2] * k], w: Math.max(0, Math.min(1, keyAt(C.hand.w, t))) * (k < 1 ? Math.max(0, 1 - (L - (RULES.reach ?? 0.66)) * 3) : 1) };
}
