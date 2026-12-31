import { fileModel } from '../../../models/fileModel.js';
// (the chair's model file, public/library/models/chair.json: WP-MODELFILES5; made when first asked for, after the model files
// are read)
let CHAIR = null;
const chair = { build: (p, ctx) => (CHAIR ??= fileModel('chair')).build(p, ctx) };
import { deskGrid, bedRow, inner, GENERATOR_RUNS } from './plan.js';
import { placed } from '../../../files/furniturePieces.js';
import { simRandom } from '../../../sim/rng.js';
import { rng } from './layout.js';

/**
 * The furniture of the city's rooms (models/cityBuilding.js furnishes each room of a building
 * in full detail with it): compact models as primitives, of what burns as it should (wooden
 * frames, foam upholstery and mattresses, fabric, books on the shelves, paper in the offices,
 * plastic), set in a room by its kind:
 *
 *   living room  sofa, coffee table, armchair, bookshelves with books, a TV on its stand, a rug,
 *                a floor lamp, a dining table with chairs (a studio: its bed too)
 *   bedroom      a double bed, nightstands, a wardrobe with clothes, a rug
 *   kitchen      counters with a worktop, a stove, a fridge, a small table and chairs
 *   bathroom     a bath (or a shower), a basin, a toilet, towels
 *   office       desks in rows with office chairs, screens and paper; shelves of files
 *   meeting      a long table and chairs; classroom: pupils' desks, the teacher's, a blackboard
 *   shop         shelves of goods in rows, a counter by the street door
 *   ward / dorm  beds in a row (curtains between a ward's), lockers; cell: a bunk
 *   lobby, hall, utility, storage, garage, study: their few things
 *
 * Pieces stand against a wall where they keep the doorways clear (a small packer: each piece
 * tries the walls in its order, along each from the middle out, and goes where it overlaps
 * nothing placed and no door's way through), or free in the room (tables, desks in their grid,
 * beds in a ward's row). Chairs are the chair model's (library/models/chair.json). A piece's frame: x across its front,
 * z out from the wall it stands against (0 at the wall), y up from the floor; it faces +z.
 *
 * furnishRoom(room, { f, doors, rng, h, bodies }) -> { prims, seats, items: [{ kind, p }], furniture, ignite? }
 *
 * With bodies (PLAN2 K; models/cityBuilding.js in full detail, a building's inside), what can be
 * moved is a rigid body instead of voxels (sim/furniture.js; the catalogue files/furniturePieces.js):
 * the sofas, armchairs and chairs, the tables, beds and nightstands, the desks, the bookshelves (their
 * books a row a shelf: a body each), the TV on its stand, the lamps, the plants; furniture: their
 * specs, their seats and beds the bodies' (world.seats, world.beds). The fitted things stay voxels:
 * counters, stoves, fridges, baths, basins, toilets, wardrobes, shop shelves, lockers, bunks.
 */

// a quarter turn q of (x, z): q 1 turns +z to +x (as a piece against an x0 wall faces)
const rot = (q, x, z) => (q === 0 ? [x, z] : q === 1 ? [z, -x] : q === 2 ? [-x, -z] : [-z, x]);
/** A placement: turned by q quarter turns, then moved to (X, Z). */
const T = (q, X, Z) => ({ q: ((q % 4) + 4) % 4, X, Z });
const apply = (t, x, z) => {
  const [a, b] = rot(t.q, x, z);
  return [a + t.X, b + t.Z];
};
const compose = (outer, innerT) => {
  const [X, Z] = apply(outer, innerT.X, innerT.Z);
  return T(outer.q + innerT.q, X, Z);
};

/** A primitive of a piece in the room (y from the floor f). */
function place(p, t, f) {
  if (p.shape === 'box') {
    const [ax, az] = apply(t, p.min[0], p.min[2]);
    const [bx, bz] = apply(t, p.max[0], p.max[2]);
    return { ...p, min: [Math.min(ax, bx), p.min[1] + f, Math.min(az, bz)], max: [Math.max(ax, bx), p.max[1] + f, Math.max(az, bz)] };
  }
  if (p.a && p.b) {
    const a = apply(t, p.a[0], p.a[2]), b = apply(t, p.b[0], p.b[2]);
    return { ...p, a: [a[0], p.a[1] + f, a[1]], b: [b[0], p.b[1] + f, b[1]] };
  }
  if (p.c) {
    const c = apply(t, p.c[0], p.c[2]);
    return { ...p, c: [c[0], p.c[1] + f, c[1]] };
  }
  return p;
}

const box = (x0, y0, z0, x1, y1, z1, material, o = {}) => ({ shape: 'box', min: [x0, y0, z0], max: [x1, y1, z1], material, ...o });

/* ---------------- the pieces (each: { w, d, prims, seats?, tag? }) ---------------- */

const SOFAS = [[0.3, 0.42, 0.55], [0.45, 0.3, 0.25], [0.35, 0.4, 0.3], [0.55, 0.52, 0.48], [0.25, 0.25, 0.28]];
const RUGS = [[0.55, 0.2, 0.2], [0.3, 0.35, 0.5], [0.6, 0.5, 0.35], [0.35, 0.45, 0.35]];

