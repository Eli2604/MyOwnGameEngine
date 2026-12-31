import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { TOOLS, GROOM_BRUSHES, SCULPT_KEYS, ARCHETYPE_KEYS, CLIP_BONES, toolNamed } from '../src/editor/assistantTools.js';

// The assistant's script tools and the authoring tools (PLAN3 FT: src/editor/assistantScripts.js,
// src/editor/assistantAuthoring.js): every script's steps and events created, read, changed, deleted and
// played; the face and groom brushes, a garment's pattern, a clip's keys, a base sculpt, groups, the
// material library; each edit previewed first and applied as one undo step.

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), get length() { return m.size; } };
}
globalThis.localStorage ??= memory();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeApi(storage = memory()) {
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  const { StoryRunner } = await import('../src/story/runner.js');
  let S = {
    name: 'Scripts test',
    world: { size: [40, 6, 40], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'wall', params: { length: 4, height: 2, thickness: 0.3, material: 'concrete' }, x: 10, z: 10, rotation: 0 },
      { type: 'crate', params: {}, x: 5, z: 6, rotation: 0 },
    ],
  };
  let W = { ...defaultWeather(), time: 12 };
  const sim = { world: { events: [], time: 0, enemies: [], h: 0.25 } };
  const said = [];
  const ctx = {
    get scene() {
      return S;
    },
    weather: () => W,
    weatherHere: () => W,
    applyWeather() {},
    load(d) {
      W = Object.assign(defaultWeather(), d.weather ?? {});
      delete d.weather;
      S = d;
    },
    restart() {},
    state: { running: true, timeScale: 1 },
    view: {},
    sim,
    place: () => S,
  };
  ctx.story = new StoryRunner({ getSim: () => sim, place: () => null, say: (t) => said.push(t), load() {} });
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', rigAgent: 'Foot soldier', rigKind: 'human', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; }, async setMode(m) { ed.mode = m; } });
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  return { ed, api: new AssistantApi(ed, { storage }), sim, said, storage };
}
const ok = (r, what = '') => {
  assert.ok(r && !r.error, `${what}: ${r?.error}`);
  return r;
};

test('the lists the tools take are the engine’s own', async () => {
  const G = await import('../src/sim/groom.js');
  const X = await import('../src/ai/archetypes.js');
  const { ADJ_BONES } = await import('../src/operator/animAdjust.js');
  const ML = await import('../src/render/materialLibrary.js');
  const { MATERIAL_KIND_NAMES } = await import('../src/render/materials.js');
  const { PBR_NAMES } = await import('../src/render/pbr.js');
  assert.deepEqual(GROOM_BRUSHES, [...G.GROOM_BRUSH_KEYS, 'mask', 'unmask']);
  assert.deepEqual(SCULPT_KEYS, X.SCULPT_KEYS);
  assert.deepEqual(ARCHETYPE_KEYS, X.ARCHETYPE_KEYS);
  assert.deepEqual([...CLIP_BONES].sort(), [...ADJ_BONES].sort());
  assert.deepEqual(ML.LOOK_KINDS, MATERIAL_KIND_NAMES);
  assert.deepEqual(ML.PATTERNS.slice(1), PBR_NAMES);
  for (const n of ['listScripts', 'getScript', 'listScriptEvents', 'createScript', 'updateScript', 'deleteScript', 'addScriptStep', 'updateScriptStep', 'deleteScriptStep', 'moveScriptStep', 'setScriptEvent', 'deleteScriptEvent', 'playScript', 'getScriptState', 'fireEvent', 'chooseReply', 'sculptFace', 'groomBrush', 'paintHair', 'setHairZone', 'getGarment', 'editGarment', 'getClip', 'keyClip', 'setAgentSculpt', 'editGroup', 'deleteGroup', 'makeMaterial', 'deleteMaterial', 'assignMaterial'])
    assert.ok(toolNamed(n), n);
  assert.ok(TOOLS.length >= 90);
});

