/**
 * ⧉ Duplicate, one way everywhere (WP-DUPLICATE, FEAT-451: src/files/duplicate.js and its callers): the copy's name
 * ("<name> (copy)", "(copy 2)" …, unique), a deep copy independent of its original, fields not known kept, a fresh id
 * re-pointed inside it; each kind (an agent, a group, an object with its files and pieces, a scene as a new project or a
 * variant) copied; built-in items copied into the user's library; saved, opened, and taken back by one undo step.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() };
globalThis.localStorage = storage;
const ROOT = new URL('../', import.meta.url);
globalThis.fetch = async (url) => {
  const buf = await readFile(new URL(`public/${decodeURIComponent(String(url))}`, ROOT)).catch(() => null);
  const text = buf && buf.toString('utf8');
  return { ok: buf !== null, status: buf === null ? 404 : 200, headers: { get: () => 'application/json' }, text: async () => text, json: async () => JSON.parse(text), arrayBuffer: async () => (buf ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : new ArrayBuffer(0)) };
};

const D = await import('../src/files/duplicate.js');
const { AGENT_PRESETS, ensureLibrary, loadLibrary, saveLibrary, duplicateAgent, deleteAgent, normalizeAgent } = await import('../src/ai/agents.js');
const { GROUP_PRESETS, ensureGroups, loadGroups, saveGroups, duplicateGroup, deleteGroup } = await import('../src/ai/groups.js');
const { duplicateObject } = await import('../src/objects/library.js');
const { normalizeEntry } = await import('../src/objects/modelLibrary.js');
const { ModelStore } = await import('../src/objects/modelStore.js');
const { LibraryFileMenu, DUPLICABLE } = await import('../src/editor/libraryFileMenu.js');
const { TOOLS, TOOL_GROUPS } = await import('../src/editor/assistantTools.js');

const tick = () => new Promise((r) => setTimeout(r, 5));
const key = (code, o = {}) => ({ code, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, preventDefault() {}, stopImmediatePropagation() { this.stopped = true; }, ...o });

/** A fake editor: what the library menus call (its selection in each module). */
function editor() {
  const did = [];
  const ed = {
    mode: 'rig',
    stages: {},
    did,
    rigAgent: null,
    groupId: null,
    objectId: null,
    selectAgent: (n) => (did.push(['agent', n]), (ed.rigAgent = n)),
    selectGroup: (id) => (did.push(['group', id]), (ed.groupId = id)),
    selectObject: (id) => (did.push(['object', id]), (ed.objectId = id)),
    setMode: async (m) => void (ed.mode = m),
  };
  ed.libraryFiles = new LibraryFileMenu(ed, { storage, store: new ModelStore() });
  return ed;
}

test('the copy’s name: "<name> (copy)", then (copy 2), (copy 3) …, any case; a copy’s copy counts on; cut to fit', () => {
  assert.equal(D.copyName('Crate', []), 'Crate (copy)');
  assert.equal(D.copyName('Crate', ['Crate', 'crate (COPY)']), 'Crate (copy 2)', 'taken in any case');
  assert.equal(D.copyName('Crate', ['Crate (copy)', 'Crate (copy 2)']), 'Crate (copy 3)');
  assert.equal(D.copyName('Crate (copy)', ['Crate', 'Crate (copy)']), 'Crate (copy 2)', 'not "(copy) (copy)"');
  assert.equal(D.copyName('Crate (copy 4)', ['Crate (copy 4)']), 'Crate (copy)');
  const long = 'x'.repeat(80);
  assert.ok(D.copyName(long, [], { kind: 'agent' }).length <= D.DUPLICATE.maxName.agent, 'cut to the kind’s longest name');
  assert.ok(D.copyName(long, [], { kind: 'agent' }).endsWith(' (copy)'));
  assert.equal(D.DUPLICATE_LABEL, '⧉ Duplicate', 'the label from the rules file');
});

