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
import { buildingPoints, buildingRig } from '../../../models/buildingFile.js';
import { frigatePoints } from '../../../vehicles/ship/frigateLayout.js';
import { layoutExpr } from '../../../rig/rigLayout.js';
import PLAN from '../../../files/rules/docksPlan.json' with { type: 'json' };

/** Its plan's numbers (src/files/rules/docksPlan.json: WP-MODELFILES8). */
export const DOCKS_PLAN = PLAN;
export const DOCKS_SIZE = PLAN.size;

/**
 * The quay's file (FEAT-200, PLAN3 HI; made by tools/authoring/makeBuildingFiles.mjs, world/gen/building/docksDesign.js): its bollards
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
export const SLIP = PLAN.slip;

const r6 = (v) => Math.round(v * 1e6) / 1e6;
/**
 * The quay's points from its file, for a level and a berth: { bollards: [[x, z]], moorings: [{ at, line, ship, bollard }],
 * browFoot, frames }. A mooring's `line` names the point of the frigate's it is made fast to (her rig file's
 * layout.points: vehicles/ship/frigateLayout.js frigatePoints), `ship` that point in her frame; `frames` the hull on the
 * stocks' (its table `slipFrames`: [{ x, y, b, h }], y over the sea).
 */
export function docksPoints(lv = PLAN.defaults.level, shipX = PLAN.defaults.shipX) {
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

/** A plan's values with its sums worked out (a text '$…' or '=…': rig/rigLayout.js layoutExpr of ctx). */
const planned = (v, ctx) => typeof v === 'string' && (v[0] === '$' || v[0] === '=') ? layoutExpr(v[0] === '=' ? v.slice(1) : v, ctx)
  : Array.isArray(v) ? v.map((x) => planned(x, ctx)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, planned(x, ctx)])) : v;

/** The layout (the model's frame). level: the quay's top over the sea; shipX, shipZ: the berth (a ship's midships). Its numbers: PLAN. */
export function docksLayout(p = {}) {
  const L = DOCKS_SIZE.length, D = DOCKS_SIZE.depth;
  const lv = p.level ?? PLAN.defaults.level;
  const shipX = p.shipX ?? PLAN.defaults.shipX, shipZ = p.shipZ ?? PLAN.defaults.shipZ;
  const Q = docksPoints(lv, shipX);
  const roadZ = PLAN.roadZ;
  const slip = { ...SLIP };
  // the hull on the stocks: its frames (stations along the keel, from the stern in the west), each a rib of half-breadth
  // b and height h: the quay file's table (as the frigate's lines are hers)
  const frames = Q.frames;
  const ctx = { lv, shipX, shipZ, roadZ, browFootX: Q.browFoot[0], browFootZ: Q.browFoot[2] };
  const node = (id, x, z, y = lv) => ({ id, p: [x, y, z] });
  const nodes = PLAN.nodes.map(([id, x, z]) => node(id, planned(x, ctx), planned(z, ctx)));
  const links = PLAN.links.map((l) => l.slice());
  const pit = planned(PLAN.pit, ctx);
  const yard = planned(PLAN.yard, { ...ctx, log: pit.log, pitDepth: pit.depth });
  return {
    L, D, level: lv, roadZ,
    berth: { x: shipX, z: shipZ, yaw: 0 },
    // the brow: from the quay up onto the ship's rail at her entry port (her point browHead: her starboard gangway's
    // bulwark), and `steps` down inboard from it to her gangway's deck; its foot the quay file's
    brow: { foot: Q.browFoot, top: [shipX + Q.browHead[0], Q.browHead[1], shipZ + Q.browHead[2]], ...planned(PLAN.brow, ctx) },
    // (the quay file's: its bollards, and her hawsers' ends, each { at: on its bollard, ship: the point of her frame, bollard })
    bollards: Q.bollards,
    moorings: Q.moorings,
    ...planned(PLAN.layout, ctx), // (the lanterns, the boat steps down the quay's face, the sheers, the crane)
    slip, frames,
    pit,
    ...yard, // (the timber stacks, the steam box, the tar, the rope walk, the shed, the forge, the office, the cart, the master, a ship's captain at the brow's foot, the store, the yard's stations)
    nodes, links,
  };
}

/** Whether a point of the yard's frame is paved: 1 the quay's apron (flagstones), 2 the yard (trodden earth), 0 not the docks. */
export function docksPaved(lx, lz) {
  if (lx < 0 || lx > DOCKS_SIZE.length || lz > 0 || lz < -DOCKS_SIZE.depth) return 0;
  return lz > PLAN.paved.apron ? 1 : 2;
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
