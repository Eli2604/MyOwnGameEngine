import { sculpt, mergeSculpts } from './sculpt.js';
import { BI, apeVariant } from './apeAnatomy.js';
import { monkeyVariant } from './monkeyAnatomy.js';
import { teethSet } from '../people/body/teethSet.js';

/**
 * A creature's sculpt made whole (pure JS, no three.js: it runs in a worker, creatureSculpt.worker.js,
 * on the main thread where there is none, and in Node): its parts sculpted from its anatomy
 * (render/sculpt.js), its mouth cut open along its line, its face's parts that are not sculpted
 * (the upper lids over the eyes, the mouth's inside, the teeth) built and weighted to their bones,
 * a silverback's saddle laid over its back.
 *
 *   apeSculpt(build, k, data)      a great ape's at k × the finest grid (render/apes.js); data: its figure's
 *                                  variant { build, rest, prims, face } (render/apeAnatomy.js apeVariant: read here when not given)
 *   monkeySculpt(build, k, data)   a monkey's (render/monkeyAnatomy.js monkeyVariant; render/monkeys.js)
 *   sculptData(kind, build)        the variant a sculpt is made from (null while its figure is coming)
 *   cutMouth(part, F, cell)  the head's skin cut along the mouth's line: the lips part as the jaw drops
 *   faceParts(F, o)          the lids, the mouth's inside, the teeth (a sculpt part of their own)
 *   saddle(M, B, rest)       a silverback's silver back
 *   creatureSlot(row, i)     a creature's tooth (12 a row) → its teeth set's slot (FEAT-233 T6)
 *   CREATURE_TEETH           kind → the teeth set its figures name when their variant names none
 *   SCULPT_KINDS             kind → (build, k, data) → the sculpt (what the worker is asked for; it is sent the data)
 *
 * A sculpt (sculpt.js): { position, normal, index, skinIndex, skinWeight, color, fur, bare,
 * vertices, triangles }. bare: 0 hair .. 1 bare skin; 2 wet (an eye, the mouth's inside, a tooth).
 */

/** The parts' grid at the finest (m), and each level of detail's coarsening (render/apes.js). */
// (the body coarser than the face and the hands: a smooth trunk needs few triangles, a face and fingers many)
export const APE_CELL = { body: 0.0196, head: 0.0063, hand: 0.0055, foot: 0.0084 };
export const LOD_K = [1, 2.2, 4.2];
/** A monkey's grid at the finest (m): its parts a third of an ape's or less. */
export const MONKEY_CELL = { body: 0.0077, head: 0.0023, hand: 0.0019, foot: 0.0028 };
/** The eye's opening: the upper lid's edge and the lower's (degrees over and under its axis; the iris reaches ~40°). */
export const LID_OPEN = [33, -35];
const SILVER = [0.26, 0.26, 0.275];

const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A vertex's weights as a map bone → weight. */
function weightsOf(P, v) {
  const m = new Map();
  for (let k = 0; k < 4; k++) {
    const w = P.skinWeight[v * 4 + k];
    if (w > 0) m.set(P.skinIndex[v * 4 + k], (m.get(P.skinIndex[v * 4 + k]) ?? 0) + w);
  }
  return m;
}
/** Weights (a map) written back: the four heaviest, summing to one. */
function setWeights(P, v, m) {
  const top = [...m.entries()].filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = top.reduce((a, [, w]) => a + w, 0) || 1;
  for (let k = 0; k < 4; k++) {
    P.skinIndex[v * 4 + k] = top[k]?.[0] ?? 0;
    P.skinWeight[v * 4 + k] = top[k] ? top[k][1] / s : 0;
  }
  if (!top.length) P.skinWeight[v * 4] = 1;
}
/** Weight moved from one bone to another (f of it). */
function moveW(m, from, to, f) {
  const w = m.get(from);
  if (!w || f <= 0) return;
  m.set(from, w * (1 - f));
  m.set(to, (m.get(to) ?? 0) + w * f);
}

/**
 * The head's skin cut along the mouth's line (F: faceOf's): the vertices nearest the line laid
 * on it and doubled (one for the upper lip's triangles, one for the lower's), every vertex of the
 * lips' region held by its own side's bones only (the upper lip by the head, the lower by the
 * jaw: so no skin is stretched across the open mouth); towards the corners the two sides come
 * together again (the open mouth a lens, its corners closed). A new part.
 */
