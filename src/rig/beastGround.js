import * as THREE from 'three';
import { GROUND_IK_RULES, groundIKNow } from '../operator/groundIK.js';
import { ikHandles } from './beastClips.js';
import { rigOf } from './rigFiles.js';

/**
 * A four-legged beast's feet on uneven ground (AAA-23 stage 1, WP-ANIM1; docs/engine/editor/animation-editor.md#feet-on-uneven-ground):
 * the skinned beasts whose rig has the legs as chains (render/beasts.js: a horse, a deer, cattle, a fox …; each leg
 * <id>0..2 to its hoof <id>3, rig/beastClips.js ikHandles). Their gaits and clips are made on a level floor through
 * the root; on a slope, a bank or a step each hoof's ground is probed (operator/groundIK.js groundProbeOf), the body
 * (its pelvis and chest together: render/beasts.js's `body` bone, the hips and chest under it) pitched by the
 * difference between the fore and hind feet's ground (up to beasts.maxPitch), lowered by as much as its lowest hoof needs, the
 * head kept up by part of the pitch (headKeep), and each leg reaching its hoof's place over the ground (CCD, each joint
 * kept within its range after each turn: the rig file's ragdoll, its lower leg's hinge (the fore knee, the hock: bone 2)
 * and its upper leg's ball (bone 0's cone); bone 1's the rules' beasts.joints; each species its own rig file
 * (rigs/<species>.rig.json: deer, cattle, sheep, goat, boar, fox, elephant, WP-RAGDOLL5), one with none the horse's; never past where the clip itself has the joint: beastLimits, AAA-23 stage 2), the hoof turned to the
 * ground where it is down. Over A10-style foot locking (rig/beastClips.js footLock: a hoof held
 * where it came down in x and z, this sets its height there). Eased on and off over beasts.blend s; only near (F.footLock:
 * render/animals.js's nearest level), on a tier whose rules say so, upright (no pitch of its own: a leap, the air).
 *
 *   groundBeast(F, a, probe, dt)   after poseAnimal (render/animals.js); → whether it changed the pose. Its state F._gik:
 *                                  w, pitch, dy, o { leg: m over its level floor }, stats { probes, frames }
 *   beastLimits(species)           { F, H: [bone 0 { cone }, bone 1 { lo, hi }, bone 2 { lo, hi }] } (rad, from the rest pose)
 *   groundParted(F, a, probe, dt, near)
 *                                  the same for an animal of parts (render/animals.js: a cat, a big cat, a rabbit, a
 *                                  squirrel; render/dogs.js: a dog; the rules' parted.kinds): each leg (its top and its
 *                                  low part, rig/beastClips.js ikHandles) bent in its own plane onto its paw's place by
 *                                  two-bone IK (its fold the clip's past bendTrust, else parted.fold's way), both within parted.joints
 *                                  (or the clip's own); lengths in its legs' length; each paw turned to the ground
 *                                  where it is down (pawTurn: parted.paw, within its pitch and roll; AAA-23 stage 3).
 *                                  Its state F._gik as above (and pawTurn { leg: [pitch, roll] rad }).
 *   pawTurn(paw, Qclip, n, w, lim) a paw (an Object3D under its lower leg, its rest kept) turned about its sole's
 *                                  middle from Qclip (its world turn as the clip had it over the level floor) towards
 *                                  the ground's normal n by w, within lim { pitch, roll }; → [pitch, roll] (rad)
 */

const LEGS = ['LF', 'RF', 'LH', 'RH'];
const _E = new THREE.Vector3(), _R = new THREE.Vector3(), _fwd = new THREE.Vector3(), _n = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

function legsOf(F) {
  if (F._gikLegs) return F._gikLegs;
  const H = ikHandles(F).filter((h) => h.chain?.length && LEGS.includes(h.id));
  return (F._gikLegs = H.length === 4 ? H : null);
}

