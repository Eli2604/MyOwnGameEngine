import { CLOSE, resolveClose, applyClose, startClose, pickClose, counterFor, meleeCountered, heldWeapon, isDown, stepPin, unpin, strengthOf, closeOdds, giveTo, stepSlide } from '../ai/closeCombat.js';
import { idleStance, midMove } from '../ai/martialArts.js';
import { MELEE, pickMelee, startMelee, resolveMelee, applyMelee, stepKnocked, defendAgainst, FIGHT_D } from '../ai/melee.js';
import { experienceOf } from '../ai/experience.js';
import { fling } from './flung.js';
import { rigOf, builtinRigFile } from '../rig/rigFiles.js';
import { compileRigForces } from './rigForces.js';
import { rigBlow, rigTearAt, contactMass } from './rigForceSinks.js';
import { STRIKE_CONTACT } from './rigForces.js';
import { floorBelow, solidAt } from './brass.js';
import { emit } from './events.js';
import { simRandom } from './rng.js';
import { bladeStroke } from './clothCut.js';
import { faceBlow } from './faceMarks.js';

/**
 * Close combat in the world (PLAN3 ES; the logic: ai/closeCombat.js): what a disarm, a kick, a
 * takedown or a counter does to the bodies and the floor.
 *
 *  - landClose(sim, att, def, res): the result on the two men (ai/closeCombat.js applyClose), and
 *    the world's part: the harm through the guard AI (sim.ai.damage), the blow on the part it lands
 *    on through the anatomy (sim/flung.js flungHit: a stamp on the chest, a boot on the forearm) by the
 *    contact it lands with (his fist, his foot, his body: the human's rig file, FEAT-201, its mass behind
 *    the blow: sim/rigForceSinks.js rigBlow), the
 *    man taken down flung as a body with the drive of it (sim/flung.js fling: through the air, onto
 *    the ground, into a wall, a ragdoll near the camera), the weapon struck or kicked out falling or
 *    flying onto the floor (a loose weapon), the sound of it (an 'impact' event), the news (a 'close'
 *    event). You as the man it is done to: w.playerHits (player/walk.js).
 *  - Loose weapons (w.ccLoose): a knife or a pistol on the floor: it falls, slides on its friction
 *    and stops against a wall (stepLoose); kicked away across the floor (kickLoose); picked up by a
 *    man (takeLoose: it is his to use: ai/closeCombat.js giveTo) or by you (E: player/walk.js).
 *  - Fight pairs (library/models/fightPair.json, the showcase's): two men fighting bout after bout with these
 *    moves and ai/melee.js's, each picking by the situation and the skills he has (stepFightPairs).
 *
 *  - The martial arts (ai/martialArts.js, PLAN3 FB) land through the same landClose: the kick's foot
 *    into the part it meets (the anatomy), a man dropped flung as a body with the blow's drive, a
 *    spinning kick missed out of the air putting its own man on the floor (res.whiff), a chain's
 *    blows each heard; a man hit in the middle of a spinning kick goes down whatever hit him.
 *
 * Settled loose weapons and no pairs: stepClose returns at once.
 */
export const LOOSE = {
  knife: { len: 0.28, kg: 0.25, mu: 0.35 },
  pistol: { len: 0.2, kg: 0.85, mu: 0.45 },
  cap: 16,
};
const G = 9.81;

