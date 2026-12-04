/**
 * A round you can see in flight, for the bullet cam (cinema/followCam.js): the shots are hitscans
 * (sim/wounds.js shoot), so to have something to follow the round is flown along its ballistic
 * path (sim/bulletFlight.js: drag, gravity, the wind) from the muzzle to where the hitscan would
 * end (probeShot: the first wall or man on its line, as shoot finds them), bent so it arrives
 * exactly there; when it arrives the shot is fired for real (shoot, the same muzzle, direction and
 * options), so the hit is the hitscan's. Seen slowed down (the walker's time scale), the man it
 * hits is hit when the round reaches him.
 *
 * w.camRounds = [{ id, weapon, p, v, pts ([x, y, z, t]), t, tof, end, from, dir, shot (shoot's options),
 *                  arrived, hit, lingerT }]
 */
import { flyRound } from './bulletFlight.js';
import { weatherWind } from './wind.js';
import { raySolid, hitZone, shoot } from './wounds.js';
import { idCounter } from './ids.js';

const NEXT = idCounter('camRound'); // (sim/ids.js: saved with a game)

/**
 * Where a shot from `from` along unit d would end (≤ range m): { t (m), p, enemy? } — the first man
 * (by his hit zones) or wall on the line, as sim/wounds.js shoot looks for them (without its effects).
 */
export function probeShot(sim, from, d, range = 80, o = {}) {
  const w = sim.world;
  const wall = w.size ? raySolid(w, from, d, range) : null;
  const maxT = wall ? wall.t : range;
  for (let t = 0.2; t < maxT; t += 0.05) {
    const p = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    for (const e of w.enemies ?? []) {
      if (e === o.shooter || e.dead || o.ignore?.(e)) continue;
      if (Math.abs(p[0] - e.p[0]) > 0.4 || Math.abs(p[2] - e.p[2]) > 0.4) continue;
      if (hitZone(e, p)) return { t, p, enemy: e };
    }
  }
  return { t: maxT, p: wall ? wall.p : [from[0] + d[0] * range, from[1] + d[1] * range, from[2] + d[2] * range], wall: !!wall };
}

/**
 * A visible round for a shot about to be fired: shoot(sim, from, dir, shot) is held back until it
 * arrives. o: { weapon, range, velK }. Returns the round (its id for the follow cam).
 */
export function spawnCamRound(sim, from, dir, shot = {}, o = {}) {
  const w = sim.world;
  const L = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / L, dir[1] / L, dir[2] / L];
  const weapon = shot.weapon ?? o.weapon ?? 'rifle';
  const range = shot.range ?? o.range ?? 80;
  const pr = probeShot(sim, from, d, range, { shooter: shot.shooter, ignore: shot.ignore });
  const F = flyRound(weapon, from, d, { range: Math.max(1, pr.t * Math.hypot(d[0], d[2])), velK: o.velK, wind: weatherWind(sim.weather), every: 2 });
  // bend the path so it ends where the hitscan ends (the curve kept: a share of the miss each step)
  const last = F.pts[F.pts.length - 1];
  const miss = [pr.p[0] - last[0], pr.p[1] - last[1], pr.p[2] - last[2]];
  const tof = Math.max(1e-3, F.tof);
  const pts = F.pts.map(([x, y, z, t]) => [x + (miss[0] * t) / tof, y + (miss[1] * t) / tof, z + (miss[2] * t) / tof, t]);
  const r = { id: ++NEXT.n, weapon, p: from.slice(), v: d.map((x) => x * 800), pts, t: 0, tof, end: pr.p.slice(), from: from.slice(), dir: d, shot, arrived: false, hit: null, lingerT: 0, born: w.time ?? 0 };
  (w.camRounds ??= []).push(r);
  if (w.camRounds.length > 8) w.camRounds.shift();
  return r;
}

/** The position and velocity along a round's path at its time t. */
function sample(r, t) {
  const P = r.pts;
  let i = 1;
  while (i < P.length - 1 && P[i][3] < t) i++;
  const a = P[i - 1], b = P[i];
  const u = b[3] > a[3] ? Math.max(0, Math.min(1, (t - a[3]) / (b[3] - a[3]))) : 1;
  const dtp = Math.max(1e-6, b[3] - a[3]);
  return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], v: [(b[0] - a[0]) / dtp, (b[1] - a[1]) / dtp, (b[2] - a[2]) / dtp] };
}

/**
 * The visible rounds moved on by dt (the world's time: slowed while the cam rides one). One that
 * arrives fires its shot (the hit: r.hit) and lingers a moment where it struck, then goes.
 */
export function stepCamRounds(sim, dt) {
  const w = sim.world;
  const R = w.camRounds;
  if (!R?.length) return;
  for (const r of R) {
    if (r.arrived) {
      r.lingerT += dt;
      continue;
    }
    r.t += dt;
    const s = sample(r, Math.min(r.t, r.tof));
    r.p = s.p;
    r.v = s.v;
    if (r.t >= r.tof) {
      r.arrived = true;
      r.p = r.end.slice();
      r.hit = shoot(sim, r.from, r.dir, r.shot) ?? { miss: true };
      r.hitT = w.time ?? 0;
      // (a soldier's round that hit you: as sim/simulation.js's host.fire would have it)
      if (r.hit.player && r.shot.shooter && !r.hit.dmgK) w.playerHits?.push({ zone: r.hit.zone, time: w.time, from: r.from.slice(), weapon: r.weapon });
    }
  }
  w.camRounds = R.filter((r) => !r.arrived || r.lingerT < 1.5);
}

/** A visible round by its id. */
export const camRoundById = (w, id) => (w.camRounds ?? []).find((r) => r.id === id) ?? null;
