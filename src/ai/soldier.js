/**
 * One soldier's fighting: how good he is, what he carries, and what he does with it.
 * Pure logic (no three.js), used by the squad AI (ai/squad.js) for every member.
 *
 *  - Expertise (m.skill): recruit, regular, veteran, elite. It sets how far his rounds
 *    scatter (worse when he is moving, wounded in an arm, or the target is far) and how
 *    fast he reloads and switches weapons.
 *  - Ammunition is limited, for everyone (the player too, player/walk.js): rounds in the
 *    magazine and spare magazines (the gunner a belt). Empty: he reloads (the animation,
 *    faster for a veteran); no magazines left: he switches to the compact secondary; that
 *    empty too: the knife. "Last magazine" and "out of ammo" go on the radio.
 *  - Body armour (m.armour, plates; m.helmet): see sim/wounds.js armourStops().
 *  - The knife: an enemy within reach (close combat), he puts the rifle away and draws the
 *    knife (an animation each way), closes in and stabs; it lands at STAB_HIT into the
 *    clip. When the enemy is no longer close he puts the knife away and takes the rifle.
 *  - Casualties: a man badly hit (weak, or bleeding hard) is called in by the nearest man
 *    of his team ("Rifleman two is hit bad, need a medic"), or by himself if he is alone.
 *  - Under heavy fire from one side (several enemies close together over there, or men
 *    being hit), someone throws a grenade that way and shouts it ("Frag out!").
 */
import { FOCUS } from '../sim/focus.js';
import { canTakedown } from './takedown.js';
import { knows } from './skills.js';
import { PIPE, pipeTimes, prefersBlowpipe } from './blowpipe.js';
import { XBOW, xbowCycle } from './crossbow.js';
import { BOW, bowTimes } from './archery.js';
import { rideSpread } from './riding.js';
import { recoilSpec } from './recoil.js';
import { EXPERIENCE, nerveOf } from './experience.js';
import { applyKit, PRIMARY, SIDEARM } from './loadout.js';
import { HAND_WEAPONS } from './agentKit.js';
import { gearLoadout, onGearRetune } from './gearRigs.js';
import { FIGHT_D, pickMelee, startMelee, resolveMelee, applyMelee, defendAgainst } from './melee.js';
import { CLOSE as CLOSE_MOVES, pickClose, startClose, resolveClose, applyClose, counterFor, meleeCountered, giveTo, isDown } from './closeCombat.js';
import { midMove, idleStance } from './martialArts.js';
import { reloadPlan, phasesCrossed } from './weaponState.js';
import { swayState, sniperReady, afterShot, heartRateOf, stanceOf, holdMaxOf } from './sway.js';
import { simRandom } from '../sim/rng.js';

/** Expertise: scatter (x a regular's), reload and weapon-switch time (x), reaction (x). */
// (control: how long he takes to bring the muzzle back down after a round, x a regular's: ai/recoil.js)
// (nerve: how readily he flinches into a roll under fire, x a regular's; melee: his hand-to-hand
// (damage x, ai/melee.js); judgement: how well he picks his move in a fight, 0..1)
// (one table for all of experience's effects: ai/experience.js; this is it, under its old name)
export const SKILL = EXPERIENCE;
/** What the experience level does (the editor's and the rig's tooltip). */
export const SKILL_INFO = 'Experience (recruit, regular, veteran, elite) sets: how far his rounds scatter (aim), how fast he pulls the muzzle back down after a round (recoil control, ai/recoil.js), how quickly he reacts (and blocks or slips a blow), how fast he reloads, switches weapons and picks things up, how readily he flinches into a roll under fire (nerve), and how hard and how well he fights hand-to-hand.';
export const SKILLS = Object.keys(SKILL);

/**
 * What each carries: magazine size and spare magazines, the AI's burst, its reload (x the magazine change); the weapon's
 * name in sim/wounds.js WEAPONS (kind). The numbers its rig's loadout.* (WP-LOADOUT, FEAT-200 a: firearms.rig.json;
 * ai/gearRigs.js gearLoadout): size its magRounds, mags, burst, reload; the same objects set again on the Rig's edit.
 */
export const ARMS = {
  rifle: { kind: 'rifle' },
  mg: { kind: 'mg' }, // the gunner's belt
  // the loadout's compact 9 mm carbine across his back (its rig firearms#secondary; its round and wound 'secondary', WP-SIDEARM)
  secondary: { kind: 'secondary' },
  // a pump shotgun: 7 shells in the tube, loaded one at a time (reload: x the magazine change)
  shotgun: { kind: 'shotgun' },
  pistol: { kind: 'pistol' },
  // (from a loadout, ai/loadout.js: a short 5.56 carbine as the primary, its own round from its short barrel, firearms#carbine,
  // a rifle round's wound and recoil; a scoped 7.62 marksman rifle, single shots)
  carbine: { kind: 'carbine' },
  marksman: { kind: 'marksman' },
};
const fillArms = (k) => {
  const A = ARMS[k], L = gearLoadout(k);
  Object.assign(A, { size: L.magRounds ?? 0, mags: L.mags ?? 0, burst: L.burst ?? 1 });
  if (L.reload != null) A.reload = L.reload;
  else delete A.reload;
};
for (const k of Object.keys(ARMS)) fillArms(k), onGearRetune(k, () => fillArms(k));

