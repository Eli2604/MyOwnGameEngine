/**
 * A designed object's mesh (the 📦 Objects module): what is sculpted, cut, painted and kept. Plain
 * arrays, so the brushes (objects/sculptMesh.js), the booleans (objects/csg.js), the point-cloud
 * mesher and the photo tools make and change it the same way, in a browser and in node:
 *
 *   { pos: Float32Array (x, y, z a vertex), idx: Uint32Array (3 a triangle),
 *     reg: Uint8Array (a triangle's region: its part, painted), regions: [{ name, color, material }],
 *     col: Float32Array | null (a colour a vertex, 0..1: a scan's), uv: Float32Array | null (a photo's),
 *     texture: { name, mime, data: Uint8Array } | null (the photo it is drawn with) }
 *
 * The primitives (box, sphere, cylinder, cone, torus, capsule, plane) and a voxel block start one;
 * welded (one vertex where the faces meet), so a brush pulls a surface, not its faces apart. Long
 * edges are split where a stroke stretched them (splitLongEdges). toGeometry gives three.js a mesh of
 * it (a group per region); fromObject3D takes any model read from a file (its parts become regions).
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { guessMaterial } from '../models/modelLibrary.js';

/** The primitives an object starts from (their size: 1 m across). */
export const PRIMITIVES = {
  box: 'Box',
  sphere: 'Sphere',
  cylinder: 'Cylinder',
  cone: 'Cone',
  torus: 'Torus',
  capsule: 'Capsule',
  plane: 'Plane',
};
export const PRIMITIVE_KEYS = Object.keys(PRIMITIVES);

export const defaultRegion = (k = 0) => ({ name: k ? `Region ${k + 1}` : 'Body', color: ['#b8a58a', '#8a9db8', '#a8b88a', '#b88a8a', '#8ab8b0', '#b8b08a'][k % 6], material: 'wood' });

/** A three.js geometry as a mesh (welded by position unless weld is false: its uv seams then kept). */
export function fromGeometry(geo, { weld = true, regions = null, region = 0 } = {}) {
  let g = geo.index ? geo : geo.toNonIndexed();
  if (weld) {
    g = g.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g = mergeVertices(g, 1e-5);
  }
  const P = g.getAttribute('position');
  const idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: P.count }, (_, i) => i);
  const pos = Float32Array.from(P.array);
  const uvA = g.getAttribute('uv');
  const colA = g.getAttribute('color');
  // (degenerate triangles out: a sphere's poles welded)
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) if (idx[t] !== idx[t + 1] && idx[t + 1] !== idx[t + 2] && idx[t] !== idx[t + 2]) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  const I = Uint32Array.from(keep);
  return {
    pos,
    idx: I,
    reg: new Uint8Array(I.length / 3).fill(region),
    regions: regions ?? [defaultRegion(0)],
    col: colA ? Float32Array.from({ length: P.count * 3 }, (_, i) => colA.array[Math.floor(i / 3) * colA.itemSize + (i % 3)]) : null,
    uv: uvA ? Float32Array.from(uvA.array) : null,
    texture: null,
  };
}

/** A primitive, about size across (its detail: how many faces; enough to sculpt). */
export function primitive(kind = 'sphere', { size = 1, detail = 1 } = {}) {
  const d = Math.max(0.25, detail);
  const r = size / 2;
  let g;
  if (kind === 'box') g = new THREE.BoxGeometry(size, size, size, Math.round(12 * d), Math.round(12 * d), Math.round(12 * d));
  else if (kind === 'cylinder') g = new THREE.CylinderGeometry(r, r, size, Math.round(48 * d), Math.round(16 * d));
  else if (kind === 'cone') {
    // (turned from its profile: the base from the middle out, then the side up to the tip; closed)
    const nb = Math.round(6 * d), ns = Math.round(16 * d);
    const prof = [];
    for (let i = 0; i <= nb; i++) prof.push(new THREE.Vector2((r * i) / nb, -size / 2));
    for (let i = 1; i <= ns; i++) prof.push(new THREE.Vector2(r * (1 - i / ns), -size / 2 + (size * i) / ns));
    g = new THREE.LatheGeometry(prof, Math.round(48 * d));
  }
  else if (kind === 'torus') g = new THREE.TorusGeometry(r * 0.7, r * 0.3, Math.round(24 * d), Math.round(64 * d));
  else if (kind === 'capsule') g = new THREE.CapsuleGeometry(r * 0.6, size - r * 1.2, Math.round(12 * d), Math.round(32 * d));
  else if (kind === 'plane') g = new THREE.PlaneGeometry(size, size, Math.round(32 * d), Math.round(32 * d)).rotateX(-Math.PI / 2);
  else g = new THREE.SphereGeometry(r, Math.round(64 * d), Math.round(40 * d));
  // (the cylinder's and cone's caps: rings of their own; welded to the side by position)
  const m = fromGeometry(g);
  g.dispose();
  return m;
}

