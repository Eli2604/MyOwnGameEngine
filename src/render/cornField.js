import * as THREE from 'three';
import RULES from '../files/rules/crowns.json' with { type: 'json' };
import { matUnique } from './materials.js';
import { alwaysDrawn, cullDynamic } from './culling.js';
import { coverLod, itemHash } from './coverLod.js';

/**
 * A corn field drawn (FEAT-473, WP-CORNFIELD; sim/crops.js w.crops), inside the ground cover's renderer
 * (render/groundCover.js), by its rungs (render/coverLod.js coverLod, the grass tufts' rule; the tier's numbers:
 * src/files/rules/crowns.json corn.tiers):
 *
 *   near (d < near)  every stalk in full (cornStalkGeometry: a stem, a dozen leaves alternating along it, arching and
 *                    drooping with a raised midrib and wavy edges, one or two ears in their husks with silk, the
 *                    tassel), three shapes, each stalk one by its hash; swaying in the trees' wind (a shear about its
 *                    foot, gusts rolling across the field) and parting round the walkers pushing through (sim/undergrowth.js
 *                    w.bends, the same springs the trees' leaves and the grass fur bend round); casting the sun's shadow
 *                    on the better tiers;
 *   mid  (d < mid)   midFrac of them a card stalk (a few quads: the stem, six leaves, the tassel), swaying;
 *   far  (d < far)   the field as canopy cards, one a farCell m cell (crossed cards with a ragged leafy top and a
 *                    lid, as tall as its standing stalks, lower where they are broken), still.
 *
 * A broken stalk (sim/crops.js snap, fall, dir) is two pieces: its stub, snapped at its height (cornStubGeometry, its
 * torn top pale), and its top fallen from the break the way it was pushed, paler (corn.fallenTint), still. A bent one
 * leans its way. Everything is the instances' matrices: the same on WebGL and WebGPU (no shader patch: the foliage
 * material as the library has it). The sway is worked out each frame for the near and middle rungs only; the meshes
 * are refilled when the eye has moved 1.5 m or turned, or the field has changed (at most 4 times a second).
 */
export const CORN = RULES.corn;
const MD = CORN.model;
const CELL = 8;

const lerp = (a, b, t) => a + (b - a) * t;
const frac = (x) => x - Math.floor(x);
function rnd(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/* ------------------------------------------------------------------ the shapes (pure: node's tests count them) */

function builder() {
  const pos = [], col = [];
  return {
    pos,
    col,
    tri(a, b, c, ca, cb, cc) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    },
    quad(a, b, c, d, ca, cb, cc, cd) {
      this.tri(a, b, c, ca, cb, cc);
      this.tri(a, c, d, ca, cc, cd);
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return g;
    },
  };
}
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A ring of a tube at height-ish point p, its axis a (unit), radius r, n sides: the points. */
function ring(p, a, r, n, turn = 0) {
  const ref = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = cross(a, ref);
  const ul = Math.hypot(...u);
  u = u.map((v) => v / ul);
  const v = cross(a, u);
  const out = [];
  for (let k = 0; k < n; k++) {
    const t = turn + (k / n) * Math.PI * 2;
    out.push(add(add(p, u, Math.cos(t) * r), v, Math.sin(t) * r));
  }
  return out;
}
function tube(B, rings, colours) {
  for (let k = 0; k + 1 < rings.length; k++) {
    const A = rings[k], N = rings[k + 1], n = A.length;
    for (let j = 0; j < n; j++) B.quad(A[j], A[(j + 1) % n], N[(j + 1) % n], N[j], colours[k], colours[k], colours[k + 1], colours[k + 1]);
  }
}

