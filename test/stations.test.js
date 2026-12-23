import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { Crew, deckOf } from '../src/ai/crews/crew.js';
import { stationsOf, stationAt, matchStations, slotStations, stationWorld, holdStation, memberWorld, isStationSlot, stationIdOf } from '../src/ai/stations.js';
import { subLayout } from '../src/vehicles/water/subLayout.js';
import { SubCrew, subHomeStations } from '../src/ai/crews/subCrew.js';
import { normalizeGroup, placeMembers, formationSlots } from '../src/ai/groups.js';

const D = Math.PI / 180;
const windDirFor = (twa) => (Math.atan2(Math.sin(twa * D), -Math.cos(twa * D)) * 180) / Math.PI;

test('the frigate names her stations in her frame: each gun crew, the braces and lines, the capstan bars, the yards, the helm, the pumps', () => {
  const ship = new Frigate({});
  const S = stationsOf(ship);
  assert.ok(S.size > 500, `${S.size} stations`);
  for (const id of ['gun.gun.starboard.7.captain', 'gun.gun.starboard.7.sponger', 'gun.gun.starboard.7.loader', 'gun.gun.starboard.7.tackle', 'gun.gun.starboard.7.powder', 'capstan.0.0', 'capstan.0.1', 'helm.0', 'pump.0']) assert.ok(S.has(id), id);
  assert.equal(matchStations(ship, 'brace.mainYard.brace.*.*').length, 6, 'the main yard: three hands on each brace');
  assert.equal(matchStations(ship, 'capstan.*.0').length, 10, 'an outer man at each of ten bars');
  const yard = matchStations(ship, 'yard.mainTopsailYard.*');
  assert.ok(yard.length >= 6 && yard.every((id) => stationAt(ship, id).aloft), 'out on the main topsail yard: aloft');
  for (const id of matchStations(ship, 'gun.**')) assert.notEqual(deckOf(stationAt(ship, id).at), 'aloft', id);
  // a group's slots: patterns expanded in order, dealt round the members
  assert.ok(isStationSlot('station:helm.0') && stationIdOf('station:helm.0') === 'helm.0' && !isStationSlot('helm.0'));
  const ids = slotStations(['station:gun.gun.starboard.7.*', 'station:helm.0'], ship, 12);
  assert.equal(ids[0], 'gun.gun.starboard.7.captain');
  assert.ok(ids.includes('helm.0'));
  // the same ship's stations made once
  assert.equal(stationsOf(ship), S);
});

test('a station is where she is: through her turn and heel; a man kept at his walks back to it', () => {
  const ship = new Frigate({ sails: 'set', x: 30, z: -12, heading: 0.7 });
  ship.steer(0.7);
  const env = { wind: { speed: 14, dir: windDirFor(90) }, near: false };
  for (let k = 0; k < 30 * 60; k++) ship.step(1 / 30, env);
  assert.ok(Math.abs(ship.state.heel) > 4 * D, `heeled ${(ship.state.heel / D).toFixed(1)}°`);
  const W = stationWorld(ship, 'gun.gun.starboard.7.captain');
  const q = stationAt(ship, 'gun.gun.starboard.7.captain');
  assert.deepEqual(W.p, ship.toWorld(q.at));
  // port and starboard of her deck: one side higher in the world as she heels
  const a = stationWorld(ship, 'gun.gun.port.7.captain').p, b = W.p;
  const span = Math.abs(stationAt(ship, 'gun.gun.port.7.captain').at[2] - q.at[2]);
  const want = span * Math.sin(Math.abs(ship.state.heel));
  assert.ok(Math.abs(a[1] - b[1]) > 0.15 && Math.abs(Math.abs(a[1] - b[1]) - want) < 0.12, `heeled: the two sides ${Math.abs(a[1] - b[1]).toFixed(2)} m apart in height (${want.toFixed(2)} by her heel)`);
  const m = { p: [q.at[0] - 3, q.at[1], q.at[2]], yaw: 0, station: q.id };
  let at = false;
  for (let k = 0; k < 120 && !at; k++) at = holdStation(m, ship, 1 / 30);
  assert.ok(at && m.p.every((v, i) => Math.abs(v - q.at[i]) < 1e-9), 'back at his station');
  assert.deepEqual(memberWorld(m, ship), ship.toWorld(q.at));
});

