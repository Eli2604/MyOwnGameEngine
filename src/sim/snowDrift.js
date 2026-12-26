import { windShelter } from './windShelter.js';
import { carWinter, groundSnowNear } from './carWinter.js';
import { windHeading } from './wind.js';
import { airAt } from './airAt.js';
import { vortexSpots } from './wingVortexAir.js';
import WASH from '../files/rules/wingWash.json' with { type: 'json' };

/**
 * Snow blown by the wind (as sim/sand.js blows sand). Over the snow field (sim/snow.js: its cells,
 * ~0.12–0.2 m), once a second:
 *
 *  - what can move: loose, dry, cold snow. The threshold friction speed (Li & Pomeroy 1997) is
 *    ~0.15 m/s for fresh powder (~4 m/s at 2 m), rising as it settles and bonds (~0.5 m/s, settled
 *    at 350 kg/m³); a crust, wind slab or trodden snow (≥ 400 kg/m³) does not move; nor does wet
 *    snow (its surface at 0 °C in air over +1.5 °C). The surface is colder than the air after a
 *    clear night (it radiates to the sky: ~3 K under a clear one), so on a frosty dawn with the
 *    air just above freezing the powder still blows;
 *  - the wind at the surface: the weather's at 2 m, with its gusts (sim/weather.js), slowed in the
 *    lee of what stands upwind (sim/windShelter.js: a wall, a car, a fence, a tree, the crest of a
 *    drift) and sped up over what rises into it (a ridge, a windward slope: scoured);
 *    u* = κ U / ln(2 / z0), z0 ≈ 0.2 mm over snow;
 *  - the saltation flux (Pomeroy & Gray 1990) q = 0.68 (ρ / (u* g)) u*t (u*² − u*t²) (kg per metre
 *    across the wind per second), carried downwind cell to cell (upwind scheme, mass kept): where the
 *    wind slackens (a lee) it drops more than it lifts, a drift; where it speeds up it scours;
 *  - against what stands higher than the snow by more than ~0.35 m (a wall, a car's side) it stops
 *    and piles up in front till it reaches over; off an edge (a drop of more than half a metre) part
 *    of it stays on the lip: a cornice;
 *  - a parked car catches some of what is blown at it (sim/carWinter.js: its roof, bonnet, boot);
 *    a car driving packs the snow under its wheels (tracks that no longer blow);
 *  - under a wash (a flyer's wing beats, a rotor's: sim/shake.js) the snow goes where the air there blows,
 *    not the weather's way (washDrift: the air read from the grid, sim/airAt.js, the wings' push written into
 *    it by sim/wingAir.js): scoured from under it, banked in a ring round it; even in a calm (FEAT-364).
 *
 * S.drift: { q (kg/m/s per cell), ux, uz (the wind's way), U (m/s at 2 m), moving (cells moving),
 * active (Int32Array of the cells moving: render/snowDrift.js draws the blowing snow over them),
 * expo (per cell: 1 in the open, > 1 on a crest), version }.
 *
 *   stepSnowDrift(sim, dt, D)   (sim/simulation.js, after sim/snow.js)
 *   snowThreshold(rho, Ts)      the threshold friction speed (m/s; Infinity: it does not move)
 *   snowFlux(uStar, ut)         the saltation flux (kg/m/s)
 */
