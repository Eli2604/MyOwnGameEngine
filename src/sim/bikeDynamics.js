import { carSpec, makeCar, sfx, massOf, hasEnergy, carRot, G } from './carPhysics.js';
import { knows } from '../ai/skills.js';
import { legK } from './body.js';
import { simRandom } from './rng.js';
import { wheelGround } from './ground.js';

/**
 * Two wheels (PLAN3 AE): a motorcycle (a ~165 kg, 48 kW trail bike) and a bicycle (13 kg, its
 * rider's legs: ~420 W), on their own dynamics, plugged into sim/cars.js as the tank and the SUV
 * are (kind 'motorcycle' / 'bicycle': c.bk its state, c.spec.dyn 'bike').
 *
 *  - The lean: a bike is an inverted pendulum on its contact line. Its roll φ (c.roll, + to the
 *    right) goes as  h·φ'' = g·sin φ + v²·κ·cos φ  (gravity tips it over; the turn's curvature κ,
 *    + left, throws it out of the turn). Steady in a turn of radius R = 1/κ that is balanced when
 *    tan φ = v² / (g·R): the lean of every bike in a bend.
 *  - The rider balances it by steering (no one sets the lean: it is the pendulum's): he wants the
 *    lean of the turn he is asked for (the bars' curvature, A / D or the AI's steer; no more than
 *    the lean he dares, B.leanMax, or the tyres grip) and steers the curvature that brings the
 *    roll there (a critically damped spring on φ, solved for κ). To lean into a left turn the
 *    curvature that does it is first to the right: the counter-steer falls out of it, as on a real
 *    bike. Slower, the curvature it takes grows as 1/v²; the bars' lock caps it: below a walking
 *    speed (~1.2 m/s) it cannot be balanced by steering, it falls over unless held up: the rider's
 *    foot goes down (stopped, it leans a little on his left foot), parked it stands on its side
 *    stand; with no one holding it, it tips over (c.bk.fallen) and lies on its side.
 *  - Front and rear brakes (input.brake: both, the front most; input.handbrake: the rear only):
 *    up to ~0.9 g on good ground.
 *  - The drive: a motorcycle's power over its speed, no more than the rear tyre grips; a
 *    bicycle's the rider's (its cranks turn with it: c.bk.crank). Air drag, rolling, the slope.
 *  - A wheelie (input.wheelie held, on the throttle): the front up on the rear wheel (c.bk.wheelie,
 *    its pitch about the rear contact); too far and it loops out. A hop (input.hop: Space) and the
 *    ground's own rise: off a ramp's lip it flies (ballistic), lands (hard, or crooked: it falls).
 *  - Too much lean, a low-side (more turn than the tyres grip), a hard landing: it falls, the
 *    rider thrown off (m.ejected: sim/occupants.js flies him, lands him, a ragdoll meanwhile).
 *  - A rider not trained for it (the player without the skill: ai/skills.js 'vehicles') wobbles:
 *    a slack, late balance and a twitch in it.
 *
 * Frames as the cars' (sim/carPhysics.js carRot): x forward, y up, z right; the origin on the
 * ground halfway between the wheels. Drawn: rig/motorcycleMesh.js (render/cars.js); the rider's
 * clips: operator/rig.js bikeClipPose.
 */
export const BIKES = {
  motorcycle: {
    name: 'Motorcycle', L: 2.15, W: 0.8, H: 1.2, wb: 1.45, mass: 165, power: 48e3, eta: 0.85, vmax: 46, CdA: 0.6, Crr: 0.018,
    cgH: 0.72, seatX: -0.2, seatH: 0.86, pillion: true, maxSteer: 0.6, leanMax: 0.85, wheelR: 0.32, fuel: 13, color: '#b0262a', hop: 2.2, wheelie: 0.55, grip: 0.8,
    engine: { kind: 'petrol', cyl: 2, strokes: 4, idle: 1300, redline: 9500, stall: 0, tmax: 70, inertia: 0.05, bsfc: 280 / 3.6e9, idleFlow: 0.4 / 3600, rho: 0.74 },
  },
  bicycle: {
    name: 'Bicycle', L: 1.75, W: 0.6, H: 1.05, wb: 1.05, mass: 13, power: 420, eta: 0.95, vmax: 14, CdA: 0.5, Crr: 0.012,
    cgH: 1.0, seatX: -0.22, seatH: 0.95, pillion: false, maxSteer: 0.7, leanMax: 0.75, wheelR: 0.34, fuel: 0, color: '#2a7fb8', hop: 2.5, wheelie: 0.4, grip: 0.6,
    engine: null,
  },
};
/** m/s: below this the rider has a foot down (it cannot be balanced by steering). */
export const FOOT_V = 1.2;
/** s: getting on (a leg over) or the vault onto it. */
export const MOUNT_T = 1.3;
/** The share of MOUNT_T a vault's landing in the saddle takes (ai/riding.js). */
export const VAULT_SETTLE = 0.35;
/** The roll it rests at: on its side stand, on the rider's left foot. */
export const STAND_ROLL = -0.17, FOOT_ROLL = -0.07;
/** Fallen: on its side. */
export const DOWN_ROLL = 1.45;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const toward = (x, t, d) => (Math.abs(t - x) <= d ? t : x + Math.sign(t - x) * d);

