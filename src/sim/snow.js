import { MATERIALS } from './materials.js';
import { gravityAt } from './gravity.js';
import { timeRateAt } from './timeZones.js';
import { F_HIDDEN } from './world.js';
import { cursor } from './events.js';
import { SPECIES, footOfSpecies } from '../models/animal.js';
import { beastFoot } from './groundMarks.js';
import { dogFoot } from './dogs.js';
import { apeFoot } from './apes.js';

const GG = [0, 0, 0], GP = [0, 0, 0];

/**
 * Snow lying on the ground, the roofs and whatever else is out under the sky.
 *
 * A height field over the scene, finer than the voxels where they are coarse (cells of at
 * most 0.2 m, so that a trail of footprints is a trail): per cell its depth (m) and density
 * (kg/m³), lying on the top surface of its voxel column (the terrain under it smoothed, so
 * that snow fills the steps of the voxel terrain as it drifts into corners; under a tree's
 * crown on the ground beneath it, with less of it).
 *
 *  - It falls when the air is at freezing (the precipitation is snow below +0.5 °C, sleet up
 *    to +3 °C): fresh snow ~100 kg/m³, 10 cm for 10 mm of water. Lying, it settles: denser
 *    and thinner over days.
 *  - It melts (334 kJ per kg) when the heat it gets outweighs what it loses: the sun (fresh
 *    snow sends ~85% of it back, old and trodden snow less: it melts first), the air over it
 *    (a thaw, a fire's hot gas; air below freezing cools it instead), the radiation of
 *    flames, a hot surface under it (embers, lava, a hot steel deck); it loses heat to a
 *    clear sky. On a sunny day at a few degrees above freezing it shrinks visibly over an
 *    hour; in a frost under a weak winter sun it does not melt. The heat the air gives is
 *    taken from it: snow round a fire cools it. The melt water soaks into what it lies on:
 *    wet fuel under (and after) the snow burns badly or not at all.
 *  - What walks over it presses it down: a person (~13 kPa under the boots) packs fresh
 *    snow to ~400 kg/m³ (a quarter of its depth: the footprints, a trail), a dragon more.
 *  - A blast clears it round the crater; where the ground is gone (a crater), so is its snow.
 */
export const SNOW = {
  fresh: 100, // kg/m³ of new snow
  settled: 320, // what it settles towards
  settleTime: 3 * 86400, // s
  packed: 550, // as dense as feet press it
  latent: 334e3, // J/kg to melt
  hc: 15, // W/(m²·K) from the air over it
};

// (the ground and trees have no eaves: a step in a hillside, a branch, is not a roof's edge)
export const SNOW_GROUND = new Set(['soil', 'grass', 'basalt', 'hillRock', 'bedrock', 'mud', 'tephra', 'beachSand', 'quarrySand', 'whiteSand', 'blackSand', 'desertSand', 'pebbles', 'coral', 'sinter', 'glacierIce', 'pine', 'oak', 'willow', 'bark', 'twigs', 'leaves', 'needles']);
// (the vehicles of sim/cars.js: their snow is sim/carWinter.js's)
const CAR_TYPES = new Set(['car', 'suv', 'rocketTruck']);
const NO_SNOW_ON = new Set(['leaves', 'needles', 'twigs', 'water', 'gasoline']);
// (a tree's wood: its trunk and boughs; the kinds' own woods only where the tree draws them, F_HIDDEN:
// pine boards, an oak beam are a roof's or a floor's)
const TREE_WOOD = new Set(['bark', 'deadWood']);
const SPECIES_WOOD = new Set(['oak', 'willow', 'pine']);
const isTreeType = (t) => typeof t === 'string' && (t === 'tree' || t === 'forest' || t.endsWith('Tree'));

/** Value noise, 0..1 (the snow's patches at its edge). */
function vn(x, z, s) {
  const H = (i, k) => {
    let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x), k = Math.floor(z);
  let fx = x - i, fz = z - k;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = H(i, k) + (H(i + 1, k) - H(i, k)) * fx;
  const b = H(i, k + 1) + (H(i + 1, k + 1) - H(i, k + 1)) * fx;
  return a + (b - a) * fz;
}
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The edge of a terrain's snow (m): from full about SNOW_EDGE / 2 inside its edge, thinning in patches, to none 1.5 × SNOW_EDGE beyond. */
export const SNOW_EDGE = 5;

/**
 * Per cell (PLAN3 DK): how much of the snow lies there by the ground's slope and its exposure to the
 * wind (× what falls or was laid: 1 on flat ground). Steep faces hold little (from ~35°, a tenth at
 * ~60°); with a wind (S.windDir, ° towards: initSnow) the faces turned to it are scoured and those in
 * its lee hold more, the drifts (± ~40 % on a 1:2 slope). The slope from the snow's own bed (the
 * ground's ramps), a column either way; across a wall's edge not.
 */
