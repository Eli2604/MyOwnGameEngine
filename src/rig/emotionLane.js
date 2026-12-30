/**
 * The emotion lane of the Rig's clip timeline (WP-EMOLANE, FEAT-375; the user's answer 558 and the lead's triage of 785):
 * a clip's emotion keys (WP-EMOKEYS: clip.emotions, [{ u, emotion, amount?, for?, side?, easeIn?, easeOut? }], kept as
 * sim/emotionKeys.js normalizeEmotionKeys keeps them) made, picked, moved, copied and deleted by hand, and the blend they
 * give his face drawn along the clip. editor/clipEditor.js draws it (its 'emotions' section, beside the bone keys); the
 * Rig's Clips folder (rig/stage.js) and the new-animation editor mount it. The keys are the same objects the clip file, the
 * assistant (keyClip) and the player (operator/rig.js clipEvents → emotionTrackAt) use: nothing is converted.
 *
 * No three.js, no DOM: test/emotionLane.test.js. Its numbers: src/files/rules/emotionLane.json (the lane's height, a new
 * key's amount, hold and ease, the colours); a key's ease where it has none: src/files/rules/emotionKeys.json.
 *
 *   EMO_LANE                         the rules file
 *   laneKeys(c)                      the clip's emotion keys ([] when it has none; the list itself when it has)
 *   addEmotionKey(c, u, o)           a key at phase u (o: emotion, amount, for, side, easeIn, easeOut; the rules' newKey
 *                                    where left out) → the key, or null (no such name)
 *   setEmotionKey(c, K, patch)       one key's fields changed (the same object, checked again) → whether it was
 *   moveEmotionKeys(c, sel, du)      the picked keys moved by du (phase), within 0..1
 *   deleteEmotionKeys(c, sel)        the picked keys out (the clip's emotions left out when none is left) → how many
 *   copyEmotionKeys(c, sel)          → { keys: [{ du, ...the key }] } from the first picked
 *   pasteEmotionKeys(c, P, u)        pasted from phase u on → the new keys
 *   keySpan(K, L)                    a key in seconds (L the clip's length): { from, until, easeIn, easeOut, end }
 *   keyWeight(K, t, L)               its own weight at t s (eased in, held, eased out), as if alone
 *   laneBlend(keys, L, n)            what his face is given along the clip: n + 1 samples { u, i (the key showing, -1
 *                                    none), name, w, amount }: emotionTrackAt's own answer, so the lane shows what plays
 *   keyNear(keys, u, tol)            the key nearest u within tol (phase), or null
 *   emotionColour(name)              its colour in the lane (by its place in the table)
 */
import LANE from '../files/rules/emotionLane.json' with { type: 'json' };
import { FEEL, normalizeEmotionKeys, emotionTrackAt, feelWeight } from '../sim/emotionKeys.js';
import { emotionNames } from '../sim/faceEmotions.js';

export const EMO_LANE = LANE;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** The clip's emotion keys: the list itself (edited in place), or a new empty one not yet on the clip. */
export const laneKeys = (c) => (Array.isArray(c?.emotions) ? c.emotions : []);

/** (the clip's keys by phase; none left: the clip has no emotions, as normalizeClip keeps it) */
function tidy(c) {
  if (!Array.isArray(c.emotions)) return c;
  // (a stable sort: two keys at one phase keep their order, the later one played: emotionTrackAt's last started)
  c.emotions.sort((a, b) => a.u - b.u);
  if (!c.emotions.length) delete c.emotions;
  return c;
}

/** One key as the clip keeps it (normalizeEmotionKeys'), or null. */
const keyOf = (o) => normalizeEmotionKeys([o])[0] ?? null;

/**
 * A key at phase u: o { emotion, amount, for, side, easeIn, easeOut } (the rules file's newKey where left out: the lane
 * writes its amount, hold and ease onto the key, so the file keeps what the lane showed). → the key (on the clip), or null.
 */
export function addEmotionKey(c, u, o = {}) {
  const N = LANE.newKey;
  const K = keyOf({ emotion: N.emotion, amount: N.amount, for: N.for, easeIn: N.easeIn, easeOut: N.easeOut, ...o, u });
  if (!K) return null;
  (c.emotions ??= []).push(K);
  tidy(c);
  return K;
}