/** A leaf ribbon along a path from p0: its way out o (unit, level), tilted th0 from upright, bending down by bend rad to its tip; length L, width W. */
function leaf(B, p0, o, th0, bend, L, W, segs, cBase, cTip, cRib, fold = true, ripple = 0.01, phase = 0) {
  const s = [o[2], 0, -o[0]]; // across it (level)
  let p = p0.slice();
  const L0 = [], M0 = [], R0 = [], C0 = [], CR = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const th = th0 + bend * Math.pow(t, 1.3);
    const T = [Math.sin(th) * o[0], Math.cos(th), Math.sin(th) * o[2]];
    const N = cross(T, s);
    const w = W * (t < 0.12 ? 0.45 + 4.6 * t : 1 - Math.pow((t - 0.12) / 0.88, 1.6) * 0.97);
    const rip = t > 0.2 ? ripple * Math.sin(t * 25 + phase) : 0;
    const drop = fold ? 0.22 * w : 0;
    L0.push(add(add(add(p, s, w), N, -drop), N, rip));
    R0.push(add(add(add(p, s, -w), N, -drop), N, -rip));
    M0.push(p.slice());
    const c = mixc(cBase, cTip, t);
    C0.push(c);
    CR.push(mixc(c, cRib, 0.5));
    if (k < segs) p = add(p, T, L / segs);
  }
  for (let k = 0; k < segs; k++) {
    if (fold) {
      B.quad(L0[k], M0[k], M0[k + 1], L0[k + 1], C0[k], CR[k], CR[k + 1], C0[k + 1]);
      B.quad(M0[k], R0[k], R0[k + 1], M0[k + 1], CR[k], C0[k], C0[k + 1], CR[k + 1]);
    } else B.quad(L0[k], R0[k], R0[k + 1], L0[k + 1], C0[k], C0[k], C0[k + 1], C0[k + 1]);
  }
}

/** A thin ribbon (a tassel's branch) from p along way d (unit) for L, width W, crossed by a second at right angles. */
function strand(B, p, d, L, W, c0, c1, segs = 2, sag = 0.3) {
  const side = Math.abs(d[1]) < 0.95 ? cross(d, [0, 1, 0]) : [1, 0, 0];
  const sl = Math.hypot(...side) || 1;
  const s1 = side.map((v) => v / sl);
  const s2 = cross(d, s1);
  for (const s of [s1, s2]) {
    let a = p.slice();
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const dd = [d[0], d[1] - sag * t1, d[2]];
      const b = add(a, dd, L / segs);
      const w0 = W * (1 - 0.6 * t0), w1 = W * (1 - 0.6 * t1);
      B.quad(add(a, s, -w0), add(a, s, w0), add(b, s, w1), add(b, s, -w1), mixc(c0, c1, t0), mixc(c0, c1, t0), mixc(c0, c1, t1), mixc(c0, c1, t1));
      a = b;
    }
  }
}

/**
 * The full stalk (the near rung), at refH m tall (its tassel's top), variant v (0..variants−1): the stem, the leaves
 * alternating along it, one or two ears, the tassel. → a BufferGeometry, coloured in its vertices.
 */
