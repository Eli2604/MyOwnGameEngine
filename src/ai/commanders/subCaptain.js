import { friends, nationOf, NATIONS } from '../nations.js';
import { visibility } from './battle.js';
import { vesselState, TORPEDO } from '../../weapons/torpedo.js';
import { SUB_SIM } from '../../vehicles/water/subSim.js';
import { tuned } from '../../rig/rigTuning.js';

/**
 * A submarine's captain and her sound room (src/vehicles/water/subSim.js her helmsman takes his orders).
 *
 * Sonar (passive, every second): what is heard, by its noise over hers (dB): a frigate under sail
 * (135 + 15·log₁₀ of her speed), a motor boat (135), a rowing boat (110), a submarine (on her
 * diesels 140; dived 112 + 20·log₁₀(1 + speed): slow is quiet), a torpedo running (160); less the
 * spreading loss (20·log₁₀ r) and her own noise (her speed; on her diesels the sound room is deaf).
 * Through the periscope at periscope depth, or from the bridge surfaced, what is on the sea is seen
 * as far as the weather lets (src/ai/commanders/battle.js visibility). A contact: { o, kind, bearing (deg,
 * as the frigate's cruise), range (as well as it is known: from the sound alone ±20 %), depth (a
 * submarine's, ±5 m), nation, hostile, seen, heard, torpedo }.
 *
 * The captain (S.ai, every second; none while the player has the helm):
 *  - a torpedo heard closing within 1 500 m: evade (hard over across its track, ahead full, deep;
 *    surfaced: a crash dive), for 40 s;
 *  - an enemy (another flag: src/ai/nations.js; a boat or a frigate, another submarine): the
 *    nearest. A ship: to periscope depth, an intercept course while it is far (over 1 400 m), then a
 *    spread of two from the bow tubes (or the stern tube when it is astern), their gyros set for
 *    the intercept (its course and speed from the plot), their depth for its draught; watched for 50
 *    s, then again if it still floats and tubes are loaded. A submarine dived: a homing torpedo set
 *    to the depth heard; surfaced: as a ship;
 *  - nothing: her patrol (her course and speed, her depth), or hold (stopped where she is).
 *
 *   sonar(sim, S) → contacts      stepCaptain(sim, S, dt)
 */
// its numbers: public/examples/rigs/submarine.rig.json, rig submarine's tuning 'captain.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const CAPTAIN = tuned('submarine#submarine', {}, { group: 'captain' });

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const deg = (r) => (((r * 180) / Math.PI) % 360 + 360) % 360;

