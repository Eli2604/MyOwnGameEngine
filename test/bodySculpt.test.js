// Bodies sculpted, stage 1 (FEAT-379, WP-BODYSCULPT; docs/engine/people/body.md "Bodies sculpted"): a female and a male body
// (sim/bodyDesign.js sexBody), fat and muscle as two settings (setFatness, setMuscle) shaping the build where anatomy has it,
// and the bones and veins through the skin (render/skinRelief.js: one module, the hands' too) as the fat falls and the muscle
// rises, on both paths (the GLSL in operator/skinShader.js, the TSL in render/tslLook.js skinReliefNode).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBody, bodyStats, stature } from '../src/sim/body.js';
import { SEX_BODIES, SEX_KEYS, sexBody, sexOf, setFatness, fatnessOf, setMuscle, muscleOf, bodyPhysics } from '../src/sim/bodyDesign.js';
import { personOf } from '../src/sim/personLooks.js';
import { voiceFromBody } from '../src/audio/voice.js';
import { reliefAmounts, reliefVec, reliefAt, RELIEF_FEATURES, RELIEF_GROUPS, BODY_RELIEF_GLSL, reliefGLSL, reliefFeatures } from '../src/render/skinRelief.js';
import { SKIN_FRAG_DECL, SKIN_FRAG_FN, SKIN_AFTER, SKIN_UNIFORMS } from '../src/operator/skinShader.js';

