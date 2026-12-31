import { fileModel } from '../../../models/fileModel.js';
// (the chair's model file, public/library/models/chair.json: WP-MODELFILES5; made when first asked for, after the model files
// are read)
let CHAIR = null;
const chair = { build: (p, ctx) => (CHAIR ??= fileModel('chair')).build(p, ctx) };
import { deskGrid, bedRow, inner, GENERATOR_RUNS } from './plan.js';
import { ROOM_PIECES, roomPiece } from '../../../files/roomPieces.js';
import { roomLayout, roomList, roomInset } from '../../../files/roomLayouts.js';
import { placed, valueOf } from '../../../files/furniturePieces.js';
import { simRandom } from '../../../sim/rng.js';
import { rng } from './layout.js';

/**
 * The furniture of the city's rooms (library/models/cityBuilding.json furnishes each room of a building
 * in full detail with it): compact models as primitives (their file: public/library/tables/room-pieces.json, read by
 * files/roomPieces.js; FEAT-489 stage 1, WP-CITYFILES1), of what burns as it should (wooden
 * frames, foam upholstery and mattresses, fabric, books on the shelves, paper in the offices,
 * plastic), set in a room by its kind (what each kind holds, the walls it prefers and the colour lists it picks from:
 * public/library/tables/room-layouts.json, read by files/roomLayouts.js; FEAT-489 stage 2, WP-CITYFILES2; this module
 * the packer that runs a kind's steps):
 *
 *   living room  sofa, coffee table, armchair, bookshelves with books, a TV on its stand, a rug,
 *                a floor lamp, a dining table with chairs (a studio: its bed too)
 *   bedroom      a double bed, nightstands, a wardrobe with clothes, a rug
 *   kitchen      counters with a worktop, a stove, a fridge, a small table and chairs
 *   bathroom     a bath (or a shower), a basin, a toilet, towels
 *   office       desks in rows with office chairs, screens and paper; shelves of files
 *   meeting      a long table and chairs; classroom: pupils' desks, the teacher's, a blackboard
 *   shop         shelves of goods in rows, a counter by the street door
 *   ward / dorm  beds in a row (curtains between a ward's), lockers; cell: a bunk
 *   lobby, hall, utility, storage, garage, study: their few things
 *
 * Pieces stand against a wall where they keep the doorways clear (a small packer: each piece
 * tries the walls in its order, along each from the middle out, and goes where it overlaps
 * nothing placed and no door's way through), or free in the room (tables, desks in their grid,
 * beds in a ward's row). Chairs are the chair model's (library/models/chair.json). A piece's frame: x across its front,
 * z out from the wall it stands against (0 at the wall), y up from the floor; it faces +z.
 *
 * furnishRoom(room, { f, doors, rng, h, bodies }) -> { prims, seats, items: [{ kind, p }], furniture, ignite? }
 *
 * With bodies (PLAN2 K; library/models/cityBuilding.json in full detail, a building's inside), what can be
 * moved is a rigid body instead of voxels (sim/furniture.js; the catalogue files/furniturePieces.js):
 * the sofas, armchairs and chairs, the tables, beds and nightstands, the desks, the bookshelves (their
 * books a row a shelf: a body each), the TV on its stand, the lamps, the plants; furniture: their
 * specs, their seats and beds the bodies' (world.seats, world.beds). The fitted things stay voxels:
 * counters, stoves, fridges, baths, basins, toilets, wardrobes, shop shelves, lockers, bunks.
 */

// a quarter turn q of (x, z): q 1 turns +z to +x (as a piece against an x0 wall faces)
const rot = (q, x, z) => (q === 0 ? [x, z] : q === 1 ? [z, -x] : q === 2 ? [-x, -z] : [-z, x]);
/** A placement: turned by q quarter turns, then moved to (X, Z). */
const T = (q, X, Z) => ({ q: ((q % 4) + 4) % 4, X, Z });
const apply = (t, x, z) => {
  const [a, b] = rot(t.q, x, z);
  return [a + t.X, b + t.Z];
};
const compose = (outer, innerT) => {
  const [X, Z] = apply(outer, innerT.X, innerT.Z);
  return T(outer.q + innerT.q, X, Z);
};

