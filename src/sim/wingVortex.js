import RULES from '../files/rules/wingVortex.json' with { type: 'json' };
import WASH from '../files/rules/wingWash.json' with { type: 'json' };
import { flyerBeat } from './flyerLift.js';
import { birdWing } from './animals.js';
import { surfaceY } from './ground.js';
import { windProfile } from './wind.js';

/**
 * A flyer's trailing vortices in cruise (FEAT-364, WP-WASH3). A wing carrying its weight W = m g at V sheds two
 * counter-rotating vortices from its tips, rolled up b0 = (π / 4) span apart, with the circulation Γ0 = W / (ρ V b0)
 * (Kutta-Joukowski); between them the air goes down, outside them up. The pair sinks under its own induction at
 * w0 = Γ0 / (2π b0) (its time scale t0 = b0 / w0), each a Lamb-Oseen vortex (v = Γ / 2πr · (1 − e^(−r² / rc²))),
 * the circulation decaying as e^(−t / (decay t0)); near the ground its mirror images slow the sinking and spread
 * the pair apart; the weather's wind carries it. The dragon gliding at 20 m/s leaves Γ ~ 140 m²/s sinking at
 * ~2.6 m/s; a gull ~0.7 m²/s; a sparrow too little to count. The numbers: src/files/rules/wingVortex.json.
 *
 * The trail is a list of segment pairs (w.vortex.segs), one shed by each cruising flyer every RULES.every s (V ·
 * every long), at most RULES.maxSegments alive (the oldest dropped), from at most RULES.maxFlyers flyers (the
 * strongest): nothing at all while nothing flies on. Felt by the air grid as the wings' downwash is
 * (sim/wingAir.js): written into the awake cells each air step (stirVortexAir, sim/air.js: the grid's smoke and gas
 * swirl with it; at most RULES.grid.maxVisits cells looked at a step, the newest segments first), and added on read
 * by airAt (sim/airAt.js) wherever a segment is not written in already (cells asleep, outside the grid, over the
 * budget, the air on the GPU): so the dust (sim/groundDust.js), the sand (sim/sand.js) and the snow drift
 * (sim/snowDrift.js washDrift, its footprints: vortexSpots) feel it too.
 *
 *   trailPair(m, span, V)         { b0, gamma0, w0, t0, rc, tau, life } of a flyer of m kg, span m, at V m/s
 *   trailSources(w)               the flyers shedding a trail now [{ ref, p, v, V, mass, span, pair }]
 *   stepWingVortex(sim, dt)       each step (sim/simulation.js): the segments shed, sunk, spread, drifted, decayed
 *   vortexAt(w, p, out, skip)     the trail's air at p added into out [x, y, z] (skip: the segments written)
 *   stirVortexAir(w)              each air step (sim/air.js): into the awake cells' vx, vy, vz
 *   addVortexAir(w, p, o, a)      airAt's hook: into its { vx, vy, vz, speed } (a: its cell, −1 outside)
 *   vortexSpots(w)                the trail's footprints near the ground (sim/snowDrift.js washDrift)
 */
export const VORTEX = RULES;
const TWO_PI = Math.PI * 2;
const GR = RULES.grid;

/** The trailing pair of a flyer of m kg, span m across, at V m/s (null when too slow or weightless). */
export function trailPair(m, span, V) {
  if (!(m > 0) || !(span > 0) || !(V >= RULES.minV)) return null;
  const b0 = RULES.loadFactor * span;
  const gamma0 = (m * RULES.g) / (RULES.rho * V * b0);
  const w0 = gamma0 / (TWO_PI * b0);
  const t0 = b0 / w0;
  return { b0, gamma0, w0, t0, rc: RULES.core * span, tau: RULES.decay * t0, life: Math.min(RULES.maxLife, RULES.life * t0) };
}

/** The pair's sinking (down, m/s) and spreading (each vortex out, m/s) at circulation G, b apart, h over the ground (with its images). */
export function pairMotion(G, b, h) {
  const k = G / TWO_PI;
  if (!Number.isFinite(h)) return { sink: k / b, spread: 0 };
  const q = b * b + 4 * h * h;
  return { sink: Math.max(0, k * (1 / b - b / q)), spread: Math.max(0, k * (1 / (2 * h) - (2 * h) / q)) };
}