/** What she hears and sees now: her contacts. */
export function sonar(sim, S) {
  const w = sim.world;
  const sub = S.sub;
  const me = sub.toWorld([0, -2, 0]);
  const own = Math.abs(sub.u);
  const diesels = sub.state === 'surfaced';
  // her own noise (her array's gain off it), the sound room deaf on her diesels
  const NL = diesels ? 95 : 48 + 20 * Math.log10(1 + own);
  const eyes = sub.state === 'surfaced' || sub.depth() < SUB_SIM.periscopeDepth + 2;
  const vis = eyes ? visibility(sim.weather) : 0;
  const out = [];
  const add = (o, kind, SL, nation) => {
    const st = vesselState(o);
    if (!st) return;
    const dx = st.p[0] - me[0], dz = st.p[2] - me[2];
    const r = Math.hypot(dx, dz, st.p[1] - me[1]);
    const TL = 20 * Math.log10(Math.max(1, r)) + 0.0006 * r;
    const heard = SL - TL - NL > 10;
    const onSea = kind !== 'submarine' || o.state === 'surfaced' || o.depth?.() < SUB_SIM.periscopeDepth;
    const seen = eyes && onSea && kind !== 'torpedo' && r < vis;
    if (!heard && !seen) return;
    const key = o.id ?? o;
    const prev = S.contacts?.find((c) => c.key === key);
    const t0 = prev?.t0 ?? w.time ?? 0;
    // (the bearing a little off by the sound; the range a guess from the sound, true by eye)
    const jit = seen ? 0 : (Math.sin((w.time ?? 0) * 0.7 + r) * 2 * Math.PI) / 180;
    const bearing = Math.atan2(dz, dx) + jit;
    const range = seen ? r : r * (1 + 0.2 * Math.sin((w.time ?? 0) * 0.13 + (typeof key === 'number' ? key : 1)));
    const depth = kind === 'submarine' ? Math.max(0, (o.level ?? 0) - st.p[1]) + (seen ? 0 : 5 * Math.sin((w.time ?? 0) * 0.21)) : 0;
    out.push({ o, key, kind, bearing: deg(bearing), brg: bearing, range, depth, p: st.p, v: st.v, nation, hostile: nation != null && !friends({ nation: sub.nation }, { nation }), seen, heard, torpedo: kind === 'torpedo', t0 });
  };
  for (const F of w.frigates ?? []) {
    if (F.wreck || F.damage?.sunk) continue;
    const b = F.ship.body;
    add(F, 'frigate', 135 + 15 * Math.log10(Math.max(1, Math.hypot(b.vx, b.vz))), nationOf(F));
  }
  for (const f of w.floats ?? []) {
    if (!f.body || f.body.sunk || !f.row) continue;
    add(f, 'boat', f.motor ? 135 : 110, f.nation ?? f.spec?.nation ?? null);
  }
  for (const X of w.subs ?? []) {
    if (X === S || X.sub.damage.sunk) continue;
    const o = X.sub;
    add(o, 'submarine', o.state === 'surfaced' ? 140 : 118 + 20 * Math.log10(1 + Math.abs(o.u)), o.nation);
  }
  for (const T of w.torpedoes ?? []) {
    if (T.state !== 'run' || T.from === sub) continue;
    const o = { id: `t${T.id}`, T, p: T.p, v: T.v };
    const st = { p: T.p, v: T.v };
    const dx = st.p[0] - me[0], dz = st.p[2] - me[2];
    const r = Math.hypot(dx, dz);
    if (160 - 20 * Math.log10(Math.max(1, r)) - NL < 10) continue;
    // (closing: its way towards her)
    const closing = (-(T.v[0] * dx + T.v[2] * dz)) / Math.max(1, r);
    out.push({ o, key: o.id, kind: 'torpedo', bearing: deg(Math.atan2(dz, dx)), brg: Math.atan2(dz, dx), range: r, p: st.p, v: st.v, torpedo: true, closing, heard: true, hostile: true });
  }
  // (a contact lost a moment: kept on the plot, where it should be by now, for half a minute)
  const now = w.time ?? 0;
  for (const c of out) c.last = now;
  for (const c of S.contacts ?? []) {
    if (c.torpedo || out.some((d) => d.key === c.key) || now - (c.last ?? now) > 30 || c.o?.damage?.sunk || c.o?.wreck) continue;
    const dt = now - (c.at ?? c.last ?? now);
    c.at = now;
    c.p = [c.p[0] + c.v[0] * dt, c.p[1], c.p[2] + c.v[2] * dt];
    c.heard = c.seen = false;
    c.lost = true;
    out.push(c);
  }
  S.contacts = out;
  return out;
}

/** The intercept course (rad of yaw) for a torpedo at speed s from p to a target at q going v; and when. */
export function intercept(p, q, v, s) {
  const dx = q[0] - p[0], dz = q[2] - p[2];
  const a = v[0] * v[0] + v[2] * v[2] - s * s;
  const b = 2 * (dx * v[0] + dz * v[2]);
  const c = dx * dx + dz * dz;
  let t;
  if (Math.abs(a) < 1e-6) t = -c / b;
  else {
    const D = b * b - 4 * a * c;
    if (D < 0) return null;
    const r1 = (-b - Math.sqrt(D)) / (2 * a), r2 = (-b + Math.sqrt(D)) / (2 * a);
    t = Math.min(...[r1, r2].filter((x) => x > 0));
  }
  if (!(t > 0) || !Number.isFinite(t)) return null;
  const ax = q[0] + v[0] * t, az = q[2] + v[2] * t;
  return { yaw: Math.atan2(-(az - p[2]), ax - p[0]), t, at: [ax, q[1], az] };
}

