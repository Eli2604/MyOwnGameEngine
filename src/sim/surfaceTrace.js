import { TraceMap, FLUIDS, FLUID_KEYS } from './traceMap.js';

/**
 * Traces on an object's surface (FEAT-197, PLAN3 GT): a sail, a tent, a flag, a banner, a wash on its
 * line, any library object with a uv — what a figure's trace map (sim/traceMap.js) does on his body, on
 * the object's own texture space: wet where the rain or a splash reached it (a sheet on whichever side
 * faces it), runs down the way the surface hangs now, soaking into cloth and spreading along the weave,
 * drying from the edges, stains drying to their colour, mud caking and flaking, sand sticking to what is
 * wet, snow lying on what faces up and melting. The same stepping as a figure's map (TraceMap: its soak,
 * run, spread, dry); only the layout is the object's:
 *
 *  - **gridLayout(N, sample)**: a square of N × N texels over a parametric sheet (sample(u, v) → its point
 *    and normal there, or null where there is none): a hanging cloth's grid (sim/lines.js makeCloth nets:
 *    `netSample`), its uv the cloth's own (0..1 across and down).
 *  - **meshLayout(N, mesh)**: a mesh's uv (0..1) rasterized into N × N texels (each texel the point and
 *    normal of the triangle under its middle); texels apart in the uv but together on the surface (a uv
 *    seam) are joined by where they are (a run goes on over the seam). `L.overlap`: the share of texels
 *    two triangles wanted (a uv that repeats or mirrors: such an object needs its own unwrap first).
 *  - **pointLayout(N, pts, nrm)**: points gathered into cells, a texel a cell, its neighbours the cells round it
 *    (a creature's coat: its fur's vertices, a bird's feathers' roots; render/coatTraceFx.js, sim/coatTrace.js).
 *  - **relink(L, M)**: which way is down now (M: the object's matrixWorld elements, column-major as three.js
 *    has them): each texel's lowest neighbour (its run's way), its height in the world (washed below a water
 *    line), its normal in the world (the rain's and the snow's side); where nothing is lower: off the edge
 *    of a sheet a drip, inside it a pool (link -2: it stays, soaks in or dries). Cheap: again when the sheet
 *    has moved (a sail filled by the wind).
 *
 * One layer block: what the surface is (`kind`: cloth (soaks, spreads, holds a stain), hard (wood painted,
 * metal, glass: beads and runs, nothing soaks in), skin (a film), fur (soaks a little)). The texture
 * (operator/surfaceTraceFig.js) is 2N × 2N: the texel's wet, mud, sand, stain | its colour and dryness;
 * above them the snow.
 *
 *   const L = gridLayout(48, netSample(net)); relink(L);
 *   const S = new SurfaceTrace(L); S.throwFluid({ from, at, fluid: 'wine', amount: 0.4 }); S.step(dt);
 *   S.summary() → { wet, mud, sand, snow, stain: [r, g, b, a], flow }; surfaceReadout(S) in words
 *   clothSoak(material) → water per dry weight soaked through; wetMass(S, net, state) the net's points heavier
 */

export const SURFACE_KINDS = { skin: 0, cloth: 1, fur: 2, hard: 3 };
/** Water a cloth takes up soaked through, per its dry weight (its mass × (1 + soak × wet)): cotton about its own weight, nylon little, a tarpaulin none. */
export const CLOTH_SOAK = { cotton: 1.1, linen: 1.0, canvas: 0.8, sailcloth: 0.8, wool: 1.5, silk: 0.6, nylon: 0.1, polyester: 0.15, leather: 0.4, denim: 1.0, pvc: 0, beads: 0 };
export const clothSoak = (material) => CLOTH_SOAK[material] ?? 0.9;

