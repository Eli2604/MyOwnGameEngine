/**
 * 📦 Objects saved to the project (the repo), and loaded from it (scripts/devObjects.mjs has the layout):
 * public/library/objects/index.json lists them, each folder <id>/ its entry.json and its files as they are.
 *
 *   saveToProject(store, id)    the object (its entry, rig and wind data, files) written by the dev server's
 *                               POST /__dev/objects → { written, item }
 *   loadProjectLibrary(store)   at start: the index read, each object's entry put in this browser's library (one it
 *                               doesn't have, or an older one: the project's rev is newer), made known to the world;
 *                               its files (the .glb, textures) fetched only when it is first needed (opened, placed,
 *                               previewed, exported: objects/modelStore.js files, one place, cached, shared requests);
 *                               then the local library's (LOCAL_LIBRARY: local-assets/library/, served by the dev server
 *                               only; WP-SHELLWORLD: a picture's shell kept by scripts/personFromPicture.mjs --shell, never
 *                               in git), the same way, their files from there
 *   fetchEntries(ids)           those ids' entries read now (entry.json only), not kept: a scene's own objects known before
 *                               it is built (objects/sceneEntries.js; the whole library comes later, WP-PARKS2)
 *   fetchedSource               their files' remote source (objects/modelStore.js files: before setRemote, WP-PARKS3)
 *
 * A scene that places a project object (placeObject { object }, + Add › From 📦 Objects) finds it by id on any
 * machine, after any browser is cleared. git keeps the GLB as a file (no base64).
 */

import { resolveObjectId, objectPath, isOldObjectId } from './libraryIds.js';
import { normalizeEntry } from './modelLibrary.js';

export const PROJECT_LIBRARY = { base: 'library/objects/', endpoint: '/__dev/objects', format: 'fireSim.projectObjects' };
/**
 * The local library (WP-SHELLWORLD): what may not be shared (a picture of the user's made a mesh), kept in the git-ignored
 * local-assets/library/ (its index.json and a folder an entry, as the project's), served by the dev server
 * (scripts/devObjects.mjs localLibraryHandler); none there, or no dev server: nothing.
 */
export const LOCAL_LIBRARY = { base: '/__dev/local-library/' };

const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};

/** The object written to the project by the dev server. → { written: [paths], item }. */
export async function saveToProject(store, id, { fetch: F = globalThis.fetch, endpoint = PROJECT_LIBRARY.endpoint } = {}) {
  const entry = await store.get(id);
  if (!entry) throw new Error(`No object "${id}" in the 📦 Objects library.`);
  // (FEAT-369: an asset imported local-only, its licence forbids redistributing it, stays on this machine)
  if (entry.design?.localOnly) throw new Error(`${entry.name}: local-only (its licence, ${entry.design.license ?? '?'}, does not allow redistribution): not saved to the project.`);
  const files = (await store.files(id)).map((f) => ({ name: f.name, data: b64(f.data) }));
  if (!files.length) throw new Error(`${entry.name}: its files are not in this browser (nothing to save).`);
  let r;
  try {
    r = await F(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entry, files }) });
  } catch (e) {
    throw new Error(`The dev server did not answer (${e?.message ?? e}): saving to the project needs npm run dev (or npm run serve -- --dev-save).`);
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('This server does not save to the project: run npm run dev (or npm run serve -- --dev-save).');
  if (!r.ok) throw new Error(`Saving to the project: ${j.error ?? r.status}`);
  return j;
}


/* ------------------------------------------------------------------ loading: entries at start, files when needed */

const enc = encodeURIComponent;

/**
 * The project's files as the store's remote source (objects/modelStore.js setRemote): an object of the
 * index, its files fetched when first asked for (opened, placed, previewed, exported), then kept in
 * the browser. items: the index's.
 */
