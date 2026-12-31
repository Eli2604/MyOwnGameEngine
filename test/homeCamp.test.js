// FEAT-251: a group's rally point set up as a campfire or a military camp (world/gen/terrain/homeSetups.js: the set-up files,
// their layout fitted to the ground; sim/homeCamp.js: the group's routine there).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed } from './seed.js';
import { buildScene } from '../src/models/voxelizer.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { newArea } from '../src/world/gen/terrain/terrain.js';
import { HOME_SETUPS, setupOptions, setupId, normalizeSetup, setupPieces, layoutSetup, expandSetups, tweaksToText, textToTweaks } from '../src/world/gen/terrain/homeSetups.js';
import { campPhase, campDuties, inHours, fireHour, stepHomeCamps, namesCamp, looksOut, tenderOf, pitOf, fuelLeft } from '../src/sim/homeCamp.js';
import { registerEntries, normalizeEntry } from '../src/objects/modelLibrary.js';
import { readFileSync } from 'node:fs';

// (the set-ups' library objects in the library, as the page has them: the tents' canvas walls are voxels the paths keep out of)
const LIB = new Set();
for (const S of Object.values(HOME_SETUPS)) for (const it of S.items) for (const id of [it.object, ...(it.parts ?? []).map((q) => q.object)].filter(Boolean)) LIB.add(id);
registerEntries([...LIB].map((id) => normalizeEntry(JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8')))));

const HOME = (setup, over = {}) => newArea({ id: 'area-home', name: 'Home', shape: 'rectangle', x: 0, z: 0, width: 36, depth: 36, height: 0, slope: 0, surface: 'keep', setup, ...over });
const terrain = (areas, over = {}) => ({ type: 'terrain', params: { name: 'Ground', width: 56, depth: 56, base: 0.5, surface: 'soil', areas }, x: 30, z: 30, ...over });
const SIZE = { size: [60, 8, 60], h: 0.5 };

test('the set-ups are files: a campfire and a military camp, of library objects only', () => {
  assert.deepEqual(Object.keys(HOME_SETUPS).sort(), ['campfire', 'military-camp']);
  assert.deepEqual(setupOptions()[0], ['none', 'None']);
  assert.equal(setupId('Military camp'), 'military-camp', 'by its name, any case');
  assert.equal(setupId('none'), null);
  const roles = (id) => new Set(setupPieces(HOME_SETUPS[id]).map((p) => p.role));
  for (const r of ['fire', 'seat', 'woodpile']) assert.ok(roles('campfire').has(r), `campfire: ${r}`);
  for (const r of ['fire', 'seat', 'tent', 'stack', 'post']) assert.ok(roles('military-camp').has(r), `camp: ${r}`);
  // every object is a library object (an entry.json under public/library/objects)
  const fs = process.getBuiltinModule('node:fs');
  for (const S of Object.values(HOME_SETUPS))
    for (const it of S.items)
      for (const id of [it.object, ...(it.parts ?? []).map((q) => q.object)].filter(Boolean)) assert.ok(fs.existsSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url)), `${S.id}: ${id} in the library`);
});

test('the set-up kept: normalized, tweaks as text and back', () => {
  assert.equal(normalizeSetup({ preset: 'none' }), null);
  assert.equal(normalizeSetup(null), null);
  const s = normalizeSetup({ preset: 'Campfire', at: [2, -1], turn: 30, tweaks: { '1.0': { dx: 0.5, dz: 0 }, bad: { off: true }, '2.0': { off: true } } });
  assert.deepEqual(s, { preset: 'campfire', at: [2, -1], turn: 30, tweaks: { '1.0': { dx: 0.5 }, '2.0': { off: true } } });
  assert.deepEqual(textToTweaks(tweaksToText(s.tweaks)), s.tweaks);
  assert.deepEqual(textToTweaks('1.2: 1 -2 45; 3.0: off; junk'), { '1.2': { dx: 1, dz: -2, turn: 45 }, '3.0': { off: true } });
});

test('the layout: as the file has it on open ground, moved round what is in the way, left out with no room, tweaks', () => {
  const P = HOME_SETUPS['military-camp'];
  const all = setupPieces(P).filter((q) => q.object).length;
  const L = layoutSetup(P, {});
  assert.equal(L.pieces.filter((q) => q.object).length, all, 'all placed');
  assert.deepEqual(L.left, []);
  assert.ok(L.pieces.every((q) => !q.moved), 'none moved on open ground');
  // they keep clear of each other
  const O = L.pieces.filter((q) => q.object);
  for (const a of O) for (const b of O) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= a.radius + b.radius + P.fit.clear - 0.02, `${a.key} clear of ${b.key}`);
  // a tent faces the fire (its +z towards the rally point)
  const tent = O.find((q) => q.role === 'tent');
  const f = [Math.sin((tent.yaw * Math.PI) / 180), Math.cos((tent.yaw * Math.PI) / 180)];
  assert.ok((f[0] * -tent.x + f[1] * -tent.z) / Math.hypot(tent.x, tent.z) > 0.99, 'facing the fire');
  // the first tent's spot taken (a rock there): moved, not lost
  const t0 = setupPieces(P).find((q) => q.key === '2.0');
  const L2 = layoutSetup(P, {}, (x, z) => Math.hypot(x - t0.x, z - t0.z) > 4);
  const moved = L2.pieces.find((q) => q.key === '2.0');
  assert.ok(moved?.moved && Math.hypot(moved.x - t0.x, moved.z - t0.z) > 4, 'moved off the rock');
  // no ground at all past 5 m: the tents and the posts left out
  const L3 = layoutSetup(P, {}, (x, z, r) => Math.hypot(x, z) + r < 5);
  assert.ok(L3.left.includes('2.0') && L3.left.includes('9.1'));
  // tweaks: one piece moved, one taken out
  const L4 = layoutSetup(P, { tweaks: { '4.0': { dx: 1, dz: 0.5 }, '6.0': { off: true } } });
  const c0 = setupPieces(P).find((q) => q.key === '4.0');
  const c = L4.pieces.find((q) => q.key === '4.0');
  assert.ok(Math.abs(c.x - (c0.x + 1)) < 0.02 && Math.abs(c.z - (c0.z + 0.5)) < 0.02);
  assert.deepEqual(L4.off, ['6.0']);
  assert.ok(!L4.pieces.some((q) => q.key === '6.0'));
});

