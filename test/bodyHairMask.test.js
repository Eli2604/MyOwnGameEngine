// Body hair grown where it is painted (WP-HAIRZONE4, FEAT-420: stage 4 of docs/plans/history/hair-growth-brushes.md;
// docs/engine/people/body.md "Body hair where it is painted"): the body zones' masks baked into one texture laid out as the
// trace map's chart (operator/bodyHairMask.js), read by the skin's shader on both paths in place of its formulas
// (render/bodySkin.js, render/tslBody.js) and by the cards (operator/bodyHairCards.js through bodyHairFig.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BHM, BHM_W, BHM_H, chartPoints, texelOf, defaultChart, bodyZones, bodyZonesKey, bakeChart, chartRegion, chartUV, sampleChart, chartDensity,
} from '../src/operator/bodyHairMask.js';
import { bhDensityAt, bodyHairCardArrays } from '../src/operator/bodyHairCards.js';
import { TR_CHART, TR_REGIONS } from '../src/sim/traceMap.js';
import { SC } from '../src/operator/sculpt.js';
import { paintZone, presetStrokes, setZone } from '../src/sim/hairMask.js';
import { BODY_HAIR_GLSL } from '../src/render/bodySkin.js';
import { SKIN_FRAG_DECL, SKIN_UNIFORMS, skinUniformValues } from '../src/operator/skinShader.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const RI = Object.fromEntries(TR_REGIONS.map((r, i) => [r, i]));
const ptOf = (P, e) => [P[e * 3], P[e * 3 + 1], P[e * 3 + 2]];
/** A groom with a preset painted (its zone, op), mirrored as the preset says. */
const painted = (preset, op = null, g = { v: 1 }) => {
  const P = presetStrokes(preset, { op });
  return paintZone(g, P.zone, P.strokes, { mirror: P.mirror, base: P.base, props: P.props }).groom;
};

test('the chart: the trace map\'s tiles at 32 texels a cell, every body region\'s texels a point, the head\'s none', () => {
  assert.deepEqual(BHM.size, [256, 128]);
  assert.equal(BHM_W / 8, 32);
  assert.equal(BHM_H / 4, 32);
  const { P, reg } = chartPoints();
  assert.equal(P.length, BHM_W * BHM_H * 3);
  for (const [r, C] of TR_CHART.entries()) {
    const e = texelOf(r, 0.5, 0.5);
    if (C.name === 'head') assert.equal(reg[e], -1, 'no body hair on the head\'s tile');
    else assert.equal(reg[e], r, C.name);
  }
  for (const k of ['turn', 'lenRef', 'pitLeast', 'step']) assert.ok(BHM[k] > 0, k);
  assert.ok(BHM.reach[0] < 0 && BHM.reach[1] > 0);
});

test('the texels\' points on the trunk and the upper arms lie on the bare body\'s skin (sculpt.js skinDepth); the hands\' on their cylinder', () => {
  const { P, reg } = chartPoints();
  // (the bare body's field has no hands: sculpt.js keeps them apart, so the hands' tiles take their region's cylinder)
  const H = TR_CHART[RI.handL];
  for (const [u, v] of [[0.1, 0.2], [0.6, 0.7]]) {
    const e = texelOf(RI.handL, u, v), p = ptOf(P, e);
    const q = p.map((x, k) => x - H.a[k]), along = q.reduce((s, x, k) => s + x * H.d[k], 0);
    const rad = Math.hypot(...q.map((x, k) => x - along * H.d[k]));
    assert.ok(Math.abs(rad - H.r) < 1e-4, `the hand's texel ${rad} from its axis, the cylinder ${H.r}`);
  }
  let n = 0, on = 0;
  for (const name of ['chest', 'belly', 'back', 'upperArmL', 'upperArmR']) {
    const r = RI[name];
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 8; j++) {
        const e = texelOf(r, (i + 0.5) / 16, (j + 0.5) / 8);
        assert.equal(reg[e], r);
        n++;
        if (Math.abs(SC.skinDepth(...ptOf(P, e))) < 0.002) on++;
      }
  }
  assert.ok(on / n > 0.9, `${on} of ${n} within 2 mm of the skin`);
});