export function lieOf(S, w) {
  const { sx, sz, k, sh, base, cover } = S;
  const lie = new Float32Array(sx * sz).fill(1);
  const step = w.h * 1.5;
  const wd = Number.isFinite(S.windDir) ? [Math.cos((S.windDir * Math.PI) / 180), Math.sin((S.windDir * Math.PI) / 180)] : null;
  const at = (j, X, Z) => {
    if (X < 0 || Z < 0 || X >= sx || Z >= sz) return base[j];
    const q = X + sx * Z;
    return cover[q] > 0 && Math.abs(base[q] - base[j]) <= step ? base[q] : base[j];
  };
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      const j = x + sx * z;
      if (!cover[j]) continue;
      const gx = (at(j, x + k, z) - at(j, x - k, z)) / (2 * k * sh);
      const gz = (at(j, x, z + k) - at(j, x, z - k)) / (2 * k * sh);
      const s = Math.hypot(gx, gz);
      let f = 1 - 0.9 * smooth((s - 0.7) / 1.0);
      // (the ground rising downwind: a face to the wind, scoured; falling away: its lee)
      if (wd) f *= Math.max(0.55, Math.min(1.45, 1 - 0.8 * (gx * wd[0] + gz * wd[1])));
      lie[j] = f;
    }
  return lie;
}

/**
 * A depth per voxel column (m: a terrain's snowfields, world.snowDepth0; its eternal snow, snowKeep0)
 * spread over the snow's cells (PLAN3 DK). It was taken column by column: the snow lay in metre
 * squares, its edge the area's outline in steps, as sharp as a map's. Now it is spread past its edge
 * (dilated, then blurred: SNOW_EDGE), bilinear between the columns, and thinned in patches where it
 * is less than full (value noise a few metres across and a metre: tongues and islands of snow, the
 * ground showing between); × lieOf (slope and wind). Only over the ground: a cleared road through a
 * snowfield, a roof, keep what they were given.
 */
export function spreadSnow(S, w, col) {
  const { nx, nz, h } = w;
  const { sx, sz, sh } = S;
  const R1 = Math.max(1, Math.round(SNOW_EDGE / 2 / h));
  // dilate (the max over ±R columns, x then z), then blur twice (a box ±R, x then z)
  const pass = (src, horiz, op, R = R1) => {
    const out = new Float32Array(nx * nz);
    const L = horiz ? nx : nz, M = horiz ? nz : nx;
    for (let b = 0; b < M; b++)
      for (let a = 0; a < L; a++) {
        let v = 0, n = 0;
        for (let d = -R; d <= R; d++) {
          const t = a + d;
          if (t < 0 || t >= L) continue;
          const s = src[horiz ? t + nx * b : b + nx * t];
          if (op === 'max') v = Math.max(v, s);
          else (v += s), n++;
        }
        out[horiz ? a + nx * b : b + nx * a] = op === 'max' ? v : v / n;
      }
    return out;
  };
  // (soft: the area dilated by R1 and blurred, 1 inside, 0 at 3 R1 out; full: the depth there, the area's
  // own dilated as far, so the depth's level has no edge of its own)
  let soft = pass(pass(col, true, 'max'), false, 'max');
  for (let r = 0; r < 2; r++) soft = pass(pass(soft, true, 'mean'), false, 'mean');
  const full = pass(pass(col, true, 'max', 3 * R1), false, 'max', 3 * R1);
  const bil = (F, px, pz) => {
    const x0 = Math.max(0, Math.min(nx - 2, Math.floor(px))), z0 = Math.max(0, Math.min(nz - 2, Math.floor(pz)));
    const fx = Math.max(0, Math.min(1, px - x0)), fz = Math.max(0, Math.min(1, pz - z0));
    if (nx < 2 || nz < 2) return F[Math.min(nx - 1, Math.max(0, Math.round(px))) + nx * Math.min(nz - 1, Math.max(0, Math.round(pz)))];
    return (F[x0 + nx * z0] * (1 - fx) + F[x0 + 1 + nx * z0] * fx) * (1 - fz) + (F[x0 + nx * (z0 + 1)] * (1 - fx) + F[x0 + 1 + nx * (z0 + 1)] * fx) * fz;
  };
  const out = new Float32Array(sx * sz);
  const lie = S.lie;
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      const wx = (x + 0.5) * sh, wz = (z + 0.5) * sh;
      const j0 = x + sx * z;
      // (on what is not the ground, a cleared road, a roof: as given, not spread onto it)
      if (S.top[j0] >= 0 && !SNOW_GROUND.has(MATERIALS[w.mat[S.top[j0]]].name)) {
        out[j0] = col[Math.min(nx - 1, Math.floor(wx / h)) + nx * Math.min(nz - 1, Math.floor(wz / h))] * (lie ? lie[j0] : 1);
        continue;
      }
      const px = wx / h - 0.5, pz = wz / h - 0.5;
      const F = bil(full, px, pz);
      if (!(F > 0)) continue;
      const frac = Math.min(1, bil(soft, px, pz) / F);
      const n = 0.62 * vn(wx / 3.5, wz / 3.5, 11) + 0.38 * vn(wx / 1.1, wz / 1.1, 12);
      const e = smooth((frac - 0.72 * n) / 0.3);
      const j = x + sx * z;
      out[j] = F * e * (lie ? lie[j] : 1);
    }
  return out;
}

/** Columns along x and z a terrace's edges are looked for (render/mesher.js GROUND_RAMP). */
export const SNOW_RAMP = 24;

/**
 * Per column (m; −1 none): the ground's top laid on the ramp of its terrace, as render/mesher.js
 * rampTop does it: from the next column a voxel lower along x or z to the next one a voxel higher,
 * rising from half a voxel under its top to half a voxel over it; flat ground, a ridge, a cliff, a
 * built top (not the ground: a roof, a wall) its own top. Kept while the ground's tops are the same.
 */
