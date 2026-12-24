/**
 * The editor's files (PLAN3 DH, EP): a scene as a file (editor/sceneFile.js) in a project, a folder
 * (editor/project.js), as a real engine's editor has it. In the Scene's picker (the top bar's
 * 🌍 Scene ▾), under File:
 *
 *   New scene              an empty piece of ground
 *   Open…  (Ctrl+O)        the Open dialog (editor/openDialog.js): the examples, each a project of
 *                          public/examples/scenes/ (their list: index.json), with their thumbnails, by the
 *                          showcase's categories, searched; or a project folder of one's own (the
 *                          browser's folder dialog: File System Access showDirectoryPicker, else a
 *                          folder input), or a .scene.json alone (and its .bake, chosen with it); or
 *                          one dropped on the page
 *   Save   (Ctrl+S)        into the project folder it came from (written in place: project.json, its
 *                          scene file, library.json, models.json, its bake), or the file; else as Save as
 *   Save as… (Ctrl+Shift+S) a new project folder (the browser's folder dialog where it has one: Chrome,
 *                          Edge), else the scene file downloaded (ui/saveFile.js): a project of one file
 *   Export scene file…     the scene file alone (its library inside): the save dialog, else a download
 *   Bake / Bake every place / Save bake as…
 *                          its start built ahead and kept (sim/bake.js): in this browser (opened
 *                          again, it starts from it), and as a .bake file beside the scene's
 *   Starts as ▸            how the file starts by default: played as a place (walking in it or
 *                          not), its movie played, opened to edit; and Play it as any of the three now
 *
 * Unsaved changes: a • after the scene's name in the bar; New and Open ask first (Save, Don't save,
 * Cancel). The library entries a scene uses (agents, groups, stories, clips and their sounds) go
 * into its file and come back into the editor's libraries when it is opened (sceneFile.js
 * pickLibrary / mergeLibrary).
 */
import { toSceneFile, readSceneFile, sceneFileText, sceneOfFile, sceneFileName, pickLibrary, mergeLibrary, startOf, hasMovie, START_MODES, SCENE_EXT } from './sceneFile.js';
import { bakeScene, bakePlaces, bakeKey, readBake, readBakeFile, bakeFile, isBake, BAKE_VERSION } from '../sim/bake.js';
import { liftPlaces } from '../models/composite.js';
import { ensureLibrary, saveLibrary, loadAnimSets, saveAnimSets } from '../ai/agents.js';
import { ensureGroups, saveGroups } from '../ai/groups.js';
import { loadStories, saveStories } from '../story/story.js';
import { loadCustom, saveCustom, installCustom } from '../ai/customAnims.js';
import { loadPartLibrary, savePartLibrary } from '../rig/rigParts.js';
import { readProjectFile, findExample, readExamplesIndex, projectOfFolder, projectFolderFiles, toProjectFile, readLibraryFile, modelsUsed, projectSlug, sceneIdOf, EXAMPLES_DIR, SCENES_DIR, exampleUrls, movedExampleUrl, PROJECT_FILE } from './project.js';
import { el } from '../ui/dom.js';
import { openDb } from '../ui/store.js';
import { fail, askConfirm, notify } from '../ui/dialogs.js';


const START_LABEL = { environment: 'Played as a place', movie: 'Its movie played', edit: 'Opened to edit' };
const FILE_TYPES = [{ description: 'Scene', accept: { 'application/json': [SCENE_EXT, '.json'] } }];
const BAKE_TYPES = [{ description: 'Scene bake', accept: { 'application/octet-stream': ['.bake'] } }];

/** The browser's own file dialogs (File System Access: Chrome, Edge), not inside a frame that may not. */
const canPick = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function' && typeof window.showOpenFilePicker === 'function';
/** The browser's own folder dialog (File System Access: Chrome, Edge). */
const canPickDir = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

/** A folder handle's files, walked: [{ path, file }] (path inside it; its subfolders' too, two deep). */
async function walkDir(dir, prefix = '', depth = 0, out = []) {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'file') out.push({ path: prefix + name, file: await h.getFile() });
    else if (depth < 2 && !name.startsWith('.')) await walkDir(h, `${prefix}${name}/`, depth + 1, out);
  }
  return out;
}
/** A file written into a folder handle (made if it is not there). */
async function writeInto(dir, name, data) {
  const h = await dir.getFileHandle(name, { create: true });
  const w = await h.createWritable();
  await w.write(data);
  await w.close();
}

