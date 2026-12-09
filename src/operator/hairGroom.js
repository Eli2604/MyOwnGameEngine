import * as THREE from 'three';
import { resolveGroom, groomAt, hairLod } from '../sim/groom.js';
import { beardMask, faceShape, eyeMove } from './faceRig.js';
import { SC } from './sculpt.js';
import { LIVE } from '../render/quality.js';
import { lod as LOD } from '../render/lod.js';
import { FUR_VERT_DECL, furVertTan, FUR_FRAG_DECL, FUR_FRAG_COLOUR, FUR_FRAG_LIGHT, furUniforms, FurSpring } from '../render/furShade.js';
import { lcg } from '../sim/rng.js';
import { patchShader } from '../render/shaderPatch.js';

/**
 * A man's hair, beard, brows and body hair drawn from his groom (sim/groom.js; the sculpting tool's
 * phase 3), by tier and distance (groom.js hairLod, the quality principle):
 *  - **shells** over the skin where it grows (his face's scalp, id 19; the beard, faceRig.js
 *    beardMask; the brows' arch; on his bare body the body hair): the hair-bearing triangles of his
 *    head's own mesh drawn again further out each time (one instanced draw, the count by tier: 4 at
 *    medium, 6–12 above), each strand a cell of the surface laid along the groom's comb, longer
 *    along it than across (so the streaks run as combed), clumped into locks and waved by its
 *    fields, thinning to its tip; the colour root to tip; nothing drawn past the painted scalp far off;
 *  - **cards** for what grows long (long hair, a ponytail, whatever the grow brush made longer than
 *    6 cm): locks as ribbons from roots on the scalp, laid along the comb then hanging under gravity
 *    round his head and shoulders (an ellipsoid and a torso kept out of), waved by the curl, the
 *    ponytail's gathered at its tie and hanging from it; their strands an alpha test across each
 *    ribbon. All on ultra, 60 % on high, a quarter at medium, an eighth far off (the silhouette),
 *    wider as there are fewer, a prefix of one random order (one draw, no rebuild);
 *  - the shading (render/furShade.js): an anisotropic highlight in two lobes along the strand,
 *    backlight scatter; wet (his head's weather mask, operator/sculptLayers.js skinMasks: clumped,
 *    flattened, darker, glossier) and snow (white on top), so phase 5 only sets the masks;
 *  - **motion and wind**: one spring per figure (furShade.js FurSpring: the wind less his head's
 *    velocity) bends the shells and the cards by the square of how far out along the strand, and a
 *    flutter per lock by the wind's strength.
 * Both skinned to his skeleton as his face is (his body's bone maps carry them); the geometry cached
 * per face mesh and groom (shared by every man of the same looks), built only when first drawn.
 *
 * attachHair(fig, looks) → the figure's HairRig (fig.hair), or null when nothing grows / the
 * figure's face has no regions (a stand-in: the old meshes, operator/rig.js setLooks).
 */
const H = SC.P.H;
const toHead = (x, y, z) => {
  const a = x - H.o[0], b = y - H.o[1], c = z - H.o[2];
  return [a * H.x[0] + b * H.x[1] + c * H.x[2], a * H.y[0] + b * H.y[1] + c * H.y[2], a * H.z[0] + b * H.z[1] + c * H.z[2]];
};
const fromHeadDir = (v) => [0, 1, 2].map((i) => v[0] * H.x[i] + v[1] * H.y[i] + v[2] * H.z[i]);
const fromHead = (v) => fromHeadDir(v).map((x, i) => x + H.o[i]);
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tangentOf = (v, n) => {
  const d = dot(v, n);
  return [v[0] - d * n[0], v[1] - d * n[1], v[2] - d * n[2]];
};

/**
 * The brows' line at |x| (head-local; garment.js browY the same): their height, as sculpted (sim/faceSculpt.js uFX, X:
 * height, arch, angle).
 */
export function browY(ax, X = null) {
  let by = 0.041 + 0.005 * (1 - ((ax - 0.033) / 0.024) ** 2) - 0.004 * sstep(0.042, 0.058, ax);
  if (X) by += 0.004 * X[32] + 0.004 * X[29] * (1 - ((ax - 0.035) / 0.02) ** 2) + 0.0045 * X[30] * (Math.max(0, 1 - Math.abs(ax - 0.044) / 0.026) - 0.4);
  return by;
}
/** The brows' arch at a head-local point (garment.js paints them there): 0..1. X: the face's sculpt (their line, thickness, gap). */
export function browMask(x, y, z, X = null) {
  const ax = Math.abs(x);
  const by = browY(ax, X);
  const th = 0.0052 * (1 - 0.5 * sstep(0.03, 0.058, ax)) * (1 + 0.5 * (X?.[31] ?? 0));
  const g = 0.004 * (X?.[33] ?? 0);
  return sstep(0.009 + g, 0.013 + g, ax) * (1 - sstep(0.054, 0.061, ax)) * (1 - sstep(th * 0.6, th, Math.abs(y - by))) * sstep(0.045, 0.055, z);
}
/** The crown's whorl (head-local): the short hair grows away from it. */
const WHORL = [0.012, 0.118, -0.05];
/** The ponytail's tie (head-local). */
export const TIE = [0, 0.03, -0.112];
/** The head as an ellipsoid (head-local) the long hair lies over, and the torso it falls past (figure space). */
const HEAD_E = { c: [0, 0.022, -0.016], r: [0.093, 0.112, 0.106] };

