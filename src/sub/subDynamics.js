import { rot, G as GRAV, RHO_SEA, waveHeight } from '../sim/buoyancy.js';
import { mulv, mulvT } from '../ship/hullDynamics.js';
import { SUB, outerHalf, outerTop, outerBottom, hullFull } from './subLayout.js';

/**
 * The submarine's hull as a rigid body in six degrees of freedom, in the sea and under it
 * (src/sub/subLayout.js her shape; src/sub/subSim.js her tanks, controls and orders on it).
 *
 * Archimedes as the frigate's hull (src/ship/hullDynamics.js) and the boats' (sim/buoyancy.js)
 * have it: her watertight envelope (the outer hull: pressure hull and main ballast tanks; the
 * conning tower's own cylinder) cut into cells a metre long and half a metre high, four across
 * (~3 300), each pushing up ρ·g·(its volume under the sea there) at its place, the sea's height
 * over each column from the weather's waves (sim/buoyancy.js waveHeight, the waves render/ocean.js
 * draws). Deep (every cell under the lowest trough) the sum is the whole envelope at its centre:
 * one force, no cells to visit.
 *
 * Her weight: the boat dry (hull, machinery, battery, fuel, stores, crew: ρ·(V₀ − the trim water)
 * so that, her main ballast tanks blown, she floats on her waterline, 5 m draught) at G, and the
 * water in each tank at the tank (src/sub/subSim.js): flooding the main ballast tanks (their
 * volume is her reserve buoyancy, the envelope over her waterline, ~12 %) makes her neutral, the
 * regulating tank trims it, the trim tanks fore and aft level her, the negative tank makes her
 * heavy to get down fast; the sea through a hole in the pressure hull a weight where it lies. G is
 * set for a metacentric height of 0.35 m surfaced; submerged G is under the centre of the envelope
 * (BG ~0.3 m): she rights herself as a pendulum does.
 *
 * The water on the moving hull (body axes u forward, w up, v to port), relative to the current:
 *  - ahead: ½·ρ·CdA·u|u|, CdA 4 m² deep (skin friction on ~1 000 m²); surfaced less wetted but the
 *    waves she makes (steeply more past a Froude number of 0.2); a linear creep at a crawl;
 *  - across and up and down: a long body of revolution as a wing of low aspect ratio,
 *    ½·ρ·L·D·(Yv·|U|·v + Cdc·v|v|), acting ahead of amidships with way on (the Munk moment: a hull
 *    alone is unstable in yaw and pitch; her fins aft are what keep her straight);
 *  - the foils: the bow planes (forward, ±1.5 m out from the hull), the stern planes and the
 *    rudder (aft of the screws) with the fixed fins they are hinged to, each lift ½·ρ·A·u²·CL(α),
 *    α the local flow's angle (her way, her heave or sway there, her pitching or turning) plus the
 *    blade's deflection, stalling past ~26°;
 *  - turning, pitching, rolling: damped (the cross-flow along her, the bilge keels' roll drag).
 * Added masses: ahead 5 %, across and heave 90 %; inertias with the water moved.
 *
 * State (world: y up; as hullDynamics): X, Y, Z (G), yaw, roll, pitch (bow up +), vx, vy, vz, wr,
 * wy, wp. Controls: thrust (N along her axis at the screws), rudder (rad, + turns her yaw +), bow
 * and stern planes (rad, + rise: bow up), and the weights (ext.loads: [{ at (her frame), m (kg) }]).
 *
 *   makeSubModel()                  her cells, hydrostatics, mass, tanks' sizes → H
 *   makeSubBody(H, { x, z, level, yaw, depth })   a body (depth: her keel's under the level; 0 surfaced)
 *   subForces(H, b, env, F, T)      the sea's forces this instant (world F, moment T about G)
 *   stepSub(H, b, dt, env, ext)     her motion for dt (sub-stepped at 0.05 s)
 *   subToWorld(H, b, p) / worldToSub(H, b, p)   points of her frame ⇄ the world
 */
