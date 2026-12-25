/**
 * The climbing gym in the Port city (PLAN3 DR): a tall steel-framed hall on the main avenue, its
 * front glazed, its name over the door. One model, two parts:
 *
 *  - `outside` (in the city, a metre's voxels): the hall's box, its cladding, the glass front and the
 *    sign; its door a portal into the gym (`doorTo`: its inside, a place of its own);
 *  - `inside` (its own place, 0.25 m voxels): the hall inside. Along its back wall the walls to climb
 *    (models/climbRock.js `surface: 'gym'`, objects of their own beside this one: gymWalls below):
 *    bouldering walls (a slab, a vertical wall, an overhang, a 45° cave, a competition wall with
 *    volumes) over thick crash mats, and the rope walls (auto-belays, top ropes, lead with
 *    quickdraws) 12.5 m high over a rubber floor; the training area (hangboards on a frame, a campus
 *    board, a system board over its own mats); the warm-up corner; benches to rest and watch; the
 *    reception desk by the door; the changing rooms (lockers, benches); the bar and café in the
 *    front corner (its counter, the coffee machine, the beer tap, the drinks fridge, the glass
 *    washer; tables by the front windows, the city beyond them); chalk buckets by the walls.
 *
 * What is walls, floors and furniture is voxels (concrete, steel, glass, wood, foam: hidden, drawn by
 * render/climbGym.js over them). Its life (who comes, checks in, changes, warms up, climbs, belays,
 * rests, chats, drinks at the bar and leaves; the bartender's service): `climbGyms`, sim/climbGym.js.
 *
 * Frame: origin the middle of its footprint on the ground, its front (the door, the street) to +z.
 * `gymLayout(p)` is where everything is (the model, its drawing, its life and the tests share it).
 */
export const GYM_SIZE = { W: 44, D: 30, H: 14 };
/** The gym's name, over its door. */
export const GYM_NAME = 'BLOC & ROPE';

/**
 * Its walls to climb, each a climbRock object (models/climbRock.js, surface 'gym'), in the building's
 * frame (bx across from its west wall, bz from its back wall; the face looking along +z, its foot at
 * y: on the mats). kind: 'boulder' | 'rope' | 'board' (the training area's system board).
 * These settings are the ones the scene files keep (public/examples/scenes/portCity/portCity.scene.json,
 * zone climbGym; climbGym.scene.json opens it): the gym's place and its walls are the scene's.
 */
export const GYM_WALLS = [
  // (the slab in the back corner leans back 12°: its foot out from the back wall by its height × tan 12° and a little, its
  // top against the wall, not 0.9 m into it: FEAT-306, the climbers drawn half through the hall's back wall)
  { id: 'slab', use: 'boulder', bx: 3.5, bz: 1.25, y: 0.35, p: { kind: 'slab', lean: -12, width: 4, height: 4.2, grade: 'easy', routes: 3, seed: 11 } },
  { id: 'vertical', use: 'boulder', bx: 8, bz: 0.35, y: 0.35, p: { kind: 'cliff', lean: 0, width: 4, height: 4.3, grade: 'medium', routes: 3, seed: 12 } },
  { id: 'overhang', use: 'boulder', bx: 12.5, bz: 0.35, y: 0.35, p: { kind: 'overhang', lean: 25, width: 4, height: 4.3, grade: 'medium', routes: 3, seed: 13 } },
  { id: 'cave', use: 'boulder', bx: 17, bz: 0.35, y: 0.35, p: { kind: 'overhang', lean: 45, width: 4, height: 3.6, grade: 'hard', routes: 2, seed: 14 } },
  { id: 'comp', use: 'boulder', bx: 21.6, bz: 0.35, y: 0.35, p: { kind: 'cliff', lean: 8, width: 4.2, height: 4.5, grade: 'medium', routes: 3, volumes: 5, seed: 15 } },
  { id: 'auto', use: 'rope', bx: 27.2, bz: 0.35, y: 0, p: { kind: 'cliff', lean: 0, width: 4, height: 12.5, grade: 'easy', routes: 2, belay: 'auto-belay', seed: 21 } },
  { id: 'topRope', use: 'rope', bx: 32.3, bz: 0.35, y: 0, p: { kind: 'cliff', lean: 6, width: 5, height: 12.5, grade: 'medium', routes: 3, belay: 'top rope', seed: 22 } },
  { id: 'lead', use: 'rope', bx: 38.6, bz: 0.35, y: 0, p: { kind: 'overhang', lean: 16, width: 6, height: 12.5, grade: 'hard', routes: 3, belay: 'lead', volumes: 3, seed: 23 } },
  { id: 'board', use: 'board', bx: 12.6, bz: 9.7, y: 0.3, p: { kind: 'overhang', lean: 40, width: 3, height: 3.0, grade: 'hard', routes: 2, seed: 31 } },
];
/** The quickdraws up a lead route: the first clip's height, then one every so many metres to the anchor. */
export const LEAD_CLIPS = { first: 2.2, every: 1.15 };

