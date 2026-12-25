/**
 * A rigged object of the library that is not four-legged (objects/rigFit.js: an octopus, its arms in chains; or its
 * moving parts on pivots, a ship's rudder, wheel, yards and guns) as a figure: its skeleton from its rig
 * (rigBoneList), its own mesh skinned to it (rigWeights: an octopus's by the arms' segments, a pivot's part wholly to
 * its pivot), its moves by code (poseRigged: RIG_CLIPS' ids). As render/fittedBeast.js does a four-legged one's. The
 * Rig shows it on a stand-in (rig/standIn.js 'rigged'), its 🦴 Keys work on it as on any creature (rig/beastClips.js:
 * its bones F.b, its IK handles from F.chains: each arm to its tip).
 *
 *   buildRiggedFigure(E, { fit (m: its largest side shown this big), size (× its own), placed (an Object3D: its
 *     mesh as placed, instead of its files read) }) → F { root, b, chains, rig, skeleton, tall, ready (a promise) }
 *   poseRigged(F, anim, t)   its move anim at t s (looped over its len)
 *
 * A rig of its own skeleton (FEAT-175, objects/rigFit.js 'skeleton': its rig file's bones, IK chains, clips and painted
 * weights, the bat's): its bones each a joint (a hinge about its axis or a slide along it), its clips its file's keys
 * (sampleSkeletonClip), its weights the file's when they are this mesh's (rig/skinWeights.js, by the mesh's points),
 * else by the bones' nearness. F.skin (one skin over all its meshes' vertices, F.skinPos their bind places) is what
 * rig/weightPaint.js paints; applySkin(F) hands it to the meshes, setSkeleton(F, S) rebuilds its bones as edited.
 *   skeletonRigFor(E) → its rig file's skeleton rig (rig/rigFiles.js rigsOfObject), or null
 *   poseJoints(F, { bone: value })   its bones set by value (rad / m), the rest at rest
 */
import * as THREE from 'three';
import { normalizeRig, rigBoneList, rigChains, rigWeights, RIG_CLIPS, skeletonRigOf, sampleSkeletonClip } from '../objects/rigFit.js';
import { normalizeMotion } from '../objects/motionMap.js';
import { rigsOfObject } from '../rig/rigFiles.js';
import { skinOf } from '../rig/skinWeights.js';
import { bonePlaces } from '../rig/rigSkeleton.js';
import { mappedSkin } from '../objects/mappedSkin.js';
import { mappedSkeleton, boneSway, swayParams, stepSway, mappedWind, motionPartOfRigPart } from '../objects/motionMap.js';
import { buildFittedPerson, posePerson } from './fittedPerson.js';

const IDENTITY = new THREE.Matrix4();
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** An entry's skeleton rig from its rig file (FEAT-175: the first of its rig files' rigs with a skeleton), or null. */
export function skeletonRigFor(E) {
  if (!E?.id) return null;
  const R = rigsOfObject(E.id).find((x) => x.rig?.skeleton?.bones?.length);
  return R ? skeletonRigOf(R.rig, E, `${R.file}#${R.id}`) : null;
}
/** Is this entry's rig one this module builds (an octopus, pivots, its own skeleton)? */
export const riggedKind = (E) => {
  const r = normalizeRig(E?.rig) ?? normalizeMotion(E)?.rig;
  if (r && (r.kind === 'octopus' || r.kind === 'pivots' || r.kind === 'human')) return r.kind;
  return skeletonRigFor(E) ? 'skeleton' : null;
};

