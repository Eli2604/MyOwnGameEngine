/**
 * Library files (PLAN3 FW): an agent, a group, an object or a story as a file of its own, as a scene
 * is one (files/sceneFile.js): exported, imported, opened from the examples, dropped on the page.
 * One format and one code path for the four modules (the Rig's agents, 👥 Groups, 📦 Objects, the
 * Story); the browser's side (the File menu, the Open dialog, the clash dialog) is
 * editor/libraryFileMenu.js, the examples are made from the code by scripts/scenes.mjs.
 *
 *   <name>.agent.json | <name>.group.json | <name>.object.json | <name>.story.json
 *   {
 *     "format": "fireSim.item", "version": 1,
 *     "kind": "agent" | "group" | "object" | "story",
 *     "name": "Lena", "description": "…",
 *     "agents": [ … ]  |  "groups": [ … ]  |  "objects": [ … ]  |  "stories": [ … ]
 *                                  the item (or every item of the library: Export all), as its
 *                                  library keeps it (ai/agents.js normalizeAgent, ai/groups.js
 *                                  normalizeGroup, story/story.js, objects/modelLibrary.js entries
 *                                  with their files inside: base64, as the model library's file)
 *     "deps": {                    what it needs that is not built in, carried with it:
 *       "agents": [ … ],           a group's members, a story's people (talk `with`, its groups')
 *       "groups": [ … ],           a story's groups (its conditions name them)
 *       "objects": [ … ],          an agent's props, a story's objects (by id or name), files inside
 *       "clips": { "clips": {…}, "disciplines": {…} }
 *                                  the custom clips its agents name (skill-tree node clips…: ai/customAnims.js)
 *       "animSets": { archetype: {…} }  its agents' archetypes' clip adjustments
 *     }
 *   }
 *
 * A sculpt (ai/archetypes.js SCULPTS) is a built-in key; a face, a groom, garments (looks.cloth),
 * marks and a body are the agent's own data: they travel inside him.
 *
 * The repo's object examples (public/examples/objects/) do not carry their meshes: each file of theirs
 * is a reference to the project's 📦 Objects library, where the same file is kept once:
 *   { "name": "object.glb", "type": "model/gltf-binary", "size": 44364, "url": "library/objects/creatures/animals/adder/object.glb" }
 * (the url from the site's root). readItemFile keeps the url; resolveItemFiles fetches the files in
 * (the Open dialog, the examples, the assistant's openExample do). A file exported from the editor
 * carries its files inside (base64): it is whole wherever it goes. Files with the data inside read as before.
 *
 * Older files still read (readItemFile): the Groups' Export JSON ({ kind: 'fireSim.groups' }, its
 * members' agentDef taken out as deps.agents), a story as the Story page exported it (bare), the
 * model library's file (fireSim.modelLibrary), the Rig's library export ({ kind: 'fireSim.library',
 * agents, custom, animSets }), a project's library.json, a bare agent.
 *
 * On import an item whose name is taken by a different one is a clash: replace it, keep both (the
 * file's renamed: "Lena 2"; the groups and stories of the file that name it follow), or skip it
 * (yours kept); an identical one is no clash. Clips merge by id (the file's over yours).
 *
 * No DOM, no three.js (the tests and scripts/scenes.mjs use it in node).
 */
import { normalizeAgent, uniqueName as uniqueAgentName, KINDS as AGENT_KINDS } from '../ai/agents.js';
import { normalizeGroup, uniqueGroupName, GROUP_KINDS, formationSlots } from '../ai/groups.js';
import { normalizeEntry, libraryToJson, libraryFromJson, LIBRARY_FORMAT, newId as newObjectId, toBase64 } from '../objects/modelLibrary.js';
import { normalizeNodes } from '../story/story.js';
import { objectPath, objectFolder, folderLabel } from '../objects/libraryIds.js';

export const ITEM_FORMAT = 'fireSim.item';
export const ITEM_VERSION = 1;
/** The kinds: their list key (in a file, in deps), their file extension, what to call them. */
export const ITEM_KINDS = {
  agent: { key: 'agents', ext: '.agent.json', label: 'Agent', plural: 'agents', module: 'rig', icon: '🧍' },
  group: { key: 'groups', ext: '.group.json', label: 'Group', plural: 'groups', module: 'groups', icon: '👥' },
  object: { key: 'objects', ext: '.object.json', label: 'Object', plural: 'objects', module: 'objects', icon: '📦' },
  story: { key: 'stories', ext: '.story.json', label: 'Story', plural: 'stories', module: 'story', icon: '📖' },
};
export const KIND_NAMES = Object.keys(ITEM_KINDS);
/** The examples of each kind: public/examples/<dir>/ (its index.json, its files, their thumbnails). */
export const KIND_DIRS = { agent: 'agents', group: 'groups', object: 'objects', story: 'stories' };
export const KIND_INDEX_FORMAT = 'fireSim.itemExamples';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const CUSTOM_PREFIX = 'c_';

