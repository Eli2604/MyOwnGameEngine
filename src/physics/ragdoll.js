/**
 * Ragdolls: a creature's skeleton as rigid bodies held by joints with limits, from its rig file (FEAT-203).
 *
 * A rig's `ragdoll` section (public/examples/rigs/<name>.rig.json; rig/rigFiles.js) gives, per part on one bone:
 * its body (a capsule from a to b with a radius, or a box: half extents about a centre), the bone's rest
 * position (rest), its share of the mass, the part it hangs from and the joint to it (ball: a swing cone about
 * an axis and a twist limit, shoulders, hips, spine, neck; hinge: an axis and lower / upper angles, elbows,
 * knees, a wing's wrist), and drag (a plate's area, m²: wings, fins, sails of skin pushed by the air against
 * their normal). Lengths are at k = 1 and scale with the item (k: a 13 m dragon is k = 13/9), the mass by k³
 * and by its age (ageMass); joint friction by its mass and k. Its chains (a spine: its rest points, which part
 * carries each span), limbs (two-bone legs and arms: upper, lower, root, knee, end) and wings (inner and
 * outer plate: root, wrist, tip) say how a pose drawn without a skeleton (the dragon's) goes in and is read
 * back. One loader for every kind: ragdollSpec(section, { k, age, lod }); rigRagdoll('dragon', { k, age }).
 *
 * The ragdoll is built in the rest pose (so every joint's limits are measured from the rest pose, whatever
 * pose the creature is in when it goes limp), then each body is moved to its bone's pose at that moment
 * (pose(bone) → { position, quaternion } of the bone frame in the world) with its velocity (velocity(bone) →
 * [vx, vy, vz]). A creature drawn from a skeleton (the human figure) gives pose from its bones; one drawn
 * from its own points (the dragon: its spine, its legs' joints, its wings' fold) gives ragdollPose(spec, state).
 *
 *   const spec = rigRagdoll('human')                      (cached; lod 'far': a limb one capsule)
 *   const rd = createRagdoll(world, spec, { pose, velocity, mass: 80 })
 *   rd.bones(alpha) → Map(bone → { position, quaternion })   where each bone frame is now (drawing)
 *   rd.read(alpha) → { bones, chains: { spine: { points, rolls } }, limbs: { key: { root, knee, end } }, wings }
 *   rd.applyImpulse(bone, J, point)      a shot, a blast
 *   rd.atRest()                          every part asleep
 *   rd.remove()
 *
 * Its bodies are in collision group RAGDOLL and do not collide with each other (nor with another
 * ragdoll); joint friction makes it limp rather than floppy.
 */
import { Capsule, Box, Sphere } from './shapes.js';
import { BallJoint, HingeJoint } from './joints.js';
import { vsub, vlen, vadd, quatFromMat3, qrot, qmul, qaxis, qfromTo } from './math.js';
import { rigFile, RIG_FILE_NAMES } from '../rig/rigFiles.js';

export const RAGDOLL_GROUP = 1 << 4;
/** Off: nothing goes limp from its file (the old falls). The LOD's far distance (m): beyond, a limb is one capsule. */
export const RAGDOLLS_FROM_FILES = { on: true, farLod: 45 };

const sub = (a, b) => vsub([0, 0, 0], a, b);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* ---------------------------------------------------------------- from the rig file */
const scaleV = (v, k) => (k === 1 || !v ? v : [v[0] * k, v[1] * k, v[2] * k]);
const copyV = (v) => (v ? v.slice() : v);

/**
 * A ragdoll spec from a rig file's `ragdoll` section, for an item of size k and age (its ageMass), at a level of
 * detail (lod 'near': every part; 'far': each limb one capsule from its root to its end, its two parts' mass).
 */
