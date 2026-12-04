import { SEA_SPECIES } from '../models/seaLife.js';
import { simRandom } from './rng.js';

/**
 * A school of fish that moves as one (docs/TODO.md, Animals: schools of fish): every fish a boid
 * (sim/seaLife.js keeps the schools, lays them out and steps them; render/seaLife.js draws them
 * instanced, hundreds for a draw, their bodies flexing in the vertex shader).
 *
 * Each fish steers by the few fish round it (a grid over the school: only its neighbours looked at):
 *   separation   off from one closer than its spacing;
 *   alignment    its way turned to its neighbours' (so a turn runs through the school as a wave
 *                and it turns together);
 *   cohesion     towards its neighbours' middle, and, strayed out past the school's own radius,
 *                back to the school (it closes again after it has split).
 * And by the school's own way (its goal in its home water, the same pull on every fish), by what
 * is in the water (obstacles: a diver, a boat's hull, a torpedo, a submarine, a shark cruising by:
 * each fish out from it, sideways off its line, so the school splits round it and closes behind
 * it), by its depth band (a band of the water column of its kind: sardines high, damselfish low
 * over the reef; never onto the bottom or through the surface: each fish's own bed and surface,
 * looked up for a few fish a step). A fright (a splash, a round into the water, a blast, a shark's
 * rush, a man right in among them) scatters it: each fish darts off from it, its neighbours
 * forgotten for a second; then they find each other again.
 *
 * Under a predator's attack (a shark circling in, dolphins working it: sim/seaLife.js) a school of
 * a kind that does (BALLS) packs into a bait ball: tighter than at ease, round instead of flat,
 * every fish milling round its middle the same way, the ball edging off from the hunter; one
 * striking into it bursts it open (scattered, as from a fright) and it packs again.
 *
 *   makeBoidSchool(kind, n, c, R, box)     the school's record: { n, c (its middle), vel (its mean
 *                                          velocity), yaw, pos, v (each fish's, world), off, fv
 *                                          (the same against the middle and the mean: what the
 *                                          renderer reads), slotR (its radius at ease), spread
 *                                          (its radius now against that), polar (0..1: how much
 *                                          they head the same way), band [lo, hi] }
 *   stepBoidSchool(w, s, dt, env)          env: { column(x, z) (the water there), obstacles, goal
 *                                          [x, y, z], speed, panic (true: scattered just now),
 *                                          ball ({ c, r, spin }: packed into a bait ball round c) }
 *   scatterSchool(s, from, now)            a fright at `from`
 *   schoolGroups(s, link)                  how many groups it is in (fish linked within `link` m)
 *   obstacleNear(O, p)                     the distance from p to an obstacle's surface, its normal
 */
const TAU = Math.PI * 2;
/** The band of the water column each kind keeps to (fractions of the depth up from the bed). */
export const BANDS = { sardine: [0.45, 0.85], snapper: [0.2, 0.6], damsel: [0.08, 0.4] };
/** The kinds that pack into a bait ball under attack (how tight: × their spacing); a damselfish dives into the reef instead. */
export const BALLS = { sardine: 0.62, snapper: 0.75 };
/** A bait ball's radius for a school (m): its fish packed at BALLS × their spacing. */
export const ballRadius = (s) => SEA_SPECIES[s.species].spacing * (BALLS[s.species] ?? 0.7) * Math.cbrt(s.n) * 0.62;
export const BOID = {
  near: 2.0, // × its spacing: how far a fish looks for neighbours
  most: 10, // neighbours a fish heeds at most (the cells round it gone through from another corner each time: no pull one way)
  sepR: 1.25, // × its spacing: off from one closer than this
  sep: 5.5, // 1/s² × m: off from one too close
  align: 2.2, // 1/s: its way to its neighbours'
  cohere: 1.1, // 1/s²: to their middle
  centre: 2.6, // 1/s²: strayed past the school's radius, back to it
  goal: 0.9, // 1/s: the school's way, on every fish
  avoid: 9, // m/s²: out from an obstacle
  margin: 1.3, // m: from how far off an obstacle is felt (+ its speed × 0.25 s ahead of it)
  band: 2.5, // 1/s²: back into its depth band
  off: 0.12, // m: no nearer the bed or the surface than this
  panic: 1.1, // s scattered before they heed each other again
  dt: 0.05, // s: a step no longer than this (longer: in two or three)
};

