/**
 * The floor plans of the city's buildings (no three.js, no DOM: the layout, the building model
 * and the tests share them). One function, `floorPlan(b)`, lays out every floor of a building
 * from its size, its kind and its storeys: the stair core, the corridor, the units (flats,
 * offices, shops, wards, classrooms) and their rooms, and the doors between them. The layout
 * (src/world/gen/city/layout.js) counts its units, beds and desks from it; the building
 * (library/models/cityBuilding.json) builds its walls, stairs, doors and furniture from it; so what the
 * city's people are told is in a building is what is in it.
 *
 * The building's own frame (as library/models/house.json and the headquarters): x along its front
 * (-W/2..W/2), z across it (-D/2..D/2), its front, with the entrance, at +z, y up from the
 * ground. The plan is drawn in (u, v): u = x + W/2 along the front, v = D/2 - z, the depth from
 * the front wall in. Rooms are rectangles that tile the inside of the outer walls (their edges on
 * the inner walls' middle lines); a door is a gap in the wall two rooms share.
 *
 * Plans by kind:
 *  - 'corridor' (apartments, offices, school, hospital, police): a corridor along the length at
 *    mid-depth; on the ground floor a lobby from the entrance in the front wall to it, the stair
 *    core straight across the corridor from the lobby (the same column on every floor: a
 *    utility room over the lobby); the units in the strips in front of and behind the corridor.
 *  - 'hall' (a shop, the fire station): one hall a floor, the stair core against the back wall
 *    in the middle with a store room either side of it.
 *  - 'house' (a terraced house): a hall along one side wall from the front door to the back,
 *    the stairs off it, a front and a back room (living room and kitchen downstairs, bedrooms
 *    upstairs), a bathroom beside the stairs.
 *
 * The stairs (`core`): a dog-leg stair a storey, in two flights of half a storey each, side by
 * side in the core (the first up from the floor's landing edge to a half landing at the back,
 * the second back to the next floor), steps of 0.3 m by at most 0.2 m: walked by people and
 * found by ai/enemies.js paths (a step up of at most 0.45 m in 0.4 m).
 */

import RULES from '../../../files/rules/cityRules.json' with { type: 'json' };

// (the sizes: src/files/rules/cityRules.json's plan)
const S = RULES.plan;
export const WT = S.outerWall; // outer walls (m)
export const IW = S.innerWall; // inner walls
export const CORRIDOR = S.corridor; // corridor width
export const CORE_W = S.coreWidth; // the stair core across (two flights of 1.3 m and a 0.2 m wall between)
export const LANDING = S.landing; // the half landing at the back of the core (at least)
export const TREAD = S.tread; // a step's going
export const MAX_RISE = S.maxRise; // a step's rise (at most)
export const DOOR_W = S.innerDoor; // an inner door
export const WET_W = S.wetColumn; // a flat's hall, bathroom and kitchen column
export const HALL_D = S.hallDepth; // a flat's hall (from the corridor in)
export const BATH_D = S.bathDepth;

/**
 * How often the generator ran in this page or process (its layouts, plans and rooms furnished): a scene opened from
 * its file runs none (test/cityFromFile.test.js).
 */
export const GENERATOR_RUNS = { layouts: 0, plans: 0, rooms: 0 };

/** The stair of one storey: its steps a flight, their rise, the flights' run (m). */
export function stairOf(floorH) {
  const n = Math.ceil(floorH / 2 / MAX_RISE - 1e-9);
  return { n, rise: floorH / 2 / n, run: n * TREAD };
}

/** The depth of a stair core along its flights (the flights' run and the half landing). */
export const coreDepth = (floorH) => stairOf(floorH).run + LANDING;

/** Which plan a kind of building has. */
export function planKind(kind) {
  if (kind === 'house') return 'house';
  if (kind === 'shop' || kind === 'fire') return 'hall';
  return 'corridor';
}

/**
 * The desks of a room laid out in rows (an office, a classroom): desks 1.4 × 0.7 m, 1.8 m apart
 * along x and 2.0 m across, 1.2 m clear of the walls (a way round them). Returns [[x, z] desk middles] (its chair at
 * +z of each). rect: [x0, z0, x1, z1].
 */
