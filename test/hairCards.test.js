import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { HAIR_RULES, scalpMask, ictSkull, bodyCapsules, insideCapsules } from '../src/operator/hairStrands.js';
import { CARD_RULES, cardLevel, levelRules, clumpCardArrays, scalpCapArrays, bakeStrandAtlas, atlasCoverage, pixelCover, browCardArrays, isCurly, MAX_LEVEL } from '../src/operator/hairCards.js';
import { HAIR_CARD_FRAG, HAIR_CARD_COLOUR, HAIR_CARD_LIGHT, HAIR_CARD_VERT, HAIR_CARD_NORMAL, hairCardMaterial, cardMsaa } from '../src/operator/hairCardMaterial.js';
import { strandStyle } from '../src/operator/hairStrands.js';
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

test('the levels: the tier\'s step where the groom draws strands, far (2) at most in its shells\' reach, low\'s 1 near, none painted; the tier table has it', () => {
  assert.equal(MAX_LEVEL, 4);
  assert.equal(cardLevel(4, 'strands'), 4);
  assert.equal(cardLevel(3, 'strands'), 3);
  assert.equal(cardLevel(4, 'shells'), CARD_RULES.far);
  assert.equal(cardLevel(2, 'shells'), 2);
  assert.equal(cardLevel(1, 'shells'), 1);
  assert.equal(cardLevel(4, 'painted'), 0);
  assert.equal(cardLevel(4, 'painted', true), 0, 'high and ultra past the shells: painted');
  assert.equal(cardLevel(1, 'painted', true), 1, 'low: its opaque cards near');
  assert.equal(cardLevel(1, 'painted', false), 0, 'low: painted far off');
  assert.equal(cardLevel(0, 'strands'), 0);
  assert.equal(levelRules(0), null);
  const want = { ultra: 4, high: 3, medium: 2, low: 1, lowest: 0 };
  for (const [tier, lv] of Object.entries(want)) {
    assert.equal(QUALITY_PRESETS[tier].figureLadder.hairCards, lv, tier);
    assert.ok(typeof CARD_RULES.costs[tier] === 'string', `${tier}'s cost written down`);
  }
  // more a guide and narrower as the level rises; low solid (opaque, no dither), the rest not; brows and flyaways on high
  // and ultra; the strands on ultra only
  const L = [1, 2, 3, 4].map(levelRules);
  assert.ok(L[0].perGuide === 1 && L[1].perGuide === 1 && L[1].perGuide < L[2].perGuide && L[2].perGuide < L[3].perGuide);
  assert.ok(L[0].widthK >= L[1].widthK && L[1].widthK > L[2].widthK && L[2].widthK >= L[3].widthK);
  assert.ok(L[0].solid === 1 && L.slice(1).every((l) => !l.solid), 'low alone solid');
  assert.ok(L[0].brows === 0 && L[1].brows === 0);
  assert.ok(L[2].brows > 0 && L[3].brows > L[2].brows);
  assert.ok(!L[0].fly && !L[1].fly && L[2].fly > 0 && L[3].fly > 0, 'flyaways on high and ultra');
  assert.ok(L[0].strands === 0 && L[1].strands === 0 && L[2].strands === 0 && L[3].strands > 0);
});

