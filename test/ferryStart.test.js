// FEAT-475, WP-FALKLANDS2: the start aboard the ferry (src/world/transport/routes/ferryArrival.js): its deck a walk body
// riding with it (ferryAfloat.js deckBoxes), a ferry put on its last leg coming in to the station (service.js arriveAt),
// the start's states, the walk put on its deck facing the bow (player/trainRide.js boardStart).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeService, arriveAt, stepService, legRunInside } from '../src/world/transport/routes/service.js';
import { ferryAfloat, deckBoxes } from '../src/world/transport/routes/ferryAfloat.js';
import { ABOARD } from '../src/world/transport/routes/ferryPlan.js';
import { wantAboard, pickStation, stepAboard, aboardSpot, approachFrom, FERRY_START } from '../src/world/transport/routes/ferryArrival.js';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop } from '../src/world/transport/routes/routes.js';
import { bodyFloorAt, bodySolidAt } from '../src/sim/walkBodies.js';
import { boardStart } from '../src/player/trainRide.js';
import { tuningTable } from '../src/rig/rigTuning.js';

const H = 3600;
const seaRoute = (id, points) => normalizeRoute({ id, kind: 'sea', name: id, points, vessel: 'motor' });
function twoPiers() {
  let r = seaRoute('sound', [[100, 300], [1900, 300]]);
  r = addStop(r, { id: 'pier-a', name: 'Pier A', kind: 'port', s: 0 });
  r = addStop(r, { id: 'pier-b', name: 'Pier B', kind: 'port', s: 1800 });
  return { routes: [r], transport: { lines: [{ id: 'f', name: 'Sound ferry', mode: 'sea', vehicle: { kind: 'ferry' }, stops: ['pier-a', 'pier-b'], pattern: 'there-and-back', schedules: [{ every: 120, first: '08:00', last: '18:00' }] }] } };
}

test('its deck: the main deck as drawn over the keel, rails round it, the saloon; you start on the open deck aft (the rig\'s deck.*, the plan\'s decks)', () => {
  const F = ferryAfloat();
  const D = deckBoxes(F);
  const T = tuningTable('transit#ferry');
  const level = ABOARD.plan.decks.main.y;
  assert.equal(D.start[0], T['deck.startX'].value);
  assert.equal(D.start[1], level);
  // (a body of it where the float is: its keel at y 0 here, level, heading east)
  const b = { boxes: D.boxes, origin: [500, -1.8, 300], yaw: 0, moving: true };
  const w = { walkBodies: [b] };
  const top = bodyFloorAt(w, 500 + D.start[0], 300, 10);
  assert.ok(Math.abs(top - (level - 1.8)) < 1e-9, `the deck under the start (${top})`);
  assert.equal(bodySolidAt(w, 500 + D.start[0], top + 0.5, 300), false, 'room to stand there');
  assert.equal(bodySolidAt(w, 500 + 4, top + 1, 300), true, 'the saloon is in the way');
  assert.equal(bodySolidAt(w, 500 + D.start[0], top + 0.5, 300 + F.width / 2 - 0.05), true, 'a rail along its side');
});

test('a ferry put on its last leg, coming in to the station in about the time asked, on this world\'s water', () => {
  const svc = makeService({ ...twoPiers(), t: 9 * H });
  const inside = (x, z) => x > 600 && x < 1950 && z > 0 && z < 600;
  {
    const r = arriveAt(svc, 'pier-b', { secs: 60, inside });
    assert.ok(r, 'a ferry coming in');
    const v = svc.vehicles.find((u) => u.id === r.vehicle);
    assert.equal(v.phase, 'run');
    assert.equal(v.arriving, v.leg, 'marked: straight in to its berth');
    assert.equal(v.trip.L.st[v.trip.ord[v.k + 1]].id, 'pier-b', 'its leg ends at the station');
    assert.ok(inside(v.x, v.z), 'it starts on the water of this world');
    assert.ok(r.secs > 20 && r.secs <= 61, `about a minute out (${r.secs} s)`);
    // (on time: its trip arrives when it gets there)
    const due = v.trip.times[v.k + 1].arr;
    assert.ok(Math.abs(due - (svc.t + r.secs)) < 1);
    // the service's arithmetic brings it in
    stepService(svc, r.secs + 30);
    assert.ok(svc.log.some((e) => e.what === 'arrive' && e.vehicle === v.id && e.station === 'pier-b'), 'it arrived');
    // (a station no ferry calls at: none)
    assert.equal(arriveAt(svc, 'nowhere', { secs: 60 }), null);
  }
});

