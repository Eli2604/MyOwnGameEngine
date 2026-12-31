import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure, jawLine } from '../src/operator/ictHead.js';
import { bodyCapsules, insideCapsules } from '../src/operator/hairStrands.js';
import { beardCardArrays, beardFollow, beardFlow, browCardArrays, faceGuideArrays, faceHang, hangCollide } from '../src/operator/hairCards.js';
import { toHead, fromHead, toHeadDir, guideField } from '../src/operator/hairBuild.js';
import { heightSkin } from '../src/operator/hairChains.js';
import { resolveGroom, normalizeGroom } from '../src/sim/groom.js';
import { excludedAt, eyeballAt, paintZone, zoneMask, zoneGrow } from '../src/sim/hairMask.js';
import {
  GUIDE_EDIT, normalizeGuideEdits, matchGuideEdits, applyGuideEdits, withGuideEdit, editAt, clumpOf, mirrorOf, pullGuide,
  guideZone, scalpEdits, faceEdits, faceEditField,
} from '../src/sim/hairGuideEdits.js';

// WP-BEARDGROOM (FEAT-374, round 322; the user's answers 653-654, 2026-12-30): hair painted anywhere on the head but the lips,
// eyelids, nostrils and the eyeballs; the painted face hair (beard, moustache, sideburns, brows) given guide strands like the
// scalp's, picked, dragged, lengthened and clumped in 🧵 Strands; past the painted 8 cm a long beard hangs as cards over the
// neck and chest, following the jaw at the chin and the neck and chest below it.

const RULES = JSON.parse(readFileSync(new URL('../src/files/rules/hairGuideEdit.json', import.meta.url), 'utf8'));
const MASK = JSON.parse(readFileSync(new URL('../src/files/rules/hairMask.json', import.meta.url), 'utf8'));
const F = RULES.face, LG = F.long;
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
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const groomOf = (beard, stored = null) => resolveGroom('human', { hair: 'short', beard, hairColour: '#3b2a1a' }, stored);
const faceOf = (G) => faceGuideArrays(H, P, N, I, se, G, { jawLine, caps });
const beardOf = (G) => beardCardArrays(H, P, N, I, se, G, { jawLine, caps });
/** A card's root and tip (its first and last segments' middles), figure space. */
const ends = (B, c, pos = B.attrs.position[0]) => {
  const per = B.userData.perV, v0 = c * per, v1 = v0 + per - 2;
  const mid = (v) => [0, 1, 2].map((k) => (pos[v * 3 + k] + pos[(v + 1) * 3 + k]) / 2);
  return [mid(v0), mid(v1)];
};
/** A card's root on the skin, head-local: its triangle's barycentre in H (as the code reads the edits; toHead of a figure point is a few mm off H). */
const rootH = (B, c) => [0, 1, 2].map((k) => H[B.tri[c * 3] * 3 + k] * B.bary[c * 3] + H[B.tri[c * 3 + 1] * 3 + k] * B.bary[c * 3 + 1] + H[B.tri[c * 3 + 2] * 3 + k] * B.bary[c * 3 + 2]);
const cardLen = (B, c, pos = B.attrs.position[0]) => {
  const per = B.userData.perV;
  let L = 0;
  for (let v = c * per; v < (c + 1) * per - 2; v += 2) L += dist([0, 1, 2].map((k) => pos[v * 3 + k]), [0, 1, 2].map((k) => pos[(v + 2) * 3 + k]));
  return L;
};

