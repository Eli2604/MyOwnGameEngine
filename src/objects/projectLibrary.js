/**
 * 📦 Objects saved to the project (the repo), and loaded from it (scripts/devObjects.mjs has the layout):
 * public/library/objects/index.json lists them, each folder <id>/ its entry.json and its files as they are.
 *
 *   saveToProject(store, id)    the object (its entry, rig and wind data, files) written by the dev server's
 *                               POST /__dev/objects → { written, item }
 *   loadProjectLibrary(store)   at start: each object of the project put in this browser's library (one it
 *                               doesn't have, or an older one: the project's rev is newer), made known to the world
 *
 * A scene that places a project object (placeObject { object }, + Add › From 📦 Objects) finds it by id on any
 * machine, after any browser is cleared. git keeps the GLB as a file (no base64).
 */

export const PROJECT_LIBRARY = { base: 'library/objects/', endpoint: '/__dev/objects', format: 'fireSim.projectObjects' };

const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};

/** The object written to the project by the dev server. → { written: [paths], item }. */
export async function saveToProject(store, id, { fetch: F = globalThis.fetch, endpoint = PROJECT_LIBRARY.endpoint } = {}) {
  const entry = await store.get(id);
  if (!entry) throw new Error(`No object "${id}" in the 📦 Objects library.`);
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

/**
 * The project's objects into this browser's library. → { loaded: [names], kept: [names] (this browser's is as
 * new or newer), missing: [ids] (listed, not readable) }. No index (a project without objects): nothing.
 */
/** One object of the project's folder into the library (its entry, files, picture). → its entry. */
async function fetchItem(store, it, { F, base }) {
  const dir = `${base}${encodeURIComponent(it.id)}/`;
  const r0 = await F(`${dir}entry.json`, { cache: 'no-cache' });
  if (!r0.ok) throw new Error(`${it.id}: not in the project (${r0.status})`);
  const E = await r0.json();
  const files = [];
  for (const n of it.files ?? E.files?.map((f) => f.name) ?? []) {
    const r = await F(`${dir}${encodeURIComponent(n)}`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${n}: ${r.status}`);
    files.push({ name: n, data: new Uint8Array(await r.arrayBuffer()) });
  }
  if (E.thumbFile) {
    const r = await F(`${dir}${encodeURIComponent(E.thumbFile)}`);
    if (r.ok) {
      const u8 = new Uint8Array(await r.arrayBuffer());
      E.thumb = `data:${/\.png$/i.test(E.thumbFile) ? 'image/png' : /\.webp$/i.test(E.thumbFile) ? 'image/webp' : 'image/jpeg'};base64,${b64(u8)}`;
    }
  }
  delete E.thumbFile;
  await store.putFiles(E.id, files);
  return store.save(E);
}

/**
 * An object put back as the project's folder has it (its copy in this browser changed: a shape put in
 * its place, an edit gone wrong). → its entry; throws when the project has none of that id.
 */
export async function restoreFromProject(store, id, { fetch: F = globalThis.fetch, base = PROJECT_LIBRARY.base } = {}) {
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

export async function loadProjectLibrary(store, { fetch: F = globalThis.fetch, base = PROJECT_LIBRARY.base } = {}) {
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
  for (const it of I.items) {
    try {
      const have = await store.get(it.id);
      // (this browser's is as new: kept; edited here after it was saved, it stays as edited)
      if (have && (have.rev ?? 0) >= (it.rev ?? 0) && (have.savedAt ?? '') >= (it.savedAt ?? '')) {
        out.kept.push(have.name);
        continue;
      }
      const E = await fetchItem(store, it, { F, base });
      out.loaded.push(E.name);
    } catch (e) {
      console.warn('project library', it.id, e);
      out.missing.push(it.id);
    }
  }
  return out;
}