/** A primitive of a piece in the room (y from the floor f). */
function place(p, t, f) {
  if (p.shape === 'box') {
    const [ax, az] = apply(t, p.min[0], p.min[2]);
    const [bx, bz] = apply(t, p.max[0], p.max[2]);
    return { ...p, min: [Math.min(ax, bx), p.min[1] + f, Math.min(az, bz)], max: [Math.max(ax, bx), p.max[1] + f, Math.max(az, bz)] };
  }
  if (p.a && p.b) {
    const a = apply(t, p.a[0], p.a[2]), b = apply(t, p.b[0], p.b[2]);
    return { ...p, a: [a[0], p.a[1] + f, a[1]], b: [b[0], p.b[1] + f, b[1]] };
  }
  if (p.c) {
    const c = apply(t, p.c[0], p.c[2]);
    return { ...p, c: [c[0], p.c[1] + f, c[1]] };
  }
  return p;
}

/* ---------------- the pieces: their file (public/library/tables/room-pieces.json, files/roomPieces.js; FEAT-489 stage 1,
 * WP-CITYFILES1), the chair and the armchair the chair model's turned to face out ---------------- */

// (the colours a room's recipe picks its sofa's, its rug's and its duvet's from: the room layouts' file's lists, sofas and
// rugs; FEAT-489 stage 2, WP-CITYFILES2)

const armchair = () => chairPiece('armchair', 0.8);

/** A chair of the chair model as a piece (turned to face +z, out from the wall). */
function chairPiece(kind, w = 0.5) {
  const built = chair.build({ kind, color: '' });
  const t = T(2, 0, 0.28);
  return {
    w, d: 0.6, tag: 'chair',
    body: [{ kind: 'chair', at: [0, 0, kind === 'armchair' ? 0.42 : 0.3], o: { kind } }],
    prims: built.prims.map((p) => place(p, t, 0)),
    seats: built.seats.map((s) => {
      const [x, z] = apply(t, s.p[0], s.p[2]);
      return { p: [x, s.p[1], z], facing: [0, 0, 1] };
    }),
  };
}

/* ---------------- the pieces by name: what a room's furniture is as data ---------------- */

/** The pieces a room's furniture is made of, by name (a placement's `make`: [name, …its arguments]). */
const PIECES = { ...Object.fromEntries(ROOM_PIECES.map((n) => [n, (...args) => roomPiece(n, args)])), armchair, chairPiece };
const r4 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : Array.isArray(v) ? v.map(r4) : v);
/** A piece by its name and its arguments (its numbers to 0.1 mm: what a file keeps is what was placed). */
function mk(name, ...args) {
  const a = r4(args);
  return { ...PIECES[name](...a), make: [name, ...a] };
}

/* ---------------- the packer ---------------- */

