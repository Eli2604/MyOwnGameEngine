/**
 * Parkour wall moves (PLAN3 FB), beside the vaults and climbs of ai/parkour.js (its
 * probes and its curve, `surface`, `clear`, `mono`): pure logic, no three.js. The runners of a
 * course (sim/wallMoves.js, library/models/wallRunner.json) and the player's Space at a run (player/walk.js) use
 * the same plan, the same path and the same odds; operator/rig.js has a clip for each.
 *
 *  - the wall run: along a wall a few steps, the body tilted into it, over a gap or just along it;
 *  - the wall flip: up the wall two steps and a back flip off it, a half turn out of it, to land
 *    facing the way he came;
 *  - the tic-tac: a foot on one wall to push off up to the ledge of another (higher than a jump
 *    climb reaches: ai/parkour.js LIMITS.climb);
 *  - the cat leap: a jump over a gap to a wall's edge, the hands on it, the feet on its face, and
 *    the climb-up.
 *
 * Contact physics. A foot on a wall holds by friction: μ (GRIP: the wall's material; wet, most of
 * it gone) × the push into the wall. `footPush`: the foot stops his speed into the wall (and the
 * leg adds its own); friction turns at most μ of that impulse upward, never more than a leg can
 * give (LEG). The wall run (`planWallRun`): each step's push into the wall carries a share of his
 * weight (μ·jₙ / g·t_step), so he falls slower than free (g_eff) for as many steps as his skill
 * gives him: the faster and the rougher the wall, the further. The flip needs `WALL.wallFlip.need`
 * m/s of lift for the time to turn over; the tic-tac adds 0.9·v²/2g to the jump climb's reach; the cat
 * leap's range is the jump's flight to where his hands meet the edge.
 *
 * `planWall(solid, m, p, dir, speed, env)`: the move the wall and the ground ahead allow him (his
 * skill: ai/skills.js; his wounds and load: ai/parkour.js ability), its geometry, how long it
 * takes and the chance it works (`odds`: his level, the margin the physics leaves, the grip).
 * `startWall` / `stepWall`: carried along its path (`wallRoot`: forward, up, sideways, the turn);
 * a move that fails (decided at the start: `failAt`) ends where the foot slips or the hands miss:
 * the caller lets him fall from there as a body (sim/flung.js).
 *
 * FEAT-27 (the numbers: src/files/rules/wallMoves.json). A wall need not be straight: `wallFace`
 * samples its face along the run (a gentle curve or an angle), the run's root keeps BODY off it and
 * his heading turns with it (`wallRoot`). `wallContacts(kind, u, g)`: where his hands and feet are on
 * the wall (its surface, the edge of a ledge) and how much each holds at u, by the clips' contact
 * phases: operator/rig.js fitWall solves the limbs onto them. `pickWallFlip`: the flip as an evade.
 * The moves as links of the squads' route grid: ai/wallLinks.js.
 */
import { mono, surface, clear, STEP, LIMITS, ability } from './parkour.js';
import { knows } from './skills.js';
import RULES from '../files/rules/wallMoves.json' with { type: 'json' };

export const WALL_RULES = RULES;

const G = 9.81;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sm = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

/** A shoe's friction on a wall by its material (dry). */
export const GRIP = {
  brick: 0.85, concrete: 0.8, sandstone: 0.8, stone: 0.72, ashlar: 0.7, hillRock: 0.72, basalt: 0.66, bedrock: 0.7, bark: 0.7,
  wood: 0.6, oak: 0.6, pine: 0.6, plaster: 0.55, tiles: 0.42, ceramic: 0.4, steel: 0.45, steelProfile: 0.45, deckSteel: 0.5, aluminium: 0.4, glass: 0.32, plastic: 0.4,
  default: 0.6,
};
/** How much of it is left on a wet wall (smooth ones lose the most). */
export const WET_K = 0.55;
/** μ of a wall of `material`, wet 0 (dry) .. 1 (running wet). */
export function gripOf(material, wet = 0) {
  const mu = GRIP[material] ?? GRIP.default;
  const k = mu < 0.5 ? WET_K - 0.15 : WET_K;
  return mu * (1 - (1 - k) * clamp(wet, 0, 1));
}

