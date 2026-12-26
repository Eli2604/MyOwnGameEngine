import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { GROUP_PRESETS, ensureGroups, findGroup } from '../src/ai/groups.js';
import { SCENARIOS } from './scenes.js';

// WP-FIX13 (FEAT-273): the lead's headless Edge got no answer from /?mode=groups&group=fightYard for minutes. fightYard
// is a scene (public/examples/scenes/fightYard/, ?project=fightYard), not a group: the Groups page showed its first
// group, and on a fresh profile its programs' first compile (three waiting on each, the page's thread with it) took
// past 120 s. Now the Groups' stage compiles in the background as the Rig's does, a link's group is found by its
// example file's id too (or said not found), and the fight yard itself builds and runs in good time.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
const { groupsAsyncOn } = await import('../src/editor/groups/stage.js');

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('the fight yard (?project=fightYard): its world built and ten seconds of its fights run in good time', () => {
  const S = SCENARIOS.fightYard;
  assert.ok(S, 'the fight yard is a scene');
  const t0 = performance.now();
  const sim = createSimulation({ ...S, noFire: true });
  const built = performance.now() - t0;
  assert.ok(built < 20000, `built in ${built.toFixed(0)} ms`);
  const w = sim.world;
  assert.ok(w.enemies.length >= 10, `its men: ${w.enemies.length}`);
  // (frame by frame, each with a time limit: a loop that never meets its end shows as one step too long)
  let worst = 0;
  while (w.time < 10) {
    const a = performance.now();
    sim.step(sim.dt);
    worst = Math.max(worst, performance.now() - a);
  }
  assert.ok(worst < 2000, `the longest step ${worst.toFixed(0)} ms`);
  assert.ok(performance.now() - t0 < 60000, 'the whole of it in under a minute');
  for (const e of w.enemies) assert.ok(e.p.every(Number.isFinite), 'no NaN');
});

test('a link\'s group: by id, by name or by its example file\'s id; a scene\'s id is no group', () => {
  const lib = ensureGroups(memory());
  assert.equal(findGroup(lib, 'preset-sniper')?.id, 'preset-sniper');
  assert.equal(findGroup(lib, GROUP_PRESETS.find((g) => g.id === 'preset-sniper').name)?.id, 'preset-sniper');
  assert.equal(findGroup(lib, 'sniper-team')?.id, 'preset-sniper');
  assert.equal(findGroup(lib, 'pike-square')?.id, 'preset-pikes');
  assert.equal(findGroup(lib, 'fightYard'), null);
  assert.equal(findGroup(lib, ''), null);
});

test('the Groups\' stage compiles its programs in the background unless ?groupsAsync=0', () => {
  assert.equal(groupsAsyncOn(''), true);
  assert.equal(groupsAsyncOn('?mode=groups&group=sniper-team'), true);
  assert.equal(groupsAsyncOn('?mode=groups&groupsAsync=0'), false);
  assert.equal(groupsAsyncOn('?groupsAsync=1'), true);
});
