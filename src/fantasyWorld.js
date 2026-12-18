import { defaultWeather } from './sim/weather.js';
import { CORE, CORE_ISLAND, SEA_Y, VILLAGE, SMITHY, FOREST, CASTLE, CASTLE_HILL, CASTLE_APPROACH, TEMPLE, TEMPLE_MOUNT, SIEGE, GREAT_FOREST, GREAT_LAND, COLOSSUS, COLOSSUS_SITE, FRIGATE, FRIGATE_AT, DOCKS, riverZ, dragonIsleHeight } from './models/fantasyIsland.js';
import { scatter } from './models/vegetation.js';
import { templeObject } from './models/temple.js';
import { smithyScene } from './smithyPlace.js';

/**
 * The Fantasy world (scenarios.js `fantasy`): the dragon isle in a sea of its own, a world of
 * places (models/fantasyIsland.js: one land, its height function shared by the places' voxels
 * and the drawn ground round them).
 *
 *   ┌─ x → (east)                                       north coast hills
 *   │  ┌──────────────┐
 *   z  │ island:      │   basin                        ┌──────────┐
 *   ↓  │ waterfall,   │                                │  castle  │ (on its hill)
 *      │ church,      │  ┌smithy┐                      └──────────┘
 *      │ volcano      │  └──────┘                        ┌────────┐
 *      └──────────────┘ ┌────────────┐  ── road ──       │ forest │ (in the valley)
 *       (catacombs     │  village    │                   └────────┘
 *        under the     │ (harbour)   │               the ridge along the south coast
 *        church)       └────────────┘
 *
 * Arrive at the harbour village's landing stage; signposts at the roads' ends take you along
 * them (E), the boats round the coast to the old island's pier and back.
 */
const w = (o = {}) => ({ ...defaultWeather(), ...o });
/** The village, the smithy, the castle and the forest: neighbours (the camera close to one makes it the one that runs). */
export const ISLE_GROUP = 'isle';
/**
 * The dragon isle's age (world.era, ai/comms.js periodMan): its knights, archers, guards and
 * garrison shout in their own words, never the modern net's "Alpha, noise 53 metres". The great
 * forest has none: its river patrols are modern teams with radios.
 */
export const ISLE_ERA = 1781;
const local = (P, x, z) => [x - P.origin[0], z - P.origin[2]];
/** The ground of a place: its window of the land (models/fantasyIsland.js fantasyLand). */
const landOf = (P, params = {}) => ({
  type: 'fantasyLand',
  params: { wx: P.origin[0] + P.h / 2, wy: P.origin[1] + P.h, wz: P.origin[2] + P.h / 2, width: P.size[0], depth: P.size[2], ...params },
  x: P.h / 2,
  z: P.h / 2,
});
const sign = (P, [x, z], to, label, [ax, az] = [1.5, 0], yaw = 0) => {
  const [lx, lz] = local(P, x, z);
  return { type: 'signpost', params: { to, label, arriveX: ax, arriveZ: az, arriveYaw: yaw }, x: lx, z: lz, y: 'auto' };
};
const at = (P, x, z, o) => {
  const [lx, lz] = local(P, x, z);
  return { ...o, x: lx, z: lz, y: o.y ?? 'auto' };
};
/**
 * Animals (models/animal.js) at x, z of the world: on whatever is there (a roof, a wall's top, the
 * ground); indoors (under a roof: mice in a house) on the land's level there.
 */
const beasts = (P, x, z, params, indoors = false) => at(P, x, z, { type: 'animal', params, ...(indoors ? { y: SEA_Y + dragonIsleHeight(x, z) - P.origin[1] - P.h + 0.25 } : {}) });
/** A warm stone and the snake that basks on it. */
const sunStone = (P, x, z, species, size = 0.9, seed = 1) => [at(P, x, z, { type: 'boulder', params: { size, seed } }), beasts(P, x, z, { species, range: 5, seed })];

/** The old Forest fire in fog: its fog, its stand of conifers, the fire lit in its woodpile (its frame: 16 × 12 m). */
export const FOGGY_FOREST_WEATHER = { fog: 0.8, humidity: 0.9, ambient: 8, windSpeed: 0.5 };
export function foggyForestObjects() {
  return [
    { type: 'grass', params: { width: 15, depth: 11, height: 0.2, density: 0.5, moisture: 0.2 }, x: 8, z: 6 },
    ...[
      [3, 3], [6, 4.5], [9, 3.2], [12, 4], [4.5, 7.5], [8, 8], [11.5, 8.5], [13.5, 6.5],
    ].map(([x, z], k) => ({ type: 'tree', params: { species: 'pine', height: 5 + (k % 3), crownRadius: 1.2, foliageMoisture: 0.7, seed: k + 1 }, x, z })),
    { type: 'woodPile', params: { arrangement: 'teepee', logs: 6, logLength: 1, logRadius: 0.07, stones: false }, x: 5, z: 6, ignite: true },
    // its floor (PLAN3 BP): a fallen pine and stumps, mushrooms in the needles and on the dead wood,
    // tufts of grass where it opens up, webs in the pines' dead lower branches, beaded in the fog
    { type: 'deadWood', params: { kind: 'log', length: 3.2, radius: 0.16, decay: 0.8, seed: 3 }, x: 10.5, z: 6.2, y: 'auto', rotation: 25 },
    { type: 'deadWood', params: { kind: 'stump', length: 0.45, radius: 0.2, decay: 0.7, seed: 4 }, x: 3.2, z: 9.2, y: 'auto' },
    { type: 'vegetation', params: { shape: 'rectangle', width: 15, depth: 11, trees: 'none', mushrooms: 1.2, grassTufts: 2, webs: 10, vegSeed: 7 }, x: 8, z: 6 },
  ];
}

/** The catacombs under the church (the old Catacombs scene). exitTo: the place their stairs lead up to. */
export function catacombObjects(exitTo = '') {
  return [
    { type: 'catacombs', params: { exitTo }, x: 12, z: 17 },
    // guards on their rounds through the passages, the chambers and their doors
    { type: 'enemy', params: { count: 2, spread: 0.5, patrol: 'route', patrolWidth: 10, patrolDepth: 10 }, x: 7, z: 12 },
    // (its first guard is the jailer: he carries the key of the dungeon cell)
    { type: 'enemy', params: { count: 2, spread: 0.5, seed: 2, patrol: 'route', patrolWidth: 10, patrolDepth: 10, key: true }, x: 17, z: 22 },
    { type: 'enemy', params: { count: 1, spread: 0.3, seed: 5, patrol: 'area', patrolWidth: 14, patrolDepth: 14 }, x: 12, z: 17 },
    // an underground church off the east passage: benches, an altar under a cross, and on it the
    // candles (a paraffin and a beeswax one, as in the old Candles scene, and two more), tall
    // candles on stands either side
    { type: 'cryptChapel', params: {}, x: 30, z: 17 },
    // a scanned stone statue by the wall in front of the dais, facing the aisle: it scorches,
    // cracks and breaks (models/statue.js)
    { type: 'statue', params: { shape: 'gothic', scale: 0.85 }, x: 27.4, z: 21.1, rotation: 90 },
    // brass candelabra at the back of the altar, their candles burning (models/candelabra.js)
    { type: 'candelabra', params: { scale: 0.8 }, x: 30, z: 23.2, y: 1.4, rotation: 180 },
    // a brass vase on the altar, the celebrant's gothic chair in the apse (models/scannedProp.js)
    { type: 'scannedProp', params: { asset: 'vase', scale: 0.8 }, x: 30.8, z: 23.0, y: 1.4 },
    { type: 'scannedProp', params: { asset: 'throne', scale: 0.85 }, x: 28.6, z: 24.4, y: 0, rotation: 150 },
    { type: 'candle', params: { height: 0.12, radius: 0.022 }, x: 29.35, z: 23.0, y: 1.4, ignite: true },
    { type: 'candle', params: { height: 0.09, radius: 0.028, wax: 'beeswax', color: '#e0b04a' }, x: 29.75, z: 23.1, y: 1.4, ignite: true },
    { type: 'candle', params: { height: 0.2, radius: 0.025, wax: 'beeswax', color: '#e8c060' }, x: 30.25, z: 23.1, y: 1.4, ignite: true },
    { type: 'candle', params: { height: 0.15, radius: 0.022 }, x: 30.65, z: 23.0, y: 1.4, ignite: true },
    { type: 'candle', params: { height: 0.4, radius: 0.04, holder: false }, x: 28.3, z: 22.8, y: 1.0, ignite: true },
    { type: 'candle', params: { height: 0.4, radius: 0.04, holder: false }, x: 31.7, z: 22.8, y: 1.0, ignite: true },
  ];
}

/** The church on the old island (zone frame: its crypt is the catacombs). */
export const CHURCH_AT = [24.1, 42.2];

