/**
 * Things that stir the water and the air (world.stirrers, placed as objects: library/models/waterVortex.json,
 * library/models/windHose.json, library/models/windJet.json):
 *
 *  - a whirlpool (kind 'vortex'): a current going round (a Lamb-Oseen vortex: solid-body rotation
 *    in its core, falling off as 1/r outside it) and in towards the middle, with a funnel dipping
 *    into the surface. It carries round and draws in what floats: loose things, a swimmer.
 *  - a wind hose / tornado (kind 'hose'): the same rotation in the air, with an updraft in its core
 *    and inflow along the ground, travelling over the scene. It goes into the air model
 *    (sim/air.js stirAir): smoke, flames and hot gas follow it (a fire whirl over a fire), and it
 *    lifts and whirls light loose things and debris.
 *  - a wind jet (kind 'jet', a fan or a blower): a cone of moving air from a nozzle, spreading and
 *    slowing as it goes.
 *
 * All of it is a function of the world's time and the stirrers' settings: deterministic.
 */
import { MAT } from './materials.js';
import { riverCurrent, onSill } from './river.js';
import { groundAt } from './ground.js';
import { voxelFlowAt } from './voxelFlow.js';
import RULES from '../files/rules/waterPaths.json' with { type: 'json' };

const TAU = Math.PI * 2;
const LO = 1.256; // Lamb-Oseen: the peak of (1 - e^(-a x²)) / x is at x = 1 for this a
const PEAK = 1 / 0.7153; // ... and its value there

/** Speed going round (m/s) at r from the axis of a vortex with core radius rc and peak speed U (at rc). */
export function swirlSpeed(r, rc, U) {
  if (r <= 1e-6 || rc <= 0) return 0;
  const x = r / rc;
  return U * PEAK * ((1 - Math.exp(-LO * x * x)) / x);
}

/** How far out (m) a stirrer acts at all. */
export function reachOf(s) {
  if (s.kind === 'vortex') return s.radius * 2;
  if (s.kind === 'hose') return s.radius * 6;
  if (s.kind === 'jet') return s.range;
  return 0;
}

const tri = (x, lo, hi) => {
  // a triangle wave: x bounced back and forth between lo and hi
  const L = hi - lo;
  if (L <= 0) return (lo + hi) / 2;
  const m = (((x - lo) % (2 * L)) + 2 * L) % (2 * L);
  return lo + (m < L ? m : 2 * L - m);
};

/** Where a wind hose is at time t (it travels, turning back at the edges of the scene). */
export function hoseCentre(s, t, size) {
  if (!(s.travel > 0)) return s.p0;
  const a = ((s.heading ?? 0) * Math.PI) / 180;
  const m = Math.min(s.radius * 1.5, size[0] / 4, size[2] / 4);
  return [tri(s.p0[0] + Math.cos(a) * s.travel * t, m, size[0] - m), s.p0[1], tri(s.p0[2] + Math.sin(a) * s.travel * t, m, size[2] - m)];
}

/**
 * The surface current of a whirlpool at (x, z): [vx, vz] (m/s), going round (dir: +1
 * anticlockwise seen from above, -1 clockwise) and in, gone beyond twice its radius.
 */
export function vortexCurrent(s, x, z, out = [0, 0]) {
  const dx = x - s.p[0];
  const dz = z - s.p[2];
  const r = Math.hypot(dx, dz);
  const R = s.radius;
  out[0] = out[1] = 0;
  if (r >= 2 * R || r < 1e-6) return out;
  const rc = R * 0.35;
  const fade = r < R ? 1 : 1 - smooth((r - R) / R);
  const vt = swirlSpeed(r, rc, s.strength) * fade;
  const vr = -(s.inflow ?? 0.3) * vt; // drawn in
  const ux = dx / r;
  const uz = dz / r;
  // (+1: anticlockwise seen from above, y up: x → -z)
  const d = s.dir ?? 1;
  out[0] = ux * vr + uz * vt * d;
  out[1] = uz * vr - ux * vt * d;
  return out;
}

/** How far the water's surface dips into the funnel at r from the middle (m, ≥ 0). */
export function funnelDepth(s, r) {
  const R = s.radius;
  if (r >= R) return 0;
  const rc = R * 0.25;
  const x = r / rc;
  return (s.depth / (1 + x * x)) * (1 - smooth((r - 0.55 * R) / (0.45 * R)));
}

const smooth = (t) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

/**
 * The air's velocity from a wind hose at p: [vx, vy, vz] added into out. Rotation round its
 * axis, inflow near the ground, an updraft in its core up to its height (spreading out above).
 */
