import { waterStirAt } from './stirrers.js';
import { waterDepthAt } from './waterWake.js';
import { weatherWind } from './wind.js';

/**
 * Blood in the water (PLAN3 DD): what a wound bleeds into a pond, a river or the sea (a drop
 * falling in, a wounded man wading or swimming) is a cloud of it in the water, carried and spread.
 *
 *  - The field (w.bloodWater): tiles of BLOOD.tile² cells BLOOD.cell m across, made where blood
 *    is and where it spreads to, let go where it has gone: nothing at all with no blood about.
 *    Each cell holds c, the blood over its square metre of surface (l/m², the column's whole: it
 *    mixes down through the water).
 *  - Stepped every BLOOD.every s (sub-steps under the Courant and diffusion limits), as finite
 *    volumes: what leaves a cell goes into its neighbour, so the blood is kept: carried by the
 *    water's current (upwind: a river's, a whirlpool's: sim/stirrers.js waterStirAt; on open water
 *    a drift of ~3 % of the wind), spread by its eddies (K = K0 + 0.15·|u|·h + 0.06·Hs m²/s, a
 *    still pond's ~0.01: a cloud a metre across in a minute; a river's ten times that), not into
 *    the land (a bank holds it).
 *  - It thins: the red cells settle and the blood breaks down (BLOOD.settle s), and where it is
 *    spread so thin over a whole tile that it is no longer seen (BLOOD.gone) it is gone.
 *  - Its colour (render/waterOptics.js wBloodTint): haemoglobin takes the green and blue out of
 *    the light going down into the water and back up (whole blood ~200, 28 000, 15 000 /m in red,
 *    green, blue), its cells scatter a dark red back: the water reddens by how much blood is over
 *    each square metre, pink where thin, dark red where thick, seen from above and through it.
 */
export const BLOOD = {
  cell: 0.5,
  tile: 16,
  every: 0.2, // s between steps
  settle: 900, // s: the blood's own fading (settling, breaking down)
  cMin: 2e-4, // l/m²: thinner is hardly seen (it fades out in the drawing under this)
  gone: 1e-5, // l/m²: thinner than this is gone
  K0: 0.01, // m²/s: a still pond's spreading
  maxTiles: 96,
  drop: 0.012, // l: a drop's (a bleeding wound's trickle in drops: sim/wounds.js)
  layout: 3, // s between reads of a tile's water (its current, its depth)
  windDrift: 0.03,
};
/** Whole blood's absorption (1/m) in red, green, blue (haemoglobin). */
export const BLOOD_ABS = [200, 28000, 15000];

const T = BLOOD.tile, TT = T * T;
const key = (i, j) => i * 65536 + j;

/** The field (made at the first blood in the water). */
export function bloodField(w) {
  return (w.bloodWater ??= { tiles: new Map(), acc: 0, steps: 0, ms: 0, version: 0, lost: 0, settled: 0 });
}

/** A tile at tile index (ti, tj): its cells' water (wet), current and spreading. */
function makeTile(w, B, ti, tj) {
  const t = { ti, tj, c: new Float32Array(TT), d: new Float32Array(TT), u: new Float32Array(TT), v: new Float32Array(TT), K: new Float32Array(TT), wet: new Uint8Array(TT), lay: Infinity, idle: 0 };
  layTile(w, t, B.wind ?? [0, 0], B.Hs ?? 0);
  B.tiles.set(key(ti, tj), t);
  return t;
}

/** A tile's water read again: which cells are water, their current and their spreading. */
function layTile(w, t, wind, Hs) {
  const cs = BLOOD.cell, cur = [0, 0];
  for (let j = 0; j < T; j++)
    for (let i = 0; i < T; i++) {
      const k = i + T * j;
      const x = (t.ti * T + i + 0.5) * cs, z = (t.tj * T + j + 0.5) * cs;
      const W = waterDepthAt(w, x, z);
      if (!W || W.depth < 0.02) {
        t.wet[k] = 0;
        t.u[k] = t.v[k] = t.K[k] = 0;
        continue;
      }
      t.wet[k] = 1;
      waterStirAt(w, x, z, cur);
      // (open water: the wind drags its surface along)
      const open = W.depth > 0.3 ? 1 : 0;
      t.u[k] = cur[0] + open * BLOOD.windDrift * wind[0];
      t.v[k] = cur[1] + open * BLOOD.windDrift * wind[1];
      const sp = Math.hypot(t.u[k], t.v[k]);
      t.K[k] = BLOOD.K0 + 0.15 * sp * Math.min(W.depth, 2) + 0.06 * Hs * open;
    }
  t.lay = 0;
}

