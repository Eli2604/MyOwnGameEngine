/**
 * A four-legged animal whose body is an object of the library, rigged (objects/rigFit.js: a camel
 * made from a photo): its skeleton from its rig, the bones render/beasts.js poses (poseBeast: walk,
 * trot, canter, gallop, graze, lie down, as its species does), its own mesh skinned to them. The
 * figure is there at once; its mesh comes in when its files are read (render/importedModels.js).
 * buildAnimal (render/animals.js) builds one for an animal with a body (a.meshId).
 */
import * as THREE from 'three';
import { getEntry } from '../models/modelLibrary.js';
import { loadImportedModel } from './importedModels.js';
import { RIG_BONES, RIG_PARENT, normalizeRig, rigWeights, turnY, hasTrunk } from '../objects/rigFit.js';

const IDENTITY = new THREE.Matrix4();

/** Has this animal a rigged body of the library? → its entry, or null. */
/**
 * Its belly over the ground (lying down, its body drops by it: render/beasts.js poseBeast 'lie'): the fit's,
 * else (a rig fitted before it was kept) from its fore legs' tops, which the fit puts 0.3 of the way from the
 * belly to the back (objects/rigFit.js); never none (a NaN there: the body gone).
 */
export function bellyOf(rig) {
  if (Number.isFinite(rig?.belly) && rig.belly > 0) return rig.belly;
  const sh = rig?.shoulder ?? 1;
  const top = Math.min(rig?.bones?.LF0?.[1] ?? NaN, rig?.bones?.RF0?.[1] ?? NaN);
  const b = Number.isFinite(top) ? (top - 0.3 * sh) / 0.7 : NaN;
  return Number.isFinite(b) && b > 0.15 * sh && b < 0.85 * sh ? b : 0.55 * sh;
}
export function fittedEntry(a) {
  const E = a?.meshId ? getEntry(a.meshId) : null;
  // (a four-legged one only: an octopus or a rig of pivots is render/riggedObject.js's)
  return E && normalizeRig(E.rig)?.kind === 'quadruped' ? E : null;
}

/**
 * The figure (as render/beasts.js buildBeast makes: root, b (its bones by name), s, T, phase, …) for
 * entry E's rigged mesh. size: × its own size. o.skin false: its bones only (no mesh read: objects/riggedGlb.js bakes
 * its moves on them).
 */
export function buildFittedBeast(E, species, size = 1, a = {}, o = {}) {
  const rig = normalizeRig(E.rig);
  const root = new THREE.Group();
  root.scale.setScalar(size);
  const bones = RIG_BONES.map((name) => {
    const o = new THREE.Bone();
    o.name = name;
    return o;
  });
  const by = Object.fromEntries(bones.map((o) => [o.name, o]));
  for (const o of bones) {
    const p = rig.bones[o.name];
    const parent = RIG_PARENT[o.name];
    const pp = parent ? rig.bones[parent] : [0, 0, 0];
    o.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    o.userData.rest = o.position.clone();
    (parent ? by[parent] : root).add(o);
  }
  const skeleton = new THREE.Skeleton(
    bones,
    bones.map((o) => new THREE.Matrix4().makeTranslation(-rig.bones[o.name][0], -rig.bones[o.name][1], -rig.bones[o.name][2])),
  );
  const F = {
    kind: 'beast',
    beast: true,
    fitted: E.id,
    species,
    root,
    b: by,
    s: rig.shoulder,
    // (what poseBeast reads of a species' template: its legs' fold, its hide's uniforms, its width lying down, its bones;
    // trunkChain: an elephant's trunk bones its fit found, swung and curled, render/beasts.js swingTrunk, FEAT-215)
    T: { B: { fold: 1 }, hideMat: { userData: {} }, belly: bellyOf(rig), width: rig.width, radius: rig.length / 2, trunkChain: hasTrunk(rig), bones: RIG_BONES.map((name) => ({ name, parent: RIG_PARENT[name], pos: rig.bones[name] })) },
    phase: (a.seed ?? Math.random()) % 1,
    merged: [],
    shells: [],
    casters: [],
    details: [],
    cullR: (Math.max(rig.length, rig.height) / 2) * size,
    skeleton,
  };
  F.setLod = (lod) => {
    for (const m of F.casters) m.castShadow = lod < 2;
  };
  F.ready = o.skin === false ? Promise.resolve(F) : skinMesh(F, E, rig, skeleton).catch((e) => console.warn('fitted body', E.id, e));
  return F;
}

/** Its mesh read, turned to its bones' frame, skinned (its weights: objects/rigFit.js rigWeights). */
async function skinMesh(F, E, rig, skeleton) {
  const placed = await loadImportedModel(E.id);
  placed.updateMatrixWorld(true);
  const turn = new THREE.Matrix4().makeRotationY(rig.yaw).premultiply(new THREE.Matrix4().makeScale(rig.scale, rig.scale, rig.scale));
  placed.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(turn, m.matrixWorld));
    const pos = geo.getAttribute('position');
    const w = rigWeights(pos.array instanceof Float32Array ? pos.array : Float32Array.from(pos.array), rig);
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
    const sm = new THREE.SkinnedMesh(geo, m.material);
    sm.bind(skeleton, IDENTITY);
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false; // (its bones move it: culled as a figure, render/animals.js)
    sm.userData.fittedMaterial = true; // (its material the library's, shared: not disposed with it)
    F.root.add(sm);
    F.casters.push(sm);
    F.merged.push(sm);
  });
  return F;
}

// (the bones as turned for a check: where a vertex of its entry's frame is in its bones' frame)
export const toBoneFrame = (pos, rig) => turnY(pos, rig.yaw).map((v) => v * rig.scale);
