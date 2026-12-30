// Short body hair as cards (WP-BODYHAIR, FEAT-379 round 246; docs/engine/people/body.md "Body hair as cards"): on the close
// rung the painted body hair gets hairs of its own, one card each (the hair cards' single strand), rooted by the painted hair's
// own density, lying along the skin in its lie, skinned as its root's triangle; a budget by tier, none past the close rung
// (operator/bodyHairCards.js the arrays, operator/bodyHairFig.js the mesh, src/files/rules/bodyHair.json cards).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CARD_RULES_BH, bhDensityAt, bhRegion, bhLie, cardBudget, maxBudget, bodyHairColour, bodyHairKey, bodyHairCardArrays, keptIndex,
} from '../src/operator/bodyHairCards.js';
import { VEIN_FRAMES } from '../src/operator/skinShader.js';
import { BODY_HAIR } from '../src/sim/bodyHair.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const C = CARD_RULES_BH, L = BODY_HAIR.look;
const nz = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((x, i) => x - b[i]);

/**
 * A right forearm as a cylinder round its bone (skinShader.js VEIN_FRAMES[0]: elbow E to wrist C), radius r, from t0 to t1
 * along it (aG.y 1 at the elbow, 2 at the wrist), part rg (aG.x), id (aId), uvY (aUV.y), every vertex on bone `bone`.
 */
function forearm({ r = 0.04, t0 = 1.1, t1 = 1.8, rg = 1, id = 1, uvY = 0, bone = 3, ring = 32, rows = 12 } = {}) {
  const F = VEIN_FRAMES[0], E = F.E, f = nz(F.f), len = Math.hypot(...sub(F.C, F.E));
  const a1 = nz(F.fb), a2 = nz(F.fo);
  const nv = ring * (rows + 1), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), G = new Float32Array(nv * 2);
  const ID = new Float32Array(nv).fill(id), UV = new Float32Array(nv * 2), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < ring; i++) {
      const v = j * ring + i, t = t0 + ((t1 - t0) * j) / rows, s = (t - 1) * len, th = (i / ring) * Math.PI * 2;
      const n = [0, 1, 2].map((k) => a1[k] * Math.cos(th) + a2[k] * Math.sin(th));
      for (let k = 0; k < 3; k++) (P[v * 3 + k] = E[k] + f[k] * s + n[k] * r), (N[v * 3 + k] = n[k]);
      G[v * 2] = rg;
      G[v * 2 + 1] = t;
      UV[v * 2 + 1] = uvY;
      SI[v * 4] = bone;
      SW[v * 4] = 1;
    }
  const I = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < ring; i++) {
      const a = j * ring + i, b = j * ring + ((i + 1) % ring), c = a + ring, d = b + ring;
      I.push(a, c, b, b, c, d);
    }
  const area = 2 * Math.PI * r * (t1 - t0) * len;
  return { P, N, G, I: Uint32Array.from(I), id: ID, UV, SI, SW, area, E, f, r, len };
}
const ARMS = [1, 0, 0, 0], NONE2 = [0, 1, 0, 0];

test('the rules: a budget by the hair-cards step, none on the two lowest, more on each step up; numbers in range', () => {
  for (const k of ['perM2', 'near', 'min', 'growthLen', 'segs', 'lift', 'tilt', 'spread', 'tip', 'spec', 'seed']) assert.ok(Number.isFinite(C[k]), k);
  assert.equal(cardBudget(0), 0);
  assert.equal(cardBudget(1), 0);
  assert.ok(cardBudget(2) > 0 && cardBudget(3) > cardBudget(2) && cardBudget(4) > cardBudget(3));
  assert.equal(maxBudget(), cardBudget(4));
  assert.equal(cardBudget(9), cardBudget(4), 'clamped to ultra');
  for (const r of BODY_HAIR.regions) {
    const [a, b] = C.len[r];
    assert.ok(a >= 0.002 && b <= 0.025 && a < b, `${r}: a few mm to ~2 cm`);
  }
  assert.ok(C.width[0] > C.width[1] && C.width[0] < 0.001, 'a hair, not a lock');
  assert.ok(C.near > 0 && C.near <= 6, 'within the close reach');
});

