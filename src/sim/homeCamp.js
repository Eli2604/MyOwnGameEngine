/**
 * A group at home in its camp (PLAN FEAT-251): the men whose home or patrol area (ai/placeAreas.js, FEAT-232)
 * is a place set up as a campfire or a military camp (world/gen/terrain/homeSetups.js; world.homeCamps, its spots in the
 * world) keep the set-up file's routine by the sky's clock (sim/clock.js timeOf):
 *
 *  - night (routine.sleep, 22:00 to 06:00): asleep in the tents' beds, or (no tents) on the ground round the
 *    fire (anim 'sleep');
 *  - the meals (routine.meals): sitting on the logs round the fire, eating ('eatSit');
 *  - the evening (routine.evening): sitting round the fire, talking and drinking ('talkSit', 'drinkSit');
 *  - the sentries (routine.sentries, at most one man less than they are): at the sentry posts, day and night,
 *    looking out;
 *  - the night watch (routine.nightWatch men, FEAT-247 (10)): awake at the fire through the night, sitting by it
 *    and warming his hands, while the others sleep;
 *  - by day: none of this, the guard AI and the squad AI have them as before (their patrol of the place).
 * The fire is lit (real fire: sim.ignite in the pile's kindling) at the hours of routine.fire when nothing
 * burns there, and looked after by the numbers of routine.fireCare (the set-up file's; FEAT-251, WP-CAMP2):
 *  - tended: while it should burn and its pit holds less than fireCare.feedBelow of the fuel it had when the
 *    world was built, a man (the night watch, else one of those round the fire, else one not at a post) walks
 *    to the wood pile, takes an armful (fireCare.fetch s), kneels at the fire (fireCare.kneel s) and feeds it:
 *    its burnt-out cells laid again as the wood they were, fireCare.feedShare of the pit at most (feedFire);
 *  - doused: when its hours are over and the camp breaks up for the day or goes to sleep, a man kneels at it
 *    and pours water on it (fireCare.douseLitres every fireCare.douseEvery s, ashore.js pour) until nothing
 *    burns or smoulders and it is cooler than fireCare.outBelow °C, after fireCare.douses pours at least.
 *
 * While a man is at one of these, the guard AI and the squad AI leave him (e.actTask 'home', as sim/acts.js's
 * acts); so the camp listens and looks for them: a loud noise within routine.wake.noise m (a shot, a blast),
 * the player seen by a sentry or the night watch (their own perception, the guards' senses: ai/perception.js
 * perceive with senses(e, 'guard'): his field of view, the light where the player is (the fire's, the lamps',
 * the dark), smoke and glass on the line, noticing over a moment; within routine.wake.sight m), or one of the men
 * in action (his squad alerted, a guard not on patrol) and the whole camp is up: every man let go at once, the AI
 * has them again; for routine.alarm s at least, and until it has been quiet (nothing of the kind) for routine.quiet s
 * (FEAT-247 (10): both the set-up file's); then back to its routine.
 *
 * The walking is the voyages' crews' (world/transport/sea/ashore.js goTo: the guards' paths). A bed in a tent
 * (its piece's `door` in the set-up file: a spot outside the door and one just inside it) is reached through
 * the door: by the paths to the spot outside (round the tent's walls, which the paths keep out of), then
 * straight in through the door and to the bed; out the same way, before anything else, when he gets up (the
 * morning, an alarm: running then).
 *
 * Pure logic but for the sim it is given (no three.js, no DOM).
 */
import { timeOf } from './clock.js';
import { goTo, fireAt, handPropOf, pour, ASHORE } from '../world/transport/sea/ashore.js';
import { MATERIALS } from './materials.js';
import { F_HIDDEN } from './world.js';
import { sightLine, perceive, senses, eyeOf, beamsIn, EYE } from '../ai/perception.js';
import { statusOf } from '../story/agentStatus.js';

