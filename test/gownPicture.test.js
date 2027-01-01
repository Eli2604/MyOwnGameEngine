// A person from a picture in a gown (FEAT-495, WP-GOWN2): the garment kinds cut to a style (sim/clothPattern.js: a gown,
// a skirt, a corset; heeled shoes and sandals; long wavy hair), the gown's test picture drawn by code (no real person:
// objects/gownPicture.js) read back (objects/pictureSubject.js: its view, top, silhouette, length, slit, train, corset,
// heels, sandals, hair; a background cut out first), her legs under the skirt (objects/humanFit.js legsUnderSkirt), the
// edits (objects/pictureRun.js) and the script's mock run with the picture (scripts/personFromPicture.mjs --mock-picture).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as C from '../src/sim/clothPattern.js';
import * as S from '../src/objects/pictureSubject.js';
import * as PR from '../src/objects/pictureRun.js';
import { gownPicture } from '../src/objects/gownPicture.js';
import { sizeStep, rigStep } from '../src/objects/pictureSteps.js';
import { HAIR_STYLES } from '../src/sim/groom.js';
import { LOOKS, BLANK_PERSON, blankPerson } from '../src/ai/agents.js';
import { stature } from '../src/sim/body.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };
import { runPipeline, parseArgs, readRules } from '../scripts/personFromPicture.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} ≈ ${b} ± ${tol}`);
const readOf = (o) => {
  let { px, pose, truth } = gownPicture(o);
  let cut = null;
  if (o.background) (cut = S.backgroundCut(px)), (px = cut.px);
  const shaped = S.shapePerson(pose, px, { height: 1.75 });
  return { shaped, dressed: S.dressPerson(pose, px, shaped), truth, cut, px, pose };
};

test('a gown cut to every style: each top, silhouette and length sewn; a slit an opening, a train its back carried out', () => {
  for (const top of C.GOWN_TOPS)
    for (const silhouette of C.GOWN_SILHOUETTES)
      for (const length of C.GOWN_LENGTHS) {
        const g = C.styledGarment('gown', { top, silhouette, length });
        assert.equal(g.t, 'gown');
        assert.ok(C.sewn(g), `${top} ${silhouette} ${length}: sewn`);
        assert.equal(g.panels.length, top === 'sleeves' ? 4 : top === 'halter' ? 4 : 2, `${top}: its panels (a halter's cord round the neck its third, its knot at the nape with its two ends its fourth: WP-SCRIPTRUN4)`);
        assert.equal(g.panels[0].pin.length, top === 'strapless' ? 1 : top === 'halter' ? 3 : 0, `${top}: a strapless top held on (a halter's at its neckline)`);
      }
  // the hem lower the longer, wider the more flared at the hem
  const hem = (st) => Math.max(...C.styledGarment('gown', st).panels[0].pts.map((p) => p[1]));
  const hemW = (st) => Math.max(...C.styledGarment('gown', st).panels[0].pts.map((p) => p[0]));
  assert.ok(hem({ length: 'knee' }) < hem({ length: 'calf' }) && hem({ length: 'calf' }) < hem({ length: 'floor' }));
  assert.ok(hemW({ silhouette: 'fitted' }) < hemW({ silhouette: 'mermaid' }) && hemW({ silhouette: 'mermaid' }) < hemW({ silhouette: 'flared' }));
  // a slit: its side's seam open below its top; a train: the back's hem split, its middle carried out behind
  const g = C.styledGarment('gown', { slit: { side: 'L', height: 0.6 }, train: 0.5 });
  assert.ok(C.sewn(g));
  const [front, back] = g.panels;
  assert.ok(front.e.includes('sideR0') && front.e.some((e) => e === 'opening'), 'her right sewn, her left open below the slit');
  assert.ok(back.e.includes('hemL') && back.e.includes('hemR') && !back.e.includes('hem'));
  near(Math.max(...back.pts.map((p) => p[1])) - Math.max(...front.pts.map((p) => p[1])), 0.5, 0.01, 'the train behind');
  // kept and loaded: its style kept, its pattern cut again from it
  const enc = C.encodeCloth({ v: 1, g: [g] });
  assert.deepEqual(enc.g[0].style, C.gownStyle({ slit: { side: 'L', height: 0.6 }, train: 0.5 }));
  assert.ok(!enc.g[0].p, 'the style\'s own pattern left out');
  assert.deepEqual(C.normalizeCloth(enc).g[0].panels, g.panels);
});