/* ---------------------------------------------------------------- the bakes kept in this browser */
const DB = 'fire-bakes';
const KEEP = 6; // bakes kept (the oldest out first)
// (in this browser's IndexedDB, ui/store.js: in memory where it has none)
const bakes = () => openDb(DB, ['bakes']);
const bakesDo = (fn) => bakes().then(fn).catch(() => null);
/** A bake kept in this browser by its start place's key (sim/bake.js bakeKey): its container bytes, or null. */
export const keptBake = (key) => bakesDo((db) => db.get('bakes', key)).then((v) => (v?.bytes ? new Uint8Array(v.bytes) : null));
async function keepBake(key, bytes) {
  const all = (await bakesDo((db) => db.all('bakes'))) ?? [];
  const keys = (await bakesDo((db) => db.keys('bakes'))) ?? [];
  const old = keys.map((k, i) => [k, all[i]?.at ?? 0]).sort((a, b) => a[1] - b[1]);
  while (old.length >= KEEP) {
    const [k] = old.shift();
    await bakesDo((db) => db.del('bakes', k));
  }
  return bakesDo((db) => db.put('bakes', key, { bytes, at: Date.now() }));
}

/* ---------------------------------------------------------------- the editor's libraries */
function libraries() {
  return { agents: ensureLibrary(), groups: ensureGroups(), stories: loadStories(), clips: loadCustom(), partClips: loadPartLibrary(), animSets: loadAnimSets() };
}
function keepLibraries(file) {
  if (!file) return null;
  const M = mergeLibrary(libraries(), file);
  if (file.agents) saveLibrary(M.agents);
  if (file.groups) saveGroups(M.groups);
  if (file.stories) saveStories(M.stories);
  if (file.clips) (saveCustom(M.clips), installCustom(M.clips));
  if (file.partClips) savePartLibrary(M.partClips);
  if (file.animSets) saveAnimSets(M.animSets);
  return M.added;
}

/**
 * The files of the editor: what is open (its file, where it came from, how it starts, its bake),
 * whether it changed since, and the File menu's actions. ed: the editor (editor/editor.js); its
 * ctx: main.js's (the scene, load, the bakes, how a scene is played).
 */
export class SceneFiles {
  constructor(ed) {
    this.ed = ed;
    this.C = ed.ctx;
    this.cur = { name: null, handle: null, dir: null, project: null, files: null, id: null, example: false, start: { as: 'environment', walk: false } };
    this.dirty = false;
    this.bakeBytes = null; // (the open scene's bake: its container, uncompressed)
    this.examples = null; // (public/examples/scenes/index.json: { categories, projects }, once read)
    this.timings = []; // [{ what, ms, baked }] (a capture reads them: how long a scene took to open)
    this.installDrop();
  }

  /* ------------------------------------------------------------ state */
  /** The scene as its file (the weather as it is now). */
  fileOf(scene = this.C.scene) {
    const id = this.cur.example ? null : this.cur.id;
    const L = pickLibrary(scene, libraries(), { id: id ?? this.C.state?.scenario ?? null });
    const bake = this.bakeBytes ? readBake(this.bakeBytes).meta : null;
    return toSceneFile(scene, {
      weather: this.C.weather?.(),
      id: id ?? undefined,
      start: this.cur.start,
      library: L,
      bake: bake ? { file: this.bakeName(), version: bake.version, keys: bake.places.map((p) => p.key) } : undefined,
    });
  }
  /** The scene's text as it would be saved (without its library and bake: what tells whether it changed). */
  text(scene = this.C.scene) {
    return JSON.stringify(toSceneFile(scene, { weather: this.C.weather?.(), start: this.cur.start }).scene);
  }
  markSaved() {
    this.dirty = false;
    try {
      this.savedText = this.text();
    } catch {
      this.savedText = null;
    }
  }
  /** A scene opened another way (from the code, from this browser's store, a story's next scene): no file, nothing changed. */
  opened({ name = null, id = null, example = false } = {}) {
    this.cur = { name, handle: null, dir: null, project: null, files: null, id, example, start: { ...startOf({ scene: this.C.scene }) } };
    this.setBake(null);
    this.markSaved();
  }
  /** A change made (editor.js snapshot, undo, redo). */
  changed() {
    this.dirty = true;
  }
  /** Has it changed since it was opened or saved (its text compared, not only the flag)? */
  isDirty() {
    if (!this.dirty) return false;
    try {
      return this.text() !== this.savedText;
    } catch {
      return true;
    }
  }
  /** What the bar says before the scene's name (• unsaved). */
  mark() {
    return this.dirty ? '• ' : '';
  }