export function buildRiggedFigure(E, o = {}) {
  let rig = o.rig ? normalizeRig(o.rig) : normalizeRig(E?.rig) ?? normalizeMotion(E)?.rig;
  // (a person's: render/fittedPerson.js, the Rig's clips on it; its own size, not fitted to the stage)
  if (rig?.kind === 'human') return buildFittedPerson({ ...E, rig }, { size: o.size ?? 1, placed: o.placed });
  if (!rig || (rig.kind !== 'octopus' && rig.kind !== 'pivots' && rig.kind !== 'skeleton')) rig = skeletonRigFor(E) ?? rig;
  if (!rig || (rig.kind !== 'octopus' && rig.kind !== 'pivots' && rig.kind !== 'skeleton')) throw new Error(`${E?.name ?? 'It'} is not rigged as an octopus, on pivots or by a skeleton of its own`);
  const big = Math.max(rig.length, rig.height, rig.width ?? 0);
  const k = o.fit ? o.fit / big : o.size ?? 1;
  const root = new THREE.Group();
  root.name = 'rigged:' + E.id;
  root.scale.setScalar(k);
  const list = rigBoneList(rig);
  const at = Object.fromEntries(list.map((b) => [b.name, b.pos]));
  const by = {};
  const bones = list.map((b) => {
    const ob = new THREE.Bone();
    ob.name = b.name;
    const pp = b.parent ? at[b.parent] : [0, 0, 0];
    ob.position.set(b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]);
    ob.userData.rest = ob.position.clone();
    if (b.pivot) ob.userData.pivot = b.pivot;
    if (b.joint) ob.userData.joint = b.joint;
    (b.parent ? by[b.parent] : root).add(ob);
    return (by[b.name] = ob);
  });
  const skeleton = new THREE.Skeleton(bones, list.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2])));
  // (each chain's end: a point at its tip, on its last bone)
  const chains = rigChains(rig).map((c) => {
    const last = c.bones.at(-1), lp = at[last];
    const t = new THREE.Object3D();
    t.name = '_tip';
    t.position.set(c.tip[0] - lp[0], c.tip[1] - lp[1], c.tip[2] - lp[2]);
    by[last].add(t);
    return { id: c.id, label: c.label, chain: c.bones.map((n) => by[n]), end: t };
  });
  // (an octopus's arms: each one's way out from its root, seen from above, and the axis it lifts about)
  const arms = [];
  if (rig.kind === 'octopus')
    for (let i = 0; i < rig.arms; i++) {
      const a = at[`arm${i}_0`], b = rig.tips[i];
      const d = new THREE.Vector3(b[0] - a[0], 0, b[2] - a[2]).normalize();
      arms.push({ i, dir: d, lift: new THREE.Vector3().crossVectors(d, Y).normalize(), bones: Array.from({ length: rig.segs }, (_, j) => by[`arm${i}_${j}`]) });
    }
  const F = {
    kind: 'rigged',
    rigKind: rig.kind,
    rig,
    entry: E.id,
    name: E.name,
    // (its 🦴 Keys kept by its entry, as a fitted beast's: rig/beastClips.js figureKey)
    clipKey: 'entry:' + E.id,
    root,
    b: by,
    chains,
    arms,
    skeleton,
    scale: k,
    tall: rig.height * k,
    phase: 0,
    merged: [],
    casters: [],
  };
  F.ready = (o.placed ? Promise.resolve(o.placed) : import('./importedModels.js').then((m) => m.loadImportedModel(E.id)))
    .then((placed) => (rig.kind === 'skeleton' ? skinSkeleton(F, placed) : skinMeshes(F, placed)))
    .catch((e) => console.warn('rigged object', E.id, e));
  poseRigged(F, 'stand', 0);
  return F;
}

