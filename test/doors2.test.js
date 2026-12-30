// WP-DOORS2 (FEAT-456 stage 2): the door walk-through for squads, the city's residents and the family; double doors by
// both leaves; a leaf of any width stood at by its own width; a pulled door shut behind him from the far side; the Rig's
// preview's vehicle by the scene's; the clip editor's keys on the object's tracks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIP_OBJECT_RULES, clipObjectOf, clipLength, handTargets, pivotFor, setClipObjectTracks, clipObjectTracks, clipObjectState, vehicleClip } from '../src/sim/clipObjects.js';
import { DOOR_WALK, doorWay, startDoorWalk, stepDoorWalk, walkDoorAhead, pastDoor } from '../src/sim/doorWalk.js';
import { clipObjectEdits, loadClipObjectEdits, CLIP_OBJECT_EDITS_KEY } from '../src/rig/clipObjectEdits.js';
import { SquadAI } from '../src/ai/squad.js';
// (the actor's acts: its model file's act options, public/library/models/actor.json, WP-MODELFILES4)
import { MODELS } from '../src/models/index.js';
const ACTOR_ACTS = MODELS.actor.params.act.options;
import { createSimulation } from '../src/sim/createSimulation.js';
import { visit } from '../src/sim/acts.js';

/** A wall's door of the world nothing draws: W m wide along x from x 2, in the plane z ≈ 5, its rig (null, 'double', 'sliding'). */
function doorWorld(W = 1, rig = null) {
  const h = 0.05, nx = 200, ny = 60;
  const voxels = [];
  const n = Math.round(W / h);
  for (let x = 40; x < 40 + n; x++) for (let y = 0; y < 40; y++) voxels.push(x + nx * (y + ny * 100));
  const w = { h, nx, ny, time: 0, coords: (i) => [i % nx, Math.floor(i / nx) % ny, Math.floor(i / (nx * ny))], doors: [{ name: 'test door', center: [2 + W / 2, 1, 5.025], voxels, open: false, rig }], enemies: [] };
  // (what sim/doors.js toggleDoor touches: no voxel of it in the grid here)
  Object.assign(w, { doorTag: new Int16Array(1), mat: new Uint8Array(1), events: [], noises: [] });
  return { w, sim: { world: w } };
}
const fake = (w) => ({ open: (k) => (w.doors[k].open = true), close: (k) => ((w.doors[k].open = false), true) });
/** His walk through it from z, run out: the phases and clips seen, where he ended, the door's state, the result, where the open clip started (o0). */
function walk(W, rig, z, o = {}) {
  const { w, sim } = doorWorld(W, rig);
  const e = { p: [2 + W / 2, 0, z], yaw: 0, handTouch: null };
  const P = startDoorWalk(sim, e, 0, { close: true, ...o });
  // (where the open clip starts: P.o is set again to the close clip's start when the close begins)
  const o0 = P?.o.slice();
  const seen = new Set(), phases = [];
  let r = null, both = false;
  for (let i = 0; i < 3000 && !r?.done; i++) {
    w.time += 0.02;
    r = stepDoorWalk(sim, e, 0.02, fake(w));
    seen.add(e.anim);
    const ph = e.doorWalk?.phase;
    if (ph && phases[phases.length - 1] !== ph) phases.push(ph);
    if (e.handTouch?.L?.until > w.time && e.handTouch?.R?.until > w.time) both = true;
  }
  return { P, o0, e, w, r, seen, phases, both };
}

