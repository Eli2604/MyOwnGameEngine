/**
 * The intro movie's world (?scenario=intro; src/intro/introMovie.js plays it): the Fantasy world
 * (src/fantasyWorld.js) with one place more, and its frigate place made ready for the opening.
 *
 *  - the frigate place (`DOCK_PLACE`): the docks (models/docks.js: the quay, the brow, her captain
 *    at its foot, the shipyard, the road down from the village); the British frigate that cruises
 *    in from the west is left out (the movie has its own enemy);
 *  - Wreck Point (`SEA_PLACE`): a small rocky islet out at sea south-west of the isle, its south
 *    shore a beach and a headland, a reef of rock stacks across its bay (models/wreckCoast.js).
 *    The night at sea, the pirates, the kraken and the wreck all happen in this place's frame
 *    (the ships far out at sea off its grid, where the sea is deep: src/ship/frigateWorld.js
 *    floorAt); the reef is where our ship strikes, the beach where you wake. A pirate frigate
 *    (black colours, no voxels) lies far off in it, out of sight, until the movie brings her in;
 *    wreckage lies on the beach.
 *
 * Positions of the movie in Wreck Point's frame: `WRECK` (the reef's strike point, the beach, the
 * sea where the night's beats are played).
 */
import { SEA_Y } from '../models/fantasyIsland.js';
import { WRECK_COAST, wreckCoastAt, shoreOffset } from '../models/wreckCoast.js';
import { defaultWeather } from '../sim/weather.js';

export const DOCK_PLACE = 'frigate';
export const SEA_PLACE = 'wreck';

// (a small place, its air grid cheap: 100 × 20 × 84 m at 0.5 m; the sea just deep enough outside
// the reef for her to come up to it, off the grid it is deep everywhere)
const coast = {
  ...Object.fromEntries(Object.entries(WRECK_COAST).map(([k, s]) => [k, s.value])),
  width: 100, depth: 84, seaLevel: 7.5, land: 26, deep: 7, lagoon: 2.5,
  reefX: 6, reefZ: 14, reefSpan: 50, headX: -38, headZ: -20, headR: 13, headHeight: 10, stackHeight: 10.5, shell: 1.5,
};
/** Wreck Point: where it lies in the world (its origin), its size, the coast model's parameters. */
export const WRECK = {
  origin: [-430, SEA_Y - coast.seaLevel - 0.5, 470],
  size: [coast.width, 20, coast.depth],
  h: 0.5,
  coast,
  // (the coast model's middle in the place's frame)
  centre: [coast.width / 2, coast.depth / 2],
};
/** A point of the coast model's frame in the place's. */
export const coastToPlace = (x, z) => [x + WRECK.centre[0], z + WRECK.centre[1]];
/** The still sea's level in the place's frame. */
WRECK.sea = coast.seaLevel + WRECK.h;
/** Where she is aimed to strike: the reef ledge's middle, its seaward edge (place frame). */
WRECK.strike = coastToPlace(coast.reefX, coast.reefZ + coast.ledgeWidth / 2 - 1);
/** Where you wake: on the beach a few metres up from the waterline, opposite the reef (place frame, y on the sand). */
WRECK.beach = (() => {
  const x = coast.reefX - 4;
  let z = -coast.depth / 2;
  while (z < 0 && shoreOffset(coast, x, z) < -10) z += 0.25;
  const g = wreckCoastAt(coast, x, z);
  const [px, pz] = coastToPlace(x, z);
  return [px, g.bed + WRECK.h + 0.25, pz];
})();
/** The open sea of the night's beats: our ship's position when night falls (place frame), and her course (deg, as the wind's). */
WRECK.night = { at: [420, 2350], course: 180 };

/** The wreck place (a zone of the Fantasy world). */
export function wreckPlace() {
  const [bx, , bz] = WRECK.beach;
  const sea = WRECK.sea;
  return {
    name: 'Wreck Point: an islet out at sea, a reef across its bay',
    label: 'Wreck Point',
    origin: WRECK.origin.slice(),
    world: { size: WRECK.size.slice(), h: WRECK.h, ground: 'none', era: 1781 },
    view: { camera: [bx + 30, sea + 14, bz + 70], target: [WRECK.strike[0], sea + 4, WRECK.strike[1]] },
    walkStart: { p: WRECK.beach.slice(), yaw: Math.PI },
    walkKit: 'civilian',
    proxy: { color: '#5a5048', height: 14, fill: 0.2, sea },
    objects: [
      { type: 'wreckCoast', params: { ...coast }, x: WRECK.centre[0], z: WRECK.centre[1] },
      // the pirate (no voxels: a ship at sea), far off and out of sight until the movie brings her in
      { type: 'frigate', params: { hull: false, nation: 'pirates', sails: 'furled', cruise: -1, seed: 5 }, x: 9000, z: 9000, y: sea - 0.5 },
      // wreckage washed up on the beach (the morning): casks and cases, a spar
      { type: 'crate', params: { size: 1.0 }, x: bx + 5.5, z: bz + 2.2, y: 'auto', rotation: 25 },
      { type: 'crate', params: { size: 0.8 }, x: bx - 7.0, z: bz + 3.0, y: 'auto', rotation: -40 },
      { type: 'crate', params: { size: 0.7 }, x: bx + 11.5, z: bz + 3.6, y: 'auto', rotation: 70 },
      { type: 'woodPile', params: { arrangement: 'stack', logs: 6, logLength: 1.9, logRadius: 0.11, kindling: false, stones: false, moisture: 0.6 }, x: bx - 3.2, z: bz + 4.2, y: 'auto', rotation: 18 },
      { type: 'animal', params: { species: 'gull', count: 6, range: 18, seed: 11 }, x: bx, z: bz + 6 },
    ],
  };
}

/** The intro's weather as it starts: a fine evening at the docks, the sun low over the bay. */
export const DOCK_WEATHER = { time: 18.4, day: 245, clock: 'fixed', sunshine: 1, clouds: 0.25, cloudKind: 'auto', windSpeed: 5, windDir: 180, rain: 0, fog: 0, lightning: 0, ambient: 19, humidity: 0.6 };

/** The Fantasy world made the intro's: Wreck Point added, the frigate place without its cruiser. */
export function introScene(fantasy) {
  const sc = fantasy;
  sc.name = 'The intro: a passage on a frigate (the movie)';
  sc.description =
    'The game’s opening as a movie, played with the engine’s own systems: a fine evening at the docks, a man of the town asks the captain for a passage and goes aboard with the other passengers; she sails; in the night a storm builds, a pirate comes up out of the dark and grapples to board her; a kraken rises and takes the pirate under while she runs before the gale, and before dawn she is driven onto the reef of Wreck Point. You wake on its beach in the morning, and the game begins. Esc or the skip button lands you there at once. src/intro/introMovie.js.';
  sc.intro = true;
  sc.startZone = DOCK_PLACE;
  sc.weather = { ...defaultWeather(), ...(sc.weather ?? {}), ...DOCK_WEATHER };
  const fp = sc.zones[DOCK_PLACE];
  // (the British cruiser coming in from the west: not in the movie)
  fp.objects = fp.objects.filter((o) => !(o.type === 'frigate' && o.params?.nation === 'britain'));
  sc.zones[SEA_PLACE] = wreckPlace();
  // (the colossus's place, unbuilt, stands in as a tall grey slab beside her stern from the quay: not in the film)
  if (sc.zones.colossus) sc.zones.colossus.proxy = { ...(sc.zones.colossus.proxy ?? {}), shape: 'none' };
  return sc;
}
