#!/usr/bin/env node
/**
 * Write the example objects (src/objects/examples.js: the kit, the kraken and the frigates, and the
 * code-built objects of src/objects/codeObjects.js, FEAT-177) into the project's 📦 Objects library:
 * public/library/objects/<id>/ (entry.json and object.glb) and its index.json. The editor loads them
 * at start (objects/projectLibrary.js), so scenes can place them by id and they can be edited in the
 * Objects module. Every example is a file, not a script: armour, garments, headgear, shields and
 * weapons (objects/kit/), the kraken and the ship objects, the shipyard, torpedo, terminal, couch,
 * cenote, climb gym and animals, the dragon and the rest.
 *
 *   node scripts/codeObjects.mjs          write them and update the index
 *   node scripts/codeObjects.mjs --check  exit 1 if any file or entry is not as the code makes it
 *
 * The creatures whose files are the source (FEAT-200: objects/creatureFiles.js CREATURE_FILE_OBJECTS, the hoofed ones and
 * the fox: their object.glb, its levels and their figure.glb, what the world draws) are not made here: their files are
 * checked (checkCreatureFile: the entry, its models and levels read, the figure whole: objects/figureFile.js
 * checkFigure, all in the index) and left as they are.
 *
 * Their levels of detail (FEAT-199): objects/exampleLevels.js, made by their recipes (lod1.glb, … beside object.glb).
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, INDEX_FORMAT, safeName } from './devObjects.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);
const b64 = (u8) => Buffer.from(u8).toString('base64');
const checkOnly = process.argv.includes('--check');

const { ModelStore } = await import('../src/editor/modelStore.js');
const { exampleObjects } = await import('../src/objects/examples.js');
const { CODE_OBJECT_EXAMPLES } = await import('../src/objects/codeObjects.js');

const store = new ModelStore();
// (those whose files are the source are read, not made: checked below, never written)
const made = (await exampleObjects(store)).filter((x) => !x.fromFile);
// (their levels of detail, defined up front: objects/exampleLevels.js, made by their recipes, FEAT-199)
const { saveLod } = await import('../src/objects/library.js');
const { exampleLevelsOf } = await import('../src/objects/exampleLevels.js');
for (const x of made) {
  const L = exampleLevelsOf(x.id, x.entry);
  // (a textured scan's mesh is read through the browser's image decoder: its levels are made there, not here)
  if (L && !(x.entry?.tags ?? []).includes('scan')) x.entry = await saveLod(store, x.id, { levels: L.levels, thresholds: L.thresholds });
}
// (every example object belongs in the project library as a file: the code-built ones, the kit
// (armour, garments, headgear, shields, weapons, tools) and the movie's kraken and frigates)
const want = new Set(made.map((x) => x.id));
const list = [];
let differ = 0;

let index = { format: INDEX_FORMAT, version: 1, items: [] };
try {
  const j = JSON.parse(await readFile(base('index.json'), 'utf8'));
  if (j?.format === INDEX_FORMAT && Array.isArray(j.items)) index = j;
} catch {
  // (no index yet)
}

for (const { id, entry } of made.filter((x) => want.has(x.id))) {
  const files = await store.files(id);
  const main = files.find((f) => f.name === entry.main)?.data ?? new Uint8Array();
  const prev = (await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null)) ?? null;
  const prevGlb = await readFile(base(id, entry.main)).catch(() => null);
  // (the entry saved by writeObject has its savedAt and files' sizes; compare what the code makes)
  const { savedAt, ...body } = prev ?? {};
  const changed = body.id !== entry.id || body.rev !== entry.rev || body.rig?.kind !== entry.rig?.kind || body.physics?.environment !== entry.physics?.environment || body.hitZones?.length !== entry.hitZones?.length || body.pieces?.length !== entry.pieces?.length || !prevGlb || !Buffer.from(main).equals(prevGlb);
  // (its levels' files the same as their recipes make them)
  let lodSame = JSON.stringify(body.lod ?? null) === JSON.stringify(entry.lod ?? null);
  for (const f of files.filter((q) => /^lod\d+\.glb$/i.test(q.name))) {
    const had = await readFile(base(id, f.name)).catch(() => null);
    if (!had || !Buffer.from(f.data).equals(had)) lodSame = false;
  }
  if (!changed && !lodSame) differ++;
  if (changed) differ++;
  if (checkOnly) {
    if (!index.items.some((x) => x.id === id)) differ++;
    continue;
  }
  // (one the same as the code makes it, its entry the same too: left as written, its savedAt kept)
  if (!changed && lodSame && JSON.stringify(body) === JSON.stringify(JSON.parse(JSON.stringify(entry))) && index.items.some((x) => x.id === id)) continue;
  const dir = base(id);
  await mkdir(dir, { recursive: true });
  const written = [];
  for (const f of files) {
    const name = safeName(f.name, 'file');
    await writeFile(join(dir, name), Buffer.from(f.data));
    written.push(name);
  }
  const when = new Date().toISOString();
  const E = { ...entry, savedAt: when };
  await writeFile(join(dir, 'entry.json'), JSON.stringify(E, null, 1) + '\n');
  const item = { id, name: entry.name, rev: entry.rev ?? 0, savedAt: when, files: files.map((f) => f.name) };
  index.items = [...index.items.filter((x) => x.id !== id), item].sort((a, b) => a.name.localeCompare(b.name));
  list.push({ id, files: written });
}
// (the creatures whose files are the source: checked, never written; objects/creatureFiles.js)
const { CREATURE_FILE_OBJECTS, checkCreatureFile } = await import('../src/objects/creatureFiles.js');
for (const { id } of CREATURE_FILE_OBJECTS) {
  const bad = await checkCreatureFile(id);
  for (const b of bad) console.error(`code objects: ${b}`);
  if (bad.length) differ++;
}
if (!checkOnly) {
  await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1) + '\n');
  await rename(base('index.json') + '.tmp', base('index.json'));
  console.log(`code objects: wrote ${list.length} to ${LIBRARY_DIR.join('/')}/`);
} else {
  if (differ) {
    console.error(`code objects: ${differ} differ from the code (run node scripts/codeObjects.mjs)`);
    process.exit(1);
  }
  console.log(`code objects: ${want.size} match the code, ${CREATURE_FILE_OBJECTS.length} creatures from their files are good`);
}
