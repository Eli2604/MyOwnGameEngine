import { boatsOf } from './cetaceans.js';
import { pushSpray } from './hullSpray.js';
import { waterBody } from './waterBody.js';
import SEA from '../files/rules/seaDisplace.json' with { type: 'json' };

/**
 * Moving through water (PLAN3 DD): the waves a body makes going through it, on one height field
 * round the eye, and the splashes it throws.
 *
 *  - The field (w.wake): a square of WAKE.n² cells WAKE.cell m across (40 m) round where the eye
 *    looks (w.wakeFocus, set by the renderer; in node the first body moving in the water), its
 *    surface's rise η over the water's own level (ponds, rivers, the run-off's sheet, the sea:
 *    whatever lies there), stepped as shallow water's linear wave equation
 *    η_tt = c²∇²η − γ η_t, c = √(g·min(h, WAKE.hDisp)) by the depth h there. The banks are walls
 *    (the wave turned back), the water by them damped (WAKE.shore): a little of a wave comes back
 *    off a bank, most of it dies on it; the window's edges a sponge (no wave comes back off them).
 *    The shallows slow the waves (they bend towards the bank) and a sheet a centimetre deep
 *    damps them in a few tenths of a second.
 *  - The bodies (wakeBody: a man wading, running, swimming; a car or a tank in a ford; a boat):
 *    each step the surface in front of it is pushed up to its bow wave and the water behind it
 *    drawn down (the stern's trough), over its beam and length. The bow wave's height is the
 *    stagnation head of its speed, a share of V²/2g (bowWave), no more than its depth allows.
 *    Going faster than the waves (V > c) the waves it sheds fall behind it in a V, its half
 *    angle asin(c/V) (narrower the faster, and the shallower the water); slower, rings run out
 *    ahead of it. (Kelvin's 19.5° of deep water needs dispersion, which this field has not: the
 *    deep water's waves are taken at the speed of WAKE.hDisp's, so a runner's V and a launch's are
 *    near Kelvin's, a fast boat's narrower: wakeHalfAngle has Havelock's angle for reference.)
 *  - Splashes (legSplash, armSplash, wheelSheet): a runner's feet throwing water up at each
 *    stride, by his speed and the depth; a swimmer's arms at each stroke; a sheet of spray off
 *    each side of a vehicle's wheels or tracks. Into the splashes' crown pool (w.splashFx:
 *    render/cetaceans.js) and the spray's (w.waveImpacts 'splash': render/waveSpray.js).
 *
 *  - Big bodies (sim/seaDisplace.js, FEAT-265: the kraken, a ship going down): their pieces pressed
 *    in as sources (wakeSource): the water a piece through the surface pushes out laid on a ring
 *    round it (or drawn in under it as it rises), the dome over one rising under the surface, the
 *    hole over one sinking; let go, the wave equation makes them rings. While one is near, the
 *    field is coarser (wakeScale: its cell from files/rules/seaDisplace.json field), its window as
 *    wide as the body needs; deep water's speed and the waves' loss go with the cell.
 *
 * Costs: nothing while nobody moves in the water and the last waves have died (the field is let
 * go after WAKE.free s); a 160² field ~0.2–0.5 ms a step while it is live; its depths are read
 * again when the eye moves 6 m or every 4 s.
 */
export const G = 9.81;
export const WAKE = {
  n: 160,
  cell: 0.25,
  hDisp: 0.26, // the depth deep water's waves are taken at (c ≈ 1.6 m/s)
  damp: 0.35, // 1/s: the waves' own loss
  thin: 0.012, // m/s: a thin sheet's loss over its depth (1 cm: +1.2/s)
  shore: 3.5, // 1/s more on the cells by a bank (most of a wave dies there, a little comes back)
  sponge: 10, // cells at the window's edge damped away
  spongeMax: 12, // 1/s at the very edge
  bow: 0.28, // the share of V²/2g a body's bow wave rises
  relax: 14, // 1/s: how hard the water round a body is held to its shape
  idle: 6, // s with nobody moving before the field stops stepping (the waves gone)
  free: 30, // s idle before it is let go
  recentre: 6, // m the eye moves before the field follows
  relayout: 4, // s between reads of the depths
  maxEta: 0.45,
};

