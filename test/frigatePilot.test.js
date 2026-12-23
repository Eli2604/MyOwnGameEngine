import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { Pilot, headToWind } from '../src/ai/commanders/sailingMaster.js';

test('a circuit of the bay: weighed, cast off the wind by her boats, all plain sail, across the wind and back (wearing), home to the anchorage’s line, rounded up head to wind and anchored', () => {
  const s = new Frigate({ heading: 0 });
  const env = { wind: { speed: 9, dir: 180 }, floor: () => -12, near: false };
  s.letGo('bower.starboard', { scope: 30 });
  for (let k = 0; k < 30 * 60; k++) s.step(1 / 30, env);
  const seen = [];
  const P = new Pilot(s, { route: [[0, -150], [-60, 120]], anchorAt: [0, 0], ride: 5, on: { underWay: () => seen.push('underWay'), anchored: () => seen.push('anchored') } });
  let far = 0, fast = 0;
  for (let k = 0; k < 30 * 1200 && P.phase !== 'anchored'; k++) {
    s.step(1 / 30, env);
    P.step(1 / 30);
    const p = s.state.position;
    far = Math.max(far, Math.hypot(p[0], p[2]));
    fast = Math.max(fast, s.state.knots);
  }
  for (let k = 0; k < 30 * 120; k++) s.step(1 / 30, env);
  const phases = P.log.map((q) => q[1]);
  for (const ph of ['weigh', 'cast', 'sail', 'home', 'roundUp', 'anchored']) assert.ok(phases.includes(ph), `${ph} (${phases.join(' → ')})`);
  assert.deepEqual(seen, ['underWay', 'anchored']);
  assert.ok(far > 200 && fast > 4.5, `out ${far.toFixed(0)} m from her anchorage, up to ${fast.toFixed(1)} kn`);
  const a = s.anchors['bower.starboard'];
  assert.equal(a.state, 'bottom', 'anchored again');
  const off = Math.atan2(Math.sin(s.body.yaw - headToWind(180)), Math.cos(s.body.yaw - headToWind(180)));
  assert.ok(Math.abs(off) < 0.5, `head to wind (${((off * 180) / Math.PI).toFixed(0)}° off it)`);
  const p = s.state.position;
  // (the anchorage's line: downwind of it, as near as she can get without working to windward)
  assert.ok(Math.abs(p[2]) < 180 && p[0] < 20, `anchored at (${p[0].toFixed(0)}, ${p[2].toFixed(0)})`);
});

test('the circuit with her crew: the master’s orders through crew.order (let go, weigh, make sail, brace, furl), the men acting them out; a sail moves only while its gang hauls; anchored again', async () => {
  const { Crew } = await import('../src/ai/crews/crew.js');
  const s = new Frigate({ heading: 0 });
  const crew = new Crew(s, { size: 50, seed: 3 });
  const env = { wind: { speed: 9, dir: 180 }, floor: () => -12, near: false };
  const DT = 1 / 15;
  const seen = [];
  const P = new Pilot(s, { route: [[0, -150], [-60, 120]], anchorAt: [0, 0], ride: 5, crew, letGo: true, scope: 30, on: { underWay: () => seen.push('underWay'), anchored: () => seen.push('anchored') } });
  assert.equal(P.phase, 'letGo');
  const prev = Object.fromEntries(Object.entries(s.sails).map(([id, q]) => [id, q.set]));
  let unhauled = 0, hauled = 0, fast = 0, braceUnhauled = 0;
  const yard = s.yards[Object.keys(s.yards)[0]];
  let b0 = yard.brace;
  for (let k = 0; k < 2400 / DT && P.phase !== 'anchored'; k++) {
    crew.step(DT);
    s.step(DT, env);
    P.step(DT);
    fast = Math.max(fast, s.state.knots);
    for (const [id, q] of Object.entries(s.sails)) {
      if (Math.abs(q.set - prev[id]) > 1e-3) {
        if (crew.tasks.some((T) => T.sailId === id && T.hauling)) hauled++;
        else unhauled++;
      }
      prev[id] = q.set;
    }
    if (Math.abs(yard.brace - b0) > 1e-4 && Math.abs(b0 - yard.braceTarget) > 0.006 && !crew.tasks.some((T) => T.kind === 'brace' && T.state === 'haul')) braceUnhauled++;
    b0 = yard.brace;
  }
  const phases = P.log.map((q) => q[1]);
  for (const ph of ['riding', 'weigh', 'cast', 'sail', 'home', 'roundUp', 'anchoring', 'anchored']) assert.ok(phases.includes(ph), `${ph} (${phases.join(' → ')})`);
  assert.deepEqual(seen, ['underWay', 'anchored']);
  const said = crew.log.map((l) => l.text).join(' | ');
  for (const o of ['letGo bower.starboard', 'weigh bower.starboard', 'setAll', 'furlAll', 'brace']) assert.ok(said.includes(o), `the crew told: ${o}`);
  assert.equal(unhauled, 0, `no sail moved without its gang hauling (${hauled} steps hauled)`);
  assert.ok(hauled > 200, `${hauled} steps hauled`);
  assert.equal(braceUnhauled, 0, 'the yards came round only on the braces (the last few mrad taken up as they belay)');
  assert.ok(fast > 4.5, `up to ${fast.toFixed(1)} kn`);
  for (let k = 0; k < 60 / DT; k++) (crew.step(DT), s.step(DT, env));
  assert.equal(s.anchors['bower.starboard'].state, 'bottom', 'anchored again, by the men at the pawls and the stopper');
});

