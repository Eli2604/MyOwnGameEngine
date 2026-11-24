/**
 * Marking a target with a laser and calling it in (pure logic, no three.js; over ai/fireSupport.js).
 *
 * A man with a laser designator (his kit: `kit.laser !== false`; a period man has none) holds its
 * beam on a target: a man, a vehicle, a point on the ground. The beam runs from his eye to where
 * it ends, the dot (the target while he can see it; drawn by render/laserMarks.js: the beam where
 * smoke, fog, rain or the dark scatter it, the dot always). He calls it in on the radio with its
 * grid and what it is; the command or a supporting unit near (ai/fireSupport.js: a helicopter's
 * gun run, a jet, a sniper, a tank) strikes the marked point.
 *
 *  - The dot follows the target: every step it is put where the target is now, and the mission's
 *    aim point (and a tank's fire mission, a sniper's mark) goes with it: the strike lands where
 *    the dot is when it comes in, not where the target was when it was called.
 *  - The mark is off (endMark) when the man holding it is killed, goes down or is hit (a wound
 *    since he began: his hands come off it), or when he loses his line of sight to the target for
 *    more than LASER.lost s (a wall, thick smoke: host.sightLine / lineOfSight), or it is out of
 *    the designator's range. A mission that has not yet struck is then called off ("check fire,
 *    check fire, mark is off": the event supportAborted, why); one already striking stops.
 *  - While he marks, m.marking is the mark and he aims at the dot (m.aimAt); he is still his
 *    squad's to move (a danger-close pull-back takes him with it: the beam goes with him as long
 *    as he sees the target).
 *
 * w.laserMarks: [{ by, sq, target, p (the dot), from (his eye), to (= p), on, t0, until, mission, why }]
 * (the same objects are in w.lasers, which the renderers draw).
 *
 *   markTarget(sim, sq, m, target, { kind, describe })   mark it and call it in: the mark (its .mission)
 *   designate(sim, sq, m, target)                        the mark alone (ai/fireSupport.js calls it)
 *   stepLaserMarks(sim, dt)                              every step: the dot, the line of sight, the end
 *   endMark(sim, D, why)                                 off; its mission called off if it has not struck
 *   describeTarget(sim, sq, target)                      what it is, in a radio call's words
 */
import { requestSupport, pickSupport, gridRef } from './fireSupport.js';
import { periodMan } from './comms.js';
import { sideOf } from './sides.js';

/** The designator: its range (m), how long the line of sight may be lost (s), how long the mark is held after the strike (s), the longest it is held at all (s). */
export const LASER = { range: 800, lost: 1.5, after: 4, max: 120, eye: 1.5 };
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const woundsOf = (m) => Object.values(m.wounds ?? {}).reduce((a, b) => a + b, 0);
/** Can he mark (a designator in his kit, a man of the radio age, on his feet)? */
export const canMark = (m, era = null) => !!m && !m.dead && !m.down && m.kit?.laser !== false && !periodMan(m, era);

/** Where the beam is aimed: the middle of a man, the hull of a vehicle, the point itself. */
function aimOf(target) {
  if (Array.isArray(target)) return target;
  if (target.td || target.seats) return [target.x ?? target.p?.[0], (target.y ?? target.p?.[1] ?? 0) + 1.2, target.z ?? target.p?.[2]];
  if (target.ai?.p) return target.ai.p;
  return [target.p[0], target.p[1] + (target.crawling || target.down ? 0.3 : 1.1), target.p[2]];
}
/** The ground point under the target (what a mission is laid on). */
function footOf(target) {
  if (Array.isArray(target)) return target.slice();
  if (target.td || target.seats) return [target.x ?? target.p[0], target.y ?? target.p?.[1] ?? 0, target.z ?? target.p[2]];
  if (target.ai?.p) return target.ai.p.slice();
  return target.p.slice();
}
const goneOf = (target) => !Array.isArray(target) && !!(target.dead || target.armsWreck || target.ai?.crashed);