/** The loose weapons of a world (made on first use). */
export function looseOf(w) {
  return (w.ccLoose ??= { items: [], awake: 0, ver: 0, next: 1 });
}
/** A weapon onto the floor at p with velocity v (m/s); rounds: a pistol's. → the item. */
export function dropLoose(w, kind, p, v = [0, 0, 0], o = {}) {
  const L = looseOf(w);
  const it = { id: L.next++, kind, p: p.slice(), v: v.slice(), yaw: o.yaw ?? simRandom() * Math.PI * 2, spin: o.spin ?? 6 * (simRandom() - 0.5), rest: false, rounds: o.rounds ?? 0, born: w.time ?? 0, owner: o.owner ?? null, pair: o.pair ?? null };
  L.items.push(it);
  L.awake++;
  L.ver++;
  while (L.items.length > LOOSE.cap) {
    const old = L.items.shift();
    if (!old.rest) L.awake--;
  }
  return it;
}
/** Kicked across the floor: dir ([x, z] unit), speed (m/s). */
export function kickLoose(w, it, dir, speed = 5) {
  const L = looseOf(w);
  if (it.rest) L.awake++;
  it.rest = false;
  it.v = [dir[0] * speed, 0.6, dir[1] * speed];
  it.spin = (simRandom() < 0.5 ? -1 : 1) * (8 + 6 * simRandom());
  L.ver++;
  emit(w, { type: 'impact', pos: it.p.slice(), materials: ['boot', 'steel'], energy: 6, mass: LOOSE[it.kind].kg, speed, radius: 0.02, size: 0.2, time: w.time ?? 0, kind: 'kick' });
  return it;
}
/** The loose weapon nearest p within r (m), or null (kinds: which). */
export function nearestLoose(w, p, r = 1.2, kinds = null) {
  let best = null, bd = r;
  for (const it of w.ccLoose?.items ?? []) {
    if (kinds && !kinds.includes(it.kind)) continue;
    const d = Math.hypot(it.p[0] - p[0], it.p[2] - p[2]);
    if (d < bd && Math.abs(it.p[1] - p[1]) < 1.4) (bd = d), (best = it);
  }
  return best;
}
/** Off the floor: → { kind, rounds } (the item gone). */
export function takeLoose(w, it) {
  const L = looseOf(w);
  const i = L.items.indexOf(it);
  if (i < 0) return null;
  L.items.splice(i, 1);
  if (!it.rest) L.awake--;
  L.ver++;
  return { kind: it.kind, rounds: it.rounds };
}
/** The loose weapons moved on by dt: gravity, the floor (sliding to a stop on its friction), a wall turning it back. */
export function stepLoose(w, dt) {
  const L = w.ccLoose;
  if (!L || L.awake <= 0 || !(dt > 0)) return 0;
  const n = Math.max(1, Math.min(6, Math.ceil(dt / 0.01)));
  const h = dt / n;
  let moved = 0;
  for (const it of L.items) {
    if (it.rest) continue;
    moved++;
    const W = LOOSE[it.kind] ?? LOOSE.knife;
    for (let s = 0; s < n; s++) {
      it.v[1] -= G * h;
      if (solidAt(w, it.p[0] + it.v[0] * h, it.p[1] + 0.05, it.p[2])) it.v[0] *= -0.3;
      if (solidAt(w, it.p[0], it.p[1] + 0.05, it.p[2] + it.v[2] * h)) it.v[2] *= -0.3;
      const px = it.p[0] + it.v[0] * h, pz = it.p[2] + it.v[2] * h, ny = it.p[1] + it.v[1] * h;
      const under = it.v[1] <= 0 ? floorBelow(w, px, it.p[1], ny - 0.03, pz) : null; // (resting on it: found a hair below)
      if (under) {
        const vy = -it.v[1];
        it.p = [px, under.top + 0.015, pz];
        it.v[1] = vy > 1.5 ? vy * 0.2 : 0;
        // sliding: the floor's friction (μ g), rougher off soil and grass
        const hv = Math.hypot(it.v[0], it.v[2]);
        const dec = W.mu * (under.hard ? 1 : 1.8) * G * h + (vy > 1 ? 0.3 * vy : 0);
        const k = hv > 1e-6 ? Math.max(0, hv - dec) / hv : 0;
        it.v[0] *= k;
        it.v[2] *= k;
        it.spin *= 0.92;
        it.yaw += it.spin * h;
        if (it.v[1] === 0 && hv * k < 0.05) {
          it.v = [0, 0, 0];
          it.rest = true;
          L.awake--;
          break;
        }
      } else {
        it.p = [px, ny, pz];
        it.yaw += it.spin * h;
      }
      if (it.p[1] < -5 || (w.time ?? 0) - it.born > 30) {
        it.rest = true;
        it.v = [0, 0, 0];
        L.awake--;
        break;
      }
    }
  }
  if (moved) L.ver++;
  if (L.awake < 0) L.awake = 0;
  return moved;
}