export function cornStalkGeometry(v = 0) {
  const B = builder();
  const C = MD.colour;
  const r = rnd(9173 + v * 7919);
  const top = MD.stemTop, N = MD.leaves;
  // the stem: tapering, a few nodes darker
  const S = 8, rings = [], cols = [];
  for (let k = 0; k <= S; k++) {
    const t = k / S;
    rings.push(ring([0, top * t, 0], [0, 1, 0], lerp(MD.stemR[0], MD.stemR[1], t), 4, v * 0.3));
    cols.push(C.stem.map((c) => c * (0.78 + 0.28 * t)));
  }
  tube(B, rings, cols);
  // the leaves: alternating, the longest in the middle, the lowest two dry
  const twist = (r() - 0.5) * 0.6;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const ya = lerp(MD.leafFrom, MD.leafTo, u) + (r() - 0.5) * 0.04;
    const L = Math.max(0.15, lerp(MD.leafLen[0], MD.leafLen[1], 1 - ((u - 0.45) / 0.55) ** 2)) * (0.9 + 0.2 * r());
    const az = (i % 2) * Math.PI + twist + (r() - 0.5) * 0.5;
    const o = [Math.sin(az), 0, Math.cos(az)];
    const th0 = lerp(MD.leafTilt[0], MD.leafTilt[1], u) * (0.85 + 0.3 * r());
    const bend = lerp(MD.leafDroop[0], MD.leafDroop[1], u) * 2.2 * (0.8 + 0.4 * r());
    const rS = lerp(MD.stemR[0], MD.stemR[1], ya / top);
    const old = i === 0 ? 0.65 : i === 1 ? 0.3 : 0;
    const base = mixc(C.leafBase, C.old, old), tip = mixc(mixc(C.leafTip, C.old, old), C.old, 0.12);
    leaf(B, [o[0] * rS, ya, o[2] * rS], o, th0, bend, L, MD.leafWidth * (0.8 + 0.35 * (1 - Math.abs(u - 0.45))), 5, base, tip, C.midrib, true, 0.012, i * 1.7 + v);
  }
  // the ears in their husks, their silk out of the tip
  const ears = v % 2 === 0 ? MD.ears[1] : MD.ears[0];
  for (let e = 0; e < ears; e++) {
    const ye = lerp(MD.earHeight[0], MD.earHeight[1], ears > 1 ? e / (ears - 1) : 0.4);
    const az = twist + Math.PI / 2 + e * Math.PI + (r() - 0.5) * 0.4;
    const ang = 0.35 + r() * 0.2;
    const a = [Math.sin(ang) * Math.sin(az), Math.cos(ang), Math.sin(ang) * Math.cos(az)];
    const p0 = [Math.sin(az) * MD.stemR[0], ye, Math.cos(az) * MD.stemR[0]];
    const er = [], ec = [];
    const n = 5;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const rr = MD.earR * Math.pow(Math.sin(Math.PI * (0.12 + 0.82 * t)), 0.7) + 0.002;
      er.push(ring(add(p0, a, MD.earLen * t), a, rr, 5));
      ec.push(mixc(C.husk, C.leafTip, 0.3 * (1 - t)));
    }
    tube(B, er, ec);
    const tipP = add(p0, a, MD.earLen);
    for (let k = 0; k < 4; k++) {
      const sa = az + (k - 1.5) * 0.5;
      const d = [Math.sin(sa) * 0.6 + a[0] * 0.5, 0.4, Math.cos(sa) * 0.6 + a[2] * 0.5];
      const dl = Math.hypot(...d);
      strand(B, tipP, d.map((x) => x / dl), 0.07, 0.004, C.silk, C.silk, 1, 0.5);
    }
  }
  // the tassel: its spike and branches, drooping
  strand(B, [0, top - 0.01, 0], [0, 1, 0], MD.refH - top, 0.006, C.tassel, C.tassel, 3, 0);
  for (let j = 0; j < MD.tasselBranches; j++) {
    const yb = top + 0.02 + 0.09 * (j / MD.tasselBranches);
    const az = j * 2.39996 + r() * 0.4;
    const ph = 0.55 + 0.45 * r();
    const d = [Math.sin(ph) * Math.sin(az), Math.cos(ph), Math.sin(ph) * Math.cos(az)];
    strand(B, [0, yb, 0], d, lerp(MD.tasselLen[0], MD.tasselLen[1], r()), 0.0045, C.tassel, C.tassel.map((c) => c * 0.85), 2, 0.6);
  }
  return B.geometry();
}

