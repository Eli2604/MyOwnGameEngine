import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

// WP-HANDSPLIT (FEAT-378, round 300; the user 2026-12-30: "keep difference between body variations and look variations"):
// the hands' anatomy (the fingers' length and thickness, the hand's fat: and so the relief through the skin) saved with the
// body (body.hands), the styling (the nails, the polish) with the looks (looks.hands); an old save's anatomy moved over on
// load and drawn the same; a crowd's anatomy by its body, its styling by its looks; by the rung (hands.json lod) the design
// and the relief close up, the sculpt's hands and none far; gloves shaped by the body's anatomy.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
const rig = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const { RUNG } = await import('../src/render/people.js');
const Q = await import('../src/render/quality.js');
const HS = await import('../src/sim/handShape.js');
const HC = await import('../src/operator/handSculpt.js');
const BD = await import('../src/sim/body.js');
const { sexBody } = await import('../src/sim/bodyDesign.js');
const { normalizeAgent } = await import('../src/ai/agents.js');
const { personOf, personLooks, classBody, bodySex } = await import('../src/sim/personLooks.js');

rig.LOD.low.handsBare = rig.LOD.game.handsBare;
const A = await rig.loadSailorAssets({ lod: 'low', sync: true });
const O = await rig.loadOperatorAssets({ lod: 'low', sync: true, distant: false });
Q.applyLive(Q.presetOf(Q.levelOf('high')));

const OLD = { fingers: { all: { len: 1.12, thick: 1.1 } }, nails: { len: 0.004, shape: 'square' }, polish: { colour: '#7a0f2e', gloss: 0.6 }, fat: 0.2 };
const handsMeshOf = (fig) => fig.lod.find((r) => r[1] === 'person' && r[2] === 3)[0];

