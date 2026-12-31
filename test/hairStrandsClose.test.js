import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { scalpMask, ictSkull, bodyCapsules } from '../src/operator/hairStrands.js';
import { CARD_RULES, scalpCapArrays } from '../src/operator/hairCards.js';
import { HAIR_CARD_COLOUR, HAIR_CARD_FRAG, hairCardMaterial, strandDraw, cardMsaa, HAIR_ORDER } from '../src/operator/hairCardMaterial.js';
import { scalpStrandArrays, strandsPerGuide, strandWidthK, STRANDS } from '../src/operator/scalpStrands.js';
import { toHead, toHeadDir, shortGuideArrays } from '../src/operator/hairBuild.js';
import { resolveGroom } from '../src/sim/groom.js';
import { REF_PROJECTION } from '../src/render/lod.js';
import SKIN from '../src/files/rules/skin.json' with { type: 'json' };

// WP-HAIRSTRANDS (round 386; FEAT-463 stage 1 with FEAT-289): the close-up short hair as strands grown from the groom's guides
// (clumps, a hash cut along the strand, opaque, edges by the frame's MSAA), the cap under them darkened by the hair's cover; the
// stage's SSS frames with their MSAA samples on both paths (WebGPU's had none).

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
const G = shortGuideArrays(src, MAN, 'short', { seed: 1 });
const at = (A, v, w = 3) => Array.from(A[0].subarray(v * w, v * w + w));
const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Each strand's vertex range (its root: aCard.x 0, the ribbon's first edge). */
function strandsOf(A) {
  const card = A.aCard[0], out = [];
  const nv = card.length / 4;
  for (let v = 0; v < nv; v += 2) if (card[v * 4] === 0) out.push(v);
  return out.map((v0, i) => [v0, (out[i + 1] ?? nv) - 2]);
}

test('the rules: more strands a guide at each level up, none below medium; a root wider than a tip; the cap darkened; over the cap', () => {
  assert.equal(strandsPerGuide(0), 0);
  assert.equal(strandsPerGuide(1), 0, 'low: none (its opaque cards)');
  assert.ok(strandsPerGuide(2) > 0 && strandsPerGuide(2) < strandsPerGuide(3) && strandsPerGuide(3) < strandsPerGuide(4));
  assert.ok(STRANDS.width[0] > STRANDS.width[1] && STRANDS.width[1] > 0);
  assert.ok(STRANDS.near > 0.5 && STRANDS.near < 3, 'the close rung only');
  assert.ok(STRANDS.cover > 0 && STRANDS.cover < 1);
  assert.ok(STRANDS.lift > CARD_RULES.cap.lift, 'the roots over the cap, not under it');
  assert.ok(STRANDS.tip[0] > 0 && STRANDS.tip[0] < 1 && STRANDS.tip[1] >= 8);
  assert.ok(STRANDS.clump > 0 && STRANDS.clump < 1);
});

