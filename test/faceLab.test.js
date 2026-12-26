// FEAT-360 (WP-FACELAB): the editor as the face lab (the user, 2026-12-25): an agent's face framed in the world editor
// (🙂 Face, ↩ back), a test light moved round the face and dimmed, wet hair, beard and skin drying (and an animal's fur),
// the head's turn within its kind's limits from its rig file (a small twist, then he steps round), age 0 to 150 years.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const { faceTest, faceFrame, FACE_TEST, kelvinRgb } = await import('../src/rig/faceTest.js');
const { groomTab } = await import('../src/rig/groomPanel.js');
const { NECK_TURN, kindLookMax, lookMaxOf, lookSplit, lookReach, stepRound, LookFollow } = await import('../src/sim/neckTurn.js');
const { WET_TEST, wetHead, dryHead, headWetOf, dryFur } = await import('../src/sim/headWet.js');
const { createBodyWeather, BW_REGIONS } = await import('../src/sim/bodyWeather.js');
const AY = await import('../src/sim/ageYears.js');
const { wrinkleAge, WRINKLES } = await import('../src/operator/faceWrinkles.js');
const { peopleOf } = await import('../src/editor/focusFrame.js');
const { Editor } = await import('../src/editor/editor.js');
const { LOOKS } = await import('../src/ai/agents.js');
const { setAge } = await import('../src/sim/bodyDesign.js');
const { normalizeLayers } = await import('../src/sim/bodyLayers.js');
const RIG = (f) => JSON.parse(readFileSync(new URL('../public/examples/rigs/' + f, import.meta.url), 'utf8'));
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

/** A man as the face test sees him, with his skin's weather masks (operator/skinShader.js uWx). */
function fakeMan() {
  const group = new THREE.Group(), head = new THREE.Object3D();
  head.position.set(0, 1.62, 0.02);
  group.add(head);
  const U = { uWx: { value: new Float32Array(72) }, uWxE: { value: new Float32Array(8) }, uWxS: { value: new Float32Array(72) }, uSkM: { value: [0, 0, 0, 0] } };
  const fig = { group, bones: { head }, faceLevel: 2, eyeLife: { lux: 420, mm: 3.4 }, face: { expr: 'calm' }, mat: { userData: U }, setFaceState() {}, say() {}, setLookAt() {}, tongueMotion() {} };
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#ffffff', 2);
  scene.add(group, sun);
  const camera = new THREE.PerspectiveCamera(36, 1.5, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), update() {} };
  const env = { fig, camera, controls, scene, facing: () => new THREE.Vector3(0, 0, 1), looks: () => ({ hair: 'short' }), setLook() {}, raf: null };
  return { env, fig, scene, camera, controls, U };
}

test('🙂 Face in the world editor: the selected agent\'s face framed as the face test frames it, ↩ the camera back', async () => {
  const w = { enemies: [{ p: [0, 0, 0], owner: 3 }, { p: [5, 0, 0], owner: 7 }, { p: [9, 0, 0], owner: 3, gone: true }] };
  assert.deepEqual(peopleOf(w, 3, 4).map((e) => e.p[0]), [0], 'his people, not another\'s, none gone');
  assert.deepEqual(peopleOf(w, 0, 10).length, 2);
  // (his figure drawn, turned to face +x)
  const group = new THREE.Group(), head = new THREE.Object3D();
  group.rotation.y = Math.PI / 2;
  head.position.set(0, 1.62, 0);
  group.add(head);
  const fig = { group, bones: { head } };
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.5, 1000);
  camera.position.set(20, 10, 20);
  const controls = { target: new THREE.Vector3(1, 1, 1), update() {}, maxDistance: 100 };
  let whole = 0;
  const ed = { sel: 3, ctx: { view: { camera, controls, enemies: { pool: { of: (e) => (e === w.enemies[0] ? fig : null) } } }, sim: { world: w } }, cur: () => ({ end: 4 }), focusObject: () => ++whole };
  assert.equal(await Editor.prototype.focusFace.call(ed), 'face');
  const want = faceFrame([0, 1.62, 0], [1, 0, 0], { fov: 50, aspect: 1.5, lift: FACE_TEST.frame.lift, pitch: FACE_TEST.frame.pitch });
  assert.ok(camera.position.distanceTo(new THREE.Vector3(...want.position)) < 1e-6, 'up front, as the face test frames it');
  assert.ok(camera.position.x > 0.2 && Math.abs(camera.position.z) < 1e-6, 'from his front');
  assert.ok(near(controls.target.y, 1.62 + FACE_TEST.frame.lift));
  assert.ok(Editor.prototype.faceBack.call(ed));
  assert.deepEqual(camera.position.toArray(), [20, 10, 20], 'the camera where it was');
  assert.deepEqual(controls.target.toArray(), [1, 1, 1]);
  assert.equal(ed.faceWas, null);
  // (his figure not drawn yet: framed whole instead)
  ed.ctx.view.enemies.pool.of = () => null;
  assert.equal(await Editor.prototype.focusFace.call(ed), 'whole');
  assert.equal(whole, 1);
});

