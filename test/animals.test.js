import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { gaitOf, gaitsOf, smellRange, sense, slither, wingbeat } from '../src/sim/animals.js';
import { emitSound } from '../src/ai/perception.js';
const animalModel = (await import('../src/models/fileModel.js')).fileModel('animal');
import { seed } from './seed.js';

test('their gaits by speed, by species', () => {
  for (const sp of ['cat', 'tiger', 'leopard', 'lion']) {
    const G = gaitsOf(sp);
    assert.deepEqual([0, G.walk, G.trot, G.run].map((v) => gaitOf(sp, v)), ['stand', 'walk', 'trot', 'run'], sp);
  }
  const Q = gaitsOf('squirrel');
  assert.deepEqual([gaitOf('squirrel', Q.walk), gaitOf('squirrel', Q.run)], ['walk', 'bound']);
  const R = gaitsOf('rabbit');
  assert.deepEqual([gaitOf('rabbit', R.walk), gaitOf('rabbit', R.trot), gaitOf('rabbit', R.run)], ['hop', 'hop', 'run']);
  // a tiger runs faster than a house cat
  assert.ok(gaitsOf('tiger').run > gaitsOf('cat').run);
});

test('the model: how many, a tiger’s hunting; no voxels', () => {
  const b = animalModel.build({ species: 'rabbit', count: 5, range: 10 });
  assert.equal(b.prims.length, 0);
  assert.equal(b.animals.length, 5);
  assert.ok(animalModel.build({ species: 'tiger', hunts: true }).animals[0].hunts);
  assert.ok(!animalModel.build({ species: 'cat', hunts: true }).animals[0].hunts, 'a house cat does not hunt men');
  assert.equal(animalModel.build({ species: 'cat', coat: 'ginger' }).animals[0].coat, 'ginger');
});

test('a cat smells a man downwind of him farther than upwind', () => {
  const cat = { p: [0, 0, 0], species: 'cat' };
  const man = { p: [-15, 0, 0] };
  const down = smellRange(cat, man, [4, 0]); // (the wind from him to the cat: +x)
  const up = smellRange(cat, man, [-4, 0]);
  assert.ok(down > 20 && up < 5, `downwind ${down.toFixed(0)} m, upwind ${up.toFixed(0)} m`);
  // (sensed: downwind at 15 m it has him by his smell; upwind it does not)
  const mock = (windDir) => ({ world: { time: 0, noises: [], enemies: [] }, weather: { windSpeed: 4, windDir }, ai: { player: { p: man.p } } });
  assert.equal(sense(mock(0), cat)?.how, 'smell');
  assert.equal(sense(mock(180), cat), null);
});

// (each scene from the same random numbers, whatever ran before it: the animals' choices are the simulation's
// stream, seeded from Math.random at load, so unseeded a run was a different run; TEST_SEED tries others)
function meadow(objects = [], weather = { windSpeed: 0 }, size = [70, 12, 40]) {
  seed(11);
  return createSimulation({ world: { size, h: 0.25, ground: 'grass' }, weather, noFire: true, objects });
}
const yAt = (sim, x, z) => sim.ai.floorAt(x, z, 2) ?? 0.25;

test('a rabbit flees a man coming close, to cover, zigzagging', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'rabbit' }, x: 30, z: 20 }, { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.5, seed: 2 }, x: 48, z: 22, y: 'auto' }]);
  const w = sim.world;
  const r = w.animals[0];
  const y = yAt(sim, 5, 20);
  const P = { p: [5, y, 20], isPlayer: true };
  let fled = false, maxV = 0, turns = 0, lastYaw = null;
  for (let t = 0; t < 22; t += sim.dt) {
    if (P.p[0] < 28) P.p = [P.p[0] + 1.4 * sim.dt, y, 20];
    sim.ai.player = P;
    sim.step(sim.dt);
    if (r.fear) fled = true;
    maxV = Math.max(maxV, r.speed);
    if (r.speed > 3) {
      if (lastYaw != null && Math.abs(r.yaw - lastYaw) > 0.5) turns++;
      lastYaw = r.yaw;
    }
  }
  assert.ok(fled, 'frightened');
  assert.ok(maxV > 6, `ran (${maxV.toFixed(1)} m/s)`);
  assert.ok(turns >= 2, `zigzagging (${turns} turns)`);
  assert.ok(Math.hypot(r.p[0] - P.p[0], r.p[2] - P.p[2]) > 10, `away from him (${r.p.map((v) => v.toFixed(1))})`);
  assert.ok(Math.hypot(r.p[0] - 48, r.p[2] - 22) < 2.5, 'under the tree');
});

