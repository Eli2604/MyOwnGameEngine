import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parseIctHead, ictCoeffs, ictShape, ictWeights, ictCarries } from '../src/operator/ictHead.js';
import { FACE_IDENTITY, identitySliders, sliderModes, slidersFromIdentity, identitySummary, clampIdentity } from '../src/sim/faceIdentity.js';
import { FACE_FIELDS, normalizeFace } from '../src/sim/faceSculpt.js';
import { FaceAnim, LIFE, visemesOf, EXPRESSIONS } from '../src/operator/faceAnim.js';
import { eyeVertices } from '../src/operator/mhEyesTeeth.js';
import { fitEyesTeeth, ictToothRow, readIct } from '../tools/authoring/mhEyesTeeth.mjs';
import { readObj } from '../tools/authoring/mhBrowsLashes.mjs';
import { identityRules } from '../tools/authoring/faceIdentity.mjs';
import { parseArgs, farJobs, bakeFarFace, encodePng, presetCoeffs, PRESETS } from '../scripts/farFaceBake.mjs';
import { normalizeAgent } from '../src/ai/agents.js';
import { studioPlans, studioMethods } from '../src/editor/assistantStudio.js';

// FEAT-337 (AAA A5, WP-HEAD): the head of real proportions finished: the face sliders behind the identity modes through
// one rules file (the assistant's too), the 53 shapes as the face's life through one table, MakeHuman's CC0 eyes and teeth
// fitted to it, the far-face bake.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const MH = new URL('mh/', DIR);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength), { lashes: false });
const W = (F) => {
  const w = ictWeights(F, D);
  return (n) => w[D.byName[n]];
};

test('identity: the rules file is the head\'s fit; each slider moves its modes by its value, the rest stay the shader\'s', () => {
  assert.deepEqual(identityRules(META, FACE_IDENTITY).sliders, FACE_IDENTITY.sliders, 'faceIdentity.json as the tool writes it (node tools/authoring/faceIdentity.mjs)');
  const S = identitySliders();
  assert.deepEqual(S.sort(), ['chin', 'earsOut', 'ears', 'faceWidth', 'forehead', 'jaw', 'noseLength'].sort());
  // (WP-HEADID: the four the modes explain too little of are the head's shape modes now, headShape.json sliders: test/headId.test.js)
  for (const k of ['noseWidth', 'noseBridge', 'noseTip', 'cheekbones']) assert.equal(FACE_IDENTITY.sliders[k].modes, null, `${k}: no identity modes`);
  const base = ictCoeffs(D, null), H0 = ictShape(D, base);
  for (const k of S) {
    const M = new Map(sliderModes(k));
    assert.ok(M.size >= 20, `${k}: ${M.size} modes`);
    for (const v of [FACE_FIELDS[k].min, 0.5, FACE_FIELDS[k].max]) {
      const c = ictCoeffs(D, { [k]: v });
      for (let m = 0; m < D.identity.K; m++) {
        const want = clampIdentity(Float32Array.of(base[m] + v * (M.get(m) ?? 0)))[0];
        assert.ok(Math.abs(c[m] - want) < 1e-5, `${k} ${v}: mode ${m} ${c[m]} (want ${want})`);
        assert.ok(Math.abs(c[m]) <= FACE_IDENTITY.limit + 1e-6, `${k} ${v}: mode ${m} within the limit`);
      }
      // (the head moves: some vertex by a millimetre or more)
      const H = ictShape(D, c);
      let mx = 0;
      for (let i = 0; i < H.length; i++) mx = Math.max(mx, Math.abs(H[i] - H0[i]));
      assert.ok(mx > 0.0008 * Math.abs(v), `${k} ${v}: the head moved ${(mx * 1000).toFixed(1)} mm`);
    }
  }
  // (every slider at its end, with his own identity far out: still no coefficient past the limit)
  const all = Object.fromEntries(S.map((k) => [k, FACE_FIELDS[k].max]));
  const c = ictCoeffs(D, { ...all, ident: new Array(32).fill(3) });
  assert.ok(c.every((x) => Math.abs(x) <= FACE_IDENTITY.limit + 1e-6), 'clamped');
});

