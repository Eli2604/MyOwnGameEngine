/**
 * A group's test arena (WP-GROUPFLOW, FEAT-448): the walls, low walls, doors, cover, fires and cars put down
 * round a group in the 👥 Groups editor's small arena, saved with the group (g.arena; not a scene) and gone
 * round by its preview (ai/groupBehaviour.js stepGroup): the way planned round what is solid, low walls
 * vaulted by those who can (men, dogs), a doorway open to men only, a fire fled. Pure logic (no three.js,
 * no DOM); the numbers in src/files/rules/groupFlow.json arena.
 *
 *   g.arena = { obstacles: [{ id, kind, x, z, yaw (degrees), size?: [w, d] }] }   kind: ARENA_KINDS
 *
 *   normalizeArena(a) → the arena made sound, or null (none, or empty)
 *   addObstacle(A, kind, x, z, yaw?) → the obstacle · moveObstacle(A, id, x, z, yaw?) · removeObstacle(A, id)
 *   boxOf(o) → its footprint { x, z, c, s, hw, hd, h, K } · inBox(B, x, z, pad)
 *   passOf(o, as) → 'open' | 'solid' | 'vault' | 'fire' for a member of kind as ('man', 'dog', 'animal' …)
 *   segmentBlocked(A, a, b, as, o) → does the straight way from a to b ([x, z]) cross what he cannot pass?
 *   sightBlocked(A, a, b) → does something tall enough stand between a and b (the triggers' seen)?
 *   planPath(A, from, to, as) → [[x, z] …] round it (sim/navSearch.js search on a grid; string-pulled), or null
 *   avoidArena(M, A, dt) → the members' velocities bent: off what is solid to them, away from fires;
 *                          each over a low wall marked (m.vaulting: the obstacle)
 *   arenaThings(A) → what in it a trigger may see: [{ kind: 'fire' | 'car' | 'threat' (an enemy) | …, p: [x, y, z], id }]
 *
 * WP-GROUPGRAPH1 (FEAT-448): a shut door (kind doorShut) is solid to all until it is breached (o.open: the run's own copy
 * of the arena, openDoor; never saved: normalizeArena leaves it out), then a doorway as the others; an enemy (kind
 * enemy) is a threat a seen trigger sees (the graph's contact). The drills' places (numbers: groupFlow.json arena.drill):
 *   coverSpots(A, from, centre) → [{ p: [x, z], o: obstacle id }] the places behind the cover within reach of the group's
 *                          centre, on the face turned from `from` (the threat), nearest the centre first
 *   shutDoor(A, which, centre) → the door to breach: its id, or 'nearest' (the nearest shut one not open yet)
 *   stackSpots(o, from, n) → n places in the stack beside door o on the side of `from` (the group), the first nearest it
 *   doorWay(o, from, k) → { near, far, inside } the doorway's mouth on each side and the k-th man's place past it
 *   openDoor(A, id) → a copy of the arena with that door open (the preview's run: what it now goes through)
 */
import RULES from '../files/rules/groupFlow.json' with { type: 'json' };
import { search, stringPull } from '../sim/navSearch.js';

export const ARENA = RULES.arena;
export const ARENA_KINDS = ARENA.kinds;
/** The drills' numbers (WP-GROUPGRAPH1): cover and breach. */
export const DRILL = ARENA.drill;
const DEG = Math.PI / 180;
const r2 = (v) => Math.round(v * 100) / 100 + 0;
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);

/** The arena made sound: its obstacles (known kinds, at most ARENA.max), or null when it has none. */
export function normalizeArena(a) {
  const list = Array.isArray(a?.obstacles) ? a.obstacles : [];
  const used = new Set();
  const out = [];
  for (const o of list) {
    if (!o || !ARENA_KINDS[o.kind] || out.length >= ARENA.max) continue;
    let id = typeof o.id === 'string' && /^[\w.-]{1,24}$/.test(o.id) ? o.id : null;
    if (!id || used.has(id)) id = freeId(used);
    used.add(id);
    const q = { id, kind: o.kind, x: r2(num(o.x, 0)), z: r2(num(o.z, 0)), yaw: r2(((num(o.yaw, 0) % 360) + 360) % 360) };
    if (Array.isArray(o.size) && o.size.length === 2 && o.size.every((v) => Number.isFinite(+v) && +v > 0)) q.size = [r2(Math.min(40, +o.size[0])), r2(Math.min(40, +o.size[1]))];
    out.push(q);
  }
  return out.length ? { obstacles: out } : null;
}
function freeId(used) {
  for (let i = 1; ; i++) if (!used.has(`o${i}`)) return `o${i}`;
}

