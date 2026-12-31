// WP-DOGLIMP (AAA-23): a working dog killed in play goes limp as a beast does (render/beastLimp.js BeastLimp, shared:
// the dogs' renderer takes the animals' one, render/view.js), on the dog's ragdoll (animals.rig.json dog, WP-RAGDOLL5)
// at its breed's withers × its size: at once from the pose it was in alive (it has no death clip), pushed the blow's way
// (sim/dogs.js hurtDog keeps d.killHit; sim/wounds.js shoot hurts a dog it meets), frozen at rest; under the beasts' cap
// (max); out of range, past the cap or dead from the start it lies on its side as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { BeastLimp, limpSpecOf, BEAST_LIMP } from '../src/render/beastLimp.js';
import { DogRenderer, buildDog, dogFigureReady } from '../src/render/dogs.js';
import { buildBeast, poseBeast, beastFiguresReady } from '../src/render/beasts.js';
import { BREEDS } from '../src/files/creatures.js';
import { hurtDog, dogHitBody } from '../src/sim/dogs.js';
import { hurtAnimal } from '../src/sim/fear.js';
import { shoot } from '../src/sim/wounds.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { VoxelGridCollider } from '../src/physics/index.js';
import { rigRagdoll } from '../src/physics/ragdoll.js';

const DT = 1 / 60;
const floor = () => new VoxelGridCollider({ h: 0.25, nx: 1, ny: 1, nz: 1, solid: () => false });
const W = () => ({ time: 0, events: [] });
const yOf = (o) => o.getWorldPosition(new THREE.Vector3()).y;
const xOf = (o) => o.getWorldPosition(new THREE.Vector3()).x;
const dogAt = (x = 0, breed = 'shepherd', size = 1) => ({ breed, size, p: [x, 0, 0], yaw: 0, anim: 'stand', speed: 0, health: 80, side: 'red' });

/** A dogs' renderer on a limp shared with it (as render/view.js shares the animals'), stepped as that renderer steps it. */
function rig(rules = BEAST_LIMP) {
  const L = new BeastLimp({ rules, collider: floor() });
  const R = new DogRenderer(new THREE.Group());
  R.shareLimp(L);
  return { L, R };
}
function frame(R, L, world, eye = null) {
  R.update(world, 0, DT, eye);
  L.step(DT);
}

test('the dog\'s ragdoll by its breed\'s withers × its size; its parts each carried by one of the figure\'s', async () => {
  await dogFigureReady();
  const S = BEAST_LIMP.species.dog;
  assert.ok(S?.rig && S.withers > 0 && S.clipDelay === 0, 'the dog in the rules: its rig, its withers, no death clip');
  assert.equal(limpSpecOf('dog'), rigRagdoll('animals', { id: 'dog', k: 1 }), 'a shepherd at size 1: the rig as it is');
  assert.equal(limpSpecOf('dog', 1, BEAST_LIMP, 'shepherd').parts.length, 13);
  const wolf = limpSpecOf('dog', 1, BEAST_LIMP, 'wolf');
  assert.equal(wolf, rigRagdoll('animals', { id: 'dog', k: Math.round((BREEDS.wolf.withers / S.withers) * 100) / 100 }), 'a wolf: bigger');
  assert.ok(wolf.mass > limpSpecOf('dog').mass);
  assert.ok(limpSpecOf('dog', 0.8, BEAST_LIMP, 'husky').mass < limpSpecOf('dog').mass, 'a small husky: lighter');
  // (the parted map's paths each an object of the dog's figure)
  const F = buildDog('shepherd', 1);
  for (const [bone, paths] of Object.entries(BEAST_LIMP.maps.parted)) {
    if (!limpSpecOf('dog').rest[bone]) continue;
    for (const path of paths) {
      let o = F;
      for (const k of path.split('.')) o = o?.[k];
      assert.ok(o?.isObject3D, `dog ${bone}: ${path} a part of its figure`);
    }
  }
});

test('a dog shot: its health down, dead, the blow kept; a soldier\'s own round passes his side\'s dog', () => {
  const sim = createSimulation({ world: { size: [30, 6, 30], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'dog', params: { breed: 'shepherd', start: 'guard', side: 'red' }, x: 15, z: 15, y: 'auto' }] });
  const d = sim.world.dogs[0];
  assert.ok(d && !d.dead);
  const B = dogHitBody(d);
  const from = [B.c[0] + 8, B.c[1], B.c[2]];
  const dir = [-1, 0, 0];
  // (a red soldier's own round: not into his own side's dog)
  const mate = { p: [from[0], from[1] - 1.5, from[2]], side: 'red', health: 100 };
  const h0 = d.health;
  const own = shoot(sim, from, dir, { weapon: 'rifle', shooter: mate });
  assert.ok(!own?.dog, 'his own side\'s dog: not hit');
  assert.equal(d.health, h0, 'unhurt');
  let r = null;
  for (let k = 0; k < 8 && !d.dead; k++) r = shoot(sim, from, dir, { weapon: 'rifle' });
  assert.ok(r?.dog && r.animal === d, 'the round took the dog');
  assert.ok(d.dead && d.health === 0, 'dead');
  assert.ok(d.killHit && d.killHit.dmg > 0, 'the killing blow kept (sim/dogs.js hurtDog)');
  assert.deepEqual(d.killHit.from, from);
  assert.ok(sim.world.events.some((e) => e.type === 'animalDown' && e.name === 'dog'));
});

