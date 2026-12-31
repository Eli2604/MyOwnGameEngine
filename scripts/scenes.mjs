#!/usr/bin/env node
/**
 * The built-in scenes as example projects (PLAN3 DH, EP): the scenes written to
 * public/examples/scenes/<id>/ as projects (src/files/project.js): a project file, its scene file
 * (src/files/sceneFile.js) and its thumbnail; the editor's examples (File › Open › Examples) and the
 * showcase's (its cards open them).
 *
 * The files are the source (PLAN3 HE, FEAT-205): the page, the editor, the film stages and the scripts
 * open the scenes from them (src/files/sceneKeys.js; in node scripts/sceneFiles.mjs, diskSceneTable; the table
 * in code, src/scenarios.js, and its place builders are deleted, PLAN3 HE (d), FEAT-205 (e)(2)): `export` writes a scene file as it reads
 * (the project files, the index and the thumbnails made from it), and the library files' examples from the
 * code (agents, groups, stories: editor/libraryExamples.js), which `drift` still compares.
 *
 *   node scripts/scenes.mjs check [--no-drift]
 *                                             the files checked as files (exit 1 if one is wrong): the index
 *                                             and each project (its project file, its scene file read, its
 *                                             thumbnail), each object of a type the engine knows, each place a
 *                                             start or a variant names there, a variant's base an example; the
 *                                             index's entries as the files say (movie, places, page); no folder
 *                                             left out of the index; the library files' examples read as their
 *                                             kind. Then the drift from the code, said but not failed on.
 *   node scripts/scenes.mjs drift             each project the same as its scene in code, each library
 *                                             example the same as the code's (exit 1 if not: `export`
 *                                             brings a change made in code into the files)
 *   node scripts/scenes.mjs export [id …]     write public/examples/scenes/<id>/ (project.json, <id>.scene.json,
 *                                             thumbnail.svg) for every scene and every old key that is
 *                                             now a place of a world (a variant file of its base: the
 *                                             base's project referenced, not copied), and
 *                                             public/examples/scenes/index.json
 *                                             and the library files' examples (PLAN3 FW: editor/
 *                                             libraryExamples.js): public/examples/agents/, groups/,
 *                                             stories/ (each a .<kind>.json, its .svg, index.json)
 *   node scripts/scenes.mjs vary <id> <base>  the example <id> written as a world on <base> (FEAT-493: its base's id and
 *                                             its differences, files/scenePatch.js, instead of a copy of the base's
 *                                             file: the intro on fantasy, heliBattle on carrier, region on portCity);
 *                                             it opens exactly as before, and export keeps it so (its patch made
 *                                             again from the two scenes each time)
 *   node scripts/scenes.mjs bake [id …] [--all-places] [--voxel=1]
 *                                             bake them (sim/bake.js): public/examples/scenes/<id>/<id>.bake
 *                                             beside the file (not kept in git: made for a build or a
 *                                             machine); the start place, or every place of a world
 *   node scripts/scenes.mjs list              the examples, their start, size
 *
 * The scene files are pure data, the engine's models and their parameters, edited in the editor (or by
 * hand). `check` (and test/sceneFiles.test.js, test/projects.test.js) says when one is wrong. A film's script (scene.film: the intro's, the office
 * raid's; PLAN3 DO) is the file's own: export keeps it as the file has it, and the code only plays it.
 * The category of each is the showcase's section its card is in (showcase.html), its order theirs.
 *
 * public/examples/ holds only scenes/ and the kinds' folders (agents/, groups/ and rigs/ — hand-written:
 * rig/rigEvents.js —, stories/; the kits/ that were are agents since WP-KITS)
 * and its README.md: `check` says of anything else that it is not an example (the animals' groom presets are their
 * creatures' library entries' coats: FEAT-275, sim/groomPresets.js).
 */
import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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
  greatForestTrunks: 'among the trunks',
  frigateGunDeck: 'the gun deck',
  frigateUpperDeck: 'the upper deck',
  frigateQuay: 'from the quay',
  frigateShipyard: 'the shipyard',
  cityStation: 'the station',
  cityTrain: 'in the train',
  cityAvenue: 'down the avenue',
  cityNight: 'at night',
  railwayLine: 'the line',
};

