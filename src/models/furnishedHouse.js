import { placed } from './furniturePieces.js';

/**
 * A furnished two-storey house (PLAN2 K): brick walls, a concrete slab, a wooden first floor, a
 * flat roof; downstairs the living room (a sofa against the back wall, an armchair, a coffee
 * table with a vase and a bowl on it, the TV on its stand, two bookshelves of books, a floor lamp,
 * a side table with a table lamp, plants, a rug) and through an arch the kitchen (counters with a
 * stone worktop, a stove, a fridge as voxels; on them pots, a kettle, plates, glasses, a mug; a
 * dining table with four chairs, plates and glasses on it), the hall with the front door and a
 * straight stair of sixteen steps up; upstairs the bedroom (a double bed, nightstands with lamps,
 * a wardrobe, an armchair, a plant, a rug) and the landing's study (a desk, an office chair, a
 * bookshelf, a floor lamp). Windows in every outer wall.
 *
 * The house is voxels (it burns and falls as voxels do); everything in it that can be moved is a
 * rigid body (models/furniturePieces.js, sim/furniture.js): ~150 of them, the books one by one.
 * Its frame: the middle of the house on the ground, the front (the door) at +z, x along it.
 */
const HX = 5, HZ = 4, WT = 0.3, ST = 2.8, IW = 0.15;

