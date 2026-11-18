import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focusState, startFocus, stopFocus, stepFocus, agentFocus, FOCUS } from '../src/sim/focus.js';
import { aimPoint } from '../src/ai/soldier.js';
import { NODES } from '../src/ai/skills.js';

test('hyper-focus: the world slowed and the echo vision while it lasts; the reserve spent and slowly back', () => {
  const F = focusState();
  assert.ok(startFocus(F));
  let R = stepFocus(F, 0.1);
  assert.equal(R.world, FOCUS.world);
  assert.ok(R.self > R.world && R.self < 1, 'he quicker than the world');
  assert.equal(R.vision, 'echo');
  for (let t = 0; t < 10; t += 0.1) R = stepFocus(F, 0.1);
  assert.equal(F.on, false, 'spent: it ends');
  assert.equal(R.world, 1);
  assert.equal(startFocus(F), false, 'not again at once');
  for (let t = 0; t < 30; t += 1) stepFocus(F, 1);
  assert.ok(startFocus(F), 'some back after a while');
  stopFocus(F);
  assert.equal(stepFocus(F, 0.1).vision, null);
  assert.ok(NODES.focus && NODES.focus.requires.includes('firearms'), 'a skill of the tree');
});

test('an agent with the skill takes it in a tight moment, and his shots go closer', () => {
  const m = { p: [0, 0, 0], skills: ['firearms', 'focus'], skill: 'regular' };
  assert.equal(agentFocus(m, { targetD: 30, dt: 0.1 }), false, 'far off, not hurt: no need');
  assert.equal(agentFocus(m, { targetD: 10, dt: 0.1 }), true, 'close: focused');
  assert.equal(agentFocus({ p: [0, 0, 0], skills: ['firearms'] }, { targetD: 10, dt: 0.1 }), false, 'without the skill');
  const T = [20, 1.2, 0];
  const err = (focused) => {
    let s = 0;
    for (let k = 0; k < 400; k++) {
      const q = aimPoint({ p: [0, 0, 0], yaw: 0, skill: 'regular', focused }, T);
      s += Math.hypot(q[1] - T[1] - 0.9, q[2] - T[2]); // (aimed at the chest: 0.9 m up)
    }
    return s / 400;
  };
  assert.ok(err(true) < err(false) * 0.5, `closer (${err(true).toFixed(3)} vs ${err(false).toFixed(3)} m)`);
});
