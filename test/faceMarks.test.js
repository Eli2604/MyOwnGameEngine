import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// FEAT-476, WP-FACEMARKS (round 436): close combat's marks on the face (the user, 2026-12-30: "have on the head nose bleed,
// bleeding lip and bruised eye as temporary effects that can be applied when close up, which trigger as result of close
// combat"): a nosebleed, a split lip and a black eye as data (src/files/rules/faceMarks.json), set by a blow to the head or a
// fall on the face (sim/faceMarks.js, kept on the person and in his looks), drawn up close only through the skin's slots, the
// trace map's blood and his own head's swelling (operator/faceMarksFig.js): no skin shader code added.

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const F = await import('../src/sim/faceMarks.js');
const { FACE_MARKS, FACE_MARK_KINDS, faceBlow, fallOnFace, faceMarksOf, healFaceMarks, markStage, normalizeFaceMarks, parseFaceMarks, faceMarksToLooks } = F;
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const seq = (...v) => {
  let i = 0;
  return () => v[i++ % v.length];
};

test('the rules: three kinds, each its own heal time; thresholds by kind; the swelling gone before the mark is', () => {
  assert.deepEqual(FACE_MARK_KINDS.sort(), ['blackEye', 'nosebleed', 'splitLip']);
  for (const k of FACE_MARK_KINDS) {
    const K = FACE_MARKS.kinds[k];
    assert.ok(K.healS > 0 && K.label, k);
    assert.ok(K.swell.end <= K.healS, `${k}: its swelling ends by its heal`);
    assert.ok(FACE_MARKS.blows.min[k] > 0, k);
  }
  assert.ok(FACE_MARKS.kinds.nosebleed.healS < FACE_MARKS.kinds.splitLip.healS && FACE_MARKS.kinds.splitLip.healS < FACE_MARKS.kinds.blackEye.healS, 'a nosebleed goes first, a black eye last');
  assert.ok(Number.isInteger(FACE_MARKS.lod.slots));
});

test('a blow to the head: too soft none; hard enough a mark by where it lands; the same kind and side kept once, the newer', () => {
  const e = {};
  assert.equal(faceBlow(e, { move: 'jab', force: 3, rand: () => 0 }), null, 'under every kind\'s min');
  const m = faceBlow(e, { spot: 'eye', force: 15, t: 10, rand: () => 0, side: 'R' });
  assert.equal(m.kind, 'blackEye');
  assert.equal(m.side, 'R');
  assert.ok(m.sev >= FACE_MARKS.blows.sevMin && m.sev <= 1);
  faceBlow(e, { spot: 'eye', force: 20, t: 20, rand: () => 0, side: 'R' });
  assert.equal(e.faceMarks.length, 1, 'one per kind and side');
  assert.equal(e.faceMarks[0].t, 20);
  assert.equal(e.faceMarks[0].sev, 1);
  assert.equal(faceBlow(e, { spot: 'nose', force: 5.5, rand: () => 0.99 }), null, 'by chance none near the min');
  assert.equal(faceBlow({ dead: true }, { spot: 'nose', force: 20, rand: () => 0 }), null, 'a dead man none');
  // (the move's spots: an uppercut never the eye)
  const u = {};
  for (let i = 0; i < 60; i++) faceBlow(u, { move: 'uppercut', force: 20, t: i });
  assert.ok(u.faceMarks.every((q) => q.kind !== 'blackEye'), 'an uppercut lands on the nose or the mouth');
  // (an elbow or a head butt by its name)
  const h = {};
  faceBlow(h, { move: 'headButtStrike', force: 20, rand: seq(0.05, 0, 0.2) });
  assert.equal(h.faceMarks[0].kind, 'nosebleed');
});

test('its own random stream: a blow never takes from the simulation\'s (the fights play as before)', async () => {
  const { seedSim, simRandom } = await import('../src/sim/rng.js');
  seedSim(5);
  const a = [simRandom(), simRandom()];
  seedSim(5);
  simRandom();
  for (let i = 0; i < 20; i++) faceBlow({}, { move: 'cross', force: 15 });
  assert.equal(simRandom(), a[1]);
});