/** The most lift a leg gives off a wall (m/s), the pace of the steps on it (s), his body's clearance from it (m). */
export const LEG = 3.4, WALL_STEP = 0.25, BODY = 0.32;
export const WALL = {
  wallRun: { label: 'Wall run', minSpeed: 3.2, minWall: 1.9, reach: 1.0, pre: 0.5, post: 0.8 },
  wallFlip: { label: 'Wall flip', dur: 1.3, minSpeed: 2.6, maxSpeed: 6.5, minWall: 1.6, need: 2.5, range: 1.7 },
  ticTac: { label: 'Tic-tac', dur: 1.7, minSpeed: 3.0, maxH: 3.0, range: 2.3, side: 1.5 },
  catLeap: { label: 'Cat leap', dur: 2.0, minSpeed: 3.0, maxGap: 4.2, minH: 0.5, maxH: 1.7, range: 0.7 },
};
export const WALL_KINDS = Object.keys(WALL);
/** How good he is at it (1 a veteran): his level, his fitness. */
const LEVEL_K = { recruit: 0.72, regular: 0.88, veteran: 1, elite: 1.1 };
export const wallSkill = (m) => (LEVEL_K[m?.skill] ?? LEVEL_K.regular) * (0.9 + 0.2 * clamp(Number.isFinite(m?.fitness) ? m.fitness : 0.5, 0, 1));

/* ---------------- the physics ---------------- */
/** The lift (m/s) a foot planted on a wall gives a man coming at it at vn m/s (into the wall), friction μ. */
export function footPush(vn, mu) {
  return Math.min(LEG, mu * (1.3 * Math.max(0, vn) + 1.5));
}
/**
 * A wall run at v m/s along a wall of friction μ by a man of skill k: { len (m he can run on it),
 * T (s), steps, rise (m, the highest he gets), endUp (m above where he started, as he leaves it),
 * support (the share of his weight the wall carries) }.
 */
export function planWallRun(v, mu, k = 1) {
  const jn = 0.9 + 0.12 * v; // (m/s into the wall each step: his lean and his leg)
  const support = Math.min(0.8, (mu * jn) / (G * WALL_STEP));
  const geff = G * (1 - support);
  const vy0 = Math.min(2.4, footPush(v * 0.34, mu)); // (he comes at it at some 20°)
  const maxSteps = k >= 1.05 ? 5 : k >= 0.95 ? 4 : 3;
  const T = Math.min((2 * vy0) / geff, maxSteps * WALL_STEP);
  const tp = Math.min(T, vy0 / geff);
  return { len: v * T * 0.92, T, steps: Math.max(0, Math.ceil(T / WALL_STEP - 1e-6)), rise: vy0 * tp - 0.5 * geff * tp * tp, endUp: Math.max(0, vy0 * T - 0.5 * geff * T * T), support };
}
/** The highest ledge a tic-tac reaches (m above his floor): the jump climb's, and what the push off the wall adds. */
export function ticTacReach(v, mu, climb = LIMITS.climb[1]) {
  const vy = footPush(v * 0.6, mu);
  return climb + (0.9 * vy * vy) / (2 * G);
}
/** How far a cat leap carries (m, from the edge he jumps off to the wall's face), its edge h m above his floor, at v m/s. */
export function catLeapRange(v, h = 0) {
  const vy = 3.0, dy = h - 1.3; // (his feet arrive 1.3 m under the edge his hands take)
  const disc = vy * vy - 2 * G * dy;
  if (disc < 0) return 0;
  return Math.min(WALL.catLeap.maxGap, v * ((vy + Math.sqrt(disc)) / G) * 0.9);
}

/* ---------------- what is there ---------------- */
const S = 0.05;
/** Across his way: [x, z] unit to side s (+1 / -1) of dir. */
export const perp = (dir, s = 1) => [dir[1] * s, -dir[0] * s];
/**
 * A wall beside p (feet) to side s of dir within reach m: { d (m to its face), side: s }, or null.
 * A wall: solid from his shins to over his head.
 */
export function sideWall(solid, p, dir, s, reach = WALL.wallRun.reach) {
  const [nx, nz] = perp(dir, s);
  for (let d = 0.15; d <= reach + 1e-6; d += S) {
    const x = p[0] + nx * d, z = p[2] + nz * d;
    if (!solid(x, p[1] + 1.0, z)) continue;
    const xi = x + nx * S, zi = z + nz * S;
    return solid(xi, p[1] + 0.45, zi) && solid(xi, p[1] + WALL.wallRun.minWall - 0.1, zi) ? { d, side: s } : null;
  }
  return null;
}
/**
 * The wall d m to side s of p, followed along dir (up to max m) while it goes on with room to run
 * beside it: { len (m), face: [[t, d], ...] (its distance at each step along the run), bent (it is
 * not straight) }. A face that comes nearer or goes further (a curve, an angle) is followed by up to
 * RULES.curve.bend m a step, no further from his line than RULES.curve.reach m.
 */
