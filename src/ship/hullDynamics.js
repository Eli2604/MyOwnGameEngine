import { halfBreadth, stemX, sternX, KEEL_Y, KEEL_DEPTH, railY } from './frigateLayout.js';
import { rot, G as GRAV, RHO_SEA, waveHeight } from '../sim/buoyancy.js';

/**
 * The frigate's hull as a rigid body in six degrees of freedom on the sea (src/ship/frigateSim.js
 * puts the sails, anchors and guns on it).
 *
 * Archimedes cell by cell (as sim/buoyancy.js floats a boat): the hull's shape (frigateLayout
 * halfBreadth) cut into cells a metre long, half a metre high and a quarter of the half-breadth
 * wide (~4,700), each pushing up ρ·g·(its submerged volume) at its place, the sea's height over
 * it from the weather's waves (sim/buoyancy.js waveSpectrum, as render/ocean.js draws them). Her
 * mass is the sea her hull displaces to the waterline (1,550 t: ship, guns, stores, the ballast
 * of stone and iron in the hold); her centre of gravity G is set by the ballast low enough to give
 * a metacentric height GM of 1.6 m (KG 4.4 m over the keel: GM = KB + BM − KG), so she rolls in
 * ~8 s and stands up to her canvas: the sails' heeling moment against Δ·g·GM·sin φ.
 *
 * The water on the moving hull (body axes: u forward, v across, w up):
 *  - resistance ahead: ½·ρ·S·(Cf + Cw(Fn))·u|u|, friction on her 660 m² of wetted copper and the
 *    waves she makes, steeply more past a Froude number of ~0.15 (a full-bodied ship: 7–9 knots
 *    is her pace, 12 her best);
 *  - across: the hull and its keel as a wing of low aspect ratio, ½·ρ·L·T·(Yv·|U|·v + Cdc·v|v|):
 *    leeway (a few degrees close-hauled), acting ahead of amidships when she has way on (it turns
 *    her up into the wind: weather helm), and the cross-flow drag that stops her drifting;
 *  - yawing, rolling, pitching, heaving: damped (the waves she makes, her bilges' drag);
 *  - the rudder: a foil (1.35 m chord, ~6 m deep under the counter) in the water at the stern,
 *    its lift ½·ρ·A·V²·CL(α), stalling past ~25°.
 * Added masses: ahead 5 %, across 80 %, heave 90 %; inertias with the water moved.
 *
 * State (world: y up; yaw about y as the props renderer turns her, roll about her x, pitch about
 * her z; sim/buoyancy.js rot): X, Y, Z (G in the world), yaw, roll, pitch, vx, vy, vz (world
 * m/s), wr, wy, wp (roll, yaw and pitch rates, rad/s).
 */

export const HULL_DYN = {
  dx: 1.0,
  dy: 0.5,
  top: 7.5, // cells up to here (over the waterline: heeled, the side goes under)
  GM: 1.6,
  zeta: { h: 0.22, r: 0.08, p: 0.25 },
  rollDrag: 1.5, // the bilges' quadratic drag on rolling
  wetted: 660, // m²
  Cf: 0.0032, // friction and fouling
  Cw0: 0.0006,
  Cw: 3.6, // wave-making: Cw0 + Cw·max(0, Fn − 0.11)²
  Yv: 0.55, // the hull and keel's lift across (per rad of leeway, on ½ρLTU²)
  Cdc: 1.0, // cross-flow drag
  creep: 90, // s: the linear drag's time constant at a crawl (none past 1.5 m/s)
  xLat: 0.12, // × L: where the side force acts ahead of amidships with way on
  Nr: 0.05,
  Ndr: 0.7,
  rudderArea: 7.0,
  rudderSpan: 5.6,
  windage: { side: 380, front: 120, y: 6.5, x: -1.0, cd: 0.85 }, // hull, masts and the furled sails
  added: { surge: 0.05, sway: 0.8, heave: 0.9, roll: 0.25, yaw: 0.4, pitch: 0.8 },
};