/** A file name for an item: its name, plain, with its kind's extension (Lena → lena.agent.json). */
export function itemFileName(kind, name) {
  const base =
    String(name ?? kind)
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || kind;
  return base + ITEM_KINDS[kind].ext;
}
/** The kind a file's name says (x.group.json → 'group'), or null. */
export function kindOfFileName(name) {
  const n = String(name ?? '').toLowerCase();
  return KIND_NAMES.find((k) => n.endsWith(ITEM_KINDS[k].ext)) ?? null;
}

/* ------------------------------------------------------------------ an item's name, its normal form */

/** An item's name (an object's entry: its name; a group, a story: theirs). */
export const nameOf = (kind, it) => String(kind === 'object' ? it?.name ?? it?.entry?.name ?? '' : it?.name ?? '');

/** A story made sound: its lists there (nodes, edges, conversations). Throws when it is not one. */
export function normalizeStory(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.nodes) || !Array.isArray(s.edges)) throw new Error('Not a story (no nodes and edges)');
  const o = clone(s);
  o.id = typeof o.id === 'string' && o.id ? o.id : `st${Math.random().toString(36).slice(2, 9)}`;
  o.name = String(o.name || 'A story').slice(0, 80);
  o.conversations = Array.isArray(o.conversations) ? o.conversations : [];
  return normalizeNodes(o); // (a movie node's movie: story/story.js movieOf)
}

/** An object as a file keeps it: its entry with its files inside (base64; objects/modelLibrary.js libraryToJson's). */
export function objectRecord(entry, files = []) {
  const map = new Map();
  for (const f of files ?? []) map.set(`${entry.id}/${f.name}`, f.data);
  const e = normalizeEntry(entry);
  return libraryToJson([e], map).entries[0];
}
/** An object's record read back: { entry, files: [{ name, data: Uint8Array }] }. */
export function objectOfRecord(rec) {
  const { entries, files } = libraryFromJson({ format: LIBRARY_FORMAT, version: 1, entries: [rec] });
  const e = entries[0];
  return { entry: e, files: e.files.filter((f) => files.has(`${e.id}/${f.name}`)).map((f) => ({ name: f.name, data: files.get(`${e.id}/${f.name}`) })) };
}

function normalizeItem(kind, it) {
  if (kind === 'agent') return normalizeAgent(it);
  if (kind === 'group') {
    // (its agents travel in deps.agents: a member's own copy taken out of it)
    const g = normalizeGroup(it);
    for (const m of g.members) delete m.agentDef;
    return g;
  }
  if (kind === 'story') return normalizeStory(it);
  if (kind === 'object') {
    if (!it || typeof it !== 'object') throw new Error('Not an object');
    const e = normalizeEntry(it);
    return {
      ...e,
      files: e.files.map((f) => {
        const q = (it.files ?? []).find((x) => x.name === f.name);
        // (a file kept elsewhere: its url; resolveItemFiles fetches it)
        return !q?.data && typeof q?.url === 'string' && q.url ? { ...f, url: q.url } : { ...f, data: q?.data ?? null };
      }),
    };
  }
  throw new Error(`No kind "${kind}"`);
}

/* ------------------------------------------------------------------ files kept elsewhere (the repo's examples) */

/** The URL (from the site's root) of a file of an object of the project's library (public/library/objects/<id>/<name>; its id its path there). */
export const projectFileUrl = (id, name) => `library/objects/${objectPath(id)}/${encodeURIComponent(name)}`;

/** An object's record with its files as references (url, no data): the repo's examples, their meshes kept once in the project library. */
export function referenceFiles(rec, urlOf = projectFileUrl) {
  return { ...rec, files: (rec.files ?? []).map(({ data, url, ...f }) => ({ ...f, url: urlOf(rec.id, f.name) })) };
}

/** Does a read file (readItemFile's) name files it does not carry? */
export const hasFileRefs = (R) => [...(R?.kind === 'object' ? R.items : []), ...(R?.deps?.objects ?? [])].some((o) => (o.files ?? []).some((f) => !f.data && f.url));

/** A URL fetched as bytes (the browser's fetch, from the page). */
async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/**
 * The files a read file names by url fetched into it (its objects' and its deps' objects'), in place.
 * load(url, { id, name }) → Uint8Array (default: fetch). → R. Throws when one cannot be read.
 */
export async function resolveItemFiles(R, { load = fetchBytes } = {}) {
  const jobs = [];
  for (const o of [...(R?.kind === 'object' ? R.items : []), ...(R?.deps?.objects ?? [])])
    for (const f of o.files ?? [])
      if (!f.data && f.url)
        jobs.push(
          (async () => {
            let u8;
            try {
              u8 = await load(f.url, { id: o.id, name: f.name });
            } catch (e) {
              throw new Error(`${nameOf('object', o)}: its file ${f.name} could not be read (${e?.message ?? e})`);
            }
            f.data = toBase64(u8);
            delete f.url;
          })(),
        );
  await Promise.all(jobs);
  return R;
}

/* ------------------------------------------------------------------ what an item needs (its deps) */