test('a skirt and a corset cut to a style; the skirt\'s own cut kept without one', () => {
  const plain = C.templateGarment('skirt');
  assert.equal(plain.style, undefined);
  assert.equal(plain.panels[0].e.join(','), 'waist,sideL,hem,sideR', 'the skirt as it was');
  const sk = C.styledGarment('skirt', { silhouette: 'flared', length: 'floor', slit: { side: 'R', height: 0.5 } });
  assert.ok(C.sewn(sk));
  assert.equal(sk.style.top, 'none');
  assert.equal(sk.panels[0].y, C.gownProfile(sk.style, true)[0][0], 'from the waist');
  assert.deepEqual(sk.panels[0].pin, [0], 'its waist held on');
  const co = C.templateGarment('corset');
  assert.ok(C.sewn(co));
  const waist = (g) => Math.min(...g.panels[0].pts.filter((p) => p[0] > 0 && p[1] > 0.3 && p[1] < 0.5).map((p) => p[0]));
  assert.ok(waist(co) < waist(C.styledGarment('gown', { top: 'strapless' })), 'laced in at the waist');
  assert.ok(Math.max(...co.panels[0].pts.map((p) => p[1])) < 0.75, 'to the hips');
});

test('heeled shoes and sandals: shells with a heel, her foot pitched over it, her stature on it', () => {
  const h = C.templateGarment('heels'), s = C.templateGarment('sandals');
  assert.equal(h.shell, 'feet');
  assert.ok(h.heel > 0.05 && s.heel > 0 && s.heel < h.heel);
  assert.equal(C.normalizeGarment({ t: 'heels', heel: 0.5 }).heel, 0.15, 'at most 15 cm');
  assert.equal(C.normalizeGarment({ t: 'boots' }).heel, undefined, 'boots flat');
  const c = { v: 1, g: [C.templateGarment('gown'), { ...h, heel: 0.1 }] };
  assert.equal(C.heelOf(C.normalizeCloth(C.encodeCloth(c))), 0.1, 'kept and loaded');
  assert.equal(C.heelOf({ v: 1, g: [C.templateGarment('boots')] }), 0);
  const p = C.heelPose(0.1);
  assert.equal(p.lift, 0.1);
  assert.ok(p.pitch > 0.6 && p.pitch < 0.8, `pitched ${p.pitch} rad`);
  assert.notEqual(C.garmentKey(h), C.garmentKey({ ...h, heel: 0.03 }), 'its drape keyed by its heel');
  assert.equal(C.garmentKey(C.templateGarment('boots')), C.garmentKey(C.normalizeGarment({ t: 'boots' })));
});

test('long wavy hair: a style of its own, offered to the agents', () => {
  assert.ok(HAIR_STYLES.longWavy, 'in sim/groom.js HAIR_STYLES');
  assert.ok(LOOKS.hair.options.includes('longWavy'));
  assert.ok(HAIR_STYLES.longWavy.curl > HAIR_STYLES.longWoman.curl);
});

test('the gown\'s picture from the front read back: a mermaid gown with straps, a slit, a train, to the floor; heels; long wavy hair', () => {
  const { shaped, dressed, truth } = readOf({});
  assert.equal(shaped.looks.hair, 'longWavy');
  assert.equal(dressed.view, 'front');
  const g = dressed.garments.find((x) => x.t === 'gown');
  assert.ok(g, dressed.garments.map((x) => x.t).join(', '));
  assert.equal(g.object, 'kit/garments/dress');
  const st = g.style;
  assert.deepEqual([st.top, st.silhouette, st.length], [truth.style.top, truth.style.silhouette, truth.style.length]);
  assert.equal(st.slit?.side, truth.style.slit.side);
  near(st.slit.height, truth.style.slit.height, 0.08, 'the slit\'s top');
  assert.ok(st.train >= 0.25, `a train ${st.train}`);
  assert.equal(dressed.feet, 'heels');
  near(dressed.heel, truth.heel, 0.02, 'the heel');
  assert.equal(dressed.garments.find((x) => x.t === 'heels').col, S.SUBJECT_RULES.dress.gown.hiddenShoes, 'shoes under a gown to the floor in a plain colour');
  // straight long hair is not wavy
  assert.equal(readOf({ hair: 'long' }).shaped.looks.hair, 'long');
});

