import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseModel, meshParts, entryMatrix, entryFromModel, computeShape, voxelizeTriangles, collectTriangles, orientMatrix, hullPlanes } from '../src/models/meshTools.js';
import { searchLibrary, guessMaterial, normalizeEntry, registerEntries, getEntry, unregisterEntry, encodeCells, decodeCells, libraryToJson, libraryFromJson, shapeCells } from '../src/objects/modelLibrary.js';
import { ModelStore, memoryBackend } from '../src/objects/modelStore.js';
import { buildScene } from '../src/models/voxelizer.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_HIDDEN } from '../src/sim/world.js';

const fx = (f) => ({ name: f, data: new Uint8Array(readFileSync(fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url)))) });
const close = (a, b, eps = 1e-3) => Math.abs(a - b) < eps;

test('a .glb and an .obj (with its .mtl) are read: their parts, materials and colours', async () => {
  const chair = await parseModel([fx('chair.glb')]);
  const P = meshParts(chair);
  assert.deepEqual(P.map((p) => p.name), ['Seat / Oak', 'Leg / Steel']);
  assert.equal(P[0].tris, 12);
  assert.equal(P[1].metalness, 1);
  const post = await parseModel([fx('post.obj'), fx('post.mtl')]);
  const Q = meshParts(post);
  assert.equal(Q.length, 2, 'its two groups');
  assert.deepEqual(Q.map((p) => p.matName), ['pine', 'rubber_black']);
  assert.equal(Q[1].color, '#0d0d0d', 'its .mtl colour (Kd 0.05, as sRGB)');
  // the guesses: by name, then finish, then colour
  const e = entryFromModel(chair, [fx('chair.glb')]);
  assert.deepEqual(e.parts.map((p) => p.material), ['wood', 'steel'], 'its oak: cut wood (the sim’s oak is the living tree)');
  assert.deepEqual(entryFromModel(post, [fx('post.obj'), fx('post.mtl')]).parts.map((p) => p.material), ['wood', 'rubber'], 'pine planks: wood (pine is the living tree)');
  assert.equal(guessMaterial('Cushion_01'), 'fabric');
  assert.equal(guessMaterial('Mesh.003', '#8a5a2b'), 'wood', 'brown');
  assert.equal(guessMaterial('Mesh.004', '#202020', { metalness: 0.9 }), 'steel');
  assert.equal(guessMaterial('part', '#88ccee', { opacity: 0.3 }), 'glass');
  await assert.rejects(parseModel([fx('post.mtl')]), /No \.glb/);
});

test('scale (by a factor or a real height), up axis, quarter turns, the pivot at its base', async () => {
  const chair = await parseModel([fx('chair.glb')]);
  const P = meshParts(chair);
  const a = entryMatrix(chair, P, { scale: 1 });
  assert.ok(close(a.size[0], 0.5) && close(a.size[1], 0.5) && close(a.size[2], 0.5));
  const b = entryMatrix(chair, P, { height: 0.9 });
  assert.ok(close(b.scale, 1.8) && close(b.size[1], 0.9), 'its real height: 0.9 m');
  assert.ok(close(entryMatrix(chair, P, { scale: 2 }).size[0], 1));
  // the post was made z up: 1 m along z, lying; z up stands it
  const post = await parseModel([fx('post.obj'), fx('post.mtl')]);
  const Q = meshParts(post);
  assert.ok(close(entryMatrix(post, Q, { up: 'y' }).size[1], 0.24), 'as the file has it: lying');
  const up = entryMatrix(post, Q, { up: 'z' });
  assert.ok(close(up.size[1], 1) && close(up.size[0], 0.24), 'z up: standing, 1 m');
  // a quarter turn about x lays it down again; about y it turns in place
  assert.ok(close(entryMatrix(post, Q, { up: 'z', rot: [1, 0, 0] }).size[1], 0.24));
  assert.ok(close(entryMatrix(post, Q, { up: 'z', rot: [0, 1, 0] }).size[1], 1));
  // the pivot: its base's centre at the origin (the cap at the top)
  const T = collectTriangles(post, Q, up.matrix);
  let ymin = Infinity, ymax = -Infinity, xs = 0;
  for (let i = 0; i < T.pos.length; i += 3) (ymin = Math.min(ymin, T.pos[i + 1])), (ymax = Math.max(ymax, T.pos[i + 1])), (xs += T.pos[i]);
  assert.ok(close(ymin, 0) && close(ymax, 1));
  assert.ok(close(xs / (T.pos.length / 3), 0, 0.05), 'centred');
  const capY = T.pos.filter((_, i) => i % 3 === 1 && T.part[Math.floor(i / 9)] === 1);
  assert.ok(Math.min(...capY) > 0.89, 'the cap (its rubber) at the top, after the turn');
  // (orient matrices are whole quarter turns)
  assert.deepEqual([...orientMatrix({ up: 'z' }).elements].map(Math.abs).filter((v) => v !== 0 && v !== 1), []);
});

