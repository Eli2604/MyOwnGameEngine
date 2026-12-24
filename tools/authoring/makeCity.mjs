/**
 * The city generator as a tool that writes files (FEAT-205 (e) 8, PLAN3 HI): what src/world/gen/city/ makes from a seed (the
 * streets, the plots, which building stands where, the buildings' plans) written once, so the scenes read it and
 * nothing is generated when they open.
 *
 *   node tools/authoring/makeCity.mjs buildings     every city building set the scenes place, a file each
 *                                           (models/cityBuildingDesign.js: public/library/objects/buildings/city/<set>,
 *                                           their pieces stored once for all the sets in buildings/city/parts/); the
 *                                           files of sets no scene or library object places removed; each building of
 *                                           the scenes given its file's id (`file`: read as it is, no plan made)
 *
 *   node tools/authoring/makeCity.mjs scene         each city place of the scenes (its zone with a `city` and a cityStreets) made
 *                                           again from its seed and the rules (src/files/rules/cityRules.json;
 *                                           src/world/gen/city/cityMake.js cityOfZone): its layout (`city.layout`: what its
 *                                           crowd, traffic, police and people read), its streets' layout, its buildings
 *                                           (each its file), their furniture where it stands, its insides as places
 *                                           of their own; written into the scene's file (the buildings' files first),
 *                                           baked (src/world/gen/city/cityBake.js, FEAT-269): its ground a terrain with
 *                                           its streets and railway as routes, its blocks as areas
 *
 * The sets: the library's three (the baked examples' and the tests': a shop, a terraced house, a block of flats) and
 * every city building of the scenes' files (the Port city's).
 */
import { readFile, readdir, rm, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeCityBuildingFiles, cityBuildingFileId, cityFabric, CITY_PARTS } from '../../src/models/cityBuildingDesign.js';
import { cityBuildingsOf } from '../../src/models/cityBuilding.js';
import { bakeCity } from '../../src/world/gen/city/cityMake.js';
import { isBakedCity } from '../../src/world/gen/city/cityBake.js';
import { writeObject, readIndex, LIBRARY_DIR } from '../../scripts/devObjects.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The scenes whose files hold city buildings (the region's three cities, FEAT-272: tools/authoring/makeRegion.mjs). */
export const CITY_SCENES = ['portCity', 'region'];
/** The scenes whose city places `scene` makes again (the region's are made by tools/authoring/makeRegion.mjs, with its links). */
export const BAKED_SCENES = ['portCity'];
/** The library's own sets (the baked examples city-shop, city-house, city-apartments; the tests'; the model's defaults). */
export const LIBRARY_SETS = [
  { kind: 'shop', width: 10, depth: 8, floors: 1 },
  { kind: 'house', width: 8, depth: 8, floors: 2 },
  { kind: 'apartments', width: 14, depth: 10, floors: 3 },
  // (the model's defaults: one placed in the editor as it comes)
  { kind: 'apartments', width: 20, depth: 14, floors: 3, floorH: 2.8, seed: 1 },
];

const sceneFile = (key) => join(ROOT, 'public', 'examples', 'scenes', key, `${key}.scene.json`);

/** The sets to write: id → its fabric's params. */
async function setsWanted() {
  const sets = new Map();
  const add = (p) => {
    const id = cityBuildingFileId(p);
    if (!sets.has(id)) sets.set(id, cityFabric(p));
  };
  LIBRARY_SETS.forEach(add);
  for (const key of CITY_SCENES) cityBuildingsOf(JSON.parse(await readFile(sceneFile(key), 'utf8'))).forEach(add);
  return sets;
}

/** A scene's file written (one line, as the scenes' files are) and its size in the scenes' index (as git keeps it: LF). */
async function writeSceneFile(key, F) {
  const text = JSON.stringify(F) + '\r\n';
  await writeFile(sceneFile(key), text);
  const ip = join(ROOT, 'public', 'examples', 'scenes', 'index.json');
  const I = await readFile(ip, 'utf8');
  const at = I.indexOf(`"id": "${key}",`);
  const m = at < 0 ? null : /"bytes": \d+/.exec(I.slice(at));
  if (m) await writeFile(ip, I.slice(0, at + m.index) + `"bytes": ${Buffer.byteLength(text) - 1}` + I.slice(at + m.index + m[0].length));
}