test('the eyeballs: never painted into, no hair, card, strand or guide rooted on one (the user\'s answer 653)', () => {
  assert.ok(MASK.exclude.eyeballs?.length, 'in the rules');
  for (const s of [1, -1]) {
    const c = MASK.exclude.eyeballs[0].c;
    assert.ok(eyeballAt([s * c[0], c[1], c[2]]), 'the eye\'s middle');
    assert.ok(eyeballAt([s * c[0], c[1], c[2] + 0.011]), 'its front');
    assert.ok(excludedAt([s * c[0], c[1], c[2] + 0.011]), 'excluded with the lips, lids and nostrils');
  }
  assert.ok(!eyeballAt([0.05, -0.03, 0.075]) && !eyeballAt([0, 0.1, 0.05]), 'the cheek and the crown are not');
  // a zone of his own painted right over the eye: none of it grows in the eyeball, its cards and guides none rooted there
  const g = paintZone({ v: 1 }, 'eyepatch', [{ pts: [[0.031, 0.017, 0.084], [0.05, -0.01, 0.075]], r: 0.022 }], { mirror: true, base: 'beard', props: { len: 0.02, dens: 0.95 } }).groom;
  const M = zoneMask(g.zones.eyepatch);
  assert.equal(zoneGrow(M, [0.031, 0.017, 0.083], 0, 'head'), 0, 'not on the eyeball');
  const G = groomOf('clean', normalizeGroom(g, 'human'));
  const B = beardOf(G);
  assert.ok(B, 'the zone grows cards round the eye');
  for (let c = 0; c < B.sgn.length; c++) assert.ok(!eyeballAt(toHead(...ends(B, c)[0])), `card ${c}`);
  const FG = faceOf(G);
  assert.ok(FG?.guides.length, 'and guides');
  for (const L of FG.guides) assert.ok(!eyeballAt(L.r.h), 'no guide on an eyeball');
});

test('a face zone\'s edits: tagged, kept in their own range (past the painted cap), found only among their zone\'s guides', () => {
  // (WP-MOUSTACHE: the moustache a zone of its own)
  assert.deepEqual(F.zones, ['beard', 'brows', 'moustache']);
  const E = normalizeGuideEdits([
    { at: [0, -0.1, 0.09], z: 'beard', k: 12 },
    { at: [0, -0.1, 0.09], k: 12 },
    { at: [0.04, 0.045, 0.09], z: 'brows', w: 1.5 },
    { at: [0.01, 0.1, 0.05], z: 'nose', k: 2 },
  ]);
  assert.equal(E.length, 4, 'a face edit and a scalp edit at one root both kept');
  assert.equal(E[0].z, 'beard');
  assert.equal(E[0].k, 12, 'a beard 12 × longer');
  assert.equal(E[1].k, GUIDE_EDIT.len[1], 'the scalp\'s capped as before');
  assert.equal(E[3].z, undefined, 'an unknown zone: the scalp\'s');
  assert.equal(guideZone(E[0]), 'beard');
  assert.equal(guideZone({ face: 'brows' }), 'brows');
  assert.equal(guideZone({}), null);
  assert.deepEqual(scalpEdits(E).map((e) => e.at), [[0, -0.1, 0.09], [0.01, 0.1, 0.05]]);
  assert.equal(faceEdits(E, 'beard').length, 1);
  assert.equal(faceEdits(E, 'brows').length, 1);
  assert.equal(faceEdits(null, 'beard'), null);
  // matched among a zone's own guides: a scalp guide at the same root does not take the beard's edit
  const guides = [{ r: { h: [0, -0.1, 0.09] }, pts: [[0, -0.1, 0.09], [0, -0.11, 0.09]], len: 0.01 }, { r: { h: [0, -0.1005, 0.09] }, face: 'beard', pts: [[0, -0.1005, 0.09], [0, -0.11, 0.09]], len: 0.01 }];
  const M = matchGuideEdits(guides, E);
  assert.equal(E[M.get(0)].z, undefined, 'the scalp\'s guide its edit');
  assert.equal(E[M.get(1)].z, 'beard', 'the beard\'s its own');
  assert.equal(editAt(E, guides[1]), M.get(1));
  // a new edit made on a face guide is tagged; pulled in the face's range
  const W = withGuideEdit([], guides[1], (e) => ({ ...e, k: 20 }));
  assert.deepEqual(W, [{ at: [0, -0.1005, 0.09], z: 'beard', k: 20 }]);
  const pulled = pullGuide({ at: guides[1].r.h, z: 'beard' }, guides[1], [0, -1, 0], 1);
  assert.equal(pulled.k, F.len[1], 'pulled far: the face\'s range, not the scalp\'s 3');
  // clumps and mirrors within a zone
  const mixed = [{ r: { h: [0.07, 0.0, 0.03] }, pts: [[0, 0, 0]] }, { r: { h: [0.072, -0.002, 0.03] }, face: 'beard', pts: [[0, 0, 0]] }, { r: { h: [-0.072, -0.002, 0.03] }, face: 'beard', pts: [[0, 0, 0]] }, { r: { h: [-0.07, 0.0, 0.03] }, pts: [[0, 0, 0]] }];
  assert.deepEqual(clumpOf(mixed, 1, 0.01).map(([k]) => k), [1], 'the sideburn\'s clump leaves the temple\'s hair');
  assert.equal(mirrorOf(mixed, 1), 2, 'its partner the other sideburn');
  assert.equal(mirrorOf(mixed, 0), 3, 'the scalp\'s its own');
  // the field round an edited root: 1 at it, nothing past the reach
  const ff = faceEditField([{ at: [0, -0.1, 0.09], z: 'beard', k: 5, w: 2, off: [[0, 0, 0], [0.01, 0, 0]] }], [0, -0.1, 0.09]);
  assert.ok(Math.abs(ff.wgt - 1) < 1e-9 && ff.k === 5 && ff.w === 2);
  assert.deepEqual(ff.off, [0.01, 0, 0]);
  assert.equal(faceEditField([{ at: [0, -0.1, 0.09], z: 'beard', k: 5 }], [0, -0.1 - F.reach, 0.09]), null);
  // short hair's shells read the scalp's edits alone
  assert.equal(guideField({ guides: [{ at: [0, 0.1, 0.05], z: 'beard', k: 3 }] }, [0, 0.1, 0.05], 'short'), null);
  assert.ok(guideField({ guides: [{ at: [0, 0.1, 0.05], k: 3 }] }, [0, 0.1, 0.05], 'short'));
});