/** The old dragon island: its zone (dragons, church, volcano, waterfall, mill, the house and its guards). */
function islandPlace() {
  return {
    name: 'Dragon island: church, volcano and waterfall',
    label: 'Dragon island: church, volcano & waterfall',
    origin: CORE.origin.slice(),
    world: { size: CORE.size.slice(), h: CORE.h, ground: 'none', era: ISLE_ERA },
    // a morning sun from the south-east: through the south windows of the nave its light falls on the rosette in the crossing
    // (the sky's clock of the world's weather puts it there; view.sun is it without one)
    view: { camera: [71.4, 30, 78.6], walk: true, sun: [0.544, 0.64, 0.544] },
    proxy: { shape: 'hill', color: '#5f7a3a', height: 7, fill: 0.95, sea: 2.9 },
    objects: [
      // (on the far side from the volcano, in the west: a waterfall off a rocky height with a walkway behind it, a river from its pool to the sea;
      // in the east its ground runs on into the rest of the isle: models/fantasyIsland.js)
      { type: 'island', params: { ...CORE_ISLAND }, x: CORE.centre[0], z: CORE.centre[1] },
      // a water mill on the river, its wheel turned by the water running down from the fall to the sea
      { type: 'mill', params: { axleHeight: 0.4 }, x: 15.34, z: 26.94, y: 4.0, rotation: -167.3 },
      // a gothic church being built on the plateau: tower and south arm still in scaffolding
      { type: 'church', params: { crypt: 'catacombs' }, x: CHURCH_AT[0], z: CHURCH_AT[1], y: 'auto' },
      { type: 'house', params: { file: 'buildings/houses/cottage' }, x: 49.3, z: 47, y: 'auto' },
      { type: 'grass', params: { width: 3.4, depth: 3, height: 0.3, density: 0.8, moisture: 0.1, clearRadius: 0.9 }, x: 52, z: 38.1, y: 'auto' },
      { type: 'woodPile', params: { arrangement: 'teepee', logs: 6, logLength: 1.8, logRadius: 0.12, moisture: 0.1, stones: false }, x: 52, z: 38.1, y: 'auto', ignite: true },
      { type: 'tree', params: { species: 'oak', height: 6, crownRadius: 2.4 }, x: 40, z: 14, y: 'auto' },
      // over the beach on its south shore, a camp site (the voyages' crews camp here: models/voyage.js)
      { type: 'campSite', params: { id: 'gullBeach' }, x: ISLE_CAMP[0], z: ISLE_CAMP[1], y: 'auto' },
      // and a restaurant up from the beach, its door to the sea (the voyages' crews eat here by day: src/voyage/ashore.js)
      { type: 'tavern', params: { name: ISLE_INN, width: 5.5, depth: 4.4, tables: 3, locals: 2, wallColor: '#9a7a52' }, x: ISLE_INN_AT[0], z: ISLE_INN_AT[1], y: 'auto' },
      // a volcano on the main hill: asleep until the dragon crawls over it
      { type: 'volcano', params: { radius: 4.5, height: 5.5 }, x: 48.5, z: 19.4, y: 'auto' },
      { type: 'tree', params: { species: 'pine', height: 6.5, crownRadius: 1.8, seed: 3 }, x: 56.1, z: 14, y: 'auto' },
      { type: 'tree', params: { species: 'willow', height: 5, crownRadius: 2, seed: 2 }, x: 40.8, z: 27.6, y: 'auto' },
      { type: 'tree', params: { species: 'pine', height: 5, crownRadius: 1.5, seed: 7 }, x: 23, z: 14.9, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.8, seed: 11 }, x: 58, z: 41, y: 'auto' },
      { type: 'tree', params: { species: 'pine', height: 7.5, crownRadius: 1.9, seed: 12 }, x: 15, z: 20.4, y: 'auto' }, // (on the river's north bank)
      { type: 'tree', params: { species: 'pine', height: 6, crownRadius: 1.6, seed: 13 }, x: 29, z: 9.5, y: 'auto' },
      { type: 'tree', params: { species: 'willow', height: 5.5, crownRadius: 2.2, seed: 14 }, x: 42.5, z: 56, y: 'auto' },
      { type: 'tree', params: { species: 'oak', height: 5.5, crownRadius: 2.2, seed: 15 }, x: 8.5, z: 31, y: 'auto' },
      // round the house: a car (fuel in its tank), a propane bottle at the wall, a garden fence, a log stack
      { type: 'car', params: { bodyColor: '#7a2b25' }, x: 43.6, z: 44.5, y: 'auto', rotation: 90 },
      { type: 'gasCylinder', params: { capacity: 11, fill: 0.7 }, x: 52.6, z: 46.2, y: 'auto' },
      { type: 'fence', params: { length: 8, style: 'rails' }, x: 49.3, z: 42.4, y: 'auto' },
      { type: 'woodPile', params: { arrangement: 'stack', logs: 12, logLength: 1.2, logRadius: 0.1, stones: false, kindling: false }, x: 46, z: 50.2, y: 'auto' },
      { type: 'enemy', params: { count: 2, spread: 1, patrol: 'area', patrolWidth: 12, patrolDepth: 12 }, x: 46.8, z: 42, y: 'auto' },
      // a dragon: it rests on the terrace on the hillside, crawls up to the hilltop, over to the
      // church and up its walls, over the roof, down to its north arm where it smells the catacombs under it, and flies back
      { type: 'dragon', params: { route: '30.6,20.8 rest; 51,21.6 climb; 24.1,42.2 climb; 24.2,33.4 sniff; 30.6,20.8 fly rest' }, x: 30.6, z: 20.8, rotation: 0 }, // (lying north-south: east-west its tail lay in the waterfall's stream and hung over the lip)
      // a second, younger dragon (koi scales) in the west: now and then it flies out and picks a fight with the first, in the air over the island (ai/dragonAir.js)
      { type: 'dragon', params: { length: 8, colours: 'koi', route: '12,44 rest; 34,32 fly fight; 12,44 fly rest', seed: 2 }, x: 12, z: 44, rotation: 30 },
      // the road east out of it, to the harbour village (models/fantasyIsland.js ROADS)
      sign(CORE, [66.5, 55.2], 'village', 'Road: east to the harbour village', [-1.8, 0], 180),
      // crows by the church, pigeons on it, rabbits on the hill by the house, gulls on the shore
      { type: 'animal', params: { species: 'crow', count: 5, range: 12, seed: 2 }, x: 30, z: 49, y: 'auto' },
      { type: 'animal', params: { species: 'pigeon', count: 6, range: 10, seed: 3 }, x: 24, z: 36, y: 'auto' },
      { type: 'animal', params: { species: 'rabbit', count: 4, range: 8, seed: 4 }, x: 56, z: 34, y: 'auto' },
      { type: 'animal', params: { species: 'gull', count: 4, range: 10, seed: 5 }, x: 60, z: 52, y: 'auto' },
      // the sea round it (models/seaLife.js): fish schools, crabs, an octopus on the rocks, seagrass and wrack
      { type: 'seaLife', params: { width: 68, depth: 62, kind: 'coast', density: 0.8, sharks: 0, seed: 3 }, x: 34, z: 31 },
    ],
  };
}

