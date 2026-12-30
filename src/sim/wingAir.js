import RULES from '../files/rules/wingWash.json' with { type: 'json' };
import { washAirAt, washDepth } from './shake.js';

/**
 * The wings' push written into the air grid's own cells (FEAT-364, WP-WINGWASH2). The flyers' wash (sim/wingWash.js
 * w.wingSrc, by the rotor's law: sim/shake.js washAirAt) is added into the velocity of the awake air cells under
 * and round each source every air step (sim/air.js stepAir, after the wind hoses and jets), so what the grid itself
 * carries — smoke, steam, hot gas, tear gas (its advection) — and what reads the cells moves with it. The grid's
 * velocity is laid afresh every step, so the push never builds up; it is bounded (each source's push in a cell at
 * most RULES.grid.maxU, its reach at most RULES.grid.reach m round it and RULES.grid.column m up, the wall jet only
 * as deep as RULES.grid.jetDepth of its thickness), and it decays: a source gone (the flyer landed, climbed out of
 * its ground effect) keeps pushing for RULES.grid.hold s, then fades as e^(−t / RULES.grid.fade) (its wake dying
 * away), gone under RULES.grid.minK.
 *
 * Not counted twice: the cells written are marked (w.wingAir.M); sim/airAt.js leaves the field's 'wing' push out
 * where a cell is marked (and awake, the marks fresh: RULES.grid.trust s), and adds it on read everywhere else
 * (outside the grid, in sleeping cells, above the column). With the air on the GPU (WP-WASH4) the same push goes into
 * the GPU grid: sim/gpu/airPush.js writes it, and the trailing vortices', into the velocity the GPU's velocity kernel
 * adds to its cells (sim/gpu/gpuAir.js, its 'suck' field), the cells marked the same, so the GPU grid's smoke feels it.
 *
 *   stirWingAir(w, into)     each air step (sim/air.js): the push into vx, vy, vz (into: the GPU's pushed velocity,
 *                            3 a cell, in their place); w.wingAir { live, M, cells, t }
 *   wingCarried(w, a)        does air cell a carry the wings' push already (sim/airAt.js)
 *   wingLive(w)              the sources pushing the grid now: [{ s, k }] (sim/activity.js wakes their cells)
 *   wingMarkR(s)             how far round a source (m) its cells are woken (sim/activity.js)
 */
const G = RULES.grid;
const _v = [0, 0, 0];
const _p = [0, 0, 0];

function stateOf(w) {
  let S = w.wingAir;
  if (!S || S.M?.length !== w.NA) S = w.wingAir = { seen: new Map(), live: [], M: new Uint8Array(w.NA ?? 0), cells: [], t: -1e9 };
  return S;
}

/** The sources pushing the grid now: this gathering's at full strength, those gone fading ([{ s, k }]). */
export function wingLive(w) {
  return w.wingAir?.live ?? [];
}

/** How far round a source's ground point (m) its air cells are woken to take its push (sim/activity.js). */
export function wingMarkR(s) {
  const R = s.air?.R ?? 0;
  return Math.max(Math.min(7 * R, G.reach), Math.min((s.alt ?? 0) + 1, G.column));
}

/** Does air cell a carry the wings' push already (written there this step, awake)? */
export function wingCarried(w, a) {
  const S = w.wingAir;
  if (!S || !S.M[a] || !((w.time ?? 0) - S.t < G.trust)) return false;
  return !(w.airAwake && !w.airAwake[a]);
}

