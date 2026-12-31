import { makeCar, sfx, startEngine, G } from './carPhysics.js';
import { SuspensionRig } from '../physics/suspension.js';
import { wheelGround } from './ground.js';
import { tyreOf } from './tyres.js';
import { tuned } from '../rig/rigTuning.js';

/**
 * A large luxury SUV's dynamics (docs/plans/history/PLAN1.md 11), per wheel (opt-in: spec.dyn 'multibody'; the old
 * cars keep sim/carPhysics.js's axle model). Pure: numbers in, numbers out.
 *
 * The class: ~4.93 m long, 1.98 m wide, 1.70 m high, 2.90 m wheelbase, ~2.1 t, a turbo V6 (~250
 * kW, 550 N m), an 8-speed automatic with a torque converter, all-wheel drive through a clutch
 * coupling, air suspension. An original vehicle ("Luxury SUV"), no brand's.
 *
 *  - The body: a sprung mass with heave, pitch and roll on four corners; each corner an unsprung
 *    mass (wheel, upright, brake: ~45 kg) on its tyre (a vertical spring), under an air spring
 *    (its rate for ~1.3 Hz), a digressive damper, bump and rebound stops, and anti-roll bars
 *    between left and right. The tyres' forces act at the contact patches: braking pitches it
 *    nose down, a turn rolls it out, the load on each tyre is what its spring and tyre carry
 *    (the roll centre's share across directly).
 *  - The tyres: a Magic Formula (Pacejka) for the longitudinal and the lateral force, with load
 *    sensitivity and combined slip (each falls with the other's slip); relaxation lengths give
 *    the slip a lag (and the tyre a spring at a standstill: no low-speed fix needed).
 *  - The wheels: each its own spin; the drive's torque, the brake, the tyre's pull.
 *  - The drivetrain: the engine (a turbo's flat torque), a torque converter (its torque
 *    multiplication from a stall; locked up from 2nd), an 8-speed automatic, the rear axle
 *    driven and the front through a clutch coupling (more to the front as the rear slips), open
 *    differentials (each wheel of an axle the same torque: an unloaded wheel spins).
 *  - Brakes per wheel (front biased); ABS (each wheel's pressure let off when it locks), traction
 *    control (a spinning driven wheel braked, the engine cut), ESP (a yaw beyond what the
 *    steering asks: the outer front braked; pushing wide: the inner rear).
 *  - Its tyres by their air (sim/tyres.js tyreOf: a round, a spike strip, glass, a blowout): soft,
 *    each squashes more under its load (the corner lower), with less grip and cornering stiffness and
 *    more drag; flat, its rim on the road: the car pulls to that side.
 *  - The arms (armsOf: physics/suspension.js, jointed in the shared engine): each corner's travel
 *    swings its control arms, tilts its upright, compresses its spring joint, stepped with the car;
 *    an arm broken off (a blow on the wheel, a crash: sim/suvParts.js) takes the corner off (c.susp.off):
 *    no tyre under it, the body's corner down on the ground, scraping.
 *
 * Frame as the old car's (x forward, y up, z right; yaw about y, + left; pitch + nose up; roll
 * + right side down); c.y the origin on the ground between the wheels.
 * Corners: 0 FL, 1 FR, 2 RL, 3 RR.
 */
export const SUV_SUBSTEP = 1 / 960;