test('the default bake equals bhDensityAt within a byte at the texels\' points (R without the armpits, G the armpits), B and A as now', () => {
  const D = defaultChart();
  assert.equal(D.length, BHM_W * BHM_H * 4);
  assert.equal(defaultChart(), D, 'one shared default');
  const { P, reg, rg, t } = chartPoints();
  let n = 0, worst = 0, hairy = 0;
  for (let e = 0; e < BHM_W * BHM_H; e++) {
    if (reg[e] < 0) {
      assert.equal(D[e * 4], 0);
      continue;
    }
    const p = ptOf(P, e);
    assert.equal(D[e * 4 + 2], 128, 'the length as now');
    assert.equal(D[e * 4 + 3], 128, 'no turn');
    if (rg[e] > 3.5) {
      assert.equal(D[e * 4], 255, 'the hands: bhHand × R, R 1');
      continue;
    }
    const want = bhDensityAt(p, rg[e], t[e], 0, [1, 1, 0, 1], [1, 1, 0, 0]).d;
    worst = Math.max(worst, Math.abs(D[e * 4] / 255 - want));
    const pit = rg[e] < 0.5 || (rg[e] < 1.5 && t[e] < 0.4) ? bhDensityAt(p, rg[e], t[e], 0, [0, 0, 1, 0], [0, 0, 0, 0]).pit : 0;
    worst = Math.max(worst, Math.abs(D[e * 4 + 1] / 255 - pit));
    n++;
    if (D[e * 4] > 128) hairy++;
  }
  assert.ok(worst <= 1 / 255 + 1e-9, `within a byte: ${worst * 255}`);
  assert.ok(n > 15000 && hairy > 3000, `${n} texels, ${hairy} hairy`);
  // (the shapes as the formulas had them: the forearm full, the upper arm a share, the shin over the thigh, the chest's band)
  const at = (name, u, v) => D[texelOf(RI[name], u, v) * 4] / 255;
  assert.ok(at('foreArmL', 0.5, 0.5) > 0.99);
  assert.ok(Math.abs(at('upperArmR', 0.5, 0.5) - 0.4 * 0.8) < 0.03);
  assert.ok(at('shinL', 0.5, 0.5) > at('thighL', 0.5, 0.5));
  assert.ok(at('chest', 0.5, 0.6) > 0.9, 'the chest\'s band');
  assert.ok(D[texelOf(RI.chest, 0.02, 0.6) * 4 + 1] + D[texelOf(RI.upperArmL, 0.5, 0.05) * 4 + 1] > 0, 'the armpits somewhere near');
});

test('the body zones: only base body; nothing that changes the chart gives the default itself', () => {
  assert.deepEqual(bodyZones(null), []);
  assert.equal(bodyZonesKey(null), '');
  assert.equal(bakeChart(null), defaultChart());
  const goatee = painted('goatee');
  assert.equal(bodyZonesKey(goatee.zones), '', 'a face zone');
  assert.equal(bakeChart(goatee.zones), defaultChart());
  const chest = painted('chest', 'shave', goatee);
  assert.deepEqual(bodyZones(chest.zones).map(([k]) => k), ['chest']);
  assert.notEqual(bodyZonesKey(chest.zones), '');
  const lenOnly = setZone({ v: 1 }, 'arms', { props: { len: 0.024 } });
  assert.notEqual(bodyZonesKey(lenOnly.zones), '', 'a length alone changes it');
});

test('a shaved chest: its band bare in the chart, the back and the arms as they were; one arm shaved, the other kept', () => {
  const D = defaultChart();
  const S = bakeChart(painted('chest', 'shave').zones);
  const R = (C, name, u, v) => C[texelOf(RI[name], u, v) * 4];
  for (const u of [0.35, 0.5, 0.65]) {
    assert.ok(R(D, 'chest', u, 0.6) > 200, 'hairy before');
    assert.ok(R(S, 'chest', u, 0.6) < 20, `shaved at u ${u}: ${R(S, 'chest', u, 0.6)}`);
  }
  assert.equal(R(S, 'back', 0.5, 0.6), R(D, 'back', 0.5, 0.6));
  assert.equal(R(S, 'foreArmL', 0.5, 0.5), R(D, 'foreArmL', 0.5, 0.5));
  const A = bakeChart(painted('armL', 'shave').zones);
  assert.ok(R(A, 'foreArmL', 0.5, 0.5) < 20, 'his left forearm shaved');
  assert.equal(R(A, 'foreArmR', 0.5, 0.5), R(D, 'foreArmR', 0.5, 0.5), 'his right one kept');
});