export function wallFace(solid, p, dir, s, d, max = 7) {
  const [nx, nz] = perp(dir, s), C = RULES.curve;
  const at = (x, z, e) => solid(x + nx * (e + 0.1), p[1] + 1.0, z + nz * (e + 0.1)) && solid(x + nx * (e + 0.1), p[1] + 1.7, z + nz * (e + 0.1)) && !solid(x + nx * Math.max(0, e - 0.25), p[1] + 1.0, z + nz * Math.max(0, e - 0.25));
  const face = [];
  let t = 0, e = d, bent = false;
  for (; t <= max; t += C.step) {
    const x = p[0] + dir[0] * t, z = p[2] + dir[1] * t;
    const s1 = (c) => solid(x + nx * c, p[1] + 1.0, z + nz * c);
    // (the face where it was; gone further off: found again within a bend; come nearer: as far in as it came, within a bend)
    let q = e;
    if (!s1(e)) {
      q = null;
      for (let c = e + S; c <= e + C.bend + 1e-6; c += S)
        if (s1(c)) {
          q = c;
          break;
        }
    } else if (s1(e - S)) {
      let c = e - S;
      while (c - S >= e - C.bend - 1e-6 && s1(c - S)) c -= S;
      q = s1(c - S) ? null : c;
    }
    if (q == null || q > C.reach || q < 0.15 || !at(x, z, q)) break;
    if (q !== e) bent = true;
    e = q;
    face.push([t, e]);
  }
  return { len: t, face, bent };
}
/** How far along dir (up to max m) the wall d m to side s goes on, with room to run beside it (wallFace's length). */
export function wallLength(solid, p, dir, s, d, max = 7) {
  return wallFace(solid, p, dir, s, d, max).len;
}
/** The face's distance and its slope (m per m along the run) at f m along it, from wallFace's samples. */
export function faceAt(S, f) {
  if (!S?.length) return [0, 0];
  if (S.length === 1) return [S[0][1], 0];
  let i = 0;
  while (i < S.length && S[i][0] < f) i++;
  if (i === 0) return [S[0][1], 0];
  if (i === S.length) return [S[S.length - 1][1], 0];
  const [t0, d0] = S[i - 1], [t1, d1] = S[i];
  const k = (d1 - d0) / (t1 - t0 || 1e-9);
  return [d0 + (f - t0) * k, k];
}
/**
 * The floor ahead of p along dir, out to range m: a gap (the floor gone more than 0.6 m down, back
 * again further on): { from, to (m; to: where there is floor again, or a wall's face), h (that
 * floor above his, m: a ledge when it is higher than a step), deep (m), room (to stand there) },
 * or null (no gap, or no far side within range).
 */
export function gapAhead(solid, p, dir, range = 6) {
  const y0 = p[1];
  let from = null, deep = 0;
  for (let t = 0.1; t <= range + 1e-6; t += S) {
    const x = p[0] + dir[0] * t, z = p[2] + dir[1] * t;
    const g = surface(solid, x, z, y0 + 0.05, 2.2, 4);
    const d = g - y0;
    if (from == null) {
      if (d > STEP) return null; // (something in his way before any gap)
      if (d < -0.6) from = t;
      continue;
    }
    if (d < -0.6) {
      deep = Math.max(deep, -d);
      continue;
    }
    // the far side: its top (a wall's face rising out of the gap: scanned up it)
    let top = g;
    if (top === Infinity) return null;
    const xi = x + dir[0] * 0.2, zi = z + dir[1] * 0.2;
    top = Math.max(top, surface(solid, xi, zi, top + 0.05, 2.4, 0.5));
    if (!Number.isFinite(top)) return null;
    return { from, to: t, h: top - y0, deep: deep || 0.6, room: clear(solid, xi + dir[0] * 0.2, zi + dir[1] * 0.2, top, 0.1, 1.7) };
  }
  return null;
}
/** A wall ahead of p within range m: { face (m), h (its top above his floor; Infinity: higher than 3.6 m), standable }, or null. */
export function wallAhead(solid, p, dir, range = 2.6) {
  for (let t = 0.15; t <= range + 1e-6; t += S) {
    const x = p[0] + dir[0] * t, z = p[2] + dir[1] * t;
    if (!solid(x, p[1] + 1.0, z)) continue;
    if (!solid(x, p[1] + 0.5, z)) return null; // (not a wall from the floor up)
    const xi = x + dir[0] * 0.1, zi = z + dir[1] * 0.1;
    let h = 1.0;
    while (h <= 3.6 && solid(xi, p[1] + h, zi)) h += S;
    if (h > 3.6) return { face: t, h: Infinity, standable: false };
    const xs = x + dir[0] * 0.45, zs = z + dir[1] * 0.45;
    return { face: t, h, standable: clear(solid, xs, zs, surface(solid, xs, zs, p[1] + h - 0.1, 0.6, 0.6), 0.1, 1.7) };
  }
  return null;
}

