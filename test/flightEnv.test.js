// FEAT-179 / FEAT-201 (PLAN3 GP, GV): the flyers in the Rig's physics and environment. The dragon, the phoenix and
// the helicopter fly by their own code; their lift comes from their rig files (a `flight` block, a `lift` clip on
// their wings or rotor, played by their beat's phase) and sim/flightEnv.js moves them in their own simulation by
// the gravity, the air, the wind, a push, a tow (rig/flyerEnv.js; rig/rigBench.js stepFlight).
import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { rigOf } from '../src/rig/rigFiles.js';
import { FORCE_KINDS, normalizeTrack } from '../src/sim/rigForces.js';
import { flightSpec, liftShare, flightAir, newFlightState, stepFlightEnv, sampleLift, flightText, bringHome, jumpedHome } from '../src/sim/flightEnv.js';
import { createDragonStage } from '../src/rig/dragonStage.js';
import { createPhoenixStage } from '../src/rig/phoenixStage.js';
import { createHeliStage } from '../src/rig/heliStage.js';
import { dragonFlyer, phoenixFlyer, heliFlyer, chaseFlyer } from '../src/rig/flyerEnv.js';

const CALM = { gravity: 9.81, rho: 1, lift: 1, wind: [0, 0, 0], force: [0, 0, 0], drag: 0.02 };
const DT = 1 / 60;
/** A flyer held in the air at 10 m over flat ground for `secs`: its state, how far it went, its lowest. */
function fly(F, E, secs, o = {}) {
  const S = newFlightState();
  const p = [0, 10, 0];
  let low = Infinity, far = 0;
  for (let i = 0; i < secs / DT; i++) {
    if (o.at === i) for (let k = 0; k < 3; k++) S.v[k] += o.dv[k];
    Object.assign(S, { p, ground: 0, airborne: o.ground ? false : true, phase: (i * DT * 1.2) % 1, beat: 1, power: 1 }, o.S ?? {});
    stepFlightEnv(F, S, E, DT);
    for (let k = 0; k < 3; k++) p[k] += S.dp[k];
    low = Math.min(low, p[1]);
    far = Math.max(far, Math.hypot(p[0], p[2]));
  }
  return { S, p, low, far };
}

test('the rig files say how each flies: a flight block, a lift clip on its wings or its rotor, its mean its weight', () => {
  assert.ok(FORCE_KINDS.includes('lift'));
  assert.equal(normalizeTrack({ contact: 'w', kind: 'lift', dir: [0, 2, 0], keys: [[0, 1]] }).dir[1], 1);
  for (const [name, id, contacts] of [['dragon', undefined, ['wingL', 'wingR']], ['phoenix', undefined, ['wingL', 'wingR']], ['heli', 'heli', ['rotor']]]) {
    const F = flightSpec(rigOf(name, id));
    assert.ok(F, `${name} has its flight`);
    assert.deepEqual(F.tracks.map((t) => t.contact), contacts, `${name}: its lift on ${contacts}`);
    const W = F.mass * 9.81;
    assert.ok(F.mean > 0.9 * W && F.mean < 1.1 * W, `${name}: the beat's mean lift ${F.mean.toFixed(0)} N holds its weight ${W.toFixed(0)} N`);
    assert.ok(F.liftMax > 1 && F.holdsWind > 5 && F.authority > 0);
  }
  // at a scale: the dragon's mass by k³, its area by k²
  const a = flightSpec(rigOf('dragon')), b = flightSpec(rigOf('dragon'), { k: 2 });
  assert.equal(b.mass, a.mass * 8);
  assert.equal(b.area, a.area * 4);
  // its own mass (the helicopter's, by its load)
  assert.equal(flightSpec(rigOf('heli', 'heli'), { mass: 9000 }).mass, 9000);
  assert.equal(flightSpec({}), null);
});

test('the beat: the lift peaks on the downstroke, a quarter on the upstroke; gliding it holds its weight evenly', () => {
  const F = flightSpec(rigOf('dragon'));
  assert.ok(liftShare(F, 0.3) > 1.8, 'the downstroke');
  assert.ok(liftShare(F, 0.75) < 0.4, 'the upstroke');
  assert.equal(liftShare(F, 0.3, 0), 1, 'gliding');
  let m = 0;
  for (let i = 0; i < 100; i++) m += liftShare(F, (i + 0.5) / 100) / 100;
  assert.ok(Math.abs(m - 1) < 0.02, `its mean ${m}`);
  // the samples the View › Forces draws: each wing's lift at its phase, scaled to the weight it holds
  const n = sampleLift(F, 0.3, (F.mass * 9.81) / F.mean);
  assert.equal(n, 2);
  const sum = F.R.samples[0].F + F.R.samples[1].F;
  assert.ok(sum > 1.8 * F.mass * 9.81, `the downstroke's lift ${sum.toFixed(0)} N`);
  assert.ok(F.R.samples[0].pressure > 0 && F.R.samples[0].kind === 'lift');
});

