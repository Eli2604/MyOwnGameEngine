// Body hair that rises in the cold and lies flat when wet (WP-HAIRCOLD, FEAT-421: stage 5 of docs/plans/history/hair-growth-brushes.md;
// docs/engine/people/body.md "Body hair in the cold and wet"). The chill that raises the goose bumps (the skin's uSkM.w:
// operator/rig.js applyLadder, his chill or fear) raises the body hair too: the paint's strands shorter along the lie, their
// relief and fuzz up (render/bodySkin.js bodyHair, bodyHair.json look.cold; WebGPU render/tslBody.js bodyHairNode); the cards'
// hairs lifted about their roots (operator/hairCardMaterial.js uBhUp; WebGPU render/tslLook.js hairCardNode). Wet plasters them
// flat and cancels the lift (max(0, chill − wet)); the cards as wet as their own part of him (uBhWet by the group in aLay.y),
// not his wettest region.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import HAIR from '../src/files/rules/bodyHair.json' with { type: 'json' };
import { BODY_HAIR_GLSL, HAIR_COLD, gf } from '../src/render/bodySkin.js';
import { CARD_RULES_BH, bodyHairCardArrays, bhWetGroup, cardLayY, groupWet, BH_WET_GROUPS } from '../src/operator/bodyHairCards.js';
import { WX_REGIONS } from '../src/operator/sculptLayers.js';
import { VEIN_FRAMES } from '../src/operator/skinShader.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const L = HAIR.look, C = CARD_RULES_BH;
const nz = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A right forearm as a cylinder round its bone (as test/bodyHairCards.test.js's), part rg along t0..t1. */
function forearm({ r = 0.04, t0 = 1.1, t1 = 1.8, rg = 1, ring = 24, rows = 8 } = {}) {
  const F = VEIN_FRAMES[0], E = F.E, f = nz(F.f), len = Math.hypot(...sub(F.C, F.E));
  const a1 = nz(F.fb), a2 = nz(F.fo);
  const nv = ring * (rows + 1), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), G = new Float32Array(nv * 2);
  const ID = new Float32Array(nv).fill(1), UV = new Float32Array(nv * 2), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < ring; i++) {
      const v = j * ring + i, t = t0 + ((t1 - t0) * j) / rows, s = (t - 1) * len, th = (i / ring) * Math.PI * 2;
      const n = [0, 1, 2].map((k) => a1[k] * Math.cos(th) + a2[k] * Math.sin(th));
      for (let k = 0; k < 3; k++) (P[v * 3 + k] = E[k] + f[k] * s + n[k] * r), (N[v * 3 + k] = n[k]);
      G[v * 2] = rg;
      G[v * 2 + 1] = t;
      SI[v * 4] = 3;
      SW[v * 4] = 1;
    }
  const I = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < ring; i++) {
      const a = j * ring + i, b = j * ring + ((i + 1) % ring), c = a + ring, d = b + ring;
      I.push(a, c, b, b, c, d);
    }
  return { P, N, G, I: Uint32Array.from(I), id: ID, UV, SI, SW };
}

test('the rules: look.cold (stretch, height, sheen at full chill; wetStretch) and cards.coldTilt, in range', () => {
  const K = L.cold;
  assert.ok(K && K.stretch > 0 && K.stretch < L.stretch, 'a raised hair drawn out less than a lying one');
  assert.ok(K.height >= 1 && K.sheen >= 1, 'the relief and the fuzz rise');
  assert.ok(K.wetStretch > L.stretch && K.wetStretch < 1, 'wet: drawn out further (plastered flat)');
  assert.ok(C.coldTilt > C.tilt && C.coldTilt < Math.PI / 2, `coldTilt ${C.coldTilt} rad: above the tilt, below upright`);
});

