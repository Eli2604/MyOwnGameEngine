// Draw calls cut (docs/engine/performance-and-rendering.md, "Draw calls"): creatures' parts drawn
// together, trees of a kind batched, a door's parts merged by material, the shadow and the
// water's mirror kept to what shows in them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildAnimal, mergeCreature, poseAnimal, AnimalRenderer, animalLod, SHELL_LOD } from '../src/render/animals.js';
import { shellsAt } from '../src/render/furClose.js';
import { creatureFaceLod } from '../src/render/creatureFace.js';
import { SPECIES } from '../src/files/creatures.js';

const drawn = (root) => {
  let n = 0;
  root.traverseVisible((o) => (o.isMesh || o.isPoints || o.isLine) && n++);
  return n;
};

test('a creature merged: a few draws where its parts were each one, every vertex where its part puts it', () => {
  for (const sp of Object.keys(SPECIES)) {
    const F = buildAnimal(sp, undefined, 1);
    if (F.world) continue; // (a snake: one mesh along where it lies)
    const before = drawn(F.root);
    mergeCreature(F);
    const after = drawn(F.root);
    // (WP-ANIMALHEADS, 2 and 3: its close face's draws of their own at the close rungs only, known-limitations; past them
    // its draws as before)
    const face = F.faceDraws?.length ?? 0;
    assert.ok(after - face <= 5 && (before <= 5 || (after - face) * 4 <= before), `${sp}: ${before} draws -> ${after} (${face} its close face's)`);
    creatureFaceLod(F, 2);
    assert.equal(drawn(F.root), after - face, `${sp}: far off, no close face`);
    creatureFaceLod(F, 0);
    // posed after the merge, as in a frame: the skinned vertex is the part's vertex where the part is
    poseAnimal(F, { species: sp, anim: 'walk', speed: 1, p: [0, 0, 0] }, 1.3, 0.016);
    F.root.position.set(3, 1, -2);
    F.root.rotation.y = 0.7;
    F.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    const w = new THREE.Vector3();
    let err = 0;
    for (const m of F.merged) {
      m.skeleton.update();
      const P = m.geometry.attributes.position;
      const S = m.geometry.attributes.skinIndex;
      for (let i = 0; i < P.count; i += 5) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        // (its first bone with its inverse: a part's own is identity; a digit's its place in the part, WP-CREATUREDIGITS)
        w.fromBufferAttribute(P, i).applyMatrix4(new THREE.Matrix4().multiplyMatrices(m.skeleton.bones[S.getX(i)].matrixWorld, m.skeleton.boneInverses[S.getX(i)]));
        err = Math.max(err, v.distanceTo(w));
      }
      // (culled by a sphere round the whole creature: every vertex inside it)
      const s = m.boundingSphere.clone().applyMatrix4(m.matrixWorld);
      for (let i = 0; i < P.count; i += 5) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        assert.ok(s.distanceToPoint(v) <= 1e-6, `${sp}: a vertex outside its bounds`);
      }
    }
    assert.ok(err < 1e-5, `${sp}: skinned off by ${err}`);
    // the fur one instanced draw of every shell
    for (const m of F.shells) assert.equal(m.geometry.instanceCount, SHELL_LOD[0]);
  }
});

