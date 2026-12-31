/**
 * The docks' files (FEAT-200, PLAN3 HI): written by tools/authoring/makeBuildingFiles.mjs.
 *
 *  - the quay (world/gen/port/docksLayout.js DOCKS_FILE): its bollards (stone, 0.4 m across, 0.7 m high: the mesh), and as R3 points
 *    (src/rig/rigLayout.js) what world/gen/port/docksLayout.js docksLayout reads: `bollard` (each one's foot), `mooring` (a hawser's
 *    shore end on its bollard and the point of the ship's frame it is made fast to: render/shipyardDrawing.js), `brow`
 *    (the brow's foot, in the berth's frame); its frames `quay` (the quay's top at the west end of its face, "$level"
 *    over the sea) and `berth` (a ship's midships along it, "$shipX"). The hull on the stocks' frames (`slipFrames`, PLAN3 GW: as the frigate's lines are, an offset table: each frame's
 *    station x, its heel's height over the quay, its half-breadth and its depth), read by docksLayout; her hawsers'
 *    ends on her (a mooring's `ship`) and the brow's head are the frigate's points (her rig file: frigatePoints);
 *  - the pieces that come and go with a ship (world/gen/port/docksLayout.js DOCK_PIECE_FILES): the spar (a 14 m mast lying along +x
 *    from its heel), the hand cart (its load, planks and canvas, drawn `when` the ctx says), the sheers (two spars
 *    13 m to their lashed head), a stage (slung from her rail: its ropes to the frigate's gangway), a hawser (a unit
 *    long, stretched between a bollard and her) and the yard's launch (ships/boats/dock-launch: a boat of the library
 *    too): each drawn part by part from its file (render/shipyardDrawing.js piece) as render/docks.js buildDockPiece
 *    made it (the generator), its body voxels of its material (world/gen/building/villageHouseDesign.js storeParts: what follows
 *    it, drawn only);
 *  - the brow (buildings/docks/brow, PLAN3 GW): its shapes once, each a unit long (render/docks.js browShapes: the
 *    stringers, a plank, a cleat, a stanchion, the man-ropes, a step, the trestle's), laid to its length by
 *    render/docks.js layBrow (its foot the quay's point, its head her rail's): one file for any length.
 */
import { Building, standBuilding } from './buildingDesign.js';
import { partsDesign } from './villageHouseDesign.js';
import { buildDockPiece, browShapes } from '../../../render/docks.js';
import { DOCKS_FILE, DOCK_PIECE_FILES, BROW_FILE, SLIP } from '../port/docksLayout.js';
import { DECK_Y, halfBreadth, innerHalf } from '../../../vehicles/ship/frigateLayout.js';

/** The quay's bollards along its face (x; z −0.55), and the frigate's hawsers (her point's name: her rig file's, the bollard). */
const BOLLARDS = [2, 8, 14, 20, 31, 37, 43, 49];
const MOORINGS = [
  { ship: 'headLine', bollard: 7 },
  { ship: 'foreSpring', bollard: 4 },
  { ship: 'afterSpring', bollard: 3 },
  { ship: 'sternLine', bollard: 0 },
];

/** The hull on the stocks' frames (the generator of its table): 17 stations along the keel, the stern in the west. */
function slipFrames() {
  const S = SLIP, out = [];
  for (let k = 0; k <= 16; k++) {
    const u = k / 16;
    const x = S.x0 + 1.2 + u * (S.x1 - S.x0 - 2.6);
    const fair = Math.max(0, 1 - Math.abs(2 * u - 0.92) ** 2.6);
    out.push([x, S.keel0 + (S.keel1 - S.keel0) * u + 0.35, 0.45 + (S.half - 0.45) * fair ** 0.7, S.depth * (0.82 + 0.18 * Math.abs(2 * u - 1))]);
  }
  return out;
}
/** The brow's foot in the berth's frame (a ship's midships on the quay's face, the quay's top). */
const BROW_FOOT = [3.9, 0, -3.9];

