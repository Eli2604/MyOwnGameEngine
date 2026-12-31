// FEAT-270: every object in the Open dialog shows its own picture. The bake's pure parts (scripts/objectThumbs.mjs:
// its arguments, which objects need a picture, the entry's and the index's fields written from a fake picture), the
// framing (editor/objectThumb.js: the whole object in the view), the dialog's live pictures (kept, a few at a time),
// and the editor keeping a saved object's picture (scripts/devObjects.mjs). No browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { parseArgs, needsPicture, planBake, parseDataUrl, jsonLike, writePicture, writeIndexThumbs, batches, browserArgs, readRules, objectOnDisk } from '../scripts/objectThumbs.mjs';
import { thumbFrame, thumbOptions, thumbKey, liveThumb, THUMB_RULES, animalHeadModel } from '../src/editor/objectThumb.js';
import { writeObject, keptThumbFile } from '../scripts/devObjects.mjs';

const RULES = readRules();
// a 1×1 webp's bytes do not matter here: a fake picture
const FAKE = `data:image/webp;base64,${Buffer.from('RIFF fake webp').toString('base64')}`;

test('the bake: its arguments', () => {
  assert.deepEqual(parseArgs([]), { all: false, only: null, list: false, url: null, browser: null, batch: null, help: false });
  assert.equal(parseArgs(['--all']).all, true);
  assert.deepEqual(parseArgs(['--only', 'a/b, c/d']).only, ['a/b', 'c/d']);
  assert.equal(parseArgs(['--url', 'http://localhost:5173/']).url, 'http://localhost:5173');
  assert.equal(parseArgs(['--batch', '8']).batch, 8);
  assert.equal(parseArgs(['--list']).list, true);
  assert.throws(() => parseArgs(['--all', '--only', 'x']), /not both/);
  assert.throws(() => parseArgs(['--only']), /needs a value/);
  assert.throws(() => parseArgs(['--batch', '0']), /whole number/);
  assert.throws(() => parseArgs(['--what']), /Unknown argument/);
});