export function groundBeast(F, a, probe, dt, rules = GROUND_IK_RULES) {
  const R = rules.beasts;
  if (!R?.enabled || !F?.beast || !F.b?.body) return false;
  const S = (F._gik ??= { w: 0, fresh: true, pitch: 0, dy: 0, o: {}, n: {}, E: {}, stats: { probes: 0, frames: 0 } });
  const on = !!probe && F.footLock !== false && groundIKNow(rules) && !a?.dead && !a?.air && !a?.swim && !R.skipAnims?.includes(a?.anim) && Math.abs(a?.pitch ?? 0) < 0.02;
  const legs = on ? legsOf(F) : F._gikLegs;
  if ((!on || !legs) && S.w <= 0) {
    S.fresh = true;
    return false;
  }
  if (!legs) return false;
  S.w = on ? Math.min(1, S.w + dt / Math.max(1e-3, R.blend)) : Math.max(0, S.w - dt / Math.max(1e-3, R.blend));
  const W = S.w * S.w * (3 - 2 * S.w);
  const kf = S.fresh ? 1 : 1 - Math.exp(-dt / Math.max(1e-3, R.follow));
  S.fresh = false;
  S.stats.frames++;
  const root = F.root;
  root.updateMatrixWorld(true);
  const k = root.scale.x || 1;
  root.getWorldPosition(_R);
  const rootY = _R.y;
  // (each leg joint's angle as the clip has it: the ranges never narrower than that)
  const LIM = beastLimits(F.species, rules);
  for (const h of legs) {
    const C = (S.clip ??= {})[h.id] ?? (S.clip[h.id] = []);
    h.chain.forEach((j, i) => (C[i] = i === 0 ? ballAngle(j.quaternion) : hingeAngle(j.quaternion)));
  }
  // each hoof's ground: its height over the level floor through the root
  for (const h of legs) {
    const E = (S.E[h.id] ??= new THREE.Vector3());
    h.end.getWorldPosition(E);
    let o = 0;
    _n.set(0, 1, 0);
    if (on) {
      const hit = probe(E.x, E.z, Math.max(rootY, E.y) + R.probeUp * k, (R.probeUp + R.maxStep) * k + 0.2);
      S.stats.probes++;
      if (hit && Math.abs(hit.y - rootY) <= R.maxStep * k) {
        o = hit.y - rootY;
        _n.fromArray(hit.n);
      }
    }
    S.o[h.id] = S.o[h.id] == null ? o : S.o[h.id] + (o - S.o[h.id]) * kf;
    (S.n[h.id] ??= new THREE.Vector3(0, 1, 0)).lerp(_n, kf).normalize();
  }
  const E = S.E, O = S.o;
  const oF = (O.LF + O.RF) / 2, oH = (O.LH + O.RH) / 2;
  _fwd.set(0, 0, 1).transformDirection(root.matrixWorld);
  _fwd.y = 0;
  _fwd.normalize();
  const span = Math.max(0.2 * k, ((E.LF.x + E.RF.x - E.LH.x - E.RH.x) * _fwd.x + (E.LF.z + E.RF.z - E.LH.z - E.RH.z) * _fwd.z) / 2);
  S.pitch = Math.max(-R.maxPitch, Math.min(R.maxPitch, Math.atan2(oF - oH, span))) * W;
  // the body (pelvis and chest) pitched about its middle; its head kept up by part of it
  const b = F.b;
  if (Math.abs(S.pitch) > 1e-5) {
    b.body.quaternion.premultiply(_q.setFromAxisAngle(X, -S.pitch));
    if (b.neck && R.headKeep) b.neck.quaternion.premultiply(_q.setFromAxisAngle(X, S.pitch * R.headKeep));
    root.updateMatrixWorld(true);
  }
  // (then lowered by as much as the hoof furthest below its place, carried with it, still needs (a leg cannot be
  // longer than the clip has it; the others fold to theirs: AAA-23 stage 2, across a slope); raised by at most maxRise)
  let off = Infinity;
  for (const h of legs) off = Math.min(off, E[h.id].y + O[h.id] * W - h.end.getWorldPosition(_E).y);
  S.dy = Math.max(-R.maxDrop * k, Math.min(R.maxRise * k, off));
  if (Math.abs(S.dy) > 1e-6) {
    b.body.position.y += S.dy / k;
    root.updateMatrixWorld(true);
  }
  // each leg onto its hoof's place over the ground, the hoof turned to it where it is down
  root.getWorldQuaternion(_qr);
  const standing = !(F.downOn && F.down);
  for (const h of legs) {
    _E.copy(E[h.id]);
    _E.y += O[h.id] * W;
    // (a leg that must be shorter folded first as its gait folds it (beasts.fold): CCD alone bends a straight leg any way)
    const fore = h.id[1] === 'F';
    foldTo(h, _E, R.fold?.[fore ? 'fore' : 'hind']);
    limitedChain(h.chain, h.end, _E, R.iters, LIM[fore ? 'F' : 'H'], S.clip[h.id]);
    if ((standing || F.down[h.id]) && h.end.isBone && h.end.parent) {
      _q.setFromUnitVectors(UP, S.n[h.id]);
      _q.slerp(_qp.identity(), 1 - W).multiply(_qr);
      h.end.quaternion.copy(h.end.parent.getWorldQuaternion(_qp).invert().multiply(_q));
      h.end.updateMatrixWorld(true);
    }
  }
  return true;
}

