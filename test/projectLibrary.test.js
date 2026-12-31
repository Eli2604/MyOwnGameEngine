// 📦 Objects saved to the project (scripts/devObjects.mjs) and loaded from it (src/objects/projectLibrary.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeObject, readIndex, safeName, fromThisMachine } from '../scripts/devObjects.mjs';
import { saveToProject, loadProjectLibrary } from '../src/objects/projectLibrary.js';

const GLB = Uint8Array.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);
function memStore(entries = []) {
  const E = new Map(entries.map((e) => [e.id, e])), F = new Map();
  return {
    E, F,
    async get(id) { return E.get(id) ?? null; },
    async files(id) { return (E.get(id)?.files ?? []).filter((f) => F.has(`${id}/${f.name}`)).map((f) => ({ name: f.name, data: F.get(`${id}/${f.name}`) })); },
    async putFiles(id, files) { for (const f of files) F.set(`${id}/${f.name}`, f.data); },
    async save(e) { E.set(e.id, e); return e; },
  };
}

test('an object written to the project: its files as they are, its entry, the index; odd names refused', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'proj-'));
  const entry = { id: 'm-palm1', name: 'palm', rev: 3, files: [{ name: 'palm.glb' }], parts: [{ name: 'leaves', wind: 'leaves' }], thumb: 'data:image/png;base64,iVBORw0KGgo=' };
  const r = await writeObject(root, { entry, files: [{ name: 'palm.glb', data: Buffer.from(GLB).toString('base64') }] });
  const dir = path.join(root, 'public/library/objects/m-palm1');
  assert.deepEqual([...fs.readFileSync(path.join(dir, 'palm.glb'))], [...GLB], 'the GLB as it is');
  const E = JSON.parse(fs.readFileSync(path.join(dir, 'entry.json'), 'utf8'));
  assert.equal(E.thumb, undefined, 'its picture beside it');
  assert.equal(E.thumbFile, 'thumb.png');
  assert.equal(E.parts[0].wind, 'leaves');
  assert.ok(E.motion, 'its motion map is written with it (FEAT-165)');
  assert.equal(E.motion.parts[0].name, 'leaves');
  assert.equal(E.motion.parts[0].phys.role, 'leaves');
  assert.ok(r.written.includes('public/library/objects/index.json'));
  const I = await readIndex(root);
  assert.deepEqual(I.items.map((i) => [i.id, i.rev, i.files]), [['m-palm1', 3, ['palm.glb']]]);
  await writeObject(root, { entry: { ...entry, rev: 4 }, files: [] });
  assert.equal((await readIndex(root)).items.length, 1, 'saved again: one item');
  await assert.rejects(() => writeObject(root, { entry: { id: '../evil' } }), /not a plain file name/);
  await assert.rejects(() => writeObject(root, { entry, files: [{ name: '..\\x', data: '' }] }), /not a plain file name/);
  assert.throws(() => safeName('a/b'));
  assert.ok(fromThisMachine({ headers: { host: '127.0.0.1:5173' }, socket: { remoteAddress: '127.0.0.1' } }));
  assert.ok(!fromThisMachine({ headers: { host: '127.0.0.1:5173', origin: 'https://evil.example' }, socket: { remoteAddress: '127.0.0.1' } }));
  assert.ok(!fromThisMachine({ headers: { host: '127.0.0.1:5173' }, socket: { remoteAddress: '192.168.1.4' } }));
  fs.rmSync(root, { recursive: true });
});

test('saveToProject posts the entry and its files; a server without the endpoint is said', async () => {
  const S = memStore([{ id: 'm1', name: 'camel', files: [{ name: 'camel.glb' }] }]);
  await S.putFiles('m1', [{ name: 'camel.glb', data: GLB }]);
  let body = null;
  const r = await saveToProject(S, 'm1', { fetch: async (u, o) => ((body = JSON.parse(o.body)), new Response(JSON.stringify({ written: ['x'], item: { id: 'm1', name: 'camel' } }))) });
  assert.equal(r.item.name, 'camel');
  assert.equal(body.entry.name, 'camel');
  assert.equal(Buffer.from(body.files[0].data, 'base64')[0], 0x67);
  await assert.rejects(() => saveToProject(S, 'm1', { fetch: async () => new Response('{}', { status: 404 }) }), /npm run dev/);
  await assert.rejects(() => saveToProject(S, 'nope', { fetch: async () => new Response('{}') }), /No object/);
});

