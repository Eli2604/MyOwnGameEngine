// The ship on the engine (docs/plans/engine-plan.md "The ship on the engine", ENG-130 … ENG-134,
// PLAN3 phase GN): the ship's cases done by the engine's general laws, each proved here on the
// engine itself (no ship code where it can be helped).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAT } from '../src/sim/materials.js';
import { F_BURNING } from '../src/sim/world.js';
import { stepChunkFire } from '../src/physics/chunkFire.js';
import { penetrator, PEN_OPEN, PEN_STOP } from '../src/sim/tankGun.js';
import { resolveImpact, critAngle } from '../src/sim/ballistics.js';
import { makeHold, stepFlood, holdWater, restOnBed, rot } from '../src/sim/buoyancy.js';
import { Frigate } from '../src/ship/frigateSim.js';
import { hullStruck, stepDamage, damageOf } from '../src/ship/shipDamage.js';
import { LINE_KINDS, RIG_HEMP, haulLine, pullLine, maxTension, makeCloth, igniteNet, stepNetFire, netBurnt, WHY } from '../src/sim/lines.js';
import { stepShipParts, partsState, igniteSail } from '../src/ship/shipParts.js';
import { tearSail } from '../src/ship/sails.js';

/* ------------------------------------------------------------------ ENG-130 */

/** A wall of oak voxels off the grid (a ship's side stashed under way): n long, 4 high, one thick. */
function oakWall(n, h = 0.25, y0 = -0.5) {
  const N = n * 4;
  const s = { mat: new Uint8Array(N).fill(MAT.oak), flags: new Uint8Array(N), skin: new Float32Array(N).fill(15), temp: new Float32Array(N).fill(15), fuel: new Float32Array(N).fill(1), moist: new Float32Array(N).fill(0.1), char: new Float32Array(N), dens: new Float32Array(N).fill(1), hrr: new Float32Array(N) };
  const at = (k) => [(k % n) * h, y0 + Math.floor(k / n) * h, 0];
  const nbr = new Int32Array(6 * N).fill(-1);
  for (let k = 0; k < N; k++) {
    const x = k % n, y = Math.floor(k / n);
    if (x + 1 < n) nbr[6 * k] = k + 1;
    if (x > 0) nbr[6 * k + 1] = k - 1;
    if (y + 1 < 4) nbr[6 * k + 2] = k + n;
    if (y > 0) nbr[6 * k + 3] = k - n;
  }
  const c = {
    B: { n: N, s }, h, nbr, active: new Set(), gone: new Uint8Array(N), toAir: false, skin: 'grid', flameFlux: 25e3, speed: 2,
    place: (k, out) => ((out[0] = at(k)[0]), (out[1] = at(k)[1]), (out[2] = 0), out),
    wet: (k, p) => p[1] < 0,
  };
  const sim = { world: { ambient: 15, ah: 1, anx: 0, any: 0, anz: 0, geomVersion: 0 } };
  return { c, s, sim, n, N };
}

