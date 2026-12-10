import * as THREE from 'three';
import { SPECIES, COATS } from '../models/animal.js';
import { gaitOf } from '../sim/animals.js';
import { CREATURE_WX, COAT_WX_DECL, coatWeather } from './furShade.js';
import { patchShader } from './shaderPatch.js';
import { cullSkinned } from './culling.js';

/**
 * The hoofed animals and the fox drawn (PLAN3 Z: red deer, wild boar, horses, cattle, sheep, the
 * red fox; models/animal.js, sim/herds.js): each one skin over a skeleton, not a body of parts.
 *
 *  - The body: a surface lofted through cross-sections (each its width, its depth over and under
 *    its line, its squareness) from the buttock along the back to the withers and up the neck, so
 *    the croup, the barrel, the girth, the withers and the crest are one surface; the head another
 *    (poll, jowls, the face, the muzzle) at its angle; each leg a tube down through its stations
 *    (the forearm's and the gaskin's muscle, the knee, the hock's point, the slim cannon, the
 *    fetlock, the pastern) into its hoof; the tail; the ears cupped. Each vertex weighted to its
 *    bones (to two near a joint, the top of a leg to the body), so it bends as skin does.
 *  - Its coat: colours laid on by where on the body (a deer's pale rump patch and belly, a horse's
 *    black points, a Hereford's white face, a fox's white bib and black stockings, a sheep's face),
 *    a Holstein's patches and a dapple grey's dapples in the shader; fur as shells (the surface
 *    drawn again a little further out, its strands where a noise is long enough: short and sleek on
 *    a horse, bristly on a boar, curly clumps of wool on a sheep, long streaks in a mane and a tail).
 *  - Its plain parts in one more draw: hooves (cloven or whole), eyes, noses, a stag's antlers, a
 *    cow's horns, a ram's curled ones, a boar's tusks, a horse's saddle and bridle and reins.
 *  - Two draws a creature (its fur's shells instanced); its geometry built once for each species,
 *    coat and sex, shared by every one of them (each its own skeleton); far off fewer shells, no
 *    shadow.
 *  - Its gaits (sim/animals.js gaitOf): a walk (four beats, lateral sequence), a trot (diagonal
 *    pairs), a canter (three beats, rocking), a gallop (rotary, the spine flexing on a deer, a fox, a
 *    boar; a moment of suspension); the fore leg's knee and the hind's hock folding as it swings.
 *    Its acts: grazing (head down, chewing, a step at a time), rooting (a boar's snout working the
 *    ground), looking up and alert (head high, ears forward, a deer's tail up), lying with its legs
 *    folded under (chewing the cud), a horse dozing on three legs, a stag's bellow, a boar's charge
 *    (head low) and its tusks, a fox stalking low, its mousing jump, sitting, curled up, eating.
 */
const TAU = Math.PI * 2;
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const hash3 = (x, y, z) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), v), L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

/* ─────────────────────────────── the bodies ─────────────────────────────── */

/**
 * Each body in units of its shoulder height (the withers 1). torso: [z, y, half width, over, under,
 * squareness] from the buttock forward and up the neck to under the poll; anchors: the bones along
 * it (key indices); poll, pitch (the head's angle below level); head: [along, up, half width,
 * over, under, squareness] from behind the poll to the nose; legs: x (top, foot), stations [z, y,
 * front, back, side], joints (shoulder or hip, elbow or stifle, knee or hock, fetlock); tail: its
 * line and radii.
 */
