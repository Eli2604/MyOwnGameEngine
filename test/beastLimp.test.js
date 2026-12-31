// WP-BEASTLIMP (AAA-23): a beast killed in play hands over from its death clip to its ragdoll (render/beastLimp.js;
// its rig file's ragdoll, WP-RAGDOLL5): at once when hit hard, else after the clip's first frames; its bones follow the
// bodies; come to rest it is frozen (held, its bodies dropped). No more than the rules' max limp at once; a beast with
// no rig file (or none in the rules), and one dead when its scene began, keep their death clip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BeastLimp, limpSpecOf, BEAST_LIMP } from '../src/render/beastLimp.js';
import { buildBeast, poseBeast, beastFiguresReady, BEAST_SPECIES } from '../src/render/beasts.js';
import { hurtAnimal } from '../src/sim/fear.js';
import { VoxelGridCollider } from '../src/physics/index.js';
import { rigRagdoll } from '../src/physics/ragdoll.js';
import { buildAnimal } from '../src/render/animals.js';
import { SPECIES } from '../src/files/creatures.js';

const DT = 1 / 60;
const floor = () => new VoxelGridCollider({ h: 0.25, nx: 1, ny: 1, nz: 1, solid: () => false });
const W = () => ({ time: 0, events: [] });
const yOf = (o) => o.getWorldPosition(new THREE.Vector3()).y;
const xOf = (o) => o.getWorldPosition(new THREE.Vector3()).x;

/** A deer standing at x, drawn and posed alive once (as render/animals.js does). */
function deerAt(L, x, health = 100) {
  const F = buildBeast('deer', 'redDeer', 1, { seed: 0.3 });
  assert.ok(F, 'the deer\'s figure (its file read in node)');
  L.built(F, 'deer');
  const a = { species: 'deer', p: [x, 0, 0], yaw: 0, size: 1, health, maxHealth: 100 };
  F.root.position.set(a.p[0], a.p[1], a.p[2]);
  F.root.rotation.set(0, a.yaw, 0);
  poseBeast(F, a, 0, DT);
  F.root.updateMatrixWorld(true);
  assert.equal(L.of(F, a, 0, DT), null, 'alive: posed as it was');
  return { F, a };
}
/** Stepped as the renderer steps it, till frozen (or n frames). */
function run(L, F, a, n = 900) {
  let k = 0;
  for (; k < n && F.limp?.mode !== 'frozen'; k++) {
    L.of(F, a, 0, DT);
    L.step(DT);
  }
  return k;
}

test('every beast in the rules resolves to its own ragdoll; one with no rig file has none', async () => {
  await beastFiguresReady(BEAST_SPECIES);
  for (const s of Object.keys(BEAST_LIMP.species)) assert.ok(limpSpecOf(s)?.parts?.length >= 13, `${s}: a ragdoll`);
  assert.equal(limpSpecOf('deer'), rigRagdoll('deer'), 'the deer\'s own rig file\'s, cached');
  assert.equal(limpSpecOf('mouse'), null, 'a mouse: no rig file of its own, its death clip');
  // (WP-RAGDOLL6: the big cats, the rabbit and the squirrel each its own rig file's)
  for (const s of ['tiger', 'leopard', 'lion', 'rabbit', 'squirrel']) assert.equal(limpSpecOf(s), rigRagdoll(s), `${s}: its own rig file's`);
  assert.equal(limpSpecOf('deer', 1, { ...BEAST_LIMP, species: { deer: { rig: 'nosuchrig' } } }), null, 'a rig file not there: none');
  // (the skinned map's bones each a bone of the figure, and every part of a beast's ragdoll carries one)
  for (const s of BEAST_SPECIES) {
    const spec = limpSpecOf(s);
    const F = buildBeast(s, undefined, 1, { seed: 0.5 });
    for (const p of spec.parts) {
      const paths = BEAST_LIMP.maps.skinned[p.bone];
      assert.ok(paths?.length, `${s} ${p.bone}: the figure's bones it carries`);
      for (const path of paths) assert.ok(F.b[path.slice(2)]?.isBone, `${s}: ${path} a bone of its figure`);
    }
  }
});

