/**
 * The 📦 objects whose files are their source (FEAT-200): no code builds them any more. Each was baked from the
 * code that built it (FEAT-177, objects/bakedObjects.js …) and that code deleted; the file in the project library
 * (public/library/objects/<id>/: entry.json, its main .glb, its levels) is what the user edits and what the world
 * draws (render/objectFiles.js). No code lists them (WP-O): public/library/objects/index.json does, and each entry.json
 * says what it is (name, category, tags, its notes); objects/examples.js reads that list, scripts/codeObjects.mjs checks it.
 *
 *   readObjectIndex()            → the library's index.json ({ format, version, items: [{ id, name, rev, files }] })
 *   readObjectFiles(id)          → { entry, files: [{ name, data }] } (node: from public/; a browser: next to the page):
 *                                its whole folder, for objects/examples.js to copy into a library
 *   readObjectDesign(id)         → { entry, mesh }: its mesh as the Objects module edits it (objects/design.js' form,
 *                                its regions named: objects/library.js loadDesign), where code once built it (the tests)
 *
 * The check is objects/fileCheck.js checkObjectFiles' (scripts/codeObjects.mjs --check runs it on every object no
 * code makes); what the world draws is read by render/fileModels.js (render/objectFiles.js draws it rigged).
 */
import { objectPath, resolveObjectId } from './libraryIds.js';

const BASE = 'library/objects/';
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';

/** An object's file read as its design mesh (what its code's MeshBuild made): { entry, mesh }. */
export async function readObjectDesign(id) {
  const F = await readObjectFiles(id);
  const { loadDesign } = await import('./library.js');
  return loadDesign({ get: async () => F.entry, files: async () => F.files }, id);
}

/** A file of the library (its path under library/objects/) read: node from public/, a browser next to the page. */
async function readLibraryFile(path) {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    return new Uint8Array(await readFile(new URL(`../../public/${BASE}${path}`, import.meta.url)));
  }
  const r = await fetch(`${BASE}${path}`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** The library's index (public/library/objects/index.json): every object it holds, by id. */
export async function readObjectIndex() {
  return JSON.parse(new TextDecoder().decode(await readLibraryFile('index.json')));
}

/** An object's folder read: its entry and the files it lists. */
export async function readObjectFiles(id) {
  const get = (name) => readLibraryFile(`${objectPath(resolveObjectId(id))}/${encodeURIComponent(name)}`);
  const entry = JSON.parse(new TextDecoder().decode(await get('entry.json')));
  const names = (entry.files ?? []).map((f) => f.name);
  const files = [];
  for (const name of names) files.push({ name, data: await get(name) });
  return { entry, files };
}
