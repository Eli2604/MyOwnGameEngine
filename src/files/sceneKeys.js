/**
 * Scenes by their keys, from their files (PLAN3 HE, FEAT-205): the scene files are the source. A key
 * (?scenario=carrier, an old key that is now a place of a world: ?scenario=laundry) names an example
 * project of public/examples/scenes/ (its index.json; files/project.js) or a scene file in one; the
 * file is read (files/sceneFile.js), a variant's base with it, and the scene opened as a copy to edit
 * (its places lifted out of their objects: models/composite.js liftPlaces).
 *
 * The page, the editor, the film stages and the scripts open scenes here (async: the files are read);
 * in node the tests and scripts also read them at once (diskScene, diskSceneTable: src/scenarios.js, the
 * table of scenes in code, is gone, FEAT-205 (e)(2)).
 *
 * Also the scene helpers that are not scenes (they were scenarios.js's): cloneScene, zoneScene,
 * placeOrigin, surroundingsOf, placeBoxes, and SCENARIO_ALIASES (the old keys that are places of a
 * world: the variant files' table, kept to check them by) with resolveKey/openKey over a table of scenes.
 */
import { liftPlaces } from '../models/composite.js';
import { readSceneFile, sceneOfFile, applyAt, resolveVariant, isWorldVariant, placeBaseOf } from './sceneFile.js';
import { SCENES_DIR, readExamplesIndex, findExample, exampleUrl } from './project.js';
import WEATHER_FILE from './rules/weathers.json' with { type: 'json' };

/** Named weathers a place can start in (src/files/rules/weathers.json): LAKESIDE_AUTUMN, LAKESIDE_WINTER, LAKESIDE_RAIN, CAMP_NIGHT, RIVER_DAWN. */
export const WEATHERS = WEATHER_FILE.weathers;

/** A copy of a scene to edit (its places in objects zones again: models/composite.js). */
export function cloneScene(s) {
  return liftPlaces(JSON.parse(JSON.stringify(s)));
}

/** One zone of a zoned scene as a scene of its own (tests, headless runs). */
export function zoneScene(scene, zone) {
  const zd = scene.zones[zone];
  const own = zd.weather ?? scene.zones[zd.weatherOf]?.weather;
  return { name: `${scene.name} – ${zd.name}`, world: zd.world, weather: { ...(scene.weather ?? {}), ...(own ?? {}) }, timeScale: zd.timeScale ?? scene.timeScale, view: zd.view ?? scene.view, indoor: zd.indoor, exposure: zd.exposure, objects: zd.objects };
}

/**
 * Where a place of a world sits in the world frame: its `origin` (it is there: the jet, the
 * boats and the stand-ins go by it), else its `box` (a schematic spot for the overview only:
 * below deck inside the hull, the catacombs under the church). null: nowhere.
 */
export function placeOrigin(zd) {
  return zd?.origin ?? zd?.box ?? null;
}

/**
 * The place drawn round an indoor place (its surroundings: main.js updateProxies): the place in the open it is
 * `within`, when the indoor place's box lies on what holds it (a place lifted from an object's children,
 * models/composite.js liftPlaces: the HQ corridor in the headquarters, a city building's inside in the city), so
 * that its world drawn round it at that box puts the camp, the street, beyond its walls where they are. Not:
 *  - a place with an origin of its own (it is in the open), or no box, or a hand-placed schematic one (no
 *    `within`: the catacombs under the church, a spot for the overview only);
 *  - a place whose frame is turned in the one it is in (`boxTurned`: its box, square to the world, is not its outline);
 *  - one within another indoor place (the lower decks, in below deck) or within a place with no origin;
 *  - one within a ship afloat (its world's sea has a `ship`: the carrier's below deck; the hull is drawn as a
 *    whole mesh round its slice, render/hull.js, that would close over the place, and the ship heels and settles);
 *  - one whose view says `surroundings: false`.
 * worldOf(name): the outer place's world (built, or built ahead), or null: not drawn until it is there (its
 * placeholder, a hill or a box, would stand over the place). Returns { name, world } or null.
 */