/** How far round a segment its swirl is felt (m). */
const reachOf = (s) => Math.max(s.rc * 2, Math.min(GR.maxReach, GR.reachB * s.b0, s.G / (TWO_PI * GR.minU)));

// each flyer's last place and time (its speed)
const LAST = new WeakMap();
function velOf(ref, p, now) {
  const L = LAST.get(ref);
  LAST.set(ref, { p: p.slice(), t: now });
  if (!L || !(now > L.t) || now - L.t > 1) return null;
  const dt = now - L.t;
  return [(p[0] - L.p[0]) / dt, (p[1] - L.p[1]) / dt, (p[2] - L.p[2]) / dt];
}

/** The flyers shedding a trail now: the dragons and phoenixes in the air, the birds cruising (RULES.birdAnims), the strongest few. */
export function trailSources(w) {
  const now = w.time ?? 0;
  const out = [];
  const add = (ref, p, v, mass, span) => {
    const V = Math.hypot(v[0], v[1], v[2]);
    const pair = trailPair(mass, span, V);
    if (pair && pair.gamma0 >= RULES.minGamma) out.push({ ref, p, v, V, mass, span, pair });
  };
  for (const [list, kind] of [[w.dragons, 'dragon'], [w.phoenixes, 'phoenix']]) {
    for (const o of list ?? []) {
      const b = flyerBeat(w, o, kind);
      if (!b?.airborne) {
        if (b) LAST.delete(o);
        continue;
      }
      const v = velOf(o, b.p, now);
      if (v) add(o, b.p, v, b.mass, (WASH.kinds[kind]?.span ?? 2) * (kind === 'dragon' ? o.k ?? 1 : 1));
    }
  }
  for (const a of w.animals ?? []) {
    if (!a.air || !a.p || !RULES.birdAnims.includes(a.anim)) continue;
    const B = birdWing(a);
    if (!B) continue;
    add(a, a.p, a.vel ?? velOf(a, a.p, now) ?? [0, 0, 0], B.kg, B.span);
  }
  if (out.length > RULES.maxFlyers) {
    out.sort((x, y) => y.pair.gamma0 - x.pair.gamma0);
    out.length = RULES.maxFlyers;
  }
  return out;
}

function stateOf(w) {
  return (w.vortex ??= { segs: [], t: 0, gatherT: 0, M: null, cells: [], stirT: -1e9, box: null });
}

/** A new segment pair shed by a flyer: centred behind it along its way, its tips b0 apart. */
function shed(w, f) {
  const P = f.pair;
  const h = Math.hypot(f.v[0], f.v[2]);
  const d = h > 1e-6 ? [f.v[0] / h, 0, f.v[2] / h] : [1, 0, 0];
  const L = Math.max(0.2, h * RULES.every);
  const c = [f.p[0] - d[0] * L * 0.5, f.p[1], f.p[2] - d[2] * L * 0.5];
  return { c, d, L, b: P.b0, b0: P.b0, G0: P.gamma0, G: P.gamma0, rc: P.rc, tau: P.tau, life: P.life, age: 0, gy: surfaceY(w, c[0], c[2], 0), written: false };
}

