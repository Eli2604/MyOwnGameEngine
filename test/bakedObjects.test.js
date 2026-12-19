// FEAT-177: objects the world draws with its own builders, baked as example files (objects/bakedObjects.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAKED_RECIPES } from '../src/objects/bakedObjects.js';
import { CODE_OBJECT_EXAMPLES } from '../src/objects/codeObjects.js';

const recipe = (id) => BAKED_RECIPES.find((r) => r.id === id);

test('the baked recipes are code object examples, with ids of their own', () => {
  const ids = CODE_OBJECT_EXAMPLES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
  for (const R of BAKED_RECIPES) {
    assert.ok(ids.includes(R.id), R.id);
    assert.ok(R.name && R.category && R.kind && typeof R.build === 'function', R.id);
  }
});

test('a shaped car (its file the source, FEAT-200): its body, glass, trim, lamps and four wheels as pieces, each wheel a spin in a steer, on the ground', async () => {
  const E = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../public/library/objects/vehicles/road/sedan/entry.json', import.meta.url), 'utf8'));
  const names = E.pieces.map((p) => p.name);
  for (const n of ['Body', 'Glass', 'Trim', 'Head lamps', 'Tail lamps', 'Wheel FL', 'Wheel RR']) assert.ok(names.includes(n), n);
  assert.equal(E.rig.kind, 'pivots');
  assert.equal(E.rig.pivots.length, 8);
  for (const P of E.rig.pivots) assert.ok(Math.abs(P.at[1] - 0.33) < 0.05, `${P.name} at its axle: ${P.at}`);
  assert.ok(E.rig.pivots.filter((P) => P.role === 'wheel').every((P) => P.parent === P.name.replace('wheel', 'steer')));
  assert.ok(Math.abs(E.shape.min[1]) < 1e-4, 'its lowest point on the ground');
  assert.ok(E.hitZones.length > 0 && E.hitZones.every((z) => E.pieces.some((p) => p.name === z.linkedPart)));
});

test('a village prop its file (FEAT-200, PLAN3 HN) and a creature from its figure', async () => {
  // (the village's props: their files the source, drawn and voxelized from them: models/villageProp.js)
  assert.equal(recipe('props/village/well'), undefined, 'no code makes it');
  const W = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../public/library/objects/props/village/well/entry.json', import.meta.url), 'utf8'));
  assert.ok(W.layout.points.drawing.pieces.some((p) => p.name === 'bucket'), 'its bucket drawn');
  assert.ok(W.parts.some((p) => p.tags.includes('hidden') && p.material === 'stone'), 'its voxels of stone');
  assert.ok(W.layout.parts.length > 100, 'its stones and shingles stored once, placed by its layout');
  // (the dogs, the cats and the small furred ones: their files the source, FEAT-200; one shape for the shepherd,
  // Malinois, husky and wolf, one for the tiger and the leopard)
  for (const id of ['creatures/animals/dog-shepherd', 'creatures/animals/dog-wolf', 'creatures/animals/cat', 'creatures/animals/leopard', 'creatures/animals/mouse']) assert.equal(recipe(id), undefined, `no code makes ${id}`); // libraryLayout:keep
  // (the whale: its file the source now, FEAT-200: as the file has it)
  const H = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../public/library/objects/creatures/sea/whale/entry.json', import.meta.url), 'utf8'));
  assert.equal(recipe('creatures/sea/whale'), undefined, 'no code makes it');
  assert.equal(H.physics.environment, 'sea');
  assert.equal(H.rig.pivots.length, 2, 'its pectorals on pivots');
});

// the second pass (objects/bakedModels.js): every tree kind, props from their renderers, pivots on models' prims
import { BAKED_MODEL_RECIPES, TREE_RECIPES } from '../src/objects/bakedModels.js';
import { TREE_KINDS } from '../src/models/treeKinds.js';

const model = (id) => [...TREE_RECIPES, ...BAKED_MODEL_RECIPES].find((r) => r.id === id);

test('every tree kind is an object, and the second pass is listed with the code objects', () => {
  assert.equal(TREE_RECIPES.length, Object.keys(TREE_KINDS).length);
  const ids = new Set(CODE_OBJECT_EXAMPLES.map((r) => r.id));
  for (const R of [...TREE_RECIPES, ...BAKED_MODEL_RECIPES]) assert.ok(ids.has(R.id), R.id);
});

test('a tree: trunk, branches and leaves as pieces, standing on its base', async () => {
  const T = await model('nature/trees/oak').build();
  const names = T.pieces.map((p) => p.name);
  for (const n of ['Trunk', 'Branches', 'Leaves']) assert.ok(names.includes(n), n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < T.mesh.pos.length; i += 3) (lo = Math.min(lo, T.mesh.pos[i])), (hi = Math.max(hi, T.mesh.pos[i]));
  assert.ok(Math.abs(lo) < 1e-4 && hi > 5, `0 to its crown: ${lo}..${hi}`);
});