/** The hull cut into cells (frame: the layout's, the waterline's 0), its hydrostatics, mass and inertia. */
export function makeHullModel(o = {}) {
  const D = { ...HULL_DYN, ...o };
  const x0 = Math.floor(sternX(D.top)) - 1;
  const x1 = Math.ceil(stemX(D.top)) + 1;
  const xs = [], ys = [], zs = [], vs = [], cols = [];
  const colX = [], colZ = [];
  for (let x = x0 + D.dx / 2, s = 0; x < x1; x += D.dx, s++) {
    const bWL = halfBreadth(x, 0);
    for (let q = 0; q < 4; q++) {
      colX.push(x);
      colZ.push((q < 2 ? 1 : -1) * (q % 2 ? 0.75 : 0.25) * bWL);
    }
    for (let y = KEEL_Y + D.dy / 2; y < D.top; y += D.dy) {
      const b = halfBreadth(x, y);
      if (b <= 0 || y > railY(x)) continue;
      for (let q = 0; q < 4; q++) {
        xs.push(x);
        ys.push(y);
        zs.push((q < 2 ? 1 : -1) * (q % 2 ? 0.75 : 0.25) * b);
        vs.push((b / 2) * D.dx * D.dy);
        cols.push(s * 4 + q);
      }
    }
  }
  const n = xs.length;
  const cells = { n, x: Float32Array.from(xs), y: Float32Array.from(ys), z: Float32Array.from(zs), v: Float32Array.from(vs), col: Int32Array.from(cols), colX: Float32Array.from(colX), colZ: Float32Array.from(colZ), ncol: colX.length };
  // at rest upright on still water: the displaced volume, its centre, the waterplane
  let V = 0, bx = 0, by = 0;
  for (let i = 0; i < n; i++) {
    const f = Math.max(0, Math.min(1, (0 - (cells.y[i] - D.dy / 2)) / D.dy));
    const v = cells.v[i] * f;
    V += v;
    bx += v * cells.x[i];
    by += v * cells.y[i];
  }
  bx /= V;
  by /= V;
  let Awp = 0, Iwp = 0, IL = 0;
  for (let x = x0; x < x1; x += 0.25) {
    const b = halfBreadth(x, 0);
    Awp += 2 * b * 0.25;
    Iwp += (2 / 3) * b ** 3 * 0.25;
    IL += 2 * b * 0.25 * (x - bx) ** 2;
  }
  const BM = Iwp / V;
  const KM = by + BM;
  const M = RHO_SEA * V;
  const G = [bx, KM - D.GM, 0];
  const L = stemX(0) - sternX(0);
  const B = 2 * halfBreadth(0, 0);
  const T = -(KEEL_Y - KEEL_DEPTH);
  const I = { roll: M * (0.38 * B) ** 2, yaw: M * (0.26 * L) ** 2, pitch: M * (0.26 * L) ** 2 };
  const K = { h: RHO_SEA * GRAV * Awp, r: M * GRAV * D.GM, p: RHO_SEA * GRAV * IL };
  const A = D.added;
  const mass = { surge: M * (1 + A.surge), sway: M * (1 + A.sway), heave: M * (1 + A.heave), roll: I.roll * (1 + A.roll), yaw: I.yaw * (1 + A.yaw), pitch: I.pitch * (1 + A.pitch) };
  const C = { h: 2 * D.zeta.h * Math.sqrt(K.h * mass.heave), r: 2 * D.zeta.r * Math.sqrt(K.r * mass.roll), p: 2 * D.zeta.p * Math.sqrt(K.p * mass.pitch) };
  const periods = { heave: 2 * Math.PI * Math.sqrt(mass.heave / K.h), roll: 2 * Math.PI * Math.sqrt(mass.roll / K.r), pitch: 2 * Math.PI * Math.sqrt(mass.pitch / K.p) };
  const rudderX = sternX(-2) - 0.7;
  return { D, cells, V, M, G, B: [bx, by, 0], KB: by - (KEEL_Y - KEEL_DEPTH), BM, KM: KM - (KEEL_Y - KEEL_DEPTH), KG: G[1] - (KEEL_Y - KEEL_DEPTH), GM: D.GM, Awp, L, Bm: B, T, I, K, mass, C, periods, rudderX, eta: new Float32Array(colX.length), x0, x1 };
}

