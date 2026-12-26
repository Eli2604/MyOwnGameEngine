import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FC, FID, EYE_PART, lidPartOf, lidPartPoint, lidPoint, lidEdges, deformHead, FACE_VERT } from '../src/operator/faceRig.js';
import { SC } from '../src/operator/sculpt.js';
import { GARMENT_FRAG } from '../src/operator/garment.js';
import { FX_N, FACE_FIELDS, faceUniforms } from '../src/sim/faceSculpt.js';
import { QUALITY_LEVELS, QUALITY_PRESETS, LIVE, applyLive } from '../src/render/quality.js';
import { RUNG, rungAllows, peopleTier } from '../src/render/people.js';

// PLAN FEAT-233 T4+T5: the close eye: lash cards, the tear line, the caruncle and the eye-occlusion shell, at the close rung
// on the high and ultra tiers only (figureLadder.eyes 2), following the lids.

const pose = (o = {}) => ({ A: [0, o.lid ?? 0, o.lid ?? 0, 0], B: [0, 0, 0, 0], G: [o.gx ?? 0, 0, o.squint ?? 0, o.g3 ?? 1], L: [0, 0, o.tears ?? 0, 0] });
const area = (P, a, b, c) => {
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
};
const posed = (m, p, X = null) => {
  const n = m.pos.length / 3, P = new Float32Array(n * 3), o = [];
  for (let i = 0; i < n; i++) {
    deformHead([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], m.id[i], [m.uv[i * 2], m.uv[i * 2 + 1]], p, o, X);
    P.set(o, i * 3);
  }
  return P;
};
// the head's triangles by part (lidPartOf of its first corner; only the lids' added parts: id 20)
const partTris = (m) => {
  const T = { 1: [], 2: [], 3: [], 4: [] };
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t];
    if (m.id[a] !== FID.lid) continue;
    const k = lidPartOf(m.uv[a * 2 + 1]);
    if (k > 0) T[k].push(t);
  }
  return T;
};

let M = null;
const head = () => (M ??= SC.polygonize('faceBare', null, 0.003));

