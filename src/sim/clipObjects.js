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
 *   clipObjectState(name, t)   → { type, open, gather, travel: [x, z], held, hand: { s, w } | null } or null
 *                              (held: a thing held in his hand, the phone's clips, FEAT-458 WP-PHONECALL: 0 in his pocket
 *                              .. 1 in his hand; the figure draws it, operator/phoneHold.js)
 *   leafToClip(obj, q)         a point of the door's leaf frame (x along it from the hinge, z its swing side) → the clip's frame
 *   handleAt(name, t)          the door's handle at t, in his frame at t (the clip's frame less its travel) → [x, y, z] or null
 *   handTarget(name, t)        the wrist's target and weight at t: { s, p, w } (p kept within the arm's reach) or null
 *
 * Stage 2 (WP-DOORS2):
 *   pivotFor(name, W)          the door's pivot in the clip's frame for a leaf (a double: an opening) W m wide (its
 *                              object.widen: free, openEnd, hinge, middle) → [x, y, z]
 *   handleAt(name, t, o)       o: { W (the leaf's width), hand ('hand' | 'hand2': which hand's grip) }; a double's
 *                              leaves (doorDouble), a grip along the leaf (hand.r) and at a height (hand.y)
 *   handTargets(name, t, o)    every hand's target at t: [{ s, p, w, leaf }] (a double's two)
 *   setClipObjectTracks(name, tracks)   the clip's tracks (open, gather, travel, held, hand.w …) edited (the Rig's clip
 *                              editor: rig/clipObjectEdits.js), over the rules' (null: back to them)
 *   clipObjectTracks(name)     the tracks as they are now (edited or the rules') → { open, gather, travel, held, hand, hand2 }
 *   vehicleClip(name, kind)    a car clip's part clip on vehicle kind (car, suv, van: its own getIn / getOut, its times
 *                              scaled by the two clips' lengths) → { id, from, span } or null
 */
import RULES from '../files/rules/clipObjects.json' with { type: 'json' };

export const CLIP_OBJECT_RULES = RULES;
export const CLIP_OBJECT_CLIPS = Object.keys(RULES.clips ?? {});

const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const num = (v, d = 0) => (Number.isFinite(+v) && v !== null ? +v : d);

/** The tracks edited in the Rig's clip editor, by clip (over the rules' own). */
const EDITED = new Map();
const TRACKS = ['open', 'gather', 'travel', 'held'];

/** The clip's entry (its edited tracks over the rules'), or null. */
export function clipObjectOf(name) {
  const C = (name && RULES.clips?.[name]) || null;
  const E = C && EDITED.get(name);
  if (!E) return C;
  const out = { ...C };
  for (const k of TRACKS) if (E[k]) out[k] = E[k];
  for (const h of ['hand', 'hand2']) if (E[h] && C[h]) out[h] = { ...C[h], w: E[h] };
  return out;
}

/** The clip's tracks edited (the Rig's clip editor): { open, gather, travel, hand, hand2 (the hands' weights) }; null: the rules' again. */
export function setClipObjectTracks(name, tracks) {
  if (!RULES.clips?.[name]) return false;
  if (!tracks) return EDITED.delete(name);
  const ok = (K) => Array.isArray(K) && K.length > 0 && K.every((q) => Array.isArray(q) && q.every((v) => Number.isFinite(+v)));
  const E = {};
  for (const k of [...TRACKS, 'hand', 'hand2']) if (ok(tracks[k])) E[k] = tracks[k].map((q) => q.map(Number)).sort((a, b) => a[0] - b[0]);
  EDITED.set(name, E);
  return true;
}

/** The clip's tracks as they are now (copies): { open, gather, travel, hand, hand2 } (the hands: their weights' keys). */
export function clipObjectTracks(name) {
  const C = clipObjectOf(name);
  if (!C) return null;
  const cp = (K) => (Array.isArray(K) ? K.map((q) => q.slice()) : null);
  return { open: cp(C.open), gather: cp(C.gather), travel: cp(C.travel), held: cp(C.held), hand: cp(C.hand?.w), hand2: cp(C.hand2?.w), edited: EDITED.has(name) };
}

/** A clip's length (s): its tracks' last key (a car's clip: its span). */
export function clipLength(name) {
  const C = clipObjectOf(name);
  if (!C) return 0;
  let L = C.object?.span ?? 0;
  for (const k of TRACKS) for (const q of C[k] ?? []) L = Math.max(L, q[0]);
  for (const h of ['hand', 'hand2']) for (const q of C[h]?.w ?? []) L = Math.max(L, q[0]);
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
    // (a thing held in his hand, FEAT-458: 0 in his pocket .. 1 in his hand; none: 0)
    held: keyAt(C.held, t),
    hand: C.hand ? { s: C.hand.s === 'R' ? 'R' : 'L', w: Math.max(0, Math.min(1, keyAt(C.hand.w, t))) } : null,
  };
}

