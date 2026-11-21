import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene, zoneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { addFrigate, stepFrigates } from '../src/ship/frigateWorld.js';
import { addShipyard, stepShipyards, SHIP_SPOTS, YARD } from '../src/ship/shipyard.js';
import { damageOf, damageState } from '../src/ship/shipDamage.js';
import { DOCKS, FRIGATE, FRIGATE_AT, SEA_Y, VILLAGE, dragonIsleHeight, onRoad } from '../src/models/fantasyIsland.js';
import { docksLayout } from '../src/models/docks.js';
import { buildDocks, buildDockPiece } from '../src/render/docks.js';
import { VillageDrawing } from '../src/render/villageDrawing.js';

/** A bare sea (no voxels) with the yard at the origin and a frigate at its quay (or off it), no crew. */
function yardWorld({ pace = 4, auto = true, at = null } = {}) {
  const world = { time: 0, events: [], props: [], eye: [-5000, 0, -5000], _frigateScan: true };
  const sim = { world, weather: { windSpeed: 0, windDir: 0 }, dt: 0.05 };
  const Y = addShipyard(sim, { type: 'shipyard', p: [0, 0, 0], heading: 0, params: { pace, auto } });
  const B = Y.Lo.berth;
  const F = addFrigate(sim, { type: 'frigate', p: [at?.[0] ?? B.x, 0, at?.[1] ?? B.z], heading: 0, params: { sails: 'furled' } }, { crew: false });
  const run = (s, until = null, each = null) => {
    for (let t = 0; t < s; t += sim.dt) {
      world.time += sim.dt;
      stepFrigates(sim, sim.dt);
      stepShipyards(sim, sim.dt);
      each?.();
      if (until?.()) return true;
    }
    return false;
  };
  return { sim, world, Y, F, run };
}

/** Every kind of damage on her: holes both sides, water, a mast gone and one struck, torn sails, parted lines, a battered hull. */
function batter(F) {
  const D = damageOf(F);
  D.hull = 0.55;
  D.leaks.push({ q: [5, -0.5, -5.6], A: 0.014 }, { q: [-8, -1, 5.6], A: 0.014 }, { q: [2, 0.2, -5.6], A: 0.014 });
  D.water = 60;
  D.lines = 5;
  F.ship.sails.mainTopsail.torn = 0.6;
  F.ship.sails.foreCourse.torn = 0.3;
  (F.ship.mastLost ??= {}).mizzen = true;
  for (const q of Object.values(F.ship.sails)) if (q.def.mast === 'mizzen') (q.lost = true), (q.torn = 1);
  D.masts.fore = 1;
  return D;
}
const sound = (F) => {
  const S = damageState(F);
  return S.hull === 1 && S.holes === 0 && S.water === 0 && S.lines === 0 && !S.sunk && Object.values(S.sails).every((v) => v === 0) && Object.values(S.masts).every((m) => !m.lost && m.hits === 0);
};
/** Every number of a man's place and pose is finite. */
function finite(m) {
  const ok = (p) => !p || p.every(Number.isFinite);
  const P = m.pose ?? {};
  return ok(m.p) && Number.isFinite(m.yaw) && ok(P.hands?.L) && ok(P.hands?.R) && ok(P.feet?.L) && ok(P.feet?.R) && ok(P.hips) && ok(P.torso) && (P.props ?? []).every((q) => ok(q.a) && ok(q.b) && ok(q.at)) && ok(P.line?.from) && ok(P.line?.through);
}

