// The climbing gym in the Port city (PLAN3 DR: library/models/climbGym.json, sim/climbGymLayout.js, sim/climbGym.js, render/climbGym.js,
// render/climbGymWall.js; the walls models/climbRock.js surface 'gym').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, openScenario, resolveScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { GYM, DRINKS, busyAt, gymCap, CLIMB_LOD } from '../src/sim/climbGym.js';
import { GYM_WALLS, gymLayout } from '../src/sim/climbGymLayout.js';
import { rockSpec, extractHolds, HOLD_COLOURS } from '../src/models/climbRock.js';
import { startHolds } from '../src/ai/climb.js';
// (where the Port city's builder put the gym in the city's frame: its file has it there now, PLAN3 HE (d))
const GYM_AT = { x: 205, z: 121.5, key: 'climbGym' };

const gymSim = (o = {}) => {
  const sc = openScenario('crag');
  const zd = sc.zones.climbGym;
  for (const ob of zd.objects) if (ob.type === 'climbGym') ob.params = { ...ob.params, ...o };
  const sim = createSimulation({ world: zd.world, objects: zd.objects, weather: { ...sc.weather, ...zd.weather }, noFire: true });
  return { sim, w: sim.world, G: () => sim.world.climbGyms[0] };
};
const run = (sim, s, until = null) => {
  const end = sim.world.time + s;
  while (sim.world.time < end) {
    sim.step(sim.dt);
    if (until?.()) return true;
  }
  return false;
};

test('the gym is a building in the city on the main avenue, its door into a place of its own; ?scenario=crag opens it', () => {
  const P = SCENARIOS.portCity;
  const city = P.zones.city;
  const b = city.objects.find((o) => o.type === 'climbGym');
  assert.ok(b, 'the building in the city');
  assert.equal(b.params.part, 'outside');
  assert.equal(b.params.doorTo, 'climbGym');
  assert.deepEqual([b.x, b.z], [GYM_AT.x, GYM_AT.z]);
  const z = P.zones.climbGym;
  assert.ok(z && z.within === 'city' && z.interior && z.indoor, 'its inside: a place in the city');
  // (inside the city's box, round the building)
  const cb = city.origin;
  assert.ok(z.box[0] > cb[0] && z.box[0] + z.world.size[0] < cb[0] + city.world.size[0] && z.box[2] > cb[2] && z.box[2] + z.world.size[2] < cb[2] + city.world.size[2]);
  assert.ok(Math.abs(z.box[0] + z.world.size[0] / 2 - (cb[0] + GYM_AT.x)) < 0.5, 'centred on the building');
  // (the car park's bays under it left out: no car parked in the gym)
  const L = city.city.layout;
  for (const lot of L.parking) for (const s of lot.spaces ?? []) assert.ok(Math.abs(s.p[0] - GYM_AT.x) > 22 || Math.abs(s.p[1] - GYM_AT.z) > 15, `a bay at ${s.p}`);
  // the crag link: the gym, inside, on a busy evening
  assert.deepEqual(resolveScenario('crag').zone, 'climbGym');
  const sc = openScenario('crag');
  assert.equal(sc.startZone, 'climbGym');
  assert.ok(sc.zones.climbGym.view.camera && sc.zones.climbGym.walkStart, 'its camera and where you walk in');
  assert.equal(sc.zones.climbGym.weather.time, 18.6);
  assert.ok(!SCENARIOS.crag, 'not a scene of its own');
  // the walls are there (bouldering, ropes, the system board), the door back out to the street
  const walls = z.objects.filter((o) => o.type === 'climbRock');
  assert.equal(walls.length, GYM_WALLS.length);
  assert.ok(walls.every((o) => o.params.surface === 'gym'));
  const inside = z.objects.find((o) => o.type === 'climbGym');
  assert.equal(inside.params.exitTo, '..');
});