/** A new obstacle into the arena (A: { obstacles }) at (x, z), turned yaw degrees. → it (null: full, or no such kind). */
export function addObstacle(A, kind, x, z, yaw = 0) {
  if (!A || !ARENA_KINDS[kind]) return null;
  A.obstacles ??= [];
  if (A.obstacles.length >= ARENA.max) return null;
  const o = { id: freeId(new Set(A.obstacles.map((q) => q.id))), kind, x: r2(+x || 0), z: r2(+z || 0), yaw: r2(+yaw || 0) };
  A.obstacles.push(o);
  return o;
}
export function moveObstacle(A, id, x, z, yaw) {
  const o = A?.obstacles?.find((q) => q.id === id);
  if (!o) return false;
  o.x = r2(+x || 0);
  o.z = r2(+z || 0);
  if (yaw != null) o.yaw = r2(((+yaw % 360) + 360) % 360);
  return true;
}
export function removeObstacle(A, id) {
  const n = A?.obstacles?.length ?? 0;
  if (!n) return false;
  A.obstacles = A.obstacles.filter((q) => q.id !== id);
  return A.obstacles.length < n;
}

/** Its footprint: centre, the yaw's cos and sin, half width (along its x) and half depth, height, its kind. */
export function boxOf(o) {
  const K = ARENA_KINDS[o.kind] ?? ARENA_KINDS.wall;
  const [w, d] = o.size ?? K.size;
  const a = (o.yaw ?? 0) * DEG;
  return { x: o.x, z: o.z, c: Math.cos(a), s: Math.sin(a), hw: w / 2, hd: d / 2, h: K.h, K, o };
}
/** (x, z) in the box's own frame. */
const local = (B, x, z) => {
  const dx = x - B.x, dz = z - B.z;
  return [dx * B.c - dz * B.s, dx * B.s + dz * B.c];
};
const world = (B, lx, lz) => [B.x + lx * B.c + lz * B.s, B.z - lx * B.s + lz * B.c];
export function inBox(B, x, z, pad = 0) {
  const [lx, lz] = local(B, x, z);
  return Math.abs(lx) <= B.hw + pad && Math.abs(lz) <= B.hd + pad;
}

/** What an obstacle is to a member of kind `as`: open (he goes through), solid, vault (he goes over it), fire. */
export function passOf(o, as = 'man') {
  const K = ARENA_KINDS[o.kind];
  if (!K) return 'open';
  if (K.fire) return 'fire';
  if (K.vault) return ARENA.vault.who.includes(as) ? 'vault' : 'solid';
  // (a shut door: solid to all till it is breached; WP-GROUPGRAPH1)
  if (K.door) return K.shut && !o.open ? 'solid' : ARENA.doorWho.includes(as) ? 'open' : 'solid';
  return K.solid ? 'solid' : 'open';
}
/** (kept off the arena itself, so its JSON stays its obstacles: the footprints and grids by arena) */
const CACHE = new WeakMap();
const cacheOf = (A) => {
  let C = CACHE.get(A);
  if (!C) CACHE.set(A, (C = { of: null, boxes: [], grids: new Map() }));
  return C;
};
function boxesOf(A) {
  if (!A?.obstacles) return [];
  const C = cacheOf(A);
  const key = JSON.stringify(A.obstacles);
  if (C.of !== key) ((C.of = key), (C.boxes = A.obstacles.map(boxOf)));
  return C.boxes;
}

/** Is the point inside what blocks him (a fire: within its radius)? */
function blockedAt(boxes, x, z, as, pad) {
  for (const B of boxes) {
    const p = passOf(B.o, as);
    if (p === 'solid' && inBox(B, x, z, pad)) return true;
    if (p === 'fire' && Math.hypot(x - B.x, z - B.z) < B.K.radius + pad) return true;
  }
  return false;
}
/** Does the straight way from a to b cross what he cannot pass (o.pad: his body's clearance)? */
export function segmentBlocked(A, a, b, as = 'man', o = {}) {
  if (!A?.obstacles?.length) return false;
  const pad = o.pad ?? ARENA.pad;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(d / 0.25));
  const boxes = boxesOf(A);
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    if (blockedAt(boxes, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, as, pad)) return true;
  }
  return false;
}
/** Does something taller than the eye's line stand between a and b ([x, z])? (seeing over low walls and cover) */
export function sightBlocked(A, a, b, eye = 1.5) {
  if (!A?.obstacles?.length) return false;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(d / 0.25));
  // (not a fire, an enemy (what is looked at), a door breached open)
  const tall = boxesOf(A).filter((B) => B.h >= eye && !B.K.fire && !B.K.threat && !B.o.open);
  if (!tall.length) return false;
  for (let k = 1; k < n; k++) {
    const t = k / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    if (tall.some((B) => inBox(B, x, z))) return true;
  }
  return false;
}

