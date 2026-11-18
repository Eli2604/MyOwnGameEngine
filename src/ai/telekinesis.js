import { knows } from './skills.js';
import { FOCUS_MAX } from './magic.js';

/**
 * Telekinesis (docs/plans/PLAN1.md 3b): a rigid body in sight (physics/body.js: debris, a crate, a part torn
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

/** Let go: dropped, or thrown along his aim at `throw` m/s. */
export function release(m, o = {}) {
  const tk = m.tk;
  if (!tk) return null;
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
  m.focus = Math.max(0, (m.focus ?? FOCUS_MAX) - tk.body.mass * FOCUS_PER_KG_S * dt);
  if (m.focus <= 0 || m.dead || m.down) release(m);
}
