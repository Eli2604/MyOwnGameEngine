import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { normalizeBody, bodyStats, stature, POSTURE_KEYS, ASYM_KEYS, bodyPreset } from '../src/sim/body.js';
import { normalizeLayers, layersPreset, surfaceWeights, CHANNELS, NCH, FAT_KEYS, FAT_RANGE, AVG_FAT, tissueOf } from '../src/sim/bodyLayers.js';
import { MUSCLE_GROUP_KEYS, groupOf, setGroup, buildOf, setBuild, setBodyFat, setFatRegion, setAge, setPosture, DESIGNS, DESIGN_KEYS, designBody, randomBody, LAYER_VIEW_KEYS, viewLayers, JIG_LUMPS, JIG_N, JIG_K, JIG_MAX, jiggleSpec, jiggleAmount, bodyPhysics, physOf, fatOf, massOf, tissueVolume, RHO_FAT, RHO_LEAN, physicsText } from '../src/sim/bodyDesign.js';
import { manVolume, MAN_RHO_FAT, MAN_RHO_LEAN } from '../src/sim/waterBody.js';
import { strengthOf, comOf } from '../src/ai/closeCombat.js';
import { mobility } from '../src/ai/loadout.js';
import { voiceFromBody } from '../src/audio/voice.js';
import { normalizeAgent, agentToMan } from '../src/ai/agents.js';
import { operatorClips, OperatorFigure, weaponKit, solve, pose0, REST, postureBends, JIGGLE_COST } from '../src/operator/rig.js';
import { makeOperatorMaterial } from '../src/operator/shader.js';
import { JIGGLE_VERT, JIGGLE_VERT_DECL } from '../src/operator/jiggleShader.js';
import { RUNG, rungAllows, peopleTier, ladderOf } from '../src/render/people.js';
import { presetOf } from '../src/render/quality.js';

const clips = operatorClips();
/** Stand-in assets (test/body.test.js): boxes for the sculpted meshes, the real clips and weapon kit. */
function stubAssets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  return Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null,
    drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips,
  }, weaponKit());
}
const A = stubAssets();
const figureOf = (B, clip = 'idle') => {
  const f = new OperatorFigure(A);
  f.setBody(B);
  f.play(clip, { fade: 0 });
  f.current.time = 0; // (a clip may start at a phase of its own: the same for each)
  return f;
};
/** A figure run for n frames of dt, its matrices made each frame as the renderer would; → the peak of each lump's offset (m). */
function run(f, n, dt = 1 / 60, each = null) {
  const peak = new Float32Array(JIG_N);
  const u = f.mat.userData.uJig.value;
  for (let i = 0; i < n; i++) {
    each?.(i);
    f.update(dt);
    f.group.updateMatrixWorld(true);
    for (let k = 0; k < JIG_N; k++) peak[k] = Math.max(peak[k], Math.hypot(u[k * 4], u[k * 4 + 1], u[k * 4 + 2]));
  }
  return peak;
}
const wp = (o) => o.getWorldPosition(new THREE.Vector3());