/** The camp's own numbers (s, m): how near a bed puts a man on it; how often the camp looks again; how long held up on his way before he steps straight on (unstick, for unstickFor s). (The alarm's time and the quiet spell: the set-up file's routine.alarm, routine.quiet; the fire's care: routine.fireCare.) */
export const CAMP = { bedSnap: 3.2, stuckSnap: 8, relink: 5, fireCheck: 20, chatEvery: 11, unstick: 4, unstickFor: 1.5 };

/** Is the hour within [from, to) (to past midnight when it is less)? */
export function inHours(h, [from, to]) {
  return from <= to ? h >= from && h < to : h >= from || h < to;
}
/** What the camp does at the hour: 'sleep' | 'meal' | 'evening' | 'day'. */
export function campPhase(hour, R) {
  if (R.sleep && inHours(hour, R.sleep)) return 'sleep';
  if ((R.meals ?? []).some((m) => inHours(hour, m))) return 'meal';
  if (R.evening && inHours(hour, R.evening)) return 'evening';
  return 'day';
}
/** Should the fire burn at the hour? */
export const fireHour = (hour, R) => (R.fire ?? []).some((f) => inHours(hour, f));

/** Does a man's area name this camp (its ref: an area's id, or its name in any case)? */
export function namesCamp(e, C) {
  const ref = e?.area?.place;
  if (!ref) return false;
  const lo = String(ref).toLowerCase();
  return ref === C.ref || lo === String(C.ref).toLowerCase() || (!!C.areaName && lo === String(C.areaName).toLowerCase());
}

/**
 * Who goes where (pure): men (in their order), the camp → Map(man index → { task, k }) for the phase:
 * the first `sentries` (at most posts, at most men − 1) to the posts; at night the next `nightWatch` (at most the
 * men left − 1) keep the watch at the fire; the others to beds (sleep) or seats (meal, evening); by day nothing for
 * the others.
 */
export function campDuties(n, C, phase) {
  const R = C.routine ?? {};
  const sentries = Math.max(0, Math.min(R.sentries ?? 0, C.posts?.length ?? 0, n - 1));
  const watch = phase === 'sleep' ? Math.max(0, Math.min(R.nightWatch ?? 0, n - sentries - 1)) : 0;
  const out = new Map();
  for (let k = 0; k < n; k++) {
    if (k < sentries) out.set(k, { task: 'post', k });
    else if (k < sentries + watch) out.set(k, { task: 'watch', k: k - sentries });
    else if (phase === 'sleep') out.set(k, { task: 'sleep', k: k - sentries - watch });
    else if (phase === 'meal' || phase === 'evening') out.set(k, { task: phase === 'meal' ? 'eat' : 'sit', k: k - sentries });
  }
  return out;
}

/** A man let go: the AI has him again. */
function release(e) {
  if (e.actTask !== 'home') return;
  e.actTask = null;
  e.homeTask = null;
  e.handProp = null;
  e.route = null;
  e.goal = null;
  e.moving = false;
  e.anim = 'idle';
}

/**
 * A step straight towards p (no path: through a tent's door, inside it), at speed v; → true there.
 * (The paths keep out of a tent; its door is a gap in its walls the grid may not show.)
 */
export function stepStraight(e, p, dt, v = ASHORE.walk) {
  const dx = p[0] - e.p[0], dz = p[2] - e.p[2], d = Math.hypot(dx, dz);
  if (d < 0.12) {
    e.p = [p[0], p[1] ?? e.p[1], p[2]];
    e.moving = false;
    e.speed = 0;
    return true;
  }
  const s = Math.min(d, v * dt);
  const y = e.p[1] + ((p[1] ?? e.p[1]) - e.p[1]) * (s / d);
  e.p = [e.p[0] + (dx / d) * s, y, e.p[2] + (dz / d) * s];
  e.yaw = Math.atan2(dx, dz);
  e.moving = true;
  e.speed = v;
  e.anim = v > ASHORE.walk ? 'run' : 'walk';
  e.handProp = null;
  return false;
}

