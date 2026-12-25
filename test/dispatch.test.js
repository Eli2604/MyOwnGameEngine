// FEAT-194: the dispatch behaviour for machine fleets (src/ai/dispatch.js) and the container terminal's cranes and
// carriers on it (src/world/transport/port/terminal.js; its numbers src/files/rules/dispatch.json `terminal`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDispatch, cheapest } from '../src/ai/dispatch.js';
import RULES from '../src/files/rules/dispatch.json' with { type: 'json' };
import { SCENARIOS } from './scenes.js';
import { attachTerminal, stepTerminal, terminalCounts, breakCarrier, repairCarrier, TERMINAL } from '../src/world/transport/port/terminal.js';

/* ------------------------------------------------------------------ the module on its own */

test('cheapest: the lowest finite cost, the earlier on a tie, null when none', () => {
  assert.equal(cheapest([], () => 1), null);
  assert.equal(cheapest([1, 2], () => Infinity), null);
  assert.deepEqual(cheapest(['a', 'b', 'c'], (x) => ({ a: 3, b: 1, c: 1 })[x]), { item: 'b', cost: 1 });
  assert.deepEqual(cheapest([5, 7], (x) => (x === 5 ? NaN : 2)), { item: 7, cost: 2 });
});

test('jobs: a job waits for the ones it is after; the higher priority first, then the order they became ready', () => {
  const D = createDispatch();
  const off = D.job({ kind: 'discharge' });
  const carry = D.job({ kind: 'carry', after: [off], at: [0, 0] });
  const low = D.job({ kind: 'low', prio: 0, at: [0, 0] });
  const high = D.job({ kind: 'high', prio: 2, at: [0, 0] });
  assert.ok(!D.ready(carry), 'not before the box is off the ship');
  const m = (id, x = 0) => ({ id, kind: 'k', cap: 1, x, z: 0, speed: 1 });
  let got = D.assign([m('a'), m('b')]);
  assert.deepEqual(got.map(([j]) => j.kind), ['high', 'discharge'], 'the higher priority first; carry not ready');
  D.done(off);
  assert.ok(D.ready(carry));
  got = D.assign([m('c')]);
  assert.deepEqual(got.map(([j]) => j.kind), ['low'], 'low became ready before carry');
  got = D.assign([m('d')]);
  assert.deepEqual(got.map(([j]) => j.kind), ['carry']);
});

test('assignment: the cheapest machine in time that may do it (its kind, its capacity, the fleet’s say), its places claimed', () => {
  const D = createDispatch({ kindCost: { slow: 0 } });
  const j = D.job({ needs: { kind: ['carrier', 'truck'], load: 2 }, at: [100, 0] });
  const ms = [
    { id: 'crane', kind: 'crane', cap: 9, x: 99, z: 0, speed: 1 },
    { id: 'small', kind: 'carrier', cap: 1, x: 98, z: 0, speed: 5 },
    { id: 'far', kind: 'carrier', cap: 2, x: 0, z: 0, speed: 10 },
    { id: 'near', kind: 'truck', cap: 2, x: 60, z: 0, speed: 2 },
  ];
  // (far: 100 m at 10 m/s = 10 s; near: 40 m at 2 m/s = 20 s)
  assert.equal(D.assign(ms)[0][1].id, 'far');
  const k = D.job({ needs: { kind: 'truck' }, at: [0, 0] });
  assert.equal(D.assign(ms, { may: (job, m) => m.id !== 'near' }).length, 0, 'the fleet forbids it the only truck');
  let claimed = 0;
  assert.equal(D.assign(ms, { claim: () => (claimed++, false) }).length, 0, 'its places not to be had: it waits');
  assert.equal(claimed, 1);
  // (the fleet's own way there: its routes, not the straight line)
  const r = D.assign(ms, { travel: (m) => (m.id === 'near' ? 1 : 1e9), claim: () => ({ at: [5, 5] }) });
  assert.equal(r[0][1].id, 'near');
  assert.deepEqual(k.at, [5, 5]);
  assert.equal(j.machine, 'far');
});

