/**
 * MakeHuman's CC0 eyebrows and eyelashes fitted to the ICT head (FEAT-268 (1)): reads the MakeHuman files and their fit's
 * numbers (public/library/objects/anatomy/heads/ict-face/mh/: the .obj files, fit.json, LICENSE.txt) and the ICT head
 * (head.json, head.bin), and writes mh/fitted.json: per set (brows, lashes) its texture, uvs, triangles and, per vertex,
 * the ICT vertex it hangs on (anchor) and its head-local offset from it at the neutral (off). operator/mhBrowsLashes.js
 * draws them on a figure's ICT head (faces.html brows=mh, lashes=mh), each vertex its anchor's place now plus its offset:
 * they follow the head's identity, his expressions and his blinks.
 *
 *   node tools/authoring/mhBrowsLashes.mjs
 *
 * The fit (its numbers fit.json's): the MakeHuman head's eyes found from its lashes (each side's ring: its bounding box's
 * middle and width) and set onto the ICT head's own lid strips (the source's lashL and lashR); the brows moved by the one
 * similarity that takes the two eyes' middles onto the ICT's, then each vertex laid on the ICT skin (the nearest point
 * of its triangles) `lift` above it; the lashes each side by its own (its ring's middle onto the strip's, scaled by their
 * widths). Each set's scale and offset (head-local m) on top.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseIctHead } from '../../src/operator/ictHead.js';

const DIR = new URL('../../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const MH = new URL('mh/', DIR);

/** An OBJ's vertices and uvs, its faces as triangles over (vertex, uv) pairs: { pos (MakeHuman units), uv, idx }. */
export function readObj(text) {
  const V = [], T = [], key = new Map(), pos = [], uv = [], idx = [];
  for (const line of text.split(/\r?\n/)) {
    const a = line.trim().split(/\s+/);
    if (a[0] === 'v') V.push(a.slice(1, 4).map(Number));
    else if (a[0] === 'vt') T.push(a.slice(1, 3).map(Number));
    else if (a[0] === 'f') {
      const corners = a.slice(1).map((c) => {
        const [vi, ti] = c.split('/').map((x) => (x ? Number(x) - 1 : -1));
        const k = vi + '/' + ti;
        if (!key.has(k)) {
          key.set(k, pos.length / 3);
          pos.push(...V[vi]);
          uv.push(...(ti >= 0 ? T[ti] : [0, 0]));
        }
        return key.get(k);
      });
      for (let i = 1; i + 1 < corners.length; i++) idx.push(corners[0], corners[i], corners[i + 1]);
    }
  }
  return { pos, uv, idx };
}