/**
 * Up from where he is (before anything else): off his log to its foot, or out of his tent the way he came in
 * (the bed, inside the door, outside it); → true when up and out (or he was at neither). Running when the camp is up.
 */
function leaveTent(e, dt, run = false) {
  if (e.offSeat) {
    if (!stepStraight(e, e.offSeat.foot, dt, run ? ASHORE.run : ASHORE.walk)) return false;
    e.offSeat = null;
  }
  const T = e.inTent;
  if (!T) return true;
  const v = run ? ASHORE.run : ASHORE.walk;
  const legs = [T.door.in, T.door.out];
  while (T.leg < legs.length && stepStraight(e, legs[T.leg], dt, v)) T.leg++;
  if (T.leg < legs.length) return false;
  e.inTent = null;
  return true;
}

/**
 * Walk to p by the paths (ashore.js goTo); held up (on a log's end, against a man on the spot) for CAMP.unstick s, a
 * step straight on towards the next point of his way for CAMP.unstickFor s. → true there.
 */
function walkTo(sim, e, T, p, dt) {
  if (goTo(sim, e, p, dt)) {
    T.stuck = 0;
    return true;
  }
  T.stuck = e.moving ? 0 : (T.stuck ?? 0) + dt;
  if (T.stuck > CAMP.unstick) {
    const q = e.route?.find((r) => Math.hypot(r[0] - e.p[0], r[2] - e.p[2]) > 0.3) ?? p;
    stepStraight(e, q, dt);
    if (T.stuck > CAMP.unstick + CAMP.unstickFor) T.stuck = 0;
  }
  return false;
}

/** Does a man of the camp (a sentry at his post, the night watch at the fire) notice the player, by his own senses? */
export function looksOut(sim, e, pl, dt, R = {}) {
  const w = sim.world;
  const ai = sim.ai;
  // (his eye: standing at the post, sitting by the fire)
  const eye = e.homeTask?.task === 'watch' ? [e.p[0], e.p[1] + EYE.crouch, e.p[2]] : eyeOf(e);
  const head = pl.head ?? [pl.p[0], pl.p[1] + 1.5, pl.p[2]];
  const los = ai?.seeLine ? (a, b) => ai.seeLine(a, b) : w.mat ? (a, b) => sightLine(w, a, b).clear : () => true;
  const r = perceive(e, pl, dt, { now: w.time ?? 0, eye, at: head, prof: senses(e, 'guard'), range: R.wake?.sight ?? Infinity, los, world: w, darkCounts: true, beams: beamsIn(w) });
  return r.seen;
}

/** Is the camp alarmed: a loud noise near, a man of it in action, the player seen by a sentry? (why, or null) */
function alarmOf(sim, C, men, dt) {
  const w = sim.world;
  const R = C.routine ?? {};
  const from = C.heard ?? -Infinity;
  C.heard = w.time ?? 0;
  const near = (p, r) => men.some((e) => Math.hypot(p[0] - e.p[0], p[2] - e.p[2]) < r);
  for (const n of w.noises ?? []) {
    if (n.time < from || (n.source && men.includes(n.source))) continue;
    const loud = (n.dB ?? 0) >= 95 || ['explosion', 'gunshot', 'shot', 'blast', 'enemy', 'alarm'].includes(n.kind);
    if (loud && near(n.p, Math.min(R.wake?.noise ?? 40, Math.max(15, n.loud ?? 30)))) return n.kind ?? 'a noise';
  }
  for (const e of men) {
    if (e.actTask === 'home') continue;
    const st = statusOf(e, w.time ?? 0);
    if (st.alerted || st.fled) return `${e.name ?? 'a man'} in action`;
  }
  const pl = sim.ai?.player;
  if (pl?.p && !pl.dead) {
    for (const e of men) {
      const T = e.homeTask;
      if (!T?.at || (T.task !== 'post' && T.task !== 'watch')) continue;
      if (looksOut(sim, e, pl, dt, R)) return 'the player seen';
    }
  }
  return null;
}