test('places: one owner; booked ones get it in order; a booking given up; all of an owner’s released', () => {
  const D = createDispatch();
  assert.ok(D.reserve('quay:3', 'a'));
  assert.ok(D.reserve('quay:3', 'a'), 'already its own');
  assert.ok(!D.reserve('quay:3', 'b'));
  assert.ok(!D.book('quay:3', 'b'));
  assert.ok(!D.book('quay:3', 'c'));
  D.release('quay:3', 'c');
  assert.deepEqual(D.booked('quay:3'), ['b']);
  D.release('quay:3', 'b');
  D.book('quay:3', 'b');
  D.release('quay:3', 'x');
  assert.equal(D.holder('quay:3'), 'a', 'only its owner releases it');
  D.release('quay:3', 'a');
  assert.equal(D.holder('quay:3'), 'b', 'to the first booked');
  D.reserve('yard:1', 'b');
  D.releaseAll('b');
  assert.equal(D.holder('quay:3'), null);
  assert.equal(D.holder('yard:1'), null);
});

test('lanes: one way at a time, never head-on; one at a time in an exclusive one; the nearest first; the long waiter let through; no two hold back for each other', () => {
  const D = createDispatch({ yieldAfter: 20 });
  assert.ok(D.enter('gap', 'a', { dir: 1, now: 0 }));
  assert.ok(D.enter('gap', 'b', { dir: 1, now: 0 }), 'the same way: with it');
  assert.ok(!D.enter('gap', 'c', { dir: -1, now: 0 }), 'head-on: no');
  D.leave('gap', 'a');
  D.leave('gap', 'b');
  assert.ok(D.enter('gap', 'c', { dir: -1, now: 1 }));
  D.leave('gap', 'c');
  assert.ok(D.enter('merge', 'a', { excl: true, now: 2 }));
  assert.ok(!D.enter('merge', 'b', { excl: true, now: 2 }), 'one at a time');
  D.leave('merge', 'a');
  // (one stopped nearer the entrance: first, even if the lane is free for the one asking behind it)
  D.enter('busy', 'x', { dir: -1, now: 3 });
  assert.ok(!D.enter('busy', 'front', { dir: 1, dist: 0.1, now: 3 }));
  D.leave('busy', 'x');
  assert.ok(!D.enter('busy', 'back', { dir: 1, dist: 20, now: 3.1 }), 'the one in front first');
  assert.ok(D.enter('busy', 'front', { dir: 1, dist: 0.1, now: 3.1 }));
  D.leave('busy', 'front');
  // (a waiter that no longer asks is forgotten)
  assert.ok(D.enter('busy', 'back', { dir: 1, dist: 20, now: 10 }));
  D.leave('busy', 'back');
  // (the long waiter the other way let through; two waiting both ways: the longer goes, they do not both hold back)
  D.enter('two', 'h', { dir: 1, now: 0 });
  assert.ok(!D.enter('two', 'south', { dir: -1, dist: 0.1, now: 0 }));
  assert.ok(!D.enter('two', 'north', { dir: 0, dist: 0.1, now: 5 }));
  D.leave('two', 'h');
  const s = D.enter('two', 'south', { dir: -1, dist: 0.1, now: 30 }), n = D.enter('two', 'north', { dir: 0, dist: 0.1, now: 30 });
  assert.ok(s && !n, `the longer waiter goes (${s}, ${n})`);
});

test('overdue: a broken machine’s job, a stuck one’s, one not begun in time; handed back to the queue it keeps its places', () => {
  const D = createDispatch({ startTimeout: 100, stuckAfter: 50 });
  const a = D.job({ at: [0, 0] }), b = D.job({ at: [0, 0] }), c = D.job({ at: [0, 0] });
  D.assign([{ id: 1, x: 0, z: 0 }, { id: 2, x: 0, z: 0 }, { id: 3, x: 0, z: 0 }], { now: 0 });
  D.reserve('stack', a);
  const st = { 1: { broken: true }, 2: { stuck: 60 }, 3: {} };
  assert.deepEqual(D.overdue(10, (id) => st[id]).map((o) => o.why), ['broken', 'stuck']);
  assert.deepEqual(D.overdue(100, (id) => st[id]).map((o) => o.why), ['broken', 'stuck', 'timeout']);
  assert.ok(D.unassign(a));
  assert.equal(a.state, 'open');
  assert.equal(D.holder('stack'), a, 'its place kept');
  assert.equal(D.assign([{ id: 9, x: 0, z: 0 }])[0][0], a, 'handed on');
  assert.equal(b.state, 'assigned');
  assert.equal(c.machine, 3);
});

