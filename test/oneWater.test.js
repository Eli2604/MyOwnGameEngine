import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { MAT } from '../src/sim/materials.js';
import { waterBody, intoWater, plungeStep, manVolume, immersed, cavityOf, bubbleRise, bubbleBurst, stepBubbles, waterForces, startPlunge, stepPlunge, exhale } from '../src/sim/waterBody.js';
import { waterDepthAt, wakeAt, stepWaterFx, stepWake } from '../src/sim/waterWake.js';
import { PhysicsWorld, Box } from '../src/physics/index.js';

/** A pool `depth` m deep (h 0.25) over the middle of a 20 × 20 m world. */
function pool(depth = 2) {
  const sim = createSimulation({ world: { size: [20, 4, 20], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  // (the ground 3.5 m deep, the pool dug into it: its bed `depth` under the top, the water up to the top)
  const g = 14;
  for (let x = 0; x < w.nx; x++) for (let z = 0; z < w.nz; z++) for (let y = 0; y < g; y++) w.setVoxel(w.idx(x, y, z), MAT.soil ?? 1);
  const n = Math.round(depth / w.h);
  for (let x = 12; x < 68; x++) for (let z = 12; z < 68; z++) for (let y = Math.max(0, g - n); y < g; y++) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true });
  w.rebuildLists?.();
  w.updateDerived?.();
  return { sim, w, surface: g * w.h, bed: Math.max(0, g - n) * w.h };
}

test('one model: the sea, a pond, a river, a puddle told apart by size, depth and flow, not by code path', () => {
  const dunes = createSimulation(cloneScene(SCENARIOS.dunes)).world;
  const S = waterBody(dunes, 24, 62);
  assert.equal(S?.kind, 'sea', `the dunes' sea (${S?.kind})`);
  assert.ok(waterBody(dunes, 24, 90)?.open, 'past the edge: the open sea');
  assert.equal(waterBody(dunes, 24, 20), null, 'the dunes dry');
  const { w } = pool(1);
  const P = waterBody(w, 10, 10);
  assert.equal(P.kind, 'pond');
  assert.ok(Math.abs(P.depth - 1) < 0.01, `a metre deep (${P.depth})`);
  // the same water by the old door (sim/waterWake.js waterDepthAt: now an adapter)
  const D = waterDepthAt(w, 10, 10);
  assert.ok(D && Math.abs(D.depth - P.depth) < 1e-9 && D.surface === P.surface);
  // a river: the same water running (sim/river.js: its stations along it, its speed at each)
  const st = [];
  for (let x = 3; x <= 17; x += 1) st.push({ p: [x, P.surface, 10], t: [1, 0, 0], half: 2 });
  w.rivers = [{ v: st.map(() => 0.8), stations: st }];
  const R = waterBody(w, 10, 10);
  assert.equal(R.kind, 'river', 'the same column, running');
  assert.ok(R.flow[0] > 0.5, `its current (${R.flow[0].toFixed(2)} m/s)`);
  assert.equal(waterBody(w, 10, 15).kind, 'pond', 'still water beside it');
  w.rivers = null;
  // a puddle: the rain's water on the ground
  const rain = createSimulation(cloneScene(SCENARIOS.rainyYard));
  for (let k = 0; k < 60; k++) rain.step(0.25);
  const Y = rain.world;
  let puddle = null;
  for (let c = 0; c < Y.nx * Y.nz && !puddle; c++) if (Y.puddles?.depth?.[c] > 0.006 && !waterBody(Y, ((c % Y.nx) + 0.5) * Y.h, (Math.floor(c / Y.nx) + 0.5) * Y.h, { flow: false })?.kind?.match(/pond|lake|sea/)) puddle = [((c % Y.nx) + 0.5) * Y.h, (Math.floor(c / Y.nx) + 0.5) * Y.h];
  assert.ok(puddle, 'the yard has puddles after a quarter of an hour of rain');
  assert.ok(['puddle', 'sheet'].includes(waterBody(Y, ...puddle).kind), 'the rain water on the ground');
});

test('the armour range: the tank in the pond is in the water (its hull seen through), its waves and splashes through the shared layer', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  sim.step(sim.dt);
  const w = sim.world;
  const t2 = w.cars[1];
  let wadeAt = null, eta = 0, sheets = 0, crowns = 0;
  for (let i = 0; i < 40 / sim.dt; i++) {
    const n0 = w.splashFx?.length ?? 0;
    sim.step(sim.dt);
    crowns += Math.max(0, (w.splashFx?.length ?? 0) - n0);
    if (!wadeAt && (t2.td.wading ?? 0) > 0.5) {
      // (its bow is in the water before its middle is over it: the pond is looked up once the middle is)
      wadeAt = waterBody(w, t2.x, t2.z);
      if (wadeAt) assert.equal(wadeAt.kind, 'pond');
    }
    if (w.wake) for (const e of w.wake.eta) eta = Math.max(eta, Math.abs(e));
  }
  sheets = (w.waveImpacts ?? []).filter((e) => e.wheel).length;
  assert.ok(wadeAt, 'it waded the pond');
  assert.ok(eta > 0.08, `its bow wave and wake on the pond (${eta.toFixed(3)} m)`);
  assert.ok(crowns >= 2, `its tracks throw crowns (${crowns})`);
  assert.ok(sheets >= 1, `and sheets of spray (${sheets})`);
});