test('the strands: grown from the guides, a prefix by level, every one a strand (aLay.z 3), the same on every build', () => {
  assert.ok(S, 'strands for short hair');
  assert.ok(G?.guides?.length > 100, 'the short guides');
  const U = S.userData;
  assert.equal(U.guides, G.guides.length);
  assert.ok(U.strands > U.guides * strandsPerGuide(4) * 0.9, `nearly every root kept (${U.strands})`);
  const B = U.byLevel;
  assert.ok(B[2] > 0 && B[2] < B[3] && B[3] < B[4] && B[4] === S.index.length, 'each level a longer prefix');
  // every vertex a strand's: aLay.z 3, its layer root deep to tip out, its highlights whole (WP-BROWHAIRS: a vellus hair's its share)
  const lay = S.attrs.aLay[0];
  for (let v = 0; v < lay.length / 4; v++) {
    assert.equal(lay[v * 4 + 2], 3);
    assert.ok(lay[v * 4 + 3] === 1 || lay[v * 4 + 3] === Math.fround(STRANDS.hairline.vellus.spec));
    // (WP-HAIRSPECKS: a vellus hair the outer layer, hairline.vellus.layer)
    if (lay[v * 4 + 3] < 0.999) assert.equal(lay[v * 4], Math.fround(STRANDS.hairline.vellus.layer));
    else assert.ok(lay[v * 4] >= STRANDS.layer[0] - 1e-6 && lay[v * 4] <= STRANDS.layer[1] + 1e-6);
  }
  // skinned to the head alone
  const si = S.attrs.skinIndex[0], sw = S.attrs.skinWeight[0];
  for (let v = 0; v < si.length / 4; v += 97) (assert.equal(si[v * 4], 5), assert.equal(sw[v * 4], 1));
  const S2 = scalpStrandArrays(src, MAN, 'short', { seed: 1 });
  assert.deepEqual(Array.from(S2.attrs.position[0].subarray(0, 600)), Array.from(S.attrs.position[0].subarray(0, 600)), 'the same strands again');
  // cost: 8 triangles a strand with the short guides' 4 segments
  assert.equal(S.index.length / 3 / U.strands, 2 * (G.guides[0].pts.length - 1));
});

// (WP-HAIRLINE: the strands lie on the skin, not on the skull field 7-9 mm over it at the temples: how far a point is over the
// cap, by the plane of its nearest cap vertex (the skin lifted cap.lift along its normal))
const CAP = scalpCapArrays(src, MAN, 'short', {});
const capV = [];
for (let v = 0; v < CAP.attrs.aLay[0].length / 4; v++) if (CAP.attrs.aLay[0][v * 4 + 2] === 1) capV.push(v);
function overCap(p) {
  const cp = CAP.attrs.position[0], cn = CAP.attrs.normal[0];
  let best = Infinity, b = -1;
  for (const v of capV) {
    const d = (cp[v * 3] - p[0]) ** 2 + (cp[v * 3 + 1] - p[1]) ** 2 + (cp[v * 3 + 2] - p[2]) ** 2;
    if (d < best) (best = d), (b = v);
  }
  return (p[0] - cp[b * 3]) * cn[b * 3] + (p[1] - cp[b * 3 + 1]) * cn[b * 3 + 1] + (p[2] - cp[b * 3 + 2]) * cn[b * 3 + 2];
}