  /**
   * Before the scene is closed (New, Open): its changes saved, let go, or kept open. → Promise<boolean>
   * (true: go on). ask(text) → 'save' | 'discard' | 'cancel' (a dialog; a test gives its own).
   */
  async confirmLeave(ask = (t) => this.askSave(t)) {
    if (!this.isDirty()) return true;
    const a = await ask(`Save the changes to “${this.C.scene?.name ?? 'this scene'}”?`);
    if (a === 'cancel') return false;
    if (a === 'save') return this.save();
    return true;
  }
  askSave(text) {
    return new Promise((ok) => {
      const back = el('div', { class: 'fileDialogBack' });
      const done = (v) => (back.remove(), ok(v));
      const box = el(
        'div',
        { class: 'fileDialog', role: 'dialog', 'aria-modal': 'true' },
        el('p', {}, text),
        el('p', { class: 'small' }, "Your changes are lost if you don't save them."),
        el(
          'div',
          { class: 'row' },
          el('button', { class: 'primary', onclick: () => done('save') }, 'Save'),
          el('button', { onclick: () => done('discard') }, "Don't save"),
          el('button', { onclick: () => done('cancel') }, 'Cancel'),
        ),
      );
      back.append(box);
      back.addEventListener('keydown', (e) => e.key === 'Escape' && done('cancel'));
      document.body.append(back);
      box.querySelector('button')?.focus();
    });
  }

  /* ------------------------------------------------------------ the menu */
  /** The File section of the Scene's picker (editor.js toggleMenu). item(label, fn, cls, title). */
  menu(m, item) {
    const where = this.cur.project ? `${this.cur.project.title}${this.cur.example ? ' (example)' : ''}` : this.cur.name;
    m.append(el('h4', {}, `File${where ? ` · ${where}` : ''}${this.dirty ? ' •' : ''}`));
    m.append(
      item('New scene', () => this.newScene(), '', 'An empty piece of ground (asks to save this one first)'),
      item('Open…  Ctrl+O', () => this.openDialog(), '', `A project: an example (public/examples/scenes/), or a folder or a ${SCENE_EXT} of your own; or drop a file on the page`),
      item('Save  Ctrl+S', () => this.save(), '', this.cur.dir ? `Into its folder (${this.cur.dir.name})` : this.cur.handle ? `Into ${this.cur.name}` : 'Save as a project'),
      item('Save as…  Ctrl+Shift+S', () => this.saveAs(), '', canPickDir() ? 'A new project folder (the folder dialog: choose or make an empty folder)' : 'The scene file, downloaded (a project of one file)'),
      item('Export scene file…', () => this.saveSceneAs(), '', canPick() ? 'The scene file alone, its library inside (the save dialog)' : 'The scene file alone, its library inside (downloaded)'),
      item('Bake', () => this.bake('start'), '', 'Build its start ahead and keep it: opened again, it starts from it (rebuilt when the scene changes)'),
    );
    if (this.C.scene?.zones) m.append(item('Bake every place', () => this.bake('all'), '', `Every place of this world (${Object.keys(this.C.scene.zones).length}): slower to bake, larger`));
    if (this.bakeBytes) m.append(item('Save bake as…', () => this.saveBake(), '', 'The bake as a .bake file, beside the scene file'));
    const st = this.cur.start;
    m.append(el('h4', {}, 'Starts as'));
    for (const as of START_MODES) {
      const movie = as === 'movie' && !hasMovie(this.C.scene);
      m.append(
        el(
          'div',
          { class: 'row' },
          item(`${st.as === as ? '● ' : '○ '}${START_LABEL[as]}${as === 'environment' && st.as === as && st.walk ? ' (walking)' : ''}`, () => this.setStart(as), st.as === as ? 'on' : '', movie ? 'This scene has no movie yet (🎬 Movie)' : 'How the file starts when it is opened'),
          item('▶', () => this.play(as), 'play', `Play it ${START_LABEL[as].toLowerCase()} now`),
        ),
      );
    }
    m.append(item(`${st.walk ? '☑' : '☐'} Walking in it (as a place)`, () => this.setStart('environment', !st.walk), '', 'Played as a place: you start walking in it'));
  }

  /* ------------------------------------------------------------ actions */
  async newScene() {
    if (!(await this.confirmLeave())) return;
    this.ed.newScene();
    this.cur = { name: null, handle: null, dir: null, project: null, files: null, id: null, example: false, start: { as: 'edit', walk: false } };
    this.setBake(null);
    this.markSaved();
  }