export function hoseWind(s, c, p, out) {
  const dx = p[0] - c[0];
  const dz = p[2] - c[2];
  const r = Math.hypot(dx, dz);
  const rc = s.radius;
  if (r > rc * 6) return out;
  const y = p[1] - c[1];
  const H = s.height;
  if (y < -0.5 || y > H * 1.6) return out;
  // above its top the funnel spreads and the wind dies away
  const top = y <= H ? 1 : Math.exp(-(y - H) / (0.25 * H));
  // the funnel is narrow at the ground, wider aloft
  const rcy = rc * (0.7 + 0.6 * Math.min(1, Math.max(0, y / H)));
  const vt = swirlSpeed(r, rcy, s.spin) * top * (1 - smooth((r - 4 * rc) / (2 * rc)));
  const low = Math.max(0, 1 - y / (0.25 * H)); // the inflow layer along the ground
  const vr = -vt * (0.15 + 0.45 * low) + (y > H ? vt * 0.3 : 0);
  SPIN.vt = 0;
  if (r > 1e-6) {
    const ux = dx / r;
    const uz = dz / r;
    const d = s.dir ?? 1;
    SPIN.vt = vt * d;
    SPIN.r = r;
    out[0] += ux * vr + uz * vt * d;
    out[2] += uz * vr - ux * vt * d;
  }
  // the updraft: strongest in the core, a little near the ground already
  out[1] += s.updraft * Math.exp(-((r / rcy) ** 2)) * top * Math.min(1, 0.35 + y / (0.15 * H));
  return out;
}

// (the last hoseWind's speed going round, signed, and its radius: for stirAir's departure points)
const SPIN = { vt: 0, r: 0 };

/** The air's velocity from a wind jet (a fan, a blower) at p, added into out. */
export function jetWind(s, p, out) {
  const rx = p[0] - s.p[0];
  const ry = p[1] - s.p[1];
  const rz = p[2] - s.p[2];
  const d = s.dir;
  const x = rx * d[0] + ry * d[1] + rz * d[2];
  if (x < -s.nozzle || x > s.range) return out;
  const px = rx - d[0] * x;
  const py = ry - d[1] * x;
  const pz = rz - d[2] * x;
  const rho = Math.hypot(px, py, pz);
  const w = s.nozzle + Math.max(0, x) * Math.tan((s.spread * Math.PI) / 180);
  if (rho > w * 2.5) return out;
  // its momentum spread over a widening cone: slower further out (∝ 1/width)
  const u = s.speed * (s.nozzle / w) * Math.exp(-((rho / w) ** 2)) * (1 - smooth((x - 0.75 * s.range) / (0.25 * s.range)));
  out[0] += d[0] * u;
  out[1] += d[1] * u;
  out[2] += d[2] * u;
  return out;
}

/** The air's velocity from all the wind hoses and jets at p (m/s), into out. */
export function airStirAt(w, p, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  for (const s of w.stirrers ?? []) {
    if (s.kind === 'hose') hoseWind(s, s.p, p, out);
    else if (s.kind === 'jet') jetWind(s, p, out);
  }
  return out;
}

/**
 * The surface current at (x, z): [vx, vz] (m/s): the rivers' (sim/river.js), the whirlpools', and the
 * water running over the ground (the rain's and a flood's sheet, sim/runoff.js: its own discharge over
 * its depth, the shallow-water flow's momentum; PLAN3 FL, sim/waterForce.js), the voxel water's own flow (sim/voxelFlow.js,
 * FEAT-26). The one current every
 * floating, wading or dragged thing reads.
 */
export function waterStirAt(w, x, z, out = [0, 0]) {
  out[0] = out[1] = 0;
  if (w.rivers?.length) riverCurrent(w, x, z, out);
  // (the voxel water's own flow: a breach's flood, a pond running out, FEAT-26: sim/voxelFlow.js)
  if (w.voxelFlow?.awake) voxelFlowAt(w, x, z, out);
  const P = w.puddles;
  if (P?.vx && P.total > 0) {
    const cx = Math.floor(x / P.h), cz = Math.floor(z / P.h);
    if (cx >= 0 && cz >= 0 && cx < P.nx && cz < P.nz) {
      const c = cx + P.nx * cz;
      const d = P.depth[c];
      if (d > 0.004) {
        // (no faster than twice the shallow water's wave speed: a film's last millimetres are not a jet)
        const u = P.vx[c], v = P.vz[c], s = Math.hypot(u, v), cap = 2 * Math.sqrt(9.81 * d);
        const k = s > cap ? cap / s : 1;
        out[0] += u * k;
        out[1] += v * k;
      }
    }
  }
  const t = [0, 0];
  for (const s of w.stirrers ?? []) {
    if (s.kind !== 'vortex') continue;
    vortexCurrent(s, x, z, t);
    out[0] += t[0];
    out[1] += t[1];
  }
  // (the swirl where something big went down: sim/seaDisplace.js, FEAT-265; no funnel drawn)
  for (const s of w.seaSwirls ?? []) {
    vortexCurrent(s, x, z, t);
    out[0] += t[0];
    out[1] += t[1];
  }
  return out;
}

