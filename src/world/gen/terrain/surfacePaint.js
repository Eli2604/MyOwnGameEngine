/**
 * The brushes on whatever surface the cursor is on (FEAT-264, WP-BRUSH): underground floors, caves,
 * interiors, decks, roofs, walls, the voxel and modelled ground of a place with no terrain. The user,
 * 2026-12-24: "I can't draw a lava stream, swarm or snow there, so the brushes still don't work everywhere.
 * And the ivy isn't a terrain brush but a brush to use on an object, similar to the boulders."
 *
 * A terrain's brushes edit its height field (world/gen/terrain/terrainLayer.js); where the cursor is not on a terrain's
 * open ground (no terrain, a floor under a roof, an object) the Terrain mode (editor/terrainMode.js,
 * editor/surfaceBrush.js) records the stroke here instead: the place's `surfacePaint` (a world of places: its
 * zone's; saved with the scene), a list of strokes laid on the world as built (models/voxelizer.js buildScene,
 * after every object): each a tool, its points on the surface ([x, y, z, nx, ny, nz], the world's frame), its
 * radius, strength, falloff and the tool's own settings.
 *
 *  - Shape (raise, lower, smooth, flatten, noise): the floor's voxels near each point (a band round its
 *    height, so not the roof over it nor the floor under it) added to or taken away, keeping room under what
 *    is over them.
 *  - Paint: the floor's top made of the surface (world/gen/terrain/terrain.js SURFACES); a fluid one (water, lava, a hot
 *    spring) filled over it; snow: as the Snow field.
 *  - Lava stream: along the stroke, a channel dug to its depth and filled with molten basalt to the floor,
 *    its banks of basalt.
 *  - Snow field: snow lying on those floors (sim/snow.js: its depth there, on that floor, also under a roof:
 *    world.snowFloor), melting in the place's own air.
 *  - Swarm: a region of insects (or fish over water on the floor) over the floor (world/gen/terrain/swarmPaint.js).
 *  - Ivy (an object brush): vines grown over the surface from the points (up walls, over tops, round
 *    corners: a walk over the voxels' faces), leaves on them (render/ivy.js: world.ivy).
 *  - Boulders (an object brush, editor/surfaceBrush.js): scattered against and on the object: boulder
 *    objects put in the scene (the library's boulder, library/models/boulder.json), not a stroke.
 *  - Plant, Reef, Dunes, Avalanche slope: a terrain's; here they say why they did nothing (surfaceRefusal).
 *
 * The numbers are src/files/rules/surfaceBrushes.json's. No DOM, no three.js: test/surfacePaint.test.js.
 */
import RULES from '../../../files/rules/surfaceBrushes.json' with { type: 'json' };
import { MAT, MATERIALS } from '../../../sim/materials.js';
import { SURFACES, grassColor } from './terrain.js';
import { swarmLayout, swarmsToWorld, normalizeSwarm, SWARM_MIN_WATER } from './swarmPaint.js';
import { IVY_DEFAULTS } from './ivyPaint.js';
import { mulberry32 } from '../../../sim/rng.js';

const S = RULES.surface;
export const SURFACE_RULES = RULES;
/** The brushes the surface takes (a terrain's own tools: areas and the polylines, not). */
export const SURFACE_TOOLS = new Set(['raise', 'lower', 'smooth', 'flatten', 'noise', 'paint', 'vegetation', 'erase', 'reef', 'dune', 'ivy', 'boulders', 'lava', 'snow', 'avalanche', 'swarm']);
/** The brushes for an object's surface: always on the surface, a terrain's ground or not. */
export const OBJECT_TOOLS = new Set(['ivy', 'boulders']);
/** The owner of what the surface paint lays (its swarms): not an object's. */
export const SURFACE_OWNER = -3;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Solid for the brushes: a voxel of anything but air and water. */
const solidM = (m) => m !== 0 && m !== MAT.water;

/* ---------------------------------------------------------------- the surface under a ray */

/**
 * The first voxel a ray meets (its origin o, unit direction d, the world's frame), skipping what is over
 * maxY (the Terrain mode's cut-away) and water unless `water`. → { voxel, point, normal, t } or null.
 */
