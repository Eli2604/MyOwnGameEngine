// FEAT-355 (WP-HEADEDIT): the head's settings by editor and agent (the user, 2026-12-25): the head dragged (its turn and the
// neck's length, the same values the sliders write), age in years, a person's own iris, pupil and look limits, the look that
// follows a target (the eyes first, the head, then the body), make-up and marks by a brush clicked on the head, the sitter's
// expressions from faceLife.json, the face test's framing, clean view and hair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const { NECK_TURN, dragTurn, dragNeck, lookSplit, lookMaxOf, normalizeLookMax, LookFollow, clampTurn } = await import('../src/sim/neckTurn.js');
const { AGE_YEARS, yearsOf, ageOf, ageInput } = await import('../src/sim/ageYears.js');
const { normalizeFace, faceUniforms, pupilScaleOf, PUPIL_RATIO, applyFacePreset } = await import('../src/sim/faceSculpt.js');
const { personLooks } = await import('../src/sim/personLooks.js');
const { EyeLife, irisOfSeed, EYE_RULES } = await import('../src/operator/eyeLife.js');
const { brushFace, inRegion, BRUSH_TOOLS, MAKEUP, normalizeMarks, spotsOf } = await import('../src/sim/faceMakeup.js');
const { snapSpots, MK_HEAD } = await import('../src/operator/faceMakeup.js');
const { restPointOf } = await import('../src/rig/headBrush.js');
const { attendOf } = await import('../src/operator/faceAnim.js');
const { PORTRAIT_EXPRESSIONS } = await import('../src/models/portrait.js');
const { faceTab } = await import('../src/rig/facePanel.js');
const { faceTest, FACE_TEST } = await import('../src/rig/faceTest.js');
const { humanBases } = await import('../src/rig/groomPanel.js');
const { BODY_FIELDS } = await import('../src/sim/body.js');
const { parseIctHead, setIctHead, ictShape, ictCoeffs } = await import('../src/operator/ictHead.js');

const JSONOF = (f) => JSON.parse(readFileSync(new URL('../src/files/rules/' + f, import.meta.url), 'utf8'));
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('the head dragged: a drag across turns it, up and down nods it (the Head turn sliders), up or down the neck\'s length (the Body tab\'s), the same values the sliders write', () => {
  const k = NECK_TURN.drag.radPerPx;
  assert.deepEqual(dragTurn([0, 0, 0.1], 100, -50), [100 * k, 50 * k, 0.1], 'right: his left; up: the chin raised; the roll kept');
  const far = dragTurn([0, 0, 0], 1e5, 1e5);
  assert.deepEqual(far, clampTurn([9, -9, 0]), 'within the neck\'s limits');
  // (up 2.6 cm: the neck 0.2 of its 13 cm longer; within the Body tab's range)
  assert.ok(near(dragNeck(1, 0.026), 1.2, 1e-3));
  assert.equal(dragNeck(1.3, 1, BODY_FIELDS.neck), BODY_FIELDS.neck.max);
  assert.equal(dragNeck(0.8, -1, BODY_FIELDS.neck), BODY_FIELDS.neck.min);
  assert.equal(NECK_TURN.drag.neckMetres, 0.13, 'the average man\'s neck (sim/body.js AVG.neck)');
  // (the Face tab: a drag's turn moves its sliders and holds the head where a slider would)
  const poses = [], drags = [];
  const ft = faceTab({ stored: () => null, headPose: (t) => poses.push(t), headDrag: (m) => drags.push(m) });
  const box = doc.createElement('div');
  ft.draw(box);
  ft.setTurn([0.3, -0.2, 0]);
  assert.deepEqual(poses.at(-1), [0.3, -0.2, 0]);
  const yaw = box.querySelector('[data-id="headTurn-yaw"]');
  assert.equal(+yaw.input.value, 0.3, 'the yaw slider shows the drag');
  // (the slider moved by hand: the same pose)
  yaw.input.value = 0.45;
  yaw.input.dispatch('input');
  assert.deepEqual(poses.at(-1), [0.45, -0.2, 0]);
  assert.deepEqual(ft.turn, [0.45, -0.2, 0]);
  box.querySelector('[data-id="headDrag-turn"]').click();
  assert.equal(drags.at(-1), 'turn');
  assert.equal(ft.dragMode, 'turn');
  box.querySelector('[data-id="headDrag-lift"]').click();
  assert.equal(drags.at(-1), 'lift');
  ft.close();
  assert.equal(drags.at(-1), null, 'let go as the tab closes');
});