/* ---------------------------------------------------------------- the legs' joints' ranges */
const _qi = new THREE.Quaternion(), _qj = new THREE.Quaternion();
/** A hinge's angle about x (the bone's turn's part about its x; rad, from the rest pose). */
function hingeAngle(q) {
  let a = 2 * Math.atan2(q.x, q.w);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
/** A ball joint's turn off the rest pose (rad). */
const ballAngle = (q) => 2 * Math.acos(Math.min(1, Math.abs(q.w)));

const LIMITS = new Map();
/**
 * A beast's legs' joints' ranges (rad, from the rest pose): its own rig file's ragdoll (rigs/<species>.rig.json, by its
 * anatomy: WP-RAGDOLL5; the rules' joints.fallback's, the horse's, where it has none):
 * bone 0 its upper leg's ball (the cone), bone 2 its lower leg's hinge (the fore knee, the hock); bone 1 the rules'
 * (beasts.joints fore1, hind1: the ragdoll has the upper leg as one part). { F: [...], H: [...] }.
 */
export function beastLimits(species, rules = GROUND_IK_RULES) {
  const key = species ?? 'horse';
  let L = LIMITS.get(key);
  if (L) return L;
  const J = rules.beasts?.joints ?? {};
  let parts = null;
  for (const n of [key, J.fallback ?? 'horse']) {
    try {
      parts = rigOf(n)?.ragdoll?.parts ?? null;
    } catch {
      parts = null; // (no rig file of its own)
    }
    if (parts) break;
  }
  const hinge = (p, d) => (p?.joint?.type === 'hinge' ? { lo: p.joint.lower, hi: p.joint.upper } : { lo: d[0], hi: d[1] });
  const cone = (p, d) => ({ cone: p?.joint?.cone ?? d });
  L = {
    F: [cone(parts?.foreLUp, J.cone ?? 0.8), { lo: J.fore1?.[0] ?? -1, hi: J.fore1?.[1] ?? 0.4 }, hinge(parts?.foreLLo, [-0.05, 1.9])],
    H: [cone(parts?.hindLUp, J.cone ?? 0.8), { lo: J.hind1?.[0] ?? -0.4, hi: J.hind1?.[1] ?? 1.5 }, hinge(parts?.hindLLo, [-1.9, 0.05])],
  };
  LIMITS.set(key, L);
  return L;
}

/** A joint kept within its range, or within the clip's own where the clip has it past that (c: its clip angle). */
function keepIn(j, lim, c) {
  if (!lim) return;
  const q = j.quaternion;
  if (lim.cone != null) {
    const a = ballAngle(q), m = Math.max(lim.cone, c ?? 0);
    if (a > m + 1e-6) q.slerpQuaternions(_qi.identity(), _qj.copy(q), m / a);
    return;
  }
  const lo = Math.min(lim.lo, c ?? lim.lo), hi = Math.max(lim.hi, c ?? lim.hi);
  const a = hingeAngle(q);
  q.setFromAxisAngle(X, Math.max(lo, Math.min(hi, a)));
}

const _e = new THREE.Vector3(), _j = new THREE.Vector3(), _a = new THREE.Vector3(), _to = new THREE.Vector3(), _ax = new THREE.Vector3();
const _pw = new THREE.Quaternion(), _qs = new THREE.Quaternion();
/** A leg's chain onto target by CCD (as rig/beastClips.js ikChain), each joint kept in its range after each turn. */
function limitedChain(chain, end, target, iters, lims, clip, maxStep = 0.6) {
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
      j.parent.getWorldQuaternion(_pw);
      _ax.applyQuaternion(_pw.invert());
      j.quaternion.premultiply(_qs.setFromAxisAngle(_ax, ang));
      keepIn(j, lims?.[k], clip?.[k]);
    }
    chain[0].updateWorldMatrix(true, true);
    d = end.getWorldPosition(_e).distanceTo(target);
    if (d < 1e-3) break;
  }
  return d;
}

