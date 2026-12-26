/**
 * Cisterns (FEAT-325: a flume's source that is a thing of its own; models/waterWorks.js cistern): a stone tank whose water
 * is the shallow-water sheet's over its floor (sim/rainPuddles.js PuddleField; laid to its depth0 at its first step), so it is drawn as the sheet's water and its level is what it holds.
 *
 *  - Its **outlet** (the stub through its front wall): a flume whose head is there (cisternAt: within reach m across and
 *    rise m of its height) takes its water from it. The outlet passes Q = cd·A·√(2·g·(d − sill)) (outletFlow: d its water
 *    over its floor, sill its outlet's over the floor); the flume carries that, up to its own flow (sim/waterForce.js
 *    spoutFlow), and what it carries is taken out of the sheet over its floor (drawFrom): it empties. At the sill it is dry.
 *  - It is **refilled** by its pipe (refill m³/s, a spring's) and by a water path ending at its inlet (its back wall's
 *    top: sim/waterForce.js pathEndingAt), poured over its floor.
 *  - Its **keeper** (keeper { low, high } m of water): the outlet shut when its water is down to low, opened again when
 *    it is up to high, so a flume under it runs, stops while it fills, and runs again.
 *
 * The numbers: the library entry's cistern block (props/water/cistern: cd, area, reach, rise), its placement's params.
 *
 *   cisternDepth(w, C)              m of water over its floor (the sheet's, over its box)
 *   outletFlow(C, d)                m³/s its outlet passes with d m of water (0 shut or at the sill)
 *   cisternAt(cisterns, head)       the cistern whose outlet a flume's head is at, or null
 *   drawFrom(w, C, m3)              m³ taken out of it (no more than it holds over its sill)
 *   stepCisterns(w, dt, rivers)     each step (sim/waterForce.js stepWaterForce, before the spouts)
 */
const G = 9.81;

/** The sheet's cells over its box: [c, …] (its floor's; cells a wall stands on are not its). */
function cellsOf(P, C) {
  if (C._cells && C._cellsOf === P) return C._cells;
  const out = [];
  for (let cz = Math.max(0, Math.floor(C.min[1] / P.h)); cz <= Math.min(P.nz - 1, Math.floor(C.max[1] / P.h)); cz++)
    for (let cx = Math.max(0, Math.floor(C.min[0] / P.h)); cx <= Math.min(P.nx - 1, Math.floor(C.max[0] / P.h)); cx++) {
      const c = cx + P.nx * cz;
      if (P.top[c] < 0 || P.sink[c] || Math.abs(P.base[c] - C.floor) > P.h * 1.5) continue;
      out.push(c);
    }
  C._cells = out;
  C._cellsOf = P;
  return out;
}

/** m of water over its floor: the sheet's mean depth over its box (its outlet's sill and its keeper's marks read on it). */
export function cisternDepth(w, C) {
  const P = w.puddles;
  if (!P) return 0;
  const cells = cellsOf(P, C);
  if (!cells.length) return 0;
  let s = 0;
  for (const c of cells) s += P.depth[c];
  return s / cells.length;
}

/** m³/s its outlet passes with d m of water over its floor: Q = cd·A·√(2·g·(d − sill)); 0 shut or at the sill. */
export function outletFlow(C, d) {
  const head = d - (C.sill - C.floor);
  return C.shut || !(head > 0) ? 0 : C.cd * C.area * Math.sqrt(2 * G * head);
}

/** The cistern whose outlet a flume's head is at (within its reach across, its rise up or down), the nearest; or null. */
export function cisternAt(cisterns, head) {
  let best = null, bd = Infinity;
  for (const C of cisterns ?? []) {
    const d = Math.hypot(C.outlet[0] - head[0], C.outlet[2] - head[2]);
    if (d <= (C.reach ?? 1.5) && d < bd && Math.abs(C.outlet[1] - head[1]) < (C.rise ?? 1.2)) (best = C), (bd = d);
  }
  return best;
}

/** m³ taken out of the sheet over its floor (evenly: its floor is flat), no more than it holds over its sill. */
export function drawFrom(w, C, m3) {
  const P = w.puddles;
  if (!P || !(m3 > 0)) return 0;
  const cells = cellsOf(P, C);
  const a = P.h * P.h;
  const sill = C.sill - C.floor;
  let over = 0;
  for (const c of cells) over += Math.max(0, P.depth[c] - sill) * a;
  const take = Math.min(m3, over);
  if (!(take > 0)) return 0;
  const k = take / over;
  for (const c of cells) {
    const d = Math.max(0, P.depth[c] - sill) * k;
    P.depth[c] -= d;
  }
  P.total -= take;
  return take;
}

/** m³ poured over its floor, evenly. */
function pourInto(w, C, m3) {
  const P = w.puddles;
  const cells = P && cellsOf(P, C);
  if (!cells?.length || !(m3 > 0)) return 0;
  const d = m3 / (cells.length * P.h * P.h);
  for (const c of cells) P.depth[c] += d;
  P.total += m3;
  return m3;
}

/**
 * A step of the cisterns: each one's water (depth), its keeper's shutting and opening, what its outlet can pass now
 * (Qout: a flume at it carries that, up to its own), and its refill (its pipe and the water path ending at its inlet).
 * pathAt(inlet): the water path ending there (sim/waterForce.js pathEndingAt), or null.
 */
export function stepCisterns(w, dt, pathAt = () => null) {
  for (const C of w.cisterns ?? []) {
    if (C.inPath === undefined) C.inPath = pathAt(C.inlet);
    // (its water at the start: depth0 m over its floor)
    if (!C.laid && w.puddles) {
      C.laid = true;
      const P = w.puddles;
      for (const c of cellsOf(P, C)) {
        const d = Math.max(0, (C.depth0 ?? 0) - P.depth[c]);
        P.depth[c] += d;
        P.total += d * P.h * P.h;
      }
    }
    const d = (C.depth = cisternDepth(w, C));
    if (C.keeper) {
      if (!C.shut && d <= C.keeper.low) C.shut = true;
      else if (C.shut && d >= C.keeper.high) C.shut = false;
    }
    C.Qout = outletFlow(C, d);
    const Qin = (C.refill ?? 0) + Math.max(0, C.inPath ? C.inPath.Qout ?? C.inPath.flow ?? 0 : 0);
    C.Qin = Qin;
    if (Qin > 0) pourInto(w, C, Qin * dt);
  }
}
