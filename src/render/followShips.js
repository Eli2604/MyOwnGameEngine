/**
 * "Follow the battle": the editor's orbit camera kept on the ships at sea (a scene's
 * `view: { follow: 'ships' }`, or window.fire.followShips(true)): each frame the orbit's target eased
 * to the middle of the ships afloat (and the kraken's back when it is up), the camera carried with it
 * by the same step (so the angle and the distance you chose with the mouse are kept), and backed off
 * along its line of sight when the ships draw apart, so all of them stay in the frame, and in again
 * (slowly) as they close, unless you have just zoomed or moved the camera yourself (o.state: kept
 * between frames; then your distance is kept, either way, for FOLLOW.userHold s). Off when you walk,
 * in a movie, or with no ships. src/main.js frame.
 *
 * Ships far apart (all of them framed from more than FOLLOW.apart m: the sea battle's opening, a mile
 * apart; two ships sailing on side by side hundreds of metres apart): not backed off till they are
 * specks (FEAT-47), but the ship nearest the view held near, FOLLOW.near m off behind her on the line
 * from the others, the others on the horizon ahead over her; in to both as they close (with
 * hysteresis, FOLLOW.hysteresis, so it does not flicker between the two).
 *
 *   followShips(cam, target, world, dt, o)  cam, target: { x, y, z } (three.js Vector3s), moved in place;
 *                                           returns { centre, spread, want, apart, focus } or null (nothing to follow)
 */
import RULES from '../files/rules/followShips.json' with { type: 'json' };

export const FOLLOW = RULES;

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
  const S = o.state ?? {};
  // (a fresh start, a new scene: main.js sets dist to null: nothing of the last one's kept)
  if (S.dist == null) (S.cam = null), (S.apart = false), (S.focus = null);
  const k = 1 - Math.exp(-(o.ease ?? FOLLOW.ease) * Math.max(0, dt));
  // (the camera moved or the wheel turned since the last frame, not by this: your view, for a while)
  const vx0 = cam.x - target.x, vy0 = cam.y - target.y, vz0 = cam.z - target.z;
  const dist0 = Math.hypot(vx0, vy0, vz0) || 1;
  if (S.dist != null && Math.abs(dist0 - S.dist) > S.dist * 0.01) S.userT = FOLLOW.userHold;
  if (S.cam && Math.hypot(cam.x - S.cam[0], cam.y - S.cam[1], cam.z - S.cam[2]) > Math.max(0.5, 0.01 * dist0)) S.userT = FOLLOW.userHold;
  S.userT = Math.max(0, (S.userT ?? 0) - dt);
  const fit = Math.max(o.min ?? FOLLOW.min, spread * (o.margin ?? FOLLOW.margin) * 2);
  // all of them in the frame, or the nearest held near (with hysteresis)
  const A = o.apart ?? FOLLOW.apart, hy = FOLLOW.hysteresis;
  S.apart = pts.length > 1 && (S.apart ? fit > A * (1 - hy) : fit > A * (1 + hy));
  let focus = null;
  let aim = [c[0], c[1] + FOLLOW.lift, c[2]];
  let want = fit;
  if (S.apart) {
    // (the one nearest the orbit's target, kept while it is still a point to follow)
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - target.x, pts[i][2] - target.z) * (i === S.focus ? 0.7 : 1);
      if (d < best) (best = d), (focus = i);
    }
    S.focus = focus;
    const f = pts[focus];
    aim = [f[0], f[1] + FOLLOW.lift, f[2]];
    want = o.near ?? FOLLOW.near;
  } else S.focus = null;
  // (eased: the orbit's target to its aim, the camera with it by the same step)
  const dx = (aim[0] - target.x) * k, dy = (aim[1] - target.y) * k, dz = (aim[2] - target.z) * k;
  target.x += dx;
  target.y += dy;
  target.z += dz;
  cam.x += dx;
  cam.y += dy;
  cam.z += dz;
  const vx = cam.x - target.x, vy = cam.y - target.y, vz = cam.z - target.z;
  const dist = Math.hypot(vx, vy, vz) || 1;
  if (S.userT) {
    // (yours: the angle and the distance kept, only carried with them)
  } else if (S.apart) {
    // behind her on the line from the others, raised, near: the others ahead over her
    const f = pts[focus];
    let ox = 0, oz = 0;
    for (let i = 0; i < pts.length; i++) if (i !== focus) (ox += pts[i][0] / (pts.length - 1)), (oz += pts[i][2] / (pts.length - 1));
    let ux = f[0] - ox, uz = f[2] - oz;
    const ul = Math.hypot(ux, uz);
    if (ul > 1e-6) (ux /= ul), (uz /= ul);
    else {
      const hl = Math.hypot(vx, vz) || 1;
      (ux = vx / hl), (uz = vz / hl);
    }
    const R = FOLLOW.rise, n = want / Math.hypot(1, R);
    const to = [target.x + ux * n, target.y + R * n, target.z + uz * n];
    cam.x += (to[0] - cam.x) * k;
    cam.y += (to[1] - cam.y) * k;
    cam.z += (to[2] - cam.z) * k;
  } else {
    // (far enough back to have them all in the frame; in again slowly)
    let to = dist;
    if (dist < want) to = want;
    else if (dist > want * 1.6) to = dist + (want * 1.3 - dist) * FOLLOW.closer;
    if (to !== dist) {
      const s = 1 + ((to - dist) / dist) * k;
      cam.x = target.x + vx * s;
      cam.y = target.y + vy * s;
      cam.z = target.z + vz * s;
    }
  }
  S.dist = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
  S.cam = [cam.x, cam.y, cam.z];
  return { centre: c, spread, want, apart: S.apart, focus };
}
