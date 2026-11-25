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
 *  - A flat roof (no parapet: the window entry goes over its edge, ai/windowEntry.js), a plant
 *    room's box on it and a hatch.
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

/** A wall along x at z (x0…x1, y0…y1) with door gaps [x, width?]: its boxes. */
function wallX(z, x0, x1, y0, y1, gaps, t, mat) {
  const out = [];
  const cuts = gaps.map(([x, wd = OFFICE_BLOCK.doorW]) => [x - wd / 2, x + wd / 2]).sort((a, b) => a[0] - b[0]);
  let x = x0;
  for (const [a, b] of cuts) {
    if (a > x) out.push({ shape: 'box', min: [x, y0, z - t / 2], max: [a, y1, z + t / 2], ...mat });
    out.push({ shape: 'box', min: [a, y0 + OFFICE_BLOCK.doorH, z - t / 2], max: [b, y1, z + t / 2], ...mat }); // (the lintel over it)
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
    const face = { material: 'concrete', color: [0.62, 0.64, 0.66] };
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
    // the ground floor's rooms: the corridor's walls (doors into each room; the lobby open to it), the partitions
    prims.push(...wallX(-1, -W + t, W - t, g, c0, [[-8], [-1], [4], [9]], t, plaster));
    prims.push(...wallX(1, -W + t, W - t, g, c0, [[-8, 4], [-1], [4], [9]], t, plaster));
    prims.push(...wallZ(-4, -D + t, -1, g, c0, [], t, plaster), ...wallZ(2, -D + t, -1, g, c0, [], t, plaster));
    prims.push(...wallZ(-4, 1, D - t, g, c0, [], t, plaster), ...wallZ(2, 1, D - t, g, c0, [], t, plaster), ...wallZ(6, 1, D - t, g, c0, [], t, plaster));
    // the upper floor's: a corridor with three offices either side
    prims.push(...wallX(-1, -W + t, W - t, u, c1, [[-8], [0], [8]], t, plaster));
    prims.push(...wallX(1, -W + t, W - t, u, c1, [[-8], [0], [8]], t, plaster));
    for (const x of [-4, 4]) prims.push(...wallZ(x, -D + t, -1, u, c1, [], t, plaster), ...wallZ(x, 1, D - t, u, c1, [], t, plaster));
    // the main entrance (the lobby's, south), the lab's steel door (the corridor's east end, locked)
    const [ex, ez] = B.entrance;
    prims.push({ shape: 'box', min: [ex - 1, g, ez - t - 0.05], max: [ex + 1, g + 2.5, ez + 0.05], mode: 'carve' });
    const [lx, lz] = B.labDoor;
    prims.push({ shape: 'box', min: [lx - t - 0.05, g, lz - 0.55], max: [lx + 0.05, g + B.doorH + 0.1, lz + 0.55], mode: 'carve' });
    prims.push({ shape: 'box', min: [lx - t, g, lz - 0.5], max: [lx, g + B.doorH, lz + 0.5], material: 'steel', color: [0.36, 0.4, 0.42], door: 'Lab door', doorLocked: true });
    // the lab: three ventilation grilles under its ceiling, a fume hood on its north wall
    for (const [vx, vz] of B.vents) prims.push({ shape: 'box', min: [vx - 0.35, c0 - 0.25, vz - 0.35], max: [vx + 0.35, c0, vz + 0.35], material: 'steel', color: [0.7, 0.72, 0.74], fill: 0.55, seed: vx });
    prims.push({ shape: 'box', min: [8, g, -D + t], max: [10.25, g + 2.25, -D + t + 0.75], material: 'steel', color: [0.82, 0.84, 0.85], fill: 0.9 });
    prims.push({ shape: 'box', min: [8.25, g + 0.9, -D + t + 0.25], max: [10, g + 1.75, -D + t + 0.8], mode: 'carve' });
    // on the roof: the plant room's box (the air handling for the lab), a hatch
    prims.push({ shape: 'box', min: [6, B.roof, -5.5], max: [9.5, B.roof + 1.5, -2.5], material: 'steel', color: [0.6, 0.62, 0.6] });
    prims.push({ shape: 'box', min: [-7, B.roof, -5.5], max: [-6, B.roof + 0.5, -4.5], material: 'steel', color: [0.45, 0.47, 0.45] });
    if (!p.furnished) return { prims };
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
    return { prims, furniture: F };
  },
};
