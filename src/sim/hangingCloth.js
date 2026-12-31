import { makeLine, makeCloth, addNet, addLoad, setPin, lineAt, catenaryPoints, sealCloth, seamCloth, CLOTHS } from './lines.js';
import { followPin } from './pinFollow.js';

/**
 * Lines and hanging cloth a model gives the world (built.lines, built.cloths: library/models/clothesline.json
 * and any other), made into nets of the one line simulation (sim/lines.js) in world.lines:
 *  - a line: { id, kind, points (its path, local), length, pins: [{ s | 'end', at (local) }] };
 *  - a cloth: { material, origin, u, v (local: across, down), width, height, spacing, wet, color,
 *    name, shape: [[x0, y0, x1, y1], ...] (its pieces in its own frame, x across, y down from its
 *    top: the cells outside them are not cloth: a shirt's sleeves, the legs of a pair of jeans),
 *    fold (a row folded over its line: a sheet hanging both sides), pegs: { line (id), at: [x...]
 *    (across it, m), s0 (the line's s at x = 0) } (pinned to the line's points there: the line
 *    sags under the wash, the wash moves with the line), pinTop, voxels (its cloth's own voxels:
 *    where they burn away, sim/cloth.js, the cloth goes too) }.
 * Cloth placed in scenes (PLAN3 EX: library/models/curtain.json, tent.json …: the cloth works: curtains, tents, awnings, banners, flags,
 * tarpaulins) says more of how it is cut and hung:
 *  - profile: [[x, y, z], ...] (local, from its origin): its rows follow this line instead of going
 *    straight down (over a tent's ridge and down its walls, over a load, down an awning's slope and
 *    its valance); width across it as before; slack (0.03: cut that much longer than the line it
 *    follows, so it gives when pushed instead of ringing like a drum);
 *  - outline: [[x, y], ...] (its own frame: x across, y down from its top): what is outside is not
 *    cloth (a gable end, a banner's swallowtail);
 *  - fullness (> 1: cut wider than the `width` it hangs over, gathered in pleats between its rings)
 *    with rings (points between two rings) and rail: true (the rings run along the rail: drawn aside
 *    it stays gathered, sim/lines.js slideRings; railFix: 'left' | 'right' | 'both' | 'none': which
 *    end ring is tied to the rail's end);
 *  - slits: [x, ...] (m across) from slitFrom (m down): cut into strips there (a strip curtain, a
 *    bead curtain: the strips hang side by side, nothing drawn missing);
 *  - pins: [{ x, y (m across and down; y 'top': the top-most cloth point of its column), strength,
 *    kind }], pinTop ('all' | n | 'shape': every column's top-most point), pinBottom / pinLeft /
 *    pinRight (every n-th point of that edge) with their strengths (pinStrength, stakeStrength):
 *    a tent's stakes, a flag's hoist, a tarpaulin's lashings;
 *  - calm (taut: simulated only while something stirs it), wall (a man does not push through it: he
 *    cuts it, sim/clothCut.js), hung (what it comes off: 'rail', 'stakes', ...), look (how it is
 *    drawn: render/ropes.js), boxes: [{ c, half, yaw }] (local: what it lies over), draw (false: no
 *    hand draws it aside), seams ({ rows, cols, edges, strength }: its hems and seams, sim/lines.js
 *    seamCloth: stronger there, and a tear stops at them: PLAN3 GD).
 */