/* ---------------- the way round: a grid over the arena ---------------- */

/** The grid's costs for a kind (Infinity: blocked; a low wall: its vault cost; near a fire: its cost), kept on the arena. */
function costGrid(A, as) {
  const G = ARENA.grid;
  const key = `${as}|${JSON.stringify(A.obstacles)}`;
  const grids = cacheOf(A).grids;
  if (grids.has(key)) return grids.get(key);
  if (grids.size > 8) grids.clear();
  const n = Math.round((2 * G.half) / G.cell);
  const cost = new Float32Array(n * n).fill(1);
  const pad = ARENA.pad;
  for (const B of boxesOf(A)) {
    const p = passOf(B.o, as);
    if (p === 'open') continue;
    const reach = p === 'fire' ? B.K.fear : Math.hypot(B.hw, B.hd) + pad + G.cell;
    const i0 = Math.max(0, Math.floor((B.x - reach + G.half) / G.cell)), i1 = Math.min(n - 1, Math.ceil((B.x + reach + G.half) / G.cell));
    const j0 = Math.max(0, Math.floor((B.z - reach + G.half) / G.cell)), j1 = Math.min(n - 1, Math.ceil((B.z + reach + G.half) / G.cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = -G.half + (i + 0.5) * G.cell, z = -G.half + (j + 0.5) * G.cell, k = j * n + i;
        if (p === 'solid' && inBox(B, x, z, pad + G.cell * 0.5)) cost[k] = Infinity;
        else if (p === 'vault' && inBox(B, x, z, pad)) cost[k] = Math.max(cost[k], ARENA.vault.cost);
        else if (p === 'fire') {
          const d = Math.hypot(x - B.x, z - B.z);
          if (d < B.K.radius + pad + G.cell * 0.5) cost[k] = Infinity;
          else if (d < B.K.fear) cost[k] = Math.max(cost[k], 1 + ARENA.fireCost * (1 - d / B.K.fear));
        }
      }
  }
  // (a doorway open to him (WP-GROUPGRAPH1): the walls' clearance beside it does not close it on the grid)
  for (const B of boxesOf(A)) {
    if (!B.K.door || passOf(B.o, as) !== 'open') continue;
    const reach = Math.hypot(B.hw, B.hd) + pad + G.cell * 2;
    const i0 = Math.max(0, Math.floor((B.x - reach + G.half) / G.cell)), i1 = Math.min(n - 1, Math.ceil((B.x + reach + G.half) / G.cell));
    const j0 = Math.max(0, Math.floor((B.z - reach + G.half) / G.cell)), j1 = Math.min(n - 1, Math.ceil((B.z + reach + G.half) / G.cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const [lx, lz] = local(B, -G.half + (i + 0.5) * G.cell, -G.half + (j + 0.5) * G.cell);
        if (Math.abs(lx) <= B.hw && Math.abs(lz) <= B.hd + pad + G.cell * 1.5) cost[j * n + i] = 1;
      }
  }
  const out = { n, cost };
  grids.set(key, out);
  return out;
}
/** The way from `from` to `to` ([x, z]) for a member of kind `as`, round what blocks him: its points, from → to; null: no way (or off the grid). */
export function planPath(A, from, to, as = 'man') {
  const G = ARENA.grid;
  const { n, cost } = costGrid(A, as);
  const cellOf = (x, z) => {
    const i = Math.floor((x + G.half) / G.cell), j = Math.floor((z + G.half) / G.cell);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
  };
  const s = cellOf(from[0], from[1]), g = cellOf(to[0], to[1]);
  if (s < 0 || g < 0) return null;
  const gi = g % n, gj = (g - gi) / n;
  const R = search({
    size: n * n,
    start: s,
    goal: g,
    maxNodes: G.maxNodes,
    h: (k) => {
      const i = k % n, j = (k - i) / n;
      return Math.hypot(i - gi, j - gj);
    },
    next: (k, add) => {
      const i = k % n, j = (k - i) / n;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          const q = b * n + a, c = cost[q];
          if (!(c < Infinity)) continue;
          // (no corner cut past a blocked cell)
          if (di && dj && (!(cost[j * n + a] < Infinity) || !(cost[b * n + i] < Infinity))) continue;
          add(q, (di && dj ? Math.SQRT2 : 1) * Math.max(c, cost[k] < Infinity ? cost[k] : 1));
        }
    },
  });
  const end = R.found ? R.end : R.closest;
  const cells = R.path(end);
  if (!cells.length) return null;
  const pts = cells.map((k) => {
    const i = k % n, j = (k - i) / n;
    return [-G.half + (i + 0.5) * G.cell, -G.half + (j + 0.5) * G.cell];
  });
  pts[0] = [from[0], from[1]];
  if (R.found) pts[pts.length - 1] = [to[0], to[1]];
  // (string-pulled: straight where it may go straight, and not through a low wall or by a fire when it went round)
  const clear = (a, b) => !segmentBlocked(A, a, b, as) && !costlier(A, a, b, as);
  return stringPull(pts, clear);
}
/** Does the straight way pass something it costs more to cross (a low wall, a fire's heat) than to go round? */
function costlier(A, a, b, as) {
  for (const B of boxesOf(A)) {
    const p = passOf(B.o, as);
    if (p !== 'vault' && p !== 'fire') continue;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(d / 0.25));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n;
      if (p === 'vault' ? inBox(B, x, z) : Math.hypot(x - B.x, z - B.z) < B.K.fear * 0.8) return true;
    }
  }
  return false;
}

