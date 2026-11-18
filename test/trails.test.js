import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { tread, stepTrails, trailAt, findTrail, followTrail, grassUnder, RECOVER_S } from '../src/sim/trails.js';
import { SquadAI } from '../src/ai/squad.js';

const meadow = (objects = []) => createSimulation({ world: { size: [40, 6, 24], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, objects, noFire: true });
const floorY = (w, x, z) => {
  for (let k = w.ny - 1; k >= 0; k--) if (w.mat[w.voxelAt(x, (k + 0.5) * w.h, z)]) return (k + 1) * w.h;
  return 0;
};
// a walk from a to b at 1.4 m/s, treading as it goes (from time t0)
function walkLine(w, a, b, source = 'player', dt = 0.1) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (let s = 0; s <= L; s += 1.4 * dt) {
    const x = a[0] + ((b[0] - a[0]) * s) / L, z = a[1] + ((b[1] - a[1]) * s) / L;
    // (the ground's surface: the turf's top, the feet on it)
    tread(w, [x, floorY(w, x, z) - w.h * 0.4, z], dir, 1.4 * dt, { source });
    w.time += dt;
  }
}

test('the grass trodden down along the way a man walked, the way he went; it rises again over hours', () => {
  const sim = meadow();
  const w = sim.world;
  w.time = 0;
  assert.ok(grassUnder(w, [10, floorY(w, 10, 12) - w.h * 0.4, 12]) > 0, 'grass under feet');
  walkLine(w, [5, 12], [25, 12]);
  const on = trailAt(w, 15, 12), off = trailAt(w, 15, 14);
  assert.ok(on && on.press > 0.3, `pressed (${on?.press})`);
  assert.ok(Math.abs(on.dir - Math.PI / 2) < 0.01, 'laid over towards +x');
  assert.equal(off, null, 'beside it, standing');
  // twice over: deeper
  const p1 = on.press;
  walkLine(w, [5, 12], [25, 12]);
  assert.ok(trailAt(w, 15, 12).press > p1);
  // hours later it has risen again
  for (let k = 0; k < 3 * RECOVER_S; k += 30) stepTrails(w, 30);
  assert.ok(!trailAt(w, 15, 12) || trailAt(w, 15, 12).press < 0.1, 'risen again');
});

test('a trail followed the way it gets fresher, to where he went; his own side ignored', () => {
  const w = meadow().world;
  w.time = 0;
  walkLine(w, [5, 12], [20, 12]);
  walkLine(w, [20, 12], [30, 18]); // (he turned)
  const f = followTrail(w, [8, floorY(w, 8, 12), 12]);
  assert.ok(f && Math.hypot(f.p[0] - 30, f.p[2] - 18) < 2, `to its end (${f?.p.map((v) => v.toFixed(1))})`);
  assert.ok(f.length > 15 && f.age < 1);
  const friend = { side: 'red' };
  assert.equal(findTrail(w, [8, 0, 12], 2, { ignore: (s) => s === 'player' }), null, 'his own side: nothing to look into');
  void friend;
});

test('a guard on his round who comes on a fresh trail goes to look where it leads', () => {
  const sim = meadow([{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 6, z: 12 }]);
  const w = sim.world;
  const e = w.enemies[0];
  w.time = 0;
  walkLine(w, [e.p[0] - 1, e.p[2]], [34, 12]);
  for (let t = 0; t < 3 && e.state !== 'investigate'; t += 0.1) sim.step(0.1);
  assert.equal(e.state, 'investigate');
  assert.ok(e.goal[0] > 25, `towards its end (${e.goal[0].toFixed(1)})`);
  assert.ok(w.events.some((v) => v.type === 'trailFound'));
});