test('the cards from the guides: a prefix a level, layered from the scalp out, along each guide, off the head and the body', () => {
  const r = cardsOf('long');
  assert.ok(r, 'cards');
  const U = r.userData, per = U.perCard / 6;
  assert.ok(U.guides > 200 && U.guides < 600, `${U.guides} guides`);
  // the levels draw a prefix: the cap, then a card a guide more each step (low and medium one, without flyaways; high
  // two and the first two passes' flyaways; ultra three and all)
  assert.ok(U.capIndex > 0, 'the cap first');
  const F = U.fly;
  assert.ok(F.length === 3 && F.every((x) => x > 5 && x < U.guides * 0.12), `flyaways ${F}`);
  assert.equal(U.byLevel[1], U.capIndex + U.guides * U.perCard, 'low');
  assert.equal(U.byLevel[2], U.capIndex + U.guides * U.perCard, 'medium');
  assert.equal(U.byLevel[3], U.capIndex + (U.guides * 2 + F[0] + F[1]) * U.perCard, 'high');
  assert.equal(U.byLevel[4], U.capIndex + (U.guides * 3 + F[0] + F[1] + F[2]) * U.perCard, 'ultra');
  assert.equal(r.index.length, U.byLevel[4]);
  const pos = r.attrs.position[0], lay = r.attrs.aLay[0], card = r.attrs.aCard[0];
  const capV = new Set(Array.from(r.index.subarray(0, U.capIndex))).size;
  // (a pass's first card: the cards and flyaways before it)
  const startOf = (c) => capV + (c * U.guides + F.slice(0, c).reduce((x, y) => x + y, 0)) * (per + 1) * 2;
  // layers: the second card of a guide nearer the scalp than its first, the third over both
  const layerOf = (c, k) => lay[(startOf(c) + k * (per + 1) * 2) * 4];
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
  for (let c = 0; c < 3; c++)
    for (let k = 0; k < U.guides; k++) {
      const v = capV + (c * U.guides + U.fly.slice(0, c).reduce((x, y) => x + y, 0) + k) * (per + 1) * 2;
      rootBins.add(binOf(toHead(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])));
    }
  const hit = [...bins].filter((b) => rootBins.has(b)).length;
  assert.ok(hit >= bins.size * 0.9, `${hit} of ${bins.size} scalp bins with a card's root`);
  // a style without guides (short hair): the cap and its short cards (see below); stubble: the cap alone
  const short = scalpCapArrays(src, resolveGroom('human', { hair: 'short' }, null), 'short');
  assert.ok(short && short.userData.cards > 0 && short.userData.capIndex > 0, 'short hair: its cap and cards');
  const stubble = scalpCapArrays(src, resolveGroom('human', { hair: 'short', groom: { v: 1, regions: { scalp: { len: 0.004 } } } }, { v: 1, regions: { scalp: { len: 0.004 } } }), 'short');
  assert.ok(stubble && stubble.userData.cards === 0 && stubble.userData.capIndex > 0, 'stubble: the cap alone');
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
  assert.ok(T.data.length <= 2 << 20, 'small: two megabytes at most');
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
  // (WP-HAIR2) locks in each picture: across a slot near the tip the coverage comes and goes (gaps between the locks),
  // more than at the root; and the curly slots' strands wave much further sideways than the straight ones'
  const sw = T.w / T.slots;
  const rowCov = (s, y) => Array.from({ length: sw }, (_, x) => T.data[(y * T.w + s * sw + x) * 4] / 255);
  const gaps = (row) => row.filter((v) => v < 0.1).length;
  let rootGaps = 0, midGaps = 0;
  for (let s = 0; s < T.firstCurly; s++) (rootGaps += gaps(rowCov(s, 4))), (midGaps += gaps(rowCov(s, Math.round(T.h * 0.55))));
  assert.ok(midGaps > rootGaps * 1.3, `the locks part towards the tip: gaps at the root ${rootGaps}, at mid length ${midGaps}`);
  assert.equal(T.firstCurly, A.slots - A.curly.slots);
  const swing = (s) => {
    // a strand's id texel followed down: how far its x moves over the card
    let lo = Infinity, hi = -Infinity;
    // (the strand in front at the most covered texel of row 10)
    let x0 = 0;
    for (let x = 0; x < sw; x++) if (T.data[(10 * T.w + s * sw + x) * 4] > T.data[(10 * T.w + s * sw + x0) * 4]) x0 = x;
    const id0 = T.data[(10 * T.w + s * sw + x0) * 4 + 3];
    for (let y = 10; y < T.h * 0.5; y++)
      for (let x = 0; x < sw; x++) if (T.data[(y * T.w + s * sw + x) * 4 + 3] === id0 && T.data[(y * T.w + s * sw + x) * 4] > 60) (lo = Math.min(lo, x)), (hi = Math.max(hi, x));
    return hi - lo;
  };
  const straight = swing(0), curly = swing(T.slots - 1);
  assert.ok(curly > straight, `a curly strand swings ${curly} texels, a straight one ${straight}`);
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
  // (WP-HAIR2) the outward normal on both faces; the solid level cut hard; the dither moving with the TAA, the reactive
  // value low; each card and strand its own value and highlight shift; the flyaways one strand; the hairline in hairs
  assert.match(HAIR_CARD_NORMAL, /vHcOut/);
  assert.match(HAIR_CARD_COLOUR, /uHcSolid\.x > 0\.5/);
  assert.match(HAIR_CARD_COLOUR, /#ifdef VEL_OUT[\s\S]*velReactive = uHcReact[\s\S]*#endif/);
  assert.match(HAIR_CARD_COLOUR, /uHcFrame \* 5\.588238/);
  assert.match(HAIR_CARD_COLOUR, /vLay\.z > 1\.5/, 'the flyaways');
  assert.match(HAIR_CARD_COLOUR, /uHcSolid\.w/, 'the hairline');
  assert.match(HAIR_CARD_LIGHT, /hcJ/, 'the highlights shifted a strand');
  assert.ok(CARD_RULES.alpha.reactive < 0.3, 'a low reactive value: the history kept');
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
  cardMsaa(U, { getRenderTarget: () => null, getContext: () => ({ getContextAttributes: () => ({ antialias: true }) }), info: { render: { frame: 70 } } });
  assert.equal(U.uHcMsaa.value, 1);
  assert.equal(U.uHcFrame.value, 6, 'the frame, mod 64');
  assert.equal(U.uHcSolid.value.x, 0, 'not solid until low sets it');
  // the chunks compile into the shader's text (every replace found its place)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>\n', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>\n' };
  m.onBeforeCompile(sh, null);
  assert.match(sh.fragmentShader, /normal = normalize\(vHcOut\)/);
  assert.match(sh.vertexShader, /aLay/);
  assert.match(sh.fragmentShader, /uHairAtlas/);
  assert.match(sh.fragmentShader, /TRT/);
  m.dispose();
});