export function ragdollSpec(section, { k = 1, age = null, lod = 'near' } = {}) {
  if (!section?.parts) return null;
  const rest = {};
  let parts = [];
  for (const [name, P] of Object.entries(section.parts)) {
    const bone = P.bone ?? name;
    const p = { name, bone, mass: P.mass ?? 0.05 };
    if (P.shape === 'box') {
      p.box = scaleV(P.half, k).slice();
      p.center = scaleV(P.center, k).slice();
    } else if (P.shape === 'sphere') {
      p.sphere = P.radius * k;
      p.center = scaleV(P.center ?? P.rest, k).slice();
    } else {
      p.a = scaleV(P.a, k).slice();
      p.b = scaleV(P.b, k).slice();
      p.radius = P.radius * k;
    }
    if (P.rest) rest[bone] = scaleV(P.rest, k).slice();
    if (P.drag) p.drag = k === 1 ? P.drag : P.drag * k * k;
    if (P.parent) {
      const J = P.joint ?? { type: 'ball' };
      p.parent = P.parent;
      p.joint = { ...J, at: scaleV(J.at ?? P.rest ?? [0, 0, 0], k).slice(), axis: copyV(J.axis) };
    }
    parts.push(p);
  }
  const limbs = {};
  for (const [key, L] of Object.entries(section.limbs ?? {})) limbs[key] = { up: L.upper, lo: L.lower, root: scaleV(L.root, k), knee: scaleV(L.knee, k), foot: scaleV(L.end, k) };
  const wings = {};
  for (const [key, W] of Object.entries(section.wings ?? {})) wings[key] = { inn: W.inner, out: W.outer, side: W.side ?? 1, W0: scaleV(W.root, k), wrist: scaleV(W.wrist, k), tip: scaleV(W.tip, k), fold: W.fold ?? [1.25, 1.4] };
  const chains = {};
  for (const [key, C] of Object.entries(section.chains ?? {})) chains[key] = { points: C.points.map((v) => scaleV(v, k)), segs: C.parts.map((s) => s.slice()) };
  // far off: a limb one capsule (its lower part's bone follows the upper's body)
  const follow = {};
  if (lod === 'far') {
    const byName = Object.fromEntries(parts.map((p) => [p.name, p]));
    for (const L of Object.values(limbs)) {
      const up = byName[L.up], lo = byName[L.lo];
      if (!up || !lo || up.box || lo.box || up.sphere || lo.sphere) continue;
      up.b = lo.b.slice();
      up.mass += lo.mass;
      follow[lo.bone] = up.name;
      for (const p of parts) if (p.parent === lo.name) p.parent = up.name;
      parts = parts.filter((p) => p !== lo);
    }
  }
  const mass = (section.mass ?? 80) * k ** 3 * (section.ageMass?.[age] ?? 1);
  return {
    mass, parts, rest, material: section.material ?? 'flesh', root: section.root ?? parts[0]?.name,
    frictionMass: section.frictionMass ?? 80, frictionScale: section.frictionScale !== undefined ? section.frictionScale * k : undefined,
    angularDamping: section.angularDamping, linearDamping: section.linearDamping, drag: section.drag ?? null,
    // (the solver's substeps for a world it goes limp in alone, the Rig's: its file's, else the world's own; WP-RAGDOLL5)
    substeps: section.substeps ?? null,
    chains, limbs, wings, follow, k, lod,
    // (the spine's points and spans, the legs: the dragon's names, test/physicsExtras.test.js)
    spine: chains.spine?.points ?? null, segs: chains.spine?.segs ?? null, legs: limbs,
  };
}

const SPEC_CACHE = new Map();
/**
 * The ragdoll of a rig file (by name, its first rig or id), built for size k, age and lod: cached. null when
 * the rig has no `ragdoll` section (it cannot go limp).
 */
export function rigRagdoll(name, { id = null, k = 1, age = null, lod = 'near' } = {}) {
  const f = rigFile(name);
  const rig = id == null ? Object.values(f?.rigs ?? {})[0] : f?.rigs?.[id];
  const section = rig?.ragdoll;
  if (!section) return null;
  const key = `${name}|${id}|${k}|${age}|${lod}`;
  let s = SPEC_CACHE.get(key);
  if (!s || s.section !== section) {
    s = ragdollSpec(section, { k, age, lod });
    s.section = section;
    SPEC_CACHE.set(key, s);
  }
  return s;
}
/** The rig files whose rigs can go limp: [{ file, id }]. */
export function limpRigs() {
  const out = [];
  for (const name of RIG_FILE_NAMES) for (const [id, r] of Object.entries(rigFile(name)?.rigs ?? {})) if (r.ragdoll) out.push({ file: name, id });
  return out;
}

