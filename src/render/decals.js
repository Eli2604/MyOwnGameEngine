import * as THREE from 'three';
import { PBR_UNIFORMS, PBR_OF_MAT, PBR, pbrVN } from './pbr.js';
import { TMAX_STEP } from '../sim/world.js';

/**
 * Decals: the weathering that depends on what is around a surface, not on what it is made of.
 * Grime streaks running down from window sills and the eaves, damp and green algae rising from the
 * ground (higher under a downpipe and on the shaded side), soot in plumes above the flues and,
 * once fire has been there, above the doors and windows, moss in the mortar joints of the shaded
 * side. Drawn by the material library's own shader (render/pbr.js, pbrDecal), so they cost no
 * draw call and no program of their own: every library material reads them.
 *
 *   const d = new DecalMap(world, area);   // a map over part of the world (x, z), 0.2 m cells
 *   d.sill(a, b, out, y) ...               // what the buildings stamp in it (world metres)
 *   d.apply();                             // the shader's uniforms point at it
 *   d.update(dt)                           // the soot follows the simulation (a slice at a time)
 *   villageDecals(world, drawings)         // all of that for the harbour village's drawings
 *   voxelDecals(world)                     // ... and for a world built of voxels alone (the city)
 *   decalAt(map, p, n, above)              // the masks at a point, on the CPU (the shader's, without its noise)
 *
 * The map: two textures over the world's x, z, looked up just in front of a face (a step out
 * along its normal), so a wall reads what stands before it:
 *   e1: r, g the heights (world y) of up to two sills above (streaks run down from each),
 *       b the eaves' height (a longer, fainter run), a a downpipe there (0..1: the damp climbs)
 *   e2: r, g the heights of up to two openings' heads (soot rises from each, as much as burnt:
 *       a), b a flue's mouth (a chimney, the forge's hood: always some soot), a the soot of the
 *       simulation there (0..1: where the surfaces have been hot, render below)
 * A height of 0 is none (nothing in the world is at y 0 but its floor).
 */

export const DECAL_CELL = 0.2; // m
const OUT = 0.5; // how far in front of a wall its stamp reaches (m)

export class DecalMap {
  /**
   * world: the simulation's; area: [x0, z0, x1, z1] in metres (default: all of the world); cell:
   * metres (at most 1024 cells a side: a big area gets coarser cells).
   */
  constructor(world, area = null, cell = DECAL_CELL) {
    this.world = world;
    const [x0, z0, x1, z1] = area ?? [0, 0, world.nx * world.h, world.nz * world.h];
    this.x0 = x0;
    this.z0 = z0;
    this.cell = Math.max(cell, (x1 - x0) / 1024, (z1 - z0) / 1024);
    this.nx = Math.max(1, Math.ceil((x1 - x0) / this.cell));
    this.nz = Math.max(1, Math.ceil((z1 - z0) / this.cell));
    this.e1 = new Float32Array(this.nx * this.nz * 4);
    this.e2 = new Float32Array(this.nx * this.nz * 4);
    this.burnt = new Float32Array(this.nx * this.nz); // the simulation's soot, before spreading
    const tex = (a) => {
      const t = new THREE.DataTexture(a, this.nx, this.nz, THREE.RGBAFormat, THREE.FloatType);
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.needsUpdate = true;
      return t;
    };
    this.t1 = tex(this.e1);
    this.t2 = tex(this.e2);
    this.row = 0; // the simulation's soot: the next row of cells to look at
    this.any = false;
  }

  /** The cells (i, j) a world point (x, z) lies in, or -1 outside. */
  cellOf(x, z) {
    const i = Math.floor((x - this.x0) / this.cell);
    const j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }

  /**
   * Every cell of the strip in front of a wall: a, b its two ends ([x, z] or [x, y, z]) along
   * the wall's face, out its outward normal ([x, z] or [x, y, z]), from the face to `depth` out,
   * widened by `wide` at each end. f(cell index) for each.
   */
  strip(a, b, out, f, depth = OUT, wide = 0.05) {
    const ax = a[0], az = a.length > 2 ? a[2] : a[1];
    const bx = b[0], bz = b.length > 2 ? b[2] : b[1];
    let ox = out[0], oz = out.length > 2 ? out[2] : out[1];
    const ol = Math.hypot(ox, oz) || 1;
    ox /= ol;
    oz /= ol;
    let ux = bx - ax, uz = bz - az;
    const L = Math.hypot(ux, uz) || 1e-6;
    ux /= L;
    uz /= L;
    const st = this.cell * 0.5;
    const seen = new Set();
    for (let t = -wide; t <= L + wide + 1e-6; t += st)
      for (let d = -0.05; d <= depth + 1e-6; d += st) {
        const k = this.cellOf(ax + ux * t + ox * d, az + uz * t + oz * d);
        if (k >= 0 && !seen.has(k)) {
          seen.add(k);
          f(k);
        }
      }
    this.any = true;
  }

