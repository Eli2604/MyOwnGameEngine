// FEAT-215 (WP-BEASTGAIT): the goat and the fox moved as a sheep and a deer (their rigs' like, their gait numbers the
// hoofed's); a fitted elephant's trunk had no bones of its own (it moved with its head). Now: a goat's walk, trot and
// bound and a fox's walk, level trot and rotary gallop, their numbers in public/examples/rigs/animals.rig.json hoofed
// (goat.*, fox.*: strides, duties, swings, folds, their own phases, the head and tail carried); the elephant's fit finds
// four bones down its trunk (objects/rigFit.js fitTrunk), weighted onto the trunk, swung and curled
// (render/beasts.js swingTrunk). The sheep's and the deer's gaits as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { readGlbMesh } from '../src/render/fileModels.js';
import { buildFittedBeast } from '../src/render/fittedBeast.js';
import { poseBeast, beastObjectId } from '../src/render/beasts.js';
import { normalizeRig, rigWeights, turnY, RIG_BONES, RIG_LIKE, fitQuadruped, fitTrunk, hasTrunk } from '../src/objects/rigFit.js';
import { gaitValue, gaitNums, gaitPhases, kindGait, legSwing, strideOf, HOOF_GAITS } from '../src/sim/hoofGait.js';
import { gaitOf, gaitsOf } from '../src/sim/animals.js';
import { creatureLike } from '../src/objects/creatures.js';
import { SPECIES } from '../src/files/creatures.js';
import GOAT from '../src/files/rules/goat.json' with { type: 'json' };

