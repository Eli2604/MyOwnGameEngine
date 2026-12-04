/**
 * One navigation (PLAN3 EE; audit §8): one search, one world grid with agent profiles, one way to
 * follow a path. Every piece that finds a way — a guard (ai/enemies.js), a squad (ai/squad.js), a
 * car at the wheel (ai/carDriver.js), the street people and the traffic (city/streets.js,
 * city/indoor.js), the monkeys in their trees (sim/monkeys.js), the climbing gym's people
 * (sim/climbGym.js), a climber reading a face (ai/climbPlan.js), a ship's crew aloft (ship/crew.js),
 * the film script's walks (by the guards' path), the dogs, horses and the groups — searches with
 * `search` here, on its own graph or on the world's grid.
 *
 *   search(o) → R                one A* (Dijkstra with no heuristic): one binary heap, ties first
 *                                pushed first; o: { size (dense integer nodes: typed arrays, pooled)
 *                                | none (any keys: a Map), start | starts [[node, g0]…], goal |
 *                                isGoal(k, g), next(k, add, g) (add(to, cost, via?)), h(k),
 *                                maxNodes (expansions), maxCost, stop(k, g) (true: stop before
 *                                expanding k) }. R: { found, end, expanded, closest (least h
 *                                expanded), g(k), prev(k), via(k), path(k) (nodes start → k) }.
 *   PROFILES, profileOf(a)       who walks or drives: size, step, drop, slope, wading depth, height,
 *                                what it swims, climbs, crushes, opens (below).
 *   navOf(w)                     the world's grid (kept in w._nav, built lazily by tiles): the
 *                                walk layers (every floor in a column: sim/ground.js groundAt, the
 *                                headroom over it, the water on it, what it is) and the drive layer
 *                                (driveGrid: a vehicle's ground, 1 m cells). Kept up to date from
 *                                the world's events (sim/events.js: a door opened or shut, a wall
 *                                down, a blast, a breach, a tree fallen, debris landed) and
 *                                w.navDirty boxes (a gate rammed): the tiles there built again, the
 *                                version moved on (the path cache with it).
 *   navChanged(w, box)           the ground changed in box [x0, z0, x1, z1]: built again there.
 *   pathTo(w, profile, from, to, opts) → { pts, partial, cost, nodes, version } | null
 *                                the way for that profile: the walk layers (on foot, paws, hooves)
 *                                or the drive layer (wheels, tracks); A* with the profile's costs,
 *                                string-pulled; not there: as near as it gets (partial). opts:
 *                                { maxNodes, cache (default true), smooth (default true), cost(x,
 *                                y, z) (an extra: heat, smoke), avoid (a Set of gate indices),
 *                                gates, replan (a last result: kept while the world is the same) }.
 *   addLink(w, a, b, o)          a way the grid cannot see: a ladder, a rope, a window, a climb
 *                                ({ kind, cost, both }): taken by the profiles that do that kind.
 *   walkLattice(from, to, o)     the fine lattice a man plans on near him (0.4 m steps through his
 *                                start, any number of floors): the guards' and the film script's.
 *   steerAlong(a, path, o)       one steering for every kind: the path followed (its next point,
 *                                cutting a corner it can see past) and the others gone round
 *                                (sim/bodies.js avoidOthers) by the profile's radius.
 *   stringPull(pts, clear)       a path's points the straight line between two skips, dropped.
 *
 * Pure logic (no three.js); the costs in w._nav.stats ({ builds, tiles, cells, buildMs, queries,
 * cached, queryMs, nodes }).
 */
import { groundAt } from './ground.js';
import { MATERIALS } from './materials.js';
import { passable } from './undergrowth.js';
import { cursor } from './events.js';
import { initGates, gatePassable } from './gates.js';
import { avoidOthers, BODIES, forNear, meantClose } from './bodies.js';

/* ------------------------------------------------------------------ one search */

/** A binary min-heap of (key, node), ties in the order pushed. */
export class Heap {
  constructor() {
    this.f = [];
    this.s = [];
    this.v = [];
    this.seq = 0;
    this.lastKey = 0;
  }
  get size() {
    return this.v.length;
  }
  clear() {
    this.f.length = this.s.length = this.v.length = 0;
    this.seq = 0;
  }
  push(key, node) {
    const f = this.f, s = this.s, v = this.v;
    let i = v.length;
    const q = this.seq++;
    f.push(key);
    s.push(q);
    v.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[p] < key || (f[p] === key && s[p] < q)) break;
      f[i] = f[p];
      s[i] = s[p];
      v[i] = v[p];
      i = p;
    }
    f[i] = key;
    s[i] = q;
    v[i] = node;
  }
  pop() {
    const f = this.f, s = this.s, v = this.v;
    const top = v[0];
    this.lastKey = f[0];
    const lf = f.pop(), ls = s.pop(), lv = v.pop();
    const n = v.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && (f[c + 1] < f[c] || (f[c + 1] === f[c] && s[c + 1] < s[c]))) c++;
        if (lf < f[c] || (lf === f[c] && ls < s[c])) break;
        f[i] = f[c];
        s[i] = s[c];
        v[i] = v[c];
        i = c;
      }
      f[i] = lf;
      s[i] = ls;
      v[i] = lv;
    }
    return top;
  }
}

// the dense stores, pooled by size (a search's arrays not allocated nor cleared each time: a stamp
// per node says which search wrote it)
const POOL = new Map();
function denseStore(size) {
  let S = POOL.get(size);
  if (!S) {
    if (POOL.size > 6) POOL.clear();
    S = { g: new Float64Array(size), prev: new Int32Array(size), stamp: new Uint32Array(size), closed: new Uint32Array(size), via: new Map(), gen: 0, busy: false };
    POOL.set(size, S);
  }
  if (S.busy) S = { g: new Float64Array(size), prev: new Int32Array(size), stamp: new Uint32Array(size), closed: new Uint32Array(size), via: new Map(), gen: 0, busy: false }; // (a search inside a search)
  S.gen = (S.gen + 1) >>> 0;
  if (S.gen === 0) {
    S.stamp.fill(0);
    S.closed.fill(0);
    S.gen = 1;
  }
  S.via.clear();
  S.busy = true;
  const gen = S.gen;
  return {
    S,
    getG: (k) => (S.stamp[k] === gen ? S.g[k] : Infinity),
    set: (k, g, p, via) => {
      S.stamp[k] = gen;
      S.g[k] = g;
      S.prev[k] = p;
      if (via !== undefined) S.via.set(k, via);
      else if (S.via.size) S.via.delete(k);
    },
    prevOf: (k) => (S.stamp[k] === gen ? S.prev[k] : -1),
    viaOf: (k) => S.via.get(k),
    close: (k) => (S.closed[k] = gen),
    isClosed: (k) => S.closed[k] === gen,
    done: () => (S.busy = false),
    none: -1,
  };
}
function mapStore() {
  const G = new Map(), P = new Map(), V = new Map(), C = new Set();
  return {
    getG: (k) => G.get(k) ?? Infinity,
    set: (k, g, p, via) => {
      G.set(k, g);
      P.set(k, p);
      if (via !== undefined) V.set(k, via);
      else V.delete(k);
    },
    prevOf: (k) => (P.has(k) ? P.get(k) : null),
    viaOf: (k) => V.get(k),
    close: (k) => C.add(k),
    isClosed: (k) => C.has(k),
    done: () => {},
    none: null,
  };
}