export function projectSource(items, { fetch: F = globalThis.fetch, base = PROJECT_LIBRARY.base } = {}) {
  const ids = new Set((items ?? []).map((it) => it.id));
  return {
    has: (id) => ids.has(id),
    files: (id, names) =>
      Promise.all(
        names.map(async (n) => {
          const r = await F(`${base}${objectPath(id)}/${enc(n)}`);
          if (!r.ok) throw new Error(`${id}/${n}: ${r.status}`);
          return { name: n, data: new Uint8Array(await r.arrayBuffer()) };
        }),
      ),
  };
}

/** One object's entry from the project's folder (its picture: the file's URL, not fetched). → the entry as kept. */
async function fetchEntry(it, { F, base }) {
  const dir = `${base}${objectPath(it.id)}/`;
  const r0 = await F(`${dir}entry.json`, { cache: 'no-cache' });
  if (!r0.ok) throw new Error(`${it.id}: not in the project (${r0.status})`);
  const E = await r0.json();
  if (E.thumbFile) E.thumb = `${dir}${enc(E.thumbFile)}`;
  delete E.thumbFile;
  return E;
}

/** The ids fetchEntries read, each with where its files are (its fetch, its base). */
const FETCHED = new Map();
/**
 * The files of the entries fetchEntries read, as a remote source (objects/modelStore.js files): a scene's own objects are
 * known before the project's index is read and the store told where the project's files are (loadProjectLibrary
 * setRemote), and a fresh browser keeps no entry of them; their meshes were asked for then, found no files, and the
 * objects stood as their bare voxels (the Port city's park shrubs and flower beds as pale flat blocks, WP-PARKS3).
 */
export const fetchedSource = {
  has: (id) => FETCHED.has(id),
  files: (id, names) => projectSource([{ id }], FETCHED.get(id) ?? {}).files(id, names),
};

/**
 * The project's entries of these ids read now (their entry.json only, a few at a time; no .glb): → [entry] (normalized),
 * those the project has not got left out quietly. objects/sceneEntries.js: a scene's own objects known before it is built.
 */
export async function fetchEntries(ids, { fetch: F = globalThis.fetch, base = PROJECT_LIBRARY.base, parallel = 8 } = {}) {
  const todo = [...new Set(ids)].map((id) => resolveObjectId(id));
  const out = [];
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const id = todo[next++];
      try {
        const E = normalizeEntry(await fetchEntry({ id }, { F, base }));
        out.push(E);
        // (its files from the same place when first drawn: fetchedSource, WP-PARKS3)
        for (const k of new Set([id, E.id])) FETCHED.set(k, { fetch: F, base });
      } catch {
        // (not the project's: a user's own object, kept in the browser; it comes with the browser's library)
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, worker));
  return out;
}

/** One object of the project's folder into the library now (its entry, its files). → its entry. */
async function fetchItem(store, it, { F, base }) {
  const E = await fetchEntry(it, { F, base });
  const names = it.files ?? E.files?.map((f) => f.name) ?? [];
  await store.putFiles(E.id, await projectSource([it], { fetch: F, base }).files(E.id, names));
  return store.save(E);
}

/**
 * An object put back as the project's folder has it (its copy in this browser changed: a shape put in
 * its place, an edit gone wrong). → its entry; throws when the project has none of that id.
 */
export async function restoreFromProject(store, id0, { fetch: F = globalThis.fetch, base = PROJECT_LIBRARY.base } = {}) {
  const id = resolveObjectId(id0);
  let I = null;
  try {
    const r = await F(`${base}index.json`, { cache: 'no-cache' });
    if (r.ok) I = await r.json();
  } catch {
    I = null;
  }
  const it = I?.items?.find((x) => x.id === id) ?? { id };
  return fetchItem(store, it, { F, base });
}

/**
 * This browser's objects kept under an old id (the flat example-<thing> ones, before the library was in folders:
 * objects/libraryIds.js) moved to their ids now, their files and edits with them. → [[old, id]].
 */
