import { terraceRamp, GROUND_RAMP } from '../sim/groundRamp.js';
/**
 * Smooth meshing of the voxel world's solids (pure: no three.js; tested in node).
 *
 * The voxels' centres are samples, solid or empty; every cell of 2×2×2 samples that is partly
 * solid gets one vertex, and every pair of neighbouring samples one solid and one empty becomes a
 * quad between the four cells round their edge (surface nets: closed, no cracks between chunks,
 * the topology the voxels' own). Where the vertex goes depends on the material (sharp: 0..1):
 *
 *  - smooth (soil, sand, grass, rock): the surface of a density blurred over 5³ voxels (the
 *    voxels' steps become slopes); its normal the density's gradient. The surface-nets vertex (the
 *    mean of the crossings on its cell's edges, held in its cell) is then moved along that normal
 *    onto the blurred density's own surface, up to 1.25 voxels (`relax`): a terrace of voxel steps
 *    under it, which the cell held as ledges, becomes the slope;
 *  - sharp (masonry, timber, roofs): dual contouring. Each edge the surface crosses gives a plane
 *    (its midpoint, the normal of a density blurred over 3³, snapped to the axis when it is within
 *    ~20° of one) and the vertex is the point nearest all of them (a least-squares fit, held in its
 *    cell): a wall's corner stays a corner, a ridge a ridge, while a staircase of voxels along a
 *    roof's slope becomes its plane. Normals split where faces meet at more than ~35°.
 *
 * A vertex between the two is a mix of both positions. Per vertex also: its cell (the colouring
 * looks up the voxels round it), its material (the most common among its solid samples) and an
 * ambient occlusion (how much solid is just outside the surface there: corners, crevices).
 *
 * meshChunk(sample, box, opts) -> { pos, nrm, sharp, ao, mat, cell, idx } or null (nothing there)
 *   sample(x, y, z) -> material id at a sample (0 empty); called with a margin of 4 round the box; a
 *   sample with LAID_GROUND set is the material (its id the low bits) laid as ground (sim/world.js
 *   F_GROUND: a terrain's paving): the ground's height field whatever opts.groundOf says of it
 *   box [x0, y0, z0, x1, y1, z1]: the samples whose +x/+y/+z edges this chunk owns
 *   opts.sharpOf(mat) -> 0..1, opts.groundOf(mat) -> the ground (its terraces of voxel steps laid onto
 *   a height field blurred over 17×17 columns where it faces up), opts.h: metres per sample, opts.step: samples are step voxels apart
 *   (a coarser mesh far off: positions in metres = sample coords × step × h), opts.thinAt(x, y, z) -> a solid sample's
 *   slab (render/thinVoxels.js thinCode; 0 a whole cube): the surface crosses its edges across the slab where the slab
 *   ends (thinFace), not halfway, so a sheet of the failure rule is drawn at its thickness (WP-STUDS2); a coarse
 *   chunk's (opts.step 2) its 2³ fine samples' slabs as one (coarseThinCell's span code; WP-STUDS3). A face can be put
 *   no further in than its sample's middle (one vertex a dual cell): a slab in one half of its cell is drawn from its
 *   outer face to the middle
 * expandMesh(m) -> flat triangles (three corners each, no sharing): per corner its vertex, normal
 *   (smooth or split by angle) and the triangle's three materials (for blending between them).
 */

/** The bit of a sample that says it is laid as ground (render/worldSurface.js; the materials' ids are under it: sim/world.js mat is bytes, < 128 materials). */
export const LAID_GROUND = 0x80;
const MAT_BITS = LAID_GROUND - 1;

const M = 5; // margin round the box (the 5³ blur, its gradient, the occlusion probe, the relaxing)
/** How far (voxels) a smooth vertex may move off its cell onto the blurred surface. */
export const RELAX = 1.25;
/** The ground's height field (smooth stuff facing up): its reach (columns each way), its gaussian's σ, how far (voxels) a vertex may move onto it. */
export const GROUND_R = 8;
const GROUND_SIGMA = 3.5;
const GROUND_MOVE = 3;
/**
 * How far (columns) along x and z a column of the ground looks for the edges of its terrace: a gentle
 * slope's steps one voxel high (a beach's 1:12, every 12 columns, terraces wider than the gaussian's
 * reach that it left flat with a rounded step between) become a ramp from edge to edge (groundRamp).
 * The default (meshChunk opts.ramp: by the quality tier, render/quality.js groundRamp); terraces up to
 * about a third more than it wide are one slope (at 12 a dune beach's 16–22 columns kept flat treads).
 */
export { GROUND_RAMP };
// (the weights of a full window: a field with less than 55 % of it found is not used)
const GROUND_W = (() => {
  let s = 0;
  for (let z = -GROUND_R; z <= GROUND_R; z++) for (let x = -GROUND_R; x <= GROUND_R; x++) s += Math.exp(-(x * x + z * z) / (2 * GROUND_SIGMA * GROUND_SIGMA));
  return s;
})();
const WX = new Float64Array(2 * GROUND_R + 1), WZ = new Float64Array(2 * GROUND_R + 1);
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** A thin sample's thickness steps (render/thinVoxels.js thinCode: its thickness in THIN_STEPS-ths of the cell). */
export const THIN_STEPS = 27;
/**
 * Where a thin sample's face lies along axis b going dir (±1) from its middle (in samples), or -1 when it is not thin
 * across b (code: render/thinVoxels.js thinCode's byte; 0 a whole cube). Its slab is t thick, its middle o off the
 * sample's: o + t/2 up, t/2 - o down (a sheet against its twin or what it lies on reaches its cell's side there).
 */
export function thinFace(code, b, dir) {
  if (!code) return -1;
  // (a cross code, four stud walls meeting in one cell: -1 where the line from the middle runs in the arm whole along
  // b (the middle within its range), else the other arm's face across b; WP-STUDS6)
  if (code >= THIN_CROSS) {
    const X = thinCross(code);
    if (!X || b === X.free) return -1;
    const c = 3 - X.free - b;
    if (X.lo[c] <= 0.5 && X.hi[c] >= 0.5) return -1;
    return Math.max(0, dir > 0 ? X.hi[b] - 0.5 : 0.5 - X.lo[b]);
  }
  // (a box code, two stud walls meeting in one cell: its range across b, -1 along its whole axis; WP-STUDS5)
  if (code >= THIN_BOX) {
    const B = thinBox(code);
    if (!B || (B.lo[b] <= 0 && B.hi[b] >= 1)) return -1;
    return Math.max(0, dir > 0 ? B.hi[b] - 0.5 : 0.5 - B.lo[b]);
  }
  // (a span code, a coarse sample's: its axis and its slab's two faces from the cell's low side in SPAN_STEPS-ths; WP-STUDS3)
  if (code >= THIN_SPAN) {
    const c = code - THIN_SPAN;
    if (c % 3 !== b) return -1;
    const q = (c / 3) | 0, lo = (q % (SPAN_STEPS + 1)) / SPAN_STEPS, hi = ((q / (SPAN_STEPS + 1)) | 0) / SPAN_STEPS;
    return Math.max(0, dir > 0 ? hi - 0.5 : 0.5 - lo);
  }
  const c = code - 1;
  if (c % 3 !== b) return -1;
  const side = (((c / 3) | 0) % 3) - 1, t = (((c / 9) | 0) + 1) / THIN_STEPS;
  const o = (side * (1 - t)) / 2;
  // (a face past its sample's middle, a slab against its cell's other side: as far in as the middle, WP-STUDS3)
  return Math.max(0, dir > 0 ? o + t / 2 : t / 2 - o);
}

