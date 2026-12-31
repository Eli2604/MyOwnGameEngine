// FEAT-363 (WP-BREAK1): one failure rule for sheets and voxels (sim/failure.js; its numbers src/files/rules/failure.json):
// a man runs through a plasterboard wall and is stopped by it at a walk; a rifle round goes through plaster and not
// through brick; a ram cracks brick only past its work; a curtain and a plaster sheet pressed alike fail alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_FALLING } from '../src/sim/world.js';
import { FAILURE, failureOf, clothFailure, clothLine, lineStrength, sheetWork, voxelWork, steelEquivalent, perforates, isSheet, wetShare, studShareAt } from '../src/sim/failure.js';
import { ramStructure, breakWork, bargeThrough, tensileOf, RAM_WORK, bargeBlocked, bargeSlowK, canBarge, rammableAt } from '../src/sim/crush.js';
import { vehicleRam, ramFace } from '../src/sim/vehicleForces.js';
import { planBreach } from '../src/ai/dragonWalls.js';
import { deriveWeather } from '../src/sim/weather.js';
import { startEngine, setMode } from '../src/sim/carPhysics.js';
import { houseFileFor } from '../src/world/gen/building/houseGenerator.js';
import { rigTear, rigPress, sheetStrength } from '../src/sim/rigForceSinks.js';
import { contactRim, answerSheet } from '../src/sim/rigForces.js';
import { makeCloth, CLOTHS } from '../src/sim/lines.js';
import { bulletHole, raySolid, BALLISTICS } from '../src/sim/wounds.js';
import { BALLISTIC } from '../src/sim/ballistics.js';
import { munition, penetrationIn, goesThrough } from '../src/rig/munitions.js';

/** A yard (h 0.1 m) with one wall across x = 5, 4 m long along z, 2.4 m high. */
const yard = (thickness, material = 'plaster', h = 0.1) =>
  createSimulation({ world: { size: [10, 4, 8], h, ground: 'soil' }, objects: [{ type: 'wall', params: { length: 4, height: 2.4, thickness, material }, x: 5, z: 4, rotation: 90 }], noFire: true });
const wallCells = (w, name) => {
  let n = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (MATERIALS[w.mat[i]]?.name === name && !(w.flags[i] & F_FALLING)) n++;
  }
  return n;
};
const runner = (w) => ({ p: [4.6, 0.1, 4], name: 'Runner' });

test('the rule’s numbers: one source for voxels and cloth; crush’s breakWork is the rule’s voxel work', () => {
  const sim = yard(0.4, 'brick', 0.4);
  const w = sim.world;
  const i = w.voxelAt(5, 1.2, 4);
  const B = failureOf('brick');
  assert.equal(B.tensile, 2e6, 'brick: a tenth of its 20 MPa');
  assert.equal(failureOf('pine').tensile, 0.5 * 40e6, 'wood: half');
  assert.equal(tensileOf(MATERIALS[w.mat[i]]), B.tensile);
  assert.equal(RAM_WORK, FAILURE.workStrain);
  assert.equal(breakWork(w, i), voxelWork(B, w.h, 1), 'breakWork = σt · h³ · fill · ε');
  // a cloth as a sheet of the rule: its line strength is its own (CLOTHS), its tensile that over its thickness
  const C = clothFailure(CLOTHS.cotton);
  assert.ok(Math.abs(lineStrength(C, C.thickness) - CLOTHS.cotton.strength) < 1e-6, 'σt · t = its strength');
  assert.ok(C.tensile > 3e7 && C.tensile < 1e8, `cotton ~${(C.tensile / 1e6).toFixed(0)} MPa`);
  assert.equal(clothLine(CLOTHS.silk, 1), CLOTHS.silk.strength * (1 + CLOTHS.silk.wetStrength));
});

test('a man running into a 12.5 mm plasterboard or a 2 cm plaster wall goes through, a hole his size; at a walk he is stopped', () => {
  for (const t of [0.0125, 0.02]) {
    const sim = yard(t);
    const w = sim.world;
    assert.ok(isSheet(w, w.voxelAt(5, 1.2, 4)), `${t * 1000} mm of plaster is a sheet`);
    const before = wallCells(w, 'plaster');
    const r = bargeThrough(sim, runner(w), [1, 0], 5);
    assert.ok(r.through && r.sheet, `through at 5 m/s (${JSON.stringify(r)})`);
    const holed = before - wallCells(w, 'plaster');
    // his outline 0.5 × 1.7 m at 0.1 m: ~85–110 cells
    assert.ok(holed >= 70 && holed <= 130, `a hole about his size (${holed} cells)`);
    assert.ok(r.v < 5 && r.v > 3.5, `he loses speed by the wall’s work (${r.v.toFixed(2)} m/s)`);
    const W = sheetWork(failureOf('plaster'), t, 2 * (0.5 + 1.7));
    assert.ok(Math.abs(r.used - W) / W < 0.15, `the wall took its punch-through work (${r.used.toFixed(0)} J of ~${W.toFixed(0)})`);
    assert.ok(w.events.some((e) => e.type === 'wallBroken' && e.through), 'heard as a wall broken');
    // a walk: stopped, the wall cracked, nothing broken out
    const s2 = yard(t);
    const n2 = wallCells(s2.world, 'plaster');
    const k = bargeThrough(s2, runner(s2.world), [1, 0], 1.4);
    assert.ok(!k.through && k.v === 0 && k.broke === 0, 'a walk is stopped');
    assert.equal(wallCells(s2.world, 'plaster'), n2, 'nothing broken out at a walk');
  }
  // the thicker one takes more of him
  const a = bargeThrough(yard(0.0125), { p: [4.6, 0.1, 4] }, [1, 0], 5);
  const b = bargeThrough(yard(0.02), { p: [4.6, 0.1, 4] }, [1, 0], 5);
  assert.ok(b.used > a.used && b.v < a.v, 'a thicker wall slows him more');
  // a brick wall (23 cm) stops him whole: nothing broken
  const sim = yard(0.23, 'brick');
  const n = wallCells(sim.world, 'brick');
  const r = bargeThrough(sim, runner(sim.world), [1, 0], 6);
  assert.ok(!r.through && !r.sheet && r.v === 0, 'a brick wall stops him');
  assert.equal(wallCells(sim.world, 'brick'), n);
});

