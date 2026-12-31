/**
 * The assistant's library-file tools (PLAN3 FW; editor/assistantTools.js's table, its "library files" part):
 * the examples of a kind listed (listExamples), one opened into its library (openExample), an item as
 * its file (exportItem) and a file taken in (importItem), through the File menus' own code
 * (editor/libraryFileMenu.js, files/libraryFiles.js). The two edits are previewed (what would come
 * in, what would be renamed or replaced) and applied as one undo step over every library they touch
 * (the agents, groups, stories, clips, the archetypes' adjustments, and the objects they bring:
 * assistantApi.js's 'items' library). duplicate (WP-DUPLICATE): the item's own file (or a built-in's), its main item
 * named "<name> (copy)" with a fresh id (editor/libraryFileMenu.js copyText), taken in the same way.
 */
import { readItemFile, applyImport, ITEM_KINDS, nameOf, objectRecord, resolveItemFiles, hasFileRefs } from '../files/libraryFiles.js';
import { LibraryFileMenu } from './libraryFileMenu.js';

const words = (q) => String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean);

/** The edits of the libraries (their own undo entry: assistantApi.js target, putter). */
export const LIBRARY_FILE_EDITS = { openExample: 'items', importItem: 'items', duplicate: 'items' };

/** The File menus' code (the editor's, else one of the assistant's own: its storage). */
export function filesOf(api) {
  return (api.libraryFiles ??= api.ed?.libraryFiles ?? new LibraryFileMenu(api.ed, { storage: api.o?.storage }));
}

/**
 * What the 'items' edits change, as their target (assistantApi.js target): the libraries ({ agents,
 * groups, stories, clips, animSets }) and the objects the file names (their records, files inside:
 * an undo puts them back), the object entries beside (for the clashes).
 */
export async function itemsTarget(api, args, live) {
  const LF = filesOf(api);
  const L = await LF.libs();
  // (duplicate: a name, no id: the item's copy as a file, WP-DUPLICATE)
  const text = args?.json ?? (args?.id && args?.kind ? await LF.exampleText(args.kind, args.id).catch(() => null) : args?.name && args?.kind ? (await LF.copyText(args.kind, args.name).catch(() => null))?.text ?? null : null);
  let names = new Set();
  try {
    const R = readItemFile(text, { want: args?.kind ?? null });
    const objs = [...(R.kind === 'object' ? R.items : []), ...R.deps.objects];
    names = new Set(objs.flatMap((o) => [o.id, nameOf('object', o)]));
  } catch {
    /* (the plan says what is wrong) */
  }
  const objects = {};
  const S = LF.objects();
  for (const e of L.objects) if (names.has(e.id) || names.has(e.name)) objects[e.id] = objectRecord(e, await S.files(e.id));
  return { lib: { agents: L.agents, groups: L.groups, stories: L.stories, clips: L.clips, animSets: L.animSets, objects }, entries: L.objects, text, live };
}

/**
 * The 'items' library put in place (undo, redo, apply): its libraries saved and the modules read
 * again; the objects it manages (before's and after's) written or taken out of the store.
 */
export function itemsPutter(api, { before, after }) {
  const LF = filesOf(api);
  const managed = new Set([...Object.keys(before?.objects ?? {}), ...Object.keys(after?.objects ?? {})]);
  return async (v) => {
    const { objectOfRecord } = await import('../files/libraryFiles.js');
    const S = LF.objects();
    for (const id of managed) {
      await S.remove(id).catch(() => {});
      const rec = v.objects?.[id];
      if (rec) {
        const o = objectOfRecord(rec);
        await S.putFiles(o.entry.id, o.files);
        await S.save(o.entry);
      }
    }
    await LF.put({ agents: v.agents, groups: v.groups, stories: v.stories, clips: v.clips, animSets: v.animSets, objects: { put: [], remove: [] } });
  };
}

