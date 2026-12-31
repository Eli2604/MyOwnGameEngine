// WP-BIRDS3 (AAA-11's Left): a magpie and a mallard as bird kinds (their bodies on the crow's and the gull's figures,
// their plumage and sheen: the magpie's blue-green wings and green tail, the drake's green head, the speculum, the duck
// mottled brown), afloat on the pond; chickens fluttering up onto a perch and down again; feathers shed by a hit; a
// moult's gaps; preening through a feather by the beak. Numbers: src/files/rules/birds.json, coats.json feathers.moult
// and feathers.shed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { SPECIES, COATS } from '../src/files/creatures.js';
const ANIMAL = (await import('../src/models/fileModel.js')).fileModel('animal');
import BIRDS from '../src/files/rules/birds.json' with { type: 'json' };
import { plumageOf, cardColours, featherLayout, moultCards, preenCard, featherCap, MAX_CARDS, FEATHER_DRAW } from '../src/render/feathers.js';
import { moultProgress, moultLength, moultWindow, shedBurst, shedCount, stepShed, FEATHER_MOULT, FEATHER_SHED } from '../src/sim/featherMoult.js';
import { perchSpot, downSpot, flutterLeap, flutterAt, preenStroke, floatY, PERCH_HOP, BIRD_PREEN, BIRD_SWIM } from '../src/sim/birdLife.js';
import { RHYTHMS } from '../src/sim/animalLife.js';

installFakeDom();
const KIND = { primary: 0, secondary: 1, tertial: 2, covert: 3, tail: 4, contour: 5, down: 6 };

test('the magpie and the mallard are bird kinds from birds.json, on the crow\'s and the gull\'s figures', () => {
  for (const [sp, fig] of [['magpie', 'crow'], ['mallard', 'gull']]) {
    const S = SPECIES[sp];
    assert.equal(S, BIRDS.species[sp], `${sp}: its numbers the file's`);
    assert.equal(S.kind, 'bird');
    assert.equal(S.figure, fig);
    assert.ok(SPECIES[fig]?.kind === 'bird', `${sp}: its figure a bird's`);
    for (const c of [...S.coats, ...(S.maleCoat ? [S.maleCoat] : [])]) assert.ok(COATS[c]?.beak && COATS[c]?.legs, `${sp}: ${c} a coat`);
    assert.ok(RHYTHMS[sp], `${sp}: its day (sim/animalLife.js)`);
  }
  assert.ok(SPECIES.mallard.swims, 'the mallard swims');
  // (a flock of pairs: every other mallard a drake, in the drake's coat)
  const { animals } = ANIMAL.build({ species: 'mallard', count: 6, seed: 4 });
  assert.equal(animals.filter((a) => a.male).length, 3, 'half of them drakes');
  for (const a of animals) assert.equal(a.coat, a.male ? 'mallard' : 'mallardHen');
  // (the moult set on the object)
  assert.equal(ANIMAL.build({ species: 'magpie', count: 1, moult: 'mid' }).animals[0].moultSet, 0.5);
  assert.equal(ANIMAL.build({ species: 'magpie', count: 1, moult: 'none' }).animals[0].moultSet, -1);
  assert.equal(ANIMAL.build({ species: 'magpie', count: 1 }).animals[0].moultSet, undefined, 'auto: by the season');
});

test('their coats are coats of the crow\'s and the gull\'s library entries (named by their species)', () => {
  const entry = (n) => JSON.parse(readFileSync(new URL(`../public/library/objects/creatures/birds/${n}/entry.json`, import.meta.url), 'utf8'));
  const crow = entry('crow'), gull = entry('gull');
  assert.equal(crow.coats.magpie.species, 'magpie');
  assert.deepEqual(Object.keys(gull.coats).filter((k) => gull.coats[k].species === 'mallard'), ['mallardHen', 'mallard'], 'the duck first: the coat a mallard wears by default');
  assert.equal(crow.coats.magpie.groom.regions.muzzle.root, '#c7c7c2', 'its pale part its white belly');
});

