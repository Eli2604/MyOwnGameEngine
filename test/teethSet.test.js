// PLAN FEAT-233 T1: teeth sets as library objects of data only (people/body/teethSet.js): their from chains, validation,
// the state texture T2 reads, today's painted strip driven by them, a face naming one (sim/faceSculpt.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  TEETH_SET_IDS, TEETH_STATES, TEETH_CLASSES, STRIP_SLOTS, HUMAN_ROW, BASE_TEETH, teethSetId, validateTeethSet, resolveTeethSet,
  teethSet, teethSetReady, loadTeethSet, packTeethState, stripOfSet, shadeOf,
} from '../src/people/body/teethSet.js';
import { normalizeFace, applyFacePreset, faceUniforms, faceTeeth, isBaseFace, FACE_PRESETS } from '../src/sim/faceSculpt.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { GARMENT_FRAG } from '../src/operator/garment.js';

const DIR = new URL('../public/library/objects/anatomy/teeth/', import.meta.url);
const entry = (n) => JSON.parse(readFileSync(new URL(`${n}/entry.json`, DIR), 'utf8'));
/** A getter over entries given here (the chain tests). */
const over = (list) => (id) => list.find((e) => e.id === id) ?? null;
const base = entry('human-adult');

test('the sets shipped: each a library entry of data only, listed, valid, no slot repeating its from’s', () => {
  const dirs = readdirSync(DIR).sort();
  assert.deepEqual(dirs, TEETH_SET_IDS.map((x) => x.split('/').pop()).sort(), 'TEETH_SET_IDS the folders');
  const index = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  for (const id of TEETH_SET_IDS) {
    const E = entry(id.split('/').pop());
    assert.equal(E.id, id);
    assert.equal(E.main, null, `${id}: data only`);
    assert.deepEqual(E.files, []);
    assert.deepEqual(validateTeethSet(E), [], id);
    const S = resolveTeethSet(id);
    assert.deepEqual(S.errors, [], id);
    assert.ok(S.found && S.slots.length === 32);
    assert.ok(index.items.some((it) => it.id === id), `${id} in the index`);
    if (id !== BASE_TEETH) assert.equal(E.teethSet.from, BASE_TEETH, `${id} extends the base`);
  }
  assert.equal(base.teethSet.slots.length, 32, 'the base lists every slot');
});

test('teethSetId: short names, the full id; nothing else', () => {
  assert.equal(teethSetId('pirate'), 'anatomy/teeth/pirate');
  assert.equal(teethSetId('anatomy/teeth/ogre'), 'anatomy/teeth/ogre');
  assert.equal(teethSetId(' Vampire '), 'anatomy/teeth/vampire');
  for (const x of [null, 3, '', 'props/barrel', 'anatomy/teeth/../x', 'a b']) assert.equal(teethSetId(x), null, String(x));
});

test('resolved: the base’s classes by the human row, a variant’s slots over it, a fang or tusk its class and length', () => {
  const H = resolveTeethSet(BASE_TEETH);
  assert.deepEqual(H.slots.map((s) => s.class), [...HUMAN_ROW, ...HUMAN_ROW]);
  assert.ok(H.slots.every((s) => s.state === 'present' && s.size === 1 && s.len === 1 && s.colour === null && s.filling === null && s.chip === 0));
  assert.deepEqual(H.slots.map((s) => s.row), [...Array(16).fill('upper'), ...Array(16).fill('lower')]);
  const P = resolveTeethSet('anatomy/teeth/pirate');
  assert.deepEqual(P.chain, ['anatomy/teeth/pirate', BASE_TEETH]);
  assert.equal(P.slots[10].state, 'gold');
  assert.equal(P.slots[14].filling, 'gold');
  assert.equal(P.slots[2].filling, 'amalgam');
  assert.equal(P.slots[22].colour, '#a08850');
  assert.equal(P.slots[7].chip, 0.35);
  assert.equal(P.slots[0].state, 'present', 'the rest the base’s');
  assert.equal(P.gum.recede, 0.3);
  assert.deepEqual(P.arch, H.arch, 'the arch the base’s');
  const V = resolveTeethSet('anatomy/teeth/vampire');
  assert.equal(V.slots[5].class, 'fang');
  assert.equal(V.slots[5].len, 1.8);
  assert.equal(V.slots[21].class, 'canine', 'a longer canine is still one');
  const O = resolveTeethSet('anatomy/teeth/ogre');
  assert.equal(O.base, 'ogre');
  assert.deepEqual([O.slots[21].class, O.slots[21].row, O.slots[21].len], ['tusk', 'lower', 3]);
  assert.ok(O.arch.bite < 0, 'an underbite');
  // a chain of three: a set from a variant; an unknown from; a loop
  const sea = { id: 'anatomy/teeth/sea-dog', teethSet: { v: 1, from: 'anatomy/teeth/pirate', slots: [{ i: 10, state: 'present' }, { i: 9, state: 'gold' }] } };
  const S = resolveTeethSet(sea.id, over([sea, entry('pirate'), base]));
  assert.deepEqual(S.errors, []);
  assert.deepEqual(S.chain.length, 3);
  assert.equal(S.slots[10].state, 'present');
  assert.equal(S.slots[9].state, 'gold');
  assert.equal(S.slots[5].state, 'missing', 'the pirate’s, through the chain');
  const lost = { id: 'anatomy/teeth/lost', teethSet: { v: 1, from: 'anatomy/teeth/nowhere', slots: [] } };
  assert.match(resolveTeethSet(lost.id, over([lost])).errors.join(), /nowhere: not found/);
  const a = { id: 'anatomy/teeth/a', teethSet: { v: 1, from: 'anatomy/teeth/b', slots: [] } }, b = { id: 'anatomy/teeth/b', teethSet: { v: 1, from: 'anatomy/teeth/a', slots: [] } };
  assert.match(resolveTeethSet(a.id, over([a, b])).errors.join(), /loops/);
  assert.equal(resolveTeethSet('anatomy/teeth/none', over([])).found, false);
});