/** Which: 'motorcycle' or 'bicycle'. */
export const bikeKind = (k) => (k === 'bicycle' ? 'bicycle' : 'motorcycle');

/** Its spec: a car's (the fields the rest of sim/cars.js reads) with a bike's dimensions. */
export function bikeSpec(kind, params = {}) {
  const B = BIKES[bikeKind(kind)];
  const base = carSpec({ length: B.L, width: B.W, height: B.H, fuelLiters: Math.max(1, B.fuel), bodyColor: params.bodyColor ?? B.color });
  const half = B.wb / 2;
  return {
    ...base, dyn: 'bike', bike: bikeKind(kind), bicycle: kind === 'bicycle', B, name: B.name,
    L: B.L, W: B.W, H: B.H, mass: B.mass, heavy: false,
    wheelX: half, a: half, b: half, cgX: 0, wb: B.wb, track: 0.12, cgH: B.cgH, wheelR: B.wheelR,
    maxSteer: B.maxSteer, steerRatio: 1, maxStep: 0.3, Iz: (B.mass * B.L * B.L) / 12,
    engine: B.engine, motor: null, battery: null, single: !B.engine, powertrain: 'petrol',
    // (a bicycle burns nothing: a token litre so it counts as fit to ride, sim/cars.js carUsable)
    tank: B.fuel || 1,
  };
}

/** Its seats (its own frame): the rider, a pillion behind him on a motorcycle. */
export function bikeSeats(S) {
  const B = S.B;
  const seats = [{ role: 'driver', label: 'Rider', at: [B.seatX, B.seatH, 0], drive: true, who: null }];
  if (B.pillion) seats.push({ role: 'passenger', label: 'Pillion', at: [B.seatX - 0.42, B.seatH + 0.04, 0], drive: false, who: null });
  return seats;
}

/** A bike at rest at (x, y, z), heading yaw, on its side stand. */
export function makeBike(spec, at = {}) {
  const c = makeCar(spec, at);
  c.physics = 'bike';
  c.bk = {
    kind: spec.bike, rollW: 0, foot: false, stand: true, fallen: 0, wheelie: 0, wheelieW: 0, airPitch: 0, vyG: 0,
    spin: 0, crank: 0, mountT: 0, settled: false, aim: false, firing: 0, rough: false, wobble: 0, noise: 0, crashes: 0, jumps: 0, airT: 0, maxLean: 0,
  };
  c.roll = c.rollG = STAND_ROLL;
  c.running = spec.bicycle; // (its legs: always ready)
  c.stepBike = stepBike;
  return c;
}

/** Its rider (the drive seat's), or null. */
const riderOf = (c) => c.seats?.find((s) => s.drive)?.who ?? null;
/** The act a vehicle's rider needs (ai/skills.js 'vehicles'). */
export const rideAct = (c) => (c.bk ? (c.bk.kind === 'bicycle' ? 'rideBicycle' : 'rideMotorcycle') : 'driveCar');

/** The ground under its two wheels: their heights, the grip, road or not. */
function ground(c, env) {
  const S = c.spec, h = S.wb / 2;
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const from = c.y + S.maxStep + 0.05;
  // (the one wheel contact, sim/ground.js wheelGround; nothing under a wheel: it drops)
  const f = wheelGround(env, c.x + cy * h, c.z - sy * h, from), r = wheelGround(env, c.x - cy * h, c.z + sy * h, from);
  // (a soft or flat tyre: that end lower by what it is squashed more, sim/tyres.js)
  const yF = f ? f.y - (c.tyre?.[0].drop ?? 0) : c.y - 10, yR = r ? r.y - (c.tyre?.[1].drop ?? 0) : c.y - 10;
  return { yF, yR, mu: ((f?.mu ?? 1) + (r?.mu ?? 1)) / 2, road: !!(f?.road && r?.road), material: r?.material ?? f?.material };
}