test('rooted on the scalp, over the cap, none under the skin, all close to the head; strands clumped to their guide', () => {
  const pos = S.attrs.position;
  const ranges = strandsOf(S.attrs);
  let inside = 0, under = 0, high = 0, total = 0, rootD = 0, tipD = 0, m = 0, k = 0;
  const roots = G.guides.map((g) => g.r.h), tips = G.guides.map((g) => g.pts.at(-1));
  const top = STRANDS.lift + STRANDS.hug.out[1] + STRANDS.hug.stray + 0.002;
  for (const [v0, vt] of ranges) {
    // (WP-BROWHAIRS: the vellus hairs on the bare skin in front of the hairline, no cap under them: test/hairStrandsLine.test.js)
    if (S.attrs.aLay[0][v0 * 4 + 3] < 0.999) continue;
    // (every seventh strand's points against the cap: the nearest-vertex search is slow)
    if (k++ % 7 === 0)
      for (let v = v0; v <= vt + 1; v += 2) {
        // (the ribbon's middle: its two edges' mean)
        const p = at(pos, v).map((x, k) => (x + at(pos, v + 1)[k]) / 2);
        const o = overCap(p);
        total++;
        if (o < -CARD_RULES.cap.lift - 5e-4) inside++;
        if (v === v0 && o < 0) under++;
        if (o > top) high++;
      }
    // its guide: the nearest root; the tip nearer the guide's line than the root is (the clump)
    const p0 = at(pos, v0), pt = at(pos, vt);
    const h0 = toHead(p0[0], p0[1], p0[2]), ht = toHead(pt[0], pt[1], pt[2]);
    let j = 0, best = Infinity;
    roots.forEach((r, i) => {
      const d = Math.hypot(r[0] - h0[0], r[1] - h0[1], r[2] - h0[2]);
      if (d < best) (best = d), (j = i);
    });
    rootD += best;
    // (the guide's tip at this strand's length along its chord: the clump's pull, not the lengths' differences)
    const gr = roots[j], gt = tips[j], Ls = Math.hypot(ht[0] - h0[0], ht[1] - h0[1], ht[2] - h0[2]), Lg = Math.hypot(gt[0] - gr[0], gt[1] - gr[1], gt[2] - gr[2]) || 1;
    const q = [0, 1, 2].map((i) => gr[i] + ((gt[i] - gr[i]) * Ls) / Lg);
    // (WP-HAIRLINE: by direction from the head's middle: the strands lie on the skin (hug), the guides on the skull field over it)
    const sph = (v) => norm(v).map((x) => x * 0.09), qs = sph(q), hs = sph(ht);
    tipD += Math.hypot(qs[0] - hs[0], qs[1] - hs[1], qs[2] - hs[2]);
    m++;
  }
  assert.equal(inside, 0, `${inside} of ${total} points under the skin`);
  assert.ok(under / (ranges.length / 7) < 0.02, `${under} roots under the cap`);
  assert.ok(high / total < 0.01, `${high} of ${total} points more than ${(top * 1000).toFixed(1)} mm over the cap (hug: the fringe of strands round its outline)`);
  assert.ok(tipD / m < rootD / m, `the tips drawn to their guide's (${((tipD / m) * 1000).toFixed(1)} mm against the roots' ${((rootD / m) * 1000).toFixed(1)} mm)`);
});

test('the ribbon: lit by its outward normal, its tangent cross(normal, side) along the strand; a root wider than its tip', () => {
  const pos = S.attrs.position, nrm = S.attrs.normal, side = S.attrs.aSide;
  let along = 0, k = 0;
  for (const [v0, vt] of strandsOf(S.attrs).slice(0, 400)) {
    for (let v = v0 + 2; v < vt; v += 2) {
      const d = norm(at(pos, v + 2).map((x, i) => x - at(pos, v - 2)[i]));
      const t = norm(cross(at(nrm, v), at(side, v)));
      along += Math.abs(dot(t, d));
      k++;
    }
    assert.ok(Math.hypot(...at(side, v0)) > Math.hypot(...at(side, vt)), 'thinner at the tip');
  }
  assert.ok(along / k > 0.9, `the tangent along the strand (${(along / k).toFixed(3)})`);
});

test('the normals point out of the head (from its middle, head-local)', () => {
  const pos = S.attrs.position, nrm = S.attrs.normal;
  let good = 0, k = 0;
  for (let v = 0; v < pos[0].length / 3; v += 13) {
    const p = at(pos, v), r = norm(toHead(p[0], p[1], p[2]));
    if (dot(r, norm(toHeadDir(at(nrm, v)))) > 0.2) good++;
    k++;
  }
  assert.ok(good / k > 0.95, `${good} of ${k} normals outward`);
});

test('none for a style that hangs, nor without guides', () => {
  assert.equal(scalpStrandArrays(src, resolveGroom('human', { hair: 'long' }, null), 'long', { seed: 1 }), null, 'long hair keeps its cards');
  assert.equal(scalpStrandArrays(null, MAN, 'short'), null);
});

test('the width floored to the pixels the samples see, by the reference view', () => {
  assert.equal(strandWidthK(0), 1);
  assert.ok(strandWidthK(1.5) > strandWidthK(0.6) && strandWidthK(0.6) >= 1);
  for (const d of [0.3, 0.6, 1.2]) {
    const px = (STRANDS.width[0] * strandWidthK(d) * REF_PROJECTION) / d;
    assert.ok(px >= STRANDS.minPx * 0.98, `${px.toFixed(2)} px at ${d} m`);
  }
});

