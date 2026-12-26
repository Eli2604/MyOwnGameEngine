#!/usr/bin/env node
/**
 * The human figure's sculpted parts baked to files (WP-RIGFAST, FEAT-372; FEAT-200: the files are the source): each
 * part of operator/sculpt.js (CHUNKS) the figures are built from, at the spacings every figure uses (operator/rig.js LOD game and low),
 * sculpted here once (SC.polygonize: what the workers made on every visit) and written as a .glb
 * (files/figureSculpt.js encodePart: the sculpt's arrays exactly) into
 * public/library/objects/creatures/humans/human/sculpt/, with its index.json. operator/rig.js sculptParts reads them.
 *
 *   node scripts/bakeFigureParts.mjs                  bake every part (BAKE), the index written
 *   node scripts/bakeFigureParts.mjs --only face,anat those parts only (at every level they are baked at)
 *   node scripts/bakeFigureParts.mjs --lod low        those levels only (game, low)
 *   node scripts/bakeFigureParts.mjs --check          sculpt them again and compare: exit 1 where a file is missing,
 *                                                     differs from the sculpt's output, or was made by other code
 *                                                     (a change to sculpt.js, faceRig.js or faceTeeth.js: bake again)
 *
 * The --check of every part takes about a minute (one thread); test/figureSculptFiles.test.js checks the 'low' ones
 * and the two faces at 'game' (the face rig is only sculpted at the fine spacings).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SC } from '../src/operator/sculpt.js';
import { LOD } from '../src/operator/rig.js';
import { SCULPT_FILES, SCULPT_FORMAT, partKey, partFile, encodePart, partCodeVersion } from '../src/files/figureSculpt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = path.join(ROOT, 'public', ...SCULPT_FILES.split('/').filter(Boolean));

/** The spacing each part is sculpted at for a level (as operator/rig.js asks for it: the bare and anatomical parts at the person's, the face's). */
export const spacingOf = (lod, n) => {
  const H = LOD[lod];
  return { anat: H.person, personBare: H.person, faceBare: H.face }[n] ?? H[n];
};
/**
 * What is baked: level → parts (the soldier's PARTS and the bare body's at game and low: what every figure and the Rig
 * are built from). Not 'full' (the first-person arms' finer set, operator/rig.js loadViewModelAssets: 11 MB more, sculpted
 * in the background after the game's set) nor 'far' (no caller): those are sculpted.
 */
export const BAKE = {
  game: ['person', 'carrier', 'legs', 'face', 'hands', 'gun', 'mag', 'personBare', 'faceBare', 'handsBare', 'anat'],
  low: ['person', 'carrier', 'legs', 'face', 'hands', 'gun', 'mag', 'personBare', 'faceBare', 'handsBare', 'anat'],
};

/** The list (filtered): [{ lod, n, h, key, file }], each key once (two levels at one spacing: one file). */
export function bakeList({ only = null, lods = null } = {}) {
  const out = [], seen = new Set();
  for (const [lod, names] of Object.entries(BAKE)) {
    if (lods && !lods.has(lod)) continue;
    for (const n of names) {
      if (only && !only.has(n)) continue;
      const h = spacingOf(lod, n), key = partKey(n, h);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ lod, n, h, key, file: partFile(n, h) });
    }
  }
  return out;
}

/** A part sculpted now and encoded as its file would be. → { bytes, code, v, t } */
export async function sculptFile(n, h) {
  const d = SC.polygonize(n, null, h);
  const code = await partCodeVersion(n);
  return { bytes: encodePart(d, { part: n, h, code }), code, v: d.pos.length / 3, t: d.idx.length / 3 };
}

/** Compare the files with the sculpt (list: bakeList's). → [what differs] */
export async function checkParts(list) {
  const index = readIndex();
  const bad = [];
  for (const it of list) {
    const e = index?.parts?.[it.key];
    const p = path.join(DIR, it.file);
    if (!e || !fs.existsSync(p)) {
      bad.push(`${it.key}: no file (node scripts/bakeFigureParts.mjs --only ${it.n})`);
      continue;
    }
    const S = await sculptFile(it.n, it.h);
    if (e.code !== S.code) bad.push(`${it.key}: baked by other code (${e.code}, now ${S.code}): node scripts/bakeFigureParts.mjs --only ${it.n}`);
    else if (!Buffer.from(fs.readFileSync(p)).equals(Buffer.from(S.bytes))) bad.push(`${it.key}: the file differs from the sculpt's output: node scripts/bakeFigureParts.mjs --only ${it.n}`);
  }
  return bad;
}

export function readIndex() {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
  } catch {
    return null;
  }
}
const crlf = (s) => s.replace(/\r?\n/g, '\r\n');

async function main(argv) {
  const arg = (k) => {
    const i = argv.indexOf(k);
    return i >= 0 && argv[i + 1] ? new Set(argv[i + 1].split(',')) : null;
  };
  const list = bakeList({ only: arg('--only'), lods: arg('--lod') });
  if (argv.includes('--check')) {
    const bad = await checkParts(list);
    for (const b of bad) console.log('  ' + b);
    console.log(bad.length ? `${bad.length} of ${list.length} figure parts not as the sculpt makes them` : `${list.length} figure parts as the sculpt makes them`);
    process.exit(bad.length ? 1 : 0);
  }
  fs.mkdirSync(DIR, { recursive: true });
  const index = readIndex() ?? { format: SCULPT_FORMAT, parts: {} };
  index.format = SCULPT_FORMAT;
  index.about = 'The human figure\'s sculpted parts (operator/sculpt.js), one .glb per part and spacing: baked by scripts/bakeFigureParts.mjs, read by operator/rig.js sculptParts (files/figureSculpt.js). Not 📦 objects of their own.';
  index.parts ??= {};
  for (const it of list) {
    const t0 = performance.now();
    const S = await sculptFile(it.n, it.h);
    fs.writeFileSync(path.join(DIR, it.file), S.bytes);
    index.parts[it.key] = { file: it.file, part: it.n, h: it.h, code: S.code, v: S.v, t: S.t, bytes: S.bytes.length };
    console.log(`${it.key.padEnd(22)} ${String(S.v).padStart(7)} vertices ${(S.bytes.length / 1e6).toFixed(2)} MB  ${Math.round(performance.now() - t0)} ms`);
  }
  index.parts = Object.fromEntries(Object.entries(index.parts).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(path.join(DIR, 'index.json'), crlf(JSON.stringify(index, null, 1) + '\n'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
