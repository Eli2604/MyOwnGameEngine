import * as THREE from 'three';
import { rigOf } from './rigFiles.js';

/**
 * A creature's clips by keys (the Rig's 🦴 Keys for any animal or dog: a camel of the library, a horse, a cat, a
 * shepherd dog…; rig/beastClipPanel.js the editor). Its bones are whatever its figure has (bonesOf: a skinned beast's
 * skeleton, F.b; a dog's or a small animal's jointed parts: its body, neck, head, jaw, legs' tops and lows, tail), its
 * IK handles found from them (ikHandles: each leg to its foot, the head on its neck, the tail, the body moved). Its
 * built-in moves are made by code each frame (render/beasts.js poseBeast, render/animals.js, render/dogs.js);
 * here one is baked into keys (each bone's turn, its body's place, its lift off the ground and its roll), edited
 * (a hoof, the head dragged by IK: ikChain; a bone turned), saved, and played in its place: in the Rig and in the
 * world (render/animals.js poseAnimal reads clipFor).
 *
 *  clip: { v: 1, id, label, len (s), loop, keys: [{ t, q: { bone: [x, y, z, w] }, body: [x, y, z] (its offset
 *          from rest), lift (m), roll (rad) }], sync?: 'phase'|'time', blend?: 'replace'|'layer'|'add', weight?: 0..1 }
 *  playClip(F, clip, t)         played over the built-in pose: a gait by the stride's phase, replacing, layered or added
 *  bakeClip(F, poseFn, id, o)   the built-in move sampled into keys (a gait over one stride, an act over its own time)
 *  sampleClip(clip, t) → a pose; applyPose(F, pose); keyPose(F) → the pose on F now
 *  ikChain(bones, end, target)  a chain turned so its end reaches target (world), CCD
 *  clipsFor(key), saveClip(key, clip), removeClip(key, id), clipFor(key, id): kept in this browser (localStorage),
 *  keyed by the figure (its library entry's id, else its species: figureKey)
 */
const STORE = 'fireSim.beastClips';
const R4 = (v) => Math.round(v * 1e4) / 1e4;
let CACHE = null;
const readAll = () => {
  if (CACHE) return CACHE;
  try {
    CACHE = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? '{}') ?? {};
  } catch {
    CACHE = {};
  }
  return CACHE;
};
const writeAll = () => {
  try {
    globalThis.localStorage?.setItem(STORE, JSON.stringify(CACHE ?? {}));
  } catch (e) {
    console.warn('[beastClips] not saved', e);
  }
};

/** The key a figure's clips are kept under (set where it is built: its library entry, its species, a dog's breed). */
export const figureKey = (F) => F?.clipKey ?? (F?.fitted ? 'entry:' + F.fitted : 'species:' + (F?.species ?? F?.kind ?? 'animal'));

/**
 * Its bones by name (cached on F): a skinned beast's (F.b); else its jointed parts (body, neck, head, jaw, the
 * legs' top and low by leg, the tail's pieces, the ears). Each one's rest place kept (userData.rest).
 */
export function bonesOf(F) {
  if (F._bones) return F._bones;
  let B = {};
  if (F.b) B = { ...F.b };
  else {
    for (const n of ['body', 'neck', 'head', 'jaw']) if (F[n]?.isObject3D) B[n] = F[n];
    for (const [id, L] of Object.entries(F.legs ?? {})) {
      if (L?.top?.isObject3D) B[id + 'top'] = L.top;
      if (L?.low?.isObject3D) B[id + 'low'] = L.low;
    }
    (Array.isArray(F.tail) ? F.tail : []).forEach((o, i) => o?.isObject3D && (B['tail' + i] = o));
    (Array.isArray(F.ears) ? F.ears : []).forEach((e, i) => (e?.m ?? e)?.isObject3D && (B['ear' + i] = e.m ?? e));
  }
  for (const o of Object.values(B)) o.userData.rest ??= o.position.clone();
  return (F._bones = B);
}
const _bb = new THREE.Box3(), _bc = new THREE.Vector3();
/** A point at the far end of a part (its lowest, a foot; else its furthest from its joint): an Object3D in it, made once. */
function tipOf(o, down = true) {
  let t = o.children.find((c) => c.name === '_tip');
  if (t) return t;
  o.updateWorldMatrix(true, true);
  _bb.makeEmpty();
  o.traverse((m) => m.isMesh && m.geometry && _bb.union(new THREE.Box3().setFromObject(m)));
  t = new THREE.Object3D();
  t.name = '_tip';
  if (!_bb.isEmpty()) {
    _bb.getCenter(_bc);
    const p = down ? new THREE.Vector3(_bc.x, _bb.min.y, _bc.z) : _bc.clone();
    t.position.copy(o.worldToLocal(p));
  }
  o.add(t);
  return t;
}