test('a squirrel goes up a tree when scared, and sits on a branch', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'squirrel' }, x: 30, z: 20 }, { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 3, seed: 1 }, x: 34, z: 20, y: 'auto' }]);
  const w = sim.world;
  const q = w.animals[0];
  const y0 = yAt(sim, 30, 20);
  const P = { p: [18, y0, 20], isPlayer: true };
  let up = false;
  for (let t = 0; t < 10; t += sim.dt) {
    if (P.p[0] < 26) P.p = [P.p[0] + 1.5 * sim.dt, y0, 20];
    sim.ai.player = P;
    sim.step(sim.dt);
    if (q.anim === 'climb') up = true;
  }
  assert.ok(up, 'it climbed');
  assert.ok(q.p[1] > y0 + 1.5, `up the tree (${q.p[1].toFixed(1)} m)`);
  assert.ok(Math.hypot(q.p[0] - 34, q.p[2] - 20) < 3, 'in the tree');
  assert.ok(['perch', 'cling'].includes(q.tree?.phase), `sitting there (${q.tree?.phase})`);
});

test('a tiger set to hunt stalks a man from downwind, charges, pounces and bites', () => {
  // the wind blows towards -x: the tiger (at x 66) upwind of the man (at x 30) circles round to his west
  const sim = meadow([{ type: 'animal', params: { species: 'tiger', hunts: true }, x: 66, z: 36 }], { windSpeed: 4, windDir: 180 }, [90, 8, 72]);
  const w = sim.world;
  const T = w.animals[0];
  const y = yAt(sim, 30, 36);
  // (a civilian: unarmed, he does not shoot at it; a soldier would, sim/animals.js defendAgainst)
  const man = { p: [30, y, 36], home: [30, y, 36], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true, civilian: true };
  w.enemies.push(man);
  let stalked = false, downwind = null, pounced = false, maxV = 0;
  while (w.time < 200 && !man.dead) {
    // (he stands on his spot while it stalks him: on patrol he wandered by chance towards it, and
    // it charged from his side, close, before it was round; the stalk is what is tested here)
    if (T.huntPhase !== 'charge' && T.huntPhase !== 'bite') man.p = man.home.slice();
    sim.step(sim.dt);
    if (T.anim === 'stalk') stalked = true;
    // (where it was when it broke into its charge: downwind of him, west)
    if (T.huntPhase === 'charge' && downwind == null) downwind = T.p[0] < man.p[0] - 3;
    if (T.anim === 'pounce') pounced = true;
    maxV = Math.max(maxV, T.speed);
  }
  assert.ok(stalked, 'stalked him');
  assert.ok(downwind, 'came round downwind of him');
  assert.ok(maxV > 10, `charged (${maxV.toFixed(1)} m/s)`);
  assert.ok(pounced, 'pounced');
  assert.ok(man.dead || man.health < 50, `bitten (${man.health.toFixed(0)})`);
  assert.ok(w.noises.some((n) => n.kind === 'roar'), 'roared as it charged');
});

test('a tiger hunting you bites you (your hits)', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'tiger', hunts: true }, x: 30, z: 20 }]);
  const w = sim.world;
  const y = yAt(sim, 20, 20);
  const P = { p: [20, y, 20], isPlayer: true };
  let bitten = false;
  w.playerHits = [];
  for (let t = 0; t < 20 && !bitten; t += sim.dt) {
    sim.ai.player = P;
    sim.step(sim.dt);
    bitten = w.playerHits.some((h) => h.weapon === 'bite');
  }
  assert.ok(bitten);
});

