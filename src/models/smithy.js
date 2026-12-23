import { buildingPrims, buildingPoints } from './buildingFile.js';

/**
 * A smith's workshop, compact: built for fine voxels (~4 cm), so that the sword he forges is a
 * body of voxels several voxels long and wide while the whole room stays quick to simulate. One
 * stone room, 2.9 × 2.6 m:
 *
 *  - the forge in the back corner: a brick hearth with a long fire pot full of forge charcoal
 *    (real burning voxels: materials.js forgeCoal), a notch in its rim where the blade lies in the
 *    fire, a brick hood over it and a chimney up through the roof (the smoke and the hot gas go
 *    up the flue in the air model); the bellows beside it on their stand (drawn: render/
 *    smithy.js) blowing through the tuyere into the bed (sim/smithy.js puts that air into the
 *    air model); a bin of charcoal;
 *  - the anvil (steel voxels) on its oak stump; the slack tub along the back wall: a wooden
 *    trough of real water voxels to quench in; a grindstone by the front wall;
 *  - the shop corner by the east wall: a rack where the finished weapons stand (a new sword
 *    cools there as voxels, then joins the display: drawn), by the open doorway.
 *
 * The blade he works is made of steel voxels at its start (sim/smithy.js): a moving body that
 * goes where his tongs take it (fire, anvil, trough, grindstone, rack) with all its heat.
 *
 * Its building (the walls, the forge, the anvil, the tub of water, the grindstone, the rack) is read from its file
 * (FEAT-200, PLAN3 HI: public/library/objects/buildings/smithy, written by tools/authoring/makeBuildingFiles.mjs, its boxes on
 * the 4 cm cells), the player's way in its point `spawn`; the fire pot's charcoal (how full, how hot) is the scene's.
 *
 * Frame: origin at the middle of the floor, the front (the doorway) at +z. Boxes are given on the
 * voxel cell grid (`B`); points (`at`) are the middles of cells on that grid.
 */
