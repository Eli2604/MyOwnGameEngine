import { makeMovingBody, restamp } from './movingBody.js';
import { carRot, carToWorld } from './carPhysics.js';

/**
 * A tank's turret and gun as voxels of their own that turn (PLAN3 AP): the hull's body
 * (sim/carBody.js) is taken without them, and they are two moving bodies (sim/movingBody.js) of
 * the same owner, put in the grid where the drawn turret and gun are (rig/tankMesh.js): the turret
 * turned on its ring by c.td.turret, the gun on its trunnions by c.td.gunEl (stabilised: its
 * elevation the world's). So a round, a bullet, a blast meets the turret where it is drawn, not
 * where it stood when the tank was built; what burns or breaks on it goes round with it.
 *
 *   splitTurret(w, c, cells)   of the tank's cells (its owner's), those of the turret and the gun
 *                              taken as their bodies (c.turretBody, c.gunBody); → the cells left
 *                              for the hull
 *   stampTurret(w, c, o)       both put where they are now, when the hull moved or they turned
 *                              far enough to land in other cells (o: the hull's { hidden, vel })
 *   turretMoved(c)             how far (m, at the muzzle) they have moved since their last stamp
 *
 * Its frame (the model's, library/models/tank.json): the hull up to TURRET_Y, the turret box over it, the gun
 * forward of GUN_X; the ring at the spec's turretX, the trunnions TRUNNION along the turret from it.
 */
export const TURRET_Y = 1.75;
export const GUN_X = 1.3;
export const TRUNNION = [1.2, 2.15]; // (m along the turret from its ring; its height over the hull's origin)

const ringLocal = (c) => [c.spec?.turretX ?? -0.35, 0, 0];

export function splitTurret(w, c, cells) {
  const h = w.h;
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const tx = ringLocal(c)[0];
  const tur = [], gun = [], hull = [];
  for (const i of cells) {
    const [x, y, z] = w.coords(i);
    const dx = (x + 0.5) * h - c.x, dy = (y + 0.5) * h - c.y, dz = (z + 0.5) * h - c.z;
    // (world → the hull's frame: x along it, z across)
    const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
    if (dy < TURRET_Y) hull.push(i);
    else if (lx > GUN_X && Math.abs(lz) < 0.6) gun.push(i);
    else tur.push(i);
  }
  if (!tur.length) return cells;
  const ring = carToWorld(c, ringLocal(c), carRot(c.yaw, 0, 0));
  ring[1] = c.y;
  c.turretBody = makeMovingBody(w, tur, null, { pose: { p: ring, R: carRot(c.yaw, 0, 0) }, owner: c.owner, anchor: true });
  if (gun.length) {
    const tr = carToWorld(c, [tx + TRUNNION[0], TRUNNION[1], 0], carRot(c.yaw, 0, 0));
    c.gunBody = makeMovingBody(w, gun, null, { pose: { p: tr, R: carRot(c.yaw, 0, 0) }, owner: c.owner, anchor: true });
  }
  c.turretPose = { x: c.x, y: c.y, z: c.z, yaw: c.yaw, turret: 0, el: 0 };
  return hull;
}

/** The turret's and the gun's poses now ({ p, R } each, the gun's null without one). */
export function turretPoses(c) {
  const T = c.td ?? {};
  const a = T.turret ?? 0, el = T.gunEl ?? 0;
  const ring = carToWorld(c, ringLocal(c));
  const Rt = carRot(c.yaw + a, c.pitch ?? 0, c.roll ?? 0);
  const turret = { p: ring, R: Rt };
  let gun = null;
  if (c.gunBody) {
    // (the trunnions on the turret, turned with it; the gun at its elevation, the world's)
    const o = [TRUNNION[0], TRUNNION[1], 0];
    const p = [ring[0] + Rt[0] * o[0] + Rt[1] * o[1] + Rt[2] * o[2], ring[1] + Rt[3] * o[0] + Rt[4] * o[1] + Rt[5] * o[2], ring[2] + Rt[6] * o[0] + Rt[7] * o[1] + Rt[8] * o[2]];
    gun = { p, R: carRot(c.yaw + a, el, 0) };
  }
  return { turret, gun };
}

/** How far (m) the turret and the gun have moved since their last stamp (at the muzzle, ~6 m out). */
export function turretMoved(c) {
  const P = c.turretPose;
  if (!P) return 0;
  const T = c.td ?? {};
  const ang = (x) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
  return Math.abs(c.x - P.x) + Math.abs(c.y - P.y) + Math.abs(c.z - P.z) + ang(c.yaw + (T.turret ?? 0) - P.yaw - P.turret) * 6 + Math.abs((T.gunEl ?? 0) - P.el) * 6;
}

export function stampTurret(w, c, o = {}) {
  if (!c.turretBody) return null;
  const T = c.td ?? {};
  const { turret, gun } = turretPoses(c);
  const r = restamp(w, c.turretBody, turret, { hidden: !!o.hidden, vel: o.vel });
  if (gun) restamp(w, c.gunBody, gun, { hidden: !!o.hidden, vel: o.vel });
  c.turretPose = { x: c.x, y: c.y, z: c.z, yaw: c.yaw, turret: T.turret ?? 0, el: T.gunEl ?? 0 };
  return r;
}