test('validation: the fields, the slots, the duplicates', () => {
  assert.deepEqual(validateTeethSet({}), ['no teethSet']);
  const bad = validateTeethSet({ teethSet: { v: 2, from: 'barrel', shade: 'white', wear: 2, slots: [{ i: 40 }, { i: 3, row: 'lower', class: 'claw', state: 'lost', filling: 'tin', colour: 'red', size: 9, junk: 1 }, { i: 3 }] } });
  for (const w of ['v 2', 'from barrel', 'shade white', 'wear 2', 'slot i 40', 'its row is upper', 'no class claw', 'no state lost', 'no filling tin', 'colour red', 'size 9', 'no field junk', 'slot 3 twice']) assert.ok(bad.some((e) => e.includes(w)), `${w}: ${bad.join(' | ')}`);
  assert.ok(validateTeethSet({ teethSet: { v: 1, base: 'human', slots: [{ i: 0 }] } }).some((e) => /all 32/.test(e)), 'a base lists all 32');
  assert.ok(validateTeethSet({ teethSet: { v: 1, slots: [] } }).some((e) => /names its base/.test(e)));
  // a variant's slot that changes nothing: an error (no duplicated data)
  const dup = { id: 'anatomy/teeth/dup', teethSet: { v: 1, from: BASE_TEETH, slots: [{ i: 4, state: 'present', class: 'premolar' }, { i: 5, state: 'missing' }] } };
  const D = resolveTeethSet(dup.id, over([dup, base]));
  assert.deepEqual(D.errors, ["anatomy/teeth/dup: slot 4 repeats its from's"]);
  for (const s of TEETH_STATES) assert.equal(typeof s, 'string');
  assert.ok(TEETH_CLASSES.includes('tusk') && TEETH_CLASSES.includes('peg'));
});

test('the state texture: a texel a slot, state and class, colour, wear, filling and chip', () => {
  const P = resolveTeethSet('anatomy/teeth/pirate');
  const T = packTeethState(P);
  assert.equal(T.length, 128);
  const tex = (i) => Array.from(T.slice(i * 4, i * 4 + 4));
  const st = (i) => [TEETH_STATES[T[i * 4] % 8], TEETH_CLASSES[Math.floor(T[i * 4] / 8)]];
  assert.deepEqual(st(5), ['missing', 'canine']);
  assert.deepEqual(st(10), ['gold', 'canine']);
  assert.deepEqual(st(0), ['present', 'molar']);
  assert.equal(tex(10)[1], 0xd4a640, 'gold’s colour');
  assert.equal(tex(22)[1], 0xa08850, 'its own stain');
  assert.equal(tex(0)[1], 0xbda271, 'the set’s shade, exact in a float');
  assert.ok(Math.abs(tex(0)[2] - 0.5) < 1e-6, 'wear');
  assert.equal(Math.floor(tex(14)[3]), 2, 'a gold filling');
  assert.equal(Math.floor(tex(2)[3]), 1, 'amalgam');
  assert.ok(Math.abs(tex(7)[3] - 0.35 * 0.99) < 1e-6, 'a chip, no filling');
  const O = packTeethState(resolveTeethSet('anatomy/teeth/ogre'));
  assert.equal(TEETH_CLASSES[Math.floor(O[21 * 4] / 8)], 'tusk');
});

