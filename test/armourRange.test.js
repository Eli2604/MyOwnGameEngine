import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { fireGun, TANK } from '../src/sim/tankDynamics.js';
import { laySolution, aimPoint } from '../src/sim/launchers.js';
import { ROUNDS, ballisticEl, ballisticSolution, dropAt } from '../src/sim/tankGun.js';
import { tracerStreak } from '../src/render/tankFx.js';
import { MAT } from '../src/sim/materials.js';
import { navGrid, planPath, wadeDepth } from '../src/ai/carDriver.js';

// The armour range (PLAN2 I; src/scenarios.js armourRange): the tank's turret and gun on their
// drives, its fire control, its rounds' flight (sim/tankGun.js), what they do to the bunker.

/** A small range like the scene's: h 1, a tank at (20, 30), a concrete bunker 70 m ahead (8 × 3 × 2 m). */
function range(tank = {}, extra = []) {
  const sim = createSimulation({
    world: { size: [140, 12, 60], h: 1, ground: 'soil' },
    weather: { windSpeed: 0 },
    objects: [
      { type: 'terrain', params: { width: 14, depth: 58, base: 0.2, surface: 'soil', moisture: 0.1, areas: [{ name: 'Berm', shape: 'rectangle', x: 0, z: 0, width: 10, depth: 56, height: 9, slope: 4, profile: 'smooth', surface: 'soil' }] }, x: 132, z: 30 },
      { type: 'tank', params: { fireAtX: 0, fireAtZ: 70, ...tank }, x: 20, z: 30, y: 'auto' },
      { type: 'wall', params: { length: 8, height: 3, thickness: 2, material: 'concrete' }, x: 90, z: 30, y: 'auto', rotation: 90 },
      ...extra,
    ],
  });
  sim.step(sim.dt);
  return sim;
}
const run = (sim, s, each) => {
  for (let k = 0; k < Math.round(s / sim.dt); k++) {
    sim.step(sim.dt);
    each?.();
  }
};
/** The bunker's standing voxels (the scene's: at x 89..91, z 26..34 in the small range). */
const standing = (w, x0, x1, z0, z1) => {
  let n = 0;
  for (let x = x0; x <= x1; x++) for (let y = 1; y < 6; y++) for (let z = z0; z <= z1; z++) {
    const i = w.voxelAt(x + 0.5, y + 0.5, z + 0.5);
    if (i >= 0 && w.mat[i] === MAT.concrete && !(w.flags[i] & 1)) n++;
  }
  return n;
};

test('the turret traverses at its drive’s rate (40°/s), not at once; the gun elevates at a few °/s', () => {
  const sim = range();
  const c = sim.world.cars[0];
  assert.equal(c.td.turret, 0);
  c.td.lay = { yaw: 1.5, el: 0.1 };
  const seen = [];
  run(sim, 3, () => seen.push([c.td.turret, c.td.gunEl]));
  const at1 = seen[Math.round(1 / sim.dt) - 1];
  // after 1 s: 40° round (not the whole 86°), the gun up 4°
  assert.ok(Math.abs(at1[0] - TANK.traverse) < 0.02, `1 s: turret ${(at1[0] * 57.3).toFixed(1)}° (40°/s)`);
  assert.ok(Math.abs(at1[1] - TANK.elevate) < 0.01, `1 s: gun ${(at1[1] * 57.3).toFixed(1)}° (4°/s)`);
  // never faster than its drive from step to step
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k][0] - seen[k - 1][0] <= TANK.traverse * sim.dt + 1e-9);
  // on the angle by 3 s, held there
  assert.ok(Math.abs(c.td.turret - 1.5) < 1e-6, `laid: ${(c.td.turret * 57.3).toFixed(1)}°`);
  assert.ok(Math.abs(c.td.gunEl - 0.1) < 1e-6, `gun laid: ${(c.td.gunEl * 57.3).toFixed(2)}°`);
});