/** The quay's file: its bollards and its points (world/gen/port/docksLayout.js docksPoints reads them). */
export function docksQuayDesign() {
  const b = Building();
  b.part('Bollards', 'stone', [0.72, 0.7, 0.66], ['anchored', 'hidden']);
  for (const x of BOLLARDS) b.cylinder('Bollards', [x, 0, -0.55], [x, 0.7, -0.55], 0.2, 0.2, 12);
  const at = standBuilding(b);
  const o = at([0, 0, 0]);
  const points = {
    origin: { type: 'origin', at: o, note: 'the docks’ frame (world/gen/port/docksLayout.js): the west end of the quay’s face at the sea’s level' },
  };
  BOLLARDS.forEach((x, k) => (points[`bollard${k}`] = { type: 'bollard', frame: 'quay', at: [x, 0, -0.55], radius: 0.2, height: 0.7, note: 'a stone bollard’s foot on the quay (its voxels: world/gen/port/docksLayout.js)' }));
  MOORINGS.forEach((M, k) => (points[`mooring${k}`] = { type: 'mooring', frame: 'quay', at: [BOLLARDS[M.bollard], 0.45, -0.55], bollard: `bollard${M.bollard}`, ship: M.ship, note: 'a hawser’s shore end on its bollard; `ship`: her point it is made fast to (the frigate’s rig file, frigate.rig.json layout.points)' }));
  points.browFoot = { type: 'brow', frame: 'berth', at: BROW_FOOT, note: 'the brow’s foot on the quay (its head at her entry port: world/gen/port/docksLayout.js)' };
  return {
    b, kg: 8 * 200, hp: 400, zones: 1, name: 'Quay (the docks’ points)', tags: ['docks', 'quay', 'bollard', 'harbour'], category: 'Buildings',
    layout: {
      frames: {
        quay: { at: [o[0], '$level', o[2]], note: 'the quay’s top at the west end of its face ("$level": over the sea, world/gen/port/docksLayout.js level)' },
        berth: { parent: 'quay', at: ['$shipX', 0, 0], note: 'the berth: a ship’s midships along the quay’s face ("$shipX")' },
      },
      points,
      tables: {
        slipFrames: { along: [...Array(17).keys()], columns: ['x', 'y', 'b', 'h'], values: slipFrames(), note: 'the hull on the stocks: each frame (from the stern, in the west) its station x along the quay, its heel’s height over the quay’s top, its half-breadth and its depth (m); world/gen/port/docksLayout.js docksLayout reads it, render/docks.js slipHull frames and planks her on it' },
      },
    },
    notes: 'The docks’ quay as data (FEAT-200 HI): its eight stone bollards along the face (their stone the mesh), the frigate’s hawsers’ shore ends (`mooring`, with the point of her frame each is made fast to) and the brow’s foot (`brow`, in the berth’s frame), read by world/gen/port/docksLayout.js docksLayout for the quay’s level and the berth. The quay’s walls, the yard and its slip are the docks’ model’s (world/gen/port/docksLayout.js, render/docks.js).',
  };
}

/** The stage's place on the frigate (shipyard.js stage: 4 m forward of midships, over her side at her gangway): its ropes' drop and lead in. */
function stageParams() {
  const x = 4, y = 0.75, gw = DECK_Y.gangway;
  const z = halfBreadth(x, y + 0.8) + 0.5, rail = innerHalf(x, gw) - 0.45;
  return { len: 3.6, drop: gw + 0.9 - y, inboard: z - rail - 0.35 };
}

