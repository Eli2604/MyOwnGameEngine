// FEAT-514, WP-MEASURE (the user, 2026-12-31: "sizing of body parts, having a length scale next to figure and measurement tool
// for waist, head circumference etc."): girths and lengths read from the body at rest (sim/measure.js, src/files/rules/measure.json,
// operator/measureFig.js), the ruler's marks, sizing by measurements, the 📏 tool's query (rig/measurePanel.js measureFromQuery).
//
// The averages compared to: ANSUR II (the US Army's anthropometric survey of 2012, Gordon et al. 2014, NATICK/TR-15/007; 4082
// men, 1986 women), measure.json reference: the mean and a normal range (about the 2nd to the 98th percentile) for each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import RULES from '../src/files/rules/measure.json' with { type: 'json' };
import { hull2, loopLength, girthAt, restSurface, rulerMarks, feetInches, tapeCm, solveSizing, sizeBody, dampedStep, knob, knobOf, SIZABLE, MEASURE_KEYS, GIRTH_KEYS, LENGTH_KEYS, measureDef } from '../src/sim/measure.js';
import { sexBody, setFatness, setMuscle } from '../src/sim/bodyDesign.js';
import { BODY_FIELDS } from '../src/sim/body.js';

// (the figure's assets in node, at their coarsest; a canvas that does nothing for the flash's texture)
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const MF = await import('../src/operator/measureFig.js');
const { measureFromQuery, words } = await import('../src/rig/measurePanel.js');
const KIT = await MF.measureKit();
const measure = (B) => MF.measureAssets(KIT.A, B, { head: KIT.head });
const numbers = (M) => Object.fromEntries(Object.entries(M).map(([k, v]) => [k, v.cm]));
const MAN = numbers(measure(sexBody('male'))), WOMAN = numbers(measure(sexBody('female'))), AVERAGE = numbers(measure(null));

test('the rules: every measurement named, its bones the rig\'s, its knob one of the solve\'s; ANSUR II averages for both sexes', () => {
  const JOINTS = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'];
  for (const k of GIRTH_KEYS) {
    const d = RULES.girths[k];
    assert.ok(d.label && d.bones.every((b) => JOINTS.includes(b)), k);
    assert.ok(JOINTS.includes(d.axis[0]) && (d.axis[1] === 'up' || JOINTS.includes(d.axis[1])), k);
    assert.ok(d.mode ? d.range[0] < d.range[1] : d.at >= 0, k);
  }
  for (const k of LENGTH_KEYS) assert.ok(RULES.lengths[k].label && RULES.lengths[k].kind, k);
  for (const k of SIZABLE) assert.ok(knobOf(k), `${k}: its knob`);
  for (const k of RULES.solve.order) assert.ok(SIZABLE.includes(k), `${k} in the order is sizable`);
  for (const n of Object.keys(RULES.solve.knobs)) assert.ok(RULES.solve.probe[n] > 0, `${n}: its probe`);
  assert.match(RULES.reference.source, /ANSUR II/);
  for (const sex of ['male', 'female'])
    for (const [k, [mean, lo, hi]] of Object.entries(RULES.reference[sex])) {
      assert.ok(MEASURE_KEYS.includes(k), `${sex} ${k}: a measurement`);
      assert.ok(lo < mean && mean < hi, `${sex} ${k}: its range round its mean`);
    }
  // (the head's, the waist's: the user's own examples)
  assert.ok(SIZABLE.includes('headCirc') && SIZABLE.includes('waist') && SIZABLE.includes('height'));
});