/** A clip cleaned (its keys in order, numbers kept to 4 places), or null. */
export function normalizeClip(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.keys)) return null;
  const len = Math.min(60, Math.max(0.1, +c.len || 1));
  const keys = c.keys
    .filter((k) => k && Number.isFinite(+k.t))
    .map((k) => ({
      t: R4(Math.min(len, Math.max(0, +k.t))),
      q: Object.fromEntries(Object.entries(k.q ?? {}).filter(([, v]) => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)).map(([n, v]) => [n, v.map(R4)])),
      body: Array.isArray(k.body) && k.body.length === 3 && k.body.every(Number.isFinite) ? k.body.map(R4) : [0, 0, 0],
      lift: Number.isFinite(+k.lift) ? R4(+k.lift) : 0,
      roll: Number.isFinite(+k.roll) ? R4(+k.roll) : 0,
      // (a sliding bone's way from its rest: a hoist, a spreader; objects/rigFit.js joint 'slide')
      ...(k.p && typeof k.p === 'object' && Object.keys(k.p).length ? { p: Object.fromEntries(Object.entries(k.p).filter(([, v]) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)).map(([n, v]) => [n, v.map(R4)])) } : {}),
    }))
    .sort((a, b) => a.t - b.t);
  if (!keys.length) return null;
  const id = String(c.id ?? 'clip').replace(/[^\w-]/g, '').slice(0, 32) || 'clip';
  // (how it plays over the built-in pose, kept only when not the default: playClip)
  const blend = BLENDS.includes(c.blend) ? c.blend : 'replace';
  const weight = Number.isFinite(+c.weight) && c.weight !== null && c.weight !== '' ? Math.min(1, Math.max(0, +c.weight)) : 1;
  const sync = c.sync === 'phase' || c.sync === 'time' ? c.sync : null;
  return { v: 1, id, label: String(c.label ?? id).slice(0, 48), len, loop: c.loop !== false, keys, ...(blend !== 'replace' ? { blend } : {}), ...(weight !== 1 ? { weight: R4(weight) } : {}), ...(sync ? { sync } : {}) };
}

/**
 * How a saved clip plays over the creature's built-in pose (FEAT-208, PLAN3 HM):
 *  - sync 'phase': a cyclic move (a gait) is sampled at the stride's phase (F.phase × its length), which the built-in
 *    move advances by the distance covered, so its feet stay planted at any speed; 'time': at the world's time (an act).
 *    Not set: by phase when it loops and its id is a gait's (walk, trot …), else by time.
 *  - blend 'replace' (in place of the built-in, the default), 'layer' (the built-in turned toward it by its weight),
 *    'add' (its change from its first key added on top of the built-in, × its weight).
 *  - weight 0..1 (default 1).
 */