const sofa = (col, w = 2.0) => ({
  w, d: 0.9, tag: 'sofa',
  prims: [
    box(-w / 2, 0, 0.05, w / 2, 0.12, 0.88, 'wood', { color: [0.3, 0.2, 0.12] }),
    box(-w / 2, 0.12, 0.05, w / 2, 0.44, 0.88, 'foam', { color: col, variation: 0.03 }),
    box(-w / 2, 0.12, 0.05, w / 2, 0.85, 0.3, 'foam', { color: col, variation: 0.03 }),
    box(-w / 2, 0.12, 0.05, -w / 2 + 0.18, 0.62, 0.88, 'foam', { color: col }),
    box(w / 2 - 0.18, 0.12, 0.05, w / 2, 0.62, 0.88, 'foam', { color: col }),
  ],
  seats: [-0.5, 0.5].map((x) => ({ p: [x, 0.46, 0.55], facing: [0, 0, 1] })),
  body: [{ kind: 'sofa', at: [0, 0, 0.47], o: { width: w, color: col, plaid: false } }],
});
const bookshelf = (w = 1.0, H = 1.9) => ({
  w, d: 0.35, tag: 'bookshelf',
  prims: [
    box(-w / 2, 0, 0, w / 2, H, 0.35, 'wood', { color: [0.42, 0.3, 0.2], density: 0.15 }),
    // the books on its shelves (bound paper, many colours)
    box(-w / 2 + 0.04, 0.1, 0.03, w / 2 - 0.04, H - 0.12, 0.3, 'books', { color: [0.55, 0.35, 0.25], variation: 0.35 }),
  ],
  body: [{ kind: 'bookshelf', at: [0, 0, 0.17], o: { width: w, height: H, rows: true } }],
});
const tv = () => ({
  w: 1.4, d: 0.45, tag: 'tv',
  prims: [
    box(-0.7, 0, 0, 0.7, 0.5, 0.45, 'wood', { color: [0.25, 0.22, 0.2] }),
    box(-0.55, 0.5, 0.15, 0.55, 1.15, 0.22, 'plastic', { color: [0.06, 0.06, 0.07] }),
  ],
  body: [{ kind: 'tvStand', at: [0, 0, 0.24], o: { width: 1.4 } }, { kind: 'tv', at: [0, 0.48, 0.26], o: { width: 1.1 } }],
});
const lamp = () => ({
  w: 0.45, d: 0.45, tag: 'lamp',
  prims: [
    { shape: 'cylinder', a: [0, 0, 0.22], b: [0, 1.5, 0.22], r: 0.03, material: 'steel', color: [0.3, 0.3, 0.3] },
    { shape: 'cylinder', a: [0, 1.4, 0.22], b: [0, 1.7, 0.22], r: 0.2, material: 'fabric', color: [0.92, 0.88, 0.75] },
  ],
  body: [{ kind: 'floorLamp', at: [0, 0, 0.23] }],
});
const armchair = () => chairPiece('armchair', 0.8);
const wardrobe = () => ({
  w: 1.2, d: 0.6, tag: 'wardrobe',
  prims: [
    box(-0.6, 0, 0, 0.6, 2.0, 0.6, 'wood', { color: [0.5, 0.36, 0.24], density: 0.15 }),
    box(-0.5, 0.8, 0.05, 0.5, 1.8, 0.5, 'fabric', { color: [0.5, 0.4, 0.45], variation: 0.3, density: 0.4 }),
  ],
});
const bed = (w, col) => ({
  w, d: 2.1, tag: 'bed',
  prims: [
    box(-w / 2, 0, 0.05, w / 2, 0.3, 2.1, 'wood', { density: 0.2, color: [0.45, 0.32, 0.2] }),
    box(-w / 2, 0, 0, w / 2, 0.9, 0.08, 'wood', { color: [0.45, 0.32, 0.2] }),
    box(-w / 2 + 0.05, 0.3, 0.1, w / 2 - 0.05, 0.52, 2.05, 'foam', { color: [0.9, 0.9, 0.88] }),
    box(-w / 2 + 0.05, 0.52, 0.6, w / 2 - 0.05, 0.6, 2.05, 'fabric', { color: col, density: 0.3 }),
    box(-w / 2 + 0.15, 0.52, 0.12, w / 2 - 0.15, 0.64, 0.5, 'fabric', { color: [0.95, 0.95, 0.93], density: 0.3 }),
  ],
  body: [{ kind: 'bed', at: [0, 0, 1.06], o: { width: w, duvet: col } }],
});
const hospitalBed = () => ({
  w: 1.0, d: 2.1, tag: 'bed',
  prims: [
    box(-0.5, 0.2, 0.05, 0.5, 0.5, 2.05, 'steel', { color: [0.85, 0.86, 0.88], density: 0.1 }),
    box(-0.45, 0.5, 0.1, 0.45, 0.65, 2.0, 'foam', { color: [0.92, 0.94, 0.95] }),
    box(-0.45, 0.65, 0.7, 0.45, 0.7, 2.0, 'fabric', { color: [0.75, 0.85, 0.9], density: 0.3 }),
    ...[-0.45, 0.45].flatMap((x) => [0.1, 2.0].map((z) => box(x - 0.03, 0, z - 0.03, x + 0.03, 0.2, z + 0.03, 'steel'))),
  ],
  body: [{ kind: 'bed', at: [0, 0, 1.06], o: { width: 1.0, color: [0.85, 0.86, 0.88], duvet: [0.75, 0.85, 0.9] } }],
});
const nightstand = () => ({
  w: 0.45, d: 0.4, tag: 'nightstand',
  prims: [box(-0.22, 0, 0, 0.22, 0.5, 0.4, 'wood', { color: [0.5, 0.36, 0.24], density: 0.3 }), box(-0.06, 0.5, 0.1, 0.06, 0.75, 0.22, 'fabric', { color: [0.95, 0.9, 0.7] })],
  body: [{ kind: 'nightstand', at: [0, 0, 0.21] }, { kind: 'tableLamp', at: [0, 0.5, 0.18], o: { color: [0.85, 0.8, 0.7] } }],
});
const desk = (w = 1.2, d = 0.6, office = false) => ({
  w, d, tag: 'desk',
  body: [{ kind: 'desk', at: [0, 0, d / 2], o: { width: w, depth: d, color: office ? [0.75, 0.72, 0.66] : [0.55, 0.4, 0.26] } }],
  prims: [
    box(-w / 2, 0.71, 0, w / 2, 0.75, d, 'wood', { color: office ? [0.75, 0.72, 0.66] : [0.55, 0.4, 0.26] }),
    ...[-1, 1].map((s) => box(s * (w / 2 - 0.05) - 0.03, 0, 0.05, s * (w / 2 - 0.05) + 0.03, 0.71, d - 0.05, office ? 'steel' : 'wood', { color: [0.3, 0.3, 0.32] })),
    ...(office
      ? [box(-0.25, 0.75, 0.05, 0.25, 1.1, 0.1, 'plastic', { color: [0.08, 0.08, 0.09] }), box(0.3, 0.75, 0.2, 0.55, 0.85, 0.5, 'paper', { color: [0.95, 0.95, 0.92] })]
      : [box(-0.4, 0.75, 0.1, -0.1, 0.8, 0.4, 'paper', { color: [0.95, 0.95, 0.9] })]),
  ],
});
const counter = (w) => ({
  w, d: 0.62, tag: 'counter',
  prims: [box(-w / 2, 0, 0, w / 2, 0.86, 0.6, 'wood', { color: [0.82, 0.8, 0.76], density: 0.3 }), box(-w / 2, 0.86, 0, w / 2, 0.9, 0.62, 'stone', { color: [0.3, 0.3, 0.32] })],
});
const stove = () => ({
  w: 0.6, d: 0.62, tag: 'stove',
  prims: [box(-0.3, 0, 0, 0.3, 0.9, 0.6, 'steel', { color: [0.85, 0.85, 0.86], density: 0.15 }), box(-0.25, 0.9, 0.1, 0.25, 0.92, 0.55, 'steel', { color: [0.1, 0.1, 0.1] })],
});
const fridge = () => ({
  w: 0.62, d: 0.66, tag: 'fridge',
  prims: [box(-0.31, 0, 0, 0.31, 1.8, 0.64, 'steel', { color: [0.92, 0.92, 0.93], density: 0.1 }), box(-0.27, 0.1, 0.04, 0.27, 1.7, 0.58, 'plastic', { color: [0.95, 0.95, 0.95], density: 0.1 })],
});
const bath = () => ({
  w: 1.7, d: 0.75, tag: 'bath',
  prims: [box(-0.85, 0, 0, 0.85, 0.55, 0.75, 'ceramic', { color: [0.95, 0.95, 0.94] }), box(-0.75, 0.15, 0.08, 0.75, 0.56, 0.67, null, { mode: 'carve' })],
});
const shower = () => ({
  w: 0.9, d: 0.9, tag: 'shower',
  prims: [box(-0.45, 0, 0, 0.45, 0.08, 0.9, 'ceramic', { color: [0.95, 0.95, 0.94] }), box(-0.45, 0.08, 0.86, 0.45, 2.0, 0.9, 'glass', { density: 0.05 })],
});
const basin = () => ({
  w: 0.55, d: 0.45, tag: 'basin',
  prims: [box(-0.27, 0.7, 0, 0.27, 0.85, 0.45, 'ceramic', { color: [0.96, 0.96, 0.95] }), box(-0.06, 0, 0.05, 0.06, 0.7, 0.15, 'ceramic', { color: [0.96, 0.96, 0.95] }), box(-0.3, 1.1, 0, 0.3, 1.7, 0.03, 'glass', { color: [0.8, 0.85, 0.9], density: 0.05 })],
});
const toilet = () => ({
  w: 0.42, d: 0.7, tag: 'toilet',
  prims: [box(-0.2, 0, 0.2, 0.2, 0.42, 0.7, 'ceramic', { color: [0.97, 0.97, 0.96] }), box(-0.2, 0.42, 0, 0.2, 0.8, 0.18, 'ceramic', { color: [0.97, 0.97, 0.96] })],
});
const towel = () => ({ w: 0.6, d: 0.08, tag: 'towel', prims: [box(-0.3, 0.9, 0, 0.3, 1.5, 0.06, 'fabric', { color: [0.85, 0.9, 0.95], density: 0.3 })] });
const shelf = (w, goods, col) => ({
  w, d: 0.5, tag: 'shelf',
  prims: [box(-w / 2, 0, 0, w / 2, 1.9, 0.5, 'steel', { color: [0.7, 0.7, 0.72], density: 0.08 }), box(-w / 2 + 0.03, 0.12, 0.04, w / 2 - 0.03, 1.8, 0.46, goods, { color: col, variation: 0.35, density: 0.5 })],
});
const lockers = (w) => ({ w, d: 0.5, tag: 'lockers', prims: [box(-w / 2, 0, 0, w / 2, 1.9, 0.5, 'steel', { color: [0.45, 0.5, 0.58], density: 0.08 }), box(-w / 2 + 0.05, 0.5, 0.05, w / 2 - 0.05, 1.7, 0.45, 'fabric', { color: [0.6, 0.3, 0.2], variation: 0.3, density: 0.3 })] });
const blackboard = (w) => ({ w, d: 0.06, tag: 'blackboard', prims: [box(-w / 2, 0.9, 0, w / 2, 2.1, 0.05, 'wood', { color: [0.12, 0.2, 0.15] })] });
const mailboxes = () => ({ w: 1.2, d: 0.3, tag: 'mailboxes', prims: [box(-0.6, 0.9, 0, 0.6, 1.6, 0.3, 'steel', { color: [0.55, 0.57, 0.6], density: 0.1 })] });
const bench = (w = 1.4) => ({ w, d: 0.45, tag: 'bench', prims: [box(-w / 2, 0.42, 0, w / 2, 0.47, 0.45, 'wood', { color: [0.5, 0.35, 0.2] }), ...[-1, 1].map((s) => box(s * (w / 2 - 0.08) - 0.03, 0, 0.05, s * (w / 2 - 0.08) + 0.03, 0.42, 0.4, 'steel'))], seats: [{ p: [0, 0.48, 0.25], facing: [0, 0, 1] }] });
const plant = () => ({ w: 0.5, d: 0.5, tag: 'plant', prims: [{ shape: 'cylinder', a: [0, 0, 0.25], b: [0, 0.4, 0.25], r: 0.18, material: 'ceramic', color: [0.6, 0.35, 0.25] }, { shape: 'sphere', c: [0, 0.85, 0.25], r: 0.3, material: 'leaves', color: [0.25, 0.45, 0.2], fill: 0.7 }], body: [{ kind: 'plant', at: [0, 0, 0.25] }] });
const washer = () => ({ w: 0.6, d: 0.62, tag: 'washer', prims: [box(-0.3, 0, 0, 0.3, 0.85, 0.6, 'steel', { color: [0.94, 0.94, 0.95], density: 0.12 })] });
const coatRack = () => ({ w: 0.9, d: 0.3, tag: 'coats', prims: [box(-0.45, 1.0, 0.02, 0.45, 1.7, 0.28, 'fabric', { color: [0.35, 0.3, 0.3], variation: 0.3, density: 0.3 }), box(-0.45, 0, 0, 0.45, 0.45, 0.3, 'wood', { color: [0.5, 0.4, 0.3] })] });
const hoseRack = (w) => ({ w, d: 0.4, tag: 'hoses', prims: [box(-w / 2, 0, 0, w / 2, 1.8, 0.4, 'steel', { color: [0.6, 0.15, 0.12], density: 0.08 }), box(-w / 2 + 0.05, 0.4, 0.05, w / 2 - 0.05, 1.6, 0.35, 'rubber', { color: [0.75, 0.7, 0.6], density: 0.4 })] });
const bunk = () => ({ w: 0.9, d: 2.0, tag: 'bed', prims: [box(-0.45, 0, 0, 0.45, 0.45, 2.0, 'concrete', { color: [0.6, 0.6, 0.6] }), box(-0.4, 0.45, 0.05, 0.4, 0.55, 1.95, 'foam', { color: [0.5, 0.55, 0.6] })] });