export function surroundingsOf(zones, name, worldOf = () => null) {
  const zd = zones?.[name];
  if (!zd?.indoor || zd.origin || !zd.box || !zd.within || zd.boxTurned || zd.view?.surroundings === false) return null;
  const out = zones[zd.within];
  if (!out?.origin || out.indoor) return null;
  const world = worldOf(zd.within);
  if (!world || world.sea?.ship) return null;
  return { name: zd.within, world };
}

/**
 * The places of a world (zones with an origin, or a schematic box) as boxes:
 * { name, label, min, max, schematic } in world metres.
 */
export function placeBoxes(scene) {
  if (!scene.zones) return [];
  return Object.entries(scene.zones)
    .filter(([, z]) => placeOrigin(z) && !z.interior)
    .map(([name, z]) => {
      const o = placeOrigin(z);
      return { name, label: z.label ?? z.name, min: o.slice(), max: o.map((v, k) => v + z.world.size[k]), schematic: !z.origin };
    });
}

/**
 * Old scenario keys that are now a place in a world: ?scenario=laundry opens the carrier's world
 * at the garden by the lake house (its washing line), ?scenario=catacombs the Fantasy world under
 * the church on the dragon island, ?scenario=foggyForest its forest in the fog valley.
 * weather: what the place starts in instead of its own (WEATHERS: winterTea, the lake frozen over).
 * Each is a variant scene file (public/examples/scenes/<key>/: its base, its `at`), which is what
 * the page opens; this table is what those files were written from, kept to check them by.
 */