  /** Open… : the Open dialog (editor/openDialog.js): an example, a project folder, a scene file. */
  async openDialog() {
    const { showOpenDialog } = await import('./openDialog.js');
    return showOpenDialog(this);
  }

  /** Open a scene file… : the browser's open dialog (a scene file, and its .bake with it), else a file input. */
  async open() {
    if (!(await this.confirmLeave())) return;
    if (canPick()) {
      try {
        const hs = await window.showOpenFilePicker({ multiple: true, types: [...FILE_TYPES, ...BAKE_TYPES], excludeAcceptAllOption: false });
        const files = await Promise.all(hs.map(async (h) => ({ file: await h.getFile(), handle: h })));
        return this.openFiles(files, true);
      } catch (e) {
        if (e?.name === 'AbortError') return;
        // (not allowed here, a frame: as a file input)
      }
    }
    const input = el('input', { type: 'file', accept: `${SCENE_EXT},.json,.bake,application/json`, multiple: true });
    input.onchange = () => this.openFiles([...input.files].map((file) => ({ file, handle: null })), true);
    input.click();
  }

  /** Open a project folder… : the browser's folder dialog (written back to on Save), else a folder input (read only: Save as). */
  async openFolder() {
    if (!(await this.confirmLeave())) return;
    if (canPickDir()) {
      try {
        const dir = await window.showDirectoryPicker({ id: 'fireSimProject', mode: 'readwrite' });
        return this.openProjectFiles(await walkDir(dir), { dir, folder: dir.name });
      } catch (e) {
        if (e?.name === 'AbortError') return;
        // (not allowed here, a frame: a folder input)
      }
    }
    const input = el('input', { type: 'file', multiple: true });
    input.webkitdirectory = true;
    input.setAttribute('webkitdirectory', '');
    input.onchange = () => {
      const list = [...input.files].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
      const folder = list[0]?.path.split('/')[0] ?? null;
      this.openProjectFiles(list, { folder });
    };
    input.click();
  }

  /**
   * A project's folder read (its files: [{ path, file }]) and opened: its start scene (or `scene`, a
   * file name in it), its library.json and models.json taken into the editor's libraries, its bake.
   * dir: the folder's handle (Save writes into it), or none.
   */
  async openProjectFiles(list, { dir = null, folder = null, scene = null, as = null, walk = false } = {}) {
    try {
      const P = await projectOfFolder(list, { folder });
      const name = scene && P.files.has(scene) ? scene : P.sceneName;
      const read = readSceneFile(await P.files.get(name).text());
      // its own library beside the scene (library.json): with the scene file's, the folder's first
      const lib = P.project.library && P.files.has(P.project.library) ? readLibraryFile(await P.files.get(P.project.library).text()) : null;
      if (lib) read.library = { ...(read.library ?? {}), ...lib };
      if (P.project.models && P.files.has(P.project.models)) await this.importModels(await P.files.get(P.project.models).text());
      const bf = P.project.bake && P.files.get(P.project.bake);
      const bake = bf ? await readBakeFile(new Uint8Array(await bf.arrayBuffer())).catch(() => null) : null;
      await this.openRead(read, { name, dir, project: P.project, files: P.files, bake, as, walk });
      return read;
    } catch (e) {
      fail(`Could not open the project${folder ? ` ${folder}` : ''}: ${e.message}`);
      return null;
    }
  }

  /** A project's models (models.json: models/modelLibrary.js's) kept in this browser's model library and made known to the world. */
  async importModels(text) {
    try {
      const { modelStore } = await import('./modelStore.js');
      const S = modelStore();
      const n = await S.importJson(text);
      await S.loadIntoRegistry();
      return n;
    } catch (e) {
      console.warn('project models', e);
      return 0;
    }
  }

  /**
   * Files chosen or dropped: the scene file among them opened, a .bake with it used; an agent's,
   * a group's, an object's or a story's file (.agent.json …) into its library (editor/libraryFileMenu.js).
   */
  async openFiles(list, asked = false) {
    const LF = this.ed.libraryFiles;
    if (LF) {
      const rest = [];
      for (const f of list) {
        if (/.bake$/i.test(f.file.name) || !(await LF.constructor.kindOfFile(f.file))) rest.push(f);
        else await LF.importText(await f.file.text());
      }
      if (!rest.length) return;
      list = rest;
    }
    const sceneF = list.find((f) => !/\.bake$/i.test(f.file.name) && f.file.name !== PROJECT_FILE);
    const bakeF = list.find((f) => /\.bake$/i.test(f.file.name));
    if (!sceneF) {
      // (a bake alone: for the scene open, if it is the one it was baked from)
      if (bakeF) return this.useBakeFile(bakeF.file);
      return;
    }
    if (!asked && !(await this.confirmLeave())) return;
    try {
      const read = readSceneFile(await sceneF.file.text());
      const bake = bakeF ? await readBakeFile(new Uint8Array(await bakeF.file.arrayBuffer())).catch(() => null) : null;
      await this.openRead(read, { name: sceneF.file.name, handle: sceneF.handle, bake });
    } catch (e) {
      fail(`Could not open ${sceneF.file.name}: ${e.message}`);
    }
  }