export function deskGrid(rect, { pitchX = 1.8, pitchZ = 2.0, margin = 1.2, max = 40 } = {}) {
  const [x0, z0, x1, z1] = rect;
  const w = x1 - x0 - 2 * margin, d = z1 - z0 - 2 * margin - 0.6;
  const nx = Math.max(0, Math.floor((w - 1.4) / pitchX) + 1);
  const nz = Math.max(0, Math.floor((d - 1.3) / pitchZ) + 1);
  const out = [];
  if (w < 1.4 || d < 1.3) return out;
  const ox = (x0 + x1) / 2 - ((nx - 1) * pitchX) / 2;
  const oz = (z0 + z1) / 2 - 0.3 - ((nz - 1) * pitchZ) / 2;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (out.length < max) out.push([ox + i * pitchX, oz + j * pitchZ]);
  return out;
}

/**
 * The beds of a ward or a dormitory: their heads to a wall (its window wall: the doors are in
 * the others), 1.4 m apart. Returns [{ s (along that wall), wall }].
 */
export function bedRow(rect, max, wall = 'z0') {
  const [x0, z0, x1, z1] = rect;
  const alongX = wall === 'z0' || wall === 'z1';
  const L = alongX ? x1 - x0 : z1 - z0;
  const n = Math.max(0, Math.min(max, Math.floor((L - 0.6) / 1.4)));
  const out = [];
  for (let k = 0; k < n; k++) out.push({ s: (alongX ? x0 : z0) + 0.3 + 1.4 * (k + 0.5) + (L - 0.6 - n * 1.4) / 2, wall });
  return out;
}

const r2 = (v) => Math.round(v * 1000) / 1000;

/**
 * Every floor of a building: { W, D, floorH, floors, plan, core, levels: [{ floor, rooms, doors }],
 * units, entrances }.
 *  b: { width (along its front), depth, floors, floorH, kind, mixed? (shops on the ground floor),
 *       seed? }
 *  rooms: { id, kind, rect: [x0, z0, x1, z1] (its frame), unit (id or null), beds, desks, outer:
 *           [the sides on the outer walls: 'x0' | 'x1' | 'z0' | 'z1'] }
 *  doors: { id, a, b (room ids; b null: out of the building), p: [x, z], axis: 'x' | 'z' (the wall
 *           runs along), w, kind: 'door' | 'entrance' | 'shop' | 'garage' | 'open' }
 *  units: { id, floor, kind: 'flat' | 'office' | 'shop', use, beds, desks, rooms: [room ids] }
 *  core:  { rect, entry: 'v0' | 'u0' (the side its flights start from: toward the front, or the
 *           hall along a house's side), stair }
 */