/** The speed (m/s) of the field's waves in water h m deep (hDisp: the field's deep water, by its cell). */
export const waveSpeed = (h, hDisp = WAKE.hDisp) => Math.sqrt(G * Math.max(0, Math.min(h, hDisp)));

/** The field's numbers at a cell (m): deep water's depth, the waves' loss, the highest rise (FEAT-265: coarser for big bodies). */
export function wakeScaleOf(cell = WAKE.cell) {
  const k = cell / WAKE.cell;
  return { cell, hDisp: WAKE.hDisp * k, damp: WAKE.damp * Math.pow(1 / k, SEA.field.dampPow), maxEta: WAKE.maxEta * k };
}

/**
 * The field's cell for the biggest body near it (radius r m; 0: none): the first of the cells whose
 * window is at least span × r (files/rules/seaDisplace.json field), the finest for none.
 */
export function wakeCellFor(r) {
  const C = SEA.field.cells;
  if (!(r >= SEA.field.big)) return WAKE.cell;
  for (const c of C) if (WAKE.n * c >= SEA.field.span * r) return c;
  return C[C.length - 1];
}

/** The field's cell from now on: a field at another cell let go (made again at this one when next needed). */
export function wakeScale(w, cell) {
  if ((w.wakeCell ?? WAKE.cell) === cell) return false;
  w.wakeCell = cell;
  if (w.wake && w.wake.cell !== cell) w.wake = null;
  return true;
}

/**
 * The half angle (rad) of the V behind a body at V m/s in water h m deep (Havelock 1908): Kelvin's
 * 19.47° in deep water (depth Froude number Fh = V/√(gh) under ~0.6), opening to 90° as Fh nears 1,
 * asin(1/Fh) past it. And the field's own (its waves at waveSpeed): asin(c/V) past c, none under.
 */
export function wakeHalfAngle(V, h, field = false) {
  if (field) {
    const c = waveSpeed(h);
    return V > c ? Math.asin(c / V) : Math.PI / 2;
  }
  const Fh = V / Math.sqrt(G * Math.max(1e-3, h));
  const K = Math.asin(1 / 3);
  if (Fh >= 1) return Math.asin(1 / Fh);
  if (Fh <= 0.6) return K;
  // (between: Havelock's opening of the angle, as a smooth rise to 90°)
  const s = (Fh - 0.6) / 0.4;
  return K + (Math.PI / 2 - K) * s ** 3;
}

/**
 * A body's bow wave (m): a share of the stagnation head V²/2g, by how blunt it is (bluff 1: a
 * man's legs, a car's front; 0.4 a boat's fine bow), no more than ~0.6 of the depth it is in, nor
 * than its own height in the water.
 */
export function bowWave({ V = 0, depth = 0.5, beam = 0.4, bluff = 1 }) {
  if (!(V > 0) || !(depth > 0)) return 0;
  const head = (WAKE.bow * bluff * V * V) / (2 * G);
  return Math.min(head, 0.6 * depth, 0.8 * beam + 0.1, WAKE.maxEta);
}

/** The field (made the first time a body moves in the water). */
export function wakeField(w) {
  if (w.wake) return w.wake;
  const n = WAKE.n, N = n * n;
  const S = wakeScaleOf(w.wakeCell ?? WAKE.cell);
  return (w.wake = {
    n, cell: S.cell, hDisp: S.hDisp, damp: S.damp, maxEta: S.maxEta, sources: [], x0: 0, z0: 0, placed: false,
    eta: new Float32Array(N), vel: new Float32Array(N), c2: new Float32Array(N), gam: new Float32Array(N), wet: new Uint8Array(N),
    idle: 0, live: true, layoutT: Infinity, version: 0, bodies: [], steps: 0, ms: 0,
  });
}

/**
 * The water at x, z for the field: { depth, surface, kind } or null (land): the one water-body
 * model's (sim/waterBody.js waterBody: a pond's, a river's or the sea's column, past the world's
 * edge the open sea, else the run-off's sheet a few millimetres and more deep; a vehicle's or a
 * boat's own voxels in it seen through, so a tank in a ford is in the water and the field runs on
 * under its hull).
 */
export function waterDepthAt(w, x, z) {
  const W = waterBody(w, x, z, { flow: false });
  return W ? { depth: W.depth, surface: W.surface, kind: W.kind } : null;
}