export function groundRamps(w, surf, topV) {
  const { nx, nz, h, mat } = w;
  const n = nx * nz;
  // (the ground's columns' tops, in voxels; −1e6 not the ground)
  const t = new Int32Array(n);
  let hash = 0;
  for (let c = 0; c < n; c++) {
    const i = topV[c];
    const g = surf[c] >= 0 && i >= 0 && SNOW_GROUND.has(MATERIALS[mat[i]].name);
    t[c] = g ? Math.round(surf[c] / h) : -1e6;
    hash = (Math.imul(hash, 31) + t[c]) | 0;
  }
  const C = w._snowRamps;
  if (C && C.hash === hash && C.n === n) return C.r;
  const R = SNOW_RAMP;
  const r = new Float32Array(n).fill(-1);
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      const c = cx + nx * cz;
      const tc = t[c];
      if (tc < -1e5) continue;
      let sw = 0, sf = 0;
      for (let ax = 0; ax < 2; ax++) {
        let up = 0, dn = 0, flat = 0;
        for (const sg of [-1, 1]) {
          let d = 1;
          for (; d <= R; d++) {
            const X = ax ? cx : cx + sg * d, Z = ax ? cz + sg * d : cz;
            const u = X < 0 || Z < 0 || X >= nx || Z >= nz ? -1e6 : t[X + nx * Z];
            if (u === tc) continue;
            if (u === tc + 1 && !up) up = d;
            else if (u === tc - 1 && !dn) dn = d;
            else d = -1;
            break;
          }
          if (d > R) flat++;
          if (d < 0) up = dn = -1;
        }
        if (up > 0 && dn > 0 && flat === 0) {
          sw += 1 / (up + dn - 1);
          sf += (dn - 0.5) / (up + dn - 1) / (up + dn - 1);
        } else if (up > 0 && dn === 0 && flat === 1) {
          const span = up + R;
          sw += 1 / span;
          sf += (R + 0.5) / span / span;
        } else if (dn > 0 && up === 0 && flat === 1) {
          const span = dn + R;
          sw += 1 / span;
          sf += (dn - 0.5) / span / span;
        }
      }
      r[c] = (sw > 0 ? tc + sf / sw - 0.5 : tc) * h;
    }
  w._snowRamps = { hash, n, r };
  return r;
}

export class SnowField {
  constructor(world, depth = 0, windDir = null) {
    const h = world.h;
    this.windDir = windDir; // (° towards: the lee holds more, lieOf)
    this.k = Math.max(1, Math.ceil(h / 0.2 - 1e-9)); // cells per voxel column, each way
    this.sh = h / this.k;
    this.sx = world.nx * this.k;
    this.sz = world.nz * this.k;
    const n = this.sx * this.sz;
    this.depth = new Float32Array(n);
    this.rho = new Float32Array(n).fill(SNOW.fresh);
    this.base = new Float32Array(n); // height of the surface it lies on (m)
    this.cover = new Float32Array(n); // share of the snow falling that reaches it (0: none can lie here)
    this.air = new Int32Array(n); // air cell over it
    this.top = new Int32Array(n).fill(-1); // voxel under it
    // a roof's edge (an eave: the cell next to it more than a metre lower): where its melt
    // water drips off, onto that cell's ground. Per cell: the cell it drips onto, or -1
    this.eave = new Int32Array(n).fill(-1);
    this.drip = new Float32Array(n); // kg/s dripping off it now
    this.drips = []; // [{ x, y, z, to (height it falls to), rate (kg/s) }] (drawing)
    this.version = 0; // bumps when it has changed (drawing)
    this.geomVersion = 0; // bumps when what it lies on changed
    this.acc = 0;
    this.seaLevel = world.sea?.level ?? -Infinity;
    this.layout(world);
    if (depth > 0) for (let j = 0; j < n; j++) this.depth[j] = depth * this.cover[j] * this.lie[j];
    // lying snow is a few days old: settled a little
    if (depth > 0) this.rho.fill(180);
    this.seenGeom = world.geomVersion;
    this.keepFrom(world, false); // (raised to it once a terrain's snow is added: initSnow)
  }
  /**
   * The snow that never melts (PLAN3 CW: a terrain's eternal snow and glaciers, world.snowKeep0: m
   * per voxel column): per cell the depth it keeps whatever the weather (null: none anywhere).
   */
  keepFrom(world, raise = true) {
    const K = world.snowKeep0;
    if (!K) return void (this.keep = null);
    const n = this.sx * this.sz;
    this.keep = new Float32Array(n);
    // (spread over the cells with a soft, patchy edge, less on steep faces: spreadSnow)
    const D = spreadSnow(this, world, K);
    for (let z = 0; z < this.sz; z++)
      for (let x = 0; x < this.sx; x++) {
        const j = x + this.sx * z;
        const d = D[j];
        if (d > 0 && this.cover[j] > 0) {
          this.keep[j] = d * this.cover[j];
          if (raise && this.depth[j] < this.keep[j]) {
            this.depth[j] = this.keep[j];
            this.rho[j] = 300; // (old snow, firn: settled)
          }
        }
      }
    this.version++;
  }