/** l of blood into the water at (x, z) (if there is water there). Returns whether it went in. */
export function bleedIntoWater(w, x, z, litres) {
  if (!(litres > 0)) return false;
  const B = bloodField(w);
  const cs = BLOOD.cell;
  const gi = Math.floor(x / cs), gj = Math.floor(z / cs);
  const ti = Math.floor(gi / T), tj = Math.floor(gj / T);
  let t = B.tiles.get(key(ti, tj));
  if (!t) {
    if (B.tiles.size >= BLOOD.maxTiles) return false;
    t = makeTile(w, B, ti, tj);
  }
  const k = gi - ti * T + T * (gj - tj * T);
  if (!t.wet[k]) {
    if (!t.c.some((v) => v > 0)) B.tiles.delete(key(ti, tj));
    return false;
  }
  t.c[k] += litres / (cs * cs);
  B.version++;
  return true;
}

/** The blood over a square metre at (x, z) (l/m²; 0 none). */
export function bloodAt(w, x, z) {
  const B = w.bloodWater;
  if (!B) return 0;
  const cs = BLOOD.cell;
  const gi = Math.floor(x / cs), gj = Math.floor(z / cs);
  const ti = Math.floor(gi / T), tj = Math.floor(gj / T);
  const t = B.tiles.get(key(ti, tj));
  return t ? t.c[gi - ti * T + T * (gj - tj * T)] : 0;
}

/** All the blood in the water (l). */
export function bloodTotal(w) {
  const B = w.bloodWater;
  if (!B) return 0;
  let s = 0;
  for (const t of B.tiles.values()) for (let k = 0; k < TT; k++) s += t.c[k];
  return s * BLOOD.cell * BLOOD.cell;
}

/** Its middle (x, z) and how far it has spread (m, the root mean square), weighted by the blood. */
export function bloodCloud(w) {
  const B = w.bloodWater;
  if (!B) return null;
  const cs = BLOOD.cell;
  let m = 0, sx = 0, sz = 0, sxx = 0;
  for (const t of B.tiles.values())
    for (let j = 0; j < T; j++)
      for (let i = 0; i < T; i++) {
        const c = t.c[i + T * j];
        if (!c) continue;
        const x = (t.ti * T + i + 0.5) * cs, z = (t.tj * T + j + 0.5) * cs;
        m += c;
        sx += c * x;
        sz += c * z;
        sxx += c * (x * x + z * z);
      }
  if (!m) return null;
  const cx = sx / m, cz = sz / m;
  return { x: cx, z: cz, r: Math.sqrt(Math.max(0, sxx / m - cx * cx - cz * cz)), mass: m * cs * cs };
}

/**
 * Every step: the blood carried, spread and thinning (every BLOOD.every s). opts.settle: false
 * keeps it all (the tests' bookkeeping).
 */
export function stepBloodWater(sim, dt, opts = {}) {
  const w = sim.world ?? sim;
  const B = w.bloodWater;
  if (!B) return;
  if (!B.tiles.size) {
    w.bloodWater = null;
    return;
  }
  B.acc += dt;
  if (B.acc < BLOOD.every) return;
  const step = B.acc;
  B.acc = 0;
  const t0 = performance.now();
  const W = sim.weather ?? w.weather ?? {};
  // (the weather's wind, [x, z]: sim/wind.js; was [sin, cos], x and z swapped)
  const wv = weatherWind(W);
  B.wind = [wv[0], wv[2]];
  B.Hs = w.waveSpec?.Hs ?? 0;
  // the tiles' water read again now and then
  for (const t of B.tiles.values()) if ((t.lay += step) > BLOOD.layout) layTile(w, t, B.wind, B.Hs);
  // sub-steps under the limits: |u|·dt < 0.3 dx, K·dt < 0.12 dx²
  const cs = BLOOD.cell;
  let umax = 0, kmax = 0;
  for (const t of B.tiles.values())
    for (let k = 0; k < TT; k++) {
      if (!t.wet[k]) continue;
      umax = Math.max(umax, Math.abs(t.u[k]), Math.abs(t.v[k]));
      kmax = Math.max(kmax, t.K[k]);
    }
  const lim = Math.min(umax > 0 ? (0.3 * cs) / umax : Infinity, kmax > 0 ? (0.12 * cs * cs) / kmax : Infinity);
  const ns = Math.min(40, Math.max(1, Math.ceil(step / lim)));
  const h = step / ns;
  for (let s = 0; s < ns; s++) transport(w, B, h);
  // thinning: its own fading; a tile whose blood is everywhere too thin to be seen let go (what
  // was left in it gone: the front of a cloud keeps all its blood while it spreads)
  const fade = opts.settle === false ? 1 : Math.exp(-step / BLOOD.settle);
  for (const [kk, t] of B.tiles) {
    let max = 0, sum = 0;
    for (let k = 0; k < TT; k++) {
      let c = t.c[k];
      if (!c) continue;
      if (fade < 1) {
        B.settled += c * (1 - fade) * cs * cs;
        c *= fade;
        t.c[k] = c;
      }
      if (c > max) max = c;
      sum += c;
    }
    t.idle = max >= BLOOD.gone ? 0 : t.idle + step;
    if (t.idle > 1) {
      B.lost += sum * cs * cs;
      B.tiles.delete(kk);
    }
  }
  if (!B.tiles.size) w.bloodWater = null;
  B.steps++;
  B.version++;
  B.ms = performance.now() - t0;
}

