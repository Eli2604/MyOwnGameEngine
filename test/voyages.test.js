import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRoute, planRoute, nextWaypoint, pointAlong, sAlong, parseStops, formatStops, pilotLeg, legOf } from '../src/voyage/route.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { fireAt } from '../src/voyage/ashore.js';
import { voyageLog, makeVoyageService, attachVoyages } from '../src/voyage/voyages.js';
import { dragonIsleHeight } from '../src/models/fantasyIsland.js';

/**
 * Voyages (PLAN3 BK; src/voyage/): a boat from harbour to harbour, its crew ashore at each (camp
 * or tavern), back aboard and on. A sound of its own (a strip of sea between two shores: a tavern
 * on the west one, a camp site on the east), its boat and crew real (the float on the sea, the men
 * walking the voxels, the camp's fire real fire); and the Fantasy world's routes planned round its
 * coasts.
 */

/** The sound: sea 0.75 m deep between two banks 0.75 m over it; the tavern west, the camp east. */
function sound({ plan = ['tavern', 'camp'], stay = [45, 100], kind = 'row', crew = 3, depth = 16, voyage = true } = {}) {
  const sim = createSimulation({
    world: { size: [40, 5, depth], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 1, ambient: 18, time: 14 },
    objects: [
      {
        type: 'terrain', x: 20, z: depth / 2,
        params: {
          width: 40, depth, base: 0.2, surface: 'sand', edge: 0, shell: 0.6,
          areas: [
            { name: 'West', shape: 'rectangle', x: -15.5, z: 0, width: 9, depth, height: 1.5, slope: 0.6, noise: 0, surface: 'grass', mode: 'add' },
            { name: 'East', shape: 'rectangle', x: 15.5, z: 0, width: 9, depth, height: 1.5, slope: 0.6, noise: 0, surface: 'grass', mode: 'add' },
          ],
        },
      },
      { type: 'tavern', params: { name: 'The Gull', width: 6, depth: 5, tables: 2, locals: 1 }, x: 4.5, z: 5, y: 'auto' },
      { type: 'campSite', params: { id: 'east', beds: 3 }, x: 35, z: 8, y: 'auto' },
      voyage && {
        type: 'voyage', x: 20, z: 8, y: 1.2,
        params: { name: 'Gull', kind, crew, wait: 4, start: 1, stops: `West -9.4,0,180 beach ${stay[0]}s ${plan[0]} land=3,0; East 9.4,0,0 beach ${stay[1]}s ${plan[1]} land=3,0` },
      },
    ].filter(Boolean),
  });
  // the sea (as a fantasyLand or an island gives one): its still level over the sand
  sim.world.sea = { level: 1.2, box: [0, 0, 0, 0] };
  return sim;
}
const ZERO = 0;
function run(sim, secs, until = () => false, dt = 0.05) {
  const n = Math.round(secs / dt);
  for (let k = 0; k < n; k++) {
    sim.step(dt);
    if (until()) return true;
  }
  return false;
}
const V0 = (sim) => sim.world.voyages?.svc.voyages[0];
const said = (V, what) => voyageLog(V).filter((q) => q.what === what);

test('routes: stops parsed and written back; legs planned round the land over deep water; the marks steered for', () => {
  const S = parseStops('Quay 0,0,90 stage 60s tavern; Point 40,12 beach 300s camp land=2,0');
  assert.equal(S.length, 2);
  assert.deepEqual(S[1].p, [40, 12]);
  assert.equal(S[0].yawDeg, 90);
  assert.equal(S[1].kind, 'beach');
  assert.equal(S[1].stay, 300);
  assert.equal(S[1].ashore, 'camp');
  assert.deepEqual(S[1].landRel, [2, 0]);
  assert.deepEqual(parseStops(formatStops(S)), S, 'written back unchanged');
  // a wall of land between the stops with a gap at its north end: the way goes round through it
  const depth = (x, z) => (x > 18 && x < 22 && z > -20 ? -1 : 3);
  const r = planRoute(makeRoute({ name: 't', stops: [{ name: 'a', p: [0, 0] }, { name: 'b', p: [40, 0] }] }), depth, { cell: 1, margin: 40 });
  const L = r.legs[0];
  assert.ok(!L.failed && L.pts.length >= 3, 'a way found');
  for (let s = 0; s <= L.length; s += 0.5) {
    const q = pointAlong(L, s).p;
    assert.ok(depth(q[0], q[1]) > 0, `over water at ${q.map((v) => v.toFixed(1))}`);
  }
  assert.ok(L.pts.some((q) => q[1] < -20), 'round the end of the land');
  assert.ok(L.length < 1.4 * (40 + 2 * 21), `pulled tight: ${L.length.toFixed(1)} m`);
  assert.ok(Math.abs(sAlong(L, pointAlong(L, 17).p) - 17) < 0.05);
  // steering: the next mark, passed marks dropped, the stop last
  const cur = { leg: 0, i: 1 };
  const w0 = nextWaypoint(r, cur, [0, 0]);
  assert.ok(!w0.last && w0.radius > 2);
  // (sailed along it)
  for (let k = 0; k <= 40; k++) nextWaypoint(r, cur, pointAlong(L, (k / 40) * L.length * 0.97).p);
  const end = nextWaypoint(r, cur, [39.5, 0.2]);
  assert.ok(end.last && end.stop.name === 'b' && end.radius < 2);
  // a sailing master's orders (the frigate's pilot: its marks, where to anchor)
  const P = pilotLeg(r, 0);
  assert.deepEqual(P.anchorAt, [40, 0]);
  assert.ok(P.route.length >= 1);
  // back the other way: the second leg of the round
  assert.equal(r.legs.length, 2);
  assert.equal(legOf(r, 1).from, 1);
});