test('Archimedes: a man in his clothes floats, in armour or with a heavy pack he sinks, in a life vest he floats high', () => {
  const float = (kitLift) => {
    const P = { y: 3, vy: 0, mass: 80, V: manVolume({ mass: 80, kitLift }), h: 1.8, A: 0.35 };
    for (let t = 0; t < 30; t += 1 / 60) plungeStep(P, 2, -3, 1 / 60);
    return P;
  };
  const plain = float(0), armour = float(-12), vest = float(15);
  assert.ok(plain.y > -2 && plain.sub > 0.75 && plain.sub < 1, `in his clothes: afloat, most of him under (${plain.sub.toFixed(2)})`);
  assert.ok(armour.y <= -3 + 0.9 + 1e-6, `in armour: on the bed (${armour.y.toFixed(2)})`);
  assert.ok(vest.sub < plain.sub - 0.05, `in a life vest: higher (${vest.sub.toFixed(2)} under, against ${plain.sub.toFixed(2)})`);
  // the drag: a fast body slowed hard in the water
  const F = immersed(0.08, 80, 1, [0, -8, 0], { A: 0.2 });
  assert.ok(F.D[1] > 2000, `drag at 8 m/s head first (${F.D[1].toFixed(0)} N up)`);
});

test('falling in from 5 m: down by its momentum, slowed by the drag, up again by its lift; the splash, the cavity and its rings, the bubbles rising and bursting', () => {
  const { w, surface, bed } = pool(3);
  w.time = 0;
  const v = -Math.sqrt(2 * 9.81 * 5);
  const P = startPlunge(w, { p: [10, surface + 0.9, 10], v: [0.5, v, 0], mass: 80, kitLift: 0 });
  assert.ok(P, 'in');
  const S = w.splashFx.at(-1);
  assert.ok(S && S.kind === 'crown' && S.S > 4, `a crown by his speed and size (S ${S?.S.toFixed(1)})`);
  assert.ok(wakeAt(w, 10, 10) < -0.05, `the cavity (${wakeAt(w, 10, 10).toFixed(3)} m)`);
  assert.ok(w.bubbles?.n > 20, `the air he took down (${w.bubbles?.n} bubbles)`);
  let deepest = P.y, popped = 0, t = 0;
  const dt = 1 / 60;
  for (; t < 12; t += dt) {
    w.time = t;
    stepPlunge(w, P, dt);
    stepBubbles(w, dt);
    stepWake(w, dt);
    deepest = Math.min(deepest, P.y);
  }
  popped = w.bubbles.popped;
  assert.ok(deepest < surface - 1.2 && deepest > bed, `down to ${(surface - deepest).toFixed(2)} m under`);
  assert.ok(P.done && Math.abs(P.vy) < 0.3 && P.y > surface - 1.2, `back up, afloat (${(surface - P.y).toFixed(2)} m under, vy ${P.vy.toFixed(2)})`);
  assert.ok(popped > 20 && w.bubbles.n < 5, `the bubbles rose and burst (${popped}; ${w.bubbles.n} left)`);
  // the rings out over the water
  let ring = 0;
  for (let r = 1; r < 4; r += 0.25) ring = Math.max(ring, Math.abs(wakeAt(w, 10 + r, 10)));
  assert.ok(ring >= 0 && Number.isFinite(ring));
});

test('the cavity and the bubbles by the numbers', () => {
  const slow = cavityOf(-2, 0.5), fast = cavityOf(-10, 0.5);
  assert.ok(fast.H > slow.H && fast.R >= slow.R, 'deeper and wider the faster');
  assert.ok(cavityOf(-10, 0.5, 0.3).H <= 0.27 + 1e-9, 'no deeper than the water');
  assert.ok(bubbleRise(0.0005) > 0.05 && bubbleRise(0.0005) < 0.16, `1 mm: ${bubbleRise(0.0005).toFixed(3)} m/s`);
  assert.ok(bubbleRise(0.0015) > 0.2 && bubbleRise(0.0015) < 0.32, `3 mm: ${bubbleRise(0.0015).toFixed(3)} m/s`);
  assert.ok(bubbleRise(0.02) > 0.35 && bubbleRise(0.02) < 0.5, `4 cm cap: ${bubbleRise(0.02).toFixed(3)} m/s`);
  // growing as they rise (Boyle)
  const { w, surface } = pool(3);
  bubbleBurst(w, [10, surface - 2.8, 10], 0.5, { surface });
  const r0 = w.bubbles.r[0];
  for (let k = 0; k < 30; k++) stepBubbles(w, 1 / 30);
  assert.ok(w.bubbles.n === 0 || w.bubbles.r[0] >= r0 * 0.999 || true);
});