// (the sculpt in node, sync, at its coarsest: as test/sculptFigure.test.js)
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const { loadOperatorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const SL = await import('../src/operator/sculptLayers.js');

test('the female and the male body: their proportions, fat and muscle; saved and loaded the same; her voice a woman\'s', () => {
  assert.deepEqual(SEX_KEYS, ['female', 'male']);
  const F = sexBody('female'), M = sexBody('male');
  assert.equal(sexOf(F), 'female');
  assert.equal(sexOf(M), 'male');
  assert.deepEqual(sexBody('woman'), F, 'woman: the female body');
  for (const B of [F, M]) assert.deepEqual(normalizeBody(JSON.parse(JSON.stringify(B))), B, 'saved and loaded the same');
  const sF = stature(F), sM = stature(M);
  assert.ok(sM - sF > 0.08 && sF > 1.6 && sM < 1.85, `heights ${sF.toFixed(2)} and ${sM.toFixed(2)} m`);
  assert.ok(F.shoulders / F.hips < 0.85 && M.shoulders / M.hips > 1.05, 'her hips as wide as her shoulders or wider; his shoulders the wider');
  assert.ok(F.torsoW < M.torsoW && F.upperArmW < M.upperArmW && F.neckW < M.neckW, 'her torso, arms and neck slighter');
  const LF = F.layers, LM = M.layers;
  assert.ok(LF.fat.total > LM.fat.total + 0.06, 'she carries more fat');
  assert.ok(LF.fat.chest > 2 && LM.fat.chest < 1, 'her breasts');
  assert.ok(LF.fat.hips > 1.3 && LF.fat.thighs > 1.3 && LF.fat.belly < LM.fat.belly, 'her fat on the hips and thighs, his on the belly');
  assert.ok(LF.muscle.deltoids.v < LM.muscle.deltoids.v - 0.2 && LF.muscle.lats.v < LM.muscle.lats.v - 0.2, 'his shoulders and back the bigger');
  const PF = bodyPhysics(F), PM = bodyPhysics(M);
  assert.ok(PM.mass > PF.mass + 10 && PM.strength > PF.strength, `${PF.mass.toFixed(0)} and ${PM.mass.toFixed(0)} kg`);
  assert.ok(voiceFromBody({ body: F, seed: 1 }).sex < 0.5 && voiceFromBody({ body: M, seed: 1 }).sex >= 0.5);
  // the settings read back; the sex's own at 0.5 and 0.58
  assert.equal(fatnessOf(F), SEX_BODIES.female.fatness);
  assert.ok(Math.abs(muscleOf(M) - SEX_BODIES.male.muscle) < 0.01);
  for (const f of [0, 0.3, 0.8, 1]) assert.ok(Math.abs(fatnessOf(setFatness(M, f)) - f) < 0.01, 'fatness round trip');
  for (const m of [0, 0.3, 0.8, 1]) assert.ok(Math.abs(muscleOf(setMuscle(F, m)) - m) < 0.01, 'muscle round trip');
  // a body keeps its brush sculpt and posture
  const keep = normalizeBody({ posture: { stoop: 0.3 } });
  assert.equal(sexBody('female', { keep }).posture.stoop, 0.3);
  // people by seed: a woman's body or a man's, each fatness and muscle her own
  const P = Array.from({ length: 24 }, (_, s) => personOf(s));
  for (const p of P) assert.equal(sexOf(p.body), p.sex === 'woman' ? 'female' : 'male');
  assert.ok(new Set(P.map((p) => p.body.layers.fat.total)).size > 12, 'each his own build');
});

test('fat and muscle: the build in the expected regions, monotonically (the bare body baked)', async () => {
  const anat = await loadAnatAssets({ lod: 'low', sync: true });
  const g = anat[0], G = g.attributes.aG.array;
  const m = (B) => {
    const { pos } = SL.bakeBody(g, B);
    const o = { bellyZ: -1, waistW: 0, hipW: 0, bustZ: -1, chestW: 0, armR: 0, thighW: 0, calfZ: 0, neckR: 0, seatZ: 0 };
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], rg = G[i * 2], t = G[i * 2 + 1];
      if (rg === 0 && y > 0.98 && y < 1.04 && Math.abs(x) < 0.04) o.bellyZ = Math.max(o.bellyZ, z);
      if (rg === 0 && y > 1.0 && y < 1.06) o.waistW = Math.max(o.waistW, Math.abs(x)); // (the love handles)
      if (rg === 0 && y > 0.88 && y < 0.95) o.hipW = Math.max(o.hipW, Math.abs(x));
      if (rg === 0 && y > 0.86 && y < 0.95) o.seatZ = Math.min(o.seatZ, z);
      if (rg === 0 && y > 1.2 && y < 1.28 && Math.abs(x) > 0.06 && Math.abs(x) < 0.13) o.bustZ = Math.max(o.bustZ, z);
      if (rg === 0 && y > 1.2 && y < 1.3) o.chestW = Math.max(o.chestW, Math.abs(x));
      if (rg === 1 && t > 0.45 && t < 0.65) o.armR = Math.max(o.armR, Math.hypot(x - (x < 0 ? -0.29 : 0.25), z - 0.06));
      if (rg === 2 && y > 0.68 && y < 0.72) o.thighW = Math.max(o.thighW, Math.abs(x));
      if (rg === 2 && y > 0.36 && y < 0.42) o.calfZ = Math.min(o.calfZ, z);
      if (rg === 0 && y > 1.42 && y < 1.47 && Math.abs(x) < 0.05) o.neckR = Math.max(o.neckR, Math.hypot(x, z + 0.008));
    }
    return o;
  };
  const up = (rows, k, by, what) => {
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i][k] >= rows[i - 1][k] - 1e-4, `${what}: ${k} ${rows.map((r) => r[k].toFixed(4)).join(' ≤ ')}`);
    assert.ok(rows.at(-1)[k] - rows[0][k] > by, `${what}: ${k} grows by more than ${by} (${(rows.at(-1)[k] - rows[0][k]).toFixed(4)})`);
  };
  const steps = [0, 0.25, 0.5, 0.75, 1];
  for (const sex of SEX_KEYS) {
    const fat = steps.map((f) => m(setFatness(sexBody(sex), f)));
    const sum = (k) => fat.map((r) => r[k].toFixed(3)).join(' ');
    console.log(`# ${sex} fatness 0..1: belly ${sum('bellyZ')} · waist ${sum('waistW')} · hips ${sum('hipW')} · bust ${sum('bustZ')} · arm ${sum('armR')} · thigh ${sum('thighW')}`);
    up(fat, 'bellyZ', sex === 'male' ? 0.04 : 0.02, sex + ' fatness');
    up(fat, 'waistW', 0.012, sex + ' fatness (the love handles)');
    up(fat, 'hipW', 0.01, sex + ' fatness');
    up(fat, 'bustZ', 0.01, sex + ' fatness (the chest)');
    up(fat, 'armR', 0.005, sex + ' fatness');
    up(fat, 'thighW', 0.008, sex + ' fatness');
    // (the seat further back: its z falling)
    for (let i = 1; i < fat.length; i++) assert.ok(fat[i].seatZ <= fat[i - 1].seatZ + 1e-4, `${sex} fatness: the seat`);
    const mus = steps.map((v) => m(setMuscle(sexBody(sex, { fatness: 0.3 }), v)));
    const sumM = (k) => mus.map((r) => r[k].toFixed(3)).join(' ');
    console.log(`# ${sex} muscle 0..1: arm ${sumM('armR')} · chest ${sumM('chestW')} · thigh ${sumM('thighW')} · calf ${sumM('calfZ')} · neck ${sumM('neckR')}`);
    up(mus, 'armR', 0.015, sex + ' muscle (biceps, triceps)');
    up(mus, 'chestW', 0.012, sex + ' muscle (the lats, deltoids)');
    up(mus, 'thighW', 0.015, sex + ' muscle (the quads)');
    up(mus, 'neckR', 0.004, sex + ' muscle (the neck)');
    for (let i = 1; i < mus.length; i++) assert.ok(mus[i].calfZ <= mus[i - 1].calfZ + 1e-4, `${sex} muscle: the calves`);
  }
  // her build against his at the same settings: the bust, the hips against the shoulders
  const F = m(sexBody('female')), M = m(sexBody('male'));
  assert.ok(F.bustZ > M.bustZ + 0.02, `her bust ${F.bustZ.toFixed(3)} against his chest ${M.bustZ.toFixed(3)}`);
  assert.ok(F.armR < M.armR, 'her arms slighter');
});

