import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { HAIR_RULES, scalpMask, ictSkull, bodyCapsules, insideCapsules } from '../src/operator/hairStrands.js';
import { CARD_RULES, cardLevel, levelRules, clumpCardArrays, scalpCapArrays, bakeStrandAtlas, atlasCoverage, pixelCover, browCardArrays } from '../src/operator/hairCards.js';
import { HAIR_CARD_FRAG, HAIR_CARD_COLOUR, HAIR_CARD_LIGHT, HAIR_CARD_VERT, hairCardMaterial, cardMsaa } from '../src/operator/hairCardMaterial.js';
import { browMask, toHead } from '../src/operator/hairBuild.js';
import { resolveGroom } from '../src/sim/groom.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';

// FEAT-342 (WP-HAIR, AAA A7): the bench's rig-face showed Ines's long hair as "a see-through brownish haze of thin lines
// round the head; on the scalp a dithered, patchy cap that reads as bald with fuzz; the brows painted dark bands". The
// hair as cards made from the groom's guide strands over a dense scalp cap, their pictures from a strand atlas, shaded in
// two lobes, self-shadowed, their edges by alpha to coverage (a dither without MSAA); brow cards; the tiers' counts.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), n = D.n, se = skinEndOf(D), I = D.idx;
const P = headToFigure(H, n);
const N = new Float32Array(n * 3);
for (let t = 0; t < I.length; t += 3) {
  const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
  const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
  const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += nn[k];
}
for (let i = 0; i < n; i++) {
  const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
  for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
}
const RAG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.ragdoll;
const caps = bodyCapsules(RAG);
const skull = ictSkull(H, se);
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), mask: (i) => (i < se ? sm(i) : 0), skull, caps, bones: { head: 5, neck: 4, chest: 3 } };
// (Ines's looks: public/examples/agents/ines.agent.json)
const INES = { hair: 'long', hairColour: '#1c1410', groom: { v: 1, regions: { scalp: { len: 0.45, dens: 0.95, clump: 0.45, curl: 0.55, lie: 0.7, root: '#3b2414', tip: '#7c5534' }, brows: { len: 0.008, dens: 0.8, root: '#3b2414' } } } };
const G = resolveGroom('human', INES, INES.groom);
const built = {};
const cardsOf = (style) => (built[style] ??= clumpCardArrays(src, G, style, { seed: 3 }));

test('the levels: the tier\'s step where the groom draws strands, one at most in its shells\' reach, none painted; the tier table has it', () => {
  assert.equal(cardLevel(3, 'strands'), 3);
  assert.equal(cardLevel(2, 'strands'), 2);
  assert.equal(cardLevel(3, 'shells'), 1);
  assert.equal(cardLevel(1, 'shells'), 1);
  assert.equal(cardLevel(3, 'painted'), 0);
  assert.equal(cardLevel(0, 'strands'), 0);
  assert.equal(levelRules(0), null);
  const want = { ultra: 3, high: 2, medium: 1, low: 0, lowest: 0 };
  for (const [tier, lv] of Object.entries(want)) {
    assert.equal(QUALITY_PRESETS[tier].figureLadder.hairCards, lv, tier);
    assert.ok(typeof CARD_RULES.costs[tier] === 'string', `${tier}'s cost written down`);
  }
  // more a guide and narrower as the level rises; brows only on high and ultra; the strands on ultra only
  const L = [1, 2, 3].map(levelRules);
  assert.ok(L[0].perGuide < L[1].perGuide && L[1].perGuide < L[2].perGuide);
  assert.ok(L[0].widthK > L[1].widthK && L[1].widthK >= L[2].widthK);
  assert.equal(L[0].brows, 0);
  assert.ok(L[1].brows > 0 && L[2].brows > L[1].brows);
  assert.ok(L[0].strands === 0 && L[1].strands === 0 && L[2].strands > 0);
});