test('a garage door, a mill wheel and a turbine on their pivots; a drawn prop (tea cup) and a voxel building', async () => {
  // (the garage: no code makes it, its file is the source, GZ's buildings)
  const G = (await (await import('../src/render/fileModels.js')).fileModel('buildings/garage')).entry;
  assert.equal(G.rig.pivots[0].parts[0], 'Door');
  // (the mill: its file the source, FEAT-200 HI: its wheel drawn, on its pivot)
  const MF = await (await import('../src/render/fileModels.js')).fileModel('buildings/mill');
  const M = MF.entry;
  assert.ok(M.pieces.some((p) => p.name === 'Water wheel') && M.rig.pivots.some((p) => p.name === 'wheel'));
  // (the turbine: no code makes it, its file is the source, FEAT-200)
  const W = (await (await import('../src/render/fileModels.js')).fileModel('machines/energy/wind-turbine')).entry;
  assert.deepEqual(W.rig.pivots.map((p) => p.name), ['yaw', 'rotor']);
  // (the tea cup: its file is the source, FEAT-200)
  const C = (await (await import('../src/render/fileModels.js')).fileModel('props/tea-cup')).levels[0];
  assert.ok(C.regions.reduce((n, r) => n + r.index.length, 0) / 3 > 200, 'its lathe, handle and saucer');
  for (let i = 0; i < MF.levels[0].pos.length; i++) assert.ok(Number.isFinite(MF.levels[0].pos[i]));
});

// the third pass: the giant spider at rest, the apes and monkeys from their sculpts, the CC0 scans as files
test('the giant spider at rest (its file the source): its feet planted, each leg’s four segments pieces on pivots in a chain, its palps', async () => {
  assert.ok(!recipe('creatures/fantasy/giant-spider'), 'no code makes it');
  const E = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../public/library/objects/creatures/fantasy/giant-spider/entry.json', import.meta.url), 'utf8'));
  const names = E.pieces.map((p) => p.name);
  for (const n of ['Carapace', 'Abdomen', 'Fang L', 'Eyes', 'Leg L1 coxa', 'Leg R4 metatarsus', 'Palp L base']) assert.ok(names.includes(n), n);
  assert.equal(E.rig.kind, 'pivots');
  assert.equal(E.rig.pivots.length, 8 * 4 + 2);
  const femur = E.rig.pivots.find((p) => p.name === 'LegL1femur');
  assert.equal(femur.parent, 'LegL1coxa', 'each segment the child of the one before');
  assert.ok([undefined, 'body'].includes(E.rig.pivots.find((p) => p.name === 'LegL1coxa').parent), 'a leg on the body');
  assert.ok(Math.abs(E.shape.min[1]) < 1e-4 && E.shape.max[1] > 0.6 && E.shape.max[1] < 1.5, `on its feet: ${E.shape.min[1]}..${E.shape.max[1]}`);
  assert.ok(E.files.some((q) => q.name === 'figure.glb'), 'its figure: each part once');
  // (its parts' sim materials: the fangs bone, the eyes glass, the rest skin)
  assert.equal(E.pieces.find((p) => p.name === 'Fang L').material, 'bone');
  assert.equal(E.pieces.find((p) => p.name === 'Eyes').material, 'glass');
});

test('the apes and monkeys (their files the source): limbs as pieces on pivots, their coat’s colours in their vertices, their figure of sculpt prims', async () => {
  const { readFile } = await import('node:fs/promises');
  const { fileModel } = await import('../src/render/fileModels.js');
  for (const [id, tall, tail] of [['creatures/animals/gorilla-silverback', 1.5, false], ['creatures/animals/monkey-langur', 0.6, true]]) {
    assert.ok(!recipe(id), `${id}: no code makes it`);
    const E = JSON.parse(await readFile(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    const names = E.pieces.map((p) => p.name);
    for (const n of ['Body', 'Head', 'Upper arm L', 'Forearm R', 'Hand L', 'Thigh R', 'Shin L', 'Foot R']) assert.ok(names.includes(n), `${id}: ${n}`);
    assert.equal(names.includes('Tail'), tail, id);
    assert.equal(E.rig.pivots.find((p) => p.name === 'elbowL').parent, 'shoulderL');
    assert.ok(E.files.some((q) => q.name === 'figure.glb'), 'its figure: the sculpt prims');
    const L = (await fileModel(id)).levels[0];
    assert.ok(L.col && L.col.length === L.pos.length, `${id}: coloured`);
    assert.ok(E.shape.max[1] > tall && E.shape.max[1] < tall * 1.3, `${id}: ${E.shape.max[1]} m`);
  }
});

test('the CC0 scans: their files in the repo, each under 5 MB, an imported object of the library with its credit', async () => {
  const { stat } = await import('node:fs/promises');
  const { SCANS, scanFileUrl, vendoredScan, SCAN_OBJECT_EXAMPLES } = await import('../src/objects/scanObjects.js');
  for (const S of SCANS) assert.ok((await stat(new URL(`../public/${scanFileUrl(S)}`, import.meta.url))).size < 5e6, S.id);
  assert.equal(vendoredScan('brass_candleholders').length, 3, 'the candelabra: its three nodes');
  assert.equal(vendoredScan('gothic_statue').length, 1);
  assert.equal(vendoredScan('nope'), null);
  // (every scan the world loads is in the repo: models/scannedProp.js, statue.js, candelabra.js)
  const { ASSETS } = await import('../src/models/scannedProp.js');
  for (const A of Object.values(ASSETS)) assert.ok(vendoredScan(A.id), A.id);
  const X = SCAN_OBJECT_EXAMPLES.find((x) => x.id === 'scans/gothic-statue');
  assert.match(X.notes, /CC0.*Benny Weimer.*polyhaven\.com\/a\/gothic_statue/);
  // (its folder its source, FEAT-200: the entry beside the .glb, its credit in its design)
  assert.equal(X.file, true);
  const E = JSON.parse((await import('node:fs')).readFileSync(new URL('../public/library/objects/scans/gothic-statue/entry.json', import.meta.url), 'utf8'));
  assert.equal(E.design?.license, 'CC0');
  const f = (await import('node:fs')).readFileSync(new URL(`../public/library/objects/scans/gothic-statue/${E.main}`, import.meta.url));
  assert.equal(new TextDecoder().decode(f.subarray(0, 4)), 'glTF');
});