/** A point on the line from p through q turned by a (rad) about p (a spread's fan). */
function spreadAt(p, q, a) {
  const dx = q[0] - p[0], dz = q[2] - p[2];
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] + c * dx + s * dz, q[1], p[2] - s * dx + c * dz];
}

/** The captain's step (S: the world's record of her: { sub, ai, contacts }). */
export function stepCaptain(sim, S, dt) {
  const A = S.ai;
  if (!A || A.mode === 'none' || A.mode === 'player' || S.sub.damage.sunk) return;
  A.tick = (A.tick ?? 0) - dt;
  if (A.tick > 0) return;
  A.tick = CAPTAIN.every;
  const w = sim.world;
  const sub = S.sub;
  const now = w.time ?? 0;
  const C = sonar(sim, S);
  const say = (text) => {
    if (A.said === text) return;
    A.said = text;
    w.events?.push({ type: 'submarine', time: now, name: `${sub.name}: ${text}` });
  };
  // a torpedo coming at her: evade
  const torp = C.filter((c) => c.torpedo && c.range < 1500 && c.closing > 4).sort((a, b) => a.range - b.range)[0];
  if (torp && !(A.evadeUntil > now)) {
    A.evadeUntil = now + CAPTAIN.evade;
    // (across its track, away from it)
    const away = torp.brg + Math.PI;
    const opts = [away + Math.PI / 2.4, away - Math.PI / 2.4].map((c) => -c);
    A.evadeYaw = opts.sort((a, b) => Math.abs(wrap(a - sub.body.yaw)) - Math.abs(wrap(b - sub.body.yaw)))[0];
    say('torpedo! hard over, ahead full, take her deep');
    if (sub.state === 'surfaced') sub.order('crash', 60);
    else if (!sub.seq) sub.order('depth', Math.min(180, sub.depth() + 40));
  }
  if (A.evadeUntil > now) {
    sub.order('heading', A.evadeYaw);
    sub.auto.speed = sub.state === 'surfaced' ? 8 : 4.2;
    A.evaded = true;
    return;
  }
  // (the danger past: holding, she stops again; on the surface station, she comes up again a while after)
  if (A.evaded && A.mode === 'hold') {
    A.evaded = false;
    sub.order('stop');
    sub.auto.course = null;
    sub.set.rudder = 0;
  }
  if (A.mode === 'hold' && A.depth === 0 && sub.state !== 'surfaced' && !sub.seq && now > (A.evadeUntil ?? 0) + 45) sub.order('surface');
  // the enemy: the nearest of another flag
  const foes = C.filter((c) => c.hostile && !c.torpedo && (A.targets ? A.targets.includes(c.kind) : true));
  foes.sort((a, b) => a.range - b.range);
  const T = foes[0];
  if (!T) {
    A.target = null;
    return patrol(sim, S, A);
  }
  if (A.target !== T.o) {
    A.target = T.o;
    A.nextShot = Math.min(A.nextShot ?? 0, now);
    say(`${T.kind} bearing ${Math.round(T.bearing)}, ${Math.round(T.range)} m: ${NATIONS[T.nation]?.adjective ?? 'enemy'}`);
  }
  attack(sim, S, A, T, now, say);
}

