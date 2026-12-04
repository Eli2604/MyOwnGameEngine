import { makeLine, makeCloth, addNet, addLoad, setPin, lineAt, catenaryPoints, CLOTHS } from './lines.js';

/**
 * Lines and hanging cloth a model gives the world (built.lines, built.cloths: models/clothesline.js
 * and any other), made into nets of the one line simulation (sim/lines.js) in world.lines:
 *  - a line: { id, kind, points (its path, local), length, pins: [{ s | 'end', at (local) }] };
 *  - a cloth: { material, origin, u, v (local: across, down), width, height, spacing, wet, color,
 *    name, shape: [[x0, y0, x1, y1], ...] (its pieces in its own frame, x across, y down from its
 *    top: the cells outside them are not cloth: a shirt's sleeves, the legs of a pair of jeans),
 *    fold (a row folded over its line: a sheet hanging both sides), pegs: { line (id), at: [x...]
 *    (across it, m), s0 (the line's s at x = 0) } (pinned to the line's points there: the line
 *    sags under the wash, the wash moves with the line), pinTop, voxels (its cloth's own voxels:
 *    where they burn away, sim/cloth.js, the cloth goes too) }.
 */
export function addBuiltNets(world, built, toWorld, dirToWorld, owner) {
  const byId = new Map();
  for (const L of built.lines ?? []) {
    let pts = L.points.map((p) => toWorld(...p));
    // (longer than its two ends are apart: laid in its catenary from the start)
    if (pts.length === 2 && L.length > Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]) * 1.0005) pts = catenaryPoints(pts[0], pts[1], L.length, 48);
    const N = makeLine({ kind: L.kind, points: pts, length: L.length, name: L.name, owner });
    for (const P of L.pins ?? []) setPin(N, P.s === 'end' ? N.length : P.s, toWorld(...P.at), { kind: P.kind ?? 'post', strength: P.strength ?? 0 });
    if (L.id) byId.set(L.id, N);
    addNet(world, N);
  }
  for (const C of built.cloths ?? []) {
    const u = dirToWorld(C.u ?? [1, 0, 0]), v = dirToWorld(C.v ?? [0, -1, 0]);
    const H = C.fold != null ? 2 * C.height : C.height;
    const N = makeCloth({ material: C.material, origin: toWorld(...C.origin), u, v, width: C.width, height: H, spacing: C.spacing, wet: C.wet, color: C.color, name: C.name, owner });
    N.prop = C.prop ?? null;
    N.garment = C.garment ?? null;
    // (folded over its line: the half past the fold hangs back down behind, a little apart)
    if (C.fold != null) {
      const jf = Math.round(C.height / N.dy);
      const back = dirToWorld([0, 0, 1]);
      for (let j = jf + 1; j < N.rows; j++)
        for (let i = 0; i < N.cols; i++) {
          const k = i + j * N.cols, m = i + (2 * jf - j) * N.cols;
          for (let q = 0; q < 3; q++) N.x[k * 3 + q] = N.x[m * 3 + q] + back[q] * 0.02;
        }
      N.px.set(N.x);
      N.rest0.set(N.x);
      N.foldRow = jf;
      // (a crease: nothing across the fold pushes it open; it only holds it together)
      for (let c = 0; c < N.nc; c++) {
        const ja = Math.floor(N.a[c * 2] / N.cols), jb = Math.floor(N.a[c * 2 + 1] / N.cols);
        const lo = Math.min(ja, jb), hi = Math.max(ja, jb);
        if (lo < jf && hi > jf) N.broken[c] = N.flag[c] === 2 ? 1 : N.broken[c];
        if (lo <= jf && hi > jf && N.flag[c] === 0) N.flag[c] = 1;
      }
    }
    if (C.shape) shapeCloth(N, C.shape, C.fold != null ? N.foldRow : null);
    // pegged to its line: the top row (or the fold) on the line's points
    const line = C.pegs ? byId.get(C.pegs.line) : null;
    const row = C.fold != null ? N.foldRow : 0;
    if (line) {
      const kg = (CLOTHS[C.material]?.gsm ?? 0.15) * (1 + (C.wet ?? 0)) * C.width * H;
      for (const x of C.pegs.at) {
        const i = Math.max(0, Math.min(N.cols - 1, Math.round(x / N.dx)));
        const s = C.pegs.s0 + i * N.dx;
        const at = [0, 0, 0];
        setPin(N, i + row * N.cols, () => lineAt(line, s, at), { kind: 'peg', strength: C.pegStrength ?? 60 });
        addLoad(line, s, kg / C.pegs.at.length);
      }
    } else if (C.pinTop) for (let i = 0; i < N.cols; i += C.pinTop === 'all' ? 1 : C.pinTop) setPin(N, i, N.x.slice(i * 3, i * 3 + 3), { kind: 'ring', strength: C.pinStrength ?? 0 });
    // its fire is its voxels' (sim/cloth.js): where they are gone, it is gone
    if (C.voxels !== false && world.mat) N.burnt = burntBy(world);
    addNet(world, N);
  }
}

/** Is the cloth's voxel at p burnt away (no longer what it was when first asked)? */
function burntBy(w) {
  const first = new Map();
  return (p) => {
    const i = w.voxelAt(p[0], p[1], p[2]);
    if (i < 0) return false;
    if (!first.has(i)) first.set(i, w.mat[i]);
    const m0 = first.get(i);
    return m0 !== 0 && w.mat[i] !== m0;
  };
}

/** The cells outside a cloth's pieces are not cloth: their constraints broken, their points out of it. */
function shapeCloth(N, shape, foldRow) {
  const inside = (i, j) => {
    // (folded: the back half mirrors the front)
    const jj = foldRow != null && j > foldRow ? 2 * foldRow - j : j;
    const x = i * N.dx, y = jj * N.dy;
    return shape.some(([x0, y0, x1, y1]) => x >= x0 - 1e-6 && x <= x1 + 1e-6 && y >= y0 - 1e-6 && y <= y1 + 1e-6);
  };
  const isIn = new Uint8Array(N.n);
  for (let j = 0; j < N.rows; j++) for (let i = 0; i < N.cols; i++) isIn[i + j * N.cols] = inside(i, j) ? 1 : 0;
  const cellIn = (i, j) => inside(i + 0.5, j + 0.5);
  for (let c = 0; c < N.nc; c++) {
    const a = N.a[c * 2], b = N.a[c * 2 + 1];
    if (!isIn[a] || !isIn[b]) N.broken[c] = 1;
    else {
      // (both ends on cloth, but across a gap: the legs' inner edges)
      const ia = a % N.cols, ja = (a - ia) / N.cols, ib = b % N.cols, jb = (b - ib) / N.cols;
      if (ia !== ib && ja !== jb && !cellIn(Math.min(ia, ib), Math.min(ja, jb))) N.broken[c] = 1;
      else if (ia !== ib && ja === jb && !cellIn(Math.min(ia, ib), Math.min(ja, N.rows - 2)) && !cellIn(Math.min(ia, ib), Math.max(0, ja - 1))) N.broken[c] = 1;
      else if (ja !== jb && ia === ib && !cellIn(Math.min(ia, N.cols - 2), Math.min(ja, jb)) && !cellIn(Math.max(0, ia - 1), Math.min(ja, jb))) N.broken[c] = 1;
    }
  }
  // (the points off the cloth: still, out of the way)
  for (let k = 0; k < N.n; k++) if (!isIn[k]) N.w0[k] = 0;
  N.version++;
}
