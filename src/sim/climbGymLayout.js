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
 * wall, some from its front, the café's tables and the benches in rows): a plan of sums. Its numbers and sums are the rules
 * file's (PLAN.layout, WP-MODELFILES8); the code makes the record from them and works out the props' boxes.
 *
 * Pure: no three.js, no DOM.
 */
import PLAN from '../files/rules/climbGymPlan.json' with { type: 'json' };
import { layoutExpr } from '../rig/rigLayout.js';

export const GYM_SIZE = PLAN.size;
/** The gym's name, over its door. */
export const GYM_NAME = PLAN.name;
/** Its walls to climb (see the head of this file; the scene files keep the same settings: portCity.scene.json, zone climbGym). */
export const GYM_WALLS = PLAN.walls;
/** The quickdraws up a lead route: the first clip's height, then one every so many metres to the anchor. */
export const LEAD_CLIPS = PLAN.leadClips;

/** A plan's template made a record (src/files/rules/climbGymPlan.json _layout: the sums, points, spots and repeats it says). */
function planOf(v, ctx, L, S) {
  if (typeof v === 'string') return v[0] === '$' || v[0] === '=' ? layoutExpr(v[0] === '=' ? v.slice(1) : v, ctx) : v;
  if (Array.isArray(v)) return v.map((x) => planOf(x, ctx, L, S));
  if (!v || typeof v !== 'object') return v;
  const at = (a) => a.map((x) => planOf(x, ctx, L, S));
  if (v.L) return L(...at(v.L));
  if (v.S) return S(...at(v.S));
  if (v.Lx) return L(...at(v.Lx))[0];
  if (v.Lz) return L(...at(v.Lz))[2];
  if (v.LR) {
    const [x0, z0, x1, z1] = at(v.LR);
    return [...L(x0, z0).filter((_, i) => i !== 1), ...L(x1, z1).filter((_, i) => i !== 1)];
  }
  if (v['@ref']) return PLAN[v['@ref']];
  if (v['@concat']) return v['@concat'].flatMap((x) => planOf(x, ctx, L, S));
  if (v['@row'] != null) {
    const out = Array.from({ length: v['@row'] }, (_, k) => planOf(v.item, { ...ctx, k }, L, S));
    return v.flat ? out.flat() : out;
  }
  if (v['@each']) {
    const names = Object.entries(v['@each']);
    const out = [];
    const each = (i, c) => {
      if (i === names.length) return out.push(planOf(v.item, c, L, S));
      for (const x of names[i][1]) each(i + 1, { ...c, [names[i][0]]: x });
    };
    each(0, ctx);
    return out;
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, planOf(x, ctx, L, S)]));
}

/**
 * Where everything is, in the model's frame ([x, y, z]; spots [x, y, z, fx, fz]: where one stands or
 * sits and which way he faces). Plain numbers, the same each call; the numbers PLAN.layout's.
 */
export function gymLayout(p = {}) {
  const { W, D, H } = { ...GYM_SIZE, ...(p.width ? { W: p.width } : {}), ...(p.depth ? { D: p.depth } : {}), ...(p.height ? { H: p.height } : {}) };
  const L = (bx, bz, y = 0) => [+(bx - W / 2).toFixed(3), y, +(bz - D / 2).toFixed(3)];
  const S = (bx, bz, fx, fz, y = 0) => [...L(bx, bz, y), fx, fz];
  const T = PLAN.layout, ctx = { W, D, H };
  const plan = (k) => planOf(T[k], ctx, L, S);
  const nodes = Object.fromEntries(Object.entries(T.nodes).map(([k, [bx, bz]]) => [k, L(planOf(bx, ctx, L, S), planOf(bz, ctx, L, S))]));
  const edges = T.edges.map((e) => e.slice());
  const tables = plan('tables');
  const benches = plan('benches');
  const changing = plan('changing');
  const desk = plan('desk'), bar = plan('bar'), train = plan('train');
  const deskCounter = desk.counter, barCounter = bar.counter, barBack = bar.back, trainFrame = train.frame;
  const buckets = plan('buckets');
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
    door: plan('door'),
    street: plan('street'),
    desk,
    changing,
    warm: plan('warm'),
    benches,
    train,
    mats: plan('mats'),
    floors: plan('floors'),
    bar,
    tables,
    buckets,
    lights: plan('lights'),
    sign: plan('sign'),
  };
}
