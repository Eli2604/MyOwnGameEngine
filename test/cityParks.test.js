import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cityLayout, ROADS } from '../src/world/gen/city/layout.js';
import { parkCount, parkSize, parkPlan, parkObjects, parkGround, parkInPolygon, lineDist, inArea, PARK_RULES } from '../src/world/gen/city/parks.js';
import { PARK_LAYOUTS } from '../src/files/parkLayouts.js';
import { cityPlace } from '../src/world/gen/city/cityPlace.js';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { posNow } from '../src/world/life/life.js';
import { namedPlace } from '../src/world/namedPlace.js';
import { osmFeatures, noFeatures } from '../src/world/gen/geo/geoOsm.js';

/**
 * FEAT-479 (WP-PARKS1): parks in the made city. One for a small town, several for a city (the largest block its central
 * park); what each holds by its size, from its layout file (public/library/parks/): benches, lamps, walks and planting;
 * a pond, a playground and sports grounds; a lake, a running track, a café and wide lawns. Its walks meet the pavements;
 * its benches face the walks; the city's people walk, jog, sit and play in it.
 */
const copy = (o) => JSON.parse(JSON.stringify(o));
const R = PARK_RULES;
const INDEX = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
const IDS = new Set(INDEX.items.map((x) => x.id));

test('parks by the city\'s size: one for a small town, several for a city, the largest block its central park', () => {
  assert.equal(parkCount([300, 300]), 1, 'a small town');
  assert.ok(parkCount([400, 400]) >= 2, 'a city');
  assert.ok(parkCount([800, 800]) > parkCount([400, 400]), 'a bigger city more');
  assert.ok(parkCount([3000, 3000]) <= R.count.most, 'at most the rules\' most');
  // (the Port city's seed: a small town keeps its one park, its blocks and buildings as they were)
  const town = cityLayout({ seed: 7, size: [300, 300], rail: { from: 'e', name: 'Port City Central' } });
  assert.equal(town.parks.length, 1);
  assert.equal(town.buildings.length, 62, 'the small town\'s buildings untouched');
  for (const seed of [1, 2, 5]) {
    const L = cityLayout({ seed, size: [seed === 5 ? 600 : 400, seed === 5 ? 600 : 400] });
    assert.ok(L.parks.length >= 2, `seed ${seed}: ${L.parks.length} parks`);
    const blocks = L.parks.map((p) => L.blocks.find((b) => b.id === p.block));
    for (const b of blocks) assert.equal(b.use, 'park');
    assert.ok(!L.buildings.some((q) => blocks.some((b) => b.id === q.block)), 'no building on a park');
    // (its largest residential block free of a civic building or a car park was given to a park)
    const area = (b) => (b.rect[2] - b.rect[0]) * (b.rect[3] - b.rect[1]);
    const biggest = Math.max(...blocks.map(area));
    const civic = new Set(L.buildings.filter((q) => ['school', 'hospital', 'police', 'fire'].includes(q.kind)).map((q) => q.block));
    const freeBiggest = Math.max(...L.blocks.filter((b) => b.district === 'residential' && b.use === 'buildings' && !civic.has(b.id)).map(area), 0);
    assert.ok(biggest >= freeBiggest - 1e-6, `seed ${seed}: the central park the largest block`);
    // (each its size by its area, its plan by that size's file)
    for (const p of L.parks) {
      assert.equal(p.size, parkSize(area(L.blocks.find((b) => b.id === p.block))));
      assert.equal(p.plan.layout, p.size);
    }
    assert.deepEqual(cityLayout({ seed, size: L.size }).parks, L.parks, 'the same for the same seed');
  }
});

