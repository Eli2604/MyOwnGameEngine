/**
 * The model library as kept in this browser (PLAN2 L): its entries (models/modelLibrary.js), the
 * original files they were read from, and the project models' thumbnails, in IndexedDB (the files
 * are binary, often megabytes: localStorage is too small). A backend is { get, put, del, keys }
 * per store ('entries', 'files', 'thumbs'): IndexedDB in a browser, a Map in node (the tests).
 *
 * Importing reads the files (models/meshTools.js), makes an entry of them (its parts' materials
 * guessed, its shape), keeps both and makes the entry known to the world (registerEntries).
 * The whole library goes out as one JSON file with its files inside (base64) and comes back in.
 */
import { normalizeEntry, registerEntries, unregisterEntry, libraryToJson, libraryFromJson } from '../models/modelLibrary.js';
import { parseModel, entryFromModel, computeShape, meshParts } from '../models/meshTools.js';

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

/** A backend in IndexedDB (database 'fireSim.models'). */
export function idbBackend(idb = globalThis.indexedDB, name = 'fireSim.models') {
  let db = null;
  const open = () =>
    (db ??= new Promise((ok, fail) => {
      const r = idb.open(name, 1);
      r.onupgradeneeded = () => {
        for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    }));
  const run = async (s, mode, f) => {
    const d = await open();
    return new Promise((ok, fail) => {
      const tx = d.transaction(s, mode);
      const q = f(tx.objectStore(s));
      tx.oncomplete = () => ok(q?.result);
      tx.onerror = () => fail(tx.error);
      tx.onabort = () => fail(tx.error);
    });
  };
  return {
    get: (s, k) => run(s, 'readonly', (o) => o.get(k)),
    put: (s, k, v) => run(s, 'readwrite', (o) => void o.put(v, k)),
    del: (s, k) => run(s, 'readwrite', (o) => void o.delete(k)),
    keys: (s) => run(s, 'readonly', (o) => o.getAllKeys()),
  };
}

const u8 = async (d) => (d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : typeof d === 'string' ? new TextEncoder().encode(d) : typeof d?.arrayBuffer === 'function' ? new Uint8Array(await d.arrayBuffer()) : new Uint8Array(d));

export class ModelStore {
  constructor(backend = memoryBackend()) {
    this.db = backend;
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
  async get(id) {
    const e = await this.db.get('entries', id);
    return e ? normalizeEntry(e) : null;
  }
  /** Keep an entry (new, or changed in the object editor) and make it known to the world. */
  async save(entry) {
    const e = normalizeEntry(entry);
    // (what is kept: no decoded cells)
    await this.db.put('entries', e.id, JSON.parse(JSON.stringify(e)));
    registerEntries([e]);
    return e;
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
  /** An entry's original files: [{ name, data: Uint8Array }] (those kept). */
  async files(id) {
    const e = await this.db.get('entries', id);
    const out = [];
    for (const f of e?.files ?? []) {
      const data = await this.db.get('files', `${id}/${f.name}`);
      if (data) out.push({ name: f.name, data: await u8(data) });
    }
    return out;
  }
  /** Its model read from its files (an Object3D), or null without them. */
  async model(id) {
    const files = await this.files(id);
    return files.length ? parseModel(files) : null;
  }

  /**
   * Import files (a .glb; a .gltf with its .bin and textures; an .obj with its .mtl; an .fbx, .ply, .stl): read, an
   * entry made (thumb(root, entry): its picture, when there is a renderer), kept. Several models
   * among the files: each its own entry, with the files that are not models shared.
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
      const entry = entryFromModel(root, set, fields);
      if (thumb) entry.thumb = await thumb(root, entry);
      await this.putFiles(entry.id, set);
      out.push({ entry: await this.save(entry), root });
    }
    return out;
  }

  /** Its shape again (after its transform or collision changed in the object editor). */
  reshape(root, entry) {
    const e = normalizeEntry(entry);
    e.shape = computeShape(root, e, meshParts(root)).shape;
    return e;
  }

  /** The whole library as one JSON file (its files inside). */
  async exportJson() {
    const entries = await this.list();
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
