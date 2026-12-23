import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { CREW_CLIPS, CLIP, GUN_DRILL_ACTS, CAPSTAN_ACTS } from '../src/ai/crews/crewClips.js';
import { crewFromGroup, SHIP_CREW_GROUPS } from '../src/ai/crews/crewGroups.js';
import { shipMachine } from '../src/vehicles/water/shipMachine.js';
import { operate, actHandlers, actsOf, drivePivot, pivotValue, machineOf } from '../src/ai/machineOps.js';
import { crewTimeK, shortHandedK, timeK } from '../src/ai/crewSkills.js';

const DT = 1 / 30;
const ENV = { wind: { speed: 6, dir: 180 }, floor: () => -10, near: false };
const GUNCREW = SHIP_CREW_GROUPS.find((g) => g.id === 'ship-gun-crew');

test("a machine's pivots and controls by name, worked by a clip's acts: a turret's traverse moved at each strike, clamped; a control called with its args", () => {
  const fired = [];
  const turret = { pivots: { traverse: { value: 0, min: -1, max: 1 }, hatch: { value: 1 } }, controls: { fire: (gun, o) => (fired.push([gun, o]), { ok: true }) } };
  const M = machineOf(turret);
  const on = actHandlers(M, [{ act: 'strike', pivot: 'traverse', by: 0.3 }, { act: 'strike', control: 'fire', args: ['main'], with: () => [{ lit: true }] }]);
  // the maul's clip played five times over: its strike act each time
  let u = 0;
  for (let k = 0; k < 5 * 60; k++) {
    const u1 = u + 1 / 60;
    for (const a of actsOf(CREW_CLIPS, CLIP.maul, u, Math.min(1, u1))) on[a.act]?.({}, {});
    u = u1 >= 1 ? 0 : u1;
  }
  assert.equal(pivotValue(M, 'traverse'), 1, 'five strikes of 0.3: clamped at its max');
  assert.equal(fired.length, 5);
  assert.deepEqual(fired[0], ['main', { lit: true }]);
  assert.deepEqual(operate(M, { pivot: 'hatch', set: 0 }), { ok: true, value: 0 });
  assert.ok(Math.abs(drivePivot(M, 'traverse', -0.5, 2)) < 1e-12, 'driven back at 0.5 a second for 2 s');
  assert.equal(operate(M, { pivot: 'nope', set: 1 }).ok, false);
  assert.equal(operate(M, { control: 'nope' }).ok, false);
});

test("her machine: the capstan's pawls knocked out by the maul's act, a gun's controls and pivots by name", () => {
  const ship = new Frigate({});
  const M = shipMachine(ship);
  assert.equal(shipMachine(ship), M, 'made once');
  assert.equal(ship.capstan.pawls, true);
  const on = actHandlers(M, [CAPSTAN_ACTS.pawls]);
  on.strike({}, {});
  assert.equal(ship.capstan.pawls, false);
  assert.equal(pivotValue(M, 'gun.starboard.7.lid'), ship.guns['gun.starboard.7'].lid);
  const r = operate(M, { control: 'elevate', args: ['gun.starboard.7'] }, 0.02);
  assert.ok(r && r.ok !== false, `laid: ${r?.reason}`);
  assert.ok(Math.abs(pivotValue(M, 'gun.starboard.7.elevation') - 0.02) < 1e-9, 'its elevation by name');
  assert.ok(!Object.keys(ship).includes('_machine'), 'not saved with her');
});

/** A gun's crew from the gun-crew group aboard her: quarters at its gun from the start (its standing order); the drill to ready, then fire. */
function drill(o = {}) {
  const ship = new Frigate({});
  const crew = crewFromGroup(ship, GUNCREW, { seed: 3 });
  if (o.down) {
    const m = crew.men.find((q) => q.role === 'seaman');
    m.dead = true;
    m.hurt = { t: 0, lasting: true };
  }
  const run = (sec, until) => {
    for (let k = 0, n = Math.round(sec / DT); k < n; k++) {
      crew.step(DT);
      ship.step(DT, ENV);
      if (until?.()) return true;
    }
    return false;
  };
  const gc = () => crew.guns['gun.starboard.7'];
  assert.ok(run(5, () => gc()), 'to quarters at their gun by its standing order');
  const t0 = crew.t;
  if (o.callAway) {
    run(30);
    crew.preempt(gc().m.loader, { kind: 'test' });
  }
  assert.ok(run(400, () => gc().state === 'ready'), `ready (${gc().state})`);
  const tReady = crew.t - t0;
  const G = gc();
  const g = ship.guns['gun.starboard.7'];
  crew.order('fire', 'starboard');
  assert.ok(run(60, () => g.fired > 0), 'fired');
  return { ship, crew, G, tReady, g };
}

test('a gun crew from the gun-crew group runs its drill from its clips’ acts (sponge, load, ram, prime, lay) and fires; with a man down the others double up, slower', () => {
  const A = drill();
  assert.equal(A.G.hands.length, 4, 'four at the gun, the boy at the powder');
  const acts = A.G.log.filter((l) => l.clip);
  const order = acts.map((l) => l.act);
  assert.deepEqual(order.slice(0, 7), ['sponge', 'loadCartridge', 'loadWad', 'loadShot', 'ram', 'prime', 'elevate'], order.join(' '));
  for (const l of acts) {
    const B = Object.values(GUN_DRILL_ACTS).find((b) => b.control === l.act);
    assert.equal(l.clip, B.clip, `${l.act} by ${B.clip}`);
    const at = CREW_CLIPS[l.clip].acts.find((a) => a.act === B.act).u;
    assert.ok(l.u >= at && l.u < at + 0.05, `${l.act} at its clip's act (${l.u.toFixed(3)} ~ ${at})`);
    assert.equal(l.role, B.role, `${l.act} done by the ${B.role}`);
    assert.ok(l.ok, `${l.act} ok`);
  }
  assert.ok(A.G.log.some((l) => l.act === 'fire' && l.clip === CLIP.touch && l.ok), 'fired by the linstock’s act');
  // a man down: three at the gun, their posts doubled; the drill slower by crewSkills' shortHandedK, and the walking between posts
  const B = drill({ down: true });
  assert.equal(B.G.hands.length, 3);
  assert.ok(B.G.m.tackle === B.G.m.sponger || B.G.m.tackle === B.G.m.loader, 'the tackle doubled');
  assert.ok(Math.abs(B.G.k / A.G.k - shortHandedK(3, 4)) < 1e-9, `slower by ${shortHandedK(3, 4).toFixed(2)}×`);
  assert.ok(B.tReady > A.tReady * 1.12, `ready in ${A.tReady.toFixed(0)} s with four, ${B.tReady.toFixed(0)} s with three`);
  assert.ok(B.g.fired > 0);
  assert.equal(crewTimeK(null, 4, 4), 1);
  assert.ok(Math.abs(crewTimeK(0.7, 2, 4) - timeK(0.7) * shortHandedK(2, 4)) < 1e-12 && shortHandedK(2, 4) > shortHandedK(3, 4));
});

test('a man called away in the middle of the drill: the rest take his post, finish it and fire', () => {
  const C = drill({ callAway: true });
  assert.equal(C.G.hands.length, 3);
  assert.ok(C.G.log.some((l) => /a man down/.test(l.text ?? '')));
  assert.ok(C.g.fired > 0);
});
