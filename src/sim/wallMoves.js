import { planWall, startWall, stepWall, gripOf, wallSkill, WALL } from '../ai/wallMoves.js';
import { rootAt, MOVES, LIMITS } from '../ai/parkour.js';
import { stepKnocked } from '../ai/melee.js';
import { experienceOf } from '../ai/experience.js';
import { solidAt } from './brass.js';
import { fling } from './flung.js';
import { bodyLanding } from './impact.js';
import { emit } from './events.js';
import { simRandom } from './rng.js';
import { bargeThrough } from './crush.js';

/**
 * The parkour wall moves in the world (PLAN3 FB; the logic: ai/wallMoves.js): the grip a wall
 * gives, the fall when a move fails, and the runners of a course (library/models/wallRunner.json).
 *
 *  - wallGrip(sim, x, y, z, wet): μ of the wall's voxel there: its material (ai/wallMoves.js GRIP), wet
 *    by its own moisture, by the rain falling (the weather's rain), or as told (a wall hosed down).
 *  - failWall(sim, m): a move that failed (stepWall 'fail'): he goes as a body from where his foot
 *    slipped or his hands missed (sim/flung.js fling: through the air, onto the ground, the anatomy's
 *    injuries by the height and what he lands on; a ragdoll near the camera).
 *  - Runners (stepWallRunners): each runs his lane again and again: from his mark at a run along
 *    his heading, the move the wall and the ground ahead allow him (planWall, his own move wanted),
 *    by its odds and his judgement tried or declined; done, he walks back round by his return lane
 *    (down off a ledge, up onto his platform: the drops and the mantle of ai/parkour.js); fallen, he
 *    lies, gets up, is whole again (a training course) and walks back. Events: 'wallMove' { kind,
 *    ok, odds, mu, why } as he starts and as it ends. A runner whose move is 'barge' runs straight on into a thin wall
 *    ahead (FEAT-363, sim/crush.js bargeThrough): through it at a run (R.broke), stopped at a walk (R.stopped).
 *
 * No runners in the world: stepWallMoves returns at once.
 */
export const RUNNER = { walk: 1.5, accel: 6, runUp: 1.2, give: 9, lane: 1.6 };

/** The friction of the wall at a point (ai/wallMoves.js gripOf); wet: 0..1 forced (null: the world's). */
export function wallGrip(simOrWorld, x, y, z, wet = null) {
  const w = simOrWorld.world ?? simOrWorld;
  const s = solidAt(w, x, y, z);
  let k = wet;
  if (k == null) {
    k = Math.min(1, Math.max(0, (simOrWorld.weather ?? w.weather)?.rain ?? 0) / 2);
    const i = w.voxelAt?.(x, y, z) ?? -1;
    if (i >= 0 && w.moist) k = Math.max(k, Math.min(1, w.moist[i] * 2));
  }
  return gripOf(s?.mat ?? 'brick', k);
}
const solidFn = (w) => (x, y, z) => !!solidAt(w, x, y, z);

/** A wall move that failed: down as a body from where it went wrong. */
export function failWall(sim, m) {
  const W = m.wallMove, w = sim.world, now = w.time ?? 0;
  if (!W) return null;
  m.wallMove = null;
  m.animUntil = now;
  const v = W.v ?? [0, 0, 0], away = W.away ?? [0, 0];
  // off the wall a little, what speed he had kept, tipping over backwards (his feet went first)
  const rec = fling(sim, m, { v: [v[0] * 0.6 + away[0] * 1.2, Math.min(1.5, v[1] * 0.5), v[2] * 0.6 + away[1] * 1.2], spin: W.kind === 'wallFlip' ? 3.2 : 2.2, tilt: -0.5, cause: 'fall', stun: 1.8, at: [m.p[0], m.p[1] + 0.95, m.p[2]], from: W.from });
  emit(w, { type: 'wallMove', pos: m.p.slice(), time: now, kind: W.kind, ok: false, odds: W.odds, mu: W.mu, why: W.why, by: m.name ?? null, name: `${WALL[W.kind].label}: ${W.why}` });
  return rec;
}

/** Every simulation step: the course's runners (nothing when there are none). */
export function stepWallMoves(sim, dt) {
  const w = sim.world;
  if (w.wallRunN !== w.enemies.length) {
    w.wallRunN = w.enemies.length;
    w.wallRunners = w.enemies.some((e) => e.wallRunner);
  }
  if (w.wallRunners) stepWallRunners(sim, dt);
}