test('the core: a deep copy shares nothing; its own id re-pointed; fields a normalizer drops kept', () => {
  const src = { id: 'g1', name: 'A', behaviour: { graph: { nodes: [{ id: 'n1', group: 'g1' }] }, mode: 'patrol' }, byId: { g1: 3 }, future: { deep: [1, 2] } };
  const normalize = (g) => ({ id: g.id, name: g.name, behaviour: { mode: g.behaviour.mode } });
  const c = D.duplicateRecord(src, { taken: ['A'], kind: 'group', newId: () => 'g2', normalize });
  assert.equal(c.id, 'g2');
  assert.equal(c.name, 'A (copy)');
  assert.equal(c.behaviour.graph.nodes[0].group, 'g2', 'its own id re-pointed inside it');
  assert.deepEqual(c.byId, { g2: 3 }, 'a map keyed by its id re-keyed');
  assert.deepEqual(c.future, { deep: [1, 2] }, 'an unknown field kept');
  assert.equal(c.behaviour.mode, 'patrol', 'what the normalizer knows: its');
  c.future.deep.push(3);
  c.behaviour.graph.nodes.push({ id: 'n2' });
  assert.deepEqual(src.future.deep, [1, 2], 'the original untouched');
  assert.equal(src.behaviour.graph.nodes.length, 1);
  assert.equal(src.behaviour.graph.nodes[0].group, 'g1');
  const H = new D.DuplicateHistory(2);
  H.remember({ kind: 'agent', n: 1 });
  H.remember({ kind: 'group', n: 2 });
  H.remember({ kind: 'agent', n: 3 });
  assert.equal(H.steps.length, 2, 'kept to its length');
  assert.equal(H.last('agent').n, 3);
  H.take(H.last('agent'));
  assert.equal(H.last('agent'), null);
});

test('an agent duplicated: whole and independent (looks, kit, clips, voice), unknown fields kept, beside it', () => {
  storage.clear();
  const lib = ensureLibrary(storage);
  const a = lib[0];
  a.looks = { ...a.looks, hair: 'bun' };
  a.voice = { ...(a.voice ?? {}), pitch: 1.3 };
  a.futureField = { bandages: [{ at: 'arm' }] };
  const c = duplicateAgent(lib, a.name);
  assert.equal(c.name, `${a.name} (copy)`);
  assert.equal(lib.indexOf(c), lib.indexOf(a) + 1, 'beside it');
  assert.deepEqual(c.looks, a.looks);
  assert.deepEqual(c.kit, a.kit);
  assert.deepEqual(c.futureField, a.futureField, 'a field the library does not know: kept');
  c.looks.hair = 'crop';
  c.futureField.bandages.push({ at: 'leg' });
  if (c.kit && typeof c.kit === 'object') c.kit.__probe = 1;
  assert.equal(a.looks.hair, 'bun', 'the original’s looks untouched');
  assert.equal(a.futureField.bandages.length, 1);
  assert.ok(!a.kit || !a.kit.__probe, 'the original’s kit untouched');
  const c2 = duplicateAgent(lib, a.name);
  assert.equal(c2.name, `${a.name} (copy 2)`, 'unique');
  assert.equal(duplicateAgent(lib, 'nobody at all'), null);
});

