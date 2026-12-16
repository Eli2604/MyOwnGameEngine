import { defaultWeather } from './sim/weather.js';
import { officeWindows } from './models/officeShell.js';
import { carrierObject } from './models/carrier.js';
import { liftPlaces } from './models/composite.js';
import { campIslandZone, CAMP_ISLAND_SEA, HQ_PLACE } from './campIsland.js';
import { fantasyWorld } from './fantasyWorld.js';
import { heliBattleScene } from './heliBattle.js';
import { routeFilm } from './cinema/routeFilm.js';
import { portCityWorld } from './portCity.js';
import { introScene } from './intro/introScene.js';
import { surveilScene } from './surveilScene.js';
import { smithyScene } from './smithyPlace.js';
import { officeScene } from './office/officeScene.js';
import { spellHallScene } from './spellHall/spellHallScene.js';
import { squadFromAgents } from './ai/agents.js';
import { KIT_EXAMPLES } from './ai/agentKit.js';
import { presetTree } from './ai/skills.js';
import { sculptedLooks, sculptBody } from './ai/archetypes.js';
import { RESCUE_TEAM } from './scenes/rescueTeam.js';
import { HELI_TREE_FALL_SCENE } from './scenes/heliTreeFall.js';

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

/**
 * Old scenario keys that are now a place in a world: ?scenario=laundry opens the carrier's world
 * at the garden by the lake house (its washing line), ?scenario=catacombs the Fantasy world under
 * the church on the dragon island, ?scenario=foggyForest its forest in the fog valley.
 * weather: what the place starts in instead of its own (winterTea: the lake frozen over).
 */
export const SCENARIO_ALIASES = {
  teaGarden: { scenario: 'carrier', zone: 'lake' },
  laundry: { scenario: 'carrier', zone: 'garden' },
  winterTea: { scenario: 'carrier', zone: 'lake', weather: 'LAKESIDE_WINTER' },
  grassFire: { scenario: 'carrier', zone: 'meadow' },
  threeTrees: { scenario: 'carrier', zone: 'trees' },
  // (the dragon island, its catacombs and the forest in fog: places of the Fantasy world, src/fantasyWorld.js)
  catacombs: { scenario: 'fantasy', zone: 'catacombs' },
  foggyForest: { scenario: 'fantasy', zone: 'forest' },
  temple: { scenario: 'fantasy', zone: 'temple' },
  catapult: { scenario: 'fantasy', zone: 'siege' },
  greatForest: { scenario: 'fantasy', zone: 'greatForest' },
  // the colossus in the sea off the great forest's west coast, the causeway out to it (src/fantasyWorld.js)
  colossus: { scenario: 'fantasy', zone: 'colossus' },
  // the frigate at anchor in the bay south-west of the village (src/fantasyWorld.js, models/frigate.js)
  frigate: { scenario: 'fantasy', zone: 'frigate' },
  // the great forest's river patrols from their camp at dawn, the sky's clock running (a minute a second): src/fantasyWorld.js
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
  // camp island, a place of its own: src/campIsland.js, models/militaryBase.js)
  hallwaySprinklers: { scenario: 'carrier', zone: HQ_PLACE },
  // (the gas cylinders in a bonfire: gas cylinders are objects now, sim/vessels.js; a rack of them
  // in the store room below deck in the carrier, off the main passageway whose gas line bursts and
  // burns; the office hallway's gas pipe burst: that passageway, its sprinklers)
  gasCylinders: { scenario: 'carrier', zone: 'below' },
  hallway: { scenario: 'carrier', zone: 'below' },
  // the helicopter battle's attack on the convoy at the military base
  heliBattleCamp: { scenario: 'heliBattle', zone: 'camp' },
  // the Port city world's places (src/portCity.js): the container terminal, the highway, the city
  harbour: { scenario: 'portCity', zone: 'harbour' },
  highway: { scenario: 'portCity', zone: 'highway' },
  city: { scenario: 'portCity', zone: 'city' },
  // (the railway east along the coast, Eastgate at its end: src/rail/line.js)
  railway: { scenario: 'portCity', zone: 'railway' },
  city2: { scenario: 'portCity', zone: 'city2' },
  eastgate: { scenario: 'portCity', zone: 'city2' },
  // the climbing gym in the city (PLAN3 DR, models/climbGym.js; the Crag that was a scene of its own):
  // inside, on a busy evening (its own clock), from the lobby over the bouldering hall; walking in by the door
  crag: { scenario: 'portCity', zone: 'climbGym' },
  climbGym: { scenario: 'portCity', zone: 'climbGym' },
};

/** A scenario key (old or new) as { scenario, zone, weather? } (zone: null for the scenario's start). */
export function resolveScenario(key) {
  if (SCENARIO_ALIASES[key]) return { ...SCENARIO_ALIASES[key] };
  return SCENARIOS[key] ? { scenario: key, zone: null } : null;
}

/**
 * The scene a scenario key opens (a copy, to edit): an old key that is now a place of a world
 * opens that world starting in that place (in the weather the old scene had). null: unknown.
 */
export function openScenario(key) {
  const r = resolveScenario(key);
  if (!r) return null;
  const sc = cloneScene(SCENARIOS[r.scenario]);
  if (r.zone && sc.zones?.[r.zone]) {
    sc.startZone = r.zone;
    if (r.weather) {
      const zd = sc.zones[r.zone];
      const src = sc.zones[zd.weatherOf] ?? zd; // (the place whose weather it shares)
      src.weather = { ...(src.weather ?? {}), ...WEATHERS[r.weather] };
    }
    // (where it opens: its own camera, where you start walking)
    if (r.view) sc.zones[r.zone].view = { ...(sc.zones[r.zone].view ?? {}), ...r.view };
    if (r.walkStart) sc.zones[r.zone].walkStart = { ...r.walkStart, p: r.walkStart.p.slice() };
  }
  return sc;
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
 * Tea by the lake: a small island with a lake in it, a veranda on its shore looking out over
 * the water, a couch under it with a plaid, a side table with a book, a candle and a hot cup of
 * tea. The lake house's own weather: a mild, sunny early-autumn afternoon (the wash on the line
 * in its garden nearly dry, the lake open); LAKESIDE_WINTER its cold snap (the lake frozen over,
 * the tea steaming in the frost: Weather › Presets, or ?scenario=winterTea).
 * (boats: where they go; '' none)
 */
export const LAKESIDE_AUTUMN = { ambient: 19, humidity: 0.45, windSpeed: 2.5, windDir: 20, rain: 0, fog: 0, sunshine: 0.8, season: 'autumn', snowCover: 0, iceCover: 0 };
export const LAKESIDE_WINTER = { ambient: -4, humidity: 0.85, windSpeed: 1.5, windDir: 60, rain: 0.5, fog: 0.05, sunshine: 0.35, season: 'winter', snowCover: 0.12, iceCover: 0.1 };
/** Named weathers an old scenario key can start a place in. */
/** Steady rain at the lake house (the old House fire in the rain): Weather › Presets › Rain. */
export const LAKESIDE_RAIN = { ...LAKESIDE_AUTUMN, ambient: 10, humidity: 0.9, windSpeed: 1, rain: 15, fog: 0, sunshine: 0.2 };
/** The camp at night (Places › the camp island: its flood lights on): a clear night, the clock stopped. */
export const CAMP_NIGHT = w({ ambient: 12, humidity: 0.7, windSpeed: 4, windDir: 20, time: 23.5, clock: 'fixed', sunshine: 0.9, clouds: 0.15 });
/**
 * Dawn on the great forest's river (?scenario=riverPatrol): the patrols' camp at 07:45 on the
 * Fantasy world's late-summer day, warm and humid, still; the sky's clock running a minute a
 * second, so the day trips (out at 08:00, the halt till 15:30, back by the evening) go by in
 * minutes (ai/patrol.js `till`, sim/boatPatrol.js).
 */
export const RIVER_DAWN = w({ ambient: 22, humidity: 0.85, windSpeed: 1.2, windDir: 270, day: 245, time: 7.75, clock: 'running', timeSpeed: 60, sunshine: 0.7, fog: 0.1 });
export const WEATHERS = { LAKESIDE_AUTUMN, LAKESIDE_WINTER, LAKESIDE_RAIN, CAMP_NIGHT, RIVER_DAWN };
function lakesideObjects({ boatTo = '', boatLabel = 'Boat', ferryTo = '', ferryLabel = 'Boat' } = {}) {
  return [
    { type: 'island', params: { width: 20, depth: 17, seaLevel: 1.0, hill: 1.2, plateau: 0.9, plateauEast: 0.7, canal: false, pond: true, pondX: 0.05, pondZ: -0.3, pondRadius: 4.2, pondRadiusZ: 2.4, pondDepth: 0.8, pierLength: 4, catacombs: '', hut: false, boatTo, boatLabel, ferryTo, ferryLabel, seed: 21 }, x: 11, z: 9.5 },
    // fish in the water round it, crabs on its shore, seagrass (models/seaLife.js)
    { type: 'seaLife', params: { width: 22, depth: 19, kind: 'river', sharks: 0, density: 0.8, seed: 4 }, x: 11, z: 9.5 },
    // the veranda on the south shore, open to the lake
    { type: 'veranda', params: { width: 3.6, depth: 2.6 }, x: 12, z: 12.2, y: 1.9 },
    { type: 'couch', params: {}, x: 11.8, z: 12.85, y: 2.1 },
    { type: 'sideTable', params: {}, x: 13.25, z: 12.75, y: 2.1 },
    // on the table: the tea, just poured, and a candle
    { type: 'teaCup', params: { temp: 88 }, x: 13.35, z: 12.62, y: 2.7 },
    { type: 'candle', params: { height: 0.09, radius: 0.03 }, x: 13.3, z: 12.92, y: 2.7, ignite: true },
    // firewood stacked against the veranda, pines and a bare oak round the lake
    { type: 'woodPile', params: { arrangement: 'stack', logs: 10, logLength: 0.9, logRadius: 0.08, stones: false, kindling: false }, x: 9.6, z: 13.1, y: 'auto' },
    { type: 'tree', params: { species: 'pine', height: 4.6, crownRadius: 1.4, seed: 4 }, x: 5.2, z: 8.2, y: 'auto' },
    { type: 'tree', params: { species: 'pine', height: 4.2, crownRadius: 1.2, seed: 8 }, x: 17.6, z: 6.6, y: 'auto' },
    { type: 'tree', params: { species: 'pine', height: 3.8, crownRadius: 1.1, seed: 9 }, x: 16.4, z: 13.8, y: 'auto' },
    { type: 'tree', params: { species: 'oak', height: 4, crownRadius: 1.9, seed: 6 }, x: 6.4, z: 13, y: 'auto' },
  ];
}

/**
 * The street by the lake house (places of the carrier's world, in the lake house's group):
 *  carHouse   a car parked by a wooden house: an engine fire spreads to the cabin, the tyres and
 *             the fuel tank; the burning car radiates onto the house (sim/farRadiation.js): its
 *             windows crack and fall out, the curtains and the room behind catch, the fascia,
 *             the gutter and the shingles go up (the old Car fire next to a house)
 *  dryGarden  a brick house with a furnished living room, a car in the drive, trees, a conifer
 *             hedge, a woodpile and a fence on a hot dry day; the fire starts on the sofa (the
 *             old Garden on a dry day)
 * Each keeps the old scene's weather and time scale. (Their lawns level with the garden's and
 * the meadow's, a quarter of a metre above the lake.)
 */
function streetPlaces() {
  const water = { color: '#2c5d78' };
  return {
    carHouse: {
      name: 'Street: car fire next to a house',
      label: 'Car fire by a house',
      group: 'lake',
      origin: [284, 2.9, 172],
      world: { size: [14, 8, 11], h: 0.15 },
      view: { camera: [8, 7, 11], around: { y: -0.1, ...water } },
      proxy: { sea: 0, color: '#7a8a5a', height: 3.5, fill: 0.5, cell: 0.2 },
      timeScale: 10,
      weather: w({ windSpeed: 1.5, windDir: 90 }),
      objects: [
        { type: 'house', params: { width: 7, depth: 5, wallMaterial: 'wood', roofMaterial: 'wood shingles' }, x: 7, z: 7.5 },
        { type: 'car', params: { bodyColor: '#a8322f' }, x: 6.5, z: 2.6, ignite: true },
        { type: 'tree', params: { height: 5, crownRadius: 1.5 }, x: 12, z: 3 },
      ],
    },
    dryGarden: {
      name: 'Street: garden on a dry day',
      label: 'Garden on a dry day',
      group: 'lake',
      origin: [272, 2.85, 150],
      world: { size: [22, 9, 18], h: 0.2 },
      view: { camera: [-6, 12, 20], around: { y: -0.05, ...water } },
      proxy: { sea: 0, color: '#8a9a4a', height: 3, fill: 0.6, cell: 0.2 },
      timeScale: 10,
      weather: w({ windSpeed: 2, windDir: 30, humidity: 0.3, ambient: 25 }),
      objects: [
        { type: 'grass', params: { width: 21, depth: 17, height: 0.2, density: 0.7, moisture: 0.12 }, x: 11, z: 9 },
        { type: 'house', params: { width: 8, depth: 6, windowsPerSide: 3 }, x: 9, z: 8, ignite: true },
        { type: 'car', params: { bodyColor: '#e0e0e0' }, x: 9, z: 2.3, rotation: 0 },
        { type: 'woodPile', params: { arrangement: 'stack', logs: 15, logLength: 1.2, logRadius: 0.1, stones: false, kindling: false }, x: 15, z: 11.5, rotation: 90 },
        { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.4 }, x: 17, z: 5 },
        { type: 'tree', params: { species: 'willow', height: 6, crownRadius: 2.2, seed: 4 }, x: 3.5, z: 4.5 },
        { type: 'tree', params: { species: 'pine', height: 7, crownRadius: 1.4 }, x: 3, z: 14 },
        { type: 'tree', params: { species: 'pine', height: 5, crownRadius: 1.2, seed: 5 }, x: 18.5, z: 14 },
        { type: 'fence', params: { length: 14 }, x: 11, z: 16.5 },
        // a conifer hedge along the east side of the garden, dried out in the dry spell
        { type: 'hedge', params: { kind: 'conifer', length: 10, height: 1.8, thickness: 0.8, dryness: 0.6 }, x: 21, z: 9, rotation: 90 },
      ],
    },
  };
}

/**
 * A vehicle's lap filmed (PLAN3 T: cinema/routeFilm.js): the tracking camera, its cut-aways, the
 * movie's sequence. lap: [[x, z, speed, flags…]] from (x0, z0) (not turned), id: the film subject.
 */
function lapFilm(lap, x0, z0, id, name, groundY) {
  const F = routeFilm(lap.map(([x, z, speed = 10, ...f]) => ({ x: x0 + x, z: z0 + z, speed, drift: f.includes('drift') })), id, name, { groundY: () => groundY });
  return { cameras: F.cameras, movie: { version: 2, active: 0, sequences: [F.sequence] } };
}
// the SUV round the test track; a tank round the armour range
const SUV_LAP = [[30, 0, 13], [50, 0, 14], [72, -3, 10, 'drift'], [78, -12, 9, 'drift'], [68, -18, 12], [32, -18, 16, 'ram'], [18, -18, 12], [-5, -16, 9], [-10, -7, 8], [0, 0, 10]];
const SUV_FILM = lapFilm(SUV_LAP, 20, 30, 'car:luxury suv:1', 'SUV', 0.4);
// the tyre test road beside it (PLAN3 EU): a paved loop from (24, 45.5) heading +x, over a spike strip laid
// under its right wheels on the way out, back over broken glass; its pit at the start (new tyres each lap)
const TYRE_LAP = [[30, 0, 12], [80, 0, 11], [89, 2.5, 6], [89, 8, 6], [80, 10.5, 8], [50, 10.5, 12], [0, 10.5, 10], [-8, 8, 6], [-8, 2.5, 6], [0, 0, 8]];
// the winter pass (winterPass): its road's lap (world x, z: east along z 20, back along z 24, turning
// at the ends), from where a vehicle stands (x0, z 20), at k × the speeds; the bridge deck's height
// (round each turning place a loop it fits: out to the right of its lane first, then round on the
// lock a car has (~4.5 m; the van's ~6.5), back in the other lane: a U-turn from lane to lane, 4 m apart, did not fit
// and ran out onto the snow of the fields)
const WINTER_PASS_PTS = [[55, 13, 15], [105, 13, 14], [129, 13, 10], [137, 9, 6], [145, 14, 5], [141, 21, 5], [131, 17, 8], [105, 17, 14], [55, 17, 13], [21, 17, 10], [13, 21, 6], [5, 16, 5], [9, 9, 5], [19, 13, 8], [35, 13, 14]];
const WINTER_PASS_LAP = (x0, k) => WINTER_PASS_PTS.map(([x, z, v]) => [x - x0, z - 13, Math.round(v * k * 10) / 10]);
const WINTER_PASS_DECK = 2; // (its base: the deck 1 m thick, its top level with the road)
// (straight at them, 'ram': along the crates, the drums and the fence to (88, 23), over the sapling to (50, 79);
// and through the pond by a waypoint in its middle (90, 87): planned over the ground, a route keeps clear of what it
// meant to crush, and round the water it skirts it, PLAN3 DI; straight through the brick house on the leg
// from (122, 65) to (110, 82), PLAN3 DV)
const TANK_LAP = [[30, 0, 8], [58, 3, 8, 'ram'], [70, 10, 9], [95, 35, 7], [92, 45, 6, 'ram'], [80, 62, 6, 'ram'], [60, 67, 6], [20, 59, 8, 'ram'], [10, 45, 7]];
const TANK_FILM = lapFilm(TANK_LAP, 30, 20, 'car:tank:2', 'Tank', 0);
// the ricochet range (PLAN3 BN): its targets turned to the firing point at (1.5, 7) (square on), the
// one steel plate turned to 15° off the line of fire (a graze), the rifle's aim points
const RICOCHET_FROM = [1.5, 7];
const RICOCHET_SQUARE = (z, x = 15) => Math.round((Math.atan2(x - RICOCHET_FROM[0], z - RICOCHET_FROM[1]) * 180) / Math.PI);
const RICOCHET_GRAZE = RICOCHET_SQUARE(2.4) - 80;
const RICOCHET_AIMS = '15,0.9,2.4; 15,0.9,4.3; 14,0.6,6; 14,0.95,7.7; 15,0.8,8.6; 20.5,0.7,10.25; 7.4,0.5,5.4';
// the motocross circuit (from the motorcycle at 15, 30 heading +x): the front straight over a kicker,
// round, the back straight over a kicker and the whoops, round again; the bicycle's infield loop
const MOTO_LAP = [[20, 0, 12], [50, 0, 14], [70, 4, 9], [74, 12, 7], [66, 18, 9], [40, 18, 13], [10, 18, 10], [-6, 12, 7], [-6, 3, 7], [4, 0, 9]];
const BIKE_LAP = [[12, 0, 6], [26, -1, 5], [30, -5, 4], [22, -7, 5], [2, -7, 6], [-6, -4, 4], [-4, 0, 5]];

// the battle formations' film (battleFormations): its cameras (aimed at a point, or at a man of a
// formation as it moves: 'human:n', the world's men counted in order, cinema/rig.js subjectsOf; one
// following a man of the testudo, one a horse archer) and its sequence: the cuts between the three
// fights and the script track's captions (cinema/scriptPlayer.js), on the simulation's clock
const FCAM = (name, at, aim, o = {}) => ({ type: 'camera', x: at[0], y: at[1], z: at[2], aimPoint: aim, ...(o.on ? { lookAt: o.on, ...(o.move === 'follow' ? { follow: o.on } : {}) } : {}), params: { name, look: o.on ? 'subject' : 'point', focal: o.focal ?? 35, lens: o.lens ?? 'Custom', grade: 'Teal & orange', gradeAmount: 0.35, grain: 0.12, vignette: 0.35, bloom: 0.5, dof: true, fstop: 5.6, focusMode: o.on ? 'subject' : 'target', letterbox: '2.39:1', move: o.move ?? 'static', travel: o.travel ?? 5, duration: o.duration ?? 6, ...(o.p ?? {}) } });
const FORMATIONS_FILM = {
  cameras: [
    // (the testudo's 36 are the world's men 1–36, the archers 37–52, the pikemen 53–101, the column 102–125, the horse archers 126–133)
    FCAM('Testudo wide', [64, 2.2, 40], [40, 1.2, 40], { focal: 28, on: 'human:15' }),
    FCAM('Testudo close', [50, 2.2, 30], [40, 1.6, 40], { focal: 40, on: 'human:15', move: 'follow', p: { radius: 9, height: 2.2, side: 5, lag: 0.8 } }),
    FCAM('Archers', [30, 1.8, 92], [40, 1.4, 78], { focal: 35 }),
    FCAM('Pike square', [140, 3, 58], [120, 1.5, 70], { focal: 35 }),
    FCAM('Pike points', [131, 1.5, 58], [121, 1.5, 68], { focal: 24 }),
    FCAM('Horse archers high', [200, 14, 4], [226, 0, 48], { focal: 24, on: 'human:110' }),
    FCAM('The loop', [214, 1.8, 30], [232, 1.5, 46], { focal: 35, on: 'human:127', move: 'follow', p: { radius: 11, height: 3, side: -6, lag: 0.6 } }),
  ],
  movie: {
    version: 2,
    active: 0,
    sequences: [
      {
        name: 'Battle formations',
        clips: [
          { camera: 'Testudo wide', start: 0, dur: 12, from: 0, transition: 'fade', tdur: 1.2 },
          { camera: 'Archers', start: 12, dur: 6, from: 0, transition: 'cut', tdur: 0.6 },
          { camera: 'Testudo close', start: 18, dur: 8, from: 0, transition: 'cut', tdur: 0.6 },
          { camera: 'Pike square', start: 26, dur: 10, from: 0, transition: 'dissolve', tdur: 1 },
          { camera: 'Pike points', start: 36, dur: 10, from: 0, transition: 'cut', tdur: 0.6 },
          { camera: 'Horse archers high', start: 46, dur: 14, from: 0, transition: 'dissolve', tdur: 1 },
          { camera: 'The loop', start: 60, dur: 10, from: 0, transition: 'cut', tdur: 0.6 },
          { camera: 'Testudo close', start: 70, dur: 10, from: 0, transition: 'dissolve', tdur: 1 },
          { camera: 'Horse archers high', start: 80, dur: 12, from: 0, transition: 'cut', tdur: 0.6 },
        ],
        // (on the simulation's clock: the cuts and captions keep with the fight however fast the machine runs it)
        clock: 'sim',
        simSpeed: 1,
        fadeIn: 1,
        fadeOut: 1.5,
        restart: true,
        script: {
          beats: [
            { id: 'testudo', title: 'The testudo under arrows', dur: 26, cues: [{ at: 1, do: [{ act: 'caption', text: 'A cohort in testudo: shields locked in front, at the sides and overhead' }] }, { at: 7, do: [{ act: 'caption', text: null }] }, { at: 12, do: [{ act: 'caption', text: 'The archers loose their volleys: the arrows stick in the shields or glance off them' }] }, { at: 18, do: [{ act: 'caption', text: null }] }] },
            { id: 'pikes', title: 'The pike square and the knights', dur: 20, cues: [{ at: 1, do: [{ act: 'caption', text: 'A pike square: the points levelled on every side. The horses refuse them' }] }, { at: 8, do: [{ act: 'caption', text: null }] }] },
            { id: 'horse', title: 'Horse archers round a column', dur: 24, cues: [{ at: 1, do: [{ act: 'caption', text: 'Horse archers ride their loop round the column, each shooting as he passes' }] }, { at: 8, do: [{ act: 'caption', text: null }] }, { at: 15, do: [{ act: 'caption', text: 'Drawn out, they feign a retreat and shoot back over the rump' }] }, { at: 21, do: [{ act: 'caption', text: null }] }] },
            { id: 'pila', title: 'Pila, and the charge', dur: 10, cues: [{ at: 1, do: [{ act: 'caption', text: 'Ranks opened, pila thrown; closed again, and the charge' }] }, { at: 7, do: [{ act: 'caption', text: null }] }] },
            { id: 'close', title: 'Until it breaks', dur: 12, cues: [{ at: 1, do: [{ act: 'caption', text: 'They wear the column down, and close only when it breaks' }] }, { at: 8, do: [{ act: 'caption', text: null }] }] },
          ],
        },
      },
    ],
  },
};

