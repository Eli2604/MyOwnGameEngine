import { STATION } from './plan.js';

/**
 * A city's railway station as a plan (WP-MODELFILES6B, from models/rail.js): its footbridge's deck, stairs and lift
 * towers as walk boxes, its furniture (the benches, the hall's counter and machines) and its hall's x, in the city's frame,
 * from the station's plan (line.js STATIONS[city].plan) and STATION (plan.js). Read by the station's model file
 * (library/models/railStation.json: models/shapeModel.js makers), its drawing (render/rail.js) and the riders who walk
 * it (world/transport/rail/riders.js): one record, a plan of sums of the station's numbers.
 *
 *   footbridgeBoxes(plan)    { boxes, foot, deckX, stairs, rise, n, r, tread, land, half }
 *   stationFurniture(plan)   { lvl, benches, counter, machines }
 *   hallX(plan)              [x0, x1]: the hall's x, whole metres (its walls on the voxels)
 *
 * Pure: no three.js, no DOM.
 */

/** The station's footbridge (its deck, stairs, lift towers) as walk boxes in the city's frame. */
export function footbridgeBoxes(plan) {
  const S = STATION, F = S.footbridge;
  const lvl = 2; // (the city's level, the platforms' top: its frame)
  const fb = plan.footbridge, d = plan.stairDir; // (the stairs run from the deck's edge at fb towards d)
  const boxes = [];
  const B = (x0, y0, z0, x1, y1, z1, kind = 'wall') => boxes.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], kind });
  const rise = F.deck - lvl, n = 38, r = rise / n, tread = 0.3, land = 1.2, half = 19;
  const run = n * tread + land;
  const foot = fb + d * run;
  const deckX = [fb, fb - d * F.width];
  const stairs = [[S.platN[0] + 1, S.platN[0] + 1 + F.stair], [S.platS[1] - 1 - F.stair, S.platS[1] - 1]];
  for (const [z0, z1] of stairs) {
    for (let k = 0; k < n; k++) {
      const a = k * tread + (k >= half ? land : 0);
      // (from the foot towards the deck: a = 0 at the foot)
      B(foot - d * a, lvl, z0, foot - d * (a + tread), lvl + (k + 1) * r, z1, 'floor');
    }
    B(foot - d * half * tread, lvl, z0, foot - d * (half * tread + land), lvl + half * r, z1, 'floor');
    // its sides (glass balustrades on steel)
    B(foot, lvl, z0 - 0.12, fb, F.deck + 1.1, z0, 'wall');
    B(foot, lvl, z1, fb, F.deck + 1.1, z1 + 0.12, 'wall');
  }
  // the deck over the tracks, its glazed sides (open where the stairs come up), its ends
  const dz0 = stairs[0][0], dz1 = stairs[1][1];
  B(deckX[0], F.deck - 0.4, dz0, deckX[1], F.deck, dz1, 'floor');
  B(deckX[1], F.deck, dz0, deckX[1] - d * 0.12, F.deck + 2.4, dz1, 'wall');
  B(deckX[0], F.deck, stairs[0][1], deckX[0] + d * 0.12, F.deck + 2.4, stairs[1][0], 'wall');
  B(deckX[0], F.deck, dz0 - 0.12, deckX[1], F.deck + 2.4, dz0, 'wall');
  B(deckX[0], F.deck, dz1, deckX[1], F.deck + 2.4, dz1 + 0.12, 'wall');
  // the lift towers beside the deck's ends, one on each platform
  for (const [z0, z1] of [[stairs[0][0], stairs[0][0] + 2.4], [stairs[1][1] - 2.4, stairs[1][1]]]) B(deckX[1] - d * 0.2, lvl, z0, deckX[1] - d * 2.2, F.deck + 2.6, z1, 'wall');
  return { boxes, foot, deckX, stairs, rise, n, r, tread, land, half };
}

/** A station's furniture in the city's frame: benches (and their seats), the hall's counter and machines. */
export function stationFurniture(plan) {
  const S = STATION;
  const lvl = 2;
  const benches = [];
  // on the platforms under the canopy (backs to the canopy's columns), in the hall along its walls
  for (let x = plan.canopy[0] + 6; x <= plan.canopy[1] - 4; x += 12) {
    benches.push({ x, z: (S.platN[0] + S.platN[1]) / 2 - 0.9, face: 1 }); // (platform 2: facing its edge, +z)
    benches.push({ x, z: (S.platS[0] + S.platS[1]) / 2 + 1.1, face: -1 }); // (platform 1: facing its edge, −z)
  }
  const [hx0, hx1] = hallX(plan);
  for (const x of [hx0 + 9, hx0 + 13.5]) benches.push({ x, z: S.hall[1] - 1.6, face: 1 });
  const counter = { x0: hx0 + 1, x1: hx0 + 6.5, z0: S.hall[0] + 2.5, z1: S.hall[0] + 3.3 };
  const machines = [hx1 - 4, hx1 - 2.6].map((x) => ({ x, z: S.hall[0] + 1.45 }));
  return { lvl, benches, counter, machines };
}
/** The hall's x (whole metres: its walls on the voxels). */
export const hallX = (plan) => [Math.round(plan.hall[0] + 0.5), Math.round(plan.hall[1] + 0.5)];

