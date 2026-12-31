// FEAT-475, WP-MOVIESCENE: the movie's last script (scripts/movieScene.mjs): the island region (islandsFromPlace's mock),
// the people made from pictures (personFromPicture's --mock --shell) and the library's objects cast into one scene with a
// storyline, groups of people, soldiers and animals and the walk-in point; its rules and data files sound; the scene
// file's start.story run as it opens (src/files/sceneFile.js startOf, src/editor/fileMenu.js play).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, readRules, readAgents, readPeople, runPipeline } from '../scripts/movieScene.mjs';
import * as GC from '../src/world/gen/geo/geoCast.js';
import { normalizeGroup, GROUP_SPECIES } from '../src/ai/groups.js';
import { checkFlow } from '../src/ai/groupFlow.js';
import { readSceneFile, toSceneFile, startOf, sceneFileText } from '../src/files/sceneFile.js';

const ROOT = new URL('../', import.meta.url);
const json = (p) => JSON.parse(fs.readFileSync(new URL(p, ROOT), 'utf8'));
const R = readRules();
const GROUPS = json(R.groups.file);
const STORY = json(R.story.file);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'movie-scene-'));

test('the command line: the islands\' place passed through, --islands or a place, --people a list', () => {
  const o = parseArgs(['--mock', '--no-shots', '--preset', 'fiji', '--people', 'a, b ,c']);
  assert.equal(o.mock, true);
  assert.equal(o.shots, false);
  assert.deepEqual(o.island, { preset: 'fiji' });
  assert.deepEqual(o.people, ['a', 'b', 'c']);
  assert.deepEqual(parseArgs(['--lat', '-51.7', '--lon', '-57.9', '--radius', '20']).island, { lat: -51.7, lon: -57.9, radius: 20 });
  assert.throws(() => parseArgs(['--islands', 'x.scene.json', '--preset', 'fiji']), /one of them/);
  assert.throws(() => parseArgs(['--bogus']), /Unknown/);
  assert.equal(parseArgs(['--no-pictures']).pictures, false);
});

test('the rules\' objects are the library\'s, their groups the groups\' file\'s, every group sound with its graph', () => {
  for (const it of R.objects.list) assert.ok(fs.existsSync(new URL(`public/library/objects/${it.id}/entry.json`, ROOT)), it.id);
  assert.ok(fs.existsSync(new URL(`public/library/setups/${R.areas.camp.setup}.setup.json`, ROOT)), 'the camp\'s set-up');
  const ids = new Set(GROUPS.groups.map((g) => g.id));
  const cast = [...R.groups.cast, ...Object.values(R.groups.animals).flat()];
  for (const c of cast) assert.ok(ids.has(c.group), c.group);
  const agents = readAgents(R).map((a) => a.name);
  for (const g of GROUPS.groups) {
    const G = normalizeGroup(JSON.parse(JSON.stringify(g)));
    assert.equal(G.kind, g.kind, `${g.id}: its kind kept`);
    for (const m of g.members) {
      if (m.agent) assert.ok(agents.includes(m.agent), `${g.id}: the agent ${m.agent} in the library`);
      if (m.species) assert.ok(GROUP_SPECIES[m.species], `${g.id}: the species ${m.species}`);
    }
    if (g.behaviour.graph) assert.deepEqual(checkFlow(g.behaviour.graph), [], `${g.id}: its graph`);
  }
  // (each biome's animals: at least one group the library can make)
  for (const [biome, L] of Object.entries(R.groups.animals)) assert.ok(L.some((c) => !c.species || c.species.some((s) => GROUP_SPECIES[s])), biome);
});

