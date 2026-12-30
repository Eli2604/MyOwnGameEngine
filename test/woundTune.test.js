// WP-WOUNDTUNE (FEAT-273; the user's answer 531, 2026-12-30: "can we adjust in the editor and via agent?"): the hit
// marks' numbers (src/files/rules/hitMarks.json) set live in the Rig's Test physics › 💥 Hit › ▸ Wounds
// (rig/woundTune.js) and by the assistant's tuneHitMarks (editor/assistantWounds.js): the next mark takes them, the
// marks shown take their new sizes, the blood is painted in the colour set; kept in this browser, read back, the
// file written with them, ↺ the file's values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import {
  HIT_MARKS, addMark, holeSlots, hitMarkValue, setHitMarkValue, hitMarkEdits, resetHitMarks, loadHitMarkEdits, saveHitMarkEdits,
  hitMarksFileText, bloodColour, hitMarkPaths,
} from '../src/sim/hitMarks.js';
import { TraceMap, TR_REGIONS } from '../src/sim/traceMap.js';
import { hitMarksOn } from '../src/operator/hitMarksFig.js';
import { WOUND_TUNE, woundTuneBlock, woundRows, woundSummary, setWound, setBloodColour, resetWounds, saveWoundsFile } from '../src/rig/woundTune.js';
import { woundMethods, WOUND_TOOLS } from '../src/editor/assistantWounds.js';
import { TOOLS, TOOL_GROUPS, pickToolGroups } from '../src/editor/assistantTools.js';

const FILE = JSON.parse(fs.readFileSync(new URL('../src/files/rules/hitMarks.json', import.meta.url), 'utf8'));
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
    // ⤓ hitMarks.json: the whole file with them, every other number as it was
    let saved = null;
    const text = await saveWoundsFile({ save: async (t, name) => ((saved = { t, name }), 'saved') });
    assert.equal(saved.name, 'hitMarks.json');
    const J = JSON.parse(text);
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
