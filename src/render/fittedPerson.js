/**
 * A person whose body is an object of the library, rigged as one (objects/humanFit.js: the shell TRELLIS made of a
 * picture, FEAT-166): its skeleton the operator's bones at its own joints, its own mesh skinned to them, and the Rig's
 * clips (the operator's, unarmed: operator/rig.js operatorClips) played on it. As render/riggedObject.js builds an
 * octopus's figure (it hands a person's rig here: buildRiggedFigure, poseRigged).
 *
 * The clips are retargeted, not copied: each bone's world turn is the operator's at that moment times the turn from
 * its own rest to the operator's (objects/humanFit.js restTurns: its arm hanging, his bent on the rifle), so a limb
 * points where the operator's points whatever its rest; its bones keep their own lengths; the hips move as his,
 * scaled by its hips' height to his.
 *
 *   buildFittedPerson(E, { size (× its own), placed (an Object3D: its mesh as placed, instead of its files read) })
 *     → F { kind: 'rigged', rigKind: 'human', root, b (its bones by name), chains, rig, skeleton, tall, ready }
 *   posePerson(F, anim, t)   its clip anim (HUMAN_CLIPS' ids) at t s, looped
 *   personPose(rig, op, clip, t) → { q: { name: THREE.Quaternion (local) }, hips: THREE.Vector3 }   (the math; node tests it)
 *   retargetPose(rig, op, localOf(name), hipsAt) → the same, from any of the operator's local turns and hips' place (a
 *                            live operator figure's bones: render/shellFigure.js, a shell agent in the world, WP-SHELLWORLD)
 *   skinPlaced(F, placed, { far })   a mesh as placed skinned to F's bones (far: F.far, its far rung's; else F.merged)
 */
import * as THREE from 'three';
import { HUMAN_BONES, HUMAN_PARENT, HUMAN_CLIPS, normalizeHuman, humanWeights, restTurns } from '../objects/humanFit.js';

const IDENTITY = new THREE.Matrix4();

/** Its mesh's vertices (as placed) in its bones' frame: turned by its yaw, scaled, set down on y = 0. */
export function boneFrameMatrix(rig) {
  const s = rig.scale ?? 1;
  return new THREE.Matrix4().makeTranslation(0, -(rig.floor ?? 0) * s, 0).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeRotationY(rig.yaw ?? 0));
}

export function buildFittedPerson(E, o = {}) {
  const rig = normalizeHuman(E?.rig);
  if (!rig) throw new Error(`${E?.name ?? 'It'} is not rigged as a person`);
  const k = o.size ?? 1;
  const root = new THREE.Group();
  root.name = 'person:' + E.id;
  root.scale.setScalar(k);
  const by = {};
  const bones = HUMAN_BONES.map((name) => {
    const ob = new THREE.Bone();
    ob.name = name;
    const p = rig.bones[name], par = HUMAN_PARENT[name], pp = par ? rig.bones[par] : [0, 0, 0];
    ob.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    ob.userData.rest = ob.position.clone();
    (par ? by[par] : root).add(ob);
    return (by[name] = ob);
  });
  const skeleton = new THREE.Skeleton(bones, HUMAN_BONES.map((n) => new THREE.Matrix4().makeTranslation(-rig.bones[n][0], -rig.bones[n][1], -rig.bones[n][2])));
  const F = {
    kind: 'rigged',
    rigKind: 'human',
    rig,
    entry: E.id,
    name: E.name,
    clipKey: 'entry:' + E.id,
    root,
    b: by,
    chains: [],
    arms: [],
    skeleton,
    scale: k,
    tall: rig.height * k,
    phase: 0,
    merged: [],
    casters: [],
    /** The operator's skeleton and clips (operator/rig.js), when read: its clips play from then on. */
    op: null,
  };
  const opP = import('../operator/rig.js').then((R) => (F.op = opOf(R, rig)));
  const meshP = (o.placed ? Promise.resolve(o.placed) : import('./importedModels.js').then((m) => m.loadImportedModel(E.id))).then((placed) => skinMeshes(F, placed));
  F.ready = Promise.all([opP, meshP])
    .then(() => F)
    .catch((e) => console.warn('fitted person', E.id, e));
  posePerson(F, 'stand', 0);
  return F;
}

/** What it needs of the operator's rig: his bones (parents), rest, clips; its turns from its rest to his. */
export function opOf(R, rig) {
  const rest = Object.fromEntries(R.BONES.map(([n]) => [n, R.REST[n].toArray()]));
  const parent = Object.fromEntries(R.BONES.map(([n, p]) => [n, p]));
  const turns = Object.fromEntries(Object.entries(restTurns(rig, rest)).map(([n, q]) => [n, new THREE.Quaternion(...q)]));
  return { rest, parent, turns, clips: () => R.operatorClips(), samplers: new Map() };
}

/** A clip's tracks as samplers, once: { name: interpolant } for its bones' turns, and its hips' place. */
function samplersOf(op, clip) {
  let S = op.samplers.get(clip);
  if (S) return S;
  S = { q: {}, hips: null };
  for (const tr of clip.tracks) {
    const [name, prop] = tr.name.split('.');
    if (prop === 'quaternion') S.q[name] = tr.createInterpolant();
    else if (name === 'hips' && prop === 'position') S.hips = tr.createInterpolant();
  }
  op.samplers.set(clip, S);
  return S;
}

