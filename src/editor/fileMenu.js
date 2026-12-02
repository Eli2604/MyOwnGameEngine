/**
 * The editor's files (PLAN3 DH): a scene as a file (editor/sceneFile.js), as a real engine's
 * editor has it. In the Scene's picker (the top bar's 🌍 Scene ▾), under File:
 *
 *   New scene              an empty piece of ground
 *   Open…  (Ctrl+O)        a .scene.json from disk (and its .bake, chosen with it); or dropped on the page
 *   Open example ▸         the built-in scenes, each a file of public/scenes/ (their list: index.json)
 *   Save   (Ctrl+S)        to the file it came from (the browser's File System Access: written in
 *                          place); else as Save as
 *   Save as… (Ctrl+Shift+S) a new file: the browser's save dialog where it has one (Chrome, Edge),
 *                          else a download (ui/saveFile.js)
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

const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(typeof c === 'object' ? c : String(c));
  return e;
};

const SCENES_DIR = 'scenes/';
const START_LABEL = { environment: 'Played as a place', movie: 'Its movie played', edit: 'Opened to edit' };
const FILE_TYPES = [{ description: 'Scene', accept: { 'application/json': [SCENE_EXT, '.json'] } }];
const BAKE_TYPES = [{ description: 'Scene bake', accept: { 'application/octet-stream': ['.bake'] } }];

/** The browser's own file dialogs (File System Access: Chrome, Edge), not inside a frame that may not. */
const canPick = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function' && typeof window.showOpenFilePicker === 'function';

