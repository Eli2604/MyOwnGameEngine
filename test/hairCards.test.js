import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure, jawLine } from '../src/operator/ictHead.js';
import { HAIR_RULES, scalpMask, ictSkull, bodyCapsules, insideCapsules, ictBeardMask, beardEdge, lipDistance } from '../src/operator/hairStrands.js';
import { CARD_RULES, cardLevel, levelRules, clumpCardArrays, scalpCapArrays, bakeStrandAtlas, atlasCoverage, pixelCover, browCardArrays, browDensity, BROW_LAY, browTint, isCurly, MAX_LEVEL, beardCardArrays, beardFollow, capOpen } from '../src/operator/hairCards.js';
import { HAIR_CARD_FRAG, HAIR_CARD_COLOUR, HAIR_CARD_LIGHT, HAIR_CARD_VERT, HAIR_CARD_NORMAL, hairCardMaterial, cardMsaa, cardWetPeak } from '../src/operator/hairCardMaterial.js';
import { wetGloss } from '../src/render/furShade.js';
import { BEARD_STYLES } from '../src/sim/groom.js';
import { strandStyle } from '../src/operator/hairStrands.js';
import { browMask, browY, toHead } from '../src/operator/hairBuild.js';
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
  // (WP-HAIRSOFT, cap.open: under long hair the cap the innermost layer as before; under short hair a layer further out and
  // drawn towards the tip's colour, so the gaps between short cards read as the roots, not dark holes)
  assert.ok(capVerts.every((v) => lay[v * 4] === 0), 'long hair: the cap at layer 0');
  const sLay = short.attrs.aLay[0], sCap = Array.from(new Set(Array.from(short.index.subarray(0, short.userData.capIndex))));
  const O = CARD_RULES.cap.open;
  assert.ok(sCap.every((v) => Math.abs(sLay[v * 4] - O.layer) < 1e-6), 'short hair (2.2 cm): the cap open, its layer cap.open.layer');
  assert.equal(capOpen(O.len[0]), 1);
  assert.equal(capOpen(O.len[1]), 0);
  assert.ok(capOpen(0.45) === 0 && capOpen(0.022) === 1 && Math.abs(capOpen((O.len[0] + O.len[1]) / 2) - 0.5) < 1e-9);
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
  // (WP-BROWFIX: each card one hair, the single-strand branch on the outer layer, not a slot of the atlas: a lock of
  // strands squeezed into a card a few pixels wide drew opaque grey flakes)
  const lay = r.attrs.aLay[0];
  for (let i = 0; i < lay.length; i += 4) assert.ok(lay[i] === BROW_LAY[0] && lay[i + 2] === BROW_LAY[2], 'a single hair on the outer layer');
  assert.deepEqual([BROW_LAY[0], BROW_LAY[2]], [1, 2]);
  assert.match(HAIR_CARD_COLOUR, /vLay\.z > 1\.5[\s\S]*one strand down the middle/, 'the shader\'s single strand: z 2');
  const BW = CARD_RULES.brows.width;
  assert.ok(BW[0] <= 0.0006 && BW[1] < BW[0], `a hair's card, thin and tapering (${BW})`);
  for (const L of [3, 4]) assert.ok(CARD_RULES.levels[L].brows >= 200, 'enough hairs a side for a brow of single hairs');
  // the colour: the groom's brows (his hair's, a little darker at the root), else his face's own
  const c0 = r.attrs.aRoot[0], c1 = r.attrs.aTip[0];
  const want0 = G.regions.brows.root, want1 = G.regions.brows.tip;
  const hx = (a) => '#' + [0, 1, 2].map((k) => a[k].toString(16).padStart(2, '0')).join('');
  assert.equal(hx(c0), want0);
  assert.equal(hx(c1), want1);
  assert.equal(browTint({ face: {} }), null);
  assert.deepEqual(browTint({ face: { brows: '#ff8000' } }).map((x) => Math.round(x * 255)), [255, 128, 0]);
});

