import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FaceAnim, FACE_REST } from '../src/operator/faceAnim.js';
import { clipPose, clipInfo, IDLE } from '../src/operator/rig.js';

// FEAT-254 (WP-HEADP): a face at rest is still but for its blinks, the breath and a small saccade now and then; the head
// nearly still in the idle clip. The numbers human.rig.json's tuning (groups face and idle), not the code's.

const T = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.tuning;

test('the face\'s and the idle clip\'s rest numbers are the rig file\'s', () => {
  for (const k of Object.keys(FACE_REST)) assert.equal(FACE_REST[k], T['face.' + k].value, 'face.' + k);
  for (const k of Object.keys(IDLE)) assert.equal(IDLE[k], T['idle.' + k].value, 'idle.' + k);
});

test('a calm face: the jaw, brows, squint and ears still for a minute; it blinks and glances now and then, small', () => {
  const F = new FaceAnim({ seed: 11 });
  let blinks = 0, shut = false, glances = 0, gMax = 0, last = 0;
  for (let i = 0; i < 60 * 60; i++) {
    F.update(1 / 60, 2);
    assert.equal(F.A[0], 0, 'the jaw still');
    assert.equal(F.B[0], 0, 'the brows still');
    assert.equal(F.B[1], 0);
    assert.equal(F.G[2], 0, 'no squint');
    assert.equal(F.L[1], 0, 'the ears still');
    assert.equal(F.L[0], 0, 'the nostrils still');
    if (F.A[1] > 0.9 && !shut) (blinks++, (shut = true));
    if (F.A[1] < 0.1) shut = false;
    if (Math.abs(F.glance[0] - last) > 1e-9) (glances++, (last = F.glance[0]));
    gMax = Math.max(gMax, Math.abs(F.G[0]));
  }
  assert.ok(blinks >= 8 && blinks <= 30, `${blinks} blinks a minute`);
  assert.ok(glances >= 10 && glances <= 45, `${glances} glances a minute`);
  assert.ok(gMax <= FACE_REST.glanceAmp + 1e-6, `the gaze within ${gMax.toFixed(3)} rad`);
});

test('the idle clip: one slow breath, the head nearly still (it turned 0.16 rad each way before)', () => {
  assert.equal(clipInfo('idle').duration ?? IDLE.period, IDLE.period);
  let yaw = 0, pitch = 0;
  for (let u = 0; u <= 1; u += 0.01) {
    const p = clipPose('idle', u);
    yaw = Math.max(yaw, Math.abs(p.head[1]));
    pitch = Math.max(pitch, Math.abs(p.head[0]));
  }
  assert.ok(yaw <= 0.02 && pitch <= 0.015, `the head ${yaw.toFixed(3)} / ${pitch.toFixed(3)} rad`);
  // (a loop: the end where it began)
  const a = clipPose('idle', 0), b = clipPose('idle', 1);
  assert.ok(Math.abs(a.head[1] - b.head[1]) < 1e-9 && Math.abs(a.chest[0] - b.chest[0]) < 1e-9);
});

test('the hands at rest: a relaxed natural curl, a little more from the index to the little finger, the thumb by the index', async () => {
  const { poseCurl } = await import('../src/rig/rigDetail.js');
  const H = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human;
  const sum = (c) => c.reduce((a, b) => a + b, 0);
  for (const s of ['R', 'L']) {
    const c = ['index', 'middle', 'ring', 'little'].map((f) => sum(poseCurl(H, 'relaxed', f + s)));
    for (let i = 1; i < 4; i++) assert.ok(c[i] > c[i - 1] + 0.1, `${s}: the cascade ${c.map((v) => v.toFixed(2)).join(' < ')}`);
    assert.ok(c[0] > 0.5 && c[3] < 2, 'half curled, not a fist');
    const t = sum(poseCurl(H, 'relaxed', 'thumb' + s));
    assert.ok(t > 0.5 && t < 1.2, `the thumb ${t.toFixed(2)}`);
  }
});

test('faces.html: the view orbited with the mouse and the figures turned', () => {
  const page = readFileSync(new URL('../faces.html', import.meta.url), 'utf8');
  for (const k of ['pointerdown', 'pointermove', 'wheel', 'dblclick', 'lab.turn = ', "dataset.id = 'faceTurn'"]) assert.ok(page.includes(k), k);
});
