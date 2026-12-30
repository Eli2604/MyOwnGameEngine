import RULES from '../files/rules/figureCache.json' with { type: 'json' };
import { openDb } from '../ui/store.js';

/**
 * The figures' build kept in this browser between opens (WP-SCULPTCACHE, FEAT-453; rules: files/rules/figureCache.json).
 * The sculpt's parts come from their baked files (files/figureSculpt.js), but what operator/rig.js works out from them at
 * run time was done again on every open: each skinned part's curvature and thinness (skinA6.js bakeSkin), its skin
 * weights and body regions (rig.js skinWeights), the seaman's bare feet (rig.js bareFeet): seconds of the page's thread
 * while "sculpting…" showed. Those results are kept here (IndexedDB 'fire-figure': typed arrays as they are) and read
 * back on the next open, by human.html, the Rig, the Groups stage and a scene's people alike (they all build through
 * rig.js's loaders).
 *
 * Keys:
 *  - an entry's key: builder | the builder's version | slot (the part and spacing it is of: 'skin:person@0.006');
 *  - the builder's version: a hash of its code (its functions' own source, Function.prototype.toString, and the numbers
 *    it reads: a change to either builds afresh; rig.js changing elsewhere does not) and its constant `v`, bumped by hand
 *    when something it calls changes;
 *  - the inputs: a hash of the arrays it is built from (inputHash), kept in the entry and compared when it is taken: a
 *    part sculpted differently (another body, another sculpt) is never given another's weights.
 * Bounded (RULES.maxMB, maxEntries): the entries used longest ago dropped first, and those of a builder's older version
 * before any.
 *
 *   inputHash(arrays, extra) → string          the inputs' hash (every byte of each typed array)
 *   builderVersion(name, parts) → string       a builder's version (its sources and numbers, its v)
 *   warmFigureCache(keys) → Promise            the entries for these keys read into memory (one read for a set of parts)
 *   takeCached(key, inH) → value | null        one warmed entry, if its inputs are these (taken: once)
 *   keepCached(key, inH, value)                 kept (copied now: the figure turns its arrays afterwards), the cache bounded
 *   FIGURE_CACHE                                switches and counts (hits, misses, kept, evicted, readMs); db: a store (tests)
 */
export const FIGURE_CACHE_RULES = { on: RULES.on !== false, maxMB: RULES.maxMB.v, maxEntries: RULES.maxEntries.v };
export const FIGURE_CACHE = { off: false, db: null, stats: { hits: 0, misses: 0, kept: 0, evicted: 0, readMs: 0, warmed: 0 } };

const DB_NAME = 'fire-figure';
const STORES = ['derived', 'meta'];
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Off: the rules', the page's ?figureCache=0, or nowhere to keep it (node without a store given: the tests give one). */
export function figureCacheOn() {
  if (FIGURE_CACHE.off || !FIGURE_CACHE_RULES.on) return false;
  if (/[?&]figureCache=0/.test(globalThis.location?.search ?? '')) return false;
  return !!FIGURE_CACHE.db || typeof indexedDB !== 'undefined';
}
const db = () => (FIGURE_CACHE.db ? Promise.resolve(FIGURE_CACHE.db) : openDb(DB_NAME, STORES));

/* ---- hashes ---- */
const fnvStep = (h, x) => Math.imul(h ^ x, 0x01000193) >>> 0;
const strHash = (s, h = 0x811c9dc5) => {
  for (let i = 0; i < s.length; i++) h = fnvStep(h, s.charCodeAt(i));
  return h;
};
/** The inputs' hash: every 4 bytes of each typed array (its type and length too), then extra (a string, JSON). Two lanes: 64 bits. */
export function inputHash(arrays, extra = '') {
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (const x of arrays) {
    if (!x) {
      a = fnvStep(a, 0);
      continue;
    }
    a = strHash(x.constructor.name + ':' + x.length, a);
    const n = x.byteLength >> 2, r = x.byteLength & 3;
    const u = (x.byteOffset & 3) === 0 ? new Uint32Array(x.buffer, x.byteOffset, n) : new Uint32Array(new Uint8Array(x.buffer, x.byteOffset, n * 4).slice().buffer);
    for (let i = 0; i < n; i++) {
      const v = u[i];
      a = Math.imul(a ^ v, 0x01000193) >>> 0;
      b = Math.imul(b ^ (v + i), 0x5bd1e995) >>> 0;
    }
    if (r) {
      const t = new Uint8Array(x.buffer, x.byteOffset + n * 4, r);
      for (let i = 0; i < r; i++) a = fnvStep(a, t[i]);
    }
  }
  a = strHash(String(extra), a);
  return a.toString(36) + '.' + b.toString(36);
}
/** A builder's version: its constant v and the hash of its parts (functions: their source; anything else: its JSON). */
export function builderVersion(name, v, parts = []) {
  const text = parts.map((p) => (typeof p === 'function' ? p.toString() : JSON.stringify(p))).join('\n').replace(/\r\n/g, '\n');
  return `${name}.${v}.${strHash(text).toString(36)}`;
}

