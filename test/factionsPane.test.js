// FEAT-268 (5), (6): the factions edited (the Story's Factions pane, kept in the browser), the example alliance (Spain and
// France, the 1780s), every group of a scene in a faction (the Groups editor, the assistant's makeGroup / editGroup) and
// the AI's friend and foe from it; the assistant's listFactions and setFactions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), get length() { return m.size; } };
}
globalThis.localStorage ??= memory();

const F = await import('../src/ai/factions.js');
const G = await import('../src/ai/groups.js');
const { hostile } = await import('../src/ai/sides.js');
const { friends } = await import('../src/ai/nations.js');

test('the example alliance: Spain and France allied from the start, Britain against both', () => {
  F.resetFactions(memory());
  assert.equal(F.relationOf('spain', 'france'), 'allied');
  assert.equal(F.fileRelationOf('france', 'spain'), 'allied');
  assert.ok(friends({ nation: 'spain' }, { nation: 'france' }));
  assert.ok(!friends({ nation: 'britain' }, { nation: 'france' }));
  assert.equal(F.filePairs().length, 1);
  assert.match(F.filePairs()[0].note, /1780s/);
});

test('the factions edited and kept: a faction added, a pair set, back to the file\'s', () => {
  const S = memory();
  F.resetFactions(S);
  const d = F.factionsData();
  assert.equal(d.format, 'fireSim.factions');
  d.factions.rebels = { name: 'The rebels', adjective: 'rebel', kind: 'side', colour: 'orange' };
  d.relations.pairs.push({ a: 'rebels', b: 'blue', is: 'allied' });
  F.saveFactions(d, S);
  assert.ok(F.FACTION_IDS.includes('rebels'));
  assert.equal(F.relationOf('rebels', 'blue'), 'allied');
  assert.ok(!hostile('rebels', 'blue'));
  assert.ok(hostile('rebels', 'red'));
  assert.ok(S.getItem(F.FACTIONS_KEY));
  // (a page opened again: the kept edits put in place)
  F.resetFactions(memory());
  assert.ok(!F.FACTION_IDS.includes('rebels'));
  F.loadFactions(S);
  assert.equal(F.FACTIONS.rebels.name, 'The rebels');
  // (setPair on the file's pairs; null: the default again; removeFaction takes its pairs too)
  assert.equal(F.setPair('britain', 'netherlands', 'neutral'), 'neutral');
  assert.equal(F.relationOf('netherlands', 'britain'), 'neutral');
  F.setPair('britain', 'netherlands', null);
  assert.equal(F.relationOf('netherlands', 'britain'), 'hostile');
  assert.ok(F.removeFaction('rebels'));
  assert.ok(!F.filePairs().some((p) => p.a === 'rebels' || p.b === 'rebels'));
  F.resetFactions(S);
  assert.equal(S.getItem(F.FACTIONS_KEY), null);
  assert.equal(F.FACTIONS.rebels, undefined);
  assert.equal(F.relationOf('spain', 'france'), 'allied');
});

test('every group in a faction: its side\'s by default; a faction sets its side; the AI\'s side is its faction', () => {
  F.resetFactions(memory());
  const squad = G.normalizeGroup({ name: 'A', kind: 'squad', side: 'enemy', members: [] });
  assert.equal(squad.faction, undefined, 'its side\'s own: not written');
  assert.equal(G.groupSide(squad), 'red');
  assert.equal(G.groupSide(G.normalizeGroup({ kind: 'squad', side: 'friend' })), 'blue');
  assert.equal(G.groupSide(G.normalizeGroup({ kind: 'herd' })), 'neutral');
  // (a nation's soldiers: an enemy of yours, unless the file makes them your allies)
  const sp = G.normalizeGroup({ kind: 'squad', side: 'friend', faction: 'spain' });
  assert.equal(sp.faction, 'spain');
  assert.equal(sp.side, 'enemy');
  assert.equal(G.groupSide(sp), 'spain');
  assert.ok(!hostile(G.groupSide(sp), G.groupSide(G.normalizeGroup({ kind: 'squad', faction: 'france' }))), 'Spain and France: allies');
  assert.ok(hostile(G.groupSide(sp), G.groupSide(G.normalizeGroup({ kind: 'squad', faction: 'britain' }))));
  F.setPair('spain', 'blue', 'allied');
  assert.equal(G.normalizeGroup({ kind: 'squad', faction: 'spain' }).side, 'friend');
  F.setPair('spain', 'blue', null);
  // (an unknown faction: the side's)
  assert.equal(G.groupSide(G.normalizeGroup({ kind: 'squad', side: 'enemy', faction: 'atlantis' })), 'red');
  assert.match(G.describeGroup(sp), /Spain/);
});

