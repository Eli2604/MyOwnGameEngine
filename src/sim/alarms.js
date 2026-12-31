import { driverOf } from './cars.js';
import { voiceOf, vocalState } from '../audio/voice.js';
import { emitSound } from '../ai/perception.js';
import { sightLine } from '../ai/perception.js';
import { sideOf, hostile, PLAYER_SIDE } from '../ai/sides.js';
import { whenIsOn, lightCtxOf } from '../models/lightWhen.js';

/**
 * Flood lights and alarms (PLAN2 F: library/models/floodLight.json, library/models/alarm.json).
 *
 * Lamps: on always, at night (the sun under the horizon: the sky's clock), when an alarm of their
 * group sounds, by their switch (pressLamp: E at its foot), or off. A lit lamp lights what is in its
 * cone for the guards' eyes in the dark (w.lampBeams: ai/perception.js beamsIn).
 *
 * Alarms: set off by
 *  - their button (pressAlarm: you, E at it; or a guard who has seen you, running to it),
 *  - a motion sensor: a person or a moving vehicle not of its side coming into its field (in reach,
 *    in its cone, in sight of it),
 *  - a tripwire across its front: someone of the other side stepping over it,
 *  - a door near it opened,
 *  - a camera (a gate camera): what comes down the road in its field, reported before it is there;
 * it sounds (a siren or a bell: loud, heard far: emitSound) for its time; the guards of its side
 * are sent to where it was set off (a guard team: its commander sends two men to look, or, the
 * alarm's response 'rush', all his men run there and search round it; a guard on his own goes),
 * the lamps of its group come on. w.events: { type: 'alarm', what, by, pos }.
 */
const SIREN_DB = 118, BELL_DB = 104;

/** The people and the moving vehicles in the world: { p, side, kind, ref }. */
function movers(sim) {
  const w = sim.world;
  const out = [];
  const pl = sim.ai?.player;
  if (pl?.p && !pl.dead) out.push({ p: pl.p, side: PLAYER_SIDE, kind: 'person', ref: pl, player: true });
  for (const e of w.enemies ?? []) if (!e.dead && !e.aboard) out.push({ p: e.p, side: sideOf(e), kind: 'person', ref: e });
  // (a vehicle: its driver's side; you at the wheel, yours)
  for (const c of w.cars ?? []) {
    if (Math.hypot(c.vx ?? 0, c.vz ?? 0) <= 0.8) continue;
    const d = driverOf(c);
    const side = d === 'you' || d?.player || c.player ? PLAYER_SIDE : d ? sideOf(d) : c.side ?? c.params?.side ?? null;
    out.push({ p: [c.x, c.y, c.z], v: [c.vx ?? 0, 0, c.vz ?? 0], side, kind: 'vehicle', ref: c });
  }
  return out;
}

/** Set alarm k off (by: what did it; at: where). */
export function triggerAlarm(sim, k, by = 'button', at = null) {
  const w = sim.world;
  const A = w.alarms?.[k];
  if (!A || A.active) return false;
  A.active = true;
  A.until = (w.time ?? 0) + A.duration;
  // (where it was set off: who did it; a button, on the ground in front of it)
  A.cause = (at ?? [A.p[0] + A.face[0], A.p[1] - A.height, A.p[2] + A.face[2]]).slice();
  A.by = by;
  A.count = (A.count ?? 0) + 1;
  w.events?.push({ type: 'alarm', what: A.trigger === 'camera' ? 'gate camera' : A.sound, by, pos: A.p.slice(), at: A.cause.slice(), time: w.time, name: `alarm (${by})` });
  // its lamps
  if (A.group) for (const L of w.lamps ?? []) if (L.group === A.group) L.alarmed = true;
  // its guards: to where it was set off
  sendGuards(sim, A);
  return true;
}

/**
 * The guards of A's side (A.side; 'none': all) within 120 m sent to A.cause: an alarm's, a security
 * camera's (sim/surveil.js: A.label says what sent them).
 */