/* ---------------- a move landing ---------------- */
/** A man's contacts and his strikes' and kicks' force clips: the human's rig file (FEAT-201, public/examples/rigs/human.rig.json). */
export const FIGHTER_FORCES = (() => {
  const r = rigOf('human');
  return compileRigForces(r.contacts?.body ? r : builtinRigFile('human').rigs.human);
})();
/** The contact a limb lands with: his fist ('hand'), his foot ('foot'), else his body. */
export function limbContact(limb) {
  const C = FIGHTER_FORCES.contacts;
  for (let i = 0; i < C.length; i++) if (C[i].limb === limb) return C[i];
  return C[FIGHTER_FORCES.index.body];
}
/** The contact a move lands with: its clip's strike track's (the chain punch's knuckles, FEAT-202), else its limb's. */
export function moveContact(kind, limb) {
  const T = FIGHTER_FORCES.clips[kind]?.tracks.find((x) => x.kind === 'strike' && x.ci >= 0);
  return T ? FIGHTER_FORCES.contacts[T.ci] : limbContact(limb);
}
/** Where the weapon in his hand is (his right hand, out in front of him a little). */
function handAt(m) {
  const s = Math.sin(m.yaw ?? 0), c = Math.cos(m.yaw ?? 0);
  return [m.p[0] + s * 0.35 - c * 0.18, m.p[1] + 1.1, m.p[2] + c * 0.35 + s * 0.18];
}
const isPlayer = (sim, h) => !!h && h === sim.ai?.player;

/**
 * Close move res (ai/closeCombat.js resolveClose, or meleeCountered's) by att on def: the result
 * on both, the harm, the anatomy, the bodies flung, the weapon taken or dropped, the sound and the
 * news. → applyClose's { taken, drop } (+ item: the loose weapon dropped).
 */
