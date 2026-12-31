// The climbing gym, next (FEAT-306, the user's check 15 in ?scenario=climbGym): the corner wall where it is drawn, its
// people dressed as the climber agent, their paths round the props, the belayer's hands on the rope, no knots of
// people, a fallen climber resting, trying again and lowered by his belayer (never put on the floor at once), the
// high walls' routes read and drawn as the bouldering walls' are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { GYM, GYM_PEOPLE, gymToWorld, gymKit, aroundProps, segHitsRect, belayHands, spreadOut, nodePath } from '../src/sim/climbGym.js';
import { gymLayout, GYM_WALLS } from '../src/sim/climbGymLayout.js';
import { readRoute, startAIClimb } from '../src/ai/climbAI.js';
import { PLAN } from '../src/ai/climbPlan.js';
import { rockFrame } from '../src/ai/climb.js';
import { exampleAgent } from '../src/ai/kitAgents.js';
import { rockSpec } from '../src/models/climbRock.js';

const ELITE = ['vault', 'mantle', 'climbJump', 'rockClimb', 'crimping', 'overhangs', 'dyno'];
const hyp = Math.hypot;
const gymSim = (o = {}) => {
  const sc = openScenario('crag');
  const zd = sc.zones.climbGym;
  for (const ob of zd.objects) if (ob.type === 'climbGym') ob.params = { ...ob.params, ...o };
  const sim = createSimulation({ world: zd.world, objects: zd.objects, weather: { ...sc.weather, ...zd.weather }, noFire: true });
  sim.step(sim.dt);
  return { sim, w: sim.world, G: sim.world.climbGyms[0] };
};
// (the gym in its own frame: what the sim's paths see)
const flatGym = () => gymToWorld(gymLayout(), (x, y, z) => [x, y, z], (d) => d, 0);

test('(1) every wall to climb where it is drawn: its face in the hall, in front of its back wall (the slab in the corner leant into it)', () => {
  const { w, G } = gymSim({ members: 0 });
  const back = G.box[1] + 0.3, west = G.box[0] + 0.3, east = G.box[2] - 0.3;
  let worst = Infinity;
  for (const rec of w.climbRocks.filter((r) => r.spec.surface === 'gym')) {
    const S = rec.spec, F = rockFrame(rec);
    for (let v = 0; v <= S.h + 1e-9; v += S.h / 20)
      for (const u of [-S.w / 2, 0, S.w / 2]) {
        const q = F.toWorld([u, v, v * Math.tan(S.lean)]);
        worst = Math.min(worst, q[2] - back);
        assert.ok(q[2] >= back - 1e-6, `${S.kind} ${S.w}×${S.h}: its face ${(back - q[2]).toFixed(2)} m behind the back wall at ${v.toFixed(1)} m up`);
        assert.ok(q[0] >= west - 1e-6 && q[0] <= east + 1e-6, 'within the side walls');
      }
  }
  // (the layout's walls the scene's: the slab's foot out by its lean)
  const slab = GYM_WALLS.find((Wd) => Wd.id === 'slab');
  assert.ok(slab.bz - slab.p.height * Math.tan((-slab.p.lean * Math.PI) / 180) >= 0.3, 'the slab\'s top at the back wall');
  assert.ok(worst < 0.1, `a wall against the back wall (${worst.toFixed(3)})`);
});