test('identity: the assistant\'s face values round-trip through the same mapping', async () => {
  const face = { jaw: 0.4, chin: -0.3, faceWidth: 0.25, ears: -0.5, earsOut: 0.6, forehead: 0.2, noseLength: -0.35 };
  const T = { lib: [normalizeAgent({ name: 'Ines', kind: 'human' })] };
  const r = await studioPlans.setAgentLooks.call({ ed: {} }, { name: 'Ines', looks: { face } }, T);
  const kept = normalizeFace(T.lib[0].looks.face);
  for (const [k, v] of Object.entries(face)) assert.equal(kept[k], v, k);
  assert.match(r.summary, /the head's identity: .*jaw 0\.4 \(\d+ modes\)/);
  // (the head's coefficients from his looks, then back to the sliders by the rules: the same values)
  const d = Array.from(ictCoeffs(D, kept)).map((x, m) => x - ictCoeffs(D, null)[m]);
  assert.deepEqual(slidersFromIdentity(d), Object.fromEntries(identitySliders().map((k) => [k, face[k] ?? 0])));
  // (what the assistant says each slider does is what the head does)
  const S = identitySummary(kept);
  for (const k of Object.keys(face)) {
    const [m, w] = S[k].top[0];
    assert.ok(Math.abs(w - face[k] * new Map(sliderModes(k)).get(m)) < 1e-3, `${k}: mode ${m}`);
  }
  // (listLooks names the sliders the identity carries and the limit)
  const L = await studioMethods.listLooks.call({ ed: {} });
  assert.deepEqual(Object.keys(L.face.identity.sliders).sort(), identitySliders().sort());
  assert.equal(L.face.identity.limit, FACE_IDENTITY.limit);
});

test('the face\'s life: the pose table gives the shapes the old mapping gave', () => {
  const F = { A: [0.6, 0.3, -0.2, 0.4], B: [0.5, -0.4, 0.7, 0.8], G: [0.3, -0.2, 0.6, 1], T: [0, 0, 0.4, 0.5], R: [0.2, 0.7, 0, 0] };
  const w = W(F), c = (v) => Math.max(0, Math.min(1, v));
  const jaw = 0.6 * 0.5;
  assert.ok(Math.abs(w('jawOpen') - jaw) < 1e-6);
  assert.ok(Math.abs(w('eyeBlink_L') - 0.3) < 1e-6 && w('eyeBlink_R') === 0);
  assert.ok(Math.abs(w('eyeWide_R') - c(0.2 / 0.3)) < 1e-6);
  assert.ok(Math.abs(w('browDown_L') - c(-0.5 + 0.2)) < 1e-6);
  assert.ok(Math.abs(w('noseSneer_L') - c((0.8 - 0.5) * 1.4)) < 1e-6);
  assert.ok(Math.abs(w('mouthStretch_R') - 0.28) < 1e-6);
  assert.ok(Math.abs(w('mouthClose') - Math.min(0.5, jaw)) < 1e-6);
  assert.ok(Math.abs(w('eyeLookOut_L') - 0.5) < 1e-6 && Math.abs(w('eyeLookDown_R') - 0.5) < 1e-6);
  assert.ok(Math.abs(w('mouthRollLower') - 0.7) < 1e-6);
  // (a bare pose: none of the speech's, emotions' or blink's own shapes)
  for (const n of ['mouthLowerDown_L', 'cheekRaiser_L', 'mouthShrugLower', 'mouthDimple_L', 'jawForward']) assert.equal(w(n), 0, n);
  // (every shape the table names is one of the head's)
  const names = new Set(D.exprs.map((e) => e.name));
  const has = (n) => names.has(n) || (names.has(n + '_L') && names.has(n + '_R'));
  for (const r of LIFE.pose) assert.ok(has(r.shape), r.shape);
  for (const V of [...Object.values(LIFE.visemes), ...Object.values(LIFE.emotions)]) for (const n of Object.keys(V.shapes)) assert.ok(has(n), n);
  assert.equal(D.exprs.length, 55, 'the 53 shapes (and its two jaw sides)');
});

test('the face\'s life over time: a blink shuts and opens the lids on time; a spoken word presses and opens the mouth; joy raises the cheeks', () => {
  const dt = 1 / 120;
  // a blink, started now
  const fa = new FaceAnim({ seed: 3 });
  fa.update(dt, 2);
  fa.blinkAt = 0;
  fa.blinkT = -1;
  const B = LIFE.blink, rows = [];
  for (let t = 0; t < 0.5; t += dt) {
    fa.update(dt, 2);
    const w = W(fa);
    rows.push({ t, blink: w('eyeBlink_L'), right: w('eyeBlink_R'), cheek: w('cheekSquint_L') });
  }
  const shut = rows.filter((r) => r.blink > 0.95);
  assert.ok(shut.length, 'shut');
  assert.ok(shut[0].t <= B.close + 2 * dt, `shut by ${shut[0].t.toFixed(3)} s`);
  assert.ok(shut.every((r) => Math.abs(r.right - r.blink) < 1e-6), 'both lids together');
  assert.ok(Math.max(...rows.map((r) => r.cheek)) >= B.shapes.cheekSquint * 0.9, 'the blink\'s own shapes with it');
  const open = rows.find((r) => r.t > shut.at(-1).t && r.blink < 0.05);
  assert.ok(open && open.t <= B.close + B.shut + B.open + 3 * dt, `open again by ${open?.t.toFixed(3)} s`);

  // a spoken word: "map": m (pressed), a (open), p (pressed)
  assert.deepEqual(visemesOf('map').map((v) => v.v), ['MBP', 'AA', 'MBP']);
  const sp = new FaceAnim({ seed: 5 });
  sp.speak('map', 0.6);
  const S = [];
  for (let t = 0; t < 0.7; t += dt) {
    sp.update(dt, 2);
    const w = W(sp);
    S.push({ t, press: w('mouthPress_L'), jaw: w('jawOpen'), lower: w('mouthLowerDown_L'), shrug: w('mouthShrugLower') });
  }
  const peak = (k, a, b) => S.filter((r) => r.t >= a && r.t < b).reduce((m, r) => (r[k] > m[k] ? r : m), { [k]: -1 });
  const k = sp.track.keys;
  const m1 = peak('press', 0, (k[0].t + k[1].t) / 2), a = peak('jaw', (k[0].t + k[1].t) / 2, (k[1].t + k[2].t) / 2), p = peak('press', (k[1].t + k[2].t) / 2, 0.7);
  assert.ok(m1.press > 0.5 && p.press > 0.5, `the lips pressed for m (${m1.press.toFixed(2)}) and p (${p.press.toFixed(2)})`);
  assert.ok(a.jaw > 0.2 && a.jaw > m1.jaw + 0.15 && a.jaw > p.jaw + 0.15, `the jaw open for a (${a.jaw.toFixed(2)})`);
  assert.ok(a.lower > 0.15, `the lower lip down on the vowel (the viseme's own shape: ${a.lower.toFixed(2)})`);
  assert.ok(m1.shrug > 0.1, 'the lips\' shrug on m');
  assert.ok(Math.abs(Math.abs(m1.t - k[0].t)) < 0.08 && Math.abs(a.t - k[1].t) < 0.08 && Math.abs(p.t - k[2].t) < 0.08, 'each at its time');
  // after the line: the mouth at rest
  for (let t = 0; t < 0.5; t += dt) sp.update(dt, 2);
  assert.ok(W(sp)('jawOpen') < 0.01 && W(sp)('mouthLowerDown_L') < 1e-6, 'at rest after');

  // joy and sadness: the cheeks raised, the chin up (the emotions' own shapes), eased in
  const e = new FaceAnim({ seed: 9 });
  e.setState('joy');
  e.update(0.05, 2);
  const early = W(e)('cheekRaiser_L');
  for (let t = 0; t < 1.5; t += dt) e.update(dt, 2);
  assert.ok(early < W(e)('cheekRaiser_L') && W(e)('cheekRaiser_L') > 0.5 && W(e)('mouthSmile_L') > 0.9, 'joy');
  e.setState({ sad: true });
  for (let t = 0; t < 1.5; t += dt) e.update(dt, 2);
  assert.ok(W(e)('cheekRaiser_L') < 0.05 && W(e)('mouthShrugLower') > 0.3 && W(e)('mouthFrown_L') > 0.5 && W(e)('browInnerUp_L') > 0.5, 'sad');
  assert.ok(EXPRESSIONS.sad && LIFE.emotions.sad, 'sad is one of the expressions');
});

test('MakeHuman\'s eyes sit in their sockets and its teeth inside the lips, at rest and with the mouth open', () => {
  const lic = readFileSync(new URL('LICENSE.txt', MH), 'utf8');
  assert.match(lic, /CC0 1\.0/);
  assert.match(lic, /a8bc2d54ff0ac92e78ff71431b1023eda42bf482/);
  const FIT = JSON.parse(readFileSync(new URL('fit.json', MH), 'utf8'));
  for (const f of [FIT.eyes.obj, FIT.eyes.texture, FIT.teeth.obj]) {
    assert.ok(existsSync(new URL(f, MH)), f);
    if (f.endsWith('.obj')) assert.match(readFileSync(new URL(f, MH), 'utf8'), /released as\s*#?\s*CC0/);
  }
  const objs = { eyes: readObj(readFileSync(new URL(FIT.eyes.obj, MH), 'utf8')), teeth: readObj(readFileSync(new URL(FIT.teeth.obj, MH), 'utf8')) };
  const sets = fitEyesTeeth(readIct(), FIT, objs);
  const file = JSON.parse(readFileSync(new URL('eyesTeeth.json', MH), 'utf8'));
  assert.deepEqual(file.sets.teeth.anchor, sets.teeth.anchor, 'eyesTeeth.json is what the tool makes of fit.json');
  assert.deepEqual(file.sets.eyes.local, sets.eyes.local);
  const P = D.pos;
  // the eyes: about the ICT eyeball's middle, its size; the cornea no more than a millimetre ahead of it; turned by the gaze
  const E = sets.eyes;
  for (const [s, name] of [[0, 'eyeL'], [1, 'eyeR']]) {
    // (its middle its box's: the drawing's, operator/mhEyesTeeth.js)
    const p = D.parts.find((q) => q.name === name), lo = [1, 1, 1], hi = [-1, -1, -1];
    let front = -Infinity, r = 0;
    for (let i = p.s; i < p.s + p.c; i++) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], P[i * 3 + k])), (hi[k] = Math.max(hi[k], P[i * 3 + k]));
    const c = lo.map((v, k) => (v + hi[k]) / 2);
    for (let i = p.s; i < p.s + p.c; i++) (front = Math.max(front, P[i * 3 + 2])), (r = Math.max(r, Math.hypot(P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2])));
    const ax = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const V = eyeVertices(E, [c, c], [ax, ax]);
    let mf = -Infinity, mr = 0;
    for (let i = 0; i < E.n; i++) if (E.side[i] === s) (mf = Math.max(mf, V[i * 3 + 2])), (mr = Math.max(mr, Math.hypot(V[i * 3] - c[0], V[i * 3 + 1] - c[1], V[i * 3 + 2] - c[2])));
    assert.ok(mr < r * 1.15, `${name}: within the socket (${(mr * 1000).toFixed(1)} mm of the ICT's ${(r * 1000).toFixed(1)})`);
    assert.ok(Math.abs(mf - front) < 0.001, `${name}: its front at the ICT eyeball's (${((mf - front) * 1000).toFixed(2)} mm)`);
    const Vg = eyeVertices(E, [c, c], [ax, ax], [0.3, 0]);
    const fx = (A) => {
      let b = -1;
      for (let i = 0; i < E.n; i++) if (E.side[i] === s && (b < 0 || A[i * 3 + 2] > A[b * 3 + 2])) b = i;
      return A[b * 3] - c[0];
    };
    assert.ok(fx(Vg) > fx(V) + 0.003, `${name}: looks to his left with the gaze`);
  }
  // the teeth: inside the ICT teeth's box and behind the lips, at rest and with the jaw open; the lower row with the jaw
  const T = sets.teeth;
  const posed = (jaw) => {
    const H = Float32Array.from(P), e = D.exprs[D.byName.jawOpen];
    for (let j = 0; j < e.idx.length; j++) for (let k = 0; k < 3; k++) H[e.idx[j] * 3 + k] += jaw * e.d[j * 3 + k];
    return H;
  };
  const lowerMid = {};
  for (const jaw of [0, 1]) {
    const H = posed(jaw), lo = [1, 1, 1], hi = [-1, -1, -1];
    for (let i = 0; i < D.n; i++) if (ictToothRow(i) >= 0) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], H[i * 3 + k])), (hi[k] = Math.max(hi[k], H[i * 3 + k]));
    // (each row behind its own lip: the upper teeth the upper lip's inner middle, the lower the lower's, which the jaw takes back)
    const lips = [H[D.landmarks.lipTop * 3 + 2], H[D.landmarks.lipBottom * 3 + 2]];
    let y = 0, n = 0;
    for (let i = 0; i < T.n; i++) {
      const q = [0, 1, 2].map((k) => H[T.anchor[i] * 3 + k] + T.off[i * 3 + k]);
      for (let k = 0; k < 3; k++) assert.ok(q[k] > lo[k] - 0.003 && q[k] < hi[k] + 0.003, `jaw ${jaw}: tooth vertex ${i} in the teeth's box (${k})`);
      assert.ok(q[2] < lips[T.row[i]] - 0.002, `jaw ${jaw}: tooth vertex ${i} behind the lips`);
      if (T.row[i] === 1) (y += q[1]), n++;
    }
    lowerMid[jaw] = y / n;
  }
  assert.ok(lowerMid[0] - lowerMid[1] > 0.005, `the lower teeth down with the jaw (${((lowerMid[0] - lowerMid[1]) * 1000).toFixed(1)} mm)`);
  assert.ok(T.row.filter((r) => r === 0).length > T.n * 0.35 && T.row.filter((r) => r === 1).length > T.n * 0.35, 'both rows');
  // (the head read without its own eyeballs and teeth draws none of theirs)
  const hid = parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength), { lashes: false, hide: ['eyes', 'teeth'] });
  const tp = D.parts.find((q) => q.name === 'teeth');
  for (let t = 0; t < hid.idx.length; t++) assert.ok(!(hid.idx[t] >= tp.s && hid.idx[t] < tp.s + tp.c), 'no tooth triangle');
  assert.ok(hid.idx.length < D.idx.length && hid.n === D.n);
});

