/**
 * MakeHuman's CC0 eyes and teeth fitted to the ICT head (FEAT-337, AAA A5; beside FEAT-268's brows and lashes,
 * tools/authoring/mhBrowsLashes.mjs). Two steps:
 *
 *   node tools/authoring/mhEyesTeeth.mjs --fetch   fetch the source files into public/library/objects/anatomy/heads/
 *                                                  ict-face/mh/ (kept in the repo, CC0: mh/LICENSE.txt), then fit
 *   node tools/authoring/mhEyesTeeth.mjs           fit only (the files already there): writes mh/eyesTeeth.json
 *
 * The sources, pinned:
 *  - the eyes: github.com/makehumancommunity/makehuman at commit EYES_PIN, makehuman/data/eyes/high-poly/high-poly.obj,
 *    its brown material and texture (eyes/materials/brown.mhmat, brown_eye.png); the repo's LICENSE.ASSETS.md: CC0 1.0;
 *  - the teeth: MakeHuman's system assets pack (files.makehumancommunity.org, makehuman_system_assets_cc0.zip, its
 *    `"license": "CC0"`), teeth/teeth_base/teeth_base.obj and teeth.mhmat, read out of the 280 MB zip by HTTP ranges (its
 *    central directory, then the two entries), each checked against the pack's CRC-32 in TEETH_PIN (the pack's ETag kept
 *    too); its 1.8 MB texture not taken (the teeth take the face's teeth shade).
 *
 * The fit (its numbers mh/fit.json `eyes`, `teeth`):
 *  - eyes: each MakeHuman eye (its side's vertices) moved so its middle (its bounding box's) is the ICT eyeball's and
 *    scaled so its radius is the ICT eyeball's times `scale`; kept as offsets from the eye's middle (`local`, head-local
 *    m), so the drawing turns them with the gaze (operator/mhEyesTeeth.js);
 *  - teeth: the whole set's box onto the ICT teeth's box (per axis, times `scale`, plus `offset`), each tooth (a
 *    connected part of the mesh) given its row by its middle's height, each vertex then hung on the nearest ICT tooth
 *    vertex of the same row (`anchor`) with its offset from it (`off`): the lower row follows the jaw.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { inflateRawSync, crc32 } from 'node:zlib';
import { parseIctHead, ICT_TEETH } from '../../src/operator/ictHead.js';
import { readObj } from './mhBrowsLashes.mjs';
import { solveSym } from '../../src/sim/faceIdentity.js';

const DIR = new URL('../../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const MH = new URL('mh/', DIR);

export const EYES_PIN = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482';
const EYES_RAW = `https://raw.githubusercontent.com/makehumancommunity/makehuman/${EYES_PIN}/makehuman/data/eyes/`;
export const EYES_FILES = { 'eyes-high-poly.obj': 'high-poly/high-poly.obj', 'eyes-brown.mhmat': 'materials/brown.mhmat', 'eyes-brown.png': 'materials/brown_eye.png' };
export const TEETH_PIN = {
  url: 'http://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip',
  etag: '"10bbb7ea-6160e7c0d7996"',
  files: { 'teeth_base.obj': ['teeth/teeth_base/teeth_base.obj', 0x5a282fe6], 'teeth.mhmat': ['teeth/teeth_base/teeth.mhmat', 0x5fcbdda] },
};

/* ------------------------------------------------------------------ fetching */

