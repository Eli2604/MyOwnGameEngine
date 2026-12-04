import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createSimulation } from '../src/sim/createSimulation.js';
import { blastAt, blastLoad, blastReflect, blastShadow, blast, tntOf, blastReach } from '../src/sim/blast.js';
import { walkCells, rayVoxels } from '../src/sim/raycast.js';
import { raySolid } from '../src/sim/wounds.js';
import { traceVoxels } from '../src/ai/sight.js';
import { stepProjectile, dragK, cdOf } from '../src/sim/projectiles.js';
import { dropAt } from '../src/sim/bulletFlight.js';
import { ricochetChance, resolveImpact } from '../src/sim/ballistics.js';
import { blastOverpressure } from '../src/sim/vessels.js';
import { MAT } from '../src/sim/materials.js';

// PLAN3 EF: one blast (sim/blast.js), one ray walker (sim/raycast.js), one flight (sim/projectiles.js).

const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);

test('the blast law: Kingery–Bulmash (surface burst) against the tables, and its loads', () => {
  // side-on overpressure (kPa) and impulse (Pa·s per kg^⅓) at scaled distances (m / kg^⅓): the
  // hemispherical surface burst of TNT (UFC 3-340-02 fig. 2-15, read off in SI)
  for (const [Z, kPa, I] of [[1, 1350, 236], [3, 117, 92], [10, 15, 31], [20, 6.2, 16]]) {
    const A = blastAt(1, Z);
    assert.ok(near(A.dP / 1000, kPa, 0.15), `Z ${Z}: ${(A.dP / 1000).toFixed(1)} kPa (${kPa})`);
    assert.ok(near(A.I, I, 0.2), `Z ${Z}: ${A.I.toFixed(1)} Pa·s (${I})`);
  }
  // Hopkinson–Cranz: the same at the same scaled distance (8 kg at 2 m as 1 kg at 1 m: twice the impulse)
  assert.ok(near(blastAt(8, 2).dP, blastAt(1, 1).dP, 1e-9) && near(blastAt(8, 2).I, 2 * blastAt(1, 1).I, 1e-9));
  // it falls with distance, its reflection face-on 2..8 times, a body's load more than side-on, less than a wall's
  let last = Infinity;
  for (let r = 0.3; r < 60; r *= 1.3) {
    const A = blastAt(0.17, r);
    assert.ok(A.dP < last, `falls at ${r.toFixed(2)} m`);
    last = A.dP;
    assert.ok(A.dPr >= 2 * A.dP && A.dPr <= 8 * A.dP && A.Ib >= A.I);
  }
  // a free-air burst is half the charge's worth
  assert.ok(near(blastAt(2, 5, { free: true }).dP, blastAt(1, 5).dP, 1e-9));
  // the gas cylinder's (sim/vessels.js) and the grenade's push (sim/fragments.js) read the same law
  assert.ok(near(blastOverpressure(1.5e6, 5), blastAt(tntOf(1.5e6), 5).dP / 1000, 1e-9));
  // a grenade (0.8 MJ): a limb torn off within ~0.6 m (bodyHarm BLAST.severI 380 Pa·s)
  const reach = blastReach(tntOf(8e5), 'Ib', 380);
  assert.ok(reach > 0.4 && reach < 0.8, `sever reach ${reach.toFixed(2)} m`);
});

/** A brick wall (x 8..12, z 9..9.5, 2.5 m high) on soil; h 0.25. */
function walled() {
  const sim = createSimulation({
    world: { size: [24, 6, 16], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'wall', params: { length: 4, height: 2.5, thickness: 0.5, material: 'brick' }, x: 10, z: 9, y: 'auto' }],
  });
  sim.step(sim.dt);
  return sim;
}