/** Is there anything in his way within range m ahead (from his shins to his head), or no floor to land on? */
export function blockedAhead(solid, p, dir, range) {
  for (let t = 0.2; t <= range + 1e-6; t += 0.1) {
    const x = p[0] + dir[0] * t, z = p[2] + dir[1] * t;
    if (solid(x, p[1] + 0.5, z) || solid(x, p[1] + 1.0, z) || solid(x, p[1] + 1.6, z)) return true;
  }
  const x = p[0] + dir[0] * range, z = p[2] + dir[1] * range;
  return Math.abs(surface(solid, x, z, p[1] + 0.05, 1, 1.2) - p[1]) > STEP;
}

/* ---------------- the plan ---------------- */
/**
 * The wall move open to m at p (feet) running along dir ([x, z] unit) at speed m/s, or null.
 * solid(x, y, z); env.mu(x, y, z): the friction of the wall at a point (default: brick, dry);
 * o.want: only this move; o.free: a wall run with no gap to cross too (the player's). →
 * { kind, geo, dur, odds, mu, why (what limits it) }.
 */
export function planWall(solid, m, p, dir, speed, env = {}, o = {}) {
  const a = ability(m ?? {});
  if (a.none || a.wounded) return null;
  const k = wallSkill(m);
  const muAt = env.mu ?? (() => GRIP.brick);
  const may = (kind) => (!o.want || o.want === kind) && knows(m, kind) && speed >= WALL[kind].minSpeed;
  const gap = may('wallRun') || may('catLeap') ? gapAhead(solid, p, dir, 6.5) : null;
  // the wall run: a wall beside him; over the gap ahead (or just along it)
  if (may('wallRun')) {
    for (const s of [1, -1]) {
      const W = sideWall(solid, p, dir, s);
      if (!W) continue;
      const R = WALL.wallRun, [nx, nz] = perp(dir, s);
      if (gap ? gap.from > R.pre + 0.6 || gap.h > STEP || !gap.room : !o.free) continue;
      const mu = muAt(p[0] + nx * (W.d + 0.1) + dir[0] * 1.0, p[1] + 1.0, p[2] + nz * (W.d + 0.1) + dir[1] * 1.0);
      const P = planWallRun(speed, mu, k);
      const pre = gap ? Math.max(0.15, gap.from - 0.25) : R.pre;
      const F = wallFace(solid, p, dir, s, W.d);
      const avail = F.len - pre;
      const need = gap ? gap.to + 0.35 - pre : Math.min(P.len, avail - 0.3);
      if (need < 0.8 || need > avail + 0.4) continue;
      if (!gap && blockedAhead(solid, p, dir, pre + need + R.post + 0.3)) continue; // (something in his way)
      const margin = P.len / need;
      const odds = clamp(0.97 * Math.min(1, k) * sm((margin - 0.8) / 0.3) * Math.pow(clamp(mu / 0.5, 0, 1), 1.5), 0.01, 0.97);
      const len = Math.min(need, Math.max(0.4, P.len));
      const D = pre + need + R.post;
      const geo = { pre, len: need, post: R.post, d: W.d, side: s, rise: Math.min(P.rise, 0.9) * Math.min(1, margin), drop: gap ? gap.h : 0, reach: len, deep: gap?.deep ?? 0 };
      // (a wall that is not straight: its face along the run, which the root follows)
      if (F.bent) geo.bend = F.face.filter((q) => q[0] <= D + RULES.curve.step);
      return { kind: 'wallRun', geo, dur: D / (speed * 0.95), odds, mu, plan: P, why: margin < 1 ? 'the wall gives him too few steps' : mu < 0.5 ? 'the wall is too slick' : '' };
    }
  }
  // the cat leap: a gap, its far side a wall's edge above his floor
  if (may('catLeap') && gap && gap.from <= WALL.catLeap.range + 0.3 && gap.h >= WALL.catLeap.minH && gap.h <= WALL.catLeap.maxH && gap.room) {
    const C = WALL.catLeap, w = gap.to - gap.from;
    const mu = muAt(p[0] + dir[0] * (gap.to + 0.1), p[1] + gap.h - 0.6, p[2] + dir[1] * (gap.to + 0.1));
    const R = catLeapRange(speed, gap.h);
    const odds = clamp(0.96 * Math.min(1.05, k) * sm((R - w) / 0.6 + 0.5) * clamp(0.55 + mu, 0.6, 1), 0.01, 0.97);
    return { kind: 'catLeap', geo: { pre: gap.from, gap: w, h: gap.h, post: 0.6, deep: gap.deep }, dur: C.dur * clamp(0.8 + w / 12, 0.85, 1.15), odds, mu, range: R, why: R < w ? 'too far for his speed' : '' };
  }
  const A = may('ticTac') || may('wallFlip') ? wallAhead(solid, p, dir, 2.8) : null;
  // the tic-tac: a ledge higher than a jump climb reaches, a wall beside it to push off
  if (may('ticTac') && A && A.standable && A.h > Math.max(0.5, a.climb) && A.h <= WALL.ticTac.maxH + 0.3 && A.face <= WALL.ticTac.range + 0.4 && A.face >= 1.3) {
    const T = WALL.ticTac;
    const q = [p[0] + dir[0] * (A.face - 1.15), p[1], p[2] + dir[1] * (A.face - 1.15)];
    for (const s of [1, -1]) {
      const W = sideWall(solid, q, dir, s, T.side);
      if (!W) continue;
      const [nx, nz] = perp(dir, s);
      const mu = muAt(q[0] + nx * (W.d + 0.1), q[1] + 0.9, q[2] + nz * (W.d + 0.1));
      const reach = ticTacReach(speed, mu, a.climb || LIMITS.climb[1]);
      const odds = clamp(0.96 * Math.min(1.05, k) * sm((reach - A.h) / 0.3 + 0.5), 0.01, 0.97);
      return { kind: 'ticTac', geo: { pre: A.face, h: A.h, side: s, d: W.d, post: 0.55 }, dur: T.dur, odds, mu, reach, why: reach < A.h ? 'too high for the push the wall gives' : '' };
    }
  }
  // the wall flip: a wall ahead, high enough to run up
  if (may('wallFlip') && o.want === 'wallFlip' && A && A.h >= WALL.wallFlip.minWall && A.face <= WALL.wallFlip.range + 0.3 && A.face >= 0.7) {
    const F = WALL.wallFlip;
    const mu = muAt(p[0] + dir[0] * (A.face + 0.1), p[1] + 0.9, p[2] + dir[1] * (A.face + 0.1));
    const vy = footPush(speed, mu);
    const odds = clamp(0.95 * Math.pow(Math.min(1.05, k), 1.5) * sm((vy - (F.need - 0.5)) / 0.9) * (speed > F.maxSpeed ? 0.4 : 1), 0.01, 0.97);
    return { kind: 'wallFlip', geo: { pre: A.face, plant: 0.95, h: A.h }, dur: F.dur, odds, mu, lift: vy, why: vy < F.need ? 'his foot finds no purchase' : speed > F.maxSpeed ? 'too fast to turn it upward' : '' };
  }
  return null;
}

