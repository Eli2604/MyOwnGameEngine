import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { SPIDER, hurtSpider, trunkOf } from '../src/sim/giantSpider.js';
import { shoot } from '../src/sim/wounds.js';
import { GiantSpiderRenderer, lairWebSegments } from '../src/render/giantSpider.js';
import { MonkeyRenderer } from '../src/render/monkeys.js';

/** A stand of pines on a meadow, the spider (its web between the two pines round (lx, lz) when it has one). */
const PINES = [[8, 10], [11, 10.5], [6, 14], [14, 14], [10, 17], [16, 9]];
function stand(extra = [], spider = { lairX: 0, lairZ: 0 }, at = [9.5, 10.2]) {
  return createSimulation({
    world: { size: [26, 12, 24], h: 0.25, ground: 'grass' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      ...PINES.map(([x, z], k) => ({ type: 'tree', params: { species: 'pine', height: 7.5, crownRadius: 1.4, seed: k + 1 }, x, z, y: 'auto' })),
      ...(spider ? [{ type: 'giantSpider', params: { cocoons: 2, ...spider }, x: at[0], z: at[1], y: 'auto' }] : []),
      ...extra,
    ],
  });
}
const finite = (v) => v.every(Number.isFinite);
const spiderOk = (S) => {
  assert.ok(finite(S.p) && finite(S.f) && finite(S.u), 'its body finite');
  for (const L of S.legs) for (const q of [L.hip, L.coxa, L.knee, L.ankle, L.foot]) assert.ok(q && finite(q), 'its legs finite');
};

test('the giant spider: a prop the simulation makes the animal of; its web between two trunks, its prey wrapped in it', () => {
  const sim = stand();
  sim.step(sim.dt);
  const w = sim.world;
  assert.equal(w.giantSpiders.length, 1);
  const S = w.giantSpiders[0];
  assert.ok(S.lair, 'a lair');
  const L = S.lair;
  assert.ok(L.half > 0.8 && L.y1 - L.y0 > 3, `a big web (${(2 * L.half).toFixed(1)} × ${(L.y1 - L.y0).toFixed(1)} m)`);
  assert.equal(L.cocoons.length, 2, 'its cocoons');
  assert.equal(S.mode, 'web');
  assert.equal(S.state, 'lurk');
  // (head down at the hub; its legs on the web's plane, spread round it)
  assert.ok(S.f[1] < -0.8, 'head down');
  for (const Lg of S.legs) assert.ok(Math.abs((Lg.foot[0] - L.hub[0]) * L.n[0] + (Lg.foot[2] - L.hub[2]) * L.n[2]) < 0.02, 'feet on the web');
  // its legs span what it should
  const xs = S.legs.map((Lg) => (Lg.foot[0] - S.p[0]) * L.U[0] + (Lg.foot[2] - S.p[2]) * L.U[2]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 1.8, 'its legs spread');
  spiderOk(S);
  // its web drawn: frame, radials, spiral, anchors
  const { segs } = lairWebSegments(L);
  assert.ok(segs.length > 1000, `${segs.length} threads`);
  for (const [a, b] of segs) assert.ok(finite(a) && finite(b));
});

test('the giant spider walks on its eight legs over the ground, and climbs a tree', () => {
  const sim = stand([], { lair: false, state: 'ground' }, [20, 18]);
  const w = sim.world;
  sim.step(sim.dt);
  const S = w.giantSpiders[0];
  assert.equal(S.mode, 'ground');
  // to the foot of a pine and up it (its route: over the ground, onto the trunk, up)
  const T = trunkOf(w.trees.find((t) => Math.hypot(t.segs[0].a[0] - 14, t.segs[0].a[2] - 14) < 0.5));
  S.route = [];
  S.state = 'ambush';
  S.amb = { T, y: T.base + 3, ang: 0 };
  S.target = { kind: 'animal', ref: { p: [14, 0.3, 14.5], speed: 0 }, size: 0.4 };
  const start = S.p.slice();
  let steps = 0, maxDev = 0, wasTrunk = false;
  const taps = () => w.events.filter((e) => e.type === 'spiderTap').length;
  for (let t = 0; t < 14; t += sim.dt) {
    // (its prey stays put far off: it only goes up to wait)
    S.target.ref.p = [14 + 8, 0.3, 14];
    S.state = S.state === 'ambush' ? 'ambush' : S.state;
    sim.step(sim.dt);
    spiderOk(S);
    if (S.mode === 'ground') for (const Lg of S.legs) if (Lg.t >= 1) maxDev = Math.max(maxDev, Math.abs(Lg.foot[1] - S.groundY));
    if (S.mode === 'trunk') wasTrunk = true;
    steps = taps();
  }
  assert.ok(Math.hypot(S.p[0] - start[0], S.p[2] - start[2]) > 5, 'it walked over');
  assert.ok(steps > 15, `its feet stepping (${steps} taps)`);
  assert.ok(maxDev < 0.3, `its standing feet on the ground (${maxDev.toFixed(2)} m)`);
  assert.ok(wasTrunk && S.mode === 'trunk', 'onto the trunk');
  assert.ok(S.p[1] > T.base + 2.5, `up the tree (${(S.p[1] - T.base).toFixed(1)} m)`);
  // on the bark: its feet round the trunk, its back out from it
  const a = { x: T.foot[0], z: T.foot[2] };
  for (const Lg of S.legs) if (Lg.on === 'bark') assert.ok(Math.hypot(Lg.foot[0] - a.x, Lg.foot[2] - a.z) < 0.4, 'a foot on the bark');
  assert.ok(Math.abs(S.u[1]) < 0.4, 'its back out from the trunk');
});