// Base times (s) of the animations (operator/rig.js), scaled by the expertise
// (operator/rig.js: RELOAD_TIME, SWITCH_TIME, STAB_HIT, THROW_FLASH_RELEASE)
// (toPistol: the long gun slung, the sidearm pistol drawn from its holster: operator/rig.js SWITCH_TIME.pistol)
export const TIMES = { reload: 2.8, toKnife: 1.6, toRifle: 1.8, toSecondary: 2.0, toPistol: 1.7, stab: 0.7, stabHit: 0.36, flash: 1.6, flashRelease: 1.0 };
export const KNIFE_REACH = 1.6; // m: he stabs from here
export const SHARD_REACH = 0.9; // m: with a shard of glass for a blade (sim/glassHurt.js SHARD_BLADE.reach)
export const SWORD_REACH = 2.0; // m: he cuts from here (a blade beyond his arms)
const SWORD_ENGAGE = 12; // m: an enemy this close, he goes for him with the sword
export const SWORD_TIMES = { cut: 0.75, cutHit: 0.4, thrust: 0.65, thrustHit: 0.35 };
const CLOSE = 2.0; // m: an enemy this close (in arm's reach and a step): the knife
const CLEAR = 4.5; // m: no one this close any more: back to the rifle

/**
 * Kit a member out once: expertise, weapon, ammunition, armour. With a loadout (m.kit, ai/loadout.js:
 * the scene's per-man list) his weapons, magazines, grenades, armour and load come from it (and with
 * them his pace, carry and landings: applyKit); without one, the old defaults by role.
 */
export function kit(m) {
  if (m.kitted) return;
  m.kitted = true;
  m.skill = SKILL[m.skill] ? m.skill : 'regular';
  const given = m.kit != null;
  if (!given) m.armour ??= false;
  applyKit(m);
  const K = m.kit;
  if (given && m.loadout === undefined) m.loadout = PRIMARY[K.primary].loadout;
  // (unarmed: no weapon at all, he fights hand-to-hand: ai/melee.js)
  m.weapon = m.loadout === 'torch' ? 'torch' : m.loadout === 'unarmed' ? 'fists' : 'rifle';
  // his primary: the gunner's MG, else what his loadout says (a shotgun, a pistol), else a rifle
  m.primary = given ? PRIMARY[K.primary].arms ?? 'rifle' : m.squad === 'MG' ? 'mg' : m.loadout === 'shotgun' || m.loadout === 'pistol' ? m.loadout : 'rifle';
  const A = ARMS[m.primary];
  m.mag ??= A.size;
  m.mags ??= given ? K.mags : A.mags;
  // the sidearm: the compact carbine across his back (always, without a loadout), a pistol, or none
  const S = given ? SIDEARM[K.sidearm] ?? SIDEARM.carbine : SIDEARM.carbine;
  m.secArms = S.arms ?? 'secondary';
  if (!S.arms) m.secondary = false;
  const SA = ARMS[m.secArms];
  m.secMag ??= S.arms ? SA.size : 0;
  m.secMags ??= S.arms ? (given ? K.sideMags : SA.mags) : 0;
  if (m.loadout === 'unarmed') m.mag = m.mags = m.secMag = m.secMags = 0;
}

export const skillOf = (m) => SKILL[m.skill] ?? SKILL.regular;

/**
 * The recoil of the weapon in his hands (ai/recoil.js): its kind (rifle, the gunner's MG, the
 * compact 9 mm secondary: ai/recoil.js GUNS carbine), m.recoil (the override factor, 1 = physical), m.fireMode (single, burst, auto).
 */
export function recoilOf(m) {
  const wk = weaponKind(m);
  const kind = wk === 'secondary' ? 'carbine' : ['mg', 'shotgun', 'pistol', 'marksman'].includes(wk) ? wk : 'rifle';
  const key = `${kind}|${m.recoil ?? 1}|${m.fireMode ?? ''}`;
  if (m.recoilSpec?.key !== key) m.recoilSpec = { ...recoilSpec(kind, { recoil: m.recoil, mode: m.fireMode }), key };
  return m.recoilSpec;
}

/** Total rounds he has left (magazine + spares, primary and secondary). */
export function roundsLeft(m) {
  const A = ARMS[m.primary ?? 'rifle'];
  return (m.mag ?? 0) + (m.mags ?? 0) * A.size + (m.secMag ?? 0) + (m.secMags ?? 0) * ARMS[m.secArms ?? 'secondary'].size;
}

/**
 * Where a round from m at target T goes: scattered by expertise, range, his moving, an arm
 * wound and the weapon (the secondary is less accurate at range).
 */
