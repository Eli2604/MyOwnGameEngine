import { startFlung, THROW_FLIGHT, BODY } from '../ai/thrown.js';
import { impact, computeImpact, PERSON_KG } from './impact.js';
import { blow, outcome, healthOf, injuryList, PART_MASS } from './injury.js';
import { REACT } from '../ai/melee.js';
import { stepPointBodies, stepPlunges } from './thrown.js';
import { throwBody, jointsAt, jointsOf, toPointFrom, dropJoints, stepThrownBodies } from './bodyRagdoll.js';

import { waterBody, PLUNGE } from './waterBody.js';
import { emit } from './events.js';
import { shieldAbsorb } from '../ai/bookMagic.js';
import { fallOnFace, FACE_MARKS } from './faceMarks.js';

/** (FEAT-476) He comes down on his front: held face down, or flung the way he faces (pitched over forward). */
function faceFirst(m) {
  if (m.faceDown) return true;
  const d = m.thrown?.dir;
  if (!d) return false;
  const y = m.yaw ?? 0;
  return d[0] * Math.sin(y) + d[1] * Math.cos(y) > 0.3;
}

/**
 * One model for a body flung (PLAN3 EK; the engine audit's #20): a man thrown, blasted, crashed,
 * fallen or knocked off goes through `fling` and one step, whatever threw him.
 *
 * Two bodies, one record (m.thrown, ai/thrown.js):
 *  - **the point body** (ai/thrown.js stepThrown on the world's voxels, sim/thrown.js): his middle
 *    and his orientation (tilt, spin), through the air, off walls, down ledges, rolling and sliding
 *    to a stop; a few voxel lookups a step. Far from the camera, or with no camera (the tests, a
 *    server-side step), or when the jointed ones are all taken.
 *  - **the jointed ragdoll** (physics/ragdoll.js in the sim's physics world, sim/bodyRagdoll.js:
 *    eleven capsules, the joints' limits): within FLUNG.near m of the camera (w.eye), and always in a
 *    confined space: a car's cabin (fling's `car`: the cabin a kinematic body moved with the car) or
 *    a ship's deck (`on`: her frame, vehicles/core/aboard.js; farther than DECK_RAG.near laid down at once).
 *
 * The hand-off (handOff, every step): a point body in the air or sliding comes near the camera →
 * the ragdoll takes him over, posed from his middle, tilt and facing and moving at his v and spin;
 * a ragdoll the camera leaves (past FLUNG.far) or that reaches water deep enough → the point body
 * from its pelvis (into the water: sim/thrown.js plunges him, sim/waterBody.js intoWater). A
 * ragdoll come to rest hands him back too, lying: so the getting up is one rule (standUp).
 *
 * One landing on any ground (sim/ground.js groundAt: a deck, a car's roof, rubble, ice), one rule of
 * harm (flungHit): each impact on the part that takes it (the point body: his back or front on a
 * landing, his shoulder into a wall; the ragdoll: the part its contact is on) is the anatomy's
 * (sim/injury.js blow: the part's injuries by its speed into what it met, softened by what that is)
 * and the impact's bruising (sim/impact.js: the energy it takes past what a body shrugs off; the
 * throw's own landing, a break-fall, taken off both), his health the lower of the two. Then he gets
 * up (getUp) or, badly hurt (health under HURT, or critically injured), stays down.
 *
 *   fling(sim, m, { v, spin, tilt, from, at, cause, kind, stun, phase, car, seat, dv, onGlass, on, ship })
 *   stepFlung(sim, dt)             every simulation step (sim/simulation.js): nothing with none flung
 *   stepFlungOn(sim, F, dt)        a ship's men down on her decks (vehicles/ship/frigateWorld.js)
 *   flungHit(sim, m, hit)          an impact on him (the one rule); applyHarm(sim, m, hp, injuries, pos)
 *   standUp(sim, m, hurt)          come to rest: up, or down a long while
 *
 * Events: 'flung' { cause, v, tier } as he goes; the impacts ('impact', sound and hearing); 'injured'
 * / 'killed' (as the ragdolls had them); 'flungUp' { hurt } when he gets up or stays down.
 */
