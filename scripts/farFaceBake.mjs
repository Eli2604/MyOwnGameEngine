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
 * The presets' pictures (lit, for the head presets' previews and the tests). The far rung bakes each person's own at run time
 * with the same drawing (src/operator/farFace.js, WP-FARFACE: docs/engine/people/hair-and-faces.md, the far-face bake).
 */
import fs from 'node:fs';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseIctHead, ictShape } from '../src/operator/ictHead.js';
import { clampIdentity } from '../src/sim/faceIdentity.js';
import { faceRasterNow, faceMarks } from '../src/operator/farFace.js';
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

/**
 * The bake of one head: H its head-local positions (ictShape's), D the head. → { size, rgba (Uint8Array size² × 4, rows top
 * down), cover (the share of pixels drawn) }. Drawn three times finer and averaged (its edges smooth). The drawing itself is
 * the figure's (src/operator/farFace.js faceRaster: the far rung bakes each person's face with it, WP-FARFACE).
 */
export function bakeFarFace(D, H, R = RULES) {
  const parts = D.parts.filter((p) => R.parts.includes(p.name));
  const partOf = (i) => parts.find((p) => i >= p.s && i < p.s + p.c);
  const tris = [];
  for (let t = 0; t < D.idx.length; t += 3) if (partOf(D.idx[t])) tris.push(D.idx[t], D.idx[t + 1], D.idx[t + 2]);
  const kind = (i) => {
    const n = partOf(i).name;
    return n === 'eyeL' ? 0 : n === 'eyeR' ? 1 : -1;
  };
  return faceRasterNow({ pos: H, tris, kind, ao: (i) => partOf(i).ao ?? 1, ...faceMarks(D, H, R) }, R);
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