test('per zone length and lie: a built-in zone\'s on its tiles, a zone of his own where it is painted, with its density', () => {
  const D = defaultChart();
  const arms = bakeChart(setZone({ v: 1 }, 'arms', { props: { len: 0.018, turn: 0.5 } }).zones);
  const e = texelOf(RI.foreArmR, 0.5, 0.5), l = texelOf(RI.thighL, 0.5, 0.5);
  assert.equal(arms[e * 4 + 2], Math.round((0.018 / BHM.lenRef) * 128), 'the arms\' length × 1.5');
  assert.equal(arms[e * 4 + 3], Math.round(128 + 0.5 * 127), 'turned');
  assert.equal(arms[l * 4 + 2], 128, 'the legs as they were');
  assert.equal(arms[e * 4], D[e * 4], 'its density unchanged');
  // a zone of his own (base body) on a woman-bare belly patch: its density where painted
  let g = paintZone({ v: 1 }, 'tuft', presetStrokes('belly').strokes, { mirror: false, base: 'body', props: { dens: 0.5, len: 0.024 } }).groom;
  g = setZone(g, 'tuft', { props: { turn: -1 } });
  const T = bakeChart(g.zones), m = texelOf(RI.belly, 0.5, 0.5);
  assert.ok(T[m * 4] >= Math.round(0.5 * 255) - 2, `its density: ${T[m * 4]}`);
  assert.ok(T[m * 4 + 2] > 200, 'its length');
  assert.ok(T[m * 4 + 3] < 40, 'its turn');
  assert.equal(T[texelOf(RI.back, 0.5, 0.5) * 4 + 2], 128, 'not where it is not painted');
});

test('the lookup: a point\'s region as the shader reads it (the trunk by height and side), its texel bilinear, the density as the shader\'s', () => {
  assert.equal(chartRegion([0, 1.5, 0.05], 0, 0), RI.neck);
  assert.equal(chartRegion([0.05, 1.3, 0.1], 0, 0), RI.chest);
  assert.equal(chartRegion([0.21, 1.33, 0.05], 0, 0), RI.chest, 'the trunk\'s shoulder in its own tile, not the arm\'s');
  assert.equal(chartRegion([0.05, 1.3, -0.1], 0, 0), RI.back);
  assert.equal(chartRegion([0.05, 1.05, 0.1], 0, 0), RI.belly);
  assert.equal(chartRegion([0.05, 0.9, -0.1], 0, 0), RI.seat);
  assert.equal(chartRegion([0.3, 1.1, 0.2], 1, 1.5), RI.foreArmL);
  assert.equal(chartRegion([-0.1, 0.3, 0.05], 2, 1.4), RI.shinR);
  const { P } = chartPoints(), D = defaultChart();
  for (const [name, rg, t] of [['foreArmL', 1, 1.5], ['shinR', 2, 1.4], ['chest', 0, 0]]) {
    const e = texelOf(RI[name], 0.5, 0.55), p = ptOf(P, e);
    const [u, v] = chartUV(p, chartRegion(p, rg, t));
    assert.ok(u > 0 && u < 1 && v > 0 && v < 1);
    assert.ok(Math.abs(sampleChart(D, p, rg, t)[0] * 255 - D[e * 4]) < 12, `${name}: its own texel`);
  }
  // as the formulas, by the amounts: the forearm × the arms', none past the wrist; the briefs; the head none
  const fa = ptOf(P, texelOf(RI.foreArmL, 0.5, 0.5));
  assert.ok(Math.abs(chartDensity(D, fa, 1, 1.5, 0, [0.6, 0, 0, 0], [0, 0, 0, 0]).d - 0.6) < 0.02);
  assert.equal(chartDensity(D, fa, 1, 2.1, 0, [0.6, 0, 0, 0], [0, 0, 0, 0]).d, 0);
  assert.equal(chartDensity(D, fa, 1, 1.5, 0.8, [0.6, 0, 0, 0], [0, 0, 0, 0]).d, 0, 'under the briefs');
  assert.equal(chartDensity(D, [0, 1.65, 0.08], 3, 0, 0, [1, 1, 1, 1], [1, 1, 0, 0]).d, 0);
  const c = chartDensity(D, fa, 1, 1.5, 0, [1, 0, 0, 0], [0, 0, 0, 0]);
  assert.ok(Math.abs(c.len - 128 / 128) < 0.02 && Math.abs(c.turn) < 0.02, 'the length and turn as now');
});

