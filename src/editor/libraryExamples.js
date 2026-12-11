/**
 * The library files' examples (PLAN3 FW), made from the code: what scripts/scenes.mjs export writes
 * to public/examples/<agents|groups|objects|stories>/ (each a .<kind>.json file, its thumbnail .svg,
 * and the kind's index.json) and what `check` compares (editor/libraryFiles.js the format).
 *
 *   agents    the presets (ai/agents.js AGENT_PRESETS: the foot soldier, the sniper, the civilian…)
 *             and the rescue team's people (scenes/rescueTeam.js: Lena, Tom, Ines, Ravi, Kaya, Jonas)
 *   groups    the presets (ai/groups.js GROUP_PRESETS) and the rescue team, their agents with them
 *   objects   designed objects (objects/examples.js: a crate, a drum, a cone, a ball, a pot cut by a boolean)
 *   stories   story/examples.js (the castle gate, the riots), their generated ids made stable
 *
 * itemExamples() → { [kind]: { files: Map(name → text), index: text } }. Node only (no DOM; three.js
 * for the objects' meshes).
 */
import { AGENT_PRESETS, normalizeAgent } from '../ai/agents.js';
import { GROUP_PRESETS, normalizeGroup } from '../ai/groups.js';
import { exampleStories } from '../story/examples.js';
import { toItemFile, itemFileText, itemThumbnail, itemSummary, itemCategory, depsOf, objectRecord, ITEM_KINDS, KIND_DIRS, KIND_INDEX_FORMAT, KIND_NAMES } from './libraryFiles.js';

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

/** A story's generated ids (st…, n…, e…, cv…, l…, r… with a time in them) made stable: s1, n1, e1… in order. */
export function stableStory(S, key) {
  const map = new Map();
  const gen = /^(st|n|e|cv|l|r)[0-9a-z]{6,}$/;
  const name = (id, p) => {
    if (typeof id !== 'string' || !gen.test(id) || map.has(id)) return;
    map.set(id, `${key}.${p}${[...map.values()].filter((v) => v.startsWith(`${key}.${p}`)).length + 1}`);
  };
  name(S.id, 's');
  for (const n of S.nodes) name(n.id, 'n');
  for (const e of S.edges) name(e.id, 'e');
  for (const c of S.conversations ?? []) {
    name(c.id, 'c');
    for (const l of c.nodes ?? []) {
      name(l.id, 'l');
      for (const r of l.replies ?? []) name(r.id, 'r');
    }
  }
  const walk = (v) => (typeof v === 'string' ? map.get(v) ?? v : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  const out = walk(S);
  out.id = `example-${key}`;
  return out;
}

/** Each kind's examples: [{ id, item, deps, category, title }]. */
export async function itemExampleList() {
  const team = await rescueTeam();
  const presets = AGENT_PRESETS.map((a) => normalizeAgent(a));
  const people = [...presets, ...team.agents];
  const lib = { agents: people, groups: [], clips: {}, animSets: {}, objects: [] };
  const agents = [
    ...presets.map((a) => ({ item: a, category: itemCategory('agent', a) })),
    ...team.agents.map((a) => ({ item: a, category: 'The rescue team' })),
  ];
  const groups = [...GROUP_PRESETS.map((g) => normalizeGroup(g)), ...team.groups].map((g) => ({ item: g, category: g.id.startsWith('rescue-') ? 'The rescue team' : itemCategory('group', g) }));
  const stories = exampleStories().map((s, i) => ({ item: stableStory(s, ['gate', 'riot'][i] ?? `story${i + 1}`), category: 'Storylines' }));
  const { ModelStore } = await import('./modelStore.js');
  const { exampleObjects } = await import('../objects/examples.js');
  const store = new ModelStore();
  const objects = [];
  for (const x of await exampleObjects(store)) objects.push({ item: objectRecord(x.entry, await store.files(x.id)), category: itemCategory('object', x.entry), notes: x.notes });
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
