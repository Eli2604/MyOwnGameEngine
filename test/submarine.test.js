import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Submarine, SUB_SIM } from '../src/vehicles/water/subSim.js';
import { SUB, subLayout, subDeckBoxes, insideHull, inOuterHull } from '../src/vehicles/water/subLayout.js';
import { makeSubModel, subForces } from '../src/physics/floating/subDynamics.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { bodyFloorAt, bodySolidAt, bodyAt } from '../src/sim/walkBodies.js';
import { subBoardingNear } from '../src/vehicles/water/subWorld.js';
import { intercept } from '../src/ai/commanders/subCaptain.js';
import { TORPEDO } from '../src/weapons/torpedo.js';
import { SubHelm } from '../src/player/subHelm.js';

const DEEP = { floor: () => -2000 };
const finite = (S) => {
  const b = S.body;
  return [b.X, b.Y, b.Z, b.yaw, b.roll, b.pitch, b.vx, b.vy, b.vz, b.wr, b.wy, b.wp].every(Number.isFinite) && Object.values(S.tank).every(Number.isFinite);
};
function run(S, secs, env = DEEP, each = null, dt = 0.1) {
  for (let t = 0; t < secs; t += dt) {
    S.step(dt, env);
    each?.(S, t);
    assert.ok(finite(S), `finite at ${t.toFixed(1)} s`);
  }
}

test('her hull: reserve buoyancy ~12 %, stable surfaced (GM) and dived (G under the envelope)', () => {
  const H = makeSubModel();
  const reserve = H.Vmbt / H.Ve;
  assert.ok(reserve > 0.08 && reserve < 0.16, `reserve ${reserve.toFixed(3)}`);
  assert.ok(Math.abs(H.GM - 0.35) < 1e-9);
  assert.ok(H.BGsub > 0.15, `BG dived ${H.BGsub.toFixed(2)}`);
  // surfaced at rest: on her waterline, level
  const S = new Submarine({ level: 0 });
  run(S, 30);
  assert.equal(S.state, 'surfaced');
  assert.ok(Math.abs(S.depth() - SUB.draught) < 0.15, `draught ${S.depth().toFixed(2)}`);
  assert.ok(Math.abs(S.body.pitch) < 0.01 && Math.abs(S.body.roll) < 0.01);
});

test('she dives to a set depth and holds it (planes, the regulating and trim tanks)', () => {
  const S = new Submarine({ level: 0 });
  S.order('speed', 3);
  run(S, 20);
  S.order('dive', 40);
  const at = [];
  run(S, 360, DEEP, (s, t) => {
    if (t > 240) at.push(s.depth());
  });
  assert.equal(S.state, 'submerged');
  assert.ok(S.mbtShare() > 0.99, 'main ballast flooded');
  for (const d of at) assert.ok(Math.abs(d - 40) < 2.5, `held at 40 m: ${d.toFixed(1)}`);
  assert.ok(Math.abs(S.body.pitch) < 0.05, 'level');
  assert.ok(Math.abs(S.netBuoyancy()) < 0.6, `neutral: ${S.netBuoyancy().toFixed(2)} m³`);
  // and at a crawl too (hovering on the regulating tank)
  S.order('speed', 0.5);
  run(S, 200, DEEP, (s, t) => {
    if (t > 120) assert.ok(Math.abs(s.depth() - 40) < 4, `hovering ${s.depth().toFixed(1)}`);
  });
});

test('she surfaces (the tanks blown, the blower at the surface, the bridge hatch opened)', () => {
  const S = new Submarine({ level: 0, depth: 40 });
  S.order('speed', 3);
  run(S, 30);
  S.order('surface');
  let up = null;
  run(S, 240, DEEP, (s, t) => {
    if (up == null && s.state === 'surfaced') up = t;
  });
  assert.ok(up != null && up < 200, `surfaced after ${up?.toFixed(0)} s`);
  assert.ok(Math.abs(S.depth() - SUB.draught) < 0.6, `on her waterline ${S.depth().toFixed(2)}`);
  assert.ok(S.mbtShare() < 0.03);
  assert.ok(S.air < SUB_SIM.airBank, 'air spent blowing');
  assert.ok(S.hatch.bridge > 0.9, 'the bridge hatch open');
});