export function addBuiltNets(world, built, toWorld, dirToWorld, owner) {
  const byId = new Map();
  for (const L of built.lines ?? []) {
    let pts = L.points.map((p) => toWorld(...p));
    // (longer than its two ends are apart: laid in its catenary from the start)
    if (pts.length === 2 && L.length > Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]) * 1.0005) pts = catenaryPoints(pts[0], pts[1], L.length, 48);
    const N = makeLine({ kind: L.kind, points: pts, length: L.length, name: L.name, owner, seg: L.seg, tail: L.tail, voxels: L.voxels, touch: L.touch, sub: L.sub, loads: L.loads });
    for (const P of L.pins ?? []) {
      const i = setPin(N, P.s === 'end' ? N.length : P.s, toWorld(...P.at), { kind: P.kind ?? 'post', strength: P.strength ?? 0, voxel: !!P.voxel });
      // (on an object or a part of it: follows it in Play, sim/pinFollow.js; WP-CABLES4)
      if (P.follow) followPin(N, i, P.follow);
    }
    // (hooks kept on the net for render/ropes.js: a marker at each hook's place along the line)
    if (L.hooks?.length) N.hooks = L.hooks.map((h) => ({ ...h }));
    // (an object's own line, objects/objectLines.js: not stepped past solveWithin m from the eye, drawn as a strip past stripBeyond)
    if (L.solveWithin > 0) N.solveWithin = L.solveWithin;
    if (L.stripBeyond > 0) N.stripBeyond = L.stripBeyond;
    if (L.id) byId.set(L.id, N);
    addNet(world, N);
  }
  for (const C of built.cloths ?? []) {
    const u = dirToWorld(C.u ?? [1, 0, 0]), v = dirToWorld(C.v ?? [0, -1, 0]);
    const H = C.fold != null ? 2 * C.height : C.height;
    const full = Math.max(1, C.fullness ?? 1);
    const slack = C.profile ? 1 + (C.slack ?? 0) : 1;
    const N = makeCloth({ material: C.material, origin: toWorld(...C.origin), u, v, width: C.width * full, height: H * slack, spacing: C.spacing, wet: C.wet, color: C.color, name: C.name, owner, calm: C.calm, wall: C.wall });
    N.prop = C.prop ?? null;
    N.garment = C.garment ?? null;
    N.look = C.look ?? null;
    N.hung = C.hung ?? (C.pegs ? 'line' : 'rail');
    N.draw = C.draw !== false && !C.wall;
    if (C.swayK != null) N.swayK = C.swayK;
    // (an object's own sail, objects/objectLines.js: which, and not stepped past solveWithin m from the eye)
    if (C.sail) N.sail = C.sail;
    if (C.solveWithin > 0) N.solveWithin = C.solveWithin;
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
    // hung as it is cut: its rows along a profile, gathered in pleats between its rings
    const re = Math.max(2, 2 * Math.round((C.rings ?? 4) / 2));
    if (C.profile || full > 1) shapeHang(N, C, toWorld, dirToWorld, full, re, slack);
    if (C.shape) shapeCloth(N, C.shape, C.fold != null ? N.foldRow : null);
    if (C.outline) shapeCloth(N, null, null, C.outline), (N.shaped = true);
    if (C.shape || C.outline) sealCloth(N);
    if (C.slits?.length) slitCloth(N, C.slits.map((x) => x * full), C.slitFrom ?? 0);
    // (its hems and seams: a tear stops there)
    if (C.seams) seamCloth(N, C.seams);
    // pegged to its line: the top row (or the fold) on the line's points
    const line = C.pegs ? byId.get(C.pegs.line) : null;
    const row = C.fold != null ? N.foldRow : 0;
    const here = (k) => N.x.slice(k * 3, k * 3 + 3);
    if (line) {
      const kg = (CLOTHS[C.material]?.gsm ?? 0.15) * (1 + (C.wet ?? 0)) * C.width * H;
      for (const x of C.pegs.at) {
        const i = Math.max(0, Math.min(N.cols - 1, Math.round(x / N.dx)));
        const s = C.pegs.s0 + i * N.dx;
        const at = [0, 0, 0];
        setPin(N, i + row * N.cols, () => lineAt(line, s, at), { kind: 'peg', strength: C.pegStrength ?? 60 });
        addLoad(line, s, kg / C.pegs.at.length);
      }
    } else if (full > 1 || C.rail) {
      // on rings: every re-th column of its top row; on a rail they run along it
      const rings = [];
      for (let i = 0; i < N.cols; i += re) rings.push(i);
      if (rings[rings.length - 1] !== N.cols - 1) rings.push(N.cols - 1);
      for (const i of rings) setPin(N, i, here(i), { kind: 'ring', strength: C.pinStrength ?? 0 });
      if (C.rail) {
        const a = here(0), b = here(N.cols - 1);
        // (the rail: from the first ring on, as long as the cloth's own width at most)
        const fix = C.railFix ?? 'left';
        const O = toWorld(...(C.railFrom ?? C.origin)), len = C.railLength ?? C.width;
        const s0 = (a[0] - O[0]) * u[0] + (a[1] - O[1]) * u[1] + (a[2] - O[2]) * u[2];
        N.rail = { a: O, u, length: len, gap: re * N.dx * 0.985, min: 0.014, rings: rings.map((i, q) => ({ k: i, s: s0 + ((b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1] + (b[2] - a[2]) * u[2]) * (i / (N.cols - 1)), fixed: (q === 0 && (fix === 'left' || fix === 'both')) || (q === rings.length - 1 && (fix === 'right' || fix === 'both')) })) };
        N.rail.span0 = Math.abs(N.rail.rings[rings.length - 1].s - N.rail.rings[0].s);
      }
    } else if (C.pinTop === 'shape') {
      for (let i = 0; i < N.cols; i++) for (let j = 0; j < N.rows; j++) if (N.w0[i + j * N.cols] > 0) {
        setPin(N, i + j * N.cols, here(i + j * N.cols), { kind: C.pinKind ?? 'lacing', strength: C.pinStrength ?? 0 });
        break;
      }
    } else if (C.pinTop) for (let i = 0; i < N.cols; i += C.pinTop === 'all' ? 1 : C.pinTop) setPin(N, i, here(i), { kind: C.pinKind ?? 'ring', strength: C.pinStrength ?? 0 });
    // its other edges: stakes along the foot, a hoist, lashings
    const edge = (n, kf, kind, strength) => {
      if (!n) return;
      const len = kf === 'b' ? N.cols : N.rows;
      for (let q = 0; q < len; q += n === 'all' ? 1 : n) {
        const k = kf === 'b' ? q + (N.rows - 1) * N.cols : kf === 'l' ? q * N.cols : N.cols - 1 + q * N.cols;
        if (N.w0[k] > 0 && !N.pins.has(k)) setPin(N, k, here(k), { kind, strength });
      }
      // (its last point too: a corner is always held)
      const last = kf === 'b' ? N.n - 1 : kf === 'l' ? (N.rows - 1) * N.cols : N.n - 1;
      if (n !== 'all' && N.w0[last] > 0 && !N.pins.has(last)) setPin(N, last, here(last), { kind, strength });
    };
    edge(C.pinBottom, 'b', 'stake', C.stakeStrength ?? 180);
    edge(C.pinLeft, 'l', 'lacing', C.pinStrength ?? 0);
    edge(C.pinRight, 'r', 'lacing', C.pinStrength ?? 0);
    for (const P of C.pins ?? []) {
      const i = Math.max(0, Math.min(N.cols - 1, Math.round((P.x * full) / N.dx)));
      let j = P.y === 'top' ? 0 : Math.max(0, Math.min(N.rows - 1, Math.round((P.y * slack) / N.dy)));
      if (P.y === 'top') while (j < N.rows - 1 && !(N.w0[i + j * N.cols] > 0)) j++;
      const k = i + j * N.cols;
      if (N.w0[k] > 0) setPin(N, k, P.to ? toWorld(...P.to) : here(k), { kind: P.kind ?? 'lacing', strength: P.strength ?? 0 });
    }
    // (what it lies over: still boxes in the world's frame)
    if (C.boxes?.length) {
      const f = dirToWorld([0, 0, 1]);
      const yaw = Math.atan2(f[0], f[2]);
      N.boxes = C.boxes.map((B) => ({ c: toWorld(...B.c), half: [B.half[2], B.half[1], B.half[0]], yaw: yaw + (B.yaw ?? 0) }));
    }
    // (nothing above its hem is ground to it: its own rail, the bar it hangs from)
    let low = Infinity;
    for (let k = 0; k < N.n; k++) if (N.w0[k] > 0) low = Math.min(low, N.x[k * 3 + 1]);
    N.groundTop = low + 0.3;
    // its fire is its voxels' (sim/cloth.js): where they are gone, it is gone
    if (C.voxels !== false && world.mat) N.burnt = burntBy(world);
    addNet(world, N);
  }
}

