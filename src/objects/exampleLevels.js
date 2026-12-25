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

/** A solid object's (a building, a vehicle, a weapon, an animal…): no cards (it is seen from every side), its small bits
 * dropped and its materials merged at the far level. */
export const SOLID_LEVELS = {
  thresholds: [80, 20],
  levels: [
    { method: 'decimate', params: { ratio: 0.4 } },
    { method: 'decimate', params: { ratio: 0.3 }, from: 1, drop: 0.03, materials: 3 },
  ],
};

/** The tags whose objects end in cards (DEFAULT_LEVELS): trees and plants, whose crowns read as cards far off. */
const CARD_TAGS = new Set(['tree', 'nature', 'hedge', 'grass', 'tuft', 'flowers', 'flowerbed', 'shrub', 'fern', 'mushroom', 'fungus']);

/**
 * Every example object has levels (the user's choice, 2026-12-17: all of them kept in the repository, about 33 MB
 * measured on 2026-12-16 over the 74 MB of their full meshes): its own recipes when listed here (false: none), else
 * DEFAULT_LEVELS for trees and plants (by its tags) and SOLID_LEVELS for the rest.
 */
export const EXAMPLE_LEVELS = {
  // (worn on the head at every distance, FEAT-198: far off, the figure rung, a third of its faces in one material,
  // operator/kitGear.js its far level)
  'kit/headgear/hat': { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 }, materials: 1 }] },
  'kit/headgear/tricorne': { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 }, materials: 1 }] },
  'kit/headgear/cap': { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 }, materials: 1 }] },
  'kit/headgear/nasal-helm': { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 }, materials: 1 }] },
  // (its rotors turn, its blades hide in their blur, its doors slide and its boom breaks off at every distance: its
  // far level keeps its pieces, render/heliMesh.js)
  'vehicles/air/helicopter-detailed': { thresholds: [80, 20], levels: [{ method: 'decimate', params: { ratio: 0.4 } }, { method: 'decimate', params: { ratio: 0.3 }, from: 1, drop: 0.03 }] },
};

/** An example object's levels ({ thresholds, levels }), or null. */
export function exampleLevelsOf(id, entry = null) {
  const L = EXAMPLE_LEVELS[id];
  if (L === false) return null;
  if (L && L !== true) return L;
  if (L === true) return DEFAULT_LEVELS;
  return (entry?.tags ?? []).some((t) => CARD_TAGS.has(t)) ? DEFAULT_LEVELS : SOLID_LEVELS;
}