/** Its rider and pillion off it, thrown at its speed (sim/occupants.js flies and lands them). */
export function throwOff(c, why = 'thrown off') {
  const K = c.bk;
  for (const s of c.seats ?? []) {
    const m = s.who;
    if (!m) continue;
    s.who = null;
    c.load = Math.max(0, c.load - (m.mass ?? 85));
    if (m.player) {
      K.playerOff = why; // (walk/bikeRide.js puts you down)
      continue;
    }
    const p = bikeToWorld(c, [s.at[0], s.at[1] - 0.45, s.at[2]]);
    const v = [c.vx * 0.9, 1.2 + 0.08 * Math.abs(c.u), c.vz * 0.9];
    m.p = p;
    m.inCar = null;
    m.onBike = null;
    m.frame = null;
    if (m.aboard === c.id) m.aboard = null;
    m.ejected = { v, t: 0, landed: false };
    m.knock = { v: v.slice(), until: (c.world?.time ?? c.t) + 3, down: true };
    m.anim = 'bikeFall';
    m.animPhase = null;
    m.animT = (m.animT ?? 0) + 1;
    c.world?.events?.push({ type: 'thrownOff', pos: p.slice(), time: c.world.time, name: m.name ?? 'a rider', why });
  }
  c.drive = null;
}

/** It goes down (on side s: ±1): its rider off, lying on its side. */
function fall(c, s, why) {
  const K = c.bk;
  if (K.fallen) return;
  K.fallen = s >= 0 ? 1 : -1;
  K.stand = false;
  K.wheelie = K.wheelieW = 0;
  K.crashes++;
  c.damage = Math.min(1, c.damage + 0.04 + Math.abs(c.u) * 0.004);
  sfx(c, 'crash', { v: Math.abs(c.u), p: [c.x, c.y, c.z], why });
  throwOff(c, why);
}

/** Put it back on its wheels (picked up). */
export function rightBike(c) {
  const K = c.bk;
  K.fallen = 0;
  c.roll = c.rollG = STAND_ROLL;
  K.rollW = 0;
  K.stand = true; // (picked up, onto its stand)
  K.settled = false;
}

