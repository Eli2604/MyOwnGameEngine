import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seaEyeStep } from '../src/render/seaEye.js';

// FEAT-282. The user, 2026-12-24 (?scenario=reef): "it's really hard to get the camera in the sea". The orbit
// camera was lifted back over the wave whenever its eye came within a band of the surface: zooming or orbiting
// down stopped at it. Now it goes through the way it is moved, and is still never left in the surface.

/** The eye moved by `step` m a frame from y0 for n frames over a sea whose surface is surf(t). → its heights. */
function run(y0, step, n, surf, Hs = 0.6) {
  let y = y0, prev = null, side = null;
  const out = [];
  for (let t = 0; t < n; t++) {
    y += step;
    const S = seaEyeStep(y, prev, surf(t), Hs, side);
    y += S.dy;
    side = S.side;
    prev = y;
    out.push(y);
  }
  return out;
}
const waves = (t) => 0.3 * Math.sin(t * 0.2);

test('zoomed down from over the sea the eye goes under it; up from under, over it', () => {
  const down = run(4, -0.08, 120, waves);
  assert.ok(down.at(-1) < -1, `under the water (${down.at(-1).toFixed(2)})`);
  const up = run(-4, 0.08, 120, waves);
  assert.ok(up.at(-1) > 1, `over it again (${up.at(-1).toFixed(2)})`);
});

test('never left in the surface: standing still, a wave coming up to it puts it back over (or under) it', () => {
  for (const y0 of [0.6, -0.9]) {
    const ys = run(y0, 0, 200, (t) => 0.5 * Math.sin(t * 0.1));
    ys.forEach((y, t) => {
      const s = 0.5 * Math.sin(t * 0.1);
      assert.ok(y >= s + 0.25 + 0.3 - 1e-9 || y < s - 0.35 - 0.3 + 1e-9, `out of the band at ${t}`);
      assert.equal(Math.sign(y - s), Math.sign(y0), 'on its side');
    });
  }
});
