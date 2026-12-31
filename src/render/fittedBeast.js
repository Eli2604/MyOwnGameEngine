/**
 * A four-legged animal whose body is an object of the library, rigged (objects/rigFit.js: a camel
 * made from a photo): its skeleton from its rig, the bones render/beasts.js poses (poseBeast: walk,
 * trot, canter, gallop, graze, lie down, as its species does), its own mesh skinned to them. The
 * figure is there at once; its mesh comes in when its files are read (render/importedModels.js).
 * buildAnimal (render/animals.js) builds one for an animal with a body (a.meshId).
 */
import * as THREE from 'three';
import { getEntry } from '../objects/modelLibrary.js';
import { loadImportedModel } from './importedModels.js';
import { RIG_BONES, RIG_PARENT, normalizeRig, rigWeights, turnY, hasTrunk } from '../objects/rigFit.js';
import { beastFaceTemplate, beastCreatureFace, creatureFaceLod } from './creatureFace.js';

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
    F.lod = lod;
    for (const m of F.casters) m.castShadow = lod < 2;
    // (WP-ANIMALHEADS3: its close face at the close rungs only, as a drawn beast's: render/creatureFace.js)
    if (F.face) creatureFaceLod(F, lod);
  };
  F.ready = o.skin === false ? Promise.resolve(F) : skinMesh(F, E, rig).catch((e) => console.warn('fitted body', E.id, e));
  return F;
}

/** Its mesh read, turned to its bones' frame, skinned (its weights: objects/rigFit.js rigWeights); its face close up. */
async function skinMesh(F, E, rig) {
  const placed = await loadImportedModel(E.id);
  placed.updateMatrixWorld(true);
  const turn = new THREE.Matrix4().makeRotationY(rig.yaw).premultiply(new THREE.Matrix4().makeScale(rig.scale, rig.scale, rig.scale));
  const parts = [];
  placed.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(turn, m.matrixWorld));
    const pos = geo.getAttribute('position');
    const w = rigWeights(pos.array instanceof Float32Array ? pos.array : Float32Array.from(pos.array), rig);
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
    parts.push({ geo, material: m.material });
  });
  return skinParts(F, rig, parts);
}

/**
 * Its parts (each { geo: skinned to its rig's bones, in their frame; material }) drawn on its skeleton, its face found on
 * them first (the tests give them from its object.glb as read in node). → F
 */
export function skinParts(F, rig, parts) {
  let skeleton = F.skeleton;
  // (WP-ANIMALHEADS3: its face found on its mesh as a drawn beast's is on its plain parts (render/creatureFace.js
  // beastFaceTemplate: its eyes and nostrils pieces of their own on its head), moved onto face bones under its head that are
  // at nothing close up, and its close face drawn there by its species' data; a mesh without such pieces (one made from a
  // photo, its eyes in its texture) none)
  const FB = faceBones(F, rig, parts);
  if (FB) skeleton = F.skeleton = new THREE.Skeleton([...skeleton.bones, ...FB.bones], [...skeleton.boneInverses, ...FB.inverses]);
  for (const { geo, material } of parts) {
    const sm = new THREE.SkinnedMesh(geo, material);
    sm.bind(skeleton, IDENTITY);
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false; // (its bones move it: culled as a figure, render/animals.js)
    sm.userData.fittedMaterial = true; // (its material the library's, shared: not disposed with it)
    F.root.add(sm);
    F.casters.push(sm);
    F.merged.push(sm);
  }
  if (FB) {
    const all = { ...F.b };
    for (const o of FB.bones) all[o.name] = o;
    beastCreatureFace(F, FB.face, F.species, all);
    creatureFaceLod(F, F.lod ?? 0);
  }
  return F;
}

/** The neck's and head's bones (a fitted mesh's head is weighted to its neck too: objects/rigFit.js rigWeights by nearness). */
const HEADISH = new Set(['head', 'jaw', 'neck', 'neck2'].map((n) => RIG_BONES.indexOf(n)));
/**
 * What beastFaceTemplate is given of a fitted mesh's geometry: its points as they are, its triangles welded where points
 * share a place (an object's eyes are two half balls, split at a seam), and every point of its neck and head ahead of
 * its chest on its head bone (rigWeights weights a fitted head by nearness, an eye to the neck). → BufferGeometry
 */
function faceProbe(geo, rig) {
  const P = geo.attributes.position.array, n = P.length / 3, at = new Map(), canon = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    if (!at.has(k)) at.set(k, i);
    canon[i] = at.get(k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position);
  if (geo.attributes.color) g.setAttribute('color', geo.attributes.color);
  if (geo.attributes.normal) g.setAttribute('normal', geo.attributes.normal);
  g.setIndex(Array.from(geo.index.array, (i) => canon[i]));
  const si = new Uint16Array(geo.attributes.skinIndex.array), sw = new Float32Array(geo.attributes.skinWeight.array);
  const head = RIG_BONES.indexOf('head'), z0 = rig.bones.chest[2];
  for (let i = 0; i < n; i++) if (HEADISH.has(si[i * 4]) && P[i * 3 + 2] > z0) si.set([head, 0, 0, 0], i * 4), sw.set([1, 0, 0, 0], i * 4);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
/**
 * A fitted beast's face found on its mesh (its skinned parts' geometries): the first indexed one on which
 * beastFaceTemplate finds a pair of eyes on its head (faceProbe; its species' face data; its own points its hide's too),
 * the points it moved onto face bones moved so in the mesh too. Its face bones made under its head bone. → { face (the
 * template), bones, inverses } or null.
 */
function faceBones(F, rig, parts) {
  const list = RIG_BONES.map((name) => ({ name, parent: RIG_PARENT[name], pos: rig.bones[name] }));
  for (const { geo } of parts) {
    if (!geo.index || !geo.attributes.skinIndex) continue;
    const probe = faceProbe(geo, rig);
    const face = beastFaceTemplate(F.species, list, probe, probe);
    if (!face) continue;
    // (its eyes' and nostrils' points on the face bones in the mesh as in the probe)
    const PI = probe.attributes.skinIndex.array, PW = probe.attributes.skinWeight.array;
    const si = new Uint16Array(geo.attributes.skinIndex.array), sw = new Float32Array(geo.attributes.skinWeight.array);
    for (let i = 0; i < PI.length / 4; i++) if (PI[i * 4] >= list.length) for (let k = 0; k < 4; k++) (si[i * 4 + k] = PI[i * 4 + k]), (sw[i * 4 + k] = PW[i * 4 + k]);
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    const hp = rig.bones.head;
    const bones = face.bones.map((b) => {
      const o = new THREE.Bone();
      o.name = b.name;
      o.position.set(b.pos[0] - hp[0], b.pos[1] - hp[1], b.pos[2] - hp[2]);
      o.userData.rest = o.position.clone();
      F.b.head.add(o);
      return o;
    });
    return { face, bones, inverses: face.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2])) };
  }
  return null;
}

// (the bones as turned for a check: where a vertex of its entry's frame is in its bones' frame)
export const toBoneFrame = (pos, rig) => turnY(pos, rig.yaw).map((v) => v * rig.scale);
