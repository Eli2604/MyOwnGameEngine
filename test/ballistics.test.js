import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT, MATERIALS } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { shoot } from '../src/sim/wounds.js';
import { resolveImpact, impactFx, critAngle, ricochetChance, ballisticClass, BALLISTIC } from '../src/sim/ballistics.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { ImpactFx } from '../src/render/impactFx.js';

const DEG = Math.PI / 180;
/** A round coming in at `graze` degrees off a face whose normal is +y (the face is the ground). */
const at = (graze) => [Math.cos(graze * DEG), -Math.sin(graze * DEG), 0];
const N = [0, 1, 0];
const half = () => 0.5;
const deep = (cls) => Object.assign([[cls, 5]], { open: false });
const board = (cls, len) => Object.assign([[cls, len]], { open: true });

test('ricochet, embed or penetrate: by the stuff and the angle (steel glances most, concrete less, wood takes it)', () => {
  // the critical angles: harder, steeper
  assert.ok(critAngle('steel') > critAngle('stone') && critAngle('stone') > critAngle('concrete') && critAngle('concrete') > critAngle('brick') && critAngle('brick') > critAngle('wood'));
  assert.equal(critAngle('glass'), 0);
  // (a slower round glances at steeper angles)
  assert.ok(critAngle('steel', 330) > critAngle('steel', 900));
  // at a graze: steel and concrete glance off; at 30° steel still does, concrete bites
  assert.equal(resolveImpact({ cls: 'steel', d: at(5), n: N, layer: deep('steel'), rand: half }).outcome, 'ricochet');
  assert.equal(resolveImpact({ cls: 'concrete', d: at(5), n: N, layer: deep('concrete'), rand: half }).outcome, 'ricochet');
  assert.equal(resolveImpact({ cls: 'steel', d: at(17), n: N, layer: deep('steel'), rand: half }).outcome, 'ricochet');
  assert.equal(resolveImpact({ cls: 'concrete', d: at(17), n: N, layer: deep('concrete'), rand: half }).outcome, 'embed');
  // square on: steel plate stops a rifle round (dented), concrete embeds it
  assert.equal(resolveImpact({ cls: 'steel', d: at(85), n: N, layer: board('steel', 0.1), rand: half }).outcome, 'embed');
  assert.equal(resolveImpact({ cls: 'concrete', d: at(85), n: N, layer: deep('concrete'), rand: half }).outcome, 'embed');
  // wood: even at 5° it bites; a 10 cm board lets a rifle round through (slower), 60 cm of it does not
  const wd = resolveImpact({ cls: 'wood', d: at(5), n: N, layer: deep('wood'), rand: half });
  assert.equal(wd.outcome, 'embed');
  const thru = resolveImpact({ cls: 'wood', d: at(80), n: N, v: 910, E: 1750, layer: board('wood', 0.1), rand: half });
  assert.equal(thru.outcome, 'penetrate');
  assert.ok(thru.v < 910 && thru.v > 500 && thru.E < 1750 && thru.dir[0] > 0, `exit ${thru.v.toFixed(0)} m/s`);
  assert.equal(resolveImpact({ cls: 'wood', d: at(80), n: N, layer: board('wood', 0.6), rand: half }).outcome, 'embed');
  // earth and sand: a graze skips (upwards, steeper than it came), square on it embeds; a sandbag stops it
  const sk = resolveImpact({ cls: 'earth', d: at(3), n: N, layer: deep('earth'), rand: half });
  assert.equal(sk.outcome, 'ricochet');
  assert.ok(Math.asin(sk.dir[1]) > 3 * DEG * 0.9, 'off the ground steeper than it came in');
  assert.equal(resolveImpact({ cls: 'earth', d: at(30), n: N, layer: deep('earth'), rand: half }).outcome, 'embed');
  assert.equal(resolveImpact({ cls: 'sand', d: at(80), n: N, layer: board('sand', 0.3), rand: half }).outcome, 'embed');
  // glass breaks and the round goes on; water: a flat round skips, a steep one goes in
  const gl = resolveImpact({ cls: 'glass', d: at(80), n: N, layer: board('glass', 0.01), rand: half });
  assert.equal(gl.outcome, 'shatter');
  assert.ok(gl.E > 1600);
  assert.equal(resolveImpact({ cls: 'water', d: at(3), n: N, rand: half }).outcome, 'ricochet');
  assert.equal(resolveImpact({ cls: 'water', d: at(30), n: N, rand: half }).outcome, 'embed');
  // the classes of the world's materials
  assert.equal(ballisticClass(MATERIALS[MAT.steel]), 'steel');
  assert.equal(ballisticClass(MATERIALS[MAT.concrete]), 'concrete');
  assert.equal(ballisticClass(MATERIALS[MAT.oak]), 'wood');
  assert.equal(ballisticClass(MATERIALS[MAT.glass]), 'glass');
  assert.equal(ballisticClass(MATERIALS[MAT.soil]), 'earth');
  assert.equal(ballisticClass(MATERIALS[MAT.quarrySand]), 'sand');
  assert.equal(ballisticClass(MATERIALS[MAT.water]), 'water');
  assert.equal(ballisticClass(MATERIALS[MAT.brick]), 'brick');
});