const rugPiece = (sx, sz, col) => ({ w: sx, d: sz, tag: 'rug', prims: [box(-sx / 2, 0, 0, sx / 2, 0.02, sz, 'fabric', { color: col, density: 0.3 })] });
const coffeeTable = () => ({ w: 1.0, d: 0.55, tag: 'coffeeTable', body: [{ kind: 'coffeeTable', at: [0, 0, 0.275] }], prims: [box(-0.5, 0.38, 0, 0.5, 0.42, 0.55, 'wood', { color: [0.4, 0.28, 0.18] }), ...[-0.44, 0.44].flatMap((x) => [0.05, 0.5].map((z) => box(x - 0.025, 0, z - 0.025, x + 0.025, 0.38, z + 0.025, 'wood')))] });
const wardCurtain = () => ({ w: 0.05, d: 2.2, tag: 'curtain', prims: [box(-0.02, 0.2, 0, 0.02, 2.0, 2.2, 'fabric', { color: [0.6, 0.75, 0.8], density: 0.2 })] });
const tablePiece = (w, d, col) => ({
  w, d, tag: 'table',
  body: [{ kind: 'diningTable', at: [0, 0, d / 2], o: { width: w, depth: d, color: col } }],
  prims: [
    box(-w / 2, 0.72, 0, w / 2, 0.76, d, 'wood', { color: col }),
    ...[-1, 1].flatMap((sx) => [0.06, d - 0.06].map((z) => box(sx * (w / 2 - 0.06) - 0.03, 0, z - 0.03, sx * (w / 2 - 0.06) + 0.03, 0.72, z + 0.03, 'wood', { color: col }))),
  ],
});