/** A block of n³ voxels, size across: a box of n faces a side (each voxel's face), to carve and sculpt. */
export function voxelBlock(n = 8, size = 1) {
  const g = new THREE.BoxGeometry(size, size, size, n, n, n);
  const m = fromGeometry(g);
  g.dispose();
  return m;
}

/** A copy (nothing shared). */
export function cloneMesh(m) {
  return {
    pos: m.pos.slice(),
    idx: m.idx.slice(),
    reg: m.reg.slice(),
    // (a region's material layers copied too: a step of the undo keeps the stack as it was, objects/materialLayers.js)
    regions: m.regions.map((r) => (r.layers ? { ...r, layers: r.layers.map((l) => ({ ...l, mask: { ...l.mask, ...(l.mask?.strokes ? { strokes: l.mask.strokes.slice() } : {}) }, ...(l.decal ? { decal: { ...l.decal } } : {}) })) } : { ...r })),
    col: m.col ? m.col.slice() : null,
    uv: m.uv ? m.uv.slice() : null,
    texture: m.texture ?? null,
    ...(m.base ? { base: m.base.slice() } : {}),
  };
}

export const vertexCount = (m) => m.pos.length / 3;
export const triangleCount = (m) => m.idx.length / 3;

/** Its bounds: { min, max, size, center }. */
export function meshBounds(m) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = m.pos[i + k];
      if (v < mn[k]) mn[k] = v;
      if (v > mx[k]) mx[k] = v;
    }
  if (!(mn[0] <= mx[0])) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
  return { min: mn, max: mx, size: mx.map((v, k) => v - mn[k]), center: mx.map((v, k) => (v + mn[k]) / 2) };
}

/** Its volume (m³; a closed surface's, the normals out: positive). */
export function meshVolume(m) {
  let v = 0;
  const p = m.pos, I = m.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/**
 * The vertices at one place as one (a uv or a colour seam: several vertices there): → Int32Array, each
 * vertex's first twin (itself when alone). q: the tolerance (m).
 */
export function weldMap(pos, q = 1e-5) {
  const n = pos.length / 3;
  const out = new Int32Array(n);
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] / q)},${Math.round(pos[i * 3 + 1] / q)},${Math.round(pos[i * 3 + 2] / q)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, (out[i] = i));
    else out[i] = j;
  }
  return out;
}

/**
 * Is it closed (watertight): every edge (between welded vertices) in exactly two triangles?
 * → { closed, open (edges in one triangle), over (in more than two) }.
 */
export function edgeStats(m) {
  const W = weldMap(m.pos, 1e-6);
  const E = new Map();
  const I = m.idx;
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = W[I[t + k]], b = W[I[t + ((k + 1) % 3)]];
      if (a === b) continue;
      const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      E.set(key, (E.get(key) ?? 0) + 1);
    }
  let open = 0, over = 0;
  for (const c of E.values()) {
    if (c === 1) open++;
    else if (c > 2) over++;
  }
  return { closed: open === 0 && over === 0 && E.size > 0, open, over, edges: E.size };
}

/** Its vertices moved by a 4×4 matrix (column-major, as three.js's elements). */
export function transformMesh(m, e) {
  const p = m.pos;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    const w = e[3] * x + e[7] * y + e[11] * z + e[15] || 1;
    p[i] = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w;
    p[i + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
    p[i + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) / w;
  }
  // (a mirror turns its triangles inside out: turned back)
  const det = e[0] * (e[5] * e[10] - e[9] * e[6]) - e[4] * (e[1] * e[10] - e[9] * e[2]) + e[8] * (e[1] * e[6] - e[5] * e[2]);
  if (det < 0) for (let t = 0; t < m.idx.length; t += 3) [m.idx[t + 1], m.idx[t + 2]] = [m.idx[t + 2], m.idx[t + 1]];
  return m;
}

