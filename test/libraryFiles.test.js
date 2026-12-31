/**
 * Library files (PLAN3 FW: editor/libraryFiles.js): an agent, a group, an object, a story as a file;
 * exported and imported again the same (their dependencies with them); clashes (replace, keep both,
 * skip); the older files (the Groups' Export JSON, a bare story, the model library's file, the Rig's
 * library export) still read; the examples (public/examples/<kind>/) the code's.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import {
  toItemFile, itemFileText, readItemFile, applyImport, clashesOf, depsOf, detectKind, itemFileName, kindOfFileName, objectRecord, objectOfRecord, itemThumbnail, readKindIndex, referenceFiles, resolveItemFiles, hasFileRefs, projectFileUrl, ITEM_FORMAT, KIND_NAMES, KIND_DIRS, ITEM_KINDS,
} from '../src/editor/libraryFiles.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { GROUP_PRESETS, normalizeGroup, exportGroups, importGroups } from '../src/ai/groups.js';
import { exampleStories } from '../src/story/examples.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { saveDesign, startMesh } from '../src/objects/library.js';
import { libraryToJson } from '../src/objects/modelLibrary.js';
import { examplesDiffer } from '../scripts/scenes.mjs';

const presets = AGENT_PRESETS.map((a) => normalizeAgent(a));
const agent = (name) => presets.find((a) => a.name === name);

async function anObject(name = 'Crate') {
  const S = new ModelStore();
  const m = startMesh('box');
  m.regions = [{ name: 'Boards', color: '#a87b4f', material: 'pine' }];
  const E = await saveDesign(S, m, { name });
  return { S, E, rec: objectRecord(E, await S.files(E.id)) };
}

test('file names: a kind each, read back from the name', () => {
  assert.equal(itemFileName('agent', 'Foot soldier'), 'foot-soldier.agent.json');
  assert.equal(itemFileName('story', 'The castle gate'), 'the-castle-gate.story.json');
  for (const k of KIND_NAMES) assert.equal(kindOfFileName(`x${ITEM_KINDS[k].ext}`), k);
  assert.equal(kindOfFileName('x.scene.json'), null);
});

test('an agent: exported and imported again the same, his clips, his archetype’s adjustments and his props with him', async () => {
  const { rec, E } = await anObject('Shovel');
  const lena = normalizeAgent({ ...agent('Medic'), name: 'Lena', nodeClips: { medic: ['c_bandage'] }, props: [{ object: E.id, name: 'Shovel', at: 'back' }] });
  const clips = { clips: { c_bandage: { id: 'c_bandage', label: 'Bandage', skill: { discipline: 'd_care' } }, c_other: { id: 'c_other' } }, disciplines: { d_care: { label: 'Care' } } };
  const lib = { agents: [lena], clips, animSets: { soldier: { walk: { speed: 1.1 } } }, objects: [E] };
  const d = depsOf('agent', [lena], lib);
  assert.deepEqual(Object.keys(d.clips.clips), ['c_bandage'], 'only the clip he names');
  assert.deepEqual(d.objectIds, [E.id]);
  const file = toItemFile('agent', [lena], { ...d, objects: [rec] });
  assert.equal(file.format, ITEM_FORMAT);
  assert.equal(file.kind, 'agent');
  assert.equal(file.name, 'Lena');
  const R = readItemFile(itemFileText(file));
  assert.equal(R.kind, 'agent');
  assert.deepEqual(R.items[0], lena, 'the same agent');
  // into an empty library: him, his object (its files), his clip, the adjustments
  const A = applyImport(R, { agents: [], clips: { clips: {}, disciplines: {} }, animSets: {}, objects: [] });
  assert.deepEqual(A.agents, [lena]);
  assert.deepEqual(A.main, ['Lena']);
  assert.equal(A.objects.put.length, 1);
  assert.equal(A.objects.put[0].entry.id, E.id);
  assert.equal(A.objects.put[0].files[0].data.length, rec.files[0].size, 'its .glb inside');
  assert.ok(A.clips.clips.c_bandage && A.clips.disciplines.d_care);
  assert.deepEqual(A.animSets, { soldier: { walk: { speed: 1.1 } } });
});

test('a group: its agents carried (deps.agents, not in its members), imported with it', () => {
  const G = normalizeGroup(GROUP_PRESETS.find((g) => g.id === 'preset-fireteam'));
  const d = depsOf('group', [G], { agents: presets });
  assert.deepEqual(d.agents.map((a) => a.name).sort(), ['Foot soldier', 'Medic', 'Officer']);
  const R = readItemFile(itemFileText(toItemFile('group', [G], d)));
  assert.ok(R.items[0].members.every((m) => !m.agentDef), 'its members name them');
  assert.deepEqual(R.items[0], (() => { const g = normalizeGroup(G); for (const m of g.members) delete m.agentDef; return g; })());
  const A = applyImport(R, { agents: [], groups: [] });
  assert.deepEqual(A.groups.map((g) => g.name), ['Fire team']);
  assert.equal(A.groups[0].id, G.id);
  assert.deepEqual(A.agents.map((a) => a.name).sort(), ['Foot soldier', 'Medic', 'Officer']);
  // the agents already there, the same: no clash, nothing changed of them
  const B = applyImport(R, { agents: presets, groups: [] });
  assert.equal(B.agents, null);
  assert.ok(B.added.filter((x) => x.kind === 'agent').every((x) => x.how === 'same'));
});

test('a story: the groups, agents and objects it names carried; ids kept unless taken', async () => {
  const S = exampleStories()[0];
  const G = normalizeGroup({ ...GROUP_PRESETS[2], name: 'Gate guards' });
  const { E, rec } = await anObject('Barrel');
  S.edges[0].when = { all: [{ group: 'Gate guards', state: 'down' }, { object: 'Barrel', state: 'burning' }] };
  S.nodes.push({ id: 'nx', kind: 'talk', with: 'Officer', x: 0, y: 0 });
  const d = depsOf('story', [S], { agents: presets, groups: [G], objects: [E] });
  assert.deepEqual(d.groups.map((g) => g.name), ['Gate guards']);
  assert.deepEqual(d.agents.map((a) => a.name).sort(), ['Foot soldier', 'Officer']);
  assert.deepEqual(d.objectIds, [E.id]);
  const R = readItemFile(itemFileText(toItemFile('story', [S], { ...d, objects: [rec] })));
  assert.deepEqual(R.items[0], JSON.parse(JSON.stringify(S)), 'the same story');
  const A = applyImport(R, { stories: [], groups: [], agents: [], objects: [] });
  assert.equal(A.stories[0].id, S.id);
  assert.deepEqual(A.groups.map((g) => g.name), ['Gate guards']);
  assert.equal(A.objects.put.length, 1);
  // again, a story of its id there (another): a new id
  const B = applyImport(R, { stories: [{ ...S, name: 'Mine', nodes: [], edges: [] }] });
  assert.notEqual(B.stories[1].id, S.id);
});

test('an object kept in the project library: its file a reference (the repo’s examples), fetched in when read; exported again, whole', async () => {
  const { E, S, rec } = await anObject('Crate');
  const ref = referenceFiles(rec);
  assert.equal(ref.files[0].url, projectFileUrl(E.id, 'object.glb'));
  assert.ok(!('data' in ref.files[0]));
  const text = itemFileText(toItemFile('object', [ref]));
  assert.ok(!text.includes(rec.files[0].data.slice(0, 40)), 'no mesh inside');
  const R = readItemFile(text);
  assert.ok(hasFileRefs(R));
  const orig = await S.files(E.id);
  const asked = [];
  await resolveItemFiles(R, { load: async (url, o) => (asked.push([url, o.id, o.name]), orig[0].data) });
  assert.deepEqual(asked, [[`library/objects/${E.id}/object.glb`, E.id, 'object.glb']]);
  assert.ok(!hasFileRefs(R));
  const back = objectOfRecord(R.items[0]);
  assert.deepEqual([...back.files[0].data], [...orig[0].data]);
  // (put in a library and exported: its file inside, as any export)
  const again = itemFileText(toItemFile('object', [objectRecord(back.entry, back.files)]));
  assert.ok(!readItemFile(again).items[0].files[0].url && readItemFile(again).items[0].files[0].data);
  // (a file that cannot be read: said, by the object's name)
  await assert.rejects(resolveItemFiles(readItemFile(text), { load: async () => { throw new Error('404'); } }), /Crate: its file object\.glb could not be read \(404\)/);
});

test('an object: its entry and its files, read back byte for byte', async () => {
  const { E, S, rec } = await anObject('Crate');
  const R = readItemFile(itemFileText(toItemFile('object', [rec])));
  const back = objectOfRecord(R.items[0]);
  assert.equal(back.entry.id, E.id);
  assert.equal(back.entry.name, 'Crate');
  const orig = await S.files(E.id);
  assert.deepEqual([...back.files[0].data], [...orig[0].data]);
  const A = applyImport(R, { objects: [] });
  assert.equal(A.objects.put[0].entry.name, 'Crate');
});

test('clashes: asked of a different one of the same name; replace, keep both, skip', () => {
  const mine = normalizeAgent({ ...agent('Sniper'), notes: 'mine' });
  const theirs = normalizeAgent({ ...agent('Sniper'), notes: 'theirs' });
  const R = readItemFile(itemFileText(toItemFile('agent', [theirs])));
  assert.deepEqual(clashesOf(R, { agents: [mine] }), [{ kind: 'agent', name: 'Sniper', dep: false }]);
  assert.deepEqual(clashesOf(R, { agents: [theirs] }), [], 'the same one: no clash');
  const rename = applyImport(R, { agents: [mine] }, 'rename');
  assert.deepEqual(rename.agents.map((a) => [a.name, a.notes]), [['Sniper', 'mine'], ['Sniper 2', 'theirs']]);
  assert.deepEqual(rename.main, ['Sniper 2']);
  const replace = applyImport(R, { agents: [mine] }, { 'agent:Sniper': 'replace' });
  assert.deepEqual(replace.agents.map((a) => [a.name, a.notes]), [['Sniper', 'theirs']]);
  const skip = applyImport(R, { agents: [mine] }, 'skip');
  assert.equal(skip.agents, null, 'nothing changed');
  assert.deepEqual(skip.main, []);
  // a group's agent renamed on the way in: the group names him by his new name
  const G = normalizeGroup({ name: 'Pair', kind: 'squad', members: [{ agent: 'Sniper', count: 1 }] });
  const RG = readItemFile(itemFileText(toItemFile('group', [G], { agents: [theirs] })));
  assert.deepEqual(clashesOf(RG, { agents: [mine], groups: [] }), [{ kind: 'agent', name: 'Sniper', dep: true }]);
  const keep = applyImport(RG, { agents: [mine], groups: [] }, { 'agent:Sniper': 'rename' });
  assert.equal(keep.groups[0].members[0].agent, 'Sniper 2');
  const dflt = applyImport(RG, { agents: [mine], groups: [] });
  assert.equal(dflt.groups[0].members[0].agent, 'Sniper', 'a dependency skipped by default: yours kept');
  assert.equal(dflt.agents, null);
});

test('older files still read: the Groups’ Export JSON, a bare story, the model library, the Rig’s library export, a bare agent', async () => {
  const G = GROUP_PRESETS.find((g) => g.id === 'preset-guards');
  const old = exportGroups([G], presets);
  assert.equal(detectKind(JSON.parse(old)), 'group');
  const R = readItemFile(old);
  assert.equal(R.from, 'groups');
  assert.equal(R.items[0].name, 'Guard patrol');
  assert.deepEqual(R.deps.agents.map((a) => a.name), ['Foot soldier'], 'its members’ agentDef taken out as deps');
  // the new file read by the old importer too (its groups)
  const lib = [];
  assert.equal(importGroups(lib, itemFileText(toItemFile('group', [G]))).length, 1);
  const S = exampleStories()[1];
  const RS = readItemFile(JSON.stringify(S, null, 1));
  assert.equal(RS.kind, 'story');
  assert.equal(RS.items[0].name, S.name);
  const { E, S: store } = await anObject('Pot');
  const files = new Map((await store.files(E.id)).map((f) => [`${E.id}/${f.name}`, f.data]));
  const RO = readItemFile(JSON.stringify(libraryToJson([E], files)));
  assert.equal(RO.kind, 'object');
  assert.equal(objectOfRecord(RO.items[0]).files.length, 1);
  const RL = readItemFile(JSON.stringify({ kind: 'fireSim.library', version: 1, agents: [agent('Knight')], animSets: {}, custom: { clips: { c_x: { id: 'c_x' } } } }));
  assert.equal(RL.kind, 'agent');
  assert.ok(RL.deps.clips.clips.c_x);
  assert.equal(readItemFile(JSON.stringify(agent('Rex'))).items[0].name, 'Rex');
  // a project's library.json: the kind asked for
  const RP = readItemFile(JSON.stringify({ format: 'fireSim.library', version: 1, agents: [agent('Knight')], groups: [G] }), { want: 'group' });
  assert.equal(RP.kind, 'group');
  assert.deepEqual(RP.deps.agents.map((a) => a.name), ['Knight']);
});

test('not one: a scene file says so, the wrong kind says which it is, a newer version refused', () => {
  assert.throws(() => readItemFile(JSON.stringify({ format: 'fireSim.scene', version: 1, scene: { objects: [] } })), (e) => e.kind === 'scene');
  assert.throws(() => readItemFile(itemFileText(toItemFile('agent', [agent('Knight')])), { want: 'group' }), /agent file/);
  assert.throws(() => readItemFile(JSON.stringify({ format: ITEM_FORMAT, version: 9, kind: 'agent', agents: [agent('Knight')] })), /newer/);
  assert.throws(() => readItemFile('{nope'), /not JSON/);
  assert.throws(() => readItemFile(JSON.stringify({ hello: 1 })), /Not an agent/);
});

test('thumbnails: an SVG of each kind', async () => {
  const { rec } = await anObject();
  for (const [k, it] of [['agent', agent('Knight')], ['agent', agent('Rex')], ['group', GROUP_PRESETS[0]], ['story', exampleStories()[0]], ['object', rec]]) {
    const s = itemThumbnail(k, it);
    assert.ok(s.startsWith('<svg') && s.length < 20000, k);
  }
});

test('the examples: each kind’s index and files, the code’s; each opens as its kind', async () => {
  const { out } = await examplesDiffer();
  assert.deepEqual(out, [], 'node scripts/scenes.mjs export');
  // (no objects' examples: the project's 📦 library is theirs, PLAN3 HC; its files as big as its entries say)
  for (const k of KIND_NAMES.filter((k) => k !== 'object')) {
    const I = readKindIndex(await readFile(new URL(`../public/examples/${KIND_DIRS[k]}/index.json`, import.meta.url), 'utf8'), k);
    assert.ok(I.projects.length >= 2, k);
    for (const e of I.projects) {
      const R = readItemFile(await readFile(new URL(`../public/examples/${e.file}`, import.meta.url), 'utf8'), { want: k });
      assert.equal(R.items[0].name, e.title);
    }
  }
  const LI = JSON.parse(await readFile(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  for (const it of LI.items) {
    const E = JSON.parse(await readFile(new URL(`../public/library/objects/${it.id}/entry.json`, import.meta.url), 'utf8'));
    for (const f of E.files ?? []) assert.equal((await stat(new URL(`../public/library/objects/${it.id}/${f.name}`, import.meta.url))).size, f.size, `${it.id}: ${f.name}`);
  }
  const agents = readKindIndex(await readFile(new URL('../public/examples/agents/index.json', import.meta.url), 'utf8'));
  for (const n of ['civilian', 'lena', 'kaya']) assert.ok(agents.projects.some((e) => e.id === n), n);
  const groups = readKindIndex(await readFile(new URL('../public/examples/groups/index.json', import.meta.url), 'utf8'));
  const team = readItemFile(await readFile(new URL('../public/examples/groups/rescue-team.group.json', import.meta.url), 'utf8'));
  assert.ok(team.deps.agents.some((a) => a.name === 'Kaya' && a.kind === 'dog'), 'the team’s dog with it');
  assert.ok(groups.projects.length >= 14);
});

test('the Story’s seeded stories are its examples: opening one is no clash', async () => {
  for (const [id, S] of [['the-castle-gate', exampleStories()[0]], ['riots-in-the-streets', exampleStories()[1]]]) {
    const R = readItemFile(await readFile(new URL(`../public/examples/stories/${id}.story.json`, import.meta.url), 'utf8'));
    assert.deepEqual(clashesOf(R, { stories: [S] }), [], id);
    assert.equal(applyImport(R, { stories: [S] }).stories, null, 'nothing changes');
  }
});