/** The harbour village on the south coast: where you arrive (its landing stage), the square, the roads out. */
function villagePlace() {
  const P = VILLAGE;
  const house = (x, z, params, rotation = 0) => at(P, x, z, { type: 'villageHouse', params, rotation });
  const prop = (x, z, kind, params = {}, rotation = 0) => at(P, x, z, { type: 'villageProp', params: { kind, ...params }, rotation });
  return {
    name: 'Harbour village',
    label: 'Harbour village (landing stage)',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none', era: ISLE_ERA },
    view: { camera: [16, 12, 40], walk: true },
    proxy: { color: '#7d8a55', height: 4, fill: 0.7, sea: SEA_Y - P.origin[1] },
    objects: [
      landOf(P),
      // the landing stage out into the bay, a boat round the coast to the dragon island's pier
      { type: 'landingStage', params: { length: 9, sea: SEA_Y - P.origin[1] - P.h, boatTo: 'island', boatLabel: 'Boat: round the coast to the dragon island' }, x: local(P, 86, 0)[0], z: local(P, 0, 66)[1], y: 0 },
      // a boat alongside the stage, out across the bay to the frigate at anchor (its bow out along the stage)
      at(P, 87.7, 72.0, { type: 'rowBoat', params: { goesTo: 'frigate', label: 'Boat: out to the frigate at anchor', hullColor: '#2b2b2b', stripeColor: '#d9a040', insideColor: '#b89870', arriveX: 0, arriveY: 0.6, arriveZ: 1.7, arriveYaw: -90, moored: true, mooring: 1.2, seed: 9 }, y: SEA_Y - P.origin[1] - P.h, rotation: -90 }),
      // houses round the square, either side of the road (models/villageHouse.js: stone or plastered
      // ground floors, timber-framed upper storeys, tiles, thatch or shingles; drawn modelled)
      house(75, 51.5, { width: 5.5, depth: 4.25, storeys: 2, ground: 'stone', roof: 'tiles', plasterColor: 'cream', seed: 3 }),
      house(91, 51, { width: 6, depth: 4.5, storeys: 1, ground: 'stone', roof: 'thatch', plasterColor: 'white', seed: 8 }),
      house(77, 62.5, { width: 5.5, depth: 4.25, storeys: 2, ground: 'plaster', roof: 'shingles', plasterColor: 'ochre', seed: 5 }, 90),
      house(93, 64, { width: 5.5, depth: 4.25, storeys: 2, ground: 'timber', roof: 'tiles', plasterColor: 'white', jetty: 0.35, seed: 11 }, 180),
      // the harbour tavern by the landing stage, its door to the sea (models/voyage.js: the bar, its
      // keeper, tables and chairs, two locals): the voyages' crews come ashore and eat and drink here
      at(P, TAVERN_AT[0], TAVERN_AT[1], { type: 'tavern', params: { name: 'The Anchor', width: 5.2, depth: 4.4, tables: 2, locals: 2 } }),
      // the smith's open forge on the square (his workshop itself: the smithy place, up the lane)
      prop(85.2, 50.2, 'forge', { seed: 2 }),
      // the square's furniture: the well, a market stall, a cart, firewood, barrels, crates, sacks, fences, lanterns
      prop(89.5, 55.2, 'well', { seed: 4 }),
      prop(94.6, 55.4, 'stall', { seed: 6 }),
      prop(96.4, 55.2, 'sacks', { count: 3, seed: 7 }, 30),
      prop(88.0, 61.6, 'cart', { load: 'sacks', seed: 3 }, -20),
      prop(79.1, 51.3, 'woodpile', { length: 1.8, seed: 5 }, 90),
      prop(86.7, 52.9, 'barrel', { count: 2, seed: 9 }),
      prop(88.6, 66.3, 'barrel', { count: 3, seed: 12 }, 20),
      prop(87.9, 64.7, 'crate', { count: 4, seed: 13 }, -10),
      prop(88.4, 62.9, 'sacks', { count: 4, seed: 14 }),
      prop(75.0, 48.7, 'fence', { length: 5, seed: 15 }),
      prop(72.6, 61.2, 'fence', { length: 4, seed: 16 }, 90),
      prop(81.2, 55.2, 'lantern', { seed: 17 }, 180),
      prop(92.0, 59.0, 'lantern', { seed: 18 }),
      prop(86.9, 64.9, 'lantern', { seed: 19 }, 90),
      at(P, 97, 51, { type: 'grass', params: { width: 2.2, depth: 1.6, height: 0.9, density: 0.9, moisture: 0.1, clearRadius: 0 } }),
      at(P, 72.5, 64, { type: 'tree', params: { species: 'oak', height: 6.5, crownRadius: 2.6, seed: 21 } }),
      at(P, 99, 54, { type: 'tree', params: { species: 'willow', height: 5.5, crownRadius: 2.2, seed: 22 } }),
      // the roads out: west to the dragon island, north to the smithy, east up to the castle and along the valley to the forest
      sign(P, [71.2, 56.4], 'island', 'Road: west to the dragon island (church, volcano)', [1.6, 0]),
      sign(P, [80.6, 49.2], 'smithy', 'Smithy: go in', [0, 1.6]),
      sign(P, [99.5, 57.2], 'castle', 'Road: up to the castle', [-1.6, 0], 180),
      sign(P, [99.5, 62.5], 'forest', 'Path: along the valley to the forest', [-1.6, 0], 180),
      sign(P, [94, 49.4], 'siege', 'Path: up to the siege field (the catapult)', [0, 1.6], 0),
      // south-west off the square's end: down the causeway to the docks (the frigate alongside, the shipyard)
      sign(P, [75.1, 66.6], 'frigate', 'Road: down to the docks (the frigate at the quay, the shipyard)', [-1.2, -1.2], 90),
      // its animals: cats about the houses, pigeons on the square, crows by the willow, gulls on
      // the landing and the shore, mice in the houses and the woodpile
      beasts(P, 79, 57, { species: 'cat', coat: 'tabby', range: 9, seed: 2 }),
      beasts(P, 89, 58.5, { species: 'cat', coat: 'black', range: 9, seed: 7 }),
      beasts(P, 84, 58, { species: 'pigeon', count: 9, range: 12, seed: 3 }),
      beasts(P, 96.5, 57, { species: 'crow', count: 4, range: 12, seed: 4 }),
      beasts(P, 86, 64.5, { species: 'gull', count: 6, range: 12, seed: 5 }),
      beasts(P, 91, 51, { species: 'mouse', count: 3, range: 2, seed: 1 }, true),
      beasts(P, 75, 51.5, { species: 'mouse', count: 2, range: 1.8, seed: 2 }, true),
      beasts(P, 93, 64, { species: 'mouse', coat: 'houseMouse', count: 2, range: 1.8, seed: 3 }, true),
      beasts(P, 85, 53.2, { species: 'mouse', coat: 'woodMouse', count: 2, range: 2.5, seed: 4 }),
      // the king's procession up and down the square on the castle road: two war elephants, the king in
      // the first's howdah with archers, two knights on barded horses riding escort beside them (sim/mounts.js)
      at(P, 98, 57.7, { type: 'cavalry', params: { kind: 'elephants', count: 2, route: '0,0; -21,0', side: 'blue', archers: 2, seed: 7 } }),
      at(P, 96, 59.9, { type: 'cavalry', params: { kind: 'knights', count: 2, route: '0,0; -17,0', side: 'blue', seed: 8 } }),
      // horses at the west end of the square by the fence, saddled (E by one to ride it: walk/horseRide.js)
      beasts(P, 74.2, 57.6, { species: 'horse', coat: 'bay', tack: true, range: 1.5, seed: 3 }),
      beasts(P, 73.6, 60.6, { species: 'horse', coat: 'dappleGrey', tack: true, range: 1.5, seed: 5 }),
      // in the bay by the landing stage (sparser, as in a harbour): a school or two, crabs, jellyfish
      // (and a pod of dolphins coming into the bay, out past it: sim/cetaceans.js)
      at(P, 86, 63, { type: 'seaLife', params: { width: 32, depth: 30, kind: 'harbour', dolphins: 1, podSize: 5, roam: 40, seed: 6 }, y: 0 }),
    ],
  };
}

/** The smithy off the village square (the smithy scene: src/smithyPlace.js). */
function smithyPlace() {
  const P = SMITHY;
  const sc = smithyScene();
  return {
    name: 'Smithy: forging a sword',
    label: 'Smithy',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    world: { ...sc.world, era: ISLE_ERA }, // (its own ground layer, as the scene's: the square's level ground)
    exposure: sc.exposure,
    weather: sc.weather,
    timeScale: sc.timeScale,
    view: { ...sc.view },
    proxy: { color: '#8a7d6a', height: 3.4, fill: 0.9, sea: 0 },
    objects: [
      // the square round it (level: nothing over its ground layer) and the sea's level, for the ground drawn round it
      landOf(P, { grass: false }),
      ...sc.objects,
      // inside by the doorway: back out to the square
      { type: 'signpost', params: { to: 'village', label: 'Out to the village square', arriveX: 1.6, arriveZ: 0, arriveYaw: 0 }, x: 1.05, z: 2.4 },
      // mice along its walls, at the coal and the wood
      { type: 'animal', params: { species: 'mouse', count: 2, range: 1, seed: 6 }, x: 2.5, z: 0.5, y: 0 },
    ],
  };
}

/** The forest in the valley between the castle hill and the ridge on the south coast (the old Forest fire in fog). */
function forestPlace() {
  const P = FOREST;
  return {
    name: 'Forest fire in fog',
    label: 'Forest in the fog valley',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, era: ISLE_ERA }, // (its ground layer the valley's level floor, as the old scene's)
    // (the fog lies in the valley: its own weather, the inversion caps the plume)
    weather: { ...FOGGY_FOREST_WEATHER },
    timeScale: 6,
    view: { camera: [-4, 9, 14] },
    proxy: { color: '#3f5a32', height: 6, fill: 0.6, sea: 0 },
    objects: [
      // the valley floor (level: nothing over its ground layer) and the sea's level, for the ground drawn round it
      landOf(P, { grass: false }),
      ...foggyForestObjects(),
      sign(P, [121, 66.6], 'village', 'Path: back along the valley to the village', [1.6, 0]),
      sign(P, [130.6, 60.8], 'castle', 'Path: up to the castle', [0, 1.6]),
      sign(P, [135.4, 65.2], 'temple', 'Path: up the mountain to the temple', [0, -1.6], 90),
      sign(P, [127, 71.2], 'greatForest', 'Path: south over the ridge into the great forest', [0, -1.6], 0),
      // red squirrels in the pines, rabbits at its edge, a few crows
      beasts(P, 126.5, 64, { species: 'squirrel', coat: 'red', count: 2, range: 5, seed: 3 }),
      beasts(P, 131, 69, { species: 'rabbit', count: 3, range: 4, seed: 6 }),
      beasts(P, 133, 63.5, { species: 'crow', count: 4, range: 6, seed: 8 }),
      // a giant spider (sim/giantSpider.js): its web strung between the two pines at the stand's
      // east end, its prey hanging wrapped in it; it hunts what comes into the stand, fears the fire
      at(P, 132.8, 65.3, { type: 'giantSpider', params: { span: 3.4, cocoons: 3, seed: 5 } }),
      // a troop of macaques in the pines (sim/monkeys.js), songbirds flitting from crown to crown
      at(P, 127, 66, { type: 'monkeys', params: { species: 'macaque', count: 5, range: 10, seed: 2 } }),
      beasts(P, 125, 66.5, { species: 'songbird', count: 6, range: 7, seed: 4 }),
    ],
  };
}

/**
 * The temple on the mountain east of the forest (models/temple.js: its shell, and its candles,
 * candelabras, braziers and spider webs as objects of their own). Its air keeps its mass (a
 * pressure solve: sim/airPressure.js): the wind at its great door, a draught through it when it
 * is open that blows the candles out.
 */
