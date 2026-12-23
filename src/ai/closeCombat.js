import { knows, skillSet, proficiency } from './skills.js';
import { experienceOf } from './experience.js';
import { MELEE, REACT } from './melee.js';
import { simRandom } from '../sim/rng.js';
import { physOf } from '../sim/bodyDesign.js';
import { MARTIAL, MARTIAL_NODE_DISC, MARTIAL_BACK, MARTIAL_STANCE, CATCHABLE, inAir, midMove, evading, pickMartial, artNodes, rigTimed } from './martialArts.js';

/**
 * Close combat beyond the blow (PLAN3 ES): disarms, kicks, takedowns and the ground
 * game, and the counters to them, for the agents and the player alike. Pure logic (no three.js):
 * ai/soldier.js handFight and sim/closeCombat.js fightPairs pick and land them for the men,
 * player/walk.js for you (Shift+G, V, Shift+V, B, Shift+B); operator/rig.js has a clip for each (the
 * paired ones with the other man's, `<move>_d`); sim/closeCombat.js does what touches the world
 * (the body flung, the anatomy's injuries, the weapon on the floor).
 *
 *  - Disarms: a knife or a pistol twisted out of his hand by a wrist lock (it ends in yours), struck
 *    out by a blow to the forearm (it falls), kicked out of his hand (it flies), or his pistol
 *    stripped from its holster (yours).
 *  - Kicks: a push kick (the teep: it makes distance, and a man off balance goes down), a stomp on a
 *    man who is down, a weapon on the floor kicked away across it (sim/closeCombat.js kickLoose);
 *    the front kick and the roundhouse are ai/melee.js's.
 *  - Takedowns and the ground: a tackle from a run-in, a double-leg takedown close in, pinning him
 *    there, turning him over onto his front (the hip and shoulder throws and the sweep: ai/melee.js).
 *  - Counters, each to its moves: the sprawl (a tackle, a double-leg), the hip block (a throw, a
 *    sweep), catching the kick (and sweeping the leg he stands on), the wrist escape (a disarm), the
 *    escape from under (a pin, the turn-over).
 *
 * Who wins (`closeOdds`): his skill (his experience's melee, whether he has learnt the move's node,
 * how far into its discipline: ai/skills.js), his strength (his weight, his fitness, his arm as the
 * anatomy leaves it: m.limbs, m.wounds), and the other man's balance against the way the move takes
 * him (`balanceAgainst`: his centre of mass over the base his stance gives him; leaning, moving, on
 * one leg mid-kick, rocked by a blow, hurt in the legs). A counter he has up in time turns it on the
 * man who tried it (`counterOdds`).
 *
 * The state on a man: m.ccKind / m.ccAt (a move under way, landing then), m.ccOf (at whom),
 * m.ccCounter / m.ccCounterUntil (a counter up), m.ccLean ([x, z] m, his centre of mass pushed off,
 * fading), m.pinnedBy / m.pinning, m.faceDown; the weapon he holds: heldWeapon(m).
 *
 * The martial arts (PLAN3 FB; ai/martialArts.js MARTIAL, spread into CLOSE below): the tricking
 * kicks, capoeira and kung fu through the same odds, counters and landing (`resolveMartial`): a
 * spinning kick in the air is the hardest blow and leaves him on nothing (STANCE.air), open after a
 * miss (res.whiff); a sweep takes a man by the balance he has left; the esquiva and the tan sao are
 * counters; the aú takes him off the line (m.ccEvadeFrom / m.ccEvadeUntil, m.ccSlide).
 */
