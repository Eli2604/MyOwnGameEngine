/**
 * "Follow the battle": the editor's orbit camera kept on the ships at sea (a scene's
 * `view: { follow: 'ships' }`, or window.fire.followShips(true)): each frame the orbit's target eased
 * to the middle of the ships afloat (and the kraken's back when it is up), the camera carried with it
 * by the same step (so the angle and the distance you chose with the mouse are kept), and backed off
 * along its line of sight when the ships draw apart, so all of them stay in the frame, and in again
 * (slowly) as they close, unless you have just zoomed with the wheel yourself (o.state: kept between
 * frames). Off when you walk, in a movie, or with no ships. src/main.js frame.
 *
 *   followShips(cam, target, world, dt, o)  cam, target: { x, y, z } (three.js Vector3s), moved in place;
 *                                           returns { centre, spread } or null (nothing to follow)
 */
export const FOLLOW = { ease: 1.6, margin: 1.5, min: 60, lift: 4, closer: 0.35, userHold: 8 };

/** The points to keep in the frame: each ship afloat (a wreck too), the kraken's mantle when it is up. */
export function battlePoints(world) {
  const pts = [];
  for (const F of world?.frigates ?? []) {
    if (F.damage?.sunk && !F.wreck && (F.damage.sinkT ?? 0) > 60) continue;
    const b = F.ship?.body;
    if (b && Number.isFinite(b.X)) pts.push([b.X, F.level ?? F.ship.level ?? b.Y, b.Z]);
  }
  for (const K of world?.krakens ?? []) {
    const p = K.p;
    if (p && ['rise', 'surfaced', 'seize', 'crush', 'drag'].includes(K.state) && Number.isFinite(p[0])) pts.push([p[0], K.level ?? p[1], p[2]]);
  }
  return pts;
}

export function followShips(cam, target, world, dt, o = {}) {
  const pts = battlePoints(world);
  if (!pts.length) return null;
  const c = [0, 0, 0];
  for (const p of pts) for (let k = 0; k < 3; k++) c[k] += p[k] / pts.length;
  let spread = 0;
  for (const p of pts) spread = Math.max(spread, Math.hypot(p[0] - c[0], p[2] - c[2]));
  c[1] += FOLLOW.lift;
  // (eased: the orbit's target to the middle, the camera with it by the same step)
  const k = 1 - Math.exp(-(o.ease ?? FOLLOW.ease) * Math.max(0, dt));
  const dx = (c[0] - target.x) * k, dy = (c[1] - target.y) * k, dz = (c[2] - target.z) * k;
  target.x += dx;
  target.y += dy;
  target.z += dz;
  cam.x += dx;
  cam.y += dy;
  cam.z += dz;
  // (far enough back to have them all in the frame)
  const vx = cam.x - target.x, vy = cam.y - target.y, vz = cam.z - target.z;
  const dist = Math.hypot(vx, vy, vz) || 1;
  const want = Math.max(o.min ?? FOLLOW.min, spread * (o.margin ?? FOLLOW.margin) * 2);
  // (the wheel turned since the last frame: your distance, for a while)
  const S = o.state ?? {};
  if (S.dist != null && Math.abs(dist - S.dist) > S.dist * 0.01) S.userT = FOLLOW.userHold;
  S.userT = Math.max(0, (S.userT ?? 0) - dt);
  let to = dist;
  if (dist < want) to = want;
  else if (dist > want * 1.6 && !S.userT) to = dist + (want * 1.3 - dist) * FOLLOW.closer;
  if (to !== dist) {
    const s = 1 + ((to - dist) / dist) * k;
    cam.x = target.x + vx * s;
    cam.y = target.y + vy * s;
    cam.z = target.z + vz * s;
  }
  S.dist = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
  return { centre: c, spread, want };
}
