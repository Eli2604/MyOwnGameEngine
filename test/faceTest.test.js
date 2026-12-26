// FEAT-354 (WP-FACESTUDIO): the face test on the character in the editor (rig/faceTest.js, the 😀 Face tab's first block):
// the camera up front (the framing's maths), every faceLife.json emotion a button at an amount, the speech in the
// expression's voice, every hairStyles.json style offered, the gaze and focus, the light and the tier put back on close.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const { faceTest, faceFrame, FACE_TEST, FACE_TEST_EXPRESSIONS, voiceOf } = await import('../src/rig/faceTest.js');
const { faceTab } = await import('../src/rig/facePanel.js');
const { FaceAnim, EXPRESSIONS } = await import('../src/operator/faceAnim.js');
const { EMOTION_VOICES } = await import('../src/audio/speechLines.js');
const { LIVE } = await import('../src/render/quality.js');
const JSONOF = (f) => JSON.parse(readFileSync(new URL('../src/files/rules/' + f, import.meta.url), 'utf8'));
const LIFE = JSONOF('faceLife.json'), HAIR = JSONOF('hairStyles.json');
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

/** A man as the face test sees him: his group and head bone, what he was told. */
function fakeMan() {
  const group = new THREE.Group(), head = new THREE.Object3D();
  head.position.set(0, 1.62, 0.02);
  group.add(head);
  const said = [], faces = [], looks = [], tongue = [];
  const fig = {
    group, bones: { head }, faceLevel: 2, eyeLife: { lux: 420, mm: 3.4 }, face: { expr: 'calm' },
    setFaceState: (e, a) => faces.push([e, a]), say: (t, d, v) => said.push([t, d, v]), setLookAt: (p) => looks.push(p ? p.clone() : null), tongueMotion: (m) => tongue.push(m),
  };
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#ffffff', 2), sky = new THREE.HemisphereLight('#ffffff', '#444444', 0.5);
  scene.add(group, sun, sky);
  const camera = new THREE.PerspectiveCamera(36, 1.5, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), update() {} };
  let L = { hair: 'short', beard: 'clean', hairColour: '#3a2a1c' };
  const set = [];
  const env = { fig, camera, controls, scene, facing: () => new THREE.Vector3(0, 0, 1), looks: () => L, setLook: (k, v) => (set.push([k, v]), (L = { ...L, [k]: v })), raf: null };
  return { env, fig, scene, camera, controls, sun, sky, said, faces, looks, tongue, set };
}

test('the framing: the face in the view, front, round him, raised, the shape of the view and a distance given', () => {
  const F = faceFrame([0, 1.6, 0], [0, 0, 1], { fov: 36, aspect: 1.5, half: 0.15, halfW: 0.12, lift: 0.03, camLift: 0.01 });
  const d = 0.15 / Math.tan((18 * Math.PI) / 180);
  assert.ok(near(F.dist, d), 'the face\'s height fills the view');
  assert.deepEqual(F.target.map((v) => +v.toFixed(6)), [0, 1.63, 0]);
  assert.ok(near(F.position[0], 0) && near(F.position[1], 1.64) && near(F.position[2], d), 'before him');
  // (round him: + toward his left, his front +z: +x)
  const P = faceFrame([0, 1.6, 0], [0, 0, 1], { fov: 36, yaw: 90, half: 0.15, halfW: 0.12 });
  assert.ok(P.position[0] > 0.4 && near(P.position[2], 0), 'his profile from his left');
  // (a man facing -x: the camera at -x; the front's height left out)
  const W = faceFrame([1, 1.6, 1], [-2, 0.7, 0], { fov: 36, half: 0.15, halfW: 0.12 });
  assert.ok(W.position[0] < 1 - 0.4 && near(W.position[2], 1), 'before a man facing -x');
  const Z = faceFrame([0, 1.6, 0], [0, 1, 0], { fov: 36, half: 0.15, halfW: 0.12 });
  assert.ok(Z.position[2] > 0, 'no level front: +z');
  // (raised: the camera above the face, as far)
  const U = faceFrame([0, 1.6, 0], [0, 0, 1], { fov: 36, pitch: 30, half: 0.15, halfW: 0.12, camLift: 0 });
  assert.ok(near(Math.hypot(U.position[0], U.position[1] - U.target[1], U.position[2]), U.dist), 'as far');
  assert.ok(near(U.position[1] - U.target[1], U.dist * 0.5), 'raised 30°');
  // (a tall, narrow view: the face's width decides)
  const N = faceFrame([0, 1.6, 0], [0, 0, 1], { fov: 52, aspect: 0.5, half: 0.15, halfW: 0.12 });
  assert.ok(near(N.dist, 0.12 / (Math.tan((26 * Math.PI) / 180) * 0.5)), 'the width fits');
  assert.equal(faceFrame([0, 1.6, 0], [0, 0, 1], { dist: 1 }).dist, 1, 'a distance given (faces.html\'s dist)');
  assert.equal(faceFrame([0, 1.6, 0], [0, 0, 1], { dist: 0 }).dist > 0.3, true, 'none: from the view');
});