test('a crash dive gets her down much faster than a normal dive; the hatches shut first; an emergency blow brings her up', () => {
  const time20 = (kind) => {
    const S = new Submarine({ level: 0 });
    S.order('speed', 3);
    run(S, 20);
    S.order(kind, kind === 'crash' ? 45 : 45);
    let t20 = null, shutBeforeFlood = true;
    run(S, 150, DEEP, (s, t) => {
      if (s.valves.vents && Object.values(s.hatch).some((h) => h > 0.05)) shutBeforeFlood = false;
      if (t20 == null && s.depth() > 20) t20 = t;
    });
    return { S, t20, shutBeforeFlood };
  };
  const crash = time20('crash');
  const dive = time20('dive');
  assert.ok(crash.shutBeforeFlood, 'no vent opened with a hatch open');
  assert.ok(crash.t20 != null && crash.t20 < 50, `crash: 20 m in ${crash.t20?.toFixed(0)} s`);
  assert.ok(dive.t20 == null || crash.t20 < dive.t20 * 0.8, `faster than a dive (${dive.t20?.toFixed(0)} s)`);
  assert.ok(crash.S.tank.negative < 0.3, 'the negative tank blown at depth');
  // emergency blow from 45 m
  const S = crash.S;
  S.order('emergencyBlow');
  let up = null;
  run(S, 120, DEEP, (s, t) => {
    if (up == null && s.state === 'surfaced') up = t;
  });
  assert.ok(up != null && up < 70, `up in ${up?.toFixed(0)} s`);
});

test('past her test depth the hull works; at crush depth it gives way and she floods', () => {
  const S = new Submarine({ level: 0, depth: 150 });
  S.order('speed', 3);
  S.order('depth', 400);
  let creaks = 0, crushedAt = null;
  run(S, 900, DEEP, (s) => {
    if (s.fx.length && s.fx[s.fx.length - 1].kind === 'creak') creaks++;
    if (crushedAt == null && s.damage.crushed) crushedAt = s.depth();
  });
  assert.ok(crushedAt != null, 'crushed');
  assert.ok(crushedAt > SUB.testDepth && crushedAt <= SUB.crushDepth + 8, `at ${crushedAt?.toFixed(0)} m`);
  assert.ok(creaks > 0, 'her hull creaked first');
  assert.ok(S.damage.flood > 200, `flooding ${S.damage.flood.toFixed(0)} m³`);
  assert.ok(S.damage.hull === 0);
});

/** A small sea with what a test wants in it (the camera far off). */
function sea(objects, o = {}) {
  const sc = {
    name: 'test sea',
    world: { size: [40, 50, 40], h: 1, ground: 'none' },
    weather: { ambient: 15, humidity: 0.6, windSpeed: o.wind ?? 4, windDir: 0, rain: 0, sunshine: 0.8, clouds: 0.2, time: 12, season: 'summer', day: 200 },
    timeScale: 1,
    view: { camera: [0, 60, 0] },
    objects: [{ type: 'openSea', params: { width: 40, depth: 40, level: 45 }, x: 20, z: 20 }, ...objects],
  };
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  return sim;
}
const stepFor = (sim, secs, each) => {
  for (let k = 0; k < Math.round(secs / sim.dt); k++) {
    sim.step(sim.dt);
    if (each?.(sim)) return true;
  }
  return false;
};