export function cutMouth(P, F, cell) {
  const y0 = F.mouth[1], xw = F.mw, zf = F.front;
  const n = P.vertices;
  const pos = P.position;
  const inR = (v) => Math.abs(pos[v * 3]) < xw * 1.2 && pos[v * 3 + 2] > zf && Math.abs(pos[v * 3 + 1] - y0) < 0.035 * F.hk;
  // (how much of the cut a place along the line has: whole in the middle, none past the corners)
  const cutK = (x) => 1 - sstep(xw * 0.8, xw * 1.15, Math.abs(x));
  const line = new Int32Array(n).fill(-1);
  const extra = [];
  for (let v = 0; v < n; v++) {
    if (!inR(v)) continue;
    const x = pos[v * 3], y = pos[v * 3 + 1];
    const m = weightsOf(P, v);
    const k = cutK(x);
    if (Math.abs(y - y0) < cell * 0.75 && Math.abs(x) < xw) {
      // on the line: laid on it, and a second of it for the lower lip
      pos[v * 3 + 1] = y0;
      const lo = new Map(m);
      moveW(m, BI.jaw, BI.head, k);
      moveW(m, BI.lipLo, BI.lipUp, k);
      moveW(lo, BI.head, BI.jaw, k);
      moveW(lo, BI.lipUp, BI.lipLo, k);
      setWeights(P, v, m);
      line[v] = n + extra.length;
      extra.push({ v, lo });
      continue;
    }
    // (off the line: its own side's bones)
    const f = k * (1 - sstep(0.02 * F.hk, 0.035 * F.hk, Math.abs(y - y0)));
    if (y > y0) moveW(m, BI.jaw, BI.head, f), moveW(m, BI.lipLo, BI.lipUp, f);
    else moveW(m, BI.head, BI.jaw, f), moveW(m, BI.lipUp, BI.lipLo, f);
    setWeights(P, v, m);
  }
  if (!extra.length) return P;
  const N = n + extra.length;
  const grow = (a, w) => {
    const o = new a.constructor(N * w);
    o.set(a);
    return o;
  };
  const Q = { ...P, position: grow(P.position, 3), normal: grow(P.normal, 3), skinIndex: grow(P.skinIndex, 4), skinWeight: grow(P.skinWeight, 4), color: grow(P.color, 3), fur: grow(P.fur, 1), bare: grow(P.bare, 1), vertices: N };
  extra.forEach(({ v, lo }, i) => {
    const u = n + i;
    for (let c = 0; c < 3; c++) (Q.position[u * 3 + c] = Q.position[v * 3 + c]), (Q.normal[u * 3 + c] = Q.normal[v * 3 + c]), (Q.color[u * 3 + c] = Q.color[v * 3 + c]);
    Q.fur[u] = Q.fur[v];
    Q.bare[u] = Q.bare[v];
    setWeights(Q, u, lo);
  });
  // the triangles on the line: the lower lip's take the second of each
  const idx = N > 65535 ? new Uint32Array(P.index.length) : new Uint16Array(P.index.length);
  idx.set(P.index);
  for (let t = 0; t < idx.length; t += 3) {
    let has = false, sy = 0, cnt = 0;
    for (let k = 0; k < 3; k++) {
      const v = idx[t + k];
      if (line[v] >= 0) has = true;
      else (sy += pos[v * 3 + 1]), cnt++;
    }
    if (!has || !cnt) continue;
    if (sy / cnt < y0) for (let k = 0; k < 3; k++) if (line[idx[t + k]] >= 0) idx[t + k] = line[idx[t + k]];
  }
  Q.index = idx;
  Q.cut = extra.length;
  return Q;
}

/**
 * The face's parts that are not sculpted (F: faceOf's), as a sculpt part: the upper lids (a shell
 * round each eye, on its lid bone: turned down over the eye to close it), the mouth's inside (a
 * dark wet hollow behind the lips, its roof on the head, its floor on the jaw), the teeth (a row
 * on the head, a row on the jaw, the canines long). o.lids, o.mouth, o.teeth: which (all, by default).
 */
