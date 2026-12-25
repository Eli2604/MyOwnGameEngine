/**
 * The furnished house as a file (FEAT-200, PLAN3 HI group 5; models/furnishedHouse.js reads it): written by
 * tools/authoring/makeBuildingFiles.mjs. Its parts at their real thickness (the code's were voxel layers at a share): the slab
 * (10 cm concrete), the brick walls (30 cm) round their windows and the front door, the first floor (3 cm boards on
 * pine joists 5 × 15 cm a 40 cm, a 1.2 cm plaster ceiling under them, the stairwell through it), the flat concrete
 * roof (20 cm), the partitions (15 cm stud walls: two 12.5 mm plasterboard skins, FEAT-363) round their doors and the kitchen's arch, sixteen stairs and the well's
 * rail (4 cm), 6 mm panes in the middle of the walls on stone sills, the kitchen's units (their shares as the code's),
 * the rugs (1 cm); the finishes (the brick's inner faces and the ceilings plastered, the living room's oak floor, the
 * kitchen's and the hall's tiles) parts tagged `finish:<look>`.
 * Its furniture is its layout's parts ({ model: 'piece', kind, at, yaw, o, when: 'furnished' }: files/furniturePieces.js
 * placed as bodies, models/buildingFile.js buildingFurniture), its lamps and books the ctx's ("$lamps", "$books",
 * "$seed"); its fire's start the `ignite` point (the sofa's seat); its rooms `room` spaces.
 * Its frame: the middle of the house on the ground, the front (the door) at +z, x along it.
 */
import { Building } from './buildingDesign.js';

// (its file's id: models/furnishedHouse.js's, three-free, read in the prebuild worker's graph)
import { FURNISHED_HOUSE_FILE } from './furnishedHouse.js';
export { FURNISHED_HOUSE_FILE };

const HX = 5, HZ = 4, WT = 0.3, ST = 2.8, IW = 0.15;

