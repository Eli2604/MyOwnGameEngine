// FEAT-369 (WP-SOURCES3): Fab, CGTrader, Mixamo and the Agora community. Fab's search on its recorded answer
// (test/fixtures/assetSources/fab-search.json, 2026-12-25), the licence gate's decisions for the new licences (the user's
// decision: local-only), the local-only import into a git-ignored folder, and what keeps local-only assets out of the
// repo: writeObject, the library's export file and the clips written to the project. No network: every fetch is a stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { licenceKey, licenceGate, importMode, gated, searchSource, sourceGet, proxied, sourceList, RULES, ADAPTERS } from '../src/objects/sources/index.js';
import * as fab from '../src/objects/sources/fab.js';
import { importLocal, importModel, localLicenceText } from '../scripts/sourceImport.mjs';
import { writeObject } from '../scripts/devObjects.mjs';
import { ModelStore } from '../src/objects/modelStore.js';
import { projectLibrary, normalizeClip } from '../src/ai/customAnims.js';

const FAB = JSON.parse(readFileSync(new URL('./fixtures/assetSources/fab-search.json', import.meta.url), 'utf8'));

test('Fab: its listing search read (CC-BY and the Standard licence), the URL it asks, the cursor', async () => {
  const items = fab.itemsOf(FAB);
  assert.equal(items.length, 3);
  const [a, , c] = items;
  assert.equal(a.source, 'fab');
  assert.equal(a.id, '45b5199c-6ad2-4992-8638-e24d0223d5fe');
  assert.equal(a.title, 'Lowpoly Realistic Rock [FREE]');
  assert.equal(a.licenceLabel, 'CC-BY');
  assert.equal(a.author, 'aldi');
  assert.equal(a.url, 'https://www.fab.com/listings/45b5199c-6ad2-4992-8638-e24d0223d5fe');
  assert.equal(a.type, 'models');
  assert.ok(a.formats.includes('glb') && a.formats.includes('fbx'));
  assert.match(a.thumb, /^https:\/\/media\.fab\.com\/.*\.jpg$/);
  assert.ok(a.manual, 'downloaded on the site');
  assert.equal(c.licenceLabel, 'Fab Standard (Personal, Professional)');
  assert.equal(licenceKey(c.licenceLabel), 'Standard');
  assert.equal(fab.licenceOf([]), 'unknown');
  // the search URL: free listings of the type, CC-BY unless all, the cursor
  const u = new URL(fab.searchUrl({ q: 'rock', type: 'textures' }));
  assert.equal(u.origin + u.pathname, 'https://www.fab.com/i/listings/search');
  assert.equal(u.searchParams.get('is_free'), '1');
  assert.equal(u.searchParams.get('listing_types'), 'material');
  assert.equal(u.searchParams.get('licenses'), 'cc-by');
  const all = new URL(fab.searchUrl({ q: 'walk', type: 'animations', all: true, cursor: 'bz0yNA==' }));
  assert.equal(all.searchParams.get('licenses'), null);
  assert.equal(all.searchParams.get('listing_types'), 'animation');
  assert.equal(all.searchParams.get('cursor'), 'bz0yNA==');
  // through the gate: every result local-only (CC-BY and Standard: the repo cannot take them)
  const asked = [];
  const r = await searchSource('fab', async (url) => (asked.push(url), FAB), { q: 'rock' });
  assert.equal(asked.length, 1);
  assert.equal(r.cursor, 'bz0yNA==');
  assert.ok(r.more);
  assert.ok(r.items.every((it) => it.importable && it.mode === 'local' && it.localOnly), 'all local-only');
  await assert.rejects(() => fab.files(null, a), /download it there/);
  // the proxy reaches www.fab.com only
  assert.equal(proxied('fab', 'https://www.fab.com/i/listings/search?q=x'), '/asset-proxy/fab/www.fab.com/i/listings/search?q=x');
  assert.throws(() => proxied('fab', 'https://evil.example.com/x'), /not one of its hosts/);
  // a get through the proxy with no key header (Fab has none)
  let seen;
  const get = sourceGet('fab', { fetchFn: async (url, o) => ((seen = { url, o }), { ok: true, json: async () => FAB }) });
  await fab.search(get, { q: 'rock' });
  assert.match(seen.url, /^\/asset-proxy\/fab\/www\.fab\.com\/i\/listings\/search\?/);
  assert.deepEqual(seen.o.headers, {});
});

test('the sources listed: Fab searched, CGTrader, Mixamo and Agora opened and imported by hand, all local-only', () => {
  const L = Object.fromEntries(sourceList().map((s) => [s.id, s]));
  assert.ok(L.fab.search && L.fab.manual && L.fab.localOnly);
  for (const id of ['cgtrader', 'mixamo', 'agora']) {
    assert.ok(L[id].manual && !L[id].search && L[id].localOnly, id);
    assert.ok(L[id].licences.length && L[id].howTo, id);
    assert.ok(!ADAPTERS[id], `${id}: no adapter (no open API)`);
    assert.deepEqual(RULES.sources[id].hosts, [], `${id}: the proxy reaches nothing of it`);
  }
  assert.ok(L.mixamo.licences.includes('Mixamo') && L.agora.licences.includes('Agora'));
  assert.ok(RULES.localOnly.about.startsWith('DECISION'), 'recorded as the user\'s decision');
});

