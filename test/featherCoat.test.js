// FEAT-334 (AAA roadmap A14; AAA-11, FQ's next step): a bird's feather coat by tract, its numbers in its library
// entry (featherTracts), each tract's feathers on their tract, the flight feathers on the wing's bones as it folds
// and spreads, and the occlusion between the layers: the lower ones darker where the higher cover them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FEATHER_TRACTS, TRACT_LAYER, normalizeTracts, tractsFor, wingFrames, featherCoat, featherOcclusion, coveredBy, occlusionTable, occlusionAt, tractShade } from '../src/sim/featherCoat.js';
import { loadSpeciesPresets, featherTractsOf } from '../src/sim/groomPresets.js';
import { featherLayout, featherCounts, tractOfCard, cardOcclusion, FEATHERLESS, FeatherRenderer, plumageOf, cardColours, TRACT_PLUMAGE } from '../src/render/feathers.js';
import { buildAnimal } from '../src/render/animals.js';
import { SPECIES, COATS } from '../src/files/creatures.js';
import * as THREE from 'three';

await loadSpeciesPresets();
const BIRDS = Object.keys(SPECIES).filter((k) => SPECIES[k].kind === 'bird' && !FEATHERLESS.has(k));
const dims = { L: 0.8, half: 0.95 };
const T0 = normalizeTracts(featherTractsOf('eagle'));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The distance from p to the segment a..b. */
function toSegment(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a);
  const t = Math.max(0, Math.min(1, dot(ap, ab) / dot(ab, ab)));
  const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
  return Math.hypot(...sub(p, q));
}