test('the magpie\'s plumage: black and white, its wings\' blue sheen and its tail\'s green, white scapulars', () => {
  const pl = plumageOf('magpie', 'magpie', COATS.magpie, { male: true });
  const P = pl.feathers;
  assert.ok(P.wingIri > 0.5 && P.tailIri > 0.5, 'the film on its wings and tail');
  const prim = cardColours(pl, { kind: KIND.primary, k: 0.5 });
  assert.ok(prim.iri > 0.3 && Math.abs(prim.hue - P.wingHue) < 1e-9, `a primary blue-sheened (${prim.iri})`);
  const tail = cardColours(pl, { kind: KIND.tail, k: 0.5, outer: 0 });
  assert.ok(tail.iri >= 0.99 && Math.abs(tail.hue - P.tailHue) < 1e-9 && P.tailHue < P.wingHue, 'the tail greener than the wing');
  const scap = cardColours(pl, { kind: KIND.covert, small: 1, k: 0.5 });
  assert.ok(scap.top[0] > 0.5 && scap.iri < 0.3, 'the scapulars white, no film on them');
  const belly = cardColours(pl, { kind: KIND.contour, region: 'body', up: -0.8, front: -0.2 });
  const back = cardColours(pl, { kind: KIND.contour, region: 'body', up: 0.8, front: 0 });
  assert.ok(belly.top[0] > 0.5 && back.top[0] < 0.05, 'a white belly, a black back');
  // (its tail long and graduated: the middle feathers longest)
  const B = { arm: 0.42, hand: 0.4, tipK: 0.55, tail: 0.6, tailW: 0.12, beak: 0.11, beakR: 0.026, hook: 0, legs: 0.17, head: 0.064, stand: -0.3, fold: [-0.6, 1.2, 0.4], fork: -0.35 };
  const tails = featherLayout('magpie', B, 0.45, 0.28, 1, true).filter((c) => c.kind === KIND.tail);
  const mid = tails.find((c) => c.outer < 0.2), outer = tails.find((c) => c.outer > 0.95);
  assert.ok(mid.len > outer.len * 1.3 && mid.len > 0.25, `graduated (${mid.len.toFixed(3)} > ${outer.len.toFixed(3)})`);
});

test('the mallard\'s: the drake\'s green head, the blue-purple speculum; the duck mottled brown with the same speculum', () => {
  const drake = plumageOf('mallard', 'mallard', COATS.mallard, { male: true });
  const head = cardColours(drake, { kind: KIND.contour, region: 'head', up: 0.6, front: 0.2 });
  assert.ok(head.iri >= 0.99 && Math.abs(head.hue - 0.36) < 1e-9 && head.top[1] > head.top[0], 'the green head\'s film');
  const neck = cardColours(drake, { kind: KIND.contour, region: 'neck', up: 0.2, front: 0.8 });
  assert.ok(neck.iri >= 0.99, 'and its neck');
  const spec = cardColours(drake, { kind: KIND.secondary, k: 0.5 });
  assert.ok(spec.iri > 0.9 && spec.top[2] > spec.top[0] && spec.tip[0] > 0.7, 'the speculum: blue, sheened, white-tipped');
  const breast = cardColours(drake, { kind: KIND.contour, region: 'body', up: -0.3, front: 0.6 });
  assert.ok(breast.top[0] > breast.top[2] * 3, 'a chestnut breast');
  const hen = plumageOf('mallard', 'mallardHen', COATS.mallardHen, { male: false });
  const hh = cardColours(hen, { kind: KIND.contour, region: 'head', up: 0.6, front: 0.2 });
  assert.ok(hh.iri < 0.2, 'the duck\'s head brown, no film');
  assert.ok(cardColours(hen, { kind: KIND.secondary, k: 0.5 }).iri > 0.8, 'her speculum');
  assert.ok(hen.feathers.fringe > 0.5, 'her feathers fringed buff');
});

test('the other birds\' colours as they were (the new keys only where a plumage sets them)', () => {
  for (const [sp, coat] of [['crow', 'crow'], ['starling', 'starling'], ['chicken', 'rooster'], ['pigeon', 'pigeon']]) {
    const pl = plumageOf(sp, coat, COATS[coat], { male: true });
    for (const k of ['wingIri', 'specIri', 'headIri', 'tailHue', 'smallC', 'spec']) assert.equal(pl.feathers[k], undefined, `${sp}: no ${k}`);
  }
  const rooster = plumageOf('chicken', 'rooster', COATS.rooster, { male: true });
  assert.equal(cardColours(rooster, { kind: KIND.tail, k: 0.5, outer: 0.5 }).hue, rooster.feathers.iriHue, 'a cock\'s sickles their hue as before');
});