const BODIES = {
  horse: {
    torso: [
      [-0.6, 0.81, 0.07, 0.07, 0.07, 2.2],
      [-0.56, 0.79, 0.16, 0.17, 0.18, 2.3],
      [-0.45, 0.77, 0.225, 0.22, 0.23, 2.4],
      [-0.29, 0.75, 0.235, 0.24, 0.245, 2.5],
      [-0.11, 0.725, 0.232, 0.225, 0.235, 2.5],
      [0.07, 0.735, 0.232, 0.225, 0.235, 2.5],
      [0.24, 0.765, 0.215, 0.245, 0.25, 2.4],
      [0.39, 0.79, 0.185, 0.215, 0.24, 2.3],
      [0.52, 0.87, 0.16, 0.17, 0.25, 2.2],
      [0.63, 0.99, 0.135, 0.14, 0.2, 2.2],
      [0.73, 1.1, 0.11, 0.115, 0.155, 2.2],
      [0.81, 1.2, 0.09, 0.09, 0.12, 2.2],
      [0.86, 1.27, 0.077, 0.07, 0.095, 2.2],
    ],
    anchors: { hips: 2.2, body: 4.5, chest: 6.4, neck: 8, neck2: 10 },
    poll: [0.9, 1.32],
    pitch: 1.0,
    head: [
      [-0.03, -0.02, 0.05, 0.04, 0.05, 2.2],
      [0.02, -0.03, 0.085, 0.06, 0.095, 2.4],
      [0.09, -0.05, 0.1, 0.062, 0.13, 2.6],
      [0.16, -0.035, 0.085, 0.058, 0.09, 2.6],
      [0.25, -0.02, 0.066, 0.05, 0.066, 2.6],
      [0.33, -0.02, 0.058, 0.047, 0.058, 2.5],
      [0.39, -0.025, 0.064, 0.048, 0.064, 2.3],
      [0.43, -0.03, 0.052, 0.038, 0.05, 2.2],
    ],
    jaw: 0.2,
    eye: [0.13, 1.1, 0.016],
    ear: { at: [0.0, 0.05, 0.042], len: 0.11, wid: 0.045, cup: 0.02, rot: [-0.85, 0, 0.25] },
    nose: 'nostrils',
    fore: { x: [0.1, 0.095], st: [[0.45, 0.8, 0.1, 0.11, 0.07], [0.46, 0.68, 0.115, 0.1, 0.08], [0.43, 0.55, 0.085, 0.085, 0.075], [0.43, 0.46, 0.07, 0.058, 0.06], [0.43, 0.36, 0.05, 0.04, 0.045], [0.43, 0.3, 0.046, 0.04, 0.048], [0.43, 0.24, 0.033, 0.038, 0.032], [0.43, 0.14, 0.032, 0.039, 0.03], [0.43, 0.09, 0.04, 0.05, 0.036], [0.44, 0.06, 0.035, 0.035, 0.033], [0.455, 0.035, 0.038, 0.032, 0.036]], j: [[0.46, 0.72], [0.42, 0.52], [0.43, 0.29], [0.43, 0.085]] },
    hind: { x: [0.12, 0.1], st: [[-0.4, 0.86, 0.13, 0.15, 0.085], [-0.38, 0.72, 0.17, 0.17, 0.095], [-0.37, 0.6, 0.16, 0.15, 0.09], [-0.42, 0.5, 0.09, 0.125, 0.08], [-0.46, 0.4, 0.056, 0.085, 0.055], [-0.475, 0.33, 0.05, 0.068, 0.052], [-0.47, 0.26, 0.035, 0.043, 0.032], [-0.465, 0.15, 0.033, 0.039, 0.03], [-0.46, 0.09, 0.04, 0.05, 0.036], [-0.45, 0.06, 0.035, 0.035, 0.033], [-0.44, 0.035, 0.038, 0.032, 0.036]], j: [[-0.4, 0.82], [-0.32, 0.58], [-0.48, 0.32], [-0.46, 0.085]] },
    tail: { pts: [[-0.57, 0.9], [-0.64, 0.8], [-0.67, 0.65], [-0.68, 0.5], [-0.68, 0.33]], r: [0.045, 0.06, 0.07, 0.06, 0.025], hair: 0.055 },
    hoof: { cloven: false, r: 0.044, h: 0.06 },
    shells: 4, density: 1600, rough: 0.56, fur: 0.003, sheen: 0.55, bump: 1.2,
  },
  deer: {
    torso: [
      [-0.5, 0.8, 0.055, 0.055, 0.055, 2.2],
      [-0.46, 0.8, 0.13, 0.15, 0.17, 2.3],
      [-0.36, 0.8, 0.158, 0.165, 0.205, 2.4],
      [-0.2, 0.785, 0.16, 0.165, 0.225, 2.4],
      [-0.02, 0.78, 0.165, 0.17, 0.23, 2.4],
      [0.15, 0.8, 0.155, 0.19, 0.22, 2.3],
      [0.28, 0.82, 0.13, 0.17, 0.19, 2.2],
      [0.38, 0.92, 0.1, 0.11, 0.15, 2.2],
      [0.46, 1.08, 0.075, 0.08, 0.105, 2.2],
      [0.53, 1.23, 0.062, 0.062, 0.078, 2.2],
      [0.58, 1.35, 0.056, 0.05, 0.062, 2.2],
    ],
    anchors: { hips: 2, body: 3.8, chest: 5.4, neck: 6.5, neck2: 8.4 },
    poll: [0.61, 1.41],
    pitch: 0.62,
    head: [
      [-0.03, -0.01, 0.045, 0.04, 0.045, 2.2],
      [0.02, -0.02, 0.064, 0.054, 0.064, 2.4],
      [0.08, -0.03, 0.068, 0.054, 0.076, 2.5],
      [0.14, -0.03, 0.054, 0.045, 0.058, 2.5],
      [0.22, -0.025, 0.04, 0.035, 0.044, 2.4],
      [0.28, -0.025, 0.033, 0.03, 0.035, 2.3],
      [0.32, -0.03, 0.026, 0.024, 0.028, 2.2],
    ],
    jaw: 0.15,
    eye: [0.1, 1.2, 0.016],
    ear: { at: [0.02, 0.04, 0.045], len: 0.16, wid: 0.07, cup: 0.025, rot: [-0.55, 0, 0.75] },
    nose: 'pad',
    fore: { x: [0.075, 0.07], st: [[0.3, 0.78, 0.07, 0.08, 0.05], [0.31, 0.66, 0.075, 0.07, 0.055], [0.28, 0.55, 0.055, 0.055, 0.05], [0.28, 0.46, 0.045, 0.035, 0.04], [0.28, 0.36, 0.03, 0.025, 0.028], [0.28, 0.3, 0.031, 0.028, 0.031], [0.28, 0.22, 0.019, 0.023, 0.019], [0.28, 0.12, 0.019, 0.023, 0.018], [0.28, 0.08, 0.027, 0.031, 0.025], [0.29, 0.05, 0.022, 0.022, 0.021], [0.3, 0.03, 0.024, 0.02, 0.024]], j: [[0.3, 0.72], [0.27, 0.53], [0.28, 0.29], [0.28, 0.08]] },
    hind: { x: [0.085, 0.072], st: [[-0.33, 0.86, 0.09, 0.1, 0.06], [-0.31, 0.72, 0.12, 0.12, 0.065], [-0.3, 0.61, 0.1, 0.1, 0.06], [-0.34, 0.51, 0.055, 0.08, 0.05], [-0.38, 0.41, 0.035, 0.05, 0.034], [-0.4, 0.34, 0.032, 0.046, 0.032], [-0.395, 0.26, 0.02, 0.025, 0.019], [-0.39, 0.13, 0.02, 0.024, 0.019], [-0.385, 0.08, 0.026, 0.03, 0.024], [-0.375, 0.05, 0.022, 0.022, 0.021], [-0.365, 0.03, 0.024, 0.02, 0.024]], j: [[-0.33, 0.82], [-0.26, 0.6], [-0.4, 0.33], [-0.385, 0.08]] },
    tail: { pts: [[-0.49, 0.89], [-0.53, 0.84], [-0.56, 0.78], [-0.575, 0.73]], r: [0.035, 0.035, 0.03, 0.012], hair: 0.012 },
    hoof: { cloven: true, r: 0.028, h: 0.04 },
    shells: 5, density: 1300, rough: 0.75, fur: 0.0045,
  },
  cattle: {
    torso: [
      [-0.66, 0.86, 0.07, 0.06, 0.07, 2.4],
      [-0.62, 0.84, 0.17, 0.15, 0.2, 2.8],
      [-0.5, 0.81, 0.23, 0.19, 0.27, 3.0],
      [-0.3, 0.76, 0.27, 0.23, 0.33, 3.0],
      [-0.05, 0.75, 0.29, 0.24, 0.33, 3.0],
      [0.2, 0.77, 0.26, 0.24, 0.28, 2.8],
      [0.38, 0.78, 0.21, 0.22, 0.25, 2.6],
      [0.52, 0.8, 0.15, 0.17, 0.25, 2.4],
      [0.62, 0.84, 0.12, 0.13, 0.2, 2.3],
      [0.7, 0.88, 0.1, 0.1, 0.14, 2.3],
    ],
    anchors: { hips: 2.2, body: 4, chest: 5.4, neck: 6.5, neck2: 8.2 },
    poll: [0.75, 0.93],
    pitch: 1.05,
    head: [
      [-0.03, -0.01, 0.07, 0.05, 0.06, 2.4],
      [0.02, -0.02, 0.105, 0.06, 0.09, 2.8],
      [0.1, -0.03, 0.098, 0.06, 0.098, 2.8],
      [0.18, -0.02, 0.08, 0.05, 0.075, 2.8],
      [0.28, -0.02, 0.07, 0.045, 0.06, 2.7],
      [0.36, -0.02, 0.075, 0.045, 0.06, 2.6],
      [0.41, -0.025, 0.068, 0.04, 0.05, 2.5],
    ],
    jaw: 0.2,
    eye: [0.11, 1.25, 0.017],
    ear: { at: [0.05, 0.015, 0.095], len: 0.12, wid: 0.06, cup: 0.02, rot: [-0.6, 0, 1.45] },
    nose: 'wet',
    fore: { x: [0.13, 0.12], st: [[0.37, 0.66, 0.08, 0.1, 0.075], [0.37, 0.55, 0.08, 0.085, 0.075], [0.36, 0.46, 0.07, 0.07, 0.065], [0.37, 0.36, 0.05, 0.045, 0.05], [0.37, 0.27, 0.045, 0.04, 0.045], [0.37, 0.19, 0.036, 0.036, 0.035], [0.37, 0.11, 0.035, 0.035, 0.034], [0.37, 0.07, 0.04, 0.045, 0.04], [0.375, 0.04, 0.04, 0.035, 0.04]], j: [[0.38, 0.6], [0.36, 0.47], [0.37, 0.26], [0.37, 0.07]] },
    hind: { x: [0.14, 0.12], st: [[-0.45, 0.8, 0.14, 0.16, 0.085], [-0.43, 0.66, 0.15, 0.16, 0.085], [-0.42, 0.56, 0.12, 0.12, 0.075], [-0.46, 0.46, 0.07, 0.09, 0.06], [-0.5, 0.37, 0.05, 0.065, 0.048], [-0.52, 0.3, 0.045, 0.06, 0.045], [-0.51, 0.21, 0.036, 0.04, 0.034], [-0.505, 0.12, 0.035, 0.038, 0.033], [-0.5, 0.07, 0.04, 0.045, 0.04], [-0.495, 0.04, 0.04, 0.035, 0.04]], j: [[-0.45, 0.78], [-0.36, 0.55], [-0.52, 0.3], [-0.5, 0.07]] },
    tail: { pts: [[-0.64, 0.97], [-0.68, 0.88], [-0.69, 0.68], [-0.69, 0.48], [-0.69, 0.36]], r: [0.03, 0.022, 0.018, 0.02, 0.05], hair: 0.008, switch: true },
    hoof: { cloven: true, r: 0.045, h: 0.045 },
    shells: 4, density: 1400, rough: 0.7, fur: 0.004,
  },
  sheep: {
    torso: [
      [-0.58, 0.72, 0.08, 0.08, 0.08, 2.2],
      [-0.54, 0.72, 0.2, 0.22, 0.23, 2.2],
      [-0.42, 0.72, 0.26, 0.27, 0.28, 2.3],
      [-0.2, 0.72, 0.29, 0.29, 0.3, 2.3],
      [0.05, 0.73, 0.29, 0.28, 0.3, 2.3],
      [0.25, 0.75, 0.26, 0.26, 0.28, 2.2],
      [0.4, 0.8, 0.2, 0.22, 0.24, 2.2],
      [0.5, 0.88, 0.14, 0.15, 0.17, 2.2],
      [0.6, 1.0, 0.1, 0.11, 0.12, 2.2],
      [0.68, 1.09, 0.08, 0.08, 0.09, 2.2],
    ],
    anchors: { hips: 2, body: 3.6, chest: 5.2, neck: 6.4, neck2: 8.2 },
    poll: [0.72, 1.14],
    pitch: 0.9,
    head: [
      [-0.03, 0, 0.06, 0.06, 0.06, 2.2],
      [0.03, -0.01, 0.075, 0.065, 0.08, 2.3],
      [0.1, -0.02, 0.07, 0.06, 0.075, 2.4],
      [0.18, -0.01, 0.055, 0.055, 0.06, 2.4],
      [0.26, 0, 0.045, 0.05, 0.05, 2.3],
      [0.32, -0.01, 0.04, 0.04, 0.045, 2.2],
      [0.35, -0.015, 0.03, 0.03, 0.035, 2.2],
    ],
    jaw: 0.17,
    eye: [0.11, 1.2, 0.015],
    ear: { at: [0.05, 0.03, 0.065], len: 0.12, wid: 0.05, cup: 0.015, rot: [-0.5, 0, 1.35] },
    nose: 'pad',
    fore: { x: [0.12, 0.1], st: [[0.32, 0.62, 0.08, 0.08, 0.07], [0.31, 0.5, 0.06, 0.06, 0.05], [0.3, 0.43, 0.04, 0.04, 0.035], [0.3, 0.34, 0.03, 0.026, 0.026], [0.3, 0.25, 0.026, 0.026, 0.026], [0.3, 0.15, 0.018, 0.02, 0.018], [0.3, 0.08, 0.022, 0.025, 0.022], [0.305, 0.04, 0.022, 0.02, 0.022]], j: [[0.32, 0.55], [0.3, 0.43], [0.3, 0.24], [0.3, 0.07]] },
    hind: { x: [0.12, 0.1], st: [[-0.4, 0.65, 0.1, 0.11, 0.08], [-0.37, 0.52, 0.09, 0.1, 0.075], [-0.37, 0.44, 0.06, 0.07, 0.05], [-0.41, 0.34, 0.03, 0.04, 0.028], [-0.44, 0.25, 0.026, 0.034, 0.026], [-0.43, 0.16, 0.018, 0.02, 0.018], [-0.425, 0.08, 0.022, 0.025, 0.022], [-0.42, 0.04, 0.022, 0.02, 0.022]], j: [[-0.4, 0.6], [-0.33, 0.45], [-0.44, 0.25], [-0.425, 0.07]] },
    tail: { pts: [[-0.56, 0.8], [-0.6, 0.73], [-0.62, 0.65], [-0.62, 0.58]], r: [0.05, 0.05, 0.045, 0.025], hair: 0.02 },
    hoof: { cloven: true, r: 0.022, h: 0.032 },
    shells: 10, density: 260, rough: 0.95, fur: 0.03, curl: 22, wool: 0.62,
  },
  boar: {
    torso: [
      [-0.62, 0.66, 0.06, 0.06, 0.06, 2.2],
      [-0.58, 0.66, 0.13, 0.16, 0.17, 2.3],
      [-0.46, 0.67, 0.17, 0.2, 0.22, 2.4],
      [-0.25, 0.68, 0.19, 0.24, 0.25, 2.5],
      [-0.02, 0.7, 0.2, 0.28, 0.26, 2.5],
      [0.2, 0.71, 0.2, 0.3, 0.26, 2.4],
      [0.36, 0.7, 0.18, 0.27, 0.25, 2.3],
      [0.5, 0.68, 0.16, 0.22, 0.22, 2.3],
      [0.6, 0.66, 0.14, 0.18, 0.19, 2.3],
    ],
    anchors: { hips: 2, body: 3.8, chest: 5.4, neck: 6.6, neck2: 7.6 },
    poll: [0.64, 0.66],
    pitch: 0.5,
    head: [
      [-0.03, 0, 0.12, 0.13, 0.13, 2.3],
      [0.06, -0.01, 0.13, 0.13, 0.14, 2.4],
      [0.16, -0.01, 0.1, 0.1, 0.11, 2.4],
      [0.27, 0, 0.075, 0.075, 0.08, 2.4],
      [0.38, 0, 0.055, 0.055, 0.06, 2.3],
      [0.48, 0, 0.046, 0.046, 0.046, 2.2],
      [0.53, 0, 0.047, 0.046, 0.046, 2.0],
    ],
    cap1: 0.25,
    jaw: 0.25,
    eye: [0.15, 1.0, 0.011],
    ear: { at: [0.03, 0.1, 0.07], len: 0.13, wid: 0.075, cup: 0.02, rot: [-0.7, 0, 0.45] },
    nose: 'disc',
    fore: { x: [0.1, 0.09], st: [[0.3, 0.6, 0.1, 0.1, 0.075], [0.29, 0.5, 0.08, 0.08, 0.065], [0.27, 0.42, 0.06, 0.06, 0.05], [0.28, 0.33, 0.042, 0.038, 0.038], [0.28, 0.24, 0.035, 0.032, 0.032], [0.28, 0.15, 0.03, 0.03, 0.028], [0.28, 0.08, 0.032, 0.035, 0.03], [0.285, 0.04, 0.03, 0.028, 0.03]], j: [[0.3, 0.55], [0.27, 0.42], [0.28, 0.22], [0.28, 0.06]] },
    hind: { x: [0.1, 0.09], st: [[-0.42, 0.62, 0.12, 0.13, 0.075], [-0.39, 0.5, 0.11, 0.11, 0.07], [-0.38, 0.42, 0.08, 0.09, 0.06], [-0.42, 0.33, 0.045, 0.06, 0.04], [-0.46, 0.25, 0.035, 0.045, 0.034], [-0.45, 0.15, 0.03, 0.03, 0.028], [-0.445, 0.08, 0.032, 0.035, 0.03], [-0.44, 0.04, 0.03, 0.028, 0.03]], j: [[-0.42, 0.6], [-0.33, 0.42], [-0.46, 0.25], [-0.44, 0.06]] },
    tail: { pts: [[-0.6, 0.78], [-0.62, 0.7], [-0.63, 0.6], [-0.63, 0.5]], r: [0.018, 0.014, 0.012, 0.025], hair: 0.02 },
    hoof: { cloven: true, r: 0.03, h: 0.04 },
    shells: 8, density: 330, rough: 0.9, fur: 0.03,
  },
  // a war elephant (an African forest elephant's build, as Hannibal's): the back sloping to the
  // rump, a deep barrel, pillar legs, a short neck, the great domed head, the trunk (its own bones:
  // trunk), the ears that flap, tusks; skin in wrinkles (the shader's pattern 3), nearly bare
  elephant: {
    torso: [
      [-0.55, 0.7, 0.08, 0.08, 0.08, 2.2],
      [-0.52, 0.7, 0.2, 0.2, 0.24, 2.3],
      [-0.42, 0.72, 0.27, 0.24, 0.3, 2.4],
      [-0.25, 0.74, 0.31, 0.25, 0.35, 2.4],
      [-0.05, 0.75, 0.32, 0.25, 0.37, 2.4],
      [0.15, 0.77, 0.31, 0.24, 0.35, 2.4],
      [0.3, 0.8, 0.26, 0.22, 0.3, 2.3],
      [0.4, 0.84, 0.21, 0.19, 0.27, 2.2],
      [0.46, 0.88, 0.18, 0.16, 0.23, 2.2],
    ],
    anchors: { hips: 2, body: 3.8, chest: 5.5, neck: 6.6, neck2: 7.6 },
    poll: [0.5, 0.96],
    pitch: 1.2,
    head: [
      [-0.05, 0.0, 0.16, 0.16, 0.17, 2.2],
      [0.04, 0.0, 0.2, 0.2, 0.2, 2.3],
      [0.12, -0.02, 0.17, 0.16, 0.17, 2.3],
      [0.2, -0.04, 0.12, 0.11, 0.13, 2.2],
      [0.25, -0.05, 0.095, 0.085, 0.1, 2.2],
    ],
    jaw: 0.14,
    eye: [0.1, 1.25, 0.012],
    ear: { at: [0.0, 0.02, 0.15], len: 0.42, wid: 0.46, cup: 0.04, rot: [0.25, 0.45, 2.55] },
    nose: 'none',
    trunk: { pts: [[0.24, -0.04], [0.3, -0.2], [0.34, -0.42], [0.36, -0.6], [0.4, -0.7]], r: [0.1, 0.075, 0.055, 0.04, 0.03] },
    tusks: true,
    nails: true,
    fore: { x: [0.17, 0.16], st: [[0.32, 0.62, 0.1, 0.12, 0.1], [0.32, 0.46, 0.1, 0.1, 0.095], [0.32, 0.3, 0.085, 0.085, 0.085], [0.32, 0.15, 0.08, 0.08, 0.08], [0.33, 0.05, 0.09, 0.09, 0.09], [0.33, 0.02, 0.095, 0.095, 0.095]], j: [[0.32, 0.6], [0.32, 0.42], [0.32, 0.27], [0.33, 0.06]] },
    hind: { x: [0.17, 0.16], st: [[-0.38, 0.66, 0.13, 0.14, 0.11], [-0.36, 0.5, 0.11, 0.12, 0.1], [-0.36, 0.33, 0.09, 0.09, 0.085], [-0.36, 0.17, 0.08, 0.08, 0.08], [-0.35, 0.05, 0.09, 0.09, 0.09], [-0.35, 0.02, 0.095, 0.095, 0.095]], j: [[-0.38, 0.62], [-0.36, 0.4], [-0.36, 0.25], [-0.35, 0.06]] },
    tail: { pts: [[-0.54, 0.86], [-0.57, 0.75], [-0.58, 0.6], [-0.58, 0.48]], r: [0.03, 0.02, 0.015, 0.03], hair: 0.01, switch: true },
    hoof: null,
    fold: 0.45,
    shells: 2, density: 300, rough: 0.92, fur: 0.0015, sheen: 0.15, bump: 2.5,
  },
  fox: {
    torso: [
      [-0.7, 0.78, 0.06, 0.06, 0.06, 2.2],
      [-0.64, 0.78, 0.14, 0.15, 0.16, 2.2],
      [-0.5, 0.78, 0.17, 0.17, 0.2, 2.2],
      [-0.25, 0.77, 0.17, 0.17, 0.21, 2.2],
      [0.0, 0.79, 0.17, 0.17, 0.22, 2.2],
      [0.22, 0.82, 0.16, 0.17, 0.24, 2.2],
      [0.4, 0.86, 0.13, 0.14, 0.2, 2.2],
      [0.52, 0.95, 0.1, 0.11, 0.13, 2.2],
      [0.62, 1.05, 0.09, 0.09, 0.1, 2.2],
      [0.68, 1.11, 0.08, 0.08, 0.09, 2.2],
    ],
    anchors: { hips: 2, body: 3.5, chest: 5.2, neck: 6.4, neck2: 8.3 },
    poll: [0.7, 1.13],
    pitch: 0.28,
    head: [
      [-0.04, 0, 0.1, 0.1, 0.1, 2.0],
      [0.04, 0, 0.13, 0.11, 0.12, 2.1],
      [0.12, 0, 0.11, 0.09, 0.09, 2.2],
      [0.2, -0.01, 0.07, 0.06, 0.06, 2.2],
      [0.3, -0.02, 0.045, 0.045, 0.04, 2.2],
      [0.38, -0.025, 0.032, 0.033, 0.028, 2.2],
      [0.43, -0.025, 0.022, 0.022, 0.02, 2.0],
    ],
    jaw: 0.2,
    eye: [0.15, 0.95, 0.019],
    ear: { at: [0.05, 0.09, 0.065], len: 0.21, wid: 0.13, cup: 0.035, rot: [-0.15, 0, 0.35] },
    nose: 'tip',
    paws: true,
    fore: { x: [0.08, 0.07], st: [[0.4, 0.68, 0.08, 0.08, 0.07], [0.38, 0.55, 0.06, 0.06, 0.05], [0.36, 0.45, 0.045, 0.045, 0.04], [0.37, 0.3, 0.03, 0.03, 0.028], [0.38, 0.16, 0.025, 0.025, 0.024], [0.39, 0.07, 0.025, 0.025, 0.025]], j: [[0.4, 0.62], [0.36, 0.45], [0.38, 0.15], [0.39, 0.05]] },
    hind: { x: [0.085, 0.07], st: [[-0.52, 0.72, 0.1, 0.12, 0.08], [-0.48, 0.58, 0.1, 0.1, 0.07], [-0.45, 0.46, 0.06, 0.07, 0.05], [-0.53, 0.32, 0.035, 0.04, 0.03], [-0.6, 0.2, 0.03, 0.035, 0.028], [-0.59, 0.1, 0.024, 0.024, 0.024], [-0.58, 0.06, 0.025, 0.025, 0.025]], j: [[-0.52, 0.7], [-0.44, 0.45], [-0.6, 0.2], [-0.58, 0.05]] },
    tail: { pts: [[-0.68, 0.83], [-0.86, 0.68], [-1.1, 0.48], [-1.35, 0.33], [-1.58, 0.25]], r: [0.05, 0.085, 0.1, 0.085, 0.03], hair: 0.035 },
    hoof: null,
    shells: 9, density: 520, rough: 0.85, fur: 0.022,
  },
};

