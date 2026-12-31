// The castle's court and approach (PLAN3 BR): the pond and its fountain wall (models/castleCourt.js,
// sim/castleCourt.js), the drawbridge over the ditch, the ancient oak and the cherry avenue
// (models/tree.js ancientOak, models/treeKinds.js sakura, sim/foliage.js held bloom).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { buildScene } from '../src/models/voxelizer.js';
import { MAT } from '../src/sim/materials.js';
import { F_BURNING } from '../src/sim/world.js';
import { pondBudget, setDrawbridge, drawbridgeNear, useDrawbridge, stepCastleCourt, bridgeTip, jetPath, RAISE_T, ALARM_DELAY } from '../src/sim/castleCourt.js';
import { bodySolidAt, bodyFloorAt } from '../src/sim/walkBodies.js';
import { StoryRunner } from '../src/story/runner.js';
import { newStory, addNode, addEdge } from '../src/story/story.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { CASTLE_AT, CHERRY_AVENUE } from './fantasyFrame.mjs';
import { CASTLE_APPROACH, dragonIsleHeight, onRoad } from '../tools/authoring/lands/dragonIsle.js';

/** The court on its own: a pond, its wall, the drawbridge over a ditch (a strip of the castle's frame). */
const court = (params = {}) =>
  createSimulation({ world: { size: [40, 9, 14], h: 0.3, ground: 'concrete' }, exposure: 'outdoor', objects: [{ type: 'castleCourt', params, x: 21, z: 7, y: 4.5 }], weather: { windSpeed: 0, rainRate: 0 }, noFire: true });
const finite = (v) => (Array.isArray(v) ? v.every(finite) : Number.isFinite(v));

test('the pond holds its water and the spouts feed it: its level kept, nothing made, nothing lost', () => {
  const sim = court();
  const w = sim.world;
  const F = w.fountains[0];
  assert.equal(F.spouts.length, 3, 'three lion heads');
  let outside = 0;
  for (let t = 0; t < 30; t += 0.1) sim.step(0.1);
  const b = pondBudget(w, F);
  // the jets came down into it (each lands inside the coping, after its flight)
  for (const s of F.spouts) {
    assert.ok(s.T > 0.3 && s.T < 1.5, `a jet's flight ${s.T}`);
    assert.ok(Math.hypot(s.land[0] - F.pond.c[0], s.land[2] - F.pond.c[2]) < F.pond.r - 0.3, 'it lands in the pond');
  }
  assert.ok(b.inFlight > 0.5, `water in the air: ${b.inFlight}`);
  // the level stays: the pond holds what it had, less what is in the air (and what its stone took up)
  assert.ok(Math.abs(b.now + b.inFlight - b.start) < 0.002 * b.start, `${JSON.stringify(b)}`);
  // no leak: every kg accounted for (soaked into its lining, topped up by its spring)
  assert.ok(Math.abs(b.balance) < 0.2, `balance ${b.balance}`);
  // no water anywhere but in the pond
  const cols = new Set(F.cols.flat());
  for (let k = 0; k < w.solidCount; k++) if (w.mat[w.solids[k]] === MAT.water && !cols.has(w.solids[k])) outside++;
  assert.equal(outside, 0, 'none spilt');
  // what the hose and the rain put in goes over the weir: the level does not rise
  const top = F.cols.map((c) => c[F.topK + 1]).filter((i) => !w.mat[i]);
  for (const i of top.slice(0, 40)) w.setVoxel(i, MAT.water, { temp: w.ambient });
  w.rebuildLists?.();
  for (let t = 0; t < 2; t += 0.1) sim.step(0.1);
  const b2 = pondBudget(w, F);
  assert.ok(b2.overflow > 100, `over the weir: ${b2.overflow}`);
  assert.ok(Math.abs(b2.now + b2.inFlight - b.start) < 0.002 * b.start, 'still at its level');
  assert.ok(F.cols.every((c) => w.mat[c[F.topK + 1]] !== MAT.water), 'its surface flat');
  assert.ok(finite([b2.now, b2.inFlight, b2.soaked, b2.spring, b2.overflow, b2.balance]), 'no NaN');
});

test('a fire boiling the pond down: the spring tops it up from behind the wall', () => {
  const sim = court();
  const w = sim.world;
  const F = w.fountains[0];
  sim.step(0.1);
  // (a bucket's worth taken out of its top layer)
  const V = 1000 * w.h ** 3;
  let taken = 0;
  for (const c of F.cols.slice(0, 30)) {
    w.fuel[c[F.topK]] -= 0.5;
    taken += 0.5 * V;
  }
  for (let t = 0; t < 40; t += 0.1) sim.step(0.1);
  const b = pondBudget(w, F);
  assert.ok(b.spring > taken * 0.9, `the spring: ${b.spring} of ${taken}`);
  assert.ok(Math.abs(b.now + b.inFlight - b.start) < 0.003 * b.start, 'back at its level');
});

