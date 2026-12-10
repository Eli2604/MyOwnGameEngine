// Feathers on the birds (PLAN3 FK): render/feathers.js, its ladder by distance and tier, the
// feathers' state (wind, force, wet, cold), plumage by species, sex and season, the cards that
// spread and fold with the wing, poultry, the pool's budget and culling.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildAnimal, mergeCreature, poseAnimal, AnimalRenderer } from '../src/render/animals.js';
import { SPECIES, COATS } from '../src/models/animal.js';
import animalModel from '../src/models/animal.js';
import { FEATHER_DRAW, FEATHER_FX, FEATHERLESS, featherRung, pickCardBirds, featherState, featherStep, plumageOf, maleOf, featherLayout, featherCounts, cardColours, FeatherRenderer } from '../src/render/feathers.js';
import { TIER_SECTIONS, QUALITY_LEVELS } from '../src/render/quality.js';

const BIRDS = Object.keys(SPECIES).filter((k) => SPECIES[k].kind === 'bird' && !FEATHERLESS.has(k));

test('the ladder: one table across the tiers, nearer rungs shrinking down them, none on the lowest', () => {
  const T = TIER_SECTIONS.feathers;
  assert.deepEqual(Object.keys(T).sort(), [...QUALITY_LEVELS].sort());
  for (let i = 1; i < QUALITY_LEVELS.length; i++) {
    const a = T[QUALITY_LEVELS[i - 1]], b = T[QUALITY_LEVELS[i]];
    assert.ok(b.cards <= a.cards && b.birds <= a.birds && b.shade <= a.shade && b.contour <= a.contour, QUALITY_LEVELS[i]);
  }
  assert.equal(T.lowest.birds, 0);
  assert.equal(FEATHER_DRAW.high, T.high);
  // the rung by distance × √ length: a songbird's cards nearer than an eagle's
  const H = T.high;
  assert.equal(featherRung(2, 0.14, H), 0);
  assert.equal(featherRung(12, 0.14, H), 1);
  assert.equal(featherRung(12, 0.85, H), 0);
  assert.equal(featherRung(500, 0.85, H), 2);
  assert.equal(featherRung(1, 0.5, T.lowest), 2);
});

test('the budget: the nearest birds within reach get the cards, at most the tier’s', () => {
  const T = { cards: 20, birds: 3, shade: 60, contour: 1 };
  const e = [9, 2, 30, 5, 1, 4].map((d, i) => ({ d, L: 1, i }));
  const p = pickCardBirds(e, T);
  assert.deepEqual(p.map((x) => x.d), [1, 2, 4]);
  assert.equal(pickCardBirds(e, { ...T, birds: 0 }).length, 0);
});

test('the feathers’ state: ruffled by the wind and by force, wet in the rain, fluffed in the cold, folded and spread', () => {
  const st = featherState();
  const step = (o, n = 60) => {
    for (let i = 0; i < n; i++) featherStep(st, { dt: 1 / 30, T: 15, wind: 0, air: false, folded: true, ...o });
  };
  step({});
  assert.ok(st.ruffle < 0.05 && st.fluff < 0.05 && st.wet < 0.01);
  // the wind lifts them on the ground, the airflow lays them flat in flight
  step({ wind: 10 });
  const windy = st.ruffle;
  assert.ok(windy > 0.4, `wind ${windy}`);
  step({ wind: 10, air: true, folded: false });
  assert.ok(st.ruffle < windy * 0.5, 'sleeked in flight');
  assert.ok(st.fold < 0.05, 'spread');
  // a landing kicks them up, dying away
  featherStep(st, { dt: 1 / 30, T: 15, wind: 0, air: false, folded: true });
  step({}, 4);
  assert.ok(st.ruffle > 0.3, `landing ${st.ruffle}`);
  step({}, 120);
  assert.ok(st.ruffle < 0.05);
  // a hit
  featherStep(st, { dt: 1 / 30, T: 15, hurtT: 10, now: 10 });
  step({}, 4);
  assert.ok(st.ruffle > 0.35, `hit ${st.ruffle}`);
  step({}, 120);
  // a gust: the wind rising fast
  featherStep(st, { dt: 1 / 30, wind: 0, T: 15 });
  featherStep(st, { dt: 1 / 30, wind: 3, T: 15 });
  assert.ok(st.kick > 0.2, 'gust');
  step({}, 120);
  // preening
  step({ preen: true }, 30);
  assert.ok(st.ruffle >= FEATHER_FX.preen * 0.9);
  step({}, 120);
  // wet in the rain (the shared weather on it), drying
  step({ wet: 0.9 }, 240);
  assert.ok(st.wet > 0.85);
  step({ wet: 0 }, 200);
  assert.ok(st.wet < 0.05);
  // the cold fluffs it up; the frost more; alarmed it sleeks them; asleep fuller
  step({ T: 20 }, 600);
  const warm = st.fluff;
  step({ T: -5 }, 900);
  assert.ok(st.fluff > 0.6 && warm < 0.1, `cold ${st.fluff} warm ${warm}`);
  step({ T: -5, alarm: true }, 60);
  assert.ok(st.fluff < 0.4, 'sleeked');
  step({ T: 8, asleep: true }, 900);
  const asleep = st.fluff;
  step({ T: 8 }, 900);
  assert.ok(asleep > st.fluff + 0.2);
});

