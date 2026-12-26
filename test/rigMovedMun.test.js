// WP-MUN (FEAT-206): the tank's rounds (tank.rig.json), the helicopter's and the pintle mounts' rounds, its rockets and
// missiles (heli.rig.json) as munitions with a lumped drag and their game numbers, flown by one reader
// (rig/munitions.js flightSpec); the rounds' masses and charges (sim/reaction.js ROUND_MASS) from them; the flare
// (heli.rig.json flare.*) and the small tools (tools.rig.json, ai/agentKit.js TOOLS) as tuning, live. Each the same, to
// the bit, as the code's tables before the move (test/fixtures/rigMovedMun.json, recorded from the code as it was):
// the tables, the drop and fire-control solutions of the tank's rounds, the times of flight and aim of the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../src/sim/tankGun.js';
import * as H from '../src/ai/heliArms.js';
import { ROUND_MASS } from '../src/sim/reaction.js';
import { mountOf } from '../src/ai/mountedGuns.js';
import { TOOLS } from '../src/ai/agentKit.js';
import { munitionsOf, checkMunition, normalizeMunition, flightSpec, allMunitions } from '../src/rig/munitions.js';
import { tuningTable, retune, checkTuning, tuningGroups, setTuningValue } from '../src/rig/rigTuning.js';
import { createHash } from 'node:crypto';
import { suvSpec, makeSuv, stepSuv } from '../src/sim/suvDynamics.js';
import { setMode } from '../src/sim/carPhysics.js';

const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/rigMovedMun.json', import.meta.url), 'utf8'));

test('the tables from the munitions: the same numbers as the code had (the tank’s E is its game.he now)', () => {
  const { E, ...he } = FIX.tank.ROUNDS.he;
  assert.deepEqual(T.ROUNDS, { ...FIX.tank.ROUNDS, he: { ...he, he: E } });
  assert.deepEqual(H.ROUNDS, FIX.heli.ROUNDS);
  assert.deepEqual(H.ROCKETS, FIX.heli.ROCKETS);
  assert.deepEqual(H.MISSILES, FIX.heli.MISSILES);
  assert.deepEqual({ ...H.FLARE }, FIX.heli.FLARE);
  assert.deepEqual(ROUND_MASS, FIX.ROUND_MASS);
  assert.deepEqual(JSON.parse(JSON.stringify({ mg: mountOf({ mountedGun: 'mg' }), hmg: mountOf({ mountedGun: 'hmg' }) })), FIX.mounts);
  assert.deepEqual(JSON.parse(JSON.stringify(TOOLS)), FIX.TOOLS);
});

test('the flights: the tank’s drop and fire control, the others’ time of flight and aim, to the bit', () => {
  const F = FIX.flights;
  for (const kind of ['he', 'apfsds']) {
    const drops = [];
    for (const r of [100, 500, 1000, 2000, 3000, 4500]) for (const el of [0.001, 0.003, 0.01, 0.05]) drops.push(T.dropAt(r, el, kind));
    assert.deepEqual(drops, F['drop:' + kind], kind);
    assert.deepEqual([[70, 0], [500, 2], [2000, -5], [3500, 10]].map(([r, dy]) => T.ballisticSolution(r, dy, kind)), F['sol:' + kind], kind);
  }
  const specs = { ...Object.fromEntries(Object.entries(H.ROUNDS).map(([k, v]) => ['round:' + k, v])), 'rocket:hydra': H.ROCKETS.hydra, ...Object.fromEntries(Object.entries(H.MISSILES).map(([k, v]) => ['missile:' + k, v])) };
  for (const [k, s] of Object.entries(specs)) {
    assert.deepEqual([100, 500, 1500, 3000].flatMap((d) => [0, 40].map((vp) => H.flightTime(s, d, vp))), F['tof:' + k], k);
    assert.deepEqual(
      [
        H.aimSolution([0, 100, 0], [30, 0, 0], s, [800, 0, 200], [5, 0, 0]),
        H.aimSolution([0, 300, 0], [0, 0, 0], s, [1500, 0, -300], [0, 0, 8]),
        H.aimSolution([0, 50, 0], [60, -2, 0], s, [400, 10, 0], [0, 0, 0]),
      ],
      F['aim:' + k],
      k,
    );
  }
});

