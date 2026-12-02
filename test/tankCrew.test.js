import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { CREW, hatchOpen, hatchPoint, commanderSeat, tankTargets } from '../src/ai/tankCrew.js';
import { tankHatchPose, CAR_WORK } from '../src/operator/rig.js';

// A tank's crew at war (ai/tankCrew.js): the commander looks, the gunner lays and fires, the
// driver halts for the shot or drives to where the enemy was; the commander up in his hatch; the
// voxel turret and gun turned with the drawn ones (sim/tankTurret.js).

/** Open flat ground (h 1), a blue tank with a crew of two at x 20, and what else is asked for. */
function field(objects, size = [360, 8, 40]) {
  const sim = createSimulation({ world: { size, h: 1, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'tank', params: { side: 'blue', crewMen: 2 }, x: 20, z: 20, y: 'auto' }, ...objects] });
  sim.step(sim.dt);
  return sim;
}
const run = (sim, s, each) => {
  for (let k = 0; k < Math.round(s / sim.dt); k++) {
    sim.step(sim.dt);
    if (each?.() === true) return true;
  }
  return false;
};

test('a crewed tank finds a hostile tank, lays on it with the rod and knocks it out (a broadside at 300 m)', () => {
  const sim = field([{ type: 'tank', params: { side: 'red' }, x: 320, z: 22, y: 'auto', rotation: 90 }]);
  const w = sim.world;
  const [blue, red] = w.cars;
  assert.equal(tankTargets(sim, blue).length, 1, 'the red tank (marked red, empty) is a target');
  const seen = new Set();
  let laidAtShot = null;
  const done = run(sim, 25, () => {
    for (const e of w.events) seen.add(e.type);
    if (blue.td.fired && !laidAtShot) laidAtShot = { turret: blue.td.turret, el: blue.td.gunEl };
    return !!(red.dead || red.armsWreck);
  });
  assert.ok(seen.has('tankTarget'), 'it picked the target');
  assert.ok(seen.has('tankEngage'), 'and fired on it');
  assert.ok(done, `knocked out after ${blue.td.fired} rounds`);
  assert.ok(w.tankShots.every((s) => s.kind === 'apfsds'), 'armour: the rod');
  assert.ok(Math.abs(laidAtShot.turret - Math.atan2(-2, 300)) < 0.02, `laid on it (turret ${laidAtShot.turret.toFixed(3)})`);
  run(sim, 1);
  assert.ok(w.events.some((e) => e.type === 'tankKill') || blue.td.crew.kills > 0, 'it saw it go');
  assert.equal(blue.td.crew.target, null, 'and looks for the next');
});

test('a hostile tank behind a wall is not seen; one of its own side is never a target', () => {
  const sim = field([
    { type: 'tank', params: { side: 'red' }, x: 120, z: 20, y: 'auto' },
    { type: 'wall', params: { length: 10, height: 4, thickness: 1, material: 'concrete' }, x: 100, z: 20, y: 'auto', rotation: 90 },
    { type: 'tank', params: { side: 'blue' }, x: 60, z: 34, y: 'auto' },
  ]);
  const blue = sim.world.cars[0];
  run(sim, 4);
  assert.equal(blue.td.crew?.target ?? null, null, 'nothing in sight');
  assert.equal(blue.td.fired, 0, 'no shot');
});

test('the short halt: on the move at long range the driver stops for the shot, then drives on', () => {
  const sim = field([{ type: 'tank', params: { side: 'red' }, x: 330, z: 30, y: 'auto', rotation: 90 }]);
  const w = sim.world;
  const blue = w.cars[0];
  blue.lap = { i: 0, points: [{ x: 120, z: 12, speed: 8, radius: 5 }, { x: 20, z: 12, speed: 8, radius: 5 }] };
  let atShot = null, halted = false, maxU = 0;
  run(sim, 30, () => {
    maxU = Math.max(maxU, Math.abs(blue.u ?? 0));
    if (blue.halt && blue.t < blue.halt) halted = true;
    if (blue.td.fired && !atShot) atShot = { u: Math.abs(blue.u ?? 0), R: Math.hypot(330 - blue.x, 30 - blue.z) };
    return !!atShot;
  });
  assert.ok(maxU > 3, `it drove (${maxU.toFixed(1)} m/s)`);
  assert.ok(atShot, 'it fired');
  assert.ok(atShot.R > CREW.haltAbove, `at ${atShot.R.toFixed(0)} m`);
  assert.ok(halted && atShot.u < 1, `halted for it (${atShot.u.toFixed(2)} m/s at the shot)`);
  run(sim, CREW.halt + 4);
  assert.ok(Math.abs(blue.u) > 1 || blue.lap.i > 1, 'and on again');
});

