/**
 * The library files' examples (PLAN3 FW): what scripts/scenes.mjs export writes to
 * public/examples/<agents|groups|stories>/ (each a .<kind>.json file, its thumbnail .svg, and the kind's index.json)
 * and what `check` compares (files/libraryFiles.js the format). The groups' and the stories' files are their own
 * source (FEAT-205: read by files/exampleItems.js through ai/groups.js, ai/crews/crewGroups.js, story/examples.js):
 * written back as they are read, with the index's summaries and the thumbnails made from them; so are the agents'
 * presets (WP-F205b: read by ai/agents.js, their index items `"preset": true`); the rescue team's people from its scene.
 *
 *   agents    the presets (their files, read as ai/agents.js AGENT_PRESETS: the foot soldier, the sniper, the civilian…)
 *             and the rescue team's people (its scene file, rescueTeam: Lena, Tom, Ines, Ravi, Kaya, Jonas)
 *   groups    the presets (ai/groups.js GROUP_PRESETS: the files' preset-…), the rescue team (its scene file) and the
 *             ships' crews (ai/crews/crewGroups.js SHIP_CREW_GROUPS: frigate-crew, gun-crew), their agents with them
 *   (objects: none here since PLAN3 HC. Their files were the 📦 library's entries copied, each pointing at the
 *   library's own .glb; File › Open's Objects lists the library itself, in its folders: editor/libraryFileMenu.js
 *   libraryIndex)
 *   stories   story/examples.js (the castle gate, the riots, the castaway: their files')
 *
 * itemExamples() → { [kind]: { files: Map(name → text), index: text } }. Node only (no DOM; three.js
 * for the objects' meshes).
 */
import { AGENT_PRESETS, normalizeAgent } from '../ai/agents.js';
import { GROUP_PRESETS, normalizeGroup } from '../ai/groups.js';
import { exampleStories } from '../story/examples.js';
import { toItemFile, itemFileText, itemThumbnail, itemSummary, itemCategory, depsOf, ITEM_KINDS, KIND_DIRS, KIND_INDEX_FORMAT, KIND_NAMES } from '../files/libraryFiles.js';

/** The kinds with example files (the objects' examples are the 📦 library itself, PLAN3 HC). */
export const EXAMPLE_KINDS = KIND_NAMES.filter((k) => k !== 'object');

const slug = (s) =>
  String(s)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

/** The rescue team as the scene has it (its group placed: its definition, its people's own). */
async function rescueTeam() {
  const { diskScene } = await import('../files/sceneKeys.js');
  const RESCUE_TEAM = diskScene('rescueTeam');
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

/** Each kind's examples: [{ id, item, deps, category, title }]. */
export async function itemExampleList() {
  const team = await rescueTeam();
  const { SHIP_CREW_GROUPS, SHIP_AGENTS } = await import('../ai/crews/crewGroups.js');
  const presets = AGENT_PRESETS.map((a) => normalizeAgent(a));
  const people = [...presets, ...team.agents, ...SHIP_AGENTS.map((a) => normalizeAgent(a))];
  const lib = { agents: people, groups: [], clips: {}, animSets: {}, objects: [] };
  const agents = [
    ...presets.map((a) => ({ item: a, category: itemCategory('agent', a), preset: true })),
    ...team.agents.map((a) => ({ item: a, category: 'The rescue team' })),
  ];
  const groups = [...GROUP_PRESETS.map((g) => normalizeGroup(g)), ...team.groups].map((g) => ({ item: g, category: g.id.startsWith('rescue-') ? 'The rescue team' : itemCategory('group', g) }));
  // (the ships' crews: their men at her stations, their orders as data; PLAN3 GO)
  for (const g of SHIP_CREW_GROUPS) groups.push({ item: normalizeGroup(g), category: 'Ships’ crews' });
  const stories = exampleStories().map((s) => ({ item: s, category: 'Storylines' }));
  const out = { agent: agents, group: groups, story: stories };
  for (const k of EXAMPLE_KINDS)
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
  for (const kind of EXAMPLE_KINDS) {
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
      items.push({ id: e.id, title: e.title, category: e.category, ...(e.preset ? { preset: true } : {}), thumbnail: `${dir}/${e.id}.svg`, file: `${dir}/${name}`, ...(summary ? { summary: summary.length > 200 ? summary.slice(0, summary.lastIndexOf(' ', 197)) + '…' : summary } : {}), bytes: Buffer.byteLength(text) });
    }
    const index = JSON.stringify({ format: KIND_INDEX_FORMAT, version: 1, kind, categories: cats, items }, null, 1) + '\n';
    out[kind] = { dir, files, index };
  }
  return out;
}
