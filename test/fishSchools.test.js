import { test } from 'node:test';
import { reefTerrain } from '../src/world/gen/terrain/reef.js';
import assert from 'node:assert/strict';
import { costOf, budget, budgetScale } from './costBudget.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepSea, waterColumn, schoolObstacles } from '../src/sim/seaLife.js';
import { schoolGroups, makeBoidSchool, stepBoidSchool, scatterSchool, BANDS, BALLS, ballRadius } from '../src/sim/fishSchool.js';
import { emitSound } from '../src/ai/perception.js';
import { SEA_SPECIES } from '../src/files/creatures.js';

/**
 * Schools of fish as boids (sim/fishSchool.js; PLAN3 BY): on a reef coast's deep
 * water (world/gen/terrain/reef.js reefTerrain), the sea life alone stepped with the world's clock.
 */
function reef(params = {}) {
  const sim = createSimulation({
    world: { size: [60, 12, 50], h: 0.4, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'terrain', params: reefTerrain({ width: 60, depth: 50, seaLevel: 8.5, land: 10, shallows: 16, deep: 7.5, slope: 10, reef: false }), x: 30, z: 25 },
      { type: 'seaLife', params: { width: 60, depth: 40, kind: 'reef', sharks: 0, octopi: 0, bigFish: 0, jellies: 0, crabs: 0, rays: 0, ...params }, x: 30, z: 30 },
    ],
  });
  stepSea(sim, 0.05);
  return sim;
}
const DT = 0.05;
const run = (sim, T, each) => {
  for (let t = 0; t < T; t += DT) {
    sim.world.time += DT;
    if (each?.(t) === false) return t;
    stepSea(sim, DT);
  }
  return T;
};
/** The school in the deepest water (room round it). */
function deepSchool(w) {
  let best = null, bd = 0;
  for (const s of w.marine.schools) {
    const c = waterColumn(w, s.c[0], s.c[2]);
    if (c && c.depth > bd) (bd = c.depth), (best = s);
  }
  return best;
}
const heading = (s) => Math.atan2(s.vel[0], s.vel[2]);

test('a school moves as one: one group, its fish apart, heading the same way', () => {
  const sim = reef({ schools: 3, fishPerSchool: 120 });
  const w = sim.world;
  run(sim, 15);
  for (const s of w.marine.schools) {
    assert.ok(s.boids && s.n >= 60, 'a school of boids');
    const g = schoolGroups(s);
    assert.equal(g.length, 1, `${s.species}: one group (${g.join(', ')})`);
    assert.equal(g[0], s.n, 'none strayed');
    assert.ok(s.spread > 0.5 && s.spread < 1.35, `${s.species}: its size held (spread ${s.spread.toFixed(2)})`);
    assert.ok(s.polar > 0.9, `${s.species}: heading the same way (${s.polar.toFixed(2)})`);
    assert.ok(s.speed > SEA_SPECIES[s.species].speed * 0.5, 'under way');
    // (apart: no two fish on top of each other; the nearest neighbour about its spacing off)
    let nn = 0, least = Infinity;
    for (let i = 0; i < s.n; i++) {
      let d = Infinity;
      for (let j = 0; j < s.n; j++) if (j !== i) d = Math.min(d, Math.hypot(s.pos[i * 3] - s.pos[j * 3], s.pos[i * 3 + 1] - s.pos[j * 3 + 1], s.pos[i * 3 + 2] - s.pos[j * 3 + 2]));
      nn += d / s.n;
      least = Math.min(least, d);
    }
    const sp = SEA_SPECIES[s.species].spacing;
    assert.ok(nn > sp * 0.45 && nn < sp * 1.6, `${s.species}: a neighbour ${nn.toFixed(2)} m off (spacing ${sp})`);
    assert.ok(least > sp * 0.03, `no two in one place (${least.toFixed(3)} m)`);
    // (what the renderer reads: each fish against the school's middle and its mean velocity)
    for (let i = 0; i < s.n * 3; i++) assert.ok(Number.isFinite(s.off[i]) && Number.isFinite(s.fv[i]));
    assert.ok(Math.abs(s.c[0] + s.off[0] - s.pos[0]) < 1e-4);
  }
});