test('plumage by species, sex and the winter', () => {
  const ch = (m) => plumageOf('songbird', 'chaffinch', COATS.chaffinch, { male: m });
  const cock = ch(true), hen = ch(false);
  // a cock chaffinch's breast is pinkish, the hen's dull buff; both carry the white wing bar
  assert.ok(cock.feathers.breast[0] > cock.feathers.breast[2] * 2 && hen.feathers.breast[0] < 0.5);
  assert.notDeepEqual(cock.base, hen.base);
  assert.ok(cock.feathers.covertTip && hen.feathers.covertTip);
  // a starling's winter dress spotted, its summer not
  assert.equal(plumageOf('starling', 'starling', COATS.starling, { winter: 0 }).feathers.spots, 0);
  assert.ok(plumageOf('starling', 'starling', COATS.starling, { winter: 1 }).feathers.spots > 0.9);
  // a swallow's streamers shorter on the female; a cock's sickles
  assert.ok(plumageOf('swallow', 'swallow', COATS.swallow, { male: true }).feathers.streamers > plumageOf('swallow', 'swallow', COATS.swallow, { male: false }).feathers.streamers);
  assert.ok(plumageOf('chicken', 'rooster', COATS.rooster, { male: true }).feathers.streamers > 1);
  // the raptors' underwings barred, a crow glossy
  assert.ok(plumageOf('buzzard', 'buzzard', COATS.buzzard).feathers.bars > 0);
  assert.ok(plumageOf('owl', 'tawnyOwl', COATS.tawnyOwl).feathers.bars > 0);
  assert.ok(plumageOf('crow', 'crow', COATS.crow).feathers.gloss > 0.5);
  // the sex: its own, else steady by its seed, both sexes in a flock
  assert.equal(maleOf({ male: true }), true);
  assert.equal(maleOf({ seed: 0.3 }), maleOf({ seed: 0.3 }));
  const sexes = new Set(Array.from({ length: 20 }, (_, i) => maleOf({ seed: i / 20 + 0.013 })));
  assert.equal(sexes.size, 2);
});

test('the layout: primaries, secondaries, tertials, coverts, the tail, the contour feathers and down; the contour by the tier', () => {
  for (const sp of BIRDS) {
    const F = buildAnimal(sp, undefined, 1);
    const cards = featherLayout(sp, F.B, F.L, F.half, 1);
    const n = featherCounts(sp);
    const count = (k) => cards.filter((c) => c.kind === k).length;
    assert.equal(count(0), n.p * 2, sp);
    assert.equal(count(1), n.s * 2, sp);
    assert.equal(count(2), n.t * 2, sp);
    assert.equal(count(4), n.r, sp);
    assert.ok(count(5) > 40 && count(6) > 4, sp);
    assert.ok(cards.length <= 260, `${sp}: ${cards.length}`);
    for (const c of cards) assert.ok(c.len > 0 && c.wid > 0 && Number.isFinite(c.x + c.y + c.z), sp);
    // the primaries fan out to the tip: the outer one turned farther out than the inner
    const P = cards.filter((c) => c.kind === 0 && c.sgn > 0);
    assert.ok(Math.abs(P.at(-1).yaw) > Math.abs(P[0].yaw) + 0.5, sp);
    assert.ok(featherLayout(sp, F.B, F.L, F.half, 0.3).length < cards.length);
    // every card coloured
    const pl = plumageOf(sp, F.coat, COATS[F.coat]);
    for (const c of cards) {
      const K = cardColours(pl, c);
      assert.ok(K.top.every(Number.isFinite) && K.under.every(Number.isFinite) && K.tip.every(Number.isFinite), sp);
    }
  }
});

