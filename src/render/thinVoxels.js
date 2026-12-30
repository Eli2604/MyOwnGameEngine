import { FAILURE, wallSpanOf, wallBoxOf, wallCrossOf, wallBoxesOf, wallTurnOf, WALL_CROSS } from '../sim/failure.js';
import { MATERIALS } from '../sim/materials.js';
import { THIN_STEPS, THIN_SPAN, SPAN_STEPS, THIN_CROSS, thinShapeCode, thinCrossCode } from './mesher.js';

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
 *                        offset, share of h), axis (0 x, 1 y, 2 z: across it), torn, two, s2, o2 (a cross's second
 *                        box), R (null, or a lifted lump's turn, row-major world from local: s along its local axes,
 *                        o in the world's) }
 *   thinTwo(w, i)        does voxel i draw two boxes (a cross: render/voxels.js gives it a second instance)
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
 * Four meeting in one cell (a cross; sim/failure.js wallCrossOf; WP-STUDS6) are drawn as both walls' arms: thinCell's
 * two boxes (out.two, s2, o2: render/voxels.js gives such a cell a second instance, its only one more), thinCode a cross
 * code (render/mesher.js THIN_CROSS, the same layout). A lifted lump of a two-skin wall put back turned off the quarter
 * turns (world.wallTurn, sim/failure.js wallTurnOf; WP-STUDS6) keeps its code in its build frame: thinCell draws each
 * of its cells' boxes turned with it (out.R): across the wall its range where the build cell the cell's middle falls in
 * has it, along the wall (and up) the cell's own shadow on that axis joined to the build cell (so its cells' pieces
 * meet whatever the angle, as the cells of a turned lump touch); thinCode the box each world axis's line through the
 * middle crosses (each thin local axis on the world axis nearest it), a span, box or cross code.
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
  // (a lifted lump's cell put back turned: its shape on the world axes' lines through the middle; WP-STUDS6)
  const E = w.wallSpan?.[i] ? wallTurnOf(w, i) : null;
  if (E) return turnedCode(w, i, w.wallSpan[i], E);
  // (four stud walls meeting in one cell: the same layout from THIN_CROSS; WP-STUDS6)
  if (w.wallSpan?.[i] >= WALL_CROSS) return wallCrossOf(w.wallSpan[i]) ? THIN_CROSS + (w.wallSpan[i] - WALL_CROSS) : 0;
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
  out.R = null;
  out.two = false;
  // (a lifted lump's cell put back turned off the quarter turns: its boxes turned with it, else its fill; WP-STUDS6)
  const E = w.wallSpan?.[i] ? wallTurnOf(w, i) : null;
  if (E && turnedCell(w, i, w.wallSpan[i], E, out)) return out;
  const code = E ? 0 : w.wallSpan?.[i] ?? 0;
  // (four stud walls meeting in one cell: both walls' arms, two boxes; WP-STUDS6)
  const arms = code >= WALL_CROSS ? wallBoxesOf(code) : null;
  if (arms?.length === 2) {
    const X = wallCrossOf(code);
    out.s2 ??= [1, 1, 1];
    out.o2 ??= [0, 0, 0];
    [[out.s, out.o], [out.s2, out.o2]].forEach(([S, O], j) => {
      for (let b = 0; b < 3; b++) {
        S[b] = Math.max(0.04, arms[j].hi[b] - arms[j].lo[b]);
        O[b] = (arms[j].lo[b] + arms[j].hi[b]) / 2 - 0.5;
      }
    });
    out.axis = X.free === 0 ? 1 : 0;
    out.two = true;
    out.torn = false;
    return out;
  }
  // (a stud wall's two skins in one cell: across the wall from one outer face to the other, the gap hidden; WP-STUDS4)
  const sp = code ? wallSpanOf(code) : null;
  // (two stud walls meeting in one cell: the box round both, its whole axis left whole; WP-STUDS5)
  const bx = !sp && code ? wallBoxOf(code) : null;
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

const T2 = { s: [1, 1, 1], o: [0, 0, 0], axis: -1, torn: false };
/** Does voxel i draw two boxes (a cross, turned or not: render/voxels.js gives it a second instance; WP-STUDS6)? */
export const thinTwo = (w, i) => (w.wallSpan?.[i] ?? 0) >= WALL_CROSS && !!thinCell(w, i, T2)?.two;

/**
 * Voxel i of a lump put back turned (E: its turn, sim/failure.js wallTurnOf): where its middle falls in its build cell
 * (f, shares of that cell each local axis) and each local axis's shadow of the world cell (sh: the sum of the axis's
 * components, 1 unturned to √3). → { f, sh }.
 */