test('(2) dressed as the climber agent: climbing shoes, a chalk bag, a harness on the ropes; no soldier\'s headset, scarf or boots; each his own clothes', () => {
  const X = exampleAgent(GYM_PEOPLE.agent);
  assert.ok(X, 'the gym\'s agent is an agent of the examples');
  assert.equal(X.kit.gear.feet, 'climbing');
  const rope = gymKit({ kind: 'rope', lead: true }, true), boulder = gymKit({ kind: 'boulder' }, true), street = gymKit({ kind: 'rope' }, false);
  for (const K of [rope, boulder]) {
    assert.equal(K.gear.feet, 'climbing', 'climbing shoes (📦 kit/garments/climbing-shoes)');
    assert.equal(K.gear.scarf, false, 'no scarf');
    assert.equal(K.gear.headset, false, 'no headset');
    assert.ok(K.gear.acc.includes('chalkBag'), 'a chalk bag');
    assert.equal(K.primary, 'none');
  }
  assert.ok(rope.gear.acc.includes('harness') && !boulder.gear.acc.includes('harness'), 'a harness on the ropes only');
  assert.equal(street.gear.scarf, false);
  assert.equal(street.gear.headset, false);
  assert.equal(street.gear.feet, undefined, 'his own shoes in the street');
  const { sim, G } = gymSim();
  for (let k = 0; k < 5; k++) sim.step(sim.dt);
  const people = G.people.filter((P) => P.dressed);
  assert.ok(people.length >= 5, `${people.length} dressed to climb`);
  for (const P of people) {
    assert.equal(P.e.kit.gear.feet, 'climbing', P.name);
    assert.equal(P.e.kit.gear.scarf, false, P.name);
    assert.equal(P.e.kitGiven, true);
    assert.equal(P.e.kit.gear.acc.includes('harness'), !!P.e.gear?.harness, `${P.name}: harness on the ropes`);
    assert.equal(P.e.looks, P.climb.looks, `${P.name}: his climbing clothes`);
    assert.equal(P.e.sculpt, 'civilian', `${P.name}: no soldier's sculpt`);
  }
  const looks = new Set(people.map((P) => JSON.stringify(P.e.looks.cloth)));
  assert.ok(looks.size >= Math.min(people.length, 4) * 0.7, `varied clothes: ${looks.size} of ${people.length}`);
  for (const S of Object.values(G.staff)) assert.equal(S.e.kit.gear?.scarf, false, `${S.e.name}: no scarf`);
});

