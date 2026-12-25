import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { People, people, peopleTier, animEvery, LEVEL, PEOPLE_FAR, castOf, dressOf, dressFigure, farDressOf } from '../src/render/people.js';
import { LIVE, QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';
import { figureLook, FIG_FLAG } from '../src/render/crowdFigures.js';
import { FilmHold } from '../src/cinema/filmHold.js';

// One way of drawing people (PLAN3 ED, render/people.js): one level of detail for every owner's people
// (full sculpt, full figure on its low meshes, the crowd), one cap of full figures across the owners, one
// animation rate by distance, one source of what they wear (their own, their archetype's, the scene's casting).

const tierOf = (name) => {
  const keys = ['figFar', 'figFull', 'figDetail', 'animRates'];
  const was = Object.fromEntries(keys.map((k) => [k, LIVE[k]]));
  for (const k of keys) LIVE[k] = QUALITY_PRESETS[name][k];
  return () => Object.assign(LIVE, was);
};

test('the levels: full sculpt near, the full figure to the far reach, the crowd past it; hysteresis at each edge', () => {
  const back = tierOf('medium');
  try {
    const P = new People();
    const st = {};
    const who = {};
    const T = peopleTier();
    P.begin();
    assert.equal(P.ask('t', who, 2, { state: st }), LEVEL.DETAIL);
    P.begin();
    assert.equal(P.ask('t', who, T.detail * 1.05, { state: st }), LEVEL.DETAIL, 'just past the detail distance: kept (hysteresis)');
    P.begin();
    assert.equal(P.ask('t', who, T.detail * 1.2, { state: st }), LEVEL.FIGURE);
    P.begin();
    assert.equal(P.ask('t', who, T.detail * 0.95, { state: st }), LEVEL.FIGURE, 'coming back: not till well inside');
    P.begin();
    assert.equal(P.ask('t', who, (PEOPLE_FAR.in + PEOPLE_FAR.out) / 2, { state: st }), LEVEL.FIGURE, 'between in and out: as it was');
    P.begin();
    assert.equal(P.ask('t', who, PEOPLE_FAR.out + 1, { state: st }), LEVEL.CROWD);
    P.begin();
    assert.equal(P.ask('t', who, (PEOPLE_FAR.in + PEOPLE_FAR.out) / 2, { state: st }), LEVEL.CROWD, 'between: still the crowd');
    // no far form (a driver, a man in a boat): never the crowd
    P.begin();
    assert.equal(P.ask('t', {}, 500, { crowd: false }), LEVEL.FIGURE);
  } finally {
    back();
  }
});

test('one cap across the owners: a crew and a riot together hold the tier\'s full figures, the nearest win, the detail budget too', () => {
  for (const q of ['medium', 'lowest']) {
    const back = tierOf(q);
    try {
      const P = new People();
      const T = peopleTier();
      const crew = Array.from({ length: 30 }, (_, i) => ({ id: 'c' + i, d: 1 + i * 0.6 }));
      const riot = Array.from({ length: 30 }, (_, i) => ({ id: 'r' + i, d: 1.3 + i * 0.6 }));
      const drivers = [{ id: 'd0', d: 3 }, { id: 'd1', d: 8 }];
      const st = new Map();
      let lv = new Map();
      for (let f = 0; f < 4; f++) {
        P.begin();
        lv = new Map();
        for (const [o, L, crowd] of [['crew', crew, true], ['enemies', riot, true], ['cars', drivers, false]])
          for (const p of L) {
            if (!st.has(p)) st.set(p, {});
            lv.set(p, P.ask(o, p, p.d, { crowd, state: st.get(p) }));
          }
      }
      const all = [...crew, ...riot, ...drivers];
      const full = all.filter((p) => lv.get(p) < LEVEL.CROWD);
      const detail = all.filter((p) => lv.get(p) === LEVEL.DETAIL);
      assert.ok(full.length <= T.cap * 1.15 + 1, `${q}: ${full.length} full figures for a cap of ${T.cap}`);
      assert.ok(detail.length <= T.full + 1, `${q}: ${detail.length} at full detail for a budget of ${T.full}`);
      assert.ok(drivers.every((p) => lv.get(p) < LEVEL.CROWD), 'those with no far form stay full figures');
      // the nearest win: no crowd figure nearer than a full one with a far form
      const nearestCrowd = Math.min(...all.filter((p) => lv.get(p) === LEVEL.CROWD).map((p) => p.d));
      const farthestFull = Math.max(...[...crew, ...riot].filter((p) => lv.get(p) < LEVEL.CROWD).map((p) => p.d));
      assert.ok(farthestFull <= nearestCrowd * 1.1 + 1e-9, `${farthestFull} vs ${nearestCrowd}`);
      P.begin();
      const S = P.stats();
      assert.deepEqual(Object.keys(S.owners).sort(), ['cars', 'crew', 'enemies']);
      assert.equal(S.detail + S.figure + S.crowd, all.length);
    } finally {
      back();
    }
  }
  // a city's far crowd counted with the rest
  const P = new People();
  P.begin();
  P.count('city', LEVEL.CROWD, 120);
  P.begin();
  assert.equal(P.stats().owners.city[2], 120);
});

test('posed by distance at the tier\'s rates: every frame near, less often far, staggered', () => {
  for (const q of QUALITY_LEVELS) {
    const Q = QUALITY_PRESETS[q];
    const T = { detail: Q.figDetail, far: Q.figFar, rates: Q.animRates };
    assert.equal(animEvery(1, T), Q.animRates[0], q);
    assert.equal(animEvery(Q.figDetail + 0.1, T), Q.animRates[1]);
    assert.equal(animEvery(Q.figFar + 0.1, T), Q.animRates[2]);
    assert.equal(animEvery(Q.figFar * 3, T), Q.animRates[3]);
  }
  for (const d of [2, 12, 30, 80]) assert.ok(animEvery(d, { detail: QUALITY_PRESETS.ultra.figDetail, far: QUALITY_PRESETS.ultra.figFar, rates: QUALITY_PRESETS.ultra.animRates }) <= animEvery(d, { detail: QUALITY_PRESETS.medium.figDetail, far: QUALITY_PRESETS.medium.figFar, rates: QUALITY_PRESETS.medium.animRates }));
  // staggered: of eight people at the same far distance not all posed in the same frame
  const back = tierOf('medium');
  try {
    const st = Array.from({ length: 8 }, () => ({}));
    const due = st.map((s) => people.due(s, 60));
    assert.ok(!due.every(Boolean), 'not all at once');
  } finally {
    back();
  }
});

test('what they wear: their own, their archetype\'s, else the scene\'s casting, never a default soldier where the scene has none', () => {
  const home = { enemies: [], ambient: 18 };
  const winter = { enemies: [], ambient: -4 };
  const military = { enemies: [{ squad: 'a', p: [0, 0, 0] }] };
  const docks = { enemies: [], era: 1780 };
  assert.equal(castOf(military).military, true);
  assert.equal(castOf(home).military, false);
  assert.equal(castOf(winter).cold, true);
  assert.equal(castOf({ enemies: [], casting: { military: true } }).military, true, 'a scene may say');
  // his own
  const own = { id: 1, outfit: { id: 'civilian', cloth: [0.5, 0.2, 0.2] } };
  assert.equal(dressOf(own, home).source, 'own');
  // his archetype: a magician's robe and sculpt (clothes by patterns), not a soldier
  const mage = dressOf({ id: 2, archetype: 'magician' }, home);
  assert.equal(mage.source, 'archetype');
  assert.equal(mage.outfit.id, 'magician');
  assert.ok(mage.looks?.cloth, 'the sculpt\'s garments');
  // a soldier: a squad's man, armed, a military scene's
  assert.equal(dressOf({ id: 3, squad: 'a' }, home).source, 'soldier');
  assert.equal(dressOf({ id: 4 }, home).source, 'soldier', 'no loadout: armed as guards always were');
  assert.equal(dressOf({ id: 5, loadout: 'unarmed' }, military).source, 'soldier');
  // anyone else unarmed: dressed for the day (a coat on a cold one), or a seaman in a period scene
  const civ = dressOf({ id: 6, loadout: 'unarmed' }, home);
  assert.equal(civ.source, 'civilian');
  assert.ok(civ.looks.cloth && civ.kit.primary === 'none' && !civ.kit.helmet);
  const cold = dressOf({ id: 7, kit: { primary: 'none' } }, winter);
  assert.equal(cold.source, 'civilian');
  assert.ok(cold.looks.cloth !== civ.looks.cloth);
  const sea = dressOf({ id: 8, loadout: 'unarmed' }, docks);
  assert.equal(sea.source, 'seaman');
  assert.equal(sea.outfit.id, 'sailor');
  // cached, and fresh once his outfit changes
  const p = { id: 9, loadout: 'unarmed' };
  assert.equal(dressOf(p, home), dressOf(p, home));
  p.outfit = { id: 'police' };
  assert.equal(dressOf(p, home).source, 'own');
});

test('put on a figure: his looks and outfit, the soldier\'s kit off when he is no soldier; done once', () => {
  const calls = [];
  const fig = { parts: { helmet: { visible: true }, pack: { visible: true } }, setLooks: (l) => calls.push(['looks', !!l?.cloth]), setOutfit: (o) => calls.push(['outfit', o.id]), setArmour: (a) => calls.push(['armour', a]) };
  const who = { id: 10, loadout: 'unarmed' };
  const D = dressFigure(fig, who, { enemies: [], ambient: -3 });
  assert.equal(D.source, 'civilian');
  assert.deepEqual(calls, [['looks', true], ['outfit', 'civilian'], ['armour', false]]);
  assert.equal(fig.parts.helmet.visible, false);
  assert.equal(fig.parts.pack.visible, false);
  dressFigure(fig, who, { enemies: [], ambient: -3 });
  assert.equal(calls.length, 3, 'once');
});

test('far off as the crowd: a robe stays a robe (its hood, its skirts to the ground in its colour), a knight his plate', () => {
  const mage = figureLook(farDressOf({ id: 1, archetype: 'magician' }));
  assert.ok(mage.flags & FIG_FLAG.coat, 'the robe\'s skirts');
  assert.ok(mage.flags & FIG_FLAG.hood, 'the hood');
  // (coloured by his garments since FEAT-300, garmentLook, docs/engine/people/city-and-crowds.md: the cloak over his trunk,
  // the robe's colour to the ground, not the trousers' under it)
  const md = farDressOf({ id: 1, archetype: 'magician' }).looks.cloth.g;
  const col = (t) => figureLook({ looks: { cloth: { g: [{ t: 'shirt', col: md.find((g) => g.t === t).col }] } } }).cloth;
  assert.deepEqual(mage.legs, col('dress'), 'the robe to the ground: no trousers showing');
  assert.notDeepEqual(mage.legs, col('trousers'));
  assert.deepEqual(mage.cloth, col('cloak'), 'his cloak over his trunk');
  const knight = figureLook(farDressOf({ id: 2, archetype: 'knight' }));
  assert.deepEqual(knight.head, knight.legs, 'the helm and the greaves in plate');
  const civ = figureLook(farDressOf({ id: 3, loadout: 'unarmed' }, { enemies: [], ambient: 18 }));
  assert.ok(civ.cloth.every(Number.isFinite));
});

test('the film\'s start held while the figures still come (busy), up to busyMax; not past max when stalled', () => {
  let t = 0;
  const H = new FilmHold({ now: () => t });
  H.start('ready', { max: 40, busyMax: 150 });
  t = 60e3;
  assert.equal(H.update(false, true), true, 'past 40 s: still held while they come');
  t = 61e3;
  assert.equal(H.update(false, false), false, 'stalled: let go');
  assert.equal(H.log.at(-1).how, 'timeout');
  const H2 = new FilmHold({ now: () => t });
  H2.start('ready', { max: 40, busyMax: 150 });
  t += 10e3;
  H2.update(true, true);
  assert.equal(H2.update(true, true), false, 'in: let go at once');
});

test('every owner that draws people asks render/people.js', () => {
  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  for (const f of ['render/enemies.js', 'render/cars.js', 'render/boatCrew.js', 'render/frigateCrew.js', 'render/cityLife.js', 'render/submarine.js'])
    assert.match(src(f), /from '\.\/people\.js'/, f);
  // the enemies' far reach is the people's
  return import('../src/render/enemies.js').then(({ FIGURE_FAR }) => assert.equal(FIGURE_FAR, PEOPLE_FAR));
});