test('a film script: created, its beats, cues and actions added, changed, reordered, deleted; its events; each one undo step', async () => {
  const { ed, api } = await makeApi();
  ok(await api.call('createScript', { kind: 'film', name: 'Rescue', apply: true }), 'create');
  const L = ok(await api.call('listScripts'));
  assert.ok(L.films.some((f) => f.id === 'Rescue' && f.hasScript && f.beats === 1));
  const id = 'Rescue';
  // a preview changes nothing
  const pv = ok(await api.call('addScriptStep', { kind: 'film', id, step: 'beat', fields: { title: 'Arrival', dur: 6 } }));
  assert.ok(pv.preview && pv.changes.length);
  assert.equal((await api.call('getScript', { kind: 'film', id })).script.beats.length, 1);
  const steps = ed.undo.length;
  const b = ok(await api.call('addScriptStep', { kind: 'film', id, step: 'beat', fields: { title: 'Arrival', dur: 6 }, apply: true }));
  assert.equal(ed.undo.length, steps + 1);
  const beat = b.ref.beat;
  const c = ok(await api.call('addScriptStep', { kind: 'film', id, step: 'cue', at: { beat }, fields: { at: 1, label: 'radio', do: [{ act: 'caption', text: 'Base, we are there' }] }, apply: true }));
  ok(await api.call('addScriptStep', { kind: 'film', id, step: 'action', at: { beat, cue: c.ref.cue }, fields: { act: 'flag', name: 'arrived' }, apply: true }));
  ok(await api.call('addScriptStep', { kind: 'film', id, step: 'cue', at: { beat }, fields: { at: 0.5, do: [{ act: 'mark', kind: 'go' }] }, apply: true }));
  assert.match((await api.call('addScriptStep', { kind: 'film', id, step: 'action', at: { beat, cue: c.ref.cue }, fields: { act: 'dance' } })).error, /act: one of/);
  assert.match((await api.call('addScriptStep', { kind: 'film', id, step: 'node' })).error, /no node steps/);
  let G = ok(await api.call('getScript', { kind: 'film', id }));
  const B = G.script.beats[1];
  assert.equal(B.title, 'Arrival');
  assert.deepEqual(B.cues.map((q) => q.at), [0.5, 1], 'its cues by time');
  assert.deepEqual(B.cues[1].do.map((x) => x.act), ['caption', 'flag']);
  assert.ok(G.steps.some((s) => s.step === 'action' && /arrived/.test(s.text)));
  // updated: a beat, a cue (re-sorted), an action
  ok(await api.call('updateScriptStep', { kind: 'film', id, at: { beat }, fields: { dur: 8, title: 'The yard' }, apply: true }));
  ok(await api.call('updateScriptStep', { kind: 'film', id, at: { beat, cue: c.ref.cue }, fields: { at: 0.2 }, apply: true }));
  ok(await api.call('updateScriptStep', { kind: 'film', id, at: { beat, cue: c.ref.cue, action: 0 }, fields: { text: 'Base: on site' }, apply: true }));
  G = ok(await api.call('getScript', { kind: 'film', id }));
  assert.equal(G.script.beats[1].dur, 8);
  assert.equal(G.script.beats[1].cues[0].id, c.ref.cue, 're-sorted');
  assert.equal(G.script.beats[1].cues[0].do[0].text, 'Base: on site');
  // reordered: the beat first, an action, a cue to the other beat at a time
  ok(await api.call('moveScriptStep', { kind: 'film', id, at: { beat }, index: 0, apply: true }));
  ok(await api.call('moveScriptStep', { kind: 'film', id, at: { beat, cue: c.ref.cue, action: 1 }, index: 0, apply: true }));
  G = ok(await api.call('getScript', { kind: 'film', id }));
  assert.equal(G.script.beats[0].id, beat);
  assert.deepEqual(G.script.beats[0].cues[0].do.map((x) => x.act), ['flag', 'caption']);
  ok(await api.call('moveScriptStep', { kind: 'film', id, at: { beat, cue: c.ref.cue }, toBeat: 1, time: 3, apply: true }));
  G = ok(await api.call('getScript', { kind: 'film', id }));
  assert.equal(G.script.beats[1].cues[0].at, 3);
  // events: the beat ends early on an event; the cue plays on one; the film marks the world's explosions
  ok(await api.call('setScriptEvent', { kind: 'film', id, event: 'beatEnd', at: { beat }, when: { event: 'explosion' }, apply: true }));
  ok(await api.call('setScriptEvent', { kind: 'film', id, event: 'cueTrigger', at: { beat: 1, cue: c.ref.cue }, when: { flag: 'arrived' }, apply: true }));
  const m = ok(await api.call('setScriptEvent', { kind: 'film', id, event: 'mark', on: 'explosion', mark: 'boom', apply: true }));
  assert.match((await api.call('setScriptEvent', { kind: 'film', id, event: 'beatEnd', at: { beat }, when: { nope: 1 } })).error, /nope: not a condition/);
  let E = ok(await api.call('listScriptEvents', { kind: 'film', id }));
  assert.ok(E.triggers.some((t) => t.event === 'beatEnd' && t.when.event === 'explosion'));
  assert.ok(E.triggers.some((t) => t.event === 'cueTrigger' && t.when.flag === 'arrived'));
  assert.ok(E.emits.some((e) => e.mark === 'boom') && E.emits.some((e) => e.flag === 'arrived'));
  assert.ok(E.vocabulary.actions.includes('walk'));
  // deleted: the events, an action, a cue, a beat
  ok(await api.call('deleteScriptEvent', { kind: 'film', id, event: 'mark', at: { mark: m.ref.mark }, apply: true }));
  ok(await api.call('deleteScriptEvent', { kind: 'film', id, event: 'beatEnd', at: { beat }, apply: true }));
  ok(await api.call('deleteScriptEvent', { kind: 'film', id, event: 'cueTrigger', at: { beat: 1, cue: c.ref.cue }, apply: true }));
  E = ok(await api.call('listScriptEvents', { kind: 'film', id }));
  assert.ok(!E.triggers.some((t) => t.event === 'beatEnd' || t.event === 'mark'));
  ok(await api.call('deleteScriptStep', { kind: 'film', id, at: { beat: 1, cue: c.ref.cue, action: 0 }, apply: true }));
  ok(await api.call('deleteScriptStep', { kind: 'film', id, at: { beat: 1, cue: c.ref.cue }, apply: true }));
  ok(await api.call('deleteScriptStep', { kind: 'film', id, at: { beat }, apply: true }));
  G = ok(await api.call('getScript', { kind: 'film', id }));
  assert.deepEqual(G.script.beats.map((q) => q.title), ['Beat 1']);
  // undone step by step: back to the beat
  await api.call('undo');
  assert.equal((await api.call('getScript', { kind: 'film', id })).script.beats.length, 2);
  // the script's own fields; deleted; the sequence deleted
  ok(await api.call('updateScript', { kind: 'film', id, fields: { name: 'Rescue 2', look: { grade: 'warm' } }, apply: true }));
  assert.ok((await api.call('listScripts')).films.some((f) => f.id === 'Rescue 2'));
  ok(await api.call('deleteScript', { kind: 'film', id: 'Rescue 2', apply: true }));
  assert.ok((await api.call('listScripts')).films.some((f) => f.id === 'Rescue 2' && !f.hasScript));
  ok(await api.call('deleteScript', { kind: 'film', id: 'Rescue 2', sequence: true, apply: true }));
  assert.ok(!(await api.call('listScripts')).films.some((f) => f.id === 'Rescue 2'));
  // the scene's own film: the same steps
  ok(await api.call('createScript', { kind: 'sceneFilm', apply: true }));
  ok(await api.call('addScriptStep', { kind: 'sceneFilm', step: 'cue', at: { beat: 0 }, fields: { at: 2, do: [{ act: 'caption', text: 'Dawn' }] }, apply: true }));
  assert.equal(ed.ctx.scene.film.beats[0].cues[0].do[0].text, 'Dawn');
  ok(await api.call('deleteScript', { kind: 'sceneFilm', apply: true }));
  assert.equal(ed.ctx.scene.film, undefined);
});