test('the test light: on only while asked, round his face, dimmed, its colour temperature; gone on close', () => {
  const { env, scene } = fakeMan();
  const T = faceTest(env);
  const lights = () => scene.children.filter((o) => o.name === 'faceTestLamp');
  assert.equal(lights().length, 0, 'none until it is on');
  const L = T.lamp({ on: true, around: 90, height: 0, strength: 1.5, kelvin: 2700 });
  assert.equal(lights().length, 1);
  assert.ok(scene.getObjectByName('faceTestLampHandle'), 'its handle drawn where it shines from');
  const lamp = lights()[0];
  assert.equal(lamp.intensity, 1.5);
  // (90° round toward his left: +x for a man facing +z; level with his face)
  assert.ok(L.position[0] - L.target[0] > FACE_TEST.lamp.dist * 0.99 && near(L.position[1], L.target[1], 1e-9));
  assert.ok(L.colour[0] > L.colour[2] + 0.3, 'warm: 2700 K redder than blue');
  const [r, g, b] = kelvinRgb(6600);
  assert.ok(r > 0.99 && g > 0.95 && b > 0.95, 'about white at 6600 K');
  assert.deepEqual(kelvinRgb(1000), kelvinRgb(500), 'clamped');
  // (moved and dimmed: the same light)
  T.lamp({ strength: 0.2, around: -90 });
  assert.equal(lights()[0], lamp);
  assert.equal(lamp.intensity, 0.2);
  assert.ok(lamp.position.x < 0);
  // (the UI: its sliders write it)
  const box = doc.createElement('div');
  T.draw(box);
  const s = box.querySelector('[data-id="ftLampStrength"]');
  s.input.value = 3;
  s.input.dispatch('input');
  assert.equal(lamp.intensity, 3);
  T.close();
  assert.equal(lights().length, 0, 'gone on close');
  assert.equal(scene.getObjectByName('faceTestLampHandle'), undefined);
});

test('wet hair, beard and skin: his head\'s regions wet, drying over time by the scenes\' model; the face test\'s slider; dry on close', () => {
  const st = createBodyWeather(0);
  wetHead(st, 0.9);
  const head = BW_REGIONS.indexOf('head'), neck = BW_REGIONS.indexOf('neck'), chest = BW_REGIONS.indexOf('chest');
  assert.ok(near(st.m[head * 4], 0.9));
  assert.ok(near(st.m[neck * 4], 0.9), 'the beard\'s region too');
  assert.equal(st.m[chest * 4], 0, 'only the head');
  assert.ok(near(headWetOf(st), 0.9));
  const w1 = dryHead(st, 30);
  assert.ok(w1 < 0.9 && w1 > 0.5, 'drying');
  let t = 30, w = w1;
  while (w > 0.01 && t < 3600) (w = dryHead(st, 10)), (t += 10);
  assert.ok(t > 120 && t < 900, `dry in minutes in mild air (${t} s)`);
  // (the face test)
  const { env, U } = fakeMan();
  const T = faceTest(env);
  T.wet(1);
  assert.equal(U.uWx.value[head * 4], 1, 'on his skin\'s masks: the hair and beard read them');
  assert.equal(U.uWx.value[neck * 4], 1);
  const v = T.dry(1);
  assert.ok(v < 1, 'drying at the speed set');
  T.wet(0.5, { dries: false });
  assert.equal(T.dry(5), 0.5, 'held while drying is off');
  const box = doc.createElement('div');
  T.draw(box);
  const r = box.querySelector('[data-id="ftWet"]');
  r.input.value = 0.7;
  r.input.dispatch('input');
  assert.ok(near(U.uWx.value[head * 4], 0.7, 1e-6));
  assert.match(T.readOut(), /wet 0\.70/);
  T.close();
  assert.equal(U.uWx.value[head * 4], 0, 'dry again on close');
});

