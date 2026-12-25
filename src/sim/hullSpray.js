import { G, RHO_SEA, rot, waveHeight, updateMass } from './buoyancy.js';
import { waveField, waveImpact, seaWaves, shoal, SPRAY } from './waveSpray.js';
import { OARS } from './boats.js';
import { ring } from './wading.js';
import { shelterAt } from './seaShelter.js';

/**
 * The waves on what floats and moves (sim/waveSpray.js does what stands still): a boat's sides,
 * its bow, a man in the surf. The boats are rigid bodies, not in the voxel grid's waterline
 * (sim/buoyancy.js, sim/boats.js), so each gets its own:
 *
 *  - Its waterline (hullLine): the hull's outline at its design waterline in its own frame (the
 *    hull's shape, sim/buoyancy.js: its half-breadth at that height every station), cut into
 *    segments ~0.6 m long down each side (more for a long hull, at most 16 a side) and the
 *    transom. Each: its middle, its outward normal, its length, its freeboard (sheer over the
 *    waterline there), its flare (tan of the side's slope over the waterline: a wall, a flared bow)
 *    and whether it is the bow (its normal looking forward).
 *  - Each step, each segment in the hull's pose now (heave, roll, pitch, yaw: the body's) and the
 *    water there (the same surface the body floats on: the view's waves, else the weather's,
 *    sim/buoyancy.js stepFloats f.surf): how far the water stands up its side over the waterline,
 *    d. A boat that rides the waves keeps d nearly still; one that does not (it is too big for
 *    them, or too slow to rise, or it drives into them) sees d rise and fall: at each top of d (a
 *    crest against its side, in its own frame) the rise since the last trough is the wave it
 *    meets, H. The water runs into the side at the waves' orbital velocity (waveField) less the
 *    side's own (the body's velocity and its turning, heaving, rolling, pitching: the segment's
 *    displacement over the step), along the side's normal: u. Then the same impact as on a quay
 *    (waveImpact: the slam ρu²A, the run-up up the side, the spray torn off it), its run-up over
 *    the gunwale (the freeboard there in this pose, a heeled boat's low side less) green water.
 *  - Green water aboard: a sheet ~0.3·(R − F) deep at ~√(g·(R − F)) over the gunwale for ~a third
 *    of the period (Schüttrumpf's overtopping, as over the causeway): its volume goes into the
 *    boat (b.water: its weight, its free surface, sim/buoyancy.js), the people near it get wet and
 *    are pushed (who.wet 0..1, who.greenWater { t, v, dir }; their weight shifted a little with it).
 *  - The slam pushes the boat: the crest's mass over the segment, ρ·width·H²/2, brought to rest
 *    at u (half of it reflected, more for a breaker) is the impulse: on its sway and surge, and
 *    about its centre of mass (roll: the waterline is under G; yaw; pitch for a flared bow's lift).
 *    Buoyancy (Archimedes in sim/buoyancy.js) already does the hydrostatics of the wave: this is
 *    only the dynamic slam on top.
 *  - Its own motion:
 *      bow spray  under way, the bow wave climbing the stem and peeling off it as a sheet (past
 *                 Fn = V/√(gL) ~0.3; a planing hull's whisker spray): ~0.1·ρ·V·T² kg/s a side,
 *                 thrown out and up (~35–45°) at ~V·(0.75–1.1), more when the bow is also rising and falling
 *                 in a sea (its vertical speed relative to the water).
 *      slamming   the forefoot leaving the water and coming back into it (a crest, a trough, at
 *                 speed): a burst ~2·B·v² kg (v: its closing speed), and the water's added mass
 *                 stopped at v lifts the bow (von Kármán's wedge).
 *      wake       white water astern under way (the ocean's foam patches) and the prop's wash.
 *      oars       a splash where each blade goes in and comes out (the oars' 'catch'/'release',
 *                 sim/boats.js), a canoe's paddle; their rings on the water (sim/wading.js ring).
 *    Nothing at rest in a calm: no crest against its side, no speed, no strokes.
 *  - A man in the surf (sim/wading.js wade: at each crest that reaches him, a splash off his body,
 *    bodySplash).
 *  - The level of detail: a boat farther than HULL.near from the eye (w.eye) is worked out every
 *    other step on half its segments, its impacts marked coarse (no parcels drawn, only white
 *    water), its own spray not made; past SPRAY.far nothing. The parcels' pool is the spray's
 *    (render/waveSpray.js), the boats at most HULL.share of it.
 *
 * What it gives: w.waveImpacts entries with a kind (render/waveSpray.js throws their spray):
 *   'hull'   a crest on a side (as a static face's: p, n, H, width, tan, runup, vUp, spray, …, v the hull's velocity)
 *   'bow'    the bow's sheet: { p, n (out), f (ahead), v, vS (m/s), spray (kg), elev (rad) }
 *   'slam'   the forefoot coming down: { p, v, vc, spray, width }
 *   'splash' an oar, a paddle, a man: { p, spray, vUp, r, v }
 *   'wake'   white water only: { p, s, r }
 * and the waves' sounds (w.waveEvents); w.hullStats { boats, segments, impacts, ms }.
 */
