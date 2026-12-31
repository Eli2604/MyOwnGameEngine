/**
 * The editor's files (PLAN3 DH, EP): a scene as a file (files/sceneFile.js) in a project, a folder
 * (files/project.js), as a real engine's editor has it. In the Scene's picker (the top bar's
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
 *   ⧉ Duplicate…  (Ctrl+D in Edit world with nothing selected; with a selection Ctrl+D duplicates it, as before)
 *                          (WP-DUPLICATE, files/duplicate.js) the scene as it is now copied: as a new project (in
 *                          this browser, unsaved: Save asks for its folder), as a new scene of its project, or as a
 *                          variant of it (a scene file naming it as its base); one undo step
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
import { toSceneFile, variantFile, variantOf, readSceneFile, sceneFileText, baseSceneOf, resolveVariant, placeBaseOf, sceneFileName, pickLibrary, mergeLibrary, startOf, hasMovie, START_MODES, SCENE_EXT } from '../files/sceneFile.js';
import { bakeSceneFile, bakePlaces, bakeKey, readBake, readBakeFile, bakeFile, isBake, BAKE_VERSION } from '../sim/bake.js';
import { liftPlaces } from '../models/composite.js';
import { ensureLibrary, saveLibrary, loadAnimSets, saveAnimSets } from '../ai/agents.js';
import { ensureGroups, saveGroups } from '../ai/groups.js';
import { loadStories, saveStories } from '../story/story.js';
import { loadCustom, saveCustom, installCustom } from '../ai/customAnims.js';
import { loadPartLibrary, savePartLibrary } from '../rig/rigParts.js';
import { readProjectFile, findExample, readExamplesIndex, projectOfFolder, projectFolderFiles, toProjectFile, readLibraryFile, modelsUsed, projectSlug, sceneIdOf, EXAMPLES_DIR, SCENES_DIR, exampleUrls, movedExampleUrl, PROJECT_FILE } from '../files/project.js';
import { freeSceneName, addProjectScene, renameProjectScene, removeProjectScene, projectSceneChoices, projectSceneOfKey, withProjectScenes, soundsToFiles, soundsFromFiles, sceneThumbnail, PROJECT_SCENE } from '../files/project.js';
import { el } from '../ui/dom.js';
import { openDb } from '../ui/store.js';
import { DUPLICATE, DUPLICATE_LABEL, DUPLICATE_KEY, copyName } from '../files/duplicate.js';
import { fail, askConfirm, askText, notify } from '../ui/dialogs.js';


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
  // (a path inside it, sounds/x.ogg: its folders made, FEAT-9)
  const parts = String(name).split('/');
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
  name = parts.at(-1);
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
/** A bake kept in this browser by its start place's key (sim/bake.js bakeKey): its file's bytes (each place packed; an older one unpacked), or null. */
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
  /**
   * The scene as its file (the weather as it is now). A variant (its base and its at, or a world on another, FEAT-493)
   * as a variant: only its differences from its base (sceneFile.js variantOf); whole: the scene whole all the same
   * (a copy made of it, a bake).
   */
  fileOf(scene = this.C.scene, { whole = false } = {}) {
    const id = this.cur.example ? null : this.cur.id;
    const L = pickLibrary(scene, libraries(), { id: id ?? this.C.state?.scenario ?? null });
    const bake = this.bakeBytes ? readBake(this.bakeBytes).meta : null;
    const file = toSceneFile(scene, {
      weather: this.C.weather?.(),
      id: id ?? undefined,
      start: this.cur.start,
      library: L,
      bake: bake ? { file: this.bakeName(), version: bake.version, keys: bake.places.map((p) => p.key) } : undefined,
    });
    if (whole || !this.cur.base || !this.cur.baseScene) return file;
    return variantOf(file, this.cur.base, this.cur.baseScene, this.cur.at && Object.keys(this.cur.at).length ? this.cur.at : null);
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
    // (a project's other scenes changed, added, renamed or deleted and not saved yet, FEAT-9)
    if (this.cur.pending?.size || this.cur.removed?.size) return true;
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
      item(`${DUPLICATE_LABEL}…  ${DUPLICATE_KEY}`, () => this.duplicate(), '', `A copy of this scene to start a variant from: ${this.duplicateChoices().map((c) => c.label.toLowerCase()).join(', ')}`),
      item('Bake', () => this.bake('start'), '', 'Build its start ahead and keep it: opened again, it starts from it (rebuilt when the scene changes)'),
    );
    if (this.C.scene?.zones) m.append(item('Bake every place', () => this.bake('all'), '', `Every place of this world (${Object.keys(this.C.scene.zones).length}): slower to bake, larger`));
    if (this.bakeBytes) m.append(item('Save bake as…', () => this.saveBake(), '', 'The bake as a .bake file, beside the scene file'));
    if (this.cur.project) this.scenesMenu(m, item);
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
      // (its clips' sounds: files beside it, sounds/…, back to what the clips play from; an older project's data URLs as they are, FEAT-9)
      if (read.library) read.library = await soundsFromFiles(read.library, async (p) => (P.files.has(p) ? P.files.get(p).arrayBuffer() : null));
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

  /** A project's models (models.json: objects/modelLibrary.js's) kept in this browser's model library and made known to the world. */
  async importModels(text) {
    try {
      const { modelStore } = await import('../objects/modelStore.js');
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
   * adjust(scene): the link's own settings put in its scene before it is built (main.js: world/sceneQuery.js, its &zone=,
   * &place=, &cam=, &look=, &time=; WP-PICFIX); still: not walking at the start (a place or a camera asked for).
   */
  async openExample(id, { as = null, ask = true, walk = false, adjust = null, still = false } = {}) {
    if (ask && !(await this.confirmLeave())) return null;
    const t0 = performance.now();
    const x = await this.resolveExample(id);
    const [read, project] = await Promise.all([this.fetchExample(id), this.fetchExampleProject(x)]);
    // (a bake made by scripts/scenes.mjs bake, served in its project's folder (a variant's: its base's): asked
    // for only when the index lists it, so a project without one leaves the console clean, FEAT-296)
    let bake = null;
    try {
      // (a world on another, FEAT-493: its own bake; a place variant's its base's)
      const pb = placeBaseOf(read);
      const bid = pb ?? x.project.id;
      const listed = pb ? (await this.resolveExample(bid)).project.bake : x.project.bake;
      const r = listed ? await this.fetchExampleFile(bid, listed) : null;
      if (!r) throw new Error('no bake listed');
      if (r.ok && /octet|bake/.test(r.headers.get('content-type') ?? 'octet')) bake = await readBakeFile(new Uint8Array(await r.arrayBuffer()));
    } catch {
      bake = null;
    }
    await this.openRead(read, { name: x.scene, example: true, id: sceneIdOf(x.scene), project, bake, as, walk, adjust, still, t0 });
    return read;
  }
  /** An example project opened (?project=<id>&scene=<a scene of it>): as openExample. */
  openProject(id, { scene = null, ...o } = {}) {
    return this.openExample(scene ?? id, o);
  }

  /** A scene file by its address (?scene=…/x.scene.json; an old example's address, …examples/<id>/…, read from scenes/ when it is not there): opened as an example is (not saved back to it). */
  async openUrl(url, { as = null, ask = true, walk = false, adjust = null, still = false } = {}) {
    if (ask && !(await this.confirmLeave())) return null;
    const t0 = performance.now();
    const moved = movedExampleUrl(url);
    // (an old address: where it is now first, so it does not 404 on the way, FEAT-296)
    const r = await this.fetchFirst(moved ? [moved, url] : [url]);
    if (!r.ok) throw new Error(`${r.status}`);
    const read = readSceneFile(await r.text());
    await this.openRead(read, { name: decodeURIComponent(url.split('/').pop()), example: true, id: read.id, as, walk, adjust, still, t0 });
    return read;
  }

  /** A variant's base: a scene file of the project's own folder, else an example's. */
  loadBase(files = this.cur.files) {
    return async (b) => {
      const f = files?.get?.(`${b}${SCENE_EXT}`);
      return f ? readSceneFile(await f.text()) : this.fetchExample(b);
    };
  }

  /**
   * A scene file read, opened: its scene (a variant's base fetched), its library kept, its bake used, started as it says.
   * adjust(scene): set up as its link asks before it is built (its start place, camera, weather, clock: WP-PICFIX); still:
   * started standing, not walking.
   */
  async openRead(read, { name, handle = null, dir = null, project = null, files = null, example = false, id = null, bake = null, as = null, walk = false, adjust = null, still = false, t0 = performance.now() } = {}) {
    // (a variant: its base's scene kept, its save writes only its differences from it: fileOf)
    const baseScene = read.base ? await baseSceneOf(read, this.loadBase(files)) : null;
    const scene = liftPlaces(read.base ? resolveVariant(baseScene, read) : JSON.parse(JSON.stringify(read.scene)));
    if (adjust) adjust(scene);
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
      // (its places packed: the start place unpacked, the rest as the page comes near them, ENG-20)
      bake = raw ? await readBakeFile(raw, { want: [key] }).catch(() => null) : null;
      if (!bake) raw = null;
    }
    this.setBake(raw, bake);
    const key = example ? placeBaseOf(read) ?? id : null;
    // (a project's scene switched to keeps the project's unsaved scenes and their titles, FEAT-9)
    const keep = project && this.cur.project === project ? { pending: this.cur.pending, removed: this.cur.removed, titles: this.cur.titles } : {};
    this.cur = { name, handle, dir, project, files, id: read.id ?? id, example, base: read.base ?? null, baseScene, at: read.at ?? null, start: { ...read.start }, pending: keep.pending ?? new Map(), removed: keep.removed ?? new Set(), titles: { ...(keep.titles ?? {}), ...(name && read.name ? { [name]: read.name } : {}) } };
    const start = { ...read.start, ...(as && START_MODES.includes(as) ? { as } : {}), ...(walk ? { walk: true } : still ? { walk: false } : {}) };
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
   * models.json, its bake (files/project.js projectFolderFiles). fresh: a new project (Save as: an
   * example's or a file's becomes one's own, named by the folder). → whether it was saved.
   */
  async saveProject(dir, { fresh = false } = {}) {
    try {
      const file = this.fileOf();
      const P0 = this.cur.project;
      const own = !fresh && P0 && !this.cur.example;
      // (its scenes kept: a project of its own, or an example with scenes added to it; else a project of this one scene, FEAT-9)
      const keepScenes = !!P0 && (own || (!this.cur.example && P0.scenes?.length > 1) || this.cur.pending?.size > 0);
      const sceneName = (own || keepScenes) && /\.scene\.json$/i.test(this.cur.name ?? '') ? this.cur.name : sceneFileName(file.name);
      const base = own
        ? P0
        : { id: projectSlug(dir.name ?? file.name), title: P0 && !this.cur.example ? P0.title : file.name, description: file.description, category: P0?.category };
      const scenes = keepScenes ? (P0.scenes ?? []).filter((s) => !this.cur.removed?.has(s)) : [sceneName];
      if (!scenes.includes(sceneName)) scenes.push(sceneName);
      const startScene = keepScenes && scenes.includes(P0.start?.scene) ? P0.start.scene : sceneName;
      const start = startScene === sceneName ? { scene: sceneName, as: this.cur.start.as, walk: this.cur.start.walk } : { ...P0.start };
      const project = toProjectFile({ ...base, scenes, start });
      // a clip's imported audio: sound files beside it (sounds/…), not data URLs in the library (an older project's migrated here)
      const shared = {};
      const sounds = [];
      const cut = (lib) => {
        const r = soundsToFiles(lib, shared);
        sounds.push(...r.files);
        return r.library;
      };
      if (file.library) file.library = cut(file.library);
      // its other scenes: those changed or added since (and, into a new folder, every one of them)
      const others = [];
      for (const s of scenes) {
        if (s === sceneName) continue;
        let text = this.cur.pending?.get(s) ?? null;
        if (text == null && !own) text = await this.ownText(s);
        if (text == null) continue;
        const d = JSON.parse(text);
        if (d.library) d.library = cut(await soundsFromFiles(d.library, (p) => this.ownBytes(p)));
        others.push([s, sceneFileText(d)]);
      }
      const models = await this.modelsOf(file.scene ?? this.fileOf(undefined, { whole: true }).scene);
      const bake = this.bakeBytes ? { name: this.bakeName(sceneName), bytes: await bakeFile(this.bakeBytes) } : null;
      // its picture: the editor's view as it is (a rendered picture), else the plan drawn from the scene when it has none
      const pic = await this.viewPicture().catch(() => null);
      const thumbnail = pic
        ? { name: startScene === sceneName ? 'thumbnail.png' : `${sceneIdOf(sceneName)}.thumb.png`, data: pic }
        : !project.thumbnail
        ? { name: 'thumbnail.svg', data: sceneThumbnail(this.C.scene) }
        : null;
      const out = projectFolderFiles({ project, scene: { name: sceneName, file }, sceneText: sceneFileText(file), models, bake, thumbnail, sounds, others, keepStart: true });
      for (const [name, data] of out) await writeInto(dir, name, data);
      // (the scenes deleted or renamed away: their files gone from its folder)
      if (own && dir.removeEntry) for (const r of this.cur.removed ?? []) if (!scenes.includes(r)) await dir.removeEntry(r).catch(() => {});
      const saved = readProjectFile(out[0][1]);
      this.cur = { ...this.cur, name: sceneName, handle: null, dir, project: saved, files: null, example: false, pending: new Map(), removed: new Set() };
      this.markSaved();
      this.ed.versions?.keep?.(this.ed.versionKey(), this.ed.state(), { note: `saved to ${dir.name ?? 'its folder'}` }).catch?.(() => {});
      this.toast(`Saved: ${dir.name ? `${dir.name}/` : ''}${sceneName} (${out.length} files)`);
      return true;
    } catch (e) {
      fail(`Could not save the project: ${e.message}`);
      return false;
    }
  }

  /* ------------------------------------------------------------ a project's scenes (FEAT-9) */
  /**
   * A file of the open project (a path inside its folder): an unsaved scene's text kept here, the folder
   * read (its files, or its handle walked), else an example's served file. → { text(), arrayBuffer() } or null.
   */
  async ownFile(path) {
    const pend = this.cur.pending?.get(path);
    if (pend != null) return { text: async () => pend, arrayBuffer: async () => new TextEncoder().encode(pend).buffer };
    const f = this.cur.files?.get?.(path);
    if (f) return f;
    if (this.cur.dir) {
      try {
        let d = this.cur.dir;
        const parts = path.split('/');
        for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
        const h = await d.getFileHandle(parts.at(-1));
        if (h.getFile) return await h.getFile();
      } catch {
        // (not in its folder)
      }
    }
    if (this.cur.example && this.cur.project?.id) {
      const r = await this.fetchExampleFile(this.cur.project.id, path).catch(() => null);
      if (r?.ok) return r;
    }
    return null;
  }
  async ownText(path) {
    const f = await this.ownFile(path);
    return f ? f.text() : null;
  }
  async ownBytes(path) {
    const f = await this.ownFile(path);
    return f ? new Uint8Array(await f.arrayBuffer()) : null;
  }

  /**
   * The editor's view as a picture for the project (its thumbnail, FEAT-9): the world's canvas, cropped to
   * 320 × 200, as PNG bytes; null where there is no view to take (node, the Rig's stage up, no 2D canvas).
   */
  async viewPicture({ w = 320, h = 200 } = {}) {
    const cv = this.C.view?.renderer?.domElement;
    if (!cv?.width || !cv?.height || typeof document === 'undefined' || this.ed.mode === 'rig') return null;
    // (after the next frame is drawn: its drawing buffer is still there in the same task)
    await new Promise((r) => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => r()) : r()));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext?.('2d');
    if (!g?.drawImage || !c.toBlob) return null;
    const k = Math.max(w / cv.width, h / cv.height), sw = w / k, sh = h / k;
    g.drawImage(cv, (cv.width - sw) / 2, (cv.height - sh) / 2, sw, sh, 0, 0, w, h);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }

  /** The Scenes section of the File menu: the project's scenes (open one), add, duplicate, rename, delete. */
  scenesMenu(m, item) {
    const P = this.cur.project;
    m.append(el('h4', {}, `Scenes · ${P.title}`));
    for (const s of P.scenes) {
      const on = s === this.cur.name;
      const title = this.cur.titles?.[s] ?? sceneIdOf(s);
      const mark = `${this.cur.pending?.has(s) ? ' •' : ''}${P.start?.scene === s ? ' (start)' : ''}`;
      m.append(item(`${on ? '● ' : '○ '}${title}${mark}`, () => !on && this.openProjectScene(s), on ? 'on' : '', on ? 'The scene open' : `Open ${s} (this one's changes kept till Save)`));
    }
    m.append(
      item('+ Add scene…', async () => this.addScene(await askText('The new scene’s name:', 'New scene')), '', 'An empty piece of ground, a new scene file of this project (written on Save)'),
      item(`${DUPLICATE_LABEL} this scene`, () => this.duplicate('scene'), '', DUPLICATE.scene.scene.title),
      item('Rename this scene…', async () => this.renameScene(this.cur.name, await askText('Rename the scene to:', this.C.scene?.name ?? sceneIdOf(this.cur.name))), '', 'Its name and its file’s'),
    );
    if (P.scenes.length > 1) m.append(item('Delete this scene', async () => (await askConfirm(`Delete “${this.C.scene?.name ?? this.cur.name}” from the project? (its file goes on Save)`)) && this.deleteScene(this.cur.name), '', 'Out of the project (its file deleted on Save)'));
  }

  /** The scene open, as its file's text, kept with the project till Save (switching scenes does not lose it). */
  stash() {
    if (!this.cur.project || !this.cur.name) return;
    if (this.isDirtyScene()) this.cur.pending.set(this.cur.name, sceneFileText(this.fileOf()));
  }
  /** The scene open changed since opened or saved (its own text, not the project's other scenes). */
  isDirtyScene() {
    if (!this.dirty) return false;
    try {
      return this.text() !== this.savedText;
    } catch {
      return true;
    }
  }

  /** One of the project's scenes opened (by its file name): the one open kept with the project first. → the scene, or null. */
  async openProjectScene(name, { as = 'edit' } = {}) {
    const P = this.cur.project;
    if (!P?.scenes.includes(name)) return null;
    this.stash();
    try {
      const text = await this.ownText(name);
      if (text == null) throw new Error('its file is not in the project');
      const read = readSceneFile(text);
      if (read.library) read.library = await soundsFromFiles(read.library, (p) => this.ownBytes(p));
      const pending = this.cur.pending.has(name);
      await this.openRead(read, { name, dir: this.cur.dir, project: P, files: this.cur.files, example: this.cur.example, id: sceneIdOf(name), as });
      if (pending) this.dirty = true;
      return this.C.scene;
    } catch (e) {
      fail(`Could not open ${name}: ${e.message}`);
      return null;
    }
  }

  /** A new scene put in the project (an empty piece of ground, named title) and opened. → its file name, or null. */
  async addScene(title) {
    if (!this.cur.project || !title) return null;
    this.stash();
    const name = freeSceneName(this.cur.project, title);
    this.opening = true;
    try {
      this.ed.newScene();
    } finally {
      this.opening = false;
    }
    if (this.C.scene) this.C.scene.name = String(title);
    const project = addProjectScene(this.cur.project, name);
    const text = sceneFileText(toSceneFile(this.C.scene, { weather: this.C.weather?.(), id: sceneIdOf(name), start: { as: 'edit' } }));
    this.cur = { ...this.cur, project, name, handle: null, id: sceneIdOf(name), start: { as: 'edit', walk: false }, titles: { ...this.cur.titles, [name]: String(title) } };
    this.cur.pending.set(name, text);
    this.setBake(null);
    this.markSaved();
    return name;
  }

  /* ------------------------------------------------------------ ⧉ Duplicate (WP-DUPLICATE) */
  /** The scene's titles taken (its project's), for a copy's name. */
  takenTitles() {
    return [...(this.cur.project?.scenes ?? []).map((s) => this.cur.titles?.[s] ?? sceneIdOf(s)), this.C.scene?.name].filter(Boolean);
  }
  /**
   * The ways the scene open can be duplicated (files/rules/duplicate.json scene): as a new project (always), as a new
   * scene of its project (it has one), as a variant of it (a scene of a project, kept in its files or an example's:
   * a variant names its base by id). → [{ how, label, title }].
   */
  duplicateChoices() {
    const R = DUPLICATE.scene;
    const out = [{ how: 'project', ...R.project }];
    if (this.cur.project) out.push({ how: 'scene', ...R.scene });
    const name = this.cur.name;
    const kept = !!name && !this.cur.pending?.has(name) && (this.cur.example || !!this.cur.files?.get?.(name));
    if (this.cur.project && (kept || this.cur.base)) out.push({ how: 'variant', ...R.variant });
    return out;
  }
  /**
   * ⧉ Duplicate the scene (Ctrl+D, the picker's ⧉ Duplicate…): how 'project' | 'scene' | 'variant' (none: asked when
   * there is a choice). The copy opened, "<name> (copy)"; one step of the undo (its Ctrl+Z: the copy taken back, the
   * original opened again). → the copy's file name, or null.
   */
  async duplicate(how = null, { title = null, ask = (c) => this.askDuplicate(c) } = {}) {
    const choices = this.duplicateChoices();
    if (!how) how = choices.length === 1 ? choices[0].how : await ask(choices);
    if (!how || !choices.some((c) => c.how === how)) return null;
    let text = null;
    try {
      text = this.text();
    } catch {
      text = null; // (not written as a file: its undo opens nothing back)
    }
    const from = { name: this.cur.name, cur: this.cur, text, dirty: this.dirty };
    const t = title ?? copyName(this.C.scene?.name ?? 'Scene', this.takenTitles(), { kind: 'scene' });
    const made = how === 'project' ? await this.duplicateAsProject(t) : how === 'variant' ? await this.duplicateAsVariant(t) : await this.duplicateScene(t);
    if (!made) return null;
    // (one step of the scene's undo, after the copy is open: its open emptied the stack)
    const ed = this.ed;
    if (Array.isArray(ed?.undo)) {
      const step = {
        label: `${DUPLICATE_LABEL} ${t}`,
        undo: () => this.undoDuplicate(how, made, from).catch((e) => fail(`Could not undo the duplicate: ${e.message}`)),
        redo: () => this.duplicate(how, { title: t }).catch(() => null),
      };
      if (ed.pushUndo) ed.pushUndo(step);
      else (ed.undo.push(step), ed.syncUndo?.());
    }
    this.toast(`${DUPLICATE_LABEL}: “${t}” (${choices.find((c) => c.how === how).label.toLowerCase()}; Ctrl+Z takes it back)`);
    return made;
  }
  /** A scene duplicate taken back: a new scene or variant out of the project; the scene it was made from opened again as it was. */
  async undoDuplicate(how, made, from) {
    if (how !== 'project' && this.cur.project?.scenes.includes(made)) {
      this.cur.project = removeProjectScene(this.cur.project, made);
      this.cur.pending.delete(made);
      const { [made]: _, ...titles } = this.cur.titles ?? {};
      this.cur.titles = titles;
      if (from.name && this.cur.project.scenes.includes(from.name)) return this.openProjectScene(from.name, { as: 'edit' });
    }
    // (a new project: the one it was made from, as it was)
    if (from.text == null) return;
    const read = readSceneFile(from.text);
    const c = from.cur;
    await this.openRead(read, { name: c.name, handle: c.handle, dir: c.dir, project: c.project, files: c.files, example: c.example, id: c.id, as: 'edit' });
    this.cur = { ...c };
    this.dirty = from.dirty;
  }
  /** The ways to duplicate, asked (a dialog: one button each). → its how, or null (cancelled). */
  askDuplicate(choices) {
    return new Promise((ok) => {
      const back = el('div', { class: 'fileDialogBack' });
      const done = (v) => (back.remove(), ok(v));
      const box = el(
        'div',
        { class: 'fileDialog duplicateDialog', role: 'dialog', 'aria-modal': 'true' },
        el('p', {}, `${DUPLICATE_LABEL} “${this.C.scene?.name ?? 'this scene'}”`),
        ...choices.map((c) => el('div', { class: 'row' }, el('button', { 'data-act': c.how, title: c.title, onclick: () => done(c.how) }, c.label), el('span', { class: 'small' }, c.title))),
        el('div', { class: 'row' }, el('button', { 'data-act': 'cancel', onclick: () => done(null) }, 'Cancel')),
      );
      back.append(box);
      back.addEventListener('keydown', (e) => e.key === 'Escape' && done(null));
      document.body.append(back);
      box.querySelector('button')?.focus?.();
    });
  }
  /**
   * The scene open copied as a new project of one scene, in this browser (as Save as makes one, without its folder
   * yet): unsaved (•), kept in the version history; Save asks for its folder. An example's becomes the user's own.
   * → its file name.
   */
  async duplicateAsProject(title) {
    const name = sceneFileName(title);
    const file = this.fileOf(undefined, { whole: true });
    file.id = sceneIdOf(name);
    file.name = String(title);
    if (file.scene) file.scene.name = String(title);
    const text = sceneFileText(file);
    const project = toProjectFile({ id: projectSlug(title), title: String(title), description: file.description, category: this.cur.project?.category, scenes: [name], start: { scene: name, as: this.cur.start?.as ?? 'edit', ...(this.cur.start?.walk ? { walk: true } : {}) } });
    await this.openRead(readSceneFile(text), { name, project, example: false, id: sceneIdOf(name), as: 'edit' });
    this.cur.pending.set(name, text);
    this.dirty = true;
    this.ed.versions?.keep?.(this.ed.versionKey?.(), this.ed.state?.(), { note: `${DUPLICATE_LABEL}: ${title}` })?.catch?.(() => {});
    return name;
  }
  /**
   * A variant of the scene open, a new scene of its project: its base the scene open (or, a variant itself, its base),
   * where it starts the open one's (its start place, its view). → its file name, or null.
   */
  async duplicateAsVariant(title) {
    if (!this.cur.project) return null;
    const name = freeSceneName(this.cur.project, title);
    const base = this.cur.base ?? (this.cur.example ? this.cur.id ?? sceneIdOf(this.cur.name) : sceneIdOf(this.cur.name));
    const sc = this.C.scene ?? {};
    const zone = sc.startZone ?? this.cur.at?.zone ?? null;
    const at = { ...(this.cur.base ? this.cur.at ?? {} : {}), ...(zone ? { zone } : {}), ...(zone && sc.zones?.[zone]?.view ? { view: sc.zones[zone].view } : {}) };
    const file = variantFile(sceneIdOf(name), base, at, { name: String(title), start: { as: this.cur.start?.as ?? 'environment' } });
    this.stash();
    this.cur.project = addProjectScene(this.cur.project, name);
    this.cur.pending.set(name, sceneFileText(file));
    this.cur.titles = { ...this.cur.titles, [name]: String(title) };
    await this.openProjectScene(name, { as: 'edit' });
    return name;
  }

  /** The scene open copied as a new scene of the project ("<name> (copy)") and opened. → its file name, or null. */
  async duplicateScene(title = copyName(this.C.scene?.name ?? 'Scene', this.takenTitles(), { kind: 'scene' })) {
    if (!this.cur.project) return null;
    const name = freeSceneName(this.cur.project, title);
    const file = this.fileOf(undefined, { whole: true });
    file.id = sceneIdOf(name);
    file.name = String(title);
    if (file.scene) file.scene.name = String(title);
    this.stash();
    this.cur.project = addProjectScene(this.cur.project, name);
    this.cur.pending.set(name, sceneFileText(file));
    this.cur.titles = { ...this.cur.titles, [name]: String(title) };
    await this.openProjectScene(name, { as: 'edit' });
    return name;
  }

  /** A scene of the project renamed (its name and its file's: the old file goes on Save). → its new file name, or null. */
  async renameScene(from, title) {
    const P = this.cur.project;
    if (!P || !title || !P.scenes.includes(from)) return null;
    const to = sceneIdOf(from) === projectSlug(title) ? from : freeSceneName(P, title);
    const open = from === this.cur.name;
    let file;
    if (open) {
      if (this.C.scene) this.C.scene.name = String(title);
      file = this.fileOf();
    } else {
      const text = await this.ownText(from);
      if (text == null) return null;
      file = JSON.parse(text);
    }
    file.id = sceneIdOf(to);
    file.name = String(title);
    if (file.scene) file.scene.name = String(title);
    this.cur.project = renameProjectScene(P, from, to);
    this.cur.pending.delete(from);
    if (to !== from) this.cur.removed.add(from);
    this.cur.removed.delete(to);
    this.cur.pending.set(to, sceneFileText(file));
    const { [from]: _, ...titles } = this.cur.titles ?? {};
    this.cur.titles = { ...titles, [to]: String(title) };
    if (open) this.cur = { ...this.cur, name: to, id: sceneIdOf(to) };
    return to;
  }

  /** A scene taken out of the project (its file deleted on Save); the one open: the project's start opened. → whether it was. */
  async deleteScene(name) {
    const P = this.cur.project;
    if (!P?.scenes.includes(name) || P.scenes.length < 2) return false;
    this.cur.project = removeProjectScene(P, name);
    this.cur.pending.delete(name);
    this.cur.removed.add(name);
    if (name === this.cur.name) {
      this.dirty = false; // (nothing of it to keep)
      await this.openProjectScene(this.cur.project.start.scene, { as: 'edit' });
    }
    return true;
  }

  /**
   * A scene list's choices (the game menu's, the story's scene field): the open project's scenes first
   * (`@<id>`: a project of one's own, or one with scenes added), then others ([[key, name]]).
   */
  sceneChoices(others = []) {
    const P = this.cur.project;
    const own = P && (!this.cur.example || P.scenes.length > 1 || this.cur.pending?.size) ? projectSceneChoices(P, this.cur.titles) : [];
    return withProjectScenes(own.map(([k, t]) => [k, `${P.title} › ${t}`]), others);
  }
  /** The open scene's key in such a list (`@<id>` when it is one of the project's own there), or null. */
  sceneKey() {
    const P = this.cur.project;
    if (!P || !this.cur.name || !(!this.cur.example || P.scenes.length > 1)) return null;
    return `${PROJECT_SCENE}${sceneIdOf(this.cur.name)}`;
  }
  /** A list's key opened when it names one of the open project's scenes (`@<id>`). → the promise of it, or null (not one). */
  openSceneKey(key, o = {}) {
    const name = projectSceneOfKey(this.cur.project, key);
    if (!name) return null;
    return name === this.cur.name ? Promise.resolve(this.C.scene) : this.openProjectScene(name, { as: 'environment', ...o });
  }

  /** The model library's entries the scene places, as a model library file (their files inside), or null. */
  async modelsOf(scene) {
    try {
      const { modelStore } = await import('../objects/modelStore.js');
      const { libraryToJson } = await import('../objects/modelLibrary.js');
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
    const file = this.fileOf(undefined, { whole: true });
    const n = places === 'all' ? Object.keys(file.scene.zones ?? {}).length : 1;
    if (n > 12 && !(await askConfirm(`Bake all ${n} places of this world? It takes a while and makes a large bake.`, { ok: 'Bake all' }))) return null;
    this.ed.setHint?.(`Baking ${n > 1 ? `${n} places` : 'the start'}…`);
    await new Promise((r) => setTimeout(r, 30)); // (the hint drawn first)
    const t0 = performance.now();
    let raw;
    try {
      // (each place packed as it is built: every place of a large world is never held unpacked whole, ENG-20)
      raw = await bakeSceneFile(file.scene, { places, voxelScale: C.state?.voxelScale ?? 1, id: file.id ?? file.name });
    } catch (e) {
      this.ed.setHint?.(null);
      fail(`Could not bake: ${e.message}`);
      return null;
    }
    const ms = Math.round(performance.now() - t0);
    this.ed.setHint?.(null);
    const key = this.startKey(file.scene);
    const b = await readBakeFile(raw, { want: [key] });
    this.setBake(raw, b);
    if (key) await keepBake(key, raw).catch(() => {});
    this.toast(`Baked in ${(ms / 1000).toFixed(1)} s (${(raw.length / 1e6).toFixed(1)} MB): opened again, it starts from it`);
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
   * 'edit' (Edit world). story (WP-MOVIESCENE: the file's start.story): a storyline of the libraries, by its id or name,
   * run from its start as the place starts (as the Story's ▶ Run does).
   */
  async play(as, { walk = false, story = null } = {}) {
    const ed = this.ed, C = this.C;
    if (as === 'edit') return ed.setMode('edit');
    if (ed.mode !== 'play') ed.setMode('play');
    if (as === 'movie') {
      if (!hasMovie(C.scene)) return this.toast('This scene has no movie yet: make one in 🎬 Movie');
      if (C.files?.playMovie?.()) return;
      return ed.cinema?.play?.(false);
    }
    if (walk) C.files?.startWalk?.();
    if (story) this.startStory(story);
  }

  /** A storyline of the libraries (its id, else its name) run from its start in Play (main.js runs it: story/runner.js). → whether it was found. */
  startStory(key) {
    const all = loadStories();
    const S = all.find((s) => s.id === key) ?? all.find((s) => s.name === key);
    if (!S) {
      this.toast(`The scene's storyline "${key}" is not in the Story's library`);
      return false;
    }
    this.C.story?.start?.(S);
    this.ed.setStory?.(S);
    return true;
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