test('the munitions are sound: the lumped drag, the motor’s accel and the game’s numbers kept; flightSpec', () => {
  for (const r of ['tank#tank', 'heli#heli']) for (const [id, m] of Object.entries(munitionsOf(r))) assert.deepEqual(checkMunition(m), [], `${r}/${id}`);
  assert.ok(allMunitions()['tank#tank/apfsds'] && allMunitions()['heli#heli/aam']);
  const m = normalizeMunition({ calibre: 0.07, mass: 15, v0: 40, drag: { kv: 0.12 }, motor: { accel: 420, burn: 1.8 }, seeker: { type: 'ir', lock: 1.6 }, game: { damage: 350, proximity: 4, vsAir: true, weapon: 'x', bad: NaN, obj: {} } });
  assert.deepEqual(m.game, { damage: 350, proximity: 4, vsAir: true, weapon: 'x' });
  assert.deepEqual(checkMunition(m), []);
  assert.deepEqual(flightSpec(m), { v0: 40, drag: 0.12, accel: 420, burn: 1.8, ir: true, lock: 1.6, amount: 350, fuse: 4, vsAir: true, weapon: 'x' });
  assert.deepEqual(flightSpec({ v0: 1700, drag: { k: 3.5e-5 }, penetration: { mm: 650 }, game: { life: 6 } }), { v0: 1700, k: 3.5e-5, pen: 0.65, life: 6 });
  assert.deepEqual(flightSpec({ v0: 805, drag: { kv: 0.22 }, warhead: { radius: 1.8 }, game: { fragDamage: 30 } }), { v0: 805, drag: 0.22, heR: 1.8, fragAmount: 30 });
  assert.ok(checkMunition({ calibre: 0.1, mass: 1, v0: 10, drag: {}, motor: { burn: 1 } }).length === 2, 'no drag, no thrust or accel');
});

test('the flare and the small tools are live: an edit in the Rig plays at once', () => {
  for (const r of ['heli#heli', 'tools#tools']) assert.deepEqual(checkTuning(tuningTable(r)), [], r);
  const heli = tuningTable('heli#heli'), tools = tuningTable('tools#tools');
  try {
    retune('heli#heli', { ...heli, 'flare.burn': { ...heli['flare.burn'], value: 6 } });
    assert.equal(H.FLARE.burn, 6);
    retune('tools#tools', { ...tools, 'hammer.kg': { ...tools['hammer.kg'], value: 1.4 } });
    assert.equal(TOOLS.hammer.kg, 1.4);
    assert.equal(TOOLS.pickaxe.long, true);
    assert.equal(TOOLS.hammer.long, undefined);
  } finally {
    retune('heli#heli', heli);
    retune('tools#tools', tools);
  }
  assert.equal(H.FLARE.burn, 4.5);
  assert.equal(TOOLS.hammer.kg, 0.9);
});

// (the SUV driven hard: full throttle, a slalom, a lift, full braking and the handbrake, on dry, ice and split grip,
// with ESP and ABS and without: its starter, governor, shifts, converter, traction control, ESP and ABS all at work)
function suvRuns() {
  const out = [];
  const grounds = { dry: () => ({ y: 0, mu: 1, road: true }), ice: () => ({ y: 0, mu: 0.25, road: true }), split: (x, z) => ({ y: 0, mu: z > 0 ? 0.3 : 1, road: true }) };
  for (const [gname, ground] of Object.entries(grounds))
    for (const p of [{}, { esp: false, abs: false }]) {
      const c = makeSuv(suvSpec(p), {});
      c.running = true;
      c.md.we = 750 / 9.549;
      setMode(c, 'D');
      const log = [];
      for (let i = 0; i < 1500; i++) {
        const t = i / 120;
        c.input = { throttle: t < 6 ? 1 : t < 7 ? 0.2 : 0, brake: t >= 9 ? 1 : 0, steer: t > 3 && t < 5 ? 0.8 * Math.sin(t * 3) : t > 7 && t < 9 ? -0.6 : 0, handbrake: t > 11.5 && t < 11.8 };
        stepSuv(c, 1 / 120, { ground });
        if (i % 30 === 0) log.push([c.x, c.z, c.yaw, c.vx, c.vz, c.gear, c.rpm, c.locked, ...c.md.w, ...c.md.pB, c.md.tcCut, ...c.md.espBrake]);
      }
      out.push([gname, JSON.stringify(p), createHash('sha256').update(JSON.stringify(log)).digest('hex'), c.x, c.z]);
    }
  return out;
}

test('the SUV’s per-step numbers from suv.rig.json (start, governor, shift, converter, traction, esp, abs): it drives as before, to the bit; live', () => {
  const T0 = tuningTable('suv#suv');
  assert.deepEqual(tuningGroups(T0).slice(-7), ['start', 'governor', 'shift', 'converter', 'traction', 'esp', 'abs']);
  assert.deepEqual(checkTuning(T0), []);
  assert.deepEqual(suvRuns(), FIX.suvRuns);
  try {
    retune('suv#suv', setTuningValue(T0, 'abs.peak', 0.3));
    assert.notDeepEqual(suvRuns().map((r) => r[2]), FIX.suvRuns.map((r) => r[2]), 'an edit plays at once');
  } finally {
    retune('suv#suv', T0);
  }
  assert.deepEqual(suvRuns(), FIX.suvRuns);
});
