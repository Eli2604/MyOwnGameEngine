import { defaultWeather } from './sim/weather.js';
import { liftPlaces } from './models/composite.js';
import { resolveKey, openKey, WEATHERS, diskScene } from './editor/sceneKeys.js';

/**
 * Scene description format (also used for JSON import/export):
 * {
 *   name, description,
 *   world:   { size: [x, y, z] metres, h: voxel size m, ground: material },
 *   weather: { ambient, humidity, windSpeed, windDir, rain, fog },
 *   timeScale, view: { mode, camera: [x,y,z] offset from centre },
 *   objects: [{ type, params, x, z, y?, rotation, ignite }]
 * }
 *
 * A scene can instead be split into zones (a ship's flight deck and the decks
 * below): { zones: { name: { name, world, view, objects } }, startZone }. Only
 * the zone you are in is built and simulated; the others are built the first
 * time you go there (a hatch or ladder, E) and are frozen while you are away.
 *
 * A world of places (places: true): zones side by side by their `origin`, each with a
 * `label`. Zoomed out each place shows as a labelled box (render/places.js), close up its
 * scenery; a click on its box makes it the simulated one, and so does the camera coming close
 * (in Play, not walking or flying) to a neighbour: a place of the same `group` as the one you are
 * in. A place inside or under another (below deck, the catacombs) has no origin but a schematic
 * `box` [x, y, z] (only for the overview). A zone may bring its own timeScale and weather (or
 * share another's: weatherOf), and say where it is (exposure: sim/weather.js).
 */
const w = (o = {}) => ({ ...defaultWeather(), ...o });

// The scene helpers, the old keys' table and the named weathers are the editor's now (src/editor/sceneKeys.js,
// src/data/weathers.json: PLAN3 HE): the page opens the scene files.
export { SCENARIO_ALIASES, zoneScene, placeOrigin, surroundingsOf, placeBoxes, cloneScene, WEATHERS } from './editor/sceneKeys.js';
/** A scenario key (old or new) over this table as { scenario, zone, weather? } (zone: null for the scenario's start). */
export const resolveScenario = (key) => resolveKey(key, SCENARIOS);
/** The scene a scenario key opens from this table (a copy, to edit); the page opens it from its file (editor/sceneKeys.js openScene). */
export const openScenario = (key) => openKey(key, SCENARIOS);

/**
 * The lake house's own weathers (src/data/weathers.json): a mild, sunny early-autumn afternoon; LAKESIDE_WINTER its
 * cold snap (the lake frozen over: ?scenario=winterTea); its rain; the camp at night; the river at dawn.
 */
export const { LAKESIDE_AUTUMN, LAKESIDE_WINTER, LAKESIDE_RAIN, CAMP_NIGHT, RIVER_DAWN } = WEATHERS;

/**
 * The built-in scenes by their keys, in the showcase's order within a section (scripts/scenes.mjs writes the
 * examples' index in it). Each is its file (public/examples/scenes/<key>/<key>.scene.json): the files are the
 * source (PLAN3 HE (d), FEAT-205). The scenes were once written here and by the place builders (the Fantasy world,
 * the Port city, the camp island, the intro's, the office raid's and the spell hall's worlds, …); compared with
 * their files before they were deleted (scripts/scenesOut/cmpSceneFiles.mjs: the same data, the same worlds).
 * Node only (the tests, the scripts); the page opens the files itself (editor/sceneKeys.js openScene).
 */
export const SCENE_KEYS = [
  'fantasy', 'portCity', 'carrier', 'squadRange', 'surveilPost', 'diverBubbles', 'carMirrors', 'squadClash',
  'armourRange', 'ricochet', 'winterMorning', 'hailstorm', 'tankDuel', 'actsYard', 'furnishedHouse', 'rescueTeam',
  'heliTreeFall', 'gravityLab', 'timeLab', 'skyValley', 'windowEntry', 'windowEntryNight', 'glassGallery',
  'rainyYard', 'orchard', 'forestFloor', 'k9', 'wildlife', 'pasture', 'beeMeadow', 'waterWorks', 'aviary', 'oldWood',
  'wolfValley', 'petYard', 'reef', 'seaSpray', 'shakeLand', 'shakeSea', 'dunes', 'terrainWater', 'seaBattle',
  'secureVehicle', 'spiderForest', 'apeGlade', 'riverBank', 'kraken', 'krakenStorm', 'submarine', 'suvTrack',
  'winterPass', 'motocross', 'ambushValley', 'battleFormations', 'arena', 'dojo', 'fightYard', 'martialYard',
  'wallCourse', 'faceGallery', 'bodyParade', 'wineInFace', 'armoury', 'dragonSiege', 'impactLab', 'fairground',
  'clothMarket', 'catacombAltar', 'cenote', 'droneCamp', 'rigTest', 'smithyplace', 'heliBattle', 'intro',
  'officeMovie', 'spellHall', 'feast',
];