test('the groom\'s keys: a face edit keyed apart (the beard\'s and brows\' cards), the scalp\'s strands, cards and shells keyed as before', () => {
  const scalpOnly = { v: 1, guides: [{ at: [0, 0.1, 0.05], k: 2 }] };
  const both = { v: 1, guides: [{ at: [0, 0.1, 0.05], k: 2 }, { at: [0, -0.1, 0.09], z: 'beard', k: 8 }] };
  for (const hair of ['short', 'long']) {
    const a = resolveGroom('human', { hair, beard: 'full' }, scalpOnly), b = resolveGroom('human', { hair, beard: 'full' }, both);
    assert.equal(a.key, b.key, hair + ': the scalp\'s key as with its own edits alone');
    assert.equal(a.shapeKey, b.shapeKey, hair + ': the shells\' key too');
    assert.equal(a.seedKey, b.seedKey);
    assert.equal(a.faceEditKey, '');
    assert.ok(b.faceEditKey.startsWith('|fe'), 'the face\'s edits keyed apart');
    assert.equal(b.guides.length, 2, 'kept in one list');
  }
  const none = resolveGroom('human', { hair: 'short', beard: 'full' }, null);
  assert.equal(none.faceEditKey, '');
});

test('the face\'s guides: the beard\'s (its painted zones\' too) and the brows\', off the eyes, laid as their hair, the same grown again', () => {
  const G = groomOf('full');
  const A = faceOf(G), A2 = faceOf(G);
  assert.ok(A, 'a full beard and brows: guides');
  const beard = A.guides.filter((L) => L.face === 'beard'), brows = A.guides.filter((L) => L.face === 'brows');
  assert.ok(beard.length >= F.beard.min && beard.length <= F.beard.max, `beard guides ${beard.length}`);
  assert.equal(brows.length, F.brows.count * 2, 'the brows\' a side each');
  assert.deepEqual(A.guides.map((L) => L.r.h), A2.guides.map((L) => L.r.h), 'seeded: the same roots grown again');
  for (const L of beard) {
    assert.equal(L.pts.length, F.segs + 1);
    assert.ok(L.r.h[1] < 0.04, 'below the cheekbones');
    // laid as its cards: along the face's flow over the skin (beardFlow: down the face, forward and out under the jaw)
    const nh = toHeadDir(L.r.n), fl = beardFlow(L.r.h, jawLine(L.r.h[2])), fd = fl.reduce((x, v, i) => x + v * nh[i], 0);
    const ft = fl.map((v, i) => v - nh[i] * fd), step = L.pts[1].map((v, i) => v - L.pts[0][i]);
    assert.ok(step.reduce((x, v, i) => x + v * ft[i], 0) > 0, 'along the face\'s flow');
    if (nh[1] > -0.5) assert.ok(L.pts.at(-1)[1] < L.r.h[1] + 0.002, 'down the face (but under the jaw)');
    assert.ok(L.len > 0.005 && L.len <= 0.08 + 1e-9, `as long as the beard's hair (${L.len})`);
    assert.equal(typeof L.grow, 'function', 'grows longer its own way');
  }
  for (const L of brows) {
    assert.ok(Math.abs(L.r.h[1] - 0.042) < 0.012, 'on the brows\' line');
    assert.ok(Math.abs(L.pts.at(-1)[0]) > Math.abs(L.r.h[0]) - 0.002, 'laid out along the brow');
  }
  // a moustache: a few, on the upper lip (WP-MOUSTACHE: its own zone's guides)
  const mo = faceOf(groomOf('moustache')).guides.filter((L) => L.face === 'moustache');
  assert.ok(mo.length >= F.moustache.min && mo.length < beard.length, 'fewer');
  // (more of them since WP-MOUSTACHE: its corners' soft edge rises with the beard's top line there)
  for (const L of mo) assert.ok(L.r.h[1] > -0.07 && L.r.h[1] < -0.025, 'on the upper lip');
  // a clean face with brows: the brows\' alone
  const clean = faceOf(groomOf('clean'));
  assert.ok(clean.guides.every((L) => L.face === 'brows'));
});