function blank(N, kind = 'cloth', twoSided = true) {
  const NN = N * N;
  return {
    N, NN, T: NN, nl: 1, base: SURFACE_KINDS[kind] ?? 1, kind, twoSided, cov: null, surface: true,
    mask: new Uint8Array(NN), reg: new Int8Array(NN).fill(-1), P: new Float32Array(NN * 3), n0: new Float32Array(NN * 3),
    Nx: new Float32Array(NN), Ny: new Float32Array(NN), Nz: new Float32Array(NN), H: new Float32Array(NN),
    nb: new Int32Array(NN * 4).fill(-1), grid: new Int32Array(NN * 4).fill(-1), link: new Int32Array(NN).fill(-1), share: new Float32Array(NN).fill(1),
    tex: [[0, 0, N, N]], list: [], texel: 0, overlap: 0, edge: new Uint8Array(NN),
  };
}
/** Its texels' grid neighbours (left, right, below in v, above in v), where they exist; its edge texels; its texel size (m). */
function finish(L) {
  const { N, NN, mask, grid, P } = L;
  let sum = 0, cnt = 0;
  for (let t = 0; t < NN; t++) {
    if (!mask[t]) continue;
    L.list.push(t);
    L.reg[t] = 0;
    const x = t % N, y = (t / N) | 0;
    const nb = [x > 0 ? t - 1 : -1, x < N - 1 ? t + 1 : -1, y > 0 ? t - N : -1, y < N - 1 ? t + N : -1];
    for (let k = 0; k < 4; k++) {
      const n = nb[k] >= 0 && mask[nb[k]] ? nb[k] : -1;
      grid[t * 4 + k] = n;
      if (n < 0) L.edge[t] = 1;
      else if (k === 1 || k === 3) (sum += Math.hypot(P[t * 3] - P[n * 3], P[t * 3 + 1] - P[n * 3 + 1], P[t * 3 + 2] - P[n * 3 + 2])), cnt++;
    }
  }
  L.texel = cnt ? sum / cnt : 0.05;
  return L;
}

/**
 * A sheet's layout from a parametric surface: sample(u, v) → { p: [x, y, z], n: [x, y, z] } or null (no
 * cloth there: cut away). o: { kind (cloth), twoSided (true) }.
 */
export function gridLayout(N, sample, o = {}) {
  const L = blank(N, o.kind ?? 'cloth', o.twoSided ?? true);
  for (let iy = 0; iy < N; iy++)
    for (let ix = 0; ix < N; ix++) {
      const s = sample((ix + 0.5) / N, (iy + 0.5) / N);
      if (!s) continue;
      const t = iy * N + ix;
      L.mask[t] = 1;
      L.P.set(s.p, t * 3);
      L.n0.set(s.n, t * 3);
    }
  finish(L);
  relink(L);
  return L;
}

/** Its texels' places and normals again from the surface as it is now (a cloth moved by the wind; the same texels): then relink. */
export function resample(L, sample) {
  for (const t of L.list) {
    const N = L.N, s = sample(((t % N) + 0.5) / N, (((t / N) | 0) + 0.5) / N);
    if (!s) continue;
    L.P.set(s.p, t * 3);
    L.n0.set(s.n, t * 3);
  }
  return L;
}

/** A hanging cloth's (sim/lines.js makeCloth) surface now: its points bilinear over its grid; u across its columns, v down its rows. null where a cell is cut or burnt away. */
export function netSample(net, x = net.x) {
  const cols = net.cols, rows = net.rows;
  const P = (k, o) => [x[k * 3] - (o?.[0] ?? 0), x[k * 3 + 1] - (o?.[1] ?? 0), x[k * 3 + 2] - (o?.[2] ?? 0)];
  return (u, v) => {
    const fi = u * (cols - 1), fj = v * (rows - 1);
    const i = Math.min(cols - 2, Math.floor(fi)), j = Math.min(rows - 2, Math.floor(fj));
    if (net.cell0 && !net.cell0[i + j * (cols - 1)]) return null;
    if (net.burnt && net.burnt[i + j * (cols - 1)]) return null;
    const a = i + j * cols, b = a + 1, c = a + cols, d = c + 1;
    const s = fi - i, r = fj - j;
    const p = [0, 0, 0];
    for (let q = 0; q < 3; q++) p[q] = (x[a * 3 + q] * (1 - s) + x[b * 3 + q] * s) * (1 - r) + (x[c * 3 + q] * (1 - s) + x[d * 3 + q] * s) * r;
    const du = P(b, P(a)), dv = P(c, P(a));
    const n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return { p, n: [n[0] / l, n[1] / l, n[2] / l] };
  };
}

