import { MAT } from './materials.js';
import { F_LIQUID } from './world.js';
import { airAt } from './airAt.js';
import { gravityAt } from './gravity.js';
import { windHeading } from './wind.js';

const GS = [0, 0, 0];

/**
 * Wind-blown sand (PLAN3 AB). Per column of the world whose top is sand (beachSand: a beach, an
 * island's shore, a terrain's sandy area; the white, black and desert sands of PLAN3 CW, each its
 * grain: SANDS), once a second:
 *
 *  - wet or dry: the strand by the sea (its top within ~0.3 m of the sea's level, or a column
 *    beside standing water) is always wet; rain soaks the rest (where it reaches: the puddles'
 *    field, sim/rainPuddles.js), and it dries again over half an hour to an hour (faster in sun and
 *    wind). Wet sand does not move: the water's films bind the grains;
 *  - the wind at the surface: the weather's wind (at 2 m) or the air's where it is stirred (a
 *    helicopter's downwash, a flyer's wing beats, a fire's draught: sim/airAt.js), slowed in the lee of what stands
 *    upwind (a wall, a crate, a log, a dune's crest, marram: a wake some ten heights long). The
 *    friction speed from the log profile, u* = κ u / ln(z / z0), z0 ≈ 0.1 mm over sand;
 *  - Bagnold's threshold for dry sand of d ≈ 0.25 mm, u*t = A √((ρs − ρ) g d / ρ) ≈ 0.23 m/s
 *    (≈ 5.7 m/s at 2 m): under it nothing moves; damp sand needs more, wet none;
 *  - above it the mass flux, Lettau and Lettau's q = C (ρ / g) u*² (u* − u*t) (kg per metre across
 *    the wind per second), carried downwind column to column: it stops against what stands higher
 *    than a step of the dune (it piles up in front), and where the wind slackens behind a thing it
 *    drops more than it lifts: the sand drifts up in its lee. The drift (m over the column's top)
 *    grows a voxel of sand once it is a voxel deep; where the wind scours, a voxel of sand goes.
 *
 * w.sand: { cols (the sand columns), top (per column the voxel index of its top), y (its top's
 * height, m), sand (1: a sand column), strand (1: always wet), moist (0..1), qx, qz (kg/m/s),
 * drift (m), shelter (0..1), rip (ripples, 0..1), u (the weather's wind, m/s at 2 m), dir, version }. Drawn by render/sand.js:
 * grains skimming downwind where it moves, ripples on the dry sand across the wind, the drifts.
 */
export const SAND = {
  d: 2.5e-4, // m: fine beach sand
  rhoS: 2650, // kg/m³: quartz
  rhoAir: 1.225,
  g: 9.81,
  A: 0.1, // Bagnold's threshold coefficient (fluid threshold)
  C: 6.7, // Lettau–Lettau's coefficient (d = 0.25 mm: C = 6.7 √(d / 0.25 mm))
  kappa: 0.4,
  z0: 1e-4, // m: the sand's roughness length
  bulk: 1600, // kg/m³ of sand lying (with its pores)
  strand: 0.3, // m over the sea: the sea washes it
  wetStop: 0.1, // moisture over which it does not move
  dryS: 2400, // s to dry (sunny, a breeze: less)
  lee: 10, // heights a thing shelters downwind
  reach: 6, // m: how far upwind a column looks for shelter
  hz: 1, // updates a second
};

/**
 * The sands that blow (PLAN3 CW: the Terrain editor's grounds), each its grain: d (m) and its
 * grains' density (kg/m³), and the colour a drift of it is laid in. Bagnold's threshold goes with
 * √((ρs − ρ) d): the desert's fine rounded grains lift at the least wind, the heavy basalt grains
 * of a black beach need the most.
 */