function templePlace() {
  const P = TEMPLE;
  return {
    name: 'Temple on the mountain',
    label: 'Temple on the mountain',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none', era: ISLE_ERA, airPressure: true },
    view: { camera: [3, 10, 21], walk: true }, // (inside its own box: on the path below the temple)
    proxy: { color: '#cfc6b2', height: 12, fill: 0.5, sea: SEA_Y - P.origin[1] },
    objects: [
      landOf(P),
      at(P, TEMPLE_MOUNT.c[0], TEMPLE_MOUNT.c[1], templeObject({ length: 14, width: 9, height: 6 }, { rotation: 0 })),
      sign(P, [156, 64.2], 'forest', 'Path: down the mountain to the forest', [0, 1.6], 270),
      // a buzzard soaring over the mountain, pigeons on the temple, crows on the summit, an adder on a warm stone
      beasts(P, 156, 58, { species: 'buzzard', range: 20, seed: 4 }),
      // a golden eagle over the mountain, its eyrie on the crags above the temple
      beasts(P, 160, 52, { species: 'eagle', nest: true, range: 30, seed: 6 }),
      beasts(P, 157, 59, { species: 'pigeon', count: 5, range: 8, seed: 2 }),
      beasts(P, 149, 66, { species: 'crow', count: 3, range: 8, seed: 5 }),
      ...sunStone(P, 151.5, 63.5, 'adder', 0.8, 3),
    ],
  };
}

/**
 * The siege field (PLAN2 H): on the slope under the north hills a catapult and its crew
 * (models/catapult.js) loosing burning bolts at a palisade and stacked logs down by the plaza.
 */
function siegePlace() {
  const P = SIEGE;
  return {
    name: 'Siege field: the catapult',
    label: 'Siege field (catapult)',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none', era: ISLE_ERA },
    view: { camera: [22, 13, 4], walk: true },
    proxy: { color: '#7d8a4f', height: 6, fill: 0.9, sea: SEA_Y - P.origin[1] },
    objects: [
      landOf(P, { grass: false }), // (bare, trampled ground: the bolts set only what they hit alight)
      at(P, 98, 18, { type: 'catapult', params: { power: 6000, interval: 28, burning: true, side: 'red' }, rotation: 0 }),
      // the targets down the slope: a palisade of boards, stacked logs either side of it
      at(P, 98, 35, { type: 'fence', params: { length: 6, height: 2, style: 'boards', moisture: 0.1 } }),
      at(P, 93.5, 34.5, { type: 'woodPile', params: { arrangement: 'stack', logs: 12, logLength: 1.2, logRadius: 0.1, stones: false, kindling: false } }),
      at(P, 102.5, 34.5, { type: 'woodPile', params: { arrangement: 'stack', logs: 12, logLength: 1.2, logRadius: 0.1, stones: false, kindling: false } }),
      sign(P, [94, 40.5], 'village', 'Path: down to the village', [0, -1.6], 180),
      // crows on the trampled field (the catapult's shots scatter them), rabbits on the slope, adders on warm stones
      beasts(P, 104, 26, { species: 'crow', count: 8, range: 12, seed: 6 }),
      beasts(P, 90, 27, { species: 'rabbit', count: 4, range: 7, seed: 2 }),
      // the village's stock on the field: cattle west of the catapult, a flock of sheep east of it (used
      // to its loosing: past 8 m they only look up, sim/herds.js)
      beasts(P, 88, 14, { species: 'cattle', count: 4, range: 6, seed: 3 }),
      beasts(P, 106, 25, { species: 'sheep', count: 9, range: 6, seed: 4 }),
      // a patrol of knights riding round the field's west end
      at(P, 86, 24, { type: 'cavalry', params: { kind: 'knights', count: 4, route: '0,0; 7,0; 7,8; 0,8', side: 'blue', seed: 9 } }),
      ...sunStone(P, 106.5, 38.5, 'adder', 0.9, 1),
      ...sunStone(P, 87.5, 15, 'adder', 0.8, 2),
    ],
  };
}

/**
 * The great forest (PLAN3 M): south of the ridge, from its river up to two peaks. The vegetation
 * follows the height (above the sea) and the climate its zones give it: rainforest along the warm,
 * humid, often rainy river (kapok giants over figs, palms and tree ferns), broadleaf woods above it,
 * conifers higher up, larch, dwarf pine and juniper at the tree line, alpine meadow (flowers,
 * stones) over it, bare rock and snow on the peaks in their own cold (models/vegetation.js). On
 * the floor of the woods (PLAN3 BP, sim/groundCover.js): dead wood with mushrooms on it and by it,
 * fly agarics and porcini under the conifers, chanterelles under the broadleaves, wildflowers in
 * the clearings, grass tufts in the open and up on the meadow; webs in the lower branches.
 */
const FOREST_BANDS = [
  { lo: 0.6, hi: 5, v: { trees: 'mix: rainforest', treeDensity: 4.5, treeAge: 70, ageSpread: 0.7, shrubs: 5, shrubKind: 'treeFern', flowers: 0.2, flowerColor: 'red', mushrooms: 0.12, deadWood: 1.5, webs: 2, grassTufts: 0.3 } },
  { lo: 5, hi: 11, v: { trees: 'mix: temperate', treeDensity: 3.2, treeAge: 55, ageSpread: 0.6, shrubs: 2.5, shrubKind: 'shrub', flowers: 0.6, flowerColor: 'wildflowers', mushrooms: 0.25, deadWood: 2, webs: 3, grassTufts: 1.2 } },
  { lo: 11, hi: 17, v: { trees: 'mix: conifers', treeDensity: 4, treeAge: 50, ageSpread: 0.6, shrubs: 1, shrubKind: 'juniper', mushrooms: 0.25, deadWood: 2, webs: 2.5, grassTufts: 0.4 } },
  { lo: 17, hi: 22, v: { trees: 'mix: alpine', treeDensity: 2.5, treeAge: 60, ageSpread: 0.5, shrubs: 3, shrubKind: 'dwarfPine', flowers: 0.8, flowerColor: 'alpine', grassTufts: 1.2, webs: 1 } },
  { lo: 22, hi: 25, v: { flowers: 3, flowerColor: 'alpine', stones: 3, stoneSize: 0.6, grassTufts: 2 } },
  { lo: 25, hi: 99, v: { stones: 2, stoneSize: 0.9 } },
];
/**
 * The river patrols of the great forest (world x, z): their base on the north bank of the river
 * (models/riverCamp.js: tents, the fire, a jetty, a footbridge to the south bank), and from it each
 * day two squads and a boat. The river runs west to east; upstream is west, so its left bank is the
 * north one.
 *  - Alpha (left bank: four and their dog, Rex, ranging ahead of the point man; the leader, second
 *    in the file, its handler): out of the camp at 08:00 upstream along the north bank through the
 *    rainforest, a halt at the turn till 15:30 (sentries round the leader), back to the camp by the
 *    evening, where they stay the night (a stop till 08:00: ai/patrol.js `till`).
 *  - Bravo (right bank: four, no dog): over the footbridge at 08:15, upstream along the south bank,
 *    the same halt, back over the bridge.
 *  - The boat: a rowing boat at the jetty, a soldier at its oars, up the river to the turn and back
 *    between 07:30 and 18:30, lying at the jetty between rounds (sim/boatPatrol.js); what he sees he
 *    reports on the radio to Alpha and Bravo.
 * Their paths are drawn (the patrol panel: their patrolPath, the boat's lap) and can be edited there.
 * By the sky's clock when it runs (the riverPatrol scene: a minute a second); with it standing
 * still each stop till a time is a pause of its seconds.
 */