test('ENG-130: a fire on voxels off the grid (a hull under way) is the engine’s chunk fire: it spreads along the timbers, the sea quenches what is under it, a hot voxel out of reach of the flames cools', () => {
  const { c, s, sim, n } = oakWall(12);
  // (lit in the middle of its second row from the top, over the water)
  const k0 = 2 * n + 6;
  s.skin[k0] = s.temp[k0] = 420;
  c.active.add(k0);
  let peak = 0, mid = null;
  for (let t = 0; t < 120; t += 0.2) {
    const r = stepChunkFire(sim, c, 0.2);
    peak = Math.max(peak, r.burning);
    if (r.burning) mid = r.mid;
  }
  assert.ok(peak >= 3, `${peak} burning at once: it spread`);
  assert.ok(mid && mid[1] >= 0, 'the middle of the fire, for the heater over it');
  assert.ok(s.hrr.some((q) => q > 1000), 'its heat release written per voxel');
  assert.ok(s.char.filter((v) => v > 0.3).length >= 3, 'charred');
  // the bottom row is under the sea: never alight
  for (let x = 0; x < n; x++) assert.equal(s.flags[x] & F_BURNING, 0, 'under the waterline: quenched');
  // a voxel heated short of catching, nothing burning: cools to the air and leaves the active set
  const { c: c2, s: s2, sim: sim2 } = oakWall(6);
  s2.skin[20] = s2.temp[20] = 200;
  c2.active.add(20);
  for (let t = 0; t < 600; t += 1) stepChunkFire(sim2, c2, 1);
  assert.ok(s2.temp[20] < 60 && !(s2.flags[20] & F_BURNING), `cooled to ${s2.temp[20].toFixed(0)} °C`);
  // a voxel shot away (gone) is an open face for its neighbours, and is not stepped
  c2.gone[21] = 1;
  c2.active.add(21);
  stepChunkFire(sim2, c2, 1);
  assert.ok(!c2.active.has(21));
});

test('ENG-130: the energy-budget penetrator: by the cell (round shot: a voxel’s breaking energy each) and per metre (the long rod); through, stopped, or dug in', () => {
  // a row of cells 0..9 along x, each costing 1e5 J; open past x = 2.5
  const cellAt = (q) => (q[0] < 0 || q[0] > 5 ? PEN_STOP : q[0] < 2.5 ? Math.floor(q[0] / 0.25) : PEN_OPEN);
  const broke = [];
  const R = penetrator({ p: [0, 0, 0], d: [1, 0, 0], budget: 1.25e6, step: 0.08, cellAt, cost: () => 1e5, onBreak: (i) => broke.push(i) });
  assert.equal(R.out, true, 'through the ten cells');
  assert.equal(R.broken.length, 10);
  assert.deepEqual(broke, R.broken);
  assert.ok(Math.abs(R.left - 2.5e5) < 1, 'what it has left');
  const S = penetrator({ p: [0, 0, 0], d: [1, 0, 0], budget: 4.5e5, step: 0.08, cellAt, cost: () => 1e5 });
  assert.equal(S.out, false);
  assert.equal(S.broken.length, 4);
  assert.equal(S.stopped, 4, 'stopped in the fifth');
  // per metre: 1 budget per metre of the way, 2 m of it → stopped at ~2 m
  const P = penetrator({ p: [0, 0, 0], d: [1, 0, 0], budget: 2, step: 0.05, perMetre: true, cellAt, cost: () => 1 });
  assert.equal(P.out, false);
  assert.ok(Math.abs(P.at[0] - 2) < 0.1, `${P.at[0].toFixed(2)} m in`);
  // the ground digs it in: PEN_STOP
  const D = penetrator({ p: [0, 0, 0], d: [1, 0, 0], budget: 1e9, step: 0.1, maxLen: 20, cellAt: (q) => (q[0] > 1 ? PEN_STOP : PEN_OPEN), cost: () => 1 });
  assert.equal(D.out, false);
  assert.equal(D.stopped, -1);
});

test('ENG-130: round shot on the sea is the engine’s impact on water (resolveImpact, class waterShot): grazing it skips, steeply it goes in', () => {
  const d = (deg) => [Math.cos((deg * Math.PI) / 180), -Math.sin((deg * Math.PI) / 180), 0];
  const graze = resolveImpact({ cls: 'water', d: d(3), n: [0, 1, 0], v: 900, E: 6e5, rand: () => 0.5 });
  assert.equal(graze.outcome, 'ricochet');
  assert.ok(graze.dir[1] > 0 && graze.v < 900, 'off the water, slower');
  const steep = resolveImpact({ cls: 'water', d: d(20), n: [0, 1, 0], v: 900, E: 6e5, rand: () => 0.5 });
  assert.notEqual(steep.outcome, 'ricochet');
  // (round shot: its own class, a heavy sphere's critical angle the same at any speed, Johnson's rule)
  assert.equal(critAngle('waterShot', 200), critAngle('waterShot', 900));
  assert.ok(critAngle('water', 200) > critAngle('water', 900), 'a bullet\'s grows as it slows');
});