/**
 * The height of the water's surface at (x, z) looked for down from `from` (under a tree's crown or
 * a bridge over it, the water below; from under its top, its top): sim/ground.js groundAt's water
 * (a column of water, the sea over a bed lower than it, past the edge the open sea; a vehicle's or
 * a boat's hull in it seen through); null: none (dry land is not the sea's level).
 */
export function waterSurfaceAt(w, x, z, from = Infinity) {
  SURF.from = from;
  const g = groundAt(w, x, z, SURF);
  return g && (g.kind === 'water' || g.kind === 'sea') ? g.y : null;
}
const SURF = { from: Infinity, liquid: true, ice: false, bodies: false };

/**
 * Add the wind hoses' and jets' air into the air grid's velocities (sim/air.js, after its own
 * wind and buoyancy): only over the open part of each cell.
 */
export function stirAir(w, dt = 0) {
  const list = w.stirrers;
  if (!list?.length) return;
  const { anx, any, anz, ah, vx, vy, vz, occ } = w;
  // where the air goes round a hose, the air model's departure points follow the circle (a
  // straight line back from a cell would cut the corner, and the smoke would drift out of it)
  if (!w.stirM || w.stirM.length !== w.NA) {
    w.stirM = new Uint8Array(w.NA);
    w.stirD = new Float32Array(w.NA * 3);
    w.stirList = [];
  }
  const M = w.stirM;
  const SD = w.stirD;
  for (const a of w.stirList) M[a] = 0;
  w.stirList.length = 0;
  const p = [0, 0, 0];
  const v = [0, 0, 0];
  const awake = w.airAwake;
  for (const s of list) {
    if (s.kind === 'vortex') continue;
    const c = s.p;
    const R = reachOf(s);
    const yTop = s.kind === 'hose' ? c[1] + s.height * 1.6 : c[1] + R;
    const yBot = s.kind === 'hose' ? 0 : c[1] - R;
    const x0 = Math.max(0, Math.floor((c[0] - R) / ah));
    const x1 = Math.min(anx - 1, Math.ceil((c[0] + R) / ah));
    const y0 = Math.max(0, Math.floor(yBot / ah));
    const y1 = Math.min(any - 1, Math.ceil(yTop / ah));
    const z0 = Math.max(0, Math.floor((c[2] - R) / ah));
    const z1 = Math.min(anz - 1, Math.ceil((c[2] + R) / ah));
    for (let az = z0; az <= z1; az++)
      for (let ay = y0; ay <= y1; ay++)
        for (let ax = x0; ax <= x1; ax++) {
          const a = ax + anx * (ay + any * az);
          const open = 1 - occ[a];
          if (open <= 0.05) continue;
          p[0] = (ax + 0.5) * ah;
          p[1] = (ay + 0.5) * ah;
          p[2] = (az + 0.5) * ah;
          v[0] = v[1] = v[2] = 0;
          SPIN.vt = 0;
          if (s.kind === 'hose') hoseWind(s, c, p, v);
          else jetWind(s, p, v);
          if (v[0] === 0 && v[1] === 0 && v[2] === 0) continue;
          if (awake) awake[a] = 1;
          vx[a] += v[0] * open;
          vy[a] += (ay === 0 && v[1] < 0 ? 0 : v[1]) * open;
          vz[a] += v[2] * open;
          if (dt > 0 && SPIN.vt !== 0 && !M[a]) {
            // the part going round: rotated back along the circle; the rest: straight back
            const vt = SPIN.vt * open;
            const r = SPIN.r;
            const dx = p[0] - c[0];
            const dz = p[2] - c[2];
            const tx = (dz / r) * vt;
            const tz = (-dx / r) * vt;
            const ph = (vt * dt) / r;
            const co = Math.cos(ph);
            const si = Math.sin(ph);
            SD[a * 3] = dx - (dx * co - dz * si) + (vx[a] - tx) * dt;
            SD[a * 3 + 1] = vy[a] * dt;
            SD[a * 3 + 2] = dz - (dx * si + dz * co) + (vz[a] - tz) * dt;
            M[a] = 1;
            w.stirList.push(a);
          }
        }
  }
}

const TUMBLE = 0.4; // lift of a tumbling thing, against its drag
const MU = 0.5; // its friction on the ground