test('an animal\'s wet fur in the Groom tab dries over time; a man\'s Groom tab keeps its plain preview', () => {
  assert.ok(dryFur(1, 60) < 1 && dryFur(1, 60) > 0.5);
  assert.equal(dryFur(0.1, 1e6), 0);
  const told = [];
  const G = groomTab({ kind: 'dog', weather: (w, s) => told.push([w, s]) });
  const box = doc.createElement('div');
  G.draw(box);
  assert.ok(box.querySelector('[data-id="groomDries"]'), 'the drying box for an animal');
  G.setWeather(1, 0);
  const w = G.dry(1);
  assert.ok(w < 1 && told.at(-1)[0] === w, 'its fur told the drier wet');
  G.close();
  const H = groomTab({ kind: 'human', weather: () => {} });
  const hb = doc.createElement('div');
  H.draw(hb);
  assert.equal(hb.querySelector('[data-id="groomDries"]'), null);
  H.setWeather(0.8, 0);
  assert.equal(H.dry(10), 0.8, 'a man\'s head: the face test dries it');
  H.close();
});

test('the head\'s turn within its kind\'s limits from its rig file; a person\'s own over it; an owl far round', () => {
  const human = RIG('human.rig.json').rigs.human.tuning;
  assert.equal(human['look.yaw'].value, 1.0);
  assert.deepEqual(NECK_TURN.look.max, { yaw: human['look.yaw'].value, up: human['look.up'].value, down: human['look.down'].value }, 'the human\'s, read from his rig file');
  assert.equal(NECK_TURN.look.max.up, 0.45);
  assert.equal(NECK_TURN.look.max.down, 0.55);
  const birds = RIG('animals.rig.json').rigs.bird.tuning;
  const crow = kindLookMax('animals#bird'), owl = kindLookMax('animals#bird', 'owl');
  assert.equal(crow.yaw, birds['look.yaw'].value);
  assert.ok(owl.yaw > 2.2 && owl.yaw > crow.yaw, 'an owl turns its head far further sideways');
  assert.equal(kindLookMax('animals#dog').yaw, RIG('animals.rig.json').rigs.dog.tuning['look.yaw'].value);
  assert.deepEqual(kindLookMax('nothing#here'), kindLookMax('human#human'), 'a kind with none: the human\'s');
  // (a person's own over his kind's)
  assert.deepEqual(lookMaxOf({ turn: { yaw: 0.4 } }), { ...kindLookMax(), yaw: 0.4 });
  assert.equal(lookMaxOf(null, NECK_TURN, 'animals#bird', 'owl').yaw, owl.yaw);
  // (the target clamped: the head no further than the kind lets it)
  assert.equal(lookSplit(3, 0, lookMaxOf(null, NECK_TURN, 'animals#bird', 'owl')).head[0], NECK_TURN.look.share.yaw * 3 > owl.yaw ? owl.yaw : NECK_TURN.look.share.yaw * 3);
  assert.equal(lookSplit(3, 0).head[0], NECK_TURN.look.max.yaw);
});

test('a target 60° off: the head and neck and a little chest; behind him: he steps round to face it, standing; walking, his path wins', () => {
  const M = lookMaxOf(null), a60 = Math.PI / 3;
  const S = lookSplit(a60, 0, M);
  assert.ok(S.head[0] > 0.5 && S.head[0] <= M.yaw, 'the head and neck most of it');
  assert.ok(S.body > 0 && S.body <= M.twist && S.body < 0.3 * a60, 'a little chest');
  assert.equal(S.step, false, 'no step');
  assert.ok(near(S.head[0] + S.body + S.eyes[0], a60));
  const B = lookSplit(Math.PI * 0.95, 0, M);
  assert.equal(B.body, M.twist, 'the twist no further than the kind\'s');
  assert.equal(B.step, true, 'past his reach');
  assert.ok(near(lookReach(M), M.yaw + M.twist + NECK_TURN.look.body.eyes));
  // (the follower: the body after the head, within the twist)
  const F = new LookFollow();
  let s;
  for (let i = 0; i < 600; i++) s = F.step(1 / 60, 2.5, 0, M);
  assert.ok(near(s.body, M.twist, 1e-3));
  // (behind him: after a moment past his reach, he steps round till he faces it)
  const e = { p: [0, 0, 0], yaw: 0 };
  const behind = [0, 1.6, -5];
  assert.equal(stepRound(e, behind, 0.1, M), false, 'a glance past it does not turn him at once');
  let n = 0;
  while (n++ < 200) stepRound(e, behind, 0.1, M);
  assert.ok(Math.abs(Math.abs(e.yaw) - Math.PI) <= NECK_TURN.look.step.settle + 1e-9, 'facing it');
  assert.equal(e.stepTurn, 0, 'and standing again');
  // (stepping is shown: e.stepTurn set while he turns)
  const e2 = { p: [0, 0, 0], yaw: 0 };
  for (let i = 0; i < 10; i++) stepRound(e2, [-5, 1.6, -1], 0.1, M);
  assert.equal(e2.stepTurn, -1, 'stepping round to his right');
  // (60° off: never steps)
  const e3 = { p: [0, 0, 0], yaw: 0 };
  for (let i = 0; i < 100; i++) stepRound(e3, [Math.sin(a60) * 5, 1.6, Math.cos(a60) * 5], 0.1, M);
  assert.equal(e3.yaw, 0);
  // (walking: his path's heading wins)
  const e4 = { p: [0, 0, 0], yaw: 0, moving: true };
  for (let i = 0; i < 100; i++) stepRound(e4, behind, 0.1, M);
  assert.equal(e4.yaw, 0);
  assert.equal(e4.stepTurn, 0);
});