/**
 * The members' velocities bent by the arena (dt s): away from a fire within its fear distance (harder the closer: they run);
 * what is solid to them slid along, not walked into (the part of the velocity into it taken off; one inside pushed out);
 * each one over a low wall he vaults marked (m.vaulting: the obstacle, its depth done m.vaultK 0..1). M: the members moving.
 */
export function avoidArena(M, A, dt, runOf = () => 4) {
  if (!A?.obstacles?.length) return;
  const pad = ARENA.pad;
  const boxes = boxesOf(A);
  for (const m of M) {
    const as = m.as ?? 'man';
    m.vaulting = null;
    m.fleeingFire = false;
    for (const B of boxes) {
      const p = passOf(B.o, as);
      if (p === 'open') continue;
      // (a bird, a fish aloft over it: not in its way)
      if (p !== 'fire' && (m.p[1] ?? 0) > B.h) continue;
      if (p === 'fire') {
        const dx = m.p[0] - B.x, dz = m.p[2] - B.z, d = Math.max(0.05, Math.hypot(dx, dz));
        if (d < B.K.fear) {
          const k = 1 - d / B.K.fear, run = runOf(m);
          m.vel[0] += ((dx / d) * run - m.vel[0]) * Math.min(1, k * 4 * dt * 4);
          m.vel[2] += ((dz / d) * run - m.vel[2]) * Math.min(1, k * 4 * dt * 4);
          m.fleeingFire = true;
        }
        continue;
      }
      if (p === 'vault') {
        if (inBox(B, m.p[0], m.p[2])) {
          const [, lz] = local(B, m.p[0], m.p[2]);
          m.vaulting = B.o;
          m.vaultK = Math.max(0, Math.min(1, (lz + B.hd) / (2 * B.hd)));
        }
        continue;
      }
      // (solid: slid along it)
      const qx = m.p[0] + m.vel[0] * dt, qz = m.p[2] + m.vel[2] * dt;
      if (!inBox(B, qx, qz, pad) && !inBox(B, m.p[0], m.p[2], pad)) continue;
      const [lx, lz] = local(B, m.p[0], m.p[2]);
      // (the face nearest: its outward normal in the box's frame)
      const ox = B.hw + pad - Math.abs(lx), oz = B.hd + pad - Math.abs(lz);
      const nl = ox < oz ? [Math.sign(lx) || 1, 0] : [0, Math.sign(lz) || 1];
      const nw = [nl[0] * B.c + nl[1] * B.s, -nl[0] * B.s + nl[1] * B.c];
      const vn = m.vel[0] * nw[0] + m.vel[2] * nw[1];
      if (vn < 0) (m.vel[0] -= vn * nw[0]), (m.vel[2] -= vn * nw[1]);
      if (inBox(B, m.p[0], m.p[2], pad)) {
        // (inside: put out on the nearest face)
        const out = ox < oz ? world(B, (Math.sign(lx) || 1) * (B.hw + pad + 0.01), lz) : world(B, lx, (Math.sign(lz) || 1) * (B.hd + pad + 0.01));
        m.p[0] = out[0];
        m.p[2] = out[1];
      }
    }
  }
}

