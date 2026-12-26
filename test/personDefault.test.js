import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personOf, personLooks, personOn, looksSex, bodySex, personOfLooks, PERSON_RULES, agentBodyOf, personBody } from '../src/sim/personLooks.js';
import { FACE_SCARS, SCAR_MAX, SCAR_SLOTS, normalizeFaceMoles, molesAsScars, snapScars } from '../src/sim/faceScars.js';
import { normalizeMakeup } from '../src/sim/faceMakeup.js';
import { MK_FN } from '../src/operator/faceMakeup.js';
import { resolveGroom } from '../src/sim/groom.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { personChoices, pickPerson, headOf } from '../src/rig/rigReferences.js';
import CARDS from '../src/files/rules/hairCards.json' with { type: 'json' };

// FEAT-291 WP-PERSON2 (round 206): every figure a different person by default (looks.person false: off), the scalp's
// stubble, moles and scars by the person's seed (in WP-JEWEL's scar slots: no new material), and the Agent tab's
// Looks · Head picking a person.

const PEOPLE = Array.from({ length: PERSON_RULES.variants }, (_, v) => personOf(0, PERSON_RULES, { variant: v }));

test('a person by default: any looks take one, person false none, a number that person; his own choices win', () => {
  assert.equal(personOn(null), false, 'no looks at all: none (a bare figure stays bare)');
  assert.equal(personOn({}), true);
  assert.equal(personOn({ person: false }), false);
  const L = { seed: 'Ann', hair: 'bob' };
  const P = personLooks(L);
  assert.equal(P.hair, 'bob', 'his own hair kept');
  assert.equal(P.face.ident.length, PERSON_RULES.identity.modes, 'his face from his person');
  assert.equal(P.seed, 'Ann');
  const off = { seed: 'Ann', person: false };
  assert.equal(personLooks(off), off, 'off: the looks as they are');
  // (a number: that one of the people, whatever his seed)
  const a = personLooks({ seed: 'x', person: 7 }), b = personLooks({ seed: 'y', person: 7 });
  assert.deepEqual(a.face.ident, PEOPLE[7].looks.face.ident);
  assert.deepEqual(a.face.ident, b.face.ident);
  assert.equal(personLooks({ seed: 'x', person: 7 + PERSON_RULES.variants }).face.ident[0], a.face.ident[0], 'by the variants');
  // (cached per variant and sex: the same object for a crowd)
  assert.equal(personOfLooks({ seed: 3 }), personOfLooks({ seed: 3 }));
  // (setLooks with his drawn looks again: the same person)
  assert.deepEqual(personLooks(P).face, P.face);
});

test('the sex his looks settle: looks.sex, a woman\'s head or face, a man\'s head or beard; else his person\'s', () => {
  assert.equal(looksSex({ sex: 'woman', beard: 'full' }), 'woman');
  assert.equal(looksSex({ face: { fem: 1 } }), 'woman');
  assert.equal(looksSex({ face: { head: 'female' } }), 'woman');
  assert.equal(looksSex({ face: { head: 'older' } }), 'man');
  assert.equal(looksSex({ beard: 'stubble' }), 'man', 'a library agent (normalizeAgent fills beard stubble): a man, as he was');
  assert.equal(looksSex({ beard: 'clean' }), undefined);
  assert.equal(looksSex({}), undefined);
  // a library agent drawn: still a man, his face a person's
  const A = normalizeAgent({ name: 'Rifleman' });
  const L = personLooks({ seed: A.name, ...A.looks });
  assert.equal(L.sex, 'man');
  assert.equal(L.hair, A.looks.hair);
  assert.ok(L.face.ident.some((v) => v !== 0));
  // a body of his own settles it (render/enemies.js, people.js, rig/stage.js pass it as looks.sex)
  assert.equal(bodySex({ preset: 'woman' }), 'woman');
  assert.equal(bodySex({ preset: 'average' }), 'man');
  assert.equal(bodySex(null), undefined);
  // both sexes among the people unforced, and the agent's body follows his person's
  const women = PEOPLE.filter((P) => P.sex === 'woman').length;
  assert.ok(women > 10 && women < 38, `${women} women of ${PEOPLE.length}`);
  for (const seed of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']) {
    const sex = personOf(seed).sex;
    assert.equal(agentBodyOf({ id: seed }, { outfit: '#445533' }), personBody(seed, sex), seed);
  }
});

