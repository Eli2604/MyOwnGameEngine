// FEAT-201 (PLAN3 GZ): the terminal's hoists are motors of cranes.rig.json (sim/rigForces.js), not hand-coded speeds.
// The hour they work is what the old code did (test/fixtures/terminalLiftsGolden.json, test/terminalLiftsGolden.mjs);
// a box over a hoist's torque is held under the hook.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { terminalLifts } from './terminalLiftsGolden.mjs';
import { SCENARIOS } from './scenes.js';
import { attachTerminal, stepTerminal, boxKg } from '../src/world/transport/port/terminal.js';
import { rigOf } from '../src/rig/rigFiles.js';

test('the hoists on their motor tracks work the hour as the hand-coded hoists did', () => {
  const G = JSON.parse(readFileSync(new URL('./fixtures/terminalLiftsGolden.json', import.meta.url), 'utf8'));
  const N = terminalLifts();
  assert.deepEqual(N.sailed, G.sailed);
  assert.equal(N.out.length, G.out.length);
  for (let i = 0; i < G.out.length; i++) assert.deepEqual(N.out[i], G.out[i], `minute ${i + 1}`);
});

test('their speeds and torques are the rig file’s; the boxes 4 to 28 t, under both hoists’ limits', () => {
  const C = rigOf('cranes', 'stsCrane'), K = rigOf('cranes', 'straddleCarrier');
  const m = (R, clip) => R.forces[clip].tracks.find((t) => t.kind === 'motor' && t.joint === 'hoist');
  assert.equal(m(C, 'hoistEmpty').keys[0][1] * m(C, 'hoistEmpty').arm, 2.2);
  assert.equal(m(C, 'hoistLoaded').keys[0][1] * m(C, 'hoistLoaded').arm, 1.2);
  assert.equal(m(K, 'hoist').keys[0][1] * m(K, 'hoist').arm, 0.45);
  for (let id = 0; id < 500; id++) {
    const kg = boxKg(id);
    assert.ok(kg >= 4000 && kg <= 28000);
    assert.ok((kg + K.machine.spreaderKg) * 9.81 * m(K, 'hoist').arm < m(K, 'hoist').maxTorque);
  }
});

test('a box over a hoist’s torque stalls it under the hook: it does not rise, a hoistStalled event', () => {
  const sim = { world: { events: [] } };
  const T = attachTerminal(sim, JSON.parse(JSON.stringify(SCENARIOS.portCity.zones.harbour.terminal)), SCENARIOS.portCity.lands);
  // (every box 80 t: more than a crane's 65 t, more than a carrier's 40)
  for (const b of T.boxes) b.kg = 80000;
  let rose = 0;
  for (let k = 0; k < 20 * 60 * 10; k++) {
    const before = T.cranes.map((c) => (c.box ? c.ys : null));
    stepTerminal(sim, 0.1);
    T.cranes.forEach((c, i) => c.box && before[i] != null && c.ys > before[i] + 1e-9 && rose++);
  }
  assert.equal(rose, 0, 'no box lifted');
  assert.ok(T.events.some((e) => e.type === 'hoistStalled' && e.kg === 80000), 'stalled');
  assert.equal(T.events.filter((e) => e.type === 'vesselSailed').length, 0, 'the ship not worked');
});