export async function migrateOldIds(store) {
  const out = [];
  if (typeof store.ids !== 'function' || typeof store.renameId !== 'function') return out;
  for (const old of await store.ids()) {
    if (!isOldObjectId(old)) continue;
    await store.renameId(old, resolveObjectId(old));
    out.push([old, resolveObjectId(old)]);
  }
  return out;
}

/**
 * The project's objects into this browser's library: its index read, the store told where their files
 * are (fetched when one is first needed: opened, placed, previewed; objects/modelStore.js files), each
 * entry this browser does not have (or has older: the project's rev or savedAt newer) fetched and made
 * known to the world, a few at a time. No .glb is fetched here. → { loaded: [names], kept: [names]
 * (this browser's is as new or newer), missing: [ids] (listed, not readable) }. No index: nothing.
 */
export async function loadProjectLibrary(store, { fetch: F = globalThis.fetch, base = PROJECT_LIBRARY.base, parallel = 8, local: local0 = null } = {}) {
  const out = { loaded: [], kept: [], missing: [] };
  let I;
  try {
    const r = await F(`${base}index.json`, { cache: 'no-cache' });
    if (!r.ok) return out;
    I = await r.json();
  } catch {
    return out;
  }
  if (I?.format !== PROJECT_LIBRARY.format || !Array.isArray(I.items)) return out;
  // (kept here under an old id, before the library was in folders: moved to its id now, as edited, PLAN3 HC)
  out.renamed = await migrateOldIds(store);
  // (the local library's too, its files from there: WP-SHELLWORLD)
  // (local: its base; false: none; by default the dev server's, in a page only: node and the tests have none)
  const local = local0 === false || (local0 == null && typeof document === 'undefined') ? [] : await localItems(F, local0 ?? LOCAL_LIBRARY.base);
  const ids = new Set(I.items.map((it) => it.id));
  const L = local.filter((it) => !ids.has(it.id));
  const proj = projectSource(I.items, { fetch: F, base });
  const loc = L.length ? projectSource(L, { fetch: F, base: local0 ?? LOCAL_LIBRARY.base }) : null;
  store.setRemote?.(loc ? { has: (id) => proj.has(id) || loc.has(id), files: (id, names) => (proj.has(id) ? proj : loc.has(id) ? loc : proj).files(id, names) } : proj);
  const baseOf = new Map(L.map((it) => [it.id, local0 ?? LOCAL_LIBRARY.base]));
  const todo = [];
  for (const it of [...I.items, ...L]) {
    const have = await store.get(it.id);
    // (this browser's is as new: kept; edited here after it was saved, it stays as edited)
    if (have && (have.rev ?? 0) >= (it.rev ?? 0) && (have.savedAt ?? '') >= (it.savedAt ?? '')) out.kept.push(have.name);
    else todo.push([it, have]);
  }
  // (kept one by one, made known to the world at once: a scene waiting for its models is built again once, not per entry)
  const batch = typeof store.register === 'function';
  const saved = [];
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const [it, have] = todo[next++];
      try {
        const E = await fetchEntry(it, { F, base: baseOf.get(it.id) ?? base });
        // (an older copy's files dropped: the new ones are fetched when needed)
        if (have) await store.dropFiles?.(it.id);
        const e = await store.save(E, { register: !batch });
        saved.push(e);
        out.loaded.push(e.name);
      } catch (e) {
        console.warn('project library', it.id, e);
        out.missing.push(it.id);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, worker));
  if (batch) store.register(saved);
  return out;
}

/** The local library's items (its index.json at base; none, or not an index: none). */
async function localItems(F, base) {
  try {
    const r = await F(`${base}index.json`, { cache: 'no-cache' });
    if (!r.ok) return [];
    const I = await r.json();
    return I?.format === PROJECT_LIBRARY.format && Array.isArray(I.items) ? I.items : [];
  } catch {
    return [];
  }
}
