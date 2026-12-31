/**
 * The browser's storage: one way into IndexedDB (PLAN3 EH; were 5 openers, each its own: the saved
 * games' and the scene versions' (ui/saveStore.js openKvStore), the model library's
 * (objects/modelStore.js), the bakes kept (editor/fileMenu.js), the PBR texture cache (render/pbr.js)).
 *
 *   openDb(name, stores, { idb, version, onFull }) → a promise of a Db, never rejected:
 *     - versioned stores: opened at the version it has (or `version`), its object stores made when it
 *       is first opened, and a store a newer page asks for that is not there yet added by opening the
 *       next version (no store is lost);
 *     - private mode, a browser that refuses it, a blocked upgrade, no IndexedDB at all (node): a Db in
 *       memory for the page's life (`db.memory`), the same calls;
 *     - quota: a write that does not fit (QuotaExceededError) resolves false (`db.full` set, onFull
 *       told once) instead of failing the caller; other errors reject.
 *   db.get(store, key), db.getMany(store, keys), db.all(store), db.keys(store),
 *   db.put(store, key, value) → true | false (full), db.putMany(store, [[key, value]]), db.del(store, key),
 *   db.tx(stores, mode) (the raw transaction, for a store's own batch: ui/saveStore.js), db.raw (IDBDatabase)
 *
 *   prefs: get(key, dflt), set(key, v), json(key, dflt), setJson(key, v), del(key): localStorage, never
 *   throwing (no storage: for this page only).
 */
const opened = new Map(); // name → promise of Db

const isQuota = (e) => !!e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(e.message ?? ''));
const req = (r) =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const done = (t) =>
  new Promise((ok, no) => {
    t.oncomplete = () => ok(true);
    t.onerror = () => no(t.error);
    t.onabort = () => no(t.error ?? new Error('aborted'));
  });

/** A store kept in memory (no IndexedDB): the same calls. */
export class MemoryDb {
  constructor(name, stores) {
    this.name = name;
    this.memory = true;
    this.full = false;
    this.S = new Map(stores.map((s) => [s, new Map()]));
  }
  of(s) {
    if (!this.S.has(s)) this.S.set(s, new Map());
    return this.S.get(s);
  }
  async get(s, k) {
    return this.of(s).get(k) ?? null;
  }
  async getMany(s, keys) {
    return keys.map((k) => this.of(s).get(k) ?? null);
  }
  async all(s) {
    return [...this.of(s).values()];
  }
  async keys(s) {
    return [...this.of(s).keys()];
  }
  async put(s, k, v) {
    this.of(s).set(k, v);
    return true;
  }
  async putMany(s, entries) {
    for (const [k, v] of entries) this.of(s).set(k, v);
    return true;
  }
  async del(s, k) {
    this.of(s).delete(k);
  }
  close() {}
}

/** An open IndexedDB database. */
export class IdbDb {
  constructor(raw, name, { onFull = null } = {}) {
    this.raw = raw;
    this.name = name;
    this.memory = false;
    this.full = false;
    this.onFull = onFull;
  }
  tx(stores, mode = 'readonly') {
    return this.raw.transaction(stores, mode);
  }
  async get(s, k) {
    return (await req(this.tx([s]).objectStore(s).get(k))) ?? null;
  }
  async getMany(s, keys) {
    const st = this.tx([s]).objectStore(s);
    return Promise.all(keys.map((k) => req(st.get(k)).then((v) => v ?? null, () => null)));
  }
  all(s) {
    return req(this.tx([s]).objectStore(s).getAll());
  }
  keys(s) {
    return req(this.tx([s]).objectStore(s).getAllKeys());
  }
  put(s, k, v) {
    return this.putMany(s, [[k, v]]);
  }
  /** Written in one transaction: true, or false when the browser's quota is full (told once). */
  async putMany(s, entries) {
    try {
      const t = this.tx([s], 'readwrite');
      const st = t.objectStore(s);
      for (const [k, v] of entries) st.put(v, k);
      await done(t);
      return true;
    } catch (e) {
      if (!isQuota(e)) throw e;
      if (!this.full) {
        this.full = true;
        (this.onFull ?? ((db) => console.warn(`browser storage full: ${db.name} not kept`)))(this, e);
      }
      return false;
    }
  }
  async del(s, k) {
    const t = this.tx([s], 'readwrite');
    t.objectStore(s).delete(k);
    await done(t);
  }
  close() {
    this.raw.close?.();
  }
}

/** One open (a version), its missing stores made; null on any failure. */
function openRaw(idb, name, stores, version) {
  return new Promise((ok) => {
    let r;
    try {
      r = version ? idb.open(name, version) : idb.open(name);
    } catch {
      return ok(null);
    }
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of stores) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ok(null);
    r.onblocked = () => ok(null);
  });
}

/** A database with these stores (see the top). Opened once a page per name. */
export function openDb(name, stores, { idb = globalThis.indexedDB, version = null, onFull = null, fresh = false } = {}) {
  if (!fresh && opened.has(name)) return opened.get(name);
  const p = (async () => {
    if (!idb) return new MemoryDb(name, stores);
    let raw = await openRaw(idb, name, stores, version);
    // (an older database without a store asked for now, or a newer one: the next version adds it)
    if (raw && !stores.every((s) => raw.objectStoreNames.contains(s))) {
      const v = (raw.version ?? version ?? 1) + 1;
      raw.close?.();
      raw = await openRaw(idb, name, stores, v);
    }
    return raw ? new IdbDb(raw, name, { onFull }) : new MemoryDb(name, stores);
  })();
  if (!fresh) opened.set(name, p);
  return p;
}

/** localStorage, never throwing. */
export const prefs = {
  get(k, dflt = null) {
    try {
      return globalThis.localStorage?.getItem(k) ?? dflt;
    } catch {
      return dflt;
    }
  },
  set(k, v) {
    try {
      globalThis.localStorage?.setItem(k, String(v));
      return true;
    } catch {
      return false; // (no storage, or full: for this page only)
    }
  },
  json(k, dflt = null) {
    try {
      const v = globalThis.localStorage?.getItem(k);
      return v == null ? dflt : JSON.parse(v);
    } catch {
      return dflt;
    }
  },
  setJson(k, v) {
    return prefs.set(k, JSON.stringify(v));
  },
  del(k) {
    try {
      globalThis.localStorage?.removeItem(k);
    } catch {
      // (no storage)
    }
  },
};