/**
 * The files of the building sets given (id → its fabric's params) written (their pieces once): → { written: Set of
 * ids, pieces, bytes }. `only`: skip the sets whose file is there already (the region's new city, makeRegion.mjs).
 */
export async function writeSets(sets, { only = false } = {}) {
  const made = new Set(), written = new Set();
  let bytes = 0, pieces = 0;
  const have = only ? new Set((await readIndex(ROOT)).items.map((x) => x.id)) : new Set();
  for (const [id, p] of sets) {
    if (have.has(id)) continue;
    for (const F of await makeCityBuildingFiles(p, id, made)) {
      if (have.has(F.id)) continue;
      await writeObject(ROOT, { entry: F.entry, files: F.files, compact: true });
      written.add(F.id);
      if (F.id !== id) pieces++;
      bytes += F.files.reduce((a, f) => a + Buffer.from(f.data, 'base64').length, 0) + JSON.stringify(F.entry).length;
    }
  }
  return { written, pieces, bytes };
}

async function writeBuildings() {
  const t0 = Date.now();
  const sets = await setsWanted();
  const { written, pieces, bytes } = await writeSets(sets);
  // (the files of sets and pieces nothing places now: gone, from the disk and the index)
  const base = join(ROOT, ...LIBRARY_DIR, 'buildings', 'city');
  const gone = [];
  for (const [dir, prefix] of [[base, 'buildings/city/'], [join(base, 'parts'), CITY_PARTS]]) {
    for (const d of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!d.isDirectory() || d.name === 'parts') continue;
      const id = prefix + d.name;
      if (written.has(id)) continue;
      await rm(join(dir, d.name), { recursive: true });
      gone.push(id);
    }
  }
  if (gone.length) {
    const I = await readIndex(ROOT);
    I.items = I.items.filter((x) => !gone.includes(x.id));
    const ip = join(ROOT, ...LIBRARY_DIR, 'index.json');
    await writeFile(ip + '.tmp', JSON.stringify(I, null, 1) + '\n');
    await rename(ip + '.tmp', ip);
  }
  // (each building of the scenes: its file named, so opening the scene makes no plan to find it)
  for (const key of CITY_SCENES) {
    const F = JSON.parse(await readFile(sceneFile(key), 'utf8'));
    for (const p of cityBuildingsOf(F)) p.file = cityBuildingFileId(p);
    await writeSceneFile(key, F);
  }
  console.log(`city buildings: ${sets.size} sets, ${pieces} pieces (${written.size} files), ${(bytes / 1048576).toFixed(1)} MB; ${gone.length} old removed; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

/** Each scene's city places made again and written into its file. */
async function writeScenes() {
  for (const key of BAKED_SCENES) {
    const t0 = Date.now();
    const F = JSON.parse(await readFile(sceneFile(key), 'utf8'));
    const done = [];
    const S = F.scene;
    for (const [k, zd] of Object.entries(S.zones ?? {})) {
      if (!zd?.city || !(zd.objects?.some((o) => o.type === 'cityStreets') || isBakedCity(zd))) continue;
      const { zone, interiors } = bakeCity(zd, k);
      S.zones[k] = zone;
      Object.assign(S.zones, interiors);
      done.push(`${k} (${zone.city.layout.buildings.length} buildings, ${Object.keys(interiors).length} insides)`);
    }
    await writeSceneFile(key, F);
    console.log(`${key}: ${done.join(', ')}; ${(Buffer.byteLength(JSON.stringify(F)) / 1048576).toFixed(2)} MB; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
}

// (run as a script; imported (makeRegion.mjs: writeSets), nothing runs)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const what = process.argv.slice(2);
  if (!what.length || what.includes('buildings')) await writeBuildings();
  if (!what.length || what.includes('scene')) await writeScenes();
}
