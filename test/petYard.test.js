import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { GAITS, gaitOf } from '../src/sim/dogs.js';
import { tuned } from '../src/rig/rigTuning.js';
import { sampleEnv, createCreatureWeather, stepCreatureWeather } from '../src/sim/bodyWeather.js';
import { coatMap, feedCoat, foldCoat } from '../src/sim/coatTrace.js';

// FEAT-305 (the user, ?scenario=petYard: "in this scene there is nothing wet or muddy, and the dogs go at huge speed
// through the scene while the cats at least go normal"): the dogs held to their gaits' speeds, the dog's rig file's
// (animals.rig.json dog speed.*), each within the band its legs show that gait in (walkFrom, trotFrom, gallopFrom:
// render/dogs.js), so the legs match the ground; the yard a terrain with a muddy patch and a puddle between the dogs'
// homes; a dog run through the patch takes mud on its one value and on its coat's map (its legs and belly), wet from
// the puddle.

const S = JSON.parse(readFileSync(new URL('../public/examples/scenes/petYard/petYard.scene.json', import.meta.url), 'utf8')).scene;
const yard = () => createSimulation({ world: S.world, weather: S.weather, objects: S.objects, noFire: true });
const T = S.objects.find((o) => o.type === 'terrain');
const at = (name) => {
  const a = T.params.areas.find((x) => x.name === name);
  return [T.x + a.x, T.z + a.z];
};

test('each gait\'s speed within the band its legs show that gait in', () => {
  const B = tuned('animals#dog');
  assert.ok(GAITS.walk >= B.walkFrom && GAITS.walk < B.trotFrom, `walk ${GAITS.walk} m/s: a walk's legs`);
  assert.ok(GAITS.trot >= B.trotFrom && GAITS.trot < B.gallopFrom, `trot ${GAITS.trot} m/s: a trot's legs`);
  assert.ok(GAITS.gallop >= B.gallopFrom, `gallop ${GAITS.gallop} m/s: a gallop's legs`);
  for (const g of ['walk', 'trot', 'gallop']) assert.equal(gaitOf(GAITS[g]), g);
});

test('the pets pad round their yard at a dog\'s pace: never faster than a trot, the speed drawn the ground covered', () => {
  const sim = yard();
  const w = sim.world;
  assert.equal(w.dogs.length, 2);
  const last = w.dogs.map((d) => d.p.slice());
  let fast = 0, worst = 0, off = 0;
  for (let i = 0; i < 40 * 60; i++) {
    sim.step(1 / 60);
    w.dogs.forEach((d, k) => {
      const v = Math.hypot(d.p[0] - last[k][0], d.p[2] - last[k][2]) * 60;
      last[k] = d.p.slice();
      worst = Math.max(worst, v);
      if (v > GAITS.trot * 1.05) fast++;
      // (the speed its legs are drawn at, d.speed, the ground it covered)
      if (v > 0.05 && Math.abs((d.speed ?? 0) - v) > 0.3) off++;
    });
  }
  console.log(`  the pets' fastest: ${worst.toFixed(2)} m/s (a trot ${GAITS.trot} m/s)`);
  assert.equal(fast, 0, `a pet faster than its trot ${fast} times (${worst.toFixed(1)} m/s)`);
  assert.ok(off < 20, `its legs at another speed than the ground's ${off} times`);
});

test('the yard has a muddy patch and a puddle; a dog through them takes mud on its legs and belly, wet from the water', () => {
  const sim = yard();
  const w = sim.world;
  const [mx, mz] = at('Mud patch'), [px, pz] = at('Puddle');
  const my = sim.ai.floorAt(mx, mz, 3), py = sim.ai.floorAt(px, pz, 3);
  const envM = sampleEnv(w, S.weather, [mx, my, mz], {});
  assert.equal(envM.ground?.kind, 'mud', 'mud underfoot in the patch');
  const envP = sampleEnv(w, S.weather, [px, py, pz], {});
  assert.ok((envP.water ?? 0) > 0.04, `water in the puddle (${envP.water})`);
  // a dog trotting through the patch (its one value), then its coat's map close up
  const st = createCreatureWeather(0.3);
  const h = 0.6;
  for (let k = 0; k < 30; k++) stepCreatureWeather(st, envM, { speed: GAITS.trot, height: h }, 1 / 10);
  assert.ok(st.mud > 0.05, `its coat's mud ${st.mud.toFixed(3)}`);
  // (its coat's points: a box of fur, 0.25 to 0.85 m up)
  const pts = [], nrm = [];
  for (let i = 0; i < 400; i++) {
    const x = ((i * 37) % 20) / 20 - 0.5, y = 0.25 + (((i * 53) % 20) / 20) * 0.6, z = (((i * 71) % 20) / 20) * 0.3 - 0.15;
    pts.push(x * 0.3, y, z);
    nrm.push(0, 1, 0);
  }
  const map = coatMap(64, new Float32Array(pts), new Float32Array(nrm), 1);
  let r = 0.37;
  const rnd = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  feedCoat(map, envM, st, 0.5, { height: h, ground: my, speed: GAITS.trot, rnd });
  const F = foldCoat(map);
  assert.ok(F.mud > 0, `mud on its legs and belly on its coat's map (${F.mud.toFixed(3)})`);
  // then the puddle: wet to the water line
  const st2 = createCreatureWeather(0.6);
  for (let k = 0; k < 10; k++) stepCreatureWeather(st2, envP, { speed: GAITS.walk, height: h }, 1 / 10);
  assert.ok(st2.wet > 0.1, `wet from the puddle (${st2.wet.toFixed(2)})`);
});