export const SANDS = {
  beachSand: { d: 2.5e-4, rhoS: 2650, color: [0.84, 0.77, 0.58] },
  whiteSand: { d: 3.5e-4, rhoS: 2000, color: [0.94, 0.91, 0.83] }, // (coral and shell: coarse but light)
  blackSand: { d: 4e-4, rhoS: 2950, color: [0.14, 0.13, 0.13] }, // (basalt)
  desertSand: { d: 1.8e-4, rhoS: 2650, color: [0.86, 0.66, 0.42] },
};
const SAND_NAMES = Object.keys(SANDS);
/** Per material id: 1 + its index in SANDS (0: not a sand that blows). */
const SAND_KIND = new Uint8Array(256);
SAND_NAMES.forEach((n, k) => MAT[n] !== undefined && (SAND_KIND[MAT[n]] = k + 1));
/** The washes pushing the air along the ground now (sim/shake.js: a rotor's, a flyer's): [x, z, reach²] each, or null. */
function washesOf(w) {
  const src = w.shake?.src;
  if (!src?.length) return null;
  const out = [];
  for (const s of src) {
    const A = s.air;
    if (!A || (A.type !== 'rotor' && A.type !== 'wing') || !(A.vi * A.kH > 0.5)) continue;
    const r = 7 * A.R;
    out.push(s.p[0], s.p[2], r * r);
  }
  return out.length ? out : null;
}
const underWash = (L, x, z) => {
  for (let i = 0; i < L.length; i += 3) if ((x - L[i]) ** 2 + (z - L[i + 1]) ** 2 < L[i + 2]) return true;
  return false;
};

/** A sand's threshold over the beach sand's (√(ρs d) against it). */
const KIND_SCALE = [1, ...SAND_NAMES.map((n) => Math.sqrt(((SANDS[n].rhoS - SAND.rhoAir) * SANDS[n].d) / ((SAND.rhoS - SAND.rhoAir) * SAND.d)))];

/** Bagnold's threshold friction speed (m/s) of dry sand; damp sand needs more (none moves wet). kind: a SANDS name (the beach's by default). */
export function sandThreshold(moist = 0, g = SAND.g, kind = 'beachSand') {
  const { A, rhoS, rhoAir, d } = SAND;
  const K = SANDS[kind] ? Math.sqrt(((SANDS[kind].rhoS - rhoAir) * SANDS[kind].d) / ((rhoS - rhoAir) * d)) : 1;
  return A * Math.sqrt(((rhoS - rhoAir) / rhoAir) * g * d) * K * (1 + 6 * Math.max(0, moist));
}

/** The friction speed (m/s) of a wind u (m/s) measured z metres up (the log profile over sand). */
export const frictionSpeed = (u, z = 2) => (SAND.kappa * Math.max(0, u)) / Math.log(z / SAND.z0);

/** The wind (m/s at z m) that just lifts dry sand. */
export const thresholdWind = (z = 2) => (sandThreshold(0) * Math.log(z / SAND.z0)) / SAND.kappa;

/** The sand's mass flux (kg/m/s) at a friction speed u* (Lettau–Lettau); 0 under the threshold or wet. */
export function sandFlux(uStar, moist = 0, g = SAND.g, scale = 1) {
  if (moist >= SAND.wetStop) return 0;
  // (g: the pull there, a gravity zone's: sim/gravity.js; lighter, the grains lift at less wind and fly further)
  const gg = Math.max(0.3, g);
  // (scale: the sand's own threshold over the beach's, KIND_SCALE)
  const ut = sandThreshold(moist, gg) * scale;
  if (!(uStar > ut)) return 0;
  return ((SAND.C * SAND.rhoAir) / gg) * uStar * uStar * (uStar - ut);
}