test('the storyline\'s roles filled in, its storylines ending, its dry run to an ending', () => {
  const tpl = STORY.stories[0];
  const roles = [...new Set(GC.unfilled(tpl))].sort();
  assert.deepEqual(roles, ['@camp', '@coast', '@greeter', '@harbour', '@scene', '@town'], 'only the roles the script fills in');
  const values = { '@scene': 'movieScene', '@harbour': 'z1', '@town': 'z1', '@camp': 'z2', '@coast': 'z3', '@greeter': 'Ewan (picture)' };
  const S = GC.resolveStory(tpl, values, { region: 'The Skerries', harbour: 'Port Skerry', town: 'Port Skerry' });
  assert.deepEqual(GC.unfilled(S), []);
  assert.match(S.nodes.find((n) => n.id === 'isl.arrival').text, /Port Skerry/);
  assert.equal(S.conversations[0].with, 'Ewan (picture)');
  const C = GC.checkStory(S, { sceneId: 'movieScene', zones: ['z1', 'z2', 'z3'], groups: ['Raiders', 'Islanders'], agents: ['Raider', 'Civilian', 'Ewan (picture)'], dry: R.story.dryRun });
  assert.deepEqual(C.problems, []);
  assert.equal(C.endings, C.lines);
  assert.equal(C.ending, 'The raiders driven off');
  // (WP-FALKLANDS2: across zones: the raiders' attitude set in the coast's zone, their being down read there, the beat in the town)
  const e5 = S.edges.find((e) => e.id === 'isl.e5'), e6 = S.edges.find((e) => e.id === 'isl.e6');
  assert.equal(e5.action.zone, 'z3');
  assert.equal(e6.when.zone, 'z3');
  assert.equal(e6.action.zone, 'z1');
  assert.ok(C.path.includes('Word reaches the town'), C.path.join(' > '));
  const noZone = GC.checkStory(GC.resolveStory(tpl, { ...values, '@coast': 'z9' }, {}), { sceneId: 'movieScene', zones: ['z1', 'z2', 'z3'], groups: ['Raiders'], agents: ['Raider', 'Civilian', 'Ewan (picture)'], dry: R.story.dryRun });
  assert.ok(noZone.problems.some((p) => /action's zone z9/.test(p)) && noZone.problems.some((p) => /condition's zone z9/.test(p)), noZone.problems.join('; '));
  // (a group not cast, a place not a zone: said)
  const bad = GC.checkStory(S, { sceneId: 'other', zones: ['z1'], groups: [], agents: [], dry: R.story.dryRun });
  assert.ok(bad.problems.some((p) => /Raiders is not cast/.test(p)));
  assert.ok(bad.problems.some((p) => /no zone/.test(p)));
  assert.ok(bad.problems.some((p) => /nobody called Raider/.test(p)));
});

test('a person from a library entry alone: the blank person wearing it', () => {
  const { people, problems } = readPeople(['local/pictures/ewan-2ovnkm', 'no/such/thing.json'], R);
  assert.equal(people.length, 1);
  assert.equal(people[0].agent.looks.shell, 'local/pictures/ewan-2ovnkm');
  assert.equal(people[0].agent.name, 'ewan');
  assert.equal(problems.length, 1);
});