test('moles and scars by the seed: some people with them, within the rules, drawn in the scars\' slots (a mole a point, its age slot > 1)', () => {
  const M = PERSON_RULES.marks, MO = FACE_SCARS.moles;
  const moled = PEOPLE.filter((P) => P.looks.face.moles), scarred = PEOPLE.filter((P) => P.looks.face.scars);
  assert.ok(moled.length >= 10 && moled.length <= 40, `${moled.length} with moles`);
  assert.ok(scarred.length >= 2 && scarred.length <= 20, `${scarred.length} with scars`);
  for (const P of moled) {
    assert.ok(P.looks.face.moles.length >= M.moles.count[0] && P.looks.face.moles.length <= Math.min(M.moles.count[1], MO.max));
    for (const m of P.looks.face.moles) {
      assert.ok(m.r >= M.moles.r[0] - 1e-6 && m.r <= M.moles.r[1] + 1e-6, 'radius');
      assert.ok(m.dark >= M.moles.dark[0] - 0.01 && m.dark <= 1, 'dark');
      assert.ok(Math.abs(m.x) <= 0.09 && m.y > -0.14 && m.y < 0.1, 'on the face');
    }
  }
  for (const P of scarred) for (const s of P.looks.face.scars) assert.ok(s.age >= M.scars.age[0] && s.len >= M.scars.len[0] - 1e-6 && s.len <= M.scars.len[1] + 1e-6, 'an old scar of the rules');
  // more men than women scarred, by the rules' chances
  assert.ok(M.scars.man.chance > M.scars.woman.chance);
  // his own face's marks win over his person's (none: none)
  const P0 = moled[0];
  assert.equal(personLooks({ person: P0.variant, face: { moles: [] } }).face.moles.length, 0);
  // kept by normalizeFace (sim/faceMakeup.js normalizeMakeup) and made whole
  assert.deepEqual(normalizeMakeup({ moles: P0.looks.face.moles }).moles, P0.looks.face.moles);
  assert.deepEqual(normalizeFaceMoles([{ x: 0.5, y: 0, r: 1, dark: 3, raise: -1 }]), [{ x: 0.09, y: 0, r: MO.range.r[1], dark: 1, raise: 0 }]);
  assert.equal(normalizeFaceMoles([]), null);
  // as the slots take them: a point, w its radius, age 1 + dark, its raise in the third slot's w
  const H = new Float32Array([0.04, -0.02, 0.09, 0.0, 0.05, 0.1, 0.03, -0.03, 0.08]);
  const out = new Float32Array((2 + SCAR_SLOTS) * 4);
  const scars = [{ x: 0, y: 0.05, len: 0.004, w: 0.001, rot: 0, age: 1 }, ...molesAsScars([{ x: 0.04, y: -0.02, r: 0.002, dark: 0.6, raise: 0.5 }])];
  assert.equal(snapScars(scars, H, 3, out, 2), 2);
  const o = (2 + 3) * 4;
  assert.deepEqual([...out.slice(o, o + 3)].map((v) => +v.toFixed(3)), [0.04, -0.02, 0.09], 'its middle on the skin');
  assert.ok(Math.abs(out[o + 3] - 0.002) < 1e-7, 'w its radius');
  assert.ok(Math.abs(out[o + 7] - 1.6) < 1e-6, 'age slot 1 + dark: > 1 a mole');
  assert.ok(Math.abs(out[o + 11] - 0.5) < 1e-7, 'its raise');
  assert.equal(out[2 * 4 + 11], 1, "a scar's third w as before");
  assert.ok(SCAR_MAX >= MO.max);
  // the shader: a mole branch in the scars' loop (no material of its own), no NaN
  assert.match(MK_FN, /if\(C\.w>1\.\)\{float x=length\(h-c\)\/A\.w;/);
  assert.ok(!/NaN|undefined/.test(MK_FN));
});

test('the scalp\'s stubble: a shaved or close-cut scalp by the seed and sex, the groom\'s scalp under the short cards\' length', () => {
  const S = PERSON_RULES.scalp, capMin = CARDS.cap.minLen, shortMin = CARDS.short.minLen;
  const stubbled = PEOPLE.filter((P) => P.looks.groom?.regions?.scalp);
  assert.ok(stubbled.length >= 3, `${stubbled.length} with stubble on the scalp`);
  for (const P of stubbled) {
    const R = S[P.sex][P.looks.hair], g = P.looks.groom.regions.scalp;
    assert.ok(R, `${P.looks.hair} has stubble for a ${P.sex}`);
    assert.ok(g.len >= R.len[0] - 1e-6 && g.len <= R.len[1] + 1e-6 && g.dens >= R.dens[0] - 0.01 && g.dens <= R.dens[1] + 0.01);
    assert.ok(g.len < shortMin, 'no short hair cards: stubble');
    if (P.looks.hair === 'none') assert.ok(g.len < capMin, 'shaved: the shells alone');
    // drawn: the groom's scalp as the person says (sim/groom.js resolveGroom)
    const G = resolveGroom('human', P.looks, P.looks.groom);
    assert.equal(G.regions.scalp.len, g.len);
    assert.equal(G.regions.scalp.dens, g.dens);
  }
  assert.ok(stubbled.some((P) => P.looks.hair === 'none') && stubbled.some((P) => P.looks.hair === 'short'), 'shaved and close-cut both');
  // his own groom wins
  const P = stubbled[0];
  assert.equal(personLooks({ person: P.variant, groom: { v: 1, regions: { scalp: { len: 0.02 } } } }).groom.regions.scalp.len, 0.02);
});

test('the Agent tab\'s Looks · Head: pick a person (its sex, skin, hair, beard, age into his looks), by his name, or none', () => {
  const A = normalizeAgent({ name: 'Rifleman' });
  const c = personChoices(A, 'Soldier 1');
  assert.equal(c.value, 'auto');
  assert.equal(c.options.length, PERSON_RULES.variants + 2);
  assert.match(c.now, /^by his name: \d+ · a man/);
  const w = PEOPLE.findIndex((P) => P.sex === 'woman');
  const L = pickPerson(A.looks, String(w));
  assert.equal(L.person, w);
  assert.equal(L.sex, 'woman');
  assert.equal(L.beard, 'clean', 'her beard the person\'s, not the library\'s stubble');
  assert.equal(L.hair, PEOPLE[w].looks.hair);
  const B = normalizeAgent({ ...A, looks: L });
  assert.equal(B.looks.person, w, 'kept in the library');
  assert.equal(personLooks({ seed: B.name, ...B.looks }).sex, 'woman');
  assert.equal(personChoices(B).value, String(w));
  assert.match(headOf(B).find((r) => r.key === 'person').value, new RegExp(`^picked: ${w} · a woman`));
  const off = pickPerson(L, 'off');
  assert.equal(off.person, false);
  assert.equal(personChoices({ looks: off }).value, 'off');
  assert.equal(pickPerson(off, 'auto').person, undefined);
});
