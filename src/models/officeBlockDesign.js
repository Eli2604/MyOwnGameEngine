/**
 * The office block as a file (FEAT-200, PLAN3 HI group 5; models/officeBlock.js reads it): written by
 * scripts/makeBuildingFiles.mjs from its plan (OFFICE_PLAN: its sizes, rooms, windows, partitions). Its parts at their
 * real thickness: the ground slab (25 cm concrete), the precast concrete outer walls (25 cm, painted inside: a
 * `finish:plaster` part over them) round the main entrance and the lab's door, the upper floor (a 33 cm concrete slab,
 * a timber floor of 22 mm boards on 5 × 15 cm battens a 40 cm: it creaks, sim/boards.js), the roof (a 25 cm slab, its
 * insulation and screed a 25 cm layer at its share), the partitions (15 cm plaster, concrete lintels over their doors),
 * the lab's steel door (5 cm, a sheet door's share), three ceiling grilles (3 cm), the fume hood's cabinet (2 mm sheet,
 * hidden: render/officeDress.js draws it), the plant room's casing (3 mm) and the roof hatch (its upstand and lid).
 * The windows are the scene's window objects (src/office/officeScene.js officeBlockWindows), which cut their openings.
 * Its furniture is its layout's parts ({ model: 'piece', kind, at, yaw (°), o, when: 'furnished' }: buildingFurniture).
 * Its points: the vents (`vent`), the doors (`door`: the lab's, locked, `door` its name in the world and `style` its
 * look; the entrance; the inner openings, `opening`), the windows (`window`), the lab office's desk (`desk`); its
 * rooms `room` spaces; the hood, the plant room and the hatch `boxes`.
 * Its frame: its footprint centred on the origin (x −12…12 along its length, z −7…7, +z its front), y up from the
 * ground it stands on.
 */
import { Building } from './buildingDesign.js';

export const OFFICE_BLOCK_FILE = 'buildings/office-block';

/** Its plan: the sizes the file is made of (the floors' tops, the ceilings, local y), its rooms, the points' places. */
export const OFFICE_PLAN = {
  W: 24,
  D: 14,
  wall: 0.25,
  partition: 0.15,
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
  vents: [[4, -4], [7.5, -4], [10.5, -3]],
  labDoor: [12, 0],
  entrance: [-8.5, 7],
  desk: [9, 4.4],
};

/** Its windows (local: x, z on the wall's line, y the sill over its base, w, h, rot the facade's heading: 270 west, 0 south (+z), 180 north, 90 east). */
export function officeWindows() {
  const B = OFFICE_PLAN;
  const out = [];
  const [g, u] = B.floors;
  const W = B.W / 2, D = B.D / 2, t = B.wall;
  const win = (x, z, y, rot, o = {}) => out.push({ x, z, y, rot, w: o.width ?? 1.5, h: o.height ?? 1.9 });
  const sill = 0.75;
  for (const z of [-4, 4]) for (const y of [g, u]) win(-W + t / 2, z, y + sill, 270);
  for (const x of [-11, -5.5, -2.5, 0.5, 4, 7.5, 10.5]) win(x, D - t / 2, g + sill, 0);
  for (const x of [-10.5, -8, -5.75, -2.5, 0, 2.5, 5.75, 8, 10.5]) win(x, D - t / 2, u + sill, 0);
  for (const x of [-10, -6, 3.5, 6]) win(x, -D + t / 2, g + 1.0, 180, { height: 1.5 });
  for (const x of [-10.5, -8, -5.75, -2.5, 0, 2.5, 5.75, 8, 10.5]) win(x, -D + t / 2, u + sill, 180);
  for (const z of [-3, 5.5]) win(W - t / 2, z, g + sill, 90);
  for (const z of [-4, 4]) win(W - t / 2, z, u + sill, 90);
  return out;
}

/**
 * Its partitions (local): [along ('x': a wall along x at z = at; 'z' along z at x = at), at, from, to, y0, y1, gaps
 * ([middle, width?]: its door openings, doorH high)].
 */
export function partitionsOf() {
  const B = OFFICE_PLAN;
  const W = B.W / 2, D = B.D / 2, t = B.wall;
  const [g, u] = B.floors;
  const [c0, c1] = B.ceilings;
  return [
    ['x', -1, -W + t, W - t, g, c0, [[-8], [-1], [4], [9]]],
    ['x', 1, -W + t, W - t, g, c0, [[-8, 4], [-1], [4], [9]]],
    ['z', -4, -D + t, -1, g, c0, []],
    ['z', 2, -D + t, -1, g, c0, []],
    ['z', -4, 1, D - t, g, c0, []],
    ['z', 2, 1, D - t, g, c0, []],
    ['z', 6, 1, D - t, g, c0, []],
    ['x', -1, -W + t, W - t, u, c1, [[-8], [0], [8]]],
    ['x', 1, -W + t, W - t, u, c1, [[-8], [0], [8]]],
    ...[-4, 4].flatMap((x) => [['z', x, -D + t, -1, u, c1, []], ['z', x, 1, D - t, u, c1, []]]),
  ];
}