/**
 * The growth direction's comb at a head-local point (before the brushes' lean): unit, tangent.
 * region: scalp, brows, beard, body; style: the hairstyle.
 */
function combOf(region, style, h, n) {
  let v;
  if (region === 'brows') v = [Math.sign(h[0]) || 1, 0.3, 0];
  else if (region === 'beard') v = [0, -1, 0.2];
  else if (region === 'body') v = [0, -1, 0];
  else if (style === 'long') {
    // a centre parting: away from it to each side, down; the front back off the face
    const s = h[0] >= 0 ? 1 : -1;
    v = [s * (0.9 - 0.6 * sstep(0.02, 0.07, Math.abs(h[0]))), -0.8, h[2] > 0.01 ? -0.9 : -0.25];
  } else if (style === 'ponytail') v = [TIE[0] - h[0], TIE[1] - h[1] - 0.02, TIE[2] - h[2]];
  else {
    // short: away from the crown's whorl, the front swept a little to one side
    v = [h[0] - WHORL[0], (h[1] - WHORL[1]) * 0.5, h[2] - WHORL[2]];
    if (h[2] > 0.02) v[0] += 0.04;
    v[1] -= 0.03;
  }
  const t = tangentOf(norm(v), n);
  return Math.hypot(...t) < 1e-4 ? norm(tangentOf([0, -1, 0], n)) : norm(t);
}

/* ---------- the shells ---------- */
/**
 * The shells' geometry: the hair-bearing triangles of a mesh (figure space, skinned: its own
 * skinIndex and weights), each vertex its region's and the groom's fields. regionOf(i, h) →
 * [region, weight] (h head-local). null where nothing grows.
 */
