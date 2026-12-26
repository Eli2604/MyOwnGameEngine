import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { Crew, CREW_ORDERS } from '../src/ai/crews/crew.js';
import { crewFromGroup, SHIP_CREW_GROUPS } from '../src/ai/crews/crewGroups.js';

/*
 * FEAT-241 (3): the pirates' yards stayed braced for the old wind while their crew's brace order waited behind
 * beat-to-quarters (it takes every free hand to the guns). Bracing is the crew's first job: the brace order takes
 * the hands it needs off the guns at once (its preempt rule, data), and they go back to their guns when it is done.
 */

const DT = 1 / 30;
const ENV = { wind: { speed: 6, dir: 180 }, floor: () => -10, near: false };

function run(ship, crew, sec, until) {
  for (let k = 0; k < Math.round(sec / DT); k++) {
    crew.step(DT);
    ship.step(DT, ENV);
    if (until?.()) return k * DT;
  }
  return null;
}

for (const [name, make] of [
  ['the pirates (a crew of hands)', () => { const ship = new Frigate({}); return { ship, crew: new Crew(ship, { size: 50, seed: 4, pace: 1, pirate: true }) }; }],
  ['her crew as a group (its file\'s orders)', () => { const ship = new Frigate({}); return { ship, crew: crewFromGroup(ship, SHIP_CREW_GROUPS.find((g) => g.id === 'ship-frigate-crew'), { seed: 7 }) }; }],
]) {
  test(`at quarters, ${name}: a brace order is hauled at once (not starved by the guns), and the hands go back to their guns`, () => {
    const { ship, crew } = make();
    run(ship, crew, 1);
    const Q = crew.order('beatToQuarters', 'starboard');
    run(ship, crew, 4);
    assert.equal(Q.state, 'manned');
    const atGuns = () => crew.men.filter((m) => m.task === Q).length;
    const before = atGuns();
    assert.ok(before > 10, `${before} at the guns`);
    const Y = ship.yards.mainYard;
    const want = Y.brace > 0 ? -0.6 : 0.6;
    const B = crew.order('brace', want);
    const b0 = Y.brace;
    const hauled = run(ship, crew, 6, () => Math.abs(Y.brace - b0) > 0.05);
    assert.ok(hauled != null, 'the main yard moving within 6 s of the order');
    run(ship, crew, 120, () => B.done);
    assert.ok(B.done && B.ok, `braced (${B.state}, ${B.reason ?? ''})`);
    for (const Yd of Object.values(ship.yards)) assert.ok(Math.abs(Yd.brace - want) < 0.02, `${Yd.id} at ${Yd.brace.toFixed(2)}`);
    // back at their guns
    run(ship, crew, 20);
    assert.ok(atGuns() >= before - 1, `${atGuns()} at the guns again (${before} before)`);
    assert.equal(Q.state, 'manned');
  });
}

test('the brace order\'s rule is data: it may take men off the guns (below 61) from the moment it is given', () => {
  assert.deepEqual(CREW_ORDERS.brace.preempt, [{ after: 0, below: 61 }]);
  assert.ok(CREW_ORDERS.beatToQuarters.priority < 61);
});