test('loadProjectLibrary: the project’s objects put in the library when newer; this browser’s newer one kept', async () => {
  const site = {
    'library/objects/index.json': { format: 'fireSim.projectObjects', items: [{ id: 'a', name: 'palm', rev: 2, savedAt: '2026-12-12T10:00:00Z', files: ['palm.glb'] }, { id: 'b', name: 'camel', rev: 1, savedAt: '2026-12-12T10:00:00Z', files: ['camel.glb'] }] },
    'library/objects/a/entry.json': { id: 'a', name: 'palm', rev: 2, savedAt: '2026-12-12T10:00:00Z', files: [{ name: 'palm.glb' }] },
    'library/objects/a/palm.glb': GLB,
  };
  const fetch = async (u) => {
    const v = site[u];
    if (!v) return new Response('', { status: 404 });
    return v instanceof Uint8Array ? new Response(v) : new Response(JSON.stringify(v));
  };
  const S = memStore([{ id: 'b', name: 'camel', rev: 5, savedAt: '2026-12-12T11:00:00Z', files: [] }]);
  const r = await loadProjectLibrary(S, { fetch });
  assert.deepEqual(r.loaded, ['palm']);
  assert.deepEqual(r.kept, ['camel'], 'edited here after: kept');
  assert.equal(S.E.get('a').name, 'palm');
  assert.equal(S.F.get('a/palm.glb'), undefined, 'its file not fetched at start (lazy: when needed)');
  assert.deepEqual(await loadProjectLibrary(memStore(), { fetch: async () => new Response('', { status: 404 }) }), { loaded: [], kept: [], missing: [] }, 'no project objects: nothing');
});

test('lazy: at start the index and the entries only; an object’s files fetched when first needed, once, shared, kept; a newer entry drops the old files', async () => {
  const { ModelStore } = await import('../src/objects/modelStore.js');
  const site = {
    'library/objects/index.json': { format: 'fireSim.projectObjects', items: [{ id: 'a', name: 'palm', rev: 2, savedAt: '2026-12-12T10:00:00Z', files: ['palm.glb'] }] },
    'library/objects/a/entry.json': { id: 'a', name: 'palm', rev: 2, savedAt: '2026-12-12T10:00:00Z', files: [{ name: 'palm.glb' }], thumbFile: 'thumb.webp' },
    'library/objects/a/palm.glb': GLB,
  };
  const asked = [];
  const fetch = async (u) => {
    asked.push(u);
    await new Promise((r) => setTimeout(r, 5));
    const v = site[u];
    if (!v) return new Response('', { status: 404 });
    return v instanceof Uint8Array ? new Response(v) : new Response(JSON.stringify(v));
  };
  const S = new ModelStore();
  const r = await loadProjectLibrary(S, { fetch });
  assert.deepEqual(r.loaded, ['palm']);
  assert.deepEqual(asked, ['library/objects/index.json', 'library/objects/a/entry.json'], 'no .glb, no picture fetched at start');
  assert.equal((await S.get('a')).thumb, 'library/objects/a/thumb.webp', 'its picture: the file’s URL');
  // (opened and placed at once: one request)
  const [f1, f2] = await Promise.all([S.files('a'), S.files('a')]);
  assert.equal(asked.filter((u) => u.endsWith('.glb')).length, 1, 'one fetch for both');
  assert.equal(f1[0].data[0], 0x67);
  assert.equal(f2[0].data[0], 0x67);
  await S.files('a');
  assert.equal(asked.filter((u) => u.endsWith('.glb')).length, 1, 'kept: not fetched again');
  // (the next start: kept, nothing but the index fetched)
  asked.length = 0;
  const S2 = S;
  const r2 = await loadProjectLibrary(S2, { fetch });
  assert.deepEqual(r2.kept, ['palm']);
  assert.deepEqual(asked, ['library/objects/index.json']);
  // (the project's newer: its entry again, the old file dropped, fetched again when needed)
  site['library/objects/index.json'].items[0].rev = 3;
  site['library/objects/a/entry.json'].rev = 3;
  asked.length = 0;
  await loadProjectLibrary(S, { fetch });
  assert.equal((await S.get('a')).rev, 3);
  await S.files('a');
  assert.deepEqual(asked.filter((u) => u.endsWith('.glb')), ['library/objects/a/palm.glb']);
  // (an object not of the project, its files missing: nothing fetched)
  await S.save({ id: 'mine', name: 'mine', files: [{ name: 'x.glb' }] });
  asked.length = 0;
  assert.deepEqual(await S.files('mine'), []);
  assert.deepEqual(asked, []);
});
