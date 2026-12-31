// WP-FEATHERMUD (round 305, FEAT-197): a bird's feathers shed mud, wet and stains faster than a dog's fur (the user,
// 2026-12-30), by rules per covering (src/files/rules/coverings.json; sim/coatShed.js), in a creature's one value
// (sim/bodyWeather.js stepCreatureWeather) and its coat's map close up (sim/coatTrace.js feedCoat → map.shed,
// sim/traceMap.js stepOnce); a waterfowl (the mallard: a bird that swims) sheds its water fastest; fur as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coveringOf, shedOf, COVERINGS } from '../src/sim/coatShed.js';
import { createCreatureWeather, stepCreatureWeather, BW, dryRate } from '../src/sim/bodyWeather.js';
import { coatMap, startCoat, feedCoat } from '../src/sim/coatTrace.js';
import { SPECIES } from '../src/files/creatures.js';

/** Points over a sphere (r) at y0, their normals (as test/coatTrace.test.js). */
function sphere(n = 3000, r = 0.4, y0 = 1) {
  const pts = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, s = Math.sqrt(1 - y * y), a = i * 2.39996;
    const d = [Math.cos(a) * s, y, Math.sin(a) * s];
    pts.set([d[0] * r, y0 + d[1] * r, d[2] * r], i * 3);
    nrm.set(d, i * 3);
  }
  return { pts, nrm };
}

// a dry, mild, still day: no rain, no wind, no ground to pick anything up from
const ENV = { T: 18, RH: 0.6, sun: 0, rain: 0, snow: 0, wind: [0, 0], open: 1, water: 0 };

/** A creature's one value, muddied and wet, stepped for secs at 4 Hz. */
function oneValue(covering, secs, o = {}) {
  const st = createCreatureWeather(0);
  if (covering) st.covering = covering;
  st.mud = o.mud ?? 0.6;
  st.wet = o.wet ?? 0.6;
  for (let t = 0; t < secs; t += 0.25) stepCreatureWeather(st, o.env ?? ENV, { speed: 0, height: 0.4, swim: !!o.swim }, 0.25);
  return st;
}

test('the coverings: a bird feathers, a swimmer waterfowl, a dog and a beast fur; numbers in the rules', () => {
  assert.equal(coveringOf(SPECIES.crow, 'crow'), 'feathers');
  assert.equal(coveringOf(SPECIES.chicken, 'chicken'), 'feathers');
  assert.equal(coveringOf(SPECIES.mallard, 'mallard'), 'waterfowl', 'the mallard swims: waterfowl');
  assert.equal(coveringOf(SPECIES.bat, 'bat'), 'fur', 'a bat (kind bird in the species) is furred');
  assert.equal(coveringOf(null, undefined), 'fur', 'a dog (no species): fur');
  assert.equal(coveringOf(SPECIES.horse ?? { kind: 'beast' }, 'horse'), 'fur');
  for (const k of ['fur', 'feathers', 'waterfowl']) for (const f of ['dry', 'soak', 'flake', 'preen', 'stain']) assert.equal(typeof COVERINGS[k][f], 'number', `${k}.${f}`);
  assert.deepEqual(shedOf('nonsense'), COVERINGS.fur);
});

test('a bird and a dog equally muddied: after the same time the bird\'s mud is lower (its one value)', () => {
  const dog = oneValue(null, 1800, { wet: 0 });
  const bird = oneValue('feathers', 1800, { wet: 0 });
  assert.ok(bird.mud < dog.mud * 0.8, `bird ${bird.mud.toFixed(3)} < dog ${dog.mud.toFixed(3)}`);
  // fur's rate unchanged from before: its mud flaking at BW.flake × 0.2 a second, nothing else on a dry day
  assert.ok(Math.abs(dog.mud - (0.6 - BW.flake * 0.2 * 1800)) < 1e-9, `dog ${dog.mud}`);
});

test('wet sheds faster on feathers than fur, fastest on a waterfowl (its one value)', () => {
  const secs = 120;
  const dog = oneValue(null, secs, { mud: 0 });
  const bird = oneValue('feathers', secs, { mud: 0 });
  const duck = oneValue('waterfowl', secs, { mud: 0 });
  assert.ok(bird.wet < dog.wet && duck.wet < bird.wet, `dog ${dog.wet.toFixed(3)} > bird ${bird.wet.toFixed(3)} > duck ${duck.wet.toFixed(3)}`);
  // fur's drying unchanged: dryRate × 0.8 a second
  assert.ok(Math.abs(dog.wet - Math.max(0, 0.6 - dryRate(ENV) * 0.8 * secs)) < 1e-9, `dog ${dog.wet}`);
  // a duck afloat is not soaked through (its preen oil); a dog swimming is
  const dSwim = oneValue(null, 5, { mud: 0, wet: 0, swim: true });
  const wSwim = oneValue('waterfowl', 5, { mud: 0, wet: 0, swim: true });
  assert.equal(dSwim.wet, 1);
  assert.ok(wSwim.wet < 0.6, `duck afloat ${wSwim.wet}`);
});

/** A coat's map muddied, wet and stained alike, fed by st (its covering) and stepped for secs. */
function coat(covering, secs, o = {}) {
  const { pts, nrm } = sphere(3000, 0.4, 0.6);
  const map = coatMap(32, pts, nrm, 11);
  const st = createCreatureWeather(0);
  if (covering) st.covering = covering;
  startCoat(map, { wet: o.wet ?? 0, mud: o.mud ?? 0, snow: 0 });
  if (o.stain) map.throwFluid({ fluid: 'wine', amount: 0.8, spread: 0.3, from: [1.5, 0.65, 0], at: [0, 0.6, 0] });
  st.mud = map.fedMud;
  for (let t = 0; t < secs; t += 0.1) {
    feedCoat(map, ENV, st, 0.1);
    // (as before WP-FEATHERMUD: no covering's shedding on the map)
    if (o.unshed) map.shed = null;
    map.step(0.1);
  }
  return map.summary();
}

test('the coat\'s map: a bird\'s mud, wet and stain go faster than a dog\'s; a duck\'s wet fastest', () => {
  const mud = (c) => coat(c, 900, { mud: 0.8 }).mud;
  const dogM = mud(null), birdM = mud('feathers');
  assert.ok(dogM > 0.01 && birdM < dogM * 0.8, `mud: bird ${birdM.toFixed(4)} < dog ${dogM.toFixed(4)}`);
  const wet = (c) => coat(c, 120, { wet: 0.8 }).wet;
  const dogW = wet(null), birdW = wet('feathers'), duckW = wet('waterfowl');
  assert.ok(dogW > 0.01 && birdW < dogW && duckW < birdW, `wet: dog ${dogW.toFixed(4)} > bird ${birdW.toFixed(4)} > duck ${duckW.toFixed(4)}`);
  const stain = (c) => coat(c, 900, { stain: true }).stain[3];
  const dogS = stain(null), birdS = stain('feathers');
  assert.ok(dogS > 0.002 && birdS < dogS * 0.9, `stain: bird ${birdS.toFixed(4)} < dog ${dogS.toFixed(4)}`);
});

test('fur\'s map unchanged: a dog\'s coat steps exactly as a map with no shedding (before WP-FEATHERMUD)', () => {
  const o = { mud: 0.8, wet: 0.5, stain: true };
  const fur = coat('fur', 300, o), dog = coat(null, 300, o), before = coat('fur', 300, { ...o, unshed: true });
  assert.deepEqual(fur, before);
  assert.deepEqual(dog, before);
});
