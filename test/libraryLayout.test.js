// The 📦 Objects library in folders (PLAN3 HC): each object's id its path under public/library/objects/ (by kind,
// two deep at most), public/library/layout.json the one source (scripts/libraryLayout.mjs moves by it), and an old id
// (the flat example-<thing> ones, a user's camel-mn0xsf) still found: the registry, the files, a browser's library,
// the project's loading, the rig files, a scene file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const OBJ = new URL('public/library/objects/', ROOT);
const L = JSON.parse(await readFile(new URL('public/library/layout.json', ROOT), 'utf8'));
const I = JSON.parse(await readFile(new URL('index.json', OBJ), 'utf8'));
const ids = await import('../src/objects/libraryIds.js');

/** Every object folder (one with an entry.json): its path. */
async function folders(dir = OBJ, at = '') {
  const out = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const p = at ? `${at}/${d.name}` : d.name;
    if (existsSync(new URL(`${d.name}/entry.json`, dir))) out.push(p);
    else out.push(...(await folders(new URL(`${d.name}/`, dir), p)));
  }
  return out;
}

test('the library in folders: each object at its path, its entry’s id that path, the index listing them, none left flat', async () => {
  const F = await folders();
  assert.ok(F.length >= 290, `${F.length} objects`);
  const tops = new Set(Object.keys(L.folders).map((f) => f.split('/')[0]));
  for (const id of F) {
    const parts = id.split('/');
    // (two deep at most; the pieces a folder's objects are laid from one deeper, in its parts/: buildings/city/parts,
    // props/village/parts, buildings/parts/village, the makers' (PLAN3 HI, HN))
    assert.ok(parts.length >= 2 && (parts.length <= 3 || (parts.length === 4 && parts.slice(1, 3).includes('parts'))), `${id}: a folder, two deep at most (its pieces in a parts/)`);
    assert.ok(tops.has(parts[0]), `${id}: under a folder of the layout`);
    assert.ok(L.folders[parts.slice(0, -1).join('/')], `${id}: its folder named in the layout`);
    assert.ok(!/^(example|scan)-/.test(parts.at(-1)), `${id}: a plain name`);
    const E = JSON.parse(await readFile(new URL(`${id}/entry.json`, OBJ), 'utf8'));
    assert.equal(E.id, id);
  }
  assert.deepEqual(new Set(I.items.map((x) => x.id)), new Set(F), 'the index lists the folders');
  // (every old id of the layout names an object that is there, or one placed ahead of its branch's merge: no folder
  // of it under either name yet, its place in a folder the layout names; no two the same)
  for (const [old, id] of Object.entries(L.objects)) {
    if (F.includes(id)) continue;
    // (one look of a shared figure: '<id>#<variant>', FEAT-200 GY: its object there, a figure.glb with that variant)
    if (id.includes('#')) {
      const [base, v] = id.split('#');
      assert.ok(F.includes(base) && existsSync(new URL(`${base}/figure.glb`, OBJ)) && !existsSync(new URL(`${old}/`, OBJ)), `${old} → ${id}`);
      assert.ok(v, `${old} → ${id}: a variant`);
      continue;
    }
    assert.ok(!existsSync(new URL(`${old}/`, OBJ)) && !existsSync(new URL(`${id}/`, OBJ)), `${old} → ${id}`);
    assert.ok(L.folders[id.split('/').slice(0, -1).join('/')], `${old} → ${id}: a folder the layout names`);
  }
  // (a look: named by its flat and its HC id; a duplicate folded into another object (GW: machines/harbour/dock-sheers
  // into buildings/docks/sheers) names it by its own path id as well as the flat one)
  const plain = Object.entries(L.objects).filter(([old, id]) => !id.includes('#') && !old.includes('/')).map(([, id]) => id);
  assert.equal(new Set(plain).size, plain.length);
  assert.ok(!existsSync(new URL('public/examples/objects/', ROOT)), 'the copies of the library in public/examples/objects/ are gone');
});

