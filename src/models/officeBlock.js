import { placed } from './furniturePieces.js';

/**
 * The office building of the office movie (src/office/: ?scenario=officeMovie): a two-storey office
 * block with a lab wing, its rooms, doors and furniture. The scene (src/office/officeScene.js) sets
 * its glazing (window objects in its facades), its cameras, the power cabinet, the servers, the
 * monitor wall and its lights round it; OFFICE_BLOCK says where everything is.
 *
 *  - Ground floor (its floor's top OFFICE_BLOCK.floors[0]): a corridor the length of it (z −1…1);
 *    south of it (towards the car park, +z) the lobby with the main entrance, the security room (the
 *    monitor wall), the lab store and the lab office; north of it the server room, a stair hall and
 *    the lab (benches, chemical shelves, a fume hood, three ventilation grilles in its ceiling). The
 *    corridor's east end is the lab's own way in: a steel door, locked ('Lab door').
 *  - Upper floor: a corridor with three offices either side, a parquet floor (wood: it creaks,
 *    sim/boards.js), a desk, a chair and a screen in each.
 *  - A flat roof (no parapet: the window entry goes over its edge, ai/windowEntry.js; a low metal
 *    coping drawn on it), a plant room's box on it and a hatch.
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
export const OFFICE_BLOCK = {
  W: 24,
  D: 14,
  wall: 0.25,
  // the floors' tops, the ceilings (local y)
  floors: [0.25, 3.75],
  ceilings: [3.25, 6.75],
  roof: 7.25,
  doorW: 1.0,
  doorH: 2.2,
  // the rooms (local x0, x1, z0, z1; storey)
  rooms: {
    lobby: [-12, -4, 1, 7, 0],
    security: [-4, 2, 1, 7, 0],
    store: [2, 6, 1, 7, 0],
    labOffice: [6, 12, 1, 7, 0],
    server: [-12, -4, -7, -1, 0],
    stairs: [-4, 2, -7, -1, 0],
    lab: [2, 12, -7, -1, 0],
    hall: [-12, 12, -1, 1, 0],
    nw: [-12, -4, -7, -1, 1],
    n: [-4, 4, -7, -1, 1],
    ne: [4, 12, -7, -1, 1],
    sw: [-12, -4, 1, 7, 1],
    s: [-4, 4, 1, 7, 1],
    se: [4, 12, 1, 7, 1],
    hall2: [-12, 12, -1, 1, 1],
  },
  // the ventilation grilles in the lab's ceiling (local x, z): the gas comes in through them (src/office/officeScript.js)
  vents: [[4, -4], [7.5, -4], [10.5, -3]],
  // the lab's steel door: the corridor's east end (its middle, local)
  labDoor: [12, 0],
  // the main entrance (south wall), its middle
  entrance: [-8.5, 7],
  // the throw over the desk: the lab office's desk (its middle, local) and its yaw
  desk: [9, 4.4],
};

/**
 * Its windows (local: x, z on the wall's line, y the sill over its base, w, h, rot the facade's
 * heading: 270 west, 0 south (+z), 180 north, 90 east), each a window object of the scene
 * (src/office/officeScene.js officeBlockWindows), the openings its finishes are cut round.
 */
OFFICE_BLOCK.windows = (() => {
  const B = OFFICE_BLOCK;
  const out = [];
  const [g, u] = B.floors;
  const W = B.W / 2, D = B.D / 2, t = B.wall;
  const win = (x, z, y, rot, o = {}) => out.push({ x, z, y, rot, w: o.width ?? 1.5, h: o.height ?? 1.9 });
  const sill = 0.75;
  // the west facade: a window in each room's end, both storeys (the upper ones are the way in off the roof)
  for (const z of [-4, 4]) for (const y of [g, u]) win(-W + t / 2, z, y + sill, 270);
  // the south front: the ground floor's (the entrance between), the upper floor's row
  for (const x of [-11, -5.5, -2.5, 0.5, 4, 7.5, 10.5]) win(x, D - t / 2, g + sill, 0);
  for (const x of [-10.5, -8, -5.75, -2.5, 0, 2.5, 5.75, 8, 10.5]) win(x, D - t / 2, u + sill, 0);
  // the north side: the server room's and the lab's (high: the fume hood under the sill), the upper row
  for (const x of [-10, -6, 3.5, 6]) win(x, -D + t / 2, g + 1.0, 180, { height: 1.5 });
  for (const x of [-10.5, -8, -5.75, -2.5, 0, 2.5, 5.75, 8, 10.5]) win(x, -D + t / 2, u + sill, 180);
  // the east end: the lab's and the lab office's, the upper offices'
  for (const z of [-3, 5.5]) win(W - t / 2, z, g + sill, 90);
  for (const z of [-4, 4]) win(W - t / 2, z, u + sill, 90);
  return out;
})();

