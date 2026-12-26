// FEAT-268 (9): the blast's bits' numbers (sim/shatter.js) read from their rules file, none in the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SHATTER } from '../src/sim/shatter.js';

test('the blast\'s bits: the voxel size from which blocks break and the bits per block from src/files/rules/shatter.json', () => {
  const F = JSON.parse(fs.readFileSync(new URL('../src/files/rules/shatter.json', import.meta.url), 'utf8'));
  for (const k of ['above', 'bits', 'size', 'spread', 'slow', 'maxDebris']) assert.deepEqual(SHATTER[k], F[k], k);
  const src = fs.readFileSync(new URL('../src/sim/shatter.js', import.meta.url), 'utf8');
  assert.ok(!/(above|bits|spread|maxDebris):\s*[0-9]/.test(src), 'no number of them left in the code');
});