test('a deer shot hard: limp at once, its bones its ragdoll\'s, it falls away from the shot, comes to rest and is frozen', async () => {
  await beastFiguresReady(['deer']);
  const L = new BeastLimp({ collider: floor() });
  const { F, a } = deerAt(L, 0);
  const chest0 = yOf(F.b.chest), hips0 = xOf(F.b.hips);
  hurtAnimal(W(), a, 1000, [6, 1, 0]);
  assert.ok(a.dead && a.killHit, 'dead, the blow kept (sim/fear.js hurtAnimal)');
  assert.deepEqual(a.killHit.from, [6, 1, 0]);
  assert.equal(L.of(F, a, 0, DT), 'limp', 'hit hard: limp at once, no clip');
  assert.equal(L.count, 1);
  const rd = F.limp.rd;
  assert.ok(rd && L.world.bodies.length === rd.spec.parts.length, 'its ragdoll\'s bodies in the world');
  // (no pop at the hand-over: its bones where they were)
  L.apply(F, F.limp, 1);
  assert.ok(Math.abs(yOf(F.b.chest) - chest0) < 0.08, `no pop (${yOf(F.b.chest).toFixed(3)} vs ${chest0.toFixed(3)})`);
  const n = run(L, F, a);
  assert.equal(F.limp.mode, 'frozen', `come to rest and frozen (${n} frames)`);
  assert.ok(n < 900, 'within its maxAge');
  assert.equal(L.count, 0, 'frozen: no longer counted');
  assert.equal(L.world.bodies.length, 0, 'its bodies dropped');
  assert.equal(L.world.joints.length, 0, 'its joints too');
  const chest = yOf(F.b.chest);
  assert.ok(chest < 0.6 * chest0, `it lies down (chest at ${chest.toFixed(2)} m, standing ${chest0.toFixed(2)})`);
  assert.ok(chest > -0.05, 'above the ground');
  assert.ok(xOf(F.b.hips) < hips0 + 0.05, 'pushed away from the shot (from +x)');
  // (frozen: held still, posed no more)
  const held = F.b.head.matrixWorld.clone();
  for (let i = 0; i < 30; i++) assert.equal(L.of(F, a, 0, DT), 'frozen'), L.step(DT);
  assert.ok(F.b.head.matrixWorld.equals(held), 'held where it lies');
  // (alive again: its ragdoll's state dropped, posed as it is)
  a.dead = false;
  assert.equal(L.of(F, a, 0, DT), null);
  assert.equal(F.limp, null);
});

test('a deer shot lightly: its death clip\'s first frames, then limp, then frozen', async () => {
  await beastFiguresReady(['deer']);
  const L = new BeastLimp({ collider: floor() });
  const { F, a } = deerAt(L, 0, 20);
  hurtAnimal(W(), a, 30, [0, 1, -8]);
  assert.ok(a.dead && a.killHit.dmg < BEAST_LIMP.hardHit);
  let clip = 0;
  for (let i = 0; i < 120; i++) {
    const m = L.of(F, a, 0, DT);
    if (m !== 'clip') break;
    clip++;
    poseBeast(F, { species: 'deer', anim: 'dead', speed: 0 }, i * DT, DT);
    L.step(DT);
  }
  assert.ok(clip >= 1 && clip <= Math.ceil(BEAST_LIMP.clipDelay / DT) + 1, `its clip's first frames (${clip})`);
  assert.equal(F.limp.mode, 'limp');
  run(L, F, a);
  assert.equal(F.limp.mode, 'frozen');
  assert.equal(L.world.bodies.length, 0);
});

