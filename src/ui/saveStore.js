/**
 * The saved games (PLAN3 phase BU), kept in the browser's IndexedDB (database 'fireSim', stores
 * 'saves': the snapshots, and 'saveMeta': each slot's description, so the list is read without
 * the snapshots). Without IndexedDB (Node, a private window that refuses it) in memory, for the
 * session.
 *
 * Slots: 'quick' (F5 / F9), 'auto' (on leaving a place), 's1'..'s8' (the menu's).
 *   openSaveStore() → Promise<store>; store.list() → [meta...] newest first; store.get(id) →
 *   { meta, bytes } | null; store.put(id, meta, bytes); store.remove(id)
 */
export const SLOTS = ['quick', 'auto', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];

export class MemoryStore {
  constructor() {
    this.meta = new Map();
    this.data = new Map();
  }
  async list() {
    return [...this.meta.values()].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  }
  async get(id) {
    return this.meta.has(id) ? { meta: this.meta.get(id), bytes: this.data.get(id) } : null;
  }
  async put(id, meta, bytes) {
    this.meta.set(id, { ...meta, id });
    this.data.set(id, bytes);
  }
  async remove(id) {
    this.meta.delete(id);
    this.data.delete(id);
  }
}

const req = (r) =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

export class IdbStore {
  constructor(db, data = 'saves', meta = 'saveMeta') {
    this.db = db;
    this.D = data;
    this.M = meta;
  }
  tx(stores, mode = 'readonly') {
    return this.db.transaction(stores, mode);
  }
  /**
   * The descriptions: from their copy in localStorage when there is one (the menu opens at once;
   * a first IndexedDB read on a loaded machine has taken half a minute), else from IndexedDB.
   */
  async list() {
    const ix = this.index();
    const all = ix ? Object.values(ix) : await req(this.tx([this.M]).objectStore(this.M).getAll());
    if (!ix) this.index(Object.fromEntries(all.map((m) => [m.id, m])));
    return all.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  }
  /** The descriptions' copy in localStorage: read (no argument), or written. */
  index(v) {
    const K = `fireSim.index.${this.M}`;
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem(K) ?? 'null');
      localStorage.setItem(K, JSON.stringify(v));
    } catch {
      return null;
    }
  }
  async get(id) {
    const t = this.tx([this.D, this.M]);
    const [meta, bytes] = await Promise.all([req(t.objectStore(this.M).get(id)), req(t.objectStore(this.D).get(id))]);
    return meta ? { meta, bytes } : null;
  }
  async put(id, meta, bytes) {
    const t = this.tx([this.D, this.M], 'readwrite');
    t.objectStore(this.M).put({ ...meta, id }, id);
    t.objectStore(this.D).put(bytes, id);
    await new Promise((ok, no) => {
      t.oncomplete = ok;
      t.onerror = () => no(t.error);
      t.onabort = () => no(t.error ?? new Error('aborted'));
    });
    // (the menu's copy once it is kept)
    const ix = this.index();
    if (ix) this.index({ ...ix, [id]: { ...meta, id } });
  }
  async remove(id) {
    const t = this.tx([this.D, this.M], 'readwrite');
    t.objectStore(this.M).delete(id);
    t.objectStore(this.D).delete(id);
    const ix = this.index();
    if (ix) {
      delete ix[id];
      this.index(ix);
    }
    await new Promise((ok) => (t.oncomplete = ok));
  }
}

const opened = new Map();
/**
 * A store of records with a description each, in an IndexedDB database of its own (its data and
 * its descriptions apart), or in memory without one. The saved games' (database 'fireSim'), the
 * scene versions' (editor/versions.js: 'fireSimVersions').
 */
export function openKvStore(dbName, data, meta, idb = globalThis.indexedDB) {
  if (opened.has(dbName)) return opened.get(dbName);
  const p = !idb
    ? Promise.resolve(new MemoryStore())
    : new Promise((ok) => {
        let r;
        try {
          r = idb.open(dbName, 1);
        } catch {
          return ok(new MemoryStore());
        }
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains(data)) db.createObjectStore(data);
          if (!db.objectStoreNames.contains(meta)) db.createObjectStore(meta);
        };
        r.onsuccess = () => ok(new IdbStore(r.result, data, meta));
        r.onerror = () => ok(new MemoryStore());
        r.onblocked = () => ok(new MemoryStore());
      });
  opened.set(dbName, p);
  return p;
}
/** The saved games' store: IndexedDB if there is one, else in memory. */
export const openSaveStore = (idb = globalThis.indexedDB) => openKvStore('fireSim', 'saves', 'saveMeta', idb);

/** A slot's name in the menu. */
export function slotLabel(id, t = (k) => k) {
  if (id === 'quick') return t('save.quick');
  if (id === 'auto') return t('save.auto');
  return t('save.slot', { n: id.slice(1) });
}

/** A saved game's time in the world as mm:ss (or h:mm:ss). */
export function gameTime(s) {
  s = Math.max(0, Math.floor(s ?? 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (v) => String(v).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(x)}` : `${m}:${p(x)}`;
}