test('the body\'s file: posture and asymmetry are kept only where set; an older body loads as it was; the seat\'s and the thighs\' fat follow the hips\' where a file has no more', () => {
  assert.equal(normalizeBody({ posture: { stoop: 0, sway: 0 }, asym: { arm: 0 } }), null, 'nothing set: the average man, nothing kept');
  const old = { preset: 'heavy', torsoW: 1.3, layers: { fat: { total: 0.3, hips: 1.6, belly: 1.3 }, muscle: { all: { v: 0.2, d: 0.1 } } } };
  const B = normalizeBody(old);
  assert.ok(!('posture' in B) && !('asym' in B), 'an older body has neither');
  assert.equal(B.layers.fat.buttocks, 1.6);
  assert.equal(B.layers.fat.thighs, 1.6);
  assert.deepEqual(normalizeBody(JSON.parse(JSON.stringify(B))), B, 'saved and loaded: the same');
  const P = normalizeBody({ posture: { stoop: 0.5, lean: -3 }, asym: { armW: 0.5, bogus: 1 } });
  assert.deepEqual(P.posture, { stoop: 0.5, lean: -1 });
  assert.deepEqual(P.asym, { armW: 0.2 });
  assert.ok(POSTURE_KEYS.length === 4 && ASYM_KEYS.length === 3);
  // the split of the surface: the three channels add up to what 'hips and seat' was (never past 1), each where it is
  const w = new Float32Array(NCH), F = { R: { S: [-0.2, 1.43, 0], E: [-0.3, 1.2, 0], W: [-0.4, 1, 0.1], u: [0, -1, 0], f: [0, -1, 0], b: [0, 0, 1], lu: 0.3, lf: 0.3, outU: [-1, 0, 0] } };
  F.L = F.R;
  const ch = (k) => w[CHANNELS.indexOf('fat:' + k)];
  surfaceWeights([0.07, 0.86, -0.1], [0, 0, -1], [0, 0], F, w);
  assert.ok(ch('buttocks') > 0.3 && ch('buttocks') > ch('hips'), 'the seat: the buttocks\'');
  assert.ok(ch('hips') + ch('buttocks') + ch('thighs') <= 1.0001);
  surfaceWeights([0.15, 0.9, 0], [1, 0, 0], [0, 0], F, w);
  assert.ok(ch('hips') > 0.5 && ch('buttocks') < 0.05, 'the flank: the hips\'');
  surfaceWeights([0.16, 0.7, 0], [1, 0, 0], [2, 0.3], F, w);
  assert.ok(ch('thighs') > 0.3 && ch('buttocks') === 0, 'the outer thigh: the thighs\'');
  // (the anatomy's tissue over the pelvis as it was for a file with the hips' value alone)
  assert.ok(Math.abs(tissueOf(B.layers, 'pelvis').fat - 0.022 * (0.3 / AVG_FAT) * 1.6) < 1e-4);
  // the agent carries it
  const a = normalizeAgent({ name: 'Stooped', body: { posture: { stoop: 0.7 }, asym: { arm: 0.05 } } });
  assert.deepEqual(a.body.posture, { stoop: 0.7 });
  assert.deepEqual(agentToMan(a).body.asym, { arm: 0.05 });
});

test('the design\'s handles: ten muscle groups, the overall build, body fat, a region, age; each a normalized body', () => {
  assert.equal(MUSCLE_GROUP_KEYS.length, 10);
  let B = setGroup(null, 'arms', { v: 0.8, d: 0.9 });
  assert.deepEqual(groupOf(B, 'arms'), { v: 0.8, d: 0.9 });
  assert.equal(B.layers.muscle.biceps.v, 0.8);
  assert.equal(B.layers.muscle.triceps.v, 0.8);
  assert.equal(groupOf(B, 'thighs').v, 0);
  // the build moves every group, their differences kept
  const b0 = buildOf(B);
  B = setBuild(B, b0 + 0.2);
  assert.ok(Math.abs(buildOf(B) - (b0 + 0.2)) < 0.02);
  assert.ok(Math.abs(B.layers.muscle.biceps.v - B.layers.muscle.calves.v - 0.8) < 1e-9);
  assert.equal(setBuild(setBuild(null, 0.5), 0), null, 'and back: the average man');
  B = setBodyFat(null, 0.3);
  assert.equal(B.layers.fat.total, 0.3);
  assert.equal(setBodyFat(B, 9).layers.fat.total, FAT_RANGE[1]);
  assert.equal(setFatRegion(B, 'buttocks', 1.5).layers.fat.buttocks, 1.5);
  assert.equal(setAge(null, 0.8).layers.skin.age, 0.8);
  assert.equal(setPosture(null, 'stoop', 0.4).posture.stoop, 0.4);
  assert.equal(setPosture(null, 'armW', 0.1).asym.armW, 0.1);
  assert.equal(setPosture(setPosture(null, 'stoop', 0.4), 'stoop', 0), null);
  // more muscle: heavier and stronger; more fat: heavier, no stronger
  const S0 = bodyStats(null), Sm = bodyStats(setBuild(null, 0.8)), Sf = bodyStats(setBodyFat(null, 0.35));
  assert.ok(Sm.mass > S0.mass && Sm.strength > S0.strength * 1.3);
  assert.ok(Sf.mass > S0.mass + 10 && Sf.strength === S0.strength);
});

