/**
 * Projects (PLAN3 EP): a project is a folder (src/files/project.js): its project file read and written
 * back the same, a folder read (a project.json, or scene files alone), what a project's folder holds when
 * saved; the examples as projects (public/examples/scenes/<id>/, scripts/scenes.mjs): each matching the code,
 * its start scene, thumbnail and category (the showcase's section), the old ?scene= ids resolving to them;
 * the showcase's cards and the help's links opening them; the editor's File menu without a list of
 * scenes, its Open dialog listing the examples, and a project saved into a folder and opened again.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SCENARIOS, SCENARIO_ALIASES, cloneScene } from './scenes.js';
import { PROJECT_FORMAT, toProjectFile, readProjectFile, projectFileText, findExample, exampleUrl, exampleUrls, movedExampleUrl, filterExamples, categoriesOf, readExamplesIndex, projectOfFolder, projectFolderFiles, readLibraryFile, modelsUsed, sceneThumbnail, projectSlug, sceneIdOf, OTHER } from '../src/files/project.js';
import { readSceneFile, toSceneFile, sceneFileText } from '../src/files/sceneFile.js';
import { BakeStore } from '../src/sim/bake.js';
import { examplesDiffer, showcaseCategories } from '../scripts/scenes.mjs';

const ROOT = new URL('../', import.meta.url);
const DIR = new URL('public/examples/scenes/', ROOT);
const read = (p) => readFile(new URL(p, ROOT), 'utf8');
const INDEX = readExamplesIndex(await read('public/examples/scenes/index.json'));
/** A file as a folder gives it (a File's text() and arrayBuffer()). */
const fileOf = (name, data) => ({ name, text: async () => (typeof data === 'string' ? data : new TextDecoder().decode(data)), arrayBuffer: async () => (typeof data === 'string' ? new TextEncoder().encode(data) : data).buffer });

/* ------------------------------------------------------------------ the format */

test('a project file written and read back is the same project; what is not one is refused', () => {
  const p = toProjectFile({ id: 'yard', title: 'Test yard', description: 'A yard.', category: 'Mine', start: { scene: 'yard.scene.json', as: 'edit' }, thumbnail: 'thumbnail.png', library: 'library.json' });
  assert.equal(p.format, PROJECT_FORMAT);
  assert.deepEqual(p.scenes, ['yard.scene.json']);
  assert.deepEqual(p.start, { scene: 'yard.scene.json', as: 'edit' });
  const text = projectFileText(p);
  assert.deepEqual(readProjectFile(text), p);
  assert.equal(projectFileText(readProjectFile(text)), text, 'saved twice: the same text');
  // its start: a scene of it (added when it is not listed), a start mode it knows
  assert.deepEqual(toProjectFile({ start: { scene: 'b.scene.json', as: 'fly' }, scenes: ['a.scene.json'] }).scenes, ['b.scene.json', 'a.scene.json']);
  assert.equal(toProjectFile({ start: { scene: 'b.scene.json', as: 'fly' } }).start.as, 'environment');
  assert.throws(() => readProjectFile('{"format":"fireSim.scene","version":1}'), /Not a project file/);
  assert.throws(() => readProjectFile('nope'), /not JSON/);
  assert.throws(() => readProjectFile({ format: PROJECT_FORMAT, version: 9, scenes: ['a.scene.json'] }), /newer/);
  assert.throws(() => toProjectFile({}), /scene file/);
  assert.equal(projectSlug('Mon Été: à la plage!'), 'mon-ete-a-la-plage');
  assert.equal(sceneIdOf('x/crag.scene.json'), 'crag');
});

