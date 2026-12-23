import { openDb } from '../ui/store.js';

/**
 * The figures' sculpted parts kept in this browser (IndexedDB 'fire-sculpt'), so the Rig, a scene's people, the bare
 * body under his clothes are not sculpted again on every visit (operator/rig.js sculptParts: a part@spacing asked for
 * is read from here first; what is sculpted is put here). Keyed by the sculpt's own code (a hash of operator/sculpt.js,
 * operator/faceRig.js and operator/faceTeeth.js as served): change the sculpt and every part is sculpted afresh. Where the sources cannot be
 * read (a built page: one bundle), nothing is kept (a stale body is worse than a slow one). ?sculptCache=0: none.
 *
 *   cachedParts(keys) → [data | null]     (keys: 'name@spacing')
 *   keepPart(key, data)                   (a structured copy, taken at once: the caller may change it after)
 */
const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};
const off = () => typeof indexedDB === 'undefined' || typeof fetch === 'undefined' || /[?&]sculptCache=0/.test(globalThis.location?.search ?? '');

let VER = null;
/** The sculpt's version (its sources' hash), or null: not kept. */
export function sculptVersion() {
  if (off()) return Promise.resolve(null);
  return (VER ??= (async () => {
    try {
      const texts = await Promise.all(
        ['./sculpt.js', './faceRig.js', './faceTeeth.js'].map(async (p) => {
          const r = await fetch(new URL(p, import.meta.url));
          const t = r.ok ? await r.text() : '';
          // (a page's own HTML, a built bundle's 404: not the source)
          if (!t || /^\s*</.test(t) || !/export\s/.test(t)) throw new Error('no source');
          return t;
        }),
      );
      const v = fnv(texts.join('\n'));
      // (the parts of the sculpt's earlier versions dropped)
      db()
        .then(async (d) => {
          for (const k of (await d.keys?.('parts')) ?? []) if (!String(k).startsWith(v + '|')) await d.del?.('parts', k);
        })
        .catch(() => {});
      return v;
    } catch {
      return null;
    }
  })());
}
const db = () => openDb('fire-sculpt', ['parts']);

/** The parts kept for these keys ('name@spacing'), each its data or null. */
export async function cachedParts(keys) {
  const v = await sculptVersion();
  if (!v || !keys.length) return keys.map(() => null);
  try {
    const d = await db();
    return await d.getMany('parts', keys.map((k) => v + '|' + k));
  } catch {
    return keys.map(() => null);
  }
}

/** A part sculpted, kept (copied now: the figure turns its arrays in place afterwards). */
export function keepPart(key, data) {
  if (!VER || off()) return;
  let copy;
  try {
    copy = structuredClone(data);
  } catch {
    return;
  }
  VER.then(async (v) => {
    if (!v) return;
    try {
      await (await db()).put('parts', v + '|' + key, copy);
    } catch {
      // (a full disk, a private window: sculpted again next time)
    }
  });
}
