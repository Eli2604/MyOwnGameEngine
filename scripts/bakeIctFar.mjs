#!/usr/bin/env node
/**
 * The ICT head's far rung baked (WP-NOSCULPTHEAD, FEAT-373): the head every figure wears past the near rung and before the
 * ICT head's files are read, in place of the old sculpted head (src/operator/ictFar.js; the numbers:
 * src/files/rules/ictFar.json). From the ICT head's files (public/library/objects/anatomy/heads/ict-face/head.json, .bin):
 *
 *  1. the parts kept (rules parts: the face, the back of the head and neck, the eye sockets, the eyeballs), the default
 *     man's shape (ictHead.js ictCoeffs with no face);
 *  2. decimated to rules faces triangles (objects/decimate.js: half-edge collapses, no new positions), each vertex left one
 *     of the head's own (its index carried through the decimation as a colour), the vertices sorted by it (the skin's
 *     first: ictHead.js skinEndOf, the neck's fit and skin work on [0, skinEnd));
 *  3. their ids, uv and occlusion (ictAttributes), the lips' outline (ictLipLoops: aG.y), and the painted cap of hair: each
 *     skin vertex the nearest of the old sculpted head's (operator/sculpt.js faceBare at rules cap.h) and, where that was its
 *     scalp (id 19), drawn as hair (rules cap.id, cap.v);
 *  4. written as far/rung.json and far/rung.bin beside the head (ictFar.js encodeIctFar).
 *
 *   node scripts/bakeIctFar.mjs           bake and write
 *   node scripts/bakeIctFar.mjs --dry     bake and say the counts, write nothing
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseIctHead, ictCoeffs, ictShape, ictHeadShape, ictAttributes, ictLipLoops, skinEndOf, ictIndexWithout, ICT_NEAR_OUT } from '../src/operator/ictHead.js';
import { decimate } from '../src/objects/decimate.js';
import { SC } from '../src/operator/sculpt.js';
import { encodeIctFar } from '../src/operator/ictFar.js';
import RULES from '../src/files/rules/ictFar.json' with { type: 'json' };

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const DIR = path.join(ROOT, 'public/library/objects/anatomy/heads/ict-face');

/** The ICT head from its files (its source lash strips as they came: not kept here). */
export function readHead() {
  const meta = JSON.parse(fs.readFileSync(path.join(DIR, 'head.json'), 'utf8'));
  const bin = fs.readFileSync(path.join(DIR, 'head.bin'));
  return { D: parseIctHead(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), { lashes: false }), binBytes: bin.length };
}