export function shellGeometry(geo, G, regionOf, style, X = null) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index?.array;
  if (!I) return null;
  const n = P.length / 3;
  const reg = new Array(n), wt = new Float32Array(n), F = new Array(n);
  const f = {};
  for (let i = 0; i < n; i++) {
    const h = toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const [r, w] = regionOf(i, h) ?? [null, 0];
    if (!r || w < 0.02) continue;
    const R = G.regions[r];
    if (!R || R.len <= 0 || R.dens <= 0) continue;
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    groomAt(G, R, p, f);
    if (f.len < 0.0008 || f.dens < 0.02) continue;
    reg[i] = r;
    wt[i] = w;
    F[i] = { ...f, h };
  }
  const at = new Int32Array(n).fill(-1), verts = [], idx = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!reg[a] || !reg[b] || !reg[c]) continue;
    for (const v of [a, b, c]) if (at[v] < 0) (at[v] = verts.length), verts.push(v);
    idx.push(at[a], at[b], at[c]);
  }
  if (!idx.length) return null;
  const nv = verts.length;
  const g = new THREE.InstancedBufferGeometry();
  const copy = (k) => {
    const a = geo.attributes[k];
    if (!a) return;
    const w = a.itemSize, out = new a.array.constructor(nv * w);
    for (let j = 0; j < nv; j++) for (let c = 0; c < w; c++) out[j * w + c] = a.array[verts[j] * w + c];
    g.setAttribute(k, new THREE.BufferAttribute(out, w, a.normalized));
  };
  for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) copy(k);
  // (a face as sculpted, sim/faceSculpt.js: its skin moved as the vertex shader moves it, faceRig.js eyeMove and
  // faceShape, so the brows, the beard and the hairline stay on it; the brows in the sculpt's own colour)
  const browC = X && X[34] > 0.5 ? [36, 37, 38].map((i) => Math.pow(X[i], 1 / 2.2)) : null;
  if (X && style !== 'body') {
    const P2 = g.attributes.position.array, ID = geo.attributes.aId?.array, d = [0, 0, 0], E = { c: [0, 0, 0], d: [0, 0, 0] };
    for (let j = 0; j < nv; j++) {
      const h = F[verts[j]].h, id = ID ? ID[verts[j]] : 1;
      faceShape(h, id, X, d);
      if (eyeMove(h, id, X, E)) for (let c = 0; c < 3; c++) d[c] += E.d[c];
      const w = fromHeadDir(d);
      for (let c = 0; c < 3; c++) P2[j * 3 + c] += w[c];
    }
  }
  const A = new Float32Array(nv * 4), D = new Float32Array(nv * 4), C0 = new Uint8Array(nv * 3), C1 = new Uint8Array(nv * 3);
  for (let j = 0; j < nv; j++) {
    const i = verts[j], q = F[i], r = reg[i];
    const nrm = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    const nh = norm(toHeadDir(nrm));
    // the comb: the style's, leaned by the brushes' (in figure space)
    let t = fromHeadDir(combOf(r, style, q.h, nh));
    const cl = Math.hypot(...q.comb);
    if (cl > 0.02) t = norm(tangentOf(norm(t.map((x, k) => x * (1 - Math.min(1, cl)) + q.comb[k])), nrm));
    const lie = Math.min(0.94, q.lie);
    const dir = norm(nrm.map((x, k) => x * (1 - lie) + t[k] * lie));
    // (its edge: the shells sink in as the weight goes, so the hairline is soft)
    // (the shells carry the short layer, to 3 cm: what is longer hangs as cards)
    A.set([Math.min(q.len, SHELL_MAX) * Math.min(1, wt[i] * 1.4), q.dens * Math.min(1, 0.4 + wt[i]), q.clump, q.curl], j * 4);
    D.set([dir[0], dir[1], dir[2], q.pat], j * 4);
    const root = (r === 'brows' && browC) || (q.root ?? [0.23, 0.16, 0.11]), tip = (r === 'brows' && browC) || (q.tip ?? root);
    for (let c = 0; c < 3; c++) (C0[j * 3 + c] = Math.round(root[c] * 255)), (C1[j * 3 + c] = Math.round(tip[c] * 255));
  }
  g.setAttribute('aHairA', new THREE.BufferAttribute(A, 4));
  g.setAttribute('aHairDir', new THREE.BufferAttribute(D, 4));
  g.setAttribute('aRoot', new THREE.BufferAttribute(C0, 3, true));
  g.setAttribute('aTip', new THREE.BufferAttribute(C1, 3, true));
  g.setIndex(nv > 65535 ? idx : new THREE.BufferAttribute(new Uint16Array(idx), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
  g.instanceCount = 4;
  g.userData.verts = nv;
  return g;
}
/** The shells' longest (m): longer hair hangs as cards (cardGeometry). */
export const SHELL_MAX = 0.03;
const toHeadDir = (v) => [dot(v, H.x), dot(v, H.y), dot(v, H.z)];

/** Which region a face vertex is in (its aId: 19 the scalp; the skin 1 and the beard's 2: beard, brows). */
export function faceRegions(geo, X = null) {
  const id = geo.attributes.aId?.array;
  if (!id) return null;
  return (i, h) => {
    if (id[i] === 19) return ['scalp', 1];
    if (id[i] === 1 || id[i] === 2) {
      const b = browMask(h[0], h[1], h[2], X);
      if (b > 0.02) return ['brows', b];
      const m = beardMask(h[0], h[1], h[2]);
      if (m > 0.02) return ['beard', m];
    }
    return null;
  };
}
/** Body hair on the bare body (its skin, id 1): the chest and belly's middle, the forearms, the shins, by his bones. */
export function bodyRegions(geo, boneNames) {
  const id = geo.attributes.aId?.array, SI = geo.attributes.skinIndex?.array, SW = geo.attributes.skinWeight?.array, P = geo.attributes.position.array;
  if (!id || !SI) return null;
  const W = { chest: 0.9, spine: 0.6, foreArmR: 1, foreArmL: 1, shinR: 1, shinL: 1, thighR: 0.5, thighL: 0.5, upperArmR: 0.3, upperArmL: 0.3, handR: 0.2, handL: 0.2 };
  return (i) => {
    if (id[i] !== 1) return null;
    let w = 0;
    for (let k = 0; k < 4; k++) w += (W[boneNames[SI[i * 4 + k]]] ?? 0) * SW[i * 4 + k];
    // (the trunk: its front middle only)
    const x = P[i * 3], z = P[i * 3 + 2], y = P[i * 3 + 1];
    if (y > 1.0 && y < 1.5 && Math.abs(x) < 0.18) w *= sstep(-0.02, 0.06, z) * (1 - sstep(0.06, 0.14, Math.abs(x)) * sstep(1.0, 1.3, y) * 0.5);
    return w > 0.02 ? ['body', Math.min(1, w)] : null;
  };
}

/* ---------- the cards ---------- */
const rand = (seed) => lcg(seed >>> 0 || 1);
/** Out of the head's ellipsoid (head-local), by `pad`. */
function outOfHead(h, pad = 0.004) {
  const c = HEAD_E.c, r = HEAD_E.r;
  const q = [(h[0] - c[0]) / (r[0] + pad), (h[1] - c[1]) / (r[1] + pad), (h[2] - c[2]) / (r[2] + pad)];
  const l = Math.hypot(...q);
  if (l >= 1) return h;
  return [c[0] + (q[0] / l) * (r[0] + pad), c[1] + (q[1] / l) * (r[1] + pad), c[2] + (q[2] / l) * (r[2] + pad)];
}
/** Out of the neck and torso (figure space): an elliptic column narrowing to the neck. */
function outOfBody(p) {
  const y = p[1];
  if (y > 1.56) return p;
  const s = sstep(1.53, 1.4, y);
  const rx = 0.07 + 0.15 * s + 0.01, rz = 0.065 + 0.06 * s + 0.01, cz = -0.01 - 0.0 * s;
  const qx = p[0] / rx, qz = (p[2] - cz) / rz, l = Math.hypot(qx, qz);
  if (l >= 1) return p;
  if (l < 1e-4) return [p[0], p[1], cz - rz];
  return [(qx / l) * rx, y, cz + (qz / l) * rz];
}
export const CARD_SEG = 10;
/**
 * The cards' geometry: locks from roots on the scalp where the hair is long (> 6 cm), each a
 * ribbon of CARD_SEG segments; in a random order (drawn as a prefix: the LOD). null where none.
 */
export function cardGeometry(geo, G, style, full = 720, seed = 1) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index?.array, id = geo.attributes.aId?.array;
  if (!I || !id) return null;
  const R = G.regions.scalp;
  if (!R || R.dens <= 0) return null;
  const f = {};
  // the scalp's triangles, by area × where it is long
  const tris = [];
  let total = 0;
  const L = new Float32Array(P.length / 3).fill(-1);
  const lenAt = (i) => {
    if (L[i] < 0) L[i] = groomAt(G, R, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], f).len * (f.dens > 0.05 ? 1 : 0);
    return L[i];
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (id[a] !== 19 || id[b] !== 19 || id[c] !== 19) continue;
    const len = (lenAt(a) + lenAt(b) + lenAt(c)) / 3;
    if (len < 0.06) continue;
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
    const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const area = Math.hypot(...cross(e1, e2)) / 2;
    total += area;
    tris.push([a, b, c, total]);
  }
  if (!tris.length) return null;
  const rnd = rand(seed);
  const segs = CARD_SEG, perV = (segs + 1) * 2;
  const nv = full * perV;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), side = new Float32Array(nv * 3), card = new Float32Array(nv * 4);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), c0 = new Uint8Array(nv * 3), c1 = new Uint8Array(nv * 3);
  const SI = geo.attributes.skinIndex.array, SW = geo.attributes.skinWeight.array;
  const idx = [];
  const tie = fromHead(TIE);
  const pick = () => {
    const x = rnd() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tris[m][3] < x) lo = m + 1;
      else hi = m;
    }
    return tris[lo];
  };
  for (let k = 0; k < full; k++) {
    const [a, b, c] = pick();
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w0 = 1 - u - v;
    const p0 = [0, 1, 2].map((i) => P[a * 3 + i] * w0 + P[b * 3 + i] * u + P[c * 3 + i] * v);
    const n0 = norm([0, 1, 2].map((i) => N[a * 3 + i] * w0 + N[b * 3 + i] * u + N[c * 3 + i] * v));
    groomAt(G, R, p0, f);
    const h0 = toHead(...p0);
    let t = fromHeadDir(combOf('scalp', style, h0, norm(toHeadDir(n0))));
    const cl = Math.hypot(...f.comb);
    if (cl > 0.02) t = norm(tangentOf(norm(t.map((x, i) => x * (1 - Math.min(1, cl)) + f.comb[i])), n0));
    const len = f.len * (0.85 + 0.3 * rnd());
    const curl = f.curl, phase = rnd() * Math.PI * 2;
    // the path: from the root along the comb, bending down under gravity, kept out of the head and the body
    const pts = [];
    let p = [p0[0] + n0[0] * 0.003, p0[1] + n0[1] * 0.003, p0[2] + n0[2] * 0.003];
    let d = norm(t.map((x, i) => x * 0.85 + n0[i] * 0.15));
    const pony = style === 'ponytail';
    // (a ponytail: to the tie over the scalp, then hanging from it, each lock a little off its axis)
    const toTie = pony ? Math.hypot(tie[0] - p[0], tie[1] - p[1], tie[2] - p[2]) : 0;
    const off = pony ? [(rnd() - 0.5) * 0.022, (rnd() - 0.5) * 0.01, (rnd() - 0.5) * 0.016] : null;
    const tieSeg = pony ? Math.max(2, Math.min(segs - 3, Math.round((toTie / Math.max(len, toTie + 0.05)) * segs))) : 0;
    const ds = pony ? Math.max(0.01, (len - toTie) / (segs - tieSeg)) : len / segs;
    pts.push(p.slice());
    for (let s = 1; s <= segs; s++) {
      if (pony && s <= tieSeg) {
        const q = s / tieSeg;
        const tt = tie.map((x, i) => x + off[i] * q);
        p = p0.map((x, i) => x + (tt[i] - x) * q);
        p = fromHead(outOfHead(toHead(...p), 0.004 * (1 - q) + 0.002));
        if (s === tieSeg) d = norm(fromHeadDir([0, -0.35, -1]));
      } else {
        const g = pony ? 0.3 : 0.22 + 0.25 * (s / segs);
        d = norm([d[0], d[1] - g, d[2]]);
        p = p.map((x, i) => x + d[i] * ds);
        p = fromHead(outOfHead(toHead(...p), 0.005));
        p = outOfBody(p);
      }
      pts.push(p.slice());
    }
    // the ribbon: each point's side across the lock (facing out from the head), a wave by the curl
    const hc = fromHead(HEAD_E.c);
    const base = k * perV;
    const width = 0.007 + 0.012 * f.clump;
    for (let s = 0; s <= segs; s++) {
      const q = pts[s];
      const dd = norm(s < segs ? q.map((x, i) => pts[s + 1][i] - x) : q.map((x, i) => x - pts[s - 1][i]));
      const out = norm([q[0] - hc[0], (q[1] - hc[1]) * 0.3, q[2] - hc[2]]);
      let sd = cross(dd, out);
      if (Math.hypot(...sd) < 1e-4) sd = cross(dd, [1, 0, 0]);
      sd = norm(sd);
      const fn = norm(cross(sd, dd));
      const tt = s / segs;
      // (a wave: across the lock and out of it, by the curl, starting a little way down)
      const wv = curl * 0.014 * sstep(0.05, 0.3, tt);
      const ang = phase + tt * len * (40 + 60 * curl);
      const o = [0, 1, 2].map((i) => sd[i] * Math.cos(ang) * wv + fn[i] * Math.sin(ang) * wv * 0.6);
      for (let e = 0; e < 2; e++) {
        const vi = base + s * 2 + e;
        pos.set([q[0] + o[0], q[1] + o[1], q[2] + o[2]], vi * 3);
        nrm.set(fn, vi * 3);
        side.set(sd.map((x) => x * width * (1 - 0.45 * tt)), vi * 3);
        card.set([tt, e, k / full, len], vi * 4);
        for (let j = 0; j < 4; j++) (si[vi * 4 + j] = SI[a * 4 + j]), (sw[vi * 4 + j] = SW[a * 4 + j]);
        const root = f.root ?? [0.23, 0.16, 0.11], tip = f.tip ?? root;
        for (let j = 0; j < 3; j++) (c0[vi * 3 + j] = Math.round(root[j] * 255)), (c1[vi * 3 + j] = Math.round(tip[j] * 255));
      }
      if (s < segs) {
        const v0 = base + s * 2;
        idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 3));
  g.setAttribute('aCard', new THREE.BufferAttribute(card, 4));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('aRoot', new THREE.BufferAttribute(c0, 3, true));
  g.setAttribute('aTip', new THREE.BufferAttribute(c1, 3, true));
  g.setIndex(nv > 65535 ? idx : new THREE.BufferAttribute(new Uint16Array(idx), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 2.4);
  g.userData.cards = full;
  g.userData.perCard = segs * 6;
  return g;
}

/* ---------- the materials ---------- */
const VERT_COMMON = `#include <common>
uniform vec3 uFlow;
uniform float uTime;
uniform vec2 uFurWx;
attribute vec3 aRoot;
attribute vec3 aTip;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
${FUR_VERT_DECL}`;
const FRAG_COMMON = `#include <common>
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
${FUR_FRAG_DECL}`;
function shellMaterial() {
  const U = { uFlow: { value: new THREE.Vector3() }, uTime: { value: 0 }, uShells: { value: 4 }, ...furUniforms([70, 0.16, 0.22, 0.55]) };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0 });
  m.userData.hair = U;
  patchShader(m, 'hairGroom:409', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `${VERT_COMMON}
uniform float uShells;
attribute vec4 aHairA;
attribute vec4 aHairDir;
varying vec4 vHA;
varying vec3 vSP;
varying float vPat;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
// (the shells from just off the skin to the tip: the skin's own paint is the root)
float hs = (float(gl_InstanceID) + 1.0) / max(1.0, uShells);
float wet = clamp(uFurWx.x, 0.0, 1.0);
float hL = aHairA.x * (1.0 - 0.25 * wet);
vec3 hDir = normalize(aHairDir.xyz + normal * 0.05 - vec3(0.0, 0.35 * wet, 0.0) * step(0.02, hL));
transformed += hDir * hs * hL + normal * 0.0003;
transformed.y -= hs * hs * hL * (0.15 + 0.4 * wet);
vec3 hT = normalize(hDir - normal * dot(hDir, normal) + 1e-5);
vec3 hB = cross(normal, hT);
// (along the comb in strand lengths: a strand one cell long, as long as it is; across ~1.6 mm)
vSP = vec3(dot(position, hT) / max(0.0012, hL * 0.9), dot(position, hB), dot(position, normal));
vHA = aHairA;
vHA.z = clamp(vHA.z + 0.6 * wet, 0.0, 1.0);
vPat = aHairDir.w;
vOut = hs;
vRoot = aRoot;
vTip = aTip;
${furVertTan('hDir')}`)
      .replace('#include <project_vertex>', `transformed += uFlow * hs * hs * hL * 1.5;
#include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `${FRAG_COMMON}
varying vec4 vHA;
varying vec3 vSP;
varying float vPat;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float furOut = vOut;
{
  // the strands: cells across the comb (~1.6 mm), long along it; never finer than a pixel or two
  float acr = 620.0;
  float px = length(fwidth(vSP.y * acr));
  float sc = exp2(max(0.0, ceil(log2(max(px * 0.8, 1e-4)))));
  float A = acr / sc;
  vec2 sp = vSP.xy;
  // a wave by the curl (across the strand, as it rises)
  sp.x += hh(vec2(floor(sp.y * A), 1.7));
  sp.y += sin(vOut * 7.0 + hh(floor(vec2(sp.x, sp.y * A * 0.2))) * 6.28) * vHA.w * 0.003;
  // clumps: the strands of a lock (5 across) drawn in towards its middle as they rise
  vec2 cc = (floor(sp * vec2(1.0, A / 5.0)) + 0.5) / vec2(1.0, A / 5.0);
  float ck = max(0.22, 1.0 - vHA.z * vOut * 0.85);
  sp = cc + (sp - cc) / vec2(1.0, ck);
  vec2 q = floor(sp * vec2(1.0, A));
  float r = hh(q);
  float lenR = 0.45 + 0.55 * hh(q + 5.3);
  float fx = fract(sp.y * A) - 0.5;
  float thin = (1.0 - vOut / lenR * 0.75) * 0.48;
  float fine = 1.0 - smoothstep(0.6, 1.6, px);
  if (r > vHA.y || vOut > lenR || (fine > 0.5 && abs(fx) > thin)) discard;
  vec3 c = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vOut / lenR));
  c *= mix(1.0, (0.82 + 0.32 * hh(q + 3.7)), fine) * (0.62 + 0.38 * vOut);
  // the pattern painted in: darker spots (a region's markings)
  if (vPat > 0.01) c *= 1.0 - 0.55 * vPat * step(0.55, hh(floor(vSP.xy * 60.0)));
  diffuseColor.rgb = c;
}
${FUR_FRAG_COLOUR}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${FUR_FRAG_LIGHT}`);
  });
  m.customProgramCacheKey = () => 'hair-shells-v2';
  return m;
}
function cardMaterial() {
  const U = { uFlow: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCardW: { value: 1 }, ...furUniforms([80, 0.2, 0.25, 0.7]) };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  m.userData.hair = U;
  patchShader(m, 'hairGroom:485', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `${VERT_COMMON}
