// The library's objects drawn from their files (FEAT-200, PLAN3 GZ): render/fileModels.js reads an object's
// .glb and levels as the browser does, its pieces as geometries; objects/fileCheck.js checks a file-sourced object.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileModel, pieceGeometry, regionsOf, levelFor, fileBytes, filesPending } from '../src/render/fileModels.js';
import { checkObjectFiles } from '../src/objects/fileCheck.js';
import { rigOf } from '../src/rig/rigFiles.js';

const box = (g) => (g.computeBoundingBox(), g.boundingBox);

test('an object read from its files: its mesh, its levels, its regions by piece', async () => {
  const m = await fileModel('machines/harbour/sts-crane');
  assert.equal(m.entry.id, 'machines/harbour/sts-crane');
  assert.equal(m.levels.length, 1 + m.entry.lod.levels.length, 'its full mesh and each level');
  assert.ok(m.levels[1].pos.length < m.levels[0].pos.length, 'a level is lighter');
  assert.deepEqual(regionsOf(m, 'Trolley'), m.entry.pieces.find((p) => p.name === 'Trolley').regions);
  assert.equal(regionsOf(m).length, m.levels[0].regions.length);
  assert.equal(await fileModel('machines/harbour/sts-crane'), m, 'read once, shared');
  assert.equal(levelFor(m, 5), 0);
  assert.ok(levelFor(m, 5000) > 0, 'far off: a lighter level');
});

test('the terminal crane from its file, put in the machine frame by its rig: the portal on the quay, the trolley at its joint', async () => {
  const m = await fileModel('machines/harbour/sts-crane');
  const R = rigOf('cranes', 'stsCrane');
  assert.equal(R.object, 'machines/harbour/sts-crane');
  const P = box(pieceGeometry(m, ['Portal', 'Boom'], { at: R.origin }));
  // (the rails 26 m apart round the machine's origin, the boom 36 m out past the waterside one, 12 m back past the landside one)
  assert.ok(Math.abs(P.min.y) < 1e-3, 'on the quay');
  assert.ok(Math.abs(P.max.z - (13 + 36)) < 0.5, `the boom's tip ${P.max.z}`);
  assert.ok(Math.abs(P.min.z - (-13 - 12)) < 0.6, `the backreach ${P.min.z}`);
  const T = pieceGeometry(m, 'Trolley');
  const tb = box(T);
  const t = box(pieceGeometry(m, 'Trolley', { at: [0, 0, (tb.min.z + tb.max.z) / 2] }));
  assert.ok(Math.abs(t.min.z + t.max.z) < 1e-3, 'the trolley about its joint');
  assert.ok(t.max.y > 29 && t.max.y < 31, 'under the boom');
  const g = pieceGeometry(m, null);
  assert.ok(g.getAttribute('color') && g.getAttribute('normal') && g.index.count % 3 === 0, 'coloured, lit, triangles');
});

test('the straddle carrier from its file: its frame on its wheels about its origin', async () => {
  const m = await fileModel('machines/harbour/straddle-carrier');
  const b = box(pieceGeometry(m, ['Frame', 'Cab'], { at: rigOf('cranes', 'straddleCarrier').origin }));
  assert.ok(Math.abs(b.min.y) < 1e-3 && b.max.y > 15);
  assert.ok(Math.abs(b.min.z + 2.65) < 0.05 && Math.abs(b.max.z - 3.55) < 0.05, `${b.min.z} … ${b.max.z}`);
});