/** A point of the door's leaf frame (x along the leaf from its hinge, y up, z its swing side) in the clip's frame. */
export function leafToClip(obj, q) {
  const p = obj?.pivot ?? [0, 0, 0];
  const back = Math.abs(num(obj?.turn) % 360) === 180;
  return back ? [p[0] - q[0], p[1] + q[1], p[2] - q[2]] : [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
}

/** The width the clip's door is made for: a leaf's (door.W), a double's opening (double.W). */
export const madeWidth = (type) => (type === 'doorDouble' ? RULES.double?.W ?? 1.8 : RULES.door.W);

/**
 * The door's pivot in the clip's frame for a leaf (a double: its opening) W m wide, by its object.widen (WP-DOORS2: wider
 * leaves stood at by their own width): free, the hinge moved away along the shut leaf (he keeps his place in from its
 * handle); openEnd, back along the open leaf (its free end, the handle, where the clip has it); middle, a double's two
 * hinges out by half each (he keeps the middle); hinge (or none), as the clip has it.
 */
export function pivotFor(name, W = null) {
  const C = clipObjectOf(name);
  const ob = C?.object ?? {};
  const p = (ob.pivot ?? ob.at ?? [0, 0, 0]).slice();
  const T = ob.type;
  if (W == null || !(T === 'door' || T === 'doorSliding' || T === 'doorDouble')) return p;
  const dW = W - madeWidth(T);
  const dir = Math.abs(num(ob.turn) % 360) === 180 ? -1 : 1;
  if (ob.widen === 'free') p[0] -= dW * dir;
  else if (ob.widen === 'middle') p[0] -= (dW / 2) * dir;
  else if (ob.widen === 'openEnd') p[2] -= dW * dir;
  return p;
}

/** Which face of the leaf he is on at the clip's start (−1: the side it swings away from, +1: the side it swings to). */
function faceSide(obj) {
  const p = obj?.pivot ?? [0, 0, 0];
  const back = Math.abs(num(obj?.turn) % 360) === 180;
  // (his place at the clip's start, the origin, in the leaf's frame)
  const z = back ? p[2] : -p[2];
  return Math.sign(z) || -1;
}

/**
 * A grip on the door's leaf at openness u, in the leaf's frame: the hand's (hand.r along the leaf from its hinge, default
 * the handle; hand.y high, default the handle's), on the face he is on. A double: leaf L hinged at x 0, R at its far side,
 * each W / 2 wide, both swinging to +z. → [x, y, z]
 */
export function gripOnLeaf(type, u, H = {}, side = -1, W = null) {
  const D = RULES.door;
  const Wl = type === 'doorDouble' ? (W ?? madeWidth(type)) / 2 : W ?? D.W;
  const r = H.r ?? Wl - D.handleIn;
  const y = H.y ?? D.handleY;
  const f = side * D.face;
  if (type === 'doorSliding') return [r - D.slide * Wl * u, y, f];
  const a = D.openAngle * u;
  const q = [r * Math.cos(a) - f * Math.sin(a), y, r * Math.sin(a) + f * Math.cos(a)];
  if (type === 'doorDouble' && H.leaf === 'R') q[0] = 2 * Wl - q[0];
  return q;
}

/**
 * The door's handle at t in his frame at t (the clip's frame less his travel), or null (no door). o: { W (the leaf's or
 * the double's width: the clip's own by default), hand ('hand' or 'hand2': whose grip) }.
 */
export function handleAt(name, t, o = {}) {
  const C = clipObjectOf(name);
  const T = C?.object?.type;
  if (T !== 'door' && T !== 'doorSliding' && T !== 'doorDouble') return null;
  const H = C[o.hand ?? 'hand'] ?? {};
  const q = gripOnLeaf(T, keyAt(C.open, t), H, faceSide(C.object), o.W ?? null);
  const p = leafToClip({ ...C.object, pivot: pivotFor(name, o.W ?? null) }, q);
  const [tx, tz] = travelAt(C.travel, t);
  return [p[0] - tx, p[1], p[2] - tz];
}

/** A hand's target at t: the grip, within the arm's reach of his shoulder, and how much the hand is on it. */
function targetOf(name, t, which, o = {}) {
  const C = clipObjectOf(name);
  const Hs = C?.[which];
  const h = Hs ? handleAt(name, t, { ...o, hand: which }) : null;
  if (!h) return null;
  const s = Hs.s === 'R' ? 'R' : 'L';
  const reach = RULES.reach ?? 0.66;
  const [sx, sy] = RULES.shoulder ?? [0.19, 1.42];
  const sh = [s === 'L' ? sx : -sx, sy, 0];
  const d = [h[0] - sh[0], h[1] - sh[1], h[2] - sh[2]];
  const L = Math.hypot(d[0], d[1], d[2]) || 1;
  const k = Math.min(1, reach / L);
  const w = Math.max(0, Math.min(1, keyAt(Hs.w, t))) * (k < 1 ? Math.max(0, 1 - (L - reach) * 3) : 1);
  return { s, p: [sh[0] + d[0] * k, sh[1] + d[1] * k, sh[2] + d[2] * k], w, leaf: Hs.leaf ?? null, grip: h };
}

/** The wrist's target at t: the handle, within the arm's reach of his shoulder, and how much the hand is on it. */
export function handTarget(name, t, o = {}) {
  const r = targetOf(name, t, 'hand', o);
  return r ? { s: r.s, p: r.p, w: r.w } : null;
}

/** Every hand's target at t (a double door's two): [{ s, p, w, leaf, grip }]. */
export function handTargets(name, t, o = {}) {
  return ['hand', 'hand2'].map((h) => targetOf(name, t, h, o)).filter(Boolean);
}

/**
 * A car clip's part clip on vehicle kind (the scene's own: car, suv, van; rules vehicles): its partClip's kind swapped
 * (car.getIn → suv.getIn), its stretch (from, span) scaled by the two clips' lengths (lengths: id → s, the caller's: the
 * rig's part clips). → { id, from, span } or null.
 */
export function vehicleClip(name, kind = 'car', lengths = () => null) {
  const C = clipObjectOf(name);
  const ob = C?.object;
  if (ob?.type !== 'car' || !ob.partClip) return null;
  const [k0, rest] = String(ob.partClip).split('.');
  const kind2 = (RULES.vehicles ?? ['car']).includes(kind) ? kind : k0;
  const id = kind2 === k0 ? ob.partClip : `${kind2}.${rest}`;
  const L0 = lengths(ob.partClip), L1 = lengths(id);
  const k = L0 > 0 && L1 > 0 ? L1 / L0 : 1;
  return { id, kind: kind2, from: (ob.from ?? 0) * k, span: ob.span != null ? ob.span * k : null };
}
