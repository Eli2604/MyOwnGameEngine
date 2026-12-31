/**
 * The harbour village's props (the Fantasy world, the bee meadow, the yards): what stands about a fishing village's
 * square and landing. One model, by `kind`:
 *
 *   barrel    one to four barrels (oak staves, iron hoops), their lids on or off
 *   crate     a stack of slatted crates
 *   cart      a two-wheeled hand cart, its shafts down on the ground, sacks or hay on it
 *   well      a round well of stones under a little roof, a winch, its rope and bucket
 *   fence     split-rail fence on posts along x, as long as it is
 *   woodpile  split logs stacked between end posts, a chopping block with its axe
 *   sacks     a heap of grain sacks
 *   lantern   a lantern on a post with an iron arm
 *   stall     a market stall: a counter under a striped awning, baskets of produce
 *   forge     the smith's open-fronted forge: hearth, hood and chimney, bellows, anvil, trough
 *   hive      straw bee skeps (one to three) on a plank bench, their entrances to +z (its bees: sim/insects.js)
 *   dung      a heap of manure (the flies round it: sim/insects.js)
 *   cobbles   a cobbled way: stones laid along a line (drawn only; the ground is the land's)
 *
 * Each (but the cobbles) is a file, its source (FEAT-200, PLAN3 HN; the user's decision of 2026-12-19: one file a
 * prop): public/library/objects/props/village/<kind> (VILLAGE_PROP_FILES), made by git e0001b44:scripts/makePropFiles.mjs from the
 * code that drew them at seed 1. Its voxels are its file's (models/buildingFile.js buildingPrims: hidden, what it is
 * made of: oak, steel, stone, fabric, straw); render/villageDrawing.js draws its drawing over them (buildingDrawing),
 * following them as they burn, char and fall. The per-placement seed is gone: what varies from one placement to the
 * next is its parameters (VILLAGE_PROP_PARAMS, the file's `params` too), kept in the scene and set in the editor or
 * by the assistant (setParams): a count, the barrels' lids, the cart's load, the stall's stripes, the logs left on the
 * woodpile, the fence's length, a tint; laid out by the file's layout (`when` on a parameter, repeats along the
 * length). Frame: origin at the middle of the footprint on the ground.
 *
 * A cart that moves (`moves` 'hitched', FEAT-246): hitched to a horse that walks it round a circle `round` m across the
 * placement's middle (0: the horse stands in its shafts), its load on its wheels, its ruts and the horse's hoof prints in
 * the ground (sim/groundProps.js, the rig ground-props#cart on this same file's object, props/village/cart; models/
 * groundProp.js groundPropSpec): no voxels then, drawn where the sim has it (render/groundProps.js).
 *
 * Kept in code (FEAT-200 WP-MODELFILES3, docs/plans/history/code-to-files.md): one type of thirteen kinds built three
 * ways (the cobbles drawn along a way, no voxels; a hitched cart a moving prop of the sim, library/models/groundProp.json; the
 * rest its kind's file laid by its kind's own parameters, clamped and rounded, the fence's bays worked out of its
 * length), and its kinds' tables (PROP_KINDS, VILLAGE_PROP_FILES, VILLAGE_PROP_PARAMS, propCtx) are read by the
 * tests (village, villagePropFiles, insects). Splitting it a model file a kind would change every scene's type.
 * Its numbers: src/files/rules/villageProps.json.
 */
import { buildingPrims, buildingPoints } from './buildingFile.js';
import { groundPropSpec, groundPropBuilt } from '../sim/groundProps.js';
import PROPS from '../files/rules/villageProps.json' with { type: 'json' };

export const PROP_KINDS = ['barrel', 'crate', 'cart', 'well', 'fence', 'woodpile', 'sacks', 'lantern', 'stall', 'forge', 'cobbles', 'hive', 'dung'];

/** Each prop's file (all but the cobbles). */
export const VILLAGE_PROP_FILES = Object.fromEntries(PROP_KINDS.filter((k) => k !== 'cobbles').map((k) => [k, `props/village/${k}`]));

const TINT = { value: '#ffffff', color: true, label: 'Tint (its colours times this)' };
const count = (value, max, what) => ({ value, min: 1, max, step: 1, label: `How many ${what}` });
/** Each prop's parameters (its file's `params`; the editor's controls, the assistant's describe and setParams). */
export const VILLAGE_PROP_PARAMS = {
  barrel: { count: count(2, 4, 'barrels'), lids: { value: 'as made', options: ['as made', 'on', 'off'], label: 'Lids (as made: some off)' }, tint: TINT },
  crate: { count: count(3, 5, 'crates'), tint: TINT },
  sacks: { count: count(4, 6, 'sacks'), tint: TINT },
  hive: { count: count(2, 3, 'skeps'), tint: TINT },
  cart: { load: { value: 'sacks', options: ['sacks', 'hay'], label: 'Cart load' }, tint: TINT },
  fence: { length: { value: 4, min: 1, max: 60, step: 0.25, label: 'Length (m)' }, tint: TINT },
  woodpile: { logs: { value: 84, min: 0, max: 84, step: 1, label: 'Logs on the pile' }, tint: TINT },
  stall: { stripes: { value: 'red', options: ['red', 'blue'], label: 'Awning stripes' }, tint: TINT },
  well: { tint: TINT },
  lantern: { tint: TINT },
  forge: { tint: TINT },
  dung: { tint: TINT },
};