test('the giant spider: something walks into its web; it rushes to it, bites (venom), wraps it and hangs it in its web', () => {
  const sim = stand();
  const w = sim.world;
  sim.step(sim.dt);
  const S = w.giantSpiders[0];
  const L = S.lair;
  // (fed a while ago: it does not go out after him, only what its web tells it)
  S.fedAt = 0;
  const y0 = L.ground;
  // a man walking through between the two pines (through the web's plane)
  const P = { p: [L.hub[0] - L.n[0] * 4, y0, L.hub[2] - L.n[2] * 4], isPlayer: true, speed: 1.2 };
  let stuck = false, rushed = false, bitten = false, wrapped = false, hung = false;
  const before = L.cocoons.length;
  for (let t = 0; t < 40 && !hung; t += sim.dt) {
    if (!w.playerHeld && (w.playerBitten ?? -1) < w.time) P.p = [P.p[0] + L.n[0] * 1.2 * sim.dt, y0, P.p[2] + L.n[2] * 1.2 * sim.dt];
    sim.ai.player = w.playerHeld ? null : P;
    sim.step(sim.dt);
    spiderOk(S);
    stuck ||= L.stuck.length > 0;
    rushed ||= S.state === 'rush';
    bitten ||= w.events.some((e) => e.type === 'spiderBite');
    wrapped ||= !!S.carry;
    hung = L.cocoons.length > before;
  }
  assert.ok(stuck, 'stuck in the web');
  assert.ok(rushed, 'it felt it and rushed to it');
  assert.ok(bitten && w.playerHits?.length !== 0, 'bitten');
  assert.ok(w.playerVenom && w.playerVenom.by === 'giantSpider', 'its venom');
  assert.ok(wrapped, 'wrapped in silk');
  assert.ok(hung, 'hung in its web');
  assert.ok(w.events.some((e) => e.type === 'devoured'), 'you: devoured');
});

test('the giant spider ambushes a soldier from above: down its thread onto him, bites, wraps and drags him off', () => {
  const sim = stand([{ type: 'enemy', params: { count: 1, spread: 0.2, seed: 3 }, x: 20, z: 20, y: 'auto' }]);
  const w = sim.world;
  sim.step(sim.dt);
  const S = w.giantSpiders[0];
  const e = w.enemies[0];
  e.weapon = 'fists';
  e.loadout = 'unarmed';
  S.fedAt = -1e9;
  // he walks past the pines, under where it waits
  let dropped = false, wrapped = false;
  const path = [[18, 13], [12.5, 12], [9, 12.5], [5, 13]];
  let k = 0;
  for (let t = 0; t < 40 && !wrapped; t += sim.dt) {
    // (walked by the test: held still for his own AI meanwhile)
    if (!e.dead && !e.held && !((e.venomUntil ?? -1) > w.time)) {
      e.stunnedUntil = w.time + 0.5;
      const q = path[Math.min(k, path.length - 1)];
      const dx = q[0] - e.p[0], dz = q[1] - e.p[2], d = Math.hypot(dx, dz);
      if (d < 0.2) k++;
      else e.p = [e.p[0] + (dx / d) * 0.9 * sim.dt, e.p[1], e.p[2] + (dz / d) * 0.9 * sim.dt];
      e.speed = 0.9;
      e.moving = true;
    }
    sim.step(sim.dt);
    dropped ||= S.state === 'drop' || w.events.some((ev) => ev.type === 'spiderDrop');
    wrapped ||= S.carry?.T.ref === e;
  }
  assert.ok(dropped, 'it dropped on him from above');
  assert.ok(wrapped, 'wrapped him');
  assert.ok(e.dead && e.devoured, 'he is gone into its cocoon');
});