const BONES = ['body', 'hips', 'chest', 'neck', 'neck2', 'head', 'jaw', 'earL', 'earR', 'tail0', 'tail1', 'tail2', 'tail3'];
const LEGS = ['LF', 'RF', 'LH', 'RH'];
for (const L of LEGS) for (let k = 0; k < 4; k++) BONES.push(L + k);
BONES.push('trunk0', 'trunk1', 'trunk2', 'trunk3', 'lance', 'shield');
const PARENT = { trunk0: 'head', trunk1: 'trunk0', trunk2: 'trunk1', trunk3: 'trunk2', lance: 'body', shield: 'body', body: null, hips: 'body', chest: 'body', neck: 'chest', neck2: 'neck', head: 'neck2', jaw: 'head', earL: 'head', earR: 'head', tail0: 'hips', tail1: 'tail0', tail2: 'tail1', tail3: 'tail2' };
for (const L of LEGS) for (let k = 0; k < 4; k++) PARENT[L + k] = k ? L + (k - 1) : L[1] === 'F' ? 'chest' : 'hips';
const BI = Object.fromEntries(BONES.map((b, k) => [b, k]));

/* ─────────────────────────────── building ─────────────────────────────── */

/** The vertices of a mesh being built: its positions, normals, colours, hair, weights; its triangles. */
class Acc {
  constructor(plain = false) {
    this.plain = plain;
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.ext = []; // hide: aHair (length, pattern, long); plain: aPlain (roughness, metalness)
    this.si = [];
    this.sw = [];
    this.idx = [];
  }
  get n() {
    return this.pos.length / 3;
  }
  /** A finished piece (positions, normals, per-vertex data, triangles) appended. */
  add(P, N, D, I) {
    const v0 = this.n;
    for (let k = 0; k < P.length / 3; k++) {
      this.pos.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
      this.nrm.push(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]);
      const d = D[k];
      this.col.push(...d.col);
      this.ext.push(...(this.plain ? [d.rough ?? 0.5, d.metal ?? 0] : d.hair ?? [0, 0, 0]));
      const w = (d.w ?? [[0, 1]]).filter((x) => x[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const tot = w.reduce((s, x) => s + x[1], 0) || 1;
      for (let j = 0; j < 4; j++) {
        this.si.push(w[j]?.[0] ?? 0);
        this.sw.push(w[j] ? w[j][1] / tot : 0);
      }
    }
    for (const i of I) this.idx.push(i + v0);
  }
  geometry(shells) {
    const g = shells ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute(this.plain ? 'aPlain' : 'aHair', new THREE.Float32BufferAttribute(this.ext, this.plain ? 2 : 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    return g;
  }
}

/** Normals of an indexed piece (smooth), each triangle turned to face out from its own centres. */
function finish(acc, P, D, I, centres) {
  for (let k = 0; k < I.length; k += 3) {
    const [a, b, c] = [I[k], I[k + 1], I[k + 2]];
    const A = v3(P.slice(a * 3, a * 3 + 3)), B = v3(P.slice(b * 3, b * 3 + 3)), C = v3(P.slice(c * 3, c * 3 + 3));
    const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
    const g = A.clone().add(B).add(C).multiplyScalar(1 / 3);
    const o = v3(centres[a]).add(v3(centres[b])).add(v3(centres[c])).multiplyScalar(1 / 3);
    if (n.dot(g.sub(o)) < 0) (I[k + 1] = c), (I[k + 2] = b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setIndex(I);
  geo.computeVertexNormals();
  acc.add(P, geo.attributes.normal.array, D, I);
}

const crKey = (a, b, c, d, t) => {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
};
/** A key's values between keys i and i+1 at t (Catmull–Rom). */
function interp(keys, i, t) {
  const K = (j) => keys[Math.max(0, Math.min(keys.length - 1, j))];
  const [a, b, c, d] = [K(i - 1), K(i), K(i + 1), K(i + 2)];
  const out = { ki: i + t, p: [0, 1, 2].map((k) => crKey(a.p[k], b.p[k], c.p[k], d.p[k], t)) };
  for (const f of ['rx', 'up', 'dn', 'e']) out[f] = Math.max(f === 'e' ? 1.6 : 1e-4, crKey(a[f], b[f], c[f], d[f], t));
  return out;
}

/** The point of a cross-section at angle th (0 over its line, π/2 to its +x side). */
function shapeAt(r, th) {
  const s = Math.sin(th), c = Math.cos(th);
  const sx = Math.sign(s) * Math.abs(s) ** (2 / r.e) * r.rx;
  let sy = Math.sign(c) * Math.abs(c) ** (2 / r.e) * (c >= 0 ? r.up : r.dn);
  if (r.cup) sy += r.cup * (sx / r.rx) ** 2;
  return [sx, sy];
}

/**
 * A surface lofted through keys ({ p, rx, up, dn, e }): rings round it every `step` m, closed at
 * either end by a rounded cap; o.mat its place (head, ear); o.vert(info) each vertex's colour,
 * hair and weights. Returns its rings (in place: p, X, U, its shape, ki).
 */
function loft(acc, keys, o) {
  const sides = o.sides ?? 16;
  const rings = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const L = Math.hypot(...[0, 1, 2].map((k) => keys[i + 1].p[k] - keys[i].p[k]));
    const m = Math.max(2, Math.ceil(L / o.step));
    for (let k = 0; k < m; k++) rings.push(interp(keys, i, k / m));
  }
  rings.push(interp(keys, keys.length - 2, 1));
  const X0 = v3(o.lateral ?? [1, 0, 0]);
  rings.forEach((r, i) => {
    const a = rings[Math.max(0, i - 1)].p, b = rings[Math.min(rings.length - 1, i + 1)].p;
    r.T = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    r.U = new THREE.Vector3().crossVectors(r.T, X0).normalize();
    r.X = new THREE.Vector3().crossVectors(r.U, r.T).normalize();
    r.cup = o.cup ? o.cup * Math.sin(Math.PI * Math.min(1, i / (rings.length - 1))) : 0;
  });
  const capRings = (r, dir, k) => {
    const cl = k * Math.min(r.rx, r.up, r.dn);
    const out = [];
    for (const d of [0.4, 0.72, 0.92]) {
      const f = Math.sqrt(1 - d * d);
      out.push({ ...r, p: [r.p[0] + r.T.x * cl * d * dir, r.p[1] + r.T.y * cl * d * dir, r.p[2] + r.T.z * cl * d * dir], rx: r.rx * f, up: r.up * f, dn: r.dn * f, cap: true });
    }
    return { out, tip: [r.p[0] + r.T.x * cl * dir, r.p[1] + r.T.y * cl * dir, r.p[2] + r.T.z * cl * dir] };
  };
  const c0 = capRings(rings[0], -1, o.cap0 ?? 1);
  const c1 = capRings(rings[rings.length - 1], 1, o.cap1 ?? 1);
  const all = [...c0.out.reverse(), ...rings, ...c1.out];
  const M = o.mat ?? null;
  const P = [], D = [], C = [], I = [];
  const nR = all.length;
  const U = rings.length;
  all.forEach((r, i) => {
    const ui = Math.max(0, Math.min(1, (i - 3) / Math.max(1, U - 1)));
    for (let j = 0; j < sides; j++) {
      const th = (j / sides) * TAU;
      const [sx, sy] = shapeAt(r, th);
      let v = [r.p[0] + r.X.x * sx + r.U.x * sy, r.p[1] + r.X.y * sx + r.U.y * sy, r.p[2] + r.X.z * sx + r.U.z * sy];
      const info = { ki: r.ki, u: ui, th: th > Math.PI ? th - TAU : th, local: v, c: r.p, ring: r, cap: !!r.cap };
      const d = o.vert(info);
      if (d.bump) {
        const rl = Math.hypot(sx, sy) || 1;
        v = [v[0] + (r.X.x * sx + r.U.x * sy) / rl * d.bump, v[1] + (r.X.y * sx + r.U.y * sy) / rl * d.bump, v[2] + (r.X.z * sx + r.U.z * sy) / rl * d.bump];
      }
      let c = r.p;
      if (M) {
        v = v3(v).applyMatrix4(M).toArray();
        c = v3(c).applyMatrix4(M).toArray();
      }
      P.push(...v);
      D.push(d);
      C.push(c);
    }
  });
  for (let i = 0; i < nR - 1; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = (i + 1) * sides + j, c = i * sides + ((j + 1) % sides), d = (i + 1) * sides + ((j + 1) % sides);
      I.push(a, b, c, b, d, c);
    }
  // the tips
  for (const [tip, ring, at] of [[c0.tip, all[0], 0], [c1.tip, all[nR - 1], nR - 1]]) {
    const t = M ? v3(tip).applyMatrix4(M).toArray() : tip;
    const k = P.length / 3;
    P.push(...t);
    D.push(o.vert({ ki: ring.ki, u: at ? 1 : 0, th: 0, local: tip, c: ring.p, ring, cap: true, tip: true }));
    C.push(M ? v3(ring.p).applyMatrix4(M).toArray() : ring.p);
    for (let j = 0; j < sides; j++) I.push(k, at * sides + j, at * sides + ((j + 1) % sides));
  }
  finish(acc, P, D, I, C);
  // (the rings in place, for what lies on the surface: a mane, a saddle, a bridle)
  if (M) {
    const R = new THREE.Matrix4().extractRotation(M);
    return rings.map((r) => ({ ...r, p: v3(r.p).applyMatrix4(M).toArray(), X: r.X.clone().applyMatrix4(R), U: r.U.clone().applyMatrix4(R), T: r.T.clone().applyMatrix4(R) }));
  }
  return rings;
}

/**
 * A patch over a lofted surface (rings from loft): from key ki0 to ki1, from angle th0 to th1,
 * lifted off it by lift(u, v) (u along, v across, 0..1); its vertices by o.vert(u, v, ring).
 */
function patch(acc, rings, ki0, ki1, th0, th1, lift, o) {
  const sel = rings.filter((r) => r.ki >= ki0 && r.ki <= ki1);
  if (sel.length < 2) return;
  const nv = o.across ?? 8;
  const P = [], D = [], C = [], I = [];
  sel.forEach((r, i) => {
    const u = i / (sel.length - 1);
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const th = th0 + (th1 - th0) * v;
      const [sx, sy] = shapeAt(r, th);
      const rl = Math.hypot(sx, sy) || 1;
      const h = lift(u, v, r);
      const k = 1 + h / rl;
      P.push(r.p[0] + (r.X.x * sx + r.U.x * sy) * k, r.p[1] + (r.X.y * sx + r.U.y * sy) * k, r.p[2] + (r.X.z * sx + r.U.z * sy) * k);
      D.push(o.vert(u, v, r));
      C.push(r.p);
    }
  });
  const W = nv + 1;
  for (let i = 0; i < sel.length - 1; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * W + j, b = (i + 1) * W + j;
      I.push(a, b, a + 1, b, b + 1, a + 1);
    }
  finish(acc, P, D, I, C);
}

/** A three.js geometry placed by matrix m into acc, each vertex's data by fn(position). */
function addGeo(acc, geo, m, fn) {
  const g = geo.index ? geo : geo;
  const P = [], D = [], C = [];
  const pos = g.attributes.position;
  const centre = new THREE.Vector3().setFromMatrixPosition(m);
  for (let k = 0; k < pos.count; k++) {
    const v = new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)).applyMatrix4(m);
    P.push(v.x, v.y, v.z);
    D.push(fn(v));
    C.push(centre.toArray());
  }
  const I = g.index ? Array.from(g.index.array) : P.map((_, k) => k).slice(0, P.length / 3);
  finish(acc, P, D, I, C);
}

/** A tube through points (a tine, a horn, a rein) of radius r(u), into acc. */
function tube(acc, pts, r, vert, sides = 7) {
  const keys = pts.map((p, k) => {
    const rr = r(k / (pts.length - 1));
    return { p, rx: rr, up: rr, dn: rr, e: 2 };
  });
  // (a lateral that is not along the tube)
  const d = [pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1], pts[pts.length - 1][2] - pts[0][2]];
  const lat = Math.abs(d[0]) > Math.abs(d[2]) ? [0, 0, 1] : [1, 0, 0];
  const len = Math.hypot(...d);
  return loft(acc, keys, { step: Math.max(0.01, len / 10), sides, lateral: lat, cap0: 0.6, cap1: 1.5, vert });
}

/* ─────────────────────────────── the coats ─────────────────────────────── */