/** Is this loose thing light and buoyant enough to float? (a gas cylinder sinks) */
const floats = (o) => o.kind !== 'cylinder' && !o.burst;

/**
 * One step of what the stirrers do to things: the hoses travel; loose things in a hose's wind
 * are lifted and whirled (by the drag of the air on them, against their weight), loose things
 * floating in a whirlpool are carried round and drawn in, down into its funnel.
 */
export function stepStirrers(sim, dt) {
  const w = sim.world;
  const list = w.stirrers ?? [];
  if ((!list.length && !w.rivers?.length) || !(dt > 0)) return;
  for (const s of list) if (s.kind === 'hose') s.p = hoseCentre(s, w.time, w.size);
  const u = [0, 0, 0];
  const cur = [0, 0];
  // (what the stream carries this step: they knock against each other after, knockLoose)
  const wet = [];
  for (const o of w.loose ?? []) {
    if (o.held || o.gone || (o.flying && !o.whirled)) continue;
    // the air: drag ½ρ·Cd·A·|u-v|·(u-v) against its weight
    airStirAt(w, o.p, u);
    const ground = groundUnder(w, o);
    const water = waterSurfaceAt(w, o.p[0], o.p[2], o.p[1] + o.half);
    const afloat = water != null && floats(o) && water > ground && o.p[1] - o.half <= water + 0.05 && !o.whirled;
    const inWater = water != null && water > ground + 0.01 && o.p[1] - o.half <= water + 0.05 && !o.whirled;
    const A = Math.PI * o.r * Math.max(o.r, o.half) * 1.2;
    const m = o.mass ?? 50;
    const k = (0.5 * 1.2 * 1.0 * A) / m;
    const rel = [u[0] - o.v[0], u[1] - o.v[1], u[2] - o.v[2]];
    const sp = Math.hypot(...rel);
    // (lifted by the updraft, and by the lift of a thing tumbling in a fast wind)
    const lift = k * sp * rel[1] + TUMBLE * k * (u[0] * u[0] + u[2] * u[2]);
    const airborne = o.whirled || (Math.hypot(u[0], u[1], u[2]) > 1 && lift > 9.81 * 0.9);
    if (airborne) {
      o.whirled = true;
      o.flying = true;
      const n = Math.max(1, Math.ceil(dt / 0.02));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        airStirAt(w, o.p, u);
        const rx = u[0] - o.v[0];
        const ry = u[1] - o.v[1];
        const rz = u[2] - o.v[2];
        const q = Math.hypot(rx, ry, rz);
        o.v[0] += k * q * rx * h;
        o.v[1] += (k * q * ry + TUMBLE * k * (u[0] * u[0] + u[2] * u[2]) - 9.81) * h;
        o.v[2] += k * q * rz * h;
        for (let c = 0; c < 3; c++) o.p[c] += o.v[c] * h;
        o.rot[0] += o.v[2] * h * 0.8;
        o.rot[1] += 2.5 * h;
        o.rot[2] -= o.v[0] * h * 0.8;
      }
      // out of the scene: gone; back on the ground (or the water): it lands
      if (o.p[0] < 0 || o.p[2] < 0 || o.p[0] > w.size[0] || o.p[2] > w.size[2]) o.gone = true;
      const g = Math.max(groundUnder(w, o), water != null && floats(o) ? water : -Infinity);
      if (o.p[1] - o.half <= g && o.v[1] <= 0) {
        o.p[1] = g + o.half;
        o.v[0] = o.v[1] = o.v[2] = 0;
        // (still in a strong wind: up it goes again next step)
        o.whirled = false;
        o.flying = false;
      }
      continue;
    }
    // in the water (FEAT-235 W1): carried by the stream by its drag, or on the bed (streamStep)
    // (let go over open water, not on anything: down onto it, and the stream has it from the next step)
    if (water != null && water > ground + 0.01 && !o.flying && o.p[1] - o.half > water + 0.05) {
      o.p[1] = water + o.half;
      continue;
    }
    // (in a whirlpool's reach a floating thing goes round with its water, as before: drawn in down the funnel)
    const inPool = afloat && list.some((s) => s.kind === 'vortex' && Math.hypot(o.p[0] - s.p[0], o.p[2] - s.p[2]) < reachOf(s));
    if (inWater && !inPool && !w.rigid?.loose?.has?.(o) && !(floats(o) && w.rivers?.length && onSill(w, o.p[0], o.p[2]))) {
      let dip = 0;
      for (const s of list) if (s.kind === 'vortex') dip += funnelDepth(s, Math.hypot(o.p[0] - s.p[0], o.p[2] - s.p[2]));
      streamStep(w, o, water, ground, dt, u, cur, dip);
      wet.push(o);
      continue;
    }
    // over a river's sill (the water running thin over the rock): swept along and over it
    if ((!afloat || inWater) && w.rivers?.length && floats(o) && o.p[1] - o.half <= ground + 0.3) {
      cur[0] = cur[1] = 0;
      riverCurrent(w, o.p[0], o.p[2], cur);
      if (Math.hypot(cur[0], cur[1]) > 0.1) {
        o.p[0] += cur[0] * dt;
        o.p[2] += cur[1] * dt;
        o.p[1] = groundUnder(w, { ...o, p: [o.p[0], o.p[1] + 0.3, o.p[2]] }) + o.half * 0.6;
        o.v[0] = cur[0];
        o.v[2] = cur[1];
        continue;
      }
    }
    if (!afloat && o.p[1] - o.half <= ground + 0.05) {
      // on the ground: pushed along (round and in) when the wind's drag beats its friction
      const fx = k * sp * rel[0];
      const fz = k * sp * rel[2];
      const f = Math.hypot(fx, fz);
      const vh = Math.hypot(o.v[0], o.v[2]);
      if (f > MU * 9.81 || vh > 0.05) {
        const ux = vh > 0.05 ? o.v[0] / vh : fx / (f || 1);
        const uz = vh > 0.05 ? o.v[2] / vh : fz / (f || 1);
        o.v[0] += (fx - MU * 9.81 * ux) * dt;
        o.v[2] += (fz - MU * 9.81 * uz) * dt;
        // (friction stops it, it does not push it back)
        if (o.v[0] * ux + o.v[2] * uz < 0 && f <= MU * 9.81) o.v[0] = o.v[2] = 0;
        o.p[0] += o.v[0] * dt;
        o.p[2] += o.v[2] * dt;
        o.p[1] = groundUnder(w, { ...o, p: [o.p[0], o.p[1] + 0.3, o.p[2]] }) + o.half;
        o.rot[1] += vh * dt;
      }
      continue;
    }
    if (afloat) {
      waterStirAt(w, o.p[0], o.p[2], cur);
      if (cur[0] === 0 && cur[1] === 0) continue;
      // (it moves with the water: a floating thing has little inertia against the current)
      o.p[0] += cur[0] * dt;
      o.p[2] += cur[1] * dt;
      o.rot[1] += (Math.hypot(cur[0], cur[1]) / Math.max(0.3, o.r * 3)) * dt;
      let dip = 0;
      for (const s of list) if (s.kind === 'vortex') dip += funnelDepth(s, Math.hypot(o.p[0] - s.p[0], o.p[2] - s.p[2]));
      // floating: half in the water, down in the funnel
      o.p[1] = water - dip + o.half * 0.3;
      o.v[0] = cur[0];
      o.v[2] = cur[1];
    }
  }
  if (wet.length > 1) knockLoose(wet);
}

