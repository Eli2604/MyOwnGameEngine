/**
 * The model library as kept in this browser (PLAN2 L): its entries (objects/modelLibrary.js), the
 * original files they were read from, and the project models' thumbnails, in IndexedDB (the files
 * are binary, often megabytes: localStorage is too small). A backend is { get, put, del, keys }
 * per store ('entries', 'files', 'thumbs'): IndexedDB in a browser, a Map in node (the tests).
 *
 * Importing reads the files (models/meshTools.js), makes an entry of them (its parts' materials
 * guessed, its shape), keeps both and makes the entry known to the world (registerEntries).
 * The whole library goes out as one JSON file with its files inside (base64) and comes back in.
 *
 * Lazy files (ENG: the project's library): an entry can be kept before its files. A remote source
 * (setRemote: objects/projectLibrary.js projectSource, the project's public/library/objects/) gives the
 * files of its ids; files() is the one place they are fetched: when an entry's files are asked for
 * and not kept here, they are fetched from it, kept (so asked once per browser), and requests for the
 * same files at the same time share one fetch.
 */
import { normalizeEntry, registerEntries, unregisterEntry, libraryToJson, libraryFromJson, getEntry } from './modelLibrary.js';
import { fetchedSource } from './projectLibrary.js';
import { parseModel, entryFromModel, computeShape, meshParts } from '../models/meshTools.js';
import { openDb } from '../ui/store.js';
import { glbEngineExtras } from './glb.js';
import { resolveObjectId } from './libraryIds.js';

const STORES = ['entries', 'files', 'thumbs'];

/** A backend in memory (node, tests; a browser without IndexedDB: for this visit only). */
export function memoryBackend() {
  const S = Object.fromEntries(STORES.map((s) => [s, new Map()]));
  return {
    async get(s, k) {
      return S[s].get(k);
    },
    async put(s, k, v) {
      S[s].set(k, v);
    },
    async del(s, k) {
      S[s].delete(k);
    },
    async keys(s) {
      return [...S[s].keys()];
    },
  };
}

/** A backend in IndexedDB (database 'fireSim.models', ui/store.js: in memory where there is none). */
export function idbBackend(idb = globalThis.indexedDB, name = 'fireSim.models') {
  const db = openDb(name, STORES, { idb });
  return {
    get: (s, k) => db.then((d) => d.get(s, k)).then((v) => v ?? undefined),
    put: (s, k, v) => db.then((d) => d.put(s, k, v)).then((ok) => {
      if (!ok) throw Object.assign(new Error('browser storage full: the model is not kept'), { quota: true });
    }),
    del: (s, k) => db.then((d) => d.del(s, k)),
    keys: (s) => db.then((d) => d.keys(s)),
  };
}

const u8 = async (d) => (d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : typeof d === 'string' ? new TextEncoder().encode(d) : typeof d?.arrayBuffer === 'function' ? new Uint8Array(await d.arrayBuffer()) : new Uint8Array(d));

export class ModelStore {
  constructor(backend = memoryBackend()) {
    this.db = backend;
    this.remote = null;
    // (the files of the entries read ahead of the library for a scene: projectLibrary.js fetchedSource, WP-PARKS3)
    this.early = fetchedSource;
    this.fetching = new Map();
  }
  /** Where files not kept here come from: { has(id), files(id, names) → Promise<[{ name, data }]> } (null: nowhere). */
  setRemote(source) {
    this.remote = source ?? null;
  }

