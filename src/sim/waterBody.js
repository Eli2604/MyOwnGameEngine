import { MAT } from './materials.js';
import { waterStirAt } from './stirrers.js';
import { splashAt } from './cetaceans.js';
import { pushSpray } from './hullSpray.js';
import { wakeField, placeWake, WAKE } from './waterWake.js';
import { buoyancy } from '../physics/forces.js';
import { seaLevelOf } from './ground.js';
import { emitSound } from '../ai/perception.js';
import { BUBBLE_DB } from '../ai/dive.js';
import { PATCH, patchRadius, surfaceClutter, patchShow, patchOf } from './bubblePatches.js';

/**
 * One engine for the water (PLAN3 DU): what water is where, and what happens to what goes into it.
 *
 * The sea, a lake, a pond, a river, a puddle and the rain's sheet on the ground are one thing here,
 * told apart by their size, depth, flow and waves, not by a code path of their own. Every piece that
 * asks "is there water here, how deep, how high, which way does it run" asks waterBody; every piece
 * that puts something into the water (a man wading or swimming, a car or a tank in a ford, a boat,
 * a body falling in, a stone, the rain, blood) goes through the one interaction layer: the wave
 * field round the eye (sim/waterWake.js: bow waves, wakes, a cavity's rings), the crown of drops,
 * the foam and the sound (sim/cetaceans.js splashAt), the spray's pool (sim/hullSpray.js pushSpray,
 * drawn as a volume by render/waveSpray.js), the bubbles (here). Drawn by the one surface shader
 * (render/waterOptics.js WATER_GLSL, WATER_SURFACE_GLSL, WAKE_GLSL) on every water: the sea
 * (render/ocean.js), the inland water (render/waterSurface.js) and the rain's water
 * (render/rainPuddles.js), with its tiers (render/waterMirror.js, render/quality.js).
 *
 *  - waterBody(w, x, z): { kind ('sea' | 'lake' | 'pond' | 'river' | 'puddle' | 'sheet' | 'spill'),
 *    surface, bed, depth (m), flow [vx, vz] (m/s), open (past the world's edge), mat (the bed's) }
 *    or null (dry). A vehicle's or a boat's own voxels standing in it are seen through (the water is
 *    under and round its hull: a tank wading a pond is in the pond).
 *  - intoWater(w, { p, v, L, mass, air, flat }): a body falling or thrown in at p moving at v: the
 *    splash and crown by its speed and size, the cavity opened behind it that closes and sends out
 *    rings over the shared wave field, the sheet of spray, the air it carries down as bubbles.
 *  - immersed(V, mass, sub, vRel): the forces on a body in the water: its weight, Archimedes' lift
 *    ρ·g·V·sub, the water's drag ½·ρ·Cd·A·|v|·v; plungeStep integrates a body falling in, down and
 *    back up (a man in armour or with a heavy pack sinks, in a life vest he floats high).
 *  - waterForces(pw, w): the same forces on every body of a physics world in the water (a ragdoll's
 *    limbs, a thrown body, debris): installed once, a force generator; a body hitting the surface
 *    calls intoWater.
 *  - Bubbles (w.bubbles, stepBubbles): air let go under water rising at its terminal speed by its
 *    size (Clift, Grace & Weber: ~0.2-0.3 m/s for millimetres, √(g·d)·0.71 for the big caps), growing
 *    as the pressure falls, wobbling, bursting at the surface (a fleck of foam, a ring). Drawn by
 *    render/bubbles.js.
 *  - Breath bubbles (breathOut, releaseAir, stepBubblePatches; PLAN3 EO): what a man lets go as he
 *    breathes under water (scuba, a held breath, a rebreather's leak), each release a plume that boils
 *    up after depth / rise as a patch of foam rings (w.bubblePatches; sim/bubblePatches.js) that those
 *    looking at the water may notice (ai/perception.js noticePatch), drawn on the one surface.
 *  - floodedAt(w, x, z): the water of a flooded cave under the land (a cenote's passage to the sea,
 *    world/gen/terrain/cenote.js): the sea's, its top the cave's roof.
 */
export const RHO_W = 1000;
const G = 9.81;
const P_ATM = 10.33; // m of water: the air's pressure on the surface

/* ───────────────────────────── the water-body model ───────────────────────────── */

/** The kinds of water, by size, depth and flow (one model, one renderer: see the module's note). */
export const WATER_KINDS = ['sea', 'lake', 'pond', 'river', 'puddle', 'sheet', 'spill'];

/** Deeper than this (m) standing water is a lake, shallower a pond. */
export const LAKE_DEPTH = 3;
/** Faster than this (m/s) water runs as a river. */
export const RIVER_FLOW = 0.15;

/** Is voxel k a vehicle's or a boat's own (seen through for the water round it)? */
function through(w, k, own) {
  return own && own.size && w.owner && own.has(w.owner[k]);
}

/** The column at cell (cx, cz): { surface, bed, mat, i, hid } (surface null: no water in it; i the bed's voxel); hid: a vehicle stood in it. */
function column(w, cx, cz, own, from) {
  const h = w.h;
  const top = w.colTop ? w.colTop[cx + w.nx * cz] : w.ny - 1;
  let surface = null, bed = 0, mat = 0, hid = false, bi = -1;
  let y0 = Math.min(top, w.ny - 1, from);
  // (from under the water's top: up to it, the surface is the water's, not where it was looked from)
  if (y0 >= 0 && y0 < top && w.mat[cx + w.nx * (y0 + w.ny * cz)] === MAT.water) while (y0 < top && w.mat[cx + w.nx * (y0 + 1 + w.ny * cz)] === MAT.water) y0++;
  for (let y = y0; y >= 0; y--) {
    const k = cx + w.nx * (y + w.ny * cz);
    const m = w.mat[k];
    if (!m) {
      if (surface != null) break; // (air under water: a bridge's deck, no bed)
      continue;
    }
    if (through(w, k, own)) {
      hid = true;
      continue;
    }
    if (m === MAT.water) {
      surface ??= (y + 1) * h;
      continue;
    }
    bed = (y + 1) * h;
    mat = m;
    bi = k;
    break;
  }
  return { surface, bed, mat, i: bi, hid };
}