test('whole designs: a thin runner, a strongman, a heavy man, a tall and a short woman; each its own height, mass and build', () => {
  for (const k of ['runner', 'strongman', 'heavyMan', 'tallWoman', 'shortWoman', 'builder', 'oldMan', 'teenager']) assert.ok(DESIGNS[k], k);
  assert.equal(designBody('average'), null);
  const P = Object.fromEntries(DESIGN_KEYS.map((k) => [k, bodyPhysics(designBody(k))]));
  for (const k of DESIGN_KEYS) {
    const B = designBody(k);
    assert.deepEqual(normalizeBody(JSON.parse(JSON.stringify(B))), B, k + ': saved and loaded the same');
    assert.ok(P[k].mass > 38 && P[k].mass < 160 && P[k].stature > 1.5 && P[k].stature < 2, `${k}: ${physicsText(B)}`);
  }
  assert.ok(P.runner.mass < 70 && P.runner.fat < 0.1 && P.runner.stature > 1.88);
  assert.ok(P.strongman.strength > 2 && P.strongman.mass > 120);
  assert.ok(P.heavyMan.fat > 0.3 && P.heavyMan.mass > 115 && P.heavyMan.staminaK > 1.25);
  assert.ok(P.tallWoman.stature > 1.8 && P.shortWoman.stature < 1.6);
  assert.ok(P.builder.strength > 1.8 && P.builder.fat < 0.08);
  assert.ok(designBody('oldMan').posture.stoop > 0.5 && designBody('oldMan').layers.skin.age > 0.8);
  // a design keeps his brush sculpt
  const sc = bodyPreset('heavy');
  assert.equal(designBody('runner', { sculpt: null })?.sculpt, undefined);
  void sc;
});

test('a random body: the same for the same seed, within plausible ranges, men and women apart', () => {
  assert.deepEqual(randomBody(42), randomBody(42));
  assert.notDeepEqual(randomBody(42), randomBody(43));
  let men = 0, hM = 0, hW = 0, nW = 0, fM = 0, fW = 0, lo = 9, hi = 0;
  for (let s = 1; s <= 300; s++) {
    const B = randomBody(s);
    const P = bodyPhysics(B);
    assert.ok(P.stature > 1.45 && P.stature < 2.05, `seed ${s}: ${P.stature} m`);
    assert.ok(P.bmi > 15.5 && P.bmi < 42, `seed ${s}: BMI ${P.bmi} (${physicsText(B)})`);
    assert.ok(P.fat >= 0.05 && P.fat <= 0.42);
    assert.ok(Math.abs(B.posture?.lean ?? 0) < 0.2 && (B.posture?.stoop ?? 0) < 0.4, 'a little posture, no more');
    assert.deepEqual(normalizeBody(B), B);
    if (B.preset === 'woman') nW++, (hW += P.stature), (fW += P.fat);
    else men++, (hM += P.stature), (fM += P.fat);
    lo = Math.min(lo, P.stature), (hi = Math.max(hi, P.stature));
  }
  assert.ok(nW > 60 && men > 150, `${men} men, ${nW} women`);
  assert.ok(hM / men - hW / nW > 0.08, 'men the taller on average');
  assert.ok(fW / nW - fM / men > 0.04, 'women carry more fat on average');
  assert.ok(hi - lo > 0.3, 'a spread of heights');
  assert.equal(randomBody(5, { sex: 'woman' }).preset, 'woman');
  assert.equal(randomBody(5, { sex: 'man' }).preset, 'average');
});

