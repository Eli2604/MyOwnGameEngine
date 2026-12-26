// FEAT-205 (e)(3): the submarine's and the frigate's layouts are their rig files' (public/examples/rigs/
// submarine.rig.json, frigate.rig.json: `layout`), read by vehicles/sub/layout.js and vehicles/ship/frigateLayout.js.
// What the code gives from the files is what it gave when the layouts were code (test/fixtures/layoutsMoved.json,
// recorded before the move by test/fixtures/makeLayoutsMoved.mjs: every list and table, the big ones hashed, numbers
// to 1e-9), and the files' layouts check clean.
// The frigate's guns are compared field by field (FIXTURE.frigateGunsByField: each field's values over her guns,
// hashed, recorded from the guns as they were): a changed field is named. Their changes since, on purpose:
// FEAT-243 5 (WP-FOLLOW, 800e3111) took each gun's `shot` (the ball's kg) to her rig's munitions, the gun naming its
// `munition` (checked: that munition's mass is the old shot).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { snapshot, fieldHashes } from './fixtures/makeLayoutsMoved.mjs';
import { rigOf } from '../src/rig/rigFiles.js';
import { checkLayout } from '../src/rig/rigLayout.js';

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/layoutsMoved.json', import.meta.url), 'utf8'));
/** The guns' fields added since the recording, on purpose (the field: why). */
const GUN_FIELDS_ADDED = { munition: 'FEAT-243 5 (800e3111): the ball as her rig\'s munition' };
/** The guns' fields that moved since, on purpose: the field, and what gives its old values now. */
const GUN_FIELDS_MOVED = { shot: (guns, rig) => guns.map((g) => rig.munitions[g.munition]?.mass) };

test('the layouts read from their rig files are what the code had', async () => {
  const now = await snapshot();
  for (const ship of ['submarine', 'frigate']) {
    assert.deepEqual(Object.keys(now[ship]).sort(), Object.keys(FIXTURE[ship]).sort(), `${ship}: the same parts`);
    for (const [k, want] of Object.entries(FIXTURE[ship])) {
      if (ship === 'frigate' && k === 'guns') continue; // field by field, below
      assert.deepEqual(now[ship][k], want, `${ship}.${k}`);
    }
  }
});

test('the frigate\'s guns, field by field, are what the code had (save the fields changed on purpose)', async () => {
  const { frigateLayout } = await import('../src/vehicles/ship/frigateLayout.js');
  const guns = frigateLayout().guns;
  const rig = rigOf('frigate', 'frigate');
  const now = fieldHashes(guns);
  for (const [k, want] of Object.entries(FIXTURE.frigateGunsByField)) {
    if (GUN_FIELDS_MOVED[k]) assert.equal(fieldHashes(GUN_FIELDS_MOVED[k](guns, rig).map((v) => ({ [k]: v })))[k], want, `frigate.guns.${k} (moved)`);
    else assert.equal(now[k], want, `frigate.guns.${k}`);
  }
  for (const k of Object.keys(now)) assert.ok(k in FIXTURE.frigateGunsByField || k in GUN_FIELDS_ADDED, `frigate.guns.${k}: a new field, not in GUN_FIELDS_ADDED`);
});

test('their layouts check clean; the code holds no layout of its own', () => {
  for (const [f, r] of [['submarine', 'submarine'], ['frigate', 'frigate']]) assert.deepEqual(checkLayout(rigOf(f, r).layout), [], `${f}#${r}`);
  const sub = fs.readFileSync(new URL('../src/vehicles/sub/layout.js', import.meta.url), 'utf8');
  assert.doesNotMatch(sub, /F\('bunks'|foreTorpedo|id: 'bow1'/, 'the submarine\'s insides are not in the code');
});
