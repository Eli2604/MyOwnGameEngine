import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene, zoneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('her place in the Fantasy world: the frigate prop gets her ship, held to her voxels, rocking on the bay; her anchor falls to the voxel sea bed', () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  assert.equal(w.frigates?.length, 1, 'one ship');
  const F = w.frigates[0];
  const s = F.ship;
  assert.equal(F.level, w.sea.level);
  assert.ok(s.hold, 'held where her voxels are');
  assert.equal(s.sails.mainCourse.set, 0, 'at anchor, her sails furled (the model’s sails parameter)');
  const p0 = F.pr.p;
  for (let k = 0; k < 150; k++) sim.step(sim.dt);
  const p = s.state.position;
  assert.ok(Math.hypot(p[0] - p0[0], p[2] - p0[2]) < 0.5, `still over her voxels (${Math.hypot(p[0] - p0[0], p[2] - p0[2]).toFixed(2)} m off)`);
  assert.ok(Math.abs(p[1] - w.sea.level) < 1, 'afloat at the sea’s level');
  assert.ok(s.cost.total < 15, `${s.cost.total.toFixed(2)} ms a step`);
  // the anchor: down to the voxel bottom
  assert.ok(s.letGo('bower.starboard').ok);
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  const a = s.anchors['bower.starboard'];
  assert.equal(a.state, 'bottom');
  const floor = F.floor(a.p[0], a.p[2]);
  assert.ok(floor < w.sea.level - 4 && Math.abs(a.p[1] - floor - 0.15) < 1e-6, `on the sea bed ${(w.sea.level - floor).toFixed(1)} m down`);
  assert.ok(s.fx.some((e) => e.kind === 'sediment'));
  // a gun fired: heard, its splash out in the bay
  const G = 'gun.port.5';
  s.readyGun(G);
  assert.ok(s.fire(G, { lit: true, by: 'gunner', at: s.vent(G) }).ok);
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  assert.ok(w.events.some((e) => e.type === 'cannon'), 'the gun heard');
  assert.ok(s.fx.some((e) => e.kind === 'splash' || e.kind === 'ricochet' || e.kind === 'strike'), 'the ball landed');
});

test('under way: her voxels taken up (their state kept), her decks a walk body that sails with her and carries a walker; warped back to her berth, her voxels put back as they were', async () => {
  const { getUnderWay, warpToBerth } = await import('../src/ship/frigateWorld.js');
  const { bodyAt, bodyFloorAt, toBody, fromBody } = await import('../src/sim/walkBodies.js');
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  sim.weather.windSpeed = 0;
  sim.step(sim.dt);
  const F = w.frigates[0];
  const s = F.ship;
  const own = () => {
    let n = 0, sum = 0;
    for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === F.owner) (n++, (sum += w.mat[i] * (i % 997)));
    return [n, sum];
  };
  const before = own();
  assert.ok(before[0] > 10000, `${before[0]} voxels of her`);
  // a cask's worth of heat in her: kept through the voyage
  let hot = -1;
  for (let i = 0; i < w.N && hot < 0; i++) if (w.mat[i] && w.owner[i] === F.owner) hot = i;
  w.temp[hot] = 140;
  assert.ok(getUnderWay(sim, F));
  assert.equal(own()[0], 0, 'her voxels taken up');
  assert.equal(F.mode, 'underWay');
  assert.equal(s.hold, null);
  const B = F.body;
  assert.ok(w.walkBodies.includes(B) && B.boxes.length > 400, `her decks a walk body (${B.boxes.length} boxes)`);
  // a walker on her upper deck amidships
  const deckAt = s.toWorld([0, 3.75, 2]);
  const floor = bodyFloorAt(w, deckAt[0], deckAt[2], deckAt[1] + 0.5);
  assert.ok(Math.abs(floor - deckAt[1]) < 0.15, `the deck under him (${floor.toFixed(2)} for ${deckAt[1].toFixed(2)})`);
  assert.equal(bodyAt(w, deckAt[0], floor, deckAt[2]), B);
  const local = toBody(B, deckAt[0], floor, deckAt[2]);
  // her boats tow her 30 m ahead and round
  s.tow = { at: [22, 0, 0], F: [6e4, 0, -2e4] };
  for (let k = 0; k < 250; k++) sim.step(sim.dt);
  s.tow = null;
  const moved = Math.hypot(B.origin[0] - F.berth.x, B.origin[2] - F.berth.z);
  assert.ok(moved > 10, `the body sailed with her (${moved.toFixed(1)} m)`);
  // (he rides along: where he was in her, now in the world)
  const now = fromBody(B, local[0], local[1], local[2]);
  const f2 = bodyFloorAt(w, now[0], now[2], now[1] + 0.5);
  assert.ok(Math.abs(f2 - now[1]) < 0.3, 'still on her deck');
  assert.equal(own()[0], 0, 'no voxels left behind at her berth');
  // back to her berth
  assert.ok(warpToBerth(sim, F, 1.0));
  // (some 120 m out at 2 m/s: her way taken off her, towed back at 1 m/s, turned to her heading: ~5 min)
  for (let k = 0; k < 2000 && F.mode !== 'berth'; k++) sim.step(sim.dt);
  assert.equal(F.mode, 'berth', 'warped in and berthed');
  const after = own();
  assert.deepEqual(after, before, 'every voxel of her back where it was');
  assert.ok(w.temp[hot] > 100, 'with its heat');
  assert.ok(!w.walkBodies.includes(B), 'her deck body gone: the voxels are her decks again');
  assert.ok(s.hold, 'held over them');
});

test('the demonstration: under way, her anchor let go and weighed, cast off the wind by her boats and under sail, her deck body with her', async () => {
  const { sailDemo } = await import('../src/ship/frigateWorld.js');
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  sim.weather.windSpeed = 9;
  sim.weather.windDir = 180;
  sim.step(sim.dt);
  const F = w.frigates[0];
  const P = sailDemo(sim, F);
  assert.equal(F.mode, 'underWay');
  for (let k = 0; k < 1200 && !(P.phase === 'sail' && P.tPhase > 60); k++) sim.step(sim.dt);
  const phases = P.log.map((q) => q[1]);
  for (const ph of ['weigh', 'cast', 'sail']) assert.ok(phases.includes(ph), `${ph} (${phases.join(' → ')})`);
  const s = F.ship;
  assert.ok(s.state.knots > 2, `making way (${s.state.knots.toFixed(1)} kn)`);
  assert.ok(Object.values(s.sails).filter((q) => q.set > 0.9).length >= 6, 'plain sail set (the spanker and mizzen topsail in while she wears)');
  const p = s.toWorld([0, 0, 0]);
  assert.ok(Math.hypot(F.body.origin[0] - p[0], F.body.origin[2] - p[2]) < 1e-6 && F.body.R.every(Number.isFinite), 'her deck body where she is');
});
