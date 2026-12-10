import { stepThrown, BODY } from '../ai/thrown.js';
import { groundMaterial, PERSON_KG } from './impact.js';
import { MELEE, PAIR_D, resolveMelee, applyMelee, startMelee } from '../ai/melee.js';
import { MATERIALS } from './materials.js';
import { gravityAt } from './gravity.js';
import { stampBody } from './groundMarks.js';
import { F_LIQUID } from './world.js';
import { groundAt } from './ground.js';
import { waterBody, startPlunge, stepPlunge, intoWater, PLUNGE } from './waterBody.js';
import { buoyancy as kitBuoyancy } from '../ai/dive.js';
import { flungHit, ownLanding, standUp, FLUNG } from './flung.js';
import { physOf, fatOf } from './bodyDesign.js';

const GT = [0, 0, 0];

/**
 * The point bodies of sim/flung.js (PLAN3 EK): the men flung in a world (ai/thrown.js: a body
 * through the air, off walls, down ledges, rolling to a stop; drawn limp by render/enemies.js),
 * stepped on its voxels, and what it does to them (sim/flung.js flungHit, the one rule): a wall hit
 * at the speed into it; a landing at the speed down, less the throw's own (that is in the throw's
 * damage, ai/melee.js MELEE.dmg): a drop below where he was thrown from hurts as a fall does. Then
 * he gets up or lies hurt (sim/flung.js standUp). The jointed ones (tier 'joints') the physics
 * moves: sim/bodyRagdoll.js.
 *
 * Per step: nothing unless someone is in the air (a few voxel lookups a substep for each).
 */
export const DOWN_HURT = 20;

/** The world as ai/thrown.js asks it: solid voxels, the ground under a point (down to the world's floor). */
export function thrownHost(sim) {
  const w = sim.world;
  const solid = (x, y, z) => (sim.ai?.solidAt ? sim.ai.solidAt(x, y, z) : (() => {
    const i = w.voxelAt(x, y, z);
    // (water is no floor: he falls into it, sim/waterBody.js)
    return i >= 0 && w.mat[i] > 0 && !(w.flags && w.flags[i] & F_LIQUID);
  })());
  return {
    solid,
    // (a gravity zone's pull on him in the air: sim/gravity.js)
    ...(w.gravityZones?.length ? { gravity: (p) => gravityAt(w, p, GT) } : {}),
    // the ground under him as anything that lands finds it (sim/ground.js: a deck, a car's roof,
    // rubble, ice that bears him; not water, a plant, grass)
    floor: (x, z, from) => (w.mat ? groundAt(w, x, z, { from, through: 'trees,plants,grass', load: PERSON_KG })?.y ?? 0 : 0),
  };
}

/** The point bodies' step (sim/flung.js stepFlung calls it): each flung man the physics does not have. */
export function stepPointBodies(sim, dt) {
  const w = sim.world;
  let host = null;
  for (const m of w.enemies ?? []) {
    if (!m.thrown) continue;
    // (a guard: dazed while it lasts, his own AI does not move him)
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, w.time + 0.5);
    if (m.thrown.tier === 'joints') continue; // (the physics has him: sim/bodyRagdoll.js)
    host ??= thrownHost(sim);
    const kind = m.thrown.kind;
    // into the water (deep enough): no landing on its bed, he plunges (sim/waterBody.js)
    if (m.thrown.phase === 'air' && plungeIn(w, m)) continue;
    for (const ev of stepThrown(m, dt, host, w.time)) {
      thrownImpact(sim, m, kind, ev);
      // up (his getUp clip, dazed through it), or hurt badly down a long while (his squad's
      // stepKnocked gets him up after): sim/flung.js standUp
      if (ev.type === 'up') standUp(sim, m, ev.hurt);
    }
  }
}
/** (Its name before sim/flung.js.) */
export const stepThrownMen = stepPointBodies;

/** The kit's own lift on a man in the water (kg; ai/dive.js buoyancy less the lungs' share it counts in). */
export const kitLiftOf = (m) => (m.kit ? kitBuoyancy(m, 0) - 2.5 : 0);