/** Codes from here up are span codes (THIN_SPAN + axis + 3 · (lo + 33 · hi), lo and hi in SPAN_STEPS-ths of the cell). */
export const THIN_SPAN = 256;
/** A span code's steps (even: a coarse cell's middle, where its fine halves meet, is one). */
export const SPAN_STEPS = 32;

/**
 * Codes from here up are box codes (WP-STUDS5: two stud walls meeting in one cell, a corner or a T; render/thinVoxels.js
 * thinCode from world.wallSpan's box, sim/failure.js wallBoxOf): whole along one axis (free), across each of the other
 * two a range reaching one side of the cell at least: THIN_BOX + free + 3 · (r₁ + 64 · r₂), r₁ the lower axis's, a
 * range r 0..31 [r, 32] in SPAN_STEPS-ths, 33..63 [0, r - 32] (sim/failure.js WALL_BOX's layout). Under 65536.
 */
export const THIN_BOX = 4096;
const BOX_RANGES = 64;
const boxRangeOf = (r) => (r <= SPAN_STEPS ? [r / SPAN_STEPS, 1] : [0, (r - SPAN_STEPS) / SPAN_STEPS]);
/** A box code's { free, lo: [3], hi: [3] } (shares of the cell each way), or null (not a box code). */
export function thinBox(code) {
  if (!(code >= THIN_BOX)) return null;
  const c = code - THIN_BOX, free = c % 3, q = (c / 3) | 0;
  const r1 = q % BOX_RANGES, r2 = (q / BOX_RANGES) | 0;
  if (r2 >= BOX_RANGES) return null;
  const lo = [0, 0, 0], hi = [1, 1, 1];
  const b1 = free === 0 ? 1 : 0, b2 = free === 2 ? 1 : 2;
  [lo[b1], hi[b1]] = boxRangeOf(r1);
  [lo[b2], hi[b2]] = boxRangeOf(r2);
  return { free, lo, hi };
}
/**
 * Codes from here up are cross codes (WP-STUDS6: four stud walls meeting in one cell; render/thinVoxels.js thinCode
 * from world.wallSpan's cross, sim/failure.js WALL_CROSS's layout): a plus whole along free, across each of the other
 * two axes b its arm thin across b from lo to hi (reaching neither side, in CROSS_STEPS-ths: a pair number 0..104 of
 * 1 ≤ L < H ≤ 15, L by L, H by H): THIN_CROSS + free + 3 · (p₁ + 105 · p₂). 16384 to 49458.
 */
export const THIN_CROSS = THIN_BOX + 3 * BOX_RANGES * BOX_RANGES;
export const CROSS_STEPS = 16;
const PAIRS = [];
const PAIR = new Int16Array((CROSS_STEPS + 1) * (CROSS_STEPS + 1)).fill(-1);
for (let L = 1; L < CROSS_STEPS; L++) for (let H = L + 1; H < CROSS_STEPS; H++) (PAIR[L * (CROSS_STEPS + 1) + H] = PAIRS.length), PAIRS.push([L, H]);
const NPAIR = PAIRS.length;
/** A cross code's { free, lo: [3], hi: [3] } (free whole; each other axis its arm's range), or null (not a cross code). */
export function thinCross(code) {
  if (!(code >= THIN_CROSS)) return null;
  const c = code - THIN_CROSS, free = c % 3, q = (c / 3) | 0, p1 = q % NPAIR, p2 = (q / NPAIR) | 0;
  if (p2 >= NPAIR) return null;
  const lo = [0, 0, 0], hi = [1, 1, 1];
  const b1 = free === 0 ? 1 : 0, b2 = free === 2 ? 1 : 2;
  [lo[b1], hi[b1]] = PAIRS[p1].map((v) => v / CROSS_STEPS);
  [lo[b2], hi[b2]] = PAIRS[p2].map((v) => v / CROSS_STEPS);
  return { free, lo, hi };
}
/** A cross whole along free, its arms' ranges lo[b]..hi[b] across the other two (rounded outward) as a code, or 0. */
export function thinCrossCode(free, lo, hi) {
  if (!(free >= 0 && free <= 2)) return 0;
  const pair = (l, h) => {
    const L = Math.max(0, Math.floor(l * CROSS_STEPS + 1e-6)), H = Math.min(CROSS_STEPS, Math.max(L + 1, Math.ceil(h * CROSS_STEPS - 1e-6)));
    return L >= 1 && H <= CROSS_STEPS - 1 ? PAIR[L * (CROSS_STEPS + 1) + H] : -1;
  };
  const b1 = free === 0 ? 1 : 0, b2 = free === 2 ? 1 : 2;
  const p1 = pair(lo[b1], hi[b1]), p2 = pair(lo[b2], hi[b2]);
  return p1 < 0 || p2 < 0 ? 0 : THIN_CROSS + free + 3 * (p1 + NPAIR * p2);
}
/** A thin code's shape each way: { lo: [3], hi: [3] } (a slab: whole along its other two axes), or null (a whole cube; a cross: thinCross). */
export function thinShape(code) {
  const B = thinBox(code);
  if (B) return { lo: B.lo, hi: B.hi };
  const sp = thinSpan(code);
  if (!sp) return null;
  const lo = [0, 0, 0], hi = [1, 1, 1];
  lo[sp.a] = sp.lo;
  hi[sp.a] = sp.hi;
  return { lo, hi };
}
/**
 * A shape { lo: [3], hi: [3] } (shares of the cell) as a code: thin one way a span code, two ways a box code (each
 * range reaching a side of the cell), else 0 (whole, or no code for it).
 */
export function thinShapeCode(lo, hi) {
  const L = [0, 1, 2].map((b) => Math.max(0, Math.floor(lo[b] * SPAN_STEPS + 1e-6)));
  const H = [0, 1, 2].map((b) => Math.min(SPAN_STEPS, Math.max(L[b] + 1, Math.ceil(hi[b] * SPAN_STEPS - 1e-6))));
  const thin = [0, 1, 2].filter((b) => L[b] > 0 || H[b] < SPAN_STEPS);
  if (thin.length === 1) {
    const a = thin[0];
    return THIN_SPAN + a + 3 * (L[a] + (SPAN_STEPS + 1) * H[a]);
  }
  if (thin.length !== 2) return 0;
  const r = thin.map((b) => (H[b] >= SPAN_STEPS ? (L[b] < SPAN_STEPS ? L[b] : -1) : L[b] <= 0 ? SPAN_STEPS + H[b] : -1));
  if (r[0] < 0 || r[1] < 0) return 0;
  return THIN_BOX + (3 - thin[0] - thin[1]) + 3 * (r[0] + BOX_RANGES * r[1]);
}