test('every faceLife emotion has a button, at its amount; held or played once; the expressions faces.html lists are the same', () => {
  const M = fakeMan();
  const T = faceTest(M.env);
  const box = doc.createElement('div');
  T.draw(box);
  assert.ok(box.querySelector('[data-id="faceTest"]'), 'the section');
  // (faceLife.json's, then those faceEmotions.json adds: WP-EMOTE2's smirk and skeptical)
  const names = [...new Set([...Object.keys(LIFE.emotions), ...Object.keys(JSONOF('faceEmotions.json').emotions)])];
  assert.deepEqual(FACE_TEST_EXPRESSIONS, names);
  for (const k of ['crying', 'embarrassed', 'worried', 'frown', 'tired']) assert.ok(names.includes(k), k);
  for (const e of names) assert.ok(box.querySelector(`[data-id="ft-expr-${e}"]`), e);
  // (the amount, then a button)
  const amt = box.querySelector('[data-id="ftAmount"]').input;
  amt.value = 0.6;
  amt.dispatch('input');
  box.querySelector('[data-id="ft-expr-crying"]').click();
  assert.deepEqual(M.faces.at(-1), ['crying', 0.6]);
  assert.ok(box.querySelector('[data-id="ft-expr-crying"]').classList.contains('on'));
  // (played once: calm again after the hold)
  box.querySelector('[data-id="ftPlay"]').click();
  assert.equal(T.state.play, true);
  T.close();
  assert.deepEqual(M.faces.at(-1), ['calm', 1], 'calm again on close');
  const html = readFileSync(new URL('../faces.html', import.meta.url), 'utf8');
  assert.match(html, /FACE_TEST_EXPRESSIONS/, 'faces.html lists the same');
  for (const q of ['quality', 'head', 'dist', 'pitch']) assert.match(html, new RegExp(`qs\\.(get|has)\\('${q}'\\)|'${q}'`), 'faces.html keeps ' + q);
});

test('an expression\'s amount scales its pose, its shapes\' share and its life (tears, blush) from calm', () => {
  const run = (e, a) => {
    const F = new FaceAnim({ seed: 3 });
    F.setState(e, a);
    for (let i = 0; i < 600; i++) F.update(1 / 30, 2);
    return F;
  };
  const full = run('crying', 1), half = run('crying', 0.5), none = run('crying', 0);
  assert.ok(near(full.cur.corner, EXPRESSIONS.crying.corner, 1e-3));
  assert.ok(near(half.cur.corner, EXPRESSIONS.crying.corner * 0.5, 1e-3), 'half the pose');
  assert.ok(near(none.cur.corner, 0, 1e-3), 'none: calm\'s');
  assert.ok(near(half.ew.crying, 0.5, 1e-3), 'half its shapes');
  assert.ok(half.L[2] < full.L[2] * 0.7 && half.L[2] > 0.3, 'fewer tears');
  const E1 = run('embarrassed', 1), E5 = run('embarrassed', 0.5);
  assert.ok(E5.E[0] < E1.E[0] * 0.75 && E5.E[0] > 0.2, 'less blush');
  // (the amount kept within 0..1.5; a bad one: 1)
  assert.equal(new FaceAnim().setState('joy', 9).amount, 1.5);
  assert.equal(new FaceAnim().setState('joy', 'x').amount, 1);
});

test('speech: a line said with lip-sync in the expression\'s voice; every expression has a voice that exists', () => {
  for (const e of FACE_TEST_EXPRESSIONS) assert.ok(EMOTION_VOICES[voiceOf(e)], e);
  for (const v of Object.values(FACE_TEST.speech.voices)) assert.ok(EMOTION_VOICES[v], v);
  assert.equal(voiceOf('crying'), 'sad');
  assert.equal(voiceOf('shout'), 'shouting');
  const M = fakeMan();
  const T = faceTest(M.env);
  const box = doc.createElement('div');
  T.draw(box);
  T.express('crying');
  const r = T.say('I am so sorry.');
  assert.equal(r.emotion, 'sad');
  assert.equal(M.said.at(-1)[0], 'I am so sorry.');
  assert.ok(M.said.at(-1)[2].rate < 1, 'the sad voice slower');
  // (a voice chosen over the expression's; a line picked is said)
  box.querySelector('[data-id="ftVoice"]').value = 'shouting';
  box.querySelector('[data-id="ftVoice"]').dispatch('change');
  const pick = box.querySelector('[data-id="ftLine"]');
  pick.value = FACE_TEST.speech.lines[3];
  pick.dispatch('change');
  assert.equal(M.said.at(-1)[0], FACE_TEST.speech.lines[3]);
  assert.ok(M.said.at(-1)[2].loud > 1, 'shouted');
  T.close();
});