/**
 * The water at (x, z): see the module's note (and i, the bed's voxel: -1 past the edge or under a
 * puddle). opts: { flow: false (skip the current: cheaper), own (the owners seen through; default
 * the vehicles and the boats), from (m: look down from this height, under a bridge or a crown),
 * puddles: false (standing water only: not the rain's sheet, a puddle, a spill), openDepth (m: the
 * open sea's depth past the edge at most, default 60) }. Also sim/ground.js waterAt.
 */
export function waterBody(w, x, z, opts = {}) {
  const h = w.h;
  const own = opts.own ?? w.carOwners ?? floatOwners(w);
  const from = opts.from != null ? Math.floor(opts.from / h) : Infinity;
  const sea = seaLevelOf(w, x, z);
  if (!w.mat || !(h > 0)) return null;
  const sx = w.size?.[0] ?? w.nx * h, sz = w.size?.[2] ?? w.nz * h;
  let out = null;
  if (x >= 0 && z >= 0 && x < sx && z < sz && w.mat) {
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    const C = column(w, cx, cz, own, from);
    let { surface } = C;
    // (a hull standing where the water was: the water's level round it, its bed under it)
    if (surface == null && C.hid) surface = levelRound(w, cx, cz, own, from, C.bed);
    if (surface == null && sea != null && C.bed < sea) surface = sea;
    if (surface != null && surface - C.bed > 0.02) {
      const isSea = sea != null && Math.abs(surface - sea) < 1e-6;
      out = { kind: isSea ? 'sea' : surface - C.bed > LAKE_DEPTH ? 'lake' : 'pond', surface, bed: C.bed, depth: surface - C.bed, flow: null, open: false, mat: C.mat, i: C.i };
    } else if (opts.puddles !== false) {
      // the rain's water on the ground (sim/rainPuddles.js), else water spilled on a floor (sim/water.js w.runoff)
      const c = cx + w.nx * cz;
      const P = w.puddles;
      const d = P?.depth ? P.depth[c] : 0;
      if (d > 0.004) {
        const base = P.base?.[c] ?? C.bed;
        out = { kind: P.flowing?.[c] ? 'sheet' : 'puddle', surface: base + d, bed: base, depth: d, flow: null, open: false, mat: C.mat, i: -1 };
      } else if (w.runoff && w.runoffY && w.runoff[c] > 3) {
        const dd = Math.min(h, w.runoff[c] / (RHO_W * h * h));
        const base = (w.runoffY[c] + 1) * h;
        out = { kind: 'spill', surface: base + dd, bed: base, depth: dd, flow: null, open: false, mat: C.mat, i: -1 };
      }
    }
  } else if (sea != null && w.mat) {
    // past the world's edge: the open sea, deepening outwards from the edge's own water
    const ex = Math.min(sx - h, Math.max(h, x)), ez = Math.min(sz - h, Math.max(h, z));
    const C = column(w, Math.floor(ex / h), Math.floor(ez / h), own, Infinity);
    const e = C.surface ?? (C.bed < sea ? sea : null);
    const d0 = e != null ? e - C.bed : 0;
    if (d0 >= 1.2) {
      const depth = Math.min(opts.openDepth ?? 60, d0 + Math.hypot(x - ex, z - ez) * 0.25);
      out = { kind: 'sea', surface: sea, bed: sea - depth, depth, flow: null, open: true, mat: 0, i: -1 };
    }
  }
  if (!out) return null;
  if (opts.flow !== false) {
    out.flow = waterStirAt(w, x, z, [0, 0]);
    const sp = Math.hypot(out.flow[0], out.flow[1]);
    // (the water on the ground running: a sheet, a flood's surge; a pond's column running: a river)
    if (out.kind === 'puddle') {
      if (sp > 0.05) out.kind = 'sheet';
    } else if (out.kind !== 'sea' && sp > RIVER_FLOW && out.kind !== 'sheet' && out.kind !== 'spill') out.kind = 'river';
  }
  return out;
}

/** The water at (x, z): the one water model (waterBody's other name, PLAN3 EC: sim/ground.js groundAt's twin). */
export { waterBody as waterAt };

/**
 * The water of a flooded cave at (x, z): a cenote's passage under the land (w.cenotes, world/gen/terrain/cenote.js),
 * where the column from above finds the land and no water. { kind: 'cave', surface (the water's top
 * there: the cave's roof), bed, depth, level (the sea's: what its pressure is by), cave: true, mat, i };
 * under the rim's overhang, where the pool is open to the air, the sea's own column (cave: false); or null. The fish and a diver ask this where waterAt says dry (sim/seaLife.js waterColumn, sim/cenote.js).
 */
export function floodedAt(w, x, z) {
  const L = w.cenotes;
  if (!L?.length || !w.mat) return null;
  const h = w.h;
  for (const C of L) {
    const P = C.path;
    let near = false;
    for (let i = 0; i < P.length && !near; i++) near = Math.abs(P[i][0] - x) < C.width && Math.abs(P[i][2] - z) < C.width;
    if (!near) continue;
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
    const at = (y) => w.mat[cx + w.nx * (y + w.ny * cz)];
    let y = Math.floor(P[0][1] / h);
    if (y < 0 || y >= w.ny || at(y)) continue; // (rock at the passage's height: beside it)
    let lo = y, hi = y;
    while (lo > 0 && !at(lo - 1)) lo--;
    while (hi < w.ny - 1 && !at(hi + 1) && (hi + 1) * h < C.sea) hi++;
    const bed = lo * h, i = lo > 0 ? cx + w.nx * (lo - 1 + w.ny * cz) : -1;
    // (open up to the sea's level: the pool under the rim's overhang: the sea's own surface, air over it)
    if ((hi + 1) * h >= C.sea - 1e-6) return { kind: 'sea', surface: C.sea, bed, depth: C.sea - bed, level: C.sea, flow: null, open: false, cave: false, mat: i >= 0 ? w.mat[i] : 0, i };
    const surface = (hi + 1) * h;
    return { kind: 'cave', surface, bed, depth: surface - bed, level: C.sea, flow: null, open: false, cave: true, mat: i >= 0 ? w.mat[i] : 0, i };
  }
  return null;
}