test('the bake (WP-DESIGNTHUMBS4): one object\'s time over a designed figure\'s two clocks (his loads, then his dressing), the page fresh each batch', () => {
  const R = readRules();
  const S = R.designed.settle;
  // (a figure cut off by the page's timeout went on in the page beside the next one: his loads and dressing fit under it)
  assert.ok(R.bake.objectTimeoutSec > S.loadSec + S.maxSec, `${R.bake.objectTimeoutSec} s over ${S.loadSec} + ${S.maxSec}`);
  const src = fs.readFileSync(new URL('../tools/objectThumbs.js', import.meta.url), 'utf8');
  assert.match(src, /timeout\(one\(id\), THUMB_RULES\.bake\.objectTimeoutSec/, 'each object on the rules\' timeout');
  const bake = fs.readFileSync(new URL('../scripts/objectThumbs.mjs', import.meta.url), 'utf8');
  assert.match(bake, /rules\.bake\.objectTimeoutSec \* ids\.length/, 'the batch\'s time from it');
});

test('the bake: its browser is headless, in its own profile, on its own port', () => {
  const a = browserArgs('C:/tmp/cc-edge-moge-thumbs-x', 9555);
  for (const f of ['--headless=new', '--inprivate', '--no-first-run', '--disable-sync', '--disable-extensions', '--user-data-dir=C:/tmp/cc-edge-moge-thumbs-x', '--remote-debugging-port=9555', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']) assert.ok(a.includes(f), f);
});

test('which objects need a picture: none, its file gone, an older rev, files newer than it', () => {
  const slack = RULES.bake.staleSlackSec * 1000;
  assert.equal(needsPicture({ rev: 1 }, { thumb: null, files: [5] }, RULES), 'none');
  assert.equal(needsPicture({ rev: 1, thumbFile: 'thumb.webp' }, { thumb: null, files: [5] }, RULES), 'missing');
  assert.equal(needsPicture({ rev: 2, thumbFile: 'thumb.webp', thumbRev: 1 }, { thumb: 10, files: [5] }, RULES), 'rev');
  assert.equal(needsPicture({ rev: 2, thumbFile: 'thumb.webp', thumbRev: 2 }, { thumb: 10, files: [10 + 10 * slack] }, RULES), null, 'its rev noted: the times do not matter');
  assert.equal(needsPicture({ rev: 2, thumbFile: 'thumb.webp' }, { thumb: 1000, files: [1000 + slack + 1] }, RULES), 'files');
  assert.equal(needsPicture({ rev: 2, thumbFile: 'thumb.webp' }, { thumb: 1000, files: [1000 + slack - 1] }, RULES), null, 'a checkout writes them about together');
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'gone' }];
  const disk = { a: { entry: { rev: 0 }, stats: { thumb: null, files: [] } }, b: { entry: { rev: 1, thumbFile: 'thumb.webp', thumbRev: 1 }, stats: { thumb: 1, files: [1] } }, c: { entry: { rev: 3, thumbFile: 'thumb.webp', thumbRev: 1 }, stats: { thumb: 1, files: [1] } } };
  const look = (id) => disk[id] ?? { entry: null, stats: {} };
  assert.deepEqual(planBake(items, look, { rules: RULES }), { todo: [{ id: 'a', why: 'none' }, { id: 'c', why: 'rev' }], skipped: ['gone'] });
  assert.deepEqual(planBake(items, look, { all: true, rules: RULES }).todo.map((t) => t.id), ['a', 'b', 'c']);
  assert.deepEqual(planBake(items, look, { only: ['b', 'zz'], rules: RULES }), { todo: [{ id: 'b', why: 'only' }], skipped: ['zz'] });
  assert.deepEqual(batches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('a picture written: thumb.webp beside its entry, thumbFile and thumbRev in it, thumb in the index; as the files had them', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thumbs-'));
  const lib = path.join(root, 'public/library/objects');
  fs.mkdirSync(path.join(lib, 'props/a'), { recursive: true });
  fs.mkdirSync(path.join(lib, 'props/b'), { recursive: true });
  const ea = { id: 'props/a', name: 'A', rev: 4, files: [{ name: 'object.glb' }] };
  fs.writeFileSync(path.join(lib, 'props/a/entry.json'), JSON.stringify(ea, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  // (one line, an old picture of another type)
  fs.writeFileSync(path.join(lib, 'props/b/entry.json'), JSON.stringify({ id: 'props/b', name: 'B', rev: 1, thumbFile: 'thumb.png' }) + '\n');
  fs.writeFileSync(path.join(lib, 'props/b/thumb.png'), 'old');
  const I = { format: 'fireSim.projectObjects', version: 1, items: [{ id: 'props/a', name: 'A', rev: 4, files: ['object.glb'] }, { id: 'props/b', name: 'B', rev: 1, files: [], thumb: 'thumb.png' }] };
  fs.writeFileSync(path.join(lib, 'index.json'), JSON.stringify(I, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  assert.equal(objectOnDisk(root, 'props/a').stats.thumb, null);

  assert.equal(writePicture(root, 'props/a', FAKE), 'thumb.webp');
  assert.equal(writePicture(root, 'props/b', FAKE), 'thumb.webp');
  assert.equal(fs.readFileSync(path.join(lib, 'props/a/thumb.webp'), 'utf8'), 'RIFF fake webp');
  assert.ok(!fs.existsSync(path.join(lib, 'props/b/thumb.png')), 'the older picture removed');
  const ta = fs.readFileSync(path.join(lib, 'props/a/entry.json'), 'utf8');
  assert.ok(ta.endsWith('}\r\n') && !/[^\r]\n/.test(ta), 'CRLF kept');
  assert.deepEqual(JSON.parse(ta), { ...ea, thumbFile: 'thumb.webp', thumbRev: 4 });
  const tb = fs.readFileSync(path.join(lib, 'props/b/entry.json'), 'utf8');
  assert.equal(tb.trim().split('\n').length, 1, 'one line kept');
  assert.equal(JSON.parse(tb).thumbRev, 1);
  assert.equal(needsPicture(JSON.parse(ta), objectOnDisk(root, 'props/a').stats, RULES), null, 'done: not again');

  assert.equal(writeIndexThumbs(root, new Map([['props/a', 'thumb.webp'], ['props/b', 'thumb.webp']])), 2);
  const ti = fs.readFileSync(path.join(lib, 'index.json'), 'utf8');
  assert.ok(!/[^\r]\n/.test(ti), 'the index CRLF kept');
  assert.deepEqual(JSON.parse(ti).items.map((i) => i.thumb), ['thumb.webp', 'thumb.webp']);
  assert.equal(writeIndexThumbs(root, new Map([['props/a', 'thumb.webp']])), 0, 'nothing new: not written');
  assert.throws(() => parseDataUrl('data:text/plain;base64,AA=='), /not a picture/);
  assert.equal(parseDataUrl('data:image/jpeg;base64,AA==').ext, 'jpg');
  assert.equal(jsonLike('{"a":1}\n', { a: 2 }), '{"a":2}\n');
  fs.rmSync(root, { recursive: true, force: true });
});

/** The box's eight corners seen by the camera thumbFrame places: all inside the picture (NDC within ±1). */
function cornersInView(box, w, h) {
  const f = thumbFrame(box, w / h);
  const cam = new THREE.PerspectiveCamera(f.fov, w / h, f.near, f.far);
  cam.position.fromArray(f.position);
  cam.lookAt(new THREE.Vector3().fromArray(f.target));
  cam.updateMatrixWorld(true);
  let most = 0;
  for (let m = 0; m < 8; m++) {
    const p = new THREE.Vector3(m & 1 ? box.max[0] : box.min[0], m & 2 ? box.max[1] : box.min[1], m & 4 ? box.max[2] : box.min[2]).project(cam);
    assert.ok(p.z > -1 && p.z < 1, 'between near and far');
    most = Math.max(most, Math.abs(p.x), Math.abs(p.y));
  }
  return most;
}

test('the framing: the whole object in the picture (its bounds in the narrower view angle), from a three-quarter view, filling it well', () => {
  const { width: W, height: H } = THUMB_RULES;
  for (const box of [
    { min: [-0.05, 0, -0.03], max: [0.05, 0.12, 0.03] }, // a cup
    { min: [-1.6, 0, -0.4], max: [1.6, 2.1, 0.4] }, // the camel
    { min: [-60, -8, -9], max: [60, 45, 9] }, // a ship, long
    { min: [-0.3, 0, -0.3], max: [0.3, 18, 0.3] }, // a mast, tall
    { min: [-40, 0, -40], max: [40, 0.2, 40] }, // a yard's ground, flat
  ]) {
    const most = cornersInView(box, W, H);
    assert.ok(most <= 1, `inside: ${most.toFixed(3)} for ${JSON.stringify(box)}`);
    assert.ok(most > 0.35, `not lost in the picture: ${most.toFixed(3)}`);
    // (a square picture too, the editor's when it asks for one)
    assert.ok(cornersInView(box, 128, 128) <= 1);
  }
  const f = thumbFrame({ min: [-1, 0, -1], max: [1, 2, 1] }, W / H);
  const d = f.position.map((v, k) => v - f.target[k]);
  assert.ok(d[0] > 0 && d[1] > 0 && d[2] > 0, 'from the front, the side and above (three-quarter)');
  const o = thumbOptions();
  assert.equal(o.width, THUMB_RULES.width);
  assert.equal(o.height, THUMB_RULES.height);
  assert.equal(o.type, 'image/webp');
  assert.equal(typeof o.frame, 'function');
  assert.equal(thumbOptions({ size: 128 }).width, 128);
});

test('the stage pictures with the caller\'s size and framing (render/stage.js thumbNow); the editor\'s saved picture is framed so', () => {
  const st = fs.readFileSync(new URL('../src/render/stage.js', import.meta.url), 'utf8');
  assert.ok(/T\.width \?\? T\.size/.test(st) && /T\.frame\(\{ min: box\.min\.toArray\(\), max: box\.max\.toArray\(\) \}, W \/ H\)/.test(st));
  const ml = fs.readFileSync(new URL('../src/editor/modelLibraryUi.js', import.meta.url), 'utf8');
  assert.ok(/return editorStage\(\)\.thumb\(object, thumbOptions\(\{ size \}\)\)/.test(ml));
});

/** A store's thumbs in memory. */
const fakeStore = () => {
  const T = new Map();
  return { T, thumb: async (k) => T.get(k) ?? null, putThumb: async (k, v) => void T.set(k, v) };
};

test('the dialog\'s live pictures: drawn once and kept in this browser, at most a few at a time, skipped when no longer shown', async () => {
  const S = fakeStore();
  let running = 0;
  let most = 0;
  const drawn = [];
  const draw = async (id) => {
    running++;
    most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 5));
    running--;
    drawn.push(id);
    return id === 'bad' ? null : `data:image/webp;base64,${id}`;
  };
  const ids = ['a', 'b', 'c', 'd', 'e', 'bad'];
  const got = await Promise.all(ids.map((id) => liveThumb(S, id, 2, { draw })));
  assert.deepEqual(got, [...ids.slice(0, 5).map((id) => `data:image/webp;base64,${id}`), null]);
  assert.ok(most <= THUMB_RULES.live.concurrent, `at most ${THUMB_RULES.live.concurrent} at once (${most})`);
  assert.equal(S.T.get(thumbKey('a', 2)), 'data:image/webp;base64,a', 'kept');
  assert.equal(S.T.has(thumbKey('bad', 2)), false);
  drawn.length = 0;
  assert.equal(await liveThumb(S, 'a', 2, { draw }), 'data:image/webp;base64,a');
  assert.deepEqual(drawn, [], 'the next Open: at once, not drawn again');
  assert.equal(await liveThumb(S, 'a', 3, { draw }), 'data:image/webp;base64,a');
  assert.deepEqual(drawn, ['a'], 'a newer rev: drawn again');
  assert.equal(await liveThumb(S, 'z', 0, { draw, wanted: () => false }), null);
  assert.ok(!drawn.includes('z'), 'no longer shown: not drawn');
  const failing = await liveThumb(S, 'x', 0, { draw: async () => { throw new Error('no files'); } });
  assert.equal(failing, null, 'a failure: the drawn tile stays');
});

test('the dialog: an object tile with no picture file draws it when it comes into view (wired)', () => {
  const od = fs.readFileSync(new URL('../src/editor/openDialog.js', import.meta.url), 'utf8');
  assert.ok(/new IntersectionObserver/.test(od) && /if \(e\.thumbLive\) later\(img, e\.thumbLive\)/.test(od));
  assert.ok(/seen\?\.disconnect\(\)/.test(od), 'let go when the dialog closes');
  const lm = fs.readFileSync(new URL('../src/editor/libraryFileMenu.js', import.meta.url), 'utf8');
  assert.ok(/it\.thumb \? \{\} : \{ thumbLive:/.test(lm));
});

test('saving from the editor keeps writing its picture; saved again unchanged, its picture file kept', async () => {
  assert.equal(keptThumbFile('library/objects/props/a/thumb.webp', 'props/a'), 'thumb.webp');
  assert.equal(keptThumbFile('library/objects/props/b/thumb.webp', 'props/a'), null, 'another object\'s');
  assert.equal(keptThumbFile('https://x/y.png', 'props/a'), null);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thumbsave-'));
  const entry = { id: 'props/a', name: 'A', rev: 2, files: [{ name: 'object.glb' }], thumb: FAKE };
  await writeObject(root, { entry, files: [{ name: 'object.glb', data: 'AAAA' }] });
  const ep = path.join(root, 'public/library/objects/props/a/entry.json');
  let E = JSON.parse(fs.readFileSync(ep, 'utf8'));
  assert.equal(E.thumbFile, 'thumb.webp');
  assert.equal(E.thumbRev, 2);
  // (opened in the editor: its thumb the file's URL, objects/projectLibrary.js; saved again)
  await writeObject(root, { entry: { ...entry, rev: 3, thumb: 'library/objects/props/a/thumb.webp' }, files: [] });
  E = JSON.parse(fs.readFileSync(ep, 'utf8'));
  assert.equal(E.thumbFile, 'thumb.webp', 'kept');
  assert.equal(E.thumbRev, 2, 'the rev it shows: the bake redoes it');
  const I = JSON.parse(fs.readFileSync(path.join(root, 'public/library/objects/index.json'), 'utf8'));
  assert.equal(I.items[0].thumb, 'thumb.webp');
  fs.rmSync(root, { recursive: true, force: true });
});

test('an animal head (FEAT-354, WP-DOGTHUMB): the picture page builds the dog\'s head from its entry as human.html does', async () => {
  const id = 'anatomy/animal-heads/dog';
  const E = JSON.parse(fs.readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
  // (data only: no model file, no pieces, no shapes; the plain path has nothing to draw)
  assert.ok(E.animalHead && !(E.files ?? []).length && E.main === null);
  const g = await animalHeadModel(E);
  assert.ok(g?.isObject3D, 'a three group');
  let mesh = null;
  g.traverse((o) => (mesh ??= o.isMesh ? o : null));
  assert.ok(mesh, 'a mesh in it');
  assert.ok(mesh.geometry.getAttribute('position').count > 500, `its vertices: ${mesh.geometry.getAttribute('position').count}`);
  const box = new THREE.Box3().setFromObject(g);
  const size = box.getSize(new THREE.Vector3());
  assert.ok(!box.isEmpty() && size.x > 0.05 && size.x < 1 && size.y > 0.05 && size.z > 0.05, `a head's size: ${size.toArray()}`);
  // (not an animal head: null, the other paths draw it)
  assert.equal(await animalHeadModel({ id: 'props/city/alarm-bell', files: [] }), null);
});

test('an animal head entry keeps its animalHead through the library (normalizeEntry): the picture page draws it', async () => {
  const { normalizeEntry } = await import('../src/objects/modelLibrary.js');
  const { readFileSync } = await import('node:fs');
  const E = JSON.parse(readFileSync(new URL('../public/library/objects/anatomy/animal-heads/dog/entry.json', import.meta.url), 'utf8'));
  assert.deepEqual(normalizeEntry(E).animalHead, E.animalHead);
  assert.equal(normalizeEntry({ id: 'x' }).animalHead, undefined);
});
