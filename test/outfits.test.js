// FEAT-234 SL-1b: the seaman's outfit is a library object (public/library/objects/kit/outfits/seaman/entry.json) read by
// src/people/kit/outfits.js; it dresses a seed exactly as world/services/dress.js's code table did (kept here as the reference).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seamanOutfit, readOutfit, dressFor, OUTFITS, SEAMAN } from '../src/people/kit/outfits.js';

const SHIRTS = [[0.88, 0.85, 0.78], [0.78, 0.74, 0.66], [0.62, 0.66, 0.74], [0.92, 0.9, 0.86]];
const STRIPES = [null, [0.16, 0.2, 0.42], null, [0.55, 0.12, 0.1]];
const BREECHES = [[0.85, 0.82, 0.74], [0.25, 0.27, 0.36], [0.4, 0.33, 0.25], [0.55, 0.52, 0.46]];
const KERCHIEFS = [[0.7, 0.1, 0.1], [0.15, 0.2, 0.45], [0.85, 0.75, 0.3], [0.2, 0.35, 0.2]];
const HATS = ['knit', 'tarred', 'none', 'knit'];
function before(seed = 0, o = {}) {
  const k = Math.abs(seed | 0);
  return {
    id: 'sailor', mix: 1,
    cloth: SHIRTS[k % 4], stripe: STRIPES[(k >> 1) % 4], breeches: BREECHES[(k + 1) % 4], kerchief: KERCHIEFS[(k + 2) % 4],
    hat: HATS[(k + 3) % 4], skin: o.skin ?? 'medium', barefoot: !!o.barefoot,
    ...o,
  };
}

test('the seaman outfit object dresses every seed as the code table did (fields, values and their order)', () => {
  for (let k = -40; k < 300; k++) {
    assert.equal(JSON.stringify(seamanOutfit(k)), JSON.stringify(before(k)), `seed ${k}`);
    const o = { skin: 'dark', barefoot: k % 3 === 0, cloth: [1, 0, 0] };
    assert.equal(JSON.stringify(seamanOutfit(k, o)), JSON.stringify(before(k, o)), `seed ${k} with overrides`);
  }
  assert.deepEqual(seamanOutfit(), before());
  assert.deepEqual(seamanOutfit(5.9), before(5.9));
});

test('the outfit entry: data only, its garments are library objects, a bad one is refused', () => {
  const E = JSON.parse(readFileSync(new URL('../public/library/objects/kit/outfits/seaman/entry.json', import.meta.url), 'utf8'));
  assert.equal(E.id, SEAMAN);
  assert.deepEqual(E.files, []);
  assert.equal(OUTFITS[SEAMAN].id, 'sailor');
  const ids = Object.values(E.outfit.garments).flatMap((g) => (typeof g === 'string' ? [g] : Object.values(g))).filter(Boolean);
  for (const id of ids) assert.ok(JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8')).id === id, id);
  assert.throws(() => readOutfit({ id: 'x', outfit: { v: 1, id: 'x', choices: { cloth: { of: [] } } } }), /nothing to choose/);
  assert.throws(() => readOutfit({ id: 'x' }), /not an outfit/);
  assert.throws(() => dressFor('kit/outfits/none'), /not read/);
});
