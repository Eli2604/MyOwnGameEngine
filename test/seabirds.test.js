// FEAT-475, WP-SEABIRDS: the gentoo penguin and the upland goose on bodies of their own (figure.glb beside their library
// objects, made by scripts/creatureFigures/makeSeabirds.mjs from bodies/seabirds.body.json; render/animals.js draws them):
// the penguin's upright spindle, flat stiff flippers with no flight feathers, stout neck, ridged bill, white crown band and
// legs far back, its waddle, belly slide and dive; the goose's long neck, broad flat bill with its nail, heavy body, its
// own wing, its waddle, grazing, swim and slow deep wingbeat; the finer moves at the close rungs only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { SPECIES } = await import('../src/files/creatures.js');
const A = await import('../src/render/animals.js');
const { featherLayout } = await import('../src/render/feathers.js');
// (render/feathers.js's card kinds)
const KIND = { primary: 0, secondary: 1, tertial: 2, covert: 3, tail: 4, contour: 5, down: 6 };
const { wingbeat } = await import('../src/sim/animals.js');
const { faceRules } = await import('../src/render/creatureFace.js');
const { checkObjectFiles } = await import('../src/objects/fileCheck.js');

const ROOT = new URL('../', import.meta.url);
const json = (p) => JSON.parse(fs.readFileSync(new URL(p, ROOT), 'utf8'));
const BODY = json('scripts/creatureFigures/bodies/seabirds.body.json');
await A.animalFiguresReady(['penguin', 'goose', 'gull', 'crow']);

const v = new THREE.Vector3();
const build = (sp, a = {}) => A.buildAnimal(sp, undefined, 1, { seed: 0.3, ...a });
/** Pose F n frames of an act; its tree's world box after. */
function pose(F, sp, act, n = 6, t0 = 0, rung = 0) {
  F.lodRung = rung;
  let t = t0;
  for (let k = 0; k < n; k++) A.poseAnimal(F, { species: sp, p: [0, 0, 0], yaw: 0, seed: 0.3, speed: 0, ...act }, (t += 0.07), 0.07);
  F.root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  F.root.traverse((o) => o.isMesh && o.visible && !F.faceParts?.has(o) && box.expandByObject(o));
  return box;
}
const feetY = (F) => F.legs.map((l) => l.foot.getWorldPosition(v).y);
/** The meshes under a node. */
const meshes = (o) => {
  const out = [];
  o.traverse((q) => q.isMesh && out.push(q));
  return out;
};

test('their own figures: entries, no stand-in species, their face rules, their figure files whole', async () => {
  for (const [sp, id] of [['penguin', 'creatures/birds/penguin'], ['goose', 'creatures/birds/goose']]) {
    const S = SPECIES[sp];
    assert.ok(!S.figure && !S.face && !S.recolour, `${sp}: not drawn on another's figure`);
    assert.equal(A.birdFigureId(sp), id);
    assert.ok(faceRules(sp)?.eye, `${sp}: face rules of its own`);
    const E = json(`public/library/objects/${id}/entry.json`);
    assert.equal(E.main, 'object.glb');
    assert.deepEqual(E.files.map((f) => f.name).sort(), ['figure.glb', 'lod1.glb', 'lod2.glb', 'object.glb']);
    assert.equal(E.rig.kind, 'pivots');
    assert.deepEqual(E.rig.pivots.map((p) => p.name), ['head', 'wingL', 'wingR', 'tail']);
    const index = json('public/library/objects/index.json');
    const read = (i, name) => {
      try {
        return new Uint8Array(fs.readFileSync(new URL(`public/library/objects/${i}/${name}`, ROOT)));
      } catch {
        return null;
      }
    };
    assert.deepEqual(await checkObjectFiles(read, id, index), [], id);
  }
  // (the magpie and the mallard still on the crow's and the gull's)
  assert.equal(A.birdFigureId('magpie'), A.birdFigureId('crow'));
  assert.equal(A.birdFigureId('mallard'), A.birdFigureId('gull'));
});

test('the penguin: an upright spindle on legs set far back, its feet on the ground; a stout neck, its flippers flat', () => {
  const F = build('penguin');
  const B = F.B, L = F.L;
  assert.ok(B.flipper && B.headCards === false);
  assert.deepEqual(B.body, BODY.species.penguin.build.body);
  assert.ok(F.legs.every((l) => l.hip.position.z < -0.2 * L), 'the legs far back on the body');
  const box = pose(F, 'penguin', { anim: 'stand' });
  const h = box.max.y - box.min.y;
  assert.ok(h > 0.45 && h < 0.65, `standing ${h.toFixed(2)} m tall`);
  assert.ok(feetY(F).every((y) => Math.abs(y) < 0.01), 'its feet on the ground');
  assert.ok(box.min.y > -0.04, 'nothing under the ground (its tail on it)');
  assert.ok(F.head.getWorldPosition(v).y > 0.8 * box.max.y, 'its head on top');
  // (its neck a tube of its own under the neck)
  assert.ok(meshes(F.neck).length > meshes(F.head).length, 'a neck mesh besides the head');
  // (its flippers flat: every vertex of their panels in their plane)
  for (const w of F.wings) for (const m of [w.arm, w.handM]) {
    const P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) assert.ok(Math.abs(P.getY(i)) < 1e-6, 'a flat flipper');
  }
  // (hanging at its sides: each flipper's tip below its shoulder, out a little)
  for (const w of F.wings) {
    const s = w.shoulder.getWorldPosition(new THREE.Vector3()), tip = w.hand.localToWorld(new THREE.Vector3(w.sgn * F.half * 0.58, 0, 0));
    assert.ok(tip.y < s.y - 0.1, 'its flipper hanging down');
    assert.ok(Math.sign(tip.x - s.x) === w.sgn, 'out to its side');
  }
});