export const BLENDS = ['replace', 'layer', 'add'];
export const syncOf = (c) => c.sync ?? (c.loop && isGaitId(c.id) ? 'phase' : 'time');
/** The time in clip c to sample for F at world time t: its stride's phase × its length when phase-locked. */
export const clipTime = (c, F, t) => (syncOf(c) === 'phase' && Number.isFinite(F?.phase) ? (((F.phase % 1) + 1) % 1) * c.len : t);
/** The clip for its act: one saved under its act's id (anim), else under its gait's (F.gait, set by its built-in pose: a 'move' plays its walk's). */
export const clipOf = (F, anim) => (F?.clipKey && !F.noClips ?(anim ? clipFor(F.clipKey, anim) : null) ?? (F.gait && F.gait !== 'stand' ? clipFor(F.clipKey, F.gait) : null) : null);

const _ql = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _vb = new THREE.Vector3();
/**
 * Clip c played on F at world time t over the pose F has now (its built-in move's): sampled by its sync, put on by its
 * blend and weight. root: the figure's root for its lift and roll (null in the world: its place is the simulation's).
 */
export function playClip(F, c, t, root = null) {
  const P = sampleClip(c, clipTime(c, F, t));
  const blend = c.blend ?? 'replace', w = c.weight ?? 1;
  if (blend === 'replace' && w >= 1) return applyPose(F, P, root);
  if (w <= 0) return;
  const Bn = bonesOf(F);
  if (blend === 'add') {
    // (its change from its first key, × w, on top of each bone's built-in turn and place)
    const K0 = c.keys[0];
    for (const [n, v] of Object.entries(P.q)) {
      const o = Bn[n];
      if (!o) continue;
      const r = K0.q[n] ?? [0, 0, 0, 1];
      _qr.set(r[0], r[1], r[2], r[3]).invert();
      _ql.set(v[0], v[1], v[2], v[3]).premultiply(_qr);
      _qi.identity().slerp(_ql, w);
      o.quaternion.multiply(_qi);
    }
    if (Bn.body) Bn.body.position.add(_vb.set(P.body[0] - K0.body[0], P.body[1] - K0.body[1], P.body[2] - K0.body[2]).multiplyScalar(w));
    for (const [n, v] of Object.entries(P.p ?? {})) {
      const r = K0.p?.[n] ?? [0, 0, 0];
      if (Bn[n] && n !== 'body') Bn[n].position.add(_vb.set(v[0] - r[0], v[1] - r[1], v[2] - r[2]).multiplyScalar(w));
    }
    if (root) {
      root.position.y += (P.lift - K0.lift) * w;
      root.rotation.z += (P.roll - K0.roll) * w;
    }
    return;
  }
  // layer (or a replace weighed): each bone turned and moved toward the clip's by w
  for (const [n, o] of Object.entries(Bn)) {
    const v = P.q[n];
    if (v) _ql.set(v[0], v[1], v[2], v[3]);
    else _ql.identity();
    o.quaternion.slerp(_ql, w);
    _vb.copy(o.userData.rest);
    const d = n === 'body' ? P.body : P.p?.[n];
    if (d) (_vb.x += d[0]), (_vb.y += d[1]), (_vb.z += d[2]);
    o.position.lerp(_vb, w);
  }
  if (root) {
    root.position.y += (P.lift - root.position.y) * w;
    root.rotation.z += (P.roll - root.rotation.z) * w;
  }
}

/** The pose on F now: each bone's turn, its body's offset from rest, the root's lift and roll; p: the other bones moved from their rest (a slide's). */
export function keyPose(F, root = F.root) {
  const q = {}, p = {}, Bn = bonesOf(F);
  for (const [n, o] of Object.entries(Bn)) {
    q[n] = [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w].map(R4);
    const r = o.userData.rest;
    if (n !== 'body' && r && o.position.distanceToSquared(r) > 1e-10) p[n] = [o.position.x - r.x, o.position.y - r.y, o.position.z - r.z].map(R4);
  }
  const b = Bn.body, r = b?.userData.rest;
  return { q, body: b ? [b.position.x - r.x, b.position.y - r.y, b.position.z - r.z].map(R4) : [0, 0, 0], lift: R4(root?.position.y ?? 0), roll: R4(root?.rotation.z ?? 0), ...(Object.keys(p).length ? { p } : {}) };
}