test('their bodies: the figure scaled to their own length, their beaks and legs in their own colours, the magpie\'s long tail', async () => {
  const { buildAnimal, poseAnimal, partsFigureOf, birdFigureId } = await import('../src/render/animals.js');
  assert.equal(partsFigureOf('magpie'), birdFigureId('crow'));
  assert.equal(partsFigureOf('mallard'), birdFigureId('gull'));
  const colours = (F) => {
    const s = new Set();
    F.root.traverse((o) => o.isMesh && o.material?.color && !o.material.userData?.feather && s.add(o.material.color.getHexString()));
    return s;
  };
  const M = buildAnimal('magpie', 'magpie', 1, { seed: 0.3 });
  assert.ok(Math.abs(M.L - SPECIES.magpie.length) < 1e-6, `the magpie ${M.L} m long`);
  assert.equal(M.B.tail, BIRDS.species.magpie.build.tail);
  assert.ok(M.tailK > 1.5, 'its tail\'s mesh drawn longer than the crow\'s');
  poseAnimal(M, { species: 'magpie', anim: 'stand', speed: 0, p: [0, 0, 0], seed: 0.3 }, 1, 0.05);
  assert.ok(Math.abs(M.tail.scale.z - M.tailK) < 1e-9, 'held so as it is posed');
  const D = buildAnimal('mallard', 'mallard', 1, { male: true, seed: 0.3 });
  assert.ok(Math.abs(D.L - SPECIES.mallard.length) < 1e-6);
  const c = colours(D);
  assert.ok(!c.has('f6e57c') && !c.has('c02818'), 'not the gull\'s bill nor its red spot');
  assert.ok(!c.has('edcbc4'), 'not the gull\'s pink legs');
});

test('afloat: a mallard\'s feet under the surface by its draft, its pose low in the water and its legs tucked', async () => {
  assert.ok(Math.abs(floatY(1.4, 1, 0, 0) - (1.4 - BIRD_SWIM.draft)) < BIRD_SWIM.bob + 1e-9);
  assert.ok(floatY(1.4, 1.2, 0, 0) < floatY(1.4, 1, 0, 0), 'a bigger one deeper');
  const { buildAnimal, poseAnimal } = await import('../src/render/animals.js');
  const F = buildAnimal('mallard', 'mallardHen', 1, { seed: 0.3 });
  poseAnimal(F, { species: 'mallard', anim: 'stand', speed: 0, p: [0, 0, 0], seed: 0.3 }, 1, 0.05);
  const standY = F.body.position.y;
  poseAnimal(F, { species: 'mallard', anim: 'stand', speed: 0, p: [0, 0, 0], seed: 0.3, swimming: true }, 1.05, 0.05);
  assert.ok(F.body.position.y < standY * 0.5, 'low in the water');
  assert.ok(F.legs.every((l) => l.hip.rotation.x > 0.6), 'its legs tucked under it');
});

test('a mallard set on the rescue team\'s pond floats on it', { timeout: 180000 }, async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { diskScene } = await import('../src/files/sceneKeys.js');
  const { waterSurfaceAt } = await import('../src/sim/stirrers.js');
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('rescueTeam'))), noFire: true });
  const ducks = () => sim.world.animals.filter((a) => a.species === 'mallard');
  assert.equal(ducks().length, 4);
  for (let k = 0; k < 2 / sim.dt; k++) sim.step(sim.dt);
  const on = ducks().filter((a) => a.swimming && !a.air);
  assert.ok(on.length >= 2, `on the water (${on.length} of 4)`);
  for (const a of on) {
    const s = waterSurfaceAt(sim.world, a.p[0], a.p[2], a.p[1] + 1.5);
    assert.ok(s != null && Math.abs(a.p[1] - (s - BIRD_SWIM.draft * (a.size ?? 1))) < 0.03, `its feet ${(s - a.p[1]).toFixed(3)} m under the surface`);
  }
});

