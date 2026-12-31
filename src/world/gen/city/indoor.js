import { search } from '../../../sim/navSearch.js';
import { floorPlan, deskGrid, bedRow, inner, CORE_W, LANDING } from './plan.js';
import { local } from './layout.js';

/**
 * Inside the city's buildings, as its people walk them (no three.js): each building's floor plan
 * (src/world/gen/city/plan.js floorPlan, the plan its model is built from: library/models/cityBuilding.json) as a
 * graph of its rooms joined by their doors, and its stairs (a dog-leg a storey in its core: up
 * the first flight to the half landing at the back, round, up the second), in the world's frame.
 *
 *   const B = buildingIn(city, bi)
 *   indoorWay(B, from, to) -> [[x, y, z]…]   from / to: { room, p: [x, y, z] } (a room id 'floor:k')
 *   spotIn(B, room, what, k) -> { p: [x, y, z], yaw, anim }   a place to sleep, sit, work, stand
 *
 * Built the first time a building is needed (a few tenths of a ms each) and kept.
 */

const FLIGHT = (CORE_W - 0.2) / 2;
const hyp = Math.hypot;

export function buildingIn(city, bi) {
  const C = (city.bcache ??= new Map());
  if (C.has(bi)) return C.get(bi);
  const b = framed(city.layout.buildings[bi]);
  // (its plan its file's where the city has its files, world/gen/city/cityFiles.js cityPlanOf; a city laid out here and now,
  // a test's: the generator's)
  const plan = city.opts?.planOf?.(b) ?? floorPlan({ id: b.id, width: b.width, depth: b.depth, floors: b.floors, floorH: b.floorH, kind: b.kind, mixed: b.mixed, seed: b.seed });
  const [ox, oy, oz] = city.S.O;
  const toPlace = local(b.x, b.z, b.rotation ?? 0);
  const a = ((b.rotation ?? 0) * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const W = (x, z) => {
    const q = toPlace(x, z);
    return [q[0] + ox, q[1] + oz];
  };
  const dirW = (dx, dz) => [c * dx + s * dz, -s * dx + c * dz];
  // (and back: a point of the world in the building's frame)
  const toB = (X, Z) => {
    const dx = X - ox - b.x, dz = Z - oz - b.z;
    return [c * dx - s * dz, s * dx + c * dz];
  };
  const H = plan.floorH;
  const B = { bi, b, plan, W, dirW, toB, H, y0: oy + (city.floorLift ?? 0), rooms: new Map(), adj: new Map(), stairs: [], entrances: [] };
  for (const L of plan.levels) {
    for (const r of L.rooms) {
      const [x0, z0, x1, z1] = r.rect;
      const cw = W((x0 + x1) / 2, (z0 + z1) / 2);
      B.rooms.set(r.id, { ...r, floor: L.floor, cx: cw[0], cz: cw[1], y: B.y0 + L.floor * H });
      B.adj.set(r.id, []);
      if (r.kind === 'stairs') B.stairs[L.floor] = r.id;
    }
    for (const d of L.doors) {
      const p = W(d.p[0], d.p[1]);
      // through the door: its wall's normal (the wall runs along d.axis)
      const n = d.axis === 'x' ? dirW(0, 1) : dirW(1, 0);
      if (d.b == null) {
        B.entrances.push({ id: d.id, room: d.a, p, n: dirW(0, 1), kind: d.kind, w: d.w });
        continue;
      }
      const link = { door: d.id, p, n, kind: d.kind };
      B.adj.get(d.a)?.push({ ...link, to: d.b });
      B.adj.get(d.b)?.push({ ...link, to: d.a });
    }
  }
  // the stairs a storey: the first flight up from the core's front edge, the half landing, the second back
  const core = plan.core;
  const [x0, z0, x1, z1] = core.rect;
  const { run } = core.stair;
  const map = core.entry === 'u0' ? (aa, bb) => W(x0 + bb, z0 + aa) : (aa, bb) => W(x0 + aa, z1 - bb);
  const a1 = FLIGHT / 2, a2 = FLIGHT + 0.2 + FLIGHT / 2, land = run + Math.max(0.5, Math.min(LANDING, (core.entry === 'u0' ? x1 - x0 : z1 - z0) - run) / 2);
  B.storey = (f) => {
    const y = B.y0 + f * H;
    return [
      [...map(a1, 0.05), y],
      [...map(a1, run), y + H / 2],
      [...map(a1, land), y + H / 2],
      [...map(a2, land), y + H / 2],
      [...map(a2, run), y + H / 2],
      [...map(a2, 0.05), y + H],
    ].map(([x, z, yy]) => [x, yy, z]);
  };
  C.set(bi, B);
  return B;
}

/**
 * A building of the layout with its frame: its middle (x, z), width along its front, depth and
 * rotation (as src/world/gen/city/layout.js gives them); a building given only by the contract's footprint
 * and entrances gets them from those (its front: the side of its footprint's box its first
 * entrance is on).
 */
export function framed(b) {
  if (Number.isFinite(b.width) && Number.isFinite(b.x)) return b;
  const xs = b.footprint.map((q) => q[0]), zs = b.footprint.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const e = b.entrances?.[0]?.p ?? [(x0 + x1) / 2, z1];
  const d = { n: Math.abs(e[1] - z0), s: Math.abs(e[1] - z1), w: Math.abs(e[0] - x0), e: Math.abs(e[0] - x1) };
  const facing = Object.keys(d).reduce((a, k) => (d[k] < d[a] ? k : a), 's');
  const along = facing === 'n' || facing === 's';
  let seed = 0;
  for (const ch of String(b.id)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  return { ...b, x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: along ? x1 - x0 : z1 - z0, depth: along ? z1 - z0 : x1 - x0, rotation: { s: 0, e: 90, n: 180, w: 270 }[facing], facing, seed: b.seed ?? seed, floorH: b.floorH ?? 3 };
}

/** The rooms from one to another (Dijkstra over the doors, the stairs between floors): [{ room, door? }]. */
function roomPath(B, from, to) {
  const C = (B.paths ??= new Map());
  const key = from + '|' + to;
  if (!C.has(key)) C.set(key, findRooms(B, from, to));
  return C.get(key);
}
function findRooms(B, from, to) {
  if (from === to) return [{ room: from }];
  const R = B.rooms;
  const Rs = search({
    start: from,
    goal: to,
    next: (cur, add) => {
      const rc = R.get(cur);
      const nb = [...(B.adj.get(cur) ?? [])];
      if (rc.kind === 'stairs') {
        const up = B.stairs[rc.floor + 1], down = B.stairs[rc.floor - 1];
        if (up) nb.push({ to: up, stair: 1, cost: B.H * 3 });
        if (down) nb.push({ to: down, stair: -1, cost: B.H * 3 });
      }
      for (const L of nb) {
        const r2 = R.get(L.to);
        if (!r2) continue;
        add(L.to, L.cost ?? hyp(L.p[0] - rc.cx, L.p[1] - rc.cz) + hyp(r2.cx - L.p[0], r2.cz - L.p[1]), L);
      }
    },
  });
  if (!Rs.found) return null;
  const prev = new Map();
  for (const k of Rs.path(to)) if (k !== from) prev.set(k, { from: Rs.prev(k), L: Rs.via(k) });
  const out = [];
  for (let k = to; k !== from; k = prev.get(k).from) out.push({ room: k, via: prev.get(k).L });
  out.push({ room: from });
  return out.reverse();
}

/**
 * The way inside a building from a point in one room to a point in another: through the doors
 * (half a metre either side of each, square to its wall) and up or down the stairs. Points [x, y, z].
 */
export function indoorWay(B, from, to) {
  const rp = roomPath(B, from.room, to.room);
  const pts = [from.p.slice()];
  if (!rp) {
    pts.push(to.p.slice());
    return pts;
  }
  for (let k = 1; k < rp.length; k++) {
    const { room, via } = rp[k];
    const prevRoom = B.rooms.get(rp[k - 1].room);
    const r = B.rooms.get(room);
    if (via.stair) {
      const st = via.stair > 0 ? B.storey(prevRoom.floor) : B.storey(r.floor).slice().reverse();
      for (const q of st) pts.push(q);
      continue;
    }
    const y = prevRoom.y;
    // (which side of the door each room is: towards its middle)
    const sg = (via.n[0] * (prevRoom.cx - via.p[0]) + via.n[1] * (prevRoom.cz - via.p[1])) >= 0 ? 1 : -1;
    const d = via.kind === 'open' ? 0.3 : 0.5;
    pts.push([via.p[0] + via.n[0] * d * sg, y, via.p[1] + via.n[1] * d * sg]);
    pts.push([via.p[0], y, via.p[1]]);
    pts.push([via.p[0] - via.n[0] * d * sg, y, via.p[1] - via.n[1] * d * sg]);
  }
  pts.push(to.p.slice());
  return pts;
}

/** The entrance a person uses for a unit (its own street door: a shop's; else the main one): { room, p, n, out: [x, z] }. */
export function entranceFor(B, unitId = null) {
  let E = null;
  if (unitId) {
    const u = planUnit(B, unitId);
    if (u) E = B.entrances.find((e) => u.rooms.includes(e.room) && e.kind !== 'garage');
  }
  E ??= B.entrances.find((e) => e.kind === 'entrance') ?? B.entrances.find((e) => e.kind !== 'garage') ?? B.entrances[0];
  return E;
}

/** The rooms of a unit (its plan's), by kind. */
export function unitRooms(B, unitId) {
  const u = planUnit(B, unitId) ?? B.plan.units[0];
  return (u?.rooms ?? []).map((id) => B.rooms.get(id)).filter(Boolean);
}

/** The plan's unit for a layout's unit id: the same id (src/world/gen/city/layout.js), else the same one by its floor, kind and order. */
function planUnit(B, unitId) {
  const P = B.plan.units;
  const u = P.find((q) => q.id === unitId);
  if (u) return u;
  const L = B.b.units ?? [];
  const lu = L.find((q) => q.id === unitId);
  if (!lu) return null;
  const same = (q) => q.floor === lu.floor && q.kind === lu.kind;
  const k = L.filter(same).indexOf(lu);
  const cand = P.filter(same);
  return cand.length ? cand[k % cand.length] : P.find((q) => q.floor === lu.floor) ?? null;
}

/**
 * A place in a room for what someone does there: { p: [x, y, z], yaw (a figure's: 0 looks along
 * +z), anim, room }. what: 'bed' | 'sofa' | 'table' | 'cook' | 'read' | 'desk' (k: which) |
 * 'stand' (k: a spread of them) | 'counter'.
 */
export function spotIn(B, room, what, k = 0) {
  const r = typeof room === 'string' ? B.rooms.get(room) : room;
  const [x0, z0, x1, z1] = inner(r.rect, 0.5);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  const at = (x, z, fx, fz, anim) => {
    const p = B.W(x, z);
    const f = B.dirW(fx, fz);
    return { p: [p[0], r.y, p[1]], yaw: Math.atan2(f[0], f[1]), anim, room: r.id };
  };
  const long = w >= d ? [1, 0] : [0, 1];
  const j = (i, n) => ((((k * 7919) % 97) / 97) - 0.5) * n * (i ? 1 : 0.8);
  switch (what) {
    case 'bed':
      return at(cx + long[1] * w * 0.15, cz + long[0] * d * 0.15, long[0], long[1], 'sleep');
    case 'sofa':
      return at(cx - long[0] * w * 0.2, cz - long[1] * d * 0.2, long[1], long[0], 'sitChair');
    case 'table':
      return at(cx + long[0] * w * 0.2 + j(1, 0.3), cz + long[1] * d * 0.2, -long[1], long[0], 'sitChair');
    case 'read':
      return at(x0 + Math.min(1, w / 3), z0 + Math.min(1, d / 3), 1, 1, 'sitChair');
    case 'cook':
      return at(cx, z0 + Math.min(0.7, d / 3), 0, -1, 'idle');
    case 'counter':
      return at(cx + w * 0.25, z1 - Math.min(2, d / 3), 0, 1, 'idle');
    case 'desk': {
      const g = deskGrid(inner(r.rect), r.kind === 'classroom' ? { pitchX: 1.6, pitchZ: 1.6, max: 30 } : {});
      if (g.length) {
        const q = g[k % g.length];
        return at(q[0], q[1] + 0.55, 0, -1, 'deskSit');
      }
      return at(cx, cz, 0, -1, 'deskSit');
    }
    case 'bedside':
    case 'rowBed': {
      // a ward's or a dormitory's beds: their heads to its window wall (plan.js bedRow), a metre
      // out from it; beside one (a nurse), or in it (the bed's middle, feet away from the wall)
      const wall = r.bedWall ?? 'z0';
      const g = bedRow(inner(r.rect), r.kind === 'ward' ? 4 : 8, wall);
      if (!g.length) return at(cx, cz, 0, 1, what === 'rowBed' ? 'sleep' : 'idle');
      const q = g[k % g.length];
      const [ix0, iz0, ix1, iz1] = inner(r.rect);
      const n = { z0: [0, 1], z1: [0, -1], x0: [1, 0], x1: [-1, 0] }[wall];
      const bx = wall === 'x0' ? ix0 + 1.0 : wall === 'x1' ? ix1 - 1.0 : q.s;
      const bz = wall === 'z0' ? iz0 + 1.0 : wall === 'z1' ? iz1 - 1.0 : q.s;
      if (what === 'rowBed') return at(bx, bz, n[0], n[1], 'sleep');
      // (beside it: across the bed's length, facing it)
      return at(bx + n[1] * 0.75, bz + n[0] * 0.75, -n[1], -n[0], 'idle');
    }
    default: {
      // standing about (a shop's aisles, a hall)
      const u = (((k * 2654435761) >>> 0) % 1000) / 1000, v = (((k * 40503 + 17) >>> 0) % 1000) / 1000;
      return at(x0 + w * (0.15 + 0.7 * u), z0 + d * (0.15 + 0.7 * v), u - 0.5, v - 0.5, 'idle');
    }
  }
}
