/**
 * Emotions keyed over time (WP-EMOKEYS, FEAT-375; the user, 2026-12-30: "when creating a movie or via the game we can key
 * the emotions not?"). Pure logic (no three.js, no DOM): its numbers are src/files/rules/emotionKeys.json's.
 *
 * A feel: an emotion (sim/faceEmotions.js's table by name: anger, smirk, an emotion of one's own) at an amount, for a
 * while, on one face. It wins over the face his state gives (operator/faceAnim.js expressionOf: hurt, afraid, firing …)
 * while it lasts: eased in over easeIn s, held, eased out over easeOut s back to his state's. A dead or sleeping man's
 * face stays as it is. Where it comes from:
 *   - a film's script: { act: 'feel', who, emotion, amount, for, side } (cinema/filmScript.js: e.feel on the man named,
 *     on his world's clock; a 🎬 Movie's preview on its own: e.feelTime);
 *   - a Rig clip's emotion keys (ai/customAnims.js clip.emotions: [{ u, emotion, amount, for, side }]; operator/rig.js
 *     clipEvents samples them, emotionTrackAt);
 *   - a game rule's or script's world action { agent, feel: 'anger', for, amount, side } (story/runner.js doAction);
 *   - by hand: operator/faceAnim.js FaceAnim.feel(name, amount, o) on the face's own clock (the Rig's face test).
 * Level of detail: a feel is read where his face shows its expression (faceAnim.js level 2: render/enemies.js reads
 * faceStateOf only for a face above level 0); nothing is done for a face far away, the feel's times are its world's.
 *
 *   FEEL                       the rules file
 *   sideOf(s)                  → 1 his left ('left'), -1 his right ('right'), 0 none
 *   ownSide(pose)              → the side an emotion is written on (its <k>L against its <k>R), 0 none
 *   flipsSide(name, side)      → whether showing it on side mirrors it
 *   feelSpec(a)                → { name, amount, for, side, easeIn, easeOut } checked, or null (no such name)
 *   feelOf(a, now)             → a feel started at now: { name, amount, side, flip, easeIn, easeOut, from, until }
 *   feelWeight(F, t)           → 0..1: eased in, held, eased out
 *   feelDone(F, t)             → it has eased out
 *   feelSample(F, t, out)      → out { name, amount, side, flip, w } at t, or null (not showing)
 *   feelAgent(e, a, now)       → e.feel set (a living man), or null
 *   agentFeelAt(e, t, out)     → his feel at t for his face (faceAnim.js faceStateOf), an ended one taken off
 *   normalizeEmotionKeys(list) → a clip's emotion keys kept: [{ u, emotion, amount?, for?, side?, easeIn?, easeOut? }]
 *   emotionTrackAt(keys, t, L, out) → the clip's feel at t s into it (length L): the last key started that still shows
 */
import RULES from '../files/rules/emotionKeys.json' with { type: 'json' };
import { emotionName, emotionOf, SIDE_KEYS } from './faceEmotions.js';

export const FEEL = RULES;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const numOf = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
const smooth = (u) => u * u * (3 - 2 * u);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A side: 1 his left ('left', 'L', 1), -1 his right ('right', 'R', -1), else 0. */
export function sideOf(s) {
  if (s === 1 || s === 'left' || s === 'L' || s === 'l') return 1;
  if (s === -1 || s === 'right' || s === 'R' || s === 'r') return -1;
  return 0;
}

/** The side an emotion's pose is written on: 1 his left (its <k>L outweigh its <k>R), -1 his right, 0 none. */
export function ownSide(pose) {
  if (!pose) return 0;
  let l = 0, r = 0;
  for (const k of SIDE_KEYS) (l += Math.abs(pose[k + 'L'] ?? 0)), (r += Math.abs(pose[k + 'R'] ?? 0));
  return l > r + 1e-6 ? 1 : r > l + 1e-6 ? -1 : 0;
}

/** Whether an emotion shown on side (sideOf's) is its mirror: it has a side of its own and that is the other one. */
export function flipsSide(name, side) {
  const s = sideOf(side);
  if (!s) return false;
  const own = ownSide(emotionOf(name)?.pose);
  return own !== 0 && own !== s;
}

/**
 * A feel's fields checked: a { emotion | name, amount, for | dur, side, easeIn, easeOut } → { name, amount, for, side,
 * easeIn, easeOut } (the rules file's where left out, each in its range), or null: no such emotion (o.any: any valid
 * name, the table not asked: a clip kept before its emotion is made).
 */
export function feelSpec(a, o = {}) {
  if (!a || typeof a !== 'object') return null;
  const name = emotionName(a.emotion ?? a.name ?? a.feel);
  if (!name || (!o.any && !emotionOf(name))) return null;
  const R = RULES;
  const amount = clamp(numOf(a.amount) ?? R.amount.default, R.amount.range[0], R.amount.range[1]);
  const dur = clamp(numOf(a.for) ?? numOf(a.dur) ?? R.hold, R.forRange[0], R.forRange[1]);
  const easeIn = clamp(numOf(a.easeIn) ?? R.easeIn, R.easeRange[0], R.easeRange[1]);
  const easeOut = clamp(numOf(a.easeOut) ?? R.easeOut, R.easeRange[0], R.easeRange[1]);
  const side = sideOf(a.side);
  return { name, amount, for: dur, side: side > 0 ? 'left' : side < 0 ? 'right' : null, easeIn, easeOut };
}