test('a torpedo runs at its depth, leaves its trail, hits the frigate and sinks her; another hits a boat and sinks it', () => {
  const sim = sea([
    { type: 'submarine', params: { nation: 'britain', ai: 'none', depth: 14, crew: 0 }, x: 20, z: 20, y: 45 },
    { type: 'frigate', params: { hull: false, nation: 'spain', sails: 'set', cruise: 90, seed: 1 }, x: 620, z: -260, y: 44.5 },
    { type: 'motorBoat', params: { length: 6, beam: 2.1, depth: 1.0, motorPower: 30, crewMen: 1, moored: false, label: 'target boat' }, x: 260, z: 20, y: 45 },
  ]);
  const w = sim.world;
  const S = w.subs[0].sub;
  const F = w.frigates[0];
  stepFor(sim, 10);
  // at the frigate: the intercept from her plot
  const me = S.toWorld([0, -2, 0]);
  const fp = F.ship.toWorld([0, -1.5, 0]);
  const fv = [F.ship.body.vx, 0, F.ship.body.vz];
  const sol = intercept(me, fp, fv, TORPEDO.speed * 0.93);
  assert.ok(sol, 'a solution');
  assert.ok(S.fire('bow1', { course: sol.yaw, depth: 3.5, at: sol.at }));
  stepFor(sim, 1);
  const T = w.torpedoes[0];
  assert.ok(T && T.state === 'run');
  let deepest = 0;
  const hit = stepFor(sim, 120, () => {
    if (T.state === 'run' && T.run > 150) deepest = Math.max(deepest, Math.abs(T.level - T.p[1] - 3.5));
    return T.state === 'hit';
  });
  assert.ok(hit, `it hit (${T.state}, ran ${T.run.toFixed(0)} m)`);
  assert.equal(T.struck, 'frigate');
  assert.ok(deepest < 1.0, `ran at its depth (±${deepest.toFixed(2)})`);
  assert.ok((w.subTrail?.length ?? 0) > 50, 'its trail of bubbles');
  assert.ok(w.subFx.some((e) => e.kind === 'explosion'), 'the blast drawn');
  assert.ok(w.waveImpacts?.some((e) => e.kind === 'splash' && e.vUp > 30), 'a column of water');
  assert.ok(F.damage.hull < 0.4 && F.damage.leaks.length > 0, 'her side stove in');
  const sunk = stepFor(sim, 150, () => F.damage.sunk);
  assert.ok(sunk, `she founders (${F.damage.water.toFixed(0)} m³ aboard)`);
  // the boat: a shallow runner
  const B = w.floats.find((f) => f.label === 'target boat');
  assert.ok(B, 'the boat');
  const bp = [B.body.X, B.body.Y, B.body.Z];
  const me2 = S.toWorld([0, -2, 0]);
  assert.ok(S.fire('bow2', { course: Math.atan2(-(bp[2] - me2[2]), bp[0] - me2[0]), depth: 1.0 }));
  stepFor(sim, 0.2);
  const T2 = w.torpedoes.find((t) => t !== T);
  assert.ok(stepFor(sim, 40, () => T2.state === 'hit'), `it hit the boat (${T2.state})`);
  assert.equal(T2.struck, 'boat');
  assert.ok(stepFor(sim, 120, () => B.body.sunk || B.body.swamped), 'the boat swamps');
});

test('submarine against submarine: the hunter hears her, fires a homing torpedo, it finds her and holes her; the hunted one hears it and evades', () => {
  const sim = sea([
    { type: 'submarine', params: { nation: 'spain', name: 'hunter', ai: 'hunt', depth: 30, crew: 0 }, x: 20, z: 20, y: 45 },
    { type: 'submarine', params: { nation: 'britain', name: 'hunted', ai: 'none', depth: 40, course: 90, speed: 3, crew: 0 }, x: 700, z: 20, y: 45, rotation: 0 },
  ]);
  const w = sim.world;
  const [A, B] = w.subs;
  let fired = null;
  const done = stepFor(sim, 240, () => {
    fired ??= w.torpedoes?.find((t) => t.from === A.sub) ?? null;
    return B.sub.damage.hits > 0;
  });
  assert.ok(fired, 'the hunter fired');
  assert.ok(fired.set.homing, 'a homing torpedo');
  assert.ok(done, `it found her (${fired.state}, lock ${!!fired.lock})`);
  assert.ok(B.sub.damage.leaks.length > 0 && B.sub.damage.hull < 0.5, 'holed');
  // she goes down: flooding, heavier than she can blow
  stepFor(sim, 120);
  assert.ok(B.sub.damage.flood > 100, `flooding ${B.sub.damage.flood.toFixed(0)}`);
  assert.ok(B.sub.depth() > 45, 'going down');
  // the other way round: one that hears a torpedo coming evades it
  const sim2 = sea([
    { type: 'submarine', params: { nation: 'spain', name: 'shooter', ai: 'none', depth: 30, crew: 0 }, x: 20, z: 20, y: 45 },
    { type: 'submarine', params: { nation: 'britain', name: 'listener', ai: 'hold', depth: 30, crew: 0 }, x: 900, z: 20, y: 45 },
  ]);
  const [X, Y] = sim2.world.subs;
  X.sub.fire('bow1', { course: 0, depth: 30 });
  stepFor(sim2, 50);
  assert.ok(Y.ai.evadeUntil > 0, 'she heard it and turned away');
  assert.ok(Math.abs(Y.sub.u) > 1 || Y.sub.auto.speed > 3, 'ahead full');
});