test('a folder read: its project.json and files (a folder input’s paths, a handle’s), or its scene files alone', async () => {
  const scene = sceneFileText(toSceneFile({ name: 'Yard', world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [] }, { start: { as: 'edit' } }));
  const project = projectFileText({ id: 'yard', title: 'My yard', start: { scene: 'yard.scene.json', as: 'edit' }, library: 'library.json' });
  // a folder input: "folder/…" (a deeper folder's project.json is not this one's)
  const P = await projectOfFolder([
    { path: 'yard/project.json', file: fileOf('project.json', project) },
    { path: 'yard/yard.scene.json', file: fileOf('yard.scene.json', scene) },
    { path: 'yard/library.json', file: fileOf('library.json', '{"format":"fireSim.library","version":1,"agents":[{"name":"Bob"}]}') },
    { path: 'yard/old/project.json', file: fileOf('project.json', projectFileText({ title: 'Old', start: { scene: 'x.scene.json' } })) },
  ]);
  assert.equal(P.project.title, 'My yard');
  assert.equal(P.sceneName, 'yard.scene.json');
  assert.ok(P.files.has('library.json') && P.files.has('old/project.json'));
  assert.deepEqual(readLibraryFile(await P.files.get('library.json').text()), { agents: [{ name: 'Bob' }] });
  // a handle's walk: paths inside it
  const H = await projectOfFolder([{ path: 'project.json', file: fileOf('project.json', project) }, { path: 'yard.scene.json', file: fileOf('yard.scene.json', scene) }]);
  assert.equal(H.project.id, 'yard');
  // no project.json: the scene files are the project, the one named like the folder its start
  const S = await projectOfFolder([{ path: 'b/a.scene.json', file: fileOf('a.scene.json', scene) }, { path: 'b/b.scene.json', file: fileOf('b.scene.json', scene) }], { folder: 'b' });
  assert.equal(S.sceneName, 'b.scene.json');
  assert.deepEqual(S.project.scenes, ['b.scene.json', 'a.scene.json']);
  await assert.rejects(projectOfFolder([{ path: 'c/notes.txt', file: fileOf('notes.txt', 'hi') }]), /no project\.json/i);
  await assert.rejects(projectOfFolder([{ path: 'project.json', file: fileOf('project.json', project) }]), /not in the folder/);
});

test('what a project folder holds when saved: the project file, its scene, its library, its models, its bake', () => {
  const file = toSceneFile({ name: 'Yard', world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [{ type: 'imported', params: { model: 'm-chair' }, x: 1, z: 1 }] }, { library: { agents: [{ name: 'Bob' }] } });
  const out = new Map(projectFolderFiles({ project: toProjectFile({ id: 'yard', title: 'Yard', start: { scene: 'old.scene.json' } }), scene: { name: 'yard.scene.json', file }, sceneText: sceneFileText(file), models: { format: 'fireSim.modelLibrary', entries: [{ id: 'm-chair' }] }, bake: { name: 'yard.bake', bytes: new Uint8Array([1, 2]) } }));
  assert.deepEqual([...out.keys()], ['project.json', 'yard.scene.json', 'library.json', 'models.json', 'yard.bake']);
  const p = readProjectFile(out.get('project.json'));
  assert.deepEqual(p.start, { scene: 'yard.scene.json', as: 'environment' });
  assert.deepEqual(p.scenes, ['yard.scene.json', 'old.scene.json']);
  assert.equal(p.library, 'library.json');
  assert.equal(p.models, 'models.json');
  assert.equal(p.bake, 'yard.bake');
  assert.deepEqual(readLibraryFile(out.get('library.json')), { agents: [{ name: 'Bob' }] });
  // the models a scene places: by their ids
  assert.deepEqual(modelsUsed(file.scene, [{ id: 'm-chair' }, { id: 'm-table' }]).map((e) => e.id), ['m-chair']);
  // nothing of its own: no library, no models
  const bare = toSceneFile({ name: 'Bare', world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [] });
  assert.deepEqual(projectFolderFiles({ project: toProjectFile({ start: { scene: 'bare.scene.json' } }), scene: { name: 'bare.scene.json', file: bare }, sceneText: sceneFileText(bare) }).map(([n]) => n), ['project.json', 'bare.scene.json']);
});