test('the far-face bake: its dry run, and a head baked in node', () => {
  assert.deepEqual(parseArgs(['--dry']), { only: null, dry: true, help: false });
  assert.throws(() => parseArgs(['--only', 'nobody']), /no preset/);
  const J = farJobs({ only: ['female', 'default'] });
  assert.deepEqual(J.jobs.map((j) => j.file), ['public/library/objects/anatomy/heads/ict-face/far/female.png', 'public/library/objects/anatomy/heads/ict-face/far/default.png']);
  assert.equal(farJobs({}).jobs.length, PRESETS.length);
  const B = bakeFarFace(D, ictShape(D, presetCoeffs(D, 'default')));
  assert.ok(B.cover > 0.5 && B.cover < 0.95, `the head fills the picture (${B.cover})`);
  // (the eyes darker in their middles than the cheeks; the picture a PNG)
  const px = (x, y) => B.rgba.subarray((y * B.size + x) * 4, (y * B.size + x) * 4 + 4);
  assert.equal(px(0, 0)[3], 0, 'nothing in the corner');
  assert.equal(px(32, 32)[3], 255, 'the face in the middle');
  const png = encodePng(B.size, B.size, B.rgba);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const far = JSON.parse(readFileSync(new URL('far/far.json', DIR), 'utf8'));
  for (const p of PRESETS) assert.ok(existsSync(new URL(`far/${far.heads[p]}`, DIR)), p);
});
