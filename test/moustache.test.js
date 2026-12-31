import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure, jawLine } from '../src/operator/ictHead.js';
import { bodyCapsules, ictBeardMask, lipDistance, HAIR_RULES } from '../src/operator/hairStrands.js';
import { beardCardArrays, beardFollow, faceGuideArrays, lipVertices, lipFront, mouthGuard, moustacheShape, moustacheLenBy, cardLevel, CARD_RULES } from '../src/operator/hairCards.js';
import { toHead, beardZone, moustacheStyleOf } from '../src/operator/hairBuild.js';
import { resolveGroom, groomKey, MOUSTACHE_STYLES, BEARD_STYLES } from '../src/sim/groom.js';
import { withGuideEdit, faceEdits, GUIDE_EDIT } from '../src/sim/hairGuideEdits.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';

// WP-MOUSTACHE (FEAT-513, round 496; the user, 2026-12-31: "the mustache can get long too, as scalp and beard with strands" and
// "moustache: as it's making all the regions uniform basically: P0"): the moustache a groom of its own like the scalp and the
// beard: its guide strands on its zone (alone or with a beard), its named styles' shapes, lengthened and saved to the agent,
// never through the lips or into the mouth as the face moves, and drawn by distance like the beard (no strands far off).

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
const MO = HAIR_RULES.moustache, FM = GUIDE_EDIT.face.moustache, LIPS = HAIR_RULES.beard.lips;
const STYLES = ['plain', 'pencil', 'chevron', 'walrus', 'handlebar', 'horseshoe', 'fuManchu'];
const groomOf = (beard, moustache, stored = null) => resolveGroom('human', { hair: 'short', beard, moustache, hairColour: '#3b2a1a' }, stored);
const guidesOf = (G) => (faceGuideArrays(H, P, N, I, se, G, { jawLine, caps })?.guides ?? []);
const moGuides = (G) => guidesOf(G).filter((L) => L.face === 'moustache');
const cardsOf = (G) => beardCardArrays(H, P, N, I, se, G, { jawLine, caps });
const mean = (a, f) => a.reduce((s, x) => s + f(x), 0) / Math.max(1, a.length);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Whether a head-local point is inside the lips or the mouth behind them: under the lips' top at its x, behind a lip vertex near it (1.5 mm) by more than 0.5 mm. */
const insideLips = (q, L) => {
  const near = L.filter((u) => Math.abs(u[0] - q[0]) < 0.0015);
  if (!near.length || q[1] > Math.max(...near.map((u) => u[1]))) return false;
  return near.some((u) => Math.abs(u[1] - q[1]) < 0.0015 && q[2] < u[2] - 0.0005);
};

test('the styles: in the rules, offered as looks; the moustache alone on a clean face, a region of its own with a beard; none as before', () => {
  assert.deepEqual(Object.keys(MOUSTACHE_STYLES), STYLES);
  for (const id of STYLES) {
    const S = MO.styles[id];
    assert.ok(S.label && S.groom.len > 0 && S.groom.dens > 0, id);
    assert.equal(typeof moustacheShape(id).over, 'boolean');
  }
  assert.deepEqual(Object.keys(BEARD_STYLES).sort(), ['clean', 'full', 'moustache', 'short', 'stubble'], 'the beard\'s styles unchanged');
  // alone: the beard region is the moustache (its shells, its paint far off and its cards are the beard's machinery)
  const A = groomOf('clean', 'handlebar');
  assert.equal(A.regions.beard.zone, 'moustache:handlebar');
  assert.equal(A.regions.beard.len, MO.styles.handlebar.groom.len);
  assert.equal(A.regions.moustache, undefined);
  // with a beard: a region of its own, the beard as it was
  const B = groomOf('full', 'walrus');
  assert.equal(B.regions.beard.zone, undefined);
  assert.equal(B.regions.beard.len, BEARD_STYLES.full.len);
  assert.equal(B.regions.moustache.zone, 'moustache:walrus');
  // the old moustache beard and none: as before
  assert.equal(groomOf('moustache', undefined).regions.beard.zone, 'moustache');
  assert.deepEqual(groomOf('full', 'none').regions, groomOf('full', undefined).regions);
  assert.equal(groomKey('human', { hair: 'short', beard: 'full' }, null), groomKey('human', { hair: 'short', beard: 'full', moustache: 'none' }, null), 'no style: the key as before');
  assert.notEqual(groomKey('human', { hair: 'short', beard: 'full' }, null), groomKey('human', { hair: 'short', beard: 'full', moustache: 'walrus' }, null));
  assert.equal(moustacheStyleOf('moustache'), 'plain');
  assert.equal(moustacheStyleOf('moustache:fuManchu'), 'fuManchu');
  assert.equal(moustacheStyleOf(undefined), null);
  // a stored moustache region's fields (setAgentLooks groom.regions.moustache) on it
  const C = groomOf('full', 'walrus', { v: 1, regions: { moustache: { len: 0.05 } } });
  assert.equal(C.regions.moustache.len, 0.05);
  // the agent keeps a known style only
  const a = normalizeAgent({ kind: 'human', looks: { moustache: 'handlebar' } });
  assert.equal(a.looks.moustache, 'handlebar');
  assert.equal(normalizeAgent({ kind: 'human', looks: { moustache: 'bogus' } }).looks.moustache, undefined);
  // the old moustache beard and the plain style alone: the same cards
  const old = cardsOf(groomOf('moustache', undefined)), plain = cardsOf(groomOf('clean', 'plain'));
  assert.deepEqual(Array.from(plain.attrs.position[0]), Array.from(old.attrs.position[0]), 'plain is the old moustache');
});

