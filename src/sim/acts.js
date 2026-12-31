import { applyKit } from '../ai/loadout.js';
import { explode } from './explosions.js';
import { groundTop } from './groundContact.js';
import { laserCut } from './laserCutter.js';
import { emitSound } from '../ai/perception.js';
import { portraitStep } from './portrait.js';
import { jumpIn, caveDive } from './cenote.js';
import { bowTimes, nockWorld } from '../ai/archery.js';
import { gearMunition } from '../ai/gearRigs.js';
import { pipeTimes, muzzleFrom, dartMunition } from '../ai/blowpipe.js';
import { blowDart } from './darts.js';
import { idleReach, endIdle, IDLE_RULES } from './handHolds.js';
import { walkDoorAhead, stepDoorWalk } from './doorWalk.js';
import { simRandom } from './rng.js';
import { actorPhone } from './phoneCalls.js';

/**
 * Acts (PLAN2 G): what a man does step by step, the AI holding off him meanwhile (e.actTask:
 * ai/enemies.js, ai/squad.js leave him to it). Each step: a clip to play (its time), a place to
 * walk or run to, something done at its end. The figure plays the clips (operator/drive.js).
 *
 *  - c4Breach: to the wall; the pack off and set down before him; the charge out and pressed on
 *    the wall; the pack back on; back to a safe distance (behind cover if there is any); the
 *    firing device: the wall blown in (sim/explosions.js: its voxels, its blast).
 *  - sit / stand: to the chair; the pack off first if he wears one; down on the seat; up again.
 *  - bind / cutFree: hands bound in front (zip ties or cord): no weapon, no climbing, he can walk
 *    and sit; cut free with a knife (someone beside him).
 *  - spearThrust, spearThrow, shootBow: a spearman's thrust at a man in reach, his spear thrown, an
 *    archer's arrow (sim.shootArrow).
 *  - laserCut: the cutter held to a wall, cutting along a line (sim/laserCutter.js).
 *  - jumpIn, caveDive (sim/cenote.js): a jump from a cenote's rim into its pool; a dive through its flooded passage to the sea and back.
 *  - railLean, wallLean, barRest, ladderHold (sim/handHolds.js idleReach, WP-REACH): standing at what is near him, his
 *    hands on it (a railing, a wall, a bar top or a table's edge, a ladder's sides) for idle.actor.lean s, then free
 *    for idle.actor.rest s, again and again.
 *  - visit: to the target and back (a room of the house and home again), again every `every` s.
 *  - phone, phoneText: a call taken (the phone from his pocket, at his ear, talking, put away) or a text written (both
 *    thumbs on its screen), again every `every` s (sim/phoneCalls.js, FEAT-458 WP-PHONECALL).
 * A shut door across a walk to its place (the house's family going to a seat or a room, any act's walk): up to it, by
 * its handle, through, closed behind him or left (sim/doorWalk.js, FEAT-456 WP-DOORS2); at a run he goes on as before.
 * e.act: { kind, steps, k (the step), t (in it), done }.
 */
export const C4 = { kg: 0.5, joulesPerKg: 6.7e6, safe: 12 };

const now = (sim) => sim.world.time ?? 0;
function play(sim, e, anim, dur) {
  e.anim = anim;
  e.animT = now(sim);
  e.animDur = dur;
}

/** Start an act on man e (its steps); any act he was doing is dropped. */
export function startAct(sim, e, kind, steps, extra = {}) {
  e.act = { kind, steps, k: 0, t: 0, ...extra };
  e.actTask = kind;
  e.moving = false;
  enter(sim, e);
  return e.act;
}

function enter(sim, e) {
  const A = e.act;
  const S = A.steps[A.k];
  if (!S) return;
  A.t = 0;
  S.begin?.(sim, e, A);
  if (S.anim && !S.to) play(sim, e, S.anim, S.dur);
}

/** The ground's height under (x, z) near y (for walking along). */
function floorY(w, x, z, y) {
  const g = groundTop(w, x, z, y + 1.2);
  return g ? g.y : y;
}