/** Each step: the cruising flyers shed their segments (every RULES.every s), the trail sinks, spreads, drifts and decays. */
export function stepWingVortex(sim, dt) {
  const w = sim.world ?? sim;
  if (!w || !(dt > 0)) return;
  const V = w.vortex;
  const flying = w.dragons?.length || w.phoenixes?.length || w.animals?.length;
  if (!flying && !V?.segs.length) return;
  const S = stateOf(w);
  const segs = S.segs;
  // the trail: sunk by its own induction (its images near the ground slowing it, spreading it), drifted, decayed
  const wind = w.windNow;
  let keep = 0;
  for (const s of segs) {
    s.age += dt;
    s.G = s.G0 * Math.exp(-s.age / s.tau);
    if (s.age > s.life || s.G < RULES.fadeGamma) continue;
    s.gy = surfaceY(w, s.c[0], s.c[2], s.gy);
    const h = Math.max(s.rc, s.c[1] - s.gy);
    const m = pairMotion(s.G, s.b, h);
    s.c[1] = Math.max(s.gy + s.rc, s.c[1] - m.sink * dt);
    s.b += 2 * m.spread * dt;
    if (wind) {
      const k = windProfile(h);
      s.c[0] += wind[0] * k * dt;
      s.c[2] += wind[1] * k * dt;
    }
    segs[keep++] = s;
  }
  segs.length = keep;
  // the flyers shedding, every RULES.every s
  S.gatherT += dt;
  if (flying && S.gatherT >= RULES.every) {
    S.gatherT = 0;
    for (const f of trailSources(w)) segs.push(shed(w, f));
    if (segs.length > RULES.maxSegments) segs.splice(0, segs.length - RULES.maxSegments);
  }
  // (the box round them all: airAt passes by at once outside it)
  if (!segs.length) {
    S.box = null;
    return;
  }
  const B = (S.box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  for (const s of segs) {
    const r = (s.R = reachOf(s)) + s.b / 2 + s.L;
    s.rad = r;
    for (let k = 0; k < 3; k++) {
      B[k] = Math.min(B[k], s.c[k] - r);
      B[k + 3] = Math.max(B[k + 3], s.c[k] + r);
    }
  }
}

const _rel = [0, 0, 0];
/** One vortex line (its point q, its axis ±d) at p: Lamb-Oseen, × hat, added into out (core rc). */
function lineAt(s, q, sign, p, axial, rc, hat, out) {
  const d = s.d;
  _rel[0] = p[0] - q[0] - axial * d[0];
  _rel[1] = p[1] - q[1];
  _rel[2] = p[2] - q[2] - axial * d[2];
  const r2 = _rel[0] * _rel[0] + _rel[1] * _rel[1] + _rel[2] * _rel[2];
  if (r2 > s.R * s.R || r2 < 1e-10) return;
  const r = Math.sqrt(r2);
  let u = (s.G / (TWO_PI * r)) * (1 - Math.exp(-r2 / (rc * rc)));
  if (u > GR.maxU) u = GR.maxU;
  const k = (sign * hat * u) / r;
  // (axis × rel, the axis ±d level)
  out[0] += k * (-d[2] * _rel[1]);
  out[1] += k * (d[2] * _rel[0] - d[0] * _rel[2]);
  out[2] += k * (d[0] * _rel[1]);
}

const _q = [0, 0, 0];
/** One segment pair's swirl at p (core at least rcMin) into out: the left tip turning +d, the right −d (down between), their images under the ground. */
function segAt(s, p, out, rcMin = 0) {
  const dx = p[0] - s.c[0], dy = p[1] - s.c[1], dz = p[2] - s.c[2];
  if (dx * dx + dy * dy + dz * dz > s.rad * s.rad) return;
  const axial = dx * s.d[0] + dz * s.d[2];
  const hat = 1 - Math.abs(axial) / s.L;
  if (hat <= 0) return;
  const rc = Math.max(s.rc, rcMin);
  const half = s.b / 2;
  // (right of its way: (−dz, 0, dx))
  const rx = -s.d[2] * half, rz = s.d[0] * half;
  const img = s.c[1] - s.gy < s.R;
  for (const side of [-1, 1]) {
    _q[0] = s.c[0] + side * rx;
    _q[1] = s.c[1];
    _q[2] = s.c[2] + side * rz;
    const sign = -side; // (the left tip about +d, the right about −d)
    lineAt(s, _q, sign, p, axial, rc, hat, out);
    if (img) {
      _q[1] = 2 * s.gy - s.c[1];
      lineAt(s, _q, -sign, p, axial, rc, hat, out);
    }
  }
}

/** The trail's air at p (m/s) added into out [x, y, z]; skip: leave out the segments written into the grid. */
export function vortexAt(w, p, out, skip = false, rcMin = 0) {
  const S = w?.vortex;
  const B = S?.box;
  if (!B || p[0] < B[0] || p[1] < B[1] || p[2] < B[2] || p[0] > B[3] || p[1] > B[4] || p[2] > B[5]) return out;
  for (const s of S.segs) if (!(skip && s.written)) segAt(s, p, out, rcMin);
  return out;
}

/** Each air step (sim/air.js, after the wings' wash): the trail into the awake cells, the newest segments first, at most RULES.grid.maxVisits cells looked at. */
export function stirVortexAir(w) {
  const S = w.vortex;
  if (!S || (!S.segs.length && !S.cells.length)) return;
  if (!w.NA || !w.vx) return;
  if (!S.M || S.M.length !== w.NA) (S.M = new Uint8Array(w.NA)), (S.cells.length = 0);
  const { M, cells } = S;
  for (const a of cells) M[a] = 0;
  cells.length = 0;
  S.stirT = w.time ?? 0;
  const { anx, any, anz, ah, vx, vy, vz, occ } = w;
  const awake = w.airAwake;
  const P = [0, 0, 0], v = [0, 0, 0];
  let visits = 0;
  for (let i = S.segs.length - 1; i >= 0; i--) {
    const s = S.segs[i];
    s.written = false;
    const lat = s.b / 2 + s.R;
    const hx = Math.abs(s.d[0]) * s.L + Math.abs(s.d[2]) * lat, hz = Math.abs(s.d[2]) * s.L + Math.abs(s.d[0]) * lat;
    const x0 = Math.max(0, Math.floor((s.c[0] - hx) / ah)), x1 = Math.min(anx - 1, Math.floor((s.c[0] + hx) / ah));
    const y0 = Math.max(0, Math.floor((s.c[1] - s.R) / ah)), y1 = Math.min(any - 1, Math.floor((s.c[1] + s.R) / ah));
    const z0 = Math.max(0, Math.floor((s.c[2] - hz) / ah)), z1 = Math.min(anz - 1, Math.floor((s.c[2] + hz) / ah));
    if (x1 < x0 || y1 < y0 || z1 < z0) continue;
    const n = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
    if (visits + n > GR.maxVisits) continue;
    visits += n;
    s.written = true;
    for (let az = z0; az <= z1; az++) {
      P[2] = (az + 0.5) * ah;
      for (let ay = y0; ay <= y1; ay++) {
        P[1] = (ay + 0.5) * ah;
        for (let ax = x0; ax <= x1; ax++) {
          const a = ax + anx * (ay + any * az);
          if (awake && !awake[a]) continue;
          const open = 1 - occ[a];
          if (open <= 0.05) continue;
          P[0] = (ax + 0.5) * ah;
          v[0] = v[1] = v[2] = 0;
          segAt(s, P, v, ah / 2);
          if (Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) < GR.minU) continue;
          vx[a] += v[0] * open;
          vy[a] += (ay === 0 && v[1] < 0 ? 0 : v[1]) * open;
          vz[a] += v[2] * open;
          if (!M[a]) {
            M[a] = 1;
            cells.push(a);
          }
        }
      }
    }
  }
}