/** Each air step: the wings' push added into the awake cells' velocity (after stepAir laid it, sim/air.js); into: the GPU's pushed velocity in its place. */
export function stirWingAir(w, into = null) {
  const src = w.wingSrc;
  const S0 = w.wingAir;
  if (!src?.length && !S0?.seen.size && !S0?.cells.length) return;
  if (!w.NA || !w.vx) return;
  const S = stateOf(w);
  const now = w.time ?? 0;
  for (const s of src ?? []) S.seen.set(s.ref ?? s, { s, t: now });
  S.live.length = 0;
  for (const [ref, e] of S.seen) {
    const age = now - e.t;
    const k = age <= G.hold ? 1 : Math.exp(-(age - G.hold) / G.fade);
    if (k < G.minK) S.seen.delete(ref);
    else S.live.push({ s: e.s, k });
  }
  const { M, cells } = S;
  for (const a of cells) M[a] = 0;
  cells.length = 0;
  S.t = now;
  if (!S.live.length) return;
  const { anx, any, anz, ah, occ } = w;
  const awake = w.airAwake;
  // (the grid's own velocity, or the GPU's pushed velocity interleaved 3 a cell)
  const put = into
    ? (a, x, y, z) => {
        into[a * 3] += x;
        into[a * 3 + 1] += y;
        into[a * 3 + 2] += z;
      }
    : (a, x, y, z) => {
        w.vx[a] += x;
        w.vy[a] += y;
        w.vz[a] += z;
      };
  for (const { s, k } of S.live) {
    const A = s.air;
    if (!A || !(A.R > 0)) continue;
    const reach = Math.min(7 * A.R, G.reach);
    const top = s.p[1] + Math.min(s.alt + 1, G.column);
    const x0 = Math.max(0, Math.floor((s.p[0] - reach) / ah)), x1 = Math.min(anx - 1, Math.floor((s.p[0] + reach) / ah));
    const z0 = Math.max(0, Math.floor((s.p[2] - reach) / ah)), z1 = Math.min(anz - 1, Math.floor((s.p[2] + reach) / ah));
    const y0 = Math.max(0, Math.floor((s.p[1] - ah) / ah));
    const yTop = Math.min(any - 1, Math.floor(top / ah));
    const peak = 1.4 * A.vi * A.kH * k;
    for (let az = z0; az <= z1; az++) {
      _p[2] = (az + 0.5) * ah;
      for (let ax = x0; ax <= x1; ax++) {
        _p[0] = (ax + 0.5) * ah;
        const r = Math.hypot(_p[0] - s.p[0], _p[2] - s.p[2]);
        if (r > reach) continue;
        // (beyond the disc only the wall jet: as deep as jetDepth of its thickness, none where it is under minU;
        // its push at the ground once a column, e^(−y / δ) up it)
        if (r >= 1.2 * A.R) {
          if (peak * (A.R / r) < G.minU) continue;
          _p[1] = s.p[1];
          _v[0] = _v[1] = _v[2] = 0;
          washAirAt(s, _p, _v, k);
          const U = Math.hypot(_v[0], _v[2]);
          if (U < G.minU) continue;
          const delta = washDepth(r);
          const y1 = Math.min(yTop, Math.floor((s.p[1] + G.jetDepth * delta) / ah));
          const cU = U > G.maxU ? G.maxU / U : 1;
          for (let ay = y0; ay <= y1; ay++) {
            const a = ax + anx * (ay + any * az);
            if (awake && !awake[a]) continue;
            const open = 1 - occ[a];
            if (open <= 0.05) continue;
            const e = Math.exp(-Math.max(0, (ay + 0.5) * ah - s.p[1]) / delta);
            if (U * e < G.minU) break;
            const c = cU * e * open;
            put(a, _v[0] * c, 0, _v[2] * c);
            if (!M[a]) {
              M[a] = 1;
              cells.push(a);
            }
          }
          continue;
        }
        for (let ay = y0; ay <= yTop; ay++) {
          const a = ax + anx * (ay + any * az);
          if (awake && !awake[a]) continue;
          const open = 1 - occ[a];
          if (open <= 0.05) continue;
          _p[1] = (ay + 0.5) * ah;
          _v[0] = _v[1] = _v[2] = 0;
          washAirAt(s, _p, _v, k);
          const u = Math.hypot(_v[0], _v[1], _v[2]);
          if (u < G.minU) continue;
          const c = (u > G.maxU ? G.maxU / u : 1) * open;
          put(a, _v[0] * c, (ay === 0 && _v[1] < 0 ? 0 : _v[1]) * c, _v[2] * c);
          if (!M[a]) {
            M[a] = 1;
            cells.push(a);
          }
        }
      }
    }
  }
}
