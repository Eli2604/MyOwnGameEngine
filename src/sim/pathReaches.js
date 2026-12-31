/**
 * A water path's reaches between its structures (FEAT-235 W3): the gates, weirs and locks put on a path
 * (world/gen/terrain/pathStructures.js) hold back the path's own water (sim/river.js), not only the water-force
 * sheet's.
 *
 * A path is cut into reaches by its structures (each a station of the river, the one nearest to it). Each
 * reach keeps one level (its water's surface, m), changed by what comes in over or through its upstream
 * structure and what goes out through its downstream one:
 *
 *  - a sluice gate (or a lock's gate) shut lets nothing through: behind it the reach rises, as far as its
 *    banks (what comes over them is spilt onto the ground: the sheet, when the world has one); below it
 *    the reach runs down. Let go, the water goes through the gap under its leaf as a jet,
 *    Q = Cd·b·a·√(2g·Δh), v = Cd·√(2g·Δh), Δh the head across it: the levels converge, the jet slows.
 *  - a weir holds its reach at its crest and spills over it: Q = Cw·b·(L − crest)^1.5 (a broad crest),
 *    drowned (less) when the water below is over its crest too.
 *  - a lock: a chamber between its two gates, its own reach. Its keeper works it (`cycle` > 0): the lower
 *    gate open (a boat in) → shut → the upper paddles fill the chamber to the upper level → the upper
 *    gate open (out) → shut → the lower paddles empty it to the lower level → the lower gate open … .
 *  - the last reach runs out at the path's end at the path's own flow when it stands at its own level
 *    (Q ∝ depth^(5/3), Manning's way).
 *
 * The current along each reach is the flow through it (what came in at its top, what goes out at its
 * foot: still water behind a shut gate), at the structure itself its jet or the spill over its crest:
 * sim/river.js reads it (r.reachQ, r.jetV) for v = Q / A, the one current (flowAt) a wheel, a boat
 * and a swimmer feel. The voxels follow the levels a layer at a time (the stations' levels moved,
 * the water above a lowered level taken out; a raised one filled by the source at its flow).
 *
 * A reach's level is its volume's; its surface is not flat while water runs through it (WP-W5, reachProfile): it
 * falls along the reach by the slope the flow needs, and a gate let go sends a wave down the reach below it.
 * The numbers: src/files/rules/waterPaths.json.
 *
 * The cost: the levels every river tick (0.25 s, in 4 steps), a few numbers per reach; the voxels only
 * when a reach's level crosses a layer.
 *
 *   stepReaches(sim, r, T)   a river's reaches over T s (sim/river.js updateRiver, before its stations)
 *   reachProfile(r, X, T)    reach X's surface along it: its slope, its wave (X.off, X.front)
 *   lockStage(L)              a lock's stage: 'lowerOpen' | 'filling' | 'upperOpen' | 'emptying' | 'idle'
 */
import { MAT } from './materials.js';
import { nearestStation } from './river.js';
import RULES from '../files/rules/waterPaths.json' with { type: 'json' };

const G = 9.81;
// (a keeper's gate let go or shut: sim/waterForce.js stepSluices does it, its leaf's voxels out or back)
const releaseSluice = (sim, S) => !S.open && (S.release = true);
const shutSluice = (sim, S) => S.open && (S.shutNow = true);
/** Water spilt onto the ground's sheet (sim/waterForce.js pourIntoSheet's, without making a sheet). */
function pourIntoSheet(w, x, z, m3) {
  const P = w.puddles;
  const cx = Math.floor(x / P.h), cz = Math.floor(z / P.h);
  if (cx < 0 || cz < 0 || cx >= P.nx || cz >= P.nz || P.top[cx + P.nx * cz] < 0) return;
  P.depth[cx + P.nx * cz] += m3 / (P.h * P.h);
  P.total += m3;
}
export const REACH = { cd: 0.61, cw: 1.7, sub: 4, gapMin: 0.05, settle: 0.03 };

