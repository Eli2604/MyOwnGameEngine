// What fades a scent (sim/dogs.js): the ground a trail lies on (mud, standing and running water
// wash it out; flowers and tar mask it), the rain, smoke at the dog's nose; the dog losing the
// trail where it is gone and casting round ahead to pick it up beyond; and the airborne scent's
// cone broken up by a gusty wind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepDogs, commandDog, smellRange, scentStrength, groundKind, SCENT_GROUND, SCENT_RAIN, GUST } from '../src/sim/dogs.js';

const DT = 1 / 20;
/** A bare field (no voxels): the ground's kind from a function of (x, z); a dog (red) and a man (blue). */
function field({ ground = () => 'plain', weather = { windSpeed: 0 }, tracking = 0.5 } = {}) {
  const dog = { p: [2, 0, 10], yaw: 0, side: 'red', mode: 'hold', cmd: 'hold', skills: { tracking, hunting: 0, guarding: 0, search: 0.5 } };
  const man = { p: [2, 0, 10], yaw: 0, side: 'blue', health: 100 };
  const w = { time: 0, dogs: [dog], enemies: [man], events: [], noises: [], dogEvents: [], groundKindAt: (x, z) => ground(x, z) };
  const sim = { world: w, weather };
  const step = (secs, each) => {
    for (let k = 0; k < secs / DT; k++) {
      w.time += DT;
      each?.(w.time);
      stepDogs(sim, DT);
    }
  };
  /** The man walks along the points at 1.4 m/s, leaving his scent. */
  const walk = (pts) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0; s <= L; s += 1.4 * DT) {
        man.p = [a[0] + ((b[0] - a[0]) * s) / L, 0, a[1] + ((b[1] - a[1]) * s) / L];
        w.time += DT;
        stepDogs(sim, DT);
      }
    }
  };
  return { sim, w, dog, man, step, walk };
}

test('the ground: its kinds from the world (a scene\'s map, flowers in a patch, a strong-smelling bed), each with its fade rate and mask', () => {
  assert.ok(SCENT_GROUND.water.fade > SCENT_GROUND.still.fade && SCENT_GROUND.still.fade > SCENT_GROUND.mud.fade && SCENT_GROUND.mud.fade > SCENT_GROUND.plain.fade, 'running water washes fastest, then standing water, then mud');
  assert.ok(SCENT_GROUND.flowers.mask > 0.4 && SCENT_GROUND.tar.mask > 0.4 && SCENT_GROUND.plain.mask === 0, 'flowers and tar mask');
  const w = { flowers: [{ p: [5.2, 0, 5.1] }, { p: [5.6, 0, 5.4] }, { p: [4.8, 0, 5.7] }, { p: [20, 0, 20] }], scentMasks: [{ p: [30, 0, 30], r: 2 }], tarAt: (x) => x > 50 };
  assert.equal(groundKind({ world: w }, [5.3, 0, 5.3]), 'flowers', 'a patch of wildflowers');
  assert.equal(groundKind({ world: w }, [20, 0, 20]), 'plain', 'one daisy is not a patch');
  assert.equal(groundKind({ world: w }, [31, 0, 30]), 'flowers', 'a herb bed');
  assert.equal(groundKind({ world: w }, [60, 0, 5]), 'tar', 'a tarred road');
  assert.equal(groundKind({ world: w }, [40, 0, 5]), 'plain');
});

test('a crumb fades by its ground: running water in half a minute, mud in minutes, plain ground in half an hour; rain washes all of it; flowers and tar hide part of it', () => {
  const w = { time: 0 };
  const crumb = (kind) => ({ p: [0, 0, 0], t: 0, k: SCENT_GROUND[kind].fade, m: SCENT_GROUND[kind].mask, w0: 0 });
  const at = (kind, t) => scentStrength(w, crumb(kind), t);
  assert.ok(at('plain', 60) > 0.95 && at('plain', 900) > 0.45 && at('plain', 1800) === 0, 'plain: half an hour');
  assert.ok(at('water', 15) > 0.4 && at('water', 31) === 0, `running water: gone in half a minute (${at('water', 31)})`);
  assert.ok(at('still', 60) > 0.4 && at('still', 125) === 0, 'standing water: two minutes');
  assert.ok(at('mud', 120) > 0.4 && at('mud', 230) === 0, 'mud: under four minutes');
  assert.ok(at('flowers', 1) < 0.4 && at('tar', 1) < 0.5, 'masked from the first');
  // rain: ten minutes of heavy rain is as much as SCENT_RAIN × that of dry time
  w.scentWash = 600 * SCENT_RAIN * 0.3;
  assert.ok(at('plain', 600) === 0, 'ten minutes of heavy rain: a trail on plain ground is gone');
  // the rain that fell before a crumb was laid does not count against it
  assert.ok(scentStrength(w, { ...crumb('plain'), w0: w.scentWash, t: 590 }, 600) > 0.9);
});