test('the mock end to end: the islands, the people, the objects, the groups, the story, the walk-in, the scene', { timeout: 240e3 }, async () => {
  const dir = tmp();
  const rules = { ...R, mock: { ...R.mock, people: ['Ewan'] } };
  const lines = [];
  const r = await runPipeline({ mock: true, pictures: false, shots: false, out: dir }, { rules, log: (t) => lines.push(t) });
  assert.equal(r.ok, true, lines.filter((l) => /FAIL|✗|STOP/.test(l)).join('\n'));
  assert.deepEqual(r.record.steps.map((s) => s.id), ['islands', 'places', 'people', 'objects', 'groups', 'story', 'walkin', 'scene']);
  const read = readSceneFile(fs.readFileSync(path.join(dir, R.out.sceneFile), 'utf8'));
  // it starts walking at the harbour with the story running
  assert.equal(read.start.as, 'environment');
  assert.equal(read.start.walk, true);
  assert.equal(read.start.story, r.record.cast.story.id);
  assert.equal(read.scene.startZone, read.start.zone);
  assert.ok(read.scene.zones[read.start.zone].walkStart, 'the walk-in start in its zone');
  assert.ok(read.library.stories.some((s) => s.id === read.start.story), 'the storyline in its library');
  // the story's scene and places are this scene's
  const S = read.library.stories[0];
  assert.equal(S.nodes.find((n) => n.kind === 'scene').scene, read.id);
  for (const n of S.nodes) if (n.place) assert.ok(read.scene.zones[n.place], n.place);
  // the people walk as themselves: their agents with looks.shell
  const objs = Object.values(read.scene.zones).flatMap((z) => z.objects);
  const walkers = objs.filter((o) => o.type === 'clothWalker');
  assert.equal(walkers.length, 1);
  assert.match(walkers[0].params.agent.looks.shell, /^local\/pictures\//);
  // the groups, with their definitions; the garrison at home in its camp (a set-up on its terrain), the patrol on a route
  const groups = objs.filter((o) => o.type === 'agentGroup');
  assert.ok(groups.length >= 7);
  assert.ok(groups.every((g) => g.params.def?.members?.length));
  const garrison = groups.find((g) => g.name === 'Garrison');
  assert.equal(garrison.params.homeArea, R.areas.camp.id);
  const terrains = Object.values(read.scene.zones).map((z) => z.objects[0]);
  assert.ok(terrains.some((t) => t.params.areas?.some((a) => a.id === R.areas.camp.id && a.setup?.preset === R.areas.camp.setup)), 'the camp\'s set-up');
  assert.ok(groups.find((g) => g.name === 'Garrison patrol').params.patrolPath.includes(';'), 'the patrol\'s route');
  assert.ok(groups.some((g) => g.params.def.members.some((m) => m.species === 'sheep')), 'the subpolar sheep');
  // (WP-FALKLANDS2: the penguins on the shore and the geese by the pasture, the library's new birds)
  assert.ok(groups.some((g) => g.name === 'Penguin colony' && g.params.def.members[0].species === 'penguin'), 'the penguins');
  assert.ok(groups.some((g) => g.name === 'Upland geese' && g.params.def.members[0].species === 'goose'), 'the geese');
  // (the patrol's route may cross into the next zone; the walk-in aboard the ferry when a ferry stop is by the harbour)
  const gStep = r.record.steps.find((q) => q.id === 'groups'), wStep = r.record.steps.find((q) => q.id === 'walkin');
  assert.equal(typeof gStep.numbers.crossing, 'string');
  const ws = read.scene.zones[read.start.zone].walkStart;
  if (ws.aboard) assert.ok(typeof ws.aboard.station === 'string' && ws.aboard.secs > 0, 'the ferry start');
  assert.equal(typeof wStep.numbers.aboard, 'string', 'the walk-in says where it starts');
  assert.ok(groups.find((g) => g.name === 'Islanders').params.def.members[0].agentDef, 'the agents\' definitions copied in');
  // the library's objects
  assert.ok(objs.filter((o) => o.type === 'imported' && o.name !== 'Moored boat').length >= R.objects.list.length);
  // the story's files beside it
  assert.ok(fs.existsSync(path.join(dir, R.out.storyFile)));
  assert.ok(fs.existsSync(path.join(dir, 'project.json')));
  assert.ok(lines.some((l) => l.includes(`?scene=/`) && l.includes('&as=environment&walk=1')), 'the link to play it');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a scene file\'s start.story kept (startOf, toSceneFile) and run as the editor opens it in Play', async () => {
  assert.deepEqual(startOf({ start: { as: 'environment', walk: true, zone: 'quay', story: 'st1' } }), { as: 'environment', walk: true, zone: 'quay', story: 'st1' });
  assert.deepEqual(startOf({ start: { as: 'environment', story: '' } }), { as: 'environment', walk: false });
  const scene = { name: 'Quay', world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [] };
  const story = { id: 'st1', name: 'A story', nodes: [{ id: 'n1', kind: 'start', label: 'Start', x: 0, y: 0 }, { id: 'n2', kind: 'ending', label: 'End', x: 0, y: 0 }], edges: [{ id: 'e1', from: 'n1', to: 'n2', when: { time: 5 } }], conversations: [] };
  const text = sceneFileText(toSceneFile(scene, { start: { as: 'environment', walk: true, story: 'st1' }, library: { stories: [story] } }));
  const read = readSceneFile(text);
  assert.equal(read.start.story, 'st1');
  // the editor's files: the story kept into the library, then started (the Story's runner) as it plays
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const mem = new Map();
  globalThis.localStorage ??= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { SceneFiles } = await import('../src/editor/fileMenu.js');
  const { BakeStore } = await import('../src/sim/bake.js');
  let cur = scene, walks = 0;
  const started = [];
  const picked = [];
  const ed = { mode: 'edit', setMode(m) { this.mode = m; }, open(d) { cur = d; }, toggleMenu() {}, versionKey: () => 'test', state: () => JSON.stringify(cur), setStory: (S) => picked.push(S.id) };
  ed.ctx = { get scene() { return cur; }, weather: () => ({}), state: { voxelScale: 1, scenario: null }, story: { start: (S) => started.push(S.id) }, files: { bakes: new BakeStore(), startWalk: () => walks++, playMovie: () => false } };
  const F = new SceneFiles(ed);
  ed.files = F;
  F.toast = () => {};
  await F.openRead(read, { name: 'quay.scene.json' });
  assert.equal(ed.mode, 'play');
  assert.equal(walks, 1);
  assert.deepEqual(started, ['st1'], 'the storyline run');
  assert.deepEqual(picked, ['st1'], 'and picked in the Story\'s menu');
  assert.equal(F.startStory('no such story'), false);
});