test('a double door: both leaves, by both hands, from either side; left to its closer', () => {
  assert.equal(clipObjectOf('doorPushDouble').object.type, 'doorDouble');
  for (const [z, clip] of [[3.5, 'doorPushDouble'], [6.5, 'doorPullDouble']]) {
    const R = walk(1.8, 'double', z);
    assert.equal(R.P.clip, clip, `from z ${z}`);
    assert.equal(R.P.close, null, 'no close clip for two leaves');
    assert.ok(Math.abs(R.o0[0] - 0.9) < 1e-6, 'he stands at its middle');
    assert.ok(R.seen.has(clip), 'its clip played');
    assert.ok(R.both, 'both hands on the leaves');
    assert.ok(R.r.done && R.r.left && R.w.doors[0].open, 'through, the door left open');
    assert.ok(Math.sign(R.e.p[2] - 5.025) !== Math.sign(z - 5.025), 'on the far side');
  }
  // (a wider double: still its middle)
  const R = walk(2.4, 'double', 3.5);
  assert.ok(Math.abs(R.o0[0] - 1.2) < 1e-6);
  // (the clip's two hands each on its leaf's handle while it opens)
  const t = 0.6;
  const H = handTargets('doorPushDouble', t);
  assert.equal(H.length, 2);
  assert.deepEqual(H.map((h) => h.s).sort(), ['L', 'R']);
  assert.ok(H.every((h) => h.w > 0.5), 'both on');
  assert.ok(H.find((h) => h.s === 'L').grip[0] > 0 && H.find((h) => h.s === 'R').grip[0] < 0, 'the left hand on the leaf to his left');
});

test('a leaf of any width stood at by its own width: in from its handle; the close clip begun where it is laid for it', () => {
  for (const W of [1, 2.2]) {
    const { w } = doorWorld(W);
    const way = doorWay(w, 0, [2 + W / 2, 0, 3.5]);
    assert.ok(Math.abs(way.W - W) < 1e-6);
  }
  // (the clip's door laid for a wider leaf: the hinge further off, he keeps his place in from the handle)
  const D = CLIP_OBJECT_RULES.door;
  assert.deepEqual(pivotFor('doorPush', D.W), clipObjectOf('doorPush').object.pivot);
  assert.ok(Math.abs(pivotFor('doorPush', 2.2)[0] - (-(2.2 - D.standFromHandle))) < 1e-9);
  assert.ok(Math.abs(pivotFor('doorPull', 2.2)[0] - (2.2 - D.standFromHandle)) < 1e-9);
  assert.ok(pivotFor('doorCloseR', 2.2)[2] < pivotFor('doorCloseR', 1)[2] - 1.1, 'closing: the open leaf longer behind him');
  const R = walk(2.2, null, 3.5);
  assert.ok(Math.abs(R.o0[0] - (2.2 - D.standFromHandle)) < 1e-6, 'he stands in from its handle');
  assert.ok(R.phases.includes('close'), 'and closes it');
  assert.ok(R.phases.indexOf('to', 1) > 0, 'walking first to where the close clip starts for a 2.2 m leaf');
  assert.equal(R.w.doors[0].open, false, 'shut behind him');
  // (a 1 m leaf: no walk between)
  const R1 = walk(1, null, 3.5);
  assert.deepEqual(R1.phases, ['to', 'open', 'close']);
});

test('a pulled door shut behind him from the far side (doorCloseL): back into the doorway, the leaf pulled to', () => {
  const C = clipObjectOf('doorCloseL');
  assert.ok(C && C.object.turn === 180 && C.hand.s === 'L');
  const R = walk(1, null, 6.5);
  assert.equal(R.P.clip, 'doorPull');
  assert.equal(R.P.close, 'doorCloseL');
  assert.ok(R.seen.has('doorCloseL'));
  assert.equal(R.w.doors[0].open, false, 'shut');
  assert.ok(R.e.p[2] < 5.025 - 0.3, 'he is past it, on the far side');
  // (his hand on the leaf while it swings to: within reach at the clip's middle)
  const H = handTargets('doorCloseL', 1.1)[0];
  assert.ok(H.w > 0.5, 'the hand on the leaf as it closes');
  // (left open when he does not close it)
  const R2 = walk(1, null, 6.5, { close: false });
  assert.ok(R2.r.left && R2.w.doors[0].open);
});

