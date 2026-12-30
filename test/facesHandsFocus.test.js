import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withJewel, jewelOfKind, jewelEntry } from '../src/sim/headJewellery.js';

const html = readFileSync(new URL('../faces.html', import.meta.url), 'utf8');

test('faces.html has a focus selector with head/hands/body/feet', () => {
  assert.match(html, /let focusPart = 'head'/);
  assert.match(html, /for \(const o of \['head', 'hands', 'body', 'feet'\]\)/);
  assert.match(html, /focusSel/);
});

test('faces.html frames hands/body/feet by focus without resetting orbit', () => {
  assert.match(html, /smoothC\.lerp\(desired, 0\.12\)/);
  assert.match(html, /focusPart === 'hands' \? fig\.bones\.handR/);
  assert.match(html, /focusPart === 'feet' \? fig\.bones\.footR/);
});

test('faces.html hands focus shows per-finger jewelry and nail colour', () => {
  assert.match(html, /JEWEL_KINDS\.finger\?\.models/);
  assert.match(html, /withJewel\(fig\.looks\?\.jewellery, 'finger'/);
  assert.match(html, /polish\.nails = nails/);
  assert.match(html, /nails\[fid\] = \{ colour: col\.value, gloss: 0\.8 \}/);
});

test('per-finger jewelry wiring applies per finger point', () => {
  let L = withJewel(null, 'finger', 'ring-band', 'ringL1');
  assert.equal(jewelEntry(jewelOfKind(L, 'finger', 'ringL1')).id, 'ring-band');
  L = withJewel(L, 'finger', 'ring-signet', 'indexR1');
  assert.equal(jewelEntry(jewelOfKind(L, 'finger', 'indexR1')).id, 'ring-signet');
  assert.equal(jewelEntry(jewelOfKind(L, 'finger', 'ringL1')).id, 'ring-band');
});