/** The structures on river r (its id) and its reaches, made once (again when the world's structures change). */
function init(w, r) {
  const N = r.stations.length;
  const mine = (o) => o && o.path === r.id && (o.terrain == null || r.owner == null || o.terrain === r.owner);
  const at = (p) => {
    const k = nearestStation(r, p[0], p[2]);
    if (k < 0) return -1;
    const s = r.stations[k];
    return Math.hypot(p[0] - s.p[0], p[2] - s.p[2]) <= s.half + 1.5 ? k : -1;
  };
  const S = [];
  for (const g of w.sluices ?? []) if (mine(g)) S.push({ kind: 'gate', g, k: at(g.p), b: g.width });
  for (const q of w.weirs ?? []) if (mine(q)) S.push({ kind: 'weir', q, k: at(q.p), b: q.width, crest: q.crest });
  const list = S.filter((s) => s.k > 0 && s.k < N - 1).sort((a, b) => a.k - b.k);
  // (a lock's two gates: their chamber is the reach between them)
  const locks = [];
  for (const L of w.locks ?? []) {
    if (!mine(L)) continue;
    const gs = list.filter((s) => s.kind === 'gate' && s.g.owner === L.owner);
    const up = gs.find((s) => /upper/.test(s.g.label)), dn = gs.find((s) => /lower/.test(s.g.label));
    if (!up || !dn || up.k >= dn.k) continue;
    up.g.keeper = dn.g.keeper = true;
    locks.push({ ...L, up, dn, stage: 'idle', t: 0 });
  }
  // the reaches: from the source to the first structure, between each two, from the last to the end
  const cuts = [0, ...list.map((s) => s.k), N];
  const R = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const k0 = cuts[i], k1 = cuts[i + 1];
    let A = 0, top = Infinity, floor = Infinity, len = 0;
    // (each station's share of the reach's area, and how far along the reach it stands: its slope and its wave)
    const a = [], along = [], ds = [];
    for (let k = k0; k < k1; k++) {
      const s = r.stations[k];
      const d = k + 1 < N ? Math.hypot(r.stations[k + 1].p[0] - s.p[0], r.stations[k + 1].p[2] - s.p[2]) : 0.5;
      a.push(2 * s.half * Math.max(0.1, d));
      along.push(len);
      ds.push(d);
      len += d;
      A += 2 * s.half * Math.max(0.1, d);
      top = Math.min(top, s.p[1] + (s.bank ?? 0.3));
      floor = Math.min(floor, s.bed ?? s.p[1] - 1);
    }
    R.push({ k0, k1, A: Math.max(0.5, A), top, floor, level: r.stations[k0].p[1], qin: 0, qout: 0, spilt: 0, a, along, ds, len, wave: null, off: new Float64Array(k1 - k0) });
  }
  // (each structure between reach i and i + 1)
  list.forEach((s, i) => ((s.up = R[i]), (s.dn = R[i + 1]), (s.sill = r.stations[s.k].bed ?? R[i].floor)));
  for (const s of list) if (s.kind === 'weir') s.up.level = Math.max(s.up.level, s.crest);
  for (const L of locks) {
    L.chamber = L.up.dn;
    // (its walls hold it up to the upper level)
    L.chamber.top = Math.max(L.chamber.top, L.up.up.top);
    L.stage = L.cycle > 0 ? 'start' : 'idle';
  }
  const last = r.stations[N - 1];
  r.reach = { list, R, locks, sig: sigOf(w), end: { bed: last.bed ?? last.p[1] - 1, level: last.p[1] } };
  r.reachQ = new Float32Array(N);
  r.jetV = new Float32Array(N).fill(NaN);
  r._lv = r.stations.map((s) => s.p[1]);
}
const sigOf = (w) => `${w.sluices?.length ?? 0}|${w.weirs?.length ?? 0}|${w.locks?.length ?? 0}`;

/** Is gate g letting water through, and how high its gap is (m over its sill). */
function gapOf(g) {
  if (!g.open) return 0;
  if (g.keeper) return Infinity;
  // (drawn up as it swings: its foot off the sill)
  return Math.max(REACH.gapMin, g.height * (1 - Math.cos(g.angle ?? 0)));
}

