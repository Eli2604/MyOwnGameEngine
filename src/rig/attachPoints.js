/**
 * The human's attach points (FEAT-198): where what he wears goes. Each is a bone of the figure's skeleton
 * (operator/rig.js BONES, or 'headFrame': the sculpted head's own frame) and an offset in that bone's bind
 * frame (m), turned by rot (degrees about x, y, z). Kept in the human's rig file (public/examples/rigs/
 * human.rig.json, rig `human`, its `attach`), edited in the Rig workbench's Skeleton & IK, read by
 * operator/kitGear.js (a kit item names a 📦 library object and its point) and by the Rig's wear-by-drag.
 *
 *   ATTACH_KEYS                the points in order (head, eyes, face, ears, neck, chest, back, belt, hips,
 *                              wristL, wristR, handL, handR, fingerL, fingerR, thighL, thighR, footL, footR)
 *   attachPoints(file?)        { key: { label, bone, at, rot } } of the human's rig file (the browser's copy or
 *                              the built-in), each kept clean, missing ones from the built-in
 *   normalizeAttachPoint(p, d) one point kept whole (d: its default)
 *   setAttachPoint(points, key, patch)   a new table with one point changed
 *   nearestPoint(points, pos, boneAt)    the point nearest a figure-space position (the drop of a drag)
 *
 * Pure: no three.js, no DOM.
 */
import { rigFile, builtinRigFile } from './rigFiles.js';

/** The bones a point may hang from (operator/rig.js BONES' names, and the head's frame). */
export const ATTACH_BONES = ['headFrame', 'head', 'neck', 'chest', 'spine', 'hips', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

const BUILTIN = builtinRigFile('human')?.rigs?.human?.attach ?? {};
/** The points in order (the built-in file's). */
export const ATTACH_KEYS = Object.keys(BUILTIN);

const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const v3 = (a, d = [0, 0, 0], lim = 2) => [0, 1, 2].map((k) => Math.max(-lim, Math.min(lim, num(a?.[k], d[k]))));
const r5 = (x) => Math.round(x * 100000) / 100000;

/** One point kept whole: a known bone, an offset within 1 m, a turn within ±360°. */
export function normalizeAttachPoint(p = {}, d = {}) {
  const bone = ATTACH_BONES.includes(p?.bone) ? p.bone : ATTACH_BONES.includes(d?.bone) ? d.bone : 'chest';
  return {
    label: String(p?.label ?? d?.label ?? '').slice(0, 80),
    bone,
    at: v3(p?.at, d?.at ?? [0, 0, 0], 1).map(r5),
    rot: v3(p?.rot, d?.rot ?? [0, 0, 0], 360).map((v) => Math.round(v * 10) / 10),
  };
}
/** A table of points kept whole (the built-in's keys always there; extra keys kept: a user's own point). */
export function normalizeAttachPoints(T = {}) {
  const out = {};
  for (const k of ATTACH_KEYS) out[k] = normalizeAttachPoint(T?.[k], BUILTIN[k]);
  for (const [k, p] of Object.entries(T ?? {})) if (!out[k] && /^[\w-]{1,32}$/.test(k)) out[k] = normalizeAttachPoint(p, { label: k });
  return out;
}
/** The human's points: his rig file's (this browser's copy, else the built-in), each kept clean. */
export function attachPoints(file = rigFile('human')) {
  return normalizeAttachPoints(file?.rigs?.human?.attach ?? BUILTIN);
}
/** The built-in points (as shipped). */
export const builtinAttachPoints = () => normalizeAttachPoints(BUILTIN);
/** One point changed: a new table. */
export function setAttachPoint(T, key, patch = {}) {
  const P = normalizeAttachPoints(T);
  if (!P[key]) throw new Error(`No attach point “${key}” (${Object.keys(P).join(', ')})`);
  return { ...P, [key]: normalizeAttachPoint({ ...P[key], ...patch }, P[key]) };
}
/** Its label, or its key. */
export const pointLabel = (T, k) => T?.[k]?.label || k;

/**
 * The point nearest a position in the figure's bind space (a drop on him: where he was hit by the pointer):
 * boneAt(bone) → that bone's (or the head frame's) [x, y, z] origin and, for the head frame, its axes
 * ({ o, x, y, z }); null: unknown. → its key.
 */
export function nearestPoint(T, pos, boneAt) {
  let best = null, bd = Infinity;
  for (const [k, p] of Object.entries(T ?? {})) {
    const B = boneAt(p.bone);
    if (!B) continue;
    const o = B.o ?? B;
    const w = B.x ? [0, 1, 2].map((j) => o[j] + B.x[j] * p.at[0] + B.y[j] * p.at[1] + B.z[j] * p.at[2]) : [o[0] + p.at[0], o[1] + p.at[1], o[2] + p.at[2]];
    const d = Math.hypot(w[0] - pos[0], w[1] - pos[1], w[2] - pos[2]);
    if (d < bd) (bd = d), (best = k);
  }
  return best;
}