/**
 * A mesh's layout from its uv: m { pos (Float32Array xyz), uv (0..1), idx (triangles; none: each three
 * vertices one), nrm (optional) }; o: { kind (hard), twoSided (false) }. Texels a uv seam parts are joined
 * where they meet on the surface. → the layout (L.overlap: the share of texels two triangles wanted).
 */
export function meshLayout(N, m, o = {}) {
  const L = blank(N, o.kind ?? 'hard', o.twoSided ?? false);
  const { pos, uv } = m;
  const nv = pos.length / 3;
  const idx = m.idx ?? Uint32Array.from({ length: nv }, (_, i) => i);
  const owner = new Int32Array(L.NN).fill(-1);
  let twice = 0;
  for (let f = 0; f < idx.length; f += 3) {
    const ia = idx[f], ib = idx[f + 1], ic = idx[f + 2];
    const ax = uv[ia * 2] * N, ay = uv[ia * 2 + 1] * N, bx = uv[ib * 2] * N, by = uv[ib * 2 + 1] * N, cx = uv[ic * 2] * N, cy = uv[ic * 2 + 1] * N;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-12) continue;
    // the face's normal (or the vertices', blended)
    const e1 = [pos[ib * 3] - pos[ia * 3], pos[ib * 3 + 1] - pos[ia * 3 + 1], pos[ib * 3 + 2] - pos[ia * 3 + 2]];
    const e2 = [pos[ic * 3] - pos[ia * 3], pos[ic * 3 + 1] - pos[ia * 3 + 1], pos[ic * 3 + 2] - pos[ia * 3 + 2]];
    const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(N - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const wa = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den;
        const wb = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den;
        const wc = 1 - wa - wb;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const t = y * N + x;
        if (owner[t] >= 0 && owner[t] !== f) {
          twice++;
          continue;
        }
        owner[t] = f;
        L.mask[t] = 1;
        for (let q = 0; q < 3; q++) L.P[t * 3 + q] = pos[ia * 3 + q] * wa + pos[ib * 3 + q] * wb + pos[ic * 3 + q] * wc;
        let n = fn;
        if (m.nrm) n = [0, 1, 2].map((q) => m.nrm[ia * 3 + q] * wa + m.nrm[ib * 3 + q] * wb + m.nrm[ic * 3 + q] * wc);
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        L.n0[t * 3] = n[0] / l;
        L.n0[t * 3 + 1] = n[1] / l;
        L.n0[t * 3 + 2] = n[2] / l;
      }
  }
  finish(L);
  L.overlap = L.list.length ? twice / (L.list.length + twice) : 0;
  joinSeams(L);
  relink(L);
  return L;
}

/**
 * A layout from points (a creature's coat, FEAT-197: its merged fur's vertices in its rest frame, a bird's
 * feathers' roots): pts (xyz), nrm (xyz; null: outward from their middle), the points gathered into cells as
 * many as the N × N map holds (a texel a cell: its points' middle and normal); a texel's neighbours the cells
 * round it (the lowest, the highest and the two nearest of the others: the runs' way and the wicking's). The
 * map's texels are not next to each other (L.free: a run goes by the neighbours only; the shader reads the
 * map by vertex). L.cellOf: each point's texel. o: { kind (fur), twoSided (false) }.
 */