test('expanded for the build: fitted to the ground (a tree, a lake in the way), turned with its area and terrain', () => {
  const objects = [terrain([HOME({ preset: 'campfire' })])];
  const R = expandSetups(objects, 0.5, { size: SIZE.size });
  assert.equal(R.reports.length, 1);
  assert.equal(R.reports[0].preset, 'campfire');
  assert.equal(R.records.filter((q) => q.setup.role === 'seat').length, 3);
  assert.ok(R.records.every((q) => q.type === 'imported' && q.y === 'auto' && q.params.id));
  assert.equal(R.spots.length, 5, 'the beds round the fire: spots, no object');
  const fire = R.records.find((q) => q.setup.role === 'fire');
  assert.ok(Math.hypot(fire.x - 30.25, fire.z - 30.25) < 0.3, 'the fire at the rally point (the area\'s middle)');
  // a tree on a log's spot: that log moved
  const log = R.records.find((q) => q.setup.key === '1.0');
  const R2 = expandSetups([...objects, { type: 'tree', x: log.x, z: log.z, params: { crownRadius: 2 } }], 0.5, { size: SIZE.size });
  const log2 = R2.records.find((q) => q.setup.key === '1.0');
  assert.ok(log2 && Math.hypot(log2.x - log.x, log2.z - log.z) > 1, 'moved off the tree');
  assert.ok(R2.reports[0].moved.includes('1.0'));
  // a lake over the rally point: the fire is not put in the water
  const lake = newArea({ name: 'Lake', shape: 'ellipse', x: 0, z: 0, width: 3, depth: 3, height: -1, slope: 1, surface: 'water', level: -0.2 });
  const R3 = expandSetups([terrain([lake, HOME({ preset: 'campfire' })])], 0.5, { size: SIZE.size });
  const f3 = R3.records.find((q) => q.setup.role === 'fire');
  assert.ok(!f3 || Math.hypot(f3.x - 30.25, f3.z - 30.25) > 1.5, 'out of the lake');
  // the rally point moved and the set-up turned; the terrain turned 90°
  const R4 = expandSetups([terrain([HOME({ preset: 'campfire', at: [5, 0], turn: 90 })], { rotation: 90 })], 0.5, { size: SIZE.size });
  const f4 = R4.records.find((q) => q.setup.role === 'fire');
  // (the terrain's (5, 0) turned 90° about y: world (0, -5) from its middle)
  assert.ok(Math.hypot(f4.x - 30.25, f4.z - (30.25 - 5)) < 0.3, `fire at ${f4.x}, ${f4.z}`);
  const s4 = R4.records.find((q) => q.setup.key === '1.0');
  const s1 = R.records.find((q) => q.setup.key === '1.0');
  assert.ok(Math.abs(((s4.rotation - s1.rotation - 180) % 360 + 360) % 360) < 0.5 || Math.abs((((s4.rotation - s1.rotation - 180) % 360) + 360) % 360 - 360) < 0.5, 'turned by 90 + 90');
  // none: nothing; an area switched off: nothing
  assert.equal(expandSetups([terrain([HOME(null)])], 0.5).records.length, 0);
  assert.equal(expandSetups([terrain([HOME({ preset: 'campfire' }, { enabled: false })])], 0.5).records.length, 0);
});

