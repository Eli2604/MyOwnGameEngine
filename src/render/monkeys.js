import { LIVE } from './quality.js';
import * as THREE from 'three';

/**
 * Monkeys drawn (sim/monkeys.js: w.monkeys): one skinned mesh for all of them (one draw for the
 * skin, its fur shells in the same draw), each monkey a copy of the body in the geometry bound to
 * its own 22 bones of one skeleton (CAP monkeys at most; the bones' matrices in a texture).
 *
 *  - The body (a procedural mesh in its bind pose, a quadruped standing): the torso lofted along
 *    the hips, the spine and the chest (a deep chest, a slimmer waist, the rump), the neck, the head
 *    (the skull, a brow ridge, the muzzle pushed forward, the ears, the eyes in their sockets), the
 *    arms (upper arm, forearm, a long-fingered hand), the legs (thigh, shin, a grasping foot) and
 *    the tail (four bones: a macaque's short stub, a capuchin's or a langur's long one). Every
 *    vertex weighted between the bone it belongs to and the next or the last near a joint.
 *  - The fur: the skin and two shells (aShell), strands where a hash of the surface is longer than
 *    the shell; the coat's colours per vertex (the back, the belly paler, the face bare: a
 *    macaque's pink, a capuchin's cream face and shoulders, a langur's black face in grey fur),
 *    darker at the roots, a sheen.
 *  - Its poses (poseMonkey, from the simulation's anim, phase, speed, look): walking and running
 *    on all fours (the diagonal pairs; a run a bound), climbing (hand over hand, the feet pushing),
 *    leaping (stretched out, arms forward), hanging (from the bough by the arms, swinging), sitting
 *    (upright on its haunches), eating (a hand to its mouth), grooming (one hand picking through
 *    the other's fur, the head bent), groomed (its head down), calling (the head up), alert
 *    (sitting up, looking), dead (on its side).
 *  - LOD: past SHELL_FAR m from the eye of the nearest monkey the shells are not drawn (the draw
 *    range cut to the skin); a monkey past HIDE_AT m is not posed (its bones folded to nothing).
 */
export const CAP = 16;
const NB = 22;
const SHELLS = 2;
const SHELL_FAR = 18;
const HIDE_AT = 120;
const TAU = Math.PI * 2;

/** The bones: [name, parent, rest offset from the parent (m, for a monkey of size 1)]. */
const BONES = [
  ['root', -1, [0, 0, 0]],
  ['hips', 0, [0, 0.36, -0.12]],
  ['spine', 1, [0, 0.015, 0.17]],
  ['chest', 2, [0, 0.01, 0.15]],
  ['neck', 3, [0, 0.05, 0.08]],
  ['head', 4, [0, 0.03, 0.06]],
  ['armL', 3, [0.085, -0.02, 0.02]],
  ['foreL', 6, [0, -0.16, 0]],
  ['handL', 7, [0, -0.15, 0]],
  ['armR', 3, [-0.085, -0.02, 0.02]],
  ['foreR', 9, [0, -0.16, 0]],
  ['handR', 10, [0, -0.15, 0]],
  ['thighL', 1, [0.065, -0.02, -0.02]],
  ['shinL', 12, [0, -0.16, 0.02]],
  ['footL', 13, [0, -0.17, -0.01]],
  ['thighR', 1, [-0.065, -0.02, -0.02]],
  ['shinR', 15, [0, -0.16, 0.02]],
  ['footR', 16, [0, -0.17, -0.01]],
  ['tail1', 1, [0, 0.03, -0.08]],
  ['tail2', 18, [0, 0, -0.1]],
  ['tail3', 19, [0, 0, -0.1]],
  ['tail4', 20, [0, 0, -0.1]],
];
const B = Object.fromEntries(BONES.map(([n], i) => [n, i]));

