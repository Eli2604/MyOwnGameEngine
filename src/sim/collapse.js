import { MATERIALS, mechanics } from './materials.js';
import { F_ANCHOR, F_FALLING } from './world.js';
import { launchVoxel } from './vessels.js';
import { impact, knockBack, PERSON_KG } from './impact.js';
import { hitZone } from './wounds.js';
import { stanceOf } from './anatomy.js';
import { crushBody } from './bodyHarm.js';
import { stateOf, markDamaged } from './collapseMarks.js';

/**
 * Walls that fall under their own weight (PLAN3 DC): a wall shot through, blasted or chipped by
 * fragments carries its load on what is left of it, by its material.
 *
 *  - The damage marks the place (markDamaged: a bullet hole, a blast, a fragment's chip); twice a
 *    second (COLLAPSE.every) the structures marked are looked at in a window round the place
 *    (±COLLAPSE.window m, the structure's height; where the window cuts the wall, the wall beyond
 *    holds it up):
 *      · its rows: what stands of each row of it (cracked voxels counting for what is left of them)
 *        carries the masonry over it: the stress ρ g H_above / f (f the share of the row left) past
 *        the material's strength in the wall (COLLAPSE.wallK of its crushing strength: joints,
 *        eccentric load) crushes the row: it cracks a step at a time and crumbles. A structure
 *        stands as it was built: a row the window's first look found loaded past half its own
 *        strength (an office's plaster partitions under its slabs: the frame the voxels leave out)
 *        keeps that margin, crushed once it has lost about half of what it bore then;
 *        charred timber bears less by what has burnt of it (COLLAPSE.char: a burnt wall or roof
 *        comes down under what is on it, PLAN3 FA);
 *      · each voxel's way down to the foot (up a column free, sideways or hanging costing the
 *        distance; another member that holds, of other stuff, held as the foot: a wall on a slab):
 *        past the material's span (spanOf: laid masonry hardly any, an arch's worth; concrete ~20
 *        times its member's depth, a skin of it a little; timber and steel more) it hangs on
 *        nothing: it cracks and sags a step at a time (COLLAPSE.sag a look) and comes down
 *        (charred timber spans less, as it bears less);
 *      · its foot and balance (the whole structure in the window): under COLLAPSE.footMin of its
 *        foot, or its centre of mass past what is left of it, it topples whole, thrown over
 *        outwards (the higher the further).
 *  - What comes down lands on whoever is beneath it (stepFalling): each falling piece (a voxel
 *    flying, a rigid chunk) swept against the men round it; a hit's harm is its energy (½ m v²:
 *    a 30 kg block from 3 m, ~900 J, kills on the head), where it lands on him by the anatomy's
 *    zones, its momentum knocks him down (sim/impact.js).
 *  - Buried: a man with rubble lying in his body's room (COLLAPSE.bury m³ of it) is pinned under
 *    it (e.buried: he cannot move, the weight on him hurts as it lies, more the more of it); his
 *    friends beside him dig him out a piece at a time (COLLAPSE.digEvery s a piece), and so can
 *    anyone through digOut; with the rubble off him he gets up.
 *
 *   markDamaged(w, i | p, r)     a damaged voxel, or a place and radius
 *   stepCollapse(sim, dt)        the checks, the falling pieces, the buried
 *   loadCheck(sim, owner, at)    one structure's look (tests), → { crushed, sagging, fell, why }
 *   buriedUnder(w, e)            the rubble voxels in his body's room
 *   digOut(sim, e, n)            n pieces off him
 */
export const COLLAPSE = { every: 0.4, window: 4, wallK: 0.012, sag: 0.4, crush: 0.45, footMin: 0.5, bury: 0.05, digEvery: 0.7, maxCells: 250000, life: 6, char: 0.9 };
/**
 * How far each material spans with nothing under it (m). Concrete by its depth too (depth: the
 * member's height, m): a slab or a beam spans ~20 times its depth (an office's 0.25 m floor 5 m,
 * at most CONCRETE_SPAN), a thin skin of it 1.2 m.
 */
export const CONCRETE_SPAN = 8;
export function spanOf(M, depth = 0) {
  const n = M.name;
  if (/steel|iron|aluminium|copper|brass/.test(n)) return 5;
  if (M.combustible) return 3;
  if (n === 'concrete') return Math.max(1.2, Math.min(CONCRETE_SPAN, 20 * depth));
  if (M.brittle || /stone|brick|ashlar|sandstone|plaster|tiles/.test(n)) return 0.6;
  return 1;
}