test('the close eye on the game sculpt: lash cards, a tear line and a caruncle an eye, laid folded (nothing drawn, no shadow) and opened at G[3] 2; the wedges folded then', () => {
  const m = head();
  const T = partTris(m);
  // the counts: per eye, the upper lid's two layers of cards and the lower's one, both faces; the tear line; the caruncle
  const cardTris = 2 * ((FC.CARD[0] - 1) * (FC.CARD_T - 1) * 2 * 2 * FC.CARD_LAYERS + (FC.CARD[1] - 1) * (FC.CARD_T - 1) * 2 * 2);
  const tearTris = 2 * (FC.TEAR_N - 1) * 2, carTris = 2 * (FC.CAR[0] - 1) * (FC.CAR[1] - 1) * 2;
  assert.equal(T[2].length, cardTris);
  assert.equal(T[3].length, tearTris);
  assert.equal(T[4].length, carTris);
  assert.equal(T[1].length, 2 * (FC.NLASH[0] + FC.NLASH[1]) * 2, 'the wedges kept (the tiers below high)');
  let verts = 0;
  for (let i = 0; i < m.id.length; i++) if (m.id[i] === FID.lid && lidPartOf(m.uv[i * 2 + 1]) >= 2) verts++;
  const perEye = FC.CARD[0] * FC.CARD_T * FC.CARD_LAYERS + FC.CARD[1] * FC.CARD_T + FC.TEAR_N * 2 + FC.CAR[0] * FC.CAR[1];
  assert.equal(verts, 2 * perEye);
  console.log(`# the close eye a face: ${verts} vertices, ${T[2].length + T[3].length + T[4].length} triangles (cards ${cardTris}, tear line ${tearTris}, caruncle ${carTris}); in the head's mesh: no draw call, no material`);
  // as laid (the rest pose, G[3] 1) and at the near rung (0): every added part folded, no area; the wedges as before
  const sum = (P, L) => L.reduce((s, t) => s + area(P, m.idx[t], m.idx[t + 1], m.idx[t + 2]), 0);
  for (const g3 of [0, 1]) {
    const P = g3 === 1 ? m.pos : posed(m, pose({ g3 }));
    for (const k of [2, 3, 4]) assert.ok(sum(P, T[k]) < 1e-11, `part ${k} folded at G[3] ${g3}: ${sum(P, T[k])}`);
  }
  assert.ok(sum(m.pos, T[1]) > 1e-6, 'the wedges shown as laid');
  // the close eye (G[3] 2): the cards, the tear line and the caruncle opened, the wedges folded
  const P2 = posed(m, pose({ g3: 2 }));
  // (folded to their roots on the lid's edge: a sliver of its curve, as at the near rung today)
  assert.ok(sum(P2, T[1]) < 0.02 * sum(m.pos, T[1]), `the wedges folded: ${sum(P2, T[1])} of ${sum(m.pos, T[1])}`);
  const mm2 = (k) => sum(P2, T[k]) * 1e6;
  console.log(`# opened (both eyes; the cards both faces): cards ${mm2(2).toFixed(0)} mm², tear line ${mm2(3).toFixed(1)} mm², caruncle ${mm2(4).toFixed(1)} mm²`);
  assert.ok(mm2(2) > 800 && mm2(2) < 4000, `the cards' area: ${mm2(2).toFixed(1)} mm²`);
  // (the tear line mostly radial, from the lid's edge in to the ball: seen from the front a band ~0.4 mm high)
  assert.ok(mm2(3) > 10 && mm2(3) < 80, `the tear line's: ${mm2(3).toFixed(2)} mm²`);
  assert.ok(mm2(4) > 0.5 && mm2(4) < 20, `the caruncle's: ${mm2(4).toFixed(2)} mm²`);
  // each tear line and caruncle triangle faces out (along its normals) as shown
  for (const k of [3, 4])
    for (const t of T[k]) {
      const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
      const ux = P2[b] - P2[a], uy = P2[b + 1] - P2[a + 1], uz = P2[b + 2] - P2[a + 2], vx = P2[c] - P2[a], vy = P2[c + 1] - P2[a + 1], vz = P2[c + 2] - P2[a + 2];
      const N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      if (Math.hypot(...N) < 1e-12) continue; // (the caruncle's corner)
      let d = 0;
      for (let j = 0; j < 3; j++) for (let q = 0; q < 3; q++) d += N[q] * m.nrm[m.idx[t + j] * 3 + q];
      assert.ok(d > 0, `part ${k}: wound to face out`);
    }
  // the vertex shader's GLSL has the same parts (and the sculpt's lash slot)
  assert.ok(FACE_VERT.includes('pk==3') && FACE_VERT.includes('pk==4') && FACE_VERT.includes('uFX[13]') && FACE_VERT.includes('uFG.w>1.5'));
  assert.ok(!/NaN|undefined/.test(FACE_VERT));
  // (WP-FIGCOMPILE: the strands' edge by su's fwidth through the chain rule from vUV's, gUx and gUy: the same width to first order)
  // the fragment: the cards alpha-tested, the tear line and caruncle wet and pink, the shell on the ball, all at G[3] 2
  assert.ok(GARMENT_FRAG.includes('discard') && GARMENT_FRAG.includes('dot(sg,gUx)') && GARMENT_FRAG.includes('vUV.y>11.5') && GARMENT_FRAG.includes('uFG.w>1.5'));
});