test('the paint: the stretch at full chill is look.cold.stretch, wet look.cold.wetStretch, as the GLSL works it out (B 128)', () => {
  // (bodySkin.js: q -= U·dot(q,U) × max(0, 1 − k(1 + up·u − wet·wt)/B), k = (1 − stretch)·128/255, B = 128/255 nothing painted)
  const k = ((1 - L.stretch) * 128) / 255, B = 128 / 255;
  const stretch = (u, wt) => Math.max(0, 1 - (k * (1 + HAIR_COLD.up * u - HAIR_COLD.wet * wt)) / B);
  assert.ok(Math.abs(stretch(0, 0) - L.stretch) < 1e-9, 'warm and dry as before');
  assert.ok(Math.abs(stretch(1, 0) - L.cold.stretch) < 1e-9, `full chill ${stretch(1, 0)}`);
  assert.ok(Math.abs(stretch(0, 1) - L.cold.wetStretch) < 1e-9, `wet ${stretch(0, 1)}`);
  // (the raise is the chill less the wet: a soaked arm in the cold lies flat)
  const raise = (chill, wt) => Math.max(0, chill - wt);
  assert.equal(raise(1, 1), 0);
  assert.ok(stretch(raise(1, 1), 1) > L.stretch, 'cold and soaked: plastered, not raised');
  assert.ok(Math.abs(HAIR_COLD.height - (L.cold.height - 1)) < 1e-9 && Math.abs(HAIR_COLD.sheen - (L.cold.sheen - 1)) < 1e-9);
});

test('the GLSL reads the chill (uSkM.w) less the wet, in the stretch, the relief and the fuzz', () => {
  assert.match(BODY_HAIR_GLSL, /float wt=clamp\(max\(Wr\.x,Wr\.w\*\.8\),0\.,1\.\),u=max\(0\.,uSkM\.w-wt\);/);
  assert.ok(BODY_HAIR_GLSL.includes(`*(1.+${gf(+HAIR_COLD.up.toFixed(3))}*u-${gf(+HAIR_COLD.wet.toFixed(3))}*wt)/max(M.b,.01)`), 'the stretch');
  assert.ok(BODY_HAIR_GLSL.includes(`(1.-.6*wt+${gf(+HAIR_COLD.height.toFixed(3))}*u)`), 'the relief');
  assert.ok(BODY_HAIR_GLSL.includes(`(1.-wt+${gf(+HAIR_COLD.sheen.toFixed(3))}*u)`), 'the fuzz');
  assert.equal(BODY_HAIR_GLSL.split('(').length, BODY_HAIR_GLSL.split(')').length);
  // (uSkM declared before the body hair: the skin's own uniform; 0 past the near rung, rig.js applyLadder)
  assert.match(src('src/operator/skinShader.js'), /uniform vec4 uSkM;/);
  assert.match(src('src/operator/rig.js'), /S\[3\] = A\.skin >= 2 \? g : 0;/, 'the goose bumps by the rung: none far off');
});

test('the WebGPU paint reads the chill too (tslBody.js bodyHairNode, SkM from the figure\'s uSkM)', () => {
  const T = src('src/render/tslBody.js'), M = src('src/render/tslMaterials.js');
  assert.match(T, /const up = SkM \? max\(float\(0\), SkM\.w\.sub\(wt\)\) : float\(0\);/);
  assert.match(T, /\.mul\(up\.mul\(HC\.up\)\.sub\(wt\.mul\(HC\.wet\)\)\.add\(1\)\)\.div\(max\(D\.len, 0\.01\)\)/);
  assert.match(T, /float\(1\)\.sub\(wt\.mul\(0\.6\)\)\.add\(up\.mul\(HC\.height\)\)/);
  assert.match(M, /bodyHairNode\(\{ color: col, rough: sr \}, \{[^}]*SkM: FU\.uSkM \? U\('uSkM'\) : null \}\)/);
});

