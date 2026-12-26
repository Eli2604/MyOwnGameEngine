import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure, jawLine, radialMap, ICT_LANDMARKS } from '../src/operator/ictHead.js';
import { HAIR_RULES, strandStyle, strandArrays, scalpMask, ictSkull, bodyCapsules, insideCapsules, ictBeardArrays, ictBeardMask, lipDistance } from '../src/operator/hairStrands.js';
import { toHead } from '../src/operator/hairBuild.js';
import { resolveGroom, HAIR_STYLES } from '../src/sim/groom.js';
import { PERSON_RULES } from '../src/sim/personLooks.js';
import { SC } from '../src/operator/sculpt.js';

// FEAT-289 (WP-HAIR): "long looks like a neanderthaler with straw on his head … the hair passes through the body"; "the beard
// doesn't fit the head at the lips and ears". Long hair, a bob, curls and a tied tail as many fine cards grown on the ICT
// head's own scalp, over its skull, kept off the face, resting on the body's capsules; the beard on its own skin.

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
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), skull, caps, bones: { head: 5, neck: 4, chest: 3 } };
const C = SC.P.H.o;
// (the skin as it is, not the field: its radius by direction, 48 × 24 bins)
// (the head above its neck: below, the neck's flaring foot is the body's capsules' to hold the hair off)
const skinR = radialMap(P, (i) => i < se && H[i * 3 + 1] > HAIR_RULES.collide.skullBelow, C);
const skinAt = (p) => {
  const x = p[0] - C[0], y = p[1] - C[1], z = p[2] - C[2], r = Math.hypot(x, y, z);
  const a = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * 48) % 48, e = Math.min(23, Math.floor((Math.asin(y / r) / Math.PI + 0.5) * 24));
  return [r, skinR[e * 48 + a]];
};
/** How far a point is from the nearest vertex of the head's skin (m). */
const SK = [];
for (let i = 0; i < se; i++) if (H[i * 3 + 1] > -0.12) SK.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
const toSkin = (p) => {
  let b = Infinity;
  for (let j = 0; j < SK.length; j += 3) b = Math.min(b, (SK[j] - p[0]) ** 2 + (SK[j + 1] - p[1]) ** 2 + (SK[j + 2] - p[2]) ** 2);
  return Math.sqrt(b);
};
const built = {};
const hair = (style) => (built[style] ??= strandArrays(src, resolveGroom('human', { hair: style, hairColour: '#3b2a1a' }, null), style, { seed: 3 }));
/** Each card's points (figure space): [card][segment] → [x, y, z]. */
function cards(r) {
  const p = r.attrs.position[0], per = (r.userData.perCard / 6 + 1) * 2, out = [];
  for (let k = 0; k < r.userData.cards; k++) {
    const c = [];
    for (let s = 0; s < per / 2; s++) c.push([0, 1, 2].map((m) => p[(k * per + s * 2) * 3 + m]));
    out.push(c);
  }
  return out;
}

test('the styles: in the data file, each with its groom and cards; the groom and personLooks name only styles that exist; women\'s long, tied and curly hair among them', () => {
  for (const [k, S] of Object.entries(HAIR_RULES.styles)) {
    assert.ok(S.groom?.len > 0.1 && S.cards?.count > 500 && S.cards.width[0] < 0.004, k);
    assert.deepEqual(HAIR_STYLES[k], S.groom, `${k} in sim/groom.js HAIR_STYLES`);
  }
  for (const sex of ['man', 'woman']) for (const k of Object.keys(PERSON_RULES.hair[sex])) assert.ok(HAIR_STYLES[k], `personLooks ${sex}: ${k}`);
  const W = Object.keys(PERSON_RULES.hair.woman);
  for (const k of ['longWoman', 'ponytail', 'curly']) assert.ok(W.includes(k), `a woman may get ${k}`);
});

for (const style of Object.keys(HAIR_RULES.styles)) {
  test(`${style}: fine cards rooted on the ICT head's scalp, none through the head, the face kept clear, none inside the body's capsules`, () => {
    const r = hair(style);
    assert.ok(r, style);
    const S = strandStyle(style);
    assert.equal(r.userData.cards, S.cards.count);
    const side = r.attrs.aSide[0];
    let wide = 0;
    for (let i = 0; i < side.length; i += 3) wide = Math.max(wide, Math.hypot(side[i], side[i + 1], side[i + 2]));
    assert.ok(wide <= 0.0035, `a card at most ${(wide * 1000).toFixed(1)} mm wide (the straw was 7–19 mm)`);
    let rootOff = 0, inHead = 0, inBody = 0, onFace = 0, pts = 0;
    for (const c of cards(r)) {
      rootOff = Math.max(rootOff, toSkin(c[0]));
      for (let s = 1; s < c.length; s++) {
        pts++;
        const [r1, s1] = skinAt(c[s]);
        if (s1 > 0 && r1 < s1 - 0.004 && toHead(...c[s])[1] > HAIR_RULES.collide.skullBelow + 0.02) inHead++;
        if (insideCapsules(c[s], caps) > 0.0005) inBody++;
        const h = toHead(...c[s]);
        if (h[2] > 0.07 && Math.abs(h[0]) < 0.045 && h[1] < 0.07 && h[1] > -0.11) onFace++;
      }
    }
    // (the back of the ICT head's skin has its vertices ~1 cm apart: a root inside a triangle is up to that far from one)
    assert.ok(rootOff < 0.009, `roots within ${(rootOff * 1000).toFixed(1)} mm of the skin`);
    assert.equal(inHead, 0, `${inHead} of ${pts} points inside the head`);
    assert.equal(inBody, 0, `${inBody} of ${pts} points inside the body's capsules`);
    assert.equal(onFace, 0, `${onFace} points over the face`);
  });
}