/* ---------------------------------------------------------------- building it */
/** Build a ragdoll in `world` from a spec (see the top). */
export function createRagdoll(world, spec, { pose = null, velocity = null, mass = spec.mass ?? 80, rest = spec.rest ?? null, material = spec.material ?? 'flesh', friction = 0.03 } = {}) {
  const total = spec.parts.reduce((s, p) => s + p.mass, 0);
  const massRef = spec.frictionMass ?? 80;
  const bodies = {};
  const boneOf = {};
  const restPos = (p) => rest?.[p.bone] ?? null;
  // 1. the bodies in the rest pose: each body's frame is its bone's (at the bone's rest position)
  for (const p of spec.parts) {
    // (a plate, a wing: a box about its centre; a ball; else a capsule between a and b)
    const origin = p.box || p.sphere ? p.center : restPos(p) ?? lerp(p.a, p.b, 0.5);
    const shape = p.box ? new Box(...p.box) : p.sphere ? new Sphere(p.sphere) : new Capsule(p.radius, sub(p.a, origin), sub(p.b, origin));
    const b = world.createBody({
      shape, position: origin, mass: (mass * p.mass) / total, material, group: RAGDOLL_GROUP, mask: 0xffff & ~RAGDOLL_GROUP,
      linearDamping: spec.linearDamping ?? 0.05, angularDamping: spec.angularDamping ?? 0.6, userData: { ragdoll: true, part: p.name, bone: p.bone },
    });
    b.restOrigin = origin;
    bodies[p.name] = b;
    boneOf[p.name] = p.bone;
  }
  // 2. the joints, measured from the rest pose
  const joints = [];
  for (const p of spec.parts) {
    if (!p.parent) continue;
    const a = bodies[p.parent], b = bodies[p.name], J = p.joint;
    const fr = friction * (mass / massRef) * 40 * (spec.frictionScale ?? 1);
    let j;
    if (J.type === 'hinge') j = new HingeJoint(a, b, J.at, J.axis ?? [1, 0, 0], { lower: J.lower ?? null, upper: J.upper ?? null, friction: fr * 0.5 });
    else j = new BallJoint(a, b, J.at, { axis: J.axis, cone: J.cone, twist: J.twist, friction: fr });
    j.part = p.name;
    world.addJoint(j);
    joints.push(j);
  }
  // 3. into the pose they are in now, moving as they were
  for (const p of spec.parts) {
    const b = bodies[p.name];
    if (pose) {
      const P = pose(p.bone);
      // (the body's frame is the bone's frame shifted to the rest origin we built it at)
      const off = sub(b.restOrigin, rest?.[p.bone] ?? b.restOrigin);
      const q = P.quaternion;
      const o = rotate(q, off);
      b.setPose(vadd([0, 0, 0], P.position, o), q);
    }
    if (velocity) {
      const v = typeof velocity === 'function' ? velocity(p.bone) : velocity;
      if (v) b.vel = v.slice();
    }
  }
  // (posed partly in a floor or a wall, a limb caught in the voxels fights its joints for ever: a body that never
  // comes to rest, twitching and crawling, or pushed out through the floor's far side; moved the least way out first)
  if (pose) unstick(world.collider, Object.values(bodies));
  // 4. air drag on its plates (wings, fins): ½ρ·Cd·A·v_n² against their normal (the plate's thin axis)
  const D = spec.drag ?? { cd: 1.3, rho: 1.2 };
  for (const p of spec.parts) {
    if (!p.drag) continue;
    const body = bodies[p.name];
    const kA = 0.5 * (D.rho ?? 1.2) * (D.cd ?? 1.3) * p.drag;
    const nl = thinAxis(p);
    body.forceGenerators.push((bb) => {
      const n = qrot([0, 0, 0], bb.quat, nl);
      const vn = dot(bb.vel, n);
      const F = -kA * vn * Math.abs(vn);
      bb.applyForce([n[0] * F, n[1] * F, n[2] * F]);
    });
  }
  return new Ragdoll(world, spec, bodies, joints, boneOf, rest);
}
/** How far, at most, a ragdoll posed in the solid is moved out of it (m: up; and sideways). */
export const UNSTICK = { up: 0.6, side: 0.4, step: 0.05 };
/**
 * Bodies posed partly inside the collider's solid (a limb in a floor or a wall: FEAT-242 13) moved together the
 * least way that frees them all (up to UNSTICK.up up and UNSTICK.side aside); left as they are if none does.
 * Returns the move ([0, 0, 0]: none needed) or null (none found).
 */
