import { diskSceneKeys, diskSceneTable, resolveKey, openKey } from '../src/editor/sceneKeys.js';

/**
 * The built-in scenes for the tests, read from their files (public/examples/scenes/: the files are the
 * source, FEAT-205; src/scenarios.js, the table that was in code, is gone): SCENARIOS by their keys (each
 * a scene of its own, its places lifted as zones), the scene helpers (src/editor/sceneKeys.js), and a key
 * (old or new: ?scenario=laundry) resolved or opened over the table.
 */
export { SCENARIO_ALIASES, zoneScene, placeOrigin, surroundingsOf, placeBoxes, cloneScene, WEATHERS } from '../src/editor/sceneKeys.js';
/** The scenes of their own by their keys (the examples' index's order). */
export const SCENE_KEYS = diskSceneKeys();
/** Each built-in scene read from its file. */
export const SCENARIOS = diskSceneTable(SCENE_KEYS);
/** A scenario key (old or new) as { scenario, zone, weather? } (zone: null for the scenario's start). */
export const resolveScenario = (key) => resolveKey(key, SCENARIOS);
/** The scene a scenario key opens (a copy, to edit; an old key: its world at its place). */
export const openScenario = (key) => openKey(key, SCENARIOS);
