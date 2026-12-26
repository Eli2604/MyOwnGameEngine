// FEAT-347 (WP-FACEEMO): the head's missing emotions: crying (tears welling, running down the face by gravity along its surface,
// drying, falling off the jaw), blushing (the cheeks, ears, nose and neck, over seconds), frowning (the brow action units' lines:
// the frontalis's middle and sides, the corrugator's pairs, the procerus), as states the Rig, the films and agents drive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictCoeffs, ictShape } from '../src/operator/ictHead.js';
import { faceHeightfield, hfZ, TearSim, TEARS, TEAR_SLOTS, TEAR_GLSL, segPoint, drainTears } from '../src/operator/faceTears.js';
import { FaceAnim, expressionOf, faceStateOf, lifeOf, EXPRESSIONS, FACE_LIFE, BLUSH } from '../src/operator/faceAnim.js';
import { wrinkleMasks, wrinkleWeights, wrinkleLines, wrinkleAge, WRINKLE_GLSL } from '../src/operator/faceWrinkles.js';
import { GARMENT_UNIFORMS, GARMENT_FRAG_FN, GARMENT_FRAG_DECL, TEAR_UNIFORM } from '../src/operator/garment.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial } from '../src/operator/shader.js';

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D));
const skin = D.parts.find((p) => p.name === 'headNeck');
const F = faceHeightfield(H, skin.s + skin.c);
const SRC = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

/** n s of crying on the face F with gravity g, then still; → { sim, drips: [{ p, vol, t }] } */
function cry(g = [0, -1, 0], secs = 25, wet = 20, seed = 3) {
  const S = new TearSim(F, seed), drips = [];
  for (let t = 0; t < secs; t += 1 / 30) {
    S.step(1 / 30, t < wet ? 1 : 0, g);
    for (const d of S.drips) drips.push({ ...d, t });
    S.drips.length = 0;
  }
  return { S, drips };
}

test('the segment helper', () => {
  const o = segPoint(1, 1, 0, 0, 2, 0);
  assert.equal(o.t, 0.5);
  assert.equal(o.d, 1);
  assert.equal(segPoint(3, 0, 0, 0, 2, 0).t, 1);
  assert.equal(segPoint(1, 1, 0, 0, 0, 0).t, 0);
});

test('the face as a heightfield: the cheeks in front, a cliff under the jaw', () => {
  const zc = hfZ(F, 0.04, -0.03), zn = hfZ(F, 0, -0.01), zj = hfZ(F, 0.035, -0.1);
  assert.ok(zc > 0.08 && zc < 0.1, `the cheek at ${zc}`);
  assert.ok(zn > zc, 'the nose in front of the cheek');
  assert.ok(Number.isNaN(zj) || zj < 0.06, `under the jaw it falls back: ${zj}`);
});

test('crying: tears well, run from the eyes down the cheeks and fall off the jaw; their trails dry', () => {
  const { S, drips } = cry();
  assert.ok(drips.length >= 4, `drops fell: ${drips.length}`);
  for (const d of drips) {
    assert.ok(d.p[1] < -0.05, `off the jaw or the chin, not the eye: y ${d.p[1].toFixed(3)}`);
    assert.ok(Math.abs(d.p[0]) > 0.005 && Math.abs(d.p[0]) < 0.06, `beside the chin: x ${d.p[0].toFixed(3)}`);
  }
  // each side's own
  assert.ok(drips.some((d) => d.p[0] > 0) && drips.some((d) => d.p[0] < 0), 'both eyes cry');
  // the trails: from below the eyes down
  const N = S.tracks.flatMap((t) => t.nodes);
  assert.ok(N.length > 5 && N.length <= TEARS.nodes);
  assert.ok(N.every((n) => n.y < 0.015 && n.y > -0.11), 'between the eye and the jaw');
  // packed for the shader
  const P = S.pack();
  assert.equal(P.length, TEAR_SLOTS * 4);
  assert.equal(P[0], N.length);
  // stopped crying: dry after the trail's dry time
  for (let t = 0; t < TEARS.trail.dry + 5; t += 0.1) S.step(0.1, 0);
  assert.equal(S.tracks.length, 0, 'the trails dried');
  assert.ok(!S.active || S.drops.every((d) => d.state === 'stuck' || d.state === 'run'));
});