export const RIVER_CAMP = { c: GREAT_LAND.camp.c, fire: [160, 135.5], jetty: { x: 157, z0: 139, z1: 144.5 }, bridge: { x: 162, z0: 138.5, z1: 155.5 } };
/** The paths, world x, z: each squad's from its start in the camp to its turn; the boat's round from its berth. */
export const RIVER_PATROLS = (() => {
  const north = [152, 146, 140, 134, 128, 122, 116, 110].map((x) => [x, +(riverZ(x) - 7.5).toFixed(2)]);
  const south = [150, 144, 138, 132, 126, 120, 113].map((x) => [x, +(riverZ(x) + 9).toFixed(2)]);
  const up = [150, 141, 132, 123, 114].map((x) => [x, +(riverZ(x) - 0.4).toFixed(2)]);
  return {
    alpha: { start: [156.4, 136.6], pts: north },
    bravo: { start: [163.6, 136.6], pts: [[162, 137.9], [162, 156.1], [156, 155.6], ...south] },
    boat: { berth: [153, 145.5], turn: [107, +riverZ(107).toFixed(2)], up, down: up.map(([x, z]) => [x, +(z + 0.8).toFixed(2)]).reverse() },
  };
})();
/** A squad's path as its patrolPath text (in its own frame: from its start): the camp, the way out, the turn. */
function dayTrip(start, pts, leave, campHalt = true) {
  const rel = ([x, z]) => `${+(x - start[0]).toFixed(2)},${+(z - start[1]).toFixed(2)}`;
  return [`0,0 30s ${leave}${campHalt ? ' halt' : ''}`, ...pts.slice(0, -1).map((q) => `${rel(q)} patrol`), `${rel(pts[pts.length - 1])} 60s till15:30 halt look patrol`].join('; ');
}
function riverPatrolObjects(P) {
  const L = (x, z) => local(P, x, z);
  const sea = SEA_Y - P.origin[1]; // (the river's level in the place's frame)
  const C = RIVER_CAMP, R = RIVER_PATROLS;
  const [cx, cz] = C.c;
  const team = (unit, [x, z], path) => {
    const [lx, lz] = L(x, z);
    return {
      type: 'squad',
      params: {
        unit, side: 'red', size: 4, skill: 'mixed', training: 'all',
        // (in file: a rifleman on point, the leader (the dog's handler in Alpha), the gunner, a rifleman at the rear)
        men: [{ role: 'rifleman' }, { role: 'leader' }, { role: 'gunner' }, { role: 'rifleman' }],
        patrolPath: path, patrolOrder: 'back and forth', leash: 25, nvg: 'leader', packs: 'role',
      },
      x: lx, z: lz, y: 'auto',
    };
  };
  const [bx, bz] = R.boat.berth;
  // (the boat lies bow upstream, west: rotation 180°; its route in its own frame, bow along +x)
  const boatRel = ([x, z]) => [+(bx - x).toFixed(2), +(bz - z).toFixed(2), 2.5];
  const lap = [[0, 0, 2], ...R.boat.up.map(boatRel), boatRel(R.boat.turn), ...R.boat.down.map(boatRel)];
  return [
    at(P, cx, cz, {
      type: 'riverCamp',
      y: sea,
      params: {
        ground: GREAT_LAND.camp.level,
        jettyX: C.jetty.x - cx, jettyZ0: C.jetty.z0 - cz, jettyZ1: C.jetty.z1 - cz, jettyDeck: 0.6,
        bridgeX: C.bridge.x - cx, bridgeZ0: C.bridge.z0 - cz, bridgeZ1: C.bridge.z1 - cz,
        bridgeY0: +dragonIsleHeight(C.bridge.x, C.bridge.z0).toFixed(2), bridgeY1: +dragonIsleHeight(C.bridge.x, C.bridge.z1).toFixed(2), bridgeRise: 1.9,
      },
    }),
    at(P, C.fire[0], C.fire[1], { type: 'woodPile', params: { arrangement: 'teepee', logs: 6, logLength: 0.9, logRadius: 0.08, moisture: 0.15, stones: false }, ignite: true }),
    team('Alpha', R.alpha.start, dayTrip(R.alpha.start, R.alpha.pts, 'till8')),
    at(P, R.alpha.start[0] + 0.8, R.alpha.start[1] + 1, { type: 'dog', params: { name: 'Rex', breed: 'shepherd', side: 'red', unit: 'Alpha', start: 'range', handler: 1 } }),
    // (no ring round the leader in the camp: the bridge is beside it)
    team('Bravo', R.bravo.start, dayTrip(R.bravo.start, R.bravo.pts, 'till8:15', false)),
    {
      type: 'rowBoat',
      params: { side: 'red', crewMen: 1, label: 'Patrol boat', length: 3.4, beam: 1.3, thwarts: 2, hullColor: '#4b5a46', insideColor: '#7d8572', stripeColor: '#2a3326', moored: true, mooring: 1.5, unit: 'Boat', lap, dayFrom: 7.5, dayTo: 18.5, patrolPause: 90, turnPause: 30 },
      x: L(bx, bz)[0], z: L(bx, bz)[1], y: sea, rotation: 180,
    },
  ];
}
/** No trees or shrubs in the camp's yard, on its jetty, at the ends of its footbridge or on the patrols' stops. */
function riverCampClear(x, z) {
  const C = RIVER_CAMP;
  const E = GREAT_LAND.camp;
  // (a tree on a stop of a patrol's path: its point man could not reach it, the squad held there)
  const R = RIVER_PATROLS;
  if ([R.alpha.start, ...R.alpha.pts, R.bravo.start, ...R.bravo.pts].some(([px, pz]) => Math.hypot(x - px, z - pz) < 2.5)) return true;
  if (Math.hypot((x - E.c[0]) / (E.rx + 2.5), (z - E.c[1]) / (E.rz + 2.5)) < 1) return true;
  if (Math.abs(x - C.bridge.x) < 2.5 && z > C.bridge.z0 - 3 && z < C.bridge.z1 + 3) return true;
  return Math.abs(x - C.jetty.x) < 2.5 && z > C.jetty.z0 - 3 && z < C.jetty.z1;
}
function greatForestPlace() {
  const P = GREAT_FOREST;
  const [ox, , oz] = P.origin, [sx, , sz] = P.size;
  // (each band where the land is between its heights; the place's frame from the world's)
  const veg = FOREST_BANDS.flatMap((B, k) =>
    scatter({ ...B.v, vegSeed: 11 + k }, (x, z) => {
      const h = dragonIsleHeight(x, z);
      return h >= B.lo && h < B.hi && !riverCampClear(x, z);
    }, [ox + 1, oz + 1, ox + sx - 1, oz + sz - 1], (x, z) => ({ x: +(x - ox).toFixed(2), z: +(z - oz).toFixed(2) }), { max: 1200, maxFlowers: 9000 }),
  );
  return {
    name: 'The great forest: rainforest by the river up to the peaks',
    label: 'Great forest',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none' },
    // (low over the river at its mouth, looking up it to the camp: no crown in the way; the old
    // [46, 16, 64] stood inside an oak's leaves)
    view: { camera: [10, 9, 56], target: [62, 5, 50], walk: true },
    proxy: { color: '#2f5a28', height: 14, fill: 0.95, sea: SEA_Y - P.origin[1] },
    objects: [
      landOf(P),
      // its climate: the river warm, humid and often rainy; the peaks cold (a snow shower over them)
      { type: 'weatherZone', params: { width: 110, depth: 34, edge: 10, rain: 4, temperature: 27, fog: 0.2, windSpeed: -1, fogHeight: 10 }, x: 48, z: 56, y: 0 },
      { type: 'weatherZone', params: { width: 34, depth: 30, edge: 8, rain: 3, temperature: -4, fog: -1, windSpeed: -1 }, x: 80, z: 12, y: 0 },
      { type: 'weatherZone', params: { width: 20, depth: 18, edge: 6, rain: -1, temperature: 3, fog: -1, windSpeed: -1 }, x: 54, z: 8, y: 0 },
      ...veg,
      sign(P, [127, 93.4], 'forest', 'Path: north over the ridge to the forest in the valley', [0, 1.6], 180),
      sign(P, [87.5, COLOSSUS_SITE.axis], 'colossus', 'Path: west out onto the point (the colossus in the sea)', [1.6, 0], 0),
      // the river patrols: their base on the north bank, two squads (Alpha with its dog on the
      // left bank, Bravo on the right) out and back each day, a boat up and down the river
      ...riverPatrolObjects(P),
      // its life: a tiger in the rainforest by the river (it does not hunt you unless it is set to),
      // grass snakes there, adders on warm stones higher up; squirrels in the broadleaf woods and the
      // conifers, rabbits in the clearings and on the alpine meadow, wood mice; crows and wood
      // pigeons in flocks, gulls at the river, buzzards soaring over the peaks
      beasts(P, 112, 143, { species: 'tiger', range: 16, seed: 3 }),
      beasts(P, 104, 144, { species: 'grassSnake', count: 2, range: 8, seed: 1 }),
      beasts(P, 140, 141, { species: 'grassSnake', range: 8, seed: 4 }),
      ...sunStone(P, 125, 125, 'adder', 0.9, 5),
      ...sunStone(P, 152, 121, 'adder', 0.9, 6),
      beasts(P, 120, 128, { species: 'squirrel', coat: 'red', count: 3, range: 10, seed: 2 }),
      beasts(P, 150, 113, { species: 'squirrel', coat: 'grey', count: 2, range: 8, seed: 7 }),
      beasts(P, 105, 122, { species: 'rabbit', count: 5, range: 10, seed: 3 }),
      beasts(P, 160, 113, { species: 'rabbit', count: 3, range: 8, seed: 8 }),
      beasts(P, 120, 135, { species: 'mouse', coat: 'woodMouse', count: 3, range: 4, seed: 5 }),
      beasts(P, 115, 132, { species: 'crow', count: 6, range: 18, seed: 9 }),
      beasts(P, 135, 128, { species: 'pigeon', count: 8, range: 18, seed: 10 }),
      beasts(P, 122, 147, { species: 'gull', count: 4, range: 14, seed: 11 }),
      beasts(P, 164, 104, { species: 'buzzard', range: 30, seed: 12 }),
      beasts(P, 138, 101, { species: 'buzzard', range: 30, seed: 13 }),
      // monkeys in the trees (sim/monkeys.js): capuchins in the rainforest by the river, langurs in
      // the broadleaf woods above it; songbirds in both
      at(P, 114, 123, { type: 'monkeys', params: { species: 'capuchin', count: 7, range: 14, seed: 3 } }),
      at(P, 126, 115, { type: 'monkeys', params: { species: 'langur', count: 5, range: 14, seed: 5 } }),
      beasts(P, 116, 125, { species: 'songbird', count: 3, range: 10, seed: 6 }),
      beasts(P, 130, 117, { species: 'songbird', count: 2, range: 10, seed: 7 }),
      // golden eagles over the peaks (an eyrie on the higher), stooping on the alpine meadow's rabbits
      beasts(P, 166, 102, { species: 'eagle', nest: true, range: 34, seed: 19 }),
      beasts(P, 140, 104, { species: 'eagle', range: 30, seed: 20 }),
      // red deer in the broadleaf woods and up on the alpine meadow (a stag with each), a sounder of
      // wild boar rooting under the trees by the river, foxes hunting the clearings' mice and rabbits
      beasts(P, 128, 118, { species: 'deer', count: 4, range: 22, seed: 14 }),
      beasts(P, 152, 106, { species: 'deer', count: 2, range: 14, seed: 15 }),
      beasts(P, 110, 132, { species: 'boar', count: 3, range: 14, seed: 16 }),
      beasts(P, 108, 122, { species: 'fox', range: 14, seed: 17 }),
      beasts(P, 122, 134, { species: 'fox', range: 12, seed: 18 }),
      // in the river and its mouth (models/seaLife.js): fish, crabs, a ray; a blacktip shark come up
      // into the mouth where it is deep enough for it
      at(P, 132, 149, { type: 'seaLife', params: { width: 96, depth: 18, kind: 'river', sharks: 1, seed: 8 }, y: 0 }),
    ],
  };
}