export function aimPoint(m, T, rand = simRandom) {
  const d = Math.hypot(T[0] - m.p[0], T[2] - m.p[2]);
  let s = 0.012 * skillOf(m).aim * d; // ~0.12 m at 10 m for a regular
  if (m.moving) s *= 1.8;
  if (m.onBike) s *= rideSpread(m, m.onBike); // one-handed from a moving bike (ai/riding.js)
  if (m.wounds?.armL || m.wounds?.armR) s *= 2;
  if (m.focused) s *= FOCUS.aim; // hyper-focus (sim/focus.js): the shot placed
  if (m.gasK > 1) s *= m.gasK; // tear gas: eyes streaming (sim/gas.js)
  if (m.painK > 1) s *= m.painK; // pain and shock (sim/physiology.js)
  if (m.weapon === 'secondary') s *= 1 + d / 25;
  if (m.squad === 'MG') s *= 1.3; // bursts from the bipod: a cone, not a point
  // buckshot: a pattern that opens ~2.5 cm a metre (where its centre goes); a pistol at range
  const wk = weaponKind(m);
  if (wk === 'shotgun') s = Math.max(s, 0.025 * d) + 0.01 * d;
  else if (wk === 'pistol') s *= 1 + d / 20;
  else if (wk === 'marksman') s *= 0.55; // (scoped, single aimed shots)
  // the muzzle still climbing from the rounds before (ai/recoil.js: a burst, a long string): wider, and high
  const c = m.climb ?? 0;
  s += 0.6 * c * d;
  const g = () => (rand() + rand() + rand() - 1.5) * 1.15; // ~gaussian
  // a marksman on the scope (ai/sway.js): where his reticle is when the round goes (mrad: 1 is 10 cm at 100 m), across and up
  let sx = 0, sy = 0;
  if (m.sway && wk === 'marksman') {
    sx = m.sway.x * 1e-3 * d;
    sy = m.sway.y * 1e-3 * d;
  }
  const ux = d > 1e-6 ? (T[0] - m.p[0]) / d : 1, uz = d > 1e-6 ? (T[2] - m.p[2]) / d : 0;
  return [T[0] + g() * s - uz * sx, T[1] + 0.9 + g() * s * 0.8 + 0.5 * c * d + sy, T[2] + g() * s + ux * sx];
}

/**
 * A marksman behind his scope (the Sniper agent: ai/skills.js marksman; the same sway as yours,
 * ai/sway.js): each step on target, the reticle's wander by his heart, stance, fatigue and
 * experience; he holds his breath and takes the shot at a steady moment (true), or not yet. Any
 * other weapon, or one without the skill or the scope: true (he fires as always).
 */
export function sniperTrigger(m, dt, o = {}) {
  if (weaponKind(m) !== 'marksman' || m.weapon === 'secondary') return true;
  if (m.skills && !knows(m, 'sniperScope')) return true;
  if (m.kit?.attach && m.kit.attach.optic !== 'scope') return true;
  m.sway ??= swayState({ holdMax: holdMaxOf(m.skill, m.fitness) });
  const bipod = !!m.kit?.attach?.bipod;
  const ctx = { hr: heartRateOf({ ...m, now: o.now }), stance: stanceOf({ prone: !!m.crawling, crouch: !m.crawling, rested: !!m.rested, bipod }), fatigue: 1 - (m.stamina ?? 1), aimK: skillOf(m).aim };
  return sniperReady(m.sway, dt, ctx, { threshold: o.threshold ?? 0.9 * skillOf(m).aim, maxWait: o.maxWait ?? 9 });
}
/** His shot gone: he breathes out (ai/sway.js afterShot). */
export function sniperFired(m) {
  if (m.sway) afterShot(m.sway);
}

/** The weapon in his hands and its magazine. */
function current(m) {
  if (m.weapon === 'secondary') return { A: ARMS[m.secArms ?? 'secondary'], mag: 'secMag', mags: 'secMags' };
  return { A: ARMS[m.primary ?? 'rifle'], mag: 'mag', mags: 'mags' };
}

/** Can he fire a round now? (a round in the magazine, the gun in his hands) */
export function canShoot(m) {
  // (swimming: the weapon slung on his back, ai/swim.js)
  if (m.weapon === 'knife' || m.weapon === 'torch' || m.weapon === 'fists' || m.switching || m.swimming) return false;
  return m[current(m).mag] > 0;
}

/** A round fired: one less in the magazine. Empty: reload / switch (handled by manage()). */
export function spend(m) {
  const c = current(m);
  m[c.mag] = Math.max(0, m[c.mag] - 1);
}

/** The weapon kind for sim/wounds.js. */
export const weaponKind = (m) => (m.weapon === 'secondary' ? ARMS[m.secArms ?? 'secondary'].kind : m.weapon === 'knife' ? 'knife' : m.weapon === 'fists' ? 'fist' : ARMS[m.primary ?? 'rifle'].kind);

/**
 * Each step for each member (not busy with another one-shot animation): reloading, running
 * dry, switching, the knife. sq is the SquadAI (setAnim, say, time, host). Returns true while
 * this took his hands (the caller then does not shoot or move him).
 */