function stringsIn(v, out = new Set()) {
  if (typeof v === 'string') out.add(v);
  else if (Array.isArray(v)) for (const x of v) stringsIn(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) stringsIn(x, out);
  return out;
}

/**
 * What items need of the libraries (lib: { agents, groups, clips: the custom clip library
 * ({ clips, disciplines }), animSets, objects: the object entries ([{ id, name }]) }): the agents, the
 * groups, the object ids, the clips and the archetypes' adjustments. → { agents, groups, objectIds, clips, animSets }
 * (their own kind's not counted: a group's deps are not groups).
 */
export function depsOf(kind, items, lib = {}) {
  const agents = new Map(), groups = new Map(), objectIds = new Set();
  const addAgent = (name) => {
    if (agents.has(name)) return;
    const A = (lib.agents ?? []).find((a) => a.name === name);
    if (A) agents.set(name, normalizeAgent(A));
  };
  const addGroup = (G) => {
    if (!G || groups.has(G.name)) return;
    groups.set(G.name, G);
    for (const m of G.members ?? []) if (m.agent) m.agentDef ? agents.has(m.agent) || agents.set(m.agent, normalizeAgent(m.agentDef)) : addAgent(m.agent);
  };
  const objectsNamed = (strings) => {
    for (const e of lib.objects ?? []) if (strings.has(e.id) || strings.has(e.name)) objectIds.add(e.id);
  };
  if (kind === 'group') for (const G of items) for (const m of G.members ?? []) if (m.agent) addAgent(m.agent);
  if (kind === 'story') {
    for (const S of items) {
      const named = stringsIn(S);
      for (const G of lib.groups ?? []) if (named.has(G.name) || named.has(G.id)) addGroup(normalizeGroup(G));
      // (the people it talks with: a talk node's, a conversation's `with`; '*' is anyone)
      const people = [...(S.nodes ?? []).map((n) => n.with), ...(S.conversations ?? []).map((c) => c.with)].filter((w) => w && w !== '*');
      for (const w of people) addAgent(w);
      objectsNamed(named);
    }
  }
  // (the agents': the items themselves when they are agents, else those found)
  const people = kind === 'agent' ? items : [...agents.values()];
  for (const A of people) for (const p of A.props ?? []) objectIds.add(p.object);
  // their custom clips (any id of the clip library named in them: their skill-tree nodes' clips…)
  const clipLib = lib.clips ?? {};
  const clips = {}, disciplines = {};
  for (const A of people) {
    const named = stringsIn(A);
    for (const [id, c] of Object.entries(clipLib.clips ?? {})) if (id.startsWith(CUSTOM_PREFIX) && named.has(id)) clips[id] = clone(c);
  }
  for (const c of Object.values(clips)) {
    const d = c?.skill?.discipline;
    if (d && clipLib.disciplines?.[d]) disciplines[d] = clone(clipLib.disciplines[d]);
  }
  const animSets = {};
  for (const A of people) if (A.archetype && lib.animSets?.[A.archetype]) animSets[A.archetype] = clone(lib.animSets[A.archetype]);
  if (kind === 'agent') for (const A of items) agents.delete(A.name);
  return {
    agents: [...agents.values()],
    groups: kind === 'group' ? [] : [...groups.values()].map((g) => normalizeItem('group', g)),
    objectIds: [...objectIds].filter((id) => (lib.objects ?? []).some((e) => e.id === id)),
    clips: Object.keys(clips).length ? { clips, disciplines } : null,
    animSets: Object.keys(animSets).length ? animSets : null,
  };
}

/* ------------------------------------------------------------------ a file written */

/**
 * An item file. items: the kind's items (an object: { ...entry, files with data }, objectRecord's);
 * deps: { agents, groups, objects (records), clips, animSets } (depsOf's, the objects read in).
 * o: { name (default: the one item's, else "All <plural>"), description }.
 */
export function toItemFile(kind, items, deps = {}, { name = null, description = null } = {}) {
  const K = ITEM_KINDS[kind];
  if (!K) throw new Error(`No kind "${kind}" (one of ${KIND_NAMES.join(', ')})`);
  const list = (items ?? []).map((it) => normalizeItem(kind, it));
  if (!list.length) throw new Error(`No ${K.plural} to export`);
  const f = { format: ITEM_FORMAT, version: ITEM_VERSION, kind };
  f.name = String(name ?? (list.length === 1 ? nameOf(kind, list[0]) : `All ${K.plural}`));
  if (description) f.description = String(description);
  f[K.key] = list;
  const d = {};
  if (deps.agents?.length && kind !== 'agent') d.agents = deps.agents.map((a) => normalizeItem('agent', a));
  if (deps.groups?.length && kind !== 'group') d.groups = deps.groups.map((g) => normalizeItem('group', g));
  if (deps.objects?.length && kind !== 'object') d.objects = deps.objects.map((o) => normalizeItem('object', o));
  if (deps.clips && Object.keys(deps.clips.clips ?? {}).length) d.clips = { clips: clone(deps.clips.clips), disciplines: clone(deps.clips.disciplines ?? {}) };
  if (deps.animSets && Object.keys(deps.animSets).length) d.animSets = clone(deps.animSets);
  if (Object.keys(d).length) f.deps = d;
  return f;
}
/** The file's text (indented a little: read by people too). */
export const itemFileText = (f) => JSON.stringify(f, null, 1) + '\n';

