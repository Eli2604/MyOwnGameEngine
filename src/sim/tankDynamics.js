import { carSpec, makeCar } from './carPhysics.js';
import { fireRound, ROUNDS } from './tankGun.js';
import { hullKick, roundImpulse, ROUND_MASS } from './reaction.js';
import { rideHeight, CRUSH, crushable } from './tankCrush.js';
import { MATERIALS } from './materials.js';
import { wheelGround } from './ground.js';
import { tuned } from '../rig/rigTuning.js';
/** What its tracks climb at any height: the ground, not a structure (sim/tankCrush.js isGround's). */
const GROUNDISH = /soil|sand|grass|gravel|mud|tephra|pebbles|snow|ice|turf|rock|basalt/;

/**
 * A main battle tank (PLAN2 I, after the Leopard 2's class: 62 t, 1.1 MW, 7.7 m hull, 3.7 m wide,
 * a 120 mm gun 5.3 m long in a turret on its ring), driven by its tracks: skid steering (the
 * tracks at different speeds turn it, on the spot too), the drive's force by its power and the
 * grip of its long track on the ground, its pitch and roll from the ground under the front and
 * back of each track. Its turret turns on the ring at its drive's rate (40°/s), its gun elevates
 * on its trunnions (-9..+20°, a few °/s): by hand (turretIn, elevIn: -1..1) or laid by the fire
 * control on an angle (c.td.lay: { yaw, el }, sim/launchers.js); the gun is stabilised (its
 * elevation is the world's, not the hull's). Its rounds fly (sim/tankGun.js: HE, APFSDS; gravity,
 * drag, each step's segment tested against what it can meet). c.td: { turret, gunEl, recoil,
 * reload, lay, ammo, ... }.
 *
 * The rocket truck (HIMARS class: a 6×6 truck with a launcher pod) drives as a truck
 * (sim/carPhysics.js); its pod is c.rl (sim/launchers.js).
 */
// its numbers: public/examples/rigs/tank.rig.json, rig tank's tuning 'drive.*' (PLAN3 HH, FEAT-206 WP-3; live: the Rig workbench's Tuning): mass, power, eta, vmax, vrev, turnRate, B, contact, mu, reload, range, gunLen, traverse, elevate, elMin, elMax
export const TANK = tuned('tank#tank', {}, { group: 'drive' });

export function tankSpec(p = {}) {
  const base = carSpec({ length: 7.7, width: 3.7, height: 2.5, bodyColor: p.bodyColor ?? '#5b6142', fuelLiters: 1160, ...p, heavy: true });
  return { ...base, dyn: 'tracked', name: 'Main battle tank', L: 7.7, W: 3.7, H: 2.5, mass: TANK.mass, heavy: true, tracked: true, turretX: -0.35, turretH: 2.18 };
}