/** A vertex's colour and hair by species and where on the body (info: part, ki, th, u, y, ...). */
function coatAt(B, sp, coat, q, R) {
  const base = coat.base, dark = coat.stripe, belly = coat.belly, acc = coat.mane;
  const ven = q.part === 'torso' || q.part === 'neck' ? sstep(1.7, 2.7, Math.abs(q.th)) : 0;
  const jit = 0.94 + 0.12 * hash3(q.v[0] * 31, q.v[1] * 37, q.v[2] * 41);
  let c = base, hair = B.fur, pat = 1, long = 0;
  const lowLeg = q.part === 'leg' ? sstep(0.55, 0.3, q.y) : 0; // (below the knee, the hock)
  switch (sp) {
    case 'deer': {
      c = mix3(base, belly, ven * 0.75);
      if (q.part === 'neck') c = mix3(c, dark, 0.45 * (1 - ven * 0.5));
      if (q.part === 'neck' && R.male) hair = 0.03 * (1 - ven * 0.4); // (a stag's neck mane)
      // the rump patch round the tail
      if (q.part === 'torso' && q.ki < 1.2) c = mix3(c, acc, 0.7 * sstep(1.2, 0.5, q.ki) * sstep(2.5, 1.9, Math.abs(q.th)) * sstep(0.3, 0.9, Math.abs(q.th)));
      if (q.part === 'leg') c = mix3(mix3(base, dark, 0.35), mul3(dark, 1.25), lowLeg * 0.6);
      if (q.part === 'leg' && q.y > 0.5) c = mix3(c, belly, (1 - sstep(0.4, 0.9, Math.abs(q.side))) * 0.6);
      if (q.part === 'head') {
        c = mix3(base, dark, 0.25);
        c = mix3(c, mul3(dark, 0.6), sstep(0.7, 0.95, q.u)); // the muzzle
        c = mix3(c, belly, sstep(2.2, 2.9, Math.abs(q.th)) * sstep(0.55, 0.8, q.u)); // the chin
        hair *= 0.6;
      }
      if (q.part === 'tail') c = mix3(dark, acc, sstep(1.2, 2.2, Math.abs(q.th)));
      if (q.part === 'ear') c = mix3(mix3(base, dark, 0.3), belly, q.inside * 0.8);
      break;
    }
    case 'boar': {
      const g = vnoise(q.v[0] * 20, q.v[1] * 20, q.v[2] * 20);
      c = mix3(base, belly, ven * 0.4 + 0.25 * g);
      if (q.part === 'torso' || q.part === 'neck') {
        const ridge = sstep(0.55, 0.05, Math.abs(q.th));
        c = mix3(c, acc, ridge * 0.8);
        hair = B.fur * (1 + ridge * 2.2) * (1 - ven * 0.4);
        long = ridge > 0.5 ? 0.5 : 0;
      }
      if (q.part === 'leg') c = mix3(c, dark, 0.3 + lowLeg * 0.6);
      if (q.part === 'head') {
        c = mix3(c, dark, sstep(0.55, 0.95, q.u) * 0.7);
        hair *= 1 - sstep(0.75, 0.95, q.u) * 0.9;
      }
      if (q.part === 'ear') c = mix3(c, dark, 0.4);
      break;
    }
    case 'fox': {
      c = mix3(base, belly, sstep(2.2, 2.9, Math.abs(q.th)) * (q.part === 'neck' ? 1 : 0.55));
      if (q.part === 'torso') c = mix3(c, mul3(base, 0.7), sstep(0.6, 0, Math.abs(q.th)) * 0.4);
      if (q.part === 'leg') {
        c = mix3(mix3(base, belly, q.inner * 0.4), dark, sstep(0.55, 0.32, q.y) * 0.95);
        hair *= 0.6;
      }
      if (q.part === 'paw') c = dark;
      if (q.part === 'head') {
        c = mix3(base, belly, sstep(1.4, 2.4, Math.abs(q.th)) * sstep(0.3, 0.55, q.u));
        c = mix3(c, mul3(dark, 1.2), sstep(0.88, 1, q.u) * sstep(1.2, 0.3, Math.abs(q.th)) * 0.5);
        hair *= q.u < 0.4 ? 1.1 : 0.5; // (the cheeks' ruff; the muzzle short)
      }
      if (q.part === 'ear') {
        c = q.inside > 0.5 ? mix3(belly, base, 0.2) : mix3(base, dark, sstep(0.4, 0.9, q.u) * 0.9);
        hair *= 0.4;
      }
      if (q.part === 'tail') {
        c = mix3(mix3(base, mul3(base, 0.75), sstep(1.2, 0, Math.abs(q.th))), acc, sstep(0.82, 0.9, q.u));
        hair = 0.035 + 0.02 * Math.sin(Math.PI * Math.min(1, q.u * 1.2));
      }
      break;
    }
    case 'horse': {
      const points = coat === COATS.chestnut ? 0.15 : coat === COATS.dappleGrey ? 0.5 : 1;
      c = mix3(base, belly, ven * 0.3);
      if (q.part === 'leg') {
        c = mix3(base, dark, lowLeg * points);
        if (R.socks?.[q.leg] && q.y < R.socks[q.leg]) c = [0.86, 0.84, 0.8];
        pat = 1 - lowLeg;
      }
      if (q.part === 'head') {
        c = mix3(base, mul3(dark, 1.3), sstep(0.75, 1, q.u) * (coat === COATS.dappleGrey ? 0.8 : 0.5));
        if (R.blaze && Math.abs(q.th) < 0.5 && q.u > 0.15 && q.u < 0.85) c = [0.88, 0.86, 0.82];
        hair *= sstep(1.02, 0.8, q.u) * 0.7 + 0.15; // (the soft muzzle)
        pat = 0.4;
      }
      if (q.part === 'mane' || q.part === 'tail') {
        c = acc;
        hair = B.tail.hair;
        long = 1;
        pat = 0;
      }
      if (q.part === 'ear') c = mix3(base, dark, 0.4 * points);
      break;
    }
    case 'cattle': {
      const holstein = coat === COATS.holstein, hereford = coat === COATS.hereford;
      c = mix3(base, belly, ven * (hereford ? 0.9 : 0.4));
      pat = holstein ? 1 - ven * 0.8 : 0;
      if (q.part === 'leg') {
        c = hereford ? mix3(base, belly, lowLeg) : holstein ? base : mix3(base, dark, lowLeg * 0.5);
        pat = holstein ? 1 - lowLeg : 0;
      }
      if (q.part === 'head') {
        if (hereford) c = acc;
        else if (!holstein) c = mix3(base, dark, 0.35);
        // (the pale ring round a brown cow's muzzle)
        if (!holstein && !hereford) c = mix3(c, belly, sstep(0.78, 0.86, q.u) * sstep(1, 0.86, q.u));
        pat = holstein ? 1 - sstep(0.5, 0.8, q.u) : 0;
        hair *= 0.7;
      }
      if (q.part === 'tail') {
        c = q.u > 0.82 ? (hereford || holstein ? [0.92, 0.9, 0.86] : dark) : base;
        hair = q.u > 0.82 ? 0.045 : B.fur;
        long = q.u > 0.82 ? 1 : 0;
        pat = holstein ? 1 : 0;
      }
      if (q.part === 'udder') {
        c = [0.86, 0.62, 0.56];
        hair = 0.002;
        pat = 0;
      }
      if (q.part === 'ear') c = hereford ? base : c;
      break;
    }
    case 'elephant': {
      // grey hide, dusty low down, the ears' backs veined paler inside
      c = mix3(base, belly, ven * 0.5);
      if (q.part === 'leg') c = mix3(base, dark, sstep(0.4, 0.05, q.y) * 0.7);
      if (q.part === 'trunk') c = mix3(base, dark, sstep(0.4, 1, q.u) * 0.5);
      if (q.part === 'ear') c = q.inside > 0.5 ? mix3(base, [0.5, 0.4, 0.38], 0.35) : base;
      c = mul3(c, 0.92 + 0.16 * vnoise(q.v[0] * 3, q.v[1] * 3, q.v[2] * 3));
      hair = B.fur;
      break;
    }
    case 'sheep': {
      const woolly = q.part === 'torso' || q.part === 'neck' || q.part === 'tail' || (q.part === 'leg' && q.y > 0.44) || (q.part === 'head' && q.u < 0.14);
      if (woolly) {
        c = mix3(base, belly, ven * 0.5);
        c = mul3(c, 0.88 + 0.2 * vnoise(q.v[0] * 25, q.v[1] * 25, q.v[2] * 25));
        hair = B.fur;
      } else {
        c = dark;
        hair = 0.003;
      }
      if (q.part === 'ear') c = dark;
      break;
    }
  }
  // the shade in the folds and underneath (a baked occlusion): under the belly, inside the legs
  let ao = 1;
  if (q.part === 'torso') ao = 1 - 0.22 * ven;
  if (q.part === 'leg') ao = 1 - 0.18 * q.inner - 0.12 * sstep(0.25, 0, q.y) * 0;
  return { col: mul3(c, ao * jit), hair: [hair, pat, long] };
}

/* ─────────────────────────────── a species' template ─────────────────────────────── */

const TEMPLATES = new Map();