test('from the side and three quarters: the view read, the regions sized as from the front; a corset over a flared skirt, sandals', () => {
  const side = readOf({ view: 'side' });
  assert.equal(side.dressed.view, 'side');
  assert.equal(side.shaped.looks.hair, 'longWavy');
  const g = side.dressed.garments.find((x) => x.t === 'gown');
  assert.ok(g, side.dressed.garments.map((x) => x.t).join(', '));
  assert.deepEqual([g.style.silhouette, g.style.length], ['mermaid', 'floor']);
  near(g.style.train, side.truth.style.train, 0.15, 'its train behind her');
  const flared = readOf({ view: 'side', style: { top: 'strapless', silhouette: 'flared', length: 'floor' } }).dressed.garments.find((x) => x.t === 'gown').style;
  assert.deepEqual([flared.top, flared.silhouette, flared.train], ['strapless', 'flared', 0]);
  const tq = readOf({ view: 'threeQuarter', shoes: 'sandals', style: { top: 'strapless', silhouette: 'flared', length: 'calf', bodice: 'corset' } });
  assert.equal(tq.dressed.view, 'threeQuarter');
  assert.deepEqual(tq.dressed.garments.map((x) => x.t), ['corset', 'skirt', 'sandals']);
  const sk = tq.dressed.garments.find((x) => x.t === 'skirt').style;
  assert.deepEqual([sk.top, sk.silhouette, sk.length], ['none', 'flared', 'calf']);
  near(tq.dressed.heel, tq.truth.heel, 0.02, 'the sandals\' heel');
});

test('a picture with a background: the subject cut out first onto white, then read as on white', () => {
  const plain = gownPicture({ style: { top: 'sleeves', silhouette: 'fitted', length: 'knee' } });
  const bg = readOf({ background: true, style: { top: 'sleeves', silhouette: 'fitted', length: 'knee' } });
  assert.equal(bg.cut.cut, true);
  assert.ok(bg.cut.share > 0.7, `${bg.cut.share} taken away (the wall, the window, the floor)`);
  // the cut-out is the subject as drawn on white, near enough
  let same = 0, all = 0;
  for (let i = 0; i < plain.px.data.length; i += 4 * 7) {
    all++;
    if (Math.abs(plain.px.data[i] - bg.px.data[i]) + Math.abs(plain.px.data[i + 1] - bg.px.data[i + 1]) + Math.abs(plain.px.data[i + 2] - bg.px.data[i + 2]) < 30) same++;
  }
  assert.ok(same / all > 0.97, `${same / all} of the pixels as on white`);
  const st = bg.dressed.garments.find((x) => x.t === 'gown').style;
  assert.deepEqual([st.top, st.silhouette, st.length, st.slit], ['sleeves', 'fitted', 'knee', null]);
  // on white already: not cut
  const w = S.backgroundCut(S.mockPicture().px);
  assert.equal(w.cut, false);
});

test('her agent: her stature less her heel, the gown\'s style and the shoes\' heel in her clothes', () => {
  const { shaped, dressed } = readOf({});
  const over = S.personOver(shaped, dressed, { blankLooks: BLANK_PERSON.looks, sexAge: { sex: 'female', ageYears: 30 } });
  const a = blankPerson(over);
  near(stature(a.body), stature(shaped.body) - dressed.heel, 0.01, 'her own stature');
  const cloth = C.normalizeCloth(a.looks.cloth);
  const gown = cloth.g.find((g) => g.t === 'gown');
  assert.ok(gown.style.slit && gown.style.train > 0 && C.sewn(gown));
  near(C.heelOf(cloth), dressed.heel, 1e-6, 'the heel she stands on');
  assert.match(over.notes, /heels/);
});