/**
 * The castle's layout (PLAN3 BR): turned so that its gate faces north (models/castle.js has it to
 * -x: rotation -90), up the spur of its hill; at (x, z) of its own frame (the courtyard's middle,
 * on the ground; x out through the gate, z across) the world's point (snapped as the voxeliser
 * snaps the castle's origin to a voxel's middle).
 */
export const CASTLE_TURN = -90;
const snapIn = (P, v, k) => P.origin[k] + (Math.floor((v - P.origin[k]) / P.h) + 0.5) * P.h;
export const CASTLE_AT = [snapIn(CASTLE, CASTLE_HILL.c[0], 0), snapIn(CASTLE, CASTLE_HILL.c[1], 2)];
/** A point of the castle's frame (lx out to the gate's side, lz across) in the world (x, z). */
export const castleXZ = (lx, lz) => [CASTLE_AT[0] - lz, CASTLE_AT[1] + lx];
/** The castle's size (its params): width along its frame's x (the gate's way), depth across. */
// (deep enough for the great hall along its back wall: PLAN3 BT; its foundations deeper, its corners off the hilltop)
const CASTLE_DIMS = { width: 24, depth: 26 };
/** The cherry avenue along the spur (world x, z of each tree; its seed). */
export const CHERRY_AVENUE = [10.4, 13.2, 16.0, 18.8].flatMap((z, k) => [-1, 1].map((s) => ({ x: CASTLE_APPROACH.x + s * (3.05 + 0.12 * ((k + (s > 0)) % 2)), z: z + 0.25 * s, seed: 11 + k * 2 + (s > 0) })));

/**
 * The castle on its hill (models/castle.js), its gate to the north: in its courtyard the pond, fed
 * by lion heads on a carved fountain wall, and the ancient oak by it (models/castleCourt.js; the
 * oak a hero tree, models/tree.js ancientOak); before its gate the ditch cut across the spur, the
 * drawbridge over it (raised and lowered by the windlass in the gate passage, a story, the
 * director, the guards on an alarm: sim/castleCourt.js); the road up the spur between Japanese
 * cherries in bloom, their petals drifting down onto it. Its garrison; the roads down.
 */
function castlePlace() {
  const P = CASTLE;
  const A = CASTLE_APPROACH;
  const [cx, cz] = CASTLE_AT;
  const placed = (lx, lz, o) => {
    const [x, z] = castleXZ(lx, lz);
    return at(P, x, z, { rotation: CASTLE_TURN, ...o });
  };
  return {
    name: 'Castle on the hill',
    label: 'Castle',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none', era: ISLE_ERA },
    // (from the north-west, over the cherry avenue to the gate and the drawbridge)
    view: { camera: [4, 20, -4], walk: true },
    proxy: { color: '#8c8a80', height: 16, fill: 0.6, sea: SEA_Y - P.origin[1] },
    objects: [
      landOf(P),
      at(P, cx, cz, { type: 'castle', rotation: CASTLE_TURN, params: { ...CASTLE_DIMS, keepHeight: 11, well: false, hall: false, foundation: 6 } }),
      // the great hall along its back wall (models/greatHall.js): the king's evening feast, the jester's fire show (sim/feast.js)
      at(P, cx, cz, { type: 'greatHall', rotation: CASTLE_TURN, params: { ...CASTLE_DIMS } }),
      // the fire in its hearth (lit)
      at(P, ...castleXZ(-8.58, -8.0), { type: 'woodPile', params: { arrangement: 'teepee', logs: 6, logLength: 0.9, logRadius: 0.09, moisture: 0.08, stones: false }, ignite: true }),
      // the pond, the fountain wall, the ditch's masonry, the drawbridge and its windlass
      at(P, cx, cz, { type: 'castleCourt', rotation: CASTLE_TURN, params: { ...CASTLE_DIMS, ditchNear: A.ditch.z1 - cz, ditchFar: A.ditch.z0 - cz, ditchDepth: A.ditch.depth } }),
      // the ancient oak by the pond, its hollow towards the water
      placed(-5.4, 4.2, { type: 'tree', params: { species: 'ancientOak', height: 13, crownRadius: 6.6, trunkRadius: 0.95, branches: 7, foliageDensity: 0.6, seed: 4 } }),
      // the cherry avenue up the spur to the bridge, in bloom
      ...CHERRY_AVENUE.map((t) => at(P, t.x, t.z, { type: 'tree', rotation: (t.seed * 47) % 360, params: { species: 'sakura', height: 5.2 + (t.seed % 3) * 0.35, crownRadius: 3.0 + (t.seed % 2) * 0.3, trunkRadius: 0.17, branches: 5, foliageDensity: 0.85, seed: t.seed, bloom: 1 } })),
      // the garrison: two on their round in the courtyard, one at the gate (by the windlass)
      at(P, ...castleXZ(-6.5, -0.5), { type: 'enemy', params: { count: 2, spread: 1, seed: 7, patrol: 'area', patrolWidth: 6, patrolDepth: 3 } }),
      at(P, ...castleXZ(-8.8, -1.6), { type: 'enemy', params: { count: 1, spread: 0.3, seed: 8 } }),
      sign(P, [126.6, 9.9], 'village', 'Road: down to the village', [1.4, 1.4]),
      sign(P, [134, 52.4], 'forest', 'Path: down into the valley (the forest)', [0, -1.6], 90),
      // crows on its walls and in the courtyard, pigeons about the keep, the stable cat, mice, rabbits on the hill outside
      beasts(P, 126, 38, { species: 'crow', count: 6, range: 14, seed: 3 }),
      beasts(P, 131, 41, { species: 'pigeon', count: 5, range: 10, seed: 4 }),
      beasts(P, 124, 36, { species: 'cat', coat: 'ginger', range: 8, seed: 5 }),
      beasts(P, 121.5, 42, { species: 'mouse', count: 3, range: 3, seed: 6 }),
      beasts(P, 140, 52, { species: 'rabbit', count: 4, range: 5, seed: 7 }),
    ],
  };
}

/**
 * The colossus in the sea (models/seaColossus.js) off the great forest's west coast, where the
 * swell rolls in from the open west and breaks on its rock: the headland's point with a waystone
 * on its beach, the causeway from there out along the sunken spur to the landing on the rock,
 * awash (you wade it, ankle deep, or swim where you step off it; the waves wash over it), the
 * steps up to the ledge round the giant's feet. A coarse grid (half-metre voxels), most of it
 * sea. Its own weather: the world's, the wind fresher off the open sea (a bigger swell).
 */
export const COLOSSUS_WEATHER = { windSpeed: 9, windDir: 0 };
function colossusPlace() {
  const P = COLOSSUS;
  const S = COLOSSUS_SITE;
  const sea = SEA_Y - P.origin[1]; // (the still sea's level in its frame: 9.25 m)
  const seaO = sea - P.h; // (in its objects' frame: theirs starts a voxel up, over the place's floor layer)
  const [sx, sz] = local(P, ...S.statue);
  const [lx] = local(P, S.landing, S.axis);
  const [bx] = local(P, S.shore + 3, S.axis);
  return {
    name: 'The sea colossus: the causeway out to the giant on its rock',
    label: 'Sea colossus',
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none', era: ISLE_ERA },
    weather: { ...COLOSSUS_WEATHER },
    // from the north-east, low over the sea: the giant on its rock, the waves breaking on it, the causeway
    view: { camera: [sx + 38, 12, sz - 34], target: [sx + 2, sea + 12, sz], walk: true },
    // (not built yet: its figure on its rock where it stands, render/proxies.js; a grey box stood in the sea for it)
    proxy: { shape: 'statue', at: [sx, sz], height: 25, color: '#77776e', sea },
    objects: [
      landOf(P),
      // the giant on its rock, facing the shore (its torch a beacon over the sea)
      { type: 'seaColossus', params: { sea: seaO, bed: S.bed, rock: S.rock }, x: sx, z: sz, y: 0 },
      // the causeway from the landing on the rock back to the beach, along the spur
      { type: 'causeway', params: { length: S.shore - S.landing, sea: seaO }, x: lx, z: sz, y: 0 },
      // the waystone at its head on the beach (where you come ashore here), the path back up the point
      at(P, S.shore + 3, S.axis - 2.4, { type: 'waystone', params: { label: 'Waystone: the causeway out to the colossus', facing: 180 } }),
      // a camp site on the point's dry sand (the voyages' crews camp here: models/voyage.js)
      at(P, POINT_CAMP[0], POINT_CAMP[1], { type: 'campSite', params: { id: 'point' } }),
      sign(P, [82.6, S.axis + 2], 'greatForest', 'Path: back up the point into the great forest', [-1.6, 0], 180),
      // gulls on the giant's shoulders and the rock, on the beach; the sea's life round the rock and along the spur
      at(P, S.statue[0], S.statue[1], { type: 'animal', params: { species: 'gull', count: 6, range: 14, seed: 4 } }),
      beasts(P, S.shore + 6, S.axis + 3, { species: 'gull', count: 4, range: 8, seed: 9 }),
      // (and dolphins round the rock, a humpback out in the open sea past it: sim/cetaceans.js)
      { type: 'seaLife', params: { width: 90, depth: 30, kind: 'coast', density: 0.6, sharks: 0, dolphins: 1, whales: 1, roam: 60, seed: 12 }, x: (bx + sx) / 2, z: sz, y: 0 },
    ],
  };
}