test('the fire control: its sector watch between shots, laid on the bunker before each, the gun recoils', () => {
  const sim = range({ fireEvery: 12 });
  const c = sim.world.cars[0];
  let maxT = 0, shotAt = null, recoil = 0, rock = 0, laidAtShot = null;
  run(sim, 26, () => {
    maxT = Math.max(maxT, Math.abs(c.td.turret));
    if (c.td.fired && shotAt == null) {
      shotAt = sim.world.time;
      laidAtShot = { yaw: c.td.turret, el: c.td.gunEl };
      recoil = c.td.recoil;
    }
    rock = Math.max(rock, Math.abs(c.pitchS ?? 0));
  });
  assert.ok(shotAt != null, 'it fired');
  assert.ok(maxT > 0.5, `it watched its sector (the turret swung ${(maxT * 57.3).toFixed(0)}° off the target)`);
  // (the gun's run back: 1 when it fires, out again over 0.4 s; the step's own share of that gone)
  assert.ok(recoil > 0.4, `the gun ran back on its recoil (${recoil.toFixed(2)})`);
  assert.ok(rock > 0.005, 'the hull rocked with the shot');
  // the solution for the bunker at 70 m: hardly any elevation, straight ahead
  const L = laySolution(c, aimPoint(sim.world, c.td.target(c)), 'he');
  assert.ok(Math.abs(laidAtShot.yaw - L.yaw) < 0.002, 'laid on the bunker when it fired');
  assert.equal(c.td.fired, 2, 'every 12 s');
});

test('ballistics: the drop over the range in the elevation; HE at ~1,050 m/s, APFSDS at 1,700', () => {
  // (flat fire at 70 m: a fraction of a mrad; at 2 km the HE round needs ~5 mrad more than the rod)
  assert.ok(ballisticEl(70, 0, ROUNDS.he.v0) > 0 && ballisticEl(70, 0, ROUNDS.he.v0) < 1e-3);
  assert.ok(ballisticEl(2000, 0, ROUNDS.he.v0) - ballisticEl(2000, 0, ROUNDS.apfsds.v0) > 0.004);
  const sim = range();
  const c = sim.world.cars[0];
  const r = fireGun(sim, c, 'apfsds');
  assert.ok(Math.abs(Math.hypot(...r.round.v) - 1700) < 1);
  // a round fired up at 2° comes down again (in the berm at the end of the range): gravity
  c.td.reload = 0;
  c.td.gunEl = 0.035;
  const r2 = fireGun(sim, c, 'he');
  run(sim, 1);
  assert.ok(r2.round.shot.hitAt, 'it landed');
  assert.ok(r2.round.shot.hitAt[0] > 115 && r2.round.shot.inside, `in the berm (${r2.round.shot.hitAt.map((v) => v.toFixed(1))})`);
});

test('the firing tank’s rounds hit the bunker (the scene)', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  sim.step(sim.dt);
  const w = sim.world;
  run(sim, 17);
  const shots = (w.tankShots ?? []).filter((s) => s.tHit != null);
  assert.ok(shots.length >= 2, `${shots.length} rounds landed`);
  for (const s of shots) {
    const [x, y, z] = s.hitAt;
    // (the bunker: x 89..91, z 36..44, 1..4 m up; within 0.6 m of it)
    assert.ok(x > 88.4 && x < 91.6 && z > 35.4 && z < 45.6 && y < 4.6, `${s.kind} on the bunker (${s.hitAt.map((v) => v.toFixed(2))})`);
  }
});

test('no round leaves the world without an impact: through or past the bunker, it ends in the ground or the berm', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  sim.step(sim.dt);
  const w = sim.world;
  const c = w.cars[0];
  c.td.every = 0;
  const shot = (yaw, el, kind) => {
    c.td.lay = null;
    c.td.turret = yaw;
    c.td.gunEl = el;
    c.td.reload = 0;
    const s = fireGun(sim, c, kind).round.shot;
    run(sim, 1.2);
    return s;
  };
  // the fire control's: laid on the bunker, HE and the rod (on through it); then over its top, past
  // its ends (the range's arc: the berm across its end takes them)
  const L = laySolution(c, aimPoint(w, c.td.target(c)), 'apfsds');
  const shots = [shot(L.yaw, L.el, 'he'), shot(L.yaw, L.el, 'apfsds'), shot(0, 0.02, 'he'), shot(0, 0.024, 'apfsds'), shot(0.08, 0.002, 'he'), shot(-0.09, 0.001, 'apfsds')];
  for (const s of shots) {
    assert.ok(s.hitAt, `${s.kind} landed`);
    assert.ok(s.inside, `${s.kind} landed in the world (${s.hitAt.map((v) => v.toFixed(1))}: ${s.what})`);
  }
  for (const s of shots.slice(2)) assert.ok(s.hitAt[0] > 270, `what flew past the bunker: in the berm (${s.hitAt.map((v) => v.toFixed(1))}: ${s.what})`);
  assert.ok(!w.events.some((e) => e.type === 'roundLost'));
  // fired high over the berm it goes on beyond the range: not dropped unseen, the place it left recorded
  const hi = shot(0, 0.05, 'he');
  assert.equal(hi.what, 'beyond');
  assert.ok(Math.abs(hi.hitAt[0] - w.size[0]) < 0.01, 'left over the end of the range');
  assert.ok(w.events.some((e) => e.type === 'roundLost'));
});