test('her decks are walkable surfaced and dived: floors, ladders, bulkhead doors; dry inside however deep', () => {
  const sim = sea([{ type: 'submarine', params: { nation: 'britain', ai: 'none', depth: 0, crew: 10 }, x: 20, z: 20, y: 45 }], { wind: 0 });
  const w = sim.world;
  const S = w.subs[0];
  const sub = S.sub;
  const L = sub.L;
  const check = (label) => {
    const at = (q) => sub.toWorld(q);
    // the floors where she has them (her frame → the world, as she lies)
    for (const [name, q] of [['control room', L.stations.helm.at], ['forward torpedo room', [23.5, SUB.main, 0]], ['engine room', [-15, SUB.main, 0]], ['lower deck', [0, SUB.lower, 0]], ['conning tower', [0.55, SUB.tower, -0.4]], ['bridge', [1.0, SUB.bridge, 0]], ['casing', [-14, SUB.deck, 0]]]) {
      const p = at([q[0], q[1] + 0.05, q[2]]);
      const f = bodyFloorAt(w, p[0], p[2], p[1] + 0.3);
      assert.ok(Math.abs(f - at(q)[1]) < 0.12, `${label}: the ${name}'s floor (${f.toFixed(2)} vs ${at(q)[1].toFixed(2)})`);
      assert.ok(bodyAt(w, p[0], p[1], p[2])?.sub === sub, `${label}: on her (${name})`);
    }
    // a bulkhead stops you; its door does not
    const wall = at([12.2, SUB.main + 1.2, 1.5]);
    const door = at([12.2, SUB.main + 1.2, 0]);
    assert.ok(bodySolidAt(w, ...wall), `${label}: the bulkhead`);
    assert.ok(!bodySolidAt(w, ...door), `${label}: its door`);
    // every ladder climbed in 5 cm steps: never a rise over 0.42 m (the walk's step), up to its top
    for (const Ld of L.ladders) {
      let y = at(Ld.foot)[1];
      const n = 80;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const q = [Ld.foot[0] + (Ld.top[0] - Ld.foot[0]) * t, 0, Ld.foot[2]];
        const qq = at([q[0], Ld.foot[1] + (Ld.top[1] - Ld.foot[1]) * t, q[2]]);
        const f = bodyFloorAt(w, qq[0], qq[2], y + 0.45);
        assert.ok(f - y <= 0.43, `${label}: ladder ${Ld.id} step ${(f - y).toFixed(2)} at ${t.toFixed(2)}`);
        y = Math.max(y, f);
      }
      assert.ok(Math.abs(y - at(Ld.top)[1]) < 0.35, `${label}: ladder ${Ld.id} to its top (${y.toFixed(2)} vs ${at(Ld.top)[1].toFixed(2)})`);
    }
    // dry inside: the control room, the conning tower; not outside her
    assert.ok(w.dryAt(...at([3, SUB.main + 1.5, 0])), `${label}: dry in the control room`);
    assert.ok(w.dryAt(...at([-0.3, SUB.tower + 1.5, 0])), `${label}: dry in the conning tower`);
    assert.ok(!w.dryAt(...at([3, SUB.main + 1.5, 5])), `${label}: the sea outside her`);
  };
  check('surfaced');
  sub.order('speed', 3);
  sub.order('dive', 35);
  stepFor(sim, 200, () => sub.depth() > 33 && Math.abs(sub.body.vy) < 0.2);
  assert.ok(sub.depth() > 30, `dived (${sub.depth().toFixed(1)})`);
  check('dived');
  // the decks went with her: the control room 30 m down
  const cr = sub.toWorld(L.stations.helm.at);
  assert.ok(cr[1] < sub.level - 25);
  // her crew below, the hatches shut
  assert.ok(Object.values(sub.hatch).every((h) => h < 0.05));
  assert.ok(S.crew.men.every((m) => m.where === 'below'));
});