test('the animals drawn: one figure for every animal of the world in sight, fewer shells and no shadow far off', () => {
  const root = new THREE.Group();
  const R = new AnimalRenderer(root);
  const animals = [
    { species: 'cat', p: [2, 0, 0], yaw: 0 },
    { species: 'pigeon', p: [20, 0, 0], yaw: 0 },
    { species: 'mouse', p: [5, 0, 0], yaw: 0 },
    { species: 'gull', p: [50, 0, 0], yaw: 0 },
    { species: 'crow', p: [500, 0, 0], yaw: 0 }, // (beyond sight: not built)
  ];
  R.update({ animals }, 0, 0.016, new THREE.Vector3(0, 1, 0));
  assert.equal(R.figs.size, 4);
  for (const a of animals.slice(0, 4)) assert.ok(R.figs.get(a).root.visible && R.figs.get(a).root.parent === R.group && R.group.parent === root);
  const cat = R.figs.get(animals[0]);
  const gull = R.figs.get(animals[3]);
  assert.equal(animalLod(2), 0);
  assert.equal(animalLod(50), 2);
  // (WP-FURCLOSE2: within fur.json close.shells.near, the shells between them too)
  assert.equal(cat.shells[0].geometry.instanceCount, shellsAt(SHELL_LOD[0], Math.hypot(2, 1)));
  assert.ok(cat.casters.every((m) => m.castShadow), 'a cat close by casts its shadow');
  assert.ok(gull.casters.every((m) => !m.castShadow), 'a gull far off none');
  assert.ok(gull.details.every((m) => !m.visible), "a far bird's small parts not drawn");
  // the mouse never casts one
  assert.ok(R.figs.get(animals[2]).casters.every((m) => !m.castShadow));
  // the cat walks away: fewer shells
  animals[0].p = [25, 0, 0];
  R.update({ animals }, 0.1, 0.016, new THREE.Vector3(0, 1, 0));
  assert.equal(cat.shells[0].geometry.instanceCount, SHELL_LOD[1]);
  // one gone from the world: its figure too
  animals.splice(1, 1);
  R.update({ animals }, 0.2, 0.016, new THREE.Vector3(0, 1, 0));
  assert.equal(R.figs.size, 3);
  // draws in all: a handful each (WP-ANIMALHEADS: and the close faces' draws of the near ones, at the close rungs only)
  const faces = [...R.figs.values()].reduce((n, F) => n + (F.root.visible ? (F.faceDraws ?? []).filter((m) => m.visible).length : 0), 0);
  assert.ok(drawn(root) - faces <= 3 * 5, `${drawn(root)} draws for 3 animals (${faces} their close faces')`);
  // a snake (one mesh in the world's frame, its rings' radii its own): drawn where it lies, no NaN
  // (its culling radius once overwrote its rings' radii: every vertex NaN)
  const snakes = [{ species: 'grassSnake', p: [3, 0, 1], yaw: 0.5, anim: 'bask', speed: 0 }, { species: 'adder', p: [4, 0, 2], yaw: 1, anim: 'move', speed: 0.2, wave: 0.1 }];
  for (let t = 0; t < 3; t++) R.update({ animals: snakes }, t * 0.05, 0.05, new THREE.Vector3(0, 1, 0));
  for (const a of snakes) {
    // (skinned on its spine's bones, FEAT-208: its vertices where its bones put them)
    const m = R.figs.get(a).mesh, g = m.geometry, c = new THREE.Vector3(), v = new THREE.Vector3();
    m.skeleton?.update();
    for (let i = 0; i < g.attributes.position.count; i++) c.add(m.isSkinnedMesh ? m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld) : v.fromBufferAttribute(g.attributes.position, i));
    c.divideScalar(g.attributes.position.count);
    assert.ok(Number.isFinite(c.x + c.y + c.z), `${a.species}: every vertex a number`);
    assert.ok(Math.hypot(c.x - a.p[0], c.z - a.p[2]) < 1.5, `${a.species}: where it lies`);
  }
});

test('a working dog merged as the animals are: its fur one draw, its parts where they were', async () => {
  const { buildDog, DogRenderer } = await import('../src/render/dogs.js');
  const { BREEDS } = await import('../src/files/creatures.js');
  for (const breed of Object.keys(BREEDS)) {
    const F = buildDog(breed, 1);
    const before = drawn(F.root);
    mergeCreature(F);
    const after = drawn(F.root) - (F.faceDraws?.length ?? 0); // (WP-ANIMALHEADS2: its close face's draws at the close rungs only)
    assert.ok(after <= 5 && after * 5 <= before, // (WP-FURCLOSE3: the nose's leather its own material, one draw more)
      `${breed}: ${before} -> ${after}`);
    assert.ok(F.shells.length === 1 && F.shells[0].geometry.instanceCount > 1, 'its fur: shells in one instanced draw');
  }
  const root = new THREE.Group();
  const R = new DogRenderer(root);
  const dogs = [{ breed: Object.keys(BREEDS)[0], p: [0, 0, 0], yaw: 0, anim: 'walk', speed: 1 }];
  R.update({ dogs }, 0, 0.016);
  assert.equal(R.figs.size, 1);
});