export function pointLayout(N, pts, nrm = null, o = {}) {
  const L = blank(N, o.kind ?? 'fur', o.twoSided ?? false);
  L.free = true;
  const n = (pts.length / 3) | 0;
  L.cellOf = new Int32Array(n).fill(-1);
  if (!n) return L;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) (lo[q] = Math.min(lo[q], pts[i * 3 + q])), (hi[q] = Math.max(hi[q], pts[i * 3 + q]));
  const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  // (the cells' size: from the box's surface, grown till its cells fit the map)
  let cs = Math.max(1e-3, Math.sqrt((2 * (ext[0] * ext[1] + ext[1] * ext[2] + ext[0] * ext[2]) + 1e-6) / (L.NN * 1.6)));
  let cells;
  const key = (i) => `${Math.floor((pts[i * 3] - lo[0]) / cs)},${Math.floor((pts[i * 3 + 1] - lo[1]) / cs)},${Math.floor((pts[i * 3 + 2] - lo[2]) / cs)}`;
  for (let k = 0; k < 40; k++) {
    cells = new Map();
    for (let i = 0; i < n && cells.size <= L.NN; i++) {
      const c = key(i);
      if (!cells.has(c)) cells.set(c, cells.size);
    }
    if (cells.size <= L.NN) break;
    cs *= 1.12;
  }
  const P = L.P, n0 = L.n0, cnt = new Float32Array(L.NN);
  for (let i = 0; i < n; i++) {
    const t = cells.get(key(i));
    L.cellOf[i] = t;
    cnt[t]++;
    for (let q = 0; q < 3; q++) {
      P[t * 3 + q] += pts[i * 3 + q];
      n0[t * 3 + q] += nrm ? nrm[i * 3 + q] : 0;
    }
  }
  for (const [c, t] of cells) {
    L.mask[t] = 1;
    L.reg[t] = 0;
    L.list.push(t);
    for (let q = 0; q < 3; q++) P[t * 3 + q] /= cnt[t];
    let l = Math.hypot(n0[t * 3], n0[t * 3 + 1], n0[t * 3 + 2]);
    // (no normal, or its points facing every way (a thin ear's two sides): outward from the middle)
    if (l < 0.2 * cnt[t]) for (let q = 0; q < 3; q++) n0[t * 3 + q] = P[t * 3 + q] - mid[q];
    l = Math.hypot(n0[t * 3], n0[t * 3 + 1], n0[t * 3 + 2]) || 1;
    for (let q = 0; q < 3; q++) n0[t * 3 + q] /= l;
    L.cells = L.cells ?? new Map();
    L.cells.set(c, t);
  }
  // its neighbours: the cells round it
  for (const [c, t] of cells) {
    const [x, y, z] = c.split(',').map(Number);
    const round = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dy && !dz) continue;
          const s = cells.get(`${x + dx},${y + dy},${z + dz}`);
          if (s != null) round.push(s);
        }
    if (round.length < 6) L.edge[t] = 1;
    if (!round.length) continue;
    const dist = (s) => (P[s * 3] - P[t * 3]) ** 2 + (P[s * 3 + 1] - P[t * 3 + 1]) ** 2 + (P[s * 3 + 2] - P[t * 3 + 2]) ** 2;
    round.sort((a, b) => P[a * 3 + 1] - P[b * 3 + 1]);
    const pick = [round[0]];
    if (round.length > 1) pick.push(round[round.length - 1]);
    for (const s of round.slice(1, -1).sort((a, b) => dist(a) - dist(b))) if (pick.length < 4) pick.push(s);
    for (let k = 0; k < pick.length; k++) L.grid[t * 4 + k] = pick[k];
  }
  L.texel = cs;
  L.cellSize = cs;
  L.lo = lo;
  relink(L);
  return L;
}

