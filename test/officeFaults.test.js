/**
 * The office raid's faults (FEAT-242), each fixed in the engine and held here: a van's people in its cab (seen
 * through its windscreen), the film's men getting out by their doors (sim/occupants.js), and the rest below.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar } from '../src/sim/cars.js';
import { carShapeOf, cabSeat } from '../src/sim/carShape.js';
import { runOffice } from '../src/cinema/filmRuns.js';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { explode } from '../src/sim/explosions.js';
import { SHATTER } from '../src/sim/shatter.js';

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

test("a rappel rope under a man's weight: taut to his harness, and over the head of the window he swung in through, not through the wall", async () => {
  const { loadedRun } = await import('../src/ai/ropeLines.js');
  // a wall at x < 10 up to the roof at 8, a window through it from 3 to 5 m up (z 4..6)
  const solid = (x, y, z) => y < 0 || (x < 10 && x > 9.7 && y < 8 && !(y > 3 && y < 5 && z > 4 && z < 6)) || (x <= 9.7 && y < 8 && (y < 3 || y > 7.7));
  const sim = { solid };
  const rope = { top: [10, 8, 5], out: [1, 0] };
  const e = [10.03, 8.03, 5];
  // out in front of the wall: the straight way
  const p = [10.56, 4.5, 5];
  assert.ok(Math.abs(loadedRun(sim, rope, e, p) - Math.hypot(0.53, 3.53)) < 1e-9);
  // swung in through the window: down the face to its head, then in under it
  const q = [9.4, 4.4, 5];
  const run = loadedRun(sim, rope, e, q);
  const head = [10.03, 5, 5];
  const want = Math.hypot(e[0] - head[0], e[1] - head[1]) + Math.hypot(q[0] - head[0], q[1] - head[1]);
  assert.ok(Math.abs(run - want) < 0.06, `over the lintel: ${run.toFixed(2)} (≈ ${want.toFixed(2)}; straight ${Math.hypot(e[0] - q[0], e[1] - q[1]).toFixed(2)})`);
});

test("a helicopter's fast ropes are thrown out and pay out to the ground; nobody goes down them before they are there", async () => {
  const { Helicopter, HELI } = await import('../src/ai/helicopter.js');
  const { stepRopes } = await import('../src/ai/rope.js');
  const { stepLines } = await import('../src/sim/lines.js');
  const world = { time: 0, events: [], noises: [], enemies: [], ropes: [], eye: [0, 5, 0] };
  const sim = { world, solid: (x, y) => y < 0 };
  const h = new Helicopter({ p: [0, 12, 0], lz: [0, 0, 0], seed: 5, soldiers: 4, doorGuns: 'none', hoverAlt: 12, ropeLength: 16 }, { sim, world, addCrew: (e) => world.enemies.push(e) });
  h.v = [0, 0, 0];
  h.p = [0, 12, 0]; // (over the ground at 0: its doors 14.3 m up)
  h.doors = { L: 1, R: 1 };
  h.deployRopes();
  stepRopes(sim, 1 / 60);
  const r = h.ropes[0];
  assert.ok(r.payOut && r.line, 'a rope thrown out');
  const low = () => Math.min(...Array.from({ length: r.line.n }, (_, k) => r.line.x[k * 3 + 1]));
  assert.ok(low() > r.top[1] - 1.5, `at first all of it is at the door (its lowest ${low().toFixed(2)}, the door ${r.top[1].toFixed(2)})`);
  for (let i = 0; i < 300; i++) {
    world.time += 1 / 60;
    stepRopes(sim, 1 / 60);
    stepLines(sim, 1 / 60);
  }
  assert.ok(low() < 0.3, `paid out to the ground: ${low().toFixed(2)}`);
  assert.ok(HELI.ropePayOut >= 2, 'the men wait for it (heli.rig.json heli.ropePayOut)');
});

test('a wound bleeds from where it is now: standing where it went in; lying, near the floor; on a ragdoll, its bone', async () => {
  const { woundPoint, LYING_WOUND } = await import('../src/sim/wounds.js');
  const s = { zone: 'torso', at: [0.1, 1.3, 0] };
  const e = { p: [5, 4, 5] };
  assert.deepEqual(woundPoint(e, s), [5.1, 5.3, 5], 'standing: where it went in');
  e.dead = true;
  const q = woundPoint(e, s);
  assert.ok(q[1] <= 4 + LYING_WOUND + 1e-9, `dead on the floor: the drops start at his body, not ${q[1].toFixed(2)} m up`);
  e.body = { bones: { spine: { p: [6, 4.15, 5.5], q: [0, 0, 0, 1] } } };
  assert.deepEqual(woundPoint(e, s), [6, 4.15, 5.5], 'a ragdoll: its bone');
});

test("a laser designator's beam: a dot only in clear air, rain and the dark; a line through smoke or dust, a trace in a thick fog", async () => {
  const { beamScatter } = await import('../src/render/soldierFx.js');
  assert.equal(beamScatter(0, 0), 0, 'clear air: no beam');
  assert.equal(beamScatter(0.3, 0), 0, 'a light mist (the office raid: 0.14-0.3): no beam');
  assert.ok(beamScatter(0, 0.5) > 0.5, 'through smoke: seen');
  assert.ok(beamScatter(1, 0) > 0 && beamScatter(1, 0) < 0.3, 'a thick fog: a faint trace');
});

test('a breaching charge at coarse voxels: the door flies as bits of a few centimetres, no 25 cm cube thrown, none put back', () => {
  const blow = (h) => {
    const w = new World({ size: [6, 3, 4], h, ambient: 20 });
    for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.stone, { anchored: true });
    const x = Math.floor(3 / h);
    for (let y = 1; y < Math.floor(2.2 / h); y++) for (let z = Math.floor(1.5 / h); z < Math.floor(2.5 / h); z++) w.setVoxel(w.idx(x, y, z), MAT.wood);
    w.rebuildLists();
    const sim = new Simulation(w, defaultWeather());
    const before = w.solidCount;
    explode(sim, [x * h + h / 2 - 0.1, 1.2, 2], 0.05 * 5e6, { name: 'C4', cased: false });
    const thrown = w.debris.filter((d) => !d.dust && !d.chip);
    return { w, sim, before, thrown };
  };
  const { w, sim, before, thrown } = blow(0.25);
  assert.ok(thrown.length > 10, `the door blown out (${thrown.length} pieces)`);
  assert.ok(thrown.every((d) => d.bit && d.clod && d.size <= SHATTER.size[1] * 0.25 + 1e-9), 'every piece a bit of a few centimetres');
  for (let k = 0; k < 400 && w.debris.length; k++) sim.step(sim.dt);
  w.rebuildLists();
  assert.ok(w.solidCount < before, 'the hole stays: the bits are not put back as blocks');
  // fine voxels fly as they are
  const fine = blow(0.1);
  assert.ok(fine.thrown.some((d) => !d.bit), 'at 10 cm the voxels themselves fly');
});