/** A broken stalk's stub (1 m tall: scaled to its snap height), its torn top pale. */
export function cornStubGeometry() {
  const B = builder();
  const C = MD.colour;
  const n = 4;
  const r0 = MD.stemR[0], r1 = lerp(MD.stemR[0], MD.stemR[1], 0.35);
  const A = ring([0, 0, 0], [0, 1, 0], r0, n), T = ring([0, 1, 0], [0, 1, 0], r1, n);
  // (torn: the top ring ragged)
  T.forEach((p, k) => (p[1] -= (k % 2) * 0.05));
  tube(B, [A, T], [C.stem.map((c) => c * 0.8), C.stem]);
  for (let k = 0; k < n; k++) B.tri([0, 0.98, 0], T[k], T[(k + 1) % n], C.pith, C.pith, C.pith);
  return B.geometry();
}

/** The middle rung's card stalk (refH m tall): the stem crossed, six leaves as single ribbons, the tassel. */
export function cornCardGeometry() {
  const B = builder();
  const C = MD.colour;
  const top = MD.stemTop;
  for (const az of [0, Math.PI / 2]) {
    const s = [Math.cos(az) * 0.02, 0, -Math.sin(az) * 0.02];
    B.quad(add([0, 0, 0], s, -1), add([0, 0, 0], s, 1), add([0, top, 0], s, 0.5), add([0, top, 0], s, -0.5), C.stem.map((c) => c * 0.8), C.stem.map((c) => c * 0.8), C.stem, C.stem);
  }
  for (let i = 0; i < 6; i++) {
    const u = i / 5;
    const az = (i % 2) * Math.PI + 0.3;
    const o = [Math.sin(az), 0, Math.cos(az)];
    const L = lerp(MD.leafLen[0], MD.leafLen[1], 1 - ((u - 0.45) / 0.55) ** 2);
    leaf(B, [0, lerp(MD.leafFrom + 0.1, MD.leafTo, u), 0], o, lerp(MD.leafTilt[0], MD.leafTilt[1], u), lerp(MD.leafDroop[0], MD.leafDroop[1], u) * 2.2, L, MD.leafWidth * 1.3, 2, C.leafBase, C.leafTip, C.midrib, false, 0);
  }
  strand(B, [0, top, 0], [0, 1, 0], MD.refH - top, 0.03, C.tassel, C.tassel, 1, 0);
  return B.geometry();
}

/** The far rung's canopy card: two crossed cards 1 m across and 1 m tall with a ragged, leafy top and the tassels' band, and a lid. */
export function cornCanopyGeometry() {
  const B = builder();
  const C = MD.colour;
  const foot = C.leafBase.map((c) => c * 0.55);
  const cols = 6;
  const tops = [0.8, 1, 0.86, 0.97, 0.82, 1, 0.84];
  for (const az of [0.4, 0.4 + Math.PI / 2]) {
    const e = [Math.cos(az) * 0.5, Math.sin(az) * 0.5];
    for (let k = 0; k < cols; k++) {
      const t0 = k / cols, t1 = (k + 1) / cols;
      const x0 = lerp(-e[0], e[0], t0), z0 = lerp(-e[1], e[1], t0), x1 = lerp(-e[0], e[0], t1), z1 = lerp(-e[1], e[1], t1);
      const h0 = tops[k], h1 = tops[k + 1];
      const c0 = h0 > 0.95 ? C.tassel : C.leafTip, c1 = h1 > 0.95 ? C.tassel : C.leafTip;
      B.quad([x0, 0, z0], [x1, 0, z1], [x1, h1, z1], [x0, h0, z0], foot, foot, c1, c0);
    }
  }
  const lid = mixc(C.leafTip, C.tassel, 0.25), h = 0.86;
  B.quad([-0.5, h, -0.5], [-0.5, h, 0.5], [0.5, h, 0.5], [0.5, h, -0.5], lid, lid, lid, lid);
  return B.geometry();
}

/* ------------------------------------------------------------------ the stalks' matrices (pure) */

