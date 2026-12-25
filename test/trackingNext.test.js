// WP-TRACK2 (FEAT-338, tracking next): a lone agent's own tracking order (ai/tracker.js), the big cats on their prey's
// scent (sim/animals.js: lost in the rain), bent grass, disturbed leaves and mud splashes as signs (sim/groundSigns.js),
// and a per-agent tracking override saved in the agent file (the Rig's agent panel).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { tread } from '../src/sim/trails.js';
import { presetTree } from '../src/ai/skills.js';
import { orderTrack } from '../src/ai/tracker.js';
import { TRACKING, SIGN_SOURCES, signSkill, readSigns, followSigns, faintAt } from '../src/sim/tracking.js';
import { laySigns, stepGroundSigns, groundSignStrength } from '../src/sim/groundSigns.js';
import { normalizeAgent, agentToMan, normalizeTracking, ensureLibrary, loadLibrary } from '../src/ai/agents.js';
import { seed } from './seed.js';

const doc = installFakeDom();
const { mountAgentPanel } = await import('../src/rig/agentPanel.js');

const floorY = (w, x, z) => {
  for (let k = w.ny - 1; k >= 0; k--) if (w.mat[w.voxelAt(x, (k + 0.5) * w.h, z)]) return (k + 1) * w.h;
  return 0;
};