test('the shader: the strand branch opaque, cut along its length; the cap darkened by the cover; drawn unblended without alpha to coverage', () => {
  assert.match(HAIR_CARD_FRAG, /uniform vec4 uHcStrand;/);
  const i = HAIR_CARD_COLOUR.indexOf('if (vLay.z > 2.5) {');
  assert.ok(i > HAIR_CARD_COLOUR.indexOf('} else if (vLay.z > 1.5) {'), 'inside the single strands\' branch');
  const br = HAIR_CARD_COLOUR.slice(i, HAIR_CARD_COLOUR.indexOf('} else {', i));
  assert.match(br, /hcA = step\(hcHash\(vec2\(vHcId \* 97\.3, floor\(vCard\.y \* uHcStrand\.y\)\)\), 1\.0 - smoothstep\(uHcStrand\.x, 1\.0, vCard\.y\)\);/);
  assert.ok(!/fwidth|dFd/.test(br), 'no derivative in the branch');
  assert.ok(!/gl_FragCoord/.test(br), 'no screen-space pattern');
  // (WP-HAIRSPECKS: the darkening fading across the cap's hairline band, hcOpen)
  assert.match(HAIR_CARD_COLOUR, /hcC \*= 1\.0 - uHcStrand\.w \* clamp\(vLay\.w, 0\.0, 1\.0\) \* \(1\.0 - hcOpen\);/);
  const m = hairCardMaterial();
  const U = m.userData.hair;
  assert.equal(U.uHcStrand.value.x, STRANDS.tip[0]);
  assert.equal(U.uHcStrand.value.y, STRANDS.tip[1]);
  assert.equal(U.uHcStrand.value.w, 0, 'no darkening where no strands are drawn');
  // a WebGL2 stage draw with samples (the SSS target): the strands opaque, no blend, no alpha to coverage
  const r = { isWebGLRenderer: true, getRenderTarget: () => ({ samples: 4 }), info: { render: { frame: 3 } } };
  strandDraw(U, r);
  assert.equal(U.uHcMsaa.value, 1);
  assert.equal(m.blending, THREE.NormalBlending);
  assert.equal(m.alphaToCoverage, false);
  // (the cards' own draw on the same stage still blends: WP-SCALPHAIR2's, for their partial coverage)
  const c = hairCardMaterial();
  cardMsaa(c.userData.hair, { isWebGLRenderer: true, getRenderTarget: () => ({ samples: 4 }), info: { render: { frame: 3 } } });
  assert.equal(c.userData.hair.uHcMsaa.value, 2);
  assert.ok(HAIR_ORDER.strands < HAIR_ORDER.cards, 'the opaque strands before the blended cap');
  m.dispose();
  c.dispose();
});