/** The shared geometry and materials of a species with a coat, male or not, saddled or not. */
function template(sp, coatName, male, tack) {
  const key = `${sp}|${coatName}|${male ? 1 : 0}|${tack || 0}`;
  let T = TEMPLATES.get(key);
  if (T) return T;
  const S = SPECIES[sp];
  const B = BODIES[S.body ?? sp];
  const coat = COATS[coatName] ?? COATS[S.coats[0]];
  const s = S.shoulder;
  // (a horse's markings: a blaze, white socks, by its coat's name)
  const R = { male, socks: null, blaze: false };
  if (sp === 'horse' && coatName !== 'dappleGrey') {
    const hsh = [...coatName].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7);
    R.blaze = hsh % 3 !== 0;
    R.socks = { LH: hsh % 2 ? 0.16 : 0, RH: hsh % 5 > 1 ? 0.2 : 0, LF: hsh % 7 === 3 ? 0.12 : 0, RF: 0 };
  }
  const hide = new Acc();
  const plain = new Acc(true);
  let seats = null, saddle = null, T_trunkTip = null;
  const at = (z, y, x = 0) => [x * s, y * s, z * s];
  const bonePos = {};
  // the torso and the neck
  const tk = B.torso.map(([z, y, rx, up, dn, e]) => ({ p: at(z, y), rx: rx * s, up: up * s, dn: dn * s, e }));
  const A = B.anchors;
  const nk = tk.length;
  const torsoW = (ki) => {
    const list = [['hips', A.hips], ['body', A.body], ['chest', A.chest], ['neck', A.neck], ['neck2', A.neck2]];
    if (ki <= list[0][1]) return [[BI.hips, 1]];
    for (let k = 0; k < list.length - 1; k++)
      if (ki <= list[k + 1][1]) {
        const f = (ki - list[k][1]) / (list[k + 1][1] - list[k][1]);
        return [[BI[list[k][0]], 1 - f], [BI[list[k + 1][0]], f]];
      }
    const h = sstep(nk - 1.6, nk - 1, ki) * 0.6;
    return [[BI.neck2, 1 - h], [BI.head, h]];
  };
  const wool = B.wool ?? 0;
  const torsoRings = loft(hide, tk, {
    step: 0.035 * s,
    sides: 30,
    cap0: 1.1,
    cap1: 1,
    vert: (q) => {
      const part = q.ki > A.neck - 0.6 ? 'neck' : 'torso';
      const d = coatAt(B, sp, coat, { part, ki: q.ki, th: q.th, u: q.u, v: q.local, y: q.local[1] / s }, R);
      d.w = torsoW(q.ki);
      if (wool) d.bump = (vnoise(q.local[0] * 18 / s, q.local[1] * 18 / s, q.local[2] * 18 / s) - 0.5) * 0.05 * s;
      return d;
    },
  });
  const keyAt = (k) => interp(tk, Math.min(nk - 2, Math.floor(k)), k - Math.min(nk - 2, Math.floor(k))).p;
  bonePos.body = keyAt(A.body);
  bonePos.hips = keyAt(A.hips);
  bonePos.chest = keyAt(A.chest);
  bonePos.neck = keyAt(A.neck);
  bonePos.neck2 = keyAt(A.neck2);
  // the head, at its angle from the poll
  const poll = at(B.poll[0], B.poll[1]);
  const Mh = new THREE.Matrix4().makeTranslation(...poll).multiply(new THREE.Matrix4().makeRotationX(B.pitch));
  bonePos.head = poll;
  const hk = B.head.map(([z, cy, rx, up, dn, e]) => ({ p: [0, cy * s, z * s], rx: rx * s, up: up * s, dn: dn * s, e }));
  const hL = B.head[B.head.length - 1][0] * s;
  const jaw0 = B.jaw * s;
  const headRings = loft(hide, hk, {
    step: 0.022 * s,
    sides: 26,
    mat: Mh,
    cap0: 1,
    cap1: B.cap1 ?? 0.8,
    vert: (q) => {
      const z = q.local[2];
      const u = Math.max(0, Math.min(1, z / hL));
      const d = coatAt(B, sp, coat, { part: 'head', ki: q.ki, th: q.th, u, v: q.local, y: 1 }, R);
      const jw = sstep(1.9, 2.6, Math.abs(q.th)) * sstep(jaw0, jaw0 + 0.06 * s, z) * (q.tip ? 0 : 1);
      d.w = [[BI.head, 1 - jw], [BI.jaw, jw]];
      return d;
    },
  });
  const inHead = (z, y, x = 0) => v3([x * s, y * s, z * s]).applyMatrix4(Mh).toArray();
  const headZ = (ki) => {
    const i = Math.min(hk.length - 2, Math.floor(ki)), t = ki - i;
    return hk[i].p[2] + (hk[i + 1].p[2] - hk[i].p[2]) * t;
  };
  bonePos.jaw = inHead(B.jaw * 0.8, -0.06);
  // the ears, cupped, each on its own bone
  const E = B.ear;
  for (const side of [1, -1]) {
    const name = side > 0 ? 'earL' : 'earR';
    const base = inHead(E.at[0], E.at[1], E.at[2] * side);
    bonePos[name] = base;
    const L = E.len * s, W = E.wid * s;
    const ek = [0, 0.08, 0.3, 0.6, 0.85, 1].map((f) => {
      const w = W * (f === 0 ? 0.55 : Math.sin(Math.PI * Math.min(1, 0.2 + f * 0.85)) * (f > 0.8 ? 0.8 : 1));
      return { p: [0, f * L, 0], rx: Math.max(0.004 * s, w / 2), up: 0.006 * s, dn: 0.006 * s, e: 2 };
    });
    const Me = new THREE.Matrix4()
      .multiplyMatrices(Mh, new THREE.Matrix4().makeTranslation(E.at[2] * side * s, E.at[1] * s, E.at[0] * s))
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(E.rot[0] - B.pitch * 0.0, E.rot[1] * side, -E.rot[2] * side, 'YXZ')));
    loft(hide, ek, {
      step: 0.012 * s,
      sides: 12,
      mat: Me,
      lateral: [1, 0, 0],
      cup: -E.cup * s,
      cap0: 0.5,
      cap1: 1.2,
      vert: (q) => {
        const u = Math.max(0, Math.min(1, q.local[1] / L));
        const inside = q.th > -Math.PI / 2 && q.th < Math.PI / 2 ? 0 : 1;
        // (the ear's front: the side its local -U faces, its hollow; th 0 its back)
        const d = coatAt(B, sp, coat, { part: 'ear', ki: q.ki, th: q.th, u, v: q.local, inside, y: 1 }, R);
        const wE = sstep(0, 0.3, u);
        d.w = [[BI[name], wE], [BI.head, 1 - wE]];
        d.hair[0] *= 0.5;
        return d;
      },
    });
  }
  // the legs
  const legX = (L, y) => L.x[1] + (L.x[0] - L.x[1]) * Math.max(0, Math.min(1, y / L.st[0][1]));
  for (const id of LEGS) {
    const front = id[1] === 'F';
    const side = id[0] === 'L' ? 1 : -1;
    const L = front ? B.fore : B.hind;
    const jy = L.j.map((q) => q[1] * s);
    L.j.forEach((q, k) => (bonePos[id + k] = at(q[0], q[1], legX(L, q[1]) * side)));
    const lk = L.st.map(([z, y, f, b, lat]) => ({ p: at(z, y, legX(L, y) * side), rx: lat * s, up: f * s, dn: b * s, e: 2.1 }));
    const par = front ? BI.chest : BI.hips;
    const bb = 0.022 * s;
    loft(hide, lk, {
      step: 0.03 * s,
      sides: 16,
      cap0: 1,
      cap1: 0.6,
      vert: (q) => {
        const y = q.local[1];
        const sx = q.local[0] - q.c[0];
        const inner = sstep(0.2, 1, (-sx * side) / Math.max(1e-4, q.ring.rx));
        const d = coatAt(B, sp, coat, { part: 'leg', ki: q.ki, th: q.th, u: q.u, v: q.local, y: y / s, inner, side: sx / q.ring.rx, leg: id }, R);
        if (wool && y / s > 0.44) d.bump = (vnoise(q.local[0] * 18 / s, q.local[1] * 18 / s, q.local[2] * 18 / s) - 0.5) * 0.04 * s;
        const wP = sstep(jy[0] - 0.08 * s, jy[0] + 0.06 * s, y);
        const sk = [1, 2, 3].map((k) => sstep(jy[k] + bb, jy[k] - bb, y));
        const w = [1 - sk[0], sk[0] - sk[1], sk[1] - sk[2], sk[2]].map((x) => x * (1 - wP));
        d.w = [[par, wP], ...w.map((x, k) => [BI[id + k], x])];
        return d;
      },
    });
    const foot = L.st[L.st.length - 1];
    const fx = legX(L, 0) * side * s, fz = foot[0] * s;
    if (B.nails)
      for (const k of [-1, 0, 1]) {
        const a = k * 0.6, r = foot[2] * s;
        addGeo(plain, new THREE.SphereGeometry(1, 8, 6).scale(0.022 * s, 0.016 * s, 0.012 * s), new THREE.Matrix4().makeTranslation(fx + Math.sin(a) * r * 1.02, 0.016 * s, fz + Math.cos(a) * r * 1.02), () => ({ col: [0.62, 0.58, 0.5], rough: 0.6, w: [[BI[id + 3], 1]] }));
      }
    if (B.hoof) {
      // the hoof: whole (a horse's) or cloven, its toe sloping forward
      const H = B.hoof;
      const parts = H.cloven ? [-1, 1] : [0];
      for (const c of parts) {
        const r = H.r * s * (H.cloven ? 0.62 : 1), h = H.h * s;
        const g = new THREE.CylinderGeometry(r * 0.8, r, h, 14, 2);
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const yy = p.getY(k) + h / 2;
          p.setZ(k, p.getZ(k) * (H.cloven ? 1.35 : 1.15) + (p.getZ(k) > 0 ? -yy * 0.45 : 0));
        }
        const m = new THREE.Matrix4().makeTranslation(fx + c * H.r * s * 0.42, h / 2, fz + 0.004 * s);
        addGeo(plain, g, m, () => ({ col: sp === 'horse' ? [0.16, 0.14, 0.12] : [0.07, 0.06, 0.055], rough: 0.5, w: [[BI[id + 3], 1]] }));
      }
    } else if (B.paws) {
      const g = new THREE.SphereGeometry(1, 12, 8).scale(0.034 * s, 0.022 * s, 0.05 * s);
      const m = new THREE.Matrix4().makeTranslation(fx, 0.02 * s, fz + 0.015 * s);
      const P0 = [], D0 = [], C0 = [];
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const v = new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)).applyMatrix4(m);
        P0.push(v.x, v.y, v.z);
        const d = coatAt(B, sp, coat, { part: 'paw', th: 0, u: 1, v: v.toArray(), y: 0 }, R);
        d.hair[0] *= 0.4;
        d.w = [[BI[id + 3], 1]];
        D0.push(d);
        C0.push([fx, 0.02 * s, fz + 0.015 * s]);
      }
      finish(hide, P0, D0, Array.from(g.index.array), C0);
    }
  }
  // the tail
  const TL = B.tail;
  const tkeys = TL.pts.map(([z, y], k) => ({ p: at(z, y), rx: TL.r[k] * s, up: TL.r[k] * s, dn: TL.r[k] * s, e: 2 }));
  const nT = tkeys.length;
  for (let k = 0; k < 4; k++) bonePos['tail' + k] = tkeys[Math.min(nT - 1, Math.round((k * (nT - 1)) / 3))].p;
  loft(hide, tkeys, {
    step: 0.03 * s,
    sides: 12,
    lateral: [1, 0, 0],
    cap0: 0.6,
    cap1: 1,
    vert: (q) => {
      const d = coatAt(B, sp, coat, { part: 'tail', ki: q.ki, th: q.th, u: q.u, v: q.local, y: q.local[1] / s }, R);
      if (sp === 'horse') d.hair[0] = TL.hair * (0.6 + 0.6 * sstep(0, 0.3, q.u));
      if (sp === 'sheep') d.bump = (vnoise(q.local[0] * 18 / s, q.local[1] * 18 / s, q.local[2] * 18 / s) - 0.5) * 0.03 * s;
      const f = (q.ki / (nT - 1)) * 3;
      const k0 = Math.min(2, Math.floor(f)), t = f - k0;
      const wh = 1 - sstep(0, 0.4, f);
      d.w = [[BI.hips, wh], [BI['tail' + k0], (1 - t) * (1 - wh)], [BI['tail' + (k0 + 1)], t * (1 - wh)]];
      return d;
    },
  });
  // a horse's mane: long hair lying over the crest to its right side, a forelock
  if (sp === 'horse') {
    patch(hide, torsoRings, A.neck - 0.8, nk - 1, -0.3, 1.35, (u, v) => 0.004 * s + 0.01 * s * Math.sin(Math.PI * v) * (0.4 + 0.6 * u), {
      across: 10,
      vert: (u, v, r) => {
        const d = coatAt(B, sp, coat, { part: 'mane', th: 0, u, v: r.p, y: 1 }, R);
        d.hair[0] = 0.05 * (0.4 + 0.6 * Math.sin(Math.PI * v));
        d.w = torsoW(r.ki);
        return d;
      },
    });
    patch(hide, headRings, 0.3, 1.6, -0.6, 0.6, (u, v) => 0.004 * s + 0.012 * s * Math.sin(Math.PI * v), {
      across: 6,
      vert: (u, v, r) => {
        const d = coatAt(B, sp, coat, { part: 'mane', th: 0, u, v: r.p, y: 1 }, R);
        d.hair[0] = 0.025;
        d.w = [[BI.head, 1]];
        return d;
      },
    });
  }
  // the trunk: its own bones, hanging from the face
  if (B.trunk) {
    const TR = B.trunk;
    const tp = TR.pts.map(([z, y]) => inHead(z, y));
    // (from where it leaves the face it hangs straight down, curving out a little at its tip)
    const t0 = tp[0];
    const pts = tp.map((p, k) => (k === 0 ? p : [0, t0[1] - (TR.pts[0][1] - TR.pts[k][1]) * s * 1.0, t0[2] + (TR.pts[k][0] - TR.pts[0][0]) * s * 0.5]));
    for (let k = 0; k < 4; k++) bonePos['trunk' + k] = pts[k];
    T_trunkTip = [pts[4][0] - pts[3][0], pts[4][1] - pts[3][1], pts[4][2] - pts[3][2]];
    const tkeys = pts.map((p, k) => ({ p, rx: TR.r[k] * s, up: TR.r[k] * s * 0.95, dn: TR.r[k] * s, e: 2 }));
    const nT = tkeys.length;
    loft(hide, tkeys, {
      step: 0.02 * s,
      sides: 14,
      lateral: [1, 0, 0],
      cap0: 0.6,
      cap1: 0.9,
      vert: (q) => {
        const d = coatAt(B, sp, coat, { part: 'trunk', ki: q.ki, th: q.th, u: q.u, v: q.local, y: q.local[1] / s }, R);
        // (its rings: the folds across it)
        d.bump = -Math.max(0, Math.sin(q.u * 140)) * 0.004 * s;
        const f = (q.ki / (nT - 1)) * 3;
        const k0 = Math.min(2, Math.floor(f)), t = f - k0;
        const wh = 1 - sstep(0, 0.35, f);
        d.w = [[BI.head, wh], [BI['trunk' + k0], (1 - t) * (1 - wh)], [BI['trunk' + (k0 + 1)], t * (1 - wh)]];
        return d;
      },
    });
  }
  if (B.tusks)
    for (const side of [1, -1]) {
      const pts = [[0.2, -0.12, 0.085], [0.28, -0.26, 0.1], [0.36, -0.36, 0.1], [0.46, -0.38, 0.085]].map(([z, y, x]) => [x * s * side, 0, 0]).map((_, k) => {
        const [z, y, x] = [[0.2, -0.12, 0.085], [0.28, -0.26, 0.1], [0.36, -0.36, 0.1], [0.46, -0.38, 0.085]][k];
        return inHead(z, y, x * side);
      });
      // (they curve forward and up from the lip: the last point raised)
      pts[2][2] += 0.08 * s;
      pts[3][2] += 0.16 * s;
      pts[3][1] += 0.1 * s;
      tube(plain, pts, (u) => (0.035 - 0.025 * u) * s, (q) => ({ col: mix3([0.78, 0.72, 0.58], [0.94, 0.91, 0.84], q.u), rough: 0.35, w: [[BI.head, 1]] }), 10);
    }
  // a caparison: cloth over the back and down both flanks to a hem (a knight's horse's barding, a war elephant's)
  const drape = (k0, k1, down, col, hem, edge = 1.9) => {
    const sel = torsoRings.filter((r) => r.ki >= k0 && r.ki <= k1);
    const NV = 18;
    const P = [], D = [], C = [], I = [];
    sel.forEach((r) => {
      const pts = [];
      const surf = (th) => {
        const [sx, sy] = shapeAt(r, th);
        const rl = Math.hypot(sx, sy) || 1;
        const k = 1 + (0.012 * s) / rl;
        return [r.p[0] + (r.X.x * sx + r.U.x * sy) * k, r.p[1] + (r.X.y * sx + r.U.y * sy) * k, r.p[2] + (r.X.z * sx + r.U.z * sy) * k];
      };
      const lo = surf(-edge), hi = surf(edge);
      pts.push([lo[0] * 1.04, down, lo[2]]);
      for (let j = 0; j <= NV; j++) pts.push(surf(-edge + (2 * edge * j) / NV));
      pts.push([hi[0] * 1.04, down, hi[2]]);
      for (const p of pts) {
        P.push(...p);
        D.push({ col: p[1] < down + 0.05 * s ? hem : col, rough: 0.85, w: torsoW(r.ki) });
        C.push(r.p);
      }
    });
    const W = NV + 3;
    for (let i = 0; i < sel.length - 1; i++)
      for (let j = 0; j < W - 1; j++) {
        const a = i * W + j, b = (i + 1) * W + j;
        I.push(a, b, a + 1, b, b + 1, a + 1);
      }
    finish(plain, P, D, I, C);
    // (the hem's inside too: the cloth seen from under)
    const I2 = [];
    for (let k = 0; k < I.length; k += 3) I2.push(I[k], I[k + 2], I[k + 1]);
    const cs = C.map((c, k) => [2 * P[k * 3] - c[0], 2 * P[k * 3 + 1] - c[1], 2 * P[k * 3 + 2] - c[2]]);
    finish(plain, P.slice(), D.map((d) => ({ ...d, col: mul3(d.col, 0.6) })), I2, cs);
  };
  if (tack === 'barding') {
    // a knight's horse: the caparison in his colours to the knees, its gold hem; a chanfron on its face
    drape(A.hips - 0.6, A.neck - 0.3, 0.36 * s, [0.1, 0.14, 0.42], [0.78, 0.62, 0.22]);
    patch(plain, headRings, 0.6, 5.2, -0.85, 0.85, () => 0.012 * s, { across: 8, vert: () => ({ col: [0.6, 0.61, 0.64], rough: 0.32, metal: 0.85, w: [[BI.head, 1]] }) });
  }
  if (tack === 'howdah') {
    // a war elephant's red caparison, and on its back the howdah: a tower of timber, its rail
    // crenellated, a canopy pole at each corner (the king and his men ride in it: sim/mounts.js)
    drape(A.hips - 0.3, A.chest + 0.4, 0.42 * s, [0.5, 0.08, 0.06], [0.82, 0.66, 0.24], 2.0);
    const rb = torsoRings.find((r) => r.ki >= A.body + 0.3);
    const floor = rb.p[1] + rb.up + 0.05 * s;
    const cz = rb.p[2];
    const hw = 0.19 * s, hl = 0.24 * s, wall = 0.32 * s;
    const wood = [0.42, 0.27, 0.15], paint = [0.62, 0.12, 0.08], gold = [0.82, 0.66, 0.24];
    const box = (w, h, d, x, y, z, col, rough = 0.7, metal = 0) => addGeo(plain, new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeTranslation(x, y, z), () => ({ col, rough, metal, w: [[BI.body, 1]] }));
    box(2 * hw + 0.04 * s, 0.04 * s, 2 * hl + 0.04 * s, 0, floor - 0.02 * s, cz, wood);
    for (const sx of [-1, 1]) box(0.025 * s, wall, 2 * hl, sx * hw, floor + wall / 2, cz, paint);
    for (const sz of [-1, 1]) box(2 * hw, wall, 0.025 * s, 0, floor + wall / 2, cz + sz * hl, paint);
    for (const sx of [-1, 1]) for (let k = -3; k <= 3; k += 2) box(0.035 * s, 0.05 * s, 0.05 * s, sx * hw, floor + wall + 0.025 * s, cz + (k / 4) * hl, gold, 0.4, 0.6);
    for (const sz of [-1, 1]) for (let k = -2; k <= 2; k += 2) box(0.05 * s, 0.05 * s, 0.035 * s, (k / 3) * hw, floor + wall + 0.025 * s, cz + sz * hl, gold, 0.4, 0.6);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.025 * s, 0.75 * s, 0.025 * s, sx * hw, floor + 0.375 * s, cz + sz * hl, wood);
    box(2 * hw + 0.06 * s, 0.02 * s, 2 * hl + 0.06 * s, 0, floor + 0.75 * s, cz, paint, 0.8);
    // (the girths that hold it on)
    patch(plain, torsoRings, A.body + 0.1, A.body + 0.25, -Math.PI, Math.PI, () => 0.016 * s, { across: 24, vert: (u, v, r) => ({ col: [0.2, 0.12, 0.07], rough: 0.7, w: torsoW(r.ki) }) });
    seats = [[hw * 0.5, floor, cz + hl * 0.5], [-hw * 0.5, floor, cz + hl * 0.5], [hw * 0.5, floor, cz - hl * 0.5], [-hw * 0.5, floor, cz - hl * 0.5]];
  }
  // (a saddle's seat: where a rider sits, his root 0.45 m under it as on a bike's pegs)
  if (sp === 'horse') {
    const r = torsoRings.find((q) => q.ki >= 5.55);
    saddle = [0, r.p[1] + r.up + 0.03 * s, r.p[2]];
    if (tack === 'barding') {
      // the knight's lance (carried upright, couched for a charge: its bone) and his shield, on his side of the horse
      bonePos.lance = [-0.2 * s, saddle[1] + 0.12 * s, saddle[2] + 0.06 * s];
      bonePos.shield = [0.2 * s, saddle[1] + 0.18 * s, saddle[2] + 0.05 * s];
      const lb = bonePos.lance;
      tube(plain, [[lb[0], lb[1], lb[2] - 0.5], [lb[0], lb[1], lb[2] + 0.6], [lb[0], lb[1], lb[2] + 1.8], [lb[0], lb[1], lb[2] + 2.9]], (u) => (u < 0.12 ? 0.025 : u < 0.25 ? 0.05 * (1 - (u - 0.12) * 4) + 0.025 : 0.03 * (1 - u) + 0.008), () => ({ col: [0.55, 0.38, 0.2], rough: 0.6, w: [[BI.lance, 1]] }), 8);
      addGeo(plain, new THREE.ConeGeometry(0.03, 0.18, 8).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(lb[0], lb[1], lb[2] + 2.98), () => ({ col: [0.7, 0.7, 0.72], rough: 0.3, metal: 0.9, w: [[BI.lance, 1]] }));
      addGeo(plain, new THREE.ConeGeometry(0.085, 0.16, 12, 1, true).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(lb[0], lb[1], lb[2] + 0.08), () => ({ col: [0.6, 0.6, 0.62], rough: 0.3, metal: 0.9, w: [[BI.lance, 1]] }));
      const sb = bonePos.shield;
      const sg = new THREE.CylinderGeometry(0.3, 0.02, 0.62, 3, 1).scale(1, 1, 0.12).rotateY(Math.PI / 2);
      const sp2 = sg.attributes.position;
      for (let k = 0; k < sp2.count; k++) sp2.setY(k, sp2.getY(k) * (sp2.getY(k) > 0 ? 0.5 : 1));
      addGeo(plain, sg, new THREE.Matrix4().makeTranslation(sb[0] + 0.03, sb[1], sb[2]), (v) => ({ col: Math.abs(v.z - sb[2]) < 0.04 || Math.abs(v.y - sb[1] - 0.06) < 0.04 ? [0.82, 0.66, 0.24] : [0.1, 0.14, 0.42], rough: 0.5, metal: 0.2, w: [[BI.shield, 1]] }));
    }
  }
  // a cow's udder
  if (sp === 'cattle') {
    const g = new THREE.SphereGeometry(1, 16, 10).scale(0.1 * s, 0.075 * s, 0.12 * s);
    const c = at(-0.34, 0.44);
    const m = new THREE.Matrix4().makeTranslation(...c);
    const P0 = [], D0 = [], C0 = [];
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const v = new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)).applyMatrix4(m);
      P0.push(v.x, v.y, v.z);
      const d = coatAt(B, sp, coat, { part: 'udder', th: 0, u: 0, v: v.toArray(), y: 0.4 }, R);
      d.w = [[BI.hips, 1]];
      D0.push(d);
      C0.push(c);
    }
    finish(hide, P0, D0, Array.from(g.index.array), C0);
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const t = new THREE.CylinderGeometry(0.012 * s, 0.015 * s, 0.05 * s, 8);
      addGeo(plain, t, new THREE.Matrix4().makeTranslation(c[0] + x * 0.045 * s, c[1] - 0.085 * s, c[2] + z * 0.05 * s), () => ({ col: [0.8, 0.52, 0.48], rough: 0.45, w: [[BI.hips, 1]] }));
    }
  }
  // the eyes
  const [ez, eth, er] = B.eye;
  const eyeRing = headRings.reduce((best, r) => (Math.abs(headZ(r.ki) - ez * s) < Math.abs(headZ(best.ki) - ez * s) ? r : best), headRings[0]);
  for (const side of [1, -1]) {
    // (on the head's surface there, set into it)
    const [sx, sy] = shapeAt(eyeRing, eth * side);
    const rl = Math.hypot(sx, sy);
    const k = 1 - (er * s * 0.45) / rl;
    const c = [0, 1, 2].map((i) => eyeRing.p[i] + (eyeRing.X.getComponent(i) * sx + eyeRing.U.getComponent(i) * sy) * k);
    const eyeC = sp === 'fox' ? [0.7, 0.42, 0.08] : [0.05, 0.03, 0.02];
    addGeo(plain, new THREE.SphereGeometry(er * s, 12, 8), new THREE.Matrix4().makeTranslation(...c), () => ({ col: eyeC, rough: 0.06, w: [[BI.head, 1]] }));
    if (sp === 'fox') {
      const dir = v3([0, 1, 2].map((i) => eyeRing.X.getComponent(i) * sx + eyeRing.U.getComponent(i) * sy + eyeRing.T.getComponent(i) * rl * 0.6)).normalize().multiplyScalar(er * s * 0.78);
      const pc = [c[0] + dir.x, c[1] + dir.y, c[2] + dir.z];
      addGeo(plain, new THREE.SphereGeometry(er * s * 0.45, 8, 6).scale(0.45, 1, 0.6), new THREE.Matrix4().makeTranslation(...pc), () => ({ col: [0.02, 0.015, 0.01], rough: 0.05, w: [[BI.head, 1]] }));
    }
  }
  // the nose
  const hz = B.head[B.head.length - 1][0];
  const noseAt = (dz, dy, dx = 0) => new THREE.Matrix4().multiplyMatrices(Mh, new THREE.Matrix4().makeTranslation(dx * s, dy * s, dz * s));
  const nose = (g, m, col, rough = 0.25) => addGeo(plain, g, m, () => ({ col, rough, w: [[BI.head, 0.6], [BI.jaw, 0]].map((x, k) => (k ? x : [BI.head, 1])) }));
  if (B.nose === 'nostrils')
    for (const side of [1, -1]) nose(new THREE.SphereGeometry(1, 10, 6).scale(0.011 * s, 0.018 * s, 0.009 * s), noseAt(hz - 0.035, 0.012, 0.03 * side), [0.06, 0.05, 0.05], 0.4);
  else if (B.nose === 'wet') {
    nose(new THREE.SphereGeometry(1, 16, 8).scale(0.062 * s, 0.04 * s, 0.022 * s), noseAt(hz - 0.005, 0.0), coat === COATS.holstein ? [0.55, 0.38, 0.38] : [0.42, 0.3, 0.28], 0.18);
    for (const side of [1, -1]) nose(new THREE.SphereGeometry(1, 8, 6).scale(0.012 * s, 0.016 * s, 0.01 * s), noseAt(hz + 0.012, 0.005, 0.03 * side), [0.1, 0.07, 0.07], 0.3);
  } else if (B.nose === 'disc') {
    nose(new THREE.CylinderGeometry(0.047 * s, 0.047 * s, 0.012 * s, 18).rotateX(Math.PI / 2), noseAt(hz + 0.006, 0.0), [0.42, 0.33, 0.31], 0.35);
    for (const side of [1, -1]) nose(new THREE.SphereGeometry(1, 8, 6).scale(0.009 * s, 0.013 * s, 0.006 * s), noseAt(hz + 0.013, 0.004, 0.017 * side), [0.06, 0.05, 0.05], 0.4);
  } else if (B.nose === 'pad') nose(new THREE.SphereGeometry(1, 12, 8).scale(0.028 * s, 0.02 * s, 0.016 * s), noseAt(hz - 0.008, 0.008), sp === 'sheep' && coat === COATS.sheepWhite ? [0.42, 0.33, 0.32] : [0.05, 0.045, 0.045], 0.15);
  else if (B.nose === 'tip') nose(new THREE.SphereGeometry(0.022 * s, 12, 8), noseAt(hz - 0.005, 0.005), [0.03, 0.03, 0.03], 0.15);
  // antlers, horns, tusks (plain: bone and horn)
  const horn = (pts, r0, r1, c0, c1, bumps = 0) =>
    tube(plain, pts, (u) => (r0 + (r1 - r0) * u) * (1 + bumps * (u < 0.2 ? 0.25 * vnoise(u * 60, 0, 0) : 0.06 * Math.sin(u * 60))), (q) => ({ col: mix3(c0, c1, sstep(0.3, 1, q.u)), rough: 0.75, w: [[BI.head, 1]] }));
  const hp = (z, y, x) => inHead(z, y, x);
  if (sp === 'deer' && male) {
    for (const side of [1, -1]) {
      const beam = [[0.04, 0.07, 0.04], [0.0, 0.25, 0.11], [-0.07, 0.45, 0.2], [-0.07, 0.62, 0.25], [-0.0, 0.76, 0.27]].map(([z, y, x]) => hp(z, y, x * side));
      // (from the head's frame: up the beam's own way, the antlers above the poll)
      const up = (p, d) => [p[0] + d[0] * s * side, p[1] + d[1] * s, p[2] + d[2] * s];
      horn(beam, 0.03 * s, 0.012 * s, [0.3, 0.22, 0.14], [0.86, 0.8, 0.68], 1);
      const along = (f) => {
        const k = f * (beam.length - 1), i = Math.min(beam.length - 2, Math.floor(k)), t = k - i;
        return mix3(beam[i], beam[i + 1], t);
      };
      const tine = (f, d, len, r) => {
        const p0 = along(f);
        const p1 = up(p0, [d[0] * len * 0.5, d[1] * len * 0.5, d[2] * len * 0.5]);
        const p2 = up(p0, [d[0] * len, d[1] * len + 0.03, d[2] * len]);
        horn([p0, p1, p2], r * s, 0.006 * s, [0.38, 0.28, 0.18], [0.9, 0.86, 0.75]);
      };
      tine(0.1, [0.05, 0.35, 0.95], 0.24, 0.02); // brow
      tine(0.22, [0.1, 0.4, 0.9], 0.18, 0.017); // bez
      tine(0.55, [0.05, 0.5, 0.85], 0.2, 0.016); // trez
      tine(0.9, [0.2, 0.9, 0.4], 0.14, 0.013); // the crown
      tine(0.86, [-0.1, 0.8, -0.6], 0.13, 0.012);
    }
  }
  if (sp === 'cattle' && coat !== COATS.holstein)
    for (const side of [1, -1]) horn([[0.0, 0.05, 0.07], [-0.02, 0.07, 0.15], [-0.06, 0.1, 0.2], [-0.13, 0.13, 0.21]].map(([z, y, x]) => hp(z, y, x * side)), 0.028 * s, 0.006 * s, [0.86, 0.82, 0.7], [0.25, 0.22, 0.18]);
  if (sp === 'sheep' && male)
    for (const side of [1, -1]) {
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const f = k / 14, ph = f * 1.7 * Math.PI, r = 0.11 - 0.05 * f;
        pts.push(hp(0.02 - r * Math.sin(ph) + 0.04 * f, 0.04 + r * Math.cos(ph), (0.06 + 0.06 * f) * side));
      }
      horn(pts, 0.042 * s, 0.012 * s, [0.78, 0.72, 0.6], [0.55, 0.5, 0.42], 0.6);
    }
  if (sp === 'boar') {
    const k = male ? 1 : 0.5;
    for (const side of [1, -1]) horn([[0.38, -0.05, 0.045], [0.37, 0.0, 0.07], [0.34, 0.04 * k, 0.085]].map(([z, y, x]) => hp(z, y, x * side)), 0.013 * s * k, 0.003 * s, [0.9, 0.86, 0.76], [0.95, 0.93, 0.86]);
  }
  // a horse's tack: the saddle cloth, the saddle (pommel, cantle), the girth, the stirrups; the
  // bridle (headpiece, browband, noseband, cheek pieces), the bit and the reins
  if (tack === 'saddle' || tack === 'barding') {
    const cloth = [0.32, 0.06, 0.05], leather = [0.28, 0.15, 0.07], dark = [0.08, 0.05, 0.03];
    const W = (r) => ({ w: torsoW(r.ki) });
    patch(plain, torsoRings, 4.4, 6.5, -1.2, 1.2, () => 0.007 * s, { across: 12, vert: (u, v, r) => ({ col: mix3(cloth, mul3(cloth, 0.7), Math.abs(v - 0.5) > 0.46 ? 1 : 0), rough: 0.9, ...W(r) }) });
    patch(plain, torsoRings, 4.7, 6.25, -0.8, 0.8, (u, v) => 0.016 * s + 0.05 * s * sstep(0.75, 1, u) * Math.sin(Math.PI * v) + 0.035 * s * sstep(0.22, 0, u) * Math.sin(Math.PI * v), { across: 10, vert: (u, v, r) => ({ col: leather, rough: 0.45, ...W(r) }) });
    patch(plain, torsoRings, 5.85, 6.0, -Math.PI, Math.PI, () => 0.004 * s, { across: 24, vert: (u, v, r) => ({ col: dark, rough: 0.6, ...W(r) }) });
    const st = torsoRings.find((r) => r.ki >= 5.45);
    for (const side of [1, -1]) {
      const [sx, sy] = shapeAt(st, (Math.PI / 2) * side * 0.9);
      const top = [st.p[0] + st.X.x * sx + st.U.x * sy, st.p[1] + st.X.y * sx + st.U.y * sy, st.p[2] + st.X.z * sx + st.U.z * sy];
      const bot = [top[0] + side * 0.03 * s, top[1] - 0.34 * s, top[2]];
      tube(plain, [top, mix3(top, bot, 0.5), bot], () => 0.005 * s, () => ({ col: dark, rough: 0.6, w: [[BI.body, 1]] }), 4);
      addGeo(plain, new THREE.TorusGeometry(0.035 * s, 0.006 * s, 6, 14), new THREE.Matrix4().makeTranslation(bot[0], bot[1] - 0.03 * s, bot[2]), () => ({ col: [0.55, 0.55, 0.55], rough: 0.3, metal: 0.8, w: [[BI.body, 1]] }));
    }
    const hb = (k0, k1, th0, th1, across = 16) => patch(plain, headRings, k0, k1, th0, th1, () => 0.004 * s, { across, vert: () => ({ col: dark, rough: 0.55, w: [[BI.head, 1]] }) });
    hb(0.9, 1.1, -Math.PI, Math.PI, 26); // the headpiece behind the ears
    hb(5.1, 5.3, -Math.PI, Math.PI, 26); // the noseband
    hb(1.0, 5.2, 1.35, 1.6, 2); // the cheek pieces
    hb(1.0, 5.2, -1.6, -1.35, 2);
    hb(1.5, 1.6, -0.9, 0.9, 10); // the browband
    // the reins: from the bit to the pommel, hanging
    const bit = (side) => inHead(B.head[5][0] + 0.02, -0.035, 0.05 * side);
    const pom = torsoRings.find((r) => r.ki >= 6.15);
    const pTop = [pom.p[0], pom.p[1] + pom.up + 0.06 * s, pom.p[2]];
    for (const side of [1, -1]) {
      const b0 = bit(side);
      const mid = mix3(b0, pTop, 0.5);
      mid[1] -= 0.12 * s;
      const end = [pTop[0] + 0.03 * s * side, pTop[1], pTop[2]];
      tube(plain, [b0, mix3(b0, mid, 0.5), mid, mix3(mid, end, 0.5), end], () => 0.005 * s, (q) => ({ col: dark, rough: 0.6, w: [[BI.head, 1 - q.u], [BI.chest, q.u]] }), 4);
      addGeo(plain, new THREE.TorusGeometry(0.018 * s, 0.004 * s, 6, 12).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(...b0), () => ({ col: [0.6, 0.6, 0.6], rough: 0.25, metal: 0.9, w: [[BI.head, 1]] }));
    }
  }
  // the materials and the geometry: the fur's shells instanced (at each level of detail a geometry
  // of its own sharing the attributes: as many shells, half, one)
  const hideGeo = hide.geometry(true);
  hideGeo.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: B.shells }, (_, k) => k / Math.max(1, B.shells - 1)), 1));
  const lods = [B.shells, Math.max(2, Math.ceil(B.shells / 2)), 1].map((n) => {
    const g = new THREE.InstancedBufferGeometry();
    for (const [k, v] of Object.entries(hideGeo.attributes)) g.setAttribute(k, v);
    g.setIndex(hideGeo.index);
    g.instanceCount = n;
    return g;
  });
  const plainGeo = plain.geometry(false);
  const box = new THREE.Box3().setFromBufferAttribute(hideGeo.attributes.position);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  sphere.radius *= 1.6;
  for (const g of [...lods, plainGeo]) g.boundingSphere = sphere;
  // the bones' places at rest (rotations none: posed as turns from there)
  const bones = BONES.map((n) => ({ name: n, parent: PARENT[n], pos: bonePos[n] ?? [0, 0, 0] }));
  // the height of its belly over the ground (lying down: the body drops by it)
  let belly = Infinity;
  for (const r of torsoRings) if (r.ki > A.hips && r.ki < A.chest) belly = Math.min(belly, r.p[1] - r.dn);
  T = {
    sp,
    s,
    B,
    bones,
    lods,
    plainGeo,
    hideMat: hideMaterial(B, coat),
    plainMat: plainMaterial(),
    radius: sphere.radius,
    seats,
    saddle,
    trunkTip: T_trunkTip,
    belly,
    width: Math.max(...B.torso.map((r) => r[2])) * s,
  };
  TEMPLATES.set(key, T);
  return T;
}

