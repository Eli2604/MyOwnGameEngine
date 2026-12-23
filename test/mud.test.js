import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PuddleField } from '../src/sim/rainPuddles.js';
import { stepMud, mudAt, mudSlow, stepIn } from '../src/sim/mud.js';
import { groundKind, GROUND } from '../src/audio/footsteps.js';
import { stepNoise } from '../src/ai/perception.js';

// a field: soil on the left half, turf on the right
function field() {
  const sim = createSimulation({ world: { size: [20, 4, 10], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'terrain', params: { width: 20, depth: 10, base: 0.5, surface: 'soil', areas: [{ name: 'Turf', shape: 'rectangle', x: 5, z: 0, width: 10, depth: 10, height: 0, slope: 0, surface: 'grass' }] }, x: 10, z: 5 }] });
  const w = sim.world;
  w.puddles = new PuddleField(w, 0);
  return { sim, w, fake: { world: w, weather: { rain: 0 } } };
}
const soak = (w) => w.puddles.store.fill(0); // (the rain has soaked the top: no room left)

test('soaked soil turns to mud over minutes, turf more slowly; it dries over hours after', () => {
  const { w, fake } = field();
  soak(w);
  fake.weather.rain = 6;
  for (let t = 0; t < 300; t++) stepMud(fake, 1);
  const soil5 = mudAt(w, 4, 5), grass5 = mudAt(w, 16, 5);
  assert.ok(soil5 > 0.4 && soil5 < 0.7, `soil after 5 min (${soil5.toFixed(2)})`);
  assert.ok(grass5 < soil5 * 0.6, `turf holds (${grass5.toFixed(2)})`);
  for (let t = 0; t < 900; t++) stepMud(fake, 1);
  assert.ok(mudAt(w, 4, 5) > 0.95, 'deep mud');
  // the rain stops, the ground drains (room again): it dries over hours
  fake.weather.rain = 0;
  w.puddles.store.fill(0.004);
  w.puddles.depth.fill(0);
  for (let t = 0; t < 3600; t += 10) stepMud(fake, 10);
  const after1h = mudAt(w, 4, 5);
  assert.ok(after1h < 0.8 && after1h > 0.5, `an hour on (${after1h.toFixed(2)})`);
  for (let t = 0; t < 3 * 3600; t += 10) stepMud(fake, 10);
  assert.equal(mudAt(w, 4, 5), 0, 'dry again');
});

test('in mud: slower, the step a squelch louder than on firm soil', () => {
  assert.ok(Math.abs(mudSlow(1) - 0.55) < 1e-9 && mudSlow(0) === 1);
  assert.equal(groundKind('mud'), 'mud');
  assert.ok(GROUND.mud.after, 'the suck of the boot');
  assert.ok(stepNoise({ speed: 1.4, surface: 'mud' }).dB > stepNoise({ speed: 1.4, surface: 'soil' }).dB);
});

test('the mud on a man: boots first, trousers in deep mud, all of him crawling; footprints; washed off wading', () => {
  const { w, fake } = field();
  soak(w);
  fake.weather.rain = 6;
  for (let t = 0; t < 1200; t++) stepMud(fake, 1);
  w.time = 0;
  const b = {};
  for (let x = 1; x < 9; x += 0.05) {
    b.mud = stepIn(w, b, [x, 0.5, 5], Math.PI / 2, 0.05, 0.05);
    w.time += 0.05;
  }
  assert.ok(b.mud.boots > 0.6, `boots (${b.mud.boots.toFixed(2)})`);
  assert.ok(b.mud.legs > 0.05 && b.mud.legs < b.mud.boots, `trousers (${b.mud.legs.toFixed(2)})`);
  assert.equal(b.mud.body, 0, 'not crawling: clean above');
  // a squelch a stride apart; the prints are the ground marks' (the walker's footfall), no list of its own (FEAT-218)
  assert.ok(b.mud.steps >= 9 && b.mud.steps <= 12, `steps a stride apart (${b.mud.steps})`);
  assert.equal(w.footprints, undefined, 'no second list of prints');
  const c = {};
  for (let x = 1; x < 4; x += 0.05) c.mud = stepIn(w, { ...c, crawl: true }, [x, 0.5, 5], Math.PI / 2, 0.05, 0.05);
  assert.ok(c.mud.body > 0.3, 'crawling: all of him');
  // into the water: washed off
  for (let t = 0; t < 10; t += 0.1) b.mud = stepIn(w, { mud: b.mud, wading: 0.4 }, [30, 0, 30], 0, 0.1, 0.1);
  assert.ok(b.mud.boots < 0.2, `boots washed (${b.mud.boots.toFixed(2)})`);
});

test('a man in the simulation walking into the mud is slowed and comes out muddy', () => {
  const { sim, w, fake } = field();
  soak(w);
  fake.weather.rain = 6;
  for (let t = 0; t < 1200; t++) stepMud(fake, 1);
  const e = { p: [4, 0.5, 5] };
  w.enemies.push(e);
  sim.menInPlants([[3.9, 0.5, 5]], 0.1);
  assert.ok(e.p[0] < 4 && e.p[0] > 3.9, `slowed (${e.p[0].toFixed(3)})`);
  assert.ok(e.mud && e.mud.boots > 0, 'muddy');
});