test('the close eye follows the lids: the cards on the edges as they move, the tear line and caruncle between them, hidden as the eye shuts; with the eyes as sculpted', () => {
  for (const side of [-1, 1])
    for (const lid of [-0.3, 0, 0.5, 1])
      for (const squint of [0, 1]) {
        const p = [];
        // a card's root on its lid's edge (the wedge's offset out along the normal), its tip out and up (the upper's) or down
        for (const [y, upper] of [[EYE_PART.card, true], [EYE_PART.cardLow, false]])
          for (const u of [-0.6, 0, 0.7]) {
            const e = lidPoint(side, u, 0, upper, lid, squint, []);
            lidPartPoint(side, u, y, lid, squint, 2, null, 0, p);
            assert.ok(Math.hypot(p[0] - e[0] - e[3] * 0.0003, p[1] - e[1] - e[4] * 0.0003, p[2] - e[2] - e[5] * 0.0003) < 1e-9, 'on the edge');
            const tip = lidPartPoint(side, u, y + 1, lid, squint, 2, null, 0, []);
            assert.ok(upper ? tip[1] > p[1] + 0.001 : tip[1] < p[1] - 0.0003, 'out and up (down for the lower)');
            const rad = (q) => Math.hypot(q[0] - side * FC.E[0], q[1] - FC.E[1], q[2] - FC.E[2]);
            assert.ok(rad(tip) > rad(p) + (upper ? 0.0015 : 0.0005), 'out from the eye');
            // the second layer: the same root, fanned more up
            if (upper) {
              const t2 = lidPartPoint(side, u + EYE_PART.layer, y + 1, lid, squint, 2, null, 0, []);
              assert.ok(t2[1] > tip[1] - 1e-4);
            }
          }
        // the tear line: from the lower lid's edge in onto the ball; the caruncle between the edges, under the lids' radius
        for (const u of [-0.9, 0, 0.9]) {
          const e = lidEdges(u, lid, squint);
          const a = lidPartPoint(side, u, EYE_PART.tear, lid, squint, 2, null, 0, []), b = lidPartPoint(side, u, EYE_PART.tear + 1, lid, squint, 2, null, 0, []);
          const lo = lidPoint(side, u, 0, false, lid, squint, []);
          assert.ok(Math.hypot(a[0] - lo[0], a[1] - lo[1], a[2] - lo[2]) < 1e-9, 'its outer edge the lid\'s');
          const rb = Math.hypot(b[0] - side * FC.E[0], b[1] - FC.E[1], b[2] - FC.E[2]);
          assert.ok(Math.abs(rb - FC.RE - 0.00015) < 1e-9, 'its inner edge on the ball');
          assert.ok(Math.asin(b[4]) > e.low, 'up onto the ball');
        }
        for (const x of [0.25, 0.5, 1])
          for (const w of [0, 0.5, 1]) {
            const c = lidPartPoint(side, x, EYE_PART.car + w, lid, squint, 2, null, 0, []);
            const u = -0.99 + FC.CAR_U * x, e = lidEdges(u, lid, squint), ph = Math.asin(c[4]);
            assert.ok(ph >= Math.min(e.low, e.up) - 1e-9 && ph <= Math.max(e.low, e.up) + 1e-9, 'between the edges');
            const r = Math.hypot(c[0] - side * FC.E[0], c[1] - FC.E[1], c[2] - FC.E[2]);
            assert.ok(r > FC.RE && r < FC.RLL, 'over the ball, under the lids');
            assert.ok(side * c[0] < FC.E[0] - 0.008, 'by the nose');
          }
      }
  // shut: the caruncle's opening gone to a sliver (the upper lid down on the lower), under the upper lid
  const op = lidEdges(-0.9, 0, 0), sh = lidEdges(-0.9, 1, 0);
  assert.ok(Math.abs(sh.up - sh.low) < 0.3 * Math.abs(op.up - op.low));
  // tears: the tear line wider
  const b0 = lidPartPoint(1, 0, EYE_PART.tear + 1, 0, 0, 2, null, 0, []), b1 = lidPartPoint(1, 0, EYE_PART.tear + 1, 0, 0, 2, null, 1, []);
  assert.ok(b1[1] > b0[1] + 0.00015);
  // the eyes as sculpted (larger, moved, tilted): the parts with the lids, as one
  const X = faceUniforms({ eyeSize: 1, eyeHeight: 0.6, eyeTilt: 0.5 });
  const lid = deformHead([0.03, 0.02, 0.09], FID.lid, [0.2, 0], pose({ g3: 2 }), [], X);
  const card = deformHead([0.03, 0.02, 0.09], FID.lid, [0.2, EYE_PART.card], pose({ g3: 2 }), [], X);
  const e0 = lidPoint(1, 0.2, 0, true, 0, 0, []);
  // (the card's root is the lid's edge + 0.3 mm out along the normal, scaled with the eye)
  assert.ok(Math.hypot(card[0] - lid[0], card[1] - lid[1], card[2] - lid[2]) < 0.0003 * 1.1 && Math.hypot(card[0] - lid[0], card[1] - lid[1], card[2] - lid[2]) > 0.0003 * 0.9);
  assert.ok(Math.hypot(lid[0] - e0[0], lid[1] - e0[1], lid[2] - e0[2]) > 0.001, 'moved by the sculpt');
});

test("the lashes as sculpted: length and curl move the wedges and the cards; density the cards' strands (slot 13)", () => {
  assert.equal(FX_N, 14);
  for (const k of ['lashLen', 'lashCurl', 'lashDens']) assert.equal(FACE_FIELDS[k].group, 'eyes');
  const X = faceUniforms({ lashLen: 1, lashCurl: 1, lashDens: -0.5 });
  assert.deepEqual(Array.from(X.slice(52, 56)), [1, 1, -0.5, 0]);
  const tip = (y, x = 0, XX = null) => lidPartPoint(1, x, y, 0, 0, y >= EYE_PART.card ? 2 : 1, XX, 0, []);
  const root = lidPoint(1, 0, 0, true, 0, 0, []);
  for (const y of [5, EYE_PART.card + 1]) {
    const a = tip(y), b = tip(y, 0, X);
    assert.ok(Math.hypot(b[0] - root[0], b[1] - root[1], b[2] - root[2]) > Math.hypot(a[0] - root[0], a[1] - root[1], a[2] - root[2]) * 1.25, 'longer');
    assert.ok(b[1] - root[1] > a[1] - root[1], 'curled up more');
  }
  assert.ok(GARMENT_FRAG.includes('uFX[13].z'), 'the density in the cards\' strands');
});