/** The field's depths, walls and losses round where it is now (F.depthAt(w, x, z) in place of waterDepthAt: a test's tank). */
export function layoutWake(w, F = w.wake) {
  const { n, cell } = F;
  const dep = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const W = (F.depthAt ?? waterDepthAt)(w, F.x0 + (i + 0.5) * cell, F.z0 + (j + 0.5) * cell);
      const k = i + n * j;
      dep[k] = W ? W.depth : 0;
      F.wet[k] = W ? 1 : 0;
    }
  const S = WAKE.sponge;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = i + n * j;
      if (!F.wet[k]) {
        F.c2[k] = 0;
        F.gam[k] = 0;
        F.eta[k] = 0;
        F.vel[k] = 0;
        continue;
      }
      const h = dep[k];
      const c = waveSpeed(h, F.hDisp);
      F.c2[k] = c * c;
      let g = (F.damp ?? WAKE.damp) + WAKE.thin / Math.max(0.004, h);
      // by a bank
      if ((i > 0 && !F.wet[k - 1]) || (i < n - 1 && !F.wet[k + 1]) || (j > 0 && !F.wet[k - n]) || (j < n - 1 && !F.wet[k + n])) g += WAKE.shore;
      // the window's edge
      const e = Math.min(i, j, n - 1 - i, n - 1 - j);
      if (e < S) g += WAKE.spongeMax * ((S - e) / S) ** 2;
      F.gam[k] = g;
    }
  F.layoutT = 0;
}

/** Moves the field (whole cells) so that (x, z) is near its middle; the waves kept where they are. */
export function placeWake(w, x, z, F = w.wake) {
  const half = (F.n * F.cell) / 2;
  const nx0 = Math.round((x - half) / F.cell) * F.cell, nz0 = Math.round((z - half) / F.cell) * F.cell;
  if (F.placed) {
    const di = Math.round((nx0 - F.x0) / F.cell), dj = Math.round((nz0 - F.z0) / F.cell);
    const n = F.n;
    if (di || dj) {
      const e2 = new Float32Array(n * n), v2 = new Float32Array(n * n);
      for (let j = 0; j < n; j++) {
        const sj = j + dj;
        if (sj < 0 || sj >= n) continue;
        for (let i = 0; i < n; i++) {
          const si = i + di;
          if (si < 0 || si >= n) continue;
          e2[i + n * j] = F.eta[si + n * sj];
          v2[i + n * j] = F.vel[si + n * sj];
        }
      }
      F.eta = e2;
      F.vel = v2;
    }
  }
  F.x0 = nx0;
  F.z0 = nz0;
  F.placed = true;
  layoutWake(w, F);
}

/**
 * A body moving in the water this step (from sim/wading.js for the men, stepWaterFx for the
 * vehicles and the boats): { p [x, y, z] (y its surface), v [vx, vz], depth (m of water), beam,
 * length (m), bluff (1 blunt … 0.4 fine), kind 'wade' | 'swim' | 'wheels' | 'tracks' | 'boat' }.
 */
export function wakeBody(w, b) {
  // (one standing still where no waves are: nothing made)
  if (!w.wake && !(Math.hypot(b.v[0], b.v[1]) > 0.15)) return null;
  const F = wakeField(w);
  F.bodies.push(b);
  return F;
}

/**
 * A big body's piece pressed into the field this step (sim/seaDisplace.js, FEAT-265): { p [x, y, z]
 * (x, z its middle), r (its radius), a (its section's radius at the surface; 0: under it), Q (m³/s of
 * water it pushes out through the surface: < 0 drawn in), H (m: the dome over it, < 0 the hole; a
 * piece under the surface) }. The field made if there is none.
 */
export function wakeSource(w, s) {
  const F = wakeField(w);
  if (F.sources.length >= SEA.field.sources) {
    // (the weakest let go: the biggest volumes and shapes kept)
    let k = 0, m = Infinity;
    for (let i = 0; i < F.sources.length; i++) {
      const q = F.sources[i], e = Math.abs(q.Q ?? 0) + Math.abs(q.H ?? 0) * q.r * q.r;
      if (e < m) (m = e), (k = i);
    }
    if (m >= Math.abs(s.Q ?? 0) + Math.abs(s.H ?? 0) * s.r * s.r) return F;
    F.sources.splice(k, 1);
  }
  F.sources.push(s);
  return F;
}