test('contents by size: small (benches, lamps, walks, planting), medium (+ pond, playground, pitch, court), large (+ lake, running track, café, lawns)', () => {
  const small = parkPlan({ rect: [0, 0, 50, 42], seed: 3 });
  const medium = parkPlan({ rect: [0, 0, 62, 72], seed: 3 });
  const large = parkPlan({ rect: [0, 0, 92, 96], seed: 3 });
  assert.deepEqual([small.size, medium.size, large.size], ['small', 'medium', 'large']);
  const roles = (P) => new Set(P.areas.map((a) => a.role));
  const objs = (P) => new Set(P.objects.map((o) => o.object));
  for (const P of [small, medium, large]) {
    assert.ok(P.benches.length >= 8 && P.lamps.length >= 2, `${P.size}: benches ${P.benches.length}, lamps ${P.lamps.length}`);
    assert.ok(P.paths.length >= 2 && P.trees.length >= 4, `${P.size}: walks and trees`);
    assert.ok(objs(P).has('nature/plants/shrub'), `${P.size}: shrubs`);
    // (every object a library file)
    for (const id of objs(P)) assert.ok(IDS.has(id), `${id}: in the library's index`);
  }
  assert.equal(small.areas.length, 0, 'a small park: no pond, no pitch');
  for (const r of ['pond', 'playground', 'pitch', 'court', 'plaza']) assert.ok(roles(medium).has(r), `medium: its ${r}`);
  for (const id of ['props/park/swing-set', 'props/park/slide', 'props/park/football-goal', 'props/park/basketball-hoop', 'props/city/fountain']) assert.ok(objs(medium).has(id), `medium: ${id}`);
  for (const r of ['lake', 'pitch', 'court', 'playground', 'lawn']) assert.ok(roles(large).has(r), `large: its ${r}`);
  for (const id of ['props/city/kiosk', 'props/park/cafe-parasol', 'props/park/tennis-net']) assert.ok(objs(large).has(id), `large: ${id}`);
  assert.ok(large.paths.some((p) => p.kind === 'jog' && p.closed && p.surface === R.surfaces.track), 'large: its running track round it');
  assert.ok(large.loops.jog && medium.loops.jog && !small.loops.jog, 'a running round from medium up');
  // (the lawns kept open: no tree on them; nothing in the water)
  for (const a of large.areas.filter((q) => q.role === 'lawn')) assert.ok(!large.trees.some((t) => inArea(a, t.x, t.z)), `${a.id}: open`);
  for (const P of [medium, large]) for (const a of P.areas.filter((q) => q.role === 'pond' || q.role === 'lake')) {
    assert.ok(a.dh < 0 && a.surface === 'water', `${a.id}: water, sunk`);
    for (const t of P.trees) assert.ok(!inArea(a, t.x, t.z), `${a.id}: no tree in it`);
    for (const b of P.benches) assert.ok(!inArea(a, b.x, b.z), `${a.id}: no bench in it`);
  }
  // (the areas clear of the walks)
  for (const P of [medium, large]) for (const a of P.areas.filter((q) => q.role !== 'plaza')) for (const w of P.paths) {
    const pts = w.closed ? [...w.points, w.points[0]] : w.points;
    for (let i = 0; i + 1 < pts.length; i++) for (let t = 0; t <= 1; t += 0.05) {
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
      assert.ok(!inArea(a, x, z), `${P.size}: ${w.id} through ${a.id}`);
    }
  }
  // (each layout file names its kit; its scene objects and ground)
  assert.deepEqual(Object.keys(PARK_LAYOUTS).sort(), ['large', 'medium', 'small']);
  const O = parkObjects(large, 1);
  assert.equal(O.filter((o) => o.type === 'tree').length, large.trees.length);
  assert.ok(O.filter((o) => o.type === 'imported').every((o) => o.park === large.id && o.y === 1));
  const G = parkGround(large);
  assert.equal(G[0].shape, 'rect');
  assert.ok(G.some((g) => g.shape === 'line') && G.some((g) => g.shape === 'ellipse' && g.dh < 0));
});

test('its walks meet the streets\' pavements and join up', () => {
  for (const seed of [1, 2]) {
    const L = cityLayout({ seed, size: [400, 400] });
    const N = L.roads.nodes;
    for (const p of L.parks) {
      const P = p.plan;
      assert.ok(P.gates.length >= 2, `${p.id}: its gates`);
      for (const g of P.gates) {
        // (on a road's pavement's inner edge: the block's edge)
        const d = Math.min(...L.roads.edges.map((e) => lineDist([N[e.a].p, N[e.b].p], g[0], g[1]) - ROADS[e.kind].width / 2 - ROADS[e.kind].pavement));
        assert.ok(Math.abs(d) < 0.6, `${p.id}: a gate ${d.toFixed(2)} m from a pavement's edge`);
      }
      // (every walk joined to the others: one network)
      const touch = (a, b) => a.points.some((q) => lineDist(b.points, q[0], q[1], b.closed) <= b.width / 2 + 0.01) || b.points.some((q) => lineDist(a.points, q[0], q[1], a.closed) <= a.width / 2 + 0.01) || crosses(a, b);
      const seen = new Set([P.paths[0].id]);
      for (let k = 0; k < P.paths.length; k++) for (const a of P.paths) if (seen.has(a.id)) for (const b of P.paths) if (!seen.has(b.id) && touch(a, b)) seen.add(b.id);
      assert.equal(seen.size, P.paths.length, `${p.id}: all its walks joined`);
    }
  }
});

/** Do two walks' lines cross? */
function crosses(a, b) {
  const segs = (w) => {
    const pts = w.closed ? [...w.points, w.points[0]] : w.points;
    return pts.slice(1).map((q, i) => [pts[i], q]);
  };
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return segs(a).some(([p, q]) => segs(b).some(([r, s]) => side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)));
}

test('the benches face their walk', () => {
  for (const rect of [[0, 0, 50, 42], [0, 0, 62, 72], [0, 0, 92, 96], [10, 10, 40, 95]]) {
    const P = parkPlan({ rect, seed: 5 });
    for (const b of P.benches) {
      const w = P.paths.find((q) => q.id === b.path);
      const d = lineDist(w.points, b.x, b.z, w.closed);
      const ahead = lineDist(w.points, b.x + b.facing[0] * 0.5, b.z + b.facing[1] * 0.5, w.closed);
      assert.ok(ahead < d, `${P.size}: a bench at ${b.x}, ${b.z} faces ${w.id}`);
      assert.ok(d - w.width / 2 > 0.3 && d - w.width / 2 < 1.5, `${P.size}: beside its walk (${(d - w.width / 2).toFixed(2)} m)`);
      for (const q of P.paths) assert.ok(lineDist(q.points, b.x, b.z, q.closed) > q.width / 2, `${P.size}: not on a walk`);
    }
  }
});

