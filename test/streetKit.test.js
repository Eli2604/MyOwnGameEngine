import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { cityLayout, ROADS, speedOfLimit } from '../src/world/gen/city/layout.js';
import { buildStreets, lanePos } from '../src/world/gen/city/streets.js';
import { STREET_KIT, limitOf, lampStations, nearestHydrant, hydrantStop } from '../src/world/gen/city/streetKit.js';
import { cityLife } from '../src/world/life/life.js';
import { dispatch, addCar } from '../src/world/transport/routes/traffic.js';
import { startSpeeding } from '../src/world/life/police.js';
import CITY from '../src/files/rules/cityRules.json' with { type: 'json' };

/**
 * The city's street kit (FEAT-412, WP-STREETKIT): its roads' limits one number (src/files/rules/cityRules.json roads.<kind>.limit,
 * km/h) for its speed, its signs and its drivers; its fire hydrants along the pavements by the rules (src/files/rules/streetKit.json
 * hydrants), the kerb bays by them clear, a fire engine stopping by the nearest; its speed limit signs at the roads' entries
 * showing the road's own limit; the library objects that draw them, two levels each.
 */
const HY = STREET_KIT.hydrants, SG = STREET_KIT.signs;
const portCity = () => buildStreets(cityLayout({ seed: 7, size: [300, 300] }));
const hyp = Math.hypot;

test('a road\'s limit is one number: the rules\' km/h, its layout\'s speed, its streets\' limit and speed', () => {
  assert.equal(ROADS.avenue.limit, 50);
  assert.equal(ROADS.street.limit, 30);
  assert.equal(ROADS.avenue.speed, undefined, 'no speed of its own beside the limit');
  assert.equal(speedOfLimit(50), 13.9);
  assert.equal(speedOfLimit(30), 8.3);
  assert.equal(limitOf({ speed: 13.9 }), 50);
  assert.equal(limitOf({ speed: 8.3 }), 30);
  assert.equal(limitOf({ speed: 50 }), 50, 'over 40: km/h');
  assert.equal(limitOf({ limit: 40, speed: 8.3 }), 40, 'its own limit first');
  assert.equal(limitOf({}), 30, 'none: a street\'s');
  const L = cityLayout({ seed: 7, size: [300, 300] });
  for (const e of L.roads.edges) assert.equal(e.speed, speedOfLimit(CITY.roads[e.kind].limit));
  const S = buildStreets(L);
  for (const E of S.edges) {
    assert.equal(E.limit, CITY.roads[E.kind].limit, `edge ${E.id} (${E.kind})`);
    assert.ok(Math.abs(E.speed - E.limit / 3.6) < 1e-9, 'its speed the limit\'s');
  }
});

test('hydrants: one at a corner of every junction, none further apart along a road than the spacing, on the pavement, clear of the lamps', () => {
  const S = portCity();
  assert.ok(S.hydrants.length > 10, `${S.hydrants.length} hydrants`);
  const junctions = S.nodes.filter((n) => n.deg >= 3);
  for (const n of junctions) assert.ok(S.hydrants.some((H) => H.corner === n.i), `junction ${n.i} has its corner hydrant`);
  for (const E of S.edges) {
    const ts = [0, ...S.hydrants.filter((H) => H.e === E.i).map((H) => H.t).sort((a, b) => a - b), E.len];
    for (let i = 0; i < ts.length - 1; i++) assert.ok(ts[i + 1] - ts[i] <= HY.spacing + HY.nudge + 1, `edge ${E.id}: a gap of ${(ts[i + 1] - ts[i]).toFixed(1)} m`);
  }
  for (const H of S.hydrants) {
    const E = S.edges[H.e], A = S.nodes[E.a];
    const across = (H.x - A.x) * -E.uz + (H.z - A.z) * E.ux;
    assert.ok(Math.abs(Math.abs(across) - (E.halfW + HY.kerb)) < 1e-6, 'on the pavement by the kerb');
    assert.equal(Math.sign(across), H.side);
    // (its pumper nozzle, +x, toward the road)
    const fx = Math.cos(H.yaw), fz = -Math.sin(H.yaw);
    assert.ok(fx * -E.uz * H.side + fz * E.ux * H.side < -0.99, 'facing the road');
  }
  const near = S.hydrants.filter((H) => lampStations(S, S.edges[H.e]).some((L) => hyp(L.x - H.x, L.z - H.z) < HY.clearOfLamp - 1e-6));
  assert.equal(near.length, 0, 'none against a lamp post');
});

