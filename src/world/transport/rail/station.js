import { STATION } from './plan.js';
import R from '../../../files/rules/railStation.json' with { type: 'json' };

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
 * Its numbers: src/files/rules/railStation.json (WP-MODELFILES8). Pure: no three.js, no DOM.
 */

/** The station's footbridge (its deck, stairs, lift towers) as walk boxes in the city's frame. */
export function footbridgeBoxes(plan) {
  const S = STATION, F = S.footbridge;
  const lvl = R.level; // (the city's level, the platforms' top: its frame)
  const fb = plan.footbridge, d = plan.stairDir; // (the stairs run from the deck's edge at fb towards d)
  const boxes = [];
  const B = (x0, y0, z0, x1, y1, z1, kind = 'wall') => boxes.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], kind });
  const ST = R.stairs, rise = F.deck - lvl, n = ST.steps, r = rise / n, tread = ST.tread, land = ST.landing, half = ST.landingAt;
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
    B(foot, lvl, z0 - ST.side, fb, F.deck + ST.rail, z0, 'wall');
    B(foot, lvl, z1, fb, F.deck + ST.rail, z1 + ST.side, 'wall');
  }
  // the deck over the tracks, its glazed sides (open where the stairs come up), its ends
  const dz0 = stairs[0][0], dz1 = stairs[1][1];
  const DK = R.deck;
  B(deckX[0], F.deck - DK.thick, dz0, deckX[1], F.deck, dz1, 'floor');
  B(deckX[1], F.deck, dz0, deckX[1] - d * DK.side, F.deck + DK.glass, dz1, 'wall');
  B(deckX[0], F.deck, stairs[0][1], deckX[0] + d * DK.side, F.deck + DK.glass, stairs[1][0], 'wall');
  B(deckX[0], F.deck, dz0 - DK.side, deckX[1], F.deck + DK.glass, dz0, 'wall');
  B(deckX[0], F.deck, dz1, deckX[1], F.deck + DK.glass, dz1 + DK.side, 'wall');
  // the lift towers beside the deck's ends, one on each platform
  const LF = R.lifts;
  for (const [z0, z1] of [[stairs[0][0], stairs[0][0] + LF.length], [stairs[1][1] - LF.length, stairs[1][1]]]) B(deckX[1] - d * LF.off, lvl, z0, deckX[1] - d * LF.depth, F.deck + LF.over, z1, 'wall');
  return { boxes, foot, deckX, stairs, rise, n, r, tread, land, half };
}

/** A station's furniture in the city's frame: benches (and their seats), the hall's counter and machines. */
export function stationFurniture(plan) {
  const S = STATION;
  const lvl = R.level, BN = R.benches, CT = R.counter, MC = R.machines;
  const benches = [];
  // on the platforms under the canopy (backs to the canopy's columns), in the hall along its walls
  for (let x = plan.canopy[0] + BN.fromStart; x <= plan.canopy[1] - BN.toEnd; x += BN.every) {
    benches.push({ x, z: (S.platN[0] + S.platN[1]) / 2 + BN.platN, face: 1 }); // (platform 2: facing its edge, +z)
    benches.push({ x, z: (S.platS[0] + S.platS[1]) / 2 + BN.platS, face: -1 }); // (platform 1: facing its edge, −z)
  }
  const [hx0, hx1] = hallX(plan);
  for (const x of BN.hall.map((dx) => hx0 + dx)) benches.push({ x, z: S.hall[1] + BN.hallWall, face: 1 });
  const counter = { x0: hx0 + CT.x0, x1: hx0 + CT.x1, z0: S.hall[0] + CT.z0, z1: S.hall[0] + CT.z1 };
  const machines = MC.x.map((dx) => hx1 + dx).map((x) => ({ x, z: S.hall[0] + MC.z }));
  return { lvl, benches, counter, machines };
}
/** The hall's x (whole metres: its walls on the voxels). */
export const hallX = (plan) => [Math.round(plan.hall[0] + R.hallRound), Math.round(plan.hall[1] + R.hallRound)];