/** Its mesh (as placed: render/importedModels.js) turned to its bones' frame and skinned to them; each part (a material) its own weights. */
function skinMeshes(F, placed) {
  const rig = F.rig;
  placed.updateMatrixWorld(true);
  const turn = new THREE.Matrix4().makeRotationY(rig.yaw ?? 0).premultiply(new THREE.Matrix4().makeScale(rig.scale ?? 1, rig.scale ?? 1, rig.scale ?? 1));
  const meshes = [];
  placed.traverse((m) => m.isMesh && meshes.push(m));
  for (const m of meshes) {
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(turn, m.matrixWorld));
    const P = geo.getAttribute('position');
    const pos = P.array instanceof Float32Array ? P.array : Float32Array.from(P.array);
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    // (which part each vertex is: its material's name, a region's; a mesh of several, by its groups)
    const partOf = new Array(P.count).fill(mats[0]?.name ?? m.name);
    if (mats.length > 1 && geo.groups.length) {
      const seen = new Uint8Array(P.count);
      for (const g of geo.groups)
        for (let i = g.start; i < g.start + g.count; i++) {
          const v = geo.index ? geo.index.getX(i) : i;
          if (!seen[v]) (seen[v] = 1), (partOf[v] = mats[g.materialIndex]?.name ?? partOf[v]);
        }
    }
    const index = new Uint16Array(P.count * 4), weight = new Float32Array(P.count * 4);
    const groups = new Map();
    partOf.forEach((p, v) => (groups.has(p) ? groups.get(p).push(v) : groups.set(p, [v])));
    for (const [part, vs] of groups) {
      const sub = new Float32Array(vs.length * 3);
      vs.forEach((v, j) => sub.set(pos.subarray(v * 3, v * 3 + 3), j * 3));
      const w = rigWeights(sub, rig, { part });
      vs.forEach((v, j) => (index.set(w.index.subarray(j * 4, j * 4 + 4), v * 4), weight.set(w.weight.subarray(j * 4, j * 4 + 4), v * 4)));
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    const sm = new THREE.SkinnedMesh(geo, m.material);
    sm.name = m.name || 'rigged';
    sm.bind(F.skeleton, IDENTITY);
    sm.castShadow = sm.receiveShadow = true;
    sm.frustumCulled = false; // (its bones move it)
    sm.userData.fittedMaterial = true; // (its material the library's, shared: not disposed with it)
    F.root.add(sm);
    F.casters.push(sm);
    F.merged.push(sm);
  }
  return F;
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();
/** Bone ob turned by a about axis (in its parent's frame: its rest is unturned). */
const turn = (ob, axis, a) => ob.quaternion.premultiply(_q.setFromAxisAngle(axis, a));

/**
 * Its move anim at t (s) by code: an octopus's (stand, idle, swim, grab, strike) or a rig of pivots' (stand, steer,
 * brace, guns, capstan, hoist, all: a sliding pivot moves along its axis), looped over its len (RIG_CLIPS). F.phase: how far round one loop (a gait's stride, for
 * rig/beastClips.js bakeClip). Its root's lift (swimming) in its parent's units.
 */
export function poseRigged(F, anim, t = 0) {
  if (F.rigKind === 'human') return posePerson(F, anim, t);
  const clips = F.rigKind === 'skeleton' ? F.rig.clips : RIG_CLIPS[F.rigKind] ?? {};
  const C = clips[anim] ?? clips.stand ?? { len: 2 };
  for (const ob of Object.values(F.b)) {
    ob.quaternion.identity();
    ob.position.copy(ob.userData.rest);
  }
  F.phase = (((t / C.len) % 1) + 1) % 1;
  F.anim = clips[anim] ? anim : 'stand';
  F.root.position.y = 0;
  F.root.rotation.z = 0;
  if (F.rigKind === 'octopus') poseOctopus(F, F.anim, t, C.len);
  else if (F.rigKind === 'skeleton') poseJoints(F, sampleSkeletonClip(C, t), false);
  else posePivots(F, F.anim, t, C.len);
  F.root.updateMatrixWorld(true);
}

function poseOctopus(F, anim, t, len) {
  const { rig, arms, b } = F;
  const w = (2 * Math.PI * t) / len;
  const p = F.phase;
  const front = arms.map((a) => a.dir.z);
  const lead = front.indexOf(Math.max(...front));
  // (each arm: lift (rad, up from the ground) and curl (rad, round to its left) at each joint, root first)
  const bend = (a, lift, curl) => a.bones.forEach((ob, k) => (turn(ob, Y, curl(k)), turn(ob, a.lift, lift(k))));
  const stir = (a, amp = 1) => bend(a, (k) => amp * (0.03 + 0.05 * Math.sin(w + a.i * 0.8 - k * 0.7)), (k) => amp * 0.07 * Math.sin(w + a.i * 1.3 - k * 0.5));
  if (anim === 'stand') return;
  if (anim === 'idle') {
    for (const a of arms) stir(a);
    turn(b.mantle, X, 0.05 * Math.sin(w));
    turn(b.mantle1, X, 0.04 * Math.sin(w - 0.6));
    return;
  }
  if (anim === 'swim') {
    // up off the ground, its arms opening and closing round it (an umbrella pulsing), a wave down them
    const jet = 0.5 - 0.5 * Math.cos(w);
    F.root.position.y = rig.height * 0.3 * (1 + 0.08 * Math.sin(w)) * F.scale;
    for (const a of arms) bend(a, (k) => (k ? 0.1 * Math.sin(w - 0.9 * k) : -0.1 + 0.6 * jet), () => 0);
    turn(b.mantle, X, -0.12 * jet);
    turn(b.mantle1, X, -0.08 * Math.sin(w - 1));
    return;
  }
  if (anim === 'grab') {
    // its front arms reach out and up, then curl in; held, let go
    const reach = smooth(0, 0.4, p), hold = smooth(0.4, 0.85, p), back = 1 - smooth(0.85, 1, p);
    for (const a of arms) {
      if (a.dir.z > 0.25) bend(a, (k) => back * (k ? 0.45 * hold : 0.55 * reach), (k) => back * 0.08 * Math.sin(k) * hold);
      else stir(a, 0.6);
    }
    turn(b.mantle, X, 0.15 * reach * back);
    return;
  }
  if (anim === 'strike') {
    // its leading arm rears up, then lashes down on what is in front of it
    const rear = smooth(0, 0.55, p), lash = smooth(0.55, 0.68, p), rest = smooth(0.8, 1, p);
    for (const a of arms) {
      if (a.i !== lead) stir(a, 0.5);
      else bend(a, (k) => (1 - rest) * (k ? 0.15 * rear * (1 - lash) - 0.12 * lash : 0.95 * rear * (1 - lash) - 0.04 * lash), (k) => (1 - rest) * 0.05 * k * lash);
    }
    turn(b.mantle, X, 0.1 * rear * (1 - rest));
  }
}

function posePivots(F, anim, t, len) {
  const w = (2 * Math.PI * t) / len;
  const all = anim === 'all';
  for (const ob of Object.values(F.b)) {
    const q = ob.userData.pivot;
    if (!q) continue;
    let a = 0;
    if ((anim === 'steer' || all) && q.role === 'rudder') a = 0.5 * Math.sin(w);
    else if ((anim === 'steer' || all) && q.role === 'wheel') a = -6 * Math.sin(w);
    else if ((anim === 'brace' || all) && q.role === 'yard') a = 0.5 * Math.sin(w);
    else if ((anim === 'brace' || all) && q.role === 'gaff') a = -0.7 * Math.sin(w);
    else if ((anim === 'guns' || all) && q.role === 'gun') a = 0.22 * (0.5 - 0.5 * Math.cos(all ? 3 * w : w));
    else if ((anim === 'capstan' || all) && q.role === 'capstan') a = w;
    else if ((anim === 'hoist' || all) && (q.role === 'hoist' || q.joint === 'slide')) a = 0.5 * (q.min + q.max) + 0.5 * (q.max - q.min) * Math.sin(w);
    else if (anim !== 'stand' && (q.role === 'hinge' || q.role === 'boat' || q.role === 'other')) a = 0.5 * (q.min + q.max) + 0.5 * (q.max - q.min) * Math.sin(w);
    if (!a) continue;
    a = Math.min(q.max, Math.max(q.min, a));
    // (a slide: along its axis, a metres from its rest; else turned a rad about it)
    if (q.joint === 'slide') ob.position.copy(ob.userData.rest).addScaledVector(_v.set(...q.axis), a);
    else ob.quaternion.copy(_q2.setFromAxisAngle(_v.set(...q.axis), a));
  }
}

/* ---------------------------------------------------------------- its own skeleton (FEAT-175) */
const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
// an axis by name or as a vector ([x, y, z]: a rig file's joint may turn about -x, FEAT-268 (7))
const _axv = new THREE.Vector3();
const axisVec = (a) => (Array.isArray(a) ? _axv.fromArray(a).normalize() : AXIS[a] ?? AXIS.y);
/** Its bones set from values ({ bone: rad about its axis, or m along it; within its limits }); the others at rest unless keep. */
export function poseJoints(F, values = {}, reset = true) {
  for (const ob of Object.values(F.b)) {
    if (reset) {
      ob.quaternion.identity();
      ob.position.copy(ob.userData.rest);
    }
    const J = ob.userData.joint;
    const v0 = values[ob.name];
    if (!J || v0 === undefined) continue;
    const v = Math.min(J.max ?? Infinity, Math.max(J.min ?? -Infinity, +v0 || 0));
    if (J.type === 'slide') ob.position.copy(ob.userData.rest).addScaledVector(axisVec(J.axis), v);
    else ob.quaternion.setFromAxisAngle(axisVec(J.axis), v);
  }
  F.values = { ...values };
  F.root.updateMatrixWorld(true);
}

/** Its meshes skinned to its skeleton: one skin over all their vertices (by their points: the file's painted weights, else by nearness). */
function skinSkeleton(F, placed) {
  placed.updateMatrixWorld(true);
  const meshes = [];
  placed.traverse((m) => m.isMesh && meshes.push(m));
  const geos = meshes.map((m) => m.geometry.clone().applyMatrix4(m.matrixWorld));
  const n = geos.reduce((s, g) => s + g.getAttribute('position').count, 0);
  const pos = new Float32Array(n * 3);
  let o = 0;
  const offs = geos.map((g) => {
    const P = g.getAttribute('position');
    for (let i = 0; i < P.count; i++) pos.set([P.getX(i), P.getY(i), P.getZ(i)], (o + i) * 3);
    const at = o;
    o += P.count;
    return at;
  });
  F.skinPos = pos;
  F.boneNames = rigBoneList(F.rig).map((b) => b.name);
  const K = skinOf(pos, F.rig.skeleton, F.boneNames, F.rig.weights ?? null);
  F.skin = K.skin;
  F.skinFromFile = K.fromFile;
  F.skinMeshes = [];
  meshes.forEach((m, j) => {
    const geo = geos[j];
    const N = geo.getAttribute('position').count;
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(F.skin.index.slice(offs[j] * 4, (offs[j] + N) * 4), 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(F.skin.weight.slice(offs[j] * 4, (offs[j] + N) * 4), 4));
    const sm = new THREE.SkinnedMesh(geo, m.material);
    sm.name = m.name || 'rigged';
    sm.bind(F.skeleton, IDENTITY);
    sm.castShadow = sm.receiveShadow = true;
    sm.frustumCulled = false;
    sm.userData.fittedMaterial = true;
    sm.userData.skinAt = offs[j];
    F.root.add(sm);
    F.casters.push(sm);
    F.merged.push(sm);
    F.skinMeshes.push(sm);
  });
  return F;
}
/** Its skin (F.skin, painted) handed to its meshes. */
export function applySkin(F) {
  for (const sm of F.skinMeshes ?? []) {
    const at = sm.userData.skinAt, I = sm.geometry.getAttribute('skinIndex'), W = sm.geometry.getAttribute('skinWeight');
    I.array.set(F.skin.index.subarray(at * 4, at * 4 + I.array.length));
    W.array.set(F.skin.weight.subarray(at * 4, at * 4 + W.array.length));
    I.needsUpdate = W.needsUpdate = true;
  }
}
/**
 * Its skeleton rebuilt as edited (rig/rigSkeleton.js S, the Rig's Skeleton & IK): its bones made again at their pivots,
 * its meshes bound to them; its weights kept by bone name (a bone new or moved: its weights by nearness where it is
 * the nearest, the painted kept elsewhere: weights is the skin to keep, else made again).
 */
export function setSkeleton(F, S, { weights = null } = {}) {
  if (F.rigKind !== 'skeleton') return F;
  const rig = normalizeRig({ ...F.rig, skeleton: S, weights: weights ?? undefined });
  if (!rig) return F;
  for (const ob of Object.values(F.b)) if (ob.parent === F.root) F.root.remove(ob);
  const list = rigBoneList(rig);
  const at = Object.fromEntries(list.map((b) => [b.name, b.pos]));
  const by = {};
  const bones = list.map((b) => {
    const ob = new THREE.Bone();
    ob.name = b.name;
    const pp = b.parent ? at[b.parent] : [0, 0, 0];
    ob.position.set(b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]);
    ob.userData.rest = ob.position.clone();
    ob.userData.joint = b.joint;
    (b.parent ? by[b.parent] : F.root).add(ob);
    return (by[b.name] = ob);
  });
  F.rig = rig;
  F.b = by;
  F.skeleton = new THREE.Skeleton(bones, list.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2])));
  F.chains = rigChains(rig).map((c) => {
    const last = c.bones.at(-1), lp = at[last];
    const tip = new THREE.Object3D();
    tip.name = '_tip';
    tip.position.set(c.tip[0] - lp[0], c.tip[1] - lp[1], c.tip[2] - lp[2]);
    by[last].add(tip);
    return { id: c.id, label: c.label, chain: c.bones.map((x) => by[x]), end: tip };
  });
  if (F.skinPos) {
    F.boneNames = list.map((b) => b.name);
    F.skin = skinOf(F.skinPos, rig.skeleton, F.boneNames, weights).skin;
    F.skinFromFile = weights ? 1 : 0;
    for (const sm of F.skinMeshes ?? []) sm.bind(F.skeleton, IDENTITY);
    applySkin(F);
  }
  poseJoints(F, F.values ?? {});
  return F;
}

