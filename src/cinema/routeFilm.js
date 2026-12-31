import { newSequence, newClip } from './timeline.js';

/**
 * "Film this route" (PLAN3 T): the cameras and the movie for a vehicle driving its drawn route
 * (sim/cars.js lap). A tracking camera follows it all the way (behind and above it, easing round
 * the bends: library/models/camera.json 'follow', its lag), and cut-away cameras stand by the route at its
 * shots (the waypoints driven through drifting, else every few): while the vehicle passes one, the
 * picture is that one's, looking at it (cinema/aim.js pickCutAway), then back to the tracking shot.
 * One sequence on the place's movie: the tracking camera for two laps.
 *
 * points: the route's waypoints in the world [{ x, z, speed (m/s), drift }], id: the vehicle as a
 * film subject (cinema/rig.js 'car:<label>:<n>'), name: what to call the cameras, y: the ground's
 * height there (m over the world's floor). Returns { cameras: [scene objects], sequence, lapTime }.
 */
export function routeFilm(points, id, name = 'Car', { groundY = () => 0, shotEvery = 3, maxShots = 6, side = 7 } = {}) {
  const P = points.filter((q) => Number.isFinite(q.x) && Number.isFinite(q.z));
  if (P.length < 2) return null;
  // how long a lap takes: each leg at its speed (and a little for the corners)
  let lapTime = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    lapTime += Math.hypot(b.x - a.x, b.z - a.z) / Math.max(2, (b.speed ?? 10) * 0.85);
  }
  // the shots: where it drifts, and every few waypoints
  const shots = [...new Set([...P.map((q, i) => (q.drift ? i : -1)), ...P.map((q, i) => (i % shotEvery === 1 ? i : -1))])].filter((i) => i >= 0).sort((a, b) => a - b).slice(0, maxShots);
  // the middle of the route: a cut-away stands on the outside of the bend, looking in at it
  const cx = P.reduce((s, q) => s + q.x, 0) / P.length, cz = P.reduce((s, q) => s + q.z, 0) / P.length;
  const cut = shots.map((i, k) => {
    const q = P[i];
    const ox = q.x - cx, oz = q.z - cz, L = Math.hypot(ox, oz) || 1;
    const x = +(q.x + (ox / L) * side).toFixed(2), z = +(q.z + (oz / L) * side).toFixed(2);
    return {
      type: 'camera',
      x,
      z,
      y: +(groundY(x, z) + (k % 2 ? 0.6 : 1.4)).toFixed(2), // (low, then at eye height: a mix)
      lookAt: id,
      params: { name: `${name} cut ${k + 1}`, look: 'subject', lens: '50 mm', focal: k % 2 ? 35 : 50, lookLag: 0.1, focusMode: 'subject' },
    };
  });
  const track = {
    type: 'camera',
    x: +(P[0].x - 8).toFixed(2),
    z: +P[0].z.toFixed(2),
    y: +(groundY(P[0].x, P[0].z) + 3).toFixed(2),
    follow: id,
    lookAt: id,
    params: { name: `${name} tracking`, move: 'follow', look: 'subject', radius: 9, height: 3, lag: 0.6, lookLag: 0.2, focal: 35, focusMode: 'subject', cutAways: cut.map((c) => c.params.name).join(', '), cutRadius: Math.max(10, side * 1.8) },
  };
  const sequence = newSequence(`${name}: the route`);
  sequence.clock = 'sim';
  sequence.clips = [newClip(track.params.name, 0, Math.ceil(2 * lapTime + 6))];
  return { cameras: [track, ...cut], sequence, lapTime };
}