/** One step of the field: the bodies' shapes pressed into it, then its waves. Nothing when idle. */
export function stepWake(w, dt) {
  const F = w.wake;
  if (!F) return;
  const B = F.bodies;
  const Sc = (F.sources ??= []);
  const moving = Sc.length > 0 || B.some((b) => Math.hypot(b.v[0], b.v[1]) > 0.15);
  if (!moving) {
    F.idle += dt;
    if (F.idle > WAKE.free) {
      w.wake = null;
      return;
    }
    if (F.idle > WAKE.idle) {
      if (F.live) {
        F.eta.fill(0);
        F.vel.fill(0);
        F.live = false;
        F.version++;
      }
      B.length = 0;
      Sc.length = 0;
      return;
    }
  } else {
    F.idle = 0;
    F.live = true;
  }
  const t0 = performance.now();
  // where it lies: round the eye, else round the first body
  const fx = w.wakeFocus ?? (B[0] ? [B[0].p[0], B[0].p[2]] : Sc[0] ? [Sc[0].p[0], Sc[0].p[2]] : null);
  const half = (F.n * F.cell) / 2;
  if (fx && (!F.placed || Math.abs(fx[0] - (F.x0 + half)) > WAKE.recentre || Math.abs(fx[1] - (F.z0 + half)) > WAKE.recentre)) placeWake(w, fx[0], fx[1], F);
  else if (F.placed && (F.layoutT += dt) > WAKE.relayout) layoutWake(w, F);
  if (!F.placed) {
    B.length = 0;
    Sc.length = 0;
    return;
  }
  // substeps under the waves' Courant limit
  const cMax = waveSpeed(F.hDisp, F.hDisp);
  const lim = (0.5 * F.cell) / cMax;
  const ns = Math.max(1, Math.ceil(dt / lim));
  const h = dt / ns;
  for (let s = 0; s < ns; s++) {
    for (const b of B) press(F, b, h);
    for (const q of Sc) source(F, q, h);
    waveStep(F, h);
  }
  B.length = 0;
  Sc.length = 0;
  F.steps++;
  F.version++;
  F.ms = performance.now() - t0;
}

/** A body's shape held in the water round it: the bow wave in front, the trough behind. */
function press(F, b, dt) {
  const V = Math.hypot(b.v[0], b.v[1]);
  const { n, cell } = F;
  const ex = V > 0.05 ? b.v[0] / V : 0, ez = V > 0.05 ? b.v[1] / V : 1;
  const beam = Math.max(cell, b.beam ?? 0.4), len = Math.max(cell, b.length ?? beam);
  const H = bowWave({ V, depth: b.depth ?? 0.5, beam, bluff: b.bluff ?? 1 });
  const sig = Math.max(cell * 1.2, beam * 0.45);
  const bx = b.p[0] + ex * len * 0.5, bz = b.p[2] + ez * len * 0.5; // the bow
  const sx = b.p[0] - ex * len * 0.5, sz = b.p[2] - ez * len * 0.5; // the stern
  const R = len * 0.5 + 2.5 * sig;
  const i0 = Math.max(1, Math.floor((b.p[0] - R - F.x0) / cell)), i1 = Math.min(n - 2, Math.floor((b.p[0] + R - F.x0) / cell));
  const j0 = Math.max(1, Math.floor((b.p[2] - R - F.z0) / cell)), j1 = Math.min(n - 2, Math.floor((b.p[2] + R - F.z0) / cell));
  if (i0 > i1 || j0 > j1) return;
  // (held harder the faster it goes: its shape moves on by its own width in a few steps)
  const a = Math.min(1, (WAKE.relax + (1.5 * V) / sig) * dt);
  const is2 = 1 / (2 * sig * sig);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = i + n * j;
      if (!F.wet[k]) continue;
      const x = F.x0 + (i + 0.5) * cell, z = F.z0 + (j + 0.5) * cell;
      // (along the body: between the bow and the stern its sides)
      const gb = Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) * is2);
      const gs = Math.exp(-((x - sx) ** 2 + (z - sz) ** 2) * is2);
      const wgt = Math.max(gb, gs);
      if (wgt < 0.02) continue;
      const target = H * (gb - 0.7 * gs);
      // (the shape moving on at V: its surface rising ahead of it and falling behind, −V·ê·∇target)
      const tv = V * H * 2 * is2 * (((x - bx) * ex + (z - bz) * ez) * gb - 0.7 * ((x - sx) * ex + (z - sz) * ez) * gs);
      const aw = a * wgt;
      F.eta[k] += (target - F.eta[k]) * aw;
      F.vel[k] += (tv - F.vel[k]) * aw;
    }
}

