/**
 * The railway's plan (no three.js, no imports: the coast, the cities' layouts, the line and the
 * models share it): where the two tracks lie, how the line rises and falls between the cities,
 * and a station's parts in its city's frame.
 *
 * The line (src/rail/line.js gives it as tracks in the world): a double-track electric line from
 * the Port city's station east along the coast to Eastgate's, through a place of its own between
 * them (the railway: the Port city's file). Left-hand running (as in Belgium): track A, the northern
 * one, eastbound; track B, the southern one, westbound. Both stations are termini (buffer stops),
 * a scissors crossover in each station's throat (both platforms in use: src/rail/line.js).
 *
 * A station lies in a strip along its city's north edge (the city's layout keeps it clear of
 * roads: src/city/layout.js `rail`), the tracks running east-west through it. The city's level
 * is one voxel over its ground (models/cityStreets.js); the tracks lie on the ground itself, in a
 * trough a metre below the streets, so the platforms are the city's level: level with the street
 * (no step from the road to the platform) and level with the train's floor (the car's floor 0.8 m
 * over the rails: src/rail/trainData.js). A footbridge with stairs crosses to the far platform.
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
export const TRACK = { spacing: 5, railTop: 0.2, gauge: 1.435, sleeper: 0.6 };

/** A station in its city's frame (z: from the north edge; the platforms' top at the city's level). */
export const STATION = {
  zA: 12.5,
  zB: 17.5,
  platN: [5, 11],
  platS: [19, 26],
  trough: [11, 19],
  hall: [26, 40],
  forecourt: [40, 45],
  street: 52,
  fence: 4.5,
  platformLength: 75,
  edge: 1.5, // the platform's edge from its track's centre
  footbridge: { deck: 8.5, width: 2.6, stair: 2.0 }, // deck top over the city's ground (its level + 6.5)
};

/**
 * A station's plan along x (the city's frame) for a city W wide whose line comes in from its east
 * edge ('e': the buffers in the west) or its west edge ('w'). Everything else is STATION's.
 */
export function stationPlan(W, from) {
  const e = from === 'e';
  // (from the edge the line comes in at: the throat (the crossover), the platforms, the buffers)
  const at = (d) => (e ? W - d : d);
  const span = (a, b) => [Math.min(at(a), at(b)), Math.max(at(a), at(b))];
  const plat = span(85, 160);
  const mid = (plat[0] + plat[1]) / 2;
  return {
    from,
    W,
    edge: at(0),
    buffer: at(165),
    plat,
    mid,
    xover: span(25, 75),
    trough: span(0, 172),
    hall: [mid - 16, mid + 16],
    // the canopy over the platforms' buffer end, the footbridge beyond it at their throat end
    // (its stairs running down from it towards the buffers, clear of the canopy)
    canopy: span(110, 160),
    footbridge: at(92),
    stairDir: e ? -1 : 1,
    entrance: [mid, STATION.forecourt[1] + 0.5],
  };
}

/** The railway place's length (m, west to east) and the line's profile in it. */
export const RAILWAY_LEN = 600;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** The river the line crosses (u: m along the railway place from its west end), its bridge. */
export const RIVER = { u0: 220, u1: 240, bed: -3.5 };
export const BRIDGE = { u0: 211, u1: 249, rise: 2.0 };
/** The low ridge it cuts through (u of its crest, half its width, its height over the polder). */
export const RIDGE = { u: 450, half: 62, height: 5 };
/** The level crossing: a lane north-south across the line. */
export const CROSSING = { u: 45, width: 5.5 };
/** The bed's rise over the land along the railway place: up on its embankment to the bridge, down again. */
export function bedRise(u) {
  if (u <= 70 || u >= 360) return 0;
  if (u < 200) return BRIDGE.rise * smooth((u - 70) / 130);
  if (u <= 260) return BRIDGE.rise;
  return BRIDGE.rise * (1 - smooth((u - 260) / 100));
}
/** The ridge's height over the polder at u. */
export function ridgeRise(u) {
  const d = Math.abs(u - RIDGE.u) / RIDGE.half;
  return d >= 1 ? 0 : RIDGE.height * Math.cos((d * Math.PI) / 2) ** 2;
}