/** A thrown man reaching water deep enough to fall into: his plunge started (m.plunge), the throw over. */
function plungeIn(w, m) {
  const T = m.thrown;
  if (!T.c || !T.v || T.v[1] >= 0) return false;
  const W = waterBody(w, T.c[0], T.c[2], { flow: false });
  if (!W || W.depth < 0.15 || T.c[1] - BODY.lie > W.surface + Math.max(0.05, -T.v[1] * 0.02)) return false;
  // (too shallow to go under: he lands on its bed, but the water splashes as he goes in)
  if (W.depth < PLUNGE.minDepth) {
    if (!T.splashed) intoWater(w, { p: [T.c[0], W.surface, T.c[2]], v: T.v.slice(), L: 1.2, mass: m.mass ?? PERSON_KG, air: 1, flat: 2, source: m });
    T.splashed = true;
    return false;
  }
  const P = startPlunge(w, { p: T.c.slice(), v: T.v.slice(), mass: m.mass ?? (m.body ? physOf(m.body).mass : PERSON_KG), fat: fatOf(m), kitLift: kitLiftOf(m), flat: 2, source: m });
  if (!P) return false;
  m.plunge = P;
  m.thrown = null;
  m.limp = { v: T.v.slice() };
  w.events?.push({ type: 'fellInWater', pos: [P.x, P.s, P.z], time: w.time, name: `${m.name ?? 'a man'} falls into the water` });
  return true;
}

/**
 * Men in the water after a fall (m.plunge, sim/waterBody.js stepPlunge): down by their momentum,
 * slowed by the drag, back up by their lift (or down to the bed, too heavy); their feet placed under
 * their middle; once up and slowed the swimming takes them (ai/swim.js).
 */
export function stepPlunges(sim, dt) {
  const w = sim.world;
  for (const m of w.enemies ?? []) {
    const P = m.plunge;
    if (!P) continue;
    stepPlunge(w, P, dt);
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, w.time + 0.3);
    m.p = [P.x, Math.max(P.bed, P.y - BODY.hipsUp), P.z];
    m.submerged = P.y + 0.6 < P.s;
    if (m.limp) m.limp.v = [P.vx ?? 0, P.vy, P.vz ?? 0];
    if (P.done) {
      m.plunge = null;
      m.limp = null;
      m.gearWet = Math.max(m.gearWet ?? 0, 1);
    }
  }
}

/**
 * What a point body's event does (a man's, or your stand-in's: walk/walk.js), by sim/flung.js
 * flungHit (the one rule: the anatomy and the bruising): into a wall, his shoulder and chest on what
 * it is built of (his body's breadth, over a tenth of a second); onto the ground, on the part he
 * comes down on by his tilt (flat on his back or front his chest, spread; feet first his legs; head
 * first his head), and only what is beyond the throw's own landing hurts. hurtFn(hp): the harm
 * taken elsewhere (your stand-in's is yours) instead of on m; the impacts go in the world (their
 * sound, the AIs hearing them). Returns the harm.
 */
export function thrownImpact(sim, m, kind, ev, hurtFn = null) {
  const w = sim.world;
  // (your stand-in: the harm is yours; its anatomy on a throwaway)
  const who = hurtFn ? { p: m.p, health: Infinity, injuries: [] } : m;
  const S = hurtFn ? { world: w, ai: null } : sim;
  let harm = 0;
  if (ev.type === 'wall') {
    const i = w.voxelAt(ev.pos[0], ev.pos[1], ev.pos[2]);
    const mat = i >= 0 ? MATERIALS[w.mat[i]]?.name ?? 'stone' : 'stone';
    harm = flungHit(S, who, { part: 'torso', v: ev.speed, vel: ev.v, normal: ev.normal, at: ev.pos, surface: mat, kind: 'throw', contact: 0.08, radius: 0.25, flat: FLUNG.flat, name: 'a man thrown against a wall' }).harm;
    if (m.thrown) m.thrown.hitWall = (m.thrown.hitWall ?? 0) + 1;
  } else if (ev.type === 'land') {
    const part = landingPart(m.thrown?.tilt ?? Math.PI / 2);
    harm = flungHit(S, who, { part, v: ev.vy, normal: [0, 1, 0], at: ev.pos, surface: groundMaterial(w, ev.pos), kind: 'fall', contact: ev.vh > 1 ? 0.3 : 0.12, own: ownLanding(kind), flat: part === 'torso' ? FLUNG.flat : 1, along: 0.5, name: ev.drop > 0.6 ? 'a man thrown down a drop' : 'a man thrown down' }).harm;
    if (m.thrown) m.thrown.landHurt = (m.thrown.landHurt ?? 0) + harm;
    // his body's dent in the ground (soft ground: sand, soil, mud; grass laid flat: sim/groundMarks.js)
    const vel = m.thrown?.v;
    stampBody(w, { x: ev.pos[0], z: ev.pos[2], y: ev.pos[1], yaw: vel && Math.hypot(vel[0], vel[2]) > 0.2 ? Math.atan2(vel[0], vel[2]) : m.yaw ?? 0, weight: PERSON_KG, impact: 1 + Math.min(4, ev.vy / 2) });
  }
  if (harm > 0 && hurtFn) hurtFn(harm);
  return harm;
}

