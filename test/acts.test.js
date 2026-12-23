import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { c4Breach, sit, stand, seatNear, bind, cutFree, spearThrust, spearThrow, shootBow, laserCutAct } from '../src/sim/acts.js';
import { laserCut, cutEnergy } from '../src/sim/laserCutter.js';
import { MAT } from '../src/sim/materials.js';
import { NODES } from '../src/ai/skills.js';
import { bowTimes } from '../src/ai/archery.js';

function range(objects) {
  return createSimulation({ world: { size: [30, 6, 20], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 6, z: 10 }, ...objects], noFire: true });
}
const run = (sim, s) => {
  for (let k = 0; k < s / sim.dt; k++) sim.step(sim.dt);
};

test('C4: to the wall, pack off, the charge on, pack on, back to a safe distance, fired: the wall blown in', () => {
  const sim = range([{ type: 'wall', params: { length: 6, height: 2.5, thickness: 0.5, material: 'brick' }, x: 15, z: 10, y: 'auto', rotation: 90 }]);
  sim.step(sim.dt);
  const w = sim.world, e = w.enemies[0];
  const at = [14.75, 1.2, 10];
  const solidNear = () => {
    let n = 0;
    for (let x = 14.6; x < 15.3; x += 0.25) for (let y = 0.6; y < 1.9; y += 0.25) for (let z = 9.4; z < 10.7; z += 0.25) if (w.mat[Math.floor(x / w.h) + w.nx * (Math.floor(y / w.h) + w.ny * Math.floor(z / w.h))]) n++;
    return n;
  };
  const before = solidNear();
  c4Breach(sim, e, at, [-1, 0, 0]);
  const anims = new Set();
  let charged = false, far = 0;
  for (let k = 0; k < 40 / sim.dt && e.act; k++) {
    sim.step(sim.dt);
    anims.add(e.anim);
    if (w.charges?.length) charged = true;
    far = Math.max(far, Math.hypot(e.p[0] - at[0], e.p[2] - at[2]));
  }
  for (const a of ['dropPack', 'placeCharge', 'packOn', 'detonate']) assert.ok(anims.has(a), `he did: ${a}`);
  assert.ok(charged, 'the charge was on the wall');
  assert.ok(far > 9, `away at a safe distance (${far.toFixed(1)} m)`);
  assert.ok(!e.act && !e.actTask, 'done');
  run(sim, 1);
  assert.ok(solidNear() < before * 0.7, `the wall blown in (${before} → ${solidNear()} voxels)`);
  assert.ok(!e.dead, 'he lived');
  assert.ok(NODES.c4, 'a skill node');
});

test('sitting on a chair: the pack off first, then down; up again, the pack back on', () => {
  const sim = range([{ type: 'chair', params: { kind: 'wooden' }, x: 10, z: 10, y: 'auto' }]);
  sim.step(sim.dt);
  const w = sim.world, e = w.enemies[0];
  const s = seatNear(w, e.p, 10);
  assert.ok(s, 'a seat');
  sit(sim, e, s);
  const seen = new Set();
  for (let k = 0; k < 15 / sim.dt; k++) {
    sim.step(sim.dt);
    seen.add(e.anim);
  }
  assert.ok(seen.has('dropPack'), 'his pack off first');
  assert.equal(e.anim, 'sitChair');
  assert.equal(e.seated, s);
  assert.ok(Math.hypot(e.p[0] - s.p[0], e.p[2] - s.p[2]) < 0.1, 'on the seat');
  assert.equal(s.by, e, 'the seat taken');
  stand(sim, e);
  for (let k = 0; k < 6 / sim.dt; k++) sim.step(sim.dt);
  assert.equal(s.by, null);
  assert.equal(e.packOff, false, 'his pack on again');
  assert.ok(!e.actTask);
});

