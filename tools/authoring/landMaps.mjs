#!/usr/bin/env node
/**
 * The lands' heightmaps (FEAT-205 (c), WP-LANDDATA): public/library/lands/<land>.land.json (its header) and
 * <land>.heights.bin (its heights, src/files/landMaps.js's encoding), made from the land's height function (the one its
 * places' voxels are made of: tools/authoring/lands/dragonIsle.js LANDS.dragonIsle.drawn), sampled every `cell` metres over its
 * box. The sea round the places, the frigate's bed off her grid and the voyages' depths read the file
 * (src/files/landMaps.js landMap). Its numbers (the box, the cell, the floor, the step) are tools/authoring/landMaps.json's.
 * Run it after changing the land's function or that file; --check says whether the files on the disk are as it makes
 * them (exit 1 if not) and writes nothing:
 *
 *   node tools/authoring/landMaps.mjs [land …] [--check]     (none: every land in landMaps.json)
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const SPEC = JSON.parse(await readFile(new URL('./landMaps.json', import.meta.url), 'utf8'));
const { encodeHeights, decodeHeights, LAND_FILES } = await import('../../src/files/landMaps.js');

const ABOUT =
  "A land's heights above the sea (FEAT-205 (c)): a grid from origin [x, z] (world metres) every `cell` metres, nx × nz points, row by row (z, then x), in `heights` (int16 steps of `scale` m kept as differences, deflated: src/files/landMaps.js), bilinear between them, `floor` outside. Made from the land's height function by tools/authoring/landMaps.mjs (do not edit here); read by src/files/landMaps.js for the sea round the places, the frigate's bed and the voyages' depths.";

/** The land's files: { head (its JSON's text), bin (its heights' bytes) }. */
async function make(name) {
  const S = SPEC.lands[name];
  if (!S) throw new Error(`no land "${name}" in tools/authoring/landMaps.json`);
  const { LANDS } = await import(pathToFileURL(join(ROOT, S.from)).href);
  const L = LANDS[name];
  if (!L?.drawn) throw new Error(`${S.from}: no LANDS.${name}.drawn`);
  const [x0, z0, x1, z1] = S.box;
  const nx = Math.round((x1 - x0) / S.cell) + 1;
  const nz = Math.round((z1 - z0) / S.cell) + 1;
  const h = new Float64Array(nx * nz);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) h[i + nx * k] = Math.max(S.floor, L.drawn(x0 + i * S.cell, z0 + k * S.cell));
  const bin = deflateSync(encodeHeights(h, nx, nz, S.scale), { level: 9 });
  const file = LAND_FILES[name] ?? `library/lands/${name}.land.json`;
  const heights = `${name}.heights.bin`;
  const head = { format: 'fireSim.land', version: 1, id: name, about: ABOUT, from: S.from, origin: [x0, z0], cell: S.cell, nx, nz, floor: S.floor, scale: S.scale, heights };
  return { file, heights, text: JSON.stringify(head, null, 1).replace(/\[\n\s+(-?[\d.]+),\n\s+(-?[\d.]+)\n\s+\]/g, '[$1, $2]') + '\n', bin, nx, nz };
}

const args = process.argv.slice(2);
const check = args.includes('--check');
const names = args.filter((a) => !a.startsWith('--'));
let bad = 0;
for (const name of names.length ? names : Object.keys(SPEC.lands)) {
  const M = await make(name);
  const dir = join(ROOT, 'public', M.file, '..');
  const headPath = join(ROOT, 'public', M.file);
  const binPath = join(dir, M.heights);
  if (check) {
    const head = JSON.parse(await readFile(headPath, 'utf8').catch(() => 'null'));
    const bin = await readFile(binPath).catch(() => null);
    const want = JSON.parse(M.text);
    let same = !!head && !!bin && JSON.stringify(head) === JSON.stringify(want);
    if (same) {
      // (compared as heights: the deflated bytes may differ by the zlib that wrote them)
      const a = await decodeHeights(new Uint8Array(bin), M.nx, M.nz, want.scale);
      const b = await decodeHeights(new Uint8Array(M.bin), M.nx, M.nz, want.scale);
      for (let c = 0; c < a.length && same; c++) same = a[c] === b[c];
    }
    console.log(`${name}: ${same ? 'as the function makes it' : 'differs from the function (node tools/authoring/landMaps.mjs)'}`);
    if (!same) bad++;
    continue;
  }
  await mkdir(dir, { recursive: true });
  await writeFile(headPath, M.text);
  await writeFile(binPath, M.bin);
  console.log(`${name}: ${M.nx} × ${M.nz} heights, ${(M.bin.length / 1024).toFixed(0)} kB → public/${M.file}`);
}
process.exitCode = bad ? 1 : 0;