/** Every step: each man's act along, step by step. */
export function stepActs(sim, dt) {
  const w = sim.world;
  for (const e of w.enemies ?? []) {
    const A = e.act;
    if (!A || A.done) continue;
    if (e.dead) {
      e.act = null;
      e.actTask = null;
      continue;
    }
    const S = A.steps[A.k];
    if (!S) {
      finish(e);
      continue;
    }
    // (through a door on his way: its walk has him, the act's clock held meanwhile; WP-DOORS2)
    if (S.to && e.doorWalk) {
      const r = stepDoorWalk(sim, e, dt);
      e.p[1] = floorY(w, e.p[0], e.p[2], e.p[1]);
      if (!r.done) continue;
    }
    A.t += dt;
    if (S.to) {
      // walking (or running) to its place
      const to = typeof S.to === 'function' ? S.to(sim, e, A) : S.to;
      const dx = to[0] - e.p[0], dz = to[2] - e.p[2];
      const d = Math.hypot(dx, dz);
      const v = S.run ? 3.4 : 1.35;
      if (d > 0.15 && A.t < (S.max ?? 30) && !S.run && w.doors?.length && walkDoorAhead(sim, e, [to], { rand: simRandom })) continue;
      if (d > 0.15 && A.t < (S.max ?? 30)) {
        const s = Math.min(d, v * dt);
        e.p[0] += (dx / d) * s;
        e.p[2] += (dz / d) * s;
        e.p[1] = floorY(w, e.p[0], e.p[2], e.p[1]);
        e.yaw = Math.atan2(dx, dz);
        e.moving = true;
        e.speed = v;
        if (e.anim !== (S.anim ?? (S.run ? 'run' : 'walk'))) e.anim = S.anim ?? (S.run ? 'run' : 'walk');
        continue;
      }
      e.moving = false;
      if (S.face) e.yaw = Math.atan2(S.face[0], S.face[2]);
    } else if (A.t < (S.dur ?? 0)) {
      S.during?.(sim, e, A, dt);
      if (S.at != null && !S.fired && A.t >= S.at) {
        S.fired = true;
        S.fire?.(sim, e, A);
      }
      continue;
    }
    // the step done
    if (S.at != null && !S.fired) S.fire?.(sim, e, A);
    S.end?.(sim, e, A);
    if (A.done) continue;
    A.k++;
    if (A.k >= A.steps.length) finish(e);
    else enter(sim, e);
  }
}

function finish(e) {
  if (e.act?.hold) return; // (an act that holds him till something ends it: sitting, bound)
  if (e.act) e.act.done = true;
  e.act = null;
  e.actTask = null;
  e.moving = false;
  e.anim = 'idle'; // (his act done: he stands)
}

/* ------------------------------------------------------------------ actors (library/models/actor.json) */
/** His target in the world: `target` [across, up, ahead] from where he stood, turned with him. */
function actorTarget(e) {
  const [tx, ty, tz] = e.actor.target;
  const yaw = e.actor.yaw0 ?? e.yaw ?? 0;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const h = e.actor.home ?? e.p;
  return [h[0] + tz * s + tx * c, h[1] + ty, h[2] + tz * c - tx * s];
}

/** The idle acts on a hand hold (sim/handHolds.js): his hands on it a while, then free, again and again. */
export const IDLE_ACTS = Object.keys(IDLE_RULES.acts);