test('a wall shadows a blast; a wall beside the charge reflects it (its image charge)', () => {
  const sim = walled();
  const w = sim.world;
  const p = [10, 1, 6];
  const b = { p, W: tntOf(8e5), Weff: tntOf(8e5) };
  const open = blastLoad(w, b, [10, 1, 3]); // 3 m off, in the open
  const behind = blastLoad(w, b, [10, 1, 12]); // 6 m off, behind the wall
  const beside = blastLoad(w, b, [16, 1, 6]); // 6 m off, in the open
  assert.equal(open.shadow, 1);
  assert.ok(behind.shadow <= 0.25 && behind.shadow > 0.02, `shadow ${behind.shadow.toFixed(3)}`);
  assert.ok(behind.Ib < 0.3 * beside.Ib, `behind ${behind.Ib.toFixed(1)} vs beside ${beside.Ib.toFixed(1)} Pa·s`);
  assert.equal(blastShadow(w, p, [10, 1, 3]), 1);
  // the charge against the wall's face: more than its own worth; out in the open: its own
  assert.ok(blastReflect(w, [10, 1, 8.8], 0.17) > 0.17 * 1.5);
  assert.equal(blastReflect(w, [3, 1, 3], 0.17), 0.17);
  // a man behind the wall is pushed far less than one in the open at the same distance (the one blast)
  const sim2 = createSimulation({
    world: { size: [24, 6, 16], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true,
    objects: [
      { type: 'wall', params: { length: 4, height: 2.5, thickness: 0.5, material: 'brick' }, x: 10, z: 9, y: 'auto' },
      { type: 'enemy', params: { count: 1, spread: 0 }, x: 10, z: 10.2 },
      { type: 'enemy', params: { count: 1, spread: 0 }, x: 6.8, z: 7.5 },
    ],
  });
  sim2.step(sim2.dt);
  const [hid, bare] = sim2.world.enemies;
  hid.p = [10, 0.25, 10.2];
  bare.p = [6.8, 0.25, 7.5];
  for (const e of sim2.world.enemies) e.stunnedUntil = 1e9;
  const rec = blast(sim2, [10, 0.5, 8.2], 2e5, { name: 'charge', cased: false });
  assert.equal(rec.W, tntOf(2e5));
  assert.ok(sim2.world.events.some((e) => e.type === 'explosion'));
  assert.ok(!(hid.knockedDown > 0) || bare.knockedDown > 0, 'the man behind the wall is not knocked down when the one in the open is not');
});

test('one carBlast: the parts’ damage in sim/ordnance.js; physics/carCore.js only dents by the push', () => {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.js')) files.push(p);
    }
  };
  walk('src');
  const defs = files.filter((f) => /function carBlast\b/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(defs.map((f) => f.replace(/\\/g, '/')), ['src/sim/ordnance.js']);
  // and the blast off the grid (a bare world): its event, the cars' share asked of the one carBlast
  const w = { time: 0, events: [], cars: [], enemies: [] };
  const b = blast({ world: w }, [0, 1, 0], 1.5e6, { name: 'rocket' });
  assert.ok(w.events.some((e) => e.type === 'explosion' && e.name === 'rocket'));
  assert.ok(b.R > 4 && !b.under);
});

test('the one ray walker: every voxel in order, the face it went in by, the thickness crossed, where it comes out', () => {
  // the walk itself: a diagonal across a 1 m grid visits each cell once, in order, with its lengths summing to the ray's
  const cells = [];
  let sum = 0;
  walkCells(1, [0.5, 0.5, 0.5], [Math.SQRT1_2, Math.SQRT1_2, 0], 5, (x, y, z, t0, t1) => {
    cells.push([x, y, z]);
    sum += t1 - t0;
  });
  assert.ok(Math.abs(sum - 5) < 1e-9);
  for (let k = 1; k < cells.length; k++) assert.equal(Math.abs(cells[k][0] - cells[k - 1][0]) + Math.abs(cells[k][1] - cells[k - 1][1]), 1);
  // through the wall (0.5 m of brick, z 9..9.5 at h 0.25): the face, its normal, its thickness, the way out
  const sim = walled();
  const w = sim.world;
  const r = rayVoxels(w, [10, 1, 7], [0, 0, 1], 6, { layers: true, through: 5 });
  assert.ok(r.hit && Math.abs(r.hit.p[2] - 9) < 0.26, `in at z ${r.hit?.p[2]}`);
  assert.deepEqual(r.hit.n, [0, 0, -1]);
  assert.equal(r.hit.mat, MAT.brick);
  assert.ok(Math.abs(r.thickness - 0.5) < 0.26, `thickness ${r.thickness}`);
  assert.ok(r.exit && r.exit.p[2] > r.hit.p[2] + 0.2, 'comes out the back');
  assert.ok(r.layers.length >= 2 && r.layers.every((L) => L.mat === MAT.brick));
  // stopped at the face (the default): no exit, the same face raySolid finds
  const s = rayVoxels(w, [10, 1, 7], [0, 0, 1], 6);
  const q = raySolid(w, [10, 1, 7], [0, 0, 1], 6);
  assert.equal(s.hit.i, q.i);
  assert.deepEqual(q.n, [0, 0, -1]);
  // at a slant the thicker way through
  const slant = rayVoxels(w, [8, 1, 7], [1, 0, 1], 8, { through: 5 });
  assert.ok(slant.thickness > r.thickness * 1.2, `slant ${slant.thickness.toFixed(2)} m`);
  // a line of sight through it is stopped, one past its end is not
  assert.ok(traceVoxels(w, [10, 1, 7], [10, 1, 12], (i) => i >= 0 && w.mat[i] > 0));
  assert.ok(!traceVoxels(w, [14, 1, 7], [14, 1, 12], (i) => i >= 0 && w.mat[i] > 0));
});

