import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The ground cover's meshes (PLAN3 BP; render/groundCover.js draws them, instanced): each a small
 * detailed model at its real size (m), its colours in its vertices, its origin at its foot.
 *
 *  Mushrooms: fly agaric (a red cap flecked with white warts, white gills, a ring on its stem, a
 *  bulb at its foot), porcini (a fat brown bun on a bulbous, netted stem, yellow pores), chanterelle
 *  (an apricot funnel with a wavy rim, ridged under), honey fungus (slender, a honey cap with a dark
 *  centre and a ring; in clusters), fairy-ring champignon (a little tan bell on a wiry stem),
 *  bracket (a banded shelf, its local +z out of the wood).
 *  Grass: a tussock (fine blades, some dead and straw), seed heads (culms over the leaves, nodding
 *  panicles), sedge (broad arching blades, a brown spike), fescue (a blue-green dome of needles).
 *  Wildflowers: daisy, poppy, cornflower, buttercup, bluebell, clover, foxglove (each its stem,
 *  leaves and head as it grows; their reference height in FLOWER_REF_H, scaled to each one's).
 */

function rnd(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Its colour in every vertex (or by a function of the vertex), only position, normal, color kept. */
function paint(g, col) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position;
  const c = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const v = typeof col === 'function' ? col(P.getX(i), P.getY(i), P.getZ(i), i) : col;
    c[i * 3] = v[0];
    c[i * 3 + 1] = v[1];
    c[i * 3 + 2] = v[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A lathe of [r, y] points, each point's colour cols[j] (or one). */
function lathe(pts, cols, segs = 14) {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  const n = pts.length;
  const idx = g.index ? null : null;
  void idx;
  // (indexed: vertex i is point i % n of its segment)
  const c = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) {
    const v = Array.isArray(cols[0]) ? cols[i % n] ?? cols[cols.length - 1] : cols;
    c.set(v, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const out = g.toNonIndexed();
  out.deleteAttribute('uv');
  out.computeVertexNormals();
  return out;
}
function merge(list) {
  const g = mergeGeometries(list.map((x) => {
    const y = x.index ? x.toNonIndexed() : x;
    for (const k of Object.keys(y.attributes)) if (!['position', 'normal', 'color'].includes(k)) y.deleteAttribute(k);
    return y;
  }));
  g.computeBoundingSphere();
  return g;
}
/** A tapering cylinder from a to b (a stem), coloured. */
function stem(a, b, r0, r1, col, seg = 5) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
  g.translate(0, L / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  g.translate(A.x, A.y, A.z);
  return paint(g, col);
}
/** A curved stem through points, as tapering pieces. */
function curve(pts, r0, r1, col) {
  const out = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const t0 = k / (pts.length - 1), t1 = (k + 1) / (pts.length - 1);
    out.push(stem(pts[k], pts[k + 1], r0 + (r1 - r0) * t0, r0 + (r1 - r0) * t1, col));
  }
  return out;
}
/**
 * A flat curved strip (a blade, a leaf, a petal): from `base` along direction (az, el), length L,
 * width W (its outline by `shape(t)` 0..1), bent down by `bend` (rad over its length), coloured
 * from c0 at its base to c1 at its tip. `cup` curls it across.
 */
function strip(base, az, el, L, W, bend, c0, c1, opt = {}) {
  const segs = opt.segs ?? 4;
  const shape = opt.shape ?? ((t) => 1 - t);
  const cup = opt.cup ?? 0;
  const pos = [], col = [];
  const pts = [];
  let a = el;
  let p = base.slice();
  const side = [Math.cos(az + Math.PI / 2), 0, Math.sin(az + Math.PI / 2)];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const w = (W / 2) * shape(t);
    const up = [Math.cos(a) * Math.cos(az), Math.sin(a), Math.cos(a) * Math.sin(az)];
    // across it, the strip's normal-ish (for the cup)
    const nrm = [-Math.sin(a) * Math.cos(az), Math.cos(a), -Math.sin(a) * Math.sin(az)];
    pts.push({ p: p.slice(), w, nrm, c: mix(c0, c1, t) });
    p = [p[0] + up[0] * (L / segs), p[1] + up[1] * (L / segs), p[2] + up[2] * (L / segs)];
    a -= bend / segs;
  }
  const vtx = (q, s) => [q.p[0] + side[0] * q.w * s + q.nrm[0] * cup * q.w * Math.abs(s), q.p[1] + side[1] * q.w * s + q.nrm[1] * cup * q.w * Math.abs(s), q.p[2] + side[2] * q.w * s + q.nrm[2] * cup * q.w * Math.abs(s)];
  for (let k = 0; k < segs; k++) {
    const A = pts[k], B = pts[k + 1];
    const a0 = vtx(A, -1), a1 = vtx(A, 1), b0 = vtx(B, -1), b1 = vtx(B, 1);
    pos.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
    col.push(...A.c, ...A.c, ...B.c, ...A.c, ...B.c, ...B.c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function blob(c, r, col, sy = 1, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.scale(1, sy, 1);
  g.translate(c[0], c[1], c[2]);
  return paint(g, col);
}

// ---- mushrooms --------------------------------------------------------------------------------

const WHITE = [0.94, 0.92, 0.86];

function flyAgaric() {
  const r = rnd(11);
  const parts = [];
  parts.push(blob([0, 0.01, 0], 0.017, [0.92, 0.9, 0.82], 0.7));
  parts.push(lathe([[0.013, 0.004], [0.0115, 0.03], [0.0095, 0.08], [0.0095, 0.104]], [0.95, 0.93, 0.86], 10));
  // the ring hanging from the stem
  parts.push(lathe([[0.0098, 0.088], [0.015, 0.08], [0.017, 0.073]], WHITE, 12));
  // the cap: red over, white gills under
  const red = [0.78, 0.07, 0.03], orange = [0.92, 0.3, 0.06];
  parts.push(lathe([[0.0001, 0.134], [0.02, 0.132], [0.04, 0.125], [0.054, 0.113], [0.062, 0.102], [0.06, 0.098], [0.032, 0.1], [0.012, 0.104], [0.0001, 0.105]], [red, red, mix(red, orange, 0.3), mix(red, orange, 0.7), orange, WHITE, WHITE, WHITE, WHITE], 20));
  // the warts: white flecks over the cap
  for (let k = 0; k < 22; k++) {
    const t = Math.sqrt(r()) * 0.92;
    const a = r() * Math.PI * 2;
    const rr = t * 0.06;
    const y = 0.134 - 0.03 * t * t - 0.004 * t;
    const g = new THREE.IcosahedronGeometry(0.0035 + r() * 0.003, 0);
    g.scale(1, 0.45, 1);
    // tilt to the cap's slope
    g.rotateZ(-t * 0.9);
    g.rotateY(-a);
    g.translate(Math.cos(a) * rr, y + 0.001, Math.sin(a) * rr);
    parts.push(paint(g, WHITE));
  }
  return merge(parts);
}
function porcini() {
  const parts = [];
  const stemC = [0.86, 0.8, 0.66], net = [0.78, 0.7, 0.55];
  parts.push(lathe([[0.0001, 0], [0.022, 0.004], [0.028, 0.026], [0.025, 0.055], [0.018, 0.08], [0.016, 0.094]], [stemC, net, stemC, net, stemC, stemC], 14));
  const brown = [0.42, 0.24, 0.11], rim = [0.62, 0.42, 0.22], pore = [0.86, 0.78, 0.42];
  parts.push(lathe([[0.0001, 0.127], [0.03, 0.124], [0.054, 0.112], [0.068, 0.096], [0.071, 0.086], [0.066, 0.08], [0.036, 0.084], [0.016, 0.089], [0.0001, 0.09]], [brown, brown, mix(brown, rim, 0.4), rim, rim, pore, pore, pore, pore], 20));
  return merge(parts);
}
function chanterelle() {
  const c = [0.96, 0.64, 0.14], c2 = [0.98, 0.74, 0.3];
  const g = lathe([[0.0001, 0], [0.007, 0.002], [0.0075, 0.02], [0.011, 0.034], [0.022, 0.046], [0.034, 0.052], [0.032, 0.055], [0.016, 0.05], [0.0001, 0.046]], [c, c2, c2, c2, c2, c, c, c, c], 24);
  // the wavy, lobed rim
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const rr = Math.hypot(x, z);
    if (rr < 0.012) continue;
    const a = Math.atan2(z, x);
    const f = ((rr - 0.012) / 0.022) ** 1.5;
    const k = 1 + 0.16 * f * Math.sin(5 * a + 0.7) + 0.06 * f * Math.sin(11 * a);
    P.setXYZ(i, x * k, y + 0.005 * f * Math.sin(5 * a + 2), z * k);
  }
  g.computeVertexNormals();
  return merge([g]);
}
function honey() {
  const parts = [];
  const st = [0.82, 0.7, 0.48];
  parts.push(lathe([[0.006, 0], [0.005, 0.03], [0.0045, 0.07], [0.0045, 0.078]], [mix(st, [0.45, 0.35, 0.22], 0.6), st, st, st], 8));
  parts.push(lathe([[0.0048, 0.068], [0.009, 0.064], [0.0095, 0.061]], [0.95, 0.9, 0.75], 10));
  const dark = [0.42, 0.27, 0.12], honeyC = [0.8, 0.56, 0.22], gill = [0.9, 0.82, 0.62];
  parts.push(lathe([[0.0001, 0.087], [0.008, 0.086], [0.02, 0.082], [0.031, 0.075], [0.034, 0.071], [0.03, 0.069], [0.012, 0.073], [0.0001, 0.075]], [dark, dark, mix(dark, honeyC, 0.6), honeyC, honeyC, gill, gill, gill], 16));
  return merge(parts);
}
function champignon() {
  const parts = [];
  const tan = [0.84, 0.7, 0.52], pale = [0.93, 0.86, 0.72];
  parts.push(lathe([[0.0035, 0], [0.003, 0.03], [0.0028, 0.058]], pale, 6));
  parts.push(lathe([[0.0001, 0.072], [0.008, 0.07], [0.016, 0.063], [0.021, 0.055], [0.02, 0.053], [0.008, 0.058], [0.0001, 0.06]], [mix(tan, [0.6, 0.45, 0.3], 0.5), tan, tan, pale, pale, pale, pale], 14));
  return merge(parts);
}
function bracket() {
  // a shelf (+z out of the wood), banded brown, cream and grey; pale pores under
  const g = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI);
  g.scale(0.07, 0.016, 0.055);
  const bands = [[0.38, 0.26, 0.16], [0.62, 0.55, 0.45], [0.3, 0.26, 0.24], [0.8, 0.74, 0.62]];
  return merge([
    paint(g, (x, y, z) => {
      if (y < -0.002) return [0.92, 0.88, 0.78];
      const r = Math.hypot(x / 0.07, z / 0.055);
      return bands[Math.floor(r * 7) % 4];
    }),
  ]);
}

export const MUSHROOM_MESHES = { flyAgaric, porcini, chanterelle, honey, champignon, bracket };

// ---- grass --------------------------------------------------------------------------------------

const ROOT = [0.16, 0.24, 0.08];
function tussock() {
  const r = rnd(21);
  const parts = [];
  for (let k = 0; k < 42; k++) {
    const dead = r() < 0.22;
    const az = r() * Math.PI * 2;
    const tip = dead ? [0.72, 0.64, 0.4] : mix([0.34, 0.52, 0.16], [0.5, 0.62, 0.22], r());
    parts.push(strip([Math.cos(az) * 0.02 * r(), 0, Math.sin(az) * 0.02 * r()], az, 1.25 + r() * 0.3, 0.22 + r() * 0.3, 0.007, 0.6 + r() * 0.9, ROOT, tip));
  }
  return merge(parts);
}
function seedHeads() {
  const r = rnd(22);
  const parts = [];
  for (let k = 0; k < 26; k++) {
    const az = r() * Math.PI * 2;
    parts.push(strip([0, 0, 0], az, 1.2 + r() * 0.3, 0.16 + r() * 0.18, 0.006, 0.5 + r() * 0.6, ROOT, mix([0.36, 0.52, 0.18], [0.55, 0.6, 0.25], r())));
  }
  for (let k = 0; k < 6; k++) {
    const az = r() * Math.PI * 2;
    const L = 0.45 + r() * 0.3;
    const lean = 0.06 + r() * 0.1;
    const top = [Math.cos(az) * lean, L, Math.sin(az) * lean];
    const mid = [top[0] * 0.4, L * 0.55, top[2] * 0.4];
    parts.push(...curve([[0, 0, 0], mid, top], 0.0016, 0.001, [0.6, 0.62, 0.3]));
    // the panicle: spikelets hanging off the top 12 cm
    const gold = r() < 0.5 ? [0.82, 0.72, 0.42] : [0.66, 0.5, 0.5];
    for (let s = 0; s < 14; s++) {
      const t = s / 14;
      const p = [top[0] + Math.cos(az) * 0.02 * t, top[1] - 0.12 * t, top[2] + Math.sin(az) * 0.02 * t];
      const a2 = r() * Math.PI * 2;
      parts.push(strip(p, a2, -0.6 - r() * 0.5, 0.012 + r() * 0.01, 0.004, 0, gold, mix(gold, [1, 1, 1], 0.2), { segs: 1, shape: (u) => 1 - u * 0.7 }));
    }
  }
  return merge(parts);
}
function sedge() {
  const r = rnd(23);
  const parts = [];
  for (let k = 0; k < 18; k++) {
    const az = r() * Math.PI * 2;
    parts.push(strip([0, 0, 0], az, 1.3 + r() * 0.2, 0.3 + r() * 0.25, 0.012, 1.3 + r() * 0.8, [0.14, 0.22, 0.07], mix([0.24, 0.38, 0.12], [0.36, 0.46, 0.16], r()), { segs: 5, cup: 0.4 }));
  }
  for (let k = 0; k < 3; k++) {
    const az = r() * Math.PI * 2;
    const top = [Math.cos(az) * 0.05, 0.38 + r() * 0.12, Math.sin(az) * 0.05];
    parts.push(stem([0, 0, 0], top, 0.0018, 0.0014, [0.32, 0.42, 0.16]));
    parts.push(blob([top[0], top[1] + 0.012, top[2]], 0.005, [0.32, 0.22, 0.12], 3.2, 0));
  }
  return merge(parts);
}
function fescue() {
  const r = rnd(24);
  const parts = [];
  for (let k = 0; k < 64; k++) {
    const az = r() * Math.PI * 2;
    const el = 0.9 + r() * 0.65;
    parts.push(strip([0, 0, 0], az, el, 0.1 + r() * 0.1, 0.003, 0.3 + r() * 0.4, [0.24, 0.32, 0.26], mix([0.44, 0.58, 0.56], [0.58, 0.68, 0.62], r()), { segs: 3 }));
  }
  return merge(parts);
}
export const GRASS_MESHES = { tussock, seedHeads, sedge, fescue };

// ---- wildflowers ---------------------------------------------------------------------------------

const STEM = [0.28, 0.45, 0.16];
const LEAF = [0.24, 0.42, 0.14];
/** Each species' reference height (its mesh), scaled to each flower's own. */
export const FLOWER_REF_H = { daisy: 0.1, poppy: 0.45, cornflower: 0.4, buttercup: 0.3, bluebell: 0.28, clover: 0.1, foxglove: 1.0 };

/** A ring of n petals round c, facing up (tilted by `open` rad from flat). */
function petals(c, n, L, W, open, col0, col1, opt = {}) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const az = (k / n) * Math.PI * 2 + (opt.jitter ?? 0) * Math.sin(k * 7.3);
    out.push(strip(c, az, open, L, W, opt.bend ?? 0, col0, col1, { segs: opt.segs ?? 2, shape: opt.shape ?? ((t) => Math.sin(Math.PI * (0.15 + 0.85 * t)) * (1 - 0.2 * t)), cup: opt.cup ?? 0 }));
  }
  return out;
}
function rosette(n, L, W, col, seed, lift = 0.25) {
  const r = rnd(seed);
  const out = [];
  for (let k = 0; k < n; k++) out.push(strip([0, 0.002, 0], (k / n) * Math.PI * 2 + r(), lift, L * (0.7 + 0.3 * r()), W, 0.4, mix(col, [0.1, 0.2, 0.05], 0.3), col, { segs: 3, shape: (t) => Math.sin(Math.PI * Math.min(1, 0.1 + t)) }));
  return out;
}
function daisy() {
  const top = [0.006, 0.1, 0];
  return merge([
    ...rosette(5, 0.035, 0.012, LEAF, 31, 0.15),
    ...curve([[0, 0, 0], [0.004, 0.05, 0], top], 0.0011, 0.0009, STEM),
    ...petals(top, 20, 0.013, 0.003, 0.12, [0.98, 0.98, 0.96], [0.98, 0.86, 0.9], { shape: () => 1 }),
    blob([top[0], top[1] + 0.001, top[2]], 0.0042, [0.98, 0.8, 0.1], 0.5),
  ]);
}
function poppy() {
  const top = [0.02, 0.45, 0.01];
  const red = [0.86, 0.08, 0.04], dark = [0.08, 0.03, 0.03];
  return merge([
    ...rosette(4, 0.08, 0.02, LEAF, 32, 0.3),
    ...curve([[0, 0, 0], [0.01, 0.2, 0], [0.02, 0.38, 0.005], top], 0.0018, 0.0014, STEM),
    ...petals(top, 4, 0.034, 0.042, 0.75, dark, red, { cup: 0.5, bend: -0.4, segs: 3, shape: (t) => Math.sin(Math.PI * (0.25 + 0.7 * t)) }),
    blob([top[0], top[1] + 0.008, top[2]], 0.006, [0.45, 0.5, 0.35], 1.1),
    blob([top[0], top[1] + 0.003, top[2]], 0.009, [0.07, 0.05, 0.08], 0.5, 0),
  ]);
}
function cornflower() {
  const top = [0.01, 0.4, 0];
  const blue = [0.2, 0.36, 0.92], deep = [0.32, 0.18, 0.6];
  const parts = [...curve([[0, 0, 0], [0.006, 0.2, 0], top], 0.0014, 0.0011, STEM)];
  for (let k = 0; k < 3; k++) parts.push(strip([0.003, 0.08 + k * 0.08, 0], k * 2.1, 0.9, 0.05, 0.004, 0.3, LEAF, LEAF));
  parts.push(blob([top[0], top[1] - 0.004, top[2]], 0.005, [0.3, 0.42, 0.24], 1.3, 0)); // (the bract cup)
  // the florets: little trumpets, frilled, round and out
  for (let k = 0; k < 9; k++) {
    const az = (k / 9) * Math.PI * 2;
    const c = [top[0] + Math.cos(az) * 0.003, top[1] + 0.002, top[2] + Math.sin(az) * 0.003];
    const g = new THREE.ConeGeometry(0.0055, 0.014, 6, 1, true);
    g.rotateX(Math.PI); // (open end out)
    g.translate(0, 0.007, 0);
    g.rotateZ(-0.9);
    g.rotateY(-az);
    g.translate(...c);
    parts.push(paint(g, blue));
  }
  parts.push(blob([top[0], top[1] + 0.006, top[2]], 0.004, deep, 0.8));
  return merge(parts);
}
function buttercup() {
  const top = [0.01, 0.3, 0];
  const y = [0.99, 0.84, 0.05];
  const parts = [...rosette(5, 0.04, 0.025, LEAF, 34, 0.2), ...curve([[0, 0, 0], [0.008, 0.15, 0], top], 0.0012, 0.001, STEM)];
  parts.push(...petals(top, 5, 0.011, 0.011, 0.6, [0.9, 0.75, 0.05], y, { cup: 0.35, shape: (t) => Math.sin(Math.PI * (0.25 + 0.75 * t)) }));
  parts.push(blob([top[0], top[1] + 0.002, top[2]], 0.0028, [0.75, 0.75, 0.2], 0.7));
  return merge(parts);
}
function bluebell() {
  const col = [0.4, 0.34, 0.86], lip = [0.5, 0.45, 0.92];
  const pts = [[0, 0, 0], [0.005, 0.12, 0], [0.025, 0.22, 0], [0.06, 0.27, 0], [0.09, 0.26, 0]];
  const parts = [...curve(pts, 0.0016, 0.001, STEM)];
  // strap leaves
  for (let k = 0; k < 4; k++) parts.push(strip([0, 0.001, 0], k * 1.7 + 0.4, 1.0, 0.22, 0.01, 1.2, LEAF, [0.3, 0.48, 0.18], { segs: 4, cup: 0.3 }));
  // the bells hanging along the arch's outer side
  for (let k = 0; k < 6; k++) {
    const t = 0.35 + (k / 6) * 0.62;
    const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const f = t * (pts.length - 1) - i;
    const p = mix(pts[i], pts[i + 1], f);
    const g = lathe([[0.0001, 0], [0.003, -0.002], [0.0045, -0.01], [0.006, -0.016], [0.0075, -0.0175]], [col, col, col, col, lip], 8);
    g.rotateZ(0.25);
    g.translate(p[0] + 0.002, p[1] - 0.004, p[2] + (k % 2 ? 0.004 : -0.004));
    parts.push(g);
  }
  return merge(parts);
}
function clover() {
  const top = [0.004, 0.1, 0];
  const parts = [...curve([[0, 0, 0], top], 0.0011, 0.001, STEM)];
  // the trefoil leaves, a pale chevron on each leaflet
  for (let k = 0; k < 3; k++) {
    const base = [0.0, 0.05 + k * 0.012, 0];
    const az0 = k * 2.2;
    for (let l = 0; l < 3; l++) parts.push(strip(base, az0 + (l * Math.PI * 2) / 3, 0.15, 0.013, 0.011, 0.2, [0.32, 0.5, 0.2], [0.5, 0.66, 0.42], { segs: 2, shape: (t) => Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.9)) }));
  }
  const g = new THREE.IcosahedronGeometry(0.009, 1);
  g.translate(...top);
  g.translate(0, 0.007, 0);
  parts.push(paint(g, (x, y) => mix([0.86, 0.5, 0.66], [0.98, 0.88, 0.92], Math.min(1, Math.max(0, (y - top[1]) / 0.016)))));
  return merge(parts);
}
function foxglove() {
  const r = rnd(37);
  const parts = [...rosette(6, 0.2, 0.06, [0.3, 0.44, 0.22], 37, 0.18), ...curve([[0, 0, 0], [0.005, 0.5, 0], [0.01, 1, 0]], 0.003, 0.0015, STEM)];
  const pink = [0.78, 0.3, 0.6], pale = [0.96, 0.82, 0.9];
  for (let k = 0; k < 18; k++) {
    const t = k / 18;
    const y = 0.5 + t * 0.45;
    const big = 1 - t * 0.55;
    const az = (r() - 0.5) * 1.6; // (one-sided)
    const g = lathe([[0.0001, 0], [0.004, 0.004], [0.007 * big, 0.015 * big], [0.01 * big, 0.03 * big], [0.0115 * big, 0.036 * big], [0.009 * big, 0.034 * big]], [pink, pink, pink, mix(pink, pale, 0.3), pale, pale], 8);
    g.rotateZ(-1.9);
    g.rotateY(-az);
    g.translate(0.005 + Math.cos(az) * 0.004, y, Math.sin(az) * 0.004);
    parts.push(g);
  }
  return merge(parts);
}
export const FLOWER_MESHES = { daisy, poppy, cornflower, buttercup, bluebell, clover, foxglove };

