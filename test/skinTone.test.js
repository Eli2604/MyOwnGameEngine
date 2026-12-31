import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/render/skinPigment.js';
import { sssToneScale } from '../src/render/skinSSS.js';
import { A6_VERT, a6CurvRow } from '../src/operator/skinA6.js';
import { FaceAnim } from '../src/operator/faceAnim.js';
import { LIFE_KEYS } from '../src/sim/faceEmotions.js';
import { GARMENT_FRAG_FN } from '../src/operator/garment.js';
import SKIN from '../src/files/rules/skin.json' with { type: 'json' };

// WP-SKINTONE (FEAT-477 point 7): the skin's colour from its pigments (render/skinPigment.js; skin.json pigment)
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const PG = SKIN.pigment, ch = PG.map.find((R) => R.name === 'cheeks'), CHEEK = [ch.c[0], ch.c[1], 0.06];

test('the table: more melanin darker, more blood redder (green and blue fall faster than red)', () => {
  const tab = P.pigmentTab();
  for (const hb of [0.005, 0.03, 0.1]) {
    let prev = Infinity;
    for (const mel of [0.005, 0.02, 0.06, 0.15, 0.3]) {
      const c = P.tableAt(tab, mel, hb);
      assert.ok(lum(c) < prev, `mel ${mel} hb ${hb}: ${c}`);
      prev = lum(c);
    }
  }
  for (const mel of [0.01, 0.05]) {
    const a = P.tableAt(tab, mel, 0.01), b = P.tableAt(tab, mel, 0.08);
    assert.ok(b[0] / b[1] > a[0] / a[1], `mel ${mel}: red over green rises with blood`);
  }
  // the deoxygenated block bluer-darker than the oxygenated at the same blood
  const o = P.tableAt(tab, 0.02, 0.05, 1), d = P.tableAt(tab, 0.02, 0.05, 0);
  assert.ok(d[0] < o[0], `${o} ${d}`);
});

test('each preset keeps its look: the pigments\' colour within ΔE 2 of the old swatch (skin.json pigment.tones)', () => {
  // (the old swatches: operator/rig.js setLooks' table before WP-SKINTONE, gamma 2.2 to linear as it was drawn)
  const OLD = { light: [0.88, 0.7, 0.6], medium: [0.8, 0.58, 0.45], tan: [0.66, 0.46, 0.33], dark: [0.38, 0.25, 0.18] };
  for (const t of Object.keys(PG.tones)) {
    const now = P.restAlbedo(P.pigmentUniform(t)), old = OLD[t].map((v) => v ** 2.2);
    assert.ok(P.deltaE(now, old) < 2, `${t}: ΔE ${P.deltaE(now, old).toFixed(2)}`);
  }
  // darker by tone
  const L = ['light', 'medium', 'tan', 'dark'].map((t) => lum(P.restAlbedo(P.pigmentUniform(t))));
  for (let i = 1; i < L.length; i++) assert.ok(L[i] < L[i - 1], `${L}`);
});

test('the states change the cheek\'s colour each its own way', () => {
  const U = P.pigmentUniform('light'), rest = P.albedoAt(U, CHEEK);
  const at = (st) => P.albedoAt(U, CHEEK, st);
  const blush = at({ blush: 1 }), exert = at({ exert: 1 }), anger = at({ anger: 1 }), cold = at({ cold: 1 }), fear = at({ fear: 1 });
  assert.ok(blush[1] < rest[1] * 0.85 && blush[0] / blush[1] > rest[0] / rest[1], `blush ${blush} ${rest}`);
  assert.ok(exert[0] / exert[1] > rest[0] / rest[1], `exert ${exert}`);
  assert.ok(anger[0] / anger[1] > rest[0] / rest[1], `anger ${anger}`);
  assert.ok(lum(fear) > lum(rest), `fear pale ${fear} ${rest}`);
  assert.ok(lum(cold) > lum(rest), `cold pale on the cheek ${cold}`);
  // cold: blue lips (the deoxygenated blood), the nose's tip redder than the cheek
  const lips = PG.map.find((R) => R.name === 'lips'), L0 = [lips.c[0], lips.c[1], 0.09];
  const lr = P.hbAt(L0, {}, U[1]), lc = P.hbAt(L0, { cold: 1 }, U[1]);
  assert.ok(lc.ox < lr.ox - 0.1, `lips' oxygen ${lr.ox} → ${lc.ox}`);
  const nt = PG.map.find((R) => R.name === 'noseTip'), N0 = [nt.c[0], nt.c[1], 0.1];
  assert.ok(P.hbAt(N0, { cold: 1 }, U[1]).hb > P.hbAt(CHEEK, { cold: 1 }, U[1]).hb, 'the cold nose tip');
});