test('built: the camp\'s pieces in the world, its spots gathered, its men linked', () => {
  seed(5);
  const scene = { world: SIZE, objects: [terrain([HOME({ preset: 'military-camp' })]), { type: 'campPatrol', params: { count: 5, homeArea: 'Home' }, x: 30, z: 30, y: 'auto' }] };
  const { world } = buildScene(scene);
  assert.equal(world.homeCamps.length, 1);
  const C = world.homeCamps[0];
  assert.equal(C.ref, 'area-home');
  assert.equal(C.preset, 'military-camp');
  assert.ok(C.fire, 'a fire');
  assert.equal(C.seats.length, 8, 'four logs, two seats each');
  assert.equal(C.beds.length, 14, 'three crew tents of four, the command tent two');
  assert.equal(C.posts.length, 2);
  assert.ok(C.beds.every((b) => b.tent));
  // a seat faces the fire
  const s = C.seats[0];
  const to = [C.fire[0] - s.p[0], C.fire[2] - s.p[2]];
  assert.ok((Math.sin(s.yaw) * to[0] + Math.cos(s.yaw) * to[1]) / Math.hypot(...to) > 0.6, 'seated facing the fire');
  // a post looks out (away from the rally point)
  const P = C.posts[0];
  const out = [P.p[0] - C.rally[0], P.p[2] - C.rally[2]];
  assert.ok((Math.sin(P.yaw) * out[0] + Math.cos(P.yaw) * out[1]) / Math.hypot(...out) > 0.9, 'looking out');
  assert.equal(world.setupReports[0].left.length, 0);
  // the men of the squad keep to the place: named by the camp
  assert.equal(world.enemies.filter((e) => namesCamp(e, C)).length, 5);
});