/** Each camp's men at their routine, one step. */
export function stepHomeCamps(sim, dt) {
  const w = sim.world;
  if (!w.homeCamps?.length) return;
  const hour = timeOf(sim).hour;
  for (const C of w.homeCamps) {
    // (who keeps to it: looked again now and then, for the men placed or killed since)
    C.relink = (C.relink ?? 0) - dt;
    if (!C.men || C.relink <= 0) {
      C.relink = CAMP.relink;
      C.men = (w.enemies ?? []).filter((e) => namesCamp(e, C));
    }
    const men = C.men.filter((e) => !e.dead && !e.down);
    if (!men.length) continue;
    const why = alarmOf(sim, C, men, dt);
    const now = w.time ?? 0, R = C.routine ?? {};
    if (why) {
      if (!C.up) w.events?.push({ type: 'campAlarm', pos: C.rally.slice(), time: w.time, name: `the camp at ${C.ref} is up: ${why}` });
      if (!C.up) C.alarmUntil = now + (R.alarm ?? 0);
      C.up = true;
      C.lastAlarm = now;
      C.care = null;
    }
    // (up: for the alarm's time at least, then until it has been quiet for the quiet spell; then its routine again)
    if (C.up && (now < C.alarmUntil || now - C.lastAlarm < (R.quiet ?? 0))) {
      // (out of the tents first, running; then the AI has them)
      for (const e of men) if (leaveTent(e, dt, true)) release(e);
      continue;
    }
    if (C.up) {
      C.up = false;
      w.events?.push({ type: 'campQuiet', pos: C.rally.slice(), time: w.time, name: `the camp at ${C.ref} is quiet again: back to its routine` });
    }
    keepFire(sim, C, hour, dt);
    const phase = campPhase(hour, C.routine ?? {});
    C.phase = phase;
    const duty = campDuties(men.length, C, phase);
    careFor(sim, C, hour, phase, dt);
    // (the fire to feed or douse: one man's job a while)
    const tk = C.care ? tenderOf(duty, men.length) : null;
    if (tk != null) duty.set(tk, { task: 'tend', k: 0, care: C.care });
    men.forEach((e, k) => {
      const d = duty.get(k);
      // (busy with something else of his own: an act, a vehicle, a gate)
      if (e.actTask && e.actTask !== 'home') return;
      const spot = d && (d.task === 'tend' ? C.fire : spotOf(C, d));
      // (in his tent or on his log and wanted elsewhere: out through its door, or off it, first)
      if ((e.inTent && spot !== e.inTent.bed) || (e.offSeat && spot !== e.offSeat.seat)) {
        e.actTask = 'home';
        if (!leaveTent(e, dt)) return;
        if (e.homeTask) e.homeTask.at = false;
      }
      if (!d || !spot) return release(e);
      if (e.homeTask?.task !== d.task || e.homeTask.k !== d.k || e.homeTask.care !== d.care) e.homeTask = { ...d, at: false, t: 0, leg: 0 };
      e.actTask = 'home';
      if (d.task === 'tend') doTend(sim, C, e, e.homeTask, dt);
      else doDuty(sim, C, e, e.homeTask, spot, dt, k);
    });
    for (const e of C.men) if (e.dead || e.down) release(e);
  }
}

/** Who looks after the fire (the index of a man in the duties): the night watch, else one of those round the fire, else one not at a post; null: nobody free. */
export function tenderOf(duty, n) {
  let round = null, free = null;
  for (let k = 0; k < n; k++) {
    const d = duty.get(k);
    if (d?.task === 'watch') return k;
    if (round == null && (d?.task === 'eat' || d?.task === 'sit')) round = k;
    if (free == null && !d) free = k;
  }
  return round ?? free;
}

