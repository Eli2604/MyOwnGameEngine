import { MAT } from './materials.js';
import { waterStirAt } from './stirrers.js';
import { stepReaches } from './pathReaches.js';
import RULES from '../files/rules/waterPaths.json' with { type: 'json' };

/**
 * Running water: a stream, a waterfall, a river down to the sea (world.rivers, from the island's
 * waterfall: tools/authoring/lands/islandFall.js) and water mills turned by it (world.mills: library/models/mill.json).
 *
 * A river is a line of stations from its source to the sea, each with its cross-section (the
 * voxel columns across it) and the water's level there. Its water is voxels, held in level
 * reaches by sills of rock it pours over. The source gives a steady discharge Q (m³/s). Going
 * down the river, Q goes through every cross-section (continuity): the water there flows at
 * v = Q / A, A the open part of the section (water, less the ice on it). So it runs faster
 * where it is narrow or shallow (a mill race) and is slow in the pool; over a sill or the brink
 * of the fall it goes at the critical speed √(g·y_c), y_c = (q²/g)^⅓ (q = Q per metre of width).
 *
 *  - Dammed: a section with no open water and no room for any (a wall built across it, rubble
 *    filling it, a sill buried) lets nothing through: below it the river stands still.
 *  - Frozen: ice takes up the top of the section (sim/ice.js); frozen to the bottom, it is shut.
 *    Running water freezes more slowly than still water (it keeps stirring the cold surface
 *    water down): the river's speed per column is in `ice.run` for sim/ice.js.
 *  - Dried up (the water boiled off by lava, run out through a crater in the bank): the source
 *    fills it again, as fast as its Q allows, from the top down, as far as nothing blocks it.
 *  - The fall's spray keeps the ledge and the rocks round the pool wet.
 *
 * What floats goes with the current (riverCurrent: sim/stirrers.js waterStirAt, for loose things
 * and a swimmer), and it turns the water mills.
 *
 * The Terrain editor's water paths are rivers too (FEAT-235 W1, world/gen/terrain/waterPaths.js pathRivers). What
 * stands in a river and pierces its surface (a rock, a pier, a wreck, a heavy thing sunk on its bed) the
 * stream goes round (findObstacles, every second; roundObstacles in riverCurrent: potential flow past a
 * disc, faster beside it, a slack eddy behind it; a rock under the surface by the share of the depth it takes, the
 * water over it faster: WP-W5), and it is white water there (r.foam).
 *
 * A water wheel (undershot: its paddles dip into the current): the water pushes on the
 * immersed paddles with the drag of the flow relative to them, F = ½ ρ Cd A (v − u)|v − u|, u = ωR
 * the paddles' own speed; against that the friction of its bearings, gears and millstones (a
 * steady torque) and some damping. I dω/dt = F R − τ: it spins up over seconds (its inertia:
 * the wheel, the gearing, the runner stone), runs at a little less than the water's speed, and
 * runs down and stops when the water stops (dammed, dry), the paddles are out of the water, or
 * the ice grips them.
 */
const G = 9.81;
const RHO = 1000;
const TICK = 0.25; // s between updates of the river (the mills step every step)

/** The cross-sections of a river's stations: the voxel columns across each, the water's layers. */
function sections(w, r) {
  if (r._sec && r._secH === w.h && r._secN === w.nx) return r._sec;
  const { h, nx, nz } = w;
  r._sec = r.stations.map((s) => {
    const ax = -s.t[2];
    const az = s.t[0];
    const cols = new Set();
    const half = Math.max(s.half, h * 0.5);
    for (let d = -half + h * 0.25; d <= half - h * 0.25 + 1e-6; d += h * 0.5) {
      const cx = Math.floor((s.p[0] + ax * d) / h);
      const cz = Math.floor((s.p[2] + az * d) / h);
      if (cx >= 0 && cz >= 0 && cx < nx && cz < nz) cols.add(cx + nx * cz);
    }
    const level = s.p[1];
    return {
      cols: [...cols],
      y0: Math.max(0, Math.round(s.bed / h)), // the water's layers: y0 .. y1
      y1: Math.round(level / h) - 1,
      over: Math.round(level / h), // over a sill or the brink: the layer the water goes through
      width: 2 * half,
    };
  });
  r._secH = h;
  r._secN = nx;
  // (the columns a river runs in: its shallow water there is the river's, not water stranded on the land for the
  // sheet, sim/openWater.js strandedToSheet: else a one-layer race is taken and refilled every tick)
  if (!w.riverCols || w.riverCols.length !== nx * nz) w.riverCols = new Uint8Array(nx * nz);
  for (const c of r._sec) for (const col of c.cols) w.riverCols[col] = 1;
  return r._sec;
}

