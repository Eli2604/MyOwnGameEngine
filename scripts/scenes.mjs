#!/usr/bin/env node
/**
 * The built-in scenes as scene files (PLAN3 DH): src/scenarios.js's scenes written to
 * public/scenes/ as data (src/editor/sceneFile.js), the editor's examples (File › Open example).
 *
 *   node scripts/scenes.mjs export [id …]     write public/scenes/<id>.scene.json (all: every scene and
 *                                             every old key that is now a place of a world, a variant
 *                                             file of its base) and public/scenes/index.json
 *   node scripts/scenes.mjs check             each file the same as its scene in code (exit 1 if not:
 *                                             run export again after changing a scene in code)
 *   node scripts/scenes.mjs bake [id …] [--all-places] [--voxel=1]
 *                                             bake them (sim/bake.js): public/scenes/<id>.bake beside
 *                                             the file (not kept in git: made for a build or a machine);
 *                                             the start place, or every place of a world
 *   node scripts/scenes.mjs list              the examples, their start, size
 *
 * The files are written from the scenes as the code builds them (src/scenarios.js, and the worlds
 * it calls: src/fantasyWorld.js, src/portCity.js, …): pure data, the engine's models and their
 * parameters. A scene changed in code is a file changed: `check` (and test/sceneFiles.test.js) says
 * when they differ. A film's script (scene.film: the intro's, the office raid's; PLAN3 DO) is the file's
 * own: export keeps it as the file has it, and the code only plays it.
 */
import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public', 'scenes');
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);

/** What tells a variant from another of the same place (its weather, its camera, what it was about). */
const VARIANT_NOTES = {
  winterTea: 'a cold snap: the lake frozen',
  rainyHouse: 'in steady rain',
  tankRupture: "the car's fuel tank",
  campNight: 'at night',
  riverPatrol: 'the river patrols at dawn',
  castleAvenue: 'the cherry avenue',
  castleBridge: 'the drawbridge',
  castleCourt: 'the courtyard',
  castleFountain: 'the fountain wall',
  tavern: 'the tavern from the landing stage',
  tavernInside: 'inside the tavern',
  gasCylinders: 'the gas cylinders in the store room',
  hallway: "the passageway's gas line",
  eastgate: 'Eastgate',
  crag: 'the climbing gym, busy on an evening (the Crag that was)',
  climbGym: 'the climbing gym',
};

/** A film's script as its file has it (scene.film: the intro's, the office raid's), or null. */
async function filmOf(id) {
  const text = await readFile(join(DIR, `${id}.scene.json`), 'utf8').catch(() => null);
  return text ? JSON.parse(text).scene?.film ?? null : null;
}

/** Every example: { id, file } (the file object to write), from the scenes in code. */
export async function exampleFiles() {
  const { SCENARIOS, SCENARIO_ALIASES, WEATHERS } = await imp('src/scenarios.js');
  const { toSceneFile, variantFile, defaultStart } = await imp('src/editor/sceneFile.js');
  const out = [];
  for (const [id, s] of Object.entries(SCENARIOS)) {
    const scene = JSON.parse(JSON.stringify(s));
    // (a film's script is the file's own, edited in the editor: kept, never written from code: PLAN3 DO)
    const film = await filmOf(id);
    if (film) scene.film = film;
    out.push({ id, file: toSceneFile(scene, { id, start: defaultStart(scene) }) });
  }
  for (const [id, a] of Object.entries(SCENARIO_ALIASES)) {
    const base = SCENARIOS[a.scenario];
    const zd = base.zones?.[a.zone];
    const at = { zone: a.zone };
    if (a.weather) at.weather = JSON.parse(JSON.stringify(WEATHERS[a.weather]));
    if (a.view) at.view = a.view;
    if (a.walkStart) at.walkStart = a.walkStart;
    const name = `${base.name} – ${zd?.label ?? zd?.name ?? a.zone}${VARIANT_NOTES[id] ? ` (${VARIANT_NOTES[id]})` : ''}`;
    out.push({ id, file: variantFile(id, a.scenario, at, { name, description: zd?.description }) });
  }
  return out;
}

