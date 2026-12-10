import { MAT, MATERIALS } from './materials.js';
import { F_LIQUID, F_HIDDEN, F_BROKEN, F_FALLING } from './world.js';
import { isGround } from './groundEdit.js';
import { iceBears } from './ice.js';
import { bodyFloorAt } from './walkBodies.js';

/**
 * "What is at this point": the one ground and water lookup (PLAN3 EC; docs/engine/sim-core.md).
 *
 * Every piece that asks how high the ground is under (x, z) — a car's wheel, a tank's track, a
 * dragon landing, a bird perching, a flare falling, a loose thing in a whirlpool, a tornado's
 * scour, the ground cover laid, the editor's outlines, a man's floor — asks groundAt with the
 * options that say what it stands on; every piece that asks where the water is asks waterAt
 * (sim/waterBody.js waterBody). So two things at one spot stand on the same ground unless they
 * say why not.
 *
 *   groundAt(w, x, z, opts) → { y, kind, material, mat, i, owner, rubble, water, normal, slope } | null
 *
 * What counts as ground (the rules, in the order a column is read down from `from`):
 *  - air: no.
 *  - liquid (water, a spilt fuel, molten metal: a material of fluidity ≥ 0.95 or a voxel flagged
 *    F_LIQUID): no, unless `liquid` (then its top is the ground: kind 'water' or 'liquid'); the
 *    water over the ground found is reported as `water` (m) either way. Water under ice that bears
 *    `load` kg is the ice's floor (kind 'ice').
 *  - a vehicle's own voxels (w.carOwners) and a boat's (w.floats' owners), and what lies on them (a
 *    brick on a car's roof): no, while `through` has 'vehicles' / 'boats' (both by default); asked
 *    for (through without them) they are ground, kind 'deck' (a car's wheels see through the cars,
 *    not a ferry's deck).
 *  - a tree's voxels (its owner in w.trees) and what a walker pushes through (leaves, needles,
 *    twigs, a tree's thin wood, hung cloth's own thin hidden voxels: sim/undergrowth.js plantAt): no, while `through` has 'trees' /
 *    'plants' (both by default); asked for, kind 'tree' / 'plant'. Tall grass (the blades standing
 *    over the turf): no, while `through` has 'grass' (by default: a wheel flattens it); a man, an
 *    animal and a dragon stand on its top as they always have (their `through` 'plants').
 *  - a voxel drawn as a mesh (F_HIDDEN, a wall torch): ground unless `through` has 'hidden'.
 *  - rubble (F_BROKEN: what broke away and lies where it landed) and what is falling (F_FALLING):
 *    ground (kind 'rubble'), unless `solidOnly`.
 *  - `natural`: only the terrain's materials (sim/groundEdit.js GROUND_NAMES) count: the ground
 *    under a building (a quake's, a tornado's).
 *  - everything else solid is ground: kind 'ground' (terrain materials) or 'structure' (a floor,
 *    a roof, a wall's top, a bridge's deck).
 *  - lake and sea ice (sim/ice.js) that bears `load` kg over the ground found: kind 'ice', its top.
 *  - a walk body's floor (sim/walkBodies.js: a railway car, a station's stairs) higher than the
 *    voxels' ground, under `from`: kind 'body' (unless `bodies: false`).
 *  - the sea (w.sea, not in a vacuum, not a ship's own sea): over ground lower than its level it
 *    is reported as `water`; with `liquid` it is the ground, kind 'sea' (and past the world's edge
 *    or over an empty column too).
 * Nothing found (off the world, an empty column, nothing within `depth`): null — the caller says
 * what that means (0, the sea's level, −∞, its own height): no hidden 0.
 *
 * opts: {
 *   from (m, default the world's top: look down from this height: under a bridge, a roof, a crown),
 *   depth (m, default ∞: look no further down than this from `from`),
 *   through ('vehicles' | 'boats' | 'trees' | 'plants' | 'grass' | 'hidden' | an array or a list
 *            of them | 'none'; default 'vehicles,boats,trees,plants,grass'),
 *   owners (a Set of more owners seen through: a boat's own hull), skip(i, m) (more voxels seen through),
 *   solidOnly, natural, liquid, ice (default true), load (kg the ice must bear, default 80),
 *   bodies (default true), sea (default true), normal (compute normal and slope: 4 more lookups)
 * }
 * The scan starts at the column's top (w.colTop, kept by the world) when that is under `from`;
 * a column of terrain is a few voxel reads. normal: [nx, ny, nz] of the ground's surface by
 * central differences over the neighbouring columns; slope: its rise over run (tan of the angle).
 *
 *   waterAt(w, x, z, opts) (sim/waterBody.js, the same function as waterBody): { kind, surface, bed,
 *   depth, flow, open, mat, i } | null: the one water model (the sea, a lake, a pond, a river, a
 *   puddle; a vehicle's hull in it seen through). It lives with the water's interactions it uses
 *   (the splash, the wake); a low module that cannot import those (the car's chain: sim/shake.js,
 *   sim/stirrers.js) reads the water from groundAt: `water` (m over the ground), `liquid` (its top).
 *
 * This module imports only the materials, the world's flags, the ice and the walk bodies: anything
 * may import it.
 */