test('the routine: by the hour, who goes where', () => {
  assert.ok(inHours(23, [22, 6]) && inHours(3, [22, 6]) && !inHours(12, [22, 6]));
  const R = HOME_SETUPS['military-camp'].routine;
  assert.equal(campPhase(1, R), 'sleep');
  assert.equal(campPhase(7.2, R), 'meal');
  assert.equal(campPhase(20, R), 'evening');
  assert.equal(campPhase(15, R), 'day');
  assert.ok(fireHour(20, R) && !fireHour(15, R));
  const C = { routine: R, posts: [{}, {}] };
  const night = campDuties(5, C, 'sleep');
  assert.deepEqual([...night.values()].map((d) => d.task), ['post', 'post', 'watch', 'sleep', 'sleep'], 'the night watch at the fire (FEAT-247 (10))');
  assert.deepEqual([...campDuties(2, { routine: HOME_SETUPS.campfire.routine, posts: [] }, 'sleep').values()].map((d) => d.task), ['watch', 'sleep']);
  assert.deepEqual([...campDuties(1, { routine: HOME_SETUPS.campfire.routine, posts: [] }, 'sleep').values()].map((d) => d.task), ['sleep'], 'one man alone sleeps');
  assert.deepEqual([...campDuties(5, C, 'day').values()].map((d) => d.task), ['post', 'post'], 'by day only the sentries');
  assert.deepEqual([...campDuties(2, C, 'meal').values()].map((d) => d.task), ['post', 'eat'], 'one sentry fewer than men');
  assert.equal(campDuties(3, { routine: HOME_SETUPS.campfire.routine, posts: [] }, 'evening').get(0).task, 'sit', 'a campfire: no sentries');
});

