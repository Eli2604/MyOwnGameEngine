/**
 * The climbing gym's plan (PLAN3 DR; WP-MODELFILES5B moved it here from models/climbGym.js, whose model is a file now:
 * public/library/models/climbGym.json): where everything in the hall is, from its numbers in src/files/rules/climbGymPlan.json
 * (its size, its name over the door, its walls to climb, the quickdraws up a lead route). The model file lays its voxels
 * from it (models/shapeModel.js `gymLayout`), its life plays on it (sim/climbGym.js), its drawing draws it
 * (render/climbGym.js), the city keeps its footprint clear (world/gen/city/cityMake.js GYM_SIZE), the tests read it.
 *
 * Frame: origin the middle of its footprint on the ground, its front (the door, the street) to +z.
 *
 *   GYM_SIZE     { W, D, H } m: the hall's outer width, depth and height (the model's defaults)
 *   GYM_NAME     its name, over its door
 *   GYM_WALLS    its walls to climb, each a climbRock object (models/climbRock.js, surface 'gym'), in the building's frame
 *                (bx across from its west wall, bz from its back wall; the face looking along +z, its foot at y: on the
 *                mats). use: 'boulder' | 'rope' | 'board' (the training area's system board)
 *   LEAD_CLIPS   the quickdraws up a lead route: the first clip's height, then one every so many metres to the anchor
 *   gymLayout(p) where everything is (p: its width, depth, height; the defaults GYM_SIZE)
 *
 * Why the plan is code (WP-MODELFILES5B): its spots are worked out from the hall's width and depth (some from its back
 * wall, some from its front, the café's tables and the benches in rows): a plan of sums, its numbers to the rules file
 * with the kept generators' (code-to-files.md stage 8).
 *
 * Pure: no three.js, no DOM.
 */
import PLAN from '../files/rules/climbGymPlan.json' with { type: 'json' };

export const GYM_SIZE = PLAN.size;
/** The gym's name, over its door. */
export const GYM_NAME = PLAN.name;
/** Its walls to climb (see the head of this file; the scene files keep the same settings: portCity.scene.json, zone climbGym). */
export const GYM_WALLS = PLAN.walls;
/** The quickdraws up a lead route: the first clip's height, then one every so many metres to the anchor. */
export const LEAD_CLIPS = PLAN.leadClips;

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