/** The world's sand columns: found once (the whole world), then kept up near them (things moving, the sand's own drifts). */
function layout(w, F) {
  const { nx, ny, nz, mat, flags, colTop } = w;
  const full = !F.bbox;
  const [i0, k0, i1, k1] = full ? [0, 0, nx - 1, nz - 1] : F.bbox;
  const level = w.sea && !w.vacuum ? w.sea.level : -Infinity;
  const water = MAT.water;
  let changed = full;
  for (let cz = k0; cz <= k1; cz++)
    for (let cx = i0; cx <= i1; cx++) {
      const c = cx + nx * cz;
      let top = -1;
      // (from the world's own column tops, sim/world.js, when it keeps them)
      for (let y = colTop && colTop[c] >= 0 && colTop[c] < ny ? colTop[c] : ny - 1; y >= 0; y--) {
        const i = cx + nx * (y + ny * cz);
        if (mat[i]) {
          top = i;
          break;
        }
      }
      // (as it was: nothing to do; the usual case, a car or a door moving elsewhere)
      if (!full && top === F.top[c] && (top < 0 || SAND_KIND[mat[top]] === F.sand[c] || F.y[c] < level - 0.05)) continue;
      changed = true;
      F.top[c] = top;
      if (top < 0) {
        F.y[c] = 0;
        F.sand[c] = 0;
        F.liquid[c] = 0;
        continue;
      }
      const y = Math.floor(top / nx) % ny;
      F.y[c] = (y + 1) * w.h;
      F.liquid[c] = flags[top] & F_LIQUID || mat[top] === water ? 1 : 0;
      // (under the sea: the sea floor, not a beach)
      // (1 + which sand: SANDS)
      F.sand[c] = F.y[c] >= level - 0.05 ? SAND_KIND[mat[top]] : 0;
    }
  F.seenGeom = w.geomVersion;
  F.laidT = w.time ?? 0;
  if (!changed) return;
  // the strand: by the sea's level, or beside standing water
  const cols = [];
  let bx0 = nx, bz0 = nz, bx1 = -1, bz1 = -1;
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      const c = cx + nx * cz;
      if (!F.sand[c]) continue;
      cols.push(c);
      let wet = F.y[c] <= level + SAND.strand;
      if (!wet) wet = (cx > 0 && F.liquid[c - 1]) || (cx < nx - 1 && F.liquid[c + 1]) || (cz > 0 && F.liquid[c - nx]) || (cz < nz - 1 && F.liquid[c + nx]);
      F.strand[c] = wet ? 1 : 0;
      if (wet) F.moist[c] = 1;
      if (cx < bx0) bx0 = cx;
      if (cx > bx1) bx1 = cx;
      if (cz < bz0) bz0 = cz;
      if (cz > bz1) bz1 = cz;
    }
  F.cols = Int32Array.from(cols);
  if (full && cols.length) {
    // (what stands within reach of the sand shelters it: kept up from now on round it only)
    const m = Math.ceil((SAND.reach + 2) / w.h);
    F.bbox = [Math.max(0, bx0 - m), Math.max(0, bz0 - m), Math.min(nx - 1, bx1 + m), Math.min(nz - 1, bz1 + m)];
  }
  F.shelterKey = '';
}

function sandOf(w) {
  if (w.sand) return w.sand;
  const n = w.nx * w.nz;
  const F = (w.sand = {
    top: new Int32Array(n).fill(-1),
    y: new Float32Array(n),
    sand: new Uint8Array(n),
    liquid: new Uint8Array(n),
    strand: new Uint8Array(n),
    moist: new Float32Array(n),
    qx: new Float32Array(n),
    qz: new Float32Array(n),
    q: new Float32Array(n),
    drift: new Float32Array(n),
    rip: new Float32Array(n).fill(0.6), // the ripples (0..1): made by the wind, smoothed by the rain
    ripDir: [1, 0], // the wind that made them
    shelter: new Float32Array(n).fill(1),
    shelterKey: '',
    cols: new Int32Array(0),
    bbox: null,
    acc: 1, // (the first step lays it out and steps at once)
    u: 0,
    dir: [1, 0],
    moving: 0,
    version: 0,
  });
  layout(w, F);
  if (!F.cols.length) F.none = true;
  return F;
}

