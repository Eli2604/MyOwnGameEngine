/**
 * The office block's plan and its file's id, three-free (models/officeBlockDesign.js writes the file from it and re-exports
 * it; models/officeBlockFile.js reads it, in the prebuild worker's graph too, sim/prebuild.worker.js: no bare 'three' there).
 */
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