/** Two meshes as one (b's regions after a's, unless it names one of a's by name). */
export function mergeMeshes(a, b) {
  const na = a.pos.length / 3, nb = b.pos.length / 3;
  const regions = a.regions.map((r) => ({ ...r }));
  const map = b.regions.map((r) => {
    const k = regions.findIndex((q) => q.name === r.name);
    if (k >= 0) return k;
    regions.push({ ...r });
    return regions.length - 1;
  });
  const pos = new Float32Array((na + nb) * 3);
  pos.set(a.pos);
  pos.set(b.pos, na * 3);
  const idx = new Uint32Array(a.idx.length + b.idx.length);
  idx.set(a.idx);
  for (let i = 0; i < b.idx.length; i++) idx[a.idx.length + i] = b.idx[i] + na;
  const reg = new Uint8Array(idx.length / 3);
  reg.set(a.reg);
  for (let t = 0; t < b.reg.length; t++) reg[a.reg.length + t] = Math.min(255, map[b.reg[t]] ?? 0);
  const col = a.col || b.col ? new Float32Array((na + nb) * 3).fill(1) : null;
  if (col) {
    if (a.col) col.set(a.col);
    if (b.col) col.set(b.col, na * 3);
  }
  // (uv where either has them: an imported model's texture kept through a join)
  const uv = a.uv || b.uv ? new Float32Array((na + nb) * 2) : null;
  if (uv) a.uv && uv.set(a.uv), b.uv && uv.set(b.uv, na * 2);
  return { pos, idx, reg, regions, col, uv, texture: a.texture ?? b.texture ?? null };
}

/**
 * Edges longer than maxLen split at their middle (both triangles on them), again until none is or the
 * mesh has maxTris: where a stroke stretched the surface, it gets faces enough to hold its shape.
 * near(i): only edges with an end that passes (the stroke's vertices); null: all. → how many split.
 */
export function splitLongEdges(m, maxLen, { near = null, maxTris = 400000, passes = 3 } = {}) {
  let total = 0;
  for (let pass = 0; pass < passes; pass++) {
    const P = m.pos, I = m.idx;
    if (I.length / 3 >= maxTris) break;
    const L2 = maxLen * maxLen;
    const mid = new Map();
    let nv = P.length / 3;
    const add = [];
    const ekey = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = I[t + k], b = I[t + ((k + 1) % 3)];
        const key = ekey(a, b);
        if (mid.has(key)) continue;
        if (near && !near(a) && !near(b)) continue;
        const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2];
        if (dx * dx + dy * dy + dz * dz <= L2) continue;
        mid.set(key, nv++);
        add.push([a, b]);
        if (I.length / 3 + add.length * 2 >= maxTris) break;
      }
    if (!add.length) break;
    total += add.length;
    const pos = new Float32Array(nv * 3);
    pos.set(P);
    const col = m.col ? new Float32Array(nv * 3) : null;
    if (col) col.set(m.col);
    const uv = m.uv ? new Float32Array(nv * 2) : null;
    if (uv) uv.set(m.uv);
    // (a layered sculpt's base surface: its midpoints too, objects/objectLayers.js)
    const base = m.base ? new Float32Array(nv * 3) : null;
    if (base) base.set(m.base);
    add.forEach(([a, b], j) => {
      const v = P.length / 3 + j;
      for (let k = 0; k < 3; k++) pos[v * 3 + k] = (P[a * 3 + k] + P[b * 3 + k]) / 2;
      if (col) for (let k = 0; k < 3; k++) col[v * 3 + k] = (m.col[a * 3 + k] + m.col[b * 3 + k]) / 2;
      if (uv) for (let k = 0; k < 2; k++) uv[v * 2 + k] = (m.uv[a * 2 + k] + m.uv[b * 2 + k]) / 2;
      if (base) for (let k = 0; k < 3; k++) base[v * 3 + k] = (m.base[a * 3 + k] + m.base[b * 3 + k]) / 2;
    });
    const out = [];
    const reg = [];
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]];
      const s = [0, 1, 2].map((k) => mid.get(ekey(v[k], v[(k + 1) % 3])));
      const n = s.filter((x) => x !== undefined).length;
      const r = m.reg[t / 3];
      const tri = (a, b, c) => (out.push(a, b, c), reg.push(r));
      if (!n) tri(v[0], v[1], v[2]);
      else if (n === 3) {
        tri(v[0], s[0], s[2]);
        tri(s[0], v[1], s[1]);
        tri(s[2], s[1], v[2]);
        tri(s[0], s[1], s[2]);
      } else if (n === 1) {
        const k = s.findIndex((x) => x !== undefined);
        const a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3];
        tri(a, s[k], c);
        tri(s[k], b, c);
      } else {
        // two split: the one not split is k
        const k = s.findIndex((x) => x === undefined);
        const a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3];
        const sb = s[(k + 1) % 3], sc = s[(k + 2) % 3]; // (on b-c, on c-a)
        tri(sc, sb, c);
        tri(a, b, sb);
        tri(a, sb, sc);
      }
    }
    m.pos = pos;
    m.col = col;
    m.uv = uv;
    if (base) m.base = base;
    m.idx = Uint32Array.from(out);
    m.reg = Uint8Array.from(reg);
    if (near) {
      const n0 = P.length / 3;
      const prev = near;
      near = (i) => i >= n0 || prev(i);
    }
  }
  return total;
}