const air = {};
/** The shelter of column c (0..1: the wind's share there) from what stands upwind of it. */
function shelterAt(w, F, c, ux, uz) {
  const { nx, nz, h } = w;
  const cx = c % nx, cz = (c / nx) | 0;
  const y0 = F.y[c];
  let f = 1;
  const steps = Math.ceil(SAND.reach / h);
  for (let k = 1; k <= steps; k++) {
    const d = k * h;
    const jx = Math.floor(cx + 0.5 - ux * k), jz = Math.floor(cz + 0.5 - uz * k);
    if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) break;
    const H = F.y[jx + nx * jz] - y0;
    if (H < 0.2) continue;
    const t = Math.min(1, d / (SAND.lee * H));
    const s = 0.15 + 0.85 * t * t * (3 - 2 * t);
    if (s < f) f = s;
  }
  return f;
}

/** Every step: the sand's wetness, the wind on it, the grains carried (once a second). */
export function stepSand(sim, dt) {
  const w = sim.world;
  if (w.noSand || w.sand?.none) return;
  const F = sandOf(w);
  if (F.none) return;
  F.acc += dt;
  if (F.acc < 1 / SAND.hz) return;
  const t = Math.min(F.acc, 5);
  F.acc = 0;
  const W = sim.weather ?? {};
  // (the scene's shape changed near the sand: again, at most every 10 s, and only while the wind
  // could lift it: a calm leaves it till then)
  if (w.geomVersion !== F.seenGeom && (w.time ?? 0) - F.laidT >= 10 && (W.windSpeed ?? 0) >= thresholdWind(2) * 0.8) layout(w, F);
  const { nx, nz, h } = w;
  const P = w.puddles;
  // the weather's wind, 2 m up, and where it blows towards
  const U = Math.max(0, W.windSpeed ?? 0);
  const [ux, uz] = windHeading(W);
  F.u = U;
  F.dir[0] = ux;
  F.dir[1] = uz;
  const raining = (W.rain ?? 0) > 0.05;
  const dryS = (SAND.dryS / ((0.4 + 0.6 * (W.sunshine ?? 0.5)) * (1 + 0.1 * U))) * Math.max(0.5, 25 / Math.max(5, (W.ambient ?? 15) + 10));
  const { cols, moist, strand, qx, qz, q, shelter, y: Y, drift, sand } = F;
  const awake = w.airAwake && w.vx && w.anx ? w.airAwake : null;
  const lnRef = Math.log(2 / SAND.z0), ln1 = Math.log(1 / SAND.z0);
  // (the lee of things: again when the wind has turned by a few degrees, or the ground changed;
  // none of it when the weather's wind cannot lift sand: only where the air is stirred)
  const calm = U < thresholdWind(2);
  const key = `${Math.round((W.windDir ?? 0) / 4)}|${F.seenGeom}`;
  const fresh = !calm && F.shelterKey !== key;
  if (fresh) F.shelterKey = key;
  // (a rotor's or a flyer's wash, sim/shake.js: the air read there even where the air's cells sleep: FEAT-364)
  const washes = washesOf(w);
  let moving = 0;
  // (and the skin of sand blown onto what is not sand: a road, a path, a pad beside the beach: carried on
  // from there, so it does not stop at the sand's edge)
  const skin = F.skin;
  const all = skin?.size ? [...cols, ...skin] : cols;
  for (let n = 0; n < all.length; n++) {
    const c = all[n];
    // wet or dry
    let m = moist[c];
    if (strand[c]) m = 1;
    else if ((raining && (!P || P.catchRain[c] > 0)) || (P && P.depth[c] > 0.0005)) m = 1;
    else if (m > 0) m = Math.max(0, m - t / dryS);
    moist[c] = m;
    if (m >= SAND.wetStop) {
      qx[c] = qz[c] = q[c] = 0;
      if (!strand[c] && raining) F.rip[c] = Math.max(0, F.rip[c] - t / 600);
      continue;
    }
    // the wind at the surface: the weather's in the lee of what stands upwind; the air's where it
    // is stirred (its cell awake: sim/activity.js)
    let a = -1;
    if (awake) {
      const cx = c % nx, cz = (c / nx) | 0;
      a = Math.floor(((cx + 0.5) * h) / w.ah) + w.anx * (Math.floor((Y[c] + 0.5) / w.ah) + w.any * Math.floor(((cz + 0.5) * h) / w.ah));
      if (!(a >= 0 && a < awake.length && awake[a])) a = -1;
    }
    const washed = washes && underWash(washes, ((c % nx) + 0.5) * h, (((c / nx) | 0) + 0.5) * h);
    if (calm && a < 0 && !washed) {
      qx[c] = qz[c] = q[c] = 0;
      continue;
    }
    if (fresh) shelter[c] = shelterAt(w, F, c, ux, uz);
    let u = calm ? 0 : U * shelter[c], dx = ux, dz = uz;
    if (a >= 0 || washed) {
      const cx = c % nx, cz = (c / nx) | 0;
      airAt(w, [(cx + 0.5) * h, Y[c] + 1, (cz + 0.5) * h], air);
      const ua = Math.hypot(air.vx, air.vz) * (lnRef / ln1); // (1 m up → as at 2 m)
      if ((air.inside || washed) && ua > u) {
        u = ua;
        dx = air.vx / Math.hypot(air.vx, air.vz);
        dz = air.vz / Math.hypot(air.vx, air.vz);
      }
    }
    const f = sandFlux(frictionSpeed(u, 2), m, w.gravityZones ? Math.max(0, -gravityAt(w, [((c % nx) + 0.5) * h, Y[c] + 0.5, (((c / nx) | 0) + 0.5) * h], GS)[1]) : SAND.g, KIND_SCALE[F.sand[c]] ?? 1);
    q[c] = f;
    qx[c] = f * dx;
    qz[c] = f * dz;
    if (f > 0) {
      moving++;
      F.rip[c] = Math.min(1, F.rip[c] + t / 120);
    }
  }
  F.moving = moving;
  if (!moving) return;
  F.ripDir[0] = ux;
  F.ripDir[1] = uz;
  // the grains carried downwind, column to column (an upwind scheme): what leaves a column lands
  // on the next one downwind, a share of it spreading to either side (the grains' paths fan out,
  // and close in again behind a thing: its lee fills from its flanks); unless something stands
  // there higher than a dune's step (it piles up against it); over the world's edge, into water: gone
  const k = t / (SAND.bulk * h); // kg per metre of face → m of sand over the column
  const vox = h;
  const SIDE = 0.15;
  const WAKE = Math.max(2, Math.round(1.5 / h));
  const give = (c, jx, jz, dh) => {
    if (dh <= 0) return;
    // (no more to give than the drift scoured down to a voxel; off a skin on the road, what lies there)
    dh = Math.min(dh, drift[c] + (sand[c] ? vox : 0));
    if (dh <= 0) return;
    if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) {
      drift[c] -= dh;
      return;
    }
    const j = jx + nx * jz;
    if (F.top[j] < 0) {
      drift[c] -= dh;
      return;
    }
    const rise = Y[j] + Math.max(0, drift[j]) - Y[c] - Math.max(0, drift[c]);
    if (rise > (sand[j] ? vox + 0.01 : 0.2)) return; // (stopped by it: stays here)
    drift[c] -= dh;
    if (!F.liquid[j]) drift[j] += dh;
    // (on what is not sand, marram, a pad's edge, a road: a skin of sand only, carried on from there)
    if (!sand[j]) {
      if (drift[j] > h * 0.9) drift[j] = h * 0.9;
      if (drift[j] > 1e-5 && !F.liquid[j]) (F.skin ??= new Set()).add(j);
    }
  };
  for (let n = 0; n < all.length; n++) {
    const c = all[n];
    if (!q[c]) continue;
    const cx = c % nx, cz = (c / nx) | 0;
    const ax = Math.abs(qx[c]), az = Math.abs(qz[c]);
    give(c, cx + (qx[c] > 0 ? 1 : -1), cz, ax * (1 - 2 * SIDE) * k);
    give(c, cx, cz + (qz[c] > 0 ? 1 : -1), az * (1 - 2 * SIDE) * k);
    // (to the sides, across the wind's main axis; where the side is sheltered, the more of it and
    // further in: the flanking streams curl into a thing's wake and meet in its middle, its
    // shadow dune)
    const sx = ax >= az ? 0 : 1, sz = ax >= az ? 1 : 0;
    for (let sg = -1; sg <= 1; sg += 2) {
      let jx = cx + sg * sx, jz = cz + sg * sz;
      let j = jx >= 0 && jz >= 0 && jx < nx && jz < nz ? jx + nx * jz : -1;
      let pull = 0;
      if (j >= 0 && sand[j] && shelter[j] < shelter[c] - 0.05) {
        // (in across the sheltered strip to its middle)
        let run = 1;
        for (let s = 2; s <= WAKE; s++) {
          const ix = cx + sg * sx * s, iz = cz + sg * sz * s;
          if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) break;
          const i = ix + nx * iz;
          if (!sand[i] || shelter[i] >= shelter[c] - 0.05) break;
          run = s;
        }
        const s = Math.ceil(run / 2);
        jx = cx + sg * sx * s;
        jz = cz + sg * sz * s;
        j = jx + nx * jz;
        pull = shelter[c] - shelter[j];
      }
      give(c, jx, jz, q[c] * Math.min(0.4, SIDE + 0.6 * pull) * k);
    }
  }
  // (a skin blown away: gone from the list)
  if (skin) for (const c of skin) if (drift[c] <= 1e-5) (drift[c] = 0), skin.delete(c);
  settle(w, F);
  F.version++;
}