const NAME = MATERIALS.map((m) => m.name);
const LIQ_M = Uint8Array.from(MATERIALS, (m) => ((m.fluidity ?? 0) >= 0.95 ? 1 : 0));
const LEAF_M = Uint8Array.from(NAME, (n) => (n === 'leaves' || n === 'needles' ? 1 : 0));
const WOOD_M = Uint8Array.from(NAME, (n) => (['wood', 'bark', 'oak', 'willow', 'pine', 'deadWood', 'twigs'].includes(n) ? 1 : 0));
const GRASS = MAT.grass;
const TWIGS = MAT.twigs;
const WATER = MAT.water;

/** A tree's wood thinner than this (the voxel's filled share) is a twig: it gives, it snaps. */
export const TWIG_DENS = 0.35;
/**
 * Hung cloth's own voxels (a curtain's, the wash's: drawn as cloth of the line simulation, sim/lines.js; their voxels
 * hidden, a fraction of a millimetre thick, there for the fire): a body goes through them as through leaves (the
 * cloth itself parts round him: sim/lines.js bodiesOf; PLAN3 EX). Thinner than this share of the voxel.
 */
export const CLOTH_DENS = 0.2;
const CLOTH_M = Uint8Array.from(NAME, (n) => (n === 'cotton' || n === 'polyester' ? 1 : 0));

/** The trees' owners (cached by the list's length). */
export function treeOwners(w) {
  const T = w.trees ?? [];
  if (w._plantOwners?.n !== T.length) w._plantOwners = { n: T.length, set: new Set(T.map((t) => t.owner)) };
  return w._plantOwners.set;
}

/** The boats' owners (cached by the list's length). */
function floatOwners(w) {
  const F = w.floats;
  if (!F?.length) return null;
  if (w._floatOwn?.n === F.length) return w._floatOwn.s;
  const s = new Set(F.map((f) => f.owner).filter((o) => o != null));
  w._floatOwn = { n: F.length, s };
  return s;
}

/** Is voxel i a vehicle's or a boat's own? */
export function vehicleVoxel(w, i) {
  const o = w.owner?.[i];
  if (o == null || o < 0) return false;
  return !!(w.carOwners?.has(o) || floatOwners(w)?.has(o));
}

/** What voxel i is to a walker: 0 not a plant (or a bough: it stops you), 1 leaves, 2 a twig. */
export function plantAt(w, i) {
  if (i < 0) return 0;
  const m = w.mat[i];
  if (!m) return 0;
  if (LEAF_M[m]) return 1;
  if (m === TWIGS) return 2;
  if (CLOTH_M[m] && w.flags && w.flags[i] & F_HIDDEN && w.dens && w.dens[i] < CLOTH_DENS) return 1; // (hung cloth: pushed aside like leaves)
  if (WOOD_M[m] && w.dens && w.dens[i] < TWIG_DENS && treeOwners(w).has(w.owner[i])) return 2;
  return 0;
}

