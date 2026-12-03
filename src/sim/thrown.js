import { stepThrown, THROW_FLIGHT, BODY } from '../ai/thrown.js';
import { impact, computeImpact, groundMaterial, PERSON_KG } from './impact.js';
import { REACT, MELEE, PAIR_D, resolveMelee, applyMelee, startMelee } from '../ai/melee.js';
import { MATERIALS } from './materials.js';
import { gravityAt } from './gravity.js';
import { stampBody } from './groundMarks.js';
import { F_LIQUID } from './world.js';
import { waterBody, startPlunge, stepPlunge, intoWater, PLUNGE } from './waterBody.js';
import { buoyancy as kitBuoyancy } from '../ai/dive.js';

const GT = [0, 0, 0];

/**
 * The men thrown in a world (ai/thrown.js: a body through the air, off walls, down ledges, rolling
 * to a stop; drawn limp by render/enemies.js), stepped on its voxels, and what it does to them
 * (sim/impact.js): a wall hit at the speed into it; a landing at the speed down, less the throw's
 * own (that is in the throw's damage, ai/melee.js MELEE.dmg): a drop below where he was thrown
 * from hurts as a fall does. Then he gets up (a squad's man: ai/melee.js stepKnocked's getUp; a
 * guard: dazed through it), or lies hurt (woundedDown, a long while).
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
    floor: (x, z, from) => {
      const h = w.h;
      for (let y = from; y > -h; y -= h * 0.5) if (solid(x, y - h * 0.25, z)) return Math.floor((y - h * 0.25) / h) * h + h;
      return 0;
    },
  };
}

/** The speed down a normal throw lands at (from its release height): its own harm is in its damage. */
const ownLanding = (kind) => {
  const F = THROW_FLIGHT[kind];
  if (!F) return 0; // (not a throw: a man thrown out of a car, sim/occupants.js: all of it his harm)
  return Math.sqrt(Math.max(0, F.vy) ** 2 + 2 * 9.81 * Math.max(0, F.h - BODY.lie));
};

export function stepThrownMen(sim, dt) {
  const w = sim.world;
  let host = null;
  for (const m of w.enemies ?? []) {
    if (!m.thrown) continue;
    host ??= thrownHost(sim);
    const kind = m.thrown.kind;
    // (a guard: dazed while it lasts, his own AI does not move him)
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, w.time + 0.5);
    // into the water (deep enough): no landing on its bed, he plunges (sim/waterBody.js)
    if (m.thrown.phase === 'air' && plungeIn(w, m)) continue;
    for (const ev of stepThrown(m, dt, host, w.time)) {
      thrownImpact(sim, m, kind, ev, (d) => hurt(sim, m, d));
      if (ev.type === 'up') {
        if (ev.hurt) {
          // hurt badly: he stays down a long while (and his squad's stepKnocked gets him up after)
          m.anim = 'woundedDown';
          m.animT = w.time;
          m.knockedUntil = w.time + DOWN_HURT;
          m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, w.time + DOWN_HURT);
        } else {
          // up: his getUp clip, dazed through it (a squad's man: his stepKnocked plays it out too)
          m.knockedUntil = w.time;
          m.gettingUp = false;
          m.anim = 'getUp';
          m.animT = w.time;
          m.animDur = REACT.getUp.dur;
          m.animUntil = w.time + REACT.getUp.dur;
          m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, w.time + REACT.getUp.dur);
        }
      }
    }
  }
}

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
  const P = startPlunge(w, { p: T.c.slice(), v: T.v.slice(), mass: m.mass ?? PERSON_KG, kitLift: kitLiftOf(m), flat: 2, source: m });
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
 * What a thrown body's event does (a man's, or your stand-in's: walk/walk.js): into a wall, flesh
 * on what it is built of (his body's breadth, over a tenth of a second); onto the ground, rolled
 * onto, and only what is beyond the throw's own landing hurts. hurtFn(hp) takes the harm; the
 * impacts go in the world (their sound, the AIs hearing them). Returns the harm.
 */
export function thrownImpact(sim, m, kind, ev, hurtFn) {
  const w = sim.world;
  const fx = { damage: false, knock: false, shockwave: false, crush: false };
  let harm = 0;
  if (ev.type === 'wall') {
    const i = w.voxelAt(ev.pos[0], ev.pos[1], ev.pos[2]);
    const mat = i >= 0 ? MATERIALS[w.mat[i]]?.name ?? 'stone' : 'stone';
    const r = impact(sim, { pos: ev.pos, normal: ev.normal, mass: PERSON_KG, massB: Infinity, velocity: ev.v, materials: ['flesh', mat], targetIsPerson: true, zone: 'torso', kind: 'throw', contactTime: 0.08, radius: 0.25, size: 1, name: 'a man thrown against a wall', effects: fx });
    harm = r.damage;
    if (m.thrown) m.thrown.hitWall = (m.thrown.hitWall ?? 0) + 1;
  } else if (ev.type === 'land') {
    const args = { pos: ev.pos, normal: [0, 1, 0], mass: PERSON_KG, massB: Infinity, materials: ['flesh', groundMaterial(w, ev.pos)], targetIsPerson: true, kind: 'fall', zone: 'torso', contactTime: ev.vh > 1 ? 0.3 : 0.12, radius: 0.3, size: 1, name: ev.drop > 0.6 ? 'a man thrown down a drop' : 'a man thrown down' };
    const r = impact(sim, { ...args, velocity: [0, -ev.vy, 0], effects: fx });
    const own = computeImpact({ ...args, velocity: [0, -ownLanding(kind), 0] });
    harm = Math.max(0, r.damage - own.damage);
    if (m.thrown) m.thrown.landHurt = (m.thrown.landHurt ?? 0) + harm;
    // his body's dent in the ground (soft ground: sand, soil, mud; grass laid flat: sim/groundMarks.js)
    const vel = m.thrown?.v;
    stampBody(w, { x: ev.pos[0], z: ev.pos[2], y: ev.pos[1], yaw: vel && Math.hypot(vel[0], vel[2]) > 0.2 ? Math.atan2(vel[0], vel[2]) : m.yaw ?? 0, weight: PERSON_KG, impact: 1 + Math.min(4, ev.vy / 2) });
  }
  if (harm > 0) hurtFn(harm);
  return harm;
}

function hurt(sim, m, dmg) {
  if (sim.ai?.damage) sim.ai.damage(m, dmg);
  else {
    m.health = (m.health ?? 100) - dmg;
    if (m.health <= 0) m.dead = true;
  }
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