test('the moult: in its window, the flight feathers in sequence, a duck\'s all at once, the body patchy', () => {
  const [a, b] = moultWindow('magpie');
  assert.ok(moultProgress(Math.round((a + b) / 2), 'magpie', 0.5) > 0.3 && moultProgress(Math.round((a + b) / 2), 'magpie', 0.5) < 0.7);
  assert.equal(moultProgress(30, 'magpie', 0.5), -1, 'not in the winter');
  assert.notEqual(moultProgress(a + 2, 'magpie', 0), moultProgress(a + 2, 'magpie', 1), 'each bird a little apart');
  assert.deepEqual(moultWindow('nonesuch'), FEATHER_MOULT.window.default);
  // the primaries from the wrist out: early on the inner ones gone or growing, the outer whole; late the reverse
  const P = (k) => ({ tract: 'primaries', k });
  assert.ok(moultLength(P(0), 0.05) < 1 && moultLength(P(1), 0.05) === 1, 'early: the inner one out, the outer whole');
  assert.ok(moultLength(P(0), 0.95) === 1 && moultLength(P(1), 0.95) < 1, 'late: the inner one grown, the outer growing');
  assert.equal(moultLength(P(0.5), -1), 1, 'out of the moult: whole');
  // (a gap: dropped, then a pin feather growing in)
  const t0 = 0.5 * (1 - FEATHER_MOULT.gap - FEATHER_MOULT.grow);
  assert.equal(moultLength(P(0.5), t0 + FEATHER_MOULT.gap * 0.5), 0, 'dropped');
  const g = moultLength(P(0.5), t0 + FEATHER_MOULT.gap + FEATHER_MOULT.grow * 0.5);
  assert.ok(g > FEATHER_MOULT.pin && g < 1, `growing in (${g})`);
  // a mallard's flight feathers all at once (flightless a while)
  const drop = [0, 0.3, 0.6, 1].map((k) => moultLength(P(k), 0.15, 0, 'mallard'));
  assert.ok(drop.every((v) => v === 0), 'all its primaries out together');
  // the body's: a share of them out at any time in the moult
  let out = 0, n = 0;
  for (let i = 0; i < 400; i++) n++, moultLength({ tract: 'back', x: i * 0.013, y: (i % 7) * 0.01, z: (i % 11) * 0.02, k: (i % 5) / 4 }, 0.5, 0.3) < 1 && out++;
  assert.ok(out > n * 0.03 && out < n * 0.3, `patchy: ${out} of ${n}`);
  // on a bird's cards: some gone, the down kept
  const B = { arm: 0.42, hand: 0.4, tipK: 0.55, tail: 0.36, tailW: 0.16, beak: 0.11, beakR: 0.026, hook: 0, legs: 0.17, head: 0.064, stand: -0.3, fold: [-0.6, 1.2, 0.4] };
  const cards = moultCards(featherLayout('crow', B, 0.47, 0.44, 1, true), 0.4, 0.3, 'crow');
  assert.ok(cards.some((c) => c.gone && c.kind === KIND.primary), 'a gap in the primaries');
  assert.ok(!cards.some((c) => c.gone && c.kind === KIND.down), 'the down kept');
});

test('feathers shed by a hit: thrown out, falling slowly and rocking, drifting with the wind, lying, then gone', () => {
  assert.equal(shedCount(0.5, false), Math.round(FEATHER_SHED.count + FEATHER_SHED.perKg * 0.5));
  assert.ok(shedCount(4, true) <= FEATHER_SHED.max && shedCount(1, true) > shedCount(1, false));
  const burst = shedBurst(8, [10, 2, 10], 0.7, { ground: 1 });
  assert.equal(burst.length, 8);
  assert.ok(burst.some((f) => f.contour) && burst.every((f) => f.v[1] > 0), 'body feathers among them, thrown up');
  const f = burst[0];
  let vmax = 0, rocked = false, t = 0;
  while (f.down < 0 && t < 30) {
    stepShed(f, 0.05, [1, 0]);
    t += 0.05;
    if (t > 1.5) vmax = Math.max(vmax, -f.v[1]);
    if (Math.abs(f.rock) > 0.5) rocked = true;
  }
  assert.ok(f.down >= 0 && Math.abs(f.p[1] - 1) < 1e-9, 'down on the ground');
  assert.ok(t > 1.2, `a slow fall (${t.toFixed(1)} s from 1 m up)`);
  assert.ok(vmax <= FEATHER_SHED.fall * 1.05, 'at its terminal speed at most');
  assert.ok(rocked, 'rocking as it fell');
  assert.ok(f.p[0] > 10.3, 'carried downwind');
  // lying a while, then fading and gone
  let alive = true, steps = 0;
  while (alive && steps < 10000) (alive = stepShed(f, 0.1, [1, 0])), steps++;
  assert.ok(!alive && steps * 0.1 >= FEATHER_SHED.life, 'gone after it has lain its while');
  // (the pool holds them after the birds' cards)
  for (const L of Object.keys(FEATHER_DRAW)) assert.ok(featherCap(FEATHER_DRAW[L]).cards >= Math.max(1, FEATHER_DRAW[L].birds ?? 0) * MAX_CARDS + FEATHER_SHED.cap, L);
});