const GROUND = /soil|sand|grass|gravel|hillRock|bedrock|basalt|mud|tephra|pebbles|coral|sinter|snow|ice/;
const isGroundMat = (M) => !M || GROUND.test(M.name) || M.fluidity >= 0.95 || M.granular;
const C = () => (typeof performance !== 'undefined' ? performance.now() : 0);

// (its state and marks: sim/collapseMarks.js, which what breaks things imports without the rest)
export { markDamaged };

const vehicleOwner = (w, o) => (w.cars ?? []).some((c) => c.owner === o) || (w.trees ?? []).some((t) => t.owner === o);

/** The owners of structures (not ground, cars, trees) round a mark. */
function ownersAt(w, m) {
  const h = w.h;
  const r = Math.max(2 * h, 0.75, m.r); // (round the hole: what is left of the wall beside it)
  const out = new Set();
  const x0 = Math.max(0, Math.floor((m.p[0] - r) / h)), x1 = Math.min(w.nx - 1, Math.floor((m.p[0] + r) / h));
  const y0 = Math.max(1, Math.floor((m.p[1] - r) / h)), y1 = Math.min(w.ny - 1, Math.floor((m.p[1] + r) / h));
  const z0 = Math.max(0, Math.floor((m.p[2] - r) / h)), z1 = Math.min(w.nz - 1, Math.floor((m.p[2] + r) / h));
  const step = Math.max(1, Math.floor((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) / 20000) ** (1 / 3) | 0);
  for (let z = z0; z <= z1; z += step)
    for (let y = y0; y <= y1; y += step)
      for (let x = x0; x <= x1; x += step) {
        const i = w.idx(x, y, z);
        if (!w.mat[i] || w.owner[i] < 0) continue;
        if (isGroundMat(MATERIALS[w.mat[i]])) continue;
        out.add(w.owner[i]);
      }
  for (const o of out) if (vehicleOwner(w, o)) out.delete(o);
  return out;
}

/** An owner's box (found once). */
function boxOf(w, owner) {
  const S = stateOf(w).structs;
  let T = S.get(owner);
  if (T) return T;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -1, y1 = -1, z1 = -1;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] !== owner || !w.mat[i]) continue;
    const x = i % w.nx, y = Math.floor(i / w.nx) % w.ny, z = Math.floor(i / (w.nx * w.ny));
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  T = { owner, box: [x0, y0, z0, x1, y1, z1], foot0: new Map() };
  S.set(owner, T);
  return T;
}

/**
 * A structure stands as it was built, its spans too (PLAN3 HJ): what of it hangs further than its stuff
 * spans as built (the temple's ashlar roof slab between its columns, 2.2 m apart: laid stone spans
 * 0.6 m) is held while its way down is no longer than it was then. Surveyed the first time a voxel of
 * it is cleared once the world runs (watchBuilt: before that voxel goes, so as it was built): over its
 * whole box, each voxel hanging as built keeping its way down then over its reach (T.built: voxel →
 * that share). Vehicles, trees and boxes past COLLAPSE.maxCells are not surveyed: as before.
 */
export function surveyBuilt(w, owner) {
  if (owner < 0) return;
  const S = stateOf(w);
  const seen = (S.surveyed ??= new Set());
  if (seen.has(owner)) return;
  seen.add(owner);
  if (vehicleOwner(w, owner)) return;
  const T = boxOf(w, owner);
  const [x0, y0, z0, x1, y1, z1] = T.box;
  if (!(x1 >= x0)) return;
  const X = x1 - x0 + 1, Y = y1 - y0 + 1, Z = z1 - z0 + 1, N = X * Y * Z;
  if (N > COLLAPSE.maxCells) return;
  const cell = new Int32Array(N).fill(-1);
  for (let z = z0; z <= z1; z++)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = w.idx(x, y, z);
        if (w.mat[i] && w.owner[i] === owner && !(w.flags[i] & F_FALLING)) cell[x - x0 + X * (y - y0 + Y * (z - z0))] = i;
      }
  const { cost, reach } = spanCost(w, owner, cell, x0, y0, z0, x1, y1, z1);
  for (let k = 0; k < N; k++) {
    if (cell[k] < 0 || cost[k] <= reach[k] || cost[k] === 0xffff) continue;
    (T.built ??= new Map()).set(cell[k], cost[k] / reach[k]);
  }
}