  // (two heights to a cell: the lower in the first slot; a third replaces the nearer)
  static slot2(arr, k, y, c0, c1) {
    const i0 = k * 4 + c0, i1 = k * 4 + c1;
    const list = [arr[i0], arr[i1]].filter((v) => v > 0);
    const near = list.findIndex((v) => Math.abs(v - y) < 0.3);
    if (near >= 0) list[near] = Math.max(list[near], y);
    else if (list.length < 2) list.push(y);
    else list[Math.abs(list[0] - y) < Math.abs(list[1] - y) ? 0 : 1] = y;
    list.sort((p, q) => p - q);
    arr[i0] = list[0] ?? 0;
    arr[i1] = list[1] ?? 0;
  }

  /** A sill (or anything that sheds rain onto the wall under it) along a..b at height y. */
  sill(a, b, out, y) {
    this.strip(a, b, out, (k) => DecalMap.slot2(this.e1, k, y, 0, 1));
  }

  /** The eaves along a..b at height y: the wall under them streaked further down. */
  eaves(a, b, out, y) {
    this.strip(a, b, out, (k) => (this.e1[k * 4 + 2] = Math.max(this.e1[k * 4 + 2], y)), OUT, 0);
  }

  /** A downpipe at p (its foot), on the wall facing out: damp climbs higher round it. */
  pipe(p, out, r = 0.35) {
    const ox = out[0], oz = out.length > 2 ? out[2] : out[1];
    const ux = -oz, uz = ox;
    const x = p[0], z = p.length > 2 ? p[2] : p[1];
    this.strip([x - ux * r, z - uz * r], [x + ux * r, z + uz * r], out, (k) => (this.e1[k * 4 + 3] = 1), OUT, 0);
  }

  /** An opening (a window, a door) along a..b, its head at y: soot above it once fire has been there. */
  opening(a, b, out, y) {
    this.strip(a, b, out, (k) => DecalMap.slot2(this.e2, k, y, 0, 1), OUT, 0.2);
  }

  /** A flue (a chimney's top, a forge's hood): the box min..max (world), soot from height y up. */
  flue(min, max, y) {
    const pad = OUT * 0.6;
    for (let x = min[0] - pad; x <= max[0] + pad + 1e-6; x += this.cell * 0.5)
      for (let z = min[2] - pad; z <= max[2] + pad + 1e-6; z += this.cell * 0.5) {
        const k = this.cellOf(x, z);
        if (k >= 0) this.e2[k * 4 + 2] = Math.max(this.e2[k * 4 + 2], y);
      }
    this.any = true;
  }

  /**
   * The simulation's soot: for a slice of the area at a time (rows of cells: all of it in about
   * two seconds), how hot its surfaces have been there (world.tmax: their hottest, lasting; and
   * their char), spread a cell or two round (a plume is wider than what burnt) into e2.a. The
   * top DEPTH voxels of a column only (what a wall's plume would be over). all: every row now.
   */
  update(dt = 0, all = false) {
    const w = this.world;
    if (!w?.tmax) return false;
    const rows = all ? this.nz : Math.max(1, Math.ceil(this.nz / 120));
    const j0 = this.row;
    let changed = false;
    const h = w.h;
    const depth = Math.ceil(16 / h);
    for (let r = 0; r < rows; r++) {
      const j = this.row;
      this.row = (this.row + 1) % this.nz;
      for (let i = 0; i < this.nx; i++) {
        // the voxel column under this cell (its middle)
        const cx = Math.floor((this.x0 + (i + 0.5) * this.cell) / h);
        const cz = Math.floor((this.z0 + (j + 0.5) * this.cell) / h);
        if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
        let s = 0;
        // (from the column's top solid, if the world has worked it out; else its top)
        const ct = w.colTop?.[cz * w.nx + cx] ?? -1;
        const yt = ct >= 0 ? Math.min(w.ny - 1, ct) : w.ny - 1;
        for (let y = yt; y >= Math.max(0, yt - depth); y--) {
          const v = w.idx(cx, y, cz);
          if (!w.mat[v]) continue;
          const t = w.tmax[v] * TMAX_STEP;
          const hot = Math.min(1, Math.max(0, (t - 220) / 380));
          s = Math.max(s, hot, (w.char?.[v] ?? 0) * 0.8);
          if (s >= 1) break;
        }
        const k = j * this.nx + i;
        if (Math.abs(s - this.burnt[k]) > 0.02) {
          this.burnt[k] = s;
          changed = true;
        }
      }
    }
    if (changed) this.spread(all ? 0 : j0 - 2, all ? this.nz : j0 + rows + 2);
    return changed;
  }