export function furnishedHouseDesign() {
  const f0 = 0.1, f1 = ST + 0.2, top = 2 * ST + 0.2;
  const ix = HX - WT, iz = HZ - WT;
  const b = Building();
  b.part('Slab', 'concrete', [0.6, 0.58, 0.55], ['anchored']);
  b.part('Walls', 'brick', [0.62, 0.34, 0.26], ['anchored']);
  b.part('Floor joists', 'pine', [0.52, 0.4, 0.27], ['moisture:0.12']);
  b.part('Floor boards', 'wood', [0.62, 0.45, 0.3]);
  b.part('Ceiling', 'plaster', [0.92, 0.9, 0.86]);
  b.part('Roof', 'concrete', [0.45, 0.45, 0.47]);
  b.part('Partitions', 'plaster', [0.92, 0.9, 0.86]);
  b.part('Stairs', 'wood', [0.5, 0.34, 0.2]);
  b.part('Rail', 'wood', [0.4, 0.27, 0.16]);
  b.part('Window glass', 'glass', [0.82, 0.9, 0.92]);
  b.part('Sills', 'stone', [0.75, 0.74, 0.7]);
  b.part('Kitchen units', 'wood', [0.85, 0.83, 0.78], ['density:0.3']);
  b.part('Worktop', 'stone', [0.25, 0.25, 0.27]);
  b.part('Stove', 'steel', [0.85, 0.85, 0.86], ['density:0.15']);
  b.part('Fridge', 'steel', [0.93, 0.93, 0.94], ['density:0.1']);
  b.part('Rugs', 'fabric', [0.55, 0.2, 0.2]);
  b.part('Plaster (brick)', 'brick', [0.92, 0.9, 0.86], ['finish:plaster']);
  b.part('Plaster (ceiling)', 'concrete', [0.92, 0.9, 0.86], ['finish:plaster']);
  b.part('Oak floor', 'concrete', [0.6, 0.45, 0.3], ['finish:timberPlanks']);
  b.part('Floor tiles', 'concrete', [0.8, 0.8, 0.78], ['finish:floorTiles']);
  // the slab; the brick shell round its rooms, windows and door; the roof
  b.box('Slab', [-HX, 0, -HZ], [HX, f0, HZ]);
  const holes = [[[-ix, f0 - 0.01, -iz], [ix, top + 0.01, iz]]];
  const panes = [];
  // windows: a hole through the wall (its sill's 5 cm and the opening), a 6 mm pane in its middle, a stone sill
  const win = (axis, u, side, y0, w = 1.2) => {
    const a = y0 + 0.9, c = y0 + 2.1;
    const n0 = side * (axis === 'z' ? HZ : HX), n1 = side * ((axis === 'z' ? HZ : HX) - WT);
    const lo = Math.min(n0, n1), hi = Math.max(n0, n1), mid = (n0 + n1) / 2;
    const bx = (u0, u1, v0, v1, w0, w1) => (axis === 'z' ? [[u0, v0, w0], [u1, v1, w1]] : [[w0, v0, u0], [w1, v1, u1]]);
    holes.push(bx(u - w / 2, u + w / 2, a - 0.05, c, lo - 0.02, hi + 0.02));
    panes.push(bx(u - w / 2, u + w / 2, a, c, mid - 0.003, mid + 0.003));
    b.box('Sills', ...bx(u - w / 2, u + w / 2, a - 0.05, a, lo, hi));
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
  for (const [mn, mx] of panes) b.box('Window glass', mn, mx);
  // the front door (open) into the hall
  holes.push([[0.85, f0 - 0.01, iz - 0.01], [1.75, f0 + 2.1, HZ + 0.02]]);
  // (its outer faces a millimetre out: where they fall on voxels' middles, as the rescue scene's do on its 25 cm grid,
  // the wall is two voxels as the code's was, its inner one plastered, its outer one brick)
  b.hollow('Walls', [-HX - 0.001, f0, -HZ - 0.001], [HX + 0.001, top, HZ + 0.001], holes);
  b.box('Roof', [-HX - 0.1, top, -HZ - 0.1], [HX + 0.1, top + 0.2, HZ + 0.1]);
  // the first floor: boards on joists (along z, a 40 cm), a plaster ceiling under them; the stairwell through it
  const well = [[1.4, ST - 0.01, 2.4], [ix + 0.01, f1 + 0.01, iz + 0.01]];
  b.hollow('Floor boards', [-ix, f1 - 0.03, -iz], [ix, f1, iz], [well]);
  b.hollow('Ceiling', [-ix, ST, -iz], [ix, ST + 0.012, iz], [well]);
  for (let x = -ix + 0.2; x < ix - 0.05; x += 0.4) {
    const z1 = x + 0.025 > 1.4 ? 2.4 : iz;
    b.box('Floor joists', [x - 0.025, ST + 0.012, -iz], [x + 0.025, f1 - 0.03, z1]);
  }
  // the walls inside: living room | kitchen and hall downstairs (a door to the hall, an arch to the kitchen), the
  // kitchen | the hall (a door); bedroom | landing upstairs (a door)
  b.studWall('Partitions', [0.5, f0, -iz], [0.5 + IW, ST, iz], [[[0.49, f0 - 0.01, 1.6], [0.66 + IW, f0 + 2.1, 2.3]], [[0.49, f0 - 0.01, -1.7], [0.66 + IW, f0 + 2.3, -0.3]]]);
  b.studWall('Partitions', [0.5 + IW, f0, 1.0], [ix, ST, 1.0 + IW], [[[3.4, f0 - 0.01, 0.99], [4.3, f0 + 2.1, 1.01 + IW]]]);
  b.studWall('Partitions', [0.5, f1, -iz], [0.5 + IW, top, iz], [[[0.49, f1 - 0.01, 1.5], [0.66 + IW, f1 + 2.1, 2.3]]]);
  // the stair: sixteen risers of 18 cm up the hall along x, the top step at the first floor; a rail round the well
  const n = 16, rise = (f1 - f0) / n;
  for (let k = 0; k < n; k++) b.box('Stairs', [1.4 + k * 0.2, f0, 2.4], [k === n - 1 ? ix : 1.6 + k * 0.2, f0 + (k + 1) * rise, iz]);
  b.box('Rail', [1.4, f1, 2.32], [4.2, f1 + 1.0, 2.36]);
  // the kitchen's fitted units (counters with a stone top, a stove, a fridge: their shares the code's)
  b.box('Kitchen units', [0.8, f0, -iz], [3.4, f0 + 0.86, -iz + 0.6]);
  b.box('Worktop', [0.8, f0 + 0.86, -iz], [3.4, f0 + 0.9, -iz + 0.62]);
  b.box('Stove', [3.4, f0, -iz], [4.0, f0 + 0.9, -iz + 0.6]);
  b.box('Fridge', [4.05, f0, -iz], [ix, f0 + 1.8, -iz + 0.64]);
  // the rugs
  b.box('Rugs', [-3.4, f0, -2.6], [-1.0, f0 + 0.01, -1.0]);
  b.box('Rugs', [-3.4, f1, -1.4], [-1.0, f1 + 0.01, -0.4]);
  // the finishes: the brick's inner faces plastered, the ceiling under the roof, the floors on the slab (each a 10 cm
  // layer into what it finishes, as the code's: on the scenes' 10 cm grid its voxels that face's, never the room's air)
  const F0 = 0, F1 = 0.1;
  for (const [y0, y1] of [[f0, ST], [f1, top]]) {
    b.box('Plaster (brick)', [-ix - F1, y0, -iz], [-ix - F0, y1, iz]);
    b.box('Plaster (brick)', [ix + F0, y0, -iz], [ix + F1, y1, iz]);
    b.box('Plaster (brick)', [-ix, y0, -iz - F1], [ix, y1, -iz - F0]);
    b.box('Plaster (brick)', [-ix, y0, iz + F0], [ix, y1, iz + F1]);
  }
  b.box('Plaster (ceiling)', [-ix, top + F0, -iz], [ix, top + F1, iz]);
  b.box('Oak floor', [-ix, f0 - F1, -iz], [0.5 + IW, f0 - F0, iz]);
  b.box('Floor tiles', [0.5 + IW, f0 - F1, -iz], [ix, f0 - F0, iz]);

  // ---- its furniture: pieces placed as bodies (when furnished), its lamps and books the ctx's
  const parts = [];
  const put = (kind, x, y, z, yaw = 0, o) => parts.push({ model: 'piece', kind, at: [x, y, z].map((v) => Math.round(v * 1e4) / 1e4), ...(yaw ? { yaw: Math.round(yaw * 1e4) / 1e4 } : {}), ...(o ? { o } : {}), when: 'furnished' });
  const lamp = { on: '$lamps' };
  const books = (k) => ({ books: '$books', shelves: 4, seed: k ? `$seed+${k}` : '$seed' });
  // the living room
  put('sofa', -2.2, f0, -3.2, 0, { width: 2.2, color: [0.3, 0.42, 0.55] });
  put('coffeeTable', -2.2, f0, -1.8);
  put('vase', -2.45, f0 + 0.42, -1.85);
  put('bowl', -1.9, f0 + 0.42, -1.7, 0, { color: [0.82, 0.78, 0.62] });
  put('tvStand', -2.2, f0, iz - 0.25, 180);
  put('tv', -2.2, f0 + 0.48, iz - 0.2, 180);
  put('armchair', -4.0, f0, -1.6, 90, { color: [0.45, 0.3, 0.24] });
  put('bookshelf', -ix + 0.16, f0, 1.3, 90, books(0));
  put('bookshelf', -ix + 0.16, f0, 2.35, 90, books(1));
  put('floorLamp', -4.25, f0, -3.3, 0, lamp);
  put('sideTable', -0.6, f0, -3.3);
  put('tableLamp', -0.6, f0 + 0.55, -3.3, 0, lamp);
  put('plant', 0.1, f0, 3.2);
  put('plant', -4.25, f0, 3.3, 0, { size: 0.8 });
  // the kitchen: things on the worktop and the stove, the dining table and its chairs
  const wt = f0 + 0.9;
  put('pot', 1.1, wt, -iz + 0.3);
  put('kettle', 1.7, wt, -iz + 0.3);
  put('plates', 2.3, wt, -iz + 0.3);
  put('glass', 2.75, wt, -iz + 0.25);
  put('glass', 2.9, wt, -iz + 0.35);
  put('mug', 3.15, wt, -iz + 0.3);
  put('pot', 3.7, f0 + 0.92, -iz + 0.3, 0, { radius: 0.13 });
  put('diningTable', 2.6, f0, -1.0);
  for (const x of [2.25, 2.95]) {
    put('chair', x, f0, -1.75, 0, { kind: 'wooden' });
    put('chair', x, f0, -0.25, 180, { kind: 'wooden' });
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
  put('wardrobe', -ix + 0.32, f1, 1.8, 90);
  put('armchair', -0.5, f1, 2.9, 180, { color: [0.35, 0.45, 0.35] });
  put('plant', -4.25, f1, 3.3);
  // the landing's study
  put('desk', 2.6, f1, -iz + 0.32);
  put('chair', 2.6, f1, -iz + 1.05, 180, { kind: 'office' });
  put('bookshelf', ix - 0.18, f1, -1.0, -90, books(2));
  put('floorLamp', 1.05, f1, -iz + 0.4, 0, lamp);
  put('plant', 1.1, f1, 1.8, 0, { size: 0.9 });
  put('mug', 2.2, f1 + 0.75, -iz + 0.35, 0, { color: [0.2, 0.3, 0.6] });

  const room = (min, max, storey, use) => ({ type: 'room', min, max, storey, use });
  return {
    b, kg: 120000, hp: 3000, zones: 6, name: 'Furnished house', tags: ['house', 'building', 'brick', 'furnished'],
    layout: {
      points: {
        origin: { type: 'origin', at: [0, 0, 0], note: 'the middle of the house on the ground (its front, the door, at +z)' },
        fire: { type: 'ignite', at: [-2.2, f0 + 0.47, -3.0], radius: 0.3, materials: ['foam', 'fabric'], power: 8000, note: 'the sofa’s seat' },
        frontDoor: { type: 'door', at: [1.3, f0, HZ - WT / 2], note: 'the front door’s opening (open: no leaf)' },
      },
      spaces: {
        living: room([-ix, f0, -iz], [0.5, ST, iz], 0, 'living room'),
        kitchen: room([0.5 + IW, f0, -iz], [ix, ST, 1.0], 0, 'kitchen'),
        hall: room([0.5 + IW, f0, 1.0 + IW], [ix, ST, iz], 0, 'hall'),
        bedroom: room([-ix, f1, -iz], [0.5, top, iz], 1, 'bedroom'),
        study: room([0.5 + IW, f1, -iz], [ix, top, iz], 1, 'study'),
      },
      parts,
    },
    notes: 'The furnished house (FEAT-200 HI), its file its source: a two-storey brick house (10 × 8 m) with a concrete slab, a timber first floor (boards on joists, a plaster ceiling), a flat concrete roof, plaster partitions, a straight stair of sixteen steps, windows of 6 mm glass on stone sills, a fitted kitchen; its rooms finished (plaster, an oak floor, tiles). Its furniture (~50 pieces and what stands on them: books, lamps, plates) is placed by its layout as bodies (models/furniturePieces.js), its lamps and books as the scene says.',
  };
}