/** One step of the rivers (every TICK s) and of the mills (every step). */
export function stepRivers(sim, dt) {
  const w = sim.world;
  for (const r of w.rivers ?? []) {
    r._acc = (r._acc ?? TICK) + dt;
    if (r._acc >= TICK) {
      updateRiver(sim, r, r._acc);
      r._acc = 0;
    }
  }
  for (const m of w.mills ?? []) stepMill(sim, m, dt);
}

function updateRiver(sim, r, T) {
  const w = sim.world;
  // (a path's reaches between its gates, weirs and locks: their levels, the flow through each: sim/pathReaches.js)
  stepReaches(sim, r, T);
  const RQ = r.reach?.list.length ? r.reachQ : null;
  const { nx, ny, h, mat } = w;
  const sec = sections(w, r);
  const N = r.stations.length;
  if (!r.v || r.v.length !== N) {
    r.v = new Float32Array(N);
    r.area = new Float32Array(N);
  }
  const ice = w.ice;
  if (ice && !ice.run) ice.run = new Float32Array(w.nx * w.nz);
  const water = MAT.water;
  const Q0 = Math.max(0, r.flow ?? 0);
  let Q = Q0;
  let budget = Math.min(60, (Q0 * T) / h ** 3 + 1); // voxels of water the source can put back this tick
  const warm = Math.max(2, Math.min(16, w.ambient)); // (spring water)
  r.blockedAt = -1;
  r.fallQ = 0;
  let mouth = -1;
  for (let k = 0; k < N; k++) {
    const s = r.stations[k];
    const c = sec[k];
    // (on a path cut by its structures: the flow through this reach here, the jet through a structure)
    if (RQ) Q = RQ[k];
    if (RQ && !Number.isNaN(r.jetV[k])) {
      r.v[k] = r.jetV[k];
      r.area[k] = r.v[k] > 0 ? Q / r.v[k] : 0;
      continue;
    }
    if (Q <= 0) {
      r.v[k] = 0;
      r.area[k] = 0;
      continue;
    }
    if (s.kind === 'sea') {
      // out into the sea: it spreads and slows
      if (mouth < 0) mouth = k;
      const fade = Math.max(0, 1 - ((k - mouth) * 0.25) / 3);
      r.v[k] = (Q / (c.width * 0.8)) * fade;
      r.area[k] = c.width * 0.8;
      continue;
    }
    if (s.kind === 'sill' || s.kind === 'fall') {
      // over the top: the layer over the sill must be open (or water)
      let open = 0;
      for (const col of c.cols) {
        const x = col % nx;
        const z = (col - x) / nx;
        if (c.over >= ny) {
          open++;
          continue;
        }
        const m = mat[x + nx * (c.over + ny * z)];
        if (!m || m === water) open++;
      }
      if (!open) {
        block(r, k);
        Q = 0;
        r.v[k] = 0;
        continue;
      }
      const wd = (open / c.cols.length) * c.width;
      const yc = Math.cbrt(((Q / wd) ** 2) / G);
      r.v[k] = Math.sqrt(G * yc);
      r.area[k] = wd * yc;
      if (s.kind === 'fall') r.fallQ = Q;
      continue;
    }
    // a reach (the stream, the pool, the river): the open water across it
    let depth = 0;
    let room = 0;
    for (const col of c.cols) {
      const x = col % nx;
      const z = (col - x) / nx;
      let d = 0;
      for (let y = c.y0; y <= c.y1 && y < ny; y++) {
        const i = x + nx * (y + ny * z);
        const m = mat[i];
        if (m === water) d += h;
        else if (!m) {
          room++;
          // the source fills it again (from the bottom up), as fast as its flow allows
          if (budget >= 1 && (y === c.y0 || mat[i - nx])) {
            w.setVoxel(i, water, { temp: warm, variation: 0.03 });
            budget--;
            d += h;
          }
        }
      }
      // the ice on it takes up the top of it
      if (ice && ice.top[col] !== -1) d = Math.max(0, d - ice.thick[col]);
      depth += d;
    }
    const A = (depth / c.cols.length) * c.width;
    if (A < 0.01 && !room) {
      // dammed, or frozen to the bottom: nothing gets through
      block(r, k);
      Q = 0;
      r.v[k] = 0;
      r.area[k] = 0;
      continue;
    }
    r.area[k] = A;
    r.v[k] = Math.min(3, Q / Math.max(A, 0.03 * c.width));
    if (ice) for (const col of c.cols) ice.run[col] = r.v[k];
  }
  r.Q = Q0;
  r.Qout = Q;
  // what stands in it (looked at every OBS_EVERY s: a rock rolled in, a pier built, a heavy thing sunk on its bed)
  r._obsAcc = (r._obsAcc ?? OBS_EVERY) + T;
  if (r._obsAcc >= OBS_EVERY) {
    findObstacles(w, r);
    r._obsAcc = 0;
  }
  // the spray off the foot of the fall wets what is round it (the ledge behind it too)
  const F = r.fall;
  if (F && r.fallQ > 0) {
    const land = [F.pool[0] - F.dir[0] * F.poolR[0] * 0.3, F.pool[1] + 0.6, F.pool[2] - F.dir[2] * F.poolR[0] * 0.3];
    sim.douse(land, Math.max(1.5, F.width), Math.min(20, r.fallQ * T * 4));
    if (F.ledge) sim.douse([F.ledge.mid[0], F.ledge.y + 0.3, F.ledge.mid[2]], 1.2, Math.min(4, r.fallQ * T));
  }
}