/* ---------------- the path ---------------- */
const K2 = (K, i) => K.map((k) => [k[0], k[i]]);
/** The path's keys for a move over geo g: [u, forward, up, sideways] (m from where it starts; sideways: towards g.side). */
function keys(kind, g) {
  if (kind === 'wallRun') {
    const D = g.pre + g.len + g.post, a = g.pre / D, b = (g.pre + g.len) / D, in_ = Math.max(0, g.d - BODY);
    const K = [[0, 0, 0, 0], [a, g.pre, 0.12, in_]];
    for (const s of [0.25, 0.5, 0.75]) K.push([a + (b - a) * s, g.pre + g.len * s, 0.12 + g.rise * 4 * s * (1 - s) + (g.drop ?? 0) * s * 0.5, in_]);
    K.push([b, g.pre + g.len, 0.2 + (g.drop ?? 0) * 0.6, in_], [b + (1 - b) * 0.6, g.pre + g.len + g.post * 0.6, g.drop ?? 0, in_ * 0.4], [1, D, g.drop ?? 0, in_ * 0.2]);
    return K;
  }
  if (kind === 'wallFlip') {
    const f = g.pre, h = g.plant ?? 0.95;
    return [[0, 0, 0, 0], [0.2, Math.max(0, f - 0.8), 0, 0], [0.32, f - 0.45, 0.5, 0], [0.43, f - 0.4, h, 0], [0.58, f - 0.9, h + 0.22, 0], [0.76, f - 1.5, 0.3, 0], [0.84, f - 1.7, 0, 0], [1, f - 1.9, 0, 0]];
  }
  if (kind === 'ticTac') {
    const f = g.pre, h = g.h, s = Math.max(0, g.d - BODY - 0.05);
    return [[0, 0, 0, 0], [0.14, Math.max(0, f - 1.9), 0, s * 0.3], [0.3, f - 1.15, 0.6, s], [0.46, f - 0.42, Math.max(0.65, h - 1.9), s * 0.2], [0.62, f - 0.34, h - 1.2, 0], [0.8, f + 0.15, h, 0], [1, f + g.post, h, 0]];
  }
  // the cat leap
  const e = g.pre, w = g.gap, h = g.h, hang = h - 1.2;
  return [[0, 0, 0, 0], [0.16, e, 0, 0], [0.33, e + w * 0.55, Math.max(0.4, hang + 0.35), 0], [0.48, e + w - 0.36, hang, 0], [0.6, e + w - 0.36, hang + 0.05, 0], [0.8, e + w + 0.1, h, 0], [1, e + w + g.post, h, 0]];
}
export const wallKeys = keys;
/**
 * Where he is at u (0..1) through the move over g: { f (m forward), up, side (m towards the wall
 * of a wall run or a tic-tac), yaw (rad added to his heading: the flip's half turn) }.
 */