const RIGS = JSON.parse(readFileSync(new URL('../public/examples/rigs/animals.rig.json', import.meta.url), 'utf8'));
const FILE = RIGS.rigs.hoofed.tuning;
const LIB = new URL('../public/library/objects/', import.meta.url);
const entryOf = (id) => JSON.parse(readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8'));
const meshOf = (id, E) => readGlbMesh(new Uint8Array(readFileSync(new URL(`${id}/${E.main ?? 'object.glb'}`, LIB))));
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const frac = (x) => ((x % 1) + 1) % 1;
/** How far apart two phases are round the stride (0..0.5). */
const apart = (a, b) => Math.min(frac(a - b), frac(b - a));

test('the goat’s and the fox’s gait numbers come from their rig file and are not the sheep’s and the deer’s', () => {
  for (const sp of ['goat', 'fox']) {
    const own = Object.keys(FILE).filter((k) => k.startsWith(sp + '.'));
    assert.ok(own.length >= 10, `${sp}: its own numbers in the file (${own.length})`);
    for (const k of own) assert.deepEqual(kindGait(sp)[k.slice(sp.length + 1)], FILE[k].value, `${k} read as the file has it`);
  }
  // the goat: its walk, trot, bound; shorter, quicker steps than a sheep's
  for (const g of ['walk', 'trot']) {
    assert.equal(gaitValue('goat', `${g}Stride`), FILE[`goat.${g}Stride`].value);
    assert.ok(gaitValue('goat', `${g}Stride`) < gaitValue('sheep', `${g}Stride`), `the goat's ${g} stride shorter than a sheep's`);
  }
  assert.equal(gaitValue('goat', 'boundStride'), FILE['goat.boundStride'].value);
  assert.deepEqual(gaitPhases('bound', 'goat'), FILE['goat.phases'].value.bound);
  assert.notDeepEqual(gaitNums('walk', 'goat'), gaitNums('walk', 'sheep'));
  assert.notDeepEqual(gaitNums('trot', 'goat'), gaitNums('trot', 'sheep'));
  // (its stride per body: shorter for its shoulder than a sheep's at a trot, in metres too)
  assert.ok(strideOf('goat', 'trot') < strideOf('sheep', 'trot'), `${strideOf('goat', 'trot').toFixed(2)} m vs ${strideOf('sheep', 'trot').toFixed(2)} m`);
  // the fox: a long level trot, a rotary gallop, not the deer's
  for (const g of ['walk', 'trot', 'gallop']) assert.notDeepEqual(gaitNums(g, 'fox'), gaitNums(g, 'deer'), `the fox's ${g}`);
  assert.deepEqual(gaitPhases('gallop', 'fox'), FILE['fox.phases'].value.gallop);
  assert.notDeepEqual(gaitPhases('gallop', 'fox'), gaitPhases('gallop', 'deer'));
  assert.ok(gaitValue('fox', 'trotBob') < gaitValue('deer', 'trotBob'), 'the fox’s trot smoother');
  assert.deepEqual(kindGait('fox').moveTail, FILE['fox.moveTail'].value);
  // their speeds: their species' files (the goat's goat.json: walk, trot, bound)
  assert.deepEqual(gaitsOf('goat'), GOAT.species.gaits);
  assert.ok(GOAT.species.gaits.bound > GOAT.species.gaits.trot && !('canter' in GOAT.species.gaits));
  assert.ok(HOOF_GAITS.includes('bound'));
});

test('a step cycle’s leg phases are the gait’s: the fox’s trot in diagonal pairs, its gallop rotary; the goat’s bound in pairs', () => {
  // the fox's trot: the left fore with the right hind, the right fore with the left hind, the pairs half a stride apart
  const T = gaitNums('trot', 'fox');
  assert.ok(near(T.off.LF, T.off.RH) && near(T.off.RF, T.off.LH), 'diagonal pairs');
  assert.ok(near(apart(T.off.LF, T.off.RF), 0.5), 'half a stride apart');
  for (let i = 0; i < 24; i++) {
    const ph = i / 24;
    assert.ok(near(legSwing(frac(ph + T.off.LF), T).th, legSwing(frac(ph + T.off.RH), T).th), `LF and RH swing together at ${ph}`);
  }
  // its gallop: rotary (left hind, right hind, right fore, left fore), unlike the deer's transverse one (… left fore, right fore)
  const G = gaitPhases('gallop', 'fox'), D = gaitPhases('gallop', 'deer');
  const order = (P) => ['LH', 'RH', 'LF', 'RF'].sort((a, b) => frac(P[a] - P.LH) - frac(P[b] - P.LH)).join(' ');
  assert.equal(order(G), 'LH RH RF LF');
  assert.equal(order(D), 'LH RH LF RF');
  // the goat's bound: the hind pair nearly together, then the fore pair, about half a stride later
  const B = gaitPhases('bound', 'goat');
  assert.ok(apart(B.LH, B.RH) < 0.1 && apart(B.LF, B.RF) < 0.1, 'the pairs together');
  assert.ok(Math.abs(apart(B.LH, B.LF) - 0.5) < 0.1, 'the fore pair half a stride after the hind');
  // the goat goes walk, trot, bound by its speed; up a steep slope it bounds even slow (src/files/rules/goat.json boundUp)
  const S = SPECIES.goat;
  assert.deepEqual([0, S.gaits.walk, S.gaits.trot, S.gaits.bound].map((v) => gaitOf('goat', v)), ['stand', 'walk', 'trot', 'bound']);
  assert.equal(gaitOf('goat', S.gaits.walk, { upSlope: S.boundUp + 0.2 }), 'bound');
  assert.equal(gaitOf('goat', S.gaits.walk, { upSlope: S.boundUp * 0.5 }), 'walk');
  // the fox: walk, trot, canter, gallop as before
  const X = SPECIES.fox.gaits;
  assert.deepEqual([X.walk, X.trot, X.run].map((v) => gaitOf('fox', v)), ['walk', 'trot', 'gallop']);
});

test('a placed goat and fox move as themselves: their rigs’ like, the drawn legs by their own phases', () => {
  assert.ok(RIG_LIKE.includes('goat') && RIG_LIKE.includes('fox'));
  assert.deepEqual(['sp:goat', 'sp:fox', 'sp:sheep', 'sp:deer', 'sp:cat'].map(creatureLike), ['goat', 'fox', 'sheep', 'deer', 'deer']);
  for (const sp of ['goat', 'fox']) {
    const E = entryOf(beastObjectId(sp));
    assert.equal(E.rig.like, sp, `the 📦 ${sp}'s rig moves as a ${sp}`);
    assert.equal(normalizeRig(E.rig).like, sp);
  }
  // the fitted fox trotting: its right hind's top turned with its left fore's (× the hind's share), the right fore's against it
  const E = entryOf(beastObjectId('fox'));
  const F = buildFittedBeast(E, 'fox', 1, { seed: 0.3 }, { skin: false });
  const hind = JSON.parse(readFileSync(new URL('../src/files/rules/beastTracks.json', import.meta.url), 'utf8')).hoof.hindSwing;
  let against = 0;
  for (let i = 0; i < 30; i++) {
    poseBeast(F, { species: 'fox', anim: 'move', speed: SPECIES.fox.gaits.trot, seed: 0.3 }, i / 30, 1 / 30);
    assert.ok(near(F.b.RH0.rotation.x, F.b.LF0.rotation.x * hind, 1e-9), `diagonals together (${i})`);
    if (Math.sign(F.b.RF0.rotation.x) === -Math.sign(F.b.LF0.rotation.x)) against++;
  }
  assert.ok(against > 10, `the other diagonal against it (${against} of 30)`);
  // its brush held out on the move, more than standing
  poseBeast(F, { species: 'fox', anim: 'stand', speed: 0, seed: 0.3 }, 1, 1 / 30);
  const still = F.b.tail0.rotation.x;
  poseBeast(F, { species: 'fox', anim: 'move', speed: SPECIES.fox.gaits.walk, seed: 0.3 }, 1, 1 / 30);
  assert.ok(F.b.tail0.rotation.x > still + 0.1, `tail out walking (${F.b.tail0.rotation.x.toFixed(2)} vs ${still.toFixed(2)})`);
});

test('the elephant’s fit gives its trunk four bones, weighted onto the trunk down to its tip and not its feet; swung and curled', () => {
  const id = beastObjectId('elephant');
  const E = entryOf(id);
  const R = normalizeRig(E.rig);
  assert.ok(hasTrunk(R) && R.trunkTip, 'the 📦 Elephant’s rig has a trunk');
  const M = meshOf(id, E);
  const pos = Float32Array.from(turnY(M.pos, R.yaw).map((v) => v * R.scale));
  // (the fit made now finds the same trunk; four bones from under its jaw down to near the ground, ahead of its fore feet)
  const fit = fitQuadruped(M.pos, { forward: R.forward, like: 'elephant' });
  const T = fitTrunk(pos, R);
  assert.ok(T && T.bones.length === 4);
  for (let j = 0; j < 4; j++) {
    assert.ok(Math.hypot(...fit.bones['trunk' + j].map((v, c) => v - R.bones['trunk' + j][c])) < 0.02, `trunk${j}: as fitted`);
    if (j) assert.ok(R.bones['trunk' + j][1] < R.bones['trunk' + (j - 1)][1], `trunk${j} below trunk${j - 1}`);
    assert.ok(R.bones['trunk' + j][2] > Math.max(R.bones.LF3[2], R.bones.RF3[2]), `trunk${j} ahead of its fore feet`);
  }
  assert.ok(R.trunkTip[1] < 0.2 * R.height, `its tip near the ground (${R.trunkTip[1].toFixed(2)} m)`);
  // not a trunk on another beast (its trunk bones at its head)
  assert.equal(hasTrunk(normalizeRig(entryOf(beastObjectId('horse')).rig)), false);
  // its weights: the trunk's tip goes with the trunk's last bones, no foot with any trunk bone
  const w = rigWeights(pos, R);
  const isTrunk = (b) => /^trunk\d$/.test(RIG_BONES[b]);
  let tip = 0, tipOn = 0, foot = 0, footOn = 0, trunkAll = 0;
  const n = pos.length / 3;
  for (let k = 0; k < n; k++) {
    const p = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
    const main = w.index[k * 4];
    if (isTrunk(main)) trunkAll++;
    if (Math.hypot(...p.map((v, c) => v - R.trunkTip[c])) < 0.15) {
      tip++;
      if (RIG_BONES[main] === 'trunk3' || RIG_BONES[main] === 'trunk2') tipOn++;
    }
    for (const L of ['LF', 'RF', 'LH', 'RH']) {
      const f = R.bones[L + 3];
      if (p[1] < 0.3 && Math.hypot(p[0] - f[0], p[2] - f[2]) < 0.35) {
        foot++;
        for (let j = 0; j < 4; j++) if (w.weight[k * 4 + j] > 0 && isTrunk(w.index[k * 4 + j])) footOn++;
      }
    }
  }
  assert.ok(tip > 10 && tipOn === tip, `the trunk's tip on its bones: ${tipOn} of ${tip}`);
  assert.ok(foot > 100 && footOn === 0, `no foot on the trunk: ${footOn} of ${foot}`);
  assert.ok(trunkAll > 0.02 * n && trunkAll < 0.25 * n, `the trunk a part of it: ${trunkAll} of ${n}`);
  // posed: curled a little at rest (towards its mouth, more at the tip), swinging with its stride walking; its skin whole
  const F = buildFittedBeast(E, 'elephant', 1, { seed: 0.3 }, { skin: false });
  assert.equal(F.T.trunkChain, true);
  poseBeast(F, { species: 'elephant', anim: 'stand', speed: 0, seed: 0.3 }, 2, 1 / 30);
  assert.ok(F.b.trunk3.rotation.x > F.b.trunk0.rotation.x && F.b.trunk3.rotation.x > 0, 'curled at rest');
  const swing = [];
  for (let i = 0; i < 40; i++) {
    poseBeast(F, { species: 'elephant', anim: 'move', speed: SPECIES.elephant.gaits.walk, seed: 0.3 }, i / 20, 1 / 20);
    swing.push(F.b.trunk3.rotation.x);
  }
  assert.ok(Math.max(...swing) - Math.min(...swing) > 0.5 * (kindGait('elephant').trunkSwing / 4), 'its trunk swings walking');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  mesh.bind(F.skeleton, new THREE.Matrix4());
  F.root.add(mesh);
  const index = Uint32Array.from(M.regions.flatMap((r) => [...r.index]));
  for (const [anim, speed] of [['stand', 0], ['move', SPECIES.elephant.gaits.walk], ['move', SPECIES.elephant.gaits.run]]) {
    poseBeast(F, { species: 'elephant', anim, speed, seed: 0.3 }, 1.3, 0.3);
    F.root.updateMatrixWorld(true);
    F.skeleton.update();
    const P = g.attributes.position, v = new THREE.Vector3(), out = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      mesh.applyBoneTransform(i, v);
      out.set([v.x, v.y, v.z], i * 3);
    }
    let all = 0, bad = 0;
    for (let t = 0; t < index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = index[t + e], b = index[t + ((e + 1) % 3)];
        const d0 = Math.hypot(P.getX(a) - P.getX(b), P.getY(a) - P.getY(b), P.getZ(a) - P.getZ(b));
        if (d0 < 1e-4) continue;
        all++;
        if (Math.hypot(out[a * 3] - out[b * 3], out[a * 3 + 1] - out[b * 3 + 1], out[a * 3 + 2] - out[b * 3 + 2]) > 2 * d0) bad++;
      }
    assert.ok(bad / all < 0.007, `${anim} at ${speed} m/s: ${((bad / all) * 100).toFixed(2)} % of its edges torn`);
  }
});