test('the states ease in and fade back (FaceAnim bloodStep, skin.json pigment.states)', () => {
  const F = { life: { exert: 1 }, H: [0, 0, 0, 0], chill: 0 };
  const step = (dt, n) => { for (let i = 0; i < n; i++) FaceAnim.prototype.bloodStep.call(F, dt); };
  step(0.1, 10);
  assert.ok(F.H[0] > 0.05 && F.H[0] < 0.9, `exert rises over its time: ${F.H[0]}`);
  step(0.1, 400);
  assert.ok(F.H[0] > 0.95, `${F.H[0]}`);
  F.life = {};
  F.chill = 1;
  step(0.1, 30);
  assert.ok(F.H[0] < 1 && F.H[1] > 0, `fading, cold rising: ${F.H}`);
  F.chill = 0;
  step(0.1, 2000);
  assert.ok(F.H.every((v) => v < 0.01), `all back: ${F.H}`);
  // an emotion's anger and its fear (a flush below 0)
  FaceAnim.prototype.bloodStep.call(F, Infinity, { anger: 1, flush: -0.4 });
  assert.equal(F.H[2], 1);
  assert.ok(Math.abs(F.H[3] - 0.8) < 1e-9);
  assert.ok(LIFE_KEYS.includes('anger'));
});

test('blushing\'s callers: uFE.x still the blush, now read in the vertex\'s pigment colour (no fragment blend)', () => {
  assert.ok(A6_VERT.includes('uFE.x') && A6_VERT.includes('vPig='));
  assert.ok(GARMENT_FRAG_FN.includes('t=vPig'));
  assert.ok(!/\*bdk\*uFE\.x/.test(GARMENT_FRAG_FN));
});

test('the scatter follows the melanin: less deep red on a dark skin, the kernel and the profile both', () => {
  const lt = P.deepRatio(PG.tones.light.mel), dk = P.deepRatio(PG.tones.dark.mel);
  for (let c = 0; c < 3; c++) assert.ok(dk[c] <= lt[c], `${c}: ${lt} ${dk}`);
  assert.ok(dk[0] < 0.9, `${dk}`);
  assert.deepEqual(sssToneScale(PG.tones.dark.mel), dk);
  assert.deepEqual(sssToneScale(NaN), [1, 1, 1]);
  const G = SKIN.profile.gaussians, sp = P.scatterProfile(PG.tones.dark.mel);
  const deep = (g) => g.slice(PG.scatter.shallow).reduce((s, x) => s + x.rgb[0], 0);
  assert.ok(deep(sp) < deep(G), 'the profile\'s deep red down');
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(sp.reduce((s, g) => s + g.rgb[c], 0) - G.reduce((s, g) => s + g.rgb[c], 0)) < 1e-6, 'its sum kept');
  assert.notEqual(P.melStep(PG.tones.light.mel).k, P.melStep(PG.tones.dark.mel).k);
});

test('the light through: more blood redder, more melanin less; the no-SSS floor in the vertex', () => {
  const a = P.transmitCoef({ ...PG.tones.medium, hb: 0.01 }), b = P.transmitCoef({ ...PG.tones.medium, hb: 0.06 });
  assert.ok(b.norm[0] / b.norm[1] > a.norm[0] / a.norm[1], `${a.norm} ${b.norm}`);
  assert.ok(P.transmitCoef(PG.tones.dark).norm[0] < P.transmitCoef(PG.tones.light).norm[0]);
  for (const v of [...a.sigma, ...a.norm]) assert.ok(Number.isFinite(v) && v >= 0);
  assert.ok(A6_VERT.includes(a6CurvRow('aCurv.x', `uA6.z>.5?0.:${SKIN.preIntegrated.noSss}.`)));
});