test('the Fantasy world: the routes between its harbours planned round the coasts, over water deep enough', async () => {
  const { fantasyWorld, VOYAGES } = await import('../src/fantasyWorld.js');
  const sc = fantasyWorld();
  assert.ok(sc.voyages?.length >= 3, 'a few routes');
  const depth = (x, z) => -dragonIsleHeight(x, z);
  for (const v of sc.voyages) {
    const r = planRoute(makeRoute(v.route), depth, { depth: 0.5 });
    assert.equal(r.legs.length, r.stops.length, `${v.name}: a round`);
    for (const L of r.legs) {
      assert.ok(!L.failed, `${v.name} leg ${L.from}: a way by sea`);
      // (the first and last few metres come in to the berth over the shallows)
      for (let s = 6; s <= L.length - 6; s += 1) {
        const q = pointAlong(L, s).p;
        assert.ok(depth(q[0], q[1]) >= 0.45, `${v.name} leg ${L.from} at ${q.map((x) => x.toFixed(1))}: ${depth(q[0], q[1]).toFixed(2)} m deep`);
      }
    }
    // each stop in its place's box, a place of the world
    for (const s of r.stops) {
      const Z = sc.zones[s.place];
      assert.ok(Z, `${v.name}: ${s.name}'s place ${s.place}`);
      const [ox, , oz] = Z.origin;
      assert.ok(s.p[0] > ox && s.p[0] < ox + Z.world.size[0] && s.p[1] > oz && s.p[1] < oz + Z.world.size[2], `${s.name} in ${s.place}`);
      assert.ok(depth(s.p[0], s.p[1]) > 0.3, `${s.name}: afloat where it lies (${depth(s.p[0], s.p[1]).toFixed(2)} m)`);
    }
  }
  assert.ok(VOYAGES);
});

