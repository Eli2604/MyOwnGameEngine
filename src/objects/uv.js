/**
 * An object's uv (PLAN3 FZ): unwrapped here, in a browser and in node, no library (none small enough to
 * vendor did what is needed; written for this mesh's shape: objects/design.js). Each unwrap gives a new
 * mesh whose vertices are split where its uv parts (a seam: twins at one place, the sculpt moves them as
 * one), so booleans, subdivision and the sculpt carry it as they carry an imported model's.
 *
 *   UNWRAPS                      box, planar, cylinder, sphere, smart (the menu's names)
 *   unwrap(m, kind, { angle, seams, axis, scale })
 *     box        each face by the axis it faces most, in metres (a tiling texture repeats a metre)
 *     planar     along one axis (axis: x, y, z; default: the one most faces face), in metres
 *     cylinder   round the upright (y) axis: u round it (its circumference in metres), v up
 *     sphere     longitude and latitude, 0..1
 *     smart      charts of faces turning less than `angle` (66°) from each other and from their chart's
 *                first, parted at seams marked in the edit mode (`seams`: seamKey's of its edges); each
 *                laid flat along its mean normal, packed into 0..1 (shelves), a margin between
 *   islands(m)                   its uv islands (faces joined by shared uv vertices): [{ faces, box }]
 *   moveIsland(m, faces, M)      their uv through a 2×3 matrix [a, b, c, d, e, f]: u' = a u + c v + e, v' = b u + d v + f
 *   uvStretch(m)                 how far its uv is from its shape (0 none): the mean of each face's area ratio's spread
 */
import { weldMap } from './design.js';

export const UNWRAPS = { smart: 'Smart (charts by sharp edges and seams)', box: 'Box (each face by its axis)', planar: 'Planar (along one axis)', cylinder: 'Cylinder (round y)', sphere: 'Sphere' };

const V = (m, i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const faceN = (m, t) => {
  const a = V(m, m.idx[t * 3]), b = V(m, m.idx[t * 3 + 1]), c = V(m, m.idx[t * 3 + 2]);
  return cross(sub(b, a), sub(c, a));
};
const edgeKey = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
/** A seam's key: its two ends' places (by position, so it outlives the vertices' numbers changing). */
export function seamKey(m, i, j) {
  const p = (v) => `${m.pos[v * 3].toFixed(4)},${m.pos[v * 3 + 1].toFixed(4)},${m.pos[v * 3 + 2].toFixed(4)}`;
  const a = p(i), b = p(j);
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
/** Two axes across a normal. */
function basis(n) {
  const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(up, n));
  const v = cross(n, u);
  return [u, v];
}

/**
 * The mesh rebuilt with a uv a corner: corners of one vertex and one chart share a new vertex (key
 * `vertex|chart`); uvOf(t, k, chart) gives a corner's uv. Its colours and regions kept.
 */
function rebuild(m, chartOf, uvOf) {
  const keyTo = new Map();
  const pos = [], col = m.col ? [] : null, uv = [];
  const idx = new Uint32Array(m.idx.length);
  for (let t = 0; t < m.idx.length / 3; t++)
    for (let k = 0; k < 3; k++) {
      const i = m.idx[t * 3 + k];
      const c = chartOf(t, k);
      const key = `${i}|${c}`;
      let j = keyTo.get(key);
      if (j === undefined) {
        j = pos.length / 3;
        keyTo.set(key, j);
        pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]);
        if (col) col.push(m.col[i * 3], m.col[i * 3 + 1], m.col[i * 3 + 2]);
        uv.push(...uvOf(t, k, c));
      }
      idx[t * 3 + k] = j;
    }
  const R = { ...m, pos: Float32Array.from(pos), idx, col: col ? Float32Array.from(col) : null, uv: Float32Array.from(uv), reg: m.reg.slice(), regions: m.regions.map((r) => ({ ...r })) };
  delete R.base;
  return R;
}

