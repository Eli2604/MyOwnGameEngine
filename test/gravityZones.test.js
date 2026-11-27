import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { gravityAt, footing } from '../src/sim/gravity.js';
import { sandFlux } from '../src/sim/sand.js';

const zoneScene = (zone, objects = [], size = [12, 8, 12]) => ({
  world: { size, h: 0.2, ground: 'concrete' },
  weather: { ambient: 15, humidity: 0.5, windSpeed: 0, rain: 0 },
  objects: [...(zone ? [{ type: 'gravityZone', params: { shape: 'box', width: 8, height: 10, depth: 8, edge: 0.5, ...zone }, x: 6, z: 6, y: -2 }] : []), ...objects],
});

test('the pull: a weightless zone, a well pulls to its middle, a push away; footing', () => {
  const w = { gravityZones: [{ params: { shape: 'sphere', width: 10, edge: 0.5, strength: 12, radial: 'in' }, c: [0, 0, 0], across: [1, 0, 0] }] };
  const g = gravityAt(w, [3, 0, 0]);
  assert.ok(g[0] < -11, `a well pulls in (${g})`);
  w.gravityZones[0].params.radial = 'out';
  assert.ok(gravityAt(w, [3, 0, 0])[0] > 11, 'a push pushes out');
  w.gravityZones[0].fade = 0;
  assert.deepEqual(gravityAt(w, [3, 0, 0]), [0, -9.81, 0], 'a zone faded out is no zone');
  assert.equal(footing([0, 0, 0]).kind, 'float');
  assert.equal(footing([0, 3, 0]).kind, 'float');
  assert.equal(footing([0, -0.5, 0]).kind, 'float');
  assert.equal(footing([0, -1.62, 0]).kind, 'light');
  assert.equal(footing([0, -3, 0]).kind, 'light');
  assert.equal(footing([0, -18, 0]).kind, 'heavy');
  assert.equal(footing([0, -30, 0]).kind, 'pinned');
});

test('a guard in a weightless zone floats off his feet, drifts, grabs a hold; out of it he comes down', () => {
  const sim = createSimulation(zoneScene({ strength: 0 }, [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 6, z: 6 }]));
  const w = sim.world;
  const e = w.enemies[0];
  assert.ok(e, 'a guard');
  const y0 = e.p[1];
  for (let t = 0; t < 3; t += 0.05) sim.step(0.05);
  assert.ok(e.zoneFloat, 'off his feet');
  assert.ok(e.p[1] > y0 + 0.3, `drifting up (${y0} → ${e.p[1].toFixed(2)})`);
  assert.ok(['treadWater', 'swim'].includes(e.anim));
  // the zone gone: he falls and lands, on his feet again
  w.gravityZones = undefined;
  for (let t = 0; t < 4 && e.zoneFloat; t += 0.05) sim.step(0.05);
  assert.ok(!e.zoneFloat, 'landed');
  assert.ok(Math.abs(e.p[1] - y0) < 0.25, `on the floor again (${e.p[1]})`);
});

test('heavy gravity pins a guard; light lengthens his jumps', () => {
  const sim = createSimulation(zoneScene({ strength: 30 }, [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 6, z: 6 }]));
  sim.step(0.05);
  const e = sim.world.enemies[0];
  assert.equal(e.pinned, true);
  assert.equal(e.gravGait, 0);
  const sim2 = createSimulation(zoneScene({ strength: 1.62 }, [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 6, z: 6 }]));
  sim2.step(0.05);
  const m = sim2.world.enemies[0];
  assert.ok(m.gravK > 0.1 && m.gravK < 0.2, `the moon's pull (${m.gravK})`);
  assert.ok(!m.zoneFloat, 'on his feet');
});

test('a grenade in a weightless zone flies straight on; in a sideways zone it falls sideways', () => {
  const sim = createSimulation(zoneScene({ strength: 0 }));
  sim.throwGrenade([4, 3, 6], [2, 0, 0], 8e5, 50);
  for (let t = 0; t < 1; t += 0.05) sim.step(0.05);
  const g = sim.world.projectiles[0];
  assert.ok(Math.abs(g.p[1] - 3) < 0.02, `no drop (${g.p[1]})`);
  assert.ok(Math.abs(g.p[0] - 6) < 0.1, `on at its speed (${g.p[0]})`);
  const s2 = createSimulation(zoneScene({ strength: 9.81, dirX: 1, dirY: 0 }));
  s2.throwGrenade([4, 3, 6], [0, 0, 0], 8e5, 50);
  for (let t = 0; t < 0.5; t += 0.05) s2.step(0.05);
  const q = s2.world.projectiles[0];
  assert.ok(q.p[0] > 4.8 && Math.abs(q.p[1] - 3) < 0.05, `pulled along x (${q.p})`);
});

test('hot gas rises against the pull: sideways in a sideways zone, none in a weightless one', () => {
  const burner = [{ type: 'burner', params: { power: 20000, flameRadius: 0.15, flameHeight: 0.5 }, x: 6, z: 6, ignite: true }];
  const run = (zone) => {
    const sim = createSimulation(zoneScene(zone, burner));
    for (let t = 0; t < 6; t += 0.1) sim.step(0.1);
    const w = sim.world;
    let vx = 0, vy = 0, n = 0;
    for (let a = 0; a < w.NA; a++) if (w.airT[a] > 60) (vx += w.vx[a]), (vy += w.vy[a]), n++;
    return { vx: vx / n, vy: vy / n, n };
  };
  const plain = run(null);
  assert.ok(plain.vy > 0.3 && Math.abs(plain.vx) < plain.vy, `up as ever (${JSON.stringify(plain)})`);
  const side = run({ strength: 9.81, dirX: 1, dirY: 0 });
  assert.ok(side.vx < -0.3 && side.vx < -Math.abs(side.vy), `rises towards -x, against the pull (${JSON.stringify(side)})`);
  const none = run({ strength: 0 });
  assert.ok(Math.abs(none.vy) < plain.vy * 0.3, `no rise weightless (${JSON.stringify(none)})`);
});

test('sand lifts at less wind in light gravity', () => {
  assert.equal(sandFlux(0.15, 0), 0);
  assert.ok(sandFlux(0.15, 0, 1.62) > 0);
});

test('no zone: nothing of it is made, every path the plain one', () => {
  const sim = createSimulation(zoneScene(null, [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 6, z: 6 }]));
  for (let t = 0; t < 1; t += 0.05) sim.step(0.05);
  const w = sim.world;
  assert.equal(w.zoneAir, undefined);
  assert.equal(w.gravityZones, undefined);
  assert.equal(w.enemies[0].gravGait, undefined);
  assert.equal(w.enemies[0].timeRate, undefined);
  assert.ok(!w.waterDrops?.length && !w.globes?.length);
});