test('the docks: a level quay in the frigate\'s place with deep water at its face, a sawpit sunk in the yard, a road down from the village square', () => {
  // the quay's ground: level, inside her place; the pit lower; the sea deep where she lies
  assert.ok(DOCKS.x0 >= FRIGATE.origin[0] && DOCKS.x1 <= FRIGATE.origin[0] + FRIGATE.size[0] && DOCKS.z0 >= FRIGATE.origin[2], 'inside the frigate\'s place');
  for (let x = DOCKS.x0 + 0.5; x < DOCKS.x1; x += 2.5) for (let z = DOCKS.z0 + 0.5; z < DOCKS.z1; z += 1.5) {
    const y = dragonIsleHeight(x, z);
    const P = DOCKS.pit;
    const inPit = x > P.x0 - 0.3 && x < P.x1 + 0.3 && z > P.z0 - 0.3 && z < P.z1 + 0.3;
    if (!inPit) assert.equal(y, DOCKS.level, `level at ${x}, ${z}`);
  }
  assert.equal(dragonIsleHeight((DOCKS.pit.x0 + DOCKS.pit.x1) / 2, (DOCKS.pit.z0 + DOCKS.pit.z1) / 2), DOCKS.level - DOCKS.pit.depth);
  assert.ok(dragonIsleHeight(FRIGATE_AT[0], DOCKS.z1 + 0.5) < -6, 'deep at the quay\'s face');
  // her side 2.4 m off the face (the layout's berth is her midships)
  const Lo = docksLayout({ level: DOCKS.level, shipX: FRIGATE_AT[0] - DOCKS.x0, shipZ: FRIGATE_AT[1] - DOCKS.z1 });
  assert.ok(Math.abs(Lo.berth.z - 8) < 1e-9 && Lo.level === DOCKS.level);
  // the road: on land all the way from the square (inside the village's place) to the quay, gravel on it
  const R = DOCKS.road;
  assert.ok(R[0][0] > VILLAGE.origin[0] && R[0][1] < VILLAGE.origin[2] + VILLAGE.size[2]);
  for (let k = 1; k < R.length; k++) for (let t = 0; t <= 1; t += 0.1) {
    const x = R[k - 1][0] + (R[k][0] - R[k - 1][0]) * t, z = R[k - 1][1] + (R[k][1] - R[k - 1][1]) * t;
    assert.ok(dragonIsleHeight(x, z) > 0.9, `the road dry at ${x.toFixed(1)}, ${z.toFixed(1)}: ${dragonIsleHeight(x, z).toFixed(2)}`);
    assert.ok(onRoad(x, z));
  }
  assert.ok(SEA_Y > 0);
});

test('the docks drawn: one batched model (merged per material, the repeats instanced), finite; the ship\'s pieces small', () => {
  const d = new VillageDrawing({ kind: 'docks', params: {}, p: [0, 0, 0] }, null, buildDocks({}));
  assert.ok(d.stats.drawCalls <= 32, `${d.stats.drawCalls} draw calls`);
  assert.ok(d.stats.tris > 15000 && d.stats.tris < 40000, `${Math.round(d.stats.tris)} triangles`);
  assert.ok(d.stats.instanced >= 6, 'coping, flags, bollards, fenders, planks, blocks instanced');
  const fin = (dr) => dr.meshes.every((m) => ['position', 'normal'].every((n) => m.geometry.attributes[n].array.every(Number.isFinite)));
  assert.ok(fin(d));
  // what is there: the hull in frame on the stocks, the sawpit's log, the rope walk, the workshop, the sheers
  const names = new Set(d.parts.list.map((p) => p.name));
  for (const n of ['quayWall', 'coping', 'flag', 'bollard', 'boatSteps', 'sheers', 'crane', 'groundWays', 'keel', 'frame8', 'ribbands', 'planking', 'scaffold', 'pitLining', 'sawLog', 'stackPlank', 'spars', 'steamBox', 'furnace', 'pitchPot', 'ropeWalkFrame', 'ropeWheel', 'shedFrame', 'bench', 'tools']) assert.ok(names.has(n), n);
  let calls = 0, tris = 0;
  for (const [kind, p] of [['brow', { a: [27.9, 1.25, -3.9], b: [22.4, 7, 3.17], steps: 3, deck: 6, trestle: [25.2, 3.9, -0.35] }], ['stage', {}], ['sheers', {}], ['spar', {}], ['cart', { load: { planks: true, canvas: true } }], ['launch', {}], ['line', {}]]) {
    const q = new VillageDrawing({ kind, params: p, p: [0, 0, 0] }, null, buildDockPiece(kind, p));
    assert.ok(fin(q) && q.stats.drawCalls <= 6, `${kind}: ${q.stats.drawCalls}`);
    calls += q.stats.drawCalls;
    tris += q.stats.tris;
  }
  assert.ok(calls <= 30 && tris < 6000, `${calls} calls, ${Math.round(tris)} triangles for a repair's pieces`);
});

