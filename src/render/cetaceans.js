import * as THREE from 'three';
import { addUnderwater, WATER_UNIFORMS } from './waterSurface.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic } from './culling.js';

/**
 * Dolphins and whales drawn (sim/cetaceans.js: w.marine.pods, w.marine.whales), and their splashes:
 * the crowns of drops, the blows' mist, the rings and the foam on the water.
 *
 *  - Their bodies: lofted smooth surfaces (bodyGeometry: a cross-section, its top, bottom and width
 *    along the length from control points, the beak and the melon's crease, the tail stock pinched
 *    into a keel), the fins lofted from aerofoil sections (NACA 00xx: thick at the leading edge, thin
 *    at the trailing one): a dolphin's falcate dorsal fin, its flippers, its fluke with the notch; a
 *    humpback's long pectoral fins with the knobs (tubercles) along their leading edges, the knobs on
 *    its head, its small dorsal on a hump, its fluke with the scalloped trailing edge.
 *  - The material (cetaceanMaterial): MeshPhysicalMaterial with a clear coat (the wet skin's sheen
 *    over a satin skin), its colours put on in the shader by where on the body (aS along it, aUp round
 *    it: −1 the belly, 1 the back): countershaded, a dolphin's dark cape, the wavy line down its flank,
 *    the eye and the dark line to it, the mouth's line, the blowhole; a humpback black over white, its
 *    belly's throat grooves, its white pectorals, the mottling.
 *  - Swimming: a wave travelling back down the body in the vertex shader (up and down: a whale and a
 *    dolphin beat their flukes vertically), growing to the fluke (aFlex / uFlex: its phase from the
 *    simulation, its amplitude, a sideways bend into a turn, an arch lifting the tail stock); the
 *    normals turned with it so the sheen slides along the body.
 *  - Dolphins: one InstancedMesh (the near pods' dolphins only); the whale its own mesh (a finer one
 *    near, a coarse one far), its pectoral fins on pivots (the pec slap).
 *  - Splashes: a pool of 3000 points (drops: little bright beads falling back on ballistic arcs; mist:
 *    soft, slow, spreading and drifting on the wind) fed from w.splashFx (a crown sized by the splash's
 *    strength, a central jet after a head-first entry; a blow's column of mist, 3–4 m a whale's). The
 *    rings and the foam (w.splashRings, w.splashFoam) to the water's shaders (render/waterOptics.js
 *    wSplashRings, wSplashFoam: the ocean and the water in the voxels).
 */
const TAU = Math.PI * 2;
const G = 9.81;
const MAXP = 3000;
const DOLPHIN_DRAW = 160;

/* ───────────────────────────── shapes ───────────────────────────── */

/** Catmull-Rom through (s, v) control points, s ascending: the value at s. */
function curve(pts) {
  return (s) => {
    if (s <= pts[0][0]) return pts[0][1];
    let i = 0;
    while (i < pts.length - 2 && s > pts[i + 1][0]) i++;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const t = (s - p1[0]) / (p2[0] - p1[0] || 1);
    // (tangents by the neighbours' slopes, per unit s)
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * (p2[0] - p1[0]);
    const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * (p2[0] - p1[0]);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
  };
}
const zip = (S, V) => S.map((s, i) => [s, V[i]]);
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The profiles (a body 1 long along z: the nose at +0.5, s 0 at the nose .. 1 at the tail): top and
 * bottom (from the axis), half-width, the axis' height; keel (how pinched the sides are).
 */
export const PROFILES = {
  dolphin: (() => {
    const S = [0, 0.012, 0.045, 0.082, 0.1, 0.13, 0.17, 0.25, 0.36, 0.48, 0.6, 0.72, 0.82, 0.9, 0.96, 1];
    return {
      top: curve(zip(S, [0, 0.013, 0.019, 0.024, 0.042, 0.068, 0.082, 0.092, 0.096, 0.09, 0.078, 0.058, 0.04, 0.03, 0.021, 0.012])),
      bot: curve(zip(S, [0, 0.012, 0.018, 0.023, 0.033, 0.046, 0.06, 0.078, 0.09, 0.088, 0.072, 0.05, 0.032, 0.021, 0.014, 0.008])),
      wid: curve(zip(S, [0, 0.013, 0.019, 0.025, 0.035, 0.05, 0.062, 0.077, 0.084, 0.08, 0.066, 0.046, 0.027, 0.015, 0.01, 0.007])),
      cy: (s) => -0.028 * (1 - sm(0.06, 0.22, s)) + 0.004 * sm(0.7, 1, s),
      keel: (s) => 1 + 1.3 * sm(0.68, 0.95, s),
    };
  })(),
  whale: (() => {
    const S = [0, 0.015, 0.05, 0.11, 0.2, 0.3, 0.42, 0.55, 0.66, 0.76, 0.85, 0.92, 0.97, 1];
    return {
      top: curve(zip(S, [0, 0.022, 0.038, 0.052, 0.07, 0.085, 0.09, 0.084, 0.07, 0.052, 0.036, 0.026, 0.018, 0.012])),
      bot: curve(zip(S, [0, 0.03, 0.055, 0.078, 0.095, 0.1, 0.095, 0.08, 0.06, 0.041, 0.028, 0.02, 0.014, 0.009])),
      wid: curve(zip(S, [0, 0.032, 0.054, 0.072, 0.088, 0.096, 0.096, 0.086, 0.066, 0.046, 0.03, 0.02, 0.013, 0.008])),
      cy: (s) => -0.01 * (1 - sm(0, 0.3, s)),
      keel: (s) => 1 + 1.1 * sm(0.72, 0.96, s),
    };
  })(),
};

