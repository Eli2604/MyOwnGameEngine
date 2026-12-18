// PLAN3 HH (`rigTuning`, FEAT-206 R4): a kind's routines from its rig file's events: clock, timer, near and threshold
// triggers; conditions and state (the film script's); actions (the film script's and the rig's own: emit, set, state,
// throw, act, spawn, effect) — and the gun rest firing by its rig file's timer, the same rounds as before (golden).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedRandom } from '../src/sim/rng.js';
import { rigRoutine, stepRoutine, routineCond, ROUTINE_ACTIONS, RIG_ACTIONS } from '../src/rig/rigRoutines.js';
import { ACTIONS, FILM_ACTIONS, runAction } from '../src/cinema/filmScript.js';
import { normalizeRigEvent, RIG_TRIGGERS } from '../src/rig/rigEvents.js';
import { rigOf } from '../src/rig/rigFiles.js';

const run = (R, secs, dt, env = () => ({})) => {
  const fired = [];
  for (let t = 0; t < secs - 1e-9; t += dt) for (const f of stepRoutine(R, dt, env(t))) fired.push([+R.I.t.toFixed(3), f.event.id]);
  return fired;
};

test('the actions are the film script’s plus the rig’s own, registered with it (a film has them too)', () => {
  for (const k of Object.keys(ACTIONS)) assert.ok(ROUTINE_ACTIONS[k], k);
  for (const k of Object.keys(RIG_ACTIONS)) assert.equal(typeof FILM_ACTIONS[k], 'function', k);
  const self = {};
  const I = { self, w: { events: [] }, flags: {} };
  runAction(I, { act: 'set', control: 'lid', value: 0.5 });
  runAction(I, { act: 'emit', signal: 'ring' });
  runAction(I, { act: 'state', name: 'lit', value: true });
  assert.equal(self.rigState.lid, 0.5);
  assert.equal(I.w.events[0].signal, 'ring');
  assert.equal(I.flags.lit, true);
  assert.deepEqual(routineCond('!lit'), { not: { flag: 'lit' } });
});

test('the rig events take the new triggers and keep their conditions and actions', () => {
  for (const k of ['clock', 'timer', 'near', 'threshold']) assert.ok(RIG_TRIGGERS[k], k);
  const e = normalizeRigEvent({ id: 'bell', trigger: 'clock', when: { at: 12 }, if: 'lit', do: [{ act: 'emit', signal: 'noon' }], once: true });
  assert.equal(e.trigger, 'clock');
  assert.equal(e.when.at, 12);
  assert.equal(e.if, 'lit');
  assert.deepEqual(e.do, [{ act: 'emit', signal: 'noon' }]);
  assert.equal(e.once, true);
  assert.equal(normalizeRigEvent({ trigger: 'press' }).do, undefined, 'the old form as it was');
});