export const SCENARIO_ALIASES = {
  teaGarden: { scenario: 'carrier', zone: 'lake' },
  laundry: { scenario: 'carrier', zone: 'garden' },
  winterTea: { scenario: 'carrier', zone: 'lake', weather: 'LAKESIDE_WINTER' },
  grassFire: { scenario: 'carrier', zone: 'meadow' },
  threeTrees: { scenario: 'carrier', zone: 'trees' },
  // (the dragon island, its catacombs and the forest in fog: places of the Fantasy world, the Fantasy world's file)
  catacombs: { scenario: 'fantasy', zone: 'catacombs' },
  foggyForest: { scenario: 'fantasy', zone: 'forest' },
  temple: { scenario: 'fantasy', zone: 'temple' },
  catapult: { scenario: 'fantasy', zone: 'siege' },
  greatForest: { scenario: 'fantasy', zone: 'greatForest' },
  // the colossus in the sea off the great forest's west coast, the causeway out to it (the Fantasy world's file)
  colossus: { scenario: 'fantasy', zone: 'colossus' },
  // the frigate at anchor in the bay south-west of the village (the Fantasy world's file, library/models/frigate.json)
  frigate: { scenario: 'fantasy', zone: 'frigate' },
  // the great forest's river patrols from their camp at dawn, the sky's clock running (a minute a second): the Fantasy world's file
  riverPatrol: { scenario: 'fantasy', zone: 'greatForest', weather: 'RIVER_DAWN', view: { camera: [63, 8, 58], target: [75, 4, 44] }, walkStart: { p: [64, null, 33], yaw: -2.29 } }, // (facing the camp's fire, 16 m off: yaw 2.4 faced away from it; the camera clear of the crown at (61, 10, 61), whose leaves filled the view)
  metalBars: { scenario: 'fantasy', zone: 'smithy' },
  // camera spots of the Fantasy world's places (their frames; not walking): the castle's cherry avenue
  // up the spur, the drawbridge under the blossom, the courtyard (the pond, the ancient oak, the
  // fountain wall); the harbour tavern, The Anchor, from the landing stage and inside
  // (castleAvenue: on the road's middle below the first pair of cherries, outside their crowns, looking up the avenue to the gate)
  castleAvenue: { scenario: 'fantasy', zone: 'castle', view: { camera: [16, 10.3, 0.4], target: [16, 12.0, 14], walk: false } },
  castleBridge: { scenario: 'fantasy', zone: 'castle', view: { camera: [16, 11.6, 9.4], target: [16, 11.4, 18], walk: false } },
  castleCourt: { scenario: 'fantasy', zone: 'castle', view: { camera: [19.5, 13.4, 25], target: [14.5, 11.2, 33.5], walk: false } },
  castleFountain: { scenario: 'fantasy', zone: 'castle', view: { camera: [17.2, 11.9, 29.2], target: [15.4, 11.3, 34.2], walk: false } },
  tavern: { scenario: 'fantasy', zone: 'village', view: { camera: [16, 4.4, 23.5], target: [12.3, 4.4, 17.2], walk: false } },
  tavernInside: { scenario: 'fantasy', zone: 'village', view: { camera: [12.3, 5.5, 18.5], target: [11.4, 4.5, 15.2], walk: false } },
  campIsland: { scenario: 'carrier', zone: 'camp' },
  // the base at night: its flood lights on, the gate camera watching the road (sim/alarms.js)
  campNight: { scenario: 'carrier', zone: 'camp', weather: 'CAMP_NIGHT' },
  carHouse: { scenario: 'carrier', zone: 'carHouse' },
  neighbourhood: { scenario: 'carrier', zone: 'dryGarden' },
  // (a house fire in the rain: the lake house in steady rain, light a fire in it; the car fire's
  // fuel tank: the street's car with a steel tank and a blocked vent, both its parameters)
  rainyHouse: { scenario: 'carrier', zone: 'lake', weather: 'LAKESIDE_RAIN' },
  tankRupture: { scenario: 'carrier', zone: 'carHouse' },
  // (the hallway with sprinklers: the corridor inside the headquarters of the military base on the
  // camp island, a place of its own: the carrier's file, zone camp, library/models/blastWall.json, road.json)
  hallwaySprinklers: { scenario: 'carrier', zone: 'headquarters' },
  // (the gas cylinders in a bonfire: gas cylinders are objects now, sim/vessels.js; a rack of them
  // in the store room below deck in the carrier, off the main passageway whose gas line bursts and
  // burns; the office hallway's gas pipe burst: that passageway, its sprinklers)
  gasCylinders: { scenario: 'carrier', zone: 'below' },
  hallway: { scenario: 'carrier', zone: 'below' },
  // the helicopter battle's attack on the convoy at the military base
  heliBattleCamp: { scenario: 'heliBattle', zone: 'camp' },
  // the Port city world's places (the Port city's file): the container terminal, the highway, the city
  harbour: { scenario: 'portCity', zone: 'harbour' },
  highway: { scenario: 'portCity', zone: 'highway' },
  city: { scenario: 'portCity', zone: 'city' },
  // (the railway east along the coast, Eastgate at its end: src/world/transport/rail/line.js)
  railway: { scenario: 'portCity', zone: 'railway' },
  city2: { scenario: 'portCity', zone: 'city2' },
  eastgate: { scenario: 'portCity', zone: 'city2' },
  // the climbing gym in the city (PLAN3 DR, library/models/climbGym.json; the Crag that was a scene of its own):
  // inside, on a busy evening (its own clock), from the lobby over the bouldering hall; walking in by the door
  crag: { scenario: 'portCity', zone: 'climbGym' },
  climbGym: { scenario: 'portCity', zone: 'climbGym' },
  // (the showcase's and the help's links that were a scene and the code's parameters, a camera (&cam=, &look=),
  // a place (&zone=), the time (&time=): a variant each, opened as a project, FEAT-9)
  castle: { scenario: 'fantasy', zone: 'castle' },
  greatForestTrunks: { scenario: 'fantasy', zone: 'greatForest', view: { camera: [24.6, 4.6, 49.6], target: [22.8, 5.2, 48.3], walk: false } },
  frigateGunDeck: { scenario: 'fantasy', zone: 'frigate', view: { camera: [11, 9.1, 25.6], target: [35, 8.65, 22.5], walk: false } },
  frigateUpperDeck: { scenario: 'fantasy', zone: 'frigate', view: { camera: [5.5, 14.45, 27.5], target: [19, 9.85, 23.6], walk: false } },
  frigateQuay: { scenario: 'fantasy', zone: 'frigate', view: { camera: [43.1, 8.7, 13.8], target: [23.1, 13, 24.1], walk: false } },
  frigateShipyard: { scenario: 'fantasy', zone: 'frigate', view: { camera: [31.1, 10.5, 13.1], target: [15.1, 8.6, 5.7], walk: false } },
  cityStation: { scenario: 'portCity', zone: 'city', view: { camera: [218, 16, 74], target: [180, 4, 22], walk: false } },
  cityTrain: { scenario: 'portCity', zone: 'city', view: { camera: [196.2, 3.55, 12.75], target: [206, 3, 12.4], walk: false } },
  cityAvenue: { scenario: 'portCity', zone: 'city', view: { camera: [100, 3.7, 158.5], target: [150, 6, 148], walk: false } },
  cityNight: { scenario: 'portCity', zone: 'city', weather: 'CITY_NIGHT' },
  railwayLine: { scenario: 'portCity', zone: 'railway', view: { camera: [150, 13, 6], target: [228, 8, 30], walk: false } },
};