test('its guides on its zone, with a beard and without (shaved: the moustache alone), and the beard leaving the zone to it', () => {
  for (const beard of ['clean', 'stubble', 'full'])
    for (const id of STYLES) {
      const G = groomOf(beard, id), all = guidesOf(G), mo = all.filter((L) => L.face === 'moustache');
      const zone = 'moustache:' + id;
      assert.ok(mo.length >= FM.min && mo.length <= FM.max, `${beard} ${id}: ${mo.length} guides`);
      for (const L of mo) {
        assert.ok(beardZone(L.r.h, zone) > 0.02, `${beard} ${id}: a root in its zone ${L.r.h.map((x) => x.toFixed(3))}`);
        assert.ok(ictBeardMask(L.r.h, HAIR_RULES.beard, jawLine, zone) > 0.02, 'where the face grows hair');
        assert.ok(lipDistance(L.r.h) > -1e-4, 'not on the lips');
        assert.equal(L.pts.length, GUIDE_EDIT.face.segs + 1);
        assert.equal(typeof L.grow, 'function');
      }
      if (beard === 'full') {
        const bd = all.filter((L) => L.face === 'beard');
        assert.ok(bd.length > 40, 'the beard\'s own guides');
        assert.ok(bd.every((L) => beardZone(L.r.h, zone) < 0.9), `${id}: no beard guide inside the moustache's zone`);
      } else if (beard === 'clean') assert.ok(all.every((L) => L.face !== 'beard'), 'shaved: no beard guides');
    }
  // the cards: the moustache's in its zone, a beard's leaving it
  const B = cardsOf(groomOf('full', 'handlebar'));
  assert.ok(B.mo && B.lips, 'the moustache\'s cards marked');
  assert.ok(B.mo.filter(Boolean).length > 50, 'its cards');
});

test('each style\'s shape: pencil short, chevron over the lip, walrus over the mouth, handlebar\'s waxed ends up and out, horseshoe down past the corners, Fu Manchu\'s tails', () => {
  const S = Object.fromEntries(STYLES.map((id) => [id, moGuides(groomOf('clean', id))]));
  const outer = (id, x = 0.024) => S[id].filter((L) => Math.abs(L.r.h[0]) > x), inner = (id) => S[id].filter((L) => Math.abs(L.r.h[0]) < 0.012);
  // pencil: a thin short line just over the lip
  assert.ok(S.pencil.every((L) => L.len <= 0.006), 'pencil: short');
  assert.ok(Math.max(...S.pencil.map((L) => L.r.h[1])) - Math.min(...S.pencil.map((L) => L.r.h[1])) < 0.016, 'pencil: a thin line');
  // chevron: thick, down over the upper lip
  assert.ok(mean(S.chevron, (L) => L.len) > 0.01, 'chevron: longer than a pencil');
  assert.ok(mean(inner('chevron'), (L) => L.pts.at(-1)[1]) < LIPS.y + LIPS.up, 'chevron: over the upper lip');
  // walrus: hanging over the mouth, past the lips' line
  assert.ok(mean(S.walrus, (L) => L.len) > 0.025, 'walrus: long');
  assert.ok(mean(inner('walrus'), (L) => L.pts.at(-1)[1]) < LIPS.y, 'walrus: over the mouth');
  // handlebar: its ends swept out and turned up, waxed (stiff: no hang, no swing)
  const hb = outer('handlebar');
  assert.ok(hb.length >= 4);
  assert.ok(mean(hb, (L) => L.pts.at(-1)[1] - L.r.h[1]) > 0.002, 'handlebar: its ends above their roots');
  assert.ok(mean(hb, (L) => Math.abs(L.pts.at(-1)[0]) - Math.abs(L.r.h[0])) > 0.008, 'handlebar: swept out');
  assert.ok(hb.filter((L) => L.pts.at(-1)[1] > L.pts.at(-2)[1]).length / hb.length > 0.6, 'handlebar: the tips turned up');
  assert.ok(mean(hb, (L) => L.len) > mean(inner('handlebar'), (L) => L.len) * 1.5, 'handlebar: longer at its ends');
  assert.ok(moustacheShape('handlebar').wax >= 0.5);
  const HB = cardsOf(groomOf('clean', 'handlebar'));
  assert.ok(!HB.userData.hangs, 'handlebar: waxed, nothing hangs');
  // horseshoe: down past the mouth's corners towards the jaw
  const hs = outer('horseshoe');
  assert.ok(Math.min(...hs.map((L) => L.r.h[1])) < LIPS.y - LIPS.down - 0.01, 'horseshoe: roots down past the corners');
  // Fu Manchu: long thin tails from the corners, the middle short; they hang (swing on the beard's locks)
  const fu = outer('fuManchu', 0.026);
  assert.ok(fu.length >= 2);
  assert.ok(Math.max(...fu.map((L) => L.len)) > 0.06, 'Fu Manchu: long tails');
  assert.ok(Math.min(...fu.map((L) => L.pts.at(-1)[1])) < -0.1, 'Fu Manchu: hanging past the chin');
  assert.ok(mean(inner('fuManchu'), (L) => L.len) < 0.015, 'Fu Manchu: the middle short');
  assert.ok(cardsOf(groomOf('clean', 'fuManchu')).userData.hangs, 'Fu Manchu: its tails hang');
  assert.ok(moustacheLenBy(moustacheShape('fuManchu'), 0.034) > 5);
});