/** A body at (x, z) on the water at `level`, her bow towards yaw (rad, as the props renderer turns her). */
export function makeHullBody(H, { x = 0, z = 0, level = 0, yaw = 0 } = {}) {
  const b = { X: 0, Y: 0, Z: 0, yaw, roll: 0, pitch: 0, vx: 0, vy: 0, vz: 0, wr: 0, wy: 0, wp: 0, R: null };
  b.R = rot(yaw, 0, 0);
  const d = mulv(b.R, H.G);
  b.X = x + d[0];
  b.Y = level + d[1];
  b.Z = z + d[2];
  return b;
}

export const mulv = (R, v, o = [0, 0, 0]) => {
  const a = R[0] * v[0] + R[1] * v[1] + R[2] * v[2];
  const b = R[3] * v[0] + R[4] * v[1] + R[5] * v[2];
  const c = R[6] * v[0] + R[7] * v[1] + R[8] * v[2];
  o[0] = a;
  o[1] = b;
  o[2] = c;
  return o;
};
/** Rᵀ·v: a world vector in the ship's axes. */
export const mulvT = (R, v, o = [0, 0, 0]) => {
  const a = R[0] * v[0] + R[3] * v[1] + R[6] * v[2];
  const b = R[1] * v[0] + R[4] * v[1] + R[7] * v[2];
  const c = R[2] * v[0] + R[5] * v[1] + R[8] * v[2];
  o[0] = a;
  o[1] = b;
  o[2] = c;
  return o;
};

/** A point of the ship's frame in the world (the body's pose). */
export function shipToWorld(H, b, p, o = [0, 0, 0]) {
  const R = b.R;
  const lx = p[0] - H.G[0], ly = p[1] - H.G[1], lz = p[2] - H.G[2];
  o[0] = b.X + R[0] * lx + R[1] * ly + R[2] * lz;
  o[1] = b.Y + R[3] * lx + R[4] * ly + R[5] * lz;
  o[2] = b.Z + R[6] * lx + R[7] * ly + R[8] * lz;
  return o;
}

/** A world point in the ship's frame. */
export function worldToShip(H, b, p, o = [0, 0, 0]) {
  const d = [p[0] - b.X, p[1] - b.Y, p[2] - b.Z];
  mulvT(b.R, d, o);
  o[0] += H.G[0];
  o[1] += H.G[1];
  o[2] += H.G[2];
  return o;
}

/** The world velocity of a point of the ship's frame (her motion and turning). */
export function pointVelocity(H, b, p, o = [0, 0, 0]) {
  const w = mulv(b.R, [b.wr, b.wy, b.wp]);
  const d = mulv(b.R, [p[0] - H.G[0], p[1] - H.G[1], p[2] - H.G[2]]);
  o[0] = b.vx + w[1] * d[2] - w[2] * d[1];
  o[1] = b.vy + w[2] * d[0] - w[0] * d[2];
  o[2] = b.vz + w[0] * d[1] - w[1] * d[0];
  return o;
}

const tmp = [0, 0, 0];

/**
 * The forces of the sea on her this instant (world: force F, moment T about G), and her rudder's.
 * env: { level, waves (spectrum) | null, t, rudder (rad, + to port) }. Returns { F, T, V (m³ under) }.
 */