test('the cards: each one\'s wet group and length in aLay.y (cardLayY), its group as wxRegion\'s', () => {
  // (the groups cover the body's weather regions once each, the head left out)
  const all = BH_WET_GROUPS.flat().sort((a, b) => a - b);
  assert.deepEqual(all, [...new Set(all)]);
  assert.deepEqual(all.map((i) => WX_REGIONS[i]).includes('head'), false);
  assert.equal(all.length, WX_REGIONS.length - 1);
  assert.equal(bhWetGroup(0, 0), 0);
  assert.equal(bhWetGroup(1, 0.5), 1);
  assert.equal(bhWetGroup(1, 1.5), 1);
  assert.equal(bhWetGroup(1, 2.1), 3, 'the arm mesh past the wrist: the hand\'s region');
  assert.equal(bhWetGroup(2, 1.2), 2);
  assert.equal(bhWetGroup(2, -0.2), 0, 'the seat: the trunk\'s');
  assert.equal(bhWetGroup(4, 0.3), 3);
  const y = cardLayY(2, 0.014);
  assert.equal(Math.floor(y), 2);
  assert.ok(Math.abs((y % 1) * 0.1 - 0.014) < 1e-9);
  const r = bodyHairCardArrays(forearm(), { BH: [1, 0, 0, 0], BH2: [0, 1, 0, 0], root: [0.2, 0.15, 0.1] });
  assert.ok(r);
  const P = r.attrs.position[0], lay = r.attrs.aLay[0], perV = (C.segs + 1) * 2;
  for (let k = 0; k < r.userData.cards; k++) {
    const v0 = k * perV, v1 = v0 + perV - 2;
    const len = Math.hypot(...sub([P[v1 * 3], P[v1 * 3 + 1], P[v1 * 3 + 2]], [P[v0 * 3], P[v0 * 3 + 1], P[v0 * 3 + 2]]));
    for (let v = v0; v < v0 + perV; v++) {
      assert.equal(Math.floor(lay[v * 4 + 1]), 1, 'the forearm: the arms\' group');
      assert.equal(lay[v * 4 + 1], lay[v0 * 4 + 1], 'the same along the card');
    }
    const enc = (lay[v0 * 4 + 1] % 1) * 0.1;
    // (the card's length along its path, a little over the root-to-tip chord: the curve back to the skin)
    assert.ok(enc >= len * 0.98 && enc < len * 1.3, `card ${k}: encoded ${enc} m, chord ${len} m`);
  }
});

test('the groups\' wet: each its own wettest region, sweat × 0.8; an arm wet leaves the trunk and legs dry', () => {
  const W = new Float32Array(WX_REGIONS.length * 4);
  W[WX_REGIONS.indexOf('foreArmL') * 4] = 0.7;
  W[WX_REGIONS.indexOf('shinR') * 4 + 3] = 1;
  W[WX_REGIONS.indexOf('head') * 4] = 1;
  const g = groupWet(W);
  assert.equal(g[0], 0, 'the trunk dry (the head\'s wet not the body hair\'s)');
  assert.ok(Math.abs(g[1] - 0.7) < 1e-6);
  assert.ok(Math.abs(g[2] - 0.8) < 1e-6, 'the shin\'s sweat × 0.8');
  assert.equal(g[3], 0);
  assert.deepEqual(groupWet(null), [0, 0, 0, 0]);
});

