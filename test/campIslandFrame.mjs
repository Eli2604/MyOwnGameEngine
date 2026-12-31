// The camp island's frame and landmarks (a place of the carrier's world: its file, public/examples/scenes/carrier/,
// zone camp), for the tests that check it by them. Its builder (src/campIsland.js campIslandZone) was deleted once the
// carrier opened from its file (PLAN3 HE (d), FEAT-205): these are the numbers it placed the base by.
import { campIslandLayout } from '../tools/authoring/lands/campIsland.js';
import { defaultParams } from '../src/models/index.js';

const H = 0.5; // m voxels (the island's 0.4 for a bigger place: about as many cells)
// (the island grown for the base: a wider pad in the west, the ridge and the landing moved east;
// the pad reaching ~8 m east of the gate: an apron outside it where a car can turn along the wall)
export const CAMP_ISLAND_TERRAIN = { ...defaultParams('campIsland'), width: 124, depth: 92, padEast: 0.2, ridgeX: 0.26, landingX: 0.66, boatTo: 'deck', boatLabel: 'Boat: to the ship' };
const T = CAMP_ISLAND_TERRAIN;
/** Where the island's centre is in the zone, and the zone in the world. */
export const CAMP_ISLAND_CENTRE = [64, 48];
// (sea level with the others': origin y + voxel + the terrain's sea level = 2.9 m)
export const CAMP_ISLAND_ORIGIN = [-56, 2.9 - H - T.seaLevel, 160];
const [CX, CZ] = CAMP_ISLAND_CENTRE;
const at = (lx, lz) => [CX + lx, CZ + lz];
/** The camp's centre, the solar park, the turbine (zone x, z), and the camp's power panel. */
export const CAMP_AT = at(-32, -7);
export const SOLAR_AT = at(-8, -31);
export const TURBINE_AT = at(-30, -30);
/** The headquarters (its middle; its door on its south side), the helipad, the gate (zone x, z). */
export const HQ_AT = at(-8, -11.5);
export const HELIPAD_AT = at(-18, 13);
export const GATE_AT = at(4, 0);
/** The place inside the headquarters: its corridor with sprinklers (the old hallwaySprinklers scene). */
export const HQ_PLACE = 'headquarters';
/** The headquarters' footprint (m, along x and z): the building's, and its corridor place's world. */
export const HQ_SIZE = { width: 14, depth: 8 };
/** The top of the camp's pad (its voxels' top, zone frame): the patrol walks on it. */
export const PAD_TOP = (Math.floor((H + T.seaLevel + T.pad) / H - 0.5) + 1) * H;

/** The landing ground behind the ridge: where you are put down (the terrain's walk-in start). */
export function campDeployPoint() {
  // (as models/campIsland.js puts its spawn: the terrain's origin is a voxel up)
  const L = campIslandLayout(T);
  const ground = H + L.height(L.landing.x, L.landing.z);
  return { p: [CX + L.landing.x, ground + 0.05, CZ + L.landing.z], yaw: Math.PI, ground };
}

/** The archipelago's note of the island's terrain (world/gen/terrain/archipelago.js: the sea floor round it). */
export const CAMP_ISLAND_SEA = {
  box: [CAMP_ISLAND_ORIGIN[0] + CX - T.width / 2, CAMP_ISLAND_ORIGIN[2] + CZ - T.depth / 2, CAMP_ISLAND_ORIGIN[0] + CX + T.width / 2, CAMP_ISLAND_ORIGIN[2] + CZ + T.depth / 2],
  floor: -1.6,
};
