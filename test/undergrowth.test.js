import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { plantAt, plantsAround, slowOf, plantCost, brushThrough, stepBends, cutPlants } from '../src/sim/undergrowth.js';
import { twigSnap, leafRustle } from '../src/audio/physics.js';
import { hears, senses } from '../src/ai/perception.js';

// a hedge of shrubs across the middle (z = 4), open ground either side
function hedge() {
  const objects = [];
  for (let x = 2; x <= 10; x += 1.6) objects.push({ type: 'tree', params: { species: 'shrub', height: 2.2, crownRadius: 1.0, trunkRadius: 0.04, seed: Math.round(x * 10) }, x, z: 4, y: 'auto' });
  return createSimulation({ world: { size: [12, 6, 8], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, objects });
}
// walk b across the hedge at `speed` (z 1 → 7), stepping the springs
function walk(w, b, speed, dt = 0.05) {
  const sounds = [];
  for (let t = 0; t < 6 / speed; t += dt) {
    b.p[2] = 1 + speed * t;
    b.speed = speed;
    sounds.push(...brushThrough(w, b, dt).sounds);
    stepBends(w, dt);
    w.time += dt;
  }
  return sounds;
}

test('leaves and twigs give (a walker goes through, slowed, and the path finding pays); a bough does not', () => {
  const w = hedge().world;
  const a = plantsAround(w, [5.2, 0.25, 4]);
  assert.ok(a.leaves > 5 && a.twigs > 5, `in the hedge (${a.leaves} leaves, ${a.twigs} twigs)`);
  assert.ok(slowOf(a) < 0.75 && slowOf(a) >= 0.3, `slowed (${slowOf(a).toFixed(2)})`);
  assert.equal(slowOf(plantsAround(w, [5.2, 0.25, 1])), 1, 'open ground');
  assert.ok(plantCost(w, 5.2, 0.25, 4) > 0.5 && plantCost(w, 5.2, 0.25, 1) === 0);
  // a shrub's thin stems give; a bough (wood thicker than a twig) stops you
  let stem = -1;
  for (let i = 0; i < w.mat.length && stem < 0; i++) if (plantAt(w, i) === 2) stem = i;
  assert.ok(stem >= 0);
  w.dens[stem] = 1;
  assert.equal(plantAt(w, stem), 0, 'a bough that stops you');
});

test('a branch pushed aside springs back past its rest and settles; letting go it swishes', () => {
  const w = hedge().world;
  w.time = 0;
  const b = { p: [5.2, 0.25, 1], speed: 1.4 };
  // into the hedge and stand there
  for (let t = 0; t < 2; t += 0.05) {
    b.p[2] = Math.min(4, 1 + 1.4 * t);
    brushThrough(w, b, 0.05);
    stepBends(w, 0.05);
  }
  const B = w.bends.find((x) => x.held);
  assert.ok(B && B.x > 0.1, `pushed aside (${B?.x})`);
  // step out of it: let go
  b.p[2] = 7;
  brushThrough(w, { ...b, speed: 0 }, 0.05);
  let min = 0;
  for (let k = 0; k < 200; k++) {
    stepBends(w, 0.05);
    min = Math.min(min, B.x);
  }
  assert.ok(min < -0.03, `past its rest (${min.toFixed(3)})`);
  assert.ok(Math.abs(B.x) < 2e-3, 'settled');
  assert.equal(w.bends.length, 0, 'gone once still');
  assert.ok(w.noises.some((n) => n.kind === 'swish'), 'the swish');
});

test('the snap: a thin dry twig a short sharp crack; green a softer, lower creak; faster louder', () => {
  const dry = twigSnap({ d: 0.004, moist: 0.1 }), green = twigSnap({ d: 0.004, moist: 0.6 });
  assert.ok(dry.dB > green.dB + 15, `louder dry (${dry.dB.toFixed(0)} vs ${green.dB.toFixed(0)})`);
  assert.ok(dry.pitch > green.pitch && dry.dur < green.dur);
  assert.ok(twigSnap({ d: 0.003, moist: 0.1 }).pitch > twigSnap({ d: 0.012, moist: 0.1 }).pitch, 'thinner, higher');
  assert.ok(twigSnap({ d: 0.004, speed: 2 }).dB > twigSnap({ d: 0.004, speed: 0.3 }).dB, 'bent faster, louder');
  // the rustle: ∝ n v³ (creeping ~20 dB under walking)
  assert.ok(Math.abs(leafRustle({ n: 30, speed: 1.4 }).dB - leafRustle({ n: 30, speed: 0.3 }).dB - 20) < 1);
});

test('a guard 8 m off hears a man pushing through fast, not one creeping', () => {
  const guard = { p: [5.2, 0.25, 12], kind: 'guard' };
  const heardOf = (speed) => {
    const w = hedge().world;
    w.time = 0;
    walk(w, { p: [5.2, 0.25, 1], source: 'player' }, speed);
    const prof = senses(guard, 'guard');
    return w.noises.filter((n) => ['rustle', 'snap'].includes(n.kind)).some((n) => hears(guard, { ...n, p: [n.p[0], n.p[1], n.p[2]] }, { at: [5.2, 1.85, n.p[2] + 8], prof, rand: () => 0.5 }));
  };
  assert.equal(heardOf(2.5), true, 'pushing through');
  assert.equal(heardOf(0.3), false, 'creeping');
});

test('a machete cuts: the plants where it strikes are gone and stay gone; the chop is heard; the leaves flutter down', () => {
  const sim = hedge();
  const w = sim.world;
  const before = plantsAround(w, [7.6, 0.25, 4]);
  const r = cutPlants(w, [7.6, 1.1, 2.8], [0, -0.1, 1], { reach: 1.6, radius: 0.5 });
  assert.ok(r.cut > 10 && r.leaves > 0 && r.twigs > 0, `cut ${r.cut}`);
  assert.ok(w.noises.some((n) => n.kind === 'chop'));
  assert.ok(w.litter.flying.length > 0, 'cut leaves falling');
  const after = plantsAround(w, [7.6, 0.25, 4]);
  assert.ok(after.leaves + after.twigs < (before.leaves + before.twigs) / 2, 'a way cut');
  for (let k = 0; k < 40; k++) sim.step(0.05);
  const later = plantsAround(w, [7.6, 0.25, 4]);
  assert.ok(later.leaves + later.twigs <= after.leaves + after.twigs, 'it stays cut');
  assert.ok(slowOf(later) > slowOf(before));
});

test('the men in the simulation: one walking through the hedge is slowed, one with a machete cuts his way', () => {
  const sim = hedge();
  const w = sim.world;
  w.time = 0;
  const e = { p: [5.2, 0.25, 3.6], kit: { primary: 'machete' } };
  w.enemies.push(e);
  const prev = [[5.2, 0.25, 3.4]];
  const n0 = plantsAround(w, [5.2, 0.25, 4]).leaves;
  sim.menInPlants(prev, 0.1);
  assert.ok(e.p[2] < 3.6, 'held back by the hedge');
  assert.ok(w.noises.some((n) => n.kind === 'chop'), 'his machete');
  assert.ok(plantsAround(w, [5.2, 0.25, 4]).leaves <= n0);
});
