import { buildingPrims, buildingFurniture, buildingPoints, buildingRig } from './buildingFile.js';
import { layoutSpaces, layoutBoxes } from '../rig/rigLayout.js';
import { OFFICE_BLOCK_FILE, OFFICE_PLAN, partitionsOf, officeWindows, planDoors } from './officeBlockDesign.js';

export { OFFICE_BLOCK_FILE, partitionsOf };

/**
 * The office building of the office movie (src/office/: ?scenario=officeMovie): a two-storey office
 * block with a lab wing, its rooms, doors and furniture. The scene (public/examples/scenes/officeMovie/) sets
 * its glazing (window objects in its facades), its cameras, the power cabinet, the servers, the
 * monitor wall and its lights round it; OFFICE_BLOCK says where everything is.
 *
 *  - Ground floor (its floor's top OFFICE_BLOCK.floors[0]): a corridor the length of it (z −1…1);
 *    south of it (towards the car park, +z) the lobby with the main entrance, the security room (the
 *    monitor wall), the lab store and the lab office; north of it the server room, a stair hall and
 *    the lab (benches, chemical shelves, a fume hood, three ventilation grilles in its ceiling). The
 *    corridor's east end is the lab's own way in: a steel door, locked ('Lab door').
 *  - Upper floor: a corridor with three offices either side, a timber floor (it creaks,
 *    sim/boards.js), a desk, a chair and a screen in each.
 *  - A flat roof (no parapet: the window entry goes over its edge, ai/windowEntry.js; a low metal
 *    coping drawn on it), a plant room's box on it and a hatch.
 *
 * Its file is its source (FEAT-200, PLAN3 HI group 5: buildings/office-block, made by
 * models/officeBlockDesign.js): its parts at their real thickness voxelized part by part
 * (models/buildingFile.js buildingPrims), its furniture its layout's pieces as bodies (buildingFurniture,
 * when furnished). OFFICE_BLOCK's sizes are its plan's; its rooms, vents, doors, windows and the desk
 * are read from the file's spaces and points (its door's name, lock and look from its `door` point); until
 * the file is read (the browser builds its scenario list before it reads the files: src/main.js) its plan's,
 * which the file is made of (test/officeBlockFile.test.js holds them the same).
 *
 * Its finishes are drawn over its voxels (render/officeDress.js, the prop 'officeDress': its precast
 * facade panels, the window reveals and cills, the roof's membrane and coping, the plant room's
 * louvres and the units on the roof, plaster walls with skirtings, suspended ceilings with their
 * light panels, carpet, porcelain, the lab's epoxy floor and white walls, the server room's raised
 * floor, door frames and leaves): OFFICE_BLOCK.windows, doorsOf() and the rooms say where.
 *
 * Local frame: its footprint centred on the origin (x −12…12 along its length, z −7…7, +z its
 * front), y up from the ground it stands on.
 */
/** Its file's entry, or null while it is not read. */
const fileRig = () => buildingRig(OFFICE_BLOCK_FILE);
const pointsOf = (type) => buildingPoints(OFFICE_BLOCK_FILE, type);
const pointNamed = (name) => pointsOf(['door', 'desk', 'vent', 'window']).find((P) => P.name === name);
const xz = (P) => [P.position[0], P.position[2]];

export const OFFICE_BLOCK = {
  W: OFFICE_PLAN.W,
  D: OFFICE_PLAN.D,
  wall: OFFICE_PLAN.wall,
  partition: OFFICE_PLAN.partition,
  floors: OFFICE_PLAN.floors,
  ceilings: OFFICE_PLAN.ceilings,
  roof: OFFICE_PLAN.roof,
  doorW: OFFICE_PLAN.doorW,
  doorH: OFFICE_PLAN.doorH,
  /** Its rooms (local x0, x1, z0, z1; storey): the file's `room` spaces. */
  get rooms() {
    if (!fileRig()) return OFFICE_PLAN.rooms;
    return Object.fromEntries(layoutSpaces(fileRig(), 'room').map((S) => [S.name, [S.min[0], S.max[0], S.min[2], S.max[2], S.storey]]));
  },
  /** The ventilation grilles in the lab's ceiling (local x, z): the gas comes in through them (src/office/officeScript.js). */
  get vents() {
    if (!fileRig()) return OFFICE_PLAN.vents;
    return pointsOf('vent').map(xz);
  },
  /** The lab's steel door: the corridor's east end (its middle, local x, z: the wall's outer line). */
  get labDoor() {
    if (!fileRig()) return OFFICE_PLAN.labDoor;
    const P = pointNamed('labDoor');
    return [P.position[0] + OFFICE_PLAN.wall / 2, P.position[2]];
  },
  /** The main entrance (south wall), its middle. */
  get entrance() {
    if (!fileRig()) return OFFICE_PLAN.entrance;
    const P = pointNamed('entrance');
    return [P.position[0], P.position[2] + OFFICE_PLAN.wall / 2];
  },
  /** The lab office's desk (its middle, local): the throw over it. */
  get desk() {
    if (!fileRig()) return OFFICE_PLAN.desk;
    return xz(pointNamed('desk'));
  },
  /** Its windows (local: x, z on the wall's line, y the sill, w, h, rot the facade's heading), the scene's window objects. */
  get windows() {
    if (!fileRig()) return officeWindows();
    return pointsOf('window').map((P) => ({ x: P.position[0], z: P.position[2], y: P.position[1], rot: P.heading, w: P.width, h: P.height }));
  },
};

/** Its inner door openings: { x, z the gap's middle, along: 'x' (a wall along x) or 'z', w, y0 the floor's top, storey } (the file's `door` points that are openings). */
export function doorsOf() {
  if (!fileRig()) return planDoors();
  return pointsOf('door')
    .filter((P) => P.opening)
    .map((P) => ({ x: P.position[0], z: P.position[2], along: P.along, w: P.width, y0: P.position[1], storey: P.storey }));
}

/** A box of its layout (the hood, the plant room, the hatch) as [x0, y0, z0, x1, y1, z1]. */
const boxOf = (type) => {
  const Q = layoutBoxes(fileRig(), type)[0];
  return [...Q.min, ...Q.max];
};

export default {
  label: 'Office block with a lab (the office movie)',
  params: {
    furnished: { value: true, label: 'Furnished (desks, chairs, screens; the lab’s benches, glassware, chemicals)' },
  },
  build(p, { h = 0.25 } = {}) {
    const prims = buildingPrims(OFFICE_BLOCK_FILE, h);
    if (!prims) {
      console.warn(`officeBlock: ${OFFICE_BLOCK_FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const B = OFFICE_BLOCK;
    // its finishes, drawn over its voxels (render/officeDress.js)
    const dress = { B: { W: B.W, D: B.D, wall: B.wall, floors: B.floors, ceilings: B.ceilings, roof: B.roof, doorH: B.doorH, rooms: B.rooms, entrance: B.entrance, labDoor: B.labDoor, windows: B.windows }, partitions: partitionsOf(), doors: doorsOf(), plant: boxOf('plant'), hood: boxOf('hood'), hatch: boxOf('hatch') };
    const props = [{ type: 'officeDress', p: [0, 0, 0], params: dress }];
    if (!p.furnished) return { prims, props };
    return { prims, furniture: buildingFurniture(OFFICE_BLOCK_FILE, { furnished: true }), props };
  },
};