test('a thumbnail drawn from a scene: its ground and its objects from above, a few kB of SVG', () => {
  const svg = sceneThumbnail(SCENARIOS.ricochet);
  assert.match(svg, /^<svg [^>]*viewBox="0 0 160 100"/);
  assert.ok(svg.includes('<rect') && svg.length < 30000);
  const world = sceneThumbnail(SCENARIOS.fantasy);
  assert.ok(world.length < 30000, 'a world of places: its start place');
  assert.match(sceneThumbnail(null), /<svg/);
});

/* ------------------------------------------------------------------ the examples */

test('every built-in scene is an example project, the same as the code (node scripts/scenes.mjs check)', async () => {
  const { out, n } = await examplesDiffer();
  assert.deepEqual(out, [], 'node scripts/scenes.mjs export');
  assert.equal(n, Object.keys(SCENARIOS).length + Object.keys(SCENARIO_ALIASES).length);
  assert.equal(INDEX.projects.length, n);
  for (const e of INDEX.projects) {
    const p = readProjectFile(await readFile(new URL(`${e.id}/project.json`, DIR), 'utf8'));
    assert.equal(p.id, e.id);
    assert.equal(p.title, e.title);
    assert.equal(p.category, e.category);
    assert.equal(p.start.scene, e.scene, `${e.id}: its start scene`);
    const r = readSceneFile(await readFile(new URL(`${e.id}/${p.start.scene}`, DIR), 'utf8'));
    assert.equal(r.id, e.id);
    assert.equal(p.start.as, r.start.as, `${e.id}: starts as its scene file says`);
    assert.match(await readFile(new URL(`${e.id}/${p.thumbnail}`, DIR), 'utf8'), /^<svg/, `${e.id}: its thumbnail`);
    // a variant references its base's project (not a copy of it)
    if (r.base) assert.deepEqual(p.uses, [r.base]), assert.ok(INDEX.projects.some((q) => q.id === r.base && !q.base), `${e.id}: its base ${r.base} is a project`);
  }
});

test('the examples are grouped as the showcase groups them; the Open dialog filters them by category and words', async () => {
  const { categories, of } = await showcaseCategories();
  assert.deepEqual(INDEX.categories, [...categories, OTHER]);
  for (const e of INDEX.projects) if (of.has(e.id)) assert.equal(e.category, of.get(e.id).category, e.id);
  assert.equal(findExample(INDEX, 'suvTrack').project.category, 'Vehicles');
  const cats = categoriesOf(INDEX);
  assert.equal(cats[0].name, 'Vehicles');
  assert.equal(cats.reduce((s, c) => s + c.n, 0), filterExamples(INDEX.projects).length);
  assert.ok(!filterExamples(INDEX.projects).some((e) => e.page === 'rig.html'), 'the Rig is a mode, not a project');
  assert.ok(filterExamples(INDEX.projects, { category: 'Vehicles' }).every((e) => e.category === 'Vehicles'));
  const kraken = filterExamples(INDEX.projects, { query: 'KRAKEN night' });
  assert.deepEqual(kraken.map((e) => e.id), ['krakenStorm']);
  assert.deepEqual(filterExamples(INDEX.projects, { query: 'zzzz' }), []);
});

test('an old ?scene= id (a project’s, or a place of a world’s) resolves to its example project', () => {
  assert.deepEqual(findExample(INDEX, 'windowEntry'), { project: INDEX.projects.find((e) => e.id === 'windowEntry'), scene: 'windowEntry.scene.json' });
  const temple = findExample(INDEX, 'temple');
  assert.equal(temple.project.base, 'fantasy');
  assert.equal(exampleUrl(temple.project.id, temple.scene), 'examples/scenes/temple/temple.scene.json');
  assert.equal(findExample(INDEX, 'nowhere'), null);
  assert.equal(findExample(INDEX, ''), null);
  // a project with several scene files: by a scene's id too
  const idx = { projects: [{ id: 'town', scene: 'town.scene.json', scenes: ['town.scene.json', 'night.scene.json'] }] };
  assert.equal(findExample(idx, 'night').scene, 'night.scene.json');
});