test('a voyage: across the sound and back, the crew to the tavern (seated, at the bar) and to a camp (its fire lit, then out), aboard again and away', { timeout: 600000 }, () => {
  const sim = sound();
  const w = sim.world;
  run(sim, 0.1);
  const V = V0(sim);
  assert.ok(V, 'the voyage');
  assert.equal(V.crew.length, 3);
  assert.ok(V.route.legs.length === 2 && V.route.legs.every((L) => !L.failed), 'its legs planned over the sound');
  assert.ok(V.f && w.floats.includes(V.f), 'its boat on the water');
  assert.equal(V.crew.filter((c) => c.e?.boat === V.f).length, 3, 'its crew in it');
  // --- the tavern first: they land, walk in, sit down, one at the bar
  assert.ok(run(sim, 80, () => V.phase === 'ashore'), `ashore at the tavern: ${V.phase}`);
  assert.equal(V.plan, 'tavern');
  assert.ok(V.crew.every((c) => !c.e.boat), 'out of the boat');
  const tav = w.voyageSpots.find((s) => s.kind === 'tavern');
  let seated = 0, atBar = 0;
  run(sim, 40, () => {
    seated = V.crew.filter((c) => c.e.seated && Math.hypot(c.e.p[0] - tav.p[0], c.e.p[2] - tav.p[2]) < 5).length;
    atBar = V.crew.filter((c) => c.st.task === 'bar').length;
    return seated >= 1 && atBar >= 1;
  });
  assert.ok(seated >= 1, `sat at a table: ${V.crew.map((c) => c.st.task)}`);
  assert.ok(atBar >= 1, 'one at the bar');
  assert.ok(V.crew.some((c) => ['eatSit', 'drinkSit', 'talkSit'].includes(c.e.anim)), `eating, drinking: ${V.crew.map((c) => c.e.anim)}`);
  const keeper = w.voyageLocals.find((q) => q.keeper);
  assert.ok(keeper && !keeper.e.dead, 'the keeper behind the bar');
  // --- back aboard, across to the camp
  assert.ok(run(sim, 120, () => said(V, 'depart').length >= 2), `away again: ${V.phase}`);
  assert.ok(said(V, 'boarded').length >= 1, 'they boarded');
  assert.ok(V.crew.every((c) => c.e?.boat === V.f), 'all three in the boat');
  assert.ok(!w.seats.some((s) => V.crew.some((c) => s.by === c.e)), 'their chairs free again');
  assert.ok(run(sim, 60, () => V.phase === 'ashore' && V.plan === 'camp'), `ashore at the camp: ${V.phase} ${V.plan}`);
  const camp = w.voyageSpots.find((s) => s.kind === 'camp');
  // the camp made: the tent, the bedrolls, wood, the fire lit (real fire in the pit)
  let burning = 0;
  assert.ok(run(sim, 90, () => V.camp?.lit && (burning = fireAt(w, camp.fire).burning) > 0), `the fire lit: ${V.crew.map((c) => c.st.task)} wood ${V.camp?.wood}`);
  assert.ok(V.camp.wood >= 1 && V.camp.pitched && V.camp.beds >= 1, `the camp made: wood ${V.camp.wood}, tent ${V.camp.pitched}, beds ${V.camp.beds}`);
  assert.ok(burning > 0, 'burning in the pit');
  // --- leaving: the fire doused till it is out, the tent struck, aboard, away
  assert.ok(run(sim, 200, () => said(V, 'depart').length >= 3), `away from the camp: ${V.phase} ${V.crew.map((c) => c.st.task)}`);
  assert.ok(V.camp.out && !V.camp.lit, 'the fire put out');
  const F = fireAt(w, camp.fire);
  assert.equal(F.burning, 0, 'nothing burns in the pit');
  assert.ok(V.camp.douses >= 2, `doused ${V.camp.douses} times`);
  assert.ok(!V.camp.pitched, 'the tent struck');
  assert.ok(V.crew.every((c) => c.e?.boat === V.f && !c.dead), 'all aboard, alive');
  void ZERO;
});

test('a world of places: out of the place that runs the boat goes on as arithmetic (its float and its crew taken out), ashore there as a clock; back into it, on the water again, and its crew ashore for real', { timeout: 600000 }, () => {
  // the sound as one place of a larger sea: a stop on its west beach, another 90 m off to the north
  // (a place not running); its depths: the sound's banks, open sea round it
  const sim = sound({ depth: 30, voyage: false });
  const w = sim.world;
  const depthAt = (x, z) => (x > 0 && x < 40 && z > 0 && z < 30 ? (x < 9.6 || x > 30.4 ? -1 : 0.75) : 3);
  const svc = makeVoyageService([{
    name: 'Tern', boat: { kind: 'motor' }, wait: 3, start: 0,
    crew: [{ name: 'Ada', role: 'skipper' }, { name: 'Bo', role: 'hand' }],
    route: { name: 'Tern', stops: [
      { name: 'West', place: 'sound', kind: 'beach', p: [10.7, 20], yaw: Math.PI, land: [7.7, null, 20], moor: [8.5, null, 20], stay: 30, ashore: 'tavern' },
      { name: 'Away', place: 'away', kind: 'beach', p: [20, -90], yaw: Math.PI / 2, land: [20, null, -94], stay: 120, ashore: 'camp' },
    ] },
  }], { depthAt });
  attachVoyages(sim, svc, 'sound', [0, 0, 0]);
  const V = svc.voyages[0];
  run(sim, 0.1);
  assert.ok(V.physical && w.floats.includes(V.f), 'on the water at its first stop');
  assert.equal(w.enemies.filter((e) => e.voyageCrew === V.id).length, 2, 'its crew here');
  // out of the sound: taken off its water, on as arithmetic
  assert.ok(run(sim, 60, () => V.phase === 'underway' && !V.physical), `off stage: ${V.phase}`);
  assert.ok(!w.floats.some((f) => f.voyage === V.id), 'its float gone from this world');
  assert.equal(w.enemies.filter((e) => e.voyageCrew === V.id).length, 0, 'its crew gone with it');
  assert.ok(V.pos[1] < 4, `left by the north: ${V.pos[1].toFixed(1)}`);
  // there and ashore (a camp, as a clock: the fire lit, then out when they leave)
  let lit = false;
  assert.ok(run(sim, 400, () => {
    lit ||= !!V.camp?.lit;
    return said(V, 'depart').length >= 2;
  }), `away again: ${V.phase}`);
  assert.equal(said(V, 'ashore')[0].plan, 'camp');
  assert.ok(lit && V.camp.out, 'the camp fire lit, then out (the clock of a place not running)');
  // back: on the water again as it comes into the sound, made fast, its crew ashore here, at the tavern
  assert.ok(run(sim, 200, () => V.physical && V.phase === 'underway'), 'back on this water');
  assert.ok(w.floats.some((f) => f.voyage === V.id), 'its float here again');
  assert.equal(w.enemies.filter((e) => e.voyageCrew === V.id).length, 2, 'its crew aboard here');
  assert.ok(run(sim, 120, () => V.phase === 'ashore' && V.stop === 0), `ashore: ${V.phase}`);
  assert.ok(V.crew.every((c) => c.e && !c.e.boat && c.ew === w), 'they walk this world');
  assert.ok(said(V, 'arrive').every((q) => q.took > 0), 'its legs');
  // the cost: the service's step, all in
  assert.ok(svc.stats.ms / svc.stats.steps < 1, `${(svc.stats.ms / svc.stats.steps).toFixed(3)} ms a step`);
});