export function rayVoxels(w, o, d, { maxY = Infinity, maxT = 1e4, water = false } = {}) {
  const h = w.h;
  const [sx, sy0, sz] = w.size;
  const sy = Math.min(sy0, maxY);
  // (the ray's span in the world's box)
  let t0 = 0, t1 = maxT;
  const O = [o[0], o[1], o[2]], D = [d[0], d[1], d[2]];
  const hi = [sx, sy, sz];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(D[k]) < 1e-12) {
      if (O[k] < 0 || O[k] > hi[k]) return null;
      continue;
    }
    let a = (0 - O[k]) / D[k], b = (hi[k] - O[k]) / D[k];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  if (!(t1 > t0)) return null;
  const n = [w.nx, w.ny, w.nz];
  const p = O.map((v, k) => v + D[k] * (t0 + 1e-7));
  const c = p.map((v, k) => clamp(Math.floor(v / h), 0, n[k] - 1));
  const step = D.map((v) => (v > 0 ? 1 : v < 0 ? -1 : 0));
  const tMax = D.map((v, k) => (v > 0 ? ((c[k] + 1) * h - O[k]) / v : v < 0 ? (c[k] * h - O[k]) / v : Infinity));
  const tDelta = D.map((v) => (v !== 0 ? h / Math.abs(v) : Infinity));
  let axis = -1;
  let t = t0;
  for (let guard = 0; guard < 100000 && t <= t1; guard++) {
    if (c[1] * h < sy) {
      const i = w.idx(c[0], c[1], c[2]);
      const m = w.mat[i];
      if (m && (water || m !== MAT.water)) {
        const normal = [0, 0, 0];
        if (axis >= 0) normal[axis] = -step[axis];
        else normal[1] = 1;
        return { voxel: i, point: O.map((v, k) => v + D[k] * t), normal, t };
      }
    }
    axis = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
    t = tMax[axis];
    c[axis] += step[axis];
    if (c[axis] < 0 || c[axis] >= n[axis]) return null;
    tMax[axis] += tDelta[axis];
  }
  return null;
}

/** Is there something solid over voxel row y (index) in the column (cx, cz)? */
export function coveredCol(w, cx, y, cz) {
  for (let q = y + 1; q < w.ny; q++) if (solidM(w.mat[w.idx(cx, q, cz)])) return true;
  return false;
}

/* ---------------------------------------------------------------- the floor under a stroke */

/** The weight of a brush at distance d of its radius r, falloff f (0: a hard edge). */
export function brushWeight(d, r, f) {
  if (d > r) return 0;
  const inner = r * (1 - clamp(f ?? 0.5, 0, 1));
  if (d <= inner) return 1;
  const u = (d - inner) / Math.max(1e-6, r - inner);
  return 1 - u * u * (3 - 2 * u);
}

/**
 * The floor of a column near a height (m): the voxel row of the top solid voxel with air (or water) over it,
 * within `band` m of y. → row or -1.
 */
export function floorRow(w, cx, cz, y, band) {
  const h = w.h;
  const top = Math.min(w.ny - 1, Math.floor((y + band) / h));
  const bot = Math.max(0, Math.floor((y - band) / h));
  let best = -1, bd = Infinity;
  for (let q = top; q >= bot; q--) {
    const m = w.mat[w.idx(cx, q, cz)];
    if (!solidM(m)) continue;
    const up = q + 1 < w.ny ? w.mat[w.idx(cx, q + 1, cz)] : 0;
    if (solidM(up)) continue;
    const d = Math.abs((q + 1) * h - y);
    if (d < bd) (bd = d), (best = q);
  }
  return best;
}

/**
 * The floor cells a stroke covers: per column within its radius of a point, its floor near that point's
 * height. pts: [[x, y, z, …]], r: radius (m), f: falloff. → Map(column → { cx, cz, row, w }) (the most
 * weight, the floor nearest the point's height).
 */
export function floorCells(w, pts, r, f, band = S.band + r * S.bandPerRadius) {
  const h = w.h;
  const out = new Map();
  const n = Math.ceil(r / h);
  for (const p of pts) {
    const pcx = Math.floor(p[0] / h), pcz = Math.floor(p[2] / h);
    for (let dz = -n; dz <= n; dz++)
      for (let dx = -n; dx <= n; dx++) {
        const cx = pcx + dx, cz = pcz + dz;
        if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
        const d = Math.hypot((cx + 0.5) * h - p[0], (cz + 0.5) * h - p[2]);
        const wt = brushWeight(d, r, f);
        if (!(wt > 0)) continue;
        const c = cx + w.nx * cz;
        const had = out.get(c);
        if (had && had.w >= wt) continue;
        const row = floorRow(w, cx, cz, p[1], band);
        if (row < 0) continue;
        out.set(c, { cx, cz, row, w: wt });
        if (out.size > S.maxCells) return out;
      }
  }
  return out;
}