/** A bare man (person off: his own hands only), his looks and body as given, run a few frames. */
function figure({ looks = null, body = null, assets = A, rung = null } = {}) {
  const fig = new rig.OperatorFigure(assets, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  if (assets === A) stripKit(fig, assets);
  fig.setLooks({ skin: 'light', hair: 'short', seed: 7, person: false, ...(looks ?? {}) });
  if (body) fig.setBody(body);
  fig.play('idle', { fade: 0 });
  fig.handPose = { L: 'open', R: 'open' };
  for (let i = 0; i < 30; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  if (rung != null) HC.handState(fig, rung);
  return fig;
}

test('the split: the anatomy (fingers) apart from the styling (nails, polish); merged as they were (an old hand fat dropped, WP-HANDLOD)', () => {
  const { body, looks } = HS.splitHands(OLD);
  assert.deepEqual(body, { fingers: OLD.fingers }, 'the old hand fat read and dropped');
  assert.deepEqual(looks, { nails: OLD.nails, polish: OLD.polish });
  assert.deepEqual(HS.bodyHands({ nails: { len: 0.01 } }), null, 'no anatomy');
  assert.deepEqual(HS.looksHands({ fat: 0.3 }), null, 'no styling');
  const { fat: _f, ...noFat } = OLD;
  assert.deepEqual(HS.mergeHands(body, looks), HS.normalizeHands(noFat), 'merged: the same hands (no fat of their own)');
  // (the looks' own anatomy, an old save's or a lab's, over the body's; none: the body's)
  assert.deepEqual(HS.mergeHands({ fingers: { index: { len: 1.2 } } }, OLD).fingers, OLD.fingers, 'the looks\' own (an old save, a lab)');
  assert.deepEqual(HS.mergeHands({ fingers: { index: { len: 1.2 } } }, looks).fingers, { index: { len: 1.2 } }, 'styling only in the looks: the body\'s');
  assert.deepEqual(HS.mergeHands(null, OLD), HS.normalizeHands(noFat), 'no body hands: the looks\' own');
  assert.equal(HS.mergeHands(null, null), null);
});

test('the body keeps its hands: normalized, through a preset, a design, a sex\'s body; a body of only hands is none of his own', () => {
  const B = BD.normalizeBody({ hands: { ...OLD } });
  assert.deepEqual(B.hands, HS.bodyHands(OLD), 'only the anatomy kept with the body');
  assert.equal(BD.handsOnly(B), true);
  assert.equal(BD.ownBody(B), null, 'a body of only hands: none of his own');
  assert.equal(bodySex(B), undefined, 'and it settles no sex');
  assert.deepEqual(BD.presetBody('tallLean', B).hands, B.hands, 'a preset picked: his hands kept');
  const S = sexBody('female', { keep: B });
  assert.deepEqual(S.hands, B.hands, 'a sex\'s body: his hands kept');
  assert.equal(BD.handsOnly(S), false);
  assert.equal(BD.ownBody(S), S);
  // (withHands: the same object for the same body and hands, B itself without)
  const C = classBody('woman', { fatness: 0.3, muscle: 0.3 });
  assert.equal(BD.withHands(C, null), C);
  const W = BD.withHands(C, B.hands);
  assert.equal(BD.withHands(C, JSON.parse(JSON.stringify(B.hands))), W, 'cached');
  assert.deepEqual(W.hands, B.hands);
  assert.equal(W.preset, C.preset, 'her body as it was, with the hands');
  assert.deepEqual(BD.normalizeBody(JSON.parse(JSON.stringify(W))), BD.normalizeBody(W), 'saved and loaded: the same');
});

test('an old save (the anatomy in its looks) moved to the body on load, and drawn the same', () => {
  const a = normalizeAgent({ name: 'Old', kind: 'human', looks: { hands: OLD } });
  assert.deepEqual(a.looks.hands, HS.looksHands(OLD), 'the styling stays in the looks');
  assert.deepEqual(a.body?.hands, HS.bodyHands(OLD), 'the anatomy with the body');
  assert.equal(BD.handsOnly(a.body), true, 'no body of his own besides');
  // (his own body kept, the hands added; his body's own hands win over an old looks')
  const b = normalizeAgent({ name: 'Old', kind: 'human', body: { preset: 'heavy' }, looks: { hands: OLD } });
  assert.equal(b.body.preset, 'heavy');
  assert.deepEqual(b.body.hands, HS.bodyHands(OLD));
  const c = normalizeAgent({ name: 'Old', kind: 'human', body: { hands: { fingers: { index: { len: 1.2 } }, fat: 0.9 } }, looks: { hands: OLD } });
  assert.deepEqual(c.body.hands, { fingers: { index: { len: 1.2 } } }, 'the body\'s own (its old hand fat dropped, WP-HANDLOD)');
  // (drawn: the old save's figure against the moved one's: the same design, the same nails' uniform, the same relief)
  const f0 = figure({ looks: { hands: OLD } }), f1 = figure({ looks: { hands: a.looks.hands }, body: a.body });
  const s0 = HC.handState(f0), s1 = HC.handState(f1);
  assert.ok(s0.key, 'a design');
  assert.equal(s1.key, s0.key, 'the same hands\' mesh');
  assert.equal(s1.fingerKey, s0.fingerKey, 'the same digit bones');
  assert.deepEqual([...f1.mat.userData.uNl.value], [...f0.mat.userData.uNl.value], 'the same polish');
  assert.deepEqual([...f1.mat.userData.uHd.value], [...f0.mat.userData.uHd.value], 'the same relief');
  assert.equal(handsMeshOf(f1).geometry.userData.handKey ?? f1.dd?.meshes?.find((e) => e.m === handsMeshOf(f1))?.base?.userData.handKey, s0.key);
});

test('a crowd: each person\'s anatomy from the body\'s draw, the styling from the looks\', the same as before merged', () => {
  let withFingers = 0, polished = 0;
  for (let s = 0; s < 300; s++) {
    const P = personOf(s);
    assert.ok(!P.looks.hands?.fingers && P.looks.hands?.fat == null, `${s}: no anatomy in the looks`);
    assert.ok(!P.body?.hands?.nails && !P.body?.hands?.polish, `${s}: no styling in the body`);
    assert.deepEqual(P.body?.hands ?? null, P.build.hands ?? null, `${s}: the body carries the build's hands`);
    if (P.build.hands) withFingers++;
    if (P.looks.hands?.polish) polished++;
    // (his class body carries them too; his looks drawn the person's styling only)
    const C = classBody(P.sex, P.build);
    assert.deepEqual(C?.hands ?? null, P.build.hands ?? null, `${s}: the class body's hands`);
    const L = personLooks({ seed: 'x', person: P.variant });
    assert.deepEqual(L.hands ?? null, P.looks.hands ?? null, `${s}: his looks the styling only`);
  }
  assert.ok(withFingers > 0 && withFingers < 300, `${withFingers} of 300 with a finger type of their own`);
  assert.ok(polished > 0, `${polished} polished`);
  // (drawn: a figure taking that person with no body of his own (the Rig's man) wears the person's anatomy; his own polish
  // keeps it; the person's class body gives the same; his own (old) anatomy in his looks over it)
  const P = [...Array(300).keys()].map((s) => personOf(s)).find((p) => p.build.hands);
  const fa = figure({ looks: { person: P.variant, sex: P.sex } });
  assert.deepEqual(HC.handState(fa).all?.fingers, P.build.hands.fingers, 'no body: his person\'s fingers');
  const fb = figure({ looks: { person: P.variant, sex: P.sex, hands: { polish: { colour: '#00ff00' } } } });
  const hb = HC.handState(fb).all;
  assert.deepEqual(hb.fingers, P.build.hands.fingers, 'his polish, the person\'s fingers');
  assert.equal(hb.polish.colour, '#00ff00');
  const fc = figure({ looks: { person: P.variant, sex: P.sex }, body: classBody(P.sex, P.build) });
  // (WP-HANDLOD: the same anatomy and digit bones; the mesh's key also carries his class body's fat, withBodyFat)
  const sc = HC.handState(fc), sa = HC.handState(fa);
  assert.deepEqual(sc.all, sa.all, 'his class body: the same hands');
  assert.equal(sc.fingerKey, sa.fingerKey, 'the same digit bones');
  assert.equal(sc.key, HS.shapeKey(HS.withBodyFat(sc.all, fc.body?.layers?.fat?.total ?? null)), 'the mesh by his body\'s fat');
  const fd = figure({ looks: { person: P.variant, sex: P.sex, hands: { fingers: { all: { len: 0.9 } } } }, body: classBody(P.sex, P.build) });
  assert.deepEqual(HC.handState(fd).all.fingers, { all: { len: 0.9 } }, 'his own (old) anatomy over his body\'s');
});

test('by the rung (hands.json lod): the design and the relief close up; far the sculpt\'s hands and no relief', () => {
  const L = HS.HAND_RULES.lod;
  assert.ok(Number.isInteger(L.design) && Number.isInteger(L.relief), 'the thresholds in the rules');
  // (WP-HANDSKIN: the skin's fine relief, the knuckles' wrinkles and the palm's lines, the close rung only: lod.skin)
  assert.deepEqual(HS.handLod(RUNG.CLOSE), { design: true, relief: true, skin: true });
  assert.deepEqual(HS.handLod(RUNG.NEAR), { design: true, relief: true, skin: false });
  assert.deepEqual(HS.handLod(RUNG.FIGURE), { design: false, relief: false, skin: false });
  assert.deepEqual(HS.handLod(RUNG.CROWD), { design: false, relief: false, skin: false });
  assert.deepEqual(HS.handLod(undefined), HS.handLod(RUNG.NEAR), 'no rung: near');
  const fig = figure({ looks: { hands: HS.looksHands(OLD) }, body: { hands: HS.bodyHands({ fingers: OLD.fingers, fat: 0.05 }) } });
  const near = HC.handState(fig, RUNG.NEAR);
  assert.ok(near.key && near.h, 'near: his own design');
  assert.equal(fig.mat.userData.uHd.value[3], 1, 'near: the relief on');
  const far = HC.handState(fig, RUNG.FIGURE);
  assert.equal(far.key, '', 'far: the shared sculpt\'s hands');
  assert.equal(far.h, null);
  assert.deepEqual([...fig.mat.userData.uHd.value], [0, 0, 0, 0], 'far: no relief');
  assert.ok(fig.mat.userData.uNl.value.some((v) => v > 0), 'far: the polish kept (a uniform)');
  assert.ok(far.all, 'his hands whole kept');
  // (near again: on again)
  HC.handState(fig, RUNG.CLOSE);
  assert.equal(fig.mat.userData.uHd.value[3], 2, 'close: the relief and the skin\'s fine relief (WP-HANDSKIN)');
});

test('gloves are gear on the hand: shaped by the body\'s anatomy, the nails and polish hidden under them', () => {
  const body = BD.normalizeBody({ hands: { fingers: { all: { len: 1.15, thick: 1.2 } }, fat: 0.9 } });
  const fig = figure({ assets: O, looks: { hands: { polish: { colour: '#b0122a' } } }, body });
  const st = HC.handState(fig);
  assert.equal(st.key, HS.shapeKey(HS.mergeHands(body.hands, null)), 'the design is the body\'s anatomy (polish changes no mesh)');
  const g = handsMeshOf(fig).geometry;
  const base = g.userData.handKey ? g : fig.dd?.meshes?.find((e) => e.m === handsMeshOf(fig))?.base;
  assert.equal(base?.userData.handGlove, true, 'his gloves');
  assert.equal(base.userData.handKey, st.key, 'shaped for his body\'s hands');
  assert.ok(!base.userData.digitOwn, 'no nail plates on a glove');
  assert.match(fig.dd?.R?.id ?? '', /~hands:/, 'his digit bones shaped with them');
});

test('the Rig\'s hands sections: the Body pane\'s writes the anatomy only, the Looks pane\'s the styling only', async () => {
  const { mountHandsSection } = await import('../src/rig/handsPanel.js');
  let B = null, Lk = null;
  const eb = doc.createElement('div'), el = doc.createElement('div');
  mountHandsSection(eb, { part: 'body', get: () => B, set: (h) => (B = h) });
  mountHandsSection(el, { part: 'looks', get: () => Lk, set: (h) => (Lk = h) });
  const qb = (id) => eb.querySelector(`[data-id="${id}"]`), ql = (id) => el.querySelector(`[data-id="${id}"]`);
  assert.ok(qb('handLen') && qb('handThick') && !qb('handFat'), 'the body\'s: fingers, no fat of the hand\'s own (WP-HANDLOD)');
  assert.ok(!qb('nailLen') && !qb('polishColour'), 'the body\'s: no nails or polish');
  assert.ok(ql('nailLen') && ql('nailShape') && ql('polishColour'), 'the looks\': nails and polish');
  assert.ok(!ql('handLen') && !ql('handFat'), 'the looks\': no fingers or fat');
  const len = qb('handLen');
  len.value = 1.1;
  len.dispatch('input');
  assert.deepEqual(B, { fingers: { all: { len: 1.1 } } });
  const nl = ql('nailLen');
  nl.value = 5;
  nl.dispatch('input');
  assert.deepEqual(Lk, { nails: { len: 0.005 } });
  ql('nailsReset').click();
  assert.equal(Lk, null);
  qb('handsReset').click();
  assert.equal(B, null);
});