test('the giant spider flees from fire (a torch) and comes back when it is calm', () => {
  const sim = stand([], { lair: false, state: 'ground' }, [13, 6]);
  const w = sim.world;
  sim.step(sim.dt);
  const S = w.giantSpiders[0];
  const P = { p: [S.p[0] + 3, S.groundY, S.p[2]], isPlayer: true, torch: true, speed: 0 };
  sim.ai.player = P;
  let fled = false;
  const from = P.p.slice();
  for (let t = 0; t < 6; t += sim.dt) {
    sim.ai.player = P;
    sim.step(sim.dt);
    fled ||= S.state === 'flee';
  }
  assert.ok(fled, 'it fled');
  assert.ok(Math.hypot(S.p[0] - from[0], S.p[2] - from[2]) > 6, `away from the torch (${Math.hypot(S.p[0] - from[0], S.p[2] - from[2]).toFixed(1)} m)`);
  // the torch gone (you far off): calm again after a while
  P.torch = false;
  P.p = [1, S.groundY, 22];
  for (let t = 0; t < SPIDER.calm + 4; t += sim.dt) sim.step(sim.dt);
  assert.notEqual(S.state, 'flee', 'calm again');
});

test('the giant spider can be killed: shot, it falls from its web, its legs curl up', () => {
  const sim = stand();
  const w = sim.world;
  sim.step(sim.dt);
  const S = w.giantSpiders[0];
  assert.ok(w.bigBeasts.includes(S), 'a target for rounds');
  let hits = 0;
  for (let t = 0; t < 12; t += sim.dt) {
    if (!S.dead) {
      const from = [S.p[0] + S.u[0] * 6, S.p[1] + 0.2, S.p[2] + S.u[2] * 6];
      const d = [S.bodyC[0] - from[0], S.bodyC[1] - from[1], S.bodyC[2] - from[2]];
      const l = Math.hypot(...d);
      const r = shoot(sim, from, d.map((v) => v / l), { weapon: 'rifle' });
      if (r?.animal === S) hits++;
    }
    sim.step(sim.dt);
  }
  assert.ok(hits >= 3, `${hits} rounds into it`);
  assert.ok(S.dead, 'dead');
  assert.equal(S.mode, 'ground', 'fallen to the ground');
  assert.ok(S.p[1] - S.groundY < 0.5, 'lying there');
  assert.equal(S.curl, 1, 'its legs curled');
  for (const L of S.legs) assert.ok(Math.hypot(L.foot[0] - S.p[0], L.foot[2] - S.p[2]) < 1.0, 'a leg drawn in');
  assert.ok(w.events.some((e) => e.type === 'spiderDown'));
  // (hurt again: nothing)
  hurtSpider(w, S, 100);
  assert.equal(S.health, 0);
});

test('monkeys: a troop moves between the trees (climbing, leaping) and flees up them from a man', () => {
  const sim = createSimulation({ ...cloneScene(SCENARIOS.spiderForest), objects: SCENARIOS.spiderForest.objects.filter((o) => o.type !== 'giantSpider' && o.type !== 'enemy') });
  const w = sim.world;
  sim.step(sim.dt);
  const T = w.troops[0];
  assert.ok(T && T.members.length === 6, 'a troop of six');
  assert.ok(T.G.nodes.length > 30 && T.G.adj.some((es) => es.some((e) => e.kind === 'leap')), 'a canopy to move through');
  const trees = new Set();
  const kinds = new Set();
  for (let t = 0; t < 60; t += sim.dt) {
    sim.ai.player = null;
    sim.step(sim.dt);
    for (const m of T.members) {
      assert.ok(finite(m.p), 'finite');
      if (m.edge) kinds.add(m.edge.kind);
      if (!m.edge) trees.add(T.G.nodes[m.node].tree);
    }
  }
  assert.ok(trees.size >= 3, `on ${trees.size} trees`);
  assert.ok((T.leaps ?? 0) > 0, `${T.leaps} leaps between trees`);
  assert.ok(kinds.has('climb') || kinds.has('walk'), `moving (${[...kinds]})`);
  // a man walks up to them: an alarm call, all up into the crowns
  const base = T.members.reduce((s, m) => s + m.p[1], 0) / T.members.length;
  const c = T.members.reduce((s, m) => [s[0] + m.p[0] / 6, s[1], s[2] + m.p[2] / 6], [0, 0, 0]);
  const P = { p: [c[0], 0.25, c[2]], isPlayer: true, speed: 1.5, moving: true };
  for (let t = 0; t < 12; t += sim.dt) {
    // (he walks round under them)
    P.p = [c[0] + 1.5 * Math.cos(t * 0.8), 0.25, c[2] + 1.5 * Math.sin(t * 0.8)];
    sim.ai.player = P;
    sim.step(sim.dt);
  }
  assert.equal(T.mode, 'alarm');
  assert.ok(w.events.some((e) => e.type === 'monkeyCall' && e.call === 'alarm'), 'an alarm call');
  const after = T.members.reduce((s, m) => s + m.p[1], 0) / T.members.length;
  assert.ok(after > 2.5 && after > base - 0.3, `up the trees (${base.toFixed(1)} → ${after.toFixed(1)} m)`);
  assert.ok(T.members.every((m) => m.p[1] > 1.5), 'none left on the ground');
});