test('the penguin\'s flippers carry no flight feathers, its head no cards; the goose its wing\'s full feathering', () => {
  const P = build('penguin'), G = build('goose');
  const lp = featherLayout('penguin', P.B, P.L, P.half, 1, true);
  assert.equal(lp.filter((c) => c.bone === 'arm' || c.bone === 'hand').length, 0, 'no wing cards');
  assert.equal(lp.filter((c) => c.bone === 'head' || c.bone === 'neck').length, 0, 'no head cards');
  assert.ok(lp.filter((c) => c.kind === KIND.tail).length >= 10 && lp.filter((c) => c.bone === 'body').length > 50);
  // (its body's cards on its own egg: as wide as it, not the gull's)
  const rx = Math.max(...lp.filter((c) => c.bone === 'body').map((c) => Math.abs(c.x)));
  assert.ok(rx > 0.13 * P.L, 'on the penguin\'s broad body');
  const lg = featherLayout('goose', G.B, G.L, G.half, 1, true, null, { neckAt: G.neck.position.toArray() });
  assert.ok(lg.filter((c) => c.kind === KIND.primary).length >= 18 && lg.filter((c) => c.kind === KIND.secondary).length >= 18);
  // (the head's feathers round the goose's own head, up its long neck: none at the gull's head place)
  const head = lg.filter((c) => c.bone === 'head');
  assert.ok(head.length > 20);
  // (no digits in a stiff flipper; the goose's wing has its alula)
  const alula = (F) => F.wings.some((w) => w.rays[0].children.some((c) => c.isBone));
  assert.ok(!alula(P) && alula(G), 'an alula in the goose\'s wing, none in a flipper');
});

test('the penguin\'s bill: slender with a dark ridge; its white band over the crown, at the near rungs only', () => {
  const F = build('penguin');
  const plain = meshes(F.head).filter((m) => !m.material?.userData?.feather && !F.faceParts?.has(m));
  const cols = plain.map((m) => m.material.color);
  assert.ok(cols.some((c) => c.r > 0.5 && c.b < 0.2), 'an orange bill');
  assert.ok(cols.some((c) => c.r < 0.05 && c.g < 0.05), 'its dark ridge');
  const white = plain.filter((m) => m.material.color.r > 0.6 && m.material.color.g > 0.6);
  assert.ok(white.length >= 3, 'the white band: a patch over each eye and one across the crown');
  for (const m of white) assert.ok(F.details.includes(m), 'drawn near only (its details)');
});

test('the penguin waddles: rocked from foot to foot, its feet down; its feet lifted and head held level close up only', () => {
  const F = build('penguin');
  const sway = [];
  for (let k = 0; k < 12; k++) {
    pose(F, 'penguin', { anim: 'move', speed: 0.3 }, 1, k * 0.07, 0);
    sway.push(F.body.rotation.y);
    assert.ok(feetY(F).every((y) => y > -0.03 && y < 0.04), 'its feet about the ground');
  }
  assert.ok(Math.max(...sway) - Math.min(...sway) > 0.1, 'rocked side to side');
  // (close: a foot's toes lifted; far: not)
  pose(F, 'penguin', { anim: 'move', speed: 0.3 }, 3, 1, 0);
  const near = F.legs.some((l) => Math.abs(l.foot.rotation.x) > 1e-3);
  const G = build('penguin');
  pose(G, 'penguin', { anim: 'move', speed: 0.3 }, 3, 1, 2);
  assert.ok(near && G.legs.every((l) => l.foot.rotation.x === 0), 'finer at the close rung');
});

