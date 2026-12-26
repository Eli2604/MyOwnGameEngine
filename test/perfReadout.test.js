/**
 * FEAT-293 (WP-QUIET): faces.html shows its FPS, the frame's ms, the triangles and the draw calls in a corner
 * (src/ui/perfReadout.js, the main page's #perf as a module).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { perfText, PerfReadout } from '../src/ui/perfReadout.js';

test('the readout\'s line: FPS, ms, triangles, draw calls', () => {
  assert.equal(perfText({ fps: 59.6, ms: 16.73, triangles: 12345, calls: 8 }), 'FPS 60 · 16.7 ms · △ 12,345 · 8 draws');
  assert.equal(perfText({ calls: 1 }), 'FPS – · – ms · △ 0 · 1 draw');
});

test('its numbers: the frame time eased, the last render\'s triangles and calls', () => {
  const p = new PerfReadout();
  const renderer = { info: { render: { triangles: 900, calls: 3 } } };
  p.update(0, renderer);
  assert.equal(p.numbers.ms, null, 'a first frame\'s 0 not counted');
  for (let i = 0; i < 400; i++) p.update(1 / 30, renderer);
  assert.ok(Math.abs(p.numbers.fps - 30) < 0.5, String(p.numbers.fps));
  assert.equal(p.numbers.triangles, 900);
  assert.equal(p.numbers.calls, 3);
});

test('faces.html draws it each frame after the render', () => {
  const page = readFileSync(new URL('../faces.html', import.meta.url), 'utf8');
  assert.match(page, /import \{ PerfReadout \} from '\.\/src\/ui\/perfReadout\.js'/);
  assert.match(page, /renderer\.render\(scene, camera\);\r?\n\s*perf\.update\(raw, renderer\)/);
});