/** The runners: wait, run, the move, the run out, back to the mark. */
export function stepWallRunners(sim, dt) {
  const w = sim.world, now = w.time;
  const solid = solidFn(w);
  for (const m of w.enemies) {
    const R = m.wallRunner;
    if (!R || m.dead) continue;
    if (!R.state) {
      const a = ((R.heading ?? 0) * Math.PI) / 180;
      R.dir = [Math.sin(a), Math.cos(a)];
      R.state = 'wait';
      R.until = now + (R.delay ?? 1);
      m.yaw = a;
      m.anim = 'idle';
    }
    m.moving = false;
    // down (fallen): lying, getting up; then whole again and back
    if (m.thrown || stepKnocked(m, now)) {
      R.state = 'fell';
      continue;
    }
    if (R.state === 'fell') {
      Object.assign(m, { health: 100, injuries: [], woundList: [], bleed: 0, limbs: undefined });
      R.state = 'back';
      R.way = backWay(m, R);
    }
    if (R.state === 'wait') {
      m.anim = 'idle';
      m.yaw = Math.atan2(R.dir[0], R.dir[1]);
      if (now >= R.until) (R.state = 'run'), (R.v = 0), (R.ran = 0);
      continue;
    }
    if (R.state === 'run') {
      // up to his speed; then, each step, what is ahead of him
      const top = R.speed ?? 5;
      R.v = Math.min(top, R.v + RUNNER.accel * dt);
      const P = R.ran >= RUNNER.runUp && R.move !== 'barge' ? planWall(solid, m, m.p, R.dir, R.v, { mu: (x, y, z) => wallGrip(sim, x, y, z, R.wet || null) }, { want: R.move }) : null;
      if (P) {
        // his judgement: a move with poor odds a seasoned man leaves alone (R.dare: he tries anyway)
        const J = experienceOf(m).judgement ?? 0.75;
        if (!R.dare && P.odds < 0.35 && simRandom() < J) {
          emit(w, { type: 'wallMove', pos: m.p.slice(), time: now, kind: P.kind, ok: null, odds: P.odds, mu: P.mu, why: P.why, by: m.name ?? null, name: `${WALL[P.kind].label} declined: ${P.why || 'not sure of it'}` });
          R.state = 'back';
          R.way = backWay(m, R);
          continue;
        }
        startWall(m, P, R.dir, now, simRandom);
        R.state = 'move';
        emit(w, { type: 'wallMove', pos: m.p.slice(), time: now, kind: P.kind, ok: null, start: true, odds: P.odds, mu: P.mu, by: m.name ?? null, name: `${WALL[P.kind].label} (${Math.round(P.odds * 100)}%)` });
        continue;
      }
      // nothing for him: on, to the end of his run-up (or the edge of his floor)
      const nx = m.p[0] + R.dir[0] * R.v * dt, nz = m.p[2] + R.dir[1] * R.v * dt;
      const fy = floorAt(sim, nx, nz, m.p[1]);
      // (barge: a thin wall ahead (plasterboard, a 2 cm partition) run through by the one failure rule, sim/crush.js
      // bargeThrough: through at what speed the wall leaves him, or stopped by it and back)
      if (R.move === 'barge' && (solid(nx, m.p[1] + 1, nz) || solid(nx + R.dir[0] * 0.3, m.p[1] + 1, nz + R.dir[1] * 0.3))) {
        const B = bargeThrough(sim, m, R.dir, R.v);
        if (B?.through) {
          R.v = Math.max(0.5, B.v);
          R.broke = (R.broke ?? 0) + 1;
          R.ran = Math.min(R.ran, RUNNER.give - 3); // (on through it, a few metres more)
          continue;
        }
        if (B) R.stopped = (R.stopped ?? 0) + 1;
      }
      if (R.ran > RUNNER.give || fy == null || Math.abs(fy - m.p[1]) > 0.45 || solid(nx + R.dir[0] * 0.3, m.p[1] + 1, nz + R.dir[1] * 0.3)) {
        R.state = 'back';
        R.way = backWay(m, R);
        continue;
      }
      m.p = [nx, fy, nz];
      R.ran += R.v * dt;
      Object.assign(m, { anim: 'run', moving: true, speed: R.v, yaw: Math.atan2(R.dir[0], R.dir[1]) });
      continue;
    }
    if (R.state === 'move') {
      const W = m.wallMove, kind = W?.kind;
      const st = stepWall(m, dt);
      m.moving = true;
      if (st === 'fail') {
        failWall(sim, m);
        R.fails = (R.fails ?? 0) + 1;
        R.state = 'fell';
      } else if (st === 'done') {
        const fy = floorAt(sim, m.p[0], m.p[2], m.p[1]);
        if (fy != null) m.p[1] = fy;
        bodyLanding(sim, m, { height: kind === 'wallFlip' ? 1.1 : 0.6, name: WALL[kind].label });
        emit(w, { type: 'wallMove', pos: m.p.slice(), time: now, kind, ok: true, odds: W.odds, mu: W.mu, by: m.name ?? null, name: `${WALL[kind].label} – landed` });
        R.done = (R.done ?? 0) + 1;
        R.state = 'out';
        R.until = now + 0.5;
        m.anim = 'idle';
      }
      continue;
    }
    if (R.state === 'out') {
      m.anim = 'idle';
      if (now >= R.until) (R.state = 'back'), (R.way = backWay(m, R));
      continue;
    }
    if (R.state === 'back') {
      if (walkWay(sim, m, R, dt, solid)) continue;
      R.state = 'wait';
      R.until = now + (R.every ?? 3);
    }
  }
}