const _qa = new THREE.Quaternion();
/**
 * Its bones' local turns and its hips' place for the operator's clip at t (s, within it). op: opOf's.
 * → { q: { name: Quaternion }, hips: Vector3 (its hips bone's place under its root) }.
 */
export function personPose(rig, op, clip, t) {
  const S = samplersOf(op, clip);
  const hp = S.hips ? new THREE.Vector3().fromArray(S.hips.evaluate(t)) : null;
  return retargetPose(rig, op, (name) => (S.q[name] ? _qa.fromArray(S.q[name].evaluate(t)) : null), hp);
}

/**
 * Its bones' local turns and its hips' place from the operator's local turns (localOf(name) → a THREE.Quaternion, or null:
 * unturned; read at once, not kept) and his hips bone's place (hipsAt: a THREE.Vector3 under his root; null: his rest).
 * personPose's math for a clip; render/shellFigure.js's for a live operator figure (his IK and every move of the world's
 * people on it, WP-SHELLWORLD). → { q, hips } as personPose's.
 */
export function retargetPose(rig, op, localOf, hipsAt = null) {
  // the operator's world turns (his root unturned), parents first
  const W = {};
  for (const name of Object.keys(op.parent)) {
    const l = localOf(name);
    const local = l ? _qa.copy(l) : _qa.identity();
    const par = op.parent[name];
    W[name] = par ? W[par].clone().multiply(local) : local.clone();
  }
  // its own: his times its turn from its rest to his; local under its own parent
  const Wf = {};
  const q = {};
  for (const name of HUMAN_BONES) {
    Wf[name] = (W[name] ?? new THREE.Quaternion()).clone().multiply(op.turns[name]);
    const par = HUMAN_PARENT[name];
    q[name] = par ? Wf[par].clone().invert().multiply(Wf[name]) : Wf[name].clone();
  }
  // its hips: his move from his rest, scaled by its hips' height to his
  const hp = hipsAt ? hipsAt.clone() : new THREE.Vector3(...op.rest.hips);
  const k = rig.bones.hips[1] / Math.max(1e-6, op.rest.hips[1]);
  const off = hp.sub(new THREE.Vector3(...op.rest.hips)).multiplyScalar(k);
  const hips = new THREE.Vector3(...rig.bones.hips).sub(new THREE.Vector3(...rig.bones.root)).add(off);
  return { q, hips };
}

/**
 * The operator's clip a person's clip id plays (its unarmed one when he has it), or null (stand: as fitted). An id not of
 * HUMAN_CLIPS is the operator's own clip of that id (WP-SHELLCLOTH: a person whose body is a shell plays a person's clips
 * in the Rig, rig/standIn.js).
 */
export function clipFor(op, id) {
  const name = Object.hasOwn(HUMAN_CLIPS, id) ? HUMAN_CLIPS[id].clip : id;
  if (!name || !op) return null;
  const C = op.clips();
  return C[name + '_u'] ?? C[name] ?? null;
}

/** Its clip anim at t (s), looped over the clip's own length; 'stand' (or its clips not read yet): as fitted. */
export function posePerson(F, anim, t = 0) {
  for (const ob of Object.values(F.b)) {
    ob.quaternion.identity();
    ob.position.copy(ob.userData.rest);
  }
  const clip = clipFor(F.op, anim);
  const len = clip?.duration || HUMAN_CLIPS[anim]?.len || 2;
  F.phase = (((t / len) % 1) + 1) % 1;
  F.anim = HUMAN_CLIPS[anim] || clip ? anim : 'stand';
  if (clip) {
    const P = personPose(F.rig, F.op, clip, F.phase * len);
    for (const name of HUMAN_BONES) F.b[name].quaternion.copy(P.q[name]);
    F.b.hips.position.copy(P.hips);
  }
  F.root.updateMatrixWorld(true);
}

/** Its mesh (as placed: render/importedModels.js) in its bones' frame, skinned to them (objects/humanFit.js humanWeights). */
function skinMeshes(F, placed) {
  return skinPlaced(F, placed);
}

/**
 * A mesh as placed (render/importedModels.js: its entry's frame) in F's bones' frame, skinned to them (humanWeights).
 * o.far: its far rung's (an LOD level of the entry: WP-SHELLWORLD, a shell agent past the near rung), kept in F.far
 * (hidden till drawn), not F.merged. → F.
 */
export function skinPlaced(F, placed, o = {}) {
  const into = o.far ? (F.far ??= []) : F.merged;
  placed.updateMatrixWorld(true);
  const turn = boneFrameMatrix(F.rig);
  const meshes = [];
  placed.traverse((m) => m.isMesh && meshes.push(m));
  for (const m of meshes) {
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(turn, m.matrixWorld));
    const P = geo.getAttribute('position');
    const w = humanWeights(P.array instanceof Float32Array ? P.array : Float32Array.from(P.array), F.rig);
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
    const sm = new THREE.SkinnedMesh(geo, m.material);
    sm.name = m.name || 'person';
    sm.bind(F.skeleton, IDENTITY);
    sm.castShadow = sm.receiveShadow = true;
    sm.frustumCulled = false; // (its bones move it)
    sm.userData.fittedMaterial = true; // (its material the library's, shared: not disposed with it)
    F.root.add(sm);
    F.casters.push(sm);
    into.push(sm);
    if (o.far) sm.visible = false;
  }
  return F;
}