/** The boats' owners (seen through as the vehicles are), cached by the list's length. */
function floatOwners(w) {
  const F = w.floats;
  if (!F?.length) return null;
  if (w._floatOwn?.n === F.length) return w._floatOwn.s;
  const s = new Set(F.map((f) => f.owner).filter((o) => o != null));
  w._floatOwn = { n: F.length, s };
  return s;
}

/** The water's level round a hull standing in it: the highest surface of the columns within ~4 m not under it (null: none). */
function levelRound(w, cx, cz, own, from, bed) {
  const R = Math.max(1, Math.ceil(4 / w.h));
  for (let r = 1; r <= R; r++) {
    let best = null;
    for (const [dx, dz] of RING8) {
      const x = cx + dx * r, z = cz + dz * r;
      if (x < 0 || z < 0 || x >= w.nx || z >= w.nz) continue;
      const C = column(w, x, z, own, from);
      if (C.surface != null && C.surface > bed + 0.02 && (best == null || C.surface > best)) best = C.surface;
    }
    if (best != null) return best;
  }
  return null;
}
const RING8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/* ───────────────────────────── a body in the water ───────────────────────────── */

/**
 * The forces (N, up +) on a body of volume V (m³) and mass (kg), the share `sub` (0..1) of it under
 * water, moving at vRel [vx, vy, vz] through the water (its velocity less the current's): its
 * weight, Archimedes' lift, the drag (Cd ~1 for a man or a block tumbling, A its frontal area
 * ~1.2·V^⅔ for a compact body, a man's ~0.2 m² head first, ~0.7 m² flat). Returns { W, B, D [x, y, z], net [x, y, z] }.
 */
export function immersed(V, mass, sub, vRel, { Cd = 1, A = 1.2 * Math.cbrt(V) ** 2 } = {}) {
  const W = mass * G;
  const B = RHO_W * G * V * Math.max(0, Math.min(1, sub));
  const s = Math.hypot(vRel[0], vRel[1], vRel[2]);
  // (the drag on the part under water)
  const k = -0.5 * RHO_W * Cd * A * Math.max(0, Math.min(1, sub)) * s;
  const D = [k * vRel[0], k * vRel[1], k * vRel[2]];
  return { W, B, D, net: [D[0], B - W + D[1], D[2]] };
}

/**
 * A man's volume (m³) in the water: his body (~1010 kg/m³ without the air in him), his lungs (a
 * breath held, ~4 l: half his reserve and his tidal air), the air held in his clothes (a few litres,
 * going out as they soak), and his kit's own lift less its weight (lift kg: ai/dive.js buoyancy, the
 * life vest +15, armour and a pack below 0). The net lift is ρ·V − mass.
 */
export function manVolume({ mass = 80, lungs = 4, clothesAir = 3, kitLift = 0, fat = null } = {}) {
  // (fat: his body fat, a fraction (sim/bodyDesign.js fatOf; PLAN3 FH): fat floats (900 kg/m³), the rest of him sinks
  // (MAN_RHO_LEAN, so that the average man's 18 % gives the 1010 of a body nobody described); none said: 1010)
  const tissue = fat == null ? mass / 1010 : (mass * fat) / MAN_RHO_FAT + (mass * (1 - fat)) / MAN_RHO_LEAN;
  return tissue + (lungs + clothesAir) / 1000 + kitLift / RHO_W;
}
export const MAN_RHO_FAT = 900;
export const MAN_RHO_LEAN = 0.82 / (1 / 1010 - 0.18 / 900);

/**
 * A body falling in, down and back up, one step: P { y (its middle), vy, vx, vz, V, mass, h (its
 * height along the vertical: a man upright 1.8, lying 0.4), A (frontal, m²), Cd }; the water's
 * surface s and its bed. The submerged share by how much of h is under s; gravity, lift and drag;
 * the bed stops it. Returns P (moved).
 */
export function plungeStep(P, s, bed, dt) {
  const half = (P.h ?? 1) / 2;
  const sub = Math.max(0, Math.min(1, (s - (P.y - half)) / (2 * half)));
  // (the water's mass dragged along with it: a body accelerates slower in water, ~half its volume's worth)
  const added = 0.5 * RHO_W * P.V * sub;
  const F = immersed(P.V, P.mass, sub, [P.vx ?? 0, P.vy, P.vz ?? 0], { Cd: P.Cd ?? 1, A: P.A ?? 0.35 });
  const m = P.mass + added;
  // (semi-implicit on the drag, so a step never reverses it)
  // (and, at the surface, the waves a bobbing body makes carry its heave away: a linear damping,
  // ~ρ·g·A_w / ω, A_w the water line's area: a man settles in a few bobs)
  const wl = sub > 0 && sub < 1 ? 1.6 : 0.2;
  const kq = (0.5 * RHO_W * (P.Cd ?? 1) * (P.A ?? 0.35) * sub * Math.abs(P.vy)) / m + wl;
  P.vy = (P.vy + dt * (F.B - F.W) / m) / (1 + dt * kq);
  for (const a of ['vx', 'vz']) if (P[a]) P[a] /= 1 + (dt * 0.5 * RHO_W * (P.Cd ?? 1) * (P.A ?? 0.35) * sub * Math.abs(P[a])) / m;
  P.y += P.vy * dt;
  if (P.y - half < bed) {
    P.y = bed + half;
    if (P.vy < 0) P.vy = 0;
  }
  P.sub = sub;
  return P;
}

/* ───────────────────────────── going into the water ───────────────────────────── */

export const ENTRY = {
  min: 1.2, // m/s down: slower than this it goes in quietly (a ring, no crown)
  merge: 0.25, // s: entries closer than this in time …
  mergeR: 1.0, // … and space are one splash (a ragdoll's limbs, a crate's corners)
};

