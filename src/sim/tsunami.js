import { natureOf, natureRand, findRefuge } from './nature.js';
import { isGround } from './groundEdit.js';
import { MATERIALS } from './materials.js';
import { F_LIQUID } from './world.js';
import { launchVoxel } from './vessels.js';
import { PuddleField } from './rainPuddles.js';

/**
 * A tsunami (PLAN3 CZ), raised by an undersea quake (sim/quake.js) or a Story action. On the
 * world's sea (w.sea, its level moved as the tide moves it: sim/seaState.js adds w.seaSurge):
 *
 *  - draw: the trough comes first (a leading depression, as on the shores of the Indian Ocean in
 *    2004): the sea draws back over TSUNAMI.draw s, baring the seabed of the shallows;
 *  - run: the crest comes in as a bore, a wall of water, its front at the long-wave speed
 *    c = √(g·(d + A)) over the sea's own depth, slowing up the beach (a bore on land: ~1.4·√(g·A)
 *    falling off inland); behind it the water stands at the run-up line: A over the sea's mean
 *    level at the shore, falling off inland over L = TSUNAMI.reach·A metres of ground (the
 *    inundation by the ground's height: what is higher stays dry), with the crest at the front;
 *    it reaches only what is joined to the sea through flooded ground (a hollow behind a ridge
 *    higher than the wave stays dry);
 *  - hold, then drain: the water runs back to the sea over TSUNAMI.drain s; what stays in the
 *    hollows is the run-off sheet's (sim/rainPuddles.js, sim/runoff.js: it runs on down to the sea
 *    or soaks away).
 *
 * The flood per column (depth m, speed m/s along the wave's way: + inland, − back out) is
 * T.depth / T.speed; floodAt(w, x, z) reads it. It carries what is in it: people (swept past
 * d·u ≈ 0.6 m²/s, as in sim/wading.js), loose things, boats (on the water, carried with it, left
 * stranded where it leaves them), and it breaks what is built in its way past what it stands (the
 * flow's momentum flux d·u², TSUNAMI.breakFlux). People who see the sea go out run for high ground.
 *
 * Cost: nothing without one; with one, the flood's columns four times a second (a flood fill of
 * the grid) and the people, loose things and boats each step.
 */
export const TSUNAMI = {
  draw: 18, // s the sea takes to draw back
  drawShare: 0.7, // of the height: how far the sea draws back
  hold: 6, // s at its height
  drain: 40, // s it takes to run back out
  reach: 45, // m of flat ground per m of height it runs inland
  every: 0.25,
  sweep: 0.6, // m²/s: d·u that sweeps a man off his feet
  breakFlux: { wood: 8, oak: 8, pine: 8, plaster: 5, glass: 4, brick: 25, stone: 35, ashlar: 40, concrete: 60, steel: 150 },
  maxBreak: 250,
};