/**
 * A leg folded as its gait folds it (pattern: each chain bone's turn about its x per unit of fold, beasts.fold) by as
 * much as brings its hoof as near its hip as the target is (bisection; none where the target is no nearer).
 */
function foldTo(h, T, pattern) {
  const c = h.chain;
  if (!pattern) return;
  c[0].updateWorldMatrix(true, true);
  c[0].getWorldPosition(_j);
  const want = _j.distanceTo(T);
  if (want >= h.end.getWorldPosition(_e).distanceTo(_j) - 1e-4) return;
  const q0 = c.map((j) => j.quaternion.clone());
  const set = (f) => {
    c.forEach((j, i) => j.quaternion.copy(q0[i]).multiply(_qs.setFromAxisAngle(X, f * (pattern[i] ?? 0))));
    c[0].updateWorldMatrix(false, true);
    return h.end.getWorldPosition(_e).distanceTo(_j);
  };
  let lo = 0, hi = 1.2;
  if (set(hi) > want) return;
  for (let it = 0; it < 14; it++) {
    const m = (lo + hi) / 2;
    if (set(m) > want) lo = m;
    else hi = m;
  }
  set(hi);
}

/* ---------------------------------------------------------------- an animal of parts: a cat, a dog */
const _Jt = new THREE.Vector3(), _Jl = new THREE.Vector3(), _Et = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3();
const _axT = new THREE.Vector3(), _axL = new THREE.Vector3(), _pq = new THREE.Quaternion();
/** v's part square to axis ax (in place). */
const flat = (v, ax) => v.addScaledVector(ax, -v.dot(ax));
/** The angle about ax from a to b (both square to it). */
const angleAbout = (a, b, ax) => Math.atan2(_d.crossVectors(a, b).dot(ax), a.dot(b));

/** The kind of an animal of parts, as the rules' parted.kinds name it. */
const partedKind = (F) => (String(F.clipKey ?? '').startsWith('dog:') ? 'dog' : F.kind ?? 'feline');

/**
 * A leg of two parts (top, low; its paw the end) bent in its own plane (about its parts' x) onto T: the low part's
 * fold from the lengths (its way the clip's, else fold's), the top turned to bring the paw onto T; both within their
 * ranges, or the clip's own (c: [top, low] as the clip has them).
 */