test('age in years: the rules\' line both ways, the Face tab\'s slider in years writing the stored 0..1, an assistant\'s years', () => {
  const R = JSONOF('ageYears.json');
  // (FEAT-360: 0 to 150 years; the stored share on the adult line as before: 0 at 18, 1 at 85)
  assert.equal(yearsOf(0), R.adult[0]);
  assert.equal(yearsOf(1), R.adult[1]);
  for (const y of [18, 25, 40, 63, 85]) assert.equal(yearsOf(ageOf(y)), y, `${y} years`);
  assert.equal(ageOf(-10), ageOf(R.from), 'clamped');
  assert.equal(ageInput(40), ageOf(40), 'years');
  assert.equal(ageInput(0.5), 0.5, 'an old script\'s share');
  assert.equal(ageInput('x'), null);
  let set = null;
  const ft = faceTab({ stored: () => null, looks: () => ({ age: 0.3 }), setLook: (k, v) => (set = [k, v]) });
  const box = doc.createElement('div');
  ft.draw(box);
  const row = box.querySelector('[data-id="faceAge"]');
  assert.equal(+row.input.value, yearsOf(0.3), 'shown in years');
  assert.equal(+row.input.min, AGE_YEARS.from);
  assert.equal(+row.input.max, AGE_YEARS.to);
  row.input.value = 60;
  row.input.dispatch('change');
  assert.deepEqual(set, ['age', +ageOf(60).toFixed(3)]);
  ft.close();
});

test('the iris: a person\'s own colour kept over his seed (an agent\'s file, the Face tab), the crowd\'s by the seed\'s palette', () => {
  const L = personLooks({ person: true, seed: 'crowd 7', face: { iris: '#4F7A4A' } });
  assert.equal(normalizeFace(L.face).iris, '#4f7a4a', 'his own iris kept over his seed\'s person');
  const U = faceUniforms(normalizeFace(L.face));
  assert.equal(U[3], 1, 'the iris slot on');
  assert.ok(near(U[1], Math.pow(0x7a / 255, 2.2), 1e-6), 'his colour (linear)');
  // (none set: the seed's iris, the shader's own: the slot off)
  assert.equal(faceUniforms(normalizeFace(personLooks({ person: true, seed: 'crowd 7' }).face))[3], 0);
  // (the crowd's palette by weight: brown the most, 40 %)
  const n = 20000, count = {};
  for (let i = 0; i < n; i++) {
    const b = irisOfSeed((i + 0.5) / n);
    count[b.name] = (count[b.name] ?? 0) + 1;
  }
  for (const b of EYE_RULES.iris.seed) assert.ok(near(count[b.name] / n, b.w, 0.002), b.name);
  // (a whole-face preset keeps his iris, his pupil and his look limits)
  const P = applyFacePreset({ iris: '#4f7a4a', pupilRatio: 0.4, turn: { yaw: 0.5 } }, 'rugged');
  assert.equal(P.iris, '#4f7a4a');
  assert.equal(P.pupilRatio, 0.4);
  assert.deepEqual(P.turn, { yaw: 0.5 });
});

test('the pupil\'s size per person: kept in his face, the shader\'s pupil scaled from the eye\'s own (1 unset), the light still working on it', () => {
  assert.equal(pupilScaleOf(null), 1, 'the eye\'s own');
  assert.equal(normalizeFace({ pupilRatio: 9 }).pupilRatio, PUPIL_RATIO.max);
  assert.ok(near(pupilScaleOf({ pupilRatio: PUPIL_RATIO.base }), 1));
  assert.equal(JSONOF('eyes.json').mhPupil, 0.36, 'MakeHuman\'s texture\'s own pupil unchanged');
  const E = new EyeLife(), F = new EyeLife();
  E.step(0.5, { lux: 400 });
  F.step(0.5, { lux: 400, scale: pupilScaleOf({ pupilRatio: 0.5 }) });
  assert.ok(near(F.P[0], E.P[0] * (0.5 / PUPIL_RATIO.base), 1e-9), 'drawn larger by his ratio');
  assert.equal(F.mm, E.mm, 'the light\'s pupil itself as it was');
  // (the Face tab's slider writes it; ✕ his eye's own)
  let saved = null;
  const ft = faceTab({ stored: () => null, save: (f) => (saved = f) });
  const box = doc.createElement('div');
  ft.draw(box);
  const r = box.querySelector('[data-id="face-pupilRatio"]');
  r.input.value = 0.45;
  r.input.dispatch('change');
  assert.equal(saved.pupilRatio, 0.45);
  box.querySelector('[data-id="pupilRatioReset"]').click();
  assert.equal(saved, null);
  ft.close();
});

