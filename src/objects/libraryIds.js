/**
 * The 📦 Objects library's ids (PLAN3 HC): an object's id is its path under public/library/objects/, its
 * folders by kind (vehicles/road/suv, kit/headgear/hat, nature/trees/oak; two deep at most). The layout
 * (public/library/layout.json, the one source: scripts/libraryLayout.mjs moves the folders by it and
 * writes objects/libraryAliases.js from it) keeps each old id (the flat example-<thing> ones, a user's
 * camel-mn0xsf) and the id it has now, so a saved scene, a rig file or a browser's 📦 library that still
 * names an old one finds it:
 *
 *   resolveObjectId(id)      → its id now (an old one through the layout; any other as it is), its variant cut off
 *   objectVariant(id)        → the look of a shared figure it names, or null: '<id>#<variant>', or an old id the
 *                              layout points so ('example-dog-husky' → creatures/animals/dog-shepherd#husky)
 *   libraryId(name)          → the id of a library object named in code by its plain name ('hat', 'plateArms',
 *                              'tree-oak', 'dog-husky': the example-<name> it was), else by its id; one the
 *                              layout does not know yet: example-<name> (the next run of the script places it)
 *   oldIdsOf(id)             → the old ids that name it ([] none)
 *   renameObjectIds(value)   → the value (a scene file, a rig file, an entry) with every string that is an
 *                              old id put as its id now (a copy; the value itself when nothing was old)
 *   objectFolder(id)         → its folder ('vehicles/road'; '' at the top)
 *   folderLabel(folder)      → its heading ('Vehicles › Road'), from the layout's names
 */
import { LIBRARY_ALIASES, LIBRARY_FOLDERS } from './libraryAliases.js';

export { LIBRARY_ALIASES, LIBRARY_FOLDERS };

const ALIAS = new Map(Object.entries(LIBRARY_ALIASES));
/** '<id>#<variant>': one look of an object whose figure has several (FEAT-200, PLAN3 GY: an old copy of a breed or
 * a species, deleted for the shape it shared, names the figure it is now and its variant there). */
const VARIANT = '#';
const baseOf = (s) => (s.includes(VARIANT) ? s.slice(0, s.indexOf(VARIANT)) : s);
const BY_NEW = new Map();
for (const [o, n0] of ALIAS) {
  const n = baseOf(n0);
  (BY_NEW.get(n) ?? BY_NEW.set(n, []).get(n)).push(o);
}
/** The prefix the flat library's ids had (only here: code names objects by plain name or by path). */
const OLD = 'example-';

/** An object's id now: an old id through the layout, any other as it is. */
export function resolveObjectId(id) {
  return typeof id === 'string' ? baseOf(ALIAS.get(id) ?? id) : id;
}

/** The look (a breed, a species of a shared figure) an id names: '<id>#<variant>', or an old id the layout points so; else null. */
export function objectVariant(id) {
  if (typeof id !== 'string') return null;
  const s = ALIAS.get(id) ?? id;
  const k = s.indexOf(VARIANT);
  return k < 0 ? null : s.slice(k + 1) || null;
}

/** The id of a library object named by its plain name (or its old id, or its id). */
export function libraryId(name) {
  const s = String(name ?? '');
  if (ALIAS.has(s)) return ALIAS.get(s);
  if (BY_NEW.has(s) || s.includes('/')) return s;
  return ALIAS.get(OLD + s) ?? OLD + s;
}

/** The old ids that name an object ([] none). */
export const oldIdsOf = (id) => BY_NEW.get(id)?.slice() ?? [];

/** Is it an old id (one the layout moved)? */
export const isOldObjectId = (id) => typeof id === 'string' && ALIAS.has(id);

/** A value with every string that is an old id put as its id now (a copy where one was; the value itself if none). */
export function renameObjectIds(v) {
  if (typeof v === 'string') return ALIAS.get(v) ?? v;
  if (Array.isArray(v)) {
    let changed = false;
    const out = v.map((x) => {
      const y = renameObjectIds(x);
      if (y !== x) changed = true;
      return y;
    });
    return changed ? out : v;
  }
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    let changed = false;
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      const y = renameObjectIds(x);
      if (y !== x) changed = true;
      out[k] = y;
    }
    return changed ? out : v;
  }
  return v;
}

/** An object's folder ('vehicles/road'; '' when it is at the top). */
export function objectFolder(id) {
  const s = resolveObjectId(String(id ?? ''));
  const k = s.lastIndexOf('/');
  return k < 0 ? '' : s.slice(0, k);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ');
/** A folder's heading: its names in the layout, joined ('Vehicles › Road'). */
export function folderLabel(folder) {
  const parts = String(folder ?? '').split('/').filter(Boolean);
  return parts.map((_, i) => LIBRARY_FOLDERS[parts.slice(0, i + 1).join('/')] ?? cap(parts[i])).join(' › ');
}

/** The URL path of an object's folder or file (each segment encoded, the slashes kept). */
export const objectPath = (id) => baseOf(String(id)).split('/').map(encodeURIComponent).join('/');
