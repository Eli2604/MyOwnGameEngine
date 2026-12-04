import { waterAtFeet } from './wading.js';
import { simRandom } from './rng.js';

/**
 * Afraid of water (docs/TODO.md, Animals): apes, monkeys and other water-shy animals keep off
 * water deeper than a paddle. A species says so with `waterShy`: the deepest water (m) it will
 * set a foot in (a gorilla wades to its shins, a cat not past its paws). What swims keeps doing
 * so (no field: a dog to its own depth, sim/dogs.js; deer, horses, elephants).
 *
 *  - Its goals and its ways are kept dry (dryGoal, dryWay: as the patrol dog's casts,
 *    sim/dogs.js castGoal/dryWay): a river or a pool bounds its range.
 *  - Fleeing, it goes along the bank and not through it (bankSteer: the way it wants, turned to
 *    the side that stays dry; that side kept while the bank lasts, so it does not dither).
 *  - Strolling, it stops at the edge, hesitates and calls (shyStep: a 'bankCall' event), and
 *    turns back.
 *
 *   depthAt(sim, x, z, y)                 the water's depth over the ground there (0: dry)
 *   dryWay(sim, p, g, max)                the ground from p to g, every metre, no deeper than max
 *   dryGoal(sim, p, c, r0, r1, max)       a spot r0..r1 m from c with a dry way to it, or null
 *   bankSteer(sim, a, dir, max, look)     { dir, wet (the straight way was), stuck }
 *   shyStep(sim, a, goal, S, fleeing)     the goal to move to this step, or null (it stands at the edge)
 */
export const PADDLE = 0.15;

/** The floor at (x, z) from y (the bed under water) and the water over it: { y, depth }; y null off the ground. */
export function depthAt(sim, x, z, y) {
  const ai = sim.ai;
  const fy = ai?.floorAt ? ai.floorAt(x, z, y + 1.5) : y;
  // (no floor found under it: the bed deeper than is looked for; water there is deep water)
  if (fy == null) return { y: null, depth: waterAtFeet(sim.world, x, z, y - 3) ? 99 : 0 };
  const W = waterAtFeet(sim.world, x, z, fy);
  return { y: fy, depth: W ? W.depth : 0 };
}

/** The ground from p to g (every `step` m) no deeper under water than max: a way a water-shy animal takes. */
export function dryWay(sim, p, g, max = PADDLE, step = 1) {
  const L = Math.hypot(g[0] - p[0], g[2] - p[2]);
  const n = Math.max(1, Math.ceil(L / step));
  let y = p[1];
  for (let i = 1; i <= n; i++) {
    const x = p[0] + ((g[0] - p[0]) * i) / n, z = p[2] + ((g[2] - p[2]) * i) / n;
    const D = depthAt(sim, x, z, y);
    if (D.y == null || D.depth > max) return false;
    y = D.y;
  }
  return true;
}

/** A spot r0..r1 m from c, the way to it from p dry: [x, y, z], or null (none in `tries`). */
export function dryGoal(sim, p, c, r0, r1, max = PADDLE, tries = 8, rand = simRandom) {
  for (let k = 0; k < tries; k++) {
    const a = rand() * Math.PI * 2, r = r0 + rand() * (r1 - r0);
    const g = [c[0] + Math.cos(a) * r, p[1], c[2] + Math.sin(a) * r];
    if (!dryWay(sim, p, g, max)) continue;
    const D = depthAt(sim, g[0], g[2], p[1]);
    if (D.y != null) g[1] = D.y;
    return g;
  }
  return null;
}

const TURNS = [0, 0.5, 1.0, 1.5, 2.1];
/**
 * The way to go for an animal at a.p that wants to go dir ([x, z], unit) and will not go into
 * water deeper than max: dir itself where the ground `look` m ahead is dry, else turned along the
 * bank (to its side a.bankSide: the nearer to dir the first time, kept while the bank lasts).
 * { dir, wet, stuck }.
 */