export function wallRoot(kind, u, g) {
  const K = keys(kind, g);
  const f = mono(K2(K, 1), u), up = mono(K2(K, 2), u);
  if (kind === 'wallRun' && g.bend) {
    // a wall that is not straight: BODY off its face where he is, turned with it (how much he is on it: the keys' own in-and-out)
    const on = clamp(mono(K2(keys(kind, { ...g, d: BODY + 1 }), 3), u), 0, 1);
    const [d, k] = faceAt(g.bend, f), s = g.side ?? 1;
    return { f, up, side: on * Math.max(0, d - BODY) * s, yaw: s * Math.atan(k) * on };
  }
  return { f, up, side: mono(K2(K, 3), u) * (g.side ?? 1), yaw: kind === 'wallFlip' ? Math.PI * sm((u - 0.5) / 0.34) : 0 };
}

/* ---------------- hands and feet on the wall ---------------- */
const CT = RULES.contacts;
/** The weight of a contact at u through phases [in, held from, held to, out]. */
const phaseW = (u, [a, b, c, d]) => (u <= a || u >= d ? 0 : u < b ? sm((u - a) / (b - a)) : u <= c ? 1 : 1 - sm((u - c) / (d - c)));
/**
 * Where his hands and feet are on the wall at u (0..1) through the move over g, and how much each
 * holds: [{ end ('footL' | 'footR' | 'handL' | 'handR'), w (0..1), at: [f, up, side] (a point of the
 * surface: the wall's face, a ledge's edge; in the move's frame, as wallRoot: m forward, up, to his
 * left), n: [f, up, side] (the surface's normal there, out of it) }]. Each foot planted stays where
 * it was set down while it is on the wall. The wall run's steps are `stepLen` apart over the time he
 * is on it, the first with the foot by the wall; the other moves' phases as operator/rig.js times
 * its clips (RULES.contacts).
 */