/**
 * One key's fields changed: patch { u, emotion, amount, for, side (null: none), easeIn, easeOut (null: the file's) },
 * checked as the clip keeps keys; the same object (a picked key stays picked). → whether it was changed.
 */
export function setEmotionKey(c, K, patch = {}) {
  if (!K || !laneKeys(c).includes(K)) return false;
  const merged = { ...K, ...patch };
  for (const k of Object.keys(patch)) if (patch[k] == null) delete merged[k];
  const N = keyOf(merged);
  if (!N) return false;
  for (const k of Object.keys(K)) delete K[k];
  Object.assign(K, N);
  tidy(c);
  return true;
}

/** The picked keys (objects of the clip's list) moved by du (phase), each kept within 0..1. → the picked, still. */
export function moveEmotionKeys(c, sel, du) {
  const L = laneKeys(c);
  for (const K of sel) if (L.includes(K)) K.u = r3(clamp(K.u + du, 0, 1));
  tidy(c);
  return sel.filter((K) => L.includes(K));
}

/** The picked keys taken out. → how many. */
export function deleteEmotionKeys(c, sel) {
  const L = laneKeys(c);
  let n = 0;
  for (let i = L.length - 1; i >= 0; i--)
    if (sel.includes(L[i])) {
      L.splice(i, 1);
      n++;
    }
  tidy(c);
  return n;
}

/** The picked keys copied: each with its phase from the first picked (du). → { keys }, or null (none picked). */
export function copyEmotionKeys(c, sel) {
  const L = laneKeys(c).filter((K) => sel.includes(K));
  if (!L.length) return null;
  const u0 = Math.min(...L.map((K) => K.u));
  return { keys: L.map((K) => ({ ...K, du: r3(K.u - u0) })) };
}

/** Keys copied (copyEmotionKeys) pasted from phase u on (each kept within 0..1). → the new keys. */
export function pasteEmotionKeys(c, P, u) {
  const out = [];
  for (const k of P?.keys ?? []) {
    const { du, ...rest } = k;
    const K = keyOf({ ...rest, u: clamp(u + (du ?? 0), 0, 1) });
    if (!K) continue;
    (c.emotions ??= []).push(K);
    out.push(K);
  }
  tidy(c);
  return out;
}

/** A key in seconds into a clip of length L: { from, until (its hold's end), easeIn, easeOut, end (eased out) }. */
export function keySpan(K, L) {
  const from = K.u * L;
  const easeIn = K.easeIn ?? FEEL.easeIn, easeOut = K.easeOut ?? FEEL.easeOut;
  const until = from + Math.max(K.for ?? FEEL.hold, easeIn);
  return { from, until, easeIn, easeOut, end: until + easeOut };
}

/** A key's own weight at t s (as if it were the only one): eased in, held, eased out (sim/emotionKeys.js feelWeight). */
export function keyWeight(K, t, L) {
  const S = keySpan(K, L);
  return feelWeight(S, t);
}

/**
 * What the keys give his face along the clip (L s long), at n + 1 phases: [{ u, i, name, w, amount }] (i the key showing,
 * -1 none: his state's face). Asked of emotionTrackAt itself, so the lane draws what plays.
 */
export function laneBlend(keys, L, n = LANE.curveSamples) {
  const out = [], s = {};
  for (let j = 0; j <= n; j++) {
    const u = j / n;
    const r = keys?.length && L > 0 ? emotionTrackAt(keys, u * L, L, s) : null;
    out.push(r ? { u, i: r.i, name: r.name, w: r.w, amount: r.amount } : { u, i: -1, name: null, w: 0, amount: 0 });
  }
  return out;
}

/** The key nearest phase u within tol (phase), or null. */
export function keyNear(keys, u, tol) {
  let best = null, bd = tol;
  for (const K of keys ?? []) {
    const d = Math.abs(K.u - u);
    if (d <= bd) (best = K), (bd = d);
  }
  return best;
}

/** An emotion's colour in the lane: by its place in the table, the rules file's colours cycled. */
export function emotionColour(name) {
  const C = LANE.colours;
  const i = emotionNames().indexOf(name);
  return C[(i < 0 ? 0 : i) % C.length];
}