/** A pose put on F (bones not in it: at rest). */
export function applyPose(F, P, root = F.root) {
  const Bn = bonesOf(F);
  for (const [n, o] of Object.entries(Bn)) {
    const v = P.q[n];
    if (v) o.quaternion.set(v[0], v[1], v[2], v[3]);
    else o.quaternion.identity();
    o.position.copy(o.userData.rest);
  }
  Bn.body?.position.add(new THREE.Vector3(...P.body));
  for (const [n, v] of Object.entries(P.p ?? {})) if (Bn[n] && n !== 'body') Bn[n].position.add(new THREE.Vector3(...v));
  if (root) {
    root.position.y = P.lift;
    root.rotation.z = P.roll;
  }
}

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
/** The clip's pose at t (looped or held at its ends), between its two keys (bones slerped). */
export function sampleClip(c, t) {
  const K = c.keys;
  if (c.loop) t = ((t % c.len) + c.len) % c.len;
  else t = Math.min(c.len, Math.max(0, t));
  let i = K.length - 1;
  for (let k = 0; k < K.length; k++) if (K[k].t > t) { i = k - 1; break; }
  let A, B, f;
  if (i < 0) {
    // before the first key: from the last (looped) or held
    A = c.loop ? K[K.length - 1] : K[0];
    B = K[0];
    const span = c.loop ? K[0].t + c.len - K[K.length - 1].t : 1;
    f = c.loop && span > 0 ? (t + c.len - K[K.length - 1].t) / span : 1;
  } else if (i === K.length - 1) {
    A = K[i];
    B = c.loop ? K[0] : K[i];
    const span = c.loop ? K[0].t + c.len - K[i].t : 1;
    f = c.loop && span > 0 ? (t - K[i].t) / span : 0;
  } else {
    A = K[i];
    B = K[i + 1];
    f = (t - A.t) / Math.max(1e-6, B.t - A.t);
  }
  f = Math.min(1, Math.max(0, f));
  // (eased in and out between keys: a pose held at a key, as a hand-keyed clip reads)
  const s = f * f * (3 - 2 * f);
  const q = {};
  for (const n of new Set([...Object.keys(A.q), ...Object.keys(B.q)])) {
    const a = A.q[n] ?? [0, 0, 0, 1], b = B.q[n] ?? [0, 0, 0, 1];
    _qa.set(...a).slerp(_qb.set(...b), s);
    q[n] = [_qa.x, _qa.y, _qa.z, _qa.w];
  }
  const L = (x, y) => x + (y - x) * s;
  const p = {};
  for (const n of new Set([...Object.keys(A.p ?? {}), ...Object.keys(B.p ?? {})])) {
    const a = A.p?.[n] ?? [0, 0, 0], b = B.p?.[n] ?? [0, 0, 0];
    p[n] = a.map((v, k) => L(v, b[k]));
  }
  return { q, body: A.body.map((v, k) => L(v, B.body[k])), lift: L(A.lift, B.lift), roll: L(A.roll, B.roll), ...(Object.keys(p).length ? { p } : {}) };
}

/**
 * The built-in move baked into keys: poseFn(F, anim, t, dt) run from its start (a gait: over one stride, its phase from
 * 0 round to 1 again; an act: over o.len), a key every o.step s. → a clip.
 */
export function bakeClip(F, poseFn, id, o = {}) {
  const root = o.root ?? F.root;
  const step = o.step ?? 0.1, dt = 1 / 60;
  F.phase = 0;
  let len = o.len ?? null;
  if (!len && o.gait) {
    // (how long one stride takes: its phase round once)
    let t = 0, last = 0;
    for (; t < 10; t += dt) {
      poseFn(id, t, dt);
      if (F.phase < last) break;
      last = F.phase;
    }
    len = Math.max(0.2, t);
    F.phase = 0;
  }
  len ??= 1.6;
  const keys = [];
  let t = 0, next = 0;
  poseFn(id, 0, 0);
  while (next <= len - step / 2 + 1e-6) {
    while (t < next - 1e-9) {
      const d = Math.min(dt, next - t);
      t += d;
      poseFn(id, t, d);
    }
    keys.push({ t: R4(next), ...keyPose(F, root) });
    next += step;
  }
  return normalizeClip({ id, label: o.label ?? id, len, loop: o.loop !== false, keys });
}