/**
 * The cavity a body of size L (m) going in at vy (m/s down) opens behind it: { R (its radius at
 * the surface, m), H (how deep, m), T (s it takes to close) }. A sphere's open cavity is about its
 * own size wide and, by the Froude number Fr = v²/(g·L), drawn to ~0.3·L·√Fr before it pinches off
 * (Duez et al. 2007; Truscott et al. 2014), no deeper than the water; it closes in ~ √(H/g)·2.
 */
export function cavityOf(vy, L, depth = Infinity) {
  const v = Math.abs(vy);
  if (!(v > 0.3)) return { R: 0, H: 0, T: 0 };
  const Fr = (v * v) / (G * Math.max(0.05, L));
  const R = 0.5 * L * (1 + 0.15 * Math.sqrt(Fr));
  const H = Math.min(0.9 * depth, 0.3 * L * Math.sqrt(Fr) + 0.2 * L);
  return { R, H, T: 2 * Math.sqrt(H / G) + 0.05 };
}

/**
 * A body falling or thrown into the water: { p [x, y, z] (where it meets the surface), v [vx, vy,
 * vz] (m/s), L (its size, m), mass (kg), air (litres it carries down: lungs, clothes, a cavity's own),
 * flat (1 going in end-on, ~2.5 flat on its back or belly), source, kind }. Returns { S, cavity, W }
 * or null (no water there, or merged into a splash just made beside it).
 */
export function intoWater(w, { p, v, L = 0.5, mass = 80, air = 0, flat = 1, source = null, kind = 'entry' }) {
  const W = waterBody(w, p[0], p[2], { flow: false });
  if (!W) return null;
  const now = w.time ?? 0;
  const vy = Math.min(0, v[1]);
  const V = Math.hypot(v[0], v[1], v[2]);
  // (one splash for what goes in together)
  const last = (w._entries ??= []).find((e) => now - e.t < ENTRY.merge && Math.hypot(e.p[0] - p[0], e.p[2] - p[2]) < ENTRY.mergeR);
  if (last && last.S >= Math.abs(vy) * L ** 0.75 * flat) return null;
  if (w._entries.length > 16) w._entries = w._entries.filter((e) => now - e.t < 1);
  const s = W.surface;
  const at = [p[0], s, p[2]];
  const dir = V > 0.3 ? [v[0] / V, v[2] / V] : null;
  let S = 0;
  if (-vy > ENTRY.min) S = splashAt(w, at, -vy, L, { kind, flat, source, dir }).S;
  w._entries.push({ p: at, t: now, S: S || 0.01 });
  // the cavity: a hole pressed into the wave field, its rim the water it pushed aside; the field
  // closes it and sends the rings out (sim/waterWake.js)
  const cav = cavityOf(vy, L, W.depth);
  if (cav.H > 0.02) pressCavity(w, at, cav);
  // a sheet of spray off a hard, flat entry (render/waveSpray.js)
  if (S > 4) pushSpray(w, { kind: 'splash', p: at, spray: Math.min(60, 0.02 * mass * (S / 10)), vUp: Math.min(8, 0.6 * -vy), r: 0.3 + 0.3 * L, v: [v[0] * 0.2, 0, v[2] * 0.2], energy: 0.5 * mass * vy * vy });
  // the air it took down: its own, and what the closing cavity traps (a share of its volume)
  const trapped = cav.H > 0 ? Math.PI * cav.R * cav.R * cav.H * 0.04 * 1000 : 0;
  const litres = Math.min(60, air + trapped);
  if (litres > 0.05) bubbleBurst(w, [p[0], s - Math.min(W.depth * 0.85, cav.H + 0.3 * L), p[2]], litres, { spread: 0.25 + 0.3 * L, surface: s });
  return { S, cavity: cav, W };
}

/** The cavity pressed into the wave field round the eye (made and placed here if there is none yet). */
export function pressCavity(w, p, { R, H }) {
  const F = wakeField(w);
  const half = (F.n * F.cell) / 2;
  if (!F.placed || Math.abs(p[0] - (F.x0 + half)) > half - 2 || Math.abs(p[2] - (F.z0 + half)) > half - 2) {
    // (in node, or out of the field's reach: the field placed round it unless the eye holds it)
    if (w.wakeFocus && F.placed) return false;
    placeWake(w, p[0], p[2], F);
  }
  F.idle = 0;
  F.live = true;
  const { n, cell } = F;
  const depth = Math.min(H, WAKE.maxEta);
  const sig = Math.max(cell, R * 0.6);
  const Rr = R * 2.2;
  const i0 = Math.max(1, Math.floor((p[0] - Rr - F.x0) / cell)), i1 = Math.min(n - 2, Math.floor((p[0] + Rr - F.x0) / cell));
  const j0 = Math.max(1, Math.floor((p[2] - Rr - F.z0) / cell)), j1 = Math.min(n - 2, Math.floor((p[2] + Rr - F.z0) / cell));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = i + n * j;
      if (!F.wet[k]) continue;
      const x = F.x0 + (i + 0.5) * cell - p[0], z = F.z0 + (j + 0.5) * cell - p[2];
      const r2 = (x * x + z * z) / (sig * sig);
      // (the hole, and its rim: the water pushed aside, a Mexican hat whose volume nets to ~0)
      const e = -depth * (1 - 0.5 * r2) * Math.exp(-0.5 * r2);
      F.eta[k] = Math.max(-WAKE.maxEta, Math.min(WAKE.maxEta, F.eta[k] + e));
    }
  F.version++;
  return true;
}

/* ───────────────────────────── bubbles ───────────────────────────── */

export const BUBBLES = { max: 800, fizz: 0.6 };

