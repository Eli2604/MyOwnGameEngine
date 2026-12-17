#!/usr/bin/env node
/**
 * The built-in scenes as example projects (PLAN3 DH, EP): src/scenarios.js's scenes written to
 * public/examples/scenes/<id>/ as projects (src/editor/project.js): a project file, its scene file
 * (src/editor/sceneFile.js) and its thumbnail; the editor's examples (File › Open › Examples) and the
 * showcase's (its cards open them).
 *
 *   node scripts/scenes.mjs export [id …]     write public/examples/scenes/<id>/ (project.json, <id>.scene.json,
 *                                             thumbnail.svg) for every scene and every old key that is
 *                                             now a place of a world (a variant file of its base: the
 *                                             base's project referenced, not copied), and
 *                                             public/examples/scenes/index.json
 *                                             and the library files' examples (PLAN3 FW: editor/
 *                                             libraryExamples.js): public/examples/agents/, groups/,
 *                                             stories/ (each a .<kind>.json, its .svg, index.json)
 *   node scripts/scenes.mjs check             each project the same as its scene in code, each library
 *                                             example the same as the code's (exit 1 if not: run export
 *                                             again after changing a scene, a preset, a story in code)
 *   node scripts/scenes.mjs bake [id …] [--all-places] [--voxel=1]
 *                                             bake them (sim/bake.js): public/examples/scenes/<id>/<id>.bake
 *                                             beside the file (not kept in git: made for a build or a
 *                                             machine); the start place, or every place of a world
 *   node scripts/scenes.mjs list              the examples, their start, size
 *
 * The files are written from the scenes as the code builds them (src/scenarios.js, and the worlds
 * it calls: src/fantasyWorld.js, src/portCity.js, …): pure data, the engine's models and their
 * parameters. A scene changed in code is a file changed: `check` (and test/sceneFiles.test.js,
 * test/projects.test.js) says when they differ. A film's script (scene.film: the intro's, the office
 * raid's; PLAN3 DO) is the file's own: export keeps it as the file has it, and the code only plays it.
 * The category of each is the showcase's section its card is in (showcase.html), its order theirs.
 *
 * public/examples/ holds only scenes/ and the kinds' folders (agents/, groups/, grooms/ and rigs/ — hand-written: sim/groomPresets.js,
 * rig/rigEvents.js —, stories/) and its README.md: `check` says of anything else that it is not an example.
 */
import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public', 'examples');
/** The example projects (one folder each) and their index: public/examples/scenes/. */
const SCENES = join(DIR, 'scenes');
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

const sceneName = (id) => `${id}.scene.json`;

/** A film's script as its file has it (scene.film: the intro's, the office raid's), or null. */
async function filmOf(id) {
  const text = await readFile(join(SCENES, id, sceneName(id)), 'utf8').catch(() => null);
  return text ? JSON.parse(text).scene?.film ?? null : null;
}

/** Every example's scene file: { id, file } (the file object to write), from the scenes in code. */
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

/**
 * The showcase's sections and which card each scene is in (showcase.html: every <h2> a section, its
 * cards' links naming the scenes: ?scenario=, ?scene=, ?project=). → { categories, of: Map(id → { category, card }) }.
 */
export async function showcaseCategories(html = null) {
  const text = html ?? (await readFile(join(ROOT, 'showcase.html'), 'utf8'));
  const categories = [];
  const of = new Map();
  for (const sec of text.split(/<h2[^>]*>/).slice(1)) {
    const name = sec.slice(0, sec.indexOf('</h2>')).replace(/<[^>]+>/g, '').trim();
    categories.push(name);
    for (const card of sec.split(/<div class="card"/).slice(1)) {
      const cid = /^\s+id="([^"]+)"/.exec(card)?.[1] ?? null;
      for (const [, , id] of card.matchAll(/href="\.\/(index\.html)?\?(?:[^"]*?&amp;)?(?:scenario|scene|project)=([A-Za-z0-9_]+)/g)) if (!of.has(id)) of.set(id, { category: name, card: cid });
    }
  }
  return { categories, of };
}

/**
 * Every example project as its files: { projects: [{ id, files: Map(name → text), entry }], index }
 * (index: the index's text). The scene files as exampleFiles makes them; the project file naming its
 * start, title, description, category (its showcase section), thumbnail; a variant uses its base's project.
 */