test('the cards from the guides: a prefix a level, layered from the scalp out, along each guide, off the head and the body', () => {
  const r = cardsOf('long');
  assert.ok(r, 'cards');
  const U = r.userData, per = U.perCard / 6;
  assert.ok(U.guides > 200 && U.guides < 600, `${U.guides} guides`);
  // the levels draw a prefix: the cap, then a card a guide more each step
  assert.ok(U.capIndex > 0, 'the cap first');
  const lv = [1, 2, 3].map((l) => U.byLevel[l]);
  for (let l = 0; l < 3; l++) assert.equal(lv[l], U.capIndex + U.guides * (l + 1) * U.perCard, `level ${l + 1}`);
  assert.equal(r.index.length, lv[2]);
  const pos = r.attrs.position[0], lay = r.attrs.aLay[0], card = r.attrs.aCard[0];
  const capV = new Set(Array.from(r.index.subarray(0, U.capIndex))).size;
  // layers: the second card of a guide nearer the scalp than its first, the third over both
  const layerOf = (c, k) => lay[(capV + (c * U.guides + k) * (per + 1) * 2) * 4];
  let inner = 0, outer = 0;
  for (let k = 0; k < U.guides; k++) {
    if (layerOf(1, k) <= layerOf(0, k)) inner++;
    if (layerOf(2, k) > layerOf(0, k)) outer++;
  }
  assert.ok(inner >= U.guides * 0.95 && outer === U.guides, `inner ${inner}, outer ${outer} of ${U.guides}`);
  // none through the head (the skull's field, a little under its pad) or the body's capsules
  let inHead = 0, inBody = 0, pts = 0;
  for (let v = capV; v < pos.length / 3; v += 2) {
    const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const t = card[v * 4];
    pts++;
    if (t === 0) continue;
    const h = toHead(...p);
    if (Math.hypot(...h) < skull.at(h) - 0.001) inHead++;
    if (insideCapsules(p, caps) > 0.003) inBody++;
  }
  assert.ok(inHead / pts < 0.01, `${inHead} of ${pts} points in the head`);
  assert.ok(inBody / pts < 0.01, `${inBody} of ${pts} in the body`);
  // long: the tips below the shoulders' line
  let low = 0;
  for (let c = 0; c < U.guides; c++) {
    const v = capV + c * (per + 1) * 2 + per * 2;
    if (pos[v * 3 + 1] < 1.42) low++;
  }
  assert.ok(low > U.guides * 0.4, `${low} of ${U.guides} tips past the shoulders`);
  // as wide as a lock at the root (~1.4 cm), narrower at the tip
  const side = r.attrs.aSide[0];
  const w0 = Math.hypot(side[capV * 3], side[capV * 3 + 1], side[capV * 3 + 2]), w1 = Math.hypot(side[(capV + per * 2) * 3], side[(capV + per * 2) * 3 + 1], side[(capV + per * 2) * 3 + 2]);
  assert.ok(w0 > 0.008 && w0 < 0.02 && w1 < w0, `widths ${w0.toFixed(4)} → ${w1.toFixed(4)}`);
});