  async useBakeFile(file) {
    try {
      const b = await readBakeFile(new Uint8Array(await file.arrayBuffer()));
      const raw = b.raw;
      if (!this.C.files?.bakes) return;
      this.setBake(raw ?? null, b);
      this.toast(b.stale ? 'That bake is of another version of the engine: not used' : 'Bake read: the scene restarts from it where it fits');
      if (!b.stale) this.C.restart?.();
    } catch (e) {
      fail(`Not a bake: ${e.message}`);
    }
  }

  /* ------------------------------------------------------------ the examples (public/examples/scenes/) */
  /** The first of these addresses that has the file (a server's page for a missing one is not it): its response, else the last's. */
  async fetchFirst(urls, init = { cache: 'no-cache' }) {
    let r = null;
    for (const u of urls) {
      r = await fetch(u, init);
      if (r.ok && !/text\/html/.test(r.headers?.get?.('content-type') ?? '')) return r;
    }
    return r;
  }
  /** An example's file: in its folder under scenes/, else where it was before (public/examples/<id>/). */
  fetchExampleFile(id, file) {
    return this.fetchFirst(exampleUrls(id, file));
  }
  /** The examples' index (public/examples/scenes/index.json, else the old public/examples/index.json: { categories, projects }), read once. */
  async examplesIndex() {
    if (this.examples) return this.examples;
    try {
      const r = await this.fetchFirst([`${SCENES_DIR}index.json`, `${EXAMPLES_DIR}index.json`]);
      if (!r.ok) throw new Error(r.status);
      this.examples = readExamplesIndex(await r.json());
    } catch {
      this.examples = { categories: [], projects: [] };
    }
    return this.examples;
  }
  /** The example projects (the index's entries: { id, title, summary, category, thumbnail, start, … }). */
  async listExamples() {
    return (await this.examplesIndex()).projects;
  }
  /** An example by a project's or a scene's id (?project=, ?scene=, an old ?scenario= key): { project: its entry, scene: its file }. */
  async resolveExample(id) {
    return findExample(await this.examplesIndex(), id) ?? { project: { id, title: id }, scene: `${id}${SCENE_EXT}` };
  }
  /** An example's scene file read (by a project's or a scene's id; a variant's base is another example). */
  async fetchExample(id) {
    const x = await this.resolveExample(id);
    const r = await this.fetchExampleFile(x.project.id, x.scene);
    if (!r.ok) throw new Error(`no example "${id}" (${r.status})`);
    return readSceneFile(await r.text());
  }
  /** An example's project file (its project.json), or one made from its index entry. */
  async fetchExampleProject(x) {
    try {
      const r = await this.fetchExampleFile(x.project.id, PROJECT_FILE);
      if (r.ok) return readProjectFile(await r.text());
    } catch {}
    return toProjectFile({ id: x.project.id, title: x.project.title, description: x.project.summary, category: x.project.category, start: { scene: x.scene, ...(x.project.start ?? {}) }, scenes: [x.scene] });
  }

  /**
   * An example opened: a project of public/examples/scenes/ (by its id, or a scene's in it: ?scene=, ?project=,
   * an old key), its start scene (a variant's base from its own project). as: how it starts (its own by default).
   */
  async openExample(id, { as = null, ask = true, walk = false } = {}) {
    if (ask && !(await this.confirmLeave())) return null;
    const t0 = performance.now();
    const x = await this.resolveExample(id);
    const [read, project] = await Promise.all([this.fetchExample(id), this.fetchExampleProject(x)]);
    // (a bake made by scripts/scenes.mjs bake, served in its project's folder (a variant's: its base's): asked
    // for only when the index lists it, so a project without one leaves the console clean, FEAT-296)
    let bake = null;
    try {
      const bid = read.base ?? x.project.id;
      const listed = read.base ? (await this.resolveExample(bid)).project.bake : x.project.bake;
      const r = listed ? await this.fetchExampleFile(bid, listed) : null;
      if (!r) throw new Error('no bake listed');
      if (r.ok && /octet|bake/.test(r.headers.get('content-type') ?? 'octet')) bake = await readBakeFile(new Uint8Array(await r.arrayBuffer()));
    } catch {
      bake = null;
    }
    await this.openRead(read, { name: x.scene, example: true, id: sceneIdOf(x.scene), project, bake, as, walk, t0 });
    return read;
  }
  /** An example project opened (?project=<id>&scene=<a scene of it>): as openExample. */
  openProject(id, { scene = null, ...o } = {}) {
    return this.openExample(scene ?? id, o);
  }

