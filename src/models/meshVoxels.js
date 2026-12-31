/**
 * A model's voxels from its file's mesh (FEAT-200, PLAN3 GZ, package V of docs/plans/history/code-to-files.md): each part a
 * closed mesh of its own material, filled at the world's voxel size, so a building read from its file burns, falls
 * and smokes by what each of its parts is made of (a timber frame burns, the brick stands, the glass breaks, the
 * tiles fall), as the prims of the code that built it did.
 *
 *   meshParts(mesh, parts, h)  → { prims, bounds, claim } the prims (models/voxelizer.js 'custom' shapes, one a part)
 *                                  that fill the world's voxels from the mesh, in the mesh's frame
 *
 * mesh: { pos (x, y, z a point), regions: [{ index (its triangles' points) }] } (render/fileModels.js readGlbMesh);
 * parts: [{ material, color ([r, g, b] 0..1), variation, regions (its regions' numbers), cover (a covering: see
 * below) … }] — the rest of a part's fields (anchored, moisture, finish, door …) go to its prim as they are.
 *
 * A voxel is a part's where its middle is inside that part's closed mesh (the winding of its triangles about it, so
 * overlapping shells of one part are one solid); a face on a voxel's middle: its near face takes it, its far face not
 * (along each axis), so a 20 cm wall on a 10 cm grid is two voxels wherever its faces fall. A part thinner
 * than a voxel (a 1.2 mm steel door, a 4 mm pane, a 2 cm board) still makes the line of voxels its middle is in, its
 * density the share of the voxel it fills (its thickness over the voxel's: the code's `thin(m) = m / h`), as a prim
 * box thinner than a voxel did. The thickness is measured along the three axes, a ray down each line of voxels: a
 * sheet is thin across itself, and along it a ray runs inside it only when it is in the sheet.
 * Where parts share a voxel: a covering (a roof's tiles, shingles: `cover`) has it if it is in it at all, else the part
 * that fills more of it; its density is their weights together over its own material's (at most 1), so the layers'
 * mass stays. Each part's shares are scaled so that its weight is its mesh's volume (a slanted sheet counted in every
 * voxel it crosses would weigh more than it is).
 *
 * A stud partition's part (`studs`: world/gen/building/buildingDesign.js studWall, two skins over a gap) gets its timber studs
 * (FEAT-363 stage 4; failure.json studWall.stud: their spacing, width, depth, material), laid in its file's frame at
 * every `spacing` m along the wall: the voxels of the gap between its two skins at a stud's place are the stud's (its
 * share of the cell along the wall its density); where the gap has no voxel of its own (the skins side by side, or
 * both in one cell on a coarse grid) it is a share of the skin cells there (their `studAt`, the world's `stud`: the
 * cell's volume of wood; WP-STUDS), the skin still a sheet of its own thickness, its stud broken by its own work and
 * met by rounds as wood (sim/failure.js studWork, sim/wounds.js layerAlong). Nothing of it is in the file: a city's
 * files no bigger. Where both its skins fall in one cell (every stud wall at 25 cm) the cell keeps the wall's whole
 * thickness, from one skin's outer face to the other's (its `wallSpanAt`, the world's `wallSpan`: sim/failure.js
 * wallSpanCode; WP-STUDS4), so it is drawn at that thickness, the gap hidden; the rule meets both skins as its fill.
 * Where two of them meet in one cell (a corner, a T) the cell keeps the box round both (sim/failure.js wallShapeCode;
 * wallSpans below; WP-STUDS5); where four meet (a cross) both walls' arms (sim/failure.js wallCrossCode; WP-STUDS6).
 *
 * The voxels are worked out once, on a grid of the world's voxel size laid through the first voxel asked (so a model
 * placed square to the world is filled exactly; turned, each voxel takes the grid's nearest).
 */
import { MATERIALS, MAT } from '../sim/materials.js';
import FAILURE from '../files/rules/failure.json' with { type: 'json' };
import { wallShapeCode, wallCrossCode } from '../sim/failure.js';