/* ------------------------------------------------------------------ ENG-131 */

/** A box hull's cells (10 × 4 × 3 m, a metre cube each), its frame at the keel amidships. */
function boxCells() {
  const xs = [], ys = [], zs = [], vs = [];
  for (let x = -4.5; x < 5; x++) for (let y = 0.5; y < 3; y++) for (let z = -1.5; z < 2; z++) (xs.push(x), ys.push(y), zs.push(z), vs.push(1));
  return { n: xs.length, x: Float32Array.from(xs), y: Float32Array.from(ys), z: Float32Array.from(zs), v: Float32Array.from(vs) };
}

test('ENG-131: the engine floods a hull that floats by its own dynamics: in through a hole under the sea (Torricelli), the water lying low on the side it came in by, the pumps holding a small leak', () => {
  const h = makeHold(boxCells(), { part: (x, y, z) => (z > 0 ? 0 : 1), parts: 2, between: [{ a: 0, b: 1, area: 0.01, p: [0, 0.05, 0] }], dx: 1, dy: 1, dz: 1 });
  // her keel 2 m under the sea, upright
  const env = (holes, pump = 0) => ({ toWorld: (q) => [q[0], q[1] - 2, q[2]], R: rot(0, 0, 0), surface: () => 0, holes, pump });
  const hole = [{ p: [0, 0.5, 1.9], area: 0.01 }];
  for (let k = 0; k < 600; k++) stepFlood(h, 0.1, env(hole));
  const Q0 = 0.62 * 0.01 * Math.sqrt(2 * 9.81 * 1.5);
  assert.ok(h.total > 0.5 * Q0 * 60 && h.total < Q0 * 60 * 1.01, `${h.total.toFixed(2)} m³ in a minute (${(Q0 * 60).toFixed(2)} at the start)`);
  assert.ok(h.water[0] > h.water[1] * 2, 'most of it on the holed side');
  assert.ok(h.at[2] > 0.2, 'its weight off the centreline towards the hole');
  assert.ok(h.at[1] < 1, 'low in her');
  // it levels out through the opening between the sides, given time
  const before = h.water[0] - h.water[1];
  for (let k = 0; k < 6000; k++) stepFlood(h, 0.1, env([]));
  assert.ok(h.water[0] - h.water[1] < before * 0.5, 'crossed to the other side');
  // the pumps (an outflow) against a small leak: they hold it, the water goes down to nothing
  const small = [{ p: [0, 0.5, 1.9], area: 0.002 }];
  for (let k = 0; k < 3000; k++) stepFlood(h, 0.1, env(small, 0.03));
  assert.ok(h.total < 0.05, `pumped out against the leak (${h.total.toFixed(3)} m³ left)`);
  assert.ok(h.pumped > 0 && h.inflow > 0, 'pumping while it leaks');
  // set from outside (a shipyard pumps her out): shared as it was
  holdWater(h, 4);
  assert.ok(Math.abs(holdWater(h) - 4) < 1e-9);
});