test('a tape round a section: the convex hull\'s perimeter (a cylinder\'s circle, its hollows bridged)', () => {
  // a circle of 64 points, and a star (its hull: the outer points' polygon)
  const C = Array.from({ length: 64 }, (_, i) => [Math.cos((i / 64) * Math.PI * 2) * 0.1, Math.sin((i / 64) * Math.PI * 2) * 0.1]);
  const H = hull2(C.concat([[0, 0], [0.02, 0.01]]));
  assert.equal(H.length, 64, 'the inner points left out');
  assert.ok(Math.abs(loopLength(H.map(([x, y]) => [x, 0, y])) - 2 * Math.PI * 0.1) < 0.002);
  // a cylinder (r 0.15 m, 1 m tall, 48 sides) of one bone cut across: 2πr; another bone's triangles not counted
  const n = 48, pos = [], si = [], sw = [], index = [];
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.push(Math.cos(a) * 0.15, j, Math.sin(a) * 0.15);
      si.push(i < n / 2 ? 2 : 3, 0, 0, 0);
      sw.push(1, 0, 0, 0);
    }
  for (let i = 0; i < n; i++) {
    const a = i, b = (i + 1) % n;
    index.push(a, b, n + a, b, n + b, n + a);
  }
  const names = { 2: 'spine', 3: 'thighR' };
  const S = restSurface([{ pos: new Float32Array(pos), si: new Uint16Array(si), sw: new Float32Array(sw), index: new Uint32Array(index) }], (i) => names[i] ?? null, (name, p) => p);
  const g = girthAt(S, new Set(['spine', 'thighR']), [0, 0.5, 0], [0, 1, 0]);
  assert.ok(Math.abs(g.cm - 2 * Math.PI * 15) < 0.3, `${g.cm}`);
  const half = girthAt(S, new Set(['spine']), [0, 0.5, 0], [0, 1, 0]);
  assert.ok(half.cm < g.cm * 0.85, 'one bone\'s half only (its hull closed across)');
  // (the layout's map moves the surface: twice as wide, twice the tape)
  const S2 = restSurface([{ pos: new Float32Array(pos), si: new Uint16Array(si), sw: new Float32Array(sw), index: new Uint32Array(index) }], (i) => names[i] ?? null, (name, p) => [p[0] * 2, p[1], p[2] * 2]);
  assert.ok(Math.abs(girthAt(S2, new Set(['spine', 'thighR']), [0, 0.5, 0], [0, 1, 0]).cm - 2 * g.cm) < 0.5);
  assert.equal(tapeCm([0, 0, 0], [0.3, 0.4, 0]), 50);
});

test('the ruler: a mark every cm, longer every 10 and labelled, inches on the other side (a foot at 30.48 cm), its top over his height', () => {
  const R = rulerMarks(1.75);
  assert.equal(R.top, 1.9, 'his height and 10 cm, to the next 10');
  assert.equal(R.cm.length, 191);
  for (const m of R.cm) {
    const c = Math.round(m.y * 100);
    assert.ok(Math.abs(m.y - c / 100) < 1e-9);
    assert.equal(m.major, c % 10 === 0, `${c} cm`);
    assert.equal(m.label, c % 10 === 0 ? String(c) : undefined);
  }
  const foot = R.inch.filter((m) => m.foot);
  assert.deepEqual(foot.map((m) => m.y), [0, 0.3048, 0.6096, 0.9144, 1.2192, 1.524, 1.8288]);
  assert.deepEqual(foot.map((m) => m.label), ['0′', '1′', '2′', '3′', '4′', '5′', '6′']);
  assert.equal(R.inch.find((m) => Math.abs(m.y - 0.1524) < 1e-6).label, '6″');
  assert.ok(R.inch.at(-1).y <= R.top + 1e-9);
  assert.equal(rulerMarks(0.3).top, RULES.ruler.minM, 'never shorter than a metre');
  assert.equal(feetInches(175.3), '5′ 9″');
  assert.equal(feetInches(182.9), '6′ 0″');
});

test('the average man and woman measured: each girth and length within ANSUR II\'s normal range', () => {
  const out = [];
  for (const [sex, M] of [['male', MAN], ['female', WOMAN], ['male', AVERAGE]])
    for (const [k, [mean, lo, hi]] of Object.entries(RULES.reference[sex])) {
      assert.ok(Number.isFinite(M[k]), `${sex} ${k} measured`);
      if (M[k] < lo || M[k] > hi) out.push(`${sex} ${k} ${M[k]} (ANSUR II ${mean}, ${lo}..${hi})`);
    }
  assert.deepEqual(out, []);
  // (her under-bust hers alone, under her chest; his none)
  assert.equal(MAN.underBust, undefined);
  assert.ok(WOMAN.underBust < WOMAN.chest);
  // the sexes apart as the survey has them: he taller, his neck, chest, waist, shoulders, hands and feet larger; her hips
  for (const k of ['height', 'neck', 'chest', 'waist', 'shoulderWidth', 'arm', 'insideLeg', 'handLength', 'footLength', 'headCirc', 'wrist']) assert.ok(MAN[k] > WOMAN[k], `${k}: ${MAN[k]} > ${WOMAN[k]}`);
  assert.ok(WOMAN.hips > WOMAN.waist * 1.25 && MAN.hips < MAN.waist * 1.2, 'her waist-to-hip ratio a woman\'s');
});