export const SUB_DYN = {
  dx: 1.0,
  dy: 0.5,
  GM: 0.35,
  CdA: 4.0, // m²: deep, skin friction
  CdAsurf: 2.7, // surfaced: less of her wetted
  Cw: 9, // the waves she makes: CdAsurf + Cw·max(0, Fn − 0.2)²·L·D/100
  creep: 60, // s
  Yv: 0.32,
  Cdc: 0.75,
  xLat: 0.1, // × L: the cross-flow's centre ahead of G with way on (her Munk moment)
  Nr: 0.035,
  Ndr: 0.5,
  rollZeta: 0.12,
  rollDrag: 2.5,
  bowPlanes: { area: 3.2, x: SUB.bowPlanes.x, y: SUB.bowPlanes.y },
  sternPlanes: { area: 3.4, fixed: 4.0, x: SUB.sternPlanes.x, y: SUB.sternPlanes.y },
  rudder: { area: 3.0, fixed: 2.6, x: SUB.rudder.x, y: -2.1 },
  sail: { area: 30, x: -0.6, y: 3.6 }, // the sail as a fin (its side area: a snap roll in a hard turn)
  CLa: 3.2, // per rad: low-aspect foils
  stall: 0.45,
  added: { surge: 0.05, sway: 0.9, heave: 0.9, roll: 0.1, yaw: 0.8, pitch: 0.8 },
};

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Her cells (the frame: SUB's), the envelope's volume and centre, the waterline's, mass, G, inertia and the tanks. */
export function makeSubModel(o = {}) {
  const D = { ...SUB_DYN, ...o };
  const xs = [], ys = [], zs = [], vs = [], cols = [];
  const colX = [], colZ = [];
  let s = 0;
  const addCol = (x, b) => {
    for (let q = 0; q < 4; q++) {
      colX.push(x);
      colZ.push((q < 2 ? 1 : -1) * (q % 2 ? 0.75 : 0.25) * b);
    }
  };
  for (let x = SUB.x0 + D.dx / 2; x < SUB.x1; x += D.dx, s++) {
    const bw = Math.max(0.05, outerHalf(x, SUB.AXIS));
    addCol(x, bw);
    const y0 = outerBottom(x), y1 = outerTop(x);
    if (hullFull(x) <= 0.02) continue;
    for (let y = y0 + D.dy / 2; y < y1; y += D.dy) {
      const b = outerHalf(x, y);
      if (b <= 0) continue;
      for (let q = 0; q < 4; q++) {
        xs.push(x);
        ys.push(y);
        zs.push((q < 2 ? 1 : -1) * (q % 2 ? 0.75 : 0.25) * b);
        vs.push((b / 2) * D.dx * Math.min(D.dy, y1 - (y - D.dy / 2)));
        cols.push(s * 4 + q);
      }
    }
  }
  // the conning tower's pressure cylinder over the hull (its own cells, half a metre long)
  const C = SUB.ct;
  for (let x = C.x - C.r + 0.25; x < C.x + C.r; x += 0.5, s++) {
    const b = Math.sqrt(Math.max(0, C.r * C.r - (x - C.x) ** 2));
    addCol(x, b);
    for (let y = outerTop(x) + D.dy / 2; y < C.y1; y += D.dy) {
      for (let q = 0; q < 4; q++) {
        xs.push(x);
        ys.push(y);
        zs.push((q < 2 ? 1 : -1) * (q % 2 ? 0.75 : 0.25) * b);
        vs.push((b / 2) * 0.5 * D.dy);
        cols.push(s * 4 + q);
      }
    }
  }
  const n = xs.length;
  const cells = { n, x: Float32Array.from(xs), y: Float32Array.from(ys), z: Float32Array.from(zs), v: Float32Array.from(vs), col: Int32Array.from(cols), colX: Float32Array.from(colX), colZ: Float32Array.from(colZ), ncol: colX.length };
  // the whole envelope; under her waterline (surfaced: y < 0)
  let Ve = 0, ex = 0, ey = 0, V0 = 0, bx = 0, by = 0, yTop = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = cells.v[i];
    Ve += v;
    ex += v * cells.x[i];
    ey += v * cells.y[i];
    const f = Math.max(0, Math.min(1, (0 - (cells.y[i] - D.dy / 2)) / D.dy));
    V0 += v * f;
    bx += v * f * cells.x[i];
    by += v * f * Math.min(cells.y[i], 0);
    yTop = Math.max(yTop, cells.y[i] + D.dy / 2);
  }
  ex /= Ve;
  ey /= Ve;
  bx /= V0;
  by /= V0;
  // the waterplane surfaced: its area and moments
  let Awp = 0, Iwp = 0, IL = 0;
  for (let x = SUB.x0; x < SUB.x1; x += 0.25) {
    const b = outerHalf(x, 0);
    Awp += 2 * b * 0.25;
    Iwp += (2 / 3) * b ** 3 * 0.25;
    IL += 2 * b * 0.25 * (x - bx) ** 2;
  }
  // the tanks (her frame; cap m³): the main ballast tanks (their volume: her reserve buoyancy, the
  // envelope over the waterline), the regulating, trim and negative tanks
  const Vmbt = Ve - V0;
  const A = SUB.AXIS;
  const tanks = {
    mbtFore: { cap: 0, at: [27.5, A, 0], kind: 'mbt' },
    mbtMid: { cap: 0, at: [0, A - 0.7, 0], kind: 'mbt' },
    mbtAft: { cap: 0, at: [-27.5, A, 0], kind: 'mbt' },
    regulating: { cap: 12, at: [-1.0, A - 2.2, 0], kind: 'trim', base: 6 },
    trimFore: { cap: 7, at: [24.5, A - 1.6, 0], kind: 'trim', base: 3.5 },
    trimAft: { cap: 7, at: [-24.5, A - 1.6, 0], kind: 'trim', base: 3.5 },
    negative: { cap: 5, at: [8.0, A - 2.3, 0], kind: 'negative', base: 0 },
  };
  // (the main ballast split so that, flooded, she is level as well as neutral: their water's centre
  // under the envelope's less the waterline's)
  const need = (Ve * ex - V0 * bx) / Vmbt; // the MBT water's centre x
  const share = 0.36;
  const fa = Math.max(-share, Math.min(share, need / 27.5)); // fore − aft
  tanks.mbtFore.cap = Vmbt * (share + fa) / 2;
  tanks.mbtAft.cap = Vmbt * (share - fa) / 2;
  tanks.mbtMid.cap = Vmbt * (1 - share);
  // the trim water at its base (its weight in the dry boat's balance)
  let Vt = 0, tx = 0, ty = 0;
  for (const t of Object.values(tanks))
    if (t.base) {
      Vt += t.base;
      tx += t.base * t.at[0];
      ty += t.base * t.at[1];
    }
  const Mdry = RHO_SEA * (V0 - Vt);
  // G (dry): level surfaced on her waterline, GM as wanted
  const BM = Iwp / V0;
  const KMy = by + BM;
  const Gs = [bx, KMy - D.GM];
  const G = [(Gs[0] * V0 - tx) / (V0 - Vt), (Gs[1] * V0 - ty) / (V0 - Vt), 0];
  // submerged (MBTs full): G and the envelope's centre
  let gsx = G[0] * (V0 - Vt) + tx, gsy = G[1] * (V0 - Vt) + ty;
  for (const t of [tanks.mbtFore, tanks.mbtMid, tanks.mbtAft]) {
    gsx += t.cap * t.at[0];
    gsy += t.cap * t.at[1];
  }
  gsx /= Ve;
  gsy /= Ve;
  const M = Mdry; // (the body's own mass; the water in the tanks is a load on it)
  const Mfull = RHO_SEA * Ve;
  const Lb = SUB.L, Db = 2 * SUB.Bo;
  const I = { roll: Mfull * 2.3 ** 2, yaw: Mfull * (0.25 * Lb) ** 2, pitch: Mfull * (0.25 * Lb) ** 2 };
  const Ad = D.added;
  const mass = { surge: Mfull * (1 + Ad.surge), sway: Mfull * (1 + Ad.sway), heave: Mfull * (1 + Ad.heave), roll: I.roll * (1 + Ad.roll), yaw: I.yaw * (1 + Ad.yaw), pitch: I.pitch * (1 + Ad.pitch) };
  const Kroll = Mfull * GRAV * 0.3;
  const Croll = 2 * D.rollZeta * Math.sqrt(Kroll * mass.roll);
  return {
    D, cells, Ve, E: [ex, ey, 0], V0, B: [bx, by, 0], BM, KM: KMy, GM: D.GM, Awp, IL, Vmbt, M, Mdry, Mfull, G, Gsub: [gsx, gsy, 0], BGsub: ey - gsy,
    L: Lb, Dm: Db, I, mass, Croll, tanks, yTop, yBot: SUB.AXIS - SUB.Cdown, eta: new Float32Array(colX.length),
  };
}

