import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { strandArrays, scalpMask, ictSkull, bodyCapsules, strandStyle } from '../src/operator/hairStrands.js';
import { clumpCardArrays } from '../src/operator/hairCards.js';
import { resolveGroom, normalizeGroom } from '../src/sim/groom.js';
import {
  GUIDE_EDIT, GUIDE_SECTIONS, normalizeGuideEdits, guideEditsKey, matchGuideEdits, applyGuideEdits, lengthened, guideSection, sectionTurn,
  editAt, withGuideEdit, dragGuide, pullGuide, clumpOf,
} from '../src/sim/hairGuideEdits.js';

// FEAT-374 (WP-HAIRSTRAND): "hair strands, allow to make strands longer, change the polyshape,.." and "hair strands and emotions
// via view as overlay so these can be tweaked". A groom's guide strands edited by hand (moved point by point, lengthened, their
// thickness and cross-section), kept with the groom, found again by their roots; the strands and the clump cards follow them.

const RULES = JSON.parse(readFileSync(new URL('../src/files/rules/hairGuideEdit.json', import.meta.url), 'utf8'));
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
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), skull: ictSkull(H, se), caps: bodyCapsules(RAG), bones: { head: 5, neck: 4, chest: 3 } };
const LOOKS = { hair: 'long', hairColour: '#3b2a1a' };
const G0 = resolveGroom('human', LOOKS, null);
const withEdits = (edits) => resolveGroom('human', LOOKS, { v: 1, guides: edits });
const guidesOf = (G) => strandArrays(src, G, 'long', { seed: 3, guides: true });
const base = guidesOf(G0);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const C = strandStyle('long').cards, nLocks = Math.max(1, Math.round(C.count / C.locks)), perV = (C.segs + 1) * 2;
// (a guide hanging at the back of the head: the one whose tip is lowest)
const back = base.guides.reduce((b, L, i) => (L.pts.at(-1)[1] < base.guides[b].pts.at(-1)[1] ? i : b), 0);

test('the numbers are the rules file\'s; the cross-sections flat, round, ribbon', () => {
  assert.deepEqual(GUIDE_EDIT, RULES);
  assert.deepEqual(GUIDE_SECTIONS, ['flat', 'round', 'ribbon']);
  assert.deepEqual(guideSection('nope'), RULES.sections.flat);
  assert.equal(sectionTurn(guideSection('round'), 0, 0.5), 0, 'a round lock: its first card as it was');
  assert.equal(sectionTurn(guideSection('round'), 1, 0.5), RULES.sections.round.turn, 'every other one crossed');
  assert.ok(Math.abs(sectionTurn(guideSection('ribbon'), 0, 1) - RULES.sections.ribbon.twist * 2 * Math.PI) < 1e-9, 'a ribbon twists to its tip');
});

test('edits cleaned: in range, rounded, the root kept, the empty dropped, one a root', () => {
  const E = normalizeGuideEdits([
    { at: [0.01, 0.1, -0.02], k: 9, w: 0.01, x: 'round', off: [[1, 1, 1], [0.00123456, 0, 0], [0, 0, 0]] },
    { at: [0.02, 0.1, -0.02], k: 1 }, // (nothing to do)
    { at: [0.01, 0.1], k: 2 }, // (no root)
    { at: [0.03, 0.1, -0.02], x: 'flat', off: [[0, 0, 0], [0, 0, 5]] },
    { at: [0.01, 0.1, -0.02], k: 1.5 }, // (the same root again: the later kept)
  ]);
  assert.equal(E.length, 2);
  assert.deepEqual(E[0], { at: [0.01, 0.1, -0.02], k: 1.5 });
  assert.deepEqual(E[1], { at: [0.03, 0.1, -0.02], off: [[0, 0, 0], [0, 0, RULES.offMax]] }, 'flat the default, a point at most offMax');
  const F = normalizeGuideEdits([{ at: [0, 0.1, 0], k: 9, w: 0.01, off: [[1, 1, 1], [0.00123456, 0, 0], [0, 0, 0]] }]);
  assert.deepEqual(F[0], { at: [0, 0.1, 0], k: RULES.len[1], w: RULES.width[0], off: [[0, 0, 0], [0.0012, 0, 0]] }, 'the root not moved, trailing zeros dropped');
  assert.equal(normalizeGuideEdits([]), null);
  assert.equal(normalizeGuideEdits('x'), null);
  assert.equal(guideEditsKey(null), '');
  assert.notEqual(guideEditsKey(E), guideEditsKey(F));
});

