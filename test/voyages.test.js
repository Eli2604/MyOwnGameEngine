import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRoute, planRoute, nextWaypoint, pointAlong, sAlong, parseStops, formatStops, pilotLeg, legOf } from '../src/world/transport/sea/route.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { fireAt } from '../src/world/transport/sea/ashore.js';
import { voyageLog, makeVoyageService, attachVoyages } from '../src/world/transport/sea/voyages.js';
import { dragonIsleHeight } from '../tools/authoring/lands/dragonIsle.js';

/**
 * Voyages (PLAN3 BK; src/world/transport/sea/voyages.js): a boat from harbour to harbour, its crew ashore at each (camp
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
  const { SCENARIOS, cloneScene } = await import('./scenes.js');
  const sc = cloneScene(SCENARIOS.fantasy);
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
  // (the boat run up on the beach has voxels now: they walk round its bow; a little longer)
  assert.ok(run(sim, 320, () => said(V, 'depart').length >= 3), `away from the camp: ${V.phase} ${V.crew.map((c) => c.st.task)}`);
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
  const { stepShipRoutes } = await import('../src/world/transport/sea/ships.js');
  const { SCENARIOS } = await import('./scenes.js');
  const SHIP_ROUTES = JSON.parse(JSON.stringify(SCENARIOS.fantasy.shipRoutes));
  const depthAt = (x, z) => -dragonIsleHeight(x, z);
  const svc = { ships: SHIP_ROUTES.map((r) => ({ ...r })), depthAt, origin: [14, 0, 84], box: [14, 84, 67, 101] };
  // her pilot as src/ai/commanders/sailingMaster.js has it: phase, route (marks), mark, goTo
  const P = { phase: 'sail', route: [[1e4, 0]], mark: 0, goTo(m) { this.route = m.map((q) => q.slice()); this.mark = 0; this.calls = (this.calls ?? 0) + 1; return this; } };
  const pos = [-6800 - 14, 0, 300 - 84];
  const F = { nation: 'britain', voyage: P, ship: { state: { position: pos } } };
  const sim = { world: { frigates: [F, { nation: 'spain', voyage: null }] } };
  stepShipRoutes(sim, svc);
  assert.equal(P.calls, 1, 'a leg given');
  const R = svc.ships[0].route;
  assert.ok(R.legs.length === 5 && R.legs.every((L) => !L.failed), 'her cruise planned round the isle (and in to Colossus point)');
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
  const { seamanOutfit } = await import('../src/people/kit/outfits.js');
  const { PERIOD, CREW_KIT } = await import('../src/world/transport/sea/ashore.js');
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

test('on stage its boat has voxels of its own (they burn, a blast breaks them); the crew climb out onto the shore and in again with a clip, not a hop; at the tavern a mug and a plate in their hands; their talk a conversation of the dialogue system', { timeout: 600000 }, async () => {
  const { VOYAGE } = await import('../src/world/transport/sea/voyages.js');
  const { chatNear } = await import('../src/story/yardTalk.js');
  const { F_BURNING } = await import('../src/sim/world.js');
  const sim = sound();
  const w = sim.world;
  run(sim, 0.1);
  const V = V0(sim);
  const f = V.f;
  assert.ok(f?.mb, 'its boat a moving body of voxels');
  let own = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === V.owner) own++;
  assert.ok(own > 40 && V.owner <= VOYAGE.owner, `${own} voxels of its own (owner ${V.owner})`);
  // the crew out onto the shore: by a clip (a mantle up, a step over the gunwale), not the old hop
  const clips = new Set();
  assert.ok(run(sim, 80, () => {
    for (const c of V.crew) if (c.st.task === 'land' && c.st.started) clips.add(c.e.anim);
    return V.phase === 'ashore';
  }), `ashore: ${V.phase}`);
  assert.ok([...clips].some((a) => ['mantle', 'vaultStep', 'dropDown'].includes(a)), `climbed out: ${[...clips]}`);
  assert.ok(!clips.has('stairsUp'));
  // at the tavern: a mug, a plate in their hands; the skipper and the keeper talk (a conversation)
  let held = new Set();
  run(sim, 60, () => {
    for (const c of V.crew) if (c.e.handProp) held.add(c.e.handProp);
    for (const L of w.voyageLocals ?? []) if (L.e.handProp) held.add(L.e.handProp);
    return held.has('mug') && (held.has('both') || held.has('plate')) && (w.voyageChats ?? []).some((C) => C.lines.length >= 2);
  });
  assert.ok(held.has('mug'), `a mug in hand: ${[...held]}`);
  assert.ok(held.has('both') || held.has('plate'), `a plate in hand: ${[...held]}`);
  const C = w.voyageChats.find((q) => q.lines.length >= 2);
  assert.ok(C, 'a talk at the bar or the table');
  const nodes = C.conv.nodes;
  assert.ok(nodes.length >= 2 && nodes[0].next === nodes[1].id && nodes.every((n) => n.speaker), 'its lines a chain of the dialogue system, each its speaker');
  assert.ok(chatNear(sim, C.p) || w.time - C.t > 12, 'heard by someone standing by');
  // its boat on fire: lit in its planking, it burns
  const b = f.body;
  sim.ignite([b.X, b.Y + 0.1, b.Z], 0.5);
  let lit = 0;
  run(sim, 6, () => {
    lit = 0;
    for (let i = 0; i < w.N; i++) if (w.owner[i] === V.owner && w.flags[i] & F_BURNING) lit++;
    return lit >= 2;
  });
  assert.ok(lit >= 1, `${lit} of its voxels burning`);
});

test('a sailing boat off stage goes by the wind: best on a reach, slower running, beating to windward it makes good little; becalmed it is rowed slowly; a row boat its cruise', async () => {
  const { offStageSpeed } = await import('../src/world/transport/sea/voyages.js');
  const svc = { sim: { weather: { windSpeed: 7, windDir: 0 } } };
  // (the wind blows to +x: from −x)
  const V = { kind: 'sail', cruise: 2.2 };
  const at = (deg) => offStageSpeed(svc, { ...V, heading: (deg * Math.PI) / 180 });
  const run_ = at(0), reach = at(90), beat = at(180);
  assert.ok(reach > run_ && run_ > beat, `reach ${reach.toFixed(2)}, run ${run_.toFixed(2)}, beat ${beat.toFixed(2)}`);
  assert.ok(beat < 0.6 * reach, 'to windward it makes good little');
  svc.sim.weather.windSpeed = 2;
  assert.ok(at(90) < reach, 'less in a light air');
  svc.sim.weather.windSpeed = 0.2;
  assert.ok(Math.abs(at(90) - 2.2 * 0.33) < 1e-9, 'becalmed: rowed');
  assert.equal(offStageSpeed(svc, { kind: 'row', cruise: 1.25, heading: 1 }), 1.25);
});

test('a boat whose berth is taken lies off it till the other has gone; then it comes in', async () => {
  const { stepVoyages } = await import('../src/world/transport/sea/voyages.js');
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 } });
  const stopA = { name: 'Out', p: [0, 0], yaw: 0 }, stopB = { name: 'Quay', p: [120, 0], yaw: 0 }, stopC = { name: 'Far', p: [0, 140], yaw: 0 };
  const svc = makeVoyageService([
    { name: 'Hold', route: { name: 'Hold', stops: [stopC, stopB] }, boat: { kind: 'row' }, start: 1, wait: 400 },
    { name: 'Late', route: { name: 'Late', stops: [stopA, stopB] }, boat: { kind: 'row' }, start: 0, wait: 0 },
  ], { depthAt: () => 30 });
  attachVoyages(sim, svc, 'elsewhere', [5000, 0, 5000]);
  const [H, L] = svc.voyages;
  let lay = false;
  for (let k = 0; k < 400; k++) {
    stepVoyages(sim, 0.5);
    if (L.waiting) lay = true;
  }
  assert.ok(lay && L.phase === 'underway', `the late one lies off: ${L.phase}`);
  const end = L.route.legs[0].length;
  assert.ok(L.s <= end - 20, `short of the berth (${L.s.toFixed(0)} of ${end.toFixed(0)} m)`);
  assert.ok(voyageLog(L).some((q) => q.what === 'waitOff'));
  // the other goes: it comes in
  H.until = 0;
  for (let k = 0; k < 200 && L.phase === 'underway'; k++) stepVoyages(sim, 0.5);
  assert.notEqual(L.phase, 'underway');
  assert.equal(L.route.stops[L.stop].name, 'Quay');
  assert.ok(voyageLog(L).some((q) => q.what === 'berthFree'));
});

test('a frigate on a route anchors at an `anchor` stop with a landing and sends her boat ashore with a party; back aboard, she weighs and sails on', async () => {
  const { stepShipRoutes } = await import('../src/world/transport/sea/ships.js');
  const { stepVoyages } = await import('../src/world/transport/sea/voyages.js');
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 } });
  const landing = { name: 'Beach', kind: 'beach', p: [160, 0], yaw: 0, land: [163, null, 0], stay: 30, ashore: 'camp' };
  const svc = makeVoyageService([], { depthAt: () => 30, ships: [{ nation: 'britain', route: { name: 'r', stops: [{ name: 'A', p: [0, 0] }, { name: 'off the beach', p: [100, 0], landing, party: 3 }], keepOff: [] } }] });
  const O = [5000, 0, 5000];
  attachVoyages(sim, svc, 'elsewhere', O);
  const calls = [];
  const P = { phase: 'sail', route: [], mark: 0, ride: 30, goTo(m, o = {}) { this.route = m.map((q) => q.slice()); this.mark = 0; calls.push(['goTo', m.at(-1), !!o.anchorAt]); return this; }, go(ph) { this.phase = ph; calls.push(['go', ph]); } };
  const pos = [0 - O[0], 0, 0 - O[2]];
  const F = { nation: 'britain', voyage: P, crew: null, ship: { state: { position: pos }, body: { yaw: 0 }, toWorld: (q) => [pos[0] + q[0], q[1], pos[2] + q[2]] } };
  sim.world.frigates = [F];
  stepShipRoutes(sim, svc);
  // at A: on for the stop off the beach
  P.mark = P.route.length - 1;
  pos[0] = P.route.at(-1)[0];
  pos[2] = P.route.at(-1)[1];
  stepShipRoutes(sim, svc);
  pos[0] = 100 - O[0];
  pos[2] = 0 - O[2];
  P.mark = P.route.length - 1;
  P.route = [[pos[0], pos[2]]];
  stepShipRoutes(sim, svc);
  assert.equal(F.shipRoute.anchor?.state, 'anchoring', 'she comes to anchor there');
  assert.ok(calls.some((c) => c[0] === 'goTo' && c[2]), 'her sailing master told to anchor');
  P.phase = 'anchored';
  stepShipRoutes(sim, svc);
  assert.equal(F.shipRoute.anchor.state, 'ashore');
  const B = svc.voyages.find((q) => q.party);
  assert.ok(B && B.crew.length === 3, 'her boat away with a party of three');
  assert.equal(B.route.stops[1].name, 'Beach');
  const phases = new Set();
  for (let k = 0; k < 2000 && !B.party.done; k++) {
    stepVoyages(sim, 0.5);
    stepShipRoutes(sim, svc);
    phases.add(B.phase);
  }
  assert.ok(B.party.done, `back aboard (${[...phases]})`);
  assert.ok(['ashore', 'landing'].some((p) => phases.has(p)), 'they were ashore');
  assert.ok(!svc.voyages.includes(B), 'its voyage over');
  stepShipRoutes(sim, svc);
  assert.ok(calls.some((c) => c[0] === 'go' && c[1] === 'riding'), 'she weighs');
  assert.equal(F.shipRoute.anchor, null);
  assert.ok(sim.world.events.some((e) => /sends her boat ashore/.test(e.name)) && sim.world.events.some((e) => /weighs and sails on/.test(e.name)));
});

test('a second house for the crews: the island’s restaurant over its beach, a tavern the island stops know', async () => {
  const { ISLE_INN } = await import('./fantasyFrame.mjs');
  const { SCENARIOS, cloneScene, zoneScene } = await import('./scenes.js');
  // (the island's berths: their tavern the inn)
  const island = SCENARIOS.fantasy.voyages.flatMap((v) => v.route.stops).filter((s) => s.place === 'island');
  assert.ok(ISLE_INN && island.length >= 2 && island.every((s) => s.tavern === ISLE_INN));
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'island'));
  sim.step(sim.dt);
  const spots = (sim.world.voyageSpots ?? []).filter((s) => s.kind === 'tavern');
  assert.ok(spots.some((s) => s.id === ISLE_INN || s.name === ISLE_INN), `its tavern spot (${spots.map((s) => s.id ?? s.name)})`);
});