/** Advance dt (sim/cars.js stepCarList, sub-stepped). */
export function stepBike(c, dt, env = {}) {
  const S = c.spec, B = S.B, K = c.bk;
  const prev = { x: c.x, y: c.y, z: c.z, yaw: c.yaw };
  c.t = (c.t ?? 0) + dt;
  const inp = c.input ?? {};
  const rider = riderOf(c);
  const ridden = !!rider && !rider.dead && !rider.down;
  K.mountT = Math.max(0, K.mountT - dt);
  const onIt = ridden && K.mountT <= 0;
  // the engine: cranks, fires; a bicycle is ready while someone is on it
  if (S.bicycle) {
    c.running = ridden;
    c.crank = 0;
  } else if (c.crank > 0) {
    c.crank -= dt;
    if (c.crank <= 0) {
      c.crank = 0;
      if (!c.dead && hasEnergy(c)) {
        c.running = true;
        sfx(c, 'ready');
      }
    }
  }
  const m = massOf(c);
  const Gd = ground(c, env);
  // its tyres by their air (sim/tyres.js): the grip the worse one has (the front's for the turn),
  // the drive the rear's; their drag; a soft front weaves, on its rim it washes out
  const TF = c.tyre?.[0], TR = c.tyre?.[1];
  const mu = Gd.mu * (TF ? Math.min(TF.mu, TR.mu) : 1);
  const muDrive = Gd.mu * (TR ? TR.mu : 1);
  c.groundInfo = { mu: Gd.mu, muW: [Gd.mu, Gd.mu, Gd.mu, Gd.mu], road: Gd.road, material: Gd.material };
  let u = c.u ?? 0;
  const v = Math.abs(u);
  // the inputs (no one on it: none; getting on: not yet)
  const thr = onIt && (c.running || S.bicycle) && !K.fallen ? clamp(inp.throttle ?? 0, 0, 1) : 0;
  const brk = onIt ? clamp(inp.brake ?? 0, 0, 1) : 0;
  const rear = onIt && inp.handbrake ? 1 : 0;
  // (an untrained rider: slack and late, and a twitch in it; ai/skills.js)
  K.wobble = rider?.player && !knows(rider, rideAct(c)) ? 1 : 0;
  K.rough = !Gd.road && v > 5;

  /* along: the drive, the brakes, the drag, the slope */
  let a = 0;
  if (!c.air && !K.fallen) {
    if (c.mode === 'R' && thr > 0) {
      // (no reverse: he walks it back with his feet)
      a = clamp((-0.8 - u) * 3, -2, 2);
    } else {
      const ux = Math.max(v, S.bicycle ? 1.5 : 4);
      const Fd = thr * Math.min((B.power * B.eta) / ux, B.grip * muDrive * m * G);
      a = Fd / m;
    }
    const dec = Math.min(0.95 * mu * G, (brk * 0.9 + rear * 0.45 * (1 - 0.5 * brk)) * mu * G);
    const res = (0.5 * 1.2 * B.CdA * u * u + (B.Crr + (TF ? (TF.dcrr + TR.dcrr) / 2 : 0)) * m * G) / m;
    u += (a - G * Math.sin(c.pitchG ?? 0)) * dt;
    u = toward(u, 0, (dec + res) * dt);
    // (no one on it, stopped: it does not roll off)
    if (!onIt && v < 0.5) u = toward(u, 0, 3 * dt);
  } else if (K.fallen) {
    // on its side: sliding to a stop on the ground (and its rider gone)
    u = toward(u, 0, 0.55 * mu * G * dt);
  } else {
    u = toward(u, 0, ((0.5 * 1.2 * B.CdA * u * u) / m) * dt);
  }
  if (Math.abs(u) < 0.01 && !thr) u = 0;

  /* across: the lean and the turn */
  const v2 = Math.max(u * u, 0.04);
  const kGeo = Math.tan(S.maxSteer) / S.wb;
  const kCmd = clamp(Math.tan(clamp(inp.steer ?? 0, -1, 1) * S.maxSteer) / S.wb, -kGeo, kGeo);
  // (what he leans to: the turn asked for, no more than he dares lean or the tyres grip)
  const kLim = (Math.min(Math.tan(B.leanMax), 0.8 * mu) * G) / v2;
  const kWant = onIt ? clamp(kCmd, -kLim, kLim) : 0;
  let rollT = -Math.atan((u * u * kWant) / G);
  // (a soft front tyre squirms: it weaves under him, the more the softer and the faster)
  const squirm = TF && !TF.rim ? Math.max(0, 0.6 - TF.f) * Math.min(1, v / 8) : 0;
  if (K.wobble || squirm > 0) {
    K.noise += (simRandom() - 0.5) * 6 * dt - K.noise * 1.5 * dt;
    rollT += K.noise * (K.wobble ? 0.6 : 0.5 * squirm);
  }
  // (he leans in and out at a rider's pace, not at once)
  K.rollTgt = toward(K.rollTgt ?? 0, rollT, (K.wobble ? 1.0 : 1.6) * dt);
  let kappa = 0;
  const h = B.cgH;
  K.foot = false;
  if (K.fallen) {
    // lying on its side (eased down)
    c.roll = toward(c.roll, K.fallen * DOWN_ROLL, 4 * dt);
    K.rollW = 0;
  } else if (ridden && (v < FOOT_V || (K.footWas && v < 2 * FOOT_V) || K.mountT > 0) && !c.air) {
    // stopped or at a walk: his foot down holds it up; he pushes it round with the bars
    K.foot = true;
    const k0 = 60, z0 = 2 * 0.9 * Math.sqrt(k0);
    K.rollW += (-k0 * (c.roll - FOOT_ROLL) - z0 * K.rollW) * dt;
    c.roll += K.rollW * dt;
    kappa = kCmd;
  } else if (!ridden && K.stand && v < 0.3 && !c.air) {
    // parked on its side stand
    const k0 = 80, z0 = 2 * Math.sqrt(k0);
    K.rollW += (-k0 * (c.roll - STAND_ROLL) - z0 * K.rollW) * dt;
    c.roll += K.rollW * dt;
  } else {
    if (onIt && !c.air) {
      // the rider balancing it: the curvature that brings the roll to the lean he wants
      // (slow, gently: the bars' lock is soon reached; the lean asked for no more than a little off where it is)
      const w0 = K.wobble ? 3.2 : clamp(1 + 1.2 * v, 2.5, 5.5), z = K.wobble ? 0.3 : 0.85;
      const rT = c.roll + clamp(K.rollTgt - c.roll, -0.25, 0.25);
      const want = -w0 * w0 * (c.roll - rT) - 2 * z * w0 * K.rollW;
      kappa = (h * want - G * Math.sin(c.roll)) / (v2 * Math.cos(c.roll));
      // (no sharper than the bars turn, nor than the tyres grip)
      const kGrip = (1.05 * mu * G) / v2;
      kappa = clamp(kappa, -Math.min(kGeo, kGrip), Math.min(kGeo, kGrip));
    } else if (!c.air && Math.abs(c.roll) < 0.002) c.roll += (K.seedRoll ??= 0.004) * Math.sign(c.roll || 1); // (no one balancing it: it starts to tip)
    if (c.air) kappa = 0;
    // the pendulum: gravity tips it, the turn throws it out (none in the air)
    const rAcc = c.air ? -2 * K.rollW : (G * Math.sin(c.roll) + u * u * kappa * Math.cos(c.roll)) / h;
    K.rollW += rAcc * dt;
    c.roll += K.rollW * dt;
    // too far over, or more turn than the tyres grip: down it goes
    if (Math.abs(c.roll) > B.leanMax + 0.3) fall(c, Math.sign(c.roll), onIt ? 'leaned over too far' : 'fell over');
    // (a lean the ground cannot hold: on ice, in mud, mid-turn: it slides out from under him, a low-side)
    else {
      K.slideT = !c.air && onIt && Math.abs(Math.tan(c.roll)) > 1.3 * mu && v > 3 ? (K.slideT ?? 0) + dt : 0;
      if (K.slideT > 0.25) fall(c, Math.sign(c.roll), 'the tyres let go');
    }
  }
  K.footWas = K.foot;
  K.maxLean = Math.max(K.maxLean * Math.exp(-dt / 3), Math.abs(c.roll));
  const wz = c.air || K.fallen ? 0 : u * kappa;
  c.wz = wz;
  c.yaw += wz * dt;
  c.steer = clamp(Math.atan(kappa * S.wb), -S.maxSteer, S.maxSteer);
  c.wheelAngle = c.steer;
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  c.vx = u * cy;
  c.vz = -u * sy;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  c.ax = a;
  c.ay = u * wz;

  /* up: the ground under its wheels, a hop, a ramp's lip, the landing */
  const tgt = (Gd.yF + Gd.yR) / 2;
  const pitchG = Math.atan2(Gd.yF - Gd.yR, S.wb);
  if (onIt && inp.hop && !c.air && !K.fallen) {
    c.input.hop = false;
    c.vy = B.hop + Math.max(0, K.vyG);
    c.air = true;
    K.airPitch = pitchG;
    K.jumps++;
  }
  if (!c.air) {
    // (where it would be flying on at its rise: the ground falling away faster than that, off it goes)
    const yBall = c.y + K.vyG * dt - 0.5 * G * dt * dt;
    if (tgt >= yBall - 0.004 || K.fallen) {
      // on the ground: its height the ground's, rising as the ground does (a ramp's slope: its vy)
      const rise = (tgt - c.y) / Math.max(dt, 1e-4);
      K.vyG += (clamp(rise, -8, 6) - K.vyG) * Math.min(1, dt / 0.05);
      c.y = tgt;
      c.vy = K.vyG;
      c.pitchG = pitchG;
    } else {
      // the ground fell away under it (a ramp's lip, an edge): it flies on at the ground's rise
      c.air = true;
      c.vy = K.vyG;
      K.airPitch = c.pitchG ?? pitchG;
      K.airT = 0;
      if (c.vy > 1) K.jumps++;
    }
  }
  if (c.air) {
    K.airT += dt;
    c.vy -= G * dt;
    c.y += c.vy * dt;
    // (the rider brings the nose down to meet the ground)
    K.airPitch += (-0.05 - K.airPitch) * Math.min(1, dt * 1.2);
    c.pitchG = K.airPitch;
    if (c.y <= tgt) {
      const hard = -c.vy, crooked = Math.abs(K.airPitch - pitchG);
      c.y = tgt;
      c.air = false;
      K.vyG = 0;
      c.vy = 0;
      c.pitchG = pitchG;
      if (hard > 2) sfx(c, 'land', { v: hard, p: [c.x, c.y, c.z] });
      if (hard > 7.5 || crooked > 0.75) {
        c.damage = Math.min(1, c.damage + Math.max(0, hard - 7) * 0.05);
        fall(c, Math.sign(c.roll) || 1, 'a hard landing');
      }
    }
  }
  // the wheelie: the front up on the rear wheel while he holds it on the throttle
  const wantW = onIt && !c.air && !K.foot && inp.wheelie && (S.bicycle ? v > 1.5 : v > 2 && thr > 0.3) ? B.wheelie : 0;
  const ww = 6;
  K.wheelieW += (-ww * ww * (K.wheelie - wantW) - 2 * 0.75 * ww * K.wheelieW) * dt;
  K.wheelie = Math.max(0, K.wheelie + K.wheelieW * dt);
  if (K.wheelie === 0 && K.wheelieW < 0) K.wheelieW = 0;
  if (K.wheelie > 1.15) fall(c, 1, 'looped out of a wheelie');
  // drawn: the ground's (or the flight's) pitch, the wheelie on its rear wheel, the lean
  c.pitchS = K.fallen ? 0 : K.wheelie;
  c.pitch = (c.pitchG ?? 0) + c.pitchS;
  c.rollG = c.roll;
  c.rollS = 0;
  // the wheels, the cranks, the engine's revs, the fuel
  K.spin += (u / B.wheelR) * dt;
  c.spinF = c.spinR = K.spin;
  if (S.bicycle && thr > 0.02) K.crank += (u / B.wheelR / 2.6) * dt;
  c.omegaF = c.omegaR = c.omega = u / B.wheelR;
  if (B.engine) {
    const E = B.engine, gearV = B.vmax / 6;
    c.gear = c.running ? clamp(1 + Math.floor(v / gearV), 1, 6) : 0;
    const inGear = (v - (c.gear - 1) * gearV) / gearV;
    c.rpm = c.running ? E.idle + (E.redline - E.idle) * clamp(0.25 * thr + 0.7 * inGear, 0, 1) : 0;
    c.loadK = thr;
    c.thr = thr;
    if (c.running) {
      const dl = (0.4 / 3600 + thr * 6e-4 * Math.max(1, v / 8)) * dt;
      c.fuel = Math.max(0, c.fuel - dl);
      c.used += dl;
      if (c.fuel <= 0) {
        c.running = false;
        c.why = 'out of fuel';
      }
    }
  }
  c.brakeOn = Math.max(brk, rear);
  c.u = u;
  c.v = 0;
  c.odo += v * dt;
  // what it runs into (sim/cars.js collideWorld): stopped there, a crash if hard
  const u0 = u;
  env.collide?.(c, prev, dt);
  c.u = c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw);
  if (u0 - c.u > 6 && !K.fallen) fall(c, Math.sign(c.roll) || 1, 'a crash');
  // still and at rest: not stepped until something moves it (sim/cars.js)
  K.settled = !rider && Math.abs(c.u) < 0.01 && !c.air && (K.fallen ? Math.abs(c.roll - K.fallen * DOWN_ROLL) < 0.01 : K.stand && Math.abs(c.roll - STAND_ROLL) < 0.004 && Math.abs(K.rollW) < 0.01);
}