/** The points of a polyline every `step` m along it (one point: itself). */
function along(pts, step) {
  const out = [pts[0]];
  for (let n = 1; n < pts.length; n++) {
    const a = pts[n - 1], b = pts[n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const m = Math.max(1, Math.ceil(L / step));
    for (let k = 1; k <= m; k++) out.push(a.map((v, i) => v + ((b[i] - v) * k) / m));
  }
  return out;
}

/* ---------------------------------------------------------------- what a brush may do there */

/**
 * Why a brush does nothing on this surface (null: it paints). covered: a roof or rock over the floor;
 * water: there is water over it (fish).
 */
export function surfaceRefusal(tool, { covered = false, water = true, kind = 'insects' } = {}) {
  const R = RULES.refusals;
  if (tool === 'vegetation') return R.vegetation;
  if (tool === 'reef') return R.reef;
  if (tool === 'dune') return covered ? R.dunesCovered : R.dune;
  if (tool === 'avalanche') return R.avalanche;
  if (tool === 'swarm' && kind === 'fish' && !water) return R.fishDry;
  return null;
}

/** Why a stroke on these floors would change nothing (lowering the bottom of the world), or null. */
export function strokeRefusal(w, s) {
  if (s.tool !== 'lower') return null;
  const cells = floorCells(w, s.pts, s.radius, s.falloff ?? 0.5);
  for (const C of cells.values()) if (C.row > 0) return null;
  return RULES.refusals.bottom;
}

/** The water over a floor (its top, m), or -Infinity. */
export function waterOver(w, cx, cz, row) {
  let q = row + 1;
  while (q < w.ny && w.mat[w.idx(cx, q, cz)] === MAT.water) q++;
  return q > row + 1 ? q * w.h : -Infinity;
}

/* ---------------------------------------------------------------- laying it on the world */

/** A voxel of material `name` at i (the world's own way: its colour, a little variation). */
function lay(w, i, name, o = {}) {
  const id = MAT[name];
  if (id === undefined) return;
  w.setVoxel(i, id, { anchored: true, variation: 0.08, ...o });
}

/** Room over a row: how many voxels of air (or water) up to the next solid, at most `max`. */
function airOver(w, cx, row, cz, max) {
  let n = 0;
  for (let q = row + 1; q < w.ny && n < max; q++, n++) if (solidM(w.mat[w.idx(cx, q, cz)])) break;
  return n;
}

/** The material of a floor voxel (its name), for what is raised on it. */
const nameOf = (w, i) => MATERIALS[w.mat[i]]?.name ?? 'soil';

/** Raise (dn > 0) or lower (dn < 0) a floor by whole voxels, keeping room under what is over it. */
function shiftFloor(w, cx, cz, row, dn) {
  if (dn > 0) {
    const room = airOver(w, cx, row, cz, dn + 2);
    const k = Math.min(dn, Math.max(0, room - 2)); // (a voxel of air kept under a ceiling)
    const i0 = w.idx(cx, row, cz);
    const name = nameOf(w, i0);
    const col = [w.tint[i0 * 3] / 255, w.tint[i0 * 3 + 1] / 255, w.tint[i0 * 3 + 2] / 255];
    for (let q = 1; q <= k; q++) lay(w, w.idx(cx, row + q, cz), name, { color: col, variation: 0.04 });
    return k;
  }
  let k = 0;
  for (let q = row; q > row + dn && q >= 1; q--, k--) w.clearVoxel(w.idx(cx, q, cz));
  return k;
}

/** The fluid over a floor: water, or molten rock (lava) held at its heat. */
function fillFluid(w, cx, cz, row, depth, fluid, S0) {
  const n = Math.max(1, Math.round(depth / w.h));
  let k = 0;
  for (let q = row + 1; q <= row + n && q < w.ny; q++) {
    const i = w.idx(cx, q, cz);
    if (solidM(w.mat[i])) break;
    if (fluid === 'water') w.setVoxel(i, MAT.water, { liquid: true, ...(S0?.temp ? { temp: S0.temp } : {}) });
    else lay(w, i, fluid, { temp: S0?.temp ?? RULES.lava.temp, liquid: true, color: S0?.fluidColor ?? RULES.lava.color, anchored: false });
    k++;
  }
  return k;
}

/** A floor's top made of a surface (world/gen/terrain/terrain.js SURFACES): its top material and colour. */
function paintTop(w, cx, cz, row, key, wt) {
  const S0 = SURFACES[key];
  if (!S0) return 0;
  const thick = Math.max(1, S0.thick ?? 1);
  for (let q = row; q > row - thick && q >= 0; q--) {
    const i = w.idx(cx, q, cz);
    if (!solidM(w.mat[i])) break;
    if (S0.grass) lay(w, i, 'grass', { color: grassColor(0.5), moisture: 0.5 });
    else lay(w, i, S0.top, S0.color ? { color: S0.color } : {});
  }
  if (S0.fluid) fillFluid(w, cx, cz, row, clamp(S.fluidDepth[0] + (S.fluidDepth[1] - S.fluidDepth[0]) * wt, S.fluidDepth[0], S.fluidDepth[1]), S0.fluid, S0);
  return 1;
}

/** Snow lying on a floor (sim/snow.js: its depth there, on that floor, also under a roof). */
function snowOn(w, cx, cz, row, depth) {
  const c = cx + w.nx * cz;
  const D = (w.snowDepth0 ??= new Float32Array(w.nx * w.nz));
  const F = (w.snowFloor ??= new Int16Array(w.nx * w.nz).fill(-1));
  D[c] = Math.max(D[c], depth);
  F[c] = row;
  w.snowPainted = true;
}

/** One stroke laid on the world (as built). → what it changed: { cells, voxels }. */
export function applySurfaceStroke(w, s, swarms = []) {
  const pts = (s.pts ?? []).filter((p) => Array.isArray(p) && p.length >= 3 && p.every(Number.isFinite));
  const out = { cells: 0, voxels: 0 };
  if (!pts.length) return out;
  const r = clamp(+s.radius || 2, w.h * 0.5, 60);
  const f = s.falloff ?? 0.5;
  const str = +s.strength || 0.5;
  const tool = s.tool;
  const h = w.h;
  const rnd = mulberry32(((s.seed ?? 1) * 2654435761) >>> 0);
  if (tool === 'ivy') {
    const vines = ivyOverSurface(w, s);
    if (vines.length) (w.ivy ??= { vines: [] }).vines.push(...vines);
    out.cells = vines.length;
    return out;
  }
  if (tool === 'swarm') {
    if (s.region) swarms.push(s);
    return out;
  }
  if (tool === 'lava') {
    // the channel along the stroke: dug to its depth, filled with molten basalt to the floor, its banks basalt
    const width = clamp(+s.width || r * 2, h, 40);
    const path = along(pts, Math.max(h, width / 4));
    const cells = floorCells(w, path, width / 2 + h, 0);
    const depthN = Math.max(1, Math.round(clamp(+s.depth || 0.8, h, RULES.lava.maxDepth) / h));
    for (const C of cells.values()) {
      const p0 = (C.cx + 0.5) * h, q0 = (C.cz + 0.5) * h;
      let d = Infinity;
      for (const p of path) d = Math.min(d, Math.hypot(p[0] - p0, p[2] - q0));
      out.cells++;
      if (d > width / 2) {
        lay(w, w.idx(C.cx, C.row, C.cz), RULES.lava.bank);
        out.voxels++;
        continue;
      }
      for (let q = C.row; q > C.row - depthN && q >= 0; q--) {
        lay(w, w.idx(C.cx, q, C.cz), RULES.lava.material, { temp: RULES.lava.temp, liquid: true, color: RULES.lava.color, anchored: false });
        out.voxels++;
      }
      if (C.row - depthN >= 0) lay(w, w.idx(C.cx, C.row - depthN, C.cz), RULES.lava.bank);
    }
    return out;
  }
  const cells = floorCells(w, pts, r, f);
  if (tool === 'flatten' || tool === 'smooth') {
    const target = tool === 'flatten' ? (s.target != null ? Math.round(s.target / h) - 1 : floorRow(w, Math.floor(pts[0][0] / h), Math.floor(pts[0][2] / h), pts[0][1], S.band)) : -1;
    for (const C of cells.values()) {
      let want = target;
      if (tool === 'smooth') {
        let sum = 0, n = 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]]) {
          const N = cells.get(C.cx + dx + w.nx * (C.cz + dz));
          if (N) (sum += N.row), n++;
        }
        want = Math.round(sum / n);
      }
      if (want < 0) continue;
      const dn = Math.round((want - C.row) * clamp(str * C.w, 0, 1));
      if (dn) (out.voxels += Math.abs(shiftFloor(w, C.cx, C.cz, C.row, dn))), out.cells++;
    }
    return out;
  }
  for (const C of cells.values()) {
    out.cells++;
    if (tool === 'raise' || tool === 'lower') {
      const dn = Math.round((Math.min(str, tool === 'raise' ? S.raiseMax : S.lowerMax) * C.w) / h);
      if (dn) out.voxels += Math.abs(shiftFloor(w, C.cx, C.cz, C.row, tool === 'raise' ? dn : -dn));
    } else if (tool === 'noise') {
      const dn = Math.round(((rnd() * 2 - 1) * Math.min(str, S.noiseMax) * C.w) / h);
      if (dn) out.voxels += Math.abs(shiftFloor(w, C.cx, C.cz, C.row, dn));
    } else if (tool === 'paint') {
      if (!(C.w >= 0.4)) continue;
      if (SURFACES[s.surface]?.snow && s.surface === 'snow') snowOn(w, C.cx, C.cz, C.row, clamp(str * C.w, S.snowDepth[0], S.snowDepth[1]));
      else out.voxels += paintTop(w, C.cx, C.cz, C.row, s.surface, C.w);
    } else if (tool === 'snow') {
      snowOn(w, C.cx, C.cz, C.row, clamp(str * C.w, S.snowDepth[0], S.snowDepth[1]));
    }
  }
  return out;
}

