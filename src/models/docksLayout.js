/**
 * The docks' layout (the Fantasy world's frigate lies alongside: the Fantasy world's file; its ground is the land's:
 * tools/authoring/lands/dragonIsle.js DOCKS). Not a model (WP-MODELFILES6A: the docks' model is its file, public/library/models/docks.json,
 * which names docksLayout as a maker, models/shapeModel.js; this was models/docks.js). One layout (`docksLayout`) shared by
 * the voxels (the model file), the drawing (render/docks.js: the quay's walls and paving, bollards, cranes,
 * the slip with a hull in frame on the stocks, the sawpit, timber, the steam box, the rope walk,
 * the workshop, the tar pots) and the yard's people (src/world/transport/sea/shipyard.js: the shipwrights' stations, their ways
 * about the yard, the brow up to the ship, the master's place).
 *
 * Its frame: x along the quay (east), z across it (0: the quay's face on the berth, the yard at
 * negative z, the ship's centreline at +berth.z), y up from the sea's level; the origin at the
 * west end of the quay's face. Laid out for a quay 51 m long and 15 m deep.
 *
 *   ┌───────────────────────────── sea wall (z −15) ─────────────────────────────┐
 *   │  hull on the stocks, in scaffolding    tar  sawpit   timber  workshop  forge │
 *   │ ═╪═══════════════════════════>         steam box        the master        │
 *   │  (the slip: launched west)                  ══════ rope walk ═══════════     │
 *   │ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ the dock road ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─  gate →
 *   │ steps  sheers          brow ╲      crane             harbour office         │
 *   └──o─────o─────o─────o────────╲──o─────o─────o─────o─────o── quay face (z 0) ─┘
 *                     the frigate alongside, her entry port at the brow's head
 */
import { buildingPoints, buildingRig } from './buildingFile.js';
import { frigatePoints } from '../vehicles/ship/frigateLayout.js';

export const DOCKS_SIZE = { length: 51, depth: 15 };

/**
 * The quay's file (FEAT-200, PLAN3 HI; made by tools/authoring/makeBuildingFiles.mjs, models/docksDesign.js): its bollards
 * (`bollard` points: their stone is its mesh), the ships' hawsers' shore ends (`mooring`: on which bollard, from which
 * point of her frame) and the brow's foot (`brow`, in the berth's frame), in its frames `quay` (the quay's top at the
 * west end of its face: "$level") and `berth` ("$shipX" along it).
 */
export const DOCKS_FILE = 'buildings/docks/quay';
/** The pieces that come and go with a ship drawn from their files (render/shipyardDrawing.js; the cart's load its ctx). */
export const DOCK_PIECE_FILES = { spar: 'buildings/docks/spar', cart: 'buildings/docks/cart', sheers: 'buildings/docks/sheers', stage: 'buildings/docks/stage', line: 'buildings/docks/hawser', launch: 'ships/boats/dock-launch' };
/** The brow's shapes, each a unit long, laid to its length (render/docks.js layBrow; PLAN3 GW). */
export const BROW_FILE = 'buildings/docks/brow';
/** The slip (the hull on the stocks: its frames the quay file's table `slipFrames`). */
export const SLIP = { x0: 3, x1: 25, z: -10.4, half: 3.0, depth: 3.2, keel0: 0.3, keel1: 1.1 };

const r6 = (v) => Math.round(v * 1e6) / 1e6;
/**
 * The quay's points from its file, for a level and a berth: { bollards: [[x, z]], moorings: [{ at, line, ship, bollard }],
 * browFoot, frames }. A mooring's `line` names the point of the frigate's it is made fast to (her rig file's
 * layout.points: vehicles/ship/frigateLayout.js frigatePoints), `ship` that point in her frame; `frames` the hull on the
 * stocks' (its table `slipFrames`: [{ x, y, b, h }], y over the sea).
 */
export function docksPoints(lv = 1.25, shipX = 24) {
  const pts = buildingPoints(DOCKS_FILE, null, { level: lv, shipX });
  if (!pts.length) throw new Error(`docks: its file ${DOCKS_FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
  const of = (t) => pts.filter((P) => P.type === t);
  const bollards = of('bollard');
  const names = bollards.map((P) => P.name);
  const at = (P) => P.position.map(r6);
  const her = frigatePoints();
  const shipPoint = (n) => {
    if (!her[n]) throw new Error(`docks: a mooring names ${n}, not a point of the frigate's (frigate.rig.json layout.points)`);
    return her[n].at.slice();
  };
  const T = buildingRig(DOCKS_FILE)?.layout?.tables?.slipFrames;
  if (!T) throw new Error(`docks: its file ${DOCKS_FILE} has no slipFrames table`);
  return {
    bollards: bollards.map((P) => [r6(P.position[0]), r6(P.position[2])]),
    moorings: of('mooring').map((P) => ({ at: at(P), line: P.ship, ship: shipPoint(P.ship), bollard: names.indexOf(P.bollard) })),
    browFoot: at(of('brow')[0]),
    browHead: her.browHead.at.slice(),
    frames: T.values.map(([x, y, b, h]) => ({ x, y: lv + y, b, h })),
  };
}

