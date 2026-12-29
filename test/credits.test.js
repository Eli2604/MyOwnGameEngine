// assets/CREDITS.md (AAA roadmap A0): a plain list of every CC0 or permissive source, written by scripts/credits.mjs
// from what the repo holds when it runs. Every licence file found is listed, and the file is as the repo is now (a new
// licence file, texture set, HDRI or library object with a licence: node scripts/credits.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CREDITS, licenceFiles, licenceName, gatherCredits, renderCredits } from '../scripts/credits.mjs';

const ROOT = new URL('../', import.meta.url);
const text = readFileSync(new URL(CREDITS, ROOT), 'utf8');
const C = gatherCredits();
const PERMISSIVE = /^(CC0( 1\.0)?|MIT|Apache-2\.0|BSD|ISC|public domain|CC BY 4\.0)$/;

test('CREDITS.md lists every licence file found in the repo', () => {
  const files = licenceFiles();
  assert.ok(files.length >= 4, `found ${files.length}`);
  for (const p of ['assets/textures/LICENSE', 'assets/hdri/LICENSE', 'public/library/objects/anatomy/heads/ict-face/LICENSE.txt']) assert.ok(files.includes(p), p);
  for (const f of files) assert.ok(text.includes(`](../${f})`), `${f} in ${CREDITS}`);
});

test('CREDITS.md is as the repo is now (node scripts/credits.mjs)', () => {
  assert.equal(text, renderCredits(C).replace(/\r?\n/g, '\r\n'));
});

test('every source listed is CC0 or permissive, with where it came from', () => {
  for (const f of C.files) assert.match(f.licence, PERMISSIVE, f.path);
  for (const s of [...C.sets, ...C.objects, ...C.also]) {
    assert.match(s.licence, PERMISSIVE, s.where ?? s.id ?? s.name);
  }
  for (const s of C.sets) assert.match(s.source ?? '', /^https:\/\//, s.where);
  // (the texture sets and the HDRIs: Poly Haven or ambientCG)
  for (const s of C.sets) assert.match(s.source, /polyhaven\.com|ambientcg\.com/, s.where);
  assert.ok(C.sets.some((s) => s.where.startsWith('assets/hdri/')), 'the HDRI studio listed');
  assert.ok(C.objects.some((o) => o.id.startsWith('scans/')), 'the library scans listed');
});

test('licenceName: a licence named from its text', () => {
  assert.equal(licenceName('released under CC0 1.0 Universal'), 'CC0 1.0');
  assert.equal(licenceName('MIT License\n\nCopyright'), 'MIT');
  assert.equal(licenceName('Apache License, Version 2.0'), 'Apache-2.0');
  assert.equal(licenceName('data: public domain'), 'public domain');
  assert.equal(licenceName('all rights reserved'), 'see the file');
});