/** A thin code's slab along its axis: { a, lo, hi } (shares of the cell from its low side), or null (a whole cube; a box code: thinBox). */
export function thinSpan(code) {
  if (!code || code >= THIN_BOX) return null;
  if (code >= THIN_SPAN) {
    const c = code - THIN_SPAN, q = (c / 3) | 0;
    return { a: c % 3, lo: (q % (SPAN_STEPS + 1)) / SPAN_STEPS, hi: ((q / (SPAN_STEPS + 1)) | 0) / SPAN_STEPS };
  }
  const c = code - 1;
  const side = (((c / 3) | 0) % 3) - 1, t = (((c / 9) | 0) + 1) / THIN_STEPS;
  const o = (side * (1 - t)) / 2;
  return { a: c % 3, lo: 0.5 + o - t / 2, hi: 0.5 + o + t / 2 };
}

/**
 * A coarse sample's slab from the 2³ fine samples under it (WP-STUDS3): solid(k), code(k) for k = dx + 2·dy + 4·dz.
 * A whole cube (0) if any solid one is; else the axis most of them are thin across, and the span from the lowest
 * face to the highest of those along it (the others, thin another way, a stud in a wall's gap, left out), as a span
 * code (THIN_SPAN). None solid: 0.
 */
export function coarseThinCell(solid, code) {
  let na = 0, nb = 0, nc = 0, any = false, box = false, cross = false;
  for (let k = 0; k < 8; k++) {
    if (!solid(k)) continue;
    const t = code(k);
    if (!t) return 0;
    any = true;
    if (t >= THIN_BOX) {
      box = true;
      if (t >= THIN_CROSS) cross = true;
      continue;
    }
    const a = t >= THIN_SPAN ? (t - THIN_SPAN) % 3 : (t - 1) % 3;
    if (a === 0) na++;
    else if (a === 1) nb++;
    else nc++;
  }
  if (!any) return 0;
  // (a cross among them, four walls meeting: the cross round them all, else a whole cube as before; WP-STUDS6)
  if (cross) return coarseCross(solid, code);
  // (a box among them, two walls meeting: the box round them all, else folded as spans below; WP-STUDS5)
  if (box) {
    const c = coarseBox(solid, code);
    if (c) return c;
  }
  const a = na >= nb && na >= nc ? 0 : nb >= nc ? 1 : 2;
  let lo = 1, hi = 0;
  for (let k = 0; k < 8; k++) {
    if (!solid(k)) continue;
    const sp = thinSpan(code(k));
    if (!sp || sp.a !== a) continue;
    const d = (k >> a) & 1;
    lo = Math.min(lo, (d + sp.lo) / 2);
    hi = Math.max(hi, (d + sp.hi) / 2);
  }
  if (lo > hi) return 0;
  const L = Math.max(0, Math.floor(lo * SPAN_STEPS + 1e-6)), H = Math.min(SPAN_STEPS, Math.max(L + 1, Math.ceil(hi * SPAN_STEPS - 1e-6)));
  if (L === 0 && H === SPAN_STEPS) return 0;
  return THIN_SPAN + a + 3 * (L + (SPAN_STEPS + 1) * H);
}

/**
 * coarseThinCell's fold where a fine sample is a box code (two stud walls meeting in one cell; WP-STUDS5): across each
 * axis some solid one is thin across, the range from the lowest face to the highest of all of them (one whole that
 * way: its half of the coarse cell); along the others whole. A span or a box code, or 0 (none fits: folded as spans).
 */
function coarseBox(solid, code) {
  const S = [];
  const thinOn = [false, false, false];
  for (let k = 0; k < 8; k++) {
    if (!solid(k)) continue;
    const s = thinShape(code(k));
    S.push([k, s]);
    for (let b = 0; b < 3; b++) if (s.lo[b] > 0 || s.hi[b] < 1) thinOn[b] = true;
  }
  const lo = [0, 0, 0], hi = [1, 1, 1];
  for (let b = 0; b < 3; b++) {
    if (!thinOn[b]) continue;
    let l = 1, u = 0;
    for (const [k, s] of S) {
      const d = (k >> b) & 1;
      l = Math.min(l, (d + s.lo[b]) / 2);
      u = Math.max(u, (d + s.hi[b]) / 2);
    }
    lo[b] = l;
    hi[b] = u;
  }
  return thinShapeCode(lo, hi);
}

/**
 * coarseThinCell's fold where a fine sample is a cross code (four stud walls meeting in one cell; WP-STUDS6): whole
 * along the cross's free axis; across each of the other two the arm from the lowest face to the highest of every solid
 * sample's part thin across it (a cross's arm, a span's slab, a box's range that is not whole), in the coarse cell.
 * A cross code, or 0 (a sample thin along the free axis or a box turned another way, an axis none is thin across, or
 * a range reaching the coarse cell's side: a whole cube, as before).
 */
function coarseCross(solid, code) {
  let free = -1;
  for (let k = 0; k < 8 && free < 0; k++) if (solid(k) && code(k) >= THIN_CROSS) free = thinCross(code(k))?.free ?? -1;
  if (free < 0) return 0;
  const lo = [1, 0, 1], hi = [0, 1, 0];
  lo[free] = 0;
  hi[free] = 1;
  const add = (k, b, l, u) => {
    const d = (k >> b) & 1;
    lo[b] = Math.min(lo[b], (d + l) / 2);
    hi[b] = Math.max(hi[b], (d + u) / 2);
  };
  for (let k = 0; k < 8; k++) {
    if (!solid(k)) continue;
    const t = code(k), X = thinCross(t);
    if (X) {
      if (X.free !== free) return 0;
      for (let b = 0; b < 3; b++) if (b !== free) add(k, b, X.lo[b], X.hi[b]);
      continue;
    }
    const s = thinShape(t);
    if (!s) return 0;
    if (s.lo[free] > 0 || s.hi[free] < 1) return 0;
    for (let b = 0; b < 3; b++) if (b !== free && (s.lo[b] > 0 || s.hi[b] < 1)) add(k, b, s.lo[b], s.hi[b]);
  }
  for (let b = 0; b < 3; b++) if (lo[b] > hi[b]) return 0;
  return thinCrossCode(free, lo, hi);
}

/**
 * A coarse chunk's thin codes from the fine samples' (fine, fineThin: the fine box's, fn = 2 × n), in coarseSamples'
 * layout: coarseThinCell over each 2³. → Uint16Array, or null (none thin).
 */
