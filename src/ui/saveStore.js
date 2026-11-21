/**
 * The saved games (PLAN3 phase GL), kept in the browser's IndexedDB (database 'fireSim', stores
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
  constructor(db) {
    this.db = db;
  }
  tx(stores, mode = 'readonly') {
    return this.db.transaction(stores, mode);
  }
  async list() {
    const all = await req(this.tx(['saveMeta']).objectStore('saveMeta').getAll());
    return all.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  }
  async get(id) {
    const t = this.tx(['saves', 'saveMeta']);
    const [meta, bytes] = await Promise.all([req(t.objectStore('saveMeta').get(id)), req(t.objectStore('saves').get(id))]);
    return meta ? { meta, bytes } : null;
  }
  async put(id, meta, bytes) {
    const t = this.tx(['saves', 'saveMeta'], 'readwrite');
    t.objectStore('saveMeta').put({ ...meta, id }, id);
    t.objectStore('saves').put(bytes, id);
    await new Promise((ok, no) => {
      t.oncomplete = ok;
      t.onerror = () => no(t.error);
      t.onabort = () => no(t.error ?? new Error('aborted'));
    });
  }
  async remove(id) {
    const t = this.tx(['saves', 'saveMeta'], 'readwrite');
    t.objectStore('saveMeta').delete(id);
    t.objectStore('saves').delete(id);
    await new Promise((ok) => (t.oncomplete = ok));
  }
}

let opened = null;
/** The store: IndexedDB if there is one, else in memory. */
export function openSaveStore(idb = globalThis.indexedDB) {
  if (opened) return opened;
  if (!idb) return (opened = Promise.resolve(new MemoryStore()));
  opened = new Promise((ok) => {
    let r;
    try {
      r = idb.open('fireSim', 1);
    } catch {
      return ok(new MemoryStore());
    }
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves');
      if (!db.objectStoreNames.contains('saveMeta')) db.createObjectStore('saveMeta');
    };
    r.onsuccess = () => ok(new IdbStore(r.result));
    r.onerror = () => ok(new MemoryStore());
    r.onblocked = () => ok(new MemoryStore());
  });
  return opened;
}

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