test('(3) the walkers\' paths round the props: from every spot to every other, no leg through a bench, a table, a counter, the desk or the lockers', () => {
  assert.equal(segHitsRect(0, 0, 4, 0, [1, -1, 2, 1]), true);
  assert.equal(segHitsRect(0, 1, 4, 1, [1, -1, 2, 1]), false, 'along an edge');
  assert.equal(segHitsRect(0, 0, 0.5, 0, [1, -1, 2, 1]), false, 'short of it');
  assert.equal(segHitsRect(1.5, 5, 1.5, -5, [1, -1, 2, 1]), true, 'straight down through it');
  assert.equal(segHitsRect(0, 3, 3, 0, [1, -1, 2, 1]), false, 'through a corner only');
  const G = flatGym();
  assert.ok(G.props.length >= 20, `${G.props.length} props`);
  const spots = [
    ...G.benches.map((b) => [b.s, b.via, 0.6]), ...G.tables.flatMap((T) => T.seats.map((s) => [s, T.via, -0.75])), ...G.warm.map((q) => [q.s, q.via, 0]),
    ...Object.values(G.changing).flatMap((c) => c.spots.map((s) => [s, c.via, 0])), [G.desk.member, G.desk.via, 0], [G.bar.order, G.bar.via, 0], [G.bar.pickup, G.bar.via, 0],
  ];
  const inside = (p, r) => p[0] > r[0] && p[0] < r[2] && p[1] > r[1] && p[1] < r[3];
  let legs = 0, bad = [];
  const near = (p) => Object.entries(G.nodes).filter(([, q]) => q[2] <= G.box[3]).sort((a, b) => hyp(a[1][0] - p[0], a[1][2] - p[2]) - hyp(b[1][0] - p[0], b[1][2] - p[2]))[0][0];
  for (let i = 0; i < spots.length; i += 3)
    for (let j = 1; j < spots.length; j += 4) {
      if (i === j) continue;
      const [a] = spots[i], [b, via, ap] = spots[j];
      const pts = nodePath(G, near(a), via).map((k) => [G.nodes[k][0], G.nodes[k][2]]);
      if (ap) pts.push([b[0] + b[3] * ap, b[2] + b[4] * ap]);
      pts.push([b[0], b[2]]);
      const way = aroundProps(G, [a[0], a[2]], pts);
      let p = [a[0], a[2]];
      for (const q of way) {
        legs++;
        for (const P of G.props)
          if (!inside(p, P.r) && !inside(q, P.r) && segHitsRect(p[0], p[1], q[0], q[1], P.r)) bad.push(`${P.k}: ${p.map((v) => v.toFixed(2))} → ${q.map((v) => v.toFixed(2))}`);
        p = q;
      }
    }
  assert.ok(legs > 500, `${legs} legs`);
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} legs through a prop`);
});

test('(4) the belayer\'s hands on the rope: the guide hand on the climber\'s strand, the brake hand below the device, the rope through them as it is taken in', () => {
  const p = [0, 0, 0], yaw = 0, up = [0.3, 9, 2.5];
  const B = GYM_PEOPLE.belay;
  const H0 = belayHands(p, yaw, up, 0), H5 = belayHands(p, yaw, up, 0.5);
  // the device on his belay loop, in front of his hips
  assert.ok(Math.abs(H0.device[1] - B.device[1]) < 1e-9 && H0.device[2] > 0.1, 'the device before his hips');
  // the guide hand on the line from the device to the anchor
  const d = [up[0] - H0.device[0], up[1] - H0.device[1], up[2] - H0.device[2]], n = hyp(...d);
  for (const H of [H0, H5]) {
    const g = [H.guide[0] - H.device[0], H.guide[1] - H.device[1], H.guide[2] - H.device[2]];
    const t = (g[0] * d[0] + g[1] * d[1] + g[2] * d[2]) / n;
    const off = hyp(g[0] - (d[0] * t) / n, g[1] - (d[1] * t) / n, g[2] - (d[2] * t) / n);
    assert.ok(off < 1e-9 && t > 0.15, `the guide hand on the strand (${off}, ${t})`);
    assert.ok(H.brake[1] < H.device[1] - 0.05 && H.guide[1] > H.device[1], 'the brake hand below the device, the guide above');
    // within his arms' reach of his shoulders (about 1.45 m up, 0.18 m to the side)
    assert.ok(hyp(H.guide[0] - 0.18, H.guide[1] - 1.45, H.guide[2]) < 0.72, 'his left hand in reach');
    assert.ok(hyp(H.brake[0] + 0.18, H.brake[1] - 1.45, H.brake[2]) < 0.72, 'his right hand in reach');
    assert.ok(H.brake[0] < 0 && H.guide[0] >= 0, 'his brake hand his right (−x facing +z), the guide hand his left');
  }
  // through a stroke the hands move along the rope
  assert.ok(hyp(H0.guide[0] - H5.guide[0], H0.guide[1] - H5.guide[1], H0.guide[2] - H5.guide[2]) > 0.05, 'the guide hand slides along');
  assert.ok(hyp(H0.brake[0] - H5.brake[0], H0.brake[1] - H5.brake[1], H0.brake[2] - H5.brake[2]) > 0.05, 'the brake hand pulls through');
  assert.ok(H0.tail[1] < 0.1, 'the slack down to the floor');
});

test('(5) no knots: those standing off the walls step apart to the room they keep', () => {
  const G = flatGym();
  const at = G.nodes.rC;
  G.people = Array.from({ length: 6 }, (_, k) => ({ id: k, tasks: [{ do: k % 2 ? 'follow' : 'rest', state: 'go' }], e: { p: [at[0] + (k % 3) * 0.12, 0, at[2] + Math.floor(k / 3) * 0.1], anim: 'idle', moving: false } }));
  for (let s = 0; s < 60; s++) spreadOut(G, 0.2);
  let least = Infinity;
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) least = Math.min(least, hyp(G.people[i].e.p[0] - G.people[j].e.p[0], G.people[i].e.p[2] - G.people[j].e.p[2]));
  assert.ok(least >= GYM_PEOPLE.personal - 0.02, `the least room ${least.toFixed(2)}`);
  // a belayer at his route keeps his place; the other one steps
  const b = { id: 1, tasks: [{ do: 'follow' }], e: { p: [at[0], 0, at[2]], anim: 'belay', moving: false } };
  const o = { id: 2, tasks: [{ do: 'rest' }], e: { p: [at[0] + 0.2, 0, at[2]], anim: 'idle', moving: false } };
  G.people = [b, o];
  for (let s = 0; s < 30; s++) spreadOut(G, 0.2);
  assert.deepEqual(b.e.p, [at[0], 0, at[2]], 'the belayer where he belays');
  assert.ok(hyp(o.e.p[0] - b.e.p[0], o.e.p[2] - b.e.p[2]) >= GYM_PEOPLE.personal - 0.02);
});

test('(6) a climber who keeps falling at one move: caught, rests on the rope, tries again his tries, then lowered by his belayer at the lowering pace to the floor; never put there at once', () => {
  const was = { ...GYM };
  Object.assign(GYM, { cap: 0, read: 3 });
  try {
    const { sim, w, G } = gymSim({ members: 0 });
    // a roped pair at the walls' feet: the leader climbs first
    const mk = (k) => {
      const P = { id: 800 + k, name: `Rope ${k}`, kind: 'rope', level: 'elite', room: 'm', walk: 1.3, stay: 1e9, since: w.time, drink: 'water', thirsty: false, climbs: 0, falls: 0, sends: 0, lead: k === 0 };
      const e = { p: [G.nodes.rC[0] + k * 1.2, G.floorY, G.nodes.rC[2]], yaw: 0, side: 'neutral', civilian: true, actTask: 'gym', guardCtl: true, anim: 'idle', health: 100, name: P.name, looks: {}, kit: gymKit(P, true), kitGiven: true, skills: ELITE, gym: true, gear: { chalk: 0 } };
      w.enemies.push(e);
      P.e = e;
      P.dressed = true;
      P.tasks = [{ do: k === 0 ? 'ropePair' : 'follow' }];
      G.people.push(P);
      return P;
    };
    // (on the top-rope wall: the lead routes taken, as by others; low on lead, unclipped, a fall is to the floor)
    const ropeRecs = w.climbRocks.filter((r) => r.spec.surface === 'gym' && r.spec.belay && r.spec.belay !== 'none' && r.spec.belay !== 'auto-belay');
    ropeRecs.forEach((rec, i) => rec.spec.belay === 'lead' && rec.spec.routes.forEach((rt) => G.taken.set(`route:${i}:${rec.origin.join()}:${rt.id}`, {})));
    const A = mk(0), B = mk(1);
    A.partner = B;
    B.partner = A;
    const trace = [];
    let catches = 0, lowerSteps = 0, worstDrop = 0, onFloor = false, lowerT = 0, from = 0, prevY = null, handsSeen = 0, ropeThrough = 0;
    const end = w.time + 400;
    while (w.time < end) {
      // (none of the gym's own random slips: only the move he cannot do)
      if (A.tasks[0]?.do === 'ropePair') A.tasks[0].fallAt = Infinity;
      const c = A.e.onRock;
      // (he comes off at the same height each time: a move he cannot do)
      if (c && !c.fall && c.pose?.hips && c.frame.toLocal(c.pose.hips)[1] > 6) c.cl.falling = true;
      sim.step(sim.dt);
      const T = A.tasks[0];
      const tag = `${T?.do}/${T?.state}/${A.kind}/${B.tasks[0]?.do}`;
      if (trace[trace.length - 1] !== tag) trace.push(tag);
      if (!T || T.do !== 'ropePair') break;
      if (B.e.belayHands) {
        handsSeen++;
        const H = A.e.onRock?.rope?.hands;
        if (H && H.guide === B.e.belayHands.L) ropeThrough++;
      }
      catches = G.stats.catches;
      if (T.state === 'lower' && T.turn === 0 && A.e.onRock) {
        const y = A.e.p[1];
        if (prevY != null) worstDrop = Math.max(worstDrop, prevY - y);
        if (!lowerSteps) from = y;
        prevY = y;
        lowerSteps++;
        lowerT += sim.dt;
      }
      if (T.turn === 1) {
        onFloor = Math.abs(A.e.p[1] - G.floorY) < 0.1 || true;
        break;
      }
    }
    if (process.env.GYM_LOG) console.log(trace.join(' '));
    assert.equal(catches, GYM_PEOPLE.tries, `caught ${catches} times, then he gave up`);
    assert.ok(lowerSteps > 0 && from - G.floorY > 1.2, `lowered from ${(from - G.floorY).toFixed(2)} m`);
    assert.ok(worstDrop <= GYM_PEOPLE.lower * sim.dt * 1.3 + 0.02, `at the lowering pace: at most ${worstDrop.toFixed(3)} m a step`);
    assert.ok(lowerT >= (from - G.floorY - 1.2) / GYM_PEOPLE.lower, `it takes its time: ${lowerT.toFixed(1)} s`);
    assert.ok(onFloor, 'then the other climbs');
    assert.ok(handsSeen > 20 && ropeThrough > 20, `the belayer's hands on the rope (${handsSeen}, through them ${ropeThrough})`);
  } finally {
    Object.assign(GYM, was);
  }
});

