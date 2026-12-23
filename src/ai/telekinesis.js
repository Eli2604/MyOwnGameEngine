import { knows } from './skills.js';
import { FOCUS_MAX } from './magic.js';
import { startFlung } from './thrown.js';

/**
 * Telekinesis (docs/plans/history/PLAN1.md 3b): a rigid body in sight (physics/body.js: debris, a crate, a part torn
 * off a car, a chunk knocked loose) held at a point in front of the caster by a force generator on
 * it: a spring and damper (a PD controller) towards the hold point, his strength holding up its
 * weight. So it swings, hits things and catches on them like any body.
 *  - Limits: the most it can lift by his skill (MAX_KG: a novice ~20 kg, a master ~300 kg); its
 *    range (RANGE); his focus drains with its mass while he holds it (FOCUS_PER_KG_S), and at none
 *    it drops.
 *  - Throw: let go with an impulse along his aim (its impact, damage and sound are the physics').
 *  - Anchored structure is not a body: it cannot be lifted.
 *
 *   const h = grab(m, body, { now })      // → { ok, why } (m.tk: what he holds)
 *   stepTelekinesis(m, dt)                // the hold point follows his aim; the focus drains
 *   release(m, { throw: speed })          // drop it, or throw it along his aim
 */
export const MAX_KG = { novice: 20, regular: 60, veteran: 140, elite: 300 };
export const RANGE = 12;
export const HOLD = 2.2; // m in front of his eyes
export const FOCUS_PER_KG_S = 0.06;
const G = 9.81;

/** His telekinetic level: from his skills (Magic › Telekinesis; how many magic nodes he has). */
export function tkLevel(m) {
  if (!knows(m, 'telekinesis')) return null;
  const n = ['gust', 'fireBolt', 'ward', 'blink'].filter((a) => knows(m, a)).length;
  return m.tkLevel ?? (n >= 4 ? 'elite' : n >= 3 ? 'veteran' : n >= 1 ? 'regular' : 'novice');
}

const eyeOf = (m) => [m.p[0], m.p[1] + 1.5, m.p[2]];
const aimOf = (m) => m.aimDir ?? [Math.sin(m.yaw ?? 0) * Math.cos(m.pitch ?? 0), Math.sin(m.pitch ?? 0), Math.cos(m.yaw ?? 0) * Math.cos(m.pitch ?? 0)];
/** Where he holds it. */
export const holdPoint = (m) => {
  const e = eyeOf(m), d = aimOf(m);
  return [e[0] + d[0] * HOLD, e[1] + d[1] * HOLD - 0.2, e[2] + d[2] * HOLD];
};

/** Take hold of a body. */
export function grab(m, body) {
  const lv = tkLevel(m);
  if (!lv) return { ok: false, why: 'not learnt' };
  if (!body || !body.invMass || body.type === 'static') return { ok: false, why: 'it does not move' };
  const e = eyeOf(m);
  if (Math.hypot(body.pos[0] - e[0], body.pos[1] - e[1], body.pos[2] - e[2]) > RANGE) return { ok: false, why: 'too far' };
  if (body.mass > MAX_KG[lv]) return { ok: false, why: `too heavy (${Math.round(body.mass)} kg; he can lift ${MAX_KG[lv]})` };
  if ((m.focus ?? FOCUS_MAX) < 5) return { ok: false, why: 'not enough focus' };
  release(m);
  const tk = { body, level: lv };
  // the force generator: a stiff spring with damping (critical for its mass) to the hold point, its weight held up
  tk.gen = (b) => {
    if (m.tk !== tk) return;
    const h = holdPoint(m);
    const k = 40, c = 2 * Math.sqrt(k);
    const f = [0, 1, 2].map((i) => b.mass * (k * (h[i] - b.pos[i]) - c * b.vel[i]) + (i === 1 ? b.mass * G : 0));
    // (no more than he has: past MAX_KG's worth of force it gives)
    const most = MAX_KG[lv] * G * 3;
    const L = Math.hypot(...f);
    b.applyForce(L > most ? f.map((x) => (x * most) / L) : f);
    // and its spin calmed
    b.angVel[0] *= 0.98;
    b.angVel[1] *= 0.98;
    b.angVel[2] *= 0.98;
  };
  body.forceGenerators.push(tk.gen);
  body.wake?.();
  m.tk = tk;
  m.focus ??= FOCUS_MAX;
  return { ok: true };
}

