/**
 * The library files in the editor (PLAN3 FW): the File menu of the Rig's agents, 👥 Groups, 📦 Objects
 * and the Story, as the Scene has one (editor/fileMenu.js), one code path for the four:
 *
 *   New …            a new agent, group, object or storyline (the module's own + New…)
 *   Open…  Ctrl+O    the Open dialog (editor/openDialog.js) filtered to the kind: its examples
 *                    (public/examples/<agents|groups|stories>/; the objects' the project's 📦 library itself,
 *                    public/library/objects/ in its folders), their thumbnails, categories,
 *                    search), yours (the library in this browser), or a file on this computer
 *   Export “X”…  Ctrl+S   the one selected as its file (<name>.agent.json …: editor/libraryFiles.js),
 *                    what it needs with it (a group's agents, an agent's clips and props, a story's
 *                    groups, people and objects, an object's files)
 *   Export all …     the kind's whole library as one file
 *   Import…          a file (or several) into the library: clashes asked (replace, keep both, skip)
 *
 * A file dropped on the page (editor/fileMenu.js installDrop) goes here when it is one of these
 * kinds, in any mode (a .agent.json dropped on the scene goes into the agents' library).
 * The assistant's tools (listExamples, openExample, exportItem, importItem: editor/assistantApi.js)
 * use the same reading, deps and import.
 *
 *   const LF = new LibraryFileMenu(ed);  LF.menu('agent', m, item);  LF.openDialog('group');
 */
import { ITEM_KINDS, KIND_DIRS, readItemFile, toItemFile, itemFileText, itemFileName, depsOf, applyImport, clashesOf, clashKey, objectRecord, referenceFiles, readKindIndex, resolveItemFiles, hasFileRefs, projectFileUrl, itemThumbnail, itemSummary, itemCategory, kindOfFileName, detectKind } from './libraryFiles.js';
import { EXAMPLES_DIR } from '../files/project.js';
import { ensureLibrary, saveLibrary, loadAnimSets, saveAnimSets } from '../ai/agents.js';
import { ensureGroups, saveGroups } from '../ai/groups.js';
import { loadStories, saveStories } from '../story/story.js';
import { loadCustom, saveCustom, installCustom } from '../ai/customAnims.js';
import { modelStore } from './modelStore.js';
import { PROJECT_LIBRARY } from '../objects/projectLibrary.js';
import { isOldObjectId, objectPath, resolveObjectId } from '../objects/libraryIds.js';
import { el } from '../ui/dom.js';
import { fail, notify } from '../ui/dialogs.js';

const MODULE_KIND = { rig: 'agent', groups: 'group', objects: 'object', story: 'story' };
export const kindOfModule = (m) => MODULE_KIND[m] ?? null;
const svgUrl = (text) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
const an = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

export class LibraryFileMenu {
  /** ed: the editor (editor/editor.js): its stages, its selection in each module, its + New. */
  constructor(ed, { storage = globalThis.localStorage, store = null, loadFile = null } = {}) {
    this.ed = ed;
    this.storage = storage;
    this.store = store;
    // (a file an example names by url, read: (url, { id, name }) → Uint8Array; default: the project
    // library's through the object store (fetched once, kept), else fetched)
    this.loadFile = loadFile ?? ((url, o) => this.exampleFile(url, o));
    this.indexes = {};
  }
  objects() {
    return (this.store ??= modelStore());
  }

