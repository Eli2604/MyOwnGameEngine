// The kraken's grip and pull from its rig file (FEAT-201, PLAN3 GW): the contacts (its suckers, its bulk, a hull
// arm's squeeze) and the force clips (grip, gripMast, drag, crush, dragLean) of public/examples/rigs/kraken.rig.json,
// compiled and sampled by sim/rigForces.js; the forces the same as the old hand-coded numbers, and the scenes doing
// what they did (test/krakenForcesGolden.mjs, test/fixtures/krakenForcesGolden.json, recorded before the move).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frigateAttack, boatAttack, LEAN_T, CRACK_R } from './krakenForcesGolden.mjs';
import { rigOf } from '../src/rig/rigFiles.js';
import { normalizeRigForces } from '../src/sim/rigForces.js';
import { krakenPull, krakenLean, krakenSqueeze, krakenSqueezeEvery, KRAKEN } from '../src/sim/kraken.js';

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

const upTo = (states, s) => states.slice(0, states.indexOf(s) + 1);

test('the frigate taken as the old code took her: seized, crushed, her masts gone, stove in, foundered, dragged under', () => {
  const G = GOLD.frigate, N = frigateAttack();
  assert.deepEqual(upTo(N.states, 'drag'), upTo(G.states, 'drag'));
  assert.deepEqual(N.masts, G.masts);
  assert.equal(N.sunk, G.sunk);
  assert.equal(N.under, G.under);
  assert.equal(N.maxT, G.maxT, 'an arm at its drag cap');
  assert.ok(Math.abs(N.cracks - G.cracks) <= Math.max(3, 0.2 * G.cracks), `${N.cracks} cracks (${G.cracks})`);
  assert.ok(Math.abs(N.maxRoll - G.maxRoll) < 0.15 * G.maxRoll, `heeled ${N.maxRoll.toFixed(3)} (${G.maxRoll.toFixed(3)})`);
  assert.deepEqual(N.kinds, G.kinds);
});

test('a boat taken as the old code took it', () => {
  const G = GOLD.boat, N = boatAttack();
  assert.deepEqual(upTo(N.states, 'drag'), upTo(G.states, 'drag'));
  assert.equal(N.stove, G.stove);
  assert.equal(N.flooded, G.flooded);
  assert.deepEqual(N.caps, G.caps, 'its arms capped by what the boat can take');
  assert.ok(Math.abs(N.cracks - G.cracks) <= Math.max(3, 0.2 * G.cracks), `${N.cracks} cracks (${G.cracks})`);
});
