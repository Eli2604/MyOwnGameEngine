import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { scalpMask, ictSkull, bodyCapsules } from '../src/operator/hairStrands.js';
import { CARD_RULES, clumpCardArrays } from '../src/operator/hairCards.js';
import { HAIR_CARD_COLOUR, hairCardMaterial } from '../src/operator/hairCardMaterial.js';
import { toHead } from '../src/operator/hairBuild.js';
import { resolveGroom } from '../src/sim/groom.js';

// WP-SCALPHAIR (FEAT-289, round 376): the lead's shot of human.html?dress=gym&dist=0.6 showed the default man's short hair as
// separate flakes with a pale scalp between them and a speckled hairline, and the same head with &cold=1&bodyHair=1 darker and
// fuller. The cap took the strands' highlights whole (a broad white sheen between the cards), its hairline was a comb of 1.1 mm
// teeth, the cards at the hairline as long as the crown's; and the shot was taken at the fourth frame, the shells in or not by
// how fast the worker or the figure cache answered.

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
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), mask: (i) => (i < se ? sm(i) : 0), skull: ictSkull(H, se), caps: bodyCapsules(RAG), bones: { head: 5, neck: 4, chest: 3 } };
// (human.html's default man: short hair, dark brown)
const MAN = resolveGroom('human', { hair: 'short', hairColour: '#3b2a1a' }, null);
const area = (p, a, b, c) => {
  const e1 = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), e2 = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
  return Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
};

test('the rules: the cap a small share of the highlights, finer strands; the short cards thinning towards the hairline', () => {
  const C = CARD_RULES.cap, S = CARD_RULES.short;
  assert.ok(C.spec > 0 && C.spec < 0.5, 'the cap: the roots under the cards, a small share of the highlights');
  assert.ok(C.stripes > 900, 'the cap\'s strands finer than the old 1.1 mm');
  assert.ok(S.edge[0] < S.edge[1] && S.edgeLen > 0 && S.edgeLen < 1 && S.edgeWidth > 0 && S.edgeWidth < 1);
});