const FILE = 'buildings/smithy';
export default {
  label: "Smith's workshop (forge, anvil, slack tub, rack)",
  params: {
    coal: { value: 1, min: 0, max: 1, step: 0.05, label: 'Fire pot filled with charcoal (share)' },
    fireTemp: { value: 900, min: 20, max: 1100, step: 10, label: 'Charcoal glowing at the start (°C)' },
    smith: { value: true, label: 'The smith at work' },
    // the smith himself (sim/smithy.js): how briskly he works, how much steel a blow moves
    smithPace: { value: 1, min: 0.5, max: 2, step: 0.05, label: 'Work pace (× his timings and hammer rhythm)', group: 'The smith' },
    smithSkill: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Skill (how much a blow shapes the blade: fewer heats, 0.5 a journeyman)', group: 'The smith' },
    weapons: { value: 3, min: 0, max: 7, step: 1, label: 'Finished weapons on the rack at the start' },
  },
  build(p, { h = 0.04 } = {}) {
    const s = h / 2; // (local voxel centres sit on multiples of h in x and z: shift the cell grid by half a voxel)
    const m = h * 0.1;
    const P = (x, y, z) => [x - s, y, z - s];
    const B = (x0, y0, z0, x1, y1, z1, material, o = {}) =>
      prims.push({ shape: 'box', min: [x0 - s + m, y0 + m, z0 - s + m], max: [x1 - s - m, y1 - m, z1 - s - m], material, ...o });
    const prims = buildingPrims(FILE, h) ?? [];
    if (!prims.length) console.warn(`smithy: ${FILE} is not read (models/buildingFile.js loadBuildingFiles)`);

    // ---- the fire pot's charcoal (the building, the forge, the anvil, the tub of water: its file)
    // the charcoal: a bed three voxels deep, a voxel more along both sides of the blade's groove
    // and a layer banked over it (the blade lies in a tunnel in the glowing bed, as a smith buries
    // the work in the fire)
    const coalTop = 0.52 + Math.round((0.12 * p.coal) / h) * h;
    const coal = { color: [0.08, 0.075, 0.07], variation: 0.25, temp: p.fireTemp, anchored: true };
    if (p.coal > 0) {
      B(-1.2, 0.52, -1.04, -0.52, coalTop, -0.8, 'forgeCoal', coal);
      if (p.coal >= 1) {
        B(-1.2, 0.64, -1.04, -0.52, 0.68, -0.96, 'forgeCoal', coal);
        B(-1.2, 0.64, -0.88, -0.52, 0.68, -0.8, 'forgeCoal', coal);
        B(-1.2, 0.68, -1.04, -0.52, 0.72, -0.8, 'forgeCoal', coal);
      }
    }

    // ---- what the smith does (sim/smithy.js): stations and the blade's poses in this frame
    const at = (x, y, z) => P(x, y, z);
    const rackSlots = [];
    for (let k = 0; k < 7; k++) rackSlots.push({ p: at(1.22, 0.56, -0.58 + k * 0.18), mount: 'rack' });
    // a pose of the blade: the middle of its tang-end voxel and the way its point goes (its flat
    // side up unless `up` is given; it widens towards (point × up))
    const pose = (x, y, z, dir, up = [0, 1, 0]) => ({ p: at(x, y, z), dir, up });
    const smithy = {
      coal: p.coal,
      fireTemp: p.fireTemp,
      smith: p.smith,
      pace: p.smithPace ?? 1,
      skill: p.smithSkill ?? 0.5,
      weapons: p.weapons,
      fire: at(-0.86, 0.66, -0.92), // the middle of the fire
      // the fire pot (its charcoal: what the smith tops up) and the blade's groove in it
      // (the tuyere comes up into the bed under the blade's outer half: the heart of the fire)
      // (boxes of cells by their first and last cells' middles)
      pot: { min: at(-1.18, 0.54, -1.02), max: at(-0.54, 0.7, -0.82), groove: { min: at(-1.18, 0.66, -0.94), max: at(-0.3, 0.66, -0.9) }, tuyere: at(-1.0, 0.52, -0.92), heart: 0.2 },
      stations: {
        forge: { p: at(-0.48, 0, -0.32), face: at(-0.86, 0, -0.92) },
        bellows: { p: at(-1.16, 0, 0.16), face: at(-1.16, 0, -0.4), lever: at(-1.16, 1.1, -0.1) },
        coal: { p: at(-0.8, 0, 0.94), face: at(-1.24, 0, 0.94) },
        anvil: { p: at(-0.1, 0, 0.82), face: at(-0.1, 0, 0.3), top: at(-0.14, 0.74, 0.3) },
        trough: { p: at(0.66, 0, -0.42), face: at(0.66, 0, -1.0), water: at(0.56, 0.4, -1.0) },
        grinder: { p: at(0.88, 0, 0.5), face: at(0.88, 0, 1.0), wheel: at(0.88, 0.8, 1.0) },
        rack: { p: at(0.8, 0, 0.4), face: at(1.3, 0, 0.4) },
      },
      // where the blade lies (sim/smithy.js bladePose)
      poses: {
        fire: pose(-0.38, 0.66, -0.9, [-1, 0, 0]), // in the groove, its point at the far end of the pot
        temper: pose(-0.38, 0.86, -0.9, [-1, 0, 0]), // over the fire, in the hot gas
        // flat on the anvil's face, its working length (the outer two thirds he works) over the face
        anvil: pose(0.42, 0.74, 0.3, [-1, 0, 0]),
        water: pose(1.02, 0.3, -0.98, [-1, 0, 0]), // under the water of the slack tub
        grind: pose(1.2, 0.86, 1.0, [-1, 0, 0]), // on the wheel
        rack: pose(1.18, 0.6, 0.66, [0, 1, 0], [-1, 0, 0]), // upright at the end of the rack, point up, cooling
        stock: pose(0.14, 0.74, 0.3, [-1, 0, 0]), // a new blank: on the anvil
      },
      bellowsBox: { p: at(-1.16, 0.36, -0.38) },
      trough: { min: at(0.06, 0.06, -1.14), max: at(1.06, 0.38, -0.86) },
      rackSlots,
    };
    return {
      prims,
      smithies: [smithy],
      spawn: ((S) => (S ? { p: S.position, yaw: S.yaw } : { p: at(0.16, 0, 1.0), yaw: Math.PI }))(buildingPoints(FILE, 'spawn')[0]),
    };
  },
};
