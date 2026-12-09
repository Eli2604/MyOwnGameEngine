/**
 * Spent cases and dropped magazines as things in the world (user, 2026-11-28: "actual bullets are
 * leaving the hull and linger around as objects on their own"). Pure logic (no three.js; drawn
 * instanced by render/brass.js; test/brass.test.js).
 *
 *  - ejectCase: a case out of the ejection port (to the right of the gun, up and a little back), a
 *    small rigid body: it falls, bounces off the voxels (brass on stone rings and jumps; on soil it
 *    thuds and stays), rolls on its side across the axis and settles; it ticks as it lands (a
 *    'brassTick' event: audio/sound.js plays brass on what it hit) and lies there.
 *  - dropMag: an empty (or part-used) magazine dropped in a reload: it falls, knocks once or twice
 *    and lies; one with rounds left can be picked up (pickUpMag).
 *  - Bounded: at most cap cases and magCap magazines (set by the quality tier: render/brass.js
 *    BRASS_CAP), the oldest go first. Settled ones cost nothing: stepBrass returns at once when
 *    nothing is moving (w.brass.awake 0), and the renderer redraws only on a change (ver).
 *
 * w.brass = { items: [{ kind: 'case' | 'mag', type, p, v, yaw, roll, spin, rest, born, rounds }],
 *             cap, magCap, awake, ver }
 */
import { MATERIALS } from './materials.js';
import { simRandom } from './rng.js';

/** The cases (m, kg) and how they sound and look (sim/wounds.js weapons: 5.56, 7.62, 9 mm, 12 gauge shells). */
export const CASES = {
  c556: { len: 0.045, r: 0.0048, kg: 0.0068, tone: 'brass' },
  c762: { len: 0.051, r: 0.006, kg: 0.0115, tone: 'brass' },
  c9: { len: 0.019, r: 0.005, kg: 0.0042, tone: 'brass' },
  shell: { len: 0.07, r: 0.0105, kg: 0.01, tone: 'shell' },
};
/** Magazines by gun (m: length, width, depth; kg empty). */
export const MAGS = {
  rifle: { size: [0.19, 0.03, 0.07], kg: 0.12, family: '5.56' },
  carbine: { size: [0.19, 0.03, 0.07], kg: 0.12, family: '5.56' },
  secondary: { size: [0.16, 0.026, 0.04], kg: 0.08 },
  marksman: { size: [0.13, 0.03, 0.07], kg: 0.15 },
  pistol: { size: [0.12, 0.024, 0.035], kg: 0.07 },
  mg: { size: [0.14, 0.09, 0.1], kg: 0.35 },
};
export const DEFAULT_CAP = 96, DEFAULT_MAG_CAP = 12;
const G = 9.81;
/** Bounce (the speed kept off a hard floor / a soft one), the slide and roll losses. */
const BOUNCE = { hard: 0.42, soft: 0.12 }, SLIDE = 6, ROLL = 1.6, SETTLE = 0.06;

/** The brass of a world (made on first use). */
export function brassOf(w) {
  return (w.brass ??= { items: [], cap: DEFAULT_CAP, magCap: DEFAULT_MAG_CAP, awake: 0, ver: 0, lastTick: -1 });
}

/** Keep at most n of a kind: the oldest go first. */
function trim(B, kind, n) {
  let count = 0;
  for (const it of B.items) if (it.kind === kind) count++;
  if (count <= n) return;
  let drop = count - n;
  B.items = B.items.filter((it) => {
    if (drop > 0 && it.kind === kind) {
      drop--;
      if (!it.rest) B.awake--;
      return false;
    }
    return true;
  });
}

/**
 * A spent case out of the port at p: right (unit, the gun's right), up, back (unit: towards the
 * shooter). Its speed: 2–4 m/s to the right, 1.5–2.5 up, a little back, spinning.
 */
export function ejectCase(w, p, right, type = 'c556', o = {}) {
  const B = brassOf(w);
  const r = o.rand ?? simRandom;
  const back = o.back ?? [0, 0, 0];
  const sp = 1.8 + 1.4 * r();
  const v = [0, 0, 0];
  for (let k = 0; k < 3; k++) v[k] = right[k] * sp + back[k] * (0.4 + 0.5 * r()) + (o.carry?.[k] ?? 0);
  v[1] += 1.5 + r();
  B.items.push({ kind: 'case', type: CASES[type] ? type : 'c556', p: p.slice(), v, yaw: r() * Math.PI * 2, roll: 0, spin: 25 + 20 * r(), rest: false, born: w.time ?? 0, bounces: 0 });
  B.awake++;
  B.ver++;
  trim(B, 'case', B.cap);
  return B.items[B.items.length - 1];
}