/** The acts done again and again (every `every` s): the others once. */
const AGAIN = ['spear', 'bow', 'blowpipe', 'jumpIn', 'caveDive', 'visit', 'phone', 'phoneText'];
/** The actors of a scene: each starts his act when it is time (a spear, a bow, a jump, a dive: again and again). */
export function stepActors(sim, dt) {
  const w = sim.world;
  const t = w.time ?? 0;
  for (const e of w.enemies ?? []) {
    const R = e.actor;
    if (!R || e.dead) continue;
    // (his kit, as the scene gives it: what the figure carries, ai/loadout.js; actors are no guards to be kitted out)
    if (e.kit && !e.kitGiven) applyKit(e);
    R.home ??= e.p.slice();
    R.yaw0 ??= e.yaw ?? 0;
    // (a sitter for his portrait: his facing, expressions in turn, his lines: library/models/portrait.json, PLAN3 ET)
    if (R.act === 'pose') {
      portraitStep(w, e, t - (R.delay ?? 0));
      continue;
    }
    // (an idle act on what is near him: his hands on it for a while, then free; WP-REACH)
    if (IDLE_ACTS.includes(R.act)) {
      if (t >= R.delay) actorIdle(w, e, R, t);
      continue;
    }
    if (t < R.delay || (e.act && !e.act.hold)) continue;
    if (R.started && !AGAIN.includes(R.act)) {
      // (bound: cut free after a while, and bound again)
      if (R.act === 'bound' && e.bound && t - R.started > 20) cutFree(sim, e);
      else if (R.act === 'bound' && !e.bound && t - R.started > 26) (R.started = t), bind(sim, e, 'cord');
      continue;
    }
    if (R.started && t - R.started < R.every) continue;
    R.started = t;
    const T = actorTarget(e);
    const ahead = [T[0] - R.home[0], 0, T[2] - R.home[2]];
    const l = Math.hypot(ahead[0], ahead[2]) || 1;
    const n = [-ahead[0] / l, 0, -ahead[2] / l]; // (the wall's face looks back at him)
    if (R.act === 'c4') c4Breach(sim, e, T, n);
    else if (R.act === 'sit') sit(sim, e, seatNear(w, e.p, 8));
    else if (R.act === 'bound') bind(sim, e, 'zip');
    else if (R.act === 'visit') visit(sim, e, T, R);
    // (a call or a text, standing where he is: its clips in turn, FEAT-458)
    else if (R.act === 'phone' || R.act === 'phoneText') startAct(sim, e, 'phone', actorPhone(R.act === 'phoneText' ? 'text' : 'call').map((s) => ({ anim: s.anim, dur: s.dur })));
    else if (R.act === 'cutter') {
      const across = [-n[2], 0, n[0]];
      laserCutAct(sim, e, [T[0] - across[0] * 0.6, T[1], T[2] - across[2] * 0.6], [T[0] + across[0] * 0.6, T[1], T[2] + across[2] * 0.6], { n, time: 60 });
    } else if (R.act === 'spear') {
      const dummy = { p: [T[0], T[1] - 1.2, T[2]], health: 100 };
      spearThrust(sim, e, dummy);
    } else if (R.act === 'bow') shootBow(sim, e, T);
    else if (R.act === 'blowpipe') blowpipeShot(sim, e, T);
    else if (R.act === 'jumpIn' || R.act === 'caveDive') {
      // (the cenote nearest where he stood: sim/cenote.js)
      const C = (w.cenotes ?? []).reduce((b, c) => (!b || Math.hypot(c.c[0] - R.home[0], c.c[2] - R.home[2]) < Math.hypot(b.c[0] - R.home[0], b.c[2] - R.home[2]) ? c : b), null);
      if (C) (R.act === 'jumpIn' ? jumpIn : caveDive)(sim, e, C);
    }
  }
}

/** To the target (another room) and back home, a while there (half his every); through the doors between (WP-DOORS2). */
export function visit(sim, e, T, R = {}) {
  const home = (R.home ?? e.p).slice();
  return startAct(sim, e, 'visit', [{ to: [T[0], e.p[1], T[2]] }, { anim: 'idle', dur: Math.max(1, (R.every ?? 6) / 2) }, { to: home, face: [Math.sin(R.yaw0 ?? 0), 0, Math.cos(R.yaw0 ?? 0)] }]);
}

/** An actor's idle act (railLean …): leaning idle.actor.lean s (his contacts set again each step), then free idle.actor.rest s. */
function actorIdle(w, e, R, t) {
  const A = IDLE_RULES.actor;
  const ph = (t - R.delay) % (A.lean + A.rest);
  if (ph < A.lean) idleReach(w, e, R.act, { face: true });
  else if (e.idleHold) endIdle(w, e);
}

/* ------------------------------------------------------------------ C4 */
/**
 * The breach: wall point `at` (on the wall's face toward him), its face's normal n (out of the
 * wall). opts: { kg, safe (m), cover: a point to wait at }.
 */