/** The far rung of head D. → F (ictFar.js parseIctFar's fields) and its counts. */
export function bakeFar(D, R = RULES) {
  const keep = new Int32Array(D.n).fill(-1);
  D.parts.forEach((p, k) => {
    if (R.parts.includes(p.name)) for (let i = p.s; i < p.s + p.c; i++) keep[i] = k;
  });
  // (the default man's shape, as a figure with no face wears it)
  const H0 = ictShape(D, ictCoeffs(D, null, {}));
  ictHeadShape(D, H0, null, {});
  // the kept vertices compacted, their source index carried as a colour
  const map = new Int32Array(D.n).fill(-1), back = [];
  for (let i = 0; i < D.n; i++) if (keep[i] >= 0) (map[i] = back.length), back.push(i);
  const nk = back.length, pos = new Float32Array(nk * 3), col = new Float32Array(nk * 3);
  back.forEach((s, j) => {
    for (let q = 0; q < 3; q++) pos[j * 3 + q] = H0[s * 3 + q];
    col[j * 3] = s;
  });
  const idx = [], reg = [];
  for (let t = 0; t < D.idx.length; t += 3) {
    const a = D.idx[t], b = D.idx[t + 1], c = D.idx[t + 2];
    if (keep[a] < 0 || keep[b] < 0 || keep[c] < 0) continue;
    idx.push(map[a], map[b], map[c]);
    reg.push(keep[a]);
  }
  const before = idx.length / 3;
  const M = decimate({ pos, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), col, uv: null }, { faces: R.faces });
  // back to the head's own vertices, sorted (the skin's first)
  const srcOf = (j) => Math.round(M.col[j * 3]);
  const S = [...new Set(Array.from({ length: M.pos.length / 3 }, (_, j) => srcOf(j)))].sort((a, b) => a - b);
  const at = new Map(S.map((s, k) => [s, k]));
  const out = [];
  for (let t = 0; t < M.idx.length; t += 3) {
    const a = at.get(srcOf(M.idx[t])), b = at.get(srcOf(M.idx[t + 1])), c = at.get(srcOf(M.idx[t + 2]));
    if (a === b || b === c || a === c) continue;
    out.push(a, b, c);
  }
  const n = S.length, se = skinEndOf(D);
  const A = ictAttributes(D, D.pos), LL = ictLipLoops(D);
  const F = { n, nt: out.length / 3, skinEnd: S.filter((s) => s < se).length, src: Uint16Array.from(S), idx: Uint16Array.from(out), H: new Float32Array(n * 3), id: new Float32Array(n), uv: new Float32Array(n * 2), ao: new Float32Array(n), lip: new Float32Array(n), cap: new Uint8Array(n), capV: new Float32Array(n) };
  S.forEach((s, k) => {
    for (let q = 0; q < 3; q++) F.H[k * 3 + q] = H0[s * 3 + q];
    F.id[k] = A.id[s];
    F.uv[k * 2] = A.uv[s * 2];
    F.uv[k * 2 + 1] = A.uv[s * 2 + 1];
    F.ao[k] = A.ao[s];
    F.lip[k] = LL[s];
  });
  // the painted cap: the old sculpted head's scalp (head-local, as the ICT head's), each skin vertex its nearest skin or scalp vertex's
  const sc = SC.polygonize('faceBare', null, R.cap.h);
  const cand = [];
  for (let j = 0; j < sc.id.length; j++) if (sc.id[j] === 1 || sc.id[j] === 19) cand.push(j);
  let capN = 0;
  for (let k = 0; k < F.skinEnd; k++) {
    const x = F.H[k * 3], y = F.H[k * 3 + 1], z = F.H[k * 3 + 2];
    let best = -1, bd = Infinity;
    for (const j of cand) {
      const d = (sc.pos[j * 3] - x) ** 2 + (sc.pos[j * 3 + 1] - y) ** 2 + (sc.pos[j * 3 + 2] - z) ** 2;
      if (d < bd) (bd = d), (best = j);
    }
    if (best >= 0 && sc.id[best] === 19) (F.cap[k] = 1), (F.capV[k] = Math.min(R.cap.v, sc.uv[best * 2 + 1] || R.cap.v)), capN++;
  }
  const nearT = ictIndexWithout(D, ICT_NEAR_OUT).length / 3;
  return { F, counts: { full: D.idx.length / 3, near: nearT, kept: before, far: F.nt, vertices: n, skin: F.skinEnd, cap: capN, sculptedLow: sc.idx.length / 3 } };
}

function main(argv) {
  const { D, binBytes } = readHead();
  const t0 = performance.now();
  const { F, counts } = bakeFar(D);
  console.log(`the ICT head ${counts.full} triangles (the near copy ${counts.near}); kept ${counts.kept}; far rung ${counts.far} triangles, ${counts.vertices} vertices (${counts.skin} skin, ${counts.cap} the cap); the sculpted head's low faceBare ${counts.sculptedLow}; ${Math.round(performance.now() - t0)} ms`);
  if (argv.includes('--dry')) return;
  const { meta, bytes } = encodeIctFar(F, { about: 'The ICT head\'s far rung (WP-NOSCULPTHEAD, FEAT-373): baked by scripts/bakeIctFar.mjs from head.json and head.bin (src/files/rules/ictFar.json), read by src/operator/ictFar.js.', head: { n: D.n, bytes: binBytes }, faces: RULES.faces, counts });
  fs.mkdirSync(path.join(DIR, 'far'), { recursive: true });
  fs.writeFileSync(path.join(DIR, 'far/rung.bin'), bytes);
  fs.writeFileSync(path.join(DIR, 'far/rung.json'), (JSON.stringify(meta, null, 1) + '\n').replace(/\r?\n/g, '\r\n'));
  console.log(`far/rung.json, far/rung.bin (${(bytes.length / 1024).toFixed(1)} KB)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