/** The spot of a duty: { p, yaw, kind, tent, height }. */
function spotOf(C, d) {
  if (d.task === 'post') return C.posts[d.k % C.posts.length] ?? null;
  if (d.task === 'watch') {
    // (the night watch: on the ground by the fire, facing it)
    const c = C.fire ?? C.rally;
    const a = Math.PI + (d.k / 6) * 2 * Math.PI;
    return { p: [c[0] + Math.sin(a) * 2.2, c[1], c[2] + Math.cos(a) * 2.2], yaw: a + Math.PI, height: 0 };
  }
  if (d.task === 'sleep') {
    if (C.beds.length) return C.beds[d.k % C.beds.length];
    // (no beds: on the ground round the fire)
    const c = C.fire ?? C.rally;
    const a = (d.k / 6) * 2 * Math.PI;
    return { p: [c[0] + Math.sin(a) * 3, c[1], c[2] + Math.cos(a) * 3], yaw: a + Math.PI / 2 };
  }
  if (C.seats.length) return C.seats[d.k % C.seats.length];
  const c = C.fire ?? C.rally;
  const a = (d.k / 6) * 2 * Math.PI;
  return { p: [c[0] + Math.sin(a) * 2.2, c[1], c[2] + Math.cos(a) * 2.2], yaw: a + Math.PI, height: 0 };
}

/** One step of a man's duty: there first, then its pose. */
function doDuty(sim, C, e, T, S, dt, k) {
  const w = sim.world;
  if (!T.at) {
    const ground = [S.p[0], S.height ? S.p[1] - S.height : S.p[1], S.p[2]];
    T.t += dt;
    if (S.door) {
      // a bed in a tent: by the paths to its door (round its walls), in through it, to the bed
      if (T.leg === 0 && !walkTo(sim, e, T, S.door.out, dt)) return;
      if (T.leg === 0) T.leg = 1;
      if (T.leg === 1 && !stepStraight(e, S.door.in, dt)) return;
      if (T.leg === 1) T.leg = 2;
      if (!stepStraight(e, ground, dt)) return;
      e.inTent = { door: S.door, bed: S, leg: 0 };
    } else if (S.foot) {
      // a seat on a log: to its foot (in front of it), then onto it
      if (T.leg === 0 && !walkTo(sim, e, T, S.foot, dt)) return;
      T.leg = 1;
      if (!stepStraight(e, ground, dt)) return;
      e.offSeat = { foot: S.foot, seat: S };
    } else {
      // (a seat: to its foot, in front of it; a bed under the sky; a post)
      const d = Math.hypot(ground[0] - e.p[0], ground[2] - e.p[2]);
      const near = (S.tent && d < CAMP.bedSnap) || (d < 3 && T.t > CAMP.stuckSnap && !e.moving);
      if (!near && !walkTo(sim, e, T, ground, dt)) return;
    }
    T.at = true;
    e.moving = false;
    e.route = null;
    e.speed = 0;
  }
  e.yaw = S.yaw ?? e.yaw;
  e.moving = false;
  if (T.task === 'post') {
    e.p = [S.p[0], S.p[1], S.p[2]];
    e.anim = 'idle';
  } else if (T.task === 'watch') {
    // (awake by the fire: looking into it and round, now and then his hands to its warmth)
    e.p = [S.p[0], S.p[1], S.p[2]];
    e.anim = Math.floor(((w.time ?? 0) + 3 * k) / CAMP.chatEvery) % 3 === 2 ? 'warmHands' : 'sitGround';
  } else if (T.task === 'sleep') {
    e.p = [S.p[0], S.p[1], S.p[2]];
    e.anim = 'sleep';
  } else {
    // seated on a log: the seated clips' hips 0.47 m over his feet (sim/acts.js sit), on the seat's height
    const seated = S.height > 0;
    e.p = [S.p[0], seated ? S.p[1] - 0.47 : S.p[1], S.p[2]];
    if (T.task === 'eat') e.anim = seated ? 'eatSit' : 'eatGround';
    else e.anim = seated ? (Math.floor(((w.time ?? 0) + 3 * k) / CAMP.chatEvery) % 3 === 2 ? 'drinkSit' : 'talkSit') : 'sitGround';
  }
  e.handProp = handPropOf(e);
}