export function sendGuards(sim, A) {
  const w = sim.world;
  const asked = new Set();
  for (const e of w.enemies ?? []) {
    if (e.dead || (A.side !== 'none' && sideOf(e) !== A.side)) continue;
    if (Math.hypot(e.p[0] - A.cause[0], e.p[2] - A.cause[2]) > 120) continue;
    const sq = e.guard || e.unit ? sim.squadFor?.(e.unit) : null;
    if (sq) {
      if (asked.has(sq)) continue;
      asked.add(sq);
      // (careful: the commander sends two men to look; rush: the whole team runs there and searches round it)
      const rush = A.response === 'rush';
      if (!sq.threat && (!sq.inv || (rush && !sq.inv.urgent))) sq.investigate?.(A.cause.slice(), A.label ?? (A.trigger === 'camera' ? 'the gate camera' : 'the alarm'), { urgent: rush });
      continue;
    }
    if (['retreat', 'flee', 'engage'].includes(e.state)) continue;
    e.state = 'investigate';
    e.goal = A.cause.slice();
    e.goal[1] = e.p[1];
    e.repath = 0;
    e.urgent = true;
    e.searchAt = A.cause.slice();
    e.searchUntil = (w.time ?? 0) + 30;
    e.alarmed = true;
  }
}

/** The alarm whose button is within r of p (and at its height), or -1. */
export function alarmNear(w, p, r = 1.6) {
  let best = -1, bd = r;
  (w.alarms ?? []).forEach((A, k) => {
    if (A.trigger !== 'button') return;
    const d = Math.hypot(A.button[0] - p[0], A.button[2] - p[2]);
    if (d < bd && Math.abs(A.button[1] - (p[1] + 1)) < 1.6) (bd = d), (best = k);
  });
  return best;
}
/** Press the button of alarm k (you, or a guard). */
export const pressAlarm = (sim, k, by = 'you') => triggerAlarm(sim, k, by);

/**
 * A guard who has seen an intruder raises the alarm: the nearest button of his side within 35 m,
 * pressed when he would have run there (~4.5 m/s), if he is still standing.
 */
export function raiseAlarm(w, e) {
  let best = -1, bd = 35;
  (w.alarms ?? []).forEach((A, k) => {
    if (A.trigger !== 'button' || A.active || (A.side !== 'none' && A.side !== sideOf(e))) return;
    const d = Math.hypot(A.button[0] - e.p[0], A.button[2] - e.p[2]);
    if (d < bd) (bd = d), (best = k);
  });
  if (best < 0 || (w.alarmCalls ?? []).some((c) => c.k === best)) return false;
  (w.alarmCalls ??= []).push({ k: best, at: (w.time ?? 0) + bd / 4.5 + 0.5, by: e, seen: e.lastSeen?.slice() });
  w.events?.push({ type: 'shout', pos: e.p.slice(), time: w.time, name: 'enemy: "Sound the alarm!"', voice: voiceOf(e), vs: vocalState(e) });
  return true;
}

/** The lamp whose foot is within r of p, or -1. */
export function lampNear(w, p, r = 1.6) {
  let best = -1, bd = r;
  (w.lamps ?? []).forEach((L, k) => {
    const d = Math.hypot(L.p[0] - p[0], L.p[2] - p[2]);
    if (d < bd) (bd = d), (best = k);
  });
  return best;
}
/** Its switch: on if off, off if on (for a while it stays so, whatever its rule says). */
export function pressLamp(sim, k) {
  const L = sim.world.lamps?.[k];
  if (!L) return false;
  L.switched = !L.on;
  return true;
}

/** Inside the sensor's field: in reach, in its cone, in sight. */
function sensed(sim, A, p, kind) {
  const dx = p[0] - A.p[0], dz = p[2] - A.p[2];
  const d = Math.hypot(dx, dz);
  if (d > A.range || d < 0.3) return false;
  const c = (dx * A.face[0] + dz * A.face[2]) / d;
  if (Math.acos(Math.max(-1, Math.min(1, c))) > ((A.field / 2) * Math.PI) / 180) return false;
  const eye = [p[0], p[1] + (kind === 'vehicle' ? 1 : 1.2), p[2]];
  return sightLine(sim.world, A.p, eye, { foliage: true, glass: true }).clear !== false;
}