test('the material: the cap\'s highlight share and its strands\' own shift, its strands a metre (WebGL and WebGPU)', () => {
  const U = hairCardMaterial().userData.hair;
  assert.equal(U.uHcAlpha.value.w, CARD_RULES.cap.spec);
  // (WP-SCALPHAIR2: each strand's own shift faded with its other own terms where a strand covers few pixels, cap.fine)
  assert.ok(HAIR_CARD_COLOUR.includes('hcSid = mix(0.5, hcR, hcFine);') && HAIR_CARD_COLOUR.includes('hcSpecK = uHcAlpha.w;'));
  assert.ok(HAIR_CARD_COLOUR.includes(`float hcX = dot(vCapP, hcS) * ${CARD_RULES.cap.stripes.toFixed(1)};`));
  assert.ok(!HAIR_CARD_COLOUR.includes('* 900.0'), 'no old stripes');
  // (the cap's share before the coverage's: a card's and a flyaway's as before)
  assert.ok(HAIR_CARD_COLOUR.indexOf('hcSpecK = uHcAlpha.w;') < HAIR_CARD_COLOUR.indexOf('hcSpecK *= smoothstep(uHcEdge.y, uHcEdge.z, hcA);'));
  const tsl = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(tsl, /dot\(vCapP, capS\)\.mul\(HAIR_CARDS\.cap\.stripes \?\? 900\)/);
  assert.match(tsl, /sid\.assign\(select\(cap, mix\(float\(0\.5\), hR, fine\), select\(fly, vId,/);
  assert.match(tsl, /specK\.assign\(select\(cap, alphaI\.w, select\(fly, clamp\(vLay\.w/);
});

test('the default man\'s cap covers his scalp opaque: no skin between the cards where hair grows', () => {
  const r = clumpCardArrays(src, MAN, 'short', { seed: 3 });
  const U = r.userData, lay = r.attrs.aLay[0], pos = r.attrs.position[0], idx = r.index;
  assert.ok(U.capIndex > 0 && U.short === CARD_RULES.short.count);
  let A5 = 0, Ac = 0, Aop = 0;
  for (let t = 0; t < I.length; t += 3) if (src.tri(I[t], I[t + 1], I[t + 2]) > 0.5) A5 += area(P, I[t], I[t + 1], I[t + 2]);
  for (let t = 0; t < U.capIndex; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], ar = area(pos, a, b, c);
    Ac += ar;
    if (Math.min(lay[a * 4 + 3], lay[b * 4 + 3], lay[c * 4 + 3]) >= 0.8) Aop += ar;
  }
  assert.ok(Aop >= A5 * 0.95, `the cap opaque over the scalp: ${(Aop * 1e4).toFixed(0)} of ${(A5 * 1e4).toFixed(0)} cm²`);
  assert.ok(Aop >= Ac * 0.85, 'its soft edge a narrow band');
});

test('the short cards rooted towards the hairline shorter and narrower than the crown\'s', () => {
  const r = clumpCardArrays(src, MAN, 'short', { seed: 3 });
  const U = r.userData, pos = r.attrs.position[0], side = r.attrs.aSide[0], segs = U.perCard / 6, perV = (segs + 1) * 2;
  const capV = new Set(Array.from(r.index.subarray(0, U.capIndex))).size;
  const edge = { len: 0, w: 0, n: 0 }, crown = { len: 0, w: 0, n: 0 };
  for (let c = 0; c < U.short; c++) {
    const v0 = capV + c * perV;
    const root = [0, 1, 2].map((k) => (pos[v0 * 3 + k] + pos[(v0 + 1) * 3 + k]) / 2);
    let len = 0;
    for (let s = 0; s < segs; s++) {
      const a = v0 + s * 2, b = v0 + (s + 1) * 2;
      len += Math.hypot(pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]);
    }
    const w = Math.hypot(side[v0 * 3], side[v0 * 3 + 1], side[v0 * 3 + 2]);
    const m = scalpMask(toHead(root[0], root[1], root[2]));
    const B = m < 0.85 ? edge : m > 0.98 ? crown : null;
    if (B) (B.len += len), (B.w += w), B.n++;
  }
  assert.ok(edge.n >= 8 && crown.n > 100, `cards at the edge ${edge.n}, at the crown ${crown.n}`);
  assert.ok(edge.len / edge.n < (crown.len / crown.n) * 0.9, 'shorter at the hairline');
  assert.ok(edge.w / edge.n < (crown.w / crown.n) * 0.9, 'narrower at the hairline');
});

test('the same person\'s hair the same on every build (no random draw added, the seed his)', () => {
  const a = clumpCardArrays(src, MAN, 'short', { seed: 3 }), b = clumpCardArrays(src, MAN, 'short', { seed: 3 });
  for (const k of Object.keys(a.attrs)) assert.deepEqual(Buffer.from(a.attrs[k][0].buffer, a.attrs[k][0].byteOffset, a.attrs[k][0].byteLength), Buffer.from(b.attrs[k][0].buffer, b.attrs[k][0].byteOffset, b.attrs[k][0].byteLength), k);
  assert.deepEqual(Array.from(a.index), Array.from(b.index));
  // (his body hair's zones do not move his scalp's seed: sim/groom.js seedKey is the style base's)
  const withBody = resolveGroom('human', { hair: 'short', hairColour: '#3b2a1a' }, { v: 1, regions: { body: { len: 0.012, dens: 0.6 } } });
  assert.equal(withBody.seedKey, MAN.seedKey);
});

test('human.html: faceLab.ready once his head, hair and clothes are in (not the fourth frame), at most readyWait after it', () => {
  const html = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  assert.ok(!/frames === 4\) \(lab\.ready = true\)/.test(html), 'not ready at the fourth frame');
  assert.match(html, /if \(\+\+frames === 4\) lab\.times\.ready = /);
  assert.match(html, /const READY_WAIT_MS = num\('readyWait', 60\) \* 1000;/);
  assert.match(html, /settledFrame != null && frames - settledFrame >= 2\) \|\| performance\.now\(\) - lab\.times\.t0 - lab\.times\.ready > READY_WAIT_MS\)\) \(lab\.ready = true\), \(lab\.settled = settledFrame != null\)/);
});
