import { airAt } from './airAt.js';
import { F_LIQUID } from './world.js';
import { timeOf } from './clock.js';

/**
 * Spider webs (library/models/spiderWeb.json) in the world: where they hang from, the dew on them, what
 * the air does to them, heat and people passing through.
 *
 * `world.webs`: { p (hub), n (normal of its plane), kind, radius, radials, turns, dewMode, dew,
 * seed } from the models, and here:
 *  - `anchors`: where its frame threads meet something solid, found once by casting rays in its
 *    plane from the hub against the voxels (`anchorWeb`): [{ a (angle in the plane), r (m), p }].
 *    `ok`: three or more, round more than half of it (else there is nothing to hang it from).
 *  - `air`: the air at the hub ([vx, vy, vz], sim/airAt.js), followed over a second.
 *  - `dew` 0..1: in damp air (fog, rain, a dewy night or morning) it beads up, in dry warm air
 *    it dries (`dewMode` 'weather'; else fixed: none, light, heavy).
 *  - `burnt`, `torn`: gone in hot gas (> 120 °C), torn by someone walking into it (`tearWebs`).
 *
 * Its sway (`stepWebSway`, run by the renderer every frame): the hub is a damped oscillator
 * pushed by the air (mostly what blows through its plane), its natural frequency lower the more
 * dew it carries; the strands follow it, the more the further from where they are anchored.
 */

const RAY_DIRS = 16;
const BURN_T = 120; // °C

/** Two unit vectors in the web's plane (u horizontal where it can be). */
export function webBasis(n) {
  let u = [n[2], 0, -n[0]];
  let l = Math.hypot(u[0], u[2]);
  if (l < 1e-3) {
    u = [1, 0, 0];
    l = 1;
  }
  u = [u[0] / l, 0, u[2] / l];
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return { u, v };
}

/** Is the voxel at p solid (not air, not water)? Outside the grid: no. */
function solidAt(w, p) {
  const x = Math.floor(p[0] / w.h);
  const y = Math.floor(p[1] / w.h);
  const z = Math.floor(p[2] / w.h);
  if (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) return false;
  const i = w.idx(x, y, z);
  return w.mat[i] !== 0 && !(w.flags[i] & F_LIQUID);
}

/** Find where the web is anchored (rays in its plane from the hub). */
export function anchorWeb(w, web) {
  const { u, v } = webBasis(web.n);
  web.basis = { u, v };
  const reach = web.radius * 2.4;
  const step = Math.min(w.h * 0.5, web.radius * 0.1);
  const anchors = [];
  if (solidAt(w, web.p)) {
    web.anchors = anchors;
    web.ok = false;
    return web;
  }
  for (let k = 0; k < RAY_DIRS; k++) {
    const a = (k / RAY_DIRS) * Math.PI * 2;
    const dx = Math.cos(a) * u[0] + Math.sin(a) * v[0];
    const dy = Math.cos(a) * u[1] + Math.sin(a) * v[1];
    const dz = Math.cos(a) * u[2] + Math.sin(a) * v[2];
    for (let s = step; s <= reach; s += step) {
      const q = [web.p[0] + dx * s, web.p[1] + dy * s, web.p[2] + dz * s];
      if (solidAt(w, q)) {
        const r = Math.max(step, s - step * 0.5);
        anchors.push({ a, r, p: [web.p[0] + dx * r, web.p[1] + dy * r, web.p[2] + dz * r] });
        break;
      }
    }
  }
  web.anchors = anchors;
  // hung all round, or at least from above and both sides: no gap between anchors wider than ~200°
  let gap = Math.PI * 2;
  if (anchors.length >= 2) {
    gap = 0;
    for (let k = 0; k < anchors.length; k++) {
      const a0 = anchors[k].a;
      const a1 = k + 1 < anchors.length ? anchors[k + 1].a : anchors[0].a + Math.PI * 2;
      gap = Math.max(gap, a1 - a0);
    }
  }
  web.ok = anchors.length >= 3 && gap <= Math.PI * 1.12;
  return web;
}

const tmp = {};

/** Once per heat step: the air at each web, its dew, heat. `D`: the derived weather. */
export function stepWebs(sim, dt, D) {
  const w = sim.world;
  if (!w.webs?.length) return;
  const k = 1 - Math.exp(-dt / 1.0);
  for (const web of w.webs) {
    if (!web.anchors) anchorWeb(w, web);
    // (a torn one's strands still drift in the air: render/webs.js draws them a while)
    if (!web.ok || web.burnt) continue;
    const q = airAt(w, web.p, tmp);
    const air = (web.air ??= [0, 0, 0]);
    air[0] += (q.vx - air[0]) * k;
    air[1] += (q.vy - air[1]) * k;
    air[2] += (q.vz - air[2]) * k;
    if (q.T > BURN_T) {
      web.burnt = true;
      w.events.push({ type: 'webGone', pos: web.p.slice(), time: w.time, cause: 'heat' });
      continue;
    }
    if (web.dewMode === 'weather') {
      const target = dewTarget(sim, D, q.T);
      web.dew = web.dew == null ? target : web.dew + (target - web.dew) * (1 - Math.exp(-dt / 400));
    }
  }
}