export function c4Breach(sim, e, at, n, opts = {}) {
  const w = sim.world;
  const kg = opts.kg ?? C4.kg;
  const stand = [at[0] + n[0] * 0.65, at[1], at[2] + n[2] * 0.65];
  const safe = opts.cover ?? [at[0] + n[0] * (opts.safe ?? C4.safe), at[1], at[2] + n[2] * (opts.safe ?? C4.safe)];
  const face = [-n[0], 0, -n[2]];
  const wore = e.pack !== false;
  const steps = [
    { to: stand, face },
    ...(wore ? [{ anim: 'dropPack', dur: 4.2, end: (s, m) => (m.packOff = true) }] : []),
    {
      anim: 'placeCharge', dur: 2.2, at: 1.4,
      fire: (s, m, A) => {
        A.charge = { p: at.slice(), n: n.slice(), kg, by: m, armed: true };
        (w.charges ??= []).push(A.charge);
        w.events?.push({ type: 'charge', pos: at.slice(), time: w.time, name: 'a charge set (C4)' });
      },
    },
    ...(wore ? [{ anim: 'packOn', dur: 4.2, end: (s, m) => (m.packOff = false) }] : []),
    { to: safe, run: true, face },
    {
      anim: 'detonate', dur: 1.8, at: 1.05,
      fire: (s, m, A) => {
        const C = A.charge;
        if (!C?.armed) return;
        C.armed = false;
        w.charges = (w.charges ?? []).filter((q) => q !== C);
        // (into the wall, a hand's breadth: the blast's centre in the wall's face)
        explode(s, [C.p[0] - C.n[0] * 0.1, C.p[1], C.p[2] - C.n[2] * 0.1], C.kg * C4.joulesPerKg, { name: 'C4', cased: false, owner: m });
        w.events?.push({ type: 'breach', pos: C.p.slice(), time: w.time, name: 'the breach blown' });
      },
    },
  ];
  return startAct(sim, e, 'c4', steps);
}

/* ------------------------------------------------------------------ chairs */
/** The free seat nearest p within r (world.seats: chairs, couches), or null. */
export function seatNear(w, p, r = 6) {
  let best = null, bd = r;
  for (const s of w.seats ?? []) {
    // (not one taken, nor a chair knocked over, burning or burnt: sim/furniture.js; nor one on another floor)
    if (s.by || s.usable === false || Math.abs(s.p[1] - 0.47 - p[1]) > 1.5) continue;
    const d = Math.hypot(s.p[0] - p[0], s.p[2] - p[2]);
    if (d < bd) (bd = d), (best = s);
  }
  return best;
}

/** Sit down on seat s: to it, the pack off first if he wears one, down. He sits till stand(). */
export function sit(sim, e, s) {
  if (!s || s.by) return null;
  s.by = e;
  const front = [s.p[0] + s.facing[0] * 0.55, e.p[1], s.p[2] + s.facing[2] * 0.55];
  const wore = e.pack !== false && !e.packOff;
  const A = startAct(sim, e, 'sit', [
    { to: front, face: s.facing },
    ...(wore ? [{ anim: 'dropPack', dur: 4.2, end: (x, m) => (m.packOff = true) }] : []),
    {
      anim: 'sitChair', dur: 0.6,
      begin: (x, m) => {
        m.yaw = Math.atan2(s.facing[0], s.facing[2]);
        m.p = [s.p[0], s.p[1] - 0.47, s.p[2]];
        m.seated = s;
        s.at = s.p.slice(); // (where it was when he sat: knocked away from under him, he gets up: sim/furniture.js)
      },
      end: (x, m, A2) => (A2.hold = true),
    },
  ]);
  return A;
}

/** Up off the seat (and his pack back on, if he took it off). */
export function stand(sim, e) {
  const s = e.seated;
  if (!s) return null;
  s.by = null;
  s.at = null;
  e.seated = null;
  e.p = [s.p[0] + s.facing[0] * 0.55, e.p[1], s.p[2] + s.facing[2] * 0.55];
  e.p[1] = floorY(sim.world, e.p[0], e.p[2], s.p[1]);
  e.act = null;
  return startAct(sim, e, 'stand', e.packOff ? [{ anim: 'packOn', dur: 4.2, end: (x, m) => (m.packOff = false) }] : [{ anim: 'idle', dur: 0.3 }]);
}

/* ------------------------------------------------------------------ bound hands */
/**
 * His hands bound in front (kind: 'zip' ties or 'cord'): his weapon taken, he cannot use one nor
 * climb; he stands (or walks where he is led, or sits). A captive: the guard AI leaves him.
 */