/**
 * One A* (see the module's head). Nodes are integers 0..size-1 (o.size: typed arrays) or anything
 * a Map keys. A node popped with a cost above its best is skipped; each node expanded once.
 */
export function search(o) {
  const dense = o.size > 0;
  const st = dense ? denseStore(o.size) : mapStore();
  const H = new Heap();
  const h = o.h ?? (() => 0);
  const next = o.next;
  const maxNodes = o.maxNodes ?? Infinity, maxCost = o.maxCost ?? Infinity;
  const starts = o.starts ?? [[o.start, 0]];
  for (const [k, g0] of starts) {
    if (g0 < st.getG(k)) {
      st.set(k, g0, st.none);
      H.push(g0 + h(k), k);
    }
  }
  const goal = o.goal, isGoal = o.isGoal;
  let end = null, found = false, expanded = 0;
  let closest = starts[0]?.[0], ch = Infinity;
  let curG = 0, cur = null;
  const add = (to, cost, via) => {
    const g = curG + cost;
    if (!(g < st.getG(to)) || g > maxCost) return;
    if (st.isClosed(to)) return;
    st.set(to, g, cur, via);
    H.push(g + h(to), to);
  };
  try {
    while (H.size) {
      const k = H.pop();
      if (st.isClosed(k)) continue;
      const g = st.getG(k);
      if (o.stop && o.stop(k, g)) break;
      st.close(k);
      const hk = h(k);
      if (hk < ch) {
        ch = hk;
        closest = k;
      }
      if ((goal !== undefined && k === goal) || (isGoal && isGoal(k, g))) {
        end = k;
        found = true;
        break;
      }
      if (expanded++ >= maxNodes) break;
      cur = k;
      curG = g;
      next(k, add, g);
    }
  } finally {
    st.done();
  }
  const R = {
    found,
    end,
    expanded,
    closest,
    g: st.getG,
    prev: st.prevOf,
    via: st.viaOf,
    reached: (k) => st.getG(k) < Infinity,
    closed: st.isClosed,
    path(k = end) {
      const out = [];
      if (k === null || k === undefined || !(st.getG(k) < Infinity)) return out;
      for (let c = k, n = 0; c !== st.none && c !== undefined && n < 1e7; c = st.prevOf(c), n++) out.push(c);
      return out.reverse();
    },
  };
  // (the dense store's arrays go back to the pool; what R reads stays valid till the next search of that size)
  return R;
}

/** Leave out the points a straight line between two can skip (clear(a, b): may it go straight?). */
export function stringPull(pts, clear) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    for (; j > i + 1; j--) if (clear(pts[i], pts[j], i, j)) break;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

/* ------------------------------------------------------------------ profiles */

/**
 * Who goes where. r: the body's half width (m); height: the headroom it needs; step: the highest
 * step up in its stride (a vehicle: what its wheels climb); drop: the deepest it steps down;
 * slope: the steepest rise over run it takes between cells; wade: the deepest water it goes
 * through (m) — a vehicle's from ai/carDriver.js wadeDepth; swim: it swims deeper (at a cost);
 * doors: it opens doors (not locked ones); climb: the links it takes (ladders, ropes, windows,
 * climbs); crush: what it drives over ('cars', 'trees', 'rubble', 'fences'); drive: on the drive
 * layer (a vehicle); offroad: off-road costs this × a road's; lattice: the fine step it plans on.
 */
export const PROFILES = {
  man: { name: 'man', r: 0.25, height: 1.75, step: 0.45, drop: 1.2, slope: 1.2, wade: 0.6, swim: true, doors: true, climb: ['ladder', 'rope', 'window', 'climb', 'stairs'], crush: [], lattice: 0.4 },
  crawl: { name: 'crawl', r: 0.33, height: 0.6, step: 0.25, drop: 0.5, slope: 0.7, wade: 0.25, swim: false, doors: true, climb: ['window'], crush: [], lattice: 0.4 },
  dog: { name: 'dog', r: 0.3, height: 0.75, step: 0.5, drop: 1.5, slope: 1.4, wade: 0.45, swim: true, doors: false, climb: [], crush: [], lattice: 0.4 },
  horse: { name: 'horse', r: 0.55, height: 2.5, step: 0.5, drop: 1.0, slope: 0.8, wade: 1.1, swim: true, doors: false, climb: [], crush: [], lattice: 0.6 },
  car: { name: 'car', r: 0.95, width: 1.6, height: 1.6, step: 0.3, drop: 0.4, slope: 0.6, wade: 0.3, drive: true, crush: [], offroad: 2.2 },
  suv: { name: 'suv', r: 1.0, width: 1.6, height: 1.9, step: 0.4, drop: 0.5, slope: 0.7, wade: 0.5, drive: true, crush: [], offroad: 1.6 },
  truck: { name: 'truck', r: 1.3, width: 2.4, height: 3.6, step: 0.4, drop: 0.5, slope: 0.5, wade: 0.75, drive: true, crush: [], offroad: 2.0 },
  tank: { name: 'tank', r: 1.85, width: 3.4, height: 2.6, step: 1.0, drop: 1.2, slope: 0.7, wade: 1.2, drive: true, crush: ['cars', 'trees', 'rubble', 'fences'], offroad: 1.1 },
};

/**
 * How deep a vehicle may wade (m: what it fords unprepared, its air intake and engine kept dry): a
 * tank 1.2 (a Leopard 2 class without its snorkel), a truck 0.75, a jeep or an SUV 0.5, a car 0.3,
 * a bike 0.25; spec.wade where its spec says. (ai/carDriver.js re-exports it.)
 */
export function wadeDepth(car) {
  const S = car?.spec ?? {};
  if (S.wade != null) return S.wade;
  if (S.tracked) return 1.2;
  if (car?.bk) return 0.25;
  if (S.heavy) return S.L >= 5 ? 0.75 : 0.5;
  if (S.dyn === 'multibody') return 0.5;
  return 0.3;
}

/** The profile of a thing that moves: a name, a profile, a car (by its spec), a man (crawling or not), an animal. */
export function profileOf(a) {
  if (!a) return PROFILES.man;
  if (typeof a === 'string') return PROFILES[a] ?? PROFILES.man;
  if (a.name && PROFILES[a.name] === a) return a;
  if (a.r != null && a.step != null && a.height != null) return a; // (a profile of its own)
  if (a.spec) {
    const S = a.spec;
    const base = S.tracked ? PROFILES.tank : S.heavy && S.L >= 5 ? PROFILES.truck : S.heavy || S.dyn === 'multibody' ? PROFILES.suv : PROFILES.car;
    const wade = wadeDepth(a);
    return wade === base.wade && !S.W ? base : { ...base, wade, width: Math.max(base.width ?? 0, Math.min(4, (S.W ?? 0) - 0.2)) || base.width };
  }
  if (a.species) return /horse|pony|donkey|mule|camel|elk|moose|deer|cow|bull|bison/.test(a.species) ? PROFILES.horse : PROFILES.dog;
  if (a.crawling || a.prone) return PROFILES.crawl;
  return PROFILES.man;
}

/* ------------------------------------------------------------------ the world's grid: walk layers */

const T = 16; // cells a tile's side
const L = 4; // floors a column keeps (the most)
// a floor's flags
export const NAV = { ROAD: 1, DOOR: 2, RUBBLE: 4, DECK: 8, TREE: 16, ICE: 32, BODY: 64, STRUCT: 128, LOCKED: 256 };
const byName = (names) => Uint8Array.from(MATERIALS, (m) => (names.includes(m.name) ? 1 : 0));
const ROADM = byName(['concrete', 'stone', 'ashlar', 'brick', 'tiles', 'basalt', 'asphalt']);
/** Events that change where things can go (sim/events.js), and how far round them (m). */
export const NAV_EVENTS = { doorOpen: 1.5, doorClose: 1.5, collapse: 6, explosion: 4, breach: 3, treeFall: 8, matLand: 2, windowGo: 1.5, webGone: 1, navChange: 2 };