test("a crew's man with a station stands by at it (not his idle duties), on her deck in her frame while she sails heeled", () => {
  const ship = new Frigate({ sails: 'set' });
  ship.steer(0);
  const crew = new Crew(ship, { size: 12, seed: 5 });
  const ids = slotStations(['station:gun.gun.starboard.*.captain', 'station:brace.mainYard.brace.*.*'], ship, 12);
  crew.men.forEach((m, k) => (m.station = ids[k]));
  const env = { wind: { speed: 12, dir: windDirFor(80) }, near: false };
  let maxHeel = 0;
  for (let k = 0; k < 30 * 90; k++) {
    crew.step(1 / 30);
    ship.step(1 / 30, env);
    if (k % 30 === 0) ship.trim(0.3);
    maxHeel = Math.max(maxHeel, Math.abs(ship.state.heel));
  }
  assert.ok(maxHeel > 3 * D, `she heeled ${(maxHeel / D).toFixed(1)}°`);
  for (const m of crew.men) {
    const q = stationAt(ship, m.station);
    assert.ok(Math.hypot(m.p[0] - q.at[0], m.p[2] - q.at[2]) < 0.7, `${m.name} at ${m.station} (${m.p.map((v) => v.toFixed(1))})`);
    assert.ok(Math.abs(m.p[1] - q.at[1]) < 0.3 && deckOf(m.p) !== 'aloft', `${m.name} on her deck`);
    const w = crew.worldOf(m);
    assert.ok(Math.hypot(...w.map((v, i) => v - ship.toWorld(m.p)[i])) < 1e-9, 'his place in the world is hers');
  }
});

test("the sub's men at their home stations below, named as a group's slot names them", () => {
  const L = subLayout();
  const H = subHomeStations(L, 40);
  assert.equal(H.length, 40);
  assert.ok(H.some((q) => q.id === 'home.helm.0') && H.some((q) => q.id === 'mess.fore.0'));
  const sub = { L, state: 'dived', clearing: null, seq: null, damage: { sunk: false }, hatchWant: {} };
  const crew = new SubCrew(sub, { size: 40 });
  sub.crew = crew;
  for (const m of crew.men) assert.deepEqual(m.p, stationAt(sub, m.station).at, m.station);
  assert.ok(stationAt(sub, 'helm'), 'her layout’s posts too');
});

test("a group at stations: its formation's slots kept (station:<id> only), its members given them; a plain group as it was", () => {
  const g = normalizeGroup({ kind: 'crew', members: [{ species: 'deer', count: 1 }], formation: { shape: 'stations', slots: ['station:helm.0', 'not a slot', 'station:pump.*'] } });
  assert.deepEqual(g.formation.slots, ['station:helm.0', 'station:pump.*']);
  const plain = normalizeGroup({ kind: 'squad' });
  assert.ok(!('slots' in plain.formation) && !('vessel' in plain.behaviour), 'nothing added to a group that has none');
  assert.equal(normalizeGroup({ kind: 'crew', behaviour: { vessel: 'frigate' } }).behaviour.vessel, 'frigate');
  assert.equal(normalizeGroup({ kind: 'crew', behaviour: { vessel: 'zeppelin' } }).behaviour.vessel, undefined);
  const lib = [{ name: 'Hand', kind: 'human' }];
  const L = placeMembers({ kind: 'crew', members: [{ agent: 'Hand', count: 3 }], formation: { shape: 'stations', slots: ['station:helm.0', 'station:helm.1'] } }, lib);
  assert.deepEqual(L.map((m) => m.stationSlot), ['station:helm.0', 'station:helm.1', 'station:helm.0']);
  assert.equal(formationSlots('stations', 3, 1).length, 3, 'with no vessel: a line');
});
