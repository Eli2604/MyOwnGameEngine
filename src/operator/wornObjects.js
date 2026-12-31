import * as THREE from 'three';
import { mat } from '../render/materials.js';
import { getEntry, onRegistered, solidMass } from '../objects/modelLibrary.js';
import { regionLook } from '../objects/looks.js';
import { readGlbMesh, fileModel } from '../render/fileModels.js';
import { objectPath, resolveObjectId } from '../objects/libraryIds.js';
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
 *   the file       until then (or where there is no library: node, a bare page) its file in the project's library
 *                  (public/library/objects/<id>/: its main .glb, FEAT-200: no code builds it), read as it is
 *                  (render/fileModels.js readGlbMesh: node at once, a page in the background), its regions' looks in
 *                  render/materials.js's shared materials
 *
 *   wornParts(id, { level })   → { parts, source: 'library' | 'file', rev, level } or null (not known yet)
 *   wornLevels(id)             the object's levels of detail (objects/lod.js) the far figure may use: [n…]
 *   onWornReady(fn)            fn(id) when an object's library version has come in (or changed)
 *   setWornLoader(fn)          fn(id, level) → a promise of an Object3D (tests; default loadImportedModel)
 *   wornStats(id)              ai/agentKit.js objectStats of its entry (kg, stop, …): OBJECT_INFO.of
 */

const FILE = new Map(); // id → parts (from its file; null: none, or being read)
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

/**
 * A region's look as one of render/materials.js's shared materials (its file's: no async look). A look baked from a
 * builder's material (objects/bakedObjects.js: its render/materials.js kind and options, `draw`) is that material again,
 * the same shared one (the armour, the shields and the gas mask drawn as kitGear drew them, FEAT-198).
 */
function regionMaterial(r) {
  if (r.look?.draw && r.look.kind) {
    try {
      const o = { ...r.look.draw };
      if (o.side != null) o.side = +o.side;
      for (const k of ['map', 'bumpMap', 'emissiveMap']) if (o[k] === 'own') delete o[k];
      return mat(r.look.kind, o);
    } catch {
      /* (a kind this build has not: its normalized look below) */
    }
  }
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
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
/** A .glb's mesh (render/fileModels.js readGlbMesh) as parts: one geometry a region, its points shared. */
function glbParts(M) {
  if (!M?.pos?.length) return null;
  const pos = new THREE.BufferAttribute(M.pos, 3), nrm = M.nrm ? new THREE.BufferAttribute(M.nrm, 3) : null, uv = M.uv ? new THREE.BufferAttribute(M.uv, 2) : null;
  const parts = [];
  for (const r of M.regions) {
    if (!r.index?.length) continue;
    const sub = new THREE.BufferGeometry();
    sub.setAttribute('position', pos);
    if (nrm) sub.setAttribute('normal', nrm);
    if (uv) sub.setAttribute('uv', uv);
    sub.setIndex(new THREE.BufferAttribute(r.index, 1));
    if (!nrm) sub.computeVertexNormals();
    parts.push({ geometry: sub, material: regionMaterial(r), name: r.name, kind: r.look?.kind ?? regionLook(r).kind, glass: r.material === 'glass' });
  }
  return parts;
}
/** An object's main file read at once where it can be (node: the project's public/library), else null. */
function readNow(id) {
  if (!isNode) return undefined;
  try {
    const fs = process.getBuiltinModule('node:fs');
    const dir = new URL(`../../public/library/objects/${objectPath(resolveObjectId(id))}/`, import.meta.url);
    const E = JSON.parse(fs.readFileSync(new URL('entry.json', dir), 'utf8'));
    return glbParts(readGlbMesh(new Uint8Array(fs.readFileSync(new URL(encodeURIComponent(E.main ?? 'object.glb'), dir)))));
  } catch {
    return null;
  }
}
/** An object's parts from its file (null: none, or not read yet: a page reads it in the background, onWornReady). */
function fileParts(id) {
  if (FILE.has(id)) return FILE.get(id);
  const now = readNow(id);
  if (now !== undefined) {
    FILE.set(id, now);
    return now;
  }
  FILE.set(id, null);
  FILE_COMING++;
  Promise.resolve(fileModel(id))
    .then((M) => {
      FILE_COMING--;
      const parts = glbParts(M?.levels?.[0]);
      if (!parts) return;
      FILE.set(id, parts);
      for (const f of READY) f(id);
    })
    .catch(() => FILE_COMING--);
  return null;
}
/** (worn objects' files still coming: a figure not yet dressed waits for them as his stand-in, operator/dressing.js) */
let FILE_COMING = 0;
export const wornFilesComing = () => FILE_COMING;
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
      const parts = modelParts(root);
      // (each part's look kind, by its region's name: what the kit dresses in its own metal or cloth, kitGear.js)
      const byName = new Map((getEntry(id)?.parts ?? []).map((p) => [String(p.name).replace(/^object \/ /, ''), p]));
      for (const p of parts) p.kind ??= byName.has(p.name) ? regionLook(byName.get(p.name)).kind : null;
      LIB.set(key, { rev, parts });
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
 * An object's parts to wear: the library's when read (its revision's), else its file's (the library's asked for
 * meanwhile). level > 0: that level of detail (the library's only; null when it has none).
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
  const F = fileParts(id);
  return F ? { parts: F, source: 'file', rev: null, level: 0 } : null;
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