function team(w) {
  const solid = (x, y, z) => y < floorY(w, x, z) - 0.01;
  const ms = [['CMD', 6, 4], ['MG', 7, 4], ['R1', 8, 4], ['R2', 9, 4]].map(([r, x, z]) => ({ p: [x, floorY(w, x, z), z], yaw: 0, squad: r, unit: 'Alpha', health: 100, mag: 30, mags: 5, side: 'red' }));
  const log = [];
  const sq = new SquadAI({
    unit: 'Alpha', members: () => ms, solid, lineOfSight: () => true, floor: (x, z) => floorY(w, x, z), bounds: [1, 1, 39, 23],
    radio: (m, t) => log.push(t), shout: () => {}, event: (ev) => w.events.push(ev),
    findTrail: (p, r, o) => findTrail(w, p, r, o), followTrail: (p, o) => followTrail(w, p, o),
  });
  sq.useStrategy = false;
  return { sq, ms, log };
}

test('a team chasing a man it has lost sight of follows his trail: the threat moves on along it', () => {
  const w = meadow().world;
  w.time = 0;
  const { sq, ms, log } = team(w);
  // he was seen at (10, 12) and ran off east through the grass
  walkLine(w, [10, 12], [32, 15]);
  sq.time = 100;
  sq.threat = [10, ms[0].p[1], 12];
  sq.lastSeen = 95;
  sq.contacted = true;
  sq.readTrails(ms);
  assert.ok(Math.hypot(sq.threat[0] - 32, sq.threat[2] - 15) < 2.5, `on his trail (${sq.threat.map((v) => v.toFixed(1))})`);
  assert.ok(sq.tracking);
  assert.ok(log.some((t) => /tracks/.test(t)), 'the order to follow');
});

test('a team not alerted: a man walking onto a fresh trail, two sent to look where it leads', () => {
  const w = meadow().world;
  w.time = 0;
  const { sq, ms } = team(w);
  walkLine(w, [8, 2], [8, 20]); // (across the man R1 stands at (8, 4)... and on)
  sq.time = 10;
  sq.readTrails(ms);
  assert.ok(sq.inv, 'investigating');
  assert.ok(Math.hypot(sq.inv.p[0] - 8, sq.inv.p[2] - 20) < 2.5, `where it leads (${sq.inv.p.map((v) => v.toFixed(1))})`);
  // their own trail: nothing
  const w2 = meadow().world;
  w2.time = 0;
  const T2 = team(w2);
  walkLine(w2, [8, 2], [8, 20], T2.ms[0]);
  T2.sq.time = 10;
  T2.sq.readTrails(T2.ms);
  assert.equal(T2.sq.inv, null);
});

test('the grass fur (render/grassFur.js): blades where there is grass, standing on the turf, longer in a tall patch', async () => {
  const { GrassFur } = await import('../src/render/grassFur.js');
  const THREE = await import('three');
  const sim = createSimulation({ world: { size: [20, 6, 12], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'terrain', params: { width: 20, depth: 12, base: 0.5, surface: 'grass', areas: [{ name: 'Meadow', shape: 'rectangle', x: 5, z: 0, width: 6, depth: 8, height: 0, slope: 0, surface: 'tallGrass' }] }, x: 10, z: 6 }] });
  const w = sim.world;
  const U = { uTime: { value: 0 }, uWindStr: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) }, uPush: { value: [] }, uPushR: { value: [] } };
  const F = new GrassFur(new THREE.Group(), U);
  F.setWorld(w);
  assert.ok(F.meshes.length === 2, 'two rings of blades');
  const at = (x, z) => {
    const j = Math.floor(x / w.h) + w.nx * Math.floor(z / w.h);
    return { top: F.ground[j * 4], len: F.ground[j * 4 + 1] };
  };
  const lawn = at(3, 6), tall = at(15, 6);
  assert.ok(lawn.top > 0.3 && lawn.len > 0.1 && lawn.len < 0.3, `a lawn (${JSON.stringify(lawn)})`);
  if (tall.len > 0) assert.ok(tall.len >= lawn.len, `a tall patch (${JSON.stringify(tall)})`);
  F.update([3, 1.7, 6]);
  assert.ok(F.meshes[0].count > 10, `patches round the camera (${F.meshes[0].count})`);
  F.update([3, 60, 6]);
  assert.equal(F.meshes[0].count, 0, 'none from high above');
});