export const SCENARIOS = {
  // (the old Metal bars on burners, then the smithy scene: the smithy in the Fantasy world's harbour village, ?scenario=metalBars)
  // (the old Forest fire in fog is the forest in the fog valley of the Fantasy world: ?scenario=foggyForest)
  // the dragon isle in a sea of its own: the dragon island (church, catacombs, volcano,
  // waterfall), the harbour village and its smithy, the castle and the forest in the fog valley
  fantasy: fantasyWorld(),
  // a flat coast: a container terminal, a highway, a city (src/portCity.js)
  portCity: portCityWorld(),
  carrier: {
    name: 'Carrier, islands and a spaceship',
    description: 'The flight deck of a carrier at sea with a jet fighter: walk up to it and press E to fly it (W/S throttle, mouse to pitch and roll, A/D rudder, Space or click for rockets, E to climb out once stopped on deck). The hatch next to the island (E) leads below deck: corridors, mess, berthing, a store room and a server room behind a locked glass door, where a rack catches fire after 25 s. A ladder at its forward end leads down to the lower decks below the waterline: after 30 s a fuel line bursts against the hull there, the vapour explodes and tears the plating open, and the sea pours in, filling the lower deck from the bottom up (close the watertight doors; under water you breathe from your mask) while the ship settles and lists. Its inert-gas system floods the room when the ceiling gets hot, but only works if the door is shut. Take the boat from the stern to the islet out on the reef (a campfire on dry grass), or fly there. Rockets hit whatever they reach and the jet can be damaged by blasts, flames and scrapes; X ejects. Hold B to boost: climb out of the atmosphere and dock (slowly) at the spaceship in orbit, 2.4 km up. Its hull holds the air: breach it with a grenade or a rocket, or open the outer airlock door, and the ship decompresses. From the islet a boat goes on to the lake house on a small island, on a mild early-autumn afternoon of its own: tea on a veranda by its lake (a cold snap freezes the lake over: Weather › Presets › Cold snap); on the shore beside it its garden, where the wash on the line catches from a spark of the barbecue half a minute in and burns away (15× time), and a meadow of dry grass lit on its upwind edge, the wind driving the fire towards trees and a fence (3× time), and east of it a grass fire running under an oak, a weeping willow and a pine (4× time): the pine goes up in a crown fire, the willow drops burning branches, the limbs of the oak burn where they are. Along the street beyond them a car parked by a wooden house catches fire in its engine bay: as the whole car burns, its heat cracks the windows of the house, the curtains behind them catch, and the fascia, the gutter and the shingles go up (10× time); and in the garden on a dry day next door a fire starts on the sofa of a brick house with a car in the drive, trees, a dried-out conifer hedge, a woodpile and a fence (10× time). South-west of the ship lies the camp island, a military base: inside its blast walls, past the guard post at the gate, a drone camp powered by a solar park and a wind turbine, a squad on its round about it, barracks, a helicopter parked on its helipad (fly it: E), a vehicle park and the headquarters, whose door (E) leads into its office corridor: there the gas pipe in the ceiling bursts after 20 s and the glass-bulb sprinklers go off one by one at 68 °C, cooling the smoke and wetting everything; take the extinguisher or the hose reel off the wall (E) and close the office doors. Deploy on the landing ground behind the ridge, out of sight of the guards. Zoomed out, every place shows as a labelled box (Edit world too): click one to go there. Only the place you are in is simulated; the others are built the first time you get there and frozen while you are away.',
    // a late-summer morning, 09:48 on 28 August at 51.5° N (sim/sky.js): the sun from the south-east,
    // 40° up (the island's old fixed sun, view.sun below: within half a degree)
    weather: w({ ambient: 16, humidity: 0.7, windSpeed: 8, day: 240, time: 9.8 }),
    timeScale: 1,
    startZone: 'deck',
    // a world of places: zoomed out each place is a labelled box (also the ones inside or under
    // another, at their schematic `box`); a click on one goes there. Only places of one `group`
    // (the lake house's) take over as the camera comes close: the others by hatch, boat or jet
    places: true,
    // the island group round the ship (drawn: models/archipelago.js): a large high island, a long
    // one, volcanic cones, islets, a sand cay, a sunken reef ring, each with its fringing reef and
    // lagoon; the simulated islands each on a shelf of its own (the dragon island is in the Fantasy world now)
    archipelago: {
      seed: 7,
      extent: 2600,
      zones: [
        { box: [310.5, -404.5, 319.5, -396.5], floor: -1.6 }, // the islet's
        { box: [241, 151, 261, 168], floor: -1.6 }, // the lake island's
        CAMP_ISLAND_SEA, // the camp island's (src/campIsland.js)
      ],
      // the carrier lies at anchor over a sandy bank, ~12 m down under and round the ship (its
      // keel ~4 m down: the bottom is seen through the clear water beside it)
      banks: [{ box: [-200, -24, 92, 56], floor: -12 }],
      islands: [
        { c: [950, -700], rx: 600, rz: 330, rot: 0.35, peak: 140, reef: 1.35 },
        { c: [-700, -1000], rx: 700, rz: 170, rot: -0.45, peak: 80, reef: 1.5 },
        { c: [560, 420], rx: 110, peak: 30, reef: 1.8 },
        { c: [-320, 440], rx: 70, peak: 20, reef: 2.0 },
        { c: [820, 250], rx: 160, peak: 75, reef: 1.45, cone: true },
        { c: [1450, 120], rx: 90, rz: 60, rot: 0.8, peak: 25, reef: 1.9 },
        { c: [-1100, 150], rx: 130, peak: 45, reef: 1.6 },
        { c: [-220, -320], rx: 80, peak: -1.2, reef: 1.5 },
        { c: [1250, 900], rx: 200, rz: 140, rot: -0.3, peak: 60, reef: 1.5 },
        { c: [-450, 1200], rx: 150, peak: 35, reef: 1.7 },
      ],
    },
    zones: {
      // the flight deck of a carrier: 210 × 48 m simulated (the ship drawn round it is ~250 m),
      // its deck park: two jets on the bow catapults, two on the waist catapults, rows parked
      // along the bow and aft of the island, helicopter spots aft to starboard. (Its sea level
      // is 4.5 m above its keel: the zone sits 1.6 m lower to put it with the islands'.)
      deck: {
        name: 'Flight deck',
        origin: [-160, -1.6, -10],
        world: { size: [212, 25, 52], h: 0.5, ground: 'none' },
        view: { camera: [-40, 45, 85], walk: true },
        proxy: { shape: 'carrier', length: 210, beam: 48, deck: 11, draft: 4, at: [106, 0, 26], color: '#6d7175', height: 8, fill: 0.9, sea: 4 },
        objects: [
          // the carrier: one object (models/carrier.js), its jets, deck equipment and the flight
          // overhead objects in it, and its places below deck (below deck, the lower decks under it:
          // zones of this world, models/composite.js)
          carrierObject({ x: 106, z: 26, params: { length: 210, beam: 48, deckHeight: 11, draft: 4, helipads: 3, boatTo: 'islet', boatLabel: 'Boat ladder: to the islet' } }),
        ],
      },
      // below deck and the lower decks are places in the carrier (lifted into zones below:
      // liftPlaces; their schematic boxes where they lie in its hull)
      // a small islet out on the reef: a log-cabin campfire in a stone ring on dry grass
      // (the old Campfire scene), a boat back to the ship and one on to the lake island
      islet: {
        name: 'Islet with a campfire',
        origin: [310, 0.32, -405], // (its voxels are finer than the island's: this puts its sea level with theirs)
        world: { size: [10, 4.5, 9], h: 0.08, ground: 'none' },
        view: { camera: [12, 5, 12], walk: true },
        proxy: { shape: 'hill', color: '#7a8a4a', height: 2, fill: 0.8, sea: 2.9 },
        weather: { humidity: 0.4, windSpeed: 0.5 },
        objects: [
          { type: 'island', params: { width: 9, depth: 8, seaLevel: 2.5, hill: 0.6, plateau: 0.35, plateauEast: 0.7, canal: false, pond: false, pierLength: 3, catacombs: '', boatTo: 'deck', boatLabel: 'Boat: back to the ship', ferryTo: 'lake', ferryLabel: 'Boat: to the lake island', hut: false, seed: 9 }, x: 5, z: 4.5 },
          { type: 'grass', params: { width: 3.6, depth: 3.2, height: 0.16, density: 0.6, moisture: 0.12, clearRadius: 0.8 }, x: 4.6, z: 5.4, y: 'auto' },
          { type: 'woodPile', params: { logs: 8, logLength: 0.8, logRadius: 0.08 }, x: 4.6, z: 5.4, y: 'auto', ignite: true },
          // the reef round it (models/seaLife.js): small fish over the shallows, crabs on its shore
          { type: 'seaLife', params: { width: 10, depth: 9, kind: 'reef', sharks: 0, schools: 1, fishPerSchool: 20, octopi: 0, seed: 2 }, x: 5, z: 4.5 },
        ],
      },
      // the lake house: a small island with a lake in it, tea on a veranda by the water (the old
      // Tea by the lake), and beside it on the shore its garden (washing line and barbecue: the
      // old Laundry on the line) and a meadow (the old Wind-driven grass fire). Places of one
      // group (neighbours: in Play the camera coming close to one makes it the one that runs),
      // in the lake house's own weather: a mild early-autumn afternoon (winter: Weather › Presets › Cold snap)
      lake: {
        name: 'Lake island: tea on the veranda',
        label: 'Lake house: tea on the veranda',
        group: 'lake',
        origin: [240, 1.8, 150], // (its sea level with the others')
        world: { size: [22, 7, 19], h: 0.1, ground: 'none' },
        view: { camera: [2.5, 1.5, -8.5], walk: true },
        proxy: { shape: 'hill', color: '#6f8f4a', height: 1.5, fill: 0.85, sea: 2.9 },
        timeScale: 1,
        weather: LAKESIDE_AUTUMN,
        objects: lakesideObjects({ boatTo: 'deck', boatLabel: 'Boat: to the ship', ferryTo: 'islet', ferryLabel: 'Boat: back to the islet' }),
      },
      // the lawn on the shore east of the lake island, a little above the water (5 cm voxels: the
      // cloth). The wash has hung on the line since lunch; the barbecue is going; half a minute in
      // a spark from it lands at the foot of the sheet and the fire runs along the line
      garden: {
        name: 'Garden: washing line and barbecue',
        label: 'Washing line & barbecue',
        group: 'lake',
        origin: [263, 3.0, 159], // (its lawn a quarter of a metre above the water)
        world: { size: [7, 3, 5], h: 0.05, ground: 'soil' },
        view: { camera: [1.2, 2.4, 6.4], walk: true, around: { y: -0.2, color: '#2c5d78' } }, // (the water round it, at the lake island's sea level)
        proxy: { sea: 0, color: '#5f8f3a', height: 0.1, fill: 1, cell: 0.1 },
        timeScale: 15,
        weatherOf: 'lake', // (the lake house's weather: set it on either)
        objects: [
          // a green, watered lawn (live grass is too wet to carry a fire; it scorches under what falls)
          { type: 'grass', params: { width: 6.8, depth: 4.8, height: 0.05, density: 0.45, moisture: 2.0, clearRadius: 0 }, x: 3.5, z: 2.5 },
          // (nearly dry after a few hours on the line; a spark from the barbecue lands at the foot of the sheet after half a minute)
          { type: 'clothesline', params: { length: 5, height: 1.9, wet: 0.2, sparkAfter: 30 }, x: 3.5, z: 2.6 },
          // the barbecue on the lawn, burning (its sparks)
          { type: 'woodPile', params: { arrangement: 'teepee', logs: 5, logLength: 0.35, logRadius: 0.035, moisture: 0.08, stones: true }, x: 2.0, z: 1.4, ignite: true },
          // a garden bench, a jerrycan by the barbecue (models/scannedProp.js)
          { type: 'scannedProp', params: { asset: 'bench' }, x: 5.5, z: 4.2, rotation: 15 },
          { type: 'scannedProp', params: { asset: 'jerrycan' }, x: 1.1, z: 3.7, rotation: 30 },
        ],
      },
      // the meadow on the shore south of the lake island: dry grass lit on its upwind edge, the wind pushing the flames
      // on towards trees and a fence (the old Wind-driven grass fire, its field and its weather:
      // a hot, dry, windy spell of its own)
      meadow: {
        name: 'Meadow by the lake house: a wind-driven grass fire',
        label: 'Meadow: grass fire',
        group: 'lake',
        origin: [258, 2.85, 170.5], // (south of the lake island, its ground level with the garden's lawn)
        world: { size: [24, 9, 14], h: 0.2 },
        view: { camera: [-10, 9, 16], around: { y: -0.05, color: '#2c5d78' } },
        proxy: { sea: 0, color: '#b8a55a', height: 0.6, fill: 1, cell: 0.2 },
        timeScale: 3,
        weather: { ...LAKESIDE_AUTUMN, ambient: 28, humidity: 0.25, windSpeed: 4, windDir: 0, sunshine: 1 },
        objects: [
          { type: 'grass', params: { width: 23, depth: 13, height: 0.4, density: 0.85, moisture: 0.07 }, x: 12, z: 7 },
          { type: 'grass', params: { width: 2, depth: 2, height: 0.05, density: 1, moisture: 0.07 }, x: 1.5, z: 7, ignite: true },
          { type: 'tree', params: { species: 'pine', height: 6, crownRadius: 1.6, foliageMoisture: 0.8 }, x: 15, z: 5 },
          { type: 'tree', params: { species: 'willow', height: 6, crownRadius: 2.2, seed: 3 }, x: 17, z: 9.5 },
          { type: 'fence', params: { length: 8 }, x: 20, z: 7, rotation: 90 },
        ],
      },
      // the street on the shore east of the lake house: a car parked in a drive burning next to
      // a wooden house (the old Car fire next to a house, ?scenario=carHouse), and a garden on a
      // dry day where the fire starts on the sofa of a brick house (the old Garden on a dry day,
      // ?scenario=neighbourhood). Each keeps its own weather and time scale.
      ...streetPlaces(),
      // east of the meadow, a field of dry grass under an oak, a weeping willow and a pine (the
      // old Oak, willow and pine in a grass fire: its field, its trees, its weather, its 4x time).
      // The grass is lit on its upwind (west) edge; the wind drives the fire under the trees. Each
      // tree is an object of its kind (models/treeObjects.js) and burns as its kind does: the
      // pine's dead lower branches and resinous needles take the fire up into its crown, the
      // willow's charred branches snap and drop burning, the oak's heavy limbs burn where they are
      trees: {
        name: 'Oak, willow and pine in a grass fire',
        label: 'Oak, willow & pine: grass fire',
        group: 'lake',
        origin: [283, 2.85, 185], // (east of the meadow, south of the street's car fire; its ground level with the meadow's)
        world: { size: [22, 11, 12], h: 0.2 },
        view: { camera: [-6, 8, 18], around: { y: -0.05, color: '#2c5d78' } },
        proxy: { sea: 0, color: '#a99a52', height: 0.6, fill: 1, cell: 0.2 },
        timeScale: 4,
        weather: { ...LAKESIDE_AUTUMN, ambient: 30, humidity: 0.25, windSpeed: 3, windDir: 0, sunshine: 1 },
        objects: [
          { type: 'grass', params: { width: 21.5, depth: 11.5, height: 0.4, density: 0.85, moisture: 0.06 }, x: 11, z: 6 },
          { type: 'grass', params: { width: 1.5, depth: 1.5, height: 0.05, density: 1, moisture: 0.06 }, x: 1.2, z: 6, ignite: true },
          { type: 'oakTree', params: { height: 8, crownRadius: 3, seed: 1 }, x: 8, z: 6 },
          { type: 'willowTree', params: { height: 7, crownRadius: 2.6, seed: 2 }, x: 13.5, z: 6 },
          { type: 'pineTree', params: { height: 9, crownRadius: 2.2, seed: 3 }, x: 18.5, z: 6 },
        ],
      },
      spaceship: {
        name: 'Spaceship in orbit',
        origin: [60, 2400, 40],
        approach: 60, // shown (and dockable) from 60 m out
        world: { size: [34, 7, 13], h: 0.2, ground: 'none' },
        weather: { ambient: 20, humidity: 0.3, windSpeed: 0, rain: 0, fog: 0 },
        view: { space: true, walk: true, camera: [-12, 10, 22] },
        proxy: { color: '#c8ccd2', height: 4.4, fill: 0.9, sea: 0.6 },
        objects: [
          { type: 'spaceship', params: {}, x: 17.5, z: 6.5 },
          { type: 'enemy', params: { count: 2, spread: 1, level: 0.9, patrol: 'route', patrolWidth: 18, patrolDepth: 1 }, x: 17.5, z: 6.5 },
        ],
      },
      // the camp island: a military base (blast walls, a gate with a guard post, the headquarters with
      // its corridor with sprinklers as a place inside, barracks, a helipad, a vehicle park) round the
      // drone camp, its solar park and wind turbine and a squad on its round; a ridge, and behind it
      // the landing ground where you are put down (src/campIsland.js)
      camp: campIslandZone(),
    },
  },
  squadRange: {
    name: 'Squad on a range: bounding overwatch',
    description: 'A fire team of sculpted, rigged soldiers (a commander, a gunner and two riflemen) advances on a threat across a desert range by bounding overwatch: one team runs or walks with rifles up to cover behind the brick walls and wooden crates while the other covers it, crouched and firing bursts (real rounds: tracers and holes in the walls), then the commander signals and they swap. On first contact, when the threat moves and when a man is down, the radio man of each team calls it in on the radio on his chest and the other team (Bravo, on the left flank) answers. The second rifleman of Bravo is a flame trooper: close to the threat he stands up and fires his flame gun (it sets the crates alight); he cannot fire it crouched. Everyone carries a compact carbine on his back. The drone operator of Alpha stays back: on contact he takes his backpack off, kneels, takes a quadcopter out, sets it down, pulls his goggles on and flies it over the threat. A rifleman throws hand grenades at the threat (the same grenades and blasts as the grenade tool). West of the walls stands a lookout: a concrete deck 3 m up on pillars with a staircase and glass rails; the gunners climb the stairs and take it as overwatch (from up there they see over the walls), and come down by the stairs when the team moves on. Throw your own grenades at them, place walls and crates (Place new object) or move the threat (tool: Squad: set the threat). The rig test page (Soldier rig test) has every animation, the hit areas and the gear on its own.',
    world: { size: [36, 5, 36], h: 0.2, ground: 'quarrySand' },
    weather: w({ ambient: 31, humidity: 0.2, windSpeed: 2 }),
    timeScale: 1,
    view: { camera: [14, 16, 26] },
    objects: [
      ...[['wall', 14.5, 23.5, 0], ['crate', 20.6, 24.2, 0], ['crate', 21.7, 24.2, 0], ['wall', 22.6, 19.5, 90], ['crate', 16.8, 19.6, 0], ['wall', 13, 16.5, 90], ['wall', 16.5, 14.4, 0],
        ['crate', 21.2, 13.8, 0], ['wall', 23.4, 10.6, 0], ['crate', 14.4, 10.2, 0], ['crate', 18.6, 9.4, 0]].map(([type, x, z, rotation]) => ({ type, params: {}, x, z, rotation })),
      // a lookout west of the walls: a deck 3 m up, its stairs coming down towards the teams
      { type: 'deck', params: {}, x: 4.5, z: 18 },
      // parkour: low walls across the way in (a 0.9 m one to vault, a 0.6 m one to step over, a
      // gap between them) and a raised concrete block 1.6 m high between the teams (climbed onto, jumped off)
      { type: 'wall', params: { length: 8, height: 0.9, thickness: 0.3 }, x: 18, z: 26.6 },
      { type: 'wall', params: { length: 4, height: 0.6, thickness: 0.3 }, x: 11, z: 26.6 },
      { type: 'wall', params: { length: 4, height: 1.6, thickness: 1, material: 'concrete' }, x: 11, z: 21.5 },
      { type: 'wall', params: { length: 4, height: 1.6, thickness: 1, material: 'concrete' }, x: 11, z: 22.5 },
      { type: 'squad', params: { unit: 'Alpha', threatX: 0, threatZ: -21, droneOperator: true }, x: 18, z: 29 },
      // a second team on the left flank: the two talk on the radio
      { type: 'squad', params: { unit: 'Bravo', threatX: 12, threatZ: -21, flameTrooper: true }, x: 6, z: 29 },
    ],
  },
  // a guarded office at night: security cameras, their power and server, mirrors and glazed doors (src/surveilScene.js)
  surveilPost: surveilScene(),
  // a breath's bubbles giving a diver away (PLAN3 EO)
  diverBubbles: {
    name: 'Bubbles on the water: two scuba divers along a channel under a guard’s eyes',
    description: 'A channel nearly 3 m deep through a meadow on a calm, bright morning. Two blue soldiers in scuba sets (fins, masks, the tanks on their backs) swim along it under water from its west end, past a red guard walking his round on the north bank. Every breath they let out rises (its bubbles growing as they rise, wobbling, breaking up) and boils up on the surface a few seconds later as a patch of foam rings, wider the deeper they are; swimming on, they leave a trail of patches. The guard notices a patch only where he is looking, by its size, how long it shows, the light and the water (calm water shows it; rain, wind and chop hide it: Weather › Rain, Wind), the sooner the more alert he is: he shouts, goes to the bank nearest it, follows the trail and fires a burst into it. The burble is heard close by. Walk in (a scuba set in your kit) and your own breath does the same. sim/waterBody.js breathOut, ai/perception.js noticePatch, render/bubbles.js.',
    world: { size: [64, 8, 36], h: 0.25, ground: 'none' },
    weather: w({ ambient: 18, humidity: 0.6, windSpeed: 0.6, windDir: 90, rain: 0, sunshine: 1, clouds: 0.1, time: 10, season: 'summer', day: 190 }),
    timeScale: 1,
    view: { camera: [40, 6.5, 31], target: [30, 3.4, 18] },
    walkStart: { p: [4, null, 18], yaw: Math.PI / 2 },
    objects: [
      { type: 'terrain', params: { width: 64, depth: 36, base: 4, surface: 'grass', moisture: 0.5, level: -0.4, seed: 4, areas: [
        // the channel along the meadow: ~2.8 m of water, steep banks
        { name: 'Channel', shape: 'rectangle', x: 0, z: 0, width: 80, depth: 12, height: -3.2, slope: 1.2, profile: 'linear', surface: 'water', level: -0.4 },
      ] }, x: 32, z: 18 },
      // the divers: two of a blue team in scuba sets, in the water at its west end, their way along it
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 2, skill: 'veteran', armour: false, packs: 'none', nvg: 'none', ropes: 0, threatX: 52, threatZ: 0, men: [
        { kit: { breather: 'scuba', diveWorn: true, fins: true, pack: 'none', armour: 'none' } },
        { kit: { breather: 'scuba', diveWorn: true, fins: true, pack: 'none', armour: 'none' } },
      ] }, x: 5, z: 18 },
      // the guard on his round along the north bank, looking over the water
      { type: 'enemy', params: { count: 1, spread: 0.5, patrol: 'route', patrolWidth: 14, patrolDepth: 1, seed: 3 }, x: 36, z: 27.5, y: 'auto' },
    ],
  },
  // the cars' mirrors and reflections by distance (PLAN3 EQ): a car park at the end of the day, a round through a mirror
  carMirrors: {
    name: 'Wing mirrors: a car park at the end of the day, and rounds through them',
    description: 'A paved car park on a summer evening, the sun low: a red saloon, the luxury SUV, a white van, a green truck and a yellow bus parked in two rows, a pond behind them. Every one has its door mirrors (and the mirror inside under the windscreen), shaped and placed by its body: a saloon’s small ones on the doors, the van’s and the truck’s tall ones on longer arms, the bus’s hanging forward of its windscreen on their long arms; each aimed for its driver’s eyes. Their glass reflects by distance (render/reflections.js): close up a real planar reflection, its sharpness by its size on the screen and the tier, nearer an image of the place round you, far off the sky’s; the water’s reflection shares the same budget. A rifle on a rest at the west end fires every 6 s at a door mirror (the saloon’s right, the van’s right, the SUV’s left): its glass bursts and the housing snaps off and hangs on its cable, swinging; a marksman’s rifle in the north corner tears the bus’s right mirror off, and it falls. The pieces of glass lie on the paving: walk up (you start by the saloon), pick one up (E) and hold it out round a corner (Z / X), or cut with it (G). Get in the saloon (E): V looks from the driver’s seat, Z / X / C (held) at the left, right and inside mirror, I / J / K / L adjust the one you look at, M folds them. F strikes a mirror; drive past another car too close and the flank takes it off. sim/carMirrors.js, render/carMirrors.js.',
    world: { size: [48, 8, 34], h: 0.25, ground: 'soil' },
    weather: w({ ambient: 20, humidity: 0.5, windSpeed: 1.5, windDir: 200, rain: 0, sunshine: 1, clouds: 0.2, time: 17.6, season: 'summer', day: 200 }),
    timeScale: 1,
    view: { camera: [12.6, 2.05, 9.6], target: [15.2, 1.55, 11.1] },
    walkStart: { p: [11, null, 9], yaw: Math.PI / 2 },
    objects: [
      // the car park (paving) and its pond (the water's reflection in the same budget)
      { type: 'terrain', params: { width: 48, depth: 34, base: 0.4, surface: 'paving', moisture: 0.1, areas: [{ name: 'Pond', shape: 'ellipse', x: -15, z: -9, width: 10, depth: 7, height: -0.6, slope: 2, surface: 'water', level: -0.12 }] }, x: 24, z: 17 },
      { type: 'car', params: { bodyColor: '#9e1b1b' }, x: 15, y: 'auto', z: 12, rotation: 0 },
      { type: 'suv', params: { bodyColor: '#1d2b3a' }, x: 15, y: 'auto', z: 19, rotation: 0 },
      { type: 'car', params: { bodyColor: '#e8e8e4', length: 5.5, width: 2.1, height: 2.6, mass: 2200 }, x: 25, y: 'auto', z: 12, rotation: 0 },
      { type: 'car', params: { bodyColor: '#3b5d3a', length: 7, width: 2.4, height: 3.0, heavy: true, powertrain: 'diesel' }, x: 26, y: 'auto', z: 19.5, rotation: 0 },
      { type: 'car', params: { bodyColor: '#d8a21c', length: 11, width: 2.5, height: 3.1, heavy: true, powertrain: 'diesel' }, x: 28, y: 'auto', z: 27, rotation: 0 },
      // a rifle on a rest: a round every 6 s at a door mirror (the saloon's right, the van's right, the SUV's left)
      { type: 'gunRest', params: { every: 6, weapon: 'rifle', spread: 0.001, aims: '15.92, 1.83, 13.21; 27.27, 2.26, 13.44; 15.85, 1.91, 18.04' }, x: 6, y: 'auto', z: 14 },
      // a marksman's: the bus's right mirror torn off
      { type: 'gunRest', params: { every: 10, weapon: 'marksman', spread: 0.001, aims: '33.82, 3.05, 28.44' }, x: 8, y: 'auto', z: 30 },
    ],
  },
  squadClash: {
    name: 'Squad against squad: two blue teams meet a red one',
    description: "Teams of two sides on a long desert range (the squad's Side param: blue fight on your side, red against you and the blue teams). Two blue fire teams, Alpha and Bravo, come down from the north; a red team, Charlie, comes up from the south. They make each other out across the range (sight, the dark, smoke and walls as ever: ai/perception.js), each team going for the nearest enemy it has seen, each man firing at the nearest he sees, with bounding overwatch between the brick walls and crates. Nobody fires at his own side, and the blue teams never at you. The red team is outnumbered two to one: its leader counts every enemy his men have seen (and the blue leaders count the teams beside them as their strength), seeing two to one he breaks contact at once, and once rounds crack past his men (pinned down) or he loses men, he calls the retreat: the word passed round, man by man back to the rally point under covering fire (ai/retreat.js). Walk in (you are blue) and help, or change a team's side in the editor.",
    world: { size: [40, 5, 80], h: 0.2, ground: 'quarrySand' },
    weather: w({ ambient: 27, humidity: 0.25, windSpeed: 1.5 }),
    timeScale: 1,
    view: { camera: [42, 30, 40] },
    objects: [
      ...[['wall', 12, 56, 0], ['wall', 28, 56, 0], ['crate', 20, 52, 0], ['wall', 8, 46, 90], ['wall', 32, 46, 90], ['wall', 20, 42, 0], ['crate', 15, 38, 0], ['crate', 25, 38, 0],
        ['wall', 12, 28, 0], ['wall', 28, 28, 0], ['crate', 20, 24, 0], ['wall', 20, 18, 0]].map(([type, x, z, rotation]) => ({ type, params: {}, x, z, rotation })),
      // blue: yours, from the north (each first towards the middle of the range: in a fight, the nearest enemy)
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', threatX: 6, threatZ: -40 }, x: 13, z: 72 },
      { type: 'squad', params: { unit: 'Bravo', side: 'blue', threatX: -6, threatZ: -40 }, x: 27, z: 72 },
      // red: from the south, one team against two (veterans)
      { type: 'squad', params: { unit: 'Charlie', side: 'red', skill: 'veteran', threatX: 0, threatZ: 40 }, x: 20, z: 6 },
    ],
  },

  armourRange: {
    movie: TANK_FILM.movie,
    name: 'Armour range: a tank, a rocket truck, a naval launcher (PLAN2 I)',
    description: 'A firing range. A main battle tank (after the Leopard 2 class) watches its sector, lays its gun on a concrete bunker 70 m off and fires every 12 s, two HE rounds and an APFSDS in turn (real ballistics, a tracer): the HE bursts on the bunker (the face broken out, the blast, fragments, fire, dust, chips), the long rod punches through it and spalls its back; shot away at its foot, the bunker comes down. Rounds that miss end in the earth berm at the end of the range. A second tank drives round the range, its gunner sweeping his sector and laying on the targets. A rocket launcher truck (after the HIMARS class) raises its pod and ripples six rockets at targets 230 m down the range every 60 s. A naval canister launcher (after the Mk 141 class) on the quay sends a missile out of each of its four canisters in turn. Walk up to the tank or the truck and take them (E): W/S, A/D (the tank turns on the spot), J/L the turret or the pod, I/K the gun, Space fires. Drive the tank through the brick wall. sim/tankDynamics.js, sim/launchers.js.',
    world: { size: [300, 16, 120], h: 1, ground: 'soil' },
    weather: w({ ambient: 16, windSpeed: 3, windDir: 0, time: 11, season: 'summer' }),
    timeScale: 1,
    view: { camera: [6, 14, 18], edge: 'grass' }, // (meadow round the range: render/edgeGround.js)
    walkStart: { p: [12, null, 52], yaw: 0 },
    objects: [
      // (phase AV) the range dressed: green grass either side of the firing lane (in the world's own
      // ground layer: no step, nothing in a line of fire), the lane itself (z 30-50, from the
      // firing point to the berm) the beaten earth the rounds fall in
      { type: 'road', params: { length: 282, width: 30, material: 'grass', color: '#5f7a3a', inGround: true, centreLine: false, posts: false }, x: 141, z: 15 },
      { type: 'road', params: { length: 282, width: 70, material: 'grass', color: '#5f7a3a', inGround: true, centreLine: false, posts: false }, x: 141, z: 85 },
      // the backstop: an earth berm across the end of the range (what misses ends in it)
      { type: 'terrain', params: { width: 16, depth: 118, base: 0.2, surface: 'soil', moisture: 0.1, areas: [{ name: 'Berm', shape: 'rectangle', x: 0, z: 0, width: 12, depth: 116, height: 9, slope: 4, profile: 'smooth', surface: 'soil' }] }, x: 290, z: 60 },
      { type: 'tank', params: { fireEvery: 12, fireAtX: 0, fireAtZ: 70, ammo: 'HE HE APFSDS' }, x: 20, z: 40, y: 'auto' },
      // a second tank driving round the range, filmed (a tracking camera, cut-aways: 🎬 Movie › ▶ Play movie)
      { type: 'tank', params: { side: 'blue', crewMen: 1, lap: TANK_LAP }, x: 30, z: 20, y: 'auto' },
      ...TANK_FILM.cameras,
      { type: 'wall', params: { length: 8, height: 3, thickness: 2, material: 'concrete' }, x: 90, z: 40, y: 'auto', rotation: 90 },
      { type: 'wall', params: { length: 6, height: 2, thickness: 0.4, material: 'brick' }, x: 40, z: 60, y: 'auto', rotation: 90 },
      { type: 'rocketTruck', params: { fireEvery: 60, fireAtX: 0, fireAtZ: 230 }, x: 20, z: 80, y: 'auto' },
      ...[[245, 74], [252, 80], [248, 88]].map(([x, z]) => ({ type: 'wall', params: { length: 5, height: 2.5, thickness: 1, material: 'concrete' }, x, z, y: 'auto', rotation: 90 })),
      { type: 'navalLauncher', params: { every: 25 }, x: 14, z: 108, y: 'auto', rotation: 90 },
      // (PLAN3 DC) on the driving tank's lap, out of the lines of fire (the firing lane is z 30-50):
      // a car across its way, crates and drums, a fence (from its start towards the bunker's flank,
      // z 21-24), crushed under its weight (sim/tankCrush.js); a small pond it wades through with a
      // bow wave and a sapling it snaps (on its way back round, z 87 and 80)
      { type: 'car', params: { bodyColor: '#7a8a96', label: 'Wreck-to-be' }, x: 60, z: 21, y: 'auto', rotation: 90 },
      { type: 'looseProps', params: { kind: 'crate', count: 3, spacing: 1.2, stack: true }, x: 70, z: 21.5, y: 'auto', rotation: 90 },
      { type: 'looseProps', params: { kind: 'drum', count: 3, spacing: 1.1 }, x: 79, z: 22.5, y: 'auto', rotation: 85 },
      { type: 'fence', params: { length: 6 }, x: 87, z: 24, y: 'auto', rotation: 75 },
      // (the pond in a low grassy bank, the world's ground being one voxel deep: its bed a metre up,
      // a metre of water in it; across the lap's leg from (110, 82) to (70, 86): it runs at z ~87)
      { type: 'terrain', params: { width: 34, depth: 28, base: 0, surface: 'grass', moisture: 0.12, areas: [{ name: 'Bank', shape: 'ellipse', x: 0, z: 0, width: 30, depth: 24, height: 2, slope: 7, surface: 'grass' }, { name: 'Pond', shape: 'ellipse', x: 0, z: 0, width: 14, depth: 8, height: -1, slope: 1.5, surface: 'water', level: 1.6 }] }, x: 90, z: 87 },
      { type: 'tree', params: { species: 'birch', height: 4, crownRadius: 1.3, seed: 5 }, x: 52.5, z: 80.3, y: 'auto' },
      // (PLAN3 DV) a furnished brick house across the leg from (122, 65) to (110, 82), its gable ends
      // square to the tank's way (out of the lines of fire, clear of the rockets' line at z 80): it
      // drives in at one end and out at the other, the walls broken out by its push (sim/crush.js
      // ramStructure), the roof and what they held coming down by their load (sim/collapse.js)
      { type: 'house', params: { width: 7, depth: 5, storeys: 1, wallMaterial: 'brick', wallThickness: 0.25, roofMaterial: 'tiles', windowsPerSide: 2, furnished: true, chimney: false }, x: 116, z: 73.5, y: 'auto', rotation: -125 },
    ],
  },
  ricochet: {
    name: 'Ricochet range: what a round does to steel, concrete, wood, sandbags, glass and water (PLAN3 BN)',
    description: 'A short range. A rifle on a rest fires a round every 0.7 s at each target in turn, and what the round does is the stuff it meets, the angle and its speed (sim/ballistics.js): off a steel plate turned nearly edge-on it glances (a ricochet: bright sparks, a whine, and the round flies on, slower and tumbling, into the backstop); square on, the plate is dented and throws a spray of sparks; a concrete slab is pitted (dust, chips and a few sparks off its aggregate) and chewed away round after round; along the long concrete wall at a graze the round skips off; the pine board lets it through (splinters out of the back) into the sandbags, which stop it in a spurt of sand; the pane breaks; the water trough throws up a column. Walk in and shoot yourself: rounds come off the walls at you too.',
    world: { size: [24, 4, 14], h: 0.1, ground: 'soil' },
    weather: w({ ambient: 18, windSpeed: 1, time: 15.5, season: 'summer' }),
    timeScale: 1,
    view: { camera: [8.5, 2.6, 13.2], target: [15, 0.8, 6], edge: 'grass' }, // (meadow round the range: render/edgeGround.js)
    walkStart: { p: [1.5, null, 8], yaw: Math.PI / 2 },
    objects: [
      { type: 'gunRest', params: { every: 0.7, weapon: 'rifle', spread: 0.002, aims: RICOCHET_AIMS }, x: 1.5, z: 7 },
      // steel: one nearly edge-on (a graze: it glances), one square on (dented, sparks)
      { type: 'rangeTarget', params: { material: 'steel', width: 2, height: 0.9, thickness: 0.1, raise: 0.35 }, x: 15, z: 2.4, rotation: RICOCHET_GRAZE },
      { type: 'rangeTarget', params: { material: 'steel', width: 0.8, height: 0.8, thickness: 0.1, raise: 0.4 }, x: 15, z: 4.3, rotation: RICOCHET_SQUARE(4.3) },
      // a pine board with sandbags behind it
      { type: 'rangeTarget', params: { material: 'pine', width: 1, height: 1, thickness: 0.2 }, x: 14, z: 6, rotation: RICOCHET_SQUARE(6) },
      { type: 'rangeTarget', params: { material: 'quarrySand', width: 1.4, height: 0.9, thickness: 0.3 }, x: 15.4, z: 6.1, rotation: RICOCHET_SQUARE(6.1) },
      // a pane on a post
      { type: 'rangeTarget', params: { material: 'glass', width: 0.7, height: 0.7, thickness: 0.1, raise: 0.5 }, x: 14, z: 7.7, rotation: RICOCHET_SQUARE(7.7) },
      // a concrete slab square on, and a long concrete wall along the line of fire (a graze)
      { type: 'rangeTarget', params: { material: 'concrete', width: 1, height: 1.4, thickness: 0.3 }, x: 15, z: 8.6, rotation: RICOCHET_SQUARE(8.6) },
      { type: 'wall', params: { length: 10, height: 1.2, thickness: 0.3, material: 'concrete' }, x: 16, z: 10.4, rotation: 0 },
      // a water trough in front
      { type: 'rangeTarget', params: { material: 'water', width: 1.6, height: 0.4, thickness: 0.15 }, x: 7, z: 5.4 },
      // the backstop
      { type: 'wall', params: { length: 13, height: 2.6, thickness: 0.4, material: 'concrete' }, x: 22.5, z: 7, rotation: 90 },
      // the range dressed (clear of every line of fire: behind the rest, beyond the long wall, along
      // the near edge): sandbags round the firing point, ammunition boxes by the rest, a rail fence
      // along the far side, rough grass, wild flowers and stones along both edges
      { type: 'rangeTarget', params: { material: 'quarrySand', width: 1.6, height: 0.55, thickness: 0.35 }, x: 0.45, z: 7, rotation: 90 },
      { type: 'rangeTarget', params: { material: 'quarrySand', width: 1.0, height: 0.45, thickness: 0.35 }, x: 1.2, z: 8.5 },
      { type: 'crate', params: { size: 0.42 }, x: 0.7, z: 5.3 },
      { type: 'crate', params: { size: 0.36 }, x: 0.65, z: 4.75, rotation: 12 },
      { type: 'fence', params: { length: 22, height: 1.1, style: 'rails' }, x: 12, z: 13.55 },
      { type: 'vegetation', params: { shape: 'rectangle', width: 24, depth: 2.4, trees: 'none', grassTufts: 7, flowers: 2, flowerColor: 'wildflowers', stones: 5, stoneSize: 0.18, ecology: 0.3, vegSeed: 5 }, x: 12, z: 12.6 },
      { type: 'vegetation', params: { shape: 'rectangle', width: 24, depth: 1.3, trees: 'none', grassTufts: 6, flowers: 1.5, flowerColor: 'wildflowers', stones: 4, stoneSize: 0.15, ecology: 0.3, vegSeed: 6 }, x: 12, z: 0.65 },
      { type: 'vegetation', params: { shape: 'rectangle', width: 1.2, depth: 9, trees: 'none', grassTufts: 5, stones: 3, stoneSize: 0.2, ecology: 0.3, vegSeed: 7 }, x: 23.4, z: 7 },
    ],
  },
  winterMorning: {
    name: 'A freezing morning: frosted cars, a driver clearing his, exhaust in the cold (sim/carWinter.js, sim/exhaust.js)',
    description: 'A clear freezing morning after a night of −7 °C, the yard under snow. The cars stood out all night: their glass is white with frost and misted inside, snow lies on their roofs and bonnets. A man comes out to the blue car, starts it (the heater and the heated rear window on), brushes the snow off and scrapes its glass, the windscreen from both sides, the rear window, his side window, and drives off; the exhaust hangs behind it as a thick white plume that drifts with the breeze. The white car has been running for a while: its heater is clearing the screen from the vents upwards and the rear window in lines. The diesel van idles darker. In the garage a car left running fills it with its fumes. Weather › Temperature: at +12 °C the plume is next to nothing; Rain: it lingers low.',
    world: { size: [36, 6, 26], h: 0.2, ground: 'soil' },
    weather: w({ ambient: -7, humidity: 0.85, windSpeed: 1.2, windDir: 30, rain: 0, fog: 0, sunshine: 1, time: 8.4, day: 20, season: 'winter', snowCover: 0.1, iceCover: 0 }),
    timeScale: 1,
    view: { camera: [-6, 4, -9], target: [14, 1, 12] },
    walkStart: { p: [12, null, 6], yaw: 0 },
    objects: [
      { type: 'car', params: { bodyColor: '#2f5fa8', frost: 'heavy', snowOnCar: 0.06, crewMen: 1, crewKind: 'civilian', crewBoard: 'walk in', driveToX: 31, driveToZ: 20 }, x: 10, z: 9, rotation: 0 },
      { type: 'car', params: { bodyColor: '#e8e8e4', frost: 'heavy', snowOnCar: 0.03, engine: 'running', engineWarm: 80, heater: 'on', rearHeat: 'on' }, x: 10, z: 13.5, rotation: 0 },
      { type: 'car', params: { bodyColor: '#7a1d1d', frost: 'heavy', snowOnCar: 0.14 }, x: 10, z: 18, rotation: 0 },
      { type: 'car', params: { bodyColor: '#c8c8c0', length: 5.2, height: 2.0, width: 2.0, powertrain: 'diesel', frost: 'light', engine: 'running', engineWarm: 30 }, x: 18, z: 4.5, rotation: 180 },
      { type: 'garage', params: { length: 6.4, width: 3.4, height: 2.5, door: 'shut' }, x: 24, z: 13, rotation: 0 },
      { type: 'car', params: { bodyColor: '#3b3b6d', frost: 'none', engine: 'running', engineWarm: 10 }, x: 24.1, z: 13, rotation: 0 },
      { type: 'tree', params: { species: 'birch', height: 7, crownRadius: 1.8, seed: 7 }, x: 3, z: 21, y: 'auto' },
      { type: 'fence', params: { length: 30, height: 1.1, style: 'rails' }, x: 17, z: 24.5 },
    ],
  },
  hailstorm: {
    name: 'Hailstorm: golf balls on a yard (PLAN3 BQ)',
    description: 'A summer afternoon and a thunderstorm cell overhead: hail the size of golf balls (50 mm, ~29 m/s, ~24 J a stone) with rain. The stones strike as projectiles (sim/hail.js, the ballistics of ice: sim/ballistics.js): the greenhouse\'s panes break one after another and its crops are shredded, the shed\'s clay tiles crack and fall, the cars are dented and a windscreen crazes, the trees are stripped of their leaves, a crow is knocked out of the air; the concrete wall shrugs it off. The people on the yard run for the shed and the greenhouse and wait under the roofs; the hail lies white on the ground and the roofs and melts in the warm air within the hour. Weather › Hail and Hailstones: try 8 mm pellets (they only bounce and lie) or 70 mm (the size of a tennis ball). Walk in: it hurts.',
    world: { size: [32, 6, 24], h: 0.2, ground: 'grass' },
    weather: w({ ambient: 22, humidity: 0.95, rain: 8, hail: 10, hailSize: 50, windSpeed: 5, windDir: 30, lightning: 1, sunshine: 0.05, time: 16, season: 'summer' }),
    timeScale: 1,
    view: { camera: [16, 7, -3] },
    walkStart: { p: [16, null, 10], yaw: 0 },
    objects: [
      { type: 'car', params: { bodyColor: '#2f5aa8' }, x: 8, z: 7, rotation: 0 },
      { type: 'car', params: { bodyColor: '#c8c8c0' }, x: 13.5, z: 6.5, rotation: 10 },
      { type: 'greenhouse', params: { length: 6, width: 3, height: 2.2 }, x: 23, z: 7 },
      { type: 'tiledShed', params: { length: 5, depth: 3, height: 2.3 }, x: 9, z: 19, rotation: 180 },
      { type: 'wall', params: { length: 4, height: 1.2, thickness: 0.4, material: 'concrete' }, x: 17, z: 3 },
      { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.4, seed: 3 }, x: 26, z: 18, y: 'auto' },
      { type: 'tree', params: { species: 'maple', height: 6, crownRadius: 2, seed: 5 }, x: 29.5, z: 13, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 7, crownRadius: 1.8, seed: 7 }, x: 3, z: 12, y: 'auto' },
      { type: 'enemy', params: { count: 3, spread: 2 }, x: 16, z: 12 },
      { type: 'animal', params: { species: 'crow', count: 4, range: 8, seed: 3 }, x: 17, z: 15 },
      { type: 'animal', params: { species: 'rabbit', count: 3, range: 6, seed: 2 }, x: 21, z: 18 },
    ],
  },
  tankDuel: {
    name: 'Tanks at war, magicians, fire support (ai/tankCrew.js, ai/magicAI.js, ai/fireSupport.js)',
    description: 'Open ground. A blue tank and a red one, each with a crew of two, the commander up in his hatch: they find each other, lay on with the rod and fire (a short halt for a long shot); hit, the commander goes down inside. Between them a blue fire team and a team of red magicians: the magicians cast at them (fire bolts, gusts, lifting a man and flinging him, fog and a blink when hurt, rain on a fire, night for the dark), and the blue team, closing in, reports it and calls the tank in on them.',
    world: { size: [360, 12, 80], h: 1, ground: 'soil' },
    weather: w({ ambient: 18, windSpeed: 3, windDir: 0, time: 15, season: 'summer' }),
    timeScale: 1,
    // (tree lines along the field's long sides, past its edge: at its metre voxels a tree is a few
    // leaf voxels, so they stand on the edge ground, drawn, not simulated: render/edgeTrees.js)
    view: { camera: [10, 7, 22], target: [60, 2, 42], edge: 'grass', edgeTrees: { kinds: ['oak', 'birch', 'oak'], sides: ['n', 's'], spacing: 8, depth: 16 } },
    walkStart: { p: [12, null, 30], yaw: Math.PI / 2 },
    objects: [
      // the ground: grassland over the soil, low rises along both edges, a churned dirt track down
      // the middle the tanks have used, a mud wallow, old shell craters (the field between the two
      // tanks kept open: their duel is down its length); a farmhouse by the track, its woodpile,
      // boulders (no tree lines: at its metre voxels a tree is a bare few leaf voxels)
      ...[90, 270].map((x, k) => ({
        type: 'terrain',
        params: {
          width: 180, depth: 80, base: 1, surface: 'grass', moisture: 0.32, seed: 3 + k, edge: 0,
          areas: [
            { name: 'Rise (north edge)', shape: 'ellipse', x: k ? 20 : -25, z: -33, width: 90, depth: 18, height: 3, slope: 12, profile: 'smooth', noise: 0.5, surface: 'grass' },
            { name: 'Rise (south edge)', shape: 'ellipse', x: k ? -30 : 35, z: 34, width: 80, depth: 16, height: 4, slope: 12, profile: 'smooth', noise: 0.5, surface: 'grass' },
            { name: 'Track', shape: 'rectangle', x: 0, z: 2 - k * 3, width: 182, depth: 5, height: 0, slope: 0, surface: 'soil' },
            { name: 'Mud', shape: 'ellipse', x: k ? -40 : 30, z: -9, width: 12, depth: 7, height: 0, slope: 0, surface: 'mud' },
            { name: 'Crater', shape: 'ellipse', x: k ? 10 : -15, z: 14, width: 7, depth: 7, height: -1, slope: 2.5, profile: 'dome', surface: 'soil' },
            { name: 'Crater 2', shape: 'ellipse', x: k ? -60 : 55, z: -18, width: 6, depth: 6, height: -1, slope: 2, profile: 'dome', surface: 'soil' },
          ],
        },
        x,
        z: 40,
      })),
      { type: 'villageHouse', params: { width: 7, depth: 5, storeys: 1, ground: 'stone', roof: 'tiles', plasterColor: 'white', seed: 21 }, x: 205, z: 12, y: 'auto', rotation: 15 },
      { type: 'woodPile', params: { arrangement: 'stack', logs: 12, logLength: 2, logRadius: 0.18, moisture: 0.2, stones: false }, x: 196, z: 16, y: 'auto' },
      ...[[64, 22, 1.4], [140, 50, 1.1], [232, 30, 1.6], [300, 60, 1.2]].map(([x, z, size], k) => ({ type: 'boulder', params: { size, seed: 31 + k }, x, z, y: 'auto' })),
      { type: 'tank', params: { side: 'blue', crewMen: 2 }, x: 20, z: 40, y: 'auto' },
      { type: 'tank', params: { side: 'red', crewMen: 2 }, x: 320, z: 44, y: 'auto', rotation: 180 },
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 4, threatX: 0, threatZ: 60 }, x: 120, z: 20 },
      { type: 'squad', params: { unit: 'Magi', side: 'red', size: 3, archetype: 'magician', skill: 'elite', threatX: 0, threatZ: -40 }, x: 150, z: 62 },
    ],
  },
  actsYard: {
    name: 'Men at work: a C4 breach, a chair, bound hands, a laser cutter, a spear, a bow (PLAN2 G)',
    description: 'A training yard. A sapper walks to the brick wall, sets his pack down, presses a charge on the wall, puts his pack back on, runs back to a safe distance and fires it: the wall blown in. A man takes his pack off and sits down on a chair. A captive stands with his hands zip-tied in front of him (cut free after a while). A man with a laser cutter cuts a slot through a concrete wall (sparks). A spearman thrusts at a target; an archer looses at another. You: 9 the laser cutter, 0 a spear, E at a chair to sit. sim/acts.js, sim/laserCutter.js.',
    world: { size: [40, 6, 26], h: 0.25, ground: 'concrete' },
    weather: w({ ambient: 18, windSpeed: 1, time: 14, season: 'summer' }),
    timeScale: 1,
    view: { camera: [20, 9, -7] },
    walkStart: { p: [20, null, 2], yaw: Math.PI },
    objects: [
      { type: 'wall', params: { length: 4, height: 2.5, thickness: 0.5, material: 'brick' }, x: 6, z: 11, y: 'auto' },
      { type: 'actor', params: { act: 'c4', delay: 2, tx: 0, tz: 6.75, th: 1.1 }, x: 6, z: 4 },
      { type: 'chair', params: { kind: 'wooden' }, x: 13, z: 8, y: 'auto' },
      { type: 'actor', params: { act: 'sit', delay: 3 }, x: 13, z: 4 },
      { type: 'actor', params: { act: 'bound', delay: 1 }, x: 18, z: 5 },
      { type: 'wall', params: { length: 3, height: 2.2, thickness: 0.25, material: 'concrete' }, x: 24, z: 9, y: 'auto' },
      { type: 'actor', params: { act: 'cutter', delay: 2, tx: 0, tz: 4.88, th: 1.0 }, x: 24, z: 4 },
      { type: 'crate', params: { size: 0.8 }, x: 30, z: 6.4, y: 'auto' },
      { type: 'actor', params: { act: 'spear', delay: 2, tz: 2.2, every: 3, weapon: 'spear' }, x: 30, z: 4 },
      { type: 'crate', params: { size: 0.9 }, x: 35, z: 18, y: 'auto' },
      { type: 'actor', params: { act: 'bow', delay: 2, tz: 14, th: 0.5, every: 5, weapon: 'bow' }, x: 35, z: 4 },
    ],
  },
  furnishedHouse: {
    name: 'The house furnished: furniture as bodies that fall, tip, break and burn (PLAN2 K)',
    description: 'A two-storey house with everything in it a rigid body: the sofa, armchairs, the dining table and its chairs, the coffee table with a vase and a bowl, the TV on its stand, bookshelves full of books (each a body), lamps lit, plants, the kitchen\'s pots, plates, glasses and kettle, the bed upstairs. Four people come in and sit down on the sofa, the armchairs and a dining chair (the seat is where the body is: a chair knocked over is not sat on). Walk into a chair and it slides; shove a bookshelf over and its books spill; throw a grenade (3) and it all flies, the china and the glass shatter, the lamps go out; set the sofa alight (the fire tool) and it burns, chars, sets the room going and collapses into embers. sim/furniture.js, models/furniturePieces.js.',
    world: { size: [18, 7, 16], h: 0.1, ground: 'soil' },
    weather: w({ ambient: 14, windSpeed: 1.5, time: 18.5, season: 'autumn', day: 290, sunshine: 0.5 }),
    timeScale: 1,
    noFire: true,
    view: { camera: [5.2, 2.3, 10.4] },
    walkStart: { p: [8.4, null, 9.6], yaw: Math.PI },
    objects: [
      { type: 'furnishedHouse', params: {}, x: 9, z: 7 },
      // (the family at home in their own clothes, not soldiers in kit: models/actor.js dress)
      { type: 'actor', params: { act: 'sit', delay: 2, dress: 'civilian' }, x: 6.6, z: 6.4, y: 0.1 },
      { type: 'actor', params: { act: 'sit', delay: 4, dress: 'civilian' }, x: 7.6, z: 5.6, y: 0.1 },
      { type: 'actor', params: { act: 'sit', delay: 3, dress: 'civilian' }, x: 11.6, z: 7.6, y: 0.1 },
      { type: 'actor', params: { act: 'sit', delay: 5, dress: 'civilian' }, x: 8.2, z: 9.4, y: 3.0 },
    ],
  },
  // (built by an AI client through the editor's MCP tools alone: PLAN3 FR, scripts/mcp-showcase.mjs)
  rescueTeam: RESCUE_TEAM,
  heliTreeFall: HELI_TREE_FALL_SCENE,
  gravityLab: {
    name: 'Gravity zones: weightless, the moon, sideways (PLAN2 F)',
    description: 'Three bays, each with its own gravity: weightless (the shards of its window and the leaves of its maple drift off and keep drifting; walk in and you float: Space up, C down), the moon\'s 1.6 m/s² (they sink slowly, bounce high) and a field pulling sideways (everything lands on one side). The windows break by themselves one after another; throw a grenade (3) at the crates. A guard walks his rounds into the weightless bay and floats off, tumbling slowly, treading the air, grabbing at what he drifts past. A fountain in each bay (its jet as high as the pull there lets it: weightless it slows and hangs as a cloud of drops, and the basin’s water lifts out as globes drifting about the bay; on the moon it rises slowly and falls back slowly; sideways it arcs off to the side). A brazier burns in each bay: weightless its flame is a ball round the coals, its smoke hanging round it; on the moon a short slow flame; sideways the flame and its smoke lean away from the pull. Edit world › Gravity zone: a box or a sphere, its strength and direction. sim/gravity.js.',
    world: { size: [36, 12, 16], h: 0.2, ground: 'concrete' },
    // (a light air: the flames and the smoke show what the pull does with them, not the wind)
    weather: w({ ambient: 14, windSpeed: 0.8, windDir: 90, time: 15, season: 'autumn', day: 300 }),
    timeScale: 1,
    view: { camera: [18, 5, 24] },
    walkStart: { p: [18, null, 3], yaw: Math.PI / 2 },
    objects: [
      // weightless
      { type: 'gravityZone', params: { shape: 'box', width: 11, height: 14, depth: 16, strength: 0, edge: 0.5 }, x: 7, z: 8, y: -2 },
      { type: 'crate', params: { size: 0.8 }, x: 5, z: 9, y: 'auto' },
      { type: 'crate', params: { size: 0.8 }, x: 6, z: 9, y: 'auto' },
      { type: 'crate', params: { size: 0.6 }, x: 5.5, z: 9, y: 0.9 },
      { type: 'window', params: { width: 1.4, height: 1.6, glass: 'float', frame: 'aluminium', frameWidth: 0.05, inlets: 'grid', cols: 2, rows: 2, breakAt: 5 }, x: 9, z: 6, y: 0.8 },
      { type: 'tree', params: { species: 'maple', height: 4.5, crownRadius: 1.6, seed: 7 }, x: 8, z: 12, y: 'auto' },
      // a guard on his rounds into it (he floats off his feet, drifts, grabs a hold: sim/zoneBodies.js) and a fountain (its jet a stream of globes, its basin lifting out)
      { type: 'enemy', params: { count: 1, spread: 0, patrol: 'route', patrolWidth: 14, patrolDepth: 1 }, x: 11, z: 4 },
      { type: 'waterJet', params: { radius: 0.8, height: 2.5, rate: 1 }, x: 4, z: 4 },
      // (a brazier in each bay: its flame as the pull there makes it, sim/simulation.js heaters, sim/timeZones.js zoneAirVelocity)
      { type: 'brazier', params: { height: 0.9, radius: 0.4, smoke: 0.8 }, x: 4.5, z: 7 },
      // the moon's pull
      { type: 'gravityZone', params: { shape: 'box', width: 11, height: 14, depth: 16, strength: 1.62, dirY: -1, edge: 0.5 }, x: 18, z: 8, y: -2 },
      { type: 'crate', params: { size: 0.8 }, x: 16, z: 9, y: 'auto' },
      { type: 'crate', params: { size: 0.8 }, x: 17, z: 9, y: 'auto' },
      { type: 'crate', params: { size: 0.6 }, x: 16.5, z: 9, y: 0.9 },
      { type: 'window', params: { width: 1.4, height: 1.6, glass: 'float', frame: 'aluminium', frameWidth: 0.05, inlets: 'grid', cols: 2, rows: 2, breakAt: 8 }, x: 20, z: 6, y: 0.8 },
      { type: 'tree', params: { species: 'maple', height: 4.5, crownRadius: 1.6, seed: 18 }, x: 19, z: 12, y: 'auto' },
      { type: 'waterJet', params: { radius: 0.8, height: 2.5, rate: 1 }, x: 15, z: 4 },
      { type: 'brazier', params: { height: 0.9, radius: 0.4, smoke: 0.8 }, x: 15.5, z: 7 },
      // pulled sideways
      { type: 'gravityZone', params: { shape: 'box', width: 11, height: 14, depth: 16, strength: 9.81, dirX: 1, dirY: -0.4, edge: 0.5 }, x: 29, z: 8, y: -2 },
      { type: 'crate', params: { size: 0.8 }, x: 27, z: 9, y: 'auto' },
      { type: 'crate', params: { size: 0.8 }, x: 28, z: 9, y: 'auto' },
      { type: 'crate', params: { size: 0.6 }, x: 27.5, z: 9, y: 0.9 },
      { type: 'window', params: { width: 1.4, height: 1.6, glass: 'float', frame: 'aluminium', frameWidth: 0.05, inlets: 'grid', cols: 2, rows: 2, breakAt: 11 }, x: 31, z: 6, y: 0.8 },
      { type: 'tree', params: { species: 'maple', height: 4.5, crownRadius: 1.6, seed: 29 }, x: 30, z: 12, y: 'auto' },
      { type: 'waterJet', params: { radius: 0.8, height: 2.5, rate: 1 }, x: 26, z: 4 },
      { type: 'brazier', params: { height: 0.9, radius: 0.4, smoke: 0.8 }, x: 32.5, z: 7 },
    ],
  },
  timeLab: {
    name: 'Time zones: a stasis, a slow bubble, a fast one',
    description: 'Three bubbles of time of their own, each sunk into the ground round what it holds. In the stasis (left), which comes on after six seconds, a fountain’s jet arcs in from outside and stops where it enters: its drops hang in the air at the top of the arc, more and more, and a log stack burning since the start stands frozen in its flame. In the slow one (middle, a quarter speed) a stack burns at a crawl, its smoke rising slowly; a rifle on its rest fires across it, and in the bubble’s deep core (a hundredth of a speed and less) its rounds crawl, seen, then crack on at full speed out of the far side; a guard on his rounds (ear defenders on: the shots do not draw him) slows as he walks through it. In the fast one (right, twice as fast) a maple sheds its leaves in the wind at double time, a stack burns out twice as fast and what moves leaves trails. Each bubble tinted through and its edge shimmering: blue slow, ice stasis, warm fast; sounds from inside are pitched down or up. Edit world › Time zone: its shape, size, rate, edge and when it comes on. sim/timeZones.js.',
    world: { size: [36, 12, 16], h: 0.2, ground: 'concrete' },
    // (a breeze, blowing away from the view: the fast bubble doubles it, and the smoke blown at the camera hid the bubbles)
    weather: w({ ambient: 14, windSpeed: 2.5, windDir: 270, time: 15, season: 'autumn', day: 300 }),
    timeScale: 1,
    view: { camera: [18, 6, 26] },
    walkStart: { p: [18, null, 2], yaw: Math.PI / 2 },
    // (a sphere's middle is its object's y + the ground + half its width: each sunk so that it stands
    // about a metre or so over the ground round its props, test/timeZones.test.js)
    objects: [
      // stasis: its middle (7, 1, 8), 4 m round; on after 6 s (the fire burning by then)
      { type: 'timeZone', params: { shape: 'sphere', width: 8, rate: 0, edge: 0.8, delay: 6 }, x: 7, z: 8, y: -3.2 },
      // (its basin 2 m outside the bubble, its jet leaning in: the arc rises outside it and stops at its top where it enters, its drops hung there)
      { type: 'waterJet', params: { radius: 0.7, height: 3, rate: 1.2, lean: 30 }, x: 1.2, z: 8 },
      { type: 'woodPile', params: { arrangement: 'stack', logs: 8, logLength: 0.8, logRadius: 0.08, stones: false, kindling: true }, x: 8, z: 8.5, ignite: true },
      // slow: its middle (18, 1.4, 7.5), 5 m round; its core on the rifle's line (18, 1.4, 6), 1.2 m round, a crawl
      { type: 'timeZone', params: { shape: 'sphere', width: 10, rate: 0.25, edge: 1 }, x: 18, z: 7.5, y: -3.8 },
      { type: 'timeZone', params: { shape: 'sphere', width: 2.4, rate: 0.004, edge: 0.8 }, x: 18, z: 6, y: 0 },
      { type: 'woodPile', params: { arrangement: 'stack', logs: 8, logLength: 0.8, logRadius: 0.08, stones: false, kindling: true }, x: 18, z: 10, ignite: true },
      { type: 'gunRest', params: { every: 1.5, weapon: 'rifle', spread: 0.002, aims: '25.5, 1.3, 6' }, x: 11, z: 6 },
      { type: 'rangeTarget', params: { material: 'steel', width: 0.8, height: 0.8, thickness: 0.1, raise: 0.4 }, x: 25.8, z: 6, rotation: 90 },
      // (his round back and forth through the slow bubble's middle, clear of the stasis and the fast one)
      { type: 'enemy', params: { count: 1, spread: 0, hearing: 0, patrolPath: '-5.5,0; 6.5,0', patrolOrder: 'back and forth' }, x: 18, z: 8.5 },
      // fast: its middle (30, 1.5, 8), 4.5 m round
      { type: 'timeZone', params: { shape: 'sphere', width: 9, rate: 2, edge: 0.8 }, x: 30, z: 8, y: -3.2 },
      { type: 'tree', params: { species: 'maple', height: 4.5, crownRadius: 1.6, seed: 31 }, x: 30, z: 9, y: 'auto' },
      { type: 'woodPile', params: { arrangement: 'stack', logs: 8, logLength: 0.8, logRadius: 0.08, stones: false, kindling: true }, x: 28.5, z: 7, ignite: true },
    ],
  },
  skyValley: {
    name: 'Clouds over a valley, a shower on the hill, fog below (PLAN2 E)',
    description: 'Fair-weather cumulus drifting over hills on a breezy summer day, their shadows sweeping across the ground. A shower hangs over the east hill (rain there, dry beside it), snow falls on the top of the west hill in its own cold air and lies over its eternal snow (thinning in patches down to its snow line, less on the steep faces, drifted in the lee; on the crowns and boughs of its trees), fog lies in the valley (walk down into it and the air closes round you). Weather › Clouds: their cover, kind (cumulus, stratus, storm) and height. Add your own zone in Edit world › Weather zone. sim/clouds.js, sim/weatherZones.js.',
    world: { size: [160, 24, 120], h: 1, ground: 'soil' },
    weather: w({ ambient: 21, humidity: 0.6, windSpeed: 9, windDir: 20, time: 13, day: 200, season: 'summer', sunshine: 0.7, clouds: 0.55, cloudKind: 'cumulus', cloudBase: 900 }),
    timeScale: 1,
    view: { camera: [80, 34, 150] },
    walkStart: { p: [80, null, 100], yaw: -Math.PI / 2 },
    objects: [
      { type: 'terrain', params: { width: 160, depth: 120, base: 2, surface: 'grass', moisture: 0.3, areas: [
        { name: 'East hill', shape: 'ellipse', x: 42, z: -14, width: 46, depth: 40, height: 13, slope: 16, noise: 0.3, surface: 'grass' },
        // (its top in eternal snow: above a ragged snow line, less on its steep faces, more in the wind's lee: models/terrainCharacter.js, sim/snow.js spreadSnow)
        { name: 'West hill', shape: 'ellipse', x: -46, z: 8, width: 50, depth: 46, height: 10, slope: 15, noise: 0.3, surface: 'grass', character: 'eternalSnow', snowLine: 6.5, glacier: 30, snow: 0.35 },
        { name: 'Valley', shape: 'rectangle', x: 0, z: 0, width: 26, depth: 120, height: -1.5, slope: 8, surface: 'grass' },
      ] }, x: 80, z: 60 },
      { type: 'weatherZone', params: { width: 46, depth: 40, edge: 10, rain: 14, fog: -1, windSpeed: -1 }, x: 122, z: 46 },
      // the west hill's top in its own cold air: a snow shower, the snow lying (sim/weatherZones.js, sim/snow.js)
      { type: 'weatherZone', params: { width: 40, depth: 36, edge: 8, rain: 8, temperature: -5, fog: -1, windSpeed: -1 }, x: 34, z: 68 },
      { type: 'weatherZone', params: { width: 30, depth: 110, edge: 8, rain: -1, fog: 0.85, fogHeight: 7, windSpeed: -1 }, x: 80, z: 60 },
      { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2, seed: 1 }, x: 28, z: 70, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 8, crownRadius: 2.4, seed: 2 }, x: 34, z: 80, y: 'auto' },
      { type: 'tree', params: { species: 'maple', height: 9, crownRadius: 2.8, seed: 3 }, x: 22, z: 62, y: 'auto' },
      { type: 'tree', params: { species: 'pine', height: 7, crownRadius: 2, seed: 4 }, x: 126, z: 40, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 2.4, seed: 5 }, x: 118, z: 52, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 9, crownRadius: 2.8, seed: 6 }, x: 132, z: 56, y: 'auto' },
      { type: 'tree', params: { species: 'maple', height: 7, crownRadius: 2, seed: 7 }, x: 70, z: 30, y: 'auto' },
      { type: 'tree', params: { species: 'pine', height: 8, crownRadius: 2.4, seed: 8 }, x: 92, z: 95, y: 'auto' },
    ],
  },
  windowEntry: {
    name: 'Office block: in through the windows off the roof',
    description: 'An office block (a simple shell: two storeys, the upper one glazed on its east side) at dusk. A blue fire team on its flat roof with the objective in the room under it: the leader signals a window entry; each man with a rope goes to the edge over his window, ties it off and throws it down; they go over together, down the wall, and hang braced beside the panes; each sets a glass breaker on his pane, and on "Go!" the panes shatter at once and they go in through the openings; the others follow down the ropes; inside each takes his side of the window, weapon up, and the leader calls the room clear (ai/windowEntry.js). Set the Window entry of the squad to "swing" (or take away its glass breakers) and they go in by force: a swing out from the wall and back in through the glass feet first. The leader carries a flare gun (sim/signalFlares.js) and a laser designator (ai/laserMark.js); a second blue team waits on the ground to the east.',
    world: { size: [40, 11, 24], h: 0.2, ground: 'concrete' },
    weather: w({ ambient: 17, humidity: 0.5, windSpeed: 1.5, time: 20.2, season: 'summer' }),
    timeScale: 1,
    view: { camera: [27, 7.5, 21], target: [15, 5, 11] },
    walkStart: { p: [24, null, 17], yaw: -2.2 },
    objects: [
      { type: 'officeShell', params: { width: 10, depth: 10, storeys: 2 }, x: 10, z: 12 },
      ...officeWindows({ width: 10, depth: 10, storeys: 2 }, 10, 12, { sides: ['+x'], storeys: [0, 1] }),
      ...officeWindows({ width: 10, depth: 10, storeys: 2 }, 10, 12, { sides: ['+z'], storeys: [0, 1], glass: 'laminated' }),
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', threatX: 1, threatZ: 0, threatDown: 3.2, level: 7.0, ropes: 4, glassBreakers: true, flareGun: true, training: 'elite' }, x: 10, z: 12 },
      { type: 'squad', params: { unit: 'Bravo', side: 'blue', threatX: -8, threatZ: 0, size: 2 }, x: 33, z: 12 },
    ],
  },
  windowEntryNight: {
    name: 'Office block at night: in through the glass by force, flares',
    description: 'The office block of the window entry at night. The blue team on the roof carries no glass breakers: on "Go!" each man pushes off, swings out from the wall on his rope and comes back in through the pane feet first (ai/windowEntry.js, ai/rope.js). The leader carries a flare gun (sim/signalFlares.js): an illumination flare lights the ground under it for everyone, a red star calls the second team.',
    world: { size: [40, 11, 24], h: 0.2, ground: 'concrete' },
    weather: w({ ambient: 12, humidity: 0.6, windSpeed: 2, time: 23.5, season: 'summer' }),
    timeScale: 1,
    view: { camera: [27, 7.5, 21], target: [15, 5, 11] },
    walkStart: { p: [24, null, 17], yaw: -2.2 },
    objects: [
      { type: 'officeShell', params: { width: 10, depth: 10, storeys: 2 }, x: 10, z: 12 },
      ...officeWindows({ width: 10, depth: 10, storeys: 2 }, 10, 12, { sides: ['+x'], storeys: [0, 1], glass: 'float' }),
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', threatX: 1, threatZ: 0, threatDown: 3.2, level: 7.0, ropes: 4, windowEntry: 'swing', flareGun: true }, x: 10, z: 12 },
      { type: 'squad', params: { unit: 'Bravo', side: 'blue', threatX: -8, threatZ: 0, size: 2, flareGun: true }, x: 33, z: 12 },
    ],
  },
  glassGallery: {
    name: 'The glass gallery: light and shards (PLAN2 D, PLAN3 DM)',
    description: 'A long, still, dusty hall on a summer morning, its south wall a window of each kind: float glass in a wooden frame of four panes, a tempered pane in aluminium, laminated in steel, frosted glass, leaded diamond quarries, thick bullseye glass, a gothic lancet of stained glass in stone tracery, a rose window. The sun comes through each its own way and lies on the floor: a sharp clear patch through the float glass, a soft glow through the frosted, the lattice of the cames through the quarries, the bullseye’s light gathered into bright rippling lines, the stained glass’s colours in pools that creep over the floor with the sun; the beams stand in the air because the hall is dusty (a weather zone’s dust: in clean air they are not seen; outdoors fog, mist, rain or smoke show them). From the 40th second the panes break one after another, each by its glass: float in long shards, tempered in a burst of small cubes, laminated crazes and stays, stained glass in coloured pieces; the shards fall, bounce and lie, each heard. Walk over them and they crunch (barefoot they cut; crawling, your hands); E picks up a shard a hand across: hold it out at a corner with Z / X to look round it. Add one in Edit world › Window: its frame, inlets, glass, shape. sim/windows.js, sim/glassHurt.js, render/windows.js, render/glassLight.js.',
    world: { size: [24, 5, 14], h: 0.1, ground: 'concrete' },
    weather: w({ ambient: 19, windSpeed: 1, time: 10.5, season: 'summer' }),
    timeScale: 1,
    view: { camera: [6, 2.1, 2.2], target: [13, 0.4, 7.2] },
    walkStart: { p: [9, null, 3.5], yaw: Math.PI },
    objects: [
      { type: 'wall', params: { length: 20, height: 3.4, thickness: 0.3, material: 'brick' }, x: 12, z: 8, y: 'auto' },
      // (the hall behind it: its back and end walls, its roof; its air still and dusty: a zone's dust, an ellipse round it)
      { type: 'wall', params: { length: 20, height: 3.4, thickness: 0.3, material: 'brick' }, x: 12, z: 1.2, y: 'auto' },
      { type: 'wall', params: { length: 7.1, height: 3.4, thickness: 0.3, material: 'brick' }, x: 2.15, z: 4.6, y: 'auto', rotation: 90 },
      { type: 'wall', params: { length: 7.1, height: 3.4, thickness: 0.3, material: 'brick' }, x: 21.85, z: 4.6, y: 'auto', rotation: 90 },
      { type: 'wall', params: { length: 20, height: 0.25, thickness: 7.4, material: 'concrete' }, x: 12, z: 4.6, y: 3.4 },
      { type: 'weatherZone', params: { width: 30, depth: 13, edge: 0.3, dust: 0.5 }, x: 12, z: 4.6 },
      { type: 'window', params: { width: 1.2, height: 1.4, glass: 'float', frame: 'wood', frameWidth: 0.08, inlets: 'grid', cols: 2, rows: 2, wall: 0.4, breakAt: 40 }, x: 3.4, z: 8, y: 0.9 },
      { type: 'window', params: { width: 1.2, height: 1.4, glass: 'tempered', frame: 'aluminium', frameWidth: 0.05, inlets: 'single', wall: 0.4, breakAt: 43 }, x: 5.7, z: 8, y: 0.9 },
      { type: 'window', params: { width: 1.2, height: 1.4, glass: 'laminated', frame: 'steel', frameWidth: 0.05, inlets: 'single', wall: 0.4, breakAt: 46 }, x: 8, z: 8, y: 0.9 },
      { type: 'window', params: { width: 1.2, height: 1.4, glass: 'frosted', frame: 'wood', frameWidth: 0.06, inlets: 'single', wall: 0.4 }, x: 10.3, z: 8, y: 0.9 },
      { type: 'window', params: { width: 1, height: 1.6, glass: 'float', frame: 'lead', frameWidth: 0.04, inlets: 'diamonds', wall: 0.4, breakAt: 49, tint: '#e4ead8' }, x: 12.5, z: 8, y: 0.8 },
      { type: 'window', params: { width: 1.2, height: 1.4, glass: 'thick', frame: 'wood', frameWidth: 0.07, inlets: 'grid', cols: 2, rows: 2, wall: 0.4 }, x: 14.7, z: 8, y: 0.9 },
      { type: 'window', params: { width: 1, height: 2.6, shape: 'lancet', glass: 'stained', frame: 'stone', frameWidth: 0.1, inlets: 'grid', cols: 2, rows: 3, wall: 0.4, breakAt: 52 }, x: 17, z: 8, y: 0.6 },
      { type: 'window', params: { width: 1.9, height: 1.9, shape: 'rose', glass: 'stained', frame: 'stone', frameWidth: 0.1, wall: 0.4 }, x: 19.7, z: 8, y: 1.2 },
    ],
  },
  rainyYard: {
    name: 'A yard in the rain (PLAN2 C)',
    description: 'An autumn afternoon of steady rain: the paving and the lawn darkened and glossy, the water standing in the hollows and running together (it rained before: 18 mm), rings on the pond and the puddles, splashes round you, the beads on the car windows gathering and running down, the leaves twitching under the drops and beaten off. Stop the rain (Weather › Rain) and watch it soak away and dry. sim/rainPuddles.js, sim/glassDrops.js.',
    world: { size: [40, 6, 30], h: 0.25, ground: 'soil' },
    weather: w({ ambient: 11, humidity: 0.95, windSpeed: 3, windDir: 30, rain: 12, fog: 0.1, sunshine: 0.15, time: 15, season: 'autumn', day: 290, rainFallen: 22 }),
    timeScale: 1,
    view: { camera: [21, 4.5, 33] },
    walkStart: { p: [17, null, 24], yaw: -Math.PI / 2 },
    objects: [
      { type: 'terrain', params: { width: 40, depth: 30, base: 0.5, surface: 'grass', moisture: 0.3, areas: [
        { name: 'Yard', shape: 'rectangle', x: -8, z: 4, width: 18, depth: 13, height: 0, slope: 0, surface: 'paving' },
        { name: 'Dip in the yard', shape: 'ellipse', x: -12, z: 6, width: 3.4, depth: 2.2, height: -0.25, slope: 1, surface: 'paving' },
        { name: 'Hollow', shape: 'ellipse', x: 6, z: -6, width: 4.5, depth: 3.2, height: -0.25, slope: 2, surface: 'mud' },
        { name: 'Pond', shape: 'ellipse', x: 12, z: 7, width: 7, depth: 5, height: -1, slope: 2, surface: 'water', level: -0.2 },
      ] }, x: 20, z: 15 },
      { type: 'suv', params: { side: 'blue', crewMen: 0 }, x: 13, z: 20, y: 'auto', rotation: 0 },
      { type: 'tree', params: { species: 'maple', height: 6.5, crownRadius: 2.4, seed: 3 }, x: 27, z: 6, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 7.5, crownRadius: 2.8, seed: 1 }, x: 6, z: 7, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 7, crownRadius: 1.7, seed: 5 }, x: 35, z: 24, y: 'auto' },
    ],
  },
  orchard: {
    name: 'Orchard in autumn: leaves through the year (PLAN2 B)',
    description: 'Oaks, maples, birches, a plane, apple trees and a pine in a blustery autumn: the maples gone red, the birches yellow, the leaves letting go in the gusts, fluttering down and lying round the trees, whirled up again and blown along when the wind gets under them (wet ones stick after rain), the rustle of it. Weather › Season (or the date): bare in winter (an oak keeps some brown leaves), fresh green and apple blossom in spring, its petals beaten off by rain and wind. Its calendar per kind: sim/foliage.js.',
    world: { size: [60, 12, 40], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 9, humidity: 0.75, windSpeed: 7, windDir: 20, time: 14, season: 'autumn', day: 300 }),
    timeScale: 1,
    view: { camera: [30, 6, 46] },
    walkStart: { p: [30, null, 35], yaw: -Math.PI / 2 },
    objects: [
      { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 3, seed: 1 }, x: 10, z: 12, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 7.5, crownRadius: 2.8, seed: 2 }, x: 30, z: 26, y: 'auto' },
      { type: 'tree', params: { species: 'maple', height: 6.5, crownRadius: 2.4, seed: 3 }, x: 20, z: 9, y: 'auto' },
      { type: 'tree', params: { species: 'maple', height: 6, crownRadius: 2.2, seed: 4 }, x: 40, z: 13, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 8, crownRadius: 1.8, seed: 5 }, x: 14, z: 27, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 7.5, crownRadius: 1.7, seed: 6 }, x: 46, z: 26, y: 'auto' },
      { type: 'tree', params: { species: 'apple', height: 4, crownRadius: 1.9, seed: 7 }, x: 26, z: 17, y: 'auto' },
      { type: 'tree', params: { species: 'apple', height: 3.8, crownRadius: 1.8, seed: 8 }, x: 34, z: 18, y: 'auto' },
      { type: 'tree', params: { species: 'plane', height: 9, crownRadius: 3, seed: 9 }, x: 52, z: 10, y: 'auto' },
      { type: 'tree', params: { species: 'pine', height: 7, crownRadius: 1.6, seed: 10 }, x: 6, z: 30, y: 'auto' },
    ],
  },
  forestFloor: {
    name: 'The forest floor on a dewy morning: mushrooms, wildflowers, webs (PLAN3 BP)',
    description: 'A wood’s edge at sunrise, the air at its dew point. Under the oaks, pines and birches the floor is litter, and in it mushrooms grow where it is shady and damp: fly agarics and porcini under the pines, chanterelles under the broadleaves, honey fungus in clusters on a fallen log and brackets on its side, a fairy ring out in the grass. The meadow in front is in the sun: daisies, poppies, cornflowers, buttercups, clover, foxgloves at the edge of the shade, tussocks and seed heads. Spider webs hang in the lower branches and the shrubs, beaded with dew that glints in the low sun; a spider sits in some. Walk through one and it tears; a fire wilts and burns the plants. models/vegetation.js (mushrooms, grassTufts, wildflowers, deadWood, webs), sim/groundCover.js, render/groundCover.js, render/webs.js.',
    world: { size: [34, 10, 26], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 9, humidity: 0.97, windSpeed: 1, windDir: 200, fog: 0.08, time: 7, season: 'summer', day: 200 }),
    timeScale: 1,
    view: { camera: [17, 1.6, 24], target: [12, 0.8, 12] },
    walkStart: { p: [18, null, 22], yaw: -Math.PI / 2 },
    objects: [
      ...[[5, 5, 'oak'], [10, 4, 'pine'], [15.5, 5.5, 'birch'], [21, 4.5, 'oak'], [26, 6, 'pine'], [7.5, 10, 'birch'], [24, 10.5, 'birch'], [30, 4, 'oak']].map(([x, z, species], k) => ({ type: 'tree', params: { species, height: species === 'birch' ? 7.5 : 7, crownRadius: species === 'pine' ? 1.7 : 2.6, seed: k + 3 }, x, z, y: 'auto' })),
      ...[[12.5, 9.5], [19, 10], [3, 11], [28, 11]].map(([x, z], k) => ({ type: 'tree', params: { species: 'shrub', height: 1.7, crownRadius: 1, seed: 30 + k }, x, z, y: 'auto' })),
      { type: 'deadWood', params: { kind: 'log', length: 3.4, radius: 0.22, decay: 0.8, seed: 2 }, x: 13, z: 7.5, y: 'auto', rotation: 15 },
      { type: 'deadWood', params: { kind: 'stump', length: 0.5, radius: 0.25, decay: 0.7, seed: 3 }, x: 18.5, z: 7, y: 'auto' },
      { type: 'deadWood', params: { kind: 'log', length: 2.2, radius: 0.16, decay: 0.6, seed: 4 }, x: 27, z: 8, y: 'auto', rotation: 70 },
      { type: 'vegetation', params: { shape: 'rectangle', width: 33, depth: 25, trees: 'none', mushrooms: 0.8, grassTufts: 2.5, flowers: 3, flowerColor: 'wildflowers', webs: 6, vegSeed: 3 }, x: 17, z: 13 },
    ],
  },
  k9: {
    name: 'K9: a patrol with its dog (PLAN3 U)',
    description: 'A meadow with a copse and a wall. A patrol of two (red) walks its round with their German shepherd at heel. Let them see you and slip away out of sight: the dog is put on your track and follows your scent over grass and stone to where you hide, sits and barks; set on you, it runs you down and holds you. Downwind of it, it smells you from far off; upwind, only close. sim/dogs.js, render/dogs.js.',
    world: { size: [70, 8, 50], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 14, humidity: 0.6, windSpeed: 3, windDir: 180, time: 10, season: 'summer' }),
    view: { camera: [20, 8, 44] },
    walkStart: { p: [62, null, 44], yaw: Math.PI },
    objects: [
      { type: 'vegetation', params: { shape: 'ellipse', width: 18, depth: 14, trees: 'mix: temperate', treeDensity: 6, treeAge: 30, shrubs: 6, vegSeed: 4 }, x: 50, z: 14 },
      { type: 'wall', params: { length: 12, height: 1.6, thickness: 0.5, material: 'stone' }, x: 30, z: 36, y: 'auto' },
      { type: 'squad', params: { unit: 'Alpha', size: 2, threatX: 0, threatZ: 0, patrolPath: '0,0; 20,0; 20,14; 0,14' }, x: 12, z: 12 },
      { type: 'dog', params: { name: 'Rex', breed: 'shepherd', unit: 'Alpha', start: 'heel' }, x: 13, z: 12 },
    ],
  },
  wildlife: {
    name: 'Wildlife: rabbits, squirrels, cats, mice, snakes, birds and a tiger',
    description: 'A summer meadow by a copse. Rabbits graze in the open and sit up with their ears up; squirrels forage under the trees and sit up on their haunches to eat; a tabby and a ginger cat doze on a crate and a low wall, groom, wander. Walk out to them: a rabbit thumps, freezes, then flees zigzagging to cover; a squirrel darts up the nearest trunk and out along a branch; the cats keep their distance or hide behind a tree. Mice scurry along the low wall in darts and freeze, and are gone into their nest when you come; an adder basks on a warm stone (step too close: it coils, rises and strikes; it never follows you), a grass snake slithers off through the grass; pigeons and crows walk and peck on the meadow and lift off together at a shot or at you, wheel round and settle elsewhere (on the wall, in a tree); a buzzard soars in circles overhead. A shot scatters them all. At the far end of the meadow a tiger is set to hunt: it stalks you low and slow, round to downwind of you (the wind blows from the west), charges, pounces and bites. sim/animals.js, render/animals.js.',
    world: { size: [90, 10, 60], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 20, humidity: 0.5, windSpeed: 3, windDir: 0, time: 9, season: 'summer' }),
    view: { camera: [30, 9, 58] },
    walkStart: { p: [12, null, 54], yaw: Math.PI },
    objects: [
      { type: 'vegetation', params: { shape: 'ellipse', width: 22, depth: 16, trees: 'mix: temperate', treeDensity: 5, treeAge: 35, shrubs: 6, vegSeed: 7 }, x: 22, z: 14 },
      { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 3, seed: 1 }, x: 46, z: 30, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 7.5, crownRadius: 2.8, seed: 2 }, x: 58, z: 18, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 8, crownRadius: 1.8, seed: 5 }, x: 36, z: 42, y: 'auto' },
      { type: 'wall', params: { length: 8, height: 0.9, thickness: 0.4, material: 'stone' }, x: 14, z: 40, y: 'auto' },
      { type: 'crate', params: { size: 0.8 }, x: 20, z: 46, y: 'auto' },
      { type: 'animal', params: { species: 'rabbit', count: 7, range: 14, seed: 4 }, x: 38, z: 34 },
      { type: 'animal', params: { species: 'squirrel', coat: 'red', count: 2, range: 6, seed: 2 }, x: 22, z: 16 },
      { type: 'animal', params: { species: 'squirrel', coat: 'grey', count: 1, range: 6, seed: 5 }, x: 47, z: 28 },
      { type: 'animal', params: { species: 'cat', coat: 'tabby', range: 8, seed: 3 }, x: 16, z: 42 },
      { type: 'animal', params: { species: 'cat', coat: 'ginger', range: 8, seed: 6 }, x: 22, z: 46 },
      { type: 'animal', params: { species: 'tiger', hunts: true, range: 10, seed: 1 }, x: 82, z: 10 },
      // mice along the wall, snakes (an adder on its warm stone), birds (a flock of pigeons, crows, a buzzard overhead)
      { type: 'animal', params: { species: 'mouse', count: 3, range: 3, seed: 2 }, x: 14, z: 40.45 },
      { type: 'boulder', params: { size: 0.9, seed: 3 }, x: 62, z: 46, y: 'auto' },
      { type: 'animal', params: { species: 'adder', range: 4, seed: 1 }, x: 62, z: 46, y: 'auto' },
      { type: 'animal', params: { species: 'grassSnake', range: 6, seed: 2 }, x: 52, z: 38 },
      { type: 'animal', params: { species: 'pigeon', count: 10, range: 20, seed: 3 }, x: 30, z: 50 },
      { type: 'animal', params: { species: 'crow', count: 4, range: 16, seed: 4 }, x: 62, z: 28 },
      { type: 'animal', params: { species: 'buzzard', range: 30, seed: 5 }, x: 45, z: 30 },
      // a fox at the copse's edge: it hunts the mice by the wall and the rabbits, and slips off from you
      { type: 'animal', params: { species: 'fox', range: 14, seed: 2 }, x: 30, z: 26 },
    ],
  },
  pasture: {
    name: 'Pasture: deer, wild boar, a fox, horses, cattle and sheep',
    description: 'A summer pasture under a wooded ridge. Two knights on barded horses ride along its foot, and the king’s war elephant walks up and down by the cattle with the king and his archers in its howdah; a golden eagle soars over the ridge and stoops on the rabbits. A herd of red deer grazes at the wood’s edge (the stag with his antlers bellows now and then); a sounder of wild boar roots in the ground under the oaks; a fox hunts mice along the old wall and rabbits on the grass (stalking low, then its mousing jump, up and down onto one from above); horses graze in the open, one saddled by the gate (E by it to ride: W/S through the walk, trot, canter and gallop, A/D to turn, E to get down); cattle (a Holstein, a Hereford, a brown cow) graze and lie chewing the cud; a flock of sheep keeps close together. Each herd grazes together, a step at a time, drifting over its ground, and keeps together; walk out to them: one sees you, looks up, and the herd takes flight with it (deer from far off, sheep bunching, cattle only when you are close), at a gallop, then a canter, and stops at a distance to look back. A shot or a fire scatters them all. Come on a boar suddenly at close quarters, corner it or wound it, and it charges. sim/herds.js, render/beasts.js, ai/riding.js, walk/horseRide.js.',
    world: { size: [110, 12, 80], h: 0.25, ground: 'grass', era: 1400 }, // (knights, a king, archers: no radios, ai/comms.js periodMan)
    weather: w({ ambient: 21, humidity: 0.5, windSpeed: 2.5, windDir: 0, time: 9.5, season: 'summer' }),
    // (from inside the corner by the sheep, low, over the herds: the sheep and the horses near, the knights riding along the foot, the deer at the wood's edge, the elephant by the cattle beyond; the place's edge behind it)
    view: { camera: [90, 4.5, 78], target: [52, 1.2, 50] },
    walkStart: { p: [55, null, 70], yaw: Math.PI },
    objects: [
      { type: 'vegetation', params: { shape: 'ellipse', width: 60, depth: 18, trees: 'mix: temperate', treeDensity: 5, treeAge: 40, shrubs: 5, vegSeed: 9 }, x: 55, z: 9 },
      { type: 'tree', params: { species: 'oak', height: 9, crownRadius: 3.4, seed: 3 }, x: 88, z: 30, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 3, seed: 4 }, x: 96, z: 40, y: 'auto' },
      { type: 'tree', params: { species: 'birch', height: 8, crownRadius: 1.8, seed: 6 }, x: 22, z: 30, y: 'auto' },
      { type: 'wall', params: { length: 14, height: 0.9, thickness: 0.4, material: 'stone' }, x: 30, z: 62, y: 'auto' },
      { type: 'animal', params: { species: 'deer', count: 7, range: 22, seed: 3 }, x: 55, z: 26 },
      { type: 'animal', params: { species: 'boar', count: 5, range: 12, seed: 4 }, x: 90, z: 36 },
      { type: 'animal', params: { species: 'fox', range: 12, seed: 2 }, x: 34, z: 58 },
      { type: 'animal', params: { species: 'mouse', coat: 'woodMouse', count: 4, range: 4, seed: 3 }, x: 30, z: 62.45 },
      { type: 'animal', params: { species: 'rabbit', count: 5, range: 10, seed: 5 }, x: 40, z: 50 },
      { type: 'animal', params: { species: 'horse', count: 4, range: 16, seed: 6 }, x: 72, z: 56 },
      { type: 'animal', params: { species: 'horse', coat: 'bay', tack: true, range: 2, seed: 7 }, x: 58, z: 66 },
      { type: 'animal', params: { species: 'cattle', count: 5, range: 14, seed: 8 }, x: 18, z: 44 },
      { type: 'animal', params: { species: 'sheep', count: 12, range: 14, seed: 9 }, x: 82, z: 66 },
      // a golden eagle over the ridge (it stoops on the rabbits); two knights riding along the pasture's foot;
      // the king's war elephant, its howdah with the king and two archers, walking up and down by the cattle
      { type: 'animal', params: { species: 'eagle', range: 40, seed: 4 }, x: 55, z: 30 },
      { type: 'cavalry', params: { kind: 'knights', count: 2, route: '0,0; 34,0', side: 'blue', seed: 3 }, x: 38, z: 75 },
      { type: 'cavalry', params: { kind: 'elephants', count: 1, route: '0,0; 0,-14', side: 'blue', archers: 2, seed: 4 }, x: 8, z: 66 },
    ],
  },
  beeMeadow: {
    name: 'Bee meadow: bees from the hive to the flowers, flies round the cattle, the horses, the dung and the dead',
    description: 'A farm meadow on a hot summer afternoon (sim/insects.js; PLAN3 FC). Bees fly out of three straw skeps on a bench to the flower meadow in front of them, feed on a flower for a few seconds, go from flower to flower and fly home, in at the entrance; close to, you hear each one go by and the hive’s hum. Flies swarm round the cattle and the horses in the paddock, round the dung heap by the gate and round a dead sheep: more of them in the heat. A cow swats at the flies on her hindquarters with her tail and they scatter; walk through them and they scatter round you, the bees lift off the flowers at your feet; a shot sends the bees home and every fly off. Linger at the skeps or knock at them and the colony is roused: its guards fly at your head and sting. How many are out is the day’s: none in winter or the cold, none in rain or a strong wind, none at night and fewer as the sun sets (Sky › time of day, Weather › rain, wind, temperature, season). Graphics › Quality: how many, how near they are drawn whole with their wings beating, specks further, a shimmer far off.',
    world: { size: [64, 10, 46], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 27, humidity: 0.45, windSpeed: 1.2, windDir: 20, time: 14.5, season: 'summer', day: 196, sunshine: 1 }),
    view: { camera: [24, 2.2, 28.5], target: [31, 0.9, 20] },
    walkStart: { p: [22, null, 31], yaw: 2.4 },
    objects: [
      { type: 'vegetation', params: { shape: 'ellipse', width: 22, depth: 15, trees: 'none', shrubs: 0, flowers: 6, flowerColor: 'mixed', vegSeed: 5 }, x: 17, z: 20 },
      { type: 'vegetation', params: { shape: 'ellipse', width: 14, depth: 9, trees: 'none', shrubs: 0, flowers: 4, flowerColor: 'wildflowers', grassTufts: 1, vegSeed: 7 }, x: 22, z: 35 },
      { type: 'vegetation', params: { shape: 'rectangle', width: 40, depth: 4, trees: 'mix: broadleaf', treeDensity: 3, treeAge: 30, shrubs: 6, flowers: 0, vegSeed: 11 }, x: 20, z: 3 },
      // the skeps on their bench, their entrances to the flowers (west)
      { type: 'villageProp', params: { kind: 'hive', count: 3, seed: 4 }, x: 31, z: 19, rotation: -90 },
      // the paddock: a fence along its west side, the cattle and the horses, the dung heap by its gate, a dead sheep
      { type: 'villageProp', params: { kind: 'fence', length: 30, seed: 3 }, x: 37, z: 23, rotation: 90 },
      { type: 'animal', params: { species: 'cattle', count: 3, range: 6, seed: 8 }, x: 45, z: 28 },
      { type: 'animal', params: { species: 'horse', count: 2, range: 6, seed: 6 }, x: 50, z: 14 },
      { type: 'villageProp', params: { kind: 'dung', length: 2.2, seed: 2 }, x: 40, z: 34 },
      { type: 'animal', params: { species: 'sheep', dead: true, range: 2, seed: 3 }, x: 41, z: 9 },
    ],
  },
  waterWorks: {
    name: 'Water works: water with weight and force (a mill race and its wheels, a bucket filling, a tipping trough, a flushing sluice into a yard, hoses)',
    description: 'A mill yard on a summer afternoon where the water does the work (sim/waterForce.js; PLAN3 FL). Along the north side a stone head race falls half a metre to an undershot wheel: the water gathers speed down it and its drag on the paddles turns the wheel; beside it an overshot wheel under a flume, turned by the weight of the water in its buckets (each fills under the flume, carries its load down and spills it near the bottom). By the pump a wooden bucket fills under the spout and gets heavier (its litres and its kilograms), a water butt under a pipe beside it; a tipping trough hangs on its axle under a pipe: when it is about half full its water outweighs its counterweight, it goes over, dumps with a splash and swings back. In the middle a stone pond fed by a flume holds 1.4 m of water behind a flushing sluice gate: when the water’s push on its leaf beats its latch (25 kN) the gate is shoved open on its hinge and the pond surges out down the walled yard: the crates float off and are carried, the car is shoved, a bucket standing in it fills over its rim, a water butt goes over. Run down, the gate swings shut, its feed is opened and the pond fills again: about every two minutes it goes again. In the south-west a hose comes on at 8 s: its jet (12 kg/s at 24 m/s, ~290 N) knocks the stacked crates along; a second one, turned on a man standing beside them from 14 to 22 s, knocks him off his feet, wet through. The flowing water is the shallow-water sheet with its own momentum (the one current: rivers, whirlpools, the sheet), every body in it dragged by its speed relative to the water.',
    world: { size: [48, 12, 44], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 21, humidity: 0.55, windSpeed: 1.5, windDir: 230, time: 15.5, season: 'summer', day: 200, sunshine: 0.9, clouds: 0.25 }),
    timeScale: 1,
    view: { camera: [8, 15, 44], target: [26, 0, 22] },
    walkStart: { p: [19.5, null, 12.5], yaw: 3.0 },
    objects: [
      // the mill stream: an undershot wheel at the foot of its falling head race, an overshot wheel under its flume (their races out over the edge)
      { type: 'waterWheel', params: { kind: 'undershot', radius: 1.2, width: 0.8, paddles: 12, flow: 260, raceLength: 18, fall: 0.5, load: 40 }, x: 38, z: 4.5 },
      { type: 'waterWheel', params: { kind: 'overshot', radius: 1.3, width: 0.7, paddles: 16, paddleDepth: 0.3, flow: 35, raceLength: 8.5, load: 650 }, x: 40, z: 11.5 },
      // the pump and its bucket; a water butt under a pipe; the tipping trough on its frame under a pipe
      { type: 'spout', params: { kind: 'pump', height: 0.62, reach: 0.38, flow: 0.6, speed: 0.4 }, x: 20, z: 9 },
      { type: 'furniturePiece', params: { kind: 'bucket' }, x: 20.5, z: 9, y: 'auto' },
      { type: 'spout', params: { kind: 'pipe', height: 1.3, reach: 0.4, flow: 1.5, speed: 0.6 }, x: 16.6, z: 9 },
      { type: 'furniturePiece', params: { kind: 'waterButt' }, x: 17.15, z: 9, y: 'auto' },
      { type: 'tipFrame', params: { axle: 1.55, span: 1.1 }, x: 25.1, z: 9 },
      { type: 'furniturePiece', params: { kind: 'tipTrough' }, x: 25.2, z: 9, y: 1.43 },
      { type: 'spout', params: { kind: 'pipe', height: 2.6, reach: 0.9, flow: 4, speed: 0.3 }, x: 24.2, z: 9 },
      // the pond and its flushing sluice gate, fed over its back wall; the walled, paved yard below it with crates and a car
      { type: 'sluice', params: { length: 12, width: 9, depth: 1.4, wallHeight: 2, gateWidth: 2.4, openAt: 0, latch: 25, apron: 24, apronWalls: 0.9, refill: 1600, reclose: true }, x: 24, z: 25 },
      { type: 'furniturePiece', params: { kind: 'crate' }, x: 26.5, z: 23, y: 'auto' },
      { type: 'furniturePiece', params: { kind: 'crate' }, x: 27, z: 28, y: 'auto' },
      { type: 'furniturePiece', params: { kind: 'crate', width: 0.5 }, x: 27, z: 28, y: 0.62 },
      { type: 'furniturePiece', params: { kind: 'crate' }, x: 31, z: 21.5, y: 'auto' },
      { type: 'furniturePiece', params: { kind: 'waterButt' }, x: 30, z: 30, y: 'auto' },
      { type: 'furniturePiece', params: { kind: 'bucket' }, x: 26.2, z: 26.5, y: 'auto' },
      { type: 'car', params: { bodyColor: '#5b6f7a' }, x: 28.8, z: 25, y: 'auto', rotation: 90 },
      // the hoses: crates stacked in the first's line; the second turned on a man
      { type: 'hoseJet', params: { height: 1.0, flow: 12, speed: 24, elevation: -3, from: 8 }, x: 4, z: 37 },
      { type: 'furniturePiece', params: { kind: 'crate' }, x: 8.5, z: 37, y: 'auto' },
      { type: 'furniturePiece', params: { kind: 'crate', width: 0.5 }, x: 8.5, z: 37, y: 0.62 },
      { type: 'furniturePiece', params: { kind: 'crate' }, x: 9.3, z: 37.2, y: 'auto' },
      { type: 'hoseJet', params: { height: 1.25, flow: 12, speed: 22, elevation: 0, from: 14, until: 22 }, x: 4, z: 40.5 },
      { type: 'actor', params: { act: 'sit', delay: 999 }, x: 9.5, z: 40.5 },
      { type: 'vegetation', params: { shape: 'rectangle', width: 46, depth: 42, trees: 'none', shrubs: 0, flowers: 0.15, grassTufts: 0.8, vegSeed: 4 }, x: 24, z: 22 },
    ],
  },
  aviary: {
    name: 'The aviary: birds in their feathers (a perched eagle close up, songbirds in a hedge, hens in a yard, an owl, a phoenix)',
    description: 'A bird-rich corner of a farm on a cold, breezy autumn afternoon, made to be walked up to (render/feathers.js; PLAN3 FK). Close up every bird wears its feathers as feathers: a golden eagle on its rock and a buzzard on a post with their long primaries fanned into fingers when they open their wings, the secondaries along the arm, the coverts over them, the barred tail; robins, great tits and chaffinches in the hedge (the cock chaffinch pink-breasted, the hen dull buff); hens and their cock scratching in the yard behind the fence (his gold hackles and his green-black sickles), running off with flapping wings when you come close; a tawny owl asleep on its stump by the old oak, fluffed into a ball; crows and pigeons on the grass; a flock of starlings wheeling far off; and on its stone pillar a phoenix whose every feather is a flame. The wind lifts and ruffles the feathers on the ground (laid flat again in flight), a landing or a shot ruffles them; in the cold they fluff up, a sleeping bird the most; in rain they darken and clump into wet strands, and the phoenix gutters and steams. Farther off the feathers are the plumage’s shading, far off as they always were. Weather › rain, wind, temperature; Graphics › Quality: how near the cards start and on how many birds.',
    world: { size: [48, 16, 36], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 4, humidity: 0.7, windSpeed: 4.5, windDir: 250, time: 16.2, season: 'autumn', day: 300, sunshine: 0.85, clouds: 0.35 }),
    timeScale: 1,
    view: { camera: [21.2, 2.3, 21.6], target: [23.6, 1.5, 18.6] },
    walkStart: { p: [20.5, null, 22.5], yaw: 2.5 },
    objects: [
      // the golden eagle on its rock, the buzzard on a fence post: the raptors close up
      { type: 'boulder', params: { size: 1.4, rock: 'hillRock', seed: 4 }, x: 24, z: 18, y: 'auto' },
      { type: 'animal', params: { species: 'eagle', count: 1, aloft: 'no', perched: true, range: 3, seed: 2 }, x: 24, z: 18, y: 'auto' },
      { type: 'animal', params: { species: 'buzzard', count: 1, aloft: 'no', perched: true, range: 3, seed: 5 }, x: 27.5, z: 21.5, y: 'auto' },
      { type: 'deadWood', params: { kind: 'stump', length: 1.3, radius: 0.14, decay: 0.3, seed: 6 }, x: 27.5, z: 21.5, y: 'auto' },
      // the hedge and its songbirds
      { type: 'hedge', params: { kind: 'privet', length: 12, height: 1.5, thickness: 0.9 }, x: 14, z: 14 },
      { type: 'animal', params: { species: 'songbird', count: 7, range: 6, seed: 3 }, x: 14, z: 17.5 },
      // the yard: a fence round it, the hens and their cock
      { type: 'villageProp', params: { kind: 'fence', length: 12, seed: 2 }, x: 31, z: 9 },
      { type: 'villageProp', params: { kind: 'fence', length: 8, seed: 4 }, x: 37, z: 13, rotation: 90 },
      { type: 'animal', params: { species: 'chicken', count: 7, range: 4, seed: 6 }, x: 31, z: 13 },
      // the owl on its stump by the old oak (asleep by day: fluffed into a ball)
      { type: 'oakTree', params: { height: 11, crownRadius: 4.5, trunkRadius: 0.45, seed: 3 }, x: 10, z: 27, y: 'auto' },
      { type: 'deadWood', params: { kind: 'stump', length: 1.1, radius: 0.32, decay: 0.5, seed: 2 }, x: 17, z: 25.5, y: 'auto' },
      { type: 'animal', params: { species: 'owl', count: 1, aloft: 'no', perched: true, range: 2, seed: 4 }, x: 17, z: 25.5, y: 'auto' },
      // crows and pigeons on the grass; the starlings far off
      { type: 'animal', params: { species: 'crow', count: 4, range: 8, seed: 7 }, x: 20, z: 27 },
      { type: 'animal', params: { species: 'pigeon', count: 5, range: 6, seed: 8 }, x: 29, z: 26 },
      { type: 'animal', params: { species: 'starling', count: 24, aloft: 'yes', range: 20, seed: 9 }, x: 30, z: 30 },
      // the phoenix on its pillar
      { type: 'phoenixPerch', params: { height: 1.3, facing: 220 }, x: 18.5, z: 18, y: 'auto' },
      { type: 'vegetation', params: { shape: 'rectangle', width: 46, depth: 34, trees: 'none', shrubs: 0.5, flowers: 0.3, grassTufts: 1.2, vegSeed: 6 }, x: 24, z: 18 },
    ],
  },
  oldWood: {
    name: 'The old wood: trees close up (each kind’s bark, moss, fungi, ivy, an ants’ trail)',
    description: 'An old mixed wood on a damp autumn afternoon, made to be walked up to (sim/treeDetail.js; PLAN3 FJ). Far off the trees are as they always were. Come within some tens of metres and each kind shows its own bark: the ancient oak’s deep furrows, the beech’s smooth silver skin with dark eyes, the birches’ white paper with its dark lenticels and curling strips, the pine’s plates turning orange up the stem, the spruce’s scales, the plane’s flaking patches; moss on the north side of every trunk (north is away from the afternoon sun) and on the boughs’ tops, lichen in crusts. Closer still, the nearest trees get what lives on them: roots flaring into the ground, bracket fungi in tiers up the old oaks and the dead snag, honey fungus at their feet, ivy winding up the beech (evergreen) and a creeper up the maple (crimson in autumn, bare in winter), moss cushions, lichen rosettes, mistletoe in the apple’s crown, resin running from the pine, a wasp nest under the old oak’s boughs, the fallen leaves at each broadleaf’s foot, and wood ants running up and down the oak in a trail with beetles on the bark (the old oak you start at). Weather › rain: the bark goes dark and shining, most on the windward side; season: the climbers’ leaves and the litter change; Graphics › Quality: how near each rung starts and how many trees get the close one. A Tree growth marker at a tree’s foot (editor) says what that tree carries.',
    world: { size: [56, 18, 40], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 14, humidity: 0.85, windSpeed: 1.5, windDir: 200, time: 15, season: 'autumn', day: 285, sunshine: 0.8, clouds: 0.3 }),
    timeScale: 1,
    view: { camera: [27.5, 2.2, 35], target: [24.5, 2, 28.5] },
    walkStart: { p: [24.8, null, 31.2], yaw: Math.PI },
    objects: [
      // the ancient oak in the middle, on its own buttress roots: fungi on its bole, ivy on a part of it, moss
      { type: 'ancientOakTree', params: { height: 13, crownRadius: 7, trunkRadius: 0.95, seed: 2 }, x: 24, z: 19, y: 'auto' },
      { type: 'treeGrowth', params: { ivy: 0.35, climber: 'ivy', fungi: 1, moss: 1, lichen: 0.8, nest: 0, ants: 1, beetles: 0.5 }, x: 24.4, z: 19, y: 'auto' },
      // the old oak you start at: bracket fungi up its north side, the ants’ trail, beetles, a wasp nest under its boughs
      { type: 'oakTree', params: { height: 12, crownRadius: 4.4, trunkRadius: 0.42, seed: 6 }, x: 24.5, z: 28.5, y: 'auto' },
      { type: 'treeGrowth', params: { ivy: 0, fungi: 1, moss: 1, lichen: 0.7, nest: 1, ants: 1, beetles: 0.75 }, x: 24.8, z: 28.5, y: 'auto' },
      // an ivy-clad beech, a second one bare-stemmed
      { type: 'beechTree', params: { height: 15, crownRadius: 4.5, trunkRadius: 0.34, seed: 3 }, x: 33, z: 22, y: 'auto' },
      { type: 'treeGrowth', params: { ivy: 1, climber: 'ivy', fungi: 0, moss: 0.6 }, x: 33.3, z: 22, y: 'auto' },
      { type: 'beechTree', params: { height: 14, crownRadius: 4, trunkRadius: 0.3, seed: 8 }, x: 39, z: 15, y: 'auto' },
      { type: 'treeGrowth', params: { ivy: 0, fungi: 0, lichen: 1 }, x: 39.3, z: 15, y: 'auto' },
      // birches: white paper; one dying, with a birch polypore
      { type: 'birchTree', params: { height: 11, crownRadius: 2.2, trunkRadius: 0.16, seed: 2 }, x: 15, z: 24, y: 'auto' },
      { type: 'treeGrowth', params: { ivy: 0, fungi: 1, dead: 1 }, x: 15.2, z: 24, y: 'auto' },
      { type: 'birchTree', params: { height: 10, crownRadius: 2, trunkRadius: 0.14, seed: 5 }, x: 17.5, z: 26.5, y: 'auto' },
      { type: 'birchTree', params: { height: 12, crownRadius: 2.4, trunkRadius: 0.18, seed: 9 }, x: 12.5, z: 27, y: 'auto' },
      // conifers: a pine with resin and its own ants, a spruce, another pine
      { type: 'pineTree', params: { height: 13, crownRadius: 2.6, trunkRadius: 0.3, deadBranches: 4, seed: 4 }, x: 10, z: 14, y: 'auto' },
      { type: 'treeGrowth', params: { resin: 1, ants: 1, fungi: 0, ivy: 0 }, x: 10.3, z: 14, y: 'auto' },
      { type: 'spruceTree', params: { height: 12, crownRadius: 2.2, trunkRadius: 0.24, seed: 6 }, x: 6, z: 20, y: 'auto' },
      { type: 'pineTree', params: { height: 11, crownRadius: 2.2, trunkRadius: 0.24, seed: 11 }, x: 5, z: 10, y: 'auto' },
      // a plane (flaking), a maple with a creeper, an apple with mistletoe, a poplar, oaks and a beech behind
      { type: 'planeTree', params: { height: 13, crownRadius: 4.2, trunkRadius: 0.36, seed: 2 }, x: 44, z: 26, y: 'auto' },
      { type: 'treeGrowth', params: { ivy: 0, fungi: 0 }, x: 44.3, z: 26, y: 'auto' },
      { type: 'mapleTree', params: { height: 11, crownRadius: 3.4, trunkRadius: 0.28, seed: 7 }, x: 30, z: 30, y: 'auto' },
      { type: 'treeGrowth', params: { ivy: 0.9, climber: 'creeper', fungi: 0 }, x: 30.3, z: 30, y: 'auto' },
      { type: 'appleTree', params: { height: 5, crownRadius: 2.4, trunkRadius: 0.16, seed: 3 }, x: 19, z: 31, y: 'auto' },
      { type: 'treeGrowth', params: { mistletoe: 1, ivy: 0, lichen: 1 }, x: 19.2, z: 31, y: 'auto' },
      { type: 'poplarTree', params: { height: 14, crownRadius: 1.3, trunkRadius: 0.22, seed: 4 }, x: 50, z: 12, y: 'auto' },
      { type: 'oakTree', params: { height: 10, crownRadius: 3.4, trunkRadius: 0.3, seed: 12 }, x: 46, z: 8, y: 'auto' },
      { type: 'oakTree', params: { height: 9, crownRadius: 3, trunkRadius: 0.26, seed: 14 }, x: 36, z: 6, y: 'auto' },
      { type: 'beechTree', params: { height: 13, crownRadius: 3.6, trunkRadius: 0.26, seed: 15 }, x: 16, z: 7, y: 'auto' },
      // dead wood: a dead oak’s snag (broken off at five metres), a mossy stump, fallen logs
      { type: 'deadWood', params: { kind: 'stump', length: 5, radius: 0.34, decay: 0.7, seed: 5 }, x: 29, z: 14, y: 'auto' },
      { type: 'deadWood', params: { kind: 'stump', length: 0.6, radius: 0.3, decay: 0.9, seed: 3 }, x: 21, z: 26, y: 'auto' },
      { type: 'deadWood', params: { kind: 'log', length: 4.2, radius: 0.24, decay: 0.8, seed: 2 }, x: 27.5, z: 25.5, y: 'auto', rotation: 25 },
      { type: 'deadWood', params: { kind: 'log', length: 3, radius: 0.18, decay: 0.6, seed: 4 }, x: 37, z: 28, y: 'auto', rotation: 110 },
      { type: 'vegetation', params: { shape: 'rectangle', width: 55, depth: 39, trees: 'none', shrubs: 3, mushrooms: 0.5, grassTufts: 1.2, flowers: 0, vegSeed: 4 }, x: 28, z: 20 },
    ],
  },
  wolfValley: {
    name: 'Wolf valley: a day and a night of the wild, by the clock (wolves at dusk, deer at dawn, owls and bats, the dawn chorus, the rut)',
    description: 'A valley in late September with the clock running fast (two minutes of the day each second: sim/animalLife.js; PLAN3 FE). Red deer graze the hillside at dusk, the stag roaring in the rut; through the evening the wolves wake at their den in the eastern wood, gather and howl together, then trot out in file behind their leader and hunt: the herd runs from them. Night falls: the songbirds go quiet and roost, a tawny owl hoots from the wood, bats come out over the meadow, the boar root in the dark. At dawn the birds burst into the dawn chorus and the deer graze again, the wolves come home to lie up for the day; at midday the deer lie up too. The year turns through the same clock (Weather › day of the year or season): the coats grow long and dull for the winter and moult in spring, the hinds drop their fawns in June, the snakes and bats go into their winter quarters, the swallows leave in October and come back in April, the herd comes down to its winter grazing by the stream. Walk in: the wolves keep off from you; a shot wakes and scatters everything.',
    world: { size: [100, 14, 80], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 11, humidity: 0.7, windSpeed: 1.5, windDir: 250, day: 268, time: 17.4, clock: 'running', timeSpeed: 120, sunshine: 0.8, clouds: 0.2 }),
    view: { camera: [52, 13, 79], target: [52, 4, 34] },
    walkStart: { p: [46, null, 72], yaw: Math.PI },
    objects: [
      { type: 'terrain', params: { width: 100, depth: 80, base: 1, surface: 'grass', moisture: 0.5, seed: 6, areas: [
        // the hillside to the north, the stream along the south
        { name: 'Hillside', shape: 'ellipse', x: 0, z: -26, width: 100, depth: 36, height: 6, slope: 16, profile: 'smooth', surface: 'grass' },
        { name: 'Stream', shape: 'rectangle', x: 0, z: 28, width: 110, depth: 4, height: -0.8, slope: 1.5, profile: 'linear', surface: 'water', level: -0.5 },
      ] }, x: 50, z: 40 },
      { type: 'vegetation', params: { shape: 'ellipse', width: 34, depth: 30, trees: 'mix: temperate', treeDensity: 5, treeAge: 40, shrubs: 5, vegSeed: 9 }, x: 84, z: 34 },
      { type: 'vegetation', params: { shape: 'ellipse', width: 22, depth: 16, trees: 'mix: broadleaf', treeDensity: 4, treeAge: 35, shrubs: 4, vegSeed: 4 }, x: 16, z: 50 },
      { type: 'animal', params: { species: 'deer', count: 7, range: 14, seed: 4 }, x: 46, z: 24 },
      // the pack: four wolves at their den in the eastern wood
      { type: 'dog', params: { breed: 'wolf', start: 'wild', pack: 'valley', name: 'Grey' }, x: 85, z: 36 },
      { type: 'dog', params: { breed: 'wolf', start: 'wild', pack: 'valley', name: 'Ash', size: 0.95 }, x: 87, z: 34 },
      { type: 'dog', params: { breed: 'wolf', start: 'wild', pack: 'valley', name: 'Smoke', size: 0.92 }, x: 83, z: 33 },
      { type: 'dog', params: { breed: 'wolf', start: 'wild', pack: 'valley', name: 'Fern', size: 0.9 }, x: 86, z: 39 },
      { type: 'animal', params: { species: 'boar', count: 4, range: 10, seed: 3 }, x: 68, z: 58 },
      { type: 'animal', params: { species: 'fox', range: 14, seed: 2 }, x: 26, z: 38 },
      { type: 'animal', params: { species: 'songbird', count: 6, range: 10, seed: 5 }, x: 16, z: 50 },
      { type: 'animal', params: { species: 'owl', range: 12, seed: 2 }, x: 82, z: 38 },
      { type: 'animal', params: { species: 'bat', count: 4, range: 18, seed: 3 }, x: 50, z: 50 },
      { type: 'animal', params: { species: 'swallow', count: 5, range: 20, seed: 4 }, x: 36, z: 60 },
      { type: 'animal', params: { species: 'rabbit', count: 4, range: 10, seed: 6 }, x: 30, z: 58 },
    ],
  },
  petYard: {
    name: 'Pet yard: dogs and cats, their ears to every sound (wagging, tucked, hackles up, a cat arched at bay)',
    description: 'A farmyard on a spring evening (sim/animalLife.js; PLAN3 FE). A Labrador and a shepherd pad round the yard, lie down, doze; three cats wash, wander and sleep on the crates. Every sound turns their ears to it, by its side and how loud it is at their ears: the twang and thud of the archer practising across the lane (the dogs bark at the stranger, hackles up along their necks and backs, lips back off their teeth). A dog that sees a cat goes for it barking: the cat stands at bay side-on, back arched, fur up and tail bushed, hissing, its ears flat. Walk in: the dogs come to you wagging, their ears soft. Fire a shot: the dogs cower in their corner with their ears flat and their tails tucked, the cats bolt for cover, eyes wide. Close up (by Graphics › Quality) the ears twitch, the fur rises, the eyes narrow or shut in sleep; further off only the ears and the tails.',
    world: { size: [44, 8, 40], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 15, humidity: 0.6, windSpeed: 1, windDir: 200, day: 135, time: 19.2, sunshine: 0.8 }),
    view: { camera: [20, 3.2, 4], target: [20, 0.5, 17] },
    walkStart: { p: [20, null, 3], yaw: 0 },
    objects: [
      { type: 'villageProp', params: { kind: 'fence', length: 36, seed: 3 }, x: 22, z: 27 },
      { type: 'crate', params: { size: 0.8 }, x: 8, z: 22, y: 'auto' },
      { type: 'crate', params: { size: 0.8 }, x: 31, z: 21, y: 'auto' },
      { type: 'woodPile', params: {}, x: 36, z: 12, y: 'auto' },
      { type: 'dog', params: { breed: 'labrador', start: 'pet', side: 'blue', name: 'Bess', range: 6 }, x: 16, z: 14 },
      { type: 'dog', params: { breed: 'shepherd', start: 'pet', side: 'blue', name: 'Rex', range: 7 }, x: 25, z: 12 },
      { type: 'animal', params: { species: 'cat', coat: 'tabby', range: 5, seed: 3 }, x: 10, z: 20 },
      { type: 'animal', params: { species: 'cat', coat: 'black', range: 5, seed: 6 }, x: 30, z: 19 },
      { type: 'animal', params: { species: 'cat', coat: 'ginger', range: 6, seed: 9 }, x: 20, z: 23 },
      // across the lane: an archer at his target, his bow's twang and the arrows' thud heard in the yard
      { type: 'rangeTarget', params: {}, x: 34, z: 36.5, y: 'auto' },
      { type: 'actor', params: { act: 'bow', delay: 4, tx: 0, tz: 7, every: 7, weapon: 'bow', dress: 'civilian' }, x: 34, z: 29.5 },
    ],
  },
  reef: {
    name: 'Reef: a warm coast to swim along (fish schools, an octopus, kelp and coral, dolphins; a shark and a humpback further out)',
    description: 'A stretch of warm coast on a summer morning: palms on the land, a sandy beach, then the shallows (a few metres of clear water over sand, seagrass meadows, rocky outcrops with wrack and coral heads, a reef crest along their edge) and beyond it the bottom falling away to 8 m of deep blue water with a kelp forest on its slope. Schools of sardines, yellowtail snappers and damselfish move as one, scatter when you swim at them (or a splash, a shot, the shark) and come together again; a grouper and a wrasse keep to their rocks; an octopus sits on the rocks in the colour of the bed and jets away in a cloud of ink when you come close; moon jellies drift with the current, crabs scuttle sideways on the strand and the bottom, a stingray glides over the sand. A pod of bottlenose dolphins cruises a metre or two under, each up to blow every half minute or so (a puff of spray, a roll), now and then one leaping clear on its arc (a spin, a breach on its side) and in again head first in a crown of spray, foam and rings; they ride a boat’s bow wave, come round you when you swim and flee a shot (sim/cetaceans.js). Out past the reef a humpback whale cruises near them: up every few minutes for a few tall bushy blows, then down with its fluke in the air; now and then it breaches, rolling onto its side, and crashes down, or slaps its long white pectoral fins and its tail on the water. Further out a reef shark cruises the deep water: swim out to it and it circles you, its fin up through the surface, closer and closer, then rushes in and bites. A hard splash, a round into the water (a shot), fire held out over it, or a wound turns it away; it keeps off round you and comes back from another side when it is quiet. The plants sway with the waves and the current; it all shows through the water from above and from under it (dive: C). models/seaLife.js, sim/seaLife.js, render/seaLife.js.',
    world: { size: [84, 15, 70], h: 0.4, ground: 'none' },
    weather: w({ ambient: 27, humidity: 0.65, windSpeed: 3, windDir: 200, time: 10.5, season: 'summer' }),
    // (over the shallows, looking down through the water at the sardines that keep under its surface there, the reef beyond)
    view: { camera: [45.5, 15.5, 18], target: [50, 8.8, 27] },
    walkStart: { p: [42, null, 12], yaw: 0 },
    objects: [
      { type: 'reefCoast', params: { width: 84, depth: 70, seaLevel: 9, land: 14, shallows: 22, deep: 8, slope: 12, seed: 3 }, x: 42, z: 35 },
      // (and a pod of bottlenose dolphins; a humpback further out in the deep water: sim/cetaceans.js)
      { type: 'seaLife', params: { width: 84, depth: 58, kind: 'reef', sharks: 1, fishPerSchool: 110, dolphins: 1, podSize: 6, whales: 1, roam: 50, seed: 2 }, x: 42, z: 41 },
      { type: 'tree', params: { species: 'palm', height: 3.2, crownRadius: 1.6, seed: 2 }, x: 30, z: 4, y: 'auto' },
      { type: 'tree', params: { species: 'palm', height: 3.6, crownRadius: 1.7, seed: 5 }, x: 51, z: 3.5, y: 'auto' },
      { type: 'animal', params: { species: 'gull', count: 5, range: 14, seed: 4 }, x: 40, z: 9 },
    ],
  },
  seaSpray: {
    name: 'Sea spray: storm waves breaking on a sea stack and a breakwater',
    description: 'A rocky coast in a gale blowing onshore (20 m/s): the swell runs in from the south, steep and breaking, and bursts on what stands in the sea. Off the beach a sea stack (13 m of sheer rock), a concrete breakwater to the east, and a low causeway of rubble out to the stack, its top half a metre over the still level. Each crest that reaches a face slams into it and the water shoots up it as a sheet, several wave heights up a sheer face (less up the causeway’s rubble slope), tears into spray at its top and bursts: big drops fall back in a second or two and splash white on the sea, the fine mist billows on the wind over the stack and the land, spreading, lingering and thinning. White water spreads round each base; foam washes down the faces. Off the stack a launch lies moored, two aboard: the crests burst on its sides and the green water comes over its gunwale onto them; a motor launch runs up and down past it, its bow throwing spray out to both sides, slamming into the swell, white water in its wake. Walk out along the causeway (the waves throw green water over it: past your footing’s hold it knocks you down and carries you) and stand in the spray (drops on your eyes). Weather › Wind: calm it to watch the spray die away (a calm sea throws none, but the launch’s bow still does under way). sim/waveSpray.js, sim/hullSpray.js, render/waveSpray.js, models/seaRocks.js.',
    world: { size: [100, 26, 80], h: 0.5, ground: 'none' },
    weather: w({ ambient: 11, humidity: 0.88, windSpeed: 20, windDir: 270, rain: 0, sunshine: 0.55, clouds: 0.6, cloudKind: 'storm', time: 16.5, season: 'autumn', day: 290 }),
    timeScale: 1,
    view: { camera: [62, 16, 18] },
    walkStart: { p: [32, null, 26], yaw: Math.PI },
    objects: [{ type: 'seaRocks', params: { width: 100, depth: 80, seaLevel: 9, land: 12, deep: 7, slope: 30, pillarX: -18, pillarZ: 14, pillarRadius: 4, pillarHeight: 13, wallX: 20, wallZ: 18, wallLength: 30, wallThick: 3, wallCrest: 3.5, causeway: true, causewayHeight: 0.6, seed: 4 }, x: 50, z: 40 },
      // boats off the stack: a launch moored, two aboard (the crests burst on its sides, green water over its gunwale);
      // a motor launch running up and down past it (its bow's spray, slamming into the swell, its wake: sim/hullSpray.js)
      { type: 'rowBoat', params: { length: 5.5, beam: 1.9, depth: 0.9, crew: 2, moored: true, mooring: 4, hullColor: '#2f5d7a', label: 'Moored launch' }, x: 42, z: 64, y: 9 },
      { type: 'motorBoat', params: { length: 6, beam: 2.1, depth: 1.0, motorPower: 30, crewMen: 1, side: 'blue', moored: false, hullColor: '#b8b2a2', stripeColor: '#7a1f1f', label: 'Motor launch', unit: 'Launch', lap: [[0, 0, 9], [34, 0, 9], [34, -5, 9], [0, -5, 9]], dayFrom: 0, dayTo: 24, patrolPause: 0, turnPause: 0 }, x: 26, z: 75, y: 9 },
    ],
  },
  shakeLand: {
    name: 'Shaking ground: a tank past a pond, trees and grass in the pressure waves (PLAN3 CY)',
    description: 'A grassy rise with a pond, oaks and birches round it, a lone tank driving its round past the water: the ground trembles as it comes (felt by the man on the far side before he sees it), the pond ripples, the leaves shiver and the grass quivers, loose things rattle, the camera shakes as it passes close. Set a blast off on the grass (&blast=x,y,z,energy) and the grass is flattened out from it and springs back; a jet low over the trees bends them. sim/shake.js, render/shakeFx.js.',
    world: { size: [80, 14, 60], h: 0.5, ground: 'soil' },
    weather: w({ ambient: 19, humidity: 0.55, windSpeed: 1, windDir: 30, time: 15, day: 200, season: 'summer', sunshine: 0.9, clouds: 0.2 }),
    timeScale: 1,
    view: { camera: [30, 6, 50], target: [40, 1.5, 30] },
    walkStart: { p: [40, null, 46], yaw: Math.PI },
    objects: [
      { type: 'terrain', params: { width: 80, depth: 60, base: 1, surface: 'grass', moisture: 0.3, areas: [
        { name: 'Rise', shape: 'ellipse', x: -22, z: -14, width: 30, depth: 22, height: 3, slope: 9, noise: 0.3, surface: 'grass' },
        { name: 'Track', shape: 'rectangle', x: 0, z: -6, width: 80, depth: 5, height: 0, slope: 0, surface: 'soil' },
        { name: 'Pond', shape: 'ellipse', x: 2, z: 6, width: 12, depth: 8, height: -1.2, slope: 2.5, surface: 'water', level: -0.2 },
      ] }, x: 40, z: 30 },
      ...[[30, 40, 'oak', 7], [52, 42, 'birch', 8], [48, 26, 'oak', 6], [24, 33, 'birch', 7], [60, 36, 'maple', 8], [36, 46, 'oak', 6]].map(([x, z, species, height], k) => ({ type: 'tree', params: { species, height, crownRadius: height * 0.32, seed: 11 + k }, x, z, y: 'auto' })),
      { type: 'tank', params: { side: 'blue', crewMen: 1, lap: [[0, 0, 7], [0, 60, 7], [-6, 60, 4], [-6, 0, 4]] }, x: 8, z: 24, y: 'auto', rotation: 90 },
    ],
  },
  shakeSea: {
    name: 'Rotor wash and a blast at sea: spray rings, a dome and a plume, waves up the beach (PLAN3 CY)',
    description: 'A sandy shore, the sea to the south. A helicopter hovers low over the water off the beach: its wash blows a ring of spray and ripples out across the sea, flattens the marram on the dunes when it drifts in. Set a charge off in the water (&blast=x,y,z,energy, under the sea level): the surface lifts into a white dome, the plume bursts up through it, the rings run out and break up the beach, the fish near it stunned. sim/shake.js, render/shakeFx.js.',
    world: { size: [80, 30, 90], h: 0.5, ground: 'none' },
    weather: w({ ambient: 18, humidity: 0.6, windSpeed: 2, windDir: 270, time: 16.5, day: 200, season: 'summer', sunshine: 0.85, clouds: 0.25 }),
    timeScale: 1,
    view: { camera: [20, 9, 30], target: [42, 3, 62] },
    walkStart: { p: [40, null, 30], yaw: 0 },
    objects: [
      { type: 'beach', params: { length: 80, depth: 90, seaLevel: 3, offshore: 40, strand: 6, dry: 10, dunes: 30, duneHeight: 2.4, rows: 2, blowout: false, paths: 0, bars: 1, marram: 0.6, driftwood: 1, tideLine: 1, seed: 5 }, x: 40, z: 45 },
      { type: 'helicopter', params: { side: 'friendly', mission: 'hover', start: 'air', soldiers: 0, doorGuns: 'none', fromX: -20, fromZ: 0, altitude: 12, hoverAlt: 6, cruise: 15, callsign: 'Dustoff' }, x: 46, z: 72, rotation: 0 },
    ],
  },
  dunes: {
    name: 'Dunes: a sandy shore in an onshore wind (sand banks, the swash, a tide line; dunes with marram, a blow-out, a path)',
    description: 'A stretch of sandy shore late on a windy afternoon, the wind (8 m/s) blowing in off the sea. From the sea up: the swell shoals and breaks over a sand bank some metres out (pale through the water, a channel cut through it), a low ridge and its runnel close in, then the waterline, where each wave sends a sheet of water up the sand, a lacy line of foam at its edge, and it drains back; the sand it washes is dark and glossy, the sand above its reach pale and dry. Ripple marks lie on the sand under the shallows and on the wet strand, their crests along the waves. Along the tide line shells and clumps of wrack; driftwood above it. Behind the beach three rows of dunes shaped by the wind: each a long gentle slope to the sea, a crest, and a steep slip face to the land, their crests wandering along the shore; marram grass in tufts on the crests and the sides, bending in the gusts; a blow-out scoured through the first dune (bare sand, a lobe of it laid down behind) and a path winding through the ridges. The dry sand blows off the crests and drifts in their lee (Weather › Wind: over ~6 m/s it moves; a calm lays it). models/beach.js, models/dunes.js, render/shore.js, render/waterSurface.js (the swash), sim/sand.js.',
    world: { size: [48, 10, 66], h: 0.25, ground: 'none' },
    weather: w({ ambient: 17, humidity: 0.6, windSpeed: 8, windDir: 270, rain: 0, sunshine: 0.9, clouds: 0.25, time: 17.5, season: 'summer', day: 200 }),
    timeScale: 1,
    view: { camera: [9, 5.4, 53], target: [30, 3.2, 38] },
    walkStart: { p: [24, null, 44], yaw: 0 },
    objects: [{ type: 'beach', params: { length: 48, depth: 66, seaLevel: 3, offshore: 17, strand: 5, dry: 8, dunes: 30, duneHeight: 2.4, rows: 3, blowout: true, paths: 1, bars: 1, marram: 0.5, driftwood: 1, tideLine: 1, seed: 3 }, x: 24, z: 33 }],
  },
  terrainWater: {
    name: 'Water on the land and the sea by its floor: run-off, a mudflow, a river in flood, waves breaking, the tide',
    description: 'A valley running down to a sandy shore (PLAN3 CX). Rain the ground cannot take runs down the slopes in sheets, gathers into rills in the V of the valley and runs into the river (Weather › Rain: 60 mm/h and more); on the bare soil of the slope to the west a heavy flow carries the earth down as a mudflow and lays it where the slope eases. The river, in its channel across the flood plain, rises with the run-off, overflows onto the plain beside it and drains back when the rain stops; ponds and rivers evaporate in the sun. The sea along the south: its waves shoal over the sloping sand, turn to face the shore and break (spilling on the gentle beach); the tide (a 3 m range at springs) rises and falls over the hours with the moon (Weather › time). sim/runoff.js, sim/openWater.js, sim/seaState.js, render/oceanShore.js.',
    world: { size: [40, 9, 40], h: 0.25, ground: 'none' },
    weather: w({ ambient: 16, humidity: 0.7, windSpeed: 7, windDir: 270, rain: 0, sunshine: 0.7, clouds: 0.4, time: 15, season: 'summer', day: 195, tideRange: 3 }),
    timeScale: 1,
    view: { camera: [6, 9, 46], target: [20, 2.5, 22] },
    walkStart: { p: [14, null, 16], yaw: Math.PI },
    objects: [{ type: 'terrain', params: { width: 40, depth: 40, base: 2.5, surface: 'grass', moisture: 0.3, level: -1.4, sea: true, tideRange: 3, fetch: 0, seed: 7, areas: [
      // the land rising inland (north, -z) and a valley down its middle to the river
      { name: 'Hills', shape: 'rectangle', x: 0, z: -20, width: 60, depth: 30, height: 4, slope: 14, profile: 'linear', surface: 'keep' },
      { name: 'Valley west side', shape: 'rectangle', x: -10, z: -12, width: 14, depth: 16, height: 1.5, slope: 6, profile: 'linear', surface: 'keep' },
      { name: 'Valley east side', shape: 'rectangle', x: 10, z: -12, width: 14, depth: 16, height: 1.5, slope: 6, profile: 'linear', surface: 'keep' },
      // the bare soil slope (a mudflow on it in a downpour)
      { name: 'Bare slope', shape: 'rectangle', x: -14, z: -10, width: 10, depth: 12, height: 0, slope: 0, surface: 'soil', mode: 'add' },
      // the river across the flood plain, its water a little under the plain
      { name: 'River', shape: 'rectangle', x: 0, z: 2, width: 60, depth: 1.6, height: -0.7, slope: 0.25, surface: 'water', level: -0.45 },
      // the shore: sand falling into the sea along the south
      { name: 'Beach', shape: 'rectangle', x: 0, z: 18, width: 60, depth: 22, height: -3.2, slope: 13, profile: 'linear', surface: 'sand' },
    ] }, x: 20, z: 20 }],
  },
  seaBattle: {
    name: 'Sea battle: a Spanish and a British frigate meet in the open sea',
    description: 'Two frigates of the 1780s, one under the Spanish flag, one under the British, cruising in the open sea on opposite courses a mile apart in a fresh breeze. Their lookouts sight each other: the crews beat to quarters, the guns cast loose and run out, and the captains take them in: closing for the weather gauge and across the bow, then broadside to broadside, the guns laid for the range and fired as they bear, reloaded by their crews. Round shot holes the hulls (the sea comes in through the holes under the waterline, the pumps against it), tears the sails and parts the lines (three strikes bring a mast down), and drives splinters among the men. The one beaten strikes her colours: the flag comes down and her guns fall silent. A small place (only the sea), so it builds in seconds. src/ship/battle.js, src/ship/shipDamage.js, src/ship/nations.js.',
    world: { size: [60, 14, 60], h: 0.5, ground: 'none' },
    weather: w({ ambient: 17, humidity: 0.7, windSpeed: 8, windDir: 0, rain: 0, sunshine: 0.85, clouds: 0.3, time: 11, season: 'summer', day: 200 }),
    timeScale: 1,
    view: { camera: [-140, 40, -160], target: [30, 8, 300], follow: 'ships' }, // (follow: the camera kept on the ships, src/render/followShips.js)
    objects: [
      { type: 'openSea', params: { width: 60, depth: 60, level: 7.5 }, x: 30, z: 30 },
      { type: 'frigate', params: { hull: false, nation: 'spain', sails: 'set', cruise: 90, way: -1, seed: 1 }, x: 30, z: 30, y: 7 },
      { type: 'frigate', params: { hull: false, nation: 'britain', sails: 'set', cruise: 270, way: -1, seed: 2 }, x: 330, z: 1500, y: 7, rotation: 90 },
    ],
  },
  secureVehicle: {
    name: 'Securing a vehicle: a squad checks a jeep left standing before it mounts (PLAN3 DG)',
    description: 'A blue squad of five on a dirt yard, a jeep left standing 14 m off. Told to mount up while suspecting it (window.fire.sim.squads[0].suspect, then ai/squadVehicle.js startBoarding), they secure it first: the leader calls "Secure the vehicle! Covering arcs!", the men take a ring round it each facing out over his arc, two go round it crouching at its corners to look under it and at the door to look in; "Vehicle clear!", then they get in one by one, the best driver at the wheel (ai/crewSkills.js). A hostile near it while they check: "Contact at the vehicle!", the boarding given up.',
    world: { size: [40, 6, 40], h: 0.25, ground: 'soil' },
    weather: w({ ambient: 16, windSpeed: 2, time: 15, season: 'summer' }),
    timeScale: 1,
    view: { camera: [8, 14, 2], target: [20, 0, 24] },
    objects: [
      { type: 'car', params: { side: 'blue', heavy: true, crewMen: 0 }, x: 20, z: 26, y: 'auto', rotation: 90 },
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 5, threatX: 0, threatZ: 40 }, x: 20, z: 10 },
    ],
  },
  spiderForest: {
    name: 'Spider forest: the giant spider in its web, monkeys in the trees, songbirds',
    description: 'A small stand of pines and oaks on a misty morning (the creatures of the Fantasy world’s forests, close up and quick to build). Between two pines a giant spider’s web (4 m high, its prey wrapped in it): the spider (legs spanning 3.4 m) waits at its hub, head down. Walk into the web and you stick; it feels the web shake and rushes to you. Come near it on the ground and it climbs a trunk over your way and drops onto you on its thread; it bites (its venom slows you), wraps you in silk and drags you to its web. A torch (2) or fire drives it off; shoot it (7) and it falls, its legs curling up. A troop of macaques moves through the crowns (climbing, leaping from tree to tree, grooming, eating, calling), comes down to the ground now and then and flees up the trees from you, a shot or the spider; a young one comes to look at you if you stand still. Songbirds flit from crown to crown and sing. src/sim/giantSpider.js, src/sim/monkeys.js, src/render/giantSpider.js, src/render/monkeys.js.',
    world: { size: [30, 14, 26], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 12, humidity: 0.88, windSpeed: 1, windDir: 60, fog: 0.25, time: 8.5, season: 'autumn', day: 270 }),
    // (in front of its web, low under the pines' crowns, 4.5 m off: the spider at its hub and the web round it fill the frame)
    view: { camera: [13.4, 1.75, 8.3], target: [14.3, 2.35, 12.7] },
    walkStart: { p: [12, null, 4], yaw: 0 },
    objects: [
      // the grass first: placed 'auto' after the pines it found their crowns, and its layer hung 4 m
      // up through them (from under the stand a ceiling of grassy slabs)
      { type: 'grass', params: { width: 28, depth: 24, height: 0.25, density: 0.5, moisture: 0.5, clearRadius: 0 }, x: 15, z: 13, y: 'auto' },
      ...[[12, 12], [16.5, 13], [8, 16], [20, 17], [13, 20], [6, 10], [24, 11], [17, 23], [9, 22], [22, 6]].map(([x, z], k) => ({ type: 'tree', params: { species: k % 4 === 3 ? 'oak' : 'pine', height: k % 4 === 3 ? 7 : 8 + (k % 3), crownRadius: k % 4 === 3 ? 2.6 : 1.6, seed: k + 2 }, x, z, y: 'auto' })),
      { type: 'giantSpider', params: { span: 3.4, cocoons: 4, seed: 5 }, x: 14.3, z: 12.5, y: 'auto' },
      { type: 'monkeys', params: { species: 'macaque', count: 6, range: 12, seed: 2 }, x: 14, z: 17, y: 'auto' },
      { type: 'animal', params: { species: 'songbird', count: 7, range: 9, seed: 4 }, x: 12, z: 18 },
      { type: 'animal', params: { species: 'rabbit', count: 2, range: 5, seed: 6 }, x: 22, z: 20 },
    ],
  },
  apeGlade: {
    name: 'Ape glade: a troop of gorillas behind its silverback, a pool they will not cross',
    description: 'A glade in a warm forest on a still morning, a pool along its east side. A troop of gorillas lives here: a silverback (the silver saddle of his back, the crest of his skull), females, a blackback and the young. He feeds a while and moves on to another spot of the glade, knuckle-walking; the troop follows him and settles round him where he stops: sitting and feeding (a hand to the mouth, the jaw chewing), pulling up stems and carrying them off to eat, grooming each other, the young up a tree and down again. They are afraid of water: the pool bounds their range; come to its edge they stop, hesitate and hoot, and fleeing they go along the bank, not through it. Walk up to them: the silverback puts himself between you and his troop, rises on his legs, hoots and beats his chest, tears up a branch and throws it at you, then charges on all fours and stops short of you, slapping the ground. Stay and he does it again; a shot sends the whole troop off (he goes last). Sculpted bodies (their muscles, hands with fingers, a face that reads), their hair in shells; how fine by the quality (Graphics). sim/apes.js, sim/waterShy.js, render/apes.js, render/apeAnatomy.js, render/sculpt.js.',
    world: { size: [44, 14, 36], h: 0.25, ground: 'none' },
    weather: w({ ambient: 24, humidity: 0.7, windSpeed: 1, windDir: 60, fog: 0.05, sunshine: 0.8, clouds: 0.3, time: 9.5, season: 'summer', day: 180 }),
    timeScale: 1,
    // (from the pool's west bank (it lies 29..41 m east, 7..33 m north), standing, the troop across the glade before it: not at the grass's roots)
    view: { camera: [25.5, 3.1, 16.2], target: [17.5, 1.9, 18.5] },
    walkStart: { p: [10, null, 6], yaw: 0.4 },
    objects: [
      { type: 'terrain', params: { width: 44, depth: 36, base: 1.5, surface: 'grass', moisture: 0.4, areas: [
        { name: 'Pool', shape: 'ellipse', x: 13, z: 2, width: 12, depth: 26, height: -1.3, slope: 2.5, surface: 'water', level: -0.25 },
        { name: 'Rise', shape: 'ellipse', x: -10, z: 6, width: 16, depth: 12, height: 0.7, slope: 6, surface: 'grass' },
      ] }, x: 22, z: 18 },
      ...[[8, 12, 'oak', 9], [13, 22, 'oak', 10], [20, 26, 'beech', 11], [22, 12, 'oak', 9], [6, 24, 'beech', 10], [16, 30, 'oak', 9], [25, 31, 'beech', 10], [4, 5, 'oak', 9], [19, 4, 'beech', 10], [40, 8, 'oak', 9], [41, 26, 'beech', 10]].map(([x, z, species, height], k) => ({ type: 'tree', params: { species, height, crownRadius: 3, seed: k + 3 }, x, z, y: 'auto' })),
      { type: 'apes', params: { species: 'gorilla', count: 8, range: 14, seed: 4 }, x: 17, z: 18, y: 'auto' },
      { type: 'animal', params: { species: 'songbird', count: 6, range: 10, seed: 4 }, x: 12, z: 20 },
    ],
  },
  riverBank: {
    name: 'At the bank: water-shy animals stop at a stream and call (sim/waterShy.js)',
    description: 'A meadow on a still afternoon, a stream across it (four metres wide, waist deep). On its west bank a flock of sheep, rabbits, a cat and a troop of macaques. A man walks the west side of the meadow, up and down along the hedge: what he comes near moves off from him, east, and so to the water. None of them goes in: at the edge each stops, looks over the water and calls (a bleat, a squeal, a bark), hesitates and goes along the bank instead. Fire a shot (or walk up) and they flee along it, not through it. Sheep, rabbits, cats, monkeys and the apes are water-shy (a paddle deep at most); deer, dogs and horses would swim. sim/waterShy.js, sim/animals.js, sim/monkeys.js.',
    world: { size: [40, 8, 28], h: 0.25, ground: 'none' },
    weather: w({ ambient: 18, humidity: 0.6, windSpeed: 1, windDir: 90, sunshine: 0.85, clouds: 0.3, time: 15.5, season: 'summer', day: 190 }),
    timeScale: 1,
    // (from the east bank, the stream before it and the flock across it)
    view: { camera: [29.5, 3.3, 9.5], target: [19.5, 1.7, 14.5] },
    walkStart: { p: [34, null, 14], yaw: -Math.PI / 2 },
    objects: [
      { type: 'terrain', params: { width: 40, depth: 28, base: 1.5, surface: 'grass', moisture: 0.5, areas: [
        { name: 'Stream', shape: 'rectangle', x: 4.5, z: 0, width: 4, depth: 30, height: -1.2, slope: 0.6, surface: 'water', level: -0.4 },
      ] }, x: 20, z: 14 },
      { type: 'animal', params: { species: 'sheep', count: 6, range: 6, seed: 3 }, x: 18, z: 12, y: 'auto' },
      { type: 'animal', params: { species: 'rabbit', count: 3, range: 4, seed: 5 }, x: 19, z: 19, y: 'auto' },
      { type: 'animal', params: { species: 'cat', count: 1, range: 4, seed: 2 }, x: 20, z: 7, y: 'auto' },
      { type: 'monkeys', params: { species: 'macaque', count: 5, range: 5, seed: 4 }, x: 17, z: 17, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 2.6, seed: 5 }, x: 10, z: 21, y: 'auto' },
      // (the man: he walks the west side, up and down; what he comes near moves off east, to the water)
      { type: 'enemy', params: { count: 1, weapon: 'unarmed', patrol: 'route', patrolWidth: 3, patrolDepth: 20, patrolOffsetX: 0, patrolOffsetZ: 0 }, x: 7, z: 14 },
    ],
  },
  kraken: {
    name: 'The kraken: a gigantic octopus takes a frigate, crushes her and drags her under',
    description: 'The open sea in a fresh breeze, a frigate cruising. Deep under her a kraken (a mantle of 30 m, eight arms of 63 m): it comes up beside her (a swell over it, the water boiling white, then the mantle breaking the surface, its eyes on her), throws its arms out of the sea and over her: four round her hull (up her side, over the rail, across the deck, down the far side and under her keel), three round her masts in coils, one in the air. It squeezes: she heels towards it, her masts go one after another, her sides are stove in and the sea comes in; then it goes down and takes her with it. Every arm is a chain with its own weight, drag and muscle; where it breaks the surface or slaps down there is spray, rings and white water. A lookout who sights it reports a monster and the captain bears away (src/ship/battle.js). A small place (only the sea), so it builds in seconds. src/sim/kraken.js, src/render/kraken.js, src/models/kraken.js.',
    world: { size: [60, 14, 60], h: 0.5, ground: 'none' },
    weather: w({ ambient: 16, humidity: 0.75, windSpeed: 9, windDir: 0, rain: 0, sunshine: 0.7, clouds: 0.45, time: 17.5, season: 'summer', day: 200 }),
    timeScale: 1,
    view: { camera: [-55, 34, 440], target: [55, 7, 312], follow: 'ships' }, // (her course and where it takes her in the frame; then the camera keeps on her and the kraken)
    objects: [
      { type: 'openSea', params: { width: 60, depth: 60, level: 7.5 }, x: 30, z: 30 },
      // (out past the place's own shallow bottom: there the sea is deep, src/ship/frigateWorld.js floorAt)
      { type: 'frigate', params: { hull: false, nation: 'britain', sails: 'set', cruise: 90, seed: 1 }, x: 30, z: 300, y: 7 },
      { type: 'kraken', params: { size: 30, depth: 60, delay: 2, range: 2000, side: 'port', seed: 7 }, x: 60, z: 440, y: 7.5 },
    ],
  },
  krakenStorm: {
    name: 'The kraken at night in a storm',
    description: 'The kraken scene (?scenario=kraken) at night in a gale with rain and a high sea: the frigate under her sails in the dark, the kraken coming up beside her, its wet skin and its arms lit by her lanterns and the lightning, a few faint points of cold light along it. src/sim/kraken.js, src/render/kraken.js.',
    world: { size: [60, 14, 60], h: 0.5, ground: 'none' },
    weather: w({ ambient: 11, humidity: 0.95, windSpeed: 21, windDir: 0, rain: 18, sunshine: 0, clouds: 0.9, cloudKind: 'storm', time: 23.5, season: 'autumn', day: 290 }),
    timeScale: 1,
    view: { camera: [-55, 34, 440], target: [55, 7, 312], follow: 'ships' },
    objects: [
      { type: 'openSea', params: { width: 60, depth: 60, level: 7.5 }, x: 30, z: 30 },
      { type: 'frigate', params: { hull: false, nation: 'pirates', sails: 'set', cruise: 90, seed: 1 }, x: 30, z: 300, y: 7 },
      { type: 'kraken', params: { size: 30, depth: 60, delay: 2, range: 2000, side: 'port', seed: 7 }, x: 60, z: 440, y: 7.5 },
    ],
  },
  submarine: {
    name: 'Submarines: a dive, a torpedo attack, a duel under the sea',
    description: 'A small, fast open sea (45 m deep in the place, deep water off it) in a fresh breeze. Our submarine (a WW2-style diesel-electric boat, 68 m: British) lies surfaced in the middle of it, her watch on the bridge and on the casing; a Spanish frigate cruises past a few hundred metres off, and a Spanish submarine is hunting dived a kilometre away. Her captain sights the frigate and fires a spread of two from the bow tubes, their gyros set for the intercept: the bubble trails run out, a column of water goes up against her side and she settles, the sea pouring in. The enemy submarine hears her and fires: her sound room hears the torpedo coming, the watch tumbles down the hatches and she crash dives, hard over, deep. Walk her decks (you start in the control room): the ladders to the conning tower and the bridge, the torpedo rooms with their reloads on the racks, the messes, the engine room, the pump room under the control room; red light when she is dived. E at the helm takes her: W/S the telegraph, A/D the rudder, R/F the planes (rise / dive), G flood and B blow the main ballast, C crash dive, X emergency blow, 1 surface, 2 periscope depth, 3 to 60 m, Space fire a bow tube at the nearest enemy (T the stern tube), V the periscope. A boat lies alongside: from it, E steps you aboard her casing. src/sub/, render/submarine.js, models/submarine.js.',
    world: { size: [100, 50, 100], h: 1, ground: 'none' },
    weather: w({ ambient: 17, humidity: 0.7, windSpeed: 6, windDir: 30, rain: 0, sunshine: 0.85, clouds: 0.35, time: 10.5, season: 'summer', day: 200 }),
    timeScale: 1,
    view: { camera: [10, 58, 12], target: [52, 44, 52] },
    walkStart: { p: [50.5, null, 50.2], yaw: Math.PI / 2 },
    objects: [
      { type: 'openSea', params: { width: 100, depth: 100, level: 45 }, x: 50, z: 50 },
      // under her: schools of sardines in the upper water (models/seaLife.js 'open'; sim/fishSchool.js: they part round her hull and a torpedo, and close again)
      { type: 'seaLife', params: { width: 96, depth: 96, kind: 'open', schools: 4, fishPerSchool: 240, seed: 9 }, x: 50, z: 50 },
      { type: 'submarine', params: { nation: 'britain', name: 'HMS Sealion', ai: 'hold', depth: 0, crew: 40 }, x: 50, z: 50, y: 45 },
      { type: 'rowBoat', params: { length: 5.0, beam: 1.8, depth: 0.85, crew: 1, moored: false, hullColor: '#3b4a52', label: 'Boat alongside the submarine' }, x: 44, z: 54.5, y: 45 },
      { type: 'frigate', params: { hull: false, nation: 'spain', sails: 'set', cruise: 0, seed: 3 }, x: -520, z: 560, y: 44.5 },
      { type: 'submarine', params: { nation: 'spain', name: 'Tiburón', ai: 'hunt', depth: 30, course: 200, speed: 2.5, crew: 40 }, x: 980, z: 420, y: 45 },
    ],
  },
  suvTrack: {
    movie: SUV_FILM.movie,
    name: 'Test track: the luxury SUV (per-wheel dynamics)',
    description: 'A dirt circuit with the luxury SUV lapping it by itself (a driver at the wheel): over a row of humps (the suspension working: pitch and roll), through a puddle (the splash), round a mud drift pad sideways, along a gravel back straight, and straight into a brick wall each lap (dents, parts torn off, bricks flying, until there is nothing left of it). Its tyres leave ruts and throw dirt. Walk up to it (you start beside the start line) and take it yourself: E at the driver door when it stops, W/S/A/D. Its dynamics: sim/suvDynamics.js; its parts: sim/suvParts.js.',
    world: { size: [130, 5, 60], h: 0.25, ground: 'soil' },
    weather: w({ ambient: 22, humidity: 0.35, windSpeed: 2, windDir: 0, time: 15, season: 'summer' }),
    timeScale: 1,
    view: { camera: [8, 7, 44] },
    walkStart: { p: [17, null, 37], yaw: Math.PI / 2 },
    objects: [
      { type: 'terrain', params: { width: 130, depth: 60, base: 0.4, surface: 'soil', moisture: 0.1, areas: [{"name":"Hump 1","shape":"rectangle","x":-30,"z":-1,"width":0.9,"depth":1.7,"height":0.2,"slope":0.5,"profile":"smooth","surface":"soil"},{"name":"Hump 2","shape":"rectangle","x":-27,"z":1,"width":0.9,"depth":1.7,"height":0.2,"slope":0.5,"profile":"smooth","surface":"soil"},{"name":"Hump 3","shape":"rectangle","x":-24,"z":-1,"width":0.9,"depth":1.7,"height":0.2,"slope":0.5,"profile":"smooth","surface":"soil"},{"name":"Hump 4","shape":"rectangle","x":-21,"z":1,"width":0.9,"depth":1.7,"height":0.2,"slope":0.5,"profile":"smooth","surface":"soil"},{"name":"Hump 5","shape":"rectangle","x":-18,"z":-1,"width":0.9,"depth":1.7,"height":0.2,"slope":0.5,"profile":"smooth","surface":"soil"},{"name":"Puddle","shape":"ellipse","x":-5,"z":0,"width":9,"depth":6,"height":-0.25,"slope":3,"surface":"water","level":-0.08},{"name":"Drift pad (mud)","shape":"ellipse","x":30,"z":-10,"width":28,"depth":26,"height":0,"slope":0,"surface":"mud"},{"name":"Back straight (gravel)","shape":"rectangle","x":-15,"z":-18,"width":70,"depth":7,"height":0,"slope":0,"surface":"gravel"},{"name":"Tyre test road (paved)","shape":"rectangle","x":0,"z":20.5,"width":108,"depth":15,"height":0,"slope":0,"surface":"paving"}] }, x: 65, z: 30 },
      // its driver walks up and gets in; unbelted: at the ram into the wall he goes through the windscreen
      { type: 'suv', params: { side: 'blue', crewMen: 1, crewBoard: 'walk in', belts: 'off', lap: SUV_LAP }, x: 20, y: 'auto', z: 30 },
      // filmed: a tracking camera and cut-aways by the drift pad and the straights (🎬 Movie › ▶ Play movie)
      ...SUV_FILM.cameras,
      { type: 'wall', params: { length: 8, height: 1.6, thickness: 0.6, material: 'brick' }, x: 54, y: 'auto', z: 10, rotation: 90 },
      { type: 'crate', params: { size: 1.1 }, x: 34, y: 'auto', z: 8.4 },
      { type: 'crate', params: { size: 1.1 }, x: 35.3, y: 'auto', z: 8.4 },
      { type: 'crate', params: { size: 0.8 }, x: 46, y: 'auto', z: 8.6 },
      { type: 'wall', params: { length: 10, height: 0.8, thickness: 0.4, material: 'concrete' }, x: 116, y: 'auto', z: 20, rotation: 90 },
      // the tyre test road (PLAN3 EU, sim/tyres.js): a car lapping it over a spike strip under its right wheels (the
      // front right goes down in 10-20 s: it pulls right, the driver limps on, the rim on the road throws sparks)
      // and back over broken glass (a cut by a shard's size: a slow leak); new tyres at its pit each lap
      { type: 'car', params: { bodyColor: '#c8c2b0', crewMen: 1, crewKind: 'civilian', lap: TYRE_LAP }, x: 24, y: 'auto', z: 45.5, rotation: 0 },
      { type: 'spikeStrip', params: { kind: 'spikes', length: 1.1, width: 0.3, density: 1 }, x: 46, y: 'auto', z: 46.4, rotation: 90 },
      { type: 'spikeStrip', params: { kind: 'glass', length: 2.6, width: 2, density: 1.2 }, x: 64, y: 'auto', z: 56, rotation: 90 },
    ],
  },
  winterPass: {
    name: 'Winter mountain road: snow, black ice on the bridge, a gusty side wind (car dynamics)',
    description: 'An early winter morning on a mountain road, the fields under snow, the air just above freezing and a strong gusty wind across the road. The road is wet from the night; on the bridge over the gully (air under its deck: it cooled further in the night) the wet has frozen: black ice, unseen. On the hill top the snow has drifted across the road and turned to slush. A car on winter tyres laps the road (it slows for the slush, comes onto the bridge at its speed, feels the ice go and is slower over it the next time round, the wheel held into the gusts); an empty high-sided box van laps behind it (the gusts push it across its lane and lean on it: it goes much slower); a truck with 7 t on crawls up the hill in its first gear (more and it would not: it would roll back, the driver on the brakes). Yours, on snow chains, stands at the start: E at the driver door, W/S/A/D. Weather › Wind: a gale (30 m/s) blows the van over; Temperature: below −2 °C the whole road freezes; freezingRain: a glaze on everything. sim/groundContact.js, sim/roadIce.js, sim/carWind.js, ai/carDriver.js roadSense.',
    world: { size: [150, 12, 30], h: 0.25, ground: 'soil' },
    weather: w({ ambient: 0.5, humidity: 0.92, windSpeed: 11, windDir: 90, vary: 'changeable', rain: 0, fog: 0.04, sunshine: 0.9, time: 7.6, day: 25, season: 'winter', snowCover: 0, iceCover: 0, roadWet: 0.3 }),
    timeScale: 1,
    view: { camera: [134, 8, 2], target: [100, 3.5, 15] },
    walkStart: { p: [26, null, 22.5], yaw: Math.PI / 2 },
    objects: [
      // the fields under snow; a hill the road climbs (14 %); the road (east lane z 13, west z 17),
      // turning places at its ends; a drift of snow over it on the hill top; a gully at x 140 it bridges
      { type: 'terrain', params: { width: 150, depth: 30, base: 3, surface: 'snow', snow: 0.25, areas: [
        { name: 'Hill', shape: 'rectangle', x: -10, z: 0, width: 36, depth: 30, height: 3, slope: 22, profile: 'linear', surface: 'snow', snow: 0.25 },
        { name: 'Road', shape: 'rectangle', x: 0, z: 0, width: 136, depth: 9, height: 0, slope: 0, surface: 'paving' },
        { name: 'Turning place W', shape: 'ellipse', x: -65, z: 0, width: 20, depth: 25, height: 0, slope: 0, surface: 'paving' },
        { name: 'Turning place E', shape: 'ellipse', x: 65, z: 0, width: 20, depth: 25, height: 0, slope: 0, surface: 'paving' },
        // (a lay-by off the west lane, cleared: yours stands in it, under the night's snow)
        { name: 'Lay-by', shape: 'rectangle', x: -47, z: 6, width: 9, depth: 3.5, height: 0, slope: 0, surface: 'paving' },
        { name: 'Drift on the hill top', shape: 'rectangle', x: -10, z: 0, width: 8, depth: 9, height: 0, slope: 0, surface: 'snow', snow: 0.07 },
        { name: 'Gully', shape: 'rectangle', x: 40, z: 0, width: 8, depth: 30, height: -3.5, slope: 1.2, surface: 'rock' },
      ] }, x: 75, z: 15 },
      // the bridge: a concrete deck over the gully on its banks, a parapet each side
      { type: 'wall', params: { length: 14, height: 1, thickness: 9, material: 'concrete', topFinish: 'asphalt' }, x: 115, y: WINTER_PASS_DECK, z: 15, rotation: 0 },
      { type: 'wall', params: { length: 14, height: 0.9, thickness: 0.3, material: 'concrete' }, x: 115, y: WINTER_PASS_DECK + 1, z: 10.35, rotation: 0 },
      { type: 'wall', params: { length: 14, height: 0.9, thickness: 0.3, material: 'concrete' }, x: 115, y: WINTER_PASS_DECK + 1, z: 19.65, rotation: 0 },
      // a car on winter tyres lapping it, a box van behind it, a loaded truck
      { type: 'car', params: { bodyColor: '#7a1d1d', tyres: 'winter', crewMen: 1, crewKind: 'civilian', lap: WINTER_PASS_LAP(50, 1) }, x: 50, y: 'auto', z: 13, rotation: 0 },
      { type: 'car', params: { bodyColor: '#e8e8e4', length: 5.5, width: 2.1, height: 2.6, mass: 2200, tyres: 'allSeason', crewMen: 1, crewKind: 'civilian', lap: WINTER_PASS_LAP(30, 0.85) }, x: 30, y: 'auto', z: 13, rotation: 0 },
      { type: 'car', params: { bodyColor: '#3b5d3a', length: 5.5, width: 2.2, height: 2.0, powertrain: 'diesel', cargo: 7000, crewMen: 1, crewKind: 'civilian', lap: WINTER_PASS_LAP(12, 0.7) }, x: 12, y: 'auto', z: 13, rotation: 0 },
      // yours: snow chains on
      { type: 'car', params: { bodyColor: '#2f5fa8', tyres: 'chains' }, x: 28, y: 'auto', z: 20.6, rotation: 0 },
      { type: 'tree', params: { species: 'pine', height: 7, crownRadius: 1.8, seed: 3 }, x: 50, y: 'auto', z: 26 },
      { type: 'tree', params: { species: 'pine', height: 6, crownRadius: 1.6, seed: 5 }, x: 58, y: 'auto', z: 4 },
      { type: 'tree', params: { species: 'pine', height: 7, crownRadius: 1.7, seed: 9 }, x: 95, y: 'auto', z: 27 },
    ],
  },
  motocross: {
    name: 'Motocross: a motorcycle and a bicycle on a dirt track (PLAN3 AE)',
    description: "A dirt circuit with kickers on its straights. A rider laps it on a trail bike: leaning into the bends (tan φ = v²/gR; the counter-steer falls out of the bike's own balance), off the kickers into the air, standing on the pegs over the rough, his foot down when he stops; if he comes off, he gets up, walks back, picks it up and gets on again. A stunt rider runs at a bicycle on its stand and vaults onto it, and pedals round the infield. A spare motorcycle stands by the start for you: E by it, W/S, A/D (it leans), Space a hop, held a wheelie; a click fires one-handed. Riding is a skill (Skills › Vehicles): a man without it does not take the bars. sim/bikeDynamics.js, ai/riding.js, rig/motorcycleMesh.js.",
    world: { size: [110, 6, 64], h: 0.25, ground: 'soil' },
    weather: w({ ambient: 21, humidity: 0.35, windSpeed: 2, windDir: 0, time: 15, season: 'summer' }),
    timeScale: 1,
    view: { camera: [30, 9, 62] },
    walkStart: { p: [14, null, 24], yaw: Math.PI / 2 },
    objects: [
      { type: 'terrain', params: { width: 110, depth: 64, base: 0.4, surface: 'soil', moisture: 0.1, areas: [
        { name: 'Kicker 1', shape: 'rectangle', x: -10, z: -2, width: 6.5, depth: 14, height: 1.0, slope: 3, profile: 'linear', surface: 'soil' },
        { name: 'Kicker 2', shape: 'rectangle', x: 0, z: 16, width: 5.7, depth: 14, height: 0.8, slope: 2.6, profile: 'linear', surface: 'soil' },
        { name: 'Whoops', shape: 'rectangle', x: -20, z: 16, width: 8, depth: 6, height: 0.15, slope: 1, noise: 0.12, surface: 'soil' },
        { name: 'Infield (grass)', shape: 'ellipse', x: 0, z: 8, width: 50, depth: 12, height: 0, slope: 0, surface: 'grass' },
      ] }, x: 55, z: 32 },
      // the rider: round the circuit, over the kickers (a lap in the bike's own frame: x along it, z to its right)
      { type: 'motorcycle', params: { kind: 'motorcycle', side: 'blue', crewMen: 1, bodyColor: '#c2401c', lap: MOTO_LAP }, x: 15, z: 30, y: 'auto', rotation: 0 },
      // the stunt rider: beside the bicycle, he runs at it and vaults on; round the infield
      { type: 'motorcycle', params: { kind: 'bicycle', side: 'blue', crewMen: 1, crewStart: 'vault', bodyColor: '#2a7fb8', lap: BIKE_LAP }, x: 34, z: 43, y: 'auto', rotation: 0 },
      // yours, by the start
      { type: 'motorcycle', params: { kind: 'motorcycle', bodyColor: '#d8b020' }, x: 14, z: 21, y: 'auto', rotation: 0 },
      { type: 'crate', params: { size: 0.8 }, x: 9, y: 'auto', z: 22 },
    ],
  },
  ambushValley: {
    name: 'Ambush in the valley (squad tree, headset cameras, command intel)',
    description: 'A red team has drilled the ambush (the squad tree, ai/squadSkills.js): it lies hidden behind a low hedge above the road, a kill zone marked on it. A blue patrol (Alpha, headset cameras on) walks down the road towards it; the red team waits, low and still, throws a stone into the zone to draw them in, and springs it when they are in it ("ambush, ambush, fire!"). Alpha’s cameras stream what they see to the command; Bravo, waiting far up the valley, is told on the radio ("Bravo, Command: four hostiles … seen by Alpha") and knows of them although it cannot see them (ai/intel.js). A low hedge hides them (they lie behind it and fire over it).',
    world: { size: [124, 6, 46], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 14, humidity: 0.8, fog: 0.4, windSpeed: 2, windDir: 0, time: 9, season: 'autumn' }),
    timeScale: 1,
    view: { camera: [40, 16, 4] },
    walkStart: { p: [10, null, 6], yaw: 0 },
    objects: [
      { type: 'road', params: { length: 122, width: 4 }, x: 62, z: 20 },
      { type: 'hedge', params: { length: 30, height: 1.2, thickness: 0.7 }, x: 60, z: 30.4 },
      // (Bravo waits behind a wall, out of the ambush's sight)
      { type: 'wall', params: { length: 12, height: 2.6, thickness: 0.4, material: 'concrete' }, x: 110, z: 9, rotation: 90 },
      { type: 'squad', params: { unit: 'Charlie', side: 'red', size: 4, mission: 'ambush', killX: 0, killZ: -12, killR: 5, lure: 'noise', springWhen: 'half', training: 'veteran' }, x: 60, z: 32 },
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 4, headcams: true, threatX: 112, threatZ: 0 }, x: 4, z: 20 },
      { type: 'squad', params: { unit: 'Bravo', side: 'blue', size: 4, headcams: true, threatX: 2, threatZ: 0 }, x: 117, z: 7 },
    ],
  },
  // the historic formations (PLAN3 EM: ai/formations.js, sim/formations.js, models/formation.js): three
  // fights on one plain, played as a film (its cameras and script track: 🎬 Movie) or walked into
  battleFormations: {
    name: 'Battle formations: the testudo, the pike square, horse archers',
    description: 'Three fights of the ancient world on one dusty plain at the end of a summer afternoon. West: a Roman cohort in testudo (36 veterans, shields locked in front, at the sides and overhead) advances in step on a line of steppe archers loosing volleys at it; the arrows stick in the shields or glance off them by their angle, a man down is replaced by the next of his file; at 24 m it opens its ranks, throws its pila, closes again and charges. In the middle: a square of pikemen, the outer ranks\u2019 points levelled on every side, and six knights charging it: the horses refuse the points, rear and bolt; one driven on is impaled and its rider thrown over the pikes. East: a column of auxiliaries (raw men among veterans) on the march galled by eight horse archers riding their loop round it, each shooting as he passes; the column goes out after them, they feign a retreat and shoot back over their horses\u2019 rumps, and when it breaks they close. 🎬 Movie › ▶ Play movie: the film of it. ai/formations.js, sim/formations.js.',
    world: { size: [260, 10, 150], h: 0.5, ground: 'soil', era: 100 }, // (a dry plain: bare earth, no grass to draw over 4 ha) // (antiquity: no radios, ai/comms.js periodMan)
    weather: w({ ambient: 27, humidity: 0.3, windSpeed: 3, windDir: 200, time: 17.6, season: 'summer' }),
    view: { camera: [130, 30, -12], target: [130, 0, 60] },
    walkStart: { p: [130, null, 8], yaw: 0 },
    movie: FORMATIONS_FILM.movie,
    objects: [
      // the cohort and the archers it advances on
      { type: 'formation', params: { kind: 'testudo', count: 36, side: 'blue', skill: 'veteran', heading: 0, order: 'form', then: 'advance', after: 3, seed: 1 }, x: 40, z: 22 },
      { type: 'formation', params: { kind: 'volleyLine', count: 16, side: 'red', skill: 'regular', heading: 180, order: 'halt', then: 'halt', seed: 2 }, x: 40, z: 84 },
      // the pike square and the knights who charge it
      { type: 'formation', params: { kind: 'pikeSquare', count: 49, side: 'red', skill: 'veteran', heading: 0, order: 'halt', then: 'halt', seed: 3 }, x: 120, z: 75 },
      { type: 'cavalry', params: { kind: 'knights', count: 6, route: '0,0; 0,12', side: 'blue', seed: 5 }, x: 120, z: 22 },
      // the column on the march and the horse archers round it
      { type: 'formation', params: { kind: 'shieldWall', count: 24, files: 3, side: 'blue', skill: 'mixed', heading: 0, order: 'form', then: 'advance', after: 2, target: '0,40', seed: 4 }, x: 185, z: 22 },
      // (their loop out on the column's flank: where they start is the side they keep to)
      { type: 'formation', params: { kind: 'cantabrian', count: 8, side: 'red', skill: 'veteran', heading: -90, order: 'form', then: 'advance', after: 1, seed: 6 }, x: 245, z: 45 },
      ...FORMATIONS_FILM.cameras,
    ],
  },
  arena: {
    name: 'Arena: knights, samurai and kung-fu fighters (archetypes, swords, anatomy)',
    description: 'Three teams deployed as different humans (ai/archetypes.js: their outfits over the soldier figure, their skill trees): knights with longswords (blue), samurai with katanas (red) and a pair of kung-fu fighters bare-handed (green). They close and fight hand to hand: sword cuts and thrusts go through the anatomy (sim/anatomy.js: a cut opens the vessels it reaches, a thrust what it goes through), blood loss and shock take them down (sim/physiology.js). Press Y in the walk-through for x-ray (bones) or echo (vessels) vision. Their skill trees: Rig › Skills.',
    world: { size: [40, 6, 30], h: 0.2, ground: 'grass' },
    weather: w({ ambient: 20, humidity: 0.5, windSpeed: 1, windDir: 0, time: 16, season: 'summer' }),
    timeScale: 1,
    view: { camera: [20, 9, 31] },
    walkStart: { p: [20, null, 27], yaw: -Math.PI / 2 },
    objects: [
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 4, archetype: 'knight', threatX: 14, threatZ: 0 }, x: 11, z: 15 },
      { type: 'squad', params: { unit: 'Bravo', side: 'red', size: 4, archetype: 'samurai', threatX: -14, threatZ: 0 }, x: 29, z: 15 },
      { type: 'squad', params: { unit: 'Charlie', side: 'green', size: 2, archetype: 'kungfu', threatX: 0, threatZ: 8, riflemen: 'unarmed' }, x: 20, z: 6 },
    ],
  },
  dojo: {
    name: 'Dojo yard: throws (a wall, a ledge, open ground)',
    description: 'Three sparring pairs (models/throwPair.js): in each one throws the other, again and again: a hip throw, a foot sweep, a shoulder throw. The man thrown goes as a body with the momentum of the throw (ai/thrown.js, drawn as a ragdoll): on the left into a brick wall, which he hits (an impact that hurts) and comes back off; in the middle off the edge of a terrace and down it, hurt by the fall; on the right onto open ground, where he lands and rolls on. Then he lies a moment and gets up, walks back to his mark, and it goes again. Walk in and throw one yourself (B), or get thrown.',
    world: { size: [26, 8, 16], h: 0.2, ground: 'grass' },
    weather: w({ ambient: 18, humidity: 0.5, windSpeed: 1, windDir: 0, time: 14, season: 'summer' }),
    timeScale: 1,
    view: { camera: [13, 4.5, 15] },
    walkStart: { p: [13, null, 13.5], yaw: 0 },
    objects: [
      { type: 'wall', params: { length: 5, height: 2.4, thickness: 0.4, material: 'brick' }, x: 5, z: 8 },
      { type: 'throwPair', params: { kind: 'mixed', every: 7, delay: 2 }, x: 5, z: 6 },
      { type: 'wall', params: { length: 6, height: 1.6, thickness: 4, material: 'concrete' }, x: 13, z: 5 },
      { type: 'throwPair', params: { kind: 'mixed', every: 8, delay: 3, up: 1.6 }, x: 13, z: 5.6 },
      { type: 'throwPair', params: { kind: 'mixed', every: 7, delay: 4 }, x: 21, z: 6 },
    ],
  },
  fightYard: {
    name: 'Fight yard: disarms, kicks and takedowns (PLAN3 ES)',
    description: 'Five pairs fight bout after bout in a walled yard (models/fightPair.js; ai/closeCombat.js, sim/closeCombat.js), each man picking his move by the situation and the skills he has: on the left a man with a knife and one who takes it off him (a wrist lock puts it in his own hand and he uses it; a blow to the forearm drops it, a kick sends it skidding across the sand, to be picked up or kicked away); then a pistol held on a man at arm\'s length and his answer to it (the gun struck or kicked out of the hand, the one who gets it holds it on the other); a pistol stripped from its holster after a double-leg; two kickers (push kicks to keep the other off, front and round kicks, a kick caught and the standing leg swept, a stomp on the man down); and two grapplers, the second 25 kg heavier (tackles met by the sprawl, throws by the hip block, the man taken down pinned and turned over onto his front, and getting out from under). Who wins each exchange is by skill, strength and balance (the centre of mass over the stance, a man on one leg mid-kick or leaning into a throw goes easiest); the man taken down goes as a body with the drive of it, hurt as the anatomy has it. Walk in (Shift+G disarm, V kick, Shift+V push kick, B throw, Shift+B tackle; on a man down V stomps, B pins; G / V / B as his move comes counter it; E picks up a weapon on the floor).',
    world: { size: [32, 8, 18], h: 0.2, ground: 'soil' },
    weather: w({ ambient: 22, humidity: 0.45, windSpeed: 1, windDir: 0, time: 15, season: 'summer' }),
    timeScale: 1,
    view: { camera: [16, 5.5, 16.5] },
    walkStart: { p: [16, null, 14], yaw: 0 },
    objects: [
      { type: 'wall', params: { length: 28, height: 1.2, thickness: 0.4, material: 'brick' }, x: 16, z: 3 },
      { type: 'wall', params: { length: 10, height: 1.2, thickness: 0.4, material: 'brick' }, x: 2, z: 8, rotation: 90 },
      { type: 'wall', params: { length: 10, height: 1.2, thickness: 0.4, material: 'brick' }, x: 30, z: 8, rotation: 90 },
      { type: 'fightPair', params: { style: 'knife', levelA: 'veteran', levelB: 'regular', delay: 1 }, x: 5, z: 8 },
      { type: 'fightPair', params: { style: 'pistol', levelA: 'elite', levelB: 'regular', delay: 1.5 }, x: 10.5, z: 8 },
      { type: 'fightPair', params: { style: 'holster', levelA: 'veteran', levelB: 'recruit', delay: 2 }, x: 16, z: 8 },
      { type: 'fightPair', params: { style: 'kicks', levelA: 'veteran', levelB: 'veteran', delay: 1 }, x: 21.5, z: 8 },
      { type: 'fightPair', params: { style: 'grapple', levelA: 'elite', levelB: 'regular', heavyB: 25, delay: 2.5 }, x: 27, z: 8 },
    ],
  },
  martialYard: {
    name: 'Martial arts yard: tricking, capoeira, kung fu (PLAN3 FB)',
    description: 'Four pairs spar bout after bout in a walled yard with the martial arts of the skill tree (ai/martialArts.js; models/fightPair.js; the one close-combat table, ai/closeCombat.js, and its world, sim/closeCombat.js). On the left a tricker against a boxer: the tornado kick, the 540, the butterfly kick and the 360 hook, thrown when the boxer is dazed (and now and then cold): the hardest blows in the yard, and for the time he is in the air he stands on nothing: a jab then puts him down, and a kick that misses leaves him open or on the floor. Then two capoeiristas: never still (the ginga), wheeling off the line (the aú), under a blow (the esquiva), the martelo and the armada, the meia lua de compasso with both hands on the floor, the rasteira that takes the leg of a man mid-kick. Two kung fu men: the horse stance, palm strikes that drive a man back, chain punches, side and crescent kicks, the low spinning sweep, the deflecting block. On the right a capoeirista against a kung fu man. A blow lands on the part it meets (the anatomy), a man dropped goes as a body. Walk in: Alt+G the hand, Alt+V the kick (Shift too: a tricking kick), Alt+B the sweep, or the cartwheel with nobody in reach.',
    world: { size: [28, 8, 18], h: 0.2, ground: 'soil' },
    weather: w({ ambient: 24, humidity: 0.45, windSpeed: 1, windDir: 0, time: 16, season: 'summer' }),
    timeScale: 1,
    view: { camera: [14, 4.2, 15.5] },
    walkStart: { p: [14, null, 13.5], yaw: 0 },
    objects: [
      { type: 'wall', params: { length: 24, height: 1.2, thickness: 0.4, material: 'brick' }, x: 14, z: 3 },
      { type: 'wall', params: { length: 10, height: 1.2, thickness: 0.4, material: 'brick' }, x: 2, z: 8, rotation: 90 },
      { type: 'wall', params: { length: 10, height: 1.2, thickness: 0.4, material: 'brick' }, x: 26, z: 8, rotation: 90 },
      { type: 'fightPair', params: { style: 'tricking', levelA: 'elite', levelB: 'regular', delay: 1 }, x: 5, z: 8 },
      { type: 'fightPair', params: { style: 'capoeira', levelA: 'veteran', levelB: 'veteran', delay: 1.5 }, x: 11, z: 8 },
      { type: 'fightPair', params: { style: 'kungfu', levelA: 'veteran', levelB: 'regular', delay: 2 }, x: 17, z: 8 },
      { type: 'fightPair', params: { style: 'arts', levelA: 'veteran', levelB: 'veteran', delay: 1 }, x: 23, z: 8 },
    ],
  },
  wallCourse: {
    name: 'Parkour course: wall run, cat leap, tic-tac, wall flip (PLAN3 FB)',
    description: 'Five lanes of a parkour course, a runner on each (models/wallRunner.js; ai/wallMoves.js, sim/wallMoves.js), each finding his wall by the voxels and its grip by its material. From the left: a wall run along a brick wall over a 2.8 m gap between two platforms, the body tilted into the wall, four steps on it; the same gap beside a steel wall hosed down, where a recruit who tries it anyway finds no grip, slips off and falls into the gap as a body (sim/flung.js), gets up and walks back for more; a cat leap over a 3 m gap to the edge of a higher block, the hands on it, the feet on its face, and the climb-up; a tic-tac off a side wall up to a 2.6 m ledge, higher than a jump climb reaches; and a wall flip: two steps up the wall and over backwards, landing facing the way he came. How far a wall run goes, how high a tic-tac reaches and whether a flip gets its lift come from the push of the foot and the friction of the wall (brick 0.85, steel 0.45, wet half of that), his speed and his experience. Walk in: at a run (Shift) Space beside a wall runs along it, towards a gap with a ledge beyond leaps for it, at a ledge too high with a wall beside it tic-tacs up, and at a wall too high to climb flips off it.',
    world: { size: [36, 10, 24], h: 0.2, ground: 'soil' },
    weather: w({ ambient: 20, humidity: 0.45, windSpeed: 1, windDir: 0, time: 10.5, season: 'summer' }),
    timeScale: 1,
    view: { camera: [17, 6.5, 25.5] },
    walkStart: { p: [9.5, null, 21], yaw: 0 },
    objects: [
      // lane 1: the wall run over a gap (brick)
      { type: 'wall', params: { length: 4, height: 1.2, thickness: 6, material: 'concrete' }, x: 4.5, z: 6 },
      { type: 'wall', params: { length: 4, height: 1.2, thickness: 6, material: 'concrete' }, x: 4.5, z: 14.8 },
      { type: 'wall', params: { length: 14, height: 4, thickness: 0.4, material: 'brick' }, x: 6.5, z: 10, rotation: 90 },
      { type: 'wallRunner', params: { move: 'wallRun', level: 'veteran', heading: 0, up: 1.2, every: 3, delay: 1 }, x: 5.85, z: 4.5 },
      // lane 2: the same beside a steel wall hosed down: no grip
      { type: 'wall', params: { length: 4, height: 1.2, thickness: 6, material: 'concrete' }, x: 12.5, z: 6 },
      { type: 'wall', params: { length: 4, height: 1.2, thickness: 6, material: 'concrete' }, x: 12.5, z: 14.8 },
      { type: 'wall', params: { length: 14, height: 4, thickness: 0.4, material: 'steel' }, x: 14.5, z: 10, rotation: 90 },
      { type: 'wallRunner', params: { move: 'wallRun', level: 'recruit', heading: 0, up: 1.2, every: 4, delay: 2.5, wet: 1, dare: true }, x: 13.85, z: 4.5 },
      // lane 3: the cat leap to a higher block
      { type: 'wall', params: { length: 3, height: 1.2, thickness: 6, material: 'concrete' }, x: 19.5, z: 6 },
      { type: 'wall', params: { length: 3, height: 1.8, thickness: 4, material: 'concrete' }, x: 19.5, z: 14 },
      { type: 'wallRunner', params: { move: 'catLeap', level: 'veteran', heading: 0, up: 1.2, every: 3, delay: 2, lane: 2.6 }, x: 19.5, z: 4.5 },
      // lane 4: the tic-tac off a side wall up to a high ledge
      { type: 'wall', params: { length: 4, height: 2.6, thickness: 3, material: 'concrete' }, x: 25, z: 13.5 },
      { type: 'wall', params: { length: 5, height: 3.8, thickness: 0.4, material: 'brick' }, x: 26.2, z: 9.5, rotation: 90 },
      { type: 'wallRunner', params: { move: 'ticTac', level: 'elite', heading: 0, every: 3, delay: 3 }, x: 25.3, z: 5 },
      // lane 5: the wall flip
      { type: 'wall', params: { length: 3, height: 2.6, thickness: 0.4, material: 'brick' }, x: 31.5, z: 10 },
      { type: 'wallRunner', params: { move: 'wallFlip', level: 'veteran', heading: 0, speed: 4.5, every: 2.5, delay: 1.5 }, x: 31.5, z: 5 },
    ],
  },
  faceGallery: {
    name: 'Faces: a portrait gallery on a cold day (the ladder of detail, faces that live, goosebumps)',
    description: 'People standing for their portraits on a raw autumn afternoon (2 °C, a stiff breeze), set out at the distances of the one level-of-detail ladder for a human (render/people.js, PLAN3 ET). The three nearest have the close rung: their faces live (joy, surprise, fear, anger, pain, disgust by the face’s muscles; the eyes on you while they speak, saccades, blinks; the lips with their voices’ sounds: a line said, a laugh, a cough, crying; the nostrils flare, the ears twitch), their skin in its fine detail (pores, freckles, a bruise, a scarred blind eye, tears and red eyes) and goosebumps on the bare arms of the man in the T-shirt in the cold, their jewellery, their hair’s strands. Behind them the near rung (the face blinks, the skin baked, the hair’s shells, the clothes skinned), then the figure rung (painted, the hair a cap, the clothes baked: a knight’s helm, a magician’s robe and cloak kept), and the crowd far off (the silhouette: the helm, the robe). Graphics › Quality moves every rung: the budgets and reaches by tier. Walk in to look closer.',
    world: { size: [20, 6, 56], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 2, humidity: 0.75, windSpeed: 4, windDir: 250, time: 15, season: 'autumn', day: 300, sunshine: 0.6 }),
    timeScale: 1,
    view: { camera: [10, 1.62, 2.2], target: [10, 1.5, 12] },
    walkStart: { p: [10, null, 1.4], yaw: Math.PI / 2 },
    objects: [
      { type: 'portrait', params: { dress: 'home', seed: 1, expressions: 'joy,surprise,calm,disgust', every: 4, lines: 'Cold enough for you?|The wind goes right through this shirt.|laugh!|I should have brought a coat.', lineEvery: 5, freckles: 0.8, jewellery: 'necklace,earrings', skin: 'light', hair: 'short' }, x: 9.35, z: 3.5 },
      { type: 'portrait', params: { dress: 'home', seed: 2, expressions: 'pain,fear,calm', every: 5, lines: 'I lost it, all of it.|cry!|They said it would hold.', lineEvery: 6, crying: true, jewellery: 'studs,ring' }, x: 10, z: 3.6 },
      { type: 'portrait', params: { dress: 'home', seed: 4, expressions: 'anger,disgust,calm,surprise', every: 4, lines: 'Who did this to you?|cough!|Ask me again and see.', lineEvery: 5.5, blindEye: 'left', blindKind: 'scarred', bruises: 'head', skin: 'medium' }, x: 10.65, z: 3.5 },
      { type: 'portrait', params: { dress: 'winter', seed: 5, expressions: 'calm,joy', every: 6, lines: 'Warm enough in this coat.', lineEvery: 8 }, x: 10.2, z: 6 },
      { type: 'portrait', params: { dress: 'home', seed: 6, expressions: 'calm,surprise', every: 5 }, x: 9.4, z: 9 },
      { type: 'portrait', params: { dress: 'knight', seed: 7, expressions: 'calm' }, x: 10.6, z: 14 },
      { type: 'portrait', params: { dress: 'magician', seed: 8, expressions: 'calm' }, x: 9.3, z: 24 },
      { type: 'portrait', params: { dress: 'knight', seed: 9, expressions: 'calm' }, x: 10.8, z: 36 },
      { type: 'portrait', params: { dress: 'winter', seed: 10, expressions: 'calm' }, x: 9.2, z: 37 },
      { type: 'portrait', params: { dress: 'magician', seed: 11, expressions: 'calm' }, x: 10, z: 46 },
    ],
  },
  bodyParade: {
    name: 'Bodies: a thin runner, a strongman, a heavy man, a tall and a short woman (fat and muscle that move)',
    description: 'People of different builds warming up side by side on a mild morning, in shorts so their bodies show (PLAN3 FH). Each is a body designed from the inside out (sim/bodyDesign.js; the Rig’s Body section makes them): a skeleton (height, the limbs’ and the trunk’s proportions, the shoulders’ and hips’ width), muscle by group, fat by region, a posture. In front a heavy man (34 % fat), a strongman and a short woman; behind them a thin runner, a tall woman, a bodybuilder and an old man with a stoop; farther back people of random builds. They run on the spot, jump and stand in turn, and what is soft on them swings against their bones as they move (sim/softBodies.js jiggle, operator/rig.js jiggleStep: one spring a lump of fat or muscle, driven by the bone’s acceleration): the heavy man’s belly, chest, seat and thighs much, the runner’s barely, the bodybuilder’s hardly at all. It is the close rung of the one level-of-detail ladder for a human (render/people.js): the nearest few get it (the tier’s figureLadder.closeN), the rest keep the silhouette their build gives them, down to the far crowd. The same designs act in the simulation: mass and strength in close combat, what carrying fat costs the stamina, the balance of a stance, who floats, the voice.',
    world: { size: [20, 6, 44], h: 0.25, ground: 'grass' },
    weather: w({ ambient: 19, humidity: 0.5, windSpeed: 1.5, windDir: 250, time: 9.5, season: 'summer', day: 180, sunshine: 0.85 }),
    timeScale: 1,
    view: { camera: [10, 1.5, 1.6], target: [10, 1.15, 12] },
    walkStart: { p: [10, null, 1.2], yaw: Math.PI / 2 },
    objects: [
      { type: 'portrait', params: { dress: 'gym', seed: 21, body: 'heavyMan', moves: 'run,idle,jump,idle', moveEvery: 3, expressions: 'strain,calm', every: 3, lines: 'pant!|Give me a minute.', lineEvery: 12, skin: 'light', hair: 'short' }, x: 9.15, z: 4.0 },
      { type: 'portrait', params: { dress: 'gym', seed: 22, body: 'strongman', moves: 'idle,run,idle,jump', moveEvery: 3, expressions: 'calm,strain', every: 3, skin: 'medium', hair: 'cropped' }, x: 10.05, z: 4.1 },
      { type: 'portrait', params: { dress: 'gym', seed: 23, body: 'shortWoman', moves: 'run,jump,idle,run', moveEvery: 3, expressions: 'joy,calm', every: 4, lines: 'laugh!', lineEvery: 14, hair: 'ponytail' }, x: 10.9, z: 4.0 },
      { type: 'portrait', params: { dress: 'gym', seed: 24, body: 'runner', moves: 'run,run,idle,jump', moveEvery: 3, expressions: 'calm', hair: 'short' }, x: 8.6, z: 5.6 },
      { type: 'portrait', params: { dress: 'gym', seed: 25, body: 'tallWoman', moves: 'jump,idle,run,idle', moveEvery: 3, expressions: 'calm,joy', every: 5, hair: 'long' }, x: 11.5, z: 5.6 },
      { type: 'portrait', params: { dress: 'gym', seed: 26, body: 'builder', moves: 'idle,jump,run,idle', moveEvery: 3, expressions: 'calm', hair: 'cropped', skin: 'tan' }, x: 9.6, z: 6.6 },
      { type: 'portrait', params: { dress: 'gym', seed: 27, body: 'oldMan', moves: 'idle,walk,idle,idle', moveEvery: 4, expressions: 'calm', hair: 'short' }, x: 10.6, z: 6.8 },
      { type: 'portrait', params: { dress: 'gym', seed: 31, body: 'random', moves: 'run,idle', moveEvery: 4 }, x: 9.0, z: 11 },
      { type: 'portrait', params: { dress: 'gym', seed: 32, body: 'random', woman: true, moves: 'idle,run', moveEvery: 4 }, x: 11.0, z: 12 },
      { type: 'portrait', params: { dress: 'home', seed: 33, body: 'heavyMan', moves: 'walk,idle', moveEvery: 5 }, x: 10.0, z: 18 },
      { type: 'portrait', params: { dress: 'home', seed: 34, body: 'random', moves: 'idle,run', moveEvery: 4 }, x: 8.8, z: 26 },
      { type: 'portrait', params: { dress: 'home', seed: 35, body: 'runner', moves: 'run,idle', moveEvery: 4 }, x: 11.2, z: 27 },
      { type: 'portrait', params: { dress: 'home', seed: 36, body: 'strongman', moves: 'idle', moveEvery: 4 }, x: 10.0, z: 36 },
    ],
  },
  // FEAT-197 (PLAN3 GT): the trace maps' acceptance case, replayed: a glass of wine in the face (sim/traceMap.js THROWS)
  wineInFace: {
    name: 'Wine in the face: a man in glasses, his hair, his face and his shirt (wet, stained, drying)',
    description: 'A man in clear glasses and a shirt stands still on a terrace on a mild evening while a glass of red wine is thrown in his face (the throw replayed every forty seconds, washed clean first: models/portrait.js splat). What it does is his trace map (sim/traceMap.js; FEAT-197): a small map of his own surface, four layers (skin, cloth, hair, glasses), written where the drops land and stepped while anything on it runs, soaks, spreads or dries. On the glasses (glass and metal: nothing soaks in) the wine beads and runs, drips off the lenses\u2019 lower rims and leaves a thin red film where the beads dried; his fringe and the front of his hair get wet and clump into locks, darker and glossy, and dry from the roots; on his skin it runs red down his chin and neck; on his collar and shirt front it soaks in and spreads along the weave, a stain that dries darker and stays until washed. Close up only (Graphics \u203a Quality sets the maps\u2019 size and how near): further off the same traces are his body regions\u2019 masks and a stain\u2019s tint, far off nothing new. Try the same throw, and mud, blood, sand, oil, paint or a bucket of water, in the Rig\u2019s workbench (Hit it \u203a Splat).',
    world: { size: [12, 5, 12], h: 0.2, ground: 'stone' },
    weather: w({ ambient: 18, humidity: 0.55, windSpeed: 0.8, windDir: 200, time: 18.6, season: 'summer', day: 200, sunshine: 0.7 }),
    timeScale: 1,
    view: { camera: [6.35, 1.68, 6.05], target: [6, 1.55, 5] },
    walkStart: { p: [6, null, 7.5], yaw: Math.PI },
    objects: [
      { type: 'portrait', params: { dress: 'home', seed: 5, hair: 'short', glasses: true, facing: 0, expressions: 'calm,surprise,anger,calm', every: 3, splat: 'wineInFace', splatAt: 3, splatEvery: 40 }, x: 6, z: 5 },
      { type: 'wall', params: { length: 10, height: 1, thickness: 0.3, material: 'stone' }, x: 6, z: 1.5 },
    ],
  },
  // PLAN3 EV: the Agent tab's kit (ai/agentKit.js, operator/kitGear.js) on agents kitted differently, and two sides of them
  // fighting with it (shields blocking, armour turning blades, a crossbow, thrown axes)
  armoury: {
    name: 'Armoury: agents kitted in the Agent tab (weapons, shields, armour, headgear, tools, skin, limbs)',
    description: 'Agents kitted in the Rig’s Agent tab (ai/agentKit.js; drawn by operator/kitGear.js), standing for inspection in two rows on a courtyard: a wizard with his staff and cloak, a shaman in a carved ritual mask with a torch and tribal tattoos, a miner with his pickaxe in hand, a lantern, a shovel and a rope, a climber in her harness and chalk bag, a carnival reveller with rapier and dagger in a Venetian mask and piercings, a veteran with a dead arm and a limp on his crutch, a riot officer with a clear shield and a gas mask, the crossbowman behind his pavise; behind them two sides fight with what they carry: crusaders (mail under plate, a great helm, a heater shield with its cross, a surcoat over it), a halberdier and a standard-bearer with his dragon banner against Vikings (round shields, a battle axe, a cloak), raiders with an axe in each hand and a Flemish militiaman with his goedendag. Their shields block the blows they see coming and stop arrows and bolts by their angle and stuff; mail and plate turn cuts; the kit’s weight sets their pace. Graphics › Quality: the small kit (pouches, a flask, jewellery) drawn close up only; the helmets, shields, weapons and mantles at every distance. Open any of them in the Rig (Edit › 🦴 Rig) to change his kit.',
    world: { size: [32, 6, 26], h: 0.2, ground: 'soil' },
    weather: w({ ambient: 14, humidity: 0.6, windSpeed: 2, windDir: 200, time: 15.5, season: 'autumn', day: 285, sunshine: 0.7 }),
    timeScale: 1,
    view: { camera: [16, 2.1, 23.5], target: [16, 1.3, 10] },
    walkStart: { p: [16, null, 22], yaw: Math.PI },
    objects: [
      ...['wizard', 'shaman', 'miner', 'climber', 'reveller', 'veteran', 'riot', 'crossbowman'].map((k, i) => ({ type: 'portrait', params: { kit: k, seed: 20 + i, facing: 0, expressions: 'calm', every: 8 }, x: 5.5 + i * 3, z: 15.5 })),
      ...['crusader', 'samuraiPair', 'standard', 'viking'].map((k, i) => ({ type: 'portrait', params: { kit: k, seed: 40 + i, facing: 0, expressions: 'calm', every: 8 }, x: 8 + i * 5.3, z: 12 })),
      { type: 'wall', params: { length: 30, height: 1.1, thickness: 0.4, material: 'stone' }, x: 16, z: 1 },
      armourySquad('blue', 'Lions', ['crusader', 'crusader', 'halberdier', 'standard'], 11, 5, 10),
      armourySquad('red', 'Ravens', ['viking', 'raider', 'raider', 'flemish'], 21, 5, -10),
    ],
  },
  dragonSiege: {
    name: 'Dragon at the walls: a charge, a tail sweep and its fire bring a castle’s wall down',
    description: 'A dragon of fourteen metres attacks a small castle from the south (ai/dragonWalls.js; PLAN3 FA), by its route’s orders. It turns its back to the battlement where the lookouts stand and whips its tail through it: merlons fly, the men are struck and flung off the wall. It plays its fire on the curtain wall: the stone cracks and spalls in the heat. Then it backs off, runs at the cracked stretch, its head down, and rams it with its eleven tonnes, twice: a metre of ashlar does not give to one blow. What its energy breaks out of the wall is thrown into the courtyard as blocks, what the first blow cracked the second breaks, the masonry over the breach sags and comes down, dust rolls off it, and the dragon is hurt by each blow and stands dazed where the wall holds. Last it burns the timber hoarding on the wall’s east end: the boards and shingles catch, char and burn through over minutes (raise Simulation › Time scale to watch), and what the fire has left of the gallery comes down under its own weight. Everything broken is the engine’s shared physics: the ram a vehicle breaks a wall with (sim/crush.js), the load check (sim/collapse.js), the rigid debris, the dust and the impact sounds. Graphics › Quality sets how much debris flies as rigid blocks.',
    world: { size: [60, 13, 52], h: 0.35, ground: 'soil' },
    weather: w({ ambient: 13, humidity: 0.55, windSpeed: 2.5, windDir: 250, time: 17.2, season: 'autumn', day: 280, sunshine: 0.75 }),
    timeScale: 1,
    rigidBodies: true,
    view: { camera: [15.5, 6.5, 43], target: [31, 3, 29.5] },
    walkStart: { p: [12, null, 44], yaw: -2.2 },
    objects: [
      { type: 'grass', params: { width: 58, depth: 20, height: 0.25, density: 0.5, moisture: 0.5 }, x: 30, z: 41 },
      // (its stone not fixed: it stands by its own weight, so a breach comes down; a hoarding on the south wall's east end)
      { type: 'castle', params: { width: 22, depth: 18, wallHeight: 3.4, wallThickness: 1, towerHeight: 6, towerRadius: 2.2, keep: false, hall: false, stables: false, well: false, gateOpen: false, foundation: 2.2, anchored: false, hoarding: 5.5 }, x: 34, z: 20 },
      { type: 'dragon', params: { length: 14, health: 2000, age: 'ancient', start: 'route', fireCapacity: 1.6, route: '34.5,28.8 sweep; 28,40; 28,29 burn; 28,42; 28,29 charge; 28,42; 28,29 charge; 34,38; 38.6,29.6 burn high; 41.6,29.6 burn high; 30,46 rest' }, x: 34, z: 46, rotation: 180 },
      // the lookouts on the south wall-walk
      ...[33.3, 34.5, 35.7].map((x, i) => ({ type: 'enemy', params: { count: 1, spread: 0.5, level: 3.4, weapon: 'unarmed', patrol: 'area', patrolWidth: 1, patrolDepth: 1, seed: 4 + i }, x, z: 28.3 })),
    ],
  },
  impactLab: {
    name: 'Impact lab: what breaks and what is marked, by force and material (glass, a pot, a brick, steel, a crate, a car door, a sandbag, ice on grass, mud, concrete, wood)',
    description: 'Four floors side by side, grass, mud, concrete and a wooden deck, and over each a row of eight things of different stuff that are let go in turn from two and a half metres (models/impactLab.js; PLAN3 FD): a glass pane, a terracotta pot, a brick, a steel plate, a wooden crate, a car door, a sandbag and a block of ice. What each does when it lands is the engine’s one collision rule (sim/contact.js), from the blow’s energy and the two materials (how stiff, how hard, how strong, how brittle each is): the energy lost in the contact is shared by the two by how much each gives, and what one takes past what breaks it, it breaks in its own way. The pane, the pot and the ice shatter into shards on the concrete and the deck and land whole in the mud and the grass, which take their prints instead (the grass laid flat); the brick bursts on the concrete; the crate splinters; the car door and the plate dent where they struck and are struck; the sandbag settles. Then bricks are thrown down onto the car door and the plate (dents), a steel block onto the pane (it shatters even in the mud) and another skidded across each floor (a scrape on the concrete and the deck, a furrow in the mud). The bounce and the friction of each pair come from the same table. Every 45 seconds it runs again; the marks stay and weather.',
    world: { size: [22, 5, 16], h: 0.15, ground: 'soil' },
    weather: w({ ambient: 16, humidity: 0.5, windSpeed: 1, windDir: 200, time: 11, season: 'summer', day: 180, sunshine: 0.85 }),
    timeScale: 1,
    rigidBodies: true,
    view: { camera: [11, 4.2, 15.5], target: [11, 0.6, 7] },
    walkStart: { p: [11, null, 14.5], yaw: Math.PI },
    objects: [{ type: 'impactLab', params: { height: 2.5, lane: 4, spacing: 1.25, every: 45 }, x: 11, z: 7.6 }],
  },
  fairground: {
    name: 'Fairground: soft bodies (helium balloons on the wind, darts and a shot that burst them, a bouncing ball, jelly, a water bed, sandbags)',
    description: 'A fairground on a breezy afternoon (models/fairground.js; PLAN3 FF), every soft thing in it a closed skin of the one line simulation (sim/lines.js, sim/softBodies.js) with a volume it keeps, a shape it springs back to or gives up, and the air it displaces. A balloon seller’s bunch of helium balloons tugs at its strings on the cart’s pole and leans with the gusts (sim/wind.js); now and then one is let go and rises away on the wind, and a man walks his round with one on a string in his hand. At the darts stall darts are thrown at the balloons tied over the board: one struck bursts, its rip running across it, its rags snapping back and falling, and a new one is tied on; a shot from the shooting gallery bursts one of the bunch (fire your own: a round through a balloon bursts it, through the ball or the water bed it leaves a hole they leak through, through jelly it passes). A rubber ball dropped by the path squashes and bounces (its bounce the rubber-on-soil pair of the one collision rule, sim/contact.js), a beach ball is kicked about, the jellies on their table wobble when it is knocked, a hand pressing the water bed in the shop makes its water bulge up round it, and sandbags dropped onto the pile slump and stay slumped. Near you they are simulated; farther off they only breathe as drawn, far off they are still (Graphics › Quality).',
    world: { size: [30, 8, 16], h: 0.15, ground: 'grass' },
    weather: w({ ambient: 21, humidity: 0.45, windSpeed: 2.5, windDir: 300, time: 16, season: 'summer', day: 200, sunshine: 0.9 }),
    timeScale: 1,
    rigidBodies: true,
    view: { camera: [12.5, 3.2, 17.5], target: [12, 1.4, 7.5] },
    walkStart: { p: [10, null, 14], yaw: Math.PI },
    objects: [{ type: 'fairground', params: { balloons: 8, board: 12, dartEvery: 3.5, shotEvery: 11, letGoEvery: 16, carried: true }, x: 13, z: 9 }],
  },
  clothMarket: {
    name: 'Market and camp: cloth that is parted, drawn aside, cut and torn (curtains, a tent, awnings, banners)',
    description: 'A market street and a camp on a windy evening (models/clothWorks.js; PLAN3 EX): three stalls under striped awnings with a cloth hung across each back, a pair of curtains on a rail across the street, a strip curtain and a bead curtain, a ridge tent with its door flaps, banners on their cross bars, a flag, a tarpaulin lashed over a load and a washing line. All of it is cloth of the one line simulation (sim/lines.js): the wind blows it, a body parts it, a hand draws a curtain along its rail and it stays gathered, a blade slits it along its stroke (the slit of no width until it is pulled open, its edge clean; a tear’s ragged, loose threads hanging from it), a round leaves a hole, a hard pull rips it or takes it off its rings and stakes. Men walk their rounds through it (sim/clothCut.js): one draws the street’s curtains aside with his left hand, one goes through the wash, one through the strips and the beads, one cuts his way into the tent through its wall with his knife and out through the other; two men spar with a knife by the tarpaulin. Walk in with a knife on you: G slits the cloth ahead of you (look up for a long cut); without it G grabs and hauls (a curtain off its rings); stab a man and the blade goes through his cloak or his coat too; walk at a curtain and your hand draws it aside, run and you barge through. Near you the cloth is simulated, further off it only sways, far off it is still (Graphics › Quality: the distances and how much cloth is simulated at once).',
    world: { size: [30, 7, 22], h: 0.15, ground: 'soil' },
    weather: w({ ambient: 19, humidity: 0.5, windSpeed: 3.5, windDir: 25, time: 18, season: 'summer', day: 190, sunshine: 0.85 }),
    timeScale: 1,
    view: { camera: [1.2, 3.6, 2.2], target: [15, 1.3, 10.5] },
    walkStart: { p: [3, null, 8], yaw: 0, knife: true },
    objects: [
      // the market street: three stalls along its north side, facing south
      { type: 'marketStall', params: { color: '#a8322c', color2: '#e8dcc0', backColor: '#6d7f5c', goods: 'fruit', seed: 3 }, x: 6, z: 12.5, rotation: 180 },
      { type: 'marketStall', params: { color: '#2f5d86', color2: '#e6dfc8', backColor: '#8a6a4a', goods: 'cloth', seed: 5 }, x: 10.5, z: 12.5, rotation: 180 },
      { type: 'marketStall', params: { color: '#c79a2e', color2: '#efe6cf', backColor: '#7a3f3a', goods: 'pots', seed: 7 }, x: 15, z: 12.5, rotation: 180 },
      // a pair of curtains on a rail across the street
      { type: 'curtain', params: { kind: 'pair', width: 2.2, height: 2.25, material: 'linen', color: '#7f2a32', pattern: 'plain', fullness: 1.7 }, x: 19.5, z: 8.5, rotation: 90 },
      // a strip curtain and a bead curtain in their frames
      { type: 'curtain', params: { kind: 'strips', width: 1.6, height: 2.1, color: '#9fc4cc' }, x: 12.5, z: 17.5 },
      { type: 'curtain', params: { kind: 'beads', width: 1.1, height: 2.0, color: '#b0763a', color2: '#2f6a74' }, x: 6, z: 17.5 },
      // the camp: a ridge tent, a tarpaulin over its stores
      { type: 'tent', params: { length: 3.6, width: 3, color: '#cdbf9a' }, x: 24.5, z: 15.5 },
      { type: 'tarpaulin', params: { length: 2.2, width: 1.3, height: 1.0, material: 'pvc', color: '#3d5c46' }, x: 15, z: 4 },
      // banners and a flag
      { type: 'banner', params: { width: 0.9, height: 2.2, pole: 3.8, color: '#1f3f7a', color2: '#d8b24a', device: 'chevron', tail: 'swallow' }, x: 2.8, z: 12 },
      { type: 'banner', params: { width: 0.8, height: 2.0, pole: 3.6, color: '#7a1f24', color2: '#e8e2d0', device: 'cross', tail: 'point', material: 'silk' }, x: 18, z: 12.8 },
      { type: 'banner', params: { width: 1.0, height: 2.4, pole: 4, color: '#2c5a3a', color2: '#e0c060', device: 'roundel', tail: 'straight' }, x: 21.5, z: 3.5 },
      { type: 'flag', params: { pole: 6, fly: 1.8, hoist: 1.1, design: 'tricolour' }, x: 27.5, z: 6 },
      // a washing line
      { type: 'clothesline', params: { length: 5, height: 1.9, wet: 0.15, sparkAfter: 0 }, x: 7.5, z: 4 },
      // the men on their rounds: along the street through the curtains; through the wash; through the strips and the beads; through the tent, cutting his way
      { type: 'clothWalker', params: { stops: 1, x1: 19, z1: 0, pace: 1.25, wait: 3, delay: 2, dress: 'traveller', seed: 4, blade: false }, x: 4, z: 8.5 },
      { type: 'clothWalker', params: { stops: 1, x1: 0, z1: 5, pace: 1.2, wait: 4, delay: 5, dress: 'home', seed: 9, blade: false }, x: 8.3, z: 1.4 },
      { type: 'clothWalker', params: { stops: 3, x1: 0, z1: 4, x2: 6.5, z2: 4, x3: 6.5, z3: 0, then: 'loop', pace: 1.3, wait: 1, delay: 1, dress: 'winter', seed: 13, blade: false }, x: 6, z: 15.5 },
      { type: 'clothWalker', params: { stops: 1, x1: 0, z1: 7.4, pace: 1.3, wait: 5, delay: 6, dress: 'soldier', seed: 2, blade: true }, x: 25.4, z: 11.8 },
      // two men sparring with a knife by the tarpaulin
      { type: 'fightPair', params: { style: 'knife', levelA: 'veteran', levelB: 'regular', delay: 4 }, x: 19.5, z: 4, rotation: 90 },
    ],
  },
  catacombAltar: {
    name: 'Catacombs: the altar under the dust (settling dust, the breath that blows it off, a map under it)',
    description: 'A crypt off a gallery of the catacombs, untouched for centuries (models/dustyAltar.js; PLAN3 EW): thick dust on the floor, the three steps, the dais and the stone altar, cobwebs strung across the corners, the candle stands and the steps; torches burn on the walls. Everything that faces up lies under the settled layer (sim/dustLayer.js): close up a live layer you see the edges of, far off baked into the stone (render/settleCover.js). Walk in: blow on it (K) and the dust lifts in a little cloud that drifts in the torchlight and settles again; wipe it with your hand (Shift+K). On the altar, under the dust, a treasure map: its lines show where the dust is cleared. Your footprints stay in the floor’s dust; a web you brush tears and its strands drift. Take out your torch (N): its beam shows in the raised dust.',
    world: { size: [10, 4.2, 15], h: 0.1, ground: 'quarrySand' },
    weather: w({ ambient: 12, humidity: 0.7, windSpeed: 0, windDir: 0, time: 22, season: 'autumn', sunshine: 0 }),
    exposure: 'underground',
    timeScale: 1,
    view: { dark: true, camera: [5.9, 2.35, 8.0], target: [5, 1.45, 10.8] },
    walkStart: { p: [5, null, 1.2], yaw: Math.PI / 2 },
    objects: [
      { type: 'dustyAltar', params: {}, x: 5, z: 9 },
      // candles on the stands, burnt down and long out
      { type: 'candle', params: { height: 0.16, radius: 0.04, wax: 'beeswax', color: '#d8c58e' }, x: 3.45, z: 10.8, y: 1.7 },
      { type: 'candle', params: { height: 0.11, radius: 0.04, wax: 'beeswax', color: '#d8c58e' }, x: 6.55, z: 10.8, y: 1.7 },
    ],
  },
  // the cenote (PLAN3 EZ): the island with a sinkhole in its limestone, the sea's water in it, a flooded passage out to the sea
  cenote: {
    name: 'Cenote: a sinkhole on the island (rain down its walls, the sun’s shafts in the pool, a jump from the rim, a flooded passage to the sea)',
    description: 'A small island in a warm sea late in the morning, a shower just over. In its limestone a cenote (models/cenote.js): a round sinkhole 7 m across open to the sky, its rim overhanging, roots and vines hanging down its walls to the water, 3.5 m below the rim a clear pool 4.5 m deep. The pool is the sea’s own water (one water body: sim/waterBody.js waterAt; the tide moves it), and from its wall a flooded passage runs 12 m under the land, with a dog-leg in it, out to the sea: dark in its middle, the light at each end, damselfish in it. The weather shows in it (sim/cenote.js): in rain the water runs off the table of rock and pours over the lip in thin falls, the walls go dark and wet; after the rain the roots and vines drip for minutes, each drop a ring on the pool; mist hangs in the shaft, more in damp air, in the morning and when the sun warms the wet rock (Weather › Rain, Humidity, Time of day). With the sun high its shafts come down through the opening and the mist into the water, the caustics dancing in its patch on the pool’s floor (at noon it stands straight over the pool); early in the morning and in the evening the light climbs the wall and the pool lies in shade. A man runs to the rim and jumps in (the shared plunge: the splash and crown, the cavity and its rings, his air in bubbles), swims to the stair cut in the rock and climbs out; a diver in a scuba set goes down the stair, under, and through the passage to the sea and back, his bubbles gathering on its roof. Walk in at the rim: jump (walk off the edge), dive (C / Ctrl) to the passage’s mouth in the wall below the lip and swim through to the sea (W where you look; a torch: N), or take the stair. PLAN3 EZ.',
    world: { size: [44, 13, 40], h: 0.25, ground: 'none' },
    weather: w({ ambient: 29, humidity: 0.85, windSpeed: 1.5, windDir: 60, rain: 0, sunshine: 1, clouds: 0.15, time: 10.5, season: 'summer', day: 172, latitude: 20.6, waterClarity: 0.97 }),
    timeScale: 1,
    // (from over the rim by the stair's head, down into the shaft: the pool, the sun's patch in it, the hanging roots)
    view: { camera: [26.8, 12.6, 25.6], target: [19.6, 6.4, 18.6] },
    walkStart: { p: [24.6, null, 20.9], yaw: 1.28 },
    objects: [
      // the island (models/island.js), its cenote a little north-west of its middle, the passage out under its north shore;
      // the table still holds the shower (cenoteWet: the drips off the roots and vines, the mist)
      { type: 'island', params: { width: 44, depth: 40, seaLevel: 6, hill: 4, plateau: 1.2, canal: false, pond: false, hut: false, catacombs: '', boatTo: '', pierLength: 5, cenote: true, cenoteWet: 1, seed: 5 }, x: 22, z: 20 },
      // what grows round the rim: a strangler fig and a kapok (their roots go down the walls), palms, bananas, ferns
      { type: 'tree', params: { species: 'fig', height: 6.5, crownRadius: 3.4, seed: 3 }, x: 14.6, z: 21.4, y: 'auto' },
      { type: 'tree', params: { species: 'kapok', height: 8, crownRadius: 3.2, seed: 7 }, x: 17.2, z: 25.6, y: 'auto' },
      { type: 'tree', params: { species: 'palm', height: 5.2, crownRadius: 1.9, seed: 2 }, x: 26.4, z: 22.6, y: 'auto' },
      { type: 'tree', params: { species: 'palm', height: 4.4, crownRadius: 1.7, seed: 5 }, x: 24.2, z: 12.6, y: 'auto' },
      { type: 'tree', params: { species: 'banana', height: 2.6, crownRadius: 1.2, seed: 4 }, x: 15.4, z: 15.2, y: 'auto' },
      { type: 'tree', params: { species: 'treeFern', height: 2.4, crownRadius: 1.3, seed: 6 }, x: 20.8, z: 13.4, y: 'auto' },
      { type: 'tree', params: { species: 'fern', height: 0.8, crownRadius: 0.7, seed: 8 }, x: 16.2, z: 18.2, y: 'auto' },
      { type: 'tree', params: { species: 'fern', height: 0.7, crownRadius: 0.6, seed: 9 }, x: 22.4, z: 14.6, y: 'auto' },
      { type: 'tree', params: { species: 'palm', height: 6, crownRadius: 2, seed: 11 }, x: 33, z: 27, y: 'auto' },
      { type: 'tree', params: { species: 'palm', height: 5, crownRadius: 1.8, seed: 12 }, x: 9.5, z: 28.5, y: 'auto' },
      // the one who jumps (sim/cenote.js jumpIn: again every 45 s) and the cave diver (caveDive: through the passage and back)
      { type: 'actor', params: { act: 'jumpIn', delay: 5, every: 45, dress: 'civilian' }, x: 26.3, z: 16.8, y: 'auto', rotation: 200 },
      { type: 'actor', params: { act: 'caveDive', delay: 2, every: 30, dress: 'civilian' }, x: 23.6, z: 27.2, y: 'auto', rotation: 60 },
      { type: 'animal', params: { species: 'gull', count: 3, range: 14, seed: 4 }, x: 12, z: 6 },
    ],
  },
  droneCamp: {
    name: 'Military camp: drone operations desk',
    description: 'A camp with a swarm of drones flown by the group logic of the drones repo (vendor/drones); a drone operator walks to his desk with a monitor per drone and a tactical map; jammers cut the link to the camp or GNSS.',
    page: 'camp.html',
  },
  rigTest: {
    name: 'Soldier rig test (animations, hit areas, gear)',
    description: 'The sculpted operator on its own page: every animation, the hit areas, the detachable gear, and the squad AI on a range you edit.',
    page: 'rig.html',
  },
  // the smithy on its own (src/smithyPlace.js: the workshop in the Fantasy world's harbour village, as its
  // own importable scene file)
  smithyplace: smithyScene(),
};

