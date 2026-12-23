import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene, zoneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('her place in the Fantasy world: the frigate prop gets her ship, held to her voxels, rocking on the bay; her anchor falls to the voxel sea bed', () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  assert.equal(w.frigates?.filter((f) => f.nation === 'spain').length, 1, 'one ship of hers (and a British frigate out at sea)');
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
  const { getUnderWay, warpToBerth } = await import('../src/vehicles/water/frigateWorld.js');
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
  // a cask's worth of heat in her, and a charred timber: kept through the voyage (the heat cooling in
  // her as she goes, src/vehicles/water/frigateWorld.js stepStashFire: so a voxel inside her timbers, well above
  // her waterline; one under it is quenched by the sea, as her lowest voxel would be)
  const wl = s.toWorld([0, 0, 0])[1];
  const hers = (i) => i >= 0 && i < w.N && w.mat[i] && w.owner[i] === F.owner;
  let hot = -1;
  for (let i = 0; i < w.N && hot < 0; i++) {
    if (!hers(i) || w.center(...w.coords(i))[1] < wl + 2) continue;
    if ([1, -1, w.nx, -w.nx, w.nx * w.ny, -w.nx * w.ny].every((o) => hers(i + o))) hot = i;
  }
  assert.ok(hot >= 0, 'a voxel inside her timbers');
  w.temp[hot] = 140;
  w.char[hot] = 0.4;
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
  // (still warm after some six minutes cooling in her: carried and put back, not reset to the air's)
  assert.ok(w.temp[hot] > w.ambient + 15, `with its heat (${w.temp[hot].toFixed(1)} °C)`);
  assert.ok(Math.abs(w.char[hot] - 0.4) < 1e-6, 'and its char');
  assert.ok(!w.walkBodies.includes(B), 'her deck body gone: the voxels are her decks again');
  assert.ok(s.hold, 'held over them');
});

test('the demonstration: under way, her anchor let go and weighed by her crew, cast off the wind by her boats, sail made by the men (the sails move only while they haul), her deck body with her', async () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  sim.weather.windSpeed = 9;
  sim.weather.windDir = 180;
  sim.step(sim.dt);
  const F = w.frigates[0];
  const C = F.crew;
  // (the app's way in: ui/frigateOrders.js '=')
  const { sailingMaster } = await import('../src/ui/frigateOrders.js');
  const P = sailingMaster(C, F);
  assert.ok(P && F.demo?.pilot === P && P.crew === C, 'the master has her, his orders through her crew');
  assert.equal(F.mode, 'underWay');
  const s = F.ship;
  // (every sail's set watched: it may move only while a gang of the crew hauls on it)
  const prev = Object.fromEntries(Object.entries(s.sails).map(([id, q]) => [id, q.set]));
  let unhauled = 0, hauled = 0;
  for (let k = 0; k < 2600 && !(P.phase === 'sail' && P.tPhase > 60); k++) {
    sim.step(sim.dt);
    for (const [id, q] of Object.entries(s.sails)) {
      if (Math.abs(q.set - prev[id]) > 0.002) {
        if (C.tasks.some((T) => T.sailId === id && T.hauling)) hauled++;
        else unhauled++;
      }
      prev[id] = q.set;
    }
  }
  const phases = P.log.map((q) => q[1]);
  for (const ph of ['riding', 'weigh', 'cast', 'sail']) assert.ok(phases.includes(ph), `${ph} (${phases.join(' → ')})`);
  const said = C.log.map((l) => l.text).join(' | ');
  for (const o of ['letGo bower.starboard', 'weigh bower.starboard', 'setAll']) assert.ok(said.includes(o), `the crew told: ${o} (${said})`);
  assert.equal(unhauled, 0, `no sail moved without men hauling (${hauled} hauled)`);
  assert.ok(hauled > 20, `${hauled} steps of hauling`);
  assert.ok(s.capstan.clicks > 10, 'the capstan heaved round by the men');
  assert.ok(s.state.knots > 2, `making way (${s.state.knots.toFixed(1)} kn)`);
  assert.ok(Object.values(s.sails).filter((q) => q.set > 0.9).length >= 4, 'sail made (the rest of plain sail still being set)');
  const p = s.toWorld([0, 0, 0]);
  assert.ok(Math.hypot(F.body.origin[0] - p[0], F.body.origin[2] - p[2]) < 1e-6 && F.body.R.every(Number.isFinite), 'her deck body where she is');
});