export const CLOSE = {
  // disarms (to: where the weapon goes: 'hand' the taker's, 'floor' at their feet, 'fly' off across it)
  wristLock: { label: 'Wrist lock (disarm)', kind: 'disarm', limb: 'hand', reach: [0.25, 1.0], dmg: 3, stun: 1.0, to: 'hand', need: 'held', base: 0.6, node: 'disarms', pull: 1, pair: true },
  forearmStrike: { label: 'Forearm strike (disarm)', kind: 'disarm', limb: 'hand', reach: [0.45, 1.15], dmg: 4, stun: 0.4, to: 'floor', need: 'held', base: 0.55, node: 'disarms', zone: 'arms' },
  kickDisarm: { label: 'Kick disarm', kind: 'disarm', limb: 'foot', reach: [0.8, 1.45], dmg: 4, stun: 0.4, to: 'fly', need: 'held', base: 0.45, node: 'disarms', zone: 'arms', oneLeg: true },
  holsterStrip: { label: 'Strip from the holster', kind: 'disarm', limb: 'hand', dur: 1.0, hit: 0.5, reach: [0.25, 1.05], dmg: 0, stun: 0.3, to: 'hand', need: 'holstered', base: 0.7, node: 'disarms', pair: true },
  // kicks
  pushKick: { label: 'Push kick (teep)', kind: 'kick', limb: 'foot', reach: [0.55, 1.45], dmg: 4, stun: 0.5, push: 1.3, zone: 'torso', base: 0.85, node: 'kickTech', oneLeg: true },
  stomp: { label: 'Stomp (on a man down)', kind: 'kick', limb: 'foot', reach: [0.2, 1.15], dmg: 14, stun: 1.5, zone: 'torso', base: 0.8, node: 'kickTech', onDown: true, oneLeg: true },
  kickAway: { label: 'Kick the weapon away', kind: 'item', limb: 'foot', dur: 0.6, hit: 0.28, reach: [0, 0.9], node: 'kickTech', oneLeg: true },
  // takedowns (push: they drive him back; land: where he ends, m back along the drive)
  tackle: { label: 'Tackle', kind: 'takedown', dur: 1.2, hit: 0.5, reach: [0.9, 2.6], dmg: 8, stun: 2.6, base: 0.55, node: 'takedowns', rush: true, drive: 2.6, pair: true },
  doubleLeg: { label: 'Double-leg takedown', kind: 'takedown', dur: 1.3, hit: 0.7, reach: [0.25, 1.05], dmg: 6, stun: 2.8, base: 0.6, node: 'takedowns', drive: 1.6, pair: true },
  // the ground (on a man down)
  pin: { label: 'Pin him down', kind: 'ground', dur: 1.0, hit: 0.45, reach: [0.2, 1.3], hold: 4, base: 0.7, node: 'groundControl', onDown: true, pair: true },
  turnOver: { label: 'Turn him over', kind: 'ground', dur: 1.2, hit: 0.65, reach: [0.2, 1.3], hold: 3, base: 0.65, node: 'groundControl', onDown: true, pair: true },
  // counters (against: the moves each answers)
  sprawl: { label: 'Sprawl (against a takedown)', kind: 'counter', dur: 0.8, against: ['tackle', 'doubleLeg'], node: 'counters' },
  hipBlock: { label: 'Hip block (against a throw)', kind: 'counter', dur: 0.7, against: ['hipThrow', 'shoulderThrow', 'footSweep'], node: 'counters' },
  catchKick: { label: 'Catch the kick', kind: 'counter', dur: 0.9, against: ['frontKick', 'roundKick', 'pushKick', 'kickDisarm', ...CATCHABLE], node: 'counters' },
  wristEscape: { label: 'Wrist escape (against a disarm)', kind: 'counter', dur: 0.6, against: ['wristLock', 'forearmStrike', 'holsterStrip'], node: 'counters' },
  escape: { label: 'Escape from under (bridge and shrimp)', kind: 'counter', dur: 1.0, against: ['pin', 'turnOver'], node: 'escape' },
  // the martial arts (ai/martialArts.js, PLAN3 FB): tricking, capoeira, kung fu
  ...MARTIAL,
};
// (the struck disarms and kicks: their moment and length their clips' in human.rig.json, FEAT-201: ai/martialArts.js rigTimed)
for (const id of ['wristLock', 'forearmStrike', 'kickDisarm', 'pushKick', 'stomp']) rigTimed(CLOSE[id], id, ['dur', 'hit']);
/** The man's side of the paired ones (operator/rig.js `<move>_d`) and the reactions the rest give. */
export const CLOSE_REACT = {
  disarmed: { label: 'Disarmed (the hand shaken)', dur: 0.6 },
  pinned: { label: 'Pinned (on his back, held)', dur: 2.0 },
  pinnedFront: { label: 'Held face down (an arm behind him)', dur: 2.0 },
  pushed: { label: 'Pushed back (stumbling)', dur: 0.7 },
};
/** The move → every counter that answers it (the first: the one a man who knows them all puts up). */
export const COUNTERS_OF = {};
for (const [c, M] of Object.entries(CLOSE)) for (const k of M.against ?? []) (COUNTERS_OF[k] ??= []).push(c);
/** The move each counter answers → the counter (its first). */
export const COUNTER_OF = Object.fromEntries(Object.entries(COUNTERS_OF).map(([k, L]) => [k, L[0]]));
/** The node in the skill tree each move belongs to (ai/skills.js DISCIPLINES). */
const NODE_DISC = { disarms: 'grappling', takedowns: 'grappling', groundControl: 'grappling', counters: 'grappling', escape: 'grappling', kickTech: 'kungfu', ...MARTIAL_NODE_DISC };
/** How long before it lands a counter can still be put up (s). */
export const COUNTER_WINDOW = 0.45;
/** Stance: the half-width of the base he stands on (m) by what he is doing. */
export const STANCE = { guard: 0.28, crouch: 0.32, stand: 0.2, walk: 0.15, run: 0.1, oneLeg: 0.06, ...MARTIAL_STANCE };
/** How fast a push off his balance fades (1/s). */
const LEAN_FADE = 2.2;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const now0 = (o) => o.now ?? 0;
/** Is he down (knocked, thrown, lying hurt, dead)? */
export const isDown = (h, now) => !!(h?.dead || h?.down || h?.thrown || h?.crawling || (h?.knockedUntil ?? -Infinity) > now);

/* ---------------- the weapon in his hand ---------------- */
/** The weapon in his hand that can be taken from it: 'knife' | 'pistol' | null. */
export function heldWeapon(m) {
  if (!m || m.dead) return null;
  if (m.ccHeld !== undefined) return m.ccHeld; // (the player's stand-in, a fighter of the showcase)
  if (m.switching) return null;
  if (m.weapon === 'knife' && !m.noKnife) return 'knife';
  if (m.weapon === 'secondary' && m.secArms === 'pistol') return 'pistol';
  if (m.weapon === 'rifle' && m.primary === 'pistol') return 'pistol';
  return null;
}
/** A pistol in his holster (not in his hand): what can be stripped from it. */
export function holstered(m) {
  if (!m || m.dead || m.pistolGone) return false;
  if (m.ccHolster !== undefined) return !!m.ccHolster;
  return m.secArms === 'pistol' && m.weapon !== 'secondary' && m.secondary !== false && (m.secMag ?? 0) + (m.secMags ?? 0) > 0;
}