test('hair: every hairStyles.json style is offered, with short and none, the beards and the colour; on him at once', () => {
  const M = fakeMan();
  const T = faceTest(M.env);
  const box = doc.createElement('div');
  T.draw(box);
  const sel = box.querySelector('[data-id="ft-hair"]');
  const opts = sel.children.map((o) => o.value);
  for (const k of Object.keys(HAIR.styles)) assert.ok(opts.includes(k), k);
  for (const k of ['none', 'short']) assert.ok(opts.includes(k), k);
  assert.deepEqual(box.querySelector('[data-id="ft-beard"]').children.map((o) => o.value), ['clean', 'stubble', 'short', 'full', 'moustache']);
  assert.ok(box.querySelector('[data-id="ft-hairColour"]'));
  sel.value = 'curly';
  sel.dispatch('change');
  assert.deepEqual(M.set.at(-1), ['hair', 'curly']);
  T.close();
});

test('up front and back: the camera before his face with a fill light, the views round him; back where it was', () => {
  const M = fakeMan();
  const T = faceTest(M.env);
  const box = doc.createElement('div');
  T.draw(box);
  const was = M.camera.position.clone();
  box.querySelector('[data-id="ftFrame"]').click();
  const head = M.fig.bones.head.getWorldPosition(new THREE.Vector3());
  assert.ok(M.camera.position.distanceTo(head) < 0.7 && M.camera.position.z > head.z + 0.3, 'before his face, close');
  assert.ok(M.controls.target.distanceTo(head) < 0.05);
  assert.ok(M.scene.getObjectByName('faceTestFill'), 'lit');
  assert.ok(box.querySelector('[data-id="ftFrame"]').classList.contains('on'));
  box.querySelector('[data-id="ftView-profile"]').click();
  assert.ok(M.camera.position.x > head.x + 0.3, 'his profile');
  box.querySelector('[data-id="ftBack"]').click();
  assert.ok(M.camera.position.distanceTo(was) < 1e-9, 'back where it was');
  assert.equal(M.scene.getObjectByName('faceTestFill'), undefined, 'the fill light off');
  T.close();
});

test('the gaze at a focus distance, at the camera, his own; the light scaled and the tier set, both put back on close; the tongue; the links', () => {
  const M = fakeMan();
  const T = faceTest(M.env);
  const box = doc.createElement('div');
  // (the Face tab's own blocks the links open)
  const eyes = doc.createElement('details');
  eyes.dataset.id = 'faceGroup-eyes';
  box.append(eyes);
  T.draw(box);
  const foc = box.querySelector('[data-id="ftFocus"]').input;
  foc.value = 0.4;
  foc.dispatch('input');
  const head = M.fig.bones.head.getWorldPosition(new THREE.Vector3());
  assert.ok(near(M.looks.at(-1).distanceTo(head.clone().add(new THREE.Vector3(0, FACE_TEST.frame.lift, 0))), 0.4, 1e-6), 'focused 0.4 m out');
  box.querySelector('[data-id="ftLookCam"]').click();
  assert.ok(M.looks.at(-1).distanceTo(M.camera.position) < 1e-9, 'at the camera');
  box.querySelector('[data-id="ftLookOwn"]').click();
  assert.equal(M.looks.at(-1), null);
  const lt = box.querySelector('[data-id="ftLight"]').input;
  lt.value = 0.1;
  lt.dispatch('input');
  assert.ok(near(M.sun.intensity, 0.2) && near(M.sky.intensity, 0.05), 'the lights dimmed');
  assert.match(box.querySelector('[data-id="ftRead"]').textContent, /lux · pupil/);
  const tierWas = LIVE.figureLadder;
  const q = box.querySelector('[data-id="ftQuality"]');
  q.value = 'ultra';
  q.dispatch('change');
  assert.equal(LIVE.name, 'ultra');
  box.querySelector('[data-id="ftTongue-flick"]').click();
  assert.equal(M.tongue.at(-1), 'flick');
  assert.ok(box.querySelector('[data-id="ftJump-faceGroup-eyes"]'));
  box.querySelector('[data-id="ftJump-faceGroup-eyes"]').click();
  assert.equal(eyes.open, true, 'its block opened');
  T.close();
  assert.ok(near(M.sun.intensity, 2) && near(M.sky.intensity, 0.5), 'the lights back');
  assert.equal(LIVE.figureLadder, tierWas, 'the tier back');
});

test('the Face tab draws the face test first (its one hook); the query sets it up as faces.html\'s does', () => {
  const M = fakeMan();
  const T = faceTest(M.env);
  const ft = faceTab({ stored: () => null, test: T });
  const box = doc.createElement('div');
  ft.draw(box);
  assert.equal(box.children[0].dataset.id, 'faceTest');
  const S = T.fromQuery(new URLSearchParams('faceTest=1&quality=high&head=ict&dist=1&expr=embarrassed&amount=0.8&hair=bob&say=Hello'));
  assert.equal(S.dist, 1);
  assert.ok(near(M.camera.position.distanceTo(M.controls.target), 1 + 0, 0.02), 'dist 1');
  assert.deepEqual(M.faces.at(-1), ['embarrassed', 0.8]);
  assert.deepEqual(M.set.at(-1), ['hair', 'bob']);
  assert.equal(M.said.at(-1)[0], 'Hello');
  assert.equal(LIVE.name, 'high');
  T.close();
  ft.close();
});