/**
 * A big body's piece in the field (wakeSource): through the surface, the water it pushes out this
 * step (Q·dt m³) laid on a ring round its section (mass kept: the ring rises as much as it went in,
 * falls as much as runs in under it rising), the water in its section held to its surface; under
 * it, the dome (or hole) over it held to its shape. Let go, they spread as rings.
 */
function source(F, s, dt) {
  const { n, cell } = F;
  const P = SEA.press;
  const a = s.a ?? 0;
  const ring = Math.max(cell, P.ring * Math.max(a, 0.3 * s.r));
  const sig = Math.max(cell, P.sigma * s.r);
  const R = a > 0 ? a + ring : 2.5 * sig;
  const i0 = Math.max(1, Math.floor((s.p[0] - R - F.x0) / cell)), i1 = Math.min(n - 2, Math.floor((s.p[0] + R - F.x0) / cell));
  const j0 = Math.max(1, Math.floor((s.p[2] - R - F.z0) / cell)), j1 = Math.min(n - 2, Math.floor((s.p[2] + R - F.z0) / cell));
  if (i0 > i1 || j0 > j1) return;
  if (a > 0) {
    const dEta = ((s.Q ?? 0) * dt) / (Math.PI * ((a + ring) ** 2 - a * a));
    const hold = Math.min(1, P.inside * dt);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = i + n * j;
        if (!F.wet[k]) continue;
        const d = Math.hypot(F.x0 + (i + 0.5) * cell - s.p[0], F.z0 + (j + 0.5) * cell - s.p[2]);
        if (d < a) {
          F.eta[k] -= F.eta[k] * hold;
          F.vel[k] -= F.vel[k] * hold;
        } else if (d < a + ring) F.eta[k] += dEta;
      }
    return;
  }
  const H = s.H ?? 0;
  const rel = Math.min(1, P.relax * dt);
  const is2 = 1 / (2 * sig * sig);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = i + n * j;
      if (!F.wet[k]) continue;
      const d2 = (F.x0 + (i + 0.5) * cell - s.p[0]) ** 2 + (F.z0 + (j + 0.5) * cell - s.p[2]) ** 2;
      const g = Math.exp(-d2 * is2);
      if (g < 0.02) continue;
      F.eta[k] += (H * g - F.eta[k]) * rel * g;
    }
}

/** The waves one step (symplectic Euler: the surface's speed, then the surface). */
function waveStep(F, dt) {
  const { n, cell, eta, vel, c2, gam, wet } = F;
  const inv = 1 / (cell * cell);
  const M = F.maxEta ?? WAKE.maxEta;
  for (let j = 1; j < n - 1; j++) {
    let k = 1 + n * j;
    for (let i = 1; i < n - 1; i++, k++) {
      if (!wet[k]) continue;
      const e = eta[k];
      // (a bank: a wall, the wave turned back)
      const l = (wet[k - 1] ? eta[k - 1] : e) + (wet[k + 1] ? eta[k + 1] : e) + (wet[k - n] ? eta[k - n] : e) + (wet[k + n] ? eta[k + n] : e) - 4 * e;
      vel[k] = (vel[k] + dt * c2[k] * l * inv) / (1 + dt * gam[k]);
    }
  }
  for (let k = 0; k < n * n; k++) {
    if (!wet[k]) continue;
    let e = eta[k] + dt * vel[k];
    if (e > M) e = M;
    else if (e < -M) e = -M;
    eta[k] = e;
  }
}

/** The field's rise at (x, z) (m), bilinear; 0 outside it. */
export function wakeAt(w, x, z) {
  const F = w.wake;
  if (!F?.placed) return 0;
  const u = (x - F.x0) / F.cell - 0.5, v = (z - F.z0) / F.cell - 0.5;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= F.n - 1 || j >= F.n - 1) return 0;
  const fu = u - i, fv = v - j, k = i + F.n * j, E = F.eta;
  return (E[k] * (1 - fu) + E[k + 1] * fu) * (1 - fv) + (E[k + F.n] * (1 - fu) + E[k + F.n + 1] * fu) * fv;
}

