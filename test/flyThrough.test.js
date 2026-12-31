// The fly-through of a made city (FEAT-478, WP-FLYTHROUGH): src/cinema/flyThrough.js, tools/authoring/makeFlyThrough.mjs,
// the Park city's and the Port city's flights as scene data (a film camera with keys and a sequence of the place's Movie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cityPlan, townPlan, flightRoute, flightKeys, makeCityFlight, makeFlight, addFlight, rectDistance, guardTurns, FLY_RULES as R } from '../src/cinema/flyThrough.js';
import { flightForZone, harbourNear, addFlights } from '../tools/authoring/makeFlyThrough.mjs';
import { sampleKeys } from '../src/cinema/keyframes.js';
import { evalCamera, moveDuration } from '../src/cinema/rig.js';
import { camerasOf } from '../src/cinema/director.js';
import { sequenceDuration } from '../src/cinema/timeline.js';

const sceneOf = (id) => JSON.parse(readFileSync(new URL(`../public/examples/scenes/${id}/${id}.scene.json`, import.meta.url), 'utf8'));
const PARK = sceneOf('parkCity');
const PORT = sceneOf('portCity');
const parkLayout = PARK.scene.zones.city.city.layout;
const portLayout = PORT.scene.zones.city.city.layout;
const flights = [
  ['the Park city', makeCityFlight(parkLayout)],
  ['the Port city', makeCityFlight(portLayout, { harbour: harbourNear(PORT.scene, 'city') })],
];

test('the route: over the roofs, down to the square, through each park, up at the end (labels in order)', () => {
  for (const [name, F] of flights) {
    const labels = F.flight.marks.map((m) => m.label);
    assert.equal(labels[0], 'over the roofs', name);
    assert.ok(labels.includes('the square and the shops'), `${name}: ${labels}`);
    assert.ok(/up over the city|out to the harbour/.test(labels.at(-1)), `${name}: ${labels.at(-1)}`);
    for (let i = 1; i < F.flight.marks.length; i++) assert.ok(F.flight.marks[i].t >= F.flight.marks[i - 1].t, `${name}: marks in time`);
    assert.ok(F.flight.duration > 30 && F.flight.duration < 600, `${name}: ${F.flight.duration} s`);
  }
  // (the Port city's harbour place is near enough: the flight ends out past it)
  assert.equal(flights[1][1].flight.marks.at(-1).label, 'out to the harbour');
  // (the Park city: its three parks, the largest first)
  assert.deepEqual(flights[0][1].flight.marks.filter((m) => m.kind === 'park').map((m) => m.label), ['the large park', 'the medium park', 'the small park']);
});

test('high, it stays above the roofs: anywhere over (or beside) a building it is the rules\' roof clearance over it', () => {
  for (const [name, F] of flights) {
    for (const { p } of F.flight.samples)
      for (const b of F.plan.buildings)
        if (rectDistance(b.rect, p[0], p[2]) < R.clear.street) assert.ok(p[1] >= b.height + R.clear.roof, `${name}: over a building at ${p.map((v) => v.toFixed(1))}: ${p[1].toFixed(1)} m, its roof ${b.height} m`);
    // (it opens high: the rules' openOverRoofs over the tallest roof)
    const maxRoof = Math.max(...F.plan.buildings.map((b) => b.height));
    assert.ok(F.flight.samples[0].p[1] >= maxRoof + R.heights.openOverRoofs - 1, name);
  }
});

test('low, at street level, it keeps clear of the buildings (in the streets\' middles and the parks\' walks)', () => {
  for (const [name, F] of flights) {
    let low = 0, minH = Infinity;
    for (const { p } of F.flight.samples) {
      minH = Math.min(minH, p[1]);
      if (p[1] <= R.heights.street + 1) low++;
      for (const b of F.plan.buildings) if (p[1] < b.height + 0.5) assert.ok(rectDistance(b.rect, p[0], p[2]) >= R.clear.street, `${name}: ${rectDistance(b.rect, p[0], p[2]).toFixed(2)} m from a building at ${p.map((v) => v.toFixed(1))}`);
    }
    assert.ok(low > F.flight.samples.length * 0.15, `${name}: at street level a good part of the way (${low} of ${F.flight.samples.length})`);
    assert.ok(minH >= 3, `${name}: never lower than 3 m (${minH.toFixed(2)})`);
  }
});

test('it passes through each park, low over its walks', () => {
  for (const [name, F] of flights) {
    assert.ok(F.plan.parks.length >= 1, name);
    for (const park of F.plan.parks.slice(0, R.route.parksMost)) {
      const inside = F.flight.samples.filter(({ p }) => rectDistance(park.rect, p[0], p[2]) === 0 && p[1] <= R.heights.park + 2);
      assert.ok(inside.length >= 10, `${name}: through ${park.id} (${inside.length} samples low inside it)`);
    }
  }
});