/** The world watched (sim/simulation.js, at its first step: what is built is built): a structure's first voxel cleared surveys it as built first (surveyBuilt). */
export function watchBuilt(w) {
  w.beforeClear ??= (i) => {
    const o = w.owner[i];
    if (o >= 0 && w.mat[i] && !w.collapse?.surveyed?.has(o)) surveyBuilt(w, o);
  };
}

/**
 * One structure's look round a place (at: [x, y, z] m): its rows' load, each voxel's span, its
 * foot and balance. What fails cracks (and comes down when cracked through). Returns
 * { crushed, sagging, fell, why }.
 */
export function loadCheck(sim, owner, at) {
  const w = sim.world, h = w.h;
  const St = stateOf(w);
  const T = boxOf(w, owner);
  if (!(T.box[3] >= T.box[0])) return null;
  const R = Math.ceil(COLLAPSE.window / h);
  const ax = Math.floor(at[0] / h), az = Math.floor(at[2] / h);
  const x0 = Math.max(T.box[0], ax - R), x1 = Math.min(T.box[3], ax + R);
  const z0 = Math.max(T.box[2], az - R), z1 = Math.min(T.box[5], az + R);
  const y0 = T.box[1], y1 = T.box[4];
  const cutX0 = x0 > T.box[0], cutX1 = x1 < T.box[3], cutZ0 = z0 > T.box[2], cutZ1 = z1 < T.box[5];
  const X = x1 - x0 + 1, Y = y1 - y0 + 1, Z = z1 - z0 + 1, N = X * Y * Z;
  if (N <= 0 || N > COLLAPSE.maxCells) return null;
  const at3 = (x, y, z) => x - x0 + X * (y - y0 + Y * (z - z0));
  const cell = new Int32Array(N).fill(-1);
  const rowN = new Float64Array(Y);
  // each row's own: what it bears (Σ its voxels' strength, cracked ones less) and what it weighs
  // (Σ their density): a building of many stuffs (a slab, its walls, a floor's carpet, its glass)
  // is not all of the first voxel's (an office's carpet: its walls crushed by a few rounds)
  const rowCap = new Float64Array(Y), rowRho = new Float64Array(Y);
  const strengthOf = new Map();
  let n = 0, mx = 0, mz = 0;
  for (let z = z0; z <= z1; z++)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = w.idx(x, y, z);
        if (!w.mat[i] || w.owner[i] !== owner || w.flags[i] & F_FALLING) continue;
        cell[at3(x, y, z)] = i;
        // (charred timber bears less: what has burnt of it, COLLAPSE.char of it gone at char 1)
        const M0 = MATERIALS[w.mat[i]];
        const left = (1 - Math.min(1, w.crack[i] ?? 0)) * (M0.combustible && w.char ? 1 - COLLAPSE.char * Math.min(1, w.char[i]) : 1);
        rowN[y - y0] += left;
        let st = strengthOf.get(w.mat[i]);
        if (st === undefined) strengthOf.set(w.mat[i], (st = mechanics(w.mat[i]).strength ?? 0));
        rowCap[y - y0] += left * st;
        rowRho[y - y0] += MATERIALS[w.mat[i]].density ?? 2000;
        n++;
        mx += x;
        mz += z;
      }
  if (!n) return { crushed: 0, sagging: 0, fell: 0, why: null };

  // its rows: the share of each left (of the widest row seen in this window: the intact wall's)
  const key = `${x0},${z0},${x1},${z1}`;
  let full = T.foot0.get(key) ?? 0;
  for (let y = 0; y < Y; y++) full = Math.max(full, rowN[y]);
  T.foot0.set(key, full);
  // the load on each row: the weight of what stands over it (g h Σ ρ, a voxel's column of it), on
  // what the row left bears (wallK Σ its strength; at least 2 % of the widest row's share: a row
  // shot nearly through still a sliver)
  // A structure stands as it was built: a row its first look found bearing more than its own stuff
  // would (an office's plaster partitions under its slabs: the frame the voxels leave out holds them)
  // keeps that margin (its use u0 at that look), so it is crushed only once it has lost about half
  // of what it bore then (cap < load / max(1, 2 u0); a row first seen at under half its use: as before)
  let use0 = T.use0?.get(key);
  const first = !use0;
  if (first) (T.use0 ??= new Map()).set(key, (use0 = new Float64Array(Y)));
  let crushedRow = -1;
  let above = 0;
  for (let y = Y - 1; y >= 0; y--) {
    if (above > 0 && rowN[y] > 0) {
      const load = 9.81 * h * above;
      const cap = COLLAPSE.wallK * Math.max(rowCap[y], (rowCap[y] / rowN[y]) * 0.02 * (full || 1));
      if (first) use0[y] = load / Math.max(cap, 1e-9);
      if (load > cap * Math.max(1, 2 * use0[y]) && crushedRow < 0) crushedRow = y;
    }
    above += rowRho[y];
  }
  let crushed = 0, sagging = 0, fell = 0, why = null;
  const crack = (i, k) => {
    if (w.flags[i] & F_ANCHOR) return false;
    w.crack[i] = (w.crack[i] ?? 0) + k;
    if (w.crack[i] >= 1) {
      w.flags[i] |= F_FALLING;
      fell++;
      return true;
    }
    return false;
  };
  if (crushedRow >= 0) {
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const i = cell[at3(x, crushedRow + y0, z)];
        if (i < 0) continue;
        crushed++;
        crack(i, COLLAPSE.crush);
      }
    why = 'its load crushed what was left of a row';
  }
  // its foot and balance (only where the window holds the whole of it)
  const whole = !cutX0 && !cutX1 && !cutZ0 && !cutZ1;
  let foot = 0, fx0 = Infinity, fx1 = -Infinity, fz0 = Infinity, fz1 = -Infinity;
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) {
      const i = cell[at3(x, y0, z)];
      if (i < 0) continue;
      foot += 1 - Math.min(1, w.crack[i] ?? 0);
      fx0 = Math.min(fx0, x);
      fx1 = Math.max(fx1, x);
      fz0 = Math.min(fz0, z);
      fz1 = Math.max(fz1, z);
    }
  T.footFull ??= foot;
  mx /= n;
  mz /= n;
  const tips = whole && foot > 0 && (mx < fx0 - 0.5 || mx > fx1 + 0.5 || mz < fz0 - 0.5 || mz > fz1 + 0.5);
  if (whole && Y > 2 && (foot < COLLAPSE.footMin * T.footFull || tips)) {
    why = tips ? 'it tips over' : 'its foot shot away';
    St.stats.toppled++;
    topple(sim, cell, X, Y, Z, x0, y0, z0, [fx0, fx1, fz0, fz1], owner);
    fell += n;
    return { crushed, sagging, fell, why };
  }
  // each voxel's way down (spanCost) against its reach; what hung as built (surveyBuilt: a stone roof
  // slab between its columns) stands while its way down is no longer than it was
  const { cost, reach } = spanCost(w, owner, cell, x0, y0, z0, x1, y1, z1, [cutX0, cutX1, cutZ0, cutZ1]);
  const built = T.built;
  for (let k = 0; k < N; k++) {
    if (cell[k] < 0 || cost[k] <= reach[k]) continue;
    if (built && cost[k] < 0xffff && cost[k] <= reach[k] * (built.get(cell[k]) ?? 0)) continue;
    sagging++;
    crack(cell[k], cost[k] === 0xffff ? 1 : COLLAPSE.sag);
  }
  if (sagging && !why) why = 'what hangs over the gap sags and comes down';
  St.stats.crushed += crushed;
  St.stats.sagged += sagging;
  St.stats.fell += fell;
  if (fell || crushed || sagging) {
    w.structureDirty = true;
    w.events?.push({ type: fell ? 'collapse' : 'wallCracks', pos: at.slice(), time: w.time ?? 0, name: why ?? 'the wall gives', fell, sagging, crushed });
    // (still failing: looked at again)
    if (sagging || crushed) markDamaged(w, at, 0);
  }
  return { crushed, sagging, fell, why };
}