/* ---------------- the fire: lit, fed, doused (routine.fire, routine.fireCare: the set-up file's) ---------------- */

/** The fire's pit: the cells of fuel round the fire's spot as the world was built ({ cells, mats, hidden }), found once. */
export function pitOf(w, C) {
  if (C.pit) return C.pit;
  const f = C.fire, h = w.h, r = C.routine?.fireCare?.pit ?? 0.7;
  const cells = [], mats = [], hidden = [];
  for (let y = f[1] - 0.2; y <= f[1] + r; y += h)
    for (let z = f[2] - r; z <= f[2] + r; z += h)
      for (let x = f[0] - r; x <= f[0] + r; x += h) {
        if (Math.hypot(x - f[0], z - f[2]) > r) continue;
        const i = w.voxelAt(x, y, z);
        if (i < 0 || !w.mat[i] || !MATERIALS[w.mat[i]]?.combustible) continue;
        if (cells.includes(i)) continue;
        cells.push(i);
        mats.push(w.mat[i]);
        hidden.push(!!(w.flags[i] & F_HIDDEN));
      }
  return (C.pit = { cells, mats, hidden });
}
/** What a burnt log leaves (fed over: a log again). */
const EMBERS = new Set(['ash', 'charcoal']);
/** How much of the pit's fuel is left (0..1 of what it had). */
export function fuelLeft(w, C) {
  const P = pitOf(w, C);
  if (!P.cells.length) return 1;
  let s = 0;
  P.cells.forEach((i, k) => {
    if (w.mat[i] === P.mats[k]) s += Math.max(0, Math.min(1, w.fuel?.[i] ?? 1));
  });
  return s / P.cells.length;
}
/** The fire fed: its burnt-out cells laid again as the wood they were (share of the pit at most); → cells laid. */
export function feedFire(w, C, share = 0.35) {
  const P = pitOf(w, C);
  const most = Math.max(1, Math.ceil(P.cells.length * share));
  const sd = w.structureDirty;
  let n = 0;
  for (let k = 0; k < P.cells.length && n < most; k++) {
    const i = P.cells[k];
    const m = w.mat[i];
    if (m && m === P.mats[k]) continue;
    // (ash, char or air where a log was: a log again; anything else there is left)
    if (m && !EMBERS.has(MATERIALS[m]?.name)) continue;
    if (m) w.clearVoxel(i);
    w.setVoxel(i, P.mats[k], { temp: (w.ambient ?? 15) + 5, anchored: true, hidden: P.hidden[k] });
    n++;
  }
  w.structureDirty = sd;
  return n;
}

/** What the fire wants now (looked at every fireCare.check s): 'feed', 'douse' or null; → C.care. */
function careFor(sim, C, hour, phase, dt) {
  const fc = C.routine?.fireCare;
  const w = sim.world;
  if (!fc || !C.fire || !w.mat) return (C.care = null);
  // (a job under way is not looked at again until it is done)
  if (C.care) return C.care;
  C.careT = (C.careT ?? 0) - dt;
  if (C.careT > 0) return null;
  C.careT = fc.check ?? 5;
  pitOf(w, C);
  const F = fireAt(w, C.fire);
  if (fireHour(hour, C.routine)) {
    if (F.burning > 0 && fuelLeft(w, C) < (fc.feedBelow ?? 0.5)) C.care = 'feed';
  } else if ((phase === 'day' || phase === 'sleep') && (F.burning > 0 || F.smoulder > 0)) C.care = 'douse';
  return C.care;
}