/**
 * Its partitions (local): [along ('x': a wall along x at z = at; 'z' along z at x = at), at, from,
 * to, y0, y1, gaps ([middle, width?]: its door openings, doorH high)].
 */
export function partitionsOf() {
  const B = OFFICE_BLOCK;
  const W = B.W / 2, D = B.D / 2, t = B.wall;
  const [g, u] = B.floors;
  const [c0, c1] = B.ceilings;
  return [
    // the ground floor's: the corridor's walls (doors into each room; the lobby open to it), the partitions
    ['x', -1, -W + t, W - t, g, c0, [[-8], [-1], [4], [9]]],
    ['x', 1, -W + t, W - t, g, c0, [[-8, 4], [-1], [4], [9]]],
    ['z', -4, -D + t, -1, g, c0, []],
    ['z', 2, -D + t, -1, g, c0, []],
    ['z', -4, 1, D - t, g, c0, []],
    ['z', 2, 1, D - t, g, c0, []],
    ['z', 6, 1, D - t, g, c0, []],
    // the upper floor's: a corridor with three offices either side
    ['x', -1, -W + t, W - t, u, c1, [[-8], [0], [8]]],
    ['x', 1, -W + t, W - t, u, c1, [[-8], [0], [8]]],
    ...[-4, 4].flatMap((x) => [['z', x, -D + t, -1, u, c1, []], ['z', x, 1, D - t, u, c1, []]]),
  ];
}
/**
 * Its inner door openings (local): { x, z the gap's middle, along: 'x' (a wall along x: the gap
 * across it in x) or 'z', w, y0 the floor's top, storey }.
 */
export function doorsOf() {
  const B = OFFICE_BLOCK;
  const out = [];
  for (const [along, at, , , y0, , gaps] of partitionsOf())
    for (const [m, w = B.doorW] of gaps) out.push(along === 'x' ? { x: m, z: at, along, w, y0, storey: y0 > 1 ? 1 : 0 } : { x: at, z: m, along, w, y0, storey: y0 > 1 ? 1 : 0 });
  return out;
}

/** A wall along x at z (x0…x1, y0…y1) with door gaps [x, width?]: its boxes. */
function wallX(z, x0, x1, y0, y1, gaps, t, mat) {
  const out = [];
  const cuts = gaps.map(([x, wd = OFFICE_BLOCK.doorW]) => [x - wd / 2, x + wd / 2]).sort((a, b) => a[0] - b[0]);
  let x = x0;
  for (const [a, b] of cuts) {
    if (a > x) out.push({ shape: 'box', min: [x, y0, z - t / 2], max: [a, y1, z + t / 2], ...mat });
    // (the lintel over it: concrete, drawn as the wall's plaster; a plaster one would not span the lobby's
    // 4 m opening: sim/collapse.js)
    out.push({ shape: 'box', min: [a, y0 + OFFICE_BLOCK.doorH, z - t / 2], max: [b, y1, z + t / 2], ...mat, ...(mat.material === 'plaster' ? { material: 'concrete', finish: 'plaster' } : {}) });
    x = b;
  }
  if (x < x1) out.push({ shape: 'box', min: [x, y0, z - t / 2], max: [x1, y1, z + t / 2], ...mat });
  return out;
}
/** A wall along z at x (z0…z1) with door gaps [z, width?]. */
function wallZ(x, z0, z1, y0, y1, gaps, t, mat) {
  return wallX(0, z0, z1, y0, y1, gaps, t, mat).map((b) => ({ ...b, min: [x - t / 2, b.min[1], b.min[0]], max: [x + t / 2, b.max[1], b.max[0]] }));
}

