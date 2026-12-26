#!/usr/bin/env node
/**
 * The far-face bake (FEAT-337, AAA A5): each head preset's look baked to a small picture for the far rungs, where his
 * ICT head is not drawn (a few pixels: the sculpted head on his far meshes). The ICT head shaped by the preset's identity
 * (ictHead.js ictShape), seen from the front, drawn in node (no browser): its shape's light, the eyes, lips and brows at
 * its landmarks, on a neutral skin; written as <out>/<preset>.png and <out>/far.json (the window drawn, the size, the
 * presets). The numbers: src/files/rules/farFace.json.
 *
 *   node scripts/farFaceBake.mjs                 every head preset (and the default man's look, `default`)
 *   node scripts/farFaceBake.mjs --only female,older
 *   node scripts/farFaceBake.mjs --dry           say what it would bake and write, write nothing
 *
 * Not done here: the far meshes drawing the picture (their face's colour from it, tinted by his skin): the far rung's
 * material reads it once it is wired (docs/engine/people/hair-and-faces.md, the far-face bake).
 */
import fs from 'node:fs';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseIctHead, ictShape } from '../src/operator/ictHead.js';
import { clampIdentity } from '../src/sim/faceIdentity.js';
import RULES from '../src/files/rules/farFace.json' with { type: 'json' };

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const HEADS = 'public/library/objects/anatomy/heads/';
export const PRESETS = ['default', 'male', 'female', 'older', 'younger', 'broader', 'leaner'];

/** The command line → { only, dry, help }. */
export function parseArgs(argv) {
  const o = { only: null, dry: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry' || a === '--list') o.dry = true;
    else if (a === '--only') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--only needs a value');
      o.only = v.split(',').map((s) => s.trim()).filter(Boolean);
      const bad = o.only.filter((s) => !PRESETS.includes(s));
      if (bad.length) throw new Error(`no preset ${bad.join(', ')} (${PRESETS.join(', ')})`);
    } else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  return o;
}

/** The ICT head from its files (its lashes left as they came: not drawn here). */
export function readHead(root = ROOT) {
  const dir = path.join(root, HEADS, 'ict-face');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'head.json'), 'utf8'));
  const bin = fs.readFileSync(path.join(dir, 'head.bin'));
  return parseIctHead(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), { lashes: false });
}
/** A preset's identity coefficients ('default': the head's own look), within the rules' limit. */
export function presetCoeffs(D, id, root = ROOT) {
  const c = id === 'default' ? D.look.c : JSON.parse(fs.readFileSync(path.join(root, HEADS, id, 'entry.json'), 'utf8')).headPreset.c;
  return clampIdentity(Float32Array.from(c));
}

/** What the bake does: [{ preset, file }] and the far.json it writes. */
export function farJobs(o = {}, R = RULES) {
  const jobs = (o.only ?? PRESETS).map((p) => ({ preset: p, file: path.posix.join(R.out, `${p}.png`) }));
  return { jobs, index: path.posix.join(R.out, 'far.json'), size: R.size, box: R.box };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * The bake of one head: H its head-local positions (ictShape's), D the head. → { size, rgba (Uint8Array size² × 4, rows top
 * down), cover (the share of pixels drawn) }. Drawn three times finer and averaged (its edges smooth).
 */
