/**
 * A man thrown (ai/melee.js: a hip throw, a shoulder throw, a foot sweep) goes as a body, not a
 * clip that ends where it ends (docs/plans/PLAN3.md AC). Pure (no three.js): sim/thrown.js steps it
 * on the world's voxels and hurts him (sim/impact.js); render/enemies.js draws him limp (m.limp: a
 * ragdoll, operator/ragdoll.js) from the moment he leaves the thrower.
 *
 *  - 'held': his clip (`<throw>_d`) up to its release (THROW_FLIGHT.release s): loaded on the hip,
 *    over the shoulder, the foot swept from under him.
 *  - 'air': let go at the release point (along the throw `along` m, his hips `h` m up) with the
 *    throw's momentum (`vh` along it, `vy` up; a better thrower harder); gravity; his body a ball
 *    BODY.r round his hips. A wall in his way: he hits it (the speed into it: an impact) and comes
 *    back off it (BOUNCE), sliding down it.
 *  - 'ground': he lands (the speed down: an impact; a drop below where he was thrown from: a
 *    fall), then rolls and slides on (ROLL: the ground's grip) to a stop. Off a ledge or down
 *    stairs he is in the air again, and lands again lower down.
 *  - 'lying': on his back a moment (the rest of the throw's daze, at least LIE s), then up (getUp),
 *    or, badly hurt (health under HURT), he stays down (woundedDown).
 *
 *   m.thrown = { kind, phase, c (his hips), v, from (the floor he was thrown from), t, ... }
 *   stepThrown(m, dt, host, now) → events: { type: 'wall', speed, normal, pos } | { type: 'land',
 *     vy, vh, drop, pos } | { type: 'still' } | { type: 'up', hurt }
 *   host: { solid(x, y, z), floor(x, z, fromY) → the top of the ground under (x, z) below fromY }
 *
 * The point body of sim/flung.js (PLAN3 EK: one model for a body flung): every man thrown, blasted,
 * crashed, fallen or knocked off flies as this record far from the camera (the jointed ragdoll near
 * it: sim/bodyRagdoll.js; the hand-off in sim/flung.js). Besides his middle it keeps his
 * orientation: `tilt` (rad: pitched towards `dir` about his left-right axis from upright, his facing
 * `yaw` kept) turning at `spin` rad/s through the air, rolled on along the ground, on his back or
 * his front once he lies: what the ragdoll is posed from when it takes him over.
 *
 *   startFlung(m, { v, at, from, kind, cause, stun, phase, spin, tilt }, now) → m.thrown (a flight not a throw's)
 */
export const THROW_FLIGHT = {
  hipThrow: { release: 0.5, along: 0.45, h: 1.3, vh: 3.2, vy: 0.8, tilt: 0.75 * Math.PI, spin: 5 },
  shoulderThrow: { release: 0.55, along: 0.5, h: 1.5, vh: 3.6, vy: 1.0, tilt: 0.75 * Math.PI, spin: 5.5 },
  footSweep: { release: 0.25, along: -0.15, h: 1.0, vh: -2.0, vy: 0.3, tilt: 0.35 * Math.PI, spin: 3 },
};
/* (tilt, spin: his pitch at the release, towards where he goes, and how fast it turns on: over the
   hip he lands on his back, his head back towards the thrower; swept, he goes over backwards.) */
/** His body: a ball round his hips (m); lying, his hips that far over the ground. */
export const BODY = { r: 0.28, lie: 0.15, hipsUp: 0.97 };
/** Off a wall: the share of the speed into it he comes back with; along it, kept. */
export const BOUNCE = { e: 0.35, along: 0.7 };
/** Rolling and sliding on the ground: m/s² taken off his speed; landing, the share of it kept. */
export const ROLL = { decel: 4.5, keep: 0.75 };
/** Lying: at least this long (s); hurt worse than HURT (health) he stays down. */
export const LIE = 1.2, HURT = 30;
const G = 9.81;
const SUB = 1 / 60;

/**
 * Start the flight of def thrown by kind (dir: the unit horizontal direction he goes, [x, z]),
 * now; `power`: the thrower's (1 a regular man). The stun: how long he is down at least.
 */
export function startThrown(def, kind, dir, now = 0, { power = 1, stun = 2 } = {}) {
  const T = THROW_FLIGHT[kind];
  if (!T) return null;
  const s = Math.sign(T.vh) || 1; // (a sweep: back the way he faces)
  const d = [dir[0] * s, dir[1] * s];
  def.thrown = {
    kind,
    phase: 'held',
    at: now + T.release,
    start: now,
    dir: d,
    c: null,
    v: null,
    power,
    from: def.p[1],
    downUntil: now + stun,
    rolled: 0,
    walls: 0,
    landings: 0,
    cause: 'throw',
    tier: 'point',
    tilt: 0,
    spin: 0,
  };
  def.landAt = null;
  return def.thrown;
}