/**
 * The closest points of two segments in the plane, A..B and C..D (either may be a point): out [px, pz, qx, qz], the
 * one on A..B, then the one on C..D (Ericson's clamped parameters).
 */
export function segClosest(ax, az, bx, bz, cx, cz, dx, dz, out = [0, 0, 0, 0]) {
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, rx = ax - cx, rz = az - cz;
  const a = ux * ux + uz * uz, e = vx * vx + vz * vz, f = vx * rx + vz * rz;
  let s = 0, t = 0;
  if (a <= 1e-12 && e <= 1e-12) s = t = 0;
  else if (a <= 1e-12) t = Math.max(0, Math.min(1, f / e));
  else {
    const c = ux * rx + uz * rz;
    if (e <= 1e-12) s = Math.max(0, Math.min(1, -c / a));
    else {
      const b = ux * vx + uz * vz, den = a * e - b * b;
      s = den > 1e-12 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) (t = 0), (s = Math.max(0, Math.min(1, -c / a)));
      else if (t > 1) (t = 1), (s = Math.max(0, Math.min(1, (b - c) / a)));
    }
  }
  out[0] = ax + ux * s;
  out[1] = az + uz * s;
  out[2] = cx + vx * t;
  out[3] = cz + vz * t;
  return out;
}

const SEG = [0, 0, 0, 0];
/** A thing's footprint on the water: the segment along its length (a log, a body) and its radius about it. */
function footOf(o) {
  const H = hullOf(o);
  const rad = H.width / 2, hl = Math.max(0, H.length / 2 - rad);
  const ex = Math.cos(o.rot?.[1] ?? 0) * hl, ez = -Math.sin(o.rot?.[1] ?? 0) * hl;
  return { rad, hl, ax: o.p[0] - ex, az: o.p[2] - ez, bx: o.p[0] + ex, bz: o.p[2] + ez, top: o.p[1] + H.height / 2, bot: o.p[1] - H.height / 2 };
}