const sceneName = (id) => `${id}.scene.json`;
/** An example's bake (scripts/scenes.mjs bake: <id>/<id>.bake, not in git) when it is on the disk, else null: listed in its project.json and the index (FEAT-296). */
const bakeOf = (id) => (existsSync(join(SCENES, id, `${id}.bake`)) ? `${id}.bake` : null);

/** A film's script as its file has it (scene.film: the intro's, the office raid's), or null. */
async function filmOf(id) {
  const text = await readFile(join(SCENES, id, sceneName(id)), 'utf8').catch(() => null);
  return text ? JSON.parse(text).scene?.film ?? null : null;
}

/** A world on another (FEAT-493) as its file on the disk says: { base, at } (its base's id, where it starts in it), or null. */
async function worldBaseOf(id) {
  const text = await readFile(join(SCENES, id, sceneName(id)), 'utf8').catch(() => null);
  const d = text ? JSON.parse(text) : null;
  return d?.base && d.patch ? { base: d.base, at: d.at ?? null } : null;
}

/**
 * Every example's scene file: { id, file, whole? } (the file object to write; whole: a world on another's file as a
 * copy would be, its scene resolved), from the scenes as their files have them. vary: { id: base } examples written
 * as worlds on another from now on (scripts/scenes.mjs vary).
 */
