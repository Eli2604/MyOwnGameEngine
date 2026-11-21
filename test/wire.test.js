import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wiredAt, wireAcross, wireTopping } from '../src/sim/wire.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('wire along a wall top: where it runs, and a way across it', () => {
  const w = { wires: [{ a: [0, 2, 5], b: [10, 2, 5], kind: 'barbed', height: 0.45 }] };
  assert.ok(wiredAt(w, 5, 5.2));
  assert.equal(wiredAt(w, 5, 7), null);
  assert.ok(wireAcross(w, [5, 0, 3], [5, 0, 7]), 'over it');
  assert.equal(wireAcross(w, [12, 0, 3], [12, 0, 7]), null, 'round its end');
  assert.deepEqual(wireTopping('none', 4, 2), []);
  assert.equal(wireTopping('razor wire', 4, 2)[0].kind, 'razor');
});

// a low wall across the way (x 15, along z), a squad on one side, its threat on the other
function crossings(topping) {
  const sim = createSimulation({
    world: { size: [30, 6, 16], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'wall', params: { length: 16, height: 1.0, thickness: 0.3, material: 'concrete', topping }, x: 15, z: 8, y: 'auto', rotation: 90 },
      { type: 'squad', params: { unit: 'Alpha', size: 2, threatX: 12, threatZ: 0 }, x: 9, z: 8 },
    ],
  });
  for (let k = 0; k < 3; k++) sim.step(sim.dt);
  const S = sim.squads?.[0];
  assert.ok(S, 'its squad AI');
  S.rebuildNav();
  if (!S.links) S.buildParkour();
  let n = 0;
  for (const [k, L] of S.links ?? []) {
    const a = S.cellPos(k);
    for (const l of L) {
      const b = S.cellPos(l.to);
      if ((a[0] - 15) * (b[0] - 15) < 0 || Math.abs(a[0] - 15) < 0.4 || Math.abs(b[0] - 15) < 0.4) n++;
    }
  }
  return { n, wires: sim.world.wires?.length ?? 0 };
}

test('the agents vault a plain low wall; the same wall with barbed wire on it they do not', () => {
  const plain = crossings('none');
  const wired = crossings('barbed wire');
  assert.equal(plain.wires, 0);
  assert.equal(wired.wires, 1);
  assert.ok(plain.n > 0, `moves over the plain wall (${plain.n})`);
  assert.equal(wired.n, 0, 'none over the wire');
});

test('wire cutters: with no way round the wire, the man with the cutters cuts a gap and the squad goes through it', async () => {
  const { CUT } = await import('../src/ai/wireCut.js');
  const sim = createSimulation({
    world: { size: [30, 6, 16], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      // a low wall right across the ground (no gap, no end to go round), barbed wire along its top
      { type: 'wall', params: { length: 16, height: 1.0, thickness: 0.3, material: 'concrete', topping: 'barbed wire' }, x: 15, z: 8, y: 'auto', rotation: 90 },
      { type: 'squad', params: { unit: 'Alpha', size: 2, threatX: 12, threatZ: 0 }, x: 9, z: 8 },
    ],
  });
  for (let k = 0; k < 3; k++) sim.step(sim.dt);
  const w = sim.world, S = sim.squads[0];
  const men = S.members();
  const cutter = men.find((m) => m.kit?.cutters);
  assert.ok(cutter, 'the leader carries cutters');
  // (the squad only moves its men: its orders are the test's)
  S.step = function (dt) {
    this.time += dt;
    if (this.cut) stepCutHere(this, dt);
    for (const m of this.members()) if (!m.dead && !this.host.ownMove?.(m)) this.move(m, dt);
  };
  const { stepCut } = await import('../src/ai/wireCut.js');
  const stepCutHere = stepCut;
  const goal = [22, men[0].p[1], 8];
  S.rebuildNav();
  for (const m of men) S.follow(m, S.route(m.p, goal, m, { links: true }), 'run', (q) => (q.arrived = true));
  assert.ok(S.cut && S.cut.who === cutter, 'no way round: cutters up');
  const n0 = w.wires.length;
  let cutAt = null, snipping = false;
  for (let t = 0; t < 40 && !(men.every((m) => m.p[0] > 18)); t += 0.5) {
    const end = w.time + 0.5;
    while (w.time < end) sim.step(sim.dt);
    snipping ||= S.cut?.phase === 'cut';
    if (!cutAt && w.wires.length !== n0) cutAt = t;
  }
  assert.ok(snipping, 'at the wire, cutting');
  assert.ok(cutAt != null && cutAt >= CUT.time - 0.5, `cut after ${cutAt} s`);
  assert.equal(w.wires.length, 2, 'the run split either side of a gap');
  const gapW = Math.abs(w.wires[1].a[2] - w.wires[0].b[2]);
  assert.ok(Math.abs(gapW - CUT.gap) < 0.05, `a gap ${gapW.toFixed(2)} m wide`);
  for (const m of men) assert.ok(m.p[0] > 18, `${m.squad} through (x ${m.p[0].toFixed(1)})`);
});
