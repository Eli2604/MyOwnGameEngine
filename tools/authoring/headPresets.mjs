/**
 * The head presets (FEAT-248, WP-HEADP): a male, a female, an older, a younger, a broader and a leaner head, each a
 * combination of the ICT head's identity modes, written as 📦 library objects of data only
 * (public/library/objects/anatomy/heads/<id>/entry.json, its `headPreset`: { v, base, c [32], woman, about }) and named
 * in public/library/objects/index.json. A face names one (looks.face.head: objects/headPreset.js); the face sliders lie
 * on top of it. A preset may name a matching body (`body`: a build of sim/bodyLayers.js LAYER_PRESETS, its skeleton with
 * it): the woman's head brings the woman's body (FEAT-268 (3)), chosen with the head and still adjustable.
 *
 *   node tools/authoring/headPresets.mjs          (reads head.json and head.bin from the library; ~1 s)
 *
 * Each preset: a base (the default man's look `look`, the scans' mean `neutral`, or a share of the look) and moves at
 * named places (as tools/authoring/ictHead.mjs LOOK_TARGETS: [what, where (front x y | side y z | below x z: the skin's
 * vertex there on the base head, head-local m), its coordinates, the axis moved (0 x out, 1 y up, 2 z forward), by (m),
 * its weight, mirrored (default yes)]), the modes fitted to the moves by ridge least squares, each within ±LIMIT
 * standard deviations (the scans' own variance: no caricature).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseIctHead, ictShape, skinEndOf } from '../../src/operator/ictHead.js';

const LIB = new URL('../../public/library/objects/', import.meta.url);
const DIR = new URL('anatomy/heads/ict-face/', LIB);
const LIMIT = 2.5, LAMBDA = 4e-6;
const CREATED = 1798070400000;

export const PRESETS = [
  { id: 'male', name: 'a man (the default man\'s look)', base: 'look', about: 'The default man: lean, a strong brow ridge, high cheekbones, deep-set eyes, a defined jaw and chin, a muscular neck (the ICT head\'s own look).', moves: [] },
  {
    id: 'female', name: 'a woman', base: 'neutral', woman: true, body: 'woman',
    about: 'A woman\'s head from the scans\' mean: a flatter brow ridge and glabella, a fuller forehead, a narrower jaw with its angle higher, a smaller, narrower chin, fuller cheeks, a smaller nose, fuller lips, a slimmer neck.',
    moves: [
      ['brow ridge flatter', 'front', 0.012, 0.041, 2, -0.0022, 2], ['brow ridge flatter', 'front', 0.03, 0.041, 2, -0.002, 2],
      ['glabella back', 'front', 0, 0.035, 2, -0.0015, 2, false], ['forehead fuller', 'front', 0, 0.075, 2, 0.0015, 1, false],
      ['jaw angle in', 'side', -0.075, -0.005, 0, -0.006, 2.5], ['the jaw narrower ahead', 'side', -0.085, 0.03, 0, -0.004, 2], ['jaw angle up', 'side', -0.085, 0, 1, 0.002, 1],
      ['chin narrower', 'front', 0.016, -0.094, 0, -0.002, 1], ['chin smaller', 'front', 0, -0.092, 2, -0.002, 1.5, false],
      ['cheeks fuller', 'front', 0.045, -0.03, 2, 0.002, 1.5],
      ['nose bridge lower', 'front', 0, 0.012, 2, -0.0012, 1, false], ['nose tip smaller', 'front', 0, -0.018, 2, -0.0015, 1, false],
      ['nose narrower', 'front', 0.012, -0.02, 0, -0.0012, 1],
      ['upper lip fuller', 'front', 0, -0.05, 2, 0.0012, 1, false], ['lower lip fuller', 'front', 0, -0.062, 2, 0.0015, 1, false],
      ['neck slimmer', 'side', -0.15, -0.01, 0, -0.006, 2], ['the crown kept', 'front', 0, 0.1, 2, 0, 1, false],
    ],
  },
  {
    id: 'older', name: 'an older man', base: 'look',
    about: 'The default man older: jowls down and out, the cheek fold deeper, the cheeks hollow lower down, the brows and upper lids lower (hooded), thinner lips, a longer nose, looser skin under the chin, hollow temples.',
    moves: [
      ['jowl down', 'front', 0.045, -0.075, 1, -0.004, 2], ['jowl out', 'side', -0.075, 0.05, 0, 0.003, 2],
      ['the cheek fold forward', 'front', 0.028, -0.03, 2, 0.0015, 1.5], ['the cheek hollow lower', 'front', 0.045, -0.01, 2, -0.002, 1],
      ['the brow lower', 'front', 0.03, 0.041, 1, -0.002, 1.5], ['the upper lid hooded', 'front', 0.031, 0.03, 1, -0.0015, 1.5],
      ['the lips thinner', 'front', 0, -0.05, 2, -0.001, 1, false], ['the nose longer', 'front', 0, -0.018, 1, -0.002, 1.5, false],
      ['under the chin looser', 'below', 0, 0.05, 1, -0.006, 2, false], ['the temples hollow', 'side', 0.04, 0.03, 0, -0.002, 1],
    ],
  },
  {
    id: 'younger', name: 'a younger man', base: 0.5,
    about: 'Half the default man\'s look, younger: fuller cheeks, a smaller brow ridge, a rounder chin, a fuller forehead, a smaller nose.',
    moves: [
      ['cheeks fuller', 'front', 0.045, -0.035, 2, 0.003, 2], ['brow ridge smaller', 'front', 0.025, 0.041, 2, -0.0015, 1.5],
      ['chin rounder', 'front', 0, -0.092, 2, -0.001, 1, false], ['forehead fuller', 'front', 0, 0.07, 2, 0.0015, 1, false],
      ['nose smaller', 'front', 0, -0.018, 2, -0.0015, 1, false],
    ],
  },
  {
    id: 'broader', name: 'a broader man', base: 'look',
    about: 'The default man broader: the cheekbones, the jaw\'s angle and the jowls out, a thicker neck, a wider nose, the temples out.',
    moves: [
      ['cheekbones out', 'side', 0, 0.05, 0, 0.004, 2], ['jaw angle out', 'side', -0.075, -0.005, 0, 0.005, 2],
      ['jowl out', 'side', -0.07, 0.05, 0, 0.004, 2], ['neck thicker', 'side', -0.15, -0.01, 0, 0.008, 2],
      ['nose wider', 'front', 0.012, -0.02, 0, 0.0015, 1], ['the temples out', 'side', 0.04, 0.03, 0, 0.002, 1],
    ],
  },
  {
    id: 'leaner', name: 'a leaner man', base: 'look',
    about: 'The default man leaner: deeper cheek hollows, narrower cheeks and jaw, hollow temples, a slimmer neck.',
    moves: [
      ['cheek hollow deeper', 'front', 0.045, -0.04, 2, -0.004, 2.5], ['cheek narrower', 'side', -0.04, 0.04, 0, -0.004, 2],
      ['jaw narrower', 'side', -0.075, -0.005, 0, -0.003, 2], ['the temples hollow', 'side', 0.04, 0.03, 0, -0.002, 1],
      ['neck slimmer', 'side', -0.15, -0.01, 0, -0.004, 1.5],
    ],
  },
];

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
function ridge(J, t, w, K) {
  const A = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => (i === j ? LAMBDA : 0)));
  const b = new Array(K).fill(0);
  for (let r = 0; r < J.length; r++)
    for (let i = 0; i < K; i++) {
      b[i] += w[r] * J[r][i] * t[r];
      for (let j = 0; j < K; j++) A[i][j] += w[r] * J[r][i] * J[r][j];
    }
  return solve(A, b);
}

/** A preset's coefficients: its base, plus the modes fitted to its moves on the base head. */
export function presetCoeffs(D, P) {
  const K = D.identity.K, N = D.n * 3;
  const base = P.base === 'look' ? D.look.c.slice() : P.base === 'neutral' ? new Array(K).fill(0) : D.look.c.map((v) => v * P.base);
  if (!P.moves.length) return { c: base.map((v) => +(+v).toFixed(4) || 0), fit: 1 };
  const HQ = ictShape(D, Float32Array.from(base)), skinEnd = skinEndOf(D);
  const Phi = (i, a) => Array.from({ length: K }, (_, m) => D.identity.d[m * N + i * 3 + a] * D.identity.steps[m]);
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
  const J = [], t = [], w = [];
  for (const [label, how, a, b, axis, d, wt, sym = true] of P.moves) {
    const i = FIND[how](a, b);
    if (i < 0) throw new Error(`${P.id}: no vertex for ${label}`);
    J.push(Phi(i, axis)), t.push(d), w.push(wt);
    if (sym) J.push(Phi(mirror(i), axis)), t.push(axis === 0 ? -d : d), w.push(wt);
  }
  const dc = ridge(J, t, w, K);
  const c = base.map((v, m) => Math.max(-LIMIT, Math.min(LIMIT, v + dc[m])));
  let e = 0, tot = 0;
  for (let r = 0; r < J.length; r++) {
    const g = J[r].reduce((s, x, m) => s + x * (c[m] - base[m]), 0);
    (e += w[r] * (g - t[r]) ** 2), (tot += w[r] * t[r] ** 2);
  }
  return { c: c.map((v) => +v.toFixed(4) || 0), fit: +(1 - e / tot).toFixed(3) };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/authoring/headPresets.mjs')) {
  const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
  const BIN = readFileSync(new URL('head.bin', DIR));
  const D = parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength), { lashes: false });
  const items = [];
  for (const P of PRESETS) {
    const { c, fit } = presetCoeffs(D, P);
    const id = `anatomy/heads/${P.id}`;
    const entry = {
      id, name: `Head: ${P.name}`, tags: ['head', 'face', 'anatomy', 'preset', P.id], source: 'designed', created: CREATED, files: [], main: null,
      transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'base' }, collision: { mode: 'voxels', cell: 0.05 }, parts: [], kg: null, shape: null, thumb: null,
      category: 'Anatomy: heads', design: { from: 'headPreset' }, rev: 0,
      about: `A head preset (FEAT-248, src/objects/headPreset.js): the ICT head's identity modes for ${P.name}; a face names it (looks.face.head), the face sliders on top. Written by tools/authoring/headPresets.mjs. Data only, no model.`,
      headPreset: { v: 1, base: 'anatomy/heads/ict-face', woman: !!P.woman, ...(P.body ? { body: P.body } : {}), about: P.about, fit, c },
    };
    mkdirSync(new URL(`anatomy/heads/${P.id}/`, LIB), { recursive: true });
    writeFileSync(new URL(`anatomy/heads/${P.id}/entry.json`, LIB), JSON.stringify(entry, null, 2).replace(/\n/g, '\r\n') + '\r\n');
    items.push({ id, name: entry.name, rev: 0, savedAt: '1970-01-01T00:00:00.000Z', files: [] });
    console.log(P.id, 'fit', fit, 'c', c.slice(0, 6).join(' '), '…');
  }
  // (named in the library's index, after the ICT head
  const ip = new URL('index.json', LIB), raw = readFileSync(ip, 'utf8'), index = JSON.parse(raw);
  index.items = index.items.filter((it) => !items.some((x) => x.id === it.id));
  const at = index.items.findIndex((it) => it.id === 'anatomy/heads/ict-face');
  index.items.splice(at + 1, 0, ...items);
  const out = JSON.stringify(index, null, 1);
  writeFileSync(ip, (raw.includes('\r\n') ? out.replace(/\n/g, '\r\n') : out) + (raw.endsWith('\r\n') ? '\r\n' : raw.endsWith('\n') ? '\n' : ''));
}