/** A patch of skin on the chest's band: the chart's own texel points there as a grid mesh (bind pose), part 0, bare skin. */
function chestPatch() {
  const { P, D } = chartPoints(), r = RI.chest, NU = 14, NV = 8;
  const nv = NU * NV, PP = new Float32Array(nv * 3), N = new Float32Array(nv * 3), G = new Float32Array(nv * 2), id = new Float32Array(nv).fill(1);
  const SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const v = j * NU + i, e = texelOf(r, 0.3 + (0.4 * i) / (NU - 1), 0.45 + (0.35 * j) / (NV - 1));
      for (let k = 0; k < 3; k++) (PP[v * 3 + k] = P[e * 3 + k]), (N[v * 3 + k] = D[e * 3 + k]);
      SW[v * 4] = 1;
    }
  const I = [];
  for (let j = 0; j < NV - 1; j++)
    for (let i = 0; i < NU - 1; i++) {
      const a = j * NU + i;
      I.push(a, a + 1, a + NU, a + 1, a + NU + 1, a + NU);
    }
  return { P: PP, N, G, I: Uint32Array.from(I), id, UV: null, SI, SW };
}

test('the cards read the chart: a shaved chest has no cards there, the default as the formulas give', () => {
  const S = chestPatch(), BH = [0.8, 0.65, 1, 0.85], BH2 = [0.25, 1, 0, 0];
  const plain = bodyHairCardArrays(S, { BH, BH2 });
  assert.ok(plain?.userData.cards > 0, 'cards on the chest as before');
  const D = defaultChart();
  const def = bodyHairCardArrays(S, { BH, BH2, density: (p, rg, t, uy) => chartDensity(D, p, rg, t, uy, BH, BH2) });
  assert.ok(Math.abs(def.userData.cards - plain.userData.cards) / plain.userData.cards < 0.15, `the default chart's cards ${def.userData.cards} ~ the formulas' ${plain.userData.cards}`);
  const shaved = bakeChart(painted('chest', 'shave').zones);
  assert.equal(bodyHairCardArrays(S, { BH, BH2, density: (p, rg, t, uy) => chartDensity(shaved, p, rg, t, uy, BH, BH2) }), null, 'none on the shaved chest');
  // a longer chest: its cards longer
  const long = bakeChart(setZone({ v: 1 }, 'chest', { props: { len: 0.024 } }).zones);
  const L = bodyHairCardArrays(S, { BH, BH2, density: (p, rg, t, uy) => chartDensity(long, p, rg, t, uy, BH, BH2) });
  const meanLen = (r) => {
    const Pp = r.attrs.position[0], perV = (r.attrs.position[0].length / 3) / r.userData.cards;
    let s = 0;
    for (let k = 0; k < r.userData.cards; k++) {
      const a = k * perV, b = a + perV - 2;
      s += Math.hypot(Pp[b * 3] - Pp[a * 3], Pp[b * 3 + 1] - Pp[a * 3 + 1], Pp[b * 3 + 2] - Pp[a * 3 + 2]);
    }
    return s / r.userData.cards;
  };
  assert.ok(meanLen(L) > meanLen(def) * 1.6, `longer: ${meanLen(L)} against ${meanLen(def)}`);
});