/** A chair of the chair model as a piece (turned to face +z, out from the wall). */
function chairPiece(kind, w = 0.5) {
  const built = chair.build({ kind, color: '' });
  const t = T(2, 0, 0.28);
  return {
    w, d: 0.6, tag: 'chair',
    body: [{ kind: 'chair', at: [0, 0, kind === 'armchair' ? 0.42 : 0.3], o: { kind } }],
    prims: built.prims.map((p) => place(p, t, 0)),
    seats: built.seats.map((s) => {
      const [x, z] = apply(t, s.p[0], s.p[2]);
      return { p: [x, s.p[1], z], facing: [0, 0, 1] };
    }),
  };
}

/* ---------------- the pieces by name: what a room's furniture is as data ---------------- */

/** The pieces a room's furniture is made of, by name (a placement's `make`: [name, …its arguments]). */
const PIECES = { sofa, bookshelf, tv, lamp, armchair, wardrobe, bed, hospitalBed, nightstand, desk, counter, stove, fridge, bath, shower, basin, toilet, towel, shelf, lockers, blackboard, mailboxes, bench, plant, washer, coatRack, hoseRack, bunk, chairPiece, rugPiece, coffeeTable, wardCurtain, tablePiece };
const r4 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : Array.isArray(v) ? v.map(r4) : v);
/** A piece by its name and its arguments (its numbers to 0.1 mm: what a file keeps is what was placed). */
function mk(name, ...args) {
  const a = r4(args);
  return { ...PIECES[name](...a), make: [name, ...a] };
}

