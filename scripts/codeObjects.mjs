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
 *   node scripts/codeObjects.mjs --check  exit 1 if any file or entry is not as the code makes it, or an object
 *                                         no code makes (its files the source, FEAT-200) is not whole, or a
 *                                         part named a plant's (leaves, grass …) is of wood or skin (fileCheck.js)
 *
 * An object whose file is its source (FEAT-200: a recipe with `file: true`, objects/fileObjects.js; its code deleted)
 * is not made again: it is checked as a file with the rest no code makes (objects/fileCheck.js).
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
const made = await exampleObjects(store);
// (the objects whose files are their source: checked, not made: objects/fileObjects.js, FEAT-200)
const fileIds = new Set(CODE_OBJECT_EXAMPLES.filter((r) => r.file).map((r) => r.id));
// (their levels of detail, defined up front: objects/exampleLevels.js, made by their recipes, FEAT-199)
const { saveLod } = await import('../src/objects/library.js');
const { exampleLevelsOf } = await import('../src/objects/exampleLevels.js');
for (const x of made) {
  if (fileIds.has(x.id)) continue;
  const L = exampleLevelsOf(x.id, x.entry);
  // (a textured scan's mesh is read through the browser's image decoder: its levels are made there, not here)
  if (L && !(x.entry?.tags ?? []).includes('scan')) x.entry = await saveLod(store, x.id, { levels: L.levels, thresholds: L.thresholds });
}
// (every example object belongs in the project library as a file: the code-built ones, the kit
// (armour, garments, headgear, shields, weapons, tools) and the movie's kraken and frigates)
const want = new Set(made.filter((x) => !fileIds.has(x.id)).map((x) => x.id));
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
// (the objects no code makes: their files are the source (FEAT-200), checked as files: objects/fileCheck.js)
const { checkObjectFiles } = await import('../src/objects/fileCheck.js');
const readF = (id, n) => readFile(base(id, n)).then((b) => new Uint8Array(b)).catch(() => null);
// (an object taken out of the library: its folder removed, its item gone from the index as it is written)
const gone = [];
for (const it of index.items) if (!want.has(it.id) && !(await readF(it.id, 'entry.json'))) gone.push(it.id);
if (!checkOnly && gone.length) {
  index.items = index.items.filter((x) => !gone.includes(x.id));
  console.log('code objects: taken out of the index (no folder): ' + gone.join(', '));
}
const asFiles = index.items.filter((x) => !want.has(x.id));
for (const it of asFiles) {
  const bad = await checkObjectFiles(readF, it.id, index);
  for (const b of bad) console.error('code objects: ' + b);
  differ += bad.length;
}
// (every object's parts: a plant's leaves or grass not of timber or skin, objects/partMaterials.js)
const { checkPartMaterials, checkObjectLooks } = await import('../src/objects/fileCheck.js');
for (const it of index.items) {
  const E = await readFile(base(it.id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  // (and its looks' images there: the frigate's flags; a file object's are checked with it above)
  const bad = [...checkPartMaterials(E), ...(want.has(it.id) && E ? await checkObjectLooks(readF, E) : [])];
  for (const b of bad) console.error('code objects: ' + b);
  differ += bad.length;
}
if (!checkOnly) {
  await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1) + '\n');
  await rename(base('index.json') + '.tmp', base('index.json'));
  console.log(`code objects: wrote ${list.length} to ${LIBRARY_DIR.join('/')}/`);
} else {
  if (differ) {
    console.error(`code objects: ${differ} differ from the code (run node scripts/codeObjects.mjs) or are not whole`);
    process.exit(1);
  }
  console.log(`code objects: ${want.size} match the code, ${asFiles.length} are files (whole)`);
}
