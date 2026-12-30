/**
 * A project's scenes and sounds (FEAT-9, src/files/project.js and editor/fileMenu.js): a clip's imported
 * audio saved as a sound file beside the project (sounds/…), an older project's data URLs migrated on its
 * save and read back; a second scene added to a project, switched to and from, renamed, duplicated,
 * deleted, all saved into its folder with the start kept; the project's picture (a rendered one where
 * the editor has a view, the plan drawn otherwise); the game menu's and the story's scene lists with the
 * project's scenes first.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SCENARIOS, cloneScene } from './scenes.js';
import { readProjectFile, toProjectFile, readLibraryFile, freeSceneName, addProjectScene, renameProjectScene, removeProjectScene, projectSceneChoices, projectSceneOfKey, withProjectScenes, soundsToFiles, soundsFromFiles, dataUrlBytes, bytesDataUrl, SOUNDS_DIR } from '../src/files/project.js';
import { readSceneFile, toSceneFile, sceneFileText } from '../src/files/sceneFile.js';
import { BakeStore } from '../src/sim/bake.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFile(new URL(p, ROOT), 'utf8');
const bytesOf = (d) => (typeof d === 'string' ? new TextEncoder().encode(d) : d instanceof Uint8Array ? d : new Uint8Array(d));
const fileOf = (name, data) => ({ name, text: async () => new TextDecoder().decode(bytesOf(data)), arrayBuffer: async () => bytesOf(data).slice().buffer });
const WAV = new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 65, 86, 69, 1, 2, 3, 250, 0, 128]);
const WAV_URL = bytesDataUrl(WAV, 'audio/wav');

/** A folder handle (File System Access) in memory: its files by path (sub-folders made as asked). */
function memFolder(name, files = new Map(), prefix = '') {
  return {
    name,
    files,
    async getDirectoryHandle(p) {
      return memFolder(p, files, `${prefix}${p}/`);
    },
    async getFileHandle(n, { create = false } = {}) {
      const path = prefix + n;
      if (!create && !files.has(path)) throw Object.assign(new Error('not found'), { name: 'NotFoundError' });
      return { getFile: async () => fileOf(n, files.get(path)), createWritable: async () => ({ write: async (d) => files.set(path, d), close: async () => {} }) };
    },
    async removeEntry(n) {
      files.delete(prefix + n);
    },
  };
}
const listOf = (folder, dirName) => [...folder.files].map(([path, data]) => ({ path: `${dirName}/${path}`, file: fileOf(path.split('/').pop(), data) }));

async function editorFiles() {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  globalThis.fetch = async (url) => {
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
      if (!this.files?.opening) this.files?.opened({});
    },
    newScene() {
      this.open({ name: 'New scene', world: { size: [30, 6, 30], h: 0.2, ground: 'soil' }, timeScale: 1, view: { camera: [12, 14, 22] }, objects: [] });
      this.setMode('edit');
    },
    toggleMenu() {},
    versionKey: () => 'test',
    state: () => JSON.stringify(scene),
    cinema: { play() {} },
  };
  ed.ctx = { get scene() { return scene; }, weather: () => scene.weather ?? {}, state: { voxelScale: 1, scenario: 'ricochet' }, files: { bakes: new BakeStore(), startWalk() {}, playMovie: () => false } };
  const F = new SceneFiles(ed);
  ed.files = F;
  return { F, ed, scene: () => scene, storage: mem };
}

/** An older project's folder: its clip's imported audio a data URL inside library.json. */
function oldProject() {
  const folder = memFolder('Old yard');
  const file = toSceneFile({ name: 'Old yard', world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [{ type: 'woodpile', params: {}, x: 2, z: 2 }] }, { id: 'yard', start: { as: 'edit' } });
  const lib = { format: 'fireSim.library', version: 1, clips: { clips: { c_bang: { id: 'c_bang', name: 'bang', length: 1, cues: [{ t: 0, file: 'bang.wav' }], audio: { 'bang.wav': WAV_URL } } } } };
  folder.files.set('project.json', JSON.stringify(toProjectFile({ id: 'old-yard', title: 'Old yard', start: { scene: 'yard.scene.json', as: 'edit' }, library: 'library.json' })));
  folder.files.set('yard.scene.json', sceneFileText(file));
  folder.files.set('library.json', JSON.stringify(lib));
  return folder;
}

/* ------------------------------------------------------------------ sounds as files */