// WP-BROWFIX2 (FEAT-291): the lead's shot at ultra, 0.35 m: each brow's inner end cut square (the roots by whole triangles in
// the mask; the painted band a hard step), the two brows two colours (a highlight along every hair of one brow, none on the
// other), heavy and spiky at the ends (straight hairs off a curving brow ridge and temple, random roots clumping).
test('the brows at ultra: soft at the inner end, the two sides alike (roots, normals, colour), spaced, none standing off the skin', () => {
  const BR = CARD_RULES.brows, count = CARD_RULES.levels[MAX_LEVEL].brows;
  const r = browCardArrays(H, P, N, I, se, G, count, { seed: 5 });
  const pos = r.attrs.position[0], nrm = r.attrs.normal[0], c0 = r.attrs.aRoot[0], per = r.userData.perCard / 6, pv = (per + 1) * 2;
  const side = { L: { roots: [], n: [0, 0, 0], col: [0, 0, 0] }, R: { roots: [], n: [0, 0, 0], col: [0, 0, 0] } };
  for (let c = 0; c < r.userData.cards; c++) {
    const v0 = c * pv, h0 = toHead(pos[v0 * 3], pos[v0 * 3 + 1], pos[v0 * 3 + 2]), S = side[h0[0] > 0 ? 'L' : 'R'];
    S.roots.push(h0);
    // (the normal head-local: the figure's frame is the head's, turned)
    const nh = toHead(pos[v0 * 3] + nrm[v0 * 3], pos[v0 * 3 + 1] + nrm[v0 * 3 + 1], pos[v0 * 3 + 2] + nrm[v0 * 3 + 2]).map((x, k) => x - h0[k]);
    for (let k = 0; k < 3; k++) (S.n[k] += nh[k]), (S.col[k] += c0[v0 * 3 + k]);
    // every root where the soft density has brows (on the skin: the root lifted brows.lift along its normal)
    const hs = h0.map((x, k) => x - nh[k] * BR.lift);
    assert.ok(browDensity(hs) > 0.003, `root ${c} outside the brows (density ${browDensity(hs).toFixed(4)})`);
  }
  assert.equal(side.L.roots.length, count);
  assert.equal(side.R.roots.length, count);
  // the two sides mirrored: the mean normal (x mirrored), the colour, the roots' spread along the brow
  const mn = (S) => S.n.map((x) => x / S.roots.length);
  const nL = mn(side.L), nR = mn(side.R);
  assert.ok(Math.abs(nL[0] + nR[0]) < 0.06 && Math.abs(nL[1] - nR[1]) < 0.06 && Math.abs(nL[2] - nR[2]) < 0.06, `mirrored normals ${nL.map((x) => x.toFixed(2))} / ${nR.map((x) => x.toFixed(2))}`);
  assert.deepEqual(side.L.col.map((x) => Math.round(x / count)), side.R.col.map((x) => Math.round(x / count)), 'one colour both sides');
  const bins = (S) => {
    const b = new Array(14).fill(0);
    for (const h of S.roots) b[Math.min(13, Math.floor(Math.abs(h[0]) * 250))]++;
    return b;
  };
  const bL = bins(side.L), bR = bins(side.R);
  for (let i = 0; i < 14; i++) assert.ok(Math.abs(bL[i] - bR[i]) <= Math.max(8, 0.3 * Math.max(bL[i], bR[i])), `the sides' roots at ${i * 4}..${i * 4 + 4} mm: ${bL[i]} / ${bR[i]}`);
  // no hard cut at the inner end: the roots' count by mm from the inner end rises over several mm, not at once
  for (const S of [side.L, side.R]) {
    const ax = S.roots.map((h) => Math.abs(h[0])).sort((a, b) => a - b), x0 = ax[0];
    const by = (a, b) => ax.filter((x) => x >= x0 + a && x < x0 + b).length;
    const first = by(0, 0.002), plateau = by(0.012, 0.022) / 5;
    assert.ok(first < 0.6 * plateau, `the inner end ramps: ${first} roots in its first 2 mm, ${plateau.toFixed(1)} a 2 mm further along`);
  }
  // the density soft along the brow's line: no step between samples 0.25 mm apart
  let prev = null, worst = 0;
  for (let x = 0.004; x < 0.065; x += 0.00025) {
    const d = browDensity([x, browY(x), 0.1]);
    if (prev !== null) worst = Math.max(worst, Math.abs(d - prev));
    prev = d;
  }
  assert.ok(worst < 0.08, `a soft density along the brow (worst step ${worst.toFixed(3)})`);
  // spaced: no two roots of a side within 0.3 mm (brows.gap × their spacing, ~0.6 mm at ultra; random roots clumped, some 0.01 mm apart)
  for (const S of [side.L, side.R]) {
    let m = Infinity;
    for (let i = 0; i < S.roots.length; i++) for (let j = i + 1; j < S.roots.length; j++) m = Math.min(m, Math.hypot(...S.roots[i].map((x, k) => x - S.roots[j][k])));
    assert.ok(m > 0.0003, `roots apart (nearest ${(m * 1000).toFixed(2)} mm)`);
  }
  // none stands off the skin: every vertex within lift + rise of the skin under it (its nearest skin vertex's plane)
  const sk = [];
  for (let i = 0; i < se; i++) if (browDensity([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]) > 0 || Math.abs(Math.abs(H[i * 3]) - 0.035) < 0.035 && Math.abs(H[i * 3 + 1] - 0.043) < 0.02 && H[i * 3 + 2] > 0.03) sk.push(i);
  let high = 0;
  for (let v = 0; v < pos.length / 3; v++) {
    const q = toHead(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    let bi = -1, bd = Infinity;
    for (const i of sk) {
      const d = (q[0] - H[i * 3]) ** 2 + (q[1] - H[i * 3 + 1]) ** 2 + (q[2] - H[i * 3 + 2]) ** 2;
      if (d < bd) (bd = d), (bi = i);
    }
    const nh = toHead(P[bi * 3] + N[bi * 3], P[bi * 3 + 1] + N[bi * 3 + 1], P[bi * 3 + 2] + N[bi * 3 + 2]).map((x, k) => x - H[bi * 3 + k]);
    const ht = q.reduce((s, x, k) => s + (x - H[bi * 3 + k]) * nh[k], 0);
    high = Math.max(high, ht);
  }
  assert.ok(high < BR.lift + BR.rise + 0.0003, `the highest hair ${(high * 1000).toFixed(2)} mm over the skin (lift + rise ${((BR.lift + BR.rise) * 1000).toFixed(2)})`);
  // a brow hair's share of the highlights (aLay.w), less than a flyaway's: the shaders scale both lobes by it
  assert.ok(BROW_LAY[3] > 0 && BROW_LAY[3] < 1 && BROW_LAY[3] === BR.spec);
  const lay = r.attrs.aLay[0];
  for (let i = 0; i < lay.length; i += 4) if (Math.abs(lay[i + 3] - BR.spec) > 1e-6) assert.fail('the brows\' highlight share');
  assert.match(HAIR_CARD_COLOUR, /hcSpecK = clamp\(vLay\.w/);
  assert.match(HAIR_CARD_LIGHT, /hcSpecK \*/);
  assert.match(readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8'), /specK\.assign\(select\(cap, alphaI\.w, select\(fly, clamp\(vLay\.w/);
  // the painted band under them fades in at the inner end (was a hard step: a square block)
  const gsrc = readFileSync(new URL('../src/operator/garment.js', import.meta.url), 'utf8');
  assert.ok(!/float brow=step\(/.test(gsrc), 'no hard step at the painted brow\'s inner end');
  assert.match(gsrc, /float brow=smoothstep\(\$\{f\(BP\.inner\[0\]\)\}/);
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

/* ---------- FEAT-357 (WP-BEARD): beards that hold up ---------- */
// The user, 2026-12-25: "no try to make AAA now". The beard was shells over the ICT head's skin, its line a shell's outline.
// Now cards and short strands from the strand atlas, rooted on the skin by the face's flow, thinning out to its line,
// hung on their roots' triangles so they move with the jaw and the lips; the wet highlight capped.
const beardOf = (beard) => resolveGroom('human', { hair: 'short', beard, hairColour: '#3b2a1a' }, null);
const beards = {};
const beardCards = (beard) => (beards[beard] ??= beardCardArrays(H, P, N, I, se, beardOf(beard), { jawLine }));
/** A card's root (its first segment's middle) and tip (its last's), figure space, from positions pos. */
const ends = (B, c, pos = B.attrs.position[0]) => {
  const per = B.userData.perV, v0 = c * per, v1 = v0 + per - 2;
  const mid = (v) => [0, 1, 2].map((k) => (pos[v * 3 + k] + pos[(v + 1) * 3 + k]) / 2);
  return [mid(v0), mid(v1)];
};
const headOf = (p) => toHead(p[0], p[1], p[2]);

test('every beard style builds cards: stubble (short cards on high and ultra only), short, full, a moustache in its zone; clean none', () => {
  assert.deepEqual(Object.keys(BEARD_STYLES).sort(), ['clean', 'full', 'moustache', 'short', 'stubble']);
  assert.equal(beardCardArrays(H, P, N, I, se, beardOf('clean'), { jawLine }), null, 'clean: none');
  const BR = CARD_RULES.beard;
  for (const beard of ['stubble', 'short', 'full', 'moustache']) {
    const B = beardCards(beard), U = B?.userData;
    assert.ok(B && U.cards > 0, `${beard}: cards`);
    assert.equal(B.index.length, U.cards * U.perCard);
    assert.equal(B.sgn.length, U.cards);
    // a prefix a level, growing
    const lv = Object.keys(BR.levels).map(Number).sort();
    for (let i = 1; i < lv.length; i++) assert.ok(U.byLevel[lv[i]] >= U.byLevel[lv[i - 1]], `${beard}: level ${lv[i]} draws at least level ${lv[i - 1]}'s`);
    assert.equal(U.byLevel[lv.at(-1)], B.index.length);
    for (let c = 0; c < U.cards; c++) for (let k = 0; k < 3; k++) assert.ok(B.tri[c * 3 + k] < se, 'rooted on the skin');
  }
  const st = beardCards('stubble').userData;
  assert.ok(st.stubble && st.byLevel[1] === 0 && st.byLevel[2] === 0 && st.byLevel[3] > 0, 'stubble: short cards from high only (its shells and the painted stubble below)');
  assert.equal(st.strands, 0);
  const full = beardCards('full').userData;
  assert.deepEqual(full.counts[4], BR.levels[4], 'a full beard: the rules\' counts');
  assert.ok(full.strands > 0, 'single strands over the cards');
  // a moustache: only on the upper lip, between the corners
  const M = beardCards('moustache'), L = HAIR_RULES.beard.lips, Z = HAIR_RULES.beard.moustache;
  for (let c = 0; c < M.userData.cards; c++) {
    const r = headOf(ends(M, c)[0]);
    assert.ok(Math.abs(r[0]) < Z.x + Z.soft && r[1] > L.y - 0.01, `a moustache root at ${r.map((x) => x.toFixed(3))}`);
  }
  assert.ok(M.userData.cards < full.cards * 0.2, 'far fewer than a full beard\'s');
  // lengths: stubble short, a full beard long
  const meanLen = (B) => {
    let t = 0;
    for (let c = 0; c < B.userData.cards; c++) t += B.attrs.aCard[0][c * B.userData.perV * 4 + 3];
    return t / B.userData.cards / BR.wind;
  };
  assert.ok(meanLen(beardCards('stubble')) < 0.004 && meanLen(beardCards('full')) > 0.008, `stubble ${meanLen(beardCards('stubble')).toFixed(4)} m, full ${meanLen(beardCards('full')).toFixed(4)} m`);
});

test('the beard lies by the face\'s flow: down on the chin, outward at the jaw, the moustache outward from the philtrum; none over the lower lip', () => {
  const B = beardCards('full');
  let chin = 0, chinDown = 0, jaw = 0, jawOut = 0;
  for (let c = 0; c < B.userData.cards; c++) {
    const [r, t] = ends(B, c).map(headOf), d = t.map((x, k) => x - r[k]);
    if (Math.abs(r[0]) < 0.015 && r[1] < -0.075 && r[1] > jawLine(r[2]) + 0.005) (chin++, d[1] < 0 && chinDown++);
    // (the jaw's sides, along its line round the chin: outward, away from the chin's middle)
    if (Math.abs(r[0]) > 0.02 && Math.abs(r[0]) < 0.05 && r[1] > jawLine(r[2]) && r[1] < jawLine(r[2]) + 0.03) (jaw++, Math.sign(r[0]) * d[0] > 0 && jawOut++);
    // (no tip over the lower lip: under the mouth they grow away from it)
    if (r[1] < HAIR_RULES.beard.lips.y) assert.ok(lipDistance(t) > -0.001, 'a tip over the lower lip');
  }
  assert.ok(chin > 20 && chinDown / chin > 0.9, `${chinDown}/${chin} on the chin lie down`);
  assert.ok(jaw > 20 && jawOut / jaw > 0.65, `${jawOut}/${jaw} at the jaw lie outward`);
  const M = beardCards('moustache');
  let side = 0, out = 0, down = 0;
  for (let c = 0; c < M.userData.cards; c++) {
    const [r, t] = ends(M, c).map(headOf);
    if (t[1] < r[1]) down++;
    if (Math.abs(r[0]) > 0.012) (side++, Math.sign(r[0]) * (t[0] - r[0]) > 0 && out++);
  }
  assert.ok(down / M.userData.cards > 0.9, 'the moustache hangs down');
  assert.ok(side > 5 && out / side > 0.8, `${out}/${side} of its sides outward from the philtrum`);
});

test('the beard\'s line thins over a band: fewer and shorter hairs out to it, not a shell\'s outline', () => {
  const E = HAIR_RULES.beard.edge;
  // the mask across the cheek's line falls off over the band, not at once
  const at = (y) => ictBeardMask([0.06, y, 0.05], HAIR_RULES.beard, jawLine);
  let y90 = null, y10 = null;
  for (let y = -0.07; y < 0.02; y += 0.0002) {
    const m = at(y);
    if (m < 0.9 && y90 == null) y90 = y;
    if (m < 0.1 && y10 == null) y10 = y;
  }
  assert.ok(y10 - y90 > E.band * 0.5, `the cheek's edge ${((y10 - y90) * 1000).toFixed(1)} mm wide`);
  const [d0, l0] = beardEdge(0.2), [d1, l1] = beardEdge(1);
  assert.ok(d0 < 0.15 && d1 === 1 && l0 < l1 * 0.6, 'thinner and shorter at the edge');
  // the cards: density per area and length out at the line against inside it
  const B = beardCards('full');
  const area = [0, 0], count = [0, 0], len = [0, 0];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]];
    if (v.some((x) => x >= se)) continue;
    const c = [0, 1, 2].map((k) => (H[v[0] * 3 + k] + H[v[1] * 3 + k] + H[v[2] * 3 + k]) / 3);
    const m = ictBeardMask(c, HAIR_RULES.beard, jawLine), bin = m > 0.85 ? 1 : m > 0.05 && m < 0.4 ? 0 : -1;
    if (bin < 0) continue;
    const e1 = [0, 1, 2].map((k) => H[v[1] * 3 + k] - H[v[0] * 3 + k]), e2 = [0, 1, 2].map((k) => H[v[2] * 3 + k] - H[v[0] * 3 + k]);
    area[bin] += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
  }
  for (let c = 0; c < B.userData.cards; c++) {
    const [r, t] = ends(B, c).map(headOf);
    const m = ictBeardMask(r, HAIR_RULES.beard, jawLine), bin = m > 0.85 ? 1 : m > 0.05 && m < 0.4 ? 0 : -1;
    if (bin < 0) continue;
    count[bin]++;
    len[bin] += Math.hypot(...t.map((x, k) => x - r[k]));
  }
  const dens = count.map((x, i) => x / area[i]), ml = len.map((x, i) => x / count[i]);
  assert.ok(count[0] > 10, `${count[0]} hairs in the band`);
  assert.ok(dens[0] < dens[1] * 0.5, `the band ${dens[0].toFixed(0)}/m², inside ${dens[1].toFixed(0)}/m²`);
  assert.ok(ml[0] < ml[1] * 0.8, `the band's hairs ${(ml[0] * 1000).toFixed(1)} mm, inside ${(ml[1] * 1000).toFixed(1)} mm`);
});

test('the beard\'s roots sit on the skin and follow the jaw and the lips: the mouth open, a smile', () => {
  const B = beardCards('full'), U = B.userData, BR = CARD_RULES.beard;
  const pos = new Float32Array(B.attrs.position[0].length), nrm = new Float32Array(pos.length), side = new Float32Array(pos.length);
  const rootOn = (Pp, c) => [0, 1, 2].map((k) => Pp[B.tri[c * 3] * 3 + k] * B.bary[c * 3] + Pp[B.tri[c * 3 + 1] * 3 + k] * B.bary[c * 3 + 1] + Pp[B.tri[c * 3 + 2] * 3 + k] * B.bary[c * 3 + 2]);
  // at rest, following gives the vertices as built
  beardFollow(B, P, pos, nrm, side);
  let worst = 0;
  for (let i = 0; i < pos.length; i++) worst = Math.max(worst, Math.abs(pos[i] - B.attrs.position[0][i]));
  assert.ok(worst < 1e-5, `at rest as built (${worst})`);
  for (let c = 0; c < U.cards; c += 7) {
    const d = Math.hypot(...ends(B, c, pos)[0].map((x, k) => x - rootOn(P, c)[k]));
    assert.ok(d < BR.lift * 1.5 + 1e-5, `a root ${(d * 1000).toFixed(2)} mm off the skin`);
  }
  // the mouth wide open and a smile: the face's own shapes (faceLife.json's visemes and emotions drive these)
  for (const [names, w] of [[['jawOpen'], 1], [['mouthSmile_L', 'mouthSmile_R'], 1], [['jawOpen', 'mouthStretch_L', 'mouthStretch_R'], 0.7]]) {
    const H2 = Float32Array.from(H);
    for (const nm of names) {
      const e = D.exprs[D.byName[nm]];
      assert.ok(e, nm);
      e.idx.forEach((v, j) => {
        for (let k = 0; k < 3; k++) H2[v * 3 + k] += w * e.d[j * 3 + k];
      });
    }
    const P2 = headToFigure(H2, n);
    beardFollow(B, P2, pos, nrm, side);
    let moved = 0, off = 0, turned = 0, chin = 0;
    for (let c = 0; c < U.cards; c++) {
      const r = rootOn(P2, c), [r2, t2] = ends(B, c, pos), [r0, t0] = ends(B, c);
      off = Math.max(off, Math.hypot(...r2.map((x, k) => x - r[k])));
      const m = Math.hypot(...r.map((x, k) => x - rootOn(P, c)[k]));
      if (m > 0.003) moved++;
      // (the length kept, the card turned with its skin)
      const a = t0.map((x, k) => x - r0[k]), b = t2.map((x, k) => x - r2[k]);
      assert.ok(Math.abs(Math.hypot(...a) - Math.hypot(...b)) < 1e-3, 'its length kept');
      if (names[0] === 'jawOpen' && headOf(r0)[1] < -0.08 && Math.abs(headOf(r0)[0]) < 0.02) {
        chin++;
        const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
        if (cos < Math.cos(0.05)) turned++;
      }
    }
    assert.ok(off < BR.lift * 1.5 + 1e-4, `${names}: the roots on the skin (${(off * 1000).toFixed(2)} mm)`);
    assert.ok(moved > 30, `${names}: ${moved} roots moved with the face`);
    if (names[0] === 'jawOpen') assert.ok(chin > 10 && turned / chin > 0.5, `${turned}/${chin} chin hairs turned with the jaw`);
  }
});

test('the levels per tier: ultra and high cards and strands, medium fewer cards, low opaque ones near; far painted', () => {
  const B = beardCards('full'), U = B.userData, BR = CARD_RULES.beard;
  const per = U.perCard;
  const at = (tier) => {
    const lvl = cardLevel(QUALITY_PRESETS[tier].figureLadder.hairCards, 'strands');
    return lvl ? U.byLevel[lvl] / per : 0;
  };
  assert.equal(at('ultra'), BR.levels[4].cards + BR.levels[4].strands);
  assert.equal(at('high'), BR.levels[3].cards + BR.levels[3].strands);
  assert.equal(at('medium'), BR.levels[2].cards);
  assert.equal(BR.levels[2].strands, 0, 'medium: no single strands');
  assert.ok(at('medium') < at('high') && at('high') < at('ultra'));
  // low: level 1, opaque (its level's solid), within the near reach only (cardLevel's lowNear); lowest none
  assert.equal(levelRules(1).solid, 1);
  assert.equal(cardLevel(QUALITY_PRESETS.low.figureLadder.hairCards, 'painted', true), 1);
  assert.equal(cardLevel(QUALITY_PRESETS.low.figureLadder.hairCards, 'painted', false), 0, 'far: painted');
  assert.equal(at('lowest'), 0);
  // the strands are single strands (aLay.z 2), after the level's cards
  const lay = B.attrs.aLay[0];
  let strands = 0;
  for (let c = 0; c < U.cards; c++) if (lay[c * U.perV * 4 + 2] === 2) strands++;
  assert.equal(strands, U.strands);
});

test('the wet highlight capped (hair cards: the beard\'s and the head hair\'s): at most shade.wetMax × the dry one, was ~3.2 ×', () => {
  const max = CARD_RULES.shade.wetMax;
  assert.ok(max > 1 && max <= 1.7);
  assert.equal(cardWetPeak(0), 1);
  assert.ok(wetGloss(1) * 2 > 3, 'uncapped it would be the gloss × the lobe\'s narrowing (~3.2)');
  for (const w of [0.25, 0.5, 1]) assert.ok(cardWetPeak(w) <= max + 1e-9 && cardWetPeak(w) >= 1, `wet ${w}: ${cardWetPeak(w)}`);
  assert.ok(cardWetPeak(1) > 1.3, 'still glossier wet');
  // the shaders: the WebGL path's and the WebGPU port's
  assert.match(HAIR_CARD_LIGHT, new RegExp(`min\\(1\\.0, ${max.toFixed(3).replace('.', '\\.')} / max\\(\\(1\\.0 \\+ hcWet\\) \\* furGloss`));
  const tsl = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(tsl, /wMax\.div\(max\(wet\.add\(1\)\.mul\(gloss\)/, 'the WebGPU port capped too');
});

test('WP-AGESKIN2: the fringe\'s edge without sparkle (alpha.edge) on both paths: specular AA, highlights by coverage, the strand shift faded, the coverage sharpened before the still dither', () => {
  const E = CARD_RULES.alpha.edge;
  assert.ok(E.aa > 0 && E.spec[0] < E.spec[1] && E.fade[0] < E.fade[1] && E.sharp[0] < E.sharp[1]);
  const m = hairCardMaterial(), U = m.userData.hair;
  assert.deepEqual([U.uHcEdge.value.x, U.uHcEdge.value.y, U.uHcEdge.value.z], [E.aa, E.spec[0], E.spec[1]]);
  assert.deepEqual([U.uHcFade.value.x, U.uHcFade.value.y, U.uHcFade.value.z, U.uHcFade.value.w], [...E.fade, ...E.sharp]);
  assert.ok(HAIR_CARD_FRAG.includes('uniform vec4 uHcEdge;') && HAIR_CARD_FRAG.includes('uniform vec4 uHcFade;'));
  assert.ok(HAIR_CARD_COLOUR.includes('hcSpecK *= smoothstep(uHcEdge.y, uHcEdge.z, hcA);'));
  assert.ok(HAIR_CARD_COLOUR.includes('hcSid = mix(hcT.a, 0.5, smoothstep(uHcFade.x, uHcFade.y, max(hcD.x, hcD.y)));'));
  assert.ok(HAIR_CARD_COLOUR.includes('if (hcTaa < 0.5) hcA = smoothstep(uHcFade.z, uHcFade.w, hcA);'));
  assert.ok(HAIR_CARD_LIGHT.includes('bR = sqrt(bR * bR + hcAa * hcAa);') && HAIR_CARD_LIGHT.includes('fwidth(hcTn)'));
  const gpu = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(gpu, /U\('uHcEdge', 'vec4'\)/);
  assert.match(gpu, /length\(fwidth\(Tn\)\)\.mul\(edge\.x\)/);
  assert.match(gpu, /smoothstep\(fade\.z, fade\.w, a\)\.lessThan\(hcIgn/);
});
