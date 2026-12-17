/**
 * The library objects drawn and moved from their files (FEAT-200; started by PLAN3 GW, the ships and the sea: shared by
 * every domain, the vehicles', the creatures', the props'): what the game draws of an object is its 📦 library
 * object (public/library/objects/<id>/: entry.json, object.glb, its levels lod1.glb …) and what moves it is its rig
 * file (rig/rigFiles.js, public/examples/rigs/), not code that builds them. The file is what the user edits (in
 * the 📦 Objects editor and the Rig); scripts/codeObjects.mjs checks these files (valid, rigged, their levels
 * there) instead of making them.
 *
 *   FILE_OBJECTS                [{ id, rig, notes }]: the objects whose files are the source, with their rig file
 *                                   (objects/examples.js lists them among the examples as their files have them)
 *   objectFiles(id)                 → { entry, files: [{ name, data }] } (its main file and its levels'):
 *                                   node reads the repository's; a page its own 📦 library's when it was edited
 *                                   there (newer than the project's), else the project's
 *   objectLevels(id)                → { entry, levels: [regions] }: each level (0 its main file, then lod1 …) its
 *                                   regions by name, { pos, nor, idx } in the object's frame (compact)
 *   pickRegions(regions, names)     → one { pos, nor, idx } of those regions (null: none of them)
 *   checkFileObject(id, rig)        → [problems] (node: scripts/codeObjects.mjs --check)
 */
import * as THREE from 'three';

export const FILE_OBJECTS = [
  // the ships and the sea (GW)
  {
    id: 'example-kraken', rig: 'kraken',
    notes: 'The intro movie’s kraken (sim/kraken.js, render/kraken.js draw and move this file): a 30 m mantle, eight 63 m arms spread round it. Rigged as an octopus: each arm a chain of 6 bones (IK on its tip), its head and mantle; in the Rig it idles, swims, grabs and strikes. Its rig file: public/examples/rigs/kraken.rig.json.',
  },
];

const DIR = 'library/objects/';
const inNode = () => typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;
/** Its main file's and its levels' names, as its entry has them. */
export const levelFiles = (E) => [E?.main ?? 'object.glb', ...(E?.lod?.levels ?? []).map((l) => l.file).filter(Boolean)];

async function repoFile(id, name) {
  const { readFile } = await import('node:fs/promises');
  return new Uint8Array(await readFile(new URL(`../../public/${DIR}${id}/${name}`, import.meta.url)));
}

async function pageFile(base, name) {
  const r = await fetch(new URL(name, base));
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Its entry and files (its main file and its levels'). */
export async function objectFiles(id) {
  if (inNode()) {
    const entry = JSON.parse(new TextDecoder().decode(await repoFile(id, 'entry.json')));
    return { entry, files: await Promise.all(levelFiles(entry).map(async (name) => ({ name, data: await repoFile(id, name) }))) };
  }
  const base = new URL(`${DIR}${id}/`, location.href);
  const entry = await (await fetch(new URL('entry.json', base), { cache: 'no-cache' })).json();
  // (edited in this browser's 📦 Objects after the project's was saved: that one, as the user left it)
  try {
    const { modelStore } = await import('../editor/modelStore.js');
    const S = modelStore();
    const mine = await S.get(id);
    if (mine && ((mine.rev ?? 0) > (entry.rev ?? 0) || (mine.savedAt ?? '') > (entry.savedAt ?? ''))) {
      const all = await S.files(id);
      const files = levelFiles(mine).map((n) => all.find((f) => f.name === n)).filter(Boolean);
      if (files.length && files[0].name === (mine.main ?? 'object.glb')) return { entry: mine, files };
    }
  } catch {
    // (no library in this page: the project's)
  }
  return { entry, files: await Promise.all(levelFiles(entry).map(async (name) => ({ name, data: await pageFile(base, name) }))) };
}

/** A .glb's regions by name (its meshes' materials), each compact, in the object's frame. */
export async function glbRegions(file) {
  const { parseModel } = await import('../models/meshTools.js');
  const root = await parseModel([file]);
  root.updateMatrixWorld(true);
  const out = {};
  const v = new THREE.Vector3(), N = new THREE.Matrix3();
  root.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry, P = g.getAttribute('position'), NO = g.getAttribute('normal');
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.index ? g.index.count : P.count, materialIndex: 0 }];
    N.getNormalMatrix(m.matrixWorld);
    for (const G of groups) {
      const name = mats[G.materialIndex ?? 0]?.name || m.name || 'object';
      const R = (out[name] ??= { pos: [], nor: [], idx: [] });
      const map = new Map();
      for (let k = G.start; k < G.start + G.count; k++) {
        const i = g.index ? g.index.getX(k) : k;
        let j = map.get(i);
        if (j === undefined) {
          map.set(i, (j = R.pos.length / 3));
          v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
          R.pos.push(v.x, v.y, v.z);
          if (NO) v.fromBufferAttribute(NO, i).applyMatrix3(N).normalize();
          else v.set(0, 1, 0);
          R.nor.push(v.x, v.y, v.z);
        }
        R.idx.push(j);
      }
    }
  });
  for (const R of Object.values(out)) (R.pos = new Float32Array(R.pos)), (R.nor = new Float32Array(R.nor)), (R.idx = new Uint32Array(R.idx));
  return out;
}