export function faceParts(F, { lids = true, mouth = true, teeth = true, segs = 1 } = {}) {
  const P = [], N = [], SI = [], SW = [], C = [], BA = [], I = [], FU = [];
  const add = (p, nrm, bones, col, bare) => {
    P.push(p[0], p[1], p[2]);
    const L = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
    N.push(nrm[0] / L, nrm[1] / L, nrm[2] / L);
    const b = bones.slice(0, 4);
    for (let k = 0; k < 4; k++) SI.push(b[k]?.[0] ?? 0), SW.push(b[k]?.[1] ?? 0);
    C.push(col[0], col[1], col[2]);
    BA.push(bare);
    return P.length / 3 - 1;
  };
  // (a triangle facing out along `out` from where it lies)
  const tri = (a, b, c, out) => {
    const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
    const bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) I.push(a, b, c);
    else I.push(a, c, b);
  };
  const norm = (a) => {
    const L = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / L, a[1] / L, a[2] / L];
  };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // a patch of a sphere round an eye: polar a (from its axis' level up: + up), b across (±), its normals out
  const shell = (E, f, side, up, R, a0, a1, bMax, bone, col, edgeCol, bare, na, nb) => {
    const grid = [];
    for (let i = 0; i <= na; i++) {
      const a = ((a0 + ((a1 - a0) * i) / na) * Math.PI) / 180;
      const row = [];
      for (let j = 0; j <= nb; j++) {
        const b = ((-bMax + (2 * bMax * j) / nb) * Math.PI) / 180;
        const d = [0, 1, 2].map((c) => side[c] * Math.sin(b) + (up[c] * Math.sin(a) + f[c] * Math.cos(a)) * Math.cos(b));
        row.push(add([E[0] + d[0] * R, E[1] + d[1] * R, E[2] + d[2] * R], d, bone, i === 0 ? edgeCol : col, bare));
      }
      grid.push(row);
    }
    for (let i = 0; i < na; i++)
      for (let j = 0; j < nb; j++) {
        const q = grid[i][j], r = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
        const o = [N[q * 3], N[q * 3 + 1], N[q * 3 + 2]];
        tri(q, r, c, o);
        tri(q, c, d, o);
      }
  };
  if (lids)
    for (const s of [1, -1]) {
      const E = [F.eye[0] * s, F.eye[1], F.eye[2]];
      const f = norm([F.eyeAx[0] * s, F.eyeAx[1], F.eyeAx[2]]);
      const side = norm(crs([0, 1, 0], f));
      const up = crs(f, side);
      // the eyeball, on its own bone (its gaze): the pupil, the iris round it and the white (dark in an
      // ape) beyond, by how far from its axis (bare 3 + that: the coat's shader colours it); rings at their edges
      const eb = [[s > 0 ? BI.eyeL : BI.eyeR, 1]];
      const rs = [0, 0.1, 0.19, 0.21, 0.3, 0.4, 0.44, 0.48, 0.62, 0.8, 1, 1.3, 1.65, 2];
      const ne = 14 + 4 * segs;
      const rings = rs.map((r) => {
        const th = (r * Math.PI) / 2;
        const row = [];
        for (let j = 0; j < (r === 0 || r === 2 ? 1 : ne); j++) {
          const ph = (j / ne) * Math.PI * 2;
          const d = [0, 1, 2].map((c) => f[c] * Math.cos(th) + (side[c] * Math.cos(ph) + up[c] * Math.sin(ph)) * Math.sin(th));
          const v = add([E[0] + d[0] * F.re, E[1] + d[1] * F.re, E[2] + d[2] * F.re], d, eb, F.iris ?? [0.08, 0.04, 0.02], 3 + Math.min(r, 0.99));
          FU[v] = F.sclera ?? 0.45;
          row.push(v);
        }
        return row;
      });
      for (let k = 0; k < rings.length - 1; k++) {
        const A = rings[k], B = rings[k + 1];
        for (let j = 0; j < ne; j++) {
          const o = [N[B[0] * 3], N[B[0] * 3 + 1], N[B[0] * 3 + 2]];
          const a0 = A[A.length === 1 ? 0 : j], a1 = A[A.length === 1 ? 0 : (j + 1) % ne], b0 = B[B.length === 1 ? 0 : j], b1 = B[B.length === 1 ? 0 : (j + 1) % ne];
          const out = (v) => [P[v * 3] - E[0], P[v * 3 + 1] - E[1], P[v * 3 + 2] - E[2]];
          if (A.length > 1) tri(a0, a1, b1 === b0 ? b0 : b1, out(a0));
          if (B.length > 1) tri(a0, b1, b0, out(b0));
          void o;
        }
      }
      // the upper lid: a shell a little out from the eyeball, from just over its middle up and back under
      // the brow (turned down over the eye on its bone); the lower lid under it, still
      const lb = [[s > 0 ? BI.lidL : BI.lidR, 1]];
      const dark = F.lidEdge.map((q) => q * 0.4);
      // (open, the upper lid's edge just over the iris's top and the lower one under it: the iris and the pupil
      // show, as an animal's do; LID_OPEN, a blink turns the upper one down past the lower)
      shell(E, f, side, up, F.re * 1.1, LID_OPEN[0], 150, 74, lb, F.lid, dark, 0.95, 5 * segs + 1, 8 * segs);
      shell(E, f, side, up, F.re * 1.08, LID_OPEN[1], -150, 70, [[BI.head, 1]], F.lid, dark, 0.95, 4 * segs + 1, 8 * segs);
    }
  if (mouth) {
    // the mouth's inside: a hollow behind the lips (seen from within), its roof on the head, its floor on the jaw
    const c = [F.mouth[0], F.mouth[1], F.mouth[2] - F.depth];
    const r = [F.mw * 0.92, F.inside[1] * F.hk, F.depth * 0.85];
    const nu = 6 * segs + 2, nv = 10 * segs;
    const grid = [];
    for (let i = 0; i <= nu; i++) {
      const th = (i / nu) * Math.PI;
      const row = [];
      for (let j = 0; j <= nv; j++) {
        const ph = (j / nv) * Math.PI * 2;
        const d = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
        const p = [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]];
        const jw = sstep(c[1] + 0.004 * F.hk, c[1] - 0.004 * F.hk, p[1]);
        // (dark red at the lips, black deep in)
        const k = sstep(c[2] - r[2] * 0.2, c[2] + r[2], p[2]);
        const col = [0.012 + 0.05 * k, 0.004 + 0.008 * k, 0.004 + 0.008 * k];
        row.push(add(p, [-d[0] / r[0], -d[1] / r[1], -d[2] / r[2]], [[BI.head, 1 - jw], [BI.jaw, jw]], col, 2));
      }
      grid.push(row);
    }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = grid[i][j], b = grid[i][j + 1], cc = grid[i + 1][j + 1], d = grid[i + 1][j];
        // (facing in)
        const o = [N[a * 3], N[a * 3 + 1], N[a * 3 + 2]];
        tri(a, b, cc, o);
        tri(a, cc, d, o);
      }
  }
  if (teeth) {
    // the teeth along an arc behind the lips, in their gums: broad chisel incisors, the canines
    // (long, a male's longest), the cheek teeth low and square; yellowed, on dark gums. FEAT-233 T6: each tooth a slot of
    // its teeth set (F.teeth.set: resolved, people/body/teethSet.js; none: as a human-adult's), its class, state, size, length
    // and colour from it: a missing one not drawn, a stump short, a broken one shorter, a fang or tusk long and pointed
    const T = F.teeth;
    const S = T.set && typeof T.set === 'object' ? T.set : null;
    const front = F.mouth[2] - T.back;
    const ivory = [0.3, 0.25, 0.14], gumC = [0.09, 0.035, 0.035];
    const prism = (x, z, y0, len, rw, rd, tipK, dir, bone, col, code) => {
      // (rounded: six sides round an oval, not a box)
      const base = Array.from({ length: 6 }, (_, k) => [Math.cos((k / 6) * Math.PI * 2 + 0.52) * rw, Math.sin((k / 6) * Math.PI * 2 + 0.52) * rd]);
      const tops = [];
      for (let k = 0; k < 6; k++) {
        const [ax, az] = base[k], [bx, bz] = base[(k + 1) % 6];
        const p0 = [x + ax, y0, z + az], p1 = [x + bx, y0, z + bz];
        const p2 = [x + bx * tipK, y0 + dir * len, z + bz * tipK], p3 = [x + ax * tipK, y0 + dir * len, z + az * tipK];
        const out = [(ax + bx) / 2, 0, (az + bz) / 2];
        const q = [p0, p1, p2, p3].map((p) => add(p, out, bone, col, code));
        tri(q[0], q[1], q[2], out);
        tri(q[0], q[2], q[3], out);
        tops.push(p3);
      }
      const capN = [0, dir, 0];
      const q = tops.map((p) => add(p, capN, bone, col, code));
      for (let k = 1; k < 5; k++) tri(q[0], q[k], q[k + 1], capN);
    };
    for (const [row, dir, bone] of [[0, -1, [[BI.head, 1]]], [1, 1, [[BI.jaw, 1]]]]) {
      const y0 = F.mouth[1] + (row ? -0.004 : 0.004) * F.hk - dir * 0.007 * F.hk;
      for (let i = 0; i < 12; i++) {
        const sd = i < 6 ? 1 : -1, j = i % 6;
        // (incisors 0, 1; the canine 2; the cheek teeth 3..5, further back along the arc)
        const ang = [0.13, 0.38, 0.66, 0.92, 1.12, 1.3][j];
        // (the lower row a little inside the upper: the bite)
        const x = sd * T.w * Math.sin(ang) * (row ? 0.94 : 1), z = front - T.w * (1 - Math.cos(ang)) * 1.6 - (row ? 0.002 * F.hk : 0);
        const s = S?.slots?.[creatureSlot(row, i)] ?? null;
        const gone = s?.state === 'missing';
        const cls = s?.class;
        const canine = cls ? cls === 'canine' || cls === 'fang' || cls === 'tusk' : j === 2, cheek = cls ? cls === 'premolar' || cls === 'molar' : j > 2;
        const lk = s ? s.len * (s.state === 'stump' ? 0.15 : s.state === 'broken' ? 1 - s.chip : 1) : 1, sz = s?.size ?? 1;
        const len = (canine ? T.canine * (row ? 0.8 : 1) : cheek ? T.len * 0.55 : T.len) * lk + 0.0045 * F.hk;
        const rw = T.r * sz * (canine ? 1.05 : cheek ? 1.25 : 1.15), rd = T.r * sz * (canine ? 1.1 : cheek ? 1.25 : 0.55);
        const tint = s ? toothTint(s.colour ?? (s.state === 'gold' ? GOLD_TOOTH : S.shade)) : null;
        const shade = ivory.map((c, k) => c * (tint ? tint[k] : 1) * (0.85 + 0.15 * Math.cos(i * 2.3)));
        if (!gone) prism(x, z, y0, len, rw, rd, canine ? 0.22 : cheek ? 0.85 : 0.8, dir, bone, shade, 2.25);
        // its gum: a dark band at its root
        prism(x, z, y0 - dir * 0.0015 * F.hk, 0.005 * F.hk, rw * 1.25, rd * 1.3, 1.05, dir, bone, gumC, 2);
      }
    }
  }
  const nv = P.length / 3;
  return {
    position: Float32Array.from(P), normal: Float32Array.from(N), index: Uint16Array.from(I), skinIndex: Uint16Array.from(SI), skinWeight: Float32Array.from(SW),
    color: Float32Array.from(C), fur: Float32Array.from({ length: nv }, (_, i) => FU[i] ?? 0), bare: Float32Array.from(BA), vertices: nv, triangles: I.length / 3,
  };
}

