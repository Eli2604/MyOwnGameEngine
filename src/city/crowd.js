import { LIVE } from '../render/quality.js';
import { CIVIL_KIT } from './life.js';
import { footOf, pedRoute } from './streets.js';

/**
 * The city's people who are not its residents (no home, no day's plan): the police officers out
 * of their cars (src/city/police.js), a riot's crowd and the riot police (src/city/riot.js), a
 * shopkeeper at his door. Each an agent:
 *
 *   { id, role, name, unit, p: [x, y, z], yaw, anim, goal: [x, z] | null, speed, cloth, outfit,
 *     kit, health, dead, gone, near, rec, ... }
 *
 * They go to their goals on the streets' level at their speed, by the city's clock: straight when
 * nothing is in the way, else round it: a building (its footprint, a little wider) between them
 * and the goal sends them along the pavements (src/city/streets.js pedRoute, over the crossings),
 * the corners cut where the way is clear (`pathFor`: a grid of the city's footprints, a metre a
 * cell, checked along the line; planned again when the goal moves more than 2 m). The nearest to the player (within
 * CROWD.nearR, at most CROWD.maxNear) are also people of the world (world.enemies records, as
 * the near residents are: src/city/life.js lod), drawn by render/enemies.js in their outfits,
 * hurt and knocked down like anyone, and talked to (story/dialogue.js: their name and unit);
 * the rest are drawn as instances (render/cityLife.js). Cheap: a few multiplications each a step.
 */
export const CROWD = { nearR: 70, maxNear: 24, replan: 2 };
const hyp = Math.hypot;
let N = 0;
const CITY_OF = new WeakMap(); // agent → his city (for his way round what is in the way)

/**
 * The city's footprints as a grid (a metre a cell, the buildings a little wider:
 * what an agent on foot cannot walk through), made once.
 */
export function blockGrid(city) {
  if (city.occ) return city.occ;
  const O = city.S.O ?? [0, 0, 0];
  const rects = [];
  for (const b of city.layout.buildings ?? []) {
    const f = b.footprint;
    if (!f?.length) continue;
    rects.push([Math.min(...f.map((q) => q[0])), Math.min(...f.map((q) => q[1])), Math.max(...f.map((q) => q[0])), Math.max(...f.map((q) => q[1]))]);
  }
  // (what else stands in the city: the climbing gym, src/portCity.js)
  for (const r of city.layout.extraBlocks ?? []) rects.push(r.slice());
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [a, b, c, d] of rects) {
    x0 = Math.min(x0, a);
    z0 = Math.min(z0, b);
    x1 = Math.max(x1, c);
    z1 = Math.max(z1, d);
  }
  if (!rects.length) return (city.occ = { none: true });
  const pad = 0.35;
  const G = { x0: x0 + O[0] - 2, z0: z0 + O[2] - 2, nx: Math.ceil(x1 - x0) + 4, nz: Math.ceil(z1 - z0) + 4 };
  G.g = new Uint8Array(G.nx * G.nz);
  for (const [a, b, c, d] of rects) {
    const i0 = Math.max(0, Math.floor(a + O[0] - pad - G.x0)), i1 = Math.min(G.nx - 1, Math.floor(c + O[0] + pad - G.x0));
    const k0 = Math.max(0, Math.floor(b + O[2] - pad - G.z0)), k1 = Math.min(G.nz - 1, Math.floor(d + O[2] + pad - G.z0));
    for (let k = k0; k <= k1; k++) G.g.fill(1, k * G.nx + i0, k * G.nx + i1 + 1);
  }
  return (city.occ = G);
}
const blockedAt = (G, x, z) => {
  const i = Math.floor(x - G.x0), k = Math.floor(z - G.z0);
  return i >= 0 && k >= 0 && i < G.nx && k < G.nz && G.g[k * G.nx + i] === 1;
};
/** Is the line from a to b ([x, z]) clear of the footprints (its ends' first and last 0.8 m not counted: a door is in a wall)? */
export function clearLine(city, a, b) {
  const G = blockGrid(city);
  if (G.none) return true;
  const d = hyp(b[0] - a[0], b[1] - a[1]);
  for (let s = 0.8; s < d - 0.8; s += 0.5) if (blockedAt(G, a[0] + ((b[0] - a[0]) * s) / d, a[1] + ((b[1] - a[1]) * s) / d)) return false;
  return true;
}
/** The nearest point of a pavement he can walk to straight from (x, z) (the nearest road's may be behind a building). */
function footSeen(city, x, z) {
  const S = city.S;
  const fs = S.edges.map((E) => footOf(S, x, z, E.id)).sort((a, b) => hyp(a.x - x, a.z - z) - hyp(b.x - x, b.z - z));
  return fs.find((f) => clearLine(city, [x, z], [f.x, f.z])) ?? fs[0];
}
/**
 * His way from p to the goal g ([x, z]): [g] when the line is clear; else along the pavements
 * (onto the nearest at his end, off it at the goal's), the points he can see past left out.
 */