test('a rifle round: through a 2 cm plaster wall and a board, a chipped hole that does not go through 23 cm of brick', () => {
  const rifle = munition('firearms#rifle/rifle');
  assert.ok(goesThrough(rifle, 'plaster', 0.02).through, 'plaster: through');
  assert.ok(goesThrough(rifle, 'pine', 0.05).through, 'a board: through');
  assert.ok(!goesThrough(rifle, 'brick', 0.23).through, 'brick 23 cm: not through');
  assert.ok(goesThrough(rifle, 'steel', 0.004).through && !goesThrough(rifle, 'steel', 0.012).through, 'armour as before (10 mm at the muzzle)');
  assert.equal(penetrationIn(rifle, 'steel'), 10);
  assert.ok(Math.abs(steelEquivalent('brick') - 2.4e5 / 2.2e4) < 1e-9, 'by their resistances (sim/ballistics.js R)');
  assert.ok(perforates(10, 'brick', 0.05).through && !perforates(10, 'brick', 0.2).through);
  // in the world: the round through the plaster sheet, stopped in the brick (its pit decal, no exit)
  for (const [t, mat, out] of [[0.02, 'plaster', 'penetrate'], [0.23, 'brick', 'embed']]) {
    const sim = yard(t, mat);
    const w = sim.world;
    const hit = raySolid(w, [3, 1.2, 4.03], [1, 0, 0], 4);
    assert.ok(hit && MATERIALS[w.mat[hit.i]].name === mat);
    const r = bulletHole(sim, hit, 'hole', { dir: [1, 0, 0], weapon: 'rifle' });
    const got = r?.outcome ?? 'embed';
    assert.equal(got, out, `${mat}: ${got}`);
    assert.ok(w.decals?.length > 0, 'a hole where it struck');
  }
});

test('a ram cracks brick below its work and breaks it out above (the existing crush path)', () => {
  const sim = yard(0.4, 'brick', 0.4);
  const w = sim.world;
  const one = breakWork(w, w.voxelAt(5, 1.2, 4));
  const low = ramStructure(sim, [4.6, 1.2, 4], [1, 0, 0], one * 0.6, { width: 0.4, height: 0.4, depth: 0.6 });
  assert.equal(low.broke, 0, 'under its work: nothing breaks out');
  assert.equal(low.cracked, 1, 'it cracks');
  const high = ramStructure(sim, [4.6, 1.2, 4], [1, 0, 0], one * 3, { width: 0.4, height: 0.4, depth: 0.6 });
  assert.ok(high.broke >= 1, `over it: broken out (${high.broke})`);
});

test('cloth and crush agree at their boundary: a curtain and a plaster sheet of the same line strength fail under the same push', () => {
  // a plaster sheet of t with σt · t = cotton's strength: the same line strength as a cotton curtain
  const t = CLOTHS.cotton.strength / failureOf('plaster').tensile; // 15 mm
  const body = { shape: 'box', size: [0.4, 0.5, 0.25] };
  const rim = contactRim(body);
  const cap = CLOTHS.cotton.strength * rim; // N
  for (const [k, breaks] of [[0.95, false], [1.05, true]]) {
    const F = cap * k;
    // the curtain
    const N = makeCloth({ material: 'cotton', width: 2, height: 2, pinTop: 'all' });
    const c = Math.floor(N.rows / 2) * N.cols + Math.floor(N.cols / 2);
    const cl = rigTear(N, body, F, [N.x[c * 3], N.x[c * 3 + 1], N.x[c * 3 + 2]]);
    // the plaster sheet
    const sim = yard(t);
    const n0 = wallCells(sim.world, 'plaster');
    const sh = rigPress(sim, body, 1, [4.85, 1.2, 4], [1, 0, 0], F);
    assert.ok(sh.sheet, 'a sheet met');
    assert.ok(Math.abs(sh.strength - sheetStrength(N)) / sheetStrength(N) < 1e-6, `the same line strength (${sh.strength.toFixed(0)} N/m)`);
    assert.ok(Math.abs(sh.q - cl.q) < 1e-6, 'the same line load');
    assert.equal(!cl.held, breaks, `the curtain at ${k}×: ${cl.held ? 'held' : 'torn'}`);
    assert.equal(sh.tears, breaks, `the plaster at ${k}×`);
    assert.equal(wallCells(sim.world, 'plaster') < n0, breaks, 'punched out only when it fails');
    assert.equal(answerSheet(F, rim, CLOTHS.cotton.strength).tears, breaks, 'rigForces answerSheet is the rule’s');
  }
});

test('in the world: a wall runner barging (library/models/wallRunner.json move barge) runs through a plasterboard wall, a walker is stopped', () => {
  for (const [speed, through] of [[5, true], [1.4, false]]) {
    const sim = createSimulation({
      world: { size: [12, 4, 8], h: 0.1, ground: 'soil' },
      objects: [
        { type: 'wall', params: { length: 4, height: 2.4, thickness: 0.0125, material: 'plaster' }, x: 7, z: 4, rotation: 90 },
        { type: 'wallRunner', params: { move: 'barge', heading: 90, speed, delay: 0.2, every: 30 }, x: 2, z: 4 },
      ],
      noFire: true,
    });
    const w = sim.world;
    const m = w.enemies.find((e) => e.wallRunner);
    const n0 = wallCells(w, 'plaster');
    for (let k = 0; k < 200 && !m.wallRunner.broke && !m.wallRunner.stopped; k++) sim.step(0.05);
    assert.equal(!!m.wallRunner.broke, through, `at ${speed} m/s: ${m.wallRunner.broke ? 'through' : 'stopped'}`);
    assert.equal(wallCells(w, 'plaster') < n0, through);
    if (through) {
      for (let k = 0; k < 20; k++) sim.step(0.05);
      assert.ok(m.p[0] > 7.2, `he is on the far side (x ${m.p[0].toFixed(2)})`);
    }
  }
});

test('the breakWalls scene: the runner through the plasterboard, the walker stopped, the rifle through plaster and not through brick', async () => {
  const { SCENARIOS, cloneScene } = await import('./scenes.js');
  const sim = createSimulation(cloneScene(SCENARIOS.breakWalls));
  const w = sim.world;
  const seen = [];
  for (let k = 0; k < 240; k++) {
    sim.step(0.05);
    for (const e of w.events) if (e.type === 'bulletImpact') seen.push(`${e.material}:${e.outcome}`);
  }
  const [run, walk] = w.enemies.filter((e) => e.wallRunner).sort((a, b) => b.wallRunner.speed - a.wallRunner.speed);
  assert.ok(run.wallRunner.broke >= 1, 'the runner went through');
  assert.ok(!walk.wallRunner.broke && walk.wallRunner.stopped >= 1, 'the walker was stopped');
  assert.ok(seen.includes('plaster:penetrate'), 'through the plaster');
  assert.ok(seen.includes('brick:embed') && !seen.includes('brick:penetrate'), 'into the brick, never through');
});

// ---- stage 2 (WP-BREAK2): the AI's and the player's barge, the rams' whole front, panes and sheet metal