function block(r, k) {
  if (r.blockedAt < 0) r.blockedAt = k;
}

/**
 * The current of the rivers at (x, z): [vx, vz] (m/s) added into out. Along the river, fastest in
 * its middle, with a little drift in towards its middle (what floats is kept off the banks).
 */
export function riverCurrent(w, x, z, out = [0, 0]) {
  for (const r of w.rivers ?? []) {
    if (!r.v) continue;
    const best = nearestStation(r, x, z);
    if (best < 0) continue;
    const s = r.stations[best];
    const dx = x - s.p[0];
    const dz = z - s.p[2];
    const along = dx * s.t[0] + dz * s.t[2];
    const lat = -dx * s.t[2] + dz * s.t[0];
    const d = Math.abs(lat);
    if (Math.abs(along) > 0.8 || d > s.half + 0.4) continue;
    const prof = d < s.half ? 1.1 * (1 - 0.3 * (d / s.half) ** 2) : 0.7 * (1 - (d - s.half) / 0.4);
    const sp = r.v[best] * prof;
    const inward = -0.15 * sp * Math.max(-1, Math.min(1, lat / Math.max(0.3, s.half)));
    const ux = s.t[0] * sp - s.t[2] * inward;
    const uz = s.t[2] * sp + s.t[0] * inward;
    // (round what stands in it: a rock, a pier, a wreck; FEAT-235 W1)
    if (r.obstacles?.length) roundObstacles(r, x, z, ux, uz, out);
    else (out[0] += ux), (out[1] += uz);
  }
  return out;
}

/** The water's surface at (x, z) under the height `from` (the top of a column of water, or the sea), or null. */
function surfaceAt(w, x, z, from) {
  const cx = Math.floor(x / w.h);
  const cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
  // (from under the wheel's own axle, down: the first thing there)
  const y = Math.min(w.colTop[cx + w.nx * cz], Math.floor(from / w.h));
  for (let k = Math.min(y, w.ny - 1); k >= 0; k--) {
    const m = w.mat[w.idx(cx, k, cz)];
    if (!m) continue;
    if (m === MAT.water) return (k + 1) * w.h;
    break;
  }
  return w.sea && !w.vacuum ? w.sea.level : null;
}

