// WP-CROWDHAIR (round 328, FEAT-419): the crowd's face and body hair by quality tier, small to save. The masks packed (version 2:
// lossless, the body's on a coarser grid), the presets shared by reference (a person keeps the preset's id, its amount and his own
// changes), old saves' full masks converted, the crowd's draw (sim/personLooks.js personOf, sim/crowdHair.js), the tiers
// (render/quality.js crowdHair) and the distances.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HairMask, HAIR_MASK, HAIR_PRESETS, presetStrokes, presetMask, packCell, coarsen, normalizeZones, zoneMask, zoneIsRef, hasZoneMask, zoneMaskKey, zoneFullMask, paintZone, setZone, RefMask, frameCell } from '../src/sim/hairMask.js';
import { normalizeGroom } from '../src/sim/groom.js';
import { CROWD_HAIR, crowdZones, crowdHairClass, crowdHairLooks, chartShown, cardsShown } from '../src/sim/crowdHair.js';
import { personOf, personLooks } from '../src/sim/personLooks.js';
import { bodyZonesKey } from '../src/operator/bodyHairMask.js';
import { TIER_SECTIONS, QUALITY_LEVELS, LIVE } from '../src/render/quality.js';

/** (FEAT-468) a small seeded random in [0, 1) (mulberry32) */
const rngOf = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A preset painted as the Rig painted it before (its frame's own cell, full), with extra strokes. */
const fullOf = (name, extra = []) => {
  const P = presetStrokes(name), fr = HAIR_MASK.bases[P.base].frame;
  const M = new HairMask(frameCell(fr), fr);
  for (const S of P.strokes) M.stroke(S, P.mirror);
  for (const S of extra) M.stroke(S, false);
  return M;
};
const sameCells = (A, B) => A.size === B.size && [...A.cells].every(([k, v]) => B.cells.get(k) === v);

test('packed: version 2 gives every cell back, smaller than version 1; version 1 still read; the body on a coarser grid', () => {
  for (const name of ['goatee', 'sideburns', 'chinstrap', 'chest', 'legs']) {
    const M = fullOf(name);
    const v1 = M.encodeV1(), v2 = M.encode();
    assert.ok(sameCells(HairMask.decode(v2, M.h, M.frame), M), `${name}: v2 round trip`);
    assert.ok(sameCells(HairMask.decode(v1, M.h, M.frame), M), `${name}: v1 still read`);
    assert.ok(v2.length <= v1.length, `${name}: ${v2.length} ≤ ${v1.length}`);
  }
  assert.equal(packCell('head'), HAIR_MASK.frames.head.cell, 'the head kept fine');
  assert.equal(packCell('bind'), HAIR_MASK.frames.bind.cell * HAIR_MASK.pack.coarse.bind);
  const legs = fullOf('legs'), C = coarsen(legs, 2);
  assert.ok(C.encode().length * 3 < legs.encodeV1().length, `both legs: ${C.encode().length} against ${legs.encodeV1().length}`);
  assert.ok(C.sample([0.115, 0.52, 0.045 + 0.06]) > 0.5 || C.sample([0.115 + 0.06, 0.52, 0.045]) > 0.5, 'the shell still there');
  // (mirrored stays mirrored)
  for (const p of [[0.12, 0.7, 0.08], [0.16, 0.4, 0.0], [0.1, 0.9, -0.06]]) assert.ok(Math.abs(C.sample(p) - C.sample([-p[0], p[1], p[2]])) < 1e-9);
});

test('by reference: the preset\'s mask made once and shared; × the amount; the same reference the same view', () => {
  const z = normalizeZones({ goatee: { base: 'beard', preset: 'goatee', amt: 0.81 } }).goatee;
  assert.deepEqual(z, { base: 'beard', preset: 'goatee', amt: 0.8 }, 'the amount on its step, nothing else saved');
  assert.ok(zoneIsRef(z) && hasZoneMask(z));
  assert.ok(JSON.stringify(z).length < 64);
  const R = zoneMask(z);
  assert.ok(R instanceof RefMask);
  assert.equal(R.base, presetMask('goatee'), 'the shared preset');
  assert.equal(zoneMask({ ...z }), R, 'two people with it: one view');
  const p = [0, -0.09, 0.104];
  assert.ok(Math.abs(R.sample(p) - presetMask('goatee').sample(p) * 0.8) < 1e-9);
  assert.equal(normalizeZones({ goatee: { base: 'beard', preset: 'goatee', amt: 0 } }), null, 'nothing at amount 0');
  // a built-in zone by a preset of that zone; not by one of another
  assert.ok(zoneIsRef(normalizeZones({ chest: { preset: 'chest', amt: 0.5 } }).chest));
  assert.equal(normalizeZones({ legs: { preset: 'chest', amt: 0.5 } }), null);
  assert.equal(zoneMaskKey(z), 'ref:goatee:0.8:');
  assert.ok(sameCells(zoneFullMask(z), R.full()));
});

test('old saves: a full mask made from a preset loads as the reference plus his changes, giving the same mask back', () => {
  const extra = [{ pts: [[0.02, -0.1, 0.085]], n: [0, -0.3, 1], r: 0.005, strength: 1, op: 'grow' }];
  const M = fullOf('goatee', extra);
  const z = normalizeZones({ goatee: { base: 'beard', preset: 'goatee', mask: M.encodeV1(), len: 0.02 } }).goatee;
  assert.ok(zoneIsRef(z), JSON.stringify(z).slice(0, 120));
  assert.equal(z.amt, 1);
  assert.ok(z.own && z.own.length < M.encodeV1().length / 4, `his changes: ${z.own.length} B`);
  assert.equal(z.len, 0.02, 'its properties kept');
  assert.ok(sameCells(zoneMask(z).full(), M), 'the same mask');
  // a body zone: packed to its coarser grid first
  const C = fullOf('chest');
  const zc = normalizeGroom({ v: 1, zones: { chest: { preset: 'chest', mask: C.encodeV1() } } }, 'human').zones.chest;
  assert.ok(zoneIsRef(zc) && !zc.own, 'the chest as it was painted: the reference alone');
  // no preset: kept whole (packed)
  const zf = normalizeZones({ tuft: { base: 'beard', mask: fullOf('soulPatch').encodeV1() } }).tuft;
  assert.ok(zf.mask && !zoneIsRef(zf));
});

test('painting a reference keeps it a reference with his changes; clearing drops it', () => {
  const g0 = { v: 1, zones: { goatee: { base: 'beard', preset: 'goatee', amt: 0.8 } } };
  const r = paintZone(g0, 'goatee', [{ pts: [[0.02, -0.06, 0.1]], r: 0.004, op: 'grow', strength: 1 }]);
  const z = r.groom.zones.goatee;
  assert.ok(zoneIsRef(z) && z.own && z.amt === 0.8, JSON.stringify(z).slice(0, 120));
  assert.ok(zoneMask(z).sample([0.02, -0.06, 0.1]) > zoneMask(g0.zones.goatee).sample([0.02, -0.06, 0.1]));
  const g1 = setZone(r.groom, 'goatee', { clear: true });
  assert.ok(!hasZoneMask(g1.zones.goatee));
  // the panel's way: a mask written over the reference wins, and is made a reference again
  const zp = normalizeZones({ goatee: { ...z, mask: zoneFullMask(z).encode() } }).goatee;
  assert.equal(zp.amt, 0.8);
  assert.ok(sameCells(zoneMask(zp).full(), zoneMask(z).full()));
});

test('the crowd: men drawn with presets by reference; a crowd of 200 keeps a few kB, not megabytes; their charts shared', () => {
  let persons = 0, saved = 0, full = 0, body = 0;
  const keys = new Set(), sizes = new Map();
  for (let i = 0; i < 200; i++) {
    const L = personLooks({ seed: 'crowd' + i });
    const Z = L.groom?.zones;
    if (!Z) continue;
    assert.equal(L.personGroom, true);
    persons++;
    for (const [n, z] of Object.entries(Z)) {
      assert.ok(HAIR_PRESETS[z.preset] && z.amt > 0 && z.amt <= 1, n);
      assert.ok(zoneIsRef(normalizeZones({ [n]: z })[n]), n);
      if (!sizes.has(z.preset)) sizes.set(z.preset, fullOf(z.preset).encodeV1().length);
      full += sizes.get(z.preset);
    }
    saved += JSON.stringify(Z).length;
    const k = bodyZonesKey(Z);
    if (k) (body++, keys.add(k));
  }
  assert.ok(persons > 30, `${persons} with face or body hair`);
  assert.ok(saved / persons < 200, `${(saved / persons).toFixed(0)} B a person`);
  assert.ok(full > saved * 50, `${full} B as full masks against ${saved} B`);
  assert.ok(keys.size < body, `${keys.size} charts for ${body} people`);
  // (FEAT-468, WP-PEOPLEREAL) the women light body hair, a share like the men's: no face zones, only the rules' body presets, light
  let women = 0;
  for (let i = 0; i < 400; i++) {
    const Z = crowdZones(rngOf(i * 7919 + 13), 'woman', 'clean', 0.4);
    if (!Z) continue;
    women++;
    for (const z of Object.values(Z)) {
      assert.ok(CROWD_HAIR.draw.woman.body.presets[z.preset], z.preset);
      assert.ok(z.amt <= 0.4, `light: ${z.amt}`);
    }
  }
  const wc = CROWD_HAIR.draw.woman.body.chance;
  assert.ok(women > 400 * wc * 0.7 && women < 400 * wc * 1.3, `${women} of 400 women`);
  // his own groom left alone
  assert.equal(personLooks({ seed: 'crowd1', groom: { v: 1, regions: { scalp: { len: 0.01 } } } }).personGroom, undefined);
  // the draw is its own stream: the rest of him as before
  const P = personOf('crowd7');
  assert.ok(P.looks.hair && P.looks.skin);
});

test('by tier: the shares, each tier a step; tint drops the crowd\'s zones; by distance', () => {
  for (const L of QUALITY_LEVELS) assert.deepEqual(TIER_SECTIONS.crowdHair[L], CROWD_HAIR.tiers[L], L);
  assert.ok(LIVE.crowdHair, 'in LIVE');
  const count = (T) => {
    const c = { cards: 0, painted: 0, tint: 0 };
    for (let i = 0; i < 400; i++) c[crowdHairClass('p' + i, T)]++;
    return c;
  };
  const C = Object.fromEntries(QUALITY_LEVELS.map((L) => [L, count(CROWD_HAIR.tiers[L])]));
  assert.equal(C.ultra.cards, 400);
  assert.equal(C.lowest.tint, 400);
  assert.equal(C.low.cards, 0);
  for (let i = 1; i < QUALITY_LEVELS.length; i++) {
    const a = C[QUALITY_LEVELS[i - 1]], b = C[QUALITY_LEVELS[i]];
    assert.ok(a.cards + a.painted > b.cards + b.painted || a.cards > b.cards, `${QUALITY_LEVELS[i - 1]} over ${QUALITY_LEVELS[i]}`);
  }
  assert.ok(Math.abs(C.high.cards / 400 - CROWD_HAIR.tiers.high.cards) < 0.08);
  // his looks cut to his class
  let L = null;
  for (let i = 0; i < 200 && !L; i++) {
    const x = personLooks({ seed: 'crowd' + i });
    if (x.groom?.zones) L = x;
  }
  const T0 = CROWD_HAIR.tiers.lowest, T1 = CROWD_HAIR.tiers.ultra;
  const tint = crowdHairLooks(L, T0);
  assert.equal(tint.crowdHair, 'tint');
  assert.ok(!tint.groom?.zones, 'nothing made for them');
  assert.ok(L.groom.zones, 'his person untouched');
  assert.equal(crowdHairLooks(L, T1).crowdHair, 'cards');
  const own = { seed: 'x', groom: { v: 1, zones: { goatee: { base: 'beard', preset: 'goatee', amt: 1 } } } };
  assert.equal(crowdHairLooks(own, T0), own, 'a groom of his own never cut');
  // by distance
  assert.ok(chartShown('painted', 5, CROWD_HAIR.tiers.medium) && !chartShown('painted', 30, CROWD_HAIR.tiers.medium));
  assert.ok(!chartShown('tint', 1, T1) && chartShown(null, 999, T0), 'anyone not of the crowd: always');
  assert.ok(cardsShown('cards', 2, CROWD_HAIR.tiers.high) && !cardsShown('cards', 10, CROWD_HAIR.tiers.high) && !cardsShown('painted', 1, T1));
});