test('in calm air it holds its line (the beat bobs it a little); more gravity than its lift holds and it sinks to the ground', () => {
  const F = flightSpec(rigOf('dragon'));
  const calm = fly(F, CALM, 6);
  assert.equal(calm.S.out.state, 'holds');
  // (the beat's pulse bobs it: a settled offset of its first beats, not a climb; its own flight holds its height)
  assert.ok(Math.abs(calm.p[1] - 10) < 1 && calm.far < 0.05, `held: ${calm.p}`);
  assert.ok(Math.abs(fly(F, CALM, 12).p[1] - calm.p[1]) < 0.15, 'no climb from the beat');
  const heavy = fly(F, { ...CALM, gravity: 20 }, 6);
  // (down on the ground; its downstrokes still lift it off a little: it beats its wings in hops)
  assert.ok(['down', 'sinks'].includes(heavy.S.out.state), heavy.S.out.state);
  assert.ok(heavy.p[1] - F.stand < 0.3 && heavy.low >= F.stand - 1e-9, `down at its standing height: ${heavy.p[1].toFixed(3)}`);
  assert.ok(heavy.S.out.need > heavy.S.out.most);
  // a little more gravity: it holds by working harder (its lift to spare)
  assert.equal(fly(F, { ...CALM, gravity: 12 }, 6).S.out.state, 'holds');
  assert.ok(Math.abs(fly(F, { ...CALM, gravity: 12 }, 6).p[1] - 10) < 1);
  // in the air, its lift's share set down (thin air): it sinks
  assert.ok(fly(F, { ...CALM, lift: 0.6 }, 5).low < 5);
  assert.match(flightText(heavy.S.out), /lift .*\(needs 2\.04 × its weight, gives up to 1\.40 ×/);
});

test('the wind: under what it holds against it keeps its line; over it it is blown off; its gusts buffet it', () => {
  const F = flightSpec(rigOf('phoenix'));
  const breeze = fly(F, { ...CALM, wind: [8, 0, 0] }, 8);
  assert.equal(breeze.S.out.state, 'holds');
  assert.ok(breeze.far < 0.3, `a breeze: ${breeze.far.toFixed(2)} m`);
  const storm = fly(F, { ...CALM, wind: [20, 0, 0] }, 8);
  assert.equal(storm.S.out.state, 'blown');
  // (blown along at what it cannot hold: the wind less what it holds against)
  assert.ok(Math.abs(storm.S.v[0] - (20 - F.holdsWind)) < 1, `drift ${storm.S.v[0].toFixed(2)} m/s`);
  assert.ok(storm.far > 30);
  // no stage edge holds it back any more (FEAT-178: the camera follows it instead)
  const free = fly(F, { ...CALM, wind: [20, 0, 0] }, 8, { S: { home: [0, 0, 0], leash: 12 } });
  assert.ok(free.far > 30 && !('edge' in free.S.out), `blown on: ${free.far.toFixed(2)} m`);
  assert.doesNotMatch(flightText(free.S.out), /edge/);
  // a heavier flyer of the same file holds the same wind (its authority is its file's)
  const H = flightSpec(rigOf('heli', 'heli'));
  assert.equal(fly(H, { ...CALM, wind: [18, 0, 0] }, 6).S.out.state, 'holds');
  assert.equal(fly(H, { ...CALM, wind: [28, 0, 0] }, 6).S.out.state, 'blown');
});

test('a push or a hit moves it and its flight brings it back to rest; in space it keeps going; a tow pulls it', () => {
  const F = flightSpec(rigOf('heli', 'heli'));
  const pushed = fly(F, CALM, 8, { at: 10, dv: [4, 0, 0] });
  assert.ok(pushed.p[0] > 1 && pushed.p[0] < 10, `pushed ${pushed.p[0].toFixed(2)} m`);
  assert.ok(Math.abs(pushed.S.v[0]) < 0.05, 'at rest again');
  const space = fly(F, { ...CALM, gravity: 0, rho: 0, lift: 0, drag: 0 }, 4, { at: 0, dv: [1, 0, 0] });
  assert.equal(space.S.out.state, 'floats');
  assert.ok(Math.abs(space.p[0] - 4) < 0.05 && Math.abs(space.p[1] - 10) < 1e-9, `drifts 1 m/s: ${space.p}`);
  assert.deepEqual(flightAir({ environment: 'space' }), { rho: 0, lift: 0 });
  // (in the air its lift is its flight model's: the environment's buoyancy is not)
  assert.deepEqual(flightAir({ environment: 'air', buoyancy: 0.5 }), { rho: 1, lift: 1 });
  const towed = fly(F, CALM, 8, { S: { anchor: [6, 10, 0] } });
  assert.ok(towed.p[0] > 0.5, `towed ${towed.p[0].toFixed(2)} m`);
});

test('on the ground its feet hold it till what pushes it is more', () => {
  const F = flightSpec(rigOf('dragon'));
  const still = fly(F, { ...CALM, wind: [10, 0, 0] }, 3, { ground: true });
  assert.equal(still.S.out.state, 'stands');
  assert.equal(still.far, 0);
  const shoved = fly(F, { ...CALM, force: [12, 0, 0] }, 2, { ground: true });
  assert.equal(shoved.S.out.state, 'slides');
  assert.ok(shoved.far > 1);
  const kicked = fly(F, CALM, 3, { ground: true, at: 0, dv: [3, 0, 0] });
  assert.ok(kicked.far > 0.3 && kicked.far < 1 && kicked.S.v[0] === 0, `slid ${kicked.far.toFixed(2)} m and stopped`);
});

/** A stage's flyer stepped with the environment, beside the same stage without it. */
function onStage(make, flyerOf, act, E, secs, o = {}) {
  const st = make(), ref = make();
  st.play(act);
  ref.play(act);
  const Y = flyerOf(st), R = flyerOf(ref);
  for (let i = 0; i < 90; i++) st.step(1 / 30), ref.step(1 / 30);
  const S = newFlightState();
  let off = 0, low = Infinity;
  for (let i = 0; i < secs * 30; i++) {
    if (o.at === i) for (let k = 0; k < 3; k++) S.v[k] += o.dv[k];
    st.step(1 / 30);
    ref.step(1 / 30);
    if (Y.off()) continue;
    const p = Y.pos();
    Object.assign(S, { p, ground: Y.ground(p[0], p[2]), airborne: Y.airborne(), phase: Y.phase(), beat: Y.beat(), power: Y.power() });
    stepFlightEnv(Y.spec(), S, E, 1 / 30);
    Y.move(S.dp);
    const q = R.pos();
    off = Math.max(off, Math.hypot(Y.pos()[0] - q[0], Y.pos()[2] - q[2]));
    low = Math.min(low, Y.pos()[1] - S.ground);
  }
  return { S, off, low, Y };
}

test('on the Rig’s stages: the dragon sinks under heavy gravity, the phoenix is blown off by a storm, the helicopter is shoved and comes back', () => {
  const D = onStage(() => createDragonStage(), dragonFlyer, 'fly', { ...CALM, gravity: 20 }, 6);
  assert.ok(D.low < 0.6, `the dragon down to ${D.low.toFixed(2)} m`);
  const Dc = onStage(() => createDragonStage(), dragonFlyer, 'fly', CALM, 6);
  assert.ok(Dc.off < 0.5 && Dc.low > 5, `in calm air the dragon flies its own line (${Dc.off.toFixed(2)} m off)`);
  const P = onStage(() => createPhoenixStage(), phoenixFlyer, 'fly', { ...CALM, wind: [20, 0, 0] }, 5);
  assert.ok(P.off > 5, `the phoenix blown ${P.off.toFixed(1)} m off its line`);
  const Pc = onStage(() => createPhoenixStage(), phoenixFlyer, 'fly', { ...CALM, wind: [6, 0, 0] }, 5);
  assert.ok(Pc.off < 0.5, `a breeze: ${Pc.off.toFixed(2)} m`);
  const H = onStage(() => createHeliStage(), heliFlyer, 'hover', CALM, 8, { at: 15, dv: [4, 0, 0] });
  assert.ok(H.off > 1, `the helicopter shoved ${H.off.toFixed(2)} m`);
  assert.ok(Math.abs(H.S.v[0]) < 0.1, 'and holding again');
  // on its pad, parked: its skids' friction holds it against a breeze
  const Hp = onStage(() => createHeliStage(), heliFlyer, 'parked', { ...CALM, wind: [10, 0, 0] }, 3);
  assert.equal(Hp.S.out.state, 'stands');
  assert.ok(Hp.off < 1e-9);
});

test('in the air a flyer ignores the buoyancy typed in: its lift is its flight model’s (a buoyancy of 0 does not drop it)', () => {
  for (const [name, id] of [['dragon'], ['phoenix'], ['heli', 'heli']]) {
    const F = flightSpec(rigOf(name, id));
    for (const buoyancy of [0, 0.3, 1]) {
      const A = flightAir({ environment: 'air', buoyancy });
      assert.deepEqual(A, { rho: 1, lift: 1 });
      const r = fly(F, { ...CALM, rho: A.rho, lift: A.lift }, 5);
      assert.equal(r.S.out.state, 'holds', `${name} at buoyancy ${buoyancy}`);
      assert.ok(r.low > 8.5, `${name} held up at buoyancy ${buoyancy}: ${r.low.toFixed(2)} m`);
    }
  }
  // on land and the custom place the same; only no air takes its lift away
  assert.deepEqual(flightAir({ environment: 'land', buoyancy: 0 }), { rho: 1, lift: 1 });
  assert.deepEqual(flightAir({ environment: 'custom', buoyancy: 0 }), { rho: 1, lift: 1 });
  assert.deepEqual(flightAir({ environment: 'space', buoyancy: 1 }), { rho: 0, lift: 0 });
});

test('one source of mass: a flyer’s is its rig file’s (the dragon 3000 kg × k³, the helicopter its own load), no table on the stage', () => {
  const st = createDragonStage();
  st.play('fly');
  const k = st.dragon?.k ?? 1;
  const D = dragonFlyer(st).spec();
  assert.equal(rigOf('dragon').flight.mass, 3000);
  assert.ok(Math.abs(D.mass - 3000 * k ** 3) < 1e-6, `the dragon ${D.mass} kg at k ${k}`);
  assert.equal(phoenixFlyer(createPhoenixStage()).spec().mass, rigOf('phoenix').flight.mass);
  const hs = createHeliStage();
  hs.play('hover');
  assert.ok(hs.h?.mass > 0);
  assert.equal(heliFlyer(hs).spec().mass, hs.h.mass, 'the helicopter’s own');
  // (rig/stage.js: the workbench's per-kind table has no flyer in it; its target's mass reads the flyer's spec)
  const src = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  const table = src.match(/const KIND_MASS = \{([^}]*)\}/)[1];
  for (const kind of ['dragon', 'phoenix', 'helicopter']) assert.doesNotMatch(table, new RegExp(`\\b${kind}:`), `no ${kind} in KIND_MASS`);
  assert.match(src, /get mass\(\) \{\s*return this\.flyer\?\.spec\?\.\(\)\?\.mass/);
  assert.doesNotMatch(src, /leash: \d+/, 'no stage edge on the flyers');
});

test('the camera follows a flyer blown off (FEAT-178): it starts when blown or drifting, it stops once it is still again', () => {
  assert.equal(chaseFlyer(false, { state: 'holds' }, [0.1, 0, 0]), false);
  assert.equal(chaseFlyer(false, { state: 'blown' }, [0.1, 0, 0]), true);
  assert.equal(chaseFlyer(false, { state: 'holds' }, [2, 0, 0]), true, 'a push');
  assert.equal(chaseFlyer(true, { state: 'holds' }, [0.5, 0, 0]), true, 'still drifting');
  assert.equal(chaseFlyer(true, { state: 'holds' }, [0.1, 0, 0]), false, 'still again');
  assert.equal(chaseFlyer(false, { state: 'holds' }, [0.5, 0, 0]), false, 'a gust’s sway does not start it');
  // on the phoenix's stage: a storm blows it on past where the old edge (20 m) stopped it, the camera with it; calm, it stops
  const st = createPhoenixStage();
  st.play('fly');
  for (let i = 0; i < 90; i++) st.step(1 / 30);
  const Y = phoenixFlyer(st);
  const S = newFlightState();
  const start = Y.pos().slice();
  let chase = false, chased = 0;
  const run = (E, secs) => {
    for (let i = 0; i < secs * 30; i++) {
      st.step(1 / 30);
      if (Y.off()) continue;
      const p = Y.pos();
      Object.assign(S, { p, ground: Y.ground(p[0], p[2]), airborne: Y.airborne(), phase: Y.phase(), beat: Y.beat(), power: Y.power() });
      stepFlightEnv(Y.spec(), S, E, 1 / 30);
      Y.move(S.dp);
      chase = chaseFlyer(chase, S.out, S.v);
      chased += chase ? 1 : 0;
    }
  };
  run({ ...CALM, wind: [24, 0, 0] }, 8);
  const p = Y.pos();
  assert.ok(p.every(Number.isFinite));
  assert.ok(p[0] - start[0] > 25, `blown ${(p[0] - start[0]).toFixed(1)} m downwind`);
  assert.ok(chase && chased > 100, 'the camera with it');
  run(CALM, 8);
  assert.equal(chase, false, 'calm again: the camera stays where it went');
});

test('reset or revived, a flyer blown away goes home: the drift undone, its speed 0 (WP-B)', () => {
  // a flyer whose own flight holds still, blown off by a storm: its drift undone puts it back where it was
  const F = flightSpec(rigOf('phoenix'));
  const S = newFlightState();
  const p = [0, 10, 0], drift = [0, 0, 0];
  for (let i = 0; i < 8 * 60; i++) {
    Object.assign(S, { p, ground: 0, airborne: true, phase: (i / 60) % 1, beat: 1, power: 1 });
    stepFlightEnv(F, S, { ...CALM, wind: [24, 0, 0] }, 1 / 60);
    for (let k = 0; k < 3; k++) (p[k] += S.dp[k]), (drift[k] += S.dp[k]);
  }
  assert.ok(p[0] > 30, `blown ${p[0].toFixed(1)} m`);
  const was = bringHome(drift, S.v, (dp) => dp.forEach((d, k) => (p[k] += d)));
  assert.ok(was > 30);
  assert.ok(Math.hypot(p[0], p[1] - 10, p[2]) < 1e-9, `home again: ${p}`);
  assert.deepEqual(drift, [0, 0, 0]);
  assert.deepEqual(S.v, [0, 0, 0]);
  assert.equal(bringHome(drift, S.v, () => assert.fail('nothing to undo')), 0);
  // the helicopter (rigBench.reset: its drift undone, then its own reset): at its act's start again
  const st = createHeliStage(), fresh = createHeliStage();
  const Y = heliFlyer(st);
  const H = newFlightState(), hd = [0, 0, 0];
  for (let i = 0; i < 6 * 30; i++) {
    st.step(1 / 30);
    const q = Y.pos();
    Object.assign(H, { p: q, ground: 0, airborne: Y.airborne(), phase: Y.phase(), beat: Y.beat(), power: Y.power() });
    stepFlightEnv(Y.spec(), H, { ...CALM, wind: [34, 0, 0] }, 1 / 30);
    Y.move(H.dp);
    for (let k = 0; k < 3; k++) hd[k] += H.dp[k];
  }
  assert.ok(bringHome(hd, H.v, (dp) => Y.move(dp)) > 5);
  st.revive();
  assert.deepEqual(Y.pos(), heliFlyer(fresh).pos());

  // the phoenix blown off, then revived (its own reset at its perch): the jump is seen, its drift's speed zeroed
  const ps = createPhoenixStage();
  ps.play('fly');
  for (let i = 0; i < 60; i++) ps.step(1 / 30);
  const P = phoenixFlyer(ps);
  const T = newFlightState();
  for (let i = 0; i < 6 * 30; i++) {
    ps.step(1 / 30);
    const q = P.pos();
    Object.assign(T, { p: q, ground: P.ground(), airborne: P.airborne(), phase: P.phase(), beat: P.beat(), power: P.power() });
    assert.equal(jumpedHome(T, q), false, 'no jump while it flies and drifts');
    stepFlightEnv(P.spec(), T, { ...CALM, wind: [24, 0, 0] }, 1 / 30);
    P.move(T.dp);
    T.last = P.pos().slice();
  }
  assert.ok(Math.hypot(...T.v) > 1, 'drifting');
  ps.revive();
  ps.step(1 / 30);
  assert.ok(Math.hypot(P.pos()[0] - ps.center[0], P.pos()[2] - ps.center[2]) < 3, `revived at its perch: ${P.pos().map((v) => v.toFixed(1))}`);
  assert.equal(jumpedHome(T, P.pos()), true);
  assert.deepEqual(T.v, [0, 0, 0]);
});