async function range(url, a, b) {
  const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` } });
  if (r.status !== 206) throw new Error(`${url}: no range (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}
/** Some entries of a remote zip, by HTTP ranges: { name: Buffer } (each checked against its CRC-32 in the zip and the pin's). */
export async function zipEntries(url, want) {
  const head = await fetch(url, { method: 'HEAD' });
  const size = +head.headers.get('content-length');
  const tail = await range(url, Math.max(0, size - 65536), size - 1);
  const e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (e < 0) throw new Error('not a zip');
  const cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
  const cd = await range(url, cdOff, cdOff + cdSize - 1);
  const out = {};
  for (let p = 0; p < cd.length; ) {
    const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
    const name = cd.toString('utf8', p + 46, p + 46 + nl);
    const W = Object.entries(want).find(([, [n]]) => n === name);
    if (W) {
      const method = cd.readUInt16LE(p + 10), crc = cd.readUInt32LE(p + 16), csize = cd.readUInt32LE(p + 20), off = cd.readUInt32LE(p + 42);
      if (crc !== W[1][1]) throw new Error(`${name}: CRC ${crc.toString(16)} is not the pinned ${W[1][1].toString(16)}`);
      const lh = await range(url, off, off + 29);
      const start = off + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      const raw = await range(url, start, start + csize - 1);
      const data = method === 8 ? inflateRawSync(raw) : raw;
      if (crc32(data) >>> 0 !== crc) throw new Error(`${name}: its data's CRC does not match`);
      out[W[0]] = data;
    }
    p += 46 + nl + xl + cl;
  }
  for (const k of Object.keys(want)) if (!out[k]) throw new Error(`${want[k][0]}: not in the zip`);
  return { files: out, etag: head.headers.get('etag') };
}

async function fetchAll() {
  for (const [to, rel] of Object.entries(EYES_FILES)) {
    const r = await fetch(EYES_RAW + rel);
    if (!r.ok) throw new Error(`${rel}: ${r.status}`);
    writeFileSync(new URL(to, MH), Buffer.from(await r.arrayBuffer()));
    console.log('eyes:', to);
  }
  const { files, etag } = await zipEntries(TEETH_PIN.url, TEETH_PIN.files);
  if (etag !== TEETH_PIN.etag) console.warn(`the pack's ETag is ${etag}, pinned ${TEETH_PIN.etag}: its files' CRCs matched the pin`);
  for (const [to, data] of Object.entries(files)) {
    writeFileSync(new URL(to, MH), data);
    console.log('teeth:', to);
  }
}

/* ------------------------------------------------------------------ the fit */

/** Each vertex's connected part (a shared triangle joins them), numbered by its lowest vertex. → Int32Array. */
export function components(n, idx) {
  const P = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => {
    while (P[i] !== i) i = P[i] = P[P[i]];
    return i;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(idx[t]);
    for (const v of [idx[t + 1], idx[t + 2]]) {
      const b = find(v);
      if (a !== b) P[Math.max(a, b)] = Math.min(a, b);
    }
  }
  const id = new Int32Array(n), map = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!map.has(r)) map.set(r, map.size);
    id[i] = map.get(r);
  }
  return id;
}