test('the styles hang as they should: long to the back, a woman\'s longer, a bob to the chin, a tied tail behind, curls curling', () => {
  const low = (s) => Math.min(...cards(hair(s)).map((c) => Math.min(...c.map((p) => p[1]))));
  assert.ok(low('long') < 1.35, `long to ${low('long').toFixed(2)} m`);
  assert.ok(low('longWoman') < low('long') - 0.05, `a woman's long to ${low('longWoman').toFixed(2)} m`);
  assert.ok(low('bob') > 1.36 && low('bob') < 1.56, `a bob to ${low('bob').toFixed(2)} m`);
  // the tail: its tips behind the head, together
  const tips = cards(hair('ponytail')).map((c) => toHead(...c.at(-1)));
  assert.ok(tips.filter((h) => h[2] < -0.08).length > tips.length * 0.9, 'the tied tail hangs behind');
  // curls: a card's path more than half again as long as the line from its root to its tip
  const wind = (s) => {
    let a = 0, b = 0;
    for (const c of cards(hair(s))) {
      for (let k = 1; k < c.length; k++) a += Math.hypot(...c[k].map((x, m) => x - c[k - 1][m]));
      b += Math.hypot(...c.at(-1).map((x, m) => x - c[0][m]));
    }
    return a / b;
  };
  assert.ok(wind('curly') > 1.5 * wind('long') - 0.5 && wind('curly') > wind('long') + 0.2, `curls ${wind('curly').toFixed(2)}, long ${wind('long').toFixed(2)}`);
});

test('the beard on the ICT head\'s own skin: jaw, chin, cheeks and upper lip; clear of the lips (none reaching over them, the mouth open stays open); ending before the ears', () => {
  const G = resolveGroom('human', { hair: 'short', beard: 'full', hairColour: '#3b2a1a' }, null);
  const B = ictBeardArrays(H, P, N, I, n, se, G, { jawLine });
  assert.ok(B && B.index.length > 3000, `${B?.index.length / 3} triangles`);
  const idx = B.index, A = B.attrs.aHairA[0], Dir = B.attrs.aHairDir[0];
  const on = new Set(idx);
  for (const i of on) assert.ok(i < se, 'on the skin');
  const near = (lm, r) => [...on].some((i) => Math.hypot(H[i * 3] - H[lm * 3], H[i * 3 + 1] - H[lm * 3 + 1], H[i * 3 + 2] - H[lm * 3 + 2]) < r);
  const L = ICT_LANDMARKS;
  assert.ok(near(L.chin, 0.01), 'the chin');
  assert.ok(near(L.jawR, 0.015) && near(L.jawL, 0.015), 'the jaw');
  assert.ok([...on].some((i) => Math.abs(H[i * 3]) < 0.01 && H[i * 3 + 1] > -0.045 && H[i * 3 + 1] < -0.035 && H[i * 3 + 2] > 0.1), 'the upper lip (a moustache)');
  assert.ok([...on].some((i) => Math.abs(H[i * 3]) > 0.045 && Math.abs(H[i * 3]) < 0.06 && H[i * 3 + 1] > -0.035 && H[i * 3 + 1] < -0.015), 'the cheeks');
  // the lips: no root on them, no hair's tip over them
  const toHeadDir = (v) => {
    const a = toHead(0, 0, 0), b = toHead(...v);
    return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  };
  let worst = Infinity;
  for (const i of on) {
    const h = [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
    const d = toHeadDir([Dir[i * 4], Dir[i * 4 + 1], Dir[i * 4 + 2]]), len = A[i * 4];
    worst = Math.min(worst, lipDistance(h), lipDistance(h.map((x, k) => x + d[k] * len)));
  }
  assert.ok(worst > -0.0005, `the lips' clearance ${(worst * 1000).toFixed(2)} mm`);
  // the mouth open: no beard triangle joins the upper lip's side to the lower's
  for (let t = 0; t < idx.length; t += 3) {
    const y = [0, 1, 2].map((k) => H[idx[t + k] * 3 + 1]), x = [0, 1, 2].map((k) => Math.abs(H[idx[t + k] * 3]));
    if (Math.max(...x) < 0.03) assert.ok(!(Math.max(...y) > -0.047 && Math.min(...y) < -0.066), 'a triangle across the mouth');
  }
  // the ears: none behind the sideburn's line beside the head
  const E = HAIR_RULES.beard.ears;
  for (const i of on) assert.ok(!(Math.abs(H[i * 3]) > E.x && H[i * 3 + 2] < E.z - 0.001), `a beard root by the ear at ${[0, 1, 2].map((k) => H[i * 3 + k].toFixed(3))}`);
  assert.equal(ictBeardMask([0.085, 0, 0]), 0, 'the ear itself');
  assert.equal(ictBeardMask([0, -0.056, 0.11]), 0, 'the lips');
});