/** What the target is, as he would say it on the radio: "two men, static", "a tank, heading east", "the marked point". */
export function describeTarget(sim, sq, target) {
  if (Array.isArray(target)) return 'marked point';
  if (target.td) return 'one tank';
  if (target.seats) return 'one vehicle';
  if (target.ai?.p) return 'one helicopter';
  // the men of his side standing with him (within 6 m)
  const side = sideOf(target);
  const n = (sim.world.enemies ?? []).filter((h) => !h.dead && sideOf(h) === side && Math.hypot(h.p[0] - target.p[0], h.p[2] - target.p[2]) < 6).length || 1;
  const v = target.vel ?? [0, 0, 0];
  const moving = Math.hypot(v[0], v[2]) > 0.5 || !!target.moving;
  return `${NUM[n] ?? n} ${n > 1 ? 'men' : 'man'}${target.inCover || target.cover ? ' in cover' : ''}, ${moving ? 'moving' : 'static'}`;
}

/**
 * m holds his designator on `target` (an object with p, a vehicle, a helicopter, or a point): the
 * mark, in w.laserMarks (and w.lasers, drawn). null: he cannot (no designator, down, out of range,
 * no line of sight to it).
 */
export function designate(sim, sq, m, target) {
  const w = sim.world;
  if (!canMark(m, sq?.host?.era?.() ?? w.era ?? null) || !target || goneOf(target)) return null;
  const from = [m.p[0], m.p[1] + LASER.eye, m.p[2]];
  const aim = aimOf(target);
  if (d3(from, aim) > LASER.range) return null;
  if (!sees(sq, from, aim)) return null;
  // (one mark a man: a new target takes his beam off the old one)
  for (const o of w.laserMarks ?? []) if (o.on && o.by === m) endMark(sim, o, 'moved to another target');
  const now = w.time ?? 0;
  const D = { by: m, sq, target, p: footOf(target), from, to: aim.slice(), aim: aim.slice(), on: true, t0: now, until: now + LASER.max, wounds0: woundsOf(m), hit0: m.lastHitT ?? -Infinity, lostT: 0, mission: null, why: null };
  (w.laserMarks ??= []).push(D);
  (w.lasers ??= []).push(D);
  m.marking = D;
  m.aimAt = aim;
  (w.events ??= []).push({ type: 'laserOn', pos: D.to.slice(), time: now, name: sq?.unit ?? m.unit ?? '' });
  return D;
}

/**
 * He marks it and calls it in: the mark, then the call for the strike (ai/fireSupport.js
 * requestSupport: the unit at hand unless `kind` says which), with its grid and what it is. The
 * mark (its .mission the fire mission, null if no unit could take it), or null (he cannot mark it).
 */
export function markTarget(sim, sq, m, target, { kind = null, describe = null } = {}) {
  const D = designate(sim, sq, m, target);
  if (!D) return null;
  const k = kind ?? sq.host?.supportWanted ?? pickSupport(sim, sq, D.p);
  if (k) requestSupport(sim, sq, D.p, k, { laser: D, by: m, describe: describe ?? describeTarget(sim, sq, target) });
  if (!D.mission) {
    // nobody to strike it: he says so, and keeps the mark for whoever comes up on the net
    sq.say?.(m, `${sq.unit}: laser on target, grid ${gridRef(D.p)}, ${describe ?? describeTarget(sim, sq, target)}, no support available`, 'intel');
  }
  return D;
}

/** His line of sight to a point (the host's, as the squad's senses use it: walls, thick smoke). */
function sees(sq, eye, at) {
  const H = sq?.host;
  if (H?.sightLine) {
    const r = H.sightLine(eye, at);
    return typeof r === 'object' ? !!r.clear && (r.trans ?? 1) > 0.08 : !!r;
  }
  if (H?.lineOfSight) return !!H.lineOfSight([eye[0], eye[1] - LASER.eye, eye[2]], [at[0], at[1] - 1.1, at[2]]);
  return true;
}