test('the sheep’s and the deer’s gaits as they were (no numbers of their own; the hoofed’s)', () => {
  for (const sp of ['sheep', 'deer']) assert.equal(Object.keys(kindGait(sp)).length, 0, `${sp}: no group of its own`);
  const was = {
    walk: { off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, duty: 0.62, A: 0.3, fold: 0.75, stride: 1 },
    trot: { off: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, duty: 0.44, A: 0.36, fold: 1, stride: 1.55 },
    canter: { off: { LH: 0, RH: 0.3, LF: 0.3, RF: 0.6 }, duty: 0.4, A: 0.48, fold: 1.1, stride: 2 },
    gallop: { off: { LH: 0, RH: 0.1, LF: 0.48, RF: 0.58 }, duty: 0.32, A: 0.6, fold: 1.2, stride: 3.1 },
  };
  for (const sp of ['sheep', 'deer'])
    for (const [g, W] of Object.entries(was)) {
      const { stride, ...nums } = W;
      assert.deepEqual(gaitNums(g, sp), nums, `${sp} ${g}`);
      assert.equal(gaitValue(sp, `${g}Stride`), stride);
    }
  // the bobs and tails once literals in poseBeast: the same numbers now from the file
  assert.deepEqual(['walkBob', 'trotBob', 'trotTail', 'canterTail', 'gallopTail', 'gallopLift'].map((k) => gaitValue('sheep', k)), [0.01, 0.018, 0.2, 0.35, 0.55, 0.045]);
  // (the fox's tail carriage kept low enough that its bushy tail's skin stays whole: its root lifted under 0.3 rad in every gait)
  for (const g of ['trot', 'canter', 'gallop']) assert.ok(kindGait('fox').moveTail[0] + gaitValue('fox', `${g}Tail`) <= 0.3 + 1e-9,`the fox's tail at a ${g}`);
  assert.deepEqual(['sheep', 'deer', 'horse', 'cattle'].map((sp) => [0, SPECIES[sp].gaits.walk, SPECIES[sp].gaits.trot, SPECIES[sp].gaits.canter, SPECIES[sp].gaits.run].map((v) => gaitOf(sp, v))), Array(4).fill(['stand', 'walk', 'trot', 'canter', 'gallop']));
});
