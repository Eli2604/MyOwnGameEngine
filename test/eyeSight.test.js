// FEAT-460 (WP-SIGHT): a sight slider, blindness and the eyes ageing. One number, 1 sharp .. 0 blind (his looks' sight, else his
// age's: src/sim/eyeSight.js, src/files/rules/eyeSight.json): his eyes drawn by it (the lens's haze over the pupil, the arcus,
// a blind eye's milky white, the pupil slower and less), and his sight in the game (ai/perception.js senses and perceive).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EYE_SIGHT, sightValue, sightByAge, sightOf, yearsOfLooks, eyeLookOf, pupilSight, sightSenses, agentSight } from '../src/sim/eyeSight.js';
import { ageOf } from '../src/sim/ageYears.js';
import { EyeLife, EYE_RULES, pupilStep } from '../src/operator/eyeLife.js';
import { FaceAnim, lifeOf } from '../src/operator/faceAnim.js';
import { senses, perceive, SENSES, SKILL_SENSES } from '../src/ai/perception.js';
import { EYE_SIGHT_GLSL } from '../src/operator/eyeShade.js';

const at = (years) => +ageOf(years).toFixed(3);

test('his sight by his age: a child and a young man sharp; failing after the mid-forties, faster after 60; never below 0', () => {
  assert.equal(sightByAge(at(6)), 1, 'a child');
  assert.equal(sightByAge(at(30)), 1, 'a young man');
  assert.equal(sightByAge(at(45)), 1, 'at 45');
  assert.equal(sightByAge(null), 1, 'no age: sharp');
  let last = 1;
  for (const y of [50, 60, 65, 70, 80, 90, 120]) {
    const s = sightByAge(at(y));
    assert.ok(s < last && s > 0, `${y} years: ${s}`);
    last = s;
  }
  assert.ok(sightByAge(at(60)) > 0.9 && sightByAge(at(85)) < 0.75, 'little lost by 60, a good deal by 85');
});

test('his looks\' own sight over his age\'s; kept 0..1 in 3 decimals; anything else his age\'s', () => {
  assert.equal(sightValue(0.4567), 0.457);
  assert.equal(sightValue(-1), 0);
  assert.equal(sightValue(3), 1);
  for (const v of [null, undefined, '', 'x', NaN]) assert.equal(sightValue(v), undefined, String(v));
  assert.equal(sightOf({ age: at(80), sight: 0.9 }), 0.9, 'his own over his age');
  assert.equal(sightOf({ age: at(80) }), sightByAge(at(80)), 'his age\'s');
  assert.equal(sightOf({ age: at(30) }, { layers: { skin: { age: at(85) } } }), sightByAge(at(85)), 'his body\'s own skin age first (sim/ageLook.js storedAgeOf\'s rule)');
  assert.equal(yearsOfLooks({ age: at(70) }), 70);
  assert.equal(sightOf(null), 1);
});

test('his eyes by it: sharp and young nothing; the haze growing as it fails, 1 when blind; the arcus by his years or the loss', () => {
  assert.deepEqual(eyeLookOf(1, 30), { haze: 0, arcus: 0 }, 'a young man\'s clear eyes');
  const old = eyeLookOf(sightByAge(at(85)), 85);
  assert.ok(old.haze > 0.1 && old.haze < 0.6, `85: a haze ${old.haze}`);
  assert.ok(old.arcus > 0.4, `85: the arcus ${old.arcus}`);
  assert.equal(eyeLookOf(0, 30).haze, 1, 'blind: the milky white over the iris and pupil');
  assert.ok(eyeLookOf(0, 30).arcus > 0, 'and a ring by the loss');
  assert.ok(eyeLookOf(1, 85).arcus > 0 && eyeLookOf(1, 85).haze === 0, 'an old man seeing sharp: his arcus, no haze');
  let last = -1;
  for (const s of [1, 0.9, 0.7, 0.5, 0.3, 0.1, 0]) {
    const h = eyeLookOf(s, 40).haze;
    assert.ok(h >= last, `${s}: ${h}`);
    last = h;
  }
  assert.ok(eyeLookOf(0, 150).arcus <= 0.95, 'within the uniform\'s fraction');
});