/** The coats: the back, the belly, the face (bare skin), the hands and feet, the shoulders' mantle (linear colours: a macaque's olive-brown, not the washed-out grey of sRGB values taken as linear). */
export const MONKEY_COATS = {
  macaque: { back: [0.3, 0.19, 0.09], belly: [0.5, 0.39, 0.25], face: [0.58, 0.17, 0.13], hands: [0.12, 0.08, 0.06], mantle: [0.36, 0.25, 0.13] },
  capuchin: { back: [0.13, 0.09, 0.065], belly: [0.2, 0.15, 0.1], face: [0.72, 0.58, 0.42], hands: [0.08, 0.06, 0.05], mantle: [0.7, 0.56, 0.38] },
  langur: { back: [0.6, 0.6, 0.58], belly: [0.82, 0.81, 0.78], face: [0.06, 0.05, 0.05], hands: [0.08, 0.07, 0.07], mantle: [0.72, 0.71, 0.68] },
};
const TAILS = { macaque: 0.35, capuchin: 1.0, langur: 1.25 };

/* ─────────────────────────── the body's mesh ─────────────────────────── */

/** The bones' rest positions (the bind pose, size 1) in the monkey's frame. */
function restPositions(tailK = 1) {
  const P = [];
  BONES.forEach(([n, par, o], i) => {
    const off = n.startsWith('tail') && n !== 'tail1' ? [o[0], o[1], o[2] * tailK * 1.5] : o;
    P.push(par < 0 ? off.slice() : [P[par][0] + off[0], P[par][1] + off[1], P[par][2] + off[2]]);
  });
  return P;
}

/**
 * One monkey's body (its bind pose): positions, normals, skin indices and weights, its colours,
 * which part each vertex is (aPart: 0 fur, 1 bare face, 2 hand). Bone indices are its own (0..21).
 */