export default {
  label: 'Office block with a lab (the office movie)',
  params: {
    furnished: { value: true, label: 'Furnished (desks, chairs, screens; the lab’s benches, glassware, chemicals)' },
  },
  build(p) {
    const B = OFFICE_BLOCK;
    const W = B.W / 2, D = B.D / 2, t = B.wall;
    const [g, u] = B.floors;
    const [c0, c1] = B.ceilings;
    const concrete = { material: 'concrete', color: [0.72, 0.72, 0.7] };
    // (the outer walls: concrete, their voxels drawn as painted plaster wherever the finishes' tiles leave them bare)
    const face = { material: 'concrete', color: [0.62, 0.64, 0.66], finish: 'plaster' };
    const plaster = { material: 'plaster', color: [0.86, 0.85, 0.82] };
    const prims = [
      // the ground floor's slab (a pale floor), the upper floor's slab with its parquet, the roof
      { shape: 'box', min: [-W, 0, -D], max: [W, g, D], material: 'concrete', color: [0.8, 0.8, 0.78] },
      { shape: 'box', min: [-W, c0, -D], max: [W, u - 0.25, D], ...concrete },
      { shape: 'box', min: [-W + t, u - 0.25, -D + t], max: [W - t, u, D - t], material: 'wood', color: [0.55, 0.38, 0.22] },
      { shape: 'box', min: [-W, c1, -D], max: [W, B.roof, D], ...concrete },
    ];
    // the outer walls, both storeys
    for (const [y0, y1] of [[g, c0], [u, c1]]) {
      prims.push({ shape: 'box', min: [-W, y0, -D], max: [-W + t, y1, D], ...face });
      prims.push({ shape: 'box', min: [W - t, y0, -D], max: [W, y1, D], ...face });
      prims.push({ shape: 'box', min: [-W, y0, -D], max: [W, y1, -D + t], ...face });
      prims.push({ shape: 'box', min: [-W, y0, D - t], max: [W, y1, D], ...face });
    }
    // the rooms' walls, both storeys (partitionsOf: the corridors' with their doors, the partitions)
    const partitions = partitionsOf();
    for (const [al, at, a, b, y0, y1, gaps] of partitions) prims.push(...(al === 'x' ? wallX : wallZ)(at, a, b, y0, y1, gaps, t, plaster));
    // the main entrance (the lobby's, south), the lab's steel door (the corridor's east end, locked)
    const [ex, ez] = B.entrance;
    prims.push({ shape: 'box', min: [ex - 1, g, ez - t - 0.05], max: [ex + 1, g + 2.5, ez + 0.05], mode: 'carve' });
    const [lx, lz] = B.labDoor;
    prims.push({ shape: 'box', min: [lx - t - 0.05, g, lz - 0.55], max: [lx + 0.05, g + B.doorH + 0.1, lz + 0.55], mode: 'carve' });
    prims.push({ shape: 'box', min: [lx - t, g, lz - 0.5], max: [lx, g + B.doorH, lz + 0.5], material: 'steel', color: [0.36, 0.4, 0.42], door: 'Lab door', doorLocked: true, doorStyle: 'security' });
    // the lab: three ventilation grilles under its ceiling, a fume hood on its north wall (its voxels
    // the hood's body for the simulation, hidden: drawn as one by render/officeDress.js, B.hood)
    for (const [vx, vz] of B.vents) prims.push({ shape: 'box', min: [vx - 0.35, c0 - 0.25, vz - 0.35], max: [vx + 0.35, c0, vz + 0.35], material: 'steel', color: [0.7, 0.72, 0.74], fill: 0.55, seed: vx });
    const hood = [8, g, -D + t, 10.25, g + 2.25, -D + t + 0.75];
    prims.push({ shape: 'box', min: hood.slice(0, 3), max: hood.slice(3), material: 'steel', color: [0.82, 0.84, 0.85], hidden: true });
    prims.push({ shape: 'box', min: [8.25, g + 0.9, -D + t + 0.25], max: [10, g + 1.75, -D + t + 0.8], mode: 'carve' });
    // on the roof: the plant room's box (the air handling for the lab), a hatch
    prims.push({ shape: 'box', min: [6, B.roof, -5.5], max: [9.5, B.roof + 1.5, -2.5], material: 'steel', color: [0.6, 0.62, 0.6] });
    prims.push({ shape: 'box', min: [-7, B.roof, -5.5], max: [-6, B.roof + 0.5, -4.5], material: 'steel', color: [0.45, 0.47, 0.45] });
    // its finishes, drawn over its voxels (render/officeDress.js)
    const props = [{ type: 'officeDress', p: [0, 0, 0], params: { B: { W: B.W, D: B.D, wall: t, floors: B.floors, ceilings: B.ceilings, roof: B.roof, doorH: B.doorH, rooms: B.rooms, entrance: B.entrance, labDoor: B.labDoor, windows: B.windows }, partitions, doors: doorsOf(), plant: [6, B.roof, -5.5, 9.5, B.roof + 1.5, -2.5], hood, hatch: [-7, B.roof, -5.5, -6, B.roof + 0.5, -4.5] } }];
    if (!p.furnished) return { prims, props };
    // the furniture (bodies: sim/furniture.js)
    const F = [];
    const put = (kind, x, y, z, yaw = 0, o = {}) => F.push(...placed(kind, [x, y, z], yaw, o));
    const glass = (x, y, z, k) => put(['flask', 'beaker', 'reagent'][k % 3], x, y, z, k * 0.7, { liquid: [[0.35, 0.8, 0.3], [0.85, 0.6, 0.15], [0.2, 0.45, 0.85], [0.75, 0.2, 0.25]][k % 4] });
    // the lab: two rows of benches, glassware and instruments' screens on them, chemical shelves on its walls
    const top = g + 0.9;
    let k = 0;
    for (const [bx, bz] of [[4.6, -4.6], [8.8, -4.6], [4.6, -2.45], [8.8, -2.45]]) {
      put('labBench', bx, g, bz, 0, { width: 2.4 });
      for (const dx of [-0.9, -0.5, -0.15, 0.35, 0.7]) glass(bx + dx, top, bz + (k % 2 ? 0.15 : -0.1), k++);
      put('monitor', bx + 0.95, top, bz - 0.15, 0, { glow: [0.15, 0.38, 0.3] });
    }
    put('labShelf', 2.45, g, -5.5, Math.PI / 2, { seed: 3 });
    put('labShelf', 2.45, g, -3.2, Math.PI / 2, { seed: 4 });
    put('labShelf', 11.55, g, -6.1, -Math.PI / 2, { seed: 6, width: 0.9 });
    // the lab store: shelves of chemicals
    put('labShelf', 3, g, 6.55, Math.PI, { seed: 7 });
    put('labShelf', 5, g, 6.55, Math.PI, { seed: 8 });
    // the lab office: the desk a man goes over, its screens, a chair, glassware on it
    const [dx, dz] = B.desk;
    put('desk', dx, g, dz, 0, { width: 1.6, depth: 0.8, color: [0.4, 0.42, 0.45] });
    put('monitor', dx - 0.4, g + 0.75, dz - 0.15, 0);
    put('monitor', dx + 0.3, g + 0.75, dz - 0.15, 0);
    put('beaker', dx + 0.65, g + 0.75, dz + 0.1, 0, { liquid: [0.75, 0.2, 0.25] });
    put('flask', dx - 0.7, g + 0.75, dz + 0.15, 0, { liquid: [0.35, 0.8, 0.3] });
    put('chair', dx, g, dz + 0.8, Math.PI, { kind: 'office' });
    put('labShelf', 6.45, g, 4.2, Math.PI / 2, { seed: 9 });
    // the security room: the guard's desk and chair at the monitor wall (its north wall)
    put('desk', -1, g, 2.2, 0, { width: 1.8, depth: 0.7, color: [0.3, 0.31, 0.33] });
    put('chair', -1, g, 3.0, Math.PI, { kind: 'office' });
    put('monitor', -1.5, g + 0.75, 2.05, 0);
    // the offices upstairs: a desk, a chair and a screen in each, away from the windows
    for (const [rx, rz] of [[-8, -4], [0, -4], [8, -4], [-8, 4], [0, 4], [8, 4]]) {
      const sz = rz < 0 ? -1 : 1;
      put('desk', rx + 1.5, u, rz + sz * 1.4, 0, { width: 1.4, depth: 0.7, color: [0.62, 0.5, 0.36] });
      put('monitor', rx + 1.5, u + 0.75, rz + sz * 1.55, 0);
      put('chair', rx + 1.5, u, rz + sz * 0.6, sz > 0 ? Math.PI : 0, { kind: 'office' });
    }
    // the upper corridor barricaded at its east end (a wardrobe across it, a desk shoved against it): the blocked way
    put('wardrobe', 9.4, u, 0, Math.PI / 2, { width: 1.8, color: [0.4, 0.3, 0.22] });
    put('desk', 10.3, u, -0.1, 0.35, { width: 1.4, depth: 0.7, color: [0.62, 0.5, 0.36] });
    return { prims, furniture: F, props };
  },
};