/* ---------------- a mapped object (FEAT-169: an object with a motion map in the Rig) ---------------- */
/**
 * A mapped object as a figure (a plant, soft, cloth, or one its rig file names: objects/motionMap.js mappedInRig): its
 * skeleton its rig file's (o.ref 'file#rig', else motion.rigFile, else the first file naming the object: rig/rigFiles.js;
 * the palm's from FEAT-181) or one made from its shape (mappedSkeleton), its own mesh skinned to it (objects/mappedSkin.js),
 * each bone swayed by its part's forces (boneSway, stepSway) in the clip's wind or the Rig's weather (F.weather()).
 *   buildMappedFigure(E, { fit, size, placed, ref, skeleton }) → F (as buildRiggedFigure's; F.sway, F.swayParts, F.motion)
 *   poseMapped(F, anim, t, dt)
 */
export function buildMappedFigure(E, o = {}) {
  const motion = normalizeMotion(E) ?? { model: 'rigid' };
  let skel = o.skeleton ?? null, from = o.skeleton ? 'given' : 'made', rigParts = [];
  const ref = o.ref ?? motion.rigFile ?? null;
  if (!skel && o.rigs) {
    const R = (ref && o.rigs.rigRef(ref)) || o.rigs.rigsOfObject(E.id).find((x) => x.rig?.skeleton?.bones?.length) || null;
    if (R?.rig?.skeleton?.bones?.length) (skel = R.rig.skeleton), (rigParts = R.rig.parts ?? []), (from = `${R.file}#${R.id}`);
  }
  if (!skel) skel = mappedSkeleton(E);
  // (the rig file's parts mapped too when the map has none of them: their forces by their use)
  const mparts = (motion.parts ?? []).slice();
  for (const rp of rigParts) if (!mparts.some((p) => p.name === String(rp.name).replace(/^object \/ /, ''))) mparts.push(motionPartOfRigPart(rp));
  const M = { ...motion, parts: mparts };
  const bones3 = skel.bones;
  // (each bone where it is in the object: its pivot is in its parent's frame, rig/rigSkeleton.js)
  const at = bonePlaces(skel);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const b of bones3) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], at[b.name][k])), (hi[k] = Math.max(hi[k], at[b.name][k]));
  const sh = E.shape?.size ?? [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const big = Math.max(1e-3, ...sh);
  const k = o.fit ? o.fit / big : o.size ?? 1;
  const root = new THREE.Group();
  root.name = 'mapped:' + E.id;
  root.scale.setScalar(k);
  const by = {};
  const bones = bones3.map((b) => {
    const ob = new THREE.Bone();
    ob.name = b.name;
    const pp = b.parent && by[b.parent] ? at[b.parent] : [0, 0, 0], h = at[b.name];
    ob.position.set(h[0] - pp[0], h[1] - pp[1], h[2] - pp[2]);
    ob.userData.rest = ob.position.clone();
    ob.userData.axis = b.axis ?? 'z';
    (b.parent && by[b.parent] ? by[b.parent] : root).add(ob);
    return (by[b.name] = ob);
  });
  const skeleton = new THREE.Skeleton(bones, bones3.map((b) => new THREE.Matrix4().makeTranslation(-at[b.name][0], -at[b.name][1], -at[b.name][2])));
  const chains = (skel.ik ?? []).filter((c) => by[c.end] && c.chain.every((n) => by[n])).map((c) => {
    const t = new THREE.Object3D();
    t.name = '_tip';
    const lp = at[c.end], tp = c.target ?? lp;
    t.position.set(tp[0] - lp[0], tp[1] - lp[1], tp[2] - lp[2]);
    by[c.end].add(t);
    return { id: c.id, label: c.label ?? c.id, chain: [...c.chain, c.end].map((n) => by[n]), end: t };
  });
  const sway = boneSway(skel, M);
  const swayParts = [...new Map(Object.values(sway).map((s) => [s.part, { name: s.part, phys: s.phys, params: swayParams(s.phys) }])).values()];
  const F = {
    kind: 'rigged',
    rigKind: 'mapped',
    model: M.model ?? 'rigid',
    motion: M,
    skeletonFrom: from,
    rigParts,
    entry: E.id,
    name: E.name,
    clipKey: 'entry:' + E.id,
    root,
    b: by,
    chains,
    arms: [],
    skeleton,
    skel,
    scale: k,
    tall: (E.shape?.size?.[1] ?? hi[1] - lo[1]) * k,
    phase: 0,
    merged: [],
    casters: [],
    sway: {},
    boneSway: sway,
    swayParts,
    weather: o.weather ?? null,
    lastT: 0,
  };
  F.ready = (o.placed ? Promise.resolve(o.placed) : import('./importedModels.js').then((m) => m.loadImportedModel(E.id)))
    .then((placed) => skinMapped(F, placed))
    .catch((e) => console.warn('mapped object', E.id, e));
  poseMapped(F, 'stand', 0, 0);
  return F;
}