test('voxelised: its surface and what it closes in, each cell its part; its hull', async () => {
  const chair = await parseModel([fx('chair.glb')]);
  const P = meshParts(chair);
  const { matrix } = entryMatrix(chair, P, { scale: 1 });
  const T = collectTriangles(chair, P, matrix);
  const G = voxelizeTriangles(T.pos, T.part, { cell: 0.02 });
  assert.deepEqual(G.n, [25, 25, 25]);
  const at = (x, y, z) => G.cells[Math.floor((x - G.min[0]) / G.cell) + G.n[0] * (Math.floor((y - G.min[1]) / G.cell) + G.n[1] * Math.floor((z - G.min[2]) / G.cell))];
  assert.equal(at(0.1, 0.46, 0.1), 1, 'inside the seat: the seat (part 0 + 1), filled');
  assert.equal(at(0, 0.2, 0), 2, 'the leg');
  assert.equal(at(0.2, 0.2, 0.2), 0, 'beside the leg: air');
  // seat 0.5 × 0.08 × 0.5 = 0.02 m³, leg 0.08 × 0.42 × 0.08 ≈ 0.0027 m³: cells of 8e-6 m³
  const vol = G.count * G.cell ** 3;
  assert.ok(vol > 0.02 && vol < 0.032, `its volume ${vol.toFixed(4)} m³`);
  // too fine: no more than 64 cells along its longest side
  assert.ok(voxelizeTriangles(T.pos, T.part, { cell: 0.001 }).n.every((n) => n <= 64));
  // the hull: a stool's is a frustum-like solid; the seat's corners in it, beside the leg's foot not
  const H = hullPlanes(T.pos);
  const inside = (p) => H.every(([a, b, c, d]) => a * p[0] + b * p[1] + c * p[2] <= d + 1e-6);
  assert.ok(inside([0.24, 0.49, 0.24]) && inside([0, 0.01, 0]));
  assert.ok(!inside([0.24, 0.02, 0.24]));
  // the cells kept as runs: back as they were
  const s = encodeCells(G.cells);
  assert.ok(s.length < G.cells.length / 4, 'small');
  assert.deepEqual(decodeCells(s, G.cells.length), G.cells);
});