test('a frigate on a route: its legs given to her pilot (goTo) one after another in the place frame; a fight takes her course until she has run it out', async () => {
  const { stepShipRoutes } = await import('../src/voyage/ships.js');
  const { SHIP_ROUTES } = await import('../src/fantasyWorld.js');
  const depthAt = (x, z) => -dragonIsleHeight(x, z);
  const svc = { ships: SHIP_ROUTES.map((r) => ({ ...r })), depthAt, origin: [14, 0, 84], box: [14, 84, 67, 101] };
  // her pilot as src/ship/frigatePilot.js has it: phase, route (marks), mark, goTo
  const P = { phase: 'sail', route: [[1e4, 0]], mark: 0, goTo(m) { this.route = m.map((q) => q.slice()); this.mark = 0; this.calls = (this.calls ?? 0) + 1; return this; } };
  const pos = [-6800 - 14, 0, 300 - 84];
  const F = { nation: 'britain', voyage: P, ship: { state: { position: pos } } };
  const sim = { world: { frigates: [F, { nation: 'spain', voyage: null }] } };
  stepShipRoutes(sim, svc);
  assert.equal(P.calls, 1, 'a leg given');
  const R = svc.ships[0].route;
  assert.ok(R.legs.length === 4 && R.legs.every((L) => !L.failed), 'her cruise planned round the isle');
  // on for the west mark (the nearest), in the place's frame
  assert.deepEqual(P.route.at(-1), [-1200 - 14, 300 - 84]);
  for (const L of R.legs) for (const q of L.pts) assert.ok(depthAt(q[0], q[1]) >= 9 || L.pts.indexOf(q) === 0, 'deep water for her');
  // a fight takes her course (battle.js: goTo a point near the enemy), then gives back what was left
  P.goTo([[500, 500]]);
  stepShipRoutes(sim, { ...svc, ships: svc.ships });
  assert.deepEqual(P.route, [[500, 500]], 'her course while it lasts');
  // there: the next leg
  pos[0] = 500;
  pos[2] = 500;
  P.mark = 0;
  stepShipRoutes(sim, svc);
  assert.equal(F.shipRoute.legs, 1, 'on to the next leg');
  assert.deepEqual(P.route.at(-1), [0 - 14, -700 - 84], 'the north mark next');
});

test('dressed for the age: the seamen in shirts, breeches and kerchiefs, the tavern people as villagers, all on the bare body (no soldier kit)', async () => {
  const { seamanOutfit } = await import('../src/voyage/dress.js');
  const { PERIOD, CREW_KIT } = await import('../src/voyage/ashore.js');
  const looks = new Set();
  for (let k = 0; k < 8; k++) {
    const o = seamanOutfit(k);
    assert.equal(o.id, 'sailor');
    assert.ok(o.cloth && o.breeches && o.kerchief && ['knit', 'tarred', 'none'].includes(o.hat));
    looks.add(JSON.stringify(o));
  }
  assert.ok(looks.size >= 4, 'not all alike');
  assert.equal(PERIOD.keeper.id, 'period');
  assert.ok(PERIOD.keeper.apron, 'the keeper in his apron');
  assert.ok(PERIOD.locals.some((o) => o.dress && o.shawl) && PERIOD.locals.some((o) => o.waistcoat && o.breeches), 'women in skirts and shawls, men in waistcoats');
  assert.ok(!CREW_KIT.knife && CREW_KIT.armour === 'none' && !CREW_KIT.helmet && CREW_KIT.flash === 0, 'no soldier kit');
});
