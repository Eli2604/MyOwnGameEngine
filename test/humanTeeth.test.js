// WP-HUMANTEETH (round 316, FEAT-376; the user, 2026-12-30): "Extend the human.html to have a teeth group where you can arrange
// and define teeth". The Rig's 😀 Face tab's 🦷 Teeth group built by one function (rig/teethGroup.js teethControls) for both the
// Rig and human.html's 🦷 teeth tab; every one of the 32 teeth missing through the face (the molars: face.missingBack), folded on
// the ICT head's mesh and the close-up teeth (the far painted strip keeps its 20); a click on a tooth on human.html picks it there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { BACK_SLOTS, normalizeFace, missingSlots, withToothMissing, backMissing, faceUniforms } from '../src/sim/faceSculpt.js';
import { STRIP_SLOTS } from '../src/people/body/teethSet.js';
import { toothMoves, ictSlot, applyToothMoves, toothFrame, movesKey, TEETH_PRESETS } from '../src/sim/teethVary.js';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, ictFaceKey } from '../src/operator/ictHead.js';
import { teethUniforms } from '../src/operator/faceTeeth.js';

installFakeDom();
const { teethControls, withTeethOf, TEETH_FACE_KEYS, toothLabel } = await import('../src/rig/teethGroup.js');
const { faceTab } = await import('../src/rig/facePanel.js');

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const DIR = new URL('public/library/objects/anatomy/heads/ict-face/', ROOT);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const extent = (H, T) => {
  let y0 = Infinity, y1 = -Infinity;
  for (let i = T.s; i < T.s + T.c; i++) (y0 = Math.min(y0, H[i * 3 + 1])), (y1 = Math.max(y1, H[i * 3 + 1]));
  return y1 - y0;
};

test('every tooth can be missing through the face: the strip\'s 20 in missing, the 12 molars behind them in missingBack', () => {
  assert.equal(BACK_SLOTS.length, 12);
  assert.deepEqual([...BACK_SLOTS, ...STRIP_SLOTS].sort((a, b) => a - b), Array.from({ length: 32 }, (_, i) => i), 'the 32 between them');
  assert.deepEqual(BACK_SLOTS, [0, 1, 2, 13, 14, 15, 16, 17, 18, 29, 30, 31]);
  // (normalised: only back slots, sorted; [] kept with a set)
  assert.deepEqual(normalizeFace({ missingBack: [30, 1, 1, 7, 40, 'x'] }), { missingBack: [1, 30] });
  assert.equal(normalizeFace({ missingBack: [] }), null);
  assert.deepEqual(normalizeFace({ teeth: 'anatomy/teeth/old', missingBack: [] }), { teeth: 'anatomy/teeth/old', missingBack: [] });
  // (a molar and a premolar out; put back)
  let f = withToothMissing(null, 1, true);
  assert.deepEqual(f.missingBack, [1]);
  f = withToothMissing(f, STRIP_SLOTS[0], true);
  assert.deepEqual(f.missing, [0], 'the strip\'s first: a premolar');
  assert.deepEqual([...missingSlots(f)].sort((a, b) => a - b), [1, 3]);
  assert.deepEqual(withToothMissing(f, 1, false).missingBack, []);
  // (his set's molars shown until one is toggled: the old man's 0, 1, 15, 16, 31)
  const old = { teeth: 'anatomy/teeth/old' };
  assert.deepEqual(backMissing(old), [0, 1, 15, 16, 31]);
  assert.deepEqual(withToothMissing(old, 1, false).missingBack, [0, 15, 16, 31]);
  // (the far strip's uniforms: only the 20, the mask's bits as before; a molar not in them)
  const U = faceUniforms({ missingBack: [1, 30], missing: [0] });
  assert.equal(U[28], 1, 'the strip\'s mask: tooth 0 only');
  // (the presets clear the molars too)
  for (const P of Object.values(TEETH_PRESETS)) assert.ok('missingBack' in P.face, P.label);
});

test('a molar marked missing is folded into its root on the ICT head; its neighbours untouched; the rest head\'s key by it', () => {
  const H0 = ictShape(D, ictCoeffs(D, null)), H = H0.slice();
  const M = toothMoves({ missingBack: [1, 30] });
  assert.ok(M[1].gone && M[30].gone && !M[0].gone && !M[2].gone && !M[29].gone && !M[31].gone);
  applyToothMoves(D, H, M);
  for (const s of [1, 30]) {
    const t = ictSlot(s);
    assert.ok(extent(H, D.teeth[t]) < 1e-7 && toothFrame(D, H, t).gone, `slot ${s} folded`);
  }
  for (const s of [0, 2, 29, 31]) {
    const q = D.teeth[ictSlot(s)];
    for (let i = q.s; i < q.s + q.c; i++) assert.equal(H[i * 3 + 1], H0[i * 3 + 1], `slot ${s}: where it was`);
  }
  assert.notEqual(movesKey(M), '');
  assert.notEqual(ictFaceKey({ missingBack: [1] }), ictFaceKey({ missingBack: [2] }));
  // (his set's missing molar put back by the face; another of the set's kept)
  const OLD = { teeth: 'anatomy/teeth/old' };
  const set = { slots: Array.from({ length: 32 }, (_, i) => ({ i, state: [0, 1, 15, 16, 31].includes(i) ? 'missing' : 'present' })) };
  assert.ok(toothMoves(OLD, {}, set)[1].gone);
  const back = toothMoves(withToothMissing(OLD, 1, false), {}, set);
  assert.ok(!back[1].gone && back[0].gone, 'put back; the others still out');
  // (the close-up teeth: folded too, their TP width 0; the set's put back)
  const T = teethUniforms(null, { missingBack: [1] });
  assert.equal(T.TP[1 * 4 + 1], 0, 'slot 1 folded on the close-up teeth');
  assert.ok(T.TP[0 * 4 + 1] > 0 && T.TP[2 * 4 + 1] > 0);
});