/**
 * Each voxel's way down to what holds it (the cells of a box: cell[k] its voxel or -1): up free,
 * sideways and down a voxel each; held by the foot row, by what lies on the ground and, where a
 * side of the box is cut (x0, x1, z0, z1), by the wall beyond. → { cost, reach } a cell, in voxels
 * (cost 0xffff: no way down at all).
 */
function spanCost(w, owner, cell, x0, y0, z0, x1, y1, z1, [cutX0, cutX1, cutZ0, cutZ1] = []) {
  const h = w.h;
  const X = x1 - x0 + 1, Y = y1 - y0 + 1, Z = z1 - z0 + 1, N = X * Y * Z;
  const at3 = (x, y, z) => x - x0 + X * (y - y0 + Y * (z - z0));
  // each voxel's reach: by its own stuff's span (a slab's concrete, its carpet, a steel beam;
  // concrete by the depth of the member it is in: the structure's run up and down its column)
  const reachOf = new Map();
  const reach = new Float32Array(N);
  for (let z = 0; z < Z; z++)
    for (let x = 0; x < X; x++)
      for (let y = 0; y < Y; ) {
        if (cell[x + X * (y + Y * z)] < 0) {
          y++;
          continue;
        }
        let e = y;
        while (e < Y && cell[x + X * (e + Y * z)] >= 0) e++;
        for (let q = y; q < e; q++) {
          const k = x + X * (q + Y * z);
          const m = w.mat[cell[k]];
          const M = MATERIALS[m];
          let r;
          if (M.name === 'concrete') r = spanOf(M, (e - y) * h) / h;
          else if ((r = reachOf.get(m)) === undefined) reachOf.set(m, (r = spanOf(M) / h));
          // (a charred beam or board spans less: what is left of its section)
          if (M.combustible && w.char) r *= 1 - COLLAPSE.char * Math.min(1, w.char[cell[k]]);
          reach[k] = r;
        }
        y = e;
      }
  // each voxel's way down: up free, sideways and down a voxel each; held by the foot row and,
  // where the window cuts the wall, by the wall beyond; and by another member that holds (within
  // its own reach) that it rests on or hangs from or abuts (a wall on a slab, a lintel under it: as
  // on the foot; the same stuff on through is one member, its span its own)
  const INF = 0xffff;
  const cost = new Uint16Array(N).fill(INF);
  const q = new Int32Array(N + 1);
  const inQ = new Uint8Array(N);
  let head = 0, tail = 0;
  const push = (k) => {
    if (inQ[k]) return;
    inQ[k] = 1;
    q[tail] = k;
    tail = tail === N ? 0 : tail + 1;
  };
  for (let z = z0; z <= z1; z++)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = at3(x, y, z);
        if (cell[k] < 0) continue;
        // (what lies on the ground itself is held by it: the burnt timber of a hoarding at the wall's
        // foot was found hanging at every look, and fell where it lay again and again, PLAN3 FA)
        const under = cell[k] - w.nx;
        const onGround = y > y0 && w.mat[under] && w.owner[under] !== owner && GROUND.test(MATERIALS[w.mat[under]].name);
        const held = y === y0 || onGround || (cutX0 && x === x0) || (cutX1 && x === x1) || (cutZ0 && z === z0) || (cutZ1 && z === z1) || w.flags[cell[k]] & F_ANCHOR;
        if (!held) continue;
        cost[k] = 0;
        push(k);
      }
  while (head !== tail) {
    const k = q[head];
    head = head === N ? 0 : head + 1;
    inQ[k] = 0;
    const c = cost[k];
    const holds = c <= reach[k];
    const mk = w.mat[cell[k]];
    const x = k % X, y = Math.floor(k / X) % Y, z = Math.floor(k / (X * Y));
    for (let n = 0; n < 6; n++) {
      const a = n === 2 ? x + 1 : n === 3 ? x - 1 : x;
      const b = n === 0 ? y + 1 : n === 1 ? y - 1 : y;
      const d = n === 4 ? z + 1 : n === 5 ? z - 1 : z;
      if (a < 0 || b < 0 || d < 0 || a >= X || b >= Y || d >= Z) continue;
      const j = a + X * (b + Y * d);
      if (cell[j] < 0) continue;
      const s = n === 0 ? 0 : 1;
      const v = (holds && w.mat[cell[j]] !== mk ? 0 : c) + s;
      if (cost[j] <= v) continue;
      cost[j] = v;
      push(j);
    }
  }
  return { cost, reach };
}