test('the density is the painted hair\'s (render/bodySkin.js bhDensity): by region, the upper arm less, none past the wrist or under the briefs', () => {
  const p = [-0.4, 1.3, 0];
  assert.equal(bhDensityAt(p, 1, 1.5, 0, ARMS, NONE2).d, 1, 'the forearm full');
  assert.ok(Math.abs(bhDensityAt(p, 1, 0.5, 0, ARMS, NONE2).d - L.arms.upper * 0.8) < 1e-9, 'the upper arm a share');
  assert.equal(bhDensityAt(p, 1, 2.1, 0, ARMS, NONE2).d, 0, 'none on the hand');
  assert.equal(bhDensityAt([0.1, 0.5, 0.05], 2, 1.4, 0, [0, 0, 0, 1], NONE2).d, L.legs.shin);
  assert.equal(bhDensityAt([0.1, 0.5, 0.05], 2, 1.4, 0.7, [0, 0, 0, 1], NONE2).d, 0, 'under the briefs none');
  assert.equal(bhDensityAt([0, 1.65, 0.08], 3, 0, 0, [1, 1, 1, 1], [1, 1, 0, 0]).d, 0, 'the head: the beard\'s own');
  const chest = bhDensityAt([0.03, 1.3, 0.1], 0, 0, 0, [0, 1, 0, 0], NONE2);
  assert.ok(chest.d > 0.9, `the chest's band: ${chest.d}`);
  const pit = bhDensityAt(L.armpit.c, 0, 0, 0, [0, 0, 1, 0], NONE2);
  assert.equal(pit.d, 1);
  assert.equal(bhRegion(L.armpit.c, 0, pit.d, pit.pit), 'armpits');
  assert.equal(bhRegion([0.03, 1.3, 0.1], 0, chest.d, chest.pit), 'chest');
  assert.equal(bhRegion([0.03, 1.3, -0.1], 0, 0.3, 0), 'back');
  assert.equal(bhRegion(p, 1, 1, 0), 'arms');
  assert.equal(bhRegion([0.1, 0.5, 0], 2, 1, 0), 'legs');
});

test('the lie: the forearm to the hand, the upper arm to the elbow (the bones), the legs and back down, the chest down and outward', () => {
  const F0 = VEIN_FRAMES[0], F1 = VEIN_FRAMES[1];
  assert.ok(dot(bhLie([-0.4, 1.3, 0], 1, 1.5), nz(F0.f)) > 0.999, 'the right forearm');
  assert.ok(dot(bhLie([0.4, 1.3, 0], 1, 1.5), nz(F1.f)) > 0.999, 'the left forearm');
  assert.ok(dot(bhLie([-0.3, 1.35, 0], 1, 0.5), nz(F0.u)) > 0.999, 'the right upper arm');
  assert.deepEqual(bhLie([0.1, 0.5, 0], 2, 1.4), [0, -1, 0]);
  assert.deepEqual(bhLie([0.1, 1.3, -0.1], 0, 0), [0, -1, 0]);
  const ch = bhLie([0.05, 1.3, 0.1], 0, 0), chL = bhLie([-0.05, 1.3, 0.1], 0, 0);
  assert.ok(ch[1] < -0.8 && ch[0] > 0 && chL[0] < 0, 'outward on both sides');
});