test('in the sim: at night they sleep in the tents and the sentries keep the posts; a shot and the camp is up', () => {
  seed(7);
  const sim = createSimulation({ world: SIZE, weather: { windSpeed: 0, time: 23 }, noFire: true, objects: [terrain([HOME({ preset: 'military-camp' })]), { type: 'campPatrol', params: { count: 4, homeArea: 'Home' }, x: 30, z: 30, y: 'auto' }] });
  const C = sim.world.homeCamps[0];
  const men = sim.world.enemies.filter((e) => namesCamp(e, C));
  assert.equal(men.length, 4);
  // (each man's way, step by step: the sleeper's through his tent's door)
  const track = new Map(men.map((e) => [e, []]));
  for (let k = 0; k < 400; k++) {
    stepHomeCamps(sim, 0.1);
    for (const e of men) track.get(e).push(e.p.slice());
  }
  assert.equal(C.phase, 'sleep');
  assert.ok(men.every((e) => e.actTask === 'home'), 'the AI leaves them');
  const posts = men.filter((e) => e.homeTask.task === 'post');
  const sleepers = men.filter((e) => e.homeTask.task === 'sleep');
  const watch = men.filter((e) => e.homeTask.task === 'watch');
  assert.equal(posts.length, 2);
  assert.equal(watch.length, 1, 'one man keeps the night watch');
  assert.equal(sleepers.length, 1);
  if (watch[0].homeTask.at) assert.ok(['sitGround', 'warmHands'].includes(watch[0].anim) && Math.hypot(watch[0].p[0] - C.fire[0], watch[0].p[2] - C.fire[2]) < 3, 'awake by the fire');
  for (const e of sleepers) {
    assert.ok(e.homeTask.at, `${e.name} at his bed`);
    assert.equal(e.anim, 'sleep');
    const bed = C.beds.find((b) => Math.hypot(b.p[0] - e.p[0], b.p[2] - e.p[2]) < 0.05);
    assert.ok(bed);
    // (WP-CAMP2: in through the door: past the spot outside it, then the one inside it, then the bed; never into the tent elsewhere)
    assert.ok(bed.door, 'a tent bed knows its door');
    const T = track.get(e);
    const first = (q, r) => T.findIndex((p) => Math.hypot(p[0] - q[0], p[2] - q[2]) < r);
    const out = first(bed.door.out, 0.5), inn = first(bed.door.in, 0.2), at = first(bed.p, 0.05);
    assert.ok(out >= 0 && inn > out && at > inn, `out ${out}, in ${inn}, bed ${at}`);
    // (inside the tent: past the door's inside spot along the tent's length, within its width; only after the door)
    const L = Math.hypot(bed.door.in[0] - bed.door.out[0], bed.door.in[2] - bed.door.out[2]);
    const u = [(bed.door.in[0] - bed.door.out[0]) / L, (bed.door.in[2] - bed.door.out[2]) / L];
    const inside = T.findIndex((p) => {
      const dx = p[0] - bed.door.out[0], dz = p[2] - bed.door.out[2];
      const along = dx * u[0] + dz * u[1], side = Math.abs(-dx * u[1] + dz * u[0]);
      return along > L + 0.05 && along < L + 4.5 && side < 1.5;
    });
    assert.ok(inside > out, `not through the wall (inside at ${inside}, the door at ${out})`);
    assert.ok(e.inTent, 'in his tent');
  }
  for (const e of posts) if (e.homeTask.at) assert.ok(C.posts.some((b) => Math.hypot(b.p[0] - e.p[0], b.p[2] - e.p[2]) < 0.05));
  // a shot near: everyone let go to the AI
  sim.world.noises.push({ p: C.rally.slice(), loud: 300, dB: 150, time: sim.world.time, kind: 'gunshot', source: null });
  stepHomeCamps(sim, 0.1);
  assert.ok(men.filter((e) => !e.inTent).every((e) => e.actTask !== 'home'), 'up');
  // (the sleeper out of his tent first, running, the way he came: then the AI has him)
  for (let k = 0; k < 60 && men.some((e) => e.actTask === 'home'); k++) stepHomeCamps(sim, 0.1);
  assert.ok(men.every((e) => e.actTask !== 'home'), 'up, all of them');
  for (const e of sleepers) {
    assert.ok(!e.inTent);
    assert.ok(C.beds.some((b) => b.door && Math.hypot(b.door.out[0] - e.p[0], b.door.out[2] - e.p[2]) < 0.2), 'out by the door');
  }
  assert.ok(sim.world.events.some((ev) => ev.type === 'campAlarm'));
  // (FEAT-247 (10): up for the alarm's time, then back to its routine once it has been quiet for the quiet spell: the file's)
  const R = C.routine;
  assert.ok(R.alarm > 0 && R.quiet > 0);
  for (const e of men) (e.alerted = e.alarm = e.alert = e.fear = e.panic = null), (e.state = 'patrol');
  const t0 = sim.world.time;
  let back = null;
  for (let k = 0; k < (R.alarm + R.quiet + 30) * 10 && back == null; k++) {
    sim.world.time += 0.1;
    for (const e of men) (e.alerted = e.alarm = e.alert = null), (e.state = 'patrol');
    stepHomeCamps(sim, 0.1);
    if (men.some((e) => e.actTask === 'home')) back = sim.world.time - t0;
  }
  assert.ok(back != null && back >= R.alarm - 0.2 && back >= R.quiet - 0.2, `back to its routine after ${back?.toFixed(1)} s`);
  assert.ok(sim.world.events.some((ev) => ev.type === 'campQuiet'));
});