/* ---------------- who wins ---------------- */
/** Does he have the node (no tree: he can do everything)? */
function hasNode(m, node) {
  const s = skillSet(m);
  return !s || s.has(node);
}
/** His skill at a move of this node: his experience's melee × whether he has learnt it × how far into its discipline. */
export function skillAt(m, node) {
  const X = experienceOf(m).melee ?? 1;
  if (!node) return X;
  const learnt = hasNode(m, node) ? 1 : 0.5;
  const prof = NODE_DISC[node] ? proficiency(m, NODE_DISC[node]) : 1;
  return X * learnt * (0.75 + 0.5 * prof);
}
/** How much use his arm is (the anatomy: m.limbs from sim/physiology.js, else his wounds): 0..1. */
export function armOf(m, side = 'R') {
  if (m?.limbs) return clamp(m.limbs['arm' + side] ?? 1, 0, 1);
  return (m?.wounds?.['arm' + side] ?? 0) > 0 ? 0.55 : 1;
}
/** His legs (the same): 0..1. */
export function legsOf(m) {
  if (m?.limbs) return clamp(Math.min(m.limbs.legL ?? 1, m.limbs.legR ?? 1), 0, 1);
  return (m?.wounds?.legL ?? 0) > 0 || (m?.wounds?.legR ?? 0) > 0 || (m?.wounds?.legs ?? 0) > 0 ? 0.6 : 1;
}
/** His strength (1 a regular man of 80 kg): his weight, his fitness, his health, his arms as hurt. */
export function strengthOf(m, { grip = false } = {}) {
  // (his body as designed, sim/bodyDesign.js: its mass where nothing else says it, and what his muscle adds or lacks)
  const P = m?.body ? physOf(m.body) : null;
  const kg = m?.bodyKg ?? m?.mass ?? P?.mass ?? 80;
  const fit = 0.85 + 0.3 * clamp(Number.isFinite(m?.fitness) ? m.fitness : 0.5, 0, 1);
  const hp = 0.55 + 0.45 * clamp((m?.health ?? 100) / 100, 0, 1);
  const arm = grip ? armOf(m) : 0.7 + 0.3 * Math.min(armOf(m, 'L'), armOf(m, 'R'));
  return (m?.strength ?? 1) * (P?.muscleK ?? 1) * Math.pow(kg / 80, 0.67) * fit * hp * arm;
}

/** Facing unit [x, z] of a man (his yaw: +z at 0). */
const facing = (m) => [Math.sin(m?.yaw ?? 0), Math.cos(m?.yaw ?? 0)];
/** What his stance is now (for the base he stands on). */
function stanceOf(m, now) {
  const a = m.anim ?? '';
  if (m.crawling || /crouch|kneel/.test(a)) return 'crouch';
  const M = CLOSE[a] ?? MELEE[a];
  // (the arts: in the air on nothing; the hands on the floor: a tripod; the ginga, the horse stance)
  if (M?.art && (M.kind === 'stance' || (m.animUntil ?? -Infinity) > now)) {
    if (inAir(m, now)) return 'air';
    if (M.low) return 'low';
    if (a === 'ginga') return 'ginga';
    if (a === 'horseStance') return 'horse';
  }
  if (M && (M.oneLeg || M.limb === 'foot') && (m.animUntil ?? -Infinity) > now) return 'oneLeg';
  if (m.moving) return m.moveMode === 'run' || m.urgent || (m.speed ?? 0) > 2.5 ? 'run' : 'walk';
  if (/guard|clinch|Ready|fistsUp|block|slip/.test(a)) return 'guard';
  return 'stand';
}
/**
 * His centre of mass over the base of his stance: { off: [x, z] (m, world, from the middle of his
 * feet), base (m, the half-width) }. What moves it: the move he is making (into a punch or a throw
 * forward, a kick leaning back), how he moves (running, it is ahead of his feet), a push or a blow
 * that rocked him (m.ccLean, fading); his legs hurt narrow the base.
 */
export function comOf(m, now = 0) {
  const st = stanceOf(m, now);
  // (his build: wide hips, big feet and a low centre of mass keep him on his feet, sim/bodyDesign.js bodyPhysics)
  const base = STANCE[st] * (0.5 + 0.5 * legsOf(m)) * (m?.body ? physOf(m.body).stability : 1);
  const f = facing(m);
  let lean = 0;
  const a = m.anim ?? '';
  if ((m.animUntil ?? -Infinity) > now) {
    const M = CLOSE[a] ?? MELEE[a];
    if (M?.kind === 'strike') lean = M.limb === 'foot' ? -0.06 : 0.05;
    else if (M?.kind === 'throw' || M?.kind === 'grip' || M?.kind === 'disarm') lean = 0.08;
    else if (M?.kind === 'takedown') lean = M.rush ? 0.22 : 0.15; // (committed: his weight far over his front foot)
    else if (M?.kind === 'kick') lean = -0.07;
  }
  if (m.moving) lean += 0.035 * (m.speed ?? (st === 'run' ? 4 : 1.4));
  const L = m.ccLean ?? [0, 0];
  const k = m.ccLeanT != null ? Math.exp(-LEAN_FADE * Math.max(0, now - m.ccLeanT)) : 1;
  return { off: [f[0] * lean + L[0] * k, f[1] * lean + L[1] * k], base, stance: st };
}
/**
 * How well he keeps his feet against a move that takes him the way `dir` ([x, z] unit): 0 (his
 * centre of mass already past his base that way: he goes) … 1 (it is all on the other side). 0.5
 * square on his feet.
 */