/** A part's forces changed (the Rig's Its parts' forces): its sway re-read, its motion kept on F. */
export function setMappedPart(F, name, phys) {
  const p = F.swayParts.find((q) => q.name === name);
  if (p) (p.phys = phys), (p.params = swayParams(phys));
  for (const v of Object.values(F.boneSway)) if (v.part === name) v.phys = phys;
  const mp = F.motion.parts.find((q) => q.name === name);
  if (mp) mp.phys = phys;
}

function skinMapped(F, placed) {
  placed.updateMatrixWorld(true);
  const meshes = [];
  placed.traverse((m) => m.isMesh && meshes.push(m));
  const S = [];
  for (const m of meshes) {
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    const P = geo.getAttribute('position');
    const pos = P.array instanceof Float32Array ? P.array : Float32Array.from(P.array);
    const idx = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: P.count }, (_, i) => i);
    const w = mappedSkin({ pos, idx }, F.skel, { parts: F.rigParts, plant: F.model === 'plant', painted: S.length ? null : F.motion.weights });
    S.push(w.by);
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
    const sm = new THREE.SkinnedMesh(geo, m.material);
    sm.name = m.name || 'mapped';
    sm.bind(F.skeleton, IDENTITY);
    sm.castShadow = sm.receiveShadow = true;
    sm.frustumCulled = false;
    sm.userData.fittedMaterial = true;
    F.root.add(sm);
    F.casters.push(sm);
    F.merged.push(sm);
  }
  F.skinnedBy = S;
  return F;
}