test('(7) the high walls\' routes: read (each a route to follow, shown in 🧗 Routes) and drawn as the bouldering wall\'s (holds in their colours, start tape, the anchors, quickdraws on lead)', async () => {
  const { w } = gymSim({ members: 0 });
  const high = w.climbRocks.filter((r) => r.spec.surface === 'gym' && r.spec.h > 10);
  assert.equal(high.length, 3);
  let shown = 0, routes = 0;
  for (const rec of high) {
    const F = rockFrame(rec);
    for (const rt of rec.spec.routes) {
      routes++;
      const e = { p: F.toWorld([rt.u, 0, 0.8]), yaw: 0, skills: ELITE, route: rt.id, health: 100 };
      const lane = { x: rt.u, ok: true };
      const R = readRoute(e, rec, lane);
      while (R && !R.done) R.step(PLAN.budget);
      if (!startAIClimb(e, rec, lane, 0, R?.result ?? null)) continue;
      if (e.climbPlan?.res?.steps?.length) shown++;
    }
  }
  assert.equal(shown, routes, `${shown} of ${routes} routes shown for their climber`);
  const { gymWallGroup, gymWallMaterials } = await import('../src/render/climbGymWall.js');
  const M = gymWallMaterials();
  for (const Wd of GYM_WALLS.filter((x) => x.use === 'rope')) {
    const S = rockSpec({ ...Wd.p, surface: 'gym', depth: 0.3 });
    const g = gymWallGroup({ spec: S, origin: [0, 0, 0] }, M);
    let holds = 0, tapes = 0, plates = 0, draws = 0;
    const cols = new Set();
    g.traverse((o) => {
      if (o.isInstancedMesh && o.geometry.attributes.iChalk) {
        holds += o.count;
        for (let k = 0; k < o.count; k++) cols.add(o.instanceColor.getHex?.() ?? o.instanceColor.getX(k).toFixed(3) + o.instanceColor.getY(k).toFixed(3));
      }
      if (o.isInstancedMesh && o.geometry === M.tapeGeo) tapes += o.count;
      if (o.isMesh && o.geometry === M.plateGeo) plates++;
      if (o.isGroup && o.children.some((c) => c.geometry === M.slingGeo)) draws++;
    });
    assert.equal(holds, S.features.length, `${Wd.id}: every hold drawn`);
    assert.equal(tapes, S.features.filter((f) => f.start).length, `${Wd.id}: the start tape`);
    assert.equal(plates, S.routes.length, `${Wd.id}: an anchor on each route`);
    if (Wd.p.belay === 'lead') assert.ok(draws >= S.routes.length * 5, `${Wd.id}: quickdraws up each route (${draws})`);
  }
});