test('trees batched: two draws per kind and cell, every tree in one, a felled tree drawn on its own', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer, TreeBatch, TREE_BATCH_CELL, leafShare } = await import('../src/render/trees.js');
  const { explode } = await import('../src/sim/explosions.js');
  const tree = (species, x, z) => ({ type: 'tree', params: { species, height: 4, crownRadius: 1.4 }, x, z });
  // four oaks and a pine in one cell, an oak in the next
  const sim = createSimulation({ world: { size: [TREE_BATCH_CELL + 12, 7, 12], h: 0.25, ground: 'soil' }, weather: { ambient: 15 }, objects: [tree('oak', 3, 3), tree('oak', 8, 3), tree('oak', 3, 8), tree('oak', 8, 8), tree('pine', 14, 6), tree('oak', TREE_BATCH_CELL + 6, 6)], noFire: true });
  const w = sim.world;
  const root = new THREE.Group();
  const R = new TreeRenderer(root);
  R.setWorld(w);
  R.update(0, [20, 2, 30]);
  const trees = R.items.filter((it) => !it.grass);
  assert.equal(trees.length, w.trees.length);
  assert.equal(R.batches.length, 3, 'oaks in the first cell, the pine, the oak in the next');
  const batched = R.group.children.filter((m) => m.userData.treeBatch);
  assert.equal(batched.length, 6, 'a bark draw and a leaf draw each');
  for (const it of trees) assert.ok(it.batch && !it.segMesh.parent && !it.leafMesh.parent, 'not drawn on its own');
  // every tree's instances in its batch: as many as it draws, its foot and height with each
  for (const b of R.batches) {
    assert.equal(b.bark.count, b.members.reduce((s, it) => s + it.segMesh.instanceMatrix.count, 0));
    assert.equal(b.leaf.count, b.members.reduce((s, it) => s + it.leafMesh.count, 0));
    const T = b.leaf.geometry.attributes.aTree.array;
    let n = 0;
    for (const it of b.members) {
      for (let e = 0; e < 3; e++) assert.ok(Math.abs(T[n * 4 + e] - it.foot[e]) < 1e-5);
      n += it.leafMesh.count;
    }
  }
  // further off: fewer leaf cards, packed again (in steps of √2, at least an eighth)
  assert.equal(leafShare(10), 1);
  assert.ok(leafShare(60) < 1 && leafShare(60) >= 0.125);
  assert.equal(leafShare(61), leafShare(60), 'a step, not a slope: nothing packed again for a metre');
  const b0 = trees[0].batch;
  const before = b0.leaf.count;
  R.update(0.1, [3, 2, 300]);
  assert.ok(b0.leaf.count < before, `fewer cards far off (${before} -> ${b0.leaf.count})`);
  assert.equal(b0.leaf.count, b0.members.reduce((s, it) => s + it.leafMesh.count, 0));
  // shadows: the bark casts; a place you are not in (render/scenery.js) none
  assert.ok(b0.bark.castShadow);
  R.castShadows = false;
  R.update(0.2, [3, 2, 300]);
  assert.ok(!b0.bark.castShadow && !b0.leaf.castShadow);
  // felled: out of its batch, drawn on its own
  explode(sim, [3.4, 0.4, 3], 3e5);
  explode(sim, [2.6, 0.4, 3], 3e5);
  const felled = trees.find((it) => it.t === w.trees[0]);
  assert.ok(w.trees[0].fall, 'felled');
  R.update(0.3, [20, 2, 30]);
  assert.ok(!felled.batch && felled.segMesh.parent === R.group && felled.leafMesh.parent === R.group);
  assert.ok(!b0.members.includes(felled));
  assert.equal(b0.bark.count, b0.members.reduce((s, it) => s + it.segMesh.instanceMatrix.count, 0));
});