test('the AI running into a plasterboard wall goes through it (a hole, the event, slower a moment); walking, he stops at it', () => {
  for (const [v, through] of [[2.6, true], [1.3, false]]) {
    const sim = yard(0.0125);
    const w = sim.world;
    const n0 = wallCells(w, 'plaster');
    const e = { p: [3.5, 0.1, 4], name: 'Guard', route: [[7, 0.1, 4]] };
    let heard = 0, slowed = false;
    for (let k = 0; k < 80; k++) {
      w.events.length = 0;
      sim.ai.move(e, 0.05, v);
      w.time += 0.05;
      heard += w.events.filter((x) => x.type === 'wallBroken' && x.through).length;
      slowed ||= bargeSlowK(e, w.time) < 1;
    }
    assert.equal(e.p[0] > 6, through, `at ${v} m/s: x ${e.p[0].toFixed(2)}`);
    assert.equal(wallCells(w, 'plaster') < n0, through, through ? 'a hole' : 'the wall untouched (a walker does not shoulder it)');
    assert.equal(heard, through ? 1 : 0, 'heard once');
    assert.equal(slowed, through, 'slower by its work a moment');
  }
  // his plan of a flight: through a wall he can shoulder at a run, not through one he cannot
  const w = yard(0.0125).world, i = w.voxelAt(5, 1.2, 4);
  assert.ok(canBarge(w, i, 80, 2.6) && !canBarge(w, i, 80, 1.3));
  const w2 = yard(0.02).world;
  assert.ok(!canBarge(w2, w2.voxelAt(5, 1.2, 4), 80, 2.6) && canBarge(w2, w2.voxelAt(5, 1.2, 4), 80, 5), '2 cm of plaster only at a sprint');
});

test('the player’s barge (sim/crush.js bargeBlocked): not at a walk; at a sprint with his kit the plasterboard cracks, the second shove goes through', () => {
  const sim = yard(0.0125);
  const w = sim.world;
  const me = { name: 'you', p: [4.6, 0.1, 4], mass: 95 };
  assert.equal(bargeBlocked(sim, me, [1, 0], 1.2), null, 'a walk: no shove');
  const a = bargeBlocked(sim, me, [1, 0], 2.2);
  assert.ok(a.sheet && !a.through, `95 kg at 2.2 m/s (184 J of 198): cracked (${JSON.stringify(a)})`);
  assert.equal(bargeBlocked(sim, me, [1, 0], 2.2), null, 'not again at once');
  w.time += 0.7;
  const b = bargeBlocked(sim, me, [1, 0], 2.2);
  assert.ok(b.through, 'the second shove: through (the work done counted)');
  assert.ok(bargeSlowK(me, w.time) < 1 && bargeSlowK(me, w.time + 1) === 1, 'slowed a moment');
});

test('panes and sheet metal by the same rule: glass brittle (a walk holds, a run bursts it), sheet metal tough (a man stopped, a ram through)', () => {
  const G = failureOf('glass'), S = failureOf('steel'), P = failureOf('plaster'), W = failureOf('pine');
  assert.deepEqual([G.kind, P.kind, W.kind, S.kind], ['glass', 'brittle', 'tough', 'tough']);
  assert.equal(S.tensile, 250e6, 'a metal tears at its whole strength');
  assert.ok(sheetWork(W, 0.02, 4.4) > sheetWork({ ...W, sheetStrain: FAILURE.kinds.brittle.workStrain, band: FAILURE.kinds.brittle.band }, 0.02, 4.4), 'a board takes more than if it crumbled');
  // a 4 mm pane: walked into, it holds; run into, it bursts and falls
  for (const [v, through] of [[1.4, false], [2.6, true]]) {
    const sim = yard(0.004, 'glass');
    const w = sim.world;
    assert.ok(isSheet(w, w.voxelAt(5, 1.2, 4)), 'a pane is a sheet');
    const r = bargeThrough(sim, runner(w), [1, 0], v);
    assert.equal(r.through, through, `glass at ${v} m/s`);
    if (through) assert.ok(w.flags[w.voxelAt(5, 1.2, 4)] & F_FALLING, 'its glass falls');
  }
  // 1 mm of steel: a sheet a ram can break (not a vehicle's own); a man is stopped by it
  const sim = yard(0.001, 'steel');
  const w = sim.world, i = w.voxelAt(5, 1.2, 4);
  assert.ok(isSheet(w, i) && rammableAt(w, i));
  assert.ok(!bargeThrough(sim, runner(w), [1, 0], 6).through, 'a man runs into a steel sheet and is stopped');
  const need = sheetWork(S, 0.001, 2 * (1.6 + 0.7));
  const lo = ramStructure(sim, [4.8, 1.2, 4], [1, 0, 0], need * 0.8, { width: 1.6, height: 0.7, depth: 0.4 });
  assert.ok(lo.sheet && !lo.sheet.through && lo.broke === 0, 'under its work: bent, not through');
  const hi = ramStructure(yard(0.001, 'steel'), [4.8, 1.2, 4], [1, 0, 0], need * 1.5, { width: 1.6, height: 0.7, depth: 0.4 });
  assert.ok(hi.sheet?.through && hi.broke > 50, `over it: torn through (${hi.broke})`);
  // a thick steel plate is still not rammed
  const plate = yard(0.3, 'steel', 0.1).world;
  assert.ok(!rammableAt(plate, plate.voxelAt(5, 1.2, 4)));
});

test('a vehicle’s ram on a sheet punches its whole front (bumper to roof, its width and the band round it), not the bumper’s strip', () => {
  const C = vehicleRam(false).contact;
  const S = { W: 1.8, L: 4.2, H: 1.45 };
  const F = ramFace(C, S, true);
  const p = [4.9, 0.1 + 0.2 + (F.hi - F.lo) / 2, 4];
  const strip = ramStructure(yard(0.0125), p, [1, 0, 0], 5e4, { width: F.width, height: F.hi - F.lo, depth: 0.4 });
  const whole = ramStructure(yard(0.0125), p, [1, 0, 0], 5e4, { width: F.width, height: F.hi - F.lo, depth: 0.4, outline: F.outline });
  assert.ok(strip.sheet.through && whole.sheet.through);
  const want = (F.outline.width + 2 * F.outline.margin) * (F.outline.height + 2 * F.outline.margin) / 0.01;
  assert.ok(whole.broke > strip.broke * 1.8 && Math.abs(whole.broke - want) / want < 0.3, `its front: ${whole.broke} cells (~${want.toFixed(0)}; the strip ${strip.broke})`);
  assert.ok(whole.sheet.rim > strip.sheet.rim, 'the rim its outline’s');
  // in the world: a car through a glass wall (a shop front) goes on through it
  const sim = createSimulation({ weather: { windSpeed: 0 }, noFire: true, world: { size: [50, 5, 14], h: 0.25, ground: 'soil' },
    objects: [{ type: 'car', params: {}, x: 8, z: 7, rotation: 0 }, { type: 'wall', params: { length: 6, height: 2.4, thickness: 0.006, material: 'glass' }, x: 30, z: 7, y: 'auto', rotation: 90 }] });
  sim.step(sim.dt);
  const D = deriveWeather(sim.weather), c = sim.world.cars[0];
  for (let t = 0; t < 7; t += 1 / 60) {
    c.player = true;
    if (!c.running) startEngine(c);
    setMode(c, 'D');
    c.input = { throttle: 1, brake: 0, steer: 0 };
    sim.motionStep(1 / 60, D);
    sim.world.time += 1 / 60;
  }
  assert.ok(c.x > 34, `the car went on through the pane (x ${c.x.toFixed(1)})`);
});