test('an HE round on concrete: voxels broken out, chips and debris, the blast', () => {
  const sim = range();
  const w = sim.world, c = w.cars[0];
  const before = standing(w, 88, 92, 25, 35);
  const P = aimPoint(w, c.td.target(c));
  const L = laySolution(c, P, 'he');
  c.td.turret = L.yaw;
  c.td.gunEl = L.el;
  const ev0 = w.events.length;
  fireGun(sim, c, 'he');
  run(sim, 0.4);
  const evs = w.events.slice(ev0);
  const imp = evs.find((e) => e.type === 'shellImpact');
  assert.ok(imp, 'it burst');
  assert.equal(imp.material, 'concrete');
  assert.ok(evs.some((e) => e.type === 'explosion' && e.name === ROUNDS.he.label && e.energy === ROUNDS.he.E), 'the blast (sim/explosions.js)');
  assert.ok(standing(w, 88, 92, 25, 35) <= before - 3, `concrete broken out (${before} → ${standing(w, 88, 92, 25, 35)})`);
  assert.ok(w.debris.filter((d) => d.chip).length >= 20, 'chips of the face in the air');
  assert.ok(w.debris.some((d) => d.dust), 'the dust ring');
  assert.ok(w.tankImpacts.some((q) => q.kind === 'he'));
});

test('an APFSDS round punches through the bunker and spalls its back', () => {
  const sim = range();
  const w = sim.world, c = w.cars[0];
  const P = aimPoint(w, c.td.target(c));
  const L = laySolution(c, P, 'apfsds');
  c.td.turret = L.yaw;
  c.td.gunEl = L.el;
  const before = standing(w, 88, 92, 25, 35);
  const r = fireGun(sim, c, 'apfsds');
  let spall = false;
  run(sim, 0.6, () => (spall ||= w.debris.some((d) => d.p[0] > 91.5 && d.v[0] > 3)));
  const exit = w.tankImpacts.find((q) => q.kind === 'exit');
  assert.ok(exit && exit.p[0] > 90.5, 'out the back of it');
  assert.ok(r.round.shot.hitAt[0] > exit.p[0] + 5, `and on beyond (${r.round.shot.hitAt.map((v) => v.toFixed(1))})`);
  assert.ok(spall, 'the back face spalled off behind it');
  assert.ok(standing(w, 88, 92, 25, 35) <= before - 3, 'a hole through its 3 m');
});

test('shot at its foot, the bunker comes down over the breach after several hits', () => {
  const sim = range({ fireEvery: 6, ammo: 'HE' });
  const w = sim.world, c = w.cars[0];
  const n0 = standing(w, 88, 92, 25, 35);
  let collapse = null, shots = 0;
  run(sim, 50, () => {
    shots = c.td.fired;
    if (!collapse) {
      collapse = w.events.find((e) => e.type === 'collapse');
      if (collapse) collapse.shots = shots;
    }
  });
  const n1 = standing(w, 88, 92, 25, 35);
  assert.ok(collapse, `it came down (${n0} → ${n1} voxels standing after ${shots} rounds)`);
  assert.ok(collapse.shots <= 6, `after ${collapse.shots} rounds`);
  // the breach right through it at its foot, and nothing left over its middle (what hung over it came down)
  let over = 0;
  for (let x = 89; x <= 91; x++) for (let y = 2; y <= 3; y++) for (const z of [30]) if (w.mat[w.voxelAt(x + 0.5, y + 0.5, z + 0.5)] === MAT.concrete) over++;
  assert.equal(over, 0, 'a gap through it, nothing hanging over it (the rubble at its foot aside)');
  assert.ok(n1 < n0 * 0.75, `a quarter of it or more gone (${n0} → ${n1})`);
});