test('set by close combat: ai/melee.js applyMelee (unblocked head blows), sim/closeCombat.js landClose, a fall on the face', async () => {
  const { applyMelee, MELEE } = await import('../src/ai/melee.js');
  let n = 0, nb = 0;
  for (let i = 0; i < 60; i++) {
    const d = { p: [0, 0, 0], health: 1e9 };
    applyMelee(d, { hit: true, kind: 'uppercut', zone: 'head', dmg: 0, stun: 0.1, react: null }, i);
    n += d.faceMarks?.length ?? 0;
    const b = { p: [0, 0, 0], health: 1e9 };
    applyMelee(b, { hit: true, kind: 'uppercut', zone: 'head', blocked: true, dmg: 0, stun: 0.1, react: null }, i);
    nb += b.faceMarks?.length ?? 0;
    const t = { p: [0, 0, 0], health: 1e9 };
    applyMelee(t, { hit: true, kind: 'uppercut', zone: 'torso', dmg: 0, stun: 0.1, react: null }, i);
    nb += t.faceMarks?.length ?? 0;
  }
  assert.ok(MELEE.uppercut.dmg >= FACE_MARKS.blows.min.splitLip);
  assert.ok(n > 10, `uppercuts to the face mark him (${n} of 60)`);
  assert.equal(nb, 0, 'a blocked blow or one to the body none');
  assert.match(read('src/sim/closeCombat.js'), /faceBlow\(def, \{ move: res\.kind/);
  assert.match(read('src/sim/flung.js'), /h\.part === 'head' && h\.kind === 'fall'[^\n]*fallOnFace\(m, \{ v, t \}\)/);
  assert.equal(fallOnFace({}, { v: 1.5, rand: () => 0 }), null, 'a soft landing none');
  assert.ok(fallOnFace({}, { v: 6, rand: () => 0 }), 'a hard fall on the face one');
});

test('its stage by time: the nosebleed flows then stops, dries and fades; the split lip closes; the black eye red-purple to yellow-green, the lid shut while swollen', () => {
  const nb = (age) => markStage({ kind: 'nosebleed', sev: 1, age });
  assert.equal(nb(0).flow, 1);
  assert.equal(nb(0.2).flow, 0, 'stopped by then (bleedS)');
  assert.ok(nb(0.05).dry > nb(0).dry && nb(0.3).dry === 1);
  assert.equal(nb(0.2).blood, 1);
  assert.ok(nb(0.7).blood < 0.6 && nb(0.99).blood < 0.01, 'faded by its heal');
  const sl = (age) => markStage({ kind: 'splitLip', sev: 1, age });
  assert.ok(sl(0).fresh === 1 && sl(0.3).fresh < 0.5 && sl(0.6).fresh === 0);
  assert.ok(sl(0.001).blood > 0.9 && sl(0.05).blood === 0, 'its blood gone in hours');
  assert.ok(sl(0.1).swell > 0.9 && sl(0.9).swell === 0);
  const be = (age, sev = 1) => markStage({ kind: 'blackEye', sev, age });
  assert.equal(be(0.4).bruiseAge, 0.4, 'the bruise slot\'s age: its colour');
  assert.ok(be(0.05).lid === FACE_MARKS.kinds.blackEye.lid.max && be(0.05, 0.5).lid < be(0.05).lid, 'the lid by the swelling and how bad');
  assert.equal(be(0).lid, 0, 'not swollen the moment it lands');
  assert.equal(be(0.6).lid, 0);
});

test('his marks now: the sim\'s by time and his looks\' by age; the same array while nothing moved a step; healed ones gone', () => {
  const e = { faceMarks: [{ kind: 'nosebleed', side: 'L', sev: 1, t: 100 }], looks: { faceMarks: [{ kind: 'blackEye', side: 'R', sev: 0.5, age: 0.2 }, { kind: 'nosebleed', side: 'L', sev: 0.2, age: 0.5 }] } };
  const a = faceMarksOf(e, 110);
  assert.equal(a.length, 2, 'the sim\'s nosebleed over his looks\' of the same kind and side');
  assert.equal(a.find((m) => m.kind === 'nosebleed').s, 10);
  assert.equal(a.find((m) => m.kind === 'blackEye').age, 0.2);
  assert.equal(faceMarksOf(e, 110.5), a, 'the same array');
  assert.notEqual(faceMarksOf(e, 200), a, 'a step of its flow later another');
  const later = faceMarksOf(e, 100 + FACE_MARKS.kinds.nosebleed.healS + 1);
  assert.equal(later.find((m) => m.kind === 'nosebleed').sev, 0.2, 'the sim\'s healed: his looks\' shows');
  assert.equal(healFaceMarks(e, 100 + FACE_MARKS.kinds.nosebleed.healS + 1), 0);
  assert.equal(e.faceMarks, null);
  assert.equal(faceMarksOf({}, 0).length, 0);
  const s = { faceMarks: [{ kind: 'splitLip', side: 'R', sev: 0.7, t: 0 }] };
  assert.deepEqual(faceMarksToLooks(s, FACE_MARKS.kinds.splitLip.healS / 4), [{ kind: 'splitLip', side: 'R', sev: 0.7, age: 0.25 }], 'saved with the look');
});

test('looks\' marks checked; a link\'s text parsed', () => {
  assert.equal(normalizeFaceMarks(null), null);
  assert.equal(normalizeFaceMarks([{ kind: 'wart' }]), null);
  assert.deepEqual(normalizeFaceMarks([{ kind: 'blackEye', side: 'X', age: 2, sev: -1 }, { kind: 'blackEye', side: 'L', age: 0.1 }]), [{ kind: 'blackEye', side: 'L', sev: 1, age: 0.1 }]);
  assert.deepEqual(parseFaceMarks('nosebleed:0.02,blackEye:R:0.1:0.6,splitLip:R,bogus:1'), [
    { kind: 'nosebleed', side: 'L', sev: 1, age: 0.02 },
    { kind: 'blackEye', side: 'R', sev: 0.6, age: 0.1 },
    { kind: 'splitLip', side: 'R', sev: 1, age: 0 },
  ]);
});

test('drawn: the skin\'s slots (a black eye a bruise, a split lip a wound) close up only; the lids by the black eye', async () => {
  const { faceMarkSlots, faceMarkLids, faceMarksBleed } = await import('../src/operator/faceMarksFig.js');
  const marks = faceMarksOf({ looks: { faceMarks: parseFaceMarks('blackEye:L:0.2,splitLip:R:0.1,nosebleed:0.01') } }, 0);
  const S = faceMarkSlots({ rung: 0 }, marks);
  assert.equal(S.length, 3, 'the nosebleed is blood only; the split lip a wound and, while it swells, its tint (WP-FACEMARKS2)');
  const tint = S[2];
  assert.ok(tint[0][3] < 0 && -tint[0][3] <= FACE_MARKS.kinds.splitLip.tint.radius + 1e-9 && tint[1][3] < 0.5, 'the lip round the cut a small, fresh bruise, last (the slots are four)');
  const bruise = S.find((s) => s[0][3] < 0), wound = S.find((s) => s[0][3] > 0);
  assert.ok(bruise && Math.abs(bruise[1][3] - 0.2) < 1e-9, 'a bruise: width < 0, its age');
  assert.ok(wound && wound[1][3] > 0.02 && wound[1][3] <= 1, 'a wound: its freshness');
  assert.ok(Math.hypot(wound[1][0] - wound[0][0], wound[1][1] - wound[0][1], wound[1][2] - wound[0][2]) < 0.012, 'a small cut');
  assert.ok(bruise[0][1] > wound[0][1] + 0.04, 'the eye above the mouth');
  assert.deepEqual(faceMarkSlots({ rung: FACE_MARKS.lod.slots + 1 }, marks), [], 'none further out');
  assert.deepEqual(faceMarkLids(faceMarksOf({ looks: { faceMarks: parseFaceMarks('blackEye:R:0.05') } }, 0)), [0, FACE_MARKS.kinds.blackEye.lid.max]);
  assert.ok(faceMarksBleed(marks));
  assert.ok(!faceMarksBleed(faceMarksOf({ looks: { faceMarks: parseFaceMarks('blackEye:L:0.2,nosebleed:0.99') } }, 0)));
});

test('the blood on his trace map: painted at its stage, the nosebleed\'s drops while it flows, faded when it moved on', async () => {
  const { TraceMap, regionAt, fromHead } = await import('../src/sim/traceMap.js');
  const { faceMarksOn } = await import('../src/operator/faceMarksFig.js');
  const map = new TraceMap(64, {});
  const fig = { traces: { map }, rung: 0 };
  const stain = () => map.St.reduce((a, v) => a + v, 0);
  const at = (age) => faceMarksOf({ looks: { faceMarks: [{ kind: 'nosebleed', side: 'L', sev: 1, age }] } }, 0);
  assert.equal(regionAt(fromHead(FACE_MARKS.kinds.nosebleed.nostril)), 0, 'the nostril on the head\'s tile');
  assert.ok(faceMarksOn(fig, at(0.01), 0, { lean: 0 }));
  const s0 = stain();
  assert.ok(s0 > 0, 'painted');
  for (let t = 0.5; t < 20; t += 0.5) faceMarksOn(fig, at(0.01), t, { lean: 1 });
  assert.ok(stain() > s0, 'drops while it flows');
  faceMarksOn(fig, at(0.97), 30);
  assert.ok(stain() < s0 * 0.2, 'faded near its heal');
  faceMarksOn(fig, [], 31);
  assert.ok(stain() < 1e-6 || stain() < s0 * 0.05, 'gone with the marks');
  assert.equal(faceMarksOn({ rung: 0 }, at(0), 0), false, 'nothing without a map');
  // (TraceMap.fade alone)
  const m2 = new TraceMap(64, {}), p = fromHead([0, -0.06, 0.11]);
  m2.splat(0, p, { fluid: 'blood', amount: 0.6, radius: 0.006 });
  const before = m2.St.reduce((a, v) => a + v, 0);
  assert.ok(m2.fade(p, 0.02, 1, 0) > 0 && m2.St.reduce((a, v) => a + v, 0) < before * 0.01);
});

test('WP-FACEMARKS2: the fresh blood painted bright red and kept fresh, dried at its stage; the split lip a thin cut', async () => {
  const { TraceMap, fromHead } = await import('../src/sim/traceMap.js');
  const { faceMarksOn, faceMarkSlots } = await import('../src/operator/faceMarksFig.js');
  const marksAt = (text) => faceMarksOf({ looks: { faceMarks: parseFaceMarks(text) } }, 0);
  const map = new TraceMap(128, {});
  const fig = { traces: { map }, rung: 0 };
  const fresh = marksAt('nosebleed:L:0.01,splitLip:R:0.002');
  assert.ok(faceMarksOn(fig, fresh, 0, { lean: 0 }));
  const nb = map.faceBlood.held.find((h) => h.kind === 'nosebleed');
  assert.ok(nb && nb.g.length >= 6, 'the streak: texels from the nostril down');
  const top = Math.max(...Array.from(nb.g, (g) => map.St[g]));
  assert.ok(top > 0.6, 'strong, not a faint film (it was ~0.15): ' + top);
  const gTop = nb.g.find((g) => map.St[g] === top);
  assert.ok(map.C[gTop * 3] > 0.4 && map.C[gTop * 3 + 1] < 0.06, 'bright red');
  // the streak reaches the chin at full severity
  const ys = Array.from(nb.g, (g) => map.L.P[(g % map.L.NN) * 3 + 1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.05, 'from the nostril to the chin');
  for (let t = 0; t < 120; t += 0.1) (faceMarksOn(fig, fresh, t, { lean: 0 }), map.step(0.1));
  assert.ok(Math.max(...Array.from(nb.g, (g) => (map.St[g] > 0.05 ? map.Ag[g] : 0))) < 0.15, 'still fresh after two minutes: kept at its stage, not the map\'s own drying');
  // aged: dried, darker colour
  faceMarksOn(fig, marksAt('nosebleed:L:0.3'), 130);
  const nb2 = map.faceBlood.held.find((h) => h.kind === 'nosebleed');
  const g2 = nb2.g.reduce((a, g) => (map.St[g] > map.St[a] ? g : a), nb2.g[0]);
  assert.ok(map.Ag[g2] > 0.9 && map.C[g2 * 3] < 0.45 && map.C[g2 * 3 + 1] > 0.05, 'dried: brown-red');
  faceMarksOn(fig, [], 131);
  assert.ok(Array.from(nb2.g).every((g) => map.St[g] < 1e-6), 'wiped with the marks');
  // the split lip: a thin cut
  const S = faceMarkSlots({ rung: 0 }, marksAt('splitLip:R:0.002'));
  assert.ok(S[0][0][3] > 0 && S[0][0][3] <= 0.001, 'thin: a split, not a band');
  assert.ok(Math.hypot(S[0][1][0] - S[0][0][0], S[0][1][1] - S[0][0][1], S[0][1][2] - S[0][0][2]) < 0.008, 'short');
  // (TraceMap.paint, keepDry, wipe alone)
  const m3 = new TraceMap(128, {}), p = fromHead([0, -0.06, 0.11]), out = [];
  assert.ok(m3.paint(0, p, { stain: 0.9, radius: 0.005, dry: 0.2, out }) > 0 && out.length > 0);
  assert.ok(Math.max(...out.map((g) => m3.St[g])) > 0.4 && out.every((g) => Math.abs(m3.Ag[g] - 0.2) < 1e-6 || m3.St[g] === 0));
  assert.ok(m3.keepDry(out, 0.8) > 0 && out.every((g) => !(m3.St[g] > 0) || Math.abs(m3.Ag[g] - 0.8) < 1e-6));
  assert.ok(m3.wipe(out) > 0 && out.every((g) => m3.St[g] === 0));
});

test('WP-FACEMARKS3: the fresh blood bright arterial red, painted with a soft brush (no grain, a film not runs), darkening to dried', async () => {
  const { TraceMap, fromHead } = await import('../src/sim/traceMap.js');
  const { faceMarksOn, stageColour } = await import('../src/operator/faceMarksFig.js');
  const P = FACE_MARKS.paint;
  // the colour: linear red near the skin's own (the shader multiplies it over the skin × 2.6), its green and blue tiny
  const lin = (c) => Math.pow(c, 2.2);
  const f = stageColour(0.06);
  assert.ok(lin(f[0]) > 0.35 && f[1] < 0.06 && f[2] < 0.06, 'fresh: bright, saturated red ' + f);
  const d = stageColour(1);
  assert.deepEqual(d.map((x) => +x.toFixed(4)), P.dried, 'dried: the rules\' brown');
  assert.ok(stageColour(0.5)[0] < f[0] && stageColour(0.5)[0] > d[0], 'darkening over its stages');
  // the brush: soft (a bell, no random share), the same stain each time; its liquid a film up to flow
  const m = new TraceMap(256, {}), p = fromHead([0.006, -0.05, 0.112]);
  const a = [], b = [];
  m.paint(0, p, { stain: 0.9, radius: 0.0035, soft: P.soft, minTexels: P.minTexels, grain: 0, flow: 0.05, out: a });
  const v1 = a.map((g) => m.St[g]);
  m.wipe(a);
  m.paint(0, p, { stain: 0.9, radius: 0.0035, soft: P.soft, minTexels: P.minTexels, grain: 0, flow: 0.05, out: b });
  assert.deepEqual(b.map((g) => m.St[g]), v1, 'no grain: the same each time');
  assert.ok(a.length >= 9, 'spread over several texels (smooth under bilinear filtering): ' + a.length);
  assert.ok(Math.max(...v1) > 0.6, 'its middle strong');
  m.paint(0, p, { stain: 0.9, radius: 0.0035, soft: P.soft, minTexels: P.minTexels, grain: 0, flow: 0.05 });
  assert.ok(b.every((g) => m.F[g] <= 0.05 + 1e-9), 'a film up to flow, not added up');
  // on his face: the streak's colour the fresh red
  const map = new TraceMap(256, {}), fig = { traces: { map }, rung: 0 };
  faceMarksOn(fig, faceMarksOf({ looks: { faceMarks: parseFaceMarks('nosebleed:L:0.01') } }, 0), 0, { lean: 0 });
  const nb = map.faceBlood.held.find((h) => h.kind === 'nosebleed');
  const gTop = nb.g.reduce((x, g) => (map.St[g] > map.St[x] ? g : x), nb.g[0]);
  assert.ok(lin(map.C[gTop * 3]) > 0.35 && map.C[gTop * 3 + 1] < 0.06, 'the streak bright red');
});

test('the swelling on his own moving ICT head: the black eye\'s lids forward, nothing at the other eye; off again exactly', async () => {
  const { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } = await import('../src/operator/ictHead.js');
  const { FaceSwell, faceSwellStep } = await import('../src/operator/faceMarksFig.js');
  const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
  const BIN = readFileSync(new URL('head.bin', DIR));
  const D = setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const H = ictShape(D, ictCoeffs(D, null)), P0 = headToFigure(H, D.n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P0.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(D.n * 3).fill(0.5), 3));
  const head = { D, H, P0, skinEnd: skinEndOf(D), geometry: g };
  const near = (x, y) => {
    let bi = -1, bz = -1;
    for (let i = 0; i < 9409; i++) if ((H[i * 3] - x) ** 2 + (H[i * 3 + 1] - y) ** 2 < 4e-6 && H[i * 3 + 2] > bz) (bz = H[i * 3 + 2]), (bi = i);
    return bi;
  };
  const lidL = near(0.031, 0.005), lidR = near(-0.031, 0.005);
  const p = g.getAttribute('position').array, moved = (i) => Math.hypot(p[i * 3] - P0[i * 3], p[i * 3 + 1] - P0[i * 3 + 1], p[i * 3 + 2] - P0[i * 3 + 2]);
  const S = new FaceSwell(head);
  assert.ok(S.set([{ kind: 'blackEye', side: 'L', k: 1 }], 'k'));
  assert.ok(moved(lidL) > 0.001, `his left lower lid swollen ${moved(lidL)}`);
  assert.ok(moved(lidR) < 1e-5, 'his right eye not');
  S.set([{ kind: 'blackEye', side: 'R', k: 1 }], 'k2');
  assert.ok(moved(lidR) > 0.001 && moved(lidL) < 1e-5, 'his right, mirrored');
  S.dispose();
  let worst = 0;
  for (let i = 0; i < D.n * 3; i++) worst = Math.max(worst, Math.abs(p[i] - P0[i]));
  assert.ok(worst < 1e-6, 'off again');
  // (faceSwellStep: by the figure's marks, nothing when they are the same)
  const fig = { ictHead: head, faceMarks: faceMarksOf({ looks: { faceMarks: parseFaceMarks('splitLip:L:0.05') } }, 0) };
  assert.ok(faceSwellStep(fig));
  assert.equal(faceSwellStep(fig), false);
  assert.ok(head.swell.idx.length > 0);
  fig.faceMarks = null;
  assert.ok(faceSwellStep(fig));
  assert.equal(head.swell, null);
});

test('wired, with no skin shader code: rig.js setLife, showBruises, updateFace; the mesh reset keeps the swelling; the Rig, human.html, the game', () => {
  const rig = read('src/operator/rig.js');
  assert.match(rig, /if \(s\.faceMarks\) this\.setFaceMarks\(s\.faceMarks\)/);
  assert.match(rig, /faceMarkSlots\(this, this\.faceMarks\)/);
  assert.match(rig, /faceSwellStep\(this\)/);
  assert.match(read('src/operator/faceAnim.js'), /faceMarks: faceMarksOf\(e, time\)/);
  assert.equal((read('src/operator/ictHead.js').match(/this\.swell\?\.reapply\(\)/g) ?? []).length, 2);
  assert.match(read('src/render/bodyWeatherFx.js'), /faceMarksOn\(f, faceMarksOf\(e, w\.time \?\? 0\)/);
  assert.match(read('src/rig/agentKitPanel.js'), /faceMarkAge:/);
  assert.match(read('human.html'), /lab\.faceMarks = /);
  const fig = read('src/operator/faceMarksFig.js');
  assert.doesNotMatch(fig, /onBeforeCompile|patchShader|GLSL|wgsl/i, 'no shader of its own');
  assert.match(read('src/operator/shader.js'), /'operator-v33'/, 'the program\'s key as it was');
  // (sim/ imports nothing of the render)
  const sim = read('src/sim/faceMarks.js');
  for (const m of sim.matchAll(/from '([^']+)'/g)) assert.doesNotMatch(m[1], /render|models|editor|ui|operator/, m[1]);
});