test('boarding: up her side from the water or a boat surfaced (not dived); the helm taken and handed back', () => {
  const sim = sea([{ type: 'submarine', params: { nation: 'britain', ai: 'hold', depth: 0, crew: 20 }, x: 20, z: 20, y: 45 }], { wind: 0 });
  const w = sim.world;
  const S = w.subs[0];
  const sub = S.sub;
  stepFor(sim, 20);
  // in the water beside her, abreast of the engine room
  const p = sub.toWorld([-15, 0.2, 4.2]);
  const B = subBoardingNear(w, p, 3.2);
  assert.ok(B, 'within reach of her casing');
  const f = bodyFloorAt(w, B.at[0], B.at[2], B.at[1] + 0.3);
  assert.ok(Math.abs(f - sub.toWorld([0, SUB.deck, 0])[1]) < 0.2, 'onto her casing deck');
  // the walk's E: aboard, then down to the control room and the helm
  const pos = { x: p[0], y: p[1], z: p[2], set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  const said = [];
  const walk = { pos, say: (t) => said.push(t), view: null, el: null, flight: null };
  const r = SubHelm.interact(walk, sim);
  assert.match(String(r), /Aboard/);
  assert.ok(bodyAt(w, pos.x, pos.y, pos.z)?.sub === sub, 'standing on her');
  // her hatch opens for a man at it
  const H = sub.L.hatches.find((h) => h.id === 'fore');
  const hp = sub.toWorld(H.at);
  pos.set(hp[0], hp[1], hp[2] + 0.9);
  stepFor(sim, 5, () => void SubHelm.hint(walk, w));
  assert.ok(sub.hatch.fore > 0.6, 'the fore hatch open for you');
  // at the helm: E takes her
  const h = sub.toWorld(sub.L.helm.at);
  pos.set(h[0], h[1] + 0.02, h[2]);
  walk.endFlight = () => (walk.flight = null);
  assert.equal(SubHelm.interact(walk, sim), true);
  assert.ok(walk.flight instanceof SubHelm);
  assert.equal(S.ai.mode, 'player');
  walk.flight.update(0.5, new Set(['KeyW', 'KeyA']));
  assert.ok(sub.set.throttle > 0.2 && sub.manual.throttle, 'the telegraph ahead');
  assert.ok(sub.set.rudder > 0.3, 'the rudder over');
  walk.flight.tryExit();
  assert.equal(S.ai.mode, 'hold', 'handed back');
  // dived: no way aboard
  sub.order('dive', 30);
  stepFor(sim, 120);
  assert.equal(subBoardingNear(w, sub.toWorld([-15, 0.2, 4.2]), 3.2), null);
});

test('the submarine scenario builds; her captain sinks the frigate; no NaN; within a cost bound', () => {
  const sc = cloneScene(SCENARIOS.submarine);
  const sim = createSimulation(sc);
  const w = sim.world;
  w.eye = [-5000, 0, -5000];
  assert.equal(w.subs?.length ?? 0, 0);
  sim.step(sim.dt);
  assert.equal(w.subs.length, 2);
  // (the cost: her step alone, surfaced in a sea and deep)
  const ours = w.subs[0].sub;
  const t0 = performance.now();
  let n = 0;
  stepFor(sim, 100, () => {
    n++;
    for (const S of w.subs) assert.ok(finite(S.sub), 'finite');
    for (const T of w.torpedoes ?? []) assert.ok(T.p.every(Number.isFinite), 'torpedo finite');
    return w.frigates[0].damage?.hits > 0 && w.frigates[0].torpedoed;
  });
  const per = (performance.now() - t0) / n;
  assert.ok(w.frigates[0].torpedoed, 'the frigate torpedoed');
  assert.ok(per < 120, `a step of the scene ${per.toFixed(1)} ms`);
  // her own step: surfaced in a sea, and deep (one force for her envelope: no cells)
  const H = ours.H;
  const deep = new Submarine({ level: 0, depth: 100 });
  const r = subForces(H, deep.body, { level: 0, waves: w.waveSpec, t: 0 });
  assert.ok(r.under, 'deep: the whole envelope at once');
  const time = (S, k) => {
    const a = performance.now();
    for (let i = 0; i < k; i++) S.step(0.2, { waves: w.waveSpec, t: i * 0.2, floor: () => -2000 });
    return (performance.now() - a) / k;
  };
  const surf = new Submarine({ level: 0 });
  const tS = time(surf, 50), tD = time(deep, 50);
  assert.ok(tS < 8, `surfaced ${tS.toFixed(2)} ms a step`);
  assert.ok(tD < 1.5, `deep ${tD.toFixed(2)} ms a step`);
});

test('her layout: the dry spaces are inside the outer hull; the walk boxes ~1 000', () => {
  const L = subLayout();
  const B = subDeckBoxes(L);
  assert.ok(B.length > 600 && B.length < 1400, `${B.length} boxes`);
  for (let x = -28; x <= 28; x += 0.5) for (let y = -5; y <= 4.5; y += 0.25) for (const z of [0, 1, 2, 2.8]) if (insideHull([x, y, z])) assert.ok(inOuterHull([x, y, z]), `dry space outside her hull at ${x}, ${y}, ${z}`);
  assert.ok(insideHull([0, SUB.main + 1, 0]));
  assert.ok(!insideHull([0, SUB.main + 1, 3.2]));
});