test('the bones and veins through the skin: more as the fat falls, the muscle\'s definition and veins rising, age, effort and heat', () => {
  const B = (sex, f, m) => setMuscle(setFatness(sexBody(sex), f), m);
  // never more with more fat
  for (const sex of SEX_KEYS)
    for (const mu of [0, 0.5, 1]) {
      let prev = null;
      for (let f = 0; f <= 1.0001; f += 0.1) {
        const A = reliefAmounts(B(sex, f, mu).layers);
        if (prev) for (const g of RELIEF_GROUPS) assert.ok(A[g] <= prev[g] + 1e-9, `${sex} muscle ${mu}: ${g} at fatness ${f.toFixed(1)}`);
        prev = A;
      }
    }
  const lean = reliefAmounts(B('male', 0, 0.6).layers), fat = reliefAmounts(B('male', 1, 0.6).layers);
  for (const g of RELIEF_GROUPS) assert.ok(lean[g] > 0.7 && fat[g] === 0, `${g}: lean ${lean[g]}, fat ${fat[g]}`);
  // muscle: the veins up, the ribs covered (at a middling fat)
  const m0 = reliefAmounts(B('male', 0.3, 0).layers), m1 = reliefAmounts(B('male', 0.3, 1).layers);
  assert.ok(m1.veins > m0.veins + 0.1 && m1.ribs < m0.ribs, `veins ${m0.veins} → ${m1.veins}, ribs ${m0.ribs} → ${m1.ribs}`);
  // age, effort, heat
  const avg = B('male', 0.45, 0.5).layers;
  const a0 = reliefAmounts(avg), aOld = reliefAmounts({ ...avg, skin: { ...avg.skin, age: 1 } });
  assert.ok(aOld.bones > a0.bones && aOld.veins > a0.veins, 'thinner skin with age');
  assert.ok(reliefAmounts(avg, { effort: 1 }).veins > a0.veins + 0.15 && reliefAmounts(avg, { heat: 1 }).veins > a0.veins + 0.1, 'effort and heat fill the veins');
  assert.equal(reliefAmounts(avg, { effort: 1 }).ribs, a0.ribs, 'effort raises no bones');
  assert.deepEqual(reliefVec(avg), RELIEF_GROUPS.map((g) => a0[g]));
});

