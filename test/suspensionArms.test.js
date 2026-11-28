import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PhysicsWorld, Box, SpringJoint } from '../src/physics/index.js';
import { SuspensionRig, ARM_BREAK } from '../src/physics/suspension.js';
import { suvSpec, makeSuv, stepSuv, armsOf } from '../src/sim/suvDynamics.js';
import { suvImpact, stepSuvParts, crashDamage } from '../src/sim/suvParts.js';
import { setMode, carToWorld } from '../src/sim/carPhysics.js';

test('a spring joint: a weight hangs where its spring holds it, its damper settles it', () => {
  const W = new PhysicsWorld({ fixedDt: 1 / 120, substeps: 2 });
  const m = W.createBody({ shape: new Box(0.1), mass: 10, position: [0, 1, 0], collideWorld: false });
  const k = 2000;
  const sp = W.addJoint(new SpringJoint(null, m, [0, 2, 0], [0, 1, 0], { k, c: 150, rest: 1 }));
  for (let i = 0; i < 600; i++) W.stepFixed();
  // stretched by m g / k under it
  assert.ok(Math.abs(m.pos[1] - (1 - (10 * 9.81) / k)) < 0.004, `at ${m.pos[1].toFixed(3)}`);
  assert.ok(Math.abs(sp.force + 10 * 9.81) < 2, `holding its weight: ${sp.force.toFixed(1)} N`);
  assert.ok(Math.abs(m.vel[1]) < 0.01, 'settled');
});

test('the arms keep the wheel on its travel: the spring\'s force the corner\'s, the camber with travel', () => {
  const S = suvSpec();
  const R = new SuspensionRig(S);
  for (let k = 0; k < 60; k++) R.step(1 / 120, [0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(R.springForce(i) - S.corners[i].W) / S.corners[i].W < 0.01, `corner ${i}: its weight on its spring`);
    assert.ok(Math.abs(R.hub(i)[1] - S.wheelR) < 0.003, 'the hub at its design height');
  }
  const t = [0.06, -0.06, 0.03, -0.09];
  for (let k = 0; k < 90; k++) R.step(1 / 120, t);
  for (let i = 0; i < 4; i++) {
    const q = S.corners[i];
    assert.ok(Math.abs(R.hub(i)[1] - (S.wheelR + t[i])) < 0.004, `corner ${i}: the hub on its travel (${R.hub(i)[1].toFixed(3)})`);
    // (on its arc: in or out a centimetre or two, never off the car)
    assert.ok(Math.abs(Math.abs(R.hub(i)[2]) - Math.abs(q.y)) < 0.025, `corner ${i}: across ${R.hub(i)[2].toFixed(3)}`);
    // the spring's force as the dynamics' rate gives it
    const want = q.W + q.k * t[i];
    assert.ok(Math.abs(R.springForce(i) - want) / q.W < 0.02, `corner ${i}: ${R.springForce(i).toFixed(0)} N vs ${want.toFixed(0)}`);
  }
  // the shorter upper arm: the wheel's top in as it rises, out as it drops
  assert.ok(R.camber(0) < -0.01, `bump: ${(R.camber(0) * 57.3).toFixed(2)}°`);
  assert.ok(R.camber(1) > 0.01, `droop: ${(R.camber(1) * 57.3).toFixed(2)}°`);
  // the arms swung up with the wheel, down with it
  assert.ok(R.armAngle(0) * R.armAngle(1) < 0 || Math.abs(R.armAngle(0)) > 0.05);
  assert.ok(R.off.every((o) => !o));
});

/** An SUV, its engine running, in drive. */
function ready(at = {}) {
  const c = makeSuv(suvSpec(), at);
  c.running = true;
  c.md.we = 750 / 9.549;
  setMode(c, 'D');
  return c;
}