test('no route of its own: it drives to where it last saw the enemy', () => {
  const sim = field([]);
  const blue = sim.world.cars[0];
  const K = (blue.td.crew = { scanT: 9, target: null, seen: [200, 1, 20], seenT: sim.world.time - 5, shots: 0, kills: 0, advancing: false });
  // (on its tracks now, PLAN3 DC: it gets within 150 m of the place in under 6 s; seen moving up on the way)
  let moving = false;
  run(sim, 6, () => void (moving ||= K.advancing && !!blue.drive));
  assert.ok(moving, 'moving up');
  assert.ok(blue.drive && Math.abs(blue.drive.target[0] - 200) < 1, 'to where it was seen');
  assert.ok(blue.x > 24, `on its way (${blue.x.toFixed(1)})`);
});

test('the commander stands in his open hatch, turned with the turret; shot at, he goes down inside', () => {
  const sim = field([]);
  const w = sim.world;
  const c = w.cars[0];
  const s = commanderSeat(c);
  const m = s.who;
  assert.ok(m && !s.drive, 'the second man is the commander');
  assert.ok(hatchOpen(c), 'his hatch open');
  run(sim, 0.4);
  assert.equal(m.anim, 'tankHatch');
  assert.ok(CAR_WORK.tankHatch, 'a seated clip (drawn turned with the car)');
  assert.ok(m.p[1] > c.y + 1.5 && m.p[1] < c.y + 2.0, `his feet inside the turret, the rim at his waist (${(m.p[1] - c.y).toFixed(2)} m)`);
  const p0 = m.p.slice();
  run(sim, 3); // (its gunner sweeping his sector: the turret round 45°)
  const H = hatchPoint(c);
  assert.ok(Math.hypot(m.p[0] - H.p[0], m.p[2] - H.p[2]) < 0.05 && Math.hypot(m.p[0] - p0[0], m.p[2] - p0[2]) > 0.4, 'carried round with the turret');
  // a hit on the tank: down he goes, the hatch shut, for a while
  c.lastHit = { p: [c.x + 3, c.y + 1, c.z], n: [1, 0, 0], v: 5, t: c.t };
  run(sim, 0.4);
  assert.ok(!hatchOpen(c), 'buttoned up');
  assert.notEqual(m.anim, 'tankHatch');
  run(sim, CREW.button + 1);
  assert.ok(hatchOpen(c), 'and up again after');
  // the clip: standing, the hands on the rim (or the binoculars), the head turning
  const a = tankHatchPose(0.1), b = tankHatchPose(0.35);
  assert.ok(Math.abs(a.head[1] - b.head[1]) > 0.1, 'looking round');
});

test('the voxel turret and gun turn with the drawn ones', () => {
  const sim = createSimulation({ world: { size: [30, 6, 30], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'tank', params: {}, x: 12, z: 15, y: 'auto' }] });
  sim.step(sim.dt);
  const w = sim.world, c = w.cars[0];
  assert.ok(c.turretBody?.n > 100 && c.gunBody?.n > 5, 'its turret and gun bodies of their own');
  const count = (fn) => {
    let n = 0;
    for (let i = 0; i < w.mat.length; i++) {
      if (!w.mat[i] || w.owner[i] !== c.owner) continue;
      const [x, y, z] = w.coords(i);
      if (fn((x + 0.5) * w.h, (y + 0.5) * w.h, (z + 0.5) * w.h)) n++;
    }
    return n;
  };
  const ahead = () => count((x, y, z) => y > c.y + 1.9 && x > c.x + 3 && Math.abs(z - c.z) < 1);
  const left = () => count((x, y, z) => y > c.y + 1.9 && z < c.z - 3 && Math.abs(x - c.x + 0.35) < 1.2);
  const n0 = count(() => true);
  assert.ok(ahead() > 5 && left() === 0, 'the gun ahead');
  c.td.lay = { yaw: Math.PI / 2, el: 0.1 };
  for (let k = 0; k < Math.round(4 / sim.dt); k++) sim.step(sim.dt);
  assert.ok(ahead() === 0 && left() > 5, `turned to its left: ${ahead()} voxels ahead, ${left()} to the left`);
  assert.ok(Math.abs(count(() => true) - n0) < n0 * 0.02, 'none lost');
});