test('the cap covers the groom\'s scalp: every scalp triangle where hair grows, opaque inside the hairline, soft at it; the cards\' roots spread over it', () => {
  const r = cardsOf('long');
  const U = r.userData, pos = r.attrs.position[0], lay = r.attrs.aLay[0];
  // every triangle well inside the hairline is the cap's (counted by their middles)
  const capMid = new Set();
  for (let t = 0; t < U.capIndex; t += 3) {
    const m = [0, 1, 2].map((k) => (pos[r.index[t] * 3 + k] + pos[r.index[t + 1] * 3 + k] + pos[r.index[t + 2] * 3 + k]) / 3);
    capMid.add(m.map((x) => Math.round(x * 400)).join(','));
  }
  let scalp = 0;
  for (let t = 0; t < I.length; t += 3) if (src.tri(I[t], I[t + 1], I[t + 2]) > 0.6) scalp++;
  assert.ok(U.capIndex / 3 >= scalp, `${U.capIndex / 3} cap triangles for ${scalp} well inside the hairline`);
  // opaque inside, soft at the edge; lifted off the skin
  const capVerts = Array.from(new Set(Array.from(r.index.subarray(0, U.capIndex))));
  const alpha = capVerts.map((v) => lay[v * 4 + 3]);
  const opaque = alpha.filter((a) => a > 0.95).length, soft = alpha.filter((a) => a > 0.02 && a < 0.95).length;
  assert.ok(opaque > capVerts.length * 0.6, `${opaque} of ${capVerts.length} opaque`);
  assert.ok(soft > 10, `${soft} soft at the hairline`);
  assert.ok(capVerts.every((v) => lay[v * 4 + 2] === 1), 'marked as the cap');
  // the cards' roots over the scalp: its bins by direction (azimuth × elevation over the hairline) nearly all have one
  const bins = new Set(), rootBins = new Set();
  const binOf = (h) => `${Math.floor(((Math.atan2(h[0], h[2]) / (2 * Math.PI) + 1) % 1) * 16)},${Math.floor((Math.asin(Math.max(-1, Math.min(1, h[1] / Math.hypot(...h)))) / Math.PI + 0.5) * 8)}`;
  for (let i = 0; i < se; i++) if (sm(i) > 0.9 && H[i * 3 + 1] > 0.02) bins.add(binOf([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]));
  const per = U.perCard / 6, capV = capVerts.length;
  for (let c = 0; c < U.guides * 3; c++) {
    const v = capV + c * (per + 1) * 2;
    rootBins.add(binOf(toHead(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])));
  }
  const hit = [...bins].filter((b) => rootBins.has(b)).length;
  assert.ok(hit >= bins.size * 0.9, `${hit} of ${bins.size} scalp bins with a card's root`);
  // a style without guides (short hair): the cap alone
  const short = scalpCapArrays(src, resolveGroom('human', { hair: 'short' }, null), 'short');
  assert.ok(short && short.userData.cards === 0 && short.userData.capIndex > 0, 'short hair: its cap');
  assert.equal(scalpCapArrays(src, resolveGroom('human', { hair: 'none' }, null), 'none'), null, 'bald: none');
});

test('the strand atlas: drawn from strands, covering most of a card at the root, thinning to the tips; depth, root-tip and ids', () => {
  assert.equal(pixelCover(3, 3.5, 0.25), 0.5);
  assert.equal(pixelCover(3, 3.5, 2), 1);
  assert.equal(pixelCover(3, 6, 0.5), 0);
  assert.equal(pixelCover(3, 3.5, 0), 0);
  const A = CARD_RULES.atlas;
  const t0 = performance.now();
  const T = bakeStrandAtlas();
  const ms = performance.now() - t0;
  assert.equal(T.data.length, A.w * A.h * 4);
  assert.ok(T.data.length <= 1 << 20, 'small: a megabyte at most');
  assert.ok(ms < 400, `${ms.toFixed(0)} ms to bake`);
  const cov = atlasCoverage(T, 8);
  assert.ok(cov[0] > 0.45, `the root ${cov[0].toFixed(2)} covered`);
  assert.ok(cov[7] < cov[0] && cov[7] < 0.35, `the tips thinner (${cov.map((c) => c.toFixed(2)).join(' ')})`);
  // depth, root-to-tip, id where there is a strand; root-tip rising down a strand
  let withStrand = 0, rising = 0, checked = 0;
  for (let y = 0; y < T.h - 8; y += 8)
    for (let x = 0; x < T.w; x++) {
      const i = (y * T.w + x) * 4;
      if (T.data[i] < 128) continue;
      withStrand++;
      const j = ((y + 8) * T.w + x) * 4;
      if (T.data[j] >= 128 && T.data[j + 3] === T.data[i + 3]) (checked++, T.data[j + 2] >= T.data[i + 2] && rising++);
    }
  assert.ok(withStrand > 1000, `${withStrand} texels with a strand`);
  assert.ok(checked > 100 && rising >= checked * 0.98, `${rising} of ${checked} rising root to tip`);
  // deterministic
  assert.deepEqual(bakeStrandAtlas().data.subarray(0, 4096), T.data.subarray(0, 4096));
});