test('the master’s hands: a sail ordered the other way while it is being worked is countermanded first; an order in hand is not given twice', async () => {
  const { Crew } = await import('../src/ai/crews/crew.js');
  const { crewHands } = await import('../src/ai/commanders/sailingMaster.js');
  const s = new Frigate({ heading: 0 });
  const crew = new Crew(s, { size: 50, seed: 3 });
  const H = crewHands(crew);
  const env = { wind: { speed: 6, dir: 180 }, floor: () => -12, near: false };
  const T = H.set(['spanker', 'mizzenTopsail', 'mainTopsail']);
  assert.equal(T.kind, 'setAll');
  assert.equal(H.set(['spanker']), null, 'already being set');
  for (let k = 0; k < 20 * 15; k++) (crew.step(1 / 15), s.step(1 / 15, env));
  const F = H.furl(['spanker']);
  assert.ok(F && F.kind === 'furl' && F.sailId === 'spanker');
  assert.ok(!crew.tasks.some((q) => q.kind === 'setSail' && q.sailId === 'spanker' && !q.done) && !T.queue.includes('spanker'), 'its setting belayed');
  assert.ok(H.setting(), 'the others still being set');
});

test('a new course given under way (goTo / steerFor: a route’s next waypoint, a point to close on): she bears away for it', () => {
  const s = new Frigate({ heading: 0 });
  const env = { wind: { speed: 9, dir: 90 }, floor: () => -40, near: false };
  const P = new Pilot(s, { route: [[0, -2000]], anchorAt: [0, 0] });
  for (let k = 0; k < 30 * 240; k++) (s.step(1 / 30, env), P.step(1 / 30));
  assert.equal(P.phase, 'sail');
  const p0 = s.state.position.slice();
  // now east, then a bearing north-west-ish (still off the wind)
  P.goTo([[p0[0] + 600, p0[2]]]);
  for (let k = 0; k < 30 * 200; k++) (s.step(1 / 30, env), P.step(1 / 30));
  const p1 = s.state.position;
  assert.ok(p1[0] - p0[0] > 150, `east ${(p1[0] - p0[0]).toFixed(0)} m`);
  P.steerFor(Math.PI);
  for (let k = 0; k < 30 * 300; k++) (s.step(1 / 30, env), P.step(1 / 30));
  assert.ok(s.state.position[0] < p1[0] + 150, `back west (${(s.state.position[0] - p1[0]).toFixed(0)} m)`);
  assert.equal(P.route.length, 1);
});

test('her way off her at a crawl: from 1.2 m/s on a calm sea, sails furled, under 0.3 m/s within 5 minutes (the quadratic drag alone: still ~1 m/s)', async () => {
  const { HULL_DYN } = await import('../src/physics/floating/hullDynamics.js');
  const coast = () => {
    const s = new Frigate({ heading: 0 });
    s.body.vx = 1.2;
    for (let k = 0; k < 30 * 300; k++) s.step(1 / 30, { wind: { speed: 0, dir: 0 }, floor: () => -40, near: false });
    return s.state.surge;
  };
  const now = coast();
  assert.ok(now < 0.3 && now > 0, `${now.toFixed(2)} m/s after 5 min`);
  const c = HULL_DYN.creep;
  HULL_DYN.creep = 0;
  try {
    const was = coast();
    assert.ok(was > 0.8, `without it ${was.toFixed(2)} m/s`);
  } finally {
    HULL_DYN.creep = c;
  }
});

test('wearing in a beam sea (9 m/s, its sea): she pays off by her rudder and headsails alone, no boats towing her round; never hanging 40 s in the wind (her pitching damped on the level, src/physics/floating/hullDynamics.js)', async () => {
  const { waveSpectrum } = await import('../src/sim/buoyancy.js');
  const spec = waveSpectrum({ windSpeed: 9, windDir: 180 });
  let wears = 0, hang = 0, towed = 0, worst = 0;
  for (const seed of [1, 2]) {
    const s = new Frigate({ heading: 0, sails: 'furled' });
    const env = { wind: { speed: 9, dir: 180 }, waves: spec, floor: () => -40, near: false, t: 0 };
    const P = new Pilot(s, { route: [[0, -90], [-40.5, 81], [-80, -90], [-120, 81]], anchorAt: null, phase: 'makeSail' });
    const DT = 1 / 15;
    let t0 = null;
    for (let k = 0; k < 15 * 900; k++) {
      env.t = k * DT + seed * 37;
      s.step(DT, env);
      P.step(DT);
      if (P.wearing) {
        if (s.tow) towed++;
        hang = Math.max(hang, P.wear.t - P.wear.at);
        t0 ??= k * DT;
      } else if (t0 != null) {
        wears++;
        worst = Math.max(worst, k * DT - t0);
        t0 = null;
      }
    }
  }
  assert.ok(wears >= 5, `${wears} wears`);
  assert.equal(towed, 0, 'no boats towing her round');
  assert.ok(hang < 40, `hung ${hang.toFixed(0)} s at most without paying off`);
  assert.ok(worst < 110, `the longest wear ${worst.toFixed(0)} s`);
});
