// WP-WOUNDTUNE (FEAT-273; the user's answer 531, 2026-12-30: "can we adjust in the editor and via agent?"): the hit
// marks' numbers (src/files/rules/hitMarks.json) set live in the Rig's Test physics › 💥 Hit › ▸ Wounds
// (rig/woundTune.js) and by the assistant's tuneHitMarks (editor/assistantWounds.js): the next mark takes them, the
// marks shown take their new sizes, the blood is painted in the colour set; kept in this browser, read back, the
// file written with them, ↺ the file's values. WP-WOUNDSAVE (the user's "make uniform"): 💾 Save to the project writes them
// into src/files/rules/hitMarks.json through the dev server (files/rulesToProject.js, POST /__dev/rules; a fake fetch
// here, scripts/devRules.mjs writing a copy in a temporary folder), the browser's edits then marked written.
// WP-SAVEUNIFORM (one way everywhere, ui/projectSave.js): with no dev server it says so and they stay in this browser,
// never a download in its place; ⇩ Export (always there) hands the file over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installFakeDom } from './fakeDom.js';
import {
  HIT_MARKS, addMark, holeSlots, hitMarkValue, setHitMarkValue, hitMarkEdits, resetHitMarks, loadHitMarkEdits, saveHitMarkEdits,
  hitMarksFileText, bloodColour, hitMarkPaths, hitMarksToSave, hitMarksSaved,
} from '../src/sim/hitMarks.js';
import { saveWoundsToProject } from '../src/files/rulesToProject.js';
import { writeRules, WRITABLE } from '../scripts/devRules.mjs';
import { TraceMap, TR_REGIONS } from '../src/sim/traceMap.js';
import { hitMarksOn } from '../src/operator/hitMarksFig.js';
import { WOUND_TUNE, woundTuneBlock, woundRows, woundSummary, setWound, setBloodColour, resetWounds, saveWoundsFile, exportWoundsFile } from '../src/rig/woundTune.js';
import { woundMethods, WOUND_TOOLS } from '../src/editor/assistantWounds.js';
import { TOOLS, TOOL_GROUPS, pickToolGroups } from '../src/editor/assistantTools.js';

const FILE_TEXT = fs.readFileSync(new URL('../src/files/rules/hitMarks.json', import.meta.url), 'utf8');
const FILE = JSON.parse(FILE_TEXT);
/** The module's own idea of the file as it is on disk (a test that marked a save written puts it back). */
const fileAgain = () => (hitMarksSaved({ types: FILE.types, size: FILE.size, paint: FILE.paint }, { storage: memStorage() }), resetHitMarks());
/** A dev server's answer (fetch's): status, its JSON; the posts kept. */
const fakeFetch = (status, body, posts = []) => async (url, o) => (posts.push([url, JSON.parse(o.body)]), { ok: status < 300, status, json: async () => body });
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
/** The element under n with the attribute (el() sets data-* as attributes). */
const find = (n, attr, v) => {
  for (const c of n.children ?? []) {
    if (c.attrs?.[attr] === v) return c;
    const r = find(c, attr, v);
    if (r) return r;
  }
  return null;
};
const findTag = (n, tag) => {
  for (const c of n.children ?? []) {
    if (c.tagName === tag) return c;
    const r = findTag(c, tag);
    if (r) return r;
  }
  return null;
};

test('the file\'s values as before: a rifle\'s hole 4.5 mm on the skin, 7 mm in the cloth; the blood its fluid\'s red', () => {
  resetHitMarks();
  const m = addMark({}, { p: [0, 1.3, 0.15], kind: 'rifle', dmg: 1, t: 0 });
  assert.ok(near(m.w, 0.0045) && near(m.hole.w, 0.007), `${m.w} ${m.hole.w}`);
  assert.deepEqual(bloodColour(), [0.48, 0.02, 0.03]);
  assert.deepEqual(hitMarkEdits(), {}, 'nothing changed');
  assert.ok(hitMarkPaths().includes('puncture.hole') && hitMarkPaths().includes('size.rifle') && hitMarkPaths().includes('paint.col'));
  assert.match(woundSummary('rifle'), /a hole 4\.5 mm; in the cloth a hole 7 mm/);
});

