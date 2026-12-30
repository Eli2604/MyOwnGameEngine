import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import * as THREE from 'three';
import { GROUP_PRESETS, ensureGroups, findGroup, sceneNamed } from '../src/ai/groups.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { previewWorld, stepGroup } from '../src/ai/groupBehaviour.js';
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
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { groupsAsyncOn, groupRenderers, drawGroupMembers } = await import('../src/editor/groups/stage.js');
const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');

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

// WP-FIGHTYARD (round 291): /?mode=groups&group=fightYard still hung the lead's headless Edge after WP-FIX13. The link names
// a scene, not a group, and the page built the group kept first (a fresh profile: the fire team, four persons: their
// figures, their drapes and every program of theirs on a cold profile) and showed it as if it were the one asked for.
// Now a link's group is the stage's from the start (the one before never built) and a link to no group shows none:
// said in the status, a scene's id with a link to open it (?project=fightYard).

test('a link\'s scene: sceneNamed finds the fight yard by its project\'s id, a group\'s file id is no scene', async () => {
  assert.deepEqual(await sceneNamed('fightYard'), { id: 'fightYard', title: (await sceneNamed('fightYard')).title });
  assert.match((await sceneNamed('fightYard')).title, /Fight yard/);
  assert.equal(await sceneNamed('sniper-team'), null);
  assert.equal(await sceneNamed('preset-sniper'), null);
  assert.equal(await sceneNamed(''), null);
});

test('the Groups panel opened on ?group=fightYard: no group built, the scene said and linked, in good time', async () => {
  const t0 = performance.now();
  const lib = ensureGroups(memory());
  const agents = AGENT_PRESETS.map(normalizeAgent);
  const box = doc.createElement('div');
  doc.body.append(box);
  const changed = [];
  const P = mountGroupsPanel(box, { groups: () => lib, agents: () => agents, groupId: lib[0].id, link: 'fightYard', onChange: (G) => changed.push(G?.id ?? null), onGroup: (G) => changed.push(G?.id ?? null) });
  assert.equal(P.group(), null, 'no group shown (the first one, the fire team, not built)');
  assert.deepEqual(changed, [], 'nothing handed to the stage to build');
  const S = await P.looked();
  assert.equal(S?.id, 'fightYard');
  const st = box.querySelector('[data-id="grpStatus"]');
  assert.match(st?.textContent ?? '', /fightYard.*scene/);
  const a = box.querySelector('[data-id="grpOpenScene"]');
  assert.equal(a?.href, '?project=fightYard');
  // (the editor's select after the stage is shown: still none, said again)
  assert.equal(P.select('fightYard'), null);
  assert.equal(P.group(), null);
  assert.deepEqual(changed, []);
  // (a group picked afterwards: shown and built as before)
  assert.equal(P.select('preset-sniper')?.id, 'preset-sniper');
  assert.deepEqual(changed, ['preset-sniper', 'preset-sniper']);
  assert.ok(performance.now() - t0 < 10000, 'in good time');
});

test('the Groups panel opened on a group\'s link: that group from the start (the one kept never built)', () => {
  const lib = ensureGroups(memory());
  const box = doc.createElement('div');
  doc.body.append(box);
  const P = mountGroupsPanel(box, { groups: () => lib, agents: () => AGENT_PRESETS.map(normalizeAgent), groupId: 'preset-fireteam', link: 'sniper-team' });
  assert.equal(P.group()?.id, 'preset-sniper');
  // (no link: the one kept, as before)
  const Q = mountGroupsPanel(doc.createElement('div'), { groups: () => lib, agents: () => [], groupId: 'preset-fireteam' });
  assert.equal(Q.group()?.id, 'preset-fireteam');
});

test('the fire team (what the link showed before) built, drawn and played under a time limit: no step runs away', async () => {
  const { loadOperatorAssets } = await import('../src/operator/rig.js');
  const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  const t0 = performance.now();
  const R = groupRenderers(new THREE.Scene());
  R.men.op = A;
  const W = previewWorld(GROUP_PRESETS.find((g) => g.id === 'preset-fireteam'), AGENT_PRESETS.map(normalizeAgent));
  assert.equal(W.members.length, 4);
  const cam = new THREE.Vector3(18, 16, 26);
  let worst = 0;
  // (frame by frame, each timed: the figures made in the first ones, then 3 s of its tactics played, a threat at 1 s)
  for (let k = 0; k < 90; k++) {
    const a = performance.now();
    if (k === 30) W.threat = [6, 8];
    stepGroup(W, 1 / 30);
    drawGroupMembers(R, W, 1 / 30, cam);
    worst = Math.max(worst, performance.now() - a);
  }
  assert.ok(worst < 30000, `the longest frame ${worst.toFixed(0)} ms`);
  assert.ok(performance.now() - t0 < 90000, 'the whole of it in under a minute and a half');
  for (const m of W.members) assert.ok(m.p.every(Number.isFinite), 'no NaN');
});