test('the cards on a forearm: as many as its density-weighted area × perM2, on its skin, along it to the hand, skinned to its bone, one strand each', () => {
  const A = forearm();
  const r = bodyHairCardArrays(A, { BH: ARMS, BH2: NONE2, root: [0.2, 0.15, 0.1] });
  assert.ok(r, 'cards made');
  const n = r.userData.cards, perV = (C.segs + 1) * 2;
  assert.ok(Math.abs(r.userData.mass - A.area) / A.area < 0.03, `mass ${r.userData.mass} ~ area ${A.area}`);
  assert.equal(n, Math.min(maxBudget(), Math.round(r.userData.mass * C.perM2)));
  assert.equal(r.attrs.position[0].length, n * perV * 3);
  assert.equal(r.index.length, n * r.userData.perCard);
  assert.equal(r.roots.length, n * 3);
  const P = r.attrs.position[0], SI = r.attrs.skinIndex[0], SW = r.attrs.skinWeight[0], lay = r.attrs.aLay[0], card = r.attrs.aCard[0];
  let along = 0, minH = Infinity, maxH = -Infinity;
  for (let k = 0; k < n; k++) {
    const v0 = k * perV, v1 = v0 + perV - 2;
    const root = [0, 1, 2].map((m) => P[v0 * 3 + m]), tip = [0, 1, 2].map((m) => P[v1 * 3 + m]);
    const len = Math.hypot(...sub(tip, root));
    assert.ok(len > C.len.arms[0] * 0.4 && len < C.len.arms[1] * 1.05, `card ${k}: ${len} m`);
    along += dot(nz(sub(tip, root)), A.f);
    for (let v = v0; v < v0 + perV; v++) {
      const q = sub([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], A.E), s = dot(q, A.f);
      const h = Math.hypot(...q.map((x, m) => x - A.f[m] * s)) - A.r;
      (minH = Math.min(minH, h)), (maxH = Math.max(maxH, h));
      assert.equal(SI[v * 4], 3);
      assert.ok(Math.abs(SW[v * 4] - 1) < 1e-6);
      assert.equal(lay[v * 4 + 2], 2, 'the single strand (hairCardMaterial.js aLay.z 2)');
      // (WP-HAIRWIND: its bend weight in the wind its length × cards.wind, the same along the card)
      assert.ok(card[v * 4 + 3] > 0 && card[v * 4 + 3] <= C.len.arms[1] * 1.5 * C.wind + 1e-9, `card ${k}: its wind bend ${card[v * 4 + 3]}`);
      assert.equal(card[v * 4 + 3], card[v0 * 4 + 3]);
    }
    assert.equal(r.roots[k * 3], 1);
  }
  assert.ok(along / n > 0.9, `lying along the forearm to the hand: mean cos ${along / n}`);
  assert.ok(minH > -0.001 && maxH < 0.003, `on the skin: ${minH}..${maxH} m`);
  // (the root's colour as given, the tip lighter)
  const c0 = r.attrs.aRoot[0], c1 = r.attrs.aTip[0];
  assert.equal(c0[0], Math.round(0.2 * 255));
  assert.ok(c1[0] >= c0[0]);
});

test('none where nothing grows: no amounts, not bare skin, the head, under the briefs; fewer and shorter at a low growth', () => {
  assert.equal(bodyHairCardArrays(forearm(), { BH: [0, 0, 0, 0], BH2: [0, 0, 0, 0] }), null);
  assert.equal(bodyHairCardArrays(forearm({ id: 3 }), { BH: ARMS, BH2: NONE2 }), null, 'a painted garment\'s id');
  assert.equal(bodyHairCardArrays(forearm({ rg: 3 }), { BH: ARMS, BH2: NONE2 }), null, 'the head');
  assert.equal(bodyHairCardArrays(forearm({ rg: 2, uvY: 0.8 }), { BH: [0, 0, 0, 1], BH2: NONE2 }), null, 'under the briefs');
  const full = bodyHairCardArrays(forearm(), { BH: ARMS, BH2: NONE2 }), thin = bodyHairCardArrays(forearm(), { BH: [0.2, 0, 0, 0], BH2: [0, 0.2, 0, 0] });
  assert.ok(thin.userData.cards < full.userData.cards * 0.3, `${thin.userData.cards} vs ${full.userData.cards}`);
  const lenOf = (r) => {
    const P = r.attrs.position[0], perV = (C.segs + 1) * 2;
    let s = 0;
    for (let k = 0; k < r.userData.cards; k++) {
      const v0 = k * perV, v1 = v0 + perV - 2;
      s += Math.hypot(P[v1 * 3] - P[v0 * 3], P[v1 * 3 + 1] - P[v0 * 3 + 1], P[v1 * 3 + 2] - P[v0 * 3 + 2]);
    }
    return s / r.userData.cards;
  };
  assert.ok(lenOf(thin) < lenOf(full), 'shorter where cut or fine');
  // (the same body and amounts: the same cards)
  const again = bodyHairCardArrays(forearm(), { BH: ARMS, BH2: NONE2 });
  assert.deepEqual(Array.from(again.attrs.position[0].slice(0, 60)), Array.from(full.attrs.position[0].slice(0, 60)));
});