const box = (P, keep) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length / 3; i++) {
    if (!keep(i)) continue;
    for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], P[i * 3 + k])), (hi[k] = Math.max(hi[k], P[i * 3 + k]));
  }
  return { lo, hi, mid: lo.map((v, k) => (v + hi[k]) / 2), size: lo.map((v, k) => hi[k] - v) };
};
const inPart = (D, name) => {
  const p = D.parts.find((q) => q.name === name);
  return (i) => i >= p.s && i < p.s + p.c;
};
/** The OBJ with only the connected parts keep(size, part) wants (its vertices renumbered). */
export function keepParts(O, keep) {
  const n = O.pos.length / 3, comp = components(n, O.idx), size = new Map();
  for (let i = 0; i < n; i++) size.set(comp[i], (size.get(comp[i]) ?? 0) + 1);
  const map = new Int32Array(n).fill(-1), pos = [], uv = [];
  for (let i = 0; i < n; i++) {
    if (!keep(size.get(comp[i]), comp[i])) continue;
    map[i] = pos.length / 3;
    pos.push(O.pos[i * 3], O.pos[i * 3 + 1], O.pos[i * 3 + 2]);
    uv.push(O.uv[i * 2], O.uv[i * 2 + 1]);
  }
  const idx = [];
  for (let t = 0; t < O.idx.length; t += 3) if (map[O.idx[t]] >= 0) idx.push(map[O.idx[t]], map[O.idx[t + 1]], map[O.idx[t + 2]]);
  return { pos, uv, idx };
}
/** The sphere through points (least squares: |p|² = 2 c·p + d) of P (flat xyz) where keep(i): { c, r }. */
export function fitSphere(P, keep = () => true) {
  const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]), b = [0, 0, 0, 0];
  for (let i = 0; i < P.length / 3; i++) {
    if (!keep(i)) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], row = [2 * x, 2 * y, 2 * z, 1], q = x * x + y * y + z * z;
    for (let j = 0; j < 4; j++) {
      b[j] += row[j] * q;
      for (let k = 0; k < 4; k++) A[j][k] += row[j] * row[k];
    }
  }
  const [a, bb, c, d] = solveSym(A, b);
  return { c: [a, bb, c], r: Math.sqrt(d + a * a + bb * bb + c * c) };
}
/** An ICT tooth vertex's row (0 upper, 1 lower; -1 not a tooth). */
export function ictToothRow(i) {
  for (const [a, b, row] of ICT_TEETH) if (i >= a && i < b) return row;
  return -1;
}

/** The fit: D the ICT head (parseIctHead), F mh/fit.json, objs { eyes, teeth } readObj's. → { eyes, teeth } (see the head). */
export function fitEyesTeeth(D, F, objs) {
  const P = D.pos, u = F.mhUnit;
  const out = {};
  {
    // (its small stray parts left out: two shells an eye, the eyeball and the cornea over it)
    const S = F.eyes, O = keepParts(objs.eyes, (size) => size >= S.minPart), n = O.pos.length / 3, MP = O.pos.map((v) => v * u);
    const side = Array.from({ length: n }, (_, i) => (MP[i * 3] > 0 ? 0 : 1)); // 0 his left (+x), 1 his right
    const local = new Array(n * 3);
    for (const s of [0, 1]) {
      // (the ICT eyeball a whole sphere: its box; MakeHuman's cut off behind: a sphere fitted to it)
      const ict = box(P, inPart(D, s === 0 ? 'eyeL' : 'eyeR')), mh = fitSphere(MP, (i) => side[i] === s);
      const k = (ict.size[0] / 2 / mh.r) * S.scale;
      for (let i = 0; i < n; i++) if (side[i] === s) for (let c = 0; c < 3; c++) local[i * 3 + c] = +((MP[i * 3 + c] - mh.c[c]) * k + S.offset[c]).toFixed(6);
    }
    out.eyes = { texture: S.texture, material: S.material, n, uv: O.uv.map((v) => +v.toFixed(5)), idx: O.idx, side, local };
  }
  {
    // (the teeth only: its gums, the parts over maxPart vertices, left out: the ICT head has its own)
    const S = F.teeth, O = keepParts(objs.teeth, (size) => size <= S.maxPart), n = O.pos.length / 3, MP = O.pos.map((v) => v * u);
    const ict = box(P, (i) => ictToothRow(i) >= 0), mh = box(MP, () => true);
    const pos = new Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = (MP[i * 3 + c] - mh.mid[c]) * (ict.size[c] / mh.size[c]) * S.scale[c] + ict.mid[c] + S.offset[c];
    // each MakeHuman tooth (a connected part) matched to the nearest ICT tooth still free (by their middles, the
    // nearest pairs first), moved so its middle is that tooth's: it takes that tooth's row and hangs on its vertices
    const comp = components(n, O.idx), nc = Math.max(...comp) + 1, cm = Array.from({ length: nc }, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) cm[comp[i]][c] += c < 3 ? pos[i * 3 + c] : 1;
    const mid = (a) => [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
    const IT = ICT_TEETH.map(([a, b, r]) => {
      const m = [0, 0, 0];
      for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) m[c] += P[i * 3 + c] / (b - a);
      return { a, b, r, m };
    });
    const pairs = [];
    for (let c = 0; c < nc; c++) for (let t = 0; t < IT.length; t++) pairs.push([Math.hypot(...mid(cm[c]).map((v, k) => v - IT[t].m[k])), c, t]);
    pairs.sort((x, y) => x[0] - y[0]);
    const toothOf = new Int32Array(nc).fill(-1), taken = new Set();
    for (const [, c, t] of pairs) if (toothOf[c] < 0 && !taken.has(t)) (toothOf[c] = t), taken.add(t);
    for (let i = 0; i < n; i++) {
      const T = IT[toothOf[comp[i]]], m = mid(cm[comp[i]]);
      if (T) for (let c = 0; c < 3; c++) pos[i * 3 + c] += T.m[c] - m[c];
    }
    const anchor = new Array(n), off = new Array(n * 3), row = new Array(n);
    for (let i = 0; i < n; i++) {
      const T = IT[toothOf[comp[i]]];
      if (!T) throw new Error('more MakeHuman teeth than ICT teeth');
      row[i] = T.r;
      let best = -1, bd = Infinity;
      for (let j = T.a; j < T.b; j++) {
        const d = (P[j * 3] - pos[i * 3]) ** 2 + (P[j * 3 + 1] - pos[i * 3 + 1]) ** 2 + (P[j * 3 + 2] - pos[i * 3 + 2]) ** 2;
        if (d < bd) (bd = d), (best = j);
      }
      anchor[i] = best;
      for (let c = 0; c < 3; c++) off[i * 3 + c] = +(pos[i * 3 + c] - P[best * 3 + c]).toFixed(6);
    }
    out.teeth = { material: S.material, n, uv: O.uv.map((v) => +v.toFixed(5)), idx: O.idx, row, anchor, off };
  }
  return out;
}