export function pathFor(city, p, g) {
  if (clearLine(city, [p[0], p[2]], g)) return [g.slice()];
  const S = city.S;
  const fa = footSeen(city, p[0], p[2]), fb = footSeen(city, g[0], g[1]);
  const pts = [[fa.x, fa.z], ...pedRoute(S, fa, fb).pts.map((q) => q.slice()), [fb.x, fb.z], g.slice()];
  // (the corners cut: from each point on to the farthest one in sight)
  const out = [];
  let from = [p[0], p[2]], i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !clearLine(city, from, pts[j])) j--;
    out.push(pts[j]);
    from = pts[j];
    i = j + 1;
  }
  return out;
}

/** Outfits (operator/rig.js setOutfit): a patrol officer's, the riot police's, a rioter's. */
export const OUTFITS = {
  police: { id: 'police', cloth: [0.07, 0.09, 0.2], mix: 1 },
  riot: { id: 'riotPolice', cloth: [0.06, 0.07, 0.09], mix: 1 },
  rioter: { id: 'rioter', mix: 1 },
  keeper: { id: 'civilian', cloth: [0.62, 0.55, 0.42], mix: 1 },
};

/** A new agent of the city at p (city frame), into city.agents. */
export function addAgent(city, o = {}) {
  const a = {
    id: `a${++N}`, role: o.role ?? 'walker', name: o.name ?? 'someone', unit: o.unit ?? '', p: (o.p ?? [0, city.S.y, 0]).slice(),
    yaw: o.yaw ?? 0, anim: 'idle', goal: null, speed: o.speed ?? 1.4, cloth: o.cloth ?? [0.3, 0.3, 0.3], outfit: o.outfit ?? null,
    kit: o.kit ?? CIVIL_KIT, looks: o.looks ?? null, health: 100, dead: false, gone: false, near: false, rec: null, busy: null, ...o.extra,
  };
  a.p[1] = city.S.y;
  (city.agents ??= []).push(a);
  CITY_OF.set(a, city);
  return a;
}

/** Take an agent out of the city (and out of the world, if he is a person of it now). */
export function removeAgent(city, a) {
  a.gone = true;
  dropRec(city, a);
  const k = city.agents?.indexOf(a) ?? -1;
  if (k >= 0) city.agents.splice(k, 1);
}

/**
 * On towards his goal by dt clock seconds (at his speed, or `run` when he is running): his yaw to
 * where he goes, his clip (walk / run; idle there, or `still` when he has none). True when he is there.
 */