test('the pupil of a failing eye: slower and swinging less about its base; the arcus on uEyP.w after the probe\'s flag', () => {
  assert.deepEqual(pupilSight(1), { tau: 1, swing: 1 }, 'sharp: as it was');
  const ps = pupilSight(0);
  assert.ok(ps.tau > 2 && ps.swing < 0.3, JSON.stringify(ps));
  const P = EYE_RULES.pupil;
  assert.equal(pupilStep(4, 2, 0.1, P, false, 1), pupilStep(4, 2, 0.1, P), 'slow 1: the same step');
  const run = (sight) => {
    const E = new EyeLife();
    for (let i = 0; i < 10; i++) E.step(0.05, { lux: 100000, sight });
    return E.mm;
  };
  const sharp = run(1), dim = run(0.2);
  assert.ok(sharp < dim, `into sunlight in 0.5 s: sharp ${sharp.toFixed(2)} mm, failing ${dim.toFixed(2)} mm`);
  const settle = (sight, lux) => {
    const E = new EyeLife();
    for (let i = 0; i < 600; i++) E.step(0.05, { lux, sight });
    return E.mm;
  };
  const swing = (s) => settle(s, 0.05) - settle(s, 100000);
  assert.ok(swing(0.1) < swing(1) * 0.5, `the swing dark to sun: ${swing(1).toFixed(2)} sharp, ${swing(0.1).toFixed(2)} failing`);
  const E = new EyeLife().step(0.05, { probe: true, arcus: 0.4 });
  assert.ok(Math.abs(E.P[3] - 1.4) < 1e-9 && Math.floor(E.P[3]) === 1, 'probe 1 + arcus 0.4');
  assert.equal(new EyeLife().step(0.05, { arcus: 3 }).P[3], 0.95, 'the arcus kept below the flag');
});

test('his face: each eye\'s state on uFM (a blind eye\'s first, else the haze), graded close only (eyeSight.json lod)', () => {
  const D = EYE_SIGHT.lod;
  const F = new FaceAnim({ seed: 3, eyes: true });
  F.setLife({ haze: 0.3 });
  assert.deepEqual([F.M[0], F.M[1]], [0, 0], 'not yet close: a light haze not drawn');
  F.update(0.016, D.close);
  assert.deepEqual([F.M[0], F.M[1]], [0.3, 0.3], 'close: the haze on both eyes');
  F.update(0.016, 0);
  assert.deepEqual([F.M[0], F.M[1]], [0, 0], 'far again: gone');
  F.setLife({ haze: 0.8 });
  assert.deepEqual([F.M[0], F.M[1]], [0.8, 0.8], 'a thick haze (farHaze or more) at any level: the painted eye\'s milky look');
  F.setLife({ blindL: 2 });
  assert.deepEqual([F.M[0], F.M[1]], [2, 0.8], 'his scarred blind eye over the haze');
  assert.ok(F.A[1] >= 0 && F.life.haze === 0.8);
  assert.equal(lifeOf({ sight: 0.4 }).sight, 0.4, 'an agent\'s own sight in his life');
  assert.equal('sight' in lifeOf({ looks: { age: 0.3 } }), false, 'none: his looks\' drawn (rig.js setLooks)');
});

test('the figure: his looks\' sight (or his age\'s) on his face\'s haze, his eyes\' arcus and pupil (rig.js applySight)', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const fig = { looks: { age: at(30), sight: 0.2 }, body: null, face: new FaceAnim({ seed: 1, eyes: true }) };
  OperatorFigure.prototype.applySight.call(fig);
  assert.equal(fig.eyeSight, 0.2);
  assert.ok(fig.face.life.haze > 0.3 && fig.eyeArcus > 0, `haze ${fig.face.life.haze}, arcus ${fig.eyeArcus}`);
  fig.looks = { age: at(30) };
  OperatorFigure.prototype.applySight.call(fig);
  assert.equal(fig.eyeSight, 1);
  assert.equal(fig.face.life.haze, 0);
  assert.equal(fig.eyeArcus, 0);
});