test('from the evening round the fire to bed: up off the log to its foot, round to the tent\'s door and in; to bed and up again in the morning', () => {
  seed(17);
  const sim = createSimulation({ world: SIZE, weather: { windSpeed: 0, time: 20 }, noFire: true, objects: [terrain([HOME({ preset: 'military-camp' })]), { type: 'campPatrol', params: { count: 4, homeArea: 'Home' }, x: 30, z: 30, y: 'auto' }] });
  const C = sim.world.homeCamps[0];
  const men = sim.world.enemies.filter((e) => namesCamp(e, C));
  for (let k = 0; k < 600; k++) stepHomeCamps(sim, 0.1);
  const sitters = men.filter((e) => e.homeTask?.task === 'sit' && e.homeTask.at);
  assert.ok(sitters.length >= 1, 'sitting round the fire');
  for (const e of sitters) assert.ok(e.offSeat?.foot, 'on a log, its foot known');
  // the night: up off the log (to its foot), then to bed through the door
  sim.weather.time = 23;
  for (let k = 0; k < 900; k++) stepHomeCamps(sim, 0.1);
  const sleepers = men.filter((e) => e.homeTask?.task === 'sleep');
  assert.ok(sleepers.length >= 1);
  for (const e of sleepers) {
    assert.ok(e.homeTask.at && e.anim === 'sleep' && e.inTent, `${e.name} in bed`);
    assert.ok(!e.offSeat);
  }
  // the morning (a meal): out of the tents through the doors and onto the logs
  sim.weather.time = 7.2;
  for (let k = 0; k < 900; k++) stepHomeCamps(sim, 0.1);
  assert.equal(C.phase, 'meal');
  for (const e of sleepers) {
    assert.ok(!e.inTent, 'out of his tent');
    assert.equal(e.homeTask?.task, 'eat');
  }
  assert.ok(men.filter((e) => e.homeTask?.task === 'eat').every((e) => e.homeTask.at && e.anim === 'eatSit'), 'eating on the logs');
});

test('a sentry looks out by his own senses (the guards\'): in front of him over a moment, not behind him, not past his look-out, hardly in the dark; seen, the camp is up', () => {
  seed(11);
  const sim = createSimulation({ world: SIZE, weather: { windSpeed: 0, time: 15 }, noFire: true, objects: [terrain([HOME({ preset: 'military-camp' })]), { type: 'campPatrol', params: { count: 3, homeArea: 'Home' }, x: 30, z: 30, y: 'auto' }] });
  const C = sim.world.homeCamps[0];
  const men = sim.world.enemies.filter((e) => namesCamp(e, C));
  for (let k = 0; k < 500 && !men.some((e) => e.homeTask?.task === 'post' && e.homeTask.at); k++) stepHomeCamps(sim, 0.1);
  const s = men.find((e) => e.homeTask?.task === 'post' && e.homeTask.at);
  assert.ok(s, 'a sentry at his post');
  const R = C.routine;
  const fwd = [Math.sin(s.yaw), Math.cos(s.yaw)];
  const at = (d, side = 0) => ({ p: [s.p[0] + fwd[0] * d + fwd[1] * side, s.p[1], s.p[2] + fwd[1] * d - fwd[0] * side], isPlayer: true, key: 'player' });
  const watchFor = (pl, secs) => {
    s.aware?.clear();
    for (let t = 0; t < secs; t += 0.1) if (looksOut(sim, s, pl, 0.1, R)) return t;
    return null;
  };
  // in front, 12 m off, by day: not at a glance, within a couple of seconds
  s.aware?.clear();
  assert.equal(looksOut(sim, s, at(12), 0.02, R), false, 'not at once');
  const t = watchFor(at(12), 4);
  assert.ok(t != null && t > 0, `noticed in front after ${t?.toFixed(1)} s`);
  // close in front: sooner
  assert.ok(watchFor(at(4), 4) <= t, 'sooner close');
  // behind him (out of his field of view): never; past his look-out (routine.wake.sight): never
  assert.equal(watchFor(at(-6), 4), null, 'not behind him');
  assert.equal(watchFor(at(R.wake.sight + 4), 6), null, 'not past his look-out');
  // in the dark (a moonless night, no light near): not at 12 m in the same time
  sim.world.skyLight = 0.004;
  assert.equal(watchFor(at(12), 4), null, 'not in the dark');
  sim.world.skyLight = 1;
  // the player in front of him: the camp is up
  sim.ai.player = at(8);
  s.aware?.clear();
  for (let k = 0; k < 60 && !C.up; k++) stepHomeCamps(sim, 0.1);
  assert.ok(C.up, 'the camp is up');
  assert.ok(sim.world.events.some((ev) => ev.type === 'campAlarm' && /player seen/.test(ev.name)));
});