class Room {
  constructor(rect, f, doors, bodies = false) {
    this.bodies = bodies;
    this.furniture = [];
    this.r = rect; // inside its walls
    this.f = f;
    this.taken = [];
    // each door's way through (its width and a bit, most of a metre into the room), and a way
    // from each door to the next kept clear: an L along the walls (of its two corners the one
    // farther from the room's middle), so the doors stay joined and the middle is left to furnish
    const [x0, z0, x1, z1] = rect;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, lane = 0.4;
    const inside = [];
    for (const d of doors) {
      const half = d.w / 2 + 0.1;
      const [px, pz] = d.p;
      this.taken.push(d.axis === 'x' ? [px - half, pz - 0.9, px + half, pz + 0.9] : [px - 0.9, pz - half, px + 0.9, pz + half]);
      inside.push([Math.min(x1 - lane, Math.max(x0 + lane, px)), Math.min(z1 - lane, Math.max(z0 + lane, pz))]);
    }
    const seg = (a, b) => this.taken.push([Math.min(a[0], b[0]) - lane, Math.min(a[1], b[1]) - lane, Math.max(a[0], b[0]) + lane, Math.max(a[1], b[1]) + lane]);
    for (let k = 1; k < inside.length; k++) {
      const a = inside[k - 1], b = inside[k];
      const c1 = [a[0], b[1]], c2 = [b[0], a[1]];
      const far = Math.hypot(c1[0] - cx, c1[1] - cz) >= Math.hypot(c2[0] - cx, c2[1] - cz) ? c1 : c2;
      seg(a, far);
      seg(far, b);
    }
    this.prims = [];
    this.seats = [];
    this.items = [];
    this.placed = [];
  }
  free(a) {
    const [x0, z0, x1, z1] = this.r, e = 0.01;
    if (a[0] < x0 - e || a[1] < z0 - e || a[2] > x1 + e || a[3] > z1 + e) return false;
    return !this.taken.some((b) => a[0] < b[2] - e && a[2] > b[0] + e && a[1] < b[3] - e && a[3] > b[1] + e);
  }
  /** The footprint of a piece at a placement. */
  foot(pc, t) {
    const [ax, az] = apply(t, -pc.w / 2, 0);
    const [bx, bz] = apply(t, pc.w / 2, pc.d);
    return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
  }
  put(pc, t, { force = false, solid = true } = {}) {
    // (its place to 0.1 mm: a placement kept in a file is the one made)
    t = T(t.q, r4(t.X), r4(t.Z));
    const a = this.foot(pc, t);
    if (!force && !this.free(a)) return null;
    if (solid) this.taken.push(a);
    if (pc.make) this.placed.push([pc.make, t.q, t.X, t.Z]);
    if (this.bodies && pc.body) {
      // (as bodies: each where its frame is in the room, turned with the piece; its seats the body's)
      for (const b of pc.body) {
        const [x, z] = apply(t, b.at[0], b.at[2]);
        this.furniture.push(...placed(b.kind, [x, this.f + (b.at[1] ?? 0), z], (t.q * Math.PI) / 2 + (b.yaw ?? 0), b.o ?? {}));
      }
      const [cx, cz] = apply(t, 0, pc.d / 2);
      this.items.push({ kind: pc.tag, p: [cx, this.f, cz], body: true });
      return t;
    }
    for (const p of pc.prims) this.prims.push(place(p, t, this.f));
    for (const s of pc.seats ?? []) {
      const [x, z] = apply(t, s.p[0], s.p[2]);
      const [fx, fz] = rot(t.q, s.facing[0], s.facing[2]);
      this.seats.push({ p: [x, s.p[1] + this.f, z], facing: [fx, 0, fz] });
    }
    const [cx, cz] = apply(t, 0, pc.d / 2);
    this.items.push({ kind: pc.tag, p: [cx, this.f, cz] });
    return t;
  }
  /** Placements along a wall ('x0' | 'x1' | 'z0' | 'z1'): from the middle out, every 0.3 m. */
  *along(side, w) {
    const [x0, z0, x1, z1] = this.r;
    const alongX = side === 'z0' || side === 'z1';
    const lo = (alongX ? x0 : z0) + w / 2, hi = (alongX ? x1 : z1) - w / 2;
    if (hi < lo - 1e-6) return;
    const mid = (lo + hi) / 2;
    const ss = [mid];
    for (let k = 1; mid - k * 0.3 >= lo - 1e-6 || mid + k * 0.3 <= hi + 1e-6; k++) {
      if (mid + k * 0.3 <= hi + 1e-6) ss.push(mid + k * 0.3);
      if (mid - k * 0.3 >= lo - 1e-6) ss.push(mid - k * 0.3);
    }
    ss.push(lo, hi);
    for (const s of ss) yield side === 'z0' ? T(0, s, z0) : side === 'z1' ? T(2, s, z1) : side === 'x0' ? T(1, x0, s) : T(3, x1, s);
  }
  /** Against the first wall (in `walls` order) where it fits. */
  wall(pc, walls = ['z0', 'x1', 'z1', 'x0']) {
    for (const side of walls) for (const t of this.along(side, pc.w)) if (this.put(pc, t)) return t;
    return null;
  }
}

/** The walls of a room in order: the inner ones (no windows) first, `pref` first of all. */
function wallOrder(room, pref) {
  const all = ['z0', 'x1', 'z1', 'x0'];
  const ins = all.filter((s) => !room.outer.includes(s));
  const out = all.filter((s) => room.outer.includes(s));
  const order = [...ins, ...out];
  return pref ? [...pref.filter((s) => order.includes(s)), ...order.filter((s) => !pref.includes(s))] : order;
}

/** A table with chairs round it, free in the room near (cx, cz) (its long side along x, or z when turned). */
function tableSet(R, cx, cz, w, d, n, col, kind = 'wooden') {
  const turned = R.r[2] - R.r[0] < R.r[3] - R.r[1];
  const table = mk('tablePiece', w, d, col);
  const tt = turned ? T(1, cx - d / 2, cz) : T(0, cx, cz - d / 2);
  // (with the chairs' room round it: the whole set must be free)
  const foot = R.foot({ w: w + 1.2, d: d + 1.2 }, turned ? T(1, cx - d / 2 - 0.6, cz) : T(0, cx, cz - d / 2 - 0.6));
  if (!R.free(foot)) return false;
  R.put(table, tt, { force: true, solid: false });
  const per = Math.max(1, Math.min(Math.floor(n / 2), Math.floor(w / 0.6)));
  for (let k = 0; k < per; k++) {
    const x = -w / 2 + (w * (k + 0.5)) / per;
    // (a chair either side, facing the table: one turned to face -z)
    R.put(mk('chairPiece', kind), compose(tt, T(0, x, -0.65)), { force: true, solid: false });
    R.put(mk('chairPiece', kind), compose(tt, T(2, x, d + 0.65)), { force: true, solid: false });
  }
  R.taken.push(foot);
  return true;
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];

