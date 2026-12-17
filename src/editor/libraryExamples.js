/**
 * The library files' examples (PLAN3 FW), made from the code: what scripts/scenes.mjs export writes
 * to public/examples/<agents|groups|objects|stories>/ (each a .<kind>.json file, its thumbnail .svg,
 * and the kind's index.json) and what `check` compares (editor/libraryFiles.js the format).
 *
 *   agents    the presets (ai/agents.js AGENT_PRESETS: the foot soldier, the sniper, the civilian…)
 *             and the rescue team's people (scenes/rescueTeam.js: Lena, Tom, Ines, Ravi, Kaya, Jonas)
 *   groups    the presets (ai/groups.js GROUP_PRESETS), the rescue team and the ships' crews
 *             (src/ship/crewGroups.js SHIP_CREW_GROUPS: frigate-crew, gun-crew), their agents with them
 *   objects   the kit, the movie's and the code-built ones (objects/examples.js) and the objects whose files
 *             are the source (FEAT-200: the crate, the drum, the doors, the crane…, read from the library): each file's mesh a reference to the project's
 *             library (public/library/objects/<id>/object.glb, scripts/codeObjects.mjs writes it), not
 *             inside (editor/libraryFiles.js referenceFiles): the mesh is kept once
 *   stories   story/examples.js (the castle gate, the riots: their ids stable, as the Story seeds them)
 *
 * itemExamples() → { [kind]: { files: Map(name → text), index: text } }. Node only (no DOM; three.js
 * for the objects' meshes).
 */
import { AGENT_PRESETS, normalizeAgent } from '../ai/agents.js';
import { GROUP_PRESETS, normalizeGroup } from '../ai/groups.js';
import { exampleStories, stableStory } from '../story/examples.js';
export { stableStory };
import { toItemFile, itemFileText, itemThumbnail, itemSummary, itemCategory, depsOf, objectRecord, referenceFiles, ITEM_KINDS, KIND_DIRS, KIND_INDEX_FORMAT, KIND_NAMES } from './libraryFiles.js';

const slug = (s) =>
  String(s)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

/** The rescue team as the scene has it (its group placed: its definition, its people's own). */
async function rescueTeam() {
  const { RESCUE_TEAM } = await import('../scenes/rescueTeam.js');
  const defs = [];
  const find = (list) => {
    for (const o of list ?? []) {
      if (o?.type === 'agentGroup' && o.params?.def) defs.push(o.params.def);
      find(o?.children);
    }
  };
  find(RESCUE_TEAM.objects);
  for (const z of Object.values(RESCUE_TEAM.zones ?? {})) find(z.objects);
  const agents = [];
  for (const def of defs) for (const m of def.members) if (m.agentDef && !agents.some((a) => a.name === m.agent)) agents.push(normalizeAgent({ ...m.agentDef, name: m.agent }));
  return { groups: defs.map((def) => normalizeGroup({ ...def, id: `rescue-${slug(def.name)}` })), agents };
}

/** The project library's objects no code makes (their files the source, FEAT-200), read from public/library/objects/. */
async function fileObjects(made) {
  const { readFile } = await import('node:fs/promises');
  const dir = new URL('../../public/library/objects/', import.meta.url);
  const index = JSON.parse(await readFile(new URL('index.json', dir), 'utf8').catch(() => '{"items":[]}'));
  const out = [];
  for (const it of index.items ?? []) {
    if (made.has(it.id)) continue;
    const entry = JSON.parse(await readFile(new URL(`${it.id}/entry.json`, dir), 'utf8'));
    const files = await Promise.all((entry.files ?? []).map(async (q) => ({ name: q.name, data: new Uint8Array(await readFile(new URL(`${it.id}/${q.name}`, dir))) })));
    out.push({ entry, files });
  }
  return out.sort((p, q) => p.entry.id.localeCompare(q.entry.id));
}

/** Each kind's examples: [{ id, item, deps, category, title }]. */
export async function itemExampleList() {
  const team = await rescueTeam();
  const { SHIP_CREW_GROUPS, SHIP_AGENTS } = await import('../ship/crewGroups.js');
  const presets = AGENT_PRESETS.map((a) => normalizeAgent(a));
  const people = [...presets, ...team.agents, ...SHIP_AGENTS.map((a) => normalizeAgent(a))];
  const lib = { agents: people, groups: [], clips: {}, animSets: {}, objects: [] };
  const agents = [
    ...presets.map((a) => ({ item: a, category: itemCategory('agent', a) })),
    ...team.agents.map((a) => ({ item: a, category: 'The rescue team' })),
  ];
  const groups = [...GROUP_PRESETS.map((g) => normalizeGroup(g)), ...team.groups].map((g) => ({ item: g, category: g.id.startsWith('rescue-') ? 'The rescue team' : itemCategory('group', g) }));
  // (the ships' crews: their men at her stations, their orders as data; PLAN3 GO)
  for (const g of SHIP_CREW_GROUPS) groups.push({ item: normalizeGroup(g), category: 'Ships’ crews' });
  const stories = exampleStories().map((s) => ({ item: s, category: 'Storylines' }));
  const { ModelStore } = await import('./modelStore.js');
  const { exampleObjects } = await import('../objects/examples.js');
  const store = new ModelStore();
  const objects = [];
  for (const x of await exampleObjects(store)) objects.push({ item: referenceFiles(objectRecord(x.entry, await store.files(x.id))), category: itemCategory('object', x.entry), notes: x.notes });
  // (and the objects whose files are the source, FEAT-200: no code makes them, the project library's files are them)
  const made = new Set(objects.map((o) => o.item.id));
  for (const x of await fileObjects(made)) objects.push({ item: referenceFiles(objectRecord(x.entry, x.files)), category: itemCategory('object', x.entry), notes: x.entry.notes });
  const out = { agent: agents, group: groups, object: objects, story: stories };
  for (const k of KIND_NAMES)
    for (const e of out[k]) {
      const n = k === 'object' ? e.item.name : e.item.name;
      e.id = slug(n);
      e.title = n;
      const d = depsOf(k, [e.item], lib);
      e.deps = { agents: d.agents, groups: d.groups, objects: [], clips: d.clips, animSets: d.animSets };
    }
  return out;
}

/** The files to write: { [kind]: { dir, files: Map(name → text), index: text } }. */
export async function itemExamples() {
  const list = await itemExampleList();
  const out = {};
  for (const kind of KIND_NAMES) {
    const dir = KIND_DIRS[kind];
    const files = new Map();
    const items = [];
    const cats = [];
    for (const e of list[kind]) {
      const file = toItemFile(kind, [e.item], e.deps, { description: e.notes ?? null });
      const text = itemFileText(file);
      const name = `${e.id}${ITEM_KINDS[kind].ext}`;
      files.set(name, text);
      files.set(`${e.id}.svg`, itemThumbnail(kind, e.item));
      if (!cats.includes(e.category)) cats.push(e.category);
      const summary = e.notes ?? itemSummary(kind, e.item);
      items.push({ id: e.id, title: e.title, category: e.category, thumbnail: `${dir}/${e.id}.svg`, file: `${dir}/${name}`, ...(summary ? { summary: summary.length > 200 ? summary.slice(0, summary.lastIndexOf(' ', 197)) + '…' : summary } : {}), bytes: Buffer.byteLength(text) });
    }
    const index = JSON.stringify({ format: KIND_INDEX_FORMAT, version: 1, kind, categories: cats, items }, null, 1) + '\n';
    out[kind] = { dir, files, index };
  }
  return out;
}