// its numbers: public/examples/rigs/suv.rig.json, rig suv's tuning (FEAT-206, WP-F206; live: the Rig workbench's
// Tuning): 'body.*' (its size, mass, tracks, wheels, ride, drag; the placement's own laid over them), 'susp.*' (tyres'
// and stops' springs, anti-roll bars, roll centres), 'tyre.*' (the Magic Formula), 'engine.*', 'torque.*' (its curve,
// friction, the converter's over-run), 'drive.*' (converter, gears, coupling, brakes, steering). The code keeps the rules.
export const SUV_BODY = tuned('suv#suv', {}, { group: 'body' });
const SUSP = tuned('suv#suv', {}, { group: 'susp' });
const TYRE = tuned('suv#suv', {}, { group: 'tyre' });
const ENGINE = tuned('suv#suv', {}, { group: 'engine' });
const TORQUE = tuned('suv#suv', {}, { group: 'torque' });
const DRIVE = tuned('suv#suv', {}, { group: 'drive' });
// (its per-step numbers, FEAT-206 WP-MUN: the starter, the idle governor, the shifts, the converter, traction control,
// ESP and ABS; live)
const START = tuned('suv#suv', {}, { group: 'start' });
const GOV = tuned('suv#suv', {}, { group: 'governor' });
const SHIFT = tuned('suv#suv', {}, { group: 'shift' });
const CONV = tuned('suv#suv', {}, { group: 'converter' });
const TRAC = tuned('suv#suv', {}, { group: 'traction' });
const ESP = tuned('suv#suv', {}, { group: 'esp' });
const ABS = tuned('suv#suv', {}, { group: 'abs' });
const clone = (v) => JSON.parse(JSON.stringify(v));
const RPM = 60 / (2 * Math.PI);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** The SUV's spec (params from its model: library/models/suv.json). */
export function suvSpec(p = {}) {
  const B = SUV_BODY;
  const L = p.length ?? B.length, W = p.width ?? B.width, H = p.height ?? B.height;
  const wb = p.wheelbase ?? B.wheelbase;
  // (0 or none: its own 2.1 t. The model's mass param is 0, "by its size", as the editor fills it in:
  // taken as 0 kg the body had no mass and no inertia, and on the first step with a driver in, it and
  // he went to NaN: he vanished as he sat down)
  const mass = p.mass > 0 ? p.mass : B.mass;
  const frontShare = p.frontShare ?? B.frontShare; // (of the weight on the front axle)
  const unsprung = B.unsprung;
  const ms = mass - 4 * unsprung;
  const a = wb * (1 - frontShare), b = wb * frontShare; // CG to front, rear axle
  const trackF = B.trackF, trackR = B.trackR;
  const cgH = p.cgH ?? B.cgH;
  const R = B.wheelR;
  // air springs: their rate for the ride frequency on the sprung mass over each corner
  const f = p.rideHz ?? B.rideHz; // (with the tyre in series: ~1.3 Hz at the body)
  const wn2 = (2 * Math.PI * f) ** 2;
  const msF = (ms * b) / wb / 2, msR = (ms * a) / wb / 2;
  const kF = msF * wn2, kR = msR * wn2;
  const damp = (k, m) => 2 * (p.damping ?? B.damping) * Math.sqrt(k * m);
  return {
    dyn: 'multibody',
    name: 'Luxury SUV',
    L, W, H, heavy: true, mass, powertrain: 'petrol', single: false,
    wheelbase: wb, a, b, wheelX: wb / 2, cgX: (b - a) / 2, track: (trackF + trackR) / 2, trackF, trackR, cgH,
    wheelR: R, wheelI: B.wheelI, unsprung, ms,
    corners: [
      { x: a, y: -trackF / 2, k: kF, c: damp(kF, msF), W: msF * G, front: true },
      { x: a, y: trackF / 2, k: kF, c: damp(kF, msF), W: msF * G, front: true },
      { x: -b, y: -trackR / 2, k: kR, c: damp(kR, msR), W: msR * G, front: false },
      { x: -b, y: trackR / 2, k: kR, c: damp(kR, msR), W: msR * G, front: false },
    ],
    // (the rest of the corner and the body's: inertias of the sprung body)
    Iz: (mass * (L * L + W * W)) / 12 * B.yawShare,
    Ix: (ms * (W * W + (2 * cgH) ** 2)) / 12,
    Iy: (ms * (L * L + H * H)) / 12,
    // the tyres' and stops' springs, the anti-roll bars, the roll centres (susp.*)
    ...SUSP,
    // the tyres (285/40 R21 class): peak grip × the road's, stiffness per unit load (tyre.*)
    ...TYRE,
    CdA: B.cd * B.area,
    // the engine (engine.*: its fuel use in g/kWh and l/h, here in kg/J and l/s)
    engine: { ...ENGINE, bsfc: ENGINE.bsfc / 3.6e9, idleFlow: ENGINE.idleFlow / 3600 },
    // the torque converter, the gears, the centre coupling, the drive, brakes and steering (drive.*)
    ...clone(DRIVE),
    esp: p.esp !== false, abs: p.abs !== false,
    maxStep: B.maxStep, // (what the body clears: its bumpers' height; the wheels' cast stops it at a step over the axle)
    tank: p.fuelLiters ?? B.tank,
    soc0: 0,
    whPerKm: 0,
  };
}

/** The turbo V6's torque at rpm, throttle 0..1 (its flat plateau, then its power), less its friction. */
export function suvEngineTorque(E, rpm, thr) {
  const w = Math.max(rpm, 1) / RPM;
  const Q = TORQUE;
  let full;
  if (rpm < Q.knee) full = E.tmax * (Q.idleShare + (Q.idleRise * rpm) / Q.knee);
  else if (rpm < Q.plateau) full = E.tmax * (Q.kneeShare + (Q.kneeRise * (rpm - Q.knee)) / (Q.plateau - Q.knee));
  else full = Math.min(E.tmax, E.pmax / w);
  if (rpm > E.redline) full *= clamp(1 - (rpm - E.redline) / Q.fade, 0, 1);
  // friction, and the pumping that brakes it with the throttle shut
  const fric = (Q.fric0 + Q.fricRpm * Math.max(0, rpm)) * (1 + Q.pump * (1 - thr));
  return thr * full - fric;
}

/** An SUV at rest on the ground at (x, y, z), heading yaw. */
export function makeSuv(spec, at = {}) {
  const c = makeCar(spec, at);
  const R = spec.wheelR;
  c.physics = 'multibody';
  c.flats = [false, false, false, false];
  c.md = {
    zs: (at.y ?? 0) + spec.cgH, vzs: 0, th: 0, wth: 0, ph: 0, wph: 0,
    zu: [0, 1, 2, 3].map(() => (at.y ?? 0) + R), vzu: [0, 0, 0, 0],
    w: [0, 0, 0, 0], kap: [0, 0, 0, 0], alp: [0, 0, 0, 0], pB: [0, 0, 0, 0],
    Fz: spec.corners.map((q) => q.W + spec.unsprung * G), Fx: [0, 0, 0, 0], Fy: [0, 0, 0, 0],
    we: 0, lock: false, gnd: [null, null, null, null], gndAt: [null, null, null, null], delta: [0, 0, 0, 0],
    tcBrake: [0, 0, 0, 0], espBrake: [0, 0, 0, 0],
  };
  c.wheels = [0, 1, 2, 3].map(() => ({ omega: 0, Fz: 0, slip: 0, alpha: 0, travel: 0 }));
  return c;
}