test('a damaged ship at the quay: her captain goes ashore to the master shipwright, the gang comes with tools and timber, every kind of damage is mended over time, they go back and he goes aboard', () => {
  const { world, Y, F, run } = yardWorld({ pace: 4 });
  batter(F);
  let bad = 0;
  const each = () => {
    for (const m of Y.men) if (!finite(m)) bad++;
  };
  // at rest first: the men at their work in the yard
  assert.equal(Y.access(F), 'brow');
  const home = Y.men.filter((m) => m.role === 'shipwright').map((m) => m.station.at.slice());
  assert.equal(home.length, 8);
  // taken in hand by itself, a few seconds after she is seen lying there hurt
  assert.ok(run(10, () => Y.jobs.length === 1, each), 'a job');
  const J = Y.jobOf(F);
  assert.equal(J.state, 'report');
  assert.equal(F.repairing, J);
  const cap = Y.captains.get(F);
  assert.ok(cap.on === F, 'the captain starts from aboard');
  // down the brow: off her, on the quay at the brow's foot
  assert.ok(run(40, () => !cap.on && Math.hypot(cap.p[0] - Y.Lo.brow.foot[0], cap.p[2] - Y.Lo.brow.foot[2]) < 0.3, each), 'down the brow');
  // to the master: the talk, its lines one after another, as events too
  assert.ok(run(60, () => J.state === 'talk', each), `to the master (${J.state})`);
  assert.ok(Math.hypot(cap.p[0] - Y.master.p[0], cap.p[2] - Y.master.p[2]) < 2, 'face to face');
  assert.ok(run(40, () => J.state === 'muster', each));
  const said = world.events.filter((e) => e.type === 'shipyard' && /^The (captain|master shipwright):/.test(e.name));
  assert.equal(said.length, 5);
  assert.match(said[0].name, /3 shot holes.*water.*mizzen mast gone.*fore mast wounded.*lines shot away/);
  assert.equal(J.talk.conversation.nodes.length, 5, 'the same as a conversation (story/dialogue.js)');
  assert.ok(J.talk.conversation.nodes.slice(0, 4).every((n) => n.next));
  // nothing mended yet: the holes still let the sea in
  assert.equal(damageState(F).holes, 3);
  // the gang comes: tools taken up, planks on shoulders, the cart to the quay
  let carried = false, tools = 0;
  assert.ok(run(120, () => {
    carried ||= Y.men.some((m) => m.carry === 'plank');
    tools = Math.max(tools, Y.men.filter((m) => m.tool && !m.stowed).length);
    return J.state === 'work';
  }, each), 'at work');
  assert.ok(carried && tools === 8 && Y.cart.load, `planks carried, ${tools} with their tools, the cart loaded`);
  assert.ok(Y.summary().aboard >= 2);
  // each part comes back over time, not at once: watch them
  const seen = { holes: new Set(), water: new Set(), hull: new Set(), sails: new Set(), lines: new Set() };
  let stages = 0, sheers = false;
  const t0 = world.time;
  assert.ok(run(600, () => {
    const S = damageState(F);
    seen.holes.add(S.holes);
    seen.water.add(Math.round(S.water / 10));
    seen.hull.add(Math.round(S.hull * 20));
    seen.sails.add(Math.round(S.sails.mainTopsail * 10));
    seen.lines.add(S.lines);
    stages = Math.max(stages, J.stages.filter((s) => s.rigged).length);
    sheers ||= !!J.sheers;
    return J.state === 'return';
  }, each), `mended (${JSON.stringify(Y.summary().jobs)})`);
  assert.ok(world.time - t0 > 60, `it takes time (${(world.time - t0).toFixed(0)} s at four times the pace)`);
  assert.ok(seen.holes.size === 4 && seen.water.size >= 5 && seen.hull.size >= 6 && seen.sails.size >= 5 && seen.lines.size >= 3, JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.size]))));
  assert.equal(stages, 2, 'a stage over each side');
  assert.ok(sheers, 'the sheers for the mast');
  assert.ok(sound(F), JSON.stringify(damageState(F)));
  assert.ok(!F.ship.mastLost.mizzen && !F.ship.sails.spanker.lost);
  const kinds = new Set(J.tasks.map((T) => T.kind));
  for (const k of ['holes', 'water', 'mast', 'sails', 'lines', 'hull', 'fish']) assert.ok(kinds.has(k), k);
  // back to the yard, every man at his station again, the cart home; the captain aboard: done
  assert.ok(run(240, () => J.state === 'done', each), `done (${J.state})`);
  assert.equal(Y.jobs.length, 0);
  assert.ok(F.repaired > 0 && !F.repairing);
  assert.ok(cap.on === F && Math.hypot(cap.q[0] - SHIP_SPOTS.quarterdeck[0], cap.q[2] - SHIP_SPOTS.quarterdeck[2]) < 0.5, 'the captain on his quarterdeck');
  assert.ok(Y.men.every((m) => m.role === 'captain' || !m.on), 'nobody of the yard left aboard');
  run(120, null, each);
  const men = Y.men.filter((m) => m.role === 'shipwright');
  const off = men.map((m, k) => Math.hypot(m.p[0] - home[k][0], m.p[2] - home[k][2]));
  // (at his station, or on his walk to the timber stack and back)
  assert.ok(off.filter((d) => d < 0.4).length >= 5 && men.every((m) => !m.job && m.stowed), `at their stations: ${off.map((d) => d.toFixed(1))}`);
  assert.ok(Math.hypot(Y.master.p[0] - Y.Lo.master.at[0], Y.master.p[2] - Y.Lo.master.at[2]) < 0.3);
  assert.ok(Math.hypot(Y.cart.p[0] - Y.Lo.cart.home[0], Y.cart.p[2] - Y.Lo.cart.home[1]) < 2.5 && !Y.cart.load, 'the cart home');
  assert.equal(bad, 0, 'no NaN in any man\'s place or pose');
  // and she is not taken in hand again
  assert.ok(!run(20, () => Y.jobs.length > 0));
  // the cost: a fraction of a millisecond a step, at rest and in a repair
  assert.ok(Y.cost.avg < 1 && Y.cost.max < 25, `${Y.cost.avg.toFixed(3)} ms a step (max ${Y.cost.max.toFixed(2)})`);
});