/** The flow through structure s (m³/s, + downstream) and its jet's speed, the levels as they stand. */
function through(s, out) {
  const Lu = s.up.level, Ld = s.dn.level;
  out.Q = 0;
  out.v = 0;
  if (s.kind === 'weir') {
    const hu = Lu - s.crest, hd = Ld - s.crest;
    if (hu <= 0) return out;
    // (drowned when the water below stands over the crest too: Villemonte)
    const drown = hd > 0 ? Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, hd / hu), 1.5)), 0.385) : 1;
    out.Q = REACH.cw * s.b * Math.pow(hu, 1.5) * drown;
    out.v = Math.sqrt(G * (2 / 3) * hu);
    return out;
  }
  const g = s.g;
  const sill = s.sill;
  // shut: nothing, but what comes over its leaf
  const leafTop = g.leaf?.max?.[1] ?? Infinity;
  if (!g.open) {
    if (Lu > leafTop) out.Q = REACH.cw * s.b * Math.pow(Lu - leafTop, 1.5);
    out.v = out.Q > 0 ? Math.sqrt(G * (2 / 3) * (Lu - leafTop)) : 0;
    return out;
  }
  const dh = Lu - Ld;
  const a = Math.min(gapOf(g), Math.max(0, Lu - sill));
  if (a <= 0 || Math.abs(dh) < 1e-4) return out;
  const v = REACH.cd * Math.sqrt(2 * G * Math.abs(dh));
  out.Q = Math.sign(dh) * s.b * a * v;
  out.v = Math.sign(dh) * Math.min(8, v);
  return out;
}

/** A lock's paddles: the orifice flow between two reaches through area a (m²). */
const paddle = (A, B, a) => {
  const dh = A.level - B.level;
  return Math.sign(dh) * REACH.cd * a * Math.sqrt(2 * G * Math.abs(dh));
};

/** A lock's stage now. */
export const lockStage = (L) => L.stage;

/** The keeper's work at lock L (its cycle: `cycle` s a gate stands open; his paddles while it fills or empties). */
function keeper(sim, L, T) {
  const up = L.up.g, dn = L.dn.g, C = L.chamber;
  const w = sim.world;
  L.t += T;
  const say = (name) => (w.events ??= []).push({ type: 'lock', pos: C ? up.p.slice() : [0, 0, 0], time: w.time ?? 0, name });
  const near = (A, B) => Math.abs(A.level - B.level) < REACH.settle;
  switch (L.stage) {
    case 'start':
      // (the chamber starts at the lower level, its lower gate opened for the boat)
      if (up.open) shutSluice(sim, up);
      L.stage = 'emptying';
      L.t = 0;
      break;
    case 'lowerOpen':
      if (L.t >= L.cycle) {
        shutSluice(sim, dn);
        L.stage = 'filling';
        L.t = 0;
        say('lock: the lower gate shut behind the boat; the upper paddles drawn, the chamber filling');
      }
      break;
    case 'filling':
      if (near(C, L.up.up) || L.t > 120) {
        releaseSluice(sim, up);
        L.stage = 'upperOpen';
        L.t = 0;
        say('lock: full to the upper level; the upper gate opened');
      }
      break;
    case 'upperOpen':
      if (L.t >= L.cycle) {
        shutSluice(sim, up);
        L.stage = 'emptying';
        L.t = 0;
        say('lock: the upper gate shut; the lower paddles drawn, the chamber emptying');
      }
      break;
    case 'emptying':
      if (near(C, L.dn.dn) || L.t > 120) {
        releaseSluice(sim, dn);
        L.stage = 'lowerOpen';
        L.t = 0;
        L.cycles = (L.cycles ?? 0) + 1;
        say('lock: down to the lower level; the lower gate opened');
      }
      break;
  }
}

const TMP = { Q: 0, v: 0 };