/**
 * Where everything is, in the model's frame ([x, y, z]; spots [x, y, z, fx, fz]: where one stands or
 * sits and which way he faces). Plain numbers, the same each call.
 */
export function gymLayout(p = {}) {
  const { W, D, H } = { ...GYM_SIZE, ...(p.width ? { W: p.width } : {}), ...(p.depth ? { D: p.depth } : {}), ...(p.height ? { H: p.height } : {}) };
  const L = (bx, bz, y = 0) => [+(bx - W / 2).toFixed(3), y, +(bz - D / 2).toFixed(3)];
  const S = (bx, bz, fx, fz, y = 0) => [...L(bx, bz, y), fx, fz];
  const row = (n, f) => Array.from({ length: n }, (_, k) => f(k));
  const nodes = {
    outL: L(-2, D + 2.4), outR: L(W + 2, D + 2.4), out: L(14, D + 1.6), in: L(14, D - 1.4), lobby: L(14, D - 6.5),
    desk: L(10.6, D - 3.1), chM: L(8.2, D - 4), chMi: L(5.6, D - 4), chW: L(8.2, D - 10), chWi: L(5.6, D - 10),
    aisleW: L(11, 16.2), aisleC: L(19, 16.2), aisleE: L(28, 16.2), warm: L(19.5, 12.6), gapE: L(15.9, 9.6), gapW: L(1.6, 12.4),
    train: L(8.5, 12.6), bW: L(5, 7.9), bC: L(12.5, 7.9), bE: L(20, 7.9), rW: L(27, 6.2), rC: L(32.5, 6.2), rE: L(38.5, 6.2), rBench: L(34, 11.4),
    barW: L(28.4, 22.6), barQ: L(32.6, 23.3), barE: L(42.6, 23.6), tW: L(28.6, 26.6), tE: L(42.4, 26.6), behindE: L(42.8, 20.0), behind: L(36, 19.9),
  };
  const edges = [
    ['outL', 'out'], ['outR', 'out'], ['out', 'in'], ['in', 'lobby'], ['in', 'desk'], ['lobby', 'desk'], ['lobby', 'chM'], ['desk', 'chM'], ['chM', 'chMi'], ['lobby', 'chW'], ['chW', 'chWi'],
    ['lobby', 'aisleW'], ['lobby', 'aisleC'], ['aisleW', 'aisleC'], ['aisleC', 'aisleE'], ['aisleW', 'train'], ['train', 'gapW'], ['aisleC', 'warm'], ['warm', 'gapE'], ['aisleC', 'gapE'],
    ['gapE', 'bC'], ['gapE', 'bE'], ['gapW', 'bW'], ['bW', 'bC'], ['bC', 'bE'], ['bE', 'rW'], ['rW', 'rC'], ['rC', 'rE'], ['aisleE', 'rW'], ['aisleE', 'rBench'], ['rBench', 'rC'], ['rBench', 'rE'],
    ['lobby', 'barW'], ['aisleE', 'barW'], ['barW', 'barQ'], ['barW', 'tW'], ['barQ', 'tW'], ['tW', 'tE'], ['tE', 'barE'], ['barQ', 'barE'], ['barE', 'behindE'], ['behindE', 'behind'],
  ];
  // the tables of the café by the front windows: four seats each
  const tables = [];
  for (const bx of [26.6, 31.2, 35.8, 40.4])
    for (const bz of [25.2, 28.2]) {
      const c = L(bx, bz, 0.74);
      tables.push({
        c,
        seats: [S(bx - 0.72, bz, 1, 0, 0.47), S(bx + 0.72, bz, -1, 0, 0.47), S(bx, bz - 0.72, 0, 1, 0.47), S(bx, bz + 0.72, 0, -1, 0.47)],
        via: 'tW',
      });
    }
  const benches = [
    ...row(10, (k) => ({ s: S(3.6 + k * 1.05, 8.75, 0, -1, 0.45), via: k < 4 ? 'bW' : k < 7 ? 'bC' : 'bE', watch: 'boulder' })),
    ...row(12, (k) => ({ s: S(25.8 + k * 1.3, 12.2, 0, -1, 0.45), via: 'rBench', watch: 'rope' })),
  ];
  const changing = {
    m: { spots: row(5, (k) => S(1.1, D - 5.6 + k * 1.0, 1, 0)), via: 'chMi', room: [L(0, D - 6.2), L(7, D)] },
    w: { spots: row(5, (k) => S(1.1, D - 11.6 + k * 1.0, 1, 0)), via: 'chWi', room: [L(0, D - 12.2), L(7, D - 6.2)] },
  };
  const deskCounter = [L(8.4, D - 4.6), L(12.2, D - 3.9)];
  const barCounter = [L(30, 21.0, 1.05), L(41, 21.8, 1.05)], barBack = [L(30, 18.1), L(43.6, 18.8)];
  const trainFrame = [L(2.6, 9.0), L(15.0, 9.5)];
  const buckets = [L(1.4, 6.2, 0.35), L(10.2, 6.4, 0.35), L(19.4, 6.4, 0.35), L(29.8, 3.2), L(35.6, 3.4), L(42.6, 4.0)];
  // what stands on the floor that no one walks through (FEAT-306: the walkers' paths round their boxes, sim/climbGym.js
  // aroundProps): [x0, z0, x1, z1] in the model's frame, as build() below makes them; a table with its four chairs one box
  const rect = (a, b) => [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])];
  const props = [
    // (a row of benches one box: no squeezing between two)
    { k: 'benches', r: rect([benches[0].s[0] - 0.5, 0, benches[0].s[2] - 0.2], [benches[9].s[0] + 0.5, 0, benches[9].s[2] + 0.2]) },
    { k: 'benches', r: rect([benches[10].s[0] - 0.5, 0, benches[10].s[2] - 0.2], [benches[21].s[0] + 0.5, 0, benches[21].s[2] + 0.2]) },
    ...Object.values(changing).flatMap((c) => [
      { k: 'changing bench', r: rect([c.room[0][0] + 0.3, 0, c.room[0][2] + 0.2], [c.room[0][0] + 0.75, 0, c.room[1][2] - 0.4]) },
      { k: 'lockers', r: rect([c.room[0][0] + 1.6, 0, c.room[0][2] + 0.15], [c.room[1][0] - 0.6, 0, c.room[0][2] + 0.65]) },
    ]),
    { k: 'desk', r: rect(...deskCounter) },
    { k: 'bar counter', r: rect(...barCounter) },
    { k: 'back counter', r: rect(...barBack) },
    { k: 'training frame', r: rect(trainFrame[0], [trainFrame[1][0] - 3.6, 0, trainFrame[1][2] - 0.2]) },
    ...tables.map((T) => ({ k: 'table', r: rect([T.c[0] - 0.98, 0, T.c[2] - 0.98], [T.c[0] + 0.98, 0, T.c[2] + 0.98]) })),
    ...buckets.map((q) => ({ k: 'bucket', r: rect([q[0] - 0.15, 0, q[2] - 0.15], [q[0] + 0.15, 0, q[2] + 0.15]) })),
  ];
  return {
    W, D, H,
    nodes, edges, props,
    door: { x: L(14, D)[0], w: 2.2, h: 2.6, z: D / 2 },
    // the street in front (members come along it from either end), the pavement's level 0
    street: { z: L(0, D + 2.4)[2], x0: L(-2, 0)[0], x1: L(W + 2, 0)[0] },
    desk: { staff: S(10.2, D - 5.1, 0, 1), member: S(10.4, D - 3.3, 0, -1), counter: deskCounter, via: 'desk' },
    // the changing rooms (men's by the front, women's behind): their spots on the benches by the lockers
    changing,
    warm: row(6, (k) => ({ s: S(16.8 + (k % 3) * 2.1, 11 + Math.floor(k / 3) * 2.2, 0, -1), via: 'warm' })),
    benches,
    // the training area: the frame along bz 9.4 (hangboards, the campus board), the system board in it (GYM_WALLS 'board')
    train: {
      frame: trainFrame,
      hang: row(3, (k) => ({ s: S(3.6 + k * 1.3, 10.0, 0, -1), bar: L(3.6 + k * 1.3, 9.38, 2.28), via: 'train' })),
      campus: { s: S(8.9, 10.25, 0, -1), board: [L(8.0, 9.4), L(9.8, 9.4)], via: 'train' },
    },
    mats: [
      { r: [...L(0.8, 0.3).filter((_, i) => i !== 1), ...L(23.9, 6.9).filter((_, i) => i !== 1)], h: 0.35 },
      { r: [...L(10.6, 9.5).filter((_, i) => i !== 1), ...L(14.6, 13.4).filter((_, i) => i !== 1)], h: 0.3 },
      { r: [...L(16, 10).filter((_, i) => i !== 1), ...L(22.8, 14.4).filter((_, i) => i !== 1)], h: 0.02 },
    ],
    // the floors as the hall's file draws them (buildings/climb-gym-hall: render/climbGym.js), each over the ground's
    // level: the polished concrete, the rope walls' rubber, the café's oak boards, the street's pavement (FEAT-267: the
    // people's feet on them, not in them; walk boxes for you, build's walkBodies)
    floors: [
      { r: [...L(0.3, 0.3).filter((_, i) => i !== 1), ...L(W - 0.3, D - 0.3).filter((_, i) => i !== 1)], h: 0.01 },
      { r: [...L(24.2, 0.3).filter((_, i) => i !== 1), ...L(W - 0.3, 9.6).filter((_, i) => i !== 1)], h: 0.03 },
      { r: [...L(24.2, 17.4).filter((_, i) => i !== 1), ...L(W - 0.3, D - 0.3).filter((_, i) => i !== 1)], h: 0.03 },
      { r: [...L(-60, D).filter((_, i) => i !== 1), ...L(W + 60, D + 5).filter((_, i) => i !== 1)], h: 0.12 },
    ],
    bar: {
      staff: S(36.5, 20.0, 0, 1),
      order: S(35.2, 22.45, 0, -1),
      pickup: S(39.0, 22.45, 0, -1),
      queue: row(8, (k) => [...L(34.0 - k * 0.85, 23.2 + (k > 3 ? 0.5 : 0)), 1, 0]),
      // behind the counter: where he makes each drink, washes the glasses
      coffee: S(33.4, 19.4, 0, -1), tap: S(36.8, 19.4, 0, -1), fridge: S(39.6, 19.3, 0, -1), sink: S(31.2, 19.4, 0, -1),
      counter: barCounter, back: barBack,
      via: 'barQ', staffVia: 'behind',
    },
    tables,
    // chalk buckets at the walls' feet
    buckets,
    lights: row(5, (k) => k).flatMap((k) => [L(5 + k * 8.5, 5, H - 0.6), L(5 + k * 8.5, 15, H - 0.6), L(5 + k * 8.5, 24.5, H - 0.6)]),
    // the training frame's sign, the gym's
    sign: { p: L(14, D + 0.05, 5.2), text: GYM_NAME },
  };
}

