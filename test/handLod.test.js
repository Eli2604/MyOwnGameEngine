// Hands and feet by detail level, the close ranges by tier, one fat, age and stiffness (WP-HANDLOD, FEAT-378 round 324; the
// user's answers 701, 702, 705, 706; docs/engine/people/body.md "Hands by detail level" and
// docs/engine/editor/animation-editor.md "Feet on uneven ground"): no Graphics "Feet and hands" switch (the rung alone); how far
// the close rungs reach set per tier (render/quality.js figureLadder.close, a step of src/files/rules/groundIK.json lod.close);
// the hand's own fat dropped, the hands, their knuckles, bones and veins following the body's fat, age and skin's stiffness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as Q from '../src/render/quality.js';
import { GROUND_IK_RULES, closeRanges, feetFitAt, feetFitWithin } from '../src/operator/groundIK.js';
import * as GIK from '../src/operator/groundIK.js';
import { handsOnRung } from '../src/operator/handReach.js';
import * as HS from '../src/sim/handShape.js';
import { reliefOf } from '../src/render/skinRelief.js';
import { handState } from '../src/operator/handSculpt.js';
import { normalizeAgent } from '../src/ai/agents.js';
import * as BD from '../src/sim/body.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ladder = (tier) => Q.presetOf(Q.levelOf(tier)).figureLadder;
const live = (tier) => ({ name: tier, figureLadder: ladder(tier) });

test('no Graphics "Feet and hands" switch (701): not in the menu, the words, the settings, main.js or groundIK.js', () => {
  assert.equal(GIK.setGroundIKSetting, undefined, 'no setter');
  assert.equal(GIK.groundIKNow, undefined, 'no tier switch');
  assert.equal(GROUND_IK_RULES.tiers, undefined, 'no tiers in the rules');
  assert.ok(!/bodyIK/.test(src('src/ui/gameMenu.js')), 'not in the Graphics menu');
  assert.ok(!/g\.bodyIK/.test(src('src/ui/i18n.js')), 'no label');
  assert.ok(!/setGroundIKSetting/.test(src('src/main.js')), 'main.js sets nothing');
  const R = JSON.parse(src('src/files/rules/handReach.json'));
  assert.equal(R.tiers, undefined, 'the hands\' rules: no tiers either');
});

test('the close ranges by tier (702): a step a tier in figureLadder.close, its numbers in groundIK.json lod.close; medium the reference', () => {
  const steps = Q.QUALITY_LEVELS.map((t) => ladder(t).close);
  assert.ok(steps.every((s) => Number.isInteger(s) && s >= 0 && s <= 4), `steps ${steps}`);
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i] <= steps[i - 1], 'never farther on a lower tier');
  const C = GROUND_IK_RULES.lod.close;
  for (let s = 0; s <= 4; s++) assert.ok(C[String(s)], `step ${s} in the rules`);
  // (medium: today's values: people the nearest 2 of 4 rungs, beasts 30 m, dogs and small animals 12 m)
  assert.deepEqual(closeRanges(GROUND_IK_RULES, live('medium')), { people: 1, beasts: 30, parted: 12 });
  const m = closeRanges(GROUND_IK_RULES, live('medium'));
  const u = closeRanges(GROUND_IK_RULES, live('ultra')), h = closeRanges(GROUND_IK_RULES, live('high'));
  const lo = closeRanges(GROUND_IK_RULES, live('low')), ls = closeRanges(GROUND_IK_RULES, live('lowest'));
  assert.ok(u.beasts > h.beasts && h.beasts > m.beasts && m.beasts > lo.beasts && lo.beasts > ls.beasts, 'beasts: ultra farthest, lowest nearest');
  assert.ok(u.parted > h.parted && h.parted > m.parted && m.parted > lo.parted && lo.parted > ls.parted, 'dogs and small animals the same');
  assert.ok(u.people >= h.people && h.people >= m.people && m.people >= lo.people && lo.people >= ls.people, 'people: never more rungs lower down');
  assert.ok(u.people > m.people && lo.people < m.people, 'ultra one rung farther, low one nearer');
  // (no tier: the rules' default, medium's)
  assert.deepEqual(closeRanges(GROUND_IK_RULES, {}), m);
  // (node's LIVE is medium's: the tests' old rungs unchanged)
  assert.deepEqual(closeRanges(), m);
});