/** Its average edge length (the brushes' and the splitting's scale). */
export function meanEdge(m) {
  const P = m.pos, I = m.idx;
  let s = 0, n = 0;
  const step = Math.max(3, Math.floor(I.length / 3 / 4000) * 3);
  for (let t = 0; t < I.length; t += step) {
    const a = I[t] * 3, b = I[t + 1] * 3;
    s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    n++;
  }
  return n ? s / n : 0.05;
}

/** The angle (degrees) over which an edge is drawn sharp by default (its normals split: creasedMesh). */
export const CREASE_DEFAULT = 35;
/** Per-vertex arrays a mesh may carry, and their sizes (copied to the twins a split makes). */
export const VERTEX_ARRAYS = [['col', 3], ['uv', 2], ['base', 3]];

/**
 * Its normals for drawing, split at sharp edges: each corner of a face takes the faces round its
 * place (welded: weldMap) that turn from its own by less than `angle` degrees (area-weighted), so
 * a box's faces are flat and a sphere stays smooth; a corner whose normal differs from the others
 * of its vertex gets a vertex of its own (its colour and uv copied). The mesh itself is not changed
 * (the sculpt keeps working on the welded one). angle ≥ 180: smooth everywhere; 0: every face flat.
 * → a mesh as design.js's, plus nrm (Float32Array, a normal a vertex) and src (Int32Array: each new
 * vertex's vertex in m).
 */
export function creasedMesh(m, angle = CREASE_DEFAULT) {
  const P = m.pos, I = m.idx;
  const nt = I.length / 3, nv = P.length / 3;
  const W = weldMap(P);
  // the faces' normals: area-weighted (fa) and unit (fu)
  const fa = new Float64Array(nt * 3), fu = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    fa[t * 3] = nx;
    fa[t * 3 + 1] = ny;
    fa[t * 3 + 2] = nz;
    if (l > 0) (fu[t * 3] = nx / l), (fu[t * 3 + 1] = ny / l), (fu[t * 3 + 2] = nz / l);
  }
  // the faces round each place
  const off = new Int32Array(nv + 1);
  for (let j = 0; j < I.length; j++) off[W[I[j]] + 1]++;
  for (let v = 0; v < nv; v++) off[v + 1] += off[v];
  const inc = new Int32Array(I.length);
  const fill = off.slice(0, nv);
  for (let j = 0; j < I.length; j++) inc[fill[W[I[j]]]++] = (j / 3) | 0;
  const smooth = angle >= 180;
  const cosA = Math.cos((Math.max(0, angle) * Math.PI) / 180) - 1e-6;
  const src = [], nrm = [];
  const idx = new Uint32Array(I.length);
  const made = new Map(); // vertex → [its new vertices]
  const n = [0, 0, 0];
  for (let j = 0; j < I.length; j++) {
    const v = I[j], t = (j / 3) | 0, p = W[v];
    n[0] = n[1] = n[2] = 0;
    for (let e = off[p]; e < off[p + 1]; e++) {
      const f = inc[e];
      if (e > off[p] && inc[e - 1] === f) continue; // (a face at a place twice: once)
      if (f !== t && !smooth && fu[f * 3] * fu[t * 3] + fu[f * 3 + 1] * fu[t * 3 + 1] + fu[f * 3 + 2] * fu[t * 3 + 2] < cosA) continue;
      n[0] += fa[f * 3];
      n[1] += fa[f * 3 + 1];
      n[2] += fa[f * 3 + 2];
    }
    let l = Math.hypot(n[0], n[1], n[2]);
    if (!(l > 0)) {
      n[0] = fu[t * 3];
      n[1] = fu[t * 3 + 1];
      n[2] = fu[t * 3 + 2] || (n[0] || n[1] ? 0 : 1);
      l = Math.hypot(n[0], n[1], n[2]) || 1;
    }
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
    let list = made.get(v);
    if (!list) made.set(v, (list = []));
    let k = -1;
    for (const q of list)
      if (nrm[q * 3] * n[0] + nrm[q * 3 + 1] * n[1] + nrm[q * 3 + 2] * n[2] > 0.99995) {
        k = q;
        break;
      }
    if (k < 0) {
      k = src.length;
      src.push(v);
      nrm.push(n[0], n[1], n[2]);
      list.push(k);
    }
    idx[j] = k;
  }
  const S = Int32Array.from(src);
  const take = (A, c) => {
    const out = new Float32Array(S.length * c);
    for (let i = 0; i < S.length; i++) for (let q = 0; q < c; q++) out[i * c + q] = A[S[i] * c + q];
    return out;
  };
  const out = { ...m, pos: take(P, 3), idx, nrm: Float32Array.from(nrm), src: S };
  for (const [k, c] of VERTEX_ARRAYS) if (m[k]) out[k] = take(m[k], c);
  return out;
}