test('it turns together: sent the other way, the whole school comes round and stays one', () => {
  const sim = reef({ schools: 1, fishPerSchool: 150 });
  const w = sim.world;
  const s = w.marine.schools[0];
  run(sim, 8);
  const h0 = heading(s);
  // a goal behind it
  s.goal = [s.c[0] - Math.sin(h0) * 9, s.c[1], s.c[2] - Math.cos(h0) * 9];
  s.goalT = w.time + 60;
  let least = 1, turned = null;
  run(sim, 14, (t) => {
    s.goal = [s.c[0] - Math.sin(h0) * 9, s.c[1], s.c[2] - Math.cos(h0) * 9];
    s.goalT = w.time + 60;
    least = Math.min(least, s.polar);
    if (turned == null && Math.cos(heading(s) - h0) < -0.8) turned = t;
  });
  assert.ok(turned != null && turned < 12, `come round (${turned?.toFixed(1)} s)`);
  assert.ok(s.polar > 0.9, `together again on its new way (${s.polar.toFixed(2)})`);
  assert.equal(schoolGroups(s).length, 1, 'still one school');
  assert.ok(s.spread < 1.5, `not strung out (${s.spread.toFixed(2)})`);
  assert.ok(least > 0.3, `turned as a school, not each its own way (least ${least.toFixed(2)})`);
});

test('it splits round a torpedo and a diver and closes again: no fright', () => {
  const sim = reef({ schools: 1, fishPerSchool: 160 });
  const w = sim.world;
  const s = w.marine.schools[0];
  run(sim, 8);
  // a torpedo through its middle, across its way
  const h = heading(s);
  const side = [Math.cos(h), 0, -Math.sin(h)];
  const from = [s.c[0] - side[0] * 30 + Math.sin(h) * 1.2, s.c[1], s.c[2] - side[2] * 30 + Math.cos(h) * 1.2];
  const T = { p: from.slice(), v: [side[0] * 14, 0, side[2] * 14], state: 'run' };
  w.torpedoes = [T];
  let hit = Infinity, split = 1, widest = 0;
  run(sim, 4.5, () => {
    for (let k = 0; k < 3; k++) T.p[k] += T.v[k] * DT;
    for (let i = 0; i < s.n; i++) {
      // (from the torpedo's body: 7.2 m long)
      const dx = s.pos[i * 3] - T.p[0], dy = s.pos[i * 3 + 1] - T.p[1], dz = s.pos[i * 3 + 2] - T.p[2];
      const al = Math.max(-3.6, Math.min(3.6, dx * side[0] + dz * side[2]));
      hit = Math.min(hit, Math.hypot(dx - side[0] * al, dy, dz - side[2] * al));
    }
    split = Math.max(split, schoolGroups(s, SEA_SPECIES[s.species].spacing * 2.6).length);
    widest = Math.max(widest, s.spread);
  });
  assert.ok(hit > 0.27, `no fish run through (nearest ${hit.toFixed(2)} m from its axis; its radius 0.27)`);
  assert.ok(split >= 2 || widest > 1.25, `opened round it (${split} groups, spread ${widest.toFixed(2)})`);
  assert.equal(s.scatters ?? 0, 0, 'not scattered: only out of its way');
  w.torpedoes = [];
  run(sim, 12);
  assert.equal(schoolGroups(s).length, 1, 'closed again');
  assert.ok(s.spread < 1.35, `its size again (${s.spread.toFixed(2)})`);
  // a diver hanging still in its way: they pass round him
  const hd = heading(s);
  const man = { p: [s.c[0] + Math.sin(hd) * 4, s.c[1] - 0.9, s.c[2] + Math.cos(hd) * 4], isPlayer: true, swimming: false, submerged: 1, yaw: hd };
  sim.ai.player = man;
  let nearest = Infinity, passed = false;
  run(sim, 14, () => {
    s.goal = [man.p[0] + Math.sin(hd) * 8, s.c[1], man.p[2] + Math.cos(hd) * 8];
    s.goalT = w.time + 60;
    for (let i = 0; i < s.n; i++) nearest = Math.min(nearest, Math.hypot(s.pos[i * 3] - man.p[0], Math.max(0, Math.abs(s.pos[i * 3 + 1] - man.p[1] - 0.6) - 0.6), s.pos[i * 3 + 2] - man.p[2]));
    if ((s.c[0] - man.p[0]) * Math.sin(hd) + (s.c[2] - man.p[2]) * Math.cos(hd) > 1.5) passed = true;
  });
  assert.ok(passed, 'past him');
  assert.ok(nearest > 0.3, `round him, not through him (nearest ${nearest.toFixed(2)} m)`);
  assert.ok(w.marine.obstacles.some((o) => o.kind === 'man'), 'he is an obstacle in the water');
});

