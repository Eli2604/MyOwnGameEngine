import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { CREW_ORDERS } from '../src/ai/crews/crew.js';
import { crewFromGroup, SHIP_CREW_GROUPS } from '../src/ai/crews/crewGroups.js';
import { startFire, stepShipFire } from '../src/vehicles/water/shipFire.js';
import { normalizeOrder, normalizeOrders, mergeOrders, pickMembers, driveRate, preemptBelow, whenHolds } from '../src/ai/orders.js';
import { normalizeGroup } from '../src/ai/groups.js';
import { DECK_Y } from '../src/vehicles/water/frigateLayout.js';

const DT = 1 / 30;
const ENV = { wind: { speed: 6, dir: 180 }, floor: () => -10, near: false };
const FRIGATE = SHIP_CREW_GROUPS.find((g) => g.id === 'ship-frigate-crew');

test('an order as data: made sound, merged over the defaults field by field, kept by a group', () => {
  assert.equal(normalizeOrder({ id: '1bad' }), null);
  assert.equal(normalizeOrder(null), null);
  const o = normalizeOrder({ id: 'fireParty', priority: 140, when: 'sometimes', claim: { role: 'any', n: 6.4 }, drives: { control: 'fire.douse', ratePerMan: 0.1 }, preempt: [{ after: 10, below: 80 }, { after: 3, below: 60 }], junk: 1 });
  assert.deepEqual(o, { id: 'fireParty', priority: 100, claim: { n: 6 }, drives: { control: 'fire.douse', by: 'man', ratePerMan: 0.1 }, preempt: [{ after: 3, below: 60 }, { after: 10, below: 80 }] });
  assert.deepEqual(normalizeOrder({ id: 'beatToQuarters', arg: 'starboard', o: { guns: 1, only: ['gun.starboard.7'], f: () => 1 } }), { id: 'beatToQuarters', arg: 'starboard', o: { guns: 1, only: ['gun.starboard.7'] } });
  const M = mergeOrders(CREW_ORDERS, [{ id: 'fireParty', claim: { n: 6 } }, { id: 'pump', label: 'Man the pumps' }]);
  assert.equal(M.fireParty.claim.n, 6);
  assert.deepEqual(M.fireParty.claim.role, CREW_ORDERS.fireParty.claim.role, 'the rest of its claim kept');
  assert.equal(M.fireParty.priority, 80);
  assert.equal(M.pump.label, 'Man the pumps');
  assert.equal(normalizeOrders('x').length, 0);
  // a group keeps its orders (none: no key)
  const G = normalizeGroup(FRIGATE);
  assert.ok(G.behaviour.orders.some((q) => q.id === 'setSail' && q.claim.role[0] === 'topman'));
  assert.ok(!('orders' in normalizeGroup({ kind: 'crew' }).behaviour));
  assert.ok(whenHolds({ when: 'leaks' }, { leaks: () => true }) && !whenHolds({ when: 'ordered' }, { ordered: true }));
});

test('whom an order takes: the free by its roles then the nearest; by its preempt rules, men off lower orders as time passes', () => {
  const low = { kind: 'setSail', priority: 40 }, guns = { kind: 'beatToQuarters', priority: 60 }, other = { kind: 'fireParty', priority: 80 };
  const men = [
    { id: 1, role: 'seaman', p: 5, task: null },
    { id: 2, role: 'topman', p: 9, task: null },
    { id: 3, role: 'seaman', p: 1, task: low },
    { id: 4, role: 'gunner', p: 0, task: guns },
    { id: 5, role: 'seaman', p: 2, task: other },
  ];
  const o = (t, order = CREW_ORDERS.fireParty) => ({ taskOf: (m) => m.task, distance: (m, q) => Math.abs(m.p - q), order, t });
  const ids = (L) => L.map((m) => m.id);
  assert.deepEqual(ids(pickMembers(men, { n: 2, near: 0 }, o(0))), [1, 2], 'the free, nearest first');
  assert.deepEqual(ids(pickMembers(men, { n: 2, near: 0, role: ['topman'] }, o(0))), [2, 1], 'the topman first');
  assert.deepEqual(ids(pickMembers(men, { n: 2, near: 0, role: ['topman'], strict: true }, o(0))), [2], 'only topmen');
  assert.deepEqual(ids(pickMembers(men, { n: 4, near: 0 }, o(0))), [1, 2], 'not yet: none taken off');
  assert.deepEqual(ids(pickMembers(men, { n: 4, near: 0 }, o(3.5))), [1, 2, 3], 'after 3 s: off the sails');
  assert.deepEqual(ids(pickMembers(men, { n: 5, near: 0 }, o(11))), [1, 2, 3, 4], 'after 10 s: off the guns too, never off another fire');
  assert.deepEqual(ids(pickMembers(men, { n: 5, near: 0 }, o(99, CREW_ORDERS.setSail))), [1, 2], 'an order with no preempt rules takes only the free');
  assert.equal(preemptBelow(CREW_ORDERS.fireParty, 4), 60);
  assert.equal(driveRate({ by: 'share', rate: 1 }, 3, 6), 0.5);
  assert.equal(driveRate({ by: 'man', ratePerMan: 650, max: 1000 }, 3), 1000);
  assert.equal(driveRate({ by: 'share' }, 0, 6), 0);
});

