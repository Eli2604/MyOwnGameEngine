/**
 * The ICT-FaceKit head (AAA-1, step A5, WP-HEAD) into the engine's format: the library object
 * public/library/objects/anatomy/heads/ict-face/ (head.json, head.bin, LICENSE.txt, entry.json), read by
 * src/operator/ictHead.js.
 *
 * Source: the ICT Face Model Light (USC Institute for Creative Technologies, MIT licence: its LICENSE kept beside the
 * files), github.com/USC-ICT/ICT-FaceKit at the commit PIN below: FaceXModel/generic_neutral_mesh.obj (26 719 vertices),
 * its 53 expression shapes (ARKit-style names, `_L`/`_R` for the sides) and its 100 identity modes (PCA of light-stage
 * scans, each about one standard deviation). The files are fetched into a cache folder (not the repo) and only what the
 * engine draws is written: no install, no offline program (decision D7).
 *
 * What it does:
 *  1. keeps the face, the back of the head and neck, the mouth and eye sockets, the gums and tongue, the teeth, the
 *     eyeballs and the lashes (the lacrimal fluid, the eye blend and occlusion shells are Unreal's shader's: left out);
 *  2. fits it to the rig's head (operator/faceRig.js FC, head-local metres: x to his left, y up, z forward): the
 *     eyeballs' middles (a sphere fitted to each sclera) on FC.E, the scale by the eyes' spacing; below the eyes the
 *     face stretched in y so the mouth's line (the inner lips' middle) is on FC.MY, where the shader paints the lips;
 *  3. the expression shapes as sparse deltas (int16) with their normals' deltas (int8); the eyes' look shapes without
 *     the eyeballs' own move (the vertex shader turns the eyeballs by the gaze);
 *  4. the first MODES identity modes, dense (int8, a step each);
 *  5. the look: the default man's identity (LOOK_TARGETS: a lean, bald adult man, a strong brow ridge, high
 *     cheekbones, deep-set eyes, a defined jaw and chin, a muscular neck), a ridge least-squares fit of the modes to
 *     those moves, each coefficient within ±LIMIT standard deviations;
 *  6. the face sliders behind identity (sim/faceSculpt.js: the nose, cheekbones, jaw, chin, ears, forehead, face
 *     width): for each, the modes' combination nearest the slider's own field (operator/faceRig.js faceShape) over the
 *     skin; kept where it explains at least FIT_MIN of it (else the slider stays the shader's field on this head too).
 *
 *   node tools/authoring/ictHead.mjs [--cache <dir>] [--modes 32]   (the cache: <os tmp>/ict-facekit by default)
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FC, faceShape } from '../../src/operator/faceRig.js';
import { FX_N } from '../../src/sim/faceSculpt.js';
import { ICT_PARTS, ICT_SLIDERS, ICT_KEEP, ICT_TEETH, ICT_LANDMARKS } from '../../src/operator/ictHead.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'public/library/objects/anatomy/heads/ict-face');
const PIN = 'da5f95a607f5e6b37755b38d3385d7f2853732e5';
const RAW = `https://raw.githubusercontent.com/USC-ICT/ICT-FaceKit/${PIN}/`;
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const CACHE = arg('--cache', path.join(tmpdir(), 'ict-facekit'));
const MODES = +arg('--modes', 32);
/** How far a fitted coefficient may go (standard deviations of the scans). */
const LIMIT = 2.5;
/** A slider's identity combination is kept when it explains this much of the slider's field. */
const FIT_MIN = 0.35;

/**
 * The default man's look (the user's reference, 2026-12-23: a lean, bald adult man; the picture itself not used, its
 * licence unknown): [what, where (front x y | side y z | below x z: the skin's vertex there, head-local m), its coordinates,
 * the axis moved (0 x out, 1 y up, 2 z forward), by (m), its weight, mirrored to his other side (default yes)].
 * Tuned by the converter's renders (front, side, three-quarter): lean cheeks and jowls, a tight line under the jaw.
 */