/* ---------------- the packer ---------------- */

class Room {
  constructor(rect, f, doors, bodies = false) {
    this.bodies = bodies;
    this.furniture = [];
    this.r = rect; // inside its walls
    this.f = f;
    this.taken = [];
    // each door's way through (its width and a bit, most of a metre into the room), and a way
    // from each door to the next kept clear: an L along the walls (of its two corners the one
    // farther from the room's middle), so the doors stay joined and the middle is left to furnish
    const [x0, z0, x1, z1] = rect;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, lane = 0.4;
    const inside = [];
    for (const d of doors) {
      const half = d.w / 2 + 0.1;
      const [px, pz] = d.p;
      this.taken.push(d.axis === 'x' ? [px - half, pz - 0.9, px + half, pz + 0.9] : [px - 0.9, pz - half, px + 0.9, pz + half]);
      inside.push([Math.min(x1 - lane, Math.max(x0 + lane, px)), Math.min(z1 - lane, Math.max(z0 + lane, pz))]);
    }
    const seg = (a, b) => this.taken.push([Math.min(a[0], b[0]) - lane, Math.min(a[1], b[1]) - lane, Math.max(a[0], b[0]) + lane, Math.max(a[1], b[1]) + lane]);
    for (let k = 1; k < inside.length; k++) {
      const a = inside[k - 1], b = inside[k];
      const c1 = [a[0], b[1]], c2 = [b[0], a[1]];
      const far = Math.hypot(c1[0] - cx, c1[1] - cz) >= Math.hypot(c2[0] - cx, c2[1] - cz) ? c1 : c2;
      seg(a, far);
      seg(far, b);
    }
    this.prims = [];
    this.seats = [];
    this.items = [];
    this.placed = [];
  }
  free(a) {
    const [x0, z0, x1, z1] = this.r, e = 0.01;
    if (a[0] < x0 - e || a[1] < z0 - e || a[2] > x1 + e || a[3] > z1 + e) return false;
    return !this.taken.some((b) => a[0] < b[2] - e && a[2] > b[0] + e && a[1] < b[3] - e && a[3] > b[1] + e);
  }
  /** The footprint of a piece at a placement. */
  foot(pc, t) {
    const [ax, az] = apply(t, -pc.w / 2, 0);
    const [bx, bz] = apply(t, pc.w / 2, pc.d);
    return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
  }
  put(pc, t, { force = false, solid = true } = {}) {
    // (its place to 0.1 mm: a placement kept in a file is the one made)
    t = T(t.q, r4(t.X), r4(t.Z));
    const a = this.foot(pc, t);
    if (!force && !this.free(a)) return null;
    if (solid) this.taken.push(a);
    if (pc.make) this.placed.push([pc.make, t.q, t.X, t.Z]);
    if (this.bodies && pc.body) {
      // (as bodies: each where its frame is in the room, turned with the piece; its seats the body's)
      for (const b of pc.body) {
        const [x, z] = apply(t, b.at[0], b.at[2]);
        this.furniture.push(...placed(b.kind, [x, this.f + (b.at[1] ?? 0), z], (t.q * Math.PI) / 2 + (b.yaw ?? 0), b.o ?? {}));
      }
      const [cx, cz] = apply(t, 0, pc.d / 2);
      this.items.push({ kind: pc.tag, p: [cx, this.f, cz], body: true });
      return t;
    }
    for (const p of pc.prims) this.prims.push(place(p, t, this.f));
    for (const s of pc.seats ?? []) {
      const [x, z] = apply(t, s.p[0], s.p[2]);
      const [fx, fz] = rot(t.q, s.facing[0], s.facing[2]);
      this.seats.push({ p: [x, s.p[1] + this.f, z], facing: [fx, 0, fz] });
    }
    const [cx, cz] = apply(t, 0, pc.d / 2);
    this.items.push({ kind: pc.tag, p: [cx, this.f, cz] });
    return t;
  }
  /** Placements along a wall ('x0' | 'x1' | 'z0' | 'z1'): from the middle out, every 0.3 m. */
  *along(side, w) {
    const [x0, z0, x1, z1] = this.r;
    const alongX = side === 'z0' || side === 'z1';
    const lo = (alongX ? x0 : z0) + w / 2, hi = (alongX ? x1 : z1) - w / 2;
    if (hi < lo - 1e-6) return;
    const mid = (lo + hi) / 2;
    const ss = [mid];
    for (let k = 1; mid - k * 0.3 >= lo - 1e-6 || mid + k * 0.3 <= hi + 1e-6; k++) {
      if (mid + k * 0.3 <= hi + 1e-6) ss.push(mid + k * 0.3);
      if (mid - k * 0.3 >= lo - 1e-6) ss.push(mid - k * 0.3);
    }
    ss.push(lo, hi);
    for (const s of ss) yield side === 'z0' ? T(0, s, z0) : side === 'z1' ? T(2, s, z1) : side === 'x0' ? T(1, x0, s) : T(3, x1, s);
  }
  /** Against the first wall (in `walls` order) where it fits. */
  wall(pc, walls = ['z0', 'x1', 'z1', 'x0']) {
    for (const side of walls) for (const t of this.along(side, pc.w)) if (this.put(pc, t)) return t;
    return null;
  }
}