/** Her crew from the frigate-crew group, and a run of the clock (crew, ship; a fire's step if any). */
function make(def = FRIGATE, o = {}) {
  const ship = new Frigate({});
  const crew = crewFromGroup(ship, def, { seed: o.seed ?? 3 });
  const F = { ship, crew, level: 0, mode: 'underWay', pr: { params: { seed: 2 } } };
  const sim = { world: { time: 0, events: [], frigates: [F] } };
  crew.owner = F;
  const run = (sec, until, each) => {
    const n = Math.round(sec / DT);
    for (let k = 0; k < n; k++) {
      sim.world.time += DT;
      crew.step(DT);
      ship.step(DT, ENV);
      if (F.fires?.length) stepShipFire(sim, F, DT);
      each?.(k);
      if (until?.()) return true;
    }
    return false;
  };
  return { ship, crew, F, sim, run };
}

test("make sail (its order as data): the topmen of the group go aloft, its seamen tail on; the set rises only while they haul", () => {
  const { ship, crew, run } = make();
  run(1);
  const s = ship.sails.mainTopsail;
  const T = crew.order('setSail', 'mainTopsail');
  assert.equal(T.priority, 40);
  assert.deepEqual(T.order.claim.role, ['topman', 'seaman']);
  let rose = 0, roseWhileNot = 0, prev = s.set;
  const done = run(240, () => T.done, () => {
    if (s.set > prev + 1e-9) {
      rose++;
      if (!T.hauling) roseWhileNot++;
    }
    prev = s.set;
  });
  assert.ok(done && T.ok, `set (${T.state})`);
  assert.ok(T.topmen.length >= 4 && T.topmen.every((m) => m.role === 'topman'), `aloft: ${T.topmen.map((m) => m.role)}`);
  assert.ok(T.gang.length >= 6 && T.gang.every((m) => m.role !== 'topman'), `on the lines: ${[...new Set(T.gang.map((m) => m.role))]}`);
  assert.ok(rose > 100 && roseWhileNot === 0, `the set rose in ${rose} steps, all of them hauling`);
  assert.ok(s.set > 0.99);
});

test('a fire preempts: with every hand at the sail the fire party is called off the sheets after a while, fights it, and they come back to finish', () => {
  // (a small crew, all at the sail: four topmen and nine hands)
  const def = { ...FRIGATE, id: 'small', members: [{ ...FRIGATE.members[1], count: 4 }, { ...FRIGATE.members[2], count: 9 }], formation: { shape: 'stations', slots: [] } };
  const { ship, crew, F, sim, run } = make(def);
  run(1);
  const s = ship.sails.mainTopsail;
  const T = crew.order('setSail', 'mainTopsail');
  assert.ok(run(200, () => T.state === 'haul' && T.gang.some((m) => m.hauling)), `hauling (${T.state})`);
  const gang0 = T.gang.slice();
  const free0 = crew.men.filter((m) => !m.task).length;
  // a fire on her deck right by the gang
  const g = gang0[0].p;
  const f = startFire(sim, F, [g[0] + 1, DECK_Y.upper + 0.2, g[2]], 'test');
  let called = [], tCall = null, partyMax = 0;
  run(120, () => !F.fires.length, () => {
    const party = gang0.filter((m) => m.fire === f);
    if (party.length && !called.length) {
      called = party;
      tCall = f.t;
    }
    partyMax = Math.max(partyMax, f.party.length);
  });
  assert.ok(called.length >= 1, `${called.length} of the gang called off to it (${free0} were free)`);
  assert.ok(called.every((m) => !T.gang.includes(m) && !m.hauling), 'off the sheets: out of the gang, not hauling');
  assert.ok(tCall >= 3, `not before its preempt rule allowed (3 s): ${tCall?.toFixed(1)} s`);
  assert.ok(partyMax >= 3, `the party: ${partyMax}`);
  assert.ok(crew.log.some((l) => /called off setSail mainTopsail to fireParty/.test(l.text)), 'said so');
  assert.ok(!F.fires.length, 'the fire put out');
  // their places filled again, the sail set home
  assert.ok(run(240, () => T.done), `the sail finished (${T.state})`);
  assert.ok(T.ok && s.set > 0.99);
});

test("a carpenter's party (a standing order of the group's): her carpenters to the leak, the hands they drive kept on her", () => {
  const { ship, crew, run } = make();
  run(1);
  ship.damage = { leaks: [{ q: [4, -1.2, 4.8] }], hull: 1 };
  let at = 0;
  run(60, () => (ship.repairHands ?? 0) >= 2, () => (at = Math.max(at, ship.repairHands ?? 0)));
  const T = crew.tasks.find((q) => q.kind === 'carpenter');
  assert.ok(T, 'given by itself (when: leaks)');
  assert.ok(T.men.filter((m) => m.role === 'carpenter').length === 2, 'her two carpenters first');
  assert.ok(at >= 2, `${at} at it`);
  ship.damage.leaks = [];
  run(3);
  assert.ok(T.done && T.ok && !ship.repairHands, 'plugged: done, back to their stations');
});
