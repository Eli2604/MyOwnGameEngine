/**
 * A kind's named points that its own code works out (FEAT-200, WP-MODELFILES2): where a model file's hooks put something
 * on a kind whose layout is computed, not written (the frigate's entry port: her hull's lines at the entry's station,
 * vehicles/ship/frigateLayout.js). The kind registers them where its layout lives (vehicles/ship/register.js); a model
 * file names one as `{ "point": "<kind>.<name>" }` (models/fileModel.js). No content here: a table filled by the kinds.
 *
 *   registerKindPoints(kind, fn)   fn() → { <name>: [x, y, z] } (asked each time: the kind keeps its own cache)
 *   kindPoint(kind, name)          → [x, y, z] (a copy), or null (no such kind or point)
 *
 * Pure: no three.js, no DOM.
 */
const KINDS = new Map();

/** A kind's points, worked out by its own code: fn() → { name: [x, y, z] }. */
export function registerKindPoints(kind, fn) {
  KINDS.set(kind, fn);
}

/** One of a kind's points (a copy), or null when the kind or the point is not there. */
export function kindPoint(kind, name) {
  const p = KINDS.get(kind)?.()?.[name];
  return Array.isArray(p) ? p.slice() : null;
}