/** A magazine dropped at p (its gun's, rounds left in it), falling with v. */
export function dropMag(w, p, v = [0, 0, 0], gun = 'rifle', rounds = 0, o = {}) {
  const B = brassOf(w);
  const r = o.rand ?? simRandom;
  B.items.push({ kind: 'mag', type: MAGS[gun] ? gun : 'rifle', p: p.slice(), v: v.slice(), yaw: o.yaw ?? r() * Math.PI * 2, roll: 0, spin: 4 + 4 * r(), rest: false, born: w.time ?? 0, rounds: Math.max(0, rounds | 0), bounces: 0 });
  B.awake++;
  B.ver++;
  trim(B, 'mag', B.magCap);
  return B.items[B.items.length - 1];
}

/** Is it solid at p (the voxels; a world without a grid: the ground at floorY)? and what. */
export function solidAt(w, x, y, z) {
  if (!w.size || !w.voxelAt) return y <= (w.floorY ?? 0) ? { hard: !!w.floorHard, mat: w.floorHard ? 'concrete' : 'soil' } : null;
  if (y < 0) return { hard: false, mat: 'soil' };
  const i = w.voxelAt(x, y, z);
  if (i < 0 || !w.mat[i]) return null;
  const M = MATERIALS[w.mat[i]];
  if (!M || M.fluidity >= 0.95) return null;
  const hard = M.density > 1500 || (M.combustible && M.density > 300 && !/grass|leaf|soil/.test(M.name));
  return { hard: hard && !/soil|grass|mud|sand|ash/.test(M.name), mat: M.name };
}
/**
 * The floor met moving down from y0 to y1 at (x, z): { top, hard, mat } or null. The voxel column
 * is swept row by row, so a fast case (a long sim step) cannot pass through a thin floor, a roof's
 * slab or the one row of ground; under the world's bottom it is the ground layer's top (h: walk/
 * walk.js floorAt's floor where the bottom row is open). Before, a case stepped through the soil
 * row and lay on y 0, under the drawn ground, and was not seen.
 */
export function floorBelow(w, x, y0, y1, z) {
  if (!w.size || !w.voxelAt) {
    const f = w.floorY ?? 0;
    return y1 <= f ? { top: f, hard: !!w.floorHard, mat: w.floorHard ? 'concrete' : 'soil' } : null;
  }
  const h = w.h;
  const r0 = Math.min(Math.round(w.size[1] / h) - 1, Math.floor(y0 / h)), r1 = Math.floor(y1 / h);
  for (let r = r0; r >= Math.max(0, r1); r--) {
    const s = solidAt(w, x, (r + 0.5) * h, z);
    if (s) return { top: (r + 1) * h, ...s };
  }
  return y1 < h ? { top: h, hard: false, mat: 'soil' } : null;
}

/**
 * Everything moving moved on by dt: gravity, the bounce off a floor (and off a wall), the slide
 * and the roll, settling. A landing hard enough ticks ('brassTick' events). Nothing moving: at once.
 */
