import * as THREE from 'three';

/**
 * Adjustments laid over the procedural clips (the Rig's animation editor: editor/animEditor.js).
 * The clips stay what operator/rig.js makes them (pose functions sampled into the mixer's tracks);
 * an adjustment set, per clip name, changes how one agent's figure plays them:
 *
 *   timing      length (s: the clip's own duration if null) and speed: its period is
 *               length / speed; loop ('clip': as the clip is, 'loop', 'once'); ease (0..0.9:
 *               the whole clip eased in and out, slow at its ends and quicker between, its period
 *               the same); blendIn / blendOut (s: the cross-fade when it starts from another clip,
 *               and when another starts from it; null: the caller's)
 *   bones       per bone, amp (its motion about its mean over the clip scaled: 0 holds it at the
 *               mean, 2 doubles it) and keys [[phase, x, y, z]] (a rotation offset, radians, XYZ
 *               Euler in the bone's own frame, keyed at phases of the clip and interpolated
 *               between them: Catmull-Rom, round the end for a loop)
 *   root        keys [[phase, height, lean, sway]]: the hips raised (m), the torso leant forward
 *               (rad, at the spine), the hips moved to his left (m)
 *   ik          per end (handL, handR, footL, footR): off (figure space, m: where the clip puts
 *               the hand or foot, moved: on the wheel, on a hold, on the ground), w (the blend from
 *               the clip's limb, 0, to the solved one, 1), pole (figure-space direction of the
 *               elbow or knee; null: the clip's own bend), reach (0.5..1 of the limb's length: no
 *               further)
 *   footLock    on a walk: each foot held where it was set down for as long as it is down
 *
 * A figure with no set is not touched (one null check a frame). One with a set compiles each clip's
 * adjustment once (compileAdjust: the keys into tables over the phase) and lays it over the mixer's
 * pose each frame (AdjustLayer) with no allocation: the bones it changed are put back as the mixer
 * left them before the next mixer update (the mixer writes a bone only when its clip moves it).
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
/** Samples of a compiled curve over the clip's phase. */
const N = 128;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const sm = (s) => s * s * (3 - 2 * s);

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

/* ---------- keys ---------- */
/**
 * A key list ([[phase, ...values]], sorted) at phase u into out (Catmull-Rom between keys; for a
 * loop round the end to the first key again, else held at the first and last).
 */
export function evalKeys(K, u, loops, out) {
  const n = out.length;
  if (!K.length) {
    out.fill(0);
    return out;
  }
  if (K.length === 1) {
    for (let i = 0; i < n; i++) out[i] = K[0][i + 1];
    return out;
  }
  const m = K.length;
  let j, u0, u1, a, b, p0, p3;
  if (loops) {
    // the segment u is in, round the end: the last key to the first one a cycle later
    j = m - 1;
    for (let i = 0; i < m; i++) if (K[i][0] <= u) j = i;
    const jn = (j + 1) % m;
    u0 = K[j][0];
    u1 = K[jn][0];
    if (u < u0) u0 -= 1;
    if (u1 <= u0) u1 += 1;
    a = K[j];
    b = K[jn];
    p0 = K[(j - 1 + m) % m];
    p3 = K[(jn + 1) % m];
  } else {
    if (u <= K[0][0]) {
      for (let i = 0; i < n; i++) out[i] = K[0][i + 1];
      return out;
    }
    if (u >= K[m - 1][0]) {
      for (let i = 0; i < n; i++) out[i] = K[m - 1][i + 1];
      return out;
    }
    j = 0;
    while (j < m - 2 && u > K[j + 1][0]) j++;
    a = K[j];
    b = K[j + 1];
    u0 = a[0];
    u1 = b[0];
    p0 = K[Math.max(0, j - 1)];
    p3 = K[Math.min(m - 1, j + 2)];
  }
  const t = clamp((u - u0) / Math.max(1e-6, u1 - u0), 0, 1), t2 = t * t, t3 = t2 * t;
  for (let i = 0; i < n; i++) {
    const P0 = p0[i + 1], P1 = a[i + 1], P2 = b[i + 1], P3 = p3[i + 1];
    out[i] = 0.5 * (2 * P1 + (P2 - P0) * t + (2 * P0 - 5 * P1 + 4 * P2 - P3) * t2 + (3 * P1 - P0 - 3 * P2 + P3) * t3);
  }
  return out;
}
/** Put a key at phase u (one within snap of it is changed instead). Returns the list. */
export function setKey(K, u, vals, snap = 0.015) {
  u = clamp(u, 0, 1);
  const k = K.find((x) => Math.abs(x[0] - u) < snap);
  if (k) for (let i = 0; i < vals.length; i++) k[i + 1] = vals[i];
  else {
    K.push([u, ...vals]);
    K.sort((a, b) => a[0] - b[0]);
  }
  return K;
}
/** Take the key at phase u (within snap) out. Returns whether there was one. */
export function removeKey(K, u, snap = 0.015) {
  const i = K.findIndex((x) => Math.abs(x[0] - u) < snap);
  if (i >= 0) K.splice(i, 1);
  return i >= 0;
}
/** The key at phase u (within snap), or null. */
export const keyAt = (K, u, snap = 0.015) => K.find((x) => Math.abs(x[0] - u) < snap) ?? null;

