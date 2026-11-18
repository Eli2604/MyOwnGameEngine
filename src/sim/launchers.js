import { fireGun } from './tankDynamics.js';
import { driverOf } from './cars.js';

/**
 * Launchers (PLAN2 I): the rocket truck's pod (c.rl: it turns and elevates to its aim, then fires
 * its six rockets one after another: a ripple), the naval canister launcher (w.navalLaunchers:
 * four canisters on a deck rack, a missile out of the next one, its booster, its long burn), and
 * the tanks that fire by themselves at a target when no one is in them (their fireEvery).
 * The rockets are the simulation's (sim.fireRocket: a motor, a blast where they hit).
 */
export const POD = { rockets: 6, rate: 0.6, traverse: 0.35, elevate: 0.18, reload: 60, muzzle: 30 };
export const NAVAL = { canisters: 4, angle: 35, boost: 45, burn: 6, energy: 2.2e6 };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** The pod's aim for a point: its traverse (relative to the truck) and elevation (a high arc). */
export function podAim(c, p) {
  const dx = p[0] - c.x, dz = p[2] - c.z;
  const bearing = Math.atan2(-dz, dx); // (the yaw that points at it: forward is (cos, 0, -sin))
  let rel = bearing - c.yaw;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const R = Math.hypot(dx, dz);
  // (the motor's push: an effective speed; the elevation for the range on that)
  const v = 95;
  const el = clamp(0.5 * Math.asin(clamp((R * 9.81) / (v * v), 0, 1)), 0.25, 1.0);
  return { rel, el, R };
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
          sim.fireRocket(L.from, L.dir.map((v) => v * POD.muzzle), 1.2e6);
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
    // a tank that fires by itself
    if (c.td) {
      const T = c.td;
      if (T.fireReq) {
        T.fireReq = false;
        fireGun(sim, c);
      }
      if (T.every > 0 && !driverOf(c) && t > 3) {
        // laid on its target: the turret round, the gun up for the range (flat: it is near)
        const p = T.target(c);
        const dx = p[0] - c.x, dz = p[2] - c.z;
        let rel = Math.atan2(-dz, dx) - c.yaw;
        rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        T.turretIn = clamp((rel - T.turret) * 3, -1, 1);
        T.elevIn = clamp((Math.atan2(p[1] - (c.y + 2), Math.hypot(dx, dz)) - T.gunEl) * 6, -1, 1);
        if (Math.abs(rel - T.turret) < 0.01 && t - (T.lastAuto ?? -1e9) >= T.every) {
          T.lastAuto = t;
          fireGun(sim, c);
        }
      }
    }
  }
  // the naval launchers: a missile out of the next canister at its time
  for (const N of w.navalLaunchers ?? []) {
    if (!(N.every > 0) || N.left <= 0 || t - (N.last ?? -1e9) < N.every || t < 4) continue;
    N.last = t;
    const k = NAVAL.canisters - N.left;
    N.left--;
    const a = (NAVAL.angle * Math.PI) / 180;
    const dir = [N.fwd[0] * Math.cos(a), Math.sin(a), N.fwd[2] * Math.cos(a)];
    const off = (k - 1.5) * 0.7;
    const from = [N.p[0] + N.across[0] * off + dir[0] * 3.2, N.p[1] + 1.2 + dir[1] * 3.2, N.p[2] + N.across[2] * off + dir[2] * 3.2];
    sim.fireRocket(from, dir.map((v) => v * NAVAL.boost), NAVAL.energy);
    const g = w.projectiles[w.projectiles.length - 1];
    if (g) (g.burn = NAVAL.burn), (g.missile = true);
    N.fired = (N.fired ?? 0) + 1;
    w.events?.push({ type: 'missileLaunch', pos: from.slice(), time: t, name: `a missile out of canister ${k + 1}` });
  }
}