export function balanceAgainst(m, dir, now = 0) {
  const { off, base } = comOf(m, now);
  const along = off[0] * dir[0] + off[1] * dir[1];
  return clamp((base - along) / (2 * Math.max(base, 1e-3)), 0, 1);
}
/** The way a move takes the other man: a throw pulls him in and over (towards att), the rest drive him back. */
export function moveDir(att, def, kind) {
  const dx = def.p[0] - att.p[0], dz = def.p[2] - att.p[2], l = Math.hypot(dx, dz) || 1;
  const away = [dx / l, dz / l];
  const M = CLOSE[kind] ?? MELEE[kind];
  return (M?.kind === 'throw' && (M.land ?? 0) > 0) || M?.pull ? [-away[0], -away[1]] : away;
}
/**
 * The chance att's move works on def now (0.03..0.97): the move's own (base) × how the two match
 * up: att's skill and strength against def's, def's balance against the way it takes him (a man
 * leaning into it, on one leg, rocked, goes easier), a weapon held hard by a strong grip.
 */
export function closeOdds(att, def, kind, o = {}) {
  const M = CLOSE[kind] ?? MELEE[kind];
  if (!M) return 0;
  const now = now0(o);
  const node = M.node ?? (M.kind === 'throw' ? 'throws' : null);
  const A = skillAt(att, node) * strengthOf(att) * (0.75 + 0.5 * balanceAgainst(att, facing(att), now));
  let D;
  if (M.kind === 'disarm') {
    // his grip on it (his weapon arm), his skill at keeping it; busy stabbing or aiming, his hand is out there to take
    const busy = (def.stabAt != null || def.ccAt != null || def.aiming) ? 0.7 : 1;
    D = skillAt(def, 'counters') * strengthOf(def, { grip: true }) * busy;
  } else if (M.kind === 'ground') {
    D = skillAt(def, 'escape') * strengthOf(def) * 0.8;
  } else {
    const bal = balanceAgainst(def, moveDir(att, def, kind), now);
    D = skillAt(def, 'counters') * strengthOf(def) * (0.4 + 1.2 * bal);
  }
  const base = M.base ?? (M.kind === 'throw' ? 0.7 : 0.8);
  return clamp(base * (2 * A) / (A + D), 0.03, 0.97);
}
/** The chance def's counter beats att's move (his skill and strength against the man's, his reaction). */
export function counterOdds(def, att, kind, o = {}) {
  const c = o.counter ?? COUNTER_OF[kind];
  if (!c) return 0;
  const now = now0(o);
  const D = skillAt(def, CLOSE[c].node) * strengthOf(def) * (0.7 + 0.6 * balanceAgainst(def, moveDir(att, def, kind), now));
  const M = CLOSE[kind] ?? MELEE[kind];
  const A = skillAt(att, M.node ?? 'throws') * strengthOf(att);
  return clamp(0.65 * (2 * D) / (A + D), 0.05, 0.92);
}

/* ---------------- what the AI picks ---------------- */
/**
 * Which move of these m makes on foe, d m away, now (o.now, o.rand; o.loose: a weapon lying within
 * reach of his feet): null to leave it to ai/melee.js pickMelee (the punches, the kicks, the clinch
 * and the throws). By the situation:
 *  - he is down: stomp on him, pin him, turn him over (pinned on his back);
 *  - he holds a knife or a pistol and m's hands are empty: take it (a wrist lock close in, a blow to
 *    the forearm a little further, a kick from further still); his pistol in its holster, close in:
 *    strip it;
 *  - he comes on fast: a push kick to keep him off; too close for a striker: push him off too;
 *  - a run-in's distance: a tackle; close and he is no thrower's man: a double-leg;
 *  - a weapon on the floor by m's feet with the man near it: kick it away.
 */
export function pickClose(m, foe, d, o = {}) {
  const now = now0(o), rand = o.rand ?? simRandom;
  if (!foe || foe.dead || isDown(m, now)) return null;
  const may = (k) => knows(m, k) && inCloseReach(k, d);
  if (isDown(foe, now)) {
    if (foe.thrown && foe.thrown.phase !== 'lying') return null; // (in the air, rolling: wait till he lies)
    if (foe.pinnedBy === m) return !foe.faceDown && may('turnOver') && rand() < 0.5 ? 'turnOver' : null;
    if (foe.pinnedBy) return null;
    const c = [];
    if (may('stomp')) c.push('stomp');
    if (may('pin')) c.push('pin');
    return c.length && rand() < 0.7 ? c[Math.floor(rand() * c.length)] : null;
  }
  if (o.loose && may('kickAway') && rand() < 0.8) return 'kickAway';
  const his = heldWeapon(foe), mine = heldWeapon(m);
  if (his && !mine) {
    const c = ['wristLock', 'forearmStrike', 'kickDisarm'].filter(may);
    if (c.length && rand() < 0.75) return c[Math.floor(rand() * c.length)];
  }
  if (!his && holstered(foe) && may('holsterStrip') && rand() < 0.3) return 'holsterStrip';
  // coming on fast: keep him off with the push kick
  const fv = foe.vel ?? (foe.moving ? [Math.sin(foe.yaw ?? 0) * (foe.speed ?? 3), 0, Math.cos(foe.yaw ?? 0) * (foe.speed ?? 3)] : null);
  if (fv && d > 0.1) {
    const closing = -((foe.p[0] - m.p[0]) * fv[0] + (foe.p[2] - m.p[2]) * fv[2]) / d;
    if (closing > 1.8 && may('pushKick') && rand() < 0.6) return 'pushKick';
  }
  if (!mine && may('tackle') && d > 1.25 && rand() < 0.3) return 'tackle';
  if (!mine && may('doubleLeg') && rand() < 0.12) return 'doubleLeg';
  if (d < 0.6 && may('pushKick') && rand() < 0.25) return 'pushKick';
  // the arts he has been taught (ai/martialArts.js: only a man with a tree of his own)
  if (artNodes(m)) {
    const busy = (foe.animUntil ?? -Infinity) > now ? foe.anim : null;
    return pickMartial(m, foe, d, { now, rand, judgement: o.judgement ?? experienceOf(m).judgement, foeDazed: (foe.meleeStunUntil ?? -Infinity) > now, foeGuard: (foe.guardUntil ?? -Infinity) > now && foe.guardKind === 'block', foeBusy: busy });
  }
  return null;
}
/** Is a man d m away within the reach of this move? */
export function inCloseReach(kind, d) {
  const r = CLOSE[kind]?.reach;
  return !!r && d >= r[0] && d <= r[1];
}
/**
 * Should m put up a counter to what foe is doing to him now (foe.ccKind landing at foe.ccAt, or
 * foe.meleeKind at foe.meleeAt: a throw, a kick)? The counter, or null. His reaction time (react,
 * x a regular's) and whether he has learnt it.
 */