export default {
  label: 'Climbing gym (a hall with bouldering and rope walls, a bar, its people coming and going)',
  params: {
    part: { value: 'inside', options: ['inside', 'outside'], label: 'Part (inside: the hall, its own place; outside: the building in the city)' },
    width: { value: 44, min: 30, max: 60, step: 1, label: 'Width (m)' },
    depth: { value: 30, min: 24, max: 40, step: 1, label: 'Depth (m)' },
    height: { value: 14, min: 10, max: 18, step: 0.5, label: 'Height (m)' },
    doorTo: { value: '', label: 'Place its door leads into (outside: its inside)' },
    exitTo: { value: '', label: 'Place its door leads out to (inside: ..)' },
    members: { value: 1, min: 0, max: 2, step: 0.1, label: 'How busy (× the hour’s crowd)' },
  },
  build(p) {
    const G = gymLayout(p);
    const { W, D, H } = G;
    const prims = [];
    const box = (a, b, spec) => prims.push({ shape: 'box', min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])], ...spec });
    const carve = (a, b) => box(a, b, { mode: 'carve' });
    const conc = { material: 'concrete', color: [0.62, 0.62, 0.6], anchored: true, hidden: true };
    const clad = { material: 'steel', color: [0.3, 0.33, 0.36], anchored: true, hidden: true };
    const glass = { material: 'glass', color: [0.6, 0.7, 0.75], anchored: true, hidden: true };
    const wood = { material: 'wood', color: [0.72, 0.6, 0.45], anchored: true, hidden: true };
    const steel = { material: 'steel', color: [0.6, 0.62, 0.64], anchored: true, hidden: true };
    const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, t = 0.3;
    const dx = G.door.x;
    if (p.part === 'outside') {
      // the hall's box: cladding, the glass front (the door in it), the roof; hollow (its inside: its own place)
      box([x0, 0, z0], [x1, H, z1], clad);
      carve([x0 + t, 0, z0 + t], [x1 - t, H - t, z1 - t]);
      box([x0 + 12, 0.3, z1 - t], [x1 - 0.5, 4.6, z1], glass);
      carve([dx - G.door.w / 2, 0, z1 - t], [dx + G.door.w / 2, G.door.h, z1]);
      return {
        prims,
        props: [{ type: 'climbGym', p: [0, 0, 0], params: { part: 'outside', W, D, H, door: G.door, sign: G.sign } }],
        portals: p.doorTo ? [{ p: [dx, 0, z1 + 0.7], r: 1.0, to: p.doorTo, label: `Door: into the climbing gym (${GYM_NAME})`, arrive: { p: [dx, 0, z1 + 1.9], yaw: Math.PI / 2 } }] : [],
      };
    }
    // ---- the shell: walls, the roof, the glass front, the door
    box([x0, 0, z0], [x1, H, z0 + t], conc);
    box([x0, 0, z0], [x0 + t, H, z1], conc);
    box([x1 - t, 0, z0], [x1, H, z1], conc);
    box([x0, H - t, z0], [x1, H, z1], clad);
    box([x0, 0, z1 - t], [x0 + 12, H, z1], conc);
    box([x0 + 12, 0, z1 - t], [x1, 0.3, z1], conc);
    box([x0 + 12, 0.3, z1 - t], [x1, 4.6, z1], glass);
    box([x0 + 12, 4.6, z1 - t], [x1, H, z1], clad);
    carve([dx - G.door.w / 2, 0, z1 - t], [dx + G.door.w / 2, G.door.h, z1]);
    box([dx - G.door.w / 2, 0, z1 - t], [dx + G.door.w / 2, G.door.h, z1], { material: 'aluminium', color: [0.85, 0.88, 0.92], density: 0.04, door: 'gym door', doorRig: 'hinged', doorOpen: false });
    // ---- the changing rooms: their partition walls (doors in them), lockers, benches
    const part = { material: 'plaster', color: [0.86, 0.85, 0.82], anchored: true, hidden: true };
    const cm = G.changing.m.room, cw = G.changing.w.room;
    box([cw[0][0], 0, cw[0][2]], [cw[1][0], 2.8, cw[0][2] + 0.12], part);
    box([cm[0][0], 0, cm[0][2] - 0.06], [cm[1][0], 2.8, cm[0][2] + 0.06], part);
    for (const [r, door] of [[cm, G.nodes.chM], [cw, G.nodes.chW]]) {
      box([r[1][0] - 0.12, 0, r[0][2]], [r[1][0], 2.8, r[1][2] - (r === cm ? t : 0)], part);
      carve([r[1][0] - 0.12, 0, door[2] - 0.5], [r[1][0], 2.2, door[2] + 0.5]);
      box([r[0][0] + 0.3, 0, r[0][2] + 0.2], [r[0][0] + 0.75, 0.45, r[1][2] - 0.4], wood); // the bench
      box([r[0][0] + 1.6, 0, r[0][2] + 0.15], [r[1][0] - 0.6, 1.9, r[0][2] + 0.65], steel); // the lockers
    }
    // ---- the reception desk
    box(G.desk.counter[0], [G.desk.counter[1][0], 1.1, G.desk.counter[1][2]], wood);
    // ---- the mats (thick foam), the training frame, the benches
    for (const M of G.mats) if (M.h > 0.05) box([M.r[0], 0, M.r[1]], [M.r[2], M.h, M.r[3]], { material: 'foam', color: [0.15, 0.3, 0.5], anchored: true, hidden: true });
    const tf = G.train.frame;
    box([tf[0][0], 0, tf[0][2]], [tf[1][0] - 3.6, 2.6, tf[1][2] - 0.2], wood);
    for (const B of G.benches) box([B.s[0] - 0.5, 0, B.s[2] - 0.2], [B.s[0] + 0.5, 0.45, B.s[2] + 0.2], wood);
    // ---- the bar: the counter, the back counter (the machine, the tap, the fridge, the washer), tables
    const bc = G.bar.counter, bb = G.bar.back;
    box([bc[0][0], 0, bc[0][2]], [bc[1][0], 1.05, bc[1][2]], wood);
    box([bb[0][0], 0, bb[0][2]], [bb[1][0], 0.92, bb[1][2]], steel);
    box([G.bar.fridge[0] - 0.4, 0, bb[0][2]], [G.bar.fridge[0] + 0.4, 2.0, bb[1][2]], steel);
    const seats = [];
    for (const T of G.tables) {
      box([T.c[0] - 0.4, 0, T.c[2] - 0.4], [T.c[0] + 0.4, 0.74, T.c[2] + 0.4], wood);
      for (const s of T.seats) seats.push({ p: s.slice(0, 3), facing: [s[3], 0, s[4]] });
    }
    // (what you walk on that a 0.3 m voxel cannot give: the mats' tops, the floors' (sim/walkBodies.js); `ground`: they stand
    // on the floor, the ragdolls lie on them too, physics/voxelCollider.js fromWorld floors, FEAT-267)
    const walk = [...G.mats, ...G.floors].map((M) => ({ min: [M.r[0], 0, M.r[1]], max: [M.r[2], M.h, M.r[3]], kind: 'floor' }));
    return {
      prims,
      seats,
      walkBodies: [{ id: 'climbGymFloors', boxes: walk, origin: [0, 0, 0], yaw: 0, ground: true }],
      props: [{ type: 'climbGym', p: [0, 0, 0], params: { part: 'inside', ...G } }],
      climbGyms: [{ ...G, members: p.members ?? 1 }],
      portals: p.exitTo ? [{ p: [dx, 0, z1 + 0.6], r: 0.9, to: p.exitTo, label: 'Door: out to the street', arrive: { p: [dx, 0, z1 - 1.4], yaw: -Math.PI / 2 } }] : [],
    };
  },
};