/**
 * Its jointed arms (physics/suspension.js SuspensionRig: made on first use; none with spec.arms false).
 * A corner's arms broken off are noted on c.armBreaks for sim/suvParts.js (the wheel off as a part).
 */
export function armsOf(c) {
  if (c.spec.arms === false) return null;
  return (c.susp ??= new SuspensionRig(c.spec, { onBreak: (i, info) => (c.armBreaks ??= []).push({ i, ...info }) }));
}

/** Advance dt (sub-stepped at SUV_SUBSTEP): env as stepCar's ({ ground(x, z, yFrom), collide? }). */
export function stepSuv(c, dt, env = {}) {
  const prev = { x: c.x, y: c.y, z: c.z, yaw: c.yaw };
  let left = dt;
  while (left > 1e-9) {
    const h = Math.min(SUV_SUBSTEP, left);
    subStepSuv(c, h, env);
    left -= h;
  }
  env.collide?.(c, prev, dt);
  // what the rest of the game reads, as the old car gives it
  const M = c.md;
  // the arms swung to each corner's travel (the jointed rig: physics/suspension.js)
  armsOf(c)?.step(dt, M.travel ?? [0, 0, 0, 0]);
  c.omegaF = (M.w[0] + M.w[1]) / 2;
  c.omegaR = (M.w[2] + M.w[3]) / 2;
  c.omega = c.omegaR;
  for (let i = 0; i < 4; i++) Object.assign(c.wheels[i], { omega: M.w[i], Fz: M.Fz[i], slip: M.kap[i], alpha: M.alp[i], travel: M.travel?.[i] ?? 0 });
  c.slipF = (M.kap[0] + M.kap[1]) / 2;
  c.slipR = (M.kap[2] + M.kap[3]) / 2;
  c.alphaF = (M.alp[0] + M.alp[1]) / 2;
  c.alphaR = (M.alp[2] + M.alp[3]) / 2;
  c.pitch = M.th;
  c.roll = M.ph;
  // (what the renderer lays on the ground's slope: the springs' share)
  c.pitchS = M.th - (c.pitchG ?? 0);
  c.rollS = M.ph - (c.rollG ?? 0);
  c.y = M.zs - c.spec.cgH;
  c.air = M.Fz.every((f) => f <= 0);
}

/** The ground at (x, z) (a cache by the centimetre: the samples of a wheel's cast share it). */
function groundAt(c, env, x, z, from) {
  const C = (c.md.gcache ??= new Map());
  const k = Math.round(x * 50) * 1e6 + Math.round(z * 50);
  let g = C.get(k);
  if (!g) {
    // (the one wheel contact, sim/ground.js wheelGround; nothing under it: far down, no grip)
    g = wheelGround(env, x, z, from) ?? NO_GROUND;
    if (C.size > 4000) C.clear();
    C.set(k, g);
  }
  return g;
}
const NO_GROUND = Object.freeze({ y: -1e9, mu: 0 });
/** Where along the wheel (×R ahead of its centre) its cast samples the ground. */
export const CAST = [-1, -0.9, -0.75, -0.45, -0.2, 0, 0.2, 0.45, 0.75, 0.9, 1];
/**
 * The wheel cast against the ground (docs/plans/history/PLAN1.md 11 step 4): its circle (radius R, in the plane it rolls
 * in) against the ground under points ahead of and behind its centre. The ground it stands on
 * as if flat: the most its circle is pushed up by any of them ({ y }), and which way that push
 * leans (`lean`: dx/h of the point that pushes most: a kerb ahead pushes it back and up, so it
 * climbs it rather than going through it). Its grip: the ground's under its centre.
 */
function castGround(c, env, i, x, z, ux, uz, R, from) {
  const M = c.md;
  const axle = M.zu[i];
  // (the same cast again until the wheel has moved a centimetre, its axle too)
  const at = M.gndAt[i];
  if (at && M.gnd[i] && Math.abs(at[0] - x) < 0.01 && Math.abs(at[1] - z) < 0.01 && Math.abs(at[2] - axle) < 0.01 && Math.abs(at[3] - ux) < 0.01) return M.gnd[i];
  M.gndAt[i] = [x, z, axle, ux];
  let best = -1e9, lean = 0, mid = null, wallA = 0, wallB = 0;
  for (const k of CAST) {
    const dx = k * R;
    const g = groundAt(c, env, x + ux * dx, z + uz * dx, from);
    if (k === 0) mid = g;
    // (higher than its axle: a wall, not a kerb: it pushes the wheel back, never up)
    if (g.y > axle - 0.03 && k !== 0) {
      if (dx > 0) wallA = Math.max(wallA, R - dx + 0.02);
      else wallB = Math.max(wallB, R + dx + 0.02);
      continue;
    }
    const h = Math.max(Math.sqrt(R * R - dx * dx), 0.15 * R);
    const y = g.y - (R - h); // (the flat ground that pushes the circle as much)
    if (y > best + 1e-4) {
      best = y;
      lean = dx / h;
    }
  }
  M.gnd[i] = { ...mid, y: best, lean: clamp(lean, -1.2, 1.2), wall: wallA - wallB };
  return M.gnd[i];
}

