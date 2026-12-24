/**
 * A group at home in its camp (PLAN FEAT-251): the men whose home or patrol area (ai/placeAreas.js, FEAT-232)
 * is a place set up as a campfire or a military camp (models/homeSetups.js; world.homeCamps, its spots in the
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
 * burns there; it burns out by itself.
 *
 * While a man is at one of these, the guard AI and the squad AI leave him (e.actTask 'home', as sim/acts.js's
 * acts); so the camp listens and looks for them: a loud noise within routine.wake.noise m (a shot, a blast),
 * the player seen by a sentry (within routine.wake.sight m, in front of him, a clear line), or one of the men
 * in action (his squad alerted, a guard not on patrol) and the whole camp is up: every man let go at once, the AI
 * has them again; for routine.alarm s at least, and until it has been quiet (nothing of the kind) for routine.quiet s
 * (FEAT-247 (10): both the set-up file's); then back to its routine.
 *
 * The walking is the voyages' crews' (world/transport/sea/ashore.js goTo: the guards' paths); into a tent
 * a man is put on his bed once he is near it (a tent's walls stop the path's search at its door).
 *
 * Pure logic but for the sim it is given (no three.js, no DOM).
 */
import { timeOf } from './clock.js';
import { goTo, fireAt, handPropOf } from '../world/transport/sea/ashore.js';
import { sightLine } from '../ai/perception.js';
import { statusOf } from '../story/agentStatus.js';

/** The camp's own numbers (s, m): how near a bed puts a man on it; how often the camp looks again. (The alarm's time and the quiet spell: the set-up file's routine.alarm, routine.quiet.) */
export const CAMP = { bedSnap: 3.2, stuckSnap: 8, relink: 5, fireCheck: 20, cone: 0.35, chatEvery: 11 };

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

/** Is the camp alarmed: a loud noise near, a man of it in action, the player seen by a sentry? (why, or null) */
function alarmOf(sim, C, men) {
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
      if (e.homeTask?.task !== 'post' || !e.homeTask.at) continue;
      const dx = pl.p[0] - e.p[0], dz = pl.p[2] - e.p[2], d = Math.hypot(dx, dz);
      if (d > (R.wake?.sight ?? 22) || d < 0.1) continue;
      if ((dx * Math.sin(e.yaw ?? 0) + dz * Math.cos(e.yaw ?? 0)) / d < CAMP.cone) continue;
      const eye = [e.p[0], e.p[1] + 1.6, e.p[2]], head = pl.head ?? [pl.p[0], pl.p[1] + 1.5, pl.p[2]];
      if (!w.mat || sightLine(w, eye, head).clear) return 'the player seen';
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
    const why = alarmOf(sim, C, men);
    const now = w.time ?? 0, R = C.routine ?? {};
    if (why) {
      if (!C.up) w.events?.push({ type: 'campAlarm', pos: C.rally.slice(), time: w.time, name: `the camp at ${C.ref} is up: ${why}` });
      if (!C.up) C.alarmUntil = now + (R.alarm ?? 0);
      C.up = true;
      C.lastAlarm = now;
    }
    // (up: for the alarm's time at least, then until it has been quiet for the quiet spell; then its routine again)
    if (C.up && (now < C.alarmUntil || now - C.lastAlarm < (R.quiet ?? 0))) {
      for (const e of men) release(e);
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
    men.forEach((e, k) => {
      const d = duty.get(k);
      // (busy with something else of his own: an act, a vehicle, a gate)
      if (e.actTask && e.actTask !== 'home') return;
      if (!d) return release(e);
      const spot = spotOf(C, d);
      if (!spot) return release(e);
      if (e.homeTask?.task !== d.task || e.homeTask.k !== d.k) e.homeTask = { ...d, at: false, t: 0 };
      e.actTask = 'home';
      doDuty(sim, C, e, e.homeTask, spot, dt, k);
    });
    for (const e of C.men) if (e.dead || e.down) release(e);
  }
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
    // (a seat: to its foot, in front of it; a bed in a tent: put on it once near, the tent's walls stop the path)
    const ground = [S.p[0], S.height ? S.p[1] - S.height : S.p[1], S.p[2]];
    const d = Math.hypot(ground[0] - e.p[0], ground[2] - e.p[2]);
    T.t += dt;
    const near = (S.tent && d < CAMP.bedSnap) || (d < 3 && T.t > CAMP.stuckSnap && !e.moving);
    if (!near && !goTo(sim, e, ground, dt)) return;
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

/** The fire lit at its hours when nothing burns in it (checked every CAMP.fireCheck s). */
function keepFire(sim, C, hour, dt) {
  if (!C.fire || !sim.ignite) return;
  C.fireT = (C.fireT ?? 0) - dt;
  if (C.fireT > 0) return;
  C.fireT = CAMP.fireCheck;
  if (!fireHour(hour, C.routine ?? {})) return;
  const w = sim.world;
  if (w.mat && fireAt(w, C.fire).burning > 0) return;
  const f = C.fire;
  sim.ignite([f[0], f[1] + 0.15, f[2]], 0.35);
  sim.ignite([f[0], f[1] + 0.3, f[2]], 0.3);
  w.events?.push({ type: 'campfire', pos: f.slice(), time: w.time, name: `the fire lit at the camp (${C.ref})` });
}