test('clock, timer, near and threshold triggers; state and conditions; once', () => {
  const S = seedRandom(11);
  try {
    const host = { thrown: [], acts: [], throw: (a) => host.thrown.push(a.what), act: (a) => host.acts.push(a.id), objects: (a) => host.spawned.push(a.object), spawned: [], effect: (a) => host.fx.push(a.kind), fx: [] };
    const self = { rigState: { heat: 0 } };
    const R = rigRoutine(
      [
        { id: 'dawn', trigger: 'clock', when: { at: 6 }, do: [{ act: 'state', name: 'day', value: true }, { act: 'set', control: 'shutters', value: 1 }] },
        { id: 'dusk', trigger: 'clock', when: { at: 20 }, do: [{ act: 'state', name: 'day', value: false }] },
        { id: 'volley', trigger: 'timer', when: { every: '$every' }, if: 'day', do: [{ act: 'throw', what: 'stone' }] },
        { id: 'once', trigger: 'timer', when: { after: 2.5 }, do: [{ act: 'spawn', object: 'props/crate' }, { act: 'later', after: 1, do: [{ act: 'effect', kind: 'fire' }] }] },
        { id: 'dog', trigger: 'near', when: { kind: 'dog', r: 5 }, do: [{ act: 'act', id: 'bark' }] },
        { id: 'boil', trigger: 'threshold', when: { value: 'rigState.heat', above: 100 }, once: true, do: [{ act: 'emit', signal: 'whistle' }] },
      ],
      { self, ctx: { every: 1.5 }, host, name: 'kettle' },
    );
    // the clock runs 0.5 h a step from 5:00; a dog comes near between 3 and 4 s, then again from 6 s; the heat climbs
    const env = (t) => ({ clock: (5 + t * 0.5) % 24, near: (kind, r) => kind === 'dog' && r === 5 && ((t >= 3 && t < 4) || t >= 6), value: null });
    const fired = run(R, 10, 0.5, (t) => {
      self.rigState.heat = t * 15;
      return env(t);
    });
    const at = (id) => fired.filter((f) => f[1] === id).map((f) => f[0]);
    assert.deepEqual(at('dawn'), [2.5], 'at 6:00 (5:00 + 1 h of clock)');
    assert.deepEqual(at('dusk'), [], 'not yet 20:00');
    assert.equal(self.rigState.shutters, 1, 'its control set');
    assert.equal(R.I.flags.day, true, 'its state');
    // the volley: every 1.5 s, but only by day (from 2.5 s: the one at 1.5 s held)
    assert.deepEqual(at('volley'), [3, 4.5, 6, 7.5, 9]);
    assert.equal(host.thrown.length, 5);
    assert.deepEqual(at('once'), [2.5]);
    assert.deepEqual(host.spawned, ['props/crate']);
    assert.deepEqual(host.fx, ['fire'], 'its later action');
    assert.deepEqual(at('dog'), [3.5, 6.5], 'each time it comes near');
    assert.deepEqual(host.acts, ['bark', 'bark']);
    assert.deepEqual(at('boil'), [7.5], 'crossed once (100 at 6.67 s), not again');
    assert.equal(R.I.emitted.length, 1);
  } finally {
    S.restore();
  }
});

test('the clock across midnight, a signal, a world event as a condition', () => {
  const R = rigRoutine([
    { id: 'midnight', trigger: 'clock', when: { at: 0 } },
    { id: 'gate', trigger: 'signal', when: { signal: 'open' }, if: { event: 'explosion' } },
  ]);
  const a = stepRoutine(R, 1, { clock: 23.5 });
  const b = stepRoutine(R, 1, { clock: 0.25 });
  assert.equal(a.length, 0);
  assert.deepEqual(b.map((f) => f.event.id), ['midnight']);
  assert.equal(stepRoutine(R, 1, { signals: ['open'], events: [] }).length, 0, 'no blast: the condition holds it');
  assert.deepEqual(stepRoutine(R, 1, { signals: ['open'], events: [{ type: 'explosion' }] }).map((f) => f.event.id), ['gate']);
});

test('the gun rest fires by its rig file’s timer: the same rounds as when its timer was code (golden)', async () => {
  const fire = rigOf('gun-rest', 'gunRest').events.find((e) => e.trigger === 'timer');
  assert.deepEqual(fire.when, { every: '$every', after: '$firstShot' });
  assert.equal(fire.do[0].act, 'throw');
  const S = seedRandom(7);
  try {
    const { createSimulation } = await import('../src/sim/createSimulation.js');
    const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
    const { stepGunRests } = await import('../src/sim/gunRest.js');
    const sim = createSimulation({ ...cloneScene(SCENARIOS.ricochet), noFire: true });
    const w = sim.world;
    const G = w.gunRests[0];
    w.events.length = 0;
    for (let k = 0; k < 80; k++) stepGunRests(sim, 0.05);
    const imp = w.events.filter((e) => e.type === 'bulletImpact').map((e) => `${e.cls}:${e.outcome}@${e.pos.map((v) => v.toFixed(3)).join(',')}`);
    assert.equal(G.shots, 3);
    assert.deepEqual(imp, ['steel:ricochet@14.396,0.917,2.621', 'steel:embed@14.996,0.921,4.308', 'wood:penetrate@13.896,0.586,5.997', 'wood:exit@14.110,0.572,5.979', 'sand:embed@15.296,0.508,5.870']);
  } finally {
    S.restore();
  }
});