test('kept with the groom: normalizeGroom keeps them; the key changes, the seed and the shells\' key do not', () => {
  const E = [{ at: base.guides[back].r.h, k: 1.5 }];
  const st = normalizeGroom({ v: 1, guides: E });
  assert.ok(st?.guides?.length === 1, 'a groom of guides alone is kept');
  assert.equal(normalizeGroom({ v: 1, guides: E }, 'dog'), null, 'a creature\'s coat has none');
  const G1 = withEdits(E);
  assert.notEqual(G1.key, G0.key, 'the cards made again');
  assert.equal(G1.shapeKey, G0.shapeKey, 'the shells not');
  assert.equal(G1.seedKey, G0.seedKey, 'the same guides grown');
  // (brushing the groom grows the same guides: the seed is the style base's alone)
  assert.equal(resolveGroom('human', LOOKS, { v: 1, regions: { scalp: { curl: 0.5 } } }).seedKey, G0.seedKey);
  assert.deepEqual(G1.guides, st.guides);
});

test('an edit finds its guide again by its root; the nearest pairs first; never a neighbour\'s', () => {
  const g = base.guides;
  const M = matchGuideEdits(g, [{ at: g[7].r.h }, { at: g[3].r.h.map((x) => x + 0.0004) }, { at: [9, 9, 9] }]);
  assert.equal(M.get(7), 0);
  assert.equal(M.get(3), 1);
  assert.equal(M.size, 2, 'an edit far from every root: none');
  // (two edits at one guide's root: the nearer takes it, the other the next nearest)
  const two = matchGuideEdits(g, [{ at: g[7].r.h.map((x) => x + 0.003) }, { at: g[7].r.h }]);
  assert.equal(two.get(7), 1);
  assert.equal(two.size, 2);
  assert.equal(editAt([{ at: g[7].r.h }], g[8]), dist(g[7].r.h, g[8].r.h) < 0.001 ? 0 : -1, 'a neighbour\'s edit is not its own');
  const E = withGuideEdit([], g[8], (e) => ({ ...e, k: 2 }));
  assert.equal(editAt(E, g[8]), 0, 'a new edit at its root');
});

test('lengthened: each step × k, the shape kept; pulled out along the tip as much longer', () => {
  const L = base.guides[back];
  const Q = lengthened(L.pts, 2);
  for (let s = 1; s < Q.length; s++) assert.ok(Math.abs(dist(Q[s], Q[s - 1]) - 2 * dist(L.pts[s], L.pts[s - 1])) < 1e-9);
  const a = L.pts.at(-2), b = L.pts.at(-1), t = b.map((x, m) => x - a[m]), tl = Math.hypot(...t);
  const e = pullGuide({ at: L.r.h }, L, t.map((x) => (x / tl) * 0.05));
  assert.ok(Math.abs(e.k - (1 + 0.05 / L.len)) < 1e-9, `pulled 5 cm out: ${e.k}`);
  assert.ok(pullGuide({ at: L.r.h }, L, t.map((x) => (-x / tl) * 0.05)).k < 1, 'pushed in: shorter');
  assert.equal(pullGuide({ at: L.r.h }, L, t.map((x) => x * 100)).k, RULES.len[1], 'at most len\'s max');
});

test('a point dragged: the tail with it, the points before it by their share, the root kept; a clump by its weights', () => {
  const L = base.guides[back], j = 6, d = [0.01, 0, 0];
  const e = dragGuide({ at: L.r.h }, L, j, d);
  assert.deepEqual(e.off[0], [0, 0, 0]);
  assert.deepEqual(e.off[j], d);
  assert.deepEqual(e.off.at(-1), d.map((x) => x * RULES.drag.tail));
  assert.ok(e.off[3][0] > 0 && e.off[3][0] < 0.01, 'between: a share');
  assert.ok(Math.abs(e.off[3][0] - 0.01 * (3 / j) ** RULES.drag.head) < 1e-12);
  assert.deepEqual(dragGuide({ at: L.r.h }, L, 0, d).off[1], d, 'the root is not grabbed: its next point');
  const cl = clumpOf(base.guides, back, 0.02);
  assert.deepEqual(cl[0], [back, 1]);
  assert.ok(cl.length > 1, 'its neighbours');
  for (const [k, w] of cl.slice(1)) assert.ok(dist(base.guides[k].r.h, L.r.h) <= 0.02 && w >= RULES.clump.edgeW - 1e-9 && w <= 1);
  assert.deepEqual(clumpOf(base.guides, back, 0), [[back, 1]]);
});