test('the shaders read it in place of the formulas: the GLSL one texture read, no chest or armpit formula; the TSL the same; the sampler bound', () => {
  assert.ok(SKIN_FRAG_DECL.includes('uniform sampler2D uBhM;'));
  assert.ok(SKIN_UNIFORMS.includes('uBhM'));
  assert.ok('uBhM' in skinUniformValues());
  assert.equal((BODY_HAIR_GLSL.match(/textureLod\(uBhM,/g) ?? []).length, 1, 'one read');
  assert.match(BODY_HAIR_GLSL, /vec2 bhUV\(vec3 p,int r\)/);
  assert.doesNotMatch(BODY_HAIR_GLSL, /float ch=|float tr=|float bk=|float pit=/, 'the formulas removed');
  assert.match(BODY_HAIR_GLSL, /if\(rg>3\.5&&rg<4\.5\)d=uBH\.x\*bhHand\(p,U\);/, 'the hands keep bhHand');
  assert.equal(BODY_HAIR_GLSL.split('(').length, BODY_HAIR_GLSL.split(')').length);
  const T = src('src/render/tslBody.js');
  assert.match(T, /export function bhChartUV\(row, p\)/);
  assert.match(T, /export function bhChartRegionNode\(p, vG\)/);
  assert.match(T, /chart\.tap\(bhChartUV/);
  assert.doesNotMatch(T, /L\.chest\.|L\.armpit\.|L\.trail\./, 'the formulas removed from the TSL too');
  assert.ok(!/\bnormalView\b/.test(T.replace(/surfaceNormalView\(\)|never normalView/g, '')), 'no normalView');
  const M = src('src/render/tslMaterials.js');
  assert.match(M, /liveTexture\(bhm, uvN, \(v, uu\) => texture\(v, uu, float\(0\)\)\)/, 'read at level 0 (no derivatives in a branch)');
  assert.match(M, /\[\{ value: TRACE_ROWS \}, TRACE_ROWS\.length \/ 4\]/, 'the chart\'s rows with uWx when the weather\'s array is not there');
  assert.match(src('src/operator/shader.js'), /U\.uBhM\.value = defaultChartTexture\(\);/);
  // (WP-CROWDHAIR: still every frame at every rung; d, his distance, only cuts a crowd person's own chart past the tier's paintNear)
  assert.match(src('src/operator/bodyHairFig.js'), /const chart = bodyHairChartOn\(fig, d\);/, 'every frame, every rung');
});

test('a figure\'s chart: the default shared, his own when painted, baked again only when his zones change, freed', async () => {
  const { bodyHairChartOn, defaultChartTexture, chartDensityOf, disposeBodyHairChart } = await import('../src/operator/bodyHairMaskFig.js');
  const fig = { mat: { userData: { uBhM: { value: null } } }, looks: { groom: { v: 1 } } };
  const S0 = bodyHairChartOn(fig);
  assert.equal(fig.mat.userData.uBhM.value, defaultChartTexture());
  assert.equal(S0.key, '');
  assert.equal(chartDensityOf(fig, [1, 1, 1, 1], [1, 1, 0, 0]), null, 'the cards keep the formulas');
  fig.looks = { groom: painted('chest', 'shave') };
  const S1 = bodyHairChartOn(fig), own = fig.mat.userData.uBhM.value;
  assert.notEqual(own, defaultChartTexture());
  assert.equal(own.image.width, BHM_W);
  assert.equal(typeof chartDensityOf(fig, [1, 1, 1, 1], [1, 1, 0, 0]), 'function');
  const data = S1.data;
  bodyHairChartOn(fig);
  assert.equal(fig.bodyHairChart.data, data, 'not baked again');
  let freed = 0;
  own.addEventListener('dispose', () => freed++);
  fig.looks = { groom: { v: 1 } };
  bodyHairChartOn(fig);
  assert.equal(fig.mat.userData.uBhM.value, defaultChartTexture());
  assert.equal(freed, 1, 'his own freed');
  disposeBodyHairChart(fig);
  assert.equal(fig.bodyHairChart, null);
});