export const HULL = {
  seg: 0.6, // m: a side's segments about this long
  maxSeg: 16, // at most this many a side
  near: 220, // m: farther, worked out coarsely (impacts only)
  share: 0.45, // the boats' most of the spray's pool
  bowEvery: 0.15, // s: the bow's sheet thrown this often (its mass for that long)
  wakeEvery: 0.35, // s: a patch of white water astern this often
};

const hash = (i, t) => {
  const s = Math.sin(i * 12.9898 + t * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ the hull's waterline */

/**
 * A hull's waterline in its own frame (cached on the hull for that waterline height): { n, x, z
 * (the middle), nx, nz (outward), len, free (sheer over the waterline), tan (the side's slope over
 * it), bow (0/1), yWL }.
 */
export function hullLine(hull, yWL) {
  const key = Math.round(yWL * 100);
  if (hull._line?.key === key) return hull._line;
  const L = hull.x1 - hull.x0;
  const per = Math.max(3, Math.min(HULL.maxSeg, Math.round(L / HULL.seg)));
  const segs = [];
  const halfAt = (x, y) => hull.half(Math.max(hull.x0 + 1e-4, Math.min(hull.x1 - 1e-4, x)), y);
  for (const side of [-1, 1]) {
    for (let i = 0; i < per; i++) {
      const xa = hull.x0 + (L * i) / per, xb = hull.x0 + (L * (i + 1)) / per;
      const za = side * halfAt(xa, yWL), zb = side * halfAt(xb, yWL);
      const dx = xb - xa, dz = zb - za;
      const len = Math.hypot(dx, dz);
      if (len < 1e-3 || (Math.abs(za) < 0.01 && Math.abs(zb) < 0.01)) continue;
      let nx = -dz / len, nz = dx / len;
      if (nz * side < 0) {
        nx = -nx;
        nz = -nz;
      }
      const xm = (xa + xb) / 2, zm = (za + zb) / 2;
      const sheer = hull.sheer(xm);
      const free = Math.max(0.02, sheer - yWL);
      // the side's slope: how far it stands out a third of the freeboard up (flare: a gentler face)
      const up = Math.max(0.05, free * 0.35);
      const out = halfAt(xm, yWL + up) - Math.abs(zm);
      const tan = Math.max(0.6, Math.min(20, up / Math.max(0.01, out * Math.abs(nz) + (nx > 0.3 ? 0.25 * up * nx : 0))));
      segs.push([xm, zm, nx, nz, len, free, tan, nx > 0.35 ? 1 : 0]);
    }
  }
  // the transom (a square stern: not a canoe's point)
  const tw = halfAt(hull.x0 + 1e-3, yWL);
  if (tw > 0.12 * hull.B) segs.push([hull.x0, 0, -1, 0, 2 * tw, Math.max(0.02, hull.sheer(hull.x0) - yWL), 8, 0]);
  const n = segs.length;
  const f = () => new Float32Array(n);
  const out = { key, yWL, n, x: f(), z: f(), nx: f(), nz: f(), len: f(), free: f(), tan: f(), bow: new Uint8Array(n) };
  segs.forEach((s, i) => {
    [out.x[i], out.z[i], out.nx[i], out.nz[i], out.len[i], out.free[i], out.tan[i], out.bow[i]] = s;
  });
  hull._line = out;
  return out;
}

/* ------------------------------------------------------------------ the impact on a side */

/**
 * A crest H high (the rise against the side since the last trough) standing d over the waterline
 * at its top, the water running into the side at u (across it) and rising up it at `rise` (m/s:
 * the side coming down into it as the boat rolls, heaves, pitches): the impact as on a face
 * (sim/waveSpray.js waveImpact: its slam pressure, breaking, energy), and up a hull's side
 *  - the blow across it deflected up as a sheet, (κ·u_in)²/2g, κ 1.2–2.4 (less than on a quay: a
 *    hull gives, it heaves and rolls away), at most 1.5·H on a wall side and less up a round one;
 *  - the water rising against a flared or round side thrown off it as a jet (Wagner's: a wedge
 *    entering the water at V with deadrise β throws its spray root at π/2·V·cot β; here β is the
 *    side's slope from the level, tan β = tan), up to 4·rise;
 * the faster of the two the sheet's speed vUp, torn into spray past ~3.5 m/s as on a face; over the
 * crest's own height d. A crest that breaks (a whitecap) brings its own height Hb with it, however
 * the boat rides: its water runs on up the side as high as that. Overtopping: d + the sheet's climb
 * over the gunwale (free, m up its side).
 */
export function hullImpact({ H, Hb = 0, d = H / 2, rise = 0, L, T, h = 30, tan = 3, incidence = 1, u = 0, width = 0.6, free = 0.5, whitecap = 0 }) {
  const I = waveImpact({ H, L, T, h, tan, incidence, u, width, free: Infinity, whitecap });
  const wall = smooth(0.8, 3, tan);
  const kappa = 1.2 + 1.2 * I.breaking;
  const He = Math.max(H, I.breaking * Hb);
  const blow = Math.min(1.5 * He * (0.4 + 0.6 * wall), (kappa * I.uIn) ** 2 / (2 * G));
  const wagner = (Math.PI / 2) * Math.max(0, rise) * Math.min(4, 1 / Math.max(0.25, tan));
  const vUp = Math.max(Math.sqrt(2 * G * blow), 0.8 * wagner);
  const jet = Math.min(1.5 * He + 0.3, (vUp * vUp) / (2 * G));
  const tear = smooth(SPRAY.minJet, SPRAY.minJet * 2.2, vUp) * (0.06 + 0.16 * I.breaking);
  const runup = Math.max(0, d) + jet * (0.6 + 0.4 * wall);
  const spray = RHO_SEA * width * He * Math.min(jet, 3 * He) * 0.5 * tear;
  return { ...I, runup, vUp, spray, jet, overtop: Math.max(0, runup - free) };
}

/* ------------------------------------------------------------------ events */

/** An event for the spray's renderer (w.waveImpacts): its id and time. */
export function pushSpray(w, e) {
  e.id = w.waveImpactId = (w.waveImpactId ?? 0) + 1;
  e.time = w.time ?? 0;
  (w.waveImpacts ??= []).push(e);
  return e;
}

/** A man (or anything small) in the surf: a crest reaching him throws a splash off him. */
export function bodySplash(w, p, { H, u = 0, width = 0.5, T = 6, L = 40, h = 1 }) {
  const I = waveImpact({ H, L, T, h, tan: 4, incidence: 1, u, width, whitecap: 0 });
  if (I.vUp < 1.2) return null;
  const kg = Math.min(30, RHO_SEA * width * H * 0.08 * smooth(1.3, 3.5, I.uIn + I.vUp * 0.3));
  if (kg < 0.5) return null;
  return pushSpray(w, { kind: 'splash', p: [p[0], p[1], p[2]], spray: kg, vUp: Math.min(6, I.vUp * 0.8), r: 0.4 + 0.3 * width, v: [0, 0, 0], energy: I.energy });
}

/* ------------------------------------------------------------------ one boat */

const FIELD = {};

/**
 * One boat's waves and spray this step (dt s). ctx: { spec (the sea's waves, sim/waveSpray.js
 * seaWaves, or null on still water), t (the waves' clock), whitecap, coarse, eye }. Returns
 * { impacts, spray (kg), green (m³ aboard), J (N·s on the boat) }.
 */
export function hullSprayBoat(w, f, dt, ctx) {
  const b = f.body;
  const out = { impacts: 0, spray: 0, green: 0, J: 0, work: 0 };
  if (!b || b.sunk || !f.water || !(dt > 0)) return out;
  // (capsized, or full of water and awash: it is the sea's now, not a hull meeting it)
  if (b.swamped || Math.abs(b.roll) > 1.0 || Math.abs(b.pitch) > 0.8) {
    if (f.hullSpray) f.hullSpray.d = null;
    return out;
  }
  const S = (f.hullSpray ??= { acc: 0, bowAcc: 0, wakeAcc: 0, odd: 0, sfxN: f.sfxN ?? 0 });
  const level = f.water.level;
  const spec = f.water.sea ? ctx.spec : null;
  const t = ctx.t;
  const surface = f.surf ?? (spec ? (x, z) => level + waveHeight(spec, x, z, t) : () => level);
  const hull = b.hull;
  // its design waterline in its frame (its draft at rest: the keel amidships 0)
  const yWL = b.eq?.draft ?? Math.max(0.05, hull.D * 0.25);
  const HL = hullLine(hull, yWL);
  const R = rot(b.yaw, b.roll, b.pitch);
  const [gx, gy, gz] = b.G;
  const world = (lx, ly, lz, o) => {
    const ax = lx - gx, ay = ly - gy, az = lz - gz;
    o[0] = b.X + R[0] * ax + R[1] * ay + R[2] * az;
    o[1] = b.Y + R[3] * ax + R[4] * ay + R[5] * az;
    o[2] = b.Z + R[6] * ax + R[7] * ay + R[8] * az;
    return o;
  };
  const M = b.M + b.rho * (b.water ?? 0);
  // (several steps in one frame of the drawn waves: nothing has moved on the sea; wait)
  S.acc += dt;
  if (f.surf && w.waveAt && S.t === t && S.acc < 0.2) return out;
  const h = S.acc;
  S.acc = 0;
  S.t = t;
  if (ctx.coarse && (S.odd = 1 - S.odd)) {
    S.acc = h; // (every other step far off)
    return out;
  }
  // the segments' state
  const stride = ctx.coarse ? 2 : 1;
  if (!S.d || S.d.length !== HL.n || S.stride !== stride) {
    S.stride = stride;
    S.d = new Float32Array(HL.n);
    S.dd = new Float32Array(HL.n);
    S.lo = new Float32Array(HL.n);
    S.up = new Float32Array(HL.n);
    S.eta = new Float32Array(HL.n);
    S.de = new Float32Array(HL.n);
    S.last = new Float32Array(HL.n).fill(-1e9);
    S.px = new Float64Array(HL.n * 3);
    S.first = true;
  }
  const P = [0, 0, 0], Q = [0, 0, 0];
  // (put somewhere else since the last step, a film's or a scene's jump, not sailed there: its sides' speeds
  // from their last places would be hundreds of m/s, and their slams a blow of tens of m/s on it; begin again)
  if (!S.first && HL.n) {
    world(HL.x[0], yWL, HL.z[0], P);
    if (Math.hypot(P[0] - S.px[0], P[2] - S.px[2]) > 40 * h + 1) S.first = true;
  }
  // (in a harbour, behind a breakwater: the sea's shelter where she lies, sim/seaShelter.js, FEAT-46)
  const Hs = (spec?.Hs ?? 0) * (spec?.shelterGrid && f.body ? shelterAt(spec.shelterGrid, f.body.X, f.body.Z) : 1);
  const depth = Math.max(0.3, level - (f.bottom ?? level - 30));
  const shoaled = spec ? Hs * shoal(depth, Hs, spec.Tp) : 0;
  // (the share of the big crests a gale breaks at it, whitecaps: none under ~6 m/s, most of them past ~18)
  const pBreak = ctx.pBreak ?? (spec ? 0.8 * smooth(6, 18, spec.U ?? 0) : 0);
  const bw = (S.burst ??= []);
  bw.length = 0;
  let Jx = 0, Jy = 0, Jz = 0, Tx = 0, Ty = 0, Tz = 0, uMax = 0; // world impulse and its moment about G
  const wet = [];
  for (let i = 0; i < HL.n; i += stride) {
    world(HL.x[i], yWL, HL.z[i], P);
    const k3 = i * 3;
    const vx = S.first ? 0 : (P[0] - S.px[k3]) / h, vy = S.first ? 0 : (P[1] - S.px[k3 + 1]) / h, vz = S.first ? 0 : (P[2] - S.px[k3 + 2]) / h;
    S.px[k3] = P[0];
    S.px[k3 + 1] = P[1];
    S.px[k3 + 2] = P[2];
    // how far the water stands up its side over the waterline; the sea's own height there
    const sY = surface(P[0], P[2]);
    const d = sY - P[1], eta = sY - level;
    const dd = S.first ? 0 : (d - S.d[i]) / h, de = S.first ? 0 : (eta - S.eta[i]) / h;
    const wasUp = S.dd[i] > 0, waveUp = S.de[i] > 0;
    S.d[i] = d;
    S.dd[i] = dd;
    S.eta[i] = eta;
    S.de[i] = de;
    out.work++;
    if (S.first) {
      S.lo[i] = d;
      continue;
    }
    if (d < S.lo[i] || dd < -0.02) S.lo[i] = Math.min(S.lo[i], d);
    if (dd > S.up[i]) S.up[i] = Math.min(6, dd); // (the fastest the water rose up it since the trough)
    if (!spec) continue;
    // a crest against it: the top of a rise up its side (in its own frame: the boat not riding it), or
    // a wave's crest there that breaks (a whitecap: however the boat rides, its water runs on at it)
    const top = wasUp && dd <= 0;
    const H = top ? d - S.lo[i] : 0;
    const rise = top ? S.up[i] : 0;
    if (top) {
      S.lo[i] = d;
      S.up[i] = 0;
    }
    const rel = top && H >= Math.max(0.06, 0.15 * shoaled);
    const breaker = pBreak > 0 && waveUp && de <= 0 && eta > 0.25 * shoaled && hash(i, t) < pBreak;
    if (!rel && !breaker) continue;
    waveField(spec, P[0], P[2], t, depth, FIELD);
    if (t - S.last[i] < 0.3 * Math.min(FIELD.T, 4)) continue;
    S.last[i] = t;
    // the segment's normal in the world (level: its horizontal part)
    const lnx = HL.nx[i], lnz = HL.nz[i];
    let nx = R[0] * lnx + R[2] * lnz, nz = R[6] * lnx + R[8] * lnz;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    // the water against it: its orbital velocity less the side's own (and rising up it: `rise`)
    const rx = FIELD.u[0] - vx, rz = FIELD.u[1] - vz;
    const ur = Math.hypot(rx, rz);
    const uh = Math.max(0, -(rx * nx + rz * nz));
    const waveIn = -(FIELD.dir[0] * nx + FIELD.dir[1] * nz);
    const incidence = Math.max(waveIn, ur > 0.05 ? (uh / ur) * smooth(0.3, 1.5, ur) : 0);
    // its freeboard in this pose (a heeled boat's low side: less), up its side from the waterline
    world(HL.x[i], yWL + HL.free[i], HL.z[i], Q);
    const free = Q[1] - P[1];
    // (a breaker only on the side it runs at)
    const brk = breaker && waveIn > 0 ? 0.85 : 0;
    if (!rel && !brk) continue;
    const Hc = Math.min(Math.max(H, brk ? 1.8 * eta : 0), 2.2 * shoaled + 0.1, 0.78 * depth + 0.3);
    const I = hullImpact({ H: Hc, Hb: brk ? 1.8 * eta : 0, d, rise, L: FIELD.L, T: FIELD.T, h: depth, tan: HL.tan[i], incidence, u: uh, width: HL.len[i] * stride, free, whitecap: brk });
    // the slam's impulse: the crest's water over the segment stopped at its speed across the side (half
    // reflected; a breaker more). (Not the water's rise up it: its heave and roll in the wave are
    // buoyancy's, sim/buoyancy.js: only what that has not got, the horizontal blow.)
    const reach = 0.15 + 0.85 * Math.max(0, Math.min(1, incidence));
    const uJ = reach * (uh + I.breaking * 0.7 * I.c * Math.max(incidence, 0.2));
    const J = 0.5 * RHO_SEA * HL.len[i] * stride * Hc * Hc * 0.5 * uJ * (1 + I.breaking);
    if (J > 0) {
      const fx = -nx * J, fz = -nz * J;
      // (a breaker on a flared face: some of it turned upwards, its lift)
      const fy = (0.3 * J * I.breaking) / Math.max(1, HL.tan[i]);
      Jx += fx;
      Jy += fy;
      Jz += fz;
      const ax = P[0] - b.X, ay = P[1] - b.Y, az = P[2] - b.Z;
      Tx += ay * fz - az * fy;
      Ty += az * fx - ax * fz;
      Tz += ax * fy - ay * fx;
      out.J += J;
      uMax = Math.max(uMax, uJ);
    }
    if (!(I.spray > 0.05) && !(I.overtop > 0.02)) continue;
    out.impacts++;
    out.spray += I.spray;
    const e = pushSpray(w, { kind: 'hull', boat: f.label ?? 'boat', t, p: [P[0], P[1] + Math.max(0, d * 0.5), P[2]], n: [nx, nz], H: Hc, L: FIELD.L, T: FIELD.T, width: HL.len[i] * stride, free, tan: HL.tan[i], v: [vx, vy, vz], coarse: !!ctx.coarse, ...I });
    bw.push(e);
    // green water: over the gunwale into the boat
    if (I.overtop > 0.02 && b.Vcap > 0) {
      const o = I.overtop;
      const depthG = Math.min(0.6, 0.3 * o + 0.03), vG = Math.min(8, Math.sqrt(G * o) * 1.2);
      // (over the gunwale while the sheet is over it: its rise and fall, 2·√(2·o/g), its flow on
      // average half its peak over that time; all of it into the boat: sim/buoyancy.js has its free
      // surface sloshing and runs it out again over a low gunwale)
      const V = Math.min(b.Vcap - b.water, 0.5 * depthG * vG * HL.len[i] * stride * Math.min(0.35 * FIELD.T, 2 * Math.sqrt((2 * o) / G)));
      if (V > 0) {
        b.water += V;
        out.green += V;
        wet.push({ x: HL.x[i], z: HL.z[i], nx: lnx, nz: lnz, depth: depthG, v: vG, dir: [-nx, -nz] });
      }
    }
  }
  S.first = false;
  // the slams on the boat: on its sway / surge and heave, and its turning about G. (An impact
  // can at most bring the side to the water's speed: the change it makes, its share of that.)
  if (out.J > 0) {
    const mh = M + (b.addedMass ?? 0);
    const mSway = M * 1.4;
    let dvx = Jx / mSway, dvz = Jz / mSway, dvy = Jy / mh;
    const dv = Math.hypot(dvx, dvy, dvz), lim = 0.08 * uMax;
    const k = dv > lim ? lim / dv : 1;
    b.vx = (b.vx ?? 0) + dvx * k;
    b.vz = (b.vz ?? 0) + dvz * k;
    b.vy += dvy * k;
    // (the moment in the boat's own axes: roll about its x, pitch about its z, yaw about up)
    const tr = Tx * R[0] + Ty * R[3] + Tz * R[6];
    const tp = Tx * R[2] + Ty * R[5] + Tz * R[8];
    const Iz = M * (0.27 * hull.L) ** 2 * 1.3;
    const cap = (dw, r) => Math.max(-Math.min(0.15, lim / r), Math.min(0.15, lim / r, dw));
    b.wr += cap(tr / (b.Iroll || M), hull.B / 2);
    b.wp += cap(tp / (b.Ipitch || M), hull.L / 2);
    b.wy = (b.wy ?? 0) + cap(Ty / Iz, hull.L / 2);
  }
  if (wet.length) greenWater(w, f, wet);
  // the waves' sound (merged: one for the boat this step)
  if (bw.length) {
    let E = 0, kg = 0, Rm = 0;
    for (const e of bw) {
      E += e.energy;
      kg += e.spray;
      Rm = Math.max(Rm, e.runup);
    }
    if (E > 150) (w.waveEvents ??= []).push({ kind: 'wave', time: w.time ?? 0, pos: bw[0].p.slice(), energy: E, spray: kg, runup: Rm, H: bw[0].H, breaking: bw[0].breaking, T: bw[0].T, boat: true });
  }
  if (!ctx.coarse) ownSpray(w, f, h, { surface, level, spec, t, world, R, out });
  return out;
}

/** The water that came over the gunwale on the people in the boat: wet, pushed (their weight shifted with it). */
function greenWater(w, f, wet) {
  if (!f.seats) return;
  const b = f.body;
  let moved = false;
  for (const s of f.seats) {
    const who = s.who;
    if (!who) continue;
    for (const g of wet) {
      const dist = Math.hypot(s.x - g.x, s.z - g.z);
      const k = Math.exp(-dist / 1.2);
      if (k < 0.15) continue;
      who.wet = Math.min(1, (who.wet ?? 0) + 0.6 * k * Math.min(1, g.depth / 0.15));
      // the push: the sheet's momentum on his legs and back (½ρ C_d A v², over a third of a second)
      const F = 0.5 * 1025 * 1.0 * 0.35 * g.depth * g.v * g.v * k;
      who.greenWater = { t: w.time ?? 0, v: g.v * k, dir: g.dir, F };
      // (his weight goes with it: a lean, a slide across the thwart, up to ~25 cm)
      const L = b.loads.find((q) => q.who === who);
      if (L && F > 150) {
        if (!b.ownLoads) {
          b.loads = b.loads.map((q) => ({ ...q }));
          b.ownLoads = true;
        }
        const L2 = b.loads.find((q) => q.who === who);
        L2.base ??= L2.p.slice();
        const sh = Math.min(0.25, F / 3000);
        L2.p = [L2.p[0] - g.nx * sh * 0.3, L2.p[1], Math.max(L2.base[2] - 0.3, Math.min(L2.base[2] + 0.3, L2.p[2] - g.nz * sh))];
        moved = true;
      }
    }
  }
  if (moved) updateMass(b);
}

/** Its own motion's spray: the bow's sheet, slamming, the wake, the oars and the paddle. */
function ownSpray(w, f, h, { surface, level, spec, t, world, R, out }) {
  const b = f.body, hull = b.hull, S = f.hullSpray;
  const P = [0, 0, 0];
  const fwd = [R[0], R[6]];
  const fl = Math.hypot(fwd[0], fwd[1]) || 1;
  fwd[0] /= fl;
  fwd[1] /= fl;
  const V = Math.max(0, (b.vx ?? 0) * fwd[0] + (b.vz ?? 0) * fwd[1]);
  const Lw = hull.L;
  const Fn = V / Math.sqrt(G * Lw);
  const Awp = b.tuned?.Kh ? b.tuned.Kh / (b.rho * G) : Lw * hull.B * 0.7;
  const T = Math.min(hull.D, Math.max(0.03, (b.M + b.rho * (b.water ?? 0)) / (b.rho * Awp)));
  const vel = [b.vx ?? 0, b.vy ?? 0, b.vz ?? 0];
  // the forefoot: out of the water and back in (a slam), and how fast the bow moves up and down in the sea
  const xf = hull.x1 - 0.15 * Lw;
  const yWL = b.eq?.draft ?? T;
  world(xf, Math.min(hull.keel(xf) + 0.03, yWL - 0.04), 0, P);
  const gap = P[1] - surface(P[0], P[2]);
  const closing = S.gap != null ? (S.gap - gap) / h : 0;
  const heaveRel = Math.abs(closing);
  // (a slam: the forefoot out of the water, back into it faster than Ochi's threshold, 0.093·√(gL), at least 1.2 m/s)
  const vth = Math.max(1.2, 0.093 * Math.sqrt(G * Lw));
  if (S.out && gap <= 0 && closing > vth) {
    const vc = closing;
    const kg = Math.min(150, 2 * hull.B * (vc - 0.7 * vth) ** 2 * (1 + 0.15 * V));
    pushSpray(w, { kind: 'slam', p: [P[0], surface(P[0], P[2]), P[2]], v: vel, vc, spray: kg, width: hull.B, f: fwd, energy: 0.5 * RHO_SEA * hull.B * hull.B * 0.2 * Lw * vc * vc });
    out.spray += kg;
    out.slams = (out.slams ?? 0) + 1;
    // the water's added mass under the forefoot stopped at vc: the bow lifted (von Kármán). (Its
    // buoyancy as it goes in is sim/buoyancy.js's: this is the blow on top, at most ~30 % of the
    // bow's closing speed taken out of it, through the boat's mass and pitch inertia there.)
    const ma = RHO_SEA * (Math.PI / 2) * (hull.B / 2) ** 2 * 0.15 * Lw;
    const mh = b.M + (b.addedMass ?? 0), Ip = b.Ipitch || b.M, r = xf - b.G[0];
    const J = Math.min(0.5 * ma * vc, (0.3 * vc) / (1 / mh + (r * r) / Ip));
    b.vy += J / mh;
    b.wp += (J * r) / Ip;
    (w.waveEvents ??= []).push({ kind: 'wave', time: w.time ?? 0, pos: P.slice(), energy: 0.5 * ma * vc * vc, spray: kg, runup: vc * vc / (2 * G), H: vc * 0.5, breaking: 1, T: 2, boat: true });
  }
  S.gap = gap;
  // (clearly out: a few cm clear of the water, not a ripple's touch)
  S.out = gap > 0.04 ? true : gap <= 0 ? false : S.out;
  // the bow's sheet: past Fn ~0.3, a sheet off each side of the stem (more pitching in a sea)
  S.bowAcc += h;
  if (S.bowAcc >= HULL.bowEvery) {
    const dtB = S.bowAcc;
    S.bowAcc = 0;
    const on = smooth(0.28, 0.9, Fn) * smooth(1.2, 2.5, V);
    if (on > 0.01 && gap < 0.25) {
      const sea = Math.min(2, heaveRel / 1.5);
      const kg = 0.1 * RHO_SEA * V * T * T * on * (1 + sea) * dtB;
      // where the sheet leaves the hull: the bow's shoulder, further aft as it gets up to planing
      const xs = hull.x1 - Lw * (0.12 + 0.2 * smooth(0.5, 1.4, Fn));
      const ys = (b.eq?.draft ?? T) + 0.02;
      const vS = V * (0.75 + 0.35 * smooth(0.4, 1.2, Fn)) + 0.5 * heaveRel;
      for (const side of [-1, 1]) {
        const half = hull.half(xs, ys) || hull.B * 0.3;
        world(xs, ys, side * half, P);
        // its normal: outward (the boat's starboard axis, the side's sign), level
        let nx = R[2] * side, nz = R[8] * side;
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl;
        nz /= nl;
        pushSpray(w, { kind: 'bow', p: [P[0] + nx * 0.15, P[1], P[2] + nz * 0.15], n: [nx, nz], f: fwd, v: vel, vS, spray: kg, elev: 0.6 + 0.2 * smooth(0.5, 1.5, Fn), width: 0.3 + 0.1 * Lw, V, energy: 0 });
        out.spray += kg;
      }
      out.bow = (out.bow ?? 0) + 2 * kg;
    }
  }
  // the wake: white water astern under way, the prop's wash
  S.wakeAcc += h;
  if (S.wakeAcc >= HULL.wakeEvery) {
    S.wakeAcc = 0;
    if (V > 0.8) {
      world(hull.x0 - 0.3, 0, 0, P);
      const thrust = f.motor?.thrust ?? 0;
      const s = smooth(0.8, 6, V) * 0.3 + Math.min(0.1, thrust / 8000);
      pushSpray(w, { kind: 'wake', p: [P[0], level, P[2]], s, r: hull.B * (0.2 + 0.03 * V), spray: 0, energy: 0 });
      if (thrust > 300 && Fn > 0.35) pushSpray(w, { kind: 'splash', p: [P[0], level, P[2]], spray: Math.min(6, thrust / 400), vUp: 1.5 + 0.25 * V, r: 0.4, v: [vel[0] * 0.6, 0, vel[2] * 0.6], energy: 0 });
    }
  }
  // the oars' blades going in and coming out, a paddle's (its sounds' events: sim/boats.js sfx)
  const q = f.sfx;
  if (q?.length) {
    for (const e of q) {
      if (e.n <= S.sfxN) continue;
      if (e.kind !== 'catch' && e.kind !== 'release') continue;
      let at = null;
      if (f.kind === 'canoe') {
        const st = f.seats?.[0];
        if (st) at = [st.x, 0, (e.side ?? 1) * (hull.half(st.x, hull.sheer(st.x) - 0.05) + 0.4)];
      } else if (f.rowlocks) {
        const rl = f.rowlocks[(e.side ?? 1) < 0 ? 0 : 1];
        at = [rl[0], 0, rl[2] + Math.sign(rl[2] || e.side || 1) * (OARS.outboard - 0.2)];
      }
      if (!at) continue;
      world(at[0], at[1], at[2], P);
      const y = surface(P[0], P[2]);
      const k = Math.max(0.3, e.v ?? 0.5);
      const kg = (e.kind === 'catch' ? 0.5 : 0.35) * k;
      pushSpray(w, { kind: 'splash', p: [P[0], y, P[2]], spray: kg, vUp: (e.kind === 'catch' ? 1.6 : 2.2) * (0.7 + 0.3 * k), r: 0.2, v: [vel[0] * 0.5, 0, vel[2] * 0.5], energy: 0, oar: true });
      ring(w, [P[0], y, P[2]], 0.015 + 0.01 * k, null);
      out.spray += kg;
      out.oars = (out.oars ?? 0) + 1;
    }
    S.sfxN = q[q.length - 1].n;
  }
  void spec;
  void t;
}

/* ------------------------------------------------------------------ what else floats */

const FF = {};
/** The debris afloat near the eye (at most 24): at each crest against it, a splash off it (bodySplash). */
function floatSplashes(w, ctx, eye) {
  let k = 0;
  const level = w.sea.level;
  for (const c of w.rigidChunks) {
    const b = c.body;
    if (!b || !(b.submerged > 0) || Math.abs(b.pos[1] - level) > 1.5) continue;
    if (eye && Math.hypot(b.pos[0] - eye[0], b.pos[2] - eye[2]) > 120) continue;
    if (++k > 24) break;
    const F = waveField(ctx.spec, b.pos[0], b.pos[2], ctx.t, 20, FF);
    const s = (c.hs ??= { deta: 0 });
    if (s.deta > 0 && F.deta <= 0 && F.eta > 0.1) {
      const size = Math.max(0.3, Math.cbrt((c.n ?? 8) * w.h * w.h * w.h) * 1.2);
      const u = Math.hypot(F.u[0] - (b.vel?.[0] ?? 0), F.u[1] - (b.vel?.[2] ?? 0));
      bodySplash(w, [b.pos[0], level + F.eta, b.pos[2]], { H: 2 * F.eta, u, width: size, T: F.T, L: F.L, h: 20 });
    }
    s.deta = F.deta;
  }
}

/* ------------------------------------------------------------------ the step */

/**
 * Every boat's waves and spray this step (sim/simulation.js, after the boats are stepped:
 * sim/buoyancy.js stepFloats).
 */
export function stepHullSpray(sim, dt) {
  const w = sim.world;
  if (!w.floats?.length || w.vacuum || !(dt > 0)) return;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const now = w.time ?? 0;
  // (stepWaveSpray keeps the list when there is a sea; without one, here)
  if (!w.sea && w.waveImpacts?.length && now - w.waveImpacts[0].time > SPRAY.keep) w.waveImpacts = w.waveImpacts.filter((e) => now - e.time <= SPRAY.keep);
  const spec = w.sea ? seaWaves(w, sim.weather ?? {}) : null;
  const ctx = { spec: spec?.Hs > 0 ? spec : null, t: w.waveTime ? w.waveTime() : now, whitecap: spec ? 0.7 * smooth(9, 22, spec.U ?? 0) : 0, coarse: false };
  const st = { boats: 0, segments: 0, impacts: 0, spray: 0, green: 0 };
  const eye = w.eye;
  for (const f of w.floats) {
    if (!f.body || !f.water) continue;
    const d = eye ? Math.hypot(f.body.X - eye[0], f.body.Z - eye[2]) : 0;
    if (d > SPRAY.far) continue;
    ctx.coarse = d > HULL.near;
    const r = hullSprayBoat(w, f, dt, ctx);
    st.boats++;
    st.segments += r.work;
    st.impacts += r.impacts;
    st.spray += r.spray;
    st.green += r.green;
  }
  // what else floats: a crate, a barrel, a plank (the debris afloat, physics/simPhysics.js): a crest
  // breaking on it near the eye throws a splash off it
  if (ctx.spec && w.rigidChunks?.length) floatSplashes(w, ctx, eye);
  st.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  w.hullStats = st;
}
