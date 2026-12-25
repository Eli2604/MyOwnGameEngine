import { fireGun } from './tankDynamics.js';
import { driverOf } from './cars.js';
import { ballisticSolution, stepTankRounds, ROUNDS, lineClear } from './tankGun.js';
import { MAT } from './materials.js';
import { stepTankCrew } from '../ai/tankCrew.js';
import { stepProjectile } from './projectiles.js';
import { tuned } from '../rig/rigTuning.js';
import { liveFlight } from '../rig/munitions.js';

/** m: a range's danger area round the line of fire (either side of it, and round the point of aim: the burst's fragments). */
export const RANGE_DANGER = tuned('tank#tank', {}, { group: 'range' }); // (public/examples/rigs/tank.rig.json, PLAN3 HH, FEAT-206 WP-3; live)
const DANGER = RANGE_DANGER;
/**
 * A range's check fire (its own sector shots, not a crew's at war): any other vehicle in the danger area, round the
 * line of fire out past the target (where a round that goes through or over it flies on) or round the point of aim
 * (the burst's fragments), now or where it will be in DANGER.ahead s. The driving tank on the armour range crossed the
 * lane behind the bunker as an HE round burst on it: a track thrown, it stood for good (PLAN3 HI). { kind, car } or null.
 */
function rangeClear(sim, c, p) {
  const fx = p[0] - c.x, fz = p[2] - c.z, L = Math.hypot(fx, fz);
  if (L < 6) return null;
  const dx = fx / L, dz = fz / L;
  for (const o of sim.world.cars ?? []) {
    if (o === c) continue;
    const r = Math.max(o.spec?.L ?? 4.4, o.spec?.W ?? 1.8) / 2;
    for (const k of [0, DANGER.ahead]) {
      const x = o.x + (o.vx ?? 0) * k - c.x, z = o.z + (o.vz ?? 0) * k - c.z;
      const s = x * dx + z * dz, d = Math.abs(x * dz - z * dx);
      if ((s > 4 && d < DANGER.side + r) || Math.hypot(x - fx, z - fz) < DANGER.aim + r) return { kind: 'car', car: o };
    }
  }
  return null;
}

/**
 * Launchers (PLAN2 I): the rocket truck's pod (c.rl: it turns and elevates to its aim, then fires
 * its six rockets one after another: a ripple), the naval canister launcher (w.navalLaunchers:
 * four canisters on a deck rack, a missile out of the next one, its booster, its long burn), and
 * the tanks' fire control (tankFireControl): one that fires by itself at a target when no one is
 * in it (its fireEvery) watches its sector between shots and lays on the target before each, a
 * crewed one watches its sector as it drives and lays on what it makes out on the range. Their
 * rounds fly in sim/tankGun.js (stepped here). The rockets are the simulation's (sim.fireRocket:
 * a motor, a blast where they hit); the pod is laid by their flight (rocketRange), not a guess.
 */
// its numbers: public/examples/rigs/rocket-truck.rig.json, rig rocketTruck's tuning 'pod.*' (PLAN3 HH, FEAT-206 WP-3; live: the Rig workbench's Tuning)
export const POD = tuned('rocket-truck#rocketTruck', {}, { group: 'pod' });
// its numbers: public/examples/rigs/naval-launcher.rig.json, rig navalLauncher's tuning (PLAN3 HH, FEAT-206 WP-3; live: the Rig workbench's Tuning)
export const NAVAL = tuned('naval-launcher#navalLauncher');
// their rounds: the same rig files' munitions (FEAT-243; live: the Rig workbench's Munitions)
export const ROCKET = liveFlight('rocket-truck#rocketTruck/rocket');
export const MISSILE = liveFlight('naval-launcher#navalLauncher/missile');

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * How far a rocket off the pod at elevation el goes before it comes down to dy m below the pod's
 * mouth: its flight as sim/explosions.js stepProjectiles flies it (out of the pod at ROCKET.v0,
 * its motor's ROCKET.accel m/s² for ROCKET.burn s, gravity).
 */
export function rocketRange(el, dy = 0) {
  const dt = 0.01;
  const b = { p: [0, 0, 0], v: [ROCKET.v0 * Math.cos(el), ROCKET.v0 * Math.sin(el), 0] };
  for (let t = 0; t < 30; t += dt) {
    stepProjectile(b, dt, { thrust: t < ROCKET.burn ? ROCKET.accel : 0 }); // (sim/projectiles.js, as the rocket flies)
    if (b.v[1] < 0 && b.p[1] <= -dy) return b.p[0];
  }
  return b.p[0];
}

/** The pod's aim for a point: its traverse (relative to the truck) and the elevation its rockets' flight needs (the flat arc). */
export function podAim(c, p) {
  const dx = p[0] - c.x, dz = p[2] - c.z;
  const bearing = Math.atan2(-dz, dx); // (the yaw that points at it: forward is (cos, 0, -sin))
  let rel = bearing - c.yaw;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const R = Math.hypot(dx, dz);
  // (its mouth ~3 m over the truck's ground, ~1.8 m along the pod; the point's height)
  const dy = c.y + 3.6 - p[1];
  let lo = 0.005, hi = 0.75;
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (rocketRange(mid, dy) < R - 1.8) lo = mid;
    else hi = mid;
  }
  return { rel, el: clamp((lo + hi) / 2, 0.005, 1.0), R };
}