/** River r's reaches over T s: the keepers' work, the levels, the flow along each reach, the voxels a layer at a time. */
export function stepReaches(sim, r, T) {
  const w = sim.world;
  if (!r.id || !(w.sluices?.length || w.weirs?.length)) return;
  if (!r.reach || r.reach.sig !== sigOf(w)) init(w, r);
  const { list, R, locks, end } = r.reach;
  if (!list.length) return;
  for (const L of locks) if (L.cycle > 0) keeper(sim, L, T);
  const Q0 = Math.max(0, r.flow ?? 0);
  const Qn = Math.max(Q0, 0.05);
  const n = REACH.sub, dt = T / n;
  const q = new Float64Array(list.length);
  for (let it = 0; it < n; it++) {
    for (let j = 0; j < list.length; j++) {
      const s = list[j];
      let Q = through(s, TMP).Q;
      // (a lock's paddles, drawn while it fills or empties)
      for (const L of locks) {
        if (L.stage === 'filling' && s === L.up) Q += paddle(s.up, s.dn, L.paddles);
        if (L.stage === 'emptying' && s === L.dn) Q += paddle(s.up, s.dn, L.paddles);
      }
      // (never more than levels them in this step: no overshoot)
      const A = s.up.A, B = s.dn.A;
      const dh = s.up.level - s.dn.level;
      const cap = (Math.abs(dh) * ((A * B) / (A + B))) / dt;
      Q = Q > 0 ? (dh > 0 ? Math.min(Q, cap) : 0) : dh < 0 ? Math.max(Q, -cap) : 0;
      q[j] = Q;
      // (a gate let go: a wave down the reach below it, from its level as it stood: waveFront)
      if (s.kind === 'gate' && s.g.open && s.wasShut) s.dn.wave = { x: 0, base: s.dn.level };
      if (s.kind === 'gate') s.wasShut = !s.g.open;
    }
    // what runs out at the path's end, at its own flow at its own level
    const E = R[R.length - 1];
    const dE = Math.max(0, E.level - end.bed), dN = Math.max(0.05, end.level - end.bed);
    const qEnd = Math.min(Qn * Math.pow(dE / dN, 5 / 3), (E.A * dE) / dt);
    for (let i = 0; i < R.length; i++) {
      const qi = i === 0 ? Q0 : q[i - 1];
      const qo = i === R.length - 1 ? qEnd : q[i];
      const X = R[i];
      X.level += ((qi - qo) * dt) / X.A;
      X.level = Math.max(X.floor, X.level);
      if (X.level > X.top) {
        // over its banks: spilt onto the ground (the sheet, when there is one), at the reach's foot
        const m3 = (X.level - X.top) * X.A;
        X.spilt += m3;
        if (w.puddles) {
          const s = r.stations[Math.max(X.k0, X.k1 - 2)];
          pourIntoSheet(w, s.p[0] - s.t[2] * (s.half + 0.6), s.p[2] + s.t[0] * (s.half + 0.6), m3);
        }
        X.level = X.top;
      }
      X.qin = qi;
      X.qout = qo;
    }
  }
  // the flow along each reach (in at its top, out at its foot), the jet at each structure
  const N = r.stations.length;
  for (const X of R)
    for (let k = X.k0; k < X.k1; k++) {
      const f = X.k1 - X.k0 > 1 ? (k - X.k0) / (X.k1 - X.k0 - 1) : 1;
      r.reachQ[k] = Math.max(0, X.qin + (X.qout - X.qin) * f);
    }
  r.jetV.fill(NaN);
  for (const s of list) {
    through(s, TMP);
    r.jetV[s.k] = Math.max(0, TMP.v);
    if (TMP.v <= 0 && s.k + 1 < N) r.reachQ[s.k] = 0;
  }
  // its surface along each reach: the slope the flow through it needs, a wave running down it
  for (const X of R) reachProfile(r, X, T);
  // the voxels: each reach's stations at its level, a layer at a time
  const h = w.h;
  let moved = false;
  for (const X of R) {
    for (let k = X.k0; k < X.k1; k++) {
      const y = Math.round((X.level + X.off[k - X.k0]) / h) * h;
      const s = r.stations[k];
      if (Math.abs(s.p[1] - y) < h * 0.5) continue;
      if (y < s.p[1]) drain(w, r, k, y);
      s.p[1] = y;
      moved = true;
    }
  }
  if (moved) r._sec = null;
}

