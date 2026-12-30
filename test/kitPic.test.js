// WP-KITPIC (round 366): FEAT-436, the police's duty kit (a black polymer duty holster and the duty belt with its cuff case,
// radio and torch pouches, made by scripts/bakeWornGear.mjs from numbers, worn by the patrol officer and the riot police);
// FEAT-437, a person from a picture a woman or a man of an age read from the face (src/objects/pictureSubject.js
// readSexAge, a heuristic with its confidence; src/files/rules/pictureSubject.json sexAge), changeable in the import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { HOLSTERS, ACCESSORIES, KIT_OBJECTS, normalizeGear } from '../src/ai/agentKit.js';
import * as S from '../src/objects/pictureSubject.js';
import { normalizePhotoFace } from '../src/objects/photoFace.js';
import { ageOf, yearsOf } from '../src/sim/ageYears.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const json = (p) => JSON.parse(read(p));

test('FEAT-436: the duty holster and the duty belt are library objects, in kit.json', () => {
  const index = json('public/library/objects/index.json');
  for (const id of ['kit/tools/duty-holster', 'kit/tools/duty-belt']) {
    assert.ok(existsSync(new URL(`public/library/objects/${id}/entry.json`, ROOT)), `${id}: in the library`);
    assert.ok(existsSync(new URL(`public/library/objects/${id}/object.glb`, ROOT)), `${id}: its model`);
    assert.ok(index.items.some((x) => x.id === id), `${id}: in the index`);
  }
  assert.equal(HOLSTERS.duty.object, 'kit/tools/duty-holster');
  assert.equal(HOLSTERS.belt.object, 'kit/tools/holster', 'the pirate\'s leather holster stays');
  assert.deepEqual(normalizeGear({ holster: 'duty' }), { holster: 'duty' });
  assert.ok(ACCESSORIES.dutyBelt.kg > 0);
  assert.deepEqual(KIT_OBJECTS.acc.dutyBelt, { object: 'kit/tools/duty-belt', at: 'body' });
  // (the holster in the pistol's frame: its pieces, none fitted; the belt's every piece fitted on the hips)
  const H = json('public/library/objects/kit/tools/duty-holster/entry.json');
  const hp = (H.pieces ?? []).map((p) => p.name);
  for (const n of ['Shell', 'Trigger guard cover', 'Retention hood', 'Drop mount']) assert.ok(hp.includes(n), `the holster's ${n}`);
  assert.ok(hp.every((n) => !/@/.test(n)), 'in the pistol\'s frame, not fitted');
  const B = json('public/library/objects/kit/tools/duty-belt/entry.json');
  const bp = (B.pieces ?? []).map((p) => p.name);
  for (const n of ['Duty belt', 'Cuff case', 'Radio pouch', 'Radio', 'Torch pouch', 'Torch']) assert.ok(bp.some((x) => x.startsWith(`${n} @hips`)), `the belt's ${n}`);
  assert.ok(bp.every((n) => /@hips/.test(n)), 'every piece fitted on the hips');
});

test('FEAT-436: worn by the patrol officer (its holster) and the police and riot police outfits (the belt)', () => {
  const police = read('src/world/life/police.js');
  assert.match(police, /gear: \{ holster: 'duty' \}/, 'the officer\'s pistol in the duty holster');
  const P = json('public/library/objects/kit/outfits/police/entry.json').outfit;
  assert.deepEqual(P.gear.acc, ['dutyBelt'], 'the police outfit\'s duty belt, not the leather one');
  const R = json('public/library/objects/kit/outfits/riot-police/entry.json').outfit;
  assert.ok(R.gear.acc.includes('dutyBelt'), 'the riot police\'s duty belt');
  assert.equal(R.gear.shield, 'riot', 'their shield kept');
  const riot = json('public/examples/agents/riot-officer.agent.json').agents[0];
  assert.ok(riot.kit.gear.acc.includes('dutyBelt'), 'the library\'s riot officer');
});

test('FEAT-437: the mock picture reads a man, an adult, its confidence honest', () => {
  const M = S.mockPicture();
  const shaped = S.shapePerson(M.pose, M.px);
  const r = S.readSexAge(M.pose, M.px, shaped);
  assert.equal(r.sex, 'male', 'the average man\'s shoulders over his hips');
  assert.ok(r.sexConfidence > 0 && r.sexConfidence < S.SUBJECT_RULES.sexAge.sex.sure, 'one cue: not sure');
  assert.equal(r.child, false);
  assert.equal(r.ageYears, S.SUBJECT_RULES.sexAge.age.adult, 'no grey, no lines: the adult\'s years');
  assert.ok(r.ageRange[0] < r.ageYears && r.ageRange[1] > r.ageYears);
  assert.ok(r.ageConfidence >= 0 && r.ageConfidence <= 1);
  assert.equal(r.from, 'pose');
  // (the script's shape step carries it)
  const st = S.shapeStep(shaped, S.SUBJECT_RULES.person.height, S.SUBJECT_RULES, { read: r, chosen: { sex: r.sex, ageYears: r.ageYears } });
  assert.equal(st.numbers.sexAge.sex, 'male');
  assert.ok(st.checks.some((c) => c.name === 'a sex' && c.ok));
});