/** The world's grid (built lazily, a tile at a time), its events read. */
export function navOf(w) {
  let N = w._nav;
  if (!N || N.world !== w || N.mat !== w.mat) {
    const cs = w.navCell ?? Math.max(0.5, w.h);
    const nx = Math.max(1, Math.ceil(w.size[0] / cs)), nz = Math.max(1, Math.ceil(w.size[2] / cs));
    N = { world: w, mat: w.mat, cs, nx, nz, tx: Math.ceil(nx / T), tz: Math.ceil(nz / T), tiles: new Map(), links: new Map(), version: 0, cache: new Map(), stats: { builds: 0, tiles: 0, cells: 0, buildMs: 0, queries: 0, cached: 0, queryMs: 0, nodes: 0, updates: 0 } };
    // (kept off the world's enumerable keys: a saved game is the same with or without it)
    Object.defineProperty(w, '_nav', { value: N, writable: true, configurable: true, enumerable: false });
  }
  readChanges(w, N);
  return N;
}

function readChanges(w, N) {
  if (!w.events) return;
  const cur = cursor(N, 'nav', { from: 'now' });
  for (const e of cur.read(w)) {
    const r = NAV_EVENTS[e?.type];
    if (r == null || !e.pos) continue;
    const R = Math.max(r, e.radius ?? 0) + 1;
    navChanged(w, [e.pos[0] - R, e.pos[2] - R, e.pos[0] + R, e.pos[2] + R]);
  }
}

/** The ground changed in [x0, z0, x1, z1] (m): the walk tiles there dropped (built again when asked), the drive layer redone there, the version on. */
export function navChanged(w, box) {
  const N = w._nav;
  if (N) {
    const t0 = Math.floor(box[0] / N.cs / T), t1 = Math.floor(box[2] / N.cs / T);
    const u0 = Math.floor(box[1] / N.cs / T), u1 = Math.floor(box[3] / N.cs / T);
    for (let u = Math.max(0, u0); u <= Math.min(N.tz - 1, u1); u++) for (let t = Math.max(0, t0); t <= Math.min(N.tx - 1, t1); t++) N.tiles.delete(u * N.tx + t);
    N.version++;
    N.cache.clear();
    N.stats.updates++;
  }
  if (w._carNav) refreshNav(w, box);
}

function terrainOwners(w) {
  return (w._navTerr ??= new Set((w.objectTree ?? []).map((e, k) => (e?.rec?.type === 'terrain' ? k : -2)).filter((k) => k >= 0)));
}

/** A voxel a body cannot be in (not air, water, plants he pushes through, a door). */
function blocks(w, i) {
  const m = w.mat[i];
  if (!m) return false;
  if (MATERIALS[m].fluidity >= 0.95) return false;
  if (w.doorTag?.[i]) return false;
  if (passable(w, i)) return false;
  return true;
}

const HEAD_MAX = 4; // m: the headroom looked at (open sky: this)
const FLOOR_OPTS = { through: 'plants', load: 250, from: 0, skip: null };
function buildTile(w, N, t) {
  const t0 = performance.now();
  const ti = t % N.tx, tk = (t / N.tx) | 0;
  const n = T * T * L;
  const tile = { y: new Float32Array(n).fill(NaN), head: new Float32Array(n), water: new Float32Array(n), flags: new Uint16Array(n), door: new Int16Array(n), count: new Uint8Array(T * T) };
  const h = w.h, cs = N.cs, nyv = w.ny;
  const terr = terrainOwners(w);
  const doorSkip = w.doorTag ? (i) => !!w.doorTag[i] : null;
  const o = { ...FLOOR_OPTS, skip: doorSkip };
  for (let b = 0; b < T; b++)
    for (let a = 0; a < T; a++) {
      const i = ti * T + a, k = tk * T + b;
      if (i >= N.nx || k >= N.nz) continue;
      const x = Math.min(w.size[0] - 1e-3, (i + 0.5) * cs), z = Math.min(w.size[2] - 1e-3, (k + 0.5) * cs);
      const cx = Math.floor(x / h), cz = Math.floor(z / h);
      let from = Infinity, ceil = Infinity, l = 0;
      const c = b * T + a;
      for (let guard = 0; guard < 12 && l < L; guard++) {
        o.from = from === Infinity ? undefined : from;
        if (o.from === undefined) delete o.from;
        const g = groundAt(w, x, z, o);
        if (!g) break;
        const y = g.y;
        // the headroom: up from the floor to the first voxel he cannot be in (or the floor above's underside)
        let head = Math.min(ceil - y, HEAD_MAX), top = -1;
        const iy0 = Math.max(0, Math.round(y / h));
        for (let iy = iy0; iy < nyv && iy * h - y < head; iy++) {
          const vi = cx + w.nx * (iy + nyv * cz);
          if (blocks(w, vi)) {
            head = iy * h - y;
            top = vi;
            break;
          }
        }
        // (air inside a hill's shell: no floor at all, models/terrain.js)
        const hollow = top >= 0 && w.owner && terr.has(w.owner[top]);
        if (!hollow && head > 0.3) {
          const q = c * L + l;
          tile.y[q] = y;
          tile.head[q] = head;
          tile.water[q] = g.water ?? 0;
          let f = 0;
          if (g.mat && ROADM[g.mat]) f |= NAV.ROAD;
          if (g.kind === 'rubble') f |= NAV.RUBBLE;
          else if (g.kind === 'deck') f |= NAV.DECK;
          else if (g.kind === 'tree') f |= NAV.TREE;
          else if (g.kind === 'ice') f |= NAV.ICE;
          else if (g.kind === 'body') f |= NAV.BODY;
          else if (g.kind === 'structure') f |= NAV.STRUCT;
          // a door in the way over this floor (its voxels within a man's height)
          if (w.doorTag) {
            for (let iy = iy0; iy < Math.min(nyv, iy0 + Math.ceil(1.8 / h)); iy++) {
              const vi = cx + w.nx * (iy + nyv * cz);
              const d = w.doorTag[vi];
              if (d) {
                f |= NAV.DOOR;
                tile.door[q] = d;
                break;
              }
            }
          }
          tile.flags[q] = f;
          l++;
        }
        // the next floor down: under the solid this one stands on
        let iy = Math.round(y / h) - 1;
        if (g.kind === 'body' || g.kind === 'sea') break;
        while (iy >= 0 && blocks(w, cx + w.nx * (iy + nyv * cz))) iy--;
        if (iy < 0) break;
        ceil = (iy + 1) * h;
        from = (iy + 1) * h - 1e-4;
      }
      tile.count[c] = l;
    }
  N.tiles.set(t, tile);
  N.stats.tiles++;
  N.stats.cells += T * T;
  N.stats.buildMs += performance.now() - t0;
  return tile;
}

/** The floors of column (i, k): the tile and the index of its first layer, or null off the grid. */
function column(w, N, i, k) {
  if (i < 0 || k < 0 || i >= N.nx || k >= N.nz) return null;
  const t = ((k / T) | 0) * N.tx + ((i / T) | 0);
  const tile = N.tiles.get(t) ?? buildTile(w, N, t);
  return { tile, c: (k % T) * T + (i % T) };
}