export function manage(sq, m, dt, enemies) {
  const t = sq.time;
  const K = skillOf(m);
  // a switch or a reload under way
  if (m.switching) {
    if (t < m.switching.until) return true;
    m.weapon = m.switching.to;
    m.switching = null;
  }
  if (m.reloadUntil) {
    // its phases (ai/weaponState.js, the same as yours): the empty magazine out (it drops and lies
    // there: host.magDrop, sim/brass.js), a new one from the pouch, in, the bolt worked
    const R = m.reloadPlan;
    if (R) {
      for (const p of phasesCrossed(R.plan, R.at, t - R.start)) if (p.name === 'release') sq.host.magDrop?.(m, R.gun, 0);
      R.at = t - R.start;
    }
    if (t < m.reloadUntil) return true;
    const c = current(m);
    m[c.mag] = c.A.size;
    m.reloadUntil = 0;
    m.reloadPlan = null;
  }
  if (m.weapon === 'torch') return false;
  // a sword (a knight, a samurai: ai/loadout.js PRIMARY .sword): he goes in with it
  if (PRIMARY[m.kit?.primary]?.sword && !m.crawling) {
    let foe = null, fd = Infinity;
    for (const h of enemies) {
      if (h.dead) continue;
      const d = Math.hypot(h.p[0] - m.p[0], h.p[2] - m.p[2]);
      if (Math.abs((h.p[1] ?? 0) - m.p[1]) < 1.5 && d < fd) (fd = d), (foe = h);
    }
    if (foe && fd < SWORD_ENGAGE && (knows(m, 'cut') || knows(m, 'thrust'))) {
      m.weapon = 'sword';
      return swordFight(sq, m, foe, fd, dt);
    }
  }
  // close combat: the nearest enemy within reach
  let near = null, nd = Infinity;
  for (const h of enemies) {
    if (h.dead) continue;
    const d = Math.hypot(h.p[0] - m.p[0], h.p[2] - m.p[2]);
    if (Math.abs((h.p[1] ?? 0) - m.p[1]) < 1.5 && d < nd) (nd = d), (near = h);
  }
  // no weapon (unarmed, or dry with the knife gone): fists, feet and throws (ai/melee.js)
  if (m.weapon !== 'fists' && m.noKnife && m.dry && near && nd < CLEAR) m.weapon = 'fists';
  if (m.weapon === 'fists') return near && nd < HAND_RANGE ? handFight(sq, m, near, nd, dt) : false;
  // up close behind one who has not noticed him: the takedown (ai/takedown.js), quiet
  if (m.takedownAt != null) {
    if (t >= m.takedownAt) {
      const h = m.takedownOf;
      m.takedownAt = m.takedownOf = null;
      if (h && canTakedown(m, h)) sq.host.takedown?.(m, h);
    }
    return true;
  }
  if (near && canTakedown(m, near)) {
    m.takedownAt = t + 0.45;
    m.takedownOf = near;
    sq.face(m, near.p, 1, 10);
    sq.setAnim(m, 'stab', 0.8);
    return true;
  }
  if (near && nd < CLOSE && m.weapon !== 'knife' && !m.crawling && !(m.wounds?.armR) && knows(m, 'knife')) {
    switchTo(sq, m, 'knife');
    return true;
  }
  if (m.weapon === 'knife') {
    if (near && nd < CLEAR) {
      m.knifeTarget = near;
      return knifeFight(sq, m, near, nd, dt);
    }
    m.knifeTarget = null;
    const back = m.mag > 0 || m.mags > 0 ? 'rifle' : m.secMag > 0 || m.secMags > 0 ? 'secondary' : null;
    if (back) {
      switchTo(sq, m, back);
      return true;
    }
    return false;
  }
  // magazine empty: reload, or the secondary, or the knife
  const c = current(m);
  if (m[c.mag] <= 0) {
    if (m[c.mags] > 0) {
      m[c.mags]--;
      // (the plan of the reload: ai/weaponState.js reloadPlan, the gun's time × his experience; the
      // same base times as always: TIMES.reload × the shotgun's, the pistol's, the gunner's belt)
      const gun = c.A === ARMS.mg ? 'mg' : c.A.kind;
      const plan = reloadPlan(gun, { empty: true, skillK: K.reload });
      const dur = plan.total;
      m.reloadPlan = { plan, start: t, at: -1e-9, gun };
      m.reloadUntil = t + dur;
      sq.setAnim(m, 'reload', dur);
      m.signal = { text: 'RELOADING', until: t + Math.min(2, dur) };
      if (m[c.mags] === 0 && m.weapon !== 'secondary') sq.say(m, `${sq.unit}, ${sq.name(m)}, last magazine`, 'intel');
      return true;
    }
    if (m.weapon !== 'secondary' && (m.secMag > 0 || m.secMags > 0)) {
      switchTo(sq, m, 'secondary');
      sq.say(m, `${sq.unit}, ${sq.name(m)}, out of rifle ammo, on my secondary`, 'intel');
      return true;
    }
    if (!m.dry) {
      m.dry = true;
      sq.say(m, `${sq.unit}, ${sq.name(m)}, out of ammo`, 'intel');
    }
  }
  return false;
}