function solveTwo(top, low, end, T, fold, lim, c, trust = 0.2) {
  for (let pass = 0; pass < 2; pass++) {
    top.updateWorldMatrix(true, true);
    top.parent.getWorldQuaternion(_pq);
    _axT.set(1, 0, 0).applyQuaternion(_pq);
    top.getWorldQuaternion(_pq);
    _axL.set(1, 0, 0).applyQuaternion(_pq);
    top.getWorldPosition(_Jt);
    low.getWorldPosition(_Jl);
    end.getWorldPosition(_Et);
    _u.subVectors(_Jl, _Jt);
    flat(_u, _axL);
    _w.subVectors(_Et, _Jl);
    flat(_w, _axL);
    const l1 = _u.length(), l2 = _w.length();
    if (l1 < 1e-5 || l2 < 1e-5) return;
    _to.subVectors(T, _Jt);
    flat(_to, _axL);
    const dd = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, _to.length()));
    const b = angleAbout(_u, _w, _axL);
    const cb = Math.max(-1, Math.min(1, (dd * dd - l1 * l1 - l2 * l2) / (2 * l1 * l2)));
    // (its fold's way: the clip's where it bends the leg plainly, else the gait's (a standing leg is a touch bent either way))
    const sg = Math.abs(b) > trust ? Math.sign(b) : fold;
    const lo = Math.min(lim.low[0], c[1]), hi = Math.max(lim.low[1], c[1]);
    low.rotation.x = Math.max(lo, Math.min(hi, low.rotation.x + sg * Math.acos(cb) - b));
    low.updateWorldMatrix(false, true);
    end.getWorldPosition(_Et);
    _a.subVectors(_Et, _Jt);
    flat(_a, _axT);
    _to.subVectors(T, _Jt);
    flat(_to, _axT);
    if (_a.lengthSq() < 1e-10 || _to.lengthSq() < 1e-10) return;
    const g = angleAbout(_a.normalize(), _to.normalize(), _axT);
    const tlo = Math.min(lim.top[0], c[0]), thi = Math.max(lim.top[1], c[0]);
    top.rotation.x = Math.max(tlo, Math.min(thi, top.rotation.x + g));
    top.updateWorldMatrix(false, true);
  }
}

/* ---------------------------------------------------------------- an animal of parts' paws turned to the ground */
const _pq0 = new THREE.Quaternion(), _pl = new THREE.Quaternion(), _pd = new THREE.Quaternion(), _pn = new THREE.Quaternion();
const _pv = new THREE.Vector3(), _pe = new THREE.Euler();
const smooth01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6)));
  return t * t * (3 - 2 * t);
};
/** The paw of a leg of parts: the lower part's child lowest down (its meshes'), its rest turn and place kept, and its sole's middle (in the lower part's frame). */
function pawOf(h) {
  if (h.paw !== undefined) return h.paw;
  const low = h.chain[1];
  low.updateWorldMatrix(true, true);
  let best = null, bb = null, parts = 0;
  for (const c of low.children) {
    if (c === h.end || c.name === '_tip') continue;
    const b = new THREE.Box3().setFromObject(c);
    if (b.isEmpty()) continue;
    parts++;
    if (!bb || b.min.y < bb.min.y) (best = c), (bb = b);
  }
  // (a lower leg of one piece, its paw in it: not turned on its own)
  if (!best || parts < 2) return (h.paw = null);
  const sole = low.worldToLocal(new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2));
  best.userData.gikRest = { q: best.quaternion.clone(), p: best.position.clone(), sole };
  return (h.paw = best);
}
/** A paw back at its rest turn and place (under its lower leg). */
function pawRest(paw) {
  const r = paw?.userData?.gikRest;
  if (!r) return;
  paw.quaternion.copy(r.q);
  paw.position.copy(r.p);
}
/**
 * A paw turned about its sole's middle from Qclip (its world turn as the clip had it, over the level floor) towards
 * the ground's normal n by w (0 … 1), within lim { pitch: [lo, hi], roll: [lo, hi] } (rad, about its lower leg's x and
 * z). It starts from its rest under its lower leg each call. → [pitch, roll] applied (rad).
 */