  /** e2.a: the burnt cells, spread two cells round (the largest near); rows ja..jb (wrapping). */
  spread(ja = 0, jb = this.nz) {
    const { nx, nz, burnt, e2 } = this;
    const R = 2;
    for (let jj0 = ja; jj0 < jb; jj0++) {
      const j = ((jj0 % nz) + nz) % nz;
      for (let i = 0; i < nx; i++) {
        let m = 0;
        for (let dj = -R; dj <= R; dj++) {
          const jj = j + dj;
          if (jj < 0 || jj >= nz) continue;
          for (let di = -R; di <= R; di++) {
            const ii = i + di;
            if (ii < 0 || ii >= nx) continue;
            const b = burnt[jj * nx + ii];
            if (b > m) m = Math.max(m, b * (1 - 0.15 * Math.max(Math.abs(di), Math.abs(dj))));
          }
        }
        e2[(j * nx + i) * 4 + 3] = m;
      }
    }
    this.t2.needsUpdate = true;
    this.any = true;
  }

  /** Make it the shader's (render/pbr.js: every library material reads it); `sun`: [x, z] towards the sun. */
  apply(sun = null) {
    this.t1.needsUpdate = true;
    this.t2.needsUpdate = true;
    const U = PBR_UNIFORMS;
    U.uDecE1.value = this.t1;
    U.uDecE2.value = this.t2;
    U.uDecMap.value.set(this.x0, this.z0, 1 / (this.nx * this.cell), 1 / (this.nz * this.cell));
    U.uDecOn.value = this.any ? 1 : 0;
    if (sun) {
      const l = Math.hypot(sun[0], sun[1]) || 1;
      U.uDecSun.value.set(sun[0] / l, sun[1] / l);
    }
    return this;
  }

  /** Off (the shader's uniforms back to none), if it is the one in use; its textures kept (apply again). */
  off() {
    if (PBR_UNIFORMS.uDecE1.value === this.t1) PBR_UNIFORMS.uDecOn.value = 0;
    return this;
  }

  /** Off (the shader's uniforms back to none), if it is the one in use. */
  dispose() {
    const U = PBR_UNIFORMS;
    if (U.uDecE1.value === this.t1) U.uDecOn.value = 0;
    this.t1.dispose();
    this.t2.dispose();
  }
}

const sstep = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const run = (h, y, len) => (h > 0 && y <= h ? 1 - sstep(0, len, h - y) : 0);
const plume = (h, y, len) => (h > 0 ? sstep(-0.15, 0.05, y - h) * (1 - sstep(0, len, y - h)) : 0);

/**
 * The decals' masks at a world point p ([x, y, z]) on a face of normal n, `above` metres over the
 * ground: { grime, damp, soot } 0..1 as the shader has them (render/pbr.js pbrDecal), without its
 * noise (the streaks' and plumes' breaking up): where they can be, and how strongly.
 */
export function decalAt(map, p, n, above = 10) {
  const vert = 1 - sstep(0.4, 0.75, Math.abs(n[1]));
  const vs = 1 - sstep(0.8, 0.97, Math.abs(n[1]));
  const hl = Math.hypot(n[0], n[2]) || 1;
  const hn = [n[0] / hl, n[2] / hl];
  const k = map.cellOf(p[0] + hn[0] * 0.12, p[2] + hn[1] * 0.12);
  const e1 = k < 0 ? [0, 0, 0, 0] : map.e1.subarray(k * 4, k * 4 + 4);
  const e2 = k < 0 ? [0, 0, 0, 0] : map.e2.subarray(k * 4, k * 4 + 4);
  const y = p[1];
  const grime = Math.max(run(e1[0], y, 1.1), run(e1[1], y, 1.1), 0.75 * run(e1[2], y, 2.6)) * vert;
  const along = -hn[1] * p[0] + hn[0] * p[2];
  const tide = 0.3 + 0.35 * pbrVN(along * 1.7, 0.5) + 0.7 * e1[3];
  const damp = (1 - sstep(tide * 0.55, tide, above)) * vert;
  let soot = Math.max(plume(e2[0], y, 1.6), plume(e2[1], y, 1.6)) * e2[3];
  soot = Math.max(soot, plume(e2[2], y, 1.2) * Math.max(0.7, e2[3]), e2[3] * 0.35) * vs;
  return { grime, damp, soot };
}

// the layers a window's pane is, and a building's walls (render/pbr.js)
const GLASS_L = PBR.glass;
const WALL_L = new Set(['brick', 'plaster', 'concrete', 'stoneAshlar', 'stoneRubble', 'timberPlanks'].map((n) => PBR[n]));