/** The walls of a room in order: the inner ones (no windows) first, `pref` first of all. */
function wallOrder(room, pref) {
  const all = ['z0', 'x1', 'z1', 'x0'];
  const ins = all.filter((s) => !room.outer.includes(s));
  const out = all.filter((s) => room.outer.includes(s));
  const order = [...ins, ...out];
  return pref ? [...pref.filter((s) => order.includes(s)), ...order.filter((s) => !pref.includes(s))] : order;
}

/** A table with chairs round it, free in the room near (cx, cz) (its long side along x, or z when turned). */
function tableSet(R, cx, cz, w, d, n, col, kind = 'wooden') {
  const turned = R.r[2] - R.r[0] < R.r[3] - R.r[1];
  const table = mk('tablePiece', w, d, col);
  const tt = turned ? T(1, cx - d / 2, cz) : T(0, cx, cz - d / 2);
  // (with the chairs' room round it: the whole set must be free)
  const foot = R.foot({ w: w + 1.2, d: d + 1.2 }, turned ? T(1, cx - d / 2 - 0.6, cz) : T(0, cx, cz - d / 2 - 0.6));
  if (!R.free(foot)) return false;
  R.put(table, tt, { force: true, solid: false });
  const per = Math.max(1, Math.min(Math.floor(n / 2), Math.floor(w / 0.6)));
  for (let k = 0; k < per; k++) {
    const x = -w / 2 + (w * (k + 0.5)) / per;
    // (a chair either side, facing the table: one turned to face -z)
    R.put(mk('chairPiece', kind), compose(tt, T(0, x, -0.65)), { force: true, solid: false });
    R.put(mk('chairPiece', kind), compose(tt, T(2, x, d + 0.65)), { force: true, solid: false });
  }
  R.taken.push(foot);
  return true;
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];

/**
 * The furniture of one room. room: a floor plan's room (src/world/gen/city/plan.js: rect, kind, outer, beds,
 * desks); f: its floor's height; doors: the doors in its walls (plan doors); rng: a random source
 * (its unit's: one style a flat).
 */