test('a beard guide lengthened past the painted cap hangs: down to gravity, off the neck and the chest, the tip below the chin', () => {
  const G = groomOf('full');
  const A = faceOf(G);
  const L = A.guides.filter((g) => g.face === 'beard').sort((a, b) => a.r.h[1] - b.r.h[1])[0];
  const k = 0.3 / L.len;
  const E = withGuideEdit([], L, (e) => ({ ...e, k }));
  assert.equal(E[0].z, 'beard');
  const B = faceOf(groomOf('full', { v: 1, guides: E }));
  const L2 = B.guides.find((g) => dist(g.r.h, L.r.h) < 1e-9);
  assert.ok(Math.abs(L2.len - 0.3) < 1e-3, '30 cm');
  const tip = L2.pts.at(-1);
  assert.ok(tip[1] < L.r.h[1] - 0.2, `hangs down (${tip[1]})`);
  for (const p of L2.pts.slice(1)) {
    if (p[1] < LG.neck.below) assert.ok(Math.hypot(p[0] - LG.neck.c[0], p[2] - LG.neck.c[1]) >= LG.neck.r + LG.pad - 1e-6, 'off the neck');
    assert.ok(insideCapsules(fromHead(p), caps.filter((c) => LG.caps.includes(c.name))) <= 1e-6, 'off the chest');
  }
  // the others as grown
  const same = A.guides.filter((g) => g !== L).every((g) => {
    const h = B.guides.find((x) => dist(x.r.h, g.r.h) < 1e-9);
    return h && h.pts.every((p, i) => dist(p, g.pts[i]) < 1e-12);
  });
  assert.ok(same, 'every other guide as grown');
  // faceHang alone: a short hair barely turns, a long one ends nearly straight down
  const nh = [0, -0.3, 1].map((x) => x / Math.hypot(0, -0.3, 1)), d0 = [0, -0.6, 0.8];
  const s = faceHang([0, -0.1, 0.09], nh, d0, 0.01, 4);
  const l = faceHang([0, -0.1, 0.09], nh, d0, 0.4, 8);
  const way = (pts) => {
    const a = pts.at(-2), b = pts.at(-1), v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = Math.hypot(...v);
    return v.map((x) => x / m);
  };
  const g = toHeadDir([0, -1, 0]);
  assert.ok(way(s).reduce((x, v, i) => x + v * d0[i], 0) > 0.95, 'a short hair along its way');
  assert.ok(way(l).reduce((x, v, i) => x + v * g[i], 0) > 0.8, 'a long one hanging');
  const p = hangCollide([0, -0.15, 0.0], null);
  assert.ok(Math.hypot(p[0] - LG.neck.c[0], p[2] - LG.neck.c[1]) >= LG.neck.r + LG.pad - 1e-9, 'a point in the neck pushed out');
});