test('a dragon charges a board it can punch out whole (not its fire), and goes through it', () => {
  const scene = (thickness, route = '') => createSimulation({ world: { size: [48, 10, 30], h: 0.4, ground: 'soil' }, noFire: true, objects: [
    { type: 'dragon', params: { length: 9, route, start: route ? 'route' : 'rest' }, x: 8, z: 15, rotation: 90 },
    { type: 'wall', params: { length: 10, height: 3.2, thickness, material: 'wood' }, x: 30, z: 15, rotation: 90 },
  ] });
  const p = [34, 0.4, 15], prey = { kind: 'enemy', ref: { p }, p, head: [34, 2, 15], seen: false, lastSeen: 0 };
  for (const [t, kind] of [[0.02, 'charge'], [0.4, 'burn']]) {
    const sim = scene(t);
    const w = sim.world, d = w.dragons[0];
    sim.step(0.05);
    d.p[0] = 20;
    d.crouch = 0;
    const ai = sim.dragonAI ?? Object.values(sim).find((x) => x?.constructor?.name === 'DragonAI');
    assert.equal(planBreach(ai, d, w, prey)?.kind, kind, `${t * 100} cm of wood`);
  }
  const sim = scene(0.02, '30,15 charge');
  const d = sim.world.dragons[0];
  for (let k = 0; k < 400 && !d.rams; k++) sim.step(0.05);
  assert.ok(d.lastRam?.through && d.lastRam.broke >= 16, `through the board, a hole its chest’s size (${JSON.stringify(d.lastRam)})`);
});

test('a generated house’s thin parts are sheets of the rule at 10 cm: its panes, door leaves, boards, tiles', async () => {
  const file = await houseFileFor({ width: 7, depth: 5, storeys: 1, wallMaterial: 'brick', wallThickness: 0.25, furnished: false });
  const sim = createSimulation({ noFire: true, world: { size: [12, 6, 10], h: 0.1, ground: 'soil' }, objects: [{ type: 'house', params: { file }, x: 6, z: 5, y: 'auto' }] });
  const w = sim.world;
  const by = {};
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    const o = (by[MATERIALS[w.mat[i]].name] ??= { n: 0, sheet: 0 });
    o.n++;
    if (isSheet(w, i)) o.sheet++;
  }
  assert.equal(by.glass.sheet, by.glass.n, 'every pane');
  for (const m of ['wood', 'tiles']) assert.ok(by[m].sheet / by[m].n > 0.95, `${m}: ${by[m].sheet} of ${by[m].n}`);
  assert.ok(by.brick.sheet / by.brick.n < 0.01, 'its brick walls are not');
});

test('the breakThrough scene: the guard on his running patrol shoulders through the plasterboard and back through his hole', async () => {
  const { SCENARIOS, cloneScene } = await import('./scenes.js');
  const sim = createSimulation(cloneScene(SCENARIOS.breakThrough));
  const w = sim.world;
  const g = w.enemies[0];
  let through = 0, far = 0;
  for (let k = 0; k < 300; k++) {
    const n = w.events.length;
    sim.step(0.05);
    through += w.events.slice(n).filter((e) => e.type === 'wallBroken' && e.through).length;
    far = Math.max(far, g.p[0]);
  }
  assert.equal(through, 1, 'through once, then by his hole');
  assert.ok(far > 13, `on past the wall (x ${far.toFixed(1)})`);
  assert.ok(g.p[0] < 12, 'and back through it');
});

// ---- stage 3 (WP-BREAK3)

test('the buildings’ partitions are stud walls: two 12.5 mm plasterboard skins, each a sheet of the rule (furnished house, office)', () => {
  for (const [type, size] of [['furnishedHouse', [14, 8, 12]], ['officeBlock', [28, 10, 18]]])
    for (const h of [0.1, 0.25]) {
      const sim = createSimulation({ noFire: true, world: { size, h, ground: 'soil' }, objects: [{ type, params: { furnished: false }, x: size[0] / 2, z: size[2] / 2, y: 'auto' }] });
      const w = sim.world;
      let n = 0, sheet = 0, t = 0;
      for (let k = 0; k < w.solidCount; k++) {
        const i = w.solids[k];
        if (MATERIALS[w.mat[i]].name !== 'plaster') continue;
        n++;
        if (isSheet(w, i)) sheet++;
        t += h * w.dens[i];
      }
      assert.ok(n > 100 && sheet === n, `${type} at ${h} m: every plaster voxel a sheet (${sheet} of ${n})`);
      // (a skin 12.5 mm; at 25 cm both skins of a 15 cm partition share a cell: 25 mm; the 1.2 cm ceiling in the house;
      // stage 4: the studs' weight in the skins where the gap has no voxel of its own, models/meshVoxels.js layStuds)
      assert.ok(t / n < 0.035, `${type} at ${h} m: ${((t / n) * 1000).toFixed(1)} mm a cell`);
    }
});

test('a car through plasterboard goes on: the hole’s pieces and its foot do not stop it a metre in (10 and 25 cm grids)', () => {
  for (const h of [0.1, 0.25]) {
    const sim = createSimulation({ weather: { windSpeed: 0 }, noFire: true, world: { size: [50, 5, 14], h, ground: 'soil' },
      objects: [{ type: 'car', params: {}, x: 8, z: 7, rotation: 0 }, { type: 'wall', params: { length: 6, height: 2.4, thickness: 0.0125, material: 'plaster' }, x: 30, z: 7, y: 'auto', rotation: 90 }] });
    sim.step(sim.dt);
    const D = deriveWeather(sim.weather), c = sim.world.cars[0];
    for (let t = 0; t < 6; t += 1 / 60) {
      c.player = true;
      if (!c.running) startEngine(c);
      setMode(c, 'D');
      c.input = { throttle: 1, brake: 0, steer: 0 };
      sim.motionStep(1 / 60, D);
      sim.world.time += 1 / 60;
    }
    assert.ok(c.x > 40, `at ${h} m: on through the plasterboard (x ${c.x.toFixed(1)}; the wall at 30)`);
  }
});