test('doors: their parts merged, the shut ones drawn together by cell; one that opens or chars drawn by itself', async () => {
  const { SCENARIOS } = await import('./scenes.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { DoorRenderer, HIDDEN_LAYER } = await import('../src/render/doors.js');
  const { toggleDoor } = await import('../src/sim/doors.js');
  const zone = SCENARIOS.fantasy.zones.island;
  const world = buildScene({ world: zone.world, objects: zone.objects, weather: SCENARIOS.fantasy.weather }).world;
  assert.ok(world.doors.length >= 2, 'the island has doors');
  const root = new THREE.Group();
  const dr = new DoorRenderer(root);
  dr.setWorld(world);
  const camera = new THREE.PerspectiveCamera();
  const drawnBy = (cam) => {
    let n = 0;
    dr.group.traverseVisible((o) => o.isMesh && o.layers.test(cam.layers) && n++);
    return n;
  };
  // every shut door in a batch; its own meshes on a layer no camera draws
  for (const it of dr.items) {
    assert.ok(it.batched?.length, 'batched');
    it.leaf.traverse((m) => m.isMesh && assert.ok(!m.layers.test(camera.layers)));
  }
  const parts = dr.items.reduce((s, it) => s + it.batched.length, 0);
  assert.equal(drawnBy(camera), dr.batches.size, `${dr.items.length} doors (${parts} merged parts) in ${dr.batches.size} draws`);
  assert.ok(dr.batches.size <= parts);
  // a plank door: its planks one mesh (one material, the tones in its vertices)
  const it = dr.items.find((x) => x.mats.length === 1 && x.mats[0].vertexColors);
  if (it) {
    let wood = 0;
    it.leaf.traverse((m) => m.isMesh && m.material === it.mats[0] && wood++);
    assert.equal(wood, 1, 'its planks merged');
  }
  // opened: out of its batch (collapsed there), drawn by itself
  const k = dr.items[0].k;
  const door = dr.items[0];
  const { b, start, count } = door.batched[0];
  toggleDoor({ world }, k, true);
  for (let n = 0; n < 10; n++) dr.update(0.05);
  assert.equal(door.batched, null);
  const P = b.mesh.geometry.attributes.position.array;
  assert.ok(P.subarray(start * 3, (start + count) * 3).every((x) => x === 0), 'its vertices in the batch collapsed');
  door.leaf.traverse((m) => m.isMesh && assert.ok(m.layers.test(camera.layers), 'its own meshes drawn'));
  assert.equal(drawnBy(camera), dr.batches.size + door.leaf.children.filter((m) => m.isMesh).length);
  toggleDoor({ world }, k, false);
  // charred: out of its batch, its own colour darkened
  const other = dr.items.find((x) => x.batched && x.mats.length);
  if (other) {
    for (const i of other.d.voxels) world.char[i] = 0.8;
    dr.update(0.05);
    assert.equal(other.batched, null);
    assert.ok(other.mats[0].color.r < other.mats[0].userData.base.r);
  }
  assert.equal(HIDDEN_LAYER, 30);
});

test('people beyond ~25 m drawn as the instanced crowd, not as full figures; soldiers stay full', async () => {
  const { splitFar, crowdDrawable, FIGURE_FAR } = await import('../src/render/enemies.js');
  const civ = (x) => ({ civilian: true, actTask: 'city', p: [x, 0, 0] });
  const list = [civ(5), civ(24), civ(40), { role: 'police', p: [60, 0, 0] }, { archetype: 'soldier', squad: 'a', p: [60, 0, 0] }, { ...civ(50), held: true }];
  const dist = (e) => Math.abs(e.p[0]);
  const fullOnes = new WeakSet();
  let { full, far } = splitFar(list, dist, fullOnes);
  assert.deepEqual(full, [list[0], list[4], list[5]], 'near, a soldier, one held: full figures');
  assert.deepEqual(far, [list[1], list[2], list[3]]);
  assert.equal(full.length + far.length, list.length, 'nobody missing');
  // the hysteresis: one that came near stays a full figure a little further out
  list[1].p[0] = 20;
  ({ full } = splitFar(list, dist, fullOnes));
  assert.ok(full.includes(list[1]));
  list[1].p[0] = (FIGURE_FAR.in + FIGURE_FAR.out) / 2;
  ({ full } = splitFar(list, dist, fullOnes));
  assert.ok(full.includes(list[1]), 'between in and out: as it was');
  list[1].p[0] = FIGURE_FAR.out + 1;
  ({ far } = splitFar(list, dist, fullOnes));
  assert.ok(far.includes(list[1]));
  // no camera (a test, a precompile): everyone full
  assert.equal(splitFar(list, null, new WeakSet()).full.length, list.length);
  assert.ok(!crowdDrawable({ civilian: true, onFire: 1 }), 'burning: the full figure (its flames from its bones)');
});

test("the water's mirror leaves out small things and what is under the water, never a light", async () => {
  const { View } = await import('../src/render/view.js');
  const g = (name, ...ch) => {
    const o = new THREE.Group();
    o.name = name;
    for (const c of ch) o.add(c);
    return o;
  };
  const lamp = new THREE.PointLight();
  const decals = new THREE.Mesh();
  const fake = {
    animals: { group: g('animals') },
    doors: { group: g('doors') },
    blood: { group: g('blood', decals, lamp) }, // (its flash light inside)
    seaLife: { group: g('seaLife') },
    litter: { mesh: new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 1) },
  };
  const L = View.prototype.mirrorSkip.call(fake);
  assert.ok(L.includes(fake.animals.group) && L.includes(fake.doors.group) && L.includes(fake.seaLife.group) && L.includes(fake.litter.mesh));
  assert.ok(!L.includes(fake.blood.group), 'a group with a light in it is not hidden whole');
  assert.ok(L.includes(decals) && !L.includes(lamp), 'its other parts are');
  for (const o of L) o.traverse((c) => assert.ok(!c.isLight, 'never a light'));
});