/** The automatic: up past a point that rises with the throttle, down when the revs fall. */
function shift(c, thr) {
  const S = c.spec, E = S.engine, M = c.md;
  if (c.mode !== 'D' || c.shiftT > 0 || c.gear < 1 || c.t - (c.shiftAt ?? -9) < SHIFT.gap) return;
  const wheelRpm = Math.abs(c.omegaR ?? 0) * RPM;
  const rpmIn = (g) => wheelRpm * S.gears[g - 1] * S.final;
  const up = E.idle + (E.redline - E.idle) * (SHIFT.upAt + SHIFT.upThr * thr);
  const down = E.idle + (E.redline - E.idle) * (SHIFT.downAt + SHIFT.downThr * thr);
  if (c.gear < S.gears.length && rpmIn(c.gear) > up && rpmIn(c.gear + 1) > E.idle * SHIFT.upIdle) {
    c.gear++;
    c.shiftAt = c.t;
    c.shiftT = S.shiftTime;
    M.lock = false;
    sfx(c, 'shift', { up: true, gear: c.gear, rpm: c.rpm });
  } else if (c.gear > 1 && rpmIn(c.gear) < down && rpmIn(c.gear - 1) < E.redline * SHIFT.downRedline) {
    c.gear--;
    c.shiftAt = c.t;
    c.shiftT = S.shiftTime * SHIFT.downTime;
    M.lock = false;
    sfx(c, 'shift', { up: false, gear: c.gear, rpm: c.rpm });
  }
}

/** The Magic Formula: D sin(C atan(B x − E (B x − atan(B x)))). */
const mf = (x, B, C, D, E) => D * Math.sin(C * Math.atan(B * x - E * (B * x - Math.atan(B * x))));