test('a shot scatters them: the rabbits to cover, the squirrel up its tree, the cat away', () => {
  const sim = meadow([
    { type: 'animal', params: { species: 'rabbit', count: 4, range: 12, seed: 3 }, x: 30, z: 20 },
    { type: 'animal', params: { species: 'squirrel' }, x: 26, z: 18 },
    { type: 'animal', params: { species: 'cat' }, x: 33, z: 22 },
    { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 3, seed: 1 }, x: 22, z: 16, y: 'auto' },
  ]);
  const w = sim.world;
  for (let t = 0; t < 1; t += sim.dt) sim.step(sim.dt);
  const at = [30, yAt(sim, 30, 20), 20];
  const before = w.animals.map((a) => Math.hypot(a.p[0] - at[0], a.p[2] - at[2]));
  assert.ok(w.animals.every((a) => !a.fear && !a.tree), 'at peace');
  emitSound(w, { pos: at, loudness_dB: 157, kind: 'gunshot', source: { p: at } });
  sim.step(sim.dt);
  assert.ok(w.animals.every((a) => a.fear || a.tree), 'all frightened');
  for (let t = 0; t < 4; t += sim.dt) sim.step(sim.dt);
  const after = w.animals.map((a) => Math.hypot(a.p[0] - at[0], a.p[2] - at[2]));
  const moved = after.filter((d, i) => d > before[i] + 1.5 || w.animals[i].tree).length;
  assert.ok(moved >= w.animals.length - 1, `scattered (${moved} of ${w.animals.length})`);
  assert.ok(w.animals.find((a) => a.species === 'squirrel').tree, 'the squirrel up the tree');
});

test('a house cat jumps up onto a crate', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'cat' }, x: 30, z: 20 }, { type: 'crate', params: { size: 0.8 }, x: 32, z: 20, y: 'auto' }]);
  const w = sim.world;
  const c = w.animals[0];
  sim.step(sim.dt);
  const y0 = c.p[1];
  c.act = { kind: 'up', goal: [32, y0 + 0.8, 20], speed: 0.9, then: 'sit', stay: 10, until: w.time + 40 };
  let jumped = false;
  for (let t = 0; t < 8; t += sim.dt) {
    sim.step(sim.dt);
    if (c.anim === 'jump') jumped = true;
  }
  assert.ok(jumped, 'it jumped');
  assert.ok(c.p[1] > y0 + 0.5, `on top (${(c.p[1] - y0).toFixed(2)} m up)`);
});

/* ── mice, snakes, birds ── */

test('the gaits by speed: a mouse walks, scurries, runs; a snake slithers, its wave quicker and wider the faster it goes; a bird walks, hops, flies', () => {
  const M = gaitsOf('mouse');
  assert.deepEqual([0, M.walk, M.trot, M.run].map((v) => gaitOf('mouse', v)), ['stand', 'walk', 'scurry', 'run']);
  for (const sp of ['adder', 'grassSnake']) {
    const G = gaitsOf(sp);
    assert.deepEqual([0, G.walk, G.run].map((v) => gaitOf(sp, v)), ['stand', 'slither', 'slither'], sp);
    const [s0, s1, s2] = [0, G.walk, G.run].map((v) => slither(sp, v));
    assert.equal(s0.amp, 0, 'still: no wave');
    assert.ok(s2.amp > s1.amp && s1.amp > 0, `its sweep wider the faster (${s1.amp.toFixed(3)} → ${s2.amp.toFixed(3)} m)`);
    assert.ok(s2.hz > s1.hz, 'its wave quicker the faster');
    // (the wave runs back down its body as fast as it goes forward: its track stays put)
    assert.ok(Math.abs(s2.hz * s2.wavelength - G.run) < 1e-9);
  }
  const C = gaitsOf('crow');
  assert.deepEqual([0, C.walk, C.trot, 8].map((v) => gaitOf('crow', v)), ['stand', 'walk', 'hop', 'fly']);
  assert.equal(gaitOf('pigeon', gaitsOf('pigeon').trot), 'run', 'a pigeon does not hop');
  assert.ok(wingbeat('pigeon', 'flap').hz > wingbeat('gull', 'flap').hz, 'a pigeon beats its wings faster than a gull');
  assert.ok(wingbeat('crow', 'takeoff').hz > wingbeat('crow', 'flap').hz && wingbeat('crow', 'takeoff').amp > wingbeat('crow', 'flap').amp, 'taking off: hard');
  assert.equal(wingbeat('buzzard', 'soar').hz, 0, 'soaring: the wings held out');
  assert.ok(wingbeat('crow', 'stand').folded, 'on the ground: folded');
});