/* ------------------------------------------------------------------ a file read */

/** What a file holds, from its JSON: 'agent' | 'group' | 'object' | 'story' | 'scene' | 'library' | 'clips' | null. */
export function detectKind(d) {
  if (!d || typeof d !== 'object') return null;
  if (d.format === ITEM_FORMAT) return ITEM_KINDS[d.kind] ? d.kind : null;
  if (d.format === 'fireSim.scene' || d.format === 'fireSim.project') return 'scene';
  if (d.format === LIBRARY_FORMAT) return 'object';
  if (d.kind === 'fireSim.groups') return 'group';
  if (d.kind === 'fireSim.library' && (Array.isArray(d.agents) || d.custom)) return 'agent';
  if (d.format === 'fireSim.library') return 'library';
  if (d.kind === 'fireSim.clips') return 'clips';
  if (Array.isArray(d.nodes) && Array.isArray(d.edges)) return 'story';
  if (Array.isArray(d)) return d.length && d.every((g) => g && Array.isArray(g.members)) ? 'group' : null;
  if (GROUP_KINDS[d.kind] && Array.isArray(d.members)) return 'group';
  if (AGENT_KINDS.includes(d.kind) && typeof d.name === 'string' && ('archetype' in d || 'looks' in d || 'dog' in d || 'animal' in d || 'vehicle' in d)) return 'agent';
  if (d.scene && (d.scene.objects || d.scene.zones)) return 'scene';
  if (Array.isArray(d.objects) && d.world) return 'scene';
  return null;
}

/**
 * A file's text (or its JSON) read: → { kind, name, description, items, deps: { agents, groups,
 * objects, clips, animSets }, from } (from: 'item', or the older file it was: 'groups', 'story',
 * 'modelLibrary', 'rigLibrary', 'library', 'agent'). want: the kind expected (a project's library.json:
 * which of its lists is the item). Throws with a reason when it is not one (a scene file: err.kind 'scene').
 */
export function readItemFile(text, { want = null } = {}) {
  let d;
  try {
    d = typeof text === 'string' ? JSON.parse(text) : clone(text);
  } catch (e) {
    throw new Error(`Not a library file (not JSON: ${e.message})`);
  }
  let kind = detectKind(d);
  const deps = { agents: [], groups: [], objects: [], clips: null, animSets: null };
  const out = (kind, items, from, name = null, description = null) => {
    const K = ITEM_KINDS[kind];
    const list = items.map((it) => normalizeItem(kind, it));
    if (!list.length) throw new Error(`No ${K.plural} in that file`);
    return { kind, name: name ?? (list.length === 1 ? nameOf(kind, list[0]) : `${list.length} ${K.plural}`), description, items: list, deps, from };
  };
  if (kind === 'scene') {
    const e = new Error('That is a scene file: File › Open… in the Scene opens it');
    e.kind = 'scene';
    throw e;
  }
  if (!kind) throw new Error(`Not an agent, group, object or story file${d?.format ? ` (format ${JSON.stringify(d.format)})` : ''}`);
  if (want && kind !== want && kind !== 'library') {
    const e = new Error(`That is ${/^[aeio]/.test(kind) ? 'an' : 'a'} ${kind} file, not ${/^[aeio]/.test(want) ? 'an' : 'a'} ${want}'s`);
    e.kind = kind;
    throw e;
  }
  // (the agents a group carries in its members: taken out into deps.agents)
  const takeDefs = (groups) => {
    for (const g of groups) for (const m of g?.members ?? []) if (m?.agentDef && !deps.agents.some((a) => a.name === m.agent)) deps.agents.push(normalizeAgent({ ...m.agentDef, name: m.agent }));
  };
  if (d.format === ITEM_FORMAT) {
    if (!Number.isInteger(d.version) || d.version < 1) throw new Error('Not a library file (no version)');
    if (d.version > ITEM_VERSION) throw new Error(`A newer ${kind} file (version ${d.version}; this editor reads up to ${ITEM_VERSION})`);
    const D = d.deps ?? {};
    deps.agents = (D.agents ?? []).map((a) => normalizeAgent(a));
    deps.groups = (D.groups ?? []).map((g) => normalizeItem('group', g));
    deps.objects = (D.objects ?? []).map((o) => normalizeItem('object', o));
    if (D.clips?.clips && Object.keys(D.clips.clips).length) deps.clips = { clips: clone(D.clips.clips), disciplines: clone(D.clips.disciplines ?? {}) };
    if (D.animSets && Object.keys(D.animSets).length) deps.animSets = clone(D.animSets);
    const items = d[ITEM_KINDS[kind].key] ?? (d.item ? [d.item] : []);
    if (kind === 'group') takeDefs([...items, ...(D.groups ?? [])]);
    return out(kind, Array.isArray(items) ? items : [items], 'item', d.name ?? null, d.description ?? null);
  }
  if (kind === 'group') {
    const list = Array.isArray(d) ? d : Array.isArray(d.groups) ? d.groups : [d];
    takeDefs(list);
    return out('group', list, 'groups');
  }
  if (kind === 'story') return out('story', [d], 'story');
  if (kind === 'object') {
    const J = libraryFromJson(d);
    return out('object', J.entries.map((e) => objectRecord(e, e.files.filter((f) => J.files.has(`${e.id}/${f.name}`)).map((f) => ({ name: f.name, data: J.files.get(`${e.id}/${f.name}`) })))), 'modelLibrary');
  }
  if (kind === 'agent' && d.kind === 'fireSim.library') {
    const custom = d.custom ?? {};
    if (Object.keys(custom.clips ?? {}).length) deps.clips = { clips: clone(custom.clips), disciplines: clone(custom.disciplines ?? {}) };
    if (d.animSets && Object.keys(d.animSets).length) deps.animSets = clone(d.animSets);
    return out('agent', d.agents ?? [], 'rigLibrary');
  }
  if (kind === 'agent') return out('agent', [d], 'agent');
  if (kind === 'library') {
    // (a project's library.json: its agents, groups, stories, clips; the kind asked for the item, the rest its deps)
    const k = want ?? ['agent', 'group', 'story'].find((q) => d[ITEM_KINDS[q].key]?.length);
    if (!k || !d[ITEM_KINDS[k].key]?.length) throw new Error(`No ${want ? ITEM_KINDS[want].plural : 'agents, groups or stories'} in that library file`);
    if (k !== 'agent') deps.agents = (d.agents ?? []).map((a) => normalizeAgent(a));
    if (k !== 'group') deps.groups = (d.groups ?? []).map((g) => normalizeItem('group', g));
    if (k === 'group') takeDefs(d.groups);
    if (d.clips?.clips && Object.keys(d.clips.clips).length) deps.clips = { clips: clone(d.clips.clips), disciplines: clone(d.clips.disciplines ?? {}) };
    if (d.animSets && Object.keys(d.animSets).length) deps.animSets = clone(d.animSets);
    return out(k, d[ITEM_KINDS[k].key], 'library');
  }
  throw new Error(`Not an agent, group, object or story file`);
}

