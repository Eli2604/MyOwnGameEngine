import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { scalpMask, ictSkull, bodyCapsules, strandArrays, strandStyle } from '../src/operator/hairStrands.js';
import { CARD_RULES, clumpCardArrays, scalpCapArrays } from '../src/operator/hairCards.js';
import { toHead, faceRegions, shortGuideArrays } from '../src/operator/hairBuild.js';
import { paintedZones, scalpZoneSrc, scalpShare, rootChecked, HAIR_ZONE_RULES } from '../src/operator/hairZones.js';
import { resolveGroom } from '../src/sim/groom.js';
import { paintZone, presetStrokes } from '../src/sim/hairMask.js';

// FEAT-418 stage 2b (WP-HAIRZONE2B, docs/plans/history/hair-growth-brushes.md): the scalp grown from its painted zones. The cap
// (scalpCapArrays, clumpCardArrays' cap), the strands (strandArrays), the clump and short cards and the editor's short
// guides (shortGuideArrays) read the scalp's grow (operator/hairZones.js scalpZoneSrc): the built-in scalp's painted delta
// over its hairline and the user's zones of base scalp with their own fields. Nothing painted: the same arrays, byte for byte.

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
/** The ICT head as hairGroom.js ictSrc gives it (a new object each time, as there). */
const srcOf = () => ({ P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), mask: (i) => (i < se ? sm(i) : 0), skin: (i) => i < se, skull, caps, bones: { head: 5, neck: 4, chest: 3 } });
const headOf = (p) => toHead(p[0], p[1], p[2]);
const LONG = { hair: 'long', hairColour: '#1c1410', groom: { v: 1, regions: { scalp: { len: 0.45, dens: 0.95, clump: 0.45, curl: 0.2, lie: 0.7, root: '#3b2414', tip: '#7c5534' } } } };

