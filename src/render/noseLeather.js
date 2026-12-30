/**
 * A creature's nose leather (WP-FURCLOSE3 the dog's; WP-ANIMALTOOLS, FEAT-466, the triage's 832: the cats', the big cats'
 * and the small animals' by the same code): the library's leather (render/materials.js 'leather': its pebbled cells and
 * creases, the oil glossier in patches) in the nose's own colour, at the species' scale × the layer's tile and its
 * roughness (rules fur.json nose: its scale and rough the dog's; nose.species, each species' own over them; a species
 * not named there and not a dog keeps its plain nose).
 *
 *   NOSE_LEATHER                 the rules (fur.json nose)
 *   noseRules(species)           → { scale, rough }: the species' over the dog's
 *   noseLeatherOn(species)       whether a species' nose is leather (null or 'dog': yes; else named in nose.species)
 *   findNose(F)                  the nose's mesh: the mesh that shares the eyes' material and is not an eye (a dog's), else
 *                                the front-most plain part of its head (+z its rest frame) that is not an eye, a pupil, its
 *                                tongue or teeth, nor glowing (a cat's, a squirrel's eyes) → mesh or null
 *   noseLeather(F, species?)     its nose's material the leather (F.nose set) → the mesh, or null where it has none such
 *   noseLeatherAt(rung)          whether the leather is drawn at that rung (the rules' nose.lodMax: close and near)
 *   noseLeatherLod(F, rung)      the leather or the plain nose by the rung (see below)
 *
 * WP-ANIMALFIX (FEAT-466, the user's rule "detail by distance"): its pebbled maps were drawn at every rung, one draw of its
 * own a merged creature (crowds of small animals included). Now only at the rules' close rungs (fur.json nose.lodMax: the
 * creatures' rungs, render/animals.js animalLod, 0 close, 1 near): its plain nose (F.noseFar: a twin of the nose in its
 * old material, a child of it, invisible but while it is merged) is merged with the plain parts (no draw of its own) and
 * shown past them. Merged (render/animals.js mergeCreature: F.noseMesh the leather's own draw): the leather's draw hidden
 * and the twin's bone at its scale far off; up close the leather drawn and the twin's bone at nothing (its vertices one
 * point, nothing drawn). Not merged: the nose's material swapped. Set by the animals' and the dogs' renderers each rung
 * change; a stand-in in the Rig (rung 0) keeps the leather.
 */
import * as THREE from 'three';
import { mat } from './materials.js';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };

export const NOSE_LEATHER = FUR_RULES.nose;
/** WP-ANIMALFIX: whether the leather is drawn at a rung (0 close, 1 near, 2 far: render/animals.js animalLod). */
export const noseLeatherAt = (rung = 0) => (rung ?? 0) <= (NOSE_LEATHER.lodMax ?? 1);

/** A species' nose leather numbers: its own (nose.species) over the dog's (nose.scale, nose.rough). */
export const noseRules = (species = null) => ({ scale: NOSE_LEATHER.scale, rough: NOSE_LEATHER.rough, ...(NOSE_LEATHER.species?.[species] ?? {}) });
/** Whether a species' nose is drawn as leather (no species, or a dog: yes; another: named in nose.species). */
export const noseLeatherOn = (species = null) => species == null || species === 'dog' || !!NOSE_LEATHER.species?.[species];

const glows = (m) => (m.emissiveIntensity ?? 0) > 0 && !!m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0;
const _p = new THREE.Vector3(), _inv = new THREE.Matrix4();

/** The nose's mesh of a creature (see the head of this file), or null. */
export function findNose(F) {
  if (!F?.root) return null;
  const eyes = (F.eyes ?? []).filter((e) => e?.isMesh);
  // (a dog's: the eyes' dark material it shares)
  const own = eyes[0]?.material;
  let nose = null;
  if (own?.color)
    F.root.traverse((o) => {
      if (!nose && o.isMesh && !o.isInstancedMesh && o.material === own && !eyes.includes(o)) nose = o;
    });
  if (nose) return nose;
  // (a cat's, a big cat's, a small one's: the front-most plain part of its head)
  const skip = new Set();
  for (const o of [...(F.eyes ?? []), ...(F.pupils ?? []), F.tongue, ...(Array.isArray(F.teeth) ? F.teeth : [F.teeth])]) o?.traverse?.((m) => skip.add(m));
  F.root.updateMatrixWorld(true);
  _inv.copy(F.root.matrixWorld).invert();
  let bz = -Infinity;
  (F.head?.isObject3D ? F.head : F.root).traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || skip.has(o) || Array.isArray(o.material)) return;
    const m = o.material;
    if (!m?.isMeshStandardMaterial || m.userData?.fur || m.userData?.feather || glows(m)) return;
    const z = o.getWorldPosition(_p).applyMatrix4(_inv).z;
    if (z > bz) (bz = z), (nose = o);
  });
  return nose;
}

/** The nose's material the library's leather, in its own colour at the species' numbers. → its mesh (F.nose), or null. */
export function noseLeather(F, species = null) {
  if (!noseLeatherOn(species)) return null;
  const nose = findNose(F);
  if (!nose?.material?.color) return null;
  const R = noseRules(species);
  const plain = nose.material;
  const leather = mat('leather', { color: plain.color, rough: R.rough, scale: R.scale, rain: 0 });
  nose.material = leather;
  // (WP-ANIMALFIX: its plain twin, drawn past the close rungs: merged with the plain parts; invisible unless merged)
  const far = new THREE.Mesh(nose.geometry, plain);
  far.name = 'noseFar';
  far.castShadow = nose.castShadow;
  far.receiveShadow = nose.receiveShadow;
  far.visible = false;
  nose.add(far);
  F.nose = nose;
  F.noseFar = far;
  F.noseMats = { leather, plain };
  F.noseOn = null;
  return nose;
}

/**
 * WP-ANIMALFIX: the leather or the plain nose by the rung (noseLeatherAt). Merged: F.noseMesh (the leather's own draw)
 * shown or hidden, the twin's bone (F.noseFar) at nothing or its scale; not merged: the nose's material. → whether the
 * leather is drawn now.
 */
export function noseLeatherLod(F, rung = 0) {
  if (!F?.nose || !F.noseMats) return false;
  const on = noseLeatherAt(rung);
  if (F.noseOn === on) return on;
  F.noseOn = on;
  if (F.noseMesh) {
    F.noseMesh.visible = on;
    F.noseFar?.scale.setScalar(on ? 0 : 1);
  } else if (!F.merged?.length) F.nose.material = on ? F.noseMats.leather : F.noseMats.plain;
  return on;
}