/** The floor under (x, z) near height y (the AI's, else the world's voxels). */
function floorAt(sim, x, z, y) {
  const f = sim.ai?.floorAt?.(x, z, y + 0.5) ?? null;
  if (f != null) return f;
  // (deeper than the AI looks, 3 m: a high ledge's drop: down the voxels to 5 m under him)
  const w = sim.world;
  for (let t = y - 2.4; t > y - 5; t -= 0.1) if (solidAt(w, x, t, z)) return Math.ceil(t / w.h) * w.h;
  return null;
}
/** His way back to his mark: out to his return lane (beside his run, R.lane m to R.laneSide), along it, in to the mark. */
function backWay(m, R) {
  const h = m.home ?? m.p, s = R.laneSide ?? -1, off = R.lane ?? RUNNER.lane;
  const nx = R.dir[1] * s * off, nz = -R.dir[0] * s * off;
  // (where he is, put across onto the lane; the mark's place on it; the mark)
  const dx = m.p[0] - h[0], dz = m.p[2] - h[2], along = dx * R.dir[0] + dz * R.dir[1];
  return [[h[0] + R.dir[0] * along + nx, h[2] + R.dir[1] * along + nz], [h[0] + nx, h[2] + nz], [h[0], h[2]]];
}
/**
 * A step along his way back (R.way: [[x, z], ...]): walking; a drop ahead jumped down (a roll from
 * 2 m: ai/parkour.js dropDown / dropRoll), a ledge ahead mantled or jump-climbed. → true while on it.
 */
function walkWay(sim, m, R, dt, solid) {
  const now = sim.world.time;
  // a drop or a climb under way: along its root path (ai/parkour.js)
  if (R.pk) {
    const T = R.pk;
    T.t += dt;
    const u = Math.min(1, T.t / T.dur);
    const [f, up] = rootAt(T.kind, u, T.geo);
    m.p = [T.from[0] + T.dir[0] * f, T.from[1] + up, T.from[2] + T.dir[1] * f];
    m.moving = true;
    if (u >= 1) {
      R.pk = null;
      m.animUntil = 0;
      const fy = floorAt(sim, m.p[0], m.p[2], m.p[1]);
      if (fy != null) m.p[1] = fy;
      if (T.kind.startsWith('drop')) bodyLanding(sim, m, { height: T.geo.h, roll: T.kind === 'dropRoll', name: T.kind });
    }
    return true;
  }
  const q = R.way?.[0];
  if (!q) return false;
  const dx = q[0] - m.p[0], dz = q[1] - m.p[2], d = Math.hypot(dx, dz);
  if (d < 0.12) {
    R.way.shift();
    return R.way.length > 0;
  }
  const dir = [dx / d, dz / d], s = Math.min(d, RUNNER.walk * dt);
  const nx = m.p[0] + dir[0] * s, nz = m.p[2] + dir[1] * s;
  m.yaw = Math.atan2(dir[0], dir[1]);
  // what is half a pace ahead: lower (a drop), higher (a ledge), or a wall he cannot pass (the way's next point then)
  const ax = m.p[0] + dir[0] * 0.35, az = m.p[2] + dir[1] * 0.35;
  const here = m.p[1], fa = floorAt(sim, ax, az, here), fh = solid(ax, here + 0.6, az) ? surfaceUp(solid, ax, az, here) : fa;
  const pk = (kind, geo) => {
    R.pk = { kind, t: 0, dur: MOVES[kind].dur, geo: { ...MOVES[kind].geo, ...geo }, from: m.p.slice(), dir };
    Object.assign(m, { anim: kind, animT: now, animDur: MOVES[kind].dur, animUntil: now + MOVES[kind].dur });
    return true;
  };
  if (fh != null && fh - here > 0.45) {
    const h = fh - here;
    // (the point just the other side of the edge he came down off: near enough)
    if (d < 0.9) return R.way.shift(), R.way.length > 0;
    if (h <= LIMITS.mantle[1]) return pk('mantle', { pre: 0.3, h });
    if (h <= LIMITS.climb[1]) return pk('climbJump', { pre: 0.35, h });
    R.way.shift(); // (too high: not this way)
    return R.way.length > 0;
  }
  if (fa != null && here - fa > 0.5) {
    const h = here - fa;
    return pk(h >= 2 ? 'dropRoll' : 'dropDown', { pre: 0.3, h });
  }
  m.p = [nx, floorAt(sim, nx, nz, here) ?? here, nz];
  Object.assign(m, { anim: 'walk', moving: true, speed: RUNNER.walk });
  return true;
}
/** The top of what is solid at (x, z) from y up (m; at most 2.6 m of it: else Infinity). */
function surfaceUp(solid, x, z, y) {
  let t = y + 0.05;
  while (solid(x, t, z)) {
    t += 0.05;
    if (t - y > 2.6) return Infinity;
  }
  return t - 0.025;
}
export { wallSkill };