export function coarseThin(fine, fineThin, fn, n) {
  const out = new Uint16Array(n[0] * n[1] * n[2]);
  const fx = fn[0], fxy = fn[0] * fn[1];
  let any = 0, base = 0;
  const at = (k) => base + (k & 1) + fx * ((k >> 1) & 1) + fxy * ((k >> 2) & 1);
  const solid = (k) => fine[at(k)] !== 0, code = (k) => fineThin[at(k)];
  for (let z = 0, j = 0; z < n[2]; z++)
    for (let y = 0; y < n[1]; y++)
      for (let x = 0; x < n[0]; x++, j++) {
        base = 2 * x + fx * 2 * y + fxy * 2 * z;
        // (only where a fine one is thin: most of the world is whole)
        if (!(fineThin[base] | fineThin[base + 1] | fineThin[base + fx] | fineThin[base + fx + 1] | fineThin[base + fxy] | fineThin[base + fxy + 1] | fineThin[base + fxy + fx] | fineThin[base + fxy + fx + 1])) continue;
        if ((out[j] = coarseThinCell(solid, code))) any++;
      }
  return any ? out : null;
}

export function meshChunk(sample, box, opts = {}) {
  const [x0, y0, z0, x1, y1, z1] = box;
  const sharpOf = opts.sharpOf ?? (() => 0);
  const h = (opts.h ?? 1) * (opts.step ?? 1);
  const gx0 = x0 - M, gy0 = y0 - M, gz0 = z0 - M;
  const nx = x1 - x0 + 2 * M + 1, ny = y1 - y0 + 2 * M + 1, nz = z1 - z0 + 2 * M + 1;
  const nxy = nx * ny;
  const NN = nxy * nz;
  const mat = new Uint16Array(NN);
  const occ = new Float32Array(NN);
  // (the samples laid as ground: a terrain's paving; made on the first one)
  let laid = null;
  // (thin samples, a sheet of the failure rule drawn at its thickness: opts.thinAt(x, y, z) → thinCode's byte; WP-STUDS2)
  const thinAt = opts.thinAt ?? null;
  const thin = thinAt ? new Uint16Array(NN) : null;
  let any = 0;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        let m = sample(gx0 + x, gy0 + y, gz0 + z);
        const i = x + nx * (y + ny * z);
        if (m & LAID_GROUND) {
          (laid ??= new Uint8Array(NN))[i] = 1;
          m &= MAT_BITS;
        }
        mat[i] = m;
        if (m) {
          occ[i] = 1;
          any++;
          if (thin) thin[i] = thinAt(gx0 + x, gy0 + y, gz0 + z);
        }
      }
  if (!any || any === NN) return null;
  const B3 = boxBlur(occ, nx, ny, nz, 1);
  const B5 = boxBlur(occ, nx, ny, nz, 2);
  const L = (gx, gy, gz) => gx - gx0 + nx * (gy - gy0 + ny * (gz - gz0));
  const solid = (gx, gy, gz) => occ[L(gx, gy, gz)] > 0;

  // trilinear sample of a field at a point in sample coordinates
  const tri = (F, px, py, pz) => {
    let fx = px - gx0, fy = py - gy0, fz = pz - gz0;
    fx = Math.max(0, Math.min(nx - 1.001, fx));
    fy = Math.max(0, Math.min(ny - 1.001, fy));
    fz = Math.max(0, Math.min(nz - 1.001, fz));
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const tx = fx - ix, ty = fy - iy, tz = fz - iz;
    const i = ix + nx * (iy + ny * iz);
    const c00 = F[i] + (F[i + 1] - F[i]) * tx;
    const c10 = F[i + nx] + (F[i + nx + 1] - F[i + nx]) * tx;
    const c01 = F[i + nxy] + (F[i + nxy + 1] - F[i + nxy]) * tx;
    const c11 = F[i + nxy + nx] + (F[i + nxy + nx + 1] - F[i + nxy + nx]) * tx;
    const c0 = c00 + (c10 - c00) * ty;
    const c1 = c01 + (c11 - c01) * ty;
    return c0 + (c1 - c0) * tz;
  };
  // the outward normal (down the density) at a point
  const grad = (F, px, py, pz, out) => {
    out[0] = tri(F, px - 0.5, py, pz) - tri(F, px + 0.5, py, pz);
    out[1] = tri(F, px, py - 0.5, pz) - tri(F, px, py + 0.5, pz);
    out[2] = tri(F, px, py, pz - 0.5) - tri(F, px, py, pz + 0.5);
    const l = Math.hypot(out[0], out[1], out[2]);
    if (l > 1e-6) {
      out[0] /= l;
      out[1] /= l;
      out[2] /= l;
      return true;
    }
    return false;
  };

  // is the crossing from solid sample s to its empty neighbour s+d on a face, or a box's edge or
  // corner? Every sideways neighbour pair is flat (solid beside solid, empty beside empty) or
  // convex (both empty): nothing solid stands beyond it as on a step
  const boxy = (sx, sy, sz, dx, dy, dz) => {
    for (let a = 0; a < 3; a++) {
      if ((a === 0 && dx) || (a === 1 && dy) || (a === 2 && dz)) continue;
      for (const sg of [-1, 1]) {
        const ox = a === 0 ? sg : 0, oy = a === 1 ? sg : 0, oz = a === 2 ? sg : 0;
        if (solid(sx + dx + ox, sy + dy + oy, sz + dz + oz)) return false;
      }
    }
    return true;
  };
  // the ground's height field (opts.groundOf(mat): soil, sand, grass, gravel; not rock, a wall or a
  // floor standing on it): per column (gx, gz) near the height y, the top of its ground, in sample coordinates (the
  // surface half a sample over the top sample); a column solid or empty through the whole range
  // reaches past it (null: the field is not a ground there)
  const groundOf = opts.groundOf ?? null;
  const smoothSolid = new Uint8Array(groundOf ? NN : 0);
  if (groundOf) {
    const sm = new Map();
    for (let i = 0; i < NN; i++) {
      const m = mat[i];
      if (!m) continue;
      let v = sm.get(m);
      if (v === undefined) sm.set(m, (v = groundOf(m) ? 1 : 0));
      smoothSolid[i] = v || (laid ? laid[i] : 0);
    }
  }
  const GR = GROUND_R;
  // (the columns beyond the margin read through sample(): the field the same in every chunk; each
  // column's top near a height found once)
  const RAMP = opts.ramp ?? GROUND_RAMP;
  const GE = GR + RAMP + 2;
  const TW = nx + 2 * GE, TD = nz + 2 * GE;
  const topsY = groundOf ? new Int32Array(TW * TD).fill(-1 << 30) : null;
  const topsV = groundOf ? new Float32Array(TW * TD) : null;
  const rampY = groundOf ? new Int32Array(TW * TD).fill(-1 << 30) : null;
  const rampV = groundOf ? new Float32Array(TW * TD) : null;
  const isGround = (gx, gy, gz) => {
    if (gx >= gx0 && gy >= gy0 && gz >= gz0 && gx < gx0 + nx && gy < gy0 + ny && gz < gz0 + nz) return smoothSolid[L(gx, gy, gz)] === 1;
    const m = sample(gx, gy, gz);
    return !!m && (!!(m & LAID_GROUND) || !!groundOf(m));
  };
  const colTop = (gx, gz, yc) => {
    const key = gx - gx0 + GE + TW * (gz - gz0 + GE);
    if (topsY[key] === yc) return topsV[key];
    let t = NaN;
    let above = isGround(gx, yc + GR + 1, gz);
    for (let y = yc + GR; y >= yc - GR; y--) {
      const g = isGround(gx, y, gz);
      if (g && !above) {
        t = y + 0.5;
        break;
      }
      above = g;
    }
    topsY[key] = yc;
    topsV[key] = t;
    return t;
  };
  // a column's top on the ramp of its terrace (groundRamp): from the next column down along x or z
  // (one voxel lower) to the next one up, its height rising linearly from half a voxel under its top
  // to half a voxel over it; a column with no such edges near (flat ground, a ridge, a cliff) its top
  // (render and the wheels the same rule: sim/groundRamp.js terraceRamp)
  let rampYc = 0;
  const topAtYc = (x, z) => colTop(x, z, rampYc);
  const rampTop = (gx, gz, yc) => {
    const key = gx - gx0 + GE + TW * (gz - gz0 + GE);
    if (rampY[key] === yc) return rampV[key];
    rampYc = yc;
    const t = colTop(gx, gz, yc);
    const o = t === t ? terraceRamp(topAtYc, gx, gz, RAMP) : NaN;
    const r = o === o ? t + o : t;
    rampY[key] = yc;
    rampV[key] = r;
    return r;
  };
  // is the cell at (vx, vy, vz) a one-voxel step of the ground (the four columns round it with a top
  // near, no two more than a voxel apart)? A riser of a gentle slope's terraces, not a cliff or a wall
  const oneStep = (vx, vy, vz) => {
    const yc = Math.round(vy), x0 = Math.floor(vx), z0 = Math.floor(vz);
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 4; k++) {
      const t = colTop(x0 + (k & 1), z0 + (k >> 1), yc);
      if (!(t === t)) return false;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    return hi - lo <= 1;
  };
  // [height, dh/dx, dh/dz] at (vx, vz) near vy: a gaussian over (2·GR+1)² columns (vx, vy, vz the
  // surface-nets vertex, in its cell: the window inside the margin, the same in a neighbouring chunk)
  const groundHeight = (vx, vy, vz) => {
    const yc = Math.round(vy), cxr = Math.round(vx), czr = Math.round(vz);
    let sw = 0, swh = 0, swx = 0, swz = 0, swhx = 0, swhz = 0;
    const i2s = 1 / (2 * GROUND_SIGMA * GROUND_SIGMA);
    // (the gaussian separable: its factors along x and z once per vertex)
    for (let d = -GR; d <= GR; d++) {
      const ex = cxr + d - vx, ez = czr + d - vz;
      WX[d + GR] = Math.exp(-ex * ex * i2s);
      WZ[d + GR] = Math.exp(-ez * ez * i2s);
    }
    for (let dz = -GR; dz <= GR; dz++) {
      for (let dx = -GR; dx <= GR; dx++) {
        const gx = cxr + dx, gz = czr + dz;
        const t = rampTop(gx, gz, yc);
        if (!(t === t)) continue;
        const ex = gx - vx, ez = gz - vz;
        const w = WX[dx + GR] * WZ[dz + GR];
        sw += w;
        swh += w * t;
        // (the weights' derivative along x, z: w · (gx - vx) / σ²)
        const wx = w * ex * 2 * i2s, wz = w * ez * 2 * i2s;
        swx += wx;
        swz += wz;
        swhx += wx * t;
        swhz += wz * t;
      }
    }
    if (sw < 0.55 * GROUND_W) return null; // (too few columns with a top near here: a cliff, an overhang)
    const hgt = swh / sw;
    return [hgt, (swhx * sw - swh * swx) / (sw * sw), (swhz * sw - swh * swz) / (sw * sw)];
  };
  // cells: [x0-1, x1-1] × ...; their vertex ids cached
  const cx0 = x0 - 1, cy0 = y0 - 1, cz0 = z0 - 1;
  const cnx = x1 - x0 + 1, cny = y1 - y0 + 1, cnz = z1 - z0 + 1;
  const cache = new Int32Array(cnx * cny * cnz).fill(-1);
  const pos = [];
  const nrm = [];
  const shp = [];
  const aoA = [];
  const vmat = [];
  const cells = [];
  const g = [0, 0, 0];
  const cnt = new Map();
  const vert = (cx, cy, cz) => {
    const key = cx - cx0 + cnx * (cy - cy0 + cny * (cz - cz0));
    const c = cache[key];
    if (c !== -1) return c;
    let mask = 0;
    for (let k = 0; k < 8; k++) if (solid(cx + (k & 1), cy + ((k >> 1) & 1), cz + ((k >> 2) & 1))) mask |= 1 << k;
    if (mask === 0 || mask === 255) {
      cache[key] = -2;
      return -2;
    }
    // the cell's material: the most common of its solid samples; its sharpness
    cnt.clear();
    let best = 0;
    let bestN = 0;
    for (let k = 0; k < 8; k++) {
      if (!((mask >> k) & 1)) continue;
      const m = mat[L(cx + (k & 1), cy + ((k >> 1) & 1), cz + ((k >> 2) & 1))];
      const n = (cnt.get(m) ?? 0) + 1;
      cnt.set(m, n);
      if (n > bestN) {
        bestN = n;
        best = m;
      }
    }
    // (the ground's: of its materials, or laid as ground (LAID_GROUND: a terrain's paving), smooth as earth is)
    let onField = false;
    if (groundOf)
      for (let k = 0; k < 8 && !onField; k++) {
        if (!((mask >> k) & 1)) continue;
        const i = L(cx + (k & 1), cy + ((k >> 1) & 1), cz + ((k >> 2) & 1));
        if (mat[i] === best && smoothSolid[i] === 1) onField = true;
      }
    const s = onField && laid ? 0 : Math.max(0, Math.min(1, sharpOf(best)));
    // smooth: the mean of the crossings of the 5³ density on the cell's edges
    let ax = 0, ay = 0, az = 0, an = 0;
    // sharp: the planes at the crossings' midpoints (normals of the 3³ density)
    let a00 = 0, a01 = 0, a02 = 0, a11 = 0, a12 = 0, a22 = 0, b0 = 0, b1 = 0, b2 = 0;
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < 8; k++)
      for (let b = 0; b < 3; b++) {
        const j = k | (1 << b);
        if (j === k) continue;
        const sk = (mask >> k) & 1;
        if (sk === ((mask >> j) & 1)) continue;
        const kx = cx + (k & 1), ky = cy + ((k >> 1) & 1), kz = cz + ((k >> 2) & 1);
        const jx = cx + (j & 1), jy = cy + ((j >> 1) & 1), jz = cz + ((j >> 2) & 1);
        // (from the solid end to the empty one)
        const [sx, sy, sz, ex, ey, ez] = sk ? [kx, ky, kz, jx, jy, jz] : [jx, jy, jz, kx, ky, kz];
        const bs = B5[L(sx, sy, sz)], be = B5[L(ex, ey, ez)];
        let t = 0.5;
        if (bs > 0.5 && be < 0.5) t = Math.max(0.08, Math.min(0.92, (bs - 0.5) / (bs - be)));
        // (a thin solid across this edge: its face where its slab ends, not halfway; render/thinVoxels.js thinCode)
        const tf = thin ? thinFace(thin[L(sx, sy, sz)], b, (ex - sx) + (ey - sy) + (ez - sz)) : -1;
        if (tf >= 0) t = Math.max(0.02, tf);
        ax += sx + (ex - sx) * t;
        ay += sy + (ey - sy) * t;
        az += sz + (ez - sz) * t;
        an++;
        const tm = tf >= 0 ? t : 0.5;
        const px = sx + (ex - sx) * tm, py = sy + (ey - sy) * tm, pz = sz + (ez - sz) * tm;
        mx += px;
        my += py;
        mz += pz;
        if (s > 0) {
          // (a face, or the edge or corner of a box: its axis; a staircase: the blurred density's slope)
          if (boxy(sx, sy, sz, ex - sx, ey - sy, ez - sz) || !grad(B3, px, py, pz, g)) {
            g[0] = ex - sx;
            g[1] = ey - sy;
            g[2] = ez - sz;
          } else snapAxis(g);
          const d = g[0] * px + g[1] * py + g[2] * pz;
          a00 += g[0] * g[0];
          a01 += g[0] * g[1];
          a02 += g[0] * g[2];
          a11 += g[1] * g[1];
          a12 += g[1] * g[2];
          a22 += g[2] * g[2];
          b0 += g[0] * d;
          b1 += g[1] * d;
          b2 += g[2] * d;
        }
      }
    let vx = ax / an, vy = ay / an, vz = az / an;
    const ux = vx, uy = vy, uz = vz; // (the surface-nets vertex: in its cell, the same in both chunks at a seam)
    // smooth: onto the surface of the 5³ density (where it is 0.5) along its gradient, within
    // ±RELAX (found by bisection; none there, as on a feature thinner than the blur: as it was)
    if (s < 1 && grad(B5, vx, vy, vz, g)) {
      let lo = -RELAX, hi = RELAX;
      if (tri(B5, vx + g[0] * lo, vy + g[1] * lo, vz + g[2] * lo) > 0.5 && tri(B5, vx + g[0] * hi, vy + g[1] * hi, vz + g[2] * hi) < 0.5) {
        for (let it = 0; it < 7; it++) {
          const mid = (lo + hi) / 2;
          if (tri(B5, vx + g[0] * mid, vy + g[1] * mid, vz + g[2] * mid) > 0.5) lo = mid;
          else hi = mid;
        }
        const tt = (lo + hi) / 2; // (a vertex between smooth and sharp: its share, below)
        vx += g[0] * tt;
        vy += g[1] * tt;
        vz += g[2] * tt;
      }
    }
    if (s > 0) {
      mx /= an;
      my /= an;
      mz /= an;
      // (solved about the mass point, pulled to it a little: a flat face's vertex stays central)
      const lam = 0.05 * an;
      const r0 = b0 - (a00 * mx + a01 * my + a02 * mz);
      const r1 = b1 - (a01 * mx + a11 * my + a12 * mz);
      const r2 = b2 - (a02 * mx + a12 * my + a22 * mz);
      const d = solve3(a00 + lam, a01, a02, a11 + lam, a12, a22 + lam, r0, r1, r2);
      let qx = mx + d[0], qy = my + d[1], qz = mz + d[2];
      qx = Math.max(cx + 0.02, Math.min(cx + 0.98, qx));
      qy = Math.max(cy + 0.02, Math.min(cy + 0.98, qy));
      qz = Math.max(cz + 0.02, Math.min(cz + 0.98, qz));
      vx += (qx - vx) * s;
      vy += (qy - vy) * s;
      vz += (qz - vz) * s;
    }
    // the ground (smooth, facing up): onto a height field blurred over 17×17 columns (terraces of
    // voxel steps, which the 5³ blur and its relaxing leave as rounded steps, become the slope);
    // its normal the field's
    let hn = null;
    let dyG = 0; // (how far the ground field moved it up or down)
    // (a crust two voxels thick, a beach laid over nothing: its 5³ density has no slope up through it; the 3³ has)
    const onGround = onField && (grad(B5, vx, vy, vz, g) || grad(B3, vx, vy, vz, g));
    if (onGround && g[1] > 0.5) {
      const H = groundHeight(ux, uy, uz);
      if (H) {
        const k = smooth01((g[1] - 0.5) / 0.35);
        dyG = Math.max(-GROUND_MOVE, Math.min(GROUND_MOVE, H[0] - vy)) * k;
        vy += dyG;
        hn = [-H[1], 1, -H[2]];
        const l = Math.hypot(hn[0], 1, hn[2]);
        hn = [hn[0] / l, 1 / l, hn[2] / l, k];
      }
    } else if (onGround && g[1] > -0.3 && oneStep(ux, uy, uz)) {
      // a terrace's riser, one voxel high: onto the field as well (left where it was, a little face
      // standing under the ramp: a crease along a beach at each terrace's edge, dark in its occlusion)
      const H = groundHeight(ux, uy, uz);
      if (H && Math.abs(H[0] - vy) <= 1.2) {
        dyG = H[0] - vy;
        vy = H[0];
        const l = Math.hypot(H[1], 1, H[2]);
        hn = [-H[1] / l, 1 / l, -H[2] / l, 1];
      }
    }
    const id = pos.length / 3;
    // (positions: sample i sits at the centre of voxel i, (i + 0.5) voxels from the origin)
    pos.push((vx + 0.5) * h, (vy + 0.5) * h, (vz + 0.5) * h);
    if (!grad(B5, vx, vy, vz, g)) grad(B3, vx, vy, vz, g);
    if (hn) {
      g[0] += (hn[0] - g[0]) * hn[3];
      g[1] += (hn[1] - g[1]) * hn[3];
      g[2] += (hn[2] - g[2]) * hn[3];
      const l = Math.hypot(g[0], g[1], g[2]) || 1;
      g[0] /= l;
      g[1] /= l;
      g[2] /= l;
    }
    nrm.push(g[0], g[1], g[2]);
    shp.push(s);
    // occlusion: the density a voxel and a half out along the normal (0.25 or so on an open
    // flat face; more in a corner or a crevice); for the ground laid onto its field, from where its
    // voxels' surface is and a voxel further out (from the ramp, sunk under a terrace's tread, the
    // probe found the tread over it, and a voxel and a half out the riser at a terrace's edge: dark
    // down each terrace or along each edge, a sharp line along a beach); a wall or a rock standing
    // on it still reaches that far
    const out = 1.5 + (hn ? hn[3] : 0);
    const o = tri(B5, vx + g[0] * out, vy - dyG + g[1] * out, vz + g[2] * out);
    aoA.push(Math.max(0, Math.min(1, 1 - (o - 0.18) * 2.2)));
    vmat.push(best);
    cells.push(cx, cy, cz);
    cache[key] = id;
    return id;
  };
  const idx = [];
  // each triangle's face voxel's material: a quad is one voxel's face, the solid sample's of its edge
  // (render/worldSurface.js: a pane drawn on its own faces, not by its corners' majority)
  const fmat = [];
  const quad = (a, b, c, d, flip, fm) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // (split along the shorter diagonal: the smoother of the two)
    const d02 = dist2(pos, a, c), d13 = dist2(pos, b, d);
    if (d02 <= d13) {
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    } else if (flip) idx.push(a, d, b, b, d, c);
    else idx.push(a, b, d, b, c, d);
    fmat.push(fm, fm);
  };
  const matAt = (gx, gy, gz) => mat[L(gx, gy, gz)];
  for (let z = z0; z < z1; z++)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const s = solid(x, y, z);
        if (s !== solid(x + 1, y, z)) quad(vert(x, y - 1, z - 1), vert(x, y, z - 1), vert(x, y, z), vert(x, y - 1, z), !s, s ? matAt(x, y, z) : matAt(x + 1, y, z));
        if (s !== solid(x, y + 1, z)) quad(vert(x - 1, y, z - 1), vert(x - 1, y, z), vert(x, y, z), vert(x, y, z - 1), !s, s ? matAt(x, y, z) : matAt(x, y + 1, z));
        if (s !== solid(x, y, z + 1)) quad(vert(x - 1, y - 1, z), vert(x, y - 1, z), vert(x, y, z), vert(x - 1, y, z), !s, s ? matAt(x, y, z) : matAt(x, y, z + 1));
      }
  if (!idx.length) return null;
  return {
    pos: Float32Array.from(pos),
    nrm: Float32Array.from(nrm),
    sharp: Float32Array.from(shp),
    ao: Float32Array.from(aoA),
    mat: Uint16Array.from(vmat),
    cell: Int32Array.from(cells),
    idx: Uint32Array.from(idx),
    fmat: Uint16Array.from(fmat),
  };
}

