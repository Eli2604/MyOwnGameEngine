import { buildingPrims, buildingPoints } from './buildingFile.js';
import { wheelDrawn } from './waterWorks.js';

/**
 * A water mill, read from its file (FEAT-200, PLAN3 HI: public/library/objects/buildings/mill, written by
 * tools/authoring/makeBuildingFiles.mjs): a small mill house of rubble stone with a timbered gable and a shingle roof,
 * millstones, a hopper and sacks inside, and an undershot water wheel on its river side, its axle through the wall to
 * the gearing. The wheel's outer bearing sits on a low stone wall in the river (the race wall): it narrows the river
 * at the wheel, so the water runs faster there (sim/river.js: v = Q / A).
 *
 * Put it on a river bank with the river along +x (downstream) at its +z side, the wheel's paddles in the water
 * (`axleHeight`: the axle above the floor, 0.4 or 0.6 m: its file's two `axle` points; the floor is the object's y).
 * The wheel turns with the water (sim/river.js: drag on its paddles, its inertia, the friction of the gearing and the
 * stones): it stops when the river is dammed or dry, when the ice grips it, when it is lifted out of the water. In a
 * whirlpool's current it turns too. Drawn turning (render/waterworks.js); its axle is voxels (hidden): burnt or blown
 * through, the wheel is gone. Its axle and its race wall are pieces its layout places for the scene (ctx high, race).
 *
 * Local frame: origin on the floor in the middle of the house, x along the river, the river at +z, y up.
 */
const FILE = 'buildings/mill';

export default {
  label: 'Water mill',
  params: {
    axleHeight: { value: 0.4, min: 0.4, max: 0.6, step: 0.2, label: 'Axle above the floor (m): 0.4 on a river bank, 0.6 in the sea' },
    raceWall: { value: true, label: 'Race wall in the river (outer bearing)' },
    grinding: { value: true, label: 'Millstones grinding (a load on the wheel)' },
  },
  build(p, { h = 0.1 } = {}) {
    const high = p.axleHeight > 0.5, race = !!p.raceWall;
    const ctx = { high, race, raceLow: race && !high, raceHigh: race && high };
    const prims = buildingPrims(FILE, h, ctx);
    if (!prims) {
      console.warn(`mill: ${FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const A = buildingPoints(FILE, 'axle', ctx)[0];
    const I = buildingPoints(FILE, 'ignite', ctx)[0];
    const R = A.radius;
    return {
      prims,
      mills: [
        {
          label: 'water wheel',
          p: A.position,
          axis: A.axis,
          radius: R,
          width: A.width,
          paddle: A.paddle,
          paddles: A.paddles,
          cd: A.cd, // a flat paddle across the flow
          // the wheel (~400 kg of oak), the pit wheel and the stone nut, the runner stone geared
          // up ~6×: as felt at the wheel's axle (kg·m²)
          inertia: 450 * R * R + (p.grinding ? 1100 : 300),
          friction: p.grinding ? 45 : 15, // N·m: bearings and gears, and the stones grinding
          damping: 30, // N·m per rad/s
          // (drawn from the water wheel's numbers: models/waterWorks.js wheelDrawn, FEAT-324)
          drawn: wheelDrawn({ radius: R, width: A.width, paddle: A.paddle, paddles: A.paddles, kind: 'undershot' }),
        },
      ],
      ignite: { p: I.position, radius: I.radius, materials: I.materials, power: I.power },
    };
  },
};