test('its walls: set with coloured routes, each with its grade, climbable on its colour; volumes on the comp wall; quickdraws, auto-belays, top ropes', () => {
  const uses = new Set(GYM_WALLS.map((W) => W.use));
  assert.deepEqual([...uses].sort(), ['board', 'boulder', 'rope']);
  const belays = GYM_WALLS.map((W) => W.p.belay).filter(Boolean).sort();
  assert.deepEqual(belays, ['auto-belay', 'lead', 'top rope']);
  const leans = GYM_WALLS.filter((W) => W.use === 'boulder').map((W) => W.p.lean);
  assert.ok(leans.some((l) => l < 0) && leans.some((l) => l >= 40) && leans.some((l) => l === 0), `a slab, a vertical wall, a cave: ${leans}`);
  for (const Wd of GYM_WALLS) {
    const S = rockSpec({ ...Wd.p, surface: 'gym', depth: 0.3 });
    assert.equal(S.routes.length, Wd.p.routes, Wd.id);
    // each route its own colour, a grade of its kind (Font on the boulders, French on the ropes)
    assert.equal(new Set(S.routes.map((r) => r.colour)).size, S.routes.length);
    for (const r of S.routes) {
      assert.ok(HOLD_COLOURS.some(([c, hex]) => c === r.colour && hex === r.hex));
      assert.match(r.grade, Wd.use === 'rope' ? /^[5-7][abc]\+?$/ : /^[4-7][ABC]?\+?$/, `${Wd.id} ${r.grade}`);
    }
    if (Wd.p.volumes) assert.equal(S.relief.filter((q) => q.type === 'volume').length, Wd.p.volumes, 'its volumes');
    // the holds found on it carry their route; a climber can start each route on its own colour
    const H = extractHolds(S);
    for (const r of S.routes) {
      const mine = H.holds.filter((h) => h.route === r.id);
      assert.ok(mine.length >= 8, `${Wd.id} ${r.colour}: ${mine.length} holds`);
      assert.ok(Math.max(...mine.map((h) => h.p[1])) > S.h - 0.55, `${Wd.id} ${r.colour}: a hold at the top`);
      const st = startHolds(H, [r.u, 0, 0], (h) => h.route === r.id);
      assert.ok(st.handL && st.handR && st.footL && st.footR, `${Wd.id} ${r.colour}: its start`);
    }
  }
});

test('the hour: closed at night, quiet mornings, a lunch bump, packed evenings; the gym full is bounded', () => {
  assert.equal(busyAt(3), 0);
  assert.equal(busyAt(23.5), 0);
  assert.ok(busyAt(9) < busyAt(12.5) && busyAt(14) < busyAt(12.5), 'the lunch bump');
  assert.ok(busyAt(18.6) > 0.95 && busyAt(19.5) > busyAt(10) * 2, 'the evening');
  assert.equal(gymCap(), Math.round(GYM.cap)); // (node: medium's crowd scale)
});

test('members come from the street, check in, change, warm up, climb (onto the mats, on the ropes), rest and leave; at most the cap', () => {
  const was = { ...GYM };
  Object.assign(GYM, { cap: 10, stay: [70, 110], warm: [6, 8], change: 8, rest: [5, 8], read: 4, arriveEvery: 3 });
  try {
    const { sim, w, G } = gymSim();
    run(sim, 0.4);
    const g = G();
    assert.ok(g.staff.bar && g.staff.desk, 'the bartender and the receptionist');
    assert.ok(g.people.length > 0 && g.people.length <= GYM.cap, `in: ${g.people.length}`);
    // each his own look; dressed to climb once changed (shoes, a chalk bag; a harness for the ropes)
    const looks = new Set(g.people.map((P) => JSON.stringify(P.climb.looks.cloth)));
    assert.ok(looks.size >= g.people.length * 0.7, 'each his own clothes');
    const seen = { arrive: 0, checkin: 0, change: 0, warm: 0, rope: 0, belay: 0, matLand: 0, left: 0 };
    let maxIn = 0, sawStreet = false;
    const end = w.time + 420;
    while (w.time < end) {
      sim.step(sim.dt);
      maxIn = Math.max(maxIn, g.people.length);
      for (const P of g.people) {
        const T = P.tasks[0];
        if (T?.do === 'checkin') seen.checkin++;
        if (T?.do === 'change' && P.dressed) seen.change++;
        if (T?.do === 'warm') seen.warm++;
        if (P.e.onRock?.rope) seen.rope++;
        if (P.e.anim === 'belay') seen.belay++;
        if (!P.dressed && P.e.p[2] > g.door[2] + 0.5) sawStreet = true;
      }
      if (g.stats.checkins >= 2 && seen.change && seen.warm && seen.rope && g.stats.left >= 2 && g.stats.sends >= 3) break;
    }
    assert.ok(maxIn <= GYM.cap + 1, `bounded: ${maxIn}`); // (a pair may come in on the last place)
    assert.ok(g.stats.arrived >= 2 && sawStreet, `in from the street: ${g.stats.arrived}`);
    assert.ok(seen.checkin && g.stats.checkins >= 2, `checked in at the desk: ${JSON.stringify(seen)} ${JSON.stringify(g.stats)} ${w.time}`);
    assert.ok(seen.change && seen.warm, 'changed and warmed up');
    assert.ok(g.stats.climbs >= 4 && g.stats.sends >= 3, `climbs ${g.stats.climbs}, sends ${g.stats.sends}`);
    assert.ok(seen.rope > 0, 'on a rope');
    assert.ok(g.stats.left >= 2, `left: ${g.stats.left}`);
    assert.ok(w.events.some((ev) => ev.type === 'gymLeave'), 'out by the door');
    // the climbers' detail: the nearest few every step
    g.focus = g.nodes.rC;
    sim.step(sim.dt);
    for (const P of g.people) if (P.e.onRock) assert.ok([1, 2, 3].includes(P.e.gymEvery));
    assert.ok(CLIMB_LOD.full >= 1);
  } finally {
    Object.assign(GYM, was);
  }
});