test('the scene’s cost per step, a shot and its impact in it', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  sim.step(sim.dt);
  const w = sim.world;
  const rows = [];
  let n0 = 0;
  for (let k = 0; k < Math.round(20 / sim.dt); k++) {
    const a = performance.now();
    sim.step(sim.dt);
    const ms = performance.now() - a;
    const fired = w.cars[0].td.fired > n0;
    n0 = w.cars[0].td.fired;
    rows.push({ t: w.time, ms, fired, impact: fired ? { ...(w.tankCost ?? {}) } : null });
  }
  const quiet = rows.filter((r) => !r.fired && r.t > 5).map((r) => r.ms).sort((a, b) => a - b);
  const shot = rows.filter((r) => r.fired);
  const med = quiet[Math.floor(quiet.length / 2)];
  const table = [
    ['step', 'ms'],
    ['quiet step (median)', med.toFixed(1)],
    ['quiet step (90th pct)', quiet[Math.floor(quiet.length * 0.9)].toFixed(1)],
    ...shot.map((r) => [`step with a shot (t ${r.t.toFixed(1)} s)`, r.ms.toFixed(1)]),
    ...Object.entries(shot.at(-1)?.impact ?? {}).map(([k, v]) => [`  of it, the impact: ${k}`, v.toFixed(2)]),
  ];
  console.log(table.map(([a, b]) => `| ${a.padEnd(36)} | ${String(b).padStart(7)} |`).join('\n'));
  assert.ok(shot.length >= 1, 'a shot in it');
  // the impact itself: bounded (a few ms), whatever the rest of the step costs
  const imp = Object.values(shot.at(-1).impact).reduce((s, v) => s + v, 0);
  assert.ok(imp < 60, `the impact ${imp.toFixed(1)} ms`);
  assert.ok(w.debris.filter((d) => d.chip).length <= 240, 'chips capped');
  // (the first shot's spike, 365–514 ms, was the crewed tank's crew running to look at the blast:
  // their walking grid built over the whole range. A crew at its posts does not.)
  assert.ok((sim.squads ?? []).every((s) => !s.inv), 'the crew stayed at their posts');
});

test('shot away at its foot, the bunker comes down whole (its load has no way down), toppled into rubble', () => {
  const sim = range({ fireEvery: 6, ammo: 'HE' });
  const w = sim.world;
  // (over its footprint, from its second row up: what stands of it, or of its rubble)
  const upper = () => {
    let n = 0;
    for (let x = 89; x <= 91; x++) for (let y = 2; y < 6; y++) for (let z = 26; z <= 34; z++) if (w.mat[w.voxelAt(x + 0.5, y + 0.5, z + 0.5)] === MAT.concrete) n++;
    return n;
  };
  const u0 = upper();
  let whole = null;
  // (nine or ten rounds: its foot shot away at ~47-53 s, as the rounds spread over it)
  run(sim, 62, () => (whole ??= w.events.find((e) => e.type === 'collapse' && e.whole)));
  assert.ok(whole, 'it came down whole');
  assert.ok(/foot|tips/.test(whole.name), whole.name);
  const u1 = upper();
  assert.ok(u1 < u0 * 0.5, `toppled: over its footprint ${u0} → ${u1} voxels`);
});

test('the lay counts the drag: at 2 km the HE round lands on its point (the drag-free arc falls metres short)', () => {
  const R = 2000;
  const flat = ballisticEl(R, 0, ROUNDS.he.v0);
  const S = ballisticSolution(R, 0, 'he');
  assert.ok(Math.abs(dropAt(R, S.el, 'he').y) < 0.05, `on it (${dropAt(R, S.el, 'he').y.toFixed(3)} m)`);
  assert.ok(dropAt(R, flat, 'he').y < -2, `the drag-free arc short by ${(-dropAt(R, flat, 'he').y).toFixed(1)} m`);
  assert.ok(S.el - flat > 0.001 && S.tof > R / ROUNDS.he.v0, 'a little higher, and longer in the air');
  // at 70 m the two agree (the range's bunker)
  assert.ok(Math.abs(ballisticSolution(70, 0, 'he').el - ballisticEl(70, 0, ROUNDS.he.v0)) < 5e-5);
});

test('the tracer flies with the round (its head where the round is, a streak behind it), not drawn once it has struck', () => {
  const sim = range();
  const w = sim.world, c = w.cars[0];
  c.td.gunEl = 0.002;
  const r = fireGun(sim, c, 'he');
  sim.step(1 / 60);
  const s = r.round.shot;
  assert.equal(s.hitAt, null, 'in flight still');
  const { head, tail } = tracerStreak(s.path, 1050 * 0.05);
  assert.ok(head[0] > c.x + 15 && head[0] < 90, `its head out along the range (${head[0].toFixed(1)})`);
  assert.ok(Math.hypot(head[0] - tail[0], head[2] - tail[2]) <= 1050 * 0.05 + 1e-6, 'a streak behind it');
});