test('the drawbridge: down it is a floor over the ditch; the windlass raises it, up it shuts the gate; down again', () => {
  const sim = court();
  const w = sim.world;
  const B = w.drawbridges[0];
  const step = (s) => {
    for (let t = 0; t < s; t += 0.1) stepCastleCourt(sim, 0.1);
  };
  stepCastleCourt(sim, 0.1);
  const deck = w.doors[B.deck], upd = w.doors[B.upd];
  assert.ok(deck.voxels.length > 50 && upd.voxels.length > 50);
  assert.ok(deck.locked && upd.locked, "its doors are its windlass's (a guard does not open them)");
  assert.equal(B.state, 'down');
  // down: you walk (and drive) on it, over the ditch
  const mid = [B.hinge[0] + B.out[0] * B.length * 0.5, B.hinge[1], B.hinge[2] + B.out[2] * B.length * 0.5];
  assert.ok(Math.abs(bodyFloorAt(w, mid[0], mid[2], mid[1] + 1) - (B.hinge[1] + 0.06)) < 0.02, 'its deck the floor');
  assert.equal(w.mat[w.voxelAt(mid[0], mid[1] - 0.15, mid[2])], MAT.oak, 'its deck in the grid: oak');
  const gate = [B.hinge[0] + B.out[0] * 0.15, B.hinge[1] + 1.4, B.hinge[2]];
  assert.ok(!bodySolidAt(w, ...gate) && !w.mat[w.voxelAt(...gate)], 'the gate open');
  // E at the windlass: up it goes
  assert.equal(drawbridgeNear(w, B.lever), B);
  assert.equal(drawbridgeNear(w, [B.lever[0] + 5, B.lever[1], B.lever[2]]), null);
  assert.match(useDrawbridge(w, B), /rises/);
  assert.equal(B.state, 'raising');
  assert.equal(w.mat[w.voxelAt(mid[0], mid[1] - 0.15, mid[2])], 0, 'off its bearings: its deck out of the grid');
  step(RAISE_T / 2);
  assert.ok(B.angle > 0.4 && B.angle < 1.2, `half way: ${B.angle}`);
  // (moving, it is a body turning on its hinge: what stands on it is on a slope)
  const f = bodyFloorAt(w, mid[0], mid[2], mid[1] + 4);
  assert.ok(f > B.hinge[1] + 0.5, `its deck lifted: ${f}`);
  assert.ok(finite(B.body.R) && finite(bridgeTip(B)), 'no NaN');
  step(RAISE_T);
  assert.equal(B.state, 'up');
  assert.ok(bodySolidAt(w, ...gate), 'up: it stands across the gate');
  assert.equal(w.mat[w.voxelAt(...gate)], MAT.oak, 'and shuts it in the grid');
  assert.equal(bodyFloorAt(w, mid[0], mid[2], mid[1] + 1), -Infinity, 'no floor over the ditch');
  // let down: the gate open, the deck back
  setDrawbridge(w, false, 'hand');
  assert.equal(B.state, 'lowering');
  assert.equal(w.mat[w.voxelAt(...gate)], 0);
  step(RAISE_T * 1.5);
  assert.equal(B.state, 'down');
  assert.equal(w.mat[w.voxelAt(mid[0], mid[1] - 0.15, mid[2])], MAT.oak);
  assert.deepEqual(B.log, ['raising:hand', 'up:hand', 'lowering:hand', 'down:hand']);
  assert.ok(w.events.filter((e) => e.type === 'drawbridge').length === 4, 'heard (the creak, the thud)');
});

