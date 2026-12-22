/**
 * The library files in the editor (PLAN3 FW: editor/libraryFileMenu.js): each module's File menu,
 * the Open dialog filtered to its kind (its examples served from public/examples/<kind>/, yours, a
 * file), an example opened into the library and selected, exported and imported again, a clash
 * asked, a file dropped on the scene going into its library; the modules' old buttons through it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.localStorage = storage;
const ROOT = new URL('../', import.meta.url);
globalThis.fetch = async (url) => {
  const buf = await readFile(new URL(`public/${decodeURIComponent(String(url))}`, ROOT)).catch(() => null);
  const text = buf && buf.toString('utf8');
  return { ok: buf !== null, status: buf === null ? 404 : 200, headers: { get: () => 'application/json' }, text: async () => text, json: async () => JSON.parse(text), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
};
globalThis.alert = (m) => {
  throw new Error(`alert: ${m}`);
};

const { LibraryFileMenu, kindOfModule } = await import('../src/editor/libraryFileMenu.js');
const { ModelStore } = await import('../src/editor/modelStore.js');
const { readItemFile } = await import('../src/editor/libraryFiles.js');
const { loadLibrary, saveLibrary, normalizeAgent } = await import('../src/ai/agents.js');
const { loadGroups } = await import('../src/ai/groups.js');
const { loadStories } = await import('../src/story/story.js');

const tick = () => new Promise((r) => setTimeout(r, 5));
const item = (label, fn, cls, title) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.title = title;
  b.onclick = fn;
  return b;
};
function editor() {
  const did = [];
  const ed = {
    mode: 'rig',
    stages: {},
    did,
    selectAgent: (n) => did.push(['agent', n]),
    selectGroup: (id) => did.push(['group', id]),
    selectObject: (id) => did.push(['object', id]),
    setStory: (S) => did.push(['story', S.name]),
    setMode: async (m) => void (ed.mode = m),
    newAgent: () => did.push(['new', 'agent']),
  };
  ed.libraryFiles = new LibraryFileMenu(ed, { storage, store: new ModelStore() });
  return ed;
}

test('the modules’ kinds; a File menu each: New, Open…, Export this, Export all, Import…', () => {
  assert.deepEqual(['rig', 'groups', 'objects', 'story', 'edit'].map(kindOfModule), ['agent', 'group', 'object', 'story', null]);
  const ed = editor();
  ed.rigAgent = 'Medic';
  for (const k of ['agent', 'group', 'object', 'story']) {
    const m = document.createElement('div');
    ed.libraryFiles.menu(k, m, item, k === 'agent' ? 'Medic' : null);
    const labels = m.querySelectorAll('button').map((b) => b.textContent);
    assert.ok(labels.some((l) => l.startsWith('New ')), k);
    assert.ok(labels.some((l) => l.startsWith('Open…')), k);
    assert.ok(labels.some((l) => l.startsWith('Export all')), k);
    assert.ok(labels.includes('Import…'), k);
    if (k === 'agent') assert.ok(labels.some((l) => l.startsWith('Export “Medic”')));
  }
});

test('File › Open… in the Rig: the agents’ examples (thumbnails, categories, search); one opened into the library, selected', async () => {
  const ed = editor();
  const LF = ed.libraryFiles;
  const shown = LF.openDialog('agent');
  // (its cards come after the Rig's other kinds are read: creatures, vehicles, rigged objects)
  for (let i = 0; i < 200 && !document.querySelector('.openDialog'); i++) await tick();
  const dlg = document.querySelector('.openDialog');
  assert.equal(dlg.getAttribute('data-kind'), 'agent');
  const cards = () => dlg.querySelectorAll('.exCard');
  assert.ok(cards().length >= 20);
  assert.ok(cards()[0].querySelector('img').getAttribute('src').startsWith('examples/agents/'));
  const chip = dlg.querySelector('.openChips').querySelectorAll('button').find((b) => b.getAttribute('data-category') === 'The rescue team');
  chip.click();
  assert.deepEqual(cards().map((c) => c.getAttribute('data-id')), ['lena', 'tom', 'ines', 'ravi', 'kaya', 'jonas']);
  const search = dlg.querySelector('.openSearch');
  search.value = 'kaya';
  search.dispatch('input');
  assert.deepEqual(cards().map((c) => c.getAttribute('data-id')), ['kaya']);
  cards()[0].querySelector('button.thumb').click();
  await shown;
  // (opened after the dialog closes: its file read, what it names fetched, then put in)
  for (let i = 0; i < 400 && !ed.did.some((d) => d[1] === 'Kaya'); i++) await tick();
  assert.ok(loadLibrary(storage).some((a) => a.name === 'Kaya' && a.kind === 'dog'), 'into the library');
  assert.deepEqual(ed.did.at(-1), ['agent', 'Kaya'], 'selected in the Rig');
  // Yours: the library's agents, Kaya among them
  const again = LF.openDialog('agent', { tab: 'yours' });
  await tick();
  const d2 = document.querySelector('.openDialog');
  assert.ok(d2.querySelectorAll('.exCard').some((c) => c.getAttribute('data-id') === 'Kaya'));
  assert.ok(d2.querySelectorAll('.exCard')[0].querySelector('img').getAttribute('src').startsWith('data:image/svg+xml'));
  d2.querySelector('.openHead').querySelector('.x').click();
  await again;
});

test('a group example: its agents with it; exported and imported again the same; a clash asked', async () => {
  const ed = editor();
  const LF = ed.libraryFiles;
  await LF.openExample('group', 'rescue-team');
  const G = loadGroups(storage).find((g) => g.name === 'Rescue team');
  assert.ok(G, 'the group');
  assert.ok(['Lena', 'Tom', 'Ines', 'Ravi', 'Kaya'].every((n) => loadLibrary(storage).some((a) => a.name === n)), 'its agents');
  assert.deepEqual(ed.did.at(-1), ['group', G.id]);
  // exported (the save dialog), the same group and agents back
  let saved = null;
  globalThis.window.showSaveFilePicker = async ({ suggestedName }) => ({ name: suggestedName, createWritable: async () => ({ write: async (t) => (saved = t), close: async () => {} }) });
  assert.equal(await LF.exportItems('group', 'Rescue team'), 'rescue-team.group.json');
  const R = readItemFile(saved);
  assert.equal(R.items[0].name, 'Rescue team');
  assert.deepEqual(R.deps.agents.map((a) => a.name).sort(), ['Ines', 'Kaya', 'Lena', 'Ravi', 'Tom']);
  // imported again: the same, no clash, nothing changed
  const before = JSON.stringify(loadGroups(storage));
  const r = await LF.importText(saved, { ask: () => assert.fail('no clash') });
  assert.ok(r.added.every((a) => a.how === 'same'));
  assert.equal(JSON.stringify(loadGroups(storage)), before);
  // Lena changed here: importing the file asks; Keep both
  const lib = loadLibrary(storage);
  lib.find((a) => a.name === 'Lena').notes = 'changed here';
  saveLibrary(lib, storage);
  const p = LF.importText(saved);
  await tick();
  const dlg = document.querySelector('.clashDialog');
  const sel = dlg.querySelector('select');
  assert.equal(sel.getAttribute('data-clash'), 'agent:Lena');
  sel.value = 'rename';
  sel.dispatch('change');
  dlg.querySelectorAll('button').find((b) => b.getAttribute('data-act') === 'import').click();
  await p;
  assert.ok(loadLibrary(storage).some((a) => a.name === 'Lena 2'), 'the file’s Lena beside yours');
  assert.equal(loadLibrary(storage).find((a) => a.name === 'Lena').notes, 'changed here');
  delete globalThis.window.showSaveFilePicker;
});

test('an object example: its entry and its .glb into the store; a story example: into the Story', async () => {
  const ed = editor();
  const LF = ed.libraryFiles;
  await LF.openExample('object', 'clay-pot');
  const S = LF.objects();
  const E = (await S.list()).find((e) => e.name === 'Clay pot');
  assert.ok(E);
  assert.equal((await S.files(E.id))[0].name, 'object.glb');
  assert.deepEqual(ed.did.at(-1), ['object', E.id]);
  const file = await LF.fileOf('object', ['Clay pot']);
  assert.equal(file.objects[0].files[0].data.length > 100, true, 'exported with its files');
  await LF.openExample('story', 'the-castle-gate');
  assert.ok(loadStories(storage).some((s) => s.name === 'The castle gate'));
  assert.deepEqual(ed.did.at(-1), ['story', 'The castle gate']);
});

test('a file dropped on the scene: an .agent.json goes into the agents, not opened as a scene', async () => {
  const ed = editor();
  ed.ctx = { scene: { name: 'x', objects: [] }, state: {}, files: {} };
  const { SceneFiles } = await import('../src/editor/fileMenu.js');
  const F = new SceneFiles(ed);
  F.openRead = () => assert.fail('not a scene');
  const text = await readFile(new URL('public/examples/agents/civilian.agent.json', ROOT), 'utf8');
  const file = { name: 'civilian.agent.json', text: async () => text };
  saveLibrary([normalizeAgent({ name: 'Someone' })], storage);
  await F.openFiles([{ file, handle: null }], true);
  assert.ok(loadLibrary(storage).some((a) => a.name === 'Civilian'));
  // (an older file, by its contents: the Groups' old export)
  const { exportGroups, GROUP_PRESETS } = await import('../src/ai/groups.js');
  const old = exportGroups([GROUP_PRESETS[1]], []);
  await F.openFiles([{ file: { name: 'squad.json', text: async () => old }, handle: null }], true);
  assert.ok(loadGroups(storage).some((g) => g.name === 'Sniper team'));
});

test('the assistant’s tools: listExamples, openExample and importItem previewed then applied as one undo step, exportItem', async () => {
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  const ed = editor();
  ed.ctx = { scene: { name: 'x', objects: [] }, state: {} };
  ed.undo = [];
  ed.files = { examplesIndex: async () => ({ categories: ['A'], projects: [{ id: 'dunes', title: 'Dunes', category: 'A' }] }) };
  const api = new AssistantApi(ed, { storage });
  const L = await api.call('listExamples', { kind: 'group', query: 'rescue' });
  assert.deepEqual(L.examples.map((e) => e.id), ['rescue-team', 'casualty']);
  assert.deepEqual((await api.call('listExamples', { kind: 'scene' })).examples.map((e) => e.id), ['dunes']);
  // a story example: previewed (nothing changes), then applied (one undo step), undone
  saveLibrary([normalizeAgent({ name: 'Someone' })], storage);
  storage.setItem('fireSim.stories', '[]');
  const P = await api.call('openExample', { kind: 'story', id: 'riots-in-the-streets' });
  assert.ok(P.preview && /Riots in the streets/.test(P.summary), P.error ?? P.summary);
  assert.equal(loadStories(storage).length, 0, 'a preview changes nothing');
  const A = await api.call('applyPreview', { previewId: P.previewId });
  assert.ok(A.applied, A.error);
  assert.deepEqual(loadStories(storage).map((s) => s.name), ['Riots in the streets']);
  assert.deepEqual(ed.did.at(-1), ['story', 'Riots in the streets'], 'selected in the Story');
  assert.equal(ed.undo.length, 1);
  await ed.undo.pop().undo();
  assert.equal(loadStories(storage).length, 0, 'undone');
  // an object example applied, exported, imported again under another name (replace: no new copy)
  const O = await api.call('openExample', { kind: 'object', id: 'traffic-cone', apply: true });
  assert.ok(O.applied, O.error);
  const S = ed.libraryFiles.objects();
  assert.ok((await S.list()).some((e) => e.name === 'Traffic cone'));
  const X = await api.call('exportItem', { kind: 'object', name: 'Traffic cone' });
  assert.equal(X.fileName, 'traffic-cone.object.json');
  assert.equal(X.file.objects[0].name, 'Traffic cone');
  X.file.objects[0].tags = ['changed'];
  const I = await api.call('importItem', { kind: 'object', json: X.file, onClash: 'rename', apply: true });
  assert.ok(I.applied, I.error);
  assert.deepEqual((await S.list()).map((e) => e.name).sort(), ['Traffic cone', 'Traffic cone 2']);
  await ed.undo.pop().undo();
  assert.deepEqual((await S.list()).map((e) => e.name), ['Traffic cone'], 'the import undone: its object out of the store');
  // the wrong kind: said
  const W = await api.call('importItem', { kind: 'group', json: X.file });
  assert.match(W.error, /object file/);
});

test('FEAT-178 b: opening an example already in the library just opens it (no clash asked, no rename)', async () => {
  const ed = editor();
  const LF = ed.libraryFiles;
  await LF.openExample('group', 'rescue-team');
  // (one of its agents changed here since: opening the example again does not ask, nor rename, nor replace)
  const lib = loadLibrary(storage);
  lib.find((a) => a.name === 'Lena').notes = 'mine now';
  saveLibrary(lib, storage);
  const before = loadLibrary(storage).length;
  const r = await LF.openExample('group', 'rescue-team');
  assert.ok(r, 'opened');
  assert.equal(document.querySelector('.clashDialog'), null, 'no clash dialog');
  assert.ok(!r.added.some((a) => a.how === 'renamed'), 'nothing renamed');
  assert.equal(loadLibrary(storage).length, before, 'no copy made');
  assert.equal(loadLibrary(storage).find((a) => a.name === 'Lena').notes, 'mine now', 'yours kept');
  assert.equal(ed.did.at(-1)[0], 'group', 'the group opened in its module');
});