const G = 9.81;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * A tsunami now: { height (A, m over the mean sea level at the shore; 4), from ([x, z]: where it
 * comes from; else from the open sea's side), delay (s before the sea draws back; 3) }.
 */
export function startTsunami(sim, o = {}) {
  const w = sim.world;
  if (!w.sea || w.sea.ship || !w.colTop) return null;
  const N = natureOf(w);
  const now = w.time ?? 0;
  const A = Math.max(0.5, Math.min(30, +(o.height ?? o.amplitude ?? 4)));
  const { nx, nz, h } = w;
  const sea = w.sea;
  sea.level0 ??= sea.level;
  const L0 = sea.level0;
  // the wave's way: from where it comes to the land; or from the sea's columns to the land's
  let sx = 0, sz = 0, sn = 0, lx = 0, lz = 0, ln = 0;
  for (let cz = 0; cz < nz; cz += 2)
    for (let cx = 0; cx < nx; cx += 2) {
      const g = (w.colTop[cx + nx * cz] + 1) * h;
      if (g < L0 - 0.05) (sx += cx, sz += cz, sn++);
      else (lx += cx, lz += cz, ln++);
    }
  let dir;
  const mid = [(nx * h) / 2, (nz * h) / 2];
  if (Array.isArray(o.from)) {
    const f = o.from.length === 2 ? o.from : [o.from[0], o.from[2]];
    dir = [mid[0] - f[0], mid[1] - f[1]];
  } else if (sn && ln) dir = [(lx / ln - sx / sn) * h, (lz / ln - sz / sn) * h];
  else dir = [1, 0];
  const dl = Math.hypot(dir[0], dir[1]) || 1;
  dir = [dir[0] / dl, dir[1] / dl];
  const sOf = (cx, cz) => (cx + 0.5) * h * dir[0] + (cz + 0.5) * h * dir[1];
  // the shoreline along the way: the furthest-in of the sea's columns (most of them)
  const ss = [];
  let smin = Infinity, smax = -Infinity;
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      const s = sOf(cx, cz);
      if (s < smin) smin = s;
      if (s > smax) smax = s;
      if ((w.colTop[cx + nx * cz] + 1) * h < L0 - 0.05) ss.push(s);
    }
  ss.sort((a, b) => a - b);
  const shore = ss.length ? ss[Math.floor(ss.length * 0.9)] : smin;
  // the sea itself: its columns joined to the open side under its mean level (not a lagoon inland)
  const seaMask = new Uint8Array(nx * nz);
  {
    const q = new Int32Array(nx * nz);
    let qh = 0, qt = 0;
    const low = (c) => (w.colTop[c] + 1) * h < L0 - 0.02;
    for (let c = 0; c < nx * nz; c++) if (low(c) && sOf(c % nx, Math.floor(c / nx)) < shore - 2 * h) (seaMask[c] = 1), (q[qt++] = c);
    while (qh < qt) {
      const c = q[qh++];
      const x = c % nx, z = (c - x) / nx;
      for (const n of [x > 0 ? c - 1 : -1, x < nx - 1 ? c + 1 : -1, z > 0 ? c - nx : -1, z < nz - 1 ? c + nx : -1]) if (n >= 0 && !seaMask[n] && low(n)) (seaMask[n] = 1), (q[qt++] = n);
    }
  }
  const T = {
    id: ++N.seq, seaMask, kind: 'tsunami', A, dir, shore, smin, smax, L0, t0: now, delay: Math.max(0, +(o.delay ?? 3)),
    draw: Math.min(A * TSUNAMI.drawShare, 0.5 * A + 2), reach: Math.max(30, TSUNAMI.reach * A),
    front: Math.min(smin, shore - 60), phase: 'coming', acc: TSUNAMI.every, maxFront: -Infinity, decay: 1,
    depth: new Float32Array(nx * nz), speed: new Float32Array(nx * nz), flooded: new Uint8Array(nx * nz), sOf: null, broken: 0, seen: false,
  };
  T.front0 = T.front;
  N.tsunami = T;
  (w.events ??= []).push({ type: 'tsunami', pos: [mid[0] - dir[0] * 200, L0, mid[1] - dir[1] * 200], time: now, height: A, cause: o.cause ?? 'story' });
  return T;
}

/** The flood at (x, z): { depth, speed (m/s inland +), dir, surface } or null. */
export function floodAt(w, x, z) {
  const T = w.nature?.tsunami;
  if (!T || !w.colTop) return null;
  const h = w.h, cx = Math.floor(x / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
  const c = cx + w.nx * cz;
  const d = T.depth[c];
  if (d <= 0.01) return null;
  return { depth: d, speed: T.speed[c], dir: T.dir, surface: (w.colTop[c] + 1) * h + d };
}

/** The water's surface (m) over the run-up at along-way position s, now (in the run, the hold or the drain). */
function surfaceAt(T, s) {
  if (s > T.front) return -Infinity;
  const up = Math.max(0, s - T.shore);
  const base = T.L0 + T.A * Math.max(0, 1 - up / T.reach);
  // the bore's crest at its front
  const crest = T.phase === 'run' ? 0.35 * T.A * Math.exp(-(T.front - s) / 8) : 0;
  return T.L0 + (base - T.L0 + crest) * T.decay;
}

export function stepTsunami(sim, dt) {
  const w = sim.world;
  const N = w.nature;
  const T = N.tsunami;
  const sea = w.sea;
  if (!sea) {
    N.tsunami = null;
    return;
  }
  const now = w.time ?? 0;
  const t = now - T.t0 - T.delay;
  const Tr = T.draw ? TSUNAMI.draw : 0;
  let eta = 0; // the open sea's level over its mean
  if (t < 0) T.phase = 'coming';
  else if (t < Tr) {
    T.phase = 'draw';
    eta = -T.draw * smooth(t / Tr);
    if (!T.seen && t > 4) {
      T.seen = true;
      (w.events ??= []).push({ type: 'seaWithdraws', pos: [0, T.L0, 0], time: now });
      flee(w, T);
    }
  } else if (T.phase !== 'hold' && T.phase !== 'drain' && T.phase !== 'over') {
    T.phase = 'run';
    // the front: at the long-wave speed over the sea, a bore slowing up the land
    const up = T.front - T.shore;
    const c = up < 0 ? Math.sqrt(G * (Math.min(40, -up * 0.05 + 2) + T.A)) : Math.max(1.5, 1.4 * Math.sqrt(G * T.A) * Math.max(0.15, 1 - up / T.reach));
    T.front += c * dt;
    const k = smooth((T.front - (T.shore - 50)) / 60);
    eta = -T.draw * (1 - k) + 0.5 * T.A * k;
    if (T.front > T.shore && !T.landed) {
      T.landed = true;
      (w.events ??= []).push({ type: 'tsunamiLands', pos: [0, T.L0 + T.A, 0], time: now, height: T.A });
    }
    // it stops where the run-up meets the land (no ground left under its line), or at the world's far side
    if (T.front - T.shore > T.reach * 1.05 || T.front > T.smax + 5 || (T.landed && T.lastFlooded === 0 && T.front > T.shore + 20)) {
      T.phase = 'hold';
      T.holdT = now;
    }
  }
  if (T.phase === 'hold') {
    eta = 0.5 * T.A;
    if (now - T.holdT > TSUNAMI.hold) {
      T.phase = 'drain';
      T.drainT = now;
    }
  }
  if (T.phase === 'drain') {
    const u = Math.min(1, (now - T.drainT) / TSUNAMI.drain);
    T.decay = (1 - u) ** 1.5;
    eta = 0.5 * T.A * T.decay;
    if (u >= 1) {
      T.phase = 'over';
      leaveInHollows(w, T);
    }
  }
  // the sea's level (sim/seaState.js adds w.seaSurge to its tide)
  w.seaSurge = eta;
  sea.level0 ??= sea.level;
  const lv = sea.level0 + (w.seaState?.eta ?? 0) + eta;
  if (Math.abs(lv - sea.level) > 1e-4) {
    sea.level = lv;
    for (const f of w.floats ?? []) if (f.water?.sea && !f.tsuInland) f.water.level = lv;
    for (const F of w.frigates ?? []) F.level = lv;
  }
  if (T.phase === 'over') {
    w.seaSurge = 0;
    N.tsunami = null;
    (w.events ??= []).push({ type: 'tsunamiOver', pos: [0, T.L0, 0], time: now, broken: T.broken });
    for (const f of w.floats ?? []) f.tsuInland = false;
    return;
  }
  T.acc += dt;
  if (T.acc >= TSUNAMI.every && (T.phase === 'run' || T.phase === 'hold' || T.phase === 'drain')) {
    T.acc = 0;
    flood(w, T);
    if (T.phase === 'run') smash(sim, T);
  }
  if (T.phase === 'run' || T.phase === 'hold' || T.phase === 'drain') carry(sim, T, dt);
}

/** The flood's columns: joined to the sea through flooded ground, under the run-up line. */
function flood(w, T) {
  const { nx, nz, h, colTop } = w;
  const { depth, speed, flooded } = T;
  depth.fill(0);
  speed.fill(0);
  const q = (T.queue ??= new Int32Array(nx * nz));
  const seen = (T.seenMask ??= new Uint8Array(nx * nz));
  seen.fill(0);
  let qh = 0, qt = 0;
  const lv = w.sea.level;
  const sOf = (c) => ((c % nx) + 0.5) * h * T.dir[0] + (Math.floor(c / nx) + 0.5) * h * T.dir[1];
  // (the sea's own columns: where the water comes from)
  const sea = T.seaMask;
  for (let c = 0; c < nx * nz; c++)
    if (sea[c]) {
      seen[c] = 1;
      q[qt++] = c;
    }
  const draining = T.phase === 'drain';
  let n = 0;
  while (qh < qt) {
    const c = q[qh++];
    const s = sOf(c);
    const surf = surfaceAt(T, s);
    const g = (colTop[c] + 1) * h;
    // (over the sea: what stands over the sea's own level now; on the land: over the ground)
    const over = Math.max(0, surf - (sea[c] ? Math.max(g, lv) : g));
    if (over > 0.005) {
      depth[c] = over;
      const v = Math.min(draining ? 8 : 12, (draining ? 0.9 : 1.3) * Math.sqrt(G * over));
      speed[c] = draining ? -v * (1 - T.decay * 0.5) : v;
      if (!sea[c]) (flooded[c] = 1), n++;
    } else if (!sea[c]) continue; // (dry land: it goes no further)
    const x = c % nx, z = (c - x) / nx;
    if (x > 0 && !seen[c - 1]) (seen[c - 1] = 1), (q[qt++] = c - 1);
    if (x < nx - 1 && !seen[c + 1]) (seen[c + 1] = 1), (q[qt++] = c + 1);
    if (z > 0 && !seen[c - nx]) (seen[c - nx] = 1), (q[qt++] = c - nx);
    if (z < nz - 1 && !seen[c + nx]) (seen[c + nx] = 1), (q[qt++] = c + nx);
  }
  T.lastFlooded = n;
  T.maxFlooded = Math.max(T.maxFlooded ?? 0, n);
  T.version = (T.version ?? 0) + 1;
}

/** What is built in the flow's way breaks past what it stands (its momentum flux d·u²). */
function smash(sim, T) {
  const w = sim.world;
  const { nx, ny, nz, h, mat } = w;
  const R = natureRand(w);
  // (only near the front, where the bore hits: behind it what stood still stands)
  let broke = 0;
  for (let c = 0; c < nx * nz && broke < TSUNAMI.maxBreak; c++) {
    const d = T.depth[c];
    if (d < 0.3) continue;
    const u = T.speed[c];
    const flux = d * u * u;
    if (flux < 4) continue;
    const x = c % nx, z = (c - x) / nx;
    if (T.front - ((x + 0.5) * h * T.dir[0] + (z + 0.5) * h * T.dir[1]) > 20) continue;
    const surf = (w.colTop[c] + 1) * h + d;
    // the built voxels of the column under the water (a wall, a hut): from its foot up
    for (let y = 1; y < ny && (y + 0.5) * h < surf && broke < TSUNAMI.maxBreak; y++) {
      const i = x + nx * (y + ny * z);
      const m = mat[i];
      if (!m || isGround(m) || w.flags[i] & F_LIQUID) continue;
      const cap = TSUNAMI.breakFlux[MATERIALS[m].name] ?? 20;
      if (flux < cap || R() > 0.5) continue;
      launchVoxel(w, i, [T.dir[0] * u * 0.4, 0.5, T.dir[1] * u * 0.4]);
      broke++;
    }
  }
  if (broke) {
    T.broken += broke;
    w.structureDirty = true;
    w.listDirty = true;
  }
}

/** People, loose things and boats in the flood: carried with it. */
function carry(sim, T, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const at = (p) => floodAt(w, p[0], p[2]);
  for (const e of w.enemies ?? []) {
    if (e.dead || !e.p || e.vehicle || e.inCar) continue;
    const f = at(e.p);
    if (!f || f.depth < 0.25) {
      if (e.tsuSwept) {
        e.tsuSwept = false;
        e.swept = false;
      }
      continue;
    }
    const u = f.speed;
    if (f.depth * Math.abs(u) > TSUNAMI.sweep || f.depth > 1.4) {
      if (!e.tsuSwept) (w.events ??= []).push({ type: 'swept', pos: e.p.slice(), time: now, name: e.name ?? 'someone', by: 'tsunami' });
      e.tsuSwept = e.swept = true;
      e.p[0] += T.dir[0] * u * 0.8 * dt;
      e.p[2] += T.dir[1] * u * 0.8 * dt;
      e.p[1] = f.surface - Math.min(1.2, f.depth * 0.7);
      e.stunnedUntil = Math.max(e.stunnedUntil ?? 0, now + 0.5);
      e.moving = false;
      if (e.hp != null) e.hp -= 2 * dt; // (knocked against what the water carries)
    }
  }
  for (const o of w.loose ?? []) {
    if (o.held || o.gone || !o.p) continue;
    const f = at(o.p);
    if (!f || f.depth < 0.2 || (o.mass ?? 10) > 400) continue;
    o.p[0] += T.dir[0] * f.speed * 0.9 * dt;
    o.p[2] += T.dir[1] * f.speed * 0.9 * dt;
    o.p[1] = f.surface - 0.1;
    o.tsuCarried = true;
  }
  for (const fl of w.floats ?? []) {
    const b = fl.body;
    if (!b || !Number.isFinite(b.X)) continue;
    const f = at([b.X, 0, b.Z]);
    if (!f) {
      // (left where the water left it: aground)
      if (fl.tsuInland && fl.water) fl.water.level = Math.min(fl.water.level, (fl.bottom ?? fl.water.level) + 0.05);
      continue;
    }
    b.X += T.dir[0] * f.speed * 0.85 * dt;
    b.Z += T.dir[1] * f.speed * 0.85 * dt;
    if (fl.water) {
      fl.water.level = f.surface;
      fl.tsuInland = f.surface - f.depth >= T.L0 - 0.05;
      fl.bottom = f.surface - f.depth;
    }
    fl.tsuCarried = true;
  }
}

/** People who see the sea go out run for high ground. */
function flee(w, T) {
  for (const e of w.enemies ?? []) {
    if (e.dead || !e.p) continue;
    const spot = findRefuge(w, e.p, 'high', 60, [e.p[0] - T.dir[0] * 100, 0, e.p[2] - T.dir[1] * 100]);
    if (spot) e.refuge = { p: spot, why: 'tsunami', until: (w.time ?? 0) + 90 };
  }
}

/** What stays in the hollows when the sea has gone: the run-off sheet's (it runs on, or soaks away). */
function leaveInHollows(w, T) {
  if (w.noPuddles) return;
  const { nx, nz, h, colTop } = w;
  const P = (w.puddles ??= new PuddleField(w, 0, { open: !w.closedEdges }));
  let tot = 0;
  for (let z = 1; z < nz - 1; z++)
    for (let x = 1; x < nx - 1; x++) {
      const c = x + nx * z;
      if (!T.flooded[c] || P.sink[c]) continue;
      const g = colTop[c];
      const rim = Math.min(colTop[c - 1], colTop[c + 1], colTop[c - nx], colTop[c + nx]);
      const d = rim > g ? Math.min(0.3, (rim - g) * h) : 0.004; // (a hollow keeps its fill; elsewhere a wet film)
      P.depth[c] += d;
      tot += d;
    }
  P.total += tot * h * h;
  P.version++;
}