/** Put the weapon in his hands away and take another (animations from operator/rig.js). */
export function switchTo(sq, m, to) {
  if (m.weapon === to || m.switching) return;
  const K = skillOf(m);
  // (his sidearm a pistol: from the holster on his thigh, the long gun slung first; the rig's drawPistol)
  const pistol = to === 'secondary' && m.secArms === 'pistol';
  const dur = (to === 'knife' ? TIMES.toKnife : pistol ? TIMES.toPistol : to === 'secondary' ? TIMES.toSecondary : TIMES.toRifle) * K.reload;
  m.switching = { to, from: m.weapon, until: sq.time + dur };
  m.reloadUntil = 0;
  sq.setAnim(m, to === 'knife' ? 'drawKnife' : pistol ? 'drawPistol' : to === 'secondary' ? 'drawSecondary' : m.weapon === 'knife' ? 'sheathKnife' : 'drawRifle', dur);
}

/** An unarmed man takes on an enemy within this (m). */
export const HAND_RANGE = 9;
/**
 * Hand-to-hand (ai/melee.js): close in to fighting distance, then strikes, the clinch and throws
 * picked by the distance and the state of his man; a move lands at its time if he is still in
 * reach (host.melee(m, h, result), else applied to h itself); he blocks or slips what comes his way.
 */
function handFight(sq, m, h, d, dt) {
  const t = sq.time;
  sq.face(m, h.p, dt, 8);
  // a close move of his landing (ai/closeCombat.js: a disarm, a push kick, a stomp, a takedown, a pin)
  if (m.ccAt != null) {
    if (t >= m.ccAt) {
      const kind = m.ccKind;
      m.ccAt = null;
      const dd = Math.hypot(h.p[0] - m.p[0], h.p[2] - m.p[2]);
      if (kind === 'kickAway') {
        const it = sq.host.looseNear?.(m, 1.2);
        if (it) sq.host.kickLoose?.(m, it, [Math.sin(m.yaw ?? 0), Math.cos(m.yaw ?? 0)]);
      } else {
        const R = CLOSE_MOVES[kind].reach;
        const res = resolveClose(m, h, kind, dd > R[1] + 0.25 ? dd : Math.max(R[0], Math.min(dd, R[1] - 0.01)), { now: t });
        res.dmg *= skillOf(m).melee;
        m.lastMelee = res;
        if (sq.host.close) sq.host.close(m, h, res);
        else applyClose(m, h, res, t);
      }
    } else if (CLOSE_MOVES[m.ccKind]?.rush && d > 0.7) {
      // (the run-in of a tackle)
      m.path = [[h.p[0], m.p[1], h.p[2]]];
      m.pathI = 0;
      m.moveMode = 'run';
      return false;
    }
    return true;
  }
  if (m.meleeAt != null) {
    if (t >= m.meleeAt) {
      const kind = m.meleeKind;
      m.meleeAt = null;
      const dd = Math.hypot(h.p[0] - m.p[0], h.p[2] - m.p[2]);
      // (met by his counter in time: a throw blocked at the hip, a kick caught: ai/closeCombat.js)
      const ctr = meleeCountered(m, h, kind, { now: t });
      if (ctr) {
        if (sq.host.close) sq.host.close(m, h, ctr);
        else applyClose(m, h, ctr, t);
        return true;
      }
      const res = resolveMelee(m, h, kind, dd, { now: t });
      res.dmg *= skillOf(m).melee; // (an old hand hits harder)
      // (a man caught in the middle of a spinning kick, in the air or on one leg, goes down: ai/martialArts.js)
      if (res.hit && !res.down && !res.blocked && midMove(h, t)) Object.assign(res, { down: true, react: 'knockDown', stun: Math.max(res.stun, 2) });
      m.lastMelee = res;
      if (res.hit) {
        if (sq.host.melee) sq.host.melee(m, h, res);
        else applyMelee(h, res, t, m);
      }
    }
    return true;
  }
  if (sq.busy(m)) return true;
  // what is coming his way: a counter to it (ai/closeCombat.js), a block or a slip
  const ctr = counterFor(m, h, t, simRandom, skillOf(m).react);
  if (ctr) {
    startClose(m, ctr, t, h);
    return true;
  }
  const def = defendAgainst(m, h, t, simRandom, skillOf(m).react);
  if (def) {
    startMelee(m, def, t);
    return true;
  }
  if (d > 1.45) {
    // close in to fighting distance, fast
    const ux = (h.p[0] - m.p[0]) / d, uz = (h.p[2] - m.p[2]) / d;
    m.path = [[h.p[0] - ux * FIGHT_D, m.p[1], h.p[2] - uz * FIGHT_D]];
    m.pathI = 0;
    m.moveMode = 'run';
    m.then = null;
    m.clinchedBy = null;
    return false; // the squad's move() takes him there
  }
  m.path = null;
  // a weapon on the floor by him, his man down or not on him: it is his (ai/closeCombat.js giveTo)
  const it = sq.host.looseNear?.(m, 0.8);
  if (it && it.rest && sq.host.takeLoose && (isDown(h, t) || d > 1.2)) {
    const got = sq.host.takeLoose(m, it);
    if (got) {
      giveTo(m, got.kind, got.rounds);
      sq.setAnim(m, 'pickupOne', 1.0 * skillOf(m).reload);
      return true;
    }
  }
  m.meleeCd = (m.meleeCd ?? 0) - dt;
  if (m.meleeCd <= 0) {
    // what the situation calls for beyond the blow (ai/closeCombat.js: take his weapon, a stomp or a pin on a man
    // down, a push kick to keep him off, a tackle), else the strikes, the clinch and the throws (ai/melee.js)
    const c = pickClose(m, h, d, { now: t, loose: !!sq.host.looseNear?.(m, 0.9) });
    if (c) {
      startClose(m, c, t, h);
      m.meleeCd = 0.25 * skillOf(m).react;
      return true;
    }
    // (judgement: a poorer fighter now and then throws whatever reaches, not the right move)
    const k = pickMelee(m, h, d, { now: t, judgement: skillOf(m).judgement });
    if (k) {
      startMelee(m, k, t);
      m.meleeCd = 0.2 * skillOf(m).react;
      return true;
    }
  }
  if (!sq.busy(m)) sq.setAnim(m, idleStance(m)); // (the ginga, the horse stance of a man taught them: ai/martialArts.js)
  return true;
}