  /** A scene file by its address (?scene=…/x.scene.json; an old example's address, …examples/<id>/…, read from scenes/ when it is not there): opened as an example is (not saved back to it). */
  async openUrl(url, { as = null, ask = true, walk = false } = {}) {
    if (ask && !(await this.confirmLeave())) return null;
    const t0 = performance.now();
    const moved = movedExampleUrl(url);
    // (an old address: where it is now first, so it does not 404 on the way, FEAT-296)
    const r = await this.fetchFirst(moved ? [moved, url] : [url]);
    if (!r.ok) throw new Error(`${r.status}`);
    const read = readSceneFile(await r.text());
    await this.openRead(read, { name: decodeURIComponent(url.split('/').pop()), example: true, id: read.id, as, walk, t0 });
    return read;
  }

  /** A variant's base: a scene file of the project's own folder, else an example's. */
  loadBase(files = this.cur.files) {
    return async (b) => {
      const f = files?.get?.(`${b}${SCENE_EXT}`);
      return f ? readSceneFile(await f.text()) : this.fetchExample(b);
    };
  }

  /** A scene file read, opened: its scene (a variant's base fetched), its library kept, its bake used, started as it says. */
  async openRead(read, { name, handle = null, dir = null, project = null, files = null, example = false, id = null, bake = null, as = null, walk = false, t0 = performance.now() } = {}) {
    const scene = liftPlaces(await sceneOfFile(read, this.loadBase(files)));
    if (scene.page) {
      // (a page of its own: the Rig, the drone camp)
      return this.ed.setMode(scene.page === 'camp.html' ? 'camp' : 'rig');
    }
    const added = keepLibraries(read.library);
    // its bake: chosen with it, served with it, or kept in this browser from an earlier bake
    let raw = bake?.raw ?? null;
    if (!raw) {
      const key = this.startKey(scene);
      raw = key ? await keptBake(key).catch(() => null) : null;
      if (raw && !isBake(raw)) raw = null;
    }
    this.setBake(raw, bake);
    const key = example ? read.base ?? id : null;
    this.cur = { name, handle, dir, project, files, id: read.id ?? id, example, start: { ...read.start } };
    const start = { ...read.start, ...(as && START_MODES.includes(as) ? { as } : {}), ...(walk ? { walk: true } : {}) };
    const tb = performance.now();
    this.opening = true; // (the editor's open: not a scene opened another way, editor.js open)
    try {
      await (this.C.openScene ? this.C.openScene(scene, key, scene.name) : this.ed.open(scene, key));
    } finally {
      this.opening = false;
    }
    const ms = Math.round(performance.now() - tb);
    this.timings.push({ what: name, ms, total: Math.round(performance.now() - t0), baked: this.C.files?.bakes?.stats.last?.hit ?? false });
    this.markSaved();
    await this.play(start.as, start);
    if (added && (added.agents || added.groups || added.stories)) this.toast(`Into the libraries: ${[added.agents && `${added.agents} agents`, added.groups && `${added.groups} groups`, added.stories && `${added.stories} stories`].filter(Boolean).join(', ')}`);
    return scene;
  }

  /** Save: into its project folder or its file (File System Access handles) when it has one, else Save as. → whether it was saved. */
  async save() {
    if (this.cur.dir && !this.cur.example) return this.saveProject(this.cur.dir);
    if (!this.cur.handle) return this.saveAs();
    try {
      await this.write(this.cur.handle, sceneFileText(this.fileOf()));
      this.markSaved();
      this.ed.versions?.keep?.(this.ed.versionKey(), this.ed.state(), { note: `saved to ${this.cur.name}` }).catch?.(() => {});
      this.toast(`Saved: ${this.cur.name}`);
      return true;
    } catch (e) {
      fail(`Could not save: ${e.message}`);
      return false;
    }
  }

