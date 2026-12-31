/**
 * The city generator as a tool that writes files (FEAT-205 (e) 8, PLAN3 HI): what src/world/gen/city/ makes from a seed (the
 * streets, the plots, which building stands where, the buildings' plans) written once, so the scenes read it and
 * nothing is generated when they open.
 *
 *   node tools/authoring/makeCity.mjs buildings     every city building set the scenes place, a file each
 *                                           (world/gen/city/cityBuildingDesign.js: public/library/objects/buildings/city/<set>,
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
 *   node tools/authoring/makeCity.mjs parkcity      the Park city (WP-PARKS2, FEAT-479: src/files/rules/parkCity.json), an example city of
 *                                           480 m with a large, a medium and a small park: the generator run once and baked as
 *                                           the Port city's, public/examples/scenes/parkCity/ written (its scene, project,
 *                                           thumbnail, its line in the scenes' index). Its building files are not written:
 *                                           made in memory here (cityBuildingFileFor) and by the page as it opens (59 sets
 *                                           the library has not got: written they were 382 files, 9.3 MB, the city meshes
 *                                           over test/cityFiles.test.js's budget). Not one of CITY_SCENES or BAKED_SCENES
 *                                           (`buildings` would write its files): made again by this command only
 *
 *   node tools/authoring/makeCity.mjs compact       the city's building files on the disk made small as `buildings` writes them
 *                                           (FEAT-220, objects/glbCompact.js: no normals, the same points one, 16-bit
 *                                           indices; their triangles read back the same), their entries' sizes with them
 *
 * The sets: the library's three (the baked examples' and the tests': a shop, a terraced house, a block of flats) and
 * every city building of the scenes' files (the Port city's).
 */
import { readFile, readdir, rm, writeFile, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeCityBuildingFiles, cityBuildingFileId, cityFabric, CITY_PARTS, cityBuildingFileFor } from '../../src/world/gen/city/cityBuildingDesign.js';
import { cityBuildingsOf } from '../../src/world/gen/city/cityFiles.js';
import { bakeCity } from '../../src/world/gen/city/cityMake.js';
import { isBakedCity } from '../../src/world/gen/city/cityBake.js';
import { writeObject, readIndex, LIBRARY_DIR } from '../../scripts/devObjects.mjs';
import { compactGlb } from '../../src/objects/glbCompact.js';
import { cityPlace } from '../../src/world/gen/city/cityPlace.js';
import PARK_CITY from '../../src/files/rules/parkCity.json' with { type: 'json' };
import { addFlights } from './makeFlyThrough.mjs';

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

/**
 * A scene's file written (one line, as the scenes' files are) and its size in the scenes' index (as git keeps it: LF). Its
 * insides once, in their buildings (a zone that is a place lifted out of its object left out, as files/sceneFile.js
 * toSceneFile leaves it: models/composite.js liftPlaces lifts it again; FEAT-220).
 */
export async function writeSceneFile(key, F) {
  for (const [k, z] of Object.entries(F.scene?.zones ?? {})) if (z?.type === 'place') delete F.scene.zones[k];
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
      const C = compactSet(F);
      // (a file the same as on the disk is left as it is: its picture, its time; one that changed keeps its picture,
      // to be made again by the bake as its rev is newer, FEAT-220)
      const dir = join(ROOT, ...LIBRARY_DIR, ...F.id.split('/'));
      const disk = await readFile(join(dir, 'entry.json'), 'utf8').then(JSON.parse, () => null);
      // (a piece's id is its shape's hash: one on the disk is that shape already, its rounding aside)
      if (disk && (F.id !== id || (await sameAsDisk(C, disk, dir)))) {
        written.add(F.id);
        continue;
      }
      // (its picture kept: given as its file's address, so the writer keeps it and the rev it showed, devObjects.mjs)
      if (disk) C.entry = { ...C.entry, created: disk.created ?? C.entry.created, rev: Math.max(C.entry.rev ?? 0, (disk.rev ?? 0) + 1), ...(disk.thumbFile ? { thumb: `library/objects/${F.id}/${disk.thumbFile}` } : {}) };
      await writeObject(ROOT, { entry: C.entry, files: C.files, compact: true });
      written.add(F.id);
      if (F.id !== id) pieces++;
      bytes += C.files.reduce((a, f) => a + Buffer.from(f.data, 'base64').length, 0) + JSON.stringify(C.entry).length;
    }
  }
  return { written, pieces, bytes };
}

