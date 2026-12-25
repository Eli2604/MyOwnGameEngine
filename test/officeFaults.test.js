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
import { giveWay, muzzleBlocked, AIM_LOWERED } from '../src/ai/giveWay.js';
import { FilmDirector } from '../src/cinema/filmDirector.js';
import { startThrown, stepThrown, flatAfter } from '../src/ai/thrown.js';
import { PhysicsWorld, VoxelGridCollider } from '../src/physics/index.js';
import { createRagdoll, rigRagdoll, unstick } from '../src/physics/ragdoll.js';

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
    // (out step by step since FEAT-328: the door opened, then his step out of it; 'out' was the one phase before)
    assert.ok(seen[id].alight.has('open') && seen[id].alight.has('step'), `${id} got out by his door (${[...seen[id].alight]})`);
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

test("a laser designator's beam: never a hard line; a soft glow by the air's particles (smoke, dust, fog, rain, haze), none in clear air (FEAT-268 (8))", async () => {
  const { beamScatter, beamMotes, LASER_GLOW } = await import('../src/render/soldierFx.js');
  assert.equal(beamScatter(0, 0), 0, 'clear air: nothing of it, the dot alone');
  const haze = beamScatter(0.3, 0), fog = beamScatter(1, 0), rain = beamScatter(0, 0, 10), dust = beamScatter(0, 0, 0, 0.5), smoke = beamScatter(0, 0.5);
  assert.ok(haze > 0 && haze < 0.2, 'a haze (the office raid: 0.14-0.3): a faint glow, ' + haze.toFixed(3));
  assert.ok(fog > haze && fog < smoke, 'a thick fog: more than a haze, less than smoke');
  assert.ok(rain > 0 && rain <= LASER_GLOW.air.rainMost, 'rain: a faint glow');
  assert.ok(dust > rain && smoke > 0.5, 'dust and smoke: seen most');
  assert.ok(beamScatter(1, 1, 50, 1) <= LASER_GLOW.air.most, 'capped');
  // the dust drifting through the light: patches within its contrast, moving with time
  const at = (t) => beamMotes(1.3, 2.1, 0.7, t, true);
  const lo = 1 - LASER_GLOW.motes.contrast;
  for (const t of [0, 0.5, 1, 2.5]) assert.ok(at(t) >= lo - 1e-9 && at(t) <= 1 + 1e-9);
  assert.ok(Math.abs(at(0) - at(1.5)) > 1e-3, 'it drifts');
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

test('a man walking his way steers round one standing in it, follows one walking on ahead, and does not aim his rifle into a wall', () => {
  const me = { p: [0, 0, 0], speed: 1.4 };
  const stander = { p: [0.6, 0, 0.05] };
  const u = giveWay(me, [1, 0], [me, stander], 5);
  assert.ok(Math.abs(u[1]) > 0.3 && u[1] < 0, `round him, on the side he is not (${u.map((v) => v.toFixed(2))})`);
  assert.ok(u[0] > 0, 'still on his way');
  // the side he would pass on blocked: the other side
  const v = giveWay(me, [1, 0], [me, stander], 5, (q) => q[1] > 0);
  assert.ok(v[1] > 0.3, 'round him the other way when that side is blocked');
  // one walking on ahead the same way: no weaving, held back to a gap
  const leader = { p: [0.55, 0, 0], moving: true, yaw: Math.PI / 2, speed: 1.4 };
  const f = giveWay(me, [1, 0], [me, leader], 5);
  assert.ok(Math.abs(f[1]) < 0.05 && f.slow < 0.5, `a file behind him (${f.slow})`);
  // one standing where he is going: his place, he goes there
  assert.deepEqual([...giveWay(me, [1, 0], [me, stander], 0.62)].slice(0, 2), [1, 0]);
  // the rifle: a wall half a metre in front of him
  const w = new World({ size: [4, 3, 4], h: 0.25, ambient: 20 });
  for (let y = 1; y < 10; y++) for (let z = 0; z < w.nz; z++) w.setVoxel(w.idx(10, y, z), MAT.brick);
  assert.ok(muzzleBlocked(w, [2.0, 0, 2], Math.PI / 2, true), 'crouched facing the wall half a metre off: the barrel would be in it');
  assert.ok(!muzzleBlocked(w, [2.0, 0, 2], -Math.PI / 2, true), 'facing away: clear');
  assert.ok(!muzzleBlocked(w, [1.0, 0, 2], Math.PI / 2, false), 'a metre and a half off: clear');
  assert.equal(AIM_LOWERED.crouchAim, 'crouch');
  // the film's man: standing aiming at the wall he holds it lowered
  const I = Object.create(FilmDirector.prototype);
  I.sim = () => ({ world: w });
  I.magic = false;
  const e = { p: [2.0, 0, 2], yaw: Math.PI / 2, anim: 'crouchAim' };
  I.placeOne({ e, path: [], anim: 'crouchAim', delay: 0, walked: 0 }, 0.1);
  assert.equal(e.anim, 'crouch');
});

test('a man thrown hard over the hip turns over onto his back and no further: not head over heels through the air', () => {
  assert.equal(flatAfter(0.75 * Math.PI, 5), 1.5 * Math.PI);
  assert.equal(flatAfter(0.35 * Math.PI, 3), 0.5 * Math.PI);
  for (const power of [1, 1.45, 2]) {
    const m = { p: [0, 0, 0], yaw: 0, health: 100 };
    startThrown(m, 'hipThrow', [0, 1], 0, { power });
    const host = { solid: () => false, floor: () => 0 };
    let most = 0;
    for (let t = 0; t < 4 && m.thrown; t += 1 / 30) {
      stepThrown(m, 1 / 30, host, t);
      if (m.thrown?.phase === 'air') most = Math.max(most, m.thrown.tilt);
    }
    assert.ok(most <= 1.5 * Math.PI + 1e-9 && most > 1.2 * Math.PI, `power ${power}: turned ${(most / Math.PI).toFixed(2)} π in the air`);
  }
});

test("a man put to sit at a desk sits on its chair, facing the desk, not in the desk; up off it when he is sent on", () => {
  const chair = { p: [27.125, 1.062, 20.105], facing: [0, 0, -1] };
  const w = { seats: [chair], mat: null };
  const I = Object.create(FilmDirector.prototype);
  I.sim = () => ({ world: w });
  const c = { e: { p: [0, 0, 0], yaw: 0 }, path: [], delay: 0, walked: 0 };
  I.person = () => c;
  I.put('monitors', [27, 0.5, 19.7], { anim: 'deskSit', face: [27, 1.9, 18] });
  assert.equal(c.e.seated, chair, 'on the chair by where he was put');
  assert.equal(chair.by, c.e);
  assert.deepEqual(c.e.p.map((v) => +v.toFixed(3)), [27.125, 0.592, 20.105], 'his hips on its seat');
  assert.ok(Math.abs(Math.abs(c.e.yaw) - Math.PI) < 1e-9, 'facing the desk, the chair\'s way');
  I.walk('monitors', [[25.5, 0.5, 17.3]]);
  assert.equal(c.e.seated, null, 'up off it to go');
  assert.equal(chair.by, null, 'the chair free again');
  // nothing to sit on near: put where he is put, as before
  w.seats = [];
  I.put('monitors', [27, 0.5, 19.7], { anim: 'deskSit' });
  assert.deepEqual(c.e.p, [27, 0.5, 19.7]);
});

test("a dead man's ragdoll posed partly in the floor is lifted out of it: it comes to rest on it, not twitching for ever nor through it", () => {
  // an upper floor half a metre thick (3.5 to 4 m), air under it
  const C = new VoxelGridCollider({ h: 0.25, nx: 40, ny: 30, nz: 40, solid: (x, y) => y === 14 || y === 15, material: () => 0 });
  const spec = rigRagdoll('human');
  const s = Math.SQRT1_2;
  for (const sunk of [0.3, 0.45]) {
    const w = new PhysicsWorld({ collider: C });
    // lying along x, his middle a hand under the floor's top
    const rd = createRagdoll(w, spec, { pose: (b) => { const r = spec.rest[b]; return { position: [5 + r[1] - 0.9, 4.15 - sunk + r[2], 5 + r[0]], quaternion: [0, 0, s, s] }; } });
    for (let i = 0; i < 600; i++) w.step(1 / 60);
    const hips = rd.bones().get('hips').position[1];
    assert.ok(hips > 4 && hips < 4.4, `sunk ${sunk} m: on the floor (hips at ${hips.toFixed(2)})`);
    assert.ok(rd.atRest(), `sunk ${sunk} m: at rest (fastest part ${rd.maxSpeed().toFixed(2)} m/s)`);
  }
  // one only touching it: left where it is
  assert.deepEqual(unstick(C, [{ shape: { type: 'sphere', r: 0.1 }, pos: [5, 4.05, 5] }]), [0, 0, 0]);
});