/** Is material id (or voxel i's) a liquid that is no floor? */
export const isLiquid = (w, i) => LIQ_M[w.mat[i]] === 1 || (w.flags ? (w.flags[i] & F_LIQUID) !== 0 : false);

/** The sea's level at (x, z) (null: none: no sea, a vacuum, a ship's own sea, inside a hull's box w.sea.box). */
export function seaLevelOf(w, x = NaN, z = NaN) {
  const s = w.sea;
  if (!s || w.vacuum || s.ship || !Number.isFinite(s.level)) return null;
  const b = s.box;
  if (b && x > b[0] && x < b[2] && z > b[1] && z < b[3]) return null;
  return s.level;
}

// the `through` option as bits (parsed once per distinct value)
const T_VEH = 1, T_TREE = 2, T_PLANT = 4, T_HID = 8, T_BOAT = 16, T_GRASS = 32;
const T_DEFAULT = T_VEH | T_BOAT | T_TREE | T_PLANT | T_GRASS;
const BITS = { vehicles: T_VEH, boats: T_BOAT, trees: T_TREE, plants: T_PLANT, grass: T_GRASS, hidden: T_HID, none: 0 };
const throughCache = new Map();
function throughBits(t) {
  if (t == null) return T_DEFAULT;
  if (typeof t === 'number') return t;
  let b = throughCache.get(t);
  if (b != null) return b;
  b = 0;
  for (const s of Array.isArray(t) ? t : String(t).split(/[ ,|]+/)) b |= BITS[s] ?? 0;
  if (throughCache.size < 64) throughCache.set(t, b);
  return b;
}
/** The `through` bits (for a caller that calls often: parse once). */
export const THROUGH = { vehicles: T_VEH, boats: T_BOAT, trees: T_TREE, plants: T_PLANT, grass: T_GRASS, hidden: T_HID, none: 0, default: T_DEFAULT, all: T_VEH | T_BOAT | T_TREE | T_PLANT | T_GRASS | T_HID };

const NONE = {};

/**
 * The ground at (x, z): see the module's note. → { y, kind, material, mat, i, owner, rubble,
 * water (m of water over it), normal, slope } or null.
 */