test('a file-sourced object checked whole: its entry, mesh, pieces, rig and levels; a broken one is caught', async () => {
  const read = (id, n) => readFile(new URL(`../public/library/objects/${id}/${n}`, import.meta.url)).then((b) => new Uint8Array(b)).catch(() => null);
  const index = JSON.parse(await readFile(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  for (const id of ['machines/harbour/sts-crane', 'machines/harbour/straddle-carrier']) assert.deepEqual(await checkObjectFiles(read, id, index), [], id);
  const E = JSON.parse(new TextDecoder().decode(await read('machines/harbour/sts-crane', 'entry.json')));
  const broken = { ...E, pieces: [...E.pieces, { name: 'Ghost', regions: [99] }], lod: { ...E.lod, levels: [...E.lod.levels, { file: 'lod9.glb' }] } };
  const read2 = (id, n) => (n === 'entry.json' ? new TextEncoder().encode(JSON.stringify(broken)) : read('machines/harbour/sts-crane', n));
  const bad = await checkObjectFiles(read2, 'machines/harbour/sts-crane', index);
  assert.ok(bad.some((b) => /Ghost/.test(b)), 'a piece past its regions');
  assert.ok(bad.some((b) => /lod9/.test(b)), 'a level without its file');
  assert.deepEqual(await checkObjectFiles(async () => null, 'example-nothing'), ['example-nothing: no entry.json']);
});

test('the wind turbine drawn from its file: the tower on the ground, the nacelle at the hub on its yaw, the rotor on its pivot; its levels', async () => {
  const { TurbineDrawing } = await import('../src/render/campPower.js');
  const THREE = await import('three');
  const pr = { type: 'windTurbine', p: [0, 0, 0], hub: 16, R: 6.5, r0: 0.75, r1: 0.45, cable: null };
  const D = new TurbineDrawing(pr, null);
  await D.ready;
  assert.ok(D.body.visible);
  D.group.updateMatrixWorld(true);
  const B = new THREE.Box3().setFromObject(D.tower);
  assert.ok(Math.abs(B.min.y - 0.25) < 0.02, `the tower from its plinth: ${B.min.y}`);
  assert.ok(Math.abs((B.min.x + B.max.x) / 2) < 0.05 && Math.abs((B.min.z + B.max.z) / 2) < 0.05, 'about its axis');
  const n = new THREE.Vector3().setFromMatrixPosition(D.nacelle.matrixWorld);
  assert.ok(n.distanceTo(new THREE.Vector3(0, 16, 0)) < 0.02, `the yaw bearing at the hub: ${n.toArray()}`);
  const R = new THREE.Box3().setFromObject(D.rotorMesh);
  assert.ok(R.max.y - R.min.y > 9 && R.max.z - R.min.z > 11, 'its three blades');
  const full = D.rotorMesh.geometry;
  D.level = 2;
  D.showLevel();
  assert.notEqual(D.tower.geometry, full);
  assert.ok(D.rotorMesh.geometry.index.count > 0, 'far off, still its rotor (a level that dropped it: the level before)');
  const D2 = new TurbineDrawing({ ...pr, hub: 24 }, null);
  await D2.ready;
  D2.group.updateMatrixWorld(true);
  assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(D2.nacelle.matrixWorld).y - 24) < 0.05, 'another hub height: scaled to it');
});

test('the tea cup drawn from its file: its porcelain on its saucer, its tea a flat surface the level moves', async () => {
  const THREE = await import('three');
  const { TeaRenderer } = await import('../src/render/tea.js');
  const T = new TeaRenderer(new THREE.Scene());
  T.setWorld({ cups: [{ p: [1, 0, 1], color: '#f1ece2', tea: '#7a3d12', m: 0.2 }] });
  const it = T.items[0];
  for (let k = 0; k < 50 && !it.g.visible; k++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(it.g.visible, 'drawn once its file is in');
  const [cup, surf] = it.g.children;
  assert.ok(cup.geometry.index.count / 3 > 1000, 'the lathe, handle and saucer');
  surf.geometry.computeBoundingBox();
  assert.ok(Math.abs(surf.geometry.boundingBox.max.y) < 1e-6 && Math.abs(surf.geometry.boundingBox.min.y) < 1e-6, 'flat at its own level');
  assert.equal(T.items.length, 1);
});

test('the loose drum and crate drawn from their files, at each one’s size, their middle at its place; a box crate still its own dentable box', async () => {
  const THREE = await import('three');
  const { LooseRenderer } = await import('../src/render/loose.js');
  const R = new LooseRenderer(new THREE.Group());
  const at = (o) => ({ rot: [0, 0, 0], ...o });
  const drum = at({ kind: 'drum', p: [0, 0.44, 0], r: 0.29, half: 0.44 });
  const big = at({ kind: 'crate', p: [3, 0.9, 0], r: 0.9, half: 0.9 });
  const lab = at({ kind: 'crate', box: [0.3, 0.3, 0.3], look: 'wood', p: [6, 0.3, 0], r: 0.3, half: 0.3 });
  R.update({ loose: [drum, big, lab] });
  for (let k = 0; k < 50 && !R.items.get(big).children[0].geometry.index; k++) await new Promise((r) => setTimeout(r, 20));
  const box = (o) => new THREE.Box3().setFromObject(R.items.get(o));
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} ≈ ${b}`);
  near(box(drum).max.y, 0.88);
  near(box(drum).max.x, 0.302);
  near(box(big).min.y, 0);
  near(box(big).max.y, 1.8);
  near(box(big).max.x, 3.9);
  assert.ok(R.items.get(lab).userData.dentable, 'the impact lab’s crate dents');
  R.update({ loose: [] });
  const again = new LooseRenderer(new THREE.Group());
  again.update({ loose: [drum] });
  for (let k = 0; k < 50 && !again.items.get(drum).children[0].geometry.index; k++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(again.items.get(drum).children[0].geometry.index.count > 0, 'its shared shape not disposed with the first');
});

test('the security cameras drawn from their files: at their head pivot, the hood on a hardened one, the dome below its base', async () => {
  const THREE = await import('three');
  const { SurveilRenderer } = await import('../src/render/surveil.js');
  const R = new SurveilRenderer(new THREE.Group(), null);
  R.setWorld({ cctvs: [{ p: [0, 3, 0], kind: 'box', hardening: 'plain' }, { p: [2, 3, 0], kind: 'box', hardening: 'armoured' }, { p: [4, 3, 0], kind: 'dome', hardening: 'plain' }] });
  if (!R.built) R.build();
  for (let k = 0; k < 50 && R.items.some((it) => it.head.children.length < 3); k++) await new Promise((r) => setTimeout(r, 20));
  const [plain, armoured, dome] = R.items;
  const box = (it) => new THREE.Box3().setFromObject(it.g);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≈ ${b}`);
  assert.equal(plain.head.children.length, 3, 'body, lens and LED');
  assert.equal(armoured.head.children.length, 4, 'and its hood');
  near(box(plain).min.y, 2.945);
  near(box(plain).min.z, -0.28);
  near(box(armoured).max.z, 0.09);
  near(box(dome).min.y, 2.89);
  near(box(dome).max.y, 3.04);
  assert.ok(plain.led.geometry.index.count > 0, 'its LED the file’s');
  R.clear();
  assert.ok(plain.led.geometry.index.count > 0, 'the shared shapes are not disposed');
});