test('smooth: no jolt in its speed or its look, as the Movie plays its keys', () => {
  for (const [name, F] of flights) {
    const K = F.camera.keys, dt = 0.05;
    let prev = null, pv = null, pd = null, maxA = 0, maxV = 0, maxTurn = 0;
    for (let t = 0; t <= F.flight.duration; t += dt) {
      const k = sampleKeys(K, t, { spline: true });
      const d = k.target.map((v, c) => v - k.pos[c]), L = Math.hypot(...d), u = d.map((v) => v / L);
      assert.ok(L >= R.look.spotMin / 2 - 0.5, `${name}: its look ${L.toFixed(1)} m away at ${t.toFixed(2)} s`);
      if (pd) maxTurn = Math.max(maxTurn, (Math.acos(Math.min(1, u[0] * pd[0] + u[1] * pd[1] + u[2] * pd[2])) * 180) / Math.PI / dt);
      pd = u;
      if (prev) {
        const v = k.pos.map((x, c) => (x - prev[c]) / dt);
        maxV = Math.max(maxV, Math.hypot(...v));
        if (pv) maxA = Math.max(maxA, Math.hypot(...v.map((x, c) => (x - pv[c]) / dt)));
        pv = v;
      }
      prev = k.pos;
    }
    assert.ok(maxV <= R.speeds.high * 1.15, `${name}: speed ${maxV.toFixed(1)} m/s`);
    assert.ok(maxA <= 35, `${name}: acceleration ${maxA.toFixed(1)} m/s²`);
    assert.ok(maxTurn <= 90, `${name}: its look turns ${maxTurn.toFixed(0)}°/s`);
    // (eased in from still and out to still)
    const v0 = Math.hypot(...[0, 1, 2].map((c) => K[1].pos[c] - K[0].pos[c])) / (K[1].t - K[0].t);
    assert.ok(v0 < R.speeds.high * 0.5, `${name}: starts slowly (${v0.toFixed(1)} m/s)`);
    // (the keys evenly spaced, linear between them: the speed is in their times)
    const gaps = K.slice(1).map((k, i) => k.t - K[i].t);
    assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.01, `${name}: keys evenly spaced`);
    assert.ok(K.every((k) => k.ease === 'linear'));
  }
});

test('as scene data: the film camera plays its keys where the flight is (camerasOf, evalCamera), the sequence as long', () => {
  const [, F] = flights[0];
  const worldH = 1;
  const made = makeCityFlight(parkLayout, { worldH });
  const cams = camerasOf({ objects: [made.camera] }, { h: worldH });
  assert.equal(cams.length, 1);
  assert.equal(cams[0].name, R.name);
  assert.equal(cams[0].params.move, 'keys');
  assert.ok(Math.abs(moveDuration(cams[0]) - F.flight.duration) < 0.01);
  for (const K of F.flight.keys.filter((_, i) => i % 25 === 0)) {
    const E = evalCamera(cams[0], K.t);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(E.pos[c] - K.pos[c]) < 0.05, `pos at ${K.t}: ${E.pos} vs ${K.pos}`);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(E.target[c] - K.target[c]) < 0.05, `target at ${K.t}`);
  }
  const seq = made.sequence;
  assert.equal(seq.name, R.name);
  assert.equal(seq.clips.length, 1);
  assert.equal(seq.clips[0].camera, R.name);
  assert.ok(Math.abs(sequenceDuration(seq) - F.flight.duration) < 0.01);
  assert.ok(seq.script.beats.every((b) => b.cues.some((c) => c.do.some((a) => a.act === 'caption'))), 'its places captioned');
});

test('the Park city and the Port city carry their flights, the tool\'s output as it is now (run tools/authoring/makeFlyThrough.mjs again if not)', () => {
  for (const [S, zones] of [[PARK, ['city']], [PORT, ['city', 'city2']]]) {
    for (const k of zones) {
      const z = S.scene.zones[k];
      const cam = z.objects.find((o) => o.type === 'camera' && o.params?.name === R.name);
      assert.ok(cam, `${S.id} › ${k}: its film camera`);
      const seq = z.movie?.sequences?.find((q) => q.name === R.name);
      assert.ok(seq, `${S.id} › ${k}: its sequence`);
      const fresh = JSON.parse(JSON.stringify(S.scene));
      const now = flightForZone(fresh, k);
      assert.deepEqual(cam.keys, now.made.camera.keys, `${S.id} › ${k}: the keys the tool makes now`);
      assert.equal(seq.clips[0].dur, now.made.sequence.clips[0].dur);
    }
  }
});