export function unstick(C, bodies) {
  if (!C?.solidAt) return [0, 0, 0];
  const pts = [];
  for (const b of bodies) {
    const S = b.shape;
    const at = (v) => b.shapeToWorld(v);
    if (S?.type === 'capsule') {
      const A = at(S.a), B = at(S.b);
      for (const t of [0.2, 0.5, 0.8]) pts.push([...lerp(A, B, t), S.r]);
    } else pts.push([...b.pos, S?.r ?? 0.1]);
  }
  // (caught: its axis in the solid deeper than its own radius; one only touching the floor, its round side in it a
  // little, a foot standing on it, is not: the contacts push that out)
  const caught = (p, d) => C.solidAt([p[0] + d[0], p[1] + d[1], p[2] + d[2]]) && C.solidAt([p[0] + d[0], p[1] + d[1] + p[3], p[2] + d[2]]);
  const free = (d) => !pts.some((p) => caught(p, d));
  if (free([0, 0, 0])) return [0, 0, 0];
  const { up, side, step } = UNSTICK;
  const cand = [];
  for (let dy = 0; dy <= up + 1e-9; dy += step)
    for (let r = 0; r <= side + 1e-9; r += step * 2)
      for (let k = 0, n = r ? 8 : 1; k < n; k++) cand.push([r * Math.cos((k * Math.PI) / 4), dy, r * Math.sin((k * Math.PI) / 4)]);
  cand.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || a[1] - b[1]);
  const d = cand.find(free);
  if (!d) return null;
  for (const b of bodies) {
    b.pos = vadd([0, 0, 0], b.pos, d);
    b.prevPos = b.pos.slice();
    b.aabbDone = false;
  }
  return d;
}

/** A plate's normal in its frame: its thinnest axis (a capsule: none, y). */
function thinAxis(p) {
  if (!p.box) return [0, 1, 0];
  const [x, y, z] = p.box;
  return x <= y && x <= z ? [1, 0, 0] : y <= z ? [0, 1, 0] : [0, 0, 1];
}

function rotate(q, v) {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}

/* ---------------------------------------------------------------- a pose drawn from points, in and back */
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The knee between root and end (lengths a, b) bent towards pole. */
function ik(root, end, a, b, pole) {
  const d = dsub(end, root);
  const L = Math.max(Math.abs(a - b) + 1e-3, Math.min(a + b - 1e-3, len(d)));
  const dn = norm(d);
  const ca = (a * a + L * L - b * b) / (2 * a * L);
  const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  const po = norm(dsub(pole, dn.map((x) => x * dot(pole, dn))));
  return add(add(root, dn, a * ca), po, a * sa);
}
/** A frame (columns s, u, t: left, up, forward) → quaternion. */
const frameQuat = (s, u, t) => quatFromMat3([0, 0, 0, 1], [s[0], u[0], t[0], s[1], u[1], t[1], s[2], u[2], t[2]]);
/** The frame along direction t (forward) with up as near `up` as it can be. */
export function frameAlong(t, up) {
  t = norm(t);
  let u = dsub(up, t.map((x) => x * dot(up, t)));
  if (len(u) < 1e-4) u = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  u = norm(dsub(u, t.map((x) => x * dot(u, t))));
  return { s: norm(cross(u, t)), u, t };
}

/** A bone frame at position p, its forward t and its up as near up as it can be (x its left). */
export function frameAt(p, t, up) {
  const F = frameAlong(t, up);
  return { position: p, quaternion: frameQuat(F.s, F.u, F.t) };
}

/**
 * The pose of a creature drawn from its points (no skeleton), as createRagdoll takes it: pose(bone) → frame.
 * state: { chains: { spine: { points (head first), rolls } }, bones: { head: { position, quaternion } },
 * limbs: { key: [root, knee, end] where they are now }, fold (0 spread … 1 folded: the wings) }. The limbs
 * not given are carried by their parent as in the rest pose; the wings swung back as far as they are folded.
 */