/**
 * A man taken hold of (Magic › Telekinesis on people): lifted off his feet to the hold point in
 * front of the caster (eased there, BODY_KG of him against what the caster can lift), helpless
 * while he is held (m.tkHeld: his own AI does not move him); let go, he drops; thrown, he flies
 * as a man thrown does (ai/thrown.js: through the air, into what is there, down, rolling; hurt by
 * it: sim/thrown.js), along the caster's aim.
 *
 * Where he is held (personHold): his middle (his centre of mass, PERSON_MID over his feet, as a
 * thrown man's: sim/thrown.js c) on the caster's aim, PERSON_HOLD m out (drawn in to him, a throw's run-up: as
 * before), and never lower than with his feet PERSON_LIFT over the floor he
 * was taken from. (It was the rigid bodies' hold, 2.2 m out at the caster's eyes less 0.2, with his
 * feet 1.2 m under it: aimed at a man's chest, the aim runs level, and he hung with his feet a hand's
 * breadth off the ground.)
 */
export const BODY_KG = 85;
export const PERSON_MID = 0.97;
export const PERSON_LIFT = 1.1;
export const PERSON_HOLD = 2.5;
/** Where a held man's middle is (tk: m.tk of a man). */
export function personHold(m, tk) {
  const e = eyeOf(m), d = aimOf(m);
  const r = tk.dist ?? PERSON_HOLD;
  const h = [e[0] + d[0] * r, e[1] + d[1] * r, e[2] + d[2] * r];
  h[1] = Math.max(h[1], tk.floor + PERSON_LIFT + PERSON_MID);
  return h;
}
export function grabPerson(m, target, { now = 0 } = {}) {
  const lv = tkLevel(m);
  if (!lv || !knows(m, 'telekinesisPerson')) return { ok: false, why: 'not learnt' };
  if (!target?.p || target.dead || target === m || target.aboard != null || target.inCar || target.tkHeld) return { ok: false, why: 'not him' };
  const e = eyeOf(m);
  if (Math.hypot(target.p[0] - e[0], target.p[1] + 1 - e[1], target.p[2] - e[2]) > RANGE) return { ok: false, why: 'too far' };
  if ((target.mass ?? BODY_KG) > MAX_KG[lv]) return { ok: false, why: `too heavy (he can lift ${MAX_KG[lv]} kg)` };
  if ((m.focus ?? FOCUS_MAX) < 10) return { ok: false, why: 'not enough focus' };
  release(m);
  m.tk = { person: target, level: lv, floor: target.p[1], t0: now, body: { mass: target.mass ?? BODY_KG } };
  target.tkHeld = m;
  target.path = null;
  target.anim = 'idle';
  m.focus ??= FOCUS_MAX;
  return { ok: true };
}

/** Let go: dropped, or thrown along his aim at `throw` m/s. */
export function release(m, o = {}) {
  const tk = m.tk;
  if (!tk) return null;
  if (tk.person) {
    const P = tk.person;
    m.tk = null;
    P.tkHeld = null;
    // into the air as a thrown man: down from where he is held (dropped), or flung along the aim
    const d = aimOf(m);
    const v = o.throw ? Math.min(o.throw, (MAX_KG[tk.level] * 12) / (P.mass ?? BODY_KG)) : 0;
    // (a flung body: sim/flung.js steps it, near the camera as a ragdoll; its record ai/thrown.js startFlung)
    startFlung(P, { v: [d[0] * v, d[1] * v + (v ? 1.5 : 0), d[2] * v], cause: 'telekinesis', from: tk.floor, stun: 2 }, P.stunnedUntil ?? 0);
    if (Math.hypot(d[0], d[2]) > 1e-6) P.thrown.dir = [d[0] / Math.hypot(d[0], d[2]), d[2] / Math.hypot(d[0], d[2])];
    return P;
  }
  const b = tk.body;
  const i = b.forceGenerators.indexOf(tk.gen);
  if (i >= 0) b.forceGenerators.splice(i, 1);
  m.tk = null;
  if (o.throw) {
    const d = aimOf(m);
    // what it gets: up to his strength's worth of impulse
    const v = Math.min(o.throw, (MAX_KG[tk.level] * 12) / b.mass);
    b.applyImpulse(d.map((x) => x * v * b.mass));
  }
  return b;
}

/** Holding: his focus drains with its mass; at none it drops. */
export function stepTelekinesis(m, dt) {
  const tk = m.tk;
  if (!tk) return;
  if (tk.person) {
    // held: lifted and carried to his hold (his middle on it: personHold), eased
    const P = tk.person, h = personHold(m, tk);
    const k = Math.min(1, dt * 4);
    P.p = [P.p[0] + (h[0] - P.p[0]) * k, P.p[1] + (h[1] - PERSON_MID - P.p[1]) * k, P.p[2] + (h[2] - P.p[2]) * k];
    m.focus = Math.max(0, (m.focus ?? FOCUS_MAX) - tk.body.mass * FOCUS_PER_KG_S * dt);
    if (m.focus <= 0 || m.dead || m.down || P.dead) release(m);
    return;
  }
  m.focus = Math.max(0, (m.focus ?? FOCUS_MAX) - tk.body.mass * FOCUS_PER_KG_S * dt);
  if (m.focus <= 0 || m.dead || m.down) release(m);
}