test('FEAT-437: the cues: a beard, long hair, the build, grey hair, a child\'s head', () => {
  const M = S.mockPicture();
  const shaped = S.shapePerson(M.pose, M.px);
  const m = shaped.numbers.measures;
  const as = (looks, measures = m) => ({ ...shaped, looks: { ...shaped.looks, ...looks }, numbers: { ...shaped.numbers, measures: { ...m, ...measures } } });
  // a beard: a man, sure
  const b = S.readSexAge(M.pose, M.px, as({ beard: 'full' }));
  assert.equal(b.sex, 'male');
  assert.equal(b.sexSure, 'sure');
  // long hair and narrow shoulders over wide hips: a woman
  const w = S.readSexAge(M.pose, M.px, as({ hair: 'long', beard: 'clean' }, { shoulders: m.hips * 1.45 }));
  assert.equal(w.sex, 'female');
  assert.ok(w.pMale < 0.3);
  // grey hair: older
  const g = S.readSexAge(M.pose, M.px, as({ hair: 'short', hairColour: '#cfcfcf' }));
  assert.ok(g.ageYears > S.SUBJECT_RULES.sexAge.age.adult + 15, `grey: ${g.ageYears}`);
  // a big head for his height: a child
  const c = S.readSexAge(M.pose, M.px, as({}, { head: m.head * 1.3 }));
  assert.equal(c.child, true);
  assert.ok(c.ageYears < 12 && c.ageYears > 2, `a child: ${c.ageYears}`);
  // no cue at all (no pose widths, no hair): the blank person's sex, confidence 0
  const none = S.readSexAge(M.pose, null, { looks: {}, numbers: { measures: { ...m, shoulders: 0 } } });
  assert.equal(none.sexConfidence, 0);
  assert.equal(none.sex, 'male');
});

test('FEAT-437: the face\'s points weigh in when the page found them', () => {
  const M = S.mockPicture();
  const shaped = S.shapePerson(M.pose, M.px);
  const I = S.SUBJECT_RULES.sexAge.sex.points;
  // a face: a narrow jaw, high brows, full lips (a woman's), on a 0..1 picture
  const lm = Array.from({ length: 478 }, () => [0.5, 0.5]);
  const put = (k, x, y) => (lm[I[k]] = [x, y]);
  put('cheekL', 0.6, 0.2); put('cheekR', 0.4, 0.2); put('jawL', 0.575, 0.26); put('jawR', 0.425, 0.26);
  put('top', 0.5, 0.1); put('chin', 0.5, 0.3); put('browL', 0.54, 0.15); put('browR', 0.46, 0.15); put('lidL', 0.54, 0.172); put('lidR', 0.46, 0.172);
  put('lipTop', 0.5, 0.25); put('lipBottom', 0.5, 0.264); put('mouthL', 0.52, 0.257); put('mouthR', 0.48, 0.257);
  const face = normalizePhotoFace({ lm });
  assert.equal(face.lm.length, 478);
  const r = S.readSexAge(M.pose, M.px, shaped, face);
  assert.equal(r.from, 'pose+face');
  for (const cue of ['the jaw over the cheeks', 'the brows over the lids', 'the lips\' fullness']) assert.ok(r.cues.some((c) => c.cue === cue && c.effect < 0), `${cue}: towards a woman`);
  assert.equal(r.sex, 'female');
  assert.equal(normalizePhotoFace({ lm: lm.slice(0, 100) }), null, 'too few points');
});

test('FEAT-437: the person made: a woman\'s body and head, his age in his looks; the choice marks the read one', () => {
  const M = S.mockPicture();
  const shaped = S.shapePerson(M.pose, M.px);
  const over = S.personOver(shaped, null, { sexAge: { sex: 'female', ageYears: 62 } });
  assert.equal(over.body.preset, 'woman');
  assert.equal(over.looks.face.fem, 1);
  assert.equal(over.looks.beard, 'clean');
  assert.equal(yearsOf(over.looks.age), 62);
  assert.ok(Math.abs(over.looks.age - ageOf(62)) < 1e-3);
  assert.match(over.notes, /a woman, 62 years old/);
  const man = S.personOver(shaped, null, { sexAge: { sex: 'male', ageYears: 8 } });
  assert.notEqual(man.body.preset, 'woman');
  assert.equal(man.looks.face.fem, 0);
  assert.equal(yearsOf(man.looks.age), 8, 'a child\'s age below the adult line');
  // (without sexAge: as before, the blank person's)
  const before = S.personOver(shaped, null, { blankLooks: { age: 0.3 } });
  assert.equal(before.looks.age, 0.3);
  assert.equal(before.body, shaped.body);
  const opts = S.sexOptions({ sex: 'female', pMale: 0.2, sexConfidence: 0.6, sexSure: 'sure' });
  assert.deepEqual(opts.map((o) => o[0]), ['male', 'female']);
  assert.match(opts[1][1], /read: sure, 80 %/);
  assert.doesNotMatch(opts[0][1], /read/);
});