uniform float uCardW;
attribute vec3 aSide;
attribute vec4 aCard;
varying vec2 vCard;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float wet = clamp(uFurWx.x, 0.0, 1.0);
float ct = aCard.x;
// (wider as there are fewer; wet: narrower, clumped, hanging straighter)
transformed += aSide * (aCard.y - 0.5) * uCardW * (1.0 - 0.45 * wet);
vCard = vec2(aCard.y, ct);
vOut = ct;
vRoot = aRoot;
vTip = aTip;
${furVertTan('normalize(cross(normal, aSide))')}`)
      .replace('#include <project_vertex>', `{
  float bend = ct * ct * aCard.w;
  transformed += uFlow * bend * 1.2 * (1.0 - 0.5 * wet);
  // a flutter per lock by the wind's strength
  float fl = length(uFlow);
  transformed += normal * sin(uTime * 7.0 + aCard.z * 61.0 + ct * 5.0) * fl * ct * 0.012;
}
#include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `${FRAG_COMMON}
varying vec2 vCard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float furOut = vOut;
{
  // its strands across the lock: 14 of them, each its own length (thinning to the tip)
  float u = vCard.x * 14.0;
  float px = fwidth(u);
  float k = floor(u);
  float len = 0.7 + 0.3 * hh(vec2(k, 2.3));
  float fx = fract(u) - 0.5;
  float fine = 1.0 - smoothstep(0.5, 1.2, px);
  float edge = 1.0 - smoothstep(0.35, 0.5, abs(vCard.x - 0.5));
  if (vCard.y > len || (fine > 0.5 && abs(fx) > 0.42 * (1.0 - 0.6 * vCard.y / len)) || (fine <= 0.5 && edge < 0.2)) discard;
  vec3 c = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vCard.y));
  c *= mix(1.0, 0.82 + 0.34 * hh(vec2(k, 7.1)), fine) * (0.7 + 0.3 * vCard.y);
  diffuseColor.rgb = c;
}
${FUR_FRAG_COLOUR}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${FUR_FRAG_LIGHT}`);
  });
  m.customProgramCacheKey = () => 'hair-cards-v1';
  return m;
}

/**
 * A brush's dab mirrored (the Groom tab's symmetry): on his head by its own frame (the head is
 * sculpted turned to its aim: its middle is not the figure's x = 0), elsewhere across x.
 */
export function mirrorGroomHit(hit) {
  const p = hit.p, n = hit.n ?? [0, 1, 0], d = hit.d;
  const h = toHead(p[0], p[1], p[2]);
  if (Math.hypot(...h) < 0.22) {
    const m = (v) => fromHeadDir(((q) => [-q[0], q[1], q[2]])(toHeadDir(v)));
    return { ...hit, p: fromHead([-h[0], h[1], h[2]]), n: m(n), ...(d ? { d: m(d) } : {}) };
  }
  return { ...hit, p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]], ...(d ? { d: [-d[0], d[1], d[2]] } : {}) };
}

/* ---------- the cache: per face mesh and groom ---------- */
const CACHE = new WeakMap();
const CACHE_MAX = 16;
function cached(geo, key, make) {
  let M = CACHE.get(geo);
  if (!M) CACHE.set(geo, (M = new Map()));
  if (M.has(key)) {
    const v = M.get(key);
    M.delete(key);
    M.set(key, v);
    return v;
  }
  const v = make();
  M.set(key, v);
  if (M.size > CACHE_MAX) {
    const [k0, g0] = M.entries().next().value;
    M.delete(k0);
    g0?.dispose?.();
  }
  return v;
}

/* ---------- a figure's hair ---------- */
const IDENT = new THREE.Matrix4();
const _hp = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Vector3();
export class HairRig {
  constructor(fig) {
    this.fig = fig;
    this.spring = new FurSpring();
    this.shells = null; // { mesh, kind: 'face' | 'body' }[]
    this.meshes = [];
    this.cards = null;
    this.G = null;
    this.style = 'short';
    this.lodNow = null;
    this.eye = null; // (the camera, seen last frame: its world position)
    this.force = null; // a fixed distance (the Rig's close-ups, a test)
    this.body = false; // body hair (on the bare body: the sculpt mode)
  }
  /** His looks (ai/agents.js LOOKS, with `groom`): the groom resolved, the meshes made again where it changed. */
  set(looks) {
    const L = looks ?? {};
    this.style = L.hair ?? 'short';
    this.G = resolveGroom('human', L, L.groom ?? null);
    this.rebuild();
    return this;
  }
  /**
   * The groom being brushed (the Rig's Groom tab): its regions and live grid (sim/groom.js GroomDoc),
   * drawn at once (built again, not cached: the doc's version is in the key).
   */
  live(looks, regions, doc) {
    this.style = looks?.hair ?? this.style;
    this.G = resolveGroom('human', looks ?? {}, regions ? { regions } : null, {}, doc);
    this.rebuild();
    return this;
  }
  /** His face's mesh as drawn now (the clothed or the bare one: the sculpt mode swaps it). */
  faceGeo() {
    return this.fig.lod?.find(([, k, i]) => k === 'person' && i === 2)?.[0]?.geometry ?? null;
  }
  bodyMesh() {
    return this.fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0] ?? null;
  }
  rebuild() {
    this.clear();
    const face = this.faceGeo(), bodyM = this.bodyMesh();
    if (!face?.attributes?.aId || !bodyM?.parent) return;
    // (his face as sculpted, operator/rig.js applyFace: the shells follow it; cached by it)
    const X = this.fig.faceKeyNow ? this.fig.faceFX : null;
    this.faceKey = this.fig.faceKeyNow ?? '';
    const G = this.G, key = G.key + '|' + this.style + (X ? '|' + this.fig.faceKeyNow : '');
    const sm = (this.shellMat ??= shellMaterial());
    const add = (geo, mat, kind) => {
      if (!geo) return null;
      const m = new THREE.SkinnedMesh(geo, mat);
      m.frustumCulled = false;
      // (no shadow: the shadow pass draws without the shells' and cards' own displacement)
      m.castShadow = false;
      m.receiveShadow = true;
      m.userData.hair = kind;
      bodyM.parent.add(m);
      // (his skeleton's inverses kept: his body's, as the beard is bound)
      m.bind(this.fig.skel, IDENT);
      this.meshes.push(m);
      return m;
    };
    const fg = cached(face, 'shells|' + key, () => shellGeometry(face, G, faceRegions(face, X), this.style, X));
    this.shells = [];
    const fs = add(fg, sm, 'shells');
    if (fs) this.shells.push(fs);
    if (this.body && G.regions.body.dens > 0.01) {
      const bg = bodyM.geometry;
      const names = this.fig.skel.bones.map((b) => b.name);
      const g = cached(bg, 'body|' + key, () => shellGeometry(bg, G, bodyRegions(bg, names), 'body'));
      const bs = add(g, sm, 'shells');
      if (bs) this.shells.push(bs);
    }
    // the long locks: built when first drawn (the cards: a few hundred ribbons)
    this.cardKey = key;
    this.cardFace = face;
    this.lodNow = null;
    this.update(0);
  }
  ensureCards() {
    if (this.cards !== null || !this.cardFace) return this.cards;
    const seed = [...this.cardKey].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619), 2166136261);
    const g = cached(this.cardFace, 'cards|' + this.cardKey, () => cardGeometry(this.cardFace, this.G, this.style, this.style === 'ponytail' ? 420 : 720, seed));
    if (!g) return (this.cards = false);
    const bodyM = this.bodyMesh();
    const m = new THREE.SkinnedMesh(g, (this.cardMat ??= cardMaterial()));
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.hair = 'cards';
    bodyM.parent.add(m);
    m.bind(this.fig.skel, IDENT);
    this.meshes.push(m);
    this.cards = m;
    return m;
  }
  clear() {
    for (const m of this.meshes) m.parent?.remove(m);
    this.meshes = [];
    this.shells = null;
    this.cards = null;
  }
  /** Taken off (looks none, the figure disposed): the materials freed (the geometry is the cache's). */
  dispose() {
    this.clear();
    this.shellMat?.dispose();
    this.cardMat?.dispose();
  }
  /** The camera, as it draws him (operator/rig.js: before his body is drawn): his distance next frame. */
  seen(cam) {
    (this.eye ??= new THREE.Vector3()).setFromMatrixPosition(cam.matrixWorld);
  }
  /** The distance (m, the reference view's) to his head; 0 without a camera (the Rig's stage, a test). */
  distance() {
    if (this.force != null) return this.force;
    const head = this.fig.bones?.head;
    if (!head) return 0;
    head.getWorldPosition(_hp);
    if (this.eye) return LOD.equivalentDistance(_hp.distanceTo(this.eye));
    if (LOD.cam) return LOD.equivalentDistance(Math.hypot(_hp.x - LOD.cam[0], _hp.y - LOD.cam[1], _hp.z - LOD.cam[2]));
    return 0;
  }
  /** Each frame: the level of detail, the spring of the wind and his motion, the weather from his head's mask. */
  update(dt) {
    if (!this.shells) return;
    // (capped by his rung of the ladder, render/people.js rungAllows: the strands at the close rung only, shells near, painted past)
    const L = hairLod(Math.min(LIVE.hair ?? 1, this.fig.rungAllows?.hair ?? 3), this.distance(), LIVE.hairNear ?? 3);
    if (!this.lodNow || this.lodNow.mode !== L.mode || this.lodNow.shells !== L.shells) {
      this.lodNow = L;
      for (const m of this.shells) {
        m.visible = L.shells > 0;
        m.geometry.instanceCount = Math.max(1, L.shells - 1);
      }
      if (this.shellMat) this.shellMat.userData.hair.uShells.value = Math.max(1, L.shells - 1);
      const c = L.cards > 0 ? this.ensureCards() : this.cards;
      if (c) {
        const n = Math.max(1, Math.round(c.geometry.userData.cards * L.cards));
        c.geometry.setDrawRange(0, n * c.geometry.userData.perCard);
        c.visible = L.cards > 0;
        this.cardMat.userData.hair.uCardW.value = Math.min(3, 1 / Math.sqrt(Math.max(0.05, L.cards)));
      }
    }
    // the wind and his head's motion, sprung; in his frame
    const head = this.fig.bones?.head;
    if (head && dt > 0) {
      head.getWorldPosition(_hp);
      this.fig.group.getWorldQuaternion(_q).invert();
      const k = this.fig.group.getWorldScale(_e).x || 1;
      // (the wind where he stands, when the weather gives him his own: render/bodyWeatherFx.js windLocal)
      const o = this.spring.update(_hp.divideScalar(k), dt, _q, this.fig.windLocal ?? null);
      for (const M of [this.shellMat, this.cardMat]) if (M) (M.userData.hair.uFlow.value.copy(o), (M.userData.hair.uTime.value = this.spring.t));
    }
    // the weather: his head's mask (sculptLayers.js skinMasks: head is region 0, the face's lower half
    // (the beard) 1; wet, mud, snow, sweat; a sweating brow damp), the rime (uWxE: sim/bodyWeather.js frost)
    const W = this.fig.mat?.userData?.uWx?.value, E = this.fig.mat?.userData?.uWxE?.value;
    if (W)
      for (const M of [this.shellMat, this.cardMat]) {
        if (!M) continue;
        M.userData.hair.uFurWx.value.set(Math.max(W[0], W[4], W[3] * 0.5), W[2]);
        if (M.userData.hair.uFurRime) M.userData.hair.uFurRime.value = E?.[6] ?? 0;
      }
  }
  /** What is drawn now: { mode, shells, cards (how many), draws }. */
  stats() {
    const L = this.lodNow ?? { mode: 'painted', shells: 0, cards: 0 };
    const draws = this.meshes.filter((m) => m.visible).length;
    const cards = this.cards ? Math.round(this.cards.geometry.drawRange.count / this.cards.geometry.userData.perCard) : 0;
    return { mode: L.mode, shells: L.shells, cards: this.cards?.visible ? cards : 0, draws };
  }
}

/**
 * His hair drawn from his looks and groom (fig.hair): null when his face has no regions (a stand-in)
 * or no hair, beard or brows grow.
 */
export function attachHair(fig, looks) {
  const face = fig.lod?.find(([, k, i]) => k === 'person' && i === 2)?.[0]?.geometry;
  if (!face?.attributes?.aId || !face.index) {
    fig.hair?.dispose();
    fig.hair = null;
    return null;
  }
  const R = fig.hair ?? new HairRig(fig);
  R.set(looks);
  if (!R.meshes.length) {
    R.dispose();
    fig.hair = null;
    return null;
  }
  fig.hair = R;
  // (the camera that draws his body: his distance for the next frame; hooked once)
  const body = R.bodyMesh();
  if (body && !body.userData.hairHook) {
    const prev = body.onBeforeRender;
    body.onBeforeRender = function (r, s, cam, ...rest) {
      prev?.call(this, r, s, cam, ...rest);
      fig.hair?.seen(cam);
    };
    body.userData.hairHook = true;
  }
  return R;
}