test('the penguin slides on its belly (a share of a colony) and swims under with its flippers as wings', () => {
  const Sl = SPECIES.penguin.slide;
  // (a seed that slides and one that runs: its share)
  const seeds = Array.from({ length: 40 }, (_, i) => i / 40);
  const sliding = (seed) => {
    const F = build('penguin', { seed });
    pose(F, 'penguin', { anim: 'move', speed: 1.5, seed }, 3);
    return Math.abs(F.body.rotation.x) < 0.05;
  };
  const share = seeds.filter(sliding).length / seeds.length;
  assert.ok(Math.abs(share - Sl.share) < 0.25, `about ${Sl.share} of them slide (${share})`);
  const seed = seeds.find(sliding);
  const F = build('penguin', { seed });
  const box = pose(F, 'penguin', { anim: 'move', speed: 1.5, seed }, 3);
  assert.ok(box.max.y < 0.3, 'low on its belly');
  assert.ok(Math.abs(F.body.position.y - F.B.body[1] * F.L) < 1e-6, 'its belly on the ground');
  // (under: below its float, porpoising up to the surface and under again, its flippers beating)
  const D = build('penguin');
  const q = [];
  let under = Infinity;
  const float = D.rest.bodyY * 0.35;
  for (let k = 0; k < 60; k++) {
    const b = pose(D, 'penguin', { anim: 'move', speed: 1, swimming: true }, 1, k * 0.07, 0);
    under = Math.min(under, b.max.y);
    assert.ok(D.body.position.y <= float + 1e-9, 'never above its float');
    q.push(D.wings[0].shoulder.quaternion.clone());
  }
  assert.ok(under < 0, 'all of it under the water\'s surface at the bottom of a porpoise');
  assert.ok(q.some((x) => x.angleTo(q[0]) > 0.3), 'its flippers beating');
  assert.ok(D.legs.every((l) => l.hip.rotation.x > 1), 'its feet trailing');
  // (afloat at rest: on the surface)
  const R = build('penguin');
  assert.ok(pose(R, 'penguin', { anim: 'stand', speed: 0, swimming: true }).max.y > 0.1, 'afloat, its head up');
});

test('the goose: a long neck, a broad flat bill with its nail, grazing to the ground; a slow deep wingbeat', () => {
  const F = build('goose');
  const box = pose(F, 'goose', { anim: 'stand' });
  assert.ok(feetY(F).every((y) => Math.abs(y) < 0.01), 'its feet on the ground');
  const hd = F.head.getWorldPosition(new THREE.Vector3());
  assert.ok(hd.y > 0.35 && hd.y > 0.85 * box.max.y, 'its head up on its long neck');
  assert.ok(F.head.position.y > 0.2 * F.L, 'the head far up its neck');
  // (the bill: wider than deep; its nail a part of its own on the tip)
  // (its bill the head's plain part reaching farthest forward)
  const plain = meshes(F.head).filter((m) => !m.material?.userData?.feather && !F.faceParts?.has(m));
  for (const m of plain) m.geometry.computeBoundingBox();
  const beak = plain.reduce((p, m) => (m.geometry.boundingBox.max.z > p.geometry.boundingBox.max.z ? m : p));
  const bb = beak.geometry.boundingBox;
  assert.ok(bb.max.x - bb.min.x > 1.8 * (bb.max.y - bb.min.y), 'broad and flat');
  assert.ok(bb.max.x - bb.min.x > 0.6 * (bb.max.x - bb.min.x + bb.max.y - bb.min.y) && 2 * bb.max.x > 0.5 * 2 * F.B.beakR * F.L * 1.2, 'blunt and wide to its end');
  assert.ok(plain.some((m) => m !== beak && F.details.includes(m) && m.position.z > bb.max.z * 0.8 && m.position.y > 0), 'its nail on the tip');
  // (grazing: its bill to the grass at the bottom of a peck)
  const P = build('goose', { seed: 0 });
  A.poseAnimal(P, { species: 'goose', anim: 'peck', speed: 0, p: [0, 0, 0], yaw: 0, seed: 0 }, Math.PI / 10, 0.07);
  P.root.updateMatrixWorld(true);
  assert.ok(P.head.getWorldPosition(v).y < 0.12, 'its head down at the grass');
  // (its wingbeat slower and deeper than a duck's; its neck stretched out ahead in flight)
  const g = wingbeat('goose', 'flap'), u = wingbeat('mallard', 'flap');
  assert.ok(g.hz < u.hz && g.amp > u.amp, 'slow and deep');
  pose(F, 'goose', { anim: 'flap', speed: 12, air: true });
  const neck = F.head.getWorldPosition(new THREE.Vector3()), body = F.body.getWorldPosition(new THREE.Vector3());
  assert.ok(neck.z - body.z > 0.3 && Math.abs(F.head.rotation.x + F.neck.rotation.x) < 1e-9, 'its neck out ahead, its head level');
});

test('the goose waddles and swims; the others\' poses as they were (the gull\'s head where it was)', () => {
  const F = build('goose');
  const rock = [];
  for (let k = 0; k < 10; k++) {
    pose(F, 'goose', { anim: 'move', speed: 0.4 }, 1, k * 0.07);
    rock.push(F.body.rotation.z);
  }
  assert.ok(Math.max(...rock) - Math.min(...rock) > 0.05, 'rocked as it walks');
  const box = pose(build('goose'), 'goose', { anim: 'stand', swimming: true });
  assert.ok(box.min.y < -0.05 && box.max.y > 0.2, 'afloat, its neck up');
  const gull = build('gull');
  pose(gull, 'gull', { anim: 'stand' });
  assert.ok(Math.abs(gull.head.position.y - 0.05 * gull.L) < 1e-9 && Math.abs(gull.head.position.z - 0.05 * gull.L) < 1e-9);
  assert.equal(wingbeat('crow', 'flap').amp, wingbeat('crow', 'flap').amp * (SPECIES.crow.sweep ?? 1));
});