test('a mouse scurries along the wall in darts, and flees into its nest when a man comes', () => {
  const sim = meadow([{ type: 'wall', params: { length: 8, height: 1.2, thickness: 0.4, material: 'stone' }, x: 30, z: 20, y: 'auto' }, { type: 'animal', params: { species: 'mouse', count: 1, range: 3 }, x: 30, z: 20.45 }]);
  const w = sim.world;
  const m = w.animals[0];
  let stills = 0, runs = 0, wasStill = false;
  // (its scurries come by chance among its other doings: watched until it has run and stopped, two minutes at most)
  for (let t = 0; t < 120 && !(runs > 0 && stills > 0); t += sim.dt) {
    sim.step(sim.dt);
    if (m.act?.kind === 'scurry' && m.act.goal) {
      const still = m.anim === 'freeze';
      if (still && !wasStill) stills++;
      if (m.speed > 0.3) runs++;
      wasStill = still;
    }
  }
  assert.ok(runs > 0 && stills > 0, `in darts (${runs} steps running, ${stills} stops)`);
  // a man walks up: it runs for its nest (where it was set down) and is gone into it
  const nest = m.home.slice();
  m.p = [nest[0] + 2.5, nest[1], nest[2]];
  m.act = null;
  const y = yAt(sim, 36, 21);
  const P = { p: [36, y, 21.2], isPlayer: true };
  let fled = false;
  for (let t = 0; t < 6; t += sim.dt) {
    if (P.p[0] > 33.5) P.p = [P.p[0] - 1.4 * sim.dt, y, 21.2];
    sim.ai.player = P;
    sim.step(sim.dt);
    if (m.fear) fled = true;
  }
  assert.ok(fled, 'frightened');
  assert.ok(m.hidden && m.anim === 'hide', `in its nest (${m.anim})`);
  assert.ok(Math.hypot(m.p[0] - nest[0], m.p[2] - nest[2]) < 0.3, 'at its nest');
});

test('an adder rises and strikes at a man who steps close, bites him, and does not follow him', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'adder' }, x: 30, z: 20 }]);
  const w = sim.world;
  const s = w.animals[0];
  const y = yAt(sim, 30, 20);
  // (a man: you, walking up)
  const man = { p: [36, y, 20], isPlayer: true };
  w.playerHits = [];
  for (let t = 0; t < 1; t += sim.dt) sim.step(sim.dt);
  let rose = false, struck = false;
  // he walks up to it (it slithers off; he catches it up) and stands over it
  for (let t = 0; t < 14; t += sim.dt) {
    const d = Math.hypot(s.p[0] - man.p[0], s.p[2] - man.p[2]);
    if (d > 0.9) {
      const k = Math.min(1, (1.4 * sim.dt) / d);
      man.p = [man.p[0] + (s.p[0] - man.p[0]) * k, y, man.p[2] + (s.p[2] - man.p[2]) * k];
    }
    sim.ai.player = man;
    sim.step(sim.dt);
    if (s.anim === 'rise') rose = true;
    if (s.anim === 'strike') struck = true;
  }
  assert.ok(rose, 'coiled and rose');
  assert.ok(struck, 'struck');
  assert.ok((s.bites ?? 0) >= 1 && w.playerHits.some((h) => h.weapon === 'bite'), 'bit him');
  // he backs off: it does not come after him
  const at = s.p.slice();
  const back = awayFrom(man.p, s.p, 4);
  man.p = [back[0], y, back[1]];
  let closest = Infinity;
  for (let t = 0; t < 15; t += sim.dt) {
    sim.ai.player = man;
    sim.step(sim.dt);
    closest = Math.min(closest, Math.hypot(s.p[0] - man.p[0], s.p[2] - man.p[2]));
  }
  assert.ok(closest > 3.5, `it kept away from him (${closest.toFixed(1)} m at the closest)`);
  assert.ok(Math.hypot(s.p[0] - man.p[0], s.p[2] - man.p[2]) >= Math.hypot(at[0] - man.p[0], at[2] - man.p[2]) - 0.05, 'not towards him');
});
const awayFrom = (p, from, d) => {
  const dx = p[0] - from[0], dz = p[2] - from[2], L = Math.hypot(dx, dz) || 1;
  return [from[0] + (dx / L) * d, from[2] + (dz / L) * d];
};