/** A key (old or new) over a table of scenes as { scenario, zone, weather? } (zone: null for the scenario's start). */
export function resolveKey(key, scenes, aliases = SCENARIO_ALIASES) {
  if (aliases[key]) return { ...aliases[key] };
  return scenes?.[key] ? { scenario: key, zone: null } : null;
}

/**
 * The scene a key opens over a table of scenes (a copy, to edit): an old key that is now a place of a
 * world opens that world starting in that place (in the weather the old scene had, its camera). null: unknown.
 */
export function openKey(key, scenes, aliases = SCENARIO_ALIASES) {
  const r = resolveKey(key, scenes, aliases);
  if (!r) return null;
  const sc = cloneScene(scenes[r.scenario]);
  return r.zone ? applyAt(sc, { zone: r.zone, weather: r.weather, view: r.view, walkStart: r.walkStart }, WEATHERS) : sc;
}

/* ------------------------------------------------------------------ the scene files */

/** The page's reader: a file of public/examples/scenes/ by its path there (served at examples/scenes/). → its text, or null. */
async function fetchText(path) {
  const r = await fetch(`${SCENES_DIR}${path}`, { cache: 'no-cache' });
  if (!r.ok || /text\/html/.test(r.headers?.get?.('content-type') ?? '')) return null;
  return r.text();
}

/**
 * The scene files read through `read(path)` (a path under public/examples/scenes/ → its text or null;
 * the page's: fetch; node's: scripts/sceneFiles.mjs readScenes). Each file is read once.
 * → { index(), entry(key), file(key), open(key), scenes(), has(key) }.
 */
export function sceneFiles(read = fetchText) {
  let index = null;
  const files = new Map();
  const S = {
    /** The examples' index (index.json): { categories, projects }. */
    index() {
      return (index ??= read('index.json').then((t) => (t ? readExamplesIndex(t) : { categories: [], projects: [] })));
    },
    /** A key's example: { project (its index entry), scene (its file name) } or null. */
    async entry(key) {
      return key ? findExample(await S.index(), key) : null;
    },
    /** A key's scene file read (sceneFile.js readSceneFile), or null when there is none. */
    file(key) {
      if (!files.has(key)) {
        files.set(
          key,
          S.entry(key).then(async (x) => {
            if (!x) return null;
            const text = await read(exampleUrl(x.project.id, x.scene, ''));
            return text ? readSceneFile(text) : null;
          }),
        );
      }
      return files.get(key);
    },
    /**
     * The scene a key opens (a copy to edit, its places lifted; a variant: its base at its place, in its
     * weather, from its camera): { key, id (its project), scene, entry, base, zone, page } or null.
     */
    async open(key) {
      const x = await S.entry(key);
      const r = x && (await S.file(key));
      if (!r) return null;
      const load = async (b) => {
        const f = await S.file(b);
        if (!f) throw new Error(`no scene file for "${b}" (the base of "${key}")`);
        return f;
      };
      const scene = liftPlaces(await sceneOfFile(r, load));
      // (base: the key it opens as, a place variant's base; a world on another, FEAT-493, is its own: extends names that)
      return { key, id: x.project.id, scene, entry: x.project, base: placeBaseOf(r), extends: isWorldVariant(r) ? r.base : null, zone: r.at?.zone ?? null, page: x.project.page ?? scene.page ?? null };
    },
    /** The scenes of their own (not the variants): [{ id, title, page, movie }] in the index's order. */
    async scenes() {
      return (await S.index()).projects.filter((e) => !e.base);
    },
    /** Whether a key names a scene. */
    async has(key) {
      return !!(await S.entry(key));
    },
  };
  return S;
}