/**
 * A place's surface paint laid on its world as built (models/voxelizer.js buildScene). strokes: the
 * place's `surfacePaint`. → { strokes, cells, voxels }.
 */
export function applySurfacePaint(w, strokes) {
  const sum = { strokes: 0, cells: 0, voxels: 0 };
  if (!Array.isArray(strokes) || !strokes.length) return sum;
  const swarms = [];
  for (const s of strokes) {
    if (!s || !SURFACE_TOOLS.has(s.tool)) continue;
    const r = applySurfaceStroke(w, s, swarms);
    sum.strokes++;
    sum.cells += r.cells;
    sum.voxels += r.voxels;
  }
  if (swarms.length) {
    const layouts = swarms.map((s) => {
      const ground = (x, z) => floorAt(w, x, z, s.pts[0][1]), water = (x, z) => waterAt(w, x, z, s.pts[0][1]);
      const L = swarmLayout(s.region, ground, water);
      // (a small patch, a gallery's width: at least one swarm in it, not none by the rounding)
      return L.count > 0 || !(s.region.density > 0) ? L : swarmLayout({ ...s.region, area: Math.ceil(100 / s.region.density) }, ground, water);
    });
    swarmsToWorld(w, layouts.filter((L) => L.count > 0), (x, y, z) => [x, y, z], SURFACE_OWNER);
  }
  w.surfacePainted = sum;
  return sum;
}