test('a viper bites you (your hits, slowed) and an agent (hurt); a grass snake only flees', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'adder' }, x: 30, z: 20 }, { type: 'animal', params: { species: 'adder' }, x: 30, z: 30 }, { type: 'animal', params: { species: 'grassSnake' }, x: 50, z: 20 }]);
  const w = sim.world;
  const [ad, ad2, gs] = w.animals;
  w.playerHits = [];
  const y = yAt(sim, 30, 20);
  sim.step(sim.dt);
  const P = { p: [ad.p[0] + 0.8, y, ad.p[2]], isPlayer: true };
  let bitten = false;
  for (let t = 0; t < 4 && !bitten; t += sim.dt) {
    sim.ai.player = P;
    sim.step(sim.dt);
    bitten = w.playerHits.some((h) => h.weapon === 'bite');
  }
  assert.ok(bitten && w.playerBitten > w.time - 1, 'bitten, slowed');
  assert.equal(w.playerHeld, undefined, 'not a dragon’s jaws');
  sim.ai.player = null;
  // an agent who stands by the other one: bitten, hurt
  const man = { p: [ad2.p[0] + 0.9, y, ad2.p[2]], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true };
  man.home = man.p.slice();
  w.enemies.push(man);
  for (let t = 0; t < 4 && !ad2.bites; t += sim.dt) {
    man.p = man.home.slice();
    sim.step(sim.dt);
  }
  assert.ok(ad2.bites >= 1 && man.health < 100, `the agent bitten (${man.health.toFixed(0)})`);
  w.enemies.length = 0;
  // a grass snake: you come close, it is gone
  const g0 = gs.p.slice();
  const Q = { p: [g0[0] + 3, y, g0[2]], isPlayer: true };
  let struck = false;
  for (let t = 0; t < 6; t += sim.dt) {
    Q.p = [Math.max(g0[0] + 1.2, Q.p[0] - 1.2 * sim.dt), y, g0[2]];
    sim.ai.player = Q;
    sim.step(sim.dt);
    if (gs.anim === 'strike' || gs.anim === 'rise') struck = true;
  }
  assert.ok(!struck, 'a grass snake does not strike');
  assert.ok(Math.hypot(gs.p[0] - Q.p[0], gs.p[2] - Q.p[2]) > 3, 'slithered off');
});

const centroid = (ps) => ps.reduce((c, p) => [c[0] + p[0] / ps.length, c[1] + p[1] / ps.length, c[2] + p[2] / ps.length], [0, 0, 0]);
test('a flock of pigeons lifts off together at a shot, wheels round and settles again elsewhere', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'pigeon', count: 8, range: 25, seed: 3 }, x: 30, z: 20 }], { windSpeed: 0 }, [80, 14, 50]);
  const w = sim.world;
  for (let t = 0; t < 2; t += sim.dt) sim.step(sim.dt);
  const B = w.animals;
  assert.ok(B.every((b) => !b.air), 'on the ground');
  const c0 = centroid(B.map((b) => b.p));
  emitSound(w, { pos: [c0[0] + 4, c0[1], c0[2]], loudness_dB: 157, kind: 'gunshot', source: { p: [c0[0] + 4, c0[1], c0[2]] } });
  let allUp = false;
  for (let t = 0; t < 1.5; t += sim.dt) {
    sim.step(sim.dt);
    if (B.every((b) => b.air)) allUp = true;
  }
  assert.ok(allUp, 'all up within a second or so');
  let landed = false, maxH = 0, flapped = false;
  const turn = new Map();
  const last = new Map();
  for (let t = 0; t < 60 && !landed; t += sim.dt) {
    sim.step(sim.dt);
    for (const b of B) {
      maxH = Math.max(maxH, b.p[1] - c0[1]);
      if (b.anim === 'flap' || b.anim === 'takeoff') flapped = true;
      if (b.air && last.has(b)) {
        let d = b.yaw - last.get(b);
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        turn.set(b, (turn.get(b) ?? 0) + d);
      }
      last.set(b, b.yaw);
    }
    landed = B.every((b) => !b.air);
  }
  assert.ok(landed, 'all down again');
  assert.ok(flapped && maxH > 4, `flew (${maxH.toFixed(1)} m up)`);
  // (the birds' choices are random: most of the flock, not every bird, makes the full turn)
  const wheeled = [...turn.values()].filter((v) => Math.abs(v) > Math.PI).length;
  assert.ok(wheeled >= 0.75 * B.length, `wheeled round (${wheeled} of ${B.length})`);
  const c1 = centroid(B.map((b) => b.p));
  assert.ok(Math.hypot(c1[0] - c0[0], c1[2] - c0[2]) > 8, `elsewhere (${Math.hypot(c1[0] - c0[0], c1[2] - c0[2]).toFixed(1)} m off)`);
  // (still a flock: close together)
  assert.ok(B.every((b) => Math.hypot(b.p[0] - c1[0], b.p[2] - c1[2]) < 6), 'together');
});

