// The Fantasy world's landmarks the tests check it by (its file, public/examples/scenes/fantasy/). Its builder
// (src/fantasyWorld.js) was deleted once the world opened from its file (PLAN3 HE (d), FEAT-205): these are the numbers
// it placed them by, over the land's own (models/fantasyIsland.js).
import { CASTLE, CASTLE_HILL, CASTLE_APPROACH, GREAT_LAND, riverZ } from '../tools/authoring/lands/dragonIsle.js';

// (the castle's origin snapped to a voxel's middle, as the voxeliser snaps it)
const snapIn = (P, v, k) => P.origin[k] + (Math.floor((v - P.origin[k]) / P.h) + 0.5) * P.h;
/** The castle's courtyard middle (world x, z). */
export const CASTLE_AT = [snapIn(CASTLE, CASTLE_HILL.c[0], 0), snapIn(CASTLE, CASTLE_HILL.c[1], 2)];
/** The cherry avenue along the spur (world x, z of each tree; its seed). */
export const CHERRY_AVENUE = [10.4, 13.2, 16.0, 18.8].flatMap((z, k) => [-1, 1].map((s) => ({ x: CASTLE_APPROACH.x + s * (3.05 + 0.12 * ((k + (s > 0)) % 2)), z: z + 0.25 * s, seed: 11 + k * 2 + (s > 0) })));
/** The great forest's river camp: its fire, its jetty, its bridge (world x, z). */
export const RIVER_CAMP = { c: GREAT_LAND.camp.c, fire: [160, 135.5], jetty: { x: 157, z0: 139, z1: 144.5 }, bridge: { x: 162, z0: 138.5, z1: 155.5 } };
/** The river patrols' paths, world x, z: each squad's from its start in the camp to its turn; the boat's round from its berth. */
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
/** The island's restaurant over its beach (the voyages' crews' second house). */
export const ISLE_INN = 'The Gull’s Rest';