/** The floor's top (m) at (x, z) near a height, else that height. */
export function floorAt(w, x, z, y) {
  const cx = clamp(Math.floor(x / w.h), 0, w.nx - 1), cz = clamp(Math.floor(z / w.h), 0, w.nz - 1);
  const row = floorRow(w, cx, cz, y, S.band + 1);
  return row >= 0 ? (row + 1) * w.h : y;
}
/** The water's top over the floor at (x, z) near a height, or -Infinity. */
export function waterAt(w, x, z, y) {
  const cx = clamp(Math.floor(x / w.h), 0, w.nx - 1), cz = clamp(Math.floor(z / w.h), 0, w.nz - 1);
  const row = floorRow(w, cx, cz, y, S.band + 1);
  return row >= 0 ? waterOver(w, cx, cz, row) : -Infinity;
}

/**
 * The swarm region of a stroke on a surface (its discs along the points, as the terrain's brush makes
 * them: world/gen/terrain/swarmPaint.js applySwarm), or null with why (fish over a dry floor).
 */
export function swarmRegion(w, s, k = 0) {
  const r = Math.max(0.5, +s.radius || 6);
  const keep = [];
  let dry = 0;
  for (const p of along(s.pts, r / 2)) {
    if (s.kind === 'fish' && !(waterAt(w, p[0], p[2], p[1]) > floorAt(w, p[0], p[2], p[1]) + SWARM_MIN_WATER)) {
      dry++;
      continue;
    }
    const last = keep[keep.length - 1];
    if (last && Math.hypot(last[0] - p[0], last[1] - p[2]) < r / 4) continue;
    keep.push([r2(p[0]), r2(p[2]), r2(r)]);
  }
  if (!keep.length) return { region: null, refused: s.kind === 'fish' ? 'dry' : 'empty', dry };
  const R = normalizeSwarm({ id: `surface-swarm-${k + 1}`, name: s.name, kind: s.kind, discs: keep, seed: s.seed, density: s.density, mix: s.mix, near: s.near }, k);
  let n = 0;
  for (const [x, z, rr] of keep) n += Math.PI * rr * rr;
  R.area = Math.round(n);
  return { region: R, refused: null, dry };
}