/** The teeth set each kind's figures name when their variant names none (FEAT-233 T6: an ape's as a human-adult's). */
export const CREATURE_TEETH = { ape: 'anatomy/teeth/ape', monkey: 'anatomy/teeth/ape' };
/**
 * A creature's tooth (faceParts: row 0 upper, 1 lower; i 0..11, 0..5 on its left (+x) from the middle out, 6..11 on its
 * right) → its slot in a teeth set (people/body/teethSet.js: 0..15 the upper row from his right, 16..31 the lower): the
 * incisors 7, 8 and 6, 9, the canines 5, 10, the cheek teeth 4..2 and 11..13 (+16 below). The third molars, 0, 1, 14, 15:
 * not drawn.
 */
export function creatureSlot(row, i) {
  const j = i % 6;
  return (i < 6 ? 8 + j : 7 - j) + (row ? 16 : 0);
}
// (BASE_SHADE: a human-adult set's, people/body/teethSet.js: the natural off-white since FEAT-349, no tint)
const GOLD_TOOTH = '#d4a640', BASE_SHADE = '#dbd1b8';
const lin3 = (hex) => [16, 8, 0].map((b) => Math.pow(((parseInt(hex.slice(1), 16) >> b) & 255) / 255, 2.2));
/** A tooth's colour as a tint of the creature's ivory (linear; 1: a human-adult's shade). */
function toothTint(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? '') || hex.toLowerCase() === BASE_SHADE) return null;
  const a = lin3(hex), b = lin3(BASE_SHADE);
  return a.map((c, k) => c / b[k]);
}
/** A variant with its teeth set resolved into it (F.teeth.set: its own id, else the kind's; not read yet: as it is). */
function withTeethSet(V, kind) {
  const T = V?.face?.teeth;
  if (!T || (T.set && typeof T.set === 'object')) return V;
  const S = teethSet(T.set ?? CREATURE_TEETH[kind]);
  return S ? { ...V, face: { ...V.face, teeth: { ...T, set: S } } } : V;
}