test('the driving tank’s lap (PLAN3 DC): it crushes the car, flattens the crates and drums, snaps the sapling and wades the pond', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  sim.step(sim.dt);
  const w = sim.world;
  const t2 = w.cars[1];
  const car = w.cars.find((c) => !c.spec.tracked && !c.rl && c.spec.L < 6);
  let wade = 0;
  // (44 s: since PLAN3 HI it breaks its way through the range house's walls, ~3 s at a crawl, where it rode up over them
  // 3.6 m high; what is thin, cloth, frames, rubble of tiles, it crushes and does not climb: sim/tankCrush.js crushable)
  run(sim, 44, () => (wade = Math.max(wade, t2.td.wading ?? 0)));
  assert.ok(car?.crushed?.flat > 0.5, 'the car crushed flat');
  assert.ok(w.loose.filter((o) => o.broken).length >= 6, `${w.loose.filter((o) => o.broken).length} of ${w.loose.length} crates and drums flattened`);
  assert.ok(wade > 0.3, `it waded the pond (${wade.toFixed(2)} m)`);
  assert.ok(w.trees.some((t) => t.fall), 'the sapling snapped');
});

test('the range as a driver sees it (PLAN3 DI): the meadow is ground, the pond waded by what can wade it, the tank on round its lap', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  sim.step(sim.dt);
  const w = sim.world;
  const G = navGrid(w);
  const cell = (x, z) => Math.floor(x / G.cs) + G.nx * Math.floor(z / G.cs);
  // (the meadow laid in the world's ground layer is grass from the floor up: ground, not air; it was
  // no way at all, and a route from the firing lane ended at its edge)
  for (const [x, z] of [[50, 87], [30, 20], [125, 55]]) assert.equal(G.ok[cell(x, z)], 1, `the meadow at (${x}, ${z}) is ground`);
  const mid = cell(90, 87);
  assert.ok(G.depth[mid] > 0.8 && G.depth[mid] < 1.2, `the pond ${G.depth[mid].toFixed(2)} m deep in its middle`);
  assert.ok(Math.abs(G.height[mid] - 2) < 0.1, `driven on its bed (${G.height[mid]})`);
  const t2 = w.cars[1];
  assert.equal(wadeDepth(t2), 1.2);
  // into the pond's middle: the tank there, a jeep (0.5 m) only to the edge of what it can wade; a
  // car's way across it round it, the tank's no longer than the jeep's
  const inPond = (path) => path.some((p) => G.depth[cell(p[0], p[2])] > 0.5);
  const to = (wade, a, b) => planPath(G, a, b, { wade });
  const jeepWade = wadeDepth({ spec: { heavy: true, L: 4.2 } });
  assert.equal(jeepWade, 0.5);
  const tk = to(1.2, [112, 1, 87], [90, 1, 87]), jp = to(jeepWade, [112, 1, 87], [90, 1, 87]);
  assert.ok(Math.hypot(tk.at(-1)[0] - 90, tk.at(-1)[2] - 87) < 2, 'the tank to the middle');
  assert.ok(inPond(tk), 'through the water');
  assert.ok(Math.hypot(jp.at(-1)[0] - 90, jp.at(-1)[2] - 87) > 3 && !inPond(jp), 'the jeep short of it, out of the deep water');
  const across = (wade) => to(wade, [104, 1, 87], [76, 1, 87]);
  assert.ok(!inPond(across(jeepWade)), 'a jeep round it');
  // round its lap: through the pond, never standing still for long (in the browser it stood at
  // (106.7, 38.5) for good: no stuck for a tank, which keeps no `running`)
  let wade = 0, still = 0, stillMax = 0, last = [t2.x, t2.z], from = t2.lap.i;
  run(sim, 75, () => {
    wade = Math.max(wade, t2.td.wading ?? 0);
    const d = Math.hypot(t2.x - last[0], t2.z - last[1]);
    last = [t2.x, t2.z];
    still = d < 0.02 ? still + sim.dt : 0;
    stillMax = Math.max(stillMax, still);
  });
  assert.ok(wade > 0.4, `it waded the pond (${wade.toFixed(2)} m)`);
  assert.ok(stillMax < 4, `never stood still long (${stillMax.toFixed(1)} s)`);
  assert.ok(t2.lap.i - from >= 8, `round its lap (${t2.lap.i - from} waypoints)`);
});