const bbox = (P, keep = () => true) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length / 3; i++) {
    if (!keep(i)) continue;
    for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], P[i * 3 + k])), (hi[k] = Math.max(hi[k], P[i * 3 + k]));
  }
  return { lo, hi, mid: lo.map((v, k) => (v + hi[k]) / 2), size: lo.map((v, k) => hi[k] - v) };
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** The nearest point of triangle abc to p (Ericson, Real-Time Collision Detection 5.1.5). */
function closestOnTri(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, mul(ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, mul(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, mul(sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const den = 1 / (va + vb + vc);
  return add(a, add(mul(ab, vb * den), mul(ac, vc * den)));
}

/** The fit (see the head): D the ICT head (parseIctHead, its source lash strips kept), F fit.json, objs { brows, lashes } readObj's. */
export function fitMh(D, F, objs) {
  const P = D.pos, at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const part = (name) => D.parts.find((p) => p.name === name);
  const face = part('face');
  const inPart = (p) => (i) => i >= p.s && i < p.s + p.c;
  // the ICT's eyes: its lid strips' boxes (his left +x)
  const ict = { L: bbox(P, inPart(part('lashL'))), R: bbox(P, inPart(part('lashR'))) };
  const u = F.mhUnit;
  const lashObj = objs.lashes, LP = lashObj.pos.map((v) => v * u);
  const mh = { L: bbox(LP, (i) => LP[i * 3] > 0), R: bbox(LP, (i) => LP[i * 3] < 0) };
  const eyeK = len(sub(ict.L.mid, ict.R.mid)) / len(sub(mh.L.mid, mh.R.mid));
  const mid = (B) => mul(add(B.L.mid, B.R.mid), 0.5);
  // the skin's triangles (the face part's) and normals, for the brows laid on it
  const tris = [];
  for (let t = 0; t < D.idx.length; t += 3) {
    const a = D.idx[t], b = D.idx[t + 1], c = D.idx[t + 2];
    if (inPart(face)(a) && inPart(face)(b) && inPart(face)(c)) tris.push([a, b, c]);
  }
  const out = {};
  for (const set of ['brows', 'lashes']) {
    const S = F[set], O = objs[set], n = O.pos.length / 3;
    const pos = new Array(n * 3);
    for (let i = 0; i < n; i++) {
      let p = O.pos.slice(i * 3, i * 3 + 3).map((v) => v * u);
      if (set === 'brows') p = add(mul(sub(p, mid(mh)), eyeK), mid(ict));
      else {
        const side = p[0] > 0 ? 'L' : 'R', k = ict[side].size[0] / mh[side].size[0];
        p = add(mul(sub(p, mh[side].mid), k), ict[side].mid);
      }
      // (the set's own scale about the eyes' middle, its offset)
      const c = mid(ict);
      p = add(add(c, sub(p, c).map((v, k) => v * S.scale[k])), S.offset);
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = p[k];
    }
    // the brows laid on the skin, lift above it
    if (set === 'brows')
      for (let i = 0; i < n; i++) {
        const p = pos.slice(i * 3, i * 3 + 3);
        let best = null, bd = Infinity, bn = null;
        for (const [a, b, c] of tris) {
          const A = at(a);
          if (Math.abs(A[0] - p[0]) > S.reach || Math.abs(A[1] - p[1]) > S.reach || Math.abs(A[2] - p[2]) > S.reach) continue;
          const q = closestOnTri(p, A, at(b), at(c)), d = len(sub(q, p));
          if (d < bd) (bd = d), (best = q), (bn = cross(sub(at(b), A), sub(at(c), A)));
        }
        if (!best) continue;
        // (the triangle's normal out of the head: away from its middle behind the face)
        let nn = mul(bn, 1 / (len(bn) || 1));
        if (dot(nn, sub(best, [0, 0.02, 0])) < 0) nn = mul(nn, -1);
        const q = add(best, mul(nn, S.lift));
        for (let k = 0; k < 3; k++) pos[i * 3 + k] = q[k];
      }
    // each vertex's anchor: the brows the skin's nearest vertex; the lashes the lid margin's (the skin near the eye, ahead of its middle)
    const E = F.eye;
    const cand = [];
    for (let i = face.s; i < face.s + face.c; i++) {
      if (set === 'lashes') {
        const sx = P[i * 3] > 0 ? 1 : -1, d = len(sub(at(i), [sx * E[0], E[1], E[2]]));
        if (d < S.reach && P[i * 3 + 2] > E[2]) cand.push(i);
      } else cand.push(i);
    }
    const anchor = new Array(n), off = new Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = pos.slice(i * 3, i * 3 + 3);
      let best = -1, bd = Infinity;
      for (const j of cand) {
        if (set === 'lashes' && Math.sign(P[j * 3]) !== Math.sign(p[0])) continue;
        const d = (P[j * 3] - p[0]) ** 2 + (P[j * 3 + 1] - p[1]) ** 2 + (P[j * 3 + 2] - p[2]) ** 2;
        if (d < bd) (bd = d), (best = j);
      }
      anchor[i] = best;
      for (let k = 0; k < 3; k++) off[i * 3 + k] = +(p[k] - P[best * 3 + k]).toFixed(6);
    }
    out[set] = { texture: S.texture, material: S.material, n, uv: O.uv.map((v) => +v.toFixed(5)), idx: O.idx, anchor, off };
  }
  return out;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/authoring/mhBrowsLashes.mjs')) {
  const F = JSON.parse(readFileSync(new URL('fit.json', MH), 'utf8'));
  const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
  const BIN = readFileSync(new URL('head.bin', DIR));
  const D = parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength), { lashes: false });
  const objs = Object.fromEntries(['brows', 'lashes'].map((s) => [s, readObj(readFileSync(new URL(F[s].obj, MH), 'utf8'))]));
  const sets = fitMh(D, F, objs);
  const file = { format: 'mhBrowsLashes', v: 1, about: 'MakeHuman\'s CC0 eyebrows and eyelashes (LICENSE.txt) fitted to the ICT head by tools/authoring/mhBrowsLashes.mjs from fit.json: per set its texture, uvs, triangles, and per vertex the ICT vertex it hangs on (anchor) and its head-local offset from it at the neutral (off, m). Drawn by src/operator/mhBrowsLashes.js. Written by the tool: change fit.json and run it again.', sets };
  // (one set's arrays a line each: CRLF as the repo's JSON)
  const json = JSON.stringify(file, (k, v) => (Array.isArray(v) && typeof v[0] === 'number' ? JSON.stringify(v) : v), 2).replace(/"(\[[-0-9.,e]*\])"/g, '$1');
  writeFileSync(new URL('fitted.json', MH), json.replace(/\r?\n/g, '\r\n') + '\r\n');
  for (const [s, S] of Object.entries(sets)) console.log(s, S.n, 'vertices', S.idx.length / 3, 'triangles');
}