test('a beast with no rig file (or none in the rules), one dead from the start, and one past the cap keep their death clip', async () => {
  await beastFiguresReady(['deer']);
  // (no ragdoll for it in the rules: as a beast with no rig file)
  const N = new BeastLimp({ rules: { ...BEAST_LIMP, species: {} }, collider: floor() });
  const x = deerAt(N, 0);
  hurtAnimal(W(), x.a, 1000, [5, 1, 0]);
  assert.equal(N.of(x.F, x.a, 0, DT), null, 'its death clip, on its side');
  assert.equal(x.F.limp.mode, 'old');
  assert.equal(N.world.bodies.length, 0);
  // (a mouse's: a figure with no map, no rig)
  const R = new BeastLimp({ collider: floor() });
  assert.equal(R.of({ species: 'mouse', root: new THREE.Group() }, { species: 'mouse', dead: true }, 0, DT), null);
  // (dead when its scene began: never seen alive)
  const L = new BeastLimp({ rules: { ...BEAST_LIMP, max: 1 }, collider: floor() });
  const F0 = buildBeast('deer', 'redDeer', 1, { seed: 0.1 });
  L.built(F0, 'deer');
  assert.equal(L.of(F0, { species: 'deer', p: [0, 0, 0], dead: true }, 0, DT), null, 'dead from the start: its clip');
  // (the cap: one limp at once here, the next keeps its clip)
  const A = deerAt(L, 0), B = deerAt(L, 4);
  hurtAnimal(W(), A.a, 1000, [5, 1, 0]);
  hurtAnimal(W(), B.a, 1000, [9, 1, 0]);
  assert.equal(L.of(A.F, A.a, 0, DT), 'limp');
  assert.equal(L.of(B.F, B.a, 0, DT), null, 'past the cap: its death clip');
  assert.equal(L.count, 1);
  // (beyond range: its clip)
  const Far = new BeastLimp({ collider: floor() });
  const C = deerAt(Far, 0);
  hurtAnimal(W(), C.a, 1000, [5, 1, 0]);
  assert.equal(Far.of(C.F, C.a, BEAST_LIMP.range + 1, DT), null, 'too far off: its clip');
  // (its figure gone: its ragdoll dropped)
  L.drop(A.F);
  assert.equal(L.count, 0);
  assert.equal(L.world.bodies.length, 0);
});

// WP-RAGDOLL6 (AAA-23): a big cat, a rabbit and a squirrel killed in play go limp as the house cat does: their figures of
// parts (render/animals.js) carried by the parted map on their own rig files' ragdolls, a big cat's at its species'
// shoulder × its size, the small ones' at their size; each comes to rest lying down and is frozen.
for (const [sp, size] of [['tiger', 1], ['leopard', 1.1], ['lion', 0.9], ['rabbit', 1], ['squirrel', 1]])
  test(`a ${sp} (size ${size}) shot hard: limp on its own ragdoll, its parts its ragdoll's, frozen lying down`, () => {
    const L = new BeastLimp({ collider: floor() });
    const F = buildAnimal(sp, undefined, size, {});
    assert.ok(F?.legs && F.body, `${sp}: a figure of parts (its file read in node)`);
    L.built(F, sp);
    assert.ok(F.limpRest?.size >= 12, `its parts' rest frames kept (${F.limpRest?.size})`);
    const a = { species: sp, p: [0, 0, 0], yaw: 0, size, health: 100, maxHealth: 100 };
    F.root.updateMatrixWorld(true);
    assert.equal(L.of(F, a, 0, DT), null, 'alive: posed as it was');
    const body0 = yOf(F.body);
    hurtAnimal(W(), a, 1000, [5, 1, 0]);
    assert.equal(L.of(F, a, 0, DT), 'limp', 'hit hard: limp at once');
    const spec = F.limp.spec;
    assert.equal(spec, limpSpecOf(sp, size), 'its species\' rig file\'s, at its size');
    assert.ok(Math.abs(spec.mass - SPECIES[sp].kg * size ** 3) < 0.01 * spec.mass, `${SPECIES[sp].kg} kg × size³ (${spec.mass.toFixed(2)})`);
    L.apply(F, F.limp, 1);
    assert.ok(Math.abs(yOf(F.body) - body0) < 0.2 * body0, 'no pop at the hand-over');
    const n = run(L, F, a);
    assert.equal(F.limp.mode, 'frozen', `come to rest and frozen (${n} frames)`);
    assert.equal(L.world.bodies.length, 0, 'its bodies dropped');
    const body = yOf(F.body);
    assert.ok(body < 0.85 * body0, `it lies down (body at ${body.toFixed(3)} m, standing ${body0.toFixed(3)})`);
    assert.ok(body > -0.05, 'above the ground');
  });