/** Unwrapped (see the top of this file). → a new mesh. */
export function unwrap(m, kind = 'smart', { angle = 66, seams = null, axis = null, scale = 1 } = {}) {
  const nt = m.idx.length / 3;
  if (kind === 'box') {
    const ax = new Int8Array(nt);
    for (let t = 0; t < nt; t++) {
      const n = faceN(m, t);
      const a = [0, 1, 2].reduce((p, q) => (Math.abs(n[q]) > Math.abs(n[p]) ? q : p), 0);
      ax[t] = a * 2 + (n[a] < 0 ? 1 : 0);
    }
    return rebuild(m, (t) => ax[t], (t, k, c) => {
      const p = V(m, m.idx[t * 3 + k]);
      const a = c >> 1, s = c & 1 ? -1 : 1;
      // (as seen from outside: u to the right, v up)
      const uv = a === 0 ? [-s * p[2], p[1]] : a === 1 ? [p[0], -s * p[2]] : [s * p[0], p[1]];
      return [uv[0] / scale, uv[1] / scale];
    });
  }
  if (kind === 'planar') {
    let a = { x: 0, y: 1, z: 2 }[axis];
    if (a === undefined) {
      const s = [0, 0, 0];
      for (let t = 0; t < nt; t++) faceN(m, t).forEach((v, q) => (s[q] += Math.abs(v)));
      a = s.indexOf(Math.max(...s));
    }
    const [u, v] = [[2, 1], [0, 2], [0, 1]][a];
    return rebuild(m, () => 0, (t, k) => {
      const p = V(m, m.idx[t * 3 + k]);
      return [p[u] / scale, p[v] / scale];
    });
  }
  if (kind === 'cylinder' || kind === 'sphere') {
    let cx = 0, cy = 0, cz = 0;
    const n = m.pos.length / 3;
    for (let i = 0; i < n; i++) (cx += m.pos[i * 3] / n), (cy += m.pos[i * 3 + 1] / n), (cz += m.pos[i * 3 + 2] / n);
    let r = 0;
    for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(m.pos[i * 3] - cx, m.pos[i * 3 + 2] - cz));
    const round = (p) => 0.5 + Math.atan2(p[0] - cx, p[2] - cz) / (2 * Math.PI);
    // a face across the seam (its corners' u more than half apart): its low corners on the far side (chart 1)
    const wraps = new Uint8Array(nt);
    for (let t = 0; t < nt; t++) {
      const us = [0, 1, 2].map((k) => round(V(m, m.idx[t * 3 + k])));
      wraps[t] = Math.max(...us) - Math.min(...us) > 0.5 ? 1 : 0;
    }
    const uOf = (t, k) => {
      const u = round(V(m, m.idx[t * 3 + k]));
      return wraps[t] && u < 0.5 ? u + 1 : u;
    };
    const chart = (t, k) => (wraps[t] && round(V(m, m.idx[t * 3 + k])) < 0.5 ? 1 : 0);
    if (kind === 'cylinder') return rebuild(m, chart, (t, k) => [(uOf(t, k) * 2 * Math.PI * Math.max(r, 1e-3)) / scale, m.pos[m.idx[t * 3 + k] * 3 + 1] / scale]);
    let R = 0;
    for (let i = 0; i < n; i++) R = Math.max(R, Math.hypot(m.pos[i * 3] - cx, m.pos[i * 3 + 1] - cy, m.pos[i * 3 + 2] - cz));
    return rebuild(m, chart, (t, k) => {
      const p = V(m, m.idx[t * 3 + k]);
      return [uOf(t, k), 0.5 + Math.asin(Math.max(-1, Math.min(1, (p[1] - cy) / Math.max(R, 1e-6)))) / Math.PI];
    });
  }
  return smart(m, angle, seams);
}