test('a placed group\'s men take its faction (library/models/agentGroup.json); the scene\'s own over it', async () => {
  F.resetFactions(memory());
  const { expandGroup } = await import('../src/models/groupExpand.js');
  const def = G.normalizeGroup({ name: 'Dogs', kind: 'pack', faction: 'france', members: [{ species: Object.keys(G.GROUP_SPECIES).find((k) => G.GROUP_SPECIES[k].as === 'dog') ?? 'shepherd', count: 1 }] });
  const sideOf = (p) => {
    const out = expandGroup(p);
    return [...out.enemies, ...out.dogs][0]?.side;
  };
  const s0 = sideOf({ def, side: def.side });
  if (s0 === undefined) return; // (no dog species in this build: nothing to place)
  assert.equal(s0, 'france');
  assert.equal(sideOf({ def, side: def.side, faction: 'britain' }), 'britain');
});

async function makeApi(storage = memory()) {
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  let S = { name: 'Factions test', world: { size: [20, 6, 20], h: 0.25, ground: 'soil' }, objects: [] };
  const W = { ...defaultWeather(), time: 12 };
  const ctx = { get scene() { return S; }, weather: () => W, weatherHere: () => W, applyWeather() {}, load(d) { S = d; }, restart() {}, state: { running: true, timeScale: 1 }, view: {}, sim: { world: { events: [], time: 0, enemies: [], h: 0.25 } }, place: () => S };
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', rigAgent: 'Foot soldier', rigKind: 'human', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; }, async setMode(m) { ed.mode = m; } });
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  return { ed, api: new AssistantApi(ed, { storage }), storage };
}
const ok = (r, what = '') => {
  assert.ok(r && !r.error, `${what}: ${r?.error}`);
  return r;
};

test('the assistant: listFactions, setFactions (one undo step), a group\'s faction in makeGroup and editGroup', async () => {
  const { api, ed, storage } = await makeApi();
  F.resetFactions(storage);
  const L = ok(await api.call('listFactions'));
  assert.ok(L.factions.some((q) => q.id === 'spain' && q.name === 'Spain'));
  assert.deepEqual(L.pairs, [{ a: 'spain', b: 'france', is: 'allied' }]);
  // (a faction added and allied with you; the preview changes nothing)
  const P = ok(await api.call('setFactions', { faction: { id: 'rebels', name: 'The rebels' }, pairs: [{ a: 'rebels', b: 'blue', is: 'allied' }] }));
  assert.ok(P.preview);
  assert.equal(F.FACTIONS.rebels, undefined);
  ok(await api.call('setFactions', { faction: { id: 'rebels', name: 'The rebels' }, pairs: [{ a: 'rebels', b: 'blue', is: 'allied' }], apply: true }));
  assert.equal(F.relationOf('rebels', 'blue'), 'allied');
  assert.match(storage.getItem(F.FACTIONS_KEY), /rebels/);
  // (WP-SAVEUNIFORM: save: true writes factions.json through the dev server; none here: kept in this browser, said so)
  const Sv = ok(await api.call('setFactions', { faction: { id: 'rebels', name: 'The free rebels' }, save: true, apply: true }));
  assert.equal(Sv.kept, 'this browser');
  assert.match(Sv.notSaved, /npm run dev/);
  assert.match(storage.getItem(F.FACTIONS_KEY), /The free rebels/);
  assert.match((await api.call('setFactions', { pairs: [{ a: 'rebels', b: 'nobody', is: 'allied' }] })).error, /No faction "nobody"/);
  assert.match((await api.call('setFactions', { pairs: [{ a: 'rebels', b: 'red', is: 'friends' }] })).error, /is: one of/);
  // (a group's faction: its side follows)
  ok(await api.call('newAgent', { name: 'Mara', sculpt: 'medic', apply: true }));
  ok(await api.call('makeGroup', { name: 'Band', kind: 'squad', faction: 'rebels', members: [{ agent: 'Mara', count: 2 }], apply: true }));
  let g = G.ensureGroups(storage).find((q) => q.name === 'Band');
  assert.equal(g.faction, 'rebels');
  assert.equal(g.side, 'friend');
  ok(await api.call('editGroup', { name: 'Band', faction: 'spain', apply: true }));
  g = G.ensureGroups(storage).find((q) => q.name === 'Band');
  assert.equal(g.faction, 'spain');
  assert.equal(g.side, 'enemy');
  assert.match((await api.call('editGroup', { name: 'Band', faction: 'atlantis' })).error, /faction: one of/);
  // (a side alone: the side's faction again)
  ok(await api.call('editGroup', { name: 'Band', side: 'neutral', apply: true }));
  g = G.ensureGroups(storage).find((q) => q.name === 'Band');
  assert.equal(G.groupSide(g), 'neutral');
  // (the factions' change undone: the file's again)
  const step = ed.undo.find((u) => /factions/i.test(u.label));
  assert.ok(step, 'setFactions one undo step');
  await step.undo();
  assert.equal(F.FACTIONS.rebels, undefined);
  F.resetFactions(storage);
});