export function wallContacts(kind, u, g) {
  const out = [];
  const L = (s) => (s > 0 ? 'L' : 'R');
  if (kind === 'wallRun') {
    const s = g.side ?? 1, D = g.pre + g.len + g.post, a = g.pre / D, b = (g.pre + g.len) / D;
    const face = (f) => (g.bend ? faceAt(g.bend, f)[0] : g.d) - S / 2; // (the face: between the probe's last free step and the solid one)
    const n = Math.max(2, Math.round(g.len / CT.stepLen));
    const at = (q, up, ahead) => {
      const r = wallRoot(kind, q, g), f = r.f + ahead;
      return [f, r.up + up, face(f) * s];
    };
    for (let i = 0; i < n; i++) {
      // (set down at the step's middle, held for its stance: where it was set down, the root as it was then)
      const um = a + ((b - a) * (i + 0.5)) / n, h = ((b - a) / n) * CT.stance * 0.5, e = h * 0.4;
      const w = phaseW(u, [um - h, um - h + e, um + h - e, um + h]);
      if (w <= 0) continue;
      out.push({ end: 'foot' + (i % 2 ? L(-s) : L(s)), w, at: at(um, CT.footUp, CT.footAhead), n: [0, 0, -s] });
    }
    const hw = CT.handW * phaseW(u, [a * 0.6, a, b, b + (1 - b) * 0.3]);
    if (hw > 0) out.push({ end: 'hand' + L(s), w: hw, at: at(u, CT.handUp, 0.2), n: [0, 0, -s] });
    return out;
  }
  const P = CT[kind];
  if (kind === 'wallFlip') {
    const f = g.pre - S / 2;
    out.push({ end: 'footR', w: phaseW(u, P.footR), at: [f, CT.flipUp[0], -CT.footApart], n: [-1, 0, 0] });
    out.push({ end: 'footL', w: phaseW(u, P.footL), at: [f, CT.flipUp[1], CT.footApart], n: [-1, 0, 0] });
    return out.filter((c) => c.w > 0);
  }
  // the ledge: its face e m ahead, its edge h m up (the tic-tac's, the cat leap's)
  // (the tic-tac's height is wallAhead's first free step over the top: the top is within one under it)
  const e = (kind === 'ticTac' ? g.pre : g.pre + g.gap) - S / 2, h = kind === 'ticTac' ? g.h - S / 2 : g.h;
  if (kind === 'ticTac') {
    // the push off the wall beside him (the foot by it; the root's own path puts him BODY off it)
    const s = g.side ?? 1, r = wallRoot(kind, 0.3, g);
    out.push({ end: 'foot' + L(s), w: phaseW(u, P.side), at: [r.f + 0.1, r.up + CT.footUp, (g.d - S / 2) * s], n: [0, 0, -s] });
  }
  const hw = phaseW(u, P.hands), fw = phaseW(u, P.feet);
  for (const s of [1, -1]) {
    out.push({ end: 'hand' + L(s), w: hw, at: [e + CT.edgeIn, h, CT.handApart * s], n: [0, 1, 0] });
    out.push({ end: 'foot' + L(s), w: fw, at: [e, h - CT.hangFeet, CT.footApart * s], n: [-1, 0, 0] });
  }
  return out.filter((c) => c.w > 0);
}
/** A contact (wallContacts') in the world for a move started at from along dir: [x, y, z], off its surface by off m along its normal. */
export function contactPoint(c, from, dir, off = 0) {
  const [px, pz] = perp(dir, 1), f = c.at[0] + c.n[0] * off, up = c.at[1] + c.n[1] * off, sd = c.at[2] + c.n[2] * off;
  return [from[0] + dir[0] * f + px * sd, from[1] + up, from[2] + dir[1] * f + pz * sd];
}

/**
 * The wall flip as an evade (FEAT-27): m running at a wall (his speed, his heading) with danger t
 * ({ p }: ahead of him, the way out back the way he came) and the flip learnt (his own tree: a man
 * with none keeps to his rolls). → planWall's plan (its odds RULES.flip.minOdds or better) and dir, or null.
 */
export function pickWallFlip(m, t, solid, env = {}) {
  if (!m?.skills || !solid || !t?.p || (m.rollCd ?? 0) > (env.now ?? 0)) return null;
  const sp = m.speed ?? 0;
  if (sp < WALL.wallFlip.minSpeed || !knows(m, 'wallFlip')) return null;
  const dir = [Math.sin(m.yaw ?? 0), Math.cos(m.yaw ?? 0)];
  const ex = m.p[0] - t.p[0], ez = m.p[2] - t.p[2], el = Math.hypot(ex, ez);
  if (el < 1e-3 || (ex * dir[0] + ez * dir[1]) / el > -RULES.flip.back) return null;
  const P = planWall(solid, m, m.p, dir, sp, env, { want: 'wallFlip' });
  return P && P.odds >= RULES.flip.minOdds ? { P, dir } : null;
}
/** Where a move that fails ends (u): the foot slips on the wall, the hands miss the edge. */
function failU(kind, g, rand) {
  if (kind === 'wallRun') {
    const D = g.pre + g.len + g.post, a = g.pre / D, b = (g.pre + g.len) / D;
    // (out of steps: where the wall let him go; else a foot slipping somewhere along it)
    const short = g.reach < g.len * 0.98 ? g.reach / g.len : 0.25 + 0.55 * rand();
    return a + (b - a) * clamp(short, 0.15, 0.9);
  }
  return kind === 'wallFlip' ? 0.36 : kind === 'ticTac' ? (rand() < 0.5 ? 0.32 : 0.47) : 0.49;
}
const FAIL_WHY = { wallRun: 'his foot slips off the wall', wallFlip: 'his foot slips on the wall', ticTac: 'he does not reach the ledge', catLeap: 'his hands miss the edge' };