/** The uv's seams: an edge texel's missing neighbours found where they are on the surface (the nearest texel near enough that is not already its neighbour). */
function joinSeams(L) {
  const { P, grid, N } = L;
  const cs = L.texel * 1.6 || 0.05;
  const key = (x, y, z) => `${Math.floor(x / cs)},${Math.floor(y / cs)},${Math.floor(z / cs)}`;
  const hash = new Map();
  for (const t of L.list) {
    if (!L.edge[t]) continue;
    const k = key(P[t * 3], P[t * 3 + 1], P[t * 3 + 2]);
    let a = hash.get(k);
    if (!a) hash.set(k, (a = []));
    a.push(t);
  }
  for (const t of L.list) {
    if (!L.edge[t]) continue;
    const tx = t % N, ty = (t / N) | 0;
    const cand = [];
    const cx = Math.floor(P[t * 3] / cs), cy = Math.floor(P[t * 3 + 1] / cs), cz = Math.floor(P[t * 3 + 2] / cs);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const s of hash.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            if (s === t || (Math.abs((s % N) - tx) <= 1 && Math.abs(((s / N) | 0) - ty) <= 1)) continue;
            const d = Math.hypot(P[s * 3] - P[t * 3], P[s * 3 + 1] - P[t * 3 + 1], P[s * 3 + 2] - P[t * 3 + 2]);
            if (d < cs) cand.push([d, s]);
          }
    cand.sort((a, b) => a[0] - b[0]);
    let c = 0;
    for (let k = 0; k < 4 && c < cand.length; k++) if (grid[t * 4 + k] < 0) grid[t * 4 + k] = cand[c++][1];
  }
}

/**
 * Which way is down now. M: the surface's frame (three.js matrixWorld.elements, column-major; default
 * the world's). Per texel: its height and normal in the world; its four neighbours sorted for the
 * weave's wicking (TraceMap's order: across, across, down, up); its run's way (the lowest of its eight
 * round it, or a seam's neighbour), else off the edge (a drip) or a pool where it is (-2).
 */
export function relink(L, M = null) {
  const e = M ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const { N, P, n0, H, grid, nb, link, share, mask } = L;
  for (const t of L.list) {
    const x = P[t * 3], y = P[t * 3 + 1], z = P[t * 3 + 2];
    H[t] = e[1] * x + e[5] * y + e[9] * z + e[13];
    const nx = e[0] * n0[t * 3] + e[4] * n0[t * 3 + 1] + e[8] * n0[t * 3 + 2];
    const ny = e[1] * n0[t * 3] + e[5] * n0[t * 3 + 1] + e[9] * n0[t * 3 + 2];
    const nz = e[2] * n0[t * 3] + e[6] * n0[t * 3 + 1] + e[10] * n0[t * 3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    L.Nx[t] = nx / l;
    L.Ny[t] = ny / l;
    L.Nz[t] = nz / l;
  }
  const eps = Math.max(1e-5, L.texel * 0.02);
  for (const t of L.list) {
    // its neighbours by height: the lowest is "down" (wicked into most), the highest "up" (least)
    const g = [grid[t * 4], grid[t * 4 + 1], grid[t * 4 + 2], grid[t * 4 + 3]].filter((n) => n >= 0);
    g.sort((a, b) => H[a] - H[b]);
    const s = [-1, -1, -1, -1];
    if (g.length) s[2] = g[0];
    if (g.length > 1) s[3] = g[g.length - 1];
    if (g.length > 2) s[0] = g[1];
    if (g.length > 3) s[1] = g[2];
    nb.set(s, t * 4);
    // its run's way: the lowest round it (the grid's eight and its seam's neighbours)
    let best = -1, bh = H[t] - eps;
    const tx = t % N, ty = (t / N) | 0;
    // (a layout from points: its texels are not next to each other in the map, only its neighbours count)
    if (!L.free)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = tx + dx, y = ty + dy;
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const n = y * N + x;
        // (straight on before aslant: on a sheet hanging plumb the three below are as low)
        if (mask[n] && H[n] + (dx && dy ? eps * 0.5 : 0) < bh) (bh = H[n] + (dx && dy ? eps * 0.5 : 0)), (best = n);
      }
    for (const n of g) if (H[n] < bh) (bh = H[n]), (best = n);
    // (a coat: nothing lower round it, its belly, chin, a leg's foot: it drips off, unless it faces up (its back's hollow))
    link[t] = best >= 0 ? best : L.free ? (L.Ny[t] > 0.7 ? -2 : -1) : L.edge[t] && edgeFalls(L, t) ? -1 : -2;
    share[t] = best >= 0 ? 0 : 1;
  }
  L.relinked = (L.relinked ?? 0) + 1;
  return L;
}
/** An edge texel with nothing lower round it: does it drip off (a sheet's hem, a roof's eave) or hold it (a dish's rim, the top of a box)? Off when the surface there leans (its normal not straight up). */
const edgeFalls = (L, t) => Math.abs(L.Ny[t]) < 0.94;