const dist2 = (p, a, b) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2;

/** A normal within ~20° of an axis put on it (a wall's face stays flat to its corner). */
function snapAxis(g) {
  const ax = Math.abs(g[0]), ay = Math.abs(g[1]), az = Math.abs(g[2]);
  const m = Math.max(ax, ay, az);
  if (m < 0.94) return;
  if (m === ax) g.splice(0, 3, Math.sign(g[0]), 0, 0);
  else if (m === ay) g.splice(0, 3, 0, Math.sign(g[1]), 0);
  else g.splice(0, 3, 0, 0, Math.sign(g[2]));
}

/** The symmetric 3×3 system [a00 a01 a02; a01 a11 a12; a02 a12 a22] x = b (Cramer). */
function solve3(a00, a01, a02, a11, a12, a22, b0, b1, b2) {
  const c00 = a11 * a22 - a12 * a12;
  const c01 = a02 * a12 - a01 * a22;
  const c02 = a01 * a12 - a02 * a11;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (Math.abs(det) < 1e-9) return [0, 0, 0];
  const c11 = a00 * a22 - a02 * a02;
  const c12 = a01 * a02 - a00 * a12;
  const c22 = a00 * a11 - a01 * a01;
  return [(c00 * b0 + c01 * b1 + c02 * b2) / det, (c01 * b0 + c11 * b1 + c12 * b2) / det, (c02 * b0 + c12 * b1 + c22 * b2) / det];
}

