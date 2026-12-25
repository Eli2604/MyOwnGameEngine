import { openDb } from '../ui/store.js';
import { partCodeVersion } from '../files/figureSculpt.js';

/**
 * The figures' sculpted parts kept in this browser (IndexedDB 'fire-sculpt'), so a part sculpted live (one with no
 * baked file of the current code, files/figureSculpt.js; ?sculptLive=1) is not sculpted again on the next visit
 * (operator/rig.js sculptParts: a part@spacing asked for is read from here first; what is sculpted is put here).
 * Keyed per part by the code that part is sculpted by (files/figureSculpt.js partCodeVersion: operator/sculpt.js; the
 * faces' also faceRig.js and faceTeeth.js, as served; WP-RIGFAST): a change to the face's rig sculpts the faces afresh,
 * not the body, the kit and the carbine. Where the sources cannot be read (a built page: one bundle), nothing is kept
 * (a stale body is worse than a slow one; that page reads the baked files). ?sculptCache=0: none.
 *
 *   cachedParts(keys) → [data | null]     (keys: 'name@spacing')
 *   keepPart(key, data)                   (a structured copy, taken at once: the caller may change it after)
 *   sculptVersion(key) → Promise<v|null>  the version a part is kept under
 */
const off = () => typeof indexedDB === 'undefined' || typeof fetch === 'undefined' || /[?&]sculptCache=0/.test(globalThis.location?.search ?? '');
const nameOf = (key) => String(key).split('@')[0];

/** A part's version (the hash of the code it is sculpted by), or null: not kept. */
export function sculptVersion(key) {
  if (off()) return Promise.resolve(null);
  return partCodeVersion(nameOf(key)).catch(() => null);
}
const db = () => openDb('fire-sculpt', ['parts']);

let SWEPT = false;
/** The parts kept from other code dropped (once a page). */
function sweep() {
  if (SWEPT) return;
  SWEPT = true;
  db()
    .then(async (d) => {
      for (const k of (await d.keys?.('parts')) ?? []) {
        const [v, key] = String(k).split('|');
        const now = key ? await sculptVersion(key) : null;
        if (now && v !== now) await d.del?.('parts', k);
      }
    })
    .catch(() => {});
}

/** The parts kept for these keys ('name@spacing'), each its data or null. */
export async function cachedParts(keys) {
  if (off() || !keys.length) return keys.map(() => null);
  const vs = await Promise.all(keys.map(sculptVersion));
  if (vs.every((v) => !v)) return keys.map(() => null);
  sweep();
  try {
    const d = await db();
    const ks = keys.map((k, i) => (vs[i] ? vs[i] + '|' + k : null));
    const got = await d.getMany('parts', ks.filter(Boolean));
    let j = 0;
    return ks.map((k) => (k ? got[j++] ?? null : null));
  } catch {
    return keys.map(() => null);
  }
}

/** A part sculpted, kept (copied now: the figure turns its arrays in place afterwards). */
export function keepPart(key, data) {
  if (off()) return;
  let copy;
  try {
    copy = structuredClone(data);
  } catch {
    return;
  }
  sculptVersion(key).then(async (v) => {
    if (!v) return;
    try {
      await (await db()).put('parts', v + '|' + key, copy);
    } catch {
      // (a full disk, a private window: sculpted again next time)
    }
  });
}