test('the kerb bays by a hydrant are kept clear', () => {
  const S = portCity();
  const kerb = S.slots.filter((q) => q.kind === 'kerb');
  let n = 0;
  for (const H of S.hydrants)
    for (const q of kerb) if (q.e === H.e && q.dir === H.side && Math.abs(q.t - H.t) < HY.noParking) (n++, assert.ok(q.blocked, `bay ${q.id} by hydrant ${H.id}`));
  assert.ok(n > 0, 'some bays were by a hydrant');
});

test('speed limit signs: at the roads\' entries where the limit changes, on the right, facing the traffic coming, showing the road\'s limit', () => {
  const S = portCity();
  assert.ok(S.signs.length > 4, `${S.signs.length} signs`);
  for (const G of S.signs) {
    const E = S.edges[G.e];
    assert.equal(G.limit, E.limit);
    assert.equal(G.text, String(E.limit));
    const A = S.nodes[E.a];
    const across = (G.x - A.x) * -E.uz + (G.z - A.z) * E.ux;
    assert.ok(across * G.dir > E.halfW, 'on the right of its traffic (keeping right)');
    const fx = Math.cos(G.yaw), fz = -Math.sin(G.yaw);
    assert.ok(fx * E.ux * G.dir + fz * E.uz * G.dir < -0.99, 'its face toward the traffic coming');
    const N = S.nodes[G.dir > 0 ? E.a : E.b];
    if (SG.at === 'change') assert.ok(N.deg === 1 || N.edges.some((x) => S.edges[x].limit !== E.limit) || E.len > SG.repeatOver, 'where the limit changes');
  }
  // (a street entered from an avenue: its 30; an avenue from a street: its 50)
  assert.ok(S.signs.some((G) => G.limit === 30) && S.signs.some((G) => G.limit === 50));
});

test('drivers keep to the limit; a speeder still goes over it', () => {
  const sim = { world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 10, day: 100, year: 2026, clock: 'fixed' }, ai: null };
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 60, cars: 30, seed: 3, speeders: false });
  for (const c of city.cars) if (!c.emergency) assert.ok(c.vf <= 1 + STREET_KIT.drivers.over + 1e-9, `car ${c.id}: ${c.vf}`);
  const c = addCar(city, null, {});
  assert.ok(c.vf <= 1 + STREET_KIT.drivers.over + 1e-9);
  startSpeeding(city, c);
  assert.ok(c.vf > 1, 'a speeder over it');
});

test('a fire engine called stops beside the hydrant nearest the fire', () => {
  const sim = { world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 10, day: 100, year: 2026, clock: 'fixed' }, ai: null };
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 40, cars: 10, seed: 3, speeders: false });
  const S = city.S;
  const H0 = S.hydrants[Math.floor(S.hydrants.length / 2)];
  const p = [H0.x + 6, S.y, H0.z + 4];
  const hy = nearestHydrant(S, p);
  assert.ok(hy && hy.d < 10);
  const car = dispatch(city, 'fire', p);
  assert.equal(car.hydrant, hy.H.id);
  assert.ok(car.hose > 0 && car.hose <= HY.reach);
  const q = hydrantStop(S, hy.H);
  assert.deepEqual([car.dest.e, car.dest.dir], [q.e, q.dir]);
  const E = S.edges[q.e];
  const P = lanePos(S, q.e, q.dir, E.perDir - 1, q.s);
  assert.ok(hyp(P[0] - hy.H.x, P[1] - hy.H.z) < E.halfW + HY.kerb + 1, 'in the lane beside it');
  assert.ok(city.events.some((e) => e.type === 'dispatch' && e.hydrant === hy.H.id));
  // (none within reach: the road nearest the fire, as before)
  const far = dispatch(city, 'fire', [S.O[0] - 5000, S.y, S.O[2] - 5000]);
  assert.equal(far.hydrant, undefined);
  // (the police and an ambulance: as before)
  assert.equal(dispatch(city, 'ambulance', p).hydrant, undefined);
});

