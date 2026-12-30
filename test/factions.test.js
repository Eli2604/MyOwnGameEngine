// FEAT-243 (6): the nations and the armies' sides in one factions file (src/files/rules/factions.json), their
// relations, and a story's action setting one. WP-WOUNDSAVE (the user's "make uniform"): the Story's Factions pane
// 💾 Save to the project writes them into the file through the dev server (files/rulesToProject.js, POST /__dev/rules; a fake
// fetch here, scripts/devRules.mjs writing a copy in a temporary folder); with no dev server it says so (WP-SAVEUNIFORM:
// no download by itself), ⇩ Export hands the file over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { FACTIONS, FACTION_IDS, relationOf, setRelation, resetRelations, relationAction, setFaction, factionsToSave, factionsSaved, saveFactions, factionsData, FACTIONS_KEY } from '../src/ai/factions.js';
import { saveFactionsToProject } from '../src/files/rulesToProject.js';
import { writeRules, WRITABLE } from '../scripts/devRules.mjs';
import { installFakeDom } from './fakeDom.js';
import { NATIONS, NATION_IDS, friends, piratical } from '../src/ai/nations.js';
import { hostile } from '../src/ai/sides.js';
import { doAction } from '../src/story/runner.js';
import { WORLD_ACTIONS } from '../src/logic/rules.js';

test('one file: the nations with their flags, the armies\' sides', () => {
  for (const id of ['spain', 'britain', 'france', 'pirates', 'netherlands', 'blue', 'red', 'green']) assert.ok(FACTION_IDS.includes(id), id);
  assert.deepEqual(NATION_IDS, ['spain', 'britain', 'france', 'pirates', 'netherlands']);
  assert.equal(NATIONS.britain.name, 'Great Britain');
  assert.equal(NATIONS.spain.adjective, 'Spanish');
  // (the flags as they were painted: Spain red over gold, the British red ensign's union, the Dutch blue foot)
  assert.deepEqual(NATIONS.spain.ensign(0.5, 0.1), [0.72, 0.09, 0.08]);
  assert.deepEqual(NATIONS.spain.ensign(0.5, 0.5), [0.95, 0.76, 0.15]);
  assert.deepEqual(NATIONS.britain.ensign(0.8, 0.8), [0.72, 0.09, 0.08]);
  assert.deepEqual(NATIONS.netherlands.ensign(0.5, 0.9), [0.1, 0.16, 0.42]);
  assert.deepEqual(NATIONS.pirates.pennant(0.5, 0.5), [0.04, 0.04, 0.04]);
  assert.equal(FACTIONS.blue.kind, 'side');
});

test('by default every two are at war; the pirates with all but pirates', () => {
  resetRelations();
  assert.equal(relationOf('spain', 'spain'), 'self');
  assert.equal(relationOf('spain', 'britain'), 'hostile');
  assert.ok(!friends({ nation: 'spain' }, { nation: 'britain' }));
  assert.ok(friends({ nation: 'pirates' }, { nation: 'pirates' }));
  assert.ok(piratical({ nation: 'pirates' }));
  assert.ok(hostile('blue', 'red'));
  assert.ok(hostile('red', 'green'));
  assert.ok(!hostile('blue', 'blue'));
  assert.ok(!hostile('blue', 'neutral'));
  assert.ok(hostile('red', 'beast'), 'a dragon: everybody\'s enemy');
});

test('a relation set: ships and armies read it; the pirates stay hostile', () => {
  resetRelations();
  const w = { time: 12, events: [] };
  assert.equal(setRelation('spain', 'france', 'allied', w), 'allied');
  assert.ok(friends({ nation: 'france' }, { nation: 'spain' }));
  assert.equal(w.events.at(-1).type, 'relation');
  assert.equal(w.relations['france|spain'], 'allied');
  setRelation('pirates', 'spain', 'allied');
  assert.equal(relationOf('spain', 'pirates'), 'hostile');
  assert.equal(setRelation('blue', 'green', 'friends'), null, 'not a relation');
  setRelation('blue', 'green', 'neutral');
  assert.ok(!hostile('green', 'blue'));
  assert.ok(hostile('green', 'red'));
  resetRelations();
  assert.ok(hostile('green', 'blue'));
});

test('a story\'s (or a rule\'s) action sets one', () => {
  resetRelations();
  assert.ok(WORLD_ACTIONS.includes('relation'));
  const w = { time: 0, events: [] };
  doAction({ relation: [{ a: 'britain', b: 'netherlands', is: 'allied' }, { a: 'red', b: 'green', is: 'neutral' }] }, w, {});
  assert.ok(friends({ nation: 'britain' }, { nation: 'netherlands' }));
  assert.ok(!hostile('red', 'green'));
  assert.equal(relationAction(w, { a: 'x', b: 'x', is: 'allied' }), 0);
  resetRelations();
});

test('a faction edited is live in its readers', () => {
  const was = FACTIONS.france.name;
  setFaction('france', { name: 'the Kingdom of France' });
  assert.equal(NATIONS.france.name, 'the Kingdom of France');
  setFaction('france', { name: was });
});

/* ------------------------------------------------------------------ WP-WOUNDSAVE: into the project's file */

const FILE_TEXT = fs.readFileSync(new URL('../src/files/rules/factions.json', import.meta.url), 'utf8');
const FILE = JSON.parse(FILE_TEXT);
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const fakeFetch = (status, body, posts = []) => async (url, o) => (posts.push([url, JSON.parse(o.body)]), { ok: status < 300, status, json: async () => body });