test('a thin wall is drawn at its thickness, its torn edge round a hole (render/thinVoxels.js); a block filled at a share is a cube', async () => {
  const { thinCell } = await import('../src/render/thinVoxels.js');
  const sim = yard(0.0125);
  const w = sim.world;
  const cells = [];
  for (let k = 0; k < w.solidCount; k++) if (MATERIALS[w.mat[w.solids[k]]].name === 'plaster') cells.push(w.solids[k]);
  const T = cells.map((i) => thinCell(w, i, { s: [1, 1, 1], o: [0, 0, 0] }));
  assert.ok(T.every((t) => t && t.axis === 0 && Math.abs(t.s[0] - 0.125) < 0.01), 'every cell a 12.5 mm slab across x');
  assert.ok(T.every((t) => !t.torn), 'none torn yet');
  // a man through it: the cells round his hole torn, drawn short of it on its side
  const r = bargeThrough(sim, { p: [4.6, 0.1, 4], mass: 80 }, [1, 0, 0], 5);
  assert.ok(r.through, 'through');
  const torn = [];
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    const t = MATERIALS[w.mat[i]]?.name === 'plaster' && thinCell(w, i);
    if (t?.torn) torn.push(t);
  }
  assert.ok(torn.length > 10 && torn.every((t) => t.s[1] < 1 || t.s[2] < 1), `${torn.length} cells torn round the hole, ragged`);
  // a kitchen unit's block (wood at 0.3 of its mass) is no sheet to draw thin; the furnished house's skins lie on their faces
  const H = createSimulation({ noFire: true, world: { size: [14, 8, 12], h: 0.1, ground: 'soil' }, objects: [{ type: 'furnishedHouse', params: { furnished: false }, x: 7, z: 6, y: 'auto' }] });
  const hw = H.world;
  let units = 0, unitsThin = 0, skins = 0, skinsOut = 0;
  for (let k = 0; k < hw.solidCount; k++) {
    const i = hw.solids[k];
    const name = MATERIALS[hw.mat[i]].name;
    const t = thinCell(hw, i);
    // (the units downstairs: the floor boards upstairs are 3 cm, a sheet)
    if (name === 'wood' && Math.abs(hw.dens[i] - 0.3) < 0.01 && hw.coords(i)[1] * hw.h < 1.5) (units++, t && unitsThin++);
    if (name === 'plaster' && t && t.axis !== 1) (skins++, t.o[t.axis] !== 0 && skinsOut++);
  }
  assert.ok(units > 50 && unitsThin / units < 0.1, `the kitchen units cubes (${unitsThin} of ${units} thin)`);
  assert.ok(skins > 1000 && skinsOut / skins > 0.3, `the partitions' skins drawn thin, many on their outer faces (${skinsOut} of ${skins})`);
});

test('a round’s hole at its calibre; stopped most of the way through brick, a cone chipped off the far side (spall)', () => {
  const holeOf = (t, weapon) => {
    const sim = yard(t, 'brick');
    const w = sim.world;
    const hit = raySolid(w, [3, 1.2, 4.03], [1, 0, 0], 4);
    const n0 = w.events.length;
    bulletHole(sim, hit, 'hole', { dir: [1, 0, 0], weapon });
    return { decals: w.decals, spall: w.events.slice(n0).filter((e) => e.type === 'spall') };
  };
  const rifle = holeOf(0.23, 'rifle'), pistol = holeOf(0.23, 'pistol');
  assert.ok(Math.abs(rifle.decals[0].r / pistol.decals[0].r - 0.00556 / 0.009) < 0.15, `by calibre (${rifle.decals[0].r.toFixed(3)} and ${pistol.decals[0].r.toFixed(3)} m)`);
  assert.equal(rifle.spall.length, 0, '23 cm of brick: a pit, no spall');
  const half = holeOf(0.115, 'rifle');
  assert.equal(half.spall.length, 1, 'half a brick: spalled');
  const chip = half.decals.find((d) => d.kind === 'chip' && d.p[0] > 5);
  assert.ok(chip && chip.r > rifle.decals[0].r, `the cone's scar on the far side, wider than the hole (${chip?.r.toFixed(3)} m)`);
});

// ---- stage 4 (WP-BREAK4)

test('a walking guard plans round a one-voxel sheet his lattice missed and walks round it; a walker stops short of it', () => {
  const sim = yard(0.0125);
  const w = sim.world;
  const n0 = wallCells(w, 'plaster');
  // (the wall at x 5, z 2..6: his lattice's points fell either side of it, its probes between)
  const route = sim.ai.path([3.5, 0.1, 4], [7, 0.1, 4]);
  assert.ok(route && route.length > 2, 'a route');
  const crosses = route.some((q, k) => k > 0 && (route[k - 1][0] - 5.05) * (q[0] - 5.05) < 0 && Math.min(route[k - 1][2], q[2]) > 2 && Math.max(route[k - 1][2], q[2]) < 6);
  assert.ok(!crosses, 'not through the wall: round its end');
  const e = { p: [3.5, 0.1, 4], name: 'Guard', route: route.map((q) => q.slice()) };
  for (let k = 0; k < 400 && e.route.length; k++) {
    sim.ai.move(e, 0.05, 1.3);
    w.time += 0.05;
    // (planned again where he stands when his step was blocked, as the AI does: e.repath)
    if (e.repath === 0) (e.route = sim.ai.path(e.p, [7, 0.1, 4]) ?? []), (e.repath = 1);
    if (Math.hypot(e.p[0] - 7, e.p[2] - 4) < 0.3) break;
  }
  assert.ok(Math.hypot(e.p[0] - 7, e.p[2] - 4) < 0.4, `there, round it (${e.p.map((v) => v.toFixed(2))})`);
  assert.equal(wallCells(w, 'plaster'), n0, 'the wall untouched');
  // walking straight at it (a route the planner did not make): he stops short of it and plans again
  const g = { p: [3.5, 0.1, 4.25], name: 'Guard', route: [[7, 0.1, 4.25]] };
  for (let k = 0; k < 80; k++) (sim.ai.move(g, 0.05, 1.3), (w.time += 0.05));
  assert.ok(g.p[0] < 5 - 0.2 && g.repath === 0, `stopped short of it (x ${g.p[0].toFixed(2)}), to plan again`);
});

test('a squad man: his nav sees a one-voxel sheet between its cells\' probes and routes round; walking into one he stops and calls it', async () => {
  const { SquadAI } = await import('../src/ai/squad.js');
  // (a 0.1 m sheet at x 10.45..10.55, z 0..14, between the 0.4 m cells' probes; open past z 14)
  const sheet = (x, y, z) => x >= 10.45 && x < 10.55 && y < 2.5 && z < 14;
  const world = { enemies: [], events: [], noises: [], ropes: [], time: 0, h: 0.1 };
  const m = { p: [6, 0, 5], yaw: Math.PI / 2, health: 100, squad: 'R1', unit: 'Alpha', side: 'blue', skill: 'regular' };
  world.enemies.push(m);
  const host = {
    unit: 'Alpha', side: 'blue', world, members: () => world.enemies, solid: (x, y, z) => y < 0 || sheet(x, y, z), floor: () => 0,
    bounds: [0.5, 0.5, 23.5, 19.5], threat: null, hostiles: () => [], lineOfSight: () => true, visibility: () => 200, rand: () => 0.5,
    now: () => world.time, era: () => null, peers: () => [], radio: () => {}, shout: () => {}, fire: () => {},
    sheetAhead: (q, dir, reach) => {
      const l = Math.hypot(dir[0], dir[1]) || 1;
      for (let d = 0; d <= reach; d += 0.05) if (sheet(q.p[0] + (dir[0] / l) * d, 1.2, q.p[2] + (dir[1] / l) * d)) return 1;
      return -1;
    },
    barge: () => ({ through: false, sheet: true }),
  };
  const s = new SquadAI(host);
  s.useStrategy = false;
  s.on = true;
  s.phase = 'hold';
  const r = s.route(m.p, [15, 0, 5], m);
  let a = m.p;
  for (const b of r) {
    if ((a[0] - 10.5) * (b[0] - 10.5) <= 0) {
      const z = a[2] + ((b[2] - a[2]) * (10.5 - a[0])) / (b[0] - a[0] || 1e-9);
      assert.ok(z > 14, `routed round its end (crossing at z ${z.toFixed(2)})`);
    }
    a = b;
  }
  // walked straight at it (a way his nav did not give him): stopped short, his way called shut
  s.follow(m, [[15, 0, 5]], 'walk');
  for (let k = 0; k < 150; k++) ((world.time += 1 / 30), s.step(1 / 30));
  assert.ok(m.p[0] < 10.45, `not through it (x ${m.p[0].toFixed(2)})`);
});