export function landClose(sim, att, def, res) {
  const w = sim.world, now = w.time ?? 0;
  const M = CLOSE[res.kind] ?? MELEE[res.kind];
  emit(w, { type: 'close', pos: def.p.slice(), time: now, kind: res.kind, hit: !!res.hit, countered: res.countered ?? null, disarm: res.disarm ?? null, down: !!res.down, why: res.why ?? '', by: att?.name ?? null, on: def?.name ?? null, name: `${M?.label ?? res.kind}${res.countered ? ' – ' + res.why : res.hit ? '' : ' – ' + (res.why || 'missed')}` });
  // you, as the man it is done to: player/walk.js has it (your weapon, your fall)
  if (isPlayer(sim, def)) {
    if (res.countered) applyClose(att, def, res, now);
    else if (res.hit) (w.playerHits ??= []).push({ zone: M?.zone === 'arms' ? 'torso' : M?.zone ?? 'torso', time: now, from: [att.p[0], att.p[1] + 1.3, att.p[2]], weapon: 'fist', melee: res.kind, close: true, down: !!res.down, disarm: res.disarm ?? null, to: res.to ?? null, push: res.push ?? 0, drive: res.drive ?? null, dmg: res.dmg ?? 0 });
    if (res.countered && res.back?.down) flingDown(sim, att, res.drive ? [-res.drive[0], -res.drive[1]] : null, 1.6, res.back.stun);
    // (your weapon twisted out of your hand into his: player/walk.js takes it out of yours)
    if (res.hit && res.disarm && res.to === 'hand') giveTo(att, res.disarm, res.disarm === 'pistol' ? 12 : 0);
    return {};
  }
  // the harm through the guard AI (his death, the alarm); applyClose does the rest of his state
  const dmg = res.countered ? 0 : res.dmg ?? 0;
  if (dmg && sim.ai?.damage && w.enemies.includes(def)) sim.ai.damage(def, dmg);
  const out = applyClose(att, def, sim.ai?.damage && w.enemies.includes(def) ? { ...res, dmg: 0 } : res, now);
  if (res.countered) {
    if (res.back?.dmg && sim.ai?.damage && w.enemies.includes(att)) sim.ai.damage(att, res.back.dmg);
    if (res.back?.down && w.enemies.includes(att)) flingDown(sim, att, res.drive ? [-res.drive[0], -res.drive[1]] : null, res.countered === 'sprawl' ? 0.8 : 1.8, res.back.stun);
    emit(w, { type: 'impact', pos: [att.p[0], att.p[1] + 0.9, att.p[2]], materials: ['flesh', 'flesh'], energy: 60, mass: 3, speed: 3, radius: 0.05, size: 0.5, time: now, kind: 'blow' });
    return out;
  }
  // a spinning kick missed out of the air, come down badly: its own man on the floor, as a body
  if (res.whiff?.down && att && w.enemies.includes(att) && !att.thrown) {
    emit(w, { type: 'close', pos: att.p.slice(), time: now, kind: res.kind, hit: false, fell: true, by: att.name ?? null, name: `${M?.label ?? res.kind} – ${att.name ?? 'he'} comes down badly` });
    flingDown(sim, att, [Math.sin(att.yaw ?? 0), Math.cos(att.yaw ?? 0)], 1.3, 1.6);
  }
  // missed him: a fist or a foot goes on into whatever hangs there (a sheet on a line, a curtain, a balloon:
  // its contact's force against its cloth, sim/rigForceSinks.js rigTearAt, FEAT-201)
  if (!res.hit && !res.countered && att?.p && w.lines?.length && (M?.kind === 'strike' || M?.kind === 'kick') && (M.limb === 'hand' || M.limb === 'foot')) {
    const c = moveContact(res.kind, M.limb);
    const v = (res.v || M.v || 5) * (strengthOf(att) ** 0.5);
    const F = (contactMass(c) * v) / (c.contact ?? STRIKE_CONTACT);
    const yaw = att.yaw ?? 0, y = M.limb === 'foot' ? (M.zone === 'head' ? 1.6 : 1.0) : M.zone === 'head' ? 1.6 : 1.3;
    const n = rigTearAt(w, c, F, [att.p[0] + Math.sin(yaw) * 0.8, att.p[1] + y, att.p[2] + Math.cos(yaw) * 0.8]);
    if (n) emit(w, { type: 'close', pos: att.p.slice(), time: now, kind: res.kind, hit: false, tore: n, by: att.name ?? null, name: `${M?.label ?? res.kind} – into the cloth: it tears` });
  }
  if (!res.hit) return out;
  // (FEAT-476: a blow to his face, not blocked (a head kick, chain punches, a stomp on his head): a nosebleed, a split lip or a
  // black eye by where it lands and how hard, sim/faceMarks.js)
  if (!res.blocked && (M?.zone === 'head' || res.part === 'head')) faceBlow(def, { move: res.kind, force: (M?.dmg ?? res.dmg ?? 0) * Math.sqrt(strengthOf(att)), t: now });
  // (a chain of blows: the ones before the last heard too)
  for (let i = 0; i < (res.hits?.length ?? 1) - 1; i++) emit(w, { type: 'impact', pos: [def.p[0], def.p[1] + 1.5, def.p[2]], materials: ['flesh', 'flesh'], energy: 50, mass: 1.5, speed: 5, radius: 0.04, size: 0.3, time: now, kind: 'blow' });
  // the sound of it: a boot, a fist, a body driven down
  const y = M?.zone === 'head' ? 1.6 : M?.zone === 'arms' ? 1.1 : res.down ? 0.5 : 1.15;
  emit(w, { type: 'impact', pos: [def.p[0], def.p[1] + y, def.p[2]], materials: [M?.limb === 'foot' ? 'boot' : 'flesh', 'flesh'], energy: res.down ? 160 : 90, mass: M?.limb === 'foot' ? 4 : 1.5, speed: res.v || 5, radius: 0.04, size: 0.4, time: now, kind: 'blow' });
  // the anatomy: the part it lands on, the speed of the foot or the hand, what comes in behind it
  if (res.part && res.v) rigBlow(sim, def, moveContact(res.kind, M?.limb), { part: res.part, v: res.v * (strengthOf(att) ** 0.5), at: [def.p[0], def.p[1] + y, def.p[2]], name: M?.label });
  // taken down: as a body, driven the way the move takes him
  if (res.down && w.enemies.includes(def) && res.drive) flingDown(sim, def, res.drive, res.kind === 'tackle' ? 2.6 : res.kind === 'doubleLeg' ? 1.8 : M?.art ? 1.0 + 0.22 * (M.v ?? 5) : 1.4, res.stun, M?.art ? null : att);
  // the weapon out of his hand: onto the floor, or flying off across it
  if (out.drop) {
    const dir = res.drive ?? [0, 1];
    const sp = res.to === 'fly' ? 3.5 + 1.5 * simRandom() : 0.6;
    const side = simRandom() < 0.5 ? -1 : 1;
    const v = [dir[0] * sp + dir[1] * side * sp * 0.4, res.to === 'fly' ? 2.2 : 0.3, dir[1] * sp - dir[0] * side * sp * 0.4];
    out.item = dropLoose(w, out.drop.kind, handAt(def), v, { rounds: out.drop.rounds, pair: def.fightPair ? def.objIndex : null });
  }
  return out;
}
/**
 * Down as a body (sim/flung.js fling): driven along dir at v (m/s), a little up, pitching over
 * backwards; down at least stun s; att: the man who did it (a takedown: he goes down with him).
 */