test('a buzzard soars in circles high up, its wings held out, banked into its turn', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'buzzard' }, x: 40, z: 30 }], { windSpeed: 0 }, [80, 14, 60]);
  const w = sim.world;
  const b = w.animals[0];
  let turn = 0, last = null, soar = 0, n = 0, minH = Infinity, bank = 0;
  for (let t = 0; t < 30; t += sim.dt) {
    sim.step(sim.dt);
    if (last != null) {
      let d = b.yaw - last;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turn += d;
    }
    last = b.yaw;
    n++;
    if (b.anim === 'soar') soar++;
    minH = Math.min(minH, b.p[1]);
    bank = Math.max(bank, Math.abs(b.roll ?? 0));
  }
  assert.ok(b.air && minH > 20, `high up (${minH.toFixed(0)} m)`);
  assert.ok(Math.abs(turn) > 2 * Math.PI, `round and round (${(Math.abs(turn) / (2 * Math.PI)).toFixed(1)} turns)`);
  assert.ok(soar > n * 0.8, 'soaring');
  assert.ok(bank > 0.1, `banked (${bank.toFixed(2)} rad)`);
});

test('a crow walks and hops about and pecks; it lands where it chooses (up on a wall)', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'crow', count: 1, range: 10 }, x: 30, z: 20 }, { type: 'wall', params: { length: 10, height: 2, thickness: 0.5, material: 'stone' }, x: 40, z: 20, y: 'auto' }]);
  const w = sim.world;
  const c = w.animals[0];
  const seen = new Set();
  // (its day a run of choices, a few seconds each: in a minute it walked in most runs, not all (1 in 30
  // seeds only hopped, pecked and preened): watched until it has done both, three minutes at most)
  for (let t = 0; t < 180 && !(seen.has('walk') && seen.has('peck')); t += sim.dt) {
    sim.step(sim.dt);
    seen.add(c.anim === 'move' ? gaitOf('crow', c.speed) : c.anim);
  }
  assert.ok(seen.has('walk') && seen.has('peck'), [...seen].join(', '));
  // sent up onto the wall
  const ground = yAt(sim, 30, 26);
  c.mode = 'air';
  c.air = true;
  c.vel = [0, 2, 0];
  c.flight = { kind: 'land', goal: [40, sim.ai.floorAt(40, 20, ground + 3), 20], perch: 'high' };
  let landedHigh = false;
  for (let t = 0; t < 15 && !landedHigh; t += sim.dt) {
    sim.step(sim.dt);
    landedHigh = !c.air && c.perch === 'high';
  }
  assert.ok(landedHigh && c.p[1] > ground + 1.5, `on the wall (${c.p[1].toFixed(2)} m)`);
});

test('far from the eye an animal thinks less often, and keeps up (its time saved up for when it does)', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'rabbit' }, x: 5, z: 20 }, { type: 'animal', params: { species: 'rabbit' }, x: 65, z: 20 }], { windSpeed: 0 }, [70, 12, 40]);
  const w = sim.world;
  const [near, far] = w.animals;
  w.eye = [5, 3, 22];
  far.p = [200, far.p[1], 20]; // (as if the place were large: 195 m off)
  const thought = new Map([[near, 0], [far, 0]]);
  for (let k = 0; k < 64; k++) {
    sim.step(1 / 60);
    for (const a of w.animals) if (a.lodN === 0) thought.set(a, thought.get(a) + 1);
  }
  assert.equal(near.lod, 1);
  assert.equal(thought.get(near), 64, 'near: every step');
  assert.ok(far.lod >= 8 && thought.get(far) <= 64 / 8, `far: every ${far.lod}th step (${thought.get(far)} of 64)`);
  assert.ok(Math.abs(far.t - near.t) < 16 / 60 + 1e-9, 'its time kept up');
});