export function groundAt(w, x, z, opts = NONE) {
  const h = w.h;
  if (!w.mat || !(h > 0) || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const nx = w.nx, ny = w.ny, nz = w.nz;
  const cx = Math.floor(x / h), cz = Math.floor(z / h);
  const sea = opts.sea === false ? null : seaLevelOf(w, x, z);
  const liquid = !!opts.liquid;
  if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) {
    // (past an open edge: the ground of the area of the world beyond it, in this one's frame; the walk, the cars and
    // the people go on over the border: w.beyond, main.js areaBeyond; PLAN3 FS)
    const B = w.beyond?.(x, z);
    if (B?.world && B.world !== w) {
      // (in a gap between two areas, a metre or few: its edge carried on, sim/areas.js BRIDGE)
      const S = B.world.size;
      const g = groundAt(B.world, Math.min(Math.max(x - B.d[0], 0), S[0] - 1e-3), Math.min(Math.max(z - B.d[2], 0), S[2] - 1e-3), { ...opts, from: opts.from == null ? undefined : opts.from - B.d[1], skip: null, owners: null });
      if (g) return { ...g, y: g.y + B.d[1], i: -1, owner: -1 };
    }
    return liquid && sea != null ? hit(sea, 'sea', 0, -1, -1, 0, false) : null;
  }
  const from = opts.from ?? Infinity;
  const tb = throughBits(opts.through);
  const owners = opts.owners ?? null, skip = opts.skip ?? null;
  const solidOnly = !!opts.solidOnly, natural = !!opts.natural;
  const load = opts.load ?? 80;
  const iceOk = opts.ice !== false && !!w.ice;
  const veh = tb & T_VEH ? w.carOwners : null;
  const boats = tb & T_BOAT ? floatOwners(w) : null;
  const trees = tb & T_TREE && w.trees?.length ? treeOwners(w) : null;
  const pass = w.passCells ?? null;
  const mat = w.mat, flags = w.flags, own = w.owner;
  // (down from `from`, or the column's top when that is lower: what is over it is air)
  const top = w.colTop && !w.derivedDirty && !w.listDirty ? w.colTop[cx + nx * cz] : ny - 1;
  let y = Math.min(ny - 1, top, from === Infinity ? ny - 1 : Math.floor(from / h));
  // (looked for from under the water's top, its top asked for: up to it)
  if (liquid && y >= 0 && y < top && LIQ_M[mat[cx + nx * (y + ny * cz)]]) while (y < top && LIQ_M[mat[cx + nx * (y + 1 + ny * cz)]]) y++;
  const yEnd = opts.depth != null && from !== Infinity ? Math.max(0, Math.floor((from - opts.depth) / h)) : 0;
  let wTop = null; // (the top of the water over what is found)
  let out = null;
  for (; y >= yEnd; y--) {
    const i = cx + nx * (y + ny * cz);
    const m = mat[i];
    if (!m) {
      if (wTop != null && !liquid) wTop = null; // (air under water: a bridge's deck, an ice roof's hollow)
      continue;
    }
    const f = flags ? flags[i] : 0;
    if (LIQ_M[m] || f & F_LIQUID) {
      // (water under ice that bears: its floor)
      if (wTop == null && iceOk && m === WATER && w.ice.bearsAt?.(w, i, load)) {
        out = hit((y + 1) * h, 'ice', m, i, own ? own[i] : -1, 0, false);
        break;
      }
      if (liquid) {
        out = hit((y + 1) * h, m === WATER ? 'water' : 'liquid', m, i, own ? own[i] : -1, 0, false);
        break;
      }
      wTop ??= (y + 1) * h;
      continue;
    }
    const o = own ? own[i] : -1;
    if (veh || boats) {
      if ((veh && veh.has(o)) || (boats && boats.has(o))) continue;
      // (what lies on a vehicle (debris on a tank's deck, bricks on a car's roof) is not ground)
      if (y > 0) {
        const ob = own[i - nx];
        if (mat[i - nx] && ((veh && veh.has(ob)) || (boats && boats.has(ob)))) continue;
      }
    }
    if (owners && owners.has(o)) continue;
    if (skip && skip(i, m)) continue;
    if (tb & T_PLANT && plantAt(w, i)) continue;
    // (a wall made fluid, sim/passThrough.js: no floor to a walker, as a plant is not)
    if (tb & T_PLANT && pass && pass.has(i)) continue;
    if (tb & T_GRASS && m === GRASS && y > 0 && mat[i - nx] === GRASS) continue; // (tall grass: the blades over the turf)
    if (trees && trees.has(o)) continue;
    if (tb & T_HID && f & F_HIDDEN) continue;
    const loose = (f & (F_BROKEN | F_FALLING)) !== 0;
    if (solidOnly && loose) continue;
    const nat = isGround(m);
    if (natural && !nat) continue;
    let kind;
    if (loose) kind = 'rubble';
    else if (o >= 0 && (w.carOwners?.has(o) || floatOwners(w)?.has(o))) kind = 'deck';
    else if (o >= 0 && w.trees?.length && treeOwners(w).has(o)) kind = 'tree';
    else if (plantAt(w, i)) kind = 'plant';
    else kind = nat ? 'ground' : 'structure';
    out = hit((y + 1) * h, kind, m, i, o, wTop != null ? wTop - (y + 1) * h : 0, (f & F_BROKEN) !== 0);
    break;
  }
  if (out) {
    if (sea != null && out.kind !== 'ice' && sea > out.y && !liquid) out.water = Math.max(out.water, sea - out.y);
    else if (sea != null && liquid && sea > out.y && out.kind !== 'water' && out.kind !== 'liquid') {
      out.water = sea - out.y;
      out.y = sea;
      out.kind = 'sea';
    }
  } else if (sea != null && liquid && from > sea) {
    out = hit(sea, 'sea', 0, -1, -1, 0, false);
  }
  // lake and sea ice over what was found (sim/ice.js: its top, where it bears the load)
  if (iceOk && w.ice.thick && w.ice.surf) {
    const c = cx + nx * cz;
    const I = w.ice;
    if (I.thick[c] > 0.03 && (I.top ? I.top[c] !== -1 : true) && I.surf[c] <= from + h && (!out || I.surf[c] > out.y || (out.kind === 'sea' && I.surf[c] >= out.y)) && iceBears(I.thick[c]) >= load) {
      const below = out;
      out = hit(I.surf[c], 'ice', below?.mat ?? WATER, below?.i ?? -1, -1, 0, false);
      out.material = 'ice';
    }
  }
  // a walk body's floor (a railway car's, a station's) over the voxels' ground
  if (opts.bodies !== false && w.walkBodies?.length) {
    const fb = bodyFloorAt(w, x, z, from === Infinity ? ny * h : from);
    if (fb > -Infinity && (!out || fb > out.y)) out = hit(fb, 'body', 0, -1, -1, 0, false);
  }
  if (out && opts.normal) {
    const o2 = { ...opts, normal: false, from: out.y + 2 * h, depth: 4 + 2 * h };
    const at = (px, pz) => groundAt(w, px, pz, o2)?.y ?? out.y;
    const dx = (at(x + h, z) - at(x - h, z)) / (2 * h), dz = (at(x, z + h) - at(x, z - h)) / (2 * h);
    const L = Math.hypot(dx, 1, dz);
    out.normal = [-dx / L, 1 / L, -dz / L];
    out.slope = Math.hypot(dx, dz);
  }
  return out;
}