/**
 * Start plan P (planWall's) for m at p along dir now: m.wallMove = { kind, t, dur, geo, from, dir,
 * yaw, failAt (u where it fails, or null), why }, his clip (m.anim). rand decides whether it works
 * (P.odds); o.sure: it does.
 */
export function startWall(m, P, dir, now = 0, rand = Math.random, o = {}) {
  const ok = o.sure || rand() < P.odds;
  m.wallMove = { kind: P.kind, t: 0, dur: P.dur, geo: P.geo, from: m.p.slice(), dir: dir.slice(), yaw: Math.atan2(dir[0], dir[1]), failAt: ok ? null : failU(P.kind, P.geo, rand), why: ok ? '' : P.why || FAIL_WHY[P.kind], odds: P.odds, mu: P.mu };
  m.anim = P.kind === 'wallRun' && (P.geo.side ?? 1) < 0 ? 'wallRunR' : P.kind; // (operator/rig.js: the wall on his left, or on his right)
  m.animT = now;
  m.animDur = P.dur;
  m.animUntil = now + P.dur;
  m.yaw = m.wallMove.yaw;
  m.moving = true;
  return m.wallMove;
}
/**
 * The move on by dt: m.p and m.yaw along its path. → 'go' | 'done' | 'fail' (m.wallMove left on
 * him for the caller at 'fail': W.v his velocity then (m/s), W.away the way off the wall ([x, z])).
 */
export function stepWall(m, dt) {
  const W = m.wallMove;
  if (!W) return 'done';
  const u0 = Math.min(1, W.t / W.dur);
  W.t += dt;
  const end = W.failAt ?? 1, u = Math.min(end, W.t / W.dur);
  const at = (q) => {
    const r = wallRoot(W.kind, q, W.geo), [nx, nz] = perp(W.dir, 1);
    return [W.from[0] + W.dir[0] * r.f + nx * r.side, W.from[1] + r.up, W.from[2] + W.dir[1] * r.f + nz * r.side, r.yaw];
  };
  const a = at(u0), b = at(u);
  m.p = [b[0], b[1], b[2]];
  m.yaw = W.yaw + b[3];
  const h = Math.max(1e-3, (u - u0) * W.dur);
  W.v = u > u0 ? [(b[0] - a[0]) / h, (b[1] - a[1]) / h, (b[2] - a[2]) / h] : W.v ?? [0, 0, 0];
  m.speed = Math.hypot(W.v[0], W.v[2]);
  if (u < end) return 'go';
  if (W.failAt != null) {
    const s = W.geo.side ?? 0, [nx, nz] = perp(W.dir, 1);
    W.away = W.kind === 'wallRun' || (W.kind === 'ticTac' && u < 0.4) ? [-nx * s, -nz * s] : [-W.dir[0], -W.dir[1]];
    return 'fail';
  }
  m.wallMove = null;
  m.animUntil = 0;
  return 'done';
}
/** How much lower than standing his eyes are through it (the player's camera), and how far the view rolls (rad, towards the wall). */
export function wallEye(kind, u, g) {
  if (kind === 'wallRun') {
    const D = g.pre + g.len + g.post, a = g.pre / D, b = (g.pre + g.len) / D;
    const e = sm((u - a * 0.5) / (a * 0.5 + 0.05)) * (1 - sm((u - b) / (1 - b)));
    return { dip: 0.15 * e, roll: 0.3 * e * (g.side ?? 1) };
  }
  if (kind === 'wallFlip') return { dip: 0.3 * sm((u - 0.2) / 0.2) * (1 - sm((u - 0.8) / 0.2)), roll: 0, flip: sm((u - 0.42) / 0.4) };
  const e = sm((u - 0.3) / 0.15) * (1 - sm((u - 0.8) / 0.2));
  return { dip: 0.7 * e, roll: 0 };
}