/* ---------------------------------------------------------------- ivy over an object's surface */

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** An air cell beside a solid: its outward normal (from the solids round it), or null. */
function skinNormal(w, x, y, z) {
  if (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) return null;
  if (solidM(w.mat[w.idx(x, y, z)])) return null;
  let nx = 0, ny = 0, nz = 0, k = 0;
  for (const [dx, dy, dz] of N6) {
    const X = x + dx, Y = y + dy, Z = z + dz;
    if (X < 0 || Y < 0 || Z < 0 || X >= w.nx || Y >= w.ny || Z >= w.nz) continue;
    if (solidM(w.mat[w.idx(X, Y, Z)])) (nx -= dx), (ny -= dy), (nz -= dz), k++;
  }
  if (!k) return null;
  const l = Math.hypot(nx, ny, nz);
  return l > 1e-6 ? [nx / l, ny / l, nz / l] : [0, 1, 0];
}

/**
 * Ivy grown over the surface round a stroke's points (an object brush, FEAT-264): vines from roots near
 * the points, each a walk over the air cells that touch a solid (so up a wall, over its top, round a
 * corner, along a floor), climbing first, wandering a little, kept within the painted patch; leaves on
 * both sides, facing out. → [{ r, kind, pts: [[x, y, z, nx, ny, nz]], leaves: [{ p, n, s, v, yaw }] }]
 * (render/ivy.js world.ivy.vines).
 */