test('an undamaged ship at the quay triggers nothing: the yard at its own work, her captain at the brow with his papers', () => {
  const { world, Y, F, run } = yardWorld({ pace: 4 });
  const t0 = performance.now();
  let steps = 0;
  run(90, null, () => steps++);
  const ms = (performance.now() - t0) / steps;
  assert.equal(Y.jobs.length, 0);
  assert.equal(Y.done.length, 0);
  assert.ok(!world.events.some((e) => e.type === 'shipyard'));
  assert.ok(!F.repairing && !F.repaired);
  const cap = Y.captains.get(F);
  assert.ok(cap && !cap.on, 'her captain ashore');
  assert.ok(Math.hypot(cap.p[0] - Y.Lo.captain.at[0], cap.p[2] - Y.Lo.captain.at[2]) < 0.1, 'at the foot of the brow');
  assert.ok(cap.pose.props.some((q) => q.kind === 'papers'), 'his papers in his hand');
  // in both hands, before him at his chest, tilted to his eyes, his head bowed over them
  const pp = cap.pose.props.find((q) => q.kind === 'papers');
  assert.equal(pp.hand, 'both');
  assert.ok(pp.tilt > 0.5 && cap.pose.pitch < 0, 'reading them');
  const { L, R } = cap.pose.hands;
  assert.ok(L && R && Math.hypot(L[0] - R[0], L[2] - R[2]) > 0.18 && Math.hypot(L[0] - R[0], L[2] - R[2]) < 0.26, 'a hand at each side of the sheet');
  assert.ok(Math.abs(L[1] - pp.at[1]) < 0.05 && Math.abs(pp.at[1] - cap.p[1] - 1.14) < 0.05, 'at his chest');
  // speaking (the intro's dialogue: m.speaking): the papers in his left hand, the right out
  cap.speaking = true;
  run(5);
  assert.equal(cap.pose.props.find((q) => q.kind === 'papers')?.hand, 'L');
  assert.ok(cap.pose.hands.R, 'his right hand out as he speaks');
  cap.speaking = false;
  // the yard's own work: adze, caulking, the pit saw (two men, one over the other), the plane, the pitch
  const work = Y.men.filter((m) => m.role === 'shipwright').map((m) => m.pose.props?.[0]?.kind ?? m.pose.kind);
  for (const k of ['adze', 'iron', 'saw', 'plane', 'tarBrush']) assert.ok(work.includes(k) || Y.men.some((m) => m.pose.kind === 'walk'), `${k}: ${work}`);
  const top = Y.men.find((m) => m.station?.id === 'sawTop'), pit = Y.men.find((m) => m.station?.id === 'sawPit');
  assert.ok(top.p[1] - pit.p[1] > 1.5, 'the top sawyer over the pitman');
  assert.ok(Y.men.every(finite));
  // the director's order is refused: she is sound
  assert.deepEqual(Y.repair(F), { ok: false, reason: 'she is sound' });
  // bounded: the yard at rest costs next to nothing
  assert.ok(Y.cost.avg < 0.5, `${Y.cost.avg.toFixed(3)} ms a step`);
  assert.ok(ms < 10, `${ms.toFixed(2)} ms a step, ship and yard`);
});