test('a film script played from a beat: its cues on the world, its marks on the world’s events; stopped', async () => {
  const { api, sim } = await makeApi();
  ok(await api.call('createScript', { kind: 'film', name: 'Play', apply: true }));
  const id = 'Play';
  ok(await api.call('updateScriptStep', { kind: 'film', id, at: { beat: 0 }, fields: { dur: 0.3 }, apply: true }));
  ok(await api.call('addScriptStep', { kind: 'film', id, step: 'beat', fields: { title: 'Two', dur: 30 }, apply: true }));
  ok(await api.call('addScriptStep', { kind: 'film', id, step: 'cue', at: { beat: 1 }, fields: { at: 0, do: [{ act: 'flag', name: 'two' }, { act: 'caption', text: 'Beat two' }] }, apply: true }));
  ok(await api.call('addScriptStep', { kind: 'film', id, step: 'cue', at: { beat: 1 }, fields: { at: { event: 'explosion' }, do: [{ act: 'flag', name: 'heard' }] }, apply: true }));
  ok(await api.call('setScriptEvent', { kind: 'film', id, event: 'mark', on: 'explosion', mark: 'boom', apply: true }));
  const p = ok(await api.call('playScript', { kind: 'film', id, from: { beat: 1 } }));
  assert.equal(p.from, (await api.call('getScript', { kind: 'film', id })).script.beats[1].id);
  await wait(60);
  let s = ok(await api.call('getScriptState'));
  assert.equal(s.beatIndex, 1);
  assert.equal(s.flags.two, true);
  assert.ok(s.said.includes('Beat two'));
  ok(await api.call('fireEvent', { type: 'explosion', fields: { at: [1, 0, 1] } }));
  await wait(60);
  s = ok(await api.call('getScriptState'));
  assert.equal(s.flags.heard, true, 'the cue on the event');
  assert.ok(s.marks.includes('boom'), 'the film’s mark on it');
  assert.ok(sim.world.events.some((e) => e.type === 'explosion'));
  ok(await api.call('playScript', { stop: true }));
  assert.equal((await api.call('getScriptState')).playing, null);
});

