import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { scalpMask, ictSkull, bodyCapsules } from '../src/operator/hairStrands.js';
import { CARD_RULES, scalpCapArrays } from '../src/operator/hairCards.js';
import { HAIR_CARD_COLOUR, HAIR_CARD_FRAG, hairCardMaterial, CU } from '../src/operator/hairCardMaterial.js';
import { scalpStrandArrays, STRANDS, hairlineKeep, edgeNoise } from '../src/operator/scalpStrands.js';
import { toHead } from '../src/operator/hairBuild.js';
import { resolveGroom } from '../src/sim/groom.js';

// WP-HAIRSTRANDS2 (round 401, FEAT-463): the lead's shots (human.html?expr=frown|disgust&dist=0.5&age=70): the close-up short
// hair a flat black sheet with a hard, jagged edge across the forehead and temples. The cap the strands half cover was drawn
// as the innermost roots (dark, unlit, darkened by 0.55 more), its edge the scalp mask's step along the head's triangles, the
// strands starting only at triangles over mask 0.3. Now under the strands the cap is their mass (their colour towards the tip,
// lit as a strand part way out, the light along its comb), its edge uneven and soft, the strands thinning out at the hairline.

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
const S = scalpStrandArrays(src, MAN, 'short', { seed: 1 });

const at = (A, v, w = 3) => Array.from(A[0].subarray(v * w, v * w + w));

test('the rules: the cap under the strands their mass, a little darker, not black; the hairline from below the cards\' 0.3', () => {
  const C = STRANDS.capUnder, L = STRANDS.hairline;
  assert.deepEqual(CU, C, 'the shader reads strands.capUnder');
  assert.ok(STRANDS.cover <= 0.3, `the cap's darkening under the strands small (${STRANDS.cover})`);
  assert.ok(C.tip > 0 && C.tip <= 1 && C.depth > 0 && C.depth <= 1 && C.spec > CARD_RULES.cap.spec && C.spec <= 1);
  // (WP-HAIRLINE: the cap's edge and the strands' thinning in metres inside the hairline, test/hairStrandsLine.test.js)
  assert.ok(C.band[0] < 0 && C.band[1] > C.band[0] && C.noise.every((x) => x > 0) && C.scale[0] < C.scale[1]);
  assert.ok(L.from < 0.3 && L.from > 0 && L.band[0] < L.band[1] && L.width > 0 && L.width < 1 && L.tries >= 1);
});

test('the hairline thins out: the chance a root is kept rises with its distance into the hairline; the noise smooth', () => {
  const L = STRANDS.hairline;
  // (WP-HAIRLINE: by the metres inside the hairline, operator/hairline.js hairlineDist; none in front of front)
  assert.equal(hairlineKeep(L.front - 0.001, L), 0);
  assert.ok(hairlineKeep(L.band[0], L) <= L.lone + 1e-9 && hairlineKeep(L.band[1], L) > 0.99);
  assert.ok(hairlineKeep((L.band[0] + L.band[1]) / 2, L) > L.lone && hairlineKeep((L.band[0] + L.band[1]) / 2, L) < 1);
  for (let i = 0; i < 200; i++) {
    const h = [Math.sin(i) * 0.07, 0.08 + Math.cos(i * 1.7) * 0.02, 0.06 + (i / 200) * 0.03];
    const n = edgeNoise(h, L.scale);
    assert.ok(n >= 0 && n <= 1);
  }
  // (smooth: a step of a tenth of a cell changes it little)
  const h = [0.031, 0.094, 0.062], d = 0.1 / L.scale;
  assert.ok(Math.abs(edgeNoise(h, L.scale) - edgeNoise([h[0] + d, h[1], h[2]], L.scale)) < 0.2);
});

test('the strands at the hairline: rooted into the band under mask 0.3, fewer and finer there than inside', () => {
  const pos = S.attrs.position, side = S.attrs.aSide, card = S.attrs.aCard[0];
  let edge = 0, all = 0, wEdge = 0, wIn = 0, nIn = 0;
  for (let v = 0; v < card.length / 4; v += 2) {
    if (card[v * 4] !== 0) continue;
    const p = at(pos, v), m = scalpMask(toHead(p[0], p[1], p[2])), w = Math.hypot(...at(side, v));
    all++;
    if (m < 0.3) (edge++, (wEdge += w));
    else if (m > 0.85) (nIn++, (wIn += w));
  }
  assert.ok(edge > 0, 'strands grow into the band under mask 0.3 (they began at its triangles before: a black band of cap)');
  assert.ok(edge / all < 0.1, `thinning out: ${edge} of ${all}`);
  assert.ok(wEdge / edge < wIn / nIn, `finer at the hairline (${((wEdge / edge) * 1e6).toFixed(0)} against ${((wIn / nIn) * 1e6).toFixed(0)} µm)`);
});

test('the cap\'s aTip the groom\'s tip: under the strands it is drawn towards it', () => {
  const r = scalpCapArrays(src, MAN, 'short', {});
  const c0 = r.attrs.aRoot[0], c1 = r.attrs.aTip[0];
  let differ = 0;
  for (let v = 0; v < 200; v++) if (c0[v * 3] !== c1[v * 3] || c0[v * 3 + 1] !== c1[v * 3 + 1]) differ++;
  assert.ok(differ > 100, 'root and tip their own colours');
});

test('the shader (WebGL and WebGPU): the cap under the strands (uHcStrand.z) their colour, lit, the light along it, its edge uneven and soft', () => {
  assert.match(HAIR_CARD_FRAG, /float hcVN\(vec3 p\)/);
  assert.match(HAIR_CARD_COLOUR, /float hcOn = uHcStrand\.z;/);
  assert.match(HAIR_CARD_COLOUR, /hcA = mix\(hcA, mix\(hcRa, smoothstep\(hcTe - /);
  assert.match(HAIR_CARD_COLOUR, /pow\(mix\(vRoot, vTip, /);
  // (WP-HAIRSPECKS: capUnder.depth inside the band, a strand's own 1 at its front: its darkening fades across it)
  assert.match(HAIR_CARD_COLOUR, /hcDepth = mix\(1\.0, [0-9.]+, hcRa\) \* hcOn;/);
  assert.match(HAIR_CARD_COLOUR, /hcSpecK = mix\(hcSpecK, [0-9.]+, hcOn\);/);
  const m = hairCardMaterial();
  assert.equal(m.userData.hair.uHcStrand.value.z, 0, 'the cap as before where no strands are drawn');
  m.dispose();
  const tsl = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(tsl, /const CU = CAP_UNDER, on = strandI\.z;/);
  assert.match(tsl, /mul\(mix\(float\(1\), float\(CU\.spec\)\.div\(max\(alphaI\.w, 1e-3\)\), on\)\)/, 'its share of the highlights capUnder.spec under the strands');
  assert.match(tsl, /depthP\.assign\(select\(cap, on\.mul\(mix\(float\(1\), float\(CU\.depth\), ra\)\)/);
  assert.match(tsl, /return select\(capOn, normalize\(cross\(N, gx\)/, 'the cap\'s tangent along its comb');
  const g = readFileSync(new URL('../src/operator/hairGroom.js', import.meta.url), 'utf8');
  assert.match(g, /uHcStrand\.value\.z = on \? 1 : 0;/);
});