test('a ricochet: slower, tumbling, off the face at a flatter angle than it came in, in a cone; the edge of the critical angle is smooth', () => {
  let n = 0, rc = 0;
  for (let k = 0; k < 200; k++) {
    const R = resolveImpact({ cls: 'steel', d: at(10), n: N, v: 910, E: 1750, layer: deep('steel') });
    // (12° under the critical angle: all but a few in a thousand glance off)
    if (R.outcome !== 'ricochet') continue;
    rc++;
    assert.ok(R.tumble && R.v < 910 * 0.85 && R.v > 910 * 0.5, `${R.v}`);
    assert.ok(R.dir[1] > 0, 'off the face');
    const out = Math.asin(R.dir[1]) / DEG;
    assert.ok(out < 10 + 4, `out at ${out.toFixed(1)}°`);
    n += out < 10 ? 1 : 0;
  }
  assert.ok(rc >= 195, `${rc} of 200 glanced off`);
  assert.ok(n > 120, 'mostly flatter off steel than in');
  // the chance falls smoothly through the critical angle, none well above it, all well below
  const c = critAngle('steel') / DEG;
  assert.ok(ricochetChance('steel', (c - 6) * DEG) > 0.95 && ricochetChance('steel', (c + 6) * DEG) < 0.05);
  const mid = ricochetChance('steel', c * DEG);
  assert.ok(mid > 0.4 && mid < 0.6);
});