test('a story and its conversation: nodes, edges (their triggers and actions), lines and replies; played on the world’s events', async () => {
  const { ed, api, storage, said } = await makeApi();
  const { loadStories } = await import('../src/story/story.js');
  const st = ok(await api.call('createScript', { kind: 'story', name: 'The farm', apply: true }));
  const id = st.id;
  let G = ok(await api.call('getScript', { kind: 'story', id }));
  assert.deepEqual(G.script.nodes.map((n) => n.kind), ['start', 'ending']);
  const start = G.script.nodes[0].id, end = G.script.nodes[1].id;
  // a node after the start, reached when a casualty is found (a killed event of him), its text said
  const steps = ed.undo.length;
  const n = ok(await api.call('addScriptStep', { kind: 'story', id, step: 'node', at: { after: start }, when: { event: 'dogFound' }, fields: { kind: 'moment', label: 'Found him', text: 'The dog has him' }, apply: true }));
  assert.equal(ed.undo.length, steps + 1, 'one undo step');
  // the start's edge straight to the end goes; the found node leads to the end on a flag
  const E0 = ok(await api.call('listScriptEvents', { kind: 'story', id }));
  const direct = E0.triggers.find((t) => t.from === start && t.to === end);
  ok(await api.call('deleteScriptEvent', { kind: 'story', id, event: 'edge', at: { edge: direct.ref.edge }, apply: true }));
  const e2 = ok(await api.call('setScriptEvent', { kind: 'story', id, event: 'edge', from: n.ref.node, to: end, when: { event: 'killed', match: { name: 'Wolf' } }, action: { message: 'Saved' }, set: { flags: { saved: true } }, label: 'saved', apply: true }));
  assert.match((await api.call('setScriptEvent', { kind: 'story', id, event: 'edge', from: n.ref.node, to: end, when: { event: 'dancing' } })).error, /not an event/);
  assert.match((await api.call('setScriptEvent', { kind: 'story', id, event: 'edge', from: n.ref.node, to: end, action: { fly: 1 } })).error, /fly: not an action/);
  ok(await api.call('setScriptEvent', { kind: 'story', id, event: 'edge', at: { edge: e2.ref.edge }, when: { event: 'killed', match: { name: 'Wolf' }, count: 1 }, apply: true }));
  ok(await api.call('updateScriptStep', { kind: 'story', id, at: { node: n.ref.node }, fields: { label: 'Found' }, apply: true }));
  G = ok(await api.call('getScript', { kind: 'story', id }));
  assert.ok(G.steps.some((s) => s.label === 'Found' && s.next.includes(end)));
  assert.equal(loadStories(storage)[0].nodes.length, 3, 'kept in the Story library');
  // played: from the start; the world's events move it
  ok(await api.call('playScript', { kind: 'story', id }));
  assert.equal(ed.mode, 'play');
  ok(await api.call('fireEvent', { type: 'dogFound', fields: { name: 'Kaya' } }));
  let s = ok(await api.call('getScriptState'));
  assert.equal(s.at, n.ref.node);
  assert.ok(said.includes('The dog has him'));
  ok(await api.call('fireEvent', { type: 'killed', fields: { name: 'Wolf' } }));
  s = ok(await api.call('getScriptState'));
  assert.equal(s.at, end);
  assert.equal(s.done, true);
  assert.equal(s.flags.saved, true);
  assert.ok(said.includes('Saved'));
  // played from a node
  ok(await api.call('playScript', { kind: 'story', id, from: { node: 'Found' } }));
  assert.equal((await api.call('getScriptState')).at, n.ref.node);
  ok(await api.call('playScript', { stop: true }));
  // a conversation: lines and replies, their condition and effects
  const cv = ok(await api.call('createScript', { kind: 'conversation', story: id, name: 'The farmer', with: 'Farmer', text: 'Who are you?', apply: true }));
  const cid = cv.id;
  G = ok(await api.call('getScript', { kind: 'conversation', id: cid }));
  const first = G.script.start;
  const l2 = ok(await api.call('addScriptStep', { kind: 'conversation', id: cid, step: 'line', fields: { who: 'agent', text: 'Thank God. He is in the barn.' }, apply: true }));
  const r1 = ok(await api.call('addScriptStep', { kind: 'conversation', id: cid, step: 'reply', at: { line: first }, fields: { text: 'Rescue team.', to: l2.ref.line }, apply: true }));
  const r2 = ok(await api.call('addScriptStep', { kind: 'conversation', id: cid, step: 'reply', at: { line: first }, fields: { text: 'Nobody.' }, apply: true }));
  ok(await api.call('setScriptEvent', { kind: 'conversation', id: cid, event: 'reply', at: { reply: r1.ref.reply }, set: { flags: { trusted: true } }, attitude: 'join', apply: true }));
  ok(await api.call('setScriptEvent', { kind: 'conversation', id: cid, event: 'reply', at: { reply: r2.ref.reply }, when: { flag: 'never' }, apply: true }));
  ok(await api.call('moveScriptStep', { kind: 'conversation', id: cid, at: { reply: r2.ref.reply }, index: 0, apply: true }));
  G = ok(await api.call('getScript', { kind: 'conversation', id: cid }));
  assert.deepEqual(G.script.nodes[0].replies.map((r) => r.text), ['Nobody.', 'Rescue team.']);
  const E = ok(await api.call('listScriptEvents', { kind: 'conversation', id: cid }));
  assert.ok(E.triggers.some((t) => t.ref.reply === r2.ref.reply) && E.emits.some((e) => e.attitude === 'join'));
  // played: the hidden reply not offered; the other chosen; its effects into the story's run
  ok(await api.call('playScript', { kind: 'story', id }));
  const p = ok(await api.call('playScript', { kind: 'conversation', id: cid }));
  assert.deepEqual(p.replies.map((r) => r.text), ['Rescue team.']);
  const ch = ok(await api.call('chooseReply', { reply: r1.ref.reply }));
  assert.equal(ch.line.text, 'Thank God. He is in the barn.');
  assert.ok(ch.events.some((e) => e.type === 'said'));
  ok(await api.call('chooseReply', { leave: true }));
  // deleted: a reply's events, a reply, a line, the conversation, the story; undone
  ok(await api.call('deleteScriptEvent', { kind: 'conversation', id: cid, event: 'reply', at: { reply: r1.ref.reply }, apply: true }));
  ok(await api.call('deleteScriptStep', { kind: 'conversation', id: cid, at: { reply: r2.ref.reply }, apply: true }));
  ok(await api.call('deleteScriptStep', { kind: 'conversation', id: cid, at: { line: l2.ref.line }, apply: true }));
  G = ok(await api.call('getScript', { kind: 'conversation', id: cid }));
  assert.equal(G.script.nodes.length, 1);
  assert.equal(G.script.nodes[0].replies[0].to, null, 'the reply to it ends the talk');
  assert.equal(G.script.nodes[0].replies[0].set, undefined);
  ok(await api.call('updateScript', { kind: 'conversation', id: cid, fields: { name: 'Farmer Jan' }, apply: true }));
  ok(await api.call('deleteScript', { kind: 'conversation', id: cid, apply: true }));
  assert.equal(loadStories(storage)[0].conversations.length, 0);
  ok(await api.call('deleteScriptStep', { kind: 'story', id, at: { node: n.ref.node }, apply: true }));
  assert.match((await api.call('deleteScriptStep', { kind: 'story', id, at: { node: start } })).error, /start/);
  ok(await api.call('updateScript', { kind: 'story', id, fields: { name: 'The farm (2)' }, apply: true }));
  ok(await api.call('deleteScript', { kind: 'story', id, apply: true }));
  assert.equal(loadStories(storage).length, 0);
  await api.call('undo');
  assert.equal(loadStories(storage)[0].name, 'The farm (2)', 'undone: back');
});