/** Smart: charts grown over edges that turn little and are no seam, each laid flat, packed. */
function smart(m, angle, seams) {
  const nt = m.idx.length / 3;
  const W = weldMap(m.pos);
  const cos = Math.cos((angle * Math.PI) / 180);
  const N = Array.from({ length: nt }, (_, t) => norm(faceN(m, t)));
  const byEdge = new Map();
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const key = edgeKey(W[m.idx[t * 3 + k]], W[m.idx[t * 3 + ((k + 1) % 3)]]);
      (byEdge.get(key) ?? byEdge.set(key, []).get(key)).push(t);
    }
  const chart = new Int32Array(nt).fill(-1);
  const charts = [];
  for (let s = 0; s < nt; s++) {
    if (chart[s] >= 0) continue;
    const id = charts.length;
    const faces = [s];
    chart[s] = id;
    const st = [s];
    while (st.length) {
      const t = st.pop();
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(W[m.idx[t * 3 + k]], W[m.idx[t * 3 + ((k + 1) % 3)]]);
        if (seams?.size && seams.has(seamKey(m, m.idx[t * 3 + k], m.idx[t * 3 + ((k + 1) % 3)]))) continue;
        for (const u of byEdge.get(key) ?? []) {
          if (chart[u] >= 0 || dot(N[u], N[t]) < cos || dot(N[u], N[s]) < cos) continue;
          chart[u] = id;
          faces.push(u);
          st.push(u);
        }
      }
    }
    charts.push({ faces });
  }
  // each laid flat along its mean normal (area-weighted)
  let area = 0;
  for (const C of charts) {
    const n = [0, 0, 0];
    for (const t of C.faces) faceN(m, t).forEach((v, q) => (n[q] += v));
    C.axes = basis(norm(n));
    C.min = [Infinity, Infinity];
    C.max = [-Infinity, -Infinity];
    for (const t of C.faces)
      for (let k = 0; k < 3; k++) {
        const p = V(m, m.idx[t * 3 + k]);
        const u = dot(p, C.axes[0]), v = dot(p, C.axes[1]);
        C.min = [Math.min(C.min[0], u), Math.min(C.min[1], v)];
        C.max = [Math.max(C.max[0], u), Math.max(C.max[1], v)];
      }
    C.w = C.max[0] - C.min[0];
    C.h = C.max[1] - C.min[1];
    area += (C.w + 1e-6) * (C.h + 1e-6);
  }
  // packed on shelves, tallest first, into a square; a margin between
  const side = Math.sqrt(area) * 1.15;
  const gap = side * 0.01;
  const order = charts.map((_, i) => i).sort((a, b) => charts[b].h - charts[a].h);
  let x = 0, y = 0, row = 0, W2 = 0;
  for (const i of order) {
    const C = charts[i];
    if (x > 0 && x + C.w > side) (x = 0), (y += row + gap), (row = 0);
    C.at = [x, y];
    x += C.w + gap;
    row = Math.max(row, C.h);
    W2 = Math.max(W2, x);
  }
  const size = Math.max(W2, y + row, 1e-6);
  return rebuild(m, (t) => chart[t], (t, k, c) => {
    const C = charts[c];
    const p = V(m, m.idx[t * 3 + k]);
    return [(dot(p, C.axes[0]) - C.min[0] + C.at[0]) / size, (dot(p, C.axes[1]) - C.min[1] + C.at[1]) / size];
  });
}

/** Its uv islands: faces joined by a shared vertex (a uv seam has twins: they part islands). */
export function islands(m) {
  if (!m.uv) return [];
  const nt = m.idx.length / 3;
  const parent = new Int32Array(m.pos.length / 3).map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let t = 0; t < nt; t++) {
    const a = find(m.idx[t * 3]);
    for (let k = 1; k < 3; k++) {
      const b = find(m.idx[t * 3 + k]);
      if (a !== b) parent[b] = a;
    }
  }
  const by = new Map();
  for (let t = 0; t < nt; t++) {
    const r = find(m.idx[t * 3]);
    (by.get(r) ?? by.set(r, []).get(r)).push(t);
  }
  return [...by.values()].map((faces) => {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const t of faces)
      for (let k = 0; k < 3; k++) {
        const i = m.idx[t * 3 + k];
        box[0] = Math.min(box[0], m.uv[i * 2]);
        box[1] = Math.min(box[1], m.uv[i * 2 + 1]);
        box[2] = Math.max(box[2], m.uv[i * 2]);
        box[3] = Math.max(box[3], m.uv[i * 2 + 1]);
      }
    return { faces, box };
  });
}

/** The uv of these faces' vertices through a 2×3 matrix [a, b, c, d, e, f]. → a new mesh. */
export function moveIsland(m, faces, M) {
  const uv = m.uv.slice();
  const done = new Set();
  for (const t of faces)
    for (let k = 0; k < 3; k++) {
      const i = m.idx[t * 3 + k];
      if (done.has(i)) continue;
      done.add(i);
      const u = m.uv[i * 2], v = m.uv[i * 2 + 1];
      uv[i * 2] = M[0] * u + M[2] * v + M[4];
      uv[i * 2 + 1] = M[1] * u + M[3] * v + M[5];
    }
  return { ...m, uv };
}

/** How far its uv is from its shape: the spread of each face's uv area over its area (0: none; a uniform scale is none). */
export function uvStretch(m) {
  if (!m.uv) return Infinity;
  const r = [];
  for (let t = 0; t < m.idx.length / 3; t++) {
    const a3 = Math.hypot(...faceN(m, t)) / 2;
    if (a3 < 1e-12) continue;
    const [i, j, k] = [0, 1, 2].map((q) => m.idx[t * 3 + q]);
    const a2 = Math.abs((m.uv[j * 2] - m.uv[i * 2]) * (m.uv[k * 2 + 1] - m.uv[i * 2 + 1]) - (m.uv[k * 2] - m.uv[i * 2]) * (m.uv[j * 2 + 1] - m.uv[i * 2 + 1])) / 2;
    r.push(a2 / a3);
  }
  if (!r.length) return 0;
  const mean = r.reduce((s, x) => s + x, 0) / r.length;
  return Math.sqrt(r.reduce((s, x) => s + (x - mean) ** 2, 0) / r.length) / (mean || 1);
}