/** A steel plate (x = 4) on a concrete floor; a man stands where a graze off the plate goes. */
function plateRange() {
  const w = new World({ size: [8, 3, 10], h: 0.1, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.concrete, { anchored: true });
  for (let z = 10; z < 50; z++) for (let y = 1; y < 25; y++) for (let x = 40; x < 42; x++) w.setVoxel(w.idx(x, y, z), MAT.steel, { anchored: true });
  w.rebuildLists();
  return new Simulation(w, defaultWeather());
}

test("a ricochet flies on as a live round: it hits a man (or you) beyond the plate, and hurts, less than a straight round", () => {
  let men = 0, you = 0, ric = 0;
  for (let k = 0; k < 12; k++) {
    const sim = plateRange();
    sim.seed = 1000 + k * 77;
    const w = sim.world;
    const hurt = [];
    sim.ai = { damage: (e, d) => hurt.push(d) };
    // a man at z 6, a little inside the plate's line (the round leaves the plate at ~4°)
    const man = { p: [3.86, 0.1, 6.2], yaw: Math.PI, side: 'blue', dead: false, health: 100 };
    w.enemies.push(man);
    const shooter = { p: [3.4, 0.1, 0.4], side: 'red', dead: false };
    const r = shoot(sim, [3.6, 1.2, 1.2], [0.14, 0, 1], { shooter, weapon: 'rifle' });
    if (r?.outcome === 'ricochet') ric++;
    if (r?.next?.enemy === man) {
      men++;
      assert.ok(man.ricochetHit != null && hurt.length && hurt[0] < 55, `hurt ${hurt[0]} (a straight rifle round to the torso: 55)`);
      assert.ok(w.events.some((e) => e.type === 'shot' && e.by === 'ricochet'), 'its whine');
    }
    // you, there instead of him
    const sim2 = plateRange();
    sim2.seed = 1000 + k * 77;
    sim2.world.playerHits = [];
    const me = { p: [3.86, 0.1, 6.2] };
    const r2 = shoot(sim2, [3.6, 1.2, 1.2], [0.14, 0, 1], { shooter, weapon: 'rifle', player: me });
    if (r2?.next?.player) {
      you++;
      const h = sim2.world.playerHits[0];
      assert.ok(h && h.ricochet && h.dmgK > 0 && h.dmgK < 1, 'your hit, with what it had left');
    }
  }
  assert.ok(ric >= 10, `${ric} of 12 glanced off`);
  assert.ok(men >= 4, `${men} of 12 ricochets hit the man`);
  assert.ok(you >= 4, `${you} of 12 hit you`);
});

test('sparks fly off steel, not off wood; dust and chips off concrete, splinters off wood, a spurt off earth, a column off water', () => {
  const f = (cls, out = 'embed', g = 80) => impactFx(cls, out, 1750, g * DEG);
  assert.ok(f('steel').sparks >= 15 && f('steel').flash > 0);
  assert.ok(f('steel', 'ricochet', 10).sparks > 0);
  assert.equal(f('wood').sparks, 0);
  assert.equal(f('wood', 'penetrate').sparks, 0);
  assert.ok(f('wood').splinters > 5);
  assert.ok(f('concrete').dust > 0 && f('concrete').chips > 0 && f('concrete').sparks <= 3);
  assert.equal(f('earth').sparks, 0);
  assert.ok(f('earth').dirt > 5 && f('sand').dirt > 5);
  assert.ok(f('water').splash > 10 && f('water').sparks === 0);
  assert.ok(f('glass', 'shatter').shards > 0 && f('glass', 'shatter').sparks === 0);
  // in the world: the strike's event carries them, and the renderer's batch throws them
  const sim = plateRange();
  const w = sim.world;
  for (let z = 1; z < 30; z++) for (let y = 1; y < 20; y++) w.setVoxel(w.idx(10, y, z), MAT.oak, { anchored: true });
  w.rebuildLists();
  shoot(sim, [2, 1.2, 3], [1, 0, 0], { weapon: 'rifle' }); // into the steel (x 4)
  shoot(sim, [0.5, 1.2, 1.5], [1, 0, 0.05], { weapon: 'rifle' }); // into the oak (x 1.0)
  const steel = w.events.find((e) => e.type === 'bulletImpact' && e.cls === 'steel');
  const oak = w.events.find((e) => e.type === 'bulletImpact' && e.cls === 'wood');
  assert.ok(steel && steel.fx.sparks > 0, 'steel: sparks');
  assert.ok(oak && oak.fx.sparks === 0 && oak.fx.splinters > 0, 'oak: splinters, no sparks');
  const fx = new ImpactFx(null);
  fx.event(steel);
  assert.ok(fx.count('spark') > 0);
  const n0 = fx.count('spark');
  fx.event(oak);
  assert.equal(fx.count('spark'), n0, 'no sparks off the oak');
  assert.ok(fx.count('splinter') > 0);
  // they fall and die out
  for (let k = 0; k < 120; k++) fx.update(1 / 60);
  assert.equal(fx.live, 0);
});

test('a round through the pine board into the sandbags; the glass breaks; repeated rounds break a concrete block out; the range fires by itself', () => {
  const sim = createSimulation({ ...cloneScene(SCENARIOS.ricochet), noFire: true });
  const w = sim.world;
  const G = w.gunRests[0];
  assert.equal(G.aims.length, 7);
  const fire = (k) => {
    w.events.length = 0;
    const a = G.aims[k];
    const d = [a[0] - G.p[0], a[1] - G.p[1], a[2] - G.p[2]];
    const l = Math.hypot(...d);
    return shoot(sim, G.p.map((v, i) => v + (d[i] / l) * 0.75), d, { weapon: 'rifle', range: 120 });
  };
  fire(2);
  const seq = w.events.filter((e) => e.type === 'bulletImpact').map((e) => `${e.cls}:${e.outcome}`);
  assert.deepEqual(seq.slice(0, 3), ['wood:penetrate', 'wood:exit', 'sand:embed'], seq.join(' '));
  const exit = w.events.find((e) => e.outcome === 'exit');
  assert.ok(exit.speed < 910 && exit.speed > 300 && exit.fx.splinters > 0);
  fire(3);
  assert.ok(w.events.some((e) => e.type === 'bulletImpact' && e.cls === 'glass' && e.outcome === 'shatter'));
  // the concrete slab: ~15 rounds on one spot and its block breaks out
  let broke = false;
  for (let k = 0; k < 40 && !broke; k++) {
    fire(4);
    const imp = w.events.find((e) => e.type === 'bulletImpact' && e.cls === 'concrete');
    if (!imp) broke = true;
    else {
      const i = w.voxelAt(imp.pos[0] - imp.n[0] * 0.02, imp.pos[1] - imp.n[1] * 0.02, imp.pos[2] - imp.n[2] * 0.02);
      if (i >= 0 && w.crack[i] >= 1) broke = true;
    }
  }
  assert.ok(broke, 'a block chewed out');
  // by itself: a round every 0.7 s
  w.events.length = 0;
  for (let t = 0; t < 6; t += sim.dt) sim.step(sim.dt);
  assert.ok(G.shots >= 5, `${G.shots} rounds`);
  assert.ok(w.events.filter((e) => e.type === 'bulletImpact').length >= 5);
});

test('no NaN: every stuff, every angle (0 and 90° too), every speed, the renderer stepping', () => {
  const fx = new ImpactFx(null);
  let r = 1;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  fx.rand = rand;
  for (const cls of Object.keys(BALLISTIC)) {
    for (const g of [0, 0.01, 1, 5, 12, 22, 45, 89.9, 90]) {
      for (const [v, E] of [[910, 1750], [330, 450], [50, 2], [1, 0], [2000, 1e5]]) {
        for (const layer of [null, deep(cls), board(cls, 0.05), Object.assign([], { open: true })]) {
          const R = resolveImpact({ cls, d: at(g), n: N, v, E, layer, rand });
          for (const k of ['graze', 'v', 'E', 'absorbed', 'depth']) assert.ok(Number.isFinite(R[k]), `${cls} ${g}° ${v}: ${k} ${R[k]}`);
          if (R.dir) assert.ok(R.dir.every(Number.isFinite) && Math.abs(Math.hypot(...R.dir) - 1) < 1e-6, `${cls} ${g}°: dir`);
          for (const [k, x] of Object.entries(R.fx)) assert.ok(Number.isFinite(x) && x >= 0, `${cls}: fx ${k}`);
          fx.event({ pos: [1, 1, 1], n: N, dir: at(g), out: R.dir, outcome: R.outcome, energy: E, material: 'steel', fx: R.fx });
        }
      }
    }
  }
  for (let k = 0; k < 30; k++) fx.update(1 / 60);
  for (const P of [fx.hp, fx.cp]) for (let i = 0; i < P.n * 3; i++) assert.ok(Number.isFinite(P.p[i]) && Number.isFinite(P.v[i]));
  for (const B of [fx.hot, fx.cold]) for (const A of [B.P, B.T, B.C, B.S]) for (let i = 0; i < 4000; i++) assert.ok(Number.isFinite(A.array[i]));
});

test('cost: a shot on the range, and a frame of sparks with many shots in the air', () => {
  const sim = createSimulation({ ...cloneScene(SCENARIOS.ricochet), noFire: true });
  const w = sim.world;
  const G = w.gunRests[0];
  const fx = new ImpactFx(null);
  // warm up, then time 200 rounds at the targets in turn
  const one = (k) => {
    const a = G.aims[k % G.aims.length];
    const d = [a[0] - G.p[0], a[1] - G.p[1], a[2] - G.p[2]];
    shoot(sim, G.p.map((v, i) => v + (d[i] / Math.hypot(...d)) * 0.75), d, { weapon: 'rifle', range: 120 });
  };
  for (let k = 0; k < 20; k++) one(k);
  w.events.length = 0;
  let t0 = performance.now();
  for (let k = 0; k < 200; k++) one(k);
  const perShot = (performance.now() - t0) / 200;
  // every strike's particles, all at once (a magazine's worth in a second and more)
  for (const e of w.events) if (e.type === 'bulletImpact') fx.event(e);
  const live = fx.live;
  t0 = performance.now();
  for (let k = 0; k < 30; k++) fx.update(1 / 120);
  const perFrame = (performance.now() - t0) / 30;
  console.log(`  per shot ${perShot.toFixed(3)} ms; ${live} particles from 200 strikes: ${perFrame.toFixed(3)} ms a frame (CPU step and write)`);
  assert.ok(perShot < 5, `${perShot} ms a shot`);
  assert.ok(perFrame < 8, `${perFrame} ms a frame`);
});

test('the sound: a ricochet whines higher coming than going (Doppler); steel pings and clangs, concrete cracks, wood thuds', async () => {
  const { ricochetWhine, bulletStrike } = await import('../src/audio/physics.js');
  // past you: up as it comes, down as it goes
  const W = ricochetWhine({ from: [0, 1, 0], end: [40, 1, 0], speed: 500, listener: [20, 1, 2] });
  assert.ok(W && W.curve[0][1] > W.curve.at(-1)[1] * 1.5, `${W.curve[0][1].toFixed(0)} → ${W.curve.at(-1)[1].toFixed(0)} Hz`);
  assert.ok(W.curve.every(([t, f]) => Number.isFinite(t) && Number.isFinite(f) && f > 0));
  // going away from you: only falling, lower than its own tone
  const A = ricochetWhine({ from: [0, 1, 0], end: [40, 1, 0], speed: 500, listener: [-5, 1, 0] });
  assert.ok(A.curve.every(([, f]) => f < 3200));
  assert.equal(ricochetWhine({ from: [0, 1, 0], end: [40, 1, 0], speed: 500, listener: [20, 1, 200] }), null, 'too far off');
  // nearer, louder
  assert.ok(ricochetWhine({ from: [0, 1, 0], end: [40, 1, 0], speed: 500, listener: [20, 1, 1] }).gain > W.gain);
  const st = bulletStrike('steel'), rc = bulletStrike('steel', 1750, 'ricochet'), co = bulletStrike('concrete'), wd = bulletStrike('wood');
  assert.ok(st.ping && st.clang && !st.thud);
  assert.ok(rc.ping.f > st.ping.f && rc.ping.decay > st.ping.decay, 'a ricochet rings higher and longer');
  assert.ok(co.crack && !co.clang && co.patter > 0);
  assert.ok(wd.thud && !wd.ping && wd.thud.f < 500);
  assert.ok(bulletStrike('glass', 1750, 'shatter').shatter);
});

test('a soldier knows a ricochet hurts: a graze off the plate towards his own man is a risk, a square shot or no one near is none', async () => {
  const { ricochetRisk } = await import('../src/sim/wounds.js');
  const sim = plateRange();
  const mate = { p: [3.86, 0.1, 6.2], side: 'red' };
  assert.ok(ricochetRisk(sim, [3.6, 1.2, 1.2], [0.14, 0, 1], [mate]) > 0.5, 'the graze goes his way');
  assert.equal(ricochetRisk(sim, [3.6, 1.2, 1.2], [0.14, 0, 1], [{ p: [1, 0.1, 9], side: 'red' }]), 0, 'nobody near its way');
  assert.equal(ricochetRisk(sim, [2, 1.2, 3], [1, 0, 0], [mate]), 0, 'square on: it does not glance');
});