export function pawTurn(paw, Qclip, n, w, lim) {
  const r = paw?.userData?.gikRest;
  if (!r || !paw.parent) return [0, 0];
  pawRest(paw);
  if (!(w > 0)) return [0, 0];
  const low = paw.parent;
  low.updateWorldMatrix(true, false);
  low.getWorldQuaternion(_pl);
  // (the turn wanted, in the world: the clip's paw turned by the level floor's up onto n, weighed in)
  _pn.setFromUnitVectors(_pv.set(0, 1, 0), n);
  _pn.slerp(_pd.identity(), 1 - w);
  _pq0.copy(_pn).multiply(Qclip);
  // (from where it is now (the legs bent by the IK): the difference, in the lower leg's frame)
  paw.getWorldQuaternion(_pd);
  _pq0.multiply(_pd.invert()); // (world: wanted × now⁻¹)
  _pd.copy(_pl).invert().multiply(_pq0).multiply(_pl); // (the same turn in the lower leg's frame)
  _pe.setFromQuaternion(_pd, 'XZY');
  const P = lim?.pitch ?? [-0.6, 0.6], Rr = lim?.roll ?? [-0.3, 0.3];
  const px = Math.max(P[0], Math.min(P[1], _pe.x)), rz = Math.max(Rr[0], Math.min(Rr[1], _pe.z));
  _pe.set(px, 0, rz, 'XZY');
  _pd.setFromEuler(_pe);
  // (about the sole's middle: its place turned round it too)
  paw.quaternion.premultiply(_pd);
  paw.position.sub(r.sole).applyQuaternion(_pd).add(r.sole);
  paw.updateMatrixWorld(true);
  return [px, rz];
}

function partedLegs(F) {
  if (F._gikLegs !== undefined) return F._gikLegs;
  const H = ikHandles(F).filter((h) => F.legs?.[h.id] && h.chain?.length === 2);
  return (F._gikLegs = H.length === 4 ? H.map((h) => ({ ...h, front: !!F.legs[h.id].front || h.id[1] === 'F' })) : null);
}

/**
 * An animal of parts' paws on uneven ground (a cat, a big cat, a rabbit, a squirrel, a dog: the rules' parted.kinds),
 * after its pose (and its foot locking). near: its owner's (render/animals.js its nearest level; render/dogs.js within
 * parted.near m of the eye). → whether it changed the pose. Its state F._gik (as groundBeast's).
 */