// (node, a fake DOM installed or not: the page has no process)
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';

/** An example's scene file read from the disk (node only). */
function diskRead(key) {
  const fs = process.getBuiltinModule('node:fs');
  return readSceneFile(fs.readFileSync(new URL(`../../public/${SCENES_DIR}${key}/${key}.scene.json`, import.meta.url), 'utf8'));
}

/** A read file's scene as its file has it (not lifted): a variant's base read and its start and patch applied (node only). */
function diskResolved(read, seen = new Set()) {
  if (!read.base) return read.scene;
  if (seen.has(read.base)) throw new Error(`a variant's bases go round: "${read.base}" again`);
  seen.add(read.base);
  return resolveVariant(diskResolved(diskRead(read.base), seen), read, WEATHERS);
}

/**
 * An example's file from the disk as if it held its whole scene (node only: the tests and scripts that walk a file's
 * objects): a world on another (base and patch, FEAT-493) resolved, its places as the file has them (not lifted);
 * a file of its own as it is. → the file object ({ format, …, scene }).
 */
export function diskSceneFile(key) {
  if (!isNode) throw new Error(`diskSceneFile("${key}"): node only`);
  const read = diskRead(key);
  if (!read.base) return read.file;
  const { patch: _p, at: _a, base: _b, ...rest } = read.file;
  return { ...rest, scene: diskResolved(read) };
}

/**
 * A scene of its own read from its file on disk, at once (node only: the tests, the scripts, diskSceneTable): a
 * world on another (base and patch, FEAT-493: the intro, heliBattle, region) with its base's read and resolved.
 * A copy, its places as the file has them (not lifted). Throws in a browser, or for a place variant (open it with sceneFiles().open).
 */
export function diskScene(key) {
  if (!isNode) throw new Error(`diskScene("${key}"): node only (the page opens scenes with openScene)`);
  const read = diskRead(key);
  if (read.base && !isWorldVariant(read)) throw new Error(`diskScene("${key}"): a variant of "${read.base}" (open it with sceneFiles().open)`);
  // (a world of places: its places in objects lifted as zones, as it opens; a file keeps each once, in its object, FEAT-220.
  // A scene of one world is left as it is: diskSceneTable and the page lift it)
  const s = JSON.parse(JSON.stringify(diskResolved(read)));
  return s.zones ? liftPlaces(s) : s;
}

/** The built-in scenes of their own (not the variants) by their keys, in the examples' index's order (node only: the tests, the scripts). */
export function diskSceneKeys() {
  if (!isNode) throw new Error('diskSceneKeys(): node only (the page reads the index with sceneFiles)');
  const fs = process.getBuiltinModule('node:fs');
  const index = readExamplesIndex(fs.readFileSync(new URL(`../../public/${SCENES_DIR}index.json`, import.meta.url), 'utf8'));
  return index.projects.filter((e) => !e.base).map((e) => e.id);
}

/** Each built-in scene of its own read from its file, its places lifted as zones (node only: the tests' and scripts' table of scenes). */
export function diskSceneTable(keys = diskSceneKeys()) {
  return Object.fromEntries(keys.map((k) => [k, liftPlaces(diskScene(k))]));
}

/** The page's scene files (fetched from examples/scenes/). */
let pageFiles = null;
export const pageScenes = () => (pageFiles ??= sceneFiles());
/** The scene a key opens in the page (sceneFiles().open; null: unknown). */
export const openScene = (key) => pageScenes().open(key);