/** Box blur over (2r+1)³, separable, clamped at the borders. */
export function boxBlur(src, nx, ny, nz, r) {
  let a = Float32Array.from(src);
  let b = new Float32Array(src.length);
  const w = 1 / (2 * r + 1);
  const pass = (stride, n, count, outer) => {
    // run along one axis: for every line (outer index -> its start), a moving sum
    for (const start of outer()) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[start + Math.max(0, Math.min(n - 1, k)) * stride];
      for (let i = 0; i < n; i++) {
        b[start + i * stride] = s * w;
        s += a[start + Math.min(n - 1, i + r + 1) * stride] - a[start + Math.max(0, i - r) * stride];
      }
    }
    [a, b] = [b, a];
  };
  const nxy = nx * ny;
  pass(1, nx, 0, function* () {
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) yield nx * (y + ny * z);
  });
  pass(nx, ny, 0, function* () {
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) yield x + nxy * z;
  });
  pass(nxy, nz, 0, function* () {
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) yield x + nx * y;
  });
  return a;
}

/**
 * A coarse mesh's ground laid onto the fine ground (PLAN3 DK). Far chunks are meshed from samples of
 * 2³ voxels, each solid if any of its voxels is (render/worldSurface.js chunkSampler): the ground came
 * out up to a voxel higher than the fine mesh drew it, half a voxel on the mean. At a 1 m voxel the
 * far hills rose and fell by a metre as the camera came and went (the level of detail switching at
 * lodNear), and what lies on the fine ground (the snow, the grass) sank under them; the seams with
 * the fine chunks beside showed as dark ledges and slits of sky.
 *
 * Each vertex of the ground (a material of the height field, `isGround(mat)`) facing up is moved to
 * the fine ground's height there (`topAt(cx, cz)`: the top of the ground's column, m, or NaN for none),
 * bilinear between the four columns round it where they are one terrace's steps, and `sink` (m) under
 * it so the fine chunks beside win where the two overlap. Moved at most `reach` (m). In place (m.pos).
 * Returns the number of vertices moved.
 */