/** A school of n fish of a kind round c: in a flattened ball, heading one way. */
export function makeBoidSchool(kind, n, c, R, box) {
  const F = SEA_SPECIES[kind];
  const r = F.spacing * Math.cbrt(n) * 0.75;
  const pos = new Float32Array(n * 3), v = new Float32Array(n * 3);
  const yaw = R() * TAU;
  const hx = Math.sin(yaw), hz = Math.cos(yaw);
  for (let i = 0; i < n; i++) {
    let x, y, z;
    do {
      x = R() * 2 - 1;
      y = R() * 2 - 1;
      z = R() * 2 - 1;
    } while (x * x + y * y + z * z > 1);
    pos[i * 3] = c[0] + x * r * 1.3;
    pos[i * 3 + 1] = c[1] + y * r * 0.55;
    pos[i * 3 + 2] = c[2] + z * r * 1.3;
    v[i * 3] = hx * F.speed;
    v[i * 3 + 2] = hz * F.speed;
  }
  // (its radius at ease: the rms of a ball's points is √(3/5) of its radius; flattened 1.3 : 0.55 : 1.3)
  const slotR = r * Math.sqrt((1.3 * 1.3 * 2 + 0.55 * 0.55) / 5);
  const s = {
    kind: 'school', species: kind, n, c: c.slice(), home: c.slice(), vel: [hx * F.speed, 0, hz * F.speed], yaw, pos, v,
    off: new Float32Array(n * 3), fv: new Float32Array(n * 3), acc: new Float32Array(n * 3), bed: new Float32Array(n).fill(-1e9), top: new Float32Array(n).fill(1e9),
    R0: r * 1.25, slotR, spread: 1, polar: 1, alarm: -1e9, panicT: -1e9, goal: null, ph: R() * TAU, box, seed: R(), tick: 0, band: null, boids: true,
  };
  measure(s);
  return s;
}

/** Its middle, its mean velocity, its heading, each fish against them, its spread and how aligned it is. */
function measure(s) {
  const { n, pos, v, off, fv } = s;
  let cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0, px = 0, py = 0, pz = 0;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    cx += pos[k];
    cy += pos[k + 1];
    cz += pos[k + 2];
    const a = v[k], b = v[k + 1], c = v[k + 2];
    vx += a;
    vy += b;
    vz += c;
    const L = Math.hypot(a, b, c) || 1;
    px += a / L;
    py += b / L;
    pz += c / L;
  }
  s.c[0] = cx /= n;
  s.c[1] = cy /= n;
  s.c[2] = cz /= n;
  s.vel[0] = vx /= n;
  s.vel[1] = vy /= n;
  s.vel[2] = vz /= n;
  s.speed = Math.hypot(vx, vy, vz);
  if (Math.hypot(vx, vz) > 0.03) s.yaw = Math.atan2(vx, vz);
  s.polar = Math.hypot(px, py, pz) / n;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const x = (off[k] = pos[k] - cx), y = (off[k + 1] = pos[k + 1] - cy), z = (off[k + 2] = pos[k + 2] - cz);
    fv[k] = v[k] - vx;
    fv[k + 1] = v[k + 1] - vy;
    fv[k + 2] = v[k + 2] - vz;
    s2 += x * x + y * y + z * z;
  }
  s.spread = Math.sqrt(s2 / n) / Math.max(1e-3, s.slotR);
}

/** A fright at `from`: every fish darts off from it (the faster the nearer), each a little its own way. */
export function scatterSchool(s, from, now, rand = simRandom) {
  const F = SEA_SPECIES[s.species];
  const { n, pos, v } = s;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    let x = pos[k] - from[0], y = (pos[k + 1] - from[1]) * 0.45, z = pos[k + 2] - from[2];
    const d = Math.hypot(x, y, z) || 1;
    // (out from the fright, and out from the school's middle: it bursts open)
    const ox = pos[k] - s.c[0], oz = pos[k + 2] - s.c[2], oL = Math.hypot(ox, oz) || 1;
    x = x / d + (ox / oL) * 0.6 + (rand() - 0.5) * 0.7;
    y = y / d + (rand() - 0.5) * 0.35;
    z = z / d + (oz / oL) * 0.6 + (rand() - 0.5) * 0.7;
    const L = Math.hypot(x, y, z) || 1;
    const sp = F.burst * (0.75 + 0.6 * rand()) * (0.6 + 0.4 / (1 + d * 0.15));
    v[k] = (x / L) * sp;
    v[k + 1] = (y / L) * sp;
    v[k + 2] = (z / L) * sp;
  }
  s.alarm = now;
  s.panicT = now + BOID.panic;
  s.from = from.slice();
  s.scatters = (s.scatters ?? 0) + 1;
}