test('crying with the head tilted: the tears run the way it hangs', () => {
  const a = Math.PI / 6, { S } = cry([Math.sin(a), -Math.cos(a), 0], 15, 15);
  const N = S.tracks.flatMap((t) => t.nodes.slice(1).map((n, i) => n.x - t.nodes[i].x));
  const drift = N.reduce((s, v) => s + v, 0);
  assert.ok(drift > 0.01, `towards +x as gravity: ${drift.toFixed(3)}`);
});

test('the tears in the skin\'s fragment: the trails\' segments, the beads; the painted track only where not simulated', () => {
  assert.ok(GARMENT_FRAG_DECL.includes(`uniform vec4 uTD[${TEAR_SLOTS}]`));
  assert.ok(GARMENT_FRAG_FN.includes(TEAR_GLSL));
  assert.ok(GARMENT_FRAG_FN.includes('uTD[0].x>.5?0.:'), 'the painted track off where the sim runs');
  assert.ok(!/[^/]--\d/.test(GARMENT_FRAG_FN), 'no "--" in the GLSL');
  const m = makeOperatorMaterial(), h = makeOperatorHeadMaterial(m);
  assert.equal(m.userData.garment[TEAR_UNIFORM].value.length, TEAR_SLOTS * 4);
  assert.equal(h.userData.U.uTD, m.userData.U.uTD, 'his head and body share his tears');
  assert.ok(GARMENT_UNIFORMS.includes('uFE'));
  const rig = SRC('operator/rig.js');
  assert.ok(rig.includes('tearStep(this, dt)') && rig.includes('FU.uFE.value = this.face.E'));
  assert.ok(SRC('render/bodyWeatherFx.js').includes('drainTears(') && SRC('rig/stage.js').includes('drainTears('), 'the drops fall in the world and on the Rig\'s stage');
});

test('the drips spawned as the engine\'s drops', () => {
  const got = [];
  const fig = { tearOut: [{ p: [0, 1.5, 0], size: 0.004 }] };
  assert.equal(drainTears(fig, { spawn: (...a) => got.push(a) }, null, 0), 1);
  assert.equal(got.length, 1);
  assert.equal(fig.tearOut.length, 0);
});

test('the emotions: crying, embarrassed, worried, frown; the agents\' and scripts\' states', () => {
  for (const k of ['crying', 'embarrassed', 'worried', 'frown', 'sad']) assert.ok(EXPRESSIONS[k], k);
  assert.equal(FACE_LIFE.crying.tears, 1);
  assert.ok(FACE_LIFE.sad.tears > 0 && FACE_LIFE.sad.tears < 1, 'sad: the eyes well');
  assert.equal(FACE_LIFE.embarrassed.blush, 1);
  assert.ok(EXPRESSIONS.frown.browIn < -0.5 && EXPRESSIONS.anger.browIn < -0.5, 'frown and anger: the brows drawn down');
  assert.ok(EXPRESSIONS.worried.browIn > 0.5, 'worried: the inner brows up');
  assert.equal(expressionOf({ crying: true }), 'crying');
  assert.equal(expressionOf({ embarrassed: true }), 'embarrassed');
  assert.equal(expressionOf({ worried: true }), 'worried');
  assert.equal(expressionOf({ frowning: true }), 'frown');
  assert.equal(expressionOf({ expression: 'crying' }), 'crying');
  assert.equal(expressionOf(faceStateOf({ mood: 'embarrassed' })), 'embarrassed');
  assert.equal(expressionOf(faceStateOf({ crying: true })), 'crying');
  assert.equal(expressionOf(faceStateOf({ mood: 'sad' })), 'sad');
  assert.equal(lifeOf({ embarrassed: true }).blush, 1);
  assert.equal(lifeOf({ looks: { ageWrinkles: 0.4 } }).ageWrinkles, 0.4);
  assert.ok(SRC('rig/facePanel.js').includes("'crying', 'embarrassed', 'worried', 'frown'"), 'the Rig shows each');
});