export function furnishRoom(room, { f = 0, doors = [], rng = simRandom, bodies = false } = {}) {
  GENERATOR_RUNS.rooms++;
  const rect = inner(room.rect, 0.12);
  const R = new Room(rect, f, doors, bodies);
  const [x0, z0, x1, z1] = rect;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const w = x1 - x0, d = z1 - z0;
  const order = wallOrder(room);
  let ignite = null;
  const rug = (sx, sz) => R.put(mk('rugPiece', sx, sz, pick(rng, RUGS)), T(0, cx, cz - sz / 2), { force: true, solid: false });
  switch (room.kind) {
    case 'living': {
      if (room.beds) R.wall(mk('bed', 1.4, pick(rng, RUGS)), order);
      const s = R.wall(mk('sofa', pick(rng, SOFAS), Math.min(2.0, Math.max(1.4, w - 1.2))), order);
      if (s) {
        // the coffee table in front of it, the rug under that, the TV across the room from it
        R.put(mk('coffeeTable'), compose(s, T(0, 0, 1.1)), { solid: true });
        ignite = { p: [...applyY(s, 0, 0.46 + f, 0.5)], radius: 0.35, materials: ['foam', 'fabric'], power: 8000 };
      }
      R.wall(mk('tv'), order.slice().reverse());
      R.wall(mk('bookshelf', 1.0), order);
      R.wall(mk('bookshelf', 0.8), order);
      R.wall(mk('armchair'), order);
      R.wall(mk('lamp'), order);
      if (w * d > 16) tableSet(R, cx + (w > d ? w * 0.22 : 0), cz + (w > d ? 0 : d * 0.22), 1.2, 0.8, 4, [0.5, 0.36, 0.22]);
      rug(Math.min(2, w - 1.2), Math.min(1.4, d - 1.4));
      break;
    }
    case 'bedroom': {
      const b = R.wall(mk('bed', Math.min(1.6, w - 1.1), pick(rng, RUGS)), order) ?? R.put(mk('bed', 1.4, pick(rng, RUGS)), T(0, cx, z0), { force: true });
      if (b) {
        R.put(mk('nightstand'), compose(b, T(0, 1.05, 0)));
        R.put(mk('nightstand'), compose(b, T(0, -1.05, 0)));
      }
      R.wall(mk('wardrobe'), order);
      R.wall(mk('desk', 1.0, 0.5), order);
      rug(Math.min(1.6, w - 1.2), 0.9);
      break;
    }
    case 'study':
      R.wall(mk('desk', 1.4, 0.7), order);
      R.wall(mk('bookshelf', 1.0), order);
      R.wall(mk('bookshelf', 1.0), order);
      R.wall(mk('chairPiece', 'armchair', 0.8), order);
      break;
    case 'kitchen': {
      const L = Math.min(2.4, Math.max(w, d) - 0.9);
      const side = w >= d ? wallOrder(room, ['z0', 'z1']) : wallOrder(room, ['x0', 'x1']);
      R.wall(mk('fridge'), side);
      R.wall(mk('counter', Math.max(0.6, L - 1.4)), side);
      R.wall(mk('stove'), side);
      R.wall(mk('counter', 0.6), side);
      if (w * d > 7.5) tableSet(R, cx, cz, 0.8, 0.7, 2, [0.85, 0.82, 0.75]);
      break;
    }
    case 'bathroom':
      if (Math.max(w, d) >= 1.8 && Math.min(w, d) >= 1.4) R.wall(mk('bath'), order) ?? R.wall(mk('shower'), order);
      else R.wall(mk('shower'), order);
      R.wall(mk('basin'), order);
      R.wall(mk('toilet'), order);
      R.wall(mk('towel'), order);
      break;
    case 'office':
    case 'classroom': {
      const office = room.kind === 'office';
      const grid = deskGrid(room.rect.map((v, k) => v + (k < 2 ? 0.1 : -0.1)), office ? {} : { pitchX: 1.6, pitchZ: 1.6, max: 30 });
      for (const [x, z] of grid) {
        // (the desk's far side at -z, its chair at +z facing it)
        const dd = office ? 0.7 : 0.55;
        const t = T(0, x, z - dd / 2);
        R.put(mk('desk', office ? 1.4 : 1.2, dd, office), t, { force: true, solid: false });
        R.put(mk('chairPiece', office ? 'office' : 'wooden'), compose(t, T(2, 0, dd + 0.65)), { force: true, solid: false });
      }
      R.taken.push([x0 + 1.1, z0 + 1.1, x1 - 1.1, z1 - 1.1]);
      if (office) {
        for (let k = 0; k < 3; k++) R.wall(mk('shelf', 1.2, 'paper', [0.85, 0.8, 0.6]), order);
        R.wall(mk('plant'), order);
      } else {
        R.wall(mk('blackboard', Math.min(3, w - 1)), wallOrder(room, ['x0', 'x1']));
        R.wall(mk('desk', 1.4, 0.7), order);
        R.wall(mk('bookshelf', 1.2), order);
      }
      break;
    }
    case 'meeting':
      tableSet(R, cx, cz, Math.min(2.4, Math.max(w, d) - 1.8), 1.0, 8, [0.4, 0.3, 0.22], 'office');
      R.wall(mk('shelf', 1.2, 'paper', [0.9, 0.88, 0.8]), order);
      break;
    case 'shop': {
      // a counter by the street door, rows of shelves through the room
      R.wall(mk('counter', 1.8), wallOrder(room, ['x1', 'x0']));
      const goods = pick(rng, [['paper', [0.8, 0.6, 0.4]], ['plastic', [0.7, 0.3, 0.3]], ['fabric', [0.4, 0.4, 0.6]], ['books', [0.5, 0.35, 0.3]]]);
      for (let x = x0 + 1.4; x + 0.6 < x1 - 1.0; x += 2.2) R.put(mk('shelf', Math.min(4, d - 2.6), goods[0], goods[1]), T(1, x, cz));
      for (const s of order) R.wall(mk('shelf', 1.5, goods[0], goods[1]), [s]);
      break;
    }
    case 'ward':
    case 'dorm': {
      const ward = room.kind === 'ward';
      for (const b of bedRow(room.rect.map((v, k) => v + (k < 2 ? 0.1 : -0.1)), ward ? 4 : 8, room.bedWall)) {
        const t = b.wall === 'z0' ? T(0, b.s, z0) : b.wall === 'z1' ? T(2, b.s, z1) : b.wall === 'x0' ? T(1, x0, b.s) : T(3, x1, b.s);
        R.put(ward ? mk('hospitalBed') : mk('bed', 0.9, [0.4, 0.4, 0.5]), t, { force: true });
        if (ward) R.put(mk('wardCurtain'), compose(t, T(0, 0.67, 0)), { force: true, solid: false });
      }
      R.wall(ward ? mk('shelf', 1.0, 'plastic', [0.9, 0.9, 0.95]) : mk('lockers', 2.0), order.slice().reverse());
      break;
    }
    case 'cell':
      R.wall(mk('bunk'), order);
      R.wall(mk('toilet'), order);
      break;
    case 'lobby':
      R.wall(mk('mailboxes'), order);
      R.wall(mk('bench'), order);
      R.wall(mk('plant'), order);
      break;
    case 'hall':
      R.wall(mk('coatRack'), order);
      break;
    case 'utility':
      R.wall(mk('washer'), order);
      R.wall(mk('shelf', 1.0, 'paper', [0.8, 0.7, 0.5]), order);
      break;
    case 'storage':
      for (const s of order) R.wall(mk('shelf', Math.min(2, Math.max(w, d) - 0.6), 'paper', [0.75, 0.6, 0.4]), [s]);
      break;
    case 'garage':
      for (const s of order) R.wall(mk('hoseRack', 2.0), [s]);
      R.wall(mk('lockers', 3.0), order);
      break;
    default:
      break;
  }
  return { prims: R.prims, seats: R.seats, items: R.items, furniture: R.furniture, ignite, placed: R.placed };
}

