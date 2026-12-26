// The kraken's grip and pull from its rig file (FEAT-201, PLAN3 GW): the contacts (its suckers, its bulk, a hull
// arm's squeeze) and the force clips (grip, gripMast, drag, crush, dragLean) of public/examples/rigs/kraken.rig.json,
// compiled and sampled by sim/rigForces.js; the forces the same as the old hand-coded numbers, and the scenes doing
// what they did, step for step (test/krakenForcesGolden.mjs, test/fixtures/krakenForcesGolden.json, recorded before the move).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frigateAttack, boatAttack, LEAN_T, CRACK_R } from './krakenForcesGolden.mjs';
import { rigOf } from '../src/rig/rigFiles.js';
import { normalizeRigForces } from '../src/sim/rigForces.js';
import { krakenPull, krakenLean, krakenSqueeze, krakenSqueezeEvery, krakenHold, KRAKEN } from '../src/sim/kraken.js';

const GOLD = JSON.parse(readFileSync(new URL('./fixtures/krakenForcesGolden.json', import.meta.url), 'utf8'));

test('its rig file has the contacts and the force clips, and they read; no grip numbers left in the code', () => {
  const N = normalizeRigForces(rigOf('kraken'));
  for (const c of ['sucker', 'bulk', 'squeeze']) assert.ok(N.contacts[c], c);
  for (const f of ['grip', 'gripMast', 'drag', 'crush', 'dragLean']) assert.ok(N.forces[f], f);
  for (const k of ['Tmax', 'Tmast', 'Tdrag', 'k', 'lean', 'crushE', 'crushHole', 'crackEvery']) assert.equal(KRAKEN[k], undefined, `KRAKEN.${k} is the file's now`);
});

test('the forces are the old code’s: the pulls’ caps and spring, the lean over time, a squeeze’s energy, hole and interval', () => {
  const F = GOLD.forces;
  for (const [clip, cap] of Object.entries(F.caps)) {
    const P = krakenPull(clip);
    assert.equal(P.cap, cap, clip);
    assert.equal(P.stiffness, F.stiffness);
    assert.equal(P.damping, F.damping);
  }
  assert.deepEqual(LEAN_T.map((t) => krakenLean(false, t)[1] + 0), F.lean);
  assert.equal(krakenLean(true, 3)[1], F.dragLean);
  const Q = krakenSqueeze();
  assert.equal(Q.E, F.crack.E);
  assert.equal(Q.hole, F.crack.hole);
  assert.deepEqual(CRACK_R.map(krakenSqueezeEvery), F.crack.every);
});

// (each on the seeded stream: the same bit for bit from run to run, so compared exactly, its track step by step)
// (since its suckers' hold limits an arm's pull (FEAT-208, PLAN3 HM: the grip track, answerBody), the first
// seconds of the seize pull less while few points grip: her taking the same, her track no longer bit for bit)
test('the frigate taken as the old code took her: seized, crushed, her masts gone, stove in, foundered, dragged under', () => {
  const G = GOLD.frigate, N = frigateAttack();
  assert.deepEqual(N.states, G.states);
  assert.deepEqual(N.masts, G.masts);
  assert.ok(Math.abs(N.cracks - G.cracks) <= 3, `stove in ${N.cracks} times (${G.cracks} before)`);
  assert.equal(N.sunk, G.sunk);
  assert.equal(N.under, G.under);
  assert.equal(N.maxT, G.maxT, 'an arm pulls up to its cap once enough of it grips');
  assert.ok(Math.abs(N.maxRoll - G.maxRoll) < 0.05, `her most roll ${N.maxRoll.toFixed(3)} (${G.maxRoll.toFixed(3)} before)`);
  // (its arms hauling through her canvas tear it now, FEAT-201 WP-TEAR: sails.js limbOnSails; not in the old code's)
  assert.deepEqual(N.kinds.filter((k) => k !== 'sailTorn'), G.kinds, 'no arm torn off her by its own pull');
  assert.ok(N.kinds.includes('sailTorn'), 'its arms tore through her sails');
});

test('a boat taken as the old code took it, step for step', () => {
  assert.deepEqual(boatAttack(), GOLD.boat);
});

test('its arms are chains of its rig file, and its suckers hold by its grip tracks: one point little, laid round her a capstan', () => {
  const R = rigOf('kraken');
  assert.equal(Object.keys(R.chains).filter((k) => /^arm\d$/.test(k)).length, KRAKEN.arms);
  assert.equal(KRAKEN.nodes, R.chains.arm0.nodes);
  for (const k of ['sink', 'drag', 'muscle']) assert.ok(R.arm[k], k);
  const one = krakenHold('grip', 1, 0, 0), ten = krakenHold('grip', 10, 0, 0), round = krakenHold('grip', 10, Math.PI, 0);
  // (a point: 1 atm of suction over its cups' half square metre, × μ 1.2)
  assert.ok(Math.abs(one.most - 60000) < 1, `one point holds ${one.most} N along her`);
  assert.ok(Math.abs(ten.most - 600000) < 1);
  assert.ok(round.most > 2e7 && round.most > krakenPull('grip').cap, `laid half round her it holds ${(round.most / 1e6).toFixed(1)} MN: more than its pull`);
  // pulled straight off her: no more than the suction
  assert.ok(Math.abs(krakenHold('grip', 1, 0, 1).most - 50000) < 1);
});