test('the Port city\'s parks laid out (its file baked again): the plan, its objects, a link to its size', () => {
  const scene = diskScene('portCity');
  for (const key of ['city', 'city2']) {
    const zd = scene.zones[key];
    const p = zd.city.layout.parks[0];
    assert.equal(p.size, 'small');
    assert.ok(p.plan?.benches.length >= 12, `${key}: its benches`);
    const objs = zd.objects.filter((o) => o.park === p.id);
    assert.ok(objs.length > 4 && objs.every((o) => o.type === 'imported' && IDS.has(o.params.id)), `${key}: its library objects`);
    // (the generator's places for it: the same as the file's)
    const built = cityPlace({ seed: zd.city.baked.seed, size: [300, 300], interiors: false, ...(zd.city.baked.rail ? { rail: { from: zd.city.baked.rail, name: zd.city.baked.station } } : {}), ...(zd.city.baked.centreX ? { centre: [zd.city.baked.centreX, zd.city.baked.centreZ] } : {}) });
    assert.equal(built.objects.filter((o) => o.park === p.id).length, objs.length);
  }
  assert.equal(namedPlace(scene, 'park-small')?.zone, 'city');
});

test('people in the parks: sitting on its benches, walking and jogging its rounds, by day more than at night', () => {
  const scene = diskScene('portCity');
  const sim = createSimulation({ ...copy(scene), zone: 'city', noFire: true });
  const C = sim.world.city;
  assert.ok(C.parkPlans.length >= 1, 'its parks\' plans in the world');
  const P = C.parkPlans[0];
  assert.ok(P.rounds.stroll?.len > 20, 'a walking round');
  assert.ok(C.parkLamps.length >= 2, 'its lamps drawn');
  // (the expose for a fly-through: the park's centre and walks in the layout)
  const lp = scene.zones.city.city.layout.parks[0].plan;
  assert.ok(lp.centre.length === 2 && lp.paths.length >= 2);
  let sit = 0, round = 0, day = 0, night = 0;
  for (const r of C.residents)
    for (const a of r.plan ?? []) {
      const pl = a.place;
      if (!pl?.park) continue;
      const h = (a.from % 86400) / 3600;
      if (h >= 8 && h < 19) day++;
      else night++;
      if (pl.bench) sit++;
      if (pl.loop) {
        round++;
        // (along its round: walked or run, where posNow puts him as the clock runs, on the park's walks or its pitch)
        const fake = { p: [0, 0, 0], trip: null, cur: { place: { ...pl, p: pl.p.slice() } } };
        const seen = [];
        for (let t = 0; t <= 120; t += 20) seen.push(posNow(C, fake, a.from + t).slice());
        assert.ok(seen.some((q) => Math.hypot(q[0] - seen[0][0], q[2] - seen[0][2]) > 5), 'he moves along it');
        assert.ok(['walk', 'run'].includes(fake.anim));
        const plan = scene.zones.city.city.layout.parks.find((q) => q.id === pl.park).plan;
        const O = C.S.O;
        for (const q of seen) {
          const x = q[0] - O[0], z = q[2] - O[2];
          const onWalk = plan.paths.some((w) => lineDist(w.points, x, z, w.closed) <= w.width / 2 + 0.05);
          const onPitch = plan.play.some((A) => inArea({ ...A, shape: 'rect' }, x, z));
          assert.ok(onWalk || onPitch, `on a walk: ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
      }
    }
  assert.ok(sit > 5, `sitting: ${sit}`);
  assert.ok(round > 5, `on its rounds: ${round}`);
  assert.ok(day > night && night > 0, `by day ${day}, after dark ${night}`);
});

test('OpenStreetMap\'s parks: read from the map, laid out inside their outline', () => {
  const F = { toXZ: (lat, lon) => [lon * 1000, lat * 1000] };
  const ring = [[0, 0], [0, 0.08], [0.06, 0.09], [0.07, 0.02], [0, 0]].map(([la, lo]) => ({ lat: la, lon: lo }));
  const feat = osmFeatures([{ type: 'way', id: 1, tags: { leisure: 'park', name: 'Green' }, geometry: ring }], F, { focus: { places: [] }, streets: { classes: {} } }, noFeatures());
  assert.equal(feat.parks.length, 1);
  const poly = feat.parks[0].poly;
  const fit = parkInPolygon(poly);
  assert.ok(fit, 'a rectangle inside it');
  const plan = parkPlan({ rect: fit.rect, poly, outer: fit.outer, seed: 1, skip: ['pond', 'lake'] });
  assert.ok(!plan.areas.some((a) => a.role === 'pond' || a.role === 'lake'), 'its water the map\'s');
  const inside = (x, z) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > z !== poly[j][1] > z && x < ((poly[j][0] - poly[i][0]) * (z - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
    return c;
  };
  for (const t of plan.trees) assert.ok(inside(t.x, t.z), 'its trees inside the outline');
});