export const FLUNG = {
  near: 30, // m from the camera: the jointed ragdoll
  far: 42, // m: back to the point body (between: as he is)
  joints: 4, // jointed ragdolls flung in the open at once at most (the cabins' and decks' not counted)
  flat: 0.75, // a landing flat on the back or the front: the load spread over it (× the speed the chest counts)
  eventSpeed: 2.5, // m/s: a ragdoll's contact this fast is heard (an impact event)
  eventGap: 0.15, // s between a ragdoll's heard contacts
  hurt: 30, // health under this: he stays down (ai/thrown.js HURT)
  down: 20, // s he stays down hurt (sim/thrown.js DOWN_HURT)
};
const TRUNK = new Set(['torso', 'pelvis', 'head']);
const ZONE = { head: 'head', torso: 'torso', pelvis: 'belly' };
const NO_FX = { damage: false, knock: false, shockwave: false, crush: false };
const OWN = new WeakMap(); // m → his own body (sim/body.js, 'bare'), kept while m.body is his flung one

/**
 * Fling man m: his flight from now. o.v (m/s, world), o.spin (rad/s, pitching over the way he goes),
 * o.tilt, o.at (his middle; else over his feet), o.from (the floor he went from: a drop counts from
 * it), o.cause ('blast', 'crash', 'throw', 'fall', 'tornado', 'push', 'telekinesis', 'deck', ...),
 * o.kind (a throw's: its own landing is no harm), o.stun (s down at least), o.phase ('air' |
 * 'ground'). Confined: o.car (+ seat, dv, onGlass: out through its windscreen, sim/bodyRagdoll.js
 * throwBody), o.on (a ship he falls on, her frame; o.at his place in it, o.ship the one whose man he
 * is). → the record (m.thrown, or m.body for a cabin's or a deck's).
 */
export function fling(sim, m, o = {}) {
  const w = sim.world, now = w.time ?? 0;
  const cause = o.cause ?? (o.car ? 'crash' : o.on ? 'deck' : 'knock');
  let rec, tier;
  if (o.car) {
    rec = throwBody(sim, m, { car: o.car, seat: o.seat, dv: o.dv ?? 0, onGlass: o.onGlass ?? null });
    tier = 'cabin';
  } else if (o.on && FRAMES.fall) {
    rec = FRAMES.fall(sim, o.ship ?? o.on, m, { push: o.v ?? null, on: o.on, at: o.at ?? null });
    tier = rec.laid ? 'laid' : 'deck';
  } else {
    rec = startFlung(m, { v: o.v ?? [0, 0, 0], at: o.at, from: o.from, kind: o.kind, cause, stun: o.stun ?? 2, phase: o.phase ?? 'air', spin: o.spin, tilt: o.tilt ?? 0 }, now);
    tier = 'point';
    if (wantsJoints(sim, m, false)) tier = toJoints(sim, m) ? 'joints' : 'point';
  }
  rec.cause = cause;
  const v = o.v ?? m.body?.v0 ?? [0, 0, 0];
  if (w.events && !o.quiet) emit(w, { type: 'flung', pos: (m.p ?? [0, 0, 0]).slice(), time: now, name: `${m.name ?? 'a man'} flung (${cause})`, cause, tier, v: v.slice() });
  return rec;
}

/** Every simulation step: the hand-offs, the point bodies, the plunges, the jointed ones (once a step). */
export function stepFlung(sim, dt) {
  const w = sim.world;
  const men = w.enemies ?? [];
  let any = false;
  for (const m of men) if (m.thrown) {
    any = true;
    handOff(sim, m);
  }
  // (one the ragdoll had, taken out of his flight by something else: seized, held, his record gone)
  for (const E of jointsOf(sim).slice()) if (E.open && E.m.thrown?.tier !== 'joints') {
    dropJoints(sim, E);
    restoreBody(E.m);
  }
  if (any) stepPointBodies(sim, dt);
  if (men.some((e) => e.plunge)) stepPlunges(sim, dt);
  stepThrownBodies(sim, dt);
  // (a man who stayed down hurt, now up again: his own body back, not his lying one)
  for (const m of men) if (m.body?.flung && !m.thrown && m.body.still && !m.dead && !m.body.inPhysics && (m.knockedUntil ?? -Infinity) <= (w.time ?? 0) && !m.down) restoreBody(m);
}

/**
 * Falls in a moving frame (a ship's decks): the frame's own module gives how a man falls on it and
 * how its fallen are stepped (src/vehicles/core/aboard.js registers fallOnDeck, stepDeckBodies: the
 * engine imports no ship, ENG-134; their bodies the engine's, sim/bodyRagdoll.js stepFrameWorld).
 */
const FRAMES = { fall: null, step: null };
export function frameFalls(fall, step) {
  FRAMES.fall = fall;
  FRAMES.step = step;
}