test('the door ahead on a way: walkDoorAhead begins the walk; the way behind him dropped after', () => {
  const { w, sim } = doorWorld(1);
  const e = { p: [2.5, 0, 3.8], yaw: 0 };
  const pts = [[2.5, 0, 4.6], [2.5, 0, 6.2], [2.5, 0, 9]];
  const P = walkDoorAhead(sim, e, pts, { rand: () => 0.99 });
  assert.ok(P && e.doorWalk === P, 'begun');
  assert.equal(walkDoorAhead(sim, e, pts), null, 'not twice');
  for (let i = 0; i < 1000 && e.doorWalk; i++) {
    w.time += 0.02;
    stepDoorWalk(sim, e, 0.02, fake(w));
  }
  assert.equal(pastDoor(w, P, pts), 1, 'the point before the door dropped');
});

test('a squad member: through a shut door at a walk on a routine move; alerted, it is shoved open', () => {
  const { w, sim } = doorWorld(1);
  const m = { p: [2.5, 0, 3.8], yaw: 0, path: [[2.5, 0, 4.6], [2.5, 0, 6.2], [2.5, 0, 9]], pathI: 0 };
  const sq = Object.create(SquadAI.prototype);
  Object.assign(sq, { time: 0, host: { doorSim: () => sim, floor: () => 0 }, threat: null, inv: null, clearing: null, breach: null });
  assert.equal(sq.doorOnHisWay(m, 'walk'), true, 'his walk through it begun');
  assert.ok(m.doorWalk);
  for (let i = 0; i < 1000 && m.doorWalk; i++) {
    w.time += 0.02;
    sq.time += 0.02;
    sq.doorStep(m, 0.02);
  }
  assert.ok(m.p[2] > 5.5, 'through it');
  assert.ok(m.pathI >= 1, 'the point behind him passed');
  // alerted: no walk; shoved open as he comes to it
  const B = doorWorld(1);
  const m2 = { p: [2.5, 0, 4.4], yaw: 0, path: [[2.5, 0, 6.2]], pathI: 0 };
  const sq2 = Object.create(SquadAI.prototype);
  Object.assign(sq2, { time: 0, host: { doorSim: () => B.sim, floor: () => 0 }, threat: [0, 0, 0], inv: null, clearing: null, breach: null });
  assert.equal(sq2.doorOnHisWay(m2, 'run'), false);
  assert.ok(!m2.doorWalk, 'no walk when alerted');
  assert.ok(B.w.doors[0].open, 'shoved open');
  assert.equal(sq2.doorsLeft?.length, 1, 'left to the squad\'s closer');
  assert.ok(DOOR_WALK.squads.passDoors === true && DOOR_WALK.squads.closer > 0);
});

test('the family: an act\'s walk across a shut door goes through it by its handle (visit)', () => {
  assert.ok(ACTOR_ACTS.includes('visit'));
  const sim = createSimulation({ world: { size: [30, 6, 20], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 12, z: 10 }, { type: 'wall', params: { length: 6, height: 2.5, thickness: 0.5, material: 'brick' }, x: 15, z: 10, y: 'auto', rotation: 90 }], noFire: true });
  sim.step(sim.dt);
  const w = sim.world, e = w.enemies[0];
  // (a 1 m door in the wall: its voxels at z 9.5 … 10.5 under 2.05 m, not the ground's: those solid out in the room too)
  const at = (x, y, z) => Math.floor(x / w.h) + w.nx * (Math.floor(y / w.h) + w.ny * Math.floor(z / w.h));
  const voxels = [];
  for (let x = 14.5 + w.h / 2; x < 15.5; x += w.h) for (let y = w.h / 2; y < 2.05; y += w.h) for (let z = 9.5 + w.h / 2; z < 10.5; z += w.h) {
    const i = at(x, y, z);
    if (w.mat[i] && !w.mat[at(12, y, 10)] && !voxels.includes(i)) voxels.push(i);
  }
  assert.ok(voxels.length > 10, 'the wall there');
  const k = w.doors.length;
  for (const i of voxels) w.doorTag[i] = k + 1;
  w.doors.push({ name: 'test door', voxels, glass: [], open: false, center: [15, 1, 10], rig: null });
  e.p = [12, e.p[1], 10];
  visit(sim, e, [18, 0, 10], { home: e.p.slice(), every: 2 });
  const seen = new Set();
  let walked = false;
  for (let i = 0; i < 30 / sim.dt && e.act?.k !== 1; i++) {
    sim.step(sim.dt);
    seen.add(e.anim);
    if (e.doorWalk) walked = true;
  }
  assert.ok(walked, 'his walk through the door');
  assert.ok(['doorPush', 'doorPull'].some((c) => seen.has(c)), `a door clip played (${[...seen].join(', ')})`);
  assert.ok(e.p[0] > 17, `in the other room (${e.p[0].toFixed(2)})`);
});