test('the guides edited: the edited one moved and longer, kept off the head; every other as grown', () => {
  const L0 = base.guides[back];
  const off = Array.from({ length: L0.pts.length }, (_, s) => (s > 4 ? [0.03, 0, 0] : [0, 0, 0]));
  const E = normalizeGuideEdits([{ at: L0.r.h, k: 1.4, w: 2, x: 'round', off }]);
  const g = guidesOf(withEdits(E));
  assert.equal(g.guides.length, base.guides.length);
  g.guides.forEach((L, i) => {
    if (i === back) return;
    assert.deepEqual(L.pts, base.guides[i].pts, `guide ${i} as grown`);
  });
  const L = g.guides[back];
  assert.equal(L.edit, 0);
  assert.ok(Math.abs(L.len - L0.len * 1.4) < 1e-9, 'its length × k');
  assert.deepEqual(L.raw, L0.pts, 'its points before the edit kept');
  assert.equal(L.wK, 2);
  assert.equal(L.section, 'round');
  assert.deepEqual(L.pts[0], L0.pts[0], 'its root kept');
  const want = L.base.at(-1);
  assert.ok(dist(L.pts.at(-1), [want[0] + 0.03, want[1], want[2]]) < 0.02, 'its tip where it was dragged (kept off the head and body)');
  const sk = src.skull;
  for (const p of L.pts.slice(1)) assert.ok(Math.hypot(...p) >= sk.at(p) - 1e-4, 'not into the skull');
  // (and on a list of guides with no collide: as given)
  const raw = base.guides.map((x) => ({ ...x, pts: x.pts.map((p) => p.slice()) }));
  assert.equal(applyGuideEdits(raw, E), 1);
  assert.ok(dist(raw[back].pts.at(-1), [want[0] + 0.03, want[1], want[2]]) < 1e-9);
});

test('the strands follow: the edited lock\'s cards longer, wider, crossed; the others as they were', () => {
  const L0 = base.guides[back];
  const r0 = strandArrays(src, G0, 'long', { seed: 3 });
  const r1 = strandArrays(src, withEdits([{ at: L0.r.h, k: 1.5, w: 2, x: 'round' }]), 'long', { seed: 3 });
  assert.equal(r1.userData.cards, r0.userData.cards);
  const card0 = r0.attrs.aCard[0], card1 = r1.attrs.aCard[0], side0 = r0.attrs.aSide[0], side1 = r1.attrs.aSide[0], p0 = r0.attrs.position[0], p1 = r1.attrs.position[0];
  for (const k of [back, back + nLocks, back + 2 * nLocks]) {
    const v = k * perV;
    assert.ok(Math.abs(card1[v * 4 + 3] - card0[v * 4 + 3] * 1.5) < 1e-5, `card ${k}: its length × 1.5`);
    const s = (A, vi) => Math.hypot(A[vi * 3], A[vi * 3 + 1], A[vi * 3 + 2]);
    const vi = v + 4; // (a point down the card)
    const wk = RULES.sections.round.widthK * 2;
    assert.ok(Math.abs(s(side1, vi) / s(side0, vi) - wk) < 0.02, `card ${k}: its width × ${wk} (${s(side1, vi) / s(side0, vi)})`);
  }
  // (the lock's second card turned across its first: a round lock; its length as it was)
  const side2 = strandArrays(src, withEdits([{ at: L0.r.h, x: 'round' }]), 'long', { seed: 3 }).attrs.aSide[0];
  const k2 = back + nLocks, vA = (back * perV + 8) * 3, vB = (k2 * perV + 8) * 3;
  const dirA = [side2[vA], side2[vA + 1], side2[vA + 2]], dirB = [side2[vB], side2[vB + 1], side2[vB + 2]];
  const dirB0 = [side0[vB], side0[vB + 1], side0[vB + 2]];
  const cos = (a, b) => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
  assert.ok(Math.abs(cos(dirB, dirB0)) < 0.35, `its second card crossed (${cos(dirB, dirB0)})`);
  assert.ok(Math.abs(cos(dirA, [side0[vA], side0[vA + 1], side0[vA + 2]])) > 0.95, 'its first as it lay');
  // (a card of another lock: as it was)
  const other = (back + 1) % nLocks;
  for (let vv = other * perV; vv < (other + 1) * perV; vv++) for (let m = 0; m < 3; m++) assert.equal(p1[vv * 3 + m], p0[vv * 3 + m]);
});