/** One step of a water wheel (see the top of this file). */
export function stepMill(sim, m, dt) {
  const w = sim.world;
  const R = m.radius;
  const a = m.axis;
  // its axle: gone (burnt through, blown apart), the wheel is gone with it
  const hub = w.voxelAt ? w.voxelAt(m.p[0], m.p[1], m.p[2]) : -1;
  if (hub >= 0 && !w.mat[hub]) {
    if (!m.broken) w.events.push({ type: 'millBroken', pos: m.p, time: w.time, name: m.label ?? 'water wheel' });
    m.broken = true;
  }
  // the bottom of the wheel, and which way its rim goes there turning forwards (axis × down)
  const bx = m.p[0];
  const bz = m.p[2];
  const t = [a[2], 0, -a[0]];
  const low = m.p[1] - R;
  // (from over its paddle tips down; else the water running over the ground: a race fed as a sheet, sim/runoff.js)
  const surf = surfaceAt(w, bx, bz, low + m.paddle + w.h * 0.5) ?? sheetSurface(w, bx, bz);
  const immersion = m.broken || surf == null ? 0 : Math.max(0, Math.min(m.paddle, surf - low));
  const cur = waterStirAt(w, bx, bz); // (the rivers' current, the whirlpools', the sheet's)
  const vt = cur[0] * t[0] + cur[1] * t[2];
  // ice round its foot grips the paddles
  // (round its foot: the column under its axle itself is no open water)
  let frozen = false;
  if (w.ice && immersion > 0)
    for (const k of [0, -0.6, 0.6]) {
      const ice = w.ice.at(w, bx + t[0] * k * R, bz + t[2] * k * R);
      if (ice && ice.thick > 0.02) frozen = true;
    }
  // an overshot wheel: the weight of the water in its buckets (filled by a spout over it, sim/waterForce.js)
  const tw = m.kind === 'overshot' && !m.broken ? overshot(m, dt) : 0;
  const I = m.inertia + (m.waterKg ?? 0) * R * R;
  let om = m.omega;
  if (frozen || m.broken) om *= Math.exp(-dt / 0.3);
  else {
    const A = m.width * immersion;
    const k = 0.5 * RHO * m.cd * A * Math.abs(vt - om * R); // N per m/s of slip
    // (implicit in the water's drag: stable for any step)
    om = (I * om + dt * (k * R * vt + tw)) / (I + dt * (k * R * R + m.damping));
    const dec = (dt * m.friction) / I;
    om = Math.sign(om) * Math.max(0, Math.abs(om) - dec);
    m.torque = k * R * (vt - om * R) + tw;
  }
  if (Math.abs(om) < 1e-4) om = 0;
  m.omega = om;
  m.angle = (m.angle + om * dt) % (Math.PI * 2);
  m.water = vt; // the water's speed along the rim at the bottom (m/s)
  m.immersion = immersion;
  m.frozen = frozen;
  m.rpm = (om * 60) / (2 * Math.PI);
}

/** The water running over the ground at (x, z) (the sheet, sim/rainPuddles.js): its surface, or null. */
function sheetSurface(w, x, z) {
  const P = w.puddles;
  if (!P || !(P.total > 0)) return null;
  const cx = Math.floor(x / P.h), cz = Math.floor(z / P.h);
  if (cx < 0 || cz < 0 || cx >= P.nx || cz >= P.nz) return null;
  const c = cx + P.nx * cz;
  return P.depth[c] > 0.01 ? P.base[c] + P.depth[c] : null;
}

/**
 * An overshot wheel's buckets (PLAN3 FL): m.buckets kg of water in each (m.paddles of them, at
 * angle a_k = angle + 2πk/n in the wheel's plane, a = π/2 its top, a = 0 its +t side). What a spout
 * pours on it (m.inflow m³ since the last step, sim/waterForce.js) goes into the bucket nearest where
 * it comes down; a bucket holds its water going down the loaded side and spills it towards the bottom
 * (m.spilled, m³: sim/waterForce.js puts it on the ground or in the race under it); coming up it is
 * empty. The torque of the water's weight about the axle: −g·R·Σ m_k·cos a_k. → N·m
 */