/** The examples' list (public/scenes/index.json): what File › Open example shows without reading each file. */
function indexEntry({ id, file }, bytes) {
  const { hasMovie } = SF;
  const s = file.scene;
  const e = { id, name: file.name ?? s?.name ?? id, file: `${id}.scene.json`, start: file.start };
  if (file.base) Object.assign(e, { base: file.base, zone: file.at?.zone });
  if (s?.page) e.page = s.page;
  if (s?.zones) e.places = Object.keys(s.zones).length;
  if (s && hasMovie(s)) e.movie = true;
  const d = file.description ?? s?.description;
  if (d) e.summary = d.length > 160 ? d.slice(0, d.lastIndexOf(' ', 157)) + '…' : d;
  e.bytes = bytes;
  return e;
}

let SF;
async function exportAll(ids) {
  SF = await imp('src/editor/sceneFile.js');
  await mkdir(DIR, { recursive: true });
  const all = await exampleFiles();
  const index = [];
  for (const ex of all) {
    const text = SF.sceneFileText(ex.file);
    if (!ids.length || ids.includes(ex.id)) await writeFile(join(DIR, `${ex.id}.scene.json`), text);
    index.push(indexEntry(ex, Buffer.byteLength(text)));
  }
  await writeFile(join(DIR, 'index.json'), JSON.stringify({ format: 'fireSim.sceneIndex', version: 1, scenes: index }, null, 1) + '\n');
  console.log(`${ids.length || all.length} scene files written to public/scenes/ (${all.length} in the index)`);
}

async function check() {
  SF = await imp('src/editor/sceneFile.js');
  const all = await exampleFiles();
  let bad = 0;
  for (const ex of all) {
    const p = join(DIR, `${ex.id}.scene.json`);
    const text = await readFile(p, 'utf8').catch(() => null);
    if (text === null) {
      console.log(`missing: ${ex.id}`);
      bad++;
      continue;
    }
    if (JSON.stringify(JSON.parse(text)) !== JSON.stringify(ex.file)) {
      console.log(`differs from the code: ${ex.id}`);
      bad++;
    }
  }
  console.log(bad ? `${bad} of ${all.length} differ: node scripts/scenes.mjs export` : `all ${all.length} scene files match the code`);
  process.exitCode = bad ? 1 : 0;
}

async function bake(ids, { allPlaces, voxel }) {
  SF = await imp('src/editor/sceneFile.js');
  const { bakeScene, bakeFile } = await imp('src/sim/bake.js');
  const index = JSON.parse(await readFile(join(DIR, 'index.json'), 'utf8')).scenes;
  const byId = new Map(index.map((e) => [e.id, e]));
  const load = async (id) => SF.readSceneFile(await readFile(join(DIR, `${id}.scene.json`), 'utf8'));
  for (const id of ids.length ? ids : index.filter((e) => !e.base && !e.page).map((e) => e.id)) {
    const e = byId.get(id);
    if (!e || e.page) continue;
    const read = await load(id);
    const scene = await SF.sceneOfFile(read, load);
    const t0 = performance.now();
    const raw = bakeScene(scene, { id, places: allPlaces ? 'all' : 'start', voxelScale: voxel, onPlace: (p, ms) => console.log(`  ${id}${p ? ` › ${p}` : ''}: built in ${ms} ms`) });
    const gz = await bakeFile(raw);
    await writeFile(join(DIR, `${id}.bake`), gz);
    console.log(`${id}.bake: ${(gz.length / 1e6).toFixed(1)} MB (${(raw.length / 1e6).toFixed(1)} MB unpacked), ${Math.round(performance.now() - t0)} ms`);
  }
}

async function list() {
  const index = JSON.parse(await readFile(join(DIR, 'index.json'), 'utf8')).scenes;
  const files = new Set(await readdir(DIR));
  for (const e of index) {
    const b = files.has(`${e.id}.bake`) ? ` baked ${((await stat(join(DIR, `${e.id}.bake`))).size / 1e6).toFixed(1)} MB` : '';
    console.log(`${e.id.padEnd(18)} ${e.start.as.padEnd(11)} ${(e.base ? `→ ${e.base}/${e.zone}` : `${Math.round(e.bytes / 1024)} kB`).padEnd(22)} ${e.name}${b}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  const ids = rest.filter((a) => !a.startsWith('--'));
  const voxel = Number(rest.find((a) => a.startsWith('--voxel='))?.split('=')[1] ?? 1) || 1;
  const run = { export: () => exportAll(ids), check, bake: () => bake(ids, { allPlaces: rest.includes('--all-places'), voxel }), list }[cmd];
  if (!run) {
    console.log('node scripts/scenes.mjs export|check|bake|list [id …]');
    process.exitCode = 2;
  } else await run();
}