const AXES = [
  [0, 1, 2],
  [1, 2, 0],
  [2, 0, 1],
]; // [along, u, v]
// (a ray never through an edge or a point of the mesh's grid-aligned shapes: nudged off by these)
const NUDGE_U = 1.37e-6, NUDGE_V = 0.71e-6;
// (a face on a voxel's middle takes it, as a prim's box does: models/voxelizer.js insideFn)
const EPS = 1e-5;

/** One axis's buckets: the triangles over each cell of the plane across it. */
function bucketsFor(T, axis, lo, hi, cell) {
  const [, U, V] = AXES[axis];
  const nu = Math.max(1, Math.ceil((hi[U] - lo[U]) / cell) + 1), nv = Math.max(1, Math.ceil((hi[V] - lo[V]) / cell) + 1);
  const B = new Map();
  for (let t = 0; t < T.n; t++) {
    const o = t * 9;
    const u0 = Math.min(T.p[o + U], T.p[o + 3 + U], T.p[o + 6 + U]), u1 = Math.max(T.p[o + U], T.p[o + 3 + U], T.p[o + 6 + U]);
    const v0 = Math.min(T.p[o + V], T.p[o + 3 + V], T.p[o + 6 + V]), v1 = Math.max(T.p[o + V], T.p[o + 3 + V], T.p[o + 6 + V]);
    const i0 = Math.floor((u0 - lo[U]) / cell), i1 = Math.floor((u1 - lo[U]) / cell);
    const j0 = Math.floor((v0 - lo[V]) / cell), j1 = Math.floor((v1 - lo[V]) / cell);
    for (let i = Math.max(0, i0); i <= Math.min(nu - 1, i1); i++)
      for (let j = Math.max(0, j0); j <= Math.min(nv - 1, j1); j++) {
        const k = i + nu * j;
        let L = B.get(k);
        if (!L) B.set(k, (L = []));
        L.push(t);
      }
  }
  return { B, nu, nv, cell, lo, U, V };
}