test('a group duplicated: members, formation, home and its whole behaviour (a graph too), a fresh id re-pointed', () => {
  storage.clear();
  const lib = ensureGroups(storage);
  const g = lib[0];
  // (a graph in its format, ai/groupFlow.js: WP-GROUPFLOW made behaviour.graph a flow that normalizeGroup makes sound, so an
  // ad-hoc shape no longer survives; the group's own id in one of its acts, to see it re-pointed in the copy)
  g.behaviour.graph = {
    version: 1,
    start: 'calm',
    stages: [
      { id: 'calm', name: 'Calm', rules: [{ id: 'own', on: { start: true }, do: [{ behave: 'layers' }, { call: g.id, msg: 'here' }] }] },
      { id: 'riot', name: 'Riot', rules: [{ id: 'run', on: { start: true }, do: [{ flee: 'threat', to: 40 }] }] },
    ],
    rules: [],
    edges: [{ id: 'e1', from: 'calm', to: 'riot', when: { flag: 'angry' } }],
  };
  const selfCall = (G) => G.behaviour.graph.stages[0].rules[0].do[1].call;
  g.home = { ...(g.home ?? {}), note: 'the square' };
  const c = duplicateGroup(lib, g.id);
  assert.notEqual(c.id, g.id, 'an id of its own');
  assert.equal(c.name, `${g.name} (copy)`);
  assert.deepEqual(c.members, g.members);
  assert.deepEqual(c.formation, g.formation);
  assert.deepEqual(c.behaviour.graph.edges.map((e) => [e.from, e.to]), [['calm', 'riot']], 'the graph kept');
  assert.deepEqual(c.behaviour.graph.stages.map((q) => q.id), ['calm', 'riot']);
  assert.equal(selfCall(c), c.id, 'where it names itself: the copy');
  assert.equal(selfCall(g), g.id);
  c.members.push({ agent: 'Someone', count: 1 });
  c.behaviour.graph.stages.push({ id: 'x', name: 'X', rules: [] });
  assert.notEqual(c.members.length, g.members.length, 'independent members');
  assert.equal(g.behaviour.graph.stages.length, 2, 'independent graph');
});

test('an object duplicated: its entry and files, its library pieces with it; the copy independent', async () => {
  const S = new ModelStore();
  const parent = normalizeEntry({ id: 'boat-aaaaaa', name: 'Boat', source: 'designed', files: [{ name: 'object.glb', type: 'model/gltf-binary', size: 3 }], parts: [{ name: 'Hull', color: '#884422', material: 'wood' }], children: ['sail-bbbbbb'] });
  const child = normalizeEntry({ id: 'sail-bbbbbb', name: 'Sail', source: 'designed', parentId: 'boat-aaaaaa', files: [{ name: 'object.glb', type: 'model/gltf-binary', size: 2 }] });
  await S.putFiles(parent.id, [{ name: 'object.glb', data: new Uint8Array([1, 2, 3]) }]);
  await S.putFiles(child.id, [{ name: 'object.glb', data: new Uint8Array([4, 5]) }]);
  await S.save(parent);
  await S.save(child);
  const C = await duplicateObject(S, parent.id);
  assert.equal(C.name, 'Boat (copy)');
  assert.notEqual(C.id, parent.id);
  assert.deepEqual([...(await S.files(C.id))[0].data], [1, 2, 3], 'its files copied');
  assert.equal(C.children.length, 1, 'its piece copied with it');
  assert.notEqual(C.children[0], child.id, 'the piece a copy too');
  const K = await S.get(C.children[0]);
  assert.equal(K.parentId, C.id, 'the piece’s parent: the copy');
  assert.equal(K.name, 'Sail (copy)');
  assert.deepEqual((await S.get(parent.id)).children, [child.id], 'the original keeps its own piece');
  // independent: the copy changed, the original not
  await S.save({ ...C, parts: [{ name: 'Hull', color: '#000000', material: 'steel' }] });
  assert.equal((await S.get(parent.id)).parts[0].material, 'wood');
  const C2 = await duplicateObject(S, parent.id);
  assert.equal(C2.name, 'Boat (copy 2)', 'unique');
});

