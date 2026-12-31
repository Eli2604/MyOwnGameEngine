import { knows } from './skills.js';
import { SPECIES } from '../files/creatures.js';
import { rideAct, bikeToWorld, MOUNT_T, VAULT_SETTLE, rightBike } from '../sim/bikeDynamics.js';
import { simRandom } from '../sim/rng.js';

/**
 * Driving and riding as skills (PLAN3 AE; ai/skills.js 'vehicles': bicycle, car, motorcycle,
 * offroad, stunt, shootWhileRiding). Pure logic.
 *
 *  - mayDrive(m, c): may he take the wheel / the bars of c? A man drives only what he has learnt
 *    (a car: 'driveCar'; a bicycle: 'rideBicycle'; a motorcycle: 'rideMotorcycle'). A man with no
 *    tree (every soldier before there were trees) and you (the player: unskilled you may, you
 *    wobble: sim/bikeDynamics.js) may. sim/cars.js boardCar asks it for a drive seat.
 *  - The vault onto a bike (stunt): running at it (standing or rolling, ≤ VAULT.maxSpeed), a hand
 *    on the bars, a leg over, and off he rides: startVault / stepVault (as ai/parkour.js moves him:
 *    the root along its path, the clip 'bikeVault' round it). Only with the stunt skill (and the
 *    bike's own).
 *  - Firing from it (shootWhileRiding): one-handed, the bike moving under him: rideSpread(m, c),
 *    the factor ai/soldier.js aimPoint scatters his rounds by (larger the faster, in the air; much
 *    larger untrained, and an untrained man does not try: canShootRiding).
 */
export const VAULT = { dur: 1.1, reach: 7, maxSpeed: 9 };

/** May he take the drive seat of c? */
export function mayDrive(m, c) {
  if (!m || m.player) return true;
  return knows(m, rideAct(c));
}

/** May he fire from the saddle? */
export const canShootRiding = (m) => knows(m, 'shootRiding');

/** How much more his rounds scatter firing from bike c (1: as standing). */
export function rideSpread(m, c = m?.onBike) {
  const v = Math.abs(c?.u ?? 0);
  let k = 1.6 + v / 6; // (one hand on the grip, the bike under him)
  if (c?.air) k *= 2;
  if (!canShootRiding(m)) k *= 2.5;
  return k;
}

/** Can he vault onto c now (the stunt skill, its own, near enough, slow enough, the saddle free)? */
export function canVault(m, c) {
  if (!c?.bk || c.bk.fallen || c.dead) return false;
  if (!knows(m, 'bikeVault') || !knows(m, rideAct(c))) return false;
  if (c.seats.find((s) => s.drive)?.who) return false;
  if (Math.abs(c.u ?? 0) > VAULT.maxSpeed) return false;
  return Math.hypot(c.x - m.p[0], c.z - m.p[2]) <= VAULT.reach;
}

/** Start him running at it for the vault: m.bikeVault, or null (he cannot). */
export function startVault(m, c) {
  if (!canVault(m, c)) return null;
  m.bikeVault = { c, t: 0, from: m.p.slice() };
  m.anim = 'bikeVault';
  m.animT = (m.animT ?? 0) + 1;
  return m.bikeVault;
}

/**
 * The vault, each step: his root from where he started to the saddle where it is now (a little
 * arc: the leg over), then on it (board: sim/cars.js boardCar), riding off. True when he is on.
 */
export function stepVault(m, dt, board) {
  const V = m.bikeVault;
  if (!V) return false;
  const c = V.c;
  V.t += dt;
  const u = Math.min(1, V.t / VAULT.dur);
  const s = c.seats.find((q) => q.drive);
  const to = bikeToWorld(c, [s.at[0], s.at[1] - 0.45, s.at[2]]);
  const e = u * u * (3 - 2 * u);
  m.p = [V.from[0] + (to[0] - V.from[0]) * e, V.from[1] + (to[1] - V.from[1]) * e + 0.45 * Math.sin(Math.PI * u), V.from[2] + (to[2] - V.from[2]) * e];
  m.yaw = c.yaw + Math.PI / 2;
  m.anim = 'bikeVault';
  m.animPhase = 0.8 * u; // (the clip's last fifth: landing in the saddle, sim/bikeDynamics.js riderAnim)
  if (u < 1) return false;
  m.bikeVault = null;
  if (c.bk.fallen) rightBike(c);
  if (board(c, m, 'drive') < 0) return false;
  c.bk.mountT = MOUNT_T * VAULT_SETTLE; // (already astride: just his feet onto the pegs)
  c.bk.vaulted = true;
  c.bk.stand = false;
  return true;
}

/* ─────────────────────────────── a horse (PLAN3 Z) ─────────────────────────────── */