test('a clip’s audio: a data URL to a sound file and back (the same bytes, the same sound once)', async () => {
  const d = dataUrlBytes(WAV_URL);
  assert.equal(d.mime, 'audio/wav');
  assert.deepEqual([...d.bytes], [...WAV]);
  assert.equal(dataUrlBytes('not a url'), null);
  assert.deepEqual([...dataUrlBytes('data:audio/wav,%52%49').bytes], [82, 73]);
  const lib = { clips: { clips: { c_a: { audio: { 'Bang!.wav': WAV_URL, again: WAV_URL } }, c_b: { audio: { 'bang.wav': bytesDataUrl(new Uint8Array([9]), 'audio/ogg') } } } } };
  const { library, files } = soundsToFiles(lib);
  assert.deepEqual(files.map(([p]) => p), [`${SOUNDS_DIR}Bang.wav`, `${SOUNDS_DIR}bang.ogg`]);
  assert.equal(library.clips.clips.c_a.audio.again, `${SOUNDS_DIR}Bang.wav`, 'the same sound once');
  assert.ok(lib.clips.clips.c_a.audio.again.startsWith('data:'), 'the library given is not changed');
  const back = await soundsFromFiles(library, async (p) => new Map(files).get(p) ?? null);
  assert.deepEqual(back, lib);
  // a sound file missing: the clip's entry dropped (silent), the rest read
  const lost = await soundsFromFiles({ clips: { clips: { c_x: { audio: { a: 'sounds/gone.wav' } } } } }, async () => null);
  assert.deepEqual(lost.clips.clips.c_x.audio, {});
});

test('an older project’s data-URL clip migrated on save: a sound file beside it, read back as the clip’s audio', async () => {
  const { F, storage } = await editorFiles();
  const folder = oldProject();
  await F.openProjectFiles(listOf(folder, 'Old yard'), { folder: 'Old yard', dir: folder });
  assert.equal(F.cur.project.id, 'old-yard');
  const kept = () => JSON.parse(storage.get([...storage.keys()].find((k) => storage.get(k).includes('c_bang'))));
  assert.equal(kept().clips.c_bang.audio['bang.wav'], WAV_URL, 'it opens: its clip plays from its data URL');
  // saved: the sound a file, the library naming it
  assert.equal(await F.save(), true);
  const wav = [...folder.files.keys()].find((k) => k.startsWith(SOUNDS_DIR));
  assert.equal(wav, `${SOUNDS_DIR}bang.wav`);
  assert.deepEqual([...bytesOf(folder.files.get(wav))], [...WAV]);
  const lib = readLibraryFile(folder.files.get('library.json'));
  assert.equal(lib.clips.clips.c_bang.audio['bang.wav'], wav);
  assert.ok(!folder.files.get('library.json').includes('data:audio'), 'no data URL in the library');
  assert.ok(!folder.files.get('yard.scene.json').includes('data:audio'), 'nor in the scene file');
  // opened again from its folder: the clip's audio read from the file
  storage.clear();
  await F.openProjectFiles(listOf(folder, 'Old yard'), { folder: 'Old yard', dir: folder });
  assert.equal(kept().clips.c_bang.audio['bang.wav'], WAV_URL);
});

/* ------------------------------------------------------------------ a project's scenes */