/* ---------- timing ---------- */
/** Does it loop (its own loop, or the clip's)? */
export const loopsOf = (a, clipLoops) => (a?.loop === 'loop' ? true : a?.loop === 'once' ? false : !!clipLoops);
/** How much faster than its own the clip plays (a clip baseDur s long). */
export const timeScaleOf = (a, baseDur) => (a?.speed ?? 1) * (a?.length ? baseDur / a.length : 1);
/** Its period (s). */
export const periodOf = (a, baseDur) => baseDur / timeScaleOf(a, baseDur);
/** The clip's phase at real phase s (0..1 of its period), eased by e. */
export const easeWarp = (s, e) => s + e * (sm(s) - s);
/** The real phase at which the clip is at phase u (easeWarp's inverse). */
export function easeInverse(u, e) {
  if (!e) return u;
  let a = 0, b = 1;
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2;
    if (easeWarp(m, e) < u) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
/** How fast the clip runs at its phase u, eased (1: its plain rate): the warp's slope there. */
export function easeRate(u, e) {
  if (!e) return 1;
  const s = easeInverse(clamp(u, 0, 1), e);
  return 1 + e * (6 * s * (1 - s) - 1);
}
/** The clip's phase t s after it started, adjusted (baseDur: the clip's own duration). */
export function clipPhaseAt(a, t, baseDur, clipLoops) {
  const T = periodOf(a, baseDur);
  let s = t / T;
  s = loopsOf(a, clipLoops) ? s - Math.floor(s) : clamp(s, 0, 1);
  return easeWarp(s, a?.ease ?? 0);
}

/**
 * The editor's preview clock: playing or paused, at 1/24, 1/30 or 1/60 s a frame or stepped
 * (◀ ▶); t is the time into the clip's period. A clip that plays once holds its last frame a
 * moment (hold s) and starts again.
 */
export class PreviewClock {
  constructor() {
    this.t = 0;
    this.playing = true;
    this.fps = 30;
    this.hold = 0.6;
  }
  get stepFps() {
    return this.fps || 30;
  }
  advance(dt, period, loops) {
    if (!this.playing || !this.fps) return this;
    this.t += dt;
    if (loops) this.t %= period;
    else if (this.t > period + this.hold) this.t = 0;
    return this;
  }
  /** The time shown: on a frame of the rate. */
  shown(period, loops = true) {
    const f = this.stepFps;
    const t = Math.floor(this.t * f + 1e-6) / f;
    return loops ? t % period : Math.min(t, period);
  }
  frame(period, loops = true) {
    return Math.round(this.shown(period, loops) * this.stepFps);
  }
  frames(period) {
    return Math.max(1, Math.round(period * this.stepFps));
  }
  /** k frames on (or back), paused. */
  step(k, period, loops = true) {
    this.playing = false;
    const f = this.stepFps, n = this.frames(period);
    let i = this.frame(period, loops) + k;
    i = loops ? ((i % n) + n) % n : clamp(i, 0, n);
    this.t = i / f;
    return this;
  }
  /** To real phase s (0..1 of the period). */
  seek(s, period) {
    this.t = clamp(s, 0, 1) * period;
    return this;
  }
  /** The clip's phase now (adjustment a, the clip baseDur s long). */
  phase(a, baseDur, clipLoops) {
    const T = periodOf(a, baseDur), L = loopsOf(a, clipLoops);
    const s = this.shown(T, L) / T;
    return easeWarp(L ? s - Math.floor(s) : clamp(s, 0, 1), a?.ease ?? 0);
  }
}

/* ---------- compiled ---------- */
const _e = new THREE.Euler();
const _qk = new THREE.Quaternion();
/**
 * An adjustment ready to lay over a clip each frame: its curves as tables over the phase (N + 1
 * samples), the IK ends with their offsets. null when it does nothing.
 */
export function compileAdjust(adj, clipLoops = true) {
  if (!adj || isDefaultAdjust(adj)) return null;
  return build(normalizeAdjust(adj), clipLoops);
}
/**
 * A custom clip (ai/customAnims.js) compiled the same way, over the clip it plays on (its base):
 * its length and loop, its bones' keys; and its own: the root moved and turned (root6: x, y, z,
 * rx, ry, rz), the hands and feet keyed onto points (ikk: x, y, z, weight, figure space), its
 * events (in order of their phase).
 */
export function compileCustom(c) {
  const a = normalizeAdjust({ length: c.length, loop: c.loop ? 'loop' : 'once', blendIn: c.blendIn, blendOut: c.blendOut, bones: c.bones });
  const C = build(a, !!c.loop);
  C.custom = c;
  C.events = (c.events ?? []).slice().sort((x, y) => x.u - y.u);
  const v6 = [0, 0, 0, 0, 0, 0], v4 = [0, 0, 0, 0];
  if (c.root?.length) {
    C.root6 = new Float32Array((N + 1) * 6);
    for (let i = 0; i <= N; i++) C.root6.set(evalKeys(c.root, i / N, C.loops, v6), i * 6);
  }
  C.ikk = [];
  for (const [name, I] of Object.entries(c.ik ?? {})) {
    if (!IK_TARGETS[name] || !I.keys?.length) continue;
    const tab = new Float32Array((N + 1) * 4);
    for (let i = 0; i <= N; i++) tab.set(evalKeys(I.keys, i / N, C.loops, v4), i * 4);
    C.ikk.push({ name, bones: IK_TARGETS[name].bones, tab });
  }
  return C;
}
function build(a, clipLoops) {
  const loops = loopsOf(a, clipLoops);
  const C = { a, loops, loop: a.loop, speed: a.speed, length: a.length, ease: a.ease, blendIn: a.blendIn, blendOut: a.blendOut, footLock: a.footLock, bones: [], root: null, ik: [], easeTab: null, root6: null, ikk: null, events: null };
  const v = [0, 0, 0];
  for (const [name, B] of Object.entries(a.bones)) {
    let tab = null;
    if (B.keys.length) {
      tab = new Float32Array((N + 1) * 4);
      for (let i = 0; i <= N; i++) {
        evalKeys(B.keys, i / N, loops, v);
        _qk.setFromEuler(_e.set(v[0], v[1], v[2], 'XYZ'));
        tab[i * 4] = _qk.x;
        tab[i * 4 + 1] = _qk.y;
        tab[i * 4 + 2] = _qk.z;
        tab[i * 4 + 3] = _qk.w;
      }
    }
    C.bones.push({ name, amp: B.amp, tab });
  }
  if (a.root.length) {
    C.root = new Float32Array((N + 1) * 3);
    for (let i = 0; i <= N; i++) {
      evalKeys(a.root, i / N, loops, v);
      C.root.set(v, i * 3);
    }
  }
  for (const [name, I] of Object.entries(a.ik)) C.ik.push({ name, bones: IK_TARGETS[name].bones, w: I.w, off: new THREE.Vector3(...I.off), pole: I.pole ? new THREE.Vector3(...I.pole).normalize() : null, reach: I.reach });
  if (a.ease) {
    C.easeTab = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) C.easeTab[i] = easeRate(i / N, a.ease);
  }
  return C;
}
/** The rate a compiled adjustment plays its clip at (a clip dur s long): its speed and length. */
export const compiledK = (C, dur) => (C ? C.speed * (C.length ? dur / C.length : 1) : 1);
/** A compiled table at phase u: its ease rate. */
export function easeRateAt(C, u) {
  if (!C?.easeTab) return 1;
  const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
  return C.easeTab[i] + (C.easeTab[i + 1] - C.easeTab[i]) * t;
}
function sampleQuat(tab, u, out) {
  const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
  const o = i * 4;
  let s = 1;
  if (tab[o] * tab[o + 4] + tab[o + 1] * tab[o + 5] + tab[o + 2] * tab[o + 6] + tab[o + 3] * tab[o + 7] < 0) s = -1;
  return out.set(tab[o] + (s * tab[o + 4] - tab[o]) * t, tab[o + 1] + (s * tab[o + 5] - tab[o + 1]) * t, tab[o + 2] + (s * tab[o + 6] - tab[o + 2]) * t, tab[o + 3] + (s * tab[o + 7] - tab[o + 3]) * t).normalize();
}
function sampleVec(tab, u, out, n = 3) {
  const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
  const o = i * n;
  for (let k = 0; k < n; k++) out[k] = tab[o + k] + (tab[o + n + k] - tab[o + k]) * t;
  return out;
}