/** Build every tile now (the cost of the whole grid: measured; pathTo builds what it needs). */
export function buildNav(w) {
  const N = navOf(w);
  const t0 = performance.now();
  for (let t = 0; t < N.tx * N.tz; t++) if (!N.tiles.has(t)) buildTile(w, N, t);
  N.stats.builds++;
  return { ms: performance.now() - t0, tiles: N.tiles.size, cells: N.nx * N.nz, bytes: navBytes(N) };
}
/** The bytes the walk tiles hold. */
export function navBytes(N) {
  let b = 0;
  for (const t of N.tiles.values()) b += t.y.byteLength + t.head.byteLength + t.water.byteLength + t.flags.byteLength + t.door.byteLength + t.count.byteLength;
  return b;
}

/** The floors at (x, z): [{ y, head, water, flags, door }] (top first). */
export function floorsAt(w, x, z) {
  const N = navOf(w);
  const C = column(w, N, Math.floor(x / N.cs), Math.floor(z / N.cs));
  if (!C) return [];
  const out = [];
  for (let l = 0; l < C.tile.count[C.c]; l++) {
    const q = C.c * L + l;
    out.push({ y: C.tile.y[q], head: C.tile.head[q], water: C.tile.water[q], flags: C.tile.flags[q], door: C.tile.door[q] });
  }
  return out;
}

/** A way the grid does not see (a ladder, a rope, a window, a climb): from a to b ([x, y, z]); o: { kind, cost (m of walking it is worth), both }. */
export function addLink(w, a, b, o = {}) {
  const N = navOf(w);
  const na = nodeAt(w, N, a), nb = nodeAt(w, N, b);
  if (na < 0 || nb < 0) return false;
  const kind = o.kind ?? 'climb', cost = o.cost ?? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 3;
  const put = (p, q) => {
    if (!N.links.has(p)) N.links.set(p, []);
    N.links.get(p).push({ to: q, kind, cost });
  };
  put(na, nb);
  if (o.both !== false) put(nb, na);
  N.version++;
  N.cache.clear();
  return true;
}

/** The node (column and floor) nearest p's feet: the highest floor no more than `up` m over them, or -1. */
function nodeAt(w, N, p, up = 0.6) {
  const i = Math.floor(p[0] / N.cs), k = Math.floor(p[2] / N.cs);
  const C = column(w, N, i, k);
  if (!C) return -1;
  const y0 = p[1] ?? Infinity;
  let best = -1, bd = Infinity;
  for (let l = 0; l < C.tile.count[C.c]; l++) {
    const y = C.tile.y[C.c * L + l];
    const d = y > y0 + up ? Infinity : Math.abs(y0 - y);
    if (d < bd || (bd === Infinity && best < 0 && y0 === Infinity)) {
      bd = d;
      best = l;
    }
  }
  if (best < 0 && C.tile.count[C.c]) best = C.tile.count[C.c] - 1; // (under them all: the lowest)
  if (best < 0) return -1;
  return (k * N.nx + i) * L + best;
}
const colOf = (id) => (id / L) | 0;
const layerOf = (id) => id % L;

/** The point of a node: its column's centre on its floor. */
function nodePos(w, N, id) {
  const c = colOf(id), i = c % N.nx, k = (c / N.nx) | 0;
  const C = column(w, N, i, k);
  return [(i + 0.5) * N.cs, C.tile.y[C.c * L + layerOf(id)], (k + 0.5) * N.cs];
}

/**
 * Does a body of profile P standing at (x, y, z) not fit (something solid within its radius from
 * over its step to its height; a shut door it may not open is solid, one it opens is not)?
 */
export function bodyBlocked(w, P, x, y, z, o = {}) {
  // (sampled at its radius; a body about a column wide at just under half a column: it stands at a
  // wall's or a ledge's foot, as the lattice's 0.25 m man did)
  const cs = w._nav?.cs ?? 0.5, h = w.h;
  const r = P.r > cs * 0.5 + 0.1 ? P.r : Math.min(P.r, cs * 0.5 - 0.01);
  if (x < r || z < r || x > w.size[0] - r || z > w.size[2] - r) return true;
  const lo = h * 1.1 > 0.45 ? Math.max(P.step, h * 1.1) + 0.05 : Math.min(P.step, 0.45);
  for (let hy = y + lo; hy <= y + P.height; hy += h)
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const i = w.voxelAt(x + dx, hy, z + dz);
      if (i < 0 || !w.mat[i]) continue;
      const dt = w.doorTag?.[i];
      if (dt) {
        const d = w.doors?.[dt - 1];
        if (d && !d.open && (!P.doors || (d.locked && !o.locked))) return true;
        continue;
      }
      if (blocks(w, i)) return true;
    }
  return false;
}

/** What it costs a walker to be on floor q of a tile (Infinity: he cannot), its door state read now. */
function floorCost(w, P, tile, q, o) {
  if (tile.head[q] < P.height) return Infinity;
  const f = tile.flags[q];
  let c = 0;
  const wet = tile.water[q];
  if (wet > P.wade) {
    if (!P.swim) return Infinity;
    c += 4 + 6 * Math.min(3, wet);
  } else if (wet > 0.02) c += 1 + 4 * (wet / Math.max(0.1, P.wade));
  if (f & NAV.DOOR) {
    const d = w.doors?.[tile.door[q] - 1];
    if (d && !d.open) {
      if (!P.doors || (d.locked && !o.locked)) return Infinity;
      c += 0.5;
    }
  }
  if (f & NAV.RUBBLE) c += P.crush?.includes('rubble') ? 0 : 1.5;
  if (f & NAV.TREE) {
    if (!P.crush?.includes('trees')) return Infinity;
    c += 2;
  }
  return c;
}

/** The floor of column (i, k) a walker on height y goes on to (its layer, or -1). */
function stepTo(w, N, P, i, k, y) {
  const C = column(w, N, i, k);
  if (!C) return -1;
  const { tile, c } = C;
  let best = -1, bd = Infinity;
  for (let l = 0; l < tile.count[c]; l++) {
    const dy = tile.y[c * L + l] - y;
    if (dy > P.step || -dy > P.drop) continue;
    if (Math.abs(dy) < bd) {
      bd = Math.abs(dy);
      best = l;
    }
  }
  return best;
}

