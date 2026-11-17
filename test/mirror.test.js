import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choosePeek, startPeek } from '../src/ai/peek.js';
import { eyeOf, headOf } from '../src/ai/perception.js';

test('a mirror round the corner: with one and the training he takes it; his eye goes out, his head stays in cover', () => {
  const opts = { over: null, left: true, right: true, sliceLeft: false, sliceRight: false, tall: true };
  const m = { p: [0, 0, 0], yaw: 0, skill: 'veteran', mirror: true };
  let mirrors = 0;
  for (let k = 0; k < 40; k++) if (choosePeek(m, opts)?.mirror) mirrors++;
  assert.ok(mirrors > 20, `${mirrors} of 40 with the mirror`);
  assert.ok(!choosePeek({ ...m, mirror: false }, opts)?.mirror, 'no mirror: a lean');
  assert.ok(!choosePeek({ ...m, skills: ['firearms', 'peek'] }, opts)?.mirror, 'not trained: a lean');
  // the peek: his eye out to the side, his head where it was
  let c = null;
  for (let k = 0; k < 50 && !c?.mirror; k++) c = choosePeek(m, opts);
  const still = { ...m, anim: 'crouchAim' };
  const before = eyeOf(still, 0);
  startPeek(m, c, 0);
  const pm = { ...m, anim: 'crouchAim', peek: { ...m.peek, now: m.peek.t0 + m.peek.dur / 2 } };
  const eye = eyeOf(pm, pm.peek.now);
  const head = headOf(pm, pm.peek.now);
  assert.ok(Math.hypot(eye[0] - before[0], eye[2] - before[2]) > 0.3, 'his eye (the mirror) out round the edge');
  assert.ok(Math.hypot(head[0] - before[0], head[2] - before[2]) < 0.05, 'his head stays in cover');
  assert.equal(c.anim, 'crouchAim', 'crouched behind it');
});