export function floorPlan(b) {
  GENERATOR_RUNS.plans++;
  const W = b.width, D = b.depth, H = b.floorH, F = Math.max(1, Math.round(b.floors));
  const plan = b.plan ?? planKind(b.kind);
  const toRect = (u0, v0, u1, v1) => [r2(u0 - W / 2), r2(D / 2 - v1), r2(u1 - W / 2), r2(D / 2 - v0)];
  const CD = coreDepth(H);
  const stair = stairOf(H);
  const levels = [];
  const units = [];
  const entrances = [];
  let core;
  for (let f = 0; f < F; f++) levels.push({ floor: f, rooms: [], doors: [] });
  const room = (L, kind, uv, o = {}) => {
    const r = { id: `${L.floor}:${L.rooms.length}`, kind, rect: toRect(...uv), unit: o.unit ?? null, beds: o.beds ?? 0, desks: o.desks ?? 0 };
    r.outer = outerSides(r.rect, W, D);
    if (kind === 'office' || kind === 'classroom') r.desks = deskGrid(inner(r.rect), kind === 'classroom' ? { pitchX: 1.6, pitchZ: 1.6, max: 30 } : {}).length;
    if (kind === 'ward' || kind === 'dorm') {
      r.bedWall = r.outer.find((q) => q[0] === 'z') ?? r.outer[0] ?? 'z0';
      r.beds = bedRow(inner(r.rect), kind === 'ward' ? 4 : 8, r.bedWall).length;
    }
    L.rooms.push(r);
    return r;
  };
  const door = (L, a, bb, kind = 'door', o = {}) => {
    const d = doorBetween(a, bb, o.w ?? (kind === 'open' ? 2.0 : DOOR_W), o.at);
    if (!d) return null;
    const rec = { id: `${L.floor}:d${L.doors.length}`, a: a.id, b: bb?.id ?? null, ...d, kind };
    L.doors.push(rec);
    return rec;
  };
  const outDoor = (L, a, kind, w, at = 0.5) => {
    // a door in the front wall (+z), out of room a: `at` along its front edge
    const [x0, , x1, z1] = a.rect;
    const x = x0 + (x1 - x0) * at;
    const rec = { id: `${L.floor}:d${L.doors.length}`, a: a.id, b: null, p: [r2(x), r2(D / 2 - WT / 2)], axis: 'x', w, kind };
    if (z1 < D / 2 - WT - 0.01) return null;
    L.doors.push(rec);
    return rec;
  };
  const unit = (L, kind, use) => {
    const u = { id: `${b.id ?? 'b'}-f${L.floor}-u${units.filter((q) => q.floor === L.floor).length}`, floor: L.floor, kind, use, beds: 0, desks: 0, rooms: [] };
    units.push(u);
    return u;
  };
  const finish = (u, rooms) => {
    for (const r of rooms) {
      r.unit = u.id;
      u.rooms.push(r.id);
      u.beds += r.beds;
      u.desks += r.desks;
    }
  };

  if (plan === 'corridor') {
    const cv0 = WT + (D - 2 * WT - CORRIDOR) / 2;
    const cv1 = cv0 + CORRIDOR;
    const uc = W / 2;
    core = { uv: [uc - CORE_W / 2, cv1, uc + CORE_W / 2, D - WT], entry: 'v0', stair };
    const parts = [
      { u: [WT, uc - CORE_W / 2], v: [WT, cv0], c: cv0, dir: -1, front: true },
      { u: [uc + CORE_W / 2, W - WT], v: [WT, cv0], c: cv0, dir: -1, front: true },
      { u: [WT, uc - CORE_W / 2], v: [cv1, D - WT], c: cv1, dir: 1, front: false },
      { u: [uc + CORE_W / 2, W - WT], v: [cv1, D - WT], c: cv1, dir: 1, front: false },
    ];
    for (const L of levels) {
      const f = L.floor;
      const corr = room(L, 'corridor', [WT, cv0, W - WT, cv1]);
      const stairs = room(L, 'stairs', core.uv);
      door(L, corr, stairs, 'open', { w: CORE_W - 0.2 });
      const hall = room(L, f === 0 ? 'lobby' : 'utility', [uc - CORE_W / 2, WT, uc + CORE_W / 2, cv0]);
      if (f === 0) {
        door(L, corr, hall, 'open', { w: 2.0 });
        const e = outDoor(L, hall, 'entrance', 1.6);
        entrances.push({ p: e.p.slice(), kind: 'main', door: e.id });
      } else door(L, corr, hall);
      for (const P of parts) {
        const use = unitUse(b, f, P);
        const sv = (s0, s1) => {
          // (s from the corridor's wall to the outer wall)
          const a = P.c + P.dir * s0, c = P.c + P.dir * s1;
          return [Math.min(a, c), Math.max(a, c)];
        };
        const depth = Math.abs(P.v[1] - P.v[0]);
        const len = P.u[1] - P.u[0];
        const target = use === 'flat' ? 9 + ((b.seed ?? 0) % 3) : use === 'shop' ? 8 : use === 'ward' || use === 'classroom' ? 7.5 : 12;
        let n = Math.max(1, Math.round(len / target));
        const minW = use === 'flat' ? 5.8 : 4;
        while (n > 1 && len / n < minW) n--;
        for (let k = 0; k < n; k++) {
          const u0 = P.u[0] + (len * k) / n, u1 = P.u[0] + (len * (k + 1)) / n;
          const uv = (a0, a1, s0, s1) => {
            const [v0, v1] = sv(s0, s1);
            return [a0, v0, a1, v1];
          };
          if (use === 'flat') {
            const u = unit(L, 'flat', 'home');
            const rooms = flatRooms(L, room, door, corr, uv, u0, u1, depth);
            finish(u, rooms);
          } else if (use === 'shop') {
            const u = unit(L, 'shop', 'shop');
            const r = room(L, 'shop', uv(u0, u1, 0, depth));
            door(L, corr, r);
            const e = outDoor(L, r, 'shop', 1.4);
            if (e) entrances.push({ p: e.p.slice(), kind: 'shop', door: e.id, unit: u.id });
            finish(u, [r]);
          } else {
            const kindOf = { office: 'office', ward: 'ward', classroom: 'classroom', reception: 'office', cells: 'cell' }[use] ?? 'office';
            const u = unit(L, 'office', use);
            const rooms = [];
            const w = u1 - u0;
            if (kindOf === 'office' && w >= 11) {
              // an open-plan office and a meeting room at its end
              const m = room(L, 'meeting', uv(u1 - 3.6, u1, 0, depth));
              const o = room(L, 'office', uv(u0, u1 - 3.6, 0, depth));
              door(L, corr, o);
              door(L, o, m);
              rooms.push(o, m);
            } else if (kindOf === 'cell') {
              const r = room(L, 'cell', uv(u0, u1, 0, depth), { beds: 1 });
              door(L, corr, r, 'door', { locked: false });
              rooms.push(r);
            } else {
              const r = room(L, kindOf, uv(u0, u1, 0, depth));
              door(L, corr, r);
              rooms.push(r);
            }
            finish(u, rooms);
          }
        }
      }
    }
  } else if (plan === 'hall') {
    const uc = W / 2;
    const v0 = D - WT - CD;
    core = { uv: [uc - CORE_W / 2, v0, uc + CORE_W / 2, D - WT], entry: 'v0', stair };
    for (const L of levels) {
      const f = L.floor;
      const kind = b.kind === 'fire' ? (f === 0 ? 'garage' : 'dorm') : f === 0 ? 'shop' : 'office';
      const main = room(L, kind, [WT, WT, W - WT, v0]);
      const stairs = room(L, 'stairs', core.uv);
      door(L, main, stairs, 'open', { w: CORE_W - 0.2 });
      const sideKinds = b.kind === 'fire' && f > 0 ? ['kitchen', 'bathroom'] : ['storage', 'storage'];
      const left = room(L, sideKinds[0], [WT, v0, uc - CORE_W / 2, D - WT]);
      const right = room(L, sideKinds[1], [uc + CORE_W / 2, v0, W - WT, D - WT]);
      door(L, main, left);
      door(L, main, right);
      const use = kind === 'garage' ? 'garage' : kind === 'dorm' ? 'dorm' : kind;
      const u = unit(L, kind === 'shop' ? 'shop' : kind === 'dorm' ? 'flat' : 'office', use);
      finish(u, [main, left, right]);
      if (f === 0) {
        if (b.kind === 'fire') {
          // the engine bay's doors, the people's door beside them
          for (const at of [0.22, 0.6]) outDoor(L, main, 'garage', 3.4, at);
          const e = outDoor(L, main, 'entrance', 1.0, 0.9);
          entrances.push({ p: e.p.slice(), kind: 'main', door: e.id });
        } else {
          const e = outDoor(L, main, 'entrance', 2.0, 0.5);
          entrances.push({ p: e.p.slice(), kind: 'main', door: e.id });
        }
      }
    }
  } else {
    // a terraced house: the hall along the x0 side wall, the stairs off it, rooms beside them
    const hu1 = WT + 1.4;
    const vm = WT + Math.max(2.8, (D - 2 * WT - CORE_W) * 0.5);
    core = { uv: [hu1, vm, hu1 + CD, vm + CORE_W], entry: 'u0', stair };
    const u = { id: `${b.id ?? 'b'}-f0-u0`, floor: 0, floors: F, kind: 'flat', use: 'home', beds: 0, desks: 0, rooms: [] };
    units.push(u);
    for (const L of levels) {
      const f = L.floor;
      const hall = room(L, f === 0 ? 'hall' : 'landing', [WT, WT, hu1, D - WT]);
      const stairs = room(L, 'stairs', core.uv);
      door(L, hall, stairs, 'open', { w: CORE_W - 0.2 });
      const front = room(L, f === 0 ? 'living' : 'bedroom', [hu1, WT, W - WT, vm], { beds: f === 0 ? 0 : 1 });
      const back = room(L, f === 0 ? 'kitchen' : f === 2 ? 'study' : 'bedroom', [hu1, vm + CORE_W, W - WT, D - WT], { beds: f === 0 || f === 2 ? 0 : 1 });
      const bath = room(L, 'bathroom', [hu1 + CD, vm, W - WT, vm + CORE_W]);
      door(L, hall, front);
      door(L, hall, back);
      door(L, back, bath);
      if (f === 0) {
        const e = outDoor(L, hall, 'entrance', 1.0);
        entrances.push({ p: e.p.slice(), kind: 'main', door: e.id });
      }
      finish(u, [hall, front, back, bath]);
    }
  }
  core.rect = toRect(...core.uv);
  return { W, D, floorH: H, floors: F, plan, core, levels, units, entrances };
}