const _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/** A piece's matrix into out (16 floats at off): its foot at (x, y, z), tilted tilt rad towards dir (atan2(dx, dz)), turned yaw, scaled (sx, sy, sx). */
export function pieceMatrix(out, off, x, y, z, tilt, dir, yaw, sx, sy) {
  _qy.setFromAxisAngle(UP, yaw);
  if (tilt > 1e-4) {
    // (the axis level and across its way: upright turns towards (sin dir, 0, cos dir))
    _ax.set(Math.cos(dir), 0, -Math.sin(dir));
    _q.setFromAxisAngle(_ax, tilt).multiply(_qy);
  } else _q.copy(_qy);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sx));
  out.set(_m.elements, off);
  return out;
}

/** Stalk i's pieces (sim/crops.js w.crops): [{ kind: 'stalk' | 'stub' | 'top', m (16 floats), sway (whether it sways) }]. */
export function stalkPieces(C, i) {
  const s = C.h[i] / MD.refH;
  const x = C.x[i], y = C.y[i], z = C.z[i];
  if (C.snap[i] > 0) {
    const sn = C.snap[i];
    const stub = pieceMatrix(new Float32Array(16), 0, x, y, z, 0, 0, C.yaw[i], s, sn);
    const top = pieceMatrix(new Float32Array(16), 0, x, y + sn, z, C.fall[i], C.dir[i], C.yaw[i], s, Math.max(0.05, (C.h[i] - sn) / MD.refH));
    return [{ kind: 'stub', m: stub, sway: false }, { kind: 'top', m: top, sway: false }];
  }
  return [{ kind: 'stalk', m: pieceMatrix(new Float32Array(16), 0, x, y, z, C.lean[i], C.dir[i], C.yaw[i], s, s), sway: true }];
}

/**
 * A standing stalk's lean in the wind and round the walkers now, as a shear (sx, sz) of it about its foot (x, z):
 * wind { str, dir: [x, z], t } (the trees' windU), bends (w.bends: { p, r, x }) when near.
 */
export function swayOf(x, z, wind, bends = null, out = [0, 0]) {
  const W = CORN.wind;
  const ph = x * 0.71 + z * 0.93;
  const gust = 1 - W.gust + W.gust * Math.sin(wind.t * 1.3 + ph * 0.35 - (x * wind.dir[0] + z * wind.dir[1]) * 0.25);
  const a = W.sway * (wind.str * gust + W.flutter * Math.sin(wind.t * 2.7 + ph * 3.1)) * (0.75 + 0.25 * Math.sin(wind.t * 2.1 + ph));
  let sx = wind.dir[0] * a, sz = wind.dir[1] * a;
  if (bends)
    for (const b of bends) {
      if (!(b.x > 0.003)) continue;
      const dx = x - b.p[0], dz = z - b.p[2], d = Math.hypot(dx, dz);
      if (d >= b.r || d < 1e-4) continue;
      const k = (b.x * W.push * (1 - d / b.r)) / d;
      sx += dx * k;
      sz += dz * k;
    }
  out[0] = sx;
  out[1] = sz;
  return out;
}

/** base (16 floats at bo) sheared by (sx, sz) about its foot into dst at off: its length kept (the top dropped by the lean). */
export function shearInto(dst, off, base, bo, sx, sz) {
  const k = 1 - 0.5 * (sx * sx + sz * sz);
  for (const c of [0, 4, 8]) {
    const cy = base[bo + c + 1];
    dst[off + c] = base[bo + c] + sx * cy;
    dst[off + c + 1] = cy * k;
    dst[off + c + 2] = base[bo + c + 2] + sz * cy;
    dst[off + c + 3] = 0;
  }
  dst[off + 12] = base[bo + 12];
  dst[off + 13] = base[bo + 13];
  dst[off + 14] = base[bo + 14];
  dst[off + 15] = 1;
}