test('over rough ground the wheels articulate on their arms, nothing breaks', () => {
  const rough = { ground: (x, z) => ({ y: 0.07 * Math.sin(x * 2.1) * Math.cos(z * 1.7) + 0.04 * Math.sin(x * 5.3 + z), mu: 1, road: false }) };
  const c = ready({ x: 0, z: 0 });
  const rig = armsOf(c);
  const lo = [9, 9, 9, 9], hi = [-9, -9, -9, -9];
  let worst = 0;
  for (let k = 0; k < 600; k++) {
    c.input = { throttle: 0.35, brake: 0, steer: 0.05 };
    stepSuv(c, 1 / 120, rough);
    if (k < 120) continue;
    for (let i = 0; i < 4; i++) {
      const a = rig.armAngle(i);
      lo[i] = Math.min(lo[i], a);
      hi[i] = Math.max(hi[i], a);
      worst = Math.max(worst, Math.abs(rig.hub(i)[1] - (c.spec.wheelR + c.md.travel[i])));
    }
  }
  assert.ok(Math.hypot(c.x, c.z) > 5, 'it drove');
  for (let i = 0; i < 4; i++) assert.ok(hi[i] - lo[i] > 0.04, `corner ${i}: its arm swung ${(hi[i] - lo[i]).toFixed(3)} rad`);
  assert.ok(worst < 0.02, `the hubs where the dynamics have the wheels (worst ${worst.toFixed(3)} m)`);
  assert.ok(rig.off.every((o) => !o), 'no arm broke over the bumps');
  // its joints far within their strength
  let lam = 0;
  for (const C of rig.corners) for (const j of [C.J.lowerIn, C.J.upperIn, C.J.lowerBall, C.J.upperBall]) lam = Math.max(lam, Math.sqrt(j.active.reduce((s, r) => s + r.lambda * r.lambda, 0)));
  assert.ok(lam < ARM_BREAK / 5, `the joints' load ${lam.toFixed(0)} N s a substep`);
});

test('a hard blow on a wheel breaks its arms off: the wheel a part of its own, the corner down and scraping', () => {
  const w = { time: 0, events: [], carParts: [] };
  const c = ready({ x: 0, z: 0 });
  c.world = w;
  for (let k = 0; k < 120; k++) stepSuv(c, 1 / 120, { ground: () => ({ y: 0, mu: 1, road: true }) });
  const at = carToWorld(c, [1.45, 0.36, -0.95]); // (the front left wheel, from its side)
  // a light knock: the tyre takes it
  const r0 = suvImpact(c, at, 2000, [0, 0, 1]);
  assert.ok(!r0.armsOff && !c.susp.off[0], 'a knock: still on');
  // a hard one: the arms break
  const r1 = suvImpact(c, at, 25000, [0, 0, 1]);
  assert.equal(r1.armsOff, 0, 'the front left arms off');
  assert.ok(c.susp.off[0]);
  stepSuvParts(c, 1 / 120);
  const wheel = w.carParts.find((q) => q.kind === 'wheel');
  assert.ok(wheel && wheel.corner === 0, 'the wheel and its upright a part of their own');
  assert.ok(w.events.some((e) => e.type === 'carPartOff' && e.part === 'wheelFL'));
  // what is left of its arms drawn as they are (one hanging, or gone)
  const P = c.susp.pose(0);
  assert.equal(P.upright, null);
  assert.ok(P.off);
  // rolled along: the body drops onto that corner and the scrape pulls it round and slows it
  c.vx = 8 * Math.cos(c.yaw);
  c.vz = -8 * Math.sin(c.yaw);
  for (let i = 0; i < 4; i++) c.md.w[i] = 8 / c.spec.wheelR;
  const yaw0 = c.yaw;
  for (let k = 0; k < 240; k++) {
    c.input = { throttle: 0, brake: 0, steer: 0 };
    stepSuv(c, 1 / 120, { ground: () => ({ y: 0, mu: 1, road: true }) });
  }
  assert.ok(c.md.zs - c.spec.cgH < -0.05 || c.roll > 0.03 || c.pitch < -0.02, `down at that corner (roll ${c.roll.toFixed(3)}, pitch ${c.pitch.toFixed(3)})`);
  assert.ok(Math.hypot(c.vx, c.vz) < 6.5, `the scrape slows it (${Math.hypot(c.vx, c.vz).toFixed(1)} m/s)`);
  assert.ok(Math.abs(c.yaw - yaw0) > 0.02, 'and pulls it round');
  assert.ok([c.x, c.y, c.z, ...c.md.w].every(Number.isFinite));
});

test('a crash that broke the wheel breaks its arms', () => {
  const c = ready({ x: 0, z: 0 });
  c.world = { time: 0, events: [], carParts: [] };
  stepSuv(c, 1 / 120, { ground: () => ({ y: 0, mu: 1, road: true }) });
  crashDamage(c, { dv: 16, dir: 1, hit: { p: carToWorld(c, [2.4, 0.5, 0.9]) } });
  assert.equal(c.wreck.wheels[1], 2, 'the front right broken');
  assert.ok(c.susp.off[1], 'its arms off');
  stepSuvParts(c, 1 / 120);
  assert.ok(c.world.carParts.some((q) => q.kind === 'wheel' && q.corner === 1));
});