/**
 * Riding a horse (library/models/animal.json, a horse with its tack; sim/herds.js its own days, sim/animals.js
 * think() leaves it to its rider). Pure logic: player/horseRide.js gives it your orders.
 *
 *  - mayRideHorse(m): a man rides only if he has learnt to (ai/skills.js 'rideHorse'); you (the
 *    player) always may, but unskilled you are thrown more easily.
 *  - canMount(a, m): a live saddled horse, nobody on it, within reach of him.
 *  - mountHorse(a, m) / dismountHorse(a): on it (its own fears and days left off), and down on its
 *    near (left) side.
 *  - rideHorse(sim, a, { gear, turn }, dt): its gait asked for (0 halt, 1 walk, 2 trot, 3 canter,
 *    4 gallop: its species' speeds), how hard the reins turn it (turning tighter the slower; on the
 *    spot at a halt); it eases into each gait (2.5 m/s² up, 4 down), follows the ground, steps up
 *    what it can and refuses what it cannot (stops). A shot, a blast or a fire close by spooks it:
 *    it rears and bolts a moment away from it; an unskilled rider may be thrown ({ thrown }).
 */
export const HORSE_GEARS = ['halt', 'walk', 'trot', 'canter', 'gallop'];
const GEAR_KEY = [null, 'walk', 'trot', 'canter', 'run'];
export const mayRideHorse = (m) => !m || !!m.player || knows(m, 'rideHorse');

export function canMount(a, m, reach = 2.6) {
  if (!a || a.dead || !a.tack || a.rider) return false;
  if (!mayRideHorse(m)) return false;
  return Math.hypot(a.p[0] - m.p[0], a.p[2] - m.p[2]) <= reach;
}

export function mountHorse(a, m) {
  if (!a || a.dead || !a.tack || a.rider) return false;
  a.rider = m;
  m.onHorse = a;
  a.ride = { gear: 0, v: 0, spook: null, rearT: -9 };
  a.fear = a.alert = a.act = a.charge = null;
  a.speed = 0;
  a.anim = 'stand';
  return true;
}

/** Down off it, on its near side: where he stands. */
export function dismountHorse(a) {
  const m = a.rider;
  if (m) m.onHorse = null;
  a.rider = null;
  a.ride = null;
  a.speed = 0;
  a.anim = 'stand';
  const yaw = a.yaw ?? 0;
  const off = 1.1 * (a.size ?? 1);
  return [a.p[0] + Math.cos(yaw) * off, a.p[1], a.p[2] - Math.sin(yaw) * off];
}

/** The horse under its rider, a step: its gait, its turn, the ground; spooked by a shot or fire. */
export function rideHorse(sim, a, orders, dt, spooks = null) {
  const w = sim.world;
  const now = w.time ?? 0;
  const R = a.ride;
  if (!R) return {};
  const gaits = SPECIES[a.species]?.gaits ?? SPECIES.horse.gaits;
  let out = {};
  // spooked: something loud or a fire near (spooks: { from } from the caller, sim/fear.js)
  if (spooks && (!R.spook || now > R.spook.until)) {
    const dx = a.p[0] - spooks.from[0], dz = a.p[2] - spooks.from[2], L = Math.hypot(dx, dz) || 1;
    R.spook = { until: now + 2.5, dir: Math.atan2(dx / L, dz / L) };
    R.rearT = now;
    // (one who has learnt to ride is seldom thrown; one who has not, half the time)
    if (a.rider && simRandom() < (knows(a.rider, 'rideHorse') ? 0.12 : 0.5)) out = { thrown: 'The horse shied and threw you' };
  }
  let gear = Math.max(0, Math.min(4, orders.gear ?? 0)), turn = orders.turn ?? 0;
  if (R.spook && now < R.spook.until) {
    // bolting: a gallop away from it, the reins little use
    gear = now - R.rearT < 0.8 ? 0 : 4;
    let d = R.spook.dir - (a.yaw ?? 0);
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    turn = Math.max(-1, Math.min(1, d * 2)) * 0.8 + turn * 0.2;
  }
  const want = gear ? gaits[GEAR_KEY[gear]] ?? gaits.run : 0; // (an elephant: no canter, its amble)
  const bolting = R.spook && now < R.spook.until;
  R.v += Math.max(-4 * dt, Math.min((bolting ? 6 : 2.5) * dt, want - R.v));
  const v = Math.max(0, R.v);
  a.yaw = (a.yaw ?? 0) + turn * (v < 0.3 ? 1.3 : 2.4 / (1 + v / 5)) * dt;
  const s = v * dt;
  const nx = a.p[0] + Math.sin(a.yaw) * s, nz = a.p[2] + Math.cos(a.yaw) * s;
  const ai = sim.ai;
  const step = 0.6;
  const fy = ai?.floorAt ? ai.floorAt(nx, nz, a.p[1] + step + 0.05) : a.p[1];
  const blocked = fy == null || fy - a.p[1] > step || (ai?.solidAt && ai.solidAt(nx, fy + 0.9, nz)) || nx < 0.5 || nz < 0.5 || nx > w.size[0] - 0.5 || nz > w.size[2] - 0.5;
  if (blocked) {
    // it refuses: stands
    R.v = 0;
    a.speed = 0;
  } else {
    a.p = [nx, fy ?? a.p[1], nz];
    a.speed = v;
  }
  a.anim = now - R.rearT < 0.8 ? 'rear' : a.speed > 0.08 ? 'move' : 'stand';
  // (its gait's gear on its ride (sim/mounts.js reads it there): a.gear is its tack, kit.gear's, FEAT-461: it was written over by the number, its saddle, howdah or cloth gone once ridden; FEAT-480)
  R.gear = gear;
  return out;
}