test('the clip editor\'s keys on the object\'s tracks: keyed, taken out, kept in this browser, back to the rules\'', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const E = clipObjectEdits('doorPush', { storage });
  assert.ok(E && E.length === clipLength('doorPush'));
  assert.deepEqual(E.tracks().map((t) => t.id), ['open', 'travel', 'hand']);
  assert.equal(clipObjectEdits('carEnter', { storage }).tracks().length, 0, 'a car clip: its vehicle\'s part clip');
  const n0 = E.tracks()[0].keys.length;
  E.setKey('open', 0.8, [0.3]);
  assert.equal(E.tracks()[0].keys.length, n0 + 1);
  assert.ok(Math.abs(clipObjectState('doorPush', 0.8).open - 0.3) < 1e-6, 'the stage reads the edit at once');
  E.setKey('open', 0.81, [0.35]);
  assert.equal(E.tracks()[0].keys.length, n0 + 1, 'a key at the same time: its value');
  assert.ok(E.edited());
  assert.ok(E.save());
  assert.ok(JSON.parse(mem.get(CLIP_OBJECT_EDITS_KEY)).clips.doorPush.open);
  // (the rules' again, then the kept edit laid over them as the Rig mounts)
  setClipObjectTracks('doorPush', null);
  assert.ok(!clipObjectTracks('doorPush').edited);
  assert.equal(loadClipObjectEdits(storage), 1);
  assert.ok(clipObjectTracks('doorPush').edited);
  assert.ok(E.removeKey('open', 0.8));
  assert.equal(E.tracks()[0].keys.length, n0);
  E.reset();
  assert.ok(!clipObjectTracks('doorPush').edited);
  assert.equal(JSON.parse(mem.get(CLIP_OBJECT_EDITS_KEY)).clips.doorPush, undefined);
  assert.deepEqual(clipObjectOf('doorPush').open, CLIP_OBJECT_RULES.clips.doorPush.open, 'the rules\' tracks untouched');
});

test('the car clips on the scene\'s own vehicle: its own part clip, its times scaled', () => {
  const L = { 'car.getIn': 6, 'suv.getIn': 7.5, 'van.getOut': 7 };
  const lengths = (id) => L[id] ?? 0;
  const a = vehicleClip('carEnter', 'car', lengths);
  assert.equal(a.id, 'car.getIn');
  const b = vehicleClip('carDoorClose', 'suv', lengths);
  assert.equal(b.id, 'suv.getIn');
  assert.ok(Math.abs(b.from - clipObjectOf('carDoorClose').object.from * 1.25) < 1e-9);
  assert.equal(vehicleClip('carExit', 'van', lengths).id, 'van.getOut');
  assert.equal(vehicleClip('carEnter', 'tank', lengths).id, 'car.getIn', 'not a vehicle of the rules: the car');
  assert.equal(vehicleClip('doorPush', 'suv', lengths), null);
  assert.deepEqual(CLIP_OBJECT_RULES.vehicles, ['car', 'suv', 'van']);
});