export function ivyOverSurface(w, s) {
  const I = RULES.ivy;
  const h = w.h;
  const pts = s.pts ?? [];
  if (!pts.length) return [];
  const r = Math.max(h, +s.radius || 2);
  const density = clamp(s.density ?? IVY_DEFAULTS.density, 0.05, 1);
  const rnd = mulberry32(((s.seed ?? 1) * 40503 + 7) >>> 0);
  const reach = r * I.spread;
  const near = (x, y, z) => pts.some((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) <= reach);
  const area = Math.PI * r * r * Math.max(1, pts.length * 0.25);
  const nVine = clamp(Math.round(area * I.vinesPerM2 * density), 1, I.maxVines);
  const out = [];
  const used = new Set();
  const stepCells = Math.max(1, Math.round(I.step / h));
  // (tries: a root that finds no surface is tried again elsewhere)
  for (let k = 0, tries = 0; out.length < nVine && tries < nVine * 4; tries++, k++) {
    // a root: from a point in the patch (in the surface's plane), into the surface: the air cell before it
    const p = pts[Math.floor(rnd() * pts.length)];
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
    const n0 = p.length >= 6 ? [p[3], p[4], p[5]] : [0, 1, 0];
    // (a direction in the surface's plane)
    const t1 = Math.abs(n0[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0];
    const u = [n0[1] * t1[2] - n0[2] * t1[1], n0[2] * t1[0] - n0[0] * t1[2], n0[0] * t1[1] - n0[1] * t1[0]];
    const ul = Math.hypot(...u) || 1;
    const v = [n0[1] * u[2] - n0[2] * u[1], n0[2] * u[0] - n0[0] * u[2], n0[0] * u[1] - n0[1] * u[0]];
    const q = [0, 1, 2].map((i) => p[i] + ((u[i] / ul) * Math.cos(a) + (v[i] / ul) * Math.sin(a)) * d);
    let cell = null;
    for (let t = -r; t <= r && !cell; t += h * 0.5) {
      const c = [0, 1, 2].map((i) => Math.floor((q[i] + n0[i] * -t) / h));
      if (skinNormal(w, ...c)) cell = c;
    }
    if (!cell) continue;
    const R = mulberry32(((s.seed ?? 1) * 131 + k * 977 + 3) >>> 0);
    let dir = [(R() - 0.5) * 0.4, 1, (R() - 0.5) * 0.4];
    const vpts = [], leaves = [];
    // (a cell at a time over the surface, so it keeps to it round corners and over a rough face; a point every step)
    for (let n = 0; n < I.maxSteps * stepCells; n++) {
      const N = skinNormal(w, ...cell);
      if (!N) break;
      used.add(cell.join(','));
      if (n % stepCells === 0) {
        const c = [(cell[0] + 0.5) * h - N[0] * (h * 0.5 - 0.03), (cell[1] + 0.5) * h - N[1] * (h * 0.5 - 0.03), (cell[2] + 0.5) * h - N[2] * (h * 0.5 - 0.03)];
        vpts.push([r3(c[0]), r3(c[1]), r3(c[2]), r3(N[0]), r3(N[1]), r3(N[2])]);
        // leaves: a few on either side, facing out
        const many = R() < 0.35 + density * 0.6 ? 1 + Math.floor(R() * (1 + 2 * density)) : 0;
        for (let m = 0; m < many; m++) {
          const off = I.leafOff[0] + R() * (I.leafOff[1] - I.leafOff[0]);
          const side = R() < 0.5 ? -1 : 1;
          const sp = (0.04 + R() * 0.16) * side;
          const lx = c[0] + N[0] * off + (Math.abs(N[0]) < 0.7 ? sp : 0), ly = c[1] + N[1] * off + (R() - 0.5) * 0.08, lz = c[2] + N[2] * off + (Math.abs(N[2]) < 0.7 && Math.abs(N[0]) >= 0.7 ? sp : 0);
          leaves.push({ p: [r3(lx), r3(ly), r3(lz)], n: N.map(r3), s: r3(I.leafSize[0] + R() * (I.leafSize[1] - I.leafSize[0])), v: r3(R()), yaw: r3(side * (0.5 + R() * 0.9)) });
        }
      }
      // the next cell: a skin cell among the 26 round it, up first, a little wander, within the patch
      let best = null, bs = -Infinity;
      for (let dz = -1; dz <= 1; dz++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy && !dz) continue;
            const C = [cell[0] + dx, cell[1] + dy, cell[2] + dz];
            if (used.has(C.join(','))) continue;
            if (!skinNormal(w, ...C)) continue;
            if (!near((C[0] + 0.5) * h, (C[1] + 0.5) * h, (C[2] + 0.5) * h)) continue;
            const l = Math.hypot(dx, dy, dz);
            const sc = (dx * dir[0] + dy * dir[1] + dz * dir[2]) / l + (dy * I.upBias) / l + (R() - 0.5) * 2 * I.wander;
            if (sc > bs) (bs = sc), (best = C);
          }
      if (!best) break;
      dir = [0.8 * dir[0] + 0.2 * (best[0] - cell[0]), 0.8 * dir[1] + 0.2 * (best[1] - cell[1]), 0.8 * dir[2] + 0.2 * (best[2] - cell[2])];
      cell = best;
    }
    if (vpts.length > 1) out.push({ r: r3(I.stem[0] + R() * (I.stem[1] - I.stem[0])), kind: s.kind ?? IVY_DEFAULTS.kind, pts: vpts, leaves });
  }
  return out;
}

/* ---------------------------------------------------------------- boulders against and on an object */

/**
 * Boulders scattered against and on the surface a stroke went over (an object brush, FEAT-264): where it
 * went up a wall, at its foot, out from it by their size; on a top (a ledge, a roof, a rock), on it.
 * → boulder objects for the scene (library/models/boulder.json; y: over the world's ground layer, as the editor's).
 */