function patrol(sim, S, A) {
  const sub = S.sub;
  if (A.mode === 'hold') {
    if (sub.auto.speed !== 0) sub.order('stop');
    return;
  }
  if (A.course != null) sub.order('course', A.course);
  if (A.speed != null) sub.auto.speed = A.speed;
  if (A.depth != null && !sub.seq) {
    if (A.depth <= 0 && sub.state !== 'surfaced') sub.order('surface');
    else if (A.depth > 0 && sub.state === 'surfaced') sub.order('dive', A.depth);
    else if (A.depth > 0 && sub.auto.depth !== A.depth) sub.order('depth', A.depth);
  }
}

/** Close the enemy and fire. */
function attack(sim, S, A, T, now, say) {
  const sub = S.sub;
  const me = sub.toWorld([0, -2, 0]);
  const tsub = T.kind === 'submarine';
  const dived = tsub && T.o.state !== 'surfaced';
  // to periscope depth for the attack (surfaced: dive; against a submarine dived, to her depth less a little)
  const hold = A.mode === 'hold';
  if (!sub.seq && !hold) {
    if (sub.state === 'surfaced' && A.surfaceAttack !== true) sub.order('periscope');
    else if (sub.state !== 'surfaced' && dived && Math.abs((sub.auto.depth ?? 0) - Math.max(SUB_SIM.periscopeDepth, T.depth)) > 6) sub.order('depth', Math.max(SUB_SIM.periscopeDepth, Math.min(150, T.depth)));
  }
  const S0 = TORPEDO.speed;
  const sol = intercept(me, T.p, T.v, S0 * 0.93);
  const ready = sub.ready();
  // far off: an intercept course for herself (her own speed), or straight at it
  if (T.range > CAPTAIN.approach && !hold) {
    const mine = intercept(me, T.p, T.v, Math.max(2.5, sub.state === 'surfaced' ? 8 : 4));
    sub.order('heading', mine ? mine.yaw : -T.brg);
    sub.auto.speed = sub.state === 'surfaced' ? 8 : 4;
    return;
  }
  // in range: point her bow (or her stern) for the shot, slow, fire when the gyro angle is small
  if (T.range > CAPTAIN.fireRange) return;
  const aim = dived ? -T.brg : sol ? sol.yaw : -T.brg;
  const off = wrap(aim - sub.body.yaw);
  // (holding where she is: the gyros take the torpedoes round, up to 90° off her bow or her stern)
  const gyro = hold ? 1.55 : 0.5;
  const useStern = (Math.abs(off) > 2.2 || (hold && Math.abs(off) > gyro)) && ready.some((id) => id.startsWith('stern'));
  const tubes = ready.filter((id) => (useStern ? id.startsWith('stern') : id.startsWith('bow')));
  if (!hold) {
    sub.auto.speed = 2.5;
    if (!useStern) sub.order('heading', aim);
  }
  // (her plot: a contact followed for a while before she fires on it: its course and speed known)
  if (now - (T.t0 ?? now) < CAPTAIN.track) return;
  if (!tubes.length || now < (A.nextShot ?? 0) || (sub.seq && sub.seq.kind !== 'crash')) return;
  if (!useStern && Math.abs(off) > gyro) return;
  if (useStern && Math.abs(wrap(off - Math.PI)) > gyro) return;
  const depth = dived ? T.depth : T.kind === 'boat' ? 1.0 : T.kind === 'submarine' ? 2.5 : 3.5;
  const n = dived ? 1 : Math.min(2, tubes.length);
  for (let k = 0; k < n; k++) {
    const spread = n > 1 ? (k - (n - 1) / 2) * 2 * CAPTAIN.spread : 0;
    // (straight runners: each to a point on the target's track, the spread across it; a homing one along the bearing)
    const at = !dived && sol ? spreadAt(me, sol.at, spread) : null;
    sub.fire(tubes[k], { course: aim + spread, depth, speed: S0, homing: dived, target: T.o, at });
  }
  A.nextShot = now + CAPTAIN.watch;
  say(`${n > 1 ? 'a spread of two' : 'one'} at the ${T.kind}, ${Math.round(T.range)} m${dived ? ', homing' : ''}`);
}
