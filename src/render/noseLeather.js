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
 *
 * Its pebbled maps are the quality tier's (the PBR maps on the leather, as every library material's): far off they are
 * mip-mapped away, so it costs one material of its own (one draw for a merged creature) at every rung.
 */
import * as THREE from 'three';
import { mat } from './materials.js';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };

export const NOSE_LEATHER = FUR_RULES.nose;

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
  nose.material = mat('leather', { color: nose.material.color, rough: R.rough, scale: R.scale, rain: 0 });
  F.nose = nose;
  return nose;
}