export function counterFor(m, foe, now, rand = simRandom, react = 1) {
  if (!foe || isDown(m, now) || (m.ccCounterUntil ?? -Infinity) > now) return null;
  const at = foe.ccAt ?? foe.meleeAt, kind = foe.ccAt != null ? foe.ccKind : foe.meleeKind;
  if (at == null || (foe.ccOf ?? m) !== m) return null;
  // (of the counters that answer it, the first he has learnt)
  const c = (COUNTERS_OF[kind] ?? []).find((x) => knows(m, x));
  if (!c || at - now > COUNTER_WINDOW || at < now) return null;
  return rand() < 0.5 / react ? c : null;
}

/* ---------------- doing it ---------------- */
/** Start move kind for m now at foe: his clip, and when it lands (m.ccAt); a counter: up till its end. */
export function startClose(m, kind, now = 0, foe = null) {
  const M = CLOSE[kind];
  m.anim = kind;
  m.animT = now;
  m.animDur = M.dur;
  m.animUntil = now + M.dur;
  if (M.kind === 'counter') {
    m.ccCounter = kind;
    m.ccCounterUntil = now + M.dur;
    m.ccAt = null;
  } else if (M.kind === 'stance') {
    // (a stance kept: its clip loops; nothing lands)
    m.animDur = 0;
    m.animUntil = now;
    m.ccAt = null;
  } else if (M.kind === 'evade') {
    // the aú: off the line, sideways (one side, then the other), out of a blow's way while he wheels
    m.ccAt = null;
    m.ccEvadeFrom = now + M.evade[0];
    m.ccEvadeUntil = now + M.evade[1];
    const side = (m.ccSide = -(m.ccSide ?? 1));
    const y = m.yaw ?? 0;
    m.ccSlide = { v: [(Math.cos(y) * side * M.move) / M.dur, (-Math.sin(y) * side * M.move) / M.dur], until: now + M.dur };
  } else {
    m.ccKind = kind;
    m.ccAt = now + M.hit;
    m.ccOf = foe;
    m.meleeAt = null;
  }
  return m;
}
/** The counter def has up against kind now, or null. */
export function counterUp(def, kind, now) {
  return (def?.ccCounterUntil ?? -Infinity) >= now && CLOSE[def.ccCounter]?.against?.includes(kind) ? def.ccCounter : null;
}

/** What each counter does to the man whose move it beat. */
export const BACK = {
  ...MARTIAL_BACK,
  sprawl: { down: true, stun: 1.6, react: 'knockDown', dmg: 3, faceDown: true },
  hipBlock: { down: false, stun: 0.9, react: 'hitBody', dmg: 0 },
  catchKick: { down: true, stun: 1.8, react: 'knockDown', dmg: 4 },
  wristEscape: { down: false, stun: 0.5, react: 'hitBody', dmg: 0 },
  escape: { down: false, stun: 0.8, react: 'pushed', dmg: 0, free: true },
};
/**
 * A move of ai/melee.js (a throw, a kick) met by def's counter in time: the result that turns it
 * on att ({ hit: false, countered, back, why }), or null (it goes on as ai/melee.js has it).
 */
export function meleeCountered(att, def, kind, o = {}) {
  const now = now0(o), rand = o.rand ?? simRandom;
  // (wheeling out of the line: the aú)
  if (evading(def, now)) return { hit: false, kind, evaded: true, why: 'he wheeled out of it', drive: moveDir(att, def, kind) };
  const c = counterUp(def, kind, now);
  if (!c || rand() >= counterOdds(def, att, kind, { now, counter: c })) return null;
  return { hit: false, kind, countered: c, back: BACK[c], why: CLOSE[c].label, drive: moveDir(att, def, kind) };
}
/**
 * What move kind by att does to def, d m apart, now: { hit, kind, why, dmg, stun, down, react,
 * disarm ('knife' | 'pistol'), to ('hand' | 'floor' | 'fly'), push (m), drive ([x, z] the way he
 * goes), part / v (the anatomy's blow: the part it lands on, the speed), pin, turn, countered (the
 * counter that beat it), back ({ down, stun, react, dmg }: what the counter does to att), odds }.
 * o.now, o.rand; o.weapon: what def holds (heldWeapon(def) by default).
 */