test('one builder for the 🦷 Teeth group: the Rig\'s Face tab and human.html both call teethControls', () => {
  let face = null, saved = 0, drawn = 0;
  const tooth = { i: 7 };
  const env = { face: () => face, set: (f, done) => ((face = normalizeFace(f)), done && saved++), tooth, draw: () => drawn++ };
  const box = teethControls(env);
  assert.equal(box.dataset.id, 'teethControls');
  for (const id of ['faceTeethSet', 'faceTongueSet', 'faceBraces', 'faceToothPick', 'toothMissing', 'toothReset', 'face-teethShade', 'face-teethGap', 'face-teethCrooked', 'teethPreset-straight'])
    assert.ok(box.querySelector(`[data-id="${id}"]`), id);
  // (two rows of 16: the strip's 20 by their strip index, the 12 molars by their slot)
  assert.equal(box.querySelectorAll('button').filter((b) => /^tooth(Back)?-\d+$/.test(b.dataset.id ?? '')).length, 32);
  box.querySelector('[data-id="toothBack-31"]').click();
  assert.deepEqual(face.missingBack, [31], 'a molar out');
  box.querySelector('[data-id="tooth-4"]').click();
  assert.deepEqual(face.missing, [4], 'a front tooth out');
  // (the tooth picked: its own moves; missing from the list's tooth too, a molar)
  const pick = box.querySelector('[data-id="faceToothPick"]');
  pick.value = '0';
  pick.dispatch('change');
  assert.equal(tooth.i, 0);
  assert.equal(drawn, 1);
  teethControls(env).querySelector('[data-id="toothMissing"]').click();
  assert.deepEqual(face.missingBack, [0, 31]);
  const turn = teethControls(env).querySelector('[data-id="tooth-turn"]').querySelector('input');
  turn.value = 0.5;
  turn.dispatch('input');
  turn.dispatch('change');
  assert.deepEqual(face.teethEach, { 0: { turn: 0.5 } });
  assert.equal(toothLabel(17), 'Lower 2 of 16 (his right first)');
  // (the Rig's Face tab: its teeth group is the builder's)
  const ft = faceTab({ stored: () => ({ missingBack: [2] }), save: () => {}, live: () => {} });
  const host = document.createElement('div');
  ft.pickTooth(2);
  ft.draw(host);
  const g = host.querySelector('[data-id="faceGroup-teeth"]');
  assert.ok(g.querySelector('[data-id="teethControls"]'), 'the shared builder in the Face tab');
  assert.equal(g.querySelectorAll('[data-id="faceToothPick"]').length, 1, 'once');
  assert.equal(g.querySelectorAll('[data-id="face-teethShade"]').length, 1, 'the sliders once');
  assert.equal(g.querySelector('[data-id="toothMissing"]').textContent, '▮ Put it back', 'his molar 2 shown missing');
  const src = read('src/rig/facePanel.js');
  assert.match(src, /import \{ teethControls \} from '\.\/teethGroup\.js'/);
  assert.ok(!/TEETH_PRESETS|faceToothPick|faceTeethSet/.test(src), 'no copy of the group left in facePanel.js');
  // (human.html: another figure given the same teeth, his other looks kept)
  assert.deepEqual(withTeethOf({ iris: '#000000', missing: [3], braces: 'gold' }, { missing: [1], missingBack: [30] }), { iris: '#000000', missing: [1], missingBack: [30] });
  for (const k of ['teeth', 'missing', 'missingBack', 'teethEach', 'braces', 'teethShade', 'teethCrooked']) assert.ok(TEETH_FACE_KEYS.includes(k), k);
});

test('human.html: the 🦷 teeth tab with the shared builder, on every figure, kept in the agent bound; a tooth click picks it', () => {
  const html = read('human.html');
  assert.match(html, /import \{ teethControls, withTeethOf \} from '\.\/src\/rig\/teethGroup\.js'/);
  // (FEAT-435: + the 🩹 bandages tab; WP-HUMANLABUX: the tabs by Focus on in rules humanLabUx.json pane, + 👁 eyes and 🧔 beard)
  assert.match(html, /const tabs = paneTabs\(focusPart[,)]/);
  assert.deepEqual(JSON.parse(read('src/files/rules/humanLabUx.json')).pane.head, ['emotions', 'eyes', 'beard', 'jewelry', 'scars', 'teeth', 'bandages', 'controls', 'actions']);
  assert.match(html, /\} else if \(rpActive === 'teeth'\) \{\s*drawTeethTab\(rpBody\);/);
  assert.match(html, /teethControls\(\{ face: \(\) => fig\.looks\?\.face \?\? null, set: teethTabSet, tooth: T\.tooth, draw: \(\) => drawRightPane\(\) \}\)/);
  // (shown on every figure, his other looks kept; saved as the strand and emotion edits are)
  const set = html.slice(html.indexOf('const teethTabSet'), html.indexOf('function drawTeethTab'));
  assert.match(set, /lab\.figs\.forEach/);
  assert.match(set, /withTeethOf\(f\.looks\?\.face, face\)/);
  assert.match(set, /f\.applyFace\(\)/);
  assert.match(set, /if \(done\) lab\.strands\.touch\(\)/);
  // (a click on a tooth: the tab opened on it)
  assert.match(html, /if \(best\) lab\.teethTab\?\.pick\(best\.slot\)/);
  assert.match(html, /lab\.teethTab = \{/);
  assert.match(html, /🦷 teeth tab {3}\(WP-HUMANTEETH\)/, 'documented in the page\'s query notes');
});