  /* ------------------------------------------------------------ the libraries */
  /** The stories as the Story page has them (its seeded examples too), else as kept. */
  stories() {
    return this.ed.stages?.story?.list?.() ?? loadStories(this.storage);
  }
  /** Every library, as they are now: { agents, groups, stories, objects (entries), clips, animSets }. */
  async libs() {
    return {
      agents: ensureLibrary(this.storage),
      groups: ensureGroups(this.storage),
      stories: this.stories(),
      objects: await this.objects().list().catch(() => []),
      clips: loadCustom(this.storage),
      animSets: loadAnimSets(this.storage),
    };
  }
  /** A kind's library: its items. */
  async list(kind) {
    if (kind === 'agent') return ensureLibrary(this.storage);
    if (kind === 'group') return ensureGroups(this.storage);
    if (kind === 'story') return this.stories();
    return this.objects().list().catch(() => []);
  }
  /** The item the module has selected (its name), or null. */
  current(kind) {
    const ed = this.ed;
    if (kind === 'agent') return ed.rigAgent && ensureLibrary(this.storage).some((a) => a.name === ed.rigAgent) ? ed.rigAgent : null;
    if (kind === 'group') return ensureGroups(this.storage).find((g) => g.id === ed.groupId)?.name ?? null;
    if (kind === 'story') return this.stories().find((s) => s.id === ed.storyId)?.name ?? null;
    return ed.objectId ? this.objectName ?? null : null;
  }