test('the licence gate for the new licences: CC0 into the repo, local-only for the rest, Editorial and unknown refused', () => {
  const cases = [
    ['fab', 'CC-BY', 'local'],
    ['fab', 'Fab Standard (Personal, Professional)', 'local'],
    ['fab', 'CC0', 'repo'],
    ['cgtrader', 'Royalty Free', 'local'],
    ['cgtrader', 'Editorial', 'no'],
    ['cgtrader', 'something custom', 'no'],
    ['cgtrader', null, 'no'],
    ['mixamo', 'Mixamo', 'local'],
    ['mixamo', 'Adobe Mixamo', 'local'],
    ['agora', 'Agora', 'local'],
    // the earlier sources are not local-only: as before
    ['sketchfab', 'CC Attribution', 'no'],
    ['blendkit', 'royalty_free', 'no'],
    ['polyhaven', 'CC0', 'repo'],
    ['freepbr', 'CC0', 'no'],
  ];
  for (const [src, lic, want] of cases) assert.equal(importMode(src, lic).mode, want, `${src} "${lic}"`);
  assert.match(importMode('cgtrader', 'Editorial').why, /news use only/);
  assert.match(importMode('mixamo', 'Mixamo').why, /local-only/);
  // the repo's gate is unchanged: none of them is CC0
  for (const [src, lic] of [['fab', 'CC-BY'], ['cgtrader', 'Royalty Free'], ['mixamo', 'Mixamo'], ['agora', 'Agora']]) assert.equal(licenceGate(src, lic).ok, false);
  const g = gated({ source: 'cgtrader', id: 'x', licenceLabel: 'Royalty Free' });
  assert.ok(g.importable && g.localOnly && g.mode === 'local' && g.licence === 'Royalty Free');
});

test('a local-only import: written to the git-ignored folder with its licence, never into the library; the repo\'s import refuses it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wp-sources3-'));
  try {
    const glb = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(16)]);
    const item = { id: 'Walking', title: 'Walking', author: 'Adobe', url: 'https://www.mixamo.com/', licenceLabel: 'Mixamo' };
    const r = await importLocal(root, { source: 'mixamo', item, entry: { tags: ['local-only'], thumb: 'data:image/png;base64,AA' }, glb: glb.toString('base64') });
    assert.equal(r.id, 'mixamo-walking');
    const dir = join(root, RULES.localOnly.folder, 'mixamo-walking');
    assert.ok(existsSync(join(dir, 'object.glb')));
    assert.match(readFileSync(join(dir, 'LICENSE.txt'), 'utf8'), /LOCAL-ONLY[\s\S]*git-ignored/);
    const E = JSON.parse(readFileSync(join(dir, 'entry.json'), 'utf8'));
    assert.equal(E.design.localOnly, true);
    assert.equal(E.design.license, 'Mixamo');
    assert.equal(E.thumb, undefined, 'no picture inside');
    assert.ok(!existsSync(join(root, 'public')), 'nothing in the library');
    assert.ok(!existsSync(join(root, 'assets', 'CREDITS.md')), 'not in the credits');
    // refused: a licence local-only does not take, and a source that is not local-only
    await assert.rejects(() => importLocal(root, { source: 'cgtrader', item: { id: 'n', licenceLabel: 'Editorial' }, glb }), /news use only/);
    await assert.rejects(() => importLocal(root, { source: 'sketchfab', item: { id: 'n', licenceLabel: 'CC Attribution' }, glb }), /not imported local-only/);
    await assert.rejects(() => importModel(root, { source: 'mixamo', item, glb, skipOptimize: true }), /not imported: Mixamo/);
    assert.match(localLicenceText('fab', { id: 'x', licenceLabel: 'CC-BY' }), /https:\/\/www\.fab\.com\/eula/);
    // writeObject (Save to the project, the dev server's /__dev/objects) refuses a local-only entry
    await assert.rejects(() => writeObject(root, { entry: { id: 'imported/x', name: 'X', design: { localOnly: true } }, files: [] }), /local-only/);
    // the git-ignore has the folder
    assert.match(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8'), new RegExp(`^${RULES.localOnly.folder}/\\s*$`, 'm'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('local-only left out of the library\'s export file and the clips written to the project', async () => {
  const S = new ModelStore();
  await S.save({ id: 'imported/mine', name: 'Mine', tags: [], parts: [], files: [] }, { register: false });
  await S.save({ id: 'imported/mixamo-walking', name: 'Walking', tags: ['local-only'], parts: [], files: [], design: { from: 'source', source: 'mixamo', localOnly: true } }, { register: false });
  assert.deepEqual((await S.exportJson()).entries.map((e) => e.id), ['imported/mine']);
  assert.equal((await S.exportJson({ includeLocal: true })).entries.length, 2);
  const local = normalizeClip({ id: 'c_mixamo_walk', name: 'mixamo walk', source: { from: 'mixamo', licence: 'Mixamo', localOnly: true } });
  const mine = normalizeClip({ id: 'c_my_walk', name: 'my walk' });
  assert.deepEqual(local.source, { from: 'mixamo', file: '', licence: 'Mixamo', localOnly: true }, 'kept on the clip');
  const P = projectLibrary({ clips: { [local.id]: local, [mine.id]: mine } });
  assert.ok(P.clips[mine.id] && !P.clips[local.id], 'the local-only clip not written');
});