export function groundParted(F, a, probe, dt, near = F?.footLock !== false, rules = GROUND_IK_RULES) {
  const R = rules.parted;
  if (!R?.enabled || !F || F.beast || F.world || !F.legs || !F.body) return false;
  const S = (F._gik ??= { w: 0, fresh: true, pitch: 0, dy: 0, o: {}, n: {}, E: {}, clip: {}, stats: { probes: 0, frames: 0 } });
  const on = !!probe && near && groundIKNow(rules) && R.kinds.includes(partedKind(F)) && !a?.dead && !a?.air && !a?.swim && !R.skipAnims?.includes(a?.anim) && Math.abs(a?.pitch ?? 0) < 0.02;
  const legs = on ? partedLegs(F) : F._gikLegs;
  if ((!on || !legs) && S.w <= 0) {
    if (!S.fresh && legs) for (const h of legs) pawRest(h.paw); // (its paws back as the clip has them)
    S.fresh = true;
    return false;
  }
  if (!legs) return false;
  S.w = on ? Math.min(1, S.w + dt / Math.max(1e-3, R.blend)) : Math.max(0, S.w - dt / Math.max(1e-3, R.blend));
  const W = S.w * S.w * (3 - 2 * S.w);
  const kf = S.fresh ? 1 : 1 - Math.exp(-dt / Math.max(1e-3, R.follow));
  S.fresh = false;
  S.stats.frames++;
  const root = F.root;
  // (its paws at their rest under their lower legs (last frame's turn undone), then the clip's turn of each read)
  const PW = R.paw?.enabled !== false ? R.paw : null;
  if (PW) for (const h of legs) pawRest(pawOf(h));
  root.updateMatrixWorld(true);
  const k = root.scale.x || 1;
  root.getWorldPosition(_R);
  const rootY = _R.y;
  const QC = (S.qClip ??= {});
  if (PW) for (const h of legs) if (h.paw) h.paw.getWorldQuaternion((QC[h.id] ??= new THREE.Quaternion()));
  // (its legs' length: the lengths are in it)
  let len = 0;
  for (const h of legs) {
    h.chain[0].getWorldPosition(_Jt);
    h.chain[1].getWorldPosition(_Jl);
    len += _Jt.distanceTo(_Jl) + _Jl.distanceTo(h.end.getWorldPosition(_Et));
    S.clip[h.id] = [h.chain[0].rotation.x, h.chain[1].rotation.x];
  }
  len /= legs.length;
  for (const h of legs) {
    const E = (S.E[h.id] ??= new THREE.Vector3());
    h.end.getWorldPosition(E);
    let o = 0;
    _n.set(0, 1, 0);
    if (on) {
      const hit = probe(E.x, E.z, Math.max(rootY, E.y) + R.probeUp * len, (R.probeUp + R.maxStep) * len + 0.1);
      S.stats.probes++;
      if (hit && Math.abs(hit.y - rootY) <= R.maxStep * len) {
        o = hit.y - rootY;
        _n.fromArray(hit.n);
      }
    }
    S.o[h.id] = S.o[h.id] == null ? o : S.o[h.id] + (o - S.o[h.id]) * kf;
    (S.n[h.id] ??= new THREE.Vector3(0, 1, 0)).lerp(_n, kf).normalize();
  }
  const E = S.E, O = S.o;
  const fr = legs.filter((h) => h.front), hi = legs.filter((h) => !h.front);
  const mean = (L, f) => L.reduce((t, h) => t + f(h), 0) / Math.max(1, L.length);
  const oF = mean(fr, (h) => O[h.id]), oH = mean(hi, (h) => O[h.id]);
  _fwd.set(0, 0, 1).transformDirection(root.matrixWorld);
  _fwd.y = 0;
  _fwd.normalize();
  const span = Math.max(0.3 * len, mean(fr, (h) => E[h.id].dot(_fwd)) - mean(hi, (h) => E[h.id].dot(_fwd)));
  S.pitch = Math.max(-R.maxPitch, Math.min(R.maxPitch, Math.atan2(oF - oH, span))) * W;
  // the body pitched (its rotation set afresh by its pose each frame), the head kept up by part of it
  if (Math.abs(S.pitch) > 1e-5) {
    F.body.rotation.x -= S.pitch;
    if (F.neck && R.headKeep) F.neck.rotation.x += S.pitch * R.headKeep;
    root.updateMatrixWorld(true);
  }
  // lowered by as much as the paw furthest below its place still needs (the others' legs fold to theirs)
  let off = Infinity;
  for (const h of legs) off = Math.min(off, E[h.id].y + O[h.id] * W - h.end.getWorldPosition(_E).y);
  S.dy = Math.max(-R.maxDrop * len, Math.min(R.maxRise * len, off));
  if (Math.abs(S.dy) > 1e-6) {
    F.body.position.y += S.dy / k;
    root.updateMatrixWorld(true);
  }
  // each leg onto its paw's place, in its own plane, within its joints' ranges
  for (const h of legs) {
    _E.copy(E[h.id]);
    _E.y += O[h.id] * W;
    const J = h.front ? R.joints.front : R.joints.hind;
    solveTwo(h.chain[0], h.chain[1], h.end, _E, h.front ? R.fold.front : R.fold.hind, J, S.clip[h.id], R.bendTrust);
  }
  // each paw turned to the ground under it where it is down (a swinging paw keeps the clip's turn)
  if (PW) {
    const T = (S.pawTurn ??= {});
    for (const h of legs) {
      if (!h.paw || !QC[h.id]) continue;
      // (how high the clip has the paw over its level floor, in its legs' length)
      const lift = (E[h.id].y - rootY) / Math.max(1e-4, len);
      const down = 1 - smooth01(PW.downFull, PW.downNone, lift);
      T[h.id] = pawTurn(h.paw, QC[h.id], S.n[h.id], W * down, PW);
    }
  }
  return true;
}