/** Where the line through (u, v) along the axis crosses the triangles: [[t, sign, part], …], by t. */
function crossings(T, K, axis, u, v, again = 0) {
  const { U, V } = K;
  u += again ? NUDGE_U * 23.3 : NUDGE_U;
  v += again ? NUDGE_V * 41.7 : NUDGE_V;
  const i = Math.floor((u - K.lo[U]) / K.cell), j = Math.floor((v - K.lo[V]) / K.cell);
  if (i < 0 || j < 0 || i >= K.nu || j >= K.nv) return [];
  const L = K.B.get(i + K.nu * j);
  if (!L) return [];
  const out = [];
  const p = T.p;
  for (const t of L) {
    const o = t * 9;
    const au = p[o + U] - u, av = p[o + V] - v, bu = p[o + 3 + U] - u, bv = p[o + 3 + V] - v, cu = p[o + 6 + U] - u, cv = p[o + 6 + V] - v;
    // (the line's point in the triangle's projection: its three edges' signs alike)
    const e0 = au * bv - av * bu, e1 = bu * cv - bv * cu, e2 = cu * av - cv * au;
    const pos = e0 > 0 && e1 > 0 && e2 > 0, neg = e0 < 0 && e1 < 0 && e2 < 0;
    if (!pos && !neg) {
      // (the line on an edge two triangles share, a quad's diagonal, within rounding: neither would have it and the
      // line would pass through the solid unseen. Moved off it a little: PLAN3 HI, a window pane's middle row)
      const m = Math.abs(e0) + Math.abs(e1) + Math.abs(e2), tol = m * 1e-6;
      const z0 = Math.abs(e0) <= tol, z1 = Math.abs(e1) <= tol, z2 = Math.abs(e2) <= tol;
      if (!again && m > 0 && z0 + z1 + z2 === 1 && ((z0 || e0 > 0) && (z1 || e1 > 0) && (z2 || e2 > 0) || (z0 || e0 < 0) && (z1 || e1 < 0) && (z2 || e2 < 0))) return crossings(T, K, axis, u - NUDGE_U, v - NUDGE_V, 1);
      continue;
    }
    const s = e0 + e1 + e2;
    out.push([(e1 * p[o + axis] + e2 * p[o + 3 + axis] + e0 * p[o + 6 + axis]) / s, pos ? 1 : -1, T.part[t]]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

/** Each part's spans along the line (where its winding is not 0): Map part → [[t0, t1], …]. */
function spans(X) {
  const w = new Map(), from = new Map(), out = new Map();
  for (const [t, s, q] of X) {
    const a = w.get(q) ?? 0, b = a + s;
    w.set(q, b);
    if (a === 0 && b !== 0) from.set(q, t);
    else if (a !== 0 && b === 0) {
      let L = out.get(q);
      if (!L) out.set(q, (L = []));
      L.push([from.get(q), t]);
    }
  }
  return out;
}

/** The triangles of the parts' regions: { n, p (9 a triangle), part }, the bounds of all and of each part. */
function triangles(mesh, parts) {
  const regionPart = new Map();
  parts.forEach((P, k) => (P.regions ?? []).forEach((r) => regionPart.set(r, k)));
  let n = 0;
  mesh.regions.forEach((R, r) => regionPart.has(r) && (n += R.index.length / 3));
  const T = { n, p: new Float32Array(n * 9), part: new Int32Array(n) };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const pb = parts.map(() => [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]);
  let t = 0;
  mesh.regions.forEach((R, r) => {
    if (!regionPart.has(r)) return;
    const q = regionPart.get(r);
    for (let k = 0; k < R.index.length; k += 3, t++) {
      T.part[t] = q;
      for (let c = 0; c < 3; c++) {
        const j = R.index[k + c];
        for (let a = 0; a < 3; a++) {
          const v = mesh.pos[j * 3 + a];
          T.p[t * 9 + c * 3 + a] = v;
          lo[a] = Math.min(lo[a], v), hi[a] = Math.max(hi[a], v);
          pb[q][0][a] = Math.min(pb[q][0][a], v), pb[q][1][a] = Math.max(pb[q][1][a], v);
        }
      }
    }
  });
  return { T, lo, hi, pb };
}

/** Each part's volume from its closed mesh (the triangles' signed tetrahedra about the origin; a shell inside out counts the same). */
function volumes(T, P) {
  const V = new Float64Array(P);
  const p = T.p;
  for (let t = 0; t < T.n; t++) {
    const o = t * 9;
    V[T.part[t]] += (p[o] * (p[o + 4] * p[o + 8] - p[o + 5] * p[o + 7]) - p[o + 1] * (p[o + 3] * p[o + 8] - p[o + 5] * p[o + 6]) + p[o + 2] * (p[o + 3] * p[o + 7] - p[o + 4] * p[o + 6])) / 6;
  }
  return Array.from(V, Math.abs);
}

/**
 * The grid of claims, its voxels' middles at g0 + k h: for each voxel the part that has it (+1; 0 none) and its density.
 * f along an axis: 1 inside a span as thick as a voxel; its thickness over the voxel's in a thinner span it is in, or
 * whose middle is within it. A part's share: the least of its axes' that are not 0.
 */
function claimGrid(T, lo, hi, parts, h, g0, studs = []) {
  const P = parts.length;
  const i0 = [0, 1, 2].map((a) => Math.floor((lo[a] - g0[a]) / h) - 1);
  const n = [0, 1, 2].map((a) => Math.floor((hi[a] - g0[a]) / h) + 2 - i0[a]);
  const N = n[0] * n[1] * n[2];
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const F = parts.map(() => new Float32Array(N)); // (0: no axis has it; else the least share an axis gave)
  const cell = Math.max(h, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 96);
  const g = new Float32Array(P * Math.max(...n));
  // (a stud partition's thin spans in a cell across x or z: how many, their outer faces; two: both skins in it, WP-STUDS4)
  const isStud = parts.map((q) => !!q.studs);
  const spanIn = isStud.some(Boolean) ? new Map() : null;
  for (let a = 0; a < 3; a++) {
    const [, U, V] = AXES[a];
    const K = bucketsFor(T, a, lo, hi, cell);
    const na = n[a];
    for (let iu = 0; iu < n[U]; iu++)
      for (let iv = 0; iv < n[V]; iv++) {
        const u = g0[U] + (i0[U] + iu) * h, v = g0[V] + (i0[V] + iv) * h;
        const X = crossings(T, K, a, u, v);
        if (!X.length) continue;
        g.fill(0);
        for (const [q, L] of spans(X))
          for (const [t0, t1] of L) {
            const len = t1 - t0;
            // the voxels along this line, k: their middles at c(k) = g0 + (i0 + k) h
            const kOf = (t) => (t - g0[a]) / h - i0[a];
            // (a stud partition's thin span across x or z: kept with the cell it is counted in, its faces in shares of it)
            const keep = spanIn && isStud[q] && a !== 1 && len < h - 1e-9
              ? (k) => {
                  const idx = a === 0 ? at(k, iu, iv) : at(iu, iv, k), key = (idx * P + q) * 2 + (a === 0 ? 0 : 1);
                  const c0 = g0[a] + (i0[a] + k - 0.5) * h, lo = (t0 - c0) / h, hi = (t1 - c0) / h;
                  const e = spanIn.get(key);
                  if (e) (e[0]++, (e[1] = Math.min(e[1], lo)), (e[2] = Math.max(e[2], hi)));
                  else spanIn.set(key, [1, lo, hi]);
                }
              : null;
            // (the middles from its near face on, up to but not on its far face: a wall 2 voxels thick whose faces
            // fall on voxel middles is 2 voxels, not 3, so its weight is its own; PLAN3 HI)
            const k0 = Math.max(0, Math.ceil(kOf(t0 - EPS))), k1 = Math.min(na - 1, Math.ceil(kOf(t1 - EPS)) - 1);
            if (len >= h - 1e-9) {
              for (let k = k0; k <= k1; k++) g[q * na + k] = Math.max(g[q * na + k], 1);
            } else {
              // (a thin span: the voxels whose middle it covers, else the one its middle is in)
              let any = false;
              for (let k = k0; k <= k1; k++) (g[q * na + k] += len / h), (any = true), keep?.(k);
              if (!any) {
                const k = Math.floor(kOf((t0 + t1) / 2) + 0.5);
                if (k >= 0 && k < na) (g[q * na + k] += len / h), keep?.(k);
              }
            }
          }
        for (let q = 0; q < P; q++)
          for (let k = 0; k < na; k++) {
            const x = g[q * na + k];
            if (x <= 0) continue;
            const idx = a === 0 ? at(k, iu, iv) : a === 1 ? at(iv, k, iu) : at(iu, iv, k);
            const was = F[q][idx], y = Math.min(1, x);
            F[q][idx] = was === 0 ? y : Math.min(was, y);
          }
      }
  }
  // (each part's weight its own: its shares scaled so their sum is its mesh's volume. A sheet across voxels at a
  // slant (a roof's tiles, its boards) is counted in each voxel it passes, so more than it is: scaled down; never up
  // past a full voxel. PLAN3 HI)
  const V = volumes(T, P);
  const k = F.map((Fq, q) => {
    let s = 0;
    for (let i = 0; i < N; i++) s += Fq[i];
    return s > 0 && V[q] > 0 ? Math.min(4, V[q] / (s * h * h * h)) : 1;
  });
  // each voxel: the part that has it, its density
  const who = new Uint16Array(N), dens = new Float32Array(N);
  const cover = parts.map((q) => !!q.cover);
  // (a voxel shared by layers: its weight theirs together, as the material that has it: boards under tiles weigh in
  // the tiles' voxel as boards, not as tiles)
  const rho = parts.map((q) => MATERIALS[MAT[q.material]]?.density ?? 1000);
  for (let i = 0; i < N; i++) {
    let best = -1, bf = 0, kg = 0, cov = false;
    for (let q = 0; q < P; q++) {
      const f = F[q][i];
      if (f <= 0) continue;
      kg += f * k[q] * rho[q];
      const better = cover[q] && !cov ? true : cov && !cover[q] ? false : f > bf + 1e-9;
      if (better) (best = q), (bf = f), (cov = cover[q]);
    }
    if (best >= 0) (who[i] = best + 1), (dens[i] = Math.min(1, kg / rho[best]));
  }
  // (a stud where the gap has no voxel: its share of the skin cells, null when there is none)
  const stud = studs.length ? new Float32Array(N) : null;
  for (const S of studs) layStuds(who, dens, stud, n, i0, g0, h, S);
  // (both skins of a stud partition in one cell: the wall's whole thickness kept with it; WP-STUDS4)
  const span = spanIn ? wallSpans(spanIn, who, isStud, n, P) : null;
  return { who, dens, stud, span, i0, n, g0 };
}

/**
 * The cells holding both skins of a stud partition (spanIn: (cell, part, axis) → [its thin spans, the lowest face,
 * the highest]; two spans: both skins) → Map cell → its drawn shape's code (sim/failure.js), or null. One wall's cell:
 * its span across it (WP-STUDS4). Where two walls meet in one cell (a corner, a T: WP-STUDS5) the box round both: each
 * way across (x, z), from the wall thin that way's outer faces (the cell's own, else a neighbour's along the other
 * way: the line through the cell's middle may miss a wall that butts up to the other), out to the cell's side where
 * a stud wall's cell is next to it that way (the other wall running on); the corner's inner nook filled. A cell with a
 * stud wall's cell next to it all four ways (a cross: WP-STUDS6) keeps both walls' arms, each across from its wall's
 * outer faces (found as above) and whole along it, the four nooks left open (sim/failure.js wallCrossCode); none when
 * either wall's faces are not found or reach the cell's side (drawn as its fill, as before).
 */
function wallSpans(spanIn, who, isStud, n, P) {
  const own = new Map(); // cell → [x faces, z faces] (null each where none)
  for (const [key, e] of spanIn) {
    if (e[0] < 2) continue;
    const b = key % 2, rest = (key - b) / 2, q = rest % P, idx = (rest - q) / P;
    if (!isStud[who[idx] - 1]) continue;
    const o = own.get(idx) ?? [null, null];
    o[b] = o[b] ? [Math.min(o[b][0], e[1]), Math.max(o[b][1], e[2])] : [e[1], e[2]];
    own.set(idx, o);
  }
  if (!own.size) return null;
  const step = [1, n[0] * n[1]], N = who.length;
  const studCell = (j) => j >= 0 && j < N && who[j] > 0 && !!isStud[who[j] - 1];
  const out = new Map();
  for (const [idx, o] of own) {
    const at = [idx % n[0], ((idx / (n[0] * n[1])) | 0)];
    const lim = [n[0], n[2]];
    const next = (b, d) => (at[b] + d >= 0 && at[b] + d < lim[b] && studCell(idx + d * step[b]));
    const lo = [0, 0, 0], hi = [1, 1, 1];
    // (the faces of the wall thin way b: its own, or a neighbour's along the other way)
    const facesOf = (b) => {
      let f = o[b];
      for (const d of [-1, 1]) if (!f && next(1 - b, d)) f = own.get(idx + d * step[1 - b])?.[b] ?? null;
      return f;
    };
    // (a cross: both walls' arms, a plus whole up the walls; WP-STUDS6)
    if (next(0, -1) && next(0, 1) && next(1, -1) && next(1, 1)) {
      const fx = facesOf(0), fz = facesOf(1);
      const code = fx && fz ? wallCrossCode(1, [fx[0], 0, fz[0]], [fx[1], 1, fz[1]]) : 0;
      if (code) out.set(idx, code);
      continue;
    }
    for (let b = 0; b < 2; b++) {
      const f = facesOf(b);
      if (!f) continue;
      const a = b === 0 ? 0 : 2;
      lo[a] = next(b, -1) ? 0 : Math.max(0, f[0]);
      hi[a] = next(b, 1) ? 1 : Math.min(1, f[1]);
    }
    const code = wallShapeCode(lo, hi);
    if (code) out.set(idx, code);
  }
  return out.size ? out : null;
}

const STUD = FAILURE.studWall.stud;
/** The share of a cell (its middle at u, h wide) along a wall that a stud fills (studs at every STUD.spacing m). */
function studShare(u, h) {
  const c = Math.round(u / STUD.spacing) * STUD.spacing;
  return Math.max(0, Math.min(u + h / 2, c + STUD.width / 2) - Math.max(u - h / 2, c - STUD.width / 2)) / h;
}

/**
 * A stud partition's studs laid in its claims (S { of: its part, idx: the studs' own part }): from each of its skin
 * cells along x and z, its twin skin within STUD.maxGap: the gap's empty cells between them at a stud's place the
 * stud's; the twin side by side, the stud a share of the two skins (stud: its share along the wall x its depth across
 * over the two cells); a skin alone across (both skins in one cell) a share of it (its depth over the cell).
 */
function layStuds(who, dens, stud, n, i0, g0, h, S) {
  const step = [1, n[0], n[0] * n[1]], N = who.length, me = S.of + 1;
  const maxD = Math.max(1, Math.ceil(STUD.maxGap / h));
  // (its share across the cells it lies in: both in one, or half its depth in each of two side by side)
  const deep1 = Math.min(1, STUD.depth / h), deep2 = Math.min(1, STUD.depth / (2 * h));
  const at = [0, 0, 0];
  const isMe = (c, a, d) => {
    const v = at[a] + d;
    return v >= 0 && v < n[a] && who[c + d * step[a]] === me;
  };
  for (let c = 0; c < N; c++) {
    if (who[c] !== me) continue;
    at[0] = c % n[0];
    at[1] = ((c / n[0]) | 0) % n[1];
    at[2] = (c / (n[0] * n[1])) | 0;
    // (across it: the way its own cells run least, its twin side by side at most; along it they run on)
    const rx = runOf(c, 0), rz = runOf(c, 2);
    if (Math.max(rx, rz) < 3 || rx === rz) continue;
    {
      const A = rx < rz ? 0 : 2, U = 2 - A;
      const share = studShare(g0[U] + (i0[U] + at[U]) * h, h);
      if (share <= 0) continue;
      const twin = twinAlong(c, A, 1);
      if (twin >= 2) {
        for (let e = 1; e < twin; e++) {
          const cc = c + e * step[A];
          who[cc] = S.idx + 1;
          dens[cc] = Math.min(1, share);
        }
      } else if (twin === 1) {
        const s = Math.min(1, share) * deep2;
        stud[c] = Math.max(stud[c], s);
        stud[c + step[A]] = Math.max(stud[c + step[A]], s);
      } else if (twinAlong(c, A, -1) < 0 && !isMe(c, A, 1) && !isMe(c, A, -1)) {
        // (both skins in this one cell: the stud a share of it; a skin whose twin lies before it was laid from there)
        stud[c] = Math.max(stud[c], Math.min(1, share) * deep1);
      }
    }
  }
  /** How many of its own cells in a line through c along axis a (at most 5). */
  function runOf(c, a) {
    let r = 1;
    for (const dir of [1, -1]) for (let d = 1; d <= 2 && isMe(c, a, d * dir); d++) r++;
    return r;
  }
  /** Its twin skin along A that way (dir ±1) over empty cells within maxD: how many cells off, or -1. */
  function twinAlong(c, A, dir) {
    for (let d = 1; d <= maxD; d++) {
      const v = at[A] + d * dir;
      if (v < 0 || v >= n[A]) return -1;
      const cc = c + d * dir * step[A];
      if (who[cc] === me) return d;
      // (a stud laid already from its twin: the gap still)
      if (who[cc] !== 0 && who[cc] !== S.idx + 1) return -1;
    }
    return -1;
  }
}

/**
 * Grids of claims kept between builds (FEAT-220): a building rebuilt (its place built again, its inside entered again,
 * the same file at the same voxel size and grid) reads its voxels' claims kept, not worked out again. Its triangles
 * by `key` (the mesh's and the parts' it is of), its grids by key and the grid's phase; at most `max` cells kept in
 * all, the oldest let go first. → { tri(key, make), grid(key, make) }.
 */
export function voxelMemo(max) {
  const tris = new Map(), grids = new Map();
  let cells = 0;
  return {
    get cells() {
      return cells;
    },
    tri(key, make) {
      let t = tris.get(key);
      if (!t) tris.set(key, (t = make()));
      return t;
    },
    grid(key, make) {
      let G = grids.get(key);
      if (G) {
        // (used again: the newest)
        grids.delete(key);
        grids.set(key, G);
        return G;
      }
      G = make();
      const n = G.who.length;
      if (n > max) return G;
      for (const [k, old] of grids) {
        if (cells + n <= max) break;
        grids.delete(k);
        cells -= old.who.length;
      }
      grids.set(key, G);
      cells += n;
      return G;
    },
  };
}

/** A part's key for the grid (what the claims are of: its regions, its material, a covering or not). */
const partsKey = (parts) => parts.map((P) => `${P.material}:${P.cover ? 1 : 0}${P.studs ? ':studs' : ''}:${(P.regions ?? []).join(',')}`).join(';');

/**
 * memo (optional): { memo (voxelMemo's), key (the mesh's: its file and what laid its pieces in) }: its triangles and
 * grids kept there, the same claims as made anew.
 */
export function meshParts(mesh, parts, h, memo = null) {
  const mk = memo ? `${memo.key}|${h}|${partsKey(parts)}` : null;
  const { T, lo, hi, pb } = mk ? memo.memo.tri(mk, () => triangles(mesh, parts)) : triangles(mesh, parts);
  if (!T.n) return { prims: [], bounds: [[0, 0, 0], [0, 0, 0]], claim: () => null };
  // (a stud partition's studs: a part of their own after the file's, FEAT-363 stage 4)
  const studs = [];
  parts.forEach((P, q) => P.studs && studs.push({ of: q, idx: parts.length + studs.length }));
  // (the grid laid through the first voxel asked)
  let G = null;
  const claim = (x, y, z) => {
    if (!G) {
      const P = [x, y, z];
      const g0 = P.map((v, a) => v - Math.floor((v - lo[a]) / h) * h);
      const make = () => claimGrid(T, lo, hi, parts, h, g0, studs);
      // (its phase exactly: a grid a hair off claims a face on a voxel's middle otherwise)
      G = mk ? memo.memo.grid(`${mk}|${g0.join(',')}`, make) : make();
    }
    const i = Math.round((x - G.g0[0]) / h) - G.i0[0], j = Math.round((y - G.g0[1]) / h) - G.i0[1], k = Math.round((z - G.g0[2]) / h) - G.i0[2];
    if (i < 0 || j < 0 || k < 0 || i >= G.n[0] || j >= G.n[1] || k >= G.n[2]) return null;
    const c = i + G.n[0] * (j + G.n[1] * k);
    return G.who[c] ? { part: G.who[c] - 1, f: G.dens[c], s: G.stud?.[c] ?? 0, w: G.span?.get(c) ?? 0 } : null;
  };
  // (a stud's own voxels in the gap: thin along the wall, never a sheet of the rule, world.studVoxel; WP-STUDS2)
  const studParts = studs.map((S) => ({ material: STUD.material, color: MATERIALS[MAT[STUD.material]]?.color, pb: pb[S.of], studVoxel: true }));
  const prims = [...parts, ...studParts]
    .map((P, q) => {
      const { regions: _r, cover: _c, studs: _s, pb: _pb, density, ...rest } = P;
      const [a, b] = P.pb ?? pb[q];
      if (!(a[0] <= b[0])) return null;
      return {
        ...rest,
        shape: 'custom',
        // (a thin part reaches the voxel its middle is in: a voxel round it)
        bounds: [a.map((v) => v - h), b.map((v) => v + h)],
        test: (x, y, z) => claim(x, y, z)?.part === q,
        densityAt: (x, y, z) => Math.max(0.004, claim(x, y, z)?.f ?? 1) * (density ?? 1),
        // (a stud partition's skins: the share of a cell that is its stud, where the gap has no voxel of its own)
        ...(P.studs ? { studAt: (x, y, z) => claim(x, y, z)?.s ?? 0 } : {}),
        // (and where both its skins are in one cell: the wall's whole thickness, drawn so; WP-STUDS4)
        ...(P.studs ? { wallSpanAt: (x, y, z) => claim(x, y, z)?.w ?? 0 } : {}),
      };
    })
    .filter(Boolean);
  return { prims, bounds: [lo, hi], claim };
}
