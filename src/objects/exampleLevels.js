/**
 * The library objects' levels of detail, defined up front (FEAT-199, PLAN3 GS): per example object (by id) its
 * levels' recipes (objects/lod.js normalizeLodSpec: method, params, from, drop, materials) and the screen sizes
 * where they take over. scripts/codeObjects.mjs makes them (objects/library.js saveLod) and writes their files
 * (lod1.glb, …) beside object.glb; --check checks them. An object not listed has no levels yet: each one's files
 * are kept in the repository, so objects are listed a few at a time (DEFAULT_LEVELS: what any of them would get).
 */

/** What an object listed without its own recipes gets: half, then a quarter of that with its bits dropped, then cards. */
export const DEFAULT_LEVELS = {
  thresholds: [90, 30, 8],
  levels: [
    { method: 'decimate', params: { ratio: 0.4 } },
    { method: 'decimate', params: { ratio: 0.3 }, from: 1, drop: 0.02, materials: 4 },
    { method: 'billboard', params: { planes: 2 }, from: 0, materials: 2 },
  ],
};

/**
 * The objects with levels: id → { thresholds, levels } (true: DEFAULT_LEVELS). Measured 2026-12-16: DEFAULT_LEVELS
 * for all 285 example objects would add about 33 MB of files to the 74 MB of their full meshes (the giant spider
 * 2.0 MB, the motorcycle 1.7 MB, the church and office block 1.2 MB each); so a few first, the trees' cards and a house.
 */
export const EXAMPLE_LEVELS = {
  'example-tree-oak': true,
  'example-tree-poplar': true,
  // (a house: no cards (its walls are seen from the side); its small bits dropped, its materials merged, far)
  // (worn on the head at every distance, FEAT-198: far off, the figure rung, a third of its faces in one material,
  // operator/kitGear.js its far level)
  'example-hat': { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 }, materials: 1 }] },
  'example-cap': { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 }, materials: 1 }] },
  'example-nasal-helm': { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 }, materials: 1 }] },
  'example-village-house': {
    thresholds: [80, 20],
    levels: [
      { method: 'decimate', params: { ratio: 0.4 } },
      { method: 'decimate', params: { ratio: 0.3 }, from: 1, drop: 0.03, materials: 3 },
    ],
  },
};

/** An example object's levels ({ thresholds, levels }), or null. */
export function exampleLevelsOf(id) {
  const L = EXAMPLE_LEVELS[id];
  if (!L) return null;
  return L === true ? DEFAULT_LEVELS : L;
}