/** The layout (the model's frame). level: the quay's top over the sea; shipX, shipZ: the berth (a ship's midships). */
export function docksLayout(p = {}) {
  const L = DOCKS_SIZE.length, D = DOCKS_SIZE.depth;
  const lv = p.level ?? 1.25;
  const shipX = p.shipX ?? 24, shipZ = p.shipZ ?? 8;
  const Q = docksPoints(lv, shipX);
  const roadZ = -5.5;
  const slip = { ...SLIP };
  // the hull on the stocks: its frames (stations along the keel, from the stern in the west), each a rib of half-breadth
  // b and height h: the quay file's table (as the frigate's lines are hers)
  const frames = Q.frames;
  const node = (id, x, z, y = lv) => ({ id, p: [x, y, z] });
  const nodes = [
    node('L0', 4, roadZ), node('L1', 12, roadZ), node('L2', 20, roadZ), node('L3', 26.5, roadZ), node('L4', 36, roadZ), node('L5', 40.5, roadZ), node('L6', 46, roadZ), node('gate', 50.6, -6.2),
    node('Y1', 26.5, -10.6), node('Y2', 33.5, -10.7), node('Y3', 39.2, -9.5),
    node('N0', 26.5, -12.6), node('N1', 14, -14.0), node('N2', 5, -14.0),
    node('B0', Q.browFoot[0], Q.browFoot[2]), node('Q0', 4, -0.7), node('C0', shipX + 6.8, -3.0),
  ];
  const links = [['L0', 'L1'], ['L1', 'L2'], ['L2', 'L3'], ['L3', 'L4'], ['L4', 'L5'], ['L5', 'L6'], ['L6', 'gate'], ['L3', 'Y1'], ['Y1', 'Y2'], ['Y2', 'Y3'], ['L5', 'Y3'], ['Y1', 'N0'], ['N0', 'N1'], ['N1', 'N2'], ['L3', 'B0'], ['L0', 'Q0'], ['L3', 'C0'], ['L4', 'C0']];
  const pit = { x0: 28, x1: 33, z0: -13.4, z1: -11.8, depth: 1.0, log: lv + 0.75 };
  return {
    L, D, level: lv, roadZ,
    berth: { x: shipX, z: shipZ, yaw: 0 },
    // the brow: from the quay up onto the ship's rail at her entry port (her point browHead: her starboard gangway's
    // bulwark), and `steps` down inboard from it to her gangway's deck (6 m); its foot the quay file's
    brow: { foot: Q.browFoot, top: [shipX + Q.browHead[0], Q.browHead[1], shipZ + Q.browHead[2]], width: 0.9, steps: 3, deck: 6.0 },
    // (the quay file's: its bollards, and her hawsers' ends, each { at: on its bollard, ship: the point of her frame, bollard })
    bollards: Q.bollards,
    moorings: Q.moorings,
    lanterns: [[6.5, -4.2], [19, -4.2], [33, -4.2], [43.5, -4.5], [26.2, -9.2], [38.6, -8.6]],
    stairs: { x0: 3, x1: 5.4, w: 0.9 }, // (boat steps down the quay's face, the yard's launch at their foot)
    sheers: { at: [12, -1.1], h: 9, reach: 1.7 },
    crane: { at: [34, -1.5], h: 5.2, jib: 3.0 },
    slip, frames,
    pit,
    stacks: [
      { x0: 33.9, x1: 37.0, z0: -14.4, z1: -13.2, h: 1.1, kind: 'planks' },
      { x0: 33.9, x1: 37.0, z0: -12.8, z1: -11.6, h: 0.8, kind: 'baulks' },
      { x0: 43, x1: 50.4, z0: -9.5, z1: -8.7, h: 0.55, kind: 'spars' },
    ],
    steamBox: { x0: 28, x1: 33.6, z: -9.2, y: lv + 0.75, boiler: [34.5, -9.2] },
    tar: [[25.8, -13.7], [26.9, -14.2]],
    ropeWalk: { x0: 27.4, x1: 50.4, z: -7.4, half: 0.65, h: 2.3 },
    shed: { x0: 37.5, x1: 44.5, z0: -14.3, z1: -10.8, h: 2.6 },
    forge: [48.2, -12.6],
    office: { at: [47.2, -2.75], width: 5, depth: 3.3 },
    cart: { home: [36.6, -10.5, Math.PI], quay: [shipX + 6.8, -2.2, Math.PI * 0.5] },
    master: { at: [40.6, lv, -10.2], face: [0, 0, 1], guest: [40.5, lv, -8.9] },
    // where a ship's captain waits on the quay: at the foot of the brow, his papers in his hand
    captain: { at: [shipX + 5.1, lv, -2.7], face: [1, 0, 0] },
    store: [35.4, lv, -10.9], // (where the gang takes its timber from)
    // the yard's work when no ship is in hand: who stands where, at what
    stations: [
      { id: 'adze', work: 'adze', at: [8.5, lv, -6.55], face: [0, 0, -1], on: [8.5, lv + 0.3, -7.05] },
      { id: 'caulk', work: 'caulk', at: [15, lv, -6.8], face: [0, 0, -1], on: [15, lv + 1.0, -7.55] },
      { id: 'treenail', work: 'mallet', at: [18, lv, -14.0], face: [0, 0, 1], on: [18, lv + 1.15, -13.2] },
      { id: 'sawTop', work: 'sawTop', at: [30.4, pit.log + 0.2, -12.6], face: [1, 0, 0] },
      { id: 'sawPit', work: 'sawPit', at: [30.9, lv - pit.depth, -12.6], face: [-1, 0, 0] },
      { id: 'plane', work: 'plane', at: [41, lv, -12.7], face: [0, 0, -1], on: [41, lv + 0.92, -13.45] },
      { id: 'tar', work: 'tar', at: [25.8, lv, -12.95], face: [0, 0, -1], on: [25.8, lv + 0.6, -13.7] },
      { id: 'steam', work: 'steam', at: [34.5, lv, -10.1], face: [0, 0, 1], on: [34.5, lv + 0.9, -9.2] },
    ],
    nodes, links,
  };
}