/**
 * The decals of a world whose buildings are only voxels (the city: library/models/cityBuilding.json), read
 * from the voxels: under every window (the lowest pane of a run, its face to the air) a sill the
 * grime streaks run down from, over it an opening's head (soot once fire has been there), and
 * along the top of every outer wall standing over minEaves metres (a parapet, the eaves) the
 * longer, fainter run. One pass over the voxels (the city's 2.9 M: ~100 ms). Null if none.
 */
export function voxelDecals(world, sun = null, minEaves = 3) {
  if (!world) return null;
  const { nx, ny, nz, h, mat, colTop } = world;
  const L = (i) => (mat[i] ? PBR_OF_MAT[mat[i]] : -1);
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const map = new DecalMap(world);
  let n = 0;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const top = colTop ? colTop[x + nx * z] : ny - 1;
      for (let y = 1; y <= top; y++) {
        const i = x + nx * (y + ny * z);
        if (!mat[i]) continue;
        const li = PBR_OF_MAT[mat[i]];
        const glass = li === GLASS_L;
        if (!glass && !WALL_L.has(li)) continue;
        const above = y + 1 < ny ? mat[i + nx] : 0;
        if (!glass && above) continue;
        const below = mat[i - nx];
        for (const [dx, dz] of DIRS) {
          const X = x + dx, Z = z + dz;
          if (X < 0 || Z < 0 || X >= nx || Z >= nz || mat[X + nx * (y + ny * Z)]) continue;
          // (the face towards the air: its edge along x or z)
          const fx = dx > 0 ? (x + 1) * h : dx < 0 ? x * h : null, fz = dz > 0 ? (z + 1) * h : dz < 0 ? z * h : null;
          const a = fx != null ? [fx, z * h] : [x * h, fz];
          const b = fx != null ? [fx, (z + 1) * h] : [(x + 1) * h, fz];
          if (glass) {
            if (L(i - nx) !== GLASS_L) map.sill(a, b, [dx, dz], y * h);
            if (L(i + nx) !== GLASS_L) map.opening(a, b, [dx, dz], (y + 1) * h);
          } else if ((y + 1) * h - (world.groundY?.(x, z) ?? 0) > minEaves) map.eaves(a, b, [dx, dz], (y + 1) * h);
          n++;
        }
      }
    }
  if (!n) return null;
  map.update(0, true);
  return map.apply(sun);
}

/**
 * The harbour village's decals: every drawing's marks (render/villageKit.js Parts.mark: sills,
 * eaves, downpipes, openings, flues; in its own frame) stamped into one map over the world, made
 * the shader's. Returns the map (update(dt) it for the soot), or null if none has any.
 */
export function villageDecals(world, drawings, sun = null) {
  const marks = drawings.filter((d) => d.built?.parts?.marks?.length);
  if (!world || !marks.length) return null;
  // (the area: round all of the drawings, a few metres more)
  const area = [Infinity, Infinity, -Infinity, -Infinity];
  for (const d of marks) {
    const { p: O } = d.frame();
    const r = d.box ? Math.hypot(d.box.max.x - d.box.min.x, d.box.max.z - d.box.min.z) / 2 + Math.hypot((d.box.max.x + d.box.min.x) / 2, (d.box.max.z + d.box.min.z) / 2) : 10;
    area[0] = Math.min(area[0], O[0] - r - 3);
    area[1] = Math.min(area[1], O[2] - r - 3);
    area[2] = Math.max(area[2], O[0] + r + 3);
    area[3] = Math.max(area[3], O[2] + r + 3);
  }
  const map = new DecalMap(world, area);
  for (const d of marks) {
    const { p: O, c, s } = d.frame();
    // (the drawing's frame: three's rotation about y, as render/villageDrawing.js)
    const P = (q) => [O[0] + c * q[0] + s * q[2], O[1] + q[1], O[2] - s * q[0] + c * q[2]];
    const N = (q) => [c * q[0] + s * q[2], 0, -s * q[0] + c * q[2]];
    for (const m of d.built.parts.marks) {
      const y = O[1] + m.y;
      if (m.kind === 'sill') map.sill(P(m.a), P(m.b), N(m.out), y);
      else if (m.kind === 'eaves') map.eaves(P(m.a), P(m.b), N(m.out), y);
      else if (m.kind === 'opening') map.opening(P(m.a), P(m.b), N(m.out), y);
      else if (m.kind === 'pipe') map.pipe(P(m.a), N(m.out));
      else if (m.kind === 'flue') {
        const A = P(m.a), B = P(m.b);
        map.flue([Math.min(A[0], B[0]), 0, Math.min(A[2], B[2])], [Math.max(A[0], B[0]), 0, Math.max(A[2], B[2])], y);
      }
    }
  }
  map.update(0, true);
  return map.apply(sun);
}
