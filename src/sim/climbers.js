import { climbLanes, startAIClimb, stepAIClimb } from '../ai/climbAI.js';
import { rockFrame } from '../ai/climb.js';

/**
 * The climbers of a scene (models/climber.js): each at the foot of a lane of the nearest rock,
 * up it (ai/climbAI.js: his pose drawn by render/enemies.js), a rest on top, an abseil down its
 * face, and again. A climber is held (guardCtl): no guard or squad AI moves him.
 *   e.climber: { lane, rest, state: 'base' | 'climb' | 'top' | 'down', t, rec, ln }
 */
export const ABSEIL_T = 6;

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
      if ((C.t -= dt) <= 0) {
        if (startAIClimb(e, C.rec, C.ln, w.time)) C.state = 'climb';
        else C.t = 2;
      }
    } else if (C.state === 'climb') {
      const r = stepAIClimb(e, dt);
      if (r === 'top') {
        C.state = 'top';
        C.t = C.rest ?? 4;
        e.anim = 'mantle';
        C.top = e.p.slice();
      } else if (r === 'fell') {
        C.state = 'base';
        C.t = 3;
        e.anim = 'idle';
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
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