const LOOK_TARGETS = [
  ['brow ridge', 'front', 0.012, 0.041, 2, 0.0032, 2], ['brow ridge', 'front', 0.025, 0.041, 2, 0.0032, 2], ['brow ridge', 'front', 0.038, 0.041, 2, 0.0028, 2],
  ['glabella', 'front', 0, 0.035, 2, 0.0022, 2, false],
  ['deep-set eyes: the upper lid back', 'front', 0.031, 0.028, 2, -0.0018, 1.5], ['deep-set eyes: the inner corner back', 'front', 0.016, 0.016, 2, -0.001, 1],
  ['cheekbone out', 'side', 0.0, 0.05, 0, 0.0025, 2], ['cheekbone forward', 'front', 0.048, -0.002, 2, 0.0022, 2],
  ['lean: the cheek hollow', 'front', 0.045, -0.04, 2, -0.004, 2.5], ['lean: the cheek narrower', 'side', -0.04, 0.04, 0, -0.003, 2],
  ['lean: no jowl', 'front', 0.045, -0.07, 2, -0.004, 2.5], ['lean: the jowl narrower', 'side', -0.07, 0.05, 0, -0.003, 2],
  ['the jaw angle out', 'side', -0.075, -0.005, 0, 0.004, 2], ['the jaw angle up', 'side', -0.085, 0.0, 1, 0.003, 1],
  ['under the chin up', 'below', 0, 0.05, 1, 0.005, 2.5, false], ['under the jaw up', 'below', 0.035, 0.03, 1, 0.005, 2.5],
  ['the throat back under the chin', 'front', 0, -0.12, 2, -0.006, 2, false],
  ['chin forward', 'front', 0, -0.092, 2, 0.004, 2, false], ['chin square', 'front', 0.016, -0.094, 0, 0.0015, 1],
  ['nasolabial fold flatter', 'front', 0.03, -0.035, 2, -0.001, 1],
  ['a muscular neck', 'side', -0.15, -0.01, 0, 0.005, 2],
  ['the nose bridge', 'front', 0, 0.012, 2, 0.0012, 1, false], ['the crown kept', 'front', 0, 0.09, 2, 0, 1, false], ['the crown kept', 'front', 0, 0.11, 2, 0, 1, false],
];

export const EXPRESSIONS = [
  'browDown_L', 'browDown_R', 'browInnerUp_L', 'browInnerUp_R', 'browOuterUp_L', 'browOuterUp_R', 'cheekPuff_L', 'cheekPuff_R',
  'cheekRaiser_L', 'cheekRaiser_R', 'cheekSquint_L', 'cheekSquint_R', 'eyeBlink_L', 'eyeBlink_R', 'eyeLookDown_L', 'eyeLookDown_R',
  'eyeLookIn_L', 'eyeLookIn_R', 'eyeLookOut_L', 'eyeLookOut_R', 'eyeLookUp_L', 'eyeLookUp_R', 'eyeSquint_L', 'eyeSquint_R',
  'eyeWide_L', 'eyeWide_R', 'jawForward', 'jawLeft', 'jawOpen', 'jawRight', 'mouthClose', 'mouthDimple_L', 'mouthDimple_R',
  'mouthFrown_L', 'mouthFrown_R', 'mouthFunnel', 'mouthLeft', 'mouthLowerDown_L', 'mouthLowerDown_R', 'mouthPress_L',
  'mouthPress_R', 'mouthPucker', 'mouthRight', 'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper',
  'mouthSmile_L', 'mouthSmile_R', 'mouthStretch_L', 'mouthStretch_R', 'mouthUpperUp_L', 'mouthUpperUp_R', 'noseSneer_L', 'noseSneer_R',
];

/* ------------------------------------------------------------------ the files */

async function fetchTo(rel) {
  const p = path.join(CACHE, rel);
  if (existsSync(p)) return p;
  mkdirSync(path.dirname(p), { recursive: true });
  const r = await fetch(RAW + rel);
  if (!r.ok) throw new Error(`${rel}: ${r.status}`);
  writeFileSync(p, Buffer.from(await r.arrayBuffer()));
  return p;
}
/** Every vertex position of an OBJ's text, in file order ('v' lines; written by qwen2.5-coder:7b, WP-HEAD). */
export function objVertices(text) {
  const vertices = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('v ')) {
      const parts = line.trim().split(/\s+/);
      vertices.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    }
  }
  return new Float64Array(vertices);
}
/** The OBJ's faces (1-based 'f' indices, any slashes) as triangles (a fan each), 0-based. */
function objTriangles(text) {
  const T = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('f ')) continue;
    const v = line.slice(2).trim().split(/\s+/).map((s) => parseInt(s, 10) - 1);
    for (let k = 1; k + 1 < v.length; k++) T.push(v[0], v[k], v[k + 1]);
  }
  return T;
}
const readObj = async (name) => objVertices(readFileSync(await fetchTo('FaceXModel/' + name + '.obj'), 'utf8'));