test('timber studs in the stud walls at failure.json\'s spacing: their own voxels in the gap, else the skins over them thicker', () => {
  const ST = FAILURE.studWall.stud;
  const office = createSimulation({ noFire: true, world: { size: [28, 10, 18], h: 0.1, ground: 'soil' }, objects: [{ type: 'officeBlock', params: { furnished: false }, x: 14, z: 9, y: 'auto' }] });
  const w = office.world;
  const name = (i) => (i >= 0 && w.mat[i] ? MATERIALS[w.mat[i]].name : '');
  let studs = 0, gaps = 0;
  const zs = new Map();
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (name(i) !== 'plaster') continue;
    // (a partition along z: its two skins two cells apart, the gap between)
    if (name(i - 1) !== '' || name(i + 2) !== 'plaster') continue;
    gaps++;
    if (name(i + 1) === ST.material) {
      studs++;
      const [x, y, z] = w.coords(i);
      if (y === 14) zs.set(`${x}`, [...(zs.get(`${x}`) ?? []), z]);
    }
  }
  assert.ok(studs > 200 && Math.abs(studs / gaps - ST.width / w.h / (ST.spacing / w.h) / (ST.width / w.h)) < 0.05, `a stud cell every ${ST.spacing} m (${studs} of ${gaps} gap columns)`);
  // (along one wall at a height: their cells 0.6 m apart)
  const run = [...zs.values()].find((v) => v.length > 3).sort((p, q) => p - q);
  for (let k = 1; k < run.length; k++) assert.ok(Math.abs((run[k] - run[k - 1]) * w.h - ST.spacing) < 0.11 || run[k] - run[k - 1] > 6, `0.6 m apart (${run.join(',')})`);
  // the furnished house's skins side by side at 10 cm: the stud a share of the two skins there (world.stud: its 45 mm
  // along the wall x half its 125 mm across each, WP-STUDS), the skins sheets of their own 12.5 mm
  const house = createSimulation({ noFire: true, world: { size: [14, 8, 12], h: 0.1, ground: 'soil' }, objects: [{ type: 'furnishedHouse', params: { furnished: false }, x: 7, z: 6, y: 'auto' }] });
  const hw = house.world;
  let studded = 0, all = 0, share = 0;
  for (let k = 0; k < hw.solidCount; k++) {
    const i = hw.solids[k];
    if (MATERIALS[hw.mat[i]].name !== 'plaster') continue;
    all++;
    assert.ok(isSheet(hw, i), 'every skin cell a sheet still');
    if (studShareAt(hw, i) > 0) {
      studded++;
      share = Math.max(share, studShareAt(hw, i));
      assert.ok(hw.dens[i] < 0.13, `a studded skin its own thickness (${(hw.dens[i] * 100).toFixed(1)} mm)`);
    }
  }
  assert.ok(studded > 300 && studded / all < 0.25, `studs in the skins over them (${studded} of ${all})`);
  assert.ok(Math.abs(share - (ST.width / 0.1) * (ST.depth / 0.2)) < 0.01, `a stud's share of a skin cell (${share.toFixed(3)})`);
});

test('a man barging a stud wall: through between the studs, stopped by one in his shoulder\'s way; a car\'s front breaks them', () => {
  const office = () => createSimulation({ noFire: true, world: { size: [28, 10, 18], h: 0.1, ground: 'soil' }, objects: [{ type: 'officeBlock', params: { furnished: false }, x: 14, z: 9, y: 'auto' }] });
  const sim = office(), w = sim.world;
  const name = (i) => (i >= 0 && w.mat[i] ? MATERIALS[w.mat[i]].name : '');
  // a partition along z on the ground floor: its near skin at x, a stud behind it at z0, the next 0.6 m on
  let pick = null;
  for (let k = 0; k < w.solidCount && !pick; k++) {
    const i = w.solids[k];
    const [x, y, z] = w.coords(i);
    if (y * w.h < 1.3 || y * w.h > 1.6 || name(i) !== 'plaster' || name(i - 1) !== '' || name(i + 1) !== 'wood' || name(i + 2) !== 'plaster') continue;
    // (well along the wall: its skins on for a metre either way)
    let ok = true;
    for (let d = -10; d <= 10 && ok; d++) ok = name(w.idx(x, y, z + d)) === 'plaster' && name(w.idx(x - 1, y, z + d)) === '' && name(w.idx(x - 5, y, z + d)) === '';
    if (ok) pick = [x, y, z];
  }
  assert.ok(pick, 'a stud wall found');
  const [x, y, z] = pick;
  let feet = 0;
  for (let yy = y; yy > 0; yy--) if (w.mat[w.idx(x - 5, yy, z)]) (feet = (yy + 1) * w.h), (yy = 0);
  const at = (dz) => {
    const s = office();
    const n0 = s.world.events.length;
    const r = bargeThrough(s, { p: [(x - 5) * w.h, feet, (z + 0.5) * w.h + dz], mass: 80 }, [1, 0], 5);
    return { r, ev: s.world.events.slice(n0).find((e) => e.type === 'wallBroken') };
  };
  const onStud = at(0.05), between = at(0.3);
  assert.ok(onStud.r.sheet && !onStud.r.through && onStud.r.stud && onStud.r.broke > 0, 'the skin holed, he is stopped by the stud');
  assert.match(onStud.ev.name, /stud/);
  assert.ok(between.r.through && !between.r.stud && between.r.v > 4, `between two studs he goes through (${between.r.v.toFixed(2)} m/s)`);
  // a car's front (1.8 m wide) on it: the skin punched round its outline and the studs behind broken by their work in the
  // same blow (the skin's own cells not counted against the tier's pieces a blow, WP-STUDS)
  const c = office(), cw = c.world;
  const studsIn = () => {
    let n = 0;
    for (let d = -15; d <= 15; d++) for (let yy = y - 6; yy <= y + 2; yy++) n += MATERIALS[cw.mat[cw.idx(x + 1, yy, z + d)]]?.name === 'wood' && !(cw.flags[cw.idx(x + 1, yy, z + d)] & F_FALLING) ? 1 : 0;
    return n;
  };
  const before = studsIn();
  const ram = (dx) => ramStructure(c, [(x + dx) * w.h, feet + 0.5, (z + 0.5) * w.h], [1, 0, 0], 60e3, { width: 1.8, height: 0.7, depth: 0.5, speed: 10, outline: { width: 1.8, height: 1.4, up: 0.35 } });
  const R = ram(-0.5);
  assert.ok(R.sheet?.through && R.sheet.work < 1000, `the skin punched round its front (${R.sheet.work.toFixed(0)} J)`);
  assert.ok(studsIn() < before * 0.8, `studs broken in the same blow (${before} → ${studsIn()})`);
  assert.ok(R.used > 5e3 && R.broke > R.sheet.cells + 20, `they take far more than the skin (${(R.used / 1000).toFixed(1)} kJ, ${R.broke - R.sheet.cells} cells past the skin's)`);
});