// WP-HAIR2 (AAA-10, the user 2026-12-25: "the strands of hair are far from AAA!"): every style built, the crown's cards
// lying flat on it (the crown band's cause), curly cards twisting, flyaways off the locks, short hair as cards.
const STYLE_LOOKS = { long: 'long', longWoman: 'long', bob: 'long', curly: 'long', ponytail: 'ponytail', short: 'short', beard: 'beard' };
test('every style builds: cards a guide (or short cards), the cap, flyaways on the hair that hangs; curly ringlets from the curly slots, twisting', () => {
  const styles = [...Object.keys(HAIR_RULES.styles), 'short', 'beard'];
  for (const st of ['long', 'longWoman', 'bob', 'curly', 'ponytail']) assert.ok(styles.includes(st), st);
  const slots = CARD_RULES.atlas.slots, firstCurly = slots - CARD_RULES.atlas.curly.slots;
  for (const st of styles) {
    const G2 = resolveGroom('human', { hair: STYLE_LOOKS[st] ?? 'long' }, null);
    const r = clumpCardArrays(src, G2, st, { seed: 4 });
    assert.ok(r && r.userData.capIndex > 0, `${st}: the cap`);
    const U = r.userData, lay = r.attrs.aLay[0], side = r.attrs.aSide[0];
    assert.ok(U.cards > 300, `${st}: ${U.cards} cards`);
    for (let l = 1; l <= 4; l++) assert.ok(U.byLevel[l] > U.capIndex && U.byLevel[l] <= r.index.length, `${st} level ${l}`);
    assert.ok(U.byLevel[1] < U.byLevel[3] && U.byLevel[3] < U.byLevel[4], `${st}: more each level up`);
    const capV = new Set(Array.from(r.index.subarray(0, U.capIndex))).size;
    const S = strandStyle(st);
    const slotsUsed = new Set();
    for (let v = capV; v < lay.length / 4; v += 2) if (lay[v * 4 + 2] === 0) slotsUsed.add(lay[v * 4 + 1]);
    if (!S) {
      assert.ok(U.short > 0 && U.guides === 0, `${st}: short cards`);
      continue;
    }
    assert.ok(U.fly.reduce((x, y) => x + y, 0) > 10, `${st}: flyaways`);
    let flyV = 0;
    for (let v = capV; v < lay.length / 4; v++) if (lay[v * 4 + 2] === 2) flyV++;
    assert.ok(flyV > 0, `${st}: flyaways marked`);
    if (isCurly(S)) {
      assert.ok([...slotsUsed].every((x) => x >= firstCurly), `${st}: the curly slots alone`);
      // twisting: along a card its side turns round its line (the side's direction changes a lot between segments)
      const per = U.perCard / 6;
      let turned = 0;
      for (let k = 0; k < 50; k++) {
        const v0 = capV + k * (per + 1) * 2;
        const sAt = (s) => { const v = v0 + s * 2; const x = [side[v * 3], side[v * 3 + 1], side[v * 3 + 2]]; const l = Math.hypot(...x) || 1; return x.map((y) => y / l); };
        let minDot = 1;
        for (let s = Math.round(per * 0.3); s < per; s++) { const a = sAt(s), b = sAt(Math.round(per * 0.3)); minDot = Math.min(minDot, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]); }
        if (minDot < 0.3) turned++;
      }
      assert.ok(turned > 30, `${st}: ${turned} of 50 cards twist round their lock`);
    } else assert.ok([...slotsUsed].every((x) => x < firstCurly), `${st}: the straight slots`);
  }
});