function bodyParts(coat, tailK) {
  const P = restPositions(tailK);
  const pos = [], nor = [], si = [], sw = [], col = [], part = [], idx = [];
  const C = MONKEY_COATS[coat] ?? MONKEY_COATS.macaque;
  const tube = (bones, radius, nA, nU, colour, { flat = 1, cap = true, partK = 0 } = {}) => {
    // a tube through the bones' heads (bones: indices; radius(t) along it, t 0..1 over the whole)
    const pts = bones.map((b) => P[b]);
    const total = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]), 0) || 1;
    const base = pos.length / 3;
    let ring = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1];
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const L = Math.hypot(...d) || 1;
      const t0 = pts.slice(1, s + 1).reduce((q, p, i) => q + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]), 0) / total;
      const dir = d.map((v) => v / L);
      const side = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      // (a Catmull-Rom curve through the bones' heads, its rings square to it: round through each joint
      // instead of a crease where two straight stretches meet)
      const p0 = pts[Math.max(0, s - 1)], p3 = pts[Math.min(pts.length - 1, s + 2)];
      const cr = (f) => {
        const f2 = f * f, f3 = f2 * f;
        const w = [-0.5 * f3 + f2 - 0.5 * f, 1.5 * f3 - 2.5 * f2 + 1, -1.5 * f3 + 2 * f2 + 0.5 * f, 0.5 * f3 - 0.5 * f2];
        const v = [-1.5 * f2 + 2 * f - 0.5, 4.5 * f2 - 5 * f, -4.5 * f2 + 4 * f + 0.5, 1.5 * f2 - f];
        const c = [0, 1, 2].map((q) => w[0] * p0[q] + w[1] * a[q] + w[2] * b[q] + w[3] * p3[q]);
        let T = [0, 1, 2].map((q) => v[0] * p0[q] + v[1] * a[q] + v[2] * b[q] + v[3] * p3[q]);
        const tl = Math.hypot(...T) || 1;
        T = T.map((q) => q / tl);
        let ex = [T[1] * side[2] - T[2] * side[1], T[2] * side[0] - T[0] * side[2], T[0] * side[1] - T[1] * side[0]];
        const el = Math.hypot(...ex) || 1;
        ex = ex.map((q) => q / el);
        const ey = [T[1] * ex[2] - T[2] * ex[1], T[2] * ex[0] - T[0] * ex[2], T[0] * ex[1] - T[1] * ex[0]];
        return { c, ex, ey };
      };
      const steps = s === pts.length - 2 ? nU : nU - 1;
      for (let i = 0; i <= steps; i++) {
        // (each stretch from its own joint: the ring at the joint itself drawn once, by the stretch it starts)
        const f = i / nU;
        const t = t0 + (f * L) / total;
        const { c, ex, ey } = cr(f);
        const r = radius(t);
        // skinned: this bone, blended with the last near its start and the next near its end
        // (not blended into the root: it is where the monkey stands, not a bone of its body; the rump hung on it
        // stretched into a cone to the ground whenever the hips tipped up to sit)
        const bi = bones[s], up = s > 0 ? bones[s - 1] : BONES[bones[s]][1], prev = up > 0 ? up : -1, next = bones[s + 1];
        let w0 = 1, b1 = bi, w1 = 0;
        if (f < 0.25 && prev >= 0) (b1 = prev), (w1 = 0.5 * (1 - f / 0.25));
        else if (f > 0.75 && s + 1 < bones.length - 1) (b1 = next), (w1 = 0.5 * ((f - 0.75) / 0.25));
        w0 = 1 - w1;
        for (let j = 0; j <= nA; j++) {
          const ang = (j / nA) * TAU;
          const cx = Math.cos(ang), cy = Math.sin(ang);
          const n = [ex[0] * cx + ey[0] * cy * flat, ex[1] * cx + ey[1] * cy * flat, ex[2] * cx + ey[2] * cy * flat];
          pos.push(c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r);
          const nl = Math.hypot(...n) || 1;
          nor.push(n[0] / nl, n[1] / nl, n[2] / nl);
          si.push(bi, b1, 0, 0);
          sw.push(w0, w1, 0, 0);
          const cc = typeof colour === 'function' ? colour(t, n) : colour;
          col.push(...cc);
          part.push(partK);
        }
        ring++;
      }
    }
    for (let i = 0; i < ring - 1; i++)
      for (let j = 0; j < nA; j++) {
        const q = base + i * (nA + 1) + j;
        idx.push(q, q + nA + 1, q + 1, q + 1, q + nA + 1, q + nA + 2);
      }
    if (cap) {
      // (the ends closed: a vertex at each end's middle)
      for (const [ri, at, sg] of [[0, pts[0], -1], [ring - 1, pts[pts.length - 1], 1]]) {
        const c = pos.length / 3;
        pos.push(...at);
        const d = sg < 0 ? [pts[0][0] - pts[1][0], pts[0][1] - pts[1][1], pts[0][2] - pts[1][2]] : [pts.at(-1)[0] - pts.at(-2)[0], pts.at(-1)[1] - pts.at(-2)[1], pts.at(-1)[2] - pts.at(-2)[2]];
        const dl = Math.hypot(...d) || 1;
        nor.push(d[0] / dl, d[1] / dl, d[2] / dl);
        const b = sg < 0 ? bones[0] : bones[bones.length - 2];
        si.push(b, b, 0, 0);
        sw.push(1, 0, 0, 0);
        col.push(...(typeof colour === 'function' ? colour(sg < 0 ? 0 : 1, [0, 1, 0]) : colour));
        part.push(partK);
        for (let j = 0; j < nA; j++) {
          const q = base + ri * (nA + 1) + j;
          if (sg < 0) idx.push(c, q + 1, q);
          else idx.push(c, q, q + 1);
        }
      }
    }
  };
  /** A blob (ellipsoid) rigid on one bone: centre, radii, the colour by its normal. */
  const blob = (bone, c, R, colour, nA = 14, nU = 10, partK = 0, warp = null) => {
    const base = pos.length / 3;
    for (let i = 0; i <= nU; i++) {
      const th = (i / nU) * Math.PI;
      for (let j = 0; j <= nA; j++) {
        const ph = (j / nA) * TAU;
        let n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
        let p = [c[0] + n[0] * R[0], c[1] + n[1] * R[1], c[2] + n[2] * R[2]];
        if (warp) p = warp(p, n);
        pos.push(...p);
        const nn = [n[0] / R[0], n[1] / R[1], n[2] / R[2]];
        const nl = Math.hypot(...nn) || 1;
        nor.push(nn[0] / nl, nn[1] / nl, nn[2] / nl);
        si.push(bone, bone, 0, 0);
        sw.push(1, 0, 0, 0);
        col.push(...(typeof colour === 'function' ? colour(n, p) : colour));
        part.push(typeof partK === 'function' ? partK(n, p) : partK);
      }
    }
    for (let i = 0; i < nU; i++)
      for (let j = 0; j < nA; j++) {
        const q = base + i * (nA + 1) + j;
        idx.push(q, q + 1, q + nA + 1, q + 1, q + nA + 2, q + nA + 1);
      }
  };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // the torso: rump, waist, chest (deep), neck
  // (to the neck: the head blob covers the joint. Run on to the head, its last stretch hung on the neck
  // bone and poked out under the chin as a cone whenever the head turned)
  const torsoR = (t) => 0.085 + 0.025 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 0.02 * Math.exp(-(((t - 0.72) / 0.18) ** 2)) - 0.04 * Math.max(0, t - 0.85) / 0.15;
  tube([B.hips, B.spine, B.chest, B.neck], torsoR, 22, 8, (t, n) => {
    const belly = Math.max(0, -n[1]);
    const mantle = coat === 'capuchin' ? Math.max(0, (t - 0.55) / 0.3) * (1 - belly) : 0;
    return mix(mix(C.back, C.belly, belly * 0.85), C.mantle, Math.min(1, mantle));
  }, { flat: 0.95 });
  // the head: the skull, the muzzle, the brow, the ears, the eyes
  const H = P[B.head];
  blob(B.head, [H[0], H[1] + 0.035, H[2] + 0.015], [0.062, 0.062, 0.068], (n) => (n[2] > 0.55 && n[1] < 0.35 ? C.face : coat === 'capuchin' && n[1] > 0.4 && n[2] > 0.2 ? C.back : coat === 'capuchin' ? mix(C.mantle, C.back, Math.max(0, n[1])) : C.back), 16, 12, (n) => (n[2] > 0.55 && n[1] < 0.35 ? 1 : 0));
  // (the muzzle: a rounded snout, bare; a macaque's longer)
  const snout = coat === 'macaque' ? 1.15 : 0.9;
  // (half sunk into the face: the muzzle a rounded prominence, the mouth's line under it, not a ball stuck on)
  blob(B.head, [H[0], H[1] + 0.008, H[2] + 0.052 * snout], [0.031, 0.025, 0.03 * snout], C.face, 14, 10, 1);
  // (the brow ridge over the eyes)
  blob(B.head, [H[0], H[1] + 0.055, H[2] + 0.06], [0.05, 0.012, 0.018], mix(C.face, C.back, 0.4), 10, 6, 1);
  for (const sg of [-1, 1]) {
    // the eyes: dark, deep in the face
    blob(B.head, [H[0] + sg * 0.022, H[1] + 0.038, H[2] + 0.066], [0.011, 0.011, 0.008], [0.04, 0.025, 0.015], 8, 6, 3);
    // the ears: flat, rounded, out at the sides
    blob(B.head, [H[0] + sg * 0.064, H[1] + 0.035, H[2] - 0.005], [0.008, 0.022, 0.018], C.face.map((v) => v * 0.8), 10, 6, 1);
  }
  // the arms, the hands; the legs, the feet
  for (const s of ['L', 'R']) {
    tube([B['arm' + s], B['fore' + s], B['hand' + s]], (t) => 0.034 - 0.012 * t, 13, 6, (t) => mix(coat === 'capuchin' && t < 0.3 ? C.mantle : C.back, C.hands, Math.max(0, (t - 0.7) / 0.3)), { cap: false });
    const h = P[B['hand' + s]];
    blob(B['hand' + s], [h[0], h[1] - 0.04, h[2] + 0.01], [0.022, 0.05, 0.014], C.hands, 10, 8, 2);
    tube([B['thigh' + s], B['shin' + s], B['foot' + s]], (t) => 0.045 - 0.018 * t, 13, 6, (t) => mix(C.back, C.hands, Math.max(0, (t - 0.75) / 0.25)), { cap: false });
    const f = P[B['foot' + s]];
    blob(B['foot' + s], [f[0], f[1] - 0.012, f[2] + 0.04], [0.024, 0.014, 0.065], C.hands, 10, 8, 2);
  }
  // the tail
  tube([B.hips, B.tail1, B.tail2, B.tail3, B.tail4], (t) => 0.03 * (1 - 0.75 * t) + 0.004, 10, 5, (t) => mix(C.back, C.back.map((v) => v * 0.8), t));
  return { pos, nor, si, sw, col, part, idx };
}