test('the layers shown: the muscle view is his own muscle under the least fat', () => {
  assert.deepEqual(LAYER_VIEW_KEYS, ['skeleton', 'muscle', 'skin', 'clothes']);
  const L = designBody('heavyMan').layers;
  const V = viewLayers('muscle', L);
  assert.equal(V.fat.total, FAT_RANGE[0]);
  for (const k of FAT_KEYS) assert.equal(V.fat[k], 0.5);
  assert.equal(V.muscle.quads.v, L.muscle.quads.v);
  assert.equal(V.muscle.quads.d, 1);
  assert.equal(viewLayers('skin', L), L);
  assert.equal(viewLayers('clothes', null), null);
  assert.ok(viewLayers('muscle', null), 'the average man\'s muscle too');
});

test('what moves on him: the lumps by the tissue there; a lean man barely, a heavy man much; a tensed muscle stiff; age hangs', () => {
  assert.equal(JIG_N, 8);
  assert.deepEqual(JIG_LUMPS.map((l) => l.id), ['belly', 'chest', 'buttocks', 'thighR', 'thighL', 'armR', 'armL', 'cheeks']);
  const by = (B, o) => Object.fromEntries(jiggleSpec(B, o).map((l) => [l.id, l]));
  const avg = by(null), run = by(designBody('runner')), heavy = by(designBody('heavyMan')), woman = by(designBody('shortWoman'));
  for (const S of [avg, run, heavy, woman]) for (const l of Object.values(S)) assert.ok(l.k >= JIG_K[0] && l.k <= JIG_K[1] && l.max > 0 && l.max <= JIG_MAX && l.c > 0);
  assert.ok(heavy.belly.max > 2 * avg.belly.max && avg.belly.max > 2.5 * run.belly.max, `belly: heavy ${heavy.belly.max}, average ${avg.belly.max}, runner ${run.belly.max}`);
  assert.ok(heavy.belly.k < avg.belly.k / 3 && run.belly.k > avg.belly.k * 3, 'thick and slow, thin and quick');
  assert.ok(woman.chest.max > 2 * avg.chest.max && woman.buttocks.max > avg.buttocks.max);
  // under the same jolt (15 m/s²): how far each swings, a/k within its reach
  const swing = (l) => Math.min(l.max, 15 / l.k);
  assert.ok(swing(run.belly) < 0.003 && swing(avg.belly) < 0.015 && swing(heavy.belly) > 0.04);
  // muscle firms it; tensed, stiffer still
  const strong = by(setBuild(null, 0.9)), tensed = by(null, { tense: 1 });
  assert.ok(strong.thighR.k > avg.thighR.k * 0.9, 'more muscle under it: as firm or firmer for its bulk');
  assert.ok(Math.abs(tensed.belly.k - Math.min(JIG_K[1], avg.belly.k * 5)) < 2);
  // age: looser and hanging
  const old = by(setAge(null, 0.9));
  assert.ok(old.belly.k < avg.belly.k * 0.75 && old.belly.sag > 0.005 && avg.belly.sag === 0);
  assert.ok(jiggleAmount(designBody('heavyMan')) === 1 && jiggleAmount(designBody('runner')) < 0.25);
});