function flingDown(sim, m, dir, v, stun = 2, att = null) {
  if (!m || m.thrown || m.dead) return;
  const d = dir ?? [-Math.sin(m.yaw ?? 0), -Math.cos(m.yaw ?? 0)];
  m.knockedUntil = null;
  m.landAt = null;
  fling(sim, m, { v: [d[0] * v, 0.6, d[1] * v], spin: 2.2, tilt: -0.3, cause: 'throw', stun, quiet: false });
  // (the man who drove him down goes with him, on top: his own landing a knee and a hand)
  if (att && !att.thrown) {
    att.p = [m.p[0] - d[0] * 0.3, att.p[1], m.p[2] - d[1] * 0.3];
  }
}

/* ---------------- each step ---------------- */
/** Every simulation step: the loose weapons, the pins, the fight pairs (nothing when there are none). */
export function stepClose(sim, dt) {
  const w = sim.world;
  if (w.ccPairsN !== w.enemies.length) {
    w.ccPairsN = w.enemies.length;
    w.ccPairs = w.enemies.some((e) => e.fightPair);
  }
  if (w.ccLoose?.awake) stepLoose(w, dt);
  if (w.ccPins) {
    let any = false;
    for (const e of w.enemies)
      if (e.pinnedBy) {
        stepPin(e, w.time);
        any ||= !!e.pinnedBy;
      }
    w.ccPins = any;
  }
  if (w.ccPairs) stepFightPairs(sim, dt);
}

/* ---------------- fight pairs (library/models/fightPair.json) ---------------- */
/** The pairs' pace (m/s), their fighting distance (m), the stab's reach and timing (s), a bout's end. */
export const PAIR = { walk: 1.4, run: 3.4, fightD: FIGHT_D, stabReach: 1.1, stab: 0.7, stabHit: 0.36, stabDmg: 6, done: 30, rest: 3.5, aim: 2.5, hold: 6 };
/** What each style hands out at the start of a bout (b: the man who has it). */
export const STYLES = {
  knife: { b: { held: 'knife' } },
  pistol: { b: { held: 'pistol', rounds: 12 } },
  holster: { b: { holster: true } },
  kicks: {},
  grapple: {},
  // (the martial arts, PLAN3 FB: what they are taught is their trees', library/models/fightPair.json)
  tricking: {},
  capoeira: {},
  kungfu: {},
  arts: {},
};

/**
 * The fight pairs: each bout from their marks, each man picks his move by the situation (a
 * counter to what is coming, a block or a slip, a disarm of the armed man, a stomp or a pin on a
 * man down, a kick, a takedown, a throw, ai/melee.js's strikes), they close in or make room, a
 * weapon taken is used (the knife stabs; the pistol held on him ends the bout), a weapon on the
 * floor is gone for or kicked away. A bout ends when one is beaten or held at gunpoint; then they
 * walk back, whole again (sparring partners), and the next.
 */