/** A world of birds near the eye; the renderer with its tier. */
function scene(tier, species = 'buzzard', n = 3, o = {}) {
  const parent = new THREE.Group();
  const R = new AnimalRenderer(parent);
  R.setTier(tier);
  const animals = Array.from({ length: n }, (_, i) => ({ species, coat: o.coat, p: [i * 0.8, 0, 2], yaw: 0, anim: 'stand', speed: 0, size: 1, seed: 0.1 * i, air: !!o.air, wx: o.wx }));
  const world = { animals, time: 0, ambient: o.T ?? 15 };
  const sim = { world, weather: { windSpeed: o.wind ?? 0, windDir: 0, ambient: o.T ?? 15 } };
  return { R, world, sim, eye: new THREE.Vector3(0, 0.5, 0), parent };
}

test('the cards drawn: on the nearest birds by the budget, one draw, culled by its sphere; none on the lowest', () => {
  for (const tier of ['ultra', 'high', 'medium', 'low', 'lowest']) {
    const { R, world, sim, eye } = scene(tier, 'buzzard', 30);
    for (let f = 0; f < 3; f++) R.update(world, f / 30, 1 / 30, eye, sim);
    const T = FEATHER_DRAW[tier];
    const st = R.featherStats;
    assert.ok(st.birds <= T.birds, tier);
    if (T.birds > 0) assert.ok(st.birds > 0 && st.cards > 100 * st.birds, `${tier}: ${st.birds} ${st.cards}`);
    else assert.equal(st.birds, 0);
    const mesh = R.feathers.mesh;
    assert.equal(mesh.visible, st.birds > 0);
    assert.equal(mesh.userData.cull, 'dynamic', 'culled by its sphere (render/culling.js cullDynamic)');
    assert.ok(mesh.frustumCulled !== false || !mesh.visible);
  }
});

test('the wing’s panel gives up its flight feathers to the cards close up, shows its state mid, as it was far', () => {
  const { R, world, sim, eye } = scene('high', 'crow', 1, { wx: { wet: 0.8 } });
  for (let f = 0; f < 60; f++) R.update(world, f / 30, 1 / 30, eye, sim);
  const F = R.figs.get(world.animals[0]);
  const U = F.featherMats[0].userData.U.uFx.value;
  assert.equal(U.x, 1, 'cards');
  assert.ok(U.y > 0.5, 'wet');
  // farther off: shaded, no cards
  world.animals[0].p = [0, 0, 30];
  R.update(world, 3, 1 / 30, eye, sim);
  assert.equal(U.x, 0);
  assert.ok(U.y > 0.5);
  world.animals[0].p = [0, 0, 120];
  R.update(world, 3.1, 1 / 30, eye, sim);
  assert.equal(U.x + U.y + U.z + U.w, 0);
});

test('the flight feathers spread with the wing in flight and stack along the back when it sits', () => {
  const { R, world, sim, eye } = scene('ultra', 'buzzard', 1);
  const a = world.animals[0];
  const tipSpan = () => {
    const F = R.figs.get(a);
    const c = F.featherCards.cards.filter((x) => x.kind === 0);
    const m = new THREE.Matrix4();
    let maxX = 0;
    for (const k of c) {
      R.feathers.cardMatrix(F, k, F.feather, m);
      const tip = new THREE.Vector3(0, 0, -1).applyMatrix4(m);
      maxX = Math.max(maxX, Math.abs(tip.x - a.p[0]));
    }
    return maxX;
  };
  for (let f = 0; f < 30; f++) R.update(world, f / 30, 1 / 30, eye, sim);
  const sitting = tipSpan();
  Object.assign(a, { air: true, anim: 'glide' });
  for (let f = 0; f < 30; f++) R.update(world, 1 + f / 30, 1 / 30, eye, sim);
  const spread = tipSpan();
  assert.ok(spread > sitting * 2 && spread > 0.45, `spread ${spread} sitting ${sitting}`);
  assert.ok(spread < SPECIES.buzzard.span * 0.75, `within its span: ${spread}`);
});

test('poultry: hens and a cock, grounded; his comb and sickles', () => {
  const S = SPECIES.chicken;
  assert.equal(S.kind, 'bird');
  assert.ok(S.grounded);
  const out = animalModel.build({ species: 'chicken', count: 6, seed: 3 });
  assert.equal(out.animals[0].male, true);
  assert.equal(out.animals[0].coat, 'rooster');
  assert.ok(out.animals.slice(1).every((a) => a.coat === 'hen' && !a.male));
  const cock = buildAnimal('chicken', 'rooster', 1, out.animals[0]);
  assert.ok(cock.B.fork > 1, 'his sickles');
  mergeCreature(cock);
  poseAnimal(cock, { species: 'chicken', anim: 'move', speed: 3, p: [0, 0, 0] }, 1, 0.016);
  assert.equal(cock.wings[0].mats[0].userData.U.uFold.value, 0, 'running: the wings flapping');
});