test('the editors’ Duplicate: in the picker, Ctrl+D (not the Story’s), saved and opened; Ctrl+Z right after takes it back', async () => {
  storage.clear();
  const ed = editor();
  const LF = ed.libraryFiles;
  const lib = ensureLibrary(storage);
  const name = lib[0].name;
  ed.rigAgent = name;
  // the picker's File section
  const m = document.createElement('div');
  const item = (label, fn) => Object.assign(document.createElement('button'), { textContent: label, onclick: fn });
  LF.menu('agent', m, item, name);
  assert.ok(m.querySelectorAll('button').some((b) => b.textContent.startsWith(`⧉ Duplicate “${name}”`)), 'in the picker');
  assert.deepEqual(DUPLICABLE, ['agent', 'group', 'object']);
  // Ctrl+D: the one open duplicated, saved into the library, opened
  assert.equal(LF.key('agent', key('KeyD')), true);
  for (let i = 0; i < 50 && ed.rigAgent === name; i++) await tick();
  assert.equal(ed.rigAgent, `${name} (copy)`, 'the copy opened');
  assert.ok(loadLibrary(storage).some((a) => a.name === `${name} (copy)`), 'saved in the library');
  // Ctrl+Z right after: taken back, the original opened again
  const z = key('KeyZ');
  assert.equal(LF.key('agent', z), true);
  assert.ok(z.stopped, 'before the module’s own undo');
  for (let i = 0; i < 50 && ed.rigAgent !== name; i++) await tick();
  assert.equal(ed.rigAgent, name);
  assert.ok(!loadLibrary(storage).some((a) => a.name === `${name} (copy)`), 'one undo step: the copy gone');
  assert.equal(LF.key('agent', key('KeyZ')), false, 'nothing more to take back: the module’s own undo');
  // the Story's Ctrl+D is its nodes'
  assert.equal(LF.key('story', key('KeyD')), false);
});

test('Ctrl+Z after the copy is edited is the module’s own undo, not the duplicate’s', async () => {
  storage.clear();
  const ed = editor();
  const LF = ed.libraryFiles;
  const G = ensureGroups(storage)[0];
  ed.groupId = G.id;
  const r = await LF.duplicate('group');
  assert.equal(r.name, `${G.name} (copy)`);
  assert.equal(ed.groupId, r.id, 'the copy opened');
  const L = loadGroups(storage);
  L.find((g) => g.id === r.id).formation.spacing = 9.5;
  saveGroups(L, storage);
  assert.equal(LF.key('group', key('KeyZ')), false, 'edited: not taken back');
  assert.ok(loadGroups(storage).some((g) => g.id === r.id));
});

test('built-in items copied into the user’s library: a preset agent, a preset group, an object of the project library', async () => {
  storage.clear();
  const ed = editor();
  const LF = ed.libraryFiles;
  const P = AGENT_PRESETS[0];
  const lib = ensureLibrary(storage);
  deleteAgent(lib, P.name);
  saveLibrary(lib, storage);
  const a = await LF.duplicate('agent', P.name, { quiet: true });
  assert.equal(a.name, `${P.name} (copy)`);
  const L = loadLibrary(storage);
  assert.ok(L.some((q) => q.name === a.name), 'the copy in the library');
  assert.ok(!L.some((q) => q.name === P.name), 'the preset not put back by it');
  assert.deepEqual(normalizeAgent(L.find((q) => q.name === a.name)).looks, normalizeAgent(P).looks, 'the preset’s looks');
  const GP = GROUP_PRESETS[0];
  const glib = ensureGroups(storage);
  deleteGroup(glib, GP.id);
  saveGroups(glib, storage);
  const g = await LF.duplicate('group', GP.name, { quiet: true });
  assert.equal(g.name, `${GP.name} (copy)`);
  assert.notEqual(g.id, GP.id);
  assert.ok(loadGroups(storage).some((q) => q.id === g.id));
  // (a project library object: its entry kept in this browser's store, its files fetched; copied as yours are)
  const S = LF.objects();
  const E = normalizeEntry({ id: 'props/crate', name: 'Crate', source: 'imported', files: [{ name: 'object.glb', type: 'model/gltf-binary', size: 1 }] });
  await S.putFiles(E.id, [{ name: 'object.glb', data: new Uint8Array([7]) }]);
  await S.save(E);
  const o = await LF.duplicate('object', 'props/crate', { quiet: true });
  assert.equal(o.name, 'Crate (copy)');
  assert.notEqual(o.id, 'props/crate', 'an id of the user’s');
  assert.equal(ed.objectId, o.id, 'opened');
});