test('one flight: a rifle round’s drop and drift against the table (G1), the drag laws, a ricochet by its angle', () => {
  // 7.62 mm match (G1 BC 0.45) at 830 m/s, fired level, a 5 m/s crosswind: the table of a ballistics
  // calculator (standard sea-level air)
  for (const [R, v, drop, drift] of [[100, 762, 0.076, 0.026], [300, 640, 0.77, 0.25], [500, 530, 2.43, 0.76]]) {
    const D = dropAt('marksman', R);
    const W = dropAt('marksman', R, { cross: 5 });
    assert.ok(near(D.v, v, 0.05), `${R} m: ${D.v.toFixed(0)} m/s`);
    assert.ok(near(D.drop, drop, 0.1), `${R} m: drop ${D.drop.toFixed(3)} m`);
    assert.ok(near(W.drift, drift, 0.2), `${R} m: drift ${W.drift.toFixed(3)} m`);
  }
  // the laws: G7 under G1 for the same BC supersonic; a sphere's subsonic 0.47; the drag grows with speed
  assert.ok(cdOf('G7', 2.5) < cdOf('G1', 2.5) && cdOf('sphere', 0.3) === 0.47);
  assert.ok(dragK({ m: 8.2, d: 0.13, law: 'sphere' }, 450) > dragK({ m: 8.2, d: 0.13, law: 'sphere' }, 150));
  // in a vacuum the step is the parabola; the drag in the air shortens it; the wind carries it
  const vac = { p: [0, 0, 0], v: [100, 100, 0] };
  for (let k = 0; k < 1000; k++) stepProjectile(vac, 0.001, { mid: true });
  assert.ok(Math.abs(vac.p[1] - (100 - 9.81 / 2)) < 1e-6 && Math.abs(vac.p[0] - 100) < 1e-9);
  const air = { p: [0, 0, 0], v: [100, 100, 0] };
  const windy = { p: [0, 0, 0], v: [100, 100, 0] };
  for (let k = 0; k < 1000; k++) {
    stepProjectile(air, 0.001, { drag: { m: 0.05, d: 0.04 } });
    stepProjectile(windy, 0.001, { drag: { m: 0.05, d: 0.04 }, wind: [0, 0, 10] });
  }
  assert.ok(air.p[0] < 99 && windy.p[2] > 0.05);
  // a ricochet by its angle: off concrete at 4° nearly sure, at 30° never; off steel up to a steeper angle
  const DEG = Math.PI / 180;
  assert.ok(ricochetChance('concrete', 4 * DEG) > 0.9 && ricochetChance('concrete', 30 * DEG) < 0.01);
  assert.ok(ricochetChance('steel', 18 * DEG) > ricochetChance('concrete', 18 * DEG));
  const glance = resolveImpact({ cls: 'steel', d: [Math.cos(5 * DEG), -Math.sin(5 * DEG), 0], n: [0, 1, 0], rand: () => 0.5 });
  assert.equal(glance.outcome, 'ricochet');
  assert.ok(glance.dir[1] > 0 && glance.v < 900, 'off the surface, slower');
  const square = resolveImpact({ cls: 'steel', d: [0, -1, 0], n: [0, 1, 0], rand: () => 0.5 });
  assert.notEqual(square.outcome, 'ricochet');
});