export const libraryFileMethods = {
  async listExamples({ kind, query } = {}) {
    // (no kind: every kind's, in short)
    if (!kind) {
      const out = {};
      for (const k of ['scene', ...Object.keys(ITEM_KINDS)]) out[k] = (await libraryFileMethods.listExamples.call(this, { kind: k, query })).examples.map((e) => e.id);
      return { examples: out, note: 'listExamples { kind } gives each one’s title, category, summary.' };
    }
    const I = kind === 'scene' ? await this.ed.files?.examplesIndex?.() : await filesOf(this).examplesIndex(kind);
    const W = words(query);
    const list = (I?.projects ?? []).filter((e) => e.page !== 'rig.html').filter((e) => W.every((w) => `${e.title} ${e.summary ?? ''} ${e.category ?? ''} ${e.id}`.toLowerCase().includes(w)));
    return { kind, examples: list.map((e) => ({ id: e.id, title: e.title, category: e.category, ...(e.summary ? { summary: e.summary } : {}) })), categories: I?.categories ?? [], note: kind === 'scene' ? 'A scene example opens with loadScene (its file) or File › Open….' : 'openExample { kind, id } takes one into its library.' };
  },
  async exportItem({ kind = null, name, all = false } = {}) {
    const LF = filesOf(this);
    // (no kind: the module open's (the Rig: agents), else the agents)
    kind ??= { rig: 'agent', groups: 'group', objects: 'object', story: 'story' }[this.ed?.mode] ?? 'agent';
    if (kind === 'object' && !name && !all) await LF.refreshObjectName();
    // (no name and none selected: the whole library of the kind)
    const n = all ? null : name ?? LF.current(kind);
    const file = await LF.fileOf(kind, n ? [n] : null);
    const { itemFileName } = await import('../files/libraryFiles.js');
    return { fileName: n ? itemFileName(kind, n) : `all-${ITEM_KINDS[kind].plural}${ITEM_KINDS[kind].ext}`, file };
  },
};

/** The plan of both edits: the file read, put into the libraries (the target's copy, or the real ones). */
async function importPlan(api, a, T, label) {
  if (!T.text) throw new Error(a.id ? `No ${a.kind} example "${a.id}" (listExamples lists them).` : 'No file given (json).');
  const R = readItemFile(T.text, { want: a.kind ?? null });
  // (an example's meshes kept in the project library: fetched in, as the File menu does)
  if (hasFileRefs(R)) {
    const LF = filesOf(api);
    await resolveItemFiles(R, LF.loadFile ? { load: LF.loadFile } : {});
  }
  const A = applyImport(R, { ...T.lib, objects: T.entries }, a.onClash ?? {});
  for (const k of ['agents', 'groups', 'stories', 'clips', 'animSets']) if (A[k]) T.lib[k] = A[k];
  for (const id of A.objects.remove) delete T.lib.objects[id];
  for (const o of A.objects.put) T.lib.objects[o.entry.id] = objectRecord(o.entry, o.files);
  const moved = A.added.filter((x) => x.how !== 'same' && x.how !== 'skipped');
  const how = (x) => `${ITEM_KINDS[x.kind].icon} ${x.as}${x.how === 'renamed' ? ` (renamed from ${x.name})` : x.how === 'replaced' ? ' (replacing yours)' : ''}`;
  const main = A.main[0] ?? (R.items[0] ? nameOf(R.kind, R.items[0]) : null);
  return {
    summary: `${label} ${R.name}: ${moved.length ? moved.map(how).join(', ') : 'all of it in the libraries already (nothing changes)'}`,
    result: { kind: R.kind, added: A.added, selected: main },
    // (applied: its first item selected in its module, as the File menu does)
    afterApply: () => filesOf(api).select(R.kind, main),
  };
}

export const libraryFilePlans = {
  openExample(a, T) {
    return importPlan(this, a, T, 'Open the example');
  },
  importItem(a, T) {
    return importPlan(this, { ...a, json: undefined }, T, 'Import');
  },
  /** (WP-DUPLICATE) ⧉ Duplicate: the copy taken in (what it carries that is there already: kept), opened. */
  duplicate(a, T) {
    if (!['agent', 'group', 'object'].includes(a.kind)) throw new Error('kind: agent, group or object (a scene: File › ⧉ Duplicate…).');
    if (!T.text) throw new Error(`No ${a.kind} "${a.name}" to duplicate (yours or an example's: listExamples).`);
    return importPlan(this, { kind: a.kind, onClash: { default: 'skip' } }, T, '⧉ Duplicate');
  },
};