function overshot(m, dt) {
  const n = m.paddles ?? 12;
  const B = (m.buckets ??= new Array(n).fill(0));
  const R = m.radius;
  const cap = m.bucketKg ?? 0.5 * m.width * (m.paddle ?? 0.3) ** 2 * RHO;
  const s = m.turn ?? -1; // (the way it turns, the angle falling: its loaded side is +t)
  const TWO = Math.PI * 2;
  if (m.inflow > 0) {
    const a = m.axis, t = [a[2], 0, -a[0]];
    const q = m.inflowAt ?? [m.p[0], m.p[1] + R, m.p[2]];
    const ain = Math.atan2(q[1] - m.p[1], (q[0] - m.p[0]) * t[0] + (q[2] - m.p[2]) * t[2]);
    let best = 0, bd = Infinity;
    for (let k = 0; k < n; k++) {
      const x = m.angle + (TWO * k) / n - ain;
      const d = Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
      if (d < bd) (bd = d), (best = k);
    }
    const kg = m.inflow * RHO;
    const take = Math.min(kg, Math.max(0, cap - B[best]));
    B[best] += take;
    m.spilled = (m.spilled ?? 0) + (kg - take) / RHO;
    m.inflow = 0;
  }
  let tau = 0, tot = 0;
  for (let k = 0; k < n; k++) {
    const ak = m.angle + (TWO * k) / n;
    // how far past the top it has come, the way it turns (0 at the top, π at the bottom)
    let phi = (s * (ak - Math.PI / 2)) % TWO;
    if (phi < 0) phi += TWO;
    const hold = phi < 1.9 ? 1 : phi < 2.7 ? 1 - (phi - 1.9) / 0.8 : phi > TWO - 0.7 ? 1 : 0;
    const keep = cap * hold;
    if (B[k] > keep) {
      m.spilled = (m.spilled ?? 0) + (B[k] - keep) / RHO;
      B[k] = keep;
    }
    tau += -9.81 * R * B[k] * Math.cos(ak);
    tot += B[k];
  }
  m.waterKg = tot;
  m.waterTorque = tau;
  return tau;
}

/* ---------------- what stands in the stream (FEAT-235 W1) ---------------- */

const OBS_EVERY = 1; // s between looks at what stands in a river (rocks, piers, a wreck, heavy things on its bed)

/**
 * What stands in a river and pierces its surface: solid voxels at its top water layer, inside its
 * channel (not its banks), gathered in clumps (a rock, a pier, a wreck: each a disc of its area), and
 * heavy loose things lying on its bed (sunk, too heavy to float); and a rock under its surface taking a share f of its
 * depth (from waterPaths.json obstacles.submergedMin: WP-W5), the stream bent round it by that share and faster over
 * it. → r.obstacles [{ x, z, R, k, f (1: it pierces the surface) }], k the
 * station it stands at; r.foam[k] 0..1 (white water where the stream meets one: render/waterworks.js).
 * A clump that fills most of the width is a weir or a dam, not an obstacle: the section's area has it.
 */