test('the brows as cards on the ICT head: in the arch, both sides, laid out along it, each hung on a skin vertex', () => {
  const r = browCardArrays(H, P, N, I, se, G, 70, { seed: 2 });
  assert.ok(r, 'brow cards');
  assert.equal(r.userData.cards, 140);
  const pos = r.attrs.position[0], per = r.userData.perCard / 6;
  let left = 0, right = 0, inArch = 0, out = 0;
  for (let c = 0; c < r.userData.cards; c++) {
    const v0 = c * (per + 1) * 2, v1 = v0 + per * 2;
    const h0 = toHead(pos[v0 * 3], pos[v0 * 3 + 1], pos[v0 * 3 + 2]), h1 = toHead(pos[v1 * 3], pos[v1 * 3 + 1], pos[v1 * 3 + 2]);
    if (h0[0] > 0) left++;
    else right++;
    if (browMask(h0[0], h0[1], h0[2]) > 0.2) inArch++;
    if (Math.abs(h1[0]) > Math.abs(h0[0])) out++;
    // anchored: the anchor's rest place plus the offset is the vertex
    const a = r.anchor[v0];
    assert.ok(a < se, 'on the skin');
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(P[a * 3 + k] + r.offset[v0 * 3 + k] - pos[v0 * 3 + k]) < 1e-5);
    assert.ok(Math.hypot(...r.offset.subarray(v0 * 3, v0 * 3 + 3)) < 0.008, 'near its anchor');
  }
  assert.equal(left, 70);
  assert.equal(right, 70);
  assert.ok(inArch >= 130, `${inArch} rooted in the arch`);
  assert.ok(out >= 100, `${out} laid outwards along the brow`);
  assert.equal(browCardArrays(H, P, N, I, se, resolveGroom('human', { hair: 'short', groom: { v: 1, regions: { brows: { dens: 0 } } } }, { v: 1, regions: { brows: { dens: 0 } } }), 70), null, 'no brows: none');
});

test('the material: one, the library\'s; two lobes shifted along the strand, the self-shadow, the alpha by coverage or a dither', () => {
  assert.match(HAIR_CARD_LIGHT, /shiftR|uHcShade/);
  assert.match(HAIR_CARD_LIGHT, /TRT/);
  assert.match(HAIR_CARD_LIGHT, /exp\(-/, 'a Gaussian lobe');
  assert.match(HAIR_CARD_FRAG, /uHairAtlas/);
  assert.match(HAIR_CARD_COLOUR, /uHcMsaa/);
  assert.match(HAIR_CARD_COLOUR, /hcIgn\(gl_FragCoord/, 'the dither without MSAA');
  assert.match(HAIR_CARD_COLOUR, /discard/);
  assert.match(HAIR_CARD_COLOUR, /hcThick/, 'the depth in the hair');
  assert.match(HAIR_CARD_LIGHT, /hcThick/, 'its shadow');
  assert.match(HAIR_CARD_VERT, /aLay/);
  const m = hairCardMaterial();
  assert.ok(m.isMeshStandardMaterial && m.alphaToCoverage, 'alpha to coverage');
  assert.equal(m.userData.matSrc?.kind, 'organic', 'the material library\'s');
  assert.ok(m.userData.hair.uHairAtlas.value, 'the atlas');
  // where the target has samples, alpha to coverage; else the dither
  const U = m.userData.hair;
  cardMsaa(U, { getRenderTarget: () => ({ samples: 4 }), getContext: () => null });
  assert.equal(U.uHcMsaa.value, 1);
  cardMsaa(U, { getRenderTarget: () => ({ samples: 0 }), getContext: () => null });
  assert.equal(U.uHcMsaa.value, 0);
  cardMsaa(U, { getRenderTarget: () => null, getContext: () => ({ getContextAttributes: () => ({ antialias: true }) }) });
  assert.equal(U.uHcMsaa.value, 1);
  // the chunks compile into the shader's text (every replace found its place)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>\n', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <lights_fragment_end>\n' };
  m.onBeforeCompile(sh, null);
  assert.match(sh.vertexShader, /aLay/);
  assert.match(sh.fragmentShader, /uHairAtlas/);
  assert.match(sh.fragmentShader, /TRT/);
  m.dispose();
});