export function bankSteer(sim, a, dir, max = PADDLE, look = 1.5) {
  const p = a.p;
  const wetAt = (dx, dz) => {
    for (const k of [0.5, 1]) {
      const D = depthAt(sim, p[0] + dx * look * k, p[2] + dz * look * k, p[1]);
      if (D.depth > max) return true;
    }
    return false;
  };
  if (!wetAt(dir[0], dir[1])) return { dir, wet: false, stuck: false };
  const sides = a.bankSide ? [a.bankSide, -a.bankSide] : [1, -1];
  for (const turn of TURNS.slice(1))
    for (const s of sides) {
      const c = Math.cos(turn * s), n = Math.sin(turn * s);
      const d = [dir[0] * c + dir[1] * n, -dir[0] * n + dir[1] * c];
      if (wetAt(d[0], d[1])) continue;
      a.bankSide = s;
      return { dir: d, wet: true, stuck: false };
    }
  return { dir, wet: true, stuck: true };
}

/**
 * A water-shy animal's step towards goal (sim/animals.js move): the goal itself where its way is
 * dry; fleeing (or hunting), a goal along the bank; strolling, null: it stands at the edge,
 * looking over the water, and calls (its caller's own patience then drops the goal). a.bank:
 * { at (when it came to the edge), until (it hesitates till then), wet, called }.
 */
export function shyStep(sim, a, goal, S, fleeing, speed = 1, dt = 0.05) {
  const w = sim.world;
  const now = w.time ?? 0;
  const max = S.waterShy * (a.size ?? 1);
  const dx = goal[0] - a.p[0], dz = goal[2] - a.p[2];
  const L = Math.hypot(dx, dz);
  if (L < 1e-3) return goal;
  const dir = [dx / L, dz / L];
  const B = (a.bank ??= { at: -1e9, until: -1e9, lookT: -1e9, wet: false, dir: null });
  // (the bank felt for a few times a second, not every step)
  // (in a hurry: every step, and further ahead: it must not run on into it between two looks)
  if (now - B.lookT >= (speed > 2 ? 0 : 0.15) || now < B.lookT || !B.dir || (B.dir[0] * dir[0] + B.dir[1] * dir[1] < 0.3 && !B.wet)) {
    B.lookT = now;
    const look = Math.max(0.8, Math.min(4, speed * 0.4 + S.shoulder, L + 0.3));
    const st = bankSteer(sim, a, dir, max, look);
    if (st.wet && !B.wet && now - B.at > 4) {
      // come to the edge: it checks, and calls (shorter in a fright)
      B.at = now;
      B.until = now + (fleeing ? 0.35 : 1.2 + (a.seed ?? 0.5));
      a.bankCalls = (a.bankCalls ?? 0) + 1;
      w.events?.push({ type: 'bankCall', pos: a.p.slice(), time: now, species: a.species, fleeing: !!fleeing });
    }
    if (!st.wet && now - B.at > 3) a.bankSide = 0;
    B.wet = st.wet;
    B.stuck = st.stuck;
    B.dir = st.dir;
    B.want = dir;
  }
  if (!B.wet) {
    // (the way looks dry, the next step is not: a pool right at its feet)
    if (depthAt(sim, a.p[0] + dir[0] * Math.min(L, Math.max(0.3, speed * dt)), a.p[2] + dir[1] * Math.min(L, Math.max(0.3, speed * dt)), a.p[1]).depth <= max) return goal;
    B.wet = true;
    B.want = dir;
    B.stuck = true;
    B.lookT = -1e9;
  }
  // (at the edge: facing the water)
  if (now < B.until || B.stuck || !fleeing) {
    a.yaw = Math.atan2(B.want[0], B.want[1]);
    a.speed = 0;
    a.atBank = now;
    return null;
  }
  // (and never a step into it)
  const st = Math.max(0.3, speed * dt);
  if (depthAt(sim, a.p[0] + B.dir[0] * st, a.p[2] + B.dir[1] * st, a.p[1]).depth > max) {
    a.speed = 0;
    return null;
  }
  return [a.p[0] + B.dir[0] * 3, goal[1], a.p[2] + B.dir[1] * 3];
}