export function stepBrass(w, dt) {
  const B = w.brass;
  if (!B || B.awake <= 0 || !(dt > 0)) return 0;
  const now = w.time ?? 0;
  const n = Math.max(1, Math.min(6, Math.ceil(dt / 0.008)));
  const h = dt / n;
  let moved = 0;
  for (const it of B.items) {
    if (it.rest) continue;
    moved++;
    const R = it.kind === 'case' ? CASES[it.type].r : MAGS[it.type].size[1] / 2;
    for (let s = 0; s < n; s++) {
      it.v[1] -= G * h;
      const nx = it.p[0] + it.v[0] * h, ny = it.p[1] + it.v[1] * h, nz = it.p[2] + it.v[2] * h;
      // a wall: the horizontal speed turned back (and halved)
      if (solidAt(w, nx, it.p[1] + R, it.p[2])) it.v[0] *= -0.4;
      if (solidAt(w, it.p[0], it.p[1] + R, nz)) it.v[2] *= -0.4;
      const px = it.p[0] + it.v[0] * h, pz = it.p[2] + it.v[2] * h;
      const under = it.v[1] <= 0 ? floorBelow(w, px, it.p[1] - R, ny - R, pz) : null;
      if (under) {
        const top = under.top;
        const vy = -it.v[1];
        it.p = [px, Math.max(ny, top + R), pz];
        const e = under.hard ? BOUNCE.hard : BOUNCE.soft;
        // the tick of it landing: once a bounce, hard enough to hear
        if (vy > 0.7 && now - (it.tickT ?? -1) > 0.04) {
          it.tickT = now;
          if (w.events && now - B.lastTick > 0.012) {
            B.lastTick = now;
            w.events.push({ type: 'brassTick', pos: it.p.slice(), speed: vy, kind: it.kind, case: it.type, surface: under.mat, hard: under.hard, time: now });
          }
        }
        it.bounces++;
        it.v[1] = vy * e * (it.kind === 'mag' ? 0.5 : 1);
        if (it.v[1] < 0.35) it.v[1] = 0;
        // the slide on the floor, then the roll (a case rolls across its axis; a magazine slides)
        const hv = Math.hypot(it.v[0], it.v[2]);
        if (hv > 1e-6) {
          // (the impact's friction: μ·(1 + e)·the speed it came down at; then the slide or the roll while it lies)
          const mu = under.hard ? 0.28 : 0.6;
          const loss = mu * (1 + e) * vy + (it.kind === 'case' && it.bounces > 1 ? ROLL : SLIDE) * h * (under.hard ? 1 : 2.5);
          const k = Math.max(0, hv - loss) / hv;
          it.v[0] *= k;
          it.v[2] *= k;
        }
        it.spin *= under.hard ? 0.7 : 0.35;
        if (it.kind === 'case') it.roll += (hv / Math.max(R, 1e-3)) * h;
        if (it.v[1] === 0 && Math.hypot(it.v[0], it.v[2]) < SETTLE) {
          it.v = [0, 0, 0];
          it.rest = true;
          it.restT = now;
          B.awake--;
          break;
        }
      } else {
        it.p = [px, ny, pz];
        it.yaw += it.spin * h;
        if (it.kind === 'case') it.roll += it.spin * 0.6 * h;
      }
      // fallen out of the world, or lying too long in the air (a stuck one): put to rest
      if (it.p[1] < -5 || now - it.born > 20) {
        it.rest = true;
        it.v = [0, 0, 0];
        B.awake--;
        break;
      }
    }
  }
  if (moved) B.ver++;
  if (B.awake < 0) B.awake = 0;
  return moved;
}

/** A magazine lying within r of p (with rounds left, or any: o.any): taken off the ground; { gun, rounds } or null. */
export function pickUpMag(w, p, r = 1.3, o = {}) {
  const B = w.brass;
  if (!B) return null;
  let best = -1, bd = r;
  B.items.forEach((it, i) => {
    if (it.kind !== 'mag' || !it.rest || (!o.any && !(it.rounds > 0))) return;
    // (a magazine that fits: the same gun's, or the same family's: the rifle's and the carbine's 5.56)
    if (o.gun && it.type !== o.gun && !(MAGS[it.type]?.family && MAGS[it.type].family === MAGS[o.gun]?.family)) return;
    const d = Math.hypot(it.p[0] - p[0], it.p[1] - p[1], it.p[2] - p[2]);
    if (d < bd) (bd = d), (best = i);
  });
  if (best < 0) return null;
  const it = B.items.splice(best, 1)[0];
  B.ver++;
  return { gun: it.type, rounds: it.rounds };
}

/** How many of each lie in the world (and move). */
export function brassCount(w) {
  const B = w.brass;
  if (!B) return { cases: 0, mags: 0, awake: 0 };
  let cases = 0, mags = 0;
  for (const it of B.items) it.kind === 'case' ? cases++ : mags++;
  return { cases, mags, awake: B.awake };
}

/** The port of a gun held at muzzle along dir: [port, right, back] (the port ~45 cm behind the muzzle, on the right). */
export function portOf(muzzle, dir) {
  const l = Math.hypot(dir[0], dir[2]) || 1;
  const right = [-dir[2] / l, 0, dir[0] / l];
  const back = [-dir[0], -dir[1], -dir[2]];
  const port = [muzzle[0] - dir[0] * 0.45 + right[0] * 0.04, muzzle[1] - dir[1] * 0.45 + 0.03, muzzle[2] - dir[2] * 0.45 + right[2] * 0.04];
  return { port, right, back };
}