export function makeTank(spec, at = {}) {
  const c = makeCar(spec, at);
  c.physics = 'tracked';
  c.td = { turret: 0, gunEl: 0, recoil: 0, reload: 0, track: [0, 0], vl: 0, vr: 0, fired: 0 };
  c.stepTracked = stepTank; // (sim/carPhysics.js stepCar calls it: no import back)
  return c;
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Is the column at (x, z) between ya and yb ground or rubble (F_BROKEN) only, nothing standing? */
function heap(w, x, z, ya, yb) {
  if (!w?.mat) return false;
  const h = w.h, cx = Math.floor(x / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return false;
  // (the voxels whose middle is between: a slab it stands in, 15 cm of a 1 m voxel, is not over ya)
  for (let y = Math.max(0, Math.ceil(ya / h - 0.5)); y < Math.min(w.ny, Math.ceil(yb / h)); y++) {
    const i = cx + w.nx * (y + w.ny * cz), m = w.mat[i];
    // (rubble, a car's, and what gives under its tracks (sim/tankCrush.js crushable): not what stands)
    if (!m || w.flags[i] & 32 || w.carOwners?.has(w.owner[i]) || crushable(w, i)) continue;
    if (!GROUNDISH.test(MATERIALS[m].name)) return false;
  }
  return true;
}

/** The ground under its tracks from `from` down, past what gives under them (cloth, foam, glass, thin wood: sim/tankCrush.js crushable). */
function firm(env, w, x, z, from) {
  let g = wheelGround(env, x, z, from);
  if (!w?.mat) return g;
  const nx = w.nx, ny = w.ny;
  for (let n = 0; n < 12 && g && g.i >= 0 && w.mat[g.i] && crushable(w, g.i); n++) {
    const yv = Math.floor(g.i / nx) % ny;
    if (yv <= 0) break;
    g = wheelGround(env, x, z, yv * w.h - 1e-3);
  }
  return g;
}

/** The ground under its tracks: its height at the four ends of the contact, the grip. */
function ground(c, env) {
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const f = [cy, -sy], r = [sy, cy];
  const hx = TANK.contact / 2, hz = TANK.B / 2;
  // (the four ends, then the middle of each track: a hump under its middle carries it too, its
  // tracks span it: it does not sit on its belly on a bank of coarse voxel steps)
  const pts = [[hx, -hz], [hx, hz], [-hx, -hz], [-hx, hz], [0, -hz], [0, hz]].map(([a, b]) => [c.x + f[0] * a + r[0] * b, c.z + f[1] * a + r[1] * b]);
  // (and what it rides up on: a car crushed under it, sim/tankCrush.js)
  // (what stands more than its climb over where it is, a wall, is not climbed: it breaks it or is
  // stopped by it, sim/tankCrush.js; climbed, a house's walls of 1 m voxels were a stair to its roof)
  const at = (x, z) => {
    // (looked for from its climb over where it is: what lies higher in its footprint is on its hull)
    // (the one track contact, sim/ground.js wheelGround; nothing under it: level, it stops at the edge below)
    // (what gives under them, cloth, glass, a window frame's thin member, not ridden on: PLAN3 HI)
    const g = firm(env, c.world, x, z, c.y + CRUSH.climb);
    const y = g?.y ?? c.y;
    // (the ground itself and a heap of rubble it climbs as before; only what stands, a wall, not:
    // over its climb only if all of the column between is ground or rubble, F_BROKEN)
    if (y <= c.y + CRUSH.climb) return y;
    if (heap(c.world, x, z, c.y + CRUSH.climb * 0.5, y)) return y;
    const lo = firm(env, c.world, x, z, c.y + CRUSH.climb - 0.05)?.y;
    return lo != null && lo <= c.y + CRUSH.climb ? lo : c.y;
  };
  const all = pts.map(([x, z]) => Math.max(at(x, z), c.td?.over?.length ? rideHeight(c, x, z) : -Infinity));
  return { y: all.slice(0, 4), mid: Math.max(all[4], all[5]), mu: wheelGround(env, c.x, c.z, c.y + 1.5)?.mu ?? TANK.mu };
}

/** Advance dt: the tracks' speeds from the controls, the hull's motion over the ground. */
export function stepTank(c, dt, env = {}) {
  const T = c.td;
  const prev = { x: c.x, y: c.y, z: c.z, yaw: c.yaw };
  c.t = (c.t ?? 0) + dt; // (its clock: what the cars' step keys on, sim/cars.js)
  const inp = c.input ?? {};
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  let u = c.vx * cy - c.vz * sy;
  const G = ground(c, env);
  const m = TANK.mass + (c.load ?? 0);
  // the target speed and turn: ahead, back (reverse once it is slow), a turn (on the spot when still)
  // (parked: the brake on and the handbrake, the tracks held: never a reverse)
  const parked = !!inp.handbrake && !(inp.throttle > 0);
  const thr = inp.throttle ?? 0, brk = parked ? 0 : inp.brake ?? 0, steer = clamp(inp.steer ?? 0, -1, 1);
  let target = thr * TANK.vmax;
  if (brk > 0 && u < 0.6) target = -brk * TANK.vrev;
  const braking = brk > 0 && u > 0.6;
  // the drive's force: the power over the speed, at most what the tracks grip (μ m g)
  const grip = (G.mu ?? TANK.mu) * m * 9.81;
  // (at the sprockets: what the transmission, the final drives and the tracks themselves leave of it)
  // (its engine hit: the power it has left, vehicles/core/damage.js)
  const Fdrive = Math.min(grip, (TANK.eta * TANK.power * (c.wreck?.power ?? 1)) / Math.max(2, Math.abs(u)));
  // the slope along it, the tracks' rolling resistance
  const pitch = Math.atan2((G.y[0] + G.y[1]) / 2 - (G.y[2] + G.y[3]) / 2, TANK.contact);
  const roll = Math.atan2((G.y[1] + G.y[3]) / 2 - (G.y[0] + G.y[2]) / 2, TANK.B);
  let a = 0;
  if (braking) a = -Math.min(grip / m, 7);
  else if (thr > 0 || (brk > 0 && u < 0.6)) a = clamp(((target - u) / Math.max(0.3, dt)) * 0.5, -Fdrive / m, Fdrive / m);
  else a = -Math.sign(u) * Math.min(Math.abs(u) / dt, parked ? 7 : 0.9); // (rolling to a stop: the tracks' drag; parked, braked)
  if (!parked) a -= 9.81 * Math.sin(pitch) + Math.sign(u) * 0.025 * 9.81;
  u += a * dt;
  if (Math.abs(u) < 0.02 && !thr && !brk) u = 0;
  // the turn: the tracks at different speeds (slower turning at speed: what the tracks can slew)
  let wz = steer * TANK.turnRate * (1 - 0.45 * Math.min(1, Math.abs(u) / TANK.vmax)) * (u < -0.2 ? -1 : 1);
  T.vl = u - (wz * TANK.B) / 2;
  T.vr = u + (wz * TANK.B) / 2;
  // (a track thrown, vehicles/core/damage.js: that side drives nothing, it slews round the dead track)
  const tr = c.wreck?.parts?.tracks;
  if (tr && (tr[0] >= 1 || tr[1] >= 1)) {
    if (tr[0] >= 1) T.vl = 0;
    if (tr[1] >= 1) T.vr = 0;
    u = (T.vl + T.vr) / 2;
    wz = (T.vr - T.vl) / TANK.B;
  }
  T.track[0] += T.vl * dt;
  T.track[1] += T.vr * dt;
  c.wz = wz;
  c.yaw += wz * dt;
  const ncy = Math.cos(c.yaw), nsy = Math.sin(c.yaw);
  c.vx = u * ncy;
  c.vz = -u * nsy;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  // (the world's edge: no ground under it there, it stops)
  if (env.ground && !wheelGround(env, c.x, c.z, c.y + 1.5)) {
    c.x = prev.x;
    c.z = prev.z;
    c.vx = c.vz = 0;
    u = 0;
  }
  c.u = u;
  c.v = 0;
  c.ax = a;
  // its height on the ground under the tracks; its pitch and roll (eased: 62 t on its torsion bars)
  const gy = Math.max(...G.y.map((v) => (Number.isFinite(v) ? v : -Infinity)), Number.isFinite(G.mid) ? G.mid : -Infinity);
  const yAvg = G.y.reduce((s, v) => s + v, 0) / 4;
  const y = Number.isFinite(gy) ? Math.max(yAvg, gy - 0.25) : c.y;
  // (up no steeper than it can climb, ~37°, for the way it went: on a 1 m grid a heap of rubble is
  // steps of a metre, and it was lifted a metre a step by what lay on its own deck)
  const dy = (y - c.y) * Math.min(1, dt * 8);
  c.y += dy > 0 ? Math.min(dy, Math.abs(u) * dt * 0.75 + 0.01) : dy;
  c.pitch += (pitch - c.pitch) * Math.min(1, dt * 5);
  c.roll += (roll - c.roll) * Math.min(1, dt * 5);
  c.pitchG = c.pitch;
  c.rollG = c.roll;
  c.rpm = 700 + 1900 * Math.min(1, Math.abs(u) / TANK.vmax + (thr ? 0.2 : 0));
  // the turret and the gun at their drives' rates: laid on an angle (the fire control), or by hand
  const trav = TANK.traverse * dt, elev = TANK.elevate * dt;
  if (T.lay) {
    let e = T.lay.yaw - T.turret;
    e = Math.atan2(Math.sin(e), Math.cos(e));
    T.turret += clamp(e, -trav, trav);
    T.gunEl += clamp(clamp(T.lay.el, TANK.elMin, TANK.elMax) - T.gunEl, -elev, elev);
  } else {
    T.turret += clamp(T.turretIn ?? 0, -1, 1) * trav;
    T.gunEl = clamp(T.gunEl + clamp(T.elevIn ?? 0, -1, 1) * elev, TANK.elMin, TANK.elMax);
  }
  T.turret = Math.atan2(Math.sin(T.turret), Math.cos(T.turret));
  // the gun runs back on its recoil and out again (~0.4 s); the hull rocks back on its torsion
  // bars with the shot (a damped swing: render/cars.js tilts the body by c.pitchS)
  T.recoil = Math.max(0, T.recoil - dt * 2.5);
  // (and, the turret turned, rolls away from it: sim/reaction.js hullKick; a stiffer, quicker roll)
  T.rockV = (T.rockV ?? 0) - ((T.rock ?? 0) * 60 + (T.rockV ?? 0) * 5) * dt;
  T.rock = (T.rock ?? 0) + T.rockV * dt;
  T.rollV = (T.rollV ?? 0) - ((T.roll ?? 0) * 90 + (T.rollV ?? 0) * 6) * dt;
  T.roll = (T.roll ?? 0) + T.rollV * dt;
  c.pitchS = T.rock;
  c.rollS = T.roll;
  T.reload = Math.max(0, T.reload - dt);
  // what it runs into: only what is too hard to crush or climb stops it (sim/cars.js crushAhead);
  // rubble and the rest it rides up over on its tracks (its height: the ground under them)
  if (T.blocked) env.collide?.(c, prev, dt);
}

/** The muzzle and the gun's direction (world) now. */
export function gunLine(c) {
  const T = c.td, S = c.spec;
  const yaw = c.yaw + T.turret;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const ce = Math.cos(T.gunEl), se = Math.sin(T.gunEl);
  const dir = [cy * ce, se, -sy * ce];
  // (the turret ring behind the middle; the trunnions at its front)
  const rx = c.x + Math.cos(c.yaw) * (S.turretX ?? -0.35), rz = c.z - Math.sin(c.yaw) * (S.turretX ?? -0.35);
  const base = [rx + cy * 1.2, c.y + (S.turretH ?? 2.05), rz - sy * 1.2];
  // (the muzzle where the mesh has it: the barrel's 5.3 m from the breech, the mantlet before it)
  const L = TANK.gunLen + 0.37;
  const muzzle = [base[0] + dir[0] * L, base[1] + dir[1] * L, base[2] + dir[2] * L];
  return { muzzle, dir, base };
}

/**
 * The gun fires (if loaded): a round (kind: 'he' | 'apfsds', else the next of c.td.ammo) out of
 * the muzzle along the gun's line, flown by sim/tankGun.js; the blast at the muzzle (heard far,
 * the dust in front kicked up), the gun's recoil, the hull rocked back. Returns { round, muzzle,
 * dir } or null (still loading).
 */
export function fireGun(sim, c, kind = null) {
  const T = c.td;
  if (T.reload > 0) return null;
  const { muzzle, dir } = gunLine(c);
  const round = fireRound(sim, c, muzzle, dir, kind);
  // (as quick as its loader is: ai/crewSkills.js crewOf, 1 unrated)
  T.reload = TANK.reload * (c.crewK?.k?.reload ?? 1);
  T.recoil = 1;
  // action and reaction (sim/reaction.js): the round's momentum and its gases' back into the hull:
  // it surges back on its tracks, nods on its torsion bars, rolls away from a shot to the side
  const M = ROUND_MASS[round.kind] ?? ROUND_MASS.he;
  T.lastImpulse = roundImpulse({ m: M.m, v: (ROUNDS[round.kind] ?? ROUNDS.he).v0, charge: M.charge });
  hullKick(c, T.lastImpulse, dir, TANK.mass + (c.load ?? 0));
  T.fired = (T.fired ?? 0) + 1;
  T.lastShot = { from: muzzle, kind: round.kind, time: sim.world.time };
  return { round, muzzle, dir };
}