test('chickens flutter up onto a perch within reach and down again', () => {
  // a fence's rail 1 m high along x = 2 (from z −5 to 5), the ground 0 elsewhere
  const topAt = (x, z, from) => {
    const rail = Math.abs(x - 2) < 0.15 && Math.abs(z) < 5 ? 1 : 0;
    return rail <= from ? rail : 0;
  };
  const up = perchSpot(topAt, [0, 0, 0], 0.4);
  assert.ok(up && Math.abs(up[1] - 1) < 1e-9 && Math.abs(up[0] - 2) < 0.15, `up on the rail (${up})`);
  assert.equal(perchSpot(() => 2.5, [0, 0, 0], 0.4), null, 'too high: none');
  assert.equal(perchSpot(() => 0.1, [0, 0, 0], 0.4), null, 'nothing raised: none');
  const down = downSpot(topAt, up, 0.4, PERCH_HOP, [-1, 0]);
  assert.ok(down && down[1] === 0 && down[0] < up[0], 'down to the ground, away from the fright');
  const L = flutterLeap([0, 0, 0], up, PERCH_HOP, 'roost');
  assert.equal(L.kind, 'flutter');
  assert.equal(L.perch, 'roost');
  let top = -1, anims = new Set(), at;
  for (let i = 0; i <= 20; i++) {
    L.t = (L.T * i) / 20;
    at = flutterAt(L);
    top = Math.max(top, at.p[1]);
    anims.add(at.anim);
  }
  assert.ok(top > up[1], 'over the rail on its arc');
  assert.ok(anims.has('takeoff') && anims.has('land'), 'beating, then flaring to land');
  assert.ok(at.done && Math.abs(at.p[1] - up[1]) < 1e-9, 'on it');
});

test('a chicken in the aviary flutters up onto the crate and stays there, perched', { timeout: 180000 }, async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { diskScene } = await import('../src/files/sceneKeys.js');
  const { groundAt } = await import('../src/sim/animals.js');
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('aviary'))), noFire: true });
  for (let k = 0; k < 0.5 / sim.dt; k++) sim.step(sim.dt);
  const hen = sim.world.animals.find((a) => a.species === 'chicken' && !a.male);
  const top = groundAt(sim.world, 33, 14.5);
  const g = groundAt(sim.world, hen.p[0], hen.p[2], hen.p[1] + 0.3);
  assert.ok(top - g > 0.2, `the crate stands over the ground (${(top - g).toFixed(2)} m)`);
  hen.asleep = false;
  hen.leap = flutterLeap(hen.p, [33, top, 14.5], PERCH_HOP, 'roost');
  // (its time read before: the leap is cleared once it has landed)
  const T = hen.leap.T;
  let air = false;
  for (let t = 0; t < T + 0.3; t += sim.dt) {
    sim.step(sim.dt);
    if (hen.air && (hen.anim === 'takeoff' || hen.anim === 'land')) air = true;
  }
  assert.ok(air, 'in the air on its wings as it went');
  assert.equal(hen.perch, 'roost');
  assert.ok(Math.abs(hen.p[1] - top) < 0.05, `on the crate (${hen.p[1].toFixed(2)} vs ${top.toFixed(2)})`);
});

test('preening: the beak drawn through one feather root to tip, the next feather each stroke, the side changing', () => {
  const P = BIRD_PREEN;
  const at = (t) => preenStroke(t, 0.3);
  const a = at(0.01);
  assert.ok(a.side === 1 || a.side === -1);
  // (within a stroke its k grows root to tip, the neck turned further round and the head lower)
  const s0 = at(0), n0 = s0.n;
  let t0 = 0;
  while (at(t0).n === n0 || !at(t0).on) t0 += 0.01;
  const early = at(t0 + 0.05), late = at(t0 + P.stroke * 0.8);
  assert.ok(late.k > early.k && late.yaw > early.yaw, 'root to tip');
  const sides = new Set(), which = new Set();
  for (let t = 0; t < 60; t += 0.2) sides.add(at(t).side), which.add(at(t).which.toFixed(3));
  assert.equal(sides.size, 2, 'both wings in turn');
  assert.ok(which.size > 5, 'feather after feather');
  // (the card it is on: a tertial or a secondary of that wing)
  const B = { arm: 0.42, hand: 0.4, tipK: 0.55, tail: 0.36, tailW: 0.16, beak: 0.11, beakR: 0.026, hook: 0, legs: 0.17, head: 0.064, stand: -0.3, fold: [-0.6, 1.2, 0.4] };
  const lay = { cards: featherLayout('crow', B, 0.47, 0.44, 1, true) };
  for (const side of [1, -1]) {
    const i = preenCard(lay, { side, which: 0.4 });
    const c = lay.cards[i];
    assert.ok((c.kind === KIND.secondary || c.kind === KIND.tertial) && Math.sign(c.sgn) === side, `side ${side}`);
  }
});
