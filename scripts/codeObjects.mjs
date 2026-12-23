#!/usr/bin/env node
/**
 * Check the project's 📦 Objects library: public/library/objects/<id>/ (entry.json, object.glb, its levels) and its
 * index.json. Every object is a file, not a script (FEAT-200): the kit (armour, garments, headgear, shields,
 * weapons, tools and jewellery), the kraken and the ship objects, the shipyard, torpedo, terminal, couch, cenote,
 * climb gym and animals, the dragon and the rest. No code lists them (WP-O): the index does, and each entry.json
 * says what it is (name, category, tags, notes).
 *
 *   node scripts/codeObjects.mjs          check them, and take an object whose folder is gone out of the index
 *   node scripts/codeObjects.mjs --check  exit 1 if an object is not whole (objects/fileCheck.js checkObjectFiles), or a
 *                                         part named a plant's (leaves, grass …) is of wood or skin (checkPartMaterials)
 */
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, INDEX_FORMAT } from './devObjects.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);
const checkOnly = process.argv.includes('--check');

let differ = 0;
let index = { format: INDEX_FORMAT, version: 1, items: [] };
try {
  const j = JSON.parse(await readFile(base('index.json'), 'utf8'));
  if (j?.format === INDEX_FORMAT && Array.isArray(j.items)) index = j;
} catch {
  // (no index yet)
}

const { checkObjectFiles, checkPartMaterials } = await import('../src/objects/fileCheck.js');
const readF = (id, n) => readFile(base(id, n)).then((b) => new Uint8Array(b)).catch(() => null);
// (an object taken out of the library: its folder removed, its item gone from the index as it is written)
const gone = [];
for (const it of index.items) if (!(await readF(it.id, 'entry.json'))) gone.push(it.id);
if (!checkOnly && gone.length) {
  index.items = index.items.filter((x) => !gone.includes(x.id));
  console.log('code objects: taken out of the index (no folder): ' + gone.join(', '));
}
// (every object: whole as a file, objects/fileCheck.js)
for (const it of index.items) {
  const bad = await checkObjectFiles(readF, it.id, index);
  for (const b of bad) console.error('code objects: ' + b);
  differ += bad.length;
}
// (every object's parts: a plant's leaves or grass not of timber or skin, objects/partMaterials.js)
for (const it of index.items) {
  const E = await readFile(base(it.id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  const bad = checkPartMaterials(E);
  for (const b of bad) console.error('code objects: ' + b);
  differ += bad.length;
}
if (!checkOnly) {
  if (gone.length) {
    await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1) + '\n');
    await rename(base('index.json') + '.tmp', base('index.json'));
  }
  console.log(`code objects: ${index.items.length} files checked, ${differ} not whole`);
} else {
  if (differ) {
    console.error(`code objects: ${differ} not whole`);
    process.exit(1);
  }
  console.log(`code objects: ${index.items.length} are files (whole)`);
}