/**
 * A building's files made small (FEAT-220): its mesh's .glb without normals, its points welded, its indices 16-bit
 * (objects/glbCompact.js), its entry's sizes as they are then. → { entry, files } (the same when nothing is smaller).
 */
export function compactSet(F) {
  const main = F.entry.main ?? 'object.glb';
  const sizes = {};
  const files = F.files.map((f) => {
    if (f.name !== main) return f;
    const c = compactGlb(new Uint8Array(Buffer.from(f.data, 'base64')));
    if (!c) return f;
    sizes[f.name] = c.length;
    return { ...f, data: Buffer.from(c).toString('base64') };
  });
  const entry = Object.keys(sizes).length ? { ...F.entry, files: (F.entry.files ?? []).map((x) => (sizes[x.name] != null ? { ...x, size: sizes[x.name] } : x)) } : F.entry;
  return { entry, files };
}

/** Is a set's file (its entry and files, compactSet's) what the disk has? (its time, rev and picture aside) */
async function sameAsDisk(C, disk, dir) {
  // (as data: the library's writer puts an entry's keys in its own order)
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const strip = ({ savedAt: _s, rev: _r, thumb: _p, thumbFile: _t, thumbRev: _q, ...e }) => JSON.stringify(sorted(e));
  if (strip(C.entry) !== strip(JSON.parse(JSON.stringify(disk)))) return false;
  for (const f of C.files) {
    const b = await readFile(join(dir, f.name)).catch(() => null);
    if (!b || !b.equals(Buffer.from(f.data, 'base64'))) return false;
  }
  return true;
}