/** It comes down whole: thrown over outwards from its foot's middle, the higher the further. */
function topple(sim, cell, X, Y, Z, x0, y0, z0, [fx0, fx1, fz0, fz1], owner) {
  const w = sim.world, h = w.h;
  const lx = (fx0 + fx1) / 2, lz = (fz0 + fz1) / 2;
  // (it goes over the way its weight leans: towards its thinner side if the foot is lost evenly)
  let mx = 0, mz = 0, n = 0;
  for (let k = 0; k < cell.length; k++) if (cell[k] >= 0) (mx += x0 + (k % X)), (mz += z0 + Math.floor(k / (X * Y))), n++;
  mx /= n || 1;
  mz /= n || 1;
  let lean = [mx - lx, mz - lz];
  if (Math.hypot(lean[0], lean[1]) < 0.2) lean = X < Z ? [sim.rand() < 0.5 ? -1 : 1, 0] : [0, sim.rand() < 0.5 ? -1 : 1];
  const ll = Math.hypot(lean[0], lean[1]) || 1;
  let thrown = 0;
  for (let k = 0; k < cell.length; k++) {
    const i = cell[k];
    if (i < 0 || w.flags[i] & F_ANCHOR) continue;
    const y = Math.floor(k / X) % Y;
    if (y === 0) {
      w.flags[i] |= F_FALLING;
      continue;
    }
    // (over its foot: the top falls the furthest, ~√(2 g H) at the top)
    const s = Math.sqrt(2 * 9.81 * y * h) * 0.7 * (0.85 + 0.3 * sim.rand());
    w.crack[i] = Math.max(w.crack[i] ?? 0, 0.6);
    launchVoxel(w, i, [(lean[0] / ll) * s + (sim.rand() - 0.5) * 0.4, -0.3 * s, (lean[1] / ll) * s + (sim.rand() - 0.5) * 0.4]);
    const d = w.debris[w.debris.length - 1];
    if (d) d.fromWall = owner;
    thrown++;
  }
  w.structureDirty = true;
  w.listDirty = true;
  w.events?.push({ type: 'collapse', pos: w.center(Math.round(lx), y0, Math.round(lz)), time: w.time ?? 0, name: `the wall topples (${thrown} pieces)`, whole: true });
}