test('the flood light’s head and the alarms drawn from their files, where the code drew them', async () => {
  const THREE = await import('three');
  const { LampRenderer } = await import('../src/render/lamps.js');
  const R = new LampRenderer(new THREE.Group(), null);
  R.setWorld({ lamps: [{ p: [0, 6, 0], dir: [0, -0.5, 0.866], cone: 0.4, range: 20 }], alarms: [{ p: [3, 2.4, 0], face: [0, 0, 1], sound: 'siren' }, { p: [6, 2, 0], face: [1, 0, 0], sound: 'bell' }, { p: [9, 3, 0], face: [0, 0, 1], trigger: 'camera' }] });
  const all = [...R.items, ...R.alarmItems];
  const meshes = (it) => { const out = []; it.g.traverse((o) => o.isMesh && o !== it.cone && out.push(o)); return out; };
  for (let k = 0; k < 50 && all.some((it) => meshes(it).some((m) => !m.geometry.index)); k++) await new Promise((r) => setTimeout(r, 20));
  const box = (it) => { const b = new THREE.Box3(); it.g.updateMatrixWorld(true); for (const m of meshes(it)) b.union(new THREE.Box3().setFromObject(m, true)); return b; };
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≈ ${b}`);
  const [lamp, siren, bell, cam] = all.map(box);
  near(lamp.min.y, 5.865), near(lamp.max.y, 6.255), near(lamp.min.z, -0.292), near(lamp.max.z, 0.084);
  near(siren.min.y, 2.25), near(siren.max.y, 2.67), near(siren.max.z, 0.11);
  near(bell.min.x, 5.89), near(bell.max.x, 6.24), near(bell.max.y, 2.27);
  near(cam.min.y, 2.885), near(cam.max.y, 3.115);
  R.setWorld({ lamps: [], alarms: [] });
  const again = new LampRenderer(new THREE.Group(), null);
  again.setWorld({ alarms: [{ p: [0, 2, 0], face: [0, 0, 1], sound: 'siren' }] });
  for (let k = 0; k < 50 && !again.alarmItems[0].beacon.geometry.index; k++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(again.alarmItems[0].beacon.geometry.index.count > 0, 'the shared shapes outlive a world');
});

test('the city’s traffic lights drawn from their file: the body one draw, each lamp lit or dim, facing the cars that come in', async () => {
  const THREE = await import('three');
  const { CityLifeRenderer, SIGNAL_LIGHTS } = await import('../src/render/cityLife.js');
  const R = new CityLifeRenderer(new THREE.Group());
  for (let k = 0; k < 50 && !R.poles.geometry.index; k++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(R.poles.geometry.index.count / 3 > 100, 'pole, board, housing and visors');
  assert.equal(R.lamps.length, 3);
  // a junction with lights, one road out of it along +x
  const S = { y: 0, nodes: [{ i: 0, x: 0, z: 0, ctrl: 'signal', group: new Map([[0, 0]]), offset: 0, edges: [0], out: new Map([[0, [1, 0]]]), trim: new Map([[0, 8]]) }], edges: [{ halfW: 3 }], phases: null };
  R.trafficLights({ S }, 0);
  assert.equal(R.poles.count, 1);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  R.poles.getMatrixAt(0, m);
  m.decompose(p, q, s);
  const face = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  assert.ok(face.x > 0.99, 'faces along the road out, toward the cars coming in');
  const c = new THREE.Color();
  const lit = R.lamps.map((L) => (L.getColorAt(0, c), Math.max(c.r, c.g, c.b)));
  assert.equal(lit.filter((v) => v > 0.5).length, 1, 'one lamp lit');
  assert.equal(SIGNAL_LIGHTS.length, 3);
});

test('the solar park drawn from its files: one panel file instanced at every panel, the rack one strut file stretched rail by rail', async () => {
  const THREE = await import('three');
  const { ParkDrawing, parkRack, PARK_FILES } = await import('../src/render/campPower.js');
  const P = await fileModel(PARK_FILES.panel);
  assert.deepEqual(P.entry.pieces.map((p) => p.name), ['Panel', 'Frame']);
  const pr = { type: 'solarPark', p: [0, 0, 0], panels: [[-0.54, 0.9, 0], [0.54, 0.9, 0]], f: [0, 0, 1], a: [1, 0, 0], tilt: 0.5, PW: 1.05, PL: 1.75, low: 0.5, rows: 1, columns: 2, rowSpacing: 4, container: [3, 0, 3], cable: null };
  const D = new ParkDrawing(pr, null);
  await D.ready;
  assert.equal(D.panels.count, 2);
  // (the glass about its middle: the park's point is the panel's middle)
  D.panels.geometry.computeBoundingBox();
  const c = D.panels.geometry.boundingBox.getCenter(new THREE.Vector3());
  assert.ok(c.length() < 1e-6, `the glass about its middle (${c.toArray()})`);
  assert.ok(D.panels.geometry.getAttribute('uv'), 'the cells mapped');
  // (the rack: each rail and post as long as the layout says, as thick)
  const rack = D.group.children.find((m) => m.isMesh && !m.isInstancedMesh && m.geometry.getAttribute('position')?.count > 100);
  rack.geometry.computeBoundingBox();
  const R = parkRack(pr);
  assert.equal(R.length, 2 + 2 * 2);
  const w = 2 * (1.05 + 0.03);
  const mx = rack.geometry.boundingBox.max.x;
  assert.ok(mx > w / 2 + 0.03 && mx < w / 2 + 0.046, `the rack as wide as the row, its posts as thick (${mx})`);
  assert.ok(Math.abs(rack.geometry.boundingBox.min.y) < 1e-6, 'its posts on the ground');
});

test('a file read in a page: its 📦 copy when newer; a library that does not answer does not hold it (the reef’s and the harbour’s files)', async () => {
  const id = 'creatures/sea/fish', name = 'figure.glb';
  const project = new Uint8Array(await readFile(new URL(`../public/library/objects/${id}/${name}`, import.meta.url)));
  const entry = JSON.parse(await readFile(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
  // a store that never answers (IndexedDB busy or stalled): the project's file after the wait, its stage named meanwhile
  const stalled = { get: () => new Promise(() => {}), files: () => new Promise(() => {}) };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const p = fileBytes(id, name, { store: stalled, wait: 40 });
    await new Promise((ok) => setTimeout(ok, 10));
    assert.deepEqual(filesPending().map((f) => [f.file, f.stage]), [[`${id}/${name}`, 'store']], 'named while it waits on the store');
    const got = await p;
    assert.deepEqual(got, project, 'the project’s file');
    assert.deepEqual(filesPending(), [], 'no longer out');
  } finally {
    console.warn = warn;
  }
  // a copy edited here after the project's was saved: that one; one as old as the project's: the project's
  const mine = new Uint8Array([1, 2, 3]);
  const store = (rev) => ({ get: async () => ({ ...entry, rev, files: [{ name }] }), files: async () => [{ name, data: mine }] });
  assert.deepEqual(await fileBytes(id, name, { store: store((entry.rev ?? 0) + 1) }), mine, 'the newer copy');
  assert.deepEqual(await fileBytes(id, name, { store: store(entry.rev ?? 0) }), project, 'as old: the project’s');
});