test('it scatters from a splash and from a round into the water, and comes together again', () => {
  for (const kind of ['splash', 'shotWater']) {
    const sim = reef({ schools: 1, fishPerSchool: 100 });
    const w = sim.world;
    const s = w.marine.schools[0];
    run(sim, 6);
    assert.ok(s.spread < 1.35);
    const col = waterColumn(w, s.c[0], s.c[2]);
    emitSound(w, { pos: [s.c[0] + 1.5, col.surface, s.c[2]], loudness_dB: kind === 'splash' ? 112 : 100, kind, source: null });
    let widest = 0, fastest = 0, loose = 1;
    run(sim, 3, () => {
      widest = Math.max(widest, s.spread);
      fastest = Math.max(fastest, s.speed);
      loose = Math.min(loose, s.polar);
    });
    assert.ok(s.scatters >= 1, `${kind}: scattered`);
    assert.ok(widest > 2, `${kind}: burst open (spread ${widest.toFixed(2)})`);
    assert.ok(loose < 0.75, `${kind}: every fish its own way (${loose.toFixed(2)})`);
    run(sim, 25);
    assert.ok(s.spread < 1.4 && schoolGroups(s).length === 1, `${kind}: together again (spread ${s.spread.toFixed(2)})`);
    assert.ok(s.polar > 0.85, 'and on its way as one');
  }
});

test('the dolphins’ own splashes (a leap, a blow) scatter a school only right over it; a man’s from the whole reach', () => {
  // (a pod of two far off along the coast: its own splashes are what is put down here)
  const sim = reef({ schools: 1, fishPerSchool: 80, dolphins: 1, podSize: 2 });
  const w = sim.world, M = w.marine;
  const s = M.schools[0];
  run(sim, 4);
  const pod = M.pods[0];
  assert.ok(pod, 'a pod');
  s.scatters = 0;
  const col = waterColumn(w, s.c[0], s.c[2]);
  // a dolphin's re-entry 7 m off: nothing (the reef scattered at every leap after loading)
  emitSound(w, { pos: [s.c[0] + 7, col.surface, s.c[2]], loudness_dB: 84, kind: 'splash', source: pod });
  run(sim, 1);
  assert.equal(s.scatters ?? 0, 0, 'a leap 7 m off: not scattered');
  // a man's splash as far: scattered
  w.time += 2;
  emitSound(w, { pos: [s.c[0] + 7, col.surface, s.c[2]], loudness_dB: 84, kind: 'splash', source: null });
  run(sim, 1);
  assert.equal(s.scatters, 1, 'a man’s splash 7 m off: scattered');
  // a dolphin landing right over it: scattered
  run(sim, 6);
  emitSound(w, { pos: [s.c[0] + 0.5, col.surface, s.c[2]], loudness_dB: 84, kind: 'splash', source: pod });
  run(sim, 1);
  assert.equal(s.scatters, 2, 'a leap right over it: scattered');
});

test('a bait ball under a hunter: packed tight and round, milling; a strike into it bursts it', () => {
  const sim = reef({ schools: 1, fishPerSchool: 60 });
  const w = sim.world, M = w.marine;
  const s = M.schools[0];
  assert.ok(BALLS[s.species], 'a kind that balls');
  run(sim, 5);
  const shape = () => {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < s.n; i++) (x += s.off[i * 3] ** 2), (y += s.off[i * 3 + 1] ** 2), (z += s.off[i * 3 + 2] ** 2);
    return [x, y, z].map((v) => Math.sqrt(v / s.n));
  };
  const ease = shape();
  // a shark circling it, 4.5 m off
  const shark = { p: [s.c[0] + 4.5, s.c[1], s.c[2]], yaw: 0, mode: 'attack', length: 2, vel: [0, 0, 0], dead: false, home: s.c.slice(), range: 10, species: 'shark' };
  M.sharks.push(shark);
  let a = 0;
  const circle = () => {
    a += DT * 0.5;
    shark.p = [s.c[0] + Math.cos(a) * 4.5, s.c[1], s.c[2] + Math.sin(a) * 4.5];
    shark.yaw = Math.atan2(-Math.sin(a), Math.cos(a));
    shark.mode = 'attack';
  };
  run(sim, 6, circle);
  assert.ok(s.ball, 'balled');
  const ball = shape();
  const r = Math.hypot(...ball);
  assert.ok(r < Math.hypot(...ease) * 0.85, `packed tighter (${r.toFixed(2)} m against ${Math.hypot(...ease).toFixed(2)})`);
  assert.ok(ball[1] > 0.45 * Math.max(ball[0], ball[2]), `round, not flat (${ball.map((v) => v.toFixed(2))})`);
  assert.ok(r < ballRadius(s) * 2.2, 'about the ball’s size');
  assert.equal(s.scatters ?? 0, 0, 'not scattered by the shark circling');
  assert.equal(schoolGroups(s).length, 1);
  // the shark strikes into it: burst open
  shark.p = s.c.slice();
  run(sim, 0.5, () => {
    shark.p = s.c.slice();
    shark.mode = 'attack';
  });
  assert.ok(s.scatters >= 1, 'a strike bursts it');
  // gone: the ball let go, the school at ease again
  M.sharks.length = 0;
  run(sim, 12);
  assert.ok(!s.ball, 'no hunter, no ball');
});