export function resolveClose(att, def, kind, d, o = {}) {
  const M = CLOSE[kind] ?? MELEE[kind], now = now0(o), rand = o.rand ?? simRandom;
  const out = { hit: false, kind, why: '', dmg: 0, stun: 0, down: false, react: null, disarm: null, to: null, push: 0, drive: null, part: null, v: 0, pin: false, turn: false, countered: null, back: null, odds: 0 };
  if (!M || M.kind === 'counter' || M.kind === 'stance' || M.kind === 'evade') return out;
  const reach = CLOSE[kind] ? inCloseReach(kind, d) : !!M.reach && d >= M.reach[0] && d <= M.reach[1];
  if (!reach) return (out.why = 'out of reach'), out;
  const down = isDown(def, now);
  if (M.onDown && !down) return (out.why = 'he is on his feet'), out;
  if (!M.onDown && down && M.kind !== 'item') return (out.why = 'he is down'), out;
  if (M.onDown && def.thrown && def.thrown.phase !== 'lying') return (out.why = 'he is still going'), out;
  const dir = moveDir(att, def, kind);
  out.drive = dir;
  // a counter up in time: it may turn the move on him
  if (evading(def, now)) return (out.evaded = true), (out.why = 'he wheeled out of it'), whiffed(out, att, M, now, rand);
  const c = counterUp(def, kind, now);
  if (c && rand() < counterOdds(def, att, kind, { now, counter: c })) {
    out.countered = c;
    out.why = CLOSE[c].label;
    out.back = BACK[c];
    return out;
  }
  if (M.art) return resolveMartial(out, att, def, kind, M, dir, now, rand);
  if (M.kind === 'disarm') {
    const w = o.weapon !== undefined ? o.weapon : M.need === 'holstered' ? (holstered(def) ? 'pistol' : null) : heldWeapon(def);
    if (!w) return (out.why = M.need === 'holstered' ? 'no pistol in his holster' : 'nothing in his hand'), out;
    out.odds = closeOdds(att, def, kind, { now });
    if (rand() > out.odds) {
      out.why = 'he kept hold of it';
      // (the blow still lands on the arm)
      if (M.dmg && M.need !== 'holstered') Object.assign(out, { hit: true, dmg: M.dmg * 0.5, stun: M.stun * 0.5, react: 'hitBody', part: 'foreArmR', v: M.limb === 'foot' ? 7 : 5 });
      return out;
    }
    Object.assign(out, { hit: true, disarm: w, to: M.to, dmg: M.dmg ?? 0, stun: M.stun, react: CLOSE[kind].pair ? kind + '_d' : 'disarmed', part: M.dmg ? 'foreArmR' : null, v: M.limb === 'foot' ? 8 : M.dmg ? 6 : 0 });
    return out;
  }
  if (M.kind === 'item') return (out.hit = true), out; // (the floor's: sim/closeCombat.js kickLoose)
  out.odds = closeOdds(att, def, kind, { now });
  const ok = rand() <= out.odds;
  if (kind === 'pushKick') {
    // it lands (unless caught); how far it drives him by the two men's strength; off his balance already: he goes down
    const k = clamp(strengthOf(att) / Math.max(0.3, strengthOf(def)), 0.5, 1.6);
    const bal = balanceAgainst(def, dir, now);
    Object.assign(out, { hit: true, dmg: M.dmg, stun: M.stun, push: M.push * k * (ok ? 1 : 0.5), react: 'pushed', part: 'torso', v: 5 * k });
    if (ok && bal < 0.3) Object.assign(out, { down: true, stun: 2, react: 'knockDown' });
    return out;
  }
  if (kind === 'stomp') {
    // on a man down: he may roll from under it
    if (!ok) return (out.why = 'he rolled clear'), out;
    Object.assign(out, { hit: true, dmg: M.dmg, stun: M.stun, react: null, part: def.faceDown ? 'torso' : rand() < 0.25 ? 'head' : 'torso', v: 6.5 });
    return out;
  }
  if (M.kind === 'ground') {
    if (!ok) return (out.why = 'he squirmed free'), out;
    Object.assign(out, { hit: true, stun: M.hold, react: kind === 'turnOver' ? 'turnOver_d' : 'pin_d', pin: true, turn: kind === 'turnOver' });
    return out;
  }
  if (M.kind === 'takedown') {
    if (!ok) {
      out.why = 'he kept his feet';
      Object.assign(out, { hit: true, stun: 0.6, react: 'pushed', push: 0.5 });
      return out;
    }
    Object.assign(out, { hit: true, dmg: M.dmg, stun: M.stun, down: true, react: kind + '_d', push: M.drive });
    return out;
  }
  return out;
}

/** A miss by a move of the arts: open for a while; out of the air short of skill, he comes down badly. */
function whiffed(out, att, M, now, rand) {
  if (!M?.art || !M.open) return out;
  const fall = M.air ? clamp(0.45 - 0.3 * skillAt(att, M.node), 0.04, 0.4) : M.spin && !M.low ? clamp(0.2 - 0.15 * skillAt(att, M.node), 0.02, 0.15) : 0;
  out.whiff = { stun: M.open, down: fall > 0 && rand() < fall };
  return out;
}
/**
 * A strike, a kick or a sweep of the arts (ai/martialArts.js) by att on def: does it land (closeOdds:
 * skill, strength, his balance), is it blocked (his forearms up: most of it taken, no fall), how
 * hard (the foot's speed into the part: M.v, the anatomy's), does he go down (a man off balance,
 * on one leg or in the air goes; a sweep takes him by the balance he has left), how far it drives
 * him. A miss: res.whiff ({ stun, down }: open, or down out of the air).
 */