export function bind(sim, e, kind = 'zip') {
  e.bound = kind;
  e.disarmed = true;
  e.boundFrom ??= { loadout: e.loadout }; // (what he carried: his again when he is cut free)
  e.loadout = 'unarmed';
  e.aiming = false;
  e.state = 'captive';
  const A = startAct(sim, e, 'bound', [{ anim: 'boundIdle', dur: 0.5, end: (x, m, A2) => (A2.hold = true) }]);
  sim.world.events?.push({ type: 'bound', pos: e.p.slice(), time: now(sim), name: `hands bound (${kind === 'zip' ? 'zip ties' : 'cord'})` });
  return A;
}

/** Led along by his captor: walks (his hands still bound) to p. */
export function lead(sim, e, p) {
  if (!e.bound) return null;
  return startAct(sim, e, 'bound', [{ to: p, anim: 'boundWalk' }, { anim: 'boundIdle', dur: 0.4, end: (x, m, A2) => (A2.hold = true) }]);
}

/** Cut free (by someone with a knife beside him): his hands his own again. */
export function cutFree(sim, e, by = null) {
  if (!e.bound) return false;
  if (by) play(sim, by, 'stab', 0.6);
  e.bound = null;
  e.disarmed = false;
  if (e.boundFrom) e.loadout = e.boundFrom.loadout;
  e.boundFrom = null;
  e.state = 'patrol';
  e.act = null;
  e.actTask = null;
  e.anim = 'idle';
  sim.world.events?.push({ type: 'freed', pos: e.p.slice(), time: now(sim), name: 'cut free' });
  return true;
}

/* ------------------------------------------------------------------ spear, bow */
/** A spear thrust at man t in reach (~2.3 m): his blow lands in the middle of it. */
export function spearThrust(sim, e, t) {
  return startAct(sim, e, 'spear', [
    {
      anim: 'spearThrust', dur: 1.0, at: 0.48,
      begin: (x, m) => (m.yaw = Math.atan2(t.p[0] - m.p[0], t.p[2] - m.p[2])),
      fire: (s, m) => {
        if (t.dead || Math.hypot(t.p[0] - m.p[0], t.p[2] - m.p[2]) > 2.4) return;
        s.ai?.damage?.(t, 38);
        s.world.events?.push({ type: 'hit', pos: t.p.slice(), time: now(s), name: 'a spear thrust' });
      },
    },
  ]);
}

/** A spear thrown at p: a heavy, slow shaft (sim.shootArrow, flagged a spear). */
export function spearThrow(sim, e, p) {
  return startAct(sim, e, 'spear', [
    {
      anim: 'throwGrenade', dur: 1.1, at: 0.6,
      begin: (x, m) => (m.yaw = Math.atan2(p[0] - m.p[0], p[2] - m.p[2])),
      fire: (s, m) => {
        const from = [m.p[0], m.p[1] + 1.7, m.p[2]];
        const v = aimArc(from, p, 16);
        s.shootArrow?.(from, v);
        const g = s.world.projectiles?.[s.world.projectiles.length - 1];
        if (g) g.spear = true;
      },
    },
  ]);
}

/**
 * An arrow loosed at p (FEAT-216; the times from the bow's rig file, ai/archery.js): the bow taken off his back first
 * when it is not in his hand (bowTake), then nocked, drawn, held and loosed (bowDraw): the arrow leaves from the
 * string's nock at full draw (under his jaw) along the aim, at the arrow's speed off the string (its munition). The
 * bow stays in his hand BOW.stowAfter s after (m.bowHeldUntil: the figure's operator/bowRig.js keeps the same time).
 */
export function shootBow(sim, e, p) {
  const T = bowTimes();
  const face = (x, m) => (m.yaw = Math.atan2(p[0] - m.p[0], p[2] - m.p[2]));
  const steps = [];
  if (!((e.bowHeldUntil ?? -Infinity) > now(sim))) steps.push({ anim: 'bowTake', dur: T.take, begin: face });
  steps.push({
    anim: 'bowDraw', dur: T.shot, at: T.release,
    begin: face,
    fire: (s, m) => {
      const from = nockWorld(m);
      const v = aimArc(from, p, gearMunition('arrow')?.v0 ?? 45);
      s.shootArrow?.(from, v);
      m.bowShot = { from, v, time: now(s) };
      emitSound(s.world, { pos: from, loudness_dB: 55, kind: 'bow', source: m });
    },
    end: (s, m) => (m.bowHeldUntil = now(s) + T.stowAfter),
  });
  return startAct(sim, e, 'bow', steps);
}