test('the drawbridge from a story, the director, and the guards on an alarm', () => {
  const sim = court();
  const w = sim.world;
  const B = w.drawbridges[0];
  const step = (s) => {
    for (let t = 0; t < s; t += 0.1) {
      w.time += 0.1;
      stepCastleCourt(sim, 0.1);
    }
  };
  stepCastleCourt(sim, 0.1);
  // a story's edge: { action: { drawbridge: 'up' } }
  const S = newStory('The siege');
  const n = addNode(S, { kind: 'moment', label: 'They pull up the bridge' });
  addEdge(S, S.nodes[0].id, n.id, { action: { drawbridge: 'up' } });
  const R = new StoryRunner({ getSim: () => sim, say() {}, load() {} });
  R.start(S);
  assert.equal(B.state, 'raising');
  assert.equal(B.by, 'story');
  step(RAISE_T + 1);
  setDrawbridge(w, false, 'director');
  step(RAISE_T + 1);
  assert.equal(B.state, 'down');
  // an alarm: a guard by the windlass runs to it, up it goes
  w.enemies.push({ p: [B.lever[0] + 2, B.lever[1], B.lever[2]], health: 100, state: 'patrol' });
  w.events.push({ type: 'shout', pos: [B.hinge[0] + B.out[0] * 20, B.hinge[1], B.hinge[2] + B.out[2] * 20], time: w.time });
  step(ALARM_DELAY - 0.5);
  assert.equal(B.state, 'down', 'he is on his way');
  step(1);
  assert.equal(B.state, 'raising');
  assert.equal(B.by, 'guards');
  assert.ok(B.log.includes('alarm:guards'));
  // no guard to work it: an alarm does nothing to it
  const s2 = court();
  const B2 = s2.world.drawbridges[0];
  stepCastleCourt(s2, 0.1);
  s2.world.events.push({ type: 'alarm', pos: B2.hinge.slice(), time: 0 });
  for (let t = 0; t < 6; t += 0.1) stepCastleCourt(s2, 0.1);
  assert.equal(B2.state, 'down');
});

test('the drawbridge burns: its deck burnt through, it is gone', () => {
  const sim = court();
  const w = sim.world;
  const B = w.drawbridges[0];
  stepCastleCourt(sim, 0.1);
  const d = w.doors[B.deck];
  for (const i of d.voxels.slice(0, Math.ceil(d.voxels.length * 0.7))) w.clearVoxel(i);
  stepCastleCourt(sim, 0.1);
  assert.equal(B.state, 'burnt');
  assert.equal(B.body.boxes.length, 0, 'nothing to walk on');
  assert.equal(setDrawbridge(w, true), 'burnt');
});

test('the ancient oak and the cherries: hero form, blossom held, petals drifting and lying; they burn', () => {
  const w = buildScene({ world: { size: [18, 16, 18], h: 0.3 }, objects: [{ type: 'ancientOakTree', params: {}, x: 9, z: 9 }] }).world;
  const t = w.trees[0];
  assert.equal(t.kind, 'ancientOak');
  // a massive short bole, roots out over the ground, limbs reaching wide, a hollow
  const trunk = t.segs.filter((s) => s.trunk);
  assert.ok(trunk.length >= 4 && trunk[0].r > 0.9, 'a massive bole');
  assert.ok(Math.max(...trunk.map((s) => s.b[1])) - w.h < 3.6, 'short');
  const roots = t.segs.filter((s) => !s.trunk && Math.min(s.a[1], s.b[1]) < w.h + 0.1);
  assert.ok(roots.length >= 10, `exposed roots: ${roots.length}`);
  const reach = Math.max(...t.segs.map((s) => Math.hypot(s.b[0] - 9, s.b[2] - 9)));
  assert.ok(reach > 6, `a broad crown: ${reach}`);
  const low = t.segs.filter((s) => !s.trunk && s.r > 0.15 && Math.hypot(s.b[0] - 9, s.b[2] - 9) > 3 && s.b[1] < w.h + 4.5);
  assert.ok(low.length >= 3, 'huge limbs reaching out low');
  assert.ok(t.hollow && finite(t.hollow.p) && finite(t.hollow.n), 'its hollow');
  // the cherry: held in bloom, its petals coming down
  const sim = createSimulation({ world: { size: [12, 9, 12], h: 0.3, ground: 'soil' }, exposure: 'outdoor', objects: [{ type: 'sakuraTree', params: { bloom: 1 }, x: 6, z: 6, y: 'auto' }], weather: { windSpeed: 2, rainRate: 0 }, noFire: true });
  const ck = sim.world.trees[0];
  assert.equal(ck.kind, 'sakura');
  assert.equal(ck.bloom, 1);
  for (let k = 0; k < 40; k++) sim.step(0.1);
  assert.ok(ck.foliage.flower > 0.9 && ck.foliage.leaf < 0.3, 'in flower, its leaves only breaking');
  const L = sim.world.litter;
  assert.ok(L.ground.filter((q) => q.kind === 'petal').length > 100, 'petals lying round it');
  assert.ok(L.flying.some((q) => q.kind === 'petal'), 'petals drifting down');
  assert.ok(L.ground.every((q) => finite(q.p)), 'no NaN');
  // they burn
  for (const [type, params] of [['ancientOakTree', {}], ['sakuraTree', { bloom: 1 }]]) {
    const s = createSimulation({ world: { size: type === 'sakuraTree' ? [10, 8, 10] : [18, 16, 18], h: 0.3, ground: 'soil' }, exposure: 'outdoor', objects: [{ type, params, x: type === 'sakuraTree' ? 5 : 9, z: type === 'sakuraTree' ? 5 : 9, y: 'auto', ignite: true }], weather: { windSpeed: 1, rainRate: 0, humidity: 0.3 } });
    let burning = 0;
    for (let k = 0; k < 40; k++) s.step(0.1);
    const o = s.world.trees[0].owner;
    for (let k = 0; k < s.world.solidCount; k++) {
      const i = s.world.solids[k];
      if (s.world.owner[i] === o && s.world.flags[i] & F_BURNING) burning++;
    }
    // (the fire lit round its trunk at its ignite point: the cherry's limbs fork from higher since its crown is clumps,
    // AAA-8, so its 0.6 m ball takes 4 voxels of its bole where it took 7 with the limbs' feet)
    assert.ok(burning > 3, `${type}: ${burning} burning`);
  }
});