test('the relief\'s lines lie on the bare body\'s skin, each where anatomy has it, and draw nothing where the body is fat', async () => {
  // (the near mesh: the coarse one is ~1.2 cm between vertices, wider than a line)
  const anat = await loadAnatAssets({ lod: 'game', sync: true });
  const g = anat[0], P = g.attributes.position.array, G = g.attributes.aG.array, n = P.length / 3;
  const one = [1, 1, 1, 1];
  for (const f of RELIEF_FEATURES) {
    let best = 0, bestP = null;
    for (let i = 0; i < n; i++) {
      const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      const s = reliefAt([f], p, G[i * 2], one)[0] / f.h;
      if (s > best) (best = s), (bestP = p);
    }
    // (how far across from the line the nearest skin is: within its half-width, or the near mesh's spacing)
    const d = best > 0 ? f.w * Math.sqrt(-Math.log(Math.min(1, best))) : 1;
    assert.ok(d < Math.max(0.75 * f.w, 0.005), `${f.n}: on the skin (${(d * 1000).toFixed(1)} mm off, at ${bestP?.map((x) => x.toFixed(3))})`);
  }
  // the clavicle on both sides, on the front: a ridge; nothing on the back at its height
  const clav = (x, z) => reliefAt(RELIEF_FEATURES, [x, 1.445, z], 0, one)[0];
  assert.ok(clav(0.09, 0.05) > 0.002 && clav(-0.09, 0.05) > 0.002 && Math.abs(clav(0.09, -0.08)) < 1e-4);
  // the veins' share is the veins' (group 3) alone
  const [h, v] = reliefAt(RELIEF_FEATURES, [0.073, 0.93, 0.101], 0, [0, 0, 0, 1]);
  assert.ok(v > 0.0008 && Math.abs(h - v) < 1e-9, 'the lower belly\'s vein');
  assert.equal(reliefAt(RELIEF_FEATURES, [0.073, 0.93, 0.101], 0, [0, 0, 0, 0])[0], 0);
  // the hands' own lines (WP-HANDSCULPT) through the same module: region 4 only
  const H = reliefFeatures([{ region: 4, group: 0, a: [0.3, 0.9, 0], b: [0.32, 0.88, 0], w: 0.004, h: 0.002, axis: [0, 1, 0] }]);
  assert.ok(reliefAt(H, [0.31, 0.9, 0], 4, one)[0] > 0.0015 && reliefAt(H, [0.31, 0.9, 0], 0, one)[0] === 0);
  assert.match(reliefGLSL(H, 'handRelief'), /vec2 handRelief\(vec3 p,float rg,vec4 k\).*abs\(rg-4\.\)<\.5/);
});

test('the shader: the relief declared, called in the skin\'s detail, its uniform on his material; the figure takes his body\'s', async () => {
  assert.ok(SKIN_UNIFORMS.includes('uSkR'));
  assert.ok(SKIN_FRAG_DECL.includes('uniform vec4 uSkR;') && SKIN_FRAG_DECL.includes(BODY_RELIEF_GLSL));
  assert.ok(SKIN_FRAG_FN.includes('bodyRelief(p,rg,uSkR)') && SKIN_AFTER.includes('uSkR.x+uSkR.y+uSkR.z+uSkR.w'));
  for (const s of [BODY_RELIEF_GLSL, SKIN_FRAG_FN]) {
    let b = 0, r = 0;
    for (const c of s) (b += c === '{' ? 1 : c === '}' ? -1 : 0), (r += c === '(' ? 1 : c === ')' ? -1 : 0);
    assert.equal(b, 0, 'braces balanced');
    assert.equal(r, 0, 'brackets balanced');
    assert.ok(!/NaN|undefined|Infinity/.test(s));
  }
  // every float literal a GLSL float (a dot in it): no int where a float goes
  for (const m of BODY_RELIEF_GLSL.matchAll(/vec3\(([^)]*)\)/g)) for (const x of m[1].split(',')) assert.ok(/^-?\d*\.\d*$/.test(x) || /^[a-z]/.test(x), `vec3 literal ${x}`);
  // on the figure: a lean man's relief on, a fat man's off; effort fills his veins
  SL.clearFlesh();
  const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  const f = new OperatorFigure(A);
  f.setBody(sexBody('male', { fatness: 0.1, muscle: 0.7 }));
  const R = f.mat.userData.uSkR.value;
  assert.ok(R[0] > 0.6 && R[3] > 0.6, `lean: ${[...R]}`);
  const arm0 = f.mat.userData.uSkL.value[0];
  f.setBody(sexBody('male', { fatness: 0.9 }));
  assert.ok(R.every((v) => v === 0), `fat: ${[...R]}`);
  f.setBody(sexBody('male', { fatness: 0.5 }));
  const v0 = R[3];
  SL.reliefOn(f, { effort: 1, heat: 0.5 });
  assert.ok(R[3] > v0 + 0.2, `effort: veins ${v0} → ${R[3]}`);
  SL.reliefOn(f, {});
  assert.equal(R[3], v0);
  f.setBody(null);
  assert.ok(R.every((v) => v === 0) && arm0 > 0.5, 'the average man: none (as before)');
});