test('the look limits per person: from his face (an agent\'s file, the Face tab), the usual where none; the head no further than his own', () => {
  assert.deepEqual(lookMaxOf(null), { ...NECK_TURN.look.max, twist: lookMaxOf(null).twist }, 'the usual: 1.0 sideways, 0.45 up, 0.55 down (FEAT-360: the human\'s rig file\'s, and his small twist)');
  assert.deepEqual(NECK_TURN.look.max, { yaw: 1.0, up: 0.45, down: 0.55 });
  const f = normalizeFace({ turn: { yaw: 0.4, up: 9, side: 2 } });
  assert.deepEqual(f.turn, { yaw: 0.4, up: NECK_TURN.look.person.up[1] }, 'in range; only what is set');
  assert.equal(normalizeLookMax({}), null);
  const L = personLooks({ person: true, seed: 'stiff', face: { turn: { yaw: 0.4 } } });
  const M = lookMaxOf(normalizeFace(L.face));
  assert.deepEqual(M, { yaw: 0.4, up: 0.45, down: 0.55, twist: lookMaxOf(null).twist });
  assert.equal(lookSplit(1.2, 0, M).head[0], 0.4, 'his head no further than his own');
  assert.ok(lookSplit(1.2, 0).head[0] > 0.7, 'another\'s further');
  // (the Face tab writes face.turn)
  let saved = null;
  const ft = faceTab({ stored: () => null, save: (x) => (saved = x), headPose: () => {} });
  const box = doc.createElement('div');
  ft.draw(box);
  const y = box.querySelector('[data-id="lookMax-yaw"]');
  y.input.value = 0.6;
  y.input.dispatch('change');
  assert.deepEqual(saved.turn, { yaw: 0.6 });
  ft.close();
});

test('the look follows a target: the eyes first, the head after, the body past the neck\'s reach; a person followed as he moves; walking to a point, told to look, the camera', () => {
  const F = new LookFollow();
  const s1 = F.step(1 / 60, 0.8, 0.2);
  assert.ok(Math.abs(s1.eyes[0]) > Math.abs(s1.head[0]) * 5, 'the eyes lead');
  assert.ok(near(s1.eyes[0] + s1.head[0] + s1.body, 0.8), 'together on the target');
  let s;
  for (let i = 0; i < 240; i++) s = F.step(1 / 60, 0.8, 0.2);
  const S = lookSplit(0.8, 0.2);
  assert.ok(near(s.head[0], S.head[0], 1e-3) && near(s.head[1], S.head[1], 1e-3), 'the head follows to its share');
  assert.ok(S.body >= 0 && S.body < 0.15, 'within the neck\'s reach: the body (FEAT-360) a little');
  // (beyond it: the body turns, slower than the head)
  const B = new LookFollow();
  const b1 = B.step(0.1, 2.2, 0);
  assert.ok(b1.body > 0 && b1.body < b1.head[0], 'the body turns, after the head');
  const far = lookSplit(2.2, 0);
  // (FEAT-360: the chest's and spine's small twist, the kind's; past it he steps round: sim/neckTurn.js stepRound, test/faceLab.test.js)
  assert.equal(far.body, lookMaxOf(null).twist);
  assert.ok(near(far.head[0] + far.body + far.eyes[0], 2.2));
  assert.equal(far.step, true, 'past his reach: he steps round');
  // (what he attends to: a person followed, the camera, where he walks to)
  const who = { p: [3, 0, 4] };
  const e = { lookAtWho: who, p: [0, 0, 0] };
  assert.deepEqual(attendOf(e), [3, 1.6, 4]);
  who.p = [5, 0, 1];
  assert.deepEqual(attendOf(e), [5, 1.6, 1], 'followed as he moves');
  assert.deepEqual(attendOf({ lookAtCam: true }, [0, 2, 9]), [0, 2, 9]);
  const W = NECK_TURN.look.walk;
  assert.deepEqual(attendOf({ goal: [4, 0, 3], p: [0, 0, 0] }), [4, W.height, 3], 'walking there');
  assert.equal(attendOf({ goal: [400, 0, 3], p: [0, 0, 0] }), null, 'too far to look at');
  assert.deepEqual(attendOf({ lookAt: [1, 2, 3], lookAtWho: who }), [1, 2, 3], 'a point he is told first');
});

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D, null, {}));
const skinN = (() => {
  const hn = D.parts.find((p) => p.name === 'headNeck');
  return hn.s + hn.c;
})();