test('people\'s feet and hands by the rung up to the tier\'s last close rung; animals by their distance within its range', () => {
  for (const tier of Q.QUALITY_LEVELS) {
    const C = closeRanges(GROUND_IK_RULES, live(tier));
    for (let r = 0; r <= 3; r++) assert.equal(feetFitAt(r, 'people', GROUND_IK_RULES, live(tier)), r <= C.people, `${tier} people rung ${r}`);
    for (const fam of ['beasts', 'parted']) {
      assert.equal(feetFitWithin(C[fam] - 0.5, fam, GROUND_IK_RULES, live(tier)), true, `${tier} ${fam} inside`);
      assert.equal(feetFitWithin(C[fam] + 0.5, fam, GROUND_IK_RULES, live(tier)), false, `${tier} ${fam} beyond`);
    }
    assert.equal(feetFitWithin(null, 'beasts', GROUND_IK_RULES, live(tier)), false, 'no distance: not by distance');
  }
  // (the hands: the same last rung as the feet, the tier's; node: medium's 1)
  assert.ok(handsOnRung({ rung: 0 }) && handsOnRung({ rung: 1 }) && !handsOnRung({ rung: 2 }));
  const was = Q.LIVE.figureLadder;
  try {
    Q.LIVE.figureLadder = ladder('ultra');
    assert.ok(handsOnRung({ rung: 2 }) && !handsOnRung({ rung: 3 }), 'ultra: one rung farther');
    Q.LIVE.figureLadder = ladder('lowest');
    assert.ok(handsOnRung({ rung: 0 }) && !handsOnRung({ rung: 1 }), 'lowest: the close rung only');
  } finally {
    Q.LIVE.figureLadder = was;
  }
  // (the animals' distance handed to the fit: render/animals.js, render/dogs.js F.fitDist; rig/beastGround.js closeFit)
  assert.match(src('src/render/animals.js'), /F\.fitDist = eye \? d : null;/);
  assert.match(src('src/render/dogs.js'), /F\.fitDist = eye \? dist : null;/);
  assert.match(src('src/rig/beastGround.js'), /closeFit\(F, rung, 'parted', rules\)/);
});