test('what it does in the simulation: mass, strength, the stamina fat costs, balance, floating, the voice', () => {
  const P0 = bodyPhysics(null);
  assert.equal(P0.mass, 80);
  assert.equal(P0.staminaK, 1);
  assert.equal(P0.stability, 1);
  assert.equal(P0.fatLoad, 0);
  assert.ok(Math.abs(P0.density - 1010) <= 1 && P0.floats, 'the average man: 1010 kg/m³, floats with his lungs full');
  // fat floats, muscle sinks: the water's own volume agrees
  assert.equal(MAN_RHO_FAT, RHO_FAT);
  assert.ok(Math.abs(MAN_RHO_LEAN - RHO_LEAN) < 1e-9);
  assert.ok(Math.abs(manVolume({ mass: 80 }) - manVolume({ mass: 80, fat: AVG_FAT })) < 1e-9, 'no fat said: as it was');
  const lift = (mass, fat) => 1000 * manVolume({ mass, fat, lungs: 2, clothesAir: 0 }) - mass;
  assert.ok(lift(90, 0.35) > 2 && lift(90, 0.06) < 0, `a fat man floats on half a breath (${lift(90, 0.35).toFixed(1)} kg), a lean one of the same weight sinks (${lift(90, 0.06).toFixed(1)})`);
  assert.ok(Math.abs(tissueVolume(80) - 80 / 1010) < 1e-9);
  const H = designBody('heavyMan'), S = designBody('strongman'), R = designBody('runner'), W = designBody('shortWoman'), BB = designBody('builder');
  assert.ok(bodyPhysics(H).lift > bodyPhysics(BB).lift + 3);
  assert.equal(fatOf({ body: H }), H.layers.fat.total);
  assert.equal(fatOf({}), null);
  // (a thrown man's body is his ragdoll's: no design, the average man's numbers, the mass he was given or the caller's)
  assert.equal(fatOf({ body: { bones: {} } }), null);
  assert.equal(massOf({ body: { bones: {} } }, 85), 85);
  assert.equal(massOf({ body: H }, 85), bodyPhysics(H).mass);
  assert.equal(massOf({ mass: 70, body: H }), 70);
  assert.equal(strengthOf({ body: { bones: {} } }), strengthOf({}));
  assert.equal(physOf(H), physOf(H), 'kept by the body');
  // strength in close combat: his muscle and his mass
  assert.ok(strengthOf({ body: S }) > 1.8 * strengthOf({}) && strengthOf({ body: R }) < strengthOf({}));
  assert.equal(strengthOf({ mass: 80 }), strengthOf({}), 'no body: as it was');
  // balance: the base of his stance by his build
  assert.ok(comOf({ body: W }).base > comOf({}).base && comOf({ body: R }).base < comOf({}).base);
  assert.equal(comOf({}).base, comOf({ body: null }).base);
  // fatigue: the fat over the average share is carried like kit
  const mH = mobility(20, { build: H }), mLean = mobility(20, { build: normalizeBody({ ...H, layers: undefined }) });
  assert.ok(mH.staminaDrain > mLean.staminaDrain * 1.2 && mH.run < mLean.run, 'the same bones without the fat run longer and faster');
  const mB = mobility(20, { build: setBuild(null, 0.8) }), m0 = mobility(20, {});
  assert.ok(mB.run > m0.run, 'more muscle carries the same load better');
  assert.deepEqual(mobility(20, { build: bodyPreset('tallLean') }), mobility(20, { build: { ...bodyPreset('tallLean') } }), 'a body without layers: as it was');
  // the voice's defaults
  const v0 = voiceFromBody({ body: null, seed: 3 }), vH = voiceFromBody({ body: H, seed: 3 }), vS = voiceFromBody({ body: S, seed: 3 }), vW = voiceFromBody({ body: W, seed: 3 });
  assert.ok(vH.rough > v0.rough, 'a heavy man: a rougher edge');
  assert.ok(vS.frame >= v0.frame && vW.sex < 0.5 && vW.frame < v0.frame);
});