/** How much dew a web holds in this weather: fog, rain, damp air near its dew point; dry and warm none. */
export function dewTarget(sim, D, T) {
  const W = sim.weather ?? {};
  let d = Math.max(0, Math.min(1, ((D?.rh ?? W.humidity ?? 0.5) - 0.78) / 0.17));
  d = Math.max(d, Math.min(1, (W.fog ?? 0) * 1.5), (W.rain ?? 0) > 0.2 ? 0.8 : 0);
  // early morning, the air cool: dew (the sky's clock, if it has one)
  const hour = timeOf(W).hour;
  if (hour >= 4 && hour <= 9 && (D?.rh ?? 0.5) > 0.6) d = Math.max(d, 0.6);
  if (T > 28) d *= Math.max(0, 1 - (T - 28) / 10);
  if (T < 0) d = Math.min(d, 0.3); // (frost: rime, not drops)
  return d;
}

/** The web's natural frequency (Hz): small webs are stiffer, dew weighs them down. */
export function webFrequency(web) {
  return (3.2 * Math.sqrt(0.25 / Math.max(0.05, web.radius))) / Math.sqrt(1 + 2.5 * (web.dew ?? 0));
}

/**
 * The hub's sway, one frame on (`dt` s, the air `web.air`): a damped oscillator pushed by the
 * air through its plane (and a little along it), with a flutter of its own. `web.sway` = [x, y,
 * z] (m, from where it hangs) and its velocity; capped at a third of its radius (the threads
 * stretch only so far). Returns the sway.
 */
export function stepWebSway(web, dt, t = 0) {
  const s = (web.sway ??= [0, 0, 0]);
  const sv = (web.swayV ??= [0, 0, 0]);
  const air = web.air ?? [0, 0, 0];
  const n = web.n;
  const om = 2 * Math.PI * webFrequency(web);
  const om2 = om * om;
  const zeta = 0.12;
  // the push: ~3 cm at 1 m/s through a 25 cm web, the same for any dew (more mass, as much more drag from the drops)
  const gamma = om2 * 0.03 * (web.radius / 0.25) * (web.torn ? 3 : 1);
  const un = air[0] * n[0] + air[1] * n[1] + air[2] * n[2];
  const speed = Math.hypot(air[0], air[1], air[2]);
  // flutter: eddies off the threads, growing with the speed
  const fl = speed * 0.35 * Math.sin(t * 11.3 + web.seed * 1.7) * Math.sin(t * 4.1 + web.seed);
  const f = [0, 0, 0];
  for (let i = 0; i < 3; i++) f[i] = (un + fl) * n[i] + 0.15 * (air[i] - un * n[i]);
  // the dew's weight sags it a little; a torn one hangs from what holds it, loose, and swings further
  const sag = -0.08 * web.radius * (web.dew ?? 0) - (web.torn ? 0.25 * web.radius : 0);
  const cap = web.radius / (web.torn ? 1.2 : 3);
  const h = 1 / 240;
  for (let left = dt; left > 1e-9; left -= h) {
    const d = Math.min(h, left);
    for (let i = 0; i < 3; i++) {
      const rest = i === 1 ? sag : 0;
      const a = -om2 * (s[i] - rest) - 2 * zeta * om * sv[i] + gamma * f[i];
      sv[i] += a * d;
      s[i] += sv[i] * d;
    }
    const m = Math.hypot(s[0], s[1], s[2]);
    if (m > cap) {
      for (let i = 0; i < 3; i++) {
        s[i] *= cap / m;
        sv[i] *= 0.5;
      }
    }
  }
  return s;
}

/**
 * Someone walking into webs: those whose hub is within reach of a body (a vertical segment
 * through `p`, ±`half` m, of radius `r`) tear: the half on the far side broken off, the strands
 * left on its anchors hang and drift in the air (stepWebSway: sagging, swinging further) until
 * they settle (render/webs.js draws them a while). Returns how many.
 */
export function tearWebs(w, p, r = 0.3, half = 0.9) {
  let n = 0;
  for (const web of w.webs ?? []) {
    if (!web.ok || web.torn || web.burnt) continue;
    const dy = Math.max(0, Math.abs(web.p[1] - p[1]) - half);
    const d = Math.hypot(web.p[0] - p[0], dy, web.p[2] - p[2]);
    if (d < r + web.radius * 0.6) {
      web.torn = true;
      // (when, and which way it was pushed: the half on that side broken off, the rest hanging and drifting: render/webs.js)
      web.tornAt = w.time ?? 0;
      const tx = web.p[0] - p[0], tz = web.p[2] - p[2], tl = Math.hypot(tx, tz) || 1;
      web.tornDir = [tx / tl, 0, tz / tl];
      w.events.push({ type: 'webGone', pos: web.p.slice(), time: w.time ?? 0, cause: 'torn' });
      n++;
    }
  }
  return n;
}