test('the library objects: a hydrant, a sign and its digits, two levels each, the small pieces close only', () => {
  const dir = 'public/library/objects/props/city/';
  for (const id of ['fire-hydrant', 'speed-limit-sign', 'sign-digits']) {
    for (const f of ['entry.json', 'object.glb', 'lod1.glb']) assert.ok(existsSync(dir + id + '/' + f), `${id}/${f}`);
    const E = JSON.parse(readFileSync(dir + id + '/entry.json', 'utf8'));
    assert.equal(E.id, 'props/city/' + id);
    assert.equal(E.lod.levels.length, 1);
    assert.deepEqual(E.lod.thresholds, [STREET_KIT.lod.near]);
    assert.match(E.notes, /CC0/);
  }
  const hy = JSON.parse(readFileSync(dir + 'fire-hydrant/entry.json', 'utf8'));
  assert.deepEqual(hy.pieces.map((p) => p.name).filter((n) => /\(small\)$/.test(n)).sort(), ['Bolts (small)', 'Chains (small)', 'Nut (small)']);
  const dg = JSON.parse(readFileSync(dir + 'sign-digits/entry.json', 'utf8'));
  assert.equal(dg.pieces.length, 10);
  const ix = JSON.parse(readFileSync('public/library/objects/index.json', 'utf8'));
  for (const id of ['fire-hydrant', 'speed-limit-sign', 'sign-digits']) assert.ok(ix.items.some((x) => x.id === 'props/city/' + id), `${id} in the index`);
});

test('drawn by rung: the close level near, the far one further, none beyond; a sign\'s digits its limit\'s', async () => {
  const { rungAt, digitRungAt, digitLayout, digitMatrix, SIGN_FACE_X, STREET_KIT_PIECES } = await import('../src/render/streetKit.js');
  const L = STREET_KIT.lod;
  assert.equal(rungAt(L.near - 1), 0);
  assert.equal(rungAt(L.near + 1), 1);
  assert.equal(rungAt(L.far + 1), 2);
  assert.equal(digitRungAt(L.near - 1), 0);
  assert.equal(digitRungAt(L.digits - 1), 1);
  assert.equal(digitRungAt(L.digits + 1), 2);
  const D = digitLayout('30');
  assert.deepEqual(D.map((q) => q.d), [3, 0]);
  assert.ok(D[0].u < 0 && D[1].u > 0 && Math.abs(D[0].u + D[1].u) < 1e-9, 'centred, read left to right');
  assert.deepEqual(digitLayout(50).map((q) => q.d), [5, 0]);
  const THREE = await import('three');
  // (a sign facing +x at the origin: its digit 3, 0.1 m to the left as read (+z seen from +x), on its face)
  const M = digitMatrix(new THREE.Matrix4(), 3, -0.1);
  const p = new THREE.Vector3().setFromMatrixPosition(M);
  assert.ok(Math.abs(p.x - SIGN_FACE_X) < 1e-9 && Math.abs(p.y - STREET_KIT.bake.sign.plate.y) < 1e-9);
  assert.ok(Math.abs(p.z - (0.1 + 3 * STREET_KIT.bake.digits.pitch)) < 1e-9, 'the file\'s digit 3 (at z = −3 pitch) moved to 0.1 m left');
  for (const [kind, pieces] of Object.entries(STREET_KIT_PIECES))
    for (const look of Object.values(pieces)) assert.ok(STREET_KIT.looks[look], `${kind}: its look ${look}`);
});