test('the WebGPU port in step (selects, no new vertex output); the stage\'s SSS frames multisampled on both paths', () => {
  const tsl = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.match(tsl, /const str = vLay\.z\.greaterThan\(2\.5\);/);
  assert.match(tsl, /select\(fly, select\(str, strA, flyA\), cardA\)/);
  assert.match(tsl, /select\(cap, capC\.mul\(capK\), select\(fly, select\(str, strC, flyC\), cardC\)\)/);
  assert.match(tsl, /specK\.assign\(select\(cap, alphaI\.w, select\(fly, clamp\(vLay\.w/);
  const node = tsl.slice(tsl.indexOf('export function hairCardNode'), tsl.indexOf('/* ------------------------------------------------------------------ the coat cards'));
  assert.equal((node.match(/varying\(/g) ?? []).length, 8, 'the port\'s vertex outputs as before');
  assert.equal(SKIN.sss.stageSamples, 4);
  assert.match(readFileSync(new URL('../src/render/tslSkinSSS.js', import.meta.url), 'utf8'), /pass\(scene, camera, \{ samples: S\.stageSamples \?\? 4 \}\)/);
  assert.match(readFileSync(new URL('../src/render/skinSSS.js', import.meta.url), 'utf8'), /samples: S\.stageSamples \?\? 4/);
});

test('the figure: the strands at the close rung on the ICT head, the short cards and the scalp\'s shells not drawn there', () => {
  const g = readFileSync(new URL('../src/operator/hairGroom.js', import.meta.url), 'utf8');
  assert.match(g, /m\.onBeforeRender = \(r\) => strandDraw\(U, r\);/);
  assert.match(g, /m\.customDepthMaterial = this\.strandDepth \?\?= hairCardDepth\(U\);/);
  assert.match(g, /if \(!\(this\.distance\(\) < STRANDS\.near\)\) return false;/);
  assert.match(g, /if \(on && k && LR\) k\.geometry\.setDrawRange\(0, k\.geometry\.userData\.capIndex \?\? Infinity\);/);
  assert.match(g, /this\.clumpMat\.userData\.hair\.uHcStrand\.value\.w = on \? STRANDS\.cover : 0;/);
  assert.match(g, /this\.shells\[0\]\.visible = false;/);
  assert.match(g, /'operator\/scalpStrands\.js'\]/, 'in the hair cache\'s sources');
  assert.match(readFileSync(new URL('../src/operator/traceFig.js', import.meta.url), 'utf8'), /H\?\.strandMat\]/, 'his trace map on the strands too');
});

/** The sailor's assets (as test/ictHair.test.js loads them: a stand-in document for the canvases). */
async function sailor() {
  const { loadSailorAssets } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    return await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
}

test('on his ICT head at 0.5 m: the strands drawn (high), the short cards and the shells off; at 3 m the cards again', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const { LIVE, QUALITY_PRESETS } = await import('../src/render/quality.js');
  const { faceView } = await import('../src/operator/faceAnim.js');
  const was = { hair: LIVE.hair, hairNear: LIVE.hairNear, figureLadder: LIVE.figureLadder };
  Object.assign(LIVE, { hair: QUALITY_PRESETS.high.hair, hairNear: QUALITY_PRESETS.high.hairNear, figureLadder: QUALITY_PRESETS.high.figureLadder });
  try {
    faceView.on = false;
    const f = new OperatorFigure(await sailor(), { zones: false, loadout: 'unarmed' });
    f.setLooks({ skin: 'tan', hair: 'short', hairColour: '#3b2a1a' });
    f.hair.force = 0.5;
    for (let i = 0; i < 3; i++) f.update(1 / 60);
    assert.ok(f.ictOn, 'the ICT head');
    const St = f.hair.stats();
    assert.ok(St.strands > 0 && f.hair.scalpStrands?.visible, 'the strands');
    assert.equal(St.clump, 0, 'the short cards off: the cap alone');
    assert.equal(f.hair.shells[0].visible, false);
    assert.equal(f.hair.clumpMat.userData.hair.uHcStrand.value.w, STRANDS.cover, 'the cap darkened under them');
    assert.equal(f.hair.clumpMat.userData.hair.uHcStrand.value.z, 1, 'the cap the strands\' mass under them (WP-HAIRSTRANDS2)');
    assert.equal(St.strands, Math.round((f.hair.scalpStrands.geometry.userData.byLevel[3] / f.hair.scalpStrands.geometry.index.count) * f.hair.scalpStrands.geometry.userData.strands), 'high\'s share');
    f.hair.force = 3;
    f.update(1 / 60);
    assert.ok(!f.hair.scalpStrands?.visible && f.hair.stats().strands === 0);
    assert.equal(f.hair.clumpMat.userData.hair.uHcStrand.value.w, 0, 'the cap as before');
    assert.equal(f.hair.clumpMat.userData.hair.uHcStrand.value.z, 0, 'the cap as before (WP-HAIRSTRANDS2)');
    f.dispose();
  } finally {
    Object.assign(LIVE, was);
  }
});