/* ------------------------------------------------------------------ into the libraries: clashes */

/** Two items the same (as their libraries keep them: a story's or a group's id aside, an object's dates and thumb aside). */
function sameItem(kind, a, b) {
  const strip = (x) => {
    const o = normalizeItem(kind, x);
    if (kind === 'group' || kind === 'story') delete o.id;
    if (kind === 'object') {
      for (const k of ['id', 'created', 'thumb', 'rev']) delete o[k];
      o.files = o.files.map(({ name, size }) => ({ name, size }));
    }
    return o;
  };
  try {
    return same(strip(a), strip(b));
  } catch {
    return false;
  }
}

/**
 * The clashes an import would meet: [{ kind, name, dep }] (an item of the file whose name the
 * library has, a different one). lib: { agents, groups, stories, objects (entries) }.
 */
export function clashesOf(R, lib = {}) {
  const out = [];
  const look = (kind, list, dep) => {
    const have = lib[ITEM_KINDS[kind].key] ?? [];
    for (const it of list ?? []) {
      const n = nameOf(kind, it);
      const mine = have.find((q) => nameOf(kind, q) === n || (kind === 'object' && q.id === it.id && n.toLowerCase() === nameOf(kind, q).toLowerCase()));
      if (mine && !sameItem(kind, mine, it)) out.push({ kind, name: n, dep });
    }
  };
  look(R.kind, R.items, false);
  for (const k of KIND_NAMES) if (k !== R.kind) look(k, R.deps[ITEM_KINDS[k].key], true);
  return out;
}
export const clashKey = (c) => `${c.kind}:${c.name}`;

/**
 * A file's items put into the libraries. lib: { agents, groups, stories, objects (entries),
 * clips ({ clips, disciplines }), animSets } (left as they are: copies made). choose: what to do
 * with a clash: 'replace' | 'rename' | 'skip', or { [clashKey]: one of them } (default: the
 * file's own item renamed, a dependency skipped: yours kept). →
 *   { agents, groups, stories, clips, animSets   the libraries as they are to be kept (null: unchanged),
 *     objects: { put: [{ entry, files }], remove: [ids] }   the object store's changes,
 *     added: [{ kind, name, as, dep, how }]       what came in (as: its name now; how: 'new' | 'same' | 'replaced' | 'renamed' | 'skipped'),
 *     main: [names]                               the file's own items as they are called now }
 */