test('bound hands: no weapon, held still, a captive; cut free: himself again', () => {
  const sim = range([]);
  sim.step(sim.dt);
  const e = sim.world.enemies[0];
  const was = e.loadout;
  bind(sim, e, 'cord');
  run(sim, 2);
  assert.equal(e.bound, 'cord');
  assert.equal(e.loadout, 'unarmed');
  assert.equal(e.anim, 'boundIdle');
  assert.equal(e.state, 'captive');
  const p = e.p.slice();
  run(sim, 3);
  assert.ok(Math.hypot(e.p[0] - p[0], e.p[2] - p[2]) < 0.05, 'he stays where he is');
  assert.ok(cutFree(sim, e));
  assert.equal(e.bound, null);
  assert.equal(e.loadout, was);
  assert.ok(!e.actTask);
});

test('the laser cutter: wood cut through fast, steel slowly; a slot cut along a wooden wall', () => {
  const sim = range([
    { type: 'wall', params: { length: 2, height: 2, thickness: 0.25, material: 'concrete' }, x: 20, z: 4, y: 'auto' },
  ]);
  sim.step(sim.dt);
  const w = sim.world;
  // a voxel of oak and one of steel, the beam on each till it is through
  const iw = Math.floor(10 / w.h) + w.nx * (Math.floor(1 / w.h) + w.ny * Math.floor(16 / w.h));
  const is = Math.floor(12 / w.h) + w.nx * (Math.floor(1 / w.h) + w.ny * Math.floor(16 / w.h));
  w.setVoxel(iw, MAT.oak);
  w.setVoxel(is, MAT.steel);
  w.rebuildLists();
  const time = (i, x) => {
    let t = 0;
    while (w.mat[i] && t < 400) {
      laserCut(sim, [x, 1.1, 15], [x + 0.12, 1.12, 16.12], 0.1);
      t += 0.1;
    }
    return t;
  };
  const tw = time(iw, 10), ts = time(is, 12);
  assert.ok(!w.mat[iw] && !w.mat[is], 'both cut through');
  assert.ok(ts > 5 * tw, `steel slower (${ts.toFixed(1)} s) than oak (${tw.toFixed(1)} s)`);
  assert.ok(cutEnergy({ mat: [MAT.steel], h: 0.25 }, 0) > cutEnergy({ mat: [MAT.foam], h: 0.25 }, 0));
  // a man cutting a line along the concrete wall
  const e = w.enemies[0];
  const before = w.cutCount ?? 0;
  laserCutAct(sim, e, [19.4, 1.0, 3.9], [20.6, 1.0, 3.9], { n: [0, 0, -1], time: 25, power: 30000 });
  run(sim, 40);
  assert.ok((w.cutCount ?? 0) - before >= 3, `a slot (${(w.cutCount ?? 0) - before} voxels cut)`);
});

test('a spear and a bow: the thrust lands in reach, the spear and an arrow fly', () => {
  const sim = range([{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 7.5, z: 10 }]);
  sim.step(sim.dt);
  const [a, b] = sim.world.enemies;
  b.p = [a.p[0] + 1.8, a.p[1], a.p[2]];
  const h0 = b.health;
  spearThrust(sim, a, b);
  run(sim, 1.4);
  assert.ok(b.health < h0, `the thrust hurt him (${h0} → ${b.health})`);
  const n0 = sim.world.projectiles.length;
  spearThrow(sim, a, [a.p[0] + 12, a.p[1], a.p[2]]);
  run(sim, 1.4);
  assert.ok(sim.world.projectiles.length > n0, 'the spear in the air');
  assert.ok(sim.world.projectiles.some((g) => g.spear));
  const n1 = sim.world.projectiles.length;
  shootBow(sim, a, [a.p[0] + 20, a.p[1], a.p[2] + 2]);
  // (the bow off his back, nocked, drawn, held: the times in its rig file, ai/archery.js)
  run(sim, bowTimes().take + bowTimes().release + 0.3);
  assert.ok(sim.world.projectiles.length > n1, 'an arrow loosed');
});