function hit(y, kind, m, i, owner, water, rubble) {
  return { y, kind, material: m ? NAME[m] : kind === 'sea' ? 'water' : null, mat: m, i, owner, rubble, water, normal: null, slope: null };
}

/** The ground's height at (x, z) (groundAt's y), or `fallback` where there is none. */
export function groundY(w, x, z, opts = NONE, fallback = null) {
  const g = groundAt(w, x, z, opts);
  return g ? g.y : fallback;
}

/**
 * The ground a vehicle's wheel or track stands on at (x, z), looked for down from `from`: the
 * vehicle's env.ground there (sim/cars.js carEnv: sim/groundContact.js wheelContact over groundTop,
 * this module's groundAt as a wheel sees it), or flat at 0 where there is no env.ground (a test's
 * range). null: none within reach (past the world's edge, a hole deeper than 8 m): the vehicle has
 * nothing under that wheel (it falls; a tank stops at the edge). The cars, the core cars, the SUV,
 * the tank and the bikes all read their ground through this: one ground, one rule for "none".
 */
export function wheelGround(env, x, z, from) {
  if (!env?.ground) return FLAT;
  const g = env.ground(x, z, from);
  return g && Number.isFinite(g.y) ? g : null;
}
const FLAT = Object.freeze({ y: 0, mu: 1, road: true });

/**
 * The top of whatever is at (x, z) (a flyer's height over it, what the rotor's wash meets): anything
 * solid (a roof, a crown, a vehicle), the water's top, the sea (past the edge too); else fallback
 * (default 0).
 */
export function surfaceY(w, x, z, fallback = 0) {
  const g = groundAt(w, x, z, SURFACE);
  return g ? g.y : (seaLevelOf(w, x, z) ?? fallback);
}
const SURFACE = { through: 'none', liquid: true };