/* ---- the entries warmed (read for the build about to run) ---- */
const MEM = new Map();
/** The entries for these keys read into memory (missing ones: nothing); their use noted (the least recently used go first). */
export async function warmFigureCache(keys) {
  if (!figureCacheOn() || !keys.length) return;
  const want = keys.filter((k) => !MEM.has(k));
  if (!want.length) return;
  const t0 = nowMs();
  try {
    const d = await db();
    const got = await d.getMany('derived', want);
    const used = [];
    want.forEach((k, i) => {
      if (!got[i]) return;
      MEM.set(k, got[i]);
      used.push(k);
    });
    FIGURE_CACHE.stats.warmed += used.length;
    if (used.length) {
      const M = await d.getMany('meta', used);
      const t = Date.now();
      await d.putMany('meta', used.map((k, i) => [k, { ...(M[i] ?? { key: k, bytes: sizeOf(got[want.indexOf(k)]) }), key: k, used: t }]));
    }
  } catch {
    // (no store: built as before)
  }
  FIGURE_CACHE.stats.readMs += nowMs() - t0;
  loadStat('figureCache', nowMs() - t0);
}
/** A warmed entry for key whose inputs were inH (its value), or null; taken (once: the arrays are the figure's now). */
export function takeCached(key, inH) {
  if (!figureCacheOn()) return null;
  const e = MEM.get(key);
  MEM.delete(key);
  if (e && e.in === inH) {
    FIGURE_CACHE.stats.hits++;
    return e.value;
  }
  FIGURE_CACHE.stats.misses++;
  return null;
}
const sizeOf = (v) => {
  let n = 0;
  const walk = (x) => {
    if (!x || typeof x !== 'object') return;
    if (ArrayBuffer.isView(x)) n += x.byteLength;
    else for (const y of Object.values(x)) walk(y);
  };
  walk(v);
  return n;
};
/** Kept for the next open: a copy taken now (the figure changes its arrays in place afterwards), then the cache bounded. */
export function keepCached(key, inH, value) {
  if (!figureCacheOn()) return Promise.resolve(false);
  let copy;
  try {
    copy = structuredClone({ in: inH, value });
  } catch {
    return Promise.resolve(false);
  }
  const bytes = sizeOf(copy);
  return db()
    .then(async (d) => {
      const ok = await d.put('derived', key, copy);
      if (!ok) return false;
      await d.put('meta', key, { key, bytes, used: Date.now() });
      FIGURE_CACHE.stats.kept++;
      await bound(d);
      return true;
    })
    .catch(() => false);
}
/** The cache kept within its numbers: a builder's older versions dropped first, then the entries used longest ago. */
export async function bound(d, R = FIGURE_CACHE_RULES) {
  const all = ((await d.all('meta')) ?? []).filter((m) => m?.key);
  // (the newest version of each builder: what the latest entry of it was kept under)
  const newest = new Map();
  for (const m of all) {
    const [b, v] = m.key.split('|');
    const n = newest.get(b);
    if (!n || m.used > n.used) newest.set(b, { v, used: m.used });
  }
  const stale = (m) => newest.get(m.key.split('|')[0])?.v !== m.key.split('|')[1];
  const order = all.slice().sort((x, y) => (stale(y) ? 1 : 0) - (stale(x) ? 1 : 0) || x.used - y.used);
  let bytes = all.reduce((s, m) => s + (m.bytes ?? 0), 0), count = all.length;
  const max = R.maxMB * 1024 * 1024;
  for (const m of order) {
    if (bytes <= max && count <= R.maxEntries && !stale(m)) break;
    await d.del('derived', m.key);
    await d.del('meta', m.key);
    bytes -= m.bytes ?? 0;
    count--;
    FIGURE_CACHE.stats.evicted++;
  }
}
/**
 * Where a figure's load spends its time (ms, summed over the page's loads; human.html lab.times.steps, ?loadStats=1):
 * files (the baked parts read and decoded), partCache (parts sculpted live, read back: operator/sculptCache.js), sculpt
 * (parts sculpted: workers or the page), figureCache (this cache read), skinA6 / skinWeights / bareFeet (built: misses),
 * assemble (the rest of putting the assets together), clips (the animation clips baked as they are first played).
 */
export const LOAD_STATS = { ms: {}, n: {} };
export function loadStat(k, ms) {
  LOAD_STATS.ms[k] = (LOAD_STATS.ms[k] ?? 0) + ms;
  LOAD_STATS.n[k] = (LOAD_STATS.n[k] ?? 0) + 1;
}
/** The steps' times (rounded ms) with the cache's counts: for lab.times and a console table. */
export function loadStats() {
  const out = {};
  for (const [k, v] of Object.entries(LOAD_STATS.ms)) out[k] = { ms: Math.round(v), n: LOAD_STATS.n[k] };
  const S = FIGURE_CACHE.stats;
  out.figureCache = { ...(out.figureCache ?? { ms: 0, n: 0 }), hits: S.hits, misses: S.misses, kept: S.kept, evicted: S.evicted };
  return out;
}
/** Forget the warmed entries (tests). */
export function forgetWarm() {
  MEM.clear();
}