export function applyImport(R, lib = {}, choose = {}) {
  const pick = (c) => (typeof choose === 'string' ? choose : choose[clashKey(c)] ?? (typeof choose.default === 'string' ? choose.default : c.dep ? 'skip' : 'rename'));
  const L = {
    agents: clone(lib.agents ?? []),
    groups: clone(lib.groups ?? []),
    stories: clone(lib.stories ?? []),
    objects: clone(lib.objects ?? []),
  };
  const touched = new Set();
  const added = [];
  const renames = { agent: new Map(), group: new Map(), object: new Map() };
  const objects = { put: [], remove: [] };
  // the order: what others name first (objects, agents, groups), the file's own kind among them
  const order = ['object', 'agent', 'group', 'story'];
  const listOf = (k) => (k === R.kind ? R.items : R.deps[ITEM_KINDS[k].key] ?? []);
  const newName = (k, base) => {
    if (k === 'agent') return uniqueAgentName(L.agents, base);
    if (k === 'group') return uniqueGroupName(L.groups, base);
    const have = L[ITEM_KINDS[k].key];
    const taken = (n) => have.some((q) => nameOf(k, q).toLowerCase() === n.toLowerCase());
    if (!taken(base)) return base;
    for (let n = 2; ; n++) if (!taken(`${base} ${n}`)) return `${base} ${n}`;
  };
  for (const k of order) {
    const key = ITEM_KINDS[k].key;
    const have = L[key];
    for (const it0 of listOf(k)) {
      let it = clone(it0);
      const dep = k !== R.kind;
      // (what it names that was renamed on the way in)
      if (k === 'agent') for (const p of it.props ?? []) p.object = renames.object.get(p.object) ?? p.object;
      if (k === 'group') for (const m of it.members ?? []) if (m.agent && renames.agent.has(m.agent)) m.agent = renames.agent.get(m.agent);
      if (k === 'story') it = renameStrings(it, new Map([...renames.agent, ...renames.group, ...renames.object]));
      const n = nameOf(k, it);
      const i = have.findIndex((q) => nameOf(k, q) === n);
      let how = 'new';
      let as = n;
      if (i >= 0 && sameItem(k, have[i], it)) {
        how = 'same';
        if (k === 'object' && have[i].id !== it.id) renames.object.set(it.id, have[i].id);
      } else if (i >= 0) {
        const a = pick({ kind: k, name: n, dep });
        if (a === 'skip') how = 'skipped';
        else if (a === 'replace') {
          how = 'replaced';
          if (k === 'object') {
            // (its id kept: the scenes that place it find it)
            renames.object.set(it.id, have[i].id);
            it.id = have[i].id;
          }
          if ((k === 'group' || k === 'story') && have[i].id) it.id = have[i].id;
          have[i] = normalizeItem(k, it);
          if (k === 'object') (objects.remove.push(it.id), objects.put.push(objectOfRecord(it)));
        } else {
          how = 'renamed';
          as = newName(k, n);
          if (k === 'agent' || k === 'group') renames[k].set(n, as);
          it.name = as;
        }
      }
      if (how === 'new' || how === 'renamed') {
        if (k === 'object') {
          if (have.some((q) => q.id === it.id)) {
            const id = newObjectId(as);
            renames.object.set(it.id, id);
            it.id = id;
          }
          have.push(normalizeItem(k, it));
          objects.put.push(objectOfRecord(it));
        } else {
          if ((k === 'group' || k === 'story') && have.some((q) => q.id === it.id)) it.id = k === 'group' ? normalizeGroup({ ...it, id: undefined }).id : `st${Math.random().toString(36).slice(2, 9)}`;
          have.push(normalizeItem(k, it));
        }
      }
      if (how !== 'same' && how !== 'skipped') touched.add(key);
      added.push({ kind: k, name: n, as, dep, how });
    }
  }
  // clips by id (the file's over yours), the archetypes' adjustments where yours have none
  let clips = null;
  if (R.deps.clips) {
    const C = clone(lib.clips ?? { clips: {}, disciplines: {}, overrides: {} });
    C.clips = { ...(C.clips ?? {}), ...clone(R.deps.clips.clips) };
    C.disciplines = { ...(C.disciplines ?? {}), ...clone(R.deps.clips.disciplines ?? {}) };
    if (!same(C, lib.clips)) clips = C;
  }
  let animSets = null;
  if (R.deps.animSets) {
    const S = clone(lib.animSets ?? {});
    let ch = false;
    for (const [k, v] of Object.entries(R.deps.animSets)) if (!S[k]) (S[k] = clone(v)), (ch = true);
    if (ch) animSets = S;
  }
  return {
    agents: touched.has('agents') ? L.agents : null,
    groups: touched.has('groups') ? L.groups : null,
    stories: touched.has('stories') ? L.stories : null,
    clips,
    animSets,
    objects,
    added,
    main: added.filter((a) => !a.dep && a.how !== 'skipped').map((a) => a.as),
  };
}

/** Every string value equal to a key of map replaced by its value (a story naming a renamed agent, group or object). */
function renameStrings(v, map) {
  if (!map.size) return v;
  if (typeof v === 'string') return map.has(v) ? map.get(v) : v;
  if (Array.isArray(v)) return v.map((x) => renameStrings(x, map));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renameStrings(x, map)]));
  return v;
}

/* ------------------------------------------------------------------ the examples' index (one per kind) */