/**
 * How far p is from an obstacle's surface and which way is out: O { a, b (its axis: a point, or
 * the ends of a hull, a torpedo), r, v (its velocity) }; into out [x, y, z]. A moving one is felt
 * ahead of it (its nose drawn out by its speed).
 */
export function obstacleNear(O, px, py, pz, out) {
  const a = O.a, b = O.b ?? O.a;
  const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
  const L2 = ex * ex + ey * ey + ez * ez;
  let t = L2 > 1e-9 ? ((px - a[0]) * ex + (py - a[1]) * ey + (pz - a[2]) * ez) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = px - a[0] - ex * t, y = py - a[1] - ey * t, z = pz - a[2] - ez * t;
  const d = Math.hypot(x, y, z);
  if (d > 1e-6) (out[0] = x / d), (out[1] = y / d), (out[2] = z / d);
  else (out[0] = 1), (out[1] = 0), (out[2] = 0);
  return d - O.r;
}

// the grid over a school (scratch, grown as needed)
let HEAD = new Int32Array(512), NEXT = new Int32Array(256);
const OUT = [0, 0, 0];

/**
 * A school's step. env.column(x, z) → { bed, surface, depth } | null; env.obstacles (those near
 * it); env.goal (where the school is going), env.speed (how fast).
 */
export function stepBoidSchool(w, s, dt, env) {
  const steps = Math.max(1, Math.min(3, Math.ceil(dt / BOID.dt - 1e-6)));
  for (let k = 0; k < steps; k++) boidStep(w, s, dt / steps, env);
  measure(s);
}

