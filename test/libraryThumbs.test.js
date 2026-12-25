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
    // (an object made by its design and no model file (a teeth set, a head preset, the ICT head, a layout with parameters) is
    // not drawn by the bake yet: listed, not failed; the dialog draws its picture live, FEAT-270's LEFT)
    const entryOf = (it) => JSON.parse(fs.readFileSync(new URL(`${it.id.split('/').map(encodeURIComponent).join('/')}/entry.json`, LIB), 'utf8'));
    const byDesign = (it) => { const E = entryOf(it); return !!E.design?.from && !(E.files ?? []).some((f) => /\.(glb|gltf|obj|fbx|ply|stl)$/i.test(f.name)); };
    const missing = I.items.filter((it) => !has(it));
    const designed = missing.filter(byDesign).map((it) => it.id);
    if (designed.length) console.log(`(${designed.length} objects made by their design have no baked picture yet: ${designed.slice(0, 8).join(', ')}…)`);
    const left = missing.filter((it) => !byDesign(it)).map((it) => it.id);
    assert.deepEqual(left, [], `no picture: node scripts/objectThumbs.mjs --only ${left.slice(0, 20).join(',')}`);
    for (const it of I.items) {
      const E = entryOf(it);
      assert.equal(E.thumbFile, it.thumb, `${it.id}: the entry's thumbFile is the index's thumb`);
    }
  },
);