/** A built-in move that is a gait (baked over one stride) by its id. */
/** (the moves that are gaits, the acts' own times, the legs' names: the rig file's, public/examples/rigs/beasts.rig.json) */
const RIG = rigOf('beasts');
const GAIT = new RegExp(RIG.gaits.join('|'));
export const isGaitId = (id) => GAIT.test(id);
/** An act's own time (s) when baked (else 2 s). */
export const ACT_LEN = RIG.actLength;

/** The key at t (within a frame of it) or where one would go: index, or -1. */
export const keyAt = (c, t, near = 1 / 30) => c.keys.findIndex((k) => Math.abs(k.t - t) <= near);

/** The pose on F set as the key at t (a new key there if none is). → its index. */
export function setKey(c, t, F, root = F.root) {
  const P = keyPose(F, root);
  let i = keyAt(c, t);
  if (i >= 0) c.keys[i] = { ...c.keys[i], ...P };
  else {
    c.keys.push({ t: R4(t), ...P });
    c.keys.sort((a, b) => a.t - b.t);
    i = keyAt(c, t);
  }
  return i;
}

const _e = new THREE.Vector3(), _j = new THREE.Vector3(), _to = new THREE.Vector3(), _a = new THREE.Vector3(), _ax = new THREE.Vector3();
const _q = new THREE.Quaternion(), _pw = new THREE.Quaternion();
/**
 * A chain of bones (root first) turned so the end (an Object3D: the hoof's bone, the head) comes to target (world),
 * by cyclic coordinate descent; each joint's turn per pass at most maxStep rad. → the distance left (m).
 */
export function ikChain(chain, end, target, iters = 12, maxStep = 0.6) {
  let d = Infinity;
  for (let it = 0; it < iters; it++) {
    for (let k = chain.length - 1; k >= 0; k--) {
      const j = chain[k];
      j.updateWorldMatrix(true, true);
      end.getWorldPosition(_e);
      j.getWorldPosition(_j);
      _a.subVectors(_e, _j);
      _to.subVectors(target, _j);
      if (_a.lengthSq() < 1e-10 || _to.lengthSq() < 1e-10) continue;
      _a.normalize();
      _to.normalize();
      let ang = Math.acos(Math.min(1, Math.max(-1, _a.dot(_to))));
      if (ang < 1e-5) continue;
      ang = Math.min(ang, maxStep);
      _ax.crossVectors(_a, _to);
      if (_ax.lengthSq() < 1e-12) continue;
      _ax.normalize();
      // (the turn in the world, into the joint's parent's frame)
      j.parent.getWorldQuaternion(_pw);
      _ax.applyQuaternion(_pw.invert());
      _q.setFromAxisAngle(_ax, ang);
      j.quaternion.premultiply(_q);
    }
    chain[0].updateWorldMatrix(true, true);
    d = end.getWorldPosition(_e).distanceTo(target);
    if (d < 1e-3) break;
  }
  return d;
}

/**
 * Its feet planted (FEAT-208, PLAN3 HM): a foot-lock IK layer over its gait (the built-in move or a clip by keys).
 * Each foot is locked where it touched down (its foot at its lowest: within 4 % of its leg of the lowest it has been)
 * and held there as the body goes on (the distance covered, v × dt, along its forward: from its body to its head) by
 * the leg's chain reaching it (ikChain); let go as the gait lifts it (or past 40 % of its leg from where the gait has
 * it: turning, stopping). F.footLock false: none (the renderer's far creatures). Its state kept on F (F._fl).
 * A hoofed beast in its built-in gait says when each hoof is down (F.downOn, F.down[leg]: render/beasts.js poseBeast by
 * sim/hoofGait.js, FEAT-323): locked from when it lands to when it is lifted, as its print is made, the hoof flat.
 */