export function stepFightPairs(sim, dt) {
  const w = sim.world, now = w.time;
  for (const a of w.enemies) {
    const P = a.fightPair;
    if (!P || P.role !== 'a') continue;
    const b = w.enemies.find((e) => e !== a && e.fightPair?.role === 'b' && e.objIndex === a.objIndex);
    if (!b) continue;
    if (!P.state) startBout(w, a, b, P, now + (P.delay ?? 1.5));
    if (P.state === 'rest') {
      if (now >= P.until) startBout(w, a, b, P, now + 0.6);
      else for (const [m, o] of [[a, b], [b, a]]) homeStep(sim, m, o, dt, now);
      continue;
    }
    if (P.state === 'ready') {
      const away = homeStep(sim, a, b, dt, now) | homeStep(sim, b, a, dt, now);
      if (!away && now >= P.until) P.state = 'fight';
      else continue;
    }
    fighter(sim, a, b, dt, now);
    fighter(sim, b, a, dt, now);
    // the bout over: one beaten (down hurt, or worn out), or held at gunpoint
    const beaten = [a, b].find((m) => m.dead || (m.health ?? 100) < PAIR.done);
    const held = [a, b].find((m) => m.ccAimUntil != null && now >= m.ccAimUntil);
    if (beaten || held || now - P.boutT > 45) {
      P.state = 'rest';
      P.until = now + PAIR.rest;
      P.n = (P.n ?? 0) + 1;
      emit(w, { type: 'bout', pos: a.p.slice(), time: now, name: `Bout ${P.n}: ${held ? `${held.name ?? 'he'} holds him at gunpoint` : beaten ? `${beaten.name ?? 'one'} beaten` : 'time'}`, n: P.n });
    }
  }
}
function startBout(w, a, b, P, at) {
  P.state = 'ready';
  P.until = at;
  P.boutT = at;
  // whole again, the weapons back where the style has them, what lay on the floor cleared away
  if (w.ccLoose) for (const it of w.ccLoose.items.slice()) if (it.pair === a.objIndex) takeLoose(w, it);
  const S = STYLES[P.style] ?? STYLES.kicks;
  for (const [m, role] of [[a, 'a'], [b, 'b']]) {
    const s = S[role] ?? {};
    Object.assign(m, { health: 100, dead: false, ccHeld: s.held ?? null, ccRounds: s.rounds ?? 0, ccHolster: !!s.holster, ccAimUntil: null, ccTook: false, ccAt: null, meleeAt: null, stabAt: null, knockedUntil: null, gettingUp: false, faceDown: false, meleeStunUntil: 0, ccLean: null, ccSlide: null, ccEvadeUntil: null, injuries: [], woundList: [], stains: [], bleed: 0 });
    unpin(m);
    m.pinning = null;
    m.clinchedBy = null;
    m.anim = idleStance(m);
  }
}
/** A step back to his mark: true while on his way. */
function homeStep(sim, m, o, dt, now) {
  if (m.thrown || stepKnocked(m, now)) return true;
  const h = m.home ?? m.p, oh = o.home ?? o.p;
  if (stepTo(sim, m, [h[0], h[2]], dt, PAIR.walk, 0.08)) return true;
  if (m.anim === 'walk' || m.anim === 'run' || !busy(m, now)) m.anim = idleStance(m);
  m.yaw = Math.atan2(oh[0] - h[0], oh[2] - h[2]);
  return false;
}
/** Towards spot [x, z] at speed: true while still on the way. */
function stepTo(sim, m, spot, dt, speed, near = 0.05) {
  const dx = spot[0] - m.p[0], dz = spot[1] - m.p[2], d = Math.hypot(dx, dz);
  if (d <= near) {
    m.moving = false;
    return false;
  }
  const s = Math.min(d, speed * dt);
  const x = m.p[0] + (dx / d) * s, z = m.p[2] + (dz / d) * s;
  m.p = [x, sim.ai?.floorAt?.(x, z, m.p[1] + 0.5) ?? m.p[1], z];
  m.yaw = Math.atan2(dx, dz);
  m.anim = speed > 2 ? 'run' : 'walk';
  m.moving = true;
  m.speed = speed;
  return true;
}
const face = (m, o) => (m.yaw = Math.atan2(o.p[0] - m.p[0], o.p[2] - m.p[2]));
const busy = (m, now) => (m.animUntil ?? -Infinity) > now;