/* ---------------- a kind's steps (public/library/tables/room-layouts.json, files/roomLayouts.js; FEAT-489 stage 2,
 * WP-CITYFILES2): run in order on the room, its values of the room's context ---------------- */

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

/** A value of a step: a number, "$name" ("$a.0" an element), "=…", { pick }, { if, then, else }, arrays and objects of them
 * (an array's in order: the picks are the room's random source's, in the order the code took them). */
function val(v, S) {
  if (typeof v === 'string') {
    if (v.startsWith('$') && v.includes('.')) return v.slice(1).split('.').reduce((o, k) => o?.[k], S.ctx) ?? null;
    return valueOf(v, S.ctx);
  }
  if (Array.isArray(v)) return v.map((x) => val(x, S));
  if (!isObj(v)) return v;
  if ('pick' in v) return pick(S.rng, roomList(v.pick));
  if ('if' in v) return val(cond(v.if, S) ? v.then : v.else, S);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x, S)]));
}

/** A condition of a step: all, any, gt, ge, lt, eq, not, or a value. */
function cond(c, S) {
  if (isObj(c)) {
    if ('all' in c) return c.all.every((x) => cond(x, S));
    if ('any' in c) return c.any.some((x) => cond(x, S));
    if ('not' in c) return !cond(c.not, S);
    for (const op of ['gt', 'ge', 'lt', 'eq']) {
      if (!(op in c)) continue;
      const a = val(c[op][0], S), b = val(c[op][1], S);
      return op === 'gt' ? a > b : op === 'ge' ? a >= b : op === 'lt' ? a < b : a === b;
    }
  }
  return !!val(c, S);
}

/** A step's placement: at [q, X, Z] (from its `rel`'s placement when it has one), or { wall, s } along a wall. */
function placeOf(st, S) {
  const at = val(st.at, S);
  if (!Array.isArray(at)) {
    const { wall, s } = at;
    const [x0, z0, x1, z1] = S.R.r;
    return wall === 'z0' ? T(0, s, z0) : wall === 'z1' ? T(2, s, z1) : wall === 'x0' ? T(1, x0, s) : T(3, x1, s);
  }
  const t = T(...at);
  return st.rel ? compose(S.ctx[st.rel], t) : t;
}

/** The walls a step tries, in order: the room's (inner first), a list, or { prefer } (those first). */
function wallsOf(st, S) {
  if (st.walls == null) return S.ctx.order;
  if (isObj(st.walls) && 'prefer' in st.walls) return wallOrder(S.room, val(st.walls.prefer, S));
  return val(st.walls, S);
}

/** The values an `each` goes through: a list `of`, a range (from, while, step: added as the code added), the desks' grid
 * or the beds' row of the room's plan rect less their inset. */
function eachOf(st, S) {
  const inset = (E) => S.room.rect.map((v, k) => v + (k < 2 ? E.inset : -E.inset));
  if (st.desks) return deskGrid(inset(st.desks), st.desks.grid ?? {});
  if (st.beds) return bedRow(inset(st.beds), st.beds.max, S.room.bedWall);
  if (st.of != null) return val(st.of, S) ?? [];
  const out = [];
  for (let x = val(st.from, S); ; x += st.step) {
    S.ctx[st.each] = x;
    if (!cond(st.while, S)) break;
    out.push(x);
  }
  return out;
}