const _v = [0, 0, 0];
/** airAt's hook (sim/airAt.js): the trail's air into its { vx, vy, vz, speed }; a: the cell (−1 outside the grid): the segments written there left out. */
export function addVortexAir(w, p, o, a = -1) {
  const S = w.vortex;
  if (!S?.box) return o;
  const carried = a >= 0 && !!S.M?.[a] && (w.time ?? 0) - S.stirT < WASH.grid.trust && !(w.airAwake && !w.airAwake[a]);
  _v[0] = _v[1] = _v[2] = 0;
  vortexAt(w, p, _v, carried);
  if (_v[0] === 0 && _v[1] === 0 && _v[2] === 0) return o;
  o.vx += _v[0];
  o.vy += _v[1];
  o.vz += _v[2];
  o.speed = Math.hypot(o.vx, o.vy, o.vz);
  return o;
}

/** The trail's footprints near the ground, as washes (sim/snowDrift.js washDrift): at most RULES.snow.maxSpots. */
export function vortexSpots(w) {
  const segs = w.vortex?.segs;
  if (!segs?.length) return [];
  const low = segs.filter((s) => s.c[1] - s.gy < RULES.snow.groundB * s.b0);
  const n = RULES.snow.maxSpots;
  const st = Math.max(1, Math.ceil(low.length / n));
  const out = [];
  for (let i = low.length - 1; i >= 0 && out.length < n; i -= st) {
    const s = low[i];
    out.push({ kind: 'vortex', p: [s.c[0], s.gy, s.c[2]], air: { type: 'vortex', R: (s.b / 2 + (s.R ?? reachOf(s))) / 5 } });
  }
  return out;
}