/**
 * The twins a creased mesh (or a file) has at one place welded back into one vertex, where they
 * agree in everything but their normal (the same uv, colour and base): the mesh a sculpt works on.
 */
export function weldExact(m) {
  const n = m.pos.length / 3;
  const arrs = [['pos', 3], ...VERTEX_ARRAYS].filter(([k]) => m[k]);
  const map = new Int32Array(n);
  const seen = new Map();
  const keep = [];
  for (let i = 0; i < n; i++) {
    let key = '';
    for (const [k, c] of arrs) for (let q = 0; q < c; q++) key += Math.round(m[k][i * c + q] * 1e6) + ',';
    const j = seen.get(key);
    if (j === undefined) {
      seen.set(key, (map[i] = keep.length));
      keep.push(i);
    } else map[i] = j;
  }
  if (keep.length === n) return m;
  const out = { ...m };
  for (const [k, c] of arrs) {
    const A = new Float32Array(keep.length * c);
    keep.forEach((i, j) => A.set(m[k].subarray(i * c, i * c + c), j * c));
    out[k] = A;
  }
  out.idx = Uint32Array.from(m.idx, (i) => map[i]);
  return out;
}

/**
 * three.js's geometry of it: indexed, a group per region (in region order), normals, colours and uv.
 * crease (degrees, < 180): its normals split at sharp edges (creasedMesh; its positions then a copy,
 * userData.src mapping them back to m's vertices); none: smooth over the welded mesh.
 */