export function ragdollPose(spec, { chains = {}, bones = {}, limbs = {}, fold = 0 } = {}) {
  const frames = {};
  for (const [key, C] of Object.entries(spec.chains)) {
    const S = chains[key];
    if (!S) continue;
    const P = S.points;
    const up = (i) => {
      // its up there (rolled with the bank)
      const t = norm(dsub(P[Math.max(0, i - 1)], P[Math.min(P.length - 1, i + 1)]));
      const F = frameAlong(t, [0, 1, 0]);
      const r = S.rolls?.[i] ?? 0;
      return norm(add(F.u.map((x) => x * Math.cos(r)), F.s, Math.sin(r)));
    };
    for (const [name, a, b] of C.segs) {
      const F = frameAlong(dsub(P[a], P[b]), up(a));
      frames[name] = { position: P[a], quaternion: frameQuat(F.s, F.u, F.t) };
    }
  }
  Object.assign(frames, bones);
  const parentOf = Object.fromEntries(spec.parts.map((p) => [p.name, p.parent]));
  const rel = (parent, bone, extraQ = null, pivot = null) => {
    const pf = frames[parent];
    const q = extraQ ? qmul([0, 0, 0, 1], pf.quaternion, extraQ) : pf.quaternion;
    const base = pivot ?? bone;
    const p0 = add(pf.position, qrot([0, 0, 0], pf.quaternion, dsub(spec.rest[base], spec.rest[parent])));
    const p = pivot ? add(p0, qrot([0, 0, 0], q, dsub(spec.rest[bone], spec.rest[pivot]))) : p0;
    return { position: p, quaternion: q };
  };
  for (const [key, L] of Object.entries(spec.limbs)) {
    const par = parentOf[L.up];
    if (!frames[par]) continue;
    frames[L.up] = rel(par, L.up);
    frames[L.lo] = rel(par, L.lo);
    const now = limbs?.[key];
    if (!now) continue;
    // as the leg is now: the upper along root → knee, the lower along knee → end (turned the shortest way
    // from how the body carries them in the rest pose; two-bone IK with the ragdoll's own lengths)
    const q0 = frames[L.up].quaternion;
    const turn = (from, to) => qfromTo([0, 0, 0, 1], norm(qrot([0, 0, 0], q0, from)), norm(to));
    const kneeNow = ik(now[0], now[2], len(dsub(L.knee, L.root)), len(dsub(L.foot, L.knee)), dsub(now[1], now[0]));
    const qa = qmul([0, 0, 0, 1], turn(dsub(L.knee, L.root), dsub(kneeNow, now[0])), q0);
    const knee = add(now[0], qrot([0, 0, 0], qa, dsub(L.knee, L.root)));
    const qb = qmul([0, 0, 0, 1], turn(dsub(L.foot, L.knee), dsub(now[2], knee)), q0);
    frames[L.up] = { position: now[0], quaternion: qa };
    frames[L.lo] = { position: knee, quaternion: qb };
  }
  const f = Math.max(0, Math.min(1, fold ?? 0));
  for (const W of Object.values(spec.wings)) {
    const par = parentOf[W.inn];
    if (!frames[par]) continue;
    const qa = qaxis([0, 0, 0, 1], [0, 1, 0], W.side * W.fold[0] * f);
    const qb = qaxis([0, 0, 0, 1], [0, 1, 0], W.side * (W.fold[0] * f + W.fold[1] * f));
    frames[W.inn] = rel(par, W.inn, qa);
    frames[W.out] = rel(par, W.out, qb, W.inn);
    // (the hand: at the wrist where the swung arm puts it)
    frames[W.out].position = add(frames[W.inn].position, qrot([0, 0, 0], frames[W.inn].quaternion, dsub(spec.rest[W.out], spec.rest[W.inn])));
  }
  // (a bone nothing placed: carried by its parent as in the rest pose)
  for (const p of spec.parts) if (!frames[p.bone] && p.parent && frames[p.parent]) frames[p.bone] = rel(p.parent, p.bone);
  return (bone) => frames[bone];
}