test('the crown\'s cards lie flat on it (no fins standing on edge: the crown band), facing out from the skull', () => {
  const r = cardsOf('long'), U = r.userData, per = U.perCard / 6;
  const pos = r.attrs.position[0], side = r.attrs.aSide[0], nrm = r.attrs.normal[0];
  const capV = new Set(Array.from(r.index.subarray(0, U.capIndex))).size;
  let crown = 0, flat = 0;
  for (let k = 0; k < U.guides; k++)
    for (let s = 1; s <= 3; s++) {
      const v = capV + k * (per + 1) * 2 + s * 2;
      const h = toHead(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
      if (h[1] < 0.06) continue;
      crown++;
      // the card's side lies along the skull (across its radius), its normal along the radius
      const rr = Math.hypot(...h), hn = h.map((x) => x / rr);
      const h2 = toHead(pos[v * 3] + nrm[v * 3], pos[v * 3 + 1] + nrm[v * 3 + 1], pos[v * 3 + 2] + nrm[v * 3 + 2]);
      const nh = [0, 1, 2].map((m) => h2[m] - h[m]);
      const nl = Math.hypot(...nh) || 1;
      if ((nh[0] * hn[0] + nh[1] * hn[1] + nh[2] * hn[2]) / nl > 0.6) flat++;
    }
  assert.ok(crown > 100, `${crown} crown points`);
  assert.ok(flat > crown * 0.85, `${flat} of ${crown} crown points facing out from the skull`);
});

test('short hair as short cards over the cap: rooted on the scalp, lying along it, a layer a pass', () => {
  const G2 = resolveGroom('human', { hair: 'short' }, null);
  const r = clumpCardArrays(src, G2, 'short', { seed: 2 });
  const U = r.userData, pos = r.attrs.position[0], per = U.perCard / 6;
  assert.equal(U.short, CARD_RULES.short.count);
  assert.equal(U.byLevel[1], U.capIndex + U.short * U.perCard, 'low: a layer');
  assert.equal(U.byLevel[3], U.capIndex + U.short * 2 * U.perCard, 'high: two');
  assert.equal(U.byLevel[4], U.capIndex + U.short * 3 * U.perCard, 'ultra: three');
  const capV = new Set(Array.from(r.index.subarray(0, U.capIndex))).size;
  let onScalp = 0, low = 0, n = 0;
  for (let c = 0; c < U.short * 3; c += 7) {
    const v0 = capV + c * (per + 1) * 2, v1 = v0 + per * 2;
    const h0 = toHead(pos[v0 * 3], pos[v0 * 3 + 1], pos[v0 * 3 + 2]), h1 = toHead(pos[v1 * 3], pos[v1 * 3 + 1], pos[v1 * 3 + 2]);
    n++;
    if (scalpMask(h0) > 0.25) onScalp++;
    // the tip no more than a centimetre off the skull: lying along it, not standing up
    if (Math.hypot(...h1) - skull.at(h1) < 0.012) low++;
  }
  assert.ok(onScalp > n * 0.9, `${onScalp} of ${n} rooted on the scalp`);
  assert.ok(low > n * 0.9, `${low} of ${n} lying along it`);
});
