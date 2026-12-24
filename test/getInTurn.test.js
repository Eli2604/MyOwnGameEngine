import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { openScenario } from './scenes.js';
import { defaultParams } from '../src/models/index.js';
import { partClip } from '../src/rig/rigParts.js';

// FEAT-299. The user, 2026-12-24 (?scenario=winterMorning, after WP-GETIN): "it still has the human
// getting in car animation wrong". In node: he spun round on the spot in one frame where the walk up
// to the door ended and the clip began (135° at the last getting in), at every corner he walked round
// and at every pane he turned to, and turned back 180° to shut the door in 0.28 s getting out. Now he
// turns at the clip's approachTurn (parts.rig.json) and the getting-out clip turns him back slower.

test('winterMorning: the driver never spins round in a frame, walking round the car, getting in and out', () => {
  const sc = openScenario('winterMorning');
  for (const o of sc.objects) o.params = { ...defaultParams(o.type), ...o.params };
  const sim = createSimulation(sc);
  sim.step(0.1);
  const w = sim.world;
  const m = w.enemies.find((e) => e.civilian);
  const dt = 1 / 30;
  let ly = m.yaw, lp = m.p.slice(), worst = { dy: 0 }, jump = 0;
  while (w.time < 200 && !w.events.some((e) => e.type === 'boarded')) {
    sim.step(dt);
    let d = m.yaw - ly;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    if (Math.abs(d) > worst.dy) worst = { dy: Math.abs(d), t: w.time, anim: m.anim };
    jump = Math.max(jump, Math.hypot(m.p[0] - lp[0], m.p[2] - lp[2]));
    ly = m.yaw;
    lp = m.p.slice();
  }
  assert.ok(w.events.some((e) => e.type === 'boarded'), 'in and driving');
  // (at most ~10 rad/s: the getting-out clip's turn back to the door; the walk's at approachTurn)
  assert.ok(worst.dy < 0.34, `turned ${worst.dy.toFixed(2)} rad in a frame at ${worst.t?.toFixed(2)} s (${worst.anim})`);
  assert.ok(jump < 0.1, `moved ${jump.toFixed(2)} m in a frame`);
});

test('the getting-in clips say how fast he turns into them; the car\'s getting out turns him back over half a second', () => {
  for (const k of ['car', 'suv']) {
    assert.ok(partClip(`${k}.getIn`)?.approachTurn > 0, `${k}.getIn approachTurn`);
    const T = partClip(`${k}.getOut`).person.turn;
    const back = T.findIndex(([, v], i) => i > 0 && v < T[i - 1][1]);
    assert.ok(T[back][0] - T[back - 1][0] >= 0.45, `${k}: the turn back to the door ${(T[back][0] - T[back - 1][0]).toFixed(2)} s`);
  }
});
