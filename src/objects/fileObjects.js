/**
 * The 📦 objects whose files are their source (FEAT-200): no code builds them any more. Each was baked from the
 * code that built it (FEAT-177, objects/bakedObjects.js …) and that code deleted; the file in the project library
 * (public/library/objects/<id>/: entry.json, its main .glb, its levels) is what the user edits and what the world
 * draws (render/objectFiles.js). A recipe of objects/codeObjects.js says so with `file: true`: objects/examples.js
 * reads it from its folder instead of building it, and scripts/codeObjects.mjs checks it instead of making it again.
 *
 *   readObjectFiles(id)          → { entry, files: [{ name, data }] } (node: from public/; a browser: next to the page)
 *   checkObjectFile(entry, files, { index, rigs })   → [problems] (none: it is good): its entry valid (its id, name,
 *                                its main file), its main file a .glb with its regions, its pieces' regions there,
 *                                rigged (its tag) with its pivots or a rig file on it (rig/rigFiles.js rigsOfObject),
 *                                its levels' files there (FEAT-199) and a .glb each, in the index
 *
 * Pure but for the reading (node:fs imported only in node). Shaped like objects/seaFiles.js (PLAN3 GW: objectFiles,
 * levelFiles, a recipe's rig), so the two fold into one loader.
 */
import { readGlb } from './glb.js';

/**
 * The recipes of the objects whose files are their source, by domain (objects/codeObjects.js lists them with the
 * others): { id, file: true, rig (its rig file), notes } — the rest (name, tags, category, kind, weight, pieces, rig, levels) is the file's.
 */
export const FILE_OBJECT_RECIPES = [
  // the vehicles and aircraft (PLAN3 GX)
  { id: 'example-jet-detailed', file: true, rig: 'jet', notes: 'The fighter jet the world flies, its file its source (FEAT-200): drawn by render/jetMesh.js and moved by its rig file (public/examples/rigs/jet.rig.json). Fuselage, canopy on its hinge, wings with their flaps on theirs, tail, fins, engine, gear and eight rockets on their rails as pieces; its levels of detail.' },
  { id: 'example-rocket-truck', file: true, rig: 'rocket-truck', notes: 'The rocket launcher truck the world drives, its file its source (FEAT-200): drawn by rig/rocketTruckMesh.js and moved by its rig file (public/examples/rigs/rocket-truck.rig.json). Truck, the turntable and the pod’s cradle on their pivots, six tubes, six wheels on theirs; its levels of detail.' },
  { id: 'example-tank', file: true, rig: 'tank', notes: 'The main battle tank the world drives, its file its source (FEAT-200): drawn by rig/tankMesh.js and moved by its rig file (public/examples/rigs/tank.rig.json; its hatches parts.rig.json, its crew vehicle.rig.json tankEnter). Hull, turret and gun on their pivots, seven road wheels, a sprocket and an idler a side on theirs, the track; hit zones for the hull, tracks, turret and gun; its levels of detail.' },
  { id: 'example-helicopter', file: true, notes: 'A plain helicopter, its file its source (FEAT-200): fuselage, glass, tail, skids, its main and tail rotors on pivots, and hit zones.' },
  { id: 'example-catapult', file: true, notes: 'The catapult, its file its source (FEAT-200): frame, its wheels and its throwing arm (bucket and rope) on their pivots, and hit zones.' },
  { id: 'example-jet', file: true, notes: 'A plain fighter jet, its file its source (FEAT-200): fuselage, canopy, wings, tail and exhaust, its rudder on a pivot, and hit zones; the vehicles’ rig events use it (public/examples/rigs/vehicles.rig.json).' },
].map((R) => ({ ...R, file: true }));

const BASE = 'library/objects/';
const isNode = typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;

/** An object's folder read: its entry and the files it lists. */
export async function readObjectFiles(id) {
  const get = async (name) => {
    if (isNode) {
      const { readFile } = await import('node:fs/promises');
      return new Uint8Array(await readFile(new URL(`../../public/${BASE}${encodeURIComponent(id)}/${encodeURIComponent(name)}`, import.meta.url)));
    }
    const r = await fetch(`${BASE}${encodeURIComponent(id)}/${encodeURIComponent(name)}`);
    if (!r.ok) throw new Error(`${id}/${name}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };
  const entry = JSON.parse(new TextDecoder().decode(await get('entry.json')));
  const names = (entry.files ?? []).map((f) => f.name);
  const files = [];
  for (const name of names) files.push({ name, data: await get(name) });
  return { entry, files };
}

/** Its main file's and its levels' names, as its entry has them (objects/seaFiles.js' too). */
export const levelFiles = (E) => [E?.main ?? 'object.glb', ...(E?.lod?.levels ?? []).map((l) => l.file).filter(Boolean)];
/** (objects/seaFiles.js' name for it) */
export const objectFiles = (id) => readObjectFiles(id);

/** What is wrong with an object's files (none: it is good). files: [{ name, data }]; index: the library's items; rigs: its rig files' rigs. */
export function checkObjectFile(entry, files, { index = null, rigs = [] } = {}) {
  const out = [];
  if (!entry || typeof entry !== 'object') return ['no entry.json'];
  const id = entry.id;
  if (!id || !entry.name) out.push('its entry has no id or name');
  const byName = new Map(files.map((f) => [f.name, f.data]));
  const main = byName.get(entry.main ?? 'object.glb');
  const G = main ? readGlb(main) : null;
  if (!G) out.push(`its main file (${entry.main ?? 'object.glb'}) is not a .glb`);
  const prims = G?.json?.meshes?.flatMap((m) => m.primitives) ?? [];
  if (G && !prims.length) out.push('its main file has no mesh');
  // its pieces: each region they list is a part of the entry, drawn in the file
  const parts = entry.parts ?? [];
  const drawn = new Set((G?.json?.materials ?? []).map((m) => m.name));
  for (const p of entry.pieces ?? [])
    for (const k of p.regions ?? []) {
      const name = String(parts[k]?.name ?? '').replace(/^object \/ /, '');
      if (!parts[k]) out.push(`piece ${p.name}: region ${k} is not one of its parts`);
      else if (G && !drawn.has(name)) out.push(`piece ${p.name}: region ${name} is not in its file`);
    }
  // rigged: its pivots in the entry, or a rig file on it
  if ((entry.tags ?? []).includes('rigged') && !(entry.rig?.pivots?.length || entry.rig?.kind) && !rigs.length) out.push('tagged rigged, but no pivots and no rig file on it');
  for (const P of entry.rig?.pivots ?? []) for (const n of P.parts ?? []) if (!(entry.pieces ?? []).some((q) => q.name === n)) out.push(`pivot ${P.name}: no piece ${n}`);
  // its levels (FEAT-199)
  for (const L of entry.lod?.levels ?? []) {
    const d = byName.get(L.file);
    if (!d) out.push(`level ${L.file} is missing`);
    else if (!readGlb(d)) out.push(`level ${L.file} is not a .glb`);
  }
  for (const f of entry.files ?? []) if (!byName.has(f.name)) out.push(`file ${f.name} is missing`);
  if (index && !index.some((x) => x.id === id)) out.push('not in the library index');
  return out;
}
