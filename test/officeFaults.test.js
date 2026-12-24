/**
 * The office raid's faults (FEAT-242), each fixed in the engine and held here: a van's people in its cab (seen
 * through its windscreen), the film's men getting out by their doors (sim/occupants.js), and the rest below.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar } from '../src/sim/cars.js';
import { carShapeOf, cabSeat } from '../src/sim/carShape.js';
import { runOffice } from '../src/cinema/filmRuns.js';

test("a van's and a truck's front seats are in the cab, behind the windscreen; a car's where they were", () => {
  const van = newCar({ length: 5.4, width: 2, height: 2.3 });
  const S = carShapeOf(van);
  assert.equal(S.family, 'van');
  const d = van.seats.find((s) => s.drive);
  // (his head and shoulders through the side window and the windscreen: in front of the side window's back edge,
  // behind the windscreen's foot, his seated head over the belt)
  assert.ok(d.at[0] > S.side.x0f && d.at[0] < S.ws.foot[0], `the driver between the side window's back (${S.side.x0f.toFixed(2)}) and the windscreen (${S.ws.foot[0].toFixed(2)}): ${d.at[0].toFixed(2)}`);
  assert.ok(d.at[1] - 0.45 + 1.25 > S.belt + 0.25, 'his head well over the belt line');
  const truck = newCar({ length: 7, width: 2.4, height: 2.8, heavy: true });
  const T = carShapeOf(truck);
  assert.equal(T.family, 'truck');
  assert.ok(truck.seats[0].at[0] > T.cab.x0, 'a truck driver in its cab');
  const car = newCar({});
  assert.equal(cabSeat(car.spec, 0.85), null);
  assert.ok(Math.abs(car.seats[0].at[0] - (0.2 * car.spec.L - 0.85)) < 1e-9 && car.seats[0].at[1] === 0.48, "a car's seats as they were");
});

test('the office raid: the squad seated in the van as men in a car are, out by their doors once it stops, then on their way', () => {
  const seen = {};
  const R = runOffice({
    from: 'arrival', until: 'heliCall', onStep(I) {
      for (const id of ['b1', 'b2', 'b3', 'b4']) {
        const m = I.man(id);
        if (!m) continue;
        const S = (seen[id] ??= { inCar: false, alight: new Set(), walked: false });
        if (m.inCar) S.inCar = true;
        if (m.alighting) S.alight.add(m.alighting.phase);
        if (!m.alighting && !m.inCar && m.moving) S.walked = true;
      }
    },
  });
  for (const id of ['b1', 'b2', 'b3', 'b4']) {
    assert.ok(seen[id].inCar, `${id} seated in the van (inCar: drawn in his seat)`);
    assert.ok(seen[id].alight.has('open') && seen[id].alight.has('out'), `${id} got out by his door (${[...seen[id].alight]})`);
    assert.ok(seen[id].walked, `${id} walked on once out`);
    assert.ok(R.I.saw(`out:${id}`), `out:${id}`);
  }
});

test("a helicopter's door gun and its gunner kept in while its door is shut; out at it once the door is open", async () => {
  const { Helicopter, gunStowed, GUN_STOWED } = await import('../src/ai/helicopter.js');
  const world = { time: 0, events: [], noises: [], enemies: [], ropes: [] };
  const sim = { world, solid: (x, y) => y < 0 };
  const h = new Helicopter({ p: [0, 30, 0], lz: [0, 0, 0], seed: 5, doorGuns: 'both', soldiers: 6 }, { sim, world, addCrew: (e) => world.enemies.push(e) });
  const gunners = h.crew.filter((e) => h.seats[e.seat].role === 'gunner');
  assert.equal(gunners.length, 2);
  h.doors = { L: 0, R: 0 };
  h.placeCrew();
  assert.ok(gunStowed(h, 'L') && gunStowed(h, 'R'), 'the guns swung in');
  for (const e of gunners) assert.equal(e.anim, 'deskSit', 'the gunner sat by his gun, rifle slung');
  // (stowed: the barrel along the cabin wall, nothing out across the door)
  assert.ok(Math.abs(GUN_STOWED[2]) < 1e-9 && GUN_STOWED[0] < 0);
  h.doors = { L: 1, R: 1 };
  h.placeCrew();
  assert.ok(!gunStowed(h, 'L'));
  for (const e of gunners) assert.equal(e.anim, 'aim', 'at his gun');
});