test('the assistant’s duplicate: one tool in the files group, an edit (one undo step)', () => {
  const T = TOOLS.find((t) => t.name === 'duplicate');
  assert.ok(T, 'the tool');
  assert.equal(T.kind, 'edit');
  assert.deepEqual(T.input.required, ['kind', 'name']);
  assert.deepEqual(T.input.properties.kind.enum, ['agent', 'group', 'object']);
  assert.ok(TOOL_GROUPS.files.tools.includes('duplicate'));
});

test('a scene duplicated: as a new project (an example’s becomes the user’s), as a variant of it; one step of the scene’s undo', async () => {
  const { SCENARIOS, cloneScene } = await import('./scenes.js');
  const { SceneFiles } = await import('../src/editor/fileMenu.js');
  const { BakeStore } = await import('../src/sim/bake.js');
  const { readSceneFile } = await import('../src/files/sceneFile.js');
  let scene = cloneScene(SCENARIOS.ricochet);
  const ed = {
    mode: 'play',
    undo: [],
    redo: [],
    setMode(m) {
      this.mode = m;
    },
    open(desc) {
      scene = desc;
      this.undo.length = this.redo.length = 0;
      if (!this.files?.opening) this.files?.opened({});
    },
    newScene() {
      this.open({ name: 'New scene', world: { size: [30, 6, 30], h: 0.2, ground: 'soil' }, timeScale: 1, view: { camera: [12, 14, 22] }, objects: [] });
    },
    toggleMenu() {},
    versionKey: () => 'test',
    state: () => JSON.stringify(scene),
    cinema: { play() {} },
  };
  ed.ctx = { get scene() { return scene; }, weather: () => scene.weather ?? {}, state: { voxelScale: 1, scenario: 'ricochet' }, files: { bakes: new BakeStore(), startWalk() {}, playMovie: () => false } };
  const F = new SceneFiles(ed);
  ed.files = F;
  await F.openExample('ricochet', { ask: false });
  const title = scene.name;
  const hows = F.duplicateChoices().map((c) => c.how);
  assert.deepEqual(hows, ['project', 'scene', 'variant'], 'an example of a project: every way');
  // as a new project: the user's own, unsaved; the File menu's ⧉ Duplicate…
  const m = document.createElement('div');
  F.menu(m, (label, fn) => Object.assign(document.createElement('button'), { textContent: label, onclick: fn }));
  assert.ok(m.querySelectorAll('button').some((b) => b.textContent.startsWith('⧉ Duplicate…')), 'in the Scene picker');
  const made = await F.duplicate('project');
  assert.ok(made, made);
  assert.ok(scene.name.endsWith(' (copy)') && scene.name.startsWith(title.slice(0, 40)), scene.name);
  assert.equal(F.cur.example, false, 'the user’s own now');
  assert.equal(F.cur.project.title, scene.name);
  assert.equal(F.isDirty(), true, 'unsaved: Save asks for its folder');
  assert.equal(ed.undo.length, 1, 'one step of the undo');
  // undone: the example again, as it was
  await ed.undo.pop().undo();
  assert.equal(scene.name, title);
  assert.equal(F.cur.example, true);
  // as a variant of it: a scene file naming it as its base, in its project
  const v = await F.duplicate('variant');
  assert.ok(v);
  const read = readSceneFile(F.cur.pending.get(v));
  assert.ok(read.base, 'a variant: its base');
  assert.ok(read.name.endsWith(' (copy)') && read.name.startsWith(title.slice(0, 40)), read.name);
  assert.ok(F.cur.project.scenes.includes(v));
  await ed.undo.pop().undo();
  assert.ok(!F.cur.project.scenes.includes(v), 'undone: out of the project');
});