test('the bar: queue, order, pay, the bartender makes it (the machine, the tap, the fridge), to a table, drunk; the empty collected and washed', () => {
  const was = { ...GYM };
  Object.assign(GYM, { cap: 0, drinkFor: [10, 12], collectAt: 1 });
  try {
    const { sim, w, G } = gymSim({ members: 0 });
    run(sim, 0.4);
    const g = G();
    assert.equal(g.people.length, 0);
    // two members at the bar: a coffee and a beer
    const add = (drink, k) => {
      const P = { id: 900 + k, name: `Test ${k}`, kind: 'boulder', level: 'regular', room: 'm', walk: 1.3, stay: 1e9, since: w.time, drink, thirsty: true, climbs: 0, falls: 0, sends: 0 };
      const look = { looks: { skin: 'light' }, outfit: { id: 'civilian', cloth: [0.5, 0.5, 0.5], mix: 1 } };
      const e = { p: [g.nodes.aisleE[0] + k, g.floorY, g.nodes.aisleE[2]], yaw: 0, side: 'neutral', civilian: true, actTask: 'gym', guardCtl: true, anim: 'idle', health: 100, name: P.name, ...look, kit: {}, gym: true };
      w.enemies.push(e);
      P.e = e;
      P.street = P.climb = look;
      P.tasks = [{ do: 'bar' }, { do: 'rest', short: true }];
      g.people.push(P);
      return P;
    };
    const A = add('coffee', 0), B = add('beer', 1);
    const states = new Set();
    let drank = 0;
    const done = run(sim, 240, () => {
      for (const D of g.drinks) states.add(D.state);
      if (A.tasks[0]?.state === 'drink' || B.tasks[0]?.state === 'drink') drank++;
      return g.stats.washed >= 2;
    });
    assert.ok(done, `washed ${g.stats.washed}; ${[...states]}`);
    assert.equal(g.stats.orders, 2);
    assert.equal(g.stats.served, 2);
    assert.ok(Math.abs(g.stats.takings - DRINKS.coffee.price - DRINKS.beer.price) < 1e-9, 'paid');
    for (const s of ['making', 'carried', 'ready', 'held', 'table', 'empty', 'tray']) assert.ok(states.has(s), `the drink ${s}`);
    assert.ok(drank > 10, 'drunk at a table');
    const ev = new Set(w.events.map((e) => e.type));
    for (const t of ['drinkOrder', 'cardPay', 'coffeeMachine', 'beerTap', 'glassWash']) assert.ok(ev.has(t), t);
    assert.ok(A.hadDrink && B.hadDrink);
  } finally {
    Object.assign(GYM, was);
  }
});

test('the gym drawn: its hall, bar, mats and training area; a wall of resin holds in its routes\' colours', async () => {
  const { ClimbGymDrawing } = await import('../src/render/climbGym.js');
  const { gymWallGroup, gymWallMaterials } = await import('../src/render/climbGymWall.js');
  const L = gymLayout();
  const d = new ClimbGymDrawing({ p: [0, 0, 0], heading: 0, params: { part: 'inside', ...L }, owner: 0 }, { climbGyms: [] });
  let meshes = 0;
  d.group.traverse((o) => o.isMesh && meshes++);
  assert.ok(meshes > 40, `${meshes}`);
  const S = rockSpec({ ...GYM_WALLS.find((W) => W.id === 'lead').p, surface: 'gym', depth: 0.3 });
  const g = gymWallGroup({ spec: S, origin: [0, 0, 0] }, gymWallMaterials());
  const holds = [];
  g.traverse((o) => o.isInstancedMesh && o.geometry.attributes.iChalk && holds.push(o));
  assert.equal(holds.reduce((a, m) => a + m.count, 0), S.features.length, 'a hold drawn for each');
  const cols = new Set();
  for (const m of holds) for (let k = 0; k < m.count; k++) cols.add(m.instanceColor.getX(k).toFixed(3));
  assert.ok(cols.size >= S.routes.length, 'in their routes’ colours');
});