test("mergeByMaterial: a node's still parts one mesh per material, where they were; kept and turning parts left alone", async () => {
  const { mergeByMaterial, freezeMatrices } = await import('../src/render/mergeStatic.js');
  const A = new THREE.MeshStandardMaterial();
  const B = new THREE.MeshStandardMaterial();
  const node = new THREE.Group();
  node.position.set(5, 0, 0);
  const sub = new THREE.Group();
  sub.rotation.y = 0.5;
  sub.scale.set(-1, 1, 1); // (mirrored: wound back)
  node.add(sub);
  const parts = [];
  for (let k = 0; k < 6; k++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), k % 2 ? A : B);
    m.position.set(k, k * 0.5, 0);
    (k < 3 ? node : sub).add(m);
    parts.push(m);
  }
  const wheel = new THREE.Group();
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(), A);
  wheel.add(spoke);
  node.add(wheel);
  node.updateMatrixWorld(true);
  const before = new THREE.Box3().setFromObject(node);
  const made = mergeByMaterial(node, new Set([wheel]));
  node.updateMatrixWorld(true);
  assert.equal(made.length, 2, 'one per material');
  assert.equal(drawn(node), 3, 'two merged and the turning wheel');
  assert.equal(spoke.parent, wheel);
  const after = new THREE.Box3().setFromObject(node);
  assert.ok(before.min.distanceTo(after.min) < 1e-5 && before.max.distanceTo(after.max) < 1e-5, 'where they were');
  // frozen: not composed again, but moved with the node when it is
  freezeMatrices(node, new Set([wheel]));
  assert.ok(!made[0].matrixAutoUpdate && wheel.matrixAutoUpdate);
  node.position.x = 7;
  node.updateMatrixWorld();
  assert.ok(Math.abs(new THREE.Box3().setFromObject(node).min.x - after.min.x - 2) < 1e-5);
});

test('mergeByMaterial by template: plain materials alike but for their colour merged, the colours in the vertices', async () => {
  const { mergeByMaterial, templateOf } = await import('../src/render/mergeStatic.js');
  const node = new THREE.Group();
  const reds = [0.2, 0.5, 0.9].map((r) => new THREE.MeshStandardMaterial({ color: new THREE.Color(r, 0.1, 0.1), roughness: 0.7 }));
  const shiny = new THREE.MeshStandardMaterial({ roughness: 0.1 });
  const custom = new THREE.MeshStandardMaterial();
  custom.onBeforeCompile = () => {};
  for (const [k, m] of [...reds, shiny, shiny, custom, custom].entries()) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m);
    mesh.position.x = k;
    node.add(mesh);
  }
  assert.equal(templateOf(reds[0]), templateOf(reds[2]));
  assert.notEqual(templateOf(reds[0]), templateOf(shiny));
  assert.equal(templateOf(custom), null, 'a shader of its own: by its material only');
  mergeByMaterial(node, new Set(), { template: true });
  assert.equal(drawn(node), 3, 'the reds one, the shiny one, the custom one');
  const red = node.children.find((m) => m.material.vertexColors);
  const C = red.geometry.attributes.color;
  const rs = new Set();
  for (let i = 0; i < C.count; i++) rs.add(+C.getX(i).toFixed(2));
  assert.deepEqual([...rs].sort(), [0.2, 0.5, 0.9]);
});