  /** Save as: a new project folder (the folder dialog), else the scene file (the save dialog, else a download). → whether it was saved. */
  async saveAs() {
    if (canPickDir()) {
      try {
        const dir = await window.showDirectoryPicker({ id: 'fireSimProject', mode: 'readwrite' });
        return this.saveProject(dir, { fresh: true });
      } catch (e) {
        if (e?.name === 'AbortError') return false;
        // (not allowed here: the scene file)
      }
    }
    return this.saveSceneAs();
  }

  /**
   * The project written into a folder (its handle): project.json, its scene file, library.json,
   * models.json, its bake (editor/project.js projectFolderFiles). fresh: a new project (Save as: an
   * example's or a file's becomes one's own, named by the folder). → whether it was saved.
   */
  async saveProject(dir, { fresh = false } = {}) {
    try {
      const file = this.fileOf();
      const own = !fresh && this.cur.project && !this.cur.example;
      const sceneName = own && /\.scene\.json$/i.test(this.cur.name ?? '') ? this.cur.name : sceneFileName(file.name);
      const base = own
        ? this.cur.project
        : { id: projectSlug(dir.name ?? file.name), title: this.cur.project && !this.cur.example ? this.cur.project.title : file.name, description: file.description, category: this.cur.project?.category };
      const project = toProjectFile({ ...base, start: { scene: sceneName, as: this.cur.start.as, walk: this.cur.start.walk }, scenes: own ? base.scenes : [sceneName] });
      const models = await this.modelsOf(file.scene);
      const bake = this.bakeBytes ? { name: this.bakeName(sceneName), bytes: await bakeFile(this.bakeBytes) } : null;
      const out = projectFolderFiles({ project, scene: { name: sceneName, file }, sceneText: sceneFileText(file), models, bake });
      for (const [name, data] of out) await writeInto(dir, name, data);
      const saved = readProjectFile(out[0][1]);
      this.cur = { ...this.cur, name: sceneName, handle: null, dir, project: saved, files: null, example: false };
      this.markSaved();
      this.ed.versions?.keep?.(this.ed.versionKey(), this.ed.state(), { note: `saved to ${dir.name ?? 'its folder'}` }).catch?.(() => {});
      this.toast(`Saved: ${dir.name ? `${dir.name}/` : ''}${sceneName} (${out.length} files)`);
      return true;
    } catch (e) {
      fail(`Could not save the project: ${e.message}`);
      return false;
    }
  }

  /** The model library's entries the scene places, as a model library file (their files inside), or null. */
  async modelsOf(scene) {
    try {
      const { modelStore } = await import('./modelStore.js');
      const { libraryToJson } = await import('../models/modelLibrary.js');
      const S = modelStore();
      const used = modelsUsed(scene, await S.list());
      if (!used.length) return null;
      const files = new Map();
      for (const e of used) for (const f of await S.files(e.id)) files.set(`${e.id}/${f.name}`, f.data);
      return libraryToJson(used, files);
    } catch {
      return null;
    }
  }