test('the budget and what covers him: a prefix of the cards, less those his garments cover', () => {
  const r = bodyHairCardArrays(forearm(), { BH: ARMS, BH2: NONE2 }), pc = r.userData.perCard;
  const k = keptIndex(r.index, r.roots, pc, 100);
  assert.equal(k.length, 100 * pc);
  assert.deepEqual(Array.from(k), Array.from(r.index.subarray(0, 100 * pc)), 'the first cards of the random order');
  assert.equal(keptIndex(r.index, r.roots, pc, 0).length, 0);
  assert.equal(keptIndex(r.index, r.roots, pc, 1e9).length, r.index.length);
  assert.equal(keptIndex(r.index, r.roots, pc, 100, () => true).length, 0, 'all covered: none');
  const half = keptIndex(r.index, r.roots, pc, 1e9, (rg, t) => t < 1.45);
  assert.ok(half.length > 0 && half.length < r.index.length);
});

test('the colour: the head hair\'s × the painted hair\'s dark (sRGB for the card shader), the fallback with none; the key follows amounts and colour', () => {
  const k = Number.isFinite(C.dark) ? C.dark : L.dark;
  const c = bodyHairColour([0.1, 0.05, 0.02, 1]);
  assert.ok(Math.abs(c[0] - Math.pow(0.1 * k, 1 / 2.2)) < 1e-9);
  const f = bodyHairColour([0, 0, 0, 0]);
  assert.ok(Math.abs(f[0] - Math.pow(Math.pow(L.fallback[0], 2.2) * k, 1 / 2.2)) < 1e-9);
  assert.notEqual(bodyHairKey(ARMS, NONE2, c), bodyHairKey(ARMS, [0, 0.5, 0, 0], c), 'growth');
  assert.notEqual(bodyHairKey(ARMS, NONE2, c), bodyHairKey(ARMS, NONE2, f), 'colour');
  assert.equal(bodyHairKey(ARMS, NONE2, c), bodyHairKey(ARMS, NONE2, c.slice()));
});

test('wired: the close rung only, the hair cards\' own material on both paths (no material of its own), freed with the figure', () => {
  const fig = src('src/operator/bodyHairFig.js'), rig = src('src/operator/rig.js');
  assert.match(rig, /stepBodyHair\(this, rung === RUNG\.CLOSE, d\)/, 'operator/rig.js ladderStep');
  assert.match(rig, /disposeBodyHair\(this\)/);
  assert.match(fig, /hairCardMaterial\(\)/);
  assert.doesNotMatch(fig, /new THREE\.(Mesh\w*Material|ShaderMaterial|RawShaderMaterial)/, 'no hand-made material');
  assert.match(fig, /cardBudget\(LIVE\.figureLadder\?\.hairCards/);
  assert.match(fig, /skinCovered/);
  assert.match(fig, /uGOn/, 'none over an outfit painted on the body');
  // (the WebGPU path draws the hair cards' patch by its port: tslLook.js hairCardNode)
  const gpu = JSON.parse(src('src/files/rules/gpuPath.json'));
  assert.ok(gpu.ported.some((p) => p.patch === 'hairCards:card'), 'hairCards:card ported');
  assert.match(src('docs/engine/people/body.md'), /Body hair as cards/);
});