/** The walkers' graph on the walk layers for profile P (8 neighbours, its width, the links it takes). */
function walkGraph(w, N, P, o) {
  const cs = N.cs, nx = N.nx;
  // (a body much wider than a column: the floors round it looked at too; a narrower one by bodyBlocked's samples at its radius)
  const rr = P.r > cs * 1.5 ? Math.ceil((P.r - cs * 0.5) / cs) : 0;
  const fit = new Map(); // node → its cost to stand on (Infinity: not)
  const standCost = (id) => {
    let v = fit.get(id);
    if (v !== undefined) return v;
    const c = colOf(id), i = c % nx, k = (c / nx) | 0;
    const C = column(w, N, i, k);
    const q = C.c * L + layerOf(id);
    v = floorCost(w, P, C.tile, q, o);
    if (v < Infinity && bodyBlocked(w, P, (i + 0.5) * cs, C.tile.y[q], (k + 0.5) * cs, o)) v = Infinity;
    if (v < Infinity && rr) {
      const y = C.tile.y[q];
      // (his width: the floors round him within a step, with his headroom)
      for (let b = -rr; b <= rr && v < Infinity; b++)
        for (let a = -rr; a <= rr; a++) {
          if (!a && !b) continue;
          if (Math.hypot(a, b) * cs > P.r + cs * 0.5) continue;
          const l2 = stepTo(w, N, { step: Math.min(P.step, 0.6), drop: Math.min(P.step, 0.6) }, i + a, k + b, y);
          if (l2 < 0) {
            v = Infinity;
            break;
          }
          const C2 = column(w, N, i + a, k + b);
          if (C2.tile.head[C2.c * L + l2] < P.height) {
            v = Infinity;
            break;
          }
        }
    }
    if (v < Infinity && o.cost) {
      const p = nodePos(w, N, id);
      v += o.cost(p[0], p[1], p[2]);
    }
    fit.set(id, v);
    return v;
  };
  const climb = new Set(P.climb ?? []);
  return {
    standCost,
    next(id, add) {
      const c = colOf(id), i = c % nx, k = (c / nx) | 0;
      const C = column(w, N, i, k);
      const y = C.tile.y[C.c * L + layerOf(id)];
      for (let db = -1; db <= 1; db++)
        for (let da = -1; da <= 1; da++) {
          if (!da && !db) continue;
          const l2 = stepTo(w, N, P, i + da, k + db, y);
          if (l2 < 0) continue;
          const C2 = column(w, N, i + da, k + db);
          const y2 = C2.tile.y[C2.c * L + l2];
          const d = (da && db ? Math.SQRT2 : 1) * cs;
          const id2 = ((k + db) * nx + (i + da)) * L + l2;
          const sc = standCost(id2);
          if (sc === Infinity) continue;
          // (diagonally: not across a corner)
          if (da && db) {
            const la = stepTo(w, N, P, i + da, k, y), lb = stepTo(w, N, P, i, k + db, y);
            if (la < 0 || lb < 0 || standCost((k * nx + i + da) * L + la) === Infinity || standCost(((k + db) * nx + i) * L + lb) === Infinity) continue;
          }
          add(id2, d * (1 + sc) + Math.max(0, y2 - y) * 0.5);
        }
      for (const Lk of N.links.get(id) ?? []) if (climb.has(Lk.kind) && standCost(Lk.to) < Infinity) add(Lk.to, Lk.cost, Lk);
    },
    clear(a, b) {
      // a straight walk from a to b (points): each column on the way has a floor within a step of the last, as cheap as its ends
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / (cs * 0.5));
      let y = a[1];
      const ends = Math.max(standCost(nodeAt(w, N, a, P.step)), standCost(nodeAt(w, N, b, P.step)));
      for (let s = 1; s < n; s++) {
        const x = a[0] + ((b[0] - a[0]) * s) / n, z = a[2] + ((b[2] - a[2]) * s) / n;
        const i = Math.floor(x / cs), k = Math.floor(z / cs);
        const l = stepTo(w, N, P, i, k, y);
        if (l < 0) return false;
        const id = (k * nx + i) * L + l;
        const sc = standCost(id);
        if (sc === Infinity || sc > ends + 0.25) return false;
        const C = column(w, N, i, k);
        y = C.tile.y[C.c * L + l];
      }
      return Math.abs(y - b[1]) <= P.step + 0.05;
    },
  };
}

/* ------------------------------------------------------------------ pathTo */

/**
 * The way from `from` to `to` ([x, y, z]) for a profile (a name, a profile, a car, an animal; see
 * the module's head): { pts, partial, cost, nodes, version, ms } or null (nowhere to start).
 */
export function pathTo(w, profile, from, to, opts = {}) {
  const P = profileOf(profile);
  if (!w?.mat) return { pts: [from.slice(), to.slice()], partial: false, cost: Math.hypot(to[0] - from[0], to[2] - from[2]), nodes: 0, version: 0, ms: 0 };
  const N = navOf(w);
  if (opts.replan && opts.replan.version === N.version && opts.replan.profile === P.name && opts.replan.to && Math.hypot(opts.replan.to[0] - to[0], opts.replan.to[2] - to[2]) < N.cs) return opts.replan;
  const t0 = performance.now();
  const key = opts.cache !== false && !opts.cost ? `${P.name}|${P.wade}|${P.width ?? ''}|${Math.floor(from[0] / N.cs)},${Math.floor(from[2] / N.cs)},${Math.round((from[1] ?? 0) * 2)}|${Math.floor(to[0] / N.cs)},${Math.floor(to[2] / N.cs)},${Math.round((to[1] ?? 0) * 2)}|${opts.maxNodes ?? ''}` : null;
  N.stats.queries++;
  if (key && N.cache.has(key)) {
    N.stats.cached++;
    const R = N.cache.get(key);
    return R && { ...R, pts: R.pts.map((p) => p.slice()) };
  }
  const R = P.drive ? drivePath(w, N, P, from, to, opts) : walkPath(w, N, P, from, to, opts);
  if (R) {
    R.version = N.version;
    R.profile = P.name;
    R.to = to.slice();
    R.ms = performance.now() - t0;
    N.stats.nodes += R.nodes;
  }
  N.stats.queryMs += performance.now() - t0;
  if (key) {
    if (N.cache.size > 512) N.cache.delete(N.cache.keys().next().value);
    N.cache.set(key, R && { ...R, pts: R.pts.map((p) => p.slice()) });
  }
  return R;
}

function walkPath(w, N, P, from, to, opts) {
  const s = nodeAt(w, N, from, Math.max(P.step, 0.6));
  if (s < 0) return null;
  const G = walkGraph(w, N, P, opts);
  const tx = to[0], ty = to[1] ?? 0, tz = to[2];
  const size = N.nx * N.nz * L;
  const posOf = (id) => {
    const c = colOf(id), i = c % N.nx, k = (c / N.nx) | 0;
    const C = column(w, N, i, k);
    return [(i + 0.5) * N.cs, C.tile.y[C.c * L + layerOf(id)], (k + 0.5) * N.cs];
  };
  const hOf = (id) => {
    const p = posOf(id);
    return Math.hypot(p[0] - tx, p[2] - tz, (p[1] - ty) * 0.5);
  };
  const reach = Math.max(N.cs * 1.5, opts.radius ?? 0);
  const R = search({
    size: size <= 1 << 21 ? size : 0,
    start: s,
    h: hOf,
    isGoal: (id) => {
      const p = posOf(id);
      return Math.hypot(p[0] - tx, p[2] - tz) <= reach && Math.abs(p[1] - ty) < 1.2;
    },
    next: G.next,
    maxNodes: opts.maxNodes ?? 20000,
  });
  const end = R.found ? R.end : R.closest;
  if (end === s && !R.found) return { pts: [from.slice()], partial: true, cost: 0, nodes: R.expanded };
  const ids = R.path(end);
  let pts = ids.map((id, n) => {
    const p = posOf(id);
    const v = R.via(id);
    if (v && n) p.link = v.kind;
    return p;
  });
  pts[0] = [from[0], pts[0][1], from[2]];
  if (R.found) pts.push([tx, pts[pts.length - 1][1], tz]);
  if (opts.smooth !== false) {
    // (not across a link: it starts and ends where it is)
    pts = stringPull(pts, (a, b, i, j) => {
      for (let q = i + 1; q <= j; q++) if (pts[q].link) return false;
      return G.clear(a, b);
    });
  }
  return { pts, partial: !R.found, cost: R.g(end), nodes: R.expanded };
}

/* ------------------------------------------------------------------ the drive layer (ai/carDriver.js) */