test('the brush on the head: a click lands a mark where it was clicked (its place at rest, on the cheek\'s side too), make-up only where it goes, erase', () => {
  assert.ok(BRUSH_TOOLS.includes('blush') && BRUSH_TOOLS.includes('wart') && BRUSH_TOOLS.includes('erase'));
  // (a triangle's point at rest by its weights)
  const tri = [D.idx[3000], D.idx[3001], D.idx[3002]];
  const p = restPointOf(H, ...tri, [0.2, 0.3, 0.5]);
  for (let k = 0; k < 3; k++) assert.ok(near(p[k], 0.2 * H[tri[0] * 3 + k] + 0.3 * H[tri[1] * 3 + k] + 0.5 * H[tri[2] * 3 + k], 1e-7));
  assert.equal(restPointOf(H, ...tri, [NaN, 0, 1]), null);
  // (a skin vertex on the side of his cheek, behind the front-most skin at its x, y: clicked there)
  let pick = -1;
  for (let i = 0; i < skinN && pick < 0; i++) {
    const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
    if (x > 0.06 && x < 0.065 && y > -0.04 && y < -0.02 && z < 0.06) pick = i;
  }
  assert.ok(pick >= 0, 'a vertex on the cheek\'s side');
  const at = [H[pick * 3], H[pick * 3 + 1], H[pick * 3 + 2]];
  const r = brushFace(null, 'wart', at, { size: 0.6 });
  assert.ok(r.done);
  assert.equal(r.face.marks.length, 1);
  assert.ok(near(r.face.marks[0].z, at[2], 1e-4), 'its depth kept');
  const out = new Float32Array((MK_HEAD + 20) * 4);
  assert.equal(snapSpots(spotsOf(r.face), H, skinN, out, MK_HEAD), 1);
  const got = [out[MK_HEAD * 4], out[MK_HEAD * 4 + 1], out[MK_HEAD * 4 + 2]];
  assert.ok(Math.hypot(got[0] - at[0], got[1] - at[1], got[2] - at[2]) < 0.004, `the mark where it was clicked: ${got} vs ${at}`);
  assert.ok(out[MK_HEAD * 4 + 3] < 0, 'a wart');
  // (no depth: the front-most skin there, as a mark placed by its place seen from the front)
  const flat = new Float32Array((MK_HEAD + 20) * 4);
  snapSpots([{ k: 'wart', x: at[0], y: at[1], r: 0.002 }], H, skinN, flat, MK_HEAD);
  assert.ok(flat[MK_HEAD * 4 + 2] >= got[2] - 1e-6);
  // (make-up: on the cheek the blush rises by a step, as its slider; on the forehead nothing)
  const b = brushFace({ blush: 0.2 }, 'blush', [-0.045, -0.02, 0.09], { strength: 0.5 });
  assert.equal(b.face.blush, +(0.2 + MAKEUP.brush.step * 0.5).toFixed(2), 'his right cheek too (mirrored)');
  const no = brushFace({ blush: 0.2 }, 'blush', [0, 0.06, 0.1]);
  assert.equal(no.done, null);
  assert.equal(no.face.blush, 0.2);
  assert.ok(brushFace(null, 'lipstick', [0, -0.055, 0.11]).done, 'on the lips');
  assert.ok(!brushFace(null, 'lipstick', [0.05, 0.02, 0.09]).done, 'not on the eye');
  assert.equal(brushFace({ mascara: 1 }, 'mascara', [0.031, 0.017, 0.09]).done, null, 'at its most');
  assert.ok(inRegion([-0.031, 0.017, 0], MAKEUP.brush.regions.mascara));
  // (erase: the nearest within reach)
  const e = brushFace(r.face, 'erase', [at[0] + 0.003, at[1], at[2]]);
  assert.ok(e.done);
  assert.equal(e.face.marks, undefined);
  assert.equal(brushFace(r.face, 'erase', [0, 0.06, 0.1]).done, null, 'none near');
  // (a mark's z kept through the face's normalising; an old mark without it read as before)
  assert.deepEqual(normalizeMarks([{ k: 'pimple', x: 0.01, y: 0, s: 0.5 }]), [{ k: 'pimple', x: 0.01, y: 0, s: 0.5 }]);
  assert.equal(normalizeFace(r.face).marks[0].z, r.face.marks[0].z);
  // (the Face tab: a tool picked tells the stage; a dab shown and said)
  const tools = [];
  const ft = faceTab({ stored: () => null, faceBrush: (t) => tools.push(t) });
  const box = doc.createElement('div');
  ft.draw(box);
  box.querySelector('[data-id="faceBrush-wart"]').click();
  assert.equal(tools.at(-1), 'wart');
  assert.equal(ft.brush.tool, 'wart');
  ft.paint(r.face, true, 'wart there');
  assert.equal(ft.face.marks.length, 1);
  ft.close();
  assert.equal(tools.at(-1), null);
});