export function snapToGround(m, topAt, h, isGround, { reach = 2 * h, sink = 0.04 * h } = {}) {
  const { pos, nrm, mat } = m;
  const nv = pos.length / 3;
  let moved = 0;
  for (let v = 0; v < nv; v++) {
    const ny = nrm[v * 3 + 1];
    if (ny < 0.35 || !isGround(mat[v])) continue;
    const px = pos[v * 3] / h - 0.5, pz = pos[v * 3 + 2] / h - 0.5;
    const x0 = Math.floor(px), z0 = Math.floor(pz);
    const fx = px - x0, fz = pz - z0;
    const a = topAt(x0, z0), b = topAt(x0 + 1, z0), c = topAt(x0, z0 + 1), d = topAt(x0 + 1, z0 + 1);
    let H;
    if (a === a && b === b && c === c && d === d && Math.max(a, b, c, d) - Math.min(a, b, c, d) <= h * 1.01) H = (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
    else {
      const own = topAt(Math.round(px), Math.round(pz));
      if (own !== own) continue;
      H = own;
    }
    const y = pos[v * 3 + 1];
    const dy = H - sink - y;
    if (Math.abs(dy) > reach) continue;
    pos[v * 3 + 1] = y + dy * smooth01((ny - 0.35) / 0.35);
    moved++;
  }
  return moved;
}

const COS_SPLIT = Math.cos((35 * Math.PI) / 180);
/**
 * Flat triangles from a mesh: per corner (3 per triangle) its vertex (vert), position, normal and
 * the triangle's three materials (mats: the same three on each of its corners) with the corner's
 * place among them (corner 0, 1, 2). A sharp vertex's normal is the mean of the faces round it
 * within 35° of this face's (a crease); a smooth one's the density's.
 */
export function expandMesh(m) {
  const { pos, nrm, sharp, idx, mat } = m;
  const nt = idx.length / 3;
  const nv = pos.length / 3;
  const fn = new Float32Array(nt * 3);
  const fa = new Float32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z);
    fa[t] = l;
    if (l > 0) {
      x /= l;
      y /= l;
      z /= l;
    }
    fn[t * 3] = x;
    fn[t * 3 + 1] = y;
    fn[t * 3 + 2] = z;
  }
  // the triangles round each vertex
  const start = new Int32Array(nv + 1);
  for (let k = 0; k < idx.length; k++) start[idx[k] + 1]++;
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const fill = start.slice(0, nv);
  const ring = new Int32Array(idx.length);
  for (let k = 0; k < idx.length; k++) ring[fill[idx[k]]++] = (k / 3) | 0;
  const n = nt * 3;
  const out = { count: n, vert: new Uint32Array(n), position: new Float32Array(n * 3), normal: new Float32Array(n * 3), mats: new Uint16Array(n * 3), corner: new Uint8Array(n) };
  for (let t = 0; t < nt; t++)
    for (let e = 0; e < 3; e++) {
      const k = t * 3 + e;
      const v = idx[k];
      out.vert[k] = v;
      out.corner[k] = e;
      out.position[k * 3] = pos[v * 3];
      out.position[k * 3 + 1] = pos[v * 3 + 1];
      out.position[k * 3 + 2] = pos[v * 3 + 2];
      for (let q = 0; q < 3; q++) out.mats[k * 3 + q] = mat[idx[t * 3 + q]];
      let x, y, z;
      if (sharp[v] > 0.5) {
        x = y = z = 0;
        for (let r = start[v]; r < start[v + 1]; r++) {
          const f = ring[r];
          if (fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2] < COS_SPLIT) continue;
          x += fn[f * 3] * fa[f];
          y += fn[f * 3 + 1] * fa[f];
          z += fn[f * 3 + 2] * fa[f];
        }
      } else {
        x = nrm[v * 3];
        y = nrm[v * 3 + 1];
        z = nrm[v * 3 + 2];
        // (a density normal facing away from the face: the face's own)
        if (x * fn[t * 3] + y * fn[t * 3 + 1] + z * fn[t * 3 + 2] < 0.2) {
          x = fn[t * 3];
          y = fn[t * 3 + 1];
          z = fn[t * 3 + 2];
        }
      }
      const l = Math.hypot(x, y, z) || 1;
      out.normal[k * 3] = x / l;
      out.normal[k * 3 + 1] = y / l;
      out.normal[k * 3 + 2] = z / l;
    }
  return out;
}