/**
 * Any other flight (a blast, a crash, a fall, a tornado, a push, telekinesis): m.thrown from his
 * place now (or `at`, his middle), at v (m/s); phase 'air', 'ground' (sliding on) or 'lying' (come
 * to rest: up after LIE s, or `stun`); the stun: how long he is down at least. The sim's way in is
 * sim/flung.js fling (the tier, the event); this is the record alone (pure: ai/telekinesis.js).
 */
export function startFlung(m, { v = [0, 0, 0], at = null, from = null, kind = null, cause = 'knock', stun = 2, phase = 'air', spin = null, tilt = 0 } = {}, now = 0) {
  const hs = Math.hypot(v[0], v[2]);
  const yaw = m.yaw ?? 0;
  const c = at ? at.slice() : [m.p[0], m.p[1] + (phase === 'air' ? BODY.hipsUp : BODY.lie), m.p[2]];
  m.thrown = {
    kind: kind ?? cause,
    cause,
    tier: 'point',
    phase,
    at: 0,
    start: now,
    dir: hs > 1e-6 ? [v[0] / hs, v[2] / hs] : [Math.sin(yaw), Math.cos(yaw)],
    c,
    v: v.slice(),
    power: 1,
    from: from ?? m.p[1],
    downUntil: now + stun,
    rolled: 0,
    walls: 0,
    landings: phase === 'air' ? 0 : 1,
    tilt,
    // (a body knocked off its feet pitches over the way it goes: about a turn a second per 9 m/s)
    spin: spin ?? Math.min(8, hs * 0.7 + Math.max(0, v[1]) * 0.3),
  };
  if (phase === 'lying') lie(m.thrown, now);
  m.limp = { v: v.slice() };
  return m.thrown;
}

/** Come to rest: lying at least LIE s (or his daze), on his back or his front. */
function lie(T, now) {
  T.lieUntil = Math.max(now + LIE, T.downUntil);
  T.tilt = lyingTilt(T.tilt ?? 0);
  T.spin = 0;
}

/** The first flat tilt (lying: π/2 + kπ) a body turning from tilt at spin comes to (null: not turning). */
export function flatAfter(tilt, spin) {
  if (!spin) return null;
  const k = spin > 0 ? Math.floor((tilt - Math.PI / 2) / Math.PI) + 1 : Math.ceil((tilt - Math.PI / 2) / Math.PI) - 1;
  return Math.PI / 2 + k * Math.PI;
}

/** The tilt he comes to rest at: on his front (π/2) or his back (3π/2), whichever he is nearer. */
export function lyingTilt(t) {
  const a = ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return a < Math.PI ? Math.PI / 2 : 1.5 * Math.PI;
}

/** One step of a thrown man: the events of it (sim/thrown.js hurts him by them). */
export function stepThrown(m, dt, host, now) {
  const T = m.thrown;
  if (!T) return [];
  const ev = [];
  if (T.phase === 'held') {
    if (now < T.at) return ev;
    // let go: from the release point, with the throw's momentum
    const F = THROW_FLIGHT[T.kind];
    // (along the way he goes: over the thrower's hip, or back off his swept foot)
    const a = Math.abs(F.along);
    T.c = [m.p[0] + T.dir[0] * a, m.p[1] + F.h, m.p[2] + T.dir[1] * a];
    // (not into a wall: back out of it along the throw if the release point is in one)
    for (let k = 0; k < 6 && blocked(host, T.c); k++) T.c = [T.c[0] - T.dir[0] * 0.1, T.c[1], T.c[2] - T.dir[1] * 0.1];
    const vh = Math.abs(F.vh) * T.power;
    T.v = [T.dir[0] * vh, F.vy * T.power, T.dir[1] * vh];
    T.phase = 'air';
    T.from = m.p[1];
    T.tilt = F.tilt ?? 0;
    T.spin = (F.spin ?? 0) * T.power;
    // (thrown, he turns over as far as flat, on his back, and no further: a harder throw sends him
    // further and turns him sooner, not round again head over heels: FEAT-242 11)
    T.tiltEnd = flatAfter(T.tilt, T.spin);
    m.limp = { v: T.v.slice() };
    ev.push({ type: 'release', pos: T.c.slice(), v: T.v.slice() });
  }
  if (T.phase === 'air' || T.phase === 'ground') {
    for (let left = dt; left > 1e-9; left -= SUB) step(T, Math.min(SUB, left), host, ev);
    place(m, T, host);
    if (T.phase === 'lying') {
      lie(T, now);
      ev.push({ type: 'still', pos: T.c.slice() });
    }
    return ev;
  }
  if (T.phase === 'lying' && now >= T.lieUntil && !m.dead) {
    const hurt = (m.health ?? 100) < HURT;
    m.thrown = null;
    m.limp = null;
    ev.push({ type: 'up', hurt });
  }
  return ev;
}