test('the sitter\'s expressions are faceLife.json\'s: crying, embarrassed, worried, frown, tired, sad and the rest', () => {
  const LIFE = JSONOF('faceLife.json');
  // (faceLife.json's, then those faceEmotions.json adds: WP-EMOTE2's smirk and skeptical)
  assert.deepEqual(PORTRAIT_EXPRESSIONS, [...new Set([...Object.keys(LIFE.emotions), ...Object.keys(JSONOF('faceEmotions.json').emotions)])].filter((k) => !k.startsWith('_')));
  for (const k of ['crying', 'embarrassed', 'worried', 'frown', 'tired', 'sad']) assert.ok(PORTRAIT_EXPRESSIONS.includes(k), k);
});

test('the face test: framed tighter on the face\'s middle (the head\'s point), the Rig\'s overlays off while framed and back after, the hair shown as he wears it', () => {
  const F = FACE_TEST.frame;
  assert.ok(F.half <= 0.11 && F.halfW <= 0.09, 'the face fills most of the height');
  // (the brow to the chin, about 0.145 m: at least two thirds of the view's height)
  assert.ok(0.145 / (2 * F.half) > 0.66);
  const group = new THREE.Group(), head = new THREE.Object3D();
  head.position.set(0, 1.62, 0.02);
  group.add(head);
  const asked = [];
  const fig = { group, bones: { head }, faceLevel: 2, face: {}, setLookAt() {}, setFaceState() {}, headPoint: (x, y, z, out = new THREE.Vector3()) => (asked.push([x, y, z]), out.set(x, 1.62 + 0.05 + y, 0.02 + z)) };
  const scene = new THREE.Scene();
  scene.add(group);
  const camera = new THREE.PerspectiveCamera(36, 1.5, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(), update() {} };
  const clean = [];
  const T = faceTest({ fig, camera, controls, scene, facing: () => new THREE.Vector3(0, 0, 1), looks: () => ({}), setLook() {}, clean: (on) => clean.push(on), raf: null });
  T.frame();
  assert.deepEqual(asked.at(-1), F.middle);
  assert.ok(near(controls.target.y, 1.62 + 0.05 + F.middle[1], 1e-9), 'on the face\'s middle');
  const d = camera.position.distanceTo(controls.target);
  assert.ok(near(d, F.half / Math.tan((18 * Math.PI) / 180), 0.01), 'its height fills the view');
  assert.deepEqual(clean, [true], 'the overlays off');
  T.frame('profile');
  assert.deepEqual(clean, [true], 'once');
  T.back();
  assert.deepEqual(clean, [true, false], 'back on');
  T.frame();
  T.close();
  assert.deepEqual(clean, [true, false, true, false], 'back on as it closes');
  // (the hair: a figure with no looks draws none: 'none' shown, not 'short')
  const bases = humanBases(() => ({}), { looks: null });
  assert.equal(bases[0][3](), 'none');
  assert.equal(humanBases(() => ({}), { looks: {} })[0][3](), 'short');
  assert.equal(humanBases(() => ({ hair: 'bob' }), { looks: null })[0][3](), 'bob');
});
