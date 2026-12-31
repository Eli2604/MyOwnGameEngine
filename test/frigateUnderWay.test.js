import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene, zoneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { getUnderWay, warpToBerth, hullHit, strikeUnderWay, missileHitsHer, carryFrigate, shipPlaceAt, burningAboard } from '../src/vehicles/ship/frigateWorld.js';

const place = () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  sim.weather.windSpeed = 0;
  sim.step(sim.dt);
  return sim;
};
const own = (w, F) => {
  let n = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === F.owner) n++;
  return n;
};
const home = (sim, F) => {
  warpToBerth(sim, F, 1.0);
  for (let k = 0; k < 2500 && F.mode !== 'berth'; k++) sim.step(sim.dt);
  assert.equal(F.mode, 'berth', 'warped home and berthed');
};

test('under way: round shot through her side breaks her (stashed) voxels, she feels the blow; berthed again the hole is there. A rocket breaks more, a burning arrow heats her planking for her berth; she will not get under way on fire', () => {
  const sim = place();
  const w = sim.world;
  const F = w.frigates[0];
  const s = F.ship;
  const before = own(w, F);
  assert.ok(getUnderWay(sim, F));
  // an 18-pounder ball from 40 m off her port beam, at her side amidships on the gun deck (her
  // hold below is full of ballast: a ball stops in it)
  const at = s.toWorld([2, 2.5, 0]);
  const from = s.toWorld([2, 2.5, 40]);
  const d = [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
  const L = Math.hypot(...d);
  const ball = { p: from.slice(), v: d.map((x) => (x / L) * 420), m: 8.2, from: 'test' };
  const H = hullHit(F, from, s.toWorld([2, 2.5, -40]));
  assert.ok(H && H.ship === F, 'the shot meets her hull');
  assert.ok(Math.abs(Math.abs(H.q[2]) - 5.5) < 1.5, `at her side (${H.q.map((v) => v.toFixed(1)).join(', ')})`);
  const vy0 = s.body.vz, wy0 = s.body.wr;
  const r = strikeUnderWay(sim, F, ball, H);
  assert.ok(r.broke >= 2 && r.broke < 20, `${r.broke} voxels broken`);
  assert.ok(r.through, 'in through one side and out through the other');
  assert.ok(Math.abs(s.body.vz - vy0) + Math.abs(s.body.wr - wy0) > 1e-5, 'the blow on her hull');
  assert.ok(w.events.some((e) => e.type === 'roundShot' && /under way/.test(e.name)));
  // a rocket at her quarter
  const rq = s.toWorld([-15, 2, -5.2]);
  assert.ok(missileHitsHer(sim, rq, 'rocket', { p: rq }), 'the rocket stops at her');
  const goneR = F.stash.gone.reduce((a, b) => a + b, 0) - r.broke;
  assert.ok(goneR >= 5, `${goneR} broken by the rocket`);
  // a burning arrow in her bow
  const aq = s.toWorld([15, 3, 4.6]);
  assert.ok(missileHitsHer(sim, aq, 'arrow', { p: aq, burning: true }));
  let hot = 0;
  for (let j = 0; j < F.stash.idx.length; j++) if (F.stash.data.temp[j] >= 320) hot++;
  assert.ok(hot >= 1, `${hot} heated`);
  assert.equal(missileHitsHer(sim, s.toWorld([0, 30, 0]), 'arrow', {}), false, 'over her rail: in the rigging, passes');
  // home: the holes are there
  home(sim, F);
  const gone = F.hits;
  assert.equal(gone, 3);
  const after = own(w, F);
  assert.ok(before - after >= r.broke + goneR - 5 && before - after <= r.broke + goneR, `${before - after} voxels fewer at her berth (${r.broke} + ${goneR} broken)`);
  // (the rocket's and the arrow's heat now burns on her stashed timbers under way, stepStashFire:
  // she may come home alight, so no assertion that nothing burns aboard here)
  for (let i = 0; i < w.N; i++) if (w.owner[i] === F.owner) w.hrr[i] = 0;
  assert.ok(burningAboard(w, F) === 0);
  // on fire she does not get under way
  let i0 = -1;
  for (let i = 0; i < w.N && i0 < 0; i++) if (w.mat[i] && w.owner[i] === F.owner) i0 = i;
  w.hrr[i0] = 5000;
  assert.equal(getUnderWay(sim, F), false);
  assert.match(F.refused, /fire aboard/);
  assert.equal(F.mode, 'berth');
});

test('under way her place’s ways off her ride with her (the entry port’s boat portal); into another place and back she is carried (her frame, lists, deck body), berthed at home with every voxel', () => {
  const A = place();
  const B = place();
  const F = A.world.frigates[0];
  const s = F.ship;
  const pt = A.world.portals.find((q) => q.to === 'village');
  assert.ok(pt, 'the boat at her entry port');
  const pt0 = pt.p.slice();
  const before = own(A.world, F);
  assert.ok(getUnderWay(A, F));
  s.tow = { at: [22, 0, 0], F: [6e4, 0, -2e4] };
  for (let k = 0; k < 150; k++) A.step(A.dt);
  s.tow = null;
  const local = s.toShip(pt.p);
  const moved = Math.hypot(pt.p[0] - pt0[0], pt.p[2] - pt0[2]);
  assert.ok(moved > 5, `the portal sailed with her (${moved.toFixed(1)} m)`);
  assert.ok(Math.abs(local[1] - s.toShip(pt0)[1]) < 3, 'still at her entry port');
  // into place B (its origin 300 m east and 40 m south of A's)
  const d = [300, 0, -40];
  const p0 = s.toWorld([0, 0, 0]);
  carryFrigate(F, A, B, d);
  assert.ok(!A.world.frigates.includes(F) && B.world.frigates.includes(F));
  assert.ok(B.world.props.includes(F.pr) && !A.world.props.includes(F.pr) && F.pr.away);
  assert.ok(B.world.walkBodies.includes(F.body) && !A.world.walkBodies.includes(F.body), 'her deck body in the new place');
  const p1 = s.toWorld([0, 0, 0]);
  assert.ok(Math.abs(p1[0] - (p0[0] - 300)) < 1e-9 && Math.abs(p1[2] - (p0[2] + 40)) < 1e-9, 'where she was, in the new frame');
  assert.ok(Math.abs(F.body.origin[0] - p1[0]) < 1e-9);
  assert.equal(F.owner, -99, 'no voxels of hers there');
  for (let k = 0; k < 20; k++) B.step(B.dt);
  assert.ok(Number.isFinite(s.body.X) && s.state.knots < 10, 'sailing on there');
  // and back, then home
  carryFrigate(F, B, A, d.map((v) => -v));
  assert.equal(F.owner, F.ownerHome);
  assert.deepEqual(F.off, [0, 0, 0]);
  home(A, F);
  assert.equal(own(A.world, F), before, 'every voxel of hers back');
  assert.ok(Math.hypot(pt.p[0] - pt0[0], pt.p[1] - pt0[1], pt.p[2] - pt0[2]) < 1e-9, 'the portal back at her berth');
});

test('which place she is in: the one she is in while inside it; another once 2 m into its box (her own first); between them the one she was in', () => {
  const Z = {
    frigate: { origin: [14, -3, 84], world: { size: [53, 15, 17] } },
    village: { origin: [70, 1, 48], world: { size: [32, 11, 30] } },
    below: { origin: [0, 0, 0], interior: true, world: { size: [500, 9, 500] } },
  };
  assert.equal(shipPlaceAt(Z, 'frigate', [40, 0, 90]), 'frigate');
  assert.equal(shipPlaceAt(Z, 'frigate', [80, 0, 60]), 'village');
  assert.equal(shipPlaceAt(Z, 'frigate', [71, 0, 60]), 'frigate', 'not 2 m in yet');
  assert.equal(shipPlaceAt(Z, 'village', [200, 0, 300]), 'village', 'the open sea: still the village');
  assert.equal(shipPlaceAt(Z, 'village', [30, 0, 92], 'frigate'), 'frigate', 'home again');
});

test('outside her place’s grid her bed is the land of the world of places round it (its heightmap, files/landMaps.js): its depth under her, a coast she can touch or strike', async () => {
  const { LANDS } = await import('../tools/authoring/lands/dragonIsle.js');
  const { landMap } = await import('../src/files/landMaps.js');
  const H = landMap('dragonIsle').height;
  const { landBed, landRock, floorAt } = await import('../src/vehicles/ship/frigateWorld.js');
  const { stepGrounding } = await import('../src/ai/commanders/naval.js');
  const sim = place();
  const w = sim.world;
  const F = w.frigates[0];
  assert.ok(F.land, 'her place’s land known');
  const o = F.land.origin;
  // off the grid, 60 m west of her place and 150 m east: the land's depth there, not 30 m of open sea
  // (the land's heightmap, FEAT-205 (c); on its points, as these are, the land's function to half its 1 cm step)
  for (const [x, z] of [[-60, 10], [150, 30], [40, -20]]) {
    const want = F.level + H(x + o[0], z + o[2]);
    assert.ok(Math.abs(F.floor(x, z) - want) < 1e-9, `the bed at (${x}, ${z}) ${F.floor(x, z).toFixed(1)} = ${want.toFixed(1)}`);
    assert.ok(Math.abs(F.bedAt(x, z) - want) < 1e-9);
    assert.ok(Math.abs(want - (F.level + LANDS.dragonIsle.drawn(x + o[0], z + o[2]))) < 0.0051, `the map at (${x}, ${z}) the land's function`);
  }
  assert.notEqual(F.floor(-60, 10), F.level - 30);
  // inside it, still its voxels
  const vx = floorAt(w, 25, 15, F.level, F.owner);
  assert.equal(F.floor(25, 15), vx);
  // carried 300 m east the land under her is the land 300 m east
  F.off = [300, 0, 0];
  assert.ok(Math.abs(landBed(F, -60, 10) - (F.level + H(-60 + o[0] + 300, 10 + o[2]))) < 1e-9);
  F.off = [0, 0, 0];
  // somewhere on the land’s steep or high ground (rock), off her grid: she strikes it there
  let rock = null;
  for (let x = -40; x < 200 && !rock; x += 2) for (let z = -120; z < 120 && !rock; z += 2) {
    if ((x >= 0 && x < w.size[0] && z >= 0 && z < w.size[2]) || !landRock(F, x, z)) continue;
    rock = [x, z];
  }
  assert.ok(rock, 'rock somewhere on the isle');
  getUnderWay(sim, F);
  const s = F.ship;
  // (her keel under the rock's top, moving: aground)
  const dy = landBed(F, rock[0], rock[1]) - 1 - s.toWorld([10, 0, 0])[1];
  const p = s.toWorld([0, 0, 0]);
  s.body.X += rock[0] - 10 * Math.cos(s.body.yaw) - p[0] + (s.body.X - p[0]) * 0;
  s.body.Z += rock[1] + 10 * Math.sin(s.body.yaw) - p[2];
  s.body.Y += Math.min(0, dy);
  s.body.vx = 2 * Math.cos(s.body.yaw);
  s.body.vz = -2 * Math.sin(s.body.yaw);
  const A = stepGrounding(sim, F);
  assert.ok(A || F.touched, 'she meets the land off her grid');
});

test('under way a fire aboard burns and spreads along her (stashed) timbers, cools when it is out of reach of the flames, its heat and smoke a heater moving with her; a shot’s broken voxels are thrown as debris', async () => {
  const { stepStashFire } = await import('../src/vehicles/ship/frigateWorld.js');
  const sim = place();
  const w = sim.world;
  const F = w.frigates[0];
  const s = F.ship;
  assert.ok(getUnderWay(sim, F));
  // a burning arrow into her side abaft the mainmast, well over her waterline
  const { halfBreadth } = await import('../src/vehicles/ship/frigateLayout.js');
  const aq = s.toWorld([-8, 3.2, halfBreadth(-8, 3.2) - 0.05]);
  assert.ok(missileHitsHer(sim, aq, 'arrow', { p: aq, burning: true }));
  const S = F.stash;
  assert.ok(S.hot.size > 0, 'heated');
  let peak = 0, heater = false;
  for (let k = 0; k < 450; k++) {
    sim.step(sim.dt);
    peak = Math.max(peak, F.fireAboard ?? 0);
    if (F.fireHeater && w.heaters.includes(F.fireHeater)) heater = true;
  }
  assert.ok(peak >= 3, `${peak} voxels burning at once`);
  assert.ok(heater, 'its heat in the world, a heater over it');
  assert.ok(w.events.some((e) => e.type === 'frigateFire'));
  let charred = 0;
  for (let j = 0; j < S.idx.length; j++) if (S.data.char[j] > 0.05) charred++;
  assert.ok(charred >= 3, `${charred} charred`);
  // a voxel heated short of catching (amidships, low on her side) cools back towards the air
  let j0 = -1;
  for (let j = 0; j < S.idx.length && j0 < 0; j++) {
    const q = s.toShip(stashedAtW(F, j));
    if (Math.abs(q[0]) < 2 && q[1] > 1 && q[1] < 2 && !S.hot.has(j)) j0 = j;
  }
  assert.ok(j0 >= 0);
  S.data.temp[j0] = 200;
  S.hot.add(j0);
  for (let k = 0; k < 480; k++) stepStashFire(sim, F, 1);
  assert.ok(S.data.temp[j0] < 90, `cooled to ${S.data.temp[j0].toFixed(0)} °C in 8 min`);
  // a round shot through her: what it breaks flies off as debris
  const n0 = w.debris.length;
  const at = s.toWorld([2, 2.5, 0]);
  const from = s.toWorld([2, 2.5, 40]);
  const d = [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
  const L = Math.hypot(...d);
  const ball = { p: from.slice(), v: d.map((x) => (x / L) * 420), m: 8.2, from: 'test' };
  const H = hullHit(F, from, s.toWorld([2, 2.5, -40]));
  const r = strikeUnderWay(sim, F, ball, H);
  const thrown = w.debris.length - n0;
  assert.ok(thrown >= Math.min(r.broke, 14) - 2 && thrown > 0, `${thrown} thrown of ${r.broke} broken`);
  const piece = w.debris.at(-1);
  assert.ok(piece.mat && Math.hypot(...piece.v) > 3, 'a piece of her, flying');
});
function stashedAtW(F, j) {
  const W = F.home.world;
  const [x, y, z] = W.coords(F.stash.idx[j]);
  return W.center(x, y, z).map((v, k) => v);
}

test('under way the other weapons find her hull: a rifle’s round lodges in it, a tank’s rod goes through her (her voxels broken), a grenade at her side breaks and fires her planking', async () => {
  const { shoot } = await import('../src/sim/wounds.js');
  const { explode } = await import('../src/sim/explosions.js');
  const { firstHit } = await import('../src/sim/ordnance.js');
  const sim = place();
  const w = sim.world;
  const F = w.frigates[0];
  const s = F.ship;
  assert.ok(getUnderWay(sim, F));
  sim.step(sim.dt);
  // a rifle from 30 m off her beam
  const from = s.toWorld([0, 4, 30]);
  const to = s.toWorld([0, 4, 0]);
  const dir = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const r = shoot(sim, from, dir, { range: 80 });
  assert.ok(r?.ship === F, 'the round in her hull');
  assert.ok(w.events.some((e) => e.type === 'bulletImpact' && e.ship));
  // a tank's round: the ordnance's first hit is her hull
  const L = Math.hypot(...dir);
  const u = dir.map((v) => v / L);
  const ctx = { world: w, rand: Math.random, ground: () => -100, seaLevel: () => F.level, sim: null, player: () => null };
  const hit = firstHit(ctx, from, u, 60, { type: 'round' });
  assert.equal(hit?.kind, 'ship');
  const gone0 = F.stash.gone?.reduce((a, b) => a + b, 0) ?? 0;
  const g = { id: 1, kind: 'apfsds', p: hit.p.slice(), v: u.map((v) => v * 1650) };
  const rr = sim.shipRound(g, hit, u);
  const gone1 = F.stash.gone.reduce((a, b) => a + b, 0);
  assert.ok(gone1 - gone0 >= 2 && rr.through, `the rod through her (${gone1 - gone0} broken)`);
  // a grenade going off against her side, forward
  const { halfBreadth } = await import('../src/vehicles/ship/frigateLayout.js');
  const gp = s.toWorld([10, 2.2, halfBreadth(10, 2.2) + 0.15]);
  explode(sim, gp, 4e5, { name: 'grenade' });
  const gone2 = F.stash.gone.reduce((a, b) => a + b, 0);
  assert.ok(gone2 - gone1 >= 1, `${gone2 - gone1} broken by the grenade`);
  assert.ok(F.stash.hot.size > 0, 'her planking round it heated');
});