test('in the world: voxels of its parts’ materials (hidden: its mesh drawn over them), a box, a hull', async () => {
  const chair = await parseModel([fx('chair.glb')]);
  const e = entryFromModel(chair, [fx('chair.glb')], { id: 'test-chair', name: 'Stool' });
  e.collision.cell = 0.02;
  e.shape = computeShape(chair, e).shape;
  registerEntries([e]);
  const scene = (extra = {}) => ({ world: { size: [3, 2, 3], h: 0.05, ground: 'concrete' }, objects: [{ type: 'imported', params: { id: 'test-chair', ...extra }, x: 1.5, z: 1.5 }] });
  const count = (w) => {
    const c = {};
    for (let i = 0; i < w.mat.length; i++) if (w.owner[i] === 0 && w.mat[i]) c[MATERIALS[w.mat[i]].name] = (c[MATERIALS[w.mat[i]].name] ?? 0) + 1;
    return c;
  };
  const { world } = buildScene(scene());
  const c = count(world);
  assert.ok(c.wood > 50, `its wooden seat (${c.wood})`);
  assert.ok(c.steel >= 8, `its steel leg, thinner than two voxels, still there (${c.steel})`);
  let hidden = 0;
  for (let i = 0; i < world.mat.length; i++) if (world.owner[i] === 0 && world.mat[i] && world.flags[i] & F_HIDDEN) hidden++;
  assert.equal(hidden, c.wood + c.steel, 'all hidden: its mesh drawn over them');
  const pr = world.props.find((p) => p.type === 'statueMesh');
  assert.equal(pr.imported, 'test-chair');
  assert.deepEqual(pr.materials.sort(), ['steel', 'wood']);
  // twice the size: about eight times the voxels
  const c2 = count(buildScene(scene({ scale: 2 })).world);
  assert.ok(c2.wood > c.wood * 5, `scaled (${c2.wood})`);
  // a box: all of it the material most of it is, its whole box; a hull: less than the box
  e.collision.mode = 'box';
  const box = count(buildScene(scene()).world);
  assert.deepEqual(Object.keys(box), ['wood']);
  e.collision.mode = 'hull';
  const hull = count(buildScene(scene()).world);
  assert.ok(hull.wood < box.wood && hull.wood > c.wood, `the hull between (${c.wood} < ${hull.wood} < ${box.wood})`);
  // a weight: its voxels that light
  e.collision.mode = 'voxels';
  e.kg = 3;
  const w3 = buildScene(scene()).world;
  let m = 0;
  for (let i = 0; i < w3.mat.length; i++) if (w3.owner[i] === 0 && w3.mat[i]) m += MATERIALS[w3.mat[i]].density * w3.dens[i] * 0.05 ** 3;
  assert.ok(m > 1.5 && m < 6, `about its 3 kg (${m.toFixed(1)} kg)`);
  e.kg = null;
  unregisterEntry('test-chair');
});

test('the library: search by name, tags and materials, filtered by source; as a file and back', async () => {
  const L = [
    normalizeEntry({ id: 'a', name: 'Oak chair', tags: ['furniture', 'kitchen'], parts: [{ name: 'seat', material: 'oak' }] }),
    normalizeEntry({ id: 'b', name: 'Armchair', tags: ['furniture', 'living room'], parts: [{ name: 'cushion', material: 'fabric' }] }),
    normalizeEntry({ id: 'c', name: 'Oil drum', tags: ['industrial'], parts: [{ name: 'drum', material: 'steel' }] }),
    { id: 'project:crate', name: 'Crate', tags: ['cover'], source: 'project' },
  ];
  assert.deepEqual(searchLibrary(L, 'chair').map((e) => e.id), ['b', 'a'], 'both chairs; by name (then alphabetical)');
  assert.deepEqual(searchLibrary(L, 'oak').map((e) => e.id), ['a']);
  assert.deepEqual(searchLibrary(L, 'furniture').map((e) => e.id), ['b', 'a'], 'a tag');
  assert.deepEqual(searchLibrary(L, 'steel').map((e) => e.id), ['c'], "a part's material");
  assert.deepEqual(searchLibrary(L, 'chair kitchen').map((e) => e.id), ['a'], 'every word');
  assert.deepEqual(searchLibrary(L, '', { source: 'project' }).map((e) => e.id), ['project:crate']);
  assert.equal(searchLibrary(L, '', { source: 'imported' }).length, 3);
  assert.equal(searchLibrary(L, 'nothing like it').length, 0);
  // the store: import, keep, export with the files inside, into another browser
  const S = new ModelStore(memoryBackend());
  const [{ entry }] = await S.importFiles([fx('post.obj'), fx('post.mtl')], { thumb: async () => 'data:image/png;base64,AAAA' });
  assert.equal(entry.name, 'post');
  assert.equal(entry.thumb, 'data:image/png;base64,AAAA');
  assert.ok(getEntry(entry.id), 'known to the world');
  assert.deepEqual((await S.files(entry.id)).map((f) => f.name), ['post.obj', 'post.mtl']);
  const json = JSON.parse(JSON.stringify(await S.exportJson()));
  assert.equal(json.format, 'fireSim.modelLibrary');
  const S2 = new ModelStore(memoryBackend());
  assert.equal(await S2.importJson(json), 1);
  const back = await S2.get(entry.id);
  assert.deepEqual(back.parts, entry.parts);
  assert.deepEqual(shapeCells(back), shapeCells(entry));
  const files = await S2.files(entry.id);
  assert.equal(new TextDecoder().decode(files[1].data), readFileSync(fileURLToPath(new URL('./fixtures/post.mtl', import.meta.url)), 'utf8'));
  // (and its model reads again from them)
  assert.equal(meshParts(await S2.model(entry.id)).length, 2);
  assert.throws(() => libraryFromJson({ format: 'something else' }), /Not a model library/);
  assert.equal(libraryToJson([]).entries.length, 0);
  await S.remove(entry.id);
  assert.equal(getEntry(entry.id), null);
  assert.equal((await S.list()).length, 0);
});

