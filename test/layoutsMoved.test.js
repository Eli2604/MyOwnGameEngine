// FEAT-205 (e)(3): the submarine's and the frigate's layouts are their rig files' (public/examples/rigs/
// submarine.rig.json, frigate.rig.json: `layout`), read by vehicles/sub/layout.js and vehicles/ship/frigateLayout.js.
// What the code gives from the files is what it gave when the layouts were code (test/fixtures/layoutsMoved.json,
// recorded before the move by test/fixtures/makeLayoutsMoved.mjs: every list and table, the big ones hashed, numbers
// to 1e-9), and the files' layouts check clean.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { snapshot } from './fixtures/makeLayoutsMoved.mjs';
import { rigOf } from '../src/rig/rigFiles.js';
import { checkLayout } from '../src/rig/rigLayout.js';

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/layoutsMoved.json', import.meta.url), 'utf8'));

test('the layouts read from their rig files are what the code had', async () => {
  const now = await snapshot();
  for (const ship of ['submarine', 'frigate']) {
    assert.deepEqual(Object.keys(now[ship]).sort(), Object.keys(FIXTURE[ship]).sort(), `${ship}: the same parts`);
    for (const [k, want] of Object.entries(FIXTURE[ship])) assert.deepEqual(now[ship][k], want, `${ship}.${k}`);
  }
});

test('their layouts check clean; the code holds no layout of its own', () => {
  for (const [f, r] of [['submarine', 'submarine'], ['frigate', 'frigate']]) assert.deepEqual(checkLayout(rigOf(f, r).layout), [], `${f}#${r}`);
  const sub = fs.readFileSync(new URL('../src/vehicles/sub/layout.js', import.meta.url), 'utf8');
  assert.doesNotMatch(sub, /F\('bunks'|foreTorpedo|id: 'bow1'/, 'the submarine\'s insides are not in the code');
});