  /** Where snow can lie, on what, and its air cell: after the scene's shape has changed. */
  layout(w) {
    const { nx, nz, h, colTop, mat, ah, anx, any, anz } = w;
    const { k, sh, sx, sz } = this;
    // per column: the surface snow lies on, skipping foliage (it lies under the crown)
    const surf = new Float32Array(nx * nz).fill(-1);
    const topV = new Int32Array(nx * nz).fill(-1);
    const shade = new Float32Array(nx * nz).fill(1);
    const carOwn = new Set((w.objectTree ?? []).map((e, k) => (CAR_TYPES.has(e?.rec?.type) ? k : -2)).filter((k) => k >= 0));
    const treeOwn = new Set((w.objectTree ?? []).map((e, k) => (isTreeType(e?.rec?.type) ? k : -2)).filter((k) => k >= 0));
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        let y = colTop[c];
        let cover = 1;
        while (y >= 0) {
          const i = w.idx(cx, y, cz);
          const m = mat[i];
          if (!m) {
            y--;
            continue;
          }
          const name = MATERIALS[m].name;
          // a car: its own snow is its own (sim/carWinter.js, drawn with it wherever it goes); the
          // ground under it is sheltered
          if (carOwn.has(w.owner[i])) {
            cover = 0.1;
            y--;
            continue;
          }
          if (name === 'leaves' || name === 'needles' || name === 'twigs') {
            cover = 0.45; // the crown holds much of it
            y--;
            continue;
          }
          // a tree's trunk and boughs (drawn as the tree, render/trees.js: the snow on its branches is
          // the tree's own): the snow lies on the ground under them. It lay on the topmost bough's
          // voxels, a sheet in the air over the crown, the ground under it bare (PLAN3 DK)
          if (TREE_WOOD.has(name) || (SPECIES_WOOD.has(name) && (treeOwn.has(w.owner[i]) || (w.flags && w.flags[i] & F_HIDDEN)))) {
            cover = Math.min(cover, 0.6);
            y--;
            continue;
          }
          // tall grass: the blades stand up through it, it lies on the turf
          if (name === 'grass' && y > 0 && mat[i - nx] === m) {
            y--;
            continue;
          }
          break;
        }
        if (y < 0) continue;
        const i = w.idx(cx, y, cz);
        if (NO_SNOW_ON.has(MATERIALS[mat[i]].name) && !((w.ice?.thick[c] ?? 0) > 0.03 && w.ice.top[c] === i)) continue;
        if ((y + 1) * h < this.seaLevel + 0.05) continue; // under the sea
        surf[c] = (y + 1) * h;
        topV[c] = i;
        shade[c] = cover;
      }
    // the ground's terraces of voxel steps under it laid onto ramps (as the drawn ground is,
    // render/mesher.js groundRamp): a snowfield over a gentle slope is a slope, not a staircase
    // (its treads lit and its risers in shade: dark bands across it in a low sun)
    const rs = groundRamps(w, surf, topV);
    // (the shelter of a crown over the ground blurred over the columns round it: under a tree it was
    // a mosaic of metre squares, thinner and fuller, PLAN3 DK)
    const sh2 = shade.slice();
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        if (surf[c] < 0 || shade[c] < 0.4) continue;
        let s = 0, n = 0;
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = cx + dx, Z = cz + dz;
            if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue;
            const q = X + nx * Z;
            if (surf[q] < 0 || shade[q] < 0.4 || Math.abs(surf[q] - surf[c]) > h * 1.01) continue;
            s += shade[q];
            n++;
          }
        if (n) sh2[c] = s / n;
      }
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const j = x + sx * z;
        const cx = Math.floor(x / k);
        const cz = Math.floor(z / k);
        const c = cx + nx * cz;
        const own = surf[c];
        if (own < 0) {
          this.cover[j] = 0;
          this.top[j] = -1;
          this.depth[j] = 0;
          continue;
        }
        // smoothed over the neighbouring columns where they are steps of the terrain (not walls)
        const px = ((x + 0.5) * sh) / h - 0.5;
        const pz = ((z + 0.5) * sh) / h - 0.5;
        const x0 = Math.max(0, Math.min(nx - 2, Math.floor(px)));
        const z0 = Math.max(0, Math.min(nz - 2, Math.floor(pz)));
        const fx = Math.max(0, Math.min(1, px - x0));
        const fz = Math.max(0, Math.min(1, pz - z0));
        const q = [surf[x0 + nx * z0], surf[x0 + 1 + nx * z0], surf[x0 + nx * (z0 + 1)], surf[x0 + 1 + nx * (z0 + 1)]];
        let b = own;
        let cv = shade[c];
        if (q.every((v) => v >= 0 && Math.abs(v - own) <= h * 1.01)) {
          if (shade[c] >= 0.4) {
            const s = [sh2[x0 + nx * z0], sh2[x0 + 1 + nx * z0], sh2[x0 + nx * (z0 + 1)], sh2[x0 + 1 + nx * (z0 + 1)]];
            if (s.every((v) => v >= 0.4)) cv = (s[0] * (1 - fx) + s[1] * fx) * (1 - fz) + (s[2] * (1 - fx) + s[3] * fx) * fz;
          }
          const r = rs ? [rs[x0 + nx * z0], rs[x0 + 1 + nx * z0], rs[x0 + nx * (z0 + 1)], rs[x0 + 1 + nx * (z0 + 1)]] : null;
          if (r && rs[c] >= 0 && r.every((v) => v >= 0)) {
            // (on the ground's ramps: no lower than half a voxel under its own top)
            const bil = (r[0] * (1 - fx) + r[1] * fx) * (1 - fz) + (r[2] * (1 - fx) + r[3] * fx) * fz;
            b = Math.max(own - h * 0.5, bil);
          } else {
            const bil = (q[0] * (1 - fx) + q[1] * fx) * (1 - fz) + (q[2] * (1 - fx) + q[3] * fx) * fz;
            b = Math.max(own, bil);
          }
        }
        // a voxel step left bare by the smoothing: the snow on it lies on its own top
        const old = this.base[j];
        this.base[j] = b;
        this.cover[j] = cv;
        this.top[j] = topV[c];
        // the ground went from under it (a crater, a collapsed roof): its snow went with it
        if (old > 0 && b < old - h * 0.75) this.depth[j] = 0;
        const ax = Math.min(anx - 1, Math.floor(((x + 0.5) * sh) / ah));
        const az = Math.min(anz - 1, Math.floor(((z + 0.5) * sh) / ah));
        const ay = Math.min(any - 1, Math.floor((b + 0.05) / ah));
        this.air[j] = ax + anx * (ay + any * az);
      }
    this.lie = lieOf(this, w);
    // the eaves: a roof (or wall top, a ledge) cell beside a drop of more than a metre (built:
    // not the ground or a tree)
    this.eave.fill(-1);
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const j = x + sx * z;
        if (!this.cover[j] || this.top[j] < 0 || SNOW_GROUND.has(MATERIALS[w.mat[this.top[j]]].name)) continue;
        let best = -1;
        let low = this.base[j] - 1;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const X = x + dx;
          const Z = z + dz;
          if (X < 0 || Z < 0 || X >= sx || Z >= sz) continue;
          const k = X + sx * Z;
          if (this.top[k] >= 0 && this.base[k] < low) {
            low = this.base[k];
            best = k;
          }
        }
        this.eave[j] = best;
      }
    this.geomVersion++;
    this.version++;
  }

  /** Snow depth (m) at a point (0 where there is none). */
  depthAt(x, z) {
    const j = this.cell(x, z);
    return j < 0 ? 0 : this.depth[j];
  }

  /** Height of the snow surface (m) at a point, or null where there is no snow. */
  surfaceAt(x, z) {
    const j = this.cell(x, z);
    return j < 0 || this.depth[j] <= 0 ? null : this.base[j] + this.depth[j];
  }

  cell(x, z) {
    const cx = Math.floor(x / this.sh);
    const cz = Math.floor(z / this.sh);
    if (cx < 0 || cz < 0 || cx >= this.sx || cz >= this.sz) return -1;
    return cx + this.sx * cz;
  }

  /**
   * Something standing or walking on it at (x, z), feet at height y: a pressure p (Pa) over a
   * radius r (m) packs the snow under it.
   */
  press(x, y, z, r, p) {
    const { sh, sx, sz } = this;
    // packed to what the pressure can do: ~13 kPa (a person) gives ~400 kg/m³
    const target = Math.min(SNOW.packed, 230 + p / 80);
    const R = Math.ceil(r / sh);
    const cx = Math.floor(x / sh);
    const cz = Math.floor(z / sh);
    let changed = false;
    for (let dz = -R; dz <= R; dz++)
      for (let dx = -R; dx <= R; dx++) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (gx < 0 || gz < 0 || gx >= sx || gz >= sz) continue;
        if ((dx * dx + dz * dz) * sh * sh > r * r + sh * sh * 0.25) continue;
        const j = gx + sx * gz;
        const d = this.depth[j];
        if (d <= 0 || this.rho[j] >= target) continue;
        // only what stands on this snow (not something passing over it, or on a roof above)
        if (Math.abs(y - this.base[j]) > d + 0.35) continue;
        this.depth[j] = (d * this.rho[j]) / target;
        this.rho[j] = target;
        changed = true;
      }
    if (changed) this.version++;
  }

  /** A blast: the snow round it is blown away (all of it near, thinner further out). */
  blast(p, R) {
    const { sh, sx, sz } = this;
    const n = Math.ceil(R / sh);
    const cx = Math.floor(p[0] / sh);
    const cz = Math.floor(p[2] / sh);
    for (let dz = -n; dz <= n; dz++)
      for (let dx = -n; dx <= n; dx++) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (gx < 0 || gz < 0 || gx >= sx || gz >= sz) continue;
        const d = Math.hypot(dx, dz) * sh;
        if (d > R) continue;
        const j = gx + sx * gz;
        if (Math.abs(this.base[j] - p[1]) > R) continue;
        this.depth[j] *= Math.min(1, Math.max(0, (d / R - 0.45) / 0.55));
      }
    this.version++;
  }

  /** Total snow lying (kg of water) and the share of the ground it covers. */
  totals() {
    let kg = 0;
    let covered = 0;
    let cells = 0;
    const A = this.sh * this.sh;
    for (let j = 0; j < this.depth.length; j++) {
      if (!this.cover[j]) continue;
      cells++;
      const d = this.depth[j];
      if (d > 0.005) covered++;
      kg += d * this.rho[j] * A;
    }
    return { kg, cover: cells ? covered / cells : 0 };
  }
}