/** A bubble's rise (m/s) by its radius r (m), in clean water (Clift, Grace & Weber 1978, fitted). */
export function bubbleRise(r) {
  const d = 2 * r;
  if (d < 1e-3) return 0.09 * (d / 1e-3) ** 2 + 0.01; // (small: near Stokes)
  if (d < 2e-3) return 0.1 + 0.15 * (d - 1e-3) / 1e-3; // (1-2 mm: speeding up)
  if (d < 1.5e-2) return 0.25 + 0.05 * Math.min(1, (d - 2e-3) / 1e-2) - 0.03 * Math.min(1, (d - 5e-3) / 1e-2); // (wobbling ellipsoids, ~0.23-0.3)
  return Math.min(0.9, 0.711 * Math.sqrt(G * d)); // (spherical caps, Davies & Taylor)
}

function pool(w) {
  if (w.bubbles) return w.bubbles;
  const M = BUBBLES.max;
  return (w.bubbles = { n: 0, x: new Float32Array(M), y: new Float32Array(M), z: new Float32Array(M), r: new Float32Array(M), s: new Float32Array(M), ph: new Float32Array(M), t: new Float32Array(M), vx: new Float32Array(M), vz: new Float32Array(M), version: 0, popped: 0 });
}

/**
 * Air let go under water at p: litres of it, as bubbles of a spread of sizes (most of the volume in
 * the big ones, most of the count in the small), over a spread (m) round p; surface: the water's level there.
 */
export function bubbleBurst(w, p, litres, { spread = 0.3, surface = null, seed = 0 } = {}) {
  const B = pool(w);
  const s = surface ?? waterBody(w, p[0], p[2], { flow: false })?.surface;
  if (s == null || p[1] >= s) return 0;
  let left = litres / 1000;
  let made = 0;
  // (carried by the current there: a river's, a whirlpool's)
  const cur = w.rivers?.length || w.stirrers?.length ? waterStirAt(w, p[0], p[2], [0, 0]) : null;
  let q = (seed || (w.bubbleSeq = (w.bubbleSeq ?? 0) + 1)) * 2654435761;
  const rnd = () => ((q = (q * 1103515245 + 12345) >>> 0) / 4294967296);
  while (left > 1e-7 && B.n < BUBBLES.max && made < 260) {
    // (sizes from 1 mm to a few cm, the big ones first while there is the air for them)
    const u = rnd();
    const r = Math.min(0.03, Math.max(0.0008, 0.0008 * Math.exp(u * u * 3.6 + Math.min(1, left * 80) * 0.4)));
    const vol = (4 / 3) * Math.PI * r ** 3;
    left -= vol * 6; // (each drawn bubble stands for a few: the count kept down)
    const k = B.n++;
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * spread;
    B.x[k] = p[0] + Math.cos(a) * d;
    B.z[k] = p[2] + Math.sin(a) * d;
    B.y[k] = Math.min(s - 0.02, p[1] + (rnd() - 0.5) * spread);
    B.r[k] = r;
    B.s[k] = s;
    B.ph[k] = rnd() * 6.28;
    B.t[k] = 0;
    B.vx[k] = cur ? cur[0] : 0;
    B.vz[k] = cur ? cur[1] : 0;
    made++;
  }
  B.version++;
  return made;
}

/** The bubbles one step: rising at their speed, growing as the pressure falls, wobbling; bursting at the surface. */
export function stepBubbles(w, dt) {
  const B = w.bubbles;
  if (!B || !B.n || dt <= 0) return;
  let n = B.n;
  for (let k = 0; k < n; k++) {
    const s = B.s[k];
    const d = Math.max(0, s - B.y[k]);
    let r = B.r[k];
    const u = bubbleRise(r);
    const y = B.y[k] + u * dt;
    // (Boyle: its volume by the pressure, r³ ∝ 1/P)
    const d1 = Math.max(0, s - y);
    r *= Math.cbrt((P_ATM + d) / (P_ATM + d1));
    B.t[k] += dt;
    // (the wobble of an ellipsoid's zigzag, a cap's rocking)
    const wob = r > 0.001 ? Math.min(0.05, r * 3) : 0;
    B.ph[k] += dt * (r > 0.008 ? 6 : 14);
    B.x[k] += (Math.cos(B.ph[k]) * wob * 4 + B.vx[k]) * dt;
    B.z[k] += (Math.sin(B.ph[k] * 1.3) * wob * 4 + B.vz[k]) * dt;
    // (a big cap breaks up now and then: two of the same volume between them)
    if (r > 0.012 && n < BUBBLES.max && Math.abs(Math.sin(B.ph[k] * 7.3 + k)) < 0.6 * dt) {
      r /= Math.cbrt(2);
      const j = n++;
      B.x[j] = B.x[k] + r; B.y[j] = y; B.z[j] = B.z[k]; B.r[j] = r; B.s[j] = s; B.ph[j] = B.ph[k] + 2; B.t[j] = B.t[k]; B.vx[j] = B.vx[k]; B.vz[j] = B.vz[k];
    }
    if (y >= s - r || B.t[k] > 40) {
      // bursting: a big one's ring and a fleck of foam (sim/cetaceans.js splashFoam)
      if (r > 0.006) (w.splashFoam ??= []).push({ x: B.x[k], z: B.z[k], r0: 0.04 + r * 3, grow: 0.08, s: Math.min(0.6, r * 25), t0: w.time ?? 0, dur: 1.2 + r * 40 });
      B.popped++;
      // (the last one moved into its place)
      n--;
      B.x[k] = B.x[n]; B.y[k] = B.y[n]; B.z[k] = B.z[n]; B.r[k] = B.r[n]; B.s[k] = B.s[n]; B.ph[k] = B.ph[n]; B.t[k] = B.t[n]; B.vx[k] = B.vx[n]; B.vz[k] = B.vz[n];
      k--;
      continue;
    }
    B.y[k] = y;
    B.r[k] = r;
  }
  B.n = n;
  B.version++;
  if (!n && w.splashFoam?.length > 64) w.splashFoam = w.splashFoam.slice(-64);
}

/**
 * A diver breathing out at a fixed rate (breaths a second): a burst of ~1 l every breath, at his
 * head p; st keeps his breath's clock. The plain case of breathOut (below), on the same path.
 */