/* ─────────────────────────────── the materials ─────────────────────────────── */

/** The coat: its colours by vertex, its fur in shells (strands, wool's clumps, a mane's streaks), patches or dapples. */
function hideMaterial(B, coat) {
  const sheen = B.sheen ?? 0.5;
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: B.rough, sheen, sheenRoughness: 0.45, sheenColor: new THREE.Color(...coat.base).lerp(new THREE.Color(1, 0.95, 0.85), 0.55) });
  m.userData.U = null;
  const U = {
    uPatch: { value: new THREE.Color(...coat.stripe) },
    uPattern: { value: (coat.pattern ?? 20) - 20 },
    uDensity: { value: B.density },
    uCurl: { value: B.curl ?? 0 },
    uBump: { value: B.bump ?? 1 },
    uTime: { value: 0 },
    // (the weather on it: render/furShade.js CREATURE_WX, phase 5's)
    uCoatWx: CREATURE_WX,
  };
  patchShader(m, 'beasts:1257', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nattribute vec3 aHair;\nuniform float uTime;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vHair;\n' + COAT_WX_DECL)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vShell = aShell;
vFP = position;
vHair = aHair;
// (the shells out along the normal, at rest; long hair falling; the winter coat longer: uCoatWx.z, sim/animalLife.js)
float hairL = aHair.x * (1.0 + 0.5 * clamp(uCoatWx.z, 0.0, 1.0));
transformed += normal * aShell * hairL;
transformed.y -= aShell * aShell * hairL * (0.25 + 0.9 * aHair.z);
// (long hair, a mane's, a tail's, stirring as it moves and in the air)
transformed.x += aShell * aHair.z * aHair.x * 0.6 * sin(uTime * 2.3 + position.z * 9.0 + position.y * 5.0);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uPatch;
uniform float uPattern, uDensity, uCurl, uBump;
vec3 bumpN(vec3 sp, vec3 sn, vec2 dH, float fd) {
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * sn - g);
}
varying float vShell;
varying vec3 vFP;
varying vec3 vHair;
float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float worley(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + vec3(fh(i + o), fh(i + o + 1.3), fh(i + o + 2.7)) * 0.8 - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // a height over the surface: the muscle's swell (broad), the coat's lie (fine, along the body), veins
  // (a sleek coat: ridged lines); an elephant's (pattern 3) net of creases, deep, and across its legs and trunk
  // (each term faded out where it is finer than a pixel: else its slope is noise, a speckle over the coat)
  float fp = length(fwidth(vFP));
  #define AA(f) (1.0 - smoothstep(0.2, 0.6, (f) * fp))
  float h;
  if (uPattern > 2.5) {
    float n1 = abs(vn(vFP * 16.0) - 0.5), n2 = abs(vn(vFP * vec3(9.0, 60.0, 9.0)) - 0.5);
    h = -0.004 * (1.0 - smoothstep(0.0, 0.05, n1)) * AA(160.0) - 0.003 * (1.0 - smoothstep(0.0, 0.03, n2)) * AA(1000.0) + 0.0015 * vn(vFP * 50.0) * AA(50.0);
  } else {
    // (the muscle's swell only a hint: stronger, its slope lit the coat in blotches, a giraffe's patches on a chestnut)
    h = 0.0016 * vn(vFP * 5.0) * AA(5.0) + 0.0012 * vn(vFP * vec3(40.0, 140.0, 40.0)) * AA(140.0);
    h += 0.0009 * (1.0 - smoothstep(0.0, 0.04, abs(vn(vFP * vec3(7.0, 2.5, 7.0)) - 0.5))) * step(vHair.x, 0.0065) * AA(90.0);
  }
  h *= uBump * (1.0 - vShell);
  normal = bumpN(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * 60.0, faceDirection);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  // the strands: a cell of the surface a strand (a mane's, a tail's drawn out downwards); past the
  // first shell only where it is long enough (wool in clumps)
  vec3 cp = vFP * uDensity;
  if (vHair.z > 0.75) cp *= vec3(1.0, 0.07, 1.0);
  else if (vHair.z > 0.25) cp *= vec3(1.0, 0.4, 1.0);
  vec3 q = floor(cp);
  float len = fh(q);
  if (uCurl > 0.0) len *= 0.3 + 0.95 * vn(vFP * uCurl);
  // (strands finer than a pixel: their hash is noise, a speckle crawling over the coat; there the
  // outer shells go and the strands' shades even out into a smooth, sleek coat)
  float fine = smoothstep(0.35, 1.1, length(fwidth(cp)));
  if (vShell > 0.01 && (len < vShell * 0.9 + 0.08 || vShell > 1.05 - fine)) discard;
  vec3 c = diffuseColor.rgb;
  if (uPattern > 2.5) {
    // an elephant's hide: a net of creases, deeper and across the legs and the trunk
    float n1 = abs(vn(vFP * 16.0) - 0.5), n2 = abs(vn(vFP * vec3(9.0, 60.0, 9.0)) - 0.5);
    float crease = 1.0 - smoothstep(0.0, 0.05, n1) * 0.5 - (1.0 - smoothstep(0.0, 0.03, n2)) * 0.35;
    float fpc = length(fwidth(vFP));
    c *= mix(0.72 + 0.28 * crease + 0.08 * vn(vFP * 90.0), 0.86, smoothstep(0.2, 0.6, 400.0 * fpc));
  } else if (uPattern > 0.5 && uPattern < 1.5) {
    // a Holstein's patches: big, ragged at their edges
    float n = vn(vFP * 2.4 + 3.1) * 0.72 + vn(vFP * 7.5 + 1.7) * 0.28;
    c = mix(c, uPatch, smoothstep(0.5, 0.53, n) * vHair.y);
  } else if (uPattern > 1.5) {
    // a dapple grey: pale rounds in a darker net
    float d = worley(vFP * 10.0);
    c = mix(c * 1.1, c * 0.68, smoothstep(0.28, 0.55, d) * vHair.y);
  }
  // (each strand its own shade; darker at the root)
  c *= mix(0.86 + 0.24 * fh(q + 3.7), 0.98, fine);
  c *= 1.0 - 0.3 * (1.0 - vShell) * step(0.006, vHair.x) * (1.0 - fine);
  diffuseColor.rgb = c;
}`,
      )
      .replace('#include <common>', '#include <common>\n' + COAT_WX_DECL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + coatWeather('vShell'));
  });
  m.customProgramCacheKey = () => 'beast-hide-v4';
  m.userData.U = U;
  return m;
}

/** The plain parts: colours, roughness and metalness by vertex. */
function plainMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true });
  patchShader(m, 'beasts:1378', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPlain;\nvarying vec2 vPlain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlain = aPlain;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlain;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vPlain.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vPlain.y;');
  });
  m.customProgramCacheKey = () => 'beast-plain-v1';
  return m;
}

/* ─────────────────────────────── one of them ─────────────────────────────── */

const IDENTITY = new THREE.Matrix4();

/** One animal's figure: its skeleton over the shared geometry (render/animals.js AnimalRenderer). */
export function buildBeast(species, coatName, size = 1, a = {}) {
  const S = SPECIES[species];
  const coat = COATS[coatName] ? coatName : S.coats[0];
  const T = template(species, coat, !!a.male, a.tack === true ? 'saddle' : a.tack || (a.howdah ? 'howdah' : 0));
  const root = new THREE.Group();
  root.scale.setScalar(size);
  const bones = T.bones.map((b) => {
    const o = new THREE.Bone();
    o.name = b.name;
    return o;
  });
  const by = Object.fromEntries(bones.map((o) => [o.name, o]));
  T.bones.forEach((b, k) => {
    const o = bones[k];
    const pp = b.parent ? T.bones.find((x) => x.name === b.parent).pos : [0, 0, 0];
    o.position.set(b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]);
    o.userData.rest = o.position.clone();
    (b.parent ? by[b.parent] : root).add(o);
  });
  const inv = T.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2]));
  const skeleton = new THREE.Skeleton(bones, inv);
  const hide = new THREE.SkinnedMesh(T.lods[0], T.hideMat);
  const plain = new THREE.SkinnedMesh(T.plainGeo, T.plainMat);
  for (const m of [hide, plain]) {
    m.bind(skeleton, IDENTITY);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.shared = true;
    root.add(m);
    cullSkinned(m, { pad: 0.05, hair: { attr: 'aHair', k: 3.5 } }); // (by its bones; the hair's shells stand off the hide: render/culling.js)
  }
  const F = {
    kind: 'beast',
    beast: true,
    species,
    root,
    b: by,
    s: T.s,
    T,
    phase: (a.seed ?? Math.random()) % 1,
    merged: [hide, plain],
    shells: [],
    casters: [hide, plain],
    details: [],
    cullR: T.radius * size,
    skeleton,
  };
  F.setLod = (lod) => {
    hide.geometry = T.lods[Math.min(2, lod)];
    hide.castShadow = plain.castShadow = lod < 2;
  };
  return F;
}

/* ─────────────────────────────── the gaits and acts ─────────────────────────────── */

// the legs' phases (of the stride) and how long a foot is down (duty), how far the legs swing (A, rad), how much they fold
const GAITS = {
  walk: { off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, duty: 0.62, A: 0.3, fold: 0.75 },
  trot: { off: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, duty: 0.44, A: 0.36, fold: 1 },
  canter: { off: { LH: 0, RH: 0.3, LF: 0.3, RF: 0.6 }, duty: 0.4, A: 0.48, fold: 1.1 },
  gallop: { off: { LH: 0, RH: 0.1, LF: 0.48, RF: 0.58 }, duty: 0.32, A: 0.6, fold: 1.2 },
  // an elephant's fast walk: still a foot or two down, its legs swinging further
  amble: { off: { LH: 0, LF: 0.22, RH: 0.5, RF: 0.72 }, duty: 0.5, A: 0.34, fold: 1 },
};
// strides (in shoulder heights)
const STRIDE = { walk: 1.0, trot: 1.55, canter: 2.0, gallop: 3.1, amble: 1.35 };
// how far down each lowers its neck to graze
// (neck, its upper half, the head, the chest pitched down: the nose to the ground; render-checked)
const GRAZE = { horse: [1.5, 0.4, -1.6, 0], deer: [1.9, 0.4, -1.6, 0], cattle: [1.3, 0.4, -1.6, 0.2], sheep: [1.85, 0, -1.6, 0.2], boar: [0.6, 0.1, 0.1, 0], fox: [1.95, 0.5, -1.6, 0.2] };

function legCycle(F, id, p, G, k = 1) {
  const front = id[1] === 'F';
  const b = F.b;
  let th, f = 0;
  if (p < G.duty) th = G.A * (1 - (2 * p) / G.duty);
  else {
    const u = (p - G.duty) / (1 - G.duty);
    const e = u * u * (3 - 2 * u);
    th = G.A * (-1 + 2 * e);
    f = Math.sin(Math.PI * u);
  }
  const fk = G.fold * f * k * (F.T.B.fold ?? 1);
  if (front) {
    b[id + 0].rotation.x = -th;
    b[id + 1].rotation.x = -0.3 * fk;
    b[id + 2].rotation.x = 1.45 * fk;
    b[id + 3].rotation.x = 0.7 * fk;
  } else {
    b[id + 0].rotation.x = -th * 0.9;
    b[id + 1].rotation.x = 0.55 * fk;
    b[id + 2].rotation.x = -1.0 * fk;
    b[id + 3].rotation.x = 0.85 * fk;
  }
}

/** Fold its legs under it (lying down, kneeling): fore and hind, k how far. */
function foldLegs(F, k = 1, cocked = false) {
  const b = F.b;
  for (const id of LEGS) {
    const front = id[1] === 'F';
    const side = id[0] === 'L' ? 1 : -1;
    if (front) {
      b[id + 0].rotation.x = 0.45 * k;
      b[id + 1].rotation.x = -1.2 * k;
      b[id + 2].rotation.x = 2.5 * k;
      b[id + 3].rotation.x = 0.6 * k;
    } else {
      b[id + 0].rotation.x = -1.25 * k;
      b[id + 0].rotation.z = (cocked ? 0.25 : 0.12) * side * k;
      b[id + 1].rotation.x = 2.3 * k;
      b[id + 2].rotation.x = -2.2 * k;
      b[id + 3].rotation.x = 0.7 * k;
    }
  }
}

const _iv = new THREE.Matrix4();
const _P = new THREE.Vector3();
const _Tp = new THREE.Vector3();
const _G = new THREE.Vector3();
/**
 * An elephant's trunk: down to the grass, curled up to its mouth with what it has pulled, raised
 * and out when it trumpets or charges (a few rounds of cyclic coordinate descent, each joint bent
 * in the trunk's own plane towards the target); otherwise hanging, swinging.
 */
function poseTrunk(F, a, anim, t) {
  const b = F.b, s = F.s;
  const chain = [b.trunk0, b.trunk1, b.trunk2, b.trunk3];
  const seed = a.seed ?? 0;
  const sw = Math.sin(t * 0.9 + seed * 7);
  let G = null;
  const P0 = F.T.bones.find((x) => x.name === 'trunk0').pos;
  if (anim === 'graze' || anim === 'eat' || anim === 'root') G = Math.sin(t * 0.6 + seed * 5) > 0.45 ? [0, P0[1] - 0.06 * s, P0[2] + 0.04 * s] : [0.08 * s * sw, 0.03 * s, 0.75 * s];
  else if (anim === 'alert' || anim === 'trumpet' || anim === 'call' || anim === 'charge' || anim === 'rear') G = [0, 1.3 * s, 0.95 * s];
  if (!G) {
    chain.forEach((o, k) => {
      o.rotation.x += 0.06 * (k + 1) * Math.sin(t * 0.7 + seed * 3 - k * 0.6) + (k === 3 ? 0.25 : 0);
      o.rotation.z = 0.07 * sw * (k + 1);
    });
    return;
  }
  F.root.updateMatrixWorld(true);
  _iv.copy(F.root.matrixWorld).invert();
  _G.set(G[0], G[1], G[2]);
  const tip = F.T.trunkTip;
  for (let it = 0; it < 4; it++)
    for (let j = 3; j >= 0; j--) {
      const o = chain[j];
      o.updateMatrixWorld(true);
      _P.setFromMatrixPosition(o.matrixWorld).applyMatrix4(_iv);
      _Tp.set(tip[0], tip[1], tip[2]).applyMatrix4(chain[3].matrixWorld).applyMatrix4(_iv);
      let d = Math.atan2(_G.y - _P.y, _G.z - _P.z) - Math.atan2(_Tp.y - _P.y, _Tp.z - _P.z);
      while (d > Math.PI) d -= TAU;
      while (d < -Math.PI) d += TAU;
      o.rotation.x = Math.max(-1.7, Math.min(1.7, o.rotation.x + d * 0.7));
    }
  for (let k = 0; k < 4; k++) chain[k].rotation.z = 0.04 * sw * (k + 1);
}

/** Pose figure F for animal a at time t (dt since the last). */
export function poseBeast(F, a, t, dt) {
  const b = F.b;
  const s = F.s;
  const sp = F.species;
  if (F.T.hideMat.userData.U) F.T.hideMat.userData.U.uTime.value = t;
  for (const o of Object.values(b)) {
    o.rotation.set(0, 0, 0);
    o.position.copy(o.userData.rest);
  }
  const v = a.speed ?? 0;
  const anim = a.anim ?? 'stand';
  const gait = gaitOf(sp, v);
  const moving = gait !== 'stand' && anim !== 'jump' && anim !== 'pounce';
  if (moving) F.phase = (F.phase + (v * dt) / (STRIDE[gait] * s * (a.size ?? 1))) % 1;
  const ph = TAU * F.phase;
  const seed = a.seed ?? 0;
  const flexy = sp === 'deer' || sp === 'fox' || sp === 'boar';
  // the tail: hanging, swishing (a horse, a cow: the flies), up in flight (a deer's white flag, a boar's)
  const swish = Math.sin(t * 1.3 + seed * 9);
  b.tail0.rotation.z = (sp === 'horse' || sp === 'cattle' ? 0.25 : 0.08) * swish;
  b.tail1.rotation.z = 0.15 * Math.sin(t * 1.3 + seed * 9 - 0.7);
  b.tail2.rotation.z = 0.12 * Math.sin(t * 1.3 + seed * 9 - 1.4);
  // (a cow's or a horse's swat at the flies on its hindquarters: the simulation's swing, sim/insects.js a.tailSwish; the tip lags and whips)
  if (Number.isFinite(a.tailSwish)) {
    const k = a.swat ? 1 : 0.6;
    b.tail0.rotation.z = a.tailSwish;
    b.tail1.rotation.z = a.tailSwish * 0.55 * k + (1 - k) * b.tail1.rotation.z;
    b.tail2.rotation.z = a.tailSwish * 0.45 * k + (1 - k) * b.tail2.rotation.z;
    if (a.swat) b.tail0.rotation.x += 0.35 * Math.abs(a.tailSwish); // (lifted off the hocks as it swings)
  }
  // the ears: now and then a flick
  const flick = Math.max(0, Math.sin(t * 0.7 + seed * 13)) ** 8;
  b.earL.rotation.z = 0.3 * flick;
  b.earR.rotation.z = -0.3 * Math.max(0, Math.sin(t * 0.6 + seed * 7)) ** 8;
  if (moving) {
    const G = GAITS[gait] ?? GAITS.walk;
    for (const id of LEGS) legCycle(F, id, (F.phase + G.off[id]) % 1, G, anim === 'stalk' ? 0.6 : 1);
    if (gait === 'walk') {
      b.body.position.y -= 0.01 * s * Math.abs(Math.cos(2 * ph));
      b.neck.rotation.x += 0.06 * Math.sin(2 * ph);
    } else if (gait === 'trot') {
      b.body.position.y += 0.018 * s * Math.sin(2 * ph);
      b.tail0.rotation.x += 0.2;
    } else if (gait === 'canter') {
      b.body.rotation.x = 0.07 * Math.sin(ph);
      b.neck.rotation.x += -0.12 * Math.sin(ph + 0.6);
      b.tail0.rotation.x += 0.35;
    } else {
      b.body.rotation.x = 0.06 * Math.sin(ph);
      b.body.position.y += 0.045 * s * Math.max(0, Math.sin(ph + 1.2));
      if (flexy) {
        b.chest.rotation.x = 0.12 * Math.sin(ph + 0.4);
        b.hips.rotation.x = -0.14 * Math.sin(ph + 0.4);
      }
      b.neck.rotation.x += 0.18 - 0.14 * Math.sin(ph + 0.8);
      b.tail0.rotation.x += sp === 'fox' ? 0.9 : 0.55;
      b.earL.rotation.x = b.earR.rotation.x = -0.6;
    }
    if (a.fear) {
      if (sp === 'deer') b.tail0.rotation.x += 1.1;
      if (sp === 'boar') b.tail0.rotation.x += 1.6;
      b.earL.rotation.x = b.earR.rotation.x = -0.5;
    }
  }
  const [gn, gn2, gh, gc] = GRAZE[sp] ?? GRAZE.horse;
  switch (anim) {
    case 'graze':
    case 'root':
    case 'eat':
    case 'sniff': {
      const k = anim === 'sniff' && sp !== 'fox' ? 0.6 : 1;
      b.neck.rotation.x += gn * k;
      b.neck2.rotation.x += gn2 * k;
      b.head.rotation.x += gh * k;
      b.chest.rotation.x += gc * k;
      if (!moving) {
        // (the fore legs a little apart and forward, one ahead)
        b.LF0.rotation.x = -0.2 - (anim === 'graze' ? 0.08 : 0);
        b.RF0.rotation.x = -0.2;
        b.LF0.rotation.z = 0.1;
        b.RF0.rotation.z = -0.1;
      }
      if (anim === 'root') {
        b.neck.rotation.x += 0.2;
        b.head.rotation.x += 0.25 + 0.2 * Math.sin(t * 5);
        b.head.rotation.y = 0.15 * Math.sin(t * 2.3);
      } else if (anim === 'sniff') b.head.rotation.z = 0.25 * Math.sin(t * 0.8); // (head cocked, listening)
      b.jaw.rotation.x = 0.12 * Math.max(0, Math.sin(t * 8.5));
      b.earL.rotation.z += 0.25;
      b.earR.rotation.z -= 0.25;
      break;
    }
    case 'look':
    case 'alert': {
      b.neck.rotation.x -= 0.22;
      b.head.rotation.x += 0.12;
      b.earL.rotation.x = b.earR.rotation.x = 0.25;
      b.earL.rotation.z = b.earR.rotation.z = 0;
      if (anim === 'alert' && sp === 'deer') {
        b.tail0.rotation.x += 0.6;
        // a fore foot stamped
        const st = Math.max(0, Math.sin(t * 3 + seed * 5));
        b.LF2.rotation.x = 1.2 * st ** 4;
        b.LF0.rotation.x = -0.15 * st ** 4;
      }
      if (sp === 'fox') b.tail0.rotation.x += 0.2;
      break;
    }
    case 'lie':
    case 'ruminate': {
      b.body.position.y -= F.T.belly * 0.93;
      b.body.rotation.z = 0.1;
      foldLegs(F, 1);
      b.neck.rotation.x -= 0.12;
      b.head.rotation.x += 0.1;
      if (anim === 'ruminate') {
        b.jaw.rotation.x = 0.08 * Math.max(0, Math.sin(t * 5));
        b.jaw.rotation.y = 0.06 * Math.sin(t * 5);
      }
      if (sp === 'fox') {
        // curled up, its brush round its nose
        b.neck.rotation.y = 0.9;
        b.neck.rotation.x += 0.5;
        b.tail0.rotation.y = 0.9;
        b.tail1.rotation.y = 0.7;
      }
      break;
    }
    case 'sit': {
      // (a fox): on its haunches, the fore legs straight
      b.body.rotation.x = -0.55;
      b.body.position.y -= 0.16 * s;
      b.LH0.rotation.x = b.RH0.rotation.x = -1.05;
      b.LH1.rotation.x = b.RH1.rotation.x = 1.6;
      b.LH2.rotation.x = b.RH2.rotation.x = -1.5;
      b.LF0.rotation.x = b.RF0.rotation.x = 0.5;
      b.neck.rotation.x += 0.35;
      b.tail0.rotation.x += 0.3;
      break;
    }
    case 'doze': {
      // a horse resting a hind leg, head low, ears lopped
      b.neck.rotation.x += 0.45;
      b.RH0.rotation.x = 0.05;
      b.RH1.rotation.x = 0.15;
      b.RH2.rotation.x = -0.35;
      b.RH3.rotation.x = 0.8;
      b.body.rotation.z = -0.025;
      b.earL.rotation.z += 0.5;
      b.earR.rotation.z -= 0.5;
      break;
    }
    case 'call': {
      // a stag's bellow: neck out, nose up, mouth wide
      const k = Math.min(1, ((t * 2) % 7) / 1.2);
      b.neck.rotation.x -= 0.15 * k;
      b.neck2.rotation.x -= 0.2 * k;
      b.head.rotation.x -= 0.55 * k;
      b.jaw.rotation.x = 0.45 * k;
      break;
    }
    case 'charge': {
      b.neck.rotation.x += 0.3;
      b.head.rotation.x += 0.15;
      b.earL.rotation.x = b.earR.rotation.x = -0.7;
      break;
    }
    case 'gore': {
      b.head.rotation.x -= 0.5;
      b.neck.rotation.x -= 0.2;
      break;
    }
    case 'stalk': {
      // low, slow, the head level and forward, ears pricked
      b.body.position.y -= 0.12 * s;
      for (const id of ['LF', 'RF']) (b[id + 1].rotation.x -= 0.35), (b[id + 2].rotation.x += 0.45);
      for (const id of ['LH', 'RH']) (b[id + 0].rotation.x -= 0.3), (b[id + 1].rotation.x += 0.55), (b[id + 2].rotation.x -= 0.3);
      b.neck.rotation.x += 0.45;
      b.head.rotation.x -= 0.2;
      b.earL.rotation.x = b.earR.rotation.x = 0.3;
      break;
    }
    case 'crouch': {
      b.body.position.y -= 0.22 * s;
      for (const id of ['LF', 'RF']) (b[id + 1].rotation.x -= 0.7), (b[id + 2].rotation.x += 1.0);
      for (const id of ['LH', 'RH']) (b[id + 0].rotation.x -= 0.7), (b[id + 1].rotation.x += 1.2), (b[id + 2].rotation.x -= 0.8);
      b.neck.rotation.x += 0.4;
      b.earL.rotation.x = b.earR.rotation.x = -0.6;
      break;
    }
    case 'jump':
    case 'pounce': {
      // in the air: a deer's, a horse's leap, its legs tucked; a fox's mousing jump, up and nose down onto it
      const f = a.leapF ?? 0.5;
      if (anim === 'pounce') {
        b.body.rotation.x = -0.7 + 1.9 * f;
        for (const id of ['LF', 'RF']) (b[id + 0].rotation.x = -0.9 + 0.4 * f), (b[id + 2].rotation.x = 0.2);
        for (const id of ['LH', 'RH']) (b[id + 0].rotation.x = 0.6 - 0.3 * f), (b[id + 2].rotation.x = -0.2);
        b.neck.rotation.x += 0.3 * f;
        b.tail0.rotation.x += 0.6;
      } else {
        b.body.rotation.x = -0.25 + 0.5 * f;
        for (const id of ['LF', 'RF']) (b[id + 0].rotation.x = -0.7), (b[id + 2].rotation.x = 1.8);
        for (const id of ['LH', 'RH']) (b[id + 0].rotation.x = 0.5), (b[id + 2].rotation.x = -0.6);
      }
      break;
    }
    case 'rear': {
      // a horse shying: up on its hind legs, fore legs folded, head up
      b.body.rotation.x = -0.75;
      b.body.position.y += 0.12 * s;
      for (const id of ['LF', 'RF']) (b[id + 0].rotation.x = -0.5), (b[id + 1].rotation.x = -0.4), (b[id + 2].rotation.x = 1.6);
      for (const id of ['LH', 'RH']) (b[id + 0].rotation.x = 0.55), (b[id + 1].rotation.x = 0.4), (b[id + 2].rotation.x = -0.5);
      b.neck.rotation.x -= 0.3;
      b.earL.rotation.x = b.earR.rotation.x = -0.7;
      break;
    }
    case 'dead': {
      // on its side (the renderer lays it over), legs out, neck out
      for (const id of LEGS) b[id + 0].rotation.x = id[1] === 'F' ? -0.25 : 0.2;
      b.neck.rotation.x -= 0.2;
      b.head.rotation.x -= 0.3;
      b.jaw.rotation.x = 0.1;
      break;
    }
    case 'trumpet': {
      // an elephant trumpeting: head up, ears spread, the trunk raised
      b.neck.rotation.x -= 0.25;
      b.head.rotation.x -= 0.2;
      b.jaw.rotation.x = 0.3;
      break;
    }
    default:
      if (!moving && sp !== 'elephant') b.head.rotation.y = 0.15 * Math.sin(t * 0.3 + seed * 5);
      if (!moving) {
        // (never quite still: the weight shifting, the head and neck moving)
        b.neck.rotation.x += 0.05 * Math.sin(t * 0.37 + seed * 3);
        b.body.rotation.z = 0.012 * Math.sin(t * 0.23 + seed * 11);
        b.head.rotation.x += 0.04 * Math.sin(t * 0.51 + seed * 2);
      }
  }
  if (sp === 'elephant') {
    // its ears: fanned slowly (cooling), spread wide when alert, trumpeting or charging, back in flight
    const wide = anim === 'alert' || anim === 'trumpet' || anim === 'charge' || anim === 'look';
    const flap = wide ? 0.75 + 0.08 * Math.sin(t * 3) : a.fear && moving ? -0.15 : 0.18 + 0.22 * Math.max(0, Math.sin(t * 1.2 + seed * 4)) ** 2;
    b.earL.rotation.set(0, flap, 0);
    b.earR.rotation.set(0, -flap, 0);
    poseTrunk(F, a, anim, t);
  }
  // a knight's lance and shield: on his horse's frame while he rides it; the lance upright, couched (level) in a charge
  const armed = !!a.rider && a.tack === 'barding';
  b.lance.scale.setScalar(armed && a.lance !== false ? 1 : 1e-4);
  b.shield.scale.setScalar(armed ? 1 : 1e-4);
  if (armed) b.lance.rotation.x = a.lance === 'couched' ? 0.04 : -1.32;
}

/** The ears, tail, a ridden horse's: how far down its lying body drops, for a test (and the lift of one dead on its side). */
export const beastLift = (F) => F.T.width;
export { BODIES };