export const DRIFT = {
  hz: 1, // updates a second
  kappa: 0.4,
  z0: 2e-4, // m: the snow's roughness length
  rhoAir: 1.29,
  g: 9.81,
  crust: 400, // kg/m³ from which it does not move
  laid: 300, // kg/m³ of what the wind lays down (wind-packed)
  block: 0.35, // m a thing stands over the snow to stop it
  lip: 0.5, // m a drop off an edge for a cornice
  cornice: 0.35, // share of what goes over an edge that stays on its lip
  catchCar: 0.3, // share of what is blown at a parked car that lies on it
  carMax: 0.06, // m the wind lays on a car's roof, bonnet and boot at most (it scours them: what it blows on lies in its lee, not a 40 cm slab on the roof)
  over: 0.5, // share of what is blown at a wall that goes over it (in the air) into its lee
  relax: 1.5, // m over which what is carried comes to what the wind there can carry
  bare: 0.6, // what the wind carries over bare ground (a road) for what it carries over snow
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// (U10^3.8 by the friction speed, tabled: u* 0..3 m/s)
const POW_N = 4096, POW_MAX = 3;
const POW_K = (POW_N - 1) / POW_MAX;
const POW_T = (() => {
  const L10 = Math.log(10 / DRIFT.z0) / DRIFT.kappa;
  const t = new Float64Array(POW_N);
  for (let i = 0; i < POW_N; i++) t[i] = Math.pow((i / POW_K) * L10, 3.8);
  return t;
})();
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The threshold friction speed (m/s) of snow of density rho (kg/m³) whose surface is at Ts °C. */
export function snowThreshold(rho, Ts) {
  if (rho >= DRIFT.crust || Ts >= 0.5) return Infinity;
  const bond = 0.15 + 0.35 * clamp((rho - 100) / 250, 0, 1);
  // (near 0 °C the grains stick: damp)
  return bond + 0.6 * smooth((Ts + 2) / 2.5);
}

/** The friction speed (m/s) of a wind U (m/s) z m up over snow. */
export const snowFriction = (U, z = 2) => (DRIFT.kappa * Math.max(0, U)) / Math.log(z / DRIFT.z0);

/**
 * The snow carried (kg/m/s) at a friction speed uStar over a threshold ut: the saltation (Pomeroy &
 * Gray) and, in a strong wind, what is lifted into suspension, which grows with about the fourth
 * power of the wind (Tabler 1991: Q = U10^3.8 / 233 847 for the whole of it, U10 the wind 10 m up):
 * the larger of the two.
 */
export function snowFlux(uStar, ut) {
  if (!(uStar > ut)) return 0;
  const salt = ((0.68 * DRIFT.rhoAir) / (uStar * DRIFT.g)) * ut * (uStar * uStar - ut * ut);
  const L10 = Math.log(10 / DRIFT.z0) / DRIFT.kappa;
  const tab = ((uStar * L10) ** 3.8 - (ut * L10) ** 3.8) / 233847;
  return Math.max(salt, tab);
}

/** The snow's surface temperature (°C): the air's, colder by what it radiates to a clear sky. */
export const snowSurfaceT = (Ta, clear = 0.5) => Math.min(Ta, Ta - 3 * clamp(clear, 0, 1));

function driftOf(S) {
  if (S.drift && S.drift.q.length === S.depth.length) return S.drift;
  return (S.drift = { q: new Float32Array(S.depth.length), expo: new Float32Array(S.depth.length).fill(1), active: new Int32Array(0), moving: 0, ux: 1, uz: 0, U: 0, acc: 0, version: 0 });
}

/** One step (dt s): every second, the snow lifted, carried and laid down. */
export function stepSnowDrift(sim, dt, D = {}) {
  const w = sim.world;
  const S = w.snow;
  if (!S || w.indoor || w.dark || w.vacuum) return;
  const F = driftOf(S);
  F.acc += dt;
  // (a big field, over ~600 000 cells: less often, its steps longer: the sweep ~5 ms a time on a laptop)
  const every = Math.max(1 / DRIFT.hz, S.depth.length / 6e5);
  if (F.acc < every) return;
  const t = Math.min(F.acc, 3 * every) * Math.max(1, sim.weather?.snowSpeed ?? 1);
  F.acc = 0;
  const W = sim.weather ?? {};
  const U = Math.max(0, W.windSpeed ?? 0);
  const [ux, uz] = windHeading(W);
  F.U = U;
  F.ux = ux;
  F.uz = uz;
  const Ts = snowSurfaceT(W.ambient ?? 0, D.clear ?? 0.5);
  // (under a wash: the snow blown the way its air goes, read from the grid: FEAT-364)
  const washed = washDrift(sim, t, Ts);
  // (nothing can lift even fresh powder: the field left as it is)
  const uMax = snowFriction(U * 1.6);
  if (uMax <= snowThreshold(100, Ts)) {
    if (F.moving || washed.length) {
      F.q.fill(0);
      for (let i = 0; i < washed.length; i += 2) F.q[washed[i]] = washed[i + 1];
      F.active = Int32Array.from(washed.filter((_, i) => !(i & 1)));
      F.moving = F.active.length;
      F.version++;
      S.version++;
    }
    // (the snow under the cars' wheels is packed by each wheel's own stamp: sim/groundContact.js, sim/groundMarks.js stampMark)
    return;
  }
  const { depth, rho, base, cover, sx, sh, k } = S;
  const { nx, nz } = w;
  const shelter = windShelter(w, ux, uz);
  const Y = w._shelter.Y; // (the columns' tops: what stands, cars too)
  const q = F.q, expo = F.expo;
  const A = sh * sh;
  // (the sweep goes over the voxel columns, the snow field's cell in each one's middle standing for
  // its k × k: what it lays down or takes up spread over them; a quarter of the work of every cell)
  const cw = sh * k;
  const off = k >> 1;
  const rep = (cx, cz) => cx * k + off + sx * (cz * k + off);
  const addMass = (j, m) => {
    const r = rho[j];
    const m0 = depth[j] * r * A;
    const nm = m0 + m;
    if (nm <= 1e-9) {
      depth[j] = 0;
      return;
    }
    // (what is laid down is wind-packed snow: the layer's density towards it)
    const r2 = m > 0 ? (m0 * r + m * DRIFT.laid) / nm : r;
    rho[j] = r2;
    depth[j] = nm / (r2 * A);
  };
  // (what a column lays down (m > 0) or gives up (m < 0), over its cells that hold snow)
  const addCol = (cx, cz, m) => {
    const j0 = cx * k + sx * cz * k;
    let n = 0;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) if (cover[j0 + b + sx * a]) n++;
    if (!n) return;
    const mm = m / n;
    for (let a = 0; a < k; a++)
      for (let b = 0; b < k; b++) {
        const j = j0 + b + sx * a;
        if (cover[j]) addMass(j, mm);
      }
  };
  const colMass = (cx, cz) => {
    const j0 = cx * k + sx * cz * k;
    let m = 0;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) m += depth[j0 + b + sx * a] * rho[j0 + b + sx * a];
    return m * A;
  };
  // the speed-up over what rises into the wind: the snow's surface here over that 2 m upwind
  const up = Math.max(1, Math.round(2 / cw));
  const ox = -Math.round(ux * up), oz = -Math.round(uz * up);
  // carried downwind in one sweep from the upwind edge: the snow in the air over a column (kg a
  // step through its face, a column wide) relaxes towards what the wind there can carry over a few
  // metres (it does not stop dead behind a wall: it settles out over its lee); what it takes up
  // comes from the column's own loose snow, what it lets go of lies there. Into the next column
  // along x and along z by the wind's share each way
  const ax = Math.abs(ux), az = Math.abs(uz);
  const fx = ax / (ax + az);
  const sxg = ux >= 0 ? 1 : -1, szg = uz >= 0 ? 1 : -1;
  const relax = Math.exp(-cw / DRIFT.relax);
  const N = nx * nz;
  if (!F.inX || F.inX.length !== N) (F.inX = new Float32Array(N)), (F.inZ = new Float32Array(N));
  const IX = F.inX, IZ = F.inZ;
  IX.fill(0);
  IZ.fill(0);
  const carHits = new Map();
  const hopMax = Math.ceil(4 / cw);
  const utBare = snowThreshold(DRIFT.laid, Ts);
  const surf = (j) => base[j] + depth[j];
  // (the next column along (dx, dz) from (x, z) when it is not plain going: a wall, a car, an edge)
  const pass = (x, z, dx, dz, m, toX) => {
    if (m <= 1e-12) return;
    const X = x + dx, Z = z + dz;
    if (X < 0 || Z < 0 || X >= nx || Z >= nz) return; // (off the world's edge: gone)
    const j = rep(x, z), i = rep(X, Z);
    const ci = X + nx * Z;
    const sTop = surf(j);
    if (Y[ci] - sTop > DRIFT.block && (!cover[i] || Y[ci] - surf(i) > DRIFT.block)) {
      // what stands over the snow (a wall, a car's side): a share in the air goes over it and comes
      // down in its lee (the first column past it it can lie on, within a few metres); a parked car
      // catches some on its roof; the rest piles up in front of it
      const car = carOver(w, ci);
      let left = m;
      if (car) {
        const caught = m * DRIFT.catchCar;
        carHits.set(car, (carHits.get(car) ?? 0) + caught);
        left -= caught;
      }
      const over = m * DRIFT.over;
      for (let s = 2; s <= hopMax; s++) {
        const X2 = x + dx * s, Z2 = z + dz * s;
        if (X2 < 0 || Z2 < 0 || X2 >= nx || Z2 >= nz) {
          left -= over;
          break;
        }
        const o = rep(X2, Z2);
        if (cover[o] && Y[X2 + nx * Z2] - surf(o) <= DRIFT.block) {
          (toX ? IX : IZ)[X2 + nx * Z2] += over;
          left -= over;
          break;
        }
      }
      if (left > 0) addCol(x, z, left);
      return;
    }
    if (!cover[i]) return; // (into water, onto what holds none: gone)
    // off an edge: a share stays on its lip (a cornice)
    if (sTop - surf(i) > DRIFT.lip) {
      addCol(x, z, m * DRIFT.cornice);
      m *= 1 - DRIFT.cornice;
    }
    (toX ? IX : IZ)[ci] += m;
  };
  const warm = 0.6 * smooth((Ts + 2) / 2.5);
  const wet = Ts >= 0.5;
  const kU = (DRIFT.kappa * U) / Math.log(2 / DRIFT.z0);
  const L10 = Math.log(10 / DRIFT.z0) / DRIFT.kappa;
  const salt0 = (0.68 * DRIFT.rhoAir) / DRIFT.g;
  const tcw = t * cw;
  let utLast = -1, utPow = 0;
  const act = F.act && F.act.length === N ? F.act : (F.act = new Int32Array(N));
  let na = 0;
  const block = DRIFT.block, lip = DRIFT.lip;
  for (let zz = 0; zz < nz; zz++) {
    const z = szg > 0 ? zz : nz - 1 - zz;
    const Z = z + oz;
    const zIn = Z >= 0 && Z < nz;
    for (let xx = 0; xx < nx; xx++) {
      const x = sxg > 0 ? xx : nx - 1 - xx;
      const c = x + nx * z;
      const j = rep(x, z);
      const mIn = IX[c] + IZ[c];
      q[j] = 0;
      if (!cover[j]) continue; // (what reached it went: water, the void)
      // what the wind here can carry (kg a step through the column): over its own snow, or over bare
      // ground (a road: the grains lose their bed, less)
      const dj = depth[j];
      const bare = dj < 0.003;
      if (bare && mIn <= 1e-12) continue;
      const r = rho[j];
      const ut = wet ? Infinity : bare ? utBare : r >= DRIFT.crust ? Infinity : 0.15 + 0.35 * (r <= 100 ? 0 : r >= 350 ? 1 : (r - 100) / 250) + warm;
      let cap = 0;
      if (ut !== Infinity) {
        const X = x + ox;
        let e = 1;
        if (zIn && X >= 0 && X < nx) {
          const u = rep(X, Z);
          if (cover[u]) e = 1 + clamp((0.75 * (base[j] + dj - base[u] - depth[u])) / 2, -0.3, 0.6);
        }
        expo[j] = e;
        const us = kU * shelter[c] * e;
        if (us > ut) {
          if (ut !== utLast) {
            utLast = ut;
            utPow = Math.exp(3.8 * Math.log(ut * L10));
          }
          // ((u* L10)^3.8 from a table: a pow a column was most of the sweep)
          const fi = us * POW_K;
          const i0 = fi < POW_N - 1 ? fi | 0 : POW_N - 2;
          const pw = POW_T[i0] + (POW_T[i0 + 1] - POW_T[i0]) * (fi - i0);
          const tab = (pw - utPow) / 233847;
          const salt = (salt0 / us) * ut * (us * us - ut * ut);
          cap = (tab > salt ? tab : salt) * tcw * (bare ? DRIFT.bare : 1);
        }
      }
      if (mIn <= 1e-12 && cap <= 0) continue;
      let mOut = cap + (mIn - cap) * relax;
      if (mOut > mIn) {
        // (taken up: from its own loose snow, no more than half of it a step)
        const own = bare || ut === Infinity ? 0 : colMass(x, z) * 0.5;
        mOut = mIn + Math.min(mOut - mIn, own);
      }
      if (mOut !== mIn) addCol(x, z, mIn - mOut);
      if (mOut <= 1e-9) continue;
      const qj = mOut / tcw;
      q[j] = qj;
      if (qj > 1e-4) act[na++] = j;
      // on to the next column along x and along z: the usual case here, the rest in pass
      const sTop = base[j] + depth[j];
      const mx = mOut * fx, mz = mOut - mx;
      const X1 = x + sxg;
      if (X1 >= 0 && X1 < nx) {
        const i = rep(X1, z);
        if (cover[i] && Y[c + sxg] - sTop <= block && sTop - base[i] - depth[i] <= lip) IX[c + sxg] += mx;
        else pass(x, z, sxg, 0, mx, true);
      }
      const Z1 = z + szg;
      if (Z1 >= 0 && Z1 < nz) {
        const i = rep(x, Z1);
        if (cover[i] && Y[c + szg * nx] - sTop <= block && sTop - base[i] - depth[i] <= lip) IZ[c + szg * nx] += mz;
        else pass(x, z, 0, szg, mz, false);
      }
    }
  }
  // (what the washes carry: its cells drawn blowing too)
  for (let i = 0; i < washed.length; i += 2) {
    if (!(q[washed[i]] > 1e-4)) act[na++] = washed[i];
    q[washed[i]] = Math.max(q[washed[i]], washed[i + 1]);
  }
  const active = act.subarray(0, na);
  F.moving = active.length;
  F.active = Int32Array.from(active);
  // a parked car: what was blown at it lies on its roof, bonnet and boot (spread over ~6 m²)
  for (const [c, m] of carHits) {
    const Wn = carWinter(c, { Tamb: W.ambient ?? 0, snowCover: W.snowCover ?? 0, groundSnow: c.winter ? 0 : groundSnowNear(w, c) });
    const area = (c.spec?.L ?? 4.2) * (c.spec?.W ?? 1.8) * 0.75;
    const dd = m / (DRIFT.laid * area);
    for (const id of ['roof', 'bonnet', 'boot']) {
      const S0 = Wn.surf[id];
      // (topped up to carMax, never more by the wind; snow that fell there may lie deeper)
      if (S0.d < DRIFT.carMax) S0.d = Math.min(DRIFT.carMax, S0.d + dd * (id === 'roof' ? 0.9 : 1.1));
    }
  }
  S.version++;
  F.version++;
}

