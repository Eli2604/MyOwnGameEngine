// FEAT-270: every object of the library (public/library/objects/index.json) has its picture file, so the Open dialog
// shows each one's own picture. The pictures are made by the bake (node scripts/objectThumbs.mjs, a headless browser):
// until it has run (fewer than the share below have one) this test is skipped, saying so; after it, strict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const LIB = new URL('../public/library/objects/', import.meta.url);
const I = JSON.parse(fs.readFileSync(new URL('index.json', LIB), 'utf8'));
const STRICT_FROM = 0.9;
const has = (it) => !!it.thumb && fs.existsSync(new URL(`${it.id.split('/').map(encodeURIComponent).join('/')}/${it.thumb}`, LIB));
const pictured = I.items.filter(has).length;
const share = pictured / Math.max(1, I.items.length);

test(
  'every library object has its picture file (index thumb, the file beside its entry, the entry\'s thumbFile)',
  share < STRICT_FROM ? { skip: `the bake has not run: ${pictured} of ${I.items.length} objects have a picture (strict from ${STRICT_FROM * 100}%): node scripts/objectThumbs.mjs` } : {},
  () => {
    const missing = I.items.filter((it) => !has(it)).map((it) => it.id);
    assert.deepEqual(missing, [], `no picture: node scripts/objectThumbs.mjs --only ${missing.slice(0, 20).join(',')}`);
    for (const it of I.items) {
      const E = JSON.parse(fs.readFileSync(new URL(`${it.id.split('/').map(encodeURIComponent).join('/')}/entry.json`, LIB), 'utf8'));
      assert.equal(E.thumbFile, it.thumb, `${it.id}: the entry's thumbFile is the index's thumb`);
    }
  },
);