export function bakeFarFace(D, H, R = RULES) {
  const S = R.size, K = 3, W = S * K, [x0, x1, y0, y1] = R.box;
  const parts = D.parts.filter((p) => R.parts.includes(p.name));
  const partOf = (i) => parts.find((p) => i >= p.s && i < p.s + p.c);
  // normals (area-weighted) of the parts drawn
  const N = new Float32Array(D.n * 3), tris = [];
  for (let t = 0; t < D.idx.length; t += 3) {
    const a = D.idx[t], b = D.idx[t + 1], c = D.idx[t + 2];
    if (!partOf(a)) continue;
    tris.push(a, b, c);
    const u = [0, 1, 2].map((k) => H[b * 3 + k] - H[a * 3 + k]), v = [0, 1, 2].map((k) => H[c * 3 + k] - H[a * 3 + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) N[i * 3 + k] += n[k];
  }
  // the landmarks: the mouth, the brows, the eyes' middles
  const at = (i) => [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]], L = D.landmarks;
  const cL = at(L.cornerL), cR = at(L.cornerR), mouth = [(cL[0] + cR[0]) / 2, (at(L.lipTop)[1] + at(L.lipBottom)[1]) / 2];
  const lipW = (Math.abs(cL[0] - cR[0]) / 2) * R.lips.width;
  const eyeMid = ['eyeL', 'eyeR'].map((n) => {
    const p = D.parts.find((q) => q.name === n), m = [0, 0];
    for (let i = p.s; i < p.s + p.c; i++) (m[0] += H[i * 3] / p.c), (m[1] += H[i * 3 + 1] / p.c);
    return m;
  });
  const brows = [at(L.browL), at(L.browR)];
  const skin = hex(R.skin), lips = hex(R.lips.colour), brow = hex(R.brows.colour), sclera = hex(R.eyes.sclera), iris = hex(R.eyes.iris), pupil = hex(R.eyes.pupil);
  const light = norm(R.light.dir);
  const Z = new Float32Array(W * W).fill(-Infinity), C = new Float32Array(W * W * 3);
  const px = (x) => ((x - x0) / (x1 - x0)) * W, py = (y) => ((y1 - y) / (y1 - y0)) * W;
  for (let t = 0; t < tris.length; t += 3) {
    const I = [tris[t], tris[t + 1], tris[t + 2]], X = I.map((i) => px(H[i * 3])), Y = I.map((i) => py(H[i * 3 + 1]));
    const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    if (Math.abs(area) < 1e-12) continue;
    const part = partOf(I[0]), eye = part.name === 'eyeL' ? 0 : part.name === 'eyeR' ? 1 : -1;
    const lo = [Math.max(0, Math.floor(Math.min(...X))), Math.max(0, Math.floor(Math.min(...Y)))], hi = [Math.min(W - 1, Math.ceil(Math.max(...X))), Math.min(W - 1, Math.ceil(Math.max(...Y)))];
    for (let j = lo[1]; j <= hi[1]; j++)
      for (let i = lo[0]; i <= hi[0]; i++) {
        const sx = i + 0.5, sy = j + 0.5;
        const w0 = ((X[1] - sx) * (Y[2] - sy) - (X[2] - sx) * (Y[1] - sy)) / area, w1 = ((X[2] - sx) * (Y[0] - sy) - (X[0] - sx) * (Y[2] - sy)) / area, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const w = [w0, w1, w2], q = [0, 1, 2].map((k) => w.reduce((s, b, m) => s + b * H[I[m] * 3 + k], 0));
        const o = j * W + i;
        if (q[2] <= Z[o]) continue;
        Z[o] = q[2];
        const n = norm([0, 1, 2].map((k) => w.reduce((s, b, m) => s + b * N[I[m] * 3 + k], 0)));
        let col = skin;
        if (eye >= 0) {
          const d = Math.hypot(q[0] - eyeMid[eye][0], q[1] - eyeMid[eye][1]);
          col = d < R.eyes.pupilR ? pupil : d < R.eyes.irisR ? iris : sclera;
        } else {
          const lx = (q[0] - mouth[0]) / lipW, ly = (q[1] - mouth[1]) / (q[1] > mouth[1] ? R.lips.up : R.lips.down);
          if (lx * lx + ly * ly < 1) col = lips;
          for (const B of brows) {
            const bx = (q[0] - B[0]) / R.brows.halfWidth, by = (q[1] - B[1] - R.brows.lift) / R.brows.halfHeight;
            if (bx * bx + by * by < 1) col = brow;
          }
        }
        const lit = (R.light.ambient + R.light.diffuse * Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2])) * (part.ao ?? 1);
        for (let k = 0; k < 3; k++) C[o * 3 + k] = col[k] * lit;
      }
  }
  const rgba = new Uint8Array(S * S * 4);
  let drawn = 0;
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const s = [0, 0, 0];
      let c = 0;
      for (let b = 0; b < K; b++)
        for (let a = 0; a < K; a++) {
          const o = (j * K + b) * W + i * K + a;
          if (Z[o] === -Infinity) continue;
          c++;
          for (let k = 0; k < 3; k++) s[k] += C[o * 3 + k];
        }
      const o = (j * S + i) * 4;
      for (let k = 0; k < 3; k++) rgba[o + k] = c ? Math.round(Math.min(1, s[k] / c) * 255) : 0;
      rgba[o + 3] = Math.round((c / (K * K)) * 255);
      if (c) drawn++;
    }
  return { size: S, rgba, cover: drawn / (S * S) };
}

/** A PNG file of an RGBA picture (8 bits, no filter). */
export function encodePng(w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'ascii'), data]), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) return console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const J = farJobs(o);
  if (o.dry) {
    console.log(`far-face bake: ${J.jobs.length} heads, ${J.size}×${J.size} px, the window ${JSON.stringify(J.box)} (head-local m)`);
    for (const j of J.jobs) console.log(`  ${j.preset} → ${j.file}`);
    console.log(`  and ${J.index}`);
    return;
  }
  const D = readHead();
  fs.mkdirSync(path.join(ROOT, RULES.out), { recursive: true });
  const done = {};
  for (const j of J.jobs) {
    const B = bakeFarFace(D, ictShape(D, presetCoeffs(D, j.preset)));
    fs.writeFileSync(path.join(ROOT, j.file), encodePng(B.size, B.size, B.rgba));
    done[j.preset] = `${j.preset}.png`;
    console.log(`${j.preset}: ${j.file} (${Math.round(B.cover * 100)} % drawn)`);
  }
  const idxFile = path.join(ROOT, J.index);
  const old = fs.existsSync(idxFile) ? JSON.parse(fs.readFileSync(idxFile, 'utf8')) : {};
  const index = { format: 'farFace', v: 1, about: 'The far-face bake (FEAT-337, scripts/farFaceBake.mjs from src/files/rules/farFace.json): each head preset\'s ICT head from the front, head-local window box [x0, x1, y0, y1] (m) over size² pixels, on the neutral skin `skin`.', size: J.size, box: J.box, skin: RULES.skin, heads: { ...(old.heads ?? {}), ...done } };
  fs.writeFileSync(idxFile, JSON.stringify(index, null, 2).replace(/\r?\n/g, '\r\n') + '\r\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