const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _bend = new THREE.Vector3();
/**
 * Its clip at t (RIG_CLIPS.mapped: still, the Rig's weather, a breeze, a strong wind, a gale, a hit), dt s on: each
 * part's sway stepped (dt 0: held as it is) and each bone turned by its share of its part's bend, about the level line
 * across the wind (it bends downwind), a fluttering part's bone fluttering about its own axis on top.
 */
export function poseMapped(F, anim, t = 0, dt = 0) {
  const W = mappedWind(anim, F.weather?.() ?? null);
  if (anim === 'hit' && (F.lastAnim !== 'hit' || t < F.lastT)) W.push = { '*': 1.6 };
  F.lastAnim = anim;
  F.lastT = t;
  if (dt > 0 || W.push) stepSway(F.sway, F.swayParts, W, Math.min(0.1, dt), t);
  for (const ob of Object.values(F.b)) {
    ob.quaternion.identity();
    ob.position.copy(ob.userData.rest);
  }
  F.anim = anim;
  const len = RIG_CLIPS.mapped[anim]?.len ?? 4;
  F.phase = (((t / len) % 1) + 1) % 1;
  // (the axis it bends about: level, across the wind; a hit pushes it towards +x)
  _bend.set(Math.cos(W.dir), 0, Math.sin(W.dir)).cross(Y).negate().normalize();
  for (const [name, v] of Object.entries(F.boneSway)) {
    const ob = F.b[name], s = F.sway[v.part];
    if (!ob || !s) continue;
    if (s.x) turn(ob, _bend, s.x * v.share);
    if (s.flutter) turn(ob, AXES[ob.userData.axis] ?? AXES.z, s.flutter);
  }
  F.root.updateMatrixWorld(true);
}