/** What a strip of a corridor building holds on a floor. */
function unitUse(b, f, P) {
  switch (b.kind) {
    case 'apartments':
      return f === 0 && b.mixed && P.front ? 'shop' : 'flat';
    case 'offices':
      return f === 0 && b.mixed && P.front ? 'shop' : 'office';
    case 'hospital':
      return f === 0 ? 'reception' : 'ward';
    case 'school':
      return 'classroom';
    case 'police':
      return f === 0 && !P.front ? 'cells' : 'office';
    default:
      return 'office';
  }
}

/**
 * A flat between u0 and u1 of a strip (depth from the corridor's wall to the outer wall): a hall
 * by its door off the corridor, a bathroom behind the hall and the kitchen at the window, the
 * living room beside them, one or two bedrooms (a studio has its bed in the living room).
 */
function flatRooms(L, room, door, corr, uv, u0, u1, depth) {
  const fw = u1 - u0;
  const k0 = HALL_D, k1 = HALL_D + BATH_D;
  const out = [];
  const wet = (a) => {
    const hall = room(L, 'hall', uv(a, a + WET_W, 0, k0));
    const bath = room(L, 'bathroom', uv(a, a + WET_W, k0, k1));
    const kitchen = room(L, 'kitchen', uv(a, a + WET_W, k1, depth));
    door(L, corr, hall, 'door');
    door(L, hall, bath, 'door', { at: 0 });
    return { hall, bath, kitchen };
  };
  if (fw < 7.2) {
    const living = room(L, 'living', uv(u0, u1 - WET_W, 0, depth), { beds: 1 });
    const w = wet(u1 - WET_W);
    door(L, w.hall, living);
    door(L, living, w.kitchen);
    out.push(living, w.hall, w.bath, w.kitchen);
  } else if (fw < 10.4) {
    const bw = Math.max(2.8, (fw - WET_W) * 0.45);
    const living = room(L, 'living', uv(u0, u1 - WET_W - bw, 0, depth));
    const w = wet(u1 - WET_W - bw);
    const bed = room(L, 'bedroom', uv(u1 - bw, u1, 0, depth), { beds: 1 });
    door(L, w.hall, living);
    door(L, living, w.kitchen);
    door(L, w.hall, bed);
    out.push(living, w.hall, w.bath, w.kitchen, bed);
  } else {
    const bw = Math.max(2.8, (fw - WET_W) * 0.3);
    const bed2 = room(L, 'bedroom', uv(u0, u0 + bw, 0, depth), { beds: 1 });
    const living = room(L, 'living', uv(u0 + bw, u1 - WET_W - bw, 0, depth));
    const w = wet(u1 - WET_W - bw);
    const bed1 = room(L, 'bedroom', uv(u1 - bw, u1, 0, depth), { beds: 1 });
    door(L, w.hall, living);
    door(L, living, w.kitchen);
    door(L, w.hall, bed1);
    door(L, living, bed2);
    out.push(bed2, living, w.hall, w.bath, w.kitchen, bed1);
  }
  return out;
}