test('the figure: his fat and muscle swing with his moves at the close rung; a heavy man\'s much, a runner\'s barely; nothing off it', () => {
  const U = (f) => f.mat.userData.uJig.value;
  const heavy = figureOf(designBody('heavyMan'), 'run'), thin = figureOf(designBody('runner'), 'run'), avg = figureOf(null, 'run');
  const n0 = JIGGLE_COST.figures;
  const pH = run(heavy, 120), pT = run(thin, 120), pA = run(avg, 120);
  assert.equal(heavy.rung, RUNG.CLOSE);
  assert.equal(JIGGLE_COST.figures - n0, 360, 'each stepped each frame');
  assert.equal(U(heavy)[3], 1);
  const spec = Object.fromEntries(jiggleSpec(heavy.body).map((l, i) => [l.id, i]));
  const b = spec.belly;
  assert.ok(pH[b] > 0.012, `the heavy man's belly swings (${(pH[b] * 1000).toFixed(1)} mm running)`);
  assert.ok(pH[b] > 2.5 * pA[b] && pA[b] > 1.5 * pT[b], `heavy ${(pH[b] * 1000).toFixed(1)} mm, average ${(pA[b] * 1000).toFixed(1)}, runner ${(pT[b] * 1000).toFixed(1)}`);
  assert.ok(pT[b] < 0.004, 'a lean man barely');
  for (let k = 0; k < JIG_N; k++) assert.ok(pH[k] <= jiggleSpec(heavy.body)[k].max * Math.sqrt(3) + 1e-6, 'within its reach');
  assert.ok(pH[spec.thighR] > 0.004 && pH[spec.buttocks] > 0.004, 'his thighs and seat too');
  // standing still it settles
  heavy.play('idle', { fade: 0 });
  run(heavy, 300);
  const still = run(heavy, 30);
  assert.ok(still[b] < 0.004, `settled standing (${(still[b] * 1000).toFixed(2)} mm)`);
  // a blow shakes it
  heavy.hitFlash();
  const hit = run(heavy, 20);
  assert.ok(hit[b] > still[b] + 0.004, `a blow: ${(hit[b] * 1000).toFixed(1)} mm`);
  // tensed: stiffer, less far
  const loose = figureOf(designBody('heavyMan'), 'run'), tense = figureOf(designBody('heavyMan'), 'run');
  tense.tense = 1;
  assert.ok(run(tense, 120)[b] < 0.6 * run(loose, 120)[b], 'a tensed body swings less');
  // off the close rung: nothing stepped, the uniform at rest (no age: all 0)
  const far = figureOf(designBody('heavyMan'), 'run');
  far.detail = false; // (the figure rung: his low meshes, render/people.js FIGURE)
  const n1 = JIGGLE_COST.figures;
  const pF = run(far, 60);
  assert.equal(JIGGLE_COST.figures, n1, 'not stepped on the figure rung');
  assert.equal(Math.max(...pF), 0);
  assert.equal(U(far)[3], 0);
  // age's sag is a constant on any rung
  const old = figureOf(designBody('oldMan'), 'idle');
  old.detail = false;
  run(old, 3);
  assert.ok(U(old)[b * 4 + 1] < -0.004 && U(old)[3] === 1, 'an old man\'s belly hangs lower, also far off');
  // a new body: its own lumps
  heavy.setBody(designBody('runner'));
  heavy.play('run', { fade: 0 });
  assert.ok(run(heavy, 120)[b] < 0.004);
  // the cost: a few µs a figure a frame
  const t0 = JIGGLE_COST.ms, c0 = JIGGLE_COST.figures;
  run(loose, 600);
  const us = ((JIGGLE_COST.ms - t0) / (JIGGLE_COST.figures - c0)) * 1000;
  assert.ok(us < 60, `${us.toFixed(1)} µs a figure a frame`);
  console.log(`  jiggle: ${us.toFixed(2)} µs a figure a frame (8 lumps)`);
});