/** A stud wall's skin cell holding a stud (world.stud) at chest height, along z, its skin clear for `run` m either way and nothing for 0.5 m before it. */
function studSpot(w, run = 0.5) {
  const h = w.h, name = (i) => (i >= 0 && w.mat[i] ? MATERIALS[w.mat[i]].name : '');
  const R = Math.round(run / h), back = Math.ceil(0.5 / h);
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    const [x, y, z] = w.coords(i);
    if (y * h < 1.2 || y * h > 1.7 || name(i) !== 'plaster' || name(i - 1) !== '' || !(studShareAt(w, i) > 0.05)) continue;
    // (the stud's own cell: the most of it along the wall)
    if (studShareAt(w, w.idx(x, y, z + 1)) > studShareAt(w, i) || studShareAt(w, w.idx(x, y, z - 1)) > studShareAt(w, i)) continue;
    let ok = true;
    for (let d = -R; d <= R && ok; d++) for (let yy = y - Math.round(0.9 / h); yy <= y + Math.round(0.3 / h) && ok; yy++) {
      ok = name(w.idx(x, yy, z + d)) === 'plaster';
      for (let b = 1; b <= back && ok; b++) ok = name(w.idx(x - b, yy, z + d)) === '';
    }
    if (!ok) continue;
    let feet = 0;
    for (let yy = y; yy > 0; yy--) if (w.mat[w.idx(x - back, yy, z)]) (feet = (yy + 1) * h), (yy = 0);
    return { x, y, z, feet, back };
  }
  return null;
}

test('studs where the gap has no voxel (the furnished house at 10 cm, the office at 25 cm): a man stopped by one in his line, through between; a car\'s blow breaks them or is held; a round meets their wood', () => {
  for (const [type, size, h] of [['furnishedHouse', [14, 8, 12], 0.1], ['officeBlock', [28, 10, 18], 0.25]]) {
    const make = () => createSimulation({ noFire: true, world: { size, h, ground: 'soil' }, objects: [{ type, params: { furnished: false }, x: size[0] / 2, z: size[2] / 2, y: 'auto' }] });
    const S = studSpot(make().world, h > 0.2 ? 0.75 : 0.5);
    assert.ok(S, `${type} at ${h} m: a stud in a skin found`);
    const { x, y, z, feet, back } = S;
    const at = `${type} at ${h} m`;
    // a man barging: on the stud stopped (the skin holed), 0.3 m off it through
    const barge = (dz) => bargeThrough(make(), { p: [(x - back) * h, feet, (z + 0.5) * h + dz], mass: 80 }, [1, 0], 5);
    const on = barge(0), off = barge(0.3);
    assert.ok(on.sheet && !on.through && on.stud && on.broke > 0, `${at}: the skin holed, stopped by the stud in it (${JSON.stringify(on)})`);
    assert.ok(off.through && !off.stud && off.v > 3.5, `${at}: between two studs through (${off.v.toFixed(2)} m/s)`);
    // a car's front: with enough the skin and its studs go in the one blow; short of it the studded cells are held
    const ram = (s, E) => ramStructure(s, [(x - 0.5) * h, feet + 0.5, (z + 0.5) * h], [1, 0, 0], E, { width: 1.8, height: 0.7, depth: 0.5, speed: 10, outline: { width: 1.8, height: 1.4, up: 0.35 } });
    const big = ram(make(), 60e3);
    assert.ok(big.sheet?.through && big.sheet.studs > 0 && !big.sheet.held, `${at}: the skin and its studs in one blow (${JSON.stringify(big.sheet)})`);
    assert.ok(big.sheet.studWork > 10 * big.sheet.work, `${at}: the studs take far more than the skin (${(big.sheet.studWork / 1000).toFixed(1)} kJ against ${big.sheet.work.toFixed(0)} J)`);
    const sw = make(), small = ram(sw, big.sheet.work + 0.3 * big.sheet.studWork);
    assert.ok(small.sheet?.through && small.sheet.held > 0 && small.broke < small.sheet.cells && small.studHeld?.length, `${at}: short of the studs' work they hold (${JSON.stringify(small.sheet)})`);
    // a round: through the skin between the studs it keeps more than through the stud in it
    const shot = (dz) => {
      const s = make(), w = s.world;
      const hit = raySolid(w, [(x - back + 0.5) * h, (y + 0.5) * h, (z + 0.5) * h + dz], [1, 0, 0], 3);
      return bulletHole(s, hit, 'hole', { dir: [1, 0, 0], weapon: 'pistol' });
    };
    const a = shot(0), b = shot(0.3);
    assert.ok(a?.go && b?.go && a.go.E < b.go.E * 0.8, `${at}: a pistol round through the stud keeps less (${a?.go?.E?.toFixed(0)} J) than between (${b?.go?.E?.toFixed(0)} J)`);
  }
});

test('a soaked plasterboard is weaker (failure.json wet, sim/materials.js wetFail): a man punches it with less, a walker still stopped', () => {
  const P = MATERIALS.find((m) => m?.name === 'plaster');
  assert.equal(wetShare(P, P.moisture), 1, 'dry as it comes');
  assert.ok(Math.abs(wetShare(P, P.wetFail) - FAILURE.wet.least) < 1e-9, 'at its wetFail the least share');
  assert.equal(wetShare(MATERIALS.find((m) => m?.name === 'brick'), 0.3), 1, 'brick does not go soft');
  const soak = (sim) => {
    const w = sim.world;
    for (let k = 0; k < w.solidCount; k++) if (MATERIALS[w.mat[w.solids[k]]].name === 'plaster') w.moist[w.solids[k]] = P.wetFail;
    return sim;
  };
  const dry = bargeThrough(yard(0.0125), runner(), [1, 0], 5);
  const wet = bargeThrough(soak(yard(0.0125)), runner(), [1, 0], 5);
  assert.ok(dry.through && wet.through && Math.abs(wet.work / dry.work - FAILURE.wet.least) < 0.02, `wet it takes ${FAILURE.wet.least} of the work (${wet.work.toFixed(0)} of ${dry.work.toFixed(0)} J)`);
  assert.ok(wet.v > dry.v, 'he loses less speed');
  // (a jog at 2 m/s: dry it holds, soaked he is through)
  const s1 = yard(0.0125), s2 = soak(yard(0.0125));
  const i = s1.world.voxelAt(5, 1.2, 4);
  assert.ok(!canBarge(s1.world, i, 80, 2) && canBarge(s2.world, i, 80, 2), 'a jog through a soaked board, not a dry one');
  assert.ok(!bargeThrough(soak(yard(0.0125)), runner(), [1, 0], 1.4).through, 'a walker still stopped');
  const w2 = s2.world;
  assert.ok(Math.abs(breakWork(w2, i) / breakWork(s1.world, i) - FAILURE.wet.least) < 1e-6, 'its break-out work too');
});