test('the castle in the Fantasy world: its gate north up the spur, the ditch and the bridge, the court, the oak, the cherry avenue', () => {
  const A = CASTLE_APPROACH;
  // the spur level to the ditch, the ditch cut across it, the road up it between the cherries
  assert.ok(Math.abs(dragonIsleHeight(A.x, 18) - A.level) < 1e-9 && dragonIsleHeight(A.x, (A.ditch.z0 + A.ditch.z1) / 2) < A.level - 3);
  assert.ok(onRoad(A.x, 17) && !onRoad(A.x - 3, 17));
  assert.equal(CHERRY_AVENUE.length, 8);
  for (const c of CHERRY_AVENUE) assert.ok(Math.abs(c.x - A.x) > 2 && c.z < A.ditch.z0 && Math.abs(dragonIsleHeight(c.x, c.z) - A.level) < 3.5, 'either side of the road, on the spur');
  const sim = createSimulation({ ...cloneScene(SCENARIOS.fantasy), zone: 'castle', noFire: true });
  const w = sim.world;
  const P = SCENARIOS.fantasy.zones.castle;
  const kinds = w.trees.map((t) => t.kind);
  assert.equal(kinds.filter((k) => k === 'ancientOak').length, 1);
  assert.equal(kinds.filter((k) => k === 'sakura').length, 8);
  assert.ok(w.trees.filter((t) => t.kind === 'sakura').every((t) => t.bloom === 1));
  const B = w.drawbridges[0], F = w.fountains[0];
  // the gate faces north: the bridge goes out to -z, from the gatehouse to the ditch's far side
  assert.ok(B.out[2] < -0.99, 'out to the north');
  const hingeZ = B.hinge[2] + P.origin[2];
  assert.ok(Math.abs(hingeZ - (CASTLE_AT[1] - 13.5)) < 0.05, `at the gatehouse's face: ${hingeZ}`);
  assert.ok(hingeZ - B.length < A.ditch.z0 - 0.3, 'bearing on the far side');
  // the pond at the courtyard's middle, the oak by it
  const pc = [F.pond.c[0] + P.origin[0], F.pond.c[2] + P.origin[2]];
  assert.ok(Math.hypot(pc[0] - CASTLE_AT[0], pc[1] - CASTLE_AT[1]) < 1.5, 'the pond at the middle');
  const oak = w.trees.find((t) => t.kind === 'ancientOak');
  const foot = oak.segs[0].a;
  const d = Math.hypot(foot[0] + P.origin[0] - pc[0], foot[2] + P.origin[2] - pc[1]);
  assert.ok(d > F.pond.r + 1 && d < F.pond.r + 6, `the oak by the pond: ${d}`);
  // a few steps: the jets, the water, the bridge's body: nothing NaN
  for (let k = 0; k < 10; k++) sim.step(0.1);
  assert.ok(finite(B.body.R) && finite(B.body.origin) && F.spouts.every((s) => finite(s.land)), 'no NaN');
  assert.ok(Math.abs(pondBudget(w, F).balance) < 0.5);
});

test('a jet arcs from its mouth down to the water', () => {
  const J = jetPath({ p: [0, 1.4, 0], v: [-2.75, 0.95, 0] }, 0, 10);
  assert.ok(Math.abs(J.land[1]) < 1e-9 && J.land[0] < -1.5 && J.land[0] > -2.5);
  assert.ok(Math.max(...J.pts.map((q) => q[1])) > 1.4, 'up first, then down');
});