test('his sight in the game: less far and less detail, slower to notice; blind he sees nothing and hears more; sharp as before', () => {
  const sk = SKILL_SENSES.regular;
  const young = senses({ looks: { age: 0.3 } }), none = senses({});
  assert.equal(none.sightRange, SENSES.human.sightRange * sk.sight, 'no looks: as before');
  assert.equal(young.sightRange, none.sightRange, 'a young man: as before');
  assert.equal(young.react, none.react);
  assert.equal(young.hearing, none.hearing);
  assert.equal(young.acuity, 1);
  const short = senses({ looks: { sight: 0.5 } });
  assert.ok(short.sightRange < none.sightRange * 0.5 && short.sightRange > 0, `short-sighted: ${short.sightRange} m`);
  assert.ok(short.react > none.react && short.acuity < 1);
  const blind = senses({ sight: 0 });
  assert.equal(blind.sightRange, 0, 'blind: nothing');
  assert.ok(blind.blind && blind.hearing > none.hearing, 'his ears');
  const guard = senses({ guard: true, looks: { age: at(85) } });
  assert.ok(guard.sightRange < SENSES.guard.sightRange * sk.sight, `an old guard: ${guard.sightRange} m`);
  assert.equal(agentSight({ sight: 0.3, looks: { sight: 0.9 } }), 0.3, 'the agent\'s own over his looks\'');
  assert.equal(sightSenses(1).range, 1);
  // perceive: a man 30 m off in plain sight: the sharp man picks him up, the blind never; the short-sighted slower
  const target = { p: [0, 0, 30], head: [0, 1.6, 30], key: 't' };
  const look = (a) => {
    const o = { p: [0, 0, 0], yaw: 0, lookAt: [0, 1.6, 30], ...a };
    let r = null, t = 0;
    for (; t < 10; t += 0.1) {
      r = perceive(o, target, 0.1, { now: t, eye: [0, 1.6, 0], at: [0, 1.6, 30] });
      if (r.seen) break;
    }
    return { seen: r.seen, t, visible: r.visible };
  };
  const a = look({}), b = look({ sight: 0.6 }), c = look({ sight: 0 });
  assert.ok(a.seen && b.seen && b.t > a.t, `seen in ${a.t.toFixed(1)} s sharp, ${b.t.toFixed(1)} s short-sighted`);
  assert.ok(!c.seen && !c.visible, 'the blind man never sees him');
});

test('the shaders: the haze and the arcus on the close eyeball (WebGL, WebGPU) from the rules; the probe\'s flag a whole 1', async () => {
  const { GARMENT_FRAG } = await import('../src/operator/garment.js');
  const { EYE_FRAG_FN } = await import('../src/operator/eyeShade.js');
  assert.ok(GARMENT_FRAG.includes(EYE_SIGHT_GLSL), 'on the eyeball (id 23)');
  assert.match(EYE_SIGHT_GLSL, /fract\(uEyP\.w\)\*exp\(-sq\(\(er-\.4\)\/\.018\)\)/, 'the arcus by its ring');
  assert.match(EYE_SIGHT_GLSL, /smS\(\.1,\.22,er-\.3\*bs\)\)\*\.95\*bs/, 'the haze: its edge at from + by × haze, its amount the haze');
  assert.ok(EYE_SIGHT_GLSL.includes('bs>1.5?mix(sc,lin(vec3(.62,.58,.57))'), 'a scarred eye as before');
  assert.ok(EYE_FRAG_FN.includes('uEyP.w>=1.') && !EYE_FRAG_FN.includes('uEyP.w>.5'), 'the probe: the flag\'s whole part');
  const src = fs.readFileSync(new URL('../src/render/tslFace.js', import.meta.url), 'utf8');
  assert.ok(src.includes('fract(EYP.w)') && src.includes('SG.hazeR') && src.includes('FM.x, FM.y'), 'the WebGPU eyeball the same');
  const gp = fs.readFileSync(new URL('../src/files/rules/gpuPath.json', import.meta.url), 'utf8');
  assert.ok(!/a blind eye/.test(gp), 'a blind eye no longer left on WebGPU');
});