/**
 * The snow a wash blows (t s of it; Ts the snow's surface °C): round each rotor's or flyer's wash over the snow
 * (sim/shake.js's sources) the air read over each voxel column (sim/airAt.js: the grid's wind, the wings' push
 * written in it: sim/wingAir.js), and where its friction speed passes the snow's threshold the flux it carries
 * taken off the column (at most half its snow) and laid where the air along its way no longer can carry it
 * (marched a column at a time, at most WASH.snow.hop m): scoured under the wash, a ring banked round it.
 * Returns [cell, q (kg/m/s), …] of the snow cells it moved (each column's representative).
 */
export function washDrift(sim, t, Ts) {
  const w = sim.world;
  const S = w.snow;
  // (the washes of the field, and the footprints of the flyers' trailing vortices near the ground: sim/wingVortex.js)
  const spots = w.vortex?.segs.length ? vortexSpots(w) : null;
  const src = spots?.length ? [...(w.shake?.src ?? []), ...spots] : w.shake?.src;
  const out = [];
  if (!S?.depth || !src?.length || !(t > 0) || Ts >= 0.5) return out;
  const R = WASH.snow;
  const { depth, rho, base, cover, sx, sh, k } = S;
  const { nx, nz, h } = w;
  const cw = sh * k, off = k >> 1, A = sh * sh;
  const rep = (cx, cz) => cx * k + off + sx * (cz * k + off);
  const colMass = (cx, cz) => {
    const j0 = cx * k + sx * cz * k;
    let m = 0;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) m += depth[j0 + b + sx * a] * rho[j0 + b + sx * a];
    return m * A;
  };
  // (what a column lays down (m > 0) or gives up (m < 0), over its cells that hold snow; laid: wind-packed)
  const addCol = (cx, cz, m) => {
    const j0 = cx * k + sx * cz * k;
    let n = 0;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) if (cover[j0 + b + sx * a]) n++;
    if (!n) return;
    const mm = m / n;
    for (let a = 0; a < k; a++)
      for (let b = 0; b < k; b++) {
        const j = j0 + b + sx * a;
        if (!cover[j]) continue;
        const r = rho[j], m0 = depth[j] * r * A, nm = m0 + mm;
        if (nm <= 1e-9) {
          depth[j] = 0;
          continue;
        }
        const r2 = mm > 0 ? (m0 * r + mm * DRIFT.laid) / nm : r;
        rho[j] = r2;
        depth[j] = nm / (r2 * A);
      }
  };
  const air = {};
  const P = [0, 0, 0];
  const lnz = Math.log(R.z / DRIFT.z0);
  // the air over column (cx, cz): its friction speed (m/s) and its way, into U (null: no snow there)
  const U = [0, 0, 0];
  const read = (cx, cz) => {
    const j = rep(cx, cz);
    if (!cover[j]) return null;
    P[0] = (cx + 0.5) * h;
    P[1] = base[j] + depth[j] + R.z;
    P[2] = (cz + 0.5) * h;
    airAt(w, P, air);
    const u = Math.hypot(air.vx, air.vz);
    U[0] = (DRIFT.kappa * u) / lnz;
    U[1] = u > 1e-6 ? air.vx / u : 0;
    U[2] = u > 1e-6 ? air.vz / u : 0;
    return U;
  };
  const utOf = (j) => (depth[j] < 0.003 ? Infinity : snowThreshold(rho[j], Ts));
  const hopN = Math.max(1, Math.ceil(R.hop / cw));
  const utLaid = snowThreshold(DRIFT.laid, Ts);
  const seen = new Set();
  for (const s of src) {
    const Aw = s.air;
    if (!Aw || (Aw.type !== 'rotor' && Aw.type !== 'wing' && Aw.type !== 'vortex') || !(Aw.R > 0)) continue;
    const reach = Math.min(5 * Aw.R, R.reach);
    const x0 = Math.max(0, Math.floor((s.p[0] - reach) / cw)), x1 = Math.min(nx - 1, Math.floor((s.p[0] + reach) / cw));
    const z0 = Math.max(0, Math.floor((s.p[2] - reach) / cw)), z1 = Math.min(nz - 1, Math.floor((s.p[2] + reach) / cw));
    const n = (x1 - x0 + 1) * (z1 - z0 + 1);
    if (n <= 0) continue;
    const st = Math.max(1, Math.ceil(Math.sqrt(n / R.maxCols)));
    for (let cz = z0; cz <= z1; cz += st)
      for (let cx = x0; cx <= x1; cx += st) {
        if (Math.hypot((cx + 0.5) * cw - s.p[0], (cz + 0.5) * cw - s.p[2]) > reach) continue;
        const key = cx + nx * cz;
        if (seen.has(key)) continue;
        seen.add(key);
        const j = rep(cx, cz);
        if (!cover[j]) continue;
        const ut = utOf(j);
        if (ut === Infinity) continue;
        const u = read(cx, cz);
        if (!u || !(u[0] > ut)) continue;
        const ux = u[1], uz = u[2];
        const m = Math.min(snowFlux(u[0], ut) * t * cw * st, colMass(cx, cz) * 0.5);
        if (!(m > 1e-9)) continue;
        // where it lands: along the air, the first column where the air no longer carries it (or the last it can lie on)
        let lx = cx, lz = cz;
        for (let i = 1; i <= hopN; i++) {
          const X = Math.round(cx + ux * i), Z = Math.round(cz + uz * i);
          if (X < 0 || Z < 0 || X >= nx || Z >= nz) break;
          if (X === lx && Z === lz) continue;
          const r2 = read(X, Z);
          if (!r2) break;
          lx = X;
          lz = Z;
          // (bare ground or a crust: it lies there once the air is under what lifts laid snow)
          if (!(r2[0] > Math.min(utOf(rep(X, Z)), utLaid))) break;
        }
        if (lx === cx && lz === cz) continue;
        addCol(cx, cz, -m);
        addCol(lx, lz, m);
        out.push(j, m / (t * cw * st));
      }
  }
  return out;
}

/** The car standing in voxel column ci (its footprint), parked (not driving), or null. */
function carOver(w, ci) {
  const cars = w.cars;
  if (!cars?.length) return null;
  const x = ((ci % w.nx) + 0.5) * w.h, z = (Math.floor(ci / w.nx) + 0.5) * w.h;
  for (const c of cars) {
    if (c.bk || c.td || Math.hypot(c.vx ?? 0, c.vz ?? 0) > 1) continue;
    const L = (c.spec?.L ?? 4.2) / 2 + 0.2, Wd = (c.spec?.W ?? 1.8) / 2 + 0.2;
    const dx = x - c.x, dz = z - c.z;
    const cs = Math.cos(c.yaw ?? 0), sn = Math.sin(c.yaw ?? 0);
    // (the car's frame: x forward along its yaw, z across)
    const fx = dx * cs - dz * sn, fz = dx * sn + dz * cs;
    if (Math.abs(fx) <= L && Math.abs(fz) <= Wd) return c;
  }
  return null;
}