  /** Every entry kept (by name). */
  async list() {
    const ids = await this.db.keys('entries');
    const out = [];
    for (const id of ids) {
      const e = await this.db.get('entries', id);
      if (e) out.push(normalizeEntry(e));
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  /** An entry by id (an old id of the 📦 library, PLAN3 HC: the one it names now, when this browser has no entry of that id). */
  async get(id) {
    const e = (await this.db.get('entries', id)) ?? (resolveObjectId(id) !== id ? await this.db.get('entries', resolveObjectId(id)) : undefined);
    return e ? normalizeEntry(e) : null;
  }
  /** The ids of the entries kept. */
  async ids() {
    return this.db.keys('entries');
  }
  /**
   * An entry kept under an old id moved to its id now (PLAN3 HC: the library in folders): its entry and files under the new
   * id, the old gone. One already kept under the new id and as new (rev, savedAt) stays; the old one is dropped. → the entry kept.
   */
  async renameId(old, id) {
    const e = await this.db.get('entries', old);
    if (!e || old === id) return e ? normalizeEntry(e) : null;
    const have = await this.db.get('entries', id);
    const newer = !have || (e.rev ?? 0) > (have.rev ?? 0) || ((e.rev ?? 0) === (have.rev ?? 0) && (e.savedAt ?? '') > (have.savedAt ?? ''));
    if (newer) {
      for (const f of e.files ?? []) {
        const d = await this.db.get('files', `${old}/${f.name}`);
        if (d) await this.db.put('files', `${id}/${f.name}`, d);
      }
      await this.db.put('entries', id, { ...e, id });
    }
    for (const f of e.files ?? []) await this.db.del('files', `${old}/${f.name}`);
    await this.db.del('entries', old);
    unregisterEntry(old);
    return normalizeEntry(await this.db.get('entries', id));
  }
  /**
   * Keep an entry (new, or changed in the object editor) and make it known to the world ({ register: false }:
   * kept only, made known later with register: the project library's many at once, one rebuild of the scene).
   */
  async save(entry, { register = true } = {}) {
    const e = normalizeEntry(entry);
    // (what is kept: no decoded cells)
    await this.db.put('entries', e.id, JSON.parse(JSON.stringify(e)));
    if (register) registerEntries([e]);
    return e;
  }
  /** Entries made known to the world at once (those saved with { register: false }). */
  register(entries) {
    if (entries?.length) registerEntries(entries);
  }
  async remove(id) {
    const e = await this.db.get('entries', id);
    for (const f of e?.files ?? []) await this.db.del('files', `${id}/${f.name}`);
    await this.db.del('entries', id);
    unregisterEntry(id);
  }
  async putFiles(id, files) {
    for (const f of files) await this.db.put('files', `${id}/${f.name}`, await u8(f.data));
  }
  /** Its files dropped, its entry kept (a newer entry came: its files fetched again when needed). */
  async dropFiles(id) {
    const e = await this.db.get('entries', id);
    for (const f of e?.files ?? []) await this.db.del('files', `${id}/${f.name}`);
  }
  /**
   * An entry's original files: [{ name, data: Uint8Array }] (those kept; those not kept here fetched from
   * the remote source when it has the entry, then kept).
   */
  async files(id0) {
    const id = (await this.db.get('entries', id0)) || resolveObjectId(id0) === id0 ? id0 : resolveObjectId(id0);
    // (an entry not kept here but known to the world, read ahead of the library for a scene (objects/sceneEntries.js,
    // projectLibrary.js fetchEntries): its files by the registry's entry, from where it was read (fetchedSource) until the
    // project's source is set; else none, and the Port city's park shrubs and flower beds stood as bare voxels, WP-PARKS3)
    const e = (await this.db.get('entries', id)) ?? getEntry(id);
    const got = new Map();
    const missing = [];
    for (const f of e?.files ?? []) {
      const data = await this.db.get('files', `${id}/${f.name}`);
      if (data) got.set(f.name, await u8(data));
      else missing.push(f.name);
    }
    const src = this.remote?.has(id) ? this.remote : this.early?.has(id) ? this.early : null;
    if (missing.length && src) for (const f of await this.fetchFiles(id, missing, src)) got.set(f.name, f.data);
    return (e?.files ?? []).filter((f) => got.has(f.name)).map((f) => ({ name: f.name, data: got.get(f.name) }));
  }
  /** Files of an entry fetched from the remote source and kept; the same request at the same time shared. → [{ name, data }] ([] when it fails: said). */
  fetchFiles(id, names, src = this.remote) {
    const key = `${id}\n${names.join('\n')}`;
    if (!this.fetching.has(key)) {
      const p = (async () => {
        let files;
        try {
          files = await src.files(id, names);
        } catch (err) {
          console.warn(`the files of ${id} could not be fetched`, err);
          return [];
        }
        // (kept for the next time; a full browser store still gives them this once)
        await this.putFiles(id, files).catch((err) => console.warn(`the files of ${id} are not kept`, err));
        return files.map((f) => ({ name: f.name, data: f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data) }));
      })().finally(() => this.fetching.delete(key));
      this.fetching.set(key, p);
    }
    return this.fetching.get(key);
  }
  /** Its model read from its files (an Object3D), or null without them. file: one of its files (a LOD level). */
  async model(id, file = null) {
    let files = await this.files(id);
    if (file) files = files.filter((f) => f.name === file);
    return files.length ? parseModel(files) : null;
  }

  /**
   * Import files (a .glb; a .gltf with its .bin and textures; an .obj with its .mtl; an .fbx, .ply, .stl): read, an
   * entry made (thumb(root, entry): its picture, when there is a renderer), kept. Several models
   * among the files: each its own entry, with the files that are not models shared. A .glb a rigged object was
   * exported as (objects/riggedGlb.js): its rig, parts, wind and kind as they were, its moves by keys kept for it.
   * → [{ entry, root }].
   */
  async importFiles(files, { thumb = null, fields = {} } = {}) {
    const F = [];
    for (const f of files) F.push({ name: f.name, data: await u8(f.data ?? f) });
    const isModel = (f) => /\.(glb|gltf|obj|fbx|ply|stl)$/i.test(f.name);
    const models = F.filter(isModel);
    if (!models.length) throw new Error('No .glb, .gltf, .obj, .fbx, .ply or .stl among the files');
    const extra = F.filter((f) => !isModel(f));
    const out = [];
    for (const m of models) {
      const set = [m, ...extra];
      const root = await parseModel(set);
      if (root.userData.pointCloud) throw new Error(`${m.name} is a point cloud (no faces): import it in 📦 Objects › Import, which meshes it`);
      // (a rigged object of ours: its entry's own data from the file's extras)
      const R = /\.glb$/i.test(m.name) && glbEngineExtras(m.data) ? (await import('./riggedGlb.js')).riggedImport(m.data) : null;
      const entry = entryFromModel(root, set, R ? { ...fields, ...R.fields } : fields);
      if (R) entry.parts = entry.parts.map((p, k) => ({ ...p, ...R.part(k) }));
      if (thumb) entry.thumb = await thumb(root, entry);
      await this.putFiles(entry.id, set);
      out.push({ entry: await this.save(entry), root });
      if (R && Object.keys(R.clips).length) {
        const { saveClip } = await import('../rig/beastClips.js');
        for (const c of Object.values(R.clips)) saveClip('entry:' + entry.id, c);
      }
    }
    return out;
  }

  /** Its shape again (after its transform or collision changed in the object editor). */
  reshape(root, entry) {
    const e = normalizeEntry(entry);
    e.shape = computeShape(root, e, meshParts(root)).shape;
    return e;
  }

  /**
   * The whole library as one JSON file (its files inside). A local-only entry (design.localOnly, FEAT-369: its licence
   * forbids redistributing it) is left out unless includeLocal.
   */
  async exportJson({ includeLocal = false } = {}) {
    const entries = (await this.list()).filter((e) => includeLocal || !e.design?.localOnly);
    const files = new Map();
    for (const e of entries) for (const f of await this.files(e.id)) files.set(`${e.id}/${f.name}`, f.data);
    return libraryToJson(entries, files);
  }
  /** A library file read in: its entries kept (one of the same id replaced). → how many. */
  async importJson(json) {
    const { entries, files } = libraryFromJson(json);
    for (const e of entries) {
      for (const f of e.files) if (files.has(`${e.id}/${f.name}`)) await this.db.put('files', `${e.id}/${f.name}`, files.get(`${e.id}/${f.name}`));
      await this.save(e);
    }
    return entries.length;
  }

  /** Make every entry kept known to the world (at start: scenes built after this find them). */
  async loadIntoRegistry() {
    const L = await this.list();
    registerEntries(L);
    return L;
  }

  async thumb(key) {
    return (await this.db.get('thumbs', key)) ?? null;
  }
  async putThumb(key, url) {
    await this.db.put('thumbs', key, url);
  }
}

let shared = null;
/** The browser's library (IndexedDB; in memory where there is none). */
export function modelStore() {
  if (!shared) {
    let backend = null;
    try {
      if (globalThis.indexedDB) backend = idbBackend();
    } catch {
      backend = null;
    }
    shared = new ModelStore(backend ?? memoryBackend());
  }
  return shared;
}