export function exhale(w, st, p, dt, rate = 0.25) {
  st.exhaleT = (st.exhaleT ?? 0) + dt;
  if (st.exhaleT < 1 / rate) return 0;
  st.exhaleT = 0;
  return releaseAir(w, p, 1, { spread: 0.08, src: st });
}

/* ──────────────────────── breath bubbles and their surface patch (PLAN3 EO) ──────────────────────── */

export { PATCH, patchRadius, surfaceClutter, patchShow, patchOf };

/**
 * What a man under water lets go as he breathes (an agent: ai/swim.js m.breathOut, the player:
 * player/walk.js; the same rules for both):
 *  - open circuit (a scuba set, a firefighter's cylinder): his whole breath out every breath, the
 *    rate and the breath's size by his effort (12 a minute of ~1 l resting, ~30 of ~2.5 l working
 *    hard), the same lungful at depth holding (1 + d/10) times the air: a bigger boil deeper;
 *  - a held breath: nothing at first, then a trickle once the urge comes (a share of his breath
 *    used), and a burst blown out on his way up before he surfaces (to breathe in at once);
 *  - a closed-circuit rebreather: nothing, but for a leak (l/s), the loop venting as its gas
 *    expands on the way up (its overpressure valve: a purge), and a puff past a bad seal each breath.
 * Each release rises as a plume (PATCH.rise: its big bubbles lead) and boils up on the surface
 * after depth / rise seconds as a patch of foam rings (stepBubblePatches), spread wider the deeper
 * he was; near the eye it is drawn as bubbles too (bubbleBurst, by the quality tier's reach).
 */
export const BREATH = {
  rate: 12, rateWork: 12, // breaths a minute resting, + per unit of effort (0..1.5)
  tidal: 1.0, tidalWork: 1.0, // l a breath (at his depth), + per unit of effort
  trickle: 0.035, // l/s a breath-holder lets go once the urge comes …
  trickleAfter: 0.4, // … after this share of his held breath
  holdBurst: 1.8, // l he blows out on his way up …
  burstDepth: 3, // … shallower than this (m)
  leak: 0.1, // l/s a leaking rebreather loses at leak 1
  loop: 6, // l: a rebreather's loop (vented as it expands on the way up)
  seal: 0.12, // l a breath out past a bad seal (a mask, a mouthpiece)
};

/** Surface-equivalent litres of `litres` let go at depth d (m): Boyle, P_ATM the air's pressure in m of water. */
export const surfaceLitres = (litres, d) => (litres * (P_ATM + Math.max(0, d))) / P_ATM;

/**
 * Air let go under water at p (litres at that depth) by someone (src): its plume on its way up
 * to the surface (the patch it makes there), and the bubbles drawn near the eye (w.bubbleLod.near
 * m: the quality tier's; past it only the plume, no bubbles to step). o: { surface, spread, src }.
 * Returns how many bubbles were drawn (0: far, or the plume only).
 */
export function releaseAir(w, p, litres, o = {}) {
  if (!(litres > 0)) return 0;
  const s = o.surface ?? waterBody(w, p[0], p[2], { flow: false })?.surface;
  if (s == null || p[1] >= s) return 0;
  const d = Math.max(0, s - p[1]);
  const now = w.time ?? 0;
  const L = (w.bubblePlumes ??= []);
  if (L.length >= PATCH.plumes) L.shift();
  // (carried by the current as it rises: a river's, a whirlpool's)
  const cur = w.rivers?.length || w.stirrers?.length ? waterStirAt(w, p[0], p[2], [0, 0]) : null;
  L.push({ x: p[0], z: p[2], s, depth: d, litres: surfaceLitres(litres, d), t: now, at: now + d / PATCH.rise, src: o.src ?? null, vx: cur?.[0] ?? 0, vz: cur?.[1] ?? 0 });
  // drawn as bubbles only near the eye (no eye: a test, always)
  const E = w.eye;
  const near = w.bubbleLod?.near ?? 60;
  if (E && Math.hypot(E[0] - p[0], E[1] - p[1], E[2] - p[2]) > near) return 0;
  return bubbleBurst(w, p, litres, { spread: o.spread ?? 0.08, surface: s });
}

/**
 * One step of a man's breathing under water (see BREATH): st his state (an agent, the player: the
 * clocks kept on it), p his head (or o.depth under o.surface), o { kind: 'scuba' | 'hold' |
 * 'rebreather', effort (0..1.5), depth (m), surface, rising (on his way up), held (0..1 the share of
 * his held breath used), leak (0..1), seal (a bad seal), purge (vent the loop now) }. Returns the
 * litres he let go this step (at his depth).
 */
export function breathOut(w, st, p, dt, o = {}) {
  const B = (st.breathBub ??= { t: 0, trickle: 0, burst: false, loopD: null });
  const eff = Math.max(0, Math.min(1.5, o.effort ?? 0.3));
  const s = o.surface ?? (o.depth != null ? p[1] + o.depth : undefined);
  const d = o.depth ?? (s != null ? s - p[1] : 0);
  const at = o.depth != null && s != null ? [p[0], s - o.depth, p[2]] : p;
  const rel = (l, spread = 0.08) => (releaseAir(w, at, l, { surface: s, spread, src: st }), l);
  const period = 60 / (BREATH.rate + BREATH.rateWork * eff);
  let out = 0;
  if (o.kind === 'scuba') {
    // a breath every 60 / rate s; his whole breath out at once
    B.t += dt;
    if (B.t >= period) {
      B.t -= period;
      out += rel(BREATH.tidal + BREATH.tidalWork * eff, 0.1);
    }
  } else if (o.kind === 'hold') {
    // nothing until the urge; then a trickle; a burst on the way up before he surfaces
    if ((o.held ?? 0) > BREATH.trickleAfter && !B.burst) {
      B.trickle += BREATH.trickle * (1 + eff) * dt;
      if (B.trickle > 0.08) (out += rel(B.trickle, 0.05)), (B.trickle = 0);
    }
    if (o.rising && d < BREATH.burstDepth && d > 0.4 && !B.burst) {
      B.burst = true;
      out += rel(BREATH.holdBurst, 0.12);
    }
    if (!o.rising && d > BREATH.burstDepth) B.burst = false;
  } else if (o.kind === 'rebreather') {
    if (o.leak > 0) {
      B.trickle += BREATH.leak * o.leak * dt;
      if (B.trickle > 0.1) (out += rel(B.trickle, 0.06)), (B.trickle = 0);
    }
    // the loop's gas expanding on the way up: its overpressure vented (Boyle: loop · Δd / (P_ATM + d))
    if (B.loopD == null || d > B.loopD) B.loopD = d;
    const vent = (BREATH.loop * (B.loopD - d)) / (P_ATM + d);
    if (vent > 0.3 || (o.purge && vent > 0.02)) {
      out += rel(vent, 0.1);
      B.loopD = d;
    }
    // a purge (the loop flushed: a mouthpiece cleared, a diluent flush): half of it out at once
    if (o.purge && !B.purged) out += rel(BREATH.loop * 0.5, 0.12);
    B.purged = !!o.purge;
    if (o.seal) {
      B.t += dt;
      if (B.t >= period) (B.t -= period), (out += rel(BREATH.seal, 0.05));
    }
  }
  return out;
}