/** A body at (x, z), her bow towards yaw, her keel `depth` m under the level (0: surfaced, her tanks blown). */
export function makeSubBody(H, { x = 0, z = 0, level = 0, yaw = 0, depth = 0 } = {}) {
  const b = { X: 0, Y: 0, Z: 0, yaw, roll: 0, pitch: 0, vx: 0, vy: 0, vz: 0, wr: 0, wy: 0, wp: 0, R: null };
  b.R = rot(yaw, 0, 0);
  const d = mulv(b.R, H.G);
  b.X = x + d[0];
  // (surfaced: her waterline on the level; dived: her keel at the depth)
  const sink = depth > SUB.draught ? depth - SUB.draught : 0;
  b.Y = level - sink + d[1];
  b.Z = z + d[2];
  return b;
}

/** A point of her frame in the world. */
export function subToWorld(H, b, p, o = [0, 0, 0]) {
  const R = b.R;
  const lx = p[0] - H.G[0], ly = p[1] - H.G[1], lz = p[2] - H.G[2];
  o[0] = b.X + R[0] * lx + R[1] * ly + R[2] * lz;
  o[1] = b.Y + R[3] * lx + R[4] * ly + R[5] * lz;
  o[2] = b.Z + R[6] * lx + R[7] * ly + R[8] * lz;
  return o;
}
/** A world point in her frame. */
export function worldToSub(H, b, p, o = [0, 0, 0]) {
  const d = [p[0] - b.X, p[1] - b.Y, p[2] - b.Z];
  mulvT(b.R, d, o);
  o[0] += H.G[0];
  o[1] += H.G[1];
  o[2] += H.G[2];
  return o;
}
/** A world vector in her axes / hers in the world's. */
export { mulv, mulvT };