/**
 * The frigate in the bay south-west of the village (models/frigate.js, its layout
 * src/ship/frigateLayout.js): a Spanish frigate of the 1780s, 46 m on deck, 26 eighteen-pounders
 * on her gun deck, three masts square-rigged, her sails furled on the yards. She lies alongside
 * the stone quay of the docks (models/docks.js; its ground the land's: models/fantasyIsland.js
 * DOCKS), her starboard side to it, a brow from the quay up to her entry port; behind the quay
 * the shipyard (a hull on the stocks, the sawpit, the rope walk, the workshop: src/ship/shipyard.js,
 * its shipwrights mend a ship that comes in damaged). The road from the village square comes down
 * the causeway to the quay; a boat at the village's landing stage rows you out as well (you come
 * up her side at the entry port onto the starboard gangway, and E there takes you back down into
 * the boat and ashore).
 */
function frigatePlace() {
  const P = FRIGATE;
  const sea = SEA_Y - P.origin[1]; // (the still sea's level in its frame: 5.75 m)
  const seaO = sea - P.h; // (in its objects' frame)
  const [fx, fz] = local(P, ...FRIGATE_AT);
  return {
    name: 'The frigate at the docks: the quay and the shipyard',
    label: 'Frigate (at the docks)',
    group: ISLE_GROUP,
    origin: P.origin.slice(),
    // (the 1780s: nobody here has a radio, ai/comms.js periodMan)
    world: { size: P.size.slice(), h: P.h, ground: 'none', era: 1781 },
    // from the north-east, over the yard: the quay, her hull alongside it, the rig, the bay beyond
    view: { camera: [fx + 31, 21, fz - 37], target: [fx + 1, sea + 7, fz - 3], walk: true },
    proxy: { color: '#3a2c20', height: 40, fill: 0.12, sea },
    objects: [
      landOf(P, { shell: 0.5 }), // (a thin shell of ground: the quay is a big flat, and most of the place is sea)
      // the docks: the quay she lies at, the shipyard behind it (before her: her voxels over the brow's where they meet)
      { type: 'docks', params: { level: DOCKS.level, shipX: FRIGATE_AT[0] - DOCKS.x0, shipZ: FRIGATE_AT[1] - DOCKS.z1 }, x: local(P, DOCKS.x0, 0)[0], z: local(P, 0, DOCKS.z1)[1], y: seaO },
      // the harbour office on the quay's east end, the yard's forge behind the workshop's end
      at(P, DOCKS.x0 + 47.2, DOCKS.z1 - 2.8, { type: 'villageHouse', params: { width: 5, depth: 3.5, storeys: 2, ground: 'stone', roof: 'tiles', plasterColor: 'white', jetty: 0, seed: 17 } }),
      at(P, DOCKS.x0 + 48.2, DOCKS.z1 - 12.6, { type: 'villageProp', params: { kind: 'forge', seed: 5 } }),
      // on the apron: casks and cases landed from her, sacks
      at(P, DOCKS.x0 + 32.4, DOCKS.z1 - 1.7, { type: 'villageProp', params: { kind: 'barrel', count: 4, seed: 21 } }),
      at(P, DOCKS.x0 + 16.5, DOCKS.z1 - 1.5, { type: 'villageProp', params: { kind: 'barrel', count: 3, seed: 22 }, rotation: 40 }),
      at(P, DOCKS.x0 + 38.5, DOCKS.z1 - 1.4, { type: 'villageProp', params: { kind: 'crate', count: 5, seed: 23 }, rotation: -15 }),
      at(P, DOCKS.x0 + 8.6, DOCKS.z1 - 3.2, { type: 'villageProp', params: { kind: 'crate', count: 4, seed: 24 }, rotation: 20 }),
      at(P, DOCKS.x0 + 41.6, DOCKS.z1 - 3.6, { type: 'villageProp', params: { kind: 'sacks', count: 5, seed: 25 } }),
      { type: 'frigate', params: { sails: 'furled', boatTo: 'village', boatLabel: 'Down the side into the boat: ashore to the village', land: 'dragonIsle', landX: P.origin[0], landZ: P.origin[2] }, x: fx, z: fz, y: seaO },
      // a British frigate cruising in from the open sea to the west (no voxels: a ship at sea); some
      // twenty minutes on, her lookout and the Spaniard's sight each other and they fight
      // (src/ship/battle.js: the Spaniard at anchor, her guns only)
      { type: 'frigate', params: { hull: false, nation: 'britain', sails: 'set', cruise: 5, seed: 2, land: 'dragonIsle', landX: P.origin[0], landZ: P.origin[2] }, x: local(P, -6800, 300)[0], z: local(P, -6800, 300)[1], y: seaO },
      // (her boat: on her booms while she lies alongside the quay, render/frigateHull.js; the 2.4 m
      // between her side and the quay's face is no place for it, and the brow serves her entry port)
      // the road's end at the yard's gate: back up the causeway to the village (after her: the first way
      // to the village in the place's list is her entry port's boat)
      sign(P, [DOCKS.x0 + 50.2, DOCKS.z1 - 4.4], 'village', 'Road: up the causeway to the harbour village', [-1.6, -1.2], 180),
      // gulls about her; fish in the bay
      beasts(P, FRIGATE_AT[0] + 4, FRIGATE_AT[1] - 3, { species: 'gull', count: 5, range: 16, seed: 21 }),
      { type: 'seaLife', params: { width: 50, depth: 16, kind: 'harbour', dolphins: 0, seed: 23 }, x: fx, z: fz, y: 0 },
    ],
  };
}

/**
 * Voyages (PLAN3 BK; src/voyage/): boats that go from harbour to harbour round the isle, their
 * crews ashore at each. The harbours (world x, z): the village's landing stage (alongside its west
 * side, bow to the sea; the crew steps up onto the stage; the tavern, The Anchor, by its root), the
 * beach on the old island's south shore (run up bow first; a camp site on the grass over it), the
 * beach of the colossus's point (a camp site on its dry sand). The way between them is planned by
 * sea round the coasts (src/voyage/route.js, over this land's depths), clear of the frigate at anchor.
 *  - the Gull, a rowing boat: the village and the island's beach, to and fro;
 *  - the Heron, a motor launch: the colossus's point and the village;
 *  - the Otter, a motor launch: the round, the island, the point, the village.
 */