/** What in the arena a trigger may see (a fire, a car …): [{ kind, p, id }]. */
export function arenaThings(A) {
  return (A?.obstacles ?? [])
    .filter((o) => o.kind === 'fire' || o.kind === 'car' || ARENA_KINDS[o.kind]?.threat)
    .map((o) => ({ kind: ARENA_KINDS[o.kind]?.threat ? 'threat' : o.kind, p: [o.x, 0, o.z], id: o.id }));
}

/* ---------------- the drills' places (WP-GROUPGRAPH1) ---------------- */

/** The places behind cover (DRILL.cover.kinds) within reach of centre, on each one's face turned from `from`: nearest the centre first. */
export function coverSpots(A, from, centre) {
  const C = DRILL.cover;
  if (!A?.obstacles?.length || !from) return [];
  const boxes = boxesOf(A);
  const out = [];
  for (const B of boxes) {
    if (!C.kinds.includes(B.o.kind)) continue;
    if (Math.hypot(B.x - centre[0], B.z - centre[1]) > C.reach + Math.max(B.hw, B.hd)) continue;
    // (the threat in its frame: the face it is off most, by the box's own shape; the places on the face opposite)
    const [tx, tz] = local(B, from[0], from[1]);
    const offX = Math.abs(tx) / Math.max(0.01, B.hw) > Math.abs(tz) / Math.max(0.01, B.hd);
    const off = C.off + ARENA.pad;
    const len = 2 * (offX ? B.hd : B.hw);
    const k = Math.max(1, Math.floor(len / C.gap));
    for (let i = 0; i < k; i++) {
      const t = -len / 2 + ((i + 0.5) * len) / k;
      const p = offX ? world(B, -(Math.sign(tx) || 1) * (B.hw + off), t) : world(B, t, -(Math.sign(tz) || 1) * (B.hd + off));
      if (blockedAt(boxes, p[0], p[1], 'man', ARENA.pad * 0.5)) continue;
      out.push({ p: [r2(p[0]), r2(p[1])], o: B.o.id, d: Math.hypot(p[0] - centre[0], p[1] - centre[1]) });
    }
  }
  out.sort((a, b) => a.d - b.d || a.p[0] - b.p[0] || a.p[1] - b.p[1]);
  return out.map(({ p, o }) => ({ p, o }));
}
/** The shut door to breach: by its id, or 'nearest' (the nearest to centre not open yet; all open: null). */
export function shutDoor(A, which = 'nearest', centre = [0, 0]) {
  const doors = (A?.obstacles ?? []).filter((o) => ARENA_KINDS[o.kind]?.shut);
  if (which && which !== 'nearest') return doors.find((o) => o.id === which) ?? null;
  let best = null, bd = Infinity;
  for (const o of doors) {
    if (o.open) continue;
    const d = Math.hypot(o.x - centre[0], o.z - centre[1]);
    if (d < bd) (best = o), (bd = d);
  }
  return best;
}
/** The side of door o that `from` is on (its own frame's z): +1 or -1. */
const sideOf = (B, from) => Math.sign(local(B, from[0], from[1])[1]) || 1;
/** n places in the stack beside door o on the side of `from`: along the wall, either side of the doorway in turn, the first nearest it. */
export function stackSpots(o, from, n) {
  const B = boxOf(o), S = DRILL.breach, s = sideOf(B, from);
  const out = [];
  for (let k = 0; k < n; k++) {
    const lx = (k % 2 ? -1 : 1) * (B.hw + S.side + Math.floor(k / 2) * S.stackGap);
    const p = world(B, lx, s * (B.hd + S.stackOff));
    out.push([r2(p[0]), r2(p[1])]);
  }
  return out;
}
/** The doorway of o seen from `from`: its mouth on this side (near) and the other (far), and the k-th man's place past it (inside). */
export function doorWay(o, from, k = 0) {
  const B = boxOf(o), S = DRILL.breach, s = sideOf(B, from);
  const mouth = B.hd + ARENA.pad + 0.3;
  const at = (lz) => world(B, 0, lz).map(r2);
  return { near: at(s * mouth), far: at(-s * mouth), inside: at(-s * (B.hd + S.into + k * S.gap)) };
}
/** A copy of the arena with door id open (breached): what the run goes through from now on; the group's own is not changed. */
export function openDoor(A, id) {
  if (!A?.obstacles) return A;
  return { ...A, obstacles: A.obstacles.map((q) => (q.id === id ? { ...q, open: true } : q)) };
}