test('every bird\u2019s tracts in its entry: count, length, width, colour and bars per tract', () => {
  const dir = new URL('../public/library/objects/creatures/birds/', import.meta.url);
  let n = 0;
  for (const name of readdirSync(dir)) {
    const E = JSON.parse(readFileSync(new URL(`${name}/entry.json`, dir), 'utf8'));
    if (FEATHERLESS.has(E.species)) continue;
    const F = E.featherTracts;
    assert.ok(F, `${name}: featherTracts`);
    for (const t of FEATHER_TRACTS) {
      const x = F[t];
      assert.ok(Number.isInteger(x.count) && x.count > 0 && x.len > 0 && x.width > 0 && /^#[0-9a-f]{6}$/.test(x.colour) && Number.isInteger(x.bars), `${name} ${t}`);
    }
    assert.deepEqual(featherTractsOf(E.species), F, `${name}: read through the catalog`);
    n++;
    // (a coat of another species on this entry with its own tracts, WP-BIRDS3: the magpie on the crow's, the mallard on
    // the gull's; checked the same way, its byCoat colours too)
    for (const [coat, v] of Object.entries(E.coats ?? {})) {
      if (!v.species || v.species === E.species || !v.featherTracts) continue;
      const G = v.featherTracts;
      for (const t of FEATHER_TRACTS) {
        const x = G[t];
        assert.ok(Number.isInteger(x.count) && x.count > 0 && x.len > 0 && x.width > 0 && /^#[0-9a-f]{6}$/.test(x.colour) && Number.isInteger(x.bars), `${name} ${coat} ${t}`);
      }
      for (const [bc, C] of Object.entries(G.byCoat ?? {})) for (const [t, x] of Object.entries(C)) assert.ok(FEATHER_TRACTS.includes(t) && /^#[0-9a-f]{6}$/.test(x.colour), `${name} ${coat} byCoat ${bc} ${t}`);
      assert.deepEqual(featherTractsOf(v.species), G, `${name} ${coat}: ${v.species}'s, read through the catalog`);
      n++;
    }
  }
  assert.ok(n >= BIRDS.length - 1, `${n} birds`);
  for (const sp of BIRDS) assert.ok(featherTractsOf(sp), `${sp}: its tracts`);
  // the renderer's counts are the entry's
  for (const sp of BIRDS) {
    const raw = featherTractsOf(sp);
    if (!raw) continue;
    const T = normalizeTracts(raw);
    assert.deepEqual(featherCounts(sp, T), { p: T.primaries.count, s: T.secondaries.count, t: 3, r: T.tail.count }, sp);
  }
  // a coat's own colours over the species' (the songbird's great tit, chaffinch)
  const S = normalizeTracts(featherTractsOf('songbird'));
  assert.notEqual(tractsFor(S, 'greatTit').breast.colour, S.breast.colour);
  assert.equal(tractsFor(S, 'greatTit').breast.count, S.breast.count);
});

test('each tract\u2019s feathers lie on their tract, the counts its own', () => {
  for (const fold of [0, 0.5, 1]) {
    const F = featherCoat(T0, dims, { fold });
    const by = (t) => F.filter((f) => f.tract === t);
    assert.equal(by('primaries').length, T0.primaries.count * 2);
    assert.equal(by('secondaries').length, T0.secondaries.count * 2);
    assert.equal(by('coverts').length, T0.coverts.count * 2);
    assert.equal(by('tail').length, T0.tail.count);
    assert.equal(by('back').length, T0.back.count);
    assert.equal(by('breast').length, T0.breast.count);
    const lift = 0.004 * dims.L * 4; // (each lifted by its layer, at most this)
    for (const sgn of [1, -1]) {
      const W = wingFrames(fold, dims, sgn);
      for (const f of F.filter((f) => f.side === sgn)) {
        // the primaries along the hand, the secondaries along the arm; the coverts in rows over them, near the bone
        if (f.tract === 'primaries') assert.ok(toSegment(f.root, W.W, W.tip) <= lift + 1e-9, `primary off the hand at fold ${fold}`);
        if (f.tract === 'secondaries') assert.ok(toSegment(f.root, W.S, W.W) <= lift + 1e-9, 'secondary off the arm');
        if (f.tract === 'coverts') assert.ok(toSegment(f.root, f.bone === 'arm' ? W.S : W.W, f.bone === 'arm' ? W.W : W.tip) <= 0.04 * dims.L + lift, 'covert off its bone');
      }
    }
    // the back over the top of the body, the breast under; the tail at the rump
    for (const f of by('back')) assert.ok(f.root[1] > 0, 'back on top');
    for (const f of by('breast')) assert.ok(f.root[1] < 0.01 * dims.L, 'breast below');
    for (const f of by('tail')) assert.ok(f.root[2] < -0.2 * dims.L && f.dir[2] < -0.5, 'tail at the rump, back');
    // each a vane of its tract's size, every number finite
    for (const f of F) assert.ok(f.len > 0 && f.wid > 0 && [...f.root, ...f.dir, ...f.up, ...f.colour].every(Number.isFinite), f.tract);
  }
});

test('the flight feathers follow the wing\u2019s bones as it folds and spreads', () => {
  const spread = featherCoat(T0, dims, { fold: 0 }), folded = featherCoat(T0, dims, { fold: 1 });
  const P = (F) => F.filter((f) => f.tract === 'primaries' && f.side === 1);
  // spread: the hand out to the side, the outer primaries reaching out, the tip far from the body
  const Ws = wingFrames(0, dims, 1), Wf = wingFrames(1, dims, 1);
  assert.ok(Ws.tip[0] > 0.9 * dims.half, 'spread: the tip out');
  assert.ok(Wf.tip[0] < 0.4 * dims.half && Wf.tip[2] < -0.3 * dims.half, 'folded: the tip back along the body');
  assert.ok(P(spread).at(-1).dir[0] > 0.5, 'spread: the outer primary out along the hand');
  assert.ok(P(spread)[0].dir[2] < -0.9, 'spread: the inner primary back across the wing');
  // folded: every primary and secondary laid back along the body
  for (const f of folded.filter((f) => (f.tract === 'primaries' || f.tract === 'secondaries') && f.side === 1)) assert.ok(f.dir[2] < -0.85, `${f.tract} folded back: ${f.dir}`);
  // between: the roots move with the hand (not the same place), still on it
  const half = featherCoat(T0, dims, { fold: 0.5 });
  const Wh = wingFrames(0.5, dims, 1);
  for (const f of P(half)) assert.ok(toSegment(f.root, Wh.W, Wh.tip) < 0.02 * dims.L);
  assert.ok(Math.hypot(...sub(P(half)[5].root, P(spread)[5].root)) > 0.05 * dims.half, 'a primary moves with the hand');
  // mirrored on the other wing
  const L1 = spread.filter((f) => f.tract === 'primaries' && f.side === -1);
  assert.ok(Math.abs(L1[3].root[0] + P(spread)[3].root[0]) < 1e-9 && Math.abs(L1[3].dir[0] + P(spread)[3].dir[0]) < 1e-9);
});

test('the occlusion darkens the lower layers', () => {
  // a point under a vane: covered; above it or beyond its tip: not
  const g = { root: [0, 0, 0], dir: [0, 0, -1], up: [0, 1, 0], len: 1, wid: 0.4 };
  assert.equal(coveredBy([0, -0.1, -0.5], g, 0.6), true);
  assert.equal(coveredBy([0, 0.1, -0.5], g, 0.6), false);
  assert.equal(coveredBy([0, -0.1, -1.2], g, 0.6), false);
  assert.equal(coveredBy([0.3, -0.1, -0.5], g, 0.6), false);
  for (const fold of [0, 1]) {
    const F = featherCoat(T0, dims, { fold });
    const occ = featherOcclusion(F);
    assert.equal(occ.length, F.length);
    for (const o of occ) assert.ok(o >= 0 && o <= 0.6 + 1e-6);
    // the top of the coat (the back's front row, its highest layer) is never covered
    const top = Math.max(...F.map((f) => f.layer));
    F.forEach((f, i) => f.layer === top && assert.equal(occ[i], 0));
    const S = tractShade(F, occ);
    // the lower layers darker: the flight feathers under the coverts, the tail under the back's rear rows
    assert.ok(S.secondaries > S.coverts, `fold ${fold}: secondaries ${S.secondaries} over coverts ${S.coverts}`);
    assert.ok(S.tail > 0.05, `fold ${fold}: the tail under the rump ${S.tail}`);
    // the back's rear rows darker than its front rows (each row under the one in front)
    const back = F.map((f, i) => [f, occ[i]]).filter(([f]) => f.tract === 'back');
    const rows = Math.max(...back.map(([f]) => f.row));
    const mean = (r) => back.filter(([f]) => f.row === r).reduce((a, [, o]) => a + o, 0) / back.filter(([f]) => f.row === r).length;
    assert.ok(mean(rows) > mean(0), `back: rear ${mean(rows)} front ${mean(0)}`);
    // the table the renderer reads: a covert's darkening its own
    const tab = occlusionTable(F, occ);
    const i = F.findIndex((f) => f.tract === 'secondaries' && f.side === 1);
    assert.equal(occlusionAt(tab, F[i]), occ[i]);
  }
  // folded, the flight feathers lie under the coat more than spread
  const Sf = tractShade(featherCoat(T0, dims, { fold: 1 }), featherOcclusion(featherCoat(T0, dims, { fold: 1 })));
  const Ss = tractShade(featherCoat(T0, dims, { fold: 0 }), featherOcclusion(featherCoat(T0, dims, { fold: 0 })));
  assert.ok(Sf.primaries > Ss.primaries, 'folded primaries darker');
  // the layers: bottom to top as the rules have them
  assert.ok(TRACT_LAYER.primaries < TRACT_LAYER.secondaries && TRACT_LAYER.secondaries < TRACT_LAYER.coverts && TRACT_LAYER.coverts < TRACT_LAYER.back);
});

test('the renderer: its cards by tract, sized and coloured by the entry, darkened by the occlusion, by the fold', () => {
  for (const sp of BIRDS) {
    const F = buildAnimal(sp, undefined, 1);
    const raw = featherTractsOf(sp);
    assert.ok(raw, sp);
    const T = tractsFor(normalizeTracts(raw), F.coat);
    const cards = featherLayout(sp, F.B, F.L, F.half, 1, true, T);
    // the tract's cards to its entry's mean length (× its length)
    // (a penguin's flippers carry no flight feathers: test/seabirds.test.js)
    for (const t of F.B.flipper ? ['tail', 'back'] : ['primaries', 'secondaries', 'tail', 'back']) {
      const list = cards.filter((c) => c.tract === t && !c.under && !c.small);
      const ml = list.reduce((a, c) => a + c.len, 0) / list.length;
      assert.ok(Math.abs(ml - T[t].len * F.L) < 1e-6, `${sp} ${t}`);
    }
    const occ = cardOcclusion(cards, T, F.L, F.half);
    assert.equal(occ.folded.length, cards.length);
    const mean = (k, w) => {
      const ix = cards.map((c, i) => i).filter((i) => tractOfCard(cards[i]) === k);
      return ix.reduce((a, i) => a + occ[w][i], 0) / ix.length;
    };
    if (!F.B.flipper) assert.ok(mean('secondaries', 'folded') > mean('coverts', 'folded'), `${sp}: secondaries under the coverts`);
    // the down under all; the head's none
    cards.forEach((c, i) => c.region === 'head' && assert.equal(occ.folded[i], 0));
    // the entry's colour as the card's: the default coat's own (the entry written from it)
    const pl = plumageOf(sp, F.coat, COATS[F.coat]);
    const c = cards.find((x) => x.tract === (F.B.flipper ? 'back' : 'primaries'));
    assert.ok(cardColours(pl, c).top.every(Number.isFinite));
    assert.ok(TRACT_PLUMAGE.primaries in pl.feathers);
  }
  // drawn: each card's darkening by its bird's fold, in its attribute (aMore.z)
  const R = new FeatherRenderer(new THREE.Group());
  R.setTier('high');
  const F = buildAnimal('crow', 'crow', 1, { seed: 0.4 });
  F.root.updateMatrixWorld(true);
  const figs = new Map([[{ p: [0, 0, 2], species: 'crow' }, F]]);
  R.update({ ambient: 15 }, figs, new THREE.Vector3(0, 0.3, 0), 0.016, 0);
  const n = R.mesh.count;
  assert.ok(n > 0, 'cards drawn');
  const MO = R.mesh.geometry.attributes.aMore.array;
  let dark = 0;
  // (packed with the root's cover, WP-FEATHERS2: the darkening the fraction)
  for (let i = 0; i < n; i++) dark += MO[i * 4 + 2] % 1 > 0.01 ? 1 : 0;
  assert.ok(dark > n * 0.1 && dark < n, `${dark} of ${n} darkened`);
});