/** The ICT head as the fit reads it (its own lashes' strips, no cards: their place does not matter here). */
export function readIct() {
  const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
  const BIN = readFileSync(new URL('head.bin', DIR));
  return parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength), { lashes: false });
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/authoring/mhEyesTeeth.mjs')) {
  if (process.argv.includes('--fetch')) await fetchAll();
  const F = JSON.parse(readFileSync(new URL('fit.json', MH), 'utf8'));
  for (const f of [F.eyes.obj, F.teeth.obj]) if (!existsSync(new URL(f, MH))) throw new Error(`mh/${f} missing: run with --fetch`);
  const objs = { eyes: readObj(readFileSync(new URL(F.eyes.obj, MH), 'utf8')), teeth: readObj(readFileSync(new URL(F.teeth.obj, MH), 'utf8')) };
  const sets = fitEyesTeeth(readIct(), F, objs);
  const file = { format: 'mhEyesTeeth', v: 1, about: 'MakeHuman\'s CC0 eyes and teeth (LICENSE.txt) fitted to the ICT head by tools/authoring/mhEyesTeeth.mjs from fit.json: eyes: per vertex its side (0 his left, 1 his right) and its offset from that eyeball\'s middle (local, head-local m); teeth: per vertex its row (0 upper, 1 lower), the ICT tooth vertex it hangs on (anchor) and its offset from it at the neutral (off, m). Drawn by src/operator/mhEyesTeeth.js. Written by the tool: change fit.json and run it again.', sets };
  const json = JSON.stringify(file, (k, v) => (Array.isArray(v) && typeof v[0] === 'number' ? JSON.stringify(v) : v), 2).replace(/"(\[[-0-9.,e]*\])"/g, '$1');
  writeFileSync(new URL('eyesTeeth.json', MH), json.replace(/\r?\n/g, '\r\n') + '\r\n');
  for (const [s, S] of Object.entries(sets)) console.log(s, S.n, 'vertices', S.idx.length / 3, 'triangles');
}