test('the cards\' material: uBhUp and uBhWet (0 by default: the head hair and the brows unchanged), each card wet as its group, lifted about its root', async () => {
  const { hairCardMaterial, HAIR_CARD_VERT } = await import('../src/operator/hairCardMaterial.js');
  const m = hairCardMaterial(), U = m.userData.hair;
  assert.deepEqual(U.uBhUp.value.toArray(), [0, 0]);
  assert.deepEqual(U.uBhWet.value.toArray(), [0, 0, 0, 0]);
  assert.match(HAIR_CARD_VERT, /uniform vec2 uBhUp;\s*uniform vec4 uBhWet;/);
  // (the chunks put into the program's text, as test/hairCards.test.js does)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>\n', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>\n' };
  m.onBeforeCompile(sh, null);
  const vs = sh.vertexShader;
  assert.ok(sh.uniforms.uBhUp === U.uBhUp && sh.uniforms.uBhWet === U.uBhWet, 'the material\'s own uniforms');
  assert.match(vs, /if \(aLay\.z > 1\.5\) \{/);
  assert.match(vs, /float hcBw = dot\(uBhWet, 1\.0 - min\(abs\(floor\(aLay\.y\) - vec4\(0\.0, 1\.0, 2\.0, 3\.0\)\), 1\.0\)\);/);
  assert.match(vs, /trWet = max\(trWet, hcBw\);\s*vTrW\.x = max\(vTrW\.x, hcBw\);/, 'the card\'s wet into the trace\'s: the fragment\'s furWetL, no new varying');
  assert.match(vs, /float hcUp = uBhUp\.y \* max\(0\.0, uBhUp\.x - hcBw\);/);
  assert.ok(vs.indexOf('float hcUp') < vs.indexOf('float wet = max('), 'before the width and the bend read the wet');
  // (in begin_vertex's replacement, before three's skinning and project_vertex: the lift in the bind pose)
  const MS = src('src/operator/hairCardMaterial.js');
  assert.ok(MS.indexOf('transformed += (normal * sin(hcUp)') > MS.indexOf("'#include <begin_vertex>',") && MS.indexOf('transformed += (normal * sin(hcUp)') < MS.indexOf("'#include <project_vertex>',"), 'before skinning');
  m.dispose();
});

test('the lift (the shader\'s math in doubles): about the root by coldTilt − tilt at full chill, none when that part is soaked', () => {
  const coldLift = () => Math.max(0, C.coldTilt - C.tilt);
  // (a card's vertex at ct along a hair of length len lying along d on a skin of normal n; the shader adds
  // (n sin a − d (1 − cos a)) × ct × len, a = uBhUp.y × max(0, uBhUp.x − its wet))
  const n = [0, 0, 1], side = [0, 1, 0], d = nz(cross(n, side)), len = 0.014;
  const lifted = (chill, wet, ct) => {
    const a = coldLift() * Math.max(0, chill - wet);
    const base = d.map((x) => x * ct * len);
    return base.map((x, m) => x + (n[m] * Math.sin(a) - d[m] * (1 - Math.cos(a))) * ct * len);
  };
  const tip = lifted(1, 0, 1);
  const ang = Math.atan2(dot(tip, n), dot(tip, d));
  assert.ok(Math.abs(ang - coldLift()) < 1e-9, `the tip turned by ${ang} rad`);
  assert.ok(Math.abs(Math.hypot(...tip) - len) < 1e-12, 'its length kept (a turn about the root)');
  assert.deepEqual(lifted(1, 0, 0), [0, 0, 0], 'the root stays');
  assert.deepEqual(lifted(1, 1, 1), d.map((x) => x * len), 'soaked: flat');
  assert.deepEqual(lifted(0, 0, 1), d.map((x) => x * len), 'warm: as before');
});

test('wired: bodyHairFig.js sets the cards\' weather each frame (bodyHairWeather), the WebGPU port reads the same uniforms', async () => {
  const { bodyHairWeather, coldLift } = await import('../src/operator/bodyHairFig.js');
  const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  const m = hairCardMaterial(), H = m.userData.hair;
  H.uFurWx.value.set(0.9, 0);
  const W = new Float32Array(WX_REGIONS.length * 4);
  W[WX_REGIONS.indexOf('chest') * 4] = 0.5;
  bodyHairWeather(H, W, 0.8);
  assert.equal(H.uFurWx.value.x, 0, 'not all as his wettest region');
  assert.deepEqual(H.uBhWet.value.toArray(), [0.5, 0, 0, 0]);
  assert.ok(Math.abs(H.uBhUp.value.x - 0.8) < 1e-9 && Math.abs(H.uBhUp.value.y - (C.coldTilt - C.tilt)) < 1e-9);
  assert.ok(Math.abs(coldLift() - (C.coldTilt - C.tilt)) < 1e-12);
  bodyHairWeather(H, null, 0);
  assert.deepEqual(H.uBhUp.value.toArray(), [0, coldLift()]);
  m.dispose();
  const fig = src('src/operator/bodyHairFig.js');
  assert.match(fig, /bodyHairWeather\(H, U\?\.uWx\?\.value \?\? null, fig\.goose \?\? U\?\.uSkM\?\.value\?\.\[3\] \?\? 0\)/);
  const T = src('src/render/tslLook.js');
  assert.match(T, /UN\('uBhWet', 'vec4'\)/);
  assert.match(T, /UN\('uBhUp', 'vec2'\)/);
  assert.match(T, /const vCard = varying\(vec3\(aCard\.y, aCard\.x, bw\)\);/, 'the card\'s wet in vCard\'s third component: no new vertex output');
  assert.match(T, /const wetF = max\(wetV, vCard\.z\);/);
  assert.doesNotMatch(T.slice(T.indexOf('export function hairCardNode'), T.indexOf('the coat cards')), /const wet = wetV/, 'the fragment\'s wet the card\'s own');
});

test('the lab: human.html &cold holds every figure\'s chill (render/bodyWetLab.js cold)', () => {
  const lab = src('src/render/bodyWetLab.js'), page = src('human.html');
  assert.match(lab, /cold\(chill\) \{/);
  assert.match(lab, /if \(qs\.has\('cold'\)\) this\.cold\(/);
  assert.match(page, /lab\.cold = \(v\) => bodyWet\.cold\(v\);/);
  assert.match(page, /&cold\[=0\.\.1\]/);
});