/** A silverback's saddle: silver over his back, his loins and the backs of his thighs, shorter hair there. */
export function saddle(M, B, rest) {
  if (!(B.saddle > 0)) return;
  const y0 = rest[BI.pelvis][1] - 0.2, y1 = rest[BI.spine2][1] + 0.16;
  for (let v = 0; v < M.vertices; v++) {
    if (M.bare[v] > 0.3) continue;
    const x = M.position[v * 3], y = M.position[v * 3 + 1], z = M.position[v * 3 + 2];
    // (on the trunk and the thighs' backs, not the arms; behind)
    const k = B.saddle * sstep(0.02, -0.06, z) * sstep(-0.1, 0.35, M.normal[v * 3 + 2] * -1) * sstep(y0, y0 + 0.14, y) * sstep(y1, y1 - 0.14, y) * sstep(0.3, 0.2, Math.abs(x));
    if (k <= 0) continue;
    for (let c = 0; c < 3; c++) M.color[v * 3 + c] += (SILVER[c] - M.color[v * 3 + c]) * k;
    M.fur[v] *= 1 - 0.45 * k;
  }
}

/**
 * A great ape's sculpt (its figure's prims: render/apeAnatomy.js) at k × the finest grid: its parts, its mouth cut
 * and its face's parts (not on the coarsest level, k ≥ 4: too small to see there), its saddle.
 */