/** A point of the bike's frame in the world: the wheelie about its rear contact, then its pose. */
export function bikeToWorld(c, l) {
  const S = c.spec, w = c.bk?.fallen ? 0 : c.pitchS ?? 0;
  let x = l[0], y = l[1];
  if (w) {
    const px = -S.wb / 2, cw = Math.cos(w), sw = Math.sin(w);
    const dx = x - px;
    x = px + dx * cw - y * sw;
    y = dx * sw + y * cw;
  }
  const R = carRot(c.yaw, c.pitchG ?? 0, c.rollG ?? c.roll ?? 0);
  return [c.x + R[0] * x + R[1] * y + R[2] * l[2], c.y + R[3] * x + R[4] * y + R[5] * l[2], c.z + R[6] * x + R[7] * y + R[8] * l[2]];
}

/** Its frame's axes in the world (f forward, u up, r right) with the wheelie (a figure tilted with it: render/enemies.js tiltAboard). */
export function bikeFrame(c) {
  const R = carRot(c.yaw, (c.pitchG ?? 0) + (c.bk?.fallen ? 0 : c.pitchS ?? 0), c.rollG ?? c.roll ?? 0);
  return { f: [R[0], R[3], R[6]], u: [R[1], R[4], R[7]], r: [R[2], R[5], R[8]] };
}