/**
 * Loose things in the stream knock against each other (WP-W5): each a disc on the water, a log or a body a capsule
 * along its length; where two overlap they are pushed apart (by their masses: the light one moves more) and their
 * closing speed along the line between them taken away, waterPaths.json loose.restitution of it given back. A log
 * drifting onto a crate shoves it aside, a raft of them jostles down the stream. In place.
 */
export function knockLoose(list) {
  const { restitution: e, slop } = RULES.loose;
  const F = list.map(footOf);
  for (const o of list) o.knocked = false;
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const A = F[i], B = F[j];
      const reach = A.hl + A.rad + B.hl + B.rad;
      const o = list[i], q = list[j];
      if (Math.abs(o.p[0] - q.p[0]) > reach || Math.abs(o.p[2] - q.p[2]) > reach || A.bot > B.top || B.bot > A.top) continue;
      segClosest(A.ax, A.az, A.bx, A.bz, B.ax, B.az, B.bx, B.bz, SEG);
      let nx = SEG[0] - SEG[2], nz = SEG[1] - SEG[3];
      let d = Math.hypot(nx, nz);
      const pen = A.rad + B.rad - d;
      if (pen <= slop) continue;
      if (d < 1e-6) (nx = o.p[0] - q.p[0]), (nz = o.p[2] - q.p[2]), (d = Math.hypot(nx, nz));
      if (d < 1e-6) (nx = 1), (nz = 0), (d = 1);
      nx /= d;
      nz /= d;
      const wa = 1 / (o.mass ?? 50), wb = 1 / (q.mass ?? 50);
      const k = (pen - slop) / (wa + wb);
      o.p[0] += nx * k * wa;
      o.p[2] += nz * k * wa;
      q.p[0] -= nx * k * wb;
      q.p[2] -= nz * k * wb;
      // (their footprints moved with them, for the next pair)
      for (const [G, sg, w] of [[A, 1, wa], [B, -1, wb]]) (G.ax += sg * nx * k * w), (G.bx += sg * nx * k * w), (G.az += sg * nz * k * w), (G.bz += sg * nz * k * w);
      const vn = (o.v[0] - q.v[0]) * nx + (o.v[2] - q.v[2]) * nz;
      if (vn < 0) {
        const J = (-(1 + e) * vn) / (wa + wb);
        o.v[0] += J * nx * wa;
        o.v[2] += J * nz * wa;
        q.v[0] -= J * nx * wb;
        q.v[2] -= J * nz * wb;
      }
      o.knocked = q.knocked = true;
    }
}