export async function exampleFiles({ vary = {} } = {}) {
  const { diskSceneTable, SCENARIO_ALIASES, WEATHERS } = await imp('src/files/sceneKeys.js');
  const SCENARIOS = diskSceneTable();
  const { toSceneFile, variantFile, variantOf, readSceneFile, resolveVariant, defaultStart } = await imp('src/files/sceneFile.js');
  const out = [];
  const worlds = [];
  for (const [id, s] of Object.entries(SCENARIOS)) {
    const scene = JSON.parse(JSON.stringify(s));
    // (a film's script is the file's own, edited in the editor: kept, never written from code: PLAN3 DO)
    const film = await filmOf(id);
    if (film) scene.film = film;
    const file = toSceneFile(scene, { id, start: defaultStart(scene) });
    out.push({ id, file });
    const w = vary[id] ? { base: vary[id], at: null } : await worldBaseOf(id);
    if (w) worlds.push({ i: out.length - 1, ...w });
  }
  // (a world on another: its base's scene as its file will read, then only its differences from it; a base may be one too)
  const files = new Map(out.map((o) => [o.id, o.file]));
  const resolved = new Map();
  const sceneOf = (id, seen = new Set()) => {
    if (resolved.has(id)) return resolved.get(id);
    if (seen.has(id)) throw new Error(`the worlds' bases go round: ${id}`);
    seen.add(id);
    const r = readSceneFile(JSON.parse(JSON.stringify(files.get(id))));
    const sc = r.base ? resolveVariant(sceneOf(r.base, seen), r, WEATHERS) : r.scene;
    resolved.set(id, sc);
    return sc;
  };
  const left = [...worlds];
  while (left.length) {
    const k = left.findIndex((w) => !left.some((o) => out[o.i].id === w.base));
    if (k < 0) throw new Error(`the worlds' bases go round: ${left.map((w) => out[w.i].id).join(', ')}`);
    const [w] = left.splice(k, 1);
    const whole = out[w.i].file;
    const file = variantOf(whole, w.base, sceneOf(w.base), w.at);
    out[w.i] = { id: out[w.i].id, file, whole };
    files.set(out[w.i].id, file);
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
export async function exampleProjects(o = {}) {
  const SF = await imp('src/files/sceneFile.js');
  const P = await imp('src/files/project.js');
  const { diskSceneTable, openKey } = await imp('src/files/sceneKeys.js');
  const { liftPlaces } = await imp('src/models/composite.js');
  const SCENARIOS = diskSceneTable();
  const openScenario = (key) => openKey(key, SCENARIOS);
  const { categories, of } = await showcaseCategories();
  const all = await exampleFiles(o);
  const projects = [];
  for (const { id, file, whole } of all) {
    // (a place variant: its base at its place; a world on another, FEAT-493: its own scene, its base's id in the index's extends)
    const place = !!file.base && !whole;
    const scene = place ? openScenario(id) : SCENARIOS[id];
    const text = SF.sceneFileText(file);
    const sc = of.get(id) ?? (place ? of.get(file.base) : null);
    // (a variant: its place's own words, else where it is: its base's description is the base project's)
    const description = file.description ?? file.scene?.description ?? (place ? `A place of ${SCENARIOS[file.base]?.name ?? file.base} (its project: ${file.base}).` : null);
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
      // (its bake when one was made here: listed, so the page asks for it only then, FEAT-296)
      bake: bakeOf(id),
    });
    const files = new Map([
      ['project.json', P.projectFileText(project)],
      [sceneName(id), text],
      ['thumbnail.svg', P.sceneThumbnail(scene)],
    ]);
    const e = { id, title: project.title, category: project.category, thumbnail: `${id}/thumbnail.svg`, scene: sceneName(id), scenes: [sceneName(id)], start: file.start };
    if (place) Object.assign(e, { base: file.base, zone: file.at?.zone });
    else if (file.base) e.extends = file.base;
    const s = whole?.scene ?? file.scene;
    if (s?.page) e.page = s.page;
    // (its places as it opens: those in its objects lifted, the file keeping each once, FEAT-220)
    if (s?.zones) e.places = Object.keys(liftPlaces(JSON.parse(JSON.stringify(s))).zones).length;
    if (s && SF.hasMovie(s)) e.movie = true;
    if (description) e.summary = description.length > 200 ? description.slice(0, description.lastIndexOf(' ', 197)) + '…' : description;
    if (sc?.card) e.showcase = sc.card;
    if (project.bake) e.bake = project.bake;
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
const KIND_DIRS = ['agents', 'groups', 'rigs', 'stories'];

async function exportAll(ids, o = {}) {
  const { projects, index } = await exampleProjects(o);
  let n = 0;
  for (const p of projects) {
    if (ids.length && !ids.includes(p.id)) continue;
    await mkdir(join(SCENES, p.id), { recursive: true });
    for (const [name, text] of p.files) await writeFile(join(SCENES, p.id, name), text);
    n++;
  }
  await writeFile(join(SCENES, 'index.json'), index);
  console.log(`${n} example projects written to public/examples/scenes/ (${projects.length} in the index)`);
  // (a project's data file made from its scene: its places' frames and its land, FEAT-205)
  for (const F of await placeFrameFiles()) if (F.want !== F.text) (await writeFile(F.path, F.want), console.log(`${F.file}: from ${F.from}`));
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

async function drift() {
  const { out, n, items } = await examplesDiffer();
  for (const l of out) console.log(l);
  console.log(out.length ? `${out.length} differ: node scripts/scenes.mjs export` : `all ${n} example projects and ${items} library examples match the code`);
  process.exitCode = out.length ? 1 : 0;
}

/** Every object of a scene (its places' too, a composite's children), as [where, object]. */
function* objectsOf(scene, where = '') {
  for (const [i, o] of (scene?.objects ?? []).entries()) {
    yield [`${where}objects[${i}]`, o];
    for (const [j, c] of (o?.children ?? []).entries()) if (c?.type) yield [`${where}objects[${i}].children[${j}]`, c];
  }
  for (const [name, z] of Object.entries(scene?.zones ?? {})) yield* objectsOf(z, `zones.${name}.`);
}

/**
 * The example files checked as files, not against the code (PLAN3 HE): → { errors: [string], n, items }.
 * The index and every project in it: its project file, its scene file read (files/sceneFile.js), its
 * thumbnail; every object of a type the engine knows (models/index.js MODELS); a start place, a variant's
 * place, in its scene; a variant's base an example; the index's entry as its file says (movie, places,
 * page); no folder outside the index. The library files' examples: each index read as its kind, each file
 * listed there and read as an item of its kind (files/libraryFiles.js), its thumbnail; none unlisted.
 */
export async function validateExamples({ root = DIR } = {}) {
  const SCENES = join(root, 'scenes');
  const SF = await imp('src/files/sceneFile.js');
  const P = await imp('src/files/project.js');
  const { MODELS } = await imp('src/models/index.js');
  const { liftPlaces } = await imp('src/models/composite.js');
  const LF = await imp('src/files/libraryFiles.js');
  const errors = [];
  const bad = (m) => errors.push(m);
  const text = async (...p) => readFile(join(...p), 'utf8').catch(() => null);
  let index;
  try {
    index = P.readExamplesIndex(await text(SCENES, 'index.json'));
  } catch (e) {
    bad(`scenes/index.json: ${e.message}`);
    return { errors, n: 0, items: 0 };
  }
  const byId = new Map(index.projects.map((e) => [e.id, e]));
  if (byId.size !== index.projects.length) bad('scenes/index.json: an id listed twice');
  const reads = new Map();
  for (const e of index.projects) {
    const at = `scenes/${e.id}/`;
    if (!index.categories.includes(e.category)) bad(`${at}: its category "${e.category}" is not one of the index's`);
    const pj = await text(SCENES, e.id, 'project.json');
    if (pj === null) bad(`${at}project.json: missing`);
    else {
      try {
        const p = P.readProjectFile(pj);
        if (!p.scenes.includes(e.scene)) bad(`${at}project.json: does not hold ${e.scene}`);
        const strays = (p.uses ?? []).filter((u) => !byId.has(u));
        if (strays.length) bad(`${at}project.json: uses what is not an example (${strays.join(', ')})`);
      } catch (err) {
        bad(`${at}project.json: ${err.message}`);
      }
    }
    if (e.thumbnail && (await text(SCENES, e.thumbnail)) === null) bad(`${at}: its thumbnail ${e.thumbnail} is missing`);
    const st = await text(SCENES, e.id, e.scene);
    if (st === null) {
      bad(`${at}${e.scene}: missing`);
      continue;
    }
    try {
      reads.set(e.id, SF.readSceneFile(st));
    } catch (err) {
      bad(`${at}${e.scene}: ${err.message}`);
    }
  }
  // (a file's scene as it reads: a variant's base's resolved and its start and patch applied, FEAT-493; null: it does not read)
  const resolved = new Map();
  const sceneOf = (id, seen = new Set()) => {
    if (resolved.has(id)) return resolved.get(id);
    const r = reads.get(id);
    let sc = null;
    if (r && !seen.has(id)) {
      seen.add(id);
      if (!r.base) sc = r.scene;
      else {
        const b = sceneOf(r.base, seen);
        try {
          sc = b ? SF.resolveVariant(b, r) : null;
        } catch (err) {
          bad(`scenes/${id}/${sceneName(id)}: its patch does not apply to ${r.base} (${err.message})`);
        }
      }
    }
    resolved.set(id, sc);
    return sc;
  };
  for (const e of index.projects) {
    const r = reads.get(e.id);
    if (!r) continue;
    const at = `scenes/${e.id}/${e.scene}`;
    if (r.base) {
      const b = reads.get(r.base);
      const world = SF.isWorldVariant(r);
      if (!byId.has(r.base)) bad(`${at}: its base "${r.base}" is not an example`);
      // (a place variant's base a scene of its own or a world on another; a world's base any example, but not round)
      else if (!world && b?.base && !SF.isWorldVariant(b)) bad(`${at}: its base "${r.base}" is a place variant itself`);
      else if (b && r.at?.zone) {
        const bs = sceneOf(r.base);
        if (bs && !liftPlaces(JSON.parse(JSON.stringify(bs))).zones?.[r.at.zone]) bad(`${at}: its place "${r.at.zone}" is not a place of ${r.base}`);
      }
      if (!world) {
        if (e.base !== r.base || (e.zone ?? null) !== (r.at?.zone ?? null)) bad(`scenes/index.json ${e.id}: says ${e.base}/${e.zone}, its file ${r.base}/${r.at?.zone}`);
        continue;
      }
      if (e.base || e.extends !== r.base) bad(`scenes/index.json ${e.id}: says ${e.base ? `a place of ${e.base}` : `on ${e.extends ?? 'nothing'}`}, its file a world on ${r.base}`);
    } else if (e.base || e.extends) bad(`scenes/index.json ${e.id}: says it is on ${e.base ?? e.extends}, its file a scene of its own`);
    const sc = sceneOf(e.id);
    if (!sc) {
      bad(`${at}: does not read (its base: ${r.base})`);
      continue;
    }
    for (const [where, o] of objectsOf(sc)) if (!o?.type || !MODELS[o.type]) bad(`${at}: ${where} of a type the engine does not know (${JSON.stringify(o?.type ?? null)})`);
    const lifted = liftPlaces(JSON.parse(JSON.stringify(sc)));
    if (sc.startZone && !lifted.zones?.[sc.startZone]) bad(`${at}: its start place "${sc.startZone}" is not one of its places`);
    if (r.start?.zone && !lifted.zones?.[r.start.zone]) bad(`${at}: start.zone "${r.start.zone}" is not one of its places`);
    if (!!e.movie !== SF.hasMovie(sc)) bad(`scenes/index.json ${e.id}: movie ${!!e.movie}, its file ${SF.hasMovie(sc)}`);
    if ((e.page ?? null) !== (sc.page ?? null)) bad(`scenes/index.json ${e.id}: page ${e.page}, its file ${sc.page}`);
    if (e.bake && !existsSync(join(SCENES, e.id, e.bake))) bad(`scenes/index.json ${e.id}: lists its bake ${e.bake}, not on the disk (bake it: node scripts/scenes.mjs bake ${e.id}, or export to unlist it)`);
    if ((e.places ?? null) !== (sc.zones ? Object.keys(lifted.zones).length : null)) bad(`scenes/index.json ${e.id}: ${e.places} places, its file ${sc.zones ? Object.keys(lifted.zones).length : 'none'}`);
  }
  for (const d of await readdir(SCENES, { withFileTypes: true }).catch(() => [])) if (d.isDirectory() && !byId.has(d.name)) bad(`scenes/${d.name}/: not in the index (add it, or remove the folder)`);
  for (const d of await readdir(root, { withFileTypes: true })) {
    if (d.isDirectory() ? !KIND_DIRS.includes(d.name) && d.name !== 'scenes' : d.name !== 'README.md') bad(`not an example: ${d.name}${d.isDirectory() ? '/' : ''} (remove it)`);
  }
  // the library files' examples (PLAN3 FW): each read as its kind
  let items = 0;
  for (const [kind, dir] of Object.entries(LF.KIND_DIRS)) {
    // (the objects' examples are the 📦 library itself: public/library/objects/, PLAN3 HC)
    if (kind === 'object') continue;
    let K;
    try {
      K = LF.readKindIndex(await text(root, dir, 'index.json'), kind);
    } catch (err) {
      bad(`${dir}/index.json: ${err.message}`);
      continue;
    }
    const listed = new Set(['index.json']);
    for (const it of K.projects) {
      for (const f of [it.file, it.thumbnail]) if (f) listed.add(f.split('/').pop());
      const t = it.file ? await text(root, it.file) : null;
      if (t === null) bad(`${it.file ?? `${dir}/${it.id}`}: missing`);
      else {
        try {
          LF.readItemFile(t, { want: kind });
          items++;
        } catch (err) {
          bad(`${it.file}: ${err.message}`);
        }
      }
      if (it.thumbnail && (await text(root, it.thumbnail)) === null) bad(`${it.thumbnail}: missing`);
    }
    for (const f of await readdir(join(root, dir)).catch(() => [])) if (!listed.has(f)) bad(`${dir}/${f}: not in its index (add it, or remove it)`);
  }
  return { errors, n: index.projects.length, items };
}

/**
 * A project's data file made from its scene (FEAT-205: the scene the one source): a JSON file of the project (not its
 * project or scene file) that says `"placesFrom": "<its scene file>"` is that scene's, written by `export`, compared by
 * `check`, never edited: its `places` each zone's frame of that scene (a zone with an origin: { origin, size: its
 * world's, h: its voxel }), and with `"landFrom": "<a land>"` the rest of it that land's data, the scene's
 * `lands[<land>]` (the ground's levels, roads and kinds: WP-F205b); with `"railFrom": "<a line>"` its `line` the scene's
 * `railways[<line>]` (the railway's tracks, stations, signals, crossings and crossovers as placed in the scene:
 * WP-LANDDATA, FEAT-205 (c)). Kept for the code that reads it at start (the Port city's coast.json: src/files/coastFile.js,
 * and its railLine.json: files/railLines.js, which can not wait for the scene's 2 MB). The scene is the source (the
 * editor moves a place there; its land is the scene's `lands`, its railway its `railways`); its own keys (format,
 * kind, about, placesFrom, landFrom, railFrom) stay.
 */
export const placeFramesOf = (scene) =>
  Object.fromEntries(Object.entries(scene?.zones ?? {}).filter(([, z]) => Array.isArray(z?.origin) && z.world?.size).map(([k, z]) => [k, { origin: z.origin.slice(), size: z.world.size.slice(), h: z.world.h ?? 1 }]));
const HEAD = ['format', 'kind', 'about', 'placesFrom', 'landFrom', 'railFrom'];
/** The file's data from its scene: its own keys, the places' frames, its land's data (the scene's lands[landFrom]), its line (railways[railFrom]). */
export function derivedData(file, scene) {
  const out = Object.fromEntries(HEAD.filter((k) => file[k] !== undefined).map((k) => [k, file[k]]));
  out.places = placeFramesOf(scene);
  if (file.landFrom) {
    const land = scene?.lands?.[file.landFrom];
    if (!land) throw new Error(`no land "${file.landFrom}" in the scene's lands`);
    for (const [k, v] of Object.entries(land)) if (!HEAD.includes(k) && k !== 'places') out[k] = JSON.parse(JSON.stringify(v));
  }
  if (file.railFrom) {
    const line = scene?.railways?.[file.railFrom];
    if (!line) throw new Error(`no line "${file.railFrom}" in the scene's railways`);
    out.line = JSON.parse(JSON.stringify(line));
  }
  return out;
}
/** JSON as the data files have it: one space a level, a list or an object of plain values on one line when short. */
export function dataText(v, nl = '\n', ind = '') {
  const flat = (x) => x === null || typeof x !== 'object';
  const one = (x) => (Array.isArray(x) ? `[${x.map(one).join(', ')}]` : flat(x) ? JSON.stringify(x) : Object.keys(x).length ? `{ ${Object.entries(x).map(([k, y]) => `${JSON.stringify(k)}: ${one(y)}`).join(', ')} }` : '{}');
  if (flat(v)) return JSON.stringify(v);
  const vals = Array.isArray(v) ? v : Object.values(v);
  const simple = vals.every((x) => flat(x) || (Array.isArray(x) && x.every(flat)));
  if (ind && simple && one(v).length <= 100) return one(v);
  if (!vals.length) return Array.isArray(v) ? '[]' : '{}';
  const i2 = ind + ' ';
  const rows = Array.isArray(v) ? v.map((x) => i2 + dataText(x, nl, i2)) : Object.entries(v).map(([k, x]) => `${i2}${JSON.stringify(k)}: ${dataText(x, nl, i2)}`);
  return (Array.isArray(v) ? '[' : '{') + nl + rows.join(`,${nl}`) + nl + ind + (Array.isArray(v) ? ']' : '}');
}
/** The file's text as its scene makes it (its line endings kept). */
export function derivedText(text, scene) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  return dataText(derivedData(JSON.parse(text), scene), nl) + nl;
}
/** The projects' files made from their scene: [{ path, file (its name in the project), from, text, want (its text from the scene) }]. */
export async function placeFrameFiles({ root = DIR } = {}) {
  const S = join(root, 'scenes');
  const out = [];
  for (const d of await readdir(S, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue;
    for (const name of await readdir(join(S, d.name))) {
      if (!name.endsWith('.json') || name === 'project.json' || name.endsWith('.scene.json')) continue;
      const text = await readFile(join(S, d.name, name), 'utf8');
      if (!text.includes('"placesFrom"')) continue;
      const from = JSON.parse(text).placesFrom;
      const scene = JSON.parse(await readFile(join(S, d.name, from), 'utf8')).scene;
      out.push({ path: join(S, d.name, name), file: `scenes/${d.name}/${name}`, from, text, want: derivedText(text, scene) });
    }
  }
  return out;
}

async function check({ drift: withDrift = true } = {}) {
  const { errors, n, items } = await validateExamples();
  for (const F of await placeFrameFiles()) if (JSON.stringify(JSON.parse(F.text)) !== JSON.stringify(JSON.parse(F.want))) errors.push(`${F.file}: not as ${F.from} makes it (its places' frames, its land, its line: node scripts/scenes.mjs export)`);
  for (const l of errors) console.log(l);
  console.log(errors.length ? `${errors.length} wrong in the example files` : `all ${n} example projects and ${items} library examples read as they should`);
  process.exitCode = errors.length ? 1 : 0;
  if (!withDrift) return;
  // (the transition: what the code would write, where it differs: said, not failed on; `drift` fails on it)
  const { out } = await examplesDiffer();
  for (const l of out) console.log(`drift: ${l}`);
  console.log(out.length ? `${out.length} files differ from what \`export\` writes (the files are the source; \`export\` writes them as they read)` : 'no drift from the code');
}

const readIndex = async () => JSON.parse(await readFile(join(SCENES, 'index.json'), 'utf8')).projects;

async function bake(ids, { allPlaces, voxel }) {
  const SF = await imp('src/files/sceneFile.js');
  const { bakeSceneFile } = await imp('src/sim/bake.js');
  const index = await readIndex();
  const byId = new Map(index.map((e) => [e.id, e]));
  const load = async (id) => SF.readSceneFile(await readFile(join(SCENES, id, sceneName(id)), 'utf8'));
  for (const id of ids.length ? ids : index.filter((e) => !e.base && !e.page).map((e) => e.id)) {
    const e = byId.get(id);
    if (!e || e.page) continue;
    const read = await load(id);
    const scene = await SF.sceneOfFile(read, load);
    const t0 = performance.now();
    // (each place packed as it is built, ENG-20: the places never all held unpacked; the page unpacks a place as it wants it)
    const gz = await bakeSceneFile(scene, { id, places: allPlaces ? 'all' : 'start', voxelScale: voxel, onPlace: (p, ms) => console.log(`  ${id}${p ? ` › ${p}` : ''}: built in ${ms} ms`) });
    await writeFile(join(SCENES, id, `${id}.bake`), gz);
    console.log(`${id}/${id}.bake: ${(gz.length / 1e6).toFixed(1)} MB, ${Math.round(performance.now() - t0)} ms`);
  }
  // (the bakes listed: their project.json and the index say so, the page asks only for a listed one, FEAT-296)
  const { projects, index: idx } = await exampleProjects();
  for (const p of projects) if (p.entry.bake) await writeFile(join(SCENES, p.id, 'project.json'), p.files.get('project.json'));
  await writeFile(join(SCENES, 'index.json'), idx);
}

/** The example <id> written as a world on <base> (FEAT-493): its file only its differences from its base's, it opening as before. */
async function vary(id, base) {
  if (!id || !base) throw new Error('node scripts/scenes.mjs vary <id> <base>');
  const before = await readFile(join(SCENES, id, sceneName(id)), 'utf8');
  await exportAll([id], { vary: { [id]: base } });
  const after = await readFile(join(SCENES, id, sceneName(id)), 'utf8');
  console.log(`${id}: ${Buffer.byteLength(before)} → ${Buffer.byteLength(after)} bytes, a world on ${base}`);
}

async function list() {
  for (const e of await readIndex()) {
    const files = new Set(await readdir(join(SCENES, e.id)).catch(() => []));
    const b = files.has(`${e.id}.bake`) ? ` baked ${((await stat(join(SCENES, e.id, `${e.id}.bake`))).size / 1e6).toFixed(1)} MB` : '';
    console.log(`${e.id.padEnd(18)} ${e.start.as.padEnd(11)} ${(e.base ? `→ ${e.base}/${e.zone}` : `${Math.round(e.bytes / 1024)} kB${e.extends ? ` on ${e.extends}` : ''}`).padEnd(22)} ${e.category.padEnd(28)} ${e.title}${b}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  const ids = rest.filter((a) => !a.startsWith('--'));
  const voxel = Number(rest.find((a) => a.startsWith('--voxel='))?.split('=')[1] ?? 1) || 1;
  const run = { export: () => exportAll(ids), check: () => check({ drift: !rest.includes('--no-drift') }), drift, bake: () => bake(ids, { allPlaces: rest.includes('--all-places'), voxel }), vary: () => vary(ids[0], ids[1]), list }[cmd];
  if (!run) {
    console.log('node scripts/scenes.mjs check|drift|export|bake|list [id …] | vary <id> <base>');
    process.exitCode = 2;
  } else await run();
}