/**
 * Where a rider meets each bike, in its frame (x forward, y up, z right; rig/motorcycleMesh.js
 * draws its parts there): the saddle's top, the steering head and its rake, the bars over it (their
 * height up the steering axis, their half-width), a motorcycle's footpegs (the rider's and the
 * pillion's: x, y, the boot's z) and a bicycle's crank (its axle, its arm, the pedals' z).
 */
export const BIKE_GEO = {
  motorcycle: { seatTop: 0.88, head: [0.5, 0.92], rake: 0.45, barH: 0.13, barHalf: 0.36, peg: [-0.18, 0.38, 0.19], pillionPeg: [-0.6, 0.44, 0.2] },
  bicycle: { seatTop: 0.975, head: [0.43, 0.8], rake: 0.3, barH: 0.17, barHalf: 0.3, crank: [-0.05, 0.3], arm: 0.17, pedalZ: 0.12 },
};
/** A seat's figure root under it (his feet: the seat less this; = sim/cars.js SEAT_DROP). */
export const RIDER_DROP = 0.45;
/** m: his hip joints over the saddle's top (what he sits on is below them); the hand's middle in from a bar's end. */
export const HIP_UP = 0.08, GRIP_IN = 0.06;
/** m: his ankle from the ball of his foot on a peg or a pedal (back along the bike, up). */
export const ANKLE_ON = [0.07, 0.085];

/** m: his wrist behind the grip he holds (towards him, in the bars' own frame). */
export const WRIST_BACK = 0.06;
/**
 * A grip's middle (side +1 the right, -1 the left) with the bars turned `steer` (rad), in the bike's
 * frame; back (m) behind it towards the rider (WRIST_BACK: where his wrist is, holding it).
 */