test('the figure: his posture over every clip, his left against his right; taken off again with the body', () => {
  assert.deepEqual(postureBends(null), []);
  assert.equal(postureBends({ stoop: 1 }).length, 4);
  const up = figureOf(null), st = figureOf(normalizeBody({ posture: { stoop: 1, head: 0.5 } }));
  for (const f of [up, st]) run(f, 10, 1 / 30);
  const h0 = wp(up.bones.head), h1 = wp(st.bones.head);
  assert.ok(h1.z - h0.z > 0.06 && h0.y - h1.y > 0.01, `stooped: the head ${((h1.z - h0.z) * 100).toFixed(1)} cm forward, ${((h0.y - h1.y) * 100).toFixed(1)} cm lower`);
  // his feet where they were
  assert.ok(wp(st.bones.footL).distanceTo(wp(up.bones.footL)) < 1e-6);
  // every frame the same (laid over the clip, not adding up)
  run(st, 400, 1 / 30);
  assert.ok(wp(st.bones.head).distanceTo(h1) < 0.04, "400 frames on: where it was, the idle's own sway aside");
  // the lean: to his left (+x)
  const le = figureOf(normalizeBody({ posture: { lean: 1 } }));
  run(le, 10, 1 / 30);
  assert.ok(wp(le.bones.chest).x + wp(le.bones.neck).x > wp(up.bones.neck).x + 0.01, 'leant to his left');
  // taken off with the body
  st.setBody(null);
  run(st, 10, 1 / 30);
  assert.ok(wp(st.bones.head).distanceTo(wp(up.bones.head)) < 0.04, 'upright again');
  // an arm the longer, the thicker
  const as = figureOf(normalizeBody({ asym: { arm: 0.08, armW: 0.2 } }));
  as.group.updateMatrixWorld(true);
  const len = (f, s) => f.bones['foreArm' + s].position.length() + f.bones['hand' + s].position.length();
  // (each arm against his own plain one: since WP-HANDS3 moved the wrists back and kept the elbows, the rest forearms differ, 27.0 and 25.7 cm)
  const rel = (s) => len(as, s) / len(up, s);
  assert.ok(Math.abs(rel('L') / rel('R') - 1.04 / 0.96) < 0.01, 'his left arm 8 % the longer');
  // (no asymmetry asked: his arms the rig's rest lengths)
  for (const s of ['L', 'R']) assert.ok(Math.abs(len(up, s) - REST['foreArm' + s].distanceTo(REST['upperArm' + s]) - REST['hand' + s].distanceTo(REST['foreArm' + s])) < 1e-6, s);
});

test('the ladder and the shader: the jiggle is the close rung\'s, off at the lowest tier; one operator program carries it', () => {
  const T = peopleTier();
  assert.equal(peopleTier(presetOf(4)).jiggle, 0);
  assert.equal(peopleTier(presetOf(2)).jiggle, 1);
  assert.equal(rungAllows(RUNG.CLOSE, T).jiggle, true);
  assert.equal(rungAllows(RUNG.NEAR, T).jiggle, false);
  assert.equal(rungAllows(RUNG.FIGURE, T).jiggle, false);
  assert.equal(rungAllows(RUNG.CLOSE, { ...T, jiggle: 0 }).jiggle, false);
  assert.equal(ladderOf()[0].allows.jiggle, true);
  const m = makeOperatorMaterial();
  assert.equal(m.userData.uJig.value.length, JIG_N * 4);
  assert.equal(m.customProgramCacheKey(), makeOperatorMaterial().customProgramCacheKey(), 'one program for every figure');
  assert.ok(JIGGLE_VERT_DECL.includes(`uJig[${JIG_N}]`));
  for (let i = 0; i < JIG_N; i++) assert.ok(JIGGLE_VERT.includes(`uJig[${i}]`), 'lump ' + i + ' drawn');
  // (a figure with the tier's jiggle off: not stepped)
  const f = figureOf(designBody('heavyMan'), 'run');
  run(f, 2);
  f.rungAllows = { ...f.rungAllows, jiggle: false };
  const n = JIGGLE_COST.figures;
  f.jiggleStep(1 / 60);
  assert.equal(JIGGLE_COST.figures, n);
});