test('a project’s scenes as data: a free name, added, renamed, removed (the start follows), as a list’s choices', () => {
  const p = toProjectFile({ id: 'farm', title: 'Farm', start: { scene: 'yard.scene.json' }, scenes: ['yard.scene.json'], thumbnails: { 'yard.scene.json': 'thumbnail.png', 'gone.scene.json': 'x.png' } });
  assert.deepEqual(p.thumbnails, { 'yard.scene.json': 'thumbnail.png' }, 'the pictures of its scenes only');
  assert.equal(freeSceneName(p, 'Yard'), 'yard-2.scene.json');
  assert.equal(freeSceneName(p, 'The Barn!'), 'the-barn.scene.json');
  const two = addProjectScene(p, 'barn.scene.json');
  assert.deepEqual(two.scenes, ['yard.scene.json', 'barn.scene.json']);
  assert.deepEqual(p.scenes, ['yard.scene.json'], 'a new project, the old one as it was');
  const ren = renameProjectScene(two, 'yard.scene.json', 'court.scene.json');
  assert.deepEqual(ren.scenes, ['court.scene.json', 'barn.scene.json']);
  assert.equal(ren.start.scene, 'court.scene.json');
  assert.deepEqual(ren.thumbnails, { 'court.scene.json': 'thumbnail.png' });
  assert.throws(() => renameProjectScene(two, 'yard.scene.json', 'barn.scene.json'), /already/);
  const one = removeProjectScene(ren, 'court.scene.json');
  assert.deepEqual(one.scenes, ['barn.scene.json']);
  assert.equal(one.start.scene, 'barn.scene.json');
  assert.throws(() => removeProjectScene(one, 'barn.scene.json'), /one scene/);
  // a list's choices: the start first, keyed @<id>, beside the examples' keys
  assert.deepEqual(projectSceneChoices(addProjectScene(p, 'barn.scene.json'), { 'barn.scene.json': 'The barn' }), [['@yard', 'yard'], ['@barn', 'The barn']]);
  assert.equal(projectSceneOfKey(two, '@barn'), 'barn.scene.json');
  assert.equal(projectSceneOfKey(two, 'ricochet'), null);
  assert.deepEqual(withProjectScenes([['@a', 'A']], [['ricochet', 'R'], ['@a', 'dup']]), [['@a', 'A'], ['ricochet', 'R']]);
  assert.deepEqual(projectSceneChoices(null), []);
});

test('a second scene added to a project, switched to and back (edits kept), saved: both files, the start kept', async () => {
  const { F, ed, scene } = await editorFiles();
  await F.openExample('ricochet', { ask: false });
  const folder = memFolder('My range');
  assert.equal(await F.saveProject(folder, { fresh: true }), true);
  const first = F.cur.name;
  assert.ok(folder.files.has('thumbnail.svg'), 'no view to take a picture of: the plan drawn from the scene');
  assert.equal(readProjectFile(folder.files.get('project.json')).thumbnail, 'thumbnail.svg');
  // + Add scene…
  const barn = await F.addScene('The barn');
  assert.equal(barn, 'the-barn.scene.json');
  assert.equal(scene().name, 'The barn');
  assert.equal(ed.mode, 'edit');
  assert.deepEqual(F.cur.project.scenes, [first, barn]);
  assert.equal(F.isDirty(), true, 'a scene not saved yet');
  // the File menu's Scenes section lists both, the one open marked
  const m = document.createElement('div');
  const item = (label, fn) => Object.assign(document.createElement('button'), { textContent: label, onclick: fn });
  F.menu(m, item);
  const labels = m.querySelectorAll('button').map((b) => b.textContent);
  assert.ok(labels.some((l) => l.startsWith('○ ') && l.includes('(start)')), labels.join(' | '));
  assert.ok(labels.some((l) => l.startsWith('● The barn')));
  assert.ok(labels.includes('+ Add scene…') && labels.includes('⧉ Duplicate this scene') && labels.includes('Delete this scene'));
  // something put in the barn, then back to the first scene and to the barn again: its edit kept
  scene().objects.push({ type: 'woodpile', params: {}, x: 3, z: 4 });
  F.changed();
  await F.openProjectScene(first);
  assert.equal(scene().name, SCENARIOS.ricochet.name);
  await F.openProjectScene(barn);
  assert.equal(scene().name, 'The barn');
  assert.equal(scene().objects.length, 1, 'its change kept till Save');
  // saved (from the barn): both scene files written, the start still the first
  assert.equal(await F.save(), true);
  const p = readProjectFile(folder.files.get('project.json'));
  assert.deepEqual(p.scenes, [first, barn]);
  assert.equal(p.start.scene, first, 'the start kept');
  assert.equal(readSceneFile(folder.files.get(barn)).scene.objects.length, 1);
  assert.equal(readSceneFile(folder.files.get(barn)).id, 'the-barn');
  assert.equal(F.isDirty(), false);
  // opened again from its folder (its start), then its second scene
  await F.openProjectFiles(listOf(folder, 'My range'), { folder: 'My range', dir: folder });
  assert.equal(F.cur.name, first);
  await F.openProjectScene(barn);
  assert.equal(scene().name, 'The barn');
  // duplicated, renamed, deleted: on Save the files follow
  const copy = await F.duplicateScene();
  assert.equal(copy, 'the-barn-copy.scene.json');
  assert.equal(scene().name, 'The barn (copy)', 'WP-DUPLICATE: files/duplicate.js copyName');
  const shed = await F.renameScene(copy, 'Shed');
  assert.equal(shed, 'shed.scene.json');
  assert.equal(F.cur.name, shed);
  assert.equal(await F.deleteScene(barn), true);
  assert.equal(await F.save(), true);
  const q = readProjectFile(folder.files.get('project.json'));
  assert.deepEqual(q.scenes, [first, shed]);
  assert.ok(folder.files.has(shed) && !folder.files.has(barn) && !folder.files.has(copy), [...folder.files.keys()].join(', '));
  assert.equal(readSceneFile(folder.files.get(shed)).name, 'Shed');
});