test('legs under a skirt: by her proportions, the ankles where the shell shows them', () => {
  // a gown's shell: head, neck, trunk, arms, a cone of cloth (to the floor, or to the knee over two shins)
  const shell = (knee) => {
    const p = [];
    const ring = (y, rx, rz, cx = 0, n = 24) => {
      for (let i = 0; i < n; i++) p.push(cx + rx * Math.cos((i / n) * 2 * Math.PI), y, rz * Math.sin((i / n) * 2 * Math.PI));
    };
    for (let y = 1.55; y <= 1.75; y += 0.02) ring(y, 0.08, 0.09);
    for (let y = 1.45; y < 1.55; y += 0.02) ring(y, 0.06, 0.06);
    for (let y = 1.0; y < 1.45; y += 0.02) ring(y, 0.17, 0.11);
    for (const s of [-1, 1]) for (let y = 0.8; y < 1.42; y += 0.02) ring(y, 0.04, 0.04, s * 0.23, 8);
    const hem = knee ? 0.48 : 0;
    for (let y = hem; y < 1.0; y += 0.02) ring(y, 0.18 + ((1 - y) / (1 - hem)) * (knee ? 0.02 : 0.2), 0.13 + ((1 - y) / (1 - hem)) * (knee ? 0.02 : 0.15));
    if (knee) for (const s of [-1, 1]) for (let y = 0; y < hem + 0.02; y += 0.02) ring(y, 0.045, 0.05, s * 0.1, 10);
    return new Float32Array(p);
  };
  for (const knee of [false, true]) {
    const pos = shell(knee);
    const { size } = sizeStep(pos, undefined, 1.7, { forward: '+z' });
    const r = rigStep(pos, size, undefined, { skirt: { heel: 0.08 } });
    assert.ok(r.step.ok, r.step.checks.filter((c) => !c.ok).map((c) => c.name).join('; '));
    const { rig } = r.rigged, B = rig.bones, H = rig.height, L = readRules().rig.skirtLegs;
    assert.equal(rig.legs, 'skirt');
    assert.equal(rig.seenAnkles, knee, knee ? 'its shins below the hem seen' : 'a gown to the floor: none seen');
    near(B.thighL[1], L.hips * (H - 0.08) + 0.08, 0.005, 'the hips by her proportions, on the heel');
    near(B.shinL[1], L.knees * (H - 0.08) + 0.08, 0.005, 'the knees');
    near(B.footL[1], L.ankles * (H - 0.08) + 0.08, 0.005, 'the ankles over the heel');
    assert.ok(rig.ends.toeL[1] < B.footL[1] && rig.ends.toeL[2] > B.footL[2], 'the toes down on the floor ahead');
    if (knee) near(Math.abs(B.footL[0] - B.footR[0]), 0.2 * size.scale, 0.02, 'the ankles where its shins are');
    assert.ok(r.step.checks.some((c) => /under the skirt/.test(c.name)));
  }
});

test('the edits: a gown\'s style and a shoe\'s heel set by hand; a long skirt or gown says her legs are under it', () => {
  const g = PR.garmentOf({ t: 'gown', col: '#112233', length: 'calf', top: 'strapless', slit: { side: 'R', height: 0.7 } });
  assert.deepEqual([g.style.top, g.style.length, g.style.slit.side, g.length], ['strapless', 'calf', 'R', 'calf']);
  assert.equal(PR.garmentOf({ t: 'heels', heel: 0.11 }).heel, 0.11);
  assert.equal(PR.garmentOf({ t: 'sandals' }).heel, GARMENTS.gown.heels.sandalHeel, 'a sandal\'s heel by default');
  const E = PR.normalizeEdits({ garments: [{ t: 'gown', style: { silhouette: 'mermaid', train: 0.4 } }, { t: 'heels', heel: 0.09 }] });
  assert.equal(E.garments[0].style.train, 0.4);
  assert.deepEqual(PR.skirtOf(E), { heel: 0.09, length: 'floor' });
  assert.equal(PR.skirtOf({ garments: [PR.garmentOf({ t: 'skirt', length: 'knee' })] }), null, 'a knee skirt: her legs fitted as they are');
  const rec = { garmentsEdited: true, garments: [{ t: 'gown', col: '#112233', cut: 'fitted', length: 'floor', style: { top: 'straps' } }, { t: 'heels', col: '#000000', cut: 'fitted', length: 'ankle', heel: 0.07 }] };
  const out = PR.editsOf(rec);
  assert.deepEqual(PR.normalizeEdits(out).garments.map((x) => [x.t, x.style?.top ?? x.heel]), [['gown', 'straps'], ['heels', 0.07]]);
});

