import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS } from './scenes.js';
import { attachTerminal, stepTerminal, terminalCounts, makeRoute, TERMINAL } from '../src/world/transport/port/terminal.js';
import { FT40, CH } from '../src/world/transport/port/containers.js';

// the harbour's container terminal at work (src/world/transport/port/terminal.js), on its own: no voxels needed
const def = SCENARIOS.portCity.zones.harbour.terminal;
function run(seconds, each = null) {
  const sim = { world: { events: [] } };
  const T = attachTerminal(sim, JSON.parse(JSON.stringify(def)), SCENARIOS.portCity.lands);
  for (let k = 0; k < seconds * 10; k++) {
    stepTerminal(sim, 0.1);
    each?.(T);
  }
  return { T, sim };
}

test('the terminal: three cranes over the ship at her berth, the yard’s working blocks, six carriers in their queue', () => {
  const { T } = run(0);
  assert.equal(T.cranes.length, 3);
  assert.equal(T.carriers.length, 6);
  assert.equal(T.ship.length, 8, 'the ship’s eight bays');
  // every bay worked by one crane
  assert.deepEqual(T.cranes.flatMap((c) => c.bays).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
  const n = terminalCounts(T);
  assert.ok(n.ship > 120 && n.yard > 20, JSON.stringify(n));
  assert.ok(T.call && T.call.name, 'a vessel alongside');
  // (its vessels, their calls, its gaps and merges: the place's def, the scene's file, WP-O)
  assert.equal(T.call.name, def.vessels[0].name);
  assert.equal(T.cranes[0].dis, def.call.perBay * T.cranes[0].bays.length);
  assert.ok(def.merges.every((M) => T.L.zones.some((Z) => Z.id === M.id && Z.excl)));
  assert.ok(T.events.some((e) => e.type === 'vesselBerthed'));
});

test('a ship worked: discharged and loaded, she sails and the next comes alongside; every box accounted for; the machines as fast as they go, no faster', { timeout: 120000 }, () => {
  let maxV = 0, maxAcc = 0, minGap = Infinity, minCrane = Infinity, maxJump = 0;
  let prev = null, pos = null;
  const { T } = run(2 * 3600, (T) => {
    for (const c of T.carriers) {
      maxV = Math.max(maxV, c.v);
      if (prev) maxAcc = Math.max(maxAcc, Math.abs(c.v - prev[c.i]) / 0.1);
    }
    prev = T.carriers.map((c) => c.v);
    for (let i = 0; i < T.carriers.length; i++)
      for (let j = i + 1; j < T.carriers.length; j++) minGap = Math.min(minGap, Math.hypot(T.carriers[i].x - T.carriers[j].x, T.carriers[i].z - T.carriers[j].z));
    for (let i = 0; i < T.cranes.length; i++) for (let j = i + 1; j < T.cranes.length; j++) minCrane = Math.min(minCrane, Math.abs(T.cranes[i].x - T.cranes[j].x));
    // (no box jumps: each moves only as what carries it moves)
    if (pos) for (const b of T.boxes) maxJump = Math.max(maxJump, Math.hypot(b.x - pos[b.id][0], b.y - pos[b.id][1], b.z - pos[b.id][2]));
    pos = T.boxes.map((b) => [b.x, b.y, b.z]);
  });
  const sailed = T.events.filter((e) => e.type === 'vesselSailed');
  assert.ok(sailed.length >= 2, `${sailed.length} ships worked in two hours`);
  for (const s of sailed) assert.equal(s.moves, 48, `${s.name}: her moves`);
  assert.ok(sailed[0].minutes > 30 && sailed[0].minutes < 80, `${sailed[0].minutes.toFixed(1)} min a ship`);
  assert.ok(T.stats.discharged >= 48 && T.stats.loaded >= 48, JSON.stringify(T.stats));
  const n = terminalCounts(T);
  assert.equal(Object.values(n).reduce((a, b) => a + b, 0), T.boxes.length, 'every box somewhere');
  assert.ok(maxV <= TERMINAL.carrier.vEmpty + 1e-9, `carriers at most ${TERMINAL.carrier.vEmpty} m/s (${maxV.toFixed(2)})`);
  assert.ok(maxAcc <= TERMINAL.carrier.bMax + 0.3, `their acceleration and braking within ${TERMINAL.carrier.bMax} m/s² (${maxAcc.toFixed(2)})`);
  assert.ok(minGap > 2 * TERMINAL.carrier.halfW, `carriers kept apart (${minGap.toFixed(1)} m)`);
  assert.ok(minCrane >= TERMINAL.crane.clear - 0.01, `cranes kept ${TERMINAL.crane.clear} m apart (${minCrane.toFixed(1)})`);
  assert.ok(maxJump < 1, `no box jumps (${maxJump.toFixed(2)} m in a tenth of a second at most)`);
  console.log(`terminal: ${sailed.map((s) => `${s.name} ${s.moves} moves in ${s.minutes.toFixed(1)} min`).join('; ')}; carriers ${(T.stats.carrierM / 1000).toFixed(1)} km`);
});

test('a crane: its spreader swings on its ropes after the trolley moves and settles; a box set down only when it has', () => {
  const { T } = run(600, (T) => {
    for (const cr of T.cranes) T.maxTh = Math.max(T.maxTh ?? 0, Math.abs(cr.th));
  });
  assert.ok(T.maxTh > 0.005 && T.maxTh < 0.2, `it swings (${T.maxTh.toFixed(3)} rad at most)`);
  // the boxes in the yard on their stacks, on the ship's deck: stacked, a box's height apart
  for (const bl of T.yard) for (const bay of bl) for (const st of bay) st.boxes.forEach((b, k) => assert.ok(Math.abs(b.y - (T.L.G + k * CH)) < 1e-9));
});

test('a carrier’s route: its corners rounded, slower there', () => {
  const R = makeRoute([[0, 0], [30, 0], [30, -20]]);
  assert.ok(Math.abs(R.len - (30 + 20 - 2 * 5 + (Math.PI / 2) * 5)) < 0.3, `${R.len}`);
  assert.equal(R.corners.length, 1);
  assert.ok(R.corners[0].v < 3, 'slow in the turn');
  assert.ok(FT40 > 12);
});
