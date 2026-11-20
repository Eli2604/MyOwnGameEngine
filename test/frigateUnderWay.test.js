import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene, zoneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { getUnderWay, warpToBerth, hullHit, strikeUnderWay, missileHitsHer, carryFrigate, shipPlaceAt, burningAboard } from '../src/ship/frigateWorld.js';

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