/** A ripple from the truck at point p (its pod first turned and raised to it). */
export function rippleAt(c, p) {
  if (!c.rl || c.rl.rockets <= 0 || c.rl.ripple) return false;
  const A = podAim(c, p);
  c.rl.want = A;
  c.rl.ripple = true;
  c.rl.next = 0;
  return true;
}

/** The pod's mouth (the rockets' start) and its direction now. */
export function podLine(c) {
  const R = c.rl;
  const yaw = c.yaw + R.pod;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ce = Math.cos(R.el), se = Math.sin(R.el);
  const dir = [cy * ce, se, -sy * ce];
  // (the turntable over the rear axles, the pod's mouth to the front-top)
  const tx = c.x - Math.cos(c.yaw) * 1.9, tz = c.z + Math.sin(c.yaw) * 1.9;
  return { from: [tx + dir[0] * 1.8, c.y + 2.9 + dir[1] * 1.8, tz + dir[2] * 1.8], dir };
}

export function stepLaunchers(sim, dt) {
  const w = sim.world;
  const t = w.time ?? 0;
  for (const c of w.cars ?? []) {
    // the rocket truck's pod
    if (c.rl) {
      const R = c.rl;
      if (R.want) {
        R.pod += clamp(R.want.rel - R.pod, -POD.traverse * dt, POD.traverse * dt);
        R.el += clamp(R.want.el - R.el, -POD.elevate * dt, POD.elevate * dt);
      } else R.el += clamp(0 - R.el, -POD.elevate * dt, POD.elevate * dt);
      const laid = R.want && Math.abs(R.want.rel - R.pod) < 0.01 && Math.abs(R.want.el - R.el) < 0.01;
      if (R.ripple && laid) {
        R.next -= dt;
        if (R.next <= 0 && R.rockets > 0) {
          const L = podLine(c);
          sim.fireRocket(L.from, L.dir.map((v) => v * ROCKET.v0), ROCKET.he);
          R.rockets--;
          R.fired = (R.fired ?? 0) + 1;
          R.next = POD.rate;
          w.events?.push({ type: 'rocketLaunch', pos: L.from.slice(), time: t, name: `rocket ${POD.rockets - R.rockets} of the ripple` });
          if (R.rockets <= 0) {
            R.ripple = false;
            R.want = null;
            R.reloadAt = t + POD.reload;
          }
        }
      }
      if (R.rockets <= 0 && R.reloadAt != null && t >= R.reloadAt) (R.rockets = POD.rockets), (R.reloadAt = null);
      // by itself, at its target, when no one drives it
      if (R.every > 0 && !driverOf(c) && !R.ripple && R.rockets > 0 && t - (R.lastAuto ?? -1e9) >= R.every && t > 3) {
        R.lastAuto = t;
        rippleAt(c, R.target(c));
      }
    }
    // a tank: yours fires when you say (Space); one by itself, its fire control
    if (c.td) {
      const T = c.td;
      if (T.fireReq) {
        T.fireReq = false;
        fireGun(sim, c);
      }
      tankFireControl(sim, c, dt, t);
    }
  }
  // the tanks' rounds in flight (sim/tankGun.js)
  stepTankRounds(sim, dt);
  // the naval launchers: a missile out of the next canister at its time
  for (const N of w.navalLaunchers ?? []) {
    if (!(N.every > 0) || N.left <= 0 || t - (N.last ?? -1e9) < N.every || t < 4) continue;
    N.last = t;
    const k = NAVAL.canisters - N.left;
    N.left--;
    const a = (NAVAL.angle * Math.PI) / 180;
    const dir = [N.fwd[0] * Math.cos(a), Math.sin(a), N.fwd[2] * Math.cos(a)];
    const off = (k - 1.5) * 0.7;
    // (out of the canister's mouth, clear of the voxels its rack is drawn in: at coarse voxels they reach past it)
    const out = 3.2 + 1.5 * (w.h ?? 0.25);
    const from = [N.p[0] + N.across[0] * off + dir[0] * out, N.p[1] + 1.2 + dir[1] * out, N.p[2] + N.across[2] * off + dir[2] * out];
    sim.fireRocket(from, dir.map((v) => v * MISSILE.v0), MISSILE.he);
    const g = w.projectiles[w.projectiles.length - 1];
    if (g) (g.burn = MISSILE.burn), (g.missile = true);
    N.fired = (N.fired ?? 0) + 1;
    w.events?.push({ type: 'missileLaunch', pos: from.slice(), time: t, name: `a missile out of canister ${k + 1}` });
  }
}