export function apeSculpt(build, k = 1, data = apeVariant(build)) {
  if (!data) throw new Error(`apeSculpt: the figure of ${build} is not read`);
  const { build: B, rest, prims, face: F } = data;
  const fine = k < 4;
  const hc = APE_CELL.head * k;
  const head = sculpt(prims.head, { cell: hc });
  const parts = [sculpt(prims.body, { cell: APE_CELL.body * k }), fine ? cutMouth(head, F, hc) : head];
  for (const h of prims.hands) parts.push(sculpt(h, { cell: Math.min(APE_CELL.hand * k, 0.02) }));
  for (const f of prims.feet) parts.push(sculpt(f, { cell: Math.min(APE_CELL.foot * k, 0.022) }));
  if (fine) parts.push(faceParts(F, { segs: k < 1.6 ? 2 : 1 }));
  const M = mergeSculpts(parts);
  saddle(M, B, rest);
  M.face = fine;
  return M;
}

/** A monkey's sculpt (its figure's prims: render/monkeyAnatomy.js) at k × its finest grid: as an ape's, its tail in its body. */
export function monkeySculpt(build, k = 1, data = monkeyVariant(build)) {
  if (!data) throw new Error(`monkeySculpt: the figure of ${build} is not read`);
  const { prims, face: F } = data;
  const fine = k < 4;
  const hc = MONKEY_CELL.head * k;
  const head = sculpt(prims.head, { cell: hc });
  const parts = [sculpt(prims.body, { cell: MONKEY_CELL.body * k }), fine ? cutMouth(head, F, hc) : head];
  for (const h of prims.hands) parts.push(sculpt(h, { cell: Math.min(MONKEY_CELL.hand * k, 0.008) }));
  for (const f of prims.feet) parts.push(sculpt(f, { cell: Math.min(MONKEY_CELL.foot * k, 0.009) }));
  if (fine) parts.push(faceParts(F, { segs: 1 }));
  const M = mergeSculpts(parts);
  M.face = fine;
  return M;
}

/** What the worker can be asked for: kind → (build, k, data) → a sculpt. */
export const SCULPT_KINDS = { ape: apeSculpt, monkey: monkeySculpt };
/** The figure's variant a kind's build is sculpted from (sent to the worker with the ask); null while it is coming. */
export const sculptData = (kind, build) => withTeethSet(kind === 'ape' ? apeVariant(build) : monkeyVariant(build), kind);