function boidStep(w, s, dt, env) {
  const F = SEA_SPECIES[s.species];
  const { n, pos, v, bed, top, acc } = s;
  const now = w.time ?? 0;
  const stun = s.stun && s.stunUntil > now ? s.stun : null; // (sim/shake.js stunFish)
  const panic = now < s.panicT;
  const alarmed = now - s.alarm < 3;
  const ball = env.ball ?? null;
  // (packed into a ball: closer together)
  const tight = ball ? BALLS[s.species] ?? 0.7 : 1;
  const sp = F.spacing * BOID.sepR * tight, near = F.spacing * BOID.near, near2 = near * near;
  s.tick++;
  // the water under and over each fish (an eighth of them a step; all of them the first time)
  // (darting, they cover ground: looked up four times as often)
  const first = bed[0] < -1e8;
  const every = first ? 1 : panic || alarmed ? 2 : 8;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    // (one close over the bed or under the surface: every other step)
    if (i % every !== s.tick % every && !((i + s.tick) & 1 && (pos[k + 1] - bed[i] < 0.7 || top[i] - pos[k + 1] < 0.7))) continue;
    const col = env.column(pos[k], pos[k + 2]);
    if (col) {
      // (and where it will be before it is looked up again: a rock ahead is risen over in time)
      const look = Math.min(every, 2) * dt * 1.5;
      const ahead = env.column(pos[k] + v[k] * look, pos[k + 2] + v[k + 2] * look);
      bed[i] = ahead ? Math.max(col.bed, ahead.bed) : col.bed;
      top[i] = ahead ? Math.min(col.surface, ahead.surface) : col.surface;
    }
    else if (first) (bed[i] = s.c[1] - 0.5), (top[i] = s.c[1] + 0.5);
    else {
      // (no water there, the strand or a rock: it turns back for the school)
      const bx = s.c[0] - pos[k], bz = s.c[2] - pos[k + 2], bl = Math.hypot(bx, bz) || 1, sv = Math.hypot(v[k], v[k + 2]);
      v[k] = (bx / bl) * sv;
      v[k + 2] = (bz / bl) * sv;
    }
  }
  // its band of the column (at its middle)
  const cc = env.column(s.c[0], s.c[2]);
  if (cc) {
    const B = BANDS[s.species] ?? [0.25, 0.75];
    const lo = cc.bed + Math.max(0.35, cc.depth * B[0]), hi = cc.surface - Math.max(0.35, cc.depth * (1 - B[1]));
    // (in deep water: the upper water, where the light is, not the dark half-way down)
    const deep = cc.depth > 14;
    s.band = deep ? [cc.surface - 13, cc.surface - 2.5] : lo < hi ? [lo, hi] : [(cc.bed + cc.surface) / 2 - 0.05, (cc.bed + cc.surface) / 2 + 0.05];
  }
  const band = s.band;
  // the grid: cells of `near`, the fish of each chained
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    if (pos[k] < x0) x0 = pos[k];
    if (pos[k] > x1) x1 = pos[k];
    if (pos[k + 1] < y0) y0 = pos[k + 1];
    if (pos[k + 1] > y1) y1 = pos[k + 1];
    if (pos[k + 2] < z0) z0 = pos[k + 2];
    if (pos[k + 2] > z1) z1 = pos[k + 2];
  }
  // (scattered wide: coarser cells, the grid bounded)
  let cell = near;
  let gx, gy, gz;
  for (;;) {
    gx = Math.floor((x1 - x0) / cell) + 1;
    gy = Math.floor((y1 - y0) / cell) + 1;
    gz = Math.floor((z1 - z0) / cell) + 1;
    if (gx * gy * gz <= 4096) break;
    cell *= 1.6;
  }
  const cells = gx * gy * gz;
  if (HEAD.length < cells) HEAD = new Int32Array(cells * 2);
  if (NEXT.length < n) NEXT = new Int32Array(n * 2);
  HEAD.fill(-1, 0, cells);
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const ci = Math.floor((pos[k] - x0) / cell) + gx * (Math.floor((pos[k + 1] - y0) / cell) + gy * Math.floor((pos[k + 2] - z0) / cell));
    NEXT[i] = HEAD[ci];
    HEAD[ci] = i;
  }
  // the school's way: to its goal, at its speed
  // (a turn of the school's own heading towards it, to one side and no more than a part of a
  // turn at a time: the same pull on every fish, so the school wheels round as one; pulled straight
  // back, each fish would turn its own way and the school fall apart)
  const gxd = env.goal[0] - s.c[0], gyd = env.goal[1] - s.c[1], gzd = env.goal[2] - s.c[2];
  const gL = Math.hypot(gxd, gzd) || 1;
  const want = env.speed;
  const head = Math.hypot(s.vel[0], s.vel[2]) > 0.05 ? Math.atan2(s.vel[0], s.vel[2]) : s.yaw;
  let turn = Math.atan2(gxd, gzd) - head;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  if (Math.abs(turn) > 2.5) turn = Math.abs(turn) * (s.turnSide ??= s.seed > 0.5 ? 1 : -1);
  else s.turnSide = turn > 0 ? 1 : -1;
  turn = Math.max(-1.1, Math.min(1.1, turn));
  const wx = Math.sin(head + turn) * want, wy = Math.max(-1, Math.min(1, gyd / gL)) * want * 0.4, wz = Math.cos(head + turn) * want;
  const obs = env.obstacles;
  const R0 = s.R0;
  const maxV = F.burst * 1.3;
  const cx = s.c[0], cy = s.c[1], cz = s.c[2];
  let avoided = 0;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
    let vx = v[k], vy = v[k + 1], vz = v[k + 2];
    // stunned by a blast in the water (sim/shake.js stunFish): still, drifting slowly up, till it comes to
    if (stun && stun[i] > now) {
      const hiS = top[i] - BOID.off;
      vx *= 1 - Math.min(1, dt * 2);
      vz *= 1 - Math.min(1, dt * 2);
      vy = py < hiS ? 0.08 : 0;
      pos[k] = px + vx * dt;
      pos[k + 1] = py < hiS ? Math.min(hiS, py + vy * dt) : py;
      pos[k + 2] = pz + vz * dt;
      v[k] = vx;
      v[k + 1] = vy;
      v[k + 2] = vz;
      continue;
    }
    let ax = 0, ay = 0, az = 0;
    if (!panic && ((i + s.tick) & 1) === 0) {
      // its neighbours (looked at every other step, its steering by them kept between): off from
      // the close ones, its way to theirs, in to their middle
      let cnt = 0, sx = 0, sy = 0, sz = 0, avx = 0, avy = 0, avz = 0, mx = 0, my = 0, mz = 0;
      const ix = Math.floor((px - x0) / cell), iy = Math.floor((py - y0) / cell), iz = Math.floor((pz - z0) / cell);
      const flip = (i + (s.tick >> 1)) & 7;
      const fa = flip & 1 ? -1 : 1, fb = flip & 2 ? -1 : 1, fc = flip & 4 ? -1 : 1;
      for (let kc = -1; kc <= 1; kc++) {
        const c = iz + kc * fc;
        if (c < 0 || c >= gz) continue;
        for (let kb = -1; kb <= 1; kb++) {
          const b = iy + kb * fb;
          if (b < 0 || b >= gy) continue;
          for (let ka = -1; ka <= 1; ka++) {
            const a = ix + ka * fa;
            if (a < 0 || a >= gx) continue;
            for (let j = HEAD[a + gx * (b + gy * c)]; j >= 0; j = NEXT[j]) {
              if (j === i) continue;
              const q = j * 3;
              const dx = px - pos[q], dy = py - pos[q + 1], dz = pz - pos[q + 2];
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > near2) continue;
              const d = Math.sqrt(d2) || 1e-4;
              if (d < sp) {
                // (off from it: hard from one right against it)
                const f = ((1 - d / sp) * (d < sp * 0.4 ? 3 : 1)) / d;
                sx += dx * f;
                sy += dy * f;
                sz += dz * f;
              }
              // (its way and its place by the first few only; none too close is passed over)
              if (cnt >= BOID.most) continue;
              cnt++;
              avx += v[q];
              avy += v[q + 1];
              avz += v[q + 2];
              mx += pos[q];
              my += pos[q + 1];
              mz += pos[q + 2];
            }
          }
        }
      }
      ax = sx * BOID.sep;
      ay = sy * BOID.sep;
      az = sz * BOID.sep;
      if (cnt) {
        const inv = 1 / cnt;
        // (milling in a ball: each its own way round it, its neighbours' way heeded less)
        const al = ball ? BOID.align * 0.25 : BOID.align;
        ax += (avx * inv - vx) * al + (mx * inv - px) * BOID.cohere;
        ay += (avy * inv - vy) * al + (my * inv - py) * BOID.cohere;
        az += (avz * inv - vz) * al + (mz * inv - pz) * BOID.cohere;
      }
      acc[k] = ax;
      acc[k + 1] = ay;
      acc[k + 2] = az;
    } else if (!panic) {
      ax = acc[k];
      ay = acc[k + 1];
      az = acc[k + 2];
    }
    if (!panic && ball) {
      // a bait ball: round (its height counts as much as its breadth), each fish in to its middle
      // and milling round it, all the same way
      const ox = px - ball.c[0], oy = py - ball.c[1], oz = pz - ball.c[2];
      const od = Math.hypot(ox, oy, oz) || 1e-3;
      const f = ((od - ball.r * 0.6) * BOID.centre * 4) / od;
      ax -= ox * f;
      ay -= oy * f;
      az -= oz * f;
      // (each round its own tilted circle, all the same way: a ball, not a ring; at a pace its pull inward holds)
      const kx = 0.7 * Math.sin(i * 2.4), kz = 0.7 * Math.cos(i * 1.7), kl = Math.hypot(kx, 1, kz);
      const om = Math.min(1.6, want / Math.max(od, 0.05)) * ball.spin;
      const tx = ((1 * oz - kz * oy) / kl) * om, ty = ((kz * ox - kx * oz) / kl) * om, tz = ((kx * oy - 1 * ox) / kl) * om;
      ax += (tx - vx) * BOID.goal * 2;
      ay += (ty - vy) * BOID.goal * 2;
      az += (tz - vz) * BOID.goal * 2;
    } else if (!panic) {
      // strayed out of the school (it flattened: its height counts double): back to it
      const ox = px - cx, oy = (py - cy) * 2, oz = pz - cz;
      const od = Math.hypot(ox, oy, oz);
      if (od > R0) {
        const f = (Math.min(od - R0, 6) * BOID.centre) / od;
        ax -= ox * f;
        ay -= oy * f * 0.5;
        az -= oz * f;
      }
      // the school's own way
      ax += (wx - vx) * BOID.goal;
      ay += (wy - vy) * BOID.goal;
      az += (wz - vz) * BOID.goal;
    } else {
      // (scattered: it slows as it goes)
      ax -= vx * 0.5;
      ay -= vy * 1.5;
      az -= vz * 0.5;
    }
    // what is in the water: out from it, the more the nearer (ahead of one that moves)
    for (let o = 0; o < obs.length; o++) {
      const O = obs[o];
      const m = BOID.margin + (O.reach ?? 0);
      const d = obstacleNear(O, px, py, pz, OUT);
      if (d >= m) continue;
      const f = BOID.avoid * (1 - Math.max(d, 0) / m) * (d < 0 ? 2.5 : 1);
      ax += OUT[0] * f;
      ay += OUT[1] * f * 0.6;
      az += OUT[2] * f;
      avoided++;
    }
    // its band of the water, the bed and the surface
    if (band) {
      if (py < band[0]) ay += (band[0] - py) * BOID.band;
      else if (py > band[1]) ay -= (py - band[1]) * BOID.band;
    }
    const lo = bed[i] + BOID.off, hi = top[i] - BOID.off;
    if (py < lo + 0.3) ay += (lo + 0.3 - py) * 12;
    if (py > hi - 0.3) ay -= (py - (hi - 0.3)) * 12;
    vx += ax * dt;
    vy += ay * dt;
    vz += az * dt;
    // its speed: eased to the school's (a fish does not stand still), no faster than its burst
    const vl = Math.hypot(vx, vy, vz) || 1e-4;
    const to = panic || alarmed ? Math.max(vl, want) : want;
    let nl = vl + (to - vl) * Math.min(1, dt * 2.5);
    if (nl > maxV) nl = maxV;
    if (nl < want * 0.4) nl = want * 0.4;
    const f = nl / vl;
    vx *= f;
    vy *= f * (ball ? 1 : 1 - Math.min(0.5, dt * 1.2)); // (in a ball: as free up and down as across)
    vz *= f;
    let ny = py + vy * dt;
    if (ny < lo) (ny = lo), (vy = Math.abs(vy) * 0.3);
    else if (ny > hi) (ny = Math.max(lo, hi)), (vy = -Math.abs(vy) * 0.3);
    pos[k] = px + vx * dt;
    pos[k + 1] = ny;
    pos[k + 2] = pz + vz * dt;
    v[k] = vx;
    v[k + 1] = vy;
    v[k + 2] = vz;
  }
  s.avoiding = avoided;
}