function resolveMartial(out, att, def, kind, M, dir, now, rand) {
  out.odds = closeOdds(att, def, kind, { now });
  const bal = balanceAgainst(def, dir, now), off = midMove(def, now);
  if (M.kind === 'sweep') {
    // the leg he stands on: sure against a man on one leg or in the air, hard against one square on a wide base
    const p = off ? 0.95 : clamp(out.odds * (1.5 - 1.4 * bal) * (STANCE.guard / Math.max(0.05, comOf(def, now).base)), 0.03, 0.95);
    out.odds = p;
    if (rand() > p) return (out.why = 'he kept his feet'), Object.assign(out, { hit: true, dmg: M.dmg * 0.5, stun: 0.2, react: 'hitBody', part: 'shinL', v: M.v * 0.6 }), whiffed(out, att, M, now, rand);
    return Object.assign(out, { hit: true, dmg: M.dmg, stun: M.stun, down: true, react: 'knockDown', push: 0.4, part: 'shinL', v: M.v });
  }
  if (rand() > out.odds) return (out.why = 'missed'), whiffed(out, att, M, now, rand);
  const k = clamp(strengthOf(att) / Math.max(0.3, strengthOf(def)), 0.6, 1.5);
  const part = M.zone === 'head' ? 'head' : M.zone === 'legs' ? 'shinL' : 'torso';
  const blocked = (def.guardUntil ?? -Infinity) > now && def.guardKind === 'block' && !off;
  if (blocked) return Object.assign(out, { hit: true, blocked: true, why: 'blocked', dmg: M.dmg * 0.35, stun: M.stun * 0.3, react: 'hitBody', part: 'foreArmL', v: M.v * 0.6, push: (M.push ?? 0) * 0.6 * k });
  const down = off || ((M.down ?? 0) > 0 && rand() < clamp(M.down * (1.5 - bal), 0, 0.95)) || ((M.push ?? 0) > 0 && bal < 0.3);
  return Object.assign(out, { hit: true, dmg: M.dmg, stun: down ? Math.max(M.stun, 2) : M.stun, down, react: down ? 'knockDown' : M.zone === 'head' ? 'hitHead' : 'hitBody', part, v: M.v * Math.sqrt(k), push: down ? 0.6 + (M.push ?? 0) : (M.push ?? 0) * k, hits: M.hits ?? null });
}

/**
 * The result of a close move on def (and, countered, on att): the state on the two men. Pure: the
 * world's part (the body flung, the injuries, the weapon on the floor) is sim/closeCombat.js
 * landClose's. Returns { taken: 'knife' | 'pistol' (into att's hand), drop: { kind, rounds } (onto
 * the floor) } or {}.
 */