test('the project’s picture: the editor’s view when it has one (each scene its own), the drawn plan otherwise', async () => {
  const { F } = await editorFiles();
  await F.openExample('ricochet', { ask: false });
  const PNG = new Uint8Array([137, 80, 78, 71]);
  F.viewPicture = async () => PNG;
  const folder = memFolder('Pictured');
  assert.equal(await F.saveProject(folder, { fresh: true }), true);
  assert.ok(!folder.files.has('thumbnail.svg'));
  assert.deepEqual([...bytesOf(folder.files.get('thumbnail.png'))], [...PNG]);
  const start = F.cur.name;
  await F.addScene('Second');
  assert.equal(await F.save(), true);
  const p = readProjectFile(folder.files.get('project.json'));
  assert.equal(p.thumbnail, 'thumbnail.png', 'the start scene’s picture is the project’s');
  assert.deepEqual(p.thumbnails, { [start]: 'thumbnail.png', 'second.scene.json': 'second.thumb.png' });
  assert.ok(folder.files.has('second.thumb.png'));
  // (in node there is no view: none taken)
  const { F: G } = await editorFiles();
  assert.equal(await G.viewPicture(), null);
});

/* ------------------------------------------------------------------ the menus' scene lists */

test('the game menu’s and the story’s scene lists: the open project’s scenes first, opened by their key', async () => {
  const { F, scene } = await editorFiles();
  const examples = [['ricochet', 'Ricochet'], ['suvTrack', 'SUV track']];
  // nothing of one's own open: the examples only
  assert.deepEqual(F.sceneChoices(examples), examples);
  await F.openExample('ricochet', { ask: false });
  assert.deepEqual(F.sceneChoices(examples), examples, 'an example of one scene: listed as the example it is');
  assert.equal(F.sceneKey(), null);
  const folder = memFolder('Farm');
  await F.saveProject(folder, { fresh: true });
  await F.addScene('Barn');
  const list = F.sceneChoices(examples);
  assert.deepEqual(list.map(([k]) => k).slice(0, 2), [`@${F.cur.project.start.scene.replace('.scene.json', '')}`, '@barn']);
  assert.ok(list[1][1].endsWith('› Barn'), list[1][1]);
  assert.deepEqual(list.slice(2), examples);
  assert.equal(F.sceneKey(), '@barn');
  // a key of the list opened: the project's scene; an example's key is not the project's
  assert.equal(F.openSceneKey('ricochet'), null);
  await F.openSceneKey(list[0][0]);
  assert.equal(scene().name, SCENARIOS.ricochet.name);
  // the game menu draws the host's list as it is now (a getter: main.js), the open scene marked
  const { GameMenu } = await import('../src/ui/gameMenu.js');
  const chosen = [];
  const host = {
    get scenes() {
      return F.sceneChoices(examples);
    },
    scene: () => F.sceneKey(),
    chooseScene: (k) => chosen.push(k),
  };
  // (its scene list alone: the fake DOM parses no innerHTML, the menu's frame)
  const gm = Object.assign(Object.create(GameMenu.prototype), { host });
  const body = document.createElement('div');
  gm.render_scenes(body);
  const btns = body.querySelectorAll('button');
  assert.deepEqual(btns.map((b) => b.textContent).slice(-2), examples.map(([, n]) => n));
  assert.ok(btns[0].className.includes(' on'), 'the scene open marked');
  btns[1].click();
  assert.deepEqual(chosen, ['@barn']);
  // main.js and the story editor take the list from the editor's files
  const main = await read('src/main.js');
  assert.match(main, /get scenes\(\) \{\s*return editor\.files\.sceneChoices\(/);
  assert.match(main, /editor\.files\.openSceneKey\(k\)/);
  const edSrc = await read('src/editor/editor.js');
  assert.match(edSrc, /ed\.files\.sceneChoices\(list\)/);
});