/** Share of the precipitation falling as snow at an air temperature (°C). */
export function snowShare(T) {
  return T <= 0.5 ? 1 : T >= 3 ? 0 : (3 - T) / 2.5;
}

/**
 * One step of the snow: what falls, settles and melts (every ~0.5 s of scene time, the
 * whole field), and what is pressed down by feet (every step).
 */
/**
 * A sole pressing the snow at p (feet at height p[1]), facing yaw: his footwear's sole (foot:
 * ai/agentKit.js footSpecOf; default boots) and his weight (kg) set the footprint's size and
 * pressure; sliding, his body spread over a wider patch packs less deeply.
 */
function pressSole(S, p, yaw, foot, weight, sliding = false) {
  const sh = S.sh, sx = S.sx, sz = S.sz;
  const L = foot?.L ?? 0.3, W = foot?.W ?? 0.11, A = foot?.A ?? 0.026;
  const pPa = (weight * 9.81) / (A * (sliding ? 4 : 2));
  const target = Math.min(SNOW.packed, 230 + pPa / 80);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const a = (sliding ? 0.55 : L * 0.5) + sh, b = (sliding ? 0.3 : W * 0.5) + sh;
  const R = Math.ceil(Math.max(a, b) / sh);
  const cx = Math.floor(p[0] / sh), cz = Math.floor(p[2] / sh);
  let changed = false;
  for (let dz = -R; dz <= R; dz++)
    for (let dx = -R; dx <= R; dx++) {
      const gx = cx + dx, gz = cz + dz;
      if (gx < 0 || gz < 0 || gx >= sx || gz >= sz) continue;
      const qx = (gx + 0.5) * sh - p[0], qz = (gz + 0.5) * sh - p[2];
      const along = qx * fx + qz * fz, across = qx * -fz + qz * fx;
      if ((along / a) ** 2 + (across / b) ** 2 > 1) continue;
      const j = gx + sx * gz;
      const d = S.depth[j];
      if (d <= 0 || S.rho[j] >= target) continue;
      if (Math.abs(p[1] - S.base[j]) > d + 0.35) continue;
      S.depth[j] = (d * S.rho[j]) / target;
      S.rho[j] = target;
      changed = true;
    }
  if (changed) S.version++;
}

