/**
 * The docks' files (FEAT-200, PLAN3 HI): written by scripts/makeBuildingFiles.mjs.
 *
 *  - the quay (models/docks.js DOCKS_FILE): its bollards (stone, 0.4 m across, 0.7 m high: the mesh), and as R3 points
 *    (src/rig/rigLayout.js) what models/docks.js docksLayout reads: `bollard` (each one's foot), `mooring` (a hawser's
 *    shore end on its bollard and the point of the ship's frame it is made fast to: render/shipyardDrawing.js), `brow`
 *    (the brow's foot, in the berth's frame); its frames `quay` (the quay's top at the west end of its face, "$level"
 *    over the sea) and `berth` (a ship's midships along it, "$shipX");
 *  - the pieces that come and go with a ship (models/docks.js DOCK_PIECE_FILES): the spar (a 14 m mast lying along +x
 *    from its heel), the hand cart (its load, planks and canvas, drawn `when` the ctx says), the sheers (two spars
 *    13 m to their lashed head): each drawn part by part from its file (render/shipyardDrawing.js piece) as
 *    render/docks.js buildDockPiece made it (the generator), its body voxels of its material (models/villageHouseDesign.js
 *    storeParts: what follows it, drawn only).
 * The brow, a stage, the hull on the stocks and the hawsers stay parametric (buildDockPiece: their sizes the yard's).
 */
import { Building, standBuilding } from './buildingDesign.js';
import { partsDesign } from './villageHouseDesign.js';
import { buildDockPiece } from '../render/docks.js';
import { DOCKS_FILE, DOCK_PIECE_FILES } from './docks.js';

/** The quay's bollards along its face (x; z −0.55), and the frigate's hawsers (her frame's point, the bollard). */
const BOLLARDS = [2, 8, 14, 20, 31, 37, 43, 49];
const MOORINGS = [
  { ship: [19.6, 5.7, -3.5], bollard: 7 },
  { ship: [12, 5.9, -4.95], bollard: 4 },
  { ship: [-12, 5.9, -4.95], bollard: 3 },
  { ship: [-20.6, 6.2, -3.3], bollard: 0 },
];
/** The brow's foot in the berth's frame (a ship's midships on the quay's face, the quay's top). */
const BROW_FOOT = [3.9, 0, -3.9];

/** The quay's file: its bollards and its points (models/docks.js docksPoints reads them). */
export function docksQuayDesign() {
  const b = Building();
  b.part('Bollards', 'stone', [0.72, 0.7, 0.66], ['anchored', 'hidden']);
  for (const x of BOLLARDS) b.cylinder('Bollards', [x, 0, -0.55], [x, 0.7, -0.55], 0.2, 0.2, 12);
  const at = standBuilding(b);
  const o = at([0, 0, 0]);
  const points = {
    origin: { type: 'origin', at: o, note: 'the docks’ frame (models/docks.js): the west end of the quay’s face at the sea’s level' },
  };
  BOLLARDS.forEach((x, k) => (points[`bollard${k}`] = { type: 'bollard', frame: 'quay', at: [x, 0, -0.55], radius: 0.2, height: 0.7, note: 'a stone bollard’s foot on the quay (its voxels: models/docks.js)' }));
  MOORINGS.forEach((M, k) => (points[`mooring${k}`] = { type: 'mooring', frame: 'quay', at: [BOLLARDS[M.bollard], 0.45, -0.55], bollard: `bollard${M.bollard}`, ship: M.ship, note: 'a hawser’s shore end on its bollard; `ship`: the point of her frame it is made fast to' }));
  points.browFoot = { type: 'brow', frame: 'berth', at: BROW_FOOT, note: 'the brow’s foot on the quay (its head at her entry port: models/docks.js)' };
  return {
    b, kg: 8 * 200, hp: 400, zones: 1, name: 'Quay (the docks’ points)', tags: ['docks', 'quay', 'bollard', 'harbour'], category: 'Buildings',
    layout: {
      frames: {
        quay: { at: [o[0], '$level', o[2]], note: 'the quay’s top at the west end of its face ("$level": over the sea, models/docks.js level)' },
        berth: { parent: 'quay', at: ['$shipX', 0, 0], note: 'the berth: a ship’s midships along the quay’s face ("$shipX")' },
      },
      points,
    },
    notes: 'The docks’ quay as data (FEAT-200 HI): its eight stone bollards along the face (their stone the mesh), the frigate’s hawsers’ shore ends (`mooring`, with the point of her frame each is made fast to) and the brow’s foot (`brow`, in the berth’s frame), read by models/docks.js docksLayout for the quay’s level and the berth. The quay’s walls, the yard and its slip are the docks’ model’s (models/docks.js, render/docks.js).',
  };
}

/** The dock pieces' makers: its kind's params as the yard asks for it (the cart with its whole load: its ctx shows it). */
export const DOCK_PIECES = {
  spar: { params: { len: 14 }, name: 'Spar (a new mast, 14 m)', kg: 1400, tags: ['spar', 'mast', 'docks', 'timber'], what: 'a 14 m mast of pine with its bark, iron hoops and a sling, lying along +x from its heel (its origin)' },
  cart: { params: { load: { planks: true, canvas: true } }, name: 'Hand cart (the yard’s)', kg: 120, tags: ['cart', 'docks', 'wood'], what: 'the yard’s hand cart, its shafts along +x; its load (planks, a pitch kettle and oakum `when` planks; a roll of canvas `when` canvas) drawn as its ctx says' },
  sheers: { params: { h: 13 }, name: 'Sheer legs (a ship’s, 13 m)', kg: 900, tags: ['sheers', 'crane', 'docks', 'spar'], what: 'two spars from heels 2.3 m either side to a head lashed 13 m up, a tackle hanging from it (raised on a ship’s deck to sway up a mast)' },
};

/** A dock piece's file (spar, cart, sheers): render/docks.js buildDockPiece's parts stored part by part. */
export function dockPieceDesign(kind) {
  const D = DOCK_PIECES[kind];
  const B = buildDockPiece(kind, D.params).parts;
  return partsDesign(B, {
    kind: `docks:${kind}`, name: D.name, kg: D.kg, hp: 60, tags: D.tags, category: 'Buildings', generator: { model: 'dockPiece', params: { kind, ...D.params } },
    notes: `A piece of the shipyard’s (FEAT-200 HI): ${D.what}. Its file its source, drawn part by part by render/shipyardDrawing.js as render/docks.js buildDockPiece made it; its body voxels of its material, what follows it drawn only.`,
  });
}

export const DOCK_DESIGNS = { [DOCKS_FILE]: docksQuayDesign, ...Object.fromEntries(Object.entries(DOCK_PIECE_FILES).map(([k, id]) => [id, () => dockPieceDesign(k)])) };