test('ids: an old id resolved, a plain name to its id, a scene’s old ids renamed, a folder’s heading', () => {
  assert.equal(ids.resolveObjectId('example-suv'), 'vehicles/road/suv'); // libraryLayout:keep
  assert.equal(ids.resolveObjectId('camel-mn0xsf'), 'imported/camel'); // libraryLayout:keep
  assert.equal(ids.resolveObjectId('vehicles/road/suv'), 'vehicles/road/suv');
  assert.equal(ids.resolveObjectId('my-thing-x1y2z3'), 'my-thing-x1y2z3');
  assert.equal(ids.libraryId('hat'), 'kit/headgear/hat');
  assert.equal(ids.libraryId('plateArms'), 'kit/armour/plate-arms');
  assert.equal(ids.libraryId('tree-oak'), 'nature/trees/oak');
  assert.equal(ids.libraryId('dog-husky'), 'creatures/animals/dog-shepherd#husky'); // (a breed of the shepherd's figure, FEAT-200)
  assert.equal(ids.resolveObjectId('example-dog-husky'), 'creatures/animals/dog-shepherd');
  assert.equal(ids.objectVariant('example-dog-husky'), 'husky');
  assert.equal(ids.objectVariant('creatures/animals/leopard'), 'leopard');
  assert.equal(ids.resolveObjectId('creatures/animals/cat#leopard'), 'creatures/animals/cat');
  assert.equal(ids.objectVariant('creatures/animals/cat'), null);
  assert.equal(ids.objectPath('creatures/animals/dog-shepherd#wolf'), 'creatures/animals/dog-shepherd');
  assert.equal(ids.libraryId('kit/headgear/hat'), 'kit/headgear/hat');
  assert.ok(ids.oldIdsOf('kit/headgear/hat').includes('example-hat')); // libraryLayout:keep
  const scene = { objects: [{ type: 'imported', params: { id: 'example-crate', name: 'Wooden crate' } }, { type: 'animal', params: { body: 'camel-mn0xsf' } }], note: 'example-gate' }; // libraryLayout:keep
  const S = ids.renameObjectIds(scene);
  assert.equal(S.objects[0].params.id, 'props/containers/crate');
  assert.equal(S.objects[1].params.body, 'imported/camel');
  assert.equal(S.note, 'example-gate', 'not an object: kept'); // libraryLayout:keep
  assert.equal(scene.objects[0].params.id, 'example-crate', 'the value itself not changed'); // libraryLayout:keep
  const same = { a: ['x', { b: 1 }] };
  assert.equal(ids.renameObjectIds(same), same, 'nothing old: the same value');
  assert.equal(ids.objectFolder('vehicles/two-wheel/bicycle'), 'vehicles/two-wheel');
  assert.equal(ids.folderLabel('vehicles/two-wheel'), 'Vehicles › Two-wheel');
  assert.equal(ids.objectPath('kit/headgear/a b'), 'kit/headgear/a%20b');
});

test('an old id still found: the registry, the object’s files, a scene file, the rig files', async () => {
  const { registerEntries, getEntry } = await import('../src/objects/modelLibrary.js');
  registerEntries([{ id: 'props/containers/crate', name: 'Wooden crate' }]);
  assert.equal(getEntry('example-crate')?.id, 'props/containers/crate'); // libraryLayout:keep
  const { fileModel } = await import('../src/render/fileModels.js');
  const M = await fileModel('example-radio-mast'); // libraryLayout:keep
  assert.equal(M.id, 'machines/comms/radio-mast');
  assert.equal(M.entry.id, 'machines/comms/radio-mast');
  assert.ok(M.levels[0].pos.length > 100);
  assert.equal(await fileModel('machines/comms/radio-mast'), M, 'one read, by either id');
  const { readSceneFile } = await import('../src/files/sceneFile.js');
  const R = readSceneFile({ format: 'fireSim.scene', version: 1, scene: { world: { size: [10, 10, 10] }, objects: [{ type: 'imported', params: { id: 'example-barrel' } }] } }); // libraryLayout:keep
  assert.equal(R.scene.objects[0].params.id, 'props/containers/barrel');
  const { rigsOfObject } = await import('../src/rig/rigFiles.js');
  const a = rigsOfObject('example-sts-crane'); // libraryLayout:keep
  assert.ok(a.length && a[0].rig.object === 'machines/harbour/sts-crane', 'the crane’s rig by its old id');
  assert.deepEqual(rigsOfObject('machines/harbour/sts-crane').map((r) => r.id), a.map((r) => r.id));
});