test('rain: the wash builds up with it as the dogs are stepped, and a trail laid in it is lost long before a dry one', () => {
  const dry = field(), wet = field({ weather: { windSpeed: 0, rain: 1 } });
  for (const F of [dry, wet]) {
    F.walk([[2, 10], [12, 10]]);
    F.step(200);
  }
  const first = (F) => [...F.w.scent.values()][0][0];
  assert.ok(scentStrength(dry.w, first(dry)) > 0.85, 'dry: still strong');
  assert.equal(scentStrength(wet.w, first(wet)), 0, 'in heavy rain: washed out');
  assert.ok(wet.w.scentWash > 100 * SCENT_RAIN);
});

test('tracking over a stream: the trail is gone where the water ran over it; the dog loses it there, casts round ahead and picks it up beyond, and finds the man', () => {
  // a band of running water 6 m wide across the man's way (x 18..24)
  const { w, dog, man, step, walk } = field({ ground: (x) => (x >= 18 && x < 24 ? 'water' : 'plain') });
  walk([[2, 10], [30, 10], [44, 22]]);
  step(45); // (the water has had time to carry it off)
  const L = [...w.scent.values()][0];
  const inWater = L.filter((c) => c.p[0] >= 18 && c.p[0] < 24), before = L.filter((c) => c.p[0] < 18);
  assert.ok(inWater.length >= 8 && inWater.every((c) => scentStrength(w, c) === 0), 'no scent left in the water');
  assert.ok(before.every((c) => scentStrength(w, c) > 0.9), 'the bank still holds it');
  commandDog(dog, 'track', [2, 0, 10]);
  let lostAt = null, foundAt = null, maxOff = 0;
  step(150, () => {
    const lost = w.dogEvents.find((e) => e.kind === 'trailLost'), back = w.dogEvents.find((e) => e.kind === 'trailFound');
    if (lost && !lostAt) lostAt = { p: lost.p.slice(), ground: lost.ground, t: lost.time };
    if (back && !foundAt) foundAt = { p: back.p.slice(), t: back.time };
    if (lostAt && !foundAt) maxOff = Math.max(maxOff, Math.hypot(dog.p[0] - lostAt.p[0], dog.p[2] - lostAt.p[2]));
    if (w.events.some((e) => e.type === 'dogFound')) return;
  });
  assert.ok(lostAt, 'it lost the trail');
  assert.ok(lostAt.p[0] > 14 && lostAt.p[0] < 21, `at the water (x ${lostAt.p[0].toFixed(1)})`);
  assert.ok(foundAt, 'and picked it up again');
  assert.ok(foundAt.p[0] > 21.5, `beyond the water (x ${foundAt.p[0].toFixed(1)})`);
  assert.ok(foundAt.t - lostAt.t > 1, 'after a cast');
  assert.ok(maxOff > 2.5 && maxOff < 12, `casting round where it lost it (${maxOff.toFixed(1)} m)`);
  assert.ok(w.events.some((e) => e.type === 'dogFound'), 'it found the man');
  assert.ok(Math.hypot(dog.p[0] - man.p[0], dog.p[2] - man.p[2]) < 4, 'and is by him');
});

test('the same trail on dry ground: followed straight through, never lost', () => {
  const { w, dog, step, walk } = field();
  walk([[2, 10], [30, 10], [44, 22]]);
  step(45);
  commandDog(dog, 'track', [2, 0, 10]);
  step(60);
  assert.ok(!w.dogEvents.some((e) => e.kind === 'trailLost'), 'not lost');
  assert.ok(w.events.some((e) => e.type === 'dogFound'));
});