test('a lone agent ordered to track follows a trail to its end, and finds the one who left it', () => {
  const sim = createSimulation({ world: { size: [40, 6, 24], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, objects: [], noFire: true });
  const w = sim.world;
  w.time = 0;
  // the quarry walks east through the grass, then stands at its end (not one of the scene's men: no AI of his own)
  const quarry = { p: [5, 0, 12], side: 'blue', health: 100 };
  const dt = 0.1;
  for (let x = 5; x <= 30; x += 1.4 * dt) {
    tread(w, [x, floorY(w, x, 12) - w.h * 0.4, 12], Math.PI / 2, 1.4 * dt, { source: quarry });
    w.time += dt;
  }
  quarry.p = [30, floorY(w, 30, 12), 12];
  const y = floorY(w, 4, 14);
  const tracker = { p: [4, y, 14], home: [4, y, 14], health: 100, yaw: 0, state: 'patrol', side: 'red', skills: presetTree('horseArcher', 'elite') };
  w.enemies.push(tracker);
  assert.equal(orderTrack({ p: [0, 0, 0], skills: presetTree('kungfu', 'elite') }, {}), false, 'one who reads no sign: no order');
  assert.ok(orderTrack(tracker, { from: [5, y, 12] }, w.time));
  let maxX = 0;
  for (let k = 0; k < 900 && tracker.trackOrder; k++) {
    sim.step(sim.dt);
    maxX = Math.max(maxX, tracker.p[0]);
  }
  assert.ok(!tracker.trackOrder, 'the order over');
  assert.equal(tracker.trackResult?.why, 'found', `why: ${tracker.trackResult?.why} at ${tracker.p.map((v) => v.toFixed(1))}`);
  assert.equal(tracker.trackResult.who, quarry);
  assert.ok(maxX > 24, `along the trail to its end (${maxX.toFixed(1)})`);
  assert.ok(w.events.some((e) => e.type === 'trackEnd' && e.why === 'found'));
});

/** A meadow, a tiger set to hunt at x = 5 and a man standing at x = 65 whose scent lies between, `age` s old. */
function catOnScent({ rain = 0, age = 60 } = {}) {
  seed(11);
  const sim = createSimulation({ world: { size: [70, 12, 40], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0, rain }, noFire: true, objects: [{ type: 'animal', params: { species: 'tiger', hunts: true, hunger: 0.5, range: 4, seed: 1 }, x: 5, z: 20 }] });
  const w = sim.world;
  const T = w.animals[0];
  T.p = [5, sim.ai.floorAt(5, 20, 2) ?? 0.25, 20];
  T.home = T.p.slice();
  const y = sim.ai.floorAt(65, 20, 2) ?? 0.25;
  const man = { p: [65, y, 20], home: [65, y, 20], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true, civilian: true };
  w.enemies.push(man);
  w.time = 2000;
  const L = [];
  for (let x = 5, k = 0; x <= 65; x += 0.6, k++) L.push({ p: [x, y, 20], t: w.time - age - (65 - x) / 1.4, k: 1, m: 0, w0: 0 });
  w.scent = new Map([[man, L]]);
  sim.ai.sees = () => false; // (tall grass between: it cannot see him; it smells and hears)
  return { sim, w, T, man };
}
function runCat({ sim, w, T, man }, secs) {
  let trailed = false, minD = Infinity, lostAt = null;
  const t0 = w.time;
  while (w.time - t0 < secs) {
    man.p = man.home.slice();
    sim.step(sim.dt);
    if (T.trailing) trailed = true;
    minD = Math.min(minD, Math.hypot(T.p[0] - man.p[0], T.p[2] - man.p[2]));
    if (lostAt == null && w.events.some((e) => e.type === 'scentLost')) lostAt = w.time - t0;
    if (lostAt != null || man.dead || T.huntPhase === 'bite') break;
  }
  return { trailed, minD, lostAt };
}

test('a big cat follows its prey\'s scent on the ground to him, and loses it in the rain after N s', () => {
  const B = TRACKING.beasts;
  // dry: from where his scent lies under its nose along it to him (it does not know where he is till it hears him)
  const dry = catOnScent();
  assert.equal(dry.T.prey, undefined);
  const r = runCat(dry, 80);
  assert.ok(r.trailed, 'on his scent');
  assert.ok(r.minD < B.hear * 1.6 + 1, `to him (${r.minD.toFixed(1)} m)`);
  assert.equal(r.lostAt, null);
  // rain on an old trail: washed out; it gives up after the rain has taken the crumbs and giveUp s more
  const age = 1500;
  const s = signSkill({ species: 'tiger' }, 'scent', { nose: 0.7 });
  const N = (TRACKING.scent.life * (1 - faintAt(TRACKING.scent.faint, s)) - age) / TRACKING.scent.rain + B.giveUp + 5;
  const wet = catOnScent({ rain: 1, age });
  const q = runCat(wet, N + 20);
  assert.ok(q.trailed, 'on his scent at first');
  assert.ok(q.lostAt != null && q.lostAt <= N, `lost in the rain (${q.lostAt?.toFixed(1)} s, N ${N.toFixed(1)} s)`);
  assert.ok(q.minD > B.hear * 1.6, 'never got to him');
  assert.equal(wet.T.prey, null);
  // the same old trail dry: still followed
  const old = runCat(catOnScent({ age }), 80);
  assert.equal(old.lostAt, null, 'dry, the old trail holds');
});

test('bent grass, disturbed leaves and mud splashes: laid where they belong, read by the right nodes, worn by age and rain', () => {
  const leaves = Array.from({ length: 20 }, (_, k) => ({ p: [2 + k * 0.5, 0, 5], ph: 0 }));
  const w = { time: 0, decals: [], litter: { ground: leaves }, grassAt: (x) => (x < 10 ? 3 : 0), leavesAt: (x) => (x >= 10 && x < 20 ? 4 : 0), mudAt: (x) => (x >= 20 ? 0.7 : 0) };
  const sim = { world: w, weather: {} };
  const man = { p: [0, 0, 5], side: 'blue' };
  const st = {};
  const dt = 0.1, v = 2.4;
  for (let x = 0; x <= 30; x += v * dt) {
    w.time += dt;
    man.p = [x, 0, 5];
    laySigns(w, st, man.p, Math.PI / 2, v * dt, v, man);
  }
  const G = w.groundSigns;
  const of = (k) => G.filter((s) => s.kind === k);
  assert.ok(of('bent').length >= 10 && of('bent').every((s) => s.p[0] < 10.5), `bent grass only in the tall grass (${of('bent').length})`);
  assert.ok(of('leaves').length >= 10 && of('leaves').every((s) => s.p[0] >= 9.5 && s.p[0] < 20.5), 'kicked leaves where they lie');
  assert.ok(of('splash').length >= 10 && of('splash').every((s) => s.p[0] >= 19.5 && Math.abs(s.p[2] - 5) > 0.1), 'mud splashes to the side of his steps');
  assert.ok(w.decals.length === of('splash').length && w.decals.every((d) => d.kind === 'mud' && d.tone), 'each splash drawn: a mud-coloured splat');
  assert.ok(leaves.some((q) => q.kicked != null && q.ph > 0), 'leaves by his feet turned over');
  // slow through the mud: no splashes
  const w2 = { ...w, groundSigns: [], decals: [] };
  laySigns(w2, {}, [25, 0, 5], 0, 1, 1, man);
  assert.equal(w2.groundSigns.length, 0);
  // who reads them: the trail node the grass, the brush node the leaves, the track node the mud; a man without a tree none
  const hunter = { p: [5, 0, 5], side: 'red', skills: presetTree('horseArcher', 'elite') };
  for (const k of ['bent', 'leaves', 'splash']) {
    assert.ok(signSkill(hunter, k) > 0, k);
    assert.equal(signSkill({}, k), 0, `no tree: no ${k}`);
    assert.ok(TRACKING[k].life > 0 && TRACKING.nodes[k], k);
  }
  assert.ok(SIGN_SOURCES.includes('splash'));
  const fresh = readSigns(sim, hunter, { sources: ['bent'] });
  assert.ok(fresh.length > 0 && fresh.every((g) => g.who === man && Math.abs(g.dir - Math.PI / 2) < 1e-6));
  assert.ok(fresh[0].age >= 0 && fresh[0].age < w.time);
  const f = followSigns(sim, { ...hunter, p: [20.5, 0, 5] }, [20.5, 0, 5], { sources: ['splash'], reach: 40 });
  assert.ok(f && f.p[0] > 27, `the splashes followed to their end (${f?.p[0].toFixed(1)})`);
  // age: the bent grass springs back over its life
  const b = of('bent')[0];
  assert.ok(Math.abs(groundSignStrength(w, b, b.t + TRACKING.bent.life / 2) - 0.5) < 1e-9);
  assert.equal(groundSignStrength(w, b, b.t + TRACKING.bent.life + 1), 0);
  // rain: the splashes washed out `rain` × faster
  const s = of('splash')[0];
  const before = groundSignStrength(w, s);
  stepGroundSigns({ world: w, weather: { rain: 1 } }, 100);
  const lost = before - groundSignStrength(w, s);
  assert.ok(Math.abs(lost - (100 * TRACKING.splash.rain) / TRACKING.splash.life) < 1e-9, `rain wears it (${lost})`);
  assert.ok(readSigns(sim, hunter, { sources: ['splash'], p: [25, 0, 5] }).length < of('splash').length);
});

test('a per-agent tracking override: kept in the agent file from the Rig\'s agent panel, over the tree, on the spawned man', () => {
  assert.deepEqual(normalizeTracking({ scent: 0.8, tracks: 2, bogus: 1, trail: 'x' }), { scent: 0.8, tracks: 1 });
  assert.equal(normalizeTracking({}), null);
  const A = normalizeAgent({ name: 'Scout', kind: 'human', archetype: 'horseArcher', tracking: { scent: 0.9 } });
  assert.deepEqual(A.tracking, { scent: 0.9 });
  assert.ok(!('tracking' in normalizeAgent({ name: 'Plain' })));
  const m = agentToMan(A);
  assert.deepEqual(m.tracking, { scent: 0.9 });
  assert.equal(signSkill({ skills: presetTree('horseArcher', 'elite'), tracking: m.tracking }, 'scent'), 0.9, 'his own over his tree\'s man\'s nose');
  // the panel: a level picked for a source is saved with the agent; 'auto' takes it off
  const mem = new Map();
  const S = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  ensureLibrary(S);
  const root = doc.createElement('div');
  const ui = mountAgentPanel(root, { storage: S, delay: 0 });
  ui.select('Sniper');
  const pick = root.querySelector('[data-id="trk_tracks"]');
  assert.ok(pick, 'the tracks override in the panel');
  pick.value = '0.75';
  pick.dispatch('change');
  ui.touch();
  assert.deepEqual(loadLibrary(S).find((a) => a.name === 'Sniper').tracking, { tracks: 0.75 }, 'saved in the agent file');
  const again = root.querySelector('[data-id="trk_tracks"]');
  again.value = 'auto';
  again.dispatch('change');
  ui.touch();
  assert.ok(!('tracking' in loadLibrary(S).find((a) => a.name === 'Sniper')), 'auto: none of its own');
});