/** An object's surface's trace map (a sheet, a library object's). */
export class SurfaceTrace extends TraceMap {
  constructor(L, seed) {
    super(L.N, L, seed);
  }
  get coverage() {
    return null;
  }
  heightOf(t) {
    return this.L.H[t];
  }
  /** The texel nearest a point in the surface's frame (→ -1 none). */
  nearest(p) {
    const P = this.L.P;
    let best = -1, bd = Infinity;
    for (const t of this.L.list) {
      const d = (P[t * 3] - p[0]) ** 2 + (P[t * 3 + 1] - p[1]) ** 2 + (P[t * 3 + 2] - p[2]) ** 2;
      if (d < bd) (bd = d), (best = t);
    }
    return best;
  }
  /** A point's texel (a coat's cell by where it is; else the nearest). */
  texelAt(p) {
    const L = this.L;
    if (L.cells) {
      const t = L.cells.get(`${Math.floor((p[0] - L.lo[0]) / L.cellSize)},${Math.floor((p[1] - L.lo[1]) / L.cellSize)},${Math.floor((p[2] - L.lo[2]) / L.cellSize)}`);
      if (t != null) return t;
    }
    return this.nearest(p);
  }
  /**
   * A splat at a point of the surface (its frame): fluid, amount, radius (m), colour (paint). Every texel
   * within the radius (on the surface: by where they are, so it wraps round an edge onto the next face).
   * → texels written.
   */
  splatAt(p, o = {}) {
    const fl = FLUIDS[o.fluid] ?? FLUIDS.water;
    const k = Math.max(0, FLUID_KEYS.indexOf(o.fluid ?? 'water'));
    const L = this.L, P = L.P;
    const rad = Math.max(o.radius ?? 0.05, L.texel * 0.75);
    const amt = Math.max(0, o.amount ?? 0.5);
    const col = o.colour ?? fl.col;
    let n = 0;
    for (const t of L.list) {
      const d2 = ((P[t * 3] - p[0]) ** 2 + (P[t * 3 + 1] - p[1]) ** 2 + (P[t * 3 + 2] - p[2]) ** 2) / (rad * rad);
      if (d2 >= 1) continue;
      const r = this.r;
      r.v = (r.v * 16807) % 2147483647;
      this.deposit(t, fl, k, amt * (1 - d2) * (0.65 + 0.35 * (r.v / 2147483647)), col);
      n++;
    }
    if (n) this.version++;
    return n;
  }
  /** A splat at a texel's uv (0..1 across its map). */
  splatUV(u, v, o = {}) {
    const N = this.L.N;
    const t0 = Math.min(N - 1, Math.max(0, Math.floor(v * N))) * N + Math.min(N - 1, Math.max(0, Math.floor(u * N)));
    const t = this.L.mask[t0] ? t0 : -1;
    if (t < 0) return 0;
    const P = this.L.P;
    return this.splatAt([P[t * 3], P[t * 3 + 1], P[t * 3 + 2]], o);
  }
  /**
   * A throw at it (the surface's frame): from, at, fluid, amount (a glass ~0.4, a bucket 1), spread (rad),
   * drops, colour. Each drop goes on until it meets the surface (the first texel it passes within a texel
   * and a half of) and lands there. → the hits [{ p, t }].
   */
  throwFluid(o = {}) {
    const from = o.from ?? [0, 1, 1], at = o.at ?? [0, 1, 0];
    const amount = Math.max(0, o.amount ?? 0.4);
    const n = Math.max(1, Math.round(o.drops ?? 10 + amount * 40));
    const spread = o.spread ?? 0.12;
    let d0 = [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
    const l0 = Math.hypot(...d0) || 1;
    d0 = d0.map((x) => x / l0);
    const up = Math.abs(d0[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let s1 = [d0[1] * up[2] - d0[2] * up[1], d0[2] * up[0] - d0[0] * up[2], d0[0] * up[1] - d0[1] * up[0]];
    const l1 = Math.hypot(...s1) || 1;
    s1 = s1.map((x) => x / l1);
    const s2 = [d0[1] * s1[2] - d0[2] * s1[1], d0[2] * s1[0] - d0[0] * s1[2], d0[0] * s1[1] - d0[1] * s1[0]];
    const L = this.L, P = L.P, reach = (L.texel * 1.5) ** 2;
    const rnd = () => ((this.r.v = (this.r.v * 16807) % 2147483647), this.r.v / 2147483647);
    const hits = [];
    for (let i = 0; i < n; i++) {
      const a = rnd() * 2 * Math.PI, rr = spread * Math.sqrt(rnd()) * (i < n * 0.3 ? 0.35 : 1);
      const d = [0, 1, 2].map((q) => d0[q] + s1[q] * Math.cos(a) * rr + s2[q] * Math.sin(a) * rr);
      const ld = Math.hypot(...d);
      let best = -1, bt = Infinity;
      for (const t of L.list) {
        const qx = P[t * 3] - from[0], qy = P[t * 3 + 1] - from[1], qz = P[t * 3 + 2] - from[2];
        const s = (qx * d[0] + qy * d[1] + qz * d[2]) / ld;
        if (s <= 0 || s >= bt) continue;
        const c2 = qx * qx + qy * qy + qz * qz - s * s;
        if (c2 < reach) (bt = s), (best = t);
      }
      if (best < 0) continue;
      const big = i < n * 0.3;
      const share = (amount / n) * (big ? 2.2 : 0.55) * (0.6 + 0.8 * rnd());
      const radius = (big ? 0.03 : 0.012) + 0.03 * Math.sqrt(amount) * rnd();
      const p = [P[best * 3], P[best * 3 + 1], P[best * 3 + 2]];
      this.splatAt(p, { fluid: o.fluid, amount: Math.min(2, share * 22), radius, colour: o.colour });
      hits.push({ p, t: best });
    }
    return hits;
  }
  /** A drop off its edge falls away (the drips list has it: render/bodyDrips.js draws it). */
  landDrop() {}
  /** A point's values (the surface's frame: its nearest texel). */
  read(p) {
    const t = Array.isArray(p) ? this.nearest(p) : p;
    if (t < 0) return null;
    const P = this.L.P;
    return { on: true, wet: this.W[t], flow: this.F[t], mud: this.M[t], sand: this.Sd[t], snow: this.Sn[t], stain: this.St[t], col: [this.C[t * 3], this.C[t * 3 + 1], this.C[t * 3 + 2]], dry: this.Ag[t], y: this.L.H[t], p: [P[t * 3], P[t * 3 + 1], P[t * 3 + 2]] };
  }
  /** Over all of it: how wet (the mean), muddy, sandy, snowed on, the stain's tint (sRGB and its share), the liquid still running. */
  summary() {
    const L = this.L;
    let wet = 0, mud = 0, sand = 0, snow = 0, st = 0, flow = 0, cr = 0, cg = 0, cb = 0, stained = 0;
    for (const t of L.list) {
      wet += Math.min(1, this.W[t] + this.F[t]);
      mud += this.M[t];
      sand += this.Sd[t];
      snow += this.Sn[t];
      flow += this.F[t];
      const s = this.St[t];
      if (s > 0) (st += s), (cr += this.C[t * 3] * s), (cg += this.C[t * 3 + 1] * s), (cb += this.C[t * 3 + 2] * s);
      if (s > 0.05) stained++;
    }
    const n = Math.max(1, L.list.length);
    return { wet: wet / n, mud: mud / n, sand: sand / n, snow: snow / n, flow, stain: st > 0 ? [cr / st, cg / st, cb / st, st / n] : [0, 0, 0, 0], stained: stained / n, texels: L.list.length };
  }
  /** (as a figure's: one region, its whole) */
  regions() {
    const S = this.summary();
    return { m: Float32Array.of(S.wet, S.mud, 0, 0), stain: Float32Array.from(S.stain) };
  }
  stats() {
    const S = this.summary();
    return { N: this.L.N, layers: [{ layer: this.L.kind, wet: S.wet, mud: S.mud, sand: S.sand, stain: S.stained, snow: S.snow }], active: this.act.length, drips: this.dripN };
  }
  /** Wet (soaked and on it) at uv (0..1), bilinear over the texels there: what a cloth's point weighs. */
  wetAt(u, v) {
    const N = this.L.N, fx = Math.max(0, Math.min(N - 1, u * N - 0.5)), fy = Math.max(0, Math.min(N - 1, v * N - 0.5));
    const x = Math.min(N - 2, Math.floor(fx)), y = Math.min(N - 2, Math.floor(fy)), s = fx - x, r = fy - y;
    const w = (t) => (this.L.mask[t] ? Math.min(1, this.W[t] + this.F[t]) : 0);
    const t = y * N + x;
    return (w(t) * (1 - s) + w(t + 1) * s) * (1 - r) + (w(t + N) * (1 - s) + w(t + N + 1) * s) * r;
  }
}

/** What is on it, in words (the Splat tool's readout, the assistant's splat on an object). */
export function surfaceReadout(map) {
  const S = map.summary();
  if (S.wet < 0.005 && S.mud < 0.005 && S.sand < 0.005 && S.snow < 0.005 && S.stained < 0.002) return 'Clean and dry.';
  const pc = (x) => `${Math.round(x * 100)} %`;
  const bits = [`${pc(S.wet)} wet over all`];
  if (S.stained > 0.002) {
    const [r, g, b] = S.stain;
    const c = r > g * 2.5 && r > b * 1.4 ? (r < 0.3 ? 'dark red' : 'red') : r > 0.6 && g > 0.6 && b > 0.6 ? 'pale' : r > b && g > b * 1.3 ? (r + g < 0.5 ? 'dark brown' : 'brown') : 'dark';
    bits.push(`a ${c} stain over ${pc(S.stained)}`);
  }
  if (S.mud > 0.005) bits.push(`mud ${pc(S.mud)}`);
  if (S.sand > 0.005) bits.push(`sand ${pc(S.sand)}`);
  if (S.snow > 0.005) bits.push(`snow ${pc(S.snow)}`);
  if (S.flow > 0.2) bits.push('still running');
  bits.push(`${map.dripN} drips`);
  return bits.join('; ');
}

/**
 * A hanging cloth heavier where it is wet (sim/lines.js nets: a point's inverse mass w0): each point's
 * mass × (1 + soak × its wet), soak by its material (CLOTH_SOAK). state: kept between calls (the dry
 * values: a point the simulation changed since (a pin let go, a tear) taken as its new dry value).
 * → the mean added mass share (0: dry).
 */
export function wetMass(map, net, state) {
  const cols = net.cols, rows = net.rows, n = net.n ?? cols * rows;
  const soak = clothSoak(net.material);
  if (!state.dry || state.dry.length !== n) (state.dry = Float64Array.from(net.w0.subarray(0, n))), (state.last = Float64Array.from(state.dry)); // (as exact as the net's own: a value changed by the simulation told from ours)
  let add = 0, cnt = 0;
  for (let k = 0; k < n; k++) {
    if (net.w0[k] !== state.last[k]) state.dry[k] = net.w0[k];
    const w0 = state.dry[k];
    if (!(w0 > 0)) {
      state.last[k] = net.w0[k];
      continue;
    }
    const i = k % cols, j = (k / cols) | 0;
    const kg = 1 + soak * map.wetAt(i / Math.max(1, cols - 1), j / Math.max(1, rows - 1));
    net.w0[k] = state.last[k] = w0 / kg;
    add += kg - 1;
    cnt++;
  }
  return cnt ? add / cnt : 0;
}
/** The net's points as they were (dry): its map gone. */
export function dryMass(net, state) {
  if (!state.dry) return;
  for (let k = 0; k < state.dry.length; k++) if (net.w0[k] === state.last[k]) net.w0[k] = state.dry[k];
  state.dry = state.last = null;
}
