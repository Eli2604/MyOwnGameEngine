// FEAT-475, WP-FALKLANDS2: groups that cross zones (src/sim/groupCrossing.js): a placed group's member past his world's
// edge onto the next zone's ground handed to that zone's world, his points and his patrol moved into its frame; the
// movie's patrol route on into the next zone when the way is dry land (geoCast.js castGroups cross, overLand).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryGroups, pastEdge, shiftMember, GROUP_CROSSING } from '../src/sim/groupCrossing.js';

const P = GROUP_CROSSING.past;
function twoZones() {
  // (zone A 0..100 m, zone B east of it: its origin 100 m on, so a point x in A's frame is x − 100 in B's)
  const B = { name: 'B', size: [100, 20, 100], time: 5, enemies: [], animals: [], dogs: [], events: [] };
  const A = { name: 'A', size: [100, 20, 100], time: 5, enemies: [], animals: [], dogs: [], events: [] };
  A.beyondBuilt = (x, z) => (x > 100 && z >= 0 && z <= 100 ? { name: 'B', world: B, d: [100, 0, 0] } : null);
  return { A, B };
}

test('past the edge: by more than the rules\' margin', () => {
  const w = { size: [100, 20, 100] };
  assert.equal(pastEdge(w, [100 + P / 2, 0, 50]), false);
  assert.equal(pastEdge(w, [100 + P + 0.01, 0, 50]), true);
  assert.equal(pastEdge(w, [50, 0, -P - 0.01]), true);
});

test('a patrol\'s man walked over into the next zone: handed to its world, his way moved into its frame', () => {
  const { A, B } = twoZones();
  const man = { name: 'Foot soldier', group: 'Garrison patrol', p: [100 + P + 0.2, 0, 40], area: { mode: 'route', corners: [[80, 0, 40], [140, 0, 40]] }, act: { goal: [130, 0, 40] } };
  const stay = { name: 'Foot soldier 2', group: 'Garrison patrol', p: [98, 0, 40] };
  const lone = { name: 'Guard', p: [130, 0, 40] };
  const dead = { name: 'Raider', group: 'Raiders', dead: true, p: [130, 0, 40] };
  A.enemies.push(man, stay, lone, dead);
  const sheep = { species: 'sheep', group: 'Sheep', p: [101 + P, 0, 10], home: [90, 0, 10] };
  A.animals.push(sheep);
  const out = carryGroups(A);
  assert.deepEqual(out.map((o) => o.group).sort(), ['Garrison patrol', 'Sheep']);
  assert.ok(!A.enemies.includes(man) && B.enemies.includes(man), 'in the next zone\'s world');
  assert.ok(Math.abs(man.p[0] - (P + 0.2)) < 1e-9, 'where he was, in its frame');
  assert.deepEqual(man.area.corners, [[-20, 0, 40], [40, 0, 40]], 'his patrol the same in the world');
  assert.deepEqual(man.act.goal, [30, 0, 40]);
  assert.ok(A.enemies.includes(stay), 'not past the edge: stays');
  assert.ok(A.enemies.includes(lone), 'of no group: stays (the walk\'s own border rules)');
  assert.ok(A.enemies.includes(dead), 'dead: stays');
  assert.ok(B.animals.includes(sheep) && Math.abs(sheep.home[0] + 10) < 1e-9);
  assert.ok(A.events.some((e) => e.type === 'groupCrossed' && e.to === 'B') && B.events.some((e) => e.type === 'groupCrossed'));
  // (checked every so often, not every step)
  const late = { name: 'x', group: 'Garrison patrol', p: [100 + P + 1, 0, 50] };
  A.enemies.push(late);
  assert.equal(carryGroups(A).length, 0, 'within its interval');
  A.time += GROUP_CROSSING.every;
  assert.equal(carryGroups(A).length, 1);
});

test('no zone built past the edge: he waits there', () => {
  const { A } = twoZones();
  A.beyondBuilt = () => null;
  const man = { name: 'm', group: 'g', p: [100 + P + 1, 0, 50] };
  A.enemies.push(man);
  assert.equal(carryGroups(A).length, 0);
  assert.ok(A.enemies.includes(man));
  assert.equal(carryGroups({ size: [1, 1, 1], enemies: [man] }).length, 0, 'a world not of places: nothing');
});

test('his points: the rules\' keys and nested lists, nothing else', () => {
  const m = shiftMember({ p: [5, 1, 5], home: [1, 0, 1], other: [9, 9, 9], area: { zone: [[0, 0, 0]] } }, [1, 0, 2]);
  assert.deepEqual(m.p, [4, 1, 3]);
  assert.deepEqual(m.home, [0, 0, -1]);
  assert.deepEqual(m.other, [9, 9, 9]);
  assert.deepEqual(m.area.zone, [[-1, 0, -2]]);
});