export function findObstacles(w, r) {
  const { nx, ny, h, mat } = w;
  const sec = sections(w, r);
  const water = MAT.water;
  const N = r.stations.length;
  const seen = new Map(); // column → { k: the station it was found at, top: its highest solid layer, f: the share of the depth it takes }
  // (a water wheel's own race and frame are not in its way: its mill's voxels left out)
  const mills = new Set((w.mills ?? []).map((m) => m.owner).filter((o) => o != null));
  for (const [col, k] of channelColumns(w, r)) {
    const y = sec[k].y1;
    if (y < 0 || y >= ny) continue;
    const x = col % nx;
    const z = (col - x) / nx;
    const i = x + nx * (y + ny * z);
    const solid = (j) => {
      const q = x + nx * (j + ny * z);
      const m = mat[q];
      return m && m !== water && !(mills.size && w.owner && mills.has(w.owner[q]));
    };
    if (solid(y)) {
      seen.set(col, { k, top: y, f: 1 });
      continue;
    }
    // (under the surface: a rock on the bed taking a share of the depth bends the stream by that share, WP-W5)
    const y0 = sec[k].y0;
    for (let j = y - 1; j >= y0; j--)
      if (solid(j)) {
        const f = (j - y0 + 1) / (y - y0 + 1);
        if (f >= RULES.obstacles.submergedMin) seen.set(col, { k, top: j, f });
        break;
      }
  }
  // the clumps (4-neighbours), each a disc of its area
  const out = [];
  const left = new Set(seen.keys());
  for (const c0 of seen.keys()) {
    if (!left.has(c0)) continue;
    left.delete(c0);
    const stack = [c0];
    let n = 0, sx = 0, sz = 0, kk = seen.get(c0).k, top = 0, fm = 0;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    while (stack.length) {
      const c = stack.pop();
      const x = c % nx, z = (c - x) / nx;
      n++;
      (top = Math.max(top, seen.get(c).top)), (fm = Math.max(fm, seen.get(c).f));
      sx += x;
      sz += z;
      (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z));
      for (const d of [1, -1, nx, -nx]) {
        const q = c + d;
        if (left.has(q)) {
          left.delete(q);
          stack.push(q);
        }
      }
    }
    const s = r.stations[kk];
    // (across the stream: how much of its width the clump takes)
    const span = (Math.abs((x1 - x0 + 1) * s.t[2]) + Math.abs((z1 - z0 + 1) * s.t[0])) * h;
    if (span > 1.6 * s.half) continue;
    // (in the stream, not a bump of its bank: open water on both sides of it, the stream splits round it)
    const cxw = (sx / n + 0.5) * h, czw = (sz / n + 0.5) * h;
    const R0 = h * (Math.sqrt(n / Math.PI) + 0.15);
    // (round it at its top: the stream's surface, or the rock's top under it)
    const y = top;
    const wetAt = (sg) => {
      const e = sg * (R0 + 1.5 * h);
      const X = Math.floor((cxw - s.t[2] * e) / h), Z = Math.floor((czw + s.t[0] * e) / h);
      return X >= 0 && Z >= 0 && X < nx && Z < w.nz && mat[X + nx * (y + ny * Z)] === water;
    };
    if (!wetAt(1) || !wetAt(-1)) continue;
    out.push({ x: cxw, z: czw, R: R0, k: kk, f: fm });
  }
  // heavy loose things on its bed
  for (const o of w.loose ?? []) {
    if (o.gone || o.held || o.flying || !o.onBed || !(o.r >= 0.25)) continue;
    const k = nearestStation(r, o.p[0], o.p[2]);
    if (k < 0) continue;
    const s = r.stations[k];
    const lat = Math.abs(-(o.p[0] - s.p[0]) * s.t[2] + (o.p[2] - s.p[2]) * s.t[0]);
    if (lat < s.half && o.p[1] + o.half > s.p[1] - h) out.push({ x: o.p[0], z: o.p[2], R: o.r, k, f: 1, loose: o });
  }
  r.obstacles = out;
  const foam = (r.foam ??= new Float32Array(N));
  foam.fill(0);
  for (const b of out) {
    const reach = Math.ceil((b.R * 3) / 0.5);
    for (let j = Math.max(0, b.k - 1); j <= Math.min(N - 1, b.k + reach); j++) foam[j] = Math.max(foam[j], Math.min(1, (b.R / Math.max(0.3, r.stations[j].half)) * 1.5) * (b.f ?? 1) * (1 - (j - b.k) / (reach + 1)));
  }
  return out;
}

/**
 * The columns of a river's channel, its banks left out (each with its station): between its stations
 * too (their sections are lines across it). Made once (the stations do not move).
 */
function channelColumns(w, r) {
  if (r._chan && r._chanH === w.h) return r._chan;
  const { h, nx, nz } = w;
  const N = r.stations.length;
  const out = new Map();
  for (let k = 0; k < N; k++) {
    const s = r.stations[k];
    if (s.kind === 'sea' || s.kind === 'fall' || s.kind === 'sill') continue;
    const nb = r.stations[k + 1] ?? r.stations[k - 1];
    const gap = nb ? Math.hypot(nb.p[0] - s.p[0], nb.p[2] - s.p[2]) : h;
    const margin = Math.max(1.5 * h, 0.2 * s.half);
    const ax = -s.t[2], az = s.t[0];
    for (let a = -gap / 2; a <= gap / 2 + 1e-6; a += h * 0.5)
      for (let d = -(s.half - margin); d <= s.half - margin + 1e-6; d += h * 0.5) {
        const cx = Math.floor((s.p[0] + s.t[0] * a + ax * d) / h);
        const cz = Math.floor((s.p[2] + s.t[2] * a + az * d) / h);
        if (cx >= 0 && cz >= 0 && cx < nx && cz < nz && !out.has(cx + nx * cz)) out.set(cx + nx * cz, k);
      }
  }
  r._chan = out;
  r._chanH = h;
  return out;
}

