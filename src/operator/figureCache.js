import RULES from '../files/rules/figureCache.json' with { type: 'json' };
import { openDb } from '../ui/store.js';
import { codeClosureVersion } from '../files/figureSculpt.js';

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
 *
 * WP-SCULPTCACHE2: the rest of a figure's build kept the same way, by builders named here (defineBuilder): the ICT head at
 * rest on his body (operator/ictHead.js ictRest, 'ict'), the close detail's skin on the digit bones (operator/
 * figureDetail.js fineSkin, 'fine'), the hair grown on the ICT head (operator/hairGroom.js, 'hairIct'), the hair's shells
 * and cards from its worker ('hairW') and the clothes' drapes from theirs (operator/clothFigure.js drapesFor, 'drape').
 * A builder's version is the hash of its modules and everything they import (files/figureSculpt.js codeClosureVersion) and
 * of its own functions and numbers; its entry's key builder | version | the inputs' hash (one entry per inputs). Built on
 * this thread (ict, fine, hairIct): the latest entries of each read before the figure is made (warmRecent, from rig.js
 * sculptParts with the parts' own); from a worker (hairW, drape): read when the job comes (workerCached), the worker only
 * on a miss.
 *
 *   defineBuilder(name, { v, sources, parts })  a builder: its hand-bumped v, its modules (paths under src/), its functions
 *   builderCode(name) → Promise<version | null>  its version (null: its sources cannot be read, a built page: not kept)
 *   cacheSlot(name, inH) → key | null           its entry's key for these inputs, once its version is known (sync)
 *   describe(v) → string                        a value's text for a hash: typed arrays, Maps and Sets as their contents
 *   warmRecent(R) → Promise                     every builder's version worked out; the latest entries of those on this
 *                                               thread (R: how many each) read into memory
 *   readCached(key, inH) → Promise<value|null>  one entry read now (a worker's job: no warming)
 *   workerCached(name, msg, arrays) → Promise<{ key, inH, value } | null>   a worker's job looked up by its whole message
 */
export const FIGURE_CACHE_RULES = { on: RULES.on !== false, maxMB: RULES.maxMB.v, maxEntries: RULES.maxEntries.v, recent: Object.fromEntries(Object.entries(RULES.recent ?? {}).filter(([k]) => k !== '_')) };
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

/* ---- the builders of WP-SCULPTCACHE2 (their code: their modules' closure and their own functions) ---- */
const BUILDERS = new Map();
/** A builder: v bumped by hand, sources its modules (paths under src/: what they import is followed), parts its functions and numbers. */
export function defineBuilder(name, { v = 1, sources = [], parts = [] } = {}) {
  BUILDERS.set(name, { v, sources, parts, p: null, now: null });
}
/** A builder's version (its sources' closure, its parts, its v), or null: its sources cannot be read (a built page). */
export function builderCode(name) {
  const B = BUILDERS.get(name);
  if (!B) return Promise.resolve(null);
  return (B.p ??= (B.sources.length ? codeClosureVersion(B.sources) : Promise.resolve('')).then(
    (c) => (B.now = c == null ? null : builderVersion(name, B.v, [c, ...B.parts])),
    () => null,
  ));
}
/** (tests) a builder's version forgotten: worked out again (its sources re-read: files/figureSculpt.js forgetSources). */
export function forgetBuilderCode(name) {
  const B = BUILDERS.get(name);
  if (B) (B.p = null), (B.now = null);
}
/** A builder's entry key for inputs inH, or null (the cache off, its version not known yet or unknowable). */
export function cacheSlot(name, inH) {
  const v = figureCacheOn() ? BUILDERS.get(name)?.now : null;
  return v && inH ? `${name}|${v}|${inH}` : null;
}
/** A value's text for a hash (JSON, with typed arrays, Maps and Sets as their contents; functions as their source). */
export function describe(v) {
  return JSON.stringify(v, (k, x) => (ArrayBuffer.isView(x) ? [x.constructor.name, Array.from(x)] : x instanceof Map ? ['Map', [...x]] : x instanceof Set ? ['Set', [...x]] : typeof x === 'function' ? String(x) : x));
}

/* ---- the entries warmed (read for the build about to run) ---- */
const MEM = new Map();
// (the entries taken on this page: not read into memory again by warmRecent, their builds are in the page's own caches)
const TAKEN = new Set();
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
/**
 * The latest entries of the builders built on the page's thread read into memory (R: { builder: how many }, the rules'
 * recent): their inputs are known only as they are built, so the ones used last are read, before the figure is made.
 */
export async function warmRecent(R = FIGURE_CACHE_RULES.recent) {
  if (!figureCacheOn()) return;
  const t0 = nowMs();
  // (every builder's version worked out now, the workers' too: their jobs look up their entries at once, cacheSlot)
  const all0 = await Promise.all([...BUILDERS.keys()].map(builderCode)).catch(() => null);
  const names = Object.keys(R ?? {}).filter((n) => R[n] > 0 && BUILDERS.has(n));
  if (!names.length || !all0) return;
  try {
    const V = await Promise.all(names.map(builderCode));
    const d = await db();
    const all = ((await d.all('meta')) ?? []).filter((m) => m?.key);
    const keys = [];
    names.forEach((n, i) => {
      if (!V[i]) return;
      const pre = `${n}|${V[i]}|`;
      keys.push(...all.filter((m) => m.key.startsWith(pre) && !TAKEN.has(m.key)).sort((a, b) => b.used - a.used).slice(0, R[n]).map((m) => m.key));
    });
    loadStat('figureCache', nowMs() - t0);
    await warmFigureCache(keys);
  } catch {
    // (no store: built as before)
  }
}
/** One entry read now (warmed: from memory) whose inputs were inH (its value), or null; its use noted. */
export async function readCached(key, inH) {
  if (!figureCacheOn() || !key) return null;
  if (MEM.has(key)) return takeCached(key, inH);
  const t0 = nowMs();
  let e = null;
  try {
    const d = await db();
    e = await d.get('derived', key);
    if (e) {
      const m = await d.get('meta', key);
      await d.put('meta', key, { ...(m ?? { key, bytes: sizeOf(e) }), key, used: Date.now() });
    }
  } catch {
    e = null;
  }
  FIGURE_CACHE.stats.readMs += nowMs() - t0;
  loadStat('figureCache', nowMs() - t0);
  if (e && e.in === inH) {
    FIGURE_CACHE.stats.hits++;
    TAKEN.add(key);
    return e.value;
  }
  FIGURE_CACHE.stats.misses++;
  return null;
}
/**
 * A worker's job looked up (WP-SCULPTCACHE2): msg is all it is built from (its arrays apart: hashed as bytes), so its hash
 * and the builder's code are the key. → { key, inH, value (null: not kept: send it, then keepCached(key, inH, result)) },
 * or null (the cache off, the code not readable).
 */
export async function workerCached(name, msg, arrays = []) {
  if (!figureCacheOn()) return null;
  const v = await builderCode(name);
  if (!v) return null;
  let inH;
  try {
    inH = inputHash(arrays, describe(msg));
  } catch {
    return null;
  }
  const key = cacheSlot(name, inH);
  return key ? { key, inH, value: await readCached(key, inH) } : null;
}
/** A warmed entry for key whose inputs were inH (its value), or null; taken (once: the arrays are the figure's now). */
export function takeCached(key, inH) {
  if (!figureCacheOn()) return null;
  const e = MEM.get(key);
  MEM.delete(key);
  if (e && e.in === inH) {
    FIGURE_CACHE.stats.hits++;
    TAKEN.add(key);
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
 * WP-SCULPTCACHE2, after the assets (lab.loadStats() later; human.html lab.times.stepsSettled): ict (the ICT head at rest
 * built on his body), fine (the close detail's skin on the digit bones), hairIct (the hair grown on the ICT head), each
 * with its …Kept (taken from this cache instead); hairWKept, drapeKept (a worker's job read from it, not sent).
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
  TAKEN.clear();
}