export function stepSnow(sim, dt, D) {
  const w = sim.world;
  const S = w.snow;
  if (!S) return;
  // what walks on it: his footwear's sole and his weight; sliding, a wider drag pressed shallower
  const pl = sim.ai?.player;
  if (pl) pressSole(S, pl.p, pl.faceYaw ?? 0, pl.foot ?? null, pl.weight ?? 95, !!pl.slide);
  for (const e of w.enemies) {
    if (e.dead) S.press(e.p[0], e.p[1], e.p[2], 0.45, 2500);
    else pressSole(S, e.p, e.yaw ?? 0, e.foot ?? null, 80 + (e.kitKg ?? 15), e.anim === 'slide' || e.trav?.kind === 'slideCover' || e.thrown?.phase === 'ground' || !!e.sliding);
  }
  for (const d of w.dragons) if (d.mode === 'ground') S.press(d.p[0], d.p[1], d.p[2], 0.9 * (d.k ?? 1), 40000);
  // the beasts' bare feet: the animals' paws and hooves, the dogs', the apes' (their own foot, their weight)
  for (const a of w.animals ?? []) {
    const Sp = SPECIES[a.species];
    if (!Sp || a.dead || a.air || a.tree || Sp.kind === 'snake') continue;
    if (Sp.kind === 'bird' ? Sp.kg < 0.05 : Sp.kg < 1) continue;
    const size = a.size ?? 1;
    pressSole(S, a.p, a.yaw ?? 0, beastFoot(footOfSpecies(Sp, size)), Sp.kg * size ** 3);
  }
  for (const d of w.dogs ?? []) if (!d.dead && !d.zoneFloat) pressSole(S, d.p, d.yaw ?? 0, dogFoot(d), d.kg ?? 32);
  for (const m of w.apes ?? []) if (!m.dead && !m.hidden && !(m.up > 0.3 || m.act?.kind === 'climb' || m.act?.kind === 'down')) pressSole(S, m.p, m.yaw ?? 0, apeFoot(m), m.kg ?? 100);
  // blasts since last time
  for (const e of cursor(S, 'snow', { from: 'now' }).read(w)) {
    if (e.type === 'explosion') S.blast(e.pos, Math.max(1, (e.radius ?? 1) * 1.6));
  }
  S.acc += dt;
  if (S.acc < 0.5) return;
  // (weather `snowSpeed`: it falls, settles and melts that many times faster, to watch it)
  const T0 = S.acc;
  const T = T0 * Math.max(1, sim.weather?.snowSpeed ?? 1);
  S.acc = 0;
  // (laid out again when what it lies on changed; at most every 2 s while the hail strips the crowns and breaks panes)
  if (w.geomVersion !== S.seenGeom && !((w.time ?? 0) - (S.layoutT ?? -1e9) < 2 && w.hailNow)) {
    S.layoutT = w.time ?? 0;
    if (w.listDirty) w.rebuildLists();
    S.layout(w);
    S.seenGeom = w.geomVersion;
  }
  // (the wind it lies in: the lee holds more, lieOf; again when the wind has turned)
  const wDir = (sim.weather?.windSpeed ?? 0) > 2 ? sim.weather.windDir : null;
  if (Number.isFinite(wDir) && (!Number.isFinite(S.windDir) || Math.abs(((((wDir - S.windDir) % 360) + 540) % 360) - 180) >= 20)) {
    S.windDir = wDir;
    S.lie = lieOf(S, w);
  }
  const fall = D.snowRate ?? 0; // kg/(m²·s) of water falling as snow
  // hail lies too: a layer of ice pellets, dense (sim/hail.js: HAIL.lying), melting by the same balance
  const hailF = D.hailRate ?? 0;
  const HF = w.hailField ?? null; // (mm/h a column, where the weather zones have their own: sim/hail.js)
  const solar = w.dark || w.indoor ? 0 : D.solar ?? 0;
  // longwave to the sky: ~40 W/m² under a clear one (by day and by night: frost), little under
  // cloud (or while it snows)
  const clear = w.dark || w.indoor ? 0 : D.clear ?? Math.min(1, solar / 500);
  const skyLoss = 40 * clear + 5;
  const { depth, rho, base, cover, air, top } = S;
  const keepD = S.keep; // (the snow that never melts: keepFrom)
  const { airT, radField, temp, skin, airQ } = w;
  const A = S.sh * S.sh;
  const cap = 1.2 * 1005 * w.ah ** 3; // J/K of an air cell
  const settle = Math.min(1, T / SNOW.settleTime);
  const LF = SNOW.latent;
  let changed = false;
  let dripping = false;
  S.drip.fill(0);
  const qH = heaterFlux(S, w);
  // (weather zones, sim/weatherZones.js: what falls on each column, and its air's own temperature)
  const RF = w.zoneDT && w.rainField ? w.rainField : null, ZT = RF ? w.zoneDT : null;
  const Tamb = sim.weather?.ambient ?? 15;
  for (let j = 0; j < depth.length; j++) {
    const cv = cover[j];
    if (!cv) continue;
    let d = depth[j];
    const a = air[j];
    let Ta = airT[a];
    let fallJ = fall;
    if (ZT) {
      const c = Math.floor((j % S.sx) / S.k) + w.nx * Math.floor(Math.floor(j / S.sx) / S.k);
      Ta += ZT[c];
      fallJ = (RF[c] / 3600) * snowShare(Tamb + ZT[c]);
    }
    // (a gravity zone: no snow settles where nothing pulls it down, or it is pulled up or away;
    // a time zone: it settles at its rate: sim/gravity.js, sim/timeZones.js)
    if (fallJ > 0 && (w.gravityZones || w.timeZones)) {
      const ax = a % w.anx, ayz = (a - ax) / w.anx, ay = ayz % w.any, az = (ayz - ay) / w.any;
      GP[0] = (ax + 0.5) * w.ah;
      GP[1] = (ay + 0.5) * w.ah;
      GP[2] = (az + 0.5) * w.ah;
      if (w.gravityZones) fallJ *= Math.max(0, Math.min(1, -gravityAt(w, GP, GG)[1] / 9.81));
      if (w.timeZones) fallJ *= timeRateAt(w, GP);
    }
    let hailJ = hailF;
    if (HF) hailJ = HF[Math.floor((j % S.sx) / S.k) + w.nx * Math.floor(Math.floor(j / S.sx) / S.k)] / 3600;
    if (hailJ > 0) {
      const add = hailJ * cv * T;
      const m = d * rho[j] + add;
      d += add / 650;
      rho[j] = m / d;
      changed = true;
    }
    if (fallJ > 0) {
      // new snow on top: the layer's mass and depth grow, its density drops towards fresh (less on
      // a steep face, more in the lee: lieOf)
      const add = fallJ * cv * S.lie[j] * T;
      const m = d * rho[j] + add;
      d += add / SNOW.fresh;
      rho[j] = m / d;
      changed = true;
    }
    if (d <= 0) continue;
    // heat into it (W/m²): the sun (what its whiteness does not send back; less under a
    // tree), the air over it (or out of it, below freezing), the clear sky it loses heat
    // to, flames' radiation, a hot surface under it
    const albedo = 0.88 - 0.3 * Math.min(1, Math.max(0, (rho[j] - 100) / 350));
    let q = (1 - albedo) * solar * cv + SNOW.hc * Ta - skyLoss;
    const qAir = Ta > 0 ? SNOW.hc * Ta : 0;
    q += 0.9 * radField[a]; // snow takes in nearly all of a fire's infrared
    if (qH) q += qH[j]; // a burner's or torch's flame near it, straight (not smeared over its air cell)
    const i = top[j];
    if (i >= 0) {
      const Tg = Math.max(temp[i], skin[i]);
      if (Tg > 5) q += (0.35 * (Tg - 5)) / Math.max(0.02, d);
    }
    // what lies under the snow is soaked by it: grass, leaves, wood under snow do not catch
    if (i >= 0 && d > 0.02) {
      const M = MATERIALS[w.mat[i]];
      if (M.combustible) {
        const wet = M.maxMoisture * 0.85; // (near what it can hold)
        if (w.moist[i] < wet) w.moist[i] = wet;
      }
    }
    let m = d * rho[j];
    if (q > 0.5) {
      const melt = Math.min(m, (q * T) / LF);
      if (melt > 0) {
        m -= melt;
        // the air pays for what it melted (no colder than freezing)
        const E = Math.min(melt * LF * Math.min(1, qAir / q) * A, Math.max(0, Ta) * cap * 0.5);
        airQ[a] -= E / dt;
        // the melt water soaks into what it lies on; off a roof's edge it drips down (the
        // melt of the slope above runs to its edge: ~4 cells of roof to a cell of eave), onto
        // the ground under it
        const k = S.eave[j];
        if (k >= 0) {
          const kg = melt * A * 4;
          if (S.top[k] >= 0) sim.addWater(S.top[k], kg);
          S.drip[j] = kg / T0;
          dripping = true;
        } else if (i >= 0) sim.addWater(i, melt * A);
        changed = true;
      }
    }
    // it settles: denser, thinner
    let r = rho[j];
    if (r < SNOW.settled) r += (SNOW.settled - r) * settle;
    rho[j] = r;
    depth[j] = m > 1e-4 ? m / r : 0;
    // (an eternal snow's: never below its depth, PLAN3 CW)
    if (keepD && depth[j] < keepD[j]) depth[j] = keepD[j];
  }
  if (changed || fall > 0 || hailF > 0) S.version++;
  // where it drips (for drawing): the eaves dripping now
  S.drips.length = 0;
  if (dripping)
    for (let j = 0; j < S.drip.length; j++) {
      const r = S.drip[j];
      if (r <= 0) continue;
      const k = S.eave[j];
      const x = (j % S.sx) + 0.5;
      const z = Math.floor(j / S.sx) + 0.5;
      // at the edge, towards the cell it drips onto
      const ex = ((k % S.sx) + 0.5 - x) * 0.5;
      const ez = (Math.floor(k / S.sx) + 0.5 - z) * 0.5;
      S.drips.push({ x: (x + ex) * S.sh, y: S.base[j], z: (z + ez) * S.sh, to: S.base[k] + S.depth[k], rate: r });
    }
}