test('today’s painted strip from a set: its 20 teeth the front ten a row; missing and stumps dark, gold gold; shade, size, gap', () => {
  assert.equal(STRIP_SLOTS.length, 20);
  assert.deepEqual(STRIP_SLOTS.slice(0, 10).map((i) => HUMAN_ROW[i]), ['premolar', 'premolar', 'canine', 'incisor', 'incisor', 'incisor', 'incisor', 'canine', 'premolar', 'premolar']);
  assert.deepEqual(STRIP_SLOTS.slice(10), STRIP_SLOTS.slice(0, 10).map((i) => i + 16));
  assert.deepEqual(stripOfSet(resolveTeethSet(BASE_TEETH)), { missing: [], gold: [], shade: 0, size: 0, gap: 0 });
  // the old presets' teeth, the same from their sets
  assert.deepEqual(stripOfSet(resolveTeethSet('anatomy/teeth/pirate')), { missing: [2, 5, 11, 16], gold: [7], shade: 0.87, size: 0, gap: 0.45 });
  assert.deepEqual(stripOfSet(resolveTeethSet('anatomy/teeth/old')), { missing: [3, 12], gold: [], shade: 0.6, size: 0, gap: 0.3 });
  const stump = { id: 'anatomy/teeth/s', teethSet: { v: 1, from: BASE_TEETH, slots: [{ i: 3, state: 'stump' }, { i: 31, state: 'missing' }, { i: 19, size: 2 }] } };
  const st = stripOfSet(resolveTeethSet(stump.id, over([stump, base])));
  assert.deepEqual(st.missing, [0], 'a stump dark; a molar not on the strip');
  assert.ok(st.size > 0, 'a bigger tooth');
  // (FEAT-349: 0 the natural off-white, src/files/rules/headShape.json; the old white -1, bleached)
  assert.equal(shadeOf('#e6e0cc'), -1);
  assert.equal(shadeOf('#dbd1b8'), 0);
  assert.equal(shadeOf('#b89961'), 1);
  assert.equal(shadeOf('#ffffff'), -1, 'whiter than white: -1');
  // the shader: a gold tooth by its bit (uFX[12].w), metal; the missing ones dark over it
  const frag = GARMENT_FRAG.slice(GARMENT_FRAG.indexOf('else if(id==22)'));
  assert.ok(frag.includes('uFX[12].w') && frag.includes('sm=gd?'));
});

test('a face names a set: kept compact, the presets point at theirs, the sliders over it, the uniforms as the old sliders had them', () => {
  assert.deepEqual(normalizeFace({ teeth: 'pirate' }), { teeth: 'anatomy/teeth/pirate' });
  assert.equal(normalizeFace({ teeth: 'props/barrel' }), null, 'not a set');
  assert.deepEqual(normalizeFace({ teeth: 'pirate', missing: [] }), { teeth: 'anatomy/teeth/pirate', missing: [] }, 'every tooth there, over the set');
  assert.equal(normalizeFace({ missing: [] }), null);
  assert.equal(FACE_PRESETS.pirate.face.teeth, 'anatomy/teeth/pirate');
  assert.equal(FACE_PRESETS.aged.face.teeth, 'anatomy/teeth/old');
  for (const k of ['pirate', 'aged']) for (const f of ['teethShade', 'teethGap', 'missing']) assert.equal(FACE_PRESETS[k].face[f], undefined, `${k}: no ${f} of its own`);
  // the preset's uniforms as its old sliders made them (and its gold tooth)
  const old = faceUniforms({ teethShade: 0.87, teethGap: 0.45, missing: [2, 5, 11, 16] });
  const now = faceUniforms(applyFacePreset(null, 'pirate'));
  for (const k of [25, 26, 27, 28]) assert.ok(Math.abs(old[k] - now[k]) < 1e-6, `slot ${k}: ${old[k]} ${now[k]}`);
  assert.equal(now[51], 1 << 7, 'his gold canine');
  // the sliders over the set
  assert.deepEqual(faceTeeth({ teeth: 'pirate', teethShade: 0.1, missing: [7] }), { shade: 0.1, size: 0, gap: 0.45, missing: [7], gold: [] });
  // the base set, or none: the base face
  assert.ok(isBaseFace(faceUniforms({ teeth: 'human-adult' })));
  assert.ok(isBaseFace(faceUniforms({ teeth: 'anatomy/teeth/nowhere' })), 'a set not found: the base');
  // an agent keeps it (saved and loaded)
  const A = normalizeAgent({ name: 'Salt', looks: { face: { teeth: 'pirate', jaw: 0.2 } } });
  assert.deepEqual(A.looks.face, { jaw: 0.2, teeth: 'anatomy/teeth/pirate' });
  assert.deepEqual(normalizeAgent(JSON.parse(JSON.stringify(A))).looks.face, A.looks.face);
});

test('read in node from the disk; loadTeethSet resolves; teethSet null for one not found', async () => {
  assert.ok(teethSetReady('pirate'));
  assert.equal((await loadTeethSet('vampire')).slots[10].state, 'fang');
  assert.equal(teethSet('anatomy/teeth/nowhere'), null);
  assert.equal(teethSet('ogre').base, 'ogre');
});
