import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/ship/frigateSim.js';
import { Pilot, headToWind } from '../src/ship/frigatePilot.js';

test('a circuit of the bay: weighed, cast off the wind by her boats, all plain sail, across the wind and back (wearing), home to the anchorage’s line, rounded up head to wind and anchored', () => {
  const s = new Frigate({ heading: 0 });
  const env = { wind: { speed: 9, dir: 180 }, floor: () => -12, near: false };
  s.letGo('bower.starboard', { scope: 30 });
  for (let k = 0; k < 30 * 60; k++) s.step(1 / 30, env);
  const seen = [];
  const P = new Pilot(s, { route: [[0, -150], [-60, 120]], anchorAt: [0, 0], ride: 5, on: { underWay: () => seen.push('underWay'), anchored: () => seen.push('anchored') } });
  let far = 0, fast = 0;
  for (let k = 0; k < 30 * 1200 && P.phase !== 'anchored'; k++) {
    s.step(1 / 30, env);
    P.step(1 / 30);
    const p = s.state.position;
    far = Math.max(far, Math.hypot(p[0], p[2]));
    fast = Math.max(fast, s.state.knots);
  }
  for (let k = 0; k < 30 * 120; k++) s.step(1 / 30, env);
  const phases = P.log.map((q) => q[1]);
  for (const ph of ['weigh', 'cast', 'sail', 'home', 'roundUp', 'anchored']) assert.ok(phases.includes(ph), `${ph} (${phases.join(' → ')})`);
  assert.deepEqual(seen, ['underWay', 'anchored']);
  assert.ok(far > 200 && fast > 4.5, `out ${far.toFixed(0)} m from her anchorage, up to ${fast.toFixed(1)} kn`);
  const a = s.anchors['bower.starboard'];
  assert.equal(a.state, 'bottom', 'anchored again');
  const off = Math.atan2(Math.sin(s.body.yaw - headToWind(180)), Math.cos(s.body.yaw - headToWind(180)));
  assert.ok(Math.abs(off) < 0.5, `head to wind (${((off * 180) / Math.PI).toFixed(0)}° off it)`);
  const p = s.state.position;
  // (the anchorage's line: downwind of it, as near as she can get without working to windward)
  assert.ok(Math.abs(p[2]) < 180 && p[0] < 20, `anchored at (${p[0].toFixed(0)}, ${p[2].toFixed(0)})`);
});
