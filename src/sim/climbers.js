import { climbLanes, startAIClimb, stepAIClimb, readRoute } from '../ai/climbAI.js';
import { PLAN } from '../ai/climbPlan.js';
import { rockFrame } from '../ai/climb.js';
import { bodyLanding } from './impact.js';

/**
 * The climbers of a scene (library/models/climber.json): each at the foot of a lane of the nearest rock,
 * up it (ai/climbAI.js: his pose drawn by render/enemies.js), a rest on top, an abseil down its
 * face, and again. A climber is held (guardCtl): no guard or squad AI moves him. One who comes
 * off falls limp (ai/climbAI.js: a ragdoll in render/enemies.js), lands (sim/impact.js
 * bodyLanding: hurt by the height), lies a moment and gets up, walks back to the foot of his
 * lane and goes again; hurt badly he stays down a long while first.
 *   e.climber: { lane, rest, state: 'base' | 'climb' | 'top' | 'down' | 'getUp' | 'hurt' | 'back', t, rec, ln }
 */
/** A climber off the rock: how long getting up takes, how long one badly hurt stays down (s), his walk back (m/s). */
export const FALLEN = { getUp: 1.6, hurt: 20, walk: 1.1 };
export const ABSEIL_T = 6;
/** The longest he stands reading the wall before he gets on anyway (s). */
export const READ_MAX = 12;

export function stepClimbers(sim, dt) {
  const w = sim.world;
  for (const e of w.enemies) {
    const C = e.climber;
    if (!C || e.dead) continue;
    if (!C.rec) {
      // his rock and his lane: the nearest rock, the lane that gets up nearest him
      let best = null, bd = Infinity;
      for (const rec of w.climbRocks ?? []) {
        const d = Math.hypot(rec.origin[0] - e.p[0], rec.origin[2] - e.p[2]);
        if (d < bd) (bd = d), (best = rec);
      }
      if (!best) continue;
      if (!best.holds && best.holdsPending) continue; // (its holds being found off the main thread: models/climbHolds.js)
      C.rec = best;
      const lanes = climbLanes(best, 'regular').filter((l) => l.ok);
      if (!lanes.length) {
        C.rec = null;
        continue;
      }
      const F = rockFrame(best);
      C.ln = C.lane >= 0 ? lanes[Math.min(C.lane, lanes.length - 1)] : lanes.sort((a, b) => dist(F.toWorld([a.x, 0, 0.75]), e.p) - dist(F.toWorld([b.x, 0, 0.75]), e.p))[0];
      C.state = 'base';
      C.t = 1.5;
      atBase(e, C);
    }
    const F = rockFrame(C.rec);
    if (C.state === 'base') {
      e.anim = 'idle';
      // reading the wall from its foot: his whole route planned (ai/climbPlan.js, in a worker in the
      // browser; kept on the rock, so read once), looking up it; then up it
      C.read ??= readRoute(e, C.rec, C.ln);
      if (C.read && !C.read.done) C.read.step(PLAN.budget);
      if (C.read?.done && C.read.result?.ok) e.climbPlan = { rec: C.rec, res: C.read.result, i: 0 };
      e.lookAt = C.state === 'base' && C.t > 0.3 ? F.toWorld([C.ln.x, Math.min(C.rec.spec.h, 1.6 + C.t), 0]) : null;
      C.t -= dt;
      if (C.t <= 0 && (!C.read || C.read.done || C.t < -READ_MAX)) {
        e.lookAt = null;
        if (startAIClimb(e, C.rec, C.ln, w.time, C.read?.done ? C.read.result : null)) {
          C.state = 'climb';
          C.read = null;
        } else C.t = 2;
      }
    } else if (C.state === 'climb') {
      const r = stepAIClimb(e, dt);
      if (r === 'top') {
        C.state = 'top';
        C.t = C.rest ?? 4;
        e.anim = 'idle'; // (the top-out done on the rock, ai/climbAI.js topOutStep: not the parkour mantle again on the top)
        C.top = e.p.slice();
        e.climbPlan = null;
      } else if (r === 'fell') {
        // landed: hurt by the height he fell (the first 2 m are nothing much)
        const h = e.climbFall?.from ?? 0;
        bodyLanding(sim, e, { height: h, damage: true, name: 'a climber falling' });
        if (h > 2) {
          if (sim.ai?.damage) sim.ai.damage(e, (h - 2) * 13);
          else e.health = (e.health ?? 100) - (h - 2) * 13;
        }
      } else if (r === 'up') {
        e.climbPlan = null;
        // (where he got up: out of the rock, FEAT-267)
        standClear(w.climbRocks, e.p);
        C.state = e.anim === 'woundedDown' ? 'hurt' : 'getUp';
        C.t = C.state === 'hurt' ? FALLEN.hurt : FALLEN.getUp;
      }
    } else if (C.state === 'hurt') {
      e.anim = 'woundedDown';
      if ((C.t -= dt) <= 0) {
        C.state = 'getUp';
        C.t = FALLEN.getUp;
        e.anim = 'getUp';
      }
    } else if (C.state === 'getUp') {
      if ((C.t -= dt) <= 0) C.state = 'back';
    } else if (C.state === 'back') {
      // back to the foot of his lane, on foot
      const b = F.toWorld([C.ln.x, 0, Math.max(0.75, clearOut(C.rec.spec, 0))]);
      const dx = b[0] - e.p[0], dz = b[2] - e.p[2];
      const d = Math.hypot(dx, dz);
      if (d < 0.08) {
        C.state = 'base';
        C.t = 2;
        atBase(e, C);
      } else {
        const s = Math.min(d, FALLEN.walk * dt);
        e.p = [e.p[0] + (dx / d) * s, b[1], e.p[2] + (dz / d) * s];
        e.yaw = Math.atan2(dx, dz);
        e.anim = 'walk';
        e.moving = true;
      }
    } else if (C.state === 'top') {
      if ((C.t -= dt) <= C.rest - 1.2) e.anim = 'idle';
      if (C.t <= 0) {
        C.state = 'down';
        C.t = 0;
      }
    } else if (C.state === 'down') {
      // down the face on a rope: from the lip to its foot, facing the rock
      C.t += dt;
      const S = C.rec.spec;
      const k = Math.min(1, C.t / ABSEIL_T);
      const y = S.h * (1 - k);
      // (under an overhang he hangs free below its lip, clear of the rock all down him)
      const q = F.toWorld([C.ln.x, y, abseilOut(S, y)]);
      const out = F.dirToWorld([0, 0, 1]);
      e.p = [q[0], q[1] - 0.9 * (1 - k) * 0, q[2]];
      e.yaw = Math.atan2(-out[0], -out[2]);
      e.anim = k < 1 ? 'rappel' : 'idle';
      if (k >= 1) {
        C.state = 'base';
        C.t = 2.5;
        atBase(e, C);
      }
    }
  }
}

