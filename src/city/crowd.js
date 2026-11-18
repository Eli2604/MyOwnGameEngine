import { CIVIL_KIT } from './life.js';

/**
 * The city's people who are not its residents (no home, no day's plan): the police officers out
 * of their cars (src/city/police.js), a riot's crowd and the riot police (src/city/riot.js), a
 * shopkeeper at his door. Each an agent:
 *
 *   { id, role, name, unit, p: [x, y, z], yaw, anim, goal: [x, z] | null, speed, cloth, outfit,
 *     kit, health, dead, gone, near, rec, ... }
 *
 * They go straight to their goals on the streets' level (the streets are open ground: no
 * pathfinding), at their speed, by the city's clock. The nearest to the player (within
 * CROWD.nearR, at most CROWD.maxNear) are also people of the world (world.enemies records, as
 * the near residents are: src/city/life.js lod), drawn by render/enemies.js in their outfits,
 * hurt and knocked down like anyone, and talked to (story/dialogue.js: their name and unit);
 * the rest are drawn as instances (render/cityLife.js). Cheap: a few multiplications each a step.
 */
export const CROWD = { nearR: 70, maxNear: 24 };
const hyp = Math.hypot;
let N = 0;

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
  const dx = g[0] - a.p[0], dz = g[1] - a.p[2];
  const d = hyp(dx, dz);
  const reach = a.reach ?? 0.25;
  if (d <= reach) {
    a.goal = null;
    if (!a.act) a.anim = still;
    return true;
  }
  const step = Math.min(d, a.speed * dt);
  a.p[0] += (dx / d) * step;
  a.p[2] += (dz / d) * step;
  a.yaw = Math.atan2(dx, dz);
  if (!a.act) a.anim = a.speed > 2.4 ? 'run' : 'walk';
  return d - step <= reach;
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
  const want = new Set(near.slice(0, city.opts.maxAgents ?? CROWD.maxNear).map((q) => q[1]));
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