/** Is his body (a ball round c) in something solid: sampled round it and at his hips. */
function blocked(host, c, r = BODY.r * 0.8) {
  return host.solid(c[0], c[1], c[2]) || host.solid(c[0] + r, c[1], c[2]) || host.solid(c[0] - r, c[1], c[2]) || host.solid(c[0], c[1], c[2] + r) || host.solid(c[0], c[1], c[2] - r);
}

function step(T, h, host, ev) {
  const c = T.c, v = T.v;
  // (in a gravity zone, host.gravity: the pull there, any way: sim/gravity.js)
  if (T.phase === 'air') {
    T.tilt = (T.tilt ?? 0) + (T.spin ?? 0) * h;
    if (T.tiltEnd != null && (T.spin ?? 0) * (T.tilt - T.tiltEnd) >= 0) (T.tilt = T.tiltEnd), (T.spin = 0);
    if (host.gravity) {
      const g = host.gravity(c);
      for (let a = 0; a < 3; a++) v[a] += g[a] * h;
    } else v[1] -= G * h;
  }
  else {
    // rolling and sliding on: the ground's grip takes his speed off
    const sp = Math.hypot(v[0], v[2]);
    const k = sp > 0 ? Math.max(0, sp - ROLL.decel * h) / sp : 0;
    v[0] *= k;
    v[2] *= k;
    T.rolled += sp * h;
    // (rolling over as he slides on: his turn slowed with his speed)
    T.spin = (T.spin ?? 0) * k;
    T.tilt = (T.tilt ?? 0) + (T.spin ?? 0) * h;
  }
  // across: each axis on its own; his body's edge that way in a wall (at his hips and a little up)
  for (const ax of [0, 2]) {
    if (Math.abs(v[ax]) < 1e-6) continue;
    const nx = c[ax] + v[ax] * h;
    const edge = c.slice();
    edge[ax] = nx + Math.sign(v[ax]) * BODY.r;
    const up = edge.slice();
    up[1] += 0.3;
    if (host.solid(edge[0], edge[1], edge[2]) || (T.phase === 'air' && host.solid(up[0], up[1], up[2]))) {
      const speed = Math.abs(v[ax]);
      const normal = [0, 0, 0];
      normal[ax] = -Math.sign(v[ax]);
      if (speed > 0.6) {
        T.walls++;
        ev.push({ type: 'wall', speed, normal, pos: [edge[0], edge[1], edge[2]], v: v.slice() });
      }
      // back off it; along it, slowed
      v[ax] = -v[ax] * BOUNCE.e;
      const o = ax === 0 ? 2 : 0;
      v[o] *= BOUNCE.along;
      if (T.phase === 'ground' && speed > 0.6) {
        // (knocked off the ground by it a little: he comes back off it as a body)
        T.phase = 'air';
        v[1] = Math.max(v[1], 0.3);
      }
    } else c[ax] = nx;
  }
  // down: the ground under him
  const floor = host.floor(c[0], c[2], c[1] + 0.3) ?? 0;
  if (T.phase === 'air') {
    const ny = c[1] + v[1] * h;
    if (v[1] <= 0 && ny - BODY.lie <= floor) {
      c[1] = floor + BODY.lie;
      const vh = Math.hypot(v[0], v[2]);
      T.landings++;
      ev.push({ type: 'land', vy: -v[1], vh, drop: Math.max(0, T.from - floor), pos: [c[0], floor, c[2]] });
      v[1] = 0;
      v[0] *= ROLL.keep;
      v[2] *= ROLL.keep;
      T.spin = (T.spin ?? 0) * 0.4;
      T.phase = 'ground';
      T.from = floor;
    } else c[1] = ny;
  } else {
    if (floor < c[1] - BODY.lie - 0.3) {
      // off a ledge, down a stair: in the air again (the drop counted from where he went off)
      T.phase = 'air';
      T.from = c[1] - BODY.lie;
      v[1] = 0;
    } else c[1] = floor + BODY.lie;
    if (T.phase === 'ground' && Math.hypot(v[0], v[2]) < 0.05) T.phase = 'lying';
  }
}

/** His place in the sim (his feet, as for a man standing): under his hips, never under the ground. */
function place(m, T, host) {
  const c = T.c;
  const floor = host.floor(c[0], c[2], c[1] + 0.3) ?? 0;
  m.p = [c[0], T.phase === 'air' ? Math.max(floor, c[1] - BODY.hipsUp) : floor, c[2]];
  if (m.limp) m.limp.v = T.v.slice();
}