/** The part he comes down on by his tilt: feet first a leg, head first his head, else flat on his back or front (his chest). */
export function landingPart(tilt) {
  const a = ((tilt % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  if (a < 0.6 || a > 2 * Math.PI - 0.6) return 'shinL';
  if (Math.abs(a - Math.PI) < 0.35) return 'head';
  return 'torso';
}

/** The throw pairs' walk to their places (m/s); the throws of a 'mixed' pair, in turn. */
export const PAIR = { walk: 1.3, mix: ['hipThrow', 'footSweep', 'shoulderThrow'] };

/**
 * The throw pairs (models/throwPair.js): the thrower walks round to his side of the man (over
 * throws: between him and where he will go; a sweep: on the far side), they square up, he
 * throws (ai/melee.js, as a body: applyMelee flight), and again once the other is up.
 */
export function stepThrowPairs(sim, dt) {
  const w = sim.world;
  const now = w.time;
  for (const t of w.enemies) {
    const P = t.throwPair;
    if (!P || P.role !== 'thrower' || t.dead) continue;
    const v = w.enemies.find((e) => e !== t && e.throwPair?.role === 'thrown' && e.objIndex === t.objIndex);
    if (!v || v.dead) continue;
    if (!P.dir) {
      const dx = t.home[0] - v.home[0], dz = t.home[2] - v.home[2], l = Math.hypot(dx, dz) || 1;
      P.dir = [dx / l, dz / l];
      P.next = now + (P.delay ?? 2);
      P.n = 0;
    }
    // the throw under way: it lands at its time
    if (t.meleeAt != null) {
      if (now >= t.meleeAt) {
        const kind = t.meleeKind;
        t.meleeAt = null;
        const d = Math.hypot(v.p[0] - t.p[0], v.p[2] - t.p[2]);
        const res = resolveMelee(t, v, kind, Math.min(d, PAIR_D), { now });
        if (res.hit) {
          v.health = 100; // (a sparring partner: whole again each bout)
          applyMelee(v, res, now, t, { flight: true });
        }
      }
      continue;
    }
    // the man thrown: still down, or getting up
    if (v.thrown || (v.knockedUntil ?? -Infinity) > now || (v.animUntil ?? -Infinity) > now) {
      if (t.anim !== 'guard' && (t.animUntil ?? -Infinity) <= now) t.anim = 'guard';
      t.moving = false;
      continue;
    }
    v.knockedUntil = null;
    // back to his mark first (each bout from the same place: up onto a ledge again too)
    if (walkTo(sim, v, [v.home[0], v.home[2]], dt, v.home[1])) {
      t.anim = 'guard';
      t.moving = false;
      continue;
    }
    if (v.anim === 'walk' || v.anim === 'getUp') v.anim = 'guard';
    // the thrower to his place by him, squared up
    const kind = P.kind === 'mixed' ? PAIR.mix[P.n % PAIR.mix.length] : P.kind;
    const side = MELEE[kind].land >= 0 ? 1 : -1;
    const spot = [v.p[0] + P.dir[0] * PAIR_D * side, v.p[2] + P.dir[1] * PAIR_D * side];
    if (walkTo(sim, t, spot, dt, v.home[1])) continue;
    t.moving = false;
    t.yaw = Math.atan2(v.p[0] - t.p[0], v.p[2] - t.p[2]);
    v.yaw = Math.atan2(t.p[0] - v.p[0], t.p[2] - v.p[2]);
    if (t.anim === 'walk') t.anim = 'guard';
    if (now < P.next) continue;
    startMelee(t, kind, now);
    P.n++;
    P.next = now + (P.every ?? 7);
  }
}

/** A step of m's walk to spot ([x, z]) on the ground (up to a level `y` too): true while on his way. */
function walkTo(sim, m, spot, dt, y = m.p[1]) {
  const dx = spot[0] - m.p[0], dz = spot[1] - m.p[2], d = Math.hypot(dx, dz);
  if (d <= 0.05) {
    m.moving = false;
    return false;
  }
  const s = Math.min(d, PAIR.walk * dt);
  const x = m.p[0] + (dx / d) * s, z = m.p[2] + (dz / d) * s;
  m.p = [x, sim.ai?.floorAt?.(x, z, Math.max(m.p[1], y) + 0.5) ?? m.p[1], z];
  m.yaw = Math.atan2(dx, dz);
  m.anim = 'walk';
  m.moving = true;
  return true;
}