export function hullForces(H, b, env, F = [0, 0, 0], T = [0, 0, 0]) {
  const D = H.D;
  const c = H.cells;
  const R = b.R;
  const lvl = env.level ?? 0;
  const spec = env.waves?.waves?.length && env.waves.Hs > 0 ? env.waves : null;
  const t = env.t ?? 0;
  // the sea's height over each column (at the waterline's middle of it)
  const eta = H.eta;
  let amp = 0;
  if (spec) for (const w of spec.waves) amp += Math.abs(w.amp);
  // (a swell over something coming up under her: the kraken's, sim/swells.js; she rides it)
  const sw = env.swell ?? null;
  let swMax = 0;
  for (let k = 0; k < c.ncol; k++) {
    if (!spec && !sw) {
      eta[k] = lvl;
      continue;
    }
    shipToWorld(H, b, [c.colX[k], 0, c.colZ[k]], tmp);
    eta[k] = lvl + (spec ? waveHeight(spec, tmp[0], tmp[2], t) : 0);
    if (sw) {
      const s = sw(tmp[0], tmp[2]);
      eta[k] += s;
      if (s > swMax) swMax = s;
    }
  }
  amp += swMax;
  const [gx, gy, gz] = H.G;
  const dy = D.dy;
  let Fb = 0, tx = 0, tz = 0, V = 0;
  const hi = lvl + amp + dy;
  for (let i = 0; i < c.n; i++) {
    const lx = c.x[i] - gx, ly = c.y[i] - gy, lz = c.z[i] - gz;
    const wy = b.Y + R[3] * lx + R[4] * ly + R[5] * lz;
    if (wy - dy / 2 > hi) continue;
    let f = (eta[c.col[i]] - (wy - dy / 2)) / dy;
    if (f <= 0) continue;
    if (f > 1) f = 1;
    const v = c.v[i] * f;
    V += v;
    const wx = R[0] * lx + R[1] * ly + R[2] * lz;
    const wz = R[6] * lx + R[7] * ly + R[8] * lz;
    tx -= wz * v;
    tz += wx * v;
  }
  Fb = RHO_SEA * GRAV * V;
  F[0] = 0;
  F[1] = Fb - H.M * GRAV;
  F[2] = 0;
  T[0] = tx * RHO_SEA * GRAV;
  T[1] = 0;
  T[2] = tz * RHO_SEA * GRAV;
  // the water on the moving hull, in her own axes
  const ub = mulvT(R, [b.vx, b.vy, b.vz]);
  const u = ub[0], w = ub[1], v = ub[2];
  const L = H.L, Tdr = H.T;
  const half = 0.5 * RHO_SEA;
  const Fn = Math.abs(u) / Math.sqrt(GRAV * L);
  const Cw = D.Cw0 + D.Cw * Math.max(0, Fn - 0.11) ** 2;
  const fb = [0, 0, 0];
  const mb = [0, 0, 0];
  fb[0] = -half * D.wetted * (D.Cf + Cw) * u * Math.abs(u);
  // (crawling, under ~1.5 m/s: the eddies off her keel, rudder and stern, the waves her pitching
  // makes; the quadratic friction alone let her carry a knot or two for many minutes after rounding
  // up: a linear drag, her mass over `creep` s, fading out by 1.5 m/s so her pace under sail keeps)
  if (D.creep > 0) fb[0] -= (H.mass.surge / D.creep) * u * Math.max(0, 1 - Math.abs(u) / 1.5);
  const U = Math.hypot(u, v);
  const side = -half * L * Tdr * (D.Yv * U * v + D.Cdc * v * Math.abs(v));
  fb[2] = side;
  // (with way on the side force acts ahead of amidships: it turns her into the wind; drifting broadside, amidships)
  const xl = D.xLat * L * (Math.abs(u) / (Math.abs(u) + Math.abs(v) + 0.3));
  mb[1] += -xl * side; // r × F about y: z·Fx − x·Fz (at x = xl, z = 0)
  // heave, roll, pitch, yaw: damped (her heave on the world's vertical: damped along her own
  // axis, pitching in a seaway, its fore-and-aft share would push her along, a ship rowing herself)
  fb[1] = 0;
  mb[0] = -H.C.r * b.wr - D.rollDrag * half * L * Tdr * (H.Bm / 2) ** 3 * b.wr * Math.abs(b.wr);
  // (her pitching damped about the world's level athwartships axis, as her heave on the vertical:
  // damped about her own z, heeled, the share of her pitching about her tilted mast axis went
  // undamped, and a beam sea yawed her ±: hanging up to ~80 s in the wind when she wore, her boats
  // had to tow her head round. Her yaw, roll and pitch angles from her body's rates by the Euler
  // angles' own kinematics, stepHull)
  {
    const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
    const ow = mulv(R, [b.wr, b.wy, b.wp]);
    const pr = ow[0] * sy + ow[2] * cy;
    const tp = mulvT(R, [-H.C.p * pr * sy, 0, -H.C.p * pr * cy]);
    mb[0] += tp[0];
    mb[1] += tp[1];
    mb[2] = tp[2];
  }
  mb[1] += -D.Nr * half * Tdr * L ** 3 * Math.abs(u) * b.wy - D.Ndr * half * Tdr * (L ** 4 / 32) * b.wy * Math.abs(b.wy);
  // the rudder: the water at the stern (her way, her sway and her turning there), on its blade
  const rd = env.rudder ?? 0;
  const xr = H.rudderX - H.G[0];
  const ur = u * 0.9, vr = v + b.wy * -xr;
  const Vr2 = ur * ur + vr * vr;
  if (Vr2 > 1e-6) {
    const Vr = Math.sqrt(Vr2);
    // the flow past it (aft, the way the water goes relative to her): d; its chord aft from the post: ch
    const dx = -ur / Vr, dz = -vr / Vr;
    const chx = -Math.cos(rd), chz = Math.sin(rd);
    const cdot = chx * dx + chz * dz;
    const px = chx - cdot * dx, pz = chz - cdot * dz;
    const pl = Math.hypot(px, pz);
    // (the water from behind it, going astern or swaying across it as she rolls: the blade works the
    // other way round, its lift reversed with the flow; it does not scull her along)
    const back = cdot < 0;
    const alpha = back ? Math.atan2(pl, -cdot) : Math.atan2(pl, cdot);
    const AR = (2 * D.rudderSpan * D.rudderSpan) / D.rudderArea;
    const CLa = (2 * Math.PI * AR) / (AR + 2);
    const CL = alpha < 0.44 ? CLa * alpha : CLa * 0.44 * Math.max(0.55, 1 - (alpha - 0.44) * 1.2);
    const q = half * D.rudderArea * Vr2;
    const lift = q * CL;
    const drag = q * (0.02 + (CL * CL) / (Math.PI * AR) + 1.1 * Math.sin(alpha) ** 2);
    let fx = drag * dx, fz = drag * dz;
    if (pl > 1e-9) {
      const sg = back ? 1 : -1;
      fx += ((sg * px) / pl) * lift;
      fz += ((sg * pz) / pl) * lift;
    }
    fb[0] += fx;
    fb[2] += fz;
    const yr = -2.5 - H.G[1];
    mb[0] += yr * fz;
    mb[1] += -xr * fz;
    mb[2] += -yr * fx;
  }
  const fw = mulv(R, fb);
  const mw = mulv(R, mb);
  for (let k = 0; k < 3; k++) {
    F[k] += fw[k];
    T[k] += mw[k];
  }
  F[1] -= H.C.h * b.vy;
  return { F, T, V, u, v, w };
}