/** The nearest station of a river to (x, z) within 6 m (−1: none), by a grid of its stations. */
export function nearestStation(r, x, z) {
  const G = (r._grid ??= stationGrid(r));
  const gx = Math.floor(x / 6), gz = Math.floor(z / 6);
  let best = -1;
  let bd = 36;
  for (let a = gx - 1; a <= gx + 1; a++)
    for (let b = gz - 1; b <= gz + 1; b++) {
      const L = G.get(a * 73856093 + b);
      if (!L) continue;
      for (const k of L) {
        const s = r.stations[k];
        const d2 = (x - s.p[0]) ** 2 + (z - s.p[2]) ** 2;
        if (d2 < bd || (d2 === bd && k < best)) (bd = d2), (best = k);
      }
    }
  return best;
}
function stationGrid(r) {
  const G = new Map();
  r.stations.forEach((s, k) => {
    const key = Math.floor(s.p[0] / 6) * 73856093 + Math.floor(s.p[2] / 6);
    let L = G.get(key);
    if (!L) G.set(key, (L = []));
    L.push(k);
  });
  return G;
}

/**
 * The stream round what stands in it, added to the current (ux, uz) at (x, z): the flow past a
 * cylinder (potential flow: stopped at its nose, up to ~1.6 × as fast beside it: 2 × in theory, less
 * by the separation a real stream has), and its wake: a slack eddy behind it (downstream), the water
 * there turning back on itself at the middle, widening and filling in over ~6 radii. → out [vx, vz].
 */
function roundObstacles(r, x, z, ux, uz, out) {
  let vx = ux, vz = uz;
  const U = Math.hypot(ux, uz);
  if (U < 1e-4) return (out[0] += ux), (out[1] += uz), out;
  const ex = ux / U, ez = uz / U;
  for (const b of r.obstacles) {
    const dx = x - b.x, dz = z - b.z;
    const R = b.R;
    if (dx * dx + dz * dz > 64 * R * R) continue;
    // (a rock under the surface: the stream bent by the share of the depth it takes, faster over it)
    const f = b.f ?? 1;
    const xi = dx * ex + dz * ez; // along the stream
    const eta = -dx * ez + dz * ex; // across it
    const r2 = xi * xi + eta * eta;
    if (r2 < R * R) {
      if (f >= 1) return out; // (inside it: still)
      const over = Math.min(RULES.obstacles.overMax, 1 / (1 - 0.5 * f)) - 1;
      vx += ux * over;
      vz += uz * over;
      continue;
    }
    const k = (R * R) / (r2 * r2);
    // (W' = U (1 − R²/z²): its change from the free stream, 0.6 of it)
    let du = -U * k * (xi * xi - eta * eta) * 0.6 * f;
    let dv = -U * k * 2 * xi * eta * 0.6 * f;
    // the wake: behind it, a slack eddy
    if (xi > 0) {
      const bw = R * (1 + (0.15 * xi) / R);
      const a = Math.abs(eta) / bw;
      if (a < 1 && xi < 7 * R) {
        const g = Math.exp(-Math.max(0, xi - R) / (2.5 * R)) * (1 - a * a) * f;
        const slack = U * 1.15 * g; // (more than the stream's speed at its middle: it turns back there)
        du -= slack;
        dv += -Math.sign(eta) * U * 0.25 * g * a; // (the eddy's water drawn in behind it)
        du = Math.max(du, -U * 1.2);
      }
    }
    vx += du * ex - dv * ez;
    vz += du * ez + dv * ex;
  }
  out[0] += vx;
  out[1] += vz;
  return out;
}

/** Is (x, z) on a river's sill or the brink of its fall (the water running thin and fast over the rock)? */
export function onSill(w, x, z) {
  for (const r of w.rivers ?? []) {
    const k = nearestStation(r, x, z);
    if (k < 0) continue;
    const s = r.stations[k];
    if (s.kind !== 'sill' && s.kind !== 'fall') continue;
    if (Math.abs(-(x - s.p[0]) * s.t[2] + (z - s.p[2]) * s.t[0]) <= s.half + 0.2) return true;
  }
  return false;
}