/* ───────────────────────────── splashes ───────────────────────────── */

/**
 * A runner's feet in water `depth` m deep at V m/s: each stride's splash { S (the crown's
 * strength, v·L^¾), kg, vUp (m/s) } or null (a walk: his feet go in and out quietly). The foot
 * comes down and is pulled out at ~V; what it throws grows with the speed past ~1.3 m/s, most
 * at shin depth (deeper his legs push through instead, shallower there is little to throw).
 */
export function legSplash(V, depth) {
  if (!(V > 1.3) || !(depth > 0.02) || depth > 1.1) return null;
  const d = Math.min(1, depth / 0.3) * (depth > 0.6 ? Math.max(0.25, 1 - (depth - 0.6) / 0.5) : 1);
  const u = V - 1.3;
  const vUp = Math.min(6, 0.9 + 0.75 * u) * (0.6 + 0.4 * d);
  const kg = 1000 * 0.12 * 0.1 * Math.min(depth, 0.3) * u * d; // a foot's worth of the water it goes through
  const S = (0.6 + 0.9 * u) * d * 0.35 ** 0.75 * 1.6;
  return S > 0.15 ? { S, kg, vUp } : null;
}

/** A swimmer's arm going in at each stroke (V his speed): { S, kg, vUp } or null (drifting, treading water). */
export function armSplash(V) {
  if (!(V > 0.3)) return null;
  const S = 0.35 + 0.9 * (V - 0.3);
  return { S, kg: 0.4 + 1.5 * (V - 0.3), vUp: 0.8 + 0.8 * V };
}

/**
 * A vehicle's wheels or tracks through `depth` m of water at V m/s: the sheet each side throws
 * this step, { kg, vUp, out (m/s sideways) } or null. A tyre or a track pushes the water it meets
 * aside and up at ~V: ρ·(its width)·(the depth it runs in)·V a second, a share of it thrown.
 */
export function wheelSheet(V, depth, width = 0.25, dt = 1 / 60) {
  if (!(V > 1.2) || !(depth > 0.03)) return null;
  const d = Math.min(depth, 0.6);
  const kg = 1000 * width * d * V * dt * 0.35;
  return { kg, vUp: Math.min(9, 0.5 + 0.55 * V), out: 0.35 * V };
}

/** A crown of drops into the splashes' pool (render/cetaceans.js spawnCrown): p on the water, its strength S. */
export function crown(w, p, S, L = 0.3, dir = null) {
  const now = w.time ?? 0;
  const v = S / Math.pow(L, 0.75);
  const F = (w.splashFx ??= []);
  F.push({ kind: 'crown', p: [p[0], p[1], p[2]], v, L, S, flat: 1, t: now, dir, id: (w.splashSeq = (w.splashSeq ?? 0) + 1), wade: true });
  if (F.length > 400 || (F.length && now - F[0].t > 2)) w.splashFx = F.filter((f) => now - f.t <= 2).slice(-400);
}

/** A sheet of spray into the spray's pool (render/waveSpray.js: w.waveImpacts 'splash'). */
function sheet(w, p, kg, vUp, v) {
  const now = w.time ?? 0;
  pushSpray(w, { kind: 'splash', p, spray: kg, vUp, r: 0.35, v, energy: 0.5 * kg * vUp * vUp, wheel: true });
  const I = w.waveImpacts;
  if (!w.sea && I.length && now - I[0].time > 3) w.waveImpacts = I.filter((e) => now - e.time <= 3);
}

/**
 * A man in the water this step (sim/wading.js): his waves, and his splashes (st: his wading
 * state, for the strides' and the strokes' clocks). b: { p (feet), v [vx, vz] }, W: the water at
 * his feet { depth, surface }; swim: he swims.
 */