test('blushing comes over seconds and goes slower; crying wets and reddens the eyes (named for the eye\'s shader)', () => {
  const A = new FaceAnim({ seed: 2 });
  A.setState('embarrassed');
  const at = (s) => {
    for (let t = 0; t < s; t += 1 / 30) A.update(1 / 30, 2);
    return A.E[0];
  };
  const b1 = at(1);
  assert.ok(b1 > 0.2 && b1 < 0.6, `a second in: ${b1.toFixed(2)}`);
  const b6 = at(5);
  assert.ok(b6 > 0.7, `six seconds: ${b6.toFixed(2)}`);
  A.setState('calm');
  const c2 = at(2);
  assert.ok(c2 > 0.5 * b6, `fading slower than it came: ${c2.toFixed(2)}`);
  assert.ok(at(30) < 0.05, 'gone');
  A.setState('crying');
  at(6);
  assert.ok(A.eyeWet > 0.9 && A.lidRed > 0.6, `wet ${A.eyeWet.toFixed(2)}, red ${A.lidRed.toFixed(2)}`);
  // the embarrassed look down
  A.setState('embarrassed');
  at(3);
  assert.ok(A.G[1] < -0.1, `his eyes down: ${A.G[1].toFixed(2)}`);
  // the static age-wrinkle amount, written at once
  A.setLife({ ageWrinkles: 0.7 });
  assert.equal(A.E[1], 0.7);
  assert.ok(GARMENT_FRAG_FN.includes('uFX[8].w+uFE.y'), 'the wrinkles read it');
  assert.ok(BLUSH.rise < BLUSH.fall);
});

test('frowning: the brow action units each line the forehead their own way', () => {
  const m = (h, up = 0) => wrinkleMasks(h, {}, undefined, up);
  // the frontalis: the inner brows raised line its middle more than its sides; the outer its sides
  const w = (B) => wrinkleWeights(B, [0, 0, 0, 0], 0.3);
  const inn = w([1, 0, 0, 0]), out = w([0, 1, 0, 0]);
  assert.ok(inn.foreIn > 2 * inn.foreOut * 0.9 && inn.foreIn > inn.foreOut, 'inner: the middle');
  assert.ok(out.foreOut > out.foreIn, 'outer: the sides');
  assert.ok(m([0, 0.07, 0.1]).mid > 0.99 && m([0.045, 0.07, 0.09]).mid < 0.01);
  // the worried omega: the lines bowed up in the middle
  const phase = (up) => Array.from({ length: 60 }, (_, k) => m([0, 0.06 + k * 0.0005, 0.1], up).fore);
  assert.notDeepEqual(phase(0), phase(1), 'the lines move with the inner brows');
  // the corrugator's two pairs, the procerus across the nose's root
  assert.ok(m([0.006, 0.04, 0.1]).frown > 0.9 && m([0.0115 + 0.2 * 0.01, 0.04, 0.1]).frown > 0.4, 'two upright pairs');
  assert.ok(m([0, 0.024, 0.105]).proc > 0.9 && m([0, 0.03, 0.105]).proc < 0.01, 'the procerus');
  const down = wrinkleLines([0, 0.024, 0.105], [-1, 0, 0, 0], [0, 0, 0, 0], 0.3), rest = wrinkleLines([0, 0.024, 0.105], [0, 0, 0, 0], [0, 0, 0, 0], 0.3);
  assert.ok(down > rest + 0.5, 'drawn down: the nose\'s root lined');
  // the static age input
  assert.equal(wrinkleAge(0, 0, 0.5), 0.5);
  assert.equal(wrinkleAge(1, 0, 0.5), 1);
  assert.ok(WRINKLE_GLSL.includes('wPr') && WRINKLE_GLSL.includes('wMid'));
});