export function footLock(F, v, dt) {
  if (F.footLock === false || !(v > 0)) {
    if (F._fl) for (const f of F._fl.feet) f.lock = false;
    return 0;
  }
  const S = (F._fl ??= footLockOf(F));
  if (!S?.feet.length) return 0;
  // (in its own frame: a big one's, × its size, goes on as far in the world; FEAT-323)
  S.s += (v * dt) / (F.root.scale.x || 1);
  F.root.updateMatrixWorld(true);
  let n = 0;
  for (const f of S.feet) {
    f.h.end.getWorldPosition(_fw);
    F.root.worldToLocal(_fw);
    // (its lowest, let up slowly: a slope, a gait that lifts it)
    f.min = Math.min(f.min + dt * 0.05 * f.len, _fw.y);
    // (down by its gait where it says so: the hoofed in their built-in gaits; else by how low it is)
    const byGait = !!(F.downOn && F.down);
    const down = byGait ? !!F.down[f.h.id] : _fw.y <= f.min + 0.04 * f.len;
    if (!down) {
      f.lock = false;
      continue;
    }
    if (!f.lock) {
      f.lock = true;
      f.L.copy(_fw).addScaledVector(S.fwd, S.s);
    }
    _ft.copy(f.L).addScaledVector(S.fwd, -S.s);
    if (_ft.distanceTo(_fw) > 0.4 * f.len) {
      f.lock = false;
      continue;
    }
    // (how far short of it the leg is: the body gone on past where it reaches)
    f.miss = ikChain(f.h.chain, f.h.end, F.root.localToWorld(_ft), 4);
    // (a hoof down by its gait: flat on the ground as it stands, its rest turn the figure's, not rocked with the leg
    // above it; its print under it: sim/hoofGait.js soleAtLanding)
    if (byGait && f.h.end.isBone && f.h.end.parent) {
      F.root.getWorldQuaternion(_qf);
      f.h.end.quaternion.copy(f.h.end.parent.getWorldQuaternion(_qp).invert().multiply(_qf));
      f.h.end.updateMatrixWorld(true);
    }
    n++;
  }
  return n;
}
function footLockOf(F) {
  const legs = new Set([...(RIG.skinnedLegs ?? []), ...Object.keys(F.legs ?? {})]);
  const H = ikHandles(F).filter((h) => h.chain && legs.has(h.id));
  const b = bonesOf(F);
  F.root.updateMatrixWorld(true);
  // (its forward: from its body to its head, level)
  const fwd = new THREE.Vector3(0, 0, 1);
  if (b.head && b.body) {
    const h = F.root.worldToLocal(b.head.getWorldPosition(new THREE.Vector3())), o = F.root.worldToLocal(b.body.getWorldPosition(new THREE.Vector3()));
    fwd.set(h.x - o.x, 0, h.z - o.z);
    if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, 1);
    fwd.normalize();
  }
  const feet = H.map((h) => {
    const top = h.chain[0].getWorldPosition(new THREE.Vector3()), end = h.end.getWorldPosition(new THREE.Vector3());
    return { h, len: Math.max(1e-3, top.distanceTo(end)), min: Infinity, lock: false, L: new THREE.Vector3() };
  });
  return { s: 0, fwd, feet };
}
const _fw = new THREE.Vector3(), _ft = new THREE.Vector3(), _qf = new THREE.Quaternion(), _qp = new THREE.Quaternion();

const LEG_LABEL = RIG.legs;
/**
 * Its IK handles, found from its bones: each leg to its foot (a skinned beast's bones 0-2, its end the hoof; a jointed
 * one's top and low, its end the low's tip), its head on its neck, its tail's tip, its body (moved, not turned); and the
 * chains its rig declares (F.chains: [{ id, label, chain: [bones, root first], end }], an octopus's arms each to its tip)
 * or, none declared, its bones named as chains (arm0_0, arm0_1 …: each chain to its last bone).
 */