export function subStepSuv(c, h, env) {
  const S = c.spec, E = S.engine, M = c.md, K = S.corners;
  c.t += h;
  const inp = c.input ?? {};
  const R0 = S.wheelR;
  // ---- the key, the shifts
  if (c.crank > 0) {
    c.crank -= h;
    M.we = Math.max(M.we, START.crankRpm / RPM);
    if (c.crank <= 0) {
      if (c.fuel > 0 && !c.dead) {
        c.running = true;
        M.we = (E.idle * START.catch) / RPM;
      } else sfx(c, 'crankFail');
    }
  }
  if (c.running && (c.fuel <= 0 || c.dead)) {
    c.running = false;
    sfx(c, 'stall', { why: c.dead ? 'the engine died' : 'out of fuel' });
  }
  if (c.shiftT > 0) c.shiftT -= h;
  shift(c, clamp(inp.throttle ?? 0, 0, 1));
  // ---- steering (rate-limited, less lock at speed), Ackermann between the front wheels
  const vAbs = Math.hypot(c.vx, c.vz);
  const lock = S.maxSteer / (1 + (vAbs / 20) ** 2);
  c.steer += clamp(clamp(inp.steer ?? 0, -1, 1) * lock - c.steer, -S.steerRate * h, S.steerRate * h);
  c.wheelAngle = c.steer * S.steerRatio;
  // a flat front tyre drags on its scrub radius: the steering, compliant, is turned towards it (it pulls)
  const pull = ((1 - tyreOf(c, 0).f) - (1 - tyreOf(c, 1).f)) * 0.012 * clamp(vAbs / 8, 0, 1);
  const tdel = Math.tan(c.steer + pull);
  const wb = S.wheelbase;
  const dIn = Math.atan2(wb * tdel, wb - (S.trackF / 2) * Math.abs(tdel));
  const dOut = Math.atan2(wb * tdel, wb + (S.trackF / 2) * Math.abs(tdel));
  M.delta[0] = c.steer + pull >= 0 ? dIn : dOut; // (left wheel inner in a left turn)
  M.delta[1] = c.steer + pull >= 0 ? dOut : dIn;
  M.delta[2] = M.delta[3] = 0;
  // ---- the body's velocities in its own frame
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const fx = cy, fz = -sy, rx = sy, rz = cy;
  const u = c.vx * fx + c.vz * fz;
  const v = c.vx * rx + c.vz * rz;
  const r = c.wz;
  // ---- the throttle: idle governor, limiter, the shift's cut, traction control and ESP's cut
  let thr = c.running ? clamp(inp.throttle ?? 0, 0, 1) : 0;
  const pedal = thr;
  const rpm = M.we * RPM;
  if (c.running) {
    thr = Math.max(thr, clamp((E.idle - rpm) / GOV.span, 0, GOV.max));
    if (rpm > E.redline * GOV.limit) thr = 0;
  }
  // ---- each corner: ground, suspension, tyre load
  const zs = M.zs, th = M.th, ph = M.ph;
  const travel = (M.travel ??= [0, 0, 0, 0]);
  const Fs = [0, 0, 0, 0];
  const comp = [0, 0, 0, 0];
  // (a corner whose arms broke off: physics/suspension.js; its body's underside on the ground)
  const off = c.susp?.off;
  const scrape = [0, 0, 0, 0];
  const pts = [];
  for (let i = 0; i < 4; i++) {
    const q = K[i];
    const wx = c.x + q.x * fx + q.y * rx, wz = c.z + q.x * fz + q.y * rz;
    pts.push([wx, wz]);
    const T = tyreOf(c, i);
    const Rr = R0;
    // (the way it rolls: the body's forward turned by its steering)
    const dS = M.delta[i];
    const g = castGround(c, env, i, wx, wz, fx * Math.cos(dS) + rx * Math.sin(dS), fz * Math.cos(dS) + rz * Math.sin(dS), Rr, zs + 0.5);
    // the tyre: squashed into the ground, by its air (sim/tyres.js)
    // (past its sidewall's height the rim takes it: stiff, but no more than a hard knock)
    if (off?.[i]) {
      // no wheel under it: the sill at the corner (16 cm under the CG's design height) dragged on the ground
      M.Fz[i] = 0;
      M.zu[i] = g.y + Rr;
      M.vzu[i] = 0;
      const zb = zs + q.x * th - q.y * ph, vzb = M.vzs + q.x * M.wth - q.y * M.wph;
      const p2 = g.y - (zb - S.cgH + 0.16);
      Fs[i] = scrape[i] = p2 > 0 ? Math.max(0, 2.5e5 * p2 - 1.5e4 * vzb) : 0;
      travel[i] = 0;
      continue;
    }
    const wall = T.wall ?? 0.1;
    const pen = Math.min(Rr - (M.zu[i] - g.y), wall + 0.04);
    const kt = T.kt * S.tyreK;
    M.Fz[i] = pen > 0 ? Math.max(0, kt * pen + (pen > wall ? 2 * S.tyreK * (pen - wall) : 0) - S.tyreC * M.vzu[i]) : 0;
    // the spring and damper: the body's point over the corner against the wheel's
    const zb = zs + q.x * th - q.y * ph;
    const vzb = M.vzs + q.x * M.wth - q.y * M.wph;
    const design = S.cgH - R0;
    const s = zb - M.zu[i];
    comp[i] = design - s; // + compressed
    travel[i] = comp[i];
    const sv = vzb - M.vzu[i];
    // a digressive damper: firm at first, softer above ~0.12 m/s
    const dv = Math.abs(sv) < 0.12 ? q.c * sv : Math.sign(sv) * q.c * (0.12 + 0.45 * (Math.abs(sv) - 0.12));
    let f = q.W + q.k * comp[i] - dv;
    if (comp[i] > S.bump) f += S.stopK * (comp[i] - S.bump);
    if (comp[i] < -S.rebound) f += S.stopK * (comp[i] + S.rebound);
    Fs[i] = f;
  }
  // anti-roll bars
  const bF = S.arbF * (comp[0] - comp[1]);
  const bR = S.arbR * (comp[2] - comp[3]);
  Fs[0] += bF;
  Fs[1] -= bF;
  Fs[2] += bR;
  Fs[3] -= bR;
  // ---- the driveline: the torque converter (or locked), the gearbox, the coupling
  // (a shift: the new ratio at once, the torque trimmed while its clutches swap: below)
  const Gr = c.gear > 0 ? S.gears[c.gear - 1] * S.final : c.gear < 0 ? -S.reverse * S.final : 0;
  const wR = (M.w[2] + M.w[3]) / 2, wF = (M.w[0] + M.w[1]) / 2;
  const wt = wR * Gr; // the turbine's speed (with the rear axle: the gearbox is on it)
  // (the radiator holed: the coolant runs out (a few minutes), the engine runs hot, loses power, then seizes)
  if (c.coolantLeak > 0 && c.running) {
    c.coolant = Math.max(0, (c.coolant ?? 1) - (c.coolantLeak * h) / 90);
    if (c.coolant <= 0) {
      c.seizeT = (c.seizeT ?? 0) + h;
      if (c.seizeT > 20) {
        c.dead = true;
        c.why = 'the engine seized (no coolant)';
      }
    }
  }
  const hot = c.coolant != null && c.coolant < 0.3 ? Math.max(0.25, c.coolant / 0.3) : 1;
  const Te = (c.running ? suvEngineTorque(E, rpm, thr) : c.crank > 0 ? START.crankT : suvEngineTorque(E, rpm, 0)) * (c.running ? hot : 1);
  let To = 0; // at the gearbox's output, through the final drive (N m at the axles)
  let Ilock = 0;
  let Dtc = 0; // −dTo/dω_R: how the converter's torque falls as the rear wheels speed up (taken implicitly: it is stiff in 1st)
  if (Gr !== 0 && M.lock) {
    // locked up: the engine turns with the wheels; its torque straight through, its inertia with the axle's
    To = Te * Gr * S.eff;
    Ilock = E.inertia * Gr * Gr;
  } else {
    // the converter: the impeller's torque from the engine's speed (and the speed ratio), multiplied at the turbine
    const we = Math.max(M.we, 0);
    // the turbine's speed the way the gear drives it (+: as the engine turns it; −: held or turned back)
    const wtf = wt * Math.sign(Gr || 1);
    const sr = we > 1 ? clamp(wtf / we, 0, 2) : wtf > 0 ? 2 : 0;
    let Ti;
    if (Gr === 0) Ti = 0;
    else if (wtf <= we) {
      // driving: the impeller's torque from its speed (and the ratio: at a stall, or turned back, the most)
      const q = Math.min(sr, CONV.srMax);
      Ti = (we / S.tc.Ks) ** 2 * Math.max(CONV.stallMin, 1 - q * q);
    } else Ti = -TORQUE.overrun * (wtf - we); // (over-run: the wheels drive the engine: engine braking)
    const TR = sr < S.tc.coupling ? S.tc.TR0 - ((S.tc.TR0 - 1) * sr) / S.tc.coupling : 1;
    To = Ti * (Ti > 0 ? TR : 1) * Gr * S.eff;
    if (Gr !== 0) {
      let dTi; // dT_i / dω_t
      if (wtf <= we) dTi = sr > 0 && sr < CONV.srMax && we > 1 ? (-2 * (we / S.tc.Ks) ** 2 * sr) / we : 0;
      else dTi = -TORQUE.overrun;
      const dTR = sr < S.tc.coupling && we > 1 ? -(S.tc.TR0 - 1) / S.tc.coupling / we : 0;
      Dtc = Math.max(0, -(dTi * (Ti > 0 ? TR : 1) + (Ti > 0 ? Ti * dTR : 0)) * Gr * Gr * S.eff);
    }
    M.we += ((Te - Ti) / E.inertia) * h;
    if (!c.running && c.crank <= 0) M.we = Math.max(0, M.we - CONV.spinDown * h);
    M.we = Math.max(0, M.we);
    // lock up from 2nd once the turbine has caught up
    if (c.gear >= 1 && c.shiftT <= 0 && sr > CONV.lockSr && we * RPM > CONV.lockRpm && Math.abs(u) > CONV.lockSpeed && !(inp.brake > CONV.lockBrake)) M.lock = true;
    if (c.running && M.we * RPM < E.stall * CONV.stallShare && Gr === 0) M.we = E.idle / RPM;
  }
  if (M.lock && (Gr === 0 || Math.abs(wt) * RPM < CONV.unlockRpm || c.gear < 1 || inp.brake > CONV.lockBrake)) M.lock = false;
  if (c.shiftT > 0) To *= SHIFT.trim;
  // traction control: the engine's torque trimmed to hold the driven wheels' slip near the tyres' peak
  const sMax = Math.max(M.kap[0], M.kap[1], M.kap[2], M.kap[3]);
  M.tcCut = clamp((M.tcCut ?? 0) + h * (sMax > TRAC.slip && pedal > 0 && S.esp ? TRAC.gain * (sMax - TRAC.slip) : -TRAC.release), 0, TRAC.maxCut);
  To *= 1 - M.tcCut;
  // the coupling: more to the front the more the rear slips than the front
  const C = S.coupling;
  const slipDiff = (M.kap[2] + M.kap[3]) / 2 - (M.kap[0] + M.kap[1]) / 2;
  const sF = wR >= wF - 0.5 ? clamp(C.base + C.gain * slipDiff, 0.05, C.max) : 0.05;
  const Td = [((To * sF) / 2), ((To * sF) / 2), ((To * (1 - sF)) / 2), ((To * (1 - sF)) / 2)];
  // ---- brakes: the pedal, ABS per wheel, the handbrake on the rear, TC and ESP's own
  const brake = clamp(inp.brake ?? 0, 0, 1);
  c.brakeOn = brake;
  const target = [0, 1, 2, 3].map((i) => brake * S.brakeT * (i < 2 ? S.brakeFront / 2 : (1 - S.brakeFront) / 2));
  // ESP: the yaw the steering asks for (with the car's understeer), against what it does
  M.espBrake.fill(0);
  if (S.esp && Math.abs(u) > ESP.from) {
    const rRef = (u * Math.tan(c.steer)) / (wb * (1 + ESP.understeer * u * u));
    const muLim = (S.mu * G) / Math.max(Math.abs(u), 1);
    const rT = clamp(rRef, -muLim, muLim);
    const over = Math.abs(r) - Math.abs(rT);
    if (over > ESP.over && Math.sign(r) === Math.sign(rT || r)) {
      // oversteer: brake the outer front (turning left: the right front)
      M.espBrake[r > 0 ? 1 : 0] = clamp((over - ESP.over) / ESP.overSpan, 0, 1) * ESP.overT;
      thr *= ESP.cut;
    } else if (over < -ESP.under && Math.abs(rT) > ESP.turning) {
      // understeer: brake the inner rear
      M.espBrake[rT > 0 ? 2 : 3] = clamp((-over - ESP.under) / ESP.underSpan, 0, 1) * ESP.underT;
    }
  }
  // ---- the tyres and the wheels
  let Fxb = 0, Fyb = 0, Mz = 0, Mpitch = 0, Mroll = 0;
  const FyAxle = [0, 0];
  let skid = 0;
  for (let i = 0; i < 4; i++) {
    const q = K[i];
    const g = M.gnd[i] ?? { mu: 1 };
    const T = tyreOf(c, i);
    // (its rolling radius: down as it goes soft, by all it is squashed when flat)
    const sq = T.f < 1 && g.y > -1e8 ? Math.max(0, R0 - (M.zu[i] - g.y)) : 0;
    const Rr = R0 - sq * (1 - T.f);
    const d = M.delta[i];
    const cd = Math.cos(d), sd = Math.sin(d);
    const vx = u + r * q.y, vy = v - r * q.x;
    const vLong = vx * cd - vy * sd;
    const vLat = vx * sd + vy * cd;
    const avl = Math.abs(vLong);
    if (off?.[i]) {
      // (no tyre: the sill scrapes along, its friction against the way it slides)
      const vs = Math.hypot(vLong, vLat), k = (0.55 * scrape[i]) / Math.max(vs, 0.4);
      M.Fx[i] = -k * vLong;
      M.Fy[i] = -k * vLat;
      M.w[i] = 0;
      M.kap[i] = M.alp[i] = 0;
      const bx = M.Fx[i] * cd + M.Fy[i] * sd, by = -M.Fx[i] * sd + M.Fy[i] * cd;
      Fxb += bx;
      Fyb += by;
      Mz += q.y * bx - q.x * by;
      Mpitch += bx;
      continue;
    }
    // ABS: the pressure follows the pedal, but held where the wheel's slip is at the tyre's peak
    {
      const sNow = (M.w[i] * Rr - vLong) / Math.max(avl, 1);
      const Tmax = target[i];
      if (S.abs && avl > ABS.from && Tmax > 0 && (sNow < -ABS.peak || M.pB[i] < Tmax)) M.pB[i] = clamp(M.pB[i] + h * (sNow < -ABS.peak ? -ABS.release * (-ABS.peak - sNow) * S.brakeT * ABS.scale : ABS.apply * S.brakeT * ABS.scale), 0, Tmax);
      else M.pB[i] = Math.min(Tmax, M.pB[i] + ABS.rise * h * Math.max(Tmax, 1));
    }
    // the slips, relaxed (implicit: stable at any speed; at a standstill the tyre is a spring)
    M.kap[i] = clamp((M.kap[i] + (h / S.relaxX) * (M.w[i] * Rr - vLong)) / (1 + (h * avl) / S.relaxX), -1.5, 1.5);
    M.alp[i] = clamp((M.alp[i] + (h / S.relaxY) * vLat) / (1 + (h * avl) / S.relaxY), -1.2, 1.2);
    const Fz = M.Fz[i];
    let Fx = 0, Fy = 0;
    if (Fz > 0) {
      const Fz0 = q.W + S.unsprung * G;
      const dfz = clamp(Fz / Fz0 - 1, -0.9, 2); // (load sensitivity, within what a tyre sees: a spike of load does not turn its grip negative)
      const mu = S.mu * (g.mu ?? 1) * (1 - S.loadSens * dfz) * T.mu;
      const D = mu * Fz;
      const Bx = (S.cKappa * (1 - 0.1 * dfz)) / (S.Cx * mu);
      const Ca = q.front ? S.cAlphaF : S.cAlphaR;
      const By = (T.ca * Ca * (1 - 0.2 * dfz)) / (S.Cy * mu);
      const Fx0 = mf(M.kap[i], Bx, S.Cx, D, S.Ex);
      const Fy0 = -mf(M.alp[i], By, S.Cy, D, S.Ey);
      // combined slip: each falls with the other's slip
      Fx = Fx0 * Math.cos(Math.atan(7 * M.alp[i]));
      Fy = Fy0 * Math.cos(Math.atan(5 * M.kap[i]));
      const t = Math.hypot(Fx, Fy);
      if (t > D * 1.02) {
        Fx *= (D * 1.02) / t;
        Fy *= (D * 1.02) / t;
      }
      // (slow: the tyre's slip damped, or at a standstill it would ring like the spring it is; within its grip)
      if (avl < 4) Fx = clamp(Fx + 0.25 * Fz * (M.w[i] * Rr - vLong) * (1 - avl / 4), -D * 1.02, D * 1.02);
      // rolling resistance (a soft one drags, a flat one hard, on its rim harder: sim/tyres.js)
      Fx -= Math.sign(vLong) * (S.Crr + T.dcrr) * Fz * Math.min(1, avl * 2);
      skid = Math.max(skid, Math.max(0, Math.abs(M.kap[i]) - 0.1) * 3 + Math.max(0, Math.abs(M.alp[i]) - 0.1) * 4);
    }
    M.Fx[i] = Fx;
    M.Fy[i] = Fy;
    // the wheel: drive, brakes, the tyre's pull
    const Iw = S.wheelI + (i >= 2 ? (Ilock * (1 - sF)) / 2 : (Ilock * sF) / 2);
    // (the converter's stiffness on the rear wheels taken implicitly)
    const Di = i >= 2 ? (Dtc * (1 - sF)) / 4 : 0;
    let w = (M.w[i] + ((Td[i] - Fx * Rr + Di * M.w[i]) / Iw) * h) / (1 + (h * Di) / Iw);
    // TC: a driven wheel spinning on its own is braked (the open differential then sends the torque across)
    const tcB = S.esp && pedal > 0 && M.kap[i] > TRAC.brakeSlip ? clamp((M.kap[i] - TRAC.brakeSlip) / TRAC.brakeSpan, 0, 1) * TRAC.brakeT : 0;
    const Tb = M.pB[i] + M.espBrake[i] + tcB + (inp.handbrake && i >= 2 ? S.handT : 0);
    const dw = (h * Tb) / Iw;
    if (Math.abs(w) <= dw) w = 0;
    else w -= Math.sign(w) * dw;
    M.w[i] = w;
    // into the body's frame, at the patch; a kerb's push back on the wheel (its cast leans)
    let Fk = -M.Fz[i] * (g.lean ?? 0);
    // a wall in its way: a stiff push back on the wheel (and damped going into it)
    if (g.wall) Fk += -6e5 * g.wall - (Math.sign(g.wall) === Math.sign(vLong) ? 4e4 * vLong : 0);
    const bx = (Fx + Fk) * cd + Fy * sd;
    const by = -(Fx + Fk) * sd + Fy * cd;
    Fxb += bx;
    Fyb += by;
    Mz += q.y * bx - q.x * by;
    Mpitch += bx; // (× the CG's height below)
    FyAxle[i < 2 ? 0 : 1] += by;
  }
  // ---- the body: in the plane (drag), its pitch and roll from the forces at the ground, the springs
  const m = c.spec.mass + (c.load ?? 0) + c.fuel * E.rho;
  const drag = 0.5 * 1.2 * S.CdA * u * Math.abs(u);
  const gy = [0, 1, 2, 3].map((i) => (M.gnd[i] && M.gnd[i].y > -1e8 ? M.gnd[i].y : M.zu[i] - R0));
  const hCG = M.zs - (gy[0] + gy[1] + gy[2] + gy[3]) / 4;
  // the ground's slope under it (nose up: gravity pulls it back; right side down: to the right)
  c.pitchG = Math.atan2((gy[0] + gy[1] - gy[2] - gy[3]) / 2, wb);
  c.rollG = Math.atan2((gy[0] + gy[2] - gy[1] - gy[3]) / 2, S.track);
  const onGround = M.Fz.some((f) => f > 0);
  const slopeF = onGround ? -m * G * Math.sin(c.pitchG) : 0;
  const slopeR = onGround ? m * G * Math.sin(c.rollG) : 0;
  const au = (Fxb - drag + slopeF) / m;
  const av = (Fyb + slopeR) / m;
  let vxW = c.vx + (au * fx + av * rx) * h;
  let vzW = c.vz + (au * fz + av * rz) * h;
  c.wz += (Mz / S.Iz) * h;
  // the geometric share of the lateral transfer: across the roll centres, straight to the corners
  const geoF = (FyAxle[0] * S.rcF) / S.trackF, geoR = (FyAxle[1] * S.rcR) / S.trackR;
  const Fgeo = [geoF, -geoF, geoR, -geoR]; // (a leftward force: more on the right)
  let Fheave = -S.ms * G;
  // (the forces at the ground act below the CG: braking pitches the nose down, a turn rolls it out)
  let Mth = Mpitch * Math.max(0.3, hCG);
  let Mph = 0;
  for (let i = 0; i < 4; i++) {
    const q = K[i];
    const f = Fs[i] + Fgeo[i];
    Fheave += f;
    Mth += f * q.x;
    Mph += -f * q.y;
  }
  // the lateral force's roll moment about the roll axis
  const rcMean = (S.rcF + S.rcR) / 2;
  Mph += -Fyb * Math.max(0.2, hCG - rcMean);
  M.vzs += (Fheave / S.ms) * h;
  M.wth += (Mth / S.Iy) * h;
  M.wph += (Mph / S.Ix) * h;
  M.zs += M.vzs * h;
  M.th += M.wth * h;
  M.ph += M.wph * h;
  // the corners' unsprung masses
  for (let i = 0; i < 4; i++) {
    if (off?.[i]) continue;
    const f = Fs[i] + Fgeo[i];
    M.vzu[i] += ((M.Fz[i] - f - S.unsprung * G) / S.unsprung) * h;
    M.zu[i] += M.vzu[i] * h;
  }
  // ---- at rest with the brakes on: it stays
  if (Math.abs(u) < 0.03 && Math.abs(v) < 0.03 && thr < 0.05 && Math.abs(To) < 50 && (brake > 0.05 || inp.handbrake)) {
    vxW = 0;
    vzW = 0;
    c.wz = 0;
  }
  c.vx = vxW;
  c.vz = vzW;
  c.yaw += c.wz * h;
  c.x += c.vx * h;
  c.z += c.vz * h;
  c.ax += (au - c.ax) * Math.min(1, h * 12);
  c.ay += (av - c.ay) * Math.min(1, h * 12);
  c.u = c.vx * fx + c.vz * fz;
  c.v = c.vx * rx + c.vz * rz;
  c.odo += Math.hypot(c.vx, c.vz) * h;
  // ---- the engine with the wheels (locked), its rpm; fuel
  if (M.lock && Gr !== 0) M.we = Math.abs((M.w[2] + M.w[3]) / 2 * Gr);
  c.rpm = M.we * RPM;
  if (c.running && c.rpm < E.stall && Gr !== 0 && M.lock) M.lock = false;
  c.locked = M.lock;
  c.clutch = Gr === 0 ? 0 : M.lock ? 1 : 0.6;
  c.spinF += c.omegaF * h;
  c.spinR += c.omegaR * h;
  c.skid = clamp(skid, 0, 1.5) * clamp(Math.hypot(c.u, c.v) / 3, 0, 1);
  c.thr = pedal;
  c.thrOut = thr;
  const P = c.running ? Math.max(0, Te) * M.we : 0;
  c.power = P;
  c.loadK = c.running ? clamp(thr, 0, 1) : 0;
  c.iceOn = c.running || c.crank > 0;
  if (c.running) {
    const litres = ((P * E.bsfc) / E.rho + E.idleFlow) * h;
    c.fuel = Math.max(0, c.fuel - litres);
    c.used += litres;
  }
  void pts;
}

/** Start it (the key) and put it in drive. */
export function suvReady(c) {
  startEngine(c);
  c.crank = Math.min(c.crank, 0.6);
}