test('age 0 to 150 years: the readouts across the range, the stored share on the adult line as before, the face older past 85', () => {
  const R = AY.AGE_YEARS;
  assert.equal(R.from, 0);
  assert.equal(R.to, 150);
  for (const y of [0, 1, 5, 12, 17, 18, 40, 85, 86, 120, 150]) assert.equal(AY.yearsOf(+AY.ageOf(y).toFixed(3)), y, `${y} years both ways`);
  assert.equal(AY.ageOf(18), 0, 'the adult line as before: an agent\'s file keeps its meaning');
  assert.equal(AY.ageOf(85), 1);
  assert.equal(AY.yearsOf(0.3), 38, 'an agent\'s 0.3: 38 years, as before');
  assert.ok(AY.ageOf(5) < 0 && AY.ageOf(150) > 1.9);
  assert.equal(AY.ageOf(-3), AY.AGE_MIN);
  assert.equal(AY.ageOf(200), AY.AGE_MAX);
  assert.equal(AY.childOf(AY.ageOf(0)), 1);
  assert.ok(near(AY.childOf(AY.ageOf(9)), 0.5, 1e-9));
  assert.equal(AY.childOf(AY.ageOf(30)), 0);
  assert.equal(AY.ageInput(120), AY.ageOf(120));
  assert.equal(AY.ageInput(0.5), 0.5, 'an old script\'s share');
  assert.equal(LOOKS.age.min, +AY.AGE_MIN.toFixed(3));
  assert.equal(LOOKS.age.max, +AY.AGE_MAX.toFixed(3));
  // (the face: a child's no lines; past 85 the lines on deepening, capped)
  assert.equal(wrinkleAge(AY.ageOf(8)), 0);
  assert.equal(wrinkleAge(1), 1, 'at 85 as before');
  assert.ok(wrinkleAge(AY.ageOf(120)) > 1, 'at 120 older still');
  assert.equal(wrinkleAge(AY.AGE_MAX), WRINKLES.age.max, 'capped');
  // (the body's skin age: up to 150, a child's none)
  assert.equal(setAge(null, AY.ageOf(10))?.layers?.skin?.age ?? null, null);
  assert.ok(near(setAge({ preset: 'average' }, +AY.ageOf(130).toFixed(3))?.layers?.skin?.age, +AY.ageOf(130).toFixed(3)));
  assert.ok(normalizeLayers({ skin: { age: 1.6 } }).skin.age === 1.6);
});

test('the rules: the test light, the wet, the kinds\' look in their rig files, not in the code', () => {
  const L = FACE_TEST.lamp;
  for (const k of ['around', 'height', 'strength', 'kelvin']) assert.ok(L[k].min <= L[k].start && L[k].start <= L[k].max, k);
  assert.deepEqual(WET_TEST.regions, ['head', 'neck']);
  assert.ok(WET_TEST.speed.min <= WET_TEST.speed.start && WET_TEST.speed.start <= WET_TEST.speed.max);
  const NT = JSON.parse(readFileSync(new URL('../src/files/rules/neckTurn.json', import.meta.url), 'utf8'));
  assert.equal(NT.look.max, undefined, 'the human\'s look limits are his rig file\'s now');
  assert.equal(NT.look.body.max, undefined, 'the twist is the kind\'s');
  const src = readFileSync(new URL('../src/sim/neckTurn.js', import.meta.url), 'utf8');
  assert.ok(!/0\.45|0\.55/.test(src), 'no look limits in the code');
});