/** The sea's surface height (over the level) at (x, z): its waves. */
function etaAt(spec, x, z, t) {
  return spec ? waveHeight(spec, x, z, t) : 0;
}

/** A foil's lift (N, along its normal) in the local flow: q·A·CL, α = deflection − the flow's angle onto it; stalling. */
function foilLift(D, A, u, across, defl) {
  const U2 = u * u + across * across;
  if (U2 < 1e-6) return 0;
  const sgn = u >= 0 ? 1 : -1;
  let a = defl * sgn - Math.atan2(across, Math.abs(u));
  // (past the stall: the lift falls off and holds at half)
  const st = D.stall;
  const CL = Math.abs(a) < st ? D.CLa * a : Math.sign(a) * D.CLa * st * Math.max(0.5, 1 - (Math.abs(a) - st) * 1.4);
  return 0.5 * RHO_SEA * A * U2 * CL * sgn;
}

/**
 * The sea's forces on her this instant (world F, moment T about G). env: { level, waves (a
 * spectrum) | null, t, current: [vx, vz] (the water's own way), rudder, bow, stern (rad), thrust (N),
 * fins (false: no foils) }. Returns { F, T, V (m³ under), u, v, w, under (all under the troughs) }.
 */
export function subForces(H, b, env, F = [0, 0, 0], T = [0, 0, 0]) {
  const D = H.D;
  const c = H.cells;
  const R = b.R;
  const lvl = env.level ?? 0;
  const spec = env.waves?.waves?.length && env.waves.Hs > 0 ? env.waves : null;
  const t = env.t ?? 0;
  let amp = 0;
  if (spec) for (const w of spec.waves) amp += Math.abs(w.amp);
  const [gx, gy, gz] = H.G;
  // (her highest point: the conning tower's top, as heeled and pitched as she is: under every trough?)
  const topW = b.Y + R[4] * (H.yTop - gy) + Math.abs(R[3]) * 34 + Math.abs(R[5]) * 3.5;
  let V = 0, tx = 0, tz = 0;
  const under = topW < lvl - amp - 0.05;
  if (under) {
    // deep: the whole envelope at its centre
    V = H.Ve;
    const lx = H.E[0] - gx, ly = H.E[1] - gy, lz = H.E[2] - gz;
    const wx = R[0] * lx + R[1] * ly + R[2] * lz;
    const wz = R[6] * lx + R[7] * ly + R[8] * lz;
    tx = -wz * V;
    tz = wx * V;
  } else {
    const eta = H.eta;
    const p = [0, 0, 0];
    for (let k = 0; k < c.ncol; k++) {
      if (!spec) {
        eta[k] = lvl;
        continue;
      }
      subToWorld(H, b, [c.colX[k], 0, c.colZ[k]], p);
      eta[k] = lvl + etaAt(spec, p[0], p[2], t);
    }
    const dy = D.dy;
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
  }
  const Fb = RHO_SEA * GRAV * V;
  F[0] = 0;
  F[1] = Fb - H.M * GRAV;
  F[2] = 0;
  T[0] = tx * RHO_SEA * GRAV;
  T[1] = 0;
  T[2] = tz * RHO_SEA * GRAV;
  // the water on the moving hull, in her axes, relative to the current
  const cur = env.current ?? null;
  const rv = [b.vx - (cur?.[0] ?? 0), b.vy, b.vz - (cur?.[1] ?? 0)];
  const ub = mulvT(R, rv);
  const u = ub[0], w = ub[1], v = ub[2];
  const L = H.L, Dm = H.Dm;
  const half = 0.5 * RHO_SEA;
  // how near the surface she is (1 surfaced, 0 two diameters down): the waves she makes
  const keelDepth = lvl - (b.Y + R[4] * (SUB.AXIS - SUB.Cdown - gy));
  const surf = 1 - smooth(SUB.draught + 1, SUB.draught + 12, keelDepth);
  const Fn = Math.abs(u) / Math.sqrt(GRAV * L);
  const CdA = D.CdA * (1 - surf) + surf * (D.CdAsurf + D.Cw * Math.max(0, Fn - 0.2) ** 2 * ((L * Dm) / 100));
  const fb = [0, 0, 0];
  const mb = [0, 0, 0];
  fb[0] = -half * CdA * u * Math.abs(u);
  if (D.creep > 0) fb[0] -= (H.mass.surge / D.creep) * u * Math.max(0, 1 - Math.abs(u) / 1.5);
  // across (v: to port) and up (w): the hull as a long body; its centre ahead of G with way on
  const U = Math.hypot(u, v, w);
  const LD = L * Dm * 0.8;
  const side = -half * LD * (D.Yv * U * v + D.Cdc * v * Math.abs(v));
  const lift = -half * LD * (D.Yv * U * w + D.Cdc * 1.2 * w * Math.abs(w));
  fb[2] += side;
  fb[1] += lift;
  const xl = D.xLat * L * (Math.abs(u) / (Math.abs(u) + Math.abs(v) + Math.abs(w) + 0.3));
  // (moments about her axes at x = xl: yaw M_y = −x·F_z, pitch M_z = x·F_y)
  mb[1] += -xl * side;
  mb[2] += xl * lift;
  // turning, pitching: the cross-flow along her; rolling: damped
  const wyb = b.wy, wpb = b.wp;
  mb[1] += -D.Nr * half * Dm * L ** 3 * Math.abs(u) * wyb - D.Ndr * half * Dm * (L ** 4 / 32) * wyb * Math.abs(wyb);
  mb[2] += -D.Nr * half * Dm * L ** 3 * Math.abs(u) * wpb - D.Ndr * half * Dm * (L ** 4 / 32) * wpb * Math.abs(wpb);
  mb[0] += -H.Croll * b.wr - D.rollDrag * half * L * Dm * (Dm / 2) ** 3 * b.wr * Math.abs(b.wr);
  if (env.fins !== false) {
    // the foils, each in the flow where it is (her way; her heave or sway there from her pitching or turning)
    const gxx = H.G[0];
    // bow planes (+ rise: lift up at the bow)
    {
      const P = D.bowPlanes;
      const dxp = P.x - gxx;
      const ww = w + wpb * dxp;
      const Lf = foilLift(D, P.area, u, ww, env.bow ?? 0) * (1 - 0.6 * surf * smooth(SUB.draught + 1, SUB.draught - 1, keelDepth + 0));
      fb[1] += Lf;
      mb[2] += dxp * Lf;
    }
    // stern planes with their fixed fins (+ rise: the trailing edge up, a force down aft: the bow up)
    {
      const P = D.sternPlanes;
      const dxp = P.x - gxx;
      const ww = w + wpb * dxp;
      const Lf = foilLift(D, P.area, u, ww, -(env.stern ?? 0)) + foilLift(D, P.fixed, u, ww, 0);
      fb[1] += Lf;
      mb[2] += dxp * Lf;
    }
    // the rudder with its skeg (+: a force to port aft, her yaw turned +)
    {
      const P = D.rudder;
      const dxp = P.x - gxx;
      const vv = v - wyb * dxp;
      const Lf = foilLift(D, P.area, u, vv, env.rudder ?? 0) + foilLift(D, P.fixed, u, vv, 0);
      fb[2] += Lf;
      mb[1] += -dxp * Lf;
      mb[0] += (P.y - H.G[1]) * Lf;
    }
    // the sail: a fin high over G (in a hard turn the side force on it rolls her)
    {
      const P = D.sail;
      const dxp = P.x - gxx;
      const vv = v - wyb * dxp + b.wr * (P.y - H.G[1]);
      const Lf = foilLift({ ...D, CLa: 1.6 }, P.area, u, vv, 0) * (1 - surf);
      fb[2] += Lf;
      mb[1] += -dxp * Lf;
      mb[0] += (P.y - H.G[1]) * Lf;
    }
  }
  // the screws: thrust along her axis, at the shafts (under G: a little pitch)
  if (env.thrust) {
    fb[0] += env.thrust;
    mb[2] += -(SUB.props[0].y - H.G[1]) * env.thrust;
  }
  const fw = mulv(R, fb);
  const mw = mulv(R, mb);
  for (let k = 0; k < 3; k++) {
    F[k] += fw[k];
    T[k] += mw[k];
  }
  return { F, T, V, u, v, w, under, keelDepth, surf };
}

