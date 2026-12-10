/**
 * The areas of a world of places, side by side (PLAN3 FS: seamless areas). A scene with zones that
 * have an `origin` (the Port city's harbour, highway and city; the Fantasy world's isle places; the
 * lake house and its neighbours) lays them out in one frame, the world's: each area a box from its
 * origin over its world's size. This holds the rules main.js and render/scenery.js go by, kept free
 * of the page so the tests can run them (test/seamless.test.js):
 *
 *  - which area a point is in, and when a body walking, driving or riding across a border has
 *    crossed it (borderCrossing: once it is a few cm past the edge and over the next area; back
 *    the same way: no flicker on the line);
 *  - an edge with an area behind it is open (openEdge): the walk does not stop at it;
 *  - what crosses is handed over in the next area's frame (shiftPoint, carryCar): the same place
 *    in the world, its motion kept;
 *  - by the camera's distance to each area (gap: to its box, level, 0 inside) and the tier's budget
 *    (render/quality.js TIER_SECTIONS.areas): which neighbours are drawn with their full look, which
 *    coarse, which only as their stand-in; which run their simulation at a lower rate while near, and
 *    which are parked (areaSchedule);
 *  - the memory held by built areas within the tier's budget: the farthest parked ones let go
 *    (areasToDrop).
 *
 * Indoor places, a building's insides and places without an origin (below deck) are not areas of
 * the open world: they are entered by their doors, hatches and ladders as before.
 */

/** The areas of a scene's zones: [{ name, origin, size, min, max }] (world frame, m). */
export function areaBoxes(zones) {
  const out = [];
  for (const [name, z] of Object.entries(zones ?? {})) {
    if (!z?.origin || z.interior || z.indoor || !z.world?.size) continue;
    const o = z.origin;
    const s = z.world.size;
    out.push({ name, origin: o, size: s, min: [o[0], o[1], o[2]], max: [o[0] + s[0], o[1] + s[1], o[2] + s[2]] });
  }
  return out;
}

/** Level distance (m) from point p [x, y, z] to an area's footprint (0 over it). */
export function gapTo(a, p) {
  const dx = Math.max(a.min[0] - p[0], 0, p[0] - a.max[0]);
  const dz = Math.max(a.min[2] - p[2], 0, p[2] - a.max[2]);
  return Math.hypot(dx, dz);
}

/** Is p over area a's footprint, `inset` m in from its edges (negative: out past them)? */
export function over(a, p, inset = 0) {
  return p[0] >= a.min[0] + inset && p[0] <= a.max[0] - inset && p[2] >= a.min[2] + inset && p[2] <= a.max[2] - inset;
}

/**
 * A gap this wide (m) between two areas is bridged: the isle's places lie a metre or few apart (the
 * village and the island 2 m, the castle and the siege 1 m: src/fantasyWorld.js); in it the ground is the
 * nearer area's edge carried on (main.js areaBeyond clamps into it).
 */
export const BRIDGE = 6;

/**
 * The area (not `except`) whose footprint p is over, or within `bridge` m of, the nearest (then the
 * one it is deepest in) first; null: none.
 */
export function areaAt(areas, p, except = null, bridge = BRIDGE) {
  let best = null;
  let bestIn = -Infinity;
  for (const a of areas) {
    if (a.name === except || !over(a, p, -bridge)) continue;
    const depth = over(a, p) ? Math.min(p[0] - a.min[0], a.max[0] - p[0], p[2] - a.min[2], a.max[2] - p[2]) : -gapTo(a, p);
    if (depth > bestIn) {
      best = a;
      bestIn = depth;
    }
  }
  return best;
}

/** How far past the edge (m) a body is before it counts as in the next area (no flicker on the line). */
export const CROSS_MARGIN = 0.05;

/**
 * Has a body at p (world frame) crossed out of area `current` into another (over it, or in a gap nearer to it)? { to, d } with d the
 * next area's origin less this one's (a point's coordinates in the next area's frame are its own
 * less d), or null: still in this one (or past its edge with nothing there: the edge holds).
 */
export function borderCrossing(areas, current, p, margin = CROSS_MARGIN, bridge = BRIDGE) {
  const here = areas.find((a) => a.name === current);
  if (!here || over(here, p, -margin)) return null;
  const to = areaAt(areas, p, current, bridge);
  // (in a gap between two: into the other once nearer to it than to this one by the margin)
  if (!to || gapTo(to, p) > gapTo(here, p) - margin) return null;
  return { to: to.name, d: to.origin.map((v, k) => v - here.origin[k]) };
}

/**
 * The area behind current's edge at p (world frame: a point at or just past the edge), or null:
 * the edge of the world there. The walk does not stop at an open edge (walk/walk.js blocked).
 */
export function openEdge(areas, current, p) {
  const to = areaAt(areas, p, current);
  return to ? to.name : null;
}