/** A kind's examples index (public/examples/<dir>/index.json) read: → { kind, categories, projects } (projects: its entries, as the Open dialog lists them). */
export function readKindIndex(json, kind = null) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  if (d?.format !== KIND_INDEX_FORMAT || !Array.isArray(d.items)) throw new Error('Not an examples index of library files');
  if (kind && d.kind !== kind) throw new Error(`The ${d.kind} examples, not the ${kind}'s`);
  return { kind: d.kind, categories: d.categories ?? [], projects: d.items };
}

/* ------------------------------------------------------------------ thumbnails (SVG, drawn from the item) */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SKIN = { light: '#e8c4a8', medium: '#c99a76', tan: '#a87650', dark: '#6b4630' };
const col = (c, d) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c : d);
const svg = (w, h, body, bg = '#1d2229') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>\n`;

/** An agent standing (a man in his clothes' colour, his skin, his hair; a dog, an animal, a vehicle as their shape). */
function agentPicture(A, w, h) {
  const a = normalizeAgent(A);
  const L = a.looks ?? {};
  if (a.kind === 'vehicle') {
    const p = col(a.vehicle?.paint, '#4a5a3a');
    return `<rect x="30" y="50" width="100" height="26" rx="6" fill="${p}"/><rect x="52" y="34" width="52" height="20" rx="5" fill="${p}" opacity="0.85"/><circle cx="55" cy="78" r="9" fill="#222"/><circle cx="108" cy="78" r="9" fill="#222"/>`;
  }
  if (a.kind === 'dog' || a.kind === 'animal') {
    const c = a.kind === 'dog' ? '#8a6a44' : col(a.animal?.coat, '#9a8a70');
    return `<ellipse cx="80" cy="60" rx="34" ry="14" fill="${c}"/><circle cx="118" cy="46" r="11" fill="${c}"/><rect x="54" y="66" width="6" height="20" fill="${c}"/><rect x="98" y="66" width="6" height="20" fill="${c}"/><path d="M46 56 L28 44" stroke="${c}" stroke-width="5"/>`;
  }
  const skin = SKIN[L.skin] ?? SKIN.medium;
  // (his clothes' colour: the outermost of his garments by patterns over his trunk, FEAT-273; none: the camouflage's)
  const top = (Array.isArray(L.cloth?.g) ? L.cloth.g : []).filter((g) => g?.col && !/trousers|cargo|breeches|shorts|skirt|boots|shoes|gloves|hat|cap|scarf|kerchief|belt/i.test(g.t ?? '')).at(-1);
  const cloth = col(top?.col, '#5b6347');
  const hair = L.hair === 'none' ? null : col(L.hairColour, '#3a2a1c');
  const tall = Math.max(0.85, Math.min(1.15, a.body?.height ?? 1));
  const y0 = h - 6 - 80 * tall;
  const s = (v) => +(y0 + v * tall).toFixed(1);
  const kit = a.kit?.primary && a.kit.primary !== 'none' ? `<path d="M96 ${s(36)} L120 ${s(20)}" stroke="#2a2a2a" stroke-width="4"/>` : '';
  return [
    `<rect x="64" y="${s(22)}" width="32" height="32" rx="6" fill="${cloth}"/>`,
    `<rect x="66" y="${s(52)}" width="12" height="28" fill="${cloth}" opacity="0.8"/><rect x="82" y="${s(52)}" width="12" height="28" fill="${cloth}" opacity="0.8"/>`,
    `<rect x="56" y="${s(24)}" width="8" height="26" rx="4" fill="${cloth}"/><rect x="96" y="${s(24)}" width="8" height="26" rx="4" fill="${cloth}"/>`,
    `<circle cx="80" cy="${s(12)}" r="10" fill="${skin}"/>`,
    hair ? `<path d="M70 ${s(10)} Q80 ${s(-2)} 90 ${s(10)}" fill="${hair}"/>` : '',
    a.kit?.helmet ? `<path d="M69 ${s(10)} Q80 ${s(-4)} 91 ${s(10)} Z" fill="#4b5320"/>` : '',
    kit,
  ].join('');
}

/** A group from above: its members in their formation (formationSlots), a dot each, coloured by its side. */
function groupPicture(G0, w, h) {
  const G = normalizeGroup(G0);
  const n = Math.min(60, G.members.reduce((s, m) => s + (m.count ?? 1), 0) || 1);
  const P = formationSlots(G.formation.shape, n, G.formation.spacing, { seed: 7 });
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[2]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = Math.min((w - 30) / Math.max(1, x1 - x0), (h - 30) / Math.max(1, z1 - z0), 14);
  const cx = w / 2 - ((x0 + x1) / 2) * k, cz = h / 2 - ((z0 + z1) / 2) * k;
  const c = { friend: '#4f8fe0', enemy: '#e05a4f', neutral: '#c8b060' }[G.side] ?? '#ccc';
  const r = Math.max(2, Math.min(6, k * 0.35));
  return P.map((p) => `<circle cx="${(cx + p[0] * k).toFixed(1)}" cy="${(cz + p[2] * k).toFixed(1)}" r="${r.toFixed(1)}" fill="${c}"/>`).join('') + `<text x="6" y="${h - 6}" font-size="11" fill="#9aa" font-family="sans-serif">${esc(GROUP_KINDS[G.kind]?.icon ?? '')}</text>`;
}

/** A story's graph, small: its nodes where the Story page draws them, its edges between them. */
function storyPicture(S, w, h) {
  const nodes = S.nodes ?? [];
  if (!nodes.length) return '';
  const xs = nodes.map((n) => n.x ?? 0), ys = nodes.map((n) => n.y ?? 0);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((w - 24) / Math.max(1, x1 - x0), (h - 20) / Math.max(1, y1 - y0));
  const at = (n) => [12 + ((n.x ?? 0) - x0) * k, 10 + ((n.y ?? 0) - y0) * k];
  const by = new Map(nodes.map((n) => [n.id, n]));
  const C = { start: '#3b6e4a', scene: '#2f4f74', moment: '#5b4a7a', talk: '#7a6230', movie: '#2c6a6e', ending: '#7a3b3b' };
  const e = (S.edges ?? [])
    .filter((q) => by.has(q.from) && by.has(q.to))
    .map((q) => {
      const [ax, ay] = at(by.get(q.from)), [bx, by2] = at(by.get(q.to));
      return `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by2.toFixed(1)}" stroke="#6b7280" stroke-width="1.2"/>`;
    });
  const d = nodes.map((n) => {
    const [x, y] = at(n);
    return `<rect x="${(x - 7).toFixed(1)}" y="${(y - 4).toFixed(1)}" width="14" height="8" rx="2" fill="${C[n.kind] ?? '#555'}"/>`;
  });
  return e.join('') + d.join('');
}

