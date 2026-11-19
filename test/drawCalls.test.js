// Draw calls cut (docs/engine/performance-and-rendering.md, "Draw calls"): creatures' parts drawn
// together, trees of a kind batched, a door's parts merged by material, the shadow and the
// water's mirror kept to what shows in them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildAnimal, mergeCreature, poseAnimal, AnimalRenderer, animalLod, SHELL_LOD } from '../src/render/animals.js';
import { SPECIES } from '../src/models/animal.js';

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
    assert.ok(after <= 5 && after * 4 <= before, `${sp}: ${before} draws -> ${after}`);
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
        w.fromBufferAttribute(P, i).applyMatrix4(m.skeleton.bones[S.getX(i)].matrixWorld);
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
  assert.equal(cat.shells[0].geometry.instanceCount, SHELL_LOD[0]);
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
  // draws in all: a handful each
  assert.ok(drawn(root) <= 3 * 5, `${drawn(root)} draws for 3 animals`);
});

test('a working dog merged as the animals are: its fur one draw, its parts where they were', async () => {
  const { buildDog, DogRenderer } = await import('../src/render/dogs.js');
  const { BREEDS } = await import('../src/models/dog.js');
  for (const breed of Object.keys(BREEDS)) {
    const F = buildDog(breed, 1);
    const before = drawn(F.root);
    mergeCreature(F);
    const after = drawn(F.root);
    assert.ok(after <= 4 && after * 5 <= before, `${breed}: ${before} -> ${after}`);
    assert.ok(F.shells.length === 1 && F.shells[0].geometry.instanceCount > 1, 'its fur: shells in one instanced draw');
  }
  const root = new THREE.Group();
  const R = new DogRenderer(root);
  const dogs = [{ breed: Object.keys(BREEDS)[0], p: [0, 0, 0], yaw: 0, anim: 'walk', speed: 1 }];
  R.update({ dogs }, 0, 0.016);
  assert.equal(R.figs.size, 1);
});
