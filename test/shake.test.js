import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { stepShake, groundShakeAt, feels, cameraShake, airShakeAt, shakeBlast, shakeOf, ppvAt, lossOf, feltRange, waterAt, shakeView, SHAKE } from '../src/sim/shake.js';
import { airAt } from '../src/sim/airAt.js';
import { sightLine, hears } from '../src/ai/perception.js';
import { makeBoidSchool, stepBoidSchool } from '../src/sim/fishSchool.js';

const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sim = (w) => ({ world: w, rand: rng(3) });
const tank = (x, z, v = 8) => ({ x, y: 0, z, vx: v, vz: 0, spec: { mass: 62000, tracked: true } });

test('vibration falls off with distance, and further on rock than on sand', () => {
  const at = (ground) => {
    const w = { time: 0, groundKind: ground, cars: [tank(0, 0)] };
    stepShake(sim(w), 0.2);
    return (r) => groundShakeAt(w, [r, 0, 0]).ppv;
  };
  const soil = at('soil'), rock = at('rock'), sand = at('sand');
  assert.ok(soil(5) > soil(20) && soil(20) > soil(80) && soil(80) > soil(300), 'falls off with distance');
  assert.ok(soil(10) > 2 && soil(10) < 5, `a tank at 10 m: a few mm/s (${soil(10).toFixed(2)})`);
  assert.ok(rock(200) > soil(200) && soil(200) > sand(200), 'rock carries it furthest, sand least');
  assert.ok(rock(200) > 3 * sand(200));
  // the law itself: √(r0/r) spreading and the ground's loss
  assert.ok(Math.abs(ppvAt(1, 40, 0) - 0.5) < 1e-9);
  assert.ok(lossOf('rock', 12) < lossOf('soil', 12) && lossOf('soil', 12) < lossOf('mud', 12));
  assert.ok(feltRange(3, lossOf('rock', 12)) > feltRange(3, lossOf('sand', 12)));
  // a parked truck hardly; a light car not at all
  const w = { time: 0, cars: [{ x: 0, y: 0, z: 0, vx: 0, vz: 0, spec: { mass: 1400 } }] };
  stepShake(sim(w), 0.2);
  assert.equal(w.shake.src.length, 0);
});

test('a tank is felt (and its rumble heard) by a man who cannot see it', () => {
  const w = new World({ size: [200, 8, 12], h: 1 });
  for (let x = 0; x < 200; x++) for (let z = 0; z < 12; z++) w.setVoxel(w.idx(x, 0, z), MAT.soil);
  // a wall between: no line of sight
  for (let y = 1; y < 7; y++) for (let z = 0; z < 12; z++) w.setVoxel(w.idx(100, y, z), MAT.concrete);
  w.rebuildLists();
  w.time = 0;
  w.noises = [];
  w.cars = [tank(10, 6, 9)];
  stepShake(sim(w), 0.2);
  const man = { p: [170, 1, 6], kind: 'soldier' };
  const eye = [170, 1.6, 6];
  assert.equal(sightLine(w, eye, [10, 2, 6]).clear, false, 'the wall hides it');
  const f = feels(w, man.p);
  assert.ok(f, 'he feels it through the ground');
  assert.equal(f.kind, 'tank');
  assert.ok(Math.abs(f.p[0] - 10) < 1e-6, 'and which way it is');
  const n = w.noises.find((q) => q.kind === 'rumble');
  assert.ok(n && n.loud >= 160, `its rumble carries its felt range (${n?.loud.toFixed(0)} m)`);
  assert.ok(hears(man, n, { at: eye, walls: false, rand: () => 0.5 }), 'he hears it');
  // further off, or standing still, it is not
  w.cars[0].vx = 0;
  w.shake.gatherT = 1;
  stepShake(sim(w), 0.2);
  assert.equal(feels(w, [190, 1, 6]), null, 'an idling tank 180 m off is not felt');
  // the camera near it shakes, far off not
  w.cars[0].vx = 9;
  w.shake.gatherT = 1;
  stepShake(sim(w), 0.2);
  assert.ok(cameraShake(w, [14, 1.6, 6]) > 0.05 && cameraShake(w, [190, 1.6, 6]) === 0);
});