/** A bone's mean rotation over a clip (its quaternion track's samples averaged): what amp scales the motion about. Kept per clip. */
const MEANS = new WeakMap();
export function meanQuat(clip, bone) {
  let M = MEANS.get(clip);
  if (!M) MEANS.set(clip, (M = new Map()));
  let q = M.get(bone);
  if (q) return q;
  q = new THREE.Quaternion(0, 0, 0, 1);
  const tr = clip.tracks.find((t) => t.name === bone + '.quaternion');
  if (tr) {
    const V = tr.values, n = V.length / 4;
    let x = 0, y = 0, z = 0, w = 0;
    for (let i = 0; i < n; i++) {
      // (each on the first one's side of the sphere)
      const s = V[i * 4] * V[0] + V[i * 4 + 1] * V[1] + V[i * 4 + 2] * V[2] + V[i * 4 + 3] * V[3] < 0 ? -1 : 1;
      x += s * V[i * 4];
      y += s * V[i * 4 + 1];
      z += s * V[i * 4 + 2];
      w += s * V[i * 4 + 3];
    }
    q.set(x, y, z, w).normalize();
  }
  M.set(bone, q);
  return q;
}

/* ---------- two bones to a target, without allocating ---------- */
const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _W = new THREE.Vector3(), _D = new THREE.Vector3(), _P = new THREE.Vector3(), _E1 = new THREE.Vector3(), _A = new THREE.Vector3(), _B = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion();
function turnTo(bone, from, to) {
  _qa.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(_qb);
  bone.parent.getWorldQuaternion(_qc);
  bone.quaternion.copy(_qc.invert().multiply(_qa.multiply(_qb)));
  bone.updateMatrixWorld(true);
}
/**
 * The limb (upper, lower, end bones) turned so its end reaches T (world), the middle joint towards
 * pole (a world direction; null: where it bends now). Returns how far short it falls (m).
 */