/** The layout's context of a placement's params (clamped to its file's ranges): what its `when`s and repeats read. */
export function propCtx(kind, p = {}) {
  const S = VILLAGE_PROP_PARAMS[kind] ?? {};
  const ctx = {};
  for (const [k, s] of Object.entries(S)) {
    if (k === 'tint') continue;
    let v = p[k] ?? s.value;
    if (s.options) v = s.options.includes(v) ? v : s.value;
    else if (typeof s.value === 'number') v = Math.max(s.min, Math.min(s.max, Number.isFinite(+v) ? (s.step >= 1 ? Math.round(+v) : +v) : s.value));
    ctx[k] = v;
  }
  if (kind === 'fence') {
    // (its bays: a post every 1.25 m or so, the rails stretched to them; the file made at 4 m, three bays: src/files/rules/villageProps.json)
    const F = PROPS.fence;
    const n = Math.max(1, Math.round(ctx.length / F.bay));
    Object.assign(ctx, { n, bay: ctx.length / n, sx: ctx.length / n / (F.madeLength / F.madeBays) });
  }
  return ctx;
}

/** A colour '#rrggbb' as [r, g, b] 0..1. */
export const hexRgb = (c) => {
  const v = parseInt(String(c ?? '#ffffff').replace('#', ''), 16);
  return Number.isFinite(v) ? [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255] : [1, 1, 1];
};

export default {
  label: 'Village prop (barrels, crates, cart, well, fence, woodpile, sacks, lantern, stall, forge, cobbles, bee hive, dung heap)',
  params: {
    kind: { value: 'barrel', options: PROP_KINDS, label: 'What' },
    count: { value: 2, min: 1, max: 6, step: 1, label: 'How many (barrels up to 4, crates 5, sacks 6, a hive’s skeps 3)' },
    lids: VILLAGE_PROP_PARAMS.barrel.lids,
    load: VILLAGE_PROP_PARAMS.cart.load,
    stripes: VILLAGE_PROP_PARAMS.stall.stripes,
    logs: VILLAGE_PROP_PARAMS.woodpile.logs,
    length: { value: 4, min: 1, max: 60, step: 0.25, label: 'Length (a fence; m)' },
    tint: TINT,
    pts: { value: [[-2, 0], [2, 0]], label: 'Cobbles: the way (points x, z)' },
    half: { value: 1, min: 0.3, max: 3, step: 0.05, label: 'Cobbles: half the width (m)' },
    moves: { value: 'no', options: ['no', 'hitched'], label: 'A cart: moves (hitched: a horse walks it round; its ruts)' },
    round: { value: 12, min: 0, max: 80, step: 1, label: 'A cart hitched: the horse’s round (m across; 0: it stands)' },
  },
  build(p, { h }) {
    const kind = p.kind;
    // (drawn in code, no voxels: the cobbles along their way; the landing stage's drawing, models/fantasyIsland.js)
    if (kind === 'cobbles') return { prims: [], props: [{ type: 'village', kind, params: { ...p, layout: { pts: p.pts ?? [[-2, 0], [2, 0]], half: p.half ?? 1 } }, p: [0, 0, 0] }] };
    // (a cart hitched to a horse: a prop of the world that moves, FEAT-246)
    if (kind === 'cart' && p.moves === 'hitched') return groundPropBuilt(groundPropSpec('cart', { round: p.round }));
    const file = VILLAGE_PROP_FILES[kind];
    if (!file) return { prims: [], props: [{ type: 'village', kind, params: { ...p, layout: {} }, p: [0, 0, 0] }] };
    const ctx = propCtx(kind, p);
    const prims = buildingPrims(file, h, ctx);
    if (!prims) console.warn(`villageProp: ${file} is not read (models/buildingFile.js loadBuildingFiles)`);
    // (a hive's entrances: its colonies, sim/insects.js)
    const layout = kind === 'hive' ? { entrances: buildingPoints(file, 'entrance', ctx).map((E) => E.position) } : undefined;
    return { prims: prims ?? [], props: [{ type: 'village', kind, params: { file, ctx, tint: hexRgb(p.tint), ...(layout ? { layout } : {}) }, p: [0, 0, 0] }] };
  },
};