test('smoke at its nose: the trail cannot be followed; a keen nose follows a fainter trail than a poor one', () => {
  const { w, dog, step, walk } = field();
  walk([[2, 10], [30, 10]]);
  w.enemies[0].p = [80, 0, 80]; // (he is gone: only his trail is left)
  w.smokeAt = () => 1;
  commandDog(dog, 'track', [2, 0, 10]);
  step(20);
  assert.ok(dog.p[0] < 12, `in thick smoke it gets nowhere along it (x ${dog.p[0].toFixed(1)})`);
  w.smokeAt = () => 0;
  commandDog(dog, 'track', [dog.p[0], 0, dog.p[2]]);
  dog.p = [2, 0, 10];
  step(20);
  assert.ok(dog.p[0] > 24, `the smoke gone: along it (x ${dog.p[0].toFixed(1)})`);
  // an old trail on tar: the keen dog still has it, the poor one not
  for (const [tracking, follows] of [[1, true], [0, false]]) {
    const F = field({ ground: () => 'tar', tracking });
    F.walk([[2, 10], [30, 10]]);
    F.w.enemies[0].p = [80, 0, 80];
    F.step(200);
    commandDog(F.dog, 'track', [2, 0, 10]);
    F.step(15);
    assert.equal(F.dog.p[0] > 20, follows, `tracking ${tracking}: ${follows ? 'follows' : 'cannot follow'} a faint trail on tar (x ${F.dog.p[0].toFixed(1)})`);
  }
});

test('gusts: a steady wind carries a clean cone; a gusty one swings it and tears it, so a dog off its axis has the scent only now and then, and the reach is shorter', () => {
  const man = { p: [0, 0, 0] }, wind = [4, 0];
  const off = (deg, r) => ({ p: [Math.cos((deg * Math.PI) / 180) * r, 0, Math.sin((deg * Math.PI) / 180) * r], skills: { tracking: 0.5 } });
  const d = off(35, 28);
  assert.ok(smellRange(d, man, wind) > 28, 'steady: in the cone');
  assert.equal(smellRange(d, man, wind, { gust: 0, t: 5 }), smellRange(d, man, wind), 'no gusts: the same cone');
  let has = 0, n = 0, sum = 0, peak = 0;
  for (let t = 0; t < 4 * GUST.period; t += 0.1) {
    const r = smellRange(d, man, wind, { gust: 1, t });
    n++;
    sum += r;
    peak = Math.max(peak, r);
    if (r > 28) has++;
  }
  assert.ok(has / n > 0.1 && has / n < 0.8, `gusty: in and out of it (${((100 * has) / n).toFixed(0)} % of the time)`);
  // on the axis the tearing costs reach, the more the gustier
  const on = off(0, 30);
  const mean = (g) => {
    let s = 0, k = 0;
    for (let t = 0; t < 4 * GUST.period; t += 0.1) (s += smellRange(on, man, wind, { gust: g, t })), k++;
    return s / k;
  };
  assert.ok(mean(1) < mean(0.4) && mean(0.4) < mean(0), `the gustier, the shorter the reach (${mean(0).toFixed(1)}, ${mean(0.4).toFixed(1)}, ${mean(1).toFixed(1)} m)`);
  assert.ok(mean(1) > 0.5 * mean(0), 'but not gone');
  void sum, peak;
});

test('the wind measured: a wind that keeps changing makes the air gusty (w.scentAir), a steady one does not; the weather can say so outright', () => {
  const steady = field({ weather: { windSpeed: 4, windDir: 0 } });
  steady.step(40);
  assert.ok(steady.w.scentAir.gust < 0.05, 'steady');
  const gusty = field({ weather: { windSpeed: 4, windDir: 0 } });
  gusty.step(60, (t) => {
    gusty.sim.weather.windSpeed = 4 * (1 + 0.45 * Math.sin(t * 1.3));
    gusty.sim.weather.windDir = 30 * Math.sin(t * 0.7);
  });
  assert.ok(gusty.w.scentAir.gust > 0.4, `measured from its changes (${gusty.w.scentAir.gust.toFixed(2)})`);
  const told = field({ weather: { windSpeed: 4, windDir: 0, gustiness: 0.8 } });
  told.step(1);
  assert.ok(told.w.scentAir.gust >= 0.8);
});