/* ------------------------------------------------------------------ a tank's fire control */

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const DEG = Math.PI / 180;
/**
 * The sector watch: the turret swept across its arc (± arc) at `rate`, a pause at each end; `lay`
 * s before a shot the gunner lays on the target; a crewed tank looks for a target every
 * `lookEvery` s and stays laid on it for `lookFor` s.
 */
// its numbers: public/examples/rigs/tank.rig.json, rig tank's tuning 'watch.*' (PLAN3 HH, FEAT-206 WP-3; live: the Rig workbench's Tuning)
export const WATCH = tuned('tank#tank', {}, { group: 'watch' });

/** The turret ring's centre (world x, z) and the gun's trunnions' height. */
function ringOf(c) {
  const S = c.spec;
  return { x: c.x + Math.cos(c.yaw) * (S.turretX ?? -0.35), z: c.z - Math.sin(c.yaw) * (S.turretX ?? -0.35), y: c.y + (S.turretH ?? 2.18) };
}

/**
 * The turret's angle (relative to the hull) and the gun's elevation that put a round of `kind` on
 * point p (its drag counted: sim/tankGun.js ballisticSolution), and its time of flight there.
 */
export function laySolution(c, p, kind = 'he') {
  const r = ringOf(c);
  const dx = p[0] - r.x, dz = p[2] - r.z;
  const yaw = wrap(Math.atan2(-dz, dx) - c.yaw);
  const R = Math.max(0, Math.hypot(dx, dz) - 1.2);
  const { el, tof } = ballisticSolution(R, p[1] - r.y, kind);
  return { yaw, el, R, tof };
}

const GROUNDS = new Set(['soil', 'quarrySand', 'grass', 'beachSand', 'sand', 'gravel', 'mud', 'tephra', 'whiteSand', 'blackSand', 'desertSand', 'pebbles'].map((n) => MAT[n]).filter((v) => v != null));
/**
 * Where to lay on a target standing at p (its foot): low on it (0.8 m up: shot away at its foot, a
 * wall comes down), or, once that is gone, what is left of it nearest there (within 4 m, the
 * lowest first: a gunner lays on what still stands); nothing left: that point itself.
 */
export function aimPoint(w, p) {
  const q = [p[0], p[1] + 0.8, p[2]];
  if (!w.mat || !w.idx) return q;
  const h = w.h;
  const R = Math.ceil(4 / h);
  const cx = Math.floor(q[0] / h), cy = Math.floor(q[1] / h), cz = Math.floor(q[2] / h);
  let best = null, bd = Infinity;
  for (let dz = -R; dz <= R; dz++)
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx, y = cy + dy, z = cz + dz;
        if (x < 0 || y < 1 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) continue;
        const i = w.idx(x, y, z);
        // (standing: not the ground, not what is falling)
        if (!w.mat[i] || GROUNDS.has(w.mat[i]) || w.flags[i] & 2) continue; // (2: F_FALLING)
        const d = dx * dx + (dy > 0 ? 3 : 1) * dy * dy + dz * dz;
        if (d < bd) (bd = d), (best = w.center(x, y, z));
      }
  return best ?? q;
}

/** What a crewed tank looks for on a range: its concrete walls and bunkers (found once). */
function rangeTargets(w) {
  if (w._rangeTargets) return w._rangeTargets;
  const out = [];
  for (const e of w.objectTree ?? []) {
    const r = e?.rec;
    if (r?.type === 'wall' && r.params?.material === 'concrete' && Number.isFinite(r.x) && Number.isFinite(r.z)) out.push([r.x, Number.isFinite(r.y) ? r.y : 0, r.z]);
  }
  return (w._rangeTargets = out);
}