/**
 * Reach X's surface along it (X.off: m over or under its level at each of its stations; their mean, by the
 * stations' areas, 0: its volume is its level's):
 *  - the slope the flow through it needs (Manning: S = (n·Q)² / (A²·R^(4/3)), Q the flow at each station
 *    (r.reachQ), A and R its section at the reach's level): it falls from its top to its foot; still water
 *    (a gate shut at both ends, nothing coming in) lies level;
 *  - a wave (X.wave, started by a gate let go above it): its front runs down the reach at √(g·y) + v (y the
 *    reach's mean depth as it stood, v the flow's speed), the water let in since (its level over the wave's
 *    base) standing behind the front, the water ahead still at the base; at the reach's foot it is spent.
 *  → X.front: how far down the reach the wave's front is (m; null: no wave).
 */
export function reachProfile(r, X, T) {
  const RR = RULES.reach;
  const n = X.k1 - X.k0;
  const off = X.off;
  off.fill(0);
  // the slope: up from the foot, station by station
  let rise = 0, sum = 0, depthSum = 0;
  for (let i = n - 1; i >= 0; i--) {
    const s = r.stations[X.k0 + i];
    const b = 2 * s.half;
    const y = Math.max(RR.minDepth, X.level - (s.bed ?? X.floor));
    depthSum += y * X.a[i];
    const A = b * y, P = b + 2 * y;
    const Q = r.reachQ?.[X.k0 + i] ?? 0;
    const nM = RULES.manning[s.lining] ?? RULES.manning.earth;
    const S = Math.min(RR.maxSlope, (nM * Q) ** 2 / (A * A * Math.pow(A / P, 4 / 3)));
    if (i < n - 1) rise += S * X.ds[i];
    off[i] = rise;
    sum += rise * X.a[i];
  }
  const meanDepth = depthSum / X.A;
  // (no more than maxRise of its depth, top to foot)
  const k = rise > RR.maxRise * meanDepth ? (RR.maxRise * meanDepth) / rise : 1;
  const mean = sum / X.A;
  for (let i = 0; i < n; i++) off[i] = (off[i] - mean) * k;
  // the wave
  const W = X.wave;
  X.front = null;
  if (!W) return off;
  // (what has come in since it was let go: nothing yet, or the reach drawn down at its foot meanwhile: no step)
  const d = Math.max(0, X.level - W.base);
  const yb = Math.max(RR.minDepth, W.base - X.floor);
  const v = X.qin / Math.max(0.01, (X.A / Math.max(0.5, X.len)) * yb);
  W.x += (Math.sqrt(9.81 * yb) + v) * T;
  if (W.x >= X.len) {
    X.wave = null;
    return off;
  }
  let behind = 0;
  for (let i = 0; i < n; i++) if (X.along[i] <= W.x) behind += X.a[i];
  const f = Math.max(RR.minBehind, behind / X.A);
  for (let i = 0; i < n; i++) off[i] += X.along[i] <= W.x ? d * (1 / f - 1) : -d;
  X.front = W.x;
  return off;
}

/** The water over level y taken out of station k's columns (its reach lowered). */
function drain(w, r, k, y) {
  const sec = r._sec?.[k];
  if (!sec) return;
  const { nx, ny, h, mat } = w;
  const from = Math.round(y / h);
  for (const col of sec.cols) {
    const x = col % nx, z = (col - x) / nx;
    for (let j = from; j <= sec.y1 + 1 && j < ny; j++) {
      const i = x + nx * (j + ny * z);
      if (mat[i] === MAT.water) w.clearVoxel(i);
    }
  }
}