test('ENG-131: a breach under her waterline lowers her freeboard and lists her to it by Archimedes (the frigate’s hull, the engine’s flooding)', () => {
  const s = new Frigate({ sails: 'furled' });
  const F = { ship: s, level: 0, pr: { params: { seed: 1 } }, mode: 'underWay' };
  const env = { wind: { speed: 0, dir: 0 }, near: false };
  for (let k = 0; k < 300; k++) s.step(1 / 30, env);
  const rail = () => s.toWorld([0, 6, 0])[1];
  const fb0 = rail();
  // two holes on her port side (+z), a metre and more under the waterline
  hullStruck(null, F, [-4, -1.2, 5.6], [0, 0, -1], 3e5, { hole: 0.06 });
  hullStruck(null, F, [4, -1.4, 5.6], [0, 0, -1], 3e5, { hole: 0.06 });
  for (let k = 0; k < 30 * 120; k++) {
    stepDamage(null, F, 1 / 30);
    s.step(1 / 30, env);
  }
  const D = damageOf(F);
  assert.ok(D.water > 20, `${D.water.toFixed(1)} m³ aboard`);
  assert.ok(rail() < fb0 - 0.05, `her freeboard down ${(fb0 - rail()).toFixed(2)} m`);
  // listed to port: her port rail lower than her starboard
  const port = s.toWorld([0, 6, 5.6])[1], star = s.toWorld([0, 6, -5.6])[1];
  assert.ok(port < star - 0.05, `lists to the holes (${(star - port).toFixed(2)} m)`);
  // the water's weight where it lies: on her port side, low
  assert.ok(s.loads[0].at[2] > 0.3 && s.loads[0].at[1] < 0, `at ${s.loads[0].at.map((v) => v.toFixed(1))}`);
});

test('ENG-131: settling on the bed: a hull under the bottom is lifted onto it, its sinking stopped, its rolling dying out', () => {
  const b = { Y: -10, vy: -2, wr: 1, wp: 1, vx: 3, vz: 0, wy: 0.2 };
  assert.equal(restOnBed(b, -12, -11, 0.5), true);
  assert.equal(b.Y, -9);
  assert.equal(b.vy, 0);
  assert.ok(b.wr < 1 && b.vx < 3);
  assert.equal(restOnBed(b, -5, -11), false);
});

/* ------------------------------------------------------------------ ENG-132 */

test('ENG-132: the rig in the engine’s hemp: each line a kind of its breaking load; a sheet hauled by its sail parts when the load passes its breaking load, chafed sooner, and holds under it', () => {
  for (const [role, B] of Object.entries(RIG_HEMP)) {
    const K = LINE_KINDS[`hemp_${role}`];
    assert.ok(K && K.breakN === B && K.family === 'fibre', role);
  }
  assert.ok(LINE_KINDS.hemp_shroud.d > 0.05 && LINE_KINDS.hemp_clewline.d < 0.02, 'a shroud ~6 cm, a clewline small stuff');
  const B = LINE_KINDS.hemp_sheet.breakN;
  const at = (wear) => {
    const N = haulLine({ kind: 'hemp_sheet', length: 5 });
    for (let t = 0; t < 20; t += 1 / 30) {
      const F = (t / 15) * 1.5 * B;
      if (pullLine(N, F, 1 / 30, wear)) return { F, N };
    }
    return { F: Infinity, N };
  };
  const whole = at(0);
  assert.ok(whole.F > 0.95 * B && whole.F < 1.1 * B, `parted at ${(whole.F / B).toFixed(2)} of its breaking load`);
  assert.ok(whole.N.events.some((e) => e.type === 'lineParted' && e.why === 'load'));
  const chafed = at(0.5);
  assert.ok(chafed.F < 0.6 * B, `chafed half through: parted at ${(chafed.F / B).toFixed(2)}`);
  const held = haulLine({ kind: 'hemp_sheet', length: 5 });
  for (let t = 0; t < 10; t += 1 / 30) pullLine(held, 0.8 * B, 1 / 30);
  assert.ok(!held.parted && Math.abs(maxTension(held) / B - 0.8) < 0.05, `holds 0.8 of it (${(maxTension(held) / B).toFixed(2)})`);
});

/* ------------------------------------------------------------------ ENG-133 */