test('the fire tended (fed from the wood pile) while it should burn, doused when the camp sleeps: by the set-up file\'s numbers', async () => {
  const { F_BURNING } = await import('../src/sim/world.js');
  const { fireAt } = await import('../src/world/transport/sea/ashore.js');
  seed(13);
  const sim = createSimulation({ world: SIZE, weather: { windSpeed: 0, time: 20 }, noFire: true, objects: [terrain([HOME({ preset: 'campfire' })]), { type: 'campPatrol', params: { count: 3, homeArea: 'Home' }, x: 30, z: 30, y: 'auto' }] });
  const w = sim.world;
  const C = w.homeCamps[0];
  const fc = C.routine.fireCare;
  assert.ok(fc && fc.feedBelow > 0 && fc.feedShare > 0 && fc.douseLitres > 0 && fc.douses >= 1, 'the numbers are the file\'s');
  assert.ok(C.woodpile, 'the wood pile\'s spot');
  const men = w.enemies.filter((e) => namesCamp(e, C));
  const P = pitOf(w, C);
  assert.ok(P.cells.length >= 3, `the pit's fuel (${P.cells.length} cells)`);
  assert.equal(fuelLeft(w, C), 1);
  // burnt down: three logs in four gone, the rest burning
  P.cells.forEach((i, k) => (k % 4 ? w.clearVoxel(i) : (w.flags[i] |= F_BURNING)));
  const low = fuelLeft(w, C);
  assert.ok(low < fc.feedBelow);
  let tender = null, nearPile = Infinity;
  for (let k = 0; k < 1200 && !w.events.some((ev) => ev.type === 'campfireFed'); k++) {
    stepHomeCamps(sim, 0.1);
    tender ??= men.find((e) => e.homeTask?.task === 'tend');
    if (tender) nearPile = Math.min(nearPile, Math.hypot(tender.p[0] - C.woodpile[0], tender.p[2] - C.woodpile[2]));
  }
  assert.ok(tender, 'a man sent to tend it');
  assert.ok(w.events.some((ev) => ev.type === 'campfireFed'), 'fed');
  assert.ok(nearPile < fc.pileGap + 0.6, `to the wood pile first (${nearPile.toFixed(2)} m)`);
  assert.ok(fuelLeft(w, C) > low, `more fuel in it (${low.toFixed(2)} → ${fuelLeft(w, C).toFixed(2)})`);
  assert.ok(fuelLeft(w, C) - low <= fc.feedShare + 1 / P.cells.length + 0.01, 'an armful, not the whole pile');
  assert.ok(Math.hypot(tender.p[0] - C.fire[0], tender.p[2] - C.fire[2]) < fc.ring + 0.6, 'fed at the fire');
  // the hours over, the camp asleep: doused by the night watch till it is out
  sim.weather.time = 23.5;
  for (const i of P.cells) if (w.mat[i]) w.flags[i] |= F_BURNING;
  assert.ok(fireAt(w, C.fire).burning > 0);
  let douser = null;
  for (let k = 0; k < 1200 && !w.events.some((ev) => ev.type === 'campfireOut'); k++) {
    stepHomeCamps(sim, 0.1);
    douser ??= men.find((e) => e.homeTask?.task === 'tend');
  }
  assert.equal(C.phase, 'sleep');
  assert.ok(w.events.some((ev) => ev.type === 'campfireOut'), 'doused');
  assert.equal(fireAt(w, C.fire).burning, 0, 'out');
  // the job done: back to their routine, nobody tending; the one who doused it the night watch
  stepHomeCamps(sim, 0.1);
  assert.ok(!men.some((e) => e.homeTask?.task === 'tend'));
  assert.equal(douser?.homeTask?.task, 'watch', 'the night watch doused it');
  // (who tends it: the night watch, else one round the fire, else one not at a post)
  assert.equal(tenderOf(new Map([[0, { task: 'post' }], [1, { task: 'sleep' }], [2, { task: 'watch' }]]), 3), 2);
  assert.equal(tenderOf(new Map([[0, { task: 'post' }], [1, { task: 'eat' }]]), 2), 1);
  assert.equal(tenderOf(new Map([[0, { task: 'post' }]]), 2), 1);
  assert.equal(tenderOf(new Map([[0, { task: 'post' }]]), 1), null);
});