test('a dog killed: limp at once from its pose, falls away from the blow, comes to rest and is frozen', async () => {
  await dogFigureReady();
  const { L, R } = rig();
  const d = dogAt(0);
  const world = { dogs: [d] };
  frame(R, L, world);
  const F = R.figs.get(d);
  assert.ok(F && F.limpAs === 'dog' && F.limpRest?.size > 0, 'its rest frames kept when built');
  F.root.updateMatrixWorld(true);
  const body0 = yOf(F.body), x0 = xOf(F.body);
  hurtDog(W(), d, 1000, [6, 1, 0]);
  assert.ok(d.dead && d.killHit);
  R.update(world, 0, DT);
  assert.equal(F.limp?.mode, 'limp', 'limp at once: no death clip of its own');
  assert.equal(L.count, 1);
  assert.ok(L.world.bodies.length === F.limp.rd.spec.parts.length, 'its ragdoll\'s bodies in the world');
  // (no pop at the hand-over)
  L.apply(F, F.limp, 1);
  assert.ok(Math.abs(yOf(F.body) - body0) < 0.08, `no pop (${yOf(F.body).toFixed(3)} vs ${body0.toFixed(3)})`);
  let n = 0;
  for (; n < 900 && F.limp?.mode !== 'frozen'; n++) frame(R, L, world);
  assert.equal(F.limp.mode, 'frozen', `come to rest and frozen (${n} frames)`);
  assert.equal(L.count, 0, 'frozen: not counted');
  assert.equal(L.world.bodies.length, 0, 'its bodies dropped');
  assert.equal(L.world.joints.length, 0);
  const body = yOf(F.body);
  assert.ok(body < 0.75 * body0, `it lies down (its body at ${body.toFixed(2)} m, standing ${body0.toFixed(2)})`);
  assert.ok(body > -0.05, 'above the ground');
  assert.ok(xOf(F.body) < x0 + 0.05, 'pushed away from the blow (from +x)');
  // (frozen: held, posed no more)
  const held = F.head.matrixWorld.clone();
  for (let i = 0; i < 30; i++) frame(R, L, world);
  assert.ok(F.head.matrixWorld.equals(held), 'held where it lies');
  // (its own limp when not shared: the renderer steps it)
  const R2 = new DogRenderer(new THREE.Group());
  assert.ok(R2.ownLimp && R2.limp instanceof BeastLimp);
});

test('the cap is the beasts\': a dog past it (or a beast past it after a dog), out of range or dead from the start lies on its side', async () => {
  await dogFigureReady();
  await beastFiguresReady(['deer']);
  // (a deer limp first, max 1: the dog keeps its old death)
  const { L, R } = rig({ ...BEAST_LIMP, max: 1 });
  const D = buildBeast('deer', 'redDeer', 1, { seed: 0.3 });
  L.built(D, 'deer');
  const a = { species: 'deer', p: [5, 0, 0], yaw: 0, size: 1, health: 100 };
  D.root.position.set(5, 0, 0);
  poseBeast(D, a, 0, DT);
  D.root.updateMatrixWorld(true);
  L.of(D, a, 0, DT);
  const d = dogAt(0);
  const world = { dogs: [d] };
  frame(R, L, world);
  hurtAnimal(W(), a, 1000, [9, 1, 0]);
  assert.equal(L.of(D, a, 0, DT), 'limp');
  hurtDog(W(), d, 1000, [6, 1, 0]);
  R.update(world, 0, DT);
  const F = R.figs.get(d);
  assert.equal(F.limp.mode, 'old', 'past the shared cap: its old death');
  assert.ok(Math.abs(F.root.rotation.x - Math.PI / 2) < 1e-6, 'on its side as before');
  assert.equal(L.count, 1);
  // (the other way: a dog limp first, the deer past the cap)
  const B = rig({ ...BEAST_LIMP, max: 1 });
  const d2 = dogAt(0);
  const w2 = { dogs: [d2] };
  frame(B.R, B.L, w2);
  hurtDog(W(), d2, 1000, [6, 1, 0]);
  B.R.update(w2, 0, DT);
  assert.equal(B.R.figs.get(d2).limp.mode, 'limp');
  const D2 = buildBeast('deer', 'redDeer', 1, { seed: 0.3 });
  B.L.built(D2, 'deer');
  const a2 = { species: 'deer', p: [5, 0, 0], yaw: 0, size: 1, health: 100 };
  B.L.of(D2, a2, 0, DT);
  hurtAnimal(W(), a2, 1000, [9, 1, 0]);
  assert.equal(B.L.of(D2, a2, 0, DT), null, 'the deer past the cap the dog holds: its death clip');
  // (beyond range)
  const C = rig();
  const d3 = dogAt(0);
  const w3 = { dogs: [d3] };
  const far = new THREE.Vector3(BEAST_LIMP.range + 10, 0, 0);
  frame(C.R, C.L, w3, far);
  hurtDog(W(), d3, 1000, [6, 1, 0]);
  C.R.update(w3, 0, DT, far);
  assert.equal(C.R.figs.get(d3).limp.mode, 'old', 'too far off: its old death');
  // (dead when its scene began: never seen alive)
  const E = rig();
  const d4 = { ...dogAt(0), dead: true, health: 0 };
  frame(E.R, E.L, { dogs: [d4] });
  assert.equal(E.R.figs.get(d4).limp.mode, 'old', 'dead from the start: as before');
  assert.equal(E.L.count, 0);
  // (its figure gone: its ragdoll dropped)
  w2.dogs = [];
  B.R.update(w2, 0, DT);
  assert.equal(B.L.count, 0);
  assert.equal(B.L.world.bodies.length, 0);
});

test('the game\'s view shares the animals\' limp with the dogs\' renderer', () => {
  const src = fs.readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(src, /this\.dogs\.shareLimp\(this\.animals\.limp\)/);
});