export function gripAt(kind, steer = 0, side = 1, back = 0) {
  const G = BIKE_GEO[bikeKind(kind)];
  const x0 = -0.04 - back, y0 = G.barH, z0 = side * (G.barHalf - GRIP_IN);
  // (as the mesh turns them: about the steering axis, then the head's rake)
  const cs = Math.cos(steer), sn = Math.sin(steer);
  const x1 = x0 * cs + z0 * sn, z1 = -x0 * sn + z0 * cs;
  const cr = Math.cos(G.rake), sr = Math.sin(G.rake);
  return [G.head[0] + x1 * cr - y0 * sr, G.head[1] + x1 * sr + y0 * cr, z1];
}
/** A bicycle's pedal (side +1 the right) with its cranks turned `crank` (rad; 0: the right one at the top), in its frame. */
export function pedalAt(crank = 0, side = 1) {
  const G = BIKE_GEO.bicycle;
  return [G.crank[0] + side * G.arm * Math.sin(crank), G.crank[1] + side * G.arm * Math.cos(crank), side * G.pedalZ];
}
/** A point of the bike's frame in the figure space of the man on seat s (his root RIDER_DROP under it; +z ahead, +x his left). */
export const bikeToFigure = (s, l) => [-l[2], l[1] - (s.at[1] - RIDER_DROP), l[0] - s.at[0]];
/** A world point in the bike's frame (bikeToWorld's inverse, without the wheelie). */
export function worldToBike(c, w) {
  const R = carRot(c.yaw, c.pitchG ?? 0, c.rollG ?? c.roll ?? 0);
  const d = [w[0] - c.x, w[1] - c.y, w[2] - c.z];
  return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
}
const sm01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/**
 * Where the man on seat s puts himself on it for the clip A (riderAnim's { anim, phase }), in the
 * bike's frame: seat (his hip joints' middle, over the saddle), feet { L, R } (his ankles: the balls
 * of his feet on the pegs, or on the pedals at the crank's turn; stopped, the left on the ground),
 * hands { L, R } (on the grips at the bars' turn; a pillion's at the rider's waist), knee { L, R }
 * (directions: forward, in to the tank or the top tube), w { seat, feet, hands } how much of each
 * (getting on, the vault: the clip's own until he is over the saddle). null: the clip alone
 * (thrown off). The renderers put the figure's hips, hands and feet there (render/riderIK.js,
 * operator/rig.js applyIKPose), whatever his body (sim/body.js), however the bike leans and steers.
 */
export function riderPoints(c, s, A) {
  if (!c?.bk || !s || !A?.anim || !/^bike/.test(A.anim) || A.anim === 'bikeFall') return null;
  const K = c.bk, kind = bikeKind(K.kind), G = BIKE_GEO[kind];
  const ankle = (p) => [p[0] - ANKLE_ON[0], p[1] + ANKLE_ON[1], p[2]];
  const inK = kind === 'bicycle' ? 0.12 : 0.22;
  const out = {
    seat: [s.at[0], G.seatTop + (s.at[1] - BIKES[kind].seatH) + HIP_UP, s.at[2]],
    feet: {}, hands: {}, knee: { L: [1, 0.35, -inK], R: [1, 0.35, inK] }, w: { seat: 1, feet: 1, hands: 1 },
  };
  if (!s.drive) {
    // the pillion: his feet on the pillion pegs, his hands at the rider's waist
    const P = G.pillionPeg ?? [s.at[0] - 0.05, 0.42, 0.2];
    out.feet = { L: ankle([P[0], P[1], -P[2]]), R: ankle(P) };
    out.hands = { L: [s.at[0] + 0.32, G.seatTop + 0.24, -0.15], R: [s.at[0] + 0.32, G.seatTop + 0.24, 0.15] };
    return out;
  }
  out.hands = { L: gripAt(kind, c.steer ?? 0, -1, WRIST_BACK), R: gripAt(kind, c.steer ?? 0, 1, WRIST_BACK) };
  if (kind === 'bicycle') out.feet = { L: ankle(pedalAt(K.crank ?? 0, -1)), R: ankle(pedalAt(K.crank ?? 0, 1)) };
  else out.feet = { L: ankle([G.peg[0], G.peg[1], -G.peg[2]]), R: ankle(G.peg) };
  const a = A.anim, u = A.phase ?? 1;
  if (a === 'bikeFootDown') {
    // (his hips slid over towards that foot; off a bicycle's saddle, forward and down over its top tube)
    out.feet.L = groundFoot(c, s, -1);
    // (shorter legs than the average man's, sim/body.js: further over and down, to reach the ground)
    const short = Math.max(0, 1 - legK(typeof s.who?.body === 'object' ? s.who.body : null)) * 0.86;
    out.seat = kind === 'bicycle' ? [s.at[0] + 0.2, 0.9 - 0.6 * short, -0.03 - 0.3 * short] : [out.seat[0], out.seat[1] - 0.05 - 0.6 * short, out.seat[2] - 0.07 - 0.3 * short];
  }
  else if (a === 'bikeStand') out.seat = null; // (up off the saddle, on the pegs: the clip's hips)
  else if (a === 'bikeAim' || a === 'bikeShoot') out.hands.R = null; // (the weapon in the right)
  else if (a === 'bikeMount') out.w.seat = out.w.feet = sm01((u - 0.5) / 0.2); // (a leg over, then down into the saddle)
  else if (a === 'bikeVault') {
    // running at it, his hands to the bars as he jumps; the saddle and the pegs as he lands
    out.w.hands = sm01((u - 0.3) / 0.25);
    out.w.seat = out.w.feet = sm01((u - 0.8) / 0.15);
  }
  return out;
}
/** His foot down on the ground beside it (side -1 the left), the ankle over the sole: in the bike's frame. */
export function groundFoot(c, s, side = -1) {
  const x = s.at[0] + (c.bk?.kind === 'bicycle' ? 0.3 : 0.1), z = side * 0.32;
  // (the ground: level with its contact line, where the bike's lean puts it under that point)
  const R = carRot(c.yaw, c.pitchG ?? 0, c.rollG ?? c.roll ?? 0);
  const y = (0.1 - R[3] * x - R[5] * z) / Math.max(0.3, R[4]);
  return [x, y, z];
}