/**
 * An archer's shot at h on the bow's clips (FEAT-216, WP-BOW3; the times from the bow's rig file, ai/archery.js): the bow
 * off his back first when it is not in his hand (bowTake), then the shot (bowDraw: nock, draw, hold, loose, recover); the
 * arrow leaves at the loose (sq.host.loose, from the string's nock: m.loosedAt the loose's time), not as the shot starts.
 * His arrows at most every BOW.every s (from loose to loose). Its stages: m.bowNext (the take over: the shot), m.bowAt
 * (the loose), m.bowUntil (the clip over); m.bowHeldUntil the bow in his hand till then (the figure's operator/bowRig.js
 * keeps the same time, sim/acts.js shootBow too). Always true: he is busy with his bow.
 */
export function bowShotTurn(sq, m, h, t, dt) {
  sq.face(m, h.p, dt, 8);
  m.path = null;
  const T = bowTimes();
  // (a shot left off long ago (he turned to something else): forgotten, its arrow not shot)
  if (m.bowUntil != null && t > m.bowUntil + 1) m.bowUntil = m.bowNext = m.bowAt = m.bowTarget = null;
  if (m.bowUntil != null) {
    if (m.bowNext != null && t >= m.bowNext) {
      m.bowNext = null;
      sq.setAnim(m, 'bowDraw', T.shot);
      m.bowAt = t + T.release;
      m.bowUntil = t + T.shot;
    }
    if (m.bowAt != null && t >= m.bowAt) {
      m.bowAt = null;
      // (loosed only from his draw: a clip of something else over it (a flinch, a fall) and the arrow is not shot)
      if (m.anim === 'bowDraw') {
        m.loosedAt = t;
        sq.host.loose?.(m, m.bowTarget ?? h, 'arrow');
      }
    }
    if (m.bowNext == null && m.bowAt == null && t >= m.bowUntil) {
      m.bowHeldUntil = t + T.stowAfter;
      m.bowUntil = m.bowTarget = null;
    }
    return true;
  }
  // (the next shot when its loose comes no sooner than BOW.every after the last)
  if (sq.busy(m) || t + T.release < (m.loosedAt ?? -99) + BOW.every) {
    if (!sq.busy(m)) sq.setAnim(m, 'idle');
    return true;
  }
  m.bowTarget = h;
  if ((m.bowHeldUntil ?? -Infinity) > t) {
    sq.setAnim(m, 'bowDraw', T.shot);
    m.bowAt = t + T.release;
    m.bowUntil = t + T.shot;
  } else {
    sq.setAnim(m, 'bowTake', T.take);
    m.bowNext = t + T.take;
    m.bowUntil = t + T.take + T.shot;
  }
  return true;
}

/**
 * The ninja's blowpipe at h (d m off; FEAT-239): true while he is busy with it. Its stages: m.blowNext (the take over:
 * the shot), m.blowAt (the puff: sq.host.blowDart), m.blowUntil (the clip over). His darts: m.dartsLeft (6).
 */