const VEG = byName(['grass', 'leaves', 'needles', 'twigs', 'snow']);
const WATER = byName(['water']);
const DRIVE_ROADM = byName(['concrete', 'stone', 'ashlar', 'brick', 'tiles', 'basalt']);
const NAV_MAX = 4e6;
const CLEAR = 1.6; // m: a car's headroom

/**
 * The ground as a vehicle sees it (built once per world, kept in w._carNav): cells of `cs` m with
 * their height (the lowest surface with a car's headroom over it; a bridge's deck over a gully the
 * way, not the gully; air inside a hill's shell no way; turf from the floor up the ground), drivable
 * or not (nothing standing in it: a wall, a tree, a building; not a step of more than ~0.6 m to its
 * neighbour), road or not, the distance (cells) to the nearest undrivable, the water on it and the
 * gates (sim/gates.js: G.gate, its index + 1: passable-with-request). Where the ground changes (a
 * gate rammed: w.navDirty boxes; the world's events: navChanged) it is built again there only.
 */
export function driveGrid(w) {
  if (w._carNav !== undefined) {
    if (w._carNav && w.navDirty?.length) {
      for (const b of w.navDirty) refreshNav(w, b);
      w.navDirty = [];
    }
    if (w._carNav && w._nav) readChanges(w, w._nav);
    return w._carNav;
  }
  if (!w?.mat) return (w._carNav = null);
  const h = w.h;
  const cs = Math.max(1, 2 * h);
  const nx = Math.floor(w.size[0] / cs), nz = Math.floor(w.size[2] / cs);
  if (nx * nz > NAV_MAX) return (w._carNav = null);
  const n = nx * nz;
  const G = { cs, nx, nz, h, height: new Float32Array(n), depth: new Float32Array(n), ok: new Uint8Array(n), road: new Uint8Array(n), dist: new Uint8Array(n), gate: new Uint8Array(n) };
  gateTags(w, G);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) driveCell(w, G, i, k);
  driveDist(G, 0, 0, nx - 1, nz - 1);
  w.navDirty = [];
  w._carNav = G;
  if (w.events) navOf(w); // (its events read from now on)
  return G;
}

/** The gates' doors (tags) and the cells their arms are over. */
function gateTags(w, G) {
  const gates = initGates(w);
  G.gateDoor = new Map(); // door tag → gate index
  gates.forEach((g, k) => {
    if (g.door >= 0) G.gateDoor.set(g.door + 1, k);
    const B = g.box;
    for (let x = B.min[0]; x < B.max[0] + 1e-6; x += G.cs / 2)
      for (let z = B.min[2]; z < B.max[2] + 1e-6; z += G.cs / 2) {
        const c = driveCellOf(G, Math.min(x, B.max[0] - 1e-3), Math.min(z, B.max[2] - 1e-3));
        if (c >= 0) G.gate[c] = k + 1;
      }
  });
}

/** One cell of the drive layer from the voxels under it. */
function driveCell(w, G, i, k) {
  const h = w.h, cs = G.cs;
  const per = Math.max(1, Math.round(cs / h));
  const own = w.carOwners ?? new Set();
  const mats = w.mat;
  const gd = G.gateDoor;
  const need = Math.ceil(CLEAR / h);
  // a column's surface: the lowest top of something with CLEAR m of air (or soft stuff, or a
  // gate's arm) over it; not the floor of the hollow inside a terrain's shell (models/terrain.js: a
  // hill is a shell of voxels): air with the terrain over it is no way
  const terr = terrainOwners(w);
  // A bridge's deck (a road over a gully, a field: the winter pass) has headroom under it too: the
  // lowest surface is the ground under the deck, the deck no way at all, and a car's route ended at
  // the bridge (past its end the car aimed behind it, the wheel at full lock: on the black ice it spun
  // into the parapet). A road under it (an underpass) is still the way; ground that is no road under
  // a road deck open to the sky, a slab ≤ DECK m thick: the deck is.
  const DECK = 1.5;
  // Growth (grass, leaves, snow) is driven through, but turf from the floor up is the ground: a
  // world whose ground layer is grass (a meadow laid in the ground: the armour range) had no ground
  // at all there, every cell no way, and no route planned (the tank drove its lap blind, straight).
  // Water is a surface with its bed under it (bed: the top of the last dry solid below it).
  const surf = (cx, cz) => {
    let top = -1, run = 0, under = 0, cand = null, low = null, slab = -1, turf = true, dry = 0;
    for (let y = 0; y < w.ny; y++) {
      const vi = cx + w.nx * (y + w.ny * cz);
      const m = mats[vi];
      if (turf && !(m && VEG[m])) turf = false;
      const empty = !m || own.has(w.owner[vi]) || (VEG[m] && !turf) || (gd.size && w.doorTag?.[vi] && gd.has(w.doorTag[vi]));
      if (empty) {
        if (top >= 0) {
          run++;
          if (run >= need && !cand) cand = { y: (top + 1) * h, m: under, bed: WATER[under] ? dry : (top + 1) * h };
        }
      } else {
        if (!WATER[m]) dry = (y + 1) * h;
        if (cand) {
          if (!terr.has(w.owner[vi])) {
            if (low || DRIVE_ROADM[cand.m]) return low ?? cand;
            low = cand;
            slab = y;
          }
          cand = null;
        }
        top = y;
        under = m;
        run = 0;
      }
    }
    const hi = cand ?? (top >= 0 ? { y: (top + 1) * h, m: under, bed: WATER[under] ? dry : (top + 1) * h } : null);
    if (low) return hi && DRIVE_ROADM[hi.m] && hi.y - slab * h <= DECK ? hi : low;
    return hi;
  };
  const c = i + G.nx * k;
  let lo = Infinity, hi = -Infinity, wet = false, roads = 0, n = 0, deep = 0;
  const ys = [];
  for (let a = 0; a < per; a++)
    for (let b = 0; b < per; b++) {
      const cx = Math.floor((i * cs) / h) + a, cz = Math.floor((k * cs) / h) + b;
      if (cx >= w.nx || cz >= w.nz) continue;
      const s = surf(cx, cz);
      n++;
      if (!s) {
        wet = true;
        continue;
      }
      // (water: driven on its bed, as deep as it is; who may wade it is the route's business: driveCost)
      if (WATER[s.m]) deep = Math.max(deep, s.y - s.bed);
      if (DRIVE_ROADM[s.m]) roads++;
      ys.push(s.bed);
      lo = Math.min(lo, s.bed);
      hi = Math.max(hi, s.bed);
    }
  ys.sort((p, q) => p - q);
  G.height[c] = ys.length ? ys[ys.length >> 1] : 0;
  G.depth[c] = deep;
  G.ok[c] = !wet && ys.length && hi - lo <= Math.max(0.6, 1.05 * h) ? 1 : 0;
  G.road[c] = roads * 2 > n ? 1 : 0;
}

/** The distance (cells, 8-neighbour) to the nearest undrivable cell, over the cells i0..i1, k0..k1. */
function driveDist(G, i0, k0, i1, k1) {
  const { nx } = G;
  const dist = G.dist;
  const q = [];
  for (let k = k0; k <= k1; k++)
    for (let i = i0; i <= i1; i++) {
      const c = i + nx * k;
      // (the edge of a patch: what it is now, as seed from outside)
      const edge = i === i0 || k === k0 || i === i1 || k === k1;
      if (!G.ok[c]) {
        dist[c] = 0;
        q.push(c);
      } else if (edge && (i0 > 0 || k0 > 0 || i1 < nx - 1 || k1 < G.nz - 1)) q.push(c);
      else dist[c] = 255;
    }
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi], i = c % nx, k = (c - i) / nx;
    for (let dk = -1; dk <= 1; dk++)
      for (let di = -1; di <= 1; di++) {
        const a = i + di, b = k + dk;
        if (a < i0 || b < k0 || a > i1 || b > k1) continue;
        const e = a + nx * b;
        if (dist[e] > dist[c] + 1) {
          dist[e] = dist[c] + 1;
          q.push(e);
        }
      }
  }
}