export function moveAgent(a, dt, still = 'idle') {
  if (a.dead || a.held) return false;
  const g = a.goal;
  if (!g) {
    if (!a.act) a.anim = still;
    return true;
  }
  const reach = a.reach ?? 0.25;
  if (hyp(g[0] - a.p[0], g[1] - a.p[2]) <= reach) {
    a.goal = null;
    a.way = null;
    if (!a.act) a.anim = still;
    return true;
  }
  // his way there: round what is in the way (planned again when the goal has moved)
  const city = CITY_OF.get(a);
  if (city?.layout && (!a.way || hyp(a.way.g[0] - g[0], a.way.g[1] - g[1]) > CROWD.replan)) {
    a.way = { g: g.slice(), pts: pathFor(city, a.p, g), i: 0 };
    if (a.way.pts.length > 1) city.stats.detours = (city.stats.detours ?? 0) + 1;
  }
  let left = a.speed * dt;
  let moved = false;
  const p0x = a.p[0], p0z = a.p[2];
  // (getting no nearer his goal for AVOID.stall s, crowd or car about him: through them a while, as people squeeze by)
  if (city?.S) {
    const dg = hyp(g[0] - a.p[0], g[1] - a.p[2]);
    const Q = (a.prog ??= { d: dg, t: 0, g });
    // (a goal set afresh each step is the same goal unless it has moved)
    if (hyp(Q.g[0] - g[0], Q.g[1] - g[1]) > 0.5 || dg < Q.d - 0.3) Object.assign(Q, { d: dg, t: 0, g: g.slice() });
    else if ((Q.t += dt) > AVOID.stall) {
      a.ghostUntil = (city.t ?? 0) + AVOID.ghost;
      Object.assign(Q, { d: dg, t: 0 });
    }
  }
  for (let guard = 0; left > 1e-6 && guard < 4; guard++) {
    const W = a.way;
    const last = !W || W.i >= W.pts.length - 1;
    const t = last ? g : W.pts[W.i];
    const dx = t[0] - a.p[0], dz = t[1] - a.p[2];
    const d = hyp(dx, dz);
    if (d < 1e-6) {
      if (last) break;
      W.i++;
      continue;
    }
    let ux = dx / d, uz = dz / d;
    // (round the others and the parked cars near him: steer, at a walk's step of the clock)
    const s = guard === 0 && city?.S && left < AVOID.maxStep && !(a.ghostUntil > city.t) ? steer(city, a, ux, uz, d, g) : null;
    if (s) (ux = s[0]), (uz = s[1]);
    const step = Math.min(d, left) * (s ? s[2] : 1);
    a.p[0] += ux * step;
    a.p[2] += uz * step;
    a.yaw = Math.atan2(ux, uz);
    moved = true;
    left -= step;
    if (s) {
      if (!last && hyp(t[0] - a.p[0], t[1] - a.p[2]) < 0.3) W.i++;
      break;
    }
    if (step >= d && !last) W.i++;
    else break;
  }
  a.vel = dt > 0 ? [(a.p[0] - p0x) / dt, (a.p[2] - p0z) / dt] : [0, 0];
  if (!a.act && moved) a.anim = a.speed > 2.4 ? 'run' : 'walk';
  let there = hyp(g[0] - a.p[0], g[1] - a.p[2]) <= reach;
  // (the others round his goal before him: there, as near as he can get, once he gets no nearer)
  if (!there && city?.S) there = crowdedThere(city, a, g, dt);
  if (there) {
    a.way = null;
    if (!a.act) a.anim = still;
    if (a.goal === g && hyp(g[0] - a.p[0], g[1] - a.p[2]) > reach) a.goal = null;
  }
  return there;
}

/* ------------------------------------------------------------------ round each other and the parked cars */

/**
 * Local avoidance (PLAN3 AJ): each agent a disc of AVOID.r; each car standing still (parked in its
 * bay, waiting at a light, left where it was stopped) a box of its length and width, AVOID.carPad
 * wider. Two parts:
 *  - steering (moveAgent → steer, at a walk's step of the clock: AVOID.maxStep m a step at most): a
 *    car's box across his way ahead (AVOID.look m) sends him to the nearer of its corners as he
 *    sees them (the one that makes his way round it shorter), and on from there; the others near
 *    him as velocity obstacles (the time to the closest approach from both velocities: the sooner
 *    and the closer, the harder he steers off; head on, everyone to the same side, so that two who
 *    meet pass), slower when one stands close in his way; a car whose box holds his goal (his own
 *    patrol car's door) is not in his way;
 *  - the overlaps undone (avoidCrowd, once a step after they have all moved: life.js advanceCity):
 *    two closer than 2r pushed apart, half each (one who is down, held, dead or standing his
 *    ground, `anchor`, pushed by nobody: the other moves), a man inside a car's box out by its
 *    nearest side, never into a building's footprint. The agents in a grid of AVOID.cell m for both.
 */
export const AVOID = { r: 0.3, carPad: 0.3, look: 3.2, near: 2.2, horizon: 2.5, cell: 2, maxStep: 1.6, settle: 1.6, stall: 4, ghost: 4 };