/**
 * Her motion for dt under the sea's forces (hullForces) and the others' (ext: world force F and
 * moment T about G, from the sails, the wind on her, the anchor's cable, the hold), sub-stepped.
 */
export function stepHull(H, b, dt, env, ext) {
  let left = dt;
  const F = [0, 0, 0], T = [0, 0, 0];
  while (left > 1e-6) {
    const h = Math.min(0.05, left);
    left -= h;
    b.R = rot(b.yaw, b.roll, b.pitch);
    const r = hullForces(H, b, env, F, T);
    const e = ext(b, h);
    for (let k = 0; k < 3; k++) {
      F[k] += e.F[k];
      T[k] += e.T[k];
    }
    // in her own axes, with the water's added mass on each
    const fb = mulvT(b.R, F);
    const tb = mulvT(b.R, T);
    const ab = [fb[0] / H.mass.surge, fb[1] / H.mass.heave, fb[2] / H.mass.sway];
    const aw = mulv(b.R, ab);
    b.vx += aw[0] * h;
    b.vy += aw[1] * h;
    b.vz += aw[2] * h;
    b.wr += (tb[0] / H.mass.roll) * h;
    b.wy += (tb[1] / H.mass.yaw) * h;
    b.wp += (tb[2] / H.mass.pitch) * h;
    b.X += b.vx * h;
    b.Y += b.vy * h;
    b.Z += b.vz * h;
    // (her angles from her body's rates: R = Ry(yaw)·Rx(roll)·Rz(pitch), so wr = ψ'·sinθ·cosφ + φ'·cosθ,
    // wy = ψ'·cosθ·cosφ − φ'·sinθ, wp = θ' − ψ'·sinφ; heeled, her rate about her own y is not her heading's)
    const sz = Math.sin(b.pitch), cz = Math.cos(b.pitch), sx = Math.sin(b.roll), cx = Math.max(0.2, Math.cos(b.roll));
    const dyaw = (b.wr * sz + b.wy * cz) / cx;
    b.roll += (b.wr * cz - b.wy * sz) * h;
    b.pitch += (b.wp + dyaw * sx) * h;
    b.yaw += dyaw * h;
    b.V = r.V;
  }
  b.R = rot(b.yaw, b.roll, b.pitch);
  return b;
}
