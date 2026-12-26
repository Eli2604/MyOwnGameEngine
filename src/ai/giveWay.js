/**
 * Room for a man and his rifle (FEAT-242 10): a man walking a set way (the film's, cinema/filmDirector.js
 * placeOne) gives way to the people in his way instead of walking through them, and a man aiming with a
 * wall closer than his rifle reaches holds it lowered instead of putting its barrel through the wall.
 *
 *   giveWay(e, u, others, L, free, speed) his way (a unit [x, z]) bent round the people in front of him
 *                                      (L: how far he still has to go; free(v): may he step that way);
 *                                      its .slow (0..1): held back behind one walking on ahead
 *   muzzleBlocked(w, p, yaw, crouched) would his rifle's barrel be in something solid?
 *   AIM_LOWERED                        the aiming clips and the ones holding the rifle down instead
 */
export const GIVE_WAY = {
  r: 0.9, // m: someone in front of him nearer than this, he steers round
  look: 0.8, // s: further when he runs (he sees him coming that much sooner)
  gap: 0.8, // m: behind one walking on ahead the same way, he keeps this far back
  body: 0.55, // m: two men nearer than this are in each other: pushed apart
  steer: 2, // how hard he steers round (× the unit way)
  part: 3, // how hard two men in each other are pushed apart
  height: 1.2, // m: someone further above or below is on another floor
};

export const MUZZLE = {
  reach: [0.5, 0.7, 0.88], // m in front of him the barrel is (checked at each)
  stand: 1.4, // m over his feet the barrel is, standing
  crouch: 1.0, // and crouched or kneeling
};

/** An aiming clip and the one he holds his rifle lowered in (the clip of the same stance). */
export const AIM_LOWERED = { aim: 'idle', crouchAim: 'crouch', kneelAim: 'crouch', aimWalk: 'walk' };

const loose = (o) => !o.dead && !o.inCar && o.aboard == null && !o.rope && !o.thrown;

/** His way u ([x, z], unit) bent round the people standing or walking in front of him. */
export function giveWay(e, u, others, L = Infinity, free = null, speed = e.speed ?? 0) {
  const { body, steer, part, height, gap } = GIVE_WAY;
  let ax = 0;
  let az = 0;
  let slow = 1;
  for (const o of others) {
    if (o === e || !o?.p || !loose(o)) continue;
    if (Math.abs(o.p[1] - e.p[1]) > height) continue;
    const rx = o.p[0] - e.p[0];
    const rz = o.p[2] - e.p[2];
    const d = Math.hypot(rx, rz);
    // (how soon they meet: his speed and, coming the other way, the other's)
    const toward = o.moving ? Math.max(0, -(Math.sin(o.yaw ?? 0) * u[0] + Math.cos(o.yaw ?? 0) * u[1])) * (o.speed ?? 0) : 0;
    const r = Math.max(GIVE_WAY.r, (speed + toward) * GIVE_WAY.look);
    if (d < 1e-4 || d > r) continue;
    // (in each other: pushed apart, whatever way he goes)
    if (d < body) {
      ax -= (rx / d) * ((body - d) / body) * part;
      az -= (rz / d) * ((body - d) / body) * part;
    }
    // (someone standing at or past where he is going: he goes there anyway, it is his place)
    if (d > L - 0.2) continue;
    const ahead = (rx * u[0] + rz * u[1]) / d;
    if (ahead <= 0) continue;
    // (one walking on ahead the same way: he follows him, a file, not weaving round him)
    if (o.moving && Math.sin(o.yaw ?? 0) * u[0] + Math.cos(o.yaw ?? 0) * u[1] > 0.3) {
      if (d < gap && ahead > 0.5) slow = Math.min(slow, Math.max(0, (d - 0.7 * body) / (gap - 0.7 * body)));
      continue;
    }
    // round him on the side he is not (straight ahead: to the right)
    let lx = rx - (rx * u[0] + rz * u[1]) * u[0];
    let lz = rz - (rx * u[0] + rz * u[1]) * u[1];
    let ll = Math.hypot(lx, lz);
    if (ll < 1e-3) (lx = -u[1]), (lz = u[0]), (ll = 1);
    const k = ahead * (1 - d / r) * steer;
    ax -= (lx / ll) * k;
    az -= (lz / ll) * k;
  }
  if (!ax && !az) return slow < 1 ? Object.assign(u.slice(), { slow }) : u;
  // (the side he would pass on blocked, a wall, a car: the other side)
  const along = ax * u[0] + az * u[1];
  const lat = [ax - along * u[0], az - along * u[1]];
  for (const m of [1, -1]) {
    let x = u[0] + along * u[0] + m * lat[0];
    let z = u[1] + along * u[1] + m * lat[1];
    // (never back the way he came)
    const fwd = x * u[0] + z * u[1];
    if (fwd < 0) (x -= fwd * u[0]), (z -= fwd * u[1]);
    const l = Math.hypot(x, z);
    if (l < 1e-4) break;
    if (free && !free([x / l, z / l])) continue;
    return Object.assign([x / l, z / l], { slow });
  }
  return Object.assign(u.slice(), { slow });
}

/** Would his rifle's barrel be in something solid (a wall, a door's jamb closer than it reaches)? */
export function muzzleBlocked(w, p, yaw, crouched = false) {
  if (!w?.mat || !w.voxelAt) return false;
  const y = p[1] + (crouched ? MUZZLE.crouch : MUZZLE.stand);
  const sx = Math.sin(yaw);
  const sz = Math.cos(yaw);
  for (const d of MUZZLE.reach) {
    const i = w.voxelAt(p[0] + sx * d, y, p[2] + sz * d);
    if (i >= 0 && w.mat[i]) return true;
  }
  return false;
}