/** An object: its thumb if it has one (the store's picture), else its shape's box and its parts' colours. */
function objectPicture(E, w, h) {
  const size = E.shape?.size ?? [1, 1, 1];
  const [sx, sy] = [size[0] || 1, size[1] || 1];
  const k = Math.min((w - 40) / sx, (h - 30) / sy);
  const parts = (E.parts ?? []).slice(0, 6);
  const bw = sx * k, bh = sy * k;
  const x = (w - bw) / 2, y = h - 12 - bh;
  const band = parts.length ? bh / parts.length : bh;
  return (parts.length ? parts : [{ color: '#a8a8b0' }]).map((p, i) => `<rect x="${x.toFixed(1)}" y="${(y + i * band).toFixed(1)}" width="${bw.toFixed(1)}" height="${band.toFixed(1)}" fill="${col(p.color, '#a8a8b0')}"/>`).join('') + `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="none" stroke="#ddd" stroke-opacity="0.4"/>`;
}

/** An item's picture for the Open dialog (an SVG's text, 160 × 100), drawn from it: no renderer (node, the export script). */
export function itemThumbnail(kind, it, { w = 160, h = 100 } = {}) {
  if (kind === 'agent') return svg(w, h, agentPicture(it, w, h), '#26303a');
  if (kind === 'group') return svg(w, h, groupPicture(it, w, h), '#2d3a2a');
  if (kind === 'story') return svg(w, h, storyPicture(it, w, h), '#121418');
  if (kind === 'object') return svg(w, h, objectPicture(it, w, h), '#2a2c30');
  throw new Error(`No kind "${kind}"`);
}

/** Its line in an index or a list: a summary of what it is. */
export function itemSummary(kind, it) {
  if (kind === 'agent') return String(it.notes || `${it.kind}${it.archetype && it.kind === 'human' ? `: ${it.archetype}` : ''}`);
  if (kind === 'group') return String(it.notes || `${GROUP_KINDS[it.kind]?.label ?? it.kind}`);
  if (kind === 'story') return `${(it.nodes ?? []).length} nodes · ${(it.edges ?? []).length} choices${it.conversations?.length ? ` · ${it.conversations.length} conversations` : ''}`;
  if (kind === 'object') return `${(it.shape?.size ?? []).map((v) => (+v).toFixed(2)).join(' × ')} m${it.tags?.length ? ` · ${it.tags.join(', ')}` : ''}`;
  return '';
}
/** Its category in the Open dialog: an agent's kind, a group's heading, an object's source, a story's place. */
export function itemCategory(kind, it) {
  if (kind === 'agent') return { human: 'Humans', dog: 'Animals', animal: 'Animals', vehicle: 'Vehicles' }[it.kind] ?? 'Agents';
  if (kind === 'group') return { units: 'Squads, patrols and crews', animals: 'Flocks, herds and packs', water: 'Schools and troops', things: 'Rigged objects' }[GROUP_KINDS[it.kind]?.cat] ?? 'Groups';
  // (a 📦 object of the project's library: its folder, PLAN3 HC: Vehicles › Road)
  if (kind === 'object' && objectFolder(it.id)) return folderLabel(objectFolder(it.id));
  if (kind === 'object') return it.category ?? ({ designed: 'Designed', scan: 'Scans and point clouds', photo: 'From photos' }[it.source] ?? 'Imported files');
  if (kind === 'story') return 'Storylines';
  return 'Other';
}