test('lengthened in 🧵 Strands: tagged moustache, longer guides and cards, kept in the agent and read back the same', () => {
  const G0 = groomOf('clean', 'walrus'), A = moGuides(G0);
  let E = [];
  for (const L of A) E = withGuideEdit(E, L, (e) => ({ ...e, k: 2.5 }));
  assert.ok(E.length === A.length && E.every((e) => e.z === 'moustache' && e.k === 2.5));
  assert.ok(faceEdits(E, 'moustache').length === E.length && faceEdits(E, 'beard') === null, 'its own zone\'s edits');
  // the agent: saved, normalized, read back
  const a = normalizeAgent({ kind: 'human', name: 'Walrus', looks: { hair: 'short', beard: 'clean', moustache: 'walrus', groom: { v: 1, guides: E } } });
  const back = normalizeAgent(JSON.parse(JSON.stringify(a)));
  assert.equal(back.looks.moustache, 'walrus');
  assert.deepEqual(back.looks.groom.guides, a.looks.groom.guides);
  assert.ok(back.looks.groom.guides.every((e) => e.z === 'moustache'));
  const G1 = resolveGroom('human', back.looks, back.looks.groom);
  assert.ok(G1.faceEditKey.startsWith('|fe'), 'its cards made again for it');
  const A1 = moGuides(G1);
  let longer = 0;
  for (const L of A) {
    const L1 = A1.find((x) => dist(x.r.h, L.r.h) < 1e-9);
    assert.ok(L1, 'the same roots grown again');
    if (Math.abs(L1.len - L.len * 2.5) < 1e-6) longer++;
  }
  assert.equal(longer, A.length, 'each guide 2.5 × as long');
  const B0 = cardsOf(G0), B1 = cardsOf(G1);
  const cardLen = (B) => {
    const per = B.userData.perV, p = B.attrs.position[0];
    let s = 0;
    for (let c = 0; c < B.sgn.length; c++) s += dist([0, 1, 2].map((k) => p[c * per * 3 + k]), [0, 1, 2].map((k) => p[((c + 1) * per - 2) * 3 + k]));
    return s / B.sgn.length;
  };
  assert.ok(cardLen(B1) > cardLen(B0) * 1.5, `the cards longer (${cardLen(B0).toFixed(4)} → ${cardLen(B1).toFixed(4)})`);
  // the editor and the page: Show › Moustache, lengthened to so many cm
  const tab = readFileSync(new URL('../src/rig/strandEditTab.js', import.meta.url), 'utf8');
  assert.match(tab, /\['moustache', 'Moustache'\]/);
  assert.match(tab, /lengthenZone = \(zone, k, to = 0\)/);
  const html = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  assert.match(html, /lengthenZone\('moustache', 1, to\)/);
  assert.match(html, /qs\.get\('moustache'\)/);
  assert.match(html, /moustache: fig\.looks\?\.moustache \?\? undefined/, 'kept with his groom in the agent');
  const gp = readFileSync(new URL('../src/rig/groomPanel.js', import.meta.url), 'utf8');
  assert.match(gp, /\['moustache', 'Moustache', \['none', \.\.\.Object\.keys\(MOUSTACHE_STYLES\)\]/, 'the Groom tab\'s and the face test\'s choice');
});

test('never through the lips, the teeth or into the open mouth: at rest, speaking, eating, joy and surprise', () => {
  const lips = lipVertices(H, se);
  const T = lipFront(H, lips);
  // the guides at rest (head-local), past the guard's skip
  for (const id of STYLES) {
    const L0 = [...lips].map((i) => [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
    for (const L of moGuides(groomOf('clean', id))) {
      const ds = L.len / (L.pts.length - 1);
      L.pts.forEach((p, s) => {
        if (s * ds >= MO.guard.skip) assert.ok(!insideLips(p, L0), `${id}: guide point ${s} in the lips`);
      });
    }
  }
  // a point behind the lips' front is moved in front of it; one above them is not
  const q = [0, LIPS.y, 0.1];
  assert.ok(mouthGuard(q, T) && q[2] > 0.11, 'held in front of the lips');
  const above = [0, -0.03, 0.1];
  assert.ok(!mouthGuard(above, T), 'above the lips: left');
  // the cards as the face moves (the face's own shapes: speech's visemes, eating's open jaw, faceLife.json's joy and surprise)
  const poses = {
    rest: [], open: [['jawOpen', 1]], chew: [['jawOpen', 0.5], ['mouthLowerDown_L', 1], ['mouthLowerDown_R', 1]],
    oo: [['mouthFunnel', 1], ['mouthPucker', 1]], wide: [['jawOpen', 0.7], ['mouthStretch_L', 0.7], ['mouthStretch_R', 0.7]],
    joy: [['mouthSmile_L', 1], ['mouthSmile_R', 1], ['jawOpen', 0.3], ['mouthUpperUp_L', 0.5], ['mouthUpperUp_R', 0.5]],
    surprise: [['jawOpen', 0.8], ['mouthFunnel', 0.3]], rollLower: [['mouthRollLower', 1], ['mouthShrugLower', 1]],
  };
  for (const id of ['chevron', 'walrus', 'handlebar', 'horseshoe', 'fuManchu']) {
    const B = cardsOf(groomOf('full', id)), per = B.userData.perV;
    const pos = new Float32Array(B.attrs.position[0].length), nrm = new Float32Array(pos.length), side = new Float32Array(pos.length);
    for (const [name, ws] of Object.entries(poses)) {
      const H2 = Float32Array.from(H);
      for (const [nm, w] of ws) {
        const e = D.exprs[D.byName[nm]];
        assert.ok(e, nm);
        e.idx.forEach((v, j) => {
          for (let k = 0; k < 3; k++) H2[v * 3 + k] += w * e.d[j * 3 + k];
        });
      }
      const P2 = headToFigure(H2, n);
      beardFollow(B, P2, pos, nrm, side);
      const L2 = [...lips].map((i) => toHead(P2[i * 3], P2[i * 3 + 1], P2[i * 3 + 2]));
      let bad = 0, checked = 0;
      for (let c = 0; c < B.mo.length; c++) {
        if (!B.mo[c]) continue;
        for (let v = c * per + (B.mo[c] - 1) * 2; v < (c + 1) * per; v++) {
          checked++;
          if (insideLips(toHead(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]), L2)) bad++;
        }
      }
      assert.ok(checked > 100, `${id} ${name}: checked`);
      assert.equal(bad, 0, `${id} ${name}: ${bad} points in the lips or the mouth`);
    }
  }
});

test('detail by distance: close cards and strands, near cards, far the painted short look (no strands); the shaders untouched', () => {
  const B = cardsOf(groomOf('clean', 'walrus')), U = B.userData, BR = CARD_RULES.beard;
  const at = (tier) => {
    const lvl = cardLevel(QUALITY_PRESETS[tier].figureLadder.hairCards, 'strands');
    return [lvl, lvl ? U.byLevel[lvl] / U.perCard : 0];
  };
  const [lowest, nLowest] = at('lowest');
  assert.equal(lowest, 0, 'the far rung: the painted level');
  assert.equal(nLowest, 0, 'no cards, no strands there');
  for (const l of [1, 2]) assert.equal(U.counts[l].strands, 0, `level ${l}: cards only`);
  assert.ok(U.counts[4].strands > 0 && U.counts[3].strands > 0, 'close: strands over the cards');
  assert.ok(U.counts[4].cards >= U.counts[1].cards, 'more cards closer');
  assert.ok(BR.levels[2].strands === 0);
  // the painted short look far off: the moustache alone has its shells (the beard region is it)
  assert.equal(groomOf('clean', 'walrus').regions.beard.dens > 0, true);
  // no moustache code in the figure's shaders: the programs' budgets as they were (shaderCompile.json)
  for (const f of ['../src/operator/hairCardMaterial.js', '../src/render/tslLook.js', '../src/operator/shader.js'])
    assert.ok(!/moustache/i.test(readFileSync(new URL(f, import.meta.url), 'utf8')), f);
});