/* ------------------------------------------------------------------ small maths */

/** A linear system solved in place (Gaussian elimination, partial pivots). */
function solve(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}
/** A sphere through points (algebraic least squares): → { c, r }. */
function sphereFit(P, i0, i1) {
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0];
  for (let i = i0; i < i1; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const row = [2 * x, 2 * y, 2 * z, 1], rhs = x * x + y * y + z * z;
    for (let a = 0; a < 4; a++) {
      b[a] += row[a] * rhs;
      for (let c = 0; c < 4; c++) A[a][c] += row[a] * row[c];
    }
  }
  const s = solve(A, b);
  return { c: s.slice(0, 3), r: Math.sqrt(s[3] + s[0] * s[0] + s[1] * s[1] + s[2] * s[2]) };
}
/** Ridge least squares: min |J c − t|² w + λ|c|² over the modes (J rows: [coefficients…]). */
function ridge(J, t, w, lambda, K) {
  const A = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => (i === j ? lambda : 0)));
  const b = new Array(K).fill(0);
  for (let r = 0; r < J.length; r++) {
    const row = J[r], wr = w ? w[r] : 1;
    for (let i = 0; i < K; i++) {
      if (!row[i]) continue;
      b[i] += wr * row[i] * t[r];
      for (let j = 0; j < K; j++) A[i][j] += wr * row[i] * row[j];
    }
  }
  return solve(A, b);
}
/** Area-weighted vertex normals of a triangle list. */
function normals(P, T, n) {
  const N = new Float64Array(n * 3);
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) (N[k] += nx), (N[k + 1] += ny), (N[k + 2] += nz);
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
    N[i * 3] /= l;
    N[i * 3 + 1] /= l;
    N[i * 3 + 2] /= l;
  }
  return N;
}

/* ------------------------------------------------------------------ the build */

const blocks = [];
let bytes = 0;
/** A typed array into head.bin, 4-byte aligned: → its block { o, type, n }. */
function put(arr, type) {
  bytes = (bytes + 3) & ~3;
  const b = { o: bytes, type, n: arr.length };
  blocks.push([bytes, arr]);
  bytes += arr.byteLength;
  return b;
}