/**
 * The plumes on their way up and the patches on the surface, one step: a plume carried by the
 * current there surfaces after depth / rise s and starts a patch, or feeds a live one of the same
 * man near it; a patch boils while it is fed, its showing decaying (tau) and gone after its boil;
 * how much the surface hides it there (surfaceClutter) once a second; its burble heard close by
 * (a noise each PATCH.burble s: ai/perception.js emitSound, BUBBLE_DB + 10·log10 litres).
 */
export function stepBubblePatches(w, dt, weather = null) {
  const now = w.time ?? 0;
  const L = w.bubblePlumes;
  if (L?.length) {
    for (let k = 0; k < L.length; k++) {
      const q = L[k];
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      if (now < q.at) continue;
      L.splice(k--, 1);
      surfacePlume(w, q, now, weather);
    }
  }
  const P = w.bubblePatches;
  if (!P?.length) return;
  const decay = Math.exp(-dt / PATCH.tau);
  for (let k = 0; k < P.length; k++) {
    const p = P[k];
    p.amt *= decay;
    if (now > p.tLast + p.boil + 2) {
      P.splice(k--, 1);
      continue;
    }
    if (now >= p.hideT) {
      p.hideT = now + 1;
      p.hide = surfaceClutter(weather ?? {}, waterBody(w, p.x, p.z, { puddles: false }));
    }
  }
}

/** A plume reaching the surface: a new patch, or feeding a live one of the same man near it. */
function surfacePlume(w, q, now, weather) {
  const P = (w.bubblePatches ??= []);
  const r = patchRadius(q.depth, q.litres);
  let best = null;
  for (const p of P)
    if (p.src === q.src && now - p.tLast < p.boil + 1 && Math.hypot(p.x - q.x, p.z - q.z) < Math.max(p.r, r) * PATCH.merge && (!best || p.tLast > best.tLast)) best = p;
  if (best) {
    best.amt += q.litres;
    best.litres += q.litres;
    best.tLast = now;
    best.depth = Math.max(best.depth, q.depth);
    best.r = Math.max(best.r, r);
    best.boil = PATCH.boil + PATCH.boilDepth * best.depth;
  } else {
    if (P.length >= PATCH.max) P.shift();
    best = { id: (w.bubblePatchSeq = (w.bubblePatchSeq ?? 0) + 1), x: q.x, z: q.z, s: q.s, t0: now, tLast: now, amt: q.litres, litres: q.litres, depth: q.depth, r, boil: PATCH.boil + PATCH.boilDepth * q.depth, src: q.src, hide: surfaceClutter(weather ?? {}, waterBody(w, q.x, q.z, { puddles: false })), hideT: now + 1, burbleT: -Infinity };
    P.push(best);
  }
  // its burble at the surface, close by (ai/perception.js: a noise like any other)
  if (now - best.burbleT >= PATCH.burble) {
    best.burbleT = now;
    const dB = BUBBLE_DB + 10 * Math.log10(Math.max(0.1, q.litres));
    emitSound(w, { pos: [best.x, best.s, best.z], loudness_dB: dB, kind: 'bubbles', source: q.src });
    // (and to your ears, close by: audio/burble.js through player/walk.js)
    (w.plantEvents ??= []).push({ kind: 'burble', pos: [best.x, best.s, best.z], time: now, litres: q.litres, gain: Math.min(1, 10 ** ((dB - 50) / 30)), range: 20 });
  }
  return best;
}

/* ───────────────────────────── a man falling in ───────────────────────────── */

export const PLUNGE = {
  min: 2, // m/s down: slower he steps or slides in (no plunge)
  minDepth: 0.9, // m of water: shallower he hits the bed
  out: 0.25, // m/s: under this, near his floating level, the plunge is over
};

/**
 * A man (or anything man-sized) going into the water at p moving at v: his plunge, from which
 * stepPlunge takes him down and back up. o: { p [x, y (his middle), z], v [vx, vy, vz], mass,
 * kitLift (kg of lift his kit adds: < 0 armour, a pack; ai/dive.js buoyancy less his own lungs),
 * lungs (l), flat (1 feet or head first, 2.5 flat), source }. Returns the plunge { y, vy, vx, vz,
 * V, mass, h, A, s (the surface), bed, t, air } or null (no water deep enough there).
 */