test('girths follow fat and muscle the right way; his bones\' lengths stay', () => {
  const lean = numbers(measure(setFatness(sexBody('male'), 0))), fat = numbers(measure(setFatness(sexBody('male'), 1)));
  for (const k of ['waist', 'hips', 'thigh', 'upperArm', 'chest', 'wrist']) assert.ok(fat[k] > lean[k] + 1, `fat: ${k} ${lean[k]} → ${fat[k]}`);
  assert.ok(fat.waist - lean.waist > 8 && fat.hips - lean.hips > 15, 'the belly and the hips the most');
  const thin = numbers(measure(setMuscle(sexBody('male'), 0))), strong = numbers(measure(setMuscle(sexBody('male'), 1)));
  for (const k of ['upperArm', 'thigh', 'calf', 'chest']) assert.ok(strong[k] > thin[k] + 2, `muscle: ${k} ${thin[k]} → ${strong[k]}`);
  for (const k of ['height', 'arm', 'shoulderWidth', 'headCirc']) {
    assert.ok(Math.abs(fat[k] - lean[k]) < 0.6, `${k} not by fat`);
    assert.ok(Math.abs(strong[k] - thin[k]) < 0.6, `${k} not by muscle`);
  }
  // the frame: the head's size scales its tape, the long bones the height
  const big = numbers(measure({ ...sexBody('male'), head: 1.1 }));
  assert.ok(Math.abs(big.headCirc / MAN.headCirc - 1.1) < 0.02, `head ×1.1: ${MAN.headCirc} → ${big.headCirc}`);
  assert.ok(Math.abs(numbers(measure(knob('height').set(sexBody('male'), 1.05))).height - MAN.height * 1.05) < 2.5);
});

test('sizing by measurements: typed targets reached within 1 cm, read back; one out of reach the nearest and said', () => {
  const meas = MF.assetsMeasurer(KIT.A, { head: KIT.head });
  for (const [B, T] of [
    [sexBody('male'), { waist: 80 }],
    [sexBody('male'), { headCirc: 57, height: 185 }],
    [sexBody('male'), { chest: 100, upperArm: 31, thigh: 52, calf: 38, neck: 37 }],
    [sexBody('female'), { shoulderWidth: 37, arm: 58, handLength: 18, footLength: 24 }],
    [sexBody('female'), { height: 158, headCirc: 54 }],
  ]) {
    const r = solveSizing(B, T, meas);
    assert.ok(r.ok, `${JSON.stringify(T)}: off ${JSON.stringify(r.off)}`);
    const back = numbers(measure(r.body));
    for (const [k, v] of Object.entries(T)) assert.ok(Math.abs(back[k] - v) <= 1, `${k} ${back[k]} for ${v}`);
    // (his sliders in their ranges)
    for (const [k, F] of Object.entries(BODY_FIELDS)) assert.ok((r.body?.[k] ?? 1) >= F.min && (r.body?.[k] ?? 1) <= F.max, k);
  }
  // a waist no fat can give him (the leanest's 79): the nearest, the others met all the same
  const r = solveSizing(sexBody('male'), { waist: 60, height: 180 }, meas);
  assert.equal(r.ok, false);
  assert.ok(r.off.waist > 10 && Math.abs(r.off.height) <= 0.5, JSON.stringify(r.off));
  // nothing sizable: the body as it was
  assert.deepEqual(solveSizing(sexBody('male'), { ankle: 30, nope: 3 }, meas).body, sexBody('male'));
  // two meshes: solved on one, set right on the other (here the same measure offset by 2 cm: the fine mesh's difference)
  const fine = (B, keys) => Object.fromEntries(Object.entries(meas(B, keys)).map(([k, v]) => [k, v + 2]));
  const two = sizeBody(sexBody('male'), { waist: 85 }, meas, fine);
  assert.ok(two.ok && Math.abs(two.got.waist - 85) <= 0.5, JSON.stringify(two.got));
});

test('the damped step: a linear system solved, a held knob left out', () => {
  const J = [[2, 0], [0, 4]], r = [2, 4];
  const dx = dampedStep(J, r, 1e-9, [1, 1]);
  assert.ok(Math.abs(dx[0] - 1) < 1e-6 && Math.abs(dx[1] - 1) < 1e-6);
  const held = dampedStep(J, r, 1e-9, [0, 1]);
  assert.equal(held[0], 0);
  assert.ok(Math.abs(held[1] - 1) < 1e-6);
});

test('on a figure: his measurements as on his assets, a loop for a girth, a line for a length, each on his bones', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const fig = new OperatorFigure(KIT.A, { zones: false, loadout: 'unarmed' });
  await fig.setHeadModel('ict');
  fig.setBody(sexBody('female'));
  const { M, J } = MF.measureFigureAt(fig);
  const W = numbers(M);
  for (const k of Object.keys(WOMAN)) assert.ok(Math.abs(W[k] - WOMAN[k]) < 0.6, `${k}: ${W[k]} / ${WOMAN[k]}`);
  assert.ok(M.waist.loop.length > 8 && !M.waist.line && M.waist.kind === 'girth');
  assert.ok(M.arm.line.length === 2 && M.arm.kind === 'length');
  // (a loop's points about its level; the waist's on the spine or the hips, the head's on the head, the floor's on the root)
  assert.ok(['spine', 'hips'].includes(MF.anchorOf(J, M.waist.loop[0])));
  assert.equal(MF.anchorOf(J, M.headCirc.loop[0]), 'head');
  assert.equal(MF.anchorOf(J, M.height.line[0]), 'root');
  // (the sizing's measurer on the figure: a body tried without setting it on him)
  const m = MF.figureMeasurer(fig, { coarse: false });
  assert.ok(m(setFatness(sexBody('female'), 1), ['waist']).waist > W.waist + 3);
  assert.equal(fig.body.preset, 'woman');
  // (his clothes' depth taken off: the bare body's tape, under his shirt's)
  const { S } = MF.restBody(KIT.A, sexBody('male'), { head: KIT.head });
  assert.ok(S.parts.length === 4);
});

