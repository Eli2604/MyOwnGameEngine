/**
 * A train's longitudinal dynamics (no three.js): the electric multiple unit of the Port city
 * railway (src/rail/trainData.js) along its route, and the driver (or the automatic one, an ATO)
 * who works its controller to the speed limits, the signals and the stop at the platform.
 *
 *   m · k_rot · dv/dt = F_traction(v, notch) − F_brake − R(v) − m g · grade
 *
 *  - traction: a constant force up to the base speed (~1 m/s² on the level, as an EMU starts),
 *    then constant power beyond it (the force falling as 1/v): F = notch · min(F0, P / v);
 *  - braking: blended electro-pneumatic, a deceleration asked of it (service up to 1.0 m/s²,
 *    the emergency 1.5): F_b = m · b, taking the train down to a stand;
 *  - running resistance (Davis): R = A + B v + C v² (rolling, the bearings, the air);
 *  - the grade: m g sin θ ≈ m g · grade (rise per metre, along the way of travel).
 *
 * The driver plans to a braking curve below the service brake (PLAN_B): for each thing ahead
 * (a lower limit starting, a red signal, the platform's stop) the speed from which he can still
 * come down to it there, v = √(v_t² + 2 b d); he drives to the least of them and the limit he is
 * in (held until the train's tail is out of a lower one), and on the last approach brakes just
 * as hard as it takes (v² / 2d) to stop at the mark.
 */

export const EMU = {
  mass: 132000, // kg, 3 cars empty (a Desiro ML's ~132 t)
  perPassenger: 75, // kg
  rot: 1.06, // the rotating masses' share (wheels, motors, gears)
  F0: 150000, // N of tractive effort to the base speed (≈ 1 m/s² at 140 t with the rotating mass)
  vBase: 20, // m/s: the base speed; constant power beyond it
  davis: { A: 2200, B: 32, C: 6.5 }, // N, N/(m/s), N/(m/s)²
  service: 1.0, // m/s²: the full service brake
  emergency: 1.5, // m/s²
  vmax: 27.8, // m/s: 100 km/h
  jerk: 0.8, // m/s³: how fast the effort changes (the passengers standing)
};
export const G = 9.81;
/** The driver's planning deceleration (below the full service brake: a margin). */
export const PLAN_B = 0.75;

/** Tractive effort at v (N), the controller at notch 0..1. */
export function traction(v, notch = 1, spec = EMU) {
  const P = spec.F0 * spec.vBase;
  return notch * Math.min(spec.F0, P / Math.max(0.1, v));
}
/** Running resistance at v (N): Davis. */
export function resistance(v, spec = EMU) {
  const D = spec.davis;
  return v > 1e-4 ? D.A + D.B * v + D.C * v * v : 0;
}

/**
 * One step of a train's motion: tr.v, tr.x on by dt under its controls (tr.notch 0..1, tr.brake
 * m/s² asked; the emergency brake tr.emergency), on a grade. Returns the acceleration.
 */
export function stepMotion(tr, dt, grade, spec = EMU) {
  const m = spec.mass + (tr.load ?? 0) * spec.perPassenger;
  const me = m * spec.rot;
  const b = tr.emergency ? spec.emergency : Math.min(spec.service, Math.max(0, tr.brake ?? 0));
  const F = traction(tr.v, b > 0 ? 0 : tr.notch ?? 0, spec);
  const Fg = m * G * grade;
  let a = (F - resistance(tr.v, spec) - Fg) / me;
  // the brake: what it takes off (holding the train at a stand: no rolling back on a grade)
  if (b > 0 || tr.v <= 1e-4) {
    const ab = b;
    if (tr.v <= 1e-4 && F <= Math.abs(Fg) + spec.davis.A && (b > 0 || F === 0)) {
      tr.v = 0;
      tr.a = 0;
      return 0;
    }
    a -= ab;
  }
  let v = tr.v + a * dt;
  if (v < 0) {
    // (it stops within the step: where, not past it)
    const tStop = a < 0 ? tr.v / -a : dt;
    tr.x += (tr.v * tStop) / 2;
    tr.v = 0;
    tr.a = a;
    return a;
  }
  tr.x += ((tr.v + v) / 2) * dt;
  tr.v = Math.min(v, spec.vmax * 1.05);
  tr.a = a;
  return a;
}

/** The speed from which one can come down to vt at a mark d ahead, braking at b. */
export const curve = (vt, d, b = PLAN_B) => Math.sqrt(Math.max(0, vt * vt + 2 * b * Math.max(0, d)));

/**
 * The automatic driver: the controls (notch, brake) for a train at x, v on its route, given
 * what is ahead: targets [{ x, v }] (a lower limit from x on, a stop at x with v 0) and the
 * limit it is in now. Sets tr.notch, tr.brake; returns the speed it aims at.
 */
export function drive(tr, limitNow, targets, dt, spec = EMU) {
  let vAim = limitNow;
  let stop = null;
  for (const T of targets) {
    const d = T.x - tr.x;
    const vc = curve(T.v, d);
    if (vc < vAim) vAim = vc;
    if (T.v === 0 && d > -0.5 && (!stop || d < stop.d)) stop = { d, T };
  }
  let notch = 0, brake = 0;
  // the last approach to a stop: as hard as it takes to stop at the mark (v² / 2d), once that
  // is near the planning rate; creeping the last bit
  if (stop) {
    const need = stop.d > 0.05 ? (tr.v * tr.v) / (2 * stop.d) : tr.v > 0 ? spec.service : 0;
    if (need >= PLAN_B * 0.92 || (stop.d < 0.3 && tr.v < 0.6)) {
      brake = Math.min(spec.service, Math.max(need, stop.d < 0.3 ? 0.6 : 0));
      tr.notch = 0;
      tr.brake = brake;
      tr.aim = 0;
      return 0;
    }
    if (stop.d < 2 && tr.v < 0.8 && tr.v > 0.05) {
      // (rolling up to it slowly: coast)
      tr.notch = 0;
      tr.brake = 0;
      tr.aim = 0.8;
      return 0.8;
    }
    if (stop.d < 2 && tr.v <= 0.05) vAim = Math.max(vAim, 0.8); // (stopped short: on a little)
  }
  const dv = vAim - tr.v;
  if (dv > 0.4) notch = Math.min(1, dv / 1.5 + 0.2);
  else if (dv > -0.2) {
    // holding the speed: just what the resistance and the grade take
    const m = (spec.mass + (tr.load ?? 0) * spec.perPassenger);
    const need = resistance(tr.v, spec) + m * G * (tr.grade ?? 0);
    notch = need > 0 ? Math.min(1, need / Math.max(1, traction(tr.v, 1, spec))) : 0;
    if (need < 0) brake = Math.min(spec.service, -need / m);
  } else brake = Math.min(spec.service, (-dv) * 0.8 + 0.2);
  // the effort changes at the jerk's rate (smooth for those standing)
  const was = (tr.notch ?? 0) - (tr.brake ?? 0) / spec.service;
  const want = notch - brake / spec.service;
  const k = (spec.jerk * dt) / spec.service;
  const now = Math.abs(want - was) <= k * 2 ? want : was + Math.sign(want - was) * k * 2;
  tr.notch = Math.max(0, now);
  tr.brake = Math.max(0, -now) * spec.service;
  tr.aim = vAim;
  return vAim;
}