/**
 * A room's furniture from its placements as a file keeps them (furnishRoom's `placed`: [[[name, …args], q, X, Z], …],
 * each in the room's frame on its floor): the same pieces where they were put, no packing. f: its floor's height.
 */
export function furnishFrom(placed, { f = 0, bodies = false } = {}) {
  const R = new Room([-Infinity, -Infinity, Infinity, Infinity], f, [], bodies);
  for (const [make, q, X, Z] of placed ?? []) {
    if (!PIECES[make[0]]) continue;
    R.put(mk(...make), T(q, X, Z), { force: true, solid: false });
  }
  return { prims: R.prims, seats: R.seats, items: R.items, furniture: R.furniture };
}

/**
 * The furniture of a building's rooms as data (tools/authoring/makeCity.mjs writes it into a scene's building: its
 * `furniture` param): { rooms: { <room id>: placements }, ignite?: [room id, x, y, z] (y from its floor) }. P: its plan
 * (src/world/gen/city/plan.js, its file's), seed: the building's (one style a unit), floors: [lo, hi) of them.
 */
export function furnishData(P, seed, [lo, hi] = [0, P.floors]) {
  const rooms = {};
  let ignite;
  for (const L of P.levels) {
    if (L.floor < lo || L.floor >= hi) continue;
    for (const r of L.rooms) {
      const doors = L.doors.filter((d) => d.a === r.id || d.b === r.id);
      const fr = furnishRoom(r, { f: 0, doors, rng: roomRng(seed, r), bodies: true });
      if (fr.placed.length) rooms[r.id] = fr.placed;
      if (fr.ignite && !ignite) ignite = [r.id, ...fr.ignite.p];
    }
  }
  return { rooms, ...(ignite ? { ignite } : {}) };
}

/** A room's random source: its unit's (one style a flat), by the building's seed. */
export function roomRng(seed, r) {
  const k = r.unit ?? r.id;
  let x = 7;
  for (let i = 0; i < k.length; i++) x = (x * 31 + k.charCodeAt(i)) >>> 0;
  return rng(seed * 131 + (x % 100003));
}

/** A point of a piece's frame (x, z) at height y, in the room. */
function applyY(t, x, y, z) {
  const [a, b] = apply(t, x, z);
  return [a, y, b];
}
