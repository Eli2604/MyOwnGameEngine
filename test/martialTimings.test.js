// FEAT-201: the martial arts' moments and speeds are the human's rig file's (human.rig.json forces), read when first
// asked for (the rig files load after ai/closeCombat.js spreads the table), and read again from a copy edited and kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARTIAL, clipTiming, humanTimings, rigTimed } from '../src/ai/martialArts.js';
import { CLOSE, startClose } from '../src/ai/closeCombat.js';
import { rigFile, keepRigFile, forgetRigFile } from '../src/rig/rigFiles.js';

test('clipTiming: a clip’s length, its strike’s moment(s) and speed', () => {
  assert.deepEqual(clipTiming({ length: 0.7, tracks: [{ kind: 'strike', keys: [[0.32, 7]] }] }), { dur: 0.7, hit: 0.32, hits: undefined, v: 7 });
  assert.deepEqual(clipTiming({ length: 0.9, tracks: [{ kind: 'push', by: 'arm' }, { kind: 'strike', keys: [[0.2, 4.6], [0.35, 4.6], [0.5, 4.6]] }] }), { dur: 0.9, hit: 0.2, hits: [0.2, 0.35, 0.5], v: 4.6 });
  assert.equal(clipTiming({ length: 1, tracks: [{ kind: 'push', keys: [[0, 5]] }] }), null);
  assert.equal(clipTiming(null), null);
});

test('the arts’ struck moves read the file: a spread copy has them, a kept edit changes them, forgetting it restores them', () => {
  assert.equal(MARTIAL.sideKick.hit, 0.32);
  assert.equal(MARTIAL.sideKick.v, 7);
  assert.equal(MARTIAL.sideKick.dur, 0.7);
  assert.deepEqual(MARTIAL.chainPunch.hits, [0.2, 0.35, 0.5]);
  assert.equal(MARTIAL.chainPunch.hit, 0.2);
  assert.equal({ ...CLOSE.kick540 }.v, 8.5, 'a { ...M } copy has its speed');
  assert.equal(CLOSE.wristLock.hit, 0.8);
  assert.equal(CLOSE.wristLock.v, undefined, 'a disarm takes its moment, not a blow’s speed');
  // the file edited in this browser (the Rig workbench's Forces, saved): the AI's moves follow it
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  try {
    const f = rigFile('human');
    f.rigs.human.forces.sideKick = { ...f.rigs.human.forces.sideKick, length: 0.8, tracks: [{ contact: 'foot', kind: 'strike', dir: [0, 0, 1], keys: [[0.4, 9]] }] };
    delete f.rigs.human.forces.martelo; // (a copy without one: the shipped clip stands in)
    assert.ok(keepRigFile('human', f));
    assert.deepEqual([CLOSE.sideKick.dur, CLOSE.sideKick.hit, CLOSE.sideKick.v], [0.8, 0.4, 9]);
    assert.equal(MARTIAL.martelo.v, 6.5);
    // a man starting it: his clip as long as the file's
    const m = { p: [0, 0, 0], yaw: 0, skills: new Set(['kungfuKicks']) };
    startClose(m, 'sideKick', 10, { p: [0, 0, 1.2] });
    assert.equal(m.animDur, 0.8);
    forgetRigFile('human');
    assert.equal(MARTIAL.sideKick.v, 7);
    assert.ok(humanTimings().sideKick);
  } finally {
    delete globalThis.window;
  }
  // a move the file has no clip for says so
  assert.throws(() => rigTimed({ kind: 'kick' }, 'noSuchKick').hit, /human\.rig\.json has no strike clip “noSuchKick”/);
});