/** The cars standing still, as boxes (once a step): { x, z, c, s, hl, hw, car } (hl, hw: half length and width, padded and with his radius). */
export function carBoxes(city) {
  const A = (city.avoid ??= {});
  if (A.boxT === city.t && A.boxes) return A.boxes;
  const out = [];
  for (const c of city.cars ?? []) {
    if (c.gone || !(Number.isFinite(c.x) && Number.isFinite(c.z))) continue;
    if (c.state !== 'parked' && Math.abs(c.v ?? 0) > 0.3) continue;
    // (a car's nose along (cos yaw, −sin yaw))
    out.push({ x: c.x, z: c.z, c: Math.cos(c.yaw ?? 0), s: -Math.sin(c.yaw ?? 0), hl: (c.len ?? 4.4) / 2 + AVOID.carPad + AVOID.r, hw: (c.w ?? 1.8) / 2 + AVOID.carPad + AVOID.r, car: c });
  }
  A.boxes = out;
  A.boxT = city.t;
  return out;
}
/** A point in a box's frame: [along its length, across]. */
const inBoxFrame = (B, x, z) => [(x - B.x) * B.c + (z - B.z) * B.s, -(x - B.x) * B.s + (z - B.z) * B.c];
const insideBox = (B, x, z, m = 0) => {
  const [u, v] = inBoxFrame(B, x, z);
  return Math.abs(u) < B.hl + m && Math.abs(v) < B.hw + m;
};
/** Where the ray from (x, z) along (ux, uz) enters the box (its distance), or Infinity. */
function rayBox(B, x, z, ux, uz) {
  const [px, pz] = inBoxFrame(B, x, z);
  const dx = ux * B.c + uz * B.s, dz = -ux * B.s + uz * B.c;
  let t0 = -Infinity, t1 = Infinity;
  for (const [p, d, h] of [[px, dx, B.hl], [pz, dz, B.hw]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return Infinity;
      continue;
    }
    let a = (-h - p) / d, b = (h - p) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  return t1 >= Math.max(0, t0) && t0 >= 0 ? t0 : Infinity;
}

/** The agents by cell (once a step; afresh in avoidCrowd). */
function agentGrid(city) {
  const A = (city.avoid ??= {});
  if (A.gridT === city.t && A.grid) return A.grid;
  const G = new Map();
  for (const a of city.agents ?? []) {
    if (a.gone || a.inCar || !a.p) continue;
    const k = cellKey(a.p[0], a.p[2]);
    let L = G.get(k);
    if (!L) G.set(k, (L = []));
    L.push(a);
  }
  A.grid = G;
  A.gridT = city.t;
  return G;
}
const cellKey = (x, z) => (Math.floor(x / AVOID.cell) + 32768) * 65536 + (Math.floor(z / AVOID.cell) + 32768);
function* neighbours(G, x, z) {
  const i = Math.floor(x / AVOID.cell) + 32768, k = Math.floor(z / AVOID.cell) + 32768;
  for (let di = -1; di <= 1; di++)
    for (let dk = -1; dk <= 1; dk++) {
      const L = G.get((i + di) * 65536 + (k + dk));
      if (L) yield* L;
    }
}
// (a riot policeman in the shield line stands his ground: riot.js)
const standing = (a) => a.dead || a.held || a.downed || a.anchor || (a.task === 'line' && !a.goal);

/**
 * His way on (ux, uz) bent round what is near (d: to his mark; g: his goal): [ux, uz, pace] or null
 * (nothing in the way).
 */
function steer(city, a, ux, uz, d, g) {
  let bent = false;
  // the cars standing still: the nearer corner of one across his way
  const look = Math.min(AVOID.look, d);
  let hit = null, ht = Infinity;
  for (const B of carBoxes(city)) {
    if (Math.abs(B.x - a.p[0]) > B.hl + look + 1 || Math.abs(B.z - a.p[2]) > B.hl + look + 1) continue;
    if (insideBox(B, g[0], g[1], 0.2)) continue; // (his goal by it: his car's door)
    if (insideBox(B, a.p[0], a.p[2])) continue; // (in it: avoidCrowd puts him out)
    const t = rayBox(B, a.p[0], a.p[2], ux, uz);
    if (t < look && t < ht) (ht = t), (hit = B);
  }
  if (hit) {
    const B = hit, m = 0.18;
    const [px, pz] = inBoxFrame(B, a.p[0], a.p[2]);
    const [gx, gz] = inBoxFrame(B, g[0], g[1]);
    // (the corners he sees: the two at the edges of the box as seen from him; the one of the shorter way round)
    // (a corner he stands at is not one to go to: from it, on to the next along the side)
    const toC = Math.atan2(-pz, -px);
    let lo = null, hi = null;
    for (const [cx, cz] of [[B.hl + m, B.hw + m], [B.hl + m, -B.hw - m], [-B.hl - m, B.hw + m], [-B.hl - m, -B.hw - m]]) {
      if (hyp(cx - px, cz - pz) < 0.3) continue;
      let an = Math.atan2(cz - pz, cx - px) - toC;
      an = Math.atan2(Math.sin(an), Math.cos(an));
      if (!lo || an < lo.an) lo = { an, cx, cz };
      if (!hi || an > hi.an) hi = { an, cx, cz };
    }
    const cost = (q) => hyp(q.cx - px, q.cz - pz) + hyp(gx - q.cx, gz - q.cz);
    // (the shorter way round first; the other if a building's footprint is that way)
    const BG = blockGrid(city);
    for (const C of cost(lo) <= cost(hi) ? [lo, hi] : [hi, lo]) {
      const wx = B.x + C.cx * B.c - C.cz * B.s, wz = B.z + C.cx * B.s + C.cz * B.c;
      const dl = hyp(wx - a.p[0], wz - a.p[2]);
      if (dl < 1e-6) continue;
      const vx = (wx - a.p[0]) / dl, vz = (wz - a.p[2]) / dl;
      if (!BG.none && (blockedAt(BG, wx, wz) || blockedAt(BG, a.p[0] + vx * 0.6, a.p[2] + vz * 0.6))) continue;
      ux = vx;
      uz = vz;
      bent = true;
      break;
    }
  }
  // the others near him: off the soonest and closest of them
  const v = a.speed;
  let sx = 0, sz = 0, slow = 1;
  for (const b of neighbours(agentGrid(city), a.p[0], a.p[2])) {
    if (b === a || b.gone || b.inCar) continue;
    const rx = b.p[0] - a.p[0], rz = b.p[2] - a.p[2];
    const dist = hyp(rx, rz);
    if (dist > AVOID.near || dist < 1e-6) continue;
    const bv = b.vel ?? [0, 0];
    const vx = ux * v - bv[0], vz = uz * v - bv[1];
    const vv = vx * vx + vz * vz;
    if (vv < 1e-6) continue;
    const tc = (rx * vx + rz * vz) / vv;
    if (tc <= 0 || tc > AVOID.horizon) continue;
    const cx = rx - vx * tc, cz = rz - vz * tc;
    const miss = hyp(cx, cz);
    const R = 2 * AVOID.r + 0.15;
    if (miss >= R) continue;
    const w = (1 - tc / AVOID.horizon) * (1 - miss / R);
    // (off to the side the closest approach is not on; head on: all to the same side)
    let ox = -cx, oz = -cz;
    if (hyp(ox, oz) < 0.05) (ox = uz), (oz = -ux);
    const on = hyp(ox, oz);
    sx += (ox / on) * w * 1.6;
    sz += (oz / on) * w * 1.6;
    // (one standing close in his way ahead: slower, till he is past)
    if (dist < 2 * AVOID.r + 0.25 && rx * ux + rz * uz > 0) slow = Math.min(slow, 0.35);
  }
  if (sx || sz) {
    let nx = ux + sx, nz = uz + sz;
    const n = hyp(nx, nz);
    if (n > 1e-6) {
      nx /= n;
      nz /= n;
      // (not back the way he came: sideways at most, and slower)
      const k = nx * ux + nz * uz;
      if (k < 0) {
        const px = nx - k * ux, pz = nz - k * uz, pn = hyp(px, pz) || 1;
        nx = px / pn;
        nz = pz / pn;
        slow = Math.min(slow, 0.4);
      }
      ux = nx;
      uz = nz;
      bent = true;
    }
  }
  if (!bent && slow === 1) return null;
  // (not into a building's footprint)
  const G = blockGrid(city);
  if (!G.none && blockedAt(G, a.p[0] + ux * 0.6, a.p[2] + uz * 0.6) && !blockedAt(G, a.p[0], a.p[2])) return null;
  return [ux, uz, slow];
}

/** Near his goal and no nearer for AVOID.settle s, someone at it or between: there, as near as he can get. */
function crowdedThere(city, a, g, dt) {
  const d = hyp(g[0] - a.p[0], g[1] - a.p[2]);
  const S = (a.settle ??= { d, t: 0, g: g.slice() });
  if (hyp(S.g[0] - g[0], S.g[1] - g[1]) > 0.5) Object.assign(S, { g: g.slice(), d, t: 0 });
  if (d < S.d - 0.05) (S.d = d), (S.t = 0);
  else S.t += dt;
  if (d > 2.5 || S.t < AVOID.settle) return false;
  for (const b of neighbours(agentGrid(city), a.p[0], a.p[2])) {
    if (b === a || b.gone || b.inCar) continue;
    if (hyp(b.p[0] - g[0], b.p[2] - g[1]) < d + 0.3) return true;
  }
  return false;
}

/**
 * The overlaps undone, once a step after everyone has moved (life.js advanceCity): two agents
 * closer than 2r, a man inside a still car's box; never into a building. Returns how many moves
 * (city.stats.pushes, the running count).
 */
export function avoidCrowd(city) {
  const A = city.agents;
  if (!A?.length) return 0;
  const av = (city.avoid ??= {});
  av.gridT = null;
  const G = agentGrid(city);
  const boxes = carBoxes(city);
  const BG = blockGrid(city);
  const D = 2 * AVOID.r;
  let n = 0;
  const move = (a, dx, dz) => {
    const x = a.p[0] + dx, z = a.p[2] + dz;
    if (!BG.none && blockedAt(BG, x, z) && !blockedAt(BG, a.p[0], a.p[2])) return;
    a.p[0] = x;
    a.p[2] = z;
    n++;
  };
  for (let it = 0; it < 3; it++) {
    for (const a of A) {
      if (a.gone || a.inCar || standing(a) || a.ghostUntil > city.t) continue;
      for (const b of neighbours(G, a.p[0], a.p[2])) {
        if (b === a || b.gone || b.inCar) continue;
        const dx = a.p[0] - b.p[0], dz = a.p[2] - b.p[2];
        const d = hyp(dx, dz);
        if (d >= D) continue;
        // (on the same spot: apart by their ids)
        const sep = d > 1e-6 ? [dx / d, dz / d] : a.id < b.id ? [1, 0] : [-1, 0];
        const over = D - d;
        // (half each: b gets his half from his own turn; all of it when b stands his ground)
        const k = standing(b) ? 1 : 0.5;
        move(a, sep[0] * over * k, sep[1] * over * k);
      }
      for (const B of boxes) {
        if (Math.abs(B.x - a.p[0]) > B.hl + 1 || Math.abs(B.z - a.p[2]) > B.hl + 1) continue;
        // (inside the car itself and his radius: out; the padding round it is the steering's)
        const hl = B.hl - AVOID.carPad, hw = B.hw - AVOID.carPad;
        const [u, v] = inBoxFrame(B, a.p[0], a.p[2]);
        if (Math.abs(u) >= hl || Math.abs(v) >= hw) continue;
        if (a.goal && insideBox(B, a.goal[0], a.goal[1], 0.2)) continue; // (going to it: its door)
        const eu = hl - Math.abs(u), ev = hw - Math.abs(v);
        if (eu < ev) {
          const k = Math.sign(u || 1) * (eu + 0.02);
          move(a, k * B.c, k * B.s);
        } else {
          const k = Math.sign(v || 1) * (ev + 0.02);
          move(a, -k * B.s, k * B.c);
        }
      }
    }
  }
  city.stats.pushes = (city.stats.pushes ?? 0) + n;
  return n;
}

/** Face a point (city frame). */
export function face(a, x, z) {
  a.yaw = Math.atan2(x - a.p[0], z - a.p[2]);
}

/** A clip for a while (dt clock s): a throw, a talk on the radio; then back to walking or standing. */
export function act(a, anim, t, dur) {
  a.act = { anim, until: t + dur };
  a.anim = anim;
}

const toView = (city, p) => (city.view ? city.view.to(p) : p);
const fromView = (city, p) => (city.view ? city.view.from(p) : p);

/** Which agents are people of the world (the nearest to the focus): every LIFE.lodEvery s. */
export function agentsLod(city, sim, F) {
  const A = city.agents;
  if (!A?.length) return;
  const w = sim?.world;
  // (inside one of the city's buildings, a place of its own: nobody of the street in it)
  const near = [];
  if (F && w && !city.view) {
    for (const a of A) {
      if (a.gone || a.inCar) continue;
      const d = hyp(a.p[0] - F[0], a.p[2] - F[2]);
      if (d < (a.near ? CROWD.nearR + 8 : CROWD.nearR)) near.push([d, a]);
    }
    near.sort((p, q) => p[0] - q[0]);
  }
  const want = new Set(near.slice(0, city.opts.maxAgents ?? Math.round(CROWD.maxNear * LIVE.crowdNear)).map((q) => q[1]));
  for (const a of A) {
    if (a.near && !want.has(a)) dropRec(city, a);
    else if (!a.near && want.has(a)) makeRec(city, sim, a);
  }
  city.stats.agentsNear = want.size;
}

function makeRec(city, sim, a) {
  const w = sim.world;
  a.near = true;
  a.rec = {
    p: toView(city, a.p).slice(), yaw: a.yaw, side: 'neutral', civilian: true, actTask: 'city', guardCtl: true, anim: a.anim, moving: false, speed: 0,
    health: a.health, name: a.name, unit: a.unit, looks: a.looks ?? undefined, outfit: a.outfit ?? { id: 'civilian', cloth: a.cloth, mix: 1 }, kitGiven: true,
    kit: a.kit, loadout: 'unarmed', cityAgent: a.id, role: a.role, mass: 78, kitKg: 0, shield: !!a.shield,
  };
  if (a.dead) a.rec.dead = true;
  w.enemies.push(a.rec);
}

function dropRec(city, a) {
  const w = city.sim?.world;
  if (a.rec && w) {
    const k = w.enemies.indexOf(a.rec);
    if (k >= 0) w.enemies.splice(k, 1);
  }
  a.rec = null;
  a.near = false;
}

/**
 * Each step: the near ones' records from the agents (where they are, what they do), and what
 * the world did to them back into the agents (hurt, knocked down: their health, a melee's daze).
 */
export function agentRecs(city, sim) {
  const A = city.agents;
  if (!A?.length) return;
  const t = city.t;
  for (const a of A) {
    if (a.act && t >= a.act.until) a.act = null;
    const e = a.rec;
    if (!e) continue;
    // (what the world did to him: a blow, a round, a throw)
    if (e.health < a.health) a.health = e.health;
    if (e.dead && !a.dead) a.dead = true;
    if (a.dead) {
      e.dead = true;
      continue;
    }
    const downed = (e.knockedUntil ?? 0) > (sim.world?.time ?? 0) || !!e.thrown;
    a.downed = downed;
    if (downed) {
      // (the melee and the throw have him: ai/melee.js, sim/thrown.js; where he ends up, his)
      const b = fromView(city, e.p);
      a.p[0] = b[0];
      a.p[2] = b[2];
      a.downedAt = t;
      continue;
    }
    const q = toView(city, a.p);
    let y = q[1];
    const ai = sim.ai;
    if (ai?.floorAt && sim.world?.mat) {
      const f = ai.floorAt(q[0], q[2], y + 0.6);
      if (f != null && Math.abs(f - y) < 0.8) y = f;
    }
    e.p = [q[0], y, q[2]];
    e.yaw = a.yaw + (city.view?.yaw ?? 0);
    e.anim = a.act?.anim ?? a.anim;
    e.moving = e.anim === 'walk' || e.anim === 'run' || e.anim === 'boundWalk';
    e.speed = e.moving ? a.speed : 0;
    e.state = e.anim === 'run' ? 'flee' : 'calm';
    e.shield = !!a.shield;
  }
}

/** The world's frame point of an agent (or anything of the city's frame): for what is drawn and heard. */
export const agentPos = (city, a) => toView(city, Array.isArray(a) ? a : a.p);
export { fromView as cityFrame };