export function bouldersAlong(w, s) {
  const B = RULES.boulders;
  const h = w.h;
  const pts = s.pts ?? [];
  if (!pts.length) return [];
  const r = Math.max(h, +s.radius || 2);
  const rnd = mulberry32(((s.seed ?? 1) * 7919 + 13) >>> 0);
  let L = 0;
  for (let n = 1; n < pts.length; n++) L += Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1], pts[n][2] - pts[n - 1][2]);
  const count = clamp(Math.round((L + r * 2) * B.perM * clamp(+s.strength || 0.6, 0.1, 2)), 1, B.max);
  const sz = s.size > 0 ? [s.size * 0.6, s.size * 1.3] : B.size;
  const out = [];
  for (let k = 0; k < count; k++) {
    const p = pts[Math.floor(rnd() * pts.length)];
    const n = p.length >= 6 ? [p[3], p[4], p[5]] : [0, 1, 0];
    const size = r2(sz[0] + rnd() * (sz[1] - sz[0]));
    // (on a wall: now and then on its top, when it is within reach over the point)
    let wallTop = null;
    if (n[1] <= 0.5 && rnd() < B.onTop) {
      const bx = Math.floor((p[0] - n[0] * h) / h), bz = Math.floor((p[2] - n[2] * h) / h);
      if (bx >= 0 && bz >= 0 && bx < w.nx && bz < w.nz)
        for (let q = Math.floor(p[1] / h); q < Math.min(w.ny - 1, Math.floor((p[1] + r * 1.5) / h)); q++)
          if (solidM(w.mat[w.idx(bx, q, bz)]) && !solidM(w.mat[w.idx(bx, q + 1, bz)])) {
            wallTop = [(bx + 0.5) * h, (q + 1) * h, (bz + 0.5) * h];
            break;
          }
    }
    let x, z, from;
    if (wallTop) [x, from, z] = [wallTop[0] + (rnd() - 0.5) * h, wallTop[1] + h, wallTop[2] + (rnd() - 0.5) * h];
    else if (n[1] > 0.5) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
      (x = p[0] + Math.cos(a) * d), (z = p[2] + Math.sin(a) * d), (from = p[1] + size);
    } else {
      // at the wall's foot: out from it by half its size, along it a little
      const l = Math.hypot(n[0], n[2]) || 1;
      const t = (rnd() - 0.5) * 2 * r;
      x = p[0] + (n[0] / l) * (size / 2 + B.gap) - (n[2] / l) * t;
      z = p[2] + (n[2] / l) * (size / 2 + B.gap) + (n[0] / l) * t;
      from = p[1];
    }
    if (x < 0 || z < 0 || x >= w.size[0] || z >= w.size[2]) continue;
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    // (the floor there: under the point, within its reach)
    let row = -1;
    for (let q = Math.min(w.ny - 2, Math.floor(from / h)); q >= 0; q--) {
      if (solidM(w.mat[w.idx(cx, q, cz)]) && !solidM(w.mat[w.idx(cx, q + 1, cz)])) {
        row = q;
        break;
      }
    }
    if (row < 0) continue;
    const top = (row + 1) * h;
    out.push({ type: 'boulder', label: 'Boulder (brush)', params: { size, rock: s.rock && B.rocks.includes(s.rock) ? s.rock : B.rocks[Math.floor(rnd() * B.rocks.length)], seed: 1 + Math.floor(rnd() * 9998) }, x: r2(x), z: r2(z), y: r2(Math.max(0, top - h)), rotation: Math.floor(rnd() * 360), ignite: false });
  }
  return out;
}

/** The strokes left after an erase stroke (those with a point within its radius of one of its points go). */
export function eraseSurfaceStrokes(strokes, pts, r) {
  return (strokes ?? []).filter((s) => !(s.pts ?? []).some((p) => pts.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= r + (s.radius ?? 0))));
}

/** A stroke as kept in the scene: its points rounded, its settings. */
export function surfaceStroke(tool, pts, o = {}) {
  return { tool, pts: pts.map((p) => p.map(r2)), ...o };
}

/**
 * The points round an object's box an object brush is painted along from Edit world (its menu's 🌿 Ivy
 * over it, 🪨 Boulders against it): every `step` m along the foot of each of its four sides, a little over
 * its bottom, each with its side's outward normal. min, max: its box (the world's frame).
 */
export function aroundBox(min, max, step = 1.5, up = 0.3) {
  const out = [];
  const y = min[1] + up;
  const side = (ax, az, bx, bz, nx, nz) => {
    const L = Math.hypot(bx - ax, bz - az);
    const m = Math.max(1, Math.round(L / step));
    for (let k = 0; k < m; k++) {
      const t = (k + 0.5) / m;
      out.push([r2(ax + (bx - ax) * t), r2(y), r2(az + (bz - az) * t), nx, 0, nz]);
    }
  };
  side(min[0], max[2], max[0], max[2], 0, 1);
  side(max[0], max[2], max[0], min[2], 1, 0);
  side(max[0], min[2], min[0], min[2], 0, -1);
  side(min[0], min[2], min[0], max[2], -1, 0);
  return out;
}