test('the dev server writes factions.json\'s factions and relations only, in the file\'s own layout', async () => {
  assert.deepEqual(Object.keys(WRITABLE['factions.json']), ['factions', 'relations']);
  const root = fs.mkdtempSync(join(tmpdir(), 'factionsave-'));
  try {
    fs.mkdirSync(join(root, 'src', 'files', 'rules'), { recursive: true });
    const p = join(root, 'src', 'files', 'rules', 'factions.json');
    fs.writeFileSync(p, FILE_TEXT);
    await writeRules(root, { file: 'factions.json', parts: { factions: FILE.factions, relations: FILE.relations } });
    assert.equal(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'), FILE_TEXT.replace(/\r\n/g, '\n'), 'nothing changed: the file as it was');
    const factions = { ...FILE.factions, france: { ...FILE.factions.france, name: 'the Kingdom of France' } };
    const relations = { ...FILE.relations, pairs: [...FILE.relations.pairs, { a: 'spain', b: 'france', is: 'allied' }] };
    const r = await writeRules(root, { file: 'factions.json', parts: { factions, relations } });
    assert.deepEqual(r.written, ['src/files/rules/factions.json']);
    const text = fs.readFileSync(p, 'utf8');
    assert.ok(text.includes('\r\n'), 'CRLF on disk');
    const J = JSON.parse(text);
    assert.equal(J.factions.france.name, 'the Kingdom of France');
    assert.deepEqual(J.relations.pairs.at(-1), { a: 'spain', b: 'france', is: 'allied' });
    assert.deepEqual(J.colours, FILE.colours, 'the rest as it was');
    assert.equal(text.replace(/\r\n/g, '\n'), JSON.stringify(J, null, 1) + '\n', 'its layout');
    await assert.rejects(writeRules(root, { file: 'factions.json', key: 'colours', value: {} }), /key/);
    await assert.rejects(writeRules(root, { file: 'factions.json', key: 'relations', value: { default: 'friendly', pairs: [] } }), /relations/);
    await assert.rejects(writeRules(root, { file: 'factions.json', key: 'factions', value: { 'no good': { name: 'x' } } }), /faction's id/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the Story\'s Factions pane: 💾 Save to the project through the dev server, the browser\'s copy dropped; no dev server: said so, no download; ⇩ Export always there', async () => {
  installFakeDom();
  const { mountFactionsPane } = await import('../src/story/factionsPane.js');
  const storage = memStorage();
  const was = FACTIONS.france.name;
  try {
    const d = factionsData();
    d.factions.france.name = 'the Kingdom of France';
    saveFactions(d, storage);
    assert.ok(storage.getItem(FACTIONS_KEY), 'kept in this browser');
    const posts = [];
    let downloads = 0;
    const fetch = fakeFetch(200, { written: ['src/files/rules/factions.json'], file: 'factions.json', keys: ['factions', 'relations'] }, posts);
    const box = document.createElement('div');
    const P = mountFactionsPane(box, { saveRules: () => saveFactionsToProject({ fetch, storage }), save: async () => (downloads++, 'saved') });
    const btn = box.querySelector('[data-id="factionsSave"]');
    assert.ok(btn, 'the 💾 button');
    assert.equal(btn.textContent, '💾 Save to the project');
    assert.doesNotMatch(box.textContent, /⤓ factions\.json/);
    const ex = box.querySelector('[data-id="factionsExport"]');
    assert.ok(ex, '⇩ Export always there');
    assert.equal(ex.textContent, '⇩ Export');
    assert.equal(await P.saveToProject(), 'saved');
    assert.equal(downloads, 0);
    const [url, body] = posts.at(-1);
    assert.equal(url, '/__dev/rules');
    assert.equal(body.file, 'factions.json');
    assert.deepEqual(Object.keys(body.parts), ['factions', 'relations']);
    assert.equal(body.parts.factions.france.name, 'the Kingdom of France');
    assert.equal(storage.getItem(FACTIONS_KEY), null, 'marked written: nothing more kept in this browser');
    assert.equal(FACTIONS.france.name, 'the Kingdom of France', 'still live');
    // no dev server (WP-SAVEUNIFORM): said so, kept in this browser, nothing downloaded by itself
    const P2 = mountFactionsPane(document.createElement('div'), { saveRules: () => saveFactionsToProject({ storage, fetch: fakeFetch(404, {}) }), save: async (text, name) => (downloads++, assert.equal(name, 'factions.json'), assert.equal(JSON.parse(text).factions.france.name, 'the Kingdom of France'), 'saved') });
    assert.equal(await P2.saveToProject(), 'kept');
    assert.equal(downloads, 0, 'no automatic download');
    // ⇩ Export: the whole file handed over
    assert.equal(await P2.exportFile(), 'exported');
    assert.equal(downloads, 1);
    // the server refusing: said so, no download
    const P3 = mountFactionsPane(document.createElement('div'), { saveRules: () => saveFactionsToProject({ storage, fetch: fakeFetch(400, { error: 'relations: …' }) }), save: async () => (downloads++, 'saved') });
    assert.equal(await P3.saveToProject(), 'failed');
    assert.equal(downloads, 1);
  } finally {
    factionsSaved({ factions: FILE.factions, relations: FILE.relations }, { storage: memStorage() });
    setFaction('france', { name: was });
  }
});

test('factionsToSave: the file\'s two keys as the pane has them', () => {
  const s = factionsToSave();
  assert.deepEqual(Object.keys(s), ['factions', 'relations']);
  assert.deepEqual(s, { factions: FILE.factions, relations: FILE.relations });
});