test('rounds and the rule one table (failure.json bullets.byStrength): plaster a fifth of brick against a round, masonry\'s own as before', () => {
  const B = FAILURE.bullets.byStrength;
  assert.equal(failureOf('brick').R, BALLISTIC.brick.R, 'brick its class\'s');
  assert.equal(failureOf('concrete').R, BALLISTIC.concrete.R);
  assert.equal(failureOf('stone').R, BALLISTIC.stone.R);
  assert.equal(failureOf('pine').R, BALLISTIC.wood.R, 'wood\'s class as it was');
  assert.equal(failureOf('steel').R, BALLISTIC.steel.R);
  // (plaster: its 4 MPa over brick's 20, the same strength the rule's σt is a tenth of)
  const k = failureOf('plaster').tensile / failureOf('brick').tensile;
  assert.ok(Math.abs(failureOf('plaster').R - BALLISTIC.brick.R * k ** B.exponent) < 1e-6, `plaster ${failureOf('plaster').R} J/m`);
  assert.equal(failureOf('ceramic').R, BALLISTIC.concrete.R, 'nothing stronger than its class\'s reference');
  assert.equal(failureOf('pebbles').R, BALLISTIC.concrete.R, 'granular: its class\'s');
  const rifle = munition('firearms#rifle/rifle');
  const reach = penetrationIn(rifle, 'plaster') / 1000;
  assert.ok(reach > 0.3 && reach < 0.8, `a rifle through ~${reach.toFixed(2)} m of plaster`);
  assert.ok(goesThrough(rifle, 'plaster', 0.2).through && !goesThrough(rifle, 'brick', 0.2).through, '20 cm of plaster, not of brick');
  // in the world: through a 2 cm plaster wall it keeps more than it did as brick
  const sim = yard(0.02, 'plaster');
  const hit = raySolid(sim.world, [3, 1.2, 4.03], [1, 0, 0], 4);
  const r = bulletHole(sim, hit, 'hole', { dir: [1, 0, 0], weapon: 'rifle' });
  const asBrick = BALLISTIC.brick.R * 0.02;
  assert.ok(r?.go && r.go.E > BALLISTICS.rifle.E - asBrick * 0.6, `a rifle round through 2 cm of plaster loses ~${(BALLISTICS.rifle.E - r.go.E).toFixed(0)} J (as brick ${asBrick.toFixed(0)})`);
});

test('floors and ceilings drawn at their thickness at their cell\'s top (nothing under them); on something, a cube', async () => {
  const { thinCell } = await import('../src/render/thinVoxels.js');
  const H = createSimulation({ noFire: true, world: { size: [14, 8, 12], h: 0.1, ground: 'soil' }, objects: [{ type: 'furnishedHouse', params: { furnished: false }, x: 7, z: 6, y: 'auto' }] });
  const w = H.world;
  let level = 0, top = 0, onSomething = 0, cube = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (!isSheet(w, i)) continue;
    const [, y] = w.coords(i);
    const t = thinCell(w, i);
    const below = y > 0 ? i - w.nx : -1;
    if (t?.axis === 1) {
      level++;
      // (its top the cell's: where it is walked on)
      if (Math.abs(t.o[1] + t.s[1] / 2 - 0.5) < 1e-6) top++;
    } else if (!t && below >= 0 && w.mat[below]) (onSomething++, cube++);
  }
  assert.ok(level > 500 && top === level, `level sheets drawn thin, their tops the cells' (${top} of ${level})`);
  assert.ok(cube > 100, `a sheet on something a cube (${cube})`);
  // a flake lying on the ground is no slab hung over it
  const Y = yard(0.0125);
  const yw = Y.world;
  const i = yw.voxelAt(2, 0.15, 2);
  yw.setVoxel(i, yw.mat[yw.voxelAt(5, 1.2, 4)], { density: 0.125 });
  assert.equal(thinCell(yw, i), null, 'a flake on the ground: a cube as before');
});

test('the torn edge\'s decals round a punched hole: on both faces of the skin as drawn, short of the hole', async () => {
  const { thinCell, tornDecals } = await import('../src/render/thinVoxels.js');
  const sim = yard(0.0125);
  const w = sim.world;
  assert.equal(tornDecals(w).length, 0, 'none before a hole');
  const r = bargeThrough(sim, { p: [4.6, 0.1, 4], mass: 80 }, [1, 0, 0], 5);
  assert.ok(r.through && w.tornVersion > 0);
  const D = tornDecals(w);
  assert.ok(D.length > 20, `${D.length} decals`);
  assert.ok(D.every((d) => d.kind === 'torn' && Math.abs(Math.abs(d.n[0]) - 1) < 1e-9 && d.r > 0 && d.tone.length === 3));
  assert.ok(D.some((d) => d.n[0] > 0) && D.some((d) => d.n[0] < 0), 'both faces');
  // (each on its skin's face as drawn: the slab's x faces)
  for (const d of D.slice(0, 10)) {
    const i = w.voxelAt(d.p[0] - d.n[0] * 0.003, d.p[1], d.p[2]);
    const t = thinCell(w, i);
    assert.ok(t?.torn, 'over a torn cell');
    const [cx] = w.coords(i);
    const face = (cx + 0.5 + t.o[0] + (d.n[0] * t.s[0]) / 2) * w.h;
    assert.ok(Math.abs(face - d.p[0]) < 1e-6, 'on its face');
  }
});

test('the breakWalls scene: a half-brick wall in the rifle\'s line spalls, clear of the walker\'s wall', async () => {
  const { SCENARIOS, cloneScene } = await import('./scenes.js');
  const S = cloneScene(SCENARIOS.breakWalls);
  const half = S.objects.find((o) => o.type === 'wall' && o.params.material === 'brick' && o.params.thickness < 0.15);
  assert.ok(half, 'a half-brick wall in it');
  const sim = createSimulation(S);
  const w = sim.world;
  let spall = 0;
  for (let k = 0; k < 240; k++) {
    const n = w.events.length;
    sim.step(0.05);
    spall += w.events.slice(n).filter((e) => e.type === 'spall' && Math.abs(e.pos[0] - half.x) < 0.3).length;
  }
  assert.ok(spall >= 1, `spalled (${spall})`);
});