test('set on a scene (the assistant\'s setHomeSetup): by the place\'s name, the rally point from the world, none takes it away', async () => {
  const { applyHomeSetup } = await import('../src/world/gen/terrain/homeSetups.js');
  const objects = [terrain([HOME(undefined, { x: 4, z: -2 })], { rotation: 90 })];
  const r = applyHomeSetup(objects, 'home', { setup: 'Military camp', x: 30.25 - 2, z: 30.25 - 4, turn: 45 }, 0.5);
  assert.equal(r.setup.preset, 'military-camp');
  assert.equal(objects[0].params.areas[0].setup.turn, 45);
  // the rally point where it was asked, back in the world through the build's own frames
  const R = expandSetups(objects, 0.5, { size: SIZE.size });
  const fire = R.records.find((q) => q.setup.role === 'fire');
  assert.ok(Math.hypot(fire.x - (30.25 - 2), fire.z - (30.25 - 4)) < 0.3, `fire at ${fire.x}, ${fire.z}`);
  // tweaks kept when only the set-up is named again
  applyHomeSetup(objects, 'area-home', { tweaks: { '2.0': { off: true } } }, 0.5);
  assert.deepEqual(applyHomeSetup(objects, 'Home', { setup: 'military-camp' }, 0.5).setup.tweaks, { '2.0': { off: true } });
  assert.throws(() => applyHomeSetup(objects, 'Nowhere', { setup: 'campfire' }), /No terrain area/);
  assert.throws(() => applyHomeSetup(objects, 'Home', { setup: 'castle' }), /No set-up/);
  assert.equal(applyHomeSetup(objects, 'Home', { setup: 'none' }).setup, null);
  assert.equal(objects[0].params.areas[0].setup, undefined);
});

test('the Terrain editor\'s area panel: the set-up picked, its rally point and turn, its pieces\' tweaks; each change one commit', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const { TerrainEditing } = await import('../src/editor/terrainPanel.js');
  // a stand-in for lil-gui's folder: its controllers by property, their callbacks
  const ctl = {};
  const folder = () => ({
    $children: { append: () => {} },
    addFolder: () => folder(),
    add(obj, key) {
      const c = { obj, key, name: () => c, onChange: (f) => ((c.change = f), c), onFinishChange: (f) => ((c.finish = f), c) };
      ctl[key] = c;
      return c;
    },
  });
  const a = HOME(undefined);
  let commits = 0;
  const me = { ed: { ctx: { sim: { world: { setupReports: [{ ref: 'area-home', placed: 15, moved: ['1.0'], left: ['9.1'], off: [] }] } } }, select: () => {}, sel: 0 } };
  TerrainEditing.prototype.setupFolder.call(me, folder(), a, () => commits++);
  assert.equal(ctl.setup.obj.setup, 'None');
  ctl.setup.obj.setup = 'Military camp';
  ctl.setup.change();
  assert.deepEqual(a.setup, { preset: 'military-camp' });
  assert.equal(commits, 1);
  TerrainEditing.prototype.setupFolder.call(me, folder(), a, () => commits++);
  ctl.x.obj.x = 3;
  ctl.turn.obj.turn = -30;
  ctl.tweaks.obj.tweaks = '2.0: 1 0.5; 6.0: off';
  ctl.tweaks.finish();
  assert.deepEqual(a.setup, { preset: 'military-camp', at: [3, 0], turn: -30, tweaks: { '2.0': { dx: 1, dz: 0.5 }, '6.0': { off: true } } });
  ctl.setup.obj.setup = 'None';
  assert.equal(a.setup, undefined, 'none: taken away');
});