/** Run a step (→ its placement, or null). */
function runStep(st, S) {
  if (st.when != null && !cond(st.when, S)) return null;
  const { R, ctx } = S;
  for (const [k, v] of Object.entries(st.let ?? {})) ctx[k] = val(v, S);
  let t = null;
  if (st.each != null) {
    const names = Array.isArray(st.each) ? st.each : [st.each];
    for (const item of eachOf(st, S)) {
      names.forEach((n, i) => {
        ctx[n] = names.length === 1 ? item : Array.isArray(item) ? item[i] : item[n];
      });
      runSteps(st.steps, S);
    }
  } else if (st.wall) t = R.wall(mk(...val(st.wall, S)), wallsOf(st, S));
  else if (st.put) {
    const pc = mk(...val(st.put, S));
    t = R.put(pc, placeOf(st, S), { force: !!st.force, solid: st.solid !== false });
  } else if (st.table) tableSet(R, ...val(st.table, S));
  else if (st.taken) R.taken.push(val(st.taken, S));
  else if (st.ignite) {
    const { rel, at, ...rest } = st.ignite;
    const [x, y, z] = val(at, S);
    S.ignite = { p: applyY(ctx[rel], x, y, z), ...val(rest, S) };
  }
  if (!t && st.else) t = runStep(st.else, S);
  if (st.as) ctx[st.as] = t;
  return t;
}
const runSteps = (steps, S) => {
  for (const st of steps ?? []) runStep(st, S);
};

/**
 * The furniture of one room. room: a floor plan's room (src/world/gen/city/plan.js: rect, kind, outer, beds,
 * desks); f: its floor's height; doors: the doors in its walls (plan doors); rng: a random source
 * (its unit's: one style a flat). What it holds: its kind's steps (files/roomLayouts.js).
 */
export function furnishRoom(room, { f = 0, doors = [], rng = simRandom, bodies = false } = {}) {
  GENERATOR_RUNS.rooms++;
  const rect = inner(room.rect, roomInset);
  const R = new Room(rect, f, doors, bodies);
  const [x0, z0, x1, z1] = rect;
  const order = wallOrder(room);
  const ctx = {
    f, x0, z0, x1, z1, w: x1 - x0, d: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2,
    kind: room.kind, beds: room.beds ?? null, bedWall: room.bedWall ?? null, order, reversed: order.slice().reverse(),
  };
  const S = { R, room, rng, ctx, ignite: null };
  runSteps(roomLayout(room.kind), S);
  return { prims: R.prims, seats: R.seats, items: R.items, furniture: R.furniture, ignite: S.ignite, placed: R.placed };
}

/**
 * A room's furniture from its placements as a file keeps them (furnishRoom's `placed`: [[[name, …args], q, X, Z], …],
 * each in the room's frame on its floor): the same pieces where they were put, no packing. f: its floor's height.
 */
export function furnishFrom(placed, { f = 0, bodies = false } = {}) {
  const R = new Room([-Infinity, -Infinity, Infinity, Infinity], f, [], bodies);
  for (const [make, q, X, Z] of placed ?? []) {
    if (!PIECES[make[0]]) continue;
    R.put(mk(...make), T(q, X, Z), { force: true, solid: false });
  }
  return { prims: R.prims, seats: R.seats, items: R.items, furniture: R.furniture };
}

/**
 * The furniture of a building's rooms as data (tools/authoring/makeCity.mjs writes it into a scene's building: its
 * `furniture` param): { rooms: { <room id>: placements }, ignite?: [room id, x, y, z] (y from its floor) }. P: its plan
 * (src/world/gen/city/plan.js, its file's), seed: the building's (one style a unit), floors: [lo, hi) of them.
 */
export function furnishData(P, seed, [lo, hi] = [0, P.floors]) {
  const rooms = {};
  let ignite;
  for (const L of P.levels) {
    if (L.floor < lo || L.floor >= hi) continue;
    for (const r of L.rooms) {
      const doors = L.doors.filter((d) => d.a === r.id || d.b === r.id);
      const fr = furnishRoom(r, { f: 0, doors, rng: roomRng(seed, r), bodies: true });
      if (fr.placed.length) rooms[r.id] = fr.placed;
      if (fr.ignite && !ignite) ignite = [r.id, ...fr.ignite.p];
    }
  }
  return { rooms, ...(ignite ? { ignite } : {}) };
}

/** A room's random source: its unit's (one style a flat), by the building's seed. */
export function roomRng(seed, r) {
  const k = r.unit ?? r.id;
  let x = 7;
  for (let i = 0; i < k.length; i++) x = (x * 31 + k.charCodeAt(i)) >>> 0;
  return rng(seed * 131 + (x % 100003));
}

/** A point of a piece's frame (x, z) at height y, in the room. */
function applyY(t, x, y, z) {
  const [a, b] = apply(t, x, z);
  return [a, y, b];
}