test('a story’s movie node: added with its film, checked, changed to a sequence that cannot be skipped', async () => {
  const { api, storage } = await makeApi();
  const { loadStories } = await import('../src/story/story.js');
  const id = ok(await api.call('createScript', { kind: 'story', name: 'With a movie', apply: true })).id;
  const start = ok(await api.call('getScript', { kind: 'story', id })).script.nodes[0].id;
  const E = ok(await api.call('listScriptEvents', { kind: 'story', id }));
  assert.ok(E.vocabulary.nodeKinds.includes('movie') && 'intro' in E.vocabulary.movies, 'the words: a movie node, the films');
  assert.match((await api.call('addScriptStep', { kind: 'story', id, step: 'node', at: { after: start }, fields: { kind: 'movie', film: 'titanic' } })).error, /fields\.film: one of intro/);
  const n = ok(await api.call('addScriptStep', { kind: 'story', id, step: 'node', at: { after: start }, fields: { kind: 'movie', label: 'The intro', film: 'intro' }, apply: true }));
  let G = ok(await api.call('getScript', { kind: 'story', id }));
  assert.deepEqual(G.steps.find((s) => s.ref?.node === n.ref.node && s.kind === 'movie')?.film, 'intro');
  ok(await api.call('updateScriptStep', { kind: 'story', id, at: { node: n.ref.node }, fields: { film: null, sequence: 'Opening', skip: false }, apply: true }));
  const m = loadStories(storage).find((q) => q.id === id).nodes.find((q) => q.id === n.ref.node);
  assert.deepEqual([m.kind, m.film, m.sequence, m.skip], ['movie', undefined, 'Opening', false]);
});