test('it keeps to its depth band, off the bottom and the surface, even scattered', () => {
  const sim = reef({ schools: 4, fishPerSchool: 80 });
  const w = sim.world;
  let low = Infinity, high = Infinity, inBand = 0, looks = 0;
  run(sim, 40, (t) => {
    if (Math.abs(t - 12) < DT / 2) for (const s of w.marine.schools) scatterSchool(s, [s.c[0], s.c[1] + 1, s.c[2]], w.time);
    if (Math.round(t / DT) % 10) return;
    for (const s of w.marine.schools) {
      for (let i = 0; i < s.n; i += 3) {
        const c = waterColumn(w, s.pos[i * 3], s.pos[i * 3 + 2]);
        if (!c) continue; // (over the strand a moment: turned back by the others)
        low = Math.min(low, s.pos[i * 3 + 1] - c.bed);
        high = Math.min(high, c.surface - s.pos[i * 3 + 1]);
      }
      looks++;
      if (s.band && s.c[1] > s.band[0] - 0.3 && s.c[1] < s.band[1] + 0.3) inBand++;
    }
  });
  // (to within a part of a voxel: where the bed or the surface steps, a fish is put right at its next look, a step or two later)
  assert.ok(low > -0.1, `off the bottom (${low.toFixed(2)} m)`);
  assert.ok(high > -0.1, `under the surface (${high.toFixed(2)} m)`);
  assert.ok(inBand / looks > 0.85, `in its band (${((100 * inBand) / looks).toFixed(0)} % of the time)`);
  // (each kind its own band: sardines over damselfish)
  assert.ok(BANDS.sardine[0] > BANDS.damsel[0] && BANDS.sardine[1] > BANDS.damsel[1]);
});

test('the cost: hundreds of fish a step, bounded', () => {
  // a school by itself: 300 sardines in open water, with a torpedo by
  let k = 7;
  const R = () => ((k = (k * 16807) % 2147483647) - 1) / 2147483646;
  const s = makeBoidSchool('sardine', 300, [0, 10, 0], R, null);
  const w = { time: 0 };
  const env = { column: () => ({ bed: 0, surface: 20, depth: 20 }), obstacles: [{ a: [2, 10, -4], b: [2, 10, 4], r: 0.5, reach: 1 }], goal: [40, 10, 0], speed: 0.7 };
  for (let i = 0; i < 100; i++) (w.time += 1 / 30), stepBoidSchool(w, s, 1 / 30, env);
  // (the best of rounds, against the budget on the machine as it is now: test/costBudget.js)
  const one = costOf(() => ((w.time += 1 / 30), stepBoidSchool(w, s, 1 / 30, env)), { n: 80, rounds: 5 });
  assert.ok(one < budget(1.0), `${one.toFixed(3)} ms a step for a school of 300 (budget ${budget(1.0).toFixed(2)})`);
  assert.equal(schoolGroups(s).length, 1);
  // the reef: six schools of 150, you and the camera on them
  const sim = reef({ schools: 6, fishPerSchool: 150 });
  const W = sim.world;
  W.eye = [30, 9, 30];
  run(sim, 2);
  const ms = costOf(() => run(sim, 60 * DT), { rounds: 5 }) / 60;
  const fish = W.marine.schools.reduce((a, q) => a + q.n, 0);
  assert.ok(fish >= 500, `${fish} fish`);
  assert.ok(ms < budget(2.5), `${ms.toFixed(3)} ms a step for ${fish} fish in ${W.marine.schools.length} schools (budget ${budget(2.5).toFixed(2)})`);
  assert.ok(Array.isArray(schoolObstacles(sim, W.marine, [])));
});
