/**
 * The intro movie's world (?scenario=intro; src/intro/introMovie.js plays it): the Fantasy world with one place
 * more, and its frigate place made ready for the opening. The world is its scene file
 * (public/examples/scenes/intro/: its builder deleted, PLAN3 HE (d)); here are the places' names and the positions
 * the film uses.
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

/** The intro's weather as it starts: a fine evening at the docks, the sun low over the bay. */
export const DOCK_WEATHER = { time: 18.4, day: 245, clock: 'fixed', sunshine: 1, clouds: 0.25, cloudKind: 'auto', windSpeed: 5, windDir: 180, rain: 0, fog: 0, lightning: 0, ambient: 19, humidity: 0.6 };