/**
 * Her motion for dt under the sea's forces (subForces) and the others' (ext(b, h) → { F, T }:
 * the tanks' water, the flooding, the bottom, a blow), sub-stepped at 0.05 s.
 */
export function stepSub(H, b, dt, env, ext) {
  let left = dt;
  const F = [0, 0, 0], T = [0, 0, 0];
  let r = null;
  while (left > 1e-6) {
    const h = Math.min(0.05, left);
    left -= h;
    b.R = rot(b.yaw, b.roll, b.pitch);
    r = subForces(H, b, env, F, T);
    const e = ext ? ext(b, h) : null;
    if (e) for (let k = 0; k < 3; k++) {
      F[k] += e.F[k];
      T[k] += e.T[k];
    }
    const fb = mulvT(b.R, F);
    const tb = mulvT(b.R, T);
    // (the water in her tanks moves with her: it is mass too)
    const mw = e?.mWater ?? 0;
    const ab = [fb[0] / (H.mass.surge + mw), fb[1] / (H.mass.heave + mw), fb[2] / (H.mass.sway + mw)];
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
    b.roll += b.wr * h;
    b.pitch += b.wp * h;
    b.yaw += b.wy * h;
    b.V = r.V;
  }
  b.R = rot(b.yaw, b.roll, b.pitch);
  b.last = r;
  return b;
}