export async function exampleProjects() {
  const SF = await imp('src/editor/sceneFile.js');
  const P = await imp('src/editor/project.js');
  const { SCENARIOS, openScenario } = await imp('src/scenarios.js');
  const { categories, of } = await showcaseCategories();
  const all = await exampleFiles();
  const projects = [];
  for (const { id, file } of all) {
    const scene = file.base ? openScenario(id) : SCENARIOS[id];
    const text = SF.sceneFileText(file);
    const sc = of.get(id) ?? (file.base ? of.get(file.base) : null);
    // (a variant: its place's own words, else where it is: its base's description is the base project's)
    const description = file.description ?? file.scene?.description ?? (file.base ? `A place of ${SCENARIOS[file.base]?.name ?? file.base} (its project: ${file.base}).` : null);
    const project = P.toProjectFile({
      id,
      title: file.name ?? scene?.name ?? id,
      description,
      category: sc?.category ?? P.OTHER,
      start: { scene: sceneName(id), as: file.start.as, walk: file.start.walk },
      scenes: [sceneName(id)],
      thumbnail: 'thumbnail.svg',
      uses: file.base ? [file.base] : [],
      showcase: sc?.card ?? null,
    });
    const files = new Map([
      ['project.json', P.projectFileText(project)],
      [sceneName(id), text],
      ['thumbnail.svg', P.sceneThumbnail(scene)],
    ]);
    const e = { id, title: project.title, category: project.category, thumbnail: `${id}/thumbnail.svg`, scene: sceneName(id), scenes: [sceneName(id)], start: file.start };
    if (file.base) Object.assign(e, { base: file.base, zone: file.at?.zone });
    const s = file.scene;
    if (s?.page) e.page = s.page;
    if (s?.zones) e.places = Object.keys(s.zones).length;
    if (s && SF.hasMovie(s)) e.movie = true;
    if (description) e.summary = description.length > 200 ? description.slice(0, description.lastIndexOf(' ', 197)) + '…' : description;
    if (sc?.card) e.showcase = sc.card;
    e.bytes = Buffer.byteLength(text);
    projects.push({ id, files, entry: e });
  }
  // (in the showcase's order: by section, then as the code lists them)
  const rank = (e) => {
    const i = categories.indexOf(e.category);
    return i < 0 ? categories.length : i;
  };
  const entries = projects.map((p) => p.entry).sort((a, b) => rank(a) - rank(b));
  const index = JSON.stringify({ format: P.EXAMPLES_FORMAT, version: 1, categories: [...categories, P.OTHER], projects: entries }, null, 1) + '\n';
  return { projects, index };
}

/** The library files' examples (PLAN3 FW: editor/libraryExamples.js): { [kind]: { dir, files, index } }. */
export async function libraryExamples() {
  const { itemExamples } = await imp('src/editor/libraryExamples.js');
  return itemExamples();
}
// (no objects/: the objects' examples are the 📦 library itself, public/library/objects/, PLAN3 HC)
const KIND_DIRS = ['agents', 'groups', 'grooms', 'rigs', 'stories'];

async function exportAll(ids) {
  const { projects, index } = await exampleProjects();
  let n = 0;
  for (const p of projects) {
    if (ids.length && !ids.includes(p.id)) continue;
    await mkdir(join(SCENES, p.id), { recursive: true });
    for (const [name, text] of p.files) await writeFile(join(SCENES, p.id, name), text);
    n++;
  }
  await writeFile(join(SCENES, 'index.json'), index);
  console.log(`${n} example projects written to public/examples/scenes/ (${projects.length} in the index)`);
  if (ids.length) return;
  for (const [kind, K] of Object.entries(await libraryExamples())) {
    await mkdir(join(DIR, K.dir), { recursive: true });
    for (const [name, text] of K.files) await writeFile(join(DIR, K.dir, name), text);
    await writeFile(join(DIR, K.dir, 'index.json'), K.index);
    console.log(`${K.files.size / 2} ${kind} examples written to public/examples/${K.dir}/`);
  }
}

/** Does a file on disk say the same as the code's? (JSON compared as data, the rest as text.) */
const same = (disk, text, name) => (name.endsWith('.json') ? JSON.stringify(JSON.parse(disk)) === JSON.stringify(JSON.parse(text)) : disk.replace(/\r\n/g, '\n') === text.replace(/\r\n/g, '\n'));