/**
 * How far round a chunk's box meshChunk reads its samples (the blur's margin, and the ground's
 * columns GROUND_R each way of a vertex and their terraces' edges ramp further, a sample further
 * up and down): what a worker is sent.
 */
export const sampleMargin = (ramp = GROUND_RAMP) => GROUND_R + ramp + 3;
export const SAMPLE_MARGIN = sampleMargin();
/** The same up and down (the ground's columns are searched GROUND_R up and down, its ramps only across). */
export const SAMPLE_MARGIN_Y = GROUND_R + 3;

/**
 * meshChunk and expandMesh over samples given as an array (a worker's job, render/meshPool.js):
 * job = { box, step, h, sub: { o: [x, y, z] (its low corner), n: [nx, ny, nz], data (material ids,
 * x fastest), thin (optional: render/thinVoxels.js thinCode per sample, the same layout; a coarse chunk's per fine sample) }, sharp (per material 0..1), field (per material: 1 the ground's height field), ramp
 * (opts.ramp; GROUND_RAMP if none) }.
 * The same mesh as meshChunk over the world's own samples, as long as sub covers sampleMargin(ramp) (SAMPLE_MARGIN_Y up and down) round the
 * box (a read outside it throws). -> { m, e } or null (nothing there).
 */
/**
 * A coarse chunk's samples from the fine ones under it (fine: the fine box's size, 2 × n): each the topmost
 * solid of its 2³, the upper layer first (render/worldSurface.js chunkSampler's order; PLAN3 FU).
 */
export function coarseSamples(fine, fn, n) {
  const data = new fine.constructor(n[0] * n[1] * n[2]);
  const fx = fn[0], fxy = fn[0] * fn[1];
  for (let z = 0, k = 0; z < n[2]; z++)
    for (let y = 0; y < n[1]; y++)
      for (let x = 0; x < n[0]; x++, k++) {
        let m = 0;
        for (let dy = 1; dy >= 0 && !m; dy--)
          for (let dz = 0; dz < 2 && !m; dz++) {
            const i = 2 * x + fx * (2 * y + dy) + fxy * (2 * z + dz);
            m = fine[i] || fine[i + 1];
          }
        data[k] = m;
      }
  return data;
}

export function meshFromSamples(job) {
  const { box, step, h, sub, sharp, field, ramp } = job;
  const [ox, oy, oz] = sub.o;
  const [sx, sy, sz] = sub.n;
  // (a coarse chunk's fine samples sent as they are, made coarse here: in the worker, not on the page's thread)
  const D = sub.fine ? coarseSamples(sub.data, sub.fine, sub.n) : sub.data;
  const sample = (x, y, z) => {
    x -= ox;
    y -= oy;
    z -= oz;
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) throw new Error(`sample outside the job's samples (${x + ox}, ${y + oy}, ${z + oz})`);
    return D[x + sx * (y + sy * z)];
  };
  // (its thin samples: a fine chunk's render/thinVoxels.js thinCode, the same layout as its samples; a coarse one's
  // made from its fine samples' as its samples are, WP-STUDS3)
  const T = sub.thin ? (sub.fine ? coarseThin(sub.data, sub.thin, sub.fine, sub.n) : sub.thin) : null;
  const thinAt = T ? (x, y, z) => T[x - ox + sx * (y - oy + sy * (z - oz))] : null;
  const m = meshChunk(sample, box, { sharpOf: (mt) => sharp[mt], groundOf: (mt) => field[mt] === 1, h, step, ramp, thinAt });
  return m ? { m, e: expandMesh(m) } : null;
}