/** The mark off: the beam gone; its mission called off if it has not struck yet, stopped if it is striking. */
export function endMark(sim, D, why = 'off') {
  if (!D.on) return;
  const w = sim.world, now = w.time ?? 0;
  D.on = false;
  D.why = why;
  D.until = now;
  if (D.by?.marking === D) D.by.marking = null;
  (w.events ??= []).push({ type: 'laserOff', pos: D.to.slice(), time: now, name: D.sq?.unit ?? '', why });
  const M = D.mission;
  if (!M || M.done || why === 'struck') return;
  M.off = why; // (ai/fireSupport.js stepSupport drops it)
  if (M.unit?.td?.fireMission?.mission === M) M.unit.td.fireMission = null;
  const sq = D.sq;
  const al = sq?.members?.().filter((o) => !o.dead) ?? [];
  const lead = sq?.radioMan?.() ?? al[0];
  if (lead) sq.say?.(lead, `${M.callsign}, ${sq.unit}: check fire, check fire, mark is off`, 'order');
  w.events.push({ type: 'supportAborted', pos: M.p.slice(), time: now, name: sq?.unit ?? '', kind: M.kind, why });
}

/** Every step: each mark's beam from its man's eye to the target now; the mission's aim with it; the mark off when it cannot be held. */
export function stepLaserMarks(sim, dt) {
  const w = sim.world;
  const L = w.laserMarks;
  if (!L?.length) return;
  const now = w.time ?? 0;
  for (const D of L) {
    if (!D.on) continue;
    const m = D.by, M = D.mission;
    // the man holding it: killed, down, or hit since he began
    if (m.dead || m.down) {
      endMark(sim, D, 'marker down');
      continue;
    }
    if (woundsOf(m) > D.wounds0 || (m.lastHitT ?? -Infinity) > Math.max(D.hit0, D.t0)) {
      endMark(sim, D, 'marker hit');
      continue;
    }
    // the strike is in and done (or a target that is no more): held a moment longer, then off
    if (M?.done || goneOf(D.target)) {
      D.doneT ??= now;
      if (now - D.doneT >= (goneOf(D.target) ? 0.5 : LASER.after)) {
        endMark(sim, D, 'struck');
        continue;
      }
    }
    if (now >= D.until) {
      endMark(sim, D, 'timed out');
      continue;
    }
    D.from[0] = m.p[0];
    D.from[1] = m.p[1] + (m.anim === 'kneelAim' || m.anim === 'crouchAim' ? 1.1 : LASER.eye);
    D.from[2] = m.p[2];
    const aim = aimOf(D.target);
    if (d3(D.from, aim) > LASER.range) {
      endMark(sim, D, 'out of range');
      continue;
    }
    if (sees(D.sq, D.from, aim)) {
      D.lostT = 0;
      // the dot on the target, the mission's aim with it
      for (let k = 0; k < 3; k++) D.to[k] = D.aim[k] = aim[k];
      const foot = footOf(D.target);
      for (let k = 0; k < 3; k++) D.p[k] = foot[k];
      if (M && !M.done) {
        for (let k = 0; k < 3; k++) M.p[k] = foot[k];
        const fm = M.unit?.td?.fireMission;
        if (fm?.mission === M) for (let k = 0; k < 3; k++) fm.p[k] = foot[k];
      }
    } else {
      // the line of sight lost: the dot stays where it was last seen; too long, and the mark is off
      D.lostT += dt;
      if (D.lostT > LASER.lost) {
        endMark(sim, D, 'lost line of sight');
        continue;
      }
    }
    // he holds it on the target (standing still: facing it)
    if (!m.moving) m.yaw = Math.atan2(D.to[0] - m.p[0], D.to[2] - m.p[2]);
    m.aimAt = D.to;
  }
  if (L.length > 16) w.laserMarks = L.filter((D) => D.on || now - D.until < 5);
  if (w.lasers?.length > 16) w.lasers = w.lasers.filter((D) => now < D.until + 5);
}

/**
 * The laser dots lying near p (within r m) right now: [{ p (the dot), from (where the beam comes
 * from), by, side, mission }]. For the senses (a later agent's: a marked dot on or by a man is a
 * danger he can spot, and its beam points back at who holds it): the marks are plain data.
 */
export function dotsNear(w, p, r = 3) {
  const out = [];
  for (const D of w.laserMarks ?? []) {
    if (!D.on) continue;
    if (Math.hypot(D.to[0] - p[0], D.to[1] - (p[1] ?? D.to[1]), D.to[2] - p[2]) > r) continue;
    out.push({ p: D.to, from: D.from, by: D.by, side: sideOf(D.by), mission: D.mission });
  }
  return out;
}