export function ikHandles(F) {
  const b = bonesOf(F), out = [];
  // (chains the figure's rig declares: an octopus's arms, each to its tip; render/riggedObject.js F.chains)
  for (const c of Array.isArray(F.chains) ? F.chains : []) if (c?.chain?.length && c.end) out.push({ id: c.id, label: c.label ?? c.id, chain: c.chain, end: c.end });
  // (else chains by their bones' names: <name>_0, <name>_1 …, each to its last; a skinned figure's, none declared)
  if (F.b && !F.chains) {
    const by = {};
    for (const n of Object.keys(b)) {
      const m = /^(.*\D)_?(\d+)_(\d+)$/.exec(n) ?? /^(.+)_(\d+)$/.exec(n);
      if (!m) continue;
      const key = m.length === 4 ? m[1] + m[2] : m[1], k = +(m.length === 4 ? m[3] : m[2]);
      (by[key] ??= []).push([k, b[n]]);
    }
    for (const [key, list] of Object.entries(by)) {
      if (list.length < 2) continue;
      list.sort((p, q) => p[0] - q[0]);
      out.push({ id: key, label: key.replace(/^(\D+)(\d+)$/, (s, w, i) => `${w[0].toUpperCase()}${w.slice(1)} ${+i + 1}`), chain: list.slice(0, -1).map((x) => x[1]), end: list.at(-1)[1] });
    }
  }
  if (F.b) {
    for (const L of RIG.skinnedLegs) if (b[L + '0'] && b[L + '3']) out.push({ id: L, label: LEG_LABEL[L], chain: [b[L + '0'], b[L + '1'], b[L + '2']].filter(Boolean), end: b[L + '3'] });
    if (b.head && b.neck) out.push({ id: 'head', label: 'Head', chain: [b.neck, b.neck2].filter(Boolean), end: b.head });
    const tl = ['tail0', 'tail1', 'tail2', 'tail3'].filter((n) => b[n]);
    if (tl.length > 1) out.push({ id: 'tail', label: 'Tail', chain: tl.slice(0, -1).map((n) => b[n]), end: tipOf(b[tl.at(-1)], false) });
  } else {
    for (const id of Object.keys(F.legs ?? {})) if (b[id + 'top'] && b[id + 'low']) out.push({ id, label: LEG_LABEL[id] ?? 'Leg ' + id, chain: [b[id + 'top'], b[id + 'low']], end: tipOf(b[id + 'low']) });
    if (b.head && b.neck) out.push({ id: 'head', label: 'Head', chain: [b.neck], end: b.head });
    const tl = Object.keys(b).filter((n) => /^tail\d+$/.test(n));
    if (tl.length > 1) out.push({ id: 'tail', label: 'Tail', chain: tl.slice(0, -1).map((n) => b[n]), end: tipOf(b[tl.at(-1)], false) });
  }
  if (b.body) out.push({ id: 'body', label: 'Body (moved)', body: true, end: b.body });
  return out;
}

/** Its clips saved (id → clip). */
export function clipsFor(key) {
  const all = readAll()[key] ?? {};
  return Object.fromEntries(Object.entries(all).map(([id, c]) => [id, normalizeClip(c)]).filter(([, c]) => c));
}
const NORM = new WeakMap();
export const clipFor = (key, id) => {
  const c = readAll()[key]?.[id];
  if (!c) return null;
  if (!NORM.has(c)) NORM.set(c, normalizeClip(c));
  return NORM.get(c);
};
export function saveClip(key, clip) {
  const c = normalizeClip(clip);
  if (!c) return null;
  const all = readAll();
  (all[key] ??= {})[c.id] = c;
  writeAll();
  return c;
}
export function removeClip(key, id) {
  const all = readAll();
  if (all[key]) delete all[key][id];
  writeAll();
}
/** (the tests': the cache forgotten) */
export const _resetClipCache = () => (CACHE = null);