/* ------------------------------------------------------------------ the terminal on it */

const DEF = SCENARIOS.portCity.zones.harbour.terminal;
const MOVES = DEF.call.perBay * 8 * 2;
// (before FEAT-194: the first call of the harbour's file 56.16 min; its later calls deadlocked within 2 h for 5 of 8 seeds)
const BEFORE_MIN = 56.16;

function open(seed = null) {
  const sim = { world: { events: [] } };
  const def = JSON.parse(JSON.stringify(DEF));
  if (seed != null) def.seed = seed;
  return { sim, T: attachTerminal(sim, def, SCENARIOS.portCity.lands) };
}
const sailed = (T) => T.events.filter((e) => e.type === 'vesselSailed');

/** At a step: no two carriers on one stack, one quay slot; one way in a gap, one carrier in a merge; one owner a place. */
function slotsOk(T) {
  const bad = [];
  const at = new Map();
  for (const c of T.carriers) {
    if (c.broken) continue;
    for (const B of T.L.blocks)
      B.bayX.forEach((x, i) => B.rowZ.forEach((z, r) => {
        if (Math.abs(c.x - x) < 1 && Math.abs(c.z - z) < 0.5) at.set(`yard:${B.k}:${i}:${r}`, [...(at.get(`yard:${B.k}:${i}:${r}`) ?? []), c.i]);
      }));
    T.L.ship.bays.forEach((x, i) => {
      if (Math.abs(c.x - x) < 1 && Math.abs(c.z - T.L.lanes.T) < 0.5 && c.v < 0.05) at.set(`quay:${i}`, [...(at.get(`quay:${i}`) ?? []), c.i]);
    });
  }
  for (const [k, v] of at) if (v.length > 1) bad.push(`${k}: carriers ${v}`);
  // (two boxes on the apron at one quay slot)
  const q = new Map();
  for (const s of T.slots) q.set(s.bay, (q.get(s.bay) ?? 0) + 1);
  for (const [b, n] of q) if (n > 1) bad.push(`quay:${b}: ${n} boxes`);
  for (const Z of T.L.zones) {
    const inZ = T.carriers.filter((c) => !c.broken && c.x >= Z.x0 && c.x <= Z.x1 && c.z >= Z.z0 && c.z <= Z.z1);
    const L = T.D.lane(Z.id);
    if (Z.excl && L.in.size > 1) bad.push(`${Z.id}: ${L.in.size} in a merge`);
    if (!Z.excl && L.in.size > 1 && L.dir === 0) bad.push(`${Z.id}: ${L.in.size} in it, no one way`);
    // (head-on in a gap: two inside moving against each other across it)
    if (!Z.excl) {
      const ns = inZ.filter((c) => c.v > 0.1 && Math.abs(c.uz) > 0.7).map((c) => Math.sign(c.uz));
      if (ns.includes(1) && ns.includes(-1)) bad.push(`${Z.id}: head-on`);
    }
  }
  return bad;
}