/** A front patch of the scalp: the middle of the hairline's front, on the skin (head-local), and its radius. */
const FRONT = (() => {
  let best = null;
  for (let i = 0; i < se; i++) {
    const h = [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
    if (sm(i) < 0.95 || Math.abs(h[0]) > 0.015) continue;
    if (!best || h[2] > best[2]) best = h;
  }
  // (a little back over the head from the very front, so the patch sits inside the hairline)
  let c = null, d = Infinity;
  for (let i = 0; i < se; i++) {
    const h = [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
    if (sm(i) < 0.95 || Math.abs(h[0]) > 0.01) continue;
    const e = Math.abs(h[2] - (best[2] - 0.02));
    if (e < d) (d = e), (c = h);
  }
  return { c, r: 0.025 };
})();
const inPatch = (h, k = 0.5) => Math.hypot(h[0] - FRONT.c[0], h[1] - FRONT.c[1], h[2] - FRONT.c[2]) < FRONT.r * k;
/** A groom with the front patch shaved (the built-in scalp's own zone), on the looks given. */
function shaved(L) {
  const g = paintZone(L.groom ?? { v: 1 }, 'scalp', [{ pts: [FRONT.c], r: FRONT.r, strength: 1, falloff: 'constant', op: 'shave' }], { mirror: false }).groom;
  return resolveGroom('human', L, g);
}
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
function sameArrays(A, B, what) {
  assert.ok(A && B, `${what}: both built`);
  assert.deepEqual(Object.keys(A.attrs).sort(), Object.keys(B.attrs).sort(), `${what}: the same attributes`);
  for (const k of Object.keys(A.attrs)) assert.equal(Buffer.compare(bytes(A.attrs[k][0]), bytes(B.attrs[k][0])), 0, `${what}: ${k} byte for byte`);
  assert.equal(Buffer.compare(bytes(A.index), bytes(B.index)), 0, `${what}: the index byte for byte`);
  assert.deepEqual(A.userData, B.userData, `${what}: userData`);
}
/** The cards' roots (aCard.x 0) of a card geometry: head-local, those drawn (aSide not zero); kind: aLay.z (0 a card, 1 the cap). */
function rootsOf(A, kind = 0) {
  const pos = A.attrs.position[0], card = A.attrs.aCard[0], side = A.attrs.aSide[0], lay = A.attrs.aLay?.[0], out = [];
  for (let v = 0; v < pos.length / 3; v++) {
    if (card[v * 4] !== 0 || (lay && lay[v * 4 + 2] !== kind)) continue;
    if (Math.hypot(side[v * 3], side[v * 3 + 1], side[v * 3 + 2]) < 1e-9) continue;
    out.push(headOf([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]));
  }
  return out;
}
/** The cap's vertices (aLay.z 1) with some opacity (aLay.w), head-local. */
function capOf(A) {
  const pos = A.attrs.position[0], lay = A.attrs.aLay[0], out = [];
  for (let v = 0; v < pos.length / 3; v++) if (lay[v * 4 + 2] === 1 && lay[v * 4 + 3] > 0.01) out.push(headOf([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]));
  return out;
}

test('nothing painted (no mask, an empty one, a zone of his own unpainted): the scalp\'s arrays byte for byte as before', () => {
  for (const L of [LONG, { hair: 'short' }]) {
    const G0 = resolveGroom('human', L, L.groom ?? null);
    const g1 = { ...(L.groom ?? { v: 1 }), zones: { scalp: { mask: '' }, crest: { base: 'scalp', len: 0.1, thick: 2, rootDark: 0.6 } } };
    const G1 = resolveGroom('human', L, g1);
    assert.equal(paintedZones(G1, 'scalp'), null, 'an empty paint layer paints nothing');
    const s = srcOf();
    assert.equal(scalpZoneSrc(s, G1), s, 'the src itself: the generators as before');
    assert.equal(scalpShare(s, G1, 0.05, 0.05), 1);
    sameArrays(clumpCardArrays(srcOf(), G0, L.hair, { seed: 3 }), clumpCardArrays(srcOf(), G1, L.hair, { seed: 3 }), `${L.hair}: the clump cards and the cap`);
    sameArrays(scalpCapArrays(srcOf(), G0, L.hair, { seed: 3 }), scalpCapArrays(srcOf(), G1, L.hair, { seed: 3 }), `${L.hair}: the cap`);
    if (strandStyle(L.hair)) sameArrays(strandArrays(srcOf(), G0, L.hair, { seed: 3 }), strandArrays(srcOf(), G1, L.hair, { seed: 3 }), `${L.hair}: the strands`);
    else assert.deepEqual(shortGuideArrays(srcOf(), G1, L.hair, { seed: 3 }).guides, shortGuideArrays(srcOf(), G0, L.hair, { seed: 3 }).guides, 'short guides');
  }
  // the sculpted head's regions: the same with the groom passed
  const id = new Float32Array(n).map((_, i) => (i < se && sm(i) > 0.5 ? 19 : 1));
  const geo = { attributes: { position: { array: P, itemSize: 3 }, normal: { array: N, itemSize: 3 }, aId: { array: id, itemSize: 1 } }, index: { array: I } };
  const G1 = resolveGroom('human', { hair: 'short' }, { v: 1, zones: { scalp: { mask: '' } } });
  const r0 = faceRegions(geo, null), r1 = faceRegions(geo, null, G1);
  for (let i = 0; i < se; i += 5) assert.deepEqual(r1(i, headOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])), r0(i, headOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])));
});