/** Its inner door openings as its plan has them: { x, z the gap's middle, along, w, y0 the floor's top, storey }. */
export function planDoors() {
  const B = OFFICE_PLAN;
  const out = [];
  for (const [along, at, , , y0, , gaps] of partitionsOf())
    for (const [m, w = B.doorW] of gaps) out.push(along === 'x' ? { x: m, z: at, along, w, y0, storey: y0 > 1 ? 1 : 0 } : { x: at, z: m, along, w, y0, storey: y0 > 1 ? 1 : 0 });
  return out;
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const v4 = (a) => a.map(r4);

export function officeBlockDesign() {
  const B = OFFICE_PLAN;
  const W = B.W / 2, D = B.D / 2, t = B.wall, pt = B.partition;
  const [g, u] = B.floors;
  const [c0, c1] = B.ceilings;
  const b = Building();
  b.part('Ground slab', 'concrete', [0.8, 0.8, 0.78], ['anchored']);
  b.part('Walls', 'concrete', [0.62, 0.64, 0.66], ['anchored']);
  b.part('Upper slab', 'concrete', [0.72, 0.72, 0.7]);
  b.part('Floor battens', 'wood', [0.52, 0.4, 0.27], ['moisture:0.12']);
  b.part('Floor boards', 'wood', [0.55, 0.38, 0.22]);
  b.part('Roof slab', 'concrete', [0.72, 0.72, 0.7]);
  b.part('Roof build-up', 'concrete', [0.5, 0.5, 0.5], ['density:0.3']);
  b.part('Partitions', 'plaster', [0.86, 0.85, 0.82]);
  b.part('Lintels', 'concrete', [0.86, 0.85, 0.82]);
  b.part('Lab door', 'steel', [0.36, 0.4, 0.42], ['door:Lab door', 'density:0.12']);
  b.part('Vent grilles', 'steel', [0.7, 0.72, 0.74], ['density:0.3']);
  b.part('Fume hood', 'steel', [0.82, 0.84, 0.85], ['hidden']);
  b.part('Plant room', 'steel', [0.6, 0.62, 0.6]);
  b.part('Roof hatch', 'steel', [0.45, 0.47, 0.45]);
  b.part('Wall paint', 'concrete', [0.62, 0.64, 0.66], ['finish:plaster']);
  b.part('Lintel plaster', 'concrete', [0.86, 0.85, 0.82], ['finish:plaster']);

  // the slabs: the ground's, the upper floor's (its timber floor on battens across x, a 40 cm), the roof's
  b.box('Ground slab', [-W, 0, -D], [W, g, D]);
  const ub = u - 0.022, bt = ub - 0.15;
  b.box('Upper slab', [-W, c0, -D], [W, bt, D]);
  b.box('Floor boards', [-W + t, ub, -D + t], [W - t, u, D - t]);
  for (let z = -D + t + 0.2; z < D - t - 0.05; z += 0.4) b.box('Floor battens', [-W + t, bt, z - 0.025], [W - t, ub, z + 0.025]);
  b.box('Roof slab', [-W, c1, -D], [W, c1 + 0.25, D]);
  b.box('Roof build-up', [-W, c1 + 0.25, -D], [W, B.roof, D]);
  // the outer walls, both storeys, round the main entrance (south) and the lab's door (the corridor's east end)
  const [ex, ez] = B.entrance, [lx, lz] = B.labDoor;
  for (const [y0, y1] of [[g, c0], [u, c1]]) {
    const holes = [[[-W + t, y0 - 0.01, -D + t], [W - t, y1 + 0.01, D - t]]];
    if (y0 === g) {
      holes.push([[ex - 1, g - 0.01, ez - t - 0.05], [ex + 1, g + 2.5, ez + 0.05]]);
      holes.push([[lx - t - 0.05, g - 0.01, lz - 0.55], [lx + 0.05, g + B.doorH + 0.1, lz + 0.55]]);
    }
    b.hollow('Walls', [-W, y0, -D], [W, y1, D], holes);
    b.hollow('Wall paint', [-W, y0, -D], [W, y1, D], holes);
  }
  // the lab's steel door (5 cm, in the wall's middle)
  b.box('Lab door', [lx - t / 2 - 0.025, g, lz - 0.5], [lx - t / 2 + 0.025, g + B.doorH, lz + 0.5]);
  // the partitions (15 cm) round their doors, a concrete lintel over each door (plastered)
  for (const [al, at, a0, a1, y0, y1, gaps] of partitionsOf()) {
    const box = (name, u0, u1, v0, v1) => (al === 'x' ? b.box(name, [u0, v0, at - pt / 2], [u1, v1, at + pt / 2]) : b.box(name, [at - pt / 2, v0, u0], [at + pt / 2, v1, u1]));
    const cuts = gaps.map(([m, wd = B.doorW]) => [m - wd / 2, m + wd / 2]).sort((p, q) => p[0] - q[0]);
    let x = a0;
    for (const [p, q] of cuts) {
      if (p > x) box('Partitions', x, p, y0, y1);
      box('Lintels', p, q, y0 + B.doorH, y1);
      box('Lintel plaster', p, q, y0 + B.doorH, y1);
      x = q;
    }
    if (x < a1) box('Partitions', x, a1, y0, y1);
  }
  // the lab: three grilles under its ceiling (3 cm), the fume hood on its north wall (a 2 mm cabinet round its opening)
  for (const [vx, vz] of B.vents) b.box('Vent grilles', [vx - 0.35, c0 - 0.03, vz - 0.35], [vx + 0.35, c0, vz + 0.35]);
  const hood = [8, g, -D + t, 10.25, g + 2.25, -D + t + 0.75];
  const sheet = (name, min, max, s, holes = []) => b.hollow(name, min, max, [[min.map((v) => v + s), max.map((v) => v - s)], ...holes]);
  sheet('Fume hood', hood.slice(0, 3), hood.slice(3), 0.002, [[[8.25, g + 0.9, -D + t + 0.25], [10, g + 1.75, -D + t + 0.8]]]);
  // on the roof: the plant room's casing (3 mm sheet), the hatch (a 5 cm upstand, a 5 mm lid)
  const plant = [6, B.roof, -5.5, 9.5, B.roof + 1.5, -2.5];
  sheet('Plant room', plant.slice(0, 3), plant.slice(3), 0.003);
  const hatch = [-7, B.roof, -5.5, -6, B.roof + 0.5, -4.5];
  b.hollow('Roof hatch', hatch.slice(0, 3), [hatch[3], hatch[4] - 0.005, hatch[5]], [[[-6.95, B.roof - 0.01, -5.45], [-6.05, B.roof + 0.5, -4.55]]]);
  b.box('Roof hatch', [hatch[0], hatch[4] - 0.005, hatch[2]], hatch.slice(3));

  // ---- its furniture: pieces placed as bodies (when furnished)
  const parts = [];
  const put = (kind, x, y, z, yaw = 0, o) => parts.push({ model: 'piece', kind, at: v4([x, y, z]), ...(yaw ? { yaw: r4((yaw * 180) / Math.PI) } : {}), ...(o ? { o } : {}), when: 'furnished' });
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
  // the security room: the guard's desk and chair at the monitor wall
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
  // the upper corridor barricaded at its east end (a wardrobe across it, a desk shoved against it)
  put('wardrobe', 9.4, u, 0, Math.PI / 2, { width: 1.8, color: [0.4, 0.3, 0.22] });
  put('desk', 10.3, u, -0.1, 0.35, { width: 1.4, depth: 0.7, color: [0.62, 0.5, 0.36] });

  // ---- its points, spaces and boxes
  const points = {
    origin: { type: 'origin', at: [0, 0, 0], note: 'its footprint’s middle on the ground (+z its front, the car park)' },
    labDoor: { type: 'door', at: v4([lx - t / 2, g, lz]), door: 'Lab door', locked: true, style: 'security', note: 'the lab’s steel door, the corridor’s east end (locked)' },
    entrance: { type: 'door', at: v4([ex, g, ez - t / 2]), width: 2, height: 2.5, note: 'the main entrance (the lobby’s, south; open)' },
    desk: { type: 'desk', at: v4([dx, g, dz]), note: 'the lab office’s desk (a man goes over it)' },
  };
  B.vents.forEach(([vx, vz], i) => (points[`vent${i + 1}`] = { type: 'vent', at: v4([vx, c0 - 0.015, vz]), note: 'a grille in the lab’s ceiling: the gas comes in here' }));
  planDoors().forEach((d, i) => (points[`opening${i + 1}`] = { type: 'door', opening: true, at: v4([d.x, d.y0, d.z]), along: d.along, width: d.w, storey: d.storey }));
  officeWindows().forEach((q, i) => (points[`window${i + 1}`] = { type: 'window', at: v4([q.x, q.y, q.z]), width: q.w, height: q.h, heading: q.rot }));
  const spaces = Object.fromEntries(Object.entries(B.rooms).map(([n, [x0, x1, z0, z1, s]]) => [n, { type: 'room', min: [x0, B.floors[s], z0], max: [x1, B.ceilings[s], z1], storey: s }]));
  const boxes = {
    hood: { type: 'hood', min: hood.slice(0, 3), max: hood.slice(3) },
    plant: { type: 'plant', min: plant.slice(0, 3), max: plant.slice(3) },
    hatch: { type: 'hatch', min: hatch.slice(0, 3), max: hatch.slice(3) },
  };
  return {
    b, kg: 900000, hp: 20000, zones: 12, name: 'Office block with a lab', tags: ['office', 'building', 'concrete', 'lab', 'furnished'],
    layout: { points, spaces, boxes, parts },
    notes: 'The office block of the office movie (FEAT-200 HI), its file its source: two storeys (24 × 14 m) of precast concrete walls, a timber floor upstairs on its slab, plaster partitions, a lab wing with a locked steel door, ceiling grilles and a fume hood, a plant room and a hatch on the flat roof. Its furniture (lab benches, glassware, shelves, desks, chairs, screens) is placed by its layout as bodies; its windows are the scene’s window objects at its `window` points.',
  };
}