export function toGeometry(m0, { crease = null } = {}) {
  const m = crease != null && crease < 180 ? creasedMesh(m0, crease) : m0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  if (m.col) g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
  if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  if (m.src) g.userData.src = m.src;
  const nt = m.idx.length / 3;
  const order = Array.from({ length: nt }, (_, t) => t).sort((a, b) => m.reg[a] - m.reg[b] || a - b);
  const I = new Uint32Array(m.idx.length);
  order.forEach((t, j) => I.set(m.idx.subarray(t * 3, t * 3 + 3), j * 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  let start = 0;
  for (let j = 0; j <= nt; j++)
    if (j === nt || (j > 0 && m.reg[order[j]] !== m.reg[order[j - 1]])) {
      if (j > start) g.addGroup(start * 3, (j - start) * 3, m.reg[order[start]]);
      start = j;
    }
  if (m.nrm) g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3));
  else g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Its materials for drawing (one a region: its colour, or the photo's texture; vertex colours if it has them). */
export function regionMaterials(m, texture = null) {
  return m.regions.map(
    (r) =>
      new THREE.MeshStandardMaterial({
        color: texture || m.col ? 0xffffff : r.color,
        map: texture ?? null,
        vertexColors: !!m.col,
        roughness: 0.8,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
  );
}

/**
 * Any model (an Object3D read from a file) as one mesh: every mesh's triangles in the model's frame
 * (matrix M after), a region for each part (a mesh, or a material of one: guessed materials), its
 * vertex colours or its materials' colours as colours, its uv when a part has one (0, 0 where one
 * has none). materials: the result's `materials` the three.js material of each region (an imported
 * model's textures are found by them: objects/textures.js regionMaps).
 */
export function fromObject3D(root, M = null, { materials = false } = {}) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => o.isMesh && o.geometry?.getAttribute('position') && meshes.push(o));
  const regions = [];
  const regionMats = [];
  const P = [], C = [], U = [], I = [], R = [], BS = [];
  let allBase = true;
  let anyUv = false, anyCol = false;
  const v = new THREE.Vector3();
  // (a glTF mesh of several primitives: their meshes share the positions; read them once)
  const shared = new Map();
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    const uv = g.getAttribute('uv');
    // (a layered sculpt's base surface, kept in the .glb as _BASE: objects/objectLayers.js)
    const bs = g.getAttribute('_base');
    if (!bs) allBase = false;
    if (uv) anyUv = true;
    if (col) anyCol = true;
    const W = M ? new THREE.Matrix4().multiplyMatrices(M, mesh.matrixWorld) : mesh.matrixWorld;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const skey = shared.get(pos);
    const same = skey && skey.W.equals(W);
    const base = same ? skey.base : P.length / 3;
    if (!same) shared.set(pos, { W: W.clone(), base });
    if (!same) for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(W);
      P.push(v.x, v.y, v.z);
      if (col) C.push(col.getX(i), col.getY(i), col.getZ(i));
      else C.push(-1, -1, -1);
      U.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      if (bs) {
        v.fromBufferAttribute(bs, i).applyMatrix4(W);
        BS.push(v.x, v.y, v.z);
      }
    }
    const regionOf = new Map();
    const reg = (mi) => {
      if (!regionOf.has(mi)) {
        const Mt = mats[mi] ?? mats[0];
        const name = [mesh.name || 'mesh', Mt?.name].filter(Boolean).join(' / ');
        const color = Mt?.color?.isColor ? `#${Mt.color.getHexString()}` : '#999999';
        regions.push({ name, color, material: guessMaterial(name, color, { metalness: Mt?.metalness ?? 0, opacity: Mt?.transparent ? Mt.opacity ?? 1 : 1 }), _col: Mt?.color?.isColor ? [Mt.color.r, Mt.color.g, Mt.color.b] : [0.6, 0.6, 0.6] });
        regionMats.push(Mt ?? null);
        regionOf.set(mi, Math.min(255, regions.length - 1));
      }
      return regionOf.get(mi);
    };
    const idx = g.index;
    const count = idx ? idx.count : pos.count;
    const multi = Array.isArray(mesh.material) && g.groups.length > 1;
    const flip = W.determinant() < 0;
    for (let i = 0; i + 2 < count; i += 3) {
      const grp = multi ? g.groups.find((q) => i >= q.start && i < q.start + q.count) : null;
      const r = reg(grp?.materialIndex ?? 0);
      const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      if (flip) I.push(base + a, base + c, base + b);
      else I.push(base + a, base + b, base + c);
      R.push(r);
    }
  }
  // (colours: a vertex without its own takes its region's colour, when some have them)
  let col = null;
  if (anyCol) {
    col = Float32Array.from(C);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const o = I[t + k] * 3;
        if (col[o] < 0) col.set(regions[R[t / 3]]._col, o);
      }
  }
  for (const r of regions) delete r._col;
  return {
    pos: Float32Array.from(P),
    idx: Uint32Array.from(I),
    reg: Uint8Array.from(R),
    regions: regions.length ? regions : [defaultRegion(0)],
    col,
    uv: anyUv && meshes.length ? Float32Array.from(U) : null,
    texture: null,
    ...(materials ? { materials: regionMats } : {}),
    ...(allBase && BS.length === P.length && P.length ? { base: Float32Array.from(BS) } : {}),
  };
}

/** Its triangles as flat positions and parts (models/meshTools.js voxelizeTriangles' input). */
export function triangleSoup(m) {
  const nt = m.idx.length / 3;
  const pos = new Float32Array(nt * 9);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) pos.set(m.pos.subarray(m.idx[t * 3 + k] * 3, m.idx[t * 3 + k] * 3 + 3), t * 9 + k * 3);
  return { pos, part: Uint16Array.from(m.reg) };
}