/** The city's building files on the disk made small (their .glb and its size in their entry; nothing else of them changed). */
async function compactBuildings() {
  const base = join(ROOT, ...LIBRARY_DIR, 'buildings', 'city');
  let before = 0, after = 0, n = 0;
  const dirs = [];
  for (const d of await readdir(base, { withFileTypes: true })) if (d.isDirectory()) d.name === 'parts' ? (await readdir(join(base, 'parts'), { withFileTypes: true })).forEach((q) => q.isDirectory() && dirs.push(join(base, 'parts', q.name))) : dirs.push(join(base, d.name));
  for (const dir of dirs) {
    const text = await readFile(join(dir, 'entry.json'), 'utf8');
    const entry = JSON.parse(text);
    const main = entry.main ?? 'object.glb';
    const bytes = await readFile(join(dir, main)).catch(() => null);
    if (!bytes) continue;
    const c = compactGlb(new Uint8Array(bytes));
    before += bytes.length;
    if (!c || c.length >= bytes.length) {
      after += bytes.length;
      continue;
    }
    after += c.length;
    n++;
    await writeFile(join(dir, main), c);
    entry.files = (entry.files ?? []).map((x) => (x.name === main ? { ...x, size: c.length } : x));
    await writeFile(join(dir, 'entry.json'), JSON.stringify(entry) + (text.endsWith('\r\n') ? '\r\n' : '\n'));
  }
  console.log(`city building files: ${n} of ${dirs.length} made small, their meshes ${(before / 1048576).toFixed(2)} MB to ${(after / 1048576).toFixed(2)} MB`);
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
      // (its insides are in its buildings' children: not written again as zones, FEAT-220)
      S.zones[k] = zone;
      done.push(`${k} (${zone.city.layout.buildings.length} buildings, ${Object.keys(interiors).length} insides)`);
    }
    // (its city places' fly-throughs made again from their new layouts: tools/authoring/makeFlyThrough.mjs, FEAT-478)
    if (done.length) addFlights(F);
    await writeSceneFile(key, F);
    console.log(`${key}: ${done.join(', ')}; ${(Buffer.byteLength(JSON.stringify(F)) / 1048576).toFixed(2)} MB; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
}

/**
 * The Park city (WP-PARKS2, FEAT-479; for the fly-through, FEAT-478): its design (src/files/rules/parkCity.json) made a scene.
 * Its building files the library has not got made in memory first (not written: the page makes them as it opens, as it
 * does an editor's city's; world/gen/city/cityFiles.js loadCityFiles), then its city baked (cityMake.js bakeCity: its layout with its parks, its streets a terrain's routes, its buildings with their
 * insides, the parks' library objects), and public/examples/scenes/parkCity/ written: its scene, its project, its
 * thumbnail, its line in the scenes' index (its size and places as scripts/scenes.mjs export writes them).
 */
async function writeParkCity(C = PARK_CITY) {
  const t0 = Date.now();
  const S = C.size;
  const streets = { seed: C.seed, width: S, depth: S };
  const zd = {
    name: C.name, label: C.label, world: { size: [S, C.height, S], h: C.h, ground: C.ground }, view: { ...C.view },
    city: { seed: C.seed, residents: C.residents, cars: C.cars, buses: { ...C.buses }, insides: C.insides },
    objects: [{ type: 'cityStreets', params: streets, x: S / 2, z: S / 2 }],
  };
  // (its buildings' files first: the generator's plan of each, as cityOfZone lays it out; the library's kept)
  const built = cityPlace({ seed: C.seed, size: [S, S], h: C.h, keyPrefix: C.insides, interiors: false });
  const sets = new Map();
  for (const p of cityBuildingsOf(built.objects)) {
    const id = cityBuildingFileId(p);
    if (!sets.has(id)) sets.set(id, cityFabric(p));
  }
  const have = new Set((await readIndex(ROOT)).items.map((x) => x.id));
  const fresh = [...sets.keys()].filter((id) => !have.has(id));
  for (const p of cityBuildingsOf(built.objects)) await cityBuildingFileFor(p);
  const { zone } = bakeCity(zd, C.zone);
  const L = zone.city.layout;
  const scene = { name: C.name, description: C.description, weather: { ...C.weather }, timeScale: 1, walkKit: 'civilian', startZone: C.zone, zones: { [C.zone]: zone } };
  const F = { format: 'fireSim.scene', version: 1, id: C.key, name: C.name, description: C.description, start: { as: 'environment' }, scene };
  // (its fly-through: a film camera and a sequence of its Movie, from its layout: tools/authoring/makeFlyThrough.mjs, FEAT-478)
  addFlights(F);
  const dir = join(ROOT, 'public', 'examples', 'scenes', C.key);
  await mkdir(dir, { recursive: true });
  const P = await import('../../src/files/project.js');
  const { liftPlaces } = await import('../../src/models/composite.js');
  const crlf = (o) => JSON.stringify(o, null, 1).replace(/\n/g, '\r\n') + '\r\n';
  const project = { format: 'fireSim.project', version: 1, id: C.key, title: C.name, description: C.description, category: C.category, start: { scene: `${C.key}.scene.json`, as: 'environment' }, scenes: [`${C.key}.scene.json`], thumbnail: 'thumbnail.svg' };
  await writeFile(join(dir, 'project.json'), crlf(project));
  await writeFile(join(dir, 'thumbnail.svg'), P.sceneThumbnail(scene));
  // (its line in the scenes' index, as scripts/scenes.mjs export writes it: its places as it opens, its summary)
  const places = Object.keys(liftPlaces(JSON.parse(JSON.stringify(scene))).zones).length;
  const D = C.description;
  const entry = { id: C.key, title: C.name, category: C.category, thumbnail: `${C.key}/thumbnail.svg`, scene: `${C.key}.scene.json`, scenes: [`${C.key}.scene.json`], start: { as: 'environment' }, places, movie: true, summary: D.length > 200 ? D.slice(0, D.lastIndexOf(' ', 197)) + '…' : D, bytes: 0 };
  const ip = join(ROOT, 'public', 'examples', 'scenes', 'index.json');
  const I = JSON.parse(await readFile(ip, 'utf8'));
  const at = I.projects.findIndex((e) => e.id === C.key);
  if (at >= 0) I.projects[at] = entry;
  else I.projects.splice(I.projects.findLastIndex((e) => e.category === C.category) + 1, 0, entry);
  await writeFile(ip, crlf(I));
  await writeSceneFile(C.key, F);
  console.log(`${C.key}: ${L.buildings.length} buildings, parks ${L.parks.map((p) => `${p.id} ${p.size}`).join(', ')}; ${places} places; building files: ${sets.size} sets, ${fresh.length} of them made by the page as it opens; its scene ${(Buffer.byteLength(JSON.stringify(F)) / 1048576).toFixed(2)} MB; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// (run as a script; imported (makeRegion.mjs: writeSets), nothing runs)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const what = process.argv.slice(2);
  if (what.includes('compact')) await compactBuildings();
  if (what.includes('parkcity')) await writeParkCity();
  if (!what.length || what.includes('buildings')) await writeBuildings();
  if (!what.length || what.includes('scene')) await writeScenes();
}