test('a director\'s order, and a ship lying off: shipyard.repair(ship) sends the gang out in the yard\'s launch; a ship under way is refused', () => {
  const { world, Y, F, run } = yardWorld({ pace: 6, auto: false, at: [30, 70] });
  const D = damageOf(F);
  D.lines = 4;
  D.hull = 0.8;
  assert.equal(Y.access(F), 'boat', 'held off the quay: the launch');
  run(20);
  assert.equal(Y.jobs.length, 0, 'not by itself (auto off)');
  // by her Frigate, her prop or F: the same ship
  assert.equal(Y.shipOf(F.ship), F);
  assert.equal(Y.shipOf(F.pr), F);
  const J = world.shipyard.repair(F.ship);
  assert.ok(J.ok && J.access === 'boat' && J.state === 'report');
  assert.equal(Y.repair(F), J, 'one job a ship');
  let rode = 0, far = 0;
  assert.ok(run(900, () => {
    rode = Math.max(rode, Y.launch.riders.length);
    far = Math.max(far, Y.launch.p[2]);
    return J.state === 'done';
  }), `done (${J.state}, ${JSON.stringify(Y.summary())})`);
  assert.ok(rode >= 4 && far > 50, `${rode} in the launch, ${far.toFixed(0)} m out`);
  assert.equal(damageState(F).lines, 0);
  assert.equal(damageState(F).hull, 1);
  assert.ok(Y.men.every((m) => m.role === 'captain' || !m.on));
  run(60);
  assert.equal(Y.launch.state, 'quay', 'the launch back at the steps');
  // under way (not held, moving): out of the yard's reach
  D.lines = 2;
  F.ship.hold = null;
  F.ship.body.vx = 3;
  assert.equal(Y.access(F), null);
  assert.equal(Y.repair(F).ok, false);
  assert.throws(() => Y.repair(F).state.x);
  assert.ok(YARD.reach > 100);
});