export default {
  label: 'Furnished house (two floors; the furniture as bodies)',
  params: {
    furnished: { value: true, label: 'Furnished' },
    books: { value: true, label: 'Books on the shelves' },
    lamps: { value: true, label: 'Lamps on' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed (the books)' },
  },
  build(p, { h }) {
    const thin = (m) => Math.min(1, Math.max(0.004, m / h));
    const f0 = 0.1, f1 = ST + 0.2;
    const ix = HX - WT, iz = HZ - WT;
    const B = (x0, y0, z0, x1, y1, z1, o) => ({ shape: 'box', min: [x0, y0, z0], max: [x1, y1, z1], ...o });
    const carve = (x0, y0, z0, x1, y1, z1) => B(x0, y0, z0, x1, y1, z1, { mode: 'carve' });
    const brick = { material: 'brick', color: [0.62, 0.34, 0.26] };
    const plaster = { material: 'plaster', color: [0.92, 0.9, 0.86] };
    const prims = [
      B(-HX, 0, -HZ, HX, f0, HZ, { material: 'concrete', color: [0.6, 0.58, 0.55] }),
      B(-HX, f0, -HZ, HX, 2 * ST + 0.2, HZ, brick),
      carve(-ix, f0, -iz, ix, ST, iz),
      carve(-ix, f1, -iz, ix, 2 * ST + 0.2, iz),
      // the first floor (boards on joists), the stairwell through it; the flat roof
      B(-ix, ST, -iz, ix, f1, iz, { material: 'wood', color: [0.62, 0.45, 0.3], density: thin(0.03) }),
      carve(1.4, ST - 0.01, 2.4, ix, f1 + 0.01, iz),
      B(-HX - 0.1, 2 * ST + 0.2, -HZ - 0.1, HX + 0.1, 2 * ST + 0.4, HZ + 0.1, { material: 'concrete', color: [0.45, 0.45, 0.47] }),
      // the walls inside: living room | kitchen and hall downstairs (a door to the hall, an arch to
      // the kitchen), the kitchen | the hall (a door); bedroom | landing upstairs (a door)
      B(0.5, f0, -iz, 0.5 + IW, ST, iz, plaster),
      carve(0.49, f0, 1.6, 0.66 + IW, f0 + 2.1, 2.3),
      carve(0.49, f0, -1.7, 0.66 + IW, f0 + 2.3, -0.3),
      B(0.5 + IW, f0, 1.0, ix, ST, 1.0 + IW, plaster),
      carve(3.4, f0, 0.99, 4.3, f0 + 2.1, 1.01 + IW),
      B(0.5, f1, -iz, 0.5 + IW, 2 * ST + 0.2, iz, plaster),
      carve(0.49, f1, 1.5, 0.66 + IW, f1 + 2.1, 2.3),
    ];
    // the stair: sixteen risers of 18 cm up the hall along x, the top step at the first floor; a rail round the well
    const n = 16, rise = (f1 - f0) / n;
    for (let k = 0; k < n; k++) prims.push(B(1.4 + k * 0.2, f0, 2.4, k === n - 1 ? ix : 1.6 + k * 0.2, f0 + (k + 1) * rise, iz, { material: 'wood', color: [0.5, 0.34, 0.2] }));
    prims.push(B(1.4, f1, 2.3, 4.2, f1 + 1.0, 2.38, { material: 'wood', color: [0.4, 0.27, 0.16], density: thin(0.04) }));
    // windows: a hole through the wall, a pane of glass in its middle
    const win = (axis, u, side, y0, w = 1.2) => {
      const a = y0 + 0.9, b = y0 + 2.1;
      const n0 = side * (axis === 'z' ? HZ : HX), n1 = side * ((axis === 'z' ? HZ : HX) - WT);
      const [lo, hi] = [Math.min(n0, n1) - 0.01, Math.max(n0, n1) + 0.01];
      const mid = (n0 + n1) / 2;
      const bx = (u0, u1, v0, v1, w0, w1, o) => (axis === 'z' ? B(u0, v0, w0, u1, v1, w1, o) : B(w0, v0, u0, w1, v1, u1, o));
      prims.push(bx(u - w / 2, u + w / 2, a, b, lo, hi, { mode: 'carve' }), bx(u - w / 2, u + w / 2, a, b, mid - h / 2, mid + h / 2, { material: 'glass', density: thin(0.006) }));
      prims.push(bx(u - w / 2, u + w / 2, a - 0.05, a, lo, hi, { material: 'stone', color: [0.75, 0.74, 0.7] }));
    };
    for (const y of [f0, f1]) {
      win('z', -3.9, 1, y);
      win('z', -0.5, 1, y);
      win('z', -2.4, -1, y);
      win('z', 2.6, -1, y);
      win('x', 0, -1, y);
      win('x', -1.6, 1, y);
    }
    win('z', 3.4, 1, f1);
    // the front door (open) into the hall
    prims.push(carve(0.85, f0, iz - 0.01, 1.75, f0 + 2.1, HZ + 0.01));
    // the kitchen's fitted units (voxels: they stay): counters with a stone top, a stove, a fridge
    prims.push(
      B(0.8, f0, -iz, 3.4, f0 + 0.86, -iz + 0.6, { material: 'wood', color: [0.85, 0.83, 0.78], density: 0.3 }),
      B(0.8, f0 + 0.86, -iz, 3.4, f0 + 0.9, -iz + 0.62, { material: 'stone', color: [0.25, 0.25, 0.27] }),
      B(3.4, f0, -iz, 4.0, f0 + 0.9, -iz + 0.6, { material: 'steel', color: [0.85, 0.85, 0.86], density: 0.15 }),
      B(4.05, f0, -iz, ix, f0 + 1.8, -iz + 0.64, { material: 'steel', color: [0.93, 0.93, 0.94], density: 0.1 }),
    );
    // the rooms' finishes (drawn over the voxels, their materials as they are: models/voxelizer.js
    // mode 'finish'): the brick's inner face plastered, the ceilings plaster under the boards and
    // the roof slab, the living room's slab an oak floor, the kitchen's and the hall's tiled
    const fin = (x0, y0, z0, x1, y1, z1, finish, material) => prims.push(B(x0, y0, z0, x1, y1, z1, { mode: 'finish', finish, material }));
    for (const [y0, y1] of [[f0, ST], [f1, 2 * ST + 0.2]]) {
      fin(-ix - h, y0, -iz, -ix, y1, iz, 'plaster', 'brick');
      fin(ix, y0, -iz, ix + h, y1, iz, 'plaster', 'brick');
      fin(-ix, y0, -iz - h, ix, y1, -iz, 'plaster', 'brick');
      fin(-ix, y0, iz, ix, y1, iz + h, 'plaster', 'brick');
    }
    fin(-ix, ST, -iz, ix, ST + h, iz, 'plaster', 'wood');
    fin(-ix, 2 * ST + 0.2, -iz, ix, 2 * ST + 0.2 + h, iz, 'plaster', 'concrete');
    fin(-ix, 0, -iz, 0.5 + IW, f0, iz, 'timberPlanks', 'concrete');
    fin(0.5 + IW, 0, -iz, ix, f0, iz, 'floorTiles', 'concrete');
    // rugs (flat: fabric on the floor, not bodies)
    prims.push(B(-3.4, f0, -2.6, -1.0, f0 + h * 0.5, -1.0, { material: 'fabric', color: [0.55, 0.2, 0.2], density: thin(0.01) }));
    prims.push(B(-3.4, f1, -1.4, -1.0, f1 + h * 0.5, -0.4, { material: 'fabric', color: [0.3, 0.35, 0.5], density: thin(0.01) }));

    const furniture = [];
    const put = (kind, x, y, z, yaw = 0, o = {}) => furniture.push(...placed(kind, [x, y, z], yaw, o));
    const seats = [];
    if (p.furnished) {
      const pi = Math.PI;
      const lamp = { on: p.lamps };
      const books = { books: p.books, shelves: 4 };
      // the living room
      put('sofa', -2.2, f0, -3.2, 0, { width: 2.2, color: [0.3, 0.42, 0.55] });
      put('coffeeTable', -2.2, f0, -1.8);
      put('vase', -2.45, f0 + 0.42, -1.85);
      put('bowl', -1.9, f0 + 0.42, -1.7, 0, { color: [0.82, 0.78, 0.62] });
      put('tvStand', -2.2, f0, iz - 0.25, pi);
      put('tv', -2.2, f0 + 0.48, iz - 0.2, pi);
      put('armchair', -4.0, f0, -1.6, pi / 2, { color: [0.45, 0.3, 0.24] });
      put('bookshelf', -ix + 0.16, f0, 1.3, pi / 2, { ...books, seed: p.seed });
      put('bookshelf', -ix + 0.16, f0, 2.35, pi / 2, { ...books, seed: p.seed + 1 });
      put('floorLamp', -4.25, f0, -3.3, 0, lamp);
      put('sideTable', -0.6, f0, -3.3);
      put('tableLamp', -0.6, f0 + 0.55, -3.3, 0, lamp);
      put('plant', 0.1, f0, 3.2);
      put('plant', -4.25, f0, 3.3, 0, { size: 0.8 });
      // the kitchen: things on the worktop and the stove, the dining table and its chairs
      const top = f0 + 0.9;
      put('pot', 1.1, top, -iz + 0.3);
      put('kettle', 1.7, top, -iz + 0.3);
      put('plates', 2.3, top, -iz + 0.3);
      put('glass', 2.75, top, -iz + 0.25);
      put('glass', 2.9, top, -iz + 0.35);
      put('mug', 3.15, top, -iz + 0.3);
      put('pot', 3.7, f0 + 0.92, -iz + 0.3, 0, { radius: 0.13 });
      put('diningTable', 2.6, f0, -1.0);
      for (const x of [2.25, 2.95]) {
        put('chair', x, f0, -1.75, 0, { kind: 'wooden' });
        put('chair', x, f0, -0.25, pi, { kind: 'wooden' });
        put('plate', x, f0 + 0.76, -1.25);
        put('plate', x, f0 + 0.76, -0.75);
      }
      put('glass', 2.6, f0 + 0.76, -1.0);
      put('vase', 2.6, f0 + 0.76, -0.8, 0, { height: 0.22, radius: 0.06, flowerColor: [0.95, 0.85, 0.3] });
      // upstairs: the bedroom
      put('bed', -2.2, f1, -iz + 1.05, 0, { width: 1.6 });
      put('nightstand', -3.4, f1, -iz + 0.25);
      put('nightstand', -1.0, f1, -iz + 0.25);
      put('tableLamp', -3.4, f1 + 0.5, -iz + 0.25, 0, lamp);
      put('tableLamp', -1.0, f1 + 0.5, -iz + 0.25, 0, lamp);
      put('wardrobe', -ix + 0.32, f1, 1.8, pi / 2);
      put('armchair', -0.5, f1, 2.9, pi, { color: [0.35, 0.45, 0.35] });
      put('plant', -4.25, f1, 3.3);
      // the landing's study
      put('desk', 2.6, f1, -iz + 0.32);
      put('chair', 2.6, f1, -iz + 1.05, pi, { kind: 'office' });
      put('bookshelf', ix - 0.18, f1, -1.0, -pi / 2, { ...books, seed: p.seed + 2 });
      put('floorLamp', 1.05, f1, -iz + 0.4, 0, lamp);
      put('plant', 1.1, f1, 1.8, 0, { size: 0.9 });
      put('mug', 2.2, f1 + 0.75, -iz + 0.35, 0, { color: [0.2, 0.3, 0.6] });
    }
    return {
      prims, furniture, seats,
      ignite: { p: [-2.2, f0 + 0.47, -3.0], radius: 0.3, materials: ['foam', 'fabric'], power: 8000 },
    };
  },
};