/** A geometry's attributes for the shader: aS (along the body), aUp (round it: −1 belly .. 1 back), aPart (0 body, 1 fin, 2 a pale fin). */
function finish(pos, idx, aS, aUp, aPart) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
  g.setAttribute('aUp', new THREE.Float32BufferAttribute(aUp, 1));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(aPart, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * The body: rings of the cross-section along it (denser at the ends), the top and bottom halves
 * ellipses of their own heights, the sides pinched at the tail stock; bumps(x, y, z, s, a) → an
 * outward displacement (the whale's knobs).
 */
export function bodyGeometry(P, nS = 56, nV = 28, bumps = null) {
  const pos = [], aS = [], aUp = [], aPart = [], idx = [];
  const ring = (s) => {
    const t = P.top(s), b = P.bot(s), wd = P.wid(s), cy = P.cy(s), kp = P.keel(s);
    for (let j = 0; j < nV; j++) {
      const a = (j / nV) * TAU; // 0: the right side, π/2 the top
      const c = Math.cos(a), sn = Math.sin(a);
      const x = wd * Math.sign(c) * Math.pow(Math.abs(c), kp);
      let y = cy + (sn > 0 ? t : b) * sn;
      let xx = x;
      if (bumps) {
        const k = bumps(x, y, 0.5 - s, s, a);
        if (k) {
          const L = Math.hypot(x, (y - cy) * 0.6) || 1;
          xx += (x / L) * k;
          y += ((y - cy) / L) * k;
        }
      }
      pos.push(xx, y, 0.5 - s);
      aS.push(s);
      aUp.push(sn);
      aPart.push(0);
    }
  };
  pos.push(0, P.cy(0), 0.5);
  aS.push(0);
  aUp.push(0);
  aPart.push(0);
  for (let i = 1; i <= nS; i++) ring((1 - Math.cos((Math.PI * i) / (nS + 1))) / 2);
  const tail = pos.length / 3;
  pos.push(0, P.cy(1), -0.5);
  aS.push(1);
  aUp.push(0);
  aPart.push(0);
  for (let j = 0; j < nV; j++) idx.push(0, 1 + ((j + 1) % nV), 1 + j);
  for (let i = 0; i < nS - 1; i++)
    for (let j = 0; j < nV; j++) {
      const a = 1 + i * nV + j, b = 1 + i * nV + ((j + 1) % nV), c = a + nV, d = b + nV;
      idx.push(a, b, c, b, d, c);
    }
  const last = 1 + (nS - 1) * nV;
  for (let j = 0; j < nV; j++) idx.push(last + j, last + ((j + 1) % nV), tail);
  return finish(pos, idx, aS, aUp, aPart);
}

/**
 * A fin lofted from sections (root to tip): each { le: [x, y, z], te: [x, y, z], t: thickness
 * (of the chord), n: [x, y, z] the side the thickness goes, s, up (the shading: its top side's
 * aUp, its underside's) }. NACA 00xx thickness round the chord; the tip closed.
 */
export function finGeometry(secs, { nC = 14, part = 1, upTop = 0.9, upBot = 0.2 } = {}) {
  const pos = [], aS = [], aUp = [], aPart = [], idx = [];
  const naca = (c) => 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
  const K = nC * 2;
  for (const S of secs) {
    const ch = Math.hypot(S.te[0] - S.le[0], S.te[1] - S.le[1], S.te[2] - S.le[2]);
    for (let k = 0; k < K; k++) {
      const u = (k / K) * TAU;
      const c = (1 - Math.cos(u)) / 2;
      const side = Math.sin(u) >= 0 ? 1 : -1;
      const h = naca(Math.min(1, c)) * S.t * ch * side;
      pos.push(S.le[0] + (S.te[0] - S.le[0]) * c + S.n[0] * h, S.le[1] + (S.te[1] - S.le[1]) * c + S.n[1] * h, S.le[2] + (S.te[2] - S.le[2]) * c + S.n[2] * h);
      aS.push(S.s ?? 0.5 - (S.le[2] + (S.te[2] - S.le[2]) * c));
      aUp.push(side > 0 ? (S.upTop ?? upTop) : (S.upBot ?? upBot));
      aPart.push(part);
    }
  }
  for (let i = 0; i < secs.length - 1; i++)
    for (let k = 0; k < K; k++) {
      const a = i * K + k, b = i * K + ((k + 1) % K), c = a + K, d = b + K;
      idx.push(a, c, b, b, c, d);
    }
  // the tip: a point at the last section's middle
  const L = secs[secs.length - 1];
  const tip = pos.length / 3;
  pos.push((L.le[0] + L.te[0]) / 2, (L.le[1] + L.te[1]) / 2, (L.le[2] + L.te[2]) / 2);
  aS.push(0.5 - (L.le[2] + L.te[2]) / 2);
  aUp.push(upTop);
  aPart.push(part);
  const base = (secs.length - 1) * K;
  for (let k = 0; k < K; k++) idx.push(base + k, tip, base + ((k + 1) % K));
  // the root: closed too (it sits in the body)
  return finish(pos, idx, aS, aUp, aPart);
}

const v3 = (x, y, z) => [x, y, z];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function mergeAll(list) {
  // (same attributes on all: position, normal, aS, aUp, aPart; indexed)
  let nv = 0, ni = 0;
  for (const g of list) (nv += g.attributes.position.count), (ni += g.index.count);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), s = new Float32Array(nv), up = new Float32Array(nv), pt = new Float32Array(nv);
  const idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, ov * 3);
    nor.set(g.attributes.normal.array, ov * 3);
    s.set(g.attributes.aS.array, ov);
    up.set(g.attributes.aUp.array, ov);
    pt.set(g.attributes.aPart.array, ov);
    const I = g.index.array;
    for (let k = 0; k < I.length; k++) idx[oi + k] = I[k] + ov;
    ov += n;
    oi += I.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  g.setAttribute('aUp', new THREE.BufferAttribute(up, 1));
  g.setAttribute('aPart', new THREE.BufferAttribute(pt, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/** A bottlenose dolphin 1 long along +z (the beak at +0.5): its body, the falcate dorsal fin, the flippers, the fluke. */
export function dolphinGeometry(detail = 1) {
  const P = PROFILES.dolphin;
  const body = bodyGeometry(P, Math.round(56 * detail), Math.round(28 * detail));
  const z = (s) => 0.5 - s;
  // the dorsal fin: its root from s 0.43 to 0.62 on the back, swept back, its trailing edge hollow (falcate)
  const dorsal = [];
  for (let k = 0; k <= 6; k++) {
    const u = k / 6;
    const y0 = P.top(0.5) + P.cy(0.5) - 0.006;
    const le = v3(0, y0 + u * 0.078, z(0.43) - 0.11 * Math.pow(u, 1.25));
    const te = v3(0, y0 + u * 0.074, z(0.6) - 0.02 * u + 0.05 * u * u); // (hollow: falcate)
    const ch = 1 - 0.82 * Math.pow(u, 1.1);
    dorsal.push({ le, te: lerp3(le, te, ch), t: 0.16, n: [1, 0, 0], upTop: 0.95, upBot: 0.95 });
  }
  // the flippers: low on the sides behind the eye, swept back and down-out
  const flip = (sd) => {
    const out = [];
    for (let k = 0; k <= 6; k++) {
      const u = k / 6;
      const le = v3(sd * (P.wid(0.22) * 0.8 + 0.11 * u), P.cy(0.22) - 0.045 - 0.04 * u, z(0.2) - 0.1 * u);
      const ch = 0.075 * (1 - 0.75 * Math.pow(u, 1.3));
      out.push({ le, te: v3(le[0] - sd * 0.008 * u, le[1] + 0.004, le[2] - ch), t: 0.18, n: [sd * 0.25, 1, 0], upTop: 0.6, upBot: 0.1 });
    }
    return out;
  };
  // the fluke: two blades from the tail stock's end, swept back, the trailing edge to a notch
  const fluke = (sd) => {
    const out = [];
    for (let k = 0; k <= 7; k++) {
      const u = k / 7;
      const le = v3(sd * 0.115 * u, P.cy(1) + 0.004, z(0.955) - 0.07 * Math.pow(u, 1.4));
      const teZ = z(1.02) + 0.012 * Math.sin(Math.PI * Math.min(1, u * 1.1)) - 0.012 * (1 - u) * 0 - 0.02 * Math.pow(u, 2);
      const te = v3(sd * (0.115 * u + 0.004), P.cy(1) + 0.004, Math.min(le[2] - 0.012, teZ));
      out.push({ le, te, t: 0.16, n: [0, 1, 0], upTop: 0.9, upBot: 0.3 });
    }
    return out;
  };
  return mergeAll([body, finGeometry(dorsal, { nC: 10 }), finGeometry(flip(1), { nC: 10 }), finGeometry(flip(-1), { nC: 10 }), finGeometry(fluke(1), { nC: 10 }), finGeometry(fluke(-1), { nC: 10 })]);
}

/** A humpback 1 long: the body with its knobby head, the small dorsal on its hump, the fluke with the scalloped trailing edge (the pectorals apart: humpbackPec). */
export function whaleGeometry(detail = 1) {
  const P = PROFILES.whale;
  // the knobs (tubercles) on its head: rows along the top of the rostrum, along the lower jaw's edge
  const knobs = [];
  for (let k = 0; k < 9; k++) {
    const s = 0.02 + k * 0.022;
    knobs.push([s, Math.PI / 2, 0.0028]); // (the midline)
    for (const sd of [1, -1]) knobs.push([s + 0.011, Math.PI / 2 - sd * 0.42, 0.0024], [s + 0.005, (sd > 0 ? 0 : Math.PI) - sd * 0.2, 0.0022]);
  }
  const bumps = (x, y, zz, s, a) => {
    if (s > 0.27) return 0;
    let k = 0;
    for (const [ks, ka, r] of knobs) {
      const ds = (s - ks) / 0.008, da = Math.atan2(Math.sin(a - ka), Math.cos(a - ka)) / 0.12;
      const q = ds * ds + da * da;
      if (q < 4) k += r * Math.exp(-q * 1.2);
    }
    return k;
  };
  const body = bodyGeometry(P, Math.round(84 * detail), Math.round(40 * detail), detail >= 1 ? bumps : null);
  const z = (s) => 0.5 - s;
  // the hump and the small dorsal fin on it, two thirds back
  const dorsal = [];
  for (let k = 0; k <= 4; k++) {
    const u = k / 4;
    const y0 = P.top(0.66) + P.cy(0.66) - 0.004;
    const le = v3(0, y0 + 0.024 * u, z(0.63) - 0.045 * u);
    const te = v3(0, y0 + 0.02 * u, z(0.71) - 0.004 * u);
    dorsal.push({ le, te: lerp3(le, te, 1 - 0.85 * u), t: 0.3, n: [1, 0, 0], upTop: 1, upBot: 1 });
  }
  // the fluke: broad (a third of its length across), its trailing edge scalloped, white below
  const fluke = (sd) => {
    const out = [];
    const N = Math.round(12 * detail);
    for (let k = 0; k <= N; k++) {
      const u = k / N;
      const le = v3(sd * 0.165 * u, P.cy(1) + 0.003, z(0.955) - 0.05 * Math.pow(u, 1.5));
      const scal = 0.008 * Math.abs(Math.sin(u * Math.PI * 4.5)) * (1 - u * 0.4);
      const te = v3(sd * 0.165 * u, P.cy(1) + 0.003, z(1.025) + 0.015 * Math.pow(u, 0.6) - scal - 0.015 * Math.pow(u, 2.5));
      out.push({ le, te: te[2] < le[2] - 0.01 ? te : v3(te[0], te[1], le[2] - 0.01), t: 0.13, n: [0, 1, 0], upTop: 1, upBot: -0.95 });
    }
    return out;
  };
  return mergeAll([body, finGeometry(dorsal, { nC: 8 }), finGeometry(fluke(1), { nC: 10 }), finGeometry(fluke(-1), { nC: 10 })]);
}

/** A humpback's pectoral fin (a third of its length, narrow, the knobs along its leading edge), along +x from its root at 0 (sd −1: the left one, along −x). */
export function humpbackPec(sd = 1, detail = 1) {
  const secs = [];
  const N = Math.round(18 * detail);
  for (let k = 0; k <= N; k++) {
    const u = k / N;
    const knob = 0.0035 * Math.max(0, Math.sin(u * Math.PI * 9)) * (u > 0.15 ? 1 : 0);
    const ch = 0.055 * (1 - 0.55 * u) * (u > 0.92 ? 1 - (u - 0.92) * 8 : 1);
    const le = v3(sd * 0.31 * u, -0.012 * u * u, 0.02 - 0.03 * u + knob);
    secs.push({ le, te: v3(le[0], le[1], le[2] - Math.max(0.006, ch) - knob), t: 0.16, n: [0, 1, 0], s: 0.27, upTop: 0.2, upBot: -0.95 });
  }
  return finGeometry(secs, { nC: 10, part: 2 });
}

/* ───────────────────────────── the material ───────────────────────────── */

/**
 * The skin: MeshPhysicalMaterial (a satin skin under a wet clear coat), its colours by where on the
 * body, its vertices flexed (the wave down the body). kind 'dolphin' | 'whale'; instanced: aFlex
 * per instance, else uFlex.
 */
export function cetaceanMaterial(kind = 'dolphin', instanced = true) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: kind === 'whale' ? 0.5 : 0.4, metalness: 0, clearcoat: 1, clearcoatRoughness: kind === 'whale' ? 0.18 : 0.1, specularIntensity: 0.6, sheen: 0 });
  const U = { uFlex: { value: new THREE.Vector4(0, 1, 0, 0) }, uWhale: { value: kind === 'whale' ? 1 : 0 } };
  m.userData.U = U;
  m.customProgramCacheKey = () => `cetacean-${kind}-${instanced ? 1 : 0}`;
  const FLEX = /* glsl */ `
  float cS = aS;
  float cDy = cDyF(cS, cF), cDx = cDxF(cS, cF);
  float cDyDs = (cDyF(cS + 0.01, cF) - cDyF(cS - 0.01, cF)) * 50.0;
  float cDxDs = (cDxF(cS + 0.01, cF) - cDxF(cS - 0.01, cF)) * 50.0;`;
  patchShader(m, 'cetaceans:340', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aS;
attribute float aUp;
attribute float aPart;
${instanced ? 'attribute vec4 aFlex;' : 'uniform vec4 uFlex;'}
varying float vCS;
varying float vCUp;
varying float vCPart;
varying vec3 vCL;
varying vec3 vCetW;
// the wave down the body (F: its phase, amplitude, the bend into a turn, the arch): up and down (the
// flukes beat vertically), growing to the fluke; the arch lifting the tail stock (a whale sounding)
float cDyF(float s, vec4 F) {
  float env = 0.01 + 0.105 * pow(smoothstep(0.28, 1.04, s), 1.5);
  float a = max(s - 0.45, 0.0) / 0.55;
  return F.y * env * sin(F.x - s * 5.2) + F.w * 0.09 * a * a;
}
float cDxF(float s, vec4 F) { return F.z * (s - 0.4) * (s - 0.4) * 0.6; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
vec4 cF = ${instanced ? 'aFlex' : 'uFlex'};
${FLEX}
// (z runs back as s runs: d/dz = -d/ds) the normals turned with the bend
objectNormal = normalize(objectNormal + vec3(0.0, 0.0, objectNormal.y * cDyDs + objectNormal.x * cDxDs));`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCS = aS;
vCUp = aUp;
vCPart = aPart;
vCL = position;
transformed.y += cDy;
transformed.x += cDx;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
{
  vec4 cw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  cw = instanceMatrix * cw;
  #endif
  vCetW = (modelMatrix * cw).xyz;
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWhale;
varying float vCS;
varying float vCUp;
varying float vCPart;
varying vec3 vCL;
varying vec3 vCetW;
float cH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cH(i), cH(i + vec2(1.0, 0.0)), f.x), mix(cH(i + vec2(0.0, 1.0)), cH(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float cRough = 0.0;
{
  float s = vCS, up = vCUp;
  vec3 c;
  if (uWhale < 0.5) {
    // a bottlenose: a dark grey cape over grey flanks, a pale belly; the line between them wavy
    vec3 back = vec3(0.19, 0.22, 0.26), flank = vec3(0.43, 0.47, 0.52), belly = vec3(0.86, 0.85, 0.84);
    float wav = 0.1 * sin(s * 14.0) + 0.06 * sin(s * 31.0 + 1.0);
    c = mix(belly, flank, smoothstep(-0.62, -0.25, up + wav * 0.6));
    c = mix(c, back, smoothstep(0.05, 0.55, up + wav));
    // the cape: darker down the back from the melon to behind the dorsal fin
    c = mix(c, back * 0.7, smoothstep(0.5, 0.8, up) * smoothstep(0.1, 0.2, s) * smoothstep(0.7, 0.52, s));
    // the beak paler beneath, the eye and the dark line from it to the flipper; the mouth's line; the blowhole
    if (vCPart < 0.5) {
      float side = abs(vCL.x);
      vec2 eye = vec2(0.5 - 0.118, -0.006);
      float de = length(vec2(vCL.z - eye.x, vCL.y - eye.y) / vec2(1.0, 1.2));
      float isSide = smoothstep(0.02, 0.035, side);
      c = mix(c, vec3(0.04), smoothstep(0.0075, 0.005, de) * isSide);
      c = mix(c, back * 0.8, smoothstep(0.02, 0.008, de) * 0.5 * isSide);
      float lineY = -0.012 - (vCL.z - 0.5 + 0.2) * 0.35;
      c = mix(c, back * 0.9, smoothstep(0.006, 0.0, abs(vCL.y - lineY)) * step(0.5 - 0.2, vCL.z) * step(vCL.z, eye.x) * 0.45 * isSide);
      float mouthY = -0.028 + 0.08 * max(0.0, (0.5 - vCL.z) - 0.02);
      c = mix(c, vec3(0.1, 0.1, 0.12), smoothstep(0.0025, 0.0, abs(vCL.y - mouthY)) * step(0.5 - 0.105, vCL.z) * step(0.0, up + 0.05) * (1.0 - step(0.6, up)) * 0.8);
      float bh = length(vec2(vCL.z - (0.5 - 0.19), vCL.x * 1.6));
      c = mix(c, vec3(0.05), smoothstep(0.009, 0.005, bh) * step(0.9, up));
    } else c = mix(flank * 0.9, back, smoothstep(0.3, 0.8, up));
  } else {
    // a humpback: black over white, the white mottled, the throat grooves, the white pectorals
    vec3 back = vec3(0.06, 0.065, 0.075), belly = vec3(0.82, 0.82, 0.8);
    float mot = cN(vCL.zy * 90.0 + vCL.x * 40.0) * 0.6 + cN(vCL.zx * 260.0) * 0.4;
    float wav = 0.25 * (cN(vec2(s * 22.0, 1.0)) - 0.5);
    float pale = 1.0 - smoothstep(-0.75, -0.35, up + wav);
    pale *= smoothstep(0.85, 0.5, s) * 0.85 + 0.15;
    if (vCPart > 1.5) pale = mix(0.85, 0.35, step(0.0, up)) * (0.6 + 0.4 * smoothstep(0.35, 0.6, mot));
    else if (vCPart > 0.5) pale = up < 0.0 ? 0.8 * smoothstep(0.35, 0.6, mot + 0.15) : 0.0;
    c = mix(back, belly, pale * smoothstep(0.25, 0.55, mot + 0.25));
    // the throat grooves: pleats from the chin to the navel, down the belly
    if (vCPart < 0.5) {
      float a = atan(vCL.y, vCL.x);
      float pl = smoothstep(0.7, 0.98, abs(sin(a * 22.0))) * step(up, -0.25) * smoothstep(0.02, 0.06, s) * smoothstep(0.5, 0.42, s);
      c *= 1.0 - 0.45 * pl;
      cRough = 0.25 * pl;
    }
    // the barnacles and knobs: paler flecks on the head
    c = mix(c, vec3(0.55, 0.55, 0.5), step(0.93, cN(vCL.zx * 600.0)) * smoothstep(0.25, 0.1, s) * 0.6);
  }
  diffuseColor.rgb = c;
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = min(1.0, roughnessFactor + cRough);');
    addUnderwater(sh, 'vCetW');
  });
  return m;
}

/* ───────────────────────────── the splash pool ───────────────────────────── */

const PVERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute float aKind;
uniform float uScale;
varying float vAlpha;
varying float vKind;
void main() {
  vAlpha = aAlpha;
  vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aAlpha <= 0.002 ? 0.0 : clamp(aSize * uScale / -mv.z, 1.0, 600.0);
  gl_Position = projectionMatrix * mv;
}`;
const PFRAG = /* glsl */ `
uniform vec3 uSunCol;
uniform vec3 uAmb;
varying float vAlpha;
varying float vKind;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  // a drop: a bright bead with a rim; mist: a soft puff
  float a = vKind < 0.5 ? smoothstep(1.0, 0.55, r) : (1.0 - r) * (1.0 - r);
  // (mist lit as a cloud is, under the bloom's threshold: piled up in a blast's plume, the sun's 1.2
  // over the sky's light made a white blob glowing past the threshold, its column lost in the bloom)
  vec3 col = vKind < 0.5 ? uAmb + uSunCol * (0.85 + 0.4 * smoothstep(0.5, 0.0, length(q + vec2(0.3, -0.3)))) : min(uAmb + uSunCol * 0.75, vec3(0.8));
  gl_FragColor = vec4(col, a * vAlpha);
}`;

/** Drops and mist: a fixed pool of particles (position, velocity, age, life, size, kind, drag, growth). */
export class SplashPool {
  constructor(max = MAXP) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.size = new Float32Array(max);
    this.kind = new Uint8Array(max);
    this.drag = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.floor = new Float32Array(max);
  }
  add(x, y, z, vx, vy, vz, life, size, kind = 0, drag = 0.05, grow = 0, floor = -1e9) {
    let i = this.n;
    if (i >= this.max) i = Math.floor(Math.random() * this.max); // (full: one taken over)
    else this.n++;
    this.p[i * 3] = x;
    this.p[i * 3 + 1] = y;
    this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx;
    this.v[i * 3 + 1] = vy;
    this.v[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.kind[i] = kind;
    this.drag[i] = drag;
    this.grow[i] = grow;
    this.floor[i] = floor;
  }
  /** One frame: drops fall (and die on the water), mist drifts on the wind slowing, spreading. */
  step(dt, wind = [0, 0]) {
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      const a = (this.age[i] += dt);
      const k = this.kind[i];
      let vx = this.v[i * 3], vy = this.v[i * 3 + 1], vz = this.v[i * 3 + 2];
      const dr = Math.exp(-this.drag[i] * dt);
      if (k === 0) {
        vy -= G * dt;
        vx *= dr;
        vy *= dr;
        vz *= dr;
      } else {
        // mist: carried by the wind, the column's push dying away, sinking a little as it cools
        vx = wind[0] + (vx - wind[0]) * dr;
        vz = wind[1] + (vz - wind[1]) * dr;
        vy = -0.15 + (vy + 0.15) * dr;
      }
      const x = this.p[i * 3] + vx * dt, y = this.p[i * 3 + 1] + vy * dt, z = this.p[i * 3 + 2] + vz * dt;
      if (a >= this.life[i] || (k === 0 && y < this.floor[i] && vy < 0)) continue;
      this.p[j * 3] = x;
      this.p[j * 3 + 1] = y;
      this.p[j * 3 + 2] = z;
      this.v[j * 3] = vx;
      this.v[j * 3 + 1] = vy;
      this.v[j * 3 + 2] = vz;
      this.age[j] = a;
      this.life[j] = this.life[i];
      this.size[j] = this.size[i] * (1 + this.grow[i] * dt);
      this.kind[j] = k;
      this.drag[j] = this.drag[i];
      this.grow[j] = this.grow[i];
      this.floor[j] = this.floor[i];
      j++;
    }
    this.n = j;
  }
}

/**
 * A splash's crown (sim/cetaceans.js splashAt: S its strength, v the speed, L the body's size, flat
 * a body coming down on its side): drops thrown out and up from a ring round where it went in, a
 * jet straight up after a clean head-first entry, mist off the top of a big one.
 */
export function spawnCrown(pool, f, rnd = Math.random) {
  const { S, v, L, flat = 1 } = f;
  const [x, y, z] = f.p;
  const big = L > 5;
  const n = Math.min(big ? 900 : 260, Math.round(16 + 8 * S));
  const r0 = 0.12 * Math.pow(L, 0.8) * Math.sqrt(flat);
  const up = (1.2 + 0.42 * v) * (big ? 1.45 : 1) * (flat > 1 ? 1.1 : 1);
  const out = (0.8 + 0.14 * v) * (flat > 1 ? 1.5 : 1) * (big ? 1.6 : 1);
  const ds = big ? 0.09 : 0.045;
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU;
    const jet = flat <= 1 && f.kind !== 'exit' && rnd() < 0.14;
    const rr = jet ? r0 * 0.2 * rnd() : r0 * (0.6 + 0.6 * rnd());
    const vr = jet ? 0.25 * rnd() : out * (0.3 + 0.9 * rnd());
    const vy = jet ? up * (1.1 + 0.5 * rnd()) : up * (0.35 + 0.75 * Math.sqrt(rnd()));
    pool.add(x + Math.cos(a) * rr, y + 0.02, z + Math.sin(a) * rr, Math.cos(a) * vr, vy, Math.sin(a) * vr, 3, ds * (0.5 + rnd()), 0, 0.08, 0, y - 0.05);
  }
  // spray mist off a big one
  const nm = Math.min(big ? 160 : 24, Math.round(S * (big ? 1.2 : 0.8)));
  for (let k = 0; k < nm; k++) {
    const a = rnd() * TAU, rr = r0 * (0.4 + rnd());
    pool.add(x + Math.cos(a) * rr, y + 0.2 + rnd() * up * 0.2, z + Math.sin(a) * rr, Math.cos(a) * out * 0.4, up * (0.3 + 0.5 * rnd()), Math.sin(a) * out * 0.4, (big ? 3.5 : 1.4) + rnd(), (big ? 0.9 : 0.3) * (0.6 + rnd()), 1, 1.6, big ? 0.7 : 0.9);
  }
}

/** A blow: a column of mist h m high (bushy: a whale's spreading at the top), thrown up and slowing, drifting off on the wind. */
export function spawnBlow(pool, f, rnd = Math.random) {
  const { h, L } = f;
  const [x, y, z] = f.p;
  const big = L > 5;
  const n = big ? 220 : 26;
  const drag = big ? 1.4 : 2.2;
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU;
    const reach = h * (0.55 + 0.5 * rnd());
    const vy = reach * drag * 1.05;
    const spread = (big ? 0.45 : 0.15) * (0.3 + rnd());
    pool.add(x + Math.cos(a) * 0.05 * L ** 0.5, y + 0.05, z + Math.sin(a) * 0.05 * L ** 0.5, Math.cos(a) * spread, vy, Math.sin(a) * spread, big ? 4 + 2.5 * rnd() : 1.2 + 0.6 * rnd(), (big ? 0.35 : 0.12) * (0.6 + rnd()), 1, drag, big ? 0.55 : 0.8);
  }
  // and a few drops falling back round it
  for (let k = 0; k < (big ? 60 : 8); k++) {
    const a = rnd() * TAU, vr = 0.4 + rnd();
    pool.add(x, y + 0.1, z, Math.cos(a) * vr, h * (1.2 + rnd()), Math.sin(a) * vr, 2.5, big ? 0.06 : 0.03, 0, 0.6, 0, y - 0.05);
  }
}