/** Its levels: [regions by name] (0 its main file, then its levels'). */
export async function objectLevels(id) {
  const { entry, files } = await objectFiles(id);
  const levels = [];
  for (const f of files) levels.push(await glbRegions(f));
  return { entry, levels };
}

/** Those regions as one: { pos, nor, idx }, or null when it has none of them. */
export function pickRegions(regions, names) {
  const list = names.map((n) => regions?.[n]).filter(Boolean);
  if (!list.length) return null;
  const nv = list.reduce((s, r) => s + r.pos.length, 0), ni = list.reduce((s, r) => s + r.idx.length, 0);
  const pos = new Float32Array(nv), nor = new Float32Array(nv), idx = new Uint32Array(ni);
  let o = 0, oi = 0;
  for (const r of list) {
    pos.set(r.pos, o);
    nor.set(r.nor, o);
    for (let k = 0; k < r.idx.length; k++) idx[oi + k] = r.idx[k] + o / 3;
    o += r.pos.length;
    oi += r.idx.length;
  }
  return { pos, nor, idx };
}

/**
 * Its files checked (node): its entry, its main file and its levels there and read, its rig (its entry's) whole, its
 * rig file naming it and the regions that file draws from its main file, its weight the rig file's, in the index.
 * → [problems] (none: it is good).
 */
export async function checkFileObject(id, rigName) {
  const bad = [];
  let entry, levels;
  try {
    ({ entry, levels } = await objectLevels(id));
  } catch (e) {
    return [`${id}: its files do not read (${e.message})`];
  }
  if (entry.id !== id) bad.push(`${id}: its entry's id is ${entry.id}`);
  if (!Array.isArray(entry.parts) || !entry.parts.length) bad.push(`${id}: no parts`);
  levels.forEach((L, k) => Object.keys(L).length || bad.push(`${id}: ${levelFiles(entry)[k]} has no regions`));
  if ((entry.lod?.levels?.length ?? 0) < 1) bad.push(`${id}: no levels of detail (FEAT-199)`);
  const { normalizeRig } = await import('./rigFit.js');
  if (entry.rig && !normalizeRig(JSON.parse(JSON.stringify(entry.rig)))) bad.push(`${id}: its rig is broken`);
  if (rigName) {
    const { rigOf } = await import('../rig/rigFiles.js');
    let R = null;
    try {
      R = rigOf(rigName);
    } catch (e) {
      bad.push(`${id}: ${e.message}`);
    }
    if (R) {
      if (R.object !== id) bad.push(`${rigName}.rig.json names ${R.object}, not ${id}`);
      for (const [what, names] of Object.entries(R.parts ?? {})) if (!names.some((n) => levels[0]?.[n])) bad.push(`${id}: none of its ${what} regions (${names.join(', ')}) in ${entry.main}`);
      if (R.frame && (R.frame.length !== 16 || !R.frame.every(Number.isFinite) || Math.abs(new THREE.Matrix4().fromArray(R.frame).determinant()) < 1e-9)) bad.push(`${rigName}.rig.json: its frame is not a matrix`);
      if (R.body?.mass != null && R.body.mass !== entry.kg) bad.push(`${id}: its weight ${entry.kg} kg, its rig file's ${R.body.mass}`);
    }
  }
  try {
    const { readFile } = await import('node:fs/promises');
    const I = JSON.parse(await readFile(new URL(`../../public/${DIR}index.json`, import.meta.url), 'utf8'));
    const it = I.items?.find((x) => x.id === id);
    if (!it) bad.push(`${id}: not in the index`);
  } catch (e) {
    bad.push(`the index does not read (${e.message})`);
  }
  return bad;
}