export function manInWater(w, b, W, st, dt, swim = false) {
  const v = b.v ?? [0, 0];
  const V = Math.hypot(v[0], v[1]);
  const depth = W.depth;
  // (standing still where no waves are: nothing)
  if (V < 0.15 && !w.wake) return null;
  wakeBody(w, swim
    ? { p: [b.p[0], W.surface, b.p[2]], v, depth, beam: 0.45, length: 1.6, bluff: 0.5, kind: 'swim' }
    : { p: [b.p[0], W.surface, b.p[2]], v, depth, beam: depth > 0.9 ? 0.45 : 0.35, length: 0.35, bluff: 1, kind: 'wade' });
  if (V < 0.3) return null;
  const ex = v[0] / V, ez = v[1] / V;
  st.strideT = (st.strideT ?? 0) + dt;
  if (swim) {
    // a stroke each arm in turn, ~0.5–1 a second each
    const every = 1 / (0.9 + 0.6 * V);
    if (st.strideT < every) return null;
    st.strideT = 0;
    st.side = -(st.side ?? 1);
    const A = armSplash(V);
    if (!A) return null;
    crown(w, [b.p[0] + ex * 0.55 - ez * 0.3 * st.side, W.surface, b.p[2] + ez * 0.55 + ex * 0.3 * st.side], A.S, 0.22, [ex, ez]);
    return A;
  }
  // a stride: each foot in turn (~1.6 strides a second walking, ~3 running)
  const every = 1 / (1.1 + 0.45 * V);
  if (st.strideT < every) return null;
  st.strideT = 0;
  st.side = -(st.side ?? 1);
  const L = legSplash(V, depth);
  if (!L) return null;
  const p = [b.p[0] + ex * 0.25 - ez * 0.12 * st.side, W.surface, b.p[2] + ez * 0.25 + ex * 0.12 * st.side];
  crown(w, p, L.S, 0.3, [ex, ez]);
  if (L.kg > 2) sheet(w, p, L.kg * 0.5, L.vUp, [v[0] * 0.5, 0, v[1] * 0.5]);
  return L;
}

/* ───────────────────────────── the vehicles and the boats ───────────────────────────── */

/**
 * Every step: the cars, trucks and tanks in a ford and the boats under way press their waves into
 * the field and throw their sheets; then the field steps. Nothing when none is in the water and
 * the field is idle.
 */
export function stepWaterFx(sim, dt) {
  const w = sim.world ?? sim;
  if (dt <= 0) return;
  for (const c of w.cars ?? []) {
    if (!Number.isFinite(c.x)) continue;
    const P = (c._wakeP ??= { x: c.x, z: c.z, t: 0 });
    const vx = (c.x - P.x) / dt, vz = (c.z - P.z) / dt;
    P.x = c.x;
    P.z = c.z;
    const V = Math.hypot(vx, vz);
    if (V > 40) continue; // (a jump: placed)
    const W = waterDepthAt(w, c.x, c.z);
    if (!W || W.depth < 0.05 || W.surface < (c.y ?? -Infinity) - 0.2) continue;
    const S = c.spec ?? {};
    const tracks = !!(c.td || S.tank || c.label === 'tank');
    const len = S.L ?? (tracks ? 7 : 4.2), beam = S.W ?? (tracks ? 3.4 : 1.8);
    wakeBody(w, { p: [c.x, W.surface, c.z], v: [vx, vz], depth: W.depth, beam, length: len, bluff: 1, kind: tracks ? 'tracks' : 'wheels' });
    const sh = wheelSheet(V, W.depth, tracks ? 0.6 : 0.25, dt);
    if (!sh) continue;
    P.t += dt;
    if (P.t < 0.12) continue;
    const k = P.t / dt;
    P.t = 0;
    const ex = vx / V, ez = vz / V;
    for (const sd of [-1, 1]) {
      // off the front wheels (the track's front), out to the side and up
      const ax = c.x + ex * len * 0.35 - ez * sd * beam * 0.5, az = c.z + ez * len * 0.35 + ex * sd * beam * 0.5;
      sheet(w, [ax, W.surface, az], sh.kg * k, sh.vUp, [vx * 0.4 - ez * sd * sh.out, 0, vz * 0.4 + ex * sd * sh.out]);
      crown(w, [ax, W.surface, az], Math.min(12, sh.kg * k * 0.2), 0.5, [-ez * sd, ex * sd]);
    }
  }
  if (w.floats?.length)
    for (const B of boatsOf(w)) {
      if (B.speed < 0.5) continue;
      const W = waterDepthAt(w, B.p[0], B.p[2]);
      if (!W) continue;
      wakeBody(w, { p: [B.p[0], W.surface, B.p[2]], v: [B.v[0], B.v[2]], depth: W.depth, beam: B.len * 0.32, length: B.len, bluff: 0.4, kind: 'boat' });
    }
  stepWake(w, dt);
}