/** The ground (or the top of whatever is solid: a roof, a car, a crown) under a loose thing (sim/ground.js; off the world −∞, none 0). */
function groundUnder(w, o) {
  const cx = Math.floor(o.p[0] / w.h), cz = Math.floor(o.p[2] / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return -Infinity;
  return groundAt(w, o.p[0], o.p[2], { from: o.p[1], through: 'none', bodies: false, ice: false, sea: false })?.y ?? 0;
}

/** For drawing the funnel of a whirlpool: its spiral arms' phase at time t (radians). */
export function vortexPhase(s, t) {
  return (s.dir ?? 1) * (s.strength / Math.max(0.5, s.radius * 0.35)) * t * 0.5;
}

export { TAU };

/**
 * Where something carried by the air for `age` s from (x, z) at height y has been swirled to by
 * the wind hoses (for drawing rain and snow: they are not simulated one by one). Into out [x, z].
 */
export function swirlPoint(w, x, y, z, age, out = [0, 0]) {
  out[0] = x;
  out[1] = z;
  for (const s of w.stirrers ?? []) {
    if (s.kind !== 'hose') continue;
    const dx = out[0] - s.p[0];
    const dz = out[1] - s.p[2];
    const r = Math.hypot(dx, dz);
    if (r > s.radius * 6 || r < 1e-3 || y > s.p[1] + s.height * 1.6) continue;
    const t = Math.min(age, 3);
    const a = ((s.dir ?? 1) * swirlSpeed(r, s.radius, s.spin) * t) / r;
    const k = Math.max(0.35, 1 - (0.25 * swirlSpeed(r, s.radius, s.spin) * t) / Math.max(r, s.radius) / 4);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    // (anticlockwise from above: x → -z)
    out[0] = s.p[0] + (dx * c + dz * sn) * k;
    out[1] = s.p[2] + (-dx * sn + dz * c) * k;
  }
  return out;
}

/* ---------------- things in a stream (FEAT-235 W1) ---------------- */

const RHO_W = 1000;
const RHO_A = 1.2;
const MU_BED = 0.5; // a thing's friction on a stream's bed (wet wood or stone on gravel and mud)

/**
 * The water at (x, z): its current v [vx, vz] (m/s: waterStirAt, the rivers' round what stands in
 * them, the whirlpools', the sheet's), its surface (m; null: no water there) and its depth there (m,
 * to the bed or whatever is under it). The one call for what needs the stream: things in it, a
 * structure on a water path (FEAT-235 W3), a boat, a swimmer.
 */
export function flowAt(w, x, z, out = { v: [0, 0], surface: null, depth: 0 }) {
  waterStirAt(w, x, z, out.v);
  const s = waterSurfaceAt(w, x, z);
  out.surface = s;
  out.depth = s == null ? 0 : Math.max(0, s - (groundAt(w, x, z, { from: s - 0.01, through: 'none', bodies: false, ice: false, sea: false })?.y ?? 0));
  return out;
}

/**
 * A loose thing's hull for the water: its volume (m³), its footprint on the water (m²), its height
 * (m), its breadth across and length along (m). A crate is a box 2r × 2r × 2half, a drum or a barrel
 * a cylinder standing, a log or a body a cylinder lying (2half long).
 */
export function hullOf(o) {
  const r = o.r ?? 0.3;
  const half = o.half ?? 0.3;
  if (o.kind === 'log' || o.kind === 'body') return { V: Math.PI * r * r * 2 * half, foot: 4 * r * half, height: 2 * r, width: 2 * r, length: 2 * half, vert: r };
  if (o.kind === 'drum' || o.kind === 'barrel' || o.kind === 'cylinder') return { V: Math.PI * r * r * 2 * half, foot: Math.PI * r * r, height: 2 * half, width: 2 * r, length: 2 * r, vert: half };
  return { V: 4 * r * r * 2 * half, foot: 4 * r * r, height: 2 * half, width: 2 * r, length: 2 * r, vert: half };
}

/**
 * One step of a loose thing in the water (FEAT-235 W1; the user: an empty crate is pushed with the
 * stream, a large rock stays and the water goes round it):
 *
 *  - it floats if it is lighter than the water it can displace (its draft: its mass over the water's
 *    density and its footprint), else it lies on the bed;
 *  - the water drags it towards the water's velocity over the part of it in the water (the surface
 *    current, slower down towards the bed: a 1/7 power profile, so a deep-drafted log is carried a
 *    little slower than a high-floating crate) by its wetted breadth, and skin friction on its wetted
 *    bottom; the air holds back (or with a wind pushes) the part out of it: ½ρ·Cd·A·|u − v|(u − v)
 *    each, against its mass and the water it takes with it (added mass); so a crate drifts at nearly
 *    the water's speed, a heavy log takes longer to get going;
 *  - it turns with the flow: spun by the stream's shear across it, a long thing swung to lie along
 *    its way;
 *  - it fetches up against a bank or what stands in the stream (solid at its waterline ahead of it:
 *    it slides along it or stops) and can catch in the slack water behind a rock (the current there);
 *  - in water shallower than its draft (or sunk) it is on the bed: its weight less its buoyancy
 *    presses it down, friction against the water's drag: dragged along the bed, or it stays (its mass
 *    and the depth decide). Lying still on the bed, a big one is something the stream goes round
 *    (o.onBed: sim/river.js findObstacles).
 */
export function streamStep(w, o, water, ground, dt, air, cur, dip = 0) {
  const H = hullOf(o);
  const m = o.mass ?? 50;
  const D = water - ground;
  const buoyant = floats(o) && m < RHO_W * H.V;
  const draft = buoyant ? (m / (RHO_W * H.V)) * H.height : H.height;
  const sub = Math.max(0.005, Math.min(draft, D));
  const onBed = !buoyant || draft >= D - 0.005;
  waterStirAt(w, o.p[0], o.p[2], cur);
  // (the mean of the 1/7 power profile over the depth it reaches down to)
  const top = D, bot = Math.max(0, D - sub);
  const fz = D > 1e-3 ? (Math.pow(top, 8 / 7) - Math.pow(bot, 8 / 7)) / ((8 / 7) * (top - bot) * Math.pow(D, 1 / 7)) : 1;
  const uwx = cur[0] * fz, uwz = cur[1] * fz;
  const Aw = H.width * sub;
  const Aa = H.width * Math.max(0, H.height - sub);
  const kw = 0.5 * RHO_W * (1.0 * Aw + (buoyant ? 0.004 * H.foot : 0));
  const ka = 0.5 * RHO_A * 1.0 * Aa;
  const mEff = m + 0.5 * RHO_W * Math.min(H.V, H.foot * sub);
  const v = o.v;
  // (the water's pull: quadratic in the slip, and a little more from its eddies, ~0.15 m/s: it comes up to the stream's speed)
  const dw = Math.hypot(uwx - v[0], uwz - v[2]) + 0.15;
  const da = Math.hypot(air[0] - v[0], air[2] - v[2]);
  if (onBed) {
    // pressed on the bed by its weight less its buoyancy; the drag on it against friction
    const disp = Math.min(H.V, H.foot * Math.min(D, H.height));
    const N = Math.max(0, (m - RHO_W * disp) * 9.81);
    const fx = kw * dw * (uwx - v[0]) + ka * da * (air[0] - v[0]);
    const fzz = kw * dw * (uwz - v[2]) + ka * da * (air[2] - v[2]);
    const F = Math.hypot(fx, fzz);
    const vh = Math.hypot(v[0], v[2]);
    if (vh < 0.02 && F <= MU_BED * N) {
      v[0] = v[2] = 0;
    } else {
      // (implicit in the drag; friction against the way it slides, never pushing it back)
      let nx = (mEff * v[0] + dt * (kw * dw * uwx + ka * da * air[0])) / (mEff + dt * (kw * dw + ka * da));
      let nz = (mEff * v[2] + dt * (kw * dw * uwz + ka * da * air[2])) / (mEff + dt * (kw * dw + ka * da));
      const s = Math.hypot(nx, nz);
      const dv = (MU_BED * N * dt) / mEff;
      const k = s > dv ? (s - dv) / s : 0;
      v[0] = nx * k;
      v[2] = nz * k;
    }
  } else {
    v[0] = (mEff * v[0] + dt * (kw * dw * uwx + ka * da * air[0])) / (mEff + dt * (kw * dw + ka * da));
    v[2] = (mEff * v[2] + dt * (kw * dw * uwz + ka * da * air[2])) / (mEff + dt * (kw * dw + ka * da));
  }
  v[1] = 0;
  // against a bank or a rock: solid at its waterline ahead of it (each way on its own: it slides along)
  const yl = Math.floor((water - sub * 0.5) / w.h);
  // (a wall: solid at its waterline and over it; a rock awash it rides over)
  const solidAt = (x, z) => solid1(x, z, yl) && solid1(x, z, yl + 1);
  const solid1 = (x, z, y) => {
    const i = w.voxelAt ? w.voxelAt(x, (y + 0.5) * w.h, z) : -1;
    const mm = i >= 0 ? w.mat[i] : 0;
    // (a water wheel's paddles turn: what floats goes under and through them, not stopped by them)
    return !!mm && mm !== MAT.water && !(w.mills?.length && w.owner && w.mills.some((m) => m.owner === w.owner[i]));
  };
  const reach = H.width * 0.5;
  let hit = false;
  if (v[0] && solidAt(o.p[0] + v[0] * dt + Math.sign(v[0]) * reach, o.p[2])) (v[0] = 0), (hit = true);
  if (v[2] && solidAt(o.p[0], o.p[2] + v[2] * dt + Math.sign(v[2]) * reach)) (v[2] = 0), (hit = true);
  o.p[0] += v[0] * dt;
  o.p[2] += v[2] * dt;
  const sp = Math.hypot(v[0], v[2]);
  // it turns: the stream's shear across it (half its curl), a long thing swung along its way
  if (sp > 0.03 || Math.hypot(cur[0], cur[1]) > 0.05) {
    const e = Math.max(0.25, H.length * 0.5);
    const a = waterStirAt(w, o.p[0] + e, o.p[2], [0, 0]), b = waterStirAt(w, o.p[0] - e, o.p[2], [0, 0]);
    const c = waterStirAt(w, o.p[0], o.p[2] + e, [0, 0]), d = waterStirAt(w, o.p[0], o.p[2] - e, [0, 0]);
    const curl = (a[1] - b[1]) / (2 * e) - (c[0] - d[0]) / (2 * e);
    o.rot[1] -= 0.5 * curl * fz * dt * (onBed ? 0.3 : 1);
    if (H.length > 1.3 * H.width && sp > 0.05) {
      // (a long thing lies along the stream: its yaw towards its way, either end first)
      const want = Math.atan2(-v[2], v[0]);
      let dlt = want - o.rot[1];
      dlt = Math.atan2(Math.sin(2 * dlt), Math.cos(2 * dlt)) / 2;
      o.rot[1] += dlt * Math.min(1, dt * 0.8);
    }
  }
  o.p[1] = onBed ? ground + H.vert : water - dip - draft + H.vert;
  o.afloat = !onBed;
  o.onBed = onBed && sp < 0.05;
  o.aground = buoyant && onBed;
  o.against = hit;
}