test('hidden objects keep their matrices as they were; shown or moved ones are updated', async () => {
  const { View } = await import('../src/render/view.js');
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const pool = new THREE.Group();
  const live = new THREE.Group();
  root.add(pool, live);
  const puff = new THREE.Mesh();
  puff.visible = false;
  pool.add(puff);
  const jet = new THREE.Mesh();
  live.add(jet);
  const fake = { scene, root };
  const frame = () => {
    View.prototype.skipHiddenMatrices.call(fake);
    scene.updateMatrixWorld();
  };
  frame();
  puff.position.set(1, 2, 3);
  jet.position.set(4, 5, 6);
  frame();
  assert.equal(new THREE.Vector3().setFromMatrixPosition(puff.matrixWorld).x, 0, 'hidden: not composed again');
  assert.equal(new THREE.Vector3().setFromMatrixPosition(jet.matrixWorld).x, 4);
  puff.visible = true;
  frame();
  assert.equal(new THREE.Vector3().setFromMatrixPosition(puff.matrixWorld).y, 2, 'shown: updated the frame it shows');
  // a renderer's group moved after all: composed again, with what is in it
  live.position.x = 10;
  frame();
  assert.equal(new THREE.Vector3().setFromMatrixPosition(jet.matrixWorld).x, 14);
  live.position.x = 0;
  frame();
  assert.equal(new THREE.Vector3().setFromMatrixPosition(jet.matrixWorld).x, 4);
  // a place moved while hidden (its matrix set by hand, as render/scenery.js does), then shown: where it is
  const place = new THREE.Group();
  place.matrixAutoUpdate = false;
  place.visible = false;
  const house = new THREE.Mesh();
  house.position.set(1, 0, 0);
  place.add(house);
  live.add(place);
  frame();
  place.position.set(100, 0, 0);
  place.updateMatrix();
  frame();
  place.visible = true;
  frame();
  assert.equal(new THREE.Vector3().setFromMatrixPosition(house.matrixWorld).x, 101, 'shown: all under it updated');
});

test('a tree shaded again as it was uploads nothing; one that chars is packed again', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const sim = createSimulation({ world: { size: [12, 7, 12], h: 0.25, ground: 'soil' }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: 'oak', height: 4, crownRadius: 1.4 }, x: 6, z: 6 }], noFire: true });
  const w = sim.world;
  const R = new TreeRenderer(new THREE.Group());
  R.setWorld(w);
  R.update(0, [6, 2, 12]);
  const it = R.items.find((x) => !x.grass);
  const b = it.batch;
  const v0 = [b.leaf.instanceColor.version, b.bark.instanceColor.version];
  for (let t = 1; t < 4; t += 0.5) R.update(t, [6, 2, 12]);
  assert.deepEqual([b.leaf.instanceColor.version, b.bark.instanceColor.version], v0, 'nothing changed: nothing uploaded');
  // its leaves char: their colour, packed again
  for (const i of it.leaves) w.char[i] = 0.6;
  R.update(5, [6, 2, 12]);
  R.update(5.6, [6, 2, 12]);
  assert.ok(b.leaf.instanceColor.version > v0[0], 'charred: uploaded');
  assert.ok(b.leaf.instanceColor.array[0] < 0.6);
  // the grass too: shaded as it was, not uploaded
  const g = R.items.find((x) => x.grass);
  if (g) {
    const gv = g.leafMesh.instanceColor.version;
    R.update(7, [6, 2, 12]);
    R.update(8, [6, 2, 12]);
    assert.equal(g.leafMesh.instanceColor.version, gv);
  }
});