// the places in objects (below deck in the carrier) as zones of their scenes
for (const sc of Object.values(SCENARIOS)) liftPlaces(sc);
// the helicopter battle: the carrier's world with a fight in it (src/heliBattle.js)
SCENARIOS.heliBattle = heliBattleScene(cloneScene(SCENARIOS.carrier));
// the intro movie: the Fantasy world with Wreck Point, the opening played as a film (src/intro/)
SCENARIOS.intro = introScene(cloneScene(SCENARIOS.fantasy));
// the office movie: a van in the rain, an office building and its lab, played as a film (src/office/)
SCENARIOS.officeMovie = liftPlaces(officeScene());
// the spell hall: a magician casting every spell of the skill tree, one by one, played as a film (src/spellHall/)
SCENARIOS.spellHall = spellHallScene();
// the king's feast and the jester's fire show: the castle's great hall on its own, a quick scene (PLAN3 BT)
SCENARIOS.feast = {
  name: "The king's feast: the jester's fire show in the great hall",
  description: "The castle's great hall on its own (as it stands in the Fantasy world's castle: models/greatHall.js), on an autumn evening: a hammer-beam roof, tapestries and banners, a fire in the great fireplace, chandeliers of candles, the king on his throne on the dais, his nobles at the high table, lords, ladies and knights down the long tables, servants bringing dishes and wine, minstrels by the fire. On the open floor the jester in motley juggles lit torches, breathes fire (a real jet of flame and heat: what it reaches catches) and spins fire poi; the hall claps, laughs and flinches. sim/feast.js, render/greatHall.js.",
  world: { size: [16, 12, 13], h: 0.25, ground: 'concrete' },
  weather: w({ ambient: 12, windSpeed: 0.5, time: 20.5, season: 'autumn', day: 290, sunshine: 0 }),
  exposure: 'indoor',
  timeScale: 1,
  // (from the corner by the fireplace, high: the hall down its length to the dais; the jester on the floor in it, not filling the view)
  view: { camera: [3.0, 4.2, 9.8], target: [11.5, 1.5, 5.4] },
  walkStart: { p: [6, null, 6.6], yaw: -Math.PI / 2 },
  objects: [
    { type: 'greatHall', params: { standalone: true }, x: 11, z: 14.6, y: 1.0 },
    { type: 'woodPile', params: { arrangement: 'teepee', logs: 6, logLength: 0.9, logRadius: 0.09, moisture: 0.08, stones: false }, x: 2.42, z: 6.6, y: 'auto', ignite: true },
  ],
};
/** A squad of the Agent tab's kitted examples (the armoury: ai/agentKit.js KIT_EXAMPLES), facing its threat along x. */
function armourySquad(side, unit, keys, x, z, threatX) {
  const members = keys.map((k) => {
    const X = KIT_EXAMPLES[k];
    const arch = X.archetype === 'soldier' ? 'civilian' : X.archetype;
    return { name: X.name, kind: 'human', archetype: X.archetype, skill: 'veteran', kit: JSON.parse(JSON.stringify(X.kit)), skills: presetTree(X.archetype, 'elite'), looks: sculptedLooks(arch, X.looks ?? {}), body: sculptBody(arch) };
  });
  const s = squadFromAgents({ name: unit, unit, side, members });
  return { ...s, params: { ...s.params, threatX, threatZ: 0 }, x, z };
}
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

/** A copy of a scene to edit (its places in objects zones again: models/composite.js). */
export function cloneScene(s) {
  return liftPlaces(JSON.parse(JSON.stringify(s)));
}