/** A man's room: his height and radius by his stance. */
function room(e) {
  const st = stanceOf(e);
  return st === 'lie' ? { H: 0.45, r: 0.5 } : st === 'crouch' ? { H: 1.15, r: 0.35 } : { H: 1.75, r: 0.3 };
}
const alive = (e) => e && !e.dead && e.p && e.aboard == null && !e.inCar;

/** The falling pieces (voxels in flight, rigid chunks) against the men under them. */
function stepFalling(sim, dt) {
  const w = sim.world;
  const St = stateOf(w);
  const men = (w.enemies ?? []).filter((e) => e?.p && e.aboard == null && !e.inCar && !e.held);
  if (!men.length) return;
  const hitPiece = (e, p, v, m, key) => {
    const sp = Math.hypot(v[0], v[1], v[2]);
    if (sp < 1.2 || m < 0.5) return;
    const seen = (e._crushedBy ??= new Set());
    if (seen.has(key)) return;
    seen.add(key);
    St.stats.hits++;
    const zone = hitZone(e, p) ?? (p[1] - e.p[1] > 1.45 ? 'head' : 'torso');
    // its harm: the energy it brings (a 30 kg block from 3 m ~900 J: as debris, ai/enemies.js debrisHits)
    const E = 0.5 * m * sp * sp;
    const harm = Math.min(150, (E / 8) * (zone === 'head' ? 1.6 : zone === 'torso' ? 1 : 0.6));
    if (!e.dead) {
      sim.ai?.damage(e, harm);
      (e.crushWounds ??= []).push({ zone, E, t: w.time ?? 0 });
      // the part under it crushed (drawn so; a skull or a chest past what it bears: dead): sim/bodyHarm.js
      crushBody(sim, e, zone, E, [v[0] / sp, v[1] / sp, v[2] / sp]);
      w.events?.push({ type: 'crushed', pos: p.slice(), time: w.time ?? 0, name: `${zone} under falling masonry (${Math.round(E)} J)` });
      if (e.dead) St.stats.killed++;
      impact(sim, { pos: p.slice(), mass: m, velocity: v.slice(), materials: ['stone', 'flesh'], radius: 0.12, target: e, zone, kind: 'debris', name: 'falling masonry', effects: { damage: false, crush: false } });
      if (!e.dead) {
        const dv = (m * sp) / PERSON_KG;
        if (dv > 0.6) knockBack(w, e, { knock: dv >= 1.5 ? 'knockdown' : 'stagger', dv, dir: [v[0] / sp, -0.2, v[2] / sp] }, w.time ?? 0);
      }
    }
  };
  for (const d of w.debris ?? []) {
    if (d.flake || d.dust || d.chip) continue;
    const v = d.v;
    if (Math.hypot(v[0], v[1], v[2]) < 1.2) continue;
    const m = (MATERIALS[d.mat]?.density ?? 1000) * (d.dens ?? 1) * w.h ** 3;
    if (m < 0.5) continue;
    for (const e of men) {
      const R = room(e);
      // (swept: where it was a step ago to where it is)
      const q = [d.p[0] - v[0] * dt, d.p[1] - v[1] * dt, d.p[2] - v[2] * dt];
      const near = distSegCyl(q, d.p, e.p, R.r + w.h * 0.5, R.H);
      if (near) {
        hitPiece(e, near, v, m, d);
        d.hitEnemy = true;
      }
    }
  }
  for (const c of w.rigidChunks ?? []) {
    const b = c.body;
    if (!b || b.sleeping) continue;
    const m = b.invMass ? 1 / b.invMass : 50;
    const r = 0.5 * Math.cbrt(c.n ?? 1) * (c.h ?? w.h);
    for (const e of men) {
      const R = room(e);
      const q = [b.pos[0] - b.vel[0] * dt, b.pos[1] - b.vel[1] * dt, b.pos[2] - b.vel[2] * dt];
      const near = distSegCyl(q, b.pos, e.p, R.r + r, R.H);
      if (near) hitPiece(e, near, b.vel, m, c);
    }
  }
}