test('the clump cards follow: the lengthened clump hangs lower; the cards as many', () => {
  const g = base.guides;
  const cl = clumpOf(g, back, 0.03);
  let E = [];
  for (const [k, w] of cl) E = withGuideEdit(E, g[k], (e) => ({ ...e, k: 1 + 0.8 * w }));
  const c0 = clumpCardArrays(src, G0, 'long', { seed: 3 }), c1 = clumpCardArrays(src, withEdits(E), 'long', { seed: 3 });
  assert.equal(c1.userData.cards, c0.userData.cards);
  assert.equal(c1.index.length, c0.index.length);
  const lowest = (r) => {
    const p = r.attrs.position[0];
    let y = Infinity;
    for (let i = 1; i < p.length; i += 3) y = Math.min(y, p[i]);
    return y;
  };
  assert.ok(lowest(c1) < lowest(c0) - 0.03, `hangs lower: ${lowest(c1).toFixed(3)} < ${lowest(c0).toFixed(3)}`);
  // (thicker: the cards' sides wider on the whole)
  let W = [];
  for (const [k] of cl) W = withGuideEdit(W, g[k], (e) => ({ ...e, w: 3, x: 'ribbon' }));
  const c2 = clumpCardArrays(src, withEdits(W), 'long', { seed: 3 });
  const sum = (r) => r.attrs.aSide[0].reduce((s, x) => s + Math.abs(x), 0);
  assert.ok(sum(c2) > sum(c0) * 1.005, 'thicker');
});

test('the overlay: a guide picked by a ray, dragged, its edit kept (undo, redo); thickness, cross-section, reset on its clump', async () => {
  const THREE = await import('three');
  const { HairGuideOverlay } = await import('../src/operator/hairGuideOverlay.js');
  const { fromHead, toHeadDir } = await import('../src/operator/hairBuild.js');
  // (a figure whose hair gives the guides as grown, the edits on them: HairRig.guideSet's; his head where the figure is)
  let applied = null;
  const fig = {
    looks: {},
    group: { matrixWorld: new THREE.Matrix4() },
    hair: { guideSet: () => ({ guides: guidesOf(withEdits(applied)).guides, collide: base.collide }) },
  };
  const calls = [];
  const ov = new HairGuideOverlay(fig, new THREE.Scene(), { onChange: (E, done) => (calls.push(done), done && (applied = E)) });
  ov.follow(null);
  assert.equal(ov.guides.length, base.guides.length);
  const j = 9, q = new THREE.Vector3(...fromHead(base.guides[back].pts[j]));
  const ray = (o) => new THREE.Ray(q.clone().add(new THREE.Vector3(0, 0, -0.5)).add(o), new THREE.Vector3(0, 0, 1));
  const hit = ov.pick(ray(new THREE.Vector3()));
  assert.equal(hit.gi, back);
  assert.equal(hit.j, j);
  assert.ok(ov.down(ray(new THREE.Vector3())));
  assert.equal(ov.sel, back);
  ov.setRadius(0);
  ov.select(back);
  ov.move(ray(new THREE.Vector3(0.01, 0, 0)));
  assert.deepEqual(calls, [false], 'shown while dragged, not yet saved');
  const E = ov.up();
  assert.deepEqual(calls, [false, true]);
  assert.equal(E.length, 1);
  const want = toHeadDir([0.01, 0, 0]);
  for (let m = 0; m < 3; m++) assert.ok(Math.abs(E[0].off[j][m] - want[m]) < 2e-4, 'the point moved as the pointer, in the head\'s frame');
  ov.refresh();
  assert.equal(ov.guides[back].edit, 0, 'drawn from his hair again: the edit on it');
  ov.setWidth(2);
  ov.setSection('ribbon');
  assert.deepEqual([ov.info().w, ov.info().x], [2, 'ribbon']);
  ov.lengthen(1.2);
  assert.ok(Math.abs(ov.info().k - 1.2) < 1e-3);
  ov.reset();
  assert.deepEqual(ov.edits, [], 'reset: as grown');
  assert.ok(ov.undo());
  assert.equal(ov.edits.length, 1);
  assert.ok(ov.redo());
  assert.deepEqual(ov.edits, []);
  ov.setRadius(0.02);
  assert.ok(ov.clump.length > 1, 'its clump by the radius');
  ov.dispose();
});

