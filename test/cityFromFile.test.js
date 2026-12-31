import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { bakeCity } from '../src/world/gen/city/cityMake.js';
import { cityLife } from '../src/world/life/life.js';
import { GENERATOR_RUNS, floorPlan } from '../src/world/gen/city/plan.js';
import { cityPlanOf } from '../src/world/gen/city/cityFiles.js';

/**
 * The Port city opened from its file (FEAT-205 (e) 8, PLAN3 HI): its streets, plots, buildings, their furniture and
 * its people's plans read, nothing generated; and what it holds what the generator (src/world/gen/city/cityMake.js, written by
 * tools/authoring/makeCity.mjs scene, baked: src/world/gen/city/cityBake.js) makes from the seed and the rules: the zones the same, the worlds built from them the
 * same (voxels by material, doors, furniture, seats, ways in and out, where one starts), its people the same.
 */
const scene = diskScene('portCity');
const copy = (o) => JSON.parse(JSON.stringify(o));

/** The scene as the generator makes it, without what the file adds: no file named, no furniture stored. */
function generated(key) {
  const s = copy(scene);
  const { zone, interiors } = bakeCity(copy(s.zones[key]), key);
  const bare = JSON.parse(JSON.stringify({ zone, interiors }, (k, v) => (k === 'furniture' || (k === 'file' && typeof v === 'string') ? undefined : v)));
  s.zones[key] = bare.zone;
  Object.assign(s.zones, bare.interiors);
  return s;
}

function worldOf(s, zone) {
  const sim = createSimulation({ ...copy(s), zone, noFire: true });
  const w = sim.world;
  const mats = {};
  for (let k = 0; k < w.solidCount; k++) {
    const m = MATERIALS[w.mat[w.solids[k]]]?.name ?? w.mat[w.solids[k]];
    mats[m] = (mats[m] ?? 0) + 1;
  }
  return {
    solids: w.solidCount,
    mats,
    doors: w.doors.map((d) => `${d.name}${d.startOpen ? '(o)' : ''}`).sort(),
    furniture: w.furniture?.length ?? 0,
    seats: w.seats?.length ?? 0,
    portals: w.portals.map((p) => p.to).sort(),
    spawn: sim.spawn ?? null,
  };
}

test('the Port city zones: what the generator makes from their seeds the file holds', () => {
  for (const key of ['city', 'city2']) {
    const zd = scene.zones[key];
    const { zone, interiors } = bakeCity(copy(zd), key);
    assert.deepEqual(copy(zone), zd, `${key}: its zone`);
    assert.ok(Object.keys(interiors).length > 50, `${key}: ${Object.keys(interiors).length} insides`);
    for (const [k, z] of Object.entries(interiors)) assert.deepEqual(copy(z), scene.zones[k], k);
    // what the file adds: each building its file, each inside its furniture, the streets their layout
    assert.ok(zd.city.layout.buildings.every((b) => b.file), `${key}: every plot its building's file`);
    // (its streets baked into its terrain's routes, FEAT-269: src/world/gen/city/cityBake.js)
    assert.ok(zd.objects.find((o) => o.type === 'terrain' && o.baked === 'city').params.layer.routes.length > 8);
  }
});

test('the city and an inside built from the file: no generator run, the same world as the generated one', () => {
  const runs0 = { ...GENERATOR_RUNS };
  const fromFile = { city: worldOf(scene, 'city'), b20: worldOf(scene, 'city-b20') };
  assert.deepEqual(GENERATOR_RUNS, runs0, 'opened from its file: nothing generated');
  const gen = generated('city');
  const made = { city: worldOf(gen, 'city'), b20: worldOf(gen, 'city-b20') };
  assert.ok(GENERATOR_RUNS.rooms > runs0.rooms, 'without its furniture stored: furnished as it opens');
  for (const k of ['city', 'b20']) {
    console.log(k, JSON.stringify({ solids: fromFile[k].solids, doors: fromFile[k].doors.length, furniture: fromFile[k].furniture, seats: fromFile[k].seats, portals: fromFile[k].portals.length }));
    assert.deepEqual(fromFile[k], made[k], k);
  }
  assert.ok(fromFile.b20.furniture > 50 && fromFile.b20.seats > 20 && fromFile.b20.doors.length > 20);
});

test("the city's people: their buildings' plans from the files, the same homes, jobs and starts as the generator's", () => {
  for (const key of ['city', 'city2']) {
    const def = scene.zones[key].city;
    for (const b of def.layout.buildings) {
      const P = cityPlanOf(b);
      assert.ok(P, `${key} ${b.id}: its file's plan`);
      assert.deepEqual(P, floorPlan({ id: b.id, width: b.width, depth: b.depth, floors: b.floors, floorH: b.floorH, kind: b.kind, mixed: b.mixed, seed: b.seed }), `${key} ${b.id}`);
    }
    const runs0 = GENERATOR_RUNS.plans;
    const a = cityLife(null, copy(def.layout), { ...def, persist: false, planOf: cityPlanOf });
    assert.equal(GENERATOR_RUNS.plans, runs0, `${key}: no plan made`);
    const b = cityLife(null, copy(def.layout), { ...def, persist: false });
    const people = (c) => c.residents.map((r) => ({ home: r.home, job: r.job, school: r.school, p: r.p, inside: r.inside }));
    assert.ok(a.residents.length > 100);
    assert.deepEqual(a.homes, b.homes, `${key}: homes`);
    assert.deepEqual(people(a), people(b), `${key}: its people`);
  }
});