function blowpipeTurn(sq, m, h, d, t, dt) {
  if (m.blowUntil != null) {
    sq.face(m, h.p, dt, 8);
    m.path = null;
    if (m.blowNext != null && t >= m.blowNext) {
      m.blowNext = null;
      const T = pipeTimes();
      sq.setAnim(m, 'blowShot', T.shot);
      m.blowAt = t + T.release;
      m.blowUntil = t + T.shot;
    }
    if (m.blowAt != null && t >= m.blowAt) {
      m.blowAt = null;
      sq.host.blowDart?.(m, m.blowTarget ?? h);
      m.pipeHeldUntil = t + pipeTimes().shot + PIPE.stowAfter;
    }
    if (m.blowNext == null && m.blowAt == null && t >= m.blowUntil) m.blowUntil = m.blowTarget = null;
    return true;
  }
  if (!knows(m, 'blowpipe') || !sq.host.blowDart) return false;
  m.dartsLeft ??= 6;
  if (!prefersBlowpipe(m, h, d, t)) return false;
  const T = pipeTimes();
  m.path = null;
  m.blowTarget = h;
  if ((m.pipeHeldUntil ?? -Infinity) > t) {
    sq.setAnim(m, 'blowShot', T.shot);
    m.blowAt = t + T.release;
    m.blowUntil = t + T.shot;
  } else {
    sq.setAnim(m, 'blowTake', T.take);
    m.blowNext = t + T.take;
    m.blowUntil = t + T.take + T.shot;
  }
  return true;
}

/** With the knife: close in, stab when in reach. */
/**
 * The sword (ai/skills.js kendo: cut, thrust): close in, then a cut (the neck, an arm, a leg:
 * where armour is not) or a thrust (the body), as he has learnt them; host.slash(m, h, move)
 * lands it (sim/simulation.js: the wound, or a parry).
 */
function swordFight(sq, m, h, d, dt) {
  const t = sq.time;
  sq.face(m, h.p, dt, 8);
  if (m.slashAt != null) {
    if (t >= m.slashAt) {
      m.slashAt = null;
      const dd = Math.hypot(h.p[0] - m.p[0], h.p[2] - m.p[2]);
      if (dd < SWORD_REACH + 0.4) sq.host.slash?.(m, h, m.slashMove);
    }
    return true;
  }
  // (the Agent tab's kit, PLAN3 EV) a crossbow or a bow: loosed at him from where he stands (reloaded between; a
  // crossbow spanned and a bolt laid between its shots, its rig file's draw.every at least: ai/crossbow.js)
  const prim = m.kit?.primary;
  // (a bow: on its clips, WP-BOW3: bowShotTurn)
  if (prim === 'bow' && knows(m, 'shootBow') && !m.formation && (m.bowUntil != null || d > 4)) return bowShotTurn(sq, m, h, t, dt);
  if (prim === 'crossbow' && d > 4 && !m.formation) {
    m.path = null;
    if (t >= (m.loosedAt ?? -99) + Math.max(XBOW.every, xbowCycle())) {
      m.loosedAt = t;
      sq.setAnim(m, 'aim', 0.8);
      sq.host.loose?.(m, h, 'bolt');
    } else if (!sq.busy(m)) sq.setAnim(m, 'idle');
    return true;
  }
  // a ninja's blowpipe (FEAT-239, ai/blowpipe.js): against a man who does not know he is there, from 6 m to its range,
  // before the shurikens: off his back (blowTake, when not in his hands), to his lips, a breath, the puff (blowShot)
  if (blowpipeTurn(sq, m, h, d, t, dt)) return true;
  // a ninja's shurikens: thrown again and again from 4–16 m (his ninja tree's throwShuriken), up to his
  // carried count (m.shurikensLeft, 6 by default); at zero he fights bare-handed
  m.shurikensLeft ??= prim === 'shuriken' ? 6 : 0;
  if (prim === 'shuriken' && m.shurikensLeft > 0 && d > 4 && d < 16 && knows(m, 'throwShuriken') && sq.host.loose) {
    m.shurikensLeft--;
    sq.setAnim(m, 'throwShuriken', 0.7);
    sq.host.loose(m, h, 'shuriken');
    if (m.shurikensLeft <= 0) {
      m.kit = { ...m.kit, primary: m.offhand ?? 'none' };
      if (m.offhand === 'knife') m.weapon = 'knife';
      m.offhand = undefined;
    }
    return true;
  }
  // a dagger, a hand axe or a spear thrown at him from 4–14 m (his tree's throwBlade), once; then the weapon in his
  // other hand, or his fists
  if (HAND_WEAPONS[prim]?.throw && prim !== 'shuriken' && !m.bladeThrown && d > 4 && d < 14 && knows(m, 'throwBlade') && sq.host.loose) {
    m.bladeThrown = true;
    sq.setAnim(m, 'throwGrenade', 1.2);
    sq.host.loose(m, h, prim === 'dagger' ? 'dagger' : prim === 'handAxe' ? 'handAxe' : 'spear');
    // (his kit without it: the figure drawn again without it in his hand, render/enemies.js)
    m.kit = { ...m.kit, primary: m.offhand ?? 'none', gear: m.kit.gear ? { ...m.kit.gear, offhand: undefined } : undefined };
    if (!m.offhand) m.weapon = 'fists';
    m.offhand = undefined;
    m.thrownWeapon = prim;
    return true;
  }
  if (d > SWORD_REACH) {
    m.path = [[h.p[0], m.p[1], h.p[2]]];
    m.pathI = 0;
    m.moveMode = 'run';
    m.then = null;
    return false;
  }
  m.path = null;
  m.slashCd = (m.slashCd ?? 0) - dt;
  if (m.slashCd <= 0) {
    const K = skillOf(m);
    const moves = ['cut', 'thrust'].filter((k) => knows(m, k));
    const move = moves.length > 1 ? (simRandom() < 0.6 ? 'cut' : 'thrust') : moves[0];
    m.slashMove = move;
    m.slashCd = (SWORD_TIMES[move] + 0.4) * K.react;
    // (the figure's own cut and thrust with the sword in both hands: operator/rig.js swordCut, swordThrust)
    sq.setAnim(m, move === 'thrust' ? 'swordThrust' : 'swordCut', SWORD_TIMES[move]);
    m.slashAt = t + SWORD_TIMES[move + 'Hit'];
    sq.host.swing?.(m, move, SWORD_TIMES[move + 'Hit']); // (its whoosh: audio/blades.js)
  } else if (!sq.busy(m)) sq.setAnim(m, knows(m, 'swordGuard') ? 'swordGuard' : 'idle');
  return true;
}