export function solveLimb(up, lo, end, T, pole) {
  up.getWorldPosition(_S);
  lo.getWorldPosition(_E);
  end.getWorldPosition(_W);
  const a = _S.distanceTo(_E), b = _E.distanceTo(_W);
  _D.subVectors(T, _S);
  const L = _D.length();
  const d = Math.max(1e-4, Math.min(L, a + b - 1e-4));
  _D.multiplyScalar(1 / Math.max(L, 1e-6));
  const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), s = Math.sqrt(Math.max(0, 1 - c * c));
  if (pole) _P.copy(pole);
  else _P.subVectors(_E, _S);
  _P.addScaledVector(_D, -_P.dot(_D));
  if (_P.lengthSq() < 1e-10) _P.set(0, 0, 1).addScaledVector(_D, -_D.z);
  _P.normalize();
  _E1.copy(_S).addScaledVector(_D, a * c).addScaledVector(_P, a * s);
  turnTo(up, _A.subVectors(_E, _S), _B.subVectors(_E1, _S));
  lo.getWorldPosition(_E);
  end.getWorldPosition(_W);
  turnTo(lo, _A.subVectors(_W, _E), _B.subVectors(T, _E));
  return Math.max(0, L - (a + b));
}

/* ---------- laid over the figure each frame ---------- */
const _q = new THREE.Quaternion(), _qm = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _ID = new THREE.Quaternion();
const _X = new THREE.Vector3(1, 0, 0);
const _v3 = [0, 0, 0], _v4 = [0, 0, 0, 0], _v6 = [0, 0, 0, 0, 0, 0];
const _T = new THREE.Vector3(), _F = new THREE.Vector3(), _L = new THREE.Vector3(), _H = new THREE.Vector3(), _O = new THREE.Vector3();
const _gq = new THREE.Quaternion();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const SIDES = ['L', 'R'];