/** Does segment a–b come within r of his upright cylinder (feet at p, H high)? The nearest point on it, else null. */
function distSegCyl(a, b, p, r, H) {
  const N = 6;
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
    if (y < p[1] - 0.1 || y > p[1] + H + r * 0.5) continue;
    if (Math.hypot(x - p[0], z - p[2]) < r) return [x, Math.min(y, p[1] + H), z];
  }
  return null;
}

/** The rubble voxels in his body's room (cells of anything that is not ground). */
export function buriedUnder(w, e) {
  const h = w.h, R = room({ ...e, dead: false, prone: true });
  const out = [];
  if (!w.mat) return out;
  const r = Math.max(R.r, h * 0.75);
  const x0 = Math.floor((e.p[0] - r) / h), x1 = Math.floor((e.p[0] + r) / h);
  const z0 = Math.floor((e.p[2] - r) / h), z1 = Math.floor((e.p[2] + r) / h);
  const y0 = Math.floor((e.p[1] + 0.02) / h), y1 = Math.floor((e.p[1] + 0.9) / h);
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++)
      for (let y = Math.max(1, y0); y <= y1; y++) {
        if (x < 0 || z < 0 || x >= w.nx || z >= w.nz || y >= w.ny) continue;
        const i = w.idx(x, y, z);
        if (!w.mat[i] || w.flags[i] & F_FALLING) continue;
        const M = MATERIALS[w.mat[i]];
        if (isGroundMat(M) && !(w.crack[i] > 0)) continue;
        if (w.owner[i] >= 0 && vehicleOwner(w, w.owner[i])) continue;
        out.push(i);
      }
  return out;
}

/** n pieces of the rubble taken off him (thrown aside). Returns how many. */
export function digOut(sim, e, n = 1) {
  const w = sim.world;
  const cells = buriedUnder(w, e).sort((a, b) => Math.floor(b / w.nx) % w.ny - Math.floor(a / w.nx) % w.ny);
  let k = 0;
  for (const i of cells) {
    if (k >= n) break;
    const c = w.center(...w.coords(i));
    const d = [c[0] - e.p[0], c[2] - e.p[2]];
    const l = Math.hypot(d[0], d[1]) || 1;
    launchVoxel(w, i, [(d[0] / l) * 2.2, 1.5, (d[1] / l) * 2.2]);
    const piece = w.debris[w.debris.length - 1];
    if (piece) piece.flake = true; // (set aside, not a blow)
    k++;
  }
  if (k) {
    w.listDirty = true;
    w.structureDirty = true;
    stateOf(w).stats.dug += k;
  }
  return k;
}