async function main() {
  await fetchTo('LICENSE');
  const neutralText = readFileSync(await fetchTo('FaceXModel/generic_neutral_mesh.obj'), 'utf8');
  const N0 = objVertices(neutralText);
  const T0 = objTriangles(neutralText);
  const n0 = N0.length / 3;
  if (n0 !== 26719) throw new Error('the neutral mesh: ' + n0 + ' vertices, not 26719');
  // the kept vertices, renumbered (ICT_KEEP: [first, last+1] ranges of the source)
  const map = new Int32Array(n0).fill(-1);
  let n = 0;
  for (const [a, b] of ICT_KEEP) for (let i = a; i < b; i++) map[i] = n++;
  const T = [];
  for (let t = 0; t < T0.length; t += 3) {
    const a = map[T0[t]], b = map[T0[t + 1]], c = map[T0[t + 2]];
    if (a >= 0 && b >= 0 && c >= 0) T.push(a, b, c);
  }
  // the fit: the eyeballs' middles (spheres through the scleras) on FC.E, scaled by their spacing
  const eL = sphereFit(N0, 21451, 22221), eR = sphereFit(N0, 23021, 23791);
  const s = (2 * FC.E[0]) / (eL.c[0] - eR.c[0]);
  const mid = [(eL.c[0] + eR.c[0]) / 2, (eL.c[1] + eR.c[1]) / 2, (eL.c[2] + eR.c[2]) / 2];
  const sim = (P, i, o) => {
    o[0] = (P[i * 3] - mid[0]) * s;
    o[1] = (P[i * 3 + 1] - mid[1]) * s + FC.E[1];
    o[2] = (P[i * 3 + 2] - mid[2]) * s + FC.E[2];
    return o;
  };
  // below the eyes, the face stretched in y so the inner lips' middle is on the mouth's line (a smooth ramp)
  const o = [0, 0, 0];
  const lipY = (sim(N0, ICT_LANDMARKS.lipTop, o)[1] + sim(N0, ICT_LANDMARKS.lipBottom, o)[1]) / 2;
  const ye = FC.E[1], k = (FC.MY - ye) / (lipY - ye), W = 0.012;
  const ramp = (u) => (u <= -W ? 0 : u >= W ? u : ((u + W) * (u + W)) / (4 * W));
  // (y' = y − (k−1)·ramp(ye − y): at the lips' line ye − (ye − y)·k)
  const fitY = (y) => y - (k - 1) * ramp(ye - y);
  const toHead = (P) => {
    const H = new Float64Array(n * 3);
    for (let i = 0; i < n0; i++) {
      const j = map[i];
      if (j < 0) continue;
      sim(P, i, o);
      H[j * 3] = o[0];
      H[j * 3 + 1] = fitY(o[1]);
      H[j * 3 + 2] = o[2];
    }
    return H;
  };
  const H = toHead(N0);
  const NH = normals(H, T, n);
  // the parts' vertex ranges, renumbered
  const parts = ICT_PARTS.map((p) => ({ ...p, s: map[p.from], c: p.to - p.from }));
  const skinEnd = parts.find((p) => p.name === 'headNeck').s + parts.find((p) => p.name === 'headNeck').c;
  const eyeR0 = parts.find((p) => p.name === 'eyeL').s, eyeR1 = parts.find((p) => p.name === 'eyeR').s + parts.find((p) => p.name === 'eyeR').c;

  // the neutral: uint16 over its box
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) (mn[a] = Math.min(mn[a], H[i * 3 + a])), (mx[a] = Math.max(mx[a], H[i * 3 + a]));
  const step = mx.map((v, a) => (v - mn[a]) / 65535);
  const Q = new Uint16Array(n * 3);
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) Q[i * 3 + a] = Math.round((H[i * 3 + a] - mn[a]) / step[a]);
  // (the rest of the build works on what the runtime will read back: the quantised neutral)
  const HQ = new Float64Array(n * 3);
  for (let i = 0; i < n * 3; i++) HQ[i] = mn[i % 3] + Q[i] * step[i % 3];
  const meta = { format: 'ictHead', v: 1, n, tris: T.length / 3 };
  meta.pos = { blk: put(Q, 'u16'), min: mn, step };
  meta.idx = { blk: put(Uint16Array.from(T), 'u16') };
  meta.parts = parts.map(({ name, id, ao, s: st, c }) => ({ name, id, ao, s: st, c }));
  meta.fit = { scale: s, eyes: [eL.c, eR.c], eyeRadius: +(((eL.r + eR.r) / 2) * s).toFixed(5), lowerStretch: +k.toFixed(4), ramp: W, source: mid };
  meta.teeth = ICT_TEETH.map(([a, b, row, slot]) => ({ s: map[a], c: b - a, row, slot }));
  meta.landmarks = Object.fromEntries(Object.entries(ICT_LANDMARKS).map(([kk, v]) => [kk, map[v]]));

  // the expressions: sparse deltas and their normals' deltas
  meta.exprs = [];
  let exprBytes = 0;
  for (const name of EXPRESSIONS) {
    const S = toHead(await readObj(name));
    const look = name.startsWith('eyeLook');
    const I = [], D = [];
    let dm = 0;
    for (let i = 0; i < n; i++) {
      if (look && i >= eyeR0 && i < eyeR1) continue; // (the eyeballs turned by the gaze in the shader)
      const dx = S[i * 3] - H[i * 3], dy = S[i * 3 + 1] - H[i * 3 + 1], dz = S[i * 3 + 2] - H[i * 3 + 2];
      const l = Math.hypot(dx, dy, dz);
      if (l < 6e-5) continue; // (under 0.06 mm: left out)
      I.push(i);
      D.push(dx, dy, dz);
      dm = Math.max(dm, Math.abs(dx), Math.abs(dy), Math.abs(dz));
    }
    const st = dm / 32767 || 1e-9;
    const SS = Float64Array.from(H);
    for (let j = 0; j < I.length; j++) for (let a = 0; a < 3; a++) SS[I[j] * 3 + a] += D[j * 3 + a];
    const NS = normals(SS, T, n);
    const NI = [], ND = [];
    for (let i = 0; i < n; i++) {
      const dx = NS[i * 3] - NH[i * 3], dy = NS[i * 3 + 1] - NH[i * 3 + 1], dz = NS[i * 3 + 2] - NH[i * 3 + 2];
      if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) < 0.025) continue;
      NI.push(i);
      ND.push(dx, dy, dz);
    }
    const e = {
      name,
      idx: put(Uint16Array.from(I), 'u16'),
      d: put(Int16Array.from(D, (v) => Math.round(v / st)), 'i16'),
      step: st,
      nIdx: put(Uint16Array.from(NI), 'u16'),
      nd: put(Int8Array.from(ND, (v) => Math.max(-127, Math.min(127, Math.round(v * 127)))), 'i8'),
    };
    exprBytes += I.length * 8 + NI.length * 5;
    meta.exprs.push(e);
    process.stdout.write(`${name} ${I.length}/${NI.length}  `);
  }
  console.log(`\nexpressions: ${(exprBytes / 1e6).toFixed(2)} MB`);

  // the identity modes: dense int8, a step each
  const Phi = [];
  const steps = [];
  const ID = new Int8Array(MODES * n * 3);
  for (let m = 0; m < MODES; m++) {
    const S = toHead(await readObj('identity' + String(m).padStart(3, '0')));
    const D = new Float64Array(n * 3);
    let dm = 0;
    for (let i = 0; i < n * 3; i++) (D[i] = S[i] - H[i]), (dm = Math.max(dm, Math.abs(D[i])));
    const st = dm / 127;
    steps.push(st);
    for (let i = 0; i < n * 3; i++) {
      ID[m * n * 3 + i] = Math.round(D[i] / st);
      D[i] = ID[m * n * 3 + i] * st; // (as read back)
    }
    Phi.push(D);
  }
  meta.identity = { K: MODES, d: put(ID, 'i8'), steps };

  // the default man's look: moves at named places (head-local metres), the modes fitted to them (LOOK_TARGETS)
  const rows = [], tgt = [], wts = [];
  const want = (i, axis, d, w = 1) => {
    rows.push(Phi.map((D) => D[i * 3 + axis]));
    tgt.push(d);
    wts.push(w);
  };
  // the skin's vertex nearest a place: front (x, y) its front-most, side (y, z) its outer-most (x > 0), below (x, z) its lowest above the neck
  const pick = (score, ok) => {
    let b = -1, bs = -Infinity;
    for (let i = 0; i < skinEnd; i++) if (ok(i) && score(i) > bs) (bs = score(i)), (b = i);
    return b;
  };
  const near = (i, a, v, r) => Math.abs(HQ[i * 3 + a] - v) < r;
  const FIND = {
    front: (x, y) => pick((i) => HQ[i * 3 + 2], (i) => near(i, 0, x, 0.004) && near(i, 1, y, 0.004)),
    side: (y, z) => pick((i) => HQ[i * 3], (i) => near(i, 1, y, 0.004) && near(i, 2, z, 0.006)),
    below: (x, z) => pick((i) => -HQ[i * 3 + 1], (i) => near(i, 0, x, 0.004) && near(i, 2, z, 0.004) && HQ[i * 3 + 1] > -0.16),
  };
  const mirror = (i) => pick((j) => -Math.hypot(HQ[j * 3] + HQ[i * 3], HQ[j * 3 + 1] - HQ[i * 3 + 1], HQ[j * 3 + 2] - HQ[i * 3 + 2]), () => true);
  for (const [label, how, a, b, axis, d, w, sym = true] of LOOK_TARGETS) {
    const i = FIND[how](a, b);
    if (i < 0) throw new Error('the look: no vertex for ' + label);
    want(i, axis, d, w);
    if (sym) want(mirror(i), axis, axis === 0 ? -d : d, w);
  }
  const lambda = 4e-6;
  let c = ridge(rows, tgt, wts, lambda, MODES);
  c = c.map((v) => Math.max(-LIMIT, Math.min(LIMIT, v)));
  const got = rows.map((r) => r.reduce((a, x, i) => a + x * c[i], 0));
  meta.look = { name: 'default man (lean, bald; a strong brow ridge, high cheekbones, deep-set eyes, a defined jaw and chin, a muscular neck)', c: c.map((v) => +v.toFixed(4)) };
  console.log('look: coefficients', c.map((v) => v.toFixed(2)).join(' '));
  let rr = 0, tt = 0;
  for (let r = 0; r < rows.length; r++) (rr += (got[r] - tgt[r]) ** 2), (tt += tgt[r] ** 2);
  meta.look.fit = +(1 - rr / tt).toFixed(3);
  console.log('look: explained', meta.look.fit);

  // the face sliders behind identity: each slider's field (faceShape) over the skin, the nearest combination of modes
  meta.sliders = {};
  const X = new Float32Array(FX_N * 4);
  const r3 = [0, 0, 0], d3 = [0, 0, 0];
  const skinRows = [];
  for (let i = 0; i < skinEnd; i += 2) skinRows.push(i); // (every other skin vertex: enough for the fit)
  for (const [key, slot] of Object.entries(ICT_SLIDERS)) {
    X.fill(0);
    X[slot] = 1;
    const J = [], t = [];
    for (const i of skinRows) {
      r3[0] = HQ[i * 3];
      r3[1] = HQ[i * 3 + 1];
      r3[2] = HQ[i * 3 + 2];
      faceShape(r3, 1, X, d3);
      for (let a = 0; a < 3; a++) {
        if (!d3[a] && Math.abs(r3[0]) > 0.11) continue;
        J.push(Phi.map((D) => D[i * 3 + a]));
        t.push(d3[a]);
      }
    }
    const cs = ridge(J, t, null, 2e-6, MODES).map((v) => Math.max(-LIMIT, Math.min(LIMIT, v)));
    let e = 0, tot = 0;
    for (let r = 0; r < J.length; r++) {
      const g = J[r].reduce((a, x, i) => a + x * cs[i], 0);
      e += (g - t[r]) ** 2;
      tot += t[r] ** 2;
    }
    const ex = tot ? 1 - e / tot : 0;
    console.log(`slider ${key}: explained ${ex.toFixed(2)}`);
    meta.sliders[key] = { slot, fit: +ex.toFixed(3), c: ex >= FIT_MIN ? cs.map((v) => +v.toFixed(4)) : null };
  }

  meta.source = {
    name: 'ICT Face Model Light (ICT-FaceKit)', by: 'USC Institute for Creative Technologies', licence: 'MIT', repo: 'https://github.com/USC-ICT/ICT-FaceKit', commit: PIN,
    files: ['FaceXModel/generic_neutral_mesh.obj', 'FaceXModel/<53 expressions>.obj', `FaceXModel/identity000..${String(MODES - 1).padStart(3, '0')}.obj`],
    tool: 'tools/authoring/ictHead.mjs',
  };
  meta.bytes = (bytes + 3) & ~3;
  const bin = new Uint8Array(meta.bytes);
  for (const [off, arr] of blocks) bin.set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), off);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, 'head.bin'), bin);
  writeFileSync(path.join(OUT, 'head.json'), JSON.stringify(meta, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  const lic = readFileSync(path.join(CACHE, 'LICENSE'), 'utf8').replace(/\r?\n/g, '\r\n');
  writeFileSync(path.join(OUT, 'LICENSE.txt'), `The ICT Face Model Light (FaceXModel), from https://github.com/USC-ICT/ICT-FaceKit (commit ${PIN}),\r\nconverted by tools/authoring/ictHead.mjs into head.bin and head.json. Its licence:\r\n\r\n` + lic);
  console.log(`head.bin ${(meta.bytes / 1e6).toFixed(2)} MB: ${n} vertices, ${T.length / 3} triangles, ${EXPRESSIONS.length} expressions, ${MODES} identity modes`);
  console.log('fit', JSON.stringify(meta.fit));
}

await main();