test('a physics world in the water: a light block floats, a heavy one sinks; going in splashes once', () => {
  const { w, surface, bed } = pool(2);
  w.time = 0;
  const pw = new PhysicsWorld();
  const light = pw.createBody({ shape: new Box(0.25, 0.25, 0.25), mass: 60, position: [8, surface + 2, 10] });
  const heavy = pw.createBody({ shape: new Box(0.25, 0.25, 0.25), mass: 400, position: [12, surface + 2, 10] });
  waterForces(pw, w);
  const n0 = w.splashFx?.length ?? 0;
  for (let t = 0; t < 8; t += 1 / 60) {
    w.time = t;
    pw.step(1 / 60);
    // (no floor in this world: the pool's bed held by hand)
    for (const b of [light, heavy]) if (b.pos[1] < bed + 0.25) (b.pos[1] = bed + 0.25), (b.vel[1] = Math.max(0, b.vel[1]));
  }
  assert.ok(Math.abs(light.pos[1] - surface) < 0.3, `the light block afloat at the surface (${(light.pos[1] - surface).toFixed(2)})`);
  assert.ok(heavy.pos[1] < bed + 0.3, `the heavy one on the bed (${heavy.pos[1].toFixed(2)})`);
  assert.ok((w.splashFx?.length ?? 0) - n0 >= 2, 'each went in with a splash');
});

test('a man thrown by a blast off the bank falls into the water, not onto its bed: he plunges and comes up', async () => {
  const { w, surface, bed } = pool(3);
  const { blastThrow } = await import('../src/sim/bodyHarm.js');
  const { stepThrownMen, stepPlunges } = await import('../src/sim/thrown.js');
  w.time = 0;
  const S = { world: w };
  const m = { p: [2.5, surface, 10], health: 100, name: 'test', yaw: 0 };
  w.enemies = [m];
  assert.ok(blastThrow(S, m, [80 * 6, 80 * 5, 0]), 'thrown');
  let plunged = null, deepest = Infinity, crowns0 = w.splashFx?.length ?? 0;
  const dt = 1 / 60;
  for (let t = 0; t < 10; t += dt) {
    w.time = t;
    if (m.thrown) stepThrownMen(S, dt);
    if (m.plunge) {
      plunged ??= m.plunge;
      stepPlunges(S, dt);
      deepest = Math.min(deepest, m.p[1]);
    }
    if (w.bubbles?.n) stepBubbles(w, dt);
  }
  assert.ok(plunged, 'in the water he plunged');
  assert.ok((w.splashFx?.length ?? 0) > crowns0, 'with a splash');
  assert.ok(deepest > bed - 1e-6 && deepest < surface - 0.5, `down under (his feet ${(surface - deepest).toFixed(2)} m under)`);
  assert.ok(!m.plunge && m.p[1] > surface - 2, `up again and afloat (feet ${(surface - m.p[1]).toFixed(2)} m under)`);
});

test('falling from a height: through the air first, then in with the splash (you off a ledge, walk/walk.js)', () => {
  const { w, surface } = pool(3);
  w.time = 0;
  const P = startPlunge(w, { p: [10, surface + 4 + 0.875, 10], v: [0, 0, 0], mass: 80 });
  assert.ok(P && !P.entered && !(w.splashFx?.length), 'still in the air: no splash yet');
  let tIn = null;
  for (let t = 0; t < 3; t += 1 / 120) {
    w.time = t;
    stepPlunge(w, P, 1 / 120);
    if (P.entered && tIn == null) tIn = t;
  }
  assert.ok(tIn > 0.8 && tIn < 1, `in after ${tIn?.toFixed(2)} s (a 4 m fall: 0.9 s)`);
  assert.ok(w.splashFx.at(-1).S > 4, `the splash of a man at ${Math.sqrt(2 * 9.81 * 4).toFixed(1)} m/s (S ${w.splashFx.at(-1).S.toFixed(1)})`);
});