test('in the Fantasy world: the Spanish frigate lies at the quay, the brow\'s voxels climb to her entry port; holed, her captain fetches the shipwrights and she is made sound', () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  sim.step(sim.dt);
  const Y = w.shipyard;
  assert.ok(Y, 'the yard');
  const F = w.frigates.find((q) => q.nation === 'spain');
  assert.equal(Y.access(F), 'brow', 'alongside');
  assert.equal(Y.men.length, 10, 'the master, eight shipwrights, her captain');
  // the place's frame: the spots a film wants
  const S = Y.spots;
  const P = FRIGATE.origin;
  assert.ok(Math.abs(S.captain[0] + P[0] - (DOCKS.x0 + Y.Lo.captain.at[0])) < 0.2 && Math.abs(S.captain[2] + P[2] - (DOCKS.z1 + Y.Lo.captain.at[2])) < 0.2, 'the captain\'s spot on the quay, in the world');
  // ground under everyone ashore: the quay's level (the pitman in his pit, the top sawyer on the log)
  const top = (x, z) => {
    const ix = Math.floor(x / w.h), iz = Math.floor(z / w.h);
    for (let iy = w.ny - 1; iy >= 0; iy--) if (w.mat[w.idx(ix, iy, iz)]) return (iy + 1) * w.h;
    return 0;
  };
  for (const m of Y.men) {
    const p = Y.toWorld(m.p);
    const g = top(p[0], p[2]);
    if (m.station?.id === 'sawTop') assert.ok(p[1] > g + 1.5);
    else assert.ok(Math.abs(p[1] - g) < 0.01, `${m.name}: ${p[1].toFixed(2)} on ${g.toFixed(2)}`);
  }
  // the brow: steps of a voxel or two from the quay up onto her rail, then steps down inboard to her gangway's deck
  const Lo = Y.Lo;
  let prev = null;
  for (let t = 0; t <= 1.0001; t += 0.04) {
    const q = Y.toWorld([Lo.brow.foot[0] + (Lo.brow.top[0] - Lo.brow.foot[0]) * t, 0, Lo.brow.foot[2] + (Lo.brow.top[2] - Lo.brow.foot[2]) * t]);
    const y = top(q[0], q[2]) - w.sea.level;
    if (prev != null) assert.ok(y - prev >= 0 && y - prev <= 0.5 + 1e-9, `the brow at ${t.toFixed(2)}: ${prev} -> ${y}`);
    prev = y;
  }
  assert.ok(prev >= 6.75 - 1e-9 && prev <= 7 + 1e-9, `onto her rail (${prev})`);
  for (const z of [-4.45, -4.2, -3.95, -3.7]) {
    const q = F.ship.toWorld([SHIP_SPOTS.entryTop[0], 0, z]);
    const y = top(q[0], q[2]) - w.sea.level;
    assert.ok(prev - y >= 0 && prev - y <= 0.25 + 1e-9, `the steps inboard at ${z}: ${prev} -> ${y}`);
    prev = y;
  }
  assert.equal(prev, 6, 'down onto her gangway');
  // sound: nothing happens
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  assert.equal(Y.jobs.length, 0);
  // holed and torn: taken in hand by itself, and mended (quick, for the test)
  Y.pace = 12;
  const D = damageOf(F);
  D.leaks.push({ q: [4, -0.6, -5.6], A: 0.014 });
  D.hull = 0.8;
  D.lines = 3;
  F.ship.sails.foreTopsail.torn = 0.5;
  let state = '';
  const states = [];
  let n = 0;
  for (; n < 2500; n++) {
    sim.step(sim.dt);
    const J = Y.jobs[0] ?? Y.done[0];
    if (J && J.state !== state) states.push((state = J.state));
    if (state === 'done') break;
  }
  assert.deepEqual(states, ['report', 'talk', 'muster', 'work', 'return', 'done'], `${states} after ${n} steps`);
  const St = damageState(F);
  assert.ok(St.holes === 0 && St.hull === 1 && St.lines === 0 && St.sails.foreTopsail === 0 && St.water < 1, JSON.stringify(St).slice(0, 200));
  assert.ok(Y.men.every(finite));
  assert.ok(Y.cost.avg < 2, `${Y.cost.avg.toFixed(3)} ms a step`);
  assert.ok(w.events.some((e) => e.type === 'shipyard' && /is repaired/.test(e.name)));
});