/**
 * A cloth hung as it is cut: its rows along C.profile (local points from its origin: over a ridge,
 * down a wall) and its columns gathered between its rings (full > 1: cut wider than it hangs, each
 * stretch between two rings folded out and back: pleats, front and behind in turn).
 */
function shapeHang(N, C, toWorld, dirToWorld, full, re, slack = 1) {
  const O = C.origin, cols = N.cols, rows = N.rows;
  const lu = C.u ?? [1, 0, 0], lv = C.v ?? [0, -1, 0];
  const ln = [lu[1] * lv[2] - lu[2] * lv[1], lu[2] * lv[0] - lu[0] * lv[2], lu[0] * lv[1] - lu[1] * lv[0]];
  // the profile's place at s m along it (local offset)
  const prof = C.profile ?? null;
  const seg = [];
  if (prof) for (let q = 1; q < prof.length; q++) seg.push(Math.hypot(prof[q][0] - prof[q - 1][0], prof[q][1] - prof[q - 1][1], prof[q][2] - prof[q - 1][2]));
  const down = (s) => {
    if (!prof) return [lv[0] * s, lv[1] * s, lv[2] * s];
    let q = 0;
    while (q < seg.length - 1 && s > seg[q]) s -= seg[q++];
    const t = seg[q] > 0 ? s / seg[q] : 0; // (past its end: on along its last stretch)
    return [prof[q][0] + (prof[q + 1][0] - prof[q][0]) * t, prof[q][1] + (prof[q + 1][1] - prof[q][1]) * t, prof[q][2] + (prof[q + 1][2] - prof[q][2]) * t];
  };
  const dxs = N.dx / full; // (a column's step along the rail)
  const e = Math.sqrt(Math.max(0, N.dx * N.dx - dxs * dxs)); // (and out of its plane: the pleat)
  for (let j = 0; j < rows; j++) {
    const d = down((j * N.dy) / slack);
    for (let i = 0; i < cols; i++) {
      const m = Math.floor(i / re), t = i - m * re;
      const off = full > 1 ? Math.min(t, re - t) * e * (m % 2 ? -1 : 1) : 0;
      const p = toWorld(O[0] + lu[0] * i * dxs + d[0] + ln[0] * off, O[1] + lu[1] * i * dxs + d[1] + ln[1] * off, O[2] + lu[2] * i * dxs + d[2] + ln[2] * off);
      N.x.set(p, (i + j * cols) * 3);
    }
  }
  N.px.set(N.x);
  N.rest0.set(N.x);
}