/** The dock pieces' makers: its kind's params as the yard asks for it (the cart with its whole load: its ctx shows it). */
export const DOCK_PIECES = {
  spar: { params: { len: 14 }, name: 'Spar (a new mast, 14 m)', kg: 1400, tags: ['spar', 'mast', 'docks', 'timber'], what: 'a 14 m mast of pine with its bark, iron hoops and a sling, lying along +x from its heel (its origin)' },
  cart: { params: { load: { planks: true, canvas: true } }, name: 'Hand cart (the yard’s)', kg: 120, tags: ['cart', 'docks', 'wood'], what: 'the yard’s hand cart, its shafts along +x; its load (planks, a pitch kettle and oakum `when` planks; a roll of canvas `when` canvas) drawn as its ctx says' },
  sheers: { params: { h: 13 }, name: 'Sheer legs (a ship’s, 13 m)', kg: 900, tags: ['sheers', 'crane', 'docks', 'spar'], what: 'two spars from heels 2.3 m either side to a head lashed 13 m up, a tackle hanging from it (raised on a ship’s deck to sway up a mast)' },
  get stage() {
    return { params: stageParams(), name: 'Stage (slung over a ship’s side)', kg: 60, tags: ['stage', 'docks', 'wood', 'rope'], what: 'two planks 3.6 m long on bearers, slung on four ropes up to the frigate’s gangway rail (its drop and lead in hers), a pitch bucket and oakum on it; its middle its origin' };
  },
  line: { params: {}, name: 'Hawser (a unit long)', kg: 2, tags: ['hawser', 'rope', 'docks', 'mooring'], what: 'a hawser a unit long up +y from its origin, a unit across: the yard stretches it from a bollard to her point and sizes it (3 cm)', drawnOnly: ['hawser'] },
  launch: { params: {}, name: 'Shipyard launch', kg: 400, tags: ['boat', 'launch', 'docks', 'vehicle'], what: 'the yard’s boat (5.2 m, her bow +z): flat-floored, her sides flared, a transom, four thwarts, a pair of oars along them, a coil of rope (drawn only: her hull’s faces both ways, as she was made)', drawnOnly: ['launch'], category: 'Ships', kind: 'vehicle', physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 1 } },
};

/** A dock piece's file (spar, cart, sheers): render/docks.js buildDockPiece's parts stored part by part. */
export function dockPieceDesign(kind) {
  const D = DOCK_PIECES[kind];
  const B = buildDockPiece(kind, D.params).parts;
  const R = partsDesign(B, {
    kind: `docks:${kind}`, name: D.name, kg: D.kg, hp: 60, tags: D.tags, category: D.category ?? 'Buildings', generator: { model: 'dockPiece', params: { kind, ...D.params } }, drawnOnly: D.drawnOnly ? new Set(D.drawnOnly) : undefined,
    notes: `A piece of the shipyard’s (FEAT-200 HI, GW): ${D.what}. Its file its source, drawn part by part by render/shipyardDrawing.js as render/docks.js buildDockPiece made it; its body voxels of its material, what follows it drawn only.`,
  });
  return { ...R, ...(D.kind ? { kind: D.kind } : {}), ...(D.physics ? { physics: D.physics } : {}) };
}

/** The brow's file: its shapes once, each a unit long along its own axis (render/docks.js browShapes; layBrow lays them). */
export function browDesign() {
  const B = browShapes(0.9, 1);
  return partsDesign(B, {
    kind: 'docks:brow', name: 'Brow (its shapes, laid to its length)', kg: 250, hp: 60, tags: ['brow', 'gangplank', 'docks', 'wood'], category: 'Buildings', generator: { model: 'browShapes', params: { width: 0.9 } }, drawnOnly: new Set(B.list.map((q) => q.name)),
    notes: 'The brow from the quay up to a ship’s entry port (FEAT-200, PLAN3 GW): its shapes stored once, each a unit long along its own axis (the stringers, a deck plank a third of its 0.9 m width, a cleat, a stanchion, the upper and lower man-ropes, a step, the steps’ side, the trestle’s leg and cap; each its look and tint). render/docks.js layBrow lays them to the brow’s length (its foot the quay file’s point, its head the frigate’s): the planks as long as it is, a cleat every 0.36 m, a stanchion every ~1.9 m, the steps down inboard, a trestle at the quay’s edge. No geometry per length: one file for any.',
  });
}

export const DOCK_DESIGNS = { [DOCKS_FILE]: docksQuayDesign, [BROW_FILE]: browDesign, ...Object.fromEntries(Object.entries(DOCK_PIECE_FILES).map(([k, id]) => [id, () => dockPieceDesign(k)])) };