/** Far from the eye: the school carried along as it is (no fish steered). */
export function coastSchool(s, dt, env) {
  const F = SEA_SPECIES[s.species];
  const gx = env.goal[0] - s.c[0], gz = env.goal[2] - s.c[2];
  const L = Math.hypot(gx, gz) || 1;
  const k = Math.min(1, dt * 0.8);
  const vx = s.vel[0] + ((gx / L) * F.speed - s.vel[0]) * k, vz = s.vel[2] + ((gz / L) * F.speed - s.vel[2]) * k;
  const dvx = vx - s.vel[0], dvz = vz - s.vel[2];
  let dy = 0;
  if (s.band) dy = Math.max(s.band[0] - s.c[1], Math.min(s.band[1] - s.c[1], 0)) * Math.min(1, dt);
  const { n, pos, v } = s;
  for (let i = 0; i < n; i++) {
    const q = i * 3;
    v[q] += dvx;
    v[q + 2] += dvz;
    pos[q] += vx * dt;
    pos[q + 1] += dy;
    pos[q + 2] += vz * dt;
  }
  measure(s);
}

/** How many groups the school is in: fish within `link` m of each other are of one group (groups of under `least` not counted). */
export function schoolGroups(s, link = SEA_SPECIES[s.species].spacing * 4, least = 3) {
  const { n, pos } = s;
  const g = new Int32Array(n).fill(-1);
  const sizes = [];
  const stack = [];
  const l2 = link * link;
  for (let i = 0; i < n; i++) {
    if (g[i] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    g[i] = id;
    stack.push(i);
    while (stack.length) {
      const a = stack.pop();
      size++;
      for (let b = 0; b < n; b++) {
        if (g[b] >= 0) continue;
        const dx = pos[a * 3] - pos[b * 3], dy = pos[a * 3 + 1] - pos[b * 3 + 1], dz = pos[a * 3 + 2] - pos[b * 3 + 2];
        if (dx * dx + dy * dy + dz * dz < l2) (g[b] = id), stack.push(b);
      }
    }
    sizes.push(size);
  }
  return sizes.filter((q) => q >= least).sort((a, b) => b - a);
}
