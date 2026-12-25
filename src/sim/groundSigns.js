import RULES from '../files/rules/tracking.json' with { type: 'json' };
import { grassUnder } from './trails.js';
import { mudAt } from './mud.js';
import { weatherWind } from './wind.js';

/**
 * The small signs of someone's way a tracker reads (FEAT-338, WP-TRACK2; the tracking core's sources bent, leaves and
 * splash: sim/tracking.js). Every number is in src/files/rules/tracking.json.
 *
 *   bent    grass bent the way he went, where it stands tall (bent.tall voxels of blades and more): one every
 *           bent.every m, springing back over bent.life s. Drawn by the trodden grass the same steps lay (sim/trails.js,
 *           render/grassFur.js uTrail).
 *   leaves  leaves on the ground kicked over and aside where they lie (sim/foliage.js litter: its piles): one every
 *           leaves.every m; the leaves by his foot pushed along his way and turned (render/litter.js draws them as they
 *           lie: the disturbance is seen).
 *   splash  mud thrown up by a hurrying step (sim/mud.js, the mud at his feet): one every splash.every m, to the side
 *           of his step, with a mud-coloured splat on the ground (w.decals kind 'mud' with its tone: render/blood.js).
 *
 * w.groundSigns: [{ kind, p, t, dir (the way he went, rad: atan2(dx, dz)), who, w0 (the rain and wind fallen
 * before it: w.signWash) }], the last groundSigns.keep. The rain (and, for the leaves, a strong wind) wears them faster:
 * stepGroundSigns adds what has fallen to w.signWash ({ rain, wind } seconds × their strength); a sign's age is its
 * own plus that since it was laid × its kind's rain (and wind) factor.
 */
export const GROUND_SIGN_KINDS = ['bent', 'leaves', 'splash'];

/** Every step: the rain and the wind on the signs (what has fallen since each was laid: w.signWash). */
export function stepGroundSigns(sim, dt) {
  const w = sim.world;
  if (!w.groundSigns?.length) return;
  const W = (w.signWash ??= { rain: 0, wind: 0 });
  const rain = Math.max(0, Math.min(1, sim.weather?.rain ?? 0));
  if (rain > 0) W.rain += rain * dt;
  const v = weatherWind(sim.weather);
  const U = Math.hypot(v[0], v[2]);
  if (U > RULES.leaves.wind) W.wind += dt;
}

/** What is left of a sign now (0..1): its age, plus the rain (and wind) fallen on it since × its kind's factor, over its life. */
export function groundSignStrength(w, s, now = w.time ?? 0) {
  const R = RULES[s.kind];
  if (!R) return 0;
  const W = w.signWash ?? { rain: 0, wind: 0 };
  const w0 = s.w0 ?? { rain: 0, wind: 0 };
  const age = now - s.t + (W.rain - w0.rain) * (R.rain ?? 0) + (s.kind === 'leaves' ? (W.wind - w0.wind) : 0);
  return Math.max(0, 1 - age / R.life);
}

function put(w, kind, p, dir, who) {
  const L = (w.groundSigns ??= []);
  const W = w.signWash ?? { rain: 0, wind: 0 };
  const s = { kind, p, t: w.time ?? 0, dir, who: who ?? null, w0: { rain: W.rain, wind: W.wind } };
  L.push(s);
  if (L.length > RULES.groundSigns.keep) L.splice(0, L.length - RULES.groundSigns.keep);
  return s;
}

/** The leaves lying in p's column (sim/foliage.js litter's piles), or what a scene says (w.leavesAt(x, z)). */
export function leavesAt(w, p) {
  if (w.leavesAt) return w.leavesAt(p[0], p[2]) ?? 0;
  const P = w.litter?.pile;
  if (!P || !w.nx) return 0;
  const cx = Math.floor(p[0] / w.h), cz = Math.floor(p[2] / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return 0;
  return P[cx + w.nx * cz];
}

/** The tall grass at p (voxels of blades), or a scene's (w.grassAt(x, z)). */
const tallAt = (w, p) => (w.grassAt ? w.grassAt(p[0], p[2]) ?? 0 : w.mat ? grassUnder(w, p) : 0);

/**
 * A walker (st: his own running state, kept between steps) having gone dist m along dir (rad) to p (his feet) at speed
 * m/s: the signs his way leaves. who: him (a man, or 'player'). Returns the signs laid this step.
 */
export function laySigns(w, st, p, dir, dist, speed, who) {
  const out = [];
  if (!(dist > 0) || !st) return out;
  const B = RULES.bent, L = RULES.leaves, S = RULES.splash;
  // bent grass: in grass that stands tall
  st.bent = (st.bent ?? 0) + dist;
  if (st.bent >= B.every) {
    st.bent = 0;
    if (tallAt(w, p) >= B.tall) out.push(put(w, 'bent', [p[0], p[1], p[2]], dir, who));
  }
  // leaves: where they lie, kicked over
  st.leaves = (st.leaves ?? 0) + dist;
  if (st.leaves >= L.every) {
    st.leaves = 0;
    if (leavesAt(w, p) >= L.pile) {
      out.push(put(w, 'leaves', [p[0], p[1], p[2]], dir, who));
      kickLeaves(w, p, dir);
    }
  }
  // mud splashes: a hurrying step in the mud
  st.splash = (st.splash ?? 0) + dist;
  if (st.splash >= S.every) {
    st.splash = 0;
    const m = w.mudAt ? w.mudAt(p[0], p[2]) ?? 0 : w.mud ? mudAt(w, p[0], p[2]) : 0;
    if (m >= S.mud && speed >= S.speed) {
      st.side = -(st.side ?? 1);
      const q = [p[0] + Math.cos(dir) * S.side * st.side, p[1], p[2] - Math.sin(dir) * S.side * st.side];
      out.push(put(w, 'splash', q, dir, who));
      if (w.decals) {
        w.decals.push({ p: [q[0], q[1] + 0.005, q[2]], n: [0, 1, 0], r: S.r, kind: 'mud', t: w.time ?? 0, seed: ((q[0] * 7.31 + q[2] * 3.17) % 1 + 1) % 1, tone: S.tone.slice() });
        if (w.decals.length > 900) w.decals.splice(0, w.decals.length - 900);
        w.decalVersion = (w.decalVersion ?? 0) + 1;
      }
    }
  }
  return out;
}

/** The leaves by a foot at p pushed along the way (dir) and turned over: the disturbance drawn as they lie (render/litter.js). */
function kickLeaves(w, p, dir) {
  const G = w.litter?.ground;
  if (!G?.length) return;
  const L = RULES.leaves;
  const sx = Math.sin(dir) * L.push, sz = Math.cos(dir) * L.push;
  let n = 0;
  for (const q of G) {
    if (Math.abs(q.p[0] - p[0]) > L.kick || Math.abs(q.p[2] - p[2]) > L.kick) continue;
    q.p[0] += sx;
    q.p[2] += sz;
    q.ph = (q.ph ?? 0) + 1.7; // (turned: its lie and its spin about the up axis)
    q.kicked = w.time ?? 0;
    if (++n >= L.kickMax) break;
  }
}