/** CAP copies (coats per copy), bone indices offset by i × NB, the skin then the shells (aShell). */
function troopGeometry(coats) {
  const parts = coats.map(([coat, tail]) => bodyParts(coat, tail));
  const nv = parts.reduce((s, p) => s + p.pos.length / 3, 0);
  const layers = SHELLS + 1;
  const pos = new Float32Array(nv * 3 * layers), nor = new Float32Array(nv * 3 * layers), si = new Uint16Array(nv * 4 * layers), sw = new Float32Array(nv * 4 * layers), col = new Float32Array(nv * 3 * layers), part = new Float32Array(nv * layers), shell = new Float32Array(nv * layers);
  const idx = [];
  let skinCount = 0;
  for (let L = 0; L < layers; L++) {
    let v0 = 0;
    parts.forEach((p, i) => {
      const n = p.pos.length / 3;
      const o = L * nv + v0;
      pos.set(p.pos, o * 3);
      nor.set(p.nor, o * 3);
      si.set(p.si.map((b) => b + i * NB), o * 4);
      sw.set(p.sw, o * 4);
      col.set(p.col, o * 3);
      part.set(p.part, o);
      shell.fill(L / SHELLS, o, o + n);
      // (the eyes and the bare face get no shells)
      for (const q of p.idx) idx.push(q + o);
      v0 += n;
    });
    if (L === 0) skinCount = idx.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
  g.setAttribute('aShell', new THREE.BufferAttribute(shell, 1));
  g.setIndex(idx);
  g.userData.skinCount = skinCount;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

function furMaterial() {
  const U = { uFur: { value: 0.016 } };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, sheen: 0.22, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.28, 0.22, 0.16) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nattribute float aPart;\nuniform float uFur;\nvarying float vShell;\nvarying float vPart;\nvarying vec3 vMP;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vShell = aShell;
vPart = aPart;
vMP = position;
// (the bare face, the eyes, the palms: no fur over them)
if (aPart < 0.5) transformed += normal * aShell * uFur;
else if (aShell > 0.0) transformed = vec3(0.0);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vShell;
varying float vPart;
varying vec3 vMP;
float mh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  if (vPart < 0.5) {
    vec3 q = floor(vMP * 520.0);
    float strand = mh(q);
    // (strands finer than a pixel: their hash a speckle; there the outer shell goes and the shades even out)
    float fine = smoothstep(0.35, 1.1, length(fwidth(vMP * 520.0)));
    if (vShell > 0.01 && (strand < vShell * 0.85 + 0.1 || vShell > 1.05 - fine)) discard;
    diffuseColor.rgb *= mix(0.7 + 0.4 * mh(q + 2.1), 0.9, fine) * (0.6 + 0.4 * mix(vShell, 0.6, fine) + 0.12);
  } else if (vPart > 2.5) {
    diffuseColor.rgb = vec3(0.03, 0.02, 0.015);
  } else {
    // bare skin: a little mottled
    diffuseColor.rgb *= 0.9 + 0.15 * mh(floor(vMP * 300.0));
  }
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if (vPart > 2.5) roughnessFactor = 0.08;
else if (vPart > 0.5) roughnessFactor = 0.55;`);
  };
  m.customProgramCacheKey = () => 'monkey-fur-v1';
  m.userData.U = U;
  return m;
}

/* ─────────────────────────── poses ─────────────────────────── */

const _e = new THREE.Euler();
/** A bone's rotation (x pitch, y yaw, z roll), set. */
function rot(b, x = 0, y = 0, z = 0) {
  b.rotation.set(x, y, z, 'XYZ');
}

/**
 * Pose one monkey's bones (bones: its 22, root first) from the simulation's state: its place and
 * heading, its gait by its anim and phase, its look. Exported for the tests.
 */
export function poseMonkey(bones, m, t, rest) {
  const [root, hips, spine, chest, neck, head, armL, foreL, handL, armR, foreR, handR, thighL, shinL, footL, thighR, shinR, footR, t1, t2, t3, t4] = bones;
  const s = m.size ?? 1;
  for (let i = 1; i < bones.length; i++) {
    const o = rest[i];
    bones[i].position.set(o[0], o[1], o[2]);
    bones[i].rotation.set(0, 0, 0);
  }
  root.position.set(m.p[0], m.p[1], m.p[2]);
  root.rotation.set(m.dead ? 0 : (m.pitch ?? 0), m.yaw ?? 0, m.dead ? Math.PI / 2 : (m.roll ?? 0), 'YXZ');
  root.scale.setScalar(s);
  const ph = (m.phase ?? 0) * TAU;
  const anim = m.dead ? 'dead' : m.anim ?? 'sit';
  const tailWave = (a, f = 1.3) => {
    rot(t1, 0.5 + 0.15 * Math.sin(t * f), 0.2 * Math.sin(t * f * 0.7), 0);
    rot(t2, 0.25 + a * Math.sin(t * f + 1), 0.25 * Math.sin(t * f * 0.7 + 0.8), 0);
    rot(t3, 0.2 + a * Math.sin(t * f + 2), 0.3 * Math.sin(t * f * 0.7 + 1.6), 0);
    rot(t4, 0.15 + a * Math.sin(t * f + 3), 0.3 * Math.sin(t * f * 0.7 + 2.4), 0);
  };
  // (the head turned to what it looks at, within its neck's reach)
  const lookAt = () => {
    if (!m.look) return;
    const want = Math.atan2(m.look[0] - m.p[0], m.look[2] - m.p[2]) - (m.yaw ?? 0);
    const a = Math.atan2(Math.sin(want), Math.cos(want));
    neck.rotation.y += Math.max(-0.7, Math.min(0.7, a * 0.5));
    head.rotation.y += Math.max(-0.8, Math.min(0.8, a * 0.5));
  };
  const sit = (lean = 0) => {
    // upright on its haunches: the hips low and back, the spine up, the thighs forward, the shins folded
    hips.position.set(0, 0.11, -0.05);
    rot(hips, -1.15 + lean, 0, 0);
    rot(spine, -0.12, 0, 0);
    rot(chest, -0.05, 0, 0);
    rot(neck, 0.85, 0, 0);
    rot(head, 0.25, 0, 0);
    rot(thighL, -1.1 - lean, 0, -0.35);
    rot(thighR, -1.1 - lean, 0, 0.35);
    rot(shinL, 2.4, 0, 0);
    rot(shinR, 2.4, 0, 0);
    rot(footL, -1.2, 0, 0);
    rot(footR, -1.2, 0, 0);
    rot(armL, 1.0, 0, -0.15);
    rot(armR, 1.0, 0, 0.15);
    rot(foreL, -0.6, 0, 0);
    rot(foreR, -0.6, 0, 0);
    rot(t1, 1.2, 0, 0);
    rot(t2, 0.3, 0.2, 0);
    rot(t3, 0.2, 0.3, 0);
    rot(t4, 0.1, 0.3, 0);
  };
  switch (anim) {
    case 'walk':
    case 'run': {
      // on all fours: the diagonal pairs (a walk), the fore and hind pairs together (a run, a bound)
      const run = anim === 'run';
      const A = run ? 0.75 : 0.5;
      const fL = Math.sin(ph), fR = Math.sin(ph + Math.PI), hL = Math.sin(ph + (run ? 0.6 : Math.PI)), hR = Math.sin(ph + (run ? 0.6 + 0.3 : 0));
      rot(armL, fL * A, 0, 0);
      rot(armR, (run ? Math.sin(ph + 0.3) : fR) * A, 0, 0);
      rot(foreL, Math.max(0, -fL) * 0.6, 0, 0);
      rot(foreR, Math.max(0, -(run ? Math.sin(ph + 0.3) : fR)) * 0.6, 0, 0);
      rot(handL, -0.4, 0, 0);
      rot(handR, -0.4, 0, 0);
      rot(thighL, -hL * A - 0.1, 0, 0);
      rot(thighR, -hR * A - 0.1, 0, 0);
      rot(shinL, 0.4 + Math.max(0, hL) * 0.7, 0, 0);
      rot(shinR, 0.4 + Math.max(0, hR) * 0.7, 0, 0);
      rot(footL, -0.4, 0, 0);
      rot(footR, -0.4, 0, 0);
      rot(spine, run ? 0.18 * Math.sin(ph * 2) : 0.03 * Math.sin(ph * 2), 0, 0);
      hips.position.y += run ? 0.03 * Math.sin(ph * 2) : 0.012 * Math.abs(Math.sin(ph));
      rot(neck, -0.25, 0, 0);
      rot(head, 0.3, 0, 0);
      tailWave(0.15);
      lookAt();
      break;
    }
    case 'climb': {
      // (the root is pitched upright by the simulation: here hand over hand, the feet pushing)
      const a = Math.sin(ph), b = Math.sin(ph + Math.PI);
      rot(armL, -1.0 + a * 0.7, 0, -0.35);
      rot(armR, -1.0 + b * 0.7, 0, 0.35);
      rot(foreL, -0.6 - Math.max(0, a) * 0.5, 0, 0);
      rot(foreR, -0.6 - Math.max(0, b) * 0.5, 0, 0);
      rot(thighL, -0.9 + b * 0.6, 0, -0.5);
      rot(thighR, -0.9 + a * 0.6, 0, 0.5);
      rot(shinL, 1.2 + Math.max(0, -b) * 0.6, 0, 0);
      rot(shinR, 1.2 + Math.max(0, -a) * 0.6, 0, 0);
      rot(footL, -0.8, 0, 0);
      rot(footR, -0.8, 0, 0);
      rot(neck, -0.6, 0, 0);
      rot(head, -0.2, 0, 0);
      rot(t1, 0.9, 0, 0);
      rot(t2, 0.2, 0, 0);
      break;
    }
    case 'leap': {
      // stretched out: the arms reaching forward, the legs trailing
      rot(armL, -1.7, 0, -0.25);
      rot(armR, -1.7, 0, 0.25);
      rot(foreL, -0.2, 0, 0);
      rot(foreR, -0.2, 0, 0);
      rot(thighL, 1.2, 0, -0.2);
      rot(thighR, 1.2, 0, 0.2);
      rot(shinL, 0.3, 0, 0);
      rot(shinR, 0.3, 0, 0);
      rot(neck, -0.3, 0, 0);
      rot(head, 0.2, 0, 0);
      rot(t1, -0.1, 0, 0);
      rot(t2, -0.05, 0, 0);
      break;
    }
    case 'hang': {
      // hanging by its arms from the bough (the root under it, upright), swinging; the legs drawn up
      root.rotation.set(-Math.PI / 2 + (m.pitch ?? 0), m.yaw ?? 0, 0, 'YXZ');
      rot(armL, -2.9, 0, -0.25);
      rot(armR, -2.9, 0, 0.25);
      rot(foreL, -0.1, 0, 0);
      rot(foreR, -0.1, 0, 0);
      rot(thighL, -0.9, 0, -0.3);
      rot(thighR, -0.9, 0, 0.3);
      rot(shinL, 1.3, 0, 0);
      rot(shinR, 1.3, 0, 0);
      rot(neck, 0.6, 0, 0);
      tailWave(0.3, 2);
      break;
    }
    case 'eat': {
      sit();
      // a hand to its mouth and down again (a fruit in it), chewing
      const k = 0.5 + 0.5 * Math.sin(t * 2.2 + (m.seed ?? 0) * 6);
      rot(armR, 0.2 - 1.2 * k, 0.3 * k, 0.4 * k);
      rot(foreR, -1.8 * k - 0.4, 0, 0);
      rot(head, 0.35 + 0.05 * Math.sin(t * 9), 0, 0);
      lookAt();
      break;
    }
    case 'groom': {
      sit(0.25);
      // picking through the other's fur: a hand out, the fingers working, the head bent to it
      const k = Math.sin(t * 3.1 + (m.seed ?? 0) * 5);
      rot(armL, -0.4 + 0.15 * k, 0, -0.3);
      rot(foreL, -0.7 + 0.2 * Math.sin(t * 7), 0, 0);
      rot(armR, -0.2 - 0.15 * k, 0, 0.3);
      rot(foreR, -0.8 + 0.2 * Math.sin(t * 6 + 1), 0, 0);
      rot(neck, 1.05, 0, 0);
      rot(head, 0.5, 0, 0);
      break;
    }
    case 'groomed': {
      sit(0.3);
      rot(neck, 1.2, 0, 0);
      rot(head, 0.6, 0, 0);
      break;
    }
    case 'call': {
      sit();
      rot(neck, 0.35, 0, 0);
      rot(head, -0.35 - 0.1 * Math.sin(t * 12), 0, 0);
      break;
    }
    case 'dead': {
      rot(armL, 0.6, 0, -0.4);
      rot(armR, 0.9, 0, 0.3);
      rot(thighL, -0.5, 0, -0.2);
      rot(thighR, -0.2, 0, 0.3);
      rot(shinL, 0.8, 0, 0);
      rot(t1, 0.1, 0.4, 0);
      break;
    }
    default: {
      // sitting, alert: upright, looking round (a little head movement of its own)
      sit(anim === 'alert' ? -0.15 : 0);
      head.rotation.y += 0.4 * Math.sin(t * 0.37 + (m.seed ?? 0) * 9) * (anim === 'alert' ? 0.3 : 1);
      lookAt();
      tailWave(0.05, 0.6);
      rot(t1, 1.2, 0, 0);
    }
  }
}

/* ─────────────────────────── the renderer ─────────────────────────── */

export class MonkeyRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'monkeys';
    parent.add(this.group);
    this.mesh = null;
    this.slots = new Map();
    this.world = null;
    this.stats = { monkeys: 0, drawn: 0, calls: 0, triangles: 0, ms: 0 };
  }

  build(world) {
    this.dispose(true);
    const list = world.monkeys ?? [];
    // (each slot's coat: the troops' kinds, in turn)
    const coats = [];
    this.n = Math.min(CAP, list.length);
    for (let i = 0; i < this.n; i++) {
      const m = list[i];
      const sp = m?.species ?? 'macaque';
      coats.push([MONKEY_COATS[m?.coat] ? m.coat : sp, TAILS[sp] ?? 0.6]);
    }
    const geo = troopGeometry(coats);
    this.rest = coats.map(([, tail]) => {
      const P = restPositions(tail);
      return BONES.map(([, par], i) => (par < 0 ? P[i] : [P[i][0] - P[par][0], P[i][1] - P[par][1], P[i][2] - P[par][2]]));
    });
    const bones = [];
    this.roots = [];
    for (let i = 0; i < this.n; i++) {
      const R = this.rest[i];
      const bs = BONES.map(([n]) => {
        const b = new THREE.Bone();
        b.name = `${n}${i}`;
        return b;
      });
      BONES.forEach(([, par], j) => {
        bs[j].position.set(...R[j]);
        if (par >= 0) bs[par].add(bs[j]);
      });
      this.roots.push(bs);
      bones.push(...bs);
    }
    this.mesh = new THREE.SkinnedMesh(geo, furMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    for (const bs of this.roots) this.mesh.add(bs[0]);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(bones));
    this.group.add(this.mesh);
    this.coats = coats;
    this.skinCount = geo.userData.skinCount;
    this.fullCount = geo.index.count;
  }

  /** eye: the camera's position in the world's frame. */
  update(world, time, dt, eye) {
    if (world !== this.world) {
      this.world = world;
      this.slots.clear();
      this.dispose(true);
    }
    const list = world?.monkeys ?? [];
    if (!list.length) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (!this.mesh || this.n !== Math.min(CAP, list.length)) this.build(world);
    this.mesh.visible = true;
    let near = Infinity, drawn = 0;
    for (let i = 0; i < this.n; i++) {
      const m = list[i];
      const bs = this.roots[i];
      const d = m && eye ? Math.hypot(eye.x - m.p[0], eye.y - m.p[1], eye.z - m.p[2]) : 0;
      if (!m || m.hidden || d > HIDE_AT) {
        // (no monkey in this slot: folded to nothing)
        bs[0].scale.setScalar(1e-5);
        bs[0].position.set(0, -1e3, 0);
        continue;
      }
      near = Math.min(near, d);
      poseMonkey(bs, m, time, this.rest[i]);
      drawn++;
    }
    // (the fur's shells only when one of them is near)
    this.mesh.geometry.setDrawRange(0, near < SHELL_FAR * LIVE.creatureLod ? this.fullCount : this.skinCount);
    const st = this.stats;
    st.monkeys = list.length;
    st.drawn = drawn;
    st.calls = 1;
    st.triangles = (near < SHELL_FAR * LIVE.creatureLod ? this.fullCount : this.skinCount) / 3;
    st.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    void dt;
  }

  dispose(keepGroup = false) {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh.skeleton?.dispose();
      this.mesh = null;
    }
    if (!keepGroup) this.parent.remove(this.group);
  }
}