  /** Export scene file: the scene file alone, its library inside (the save dialog, else a download). → whether it was saved. */
  async saveSceneAs() {
    const file = this.fileOf();
    const text = sceneFileText(file);
    const suggested = this.cur.example || !this.cur.name ? sceneFileName(file.name) : this.cur.name;
    if (canPick()) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: suggested, types: FILE_TYPES });
        await this.write(h, text);
        this.cur = { ...this.cur, name: h.name, handle: h, dir: null, project: null, files: null, example: false };
        this.markSaved();
        this.toast(`Saved: ${h.name}`);
        return true;
      } catch (e) {
        if (e?.name === 'AbortError') return false;
        // (not allowed here: downloaded)
      }
    }
    const { saveFile } = await import('../ui/saveFile.js');
    const r = await saveFile(new Blob([text], { type: 'application/json' }), suggested).catch((e) => (fail(e.message), 'failed'));
    if (r === 'declined' || r === 'failed') return false;
    this.cur = { ...this.cur, name: suggested, handle: null, dir: null, project: null, files: null, example: false };
    this.markSaved();
    return true;
  }

  async write(handle, data) {
    const w = await handle.createWritable();
    await w.write(data);
    await w.close();
  }

  /** The start place's bake key (as main.js loads it), or null. */
  startKey(scene) {
    try {
      return bakeKey(bakePlaces(scene, { voxelScale: this.C.state?.voxelScale ?? 1 })[0].desc);
    } catch {
      return null;
    }
  }

  /** The bake of the scene open: its container (or none), given to main.js's store. */
  setBake(raw, read = null) {
    this.bakeBytes = raw ?? null;
    const store = this.C.files?.bakes;
    if (!store) return;
    store.set(raw ? read ?? readBake(raw) : null);
  }

  /** Bake: its start place (or every place) built now and kept: in this browser, and for Save bake as. */
  async bake(places = 'start') {
    const C = this.C;
    const file = this.fileOf();
    const n = places === 'all' ? Object.keys(file.scene.zones ?? {}).length : 1;
    if (n > 12 && !(await askConfirm(`Bake all ${n} places of this world? It takes a while and makes a large bake.`, { ok: 'Bake all' }))) return null;
    this.ed.setHint?.(`Baking ${n > 1 ? `${n} places` : 'the start'}…`);
    await new Promise((r) => setTimeout(r, 30)); // (the hint drawn first)
    const t0 = performance.now();
    let raw;
    try {
      raw = bakeScene(file.scene, { places, voxelScale: C.state?.voxelScale ?? 1, id: file.id ?? file.name });
    } catch (e) {
      this.ed.setHint?.(null);
      fail(`Could not bake: ${e.message}`);
      return null;
    }
    const ms = Math.round(performance.now() - t0);
    this.ed.setHint?.(null);
    const b = readBake(raw);
    this.setBake(raw, b);
    const key = this.startKey(file.scene);
    if (key) await keepBake(key, raw).catch(() => {});
    this.toast(`Baked in ${(ms / 1000).toFixed(1)} s (${(raw.length / 1e6).toFixed(0)} MB): opened again, it starts from it`);
    return { ms, bytes: raw.length, places: b.meta.places.length };
  }

  bakeName(scene = null) {
    const n = scene ?? (this.cur.name && !this.cur.example ? this.cur.name : sceneFileName(this.C.scene?.name));
    return n.replace(/(\.scene)?\.json$/i, '') + '.bake';
  }

  async saveBake() {
    if (!this.bakeBytes) return;
    const gz = await bakeFile(this.bakeBytes);
    if (canPick()) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: this.bakeName(), types: BAKE_TYPES });
        return this.write(h, gz);
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    const { saveFile } = await import('../ui/saveFile.js');
    await saveFile(new Blob([gz], { type: 'application/octet-stream' }), this.bakeName()).catch((e) => fail(e.message));
  }

  /** How the file starts (kept in it: a change to save). walk: walking in it (as a place). */
  setStart(as, walk = as === 'environment' ? this.cur.start.walk : false) {
    if (!START_MODES.includes(as)) return;
    if (as === this.cur.start.as && walk === this.cur.start.walk) return;
    this.cur.start = { ...this.cur.start, as, walk: !!walk };
    this.changed();
  }

  /**
   * Play the scene as: 'environment' (Play: the place runs; walking in it if walk), 'movie' (its
   * film: the intro's, the office's, or the place's movie of camera clips, cinema/director.js),
   * 'edit' (Edit world).
   */
  async play(as, { walk = false } = {}) {
    const ed = this.ed, C = this.C;
    if (as === 'edit') return ed.setMode('edit');
    if (ed.mode !== 'play') ed.setMode('play');
    if (as === 'movie') {
      if (!hasMovie(C.scene)) return this.toast('This scene has no movie yet: make one in 🎬 Movie');
      if (C.files?.playMovie?.()) return;
      return ed.cinema?.play?.(false);
    }
    if (walk) C.files?.startWalk?.();
  }

  /* ------------------------------------------------------------ keys, drop */
  /** Ctrl+S, Ctrl+Shift+S, Ctrl+O (editor.js key, in every mode of the scene). → handled. */
  key(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    if (e.code === 'KeyS') {
      e.preventDefault();
      e.shiftKey ? this.saveAs() : this.save();
      return true;
    }
    if (e.code === 'KeyO' && !e.shiftKey) {
      e.preventDefault();
      this.openDialog();
      return true;
    }
    return false;
  }

  installDrop() {
    if (typeof window === 'undefined') return;
    const isFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    window.addEventListener('dragover', (e) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      document.body.classList.add('fileDrop');
    });
    window.addEventListener('dragleave', (e) => {
      if (e.target === document.documentElement || !e.relatedTarget) document.body.classList.remove('fileDrop');
    });
    window.addEventListener('drop', (e) => {
      document.body.classList.remove('fileDrop');
      const files = [...(e.dataTransfer?.files ?? [])].filter((f) => /\.(json|bake)$/i.test(f.name));
      if (!files.length) return;
      e.preventDefault();
      this.openFiles(files.map((file) => ({ file, handle: null })));
    });
  }

  toast(t) {
    notify(t);
  }
}

export { BAKE_VERSION };