test('the Fantasy forests have their creatures: the giant spider in the fog valley, monkeys, songbirds that sing', { timeout: 5 * 60 * 1000 }, () => {
  const fw = SCENARIOS.fantasy;
  const sim = createSimulation({ ...cloneScene(fw), zone: 'forest', noFire: true });
  const w = sim.world;
  for (let k = 0; k < 60; k++) sim.step(sim.dt);
  assert.equal(w.giantSpiders?.length, 1, 'its giant spider');
  assert.ok(w.giantSpiders[0].lair, 'in its web between the pines');
  assert.ok(w.monkeys?.length >= 4, 'a troop of macaques');
  const birds = w.animals.filter((a) => a.species === 'songbird');
  assert.ok(birds.length >= 5, `${birds.length} songbirds`);
  assert.ok(new Set(birds.map((b) => b.coat)).size >= 2, 'of more than one kind');
  assert.ok(w.events.some((e) => e.type === 'birdSong'), 'singing');
  // the great forest's troops are planned in its own place (models: two 'monkeys' and songbirds there)
  const gf = fw.zones.greatForest.objects;
  assert.ok(gf.filter((o) => o.type === 'monkeys').length >= 2, 'monkeys in the great forest');
  assert.ok(gf.some((o) => o.params?.species === 'songbird'), 'songbirds in the great forest');
});

test('no NaN, drawn, and its cost bounded: the spider forest for a minute', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.spiderForest));
  const w = sim.world;
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  // (the forest's own steps, timed by themselves (w.forestCost): the spider's legs at 30 Hz, the troop's minds, the song)
  let ms = 0, worst = 0;
  const N = 300;
  for (let k = 0; k < N; k++) {
    sim.step(sim.dt);
    ms += w.forestCost.last;
    worst = Math.max(worst, w.forestCost.last);
    for (const S of w.giantSpiders) spiderOk(S);
    for (const m of w.monkeys) assert.ok(finite(m.p) && Number.isFinite(m.yaw) && Number.isFinite(m.pitch), 'a monkey finite');
    for (const a of w.animals) assert.ok(finite(a.p), 'an animal finite');
  }
  const mean = ms / N;
  assert.ok(mean < 4, `the forest's step: ${mean.toFixed(2)} ms on average (${worst.toFixed(1)} at worst)`);
  // drawn (no WebGL needed): finite matrices, a bounded number of draws
  const scene = new THREE.Scene();
  const R = new GiantSpiderRenderer(scene), M = new MonkeyRenderer(scene);
  const eye = new THREE.Vector3(10, 3, 5);
  R.update(w, w.time, 0.016, eye, { humidity: 0.9, sun: new THREE.Vector3(0.5, 0.7, 0.2) });
  M.update(w, w.time, 0.016, eye);
  scene.updateMatrixWorld(true);
  for (const F of M.figs.values()) {
    if (!F.mesh) continue;
    F.mesh.skeleton.update();
    for (const v of F.mesh.skeleton.boneMatrices) assert.ok(Number.isFinite(v), 'a bone finite');
  }
  scene.traverse((o) => {
    if (o.isInstancedMesh) for (let i = 0; i < o.count * 16; i++) assert.ok(Number.isFinite(o.instanceMatrix.array[i]), 'an instance finite');
  });
  assert.ok(R.stats.calls <= 16, `the spider, its web, its cocoons: ${R.stats.calls} draws`);
  assert.ok(M.stats.calls >= 1 && M.stats.calls <= M.stats.monkeys, `the troop: one draw a monkey (${M.stats.calls})`);
});