export function applyClose(att, def, res, now = 0) {
  const out = {};
  if (res.countered && res.back) {
    hurtBy(att, res.back, now, def);
    if (res.back.faceDown) att.faceDown = true;
    if (res.back.free) {
      // out from under: the hold broken
      def.knockedUntil = Math.min(def.knockedUntil ?? now, now + 0.6);
      unpin(def);
    }
    return out;
  }
  // a miss that leaves him open (a spinning kick at nothing), or on the floor (out of the air, badly)
  if (res.whiff && att) {
    att.meleeStunUntil = Math.max(att.meleeStunUntil ?? 0, now + res.whiff.stun);
    if (res.whiff.down) hurtBy(att, { down: true, stun: 1.6, react: 'knockDown', dmg: 3 }, now, null);
  }
  if (!res.hit) return out;
  if (res.disarm) {
    const rounds = takeFrom(def, res.disarm);
    if (res.to === 'hand' && att) {
      giveTo(att, res.disarm, rounds);
      out.taken = res.disarm;
    } else out.drop = { kind: res.disarm, rounds };
  }
  if (res.pin) {
    def.thrown = null; // (lying where his flight left him: held there now; sim/flung.js lets the ragdoll go)
    def.pinnedBy = att;
    if (att) att.pinning = def;
    def.knockedUntil = Math.max(def.knockedUntil ?? now, now + res.stun);
    if (res.turn) def.faceDown = true;
    setAnim(def, res.react, now, CLOSE[res.kind].dur);
    def.landAt = null;
    return out;
  }
  hurtBy(def, res, now, att);
  if (res.push && res.drive && !res.down) {
    def.p = [def.p[0] + res.drive[0] * res.push, def.p[1], def.p[2] + res.drive[1] * res.push];
    // rocked back: his centre of mass pushed off over his heels
    def.ccLean = [res.drive[0] * 0.12, res.drive[1] * 0.12];
    def.ccLeanT = now;
  }
  return out;
}
/** Down, dazed, his reaction clip (a pure stand-in for the sim's body: where he lands). */
function hurtBy(m, r, now, by) {
  if (!m) return;
  if (r.dmg) m.health = (m.health ?? 100) - r.dmg;
  if ((m.health ?? 100) <= 0) m.dead = true;
  m.meleeStunUntil = Math.max(m.meleeStunUntil ?? 0, now + (r.stun ?? 0));
  m.lastHitT = now;
  m.ccAt = null;
  m.meleeAt = null;
  if (m.pinning && r.down) unpin(m.pinning);
  if (m.clinchedBy && r.down) m.clinchedBy = m.clinchedBy.clinchedBy = null;
  const R = r.react;
  if (R) {
    const dur = CLOSE[R.replace(/_d$/, '')]?.dur ?? REACT[R]?.dur ?? CLOSE_REACT[R]?.dur ?? 0.6;
    setAnim(m, R, now, dur);
  }
  if (r.down) {
    m.knockedUntil = Math.max(m.knockedUntil ?? now, now + Math.max(r.stun ?? 2, (m.animDur ?? 1) + 0.6));
    m.gettingUp = false;
    if (by && r.drive && r.push) m.landAt = [m.p[0] + r.drive[0] * Math.min(r.push, 1.2), m.p[1], m.p[2] + r.drive[1] * Math.min(r.push, 1.2)];
    else m.landAt = m.p.slice();
  }
  if (!m.squad) m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + (r.down ? (m.knockedUntil ?? now) - now : r.stun ?? 0));
}
function setAnim(m, R, now, dur) {
  m.anim = R;
  m.animT = now;
  m.animDur = dur;
  m.animUntil = now + dur;
  m.path = null;
}
/** The pin let go (he got out, or the man on him was hit off). */
export function unpin(def) {
  const by = def?.pinnedBy;
  if (by && by.pinning === def) by.pinning = null;
  if (def) def.pinnedBy = null;
}
/** The weapon out of his hand (or holster): his rounds left in it (a pistol's). */
export function takeFrom(m, kind) {
  let rounds = 0;
  m.ccAimUntil = null;
  if (m.ccHeld !== undefined && m.ccHeld === kind) {
    rounds = m.ccRounds ?? (kind === 'pistol' ? 15 : 0);
    m.ccHeld = null;
  } else if (m.ccHolster && kind === 'pistol') {
    rounds = m.ccRounds ?? 15;
    m.ccHolster = false;
  } else if (kind === 'knife') {
    m.noKnife = true;
    m.knifeTarget = null;
    m.stabAt = null;
    m.weapon = 'fists';
  } else if (m.weapon === 'rifle' && m.primary === 'pistol') {
    rounds = m.mag ?? 0;
    m.mag = m.mags = 0;
    m.dry = true;
    m.weapon = 'fists';
  } else {
    rounds = m.secMag ?? 0;
    m.secMag = m.secMags = 0;
    m.secondary = false;
    m.pistolGone = true;
    if (m.weapon === 'secondary') m.weapon = (m.mag ?? 0) + (m.mags ?? 0) > 0 ? 'rifle' : 'fists';
  }
  return rounds;
}
/** The weapon taken into his hand (a man of the AI: his knife again, or a pistol as his sidearm). */
export function giveTo(m, kind, rounds = 0) {
  m.ccTook = true;
  if (m.ccHeld !== undefined) {
    m.ccHeld = kind;
    m.ccRounds = rounds;
    return;
  }
  if (kind === 'knife') {
    m.noKnife = false;
    m.blade = null;
    m.weapon = 'knife';
  } else {
    m.secArms = 'pistol';
    m.secondary = true;
    m.secMag = rounds;
    m.secMags = 0;
    m.pistolGone = false;
    m.weapon = 'secondary';
    m.dry = false;
  }
}
/** Each step: a man pinned stays down while the man on him holds him (and is on him). */
export function stepPin(m, now) {
  const by = m.pinnedBy;
  if (!by) return;
  const d = Math.hypot(by.p[0] - m.p[0], by.p[2] - m.p[2]);
  if (by.dead || isDown(by, now) || d > 1.6 || by.pinning !== m) return unpin(m);
  if ((m.knockedUntil ?? -Infinity) <= now + 0.05) {
    unpin(m);
    m.faceDown = false;
    return;
  }
  // (his clip once the pin or the turn-over is done: held on his back, or face down an arm behind him)
  if ((m.animUntil ?? -Infinity) <= now && m.anim !== 'pinned' && m.anim !== 'pinnedFront') {
    m.anim = m.faceDown ? 'pinnedFront' : 'pinned';
    m.animT = now;
    m.animDur = 0;
  }
}
/** A man wheeling off the line (the aú: m.ccSlide): moved on by dt; floor(x, z) → y (or null). */
export function stepSlide(m, dt, now, floor = null) {
  const S = m.ccSlide;
  if (!S) return false;
  if (now >= S.until || m.dead || isDown(m, now)) return (m.ccSlide = null), false;
  const x = m.p[0] + S.v[0] * dt, z = m.p[2] + S.v[1] * dt;
  m.p = [x, floor?.(x, z) ?? m.p[1], z];
  return true;
}
/** The player's moves for Shift+G (a disarm), V / Shift+V (kicks), B / Shift+B (throws, takedowns), d m from the man, his state. */
export function playerClose(what, d, foe, now = 0, o = {}) {
  const down = isDown(foe, now);
  if (what === 'disarm') {
    if (!heldWeapon(foe) && holstered(foe) && d <= CLOSE.holsterStrip.reach[1]) return 'holsterStrip';
    return d <= CLOSE.wristLock.reach[1] ? 'wristLock' : d <= CLOSE.forearmStrike.reach[1] ? 'forearmStrike' : 'kickDisarm';
  }
  if (what === 'kick') return down ? 'stomp' : null; // (on his feet: ai/melee.js playerMove's)
  if (what === 'pushKick') return o.loose && (!foe || d > 1.5) ? 'kickAway' : 'pushKick';
  if (what === 'throw') return down ? (foe.pinnedBy && !foe.faceDown ? 'turnOver' : 'pin') : null;
  if (what === 'takedown') return d > CLOSE.doubleLeg.reach[1] ? 'tackle' : 'doubleLeg';
  return null;
}
/** The counter to what is coming at you, if a key answers it in time (G: a disarm, V: a kick, B: a throw or a takedown, any: the escape). */
export function playerCounter(key, foe, now) {
  const at = foe?.ccAt ?? foe?.meleeAt, kind = foe?.ccAt != null ? foe.ccKind : foe?.meleeKind;
  if (at == null || at - now > COUNTER_WINDOW || at < now) return null;
  const ok = { G: ['wristEscape', 'tanSao', 'escape'], V: ['catchKick', 'esquiva', 'escape'], B: ['sprawl', 'hipBlock', 'escape'] }[key] ?? [];
  return (COUNTERS_OF[kind] ?? []).find((c) => ok.includes(c)) ?? null;
}