/** One man of a pair, his foe o: what he does this step. */
function fighter(sim, m, o, dt, now) {
  const w = sim.world;
  m.moving = false;
  if (m.dead) return;
  if (m.pinnedBy) stepPin(m, now);
  if (m.thrown || stepKnocked(m, now)) {
    // (pinned: he struggles; he may get out from under)
    if (m.pinnedBy && !busy(m, now)) {
      const c = counterFor(m, m.pinnedBy, now + 0.2, simRandom, experienceOf(m).react);
      if (!c && simRandom() < 0.4 * dt * (experienceOf(m).melee ?? 1) && closeOdds(m.pinnedBy, m, 'pin', { now }) < 0.6) {
        unpin(m);
        m.knockedUntil = now + 0.4;
      }
    }
    return;
  }
  // (wheeling off the line: the aú carries him sideways)
  if (m.ccSlide) stepSlide(m, dt, now, (x, z) => sim.ai?.floorAt?.(x, z, m.p[1] + 0.5) ?? null);
  const d = Math.hypot(o.p[0] - m.p[0], o.p[2] - m.p[2]);
  // the knife in his hand: the stab lands
  if (m.stabAt != null) {
    if (now >= m.stabAt) {
      m.stabAt = null;
      if (d < PAIR.stabReach + 0.3 && !o.dead && m.ccHeld === 'knife') stabLands(sim, m, o, now);
    }
    return;
  }
  // a move of his landing
  if (m.ccAt != null) {
    // (the run-in of a tackle: he drives on into him)
    if (CLOSE[m.ccKind]?.rush && d > 0.6) {
      const a = m.anim;
      stepTo(sim, m, [o.p[0], o.p[2]], dt, PAIR.run);
      m.anim = a; // (his tackle's clip, not a run's)
    }
    if (now >= m.ccAt) {
      const kind = m.ccKind;
      m.ccAt = null;
      const dd = Math.hypot(o.p[0] - m.p[0], o.p[2] - m.p[2]);
      if (kind === 'kickAway') {
        const it = nearestLoose(w, m.p, 1.2);
        if (it) kickLoose(w, it, [Math.sin(m.yaw), Math.cos(m.yaw)], 5 + 2 * simRandom());
      } else {
        // (closer than its reach still lands: he is on him; a run-in carried him in)
        const R = CLOSE[kind].reach ?? [0, 1];
        const res = resolveClose(m, o, kind, dd > R[1] + 0.25 ? dd : Math.max(R[0], Math.min(dd, R[1] - 0.01)), { now });
        landClose(sim, m, o, res);
        if (res.pin) w.ccPins = true;
      }
    }
    return;
  }
  if (m.meleeAt != null) {
    if (now >= m.meleeAt) {
      const kind = m.meleeKind;
      m.meleeAt = null;
      const dd = Math.hypot(o.p[0] - m.p[0], o.p[2] - m.p[2]);
      const ctr = meleeCountered(m, o, kind, { now });
      if (ctr) landClose(sim, m, o, ctr);
      else {
        const res = resolveMelee(m, o, kind, MELEE[kind].kind === 'throw' ? Math.min(dd, 0.85) : dd, { now });
        res.dmg *= experienceOf(m).melee ?? 1;
        // (a man caught in the middle of a spinning kick, in the air or on one leg: down)
        if (res.hit && !res.down && !res.blocked && midMove(o, now)) Object.assign(res, { down: true, react: 'knockDown', stun: Math.max(res.stun, 2) });
        if (res.hit) {
          if (res.dmg && sim.ai?.damage) sim.ai.damage(o, res.dmg);
          applyMelee(o, { ...res, dmg: 0 }, now, m, { flight: true, power: strengthOf(m) });
          emit(w, { type: 'impact', pos: [o.p[0], o.p[1] + (res.zone === 'head' ? 1.6 : 1.1), o.p[2]], materials: ['flesh', 'flesh'], energy: res.blocked ? 40 : 120, mass: 1.5, speed: 7, radius: 0.04, size: 0.4, time: now, kind: 'blow' });
          emit(w, { type: 'close', pos: o.p.slice(), time: now, kind, hit: true, down: !!res.down, name: `${MELEE[kind].label}${res.blocked ? ' – blocked' : res.down ? ' – down' : ''}` });
        }
      }
    }
    return;
  }
  // holding him down: on him, his weight across him (and now and then a turn-over: pickClose)
  if (m.pinning === o && o.pinnedBy === m && !busy(m, now)) {
    face(m, o);
    const k = pickClose(m, o, d, { now });
    if (k) return void startClose(m, k, now, o);
    m.anim = 'pinHold';
    return;
  }
  // his pistol held on the man: the bout is his
  if (m.ccAimUntil != null) {
    face(m, o);
    m.anim = 'aim';
    return;
  }
  if (busy(m, now)) return;
  if (o.dead) return void (m.anim = 'guard');
  face(m, o);
  const K = experienceOf(m);
  // a counter to what is coming, a block or a slip
  const c = counterFor(m, o, now, simRandom, K.react);
  if (c) return void startClose(m, c, now, o);
  const def = defendAgainst(m, o, now, simRandom, K.react);
  if (def) return void startMelee(m, def, now);
  if ((m.meleeStunUntil ?? -Infinity) > now) return void (m.anim = 'guard');
  // a pistol in his hand: he holds it on him (his own: long enough to be taken off him; one taken: the bout is his)
  if (m.ccHeld === 'pistol') {
    m.ccAimUntil = now + (m.ccTook ? PAIR.aim : PAIR.hold);
    m.anim = 'aim';
    emit(w, { type: 'close', pos: m.p.slice(), time: now, kind: 'gunpoint', hit: true, name: `${m.name ?? 'He'} holds ${m.ccTook ? 'the pistol he took' : 'his pistol'} on him` });
    return;
  }
  // a weapon on the floor: his if he is nearer it than the other man (and the other is down or far), else kicked away
  const it = nearestLoose(w, m.p, 4);
  if (it && !m.ccHeld && it.rest) {
    const di = Math.hypot(it.p[0] - m.p[0], it.p[2] - m.p[2]), dO = Math.hypot(it.p[0] - o.p[0], it.p[2] - o.p[2]);
    if (di < dO || isDown(o, now)) {
      if (di > 0.55) return void stepTo(sim, m, [it.p[0], it.p[2]], dt, PAIR.run);
      const got = takeLoose(w, it);
      m.ccHeld = got.kind;
      m.ccRounds = got.rounds;
      m.ccTook = true;
      m.anim = 'pickupOne';
      m.animT = now;
      m.animDur = 1.0;
      m.animUntil = now + 1.0;
      emit(w, { type: 'close', pos: m.p.slice(), time: now, kind: 'pickUp', hit: true, name: `${m.name ?? 'He'} picks up the ${got.kind}` });
      return;
    }
  }
  const loose = !!nearestLoose(w, m.p, 0.9);
  // what he does to him, by the situation (ai/closeCombat.js), else the strikes, the clinch, the throws (ai/melee.js)
  if (m.ccHeld === 'knife' && !isDown(o, now)) {
    if (d > PAIR.stabReach) return void stepTo(sim, m, [o.p[0], o.p[2]], dt, PAIR.run, PAIR.stabReach);
    m.anim = 'stab';
    m.animT = now;
    m.animDur = PAIR.stab;
    m.animUntil = now + PAIR.stab + 0.8 * K.react;
    m.stabAt = now + PAIR.stabHit;
    return;
  }
  m.ccCd = (m.ccCd ?? 0) - dt;
  if (m.ccCd > 0) return void (m.anim = idleStance(m));
  const k = pickClose(m, o, d, { now, loose });
  if (k) {
    startClose(m, k, now, o);
    m.ccCd = 0.25 * K.react;
    return;
  }
  if (isDown(o, now)) {
    // over him for the stomp or the pin
    if (d > 0.9) stepTo(sim, m, [o.p[0], o.p[2]], dt, PAIR.walk, 0.8);
    else m.anim = 'guard';
    return;
  }
  // in to fighting distance (or a run-in's for a tackle)
  if (d > 1.5) return void stepTo(sim, m, [o.p[0], o.p[2]], dt, d > 3 ? PAIR.run : PAIR.walk, PAIR.fightD);
  const mk = pickMelee(m, o, d, { now, judgement: K.judgement });
  if (mk) {
    startMelee(m, mk, now);
    if (mk === 'clinch') {
      o.clinchedBy = m;
      m.clinchedBy = o;
    }
    m.ccCd = 0.3 * K.react;
    return;
  }
  if (d > PAIR.fightD + 0.15) stepTo(sim, m, [o.p[0], o.p[2]], dt, PAIR.walk, PAIR.fightD);
  else m.anim = idleStance(m);
}
/** The knife in his hand goes in (a fight pair's): a cut where it meets him, the harm. */
function stabLands(sim, m, o, now) {
  const w = sim.world;
  // (a man with the counters may turn the blade: his forearm across, a step off the line)
  if ((o.guardUntil ?? -Infinity) > now && simRandom() < 0.5) return;
  const p = [o.p[0], o.p[1] + 1.1, o.p[2]];
  const dir = [o.p[0] - m.p[0], 0, o.p[2] - m.p[2]];
  const l = Math.hypot(dir[0], dir[2]) || 1;
  emit(w, { type: 'impact', pos: p, materials: ['steel', 'flesh'], energy: 25, mass: 0.3, speed: 4, radius: 0.002, size: 0.3, sizeA: 0.05, time: now, kind: 'stab' });
  // (and through his clothes, and any cloth between the two: sim/clothCut.js; PLAN3 EX)
  if (w.lines?.length || o.looks?.cloth) bladeStroke(sim, m, 'stab', { blade: 'knife', target: o });
  // (a sparring pair's: a cut that shows, no wound that bleeds him out: the soldiers' knife is sim/simulation.js stab's)
  (o.stains ??= []).push({ zone: 'torso', at: [p[0] - o.p[0] - (dir[0] / l) * 0.15, 1.1, p[2] - o.p[2] - (dir[2] / l) * 0.15], t: now });
  if (o.stains.length > 6) o.stains.shift();
  if (sim.ai?.damage) sim.ai.damage(o, PAIR.stabDmg);
  else o.health = (o.health ?? 100) - PAIR.stabDmg;
  o.anim = 'hitBody';
  o.animT = now;
  o.animDur = 0.6;
  o.animUntil = now + 0.6;
  emit(w, { type: 'close', pos: o.p.slice(), time: now, kind: 'stab', hit: true, name: `${m.name ?? 'He'} stabs with ${m.ccTook ? 'the knife he took' : 'his knife'}` });
}
export { heldWeapon };