test('the beard\'s cards follow its guides: longer where lengthened, hanging past from, skinned on down to the neck and chest; none edited as before', () => {
  const G0 = groomOf('full');
  const B0 = beardOf(G0);
  assert.equal(B0.hang, undefined, 'no edits: no hang');
  assert.equal(B0.userData.perV, 8, 'its 3 segments as before');
  const A = faceOf(G0);
  const chin = A.guides.filter((g) => g.face === 'beard').filter((g) => Math.abs(g.r.h[0]) < 0.02).sort((a, b) => a.r.h[1] - b.r.h[1]);
  let E = [];
  for (const L of chin) E = withGuideEdit(E, L, (e) => ({ ...e, k: 15 }));
  const G1 = groomOf('full', { v: 1, guides: E });
  const B1 = beardOf(G1);
  assert.equal(B1.userData.perV, (LG.segs + 1) * 2, 'a groomed beard in long.segs steps');
  assert.ok(B1.hang && B1.root0 && B1.userData.hangs, 'some hang');
  assert.equal(B1.sgn.length, B0.sgn.length, 'as many cards: the same roots');
  let long = 0, far = 0;
  for (let c = 0; c < B1.sgn.length; c++) {
    const [r, t] = ends(B1, c), rh = rootH(B1, c);
    const near = chin.some((L) => dist(L.r.h, rh) < F.reach * 0.5);
    const L1 = cardLen(B1, c);
    if (near) {
      if (L1 > 0.1) long++;
      if (L1 > LG.from) assert.ok(t[1] < r[1], 'hangs below its root');
    } else if (!chin.some((L) => dist(L.r.h, rh) < F.reach)) {
      far++;
      // (the same hair as painted, drawn in long.segs steps instead of 3: its length within 2 %)
      assert.ok(Math.abs(L1 / cardLen(B0, c) - 1) < 0.02, 'far from an edit: the painted length');
    }
  }
  assert.ok(long > 20, `long cards under the chin (${long})`);
  assert.ok(far > 100, 'the cheeks as painted');
  // its hanging vertices: 0 at the root, 1 far down the hair; skinned there by height to the neck and the chest
  const perV = B1.userData.perV;
  let low = null;
  for (let c = 0; c < B1.sgn.length && !low; c++) if (B1.hang[c * perV + perV - 1] > 0.99) low = c;
  assert.ok(low != null, 'a hair hanging free at its tip');
  assert.equal(B1.hang[low * perV], 0, 'its root on the skin\'s triangle');
  const tipP = ends(B1, low)[1];
  const W = heightSkin(tipP, { head: 5, neck: 4, chest: 3 });
  assert.ok(W.some(([b, w]) => b !== 5 && w > 0.5), 'its tip skinned to the neck or the chest');
  // following: the jaw dropped (every vertex of the head moved down 1 cm): the root moves with it, a free tip by the root alone
  const Pd = Float32Array.from(P, (x, i) => (i % 3 === 1 ? x - 0.01 : x));
  const pos = new Float32Array(B1.attrs.position[0].length), nrm = new Float32Array(pos.length), side = new Float32Array(pos.length);
  beardFollow(B1, Pd, pos, nrm, side);
  const [r1, t1] = ends(B1, low, pos), [r0, t0] = ends(B1, low);
  assert.ok(Math.abs(r1[1] - (r0[1] - 0.01)) < 1e-4, 'the root moved with the skin');
  assert.ok(dist(t1, [t0[0], t0[1] - 0.01, t0[2]]) < 2e-3, 'the hanging tip by the root\'s move');
  // a beard edit far from the moustache: the moustache's cards as before in shape (length)
  assert.ok(B1.userData.counts[4].cards === B0.userData.counts[4].cards, 'the counts a level unchanged');
});