/**
 * A dart blown at p (FEAT-239; the times from the blowpipe's rig file, ai/blowpipe.js): the pipe taken off his back
 * first when it is not in his hands (blowTake), then raised to his lips on the aim, a breath in and the puff (blowShot):
 * the dart leaves the muzzle (his lips and the tube's length along the aim) at the dart's v0 (its munition), on the arc
 * that reaches p; nearly silent (sim/darts.js: the puff ~32 dB). The pipe stays in his hands PIPE.stowAfter s after
 * (m.pipeHeldUntil: the figure's operator/blowpipeRig.js keeps the same time). o.target: the man aimed at (his
 * h.darted set as the dart is blown, so the AI does not blow a second one at him).
 */
export function blowpipeShot(sim, e, p, o = {}) {
  const T = pipeTimes();
  const face = (x, m) => (m.yaw = Math.atan2(p[0] - m.p[0], p[2] - m.p[2]));
  const steps = [];
  if (!((e.pipeHeldUntil ?? -Infinity) > now(sim))) steps.push({ anim: 'blowTake', dur: T.take, begin: face });
  steps.push({
    anim: 'blowShot', dur: T.shot, at: T.release,
    begin: face,
    fire: (s, m) => puffDart(s, m, p, o.target),
    end: (s, m) => (m.pipeHeldUntil = now(s) + T.stowAfter),
  });
  return startAct(sim, e, 'blowpipe', steps);
}
/** The puff itself (the act's, the AI's: ai/soldier.js): the dart off man m's muzzle along the aim at p, at its v0. → the dart. */
export function puffDart(sim, m, p, target = null) {
  const M = dartMunition();
  const lips = muzzleFrom(m, [0, 0, 0]);
  const v = aimArc(lips, p, M.v0 ?? 50);
  const sp = Math.hypot(v[0], v[1], v[2]) || 1;
  const dir = [v[0] / sp, v[1] / sp, v[2] / sp];
  const from = muzzleFrom(m, dir);
  const d = blowDart(sim, from, v, { by: m, munition: M });
  m.pipeShot = { from, v, dir, time: now(sim), dart: d };
  if (m.dartsLeft != null) m.dartsLeft = Math.max(0, m.dartsLeft - 1);
  if (target) target.darted = now(sim);
  return d;
}

/** The velocity at speed v from a to land at b (the lower arc; straight at it if out of reach). */
export function aimArc(a, b, v) {
  const dx = b[0] - a[0], dz = b[2] - a[2], dy = b[1] - a[1];
  const x = Math.hypot(dx, dz) || 1e-6;
  const g = 9.81;
  const disc = v ** 4 - g * (g * x * x + 2 * dy * v * v);
  const th = disc >= 0 ? Math.atan2(v * v - Math.sqrt(disc), g * x) : Math.PI / 4;
  return [(dx / x) * v * Math.cos(th), v * Math.sin(th), (dz / x) * v * Math.cos(th)];
}

/* ------------------------------------------------------------------ the laser cutter */
/** Cutting along the wall from a to b (points on its face) for as long as it takes (power W). */
export function laserCutAct(sim, e, a, b, opts = {}) {
  const n = opts.n ?? [0, 0, 1];
  const stand = [(a[0] + b[0]) / 2 + n[0] * 0.8, e.p[1], (a[2] + b[2]) / 2 + n[2] * 0.8];
  return startAct(sim, e, 'cutter', [
    { to: stand, face: [-n[0], 0, -n[2]] },
    {
      anim: 'laserCut', dur: opts.time ?? 30,
      during: (s, m, A, dt) => {
        // the beam held on the spot till it is cut through, then on along the line (a clean slot)
        A.u ??= 0;
        const p = [a[0] + (b[0] - a[0]) * A.u, a[1] + (b[1] - a[1]) * A.u, a[2] + (b[2] - a[2]) * A.u];
        const from = [m.p[0], m.p[1] + 1.15, m.p[2]];
        const r = laserCut(s, from, p, dt, { power: opts.power, by: m });
        if (r.through || r.hit < 0) A.u = Math.min(1, A.u + s.world.h / (Math.hypot(b[0] - a[0], b[2] - a[2]) || 1));
      },
    },
  ]);
}