/** What differs between public/examples/ and the code: ['missing: x/y', 'differs: x/y', 'extra: z/'] (none: they match). */
export async function examplesDiffer() {
  const { projects, index } = await exampleProjects();
  const out = [];
  for (const p of projects) {
    for (const [name, text] of p.files) {
      const disk = await readFile(join(SCENES, p.id, name), 'utf8').catch(() => null);
      if (disk === null) out.push(`missing: scenes/${p.id}/${name}`);
      else if (!same(disk, text, name)) out.push(`differs from the code: scenes/${p.id}/${name}`);
    }
  }
  const disk = await readFile(join(SCENES, 'index.json'), 'utf8').catch(() => null);
  if (disk === null || !same(disk, index, 'index.json')) out.push('differs from the code: scenes/index.json');
  for (const d of await readdir(SCENES, { withFileTypes: true }).catch(() => [])) if (d.isDirectory() && !projects.some((p) => p.id === d.name)) out.push(`not an example any more: scenes/${d.name}/ (remove it)`);
  // (the top level: the kinds' folders, scenes/ and the README only; a project left there from before scenes/ is said)
  for (const d of await readdir(DIR, { withFileTypes: true })) {
    if (d.isDirectory() ? !KIND_DIRS.includes(d.name) && d.name !== 'scenes' : d.name !== 'README.md') out.push(`not an example any more: ${d.name}${d.isDirectory() ? '/' : ''} (remove it${projects.some((p) => p.id === d.name) || d.name === 'index.json' ? ': it is in scenes/ now' : ''})`);
  }
  // the library files' examples (PLAN3 FW)
  let items = 0;
  for (const K of Object.values(await libraryExamples())) {
    const files = new Map([...K.files, ['index.json', K.index]]);
    for (const [name, text] of files) {
      const disk = await readFile(join(DIR, K.dir, name), 'utf8').catch(() => null);
      if (disk === null) out.push(`missing: ${K.dir}/${name}`);
      else if (!same(disk, text, name)) out.push(`differs from the code: ${K.dir}/${name}`);
    }
    for (const f of await readdir(join(DIR, K.dir)).catch(() => [])) if (!files.has(f)) out.push(`not an example any more: ${K.dir}/${f} (remove it)`);
    items += K.files.size / 2;
  }
  return { out, n: projects.length, items };
}

async function check() {
  const { out, n, items } = await examplesDiffer();
  for (const l of out) console.log(l);
  console.log(out.length ? `${out.length} differ: node scripts/scenes.mjs export` : `all ${n} example projects and ${items} library examples match the code`);
  process.exitCode = out.length ? 1 : 0;
}

const readIndex = async () => JSON.parse(await readFile(join(SCENES, 'index.json'), 'utf8')).projects;

async function bake(ids, { allPlaces, voxel }) {
  const SF = await imp('src/editor/sceneFile.js');
  const { bakeScene, bakeFile } = await imp('src/sim/bake.js');
  const index = await readIndex();
  const byId = new Map(index.map((e) => [e.id, e]));
  const load = async (id) => SF.readSceneFile(await readFile(join(SCENES, id, sceneName(id)), 'utf8'));
  for (const id of ids.length ? ids : index.filter((e) => !e.base && !e.page).map((e) => e.id)) {
    const e = byId.get(id);
    if (!e || e.page) continue;
    const read = await load(id);
    const scene = await SF.sceneOfFile(read, load);
    const t0 = performance.now();
    const raw = bakeScene(scene, { id, places: allPlaces ? 'all' : 'start', voxelScale: voxel, onPlace: (p, ms) => console.log(`  ${id}${p ? ` › ${p}` : ''}: built in ${ms} ms`) });
    const gz = await bakeFile(raw);
    await writeFile(join(SCENES, id, `${id}.bake`), gz);
    console.log(`${id}/${id}.bake: ${(gz.length / 1e6).toFixed(1)} MB (${(raw.length / 1e6).toFixed(1)} MB unpacked), ${Math.round(performance.now() - t0)} ms`);
  }
}

async function list() {
  for (const e of await readIndex()) {
    const files = new Set(await readdir(join(SCENES, e.id)).catch(() => []));
    const b = files.has(`${e.id}.bake`) ? ` baked ${((await stat(join(SCENES, e.id, `${e.id}.bake`))).size / 1e6).toFixed(1)} MB` : '';
    console.log(`${e.id.padEnd(18)} ${e.start.as.padEnd(11)} ${(e.base ? `→ ${e.base}/${e.zone}` : `${Math.round(e.bytes / 1024)} kB`).padEnd(22)} ${e.category.padEnd(28)} ${e.title}${b}`);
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