test("a rotor's wash pushes the air out in a ring along the ground, and blows spray off the water", () => {
  const heli = { p: [50, 10, 50], v: [0, 0, 0], omega: 1, mass: 5200, ground: () => 0 };
  const w = { time: 0, helis: [{ ai: heli }], sea: { level: 0 }, splashRings: [], splashFoam: [] };
  const s = sim(w);
  stepShake(s, 0.2);
  const src = w.shake.src[0];
  assert.equal(src.kind, 'heli');
  assert.ok(src.air.vi > 8 && src.air.vi < 14, `induced velocity √(mg/2ρA) (${src.air.vi.toFixed(1)})`);
  // out from under it, the same all round, weaker further out
  const ring = [0, 1, 2, 3, 4, 5].map((k) => {
    const a = (k / 6) * Math.PI * 2;
    const o = airShakeAt(w, [50 + Math.cos(a) * 14, 0.5, 50 + Math.sin(a) * 14], [0, 0, 0]);
    return { radial: o[0] * Math.cos(a) + o[2] * Math.sin(a), across: -o[0] * Math.sin(a) + o[2] * Math.cos(a) };
  });
  for (const r of ring) assert.ok(r.radial > 2 && Math.abs(r.across) < 1e-6, 'outward');
  assert.ok(Math.abs(ring[0].radial - ring[3].radial) < 1e-6, 'a ring');
  const far = airShakeAt(w, [50 + 40, 0.5, 50], [0, 0, 0]);
  assert.ok(far[0] > 0 && far[0] < ring[0].radial);
  const under = airShakeAt(w, [50, 5, 50], [0, 0, 0]);
  assert.ok(under[1] < -5, 'down under the disc');
  // higher up the wash at the ground is weaker
  heli.p[1] = 40;
  w.shake.gatherT = 1;
  stepShake(s, 0.2);
  const high = airShakeAt(w, [64, 0.5, 50], [0, 0, 0]);
  assert.ok(high[0] < ring[0].radial * 0.5);
  heli.p[1] = 10;
  w.shake.gatherT = 1;
  stepShake(s, 0.2);
  // airAt (sim/airAt.js) has it: the leaves, the sand, the rain feel it
  const o = airAt({ ...w, anx: 0, any: 0, anz: 0, ah: 1, shake: w.shake }, [64, 0.5, 50]);
  assert.ok(o.vx > 2);
  // over the sea: the spray ring, the ripples, the foam
  w.shake.gatherT = 1;
  stepShake(s, 0.2);
  const wash = w.shake.fx.find((f) => f.kind === 'wash');
  assert.ok(wash && wash.R > 8 && wash.U > 3, 'a ring of spray beyond the disc');
  assert.ok(w.splashRings.length >= 1 && w.splashFoam.length >= 1);
  // foliage and grass: the field's bends for the renderer
  const v = shakeView(w, [50, 2, 60]);
  assert.equal(v.push.length, 1);
  assert.ok(v.push[0][2] > 0.2 && v.push[0][3] > 16, 'a lean out to a reach of a few rotor radii');
});

test("a jet's low pass leaves a wake that bends the trees and a spray trail over the water", () => {
  const m = { p: [0, 20, 50], v: 220, h: 0, alive: true };
  const w = { time: 0, flights: [{ ai: { members: [m] } }], sea: { level: 0 } };
  const s = sim(w);
  for (let k = 0; k < 10; k++) {
    m.p[0] += 22;
    w.time += 0.1;
    w.shake && (w.shake.gatherT = 1);
    stepShake(s, 0.1);
  }
  const o = airShakeAt(w, [120, 2, 60], [0, 0, 0]);
  assert.ok(Math.hypot(o[0], o[2]) > 1 && o[1] < 0, 'down and out from its path');
  assert.ok(w.shake.fx.some((f) => f.kind === 'wash' && f.trail), 'a spray trail');
  // supersonic: the boom, and the windows rattled
  m.v = 400;
  w.windows = [{ origin: [m.p[0], 2, 60], panes: [] }];
  w.shake.gatherT = 1;
  w.time += 0.1;
  stepShake(s, 0.1);
  assert.ok(w.events?.some((e) => e.type === 'sonicBoom'));
  assert.ok(w.windows[0].rattle?.amp > 0);
});