/** A stalk's colour (× its vertices'): its value and yellow by its hash; a fallen top paler. */
export function stalkTint(hash, fallen = false, out = [1, 1, 1]) {
  const T = CORN.tint;
  const v = lerp(T.value[0], T.value[1], frac(hash * 3.17 + 0.2)), y = lerp(T.yellow[0], T.yellow[1], frac(hash * 5.71));
  out[0] = v * (1 + y);
  out[1] = v;
  out[2] = v * (1 - 2 * y);
  if (fallen) for (let k = 0; k < 3; k++) out[k] *= CORN.fallenTint[k];
  return out;
}

/** The far rung's cells (farCell m): { x, y (ground), z, h (its standing stalks' mean height, else the broken ones' snap), n, hash }. */
export function canopyCells(C) {
  const cs = CORN.farCell;
  const map = new Map();
  for (let i = 0; i < C.n; i++) {
    const k = Math.floor(C.x[i] / cs) + ',' + Math.floor(C.z[i] / cs);
    let c = map.get(k);
    if (!c) map.set(k, (c = { x: (Math.floor(C.x[i] / cs) + 0.5) * cs, z: (Math.floor(C.z[i] / cs) + 0.5) * cs, y: Infinity, hs: 0, ns: 0, hb: 0, n: 0 }));
    c.n++;
    c.y = Math.min(c.y, C.y[i]);
    if (C.snap[i] > 0) c.hb += C.snap[i] + 0.15;
    else (c.hs += C.h[i] * Math.cos(C.lean[i])), c.ns++;
  }
  const out = [];
  for (const c of map.values()) {
    // (a cell mostly broken: as low as its stubs and the tops lying on them)
    const stand = c.ns / c.n;
    const h = stand > 0.5 ? c.hs / c.ns : lerp(c.hb / Math.max(1, c.n - c.ns), c.ns ? c.hs / c.ns : 0, stand);
    out.push({ x: c.x, y: c.y, z: c.z, h: Math.max(0.2, h), n: c.n, hash: itemHash(c.x, c.z, 7) });
  }
  return out;
}

/* ------------------------------------------------------------------ the renderer */

export class CornField {
  constructor(parent, windU) {
    this.parent = parent;
    this.windU = windU;
    this.pools = null;
    this.world = null;
    this.T = CORN.tiers.medium;
    this.stats = { near: 0, mid: 0, far: 0, stubs: 0 };
    this.camDir = null;
  }

  setQuality(preset) {
    this.T = CORN.tiers[preset?.name] ?? CORN.tiers.medium;
    this.last = null;
    if (this.pools) for (const p of this.pools.near) p.mesh.castShadow = !!this.T.shadow;
  }

  makePools() {
    const mk = (geo, max, name, shadow = false) => {
      const m = new THREE.InstancedMesh(geo, this.mat, max);
      m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
      m.receiveShadow = true;
      m.castShadow = shadow;
      m.name = 'corn-' + name;
      m.visible = false;
      this.parent.add(m);
      return { mesh: m, n: 0, max, base: new Float32Array(max * 16), sway: new Uint8Array(max), xz: new Float32Array(max * 2) };
    };
    this.mat = matUnique('foliage', { color: 0xffffff, vertexColors: true, rough: 0.8, side: THREE.DoubleSide });
    const T = CORN.tiers.ultra;
    const near = [];
    for (let v = 0; v < MD.variants; v++) {
      const p = mk(cornStalkGeometry(v), Math.ceil(T.maxNear / MD.variants) + 64, 'near' + v, !!this.T.shadow);
      alwaysDrawn(p.mesh, 'the stalks in front of the eye placed by their owner each frame (their sway: the matrices)');
      near.push(p);
    }
    const mid = mk(cornCardGeometry(), T.maxMid, 'mid');
    alwaysDrawn(mid.mesh, 'the card stalks in front of the eye placed by their owner each frame (their sway: the matrices)');
    const stub = mk(cornStubGeometry(), T.maxNear + T.maxMid, 'stub');
    cullDynamic(stub.mesh, { pad: 0.5 });
    const far = mk(cornCanopyGeometry(), T.maxFar, 'far');
    cullDynamic(far.mesh, { pad: 1 });
    this.pools = { near, mid, stub, far, all: [...near, mid, stub, far] };
  }