export const TAVERN_AT = [82.1, 64.6];
export const ISLE_CAMP = [36.5, 49.5];
/** The island's restaurant over its beach (a second house for the voyages' crews: the village's tavern the first). */
export const ISLE_INN = 'The Gull’s Rest';
export const ISLE_INN_AT = [41.5, 43.5];
export const POINT_CAMP = [76.5, 136.5];
const N = Math.PI / 2;
/** Each harbour's berths (a boat to each: alongside the stage, run up on the beaches side by side). */
export const HARBOURS = {
  village: { name: 'Harbour village', place: 'village', kind: 'stage', p: [84.0, 72.0], yaw: -N, moor: [85.3, null, 74.2], land: [85.7, null, 71.6], tavern: 'The Anchor' },
  villageBeach: { name: 'Harbour village beach', place: 'village', kind: 'beach', p: [79.0, 72.2], yaw: N, moor: [79.0, null, 68.6], land: [78.6, null, 67.6], tavern: 'The Anchor' },
  villageBeach2: { name: 'Harbour village beach', place: 'village', kind: 'beach', p: [75.5, 71.8], yaw: N, moor: [75.5, null, 68.3], land: [75.5, null, 67.2], tavern: 'The Anchor' },
  island: { name: 'Island beach', place: 'island', kind: 'beach', p: [34.0, 56.6], yaw: N, moor: [34.0, null, 53.0], land: [34.6, null, 51.6], camp: 'gullBeach', tavern: ISLE_INN },
  islandWest: { name: 'Island beach', place: 'island', kind: 'beach', p: [29.5, 56.8], yaw: N, moor: [29.5, null, 53.2], land: [29.6, null, 51.8], camp: 'gullBeach', tavern: ISLE_INN },
  islandEast: { name: 'Island beach', place: 'island', kind: 'beach', p: [38.5, 56.6], yaw: N, moor: [38.5, null, 53.0], land: [38.4, null, 51.6], camp: 'gullBeach', tavern: ISLE_INN },
  point: { name: 'Colossus point', place: 'colossus', kind: 'beach', p: [63.2, 134.6], yaw: 0, moor: [67.5, null, 134.6], land: [71.2, null, 134.6], camp: 'point' },
  pointNorth: { name: 'Colossus point', place: 'colossus', kind: 'beach', p: [63.2, 138.6], yaw: 0, moor: [67.5, null, 138.6], land: [70.8, null, 138.2], camp: 'point' },
};
const voyageOf = (name, kind, stops, crew, o = {}) => ({
  name,
  route: { name, stops, keepOff: [{ c: FRIGATE_AT.slice(), r: 26 }] },
  boat: { kind, label: name, ...(o.boat ?? {}) },
  crew: crew.map(([n, role, cloth]) => ({ name: n, role, cloth })),
  start: o.start ?? 0,
  wait: o.wait ?? 20,
});
export const VOYAGES = [
  voyageOf('Gull', 'row', [{ ...HARBOURS.village, stay: 150, ashore: 'tavern' }, { ...HARBOURS.island, stay: 240, ashore: 'camp' }], [['Bram', 'skipper', [0.16, 0.22, 0.36]], ['Lotte', 'hand', [0.55, 0.42, 0.26]]], { boat: { hullColor: '#2f6b8f', stripeColor: '#f0e6c8' } }),
  voyageOf('Heron', 'motor', [{ ...HARBOURS.point, stay: 300, ashore: 'camp' }, { ...HARBOURS.villageBeach, stay: 180, ashore: 'tavern' }], [['Joris', 'skipper', [0.3, 0.32, 0.36]], ['Mira', 'hand', [0.62, 0.3, 0.22]], ['Tobias', 'cook', [0.42, 0.5, 0.36]]], { boat: { hullColor: '#e8e2d0', stripeColor: '#8c2a22' }, wait: 8 }),
  voyageOf('Otter', 'motor', [{ ...HARBOURS.islandEast, stay: 200, ashore: 'auto' }, { ...HARBOURS.pointNorth, stay: 200, ashore: 'auto' }, { ...HARBOURS.villageBeach2, stay: 200, ashore: 'auto' }], [['Wout', 'skipper', [0.2, 0.3, 0.24]], ['Fenna', 'hand', [0.5, 0.48, 0.44]], ['Kees', 'cook', [0.36, 0.24, 0.2]]], { boat: { hullColor: '#4a5a3a', stripeColor: '#d8c27a', length: 4.4 }, start: 2, wait: 40 }),
];

/**
 * The frigates' cruises (src/voyage/ships.js): the British one, out at sea, round the isle from
 * mark to mark, wide of the far islands (the archipelago's: keepOff), her legs planned for her
 * draft; met by a ship of another flag she fights (src/ship/battle.js) and then goes on.
 */
export const SHIP_ROUTES = [
  {
    nation: 'britain',
    route: {
      name: 'The British cruise',
      // (off Colossus point she anchors and sends her boat ashore, its party camping on the point's beach: src/voyage/ships.js)
      stops: [{ name: 'West mark', p: [-1200, 300] }, { name: 'North mark', p: [0, -700] }, { name: 'East mark', p: [1500, 0] }, { name: 'South mark', p: [0, 900] }, { name: 'off Colossus point', p: [-30, 150], landing: { ...HARBOURS.point, stay: 240, ashore: 'camp' }, party: 4 }],
      keepOff: [{ c: [-700, -500], r: 330 }, { c: [900, 700], r: 260 }, { c: [-400, 900], r: 160 }, { c: [1300, -400], r: 300 }, { c: FRIGATE_AT.slice(), r: 60 }],
    },
  },
];

/** The catacombs under the church (schematic box: under the church on the dragon island). */
function catacombsPlace() {
  return {
    name: 'Catacombs under the church',
    exposure: 'underground',
    box: [CORE.origin[0] + CHURCH_AT[0] - 18, -4.5, CORE.origin[2] + CHURCH_AT[1] - 17], // (for the overview: under the church)
    world: { size: [36, 4.2, 34], h: 0.2, ground: 'quarrySand', era: ISLE_ERA },
    weather: { ambient: 12, humidity: 0.8 },
    timeScale: 1,
    view: { dark: true, camera: [12, 16, -5], walk: true },
    objects: catacombObjects('island'),
  };
}

export const FANTASY_DESCRIPTION =
  "A world of its own: the dragon isle in an open sea, on a bright late-summer morning. You come ashore at the landing stage of the harbour village on its south coast. West along the road lies the old dragon island: hills, a pond, a gothic church being built on a plateau (its tower and south arm in scaffolding, the sun falling through the stained glass) with the catacombs under it (guards, a dungeon cell, an underground chapel), a house with a campfire, a volcano on the main hill and on the far side a waterfall off a rocky height (a walkway behind the falling water, a river to the sea, a water mill on it). A dragon lives there: it rests on the hillside, crawls up the hill (over the volcano: it wakes and erupts), climbs over the church roof and sniffs at the crypt, then flies back; a younger koi-scaled dragon now and then flies out to fight it. They hunt what they see, guards and you: fire breath, and they devour their prey. Off the village square the smithy, where the smith forges a blade (a sword of steel voxels heated in a charcoal fire he blows up with the bellows, hammered on the anvil, quenched in the slack tub: steam). East a road climbs round the castle hill and up its spur between Japanese cherries in bloom (their petals drifting down onto it) to the castle's gate: a ditch cut across the spur, a drawbridge over it on chains (its windlass in the gate passage, E; the guards raise it on an alarm), curtain walls, corner towers, a gatehouse with a portcullis and oak gates (E), battlements, the keep, a timber great hall and stables with hay, its garrison; in the courtyard a stone-edged pond fed by lion heads jetting water from a carved wall, and an ancient hollow oak beside it, centuries old. Below the castle, in the valley between its hill and the ridge along the south coast, a stand of conifers burns in the fog that pools there: the inversion caps the plume and the smoke spreads sideways (6× time). Animals live in every place: cats, pigeons, crows and gulls in the village, mice in its houses and the smithy, crows on the castle's walls, rabbits and squirrels in the forests, a giant spider in its web between the fog valley's pines (it hunts what comes into the stand: from its web, dropping from a trunk on its thread; it bites, wraps and drags its prey to its web, and fears fire), monkeys moving through the crowns and songbirds singing in them, a tiger and grass snakes in the rainforest by the great forest's river, adders basking on warm stones, buzzards soaring over the mountains; a shot or you coming close and a flock lifts off together, wheels round and settles elsewhere. Signposts at the ends of the roads take you along them (E), a boat round the coast between the village and the dragon island's pier. In the bay south-west of the village a Spanish frigate of the 1780s lies at the stone quay of the docks (26 eighteen-pounders on her gun deck, three masts, her sails furled; a brow from the quay to her entry port, her captain at its foot), a shipyard behind the quay (a hull on the stocks, a sawpit, a rope walk; its shipwrights mend a ship that comes in damaged): the road from the square's west end goes down the causeway to it, and a boat at the landing stage rows you out to her. Zoomed out every place shows as a labelled box: click one to go there; the village, the smithy, the castle and the forest take over as the camera comes close.";

/** The Fantasy world scene. */
export function fantasyWorld() {
  return {
    name: 'Fantasy world',
    description: FANTASY_DESCRIPTION,
    // a bright late-summer morning, 10:00 on 2 September at 51.5° N (sim/sky.js): the sun from the
    // south-east (through the church's south windows), a moderate breeze off the sea
    weather: w({ ambient: 17, humidity: 0.65, windSpeed: 6, day: 245, time: 10 }),
    timeScale: 1,
    startZone: 'village',
    places: true,
    // boats on voyages round the isle, their crews ashore (src/voyage/voyages.js: one service for
    // the world, attached to the place that runs; planned over this land's depths)
    voyages: VOYAGES,
    voyageLand: 'dragonIsle',
    // the British frigate's cruise round the isle (src/voyage/ships.js: its legs to her pilot)
    shipRoutes: SHIP_ROUTES,
    // the sea round the isle (drawn: models/archipelago.js): the isle's own ground (lands), a few
    // far islands on the horizon, the shelf round the old island's voxels
    archipelago: {
      seed: 13,
      extent: 2600,
      lands: ['dragonIsle'],
      zones: [{ box: [CORE.origin[0], CORE.origin[2], CORE.origin[0] + CORE.size[0], CORE.origin[2] + CORE.size[2]], floor: -1.7 }],
      islands: [
        { c: [-700, -500], rx: 260, rz: 140, rot: 0.4, peak: 90, reef: 1.4 },
        { c: [900, 700], rx: 180, peak: 60, reef: 1.5, cone: true },
        { c: [-400, 900], rx: 90, peak: 25, reef: 1.8 },
        { c: [1300, -400], rx: 220, rz: 120, rot: -0.3, peak: 70, reef: 1.5 },
      ],
    },
    zones: {
      village: villagePlace(),
      smithy: smithyPlace(),
      island: islandPlace(),
      catacombs: catacombsPlace(),
      castle: castlePlace(),
      forest: forestPlace(),
      temple: templePlace(),
      siege: siegePlace(),
      greatForest: greatForestPlace(),
      colossus: colossusPlace(),
      frigate: frigatePlace(),
    },
  };
}