test('the Rig\'s ▸ Wounds: the cloth hole changed in its row, the next Hit it\'s mark takes it; the marks shown take it too', () => {
  installFakeDom();
  const storage = memStorage();
  let redraws = 0;
  try {
    // a mark already on him (made before the change), drawn with its hole in his shirt
    const U = () => ({ uHoA: { value: new Float32Array(16) }, uHoB: { value: new Float32Array(16) }, uHoN: { value: new Float32Array(16) } });
    const fig = { cloth: { items: [{ mat: { userData: { cloth: U() } } }] }, lod: [] };
    const e = {};
    addMark(e, { p: [0, 1.25, 0.15], kind: 'rifle', dmg: 1, t: 0 });
    hitMarksOn(fig, e, 0);
    assert.ok(near(fig.cloth.items[0].mat.userData.cloth.uHoA.value[3], 0.007, 1e-6));
    // the block, open, on the bullet (the Rig's force): its rows are the puncture's and the rifle's size
    WOUND_TUNE.open = true;
    WOUND_TUNE.weapon = null;
    const B = woundTuneBlock({ force: 'bullet', storage, rerender: () => redraws++ });
    assert.equal(WOUND_TUNE.weapon, 'rifle');
    assert.deepEqual(woundRows('rifle').map((r) => r.path), ['puncture.len', 'puncture.width', 'puncture.blood', 'puncture.bloodR', 'puncture.along', 'puncture.hole', 'puncture.tear', 'size.rifle']);
    const row = find(B, 'data-wound', 'puncture.hole');
    assert.ok(row, 'the cloth hole\'s row');
    const input = findTag(row, 'INPUT');
    assert.equal(+input.attrs.value, 7, 'shown in mm');
    input.value = '9';
    input.dispatch('change');
    assert.ok(near(hitMarkValue('puncture.hole'), 0.009));
    assert.ok(redraws > 0, 'the block redrawn');
    assert.match(WOUND_TUNE.status, /cloth: hole = 9 mm \(live, kept in this browser/);
    // the next mark
    const m = addMark({}, { p: [0, 1.3, 0.15], kind: 'rifle', dmg: 1, t: 0 });
    assert.ok(near(m.hole.w, 0.009), `${m.hole.w}`);
    assert.ok(near(m.w, 0.0045), 'the skin\'s hole as it was');
    // the mark already shown: resized at its next look, its hole in the shirt too
    hitMarksOn(fig, e, 0.1);
    assert.ok(near(e.hitMarks[0].hole.w, 0.009));
    assert.ok(near(fig.cloth.items[0].mat.userData.cloth.uHoA.value[3], 0.009, 1e-6), 'the garment\'s uniform');
    assert.ok(near(holeSlots(e.hitMarks)[0].w, 0.009));
    // a weapon's own size: the pistol's smaller than the rifle's, set to the rifle's
    setWound('size.pistol', 1, { storage });
    assert.ok(near(addMark({}, { p: [0, 1.3, 0.15], kind: 'pistol', dmg: 1 }).hole.w, 0.009));
    // within its range (cloth hole ≤ 60 mm)
    setWound('puncture.hole', 500, { storage });
    assert.equal(hitMarkValue('puncture.hole'), HIT_MARKS.tune.fields.hole.max);
  } finally {
    resetHitMarks();
    WOUND_TUNE.open = false;
  }
});

test('the blood\'s colour from the picker reaches the trace map (the skin\'s and the shirt\'s) and the tint further off', () => {
  installFakeDom();
  const storage = memStorage();
  try {
    WOUND_TUNE.open = true;
    const B = woundTuneBlock({ force: 'bullet', storage });
    const pick = find(B, 'data-id', 'wbBloodColour');
    assert.equal(pick.attrs.value, '#7a0508', 'the file\'s red');
    pick.value = '#1030c0';
    pick.dispatch('change');
    assert.deepEqual(bloodColour().map((x) => Math.round(x * 255)), [16, 48, 192]);
    const map = new TraceMap(32, { cloth: ['chest', 'belly', 'back'] });
    const fig = { traces: { map }, cloth: null, mat: null, lod: [] };
    const e = { bw: { stain: new Float32Array(4 * TR_REGIONS.length) } };
    const p = [0.05, 1.3, 0.15];
    addMark(e, { p, kind: 'rifle', dmg: 1, t: 0 });
    hitMarksOn(fig, e, 0);
    const skin = map.read(0, p), cloth = map.read(1, p);
    assert.ok(skin.stain > 0.05 && cloth.stain > 0.05);
    assert.ok(skin.col[2] > skin.col[0] * 2 && cloth.col[2] > cloth.col[0] * 2, `blue: ${skin.col.map((x) => x.toFixed(2))}`);
    // (the map's colour is what his material's trace uniform is made of: sim/traceMap.js C → operator/skinShader.js uTr)
    const r = e.hitMarks[0].r, st = e.bw.stain;
    if (r >= 0) assert.ok(st[r * 4 + 2] > st[r * 4], 'the region\'s tint further off blue too');
  } finally {
    resetHitMarks();
    WOUND_TUNE.open = false;
  }
});

test('kept in this browser and read back; the file written with them; ↺ the file\'s values', async () => {
  const storage = memStorage();
  try {
    setWound('stab.width', 6, { storage });
    setBloodColour('#600000', { storage });
    const kept = JSON.parse(storage.getItem(HIT_MARKS.tune.store));
    assert.deepEqual(Object.keys(kept).sort(), ['paint.col', 'stab.width']);
    // a new page: the file's values, then the browser's edits put in place
    resetHitMarks();
    assert.ok(near(hitMarkValue('stab.width'), FILE.types.stab.width));
    assert.deepEqual(loadHitMarkEdits(storage).sort(), ['paint.col', 'stab.width']);
    assert.ok(near(hitMarkValue('stab.width'), 0.006));
    // no dev server (WP-SAVEUNIFORM): said so (run npm run dev), kept in this browser, nothing downloaded
    let saved = null;
    const r = await saveWoundsFile({ storage, saveRules: () => saveWoundsToProject({ storage, fetch: fakeFetch(404, {}) }), save: async (t, name) => ((saved = { t, name }), 'saved') });
    assert.equal(r, 'kept');
    assert.equal(saved, null, 'no automatic download');
    assert.match(WOUND_TUNE.status, /Kept in this browser, not in the project: .*npm run dev/);
    assert.ok(storage.getItem(HIT_MARKS.tune.store), 'still kept in this browser');
    // ⇩ Export: the whole file handed over, with them, every other number as it was
    assert.equal(await exportWoundsFile({ save: async (t, name) => ((saved = { t, name }), 'saved') }), 'exported');
    assert.equal(saved.name, 'hitMarks.json');
    assert.match(WOUND_TUNE.status, /hitMarks\.json handed over: put it in src\/files\/rules\//);
    const J = JSON.parse(saved.t);
    assert.equal(J.types.stab.width, 0.006);
    assert.deepEqual(J.paint.col, [0.3765, 0, 0]);
    assert.deepEqual({ ...J, types: { ...J.types, stab: { ...J.types.stab, width: FILE.types.stab.width } }, paint: { ...J.paint, col: FILE.paint.col } }, FILE, 'the rest as the file has it');
    // ↺: the file's values, the browser's copy dropped
    resetWounds({ storage });
    assert.ok(near(hitMarkValue('stab.width'), FILE.types.stab.width));
    assert.deepEqual(bloodColour(), FILE.paint.col);
    assert.equal(storage.getItem(HIT_MARKS.tune.store), null);
    assert.deepEqual(hitMarkEdits(), {});
    assert.deepEqual(JSON.parse(hitMarksFileText()), FILE, 'the file text unchanged with no edits');
    // a weapon's size not in the file (the rifle's 1) set and reset: gone from the table again
    setHitMarkValue('size.rifle', 1.3);
    resetHitMarks();
    assert.equal('rifle' in HIT_MARKS.size, false);
    assert.equal(saveHitMarkEdits(storage), true);
  } finally {
    resetHitMarks();
  }
});

test('the assistant\'s tuneHitMarks: reads a weapon\'s numbers, sets them (a weapon\'s path its type\'s), the colour; kept; the next mark takes them', async () => {
  const storage = memStorage();
  const api = { o: { storage } };
  try {
    assert.ok(TOOLS.some((t) => t.name === 'tuneHitMarks') && TOOL_GROUPS.tuning.tools.includes('tuneHitMarks'));
    assert.equal(WOUND_TOOLS[0].kind, 'view');
    for (const q of ['make the rifle’s bullet hole bigger', 'a darker blood colour on the wounds', 'what size is a fist’s bruise?']) assert.ok(pickToolGroups(q).includes('tuning'), q);
    const r0 = await woundMethods.tuneHitMarks.call(api, { weapon: 'knife' });
    assert.equal(r0.mark, 'stab');
    assert.equal(r0.values['stab.width'], FILE.types.stab.width);
    assert.equal(r0.values['size.knife'], FILE.size.knife);
    assert.equal(r0.values['paint.col'], '#7a0508');
    assert.equal(r0.set, undefined, 'a read sets nothing');
    const r = await woundMethods.tuneHitMarks.call(api, { weapon: 'bullet', values: { 'rifle.width': 0.006, 'puncture.hole': 0.01 }, colour: '#00a000' });
    assert.deepEqual(r.set, ['rifle.width', 'puncture.hole', 'paint.col']);
    assert.equal(r.kept, true);
    assert.equal(r.values['puncture.width'], 0.006, 'the rifle\'s width is the puncture\'s');
    assert.equal(r.blood, '#00a000');
    assert.deepEqual(Object.keys(JSON.parse(storage.getItem(HIT_MARKS.tune.store))).sort(), ['paint.col', 'puncture.hole', 'puncture.width']);
    const m = addMark({}, { p: [0, 1.3, 0.15], kind: 'mg', dmg: 1 });
    assert.ok(near(m.hole.w, 0.01 * HIT_MARKS.size.mg) && near(m.w, 0.006 * Math.sqrt(HIT_MARKS.size.mg)));
    await assert.rejects(() => woundMethods.tuneHitMarks.call(api, { values: { 'puncture.healS': 1 } }), /No wound number/);
    await assert.rejects(() => woundMethods.tuneHitMarks.call(api, { weapon: 'banana' }), /weapon: one of/);
    const back = await woundMethods.tuneHitMarks.call(api, { reset: true });
    assert.deepEqual(back.edited, []);
    assert.equal(back.values['puncture.hole'], FILE.types.puncture.hole);
    assert.equal(storage.getItem(HIT_MARKS.tune.store), null);
  } finally {
    resetHitMarks();
  }
});

/* ------------------------------------------------------------------ WP-WOUNDSAVE: into the project's file */

test('💾 Save to the project: the numbers as set written into hitMarks.json through the dev server, the browser\'s edits marked written', async () => {
  installFakeDom();
  const storage = memStorage();
  try {
    WOUND_TUNE.open = true;
    const B = woundTuneBlock({ force: 'bullet', storage });
    const btn = find(B, 'data-id', 'wbWoundsSave');
    assert.equal(btn.textContent, '💾 Save to the project');
    assert.doesNotMatch(btn.textContent, /⤓/);
    assert.match(btn.attrs.title, /src\/files\/rules\/hitMarks\.json/);
    const exp = find(B, 'data-id', 'wbWoundsExport');
    assert.equal(exp.textContent, '⇩ Export', '⇩ Export always there');
    setWound('stab.width', 6, { storage });
    setBloodColour('#600000', { storage });
    const posts = [];
    const fetch = fakeFetch(200, { written: ['src/files/rules/hitMarks.json'], file: 'hitMarks.json', keys: ['types', 'size', 'paint'] }, posts);
    let downloads = 0;
    const r = await saveWoundsFile({ storage, saveRules: () => saveWoundsToProject({ storage, fetch }), save: async () => (downloads++, 'saved') });
    assert.equal(r, 'saved');
    assert.equal(downloads, 0, 'no download when the dev server saves');
    const [url, body] = posts.at(-1);
    assert.equal(url, '/__dev/rules');
    assert.equal(body.file, 'hitMarks.json');
    assert.deepEqual(Object.keys(body.parts), ['types', 'size', 'paint']);
    assert.equal(body.parts.types.stab.width, 0.006);
    assert.deepEqual(body.parts.paint.col, [0.3765, 0, 0]);
    assert.match(WOUND_TUNE.status, /Saved to the project: src\/files\/rules\/hitMarks\.json \(2 numbers changed\)/);
    // marked written: the file's values are these now, nothing more kept in this browser, ↺ stays on them
    assert.deepEqual(hitMarkEdits(), {});
    assert.equal(storage.getItem(HIT_MARKS.tune.store), null);
    assert.equal(woundRows('knife').find((x) => x.path === 'stab.width').edited, false);
    resetWounds({ storage });
    assert.ok(near(hitMarkValue('stab.width'), 0.006), '↺: the values saved');
  } finally {
    fileAgain();
    WOUND_TUNE.open = false;
  }
});

test('the dev server refusing the save, or none: said so, kept in this browser, no download in its place', async () => {
  const storage = memStorage();
  try {
    setWound('cut.len', 90, { storage });
    let downloads = 0;
    const r = await saveWoundsFile({ storage, saveRules: () => saveWoundsToProject({ storage, fetch: fakeFetch(400, { error: 'types.cut.len: a number' }) }), save: async () => (downloads++, 'saved') });
    assert.equal(r, 'failed');
    assert.equal(downloads, 0);
    assert.match(WOUND_TUNE.status, /Not saved: .*types\.cut\.len/);
    assert.deepEqual(Object.keys(hitMarkEdits()), ['cut.len'], 'still an edit');
    assert.ok(storage.getItem(HIT_MARKS.tune.store));
    // a server that answers with its page (no /__dev/rules there): as no dev server, kept here (WP-SAVEUNIFORM: no download)
    const r2 = await saveWoundsFile({ storage, saveRules: () => saveWoundsToProject({ storage, fetch: async () => ({ ok: true, status: 200, json: async () => { throw new Error('not JSON'); } }) }), save: async () => (downloads++, 'saved') });
    assert.equal(r2, 'kept');
    assert.equal(downloads, 0);
    assert.match(WOUND_TUNE.status, /npm run dev/);
  } finally {
    resetHitMarks();
  }
});

test('the dev server writes hitMarks.json\'s types, size and paint only, in the file\'s own layout', async () => {
  assert.deepEqual(Object.keys(WRITABLE['hitMarks.json']), ['types', 'size', 'paint']);
  const root = fs.mkdtempSync(join(tmpdir(), 'woundsave-'));
  try {
    fs.mkdirSync(join(root, 'src', 'files', 'rules'), { recursive: true });
    const p = join(root, 'src', 'files', 'rules', 'hitMarks.json');
    fs.writeFileSync(p, FILE_TEXT);
    // nothing changed: the file as it was, byte for byte
    await writeRules(root, { file: 'hitMarks.json', parts: hitMarksToSave() });
    assert.equal(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'), FILE_TEXT.replace(/\r\n/g, '\n'));
    // changed: only those lines differ (a weapon's size not in the file added on a line of its own)
    const parts = hitMarksToSave();
    parts.types.cut.len = 0.08;
    parts.size.dagger = 1.2;
    parts.paint.col = [0.5, 0, 0];
    const res = await writeRules(root, { file: 'hitMarks.json', parts });
    assert.deepEqual(res.written, ['src/files/rules/hitMarks.json']);
    assert.deepEqual(res.keys, ['types', 'size', 'paint']);
    const text = fs.readFileSync(p, 'utf8');
    assert.ok(text.includes('\r\n'), 'CRLF on disk');
    const J = JSON.parse(text);
    assert.equal(J.types.cut.len, 0.08);
    assert.equal(J.size.dagger, 1.2);
    assert.deepEqual(J.paint.col, [0.5, 0, 0]);
    assert.deepEqual({ ...J, types: FILE.types, size: FILE.size, paint: FILE.paint }, FILE, 'the rest as it was');
    const was = FILE_TEXT.replace(/\r\n/g, '\n').split('\n'), now = text.replace(/\r\n/g, '\n').split('\n');
    assert.equal(now.length, was.length + 1, 'one line more: the dagger\'s size');
    assert.ok(now.includes('    "mace": 1.25, "warHammer": 1.15, "goedendag": 1.3, "fist": 0.8, "hail": 0.4,'), 'the sizes\' lines kept as they were');
    assert.ok(now.includes('    "dagger": 1.2'));
    // only these keys, each checked
    await assert.rejects(writeRules(root, { file: 'hitMarks.json', key: 'weapons', value: {} }), /key/);
    await assert.rejects(writeRules(root, { file: 'hitMarks.json', key: 'size', value: { rifle: -1 } }), /size\.rifle/);
    await assert.rejects(writeRules(root, { file: 'hitMarks.json', key: 'paint', value: { col: [2, 0, 0] } }), /paint\.col/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the assistant\'s tuneHitMarks save: true writes the project\'s file the same way; no dev server: kept, said so', async () => {
  const storage = memStorage();
  const api = { o: { storage } };
  const was = globalThis.fetch;
  const posts = [];
  try {
    assert.equal(WOUND_TOOLS[0].input.properties.save.type, 'boolean');
    globalThis.fetch = fakeFetch(200, { written: ['src/files/rules/hitMarks.json'], file: 'hitMarks.json', keys: ['types', 'size', 'paint'] }, posts);
    const r = await woundMethods.tuneHitMarks.call(api, { weapon: 'fist', values: { 'bruise.radius': 0.05 }, save: true });
    assert.deepEqual(r.saved, ['src/files/rules/hitMarks.json']);
    assert.equal(posts.at(-1)[1].parts.types.bruise.radius, 0.05);
    assert.deepEqual(r.edited, [], 'marked written');
    fileAgain();
    globalThis.fetch = async () => {
      throw new Error('connection refused');
    };
    const r2 = await woundMethods.tuneHitMarks.call(api, { weapon: 'fist', values: { 'bruise.radius': 0.05 }, save: true });
    assert.equal(r2.kept, 'this browser');
    assert.match(r2.notSaved, /npm run dev/);
    assert.deepEqual(r2.edited, ['bruise.radius']);
  } finally {
    globalThis.fetch = was;
    fileAgain();
  }
});