  setWorld(w) {
    this.world = w;
    this.last = null;
    this.seen = -1;
    this.cells = null;
    const C = w?.crops;
    if (!C?.n) {
      if (this.pools) for (const p of this.pools.all) (p.mesh.visible = false), (p.mesh.count = 0);
      return;
    }
    if (!this.pools) this.makePools();
    this.index(C);
  }

  /** The stalks by 8 m cells (which are near the eye), the far rung's cells. */
  index(C) {
    const cells = new Map();
    for (let i = 0; i < C.n; i++) {
      const k = Math.floor(C.x[i] / CELL) + ',' + Math.floor(C.z[i] / CELL);
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { x: Math.floor(C.x[i] / CELL), z: Math.floor(C.z[i] / CELL), items: [] }));
      c.items.push(i);
    }
    this.cells = cells;
    this.hash = new Float32Array(C.n);
    for (let i = 0; i < C.n; i++) this.hash[i] = itemHash(C.x[i], C.z[i], 3);
    this.canopy = canopyCells(C);
    this.seen = C.version;
  }

  update(cam, camDir = null) {
    const w = this.world, C = w?.crops;
    if (!C?.n || !this.pools || !cam) return;
    if (camDir) this.camDir = camDir;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let refill = !this.last || Math.hypot(cam[0] - this.last[0], cam[1] - this.last[1], cam[2] - this.last[2]) > 1.5;
    const d = this.camDir;
    if (d && this.lastDir && d[0] * this.lastDir[0] + d[2] * this.lastDir[2] < 0.94 * Math.hypot(d[0], d[2]) * Math.hypot(this.lastDir[0], this.lastDir[2])) refill = true;
    if (C.version !== this.seen && now - (this.changedT ?? -1e9) > 250) {
      this.changedT = now;
      this.seen = C.version;
      this.canopy = canopyCells(C);
      refill = true;
    }
    if (refill) this.refill(cam);
    this.animate(w);
  }

  refill(cam) {
    const C = this.world.crops, T = this.T, P = this.pools;
    this.last = [cam[0], cam[1], cam[2]];
    this.lastDir = this.camDir ? this.camDir.slice() : null;
    for (const p of P.all) p.n = 0;
    const d = this.camDir;
    const dl = d ? Math.hypot(d[0], d[2]) || 1 : 1;
    const fx = d ? d[0] / dl : 0, fz = d ? d[2] / dl : 0;
    const behind = (x, z, dist, margin) => d && dist > margin && (x - cam[0]) * fx + (z - cam[2]) * fz < -margin;
    const tint = [1, 1, 1];
    const put = (pool, m, sway, x, z, hash, fallen) => {
      if (pool.n >= Math.min(pool.max, pool === P.mid ? T.maxMid : pool === P.far ? T.maxFar : pool === P.stub ? T.maxNear + T.maxMid : Math.ceil(T.maxNear / MD.variants) + 64)) return false;
      const k = pool.n++;
      pool.base.set(m, k * 16);
      pool.mesh.instanceMatrix.array.set(m, k * 16);
      pool.sway[k] = sway ? 1 : 0;
      pool.xz[k * 2] = x;
      pool.xz[k * 2 + 1] = z;
      stalkTint(hash, fallen, tint);
      pool.mesh.instanceColor.array.set(tint, k * 3);
      return true;
    };
    const R = T.mid;
    const L = { band: 0, scale: 1, widen: 1, low: 1 };
    const cx0 = Math.floor((cam[0] - R) / CELL), cx1 = Math.floor((cam[0] + R) / CELL);
    const cz0 = Math.floor((cam[2] - R) / CELL), cz1 = Math.floor((cam[2] + R) / CELL);
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.cells.get(cx + ',' + cz);
        if (!c) continue;
        const dc = Math.hypot(Math.max(0, Math.abs(cam[0] - (cx + 0.5) * CELL) - CELL / 2), Math.max(0, Math.abs(cam[2] - (cz + 0.5) * CELL) - CELL / 2));
        if (dc > R) continue;
        for (const i of c.items) {
          const x = C.x[i], z = C.z[i];
          const dist = Math.hypot(x - cam[0], (C.y[i] + 1 - cam[1]) * 0.5, z - cam[2]);
          const lod = coverLod(dist, this.hash[i], T);
          if (!lod) continue;
          if (behind(x, z, dist, 2.5)) continue;
          Object.assign(L, lod);
          const pieces = stalkPieces(C, i);
          for (const pc of pieces) {
            let pool;
            if (pc.kind === 'stub') pool = P.stub;
            else pool = lod.band === 0 ? P.near[Math.floor(frac(C.hash[i] * 7.7) * MD.variants) % MD.variants] : P.mid;
            const m = pc.m;
            // (the rung's width and its shrink at the end of its reach: render/coverLod.js lodMatrix)
            const s = L.widen * L.scale, u = L.low * L.scale;
            if (pool === P.mid && s !== 1) for (const k of [0, 1, 2, 8, 9, 10]) m[k] *= s;
            if (u !== 1) for (const k of [4, 5, 6]) m[k] *= u;
            put(pool, m, pc.sway, x, z, C.hash[i], pc.kind === 'top');
          }
        }
      }
    // the far rung: the canopy cells past the middle one's reach
    const m = new Float32Array(16);
    for (const c of this.canopy) {
      const dist = Math.hypot(c.x - cam[0], c.z - cam[2]);
      if (dist < T.mid - CORN.farCell || dist > T.far) continue;
      if (behind(c.x, c.z, dist, 4)) continue;
      const sc = Math.min(1, (T.far - dist) / (T.far * 0.15));
      const wdt = CORN.farCell * 1.15;
      pieceMatrix(m, 0, c.x, c.y, c.z, 0, 0, c.hash * Math.PI * 2, wdt, c.h * sc);
      put(P.far, m, false, c.x, c.z, c.hash, false);
    }
    for (const p of P.all) {
      p.mesh.count = p.n;
      p.mesh.visible = p.n > 0;
      p.mesh.instanceMatrix.needsUpdate = true;
      p.mesh.instanceColor.needsUpdate = true;
    }
    this.stats = { near: P.near.reduce((s, p) => s + p.n, 0), mid: P.mid.n, far: P.far.n, stubs: P.stub.n };
  }

  /** Every frame: the near and middle rungs' standing stalks swayed by the wind (and the near ones round the walkers). */
  animate(w) {
    const U = this.windU;
    if (!U) return;
    const wd = U.uWindDir?.value;
    const wind = { str: U.uWindStr?.value ?? 0.2, dir: [wd?.x ?? 1, wd?.y ?? 0], t: U.uTime?.value ?? 0 };
    const bends = w.bends?.length ? w.bends : null;
    const sh = [0, 0];
    const P = this.pools;
    for (const pool of [...P.near, P.mid]) {
      if (!pool.n) continue;
      const A = pool.mesh.instanceMatrix.array;
      const near = pool !== P.mid;
      for (let k = 0; k < pool.n; k++) {
        if (!pool.sway[k]) continue;
        swayOf(pool.xz[k * 2], pool.xz[k * 2 + 1], wind, near ? bends : null, sh);
        shearInto(A, k * 16, pool.base, k * 16, sh[0], sh[1]);
      }
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    if (this.pools)
      for (const p of this.pools.all) {
        this.parent.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.dispose?.();
      }
    this.mat?.dispose?.();
    this.pools = null;
    this.mat = null;
  }
}