function knifeFight(sq, m, h, d, dt) {
  const t = sq.time;
  sq.face(m, h.p, dt, 8);
  if (m.stabAt != null) {
    if (t >= m.stabAt) {
      m.stabAt = null;
      // the blade lands if he is still in reach (the enemy may have stepped back)
      const dd = Math.hypot(h.p[0] - m.p[0], h.p[2] - m.p[2]);
      if (dd < (m.blade === 'shard' ? SHARD_REACH : KNIFE_REACH) + 0.4) sq.host.stab?.(m, h);
    }
    return true;
  }
  if (d > (m.blade === 'shard' ? SHARD_REACH : KNIFE_REACH)) {
    // close in: straight at him, fast (a shard of glass: closer still)
    m.path = [[h.p[0], m.p[1], h.p[2]]];
    m.pathI = 0;
    m.moveMode = 'run';
    m.then = null;
    return false; // the squad's move() takes him there
  }
  m.path = null;
  // a disarm coming at the knife hand: the wrist escape (ai/closeCombat.js)
  const ctr = counterFor(m, h, t, simRandom, skillOf(m).react);
  if (ctr && !sq.busy(m)) {
    startClose(m, ctr, t, h);
    return true;
  }
  m.stabCd = (m.stabCd ?? 0) - dt;
  if (m.stabCd <= 0) {
    const K = skillOf(m);
    m.stabCd = (TIMES.stab + 0.35) * K.react;
    sq.setAnim(m, 'stab', TIMES.stab);
    m.stabAt = t + TIMES.stabHit;
    sq.host.swing?.(m, 'thrust', TIMES.stabHit);
  } else if (!sq.busy(m)) sq.setAnim(m, 'knifeReady');
  return true;
}

/** Badly hit: weak, or bleeding hard. */
export const badlyHit = (m) => !m.dead && ((m.health ?? 100) < 45 || (m.bleed ?? 0) > 2.5);

/** A man badly hit is called in by the nearest of his team (once). */
export function casualties(sq, al) {
  for (const m of al) {
    if (m.casualtyCalled || !badlyHit(m)) continue;
    m.casualtyCalled = true;
    let by = null, bd = 14;
    for (const o of al) {
      if (o === m || o.dead) continue;
      const d = Math.hypot(o.p[0] - m.p[0], o.p[2] - m.p[2]);
      if (d < bd) (bd = d), (by = o);
    }
    const who = sq.name(m);
    if (by) {
      by.signal = { text: 'MEDIC!', until: sq.time + 2 };
      sq.host.shout?.(by, `Medic! ${who} is hit!`);
      sq.say(by, `${sq.unit}, ${who} is hit bad, ${m.bleed > 2.5 ? 'bleeding heavily' : 'he is down'}, need a medic`, 'casualty');
    } else sq.say(m, `${sq.unit}, ${who}, I am hit bad, need a medic`, 'casualty');
    sq.lastCasualty = sq.time;
  }
}

/**
 * Heavy fire from one side: enemies close together over there (seen), or two of the team
 * hit within a few seconds. Returns the point to throw at, or null.
 */
export function heavyFire(sq, al, seen) {
  // a cluster of at least two seen enemies within 6 m of each other
  let best = null, bn = 1;
  for (const h of seen) {
    const n = seen.filter((o) => Math.hypot(o.p[0] - h.p[0], o.p[2] - h.p[2]) < 6).length;
    if (n > bn) (bn = n), (best = h);
  }
  if (best) {
    const c = seen.filter((o) => Math.hypot(o.p[0] - best.p[0], o.p[2] - best.p[2]) < 6);
    return c.reduce((a, o) => [a[0] + o.p[0] / c.length, a[1] + o.p[1] / c.length, a[2] + o.p[2] / c.length], [0, 0, 0]);
  }
  const hit = al.filter((m) => m.lastHitT != null && sq.host.now?.() - m.lastHitT < 5).length;
  return hit >= 2 && sq.threat ? sq.threat.slice() : null;
}