/** A ship's men who went down on her decks (their bodies made and stepped in her frame: frameFalls). */
export function stepFlungOn(sim, F, dt) {
  FRAMES.step?.(sim, F, dt);
}

/** Is he near enough the camera for the jointed body (far: the farther mark, for one that has it)? */
export function wantsJoints(sim, m, far) {
  const eye = sim.world.eye;
  const c = m.thrown?.c ?? m.p;
  if (!eye || !c) return false;
  const d = Math.hypot(eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]);
  return d < (far ? FLUNG.far : FLUNG.near);
}

/** The hand-off of one man between the point body and the jointed one, as the camera and the water have it. */
function handOff(sim, m) {
  const T = m.thrown;
  if (T.tier === 'joints') {
    const E = jointsOf(sim, m);
    if (!E) {
      T.tier = 'point';
      return;
    }
    const p = E.rd.bodies.pelvis.pos, v = E.rd.bodies.pelvis.vel;
    const W = v[1] < 0 ? waterBody(sim.world, p[0], p[2], { flow: false }) : null;
    const wet = W && W.depth >= PLUNGE.minDepth && p[1] - BODY.lie < W.surface + 0.1;
    if (wet || !wantsJoints(sim, m, true)) {
      toPointFrom(sim, E, wet ? 'air' : null);
      restoreBody(m);
    }
    return;
  }
  if ((T.phase === 'air' || T.phase === 'ground') && T.c && !m.plunge && wantsJoints(sim, m, false)) toJoints(sim, m);
}

/** The ragdoll takes him over (if there is room): from his point body's middle, tilt, facing, v and spin. */
function toJoints(sim, m) {
  const T = m.thrown;
  if (!T?.c || !T.v) return false;
  if (jointsOf(sim).filter((E) => E.open).length >= FLUNG.joints) return false;
  holdBody(m);
  const E = jointsAt(sim, m, { c: T.c, v: T.v, spin: T.spin ?? 0, tilt: T.tilt ?? 0, dir: T.dir, yaw: m.yaw ?? 0 });
  if (!E) return false;
  T.tier = 'joints';
  // (a throw's own landing still to come: the first landing's harm is beyond it)
  E.own = THROW_FLIGHT[T.kind] && !T.landings ? ownLanding(T.kind) : 0;
  return true;
}

/** The speed down a normal throw lands at (from its release height): its own harm is in its damage. */
export function ownLanding(kind) {
  const F = THROW_FLIGHT[kind];
  if (!F) return 0; // (not a throw: all of the landing is his harm)
  return Math.sqrt(Math.max(0, F.vy) ** 2 + 2 * 9.81 * Math.max(0, F.h - BODY.lie));
}

/**
 * An impact on him (the one rule). hit: { part (a ragdoll part: head, torso, pelvis, thighL...),
 * v (m/s into what he met), vel (his velocity, for the impact's direction), normal, J (N·s, the
 * contact's impulse; else his mass × v), surface (a material name), along (the head: how far along
 * his spine, crown first), at, kind ('fall' onto the ground, 'throw' against a wall), mass (what
 * comes in behind the part: the whole body for the point body), contact (s), own (m/s: the throw's
 * own landing, no harm), flat (× the speed the chest counts: a landing flat on the back), bruise
 * (false: the anatomy only), event (false: unheard), name }. → { harm, injuries }.
 */
export function flungHit(sim, m, h) {
  const w = sim.world, t = w.time ?? 0;
  const own = h.own ?? 0;
  const v = own > 0 ? Math.sqrt(Math.max(0, h.v * h.v - own * own)) : h.v;
  const mass = h.mass ?? PERSON_KG;
  const injuries = v > 0 ? blow(m, h.part, { v: v * (h.flat ?? 1), J: h.J ?? mass * v, surface: h.surface ?? 'stone', along: h.along ?? 0, at: h.at ?? null, t }) : [];
  let harm = 0;
  if (h.bruise !== false) {
    const args = { pos: h.at ?? m.p, normal: h.normal ?? [0, 1, 0], mass, massB: Infinity, materials: ['flesh', h.surface ?? 'stone'], targetIsPerson: true, zone: ZONE[h.part] ?? 'torso', kind: h.kind ?? 'fall', contactTime: h.contact ?? 0.12, radius: h.radius ?? 0.3, size: 1, name: h.name ?? 'a body flung down' };
    const vel = h.vel ?? (h.normal ? h.normal.map((x) => -x * h.v) : [0, -h.v, 0]);
    const r = h.event === false ? computeImpact({ ...args, velocity: vel }) : impact(sim, { ...args, velocity: vel, effects: NO_FX });
    const ownHarm = own > 0 ? computeImpact({ ...args, velocity: [0, -own, 0] }).damage : 0;
    harm = Math.max(0, r.damage - ownHarm);
  }
  // (FEAT-476: his face onto the ground, not crown first: a nosebleed, a split lip or a black eye by how hard, sim/faceMarks.js)
  if (h.part === 'head' && h.kind === 'fall' && v > 0 && (h.along ?? 0) < FACE_MARKS.blows.fall.crown && faceFirst(m)) fallOnFace(m, { v, t });
  applyHarm(sim, m, harm, injuries, h.at ?? m.p);
  return { harm, injuries };
}