test('one fat (705, 706): the hand\'s own fat dropped on load; the hands follow the body\'s fat, mesh and relief', () => {
  assert.deepEqual(HS.HAND_ANATOMY, ['fingers']);
  assert.equal(HS.bodyHands({ fat: 0.9 }), null, 'an old body\'s hand fat: dropped');
  assert.equal(HS.looksHands({ fat: 0.9 }), null);
  const a = normalizeAgent({ name: 'Old', kind: 'human', body: { hands: { fat: 0.1, fingers: { all: { len: 1.1 } } } }, looks: { hands: { fat: 0.95, nails: { len: 0.004 } } } });
  assert.deepEqual(a.body.hands, { fingers: { all: { len: 1.1 } } }, 'read without error, the fat ignored');
  assert.deepEqual(a.looks.hands, { nails: { len: 0.004 } });
  assert.equal(BD.normalizeBody({ hands: { fat: 0.3 } }), null, 'a body of only an old hand fat: none');
  // (the design's fat: the body's read as a hand's, in steps; none at the sculpt's)
  assert.equal(HS.withBodyFat(null, null), null, 'no body fat: the sculpt\'s');
  assert.equal(HS.withBodyFat(null, 0.18), null, 'the average man\'s: neutral, no design');
  const lean = HS.withBodyFat(null, 0.04), fat = HS.withBodyFat({ fingers: { all: { len: 1.1 } } }, 0.45);
  assert.ok(lean.fat < HS.HAND_RULES.fat.neutral && fat.fat > HS.HAND_RULES.fat.neutral, `${lean.fat} lean, ${fat.fat} fat`);
  assert.deepEqual(fat.fingers, { all: { len: 1.1 } }, 'his fingers kept');
  const st = HS.HAND_RULES.fat.fromBody.step;
  assert.ok(Math.abs(fat.fat / st - Math.round(fat.fat / st)) < 1e-6, 'in steps');
  assert.notEqual(HS.shapeKey(lean), HS.shapeKey(fat), 'a mesh by the fat');
  // (on a figure: his body's fat; an old looks' hand fat makes no difference)
  const fig = (body, hands = { fingers: { all: { len: 1.05 } } }) => ({ looks: { hands }, body, mat: { userData: { uHd: { value: [0, 0, 0, 0] }, uNl: { value: new Float32Array(20) } } } });
  const fl = fig({ layers: { fat: { total: 0.05 } } }), ff = fig({ layers: { fat: { total: 0.4 } } });
  const sl = handState(fl, 0), sf = handState(ff, 0);
  assert.ok(sl.h.fat < sf.h.fat, 'the design: lean against fat');
  const L = fl.mat.userData.uHd.value, F = ff.mat.userData.uHd.value;
  assert.ok(L[0] > F[0] && L[1] > F[1] && L[2] > F[2], `the relief: lean ${L} against fat ${F}`);
  const old = fig({ layers: { fat: { total: 0.05 } } }, { fingers: { all: { len: 1.05 } }, fat: 0.95 });
  handState(old, 0);
  assert.deepEqual([...old.mat.userData.uHd.value], [...L], 'an old save\'s own hand fat ignored');
  // (far: no design, no relief, as before)
  assert.equal(handState(fig({ layers: { fat: { total: 0.05 } } }), 2).h, null);
});

test('one age and stiffness (705, 706): the relief by the body\'s skin\'s age and stiffness; no hand sliders', () => {
  const b = reliefOf({ fat: 0.4 });
  const loose = reliefOf({ fat: 0.4, stiffness: 0.25 }), taut = reliefOf({ fat: 0.4, stiffness: 4 });
  assert.ok(loose.veins > b.veins && b.veins >= taut.veins, `veins: loose ${loose.veins}, default ${b.veins}, taut ${taut.veins}`);
  assert.deepEqual(reliefOf({ fat: 0.4, stiffness: 1 }), b, 'the default stiffness: as before');
  const fig = (body, looks = {}) => ({ looks: { hands: { fingers: { all: { len: 1.05 } } }, ...looks }, body, mat: { userData: { uHd: { value: [0, 0, 0, 0] }, uNl: { value: new Float32Array(20) } } } });
  const young = fig({ layers: { fat: { total: 0.18 }, skin: { age: 0 } } }, { age: 1 }), aged = fig({ layers: { fat: { total: 0.18 }, skin: { age: 1 } } }, { age: 0 });
  handState(young, 0), handState(aged, 0);
  assert.ok(aged.mat.userData.uHd.value[0] > young.mat.userData.uHd.value[0], 'the body\'s skin\'s age over the looks\'');
  const soft = fig({ layers: { fat: { total: 0.18 } }, headSkin: { stiffness: 0.25 } }), hard = fig({ layers: { fat: { total: 0.18 } }, headSkin: { stiffness: 4 } });
  handState(soft, 0), handState(hard, 0);
  assert.ok(soft.mat.userData.uHd.value[0] > hard.mat.userData.uHd.value[0], 'the skin\'s stiffness: the body\'s');
  // (the Rig: no hand fat slider, the note in its place)
  const P = src('src/rig/handsPanel.js');
  assert.ok(!/'handFat'/.test(P) && /handsFromBody/.test(P));
  assert.ok(!/handFat/.test(src('human.html').split('\n').filter((l) => !l.includes('WP-HANDLOD')).join('\n')), 'human.html: no &handFat');
});