/* ───────────────────────────── the renderer ───────────────────────────── */

export class CetaceanRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'cetaceans';
    parent.add(this.group);
    this.world = null;
    this.dolphins = null;
    this.whales = new Map();
    this.pool = new SplashPool();
    this.seen = 0;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.stats = { dolphins: 0, whales: 0, particles: 0, ms: 0 };
    // the drops and the mist
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage);
    this.aKind = new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aSize', this.aSize);
    g.setAttribute('aAlpha', this.aAlpha);
    g.setAttribute('aKind', this.aKind);
    g.setDrawRange(0, 0);
    this.pmat = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false, uniforms: { uScale: { value: 600 }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.35, 0.4, 0.45) } } });
    this.points = new THREE.Points(g, this.pmat);
    cullDynamic(this.points, { pad: 3 }); // (the spouts' and splashes' sprites: the sphere round those alive)
    this.points.renderOrder = 3;
    this.group.add(this.points);
  }

  clear() {
    if (this.dolphins) {
      this.group.remove(this.dolphins);
      this.dolphins.geometry.dispose();
      this.dolphins.material.dispose();
      this.dolphins = null;
    }
    for (const W of this.whales.values()) {
      this.group.remove(W.root);
      W.root.traverse((o) => o.geometry?.dispose());
      W.mat.dispose();
    }
    this.whales.clear();
    this.pool.n = 0;
  }

  build(M) {
    this.clear();
    const nd = (M.pods ?? []).reduce((a, p) => a + p.n, 0);
    if (nd) {
      const g = dolphinGeometry(1);
      const flex = new THREE.InstancedBufferAttribute(new Float32Array(nd * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aFlex', flex);
      this.dolphins = new THREE.InstancedMesh(g, cetaceanMaterial('dolphin', true), nd);
      this.dolphins.count = 0;
      cullDynamic(this.dolphins, { pad: 1.5 }); // (placed every frame; the body's bend in the shader is a share of its length)
      this.dolphins.castShadow = true;
      this.flex = flex;
      this.group.add(this.dolphins);
    }
    if ((M.whales ?? []).length) {
      this.whaleGeo = { near: whaleGeometry(1), far: whaleGeometry(0.45), pec: [humpbackPec(1), humpbackPec(-1)], pecFar: [humpbackPec(1, 0.4), humpbackPec(-1, 0.4)] };
      for (const wh of M.whales) {
        const mat = cetaceanMaterial('whale', false);
        const root = new THREE.Group();
        const body = new THREE.Mesh(this.whaleGeo.near, mat);
        body.castShadow = true;
        root.add(body);
        // the pectorals on their pivots: low on its sides a quarter back
        const pecs = [1, -1].map((sd, i) => {
          const piv = new THREE.Group();
          piv.position.set(sd * 0.075, -0.055, 0.5 - 0.27);
          const m = new THREE.Mesh(this.whaleGeo.pec[i], mat);
          m.castShadow = true;
          piv.add(m);
          root.add(piv);
          return { piv, m, sd };
        });
        this.group.add(root);
        this.whales.set(wh, { root, body, pecs, mat });
      }
    }
  }

  /**
   * Each frame. world: its marine (sim/cetaceans.js) and its splash records; eye: the camera (the
   * world's frame); opts: { scale (the points' pixels per metre at 1 m), sun: { color, intensity },
   * amb (a Color), wind: [x, z] m/s }.
   */
  update(world, time, dt, eye, opts = {}) {
    const t0 = performance.now();
    const M = world?.marine;
    const has = !!(M && ((M.pods?.length ?? 0) || (M.whales?.length ?? 0)));
    if (world !== this.world || (has && !this.built) || (!has && this.built)) {
      this.world = world;
      this.built = has;
      if (has) this.build(M);
      else this.clear();
      this.seen = world?.splashSeq ?? 0;
    }
    if (!world) return;
    const ex = eye?.x ?? 0, ey = eye?.y ?? 0, ez = eye?.z ?? 0;
    const dist = (p) => Math.hypot(p[0] - ex, p[1] - ey, p[2] - ez);
    const m4 = this.m4, q = this.q, e = this.e, v = this.v, s = this.s;
    // the dolphins near the eye
    let n = 0;
    if (this.dolphins) {
      const F = this.flex.array;
      for (const pod of M.pods) {
        if (!pod.members || dist(pod.c) > DOLPHIN_DRAW + 10) continue;
        for (const d of pod.members) {
          e.set(d.pitch ?? 0, d.yaw ?? 0, d.roll ?? 0);
          q.setFromEuler(e);
          m4.compose(v.set(d.p[0], d.p[1], d.p[2]), q, s.set(d.len, d.len, d.len));
          this.dolphins.setMatrixAt(n, m4);
          F[n * 4] = d.ph ?? 0;
          F[n * 4 + 1] = d.amp ?? 1;
          F[n * 4 + 2] = Math.max(-0.6, Math.min(0.6, -(d.turnRate ?? 0) * 0.25));
          F[n * 4 + 3] = 0;
          n++;
        }
      }
      this.dolphins.count = n;
      this.dolphins.instanceMatrix.needsUpdate = true;
      this.flex.needsUpdate = true;
    }
    // the whales: the finer mesh near
    let nw = 0;
    for (const [wh, W] of this.whales) {
      const d = dist(wh.p);
      W.root.visible = d < 900;
      if (!W.root.visible) continue;
      nw++;
      const near = d < 120;
      if (W.near !== near) {
        W.near = near;
        W.body.geometry = near ? this.whaleGeo.near : this.whaleGeo.far;
        W.pecs.forEach((P, i) => (P.m.geometry = near ? this.whaleGeo.pec[i] : this.whaleGeo.pecFar[i]));
      }
      W.root.position.set(wh.p[0], wh.p[1], wh.p[2]);
      W.root.rotation.set(wh.pitch ?? 0, wh.yaw ?? 0, wh.roll ?? 0, 'YXZ');
      W.root.scale.setScalar(wh.len);
      W.mat.userData.U.uFlex.value.set(wh.ph ?? 0, wh.mode === 'air' ? 0.3 : 0.8, 0, wh.arch ?? 0);
      // the pecs: held out and down, swept back; a pec slap lifts the upper one up over the body
      for (const P of W.pecs) {
        const upper = Math.sign(wh.roll || 0) === -P.sd;
        const lift = upper ? (wh.pec ?? 0) : 0;
        const beat = 0.06 * Math.sin((wh.ph ?? 0) + (P.sd > 0 ? 0 : 0.5));
        P.piv.rotation.set(0, P.sd * 0.5, P.sd * (-0.55 + beat) + P.sd * lift * 2.1, 'YXZ');
      }
    }
    // the splashes and blows the simulation made since the last frame
    for (const f of world.splashFx ?? []) {
      if (f.id <= this.seen) continue;
      this.seen = f.id;
      if (dist(f.p) > 600) continue;
      if (f.kind === 'blow') spawnBlow(this.pool, f);
      else spawnCrown(this.pool, f);
    }
    // (on the world's clock: held when it is, faster when it runs faster)
    const simDt = Math.max(0, Math.min(0.1, (world.time ?? 0) - (this.lastT ?? world.time ?? 0)));
    this.lastT = world.time ?? 0;
    this.pool.step(simDt, opts.wind ?? [0, 0]);
    this.fillPoints(opts);
    this.setWater(world);
    this.stats = { dolphins: n, whales: nw, particles: this.pool.n, ms: performance.now() - t0 };
  }

  /** The pool into the points (alpha by age: drops fading late, mist thinning as it spreads). */
  fillPoints(opts) {
    const P = this.pool;
    const pa = this.aPos.array, sz = this.aSize.array, al = this.aAlpha.array, kd = this.aKind.array;
    for (let i = 0; i < P.n; i++) {
      pa[i * 3] = P.p[i * 3];
      pa[i * 3 + 1] = P.p[i * 3 + 1];
      pa[i * 3 + 2] = P.p[i * 3 + 2];
      sz[i] = P.size[i];
      const u = P.age[i] / P.life[i];
      al[i] = P.kind[i] === 0 ? 0.9 * (1 - u * u) : 0.32 * (1 - u) * Math.min(1, P.age[i] * 6);
      kd[i] = P.kind[i];
    }
    this.points.geometry.setDrawRange(0, P.n);
    for (const a of [this.aPos, this.aSize, this.aAlpha, this.aKind]) {
      a.needsUpdate = true;
      a.clearUpdateRanges?.();
      a.addUpdateRange?.(0, P.n * a.itemSize);
    }
    const U = this.pmat.uniforms;
    U.uScale.value = opts.scale ?? 600;
    if (opts.sun) U.uSunCol.value.copy(opts.sun.color ?? U.uSunCol.value).multiplyScalar(Math.min(1.2, 0.55 * (opts.sun.intensity ?? 1)));
    if (opts.amb) U.uAmb.value.copy(opts.amb);
  }

  /** The rings and the foam to the water's shaders (the newest eight of each). */
  setWater(w) {
    const now = w.time ?? 0;
    const R = w.splashRings ?? [], U = WATER_UNIFORMS.uWSplash.value, UW = WATER_UNIFORMS.uWSplashW.value;
    for (let k = 0; k < 8; k++) {
      const r = R[R.length - 1 - k];
      if (r && now - r.t < r.life) {
        U[k].set(r.p[0], r.p[2], Math.max(0, now - r.t), r.amp);
        UW[k].set(r.lam, r.c, r.life, 0);
      } else U[k].set(0, 0, 0, 0);
    }
    const F = w.splashFoam ?? [], UF = WATER_UNIFORMS.uWSplashFoam.value;
    for (let k = 0; k < 8; k++) {
      const f = F[F.length - 1 - k];
      const a = f ? (now - f.t0) / f.dur : 1;
      if (f && a < 1) UF[k].set(f.x, f.z, f.r0 + f.grow * (now - f.t0), f.s * (1 - a) * Math.min(1, (now - f.t0) * 5));
      else UF[k].set(0, 0, 0, 0);
    }
  }

  dispose() {
    this.clear();
    this.points.geometry.dispose();
    this.pmat.dispose();
    this.parent.remove(this.group);
  }
}
