import { FAILURE, wallSpanOf, wallBoxOf } from '../sim/failure.js';
import { MATERIALS } from '../sim/materials.js';
import { THIN_STEPS, THIN_SPAN, SPAN_STEPS, thinShapeCode } from './mesher.js';

/**
 * A thin voxel drawn at its thickness (FEAT-363 stage 3; docs/engine/physics/destruction.md). A sheet of the one failure
 * rule (sim/failure.js isSheet: a voxel filled less than its cell, h · dens ≤ 6 cm: plasterboard, a plaster skin, a
 * board, a pane, a tile, a sheet of metal) was drawn a whole cube; it is drawn as a slab of its thickness across its
 * plane, and round a hole punched in it (w.torn, sim/crush.js ramStructure) its edge torn: each cell on the hole's side
 * drawn short of it by a ragged share. Pure (no three.js): render/voxels.js reads it for its instances' matrices, the
 * same for WebGL and WebGPU, no more instances than before.
 *
 *   sheetAt(w, i)        is voxel i a sheet (drawn thin when its plane is found)
 *   thinCell(w, i, out?) → null (a whole cube) or { s: [sx, sy, sz] (share of h each way), o: [ox, oy, oz] (its middle's
 *                        offset, share of h), axis (0 x, 1 y, 2 z: across it), torn }
 *   thinCode(w, i)       → its slab as one byte for the smooth surface's mesher (0: a whole cube; render/mesher.js
 *                        thinFace reads it): the city's worldSurface walls drawn thin where the rule has them thin
 *   tornDecals(w)        → the torn edge's decals round the holes punched (w.tornCells): [{ p, n, r, kind: 'torn', tone,
 *                        seed, t }] on both faces of a share of the torn cells, at the edge as drawn (FEAT-363 stage 4;
 *                        failure.json sheet.tornDecal; render/blood.js draws them with the world's decals)
 *
 * Its plane: of the three axes, the one with the fewest cells of the same sheet within two cells either way (a wall's
 * across it). An upright sheet: across it the slab lies against what it is laid on (tiles on boards), away from its
 * twin (a stud wall's two skins in cells side by side: on their outer faces), else in the middle. A level one (a floor's
 * boards, a ceiling, a roof's layer; FEAT-363 stage 4) with nothing under it: a slab at the top of its cell, its top
 * where it is walked on (the world's floor is the cell's top), its thinness seen from below and at a hole; with
 * something under it (a rug on a floor, tiles on their boards, a flake lying, the boards over a joist) a cube as before,
 * no gap shown under it. A block filled at a share of its mass (a kitchen unit's 0.3) has its own kind round it every
 * way: a cube still.
 *
 * A stud wall with both skins in one cell (world.wallSpan, sim/failure.js wallSpanCode; WP-STUDS4: every stud wall at
 * 25 cm, the city's) is drawn at the wall's whole thickness, from one skin's outer face to the other's, the gap hidden
 * (not one 25 mm slab in the middle of the cell): thinCell's slab that span across the wall, thinCode a span code
 * (render/mesher.js THIN_SPAN) the far chunks' coarseThinCell reads as it reads its own. A single skin as before.
 * A stud's own voxel in the gap (world.studVoxel) standing alone (as many twins across x as across z: a column of
 * them) is thin along the wall, not across it: across the axis on which its neighbours are not solid (the skins lie
 * on the wall's other axis, the gap's empty cells along it).
 * Two stud walls meeting in one cell (a corner, a T; world.wallSpan's box, sim/failure.js wallBoxOf; WP-STUDS5) are
 * drawn as the box round both: thinCell's one box (one instance a cell still), thinCode a box code (render/mesher.js
 * THIN_BOX) the smooth surface crosses at its faces both ways across and the far chunks fold as they fold spans.
 */
const S = FAILURE.sheet;
const REACH = 2;

export function sheetAt(w, i) {
  const d = w.dens?.[i] ?? 1;
  return d < S.maxFill && (w.h ?? 1) * d <= S.maxThickness;
}