test('the brows\' guides: combed and lengthened, the brows\' cards follow; none edited, the brows exactly as before', () => {
  const G0 = groomOf('clean');
  const R0 = browCardArrays(H, P, N, I, se, G0, 40);
  const A = faceOf(G0);
  const L = A.guides.find((g) => g.face === 'brows' && g.r.h[0] > 0.03);
  const E = withGuideEdit([], L, (e) => ({ ...e, k: 3, w: 1.5 }));
  assert.equal(E[0].z, 'brows');
  const G1 = groomOf('clean', { v: 1, guides: E });
  // a beard or a scalp edit leaves the brows as they were
  const Gs = groomOf('clean', { v: 1, guides: [{ at: [0, 0.1, 0.05], k: 2 }, { at: [0, -0.1, 0.09], z: 'beard', k: 4 }] });
  assert.deepEqual(Array.from(browCardArrays(H, P, N, I, se, Gs, 40).attrs.position[0]), Array.from(R0.attrs.position[0]), 'the brows untouched by other zones\' edits');
  const R1 = browCardArrays(H, P, N, I, se, G1, 40);
  assert.equal(R1.attrs.position[0].length, R0.attrs.position[0].length, 'as many');
  const per = (3 + 1) * 2;
  let longer = 0;
  for (let c = 0; c < R0.userData.cards; c++) {
    const a = [0, 1, 2].map((k) => R0.attrs.position[0][c * per * 3 + k]), hb = toHead(...a);
    if (dist(hb, L.r.h) > F.reach * 0.4) continue;
    const len = (R) => dist([0, 1, 2].map((k) => R.attrs.position[0][c * per * 3 + k]), [0, 1, 2].map((k) => R.attrs.position[0][(c * per + per - 2) * 3 + k]));
    if (len(R1) > len(R0) * 1.5) longer++;
  }
  assert.ok(longer >= 1, 'the brow hairs round it longer');
  assert.ok(R1.attrs.position[0].every((x, i) => Number.isFinite(x)), 'finite');
});

test('the strands\' editor and the human lab offer the face\'s guides (source)', () => {
  const ov = readFileSync(new URL('../src/operator/hairGuideOverlay.js', import.meta.url), 'utf8');
  assert.match(ov, /setOnly\(zone\)/);
  assert.match(ov, /zone: guideZone\(L\) \?\? 'scalp'/);
  const tab = readFileSync(new URL('../src/rig/strandEditTab.js', import.meta.url), 'utf8');
  assert.match(tab, /dataset\.id = 'strandZone'/);
  assert.match(tab, /lengthenZone/);
  const hg = readFileSync(new URL('../src/operator/hairGroom.js', import.meta.url), 'utf8');
  assert.match(hg, /faceGuideArrays\(R\.H, R\.P0, R\.N0/);
  assert.match(hg, /hangSkin\(B, si, sw/);
  assert.match(hg, /\(G\.shapeKey \?\? G\.key\) \+ \(G\.faceEditKey \?\? ''\)/);
  const html = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  assert.match(html, /\['beardLong', 'beard'\], \['browLong', 'brows'\]/);
  assert.match(html, /zone: qs\.get\('strandZone'\)/);
});