/** Whether a point of the yard's frame is paved: 1 the quay's apron (flagstones), 2 the yard (trodden earth), 0 not the docks. */
export function docksPaved(lx, lz) {
  if (lx < 0 || lx > DOCKS_SIZE.length || lz > 0 || lz < -DOCKS_SIZE.depth) return 0;
  return lz > -4.6 ? 1 : 2;
}


/**
 * The brow's slab as a voxel shape (the docks' model file lays it: hidden, walked up to her entry port): along its line
 * from its foot A to its top B, its width across, a voxel and a half thick under its slope. → a 'custom' prim's shape.
 */
export function browSlab({ foot: A, top: B, width }, lv, h) {
  const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const hl = Math.hypot(d[0], d[2]);
  const ux = d[0] / hl, uz = d[2] / hl;
  return {
    shape: 'custom',
    bounds: [[Math.min(A[0], B[0]) - 1, lv, Math.min(A[2], B[2]) - 1], [Math.max(A[0], B[0]) + 1, B[1] + 0.2, Math.max(A[2], B[2]) + 1]],
    test: (x, y, z) => {
      const s = (x - A[0]) * ux + (z - A[2]) * uz;
      const off = Math.abs(-(x - A[0]) * uz + (z - A[2]) * ux);
      if (s < 0 || s > hl || off > width / 2 + h * 0.3) return false;
      const top = A[1] + (d[1] * s) / hl;
      return y <= top && y > top - Math.max(h * 1.6, 0.3);
    },
  };
}

/**
 * The hull on the stocks' frames as a voxel shape (the docks' model file lays it: hidden, its ribs a voxel thick): at each
 * point the rib nearest along the slip, inside its section's outline, within a voxel of it. S the slip, F its frames
 * ({ x, y, b, h }, y over the sea). → a 'custom' prim's shape.
 */
export function slipRibs(S, F, lv, h) {
  return {
    shape: 'custom',
    bounds: [[S.x0, lv, S.z - S.half - 0.2], [S.x1, lv + S.keel1 + S.depth + 0.6, S.z + S.half + 0.2]],
    test: (x, y, z) => {
      // (the rib nearest: inside its section's outline, within a voxel of it)
      let f = F[0];
      for (const q of F) if (Math.abs(q.x - x) < Math.abs(f.x - x)) f = q;
      if (Math.abs(f.x - x) > Math.max(h * 0.6, 0.12)) return false;
      const v = (y - f.y) / f.h;
      if (v < 0 || v > 1) return false;
      const b = f.b * Math.min(1, 0.25 + 0.75 * Math.sqrt(Math.max(0, 1 - (1 - v) ** 2.2)));
      const q = Math.abs(z - S.z);
      return q <= b && q > b - Math.max(h * 1.2, 0.3);
    },
  };
}