test('a browser that kept objects under old ids: moved to their ids now, edits kept; the project loaded over it', async () => {
  const { ModelStore } = await import('../src/objects/modelStore.js');
  const { loadProjectLibrary, migrateOldIds } = await import('../src/objects/projectLibrary.js');
  const disk = async (url) => {
    const buf = await readFile(new URL(`public/${decodeURIComponent(String(url))}`, ROOT)).catch(() => null);
    return { ok: !!buf, status: buf ? 200 : 404, json: async () => JSON.parse(buf.toString('utf8')), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  };
  const S = new ModelStore();
  // (edited here, under its old id, after the project's was saved: a newer rev)
  const old = JSON.parse(await readFile(new URL('props/containers/crate/entry.json', OBJ), 'utf8'));
  await S.putFiles('example-crate', [{ name: 'object.glb', data: new Uint8Array([1, 2, 3]) }]); // libraryLayout:keep
  await S.save({ ...old, id: 'example-crate', name: 'My crate', rev: (old.rev ?? 0) + 5 }, { register: false }); // libraryLayout:keep
  // (one not edited, its old id: the project's wins)
  await S.save({ id: 'camel-mn0xsf', name: 'Camel', rev: 0, savedAt: '2000-01-01T00:00:00.000Z' }, { register: false }); // libraryLayout:keep
  assert.equal((await S.get('example-crate')).name, 'My crate'); // libraryLayout:keep
  const out = await loadProjectLibrary(S, { fetch: disk });
  assert.deepEqual(out.renamed.map((r) => r[1]).sort(), ['imported/camel', 'props/containers/crate']);
  const ids0 = await S.ids();
  assert.ok(!ids0.some((k) => /^example-|camel-mn0xsf/.test(k)), 'no old id left'); // libraryLayout:keep
  const E = await S.get('props/containers/crate');
  assert.equal(E.name, 'My crate', 'the edit kept, under the new id');
  assert.deepEqual([...(await S.files('props/containers/crate'))[0].data], [1, 2, 3], 'its files moved with it');
  assert.equal((await S.get('example-crate')).id, 'props/containers/crate', 'asked by its old id: found'); // libraryLayout:keep
  assert.ok((await S.get('imported/camel')).rev >= 1 || (await S.get('imported/camel')).savedAt > '2000', 'the project’s camel over the old copy');
  assert.ok((await S.get('kit/headgear/hat'))?.name, 'the rest of the project loaded by its ids');
  assert.deepEqual(await migrateOldIds(S), [], 'once');
});

test('the script: a whole id rewritten, a line kept, a new object placed by its tags; nothing left to do', async () => {
  const M = await import('../scripts/libraryLayout.mjs');
  const rw = M.idRewriter({ 'example-dog': 'creatures/animals/dog', 'example-dog-husky': 'creatures/animals/dog-husky' }); // libraryLayout:keep
  const [t, n] = rw("a 'example-dog', example-dog-husky, example-dogs, library/objects/example-dog/x.glb\nexample-dog // libraryLayout:keep"); // libraryLayout:keep
  assert.equal(t, "a 'creatures/animals/dog', creatures/animals/dog-husky, example-dogs, library/objects/creatures/animals/dog/x.glb\nexample-dog // libraryLayout:keep"); // libraryLayout:keep
  assert.equal(n, 3);
  assert.equal(M.folderFor('example-zebra', { tags: ['zebra', 'animal', 'creature'], kind: 'creature' }), 'creatures/animals'); // libraryLayout:keep
  assert.equal(M.folderFor('example-beetle', { tags: ['beetle', 'insect', 'creature'], kind: 'creature' }), 'creatures/insects'); // libraryLayout:keep
  assert.equal(M.folderFor('example-tram', { tags: ['tram', 'vehicle'], kind: 'vehicle' }), 'vehicles/rail'); // libraryLayout:keep
  assert.equal(M.folderFor('example-galleon', { tags: ['galleon', 'ship', 'sailing ship'], kind: 'vehicle' }), 'ships/ships'); // libraryLayout:keep
  assert.equal(M.folderFor('example-poleaxe', { tags: ['gear', 'weapon', 'polearm'] }), 'kit/weapons'); // libraryLayout:keep
  assert.equal(M.folderFor('fox-ab12cd', { tags: ['animal'] }), 'imported');
  assert.equal(M.plainName('fox-ab12cd'), 'fox');
  assert.equal(M.plainName('example-tree-oak'), 'tree-oak'); // libraryLayout:keep
  const R = await M.run({ check: true, log: () => {} });
  assert.deepEqual(R.todo, [], 'the layout is done (run node scripts/libraryLayout.mjs)');
});
