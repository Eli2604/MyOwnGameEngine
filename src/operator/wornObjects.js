import * as THREE from 'three';
import { mat } from '../render/materials.js';
import { getEntry, onRegistered, solidMass } from '../models/modelLibrary.js';
import { toGeometry } from '../objects/design.js';
import { regionLook } from '../objects/looks.js';
import { KIT_EXAMPLES } from '../objects/kit/index.js';
import { OBJECT_INFO, objectStats } from '../ai/agentKit.js';

/**
 * What a figure wears as 📦 library objects (FEAT-198), ready to hang on him: each object's parts as
 * [{ geometry (in the object's own frame: its attach point's), material, name }], shared by every figure that
 * wears it (one geometry and one material a part, whatever the crowd: operator/kitGear.js merges them into his
 * skinned kit). Where they come from:
 *
 *   the library    the object as the 📦 Objects library has it (render/importedModels.js loadImportedModel: its
 *                  file, its looks, an edit of it in Objects): read once per revision and level, in the background;
 *                  an entry registered again with another revision (saved in Objects) is read again and the
 *                  figures wearing it dressed again (onWornReady)
 *   the code       until then (or where there is no library: node, a bare page) the example's recipe
 *                  (src/objects/kit: the same mesh codeObjects.mjs writes to the library), its regions' looks
 *                  in render/materials.js's shared materials
 *
 *   wornParts(id, { level })   → { parts, source: 'library' | 'code', rev, level } or null (not known yet)
 *   wornLevels(id)             the object's levels of detail (objects/lod.js) the far figure may use: [n…]
 *   onWornReady(fn)            fn(id) when an object's library version has come in (or changed)
 *   setWornLoader(fn)          fn(id, level) → a promise of an Object3D (tests; default loadImportedModel)
 *   wornStats(id)              ai/agentKit.js objectStats of its entry (kg, stop, …): OBJECT_INFO.of
 */

const CODE = new Map(); // id → parts (from its recipe)
const LIB = new Map(); // `${id}:${level}` → { rev, parts }
const LOADING = new Map(); // `${id}:${level}` → rev being read
const WANT = new Set(); // `${id}:${level}` asked for
const READY = new Set();
let loader = null;

/** fn(id) told when an object's library version is in (a figure wearing it is dressed again). */
export function onWornReady(fn) {
  READY.add(fn);
  return () => READY.delete(fn);
}
/** The loader of library models (tests). */
export function setWornLoader(fn) {
  loader = fn;
  LIB.clear();
  LOADING.clear();
}
const loadModel = (id, level) => (loader ? loader(id, level) : import('../render/importedModels.js').then((M) => M.loadImportedModel(id, level)));

/** A region's look as one of render/materials.js's shared materials (the code's recipe: no async look). */
function regionMaterial(r) {
  const L = regionLook(r);
  const o = { color: L.color, rough: L.rough };
  if (L.metal != null) o.metal = L.metal;
  if (L.kind === 'glass') Object.assign(o, { side: THREE.DoubleSide });
  try {
    return mat(L.kind, o);
  } catch {
    return mat('plastic', { color: r.color });
  }
}
/** An example object's parts from its recipe (null: not an example). */
function codeParts(id) {
  if (CODE.has(id)) return CODE.get(id);
  const X = KIT_EXAMPLES.find((x) => x.id === id);
  let parts = null;
  if (X?.mesh) {
    const m = X.mesh();
    const g = toGeometry(m, { crease: 35 });
    parts = [];
    for (const grp of g.groups) {
      const sub = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) if (g.attributes[k]) sub.setAttribute(k, g.attributes[k]);
      sub.setIndex(new THREE.BufferAttribute(g.index.array.slice(grp.start, grp.start + grp.count), 1));
      const r = m.regions[grp.materialIndex];
      parts.push({ geometry: sub, material: regionMaterial(r), name: r.name, glass: r.material === 'glass' });
    }
  }
  CODE.set(id, parts);
  return parts;
}
/** A loaded model's meshes as parts in its own frame (its root's transform the object's: placedModel). */
function modelParts(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const base = o.geometry.clone();
    for (const k of Object.keys(base.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') base.deleteAttribute(k);
    if (!base.attributes.normal) base.computeVertexNormals();
    base.applyMatrix4(M);
    const groups = base.groups.length && mats.length > 1 ? base.groups : [{ start: 0, count: base.index ? base.index.count : base.attributes.position.count, materialIndex: 0 }];
    for (const grp of groups) {
      let sub = base;
      if (groups.length > 1) {
        sub = base.index ? base.clone() : base.toNonIndexed();
        if (base.index) sub.setIndex(new THREE.BufferAttribute(base.index.array.slice(grp.start, grp.start + grp.count), 1));
        else sub.setDrawRange(grp.start, grp.count);
      }
      sub.clearGroups();
      const m = mats[grp.materialIndex] ?? mats[0];
      parts.push({ geometry: sub, material: m, name: m?.name ?? '', glass: /glass|lens|crystal/i.test(m?.name ?? '') || (m?.transparent && m?.opacity < 0.9) });
    }
  });
  return parts;
}

/** Read (again) the library's version of an object at a level, when its entry is there and newer than what is kept. */
function fetchLib(id, level) {
  const E = getEntry(id);
  if (!E) return;
  const key = `${id}:${level}`;
  const rev = E.rev ?? 0;
  if (LIB.get(key)?.rev === rev || LOADING.get(key) === rev) return;
  LOADING.set(key, rev);
  Promise.resolve(loadModel(id, level))
    .then((root) => {
      if (LOADING.get(key) !== rev) return;
      LOADING.delete(key);
      if (!root) return;
      LIB.set(key, { rev, parts: modelParts(root) });
      for (const f of READY) f(id);
    })
    .catch(() => {
      if (LOADING.get(key) === rev) LOADING.delete(key);
    });
}
// (an entry saved in 📦 Objects is registered again: what is worn of it read again)
let unsub = null;
const watch = () => {
  unsub ??= onRegistered(() => {
    for (const key of WANT) {
      const i = key.lastIndexOf(':');
      fetchLib(key.slice(0, i), +key.slice(i + 1));
    }
  });
};

/**
 * An object's parts to wear: the library's when read (its revision's), else its code's recipe (the library's
 * asked for meanwhile). level > 0: that level of detail (the library's only; null when it has none).
 */
export function wornParts(id, { level = 0 } = {}) {
  if (!id) return null;
  const key = `${id}:${level}`;
  WANT.add(key);
  watch();
  fetchLib(id, level);
  const L = LIB.get(key);
  if (L) return { parts: L.parts, source: 'library', rev: L.rev, level };
  if (level > 0) return null;
  const C = codeParts(id);
  return C ? { parts: C, source: 'code', rev: null, level: 0 } : null;
}
/** The far level an object may be drawn at (its coarsest level that is not a card), or 0. */
export function wornFarLevel(id) {
  const lv = getEntry(id)?.lod?.levels ?? [];
  for (let i = lv.length; i >= 1; i--) if ((lv[i - 1]?.method ?? 'decimate') !== 'billboard') return i;
  return 0;
}
/** ai/agentKit.js objectStats of the object's entry (its kg, else its solid mass). */
export function wornStats(id) {
  const E = getEntry(id) ?? null;
  if (!E) return null;
  let mass = null;
  try {
    mass = E.shape ? solidMass(E) : null;
  } catch {
    mass = null;
  }
  return objectStats(E, { mass });
}
// (the kit's weights and protection read from the objects where the library knows them)
OBJECT_INFO.of = wornStats;