/* ---------------------------------------------------------------- the bakes kept in this browser */
const DB = 'fire-bakes';
const KEEP = 6; // bakes kept (the oldest out first)
function idb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((ok) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('bakes');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  if (!db) return null;
  return new Promise((ok) => {
    try {
      const tx = db.transaction('bakes', mode);
      const req = fn(tx.objectStore('bakes'));
      tx.oncomplete = () => ok(req?.result ?? null);
      tx.onerror = tx.onabort = () => ok(null);
    } catch {
      ok(null);
    }
  });
}
/** A bake kept in this browser by its start place's key (sim/bake.js bakeKey): its container bytes, or null. */
export const keptBake = (key) => idbDo('readonly', (s) => s.get(key)).then((v) => (v?.bytes ? new Uint8Array(v.bytes) : null));
async function keepBake(key, bytes) {
  const all = (await idbDo('readonly', (s) => s.getAll())) ?? [];
  const keys = (await idbDo('readonly', (s) => s.getAllKeys())) ?? [];
  const old = keys.map((k, i) => [k, all[i]?.at ?? 0]).sort((a, b) => a[1] - b[1]);
  while (old.length >= KEEP) {
    const [k] = old.shift();
    await idbDo('readwrite', (s) => s.delete(k));
  }
  return idbDo('readwrite', (s) => s.put({ bytes, at: Date.now() }, key));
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
    this.cur = { name: null, handle: null, id: null, example: false, start: { as: 'environment', walk: false } };
    this.dirty = false;
    this.bakeBytes = null; // (the open scene's bake: its container, uncompressed)
    this.examples = null; // (public/scenes/index.json's list, once read)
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
    this.cur = { name, handle: null, id, example, start: { ...startOf({ scene: this.C.scene }) } };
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
    m.append(el('h4', {}, `File${this.cur.name ? ` · ${this.cur.name}` : ''}${this.dirty ? ' •' : ''}`));
    m.append(
      item('New scene', () => this.newScene(), '', 'An empty piece of ground (asks to save this one first)'),
      item('Open…  Ctrl+O', () => this.open(), '', `A ${SCENE_EXT} file from disk (choose its .bake with it to start from that); or drop one on the page`),
      item('Open example ▸', () => this.exampleMenu(), '', 'The built-in scenes, each a scene file (public/scenes/)'),
      item('Save  Ctrl+S', () => this.save(), '', this.cur.handle ? `Into ${this.cur.name}` : 'Save as a file'),
      item('Save as…  Ctrl+Shift+S', () => this.saveAs(), '', canPick() ? 'A new file (the save dialog)' : 'A new file (downloaded)'),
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

  async exampleMenu() {
    const m = this.ed.menu;
    const list = await this.listExamples();
    this.ed.toggleMenu(true, 'scene');
    m.replaceChildren(el('h4', {}, 'Open example'), el('button', { onclick: () => this.ed.toggleMenu(true, 'scene') }, '◂ Back'));
    if (!list.length) m.append(el('p', { class: 'small' }, 'No examples found (public/scenes/index.json).'));
    const tag = { movie: '🎬', edit: '✎', environment: '' };
    for (const e of list) {
      if (e.page === 'rig.html') continue;
      m.append(el('button', { title: [e.summary, e.base ? `A place of ${e.base}` : null, `Starts: ${START_LABEL[e.start?.as] ?? ''}`].filter(Boolean).join('\n'), onclick: () => (this.ed.toggleMenu(false), this.openExample(e.id)) }, `${tag[e.start?.as] ?? ''} ${e.name}`.trim()));
    }
  }

  /* ------------------------------------------------------------ actions */
  async newScene() {
    if (!(await this.confirmLeave())) return;
    this.ed.newScene();
    this.cur = { name: null, handle: null, id: null, example: false, start: { as: 'edit', walk: false } };
    this.setBake(null);
    this.markSaved();
  }

  /** Open… : the browser's open dialog (a scene file, and its .bake with it), else a file input. */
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

  /** Files chosen or dropped: the scene file among them opened, a .bake with it used. */
  async openFiles(list, asked = false) {
    const sceneF = list.find((f) => !/\.bake$/i.test(f.file.name));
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
      alert(`Could not open ${sceneF.file.name}: ${e.message}`);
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
      alert(`Not a bake: ${e.message}`);
    }
  }

  /** The examples' list (public/scenes/index.json), read once. */
  async listExamples() {
    if (this.examples) return this.examples;
    try {
      const r = await fetch(`${SCENES_DIR}index.json`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      this.examples = (await r.json()).scenes ?? [];
    } catch {
      this.examples = [];
    }
    return this.examples;
  }
  async fetchExample(id) {
    const r = await fetch(`${SCENES_DIR}${encodeURIComponent(id)}${SCENE_EXT}`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`no example "${id}" (${r.status})`);
    return readSceneFile(await r.text());
  }

  /** An example opened from its file (public/scenes/<id>.scene.json; a variant from its base's). as: how it starts (its own by default). */
  async openExample(id, { as = null, ask = true, walk = false } = {}) {
    if (ask && !(await this.confirmLeave())) return null;
    const t0 = performance.now();
    const read = await this.fetchExample(id);
    // (a bake made by scripts/scenes.mjs bake, served beside it: optional)
    let bake = null;
    try {
      const r = await fetch(`${SCENES_DIR}${encodeURIComponent(read.base ?? id)}.bake`, { cache: 'no-cache' });
      if (r.ok && /octet|bake/.test(r.headers.get('content-type') ?? 'octet')) bake = await readBakeFile(new Uint8Array(await r.arrayBuffer()));
    } catch {
      bake = null;
    }
    await this.openRead(read, { name: `${id}${SCENE_EXT}`, example: true, id, bake, as, walk, t0 });
    return read;
  }

  /** A scene file by its address (?scene=…/x.scene.json): opened as an example is (not saved back to it). */
  async openUrl(url, { as = null, ask = true, walk = false } = {}) {
    if (ask && !(await this.confirmLeave())) return null;
    const t0 = performance.now();
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${r.status}`);
    const read = readSceneFile(await r.text());
    await this.openRead(read, { name: decodeURIComponent(url.split('/').pop()), example: true, id: read.id, as, walk, t0 });
    return read;
  }

  /** A scene file read, opened: its scene (a variant's base fetched), its library kept, its bake used, started as it says. */
  async openRead(read, { name, handle = null, example = false, id = null, bake = null, as = null, walk = false, t0 = performance.now() } = {}) {
    const scene = liftPlaces(await sceneOfFile(read, (b) => this.fetchExample(b)));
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
    this.cur = { name, handle, id: read.id ?? id, example, start: { ...read.start } };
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

  /** Save: into its file (the File System Access handle) when it has one, else Save as. → whether it was saved. */
  async save() {
    if (!this.cur.handle) return this.saveAs();
    try {
      await this.write(this.cur.handle, sceneFileText(this.fileOf()));
      this.markSaved();
      this.ed.versions?.keep?.(this.ed.versionKey(), this.ed.state(), { note: `saved to ${this.cur.name}` }).catch?.(() => {});
      this.toast(`Saved: ${this.cur.name}`);
      return true;
    } catch (e) {
      alert(`Could not save: ${e.message}`);
      return false;
    }
  }

  /** Save as: a new file (the save dialog, else a download). → whether it was saved. */
  async saveAs() {
    const file = this.fileOf();
    const text = sceneFileText(file);
    const suggested = this.cur.example || !this.cur.name ? sceneFileName(file.name) : this.cur.name;
    if (canPick()) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: suggested, types: FILE_TYPES });
        await this.write(h, text);
        this.cur = { ...this.cur, name: h.name, handle: h, example: false };
        this.markSaved();
        this.toast(`Saved: ${h.name}`);
        return true;
      } catch (e) {
        if (e?.name === 'AbortError') return false;
        // (not allowed here: downloaded)
      }
    }
    const { saveFile } = await import('../ui/saveFile.js');
    const r = await saveFile(new Blob([text], { type: 'application/json' }), suggested).catch((e) => (alert(e.message), 'failed'));
    if (r === 'declined' || r === 'failed') return false;
    this.cur = { ...this.cur, name: suggested, handle: null, example: false };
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
    if (n > 12 && !confirm(`Bake all ${n} places of this world? It takes a while and makes a large bake.`)) return null;
    this.ed.setHint?.(`Baking ${n > 1 ? `${n} places` : 'the start'}…`);
    await new Promise((r) => setTimeout(r, 30)); // (the hint drawn first)
    const t0 = performance.now();
    let raw;
    try {
      raw = bakeScene(file.scene, { places, voxelScale: C.state?.voxelScale ?? 1, id: file.id ?? file.name });
    } catch (e) {
      this.ed.setHint?.(null);
      alert(`Could not bake: ${e.message}`);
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

  bakeName() {
    const n = this.cur.name && !this.cur.example ? this.cur.name : sceneFileName(this.C.scene?.name);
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
    await saveFile(new Blob([gz], { type: 'application/octet-stream' }), this.bakeName()).catch((e) => alert(e.message));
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
      this.open();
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
    const d = el('div', { class: 'fileToast' }, t);
    document.body.append(d);
    setTimeout(() => d.remove(), 3500);
  }
}

export { BAKE_VERSION };