/**
 * A drift steeper than the sand's angle of repose (~34°) slides (between neighbouring columns of
 * sand); a drift a voxel deep becomes a voxel of sand; a column scoured a voxel down loses its top.
 */
function settle(w, F) {
  const { nx, ny, h } = w;
  const { drift, top, cols, sand } = F;
  const steep = 0.67 * h;
  for (let n = 0; n < cols.length; n++) {
    const c = cols[n];
    for (let e = 0; e < 2; e++) {
      const j = e ? c + nx : c + 1;
      if (j >= drift.length || !sand[j] || (!e && j % nx === 0)) continue;
      const d = drift[c] - drift[j];
      if (Math.abs(d) <= steep) continue;
      const m = ((Math.abs(d) - steep) / 2) * Math.sign(d);
      drift[c] -= m;
      drift[j] += m;
    }
  }
  for (let n = 0; n < cols.length; n++) {
    const c = cols[n];
    const d = drift[c];
    if (d >= h) {
      const i = top[c] + nx;
      if (Math.floor(top[c] / nx) % ny >= ny - 1 || w.mat[i]) {
        drift[c] = h * 0.99;
        continue;
      }
      // (a drift of the sand there: its own kind, as it lies)
      const sn = SAND_NAMES[(F.sand[c] || 1) - 1];
      w.setVoxel(i, MAT[sn], { anchored: true, color: SANDS[sn].color, variation: 0.05, moisture: 0.01 });
      top[c] = i;
      F.y[c] += h;
      drift[c] -= h;
    } else if (d <= -h) {
      const i = top[c];
      const below = i - nx;
      if (below < 0 || !SAND_KIND[w.mat[below]]) {
        drift[c] = -h;
        continue;
      }
      w.clearVoxel(i);
      top[c] = below;
      F.y[c] -= h;
      drift[c] += h;
    }
  }
  F.seenGeom = w.geomVersion; // (our own change: no need to look again)
}

/** The sand at (x, z): { sand, wet, moist, q (kg/m/s), drift (m) }, or null where there is none. */
export function sandAt(w, x, z) {
  const F = w.sand;
  if (!F || F.none) return null;
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
  const c = cx + w.nx * cz;
  if (!F.sand[c]) return null;
  return { sand: true, wet: F.moist[c] >= SAND.wetStop, strand: !!F.strand[c], moist: F.moist[c], q: F.q[c], drift: F.drift[c], shelter: F.shelter[c] };
}