function turnedAt(w, i, E) {
  const { nx, ny, h } = w;
  const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
  const c = [(x + 0.5) * h, (y + 0.5) * h, (z + 0.5) * h];
  const f = [0, 0, 0], sh = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const u = (E[3 * a] * c[0] + E[3 * a + 1] * c[1] + E[3 * a + 2] * c[2] + E[9 + a]) / h;
    f[a] = u - Math.floor(u);
    sh[a] = Math.abs(E[3 * a]) + Math.abs(E[3 * a + 1]) + Math.abs(E[3 * a + 2]);
  }
  return { f, sh };
}

/**
 * thinCell for a cell put back turned (WP-STUDS6): its code's boxes (sim/failure.js wallBoxesOf, in the build frame)
 * turned with the lump. Across a box's range that reaches no side of the build cell: that range, where the build cell
 * the cell's middle falls in has it; a range reaching a side (the wall running on, and up it) joined to the cell's own
 * shadow on that axis about its middle (the pieces of a turned lump's cells meet, as its cells touch). out.R the turn
 * (world from local), out.s along the local axes, out.o in the world's. → true, or false (no boxes: drawn as its fill).
 */
function turnedCell(w, i, code, E, out) {
  const boxes = wallBoxesOf(code);
  if (!boxes) return false;
  const { f, sh } = turnedAt(w, i, E);
  out.R ??= [1, 0, 0, 0, 1, 0, 0, 0, 1];
  // (world from local: column a is local axis a, row a of M)
  for (let r = 0; r < 3; r++) for (let a = 0; a < 3; a++) out.R[3 * r + a] = E[3 * a + r];
  if (boxes.length === 2) {
    out.s2 ??= [1, 1, 1];
    out.o2 ??= [0, 0, 0];
  }
  const m = [0, 0, 0];
  boxes.forEach((B, j) => {
    const S = j ? out.s2 : out.s, O = j ? out.o2 : out.o;
    for (let a = 0; a < 3; a++) {
      const lo = B.lo[a] <= 0 ? Math.min(0, f[a] - sh[a] / 2) : B.lo[a];
      const hi = B.hi[a] >= 1 ? Math.max(1, f[a] + sh[a] / 2) : B.hi[a];
      S[a] = Math.max(0.04, hi - lo);
      m[a] = (lo + hi) / 2 - f[a];
    }
    for (let r = 0; r < 3; r++) O[r] = out.R[3 * r] * m[0] + out.R[3 * r + 1] * m[1] + out.R[3 * r + 2] * m[2];
  });
  // (across: the world axis nearest its first thin local axis; no torn edge drawn on it)
  const B0 = boxes[0];
  let a0 = 0;
  while (a0 < 2 && B0.lo[a0] <= 0 && B0.hi[a0] >= 1) a0++;
  let best = 0;
  for (let r = 1; r < 3; r++) if (Math.abs(E[3 * a0 + r]) > Math.abs(E[3 * a0 + best])) best = r;
  out.axis = best;
  out.two = boxes.length === 2;
  out.torn = false;
  return true;
}

/**
 * thinCode for a cell put back turned (WP-STUDS6): the smooth surface crosses a sample's edges along the world axes, so
 * each thin local axis of its code (a span's one, a box's or a cross's two) is put on the world axis nearest it and
 * given the range along that axis's line through the cell's middle that lies in the local range (a range reaching a
 * side of the build cell runs on). A span, box or cross code (render/mesher.js), or 0 (a whole cube).
 */
function turnedCode(w, i, code, E) {
  const X = wallCrossOf(code);
  const S = X ?? wallBoxesOf(code)?.[0];
  if (!S) return 0;
  const { f } = turnedAt(w, i, E);
  const lo = [0, 0, 0], hi = [1, 1, 1], used = [false, false, false];
  const MIN = 1 / SPAN_STEPS;
  for (let a = 0; a < 3; a++) {
    if (X ? a === X.free : S.lo[a] <= 0 && S.hi[a] >= 1) continue;
    let b = -1;
    for (let r = 0; r < 3; r++) if (!used[r] && (b < 0 || Math.abs(E[3 * a + r]) > Math.abs(E[3 * a + b]))) b = r;
    used[b] = true;
    const m = E[3 * a + b];
    // (the line along it: local a the same all along it, so whole)
    if (Math.abs(m) < 1e-6) continue;
    // (along the line: local a = f + m · s, s from the middle in cells)
    const l = S.lo[a] <= 0 ? -Infinity : S.lo[a], u = S.hi[a] >= 1 ? Infinity : S.hi[a];
    let s0 = (l - f[a]) / m, s1 = (u - f[a]) / m;
    if (m < 0) [s0, s1] = [s1, s0];
    lo[b] = Math.min(1 - MIN, Math.max(0, 0.5 + s0));
    hi[b] = Math.max(lo[b] + MIN, Math.min(1, 0.5 + s1));
  }
  if (X) {
    const free = used.indexOf(false);
    return thinCrossCode(free, lo, hi);
  }
  return thinShapeCode(lo, hi);
}