export class Ragdoll {
  constructor(world, spec, bodies, joints, boneOf, rest) {
    this.world = world;
    this.spec = spec;
    this.bodies = bodies;
    this.joints = joints;
    this.boneOf = boneOf;
    this.rest = rest;
  }
  /** Each part's bone frame in the world now (alpha: between the last two fixed steps); far off, a limb's lower bone with its upper's body. */
  bones(alpha = this.world.alpha) {
    const out = new Map();
    for (const [name, b] of Object.entries(this.bodies)) {
      const ip = b.interpolated(alpha);
      // the shape frame sits at the rest origin; the bone frame at the bone's rest position
      const bone = this.boneOf[name];
      const off = this.rest?.[bone] ? sub(this.rest[bone], b.restOrigin) : [0, 0, 0];
      out.set(bone, { position: vadd([0, 0, 0], ip.position, rotate(ip.quaternion, off)), quaternion: ip.quaternion });
    }
    for (const [bone, part] of Object.entries(this.spec.follow ?? {})) {
      const F = out.get(this.boneOf[part]);
      if (!F || !this.rest?.[bone]) continue;
      out.set(bone, { position: add(F.position, rotate(F.quaternion, dsub(this.rest[bone], this.rest[this.boneOf[part]]))), quaternion: F.quaternion });
    }
    return out;
  }
  /** A point given in the rest frame on a bone, where it is now (B: bones()). */
  pointAt(bone, restPt, B = this.bones()) {
    const F = B.get(bone);
    return add(F.position, qrot([0, 0, 0], F.quaternion, dsub(restPt, this.spec.rest[bone])));
  }
  /**
   * The pose read back (the generic read-back, a creature drawn from points: ai/dragon.js limpPose): its bones,
   * its chains' points and rolls, its limbs' root, knee and end, its wings' fold, droop, root, wrist and tip.
   */
  read(alpha = 1) {
    const spec = this.spec;
    const B = this.bones(alpha);
    const at = (bone, p) => this.pointAt(bone, p, B);
    const chains = {};
    for (const [key, C] of Object.entries(spec.chains)) {
      const n = C.points.length;
      const segOf = new Array(n);
      for (const [name, a, b] of C.segs) for (let i = a; i <= b; i++) segOf[i] ??= name;
      const points = [];
      for (let i = 0; i < n; i++) points.push(at(segOf[i], C.points[i]));
      // its roll along the body: the segment's up against the unrolled frame
      const rolls = [];
      for (let i = 0; i < n; i++) {
        const t = norm(dsub(points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]));
        const F = frameAlong(t, [0, 1, 0]);
        const ur = qrot([0, 0, 0], B.get(segOf[i]).quaternion, [0, 1, 0]);
        rolls.push(Math.atan2(dot(ur, F.s), dot(ur, F.u)));
      }
      chains[key] = { points, rolls };
    }
    const limbs = {};
    for (const [key, L] of Object.entries(spec.limbs)) if (B.has(L.up) && B.has(L.lo)) limbs[key] = { root: at(L.up, L.root), knee: at(L.lo, L.knee), foot: at(L.lo, L.foot) };
    const wings = {};
    for (const [key, W] of Object.entries(spec.wings)) {
      const par = spec.parts.find((p) => p.name === W.inn)?.parent;
      const Cq = B.get(par)?.quaternion;
      if (!Cq) continue;
      const cs = qrot([0, 0, 0], Cq, [1, 0, 0]), cu = qrot([0, 0, 0], Cq, [0, 1, 0]), ct = qrot([0, 0, 0], Cq, [0, 0, 1]);
      const dirIn = qrot([0, 0, 0], B.get(W.inn).quaternion, [W.side, 0, 0]);
      const out = dot(dirIn, cs) * W.side, back = -dot(dirIn, ct), upc = dot(dirIn, cu);
      const sweep = Math.atan2(back, out);
      const hinge = this.joints.find((j) => j.b === this.bodies[W.out]);
      const hand = hinge?.angle?.() ?? 0;
      const fold = Math.max(0, Math.min(1, 0.7 * (sweep / W.fold[0]) + 0.3 * (hand / W.fold[1])));
      const droop = Math.max(-1, Math.min(1.2, 0.12 - Math.atan2(upc, Math.hypot(out, back))));
      wings[key] = { fold, droop, root: at(W.inn, W.W0), wrist: at(W.out, W.wrist), tip: at(W.out, W.tip) };
    }
    return { bones: B, chains, limbs, wings };
  }
  partOfBone(bone) {
    for (const [name, b] of Object.entries(this.boneOf)) if (b === bone) return this.bodies[name];
    const f = this.spec.follow?.[bone];
    return f ? this.bodies[f] : null;
  }
  applyImpulse(bone, J, point = null) {
    const b = this.partOfBone(bone) ?? this.bodies[bone];
    if (b) b.applyImpulse(J, point);
  }
  atRest() {
    return Object.values(this.bodies).every((b) => b.sleeping);
  }
  /** Highest speed of any part (m/s). */
  maxSpeed() {
    let v = 0;
    for (const b of Object.values(this.bodies)) v = Math.max(v, vlen(b.vel));
    return v;
  }
  /** Its root part's velocity (m/s: the dragon's chest, the man's pelvis). */
  velocity() {
    return (this.bodies[this.spec.root] ?? Object.values(this.bodies)[0]).vel.slice();
  }
  remove() {
    for (const j of this.joints) this.world.removeJoint(j);
    for (const b of Object.values(this.bodies)) this.world.removeBody(b);
  }
}
