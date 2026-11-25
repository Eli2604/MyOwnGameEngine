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
    const step = Math.min(d, left);
    a.p[0] += (dx / d) * step;
    a.p[2] += (dz / d) * step;
    a.yaw = Math.atan2(dx, dz);
    moved = true;
    left -= step;
    if (step >= d && !last) W.i++;
    else break;
  }
  if (!a.act && moved) a.anim = a.speed > 2.4 ? 'run' : 'walk';
  const there = hyp(g[0] - a.p[0], g[1] - a.p[2]) <= reach;
  if (there) a.way = null;
  return there;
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