test('the showcase’s cards and the help’s links open the example projects (?project=), the films aside', async () => {
  const ids = new Set(INDEX.projects.map((e) => e.id));
  for (const page of ['showcase.html', 'help.html']) {
    const html = await read(page);
    const links = [...html.matchAll(/href="\.\/\?project=([A-Za-z0-9_]+)/g)].map((m) => m[1]);
    assert.ok(links.length > 90, `${page}: its scene links are projects (${links.length})`);
    for (const id of links) assert.ok(ids.has(id), `${page}: ?project=${id} is an example`);
    // what is still ?scenario=: a film (a page of its own) or a link with the code's own parameters (a camera, a beat, the wind…)
    for (const [, id, rest] of html.matchAll(/href="\.\/\?scenario=([A-Za-z0-9_]+)([^"]*)"/g)) assert.ok(SCENARIOS[id]?.intro || SCENARIOS[id]?.officeMovie || SCENARIOS[id]?.spellHall || /&amp;(cam|beat|wind|at|zone|time|deploy|riot|advance|dryGale)=/.test(rest), `${page}: ?scenario=${id}${rest}`);
    assert.ok(!/href="[^"]*\?scene=/.test(html), `${page}: no ?scene= left (it still opens: the example that holds it)`);
  }
});

test('the showcase host opens a project link in its frame, and showcase.html?project=… straight into it', async () => {
  globalThis.window = { __noShowcaseHost: true };
  const { createShowcaseHost } = await import('../src/ui/showcaseHost.js');
  delete globalThis.window;
  const opened = [];
  const fire = { openPage: async () => true, pausePage() {} };
  const mk = (tag) => {
    const el = { tag, ev: {}, setAttribute() {}, addEventListener(k, f) { this.ev[k] = f; }, focus() {} };
    if (tag === 'iframe') Object.defineProperty(el, 'src', { set(v) { opened.push(v); el.contentWindow = { fire }; queueMicrotask(() => el.ev.load?.()); } });
    return el;
  };
  const win = { location: { search: '?project=crag&walk=1' }, history: { pushState() {}, replaceState(s, _, u) { this.now = u; } }, setTimeout: (f) => f(), addEventListener() {}, performance: { now: () => 0 } };
  const doc = { body: { classList: { toggle() {} }, appendChild() {} }, createElement: mk, addEventListener() {} };
  createShowcaseHost({ win, doc });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(opened, ['./index.html?project=crag&walk=1']);
  assert.equal(win.history.now, 'showcase.html?project=crag&walk=1');
});

/* ------------------------------------------------------------------ the editor */

test('public/examples/ holds scenes/ and the kinds’ folders; the old layout (public/examples/<id>/) is still read', async () => {
  const { readdir } = await import('node:fs/promises');
  const top = (await readdir(new URL('public/examples/', ROOT))).sort();
  assert.deepEqual(top, ['README.md', 'agents', 'groups', 'rigs', 'scenes', 'stories']);
  assert.deepEqual(exampleUrls('crag', 'project.json'), ['examples/scenes/crag/project.json', 'examples/crag/project.json']);
  assert.equal(movedExampleUrl('examples/temple/temple.scene.json'), 'examples/scenes/temple/temple.scene.json');
  assert.equal(movedExampleUrl('http://localhost:5173/examples/index.json'), 'http://localhost:5173/examples/scenes/index.json');
  for (const u of ['examples/scenes/temple/temple.scene.json', 'examples/objects/index.json', 'examples/rigs/door.rig.json', 'library/objects/x/entry.json']) assert.equal(movedExampleUrl(u), null, u);
  // a server with the examples where they were: the index, a project, its scene found there
  const { F, scene } = await editorFiles();
  const disk = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const old = /^examples\/(?!scenes\/)/.test(String(url)) && !/^examples\/(agents|groups|objects|rigs|stories)\//.test(String(url));
    return old ? disk(String(url).replace(/^examples\//, 'examples/scenes/')) : { ok: false, status: 404, headers: { get: () => 'text/plain' } };
  };
  try {
    F.examples = null;
    await F.openExample('windowEntry', { ask: false });
    assert.equal(scene().startZone ?? 'windowEntry', 'windowEntry');
    assert.equal(F.cur.project.id, 'windowEntry');
    assert.ok(asked.includes('examples/scenes/index.json') && asked.includes('examples/index.json'), 'the index: the new place, then the old');
    assert.ok(asked.includes('examples/windowEntry/windowEntry.scene.json'), 'its scene from the old place');
  } finally {
    globalThis.fetch = disk;
  }
  // an old ?scene=<address>: read from scenes/
  const read = await F.openUrl('examples/windowEntry/windowEntry.scene.json', { ask: false });
  assert.equal(read.id, 'windowEntry');
});

/** The editor's files with a small editor, the examples served from public/ (fetch from disk). */
async function editorFiles() {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const mem = new Map();
  globalThis.localStorage ??= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(url);
    const text = await readFile(new URL(`public/${decodeURIComponent(String(url))}`, ROOT), 'utf8').catch(() => null);
    return { ok: text !== null, status: text === null ? 404 : 200, headers: { get: () => 'application/json' }, text: async () => text, json: async () => JSON.parse(text), arrayBuffer: async () => new ArrayBuffer(0) };
  };
  const { SceneFiles } = await import('../src/editor/fileMenu.js');
  let scene = cloneScene(SCENARIOS.ricochet);
  const ed = {
    mode: 'play',
    setMode(m) {
      this.mode = m;
    },
    open(desc) {
      scene = desc;
    },
    toggleMenu() {},
    versionKey: () => 'test',
    state: () => JSON.stringify(scene),
    cinema: { play() {} },
  };
  ed.ctx = { get scene() { return scene; }, weather: () => scene.weather ?? {}, state: { voxelScale: 1, scenario: 'ricochet' }, files: { bakes: new BakeStore(), startWalk() {}, playMovie: () => false } };
  const F = new SceneFiles(ed);
  ed.files = F;
  return { F, ed, fetched, scene: () => scene };
}

/** The Open dialog up (showOpenDialog awaits the examples' index first): polled, up to 2 s. */
async function dialogUp() {
  for (let i = 0; i < 400 && !document.querySelector('.openDialog'); i++) await new Promise((r) => setTimeout(r, 5));
}

test('the File menu lists no scenes: Open… is the Open dialog (the examples as projects, a folder, a file)', async () => {
  const { F } = await editorFiles();
  const m = document.createElement('div');
  const item = (label, fn, cls, title) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = title;
    b.onclick = fn;
    return b;
  };
  F.menu(m, item);
  const labels = m.querySelectorAll('button').map((b) => b.textContent);
  assert.ok(labels.some((l) => l.startsWith('Open…')));
  assert.ok(!labels.some((l) => /example/i.test(l)), 'no Open example ▸');
  assert.ok(labels.includes('Export scene file…'));
  const editorSrc = await read('src/editor/editor.js');
  assert.ok(!/Object\.entries\(SCENARIOS\)/.test(editorSrc.slice(editorSrc.indexOf('toggleMenu(show'), editorSrc.indexOf('rigMenu(m, item)'))), 'the Scene picker lists no scenes');
  const mainSrc = await read('src/main.js');
  assert.ok(!/gui\.add\(state, 'scenario'/.test(mainSrc), 'the Play panel lists no scenes: 📂 Open…');

  // the dialog: the examples, by category, searched; a card opens its project
  const { showOpenDialog } = await import('../src/editor/openDialog.js');
  const opened = [];
  F.openExample = async (id, o) => opened.push([id, o]);
  const shown = showOpenDialog(F);
  // (up once the examples' index is read: a few ms, more on a busy machine; waited for, not a fixed 5 ms, WP-SUITEFIX4)
  await dialogUp();
  const dlg = document.querySelector('.openDialog');
  assert.ok(dlg, 'the dialog is up');
  const cards = () => dlg.querySelectorAll('.exCard');
  assert.equal(cards().length, filterExamples(INDEX.projects).length);
  assert.ok(cards()[0].querySelector('img').getAttribute('src').startsWith('examples/scenes/'), 'a thumbnail');
  const chip = dlg.querySelector('.openChips').querySelectorAll('button').find((b) => b.getAttribute('data-category') === 'Animals');
  chip.click();
  assert.ok(cards().length > 3 && cards().every((c) => INDEX.projects.find((e) => e.id === c.getAttribute('data-id')).category === 'Animals'));
  const search = dlg.querySelector('.openSearch');
  search.value = 'ape';
  search.dispatch('input');
  assert.deepEqual(cards().map((c) => c.getAttribute('data-id')), ['apeGlade']);
  cards()[0].querySelectorAll('button').find((b) => b.textContent === '✎ Edit').click();
  await shown;
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(opened, [['apeGlade', { as: 'edit' }]]);
  assert.equal(document.querySelector('.openDialog'), null, 'closed');
  // the other tab: a folder, a file
  const again = showOpenDialog(F, { tab: 'computer' });
  await dialogUp();
  const acts = document.querySelector('.openActs').querySelectorAll('button').map((b) => b.getAttribute('data-act'));
  assert.deepEqual(acts, ['folder', 'file']);
  document.querySelector('.openHead').querySelector('.x').click();
  assert.equal(await again, null);
});

test('an example opened by an old id: its project, its scene (a place of a world from its base’s project)', async () => {
  const { F, ed, fetched, scene } = await editorFiles();
  await F.openExample('temple', { ask: false, as: 'edit' });
  assert.equal(scene().startZone, 'temple');
  assert.ok(fetched.includes('examples/scenes/temple/temple.scene.json') && fetched.includes('examples/scenes/fantasy/fantasy.scene.json'), 'its base from its own project');
  assert.equal(F.cur.example, true);
  assert.equal(F.cur.project.id, 'temple');
  assert.deepEqual(F.cur.project.uses, ['fantasy']);
  assert.equal(ed.mode, 'edit');
  await F.openProject('squadRange', { ask: false });
  assert.equal(scene().name, SCENARIOS.squadRange.name);
  assert.equal(F.cur.project.category, 'Humans, skills and squads');
});

test('a project saved into a folder (Save as), opened from it again, and saved back into it', async () => {
  const { F, scene } = await editorFiles();
  await F.openExample('ricochet', { ask: false });
  // a folder handle (File System Access) in memory
  const folder = new Map();
  const dir = {
    name: 'My range',
    async getFileHandle(name) {
      return { createWritable: async () => ({ write: async (d) => folder.set(name, d), close: async () => {} }) };
    },
  };
  assert.equal(await F.saveProject(dir, { fresh: true }), true);
  assert.deepEqual([...folder.keys()].sort(), ['project.json', readProjectFile(folder.get('project.json')).start.scene, 'thumbnail.svg'].sort(), 'project.json, its scene file and its picture (the plan drawn: no view in node, FEAT-9; no library, models or bake of its own)');
  const p = readProjectFile(folder.get('project.json'));
  assert.equal(p.id, 'my-range');
  assert.equal(p.title, SCENARIOS.ricochet.name, 'an example saved as: a project of one’s own');
  assert.ok(folder.has(p.start.scene));
  assert.equal(F.cur.example, false);
  assert.equal(F.cur.dir, dir);
  // opened again from the folder (as a folder input gives it)
  const list = [...folder].map(([name, data]) => ({ path: `My range/${name}`, file: fileOf(name, data) }));
  await F.openProjectFiles(list, { folder: 'My range', dir });
  assert.equal(scene().name, SCENARIOS.ricochet.name);
  assert.equal(F.cur.project.title, p.title);
  // a change, Save: back into its folder
  scene().objects[0].x += 2;
  F.changed();
  folder.clear();
  assert.equal(await F.save(), true);
  assert.ok(folder.has('project.json') && folder.has(p.start.scene), 'saved back into its folder');
  assert.equal(readSceneFile(folder.get(p.start.scene)).scene.objects[0].x, scene().objects[0].x);
});