test('addFlight replaces the camera and the sequence of the same name, keeps the rest; the movie made when there is none', () => {
  const zone = { objects: [{ type: 'camera', params: { name: 'Cam A' } }], movie: { version: 2, active: 0, sequences: [{ name: 'Main', clips: [] }] } };
  const F = flights[1][1];
  addFlight(zone, F.camera, F.sequence);
  addFlight(zone, F.camera, F.sequence);
  assert.equal(zone.objects.filter((o) => o.params.name === R.name).length, 1);
  assert.equal(zone.objects.length, 2);
  assert.deepEqual(zone.movie.sequences.map((q) => q.name), ['Main', R.name]);
  assert.equal(zone.movie.active, 0, 'what plays is still the place\'s own');
  const bare = {};
  addFlight(bare, F.camera, F.sequence);
  assert.equal(bare.movie.sequences[0].name, R.name);
  assert.equal(bare.movie.active, 0);
});

test('a town of a region scene (no layout): its roads as streets, its houses as buildings, still clear of them', () => {
  // (a cross of roads, houses along them, a small park)
  const routes = [{ kind: 'road', width: 7, points: [[0, 150], [300, 150]] }, { kind: 'road', width: 7, points: [[150, 0], [150, 300]] }, { kind: 'road', width: 6, points: [[0, 60], [300, 60]] }];
  const houses = [];
  for (let x = 20; x < 290; x += 22) for (const z of [132, 168, 42, 78]) if (Math.abs(x - 150) > 14) houses.push({ x, z, rotation: 0 });
  const park = { id: 'p', size: 'small', rect: [200, 180, 260, 240], centre: [230, 210], gates: [[230, 180]], loops: { stroll: { points: [[205, 185], [255, 185], [255, 235], [205, 235]], closed: true } }, play: [{ role: 'playground', c: [240, 220], half: [5, 5] }] };
  const plan = townPlan({ routes, houses, parks: [park], groundAt: (x, z) => 0.01 * x });
  assert.ok(plan.graph.edges.length >= 8, 'its roads cut into streets with junctions');
  const F = makeFlight(plan);
  assert.ok(F.flight.marks.some((m) => m.kind === 'park'), 'it goes through the park');
  for (const { p } of F.flight.samples) {
    const g = 0.01 * p[0];
    for (const b of plan.buildings) if (p[1] - g < b.height + 0.5) assert.ok(rectDistance(b.rect, p[0], p[2]) >= R.clear.street - 0.3, `${p.map((v) => v.toFixed(1))}`);
  }
  // (heights over its ground: the camera follows the ground up)
  const k0 = F.flight.keys.at(-1);
  assert.ok(k0.pos[1] > 0.01 * k0.pos[0] + R.heights.highOverRoofs);
});

test('turns get guards (the curve stays in the junction); a way turning back rounds in it', () => {
  const pt = (x, z) => ({ p: [x, 4.5, z], h: 4.5, speed: 7, lens: 32, mode: 'street', look: null });
  const g = guardTurns({ pts: [pt(0, 0), pt(50, 0), pt(50, 50)], places: [{ label: 'a', kind: 'street', i: 1 }], maxRoof: 20 }, 7);
  assert.equal(g.pts.length, 4);
  assert.deepEqual(g.pts[1].p, [43, 4.5, 0]);
  assert.deepEqual(g.pts[2].p, [50, 4.5, 7]);
  assert.equal(g.places[0].i, 1);
  const back = guardTurns({ pts: [pt(0, 0), pt(50, 0), pt(0, 0.1)], places: [], maxRoof: 20 }, 7);
  assert.equal(back.pts.length, 5, 'a hairpin: in on one side, its apex, out on the other');
  // (high up nothing is guarded)
  const hi = guardTurns({ pts: [pt(0, 0), { ...pt(50, 0), h: 60, p: [50, 60, 0] }, pt(50, 50)], places: [], maxRoof: 20 }, 7);
  assert.equal(hi.pts.length, 3);
});

test('a scene file: every city place given its flight (addFlights); the route\'s own pieces deterministic', () => {
  const F = JSON.parse(JSON.stringify(PORT));
  const done = addFlights(F);
  assert.deepEqual(done.map((d) => d.key).sort(), ['city', 'city2']);
  const a = flightRoute(cityPlan(portLayout)), b = flightRoute(cityPlan(portLayout));
  assert.deepEqual(a.pts.map((q) => q.p), b.pts.map((q) => q.p));
  const k = flightKeys(a, cityPlan(portLayout));
  assert.ok(k.keys.length >= 2 && k.samples.length > k.keys.length);
});
