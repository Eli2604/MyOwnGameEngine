import COAST from '../../public/examples/scenes/portCity/coast.json' with { type: 'json' };

/**
 * The Port city's coast file (FEAT-488, WP-AUDITPORT3): public/examples/scenes/portCity/coast.json, the copy of the
 * scene's place frames and its `lands.portCoast` that `node scripts/scenes.mjs export` writes (`check` compares it with
 * the scene: FEAT-205), read at start (it can not wait for the scene's 2 MB) by everything that needs the coast's
 * numbers: the sea-only coast model (public/library/models/portLand.json, through models/recordModel.js RULE_FILES
 * `coast`), the coast places' bake and roads (world/gen/port/coastBake.js), the railway's places
 * (world/transport/rail/line.js placeTracks, models/shapeModel.js), the railway's drawing (render/rail.js) and the
 * authoring tool that voxelises the coast (tools/authoring/lands/portCoast.js). The names are the file's; the few worked
 * out from them (a city's shore, the highway's axis, the access road's band) are worked out here, once.
 *
 *   COAST           the file as it is
 *   SEA_Y, LAND     the sea's level in the world; the land's height above it (flat: a polder)
 *   HARBOUR, HIGHWAY, CITY, RAILWAY, CITY2   the places (world frame): { origin, size, h } (the scene's zones' frames)
 *   RAIL_PLACES     the places the railway runs through: { city, city2, railway }
 *   QUAY_Z          the quay's edge (z) along the harbour: deep water south of it
 *   CITY_SHORE      the city's waterfront (its frame z: its south edge)
 *   CITY_ENTRY      where the highway enters the city (its frame: its west edge, halfway down)
 *   ROAD_Z          the highway's axis (world z)
 *   HW, HW_HALF     the highway's cross-section (median, edge, lane, half, slip, bridge); its carriageways' outer edges
 *   CROSS, SLIP     the interchange: the crossroad (u0, u1, ramp0, ramp1), the slip roads (u0 … u1, near, out)
 *   K               the kinds of ground (numbers)
 *   YARD, BLOCKS, CRANE_RAILS, GATE_X, ROAD_BAND, TRACKS, TRACK_END   the harbour's yard, blocks, crane rails, gate,
 *                   its access road's band (world z), the rail spur's tracks and their end
 *   CITY_RAMP       the way up from the highway to the city's level (u0, u1, rise, steps)
 *
 * Pure: no three.js, no DOM.
 */
export { COAST };
export const SEA_Y = COAST.seaY;
export const LAND = COAST.land;
export const HARBOUR = COAST.places.harbour;
export const HIGHWAY = COAST.places.highway;
export const CITY = COAST.places.city;
export const RAILWAY = COAST.places.railway;
export const CITY2 = COAST.places.city2;
export const RAIL_PLACES = { city: CITY, city2: CITY2, railway: RAILWAY };
export const QUAY_Z = COAST.quayZ;
export const CITY_SHORE = CITY.size[2];
export const CITY_ENTRY = [0, CITY.size[2] / 2];
export const ROAD_Z = CITY.origin[2] + CITY_ENTRY[1];
export const HW = COAST.hw;
export const HW_HALF = HW.half;
export const CROSS = COAST.cross;
export const SLIP = COAST.slip;
export const K = COAST.kinds;
export const YARD = COAST.yard;
export const BLOCKS = COAST.blocks;
export const CRANE_RAILS = COAST.craneRails;
export const GATE_X = COAST.gateX;
export const ROAD_BAND = [ROAD_Z - 12.5, ROAD_Z + 12.5];
export const TRACKS = COAST.tracks;
export const TRACK_END = COAST.trackEnd;
export const CITY_RAMP = COAST.cityRamp;