test('the close eye by tier and rung: the close rung on high and ultra only; the figure\'s G[3] 2 there, the wedges (1) on medium and below, none past the close rung', async () => {
  for (const q of QUALITY_LEVELS) {
    const T = peopleTier(QUALITY_PRESETS[q]);
    assert.equal(rungAllows(RUNG.CLOSE, T).eyes, q === 'ultra' || q === 'high' ? 2 : 1, q);
    assert.equal(rungAllows(RUNG.NEAR, T).eyes, 0);
    assert.equal(rungAllows(RUNG.FIGURE, T).eyes, 0);
  }
  const THREE = await import('three');
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { faceView } = await import('../src/operator/faceAnim.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  void THREE;
  const was = LIVE.figureLadder;
  try {
    const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    fig.group.updateMatrixWorld(true);
    faceView.on = false; // (no view: the close rung, everything)
    const G3 = (tier, lv = null) => {
      LIVE.figureLadder = QUALITY_PRESETS[tier].figureLadder;
      for (let i = 0; i < 3; i++) fig.update(1 / 60);
      if (lv != null) {
        fig.face.update(1 / 60, lv);
        return fig.face.G[3];
      }
      assert.equal(fig.faceLevel, 2);
      return fig.mat.userData.garment.uFG.value[3];
    };
    assert.equal(G3('ultra'), 2);
    assert.equal(G3('high'), 2);
    assert.equal(G3('medium'), 1);
    assert.equal(G3('lowest'), 1);
    assert.equal(G3('ultra', 1), 0, 'blinking only (the near rung): no lashes');
    // the logic's cost a face a frame (updateFace: the face's level, its pose, the close eye's switch): high vs medium
    const cost = (tier) => {
      LIVE.figureLadder = QUALITY_PRESETS[tier].figureLadder;
      const N = 4000;
      for (let i = 0; i < 200; i++) fig.updateFace(1 / 60);
      const t0 = performance.now();
      for (let i = 0; i < N; i++) fig.updateFace(1 / 60);
      return ((performance.now() - t0) / N) * 1000;
    };
    cost('medium');
    const cm = cost('medium'), ch = cost('high'), cm2 = cost('medium'), ch2 = cost('high');
    console.log(`# updateFace a frame: medium (wedges) ${((cm + cm2) / 2).toFixed(2)} µs, high (the close eye) ${((ch + ch2) / 2).toFixed(2)} µs`);
    assert.ok(ch < 100);
  } finally {
    LIVE.figureLadder = was;
  }
});

test("the close eye in the game's path: the view's tier (applyQualityKnobs) and its camera (setFaceView); a figure near the camera on high gets G[3] 2, further off or on medium not", async () => {
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { faceView, setFaceView } = await import('../src/operator/faceAnim.js');
  const { applyQualityKnobs } = await import('../src/render/qualityApply.js');
  const { presetOf, levelOf } = await import('../src/render/quality.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const was = { ...LIVE };
  try {
    const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    fig.group.updateMatrixWorld(true);
    const at = (tier, dist) => {
      const P = presetOf(levelOf(tier));
      applyQualityKnobs(P); // (render/view.js setQuality)
      for (let i = 0; i < 4; i++) {
        setFaceView(0, 1.6, dist, P, 50); // (render/view.js, each frame: the camera dist m in front of his face)
        fig.update(1 / 60);
      }
      return { lv: fig.faceLevel, rung: fig.rung, g3: fig.mat.userData.garment.uFG.value[3] };
    };
    assert.deepEqual(at('high', 1.2), { lv: 2, rung: RUNG.CLOSE, g3: 2 }, 'high, 1.2 m: the close eye');
    assert.deepEqual(at('ultra', 3), { lv: 2, rung: RUNG.CLOSE, g3: 2 }, 'ultra, 3 m');
    assert.deepEqual(at('medium', 1.2), { lv: 2, rung: RUNG.CLOSE, g3: 1 }, 'medium: the wedges');
    assert.equal(at('high', 8).g3, 0, 'high, past faceNear (5.5 m): blinks only, no lashes');
  } finally {
    faceView.on = false;
    applyLive(was);
  }
});
