// FEAT-363 (WP-BREAK1): one failure rule for sheets and voxels (sim/failure.js; its numbers src/files/rules/failure.json):
// a man runs through a plasterboard wall and is stopped by it at a walk; a rifle round goes through plaster and not
// through brick; a ram cracks brick only past its work; a curtain and a plaster sheet pressed alike fail alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_FALLING } from '../src/sim/world.js';
import { FAILURE, failureOf, clothFailure, clothLine, lineStrength, sheetWork, voxelWork, steelEquivalent, perforates, isSheet } from '../src/sim/failure.js';
import { ramStructure, breakWork, bargeThrough, tensileOf, RAM_WORK } from '../src/sim/crush.js';
import { rigTear, rigPress, sheetStrength } from '../src/sim/rigForceSinks.js';
import { contactRim, answerSheet } from '../src/sim/rigForces.js';
import { makeCloth, CLOTHS } from '../src/sim/lines.js';
import { bulletHole, raySolid } from '../src/sim/wounds.js';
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

test('in the world: a wall runner barging (models/wallRunner.js move barge) runs through a plasterboard wall, a walker is stopped', () => {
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