/** The drive layer built again over a box ([x0, z0, x1, z1], world m) where the ground has changed. */
export function refreshNav(w, box) {
  const G = w._carNav;
  if (!G) return;
  const i0 = Math.max(0, Math.floor(box[0] / G.cs)), k0 = Math.max(0, Math.floor(box[1] / G.cs));
  const i1 = Math.min(G.nx - 1, Math.floor(box[2] / G.cs)), k1 = Math.min(G.nz - 1, Math.floor(box[3] / G.cs));
  if (i1 < i0 || k1 < k0) return;
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) driveCell(w, G, i, k);
  // the distances: over the box and a margin (they reach a few cells), seeded from the margin's edge
  const M = 6;
  driveDist(G, Math.max(0, i0 - M), Math.max(0, k0 - M), Math.min(G.nx - 1, i1 + M), Math.min(G.nz - 1, k1 + M));
  G.version = (G.version ?? 0) + 1;
}

const driveCellOf = (G, x, z) => {
  const i = Math.floor(x / G.cs), k = Math.floor(z / G.cs);
  return i < 0 || k < 0 || i >= G.nx || k >= G.nz ? -1 : i + G.nx * k;
};
const driveCentre = (G, c) => {
  const i = c % G.nx;
  return [(i + 0.5) * G.cs, G.height[c], ((c - i) / G.nx + 0.5) * G.cs];
};

/** A closed gate's cells cost this much more (it takes a call and a wait: passable-with-request). */
export const GATE_COST = 30;

/** Cost of entering cell c (Infinity: not for this vehicle); ends.gateCost: a gate's cells' extra (or Infinity: avoided). */
function driveCost(G, c, ends) {
  const gx = G.gate?.[c] && ends.gateCost ? ends.gateCost(G.gate[c] - 1) : 0;
  if (gx === Infinity) return Infinity;
  // water: up to the depth it can wade (ends.wade, m: wadeDepth), deeper is no way; nor water that
  // deep within its half width of the cell (G.depth: 0 dry); wading costs more the deeper it is
  const wade = ends.wade ?? 0;
  const dp = G.depth?.[c] ?? 0;
  if (dp > wade) return Infinity;
  const wet = dp > 0 ? 1.2 * (dp / Math.max(0.1, wade)) : 0;
  const off = ends.offroad ?? 2.2;
  if (ends.has(c)) return (G.road[c] ? 1 : off) + gx + wet;
  if (!G.ok[c]) return Infinity;
  const d = G.dist[c] * G.cs;
  const width = ends.width ?? 1.6;
  if (d < width) return Infinity; // (no room for its width)
  if (G.depth) {
    const r = Math.ceil(width / G.cs) - 1;
    if (r > 0) {
      const i = c % G.nx, k = (c - i) / G.nx;
      for (let b = Math.max(0, k - r); b <= Math.min(G.nz - 1, k + r); b++)
        for (let a = Math.max(0, i - r); a <= Math.min(G.nx - 1, i + r); a++) if (G.depth[a + G.nx * b] > wade) return Infinity;
    }
  }
  return (G.road[c] ? 1 : off) + (d < width + 1 ? 2 : d < width + 2 ? 0.6 : 0) + gx + wet;
}

/**
 * A* from a to b (world points) over the drive layer G: the cells' centres, or null. o: { gates
 * (the world's, sim/gates.js: a closed one costs GATE_COST a cell more, an open one nothing), avoid
 * (a Set of gate indices not to go through: refused, unanswered), wade (m: the water it may drive
 * through, wadeDepth; 0: none), width (m of room it needs, 1.6), offroad (× a road's cost, 2.2),
 * stats (an object given the nodes expanded) }.
 */
export function planPath(G, a, b, o = {}) {
  const s = driveCellOf(G, a[0], a[2]), t = driveCellOf(G, b[0], b[2]);
  if (s < 0 || t < 0) return null;
  const ends = new Set();
  const gates = o.gates ?? [];
  ends.gateCost = (k) => (o.avoid?.has(k) ? Infinity : gates[k] && gatePassable(gates[k]) ? 0 : GATE_COST);
  ends.wade = o.wade ?? 0;
  ends.width = o.width ?? 1.6;
  ends.offroad = o.offroad ?? 2.2;
  // (the start and the end: a few cells round them are let through, a car may stand by a wall; not
  // water deeper than it wades)
  for (const e of [s, t]) {
    const i0 = e % G.nx, k0 = (e - i0) / G.nx;
    for (let dk = -2; dk <= 2; dk++)
      for (let di = -2; di <= 2; di++) {
        const i = i0 + di, k = k0 + dk, c = i + G.nx * k;
        if (i >= 0 && k >= 0 && i < G.nx && k < G.nz && G.ok[c] && !(G.depth?.[c] > ends.wade)) ends.add(c);
      }
    ends.add(e);
  }
  const ti = t % G.nx, tk = (t - ti) / G.nx;
  const hEst = (c) => {
    const i = c % G.nx, k = (c - i) / G.nx;
    return Math.hypot(i - ti, k - tk) * G.cs;
  };
  const step = Math.max(0.6, 1.05 * G.h);
  const R = search({
    size: G.nx * G.nz,
    start: s,
    goal: t,
    h: hEst,
    maxNodes: o.maxNodes,
    next(c, add) {
      const i = c % G.nx, k = (c - i) / G.nx;
      for (let dk = -1; dk <= 1; dk++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dk) continue;
          const a2 = i + di, b2 = k + dk;
          if (a2 < 0 || b2 < 0 || a2 >= G.nx || b2 >= G.nz) continue;
          const e = a2 + G.nx * b2;
          if (Math.abs(G.height[e] - G.height[c]) > step * (di && dk ? 1.4 : 1)) continue;
          // (diagonally: not through the corner of something)
          if (di && dk && (driveCost(G, i + di + G.nx * k, ends) === Infinity || driveCost(G, i + G.nx * (k + dk), ends) === Infinity)) continue;
          const cc = driveCost(G, e, ends);
          if (cc === Infinity) continue;
          add(e, cc * G.cs * (di && dk ? Math.SQRT2 : 1));
        }
    },
  });
  if (o.stats) o.stats.nodes = R.expanded;
  // (it cannot get there: as near as it can)
  let end = t;
  if (!R.found) {
    end = R.closest;
    if (end === s || end == null) return null;
  }
  const cells = R.path(end);
  const out = stringPull(cells, (ca, cb) => driveLineOk(G, ca, cb, ends)).map((c) => driveCentre(G, c));
  if (!R.found) out.partial = true;
  return out;
}
function driveLineOk(G, a, b, ends) {
  const ai = a % G.nx, ak = (a - ai) / G.nx, bi = b % G.nx, bk = (b - bi) / G.nx;
  const n = Math.ceil(Math.max(Math.abs(bi - ai), Math.abs(bk - ak)) * 2);
  const rd = G.road[a] && G.road[b];
  const off = ends.offroad ?? 2.2;
  for (let s = 1; s < n; s++) {
    const i = Math.round(ai + ((bi - ai) * s) / n), k = Math.round(ak + ((bk - ak) * s) / n);
    const c = i + G.nx * k;
    const cc = driveCost(G, c, ends);
    if (cc === Infinity || cc > (rd ? 1 : off) + 0.01) return false;
    if (rd && !G.road[c]) return false;
  }
  return true;
}