/**
 * The adjustment layer of one figure (OperatorFigure.setAnimAdjust): restore() puts the bones it
 * changed back as the mixer left them (before the mixer's next update); apply(dt, entries) lays the
 * compiled adjustments of what plays ([compiled, action, weight]: the clip playing, and the one it
 * fades from) over the mixer's pose.
 *
 * Its readings for the editor: slide (per foot, how fast it slides along the ground while down,
 * m/s, as the clip plays it, before the lock), ends (the four ends' world points as the clip puts
 * them, and targets: where the IK takes them), reach (how far short each falls).
 */
export class AdjustLayer {
  constructor(fig) {
    this.fig = fig;
    this.bones = ADJ_BONES.map((n) => fig.bones[n]);
    this.saved = new Float32Array(ADJ_BONES.length * 4 + 3);
    this.active = false;
    this.feet = {};
    for (const s of SIDES) this.feet[s] = { lock: false, w: 0, P: new THREE.Vector3(), prev: new THREE.Vector3(), has: false, minH: 1, slide: 0 };
    this.slide = { L: 0, R: 0 };
    this.locked = { L: false, R: false };
    this.ends = {};
    this.targets = {};
    this.reach = {};
    for (const k in IK_TARGETS) {
      this.ends[k] = new THREE.Vector3();
      this.targets[k] = new THREE.Vector3();
      this.reach[k] = 0;
    }
    this.watch = false; // (the editor's: keep the ends' points every frame)
    this.rootMotion = new THREE.Vector3(); // (a custom clip's root offset now, figure space)
  }
  /** The bones as the mixer left them (the pose before this layer: the editor's ghost). */
  restore() {
    if (!this.active) return;
    const S = this.saved;
    this.bones.forEach((b, i) => b.quaternion.set(S[i * 4], S[i * 4 + 1], S[i * 4 + 2], S[i * 4 + 3]));
    const o = ADJ_BONES.length * 4;
    this.fig.bones.hips.position.set(S[o], S[o + 1], S[o + 2]);
    this.active = false;
  }
  save() {
    const S = this.saved;
    this.bones.forEach((b, i) => {
      const q = b.quaternion;
      S[i * 4] = q.x;
      S[i * 4 + 1] = q.y;
      S[i * 4 + 2] = q.z;
      S[i * 4 + 3] = q.w;
    });
    const o = ADJ_BONES.length * 4, p = this.fig.bones.hips.position;
    S[o] = p.x;
    S[o + 1] = p.y;
    S[o + 2] = p.z;
    this.active = true;
  }
  /** The saved (mixer's) local rotation of bone i of ADJ_BONES into q. */
  savedQuat(i, q) {
    const S = this.saved;
    return q.set(S[i * 4], S[i * 4 + 1], S[i * 4 + 2], S[i * 4 + 3]);
  }
  apply(dt, entries, n = entries.length) {
    const B = this.fig.bones, g = this.fig.group;
    let any = false, lock = 0, ik = false;
    this.rootMotion.set(0, 0, 0);
    for (let k = 0; k < n; k++) {
      const [C, act, w] = entries[k];
      if (!C || !act || w <= 0) continue;
      if (!any) {
        this.save();
        any = true;
      }
      const clip = act.getClip();
      const u = clamp(act.time / clip.duration, 0, 1);
      for (const e of C.bones) {
        const bq = B[e.name].quaternion;
        if (e.amp !== 1) {
          // about its mean over the clip: q = mean · (mean⁻¹ q)^(amp)
          const m = meanQuat(clip, e.name);
          _qi.copy(m).invert().multiply(bq);
          if (_qi.w < 0) _qi.set(-_qi.x, -_qi.y, -_qi.z, -_qi.w);
          _qm.copy(_ID).slerp(_qi, 1 + (e.amp - 1) * w);
          bq.copy(m).multiply(_qm);
        }
        if (e.tab) {
          sampleQuat(e.tab, u, _qm);
          if (w < 1) _q.copy(_ID).slerp(_qm, w);
          else _q.copy(_qm);
          bq.multiply(_q);
        }
      }
      if (C.root) {
        sampleVec(C.root, u, _v3);
        const hp = B.hips.position;
        hp.y += _v3[0] * w;
        hp.x += _v3[2] * w;
        if (_v3[1]) B.spine.quaternion.premultiply(_q.setFromAxisAngle(_X, _v3[1] * w));
      }
      // (a custom clip's root: the hips moved and turned, figure space; kept for whoever moves him: rootMotion)
      if (C.root6) {
        sampleVec(C.root6, u, _v6, 6);
        B.hips.position.x += _v6[0] * w;
        B.hips.position.y += _v6[1] * w;
        B.hips.position.z += _v6[2] * w;
        this.rootMotion.set(_v6[0] * w, _v6[1] * w, _v6[2] * w);
        if (_v6[3] || _v6[4] || _v6[5]) B.hips.quaternion.premultiply(_q.setFromEuler(_e.set(_v6[3] * w, _v6[4] * w, _v6[5] * w, 'YXZ')));
      }
      if (C.ik.length || C.ikk?.length) ik = true;
      if (C.footLock) lock = Math.max(lock, w);
    }
    if (!any && !this.watch) return false;
    if (!ik && !lock && !this.watch) return true;
    g.updateMatrixWorld(true);
    g.getWorldQuaternion(_gq);
    if (this.watch)
      for (const k in IK_TARGETS) {
        B[IK_TARGETS[k].bones[2]].getWorldPosition(this.ends[k]);
        this.targets[k].copy(this.ends[k]);
      }
    for (let k = 0; k < n; k++) {
      const [C, , w0] = entries[k];
      if (!C || w0 <= 0) continue;
      for (const e of C.ik) {
        const up = B[e.bones[0]], lo = B[e.bones[1]], end = B[e.bones[2]];
        const wt = w0 * e.w;
        if (wt <= 0) continue;
        end.getWorldPosition(_F);
        // the target: the end where the clip has it, moved by the offset (figure space)
        _T.copy(e.off).applyQuaternion(_gq).add(_F);
        up.getWorldPosition(_H);
        const len = lo.position.length() + end.position.length();
        const max = e.reach * len;
        _O.subVectors(_T, _H);
        if (_O.length() > max) _T.copy(_H).addScaledVector(_O.normalize(), max);
        _q1.copy(up.quaternion);
        _q2.copy(lo.quaternion);
        this.reach[e.name] = solveLimb(up, lo, end, _T, e.pole ? _P.copy(e.pole).applyQuaternion(_gq) : null);
        if (wt < 1) {
          // (the clip's limb and the solved one blended)
          _qa.copy(up.quaternion);
          up.quaternion.copy(_q1).slerp(_qa, wt);
          _qa.copy(lo.quaternion);
          lo.quaternion.copy(_q2).slerp(_qa, wt);
          up.updateMatrixWorld(true);
        }
        if (this.watch) this.targets[e.name].copy(_T);
      }
      // a custom clip's keyed ends: the hand or foot on its point (figure space) at its weight
      if (C.ikk)
        for (const e of C.ikk) {
          const act = entries[k][1];
          sampleVec(e.tab, clamp(act.time / act.getClip().duration, 0, 1), _v4, 4);
          const wt = w0 * _v4[3];
          if (wt <= 0) continue;
          const up = B[e.bones[0]], lo = B[e.bones[1]], end = B[e.bones[2]];
          _T.set(_v4[0], _v4[1], _v4[2]);
          g.localToWorld(_T);
          _q1.copy(up.quaternion);
          _q2.copy(lo.quaternion);
          this.reach[e.name] = solveLimb(up, lo, end, _T, null);
          if (wt < 1) {
            _qa.copy(up.quaternion);
            up.quaternion.copy(_q1).slerp(_qa, wt);
            _qa.copy(lo.quaternion);
            lo.quaternion.copy(_q2).slerp(_qa, wt);
            up.updateMatrixWorld(true);
          }
          if (this.watch) this.targets[e.name].copy(_T);
        }
    }
    // (the feet: locked; or only watched, for the editor's slide)
    if (lock > 0 || this.watch) this.lockFeet(dt, lock);
    return true;
  }
  /**
   * The feet held where they were set down (a walk's stance): a foot down (within a few cm of the
   * lowest it goes) is locked at that world point, the leg reaching for it, until it lifts (or
   * cannot reach); it eases on and off. How fast it would slide while down is kept (slide).
   */
  lockFeet(dt, weight) {
    const B = this.fig.bones, g = this.fig.group;
    for (const s of SIDES) {
      const F = this.feet[s];
      const up = B['thigh' + s], lo = B['shin' + s], end = B['foot' + s];
      end.getWorldPosition(_F);
      _L.copy(_F);
      g.worldToLocal(_L);
      const h = _L.y;
      F.minH = Math.min(F.minH + dt * 0.05, h);
      const down = h < F.minH + 0.03;
      // the slide: the foot's speed over the ground while down, as the clip has it
      if (F.has && dt > 0) {
        const v = down ? Math.hypot(_F.x - F.prev.x, _F.z - F.prev.z) / dt : 0;
        F.slide += (v - F.slide) * Math.min(1, dt * 8);
      }
      F.prev.copy(_F);
      F.has = true;
      this.slide[s] = F.slide;
      up.getWorldPosition(_H);
      const len = lo.position.length() + end.position.length();
      if (F.lock && (weight <= 0 || h > F.minH + 0.05 || _H.distanceTo(F.P) > len * 0.985)) F.lock = false;
      else if (!F.lock && weight > 0 && down && F.w < 0.05) {
        F.lock = true;
        F.P.copy(_F);
      }
      F.w = clamp(F.w + (F.lock ? 1 : -1) * dt * 14, 0, 1);
      this.locked[s] = F.lock;
      const w = F.w * weight;
      if (w <= 0) continue;
      _T.copy(_F).lerp(F.P, w);
      solveLimb(up, lo, end, _T, null);
    }
  }
}
