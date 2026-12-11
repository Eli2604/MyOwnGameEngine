/**
 * The adjustment sets as data (operator/animAdjust.js's, without three): the bones and ends they may change,
 * an adjustment kept in range (normalizeAdjust), a set cleaned and sets merged (cleanSet, mergeSets). Apart so
 * that what the simulation imports (ai/agents.js, and through it sim/createSimulation.js and the worker that
 * builds places ahead, sim/prebuild.worker.js) does not import three: a bare 'three' has no import map in a
 * worker, and the worker failed to load, every place then built on the page's thread (PLAN3 GF).
 */
export const ADJ_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'];
export const BONE_LABELS = {
  hips: 'Hips', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head',
  upperArmR: 'Right upper arm', foreArmR: 'Right forearm', handR: 'Right hand', upperArmL: 'Left upper arm', foreArmL: 'Left forearm', handL: 'Left hand',
  thighR: 'Right thigh', shinR: 'Right shin', footR: 'Right foot', thighL: 'Left thigh', shinL: 'Left shin', footL: 'Left foot',
};
/** The ends the IK can move: the limb's three bones (upper, lower, end). */
export const IK_TARGETS = {
  handL: { bones: ['upperArmL', 'foreArmL', 'handL'], label: 'Left hand', joint: 'elbow' },
  handR: { bones: ['upperArmR', 'foreArmR', 'handR'], label: 'Right hand', joint: 'elbow' },
  footL: { bones: ['thighL', 'shinL', 'footL'], label: 'Left foot', joint: 'knee' },
  footR: { bones: ['thighR', 'shinR', 'footR'], label: 'Right foot', joint: 'knee' },
};
export const ROOT_CHANNELS = [['height', 'Hips height (m)'], ['lean', 'Lean (rad, + forward)'], ['sway', 'Sway (m, + his left)']];
/** The preview's frame rates (0: stepped, frame by frame with ◀ ▶ at 30 a second). */
export const PREVIEW_RATES = [[24, '1/24 s'], [30, '1/30 s'], [60, '1/60 s'], [0, 'Step (◀ ▶)']];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);

export function defaultAdjust() {
  return { length: null, speed: 1, loop: 'clip', ease: 0, blendIn: null, blendOut: null, bones: {}, root: [], ik: {}, footLock: false };
}

const keyList = (K, n) =>
  (Array.isArray(K) ? K : [])
    .filter((k) => Array.isArray(k) && k.length >= n + 1)
    .map((k) => [clamp(num(k[0], 0), 0, 1), ...k.slice(1, n + 1).map((v) => num(v, 0))])
    .sort((a, b) => a[0] - b[0])
    .filter((k, i, A) => i === 0 || k[0] - A[i - 1][0] > 1e-4);

/** An adjustment as it is kept: in range, keys sorted, what does nothing left out. */
export function normalizeAdjust(a = {}) {
  const o = defaultAdjust();
  if (!a || typeof a !== 'object') return o;
  o.length = a.length == null || a.length === '' ? null : clamp(num(a.length, 1), 0.05, 60);
  o.speed = clamp(num(a.speed, 1), 0.05, 5);
  o.loop = a.loop === 'loop' || a.loop === 'once' ? a.loop : 'clip';
  o.ease = clamp(num(a.ease, 0), 0, 0.9);
  o.blendIn = a.blendIn == null || a.blendIn === '' ? null : clamp(num(a.blendIn, 0.25), 0, 2);
  o.blendOut = a.blendOut == null || a.blendOut === '' ? null : clamp(num(a.blendOut, 0.25), 0, 2);
  for (const [b, B] of Object.entries(a.bones ?? {})) {
    if (!ADJ_BONES.includes(b) || !B) continue;
    const amp = clamp(num(B.amp, 1), 0, 3), keys = keyList(B.keys, 3);
    if (amp !== 1 || keys.some((k) => k[1] || k[2] || k[3])) o.bones[b] = { amp, keys };
  }
  o.root = keyList(a.root, 3);
  if (!o.root.some((k) => k[1] || k[2] || k[3])) o.root = [];
  for (const [t, I] of Object.entries(a.ik ?? {})) {
    if (!IK_TARGETS[t] || !I) continue;
    const off = [0, 1, 2].map((i) => clamp(num(I.off?.[i], 0), -1, 1));
    const pole = Array.isArray(I.pole) && I.pole.some((v) => num(v, 0)) ? [0, 1, 2].map((i) => clamp(num(I.pole[i], 0), -1, 1)) : null;
    const e = { w: clamp(num(I.w, 1), 0, 1), off, pole, reach: clamp(num(I.reach, 1), 0.5, 1) };
    if (e.w > 0 && (off.some((v) => v) || pole || e.reach < 1)) o.ik[t] = e;
  }
  o.footLock = !!a.footLock;
  return o;
}

/** Does it change nothing? */
export function isDefaultAdjust(a) {
  const n = normalizeAdjust(a);
  return n.length == null && n.speed === 1 && n.loop === 'clip' && !n.ease && n.blendIn == null && n.blendOut == null && !Object.keys(n.bones).length && !n.root.length && !Object.keys(n.ik).length && !n.footLock;
}

/** A set ({ clip: adjustment }) as kept: each normalized, the ones that change nothing dropped; null if none is left. */
export function cleanSet(set) {
  if (!set || typeof set !== 'object') return null;
  const o = {};
  for (const [k, a] of Object.entries(set)) if (typeof k === 'string' && k && !isDefaultAdjust(a)) o[k] = normalizeAdjust(a);
  return Object.keys(o).length ? o : null;
}

/** Sets merged, later ones over earlier ones clip by clip (an archetype's, then the agent's own). */
export function mergeSets(...sets) {
  const o = {};
  for (const s of sets) if (s) for (const [k, a] of Object.entries(s)) o[k] = a;
  return cleanSet(o);
}