test('the terminal from its file: a call worked with its moves, faster than before; no two machines on one place at any step; no deadlock', { timeout: 240000 }, () => {
  const { sim, T } = open();
  const bad = [];
  let maxStop = 0;
  for (let k = 0; k < 2 * 3600 * 10; k++) {
    stepTerminal(sim, 0.1);
    if (bad.length < 5) bad.push(...slotsOk(T).map((b) => `${T.t.toFixed(1)} s ${b}`));
    for (const c of T.carriers) maxStop = Math.max(maxStop, c.waitT);
  }
  assert.deepEqual(bad, [], 'no two on one place');
  const S = sailed(T);
  assert.ok(S.length >= 2, `${S.length} calls in two hours`);
  for (const s of S) assert.equal(s.moves, MOVES, `${s.name}: today's ${MOVES} moves`);
  assert.ok(S[0].minutes <= BEFORE_MIN, `the first call in ${S[0].minutes.toFixed(1)} min (before: ${BEFORE_MIN})`);
  assert.ok(maxStop < 120, `no carrier stopped long (${maxStop.toFixed(0)} s at most)`);
  assert.equal(Object.values(terminalCounts(T)).reduce((a, b) => a + b, 0), T.boxes.length, 'every box somewhere');
  assert.equal(T.events.filter((e) => e.type === 'jobOverdue').length, 0);
  console.log(`dispatch: ${S.map((s) => `${s.name} ${s.moves} moves in ${s.minutes.toFixed(1)} min`).join('; ')}; longest stop ${maxStop.toFixed(0)} s`);
});

test('other seeds of the same file: every call worked, none stuck (before: 5 of 8 deadlocked in their first call)', { timeout: 240000 }, () => {
  for (const seed of [1, 3, 4]) {
    const { sim, T } = open(seed);
    let maxStop = 0, minGap = Infinity;
    for (let k = 0; k < 3600 * 10 * 1.6; k++) {
      stepTerminal(sim, 0.1);
      for (const c of T.carriers) maxStop = Math.max(maxStop, c.waitT);
      for (let i = 0; i < T.carriers.length; i++)
        for (let j = i + 1; j < T.carriers.length; j++) minGap = Math.min(minGap, Math.hypot(T.carriers[i].x - T.carriers[j].x, T.carriers[i].z - T.carriers[j].z));
    }
    assert.ok(minGap > 2 * TERMINAL.carrier.halfW, `seed ${seed}: carriers kept apart (${minGap.toFixed(1)} m)`);
    const S = sailed(T);
    assert.ok(S.length >= 2, `seed ${seed}: ${S.length} calls in 1.6 h`);
    for (const s of S) assert.equal(s.moves, MOVES);
    assert.ok(maxStop < 120, `seed ${seed}: longest stop ${maxStop.toFixed(0)} s`);
  }
});

test('a carrier broken down: towed off, its job handed on; the call still worked; mended, it goes back to the queue', { timeout: 120000 }, () => {
  const { sim, T } = open();
  let victim = null;
  for (let k = 0; k < 3600 * 10 && !victim; k++) {
    stepTerminal(sim, 0.1);
    // (one on its way to a job it has not begun: no box on it)
    victim = T.carriers.find((c) => c.job?.job?.state === 'assigned' && !c.box && c.v > 1) ?? null;
  }
  assert.ok(victim, 'a carrier on its way to a job');
  const job = victim.job.job;
  breakCarrier(T, victim);
  assert.ok(victim.broken && T.events.some((e) => e.type === 'carrierBroken'));
  const bad = [];
  for (let k = 0; k < 3600 * 10 && sailed(T).length < 1; k++) {
    stepTerminal(sim, 0.1);
    if (bad.length < 5) bad.push(...slotsOk(T));
  }
  assert.ok(T.events.some((e) => e.type === 'jobHandedOn' && e.carrier === victim.i && e.why === 'broken'), 'its job handed on');
  assert.notEqual(job.machine, victim, 'to another');
  assert.ok(sailed(T).length >= 1 && sailed(T)[0].moves === MOVES, 'the call worked without it');
  assert.ok(!victim.job && !victim.box && victim.v === 0);
  assert.deepEqual(bad, []);
  repairCarrier(T, victim);
  for (let k = 0; k < 600 * 10; k++) stepTerminal(sim, 0.1);
  assert.ok(!victim.broken && (victim.queued || victim.job), 'back at work');
});

test('the rules are the file’s: the terminal’s entry', () => {
  const R = RULES.terminal;
  assert.ok(R.prio.import > R.prio.export);
  assert.equal(R.lookahead, 1);
  assert.equal(R.shareGaps, false);
  for (const k of ['startTimeout', 'stuckAfter', 'yieldAfter']) assert.ok(R[k] > 0, k);
  const { T } = open();
  assert.equal(T.D.rules.yieldAfter, R.yieldAfter);
});