/**
 * How far out from the face's foot a man stands, at height y of his feet, clear of the rock up to his
 * head: a slab or a vertical face only at his feet; an overhang juts out over him the higher it goes.
 */
export function clearOut(S, y = 0, clear = 0.4) {
  const t = Math.tan(S.lean);
  return t > 0 ? Math.max(y * t + clear, (y + 1.85) * t + clear * 0.75) : y * t + clear;
}
/** A man standing: his body's half-depth and height (m), kept out of a rock (standClear). */
export const STAND = { r: 0.25, h: 1.8 };
/**
 * A man standing at p (his feet, world; changed in place) kept out of the rocks (FEAT-267): where his body (a column r
 * thick from his feet to his head) is in one's solid (in front of its back, within its width and height), he is moved
 * out along its face's normal (across the ground) until it is clear at every height of him: off the foot of a slab
 * he dropped down, from under an overhang. → whether he was moved.
 */
export function standClear(rocks, p, { r = STAND.r, h = STAND.h } = {}) {
  let moved = false;
  for (const rec of rocks ?? []) {
    const S = rec.spec;
    if (!S) continue;
    const W = rockFrame(rec);
    const q = W.toLocal(p);
    if (Math.abs(q[0]) > S.w / 2 + r || q[1] + h < 0 || q[1] > S.h) continue;
    const t = Math.tan(S.lean), c = Math.cos(S.lean);
    // (his lowest and highest heights against it: the face's furthest out there)
    const y0 = Math.max(0, q[1]), y1 = Math.min(S.h, q[1] + h);
    const need = Math.max(y0 * t, y1 * t) + r / c;
    const back = Math.min(y0 * t, y1 * t) - (S.depth ?? 0.3) / c - r / c;
    if (q[2] >= need || q[2] <= back) continue;
    // (out the nearer side: in front of its face, or behind a free-standing board)
    const w = W.toWorld([q[0], q[1], need - q[2] <= q[2] - back || !rec.free ? need + 0.01 : back - 0.01]);
    p[0] = w[0];
    p[2] = w[2];
    moved = true;
  }
  return moved;
}
/** Abseiling at height y: down a slab or a wall against it; under an overhang hanging free from the lip. */
export function abseilOut(S, y) {
  const t = Math.tan(S.lean);
  return t > 0 ? Math.max(clearOut(S, y, 0.45), S.h * t + 0.35) : y * t + 0.45;
}

function atBase(e, C) {
  const F = rockFrame(C.rec);
  const b = F.toWorld([C.ln.x, 0, Math.max(0.75, clearOut(C.rec.spec, 0))]);
  const out = F.dirToWorld([0, 0, 1]);
  e.p = b;
  e.yaw = Math.atan2(-out[0], -out[2]);
  e.moving = false;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