/** Each built-in scene read from its file, its places in objects lifted as zones (models/composite.js). */
export const SCENARIOS = Object.fromEntries(SCENE_KEYS.map((k) => [k, liftPlaces(diskScene(k))]));

/** Camera spots for the feast (?scenario=feast&cam=…&look=…, its frame). */
export const FEAST_SHOTS = {
  hall: { cam: [3.0, 4.2, 9.8], look: [11.5, 1.5, 5.4] },
  jester: { cam: [9.6, 1.9, 8.9], look: [6.9, 1.6, 6.6] },
  king: { cam: [9.4, 2.0, 6.6], look: [13.4, 1.8, 6.6] },
  fireplace: { cam: [7.5, 2.2, 8.4], look: [2.4, 1.2, 6.6] },
  roof: { cam: [8.5, 1.8, 5.2], look: [8, 7.5, 6.6] },
};

/**
 * The crag that was a scene of its own (PLAN3 DP: three faces of natural rock on a meadow, a climber on
 * each): ?scenario=crag is now the climbing gym in the Port city (PLAN3 DR, SCENARIO_ALIASES); the
 * natural rock and its climbers kept as data (the climbing tests' faces: test/overhang.test.js).
 */
export const CRAG_ROCKS = {
  name: 'Crag: rock climbing (a cliff, a slab, an overhang)',
  description: 'Three faces of natural rock side by side on a meadow: a vertical cliff (medium holds), a slab leaning back (easy) and an overhang (hard), each with an arête, a corner with a crack up it, a bulge or a roof and a ledge, the holds the rock’s own. A climber on each reads his wall from its foot and plans his route (🧗 Routes shows it, and ghosts of him along it), climbs it as a climber does (his weight over before each reach, his grip shaped to the hold, his feet on their edges, backsteps, drop knees, heel hooks and flags, a deadpoint where a hold is out of reach, a rest to shake out where he tires), rests on top and abseils down again: watch his hands and feet on the holds, his hips out on the slab and tucked in under the overhang. Walk up to one (Walk through), E to get on: you climb it in third person, W/A/S/D for the next move that way (hold the key), your hands and feet on its holds: jugs, crimps, ledges, pockets, slopers, cracks (models/climbRock.js). On the slab your hips come out over your feet; on the overhang your arms do the work, and your forearms pump on poor holds (watch the bars): Q to shake one out, or you come off. E at the top to top out, X to let go.',
  world: { size: [32, 12, 22], h: 0.2, ground: 'grass' },
  weather: w({ ambient: 18, humidity: 0.5, windSpeed: 2, windDir: 0, time: 15, season: 'summer' }),
  timeScale: 1,
  view: { camera: [9.5, 3.2, 18.5] },
  walkStart: { p: [11, null, 19.5], yaw: 0 },
  objects: [
    { type: 'climbRock', params: { kind: 'cliff', width: 4, height: 6, grade: 'medium', seed: 3, relief: 'natural' }, x: 6, z: 13 },
    { type: 'climbRock', params: { kind: 'slab', width: 4, height: 4.5, grade: 'easy', seed: 5, relief: 'natural' }, x: 15, z: 13 },
    { type: 'climbRock', params: { kind: 'overhang', width: 4, height: 4.5, grade: 'hard', seed: 7, relief: 'natural' }, x: 24, z: 12 },
    // climbers on each face (models/climber.js): up, a rest on top, an abseil down, and again
    { type: 'climber', params: { level: 'veteran', rest: 3 }, x: 6, z: 14.2 },
    { type: 'climber', params: { level: 'regular', rest: 4 }, x: 15, z: 14.2 },
    { type: 'climber', params: { level: 'elite', rest: 5 }, x: 24, z: 14.2 },
  ],
};