test('the start\'s station: the one named, else the nearest within reach of the walk-in', () => {
  const svc = makeService({ ...twoPiers(), t: 9 * H });
  assert.equal(pickStation(svc, [1880, 290]).id, 'pier-b');
  assert.equal(pickStation(svc, [120, 300]).id, 'pier-a');
  assert.equal(pickStation(svc, [1000, 300 + FERRY_START.near + 10]), null, 'none near');
  assert.equal(pickStation(svc, [0, 0], 'pier-b').id, 'pier-b');
});

test('the start\'s states: asked from the walk-in start, the ferry sailing, its deck ready, the walk aboard facing the bow', () => {
  const svc = makeService({ ...twoPiers(), t: 9 * H });
  const deck = { boxes: deckBoxes().boxes, start: deckBoxes().start, origin: [1700, -1.8, 300], yaw: 0.3, moving: true };
  const w = { time: 0, size: [2000, 40, 600], walkBodies: [] };
  const T = { svc, afloat: null };
  const sim = { world: w, spawn: { p: [1880, null, 290], yaw: 0, aboard: { station: 'pier-b', secs: 60 } } };
  stepAboard(sim, T);
  assert.equal(w.aboard.state, 'sailing', w.aboard.why);
  assert.equal(w.aboard.station, 'pier-b');
  // (its float put on the water by the ferries' step: its deck a walk body)
  T.afloat = { boats: new Map([[w.aboard.vehicle, { deck }]]) };
  w.walkBodies.push(deck);
  stepAboard(sim, T);
  assert.equal(w.aboard.state, 'ready');
  const spot = aboardSpot(w.aboard);
  assert.ok(Math.abs(spot.yaw - (0.3 - Math.PI / 2)) < 1e-9, 'facing its bow');
  const said = [];
  const walk = { pos: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } }, yaw: 0, onBody: null, say: (t) => said.push(t) };
  assert.equal(boardStart(walk, w), true);
  assert.equal(w.aboard.state, 'done');
  assert.equal(walk.onBody.b, deck, 'riding on its deck');
  assert.ok(Math.abs(walk.pos.y - (deck.origin[1] + ABOARD.plan.decks.main.y)) < 0.05, 'standing on its deck (its main deck as drawn)');
  assert.match(said[0], /Pier B/);
  // (no ferry line near: given up, the walk-in on the quay)
  const w2 = { time: 0, size: [2000, 40, 600], walkBodies: [] };
  stepAboard({ world: w2, spawn: { p: [1000, null, 590], aboard: true } }, { svc });
  assert.equal(w2.aboard.state, 'none');
  assert.match(w2.aboard.why, /no ferry station/);
  // (asked once only)
  assert.equal(wantAboard({}, { p: [0, 0, 0] }), null);
});

test('a harbour by the world\'s edge: its line\'s way in leaves the water soon, so the ferry comes straight in over it', () => {
  // (a world 600 m square, its berth 100 m in from the west: the line runs off west, the open water lies east)
  const w = { size: [600, 40, 600] };
  const st = { x: 100, z: 300 };
  const ap = approachFrom(w, st, 300, 60, [-1, 0]);
  assert.ok(ap && ap.run >= FERRY_START.minOut, 'a long clear run');
  assert.ok(ap.from[0] > st.x, 'from the open water east of the berth');
  assert.ok(ap.from[0] < 600 - 60 && ap.from[1] > 60 && ap.from[1] < 540, 'inside the edge');
  assert.equal(approachFrom(w, { x: 30, z: 30 }, 300, 60), null, 'a berth outside the margin: no way in');
  const svc = makeService({ lines: [], routes: [] });
  assert.equal(legRunInside(svc, 'nowhere', 300, () => true), 0);
});