/** A feel started at now (s, its clock's): { name, amount, side, flip, easeIn, easeOut, from, until (its ease out after it) }, or null. */
export function feelOf(a, now = 0, o = {}) {
  const S = feelSpec(a, o);
  if (!S) return null;
  return { name: S.name, amount: S.amount, side: S.side, flip: flipsSide(S.name, S.side), easeIn: S.easeIn, easeOut: S.easeOut, from: now, until: now + Math.max(S.for, S.easeIn) };
}

/** (the weight of one shown from from, held till until, its eases ei and eo, at t) */
function weightAt(from, until, ei, eo, t) {
  const d = t - from;
  if (d < 0) return 0;
  if (t >= until) {
    if (eo <= 0) return 0;
    const u = (t - until) / eo;
    return u >= 1 ? 0 : 1 - smooth(u);
  }
  return ei > 0 && d < ei ? smooth(d / ei) : 1;
}

/** How much of it shows at t: 0 before it, eased in (smoothstep), 1 held, eased out after until, 0 once it has. */
export const feelWeight = (F, t) => (F ? weightAt(F.from, F.until, F.easeIn, F.easeOut, t) : 0);
/** Whether it has eased out by t. */
export const feelDone = (F, t) => !F || t >= F.until + F.easeOut;

/** It at t, for a face (faceAnim.js FaceAnim.setFeel's): out { name, amount, side, flip, w }, or null where it does not show. */
export function feelSample(F, t, out = {}) {
  const w = feelWeight(F, t);
  if (!(w > 0)) return null;
  out.name = F.name;
  out.amount = F.amount;
  out.side = F.side ?? null;
  out.flip = !!F.flip;
  out.w = w;
  return out;
}

/** A man made to feel from now (his world's time, or a film preview's clock): e.feel set; a dead man or no such emotion: null. */
export function feelAgent(e, a, now = 0) {
  if (!e || e.dead) return null;
  const F = feelOf(a, now);
  if (F) e.feel = F;
  return F;
}

/**
 * His feel for his face at t (his world's time; e.feelTime instead while a film's preview keeps its own clock): out
 * (feelSample's) or null; one that has eased out taken off him.
 */
export function agentFeelAt(e, t, out = {}) {
  const F = e?.feel;
  if (!F) return null;
  const tt = e.feelTime ?? t;
  if (feelDone(F, tt)) {
    e.feel = null;
    return null;
  }
  return feelSample(F, tt, out);
}

/**
 * A clip's emotion keys as they are kept (ai/customAnims.js normalizeClip: clip.emotions): [{ u (its phase, 0..1), emotion,
 * amount?, for?, side?, easeIn?, easeOut? }] by u, each a valid name (the table not asked: the clip may come before its
 * emotion), the numbers in the rules file's ranges; those left out are left out (the file's at play).
 */
export function normalizeEmotionKeys(list) {
  const out = [];
  for (const k of Array.isArray(list) ? list : []) {
    if (!k || typeof k !== 'object') continue;
    const S = feelSpec(k, { any: true });
    const u = numOf(k.u);
    if (!S || u == null) continue;
    const K = { u: r3(clamp(u, 0, 1)), emotion: S.name };
    if (numOf(k.amount) != null) K.amount = r3(S.amount);
    if (numOf(k.for) != null || numOf(k.dur) != null) K.for = r3(S.for);
    if (S.side) K.side = S.side;
    if (numOf(k.easeIn) != null) K.easeIn = r3(S.easeIn);
    if (numOf(k.easeOut) != null) K.easeOut = r3(S.easeOut);
    out.push(K);
  }
  return out.sort((a, b) => a.u - b.u);
}

/**
 * A clip's feel at t s into it (L its length): of its keys (normalizeEmotionKeys'), the last one started by t that still
 * shows (an earlier, longer one where the last has eased out) → out (feelSample's, and i: that key's index, the Rig's emotion
 * lane's, rig/emotionLane.js), or null. Nothing allocated.
 */
export function emotionTrackAt(keys, t, L, out = {}) {
  if (!keys?.length) return null;
  const R = RULES;
  for (let i = keys.length - 1; i >= 0; i--) {
    const K = keys[i];
    const from = K.u * L;
    if (from > t) continue;
    const ei = K.easeIn ?? R.easeIn, eo = K.easeOut ?? R.easeOut;
    const w = weightAt(from, from + Math.max(K.for ?? R.hold, ei), ei, eo, t);
    if (!(w > 0) || !emotionOf(K.emotion)) continue;
    out.name = K.emotion;
    out.amount = K.amount ?? R.amount.default;
    out.side = K.side ?? null;
    out.flip = flipsSide(K.emotion, K.side);
    out.w = w;
    out.i = i;
    return out;
  }
  return null;
}