  /* ------------------------------------------------------------ export */
  /**
   * The file of some of a kind's items (names; null: all of them), what they need with them.
   * → the file object (editor/libraryFiles.js toItemFile).
   */
  async fileOf(kind, names = null) {
    const L = await this.libs();
    const all = L[ITEM_KINDS[kind].key];
    const pickd = names ? all.filter((it) => names.includes(it.name)) : all;
    if (!pickd.length) throw new Error(names ? `No ${kind} "${names.join('", "')}" in the library` : `No ${ITEM_KINDS[kind].plural} in the library`);
    const S = this.objects();
    let items = pickd;
    if (kind === 'object') items = await Promise.all(pickd.map(async (e) => objectRecord(e, await S.files(e.id))));
    const d = depsOf(kind, kind === 'object' ? pickd : pickd, L);
    const objects = [];
    for (const id of d.objectIds) {
      const e = L.objects.find((q) => q.id === id);
      if (e) objects.push(objectRecord(e, await S.files(id)));
    }
    return toItemFile(kind, items, { ...d, objects }, names ? {} : { name: `All ${ITEM_KINDS[kind].plural}` });
  }
  /** Export: the one selected (name) or all, saved (the browser's save dialog, else a download). → its file name, or null. */
  async exportItems(kind, name = this.current(kind)) {
    const K = ITEM_KINDS[kind];
    let file;
    try {
      file = await this.fileOf(kind, name ? [name] : null);
    } catch (e) {
      fail(`Could not export: ${e.message}`);
      return null;
    }
    const fname = name ? itemFileName(kind, name) : `all-${K.plural}${K.ext}`;
    const text = itemFileText(file);
    if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: fname, types: [{ description: K.label, accept: { 'application/json': [K.ext, '.json'] } }] });
        const w = await h.createWritable();
        await w.write(text);
        await w.close();
        this.toast(`Exported: ${h.name}`);
        return h.name;
      } catch (e) {
        if (e?.name === 'AbortError') return null;
        // (not allowed here, a frame: downloaded)
      }
    }
    const { saveFile } = await import('../ui/saveFile.js');
    const r = await saveFile(new Blob([text], { type: 'application/json' }), fname).catch((e) => (fail(e.message), 'failed'));
    if (r === 'failed' || r === 'declined') return null;
    this.lastExport = { name: fname, text };
    return fname;
  }

  /* ------------------------------------------------------------ import */
  /**
   * A file's text into the libraries: read (an older file too), its clashes asked (ask(clashes) →
   * { [clashKey]: 'replace' | 'rename' | 'skip' } or null to cancel), put in, the first of its own
   * items selected in its module (select: false, not). want: the kind expected (null: any).
   * → { kind, added, main } or null (cancelled, not one).
   */
  async importText(text, { want = null, ask = (c, R) => this.askClashes(c, R), select = true, quiet = false } = {}) {
    let R;
    try {
      R = readItemFile(text, { want });
      // (the repo's examples name their meshes in the project library: fetched in)
      if (hasFileRefs(R)) await resolveItemFiles(R, this.loadFile ? { load: this.loadFile } : {});
    } catch (e) {
      if (quiet) throw e;
      fail(`Could not import it: ${e.message}`);
      return null;
    }
    const L = await this.libs();
    const clashes = clashesOf(R, L);
    let choose = {};
    if (clashes.length) {
      choose = await ask(clashes, R);
      if (!choose) return null;
    }
    const A = applyImport(R, L, choose);
    await this.put(A);
    if (!quiet) {
      const n = A.added.filter((a) => a.how !== 'same' && a.how !== 'skipped');
      this.toast(n.length ? `Into the libraries: ${n.map((a) => `${a.as}${a.how === 'renamed' ? ` (was ${a.name})` : a.how === 'replaced' ? ' (replaced)' : ''}`).join(', ')}` : 'Already in the library: nothing changed');
    }
    if (select && (A.main[0] ?? R.items[0])) await this.select(R.kind, A.main[0] ?? R.items[0].name);
    return { kind: R.kind, added: A.added, main: A.main };
  }
  /** What applyImport gave, kept: the libraries saved, the object store written, the modules' copies read again. */
  async put(A) {
    const ed = this.ed;
    if (A.objects.remove.length || A.objects.put.length) {
      const S = this.objects();
      for (const id of A.objects.remove) await S.remove(id);
      for (const o of A.objects.put) {
        await S.putFiles(o.entry.id, o.files);
        await S.save(o.entry);
      }
    }
    if (A.clips) (saveCustom(A.clips, this.storage), installCustom(A.clips));
    if (A.animSets) saveAnimSets(A.animSets, this.storage);
    if (A.agents) {
      saveLibrary(A.agents, this.storage);
      ed?.stages?.rig?.agents?.reload?.();
    }
    if (A.groups) {
      saveGroups(A.groups, this.storage);
      ed?.stages?.groups?.panel?.reload?.();
    }
    if (A.stories) {
      saveStories(A.stories, this.storage);
      if (ed?.mode === 'story') ed.stages?.story?.show?.();
    }
  }
  /** The item named, selected in its module (the module opened on it). */
  async select(kind, name) {
    const ed = this.ed;
    if (!ed) return;
    if (kind === 'agent') return ed.selectAgent?.(name);
    if (kind === 'group') {
      const G = ensureGroups(this.storage).find((g) => g.name === name);
      return G && ed.selectGroup?.(G.id);
    }
    if (kind === 'object') {
      // (one kept under an old id, not yet moved to its id (PLAN3 HC): the one under its id first)
      const named = (await this.objects().list()).filter((e) => e.name === name);
      const E = named.find((e) => !isOldObjectId(e.id)) ?? named[0];
      return E && ed.selectObject?.(E.id);
    }
    if (kind === 'story') {
      const S = loadStories(this.storage).find((s) => s.name === name);
      if (!S) return;
      await ed.setMode?.('story');
      ed.stages?.story?.show?.();
      ed.setStory?.(S);
    }
  }
  /** Import… : files chosen (a kind's, or any), each imported. */
  importPick(kind = null) {
    const input = el('input', { type: 'file', accept: kind ? `${ITEM_KINDS[kind].ext},.json,application/json` : '.json,application/json', multiple: true });
    input.onchange = async () => {
      for (const f of input.files) await this.importText(await f.text(), { want: kind });
    };
    input.click();
  }
  /** Is this dropped file one of these kinds (its name, else its JSON)? → its kind or null. */
  static async kindOfFile(file) {
    const k = kindOfFileName(file.name);
    if (k) return k;
    if (!/\.json$/i.test(file.name)) return null;
    try {
      const d = detectKind(JSON.parse(await file.text()));
      return ITEM_KINDS[d] ? d : null;
    } catch {
      return null;
    }
  }
  /** Files dropped on the page (editor/fileMenu.js installDrop): those of these kinds imported. → how many. */
  async dropFiles(files) {
    let n = 0;
    for (const f of files) if (await LibraryFileMenu.kindOfFile(f)) (await this.importText(await f.text())) && n++;
    return n;
  }

  /** The clash dialog: each clash with Replace, Keep both, Skip. → choose (applyImport's) or null (cancelled). */
  askClashes(clashes, R) {
    return new Promise((ok) => {
      const back = el('div', { class: 'fileDialogBack' });
      const done = (v) => (back.remove(), ok(v));
      const choice = {};
      const rows = clashes.map((c) => {
        choice[clashKey(c)] = c.dep ? 'skip' : 'rename';
        const sel = el('select', { 'data-clash': clashKey(c), onchange: (e) => (choice[clashKey(c)] = e.target.value) });
        for (const [v, t] of [['rename', 'Keep both (rename the file’s)'], ['replace', 'Replace yours'], ['skip', 'Skip (keep yours)']]) sel.append(el('option', { value: v, ...(choice[clashKey(c)] === v ? { selected: '' } : {}) }, t));
        sel.value = choice[clashKey(c)];
        return el('div', { class: 'row clashRow' }, el('span', {}, `${ITEM_KINDS[c.kind].icon} ${c.name}${c.dep ? ` (${an(R.kind)} ${R.kind}’s ${c.kind})` : ''}`), sel);
      });
      const box = el(
        'div',
        { class: 'fileDialog clashDialog', role: 'dialog', 'aria-modal': 'true' },
        el('p', {}, `“${R.name}”: your library has ${clashes.length === 1 ? 'one of these names' : 'these names'} already (different):`),
        ...rows,
        el('div', { class: 'row' }, el('button', { class: 'primary', 'data-act': 'import', onclick: () => done(choice) }, 'Import'), el('button', { 'data-act': 'cancel', onclick: () => done(null) }, 'Cancel')),
      );
      back.append(box);
      back.addEventListener('keydown', (e) => e.key === 'Escape' && done(null));
      document.body.append(back);
      box.querySelector('button')?.focus?.();
    });
  }

  /* ------------------------------------------------------------ the examples */
  /** A kind's examples' index (public/examples/<dir>/index.json): { categories, projects }, read once. */
  async examplesIndex(kind) {
    if (this.indexes[kind]) return this.indexes[kind];
    try {
      if (kind === 'object') this.indexes[kind] = await this.libraryIndex();
      else {
        const r = await fetch(`${EXAMPLES_DIR}${KIND_DIRS[kind]}/index.json`, { cache: 'no-cache' });
        if (!r.ok) throw new Error(r.status);
        this.indexes[kind] = readKindIndex(await r.json(), kind);
      }
    } catch {
      this.indexes[kind] = { kind, categories: [], projects: [] };
    }
    return this.indexes[kind];
  }
  /**
   * The objects' examples: the project's 📦 library itself (public/library/objects/index.json, PLAN3 HC), each object
   * under its folder (Vehicles › Road), its picture its own or drawn from its entry (this browser's copy).
   */
  async libraryIndex() {
    const r = await fetch(`${PROJECT_LIBRARY.base}index.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const I = await r.json();
    const have = new Map((await this.objects().list().catch(() => [])).map((e) => [e.id, e]));
    const projects = (I.items ?? []).map((it) => {
      const E = have.get(it.id) ?? { id: it.id, name: it.name };
      return {
        id: it.id,
        name: it.name,
        title: it.name,
        category: itemCategory('object', E),
        summary: E.shape ? itemSummary('object', E) : '',
        thumbnailUrl: it.thumb ? `${PROJECT_LIBRARY.base}${objectPath(it.id)}/${encodeURIComponent(it.thumb)}` : E.thumb && !String(E.thumb).startsWith('data:') ? E.thumb : svgUrl(itemThumbnail('object', E)),
        // (no picture file: drawn when its tile comes into view, kept in this browser, FEAT-270: editor/objectThumb.js)
        ...(it.thumb ? {} : { thumbLive: (o) => this.liveObjectThumb(it.id, it.rev, o) }),
      };
    });
    projects.sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
    return { kind: 'object', categories: [...new Set(projects.map((p) => p.category))], projects };
  }
  /** An object's picture drawn live (it has no picture file): this browser's copy, else its model pictured. → a data URL or null. */
  async liveObjectThumb(id, rev, o = {}) {
    const { liveThumb } = await import('./objectThumb.js');
    return liveThumb(this.objects(), id, rev, o);
  }
  /** An object of the project's library as a file (its entry, its files named by url: editor/libraryFiles.js referenceFiles). */
  async libraryObjectText(id) {
    const r = await fetch(`${PROJECT_LIBRARY.base}${objectPath(id)}/entry.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${id}: ${r.status}`);
    const E = await r.json();
    delete E.thumbFile;
    return itemFileText(toItemFile('object', [referenceFiles(objectRecord(E))]));
  }
  /** An example's file's text (by its id; an object: its id, an old id, its name or its name's file name). */
  async exampleText(kind, id) {
    const I = await this.examplesIndex(kind);
    const slug = (s) => itemFileName(kind, s).slice(0, -ITEM_KINDS[kind].ext.length);
    const e = I.projects.find((q) => q.id === id || q.title === id) ?? (kind === 'object' ? I.projects.find((q) => q.id === resolveObjectId(id) || slug(q.title) === id) : null);
    if (!e) throw new Error(`No ${kind} example "${id}" (listExamples lists them)`);
    if (kind === 'object') return this.libraryObjectText(e.id);
    const r = await fetch(`${EXAMPLES_DIR}${e.file}`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${e.file}: ${r.status}`);
    return r.text();
  }
  /** A file an example names: a project library object's through the store (editor/modelStore.js files: fetched once, kept), else fetched. */
  async exampleFile(url, { id, name } = {}) {
    const S = this.objects();
    if (id && S.remote?.has?.(id) && url === projectFileUrl(id, name)) {
      const f = (await S.files(id)).find((q) => q.name === name);
      if (f) return f.data;
    }
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }
  /**
   * An example opened: into the library, selected in its module. Opening an example just opens it (FEAT-178 b):
   * one of that name already in the library (yours, maybe changed since) is opened as it is, not asked about,
   * imported again or renamed; what it needs that you have is kept as yours. (o.ask: ask after all.)
   */
  async openExample(kind, id, o = {}) {
    return this.importText(await this.exampleText(kind, id), { want: kind, ask: () => ({ default: 'skip' }), ...o });
  }

  /* ------------------------------------------------------------ the Open dialog, the menu */
  /** The Open dialog's source for a kind (editor/openDialog.js). */
  sourceOf(kind) {
    const K = ITEM_KINDS[kind];
    const me = this;
    return {
      dialog: {
        kind,
        title: `Open ${an(K.label)} ${K.label.toLowerCase()}`,
        noun: `${K.plural} examples`,
        yoursNoun: `your ${K.plural}`,
        yoursEmpty: `No ${K.plural} in your library yet: open an example, or make one (New).`,
        indexPath: kind === 'object' ? 'public/library/objects/index.json' : `public/examples/${KIND_DIRS[kind]}/index.json`,
        examples: () => me.examplesIndex(kind),
        async yours() {
          const list = await me.list(kind);
          const projects = list.map((it) => ({
            id: it.id ?? it.name,
            name: it.name,
            title: it.name,
            category: itemCategory(kind, it),
            summary: itemSummary(kind, it),
            thumbnailUrl: kind === 'object' && it.thumb ? it.thumb : svgUrl(itemThumbnail(kind, it)),
          }));
          // (the Rig's: whatever else it rigs, after the agents: its rig objects, every dog breed, species and
          // stand-in vehicle, the rigged objects of 📦 Objects: rig/objects.js; opened on the Rig)
          if (kind === 'agent') projects.push(...(await me.rigOthers()));
          // (the Objects': every dog breed, animal species and a human, read-only: made an object on Open,
          // or opened on the Rig: objects/creatures.js)
          if (kind === 'object') projects.push(...(await me.objectCreatures(list)));
          const categories = [...new Set(projects.map((p) => p.category))];
          return { categories, projects };
        },
        card: (e, go) => ({
          open: go(() => me.openExample(kind, e.id)),
          title: `Open ${e.title}: into your ${K.plural}`,
          acts: [el('button', { title: `Into your ${K.plural}, opened in the module`, onclick: go(() => me.openExample(kind, e.id)) }, '⤒ Open')],
        }),
        yourCard: (e, go) => (e.rig ? { open: go(() => me.openRig(e)), title: `Open ${e.title} on the Rig`, acts: [] } : e.creature ? me.creatureCard(e, go) : {
          open: go(() => me.select(kind, e.name)),
          title: `Open ${e.title}`,
          acts: [el('button', { title: `${e.title} as a ${K.ext} file`, onclick: go(() => me.exportItems(kind, e.name)) }, '⤓ Export')],
        }),
        computer: (go) => [
          el('p', {}, `${an(K.label)[0].toUpperCase()}${an(K.label).slice(1)} ${K.label.toLowerCase()} file (${K.ext}) brings what it needs with it${kind === 'group' ? ': its agents' : kind === 'agent' ? ': his clips, the objects he carries' : kind === 'story' ? ': its groups, its people, its objects' : ': its model files'}. Older files (the JSON exported before) are read too.`),
          el('div', { class: 'openActs' }, el('button', { class: 'primary', 'data-act': 'import', onclick: go(() => me.importPick(kind)) }, `📄 Import ${an(K.label)} ${K.label.toLowerCase()} file…`)),
          el('p', { class: 'small' }, `Or drop a ${K.ext} on the page.`),
        ],
      },
    };
  }
  /** The Rig's other things for its Open dialog: its rig objects, the creatures (stand-ins), the rigged objects. */
  async rigOthers() {
    const O = await import('../rig/objects.js');
    const { libraryEntries } = await import('../models/modelLibrary.js');
    const card = (icon, name, category, summary, rig) => ({ id: 'rig:' + category + ':' + name, name, title: name, category, summary, rig, thumbnailUrl: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48"><rect width="64" height="48" rx="6" fill="#2a2e35"/><text x="32" y="33" font-size="24" text-anchor="middle">${icon}</text></svg>`) });
    const out = [];
    // (WP-F: the Rig's Object list as it is, each rig once: rig/rigItems.js rigObjectList; a rigged 📦 object a rig file
    // rigs is that rig's card, not a second one)
    const RI = await import('../rig/rigItems.js');
    for (const g of RI.rigObjectList({ kinds: O.RIG_OBJECTS, creatures: O.rigCreatures() })) {
      const icon = !g.group ? '🦴' : /dog/i.test(g.group) ? '🐕' : /vehicle|ship/i.test(g.group) ? '🚙' : /creature|animal/i.test(g.group) ? '🐾' : '🧩';
      for (const it of g.items) {
        if (!g.group && it.value === 'human') continue;
        const R = it.item ? RI.rigItemOf(it.item) : null;
        const summary = !g.group ? O.RIG_BUTTON?.[it.value] ?? '' : R && it.value.startsWith(RI.RIG_ITEM_PICK) ? `Its rig file’s workbench: ${R.tuning ? `${R.tuning} tuning values` : 'its sections'}${R.layout ? ', a layout' : ''}` : 'Its clips, skills, keys and groom on its own figure';
        out.push(card(icon, it.label, g.group ?? 'Rig objects', summary, { pick: it.value, label: it.label }));
      }
    }
    for (const E of libraryEntries().filter((x) => O.rigTargetForEntry(x) && !RI.objectHasRigItem(x.id)).sort((a, b) => a.name.localeCompare(b.name))) out.push(card('📦', E.name, 'Rigged objects (📦 Objects)', (O.rigListLabel?.(E) ?? `rigged like a ${E.rig?.like ?? 'horse'}`).replace(/^r/, 'R'), { pick: `obj:${E.id}`, label: E.name }));
    return out;
  }
  /**
   * The Objects' creatures for its Open dialog (objects/creatures.js): a card each, read-only, under the
   * "Creatures" headings; one made an object already says so (and Open opens that one).
   */
  async objectCreatures(entries = []) {
    const C = await import('../objects/creatures.js');
    return C.creatureList().map((c) => {
      const made = C.creatureEntry(entries, c.pick);
      const icon = c.pick.startsWith('dog:') ? '🐕' : c.pick === C.HUMAN_PICK ? '🧍' : '🐾';
      return {
        id: 'creature:' + c.pick,
        name: c.label,
        title: c.label,
        category: c.category,
        summary: !c.makes ? 'Opened on the 🦴 Rig (his figure is built there)' : made ? `Made an object: ${made.name}` : `Read-only: Open makes it an object of yours${c.like ? `, rigged (moves as a ${c.like})` : ''}`,
        creature: c.pick,
        makes: c.makes,
        thumbnailUrl: made?.thumb ?? svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48"><rect width="64" height="48" rx="6" fill="#2a2e35"/><text x="32" y="33" font-size="24" text-anchor="middle">${icon}</text></svg>`),
      };
    });
  }
  /** A creature's card in the Objects' Open dialog: Open (made an object, or the one made), Make a new copy, Open in the Rig. */
  creatureCard(e, go) {
    const rig = el('button', { 'data-act': 'rig', title: `${e.title} on the Rig: its moves, keys, skills and groom`, onclick: go(() => this.openCreatureRig(e.creature, e.title)) }, '↗ Open in 🦴 Rig');
    if (!e.makes) return { open: go(() => this.openCreatureRig(e.creature, e.title)), title: `Open ${e.title} on the Rig`, acts: [rig] };
    return {
      open: go(() => this.openCreature(e.creature)),
      title: `Open ${e.title} as an object (made once from its figure: re-skin it, give it parts and physics)`,
      acts: [el('button', { 'data-act': 'copy', title: `Another object made from ${e.title}`, onclick: go(() => this.openCreature(e.creature, { fresh: true })) }, '＋ New copy'), rig],
    };
  }
  /**
   * A creature opened in 📦 Objects: the object made from it before, else made now (objects/creatures.js
   * saveCreatureObject: its figure's mesh baked, rigged when four-legged), selected. fresh: another one made.
   * → its entry.
   */
  async openCreature(pick, { fresh = false } = {}) {
    const C = await import('../objects/creatures.js');
    const S = this.objects();
    const all = await S.list().catch(() => []);
    let E = fresh ? null : C.creatureEntry(all, pick);
    if (!E) {
      // (its picture as the module draws one; none where it cannot be drawn)
      const thumb = typeof document !== 'undefined' ? async (root) => { try { return await (await import('./modelLibraryUi.js')).renderThumb(root); } catch { return undefined; } } : null;
      const R = await C.saveCreatureObject(S, pick, { entries: all, thumb });
      E = R.entry;
      this.toast(`${E.name}: made an object from its figure${R.rigged ? `, rigged (moves as a ${E.rig.like})` : ''}`);
    }
    await this.ed?.selectObject?.(E.id);
    return E;
  }
  /** A creature (a human: the Rig's man) opened on the Rig. */
  async openCreatureRig(pick, label) {
    const C = await import('../objects/creatures.js');
    const target = C.creatureRigTarget(pick);
    if (!target || !this.ed) return;
    if (pick === C.HUMAN_PICK) return this.ed.setMode('rig', { kind: 'human' });
    await this.ed.setMode('rig', target);
    this.ed.topBar?.setSelection?.('rig', label);
  }
  /** One of the Rig's other things opened on it. */
  async openRig(e) {
    const ed = this.ed, O = await import('../rig/objects.js');
    const { getEntry } = await import('../models/modelLibrary.js');
    // (WP-F: every card the one way, as the Rig's Object list: rig/rigItems.js rigPickTarget)
    const pick = e.rig.pick ?? (e.rig.entry ? `obj:${e.rig.entry}` : e.rig.creature || e.rig.kind || null);
    const target = (await import('../rig/rigItems.js')).rigPickTarget(pick, { getEntry, forEntry: O.rigTargetForEntry, forCreature: O.rigTargetForCreature });
    if (target && !target.standIn && !target.bench) {
      ed.setRigKind?.(target.kind, true);
      return ed.setMode('rig', { kind: target.kind });
    }
    await ed.setMode('rig', target);
    ed.topBar?.setSelection?.('rig', e.rig.label);
  }
  async openDialog(kind, o = {}) {
    if (kind === 'object') await this.refreshObjectName();
    const { showOpenDialog } = await import('./openDialog.js');
    return showOpenDialog(this.sourceOf(kind), o);
  }
  async refreshObjectName() {
    const id = this.ed?.objectId;
    this.objectName = id ? (await this.objects().get(id).catch(() => null))?.name ?? null : null;
  }

  /** New …: the module's own + New. */
  newItem(kind) {
    const ed = this.ed;
    if (kind === 'agent') return ed.newAgent(ensureLibrary(this.storage));
    if (kind === 'group') return ed.newGroup(ensureGroups(this.storage));
    if (kind === 'object') return ed.newObject();
    return ed.setMode('story').then(() => ed.stages?.story?.create?.());
  }

  /** The File section of a module's picker (editor.js toggleMenu: rigMenu, groupsMenu, objectsMenu, storyMenu). */
  menu(kind, m, item, cur = this.current(kind)) {
    const K = ITEM_KINDS[kind];
    if (kind === 'object') this.objectName = cur;
    const box = el('div', { class: 'libFile', 'data-kind': kind });
    box.append(
      el('h4', {}, `File · ${K.label}s`),
      item(`New ${K.label.toLowerCase()}…`, () => this.newItem(kind), '', `A new ${K.label.toLowerCase()} in the library`),
      item('Open…  Ctrl+O', () => this.openDialog(kind), '', `${K.label}s: the examples, yours, or a ${K.ext} of your own; or drop one on the page`),
      ...(cur ? [item(`Export “${cur}”…  Ctrl+S`, () => this.exportItems(kind, cur), '', `${cur} as ${itemFileName(kind, cur)}, what it needs with it`)] : []),
      item(`Export all ${K.plural}…`, () => this.exportItems(kind, null), '', `Every ${K.label.toLowerCase()} of your library, as one file`),
      item('Import…', () => this.importPick(kind), '', `${an(K.label)[0].toUpperCase()}${an(K.label).slice(1)} ${K.ext} (or an older JSON) into the library: names taken are asked about`),
    );
    m.append(box);
  }

  /** Ctrl+O, Ctrl+S in a module (editor.js key). → handled. */
  key(kind, e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
    if (e.code === 'KeyO') {
      e.preventDefault();
      this.openDialog(kind);
      return true;
    }
    if (e.code === 'KeyS') {
      e.preventDefault();
      (kind === 'object' ? this.refreshObjectName() : Promise.resolve()).then(() => this.exportItems(kind));
      return true;
    }
    return false;
  }

  toast(t) {
    if (typeof document === 'undefined') return;
    notify(t);
  }
}