function drivePath(w, N, P, from, to, opts) {
  const G = driveGrid(w);
  if (!G) return { pts: [from.slice(), to.slice()], partial: false, cost: Math.hypot(to[0] - from[0], to[2] - from[2]), nodes: 0 };
  const stats = {};
  const pts = planPath(G, from, to, { wade: P.wade, width: P.width ?? 1.6, offroad: P.offroad ?? 2.2, gates: opts.gates ?? w.gates ?? [], avoid: opts.avoid, maxNodes: opts.maxNodes, stats });
  if (!pts) return null;
  let cost = 0;
  for (let k = 1; k < pts.length; k++) cost += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][2] - pts[k - 1][2]);
  return { pts, partial: !!pts.partial, cost, nodes: stats.nodes ?? 0 };
}

/* ------------------------------------------------------------------ the fine lattice (a man near him) */

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * A* over a lattice through the start (o.step m, 0.4: its points' offsets from the start are exact
 * multiples, so no two neighbours fall in one cell; any number of floors: a cell is keyed by its
 * floor's height too). The walker's hooks: floorAt(x, z, from) (the floor under (x, z) looked for
 * from `from` down, or null), blocked(x, z, y) (his body does not fit there), stepUp (m), drop (m),
 * keep(x, z, y) (false: not that way: water too deep or too fast), cost(x, y, z) (the extra of a
 * step there: heat, smoke, plants, water). Ends within o.reach (0.6 m) of `to`; else as near as it
 * got. Returns [[x, y, z]…] from the start, or null (nowhere).
 */
export function walkLattice(from, to, o) {
  const step = o.step ?? 0.4;
  const key = (x, z, y) => `${Math.round((x - from[0]) / step)},${Math.round((z - from[2]) / step)},${Math.round(y / 0.5)}`;
  const nodes = new Map();
  const start = { x: from[0], y: from[1], z: from[2] };
  const k0 = key(start.x, start.z, start.y);
  nodes.set(k0, start);
  const goal = to;
  const up = o.stepUp, drop = o.drop ?? 1.2, reach = o.reach ?? 0.6;
  const floorMemo = new Map();
  const floorAt = (x, z, f) => {
    const fk = x + ',' + z + ',' + f;
    let v = floorMemo.get(fk);
    if (v === undefined) floorMemo.set(fk, (v = o.floorAt(x, z, f)));
    return v;
  };
  const blockedMemo = new Map();
  const blocked = (x, z, y) => {
    const bk = x + ',' + z + ',' + y;
    let v = blockedMemo.get(bk);
    if (v === undefined) blockedMemo.set(bk, (v = o.blocked(x, z, y)));
    return v;
  };
  const hOf = (k) => {
    const n = nodes.get(k);
    return Math.hypot(n.x - goal[0], n.z - goal[2], (n.y - goal[1]) * 2);
  };
  const R = search({
    start: k0,
    h: hOf,
    isGoal: (k) => hOf(k) < reach,
    maxNodes: o.maxNodes ?? 2500,
    next(k, add) {
      const cur = nodes.get(k);
      for (const [dx, dz] of DIRS8) {
        const x = cur.x + dx * step;
        const z = cur.z + dz * step;
        const y = floorAt(x, z, cur.y + 0.5);
        if (y === null || y - cur.y > up || cur.y - y > drop) continue;
        if (blocked(x, z, y)) continue;
        // (a diagonal step: not across the corner of something solid, a trunk, a wall's end; he
        // walks the straight line between the points, and would stick on it; looked at over the
        // higher of the two floors: stepping down off something (a ledge, the phoenix's perch),
        // what he stands on is no corner he catches on)
        const yc = Math.max(y, cur.y);
        if (dx && dz && (blocked(cur.x + dx * step, cur.z, yc) || blocked(cur.x, cur.z + dz * step, yc))) continue;
        if (o.keep && !o.keep(x, z, y)) continue;
        const kk = key(x, z, y);
        if (!nodes.has(kk)) nodes.set(kk, { x, y, z });
        add(kk, step * Math.hypot(dx, dz) * (1 + (o.cost ? o.cost(x, y, z) : 0)));
      }
    },
  });
  if (o.stats) o.stats.nodes = R.expanded;
  const end = R.found ? R.end : R.closest;
  if (end === k0) return null;
  return R.path(end).map((k) => {
    const n = nodes.get(k);
    return [n.x, n.y, n.z];
  });
}

/* ------------------------------------------------------------------ one steering */

/**
 * One step of following a path, for any kind (a man, a dog, a horse, a cow in a herd, a member of a
 * group): the next point of it (on to the one after once within `reach`, or when it sees past a
 * corner: o.clear(p, q)), its way bent round the others near (sim/bodies.js avoidOthers: the
 * world's bodies grid w.bodyGrid, or o.others(cb)) by its profile's radius.
 * a: { p, vel? , path?, pathI? } (pathI kept on it); path: [[x, y, z]…] (a.path when null).
 * o: { speed (m/s), reach (m, 0.5), profile, others, world, goal, clear, skip }.
 * Returns { ux, uz, slow, target, arrived, i } (ux, uz: the unit way; slow: × the speed).
 */
export function steerAlong(a, path = a.path, o = {}) {
  const P = profileOf(o.profile ?? a);
  if (!path?.length) return { ux: 0, uz: 0, slow: 0, target: null, arrived: true, i: 0 };
  let i = Math.min(a.pathI ?? 0, path.length - 1);
  const reach = o.reach ?? Math.max(0.5, P.r * 1.5);
  while (i < path.length - 1 && Math.hypot(path[i][0] - a.p[0], path[i][2] - a.p[2]) < reach) i++;
  // (a corner seen past: on to the next point)
  if (o.clear && i < path.length - 1 && o.clear(a.p, path[i + 1])) i++;
  a.pathI = i;
  const T2 = path[i];
  const dx = T2[0] - a.p[0], dz = T2[2] - a.p[2], d = Math.hypot(dx, dz);
  const last = i === path.length - 1;
  if (last && d < reach * 0.6) return { ux: 0, uz: 0, slow: 0, target: T2, arrived: true, i };
  let ux = d > 1e-6 ? dx / d : 0, uz = d > 1e-6 ? dz / d : 0;
  let slow = last ? Math.min(1, d / Math.max(0.5, reach * 2)) : 1;
  const v = o.speed ?? 1.3;
  const goal = o.goal ?? path[path.length - 1];
  let others = o.others;
  const G = o.world?.bodyGrid;
  if (!others && G?.list) others = (cb) => forNear(G, a.p[0], a.p[2], (b) => b.src !== a && cb(b));
  if (others && v > 0.05) {
    const O = avoidOthers(a.solid ?? a, ux, uz, v, others, {
      r: P.r,
      dy: BODIES.dy,
      velOf: o.velOf,
      rOf: o.rOf,
      near: o.near,
      horizon: o.horizon,
      skip: (b) => (o.skip && o.skip(b)) || (goal && Math.hypot(b.p[0] - goal[0], b.p[2] - goal[2]) < 0.9) || (b.src && meantClose(a, b.src)),
    });
    if (O) {
      ux = O[0];
      uz = O[1];
      slow *= O[2];
    }
  }
  return { ux, uz, slow, target: T2, arrived: false, i };
}