test('ENG-133: a cloth’s own fire: lit at its foot it burns through, faster up than down, its threads gone by fire, burning scraps falling', () => {
  const N = makeCloth({ material: 'sailcloth', width: 7, height: 7, spacing: 1, touch: false });
  igniteNet(N, N.n - 4);
  let t = 0, scraps = 0, topAt = null, half = null;
  for (; t < 120; t += 0.25) {
    const r = stepNetFire(N, 0.25, { rate: 0.025 });
    scraps += N.events.filter((e) => e.type === 'burningScrap').length;
    N.events.length = 0;
    if (half == null && r.burnt > 0.5) half = t;
    if (topAt == null && N.flame[3] > 0) topAt = t;
    if (r.burnt > 0.95) break;
  }
  assert.ok(netBurnt(N) > 0.95, 'burnt through');
  assert.ok(t > 15 && t < 80, `in ${t.toFixed(0)} s (the whole cloth in ~1/rate)`);
  assert.ok(topAt != null && topAt < half + 10, 'up to its head early');
  let fire = 0;
  for (let c = 0; c < N.nc; c++) if (N.broken[c] && N.why[c] === WHY.fire) fire++;
  assert.ok(fire > 100, `${fire} threads gone by fire`);
  assert.ok(scraps >= 3, `${scraps} burning scraps`);
});

/** A frigate under sail with no world (as test/crewsShips.test.js), far from the camera. */
function sailing(U) {
  const s = new Frigate({ sails: 'set' });
  for (const Y of Object.values(s.yards)) Y.braceTarget = Y.brace = 0.4;
  const F = { ship: s, level: 0, pr: { params: { seed: 3 } }, mode: 'underWay' };
  const sim = { world: { time: 0, events: [] } };
  const run = (secs) => {
    for (let k = 0; k < Math.round(secs * 30); k++) {
      s.step(1 / 30, { wind: { speed: U, dir: 100 }, near: false });
      stepShipParts(sim, F, 1 / 30);
      sim.world.time += 1 / 30;
    }
  };
  return { s, F, sim, run };
}

test('ENG-133: a sail’s damage is its cloth’s, near or far: far off a holed sail in a gale splits (its coarse net torn, its torn read from it), at rest it does not; set burning it burns through by the cloth’s fire', () => {
  const tornNet = (q) => q.net.broken.slice(0, q.net.structEnd).reduce((a, b) => a + b, 0);
  for (const [U, grows] of [[24, true], [0.5, false]]) {
    const R = sailing(U);
    R.run(2);
    const q = R.s.sails.mainTopsail;
    tearSail(q, 0.12, 'load', R.s.rig);
    assert.ok(q.net && q.net.lod === 'still', 'far off: a coarse net kept as the record, not stepped');
    const t0 = q.torn, n0 = tornNet(q);
    assert.ok(t0 > 0.1 && n0 > 5, `torn ${t0.toFixed(2)} from ${n0} threads`);
    R.run(30);
    const n1 = tornNet(q);
    if (grows) assert.ok(q.lost || (q.torn > t0 + 0.02 && n1 > n0), `in a gale it splits: ${t0.toFixed(2)} → ${q.torn.toFixed(2)} (${n0} → ${n1} threads)`);
    else assert.ok(Math.abs(q.torn - t0) < 1e-9 && n1 === n0, 'at rest it stays as it was');
    // (the torn is the net's: the share of its threads gone)
    if (!q.lost) assert.ok(Math.abs(q.torn - Math.min(0.9, (q.net.gone ?? n1) / (q.net.tearOrder.length * 0.7))) < 0.02, 'its torn read from its net');
  }
  // a sail set burning: the cloth's own fire on its net, through to burnt away
  const R = sailing(6);
  R.run(1);
  assert.ok(igniteSail(R.sim, R.F, 'foreTopsail', 'a test'));
  const q = R.s.sails.foreTopsail;
  assert.ok(q.net?.flame, 'its net alight');
  let burnt = false;
  for (let k = 0; k < 120 && !burnt; k++) {
    R.run(1);
    burnt = !!q.burnt;
  }
  assert.ok(burnt && q.lost, `burnt away (${partsState(R.F).sails.foreTopsail?.burn})`);
});