/**
 * Harm done to him: hp of bruising (through the AI's damage for its men), the injuries recorded
 * (his health no more than their ISS leaves: sim/injury.js healthOf); dead of either: the news.
 */
export function applyHarm(sim, m, hp, injuries = [], pos = null) {
  const w = sim.world;
  // (his shield bubble takes the bruising first: ai/bookMagic.js. His own AI's damage takes it
  // for his men, so here only for a man with no such damage; the injuries of a blow still land)
  if (hp > 0 && !(sim.ai?.damage && w.enemies?.includes(m))) hp = shieldAbsorb(sim.magicHost ? sim.magicHost() : { world: w }, m, hp);
  const was = !!m.dead;
  let told = false; // (the AI's damage tells of his death itself: no second enemyDown)
  if (hp > 0) {
    if (sim.ai?.damage && w.enemies?.includes(m)) {
      sim.ai.damage(m, hp);
      told = !!m.dead;
    } else if (!m.dead) {
      m.health = (m.health ?? 100) - hp;
      if (m.health <= 0) {
        m.health = 0;
        m.dead = true;
      }
    }
  }
  if (injuries.length) {
    const O = outcome(m);
    if (m.body?.bones) m.body.state = O.state;
    m.health = Math.min(m.health ?? 100, healthOf(O.iss));
    if (O.state === 'dead' && !m.dead) {
      m.dead = true;
      m.health = 0;
    }
  }
  if (m.dead && !was) {
    const worst = [...(m.injuries ?? [])].sort((a, b) => b.ais - a.ais)[0];
    const at = (pos ?? m.p ?? [0, 0, 0]).slice();
    (w.events ??= []).push({ type: 'killed', pos: at, time: w.time ?? 0, name: m.name ?? 'a man', cause: worst?.what ?? 'injuries', injuries: injuryList(m) });
    if (!told) w.events.push({ type: 'enemyDown', pos: at.slice(), time: w.time ?? 0, name: m.name ?? 'enemy' });
  }
}

/**
 * Come to rest (the point body's lying done): up (his getUp clip, dazed through it), or hurt badly
 * (health under FLUNG.hurt, or critically injured) down a long while (woundedDown; a squad's man's
 * stepKnocked gets him up after). His lying body (a ragdoll's bones) stays while he is down.
 */
export function standUp(sim, m, hurt = false) {
  const w = sim.world, now = w.time ?? 0;
  const st = m.injuries?.length ? outcome(m).state : 'unhurt';
  hurt ||= (m.health ?? 100) < FLUNG.hurt || st === 'critical' || st === 'dead';
  if (hurt) {
    m.anim = 'woundedDown';
    m.animT = now;
    m.knockedUntil = now + FLUNG.down;
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + FLUNG.down);
  } else {
    restoreBody(m);
    m.knockedUntil = now;
    m.gettingUp = false;
    m.anim = 'getUp';
    m.animT = now;
    m.animDur = REACT.getUp.dur;
    m.animUntil = now + REACT.getUp.dur;
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + REACT.getUp.dur);
    if (m.ejected) m.ejected = null;
  }
  emit(w, { type: 'flungUp', pos: (m.p ?? [0, 0, 0]).slice(), time: now, name: `${m.name ?? 'a man'} ${hurt ? 'stays down' : 'gets up'}`, hurt });
}

/** His own body (sim/body.js, 'bare') kept while m.body is his flung one. */
export function holdBody(m) {
  if (m.body && !m.body.bones && !OWN.has(m)) OWN.set(m, m.body);
}
/** His own body back (his flung one gone). */
export function restoreBody(m) {
  if (m.body && !m.body.bones) return;
  m.body = OWN.get(m) ?? null;
  OWN.delete(m);
}