test('the script with the gown\'s test picture: --mock-picture, its background cut out, the steps passing; then --from dress with a gown set by hand', async () => {
  assert.equal(parseArgs(['--mock', '--mock-picture', 'gown-side', '--out', 'x']).mockPicture, 'gown-side');
  assert.throws(() => parseArgs(['--mock-picture', 'nope']), /--mock-picture/);
  assert.throws(() => parseArgs(['--mock-picture', 'gown', '--picture', 'a.png']), /not both/);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'moge-gown-'));
  try {
    const dir = path.join(out, 'run');
    const r = await runPipeline({ mock: true, shots: false, mockPicture: 'gown-bg', out: dir }, { shots: null, log: () => {} });
    assert.ok(r.ok, JSON.stringify(r.record.steps.filter((s) => !s.ok).map((s) => s.id)));
    assert.ok(fs.existsSync(path.join(dir, 'input-cutout.png')), 'the cut-out kept');
    assert.match(r.record.steps[0].numbers.background, /cut out/);
    const dress = r.record.steps.find((s) => s.id === 'dress');
    assert.match(dress.numbers.garments.join(' '), /gown .* knee \(sleeves, fitted\)/);
    // the editor's garments: a mermaid gown with a train and heels; carried on from the dress step
    fs.mkdirSync(path.join(dir, 'edits'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'edits', 'edits.json'), JSON.stringify({ garments: [{ t: 'gown', col: '#7a1f3d', style: { silhouette: 'mermaid', length: 'floor', train: 0.6 } }, { t: 'heels', col: '#111111', heel: 0.09 }] }));
    const r2 = await runPipeline({ mock: true, shots: false, from: 'dress', out: dir }, { shots: null, log: () => {} });
    assert.ok(r2.ok, JSON.stringify(r2.record.steps.filter((s) => !s.ok).map((s) => s.id)));
    const agent = JSON.parse(fs.readFileSync(path.join(dir, 'person.agent.json'), 'utf8')).agents[0];
    const cloth = C.normalizeCloth(agent.looks.cloth);
    assert.deepEqual(cloth.g.map((g) => g.t), ['gown', 'heels']);
    assert.equal(cloth.g[0].style.train, 0.6);
    assert.equal(C.heelOf(cloth), 0.09);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('legs hidden under a floor-length gown: still a whole person (the user\'s generated gown picture\'s landmarks), her legs recorded as hidden', async () => {
  // (the Pose Landmarker's numbers on that picture, copied; not the picture: [x, y, visibility] in its box)
  const L = { 0: [0.524, 0.127, 1], 11: [0.478, 0.196, 0.999], 12: [0.461, 0.191, 1], 23: [0.473, 0.432, 0.994], 24: [0.494, 0.43, 0.997], 25: [0.473, 0.623, 0.063], 26: [0.564, 0.636, 0.353], 27: [0.446, 0.802, 0.089], 28: [0.56, 0.86, 0.371], 29: [0.423, 0.833, 0.176], 30: [0.528, 0.899, 0.491], 31: [0.524, 0.835, 0.171], 32: [0.633, 0.886, 0.454] };
  const pose = { lm: Array.from({ length: 33 }, (_, i) => L[i] ?? [0.5, 0.3, 0.9]), box: [0, 0, 1, 1], aspect: 0.671 };
  const { wholeBody } = await import('../src/objects/photoPose.js');
  assert.equal(wholeBody(pose), false, 'not sure of a knee or an ankle on either side');
  const c = S.classifySubject({ pose, shape: null });
  assert.equal(c.kind, 'person');
  assert.equal(c.found.legsHidden, true);
  assert.match(c.found.why, /legs hidden/);
  // not a person: the ankles above the knees, or the shoulders unsure
  const bad = structuredClone(pose);
  bad.lm[27] = [0.446, 0.5, 0.09];
  assert.equal(S.classifySubject({ pose: bad, shape: null }).kind, 'object');
  const unsure = structuredClone(pose);
  unsure.lm[11][2] = 0.4;
  assert.equal(S.hiddenLegs(unsure).ok, false);
  // with the picture's pixels: the subject must reach down to her ankles (the gown's test picture, her pose so placed)
  const g = gownPicture({});
  const gp = structuredClone(g.pose);
  for (const i of [25, 26, 27, 28]) gp.lm[i][2] = 0.1;
  assert.equal(S.hiddenLegs(gp, g.px).ok, true);
  const cropped = { ...g.px, data: g.px.data.slice() };
  for (let y = Math.round(g.px.h * 0.7); y < g.px.h; y++) cropped.data.fill(255, y * g.px.w * 4, (y + 1) * g.px.w * 4);
  assert.equal(S.hiddenLegs(gp, cropped).ok, false, 'cut off above her ankles');
});

test('a run whose person is not found says what it made, and how to make it a person', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'moge-gown-obj-'));
  try {
    const dir = path.join(out, 'run');
    const lines = [];
    // (her pose with the shoulders unsure: no whole person)
    const shots = null;
    const r = await runPipeline({ mock: true, shots: false, mockPicture: 'gown', out: dir }, { shots, log: (t) => lines.push(t), poseOver: (p) => ((p.lm[11][2] = 0.2), (p.lm[25][2] = p.lm[26][2] = p.lm[27][2] = p.lm[28][2] = 0.1), p) });
    const last = lines.find((l) => /made:/.test(l));
    assert.ok(last, lines.slice(-3).join(' | '));
    assert.notEqual(r.record.subject.kind, 'person');
    assert.match(last, /^STEPS PASS: .* made: (an object|an animal .*), not a person — the picture's person not found/);
    const fix = JSON.parse(fs.readFileSync(path.join(dir, 'fix.json'), 'utf8'));
    assert.equal(fix.step, 'subject');
    assert.match(fix.where, /What the picture shows/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