test('a scene with an imported object saves and loads (by library id); missing, a placeholder', async () => {
  const chair = await parseModel([fx('chair.glb')]);
  const e = entryFromModel(chair, [fx('chair.glb')], { id: 'saved-chair', name: 'Stool' });
  registerEntries([e]);
  const scene = { name: 'Kitchen', world: { size: [3, 2, 3], h: 0.05, ground: 'concrete' }, objects: [{ type: 'imported', params: { id: 'saved-chair', scale: 1.5 }, x: 1.2, z: 1.4, rotation: 90 }] };
  const saved = JSON.stringify(scene);
  assert.ok(saved.length < 400, 'the scene keeps its id, not the model');
  const loaded = JSON.parse(saved);
  assert.deepEqual(loaded.objects[0].params, { id: 'saved-chair', scale: 1.5 });
  const cells = (w) => [...w.mat].map((m, i) => (w.owner[i] === 0 && m ? `${i}:${m}` : '')).filter(Boolean).join();
  const A = buildScene(scene).world;
  const B = buildScene(loaded).world;
  assert.equal(cells(A), cells(B), 'the same voxels');
  assert.ok(cells(A).length > 0);
  // in a browser without that model: the magenta and black cube, not hidden, nothing drawn over it
  unregisterEntry('saved-chair');
  const M = buildScene(loaded).world;
  const own = [...M.mat].map((m, i) => [m, i]).filter(([m, i]) => m && M.owner[i] === 0);
  assert.ok(own.length > 20, 'the missing-model cube');
  assert.ok(own.every(([m, i]) => MATERIALS[m].name === 'plaster' && !(M.flags[i] & F_HIDDEN)));
  assert.equal(M.props.filter((p) => p.type === 'statueMesh').length, 0);
  // the model in the library again: it is back
  registerEntries([e]);
  assert.equal(cells(buildScene(loaded).world), cells(A));
  unregisterEntry('saved-chair');
});

test('set alight, it burns by its parts: the wooden seat burns, the steel leg does not burn', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const chair = await parseModel([fx('chair.glb')]);
  const e = entryFromModel(chair, [fx('chair.glb')], { id: 'burn-chair', name: 'Stool' });
  e.transform.height = 0.75;
  e.collision.cell = 0.025;
  e.shape = computeShape(chair, e).shape;
  registerEntries([e]);
  const sim = createSimulation({ world: { size: [3, 2, 3], h: 0.05, ground: 'concrete' }, objects: [{ type: 'imported', params: { id: 'burn-chair' }, x: 1.5, z: 1.5, ignite: true }] });
  for (let k = 0; k < 150; k++) sim.step(sim.dt);
  const w = sim.world;
  let woodBurnt = 0, steelBurnt = 0, hot = 0;
  for (let i = 0; i < w.mat.length; i++) {
    if (w.owner[i] !== 0) continue;
    const m = MATERIALS[w.mat[i]]?.name;
    if (w.skin[i] > 300) hot++;
    if (m === 'wood' && w.fuel[i] < 1) woodBurnt++;
    if (m === 'steel' && w.fuel[i] < 1 && MATERIALS[w.mat[i]].combustible) steelBurnt++;
  }
  assert.ok(hot > 0, 'heated where it was set alight');
  assert.ok(woodBurnt > 0, `the wood burns (${woodBurnt} voxels burning)`);
  assert.equal(steelBurnt, 0);
  unregisterEntry('burn-chair');
});