export function startPlunge(w, { p, v, mass = 80, kitLift = 0, lungs = 4, flat = 1, source = null, fat = null }) {
  const W = waterBody(w, p[0], p[2], { flow: false });
  if (!W || W.depth < PLUNGE.minDepth) return null;
  const V = manVolume({ mass, lungs, clothesAir: 3, kitLift, fat });
  const h = flat > 1.5 ? 0.45 : 1.75;
  const P = { y: p[1], vy: Math.min(0, v[1]), vx: v[0] * 0.5, vz: v[2] * 0.5, V, mass, h, A: flat > 1.5 ? 0.7 : 0.2, Cd: 1, s: W.surface, bed: W.bed, t: 0, air: 2, x: p[0], z: p[2], splash: 0, done: false, entered: false, flat, lungs, source };
  // (still over it: falling the rest of the way first, stepPlunge)
  if (p[1] - h / 2 > W.surface + 0.05) return P;
  P.y = Math.min(p[1], W.surface + 0.5);
  enter(w, P);
  return P;
}

/** The plunge meeting the surface: the splash, the cavity, the air he takes down (his clothes', a share of his breath). */
function enter(w, P) {
  P.entered = true;
  const E = intoWater(w, { p: [P.x, P.s, P.z], v: [P.vx * 2, P.vy, P.vz * 2], L: P.flat > 1.5 ? 1.2 : 0.55, mass: P.mass, air: 3 + P.lungs * 0.15, flat: P.flat, source: P.source, kind: 'entry' });
  P.splash = E?.S ?? 0;
}

/**
 * The plunge one step: down by his momentum against the drag and his lift, then up; the air
 * seeping out of his clothes as a trickle of bubbles; done once he has come up and slowed near
 * the level he floats at (P.done), or lies on the bed (too heavy) and is still.
 */
export function stepPlunge(w, P, dt) {
  if (P.done) return P;
  if (!P.entered) {
    // (in the air yet: falling)
    P.vy -= G * dt;
    P.y += P.vy * dt;
    P.x += (P.vx ?? 0) * dt;
    P.z += (P.vz ?? 0) * dt;
    if (P.y - P.h / 2 <= P.s) enter(w, P);
    return P;
  }
  P.t += dt;
  // (once under, he turns upright-ish: his frontal area as a man's going down feet first)
  if (P.t > 0.4) (P.h = 1.75), (P.A = 0.3);
  plungeStep(P, P.s, P.bed, dt);
  P.x += (P.vx ?? 0) * dt;
  P.z += (P.vz ?? 0) * dt;
  // the air out of his clothes, a little at a time
  if (P.air > 0 && P.y < P.s - 0.3) {
    const out = Math.min(P.air, dt * 1.2);
    P.air -= out;
    P.trickle = (P.trickle ?? 0) + out;
    if (P.trickle > 0.15) {
      bubbleBurst(w, [P.x, P.y + 0.4, P.z], P.trickle, { spread: 0.25, surface: P.s });
      P.trickle = 0;
    }
  }
  const half = P.h / 2;
  const onBed = P.y - half <= P.bed + 1e-6;
  if (P.t > 1.2 && Math.abs(P.vy) < PLUNGE.out && (P.y > P.s - 1.4 || onBed)) P.done = true;
  if (P.t > 20) P.done = true;
  return P;
}

/* ───────────────────────────── a physics world's bodies in the water ───────────────────────────── */

/**
 * A body of a physics world hitting the water (physics/forces.js buoyancy's onEnter: a ragdoll's
 * limbs, the debris, a crate): in, one splash for what goes in together.
 */
export function bodyEnters(w, b, x, v) {
  if (!(v[1] < -ENTRY.min)) return null;
  const V = b.volume ?? b.mass / 1000;
  const person = b.userData?.person ?? null;
  return intoWater(w, { p: [x[0], x[1], x[2]], v: v.slice(), L: Math.max(0.15, 2 * Math.cbrt(V)), mass: b.mass, air: person ? 1.5 : 0, flat: 1.4, source: person });
}

/**
 * The water's forces on every body of the physics world pw (installed once): Archimedes over each
 * body's volume (physics/forces.js buoyancy: lift at the points under the surface, so it rights
 * itself, the water's drag), the water where waterBody finds it (a vehicle's hull seen through);
 * a body hitting the surface falls in through intoWater.
 */
export function waterForces(pw, w) {
  if (!pw || PW.has(pw)) return;
  PW.add(pw);
  // (kept on the world: what sleeps in the water is woken when the voxel water starts to run, sim/voxelFlow.js)
  (w.waterWorlds ??= []).push(pw);
  pw.addForceGenerator(buoyancy({ level: waterLevel(w), density: RHO_W, drag: 3, flow: waterFlow(w), onEnter: (b, x, v) => bodyEnters(w, b, x, v) }));
}
const PW = new WeakSet();

/** The water's current for physics/forces.js buoyancy: (x, z, out) → [vx, vz] (sim/stirrers.js waterStirAt: rivers, whirlpools, the sheet and a flood's surge). */
export const waterFlow = (w) => (x, z, out) => waterStirAt(w, x, z, out);

/**
 * The water's level for physics/forces.js buoyancy at (x, z) near y: waterBody's surface (−∞: none;
 * the last column cached); a point under what the column's water lies on (a bridge's deck, a floor
 * over a flooded hold) or in a dry column: the water voxels round it, walked up to their top.
 */
export function waterLevel(w) {
  let cx = NaN, cz = NaN, t0 = NaN, top = -Infinity, bed = Infinity;
  const h = w.h;
  const wet = (ix, iy, iz) => iy >= 0 && iy < w.ny && w.mat[ix + w.nx * (iy + w.ny * iz)] === MAT.water;
  return (x, z, y = Infinity) => {
    const ix = Math.floor(x / h), iz = Math.floor(z / h);
    if (ix !== cx || iz !== cz || w.time !== t0) {
      t0 = w.time;
      cx = ix;
      cz = iz;
      const W = waterBody(w, x, z, { flow: false });
      top = W ? W.surface : -Infinity;
      bed = W ? W.bed - h : Infinity;
    }
    if (y >= bed || !(y < Infinity) || ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return top;
    let iy = Math.floor(y / h);
    if (!wet(ix, iy, iz)) return wet(ix, iy - 1, iz) ? Math.max(top, iy * h) : top;
    while (wet(ix, iy + 1, iz)) iy++;
    return Math.max(top, (iy + 1) * h);
  };
}