/**
 * A tank's fire control when no one is at its gun (c.td.lay: what sim/tankDynamics.js turns the
 * turret and the gun to, at their drives' rates):
 *  - firing by itself (fireEvery): between shots the gunner watches his sector round the target's
 *    bearing (the turret swept across it, a pause at each end); WATCH.lay s before the next shot
 *    he lays on the target (the ballistic solution for the round loaded: c.td.ammo in turn) and
 *    fires once laid (within 0.15 mrad), loaded, and the time has come;
 *  - a crewed tank (driven, not by you): its crew fight it (ai/tankCrew.js: what is hostile in
 *    sight laid on and fired at, a short halt for a long shot); nothing hostile, its sector watch
 *    ahead of the hull, and every WATCH.lookEvery s it lays on the nearest of the range's targets
 *    in front of it for a while.
 */
export function tankFireControl(sim, c, dt, t) {
  const w = sim.world;
  const T = c.td;
  if (c.player) {
    T.lay = null;
    return;
  }
  const crewed = !!driverOf(c);
  const firing = T.every > 0 && !crewed && t > 3;
  if (!firing && !crewed) {
    // (no one at the gun: the turret stays where it is; a lay given from outside, a test's, stands)
    if (T.layBy === 'fc') T.lay = null;
    return;
  }
  T.layBy = 'fc';
  T.watch ??= { ph: 0, dir: 1, hold: 0 };
  const W = T.watch;
  // the sector watch: an angle swept across the arc round a centre bearing (relative to the hull)
  const sweep = (centre) => {
    if (W.hold > 0) W.hold -= dt;
    else {
      W.ph += W.dir * WATCH.rate * dt;
      if (Math.abs(W.ph) >= WATCH.arc) {
        W.ph = Math.sign(W.ph) * WATCH.arc;
        W.dir = -W.dir;
        W.hold = WATCH.pause;
      }
    }
    return { yaw: wrap(centre + W.ph), el: 0.5 * DEG };
  };
  if (firing) {
    const seq = T.ammo ?? ['he'];
    const kind = seq[(T.fired ?? 0) % seq.length];
    const due = (T.lastAuto ?? -1e9) + T.every;
    const P0 = T.target(c);
    if (t >= due - WATCH.lay) {
      // laid on the target: what is left of it nearest the point of aim (looked for once a shot)
      if (!T.aimAt || T.aimShot !== T.fired) {
        T.aimAt = aimPoint(w, P0);
        T.aimShot = T.fired;
      }
      const L = laySolution(c, T.aimAt, kind);
      T.lay = { yaw: L.yaw, el: L.el };
      T.laying = true;
      const laid = Math.abs(wrap(L.yaw - T.turret)) < 1.5e-4 && Math.abs(L.el - T.gunEl) < 1.5e-4;
      // (never with one of ours, or anyone, in the line of fire: he waits till it is clear)
      T.blockedBy = laid && t >= due ? lineClear(sim, c, T.aimAt) ?? rangeClear(sim, c, T.aimAt) : null;
      if (laid && t >= due && T.reload <= 0 && !T.blockedBy) {
        T.lastAuto = t;
        T.laying = false;
        fireGun(sim, c, kind);
      }
      return;
    }
    T.laying = false;
    T.lay = sweep(laySolution(c, P0).yaw);
    return;
  }
  // crewed: at war, the crew's own (ai/tankCrew.js: what is hostile looked for, laid on, fired at)
  if (stepTankCrew(sim, c, dt, t, laySolution)) return;
  // nothing hostile: the sector ahead; now and then laid on the nearest target in front of it (within 250 m)
  W.look = (W.look ?? 0) + dt;
  if (W.look > WATCH.lookEvery) {
    W.look = 0;
    let best = null, bd = 250;
    for (const p of rangeTargets(w)) {
      const L = laySolution(c, aimPoint(w, p));
      if (Math.abs(L.yaw) < 100 * DEG && L.R < bd) (bd = L.R), (best = p);
    }
    W.on = best ? { p: best, until: t + WATCH.lookFor } : null;
  }
  if (W.on && t < W.on.until) {
    const L = laySolution(c, aimPoint(w, W.on.p));
    T.lay = { yaw: L.yaw, el: L.el };
    T.laying = true;
    return;
  }
  T.laying = false;
  T.lay = sweep(0);
}