/** The clip a man on it is in, and its phase (operator/rig.js bikeClipPose). */
export function riderAnim(c, s, m) {
  const K = c.bk, S = c.spec;
  // (the vault's last fifth is his landing in the saddle: ai/riding.js stepVault ran the rest)
  if (K.mountT > 0) return K.vaulted ? { anim: 'bikeVault', phase: clamp(1 - (0.2 * K.mountT) / (VAULT_SETTLE * MOUNT_T), 0.8, 1) } : { anim: 'bikeMount', phase: clamp(1 - K.mountT / MOUNT_T, 0, 1) };
  const steer = clamp(0.5 + (c.steer ?? 0) / (2 * 0.6), 0, 1);
  if (!s.drive) return { anim: K.foot ? 'bikeFootDown' : 'bikeRide', phase: 0.5 };
  if (m?.vehFiring || K.firing > 0) return { anim: 'bikeShoot', phase: null };
  if (K.aim) return { anim: 'bikeAim', phase: null };
  if (K.foot) return { anim: 'bikeFootDown', phase: null };
  if (K.wheelie > 0.12) return { anim: 'bikeWheelie', phase: null };
  if (S.bicycle && (c.input?.throttle ?? 0) > 0.05 && !c.air) return { anim: 'bikePedal', phase: (((K.crank / TAU) % 1) + 1) % 1 };
  if ((K.rough || c.air) && !S.bicycle && knows(m ?? {}, 'offroad')) return { anim: 'bikeStand', phase: steer };
  return { anim: 'bikeRide', phase: steer };
}

/**
 * The men on bikes each frame (sim/cars.js stepCars): a crew's rider (c.lapRider) not on his bike
 * (thrown off, or set to start beside it) goes back to it: on foot, picks it up if it is down and
 * gets on (a leg over); with the stunt skill, running at it, he vaults on (ai/riding.js, passed in
 * as vault: { canVault, startVault, stepVault }). The showcase's laps go on. board: sim/cars.js
 * boardCar.
 */
export function stepRiders(cars, dt, { board, time = 0, vault = null } = {}) {
  for (const c of cars) {
    if (!c.bk) continue;
    const m = c.lapRider;
    if (m?.bikeVault && vault) {
      vault.stepVault(m, dt, board);
      continue;
    }
    if (!m || m.dead || m.ejected || m.down || c.seats.some((s) => s.who === m) || c.dead || c.burning) continue;
    if ((m.health ?? 100) < 30) continue; // (too hurt to go on)
    // back to it on foot (running at it and vaulting on, if he can), then up with it and on
    const d = Math.hypot(c.x - m.p[0], c.z - m.p[2]);
    if (vault && d > 2.5 && vault.canVault(m, c)) {
      vault.startVault(m, c);
      continue;
    }
    if (d > 1.4) {
      const k = Math.min(1, (1.6 * dt) / d);
      m.p = [m.p[0] + (c.x - m.p[0]) * k, c.y, m.p[2] + (c.z - m.p[2]) * k];
      m.yaw = Math.atan2(c.x - m.p[0], c.z - m.p[2]);
      m.moving = true;
      m.speed = 1.6;
      m.anim = 'walk';
      continue;
    }
    if (c.bk.fallen) rightBike(c);
    m.moving = false;
    if (board(c, m, 'drive') >= 0) {
      c.bk.mountT = MOUNT_T;
      c.bk.vaulted = false;
      c.bk.stand = false;
      c.world?.events?.push({ type: 'remount', pos: [c.x, c.y, c.z], time, name: m.name ?? 'a rider' });
    }
  }
}