/** A room's rect inside its walls (half an inner wall off each side). */
export function inner(rect, m = IW / 2) {
  return [rect[0] + m, rect[1] + m, rect[2] - m, rect[3] - m];
}

/** The sides of a room on the building's outer walls. */
function outerSides(rect, W, D) {
  const e = 0.01;
  const out = [];
  if (rect[0] <= -W / 2 + WT + e) out.push('x0');
  if (rect[2] >= W / 2 - WT - e) out.push('x1');
  if (rect[1] <= -D / 2 + WT + e) out.push('z0');
  if (rect[3] >= D / 2 - WT - e) out.push('z1');
  return out;
}

/**
 * The door between two rooms: in the middle of the wall they share (or `at` 0..1 along it),
 * { p: [x, z], axis, w } or null where they share too little of a wall for it.
 */
export function doorBetween(a, b, w, at = 0.5) {
  const A = a.rect, B = b.rect, e = 0.01;
  let axis, fixed, lo, hi;
  if (Math.abs(A[2] - B[0]) < e || Math.abs(A[0] - B[2]) < e) {
    axis = 'z';
    fixed = Math.abs(A[2] - B[0]) < e ? A[2] : A[0];
    lo = Math.max(A[1], B[1]);
    hi = Math.min(A[3], B[3]);
  } else if (Math.abs(A[3] - B[1]) < e || Math.abs(A[1] - B[3]) < e) {
    axis = 'x';
    fixed = Math.abs(A[3] - B[1]) < e ? A[3] : A[1];
    lo = Math.max(A[0], B[0]);
    hi = Math.min(A[2], B[2]);
  } else return null;
  if (hi - lo < w + 0.3) {
    if (hi - lo < 0.7) return null;
    w = hi - lo - 0.3;
  }
  const c = lo + w / 2 + 0.15 + (hi - lo - w - 0.3) * at;
  return { p: axis === 'z' ? [r2(fixed), r2(c)] : [r2(c), r2(fixed)], axis, w: r2(w) };
}