test('a front patch painted away: no cap, no strands, no cards and no guides rooted there; fewer strands', () => {
  assert.ok(FRONT.c, 'the front of the scalp found');
  const G0 = resolveGroom('human', LONG, LONG.groom), G = shaved(LONG);
  assert.ok(paintedZones(G, 'scalp')?.builtIn, 'the scalp\'s own zone painted');
  // the cap and the clump cards (long hair): none in the patch, some there unpainted
  const A0 = clumpCardArrays(srcOf(), G0, 'long', { seed: 3 }), A = clumpCardArrays(srcOf(), G, 'long', { seed: 3 });
  assert.ok(capOf(A0).filter((h) => inPatch(h)).length > 0, 'unpainted: the cap covers the patch');
  assert.equal(capOf(A).filter((h) => inPatch(h)).length, 0, 'painted away: no cap there (no bald cap under strands, none without them)');
  assert.ok(rootsOf(A0).filter((h) => inPatch(h)).length > 0, 'unpainted: cards rooted in the patch');
  assert.equal(rootsOf(A).filter((h) => inPatch(h)).length, 0, 'painted away: no card rooted there');
  // the fine strands
  const S0 = strandArrays(srcOf(), G0, 'long', { seed: 3 }), S = strandArrays(srcOf(), G, 'long', { seed: 3 });
  assert.ok(rootsOf(S0).filter((h) => inPatch(h)).length > 0, 'unpainted: strands rooted in the patch');
  assert.equal(rootsOf(S).filter((h) => inPatch(h)).length, 0, 'painted away: no strand rooted there');
  assert.ok(S.userData.cards < S0.userData.cards, `the counts by the painted area: ${S.userData.cards} against ${S0.userData.cards}`);
  // short hair: its cap, its short cards and the editor's guides
  const Gs0 = resolveGroom('human', { hair: 'short' }, null), Gs = shaved({ hair: 'short' });
  const C0 = scalpCapArrays(srcOf(), Gs0, 'short', { seed: 2 }), C = scalpCapArrays(srcOf(), Gs, 'short', { seed: 2 });
  assert.ok(capOf(C0).filter((h) => inPatch(h)).length > 0 && rootsOf(C0).filter((h) => inPatch(h)).length > 0, 'unpainted: short hair\'s cap and cards there');
  assert.equal(capOf(C).filter((h) => inPatch(h)).length, 0, 'short hair: no cap there');
  assert.equal(rootsOf(C).filter((h) => inPatch(h)).length, 0, 'short hair: no card there');
  assert.ok(C.userData.short < C0.userData.short, 'fewer short cards a layer');
  const g = shortGuideArrays(srcOf(), Gs, 'short', { seed: 2 });
  assert.ok(g.guides.length > 0 && g.guides.every((L) => !inPatch(L.r.h)), 'the editor\'s short guides: none in the patch');
  // the sculpted head's shells: its scalp's vertices in the patch not hair's
  const id = new Float32Array(n).map((_, i) => (i < se && sm(i) > 0.5 ? 19 : 1));
  const geo = { attributes: { position: { array: P, itemSize: 3 }, normal: { array: N, itemSize: 3 }, aId: { array: id, itemSize: 1 } }, index: { array: I } };
  const reg = faceRegions(geo, null, Gs);
  let bare = 0, kept = 0;
  for (let i = 0; i < se; i++) {
    if (id[i] !== 19) continue;
    const h = [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
    if (inPatch(h)) bare += reg(i, h) ? 0 : 1;
    else if (!inPatch(h, 1.6)) kept += reg(i, h)?.[0] === 'scalp' ? 1 : 0;
  }
  assert.ok(bare > 0 && kept > 0, `the shells: ${bare} scalp vertices bare in the patch, ${kept} kept away from it`);
});

test('the receding hairline preset: the temples bare, the rest as grown', () => {
  const S = presetStrokes('recede');
  const g = paintZone({ v: 1 }, S.zone, S.strokes, { mirror: S.mirror, base: S.base }).groom;
  const G = resolveGroom('human', { hair: 'short' }, g), G0 = resolveGroom('human', { hair: 'short' }, null);
  const near = (h) => S.strokes[0].pts.some((p) => Math.hypot(Math.abs(h[0]) - p[0], h[1] - p[1], h[2] - p[2]) < S.strokes[0].r * 0.4);
  const C0 = scalpCapArrays(srcOf(), G0, 'short', { seed: 2 }), C = scalpCapArrays(srcOf(), G, 'short', { seed: 2 });
  const n0 = rootsOf(C0).filter(near).length, n1 = rootsOf(C).filter(near).length;
  assert.ok(n0 > 0, `his temples have short cards unpainted: ${n0}`);
  assert.ok(n1 < n0 * 0.5, `receded: ${n1} against ${n0}`);
});

test('a zone of his own on the scalp grows its own length (it takes the scalp where painted); on a bald head, only there', () => {
  const crest = (L, props) => {
    const g = paintZone(L.groom ?? { v: 1 }, 'crest', [{ pts: [FRONT.c], r: FRONT.r, strength: 1, falloff: 'constant' }], { mirror: false, base: 'scalp', props }).groom;
    return resolveGroom('human', L, g);
  };
  const G = crest(LONG, { len: 0.15, dens: 0.9 });
  const Z = paintedZones(G, 'scalp');
  assert.ok(Z && !Z.builtIn && Z.own.length === 1 && Z.own[0].name === 'crest', 'the crest a zone of its own');
  const g = strandArrays(srcOf(), G, 'long', { seed: 3, guides: true });
  const inside = g.guides.filter((L) => inPatch(L.r.h)), outside = g.guides.filter((L) => !inPatch(L.r.h, 1.6));
  assert.ok(inside.length > 0 && outside.length > 0, `guides in the crest (${inside.length}) and away from it (${outside.length})`);
  for (const L of inside) assert.ok(Math.abs(L.glen - 0.15) < 1e-6, `a crest guide its own length: ${L.glen}`);
  for (const L of outside) assert.ok(Math.abs(L.glen - 0.45) < 1e-6, `the scalp's own length away from it: ${L.glen}`);
  // its own thickness on its cards
  const thick = strandArrays(srcOf(), crest(LONG, { len: 0.15, dens: 0.9, thick: 2 }), 'long', { seed: 3, guides: true });
  assert.ok(thick.guides.filter((L) => inPatch(L.r.h)).every((L) => L.thick === 2), 'thick on its guides');
  // a bald head: the crest's cap and short cards only in it, fewer than a whole head's
  const B = crest({ hair: 'none' }, { len: 0.02, dens: 0.9 });
  const C = scalpCapArrays(srcOf(), B, 'none', { seed: 2 });
  assert.ok(C && C.userData.short > 0, 'the crest grows on a bald head');
  const R = rootsOf(C), cap = capOf(C);
  assert.ok(R.length > 0 && R.every((h) => inPatch(h, 1.3)), 'its cards only in the crest');
  assert.ok(cap.length > 0 && cap.every((h) => inPatch(h, 1.3)), 'its cap only in the crest');
  assert.ok(C.userData.short < CARD_RULES.short.count * 0.5, `its count by its area: ${C.userData.short}`);
});

test('the level of detail: the far levels draw the triangles\' pick and the cap; the close levels look each root up (rules)', () => {
  const Z = HAIR_ZONE_RULES.scalp;
  assert.ok(Z && Z.rootLevel > 0 && Z.rootLeast > 0 && Z.share[0] < 1 && Z.share[1] >= 1, 'hairZones.json scalp');
  assert.equal(Z.rootLeast, CARD_RULES.cap.edge[0], 'a root kept where the cap is not clear');
  const first = (c) => Math.min(...Object.entries(CARD_RULES.levels).filter(([, L]) => L.perGuide > c).map(([l]) => Number(l)));
  for (let c = 0; c < 3; c++) assert.equal(rootChecked(c), first(c) >= Z.rootLevel, `pass ${c} (first drawn at level ${first(c)})`);
  assert.equal(rootChecked(0), false, 'the first pass (every level) by its guide\'s triangle');
});