/** Every step: the lamps on or off, the alarms' sensors, the sound of the ones sounding. */
export function stepAlarms(sim, dt) {
  const w = sim.world;
  if (!w.lamps?.length && !w.alarms?.length) return;
  const t = w.time ?? 0;
  // --- the guards running to their buttons
  if (w.alarmCalls?.length) {
    w.alarmCalls = w.alarmCalls.filter((c) => {
      if (t < c.at) return true;
      if (!c.by?.dead && !c.by?.down) triggerAlarm(sim, c.k, 'a guard', c.seen ?? null);
      return false;
    });
  }
  // --- the alarms
  w.alarms?.forEach((A, k) => {
    if (A.active) {
      if (t >= A.until) {
        A.active = false;
        if (A.group && !(w.alarms ?? []).some((B) => B.active && B.group === A.group)) for (const L of w.lamps ?? []) if (L.group === A.group) L.alarmed = false;
        return;
      }
      // (it sounds: heard far, every second)
      if (t - (A.heardT ?? -9) >= 1) {
        A.heardT = t;
        // (heard where one would go to: on the ground in front of it, not at the box up on its pole)
        emitSound(w, { pos: [A.p[0] + A.face[0], A.p[1] - A.height + 0.1, A.p[2] + A.face[2]], loudness_dB: A.sound === 'bell' ? BELL_DB : SIREN_DB, kind: 'alarm' });
      }
      return;
    }
    if (A.trigger === 'button') return;
    // (the sensors look a few times a second)
    A.lookT = (A.lookT ?? 0) + dt;
    if (A.lookT < 0.25) return;
    A.lookT = 0;
    if (A.trigger === 'door') {
      const near = (w.doors ?? []).filter((d) => Math.hypot(d.center[0] - A.p[0], d.center[2] - A.p[2]) < A.range);
      for (const d of near) {
        const was = A.doorWas?.get(d);
        (A.doorWas ??= new Map()).set(d, d.open);
        if (was === false && d.open) return triggerAlarm(sim, k, 'a door', d.center);
      }
      return;
    }
    for (const m of movers(sim)) {
      if (A.side !== 'none' && m.side && !hostile(A.side, m.side)) continue;
      if (A.trigger === 'tripwire') {
        // its wire: across its front at the knee, its length; crossed since the last look
        const rx = m.p[0] - A.p[0], rz = m.p[2] - A.p[2];
        const u = rx * A.across[0] + rz * A.across[2], s = rx * A.face[0] + rz * A.face[2];
        const key = m.ref;
        const was = (A.sideWas ??= new WeakMap()).get(key);
        A.sideWas.set(key, Math.sign(s - 0.3));
        if (Math.abs(u) <= A.width / 2 && was != null && was !== Math.sign(s - 0.3) && Math.abs(s - 0.3) < 2) return triggerAlarm(sim, k, m.player ? 'you' : m.kind, m.p);
        continue;
      }
      if (A.trigger === 'camera' && m.kind !== 'vehicle' && !m.player && m.side == null) continue;
      // (a camera reports what comes: a vehicle going away from it, out of the gate, is not news)
      if (A.trigger === 'camera' && m.v && (m.v[0] * (A.p[0] - m.p[0]) + m.v[2] * (A.p[2] - m.p[2])) <= 0) continue;
      if (sensed(sim, A, m.p, m.kind)) return triggerAlarm(sim, k, m.player ? 'you' : m.kind, m.p);
    }
  });
  // --- the lamps
  const ctx = lightCtxOf({ sky: sim.sky, weather: sim.weather, dark: w.dark });
  const beams = [];
  for (const L of w.lamps ?? []) {
    // (its own schedule: always, night, evening, day, an hour window and/or seasons; an alarm turns it on too)
    const own = L.when === 'off' || L.when === 'alarm' ? false : whenIsOn(L.when, ctx);
    let on = own || !!L.alarmed;
    if (L.when === 'off') on = !!L.alarmed;
    if (L.switched != null) on = L.switched;
    L.on = !!on;
    if (on) beams.push({ from: L.p, dir: L.dir, range: L.range, cone: L.cone, owner: L });
  }
  w.lampBeams = beams;
}