/**
 * Heat (W/m²) from the scene's small flames (burners, torches, a splash of the dragon's fire)
 * straight onto the snow round them: the air grid spreads a flame's heat over its whole
 * cell (0.4 m outdoors), so the snow by a 30 kW burner would hardly know it is there. Its
 * radiation (~30% of what it burns, from the flame's middle, on the snow's flat top), and
 * where the flame stands on the snow, its hot gas (~20 kW/m²).
 */
function heaterFlux(S, w) {
  const hs = w.heaters.filter((ht) => ht.on !== false && ht.power > 200 && !ht.jet);
  if (!hs.length) return null;
  const q = (S.qH ??= new Float32Array(S.depth.length));
  q.fill(0);
  const { sh, sx, sz, base, depth } = S;
  for (const ht of hs) {
    const P = ht.power;
    const hgt = ht.height ?? 0.3;
    const c = [ht.pos[0], ht.pos[1] + hgt * 0.4, ht.pos[2]];
    const R = Math.sqrt((0.3 * P) / (4 * Math.PI * 20)); // out to where it is ~20 W/m²
    const n = Math.ceil(R / sh);
    const gx0 = Math.floor(c[0] / sh);
    const gz0 = Math.floor(c[2] / sh);
    const rf = (ht.radius ?? 0.1) + 0.15;
    for (let dz = -n; dz <= n; dz++)
      for (let dx = -n; dx <= n; dx++) {
        const gx = gx0 + dx;
        const gz = gz0 + dz;
        if (gx < 0 || gz < 0 || gx >= sx || gz >= sz) continue;
        const j = gx + sx * gz;
        if (depth[j] <= 0) continue;
        const top = base[j] + depth[j];
        const ex = (gx + 0.5) * sh - c[0];
        const ez = (gz + 0.5) * sh - c[2];
        const ey = c[1] - top;
        const d2 = ex * ex + ey * ey + ez * ez + 0.01;
        if (ey > 0) q[j] += (0.3 * P * (ey / Math.sqrt(d2))) / (4 * Math.PI * d2);
        // the flame standing on (or in) the snow
        if (ex * ex + ez * ez < rf * rf && top > ht.pos[1] - 0.25 && top < ht.pos[1] + hgt) q[j] += 20000;
      }
  }
  return q;
}