/** The fire looked after by one man: fed (the wood pile, then the fire) or doused (water till it is out). */
function doTend(sim, C, e, T, dt) {
  const w = sim.world;
  const fc = C.routine.fireCare;
  const f = C.fire;
  // (at the fire: kneeling on its ring, on the side he came from)
  const ringAt = () => {
    if (!T.ring) {
      const dx = e.p[0] - f[0], dz = e.p[2] - f[2], d = Math.hypot(dx, dz) || 1;
      T.ring = [f[0] + (dx / d) * (fc.ring ?? 1.3), f[1], f[2] + (dz / d) * (fc.ring ?? 1.3)];
    }
    return T.ring;
  };
  const kneel = () => {
    e.moving = false;
    e.speed = 0;
    e.yaw = Math.atan2(f[0] - e.p[0], f[2] - e.p[2]);
    e.anim = 'kneelWork';
    e.handProp = null;
  };
  T.t += dt;
  if (T.care === 'feed') {
    // leg 0: to the wood pile (or straight to the fire if there is none); 1: an armful; 2: to the fire; 3: feeding it
    if (T.leg === 0) {
      const W = C.woodpile;
      if (W) {
        const dx = f[0] - W[0], dz = f[2] - W[2], d = Math.hypot(dx, dz) || 1;
        const at = [W[0] + (dx / d) * (fc.pileGap ?? 1.4), W[1], W[2] + (dz / d) * (fc.pileGap ?? 1.4)];
        if (!walkTo(sim, e, T, at, dt)) return;
      }
      T.leg = W ? 1 : 2;
      T.t = 0;
    }
    if (T.leg === 1) {
      kneel();
      e.yaw = C.woodpile ? Math.atan2(C.woodpile[0] - e.p[0], C.woodpile[2] - e.p[2]) : e.yaw;
      if (T.t < (fc.fetch ?? 1.5)) return;
      T.leg = 2;
    }
    if (T.leg === 2) {
      if (!walkTo(sim, e, T, ringAt(), dt)) return;
      T.leg = 3;
      T.t = 0;
    }
    kneel();
    if (T.t < (fc.kneel ?? 3)) return;
    const n = feedFire(w, C, fc.feedShare ?? 0.35);
    w.events?.push({ type: 'campfireFed', pos: f.slice(), time: w.time, quiet: true, voxels: n, name: `${e.name ?? 'a man'} feeds the fire at the camp (${C.ref})` });
    return careDone(C, e);
  }
  // douse: to the fire, then water on it every douseEvery s until it is out
  if (T.leg === 0) {
    if (!walkTo(sim, e, T, ringAt(), dt)) return;
    T.leg = 1;
    T.t = 0;
    T.pours = 0;
  }
  kneel();
  if (T.t < (fc.douseEvery ?? 2.2)) return;
  T.t = 0;
  pour(sim, f, fc.douseLitres ?? 12);
  T.pours++;
  const F = fireAt(w, f);
  if (!F.burning && !F.smoulder && F.hot < (fc.outBelow ?? 120) && T.pours >= (fc.douses ?? 2)) {
    w.events?.push({ type: 'campfireOut', pos: f.slice(), time: w.time, name: `${e.name ?? 'a man'} douses the fire at the camp (${C.ref}): out` });
    C.lit = false;
    return careDone(C, e);
  }
}
/** The job done: the next look in fireCare.check s; the man back to his duty. */
function careDone(C, e) {
  C.care = null;
  C.careT = C.routine.fireCare.check ?? 5;
  e.homeTask = null;
}

/** The fire lit at its hours when nothing burns in it (checked every CAMP.fireCheck s). */
function keepFire(sim, C, hour, dt) {
  if (!C.fire || !sim.ignite) return;
  C.fireT = (C.fireT ?? 0) - dt;
  if (C.fireT > 0) return;
  C.fireT = CAMP.fireCheck;
  if (!fireHour(hour, C.routine ?? {})) return;
  const w = sim.world;
  if (w.mat) pitOf(w, C);
  if (w.mat && fireAt(w, C.fire).burning > 0) return;
  const f = C.fire;
  sim.ignite([f[0], f[1] + 0.15, f[2]], 0.35);
  sim.ignite([f[0], f[1] + 0.3, f[2]], 0.3);
  C.lit = true;
  w.events?.push({ type: 'campfire', pos: f.slice(), time: w.time, name: `the fire lit at the camp (${C.ref})` });
}
