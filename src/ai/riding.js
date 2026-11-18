import { knows } from './skills.js';
import { rideAct, bikeToWorld, MOUNT_T, VAULT_SETTLE, rightBike } from '../sim/bikeDynamics.js';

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