test('a blast under water: the dome and the plume, the rings, the fish stunned within a radius', () => {
  const w = { time: 0, sea: { level: 0 }, marine: { schools: [] } };
  const R = rng(5);
  const near = makeBoidSchool('sardine', 60, [5, -4, 0], R, null);
  const far = makeBoidSchool('sardine', 60, [120, -4, 0], R, null);
  w.marine.schools.push(near, far);
  const b = shakeBlast(sim(w), [0, -3, 0], 4.6e7); // (a depth charge: ~10 kg of TNT)
  assert.ok(b.water);
  const kinds = w.shake.fx.map((f) => f.kind);
  assert.ok(kinds.includes('dome') && kinds.includes('plume'));
  const plume = w.shake.fx.find((f) => f.kind === 'plume');
  const dome = w.shake.fx.find((f) => f.kind === 'dome');
  assert.ok(plume.H > 5 && plume.delay > 0, `a column some metres high (${plume.H.toFixed(1)} m), after the dome`);
  assert.ok(dome.R > 2);
  assert.ok(w.splashRings.length >= 2 && w.splashFoam.length >= 1);
  assert.ok(b.stunned > 30, `the near school stunned (${b.stunned})`);
  assert.ok(!far.stun || far.stun.every((t) => t === 0), 'the far one not');
  assert.ok(b.stunR > 8 && b.stunR < 40);
  // stunned fish drift up, still
  const y0 = near.pos[1];
  const env = { goal: near.c.slice(), obstacles: [], speed: 1, column: () => ({ bed: -30, surface: 0, depth: 30 }) };
  near.top.fill(0);
  near.bed.fill(-30);
  for (let k = 0; k < 20; k++) {
    w.time += 0.05;
    stepBoidSchool(w, near, 0.05, env);
  }
  assert.ok(near.pos[1] > y0 && near.pos[1] - y0 < 0.2, 'rising slowly');
  // on land, no splash
  const w2 = { time: 0 };
  const b2 = shakeBlast(sim(w2), [0, 0.5, 0], 4.6e6);
  assert.ok(!b2.water && !w2.shake.fx.length);
});

test('a blast near the shore sends waves up the beach', () => {
  const w = new World({ size: [60, 6, 20], h: 1 });
  // a beach rising out of the sea at x = 40
  for (let x = 0; x < 60; x++) for (let z = 0; z < 20; z++) for (let y = 0; y <= (x < 40 ? 0 : 2); y++) w.setVoxel(w.idx(x, y, z), MAT.beachSand);
  w.rebuildLists();
  w.sea = { level: 2.5 };
  w.time = 0;
  assert.ok(waterAt(w, 10, 10)?.sea && !waterAt(w, 50, 10));
  shakeBlast(sim(w), [20, 1.5, 10], 4.6e7);
  assert.ok(w.shake.surges.length >= 1, 'the waves headed for the shore');
  for (let k = 0; k < 120 && w.shake.surges.length; k++) {
    w.time += 0.25;
    stepShake(sim(w), 0.25);
  }
  assert.ok(w.events.some((e) => e.type === 'blastSurge' && e.pos[0] >= 39), 'they reach the beach');
});