test('the Rig\'s Groom tab: its 🧵 Strands take a pick from the brush; the edit drawn live and saved in the groom', async () => {
  const THREE = await import('three');
  const { groomTab } = await import('../src/rig/groomPanel.js');
  const { fromHead } = await import('../src/operator/hairBuild.js');
  const first = [{ at: base.guides[3].r.h, k: 1.3 }];
  let drawnWith = null;
  const fig = { looks: {}, group: { matrixWorld: new THREE.Matrix4() }, hair: { guideSet: () => ({ guides: guidesOf(withEdits(drawnWith ?? first)).guides, collide: base.collide }) } };
  const saved = [], lived = [];
  const T = groomTab({ kind: 'human', fig, scene: new THREE.Scene(), stored: () => ({ v: 1, guides: first }), save: (g) => saved.push(g), live: (r, d, g) => (lived.push(g), (drawnWith = g)), pick: () => null });
  assert.equal(T.stored().guides.length, 1, 'the groom\'s guides kept by the tab');
  assert.ok(T.strands, 'a man\'s tab has the strands');
  T.strands.setOn(true);
  const q = new THREE.Vector3(...fromHead(base.guides[back].pts[9]));
  const ray = (dx) => new THREE.Ray(q.clone().add(new THREE.Vector3(dx, 0, -0.5)), new THREE.Vector3(0, 0, 1));
  T.strands.overlay.setRadius(0);
  assert.ok(T.down(ray(0)), 'a guide picked: not a brush stroke');
  T.move(ray(0.01));
  assert.ok(T.up());
  const g = saved.at(-1);
  assert.equal(g.guides.length, 2, 'the new edit saved with the first');
  assert.equal(lived.at(-1).length, 2, 'drawn live with it');
  T.strands.setOn(false);
  assert.equal(T.down(ray(0)), false, 'the overlay hidden: the brush\'s (nothing under it here)');
  T.close();
});

test('the overlay follows the view: the guides facing away left out, the picked one kept, its handles a few pixels across', async () => {
  const THREE = await import('three');
  const { HairGuideOverlay } = await import('../src/operator/hairGuideOverlay.js');
  const fig = { looks: {}, group: { matrixWorld: new THREE.Matrix4() }, hair: { guideSet: () => ({ guides: guidesOf(G0).guides, collide: base.collide }) } };
  const ov = new HairGuideOverlay(fig, new THREE.Scene());
  ov.select(back);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  // (in front of his face: the back of his head behind it)
  cam.position.set(0, 1.65, 0.8);
  cam.lookAt(0, 1.65, 0);
  cam.updateMatrixWorld(true);
  ov.follow(cam, 800);
  const shown = [...ov.visKey].filter((c) => c === '1').length;
  assert.ok(shown > 0 && shown < ov.guides.length, `some left out (${shown} of ${ov.guides.length})`);
  assert.equal(ov.visKey[back], '1', 'the picked one kept');
  assert.ok(ov.lines.geometry.index.count > 0);
  assert.equal(ov.handles.count, ov.guides[back].pts.length);
  assert.ok(ov.hScale.every((s) => s > 0 && s < 0.01), 'handles mm across');
  assert.equal(ov.pick(new THREE.Ray(new THREE.Vector3(5, 5, 5), new THREE.Vector3(1, 0, 0))), null, 'nothing picked off him');
  ov.dispose();
});