const hash = (i, k) => {
  let x = (i * 374761393 + k * 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/** Is j a cell of the same sheet as i (its material, thin)? */
const twin = (w, i, j) => j >= 0 && j < w.mat.length && w.mat[j] === w.mat[i] && sheetAt(w, j);

const TD = S.tornDecal;
/** The torn edge's decals (see the header), worked out again when w.tornVersion changes (render/blood.js). */
export function tornDecals(w) {
  const out = [];
  const L = w.tornCells;
  if (!L?.length || !w.dens) return out;
  const { nx, ny, h } = w;
  const T = { s: [1, 1, 1], o: [0, 0, 0], axis: -1, torn: false };
  for (const i of L) {
    if (!w.mat[i] || !thinCell(w, i, T) || !T.torn || hash(i, 7) > TD.share) continue;
    const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
    const at = [x, y, z], a = T.axis;
    const col = MATERIALS[w.mat[i]].color ?? [0.8, 0.8, 0.8];
    const tone = col.map((c) => c * TD.tone);
    for (let b = 0; b < 3; b++) {
      if (b === a || !(T.s[b] < 1)) continue;
      // (the hole on the side the cell was drawn short of: the decal's middle inset back from its edge onto it)
      const sg = T.o[b] > 0 ? -1 : 1;
      const p = [0, 1, 2].map((k) => (at[k] + 0.5 + T.o[k]) * h);
      p[b] = (at[b] + 0.5 + T.o[b] + (sg * T.s[b]) / 2 - sg * TD.inset) * h;
      for (const side of [-1, 1]) {
        const q = p.slice(), n = [0, 0, 0];
        q[a] = (at[a] + 0.5 + T.o[a] + (side * T.s[a]) / 2) * h;
        n[a] = side;
        out.push({ p: q, n, r: TD.r * h, kind: 'torn', tone, seed: hash(i, b + side + 3), t: 0 });
      }
    }
  }
  return out;
}

const TCODE = { s: [1, 1, 1], o: [0, 0, 0], axis: -1, torn: false };
/**
 * Voxel i's slab for the smooth world surface (render/worldSurface.js → render/mesher.js thinFace; WP-STUDS2): 0 a whole
 * cube, else a byte: its axis across (0-2), its side (-1 low, 0 middle, 1 high: thinCell's) and its thickness in
 * 27ths of the cell (THIN_STEPS), the torn edge left out.
 */
export function thinCode(w, i) {
  if (!w.dens || !sheetAt(w, i)) return 0;
  // (two stud walls meeting in one cell: the box round both, a box code; WP-STUDS5)
  const bx = w.wallSpan?.[i] ? wallBoxOf(w.wallSpan[i]) : null;
  if (bx) return thinShapeCode(bx.lo, bx.hi);
  // (a stud wall's two skins in one cell: its whole thickness as a span code, the coarse chunks' form; WP-STUDS4)
  const sp = w.wallSpan?.[i] ? wallSpanOf(w.wallSpan[i]) : null;
  if (sp) {
    const L = Math.max(0, Math.floor(sp.lo * SPAN_STEPS + 1e-6)), H = Math.min(SPAN_STEPS, Math.max(L + 1, Math.ceil(sp.hi * SPAN_STEPS - 1e-6)));
    return L === 0 && H === SPAN_STEPS ? 0 : THIN_SPAN + sp.a + 3 * (L + (SPAN_STEPS + 1) * H);
  }
  if (!thinCell(w, i, TCODE)) return 0;
  const a = TCODE.axis, t = TCODE.s[a];
  const side = TCODE.o[a] > 1e-6 ? 1 : TCODE.o[a] < -1e-6 ? -1 : 0;
  const q = Math.max(1, Math.min(THIN_STEPS, Math.round(t * THIN_STEPS)));
  return 1 + a + 3 * (side + 1) + 9 * (q - 1);
}

export function thinCell(w, i, out = { s: [1, 1, 1], o: [0, 0, 0], axis: -1, torn: false }) {
  if (!w.dens || !sheetAt(w, i)) return null;
  const { nx, ny, nz } = w;
  const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
  const step = [1, nx, nx * ny], at = [x, y, z], n = [nx, ny, nz];
  // (a stud wall's two skins in one cell: across the wall from one outer face to the other, the gap hidden; WP-STUDS4)
  const sp = w.wallSpan?.[i] ? wallSpanOf(w.wallSpan[i]) : null;
  // (two stud walls meeting in one cell: the box round both, its whole axis left whole; WP-STUDS5)
  const bx = !sp && w.wallSpan?.[i] ? wallBoxOf(w.wallSpan[i]) : null;
  if (bx) {
    out.axis = -1;
    for (let b = 0; b < 3; b++) {
      out.s[b] = Math.max(0.04, bx.hi[b] - bx.lo[b]);
      out.o[b] = (bx.lo[b] + bx.hi[b]) / 2 - 0.5;
      if (out.axis < 0 && b !== bx.free) out.axis = b;
    }
    // (no torn edge drawn on it: the walls' corner is where the hole's edge stops)
    out.torn = false;
    return out;
  }
  let best = -1, bestN = Infinity;
  if (sp) (best = sp.a), (bestN = 0);
  // (how much of its own sheet lies along each axis, two cells either way)
  else {
    const cnt = [0, 0, 0];
    for (const a of [1, 0, 2]) {
      let c = 0;
      for (let k = 1; k <= REACH; k++) {
        if (at[a] + k < n[a] && twin(w, i, i + k * step[a])) c++;
        if (at[a] - k >= 0 && twin(w, i, i - k * step[a])) c++;
      }
      cnt[a] = c;
      // (ties to the up axis first: a lone flake lies flat; then x before z)
      if (c < bestN) (bestN = c), (best = a);
    }
    // (a stud's own voxel, x and z tied: thin along the wall, across the axis its neighbours are not solid on; WP-STUDS4)
    if (best === 0 && cnt[2] === cnt[0] && w.studVoxel?.[i]) {
      const solidOn = (a) => (at[a] > 0 && w.mat[i - step[a]] ? 1 : 0) + (at[a] + 1 < n[a] && w.mat[i + step[a]] ? 1 : 0);
      if (solidOn(2) < solidOn(0)) best = 2;
    }
  }
  if (bestN > 1) return null;
  // (level: drawn thin only with nothing under it, at its cell's top where it is walked on)
  const below = y > 0 ? i - nx : -1;
  if (best === 1 && below >= 0 && w.mat[below]) return null;
  const a = best;
  const t = Math.max(0.04, Math.min(1, w.dens[i]));
  out.s[0] = out.s[1] = out.s[2] = 1;
  out.o[0] = out.o[1] = out.o[2] = 0;
  out.axis = a;
  out.s[a] = t;
  if (sp) {
    // (its two skins' outer faces: the slab between them)
    out.s[a] = Math.max(t, sp.hi - sp.lo);
    out.o[a] = (sp.lo + sp.hi) / 2 - 0.5;
  } else {
    // across it: away from its twin, against what it lies on, else in the middle
    const lo = at[a] > 0 ? i - step[a] : -1, hi = at[a] + 1 < n[a] ? i + step[a] : -1;
    const tLo = twin(w, i, lo), tHi = twin(w, i, hi);
    const sLo = lo >= 0 && !!w.mat[lo], sHi = hi >= 0 && !!w.mat[hi];
    let side = 0;
    if (a === 1) side = 1;
    else if (tLo !== tHi) side = tLo ? 1 : -1;
    else if (sLo !== sHi) side = sLo ? -1 : 1;
    out.o[a] = side * (1 - t) / 2;
  }
  // round a hole punched in it: its edge torn (the cells on the hole's side drawn short of it, by a ragged share)
  out.torn = !!w.torn?.[i];
  if (out.torn)
    for (const b of [0, 1, 2]) {
      if (b === a) continue;
      const bl = at[b] > 0 ? i - step[b] : -1, bh = at[b] + 1 < n[b] ? i + step[b] : -1;
      const ol = bl < 0 || !w.mat[bl], oh = bh < 0 || !w.mat[bh];
      if (ol === oh) continue;
      const s = 0.35 + 0.55 * hash(i, b);
      out.s[b] = s;
      out.o[b] = (ol ? 1 : -1) * (1 - s) / 2;
    }
  return out;
}