/** Make the snow field for a world (outdoors only), with an initial depth (m). */
export function initSnow(world, depth = 0, { windDir } = {}) {
  if (world.dark || world.vacuum || world.indoor) return null;
  world.snow = new SnowField(world, depth, windDir);
  // snow a terrain's areas lay down (models/terrain.js: a snowfield, per voxel column, m), on
  // top of what the weather has lying: a few days old, settled a little
  const add = world.snowDepth0;
  if (add) {
    const S = world.snow;
    // (spread with a soft, patchy edge, less on steep faces and in the wind: spreadSnow)
    const D = spreadSnow(S, world, add);
    for (let z = 0; z < S.sz; z++)
      for (let x = 0; x < S.sx; x++) {
        const j = x + S.sx * z;
        const d = D[j];
        if (d > 0 && S.cover[j] > 0) {
          S.depth[j] += d * S.cover[j];
          S.rho[j] = 250;
        }
      }
    S.version++;
  }
  if (world.snowKeep0 && world.snow.keep) {
    // (the snow that never melts: at least that deep from the start)
    const S = world.snow;
    for (let j = 0; j < S.keep.length; j++) if (S.depth[j] < S.keep[j]) (S.depth[j] = S.keep[j]), (S.rho[j] = 300);
  }
  return world.snow;
}