/** A point [x, y, z] (or {x, y, z}) moved into the next area's frame (d: borderCrossing's). */
export function shiftPoint(p, d) {
  if (!p) return p;
  if (Array.isArray(p) || ArrayBuffer.isView(p)) {
    p[0] -= d[0];
    p[1] -= d[1];
    p[2] -= d[2];
  } else {
    p.x -= d[0];
    p.y -= d[1];
    p.z -= d[2];
  }
  return p;
}

/**
 * A car driven across the border handed over to the next area's world (`to`; `from` the one it
 * leaves; d: borderCrossing's): the same car (its motion, its engine, who is in it, its damage
 * state as numbers) in the next area's frame. Its voxels stay behind in the area it left as they
 * are cleared there (`clear(i)` for each of its cells: the caller's world.clearVoxel); in the next
 * area it is drawn by its shaped body (render/cars.js: `carried`) and has no voxels of its own (as
 * the city's cars under the world's dynamics: city/traffic.js makePhysics). Returns the car.
 */
export function carryCar(c, from, to, d, clear = null) {
  if (c.body && clear) {
    const w = from;
    for (let i = 0, n = w.N ?? 0; i < n; i++) if (w.owner?.[i] === c.owner && w.mat?.[i]) clear(i);
  }
  c.x -= d[0];
  c.y -= d[1];
  c.z -= d[2];
  if (c.x0 != null) c.x0 -= d[0];
  if (c.z0 != null) c.z0 -= d[2];
  for (const q of c.lap?.points ?? []) {
    q.x -= d[0];
    q.z -= d[2];
  }
  c.body = null;
  c.owner = -1;
  c.carried = true;
  c.drive = null; // (a route of its world's: none in the next)
  from.cars = (from.cars ?? []).filter((q) => q !== c);
  (to.cars ??= []).push(c);
  c.world = to;
  to._carCtx = null; // (its context made again with the next area's world)
  return c;
}

/** Bytes held by a built world's arrays (a simulation's grids: what keeping an area built costs). */
export function worldBytes(w) {
  if (!w) return 0;
  let b = 0;
  const seen = new Set();
  for (const v of Object.values(w))
    if (ArrayBuffer.isView(v) && !seen.has(v.buffer)) {
      seen.add(v.buffer);
      b += v.buffer.byteLength;
    }
  return b;
}

/**
 * What each area other than `current` gets this frame, by the camera's gap to it (cam in the world
 * frame) and the tier's budget A (render/quality.js TIER_SECTIONS.areas):
 *   draw   'full' (its own look: smooth surface, props, trees, lights; at most A.full of them, the
 *          nearest within A.fullNear m), 'coarse' (its coarse voxels and objects: render/scenery.js
 *          level 1, out to A.coarseFar m), 'proxy' (its stand-in columns or placeholder)
 *   run    steps a second its simulation is given while within A.simNear m (A.simHz; 0: parked,
 *          frozen as it was left); the area you are in runs at the full rate
 * `prev` the last schedule (its 'full' ones keep it out to 1.15 × A.fullNear: no flicker).
 * Returns Map name -> { gap, draw, run }.
 */
export function areaSchedule(areas, current, cam, A, prev = null) {
  const list = areas.filter((a) => a.name !== current).map((a) => ({ a, gap: gapTo(a, cam) }));
  list.sort((x, y) => x.gap - y.gap);
  const out = new Map();
  let full = 0;
  for (const { a, gap } of list) {
    const was = prev?.get(a.name)?.draw === 'full';
    const near = gap < (A.fullNear ?? 0) * (was ? 1.15 : 1);
    let draw = 'proxy';
    if (near && full < (A.full ?? 0)) {
      draw = 'full';
      full++;
    } else if (gap < (A.coarseFar ?? Infinity)) draw = 'coarse';
    const run = gap < (A.simNear ?? 0) ? A.simHz ?? 0 : 0;
    out.set(a.name, { gap, draw, run });
  }
  return out;
}

/**
 * The built areas to let go to keep within the budget (bytes): entries [{ name, gap, bytes,
 * keep }] (keep: the one you are in, one running near, one a crossing is waiting on: never). The
 * farthest go first, and only those past `far` m; what is left may still be over the budget.
 */
export function areasToDrop(entries, budget, far = 0) {
  let total = entries.reduce((s, e) => s + (e.bytes ?? 0), 0);
  const out = [];
  const cand = entries.filter((e) => !e.keep && e.gap >= far).sort((a, b) => b.gap - a.gap);
  for (const e of cand) {
    if (total <= budget) break;
    out.push(e.name);
    total -= e.bytes ?? 0;
  }
  return out;
}

/**
 * The steps a running neighbour is owed this frame (a rate of `hz` steps a second; acc: its
 * carried remainder, kept by the caller): at most one a frame, so a neighbour never doubles a frame.
 */
export function nearSteps(acc, dt, hz) {
  if (!(hz > 0)) return { steps: 0, acc: 0 };
  acc += dt * hz;
  if (acc < 1) return { steps: 0, acc };
  return { steps: 1, acc: Math.min(1, acc - 1) };
}