/** The cell to the side of (t, i, j) by (di, dj): [tile, k] (the tile made if blood must go into it), or null. */
function across(w, B, t, i, j, di, dj, make) {
  let ii = i + di, jj = j + dj, ti = t.ti, tj = t.tj;
  if (ii < 0) (ii += T), ti--;
  else if (ii >= T) (ii -= T), ti++;
  if (jj < 0) (jj += T), tj--;
  else if (jj >= T) (jj -= T), tj++;
  if (ti === t.ti && tj === t.tj) return [t, ii + T * jj];
  let n = B.tiles.get(key(ti, tj));
  if (!n) {
    if (!make || B.tiles.size >= BLOOD.maxTiles) return null;
    n = makeTile(w, B, ti, tj);
  }
  return [n, ii + T * jj];
}

/** One sub-step: the fluxes over every face between wet cells (upwind carried, spread down its gradient), then applied. */
function transport(w, B, dt) {
  const cs = BLOOD.cell;
  const r = dt / cs, q = dt / (cs * cs);
  // (each face is worked out from the cell on its −x or −z side: a tile with blood at its −x or −z
  // edge needs the tile beyond made, for the blood to spread into it)
  for (const t of [...B.tiles.values()]) {
    let west = false, south = false;
    for (let k = 0; k < T; k++) {
      if (t.c[k * T] > BLOOD.cMin * 0.25) west = true;
      if (t.c[k] > BLOOD.cMin * 0.25) south = true;
    }
    if (west) across(w, B, t, 0, 0, -1, 0, true);
    if (south) across(w, B, t, 0, 0, 0, -1, true);
  }
  const tiles = [...B.tiles.values()];
  for (const t of tiles) (t.d ??= new Float32Array(TT)).fill(0);
  for (const t of tiles) {
    const { c, u, v, K, wet, d } = t;
    for (let j = 0; j < T; j++)
      for (let i = 0; i < T; i++) {
        const k = i + T * j;
        if (!wet[k]) continue;
        const ck = c[k];
        // the +x face and the +z face (each face once)
        for (let a = 0; a < 2; a++) {
          const di = a === 0 ? 1 : 0, dj = a === 0 ? 0 : 1;
          const inside = a === 0 ? i + 1 < T : j + 1 < T;
          let nt = t, nk = k + (a === 0 ? 1 : T);
          if (!inside) {
            const N = across(w, B, t, i, j, di, dj, ck > BLOOD.cMin * 0.25);
            if (!N) continue;
            [nt, nk] = N;
            if (!nt.d) nt.d = new Float32Array(TT);
            if (!tiles.includes(nt)) {
              nt.d.fill(0);
              tiles.push(nt);
            }
          }
          if (!nt.wet[nk]) continue;
          const cn = nt.c[nk];
          if (!ck && !cn) continue;
          const uf = a === 0 ? 0.5 * (u[k] + nt.u[nk]) : 0.5 * (v[k] + nt.v[nk]);
          const Kf = 0.5 * (K[k] + nt.K[nk]);
          // what crosses the face this sub-step (l/m² of the cell's): carried, and spread
          const f = r * uf * (uf > 0 ? ck : cn) - q * Kf * (cn - ck);
          d[k] -= f;
          nt.d[nk] += f;
        }
      }
  }
  for (const t of tiles) {
    const { c, d } = t;
    for (let k = 0; k < TT; k++) {
      const x = c[k] + d[k];
      c[k] = x > 0 ? x : 0;
    }
  }
}