test("a blast's wave across the ground: the grass flattened out from it, then springing back; loose things hop", () => {
  const w = { time: 0, loose: [{ p: [6, 0, 0], mass: 0.3 }, { p: [400, 0, 0], mass: 0.3 }] };
  shakeBlast(sim(w), [0, 0.3, 0], 4.6e6);
  w.time = 0.1;
  const v = shakeView(w, [0, 2, 10]);
  assert.ok(v.push[0][2] > 0.3, 'leaning out');
  w.time = 1.0;
  const back = shakeView(w, [0, 2, 10]).push[0][2];
  assert.ok(back < v.push[0][2], 'swinging back');
  const air = airShakeAt({ ...w, time: 10 / 343 + 0.01 }, [10, 1, 0], [0, 0, 0]);
  assert.ok(air[0] > 5, 'the wind behind the front, out from it');
  // the ground wave: at 6 m it arrives at once and throws the cup; at 400 m not
  w.time = 0.1;
  stepShake(sim(w), 0.2);
  assert.ok(w.loose[0].flying, 'the near cup hops');
  assert.ok(!w.loose[1].flying);
});

test('quiet costs nothing: no source, no change and no time', () => {
  const w = { time: 0, cars: [], helis: [], anx: 0, any: 0, anz: 0, ah: 1 };
  stepShake(sim(w), 0.1);
  assert.equal(w.shake.src.length, 0);
  const a = airAt(w, [1, 1, 1]);
  assert.equal(a.speed, 0);
  assert.equal(groundShakeAt(w, [0, 0, 0]).ppv, 0);
  assert.equal(cameraShake(w, [0, 0, 0]), 0);
  assert.equal(shakeView(w, [0, 0, 0]).push.length, 0);
  const t0 = performance.now();
  const o = {};
  const out = [0, 0, 0];
  for (let i = 0; i < 2e5; i++) {
    groundShakeAt(w, [i, 0, 0], o);
    airShakeAt(w, [i, 0, 0], out);
  }
  const ms = performance.now() - t0;
  assert.ok(ms < 60, `4e5 samples of a quiet field in ${ms.toFixed(1)} ms`);
  assert.equal(w.shake.steps, 0, 'no step counted as working');
  // a busy one: a tank and a hovering helicopter, sampled as the systems do
  const busy = { time: 0, cars: [tank(0, 0)], helis: [{ ai: { p: [30, 10, 0], omega: 1, ground: () => 0 } }] };
  stepShake(sim(busy), 0.2);
  const t1 = performance.now();
  for (let i = 0; i < 1e5; i++) {
    groundShakeAt(busy, [i % 200, 0, 0], o);
    airShakeAt(busy, [i % 200, 1, 0], out);
  }
  const ms2 = performance.now() - t1;
  assert.ok(ms2 < 400, `2e5 samples of a busy field in ${ms2.toFixed(1)} ms`);
  console.log(`# quiet: ${((ms / 4e5) * 1e6).toFixed(0)} ns a sample; busy (tank + rotor): ${((ms2 / 2e5) * 1e6).toFixed(0)} ns a sample`);
  assert.ok(SHAKE.feel > 0);
  assert.ok(shakeOf(busy).src.length === 2);
});

test('a charge under the sea: no fireball, no flash (the dome shown long enough, the plume through it)', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { explode } = await import('../src/sim/explosions.js');
  const s = createSimulation({ world: { size: [20, 4, 20], h: 0.5, ground: 'none' }, weather: { ambient: 15 }, objects: [{ type: 'openSea', params: { width: 20, depth: 20, level: 3 }, x: 10, z: 10 }] });
  const w = s.world;
  const heaters = w.heaters.length;
  explode(s, [10, w.sea.level - 2, 10], 4.6e6);
  const ev = w.events.find((e) => e.type === 'explosion');
  assert.equal(ev.flash, false);
  assert.equal(ev.under, true);
  assert.equal(w.heaters.length, heaters, 'no fireball');
  const dome = w.shake.fx.find((f) => f.kind === 'dome'), plume = w.shake.fx.find((f) => f.kind === 'plume');
  assert.ok(dome.life >= 0.45, `the dome ${dome.life} s`);
  assert.ok(plume.delay > 0.2 && plume.delay < dome.life, 'the plume as the dome tops out');
});