/** Who is under rubble now; the weight on them; their friends digging. */
function stepBuried(sim, dt) {
  const w = sim.world;
  const St = stateOf(w);
  const now = w.time ?? 0;
  St.buryT = (St.buryT ?? 0) - dt;
  const look = St.buryT <= 0;
  if (look) St.buryT = 0.5;
  const list = (w.buried ??= []);
  if (look)
    for (const e of w.enemies ?? []) {
      if (!e?.p || e.aboard != null || e.inCar || e.buried || !(now - (e._crushT ?? -99) < 8 || (e.crushWounds?.length && now - e.crushWounds.at(-1).t < 8))) continue;
      const cells = buriedUnder(w, e);
      if (cells.length * w.h ** 3 < COLLAPSE.bury) continue;
      e.buried = { since: now, n: cells.length, dig: 0 };
      e.pinned = true;
      e.down = true;
      list.push(e);
      St.stats.buried++;
      w.events?.push({ type: 'buried', pos: e.p.slice(), time: now, name: `${e.name ?? 'a man'} buried under ${cells.length} pieces of rubble` });
    }
  for (const e of list) {
    if (!e.buried) continue;
    e.stunnedUntil = Math.max(e.stunnedUntil ?? 0, now + 0.5);
    if (look) {
      const cells = buriedUnder(w, e);
      e.buried.n = cells.length;
      if (cells.length * w.h ** 3 < COLLAPSE.bury * 0.5) {
        e.buried = null;
        e.pinned = false;
        if (!e.dead) {
          e.down = false;
          w.events?.push({ type: 'dugOut', pos: e.p.slice(), time: now, name: `${e.name ?? 'a man'} dug out` });
        }
        continue;
      }
    }
    // the weight on him (crush asphyxia: slowly, more under more)
    if (!e.dead) sim.ai?.damage(e, Math.min(4, e.buried.n * w.h ** 3 * 8) * dt);
    // his friends beside him dig
    for (const f of w.enemies ?? []) {
      if (f === e || !alive(f) || f.buried || f.knockedDown > now) continue;
      if ((f.side ?? f.team ?? null) !== (e.side ?? e.team ?? null)) continue;
      if (Math.hypot(f.p[0] - e.p[0], f.p[2] - e.p[2]) > 1.6) continue;
      e.buried.dig += dt;
      f.digging = now;
      if (e.buried.dig >= COLLAPSE.digEvery) {
        e.buried.dig -= COLLAPSE.digEvery;
        digOut(sim, e, 1);
      }
      break;
    }
  }
  if (list.some((e) => !e.buried)) w.buried = list.filter((e) => e.buried);
}

/** Each step: the checks (twice a second, for what was marked), the falling pieces, the buried. */
export function stepCollapse(sim, dt) {
  const w = sim.world;
  const St = stateOf(w);
  const t0 = C();
  St.t -= dt;
  if (St.t <= 0 && St.marks.length) {
    St.t = COLLAPSE.every;
    const marks = St.marks.splice(0);
    const done = new Set();
    for (const m of marks)
      for (const o of ownersAt(w, m)) {
        const key = `${o}:${Math.floor(m.p[0] / COLLAPSE.window)}:${Math.floor(m.p[2] / COLLAPSE.window)}`;
        if (done.has(key)) continue;
        done.add(key);
        St.stats.checks++;
        const r = loadCheck(sim, o, m.p);
        if (r?.fell) {
          St.active = (w.time ?? 0) + COLLAPSE.life;
          for (const e of w.enemies ?? []) if (e?.p && Math.hypot(e.p[0] - m.p[0], e.p[2] - m.p[2]) < COLLAPSE.window + 3) e._crushT = w.time ?? 0;
        }
      }
  }
  if ((St.active ?? -1) > (w.time ?? 0) || w.debris?.some((d) => d.fromWall)) stepFalling(sim, dt);
  if ((St.active ?? -1) > (w.time ?? 0) - 8 || w.buried?.length) stepBuried(sim, dt);
  St.stats.ms += C() - t0;
}
