import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/editor/sceneKeys.js';
import { kindScale, effectiveTraffic, TRAFFIC_RULES } from '../src/world/transport/routes/flowSpec.js';
import { readRoadTraffic } from '../src/world/transport/routes/roadTrafficHook.js';
import { flowNearOf } from '../src/world/transport/routes/traffic.js';
import { settle } from '../src/world/life/life.js';
import { readCityLife, writeCityLife } from '../src/world/life/cityLifeSettings.js';
import { cityTrafficPlans, sceneRoads } from '../src/editor/assistantCityTraffic.js';
import { pickToolGroups, TOOLS } from '../src/editor/assistantTools.js';

// FEAT-247 (5), (6), (7), (9): side streets' smaller default density; the city's flow distance and its buses' hours as
// the scene's settings, in the editor and by the assistant; the assistant's road density tool
const place = (key = 'city') => {
  const S = diskScene('portCity');
  return { zones: S.zones, zone: key, objects: S.zones[key].objects };
};

test('a road left alone has its kind’s density: a side street less than a main road; the baked side streets carry theirs', () => {
  assert.ok(kindScale('street') < kindScale('road') && kindScale('avenue') === kindScale('road'));
  assert.equal(effectiveTraffic(undefined, true, 'street').scale, kindScale('street'));
  assert.equal(effectiveTraffic(undefined, true, 'road').scale, undefined, '1: left out');
  const S = place();
  const street = sceneRoads(S).find((r) => /^Street/.test(r.name));
  const avenue = sceneRoads(S).find((r) => /^Avenue/.test(r.name));
  assert.equal(readRoadTraffic(S, street.id).scale, kindScale('street'));
  assert.equal(readRoadTraffic(S, avenue.id).scale, 1);
});

test('the assistant sets a road’s density by name or a match; reset is its kind’s default', () => {
  const S = place();
  const r = cityTrafficPlans.setRoadTraffic({ match: 'Street', density: 0.6 }, { scene: S });
  assert.ok(r.result.roads.length >= 3 && r.result.roads.every((q) => q.density === 0.6), r.summary);
  const one = cityTrafficPlans.setRoadTraffic({ route: 'Avenue 1 (east–west)', on: false }, { scene: S });
  assert.equal(one.result.roads[0].on, false);
  assert.throws(() => cityTrafficPlans.setRoadTraffic({ route: 'Nowhere', density: 1 }, { scene: S }), /No road/);
});

test('the city’s flow distance and buses’ hours: read, set (kept in range, times checked), live on a kept city', () => {
  const S = place();
  const L = readCityLife(S);
  assert.equal(L.flowNear, TRAFFIC_RULES.city.near);
  assert.deepEqual([L.buses.on, L.buses.every, L.buses.first, L.buses.last], [true, 60, '06:00', '23:00']);
  const r = cityTrafficPlans.setCityLife({ flowNear: 220, every: 30, first: '7:00' }, { scene: S });
  assert.equal(S.zones.city.city.flowNear, 220);
  assert.deepEqual(S.zones.city.city.buses, { every: 30, first: '07:00', last: '23:00' });
  assert.match(r.summary, /every 30 min, 07:00–23:00/);
  assert.equal(writeCityLife(S, { flowNear: 1e6 }).flowNear, L.range[1]);
  assert.throws(() => writeCityLife(S, { buses: { first: '23:30' } }), /after the last/);
  assert.equal(writeCityLife(S, { timetable: false }).buses.on, false);
  assert.equal(writeCityLife(S, { flowNear: null }).flowNearDefault, true);
  // (a city kept going takes them at once)
  const bus = { kind: 'bus', stops: [{ at: 0, k: 0 }, { at: 300, k: 1 }], loopLen: 600 };
  const city = { opts: { buses: true }, cars: [bus] };
  settle(city, { flowNear: 300, buses: { every: 20, first: '08:00', last: '20:00' } });
  assert.equal(flowNearOf(city), 300);
  assert.equal(bus.timetable.period, 20 * 60);
  assert.equal(flowNearOf({ opts: {} }), TRAFFIC_RULES.city.near);
});

test('the tools listed, and picked by their words', () => {
  for (const n of ['setRoadTraffic', 'getCityLife', 'setCityLife']) assert.ok(TOOLS.some((t) => t.name === n), n);
  assert.ok(pickToolGroups('make the side streets quieter, traffic density 0.3').includes('transport'));
  assert.ok(pickToolGroups('buses every 30 minutes from 07:00').includes('transport'));
});