// (WP-MEASURE2: human.html's 📏 panel read Ankle 3.6 cm and Neck 28.1 cm for the woman node read 20.5 and 33.6. Its figure
// stood on the seaman's set (operator/rig.js loadSailorAssets: personBare, the legs with bare feet, faceBare, handsBare) without
// an ICT head, and dressed by patterns on the anatomical body (clothFigure.js bareOn): the bare feet are the boots shrink-wrapped
// onto the skin that still carry the boots' depths over it (rig.js bareFeet clones the legs, userData shared), so measureFig.js
// took them in a second time (an ankle of 4 cm), and the neck was the bare face's. Now every figure is measured on the
// measuring body (measureKit), the one node reads: these are the page's meshes, built as human.html builds them.)
test('the browser\'s figure (human.html: the seaman\'s set, bare feet, no ICT head; or dressed, the anatomical body): measured as node measures, the ankle and neck in range', async () => {
  const { OperatorFigure, loadSailorAssets, loadAnatAssets } = await import('../src/operator/rig.js');
  const SA = await loadSailorAssets({ lod: 'low', sync: true, kit: [] });
  const AN = await loadAnatAssets({ lod: 'low', sync: true });
  const B = sexBody('female');
  const seaman = new OperatorFigure(SA, { zones: false, loadout: 'unarmed' });
  seaman.setBody(B);
  // (dressed by patterns: his set over the seaman's, its person the anatomical body's (no legs of their own), as bareOn makes it)
  const dressed = new OperatorFigure(SA, { zones: false, loadout: 'unarmed' });
  dressed.setBody(B);
  dressed.A = Object.assign(Object.create(SA), { person: [AN[0], null, AN[2], AN[3]], clothBase: SA });
  const [lo, hi] = [RULES.reference.female.ankle, RULES.reference.female.neck];
  for (const [name, fig] of [['seaman', seaman], ['dressed', dressed]]) {
    const W = numbers(MF.measureFigureAt(fig).M);
    for (const k of Object.keys(WOMAN)) assert.ok(Math.abs(W[k] - WOMAN[k]) < 0.05, `${name} ${k}: ${W[k]} / node's ${WOMAN[k]}`);
    assert.ok(W.ankle >= lo[1] && W.ankle <= lo[2], `${name} ankle ${W.ankle} in ${lo[1]}..${lo[2]}`);
    assert.ok(W.neck >= hi[1] && W.neck <= hi[2], `${name} neck ${W.neck} in ${hi[1]}..${hi[2]}`);
    // (the sizing's measurer the same body: a fatter waist read)
    assert.ok(MF.figureMeasurer(fig)(setFatness(B, 1), ['waist']).waist > W.waist + 3);
  }
  // (the panel's words follow her sex)
  assert.equal(words(B).his, 'her');
  assert.equal(words(sexBody('male')).him, 'him');
  assert.equal(words(null).he, 'he');
});

test('the tool\'s query: &ruler=1, &measure=<key>, &size=waist:80,headCirc:57 (unknown keys left)', () => {
  const calls = [];
  const T = { ruler: (on) => calls.push(['ruler', on]), open: (on) => calls.push(['open', on]), pick: (k) => calls.push(['pick', k]), size: (t) => calls.push(['size', t]) };
  measureFromQuery(T, new URLSearchParams('ruler=1&measure=waist&size=waist:80,headCirc:57,nope:3,ankle:20'));
  assert.deepEqual(calls, [['ruler', true], ['open', true], ['pick', 'waist'], ['size', { waist: 80, headCirc: 57 }]]);
  calls.length = 0;
  measureFromQuery(T, new URLSearchParams('measure=1'));
  assert.deepEqual(calls, [['open', true]]);
});

test('layering: sim/measure.js pure (no three, nothing of render, models, editor, ui); the panel never in the game', () => {
  const src = readFileSync(new URL('../src/sim/measure.js', import.meta.url), 'utf8');
  for (const m of src.matchAll(/from '([^']+)'/g)) assert.ok(!/three|render\/|models\/|editor\/|ui\/|operator\//.test(m[1]), m[1]);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(!main.includes('measurePanel'), 'not in the game');
  for (const k of MEASURE_KEYS) assert.ok(measureDef(k).label, k);
});