// ---- a spider (in its web) -----------------------------------------------------------------------

/** A garden spider (its body ~1.6 cm), head down, its legs spread in the plane of its web (local z = the web's normal). */
export function spiderGeometry() {
  const parts = [];
  const body = [0.42, 0.28, 0.14], dark = [0.16, 0.1, 0.06], cross = [0.92, 0.88, 0.76];
  // the abdomen (above, the spider hanging head down), its cross of pale spots
  parts.push(blob([0, 0.006, 0], 0.0065, body, 1.25));
  for (const [x, y] of [[0, 0.01], [0, 0.006], [0, 0.002], [-0.0028, 0.007], [0.0028, 0.007]]) parts.push(blob([x, y, 0.0058], 0.0009, cross, 1, 0));
  parts.push(blob([0, -0.003, 0], 0.0035, dark, 1.1));
  // eight legs, jointed, splayed in the plane
  for (let s = -1; s <= 1; s += 2)
    for (let k = 0; k < 4; k++) {
      const a = (k - 1.5) * 0.55 + (k < 2 ? -0.5 : 0.5);
      const a0 = [s * 0.002, -0.003 + k * 0.0008, 0];
      const knee = [s * (0.002 + Math.cos(a) * 0.007), -0.003 + Math.sin(a) * 0.006 + 0.002, 0.003];
      const foot = [s * (0.002 + Math.cos(a) * 0.014), -0.003 + Math.sin(a) * 0.014 - (k < 2 ? 0.004 : -0.002), 0];
      parts.push(stem(a0, knee, 0.0006, 0.0005, dark, 4), stem(knee, foot, 0.0005, 0.0003, mix(dark, body, 0.5), 4));
    }
  return merge(parts);
}