/** A cloth cut into strips: at each x (m across) from y0 (m down) what holds it together across is gone (nothing of it missing: the strips hang side by side). */
function slitCloth(N, xs, y0) {
  const cut = new Uint8Array(N.cols);
  for (const x of xs) {
    const i = Math.round(x / N.dx - 0.5);
    if (i >= 0 && i < N.cols - 1) cut[i] = 1; // (between columns i and i + 1)
  }
  const j0 = Math.round(y0 / N.dy);
  for (let c = 0; c < N.nc; c++) {
    const a = N.a[c * 2], b = N.a[c * 2 + 1];
    const ia = a % N.cols, ib = b % N.cols;
    if (ia === ib) continue;
    const ja = (a - ia) / N.cols, jb = (b - ib) / N.cols;
    if (Math.min(ja, jb) < j0) continue;
    // (the row the strips hang from stays whole)
    if (ja === jb && ja === j0 && j0 > 0) continue;
    const lo = Math.min(ia, ib), hi = Math.max(ia, ib);
    for (let i = lo; i < hi; i++)
      if (cut[i]) {
        N.broken[c] = 1;
        break;
      }
  }
  N.strips = true;
  N.version++;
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
function shapeCloth(N, shape, foldRow, outline = null) {
  const inPoly = (x, y) => {
    let on = false;
    for (let q = 0, p = outline.length - 1; q < outline.length; p = q++) {
      const [xa, ya] = outline[q], [xb, yb] = outline[p];
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) on = !on;
    }
    return on;
  };
  const inside = (i, j) => {
    // (folded: the back half mirrors the front)
    const jj = foldRow != null && j > foldRow ? 2 * foldRow - j : j;
    const x = i * N.dx, y = jj * N.dy;
    // (an outline: a point on it or within a hair of it counts)
    if (outline) return inPoly(x, y) || inPoly(x + 1e-4, y + 1e-4) || inPoly(x - 1e-4, y + 1e-4) || inPoly(x + 1e-4, y - 1e-4) || inPoly(x - 1e-4, y - 1e-4);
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
