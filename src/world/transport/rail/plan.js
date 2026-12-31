import RAIL from '../../../../public/examples/scenes/portCity/railway.json' with { type: 'json' };

/**
 * The railway's plan (no three.js: its numbers the Port city's railway file, public/examples/scenes/portCity/railway.json; the coast, the cities' layouts, the line and the
 * models share it): where the two tracks lie, how the line rises and falls between the cities,
 * and a station's parts in its city's frame.
 *
 * The line (src/world/transport/rail/line.js gives it as tracks in the world): a double-track electric line from
 * the Port city's station east along the coast to Eastgate's, through a place of its own between
 * them (the railway: the Port city's file). Left-hand running (as in Belgium): track A, the northern
 * one, eastbound; track B, the southern one, westbound. Both stations are termini (buffer stops),
 * a scissors crossover in each station's throat (both platforms in use: src/world/transport/rail/line.js).
 *
 * A station lies in a strip along its city's north edge (the city's layout keeps it clear of
 * roads: src/world/gen/city/layout.js `rail`), the tracks running east-west through it. The city's level
 * is one voxel over its ground (library/models/cityStreets.json); the tracks lie on the ground itself, in a
 * trough a metre below the streets, so the platforms are the city's level: level with the street
 * (no step from the road to the platform) and level with the train's floor (the car's floor 0.8 m
 * over the rails: src/vehicles/train/trainData.js). A footbridge with stairs crosses to the far platform.
 *
 *   z (the city's frame: metres from its north edge) ↓
 *     0 ┄ the place's edge; a verge, the fence at 4.5
 *     5 ┌ platform 2 (north): the street's level
 *    11 └ its edge ─────────── track A (z 12.5) ─────────── the trough: the ground, a metre down
 *    19 ┌ its edge ─────────── track B (z 17.5) ───────────
 *       │ platform 1 (south)
 *    26 ├ the station building (its ticket hall), the canopy over the platforms
 *    40 ├ the forecourt
 *    45 └ the pavement of the north street (its axis at 52)
 */

/** The tracks: their spacing, the rail's top over the bed (the ballast's top), the gauge. */
export const TRACK = RAIL.track;

/**
 * A station in its city's frame (z: from the north edge; the platforms' top at the city's level): edge, the
 * platform's edge from its track's centre; footbridge.deck, its top over the city's ground (its level + 6.5).
 */
export const STATION = RAIL.station;

/**
 * A station's plan along x (the city's frame) for a city W wide whose line comes in from its east
 * edge ('e': the buffers in the west) or its west edge ('w'). Everything else is STATION's.
 */
export function stationPlan(W, from) {
  const e = from === 'e';
  const S = RAIL.stationPlan;
  // (from the edge the line comes in at: the throat (the crossover), the platforms, the buffers)
  const at = (d) => (e ? W - d : d);
  const span = (a, b) => [Math.min(at(a), at(b)), Math.max(at(a), at(b))];
  const plat = span(S.plat[0], S.plat[1]);
  const mid = (plat[0] + plat[1]) / 2;
  return {
    from,
    W,
    edge: at(0),
    buffer: at(S.buffer),
    plat,
    mid,
    xover: span(S.xover[0], S.xover[1]),
    trough: span(S.trough[0], S.trough[1]),
    hall: [mid - S.hallHalf, mid + S.hallHalf],
    // the canopy over the platforms' buffer end, the footbridge beyond it at their throat end
    // (its stairs running down from it towards the buffers, clear of the canopy)
    canopy: span(S.canopy[0], S.canopy[1]),
    footbridge: at(S.footbridge),
    stairDir: e ? -1 : 1,
    entrance: [mid, STATION.forecourt[1] + 0.5],
  };
}

/** The railway place's length (m, west to east) and the line's profile in it. */
export const RAILWAY_LEN = RAIL.length;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** The river the line crosses (u: m along the railway place from its west end), its bridge. */
export const RIVER = RAIL.river;
export const BRIDGE = RAIL.bridge;
/** The low ridge it cuts through (u of its crest, half its width, its height over the polder). */
export const RIDGE = RAIL.ridge;
/** The level crossing: a lane north-south across the line. */
export const CROSSING = RAIL.crossing;
/** The railway's file (its line's stations, speeds and signals, the train: src/world/transport/rail/line.js, trainData.js). */
export { RAIL };
/** The bed's rise over the land along the railway place: up on its embankment to the bridge, down again. */
export function bedRise(u) {
  const F = RAIL.profile;
  if (u <= F.u0 || u >= F.u3) return 0;
  if (u < F.u1) return BRIDGE.rise * smooth((u - F.u0) / (F.u1 - F.u0));
  if (u <= F.u2) return BRIDGE.rise;
  return BRIDGE.rise * (1 - smooth((u - F.u2) / (F.u3 - F.u2)));
}
/** The ridge's height over the polder at u. */
export function ridgeRise(u) {
  const d = Math.abs(u - RIDGE.u) / RIDGE.half;
  return d >= 1 ? 0 : RIDGE.height * Math.cos((d * Math.PI) / 2) ** 2;
}