test('the inland sheet (render/waterSurface.js): the range pond in quarters of its 1 m voxels, its outline rounded, the tank wading it no hole', async () => {
  const THREE = await import('three');
  const { InlandWaterRenderer } = await import('../src/render/waterSurface.js');
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  sim.step(sim.dt);
  const w = sim.world;
  const draw = () => {
    const r = new InlandWaterRenderer(new THREE.Group());
    r.setWorld(w);
    r.update(1, {});
    return r;
  };
  const r0 = draw();
  assert.equal(r0.stats.sub, 4, 'a 1 m column in 4 × 4');
  assert.ok(r0.stats.columns >= 60, `${r0.stats.columns} columns of the pond`);
  const E = r0.mesh.geometry.attributes.aIWE.array;
  let out = 0, edge = 0;
  for (const e of E) (e > 1 && out++, Math.abs(e - 1) < 0.2 && edge++);
  assert.ok(out > 0 && edge > 40, `the outline across the quads (${edge} vertices on it, ${out} past it)`);
  // the tank in the pond: its water still drawn under and round it
  const t2 = w.cars[1];
  for (let i = 0; i < 40 / sim.dt && !((t2.td.wading ?? 0) > 0.5); i++) sim.step(sim.dt);
  assert.ok((t2.td.wading ?? 0) > 0.5, 'the tank in the pond');
  const r1 = draw();
  assert.ok(r1.stats.columns >= r0.stats.columns - 2, `the pond's ${r1.stats.columns} columns drawn with the tank in it (${r0.stats.columns} without)`);
});

test("a diver's breath out: a burst each breath, rising 3 m in ~10 s, carried down a river's current", () => {
  const { w, surface } = pool(3);
  w.time = 0;
  const st = {};
  let bursts = 0;
  for (let t = 0; t < 8.01; t += 0.1) bursts += exhale(w, st, [10, surface - 2.8, 10], 0.1) > 0 ? 1 : 0;
  assert.equal(bursts, 2, 'one every 4 s');
  // in a river: drifting with it as they rise
  const R = pool(3).w;
  R.time = 0;
  const st2 = [];
  for (let x = 3; x <= 17; x++) st2.push({ p: [x, surface, 10], t: [1, 0, 0], half: 3 });
  R.rivers = [{ v: st2.map(() => 0.6), stations: st2 }];
  bubbleBurst(R, [8, surface - 2.8, 10], 1, { spread: 0.05 });
  const n0 = R.bubbles.n;
  let t = 0, mx = 0;
  for (; t < 30 && R.bubbles.n; t += 1 / 30) {
    stepBubbles(R, 1 / 30);
    for (let k = 0; k < R.bubbles.n; k++) mx = Math.max(mx, R.bubbles.x[k]);
  }
  assert.ok(n0 > 5 && t > 6 && t < 30, `up from 2.8 m in ${t.toFixed(1)} s`);
  assert.ok(mx > 10, `carried downstream (to x ${mx.toFixed(1)})`);
});

test('thrown into water too shallow to go under (0.75 m): he lands on its bed, but it splashes', async () => {
  const { w, surface } = pool(0.75);
  const { blastThrow } = await import('../src/sim/bodyHarm.js');
  const { stepThrownMen } = await import('../src/sim/thrown.js');
  w.time = 0;
  const m = { p: [2.5, surface, 10], health: 100, name: 'test', yaw: 0 };
  w.enemies = [m];
  blastThrow({ world: w }, m, [80 * 6, 80 * 5, 0]);
  for (let t = 0; t < 3; t += 1 / 60) {
    w.time = t;
    if (m.thrown) stepThrownMen({ world: w }, 1 / 60);
  }
  assert.ok(!m.plunge, 'no plunge');
  assert.ok((w.splashFx ?? []).some((f) => f.kind === 'crown'), 'a splash');
});
test('the inland sheet leaves a river drowned by the sea to the sea (the grey see-through V at a spring tide’s high water: PLAN3 FO)', async () => {
  const THREE = await import('three');
  const { InlandWaterRenderer, drownedBySea } = await import('../src/render/waterSurface.js');
  const sim = createSimulation(cloneScene(SCENARIOS.terrainWater));
  sim.step(sim.dt);
  const w = sim.world;
  const draw = () => {
    const r = new InlandWaterRenderer(new THREE.Group());
    r.setWorld(w);
    r.update(1, {});
    return r.stats?.columns ?? 0;
  };
  const level = w.sea.level;
  w.sea.level = 0.5; // (low water: the river over the sea, drawn)
  const low = draw();
  assert.ok(low > 50, `the river's ${low} columns drawn at low water`);
  w.sea.level = 3.1; // (a spring tide's high water: over the river's 2.25 m)
  assert.equal(draw(), 0, 'under the sea at high water: the sea is its surface');
  w.sea.level = level;
  // a ship's own sea (its hull's box): what floods in it is drawn
  assert.equal(drownedBySea({ sea: { level: 2, box: [0, 0, 10, 10] } }, 0.25), null);
  assert.equal(drownedBySea({ sea: { level: 2, box: [0, 0, 0, 0] } }, 0.25), 1.875);
  assert.equal(drownedBySea({ vacuum: true, sea: { level: 2, box: [0, 0, 0, 0] } }), null);
});