test('authoring: the groom painted, a garment’s pattern cut (a dart, a seam), a clip keyed, a base sculpt, a group changed and deleted, a library material put on things', async () => {
  const { ed, api, storage } = await makeApi();
  const { ensureLibrary } = await import('../src/ai/agents.js');
  const agent = (n) => ensureLibrary(storage).find((a) => a.name === n);
  ok(await api.call('newAgent', { name: 'Mara', sculpt: 'medic', apply: true }));
  assert.equal(agent('Mara').sculpt, 'medic');
  // the base sculpt changed: his body and clothes from another
  ok(await api.call('setAgentSculpt', { name: 'Mara', sculpt: 'officer', parts: ['body', 'clothes'], apply: true }));
  assert.equal(agent('Mara').sculpt, 'officer');
  // the face: a preset (the brushes need the Rig's figure: a preview of them)
  ok(await api.call('sculptFace', { name: 'Mara', preset: 'rugged', apply: true }));
  assert.ok(Object.keys(agent('Mara').looks.face ?? {}).length);
  // a teeth set (FEAT-233 T1: people/body/teethSet.js) named by the face; one not known refused
  ok(await api.call('sculptFace', { name: 'Mara', teeth: 'pirate', apply: true }));
  assert.equal(agent('Mara').looks.face.teeth, 'anatomy/teeth/pirate');
  assert.equal(agent('Mara').looks.face.jaw, 0.8, 'the rest of the face kept');
  assert.match((await api.call('sculptFace', { name: 'Mara', teeth: 'shark' })).error, /No teeth set "shark"/);
  const fp = ok(await api.call('sculptFace', { name: 'Mara', strokes: [{ brush: 'inflate', at: 'cheekL', dabs: 2 }] }));
  assert.match(fp.summary, /inflate at cheekL ×2.*mirrored/);
  assert.match((await api.call('sculptFace', { name: 'Mara', strokes: [{ brush: 'inflate', at: 'elbow' }] })).error, /at: one of/);
  // the groom: grown and painted at the crown, combed back at the temples, the beard cut
  const g = ok(await api.call('groomBrush', { name: 'Mara', strokes: [{ brush: 'grow', at: 'crown', dabs: 3 }, { brush: 'paint', at: 'crown', colour: '#c03020' }, { brush: 'comb', at: 'templeL', direction: 'back' }, { brush: 'cut', at: 'chin' }], apply: true }));
  assert.ok(g.cells > 10, g.summary);
  const G = await import('../src/sim/groom.js');
  const gr = agent('Mara').looks.groom;
  assert.ok(gr.cells, 'its cells kept');
  assert.ok(G.GroomDoc.decode(gr.cells, gr.h).size > 10);
  assert.match((await api.call('groomBrush', { name: 'Mara', strokes: [{ brush: 'paint', at: 'crown' }] })).error, /colour/);
  // where hair grows, painted per zone (FEAT-417, WP-HAIRZONE1: sim/hairMask.js; data only): a goatee, the beard's cheeks shaved, its properties
  const hp = ok(await api.call('paintHair', { name: 'Mara', strokes: [{ at: 'goatee' }, { at: 'cheeks', shave: true }], apply: true }));
  assert.ok(hp.cells > 100, hp.summary);
  const hz = agent('Mara').looks.groom.zones;
  // (WP-CROWDHAIR: a preset painted as it is is kept as the preset's reference: its id and amount, no mask of its own)
  assert.ok((hz.goatee.mask || hz.goatee.amt > 0) && hz.goatee.preset === 'goatee' && hz.goatee.base === 'beard' && hz.beard.mask, JSON.stringify(Object.keys(hz)));
  ok(await api.call('paintHair', { name: 'Mara', zone: 'goatee', strokes: [{ point: [0, -0.1, 0.08], radius: 0.006 }], apply: true }));
  ok(await api.call('setHairZone', { name: 'Mara', zone: 'goatee', props: { len: 0.03, thick: 1.4, root: '#2a1a10' }, apply: true }));
  assert.equal(agent('Mara').looks.groom.zones.goatee.len, 0.03);
  // (WP-FURBRUSH, the user's 693, 698: a built-in zone's length goes into its groom region, its thickness and root darkness into the zone)
  ok(await api.call('setHairZone', { name: 'Mara', zone: 'beard', props: { len: 0.03, rootDark: 0.4 }, apply: true }));
  assert.equal(agent('Mara').looks.groom.regions.beard.len, 0.03);
  assert.equal(agent('Mara').looks.groom.zones.beard.rootDark, 0.4);
  assert.match((await api.call('setHairZone', { name: 'Mara', zone: 'beard', props: { turn: 1 } })).error, /no turn/);
  assert.match((await api.call('paintHair', { name: 'Mara', zone: 'chest', strokes: [{ at: 'chin' }] })).error, /spot on the head/);
  ok(await api.call('setHairZone', { name: 'Mara', zone: 'goatee', remove: true, apply: true }));
  assert.ok(!agent('Mara').looks.groom.zones.goatee);
  // a garment's pattern
  const list = ok(await api.call('getGarment', { name: 'Mara' }));
  const gi = list.garments.findIndex((q) => q.template === 'jacket' || q.template === 'shirt');
  assert.ok(gi >= 0, JSON.stringify(list.garments.map((q) => q.template)));
  const P0 = ok(await api.call('getGarment', { name: 'Mara', garment: gi }));
  const pts0 = P0.panels[0].points.length, seams0 = P0.seams.length;
  ok(await api.call('editGarment', { name: 'Mara', garment: gi, op: 'dart', panel: 0, edge: 0, depth: 0.06, apply: true }));
  let P1 = ok(await api.call('getGarment', { name: 'Mara', garment: gi }));
  assert.equal(P1.panels[0].points.length, pts0 + 3, 'three points');
  assert.equal(P1.seams.length, seams0 + 1, 'its legs sewn');
  assert.ok(P1.panels[0].edges.some((e) => e.label === 'dart' && e.sewn));
  ok(await api.call('editGarment', { name: 'Mara', garment: gi, op: 'setBulge', panel: 0, edge: 0, bulge: 0.2, apply: true }));
  ok(await api.call('editGarment', { name: 'Mara', garment: gi, op: 'movePoint', panel: 0, point: 0, u: P1.panels[0].points[0][0] + 0.01, apply: true }));
  ok(await api.call('editGarment', { name: 'Mara', garment: gi, op: 'unpick', panel: 0, edge: 'dart', apply: true }));
  ok(await api.call('editGarment', { name: 'Mara', garment: gi, op: 'pin', panel: 0, edge: 0, apply: true }));
  P1 = ok(await api.call('getGarment', { name: 'Mara', garment: gi }));
  assert.equal(P1.panels[0].edges[0].bulge, 0.2);
  assert.ok(P1.panels[0].edges[0].pinned);
  assert.equal(P1.seams.length, seams0);
  ok(await api.call('editGarment', { name: 'Mara', garment: gi, op: 'reset', apply: true }));
  assert.equal((await api.call('getGarment', { name: 'Mara', garment: gi })).panels[0].points.length, pts0);
  // a library material: made, on the garment, on the wall, on the terrain's list
  ok(await api.call('makeMaterial', { name: 'Old brick', kind: 'brick', color: '#8a3a2a', rough: 0.9, pattern: 'brick', scale: 0.5, detail: { dirt: 0.4, moss: 0.2 }, apply: true }));
  ok(await api.call('makeMaterial', { name: 'Oilskin', kind: 'leather', color: '#c8a020', apply: true }));
  const lm = ok(await api.call('listMaterials'));
  assert.deepEqual(lm.library.map((m) => m.name), ['Old brick', 'Oilskin']);
  assert.equal(lm.library[0].detail.moss, 0.2);
  ok(await api.call('assignMaterial', { material: 'Oilskin', agent: 'Mara', garment: gi, apply: true }));
  const P2 = ok(await api.call('getGarment', { name: 'Mara', garment: gi }));
  assert.deepEqual([P2.material, P2.colour], ['leather', '#c8a020']);
  ok(await api.call('assignMaterial', { material: 'Old brick', id: 0, apply: true }));
  assert.equal(ed.ctx.scene.objects[0].params.material, 'brick');
  assert.match((await api.call('assignMaterial', { material: 'Nope', id: 0 })).error, /No material/);
  ok(await api.call('makeMaterial', { name: 'Old brick', rename: 'Brick', apply: true }));
  ok(await api.call('deleteMaterial', { name: 'Oilskin', apply: true }));
  assert.deepEqual((await api.call('listMaterials')).library.map((m) => m.name), ['Brick']);
  // a clip keyed
  const mc = ok(await api.call('makeClip', { name: 'Wave', length: 2, apply: true }));
  const clip = mc.clipId;
  ok(await api.call('keyClip', { clip, op: 'setKey', bone: 'upperArmR', t: 0.5, rot: [0, 0, 80], apply: true }));
  ok(await api.call('keyClip', { clip, op: 'setKey', bone: 'upperArmR', t: 1.5, rot: [0, 0, 20], apply: true }));
  ok(await api.call('keyClip', { clip, op: 'moveKey', bone: 'upperArmR', t: 1.5, to: 1.2, apply: true }));
  ok(await api.call('keyClip', { clip, op: 'ease', bone: 'upperArmR', t: 0.5, amount: 0.1, apply: true }));
  ok(await api.call('keyClip', { clip, op: 'setRoot', t: 1, move: [0, 0.05, 0], apply: true }));
  ok(await api.call('keyClip', { clip, op: 'addEvent', t: 0.5, event: { type: 'sound', sound: 'whoosh' }, apply: true }));
  ok(await api.call('keyClip', { clip, op: 'set', fields: { loop: true }, apply: true }));
  let C = ok(await api.call('getClip', { clip }));
  assert.deepEqual(C.bones.upperArmR.keys.map((k) => k[0]), [0.3, 0.5, 0.7, 1.2]);
  assert.equal(C.bones.upperArmR.keys[1][3], 80);
  assert.equal(C.loop, true);
  assert.equal(C.events[0].type, 'sound');
  ok(await api.call('keyClip', { clip, op: 'deleteKey', bone: 'upperArmR', t: 1.2, apply: true }));
  C = ok(await api.call('getClip', { clip }));
  assert.equal(C.bones.upperArmR.keys.length, 3);
  // a group changed, then deleted; undone
  ok(await api.call('makeGroup', { name: 'Team', kind: 'squad', members: [{ agent: 'Mara', count: 1 }], apply: true }));
  ok(await api.call('editGroup', { name: 'Team', rename: 'Team A', addMembers: [{ agent: 'Mara', count: 2 }], formation: { shape: 'wedge', spacing: 3 }, behaviour: { mode: 'patrol', route: [[1, 2, 0], [5, 2, 3]] }, apply: true }));
  const { ensureGroups } = await import('../src/ai/groups.js');
  const T = ensureGroups(storage).find((q) => q.name === 'Team A');
  assert.equal(T.members[0].count, 3);
  assert.equal(T.formation.shape, 'wedge');
  assert.equal(T.behaviour.route.length, 2);
  assert.match((await api.call('editGroup', { name: 'Team A', formation: { shape: 'blob' } })).error, /formation.shape/);
  ok(await api.call('deleteGroup', { name: 'Team A', apply: true }));
  assert.ok(!ensureGroups(storage).some((q) => q.name === 'Team A'));
  await api.call('undo');
  assert.ok(ensureGroups(storage).some((q) => q.name === 'Team A'), 'undone: back');
});
