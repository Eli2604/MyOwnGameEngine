import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar, boardCar, stepCarList, driverOf } from '../src/sim/cars.js';
import { BIKES, FOOT_V, riderAnim } from '../src/sim/bikeDynamics.js';
import { mayDrive, startVault, stepVault, canVault, rideSpread, canShootRiding } from '../src/ai/riding.js';
import { aimPoint } from '../src/ai/soldier.js';
import { NODES, DISCIPLINES, presetTree } from '../src/ai/skills.js';
import { LABELS, bikeClipPose, barGrips } from '../src/operator/rig.js';
import { animationGroups, clipAllowed } from '../src/editor/animations.js';
import { MODELS } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { createSimulation } from '../src/sim/createSimulation.js';

const DT = 1 / 60;
/** A bike on open flat ground (no world: sim/cars.js carEnv), its rider (skills: his tree; none: all). */
function bike(kind = 'motorcycle', { skills, lap, x = 0, z = 0, yaw = 0, ground } = {}) {
  const c = newCar(lap ? { lap } : {}, { kind, x, z, yaw });
  const m = { name: 'rider', mass: 80, p: [x, 0, z], ...(skills ? { skills } : {}) };
  return { c, m, ctx: ground ? { ground } : {} };
}
const run = (c, ctx, seconds, each) => {
  for (let i = 0; i < seconds / DT; i++) {
    each?.(i * DT);
    stepCarList([c], DT, ctx);
  }
};

test('the lean: steady in a turn its roll is tan φ = v²/(g·R), whatever the speed and the radius', () => {
  for (const [kind, speed, steer] of [['motorcycle', 8, 0.15], ['motorcycle', 12, 0.06], ['bicycle', 5, 0.25]]) {
    const { c, m, ctx } = bike(kind);
    assert.equal(boardCar(c, m, 'drive'), 0);
    c.player = true; // (the controls are the test's)
    c.running = true;
    run(c, ctx, 14, (t) => {
      const e = speed - c.u;
      c.input = { throttle: Math.max(0, Math.min(1, 0.2 + e)), brake: Math.max(0, -e), steer: t > 6 ? steer : 0 };
    });
    assert.ok(!c.bk.fallen, `${kind}: still up`);
    const v = Math.abs(c.u), R = v / Math.abs(c.wz);
    const want = (v * v) / (9.81 * R);
    assert.ok(Math.abs(c.roll) > 0.08, `${kind}: it leans (${c.roll.toFixed(3)})`);
    assert.ok(Math.abs(Math.tan(Math.abs(c.roll)) - want) < 0.03 * want + 0.005, `${kind} at ${v.toFixed(1)} m/s, R ${R.toFixed(1)} m: tan φ ${Math.tan(Math.abs(c.roll)).toFixed(3)} vs v²/gR ${want.toFixed(3)}`);
    // (a left turn: leaning left, roll < 0)
    assert.ok(c.wz > 0 && c.roll < 0, `${kind}: into the turn`);
  }
});

test('the counter-steer: into a left turn the bars go right first, then left', () => {
  const { c, m, ctx } = bike('motorcycle');
  boardCar(c, m, 'drive');
  c.player = true;
  c.running = true;
  const steer = [];
  run(c, ctx, 9, (t) => {
    c.input = { throttle: c.u < 10 ? 0.4 : 0.15, brake: 0, steer: t > 6 ? 0.3 : 0 };
    if (t > 6) steer.push(c.steer);
  });
  const firstRight = steer.findIndex((s) => s < -0.002), firstLeft = steer.findIndex((s) => s > 0.002);
  assert.ok(firstRight >= 0 && firstRight < firstLeft, `right first (${firstRight}), then left (${firstLeft})`);
  assert.ok(c.wz > 0, 'and it turns left');
});

test('stopped it tips over unless held: no stand and no one on it, it falls; the rider\'s foot down, or its stand, holds it', () => {
  // no one holding it
  const a = bike('bicycle');
  a.c.bk.stand = false;
  run(a.c, a.ctx, 4);
  assert.ok(a.c.bk.fallen, 'it falls over');
  assert.ok(Math.abs(a.c.roll) > 1.3, 'onto its side');
  // on its stand
  const b = bike('motorcycle');
  run(b.c, b.ctx, 4);
  assert.ok(!b.c.bk.fallen && Math.abs(b.c.roll + 0.17) < 0.02, `on its side stand (${b.c.roll.toFixed(3)})`);
  // a rider on it, stopped: his foot down
  const r = bike('motorcycle');
  boardCar(r.c, r.m, 'drive');
  run(r.c, r.ctx, 5);
  assert.ok(!r.c.bk.fallen && r.c.bk.foot, 'his foot holds it up');
  assert.equal(riderAnim(r.c, r.c.seats[0], r.m).anim, 'bikeFootDown');
  // rolling slower than a walk and no one on it: it goes over
  const s = bike('motorcycle');
  s.c.bk.stand = false;
  s.c.u = 0.8 * FOOT_V;
  s.c.vx = s.c.u;
  run(s.c, s.ctx, 4);
  assert.ok(s.c.bk.fallen, 'rolling slowly unheld: down');
});

test('riding is a skill: a man without it does not take the bars; with it he rides a lap', () => {
  const lap = [[25, 0, 10], [35, 12, 7], [20, 22, 9], [-5, 18, 8], [-8, 4, 7]];
  // only cycling: no motorcycle
  const no = bike('motorcycle', { skills: ['bicycle'], lap });
  assert.equal(mayDrive(no.m, no.c), false);
  assert.equal(boardCar(no.c, no.m, 'drive'), -1, 'he does not take the bars');
  assert.equal(driverOf(no.c), null);
  // (he may ride pillion)
  assert.equal(boardCar(no.c, no.m, 1), 1);
  // with it
  const yes = bike('motorcycle', { skills: ['bicycle', 'motorcycle'], lap });
  assert.equal(boardCar(yes.c, yes.m, 'drive'), 0);
  let fallen = 0;
  run(yes.c, yes.ctx, 60, () => (fallen += yes.c.bk.fallen ? 1 : 0));
  assert.equal(fallen, 0, 'never down');
  assert.ok((yes.c.laps ?? 0) >= 1, `a lap ridden (${yes.c.laps ?? 0})`);
  // a car: 'car'; a man with no tree (every soldier) drives anything; the player may, unskilled
  const car = newCar({}, {});
  assert.equal(boardCar(car, { skills: ['bicycle'] }, 'drive'), -1);
  assert.equal(boardCar(car, { skills: ['car'] }, 'drive'), 0);
  assert.equal(mayDrive({}, yes.c), true);
  assert.equal(mayDrive({ player: true, skills: [] }, yes.c), true);
  // the vehicles discipline, in the soldier's preset tree
  assert.ok(DISCIPLINES.vehicles && ['bicycle', 'car', 'motorcycle', 'offroad', 'stunt', 'shootWhileRiding'].every((id) => NODES[id]?.d === 'vehicles'));
  assert.ok(presetTree('soldier', 'regular').includes('car') && presetTree('soldier', 'regular').includes('motorcycle'));
});

test('unskilled (you without the skill) it wobbles: a slack, late balance', () => {
  const lean = (skills) => {
    const { c, ctx } = bike('motorcycle');
    const me = { player: true, mass: 80, ...(skills ? { skills } : {}) };
    boardCar(c, me, 'drive');
    c.player = true;
    c.running = true;
    let wob = 0;
    run(c, ctx, 10, (t) => {
      c.input = { throttle: c.u < 9 ? 0.4 : 0.1, brake: 0, steer: 0 };
      if (t > 4 && !c.bk.fallen) wob = Math.max(wob, Math.abs(c.roll));
    });
    return { wob, flag: c.bk.wobble };
  };
  const pro = lean(['bicycle', 'motorcycle']), novice = lean(['bicycle']);
  assert.equal(pro.flag, 0);
  assert.equal(novice.flag, 1);
  assert.ok(novice.wob > pro.wob + 0.01, `the novice wobbles (${novice.wob.toFixed(3)} vs ${pro.wob.toFixed(3)})`);
});

test('the vault onto a bike: only with the stunt skill; running at it, a leg over, on and riding', () => {
  const plain = bike('motorcycle', { skills: ['bicycle', 'motorcycle'] });
  plain.m.p = [-3, 0, -3];
  assert.equal(canVault(plain.m, plain.c), false);
  assert.equal(startVault(plain.m, plain.c), null, 'not without the stunt skill');
  const pro = bike('motorcycle', { skills: ['bicycle', 'motorcycle', 'stunt'] });
  pro.m.p = [-3, 0, -3];
  // (the bike rolling on: pushed off its stand, slowly)
  pro.c.bk.stand = false;
  assert.ok(startVault(pro.m, pro.c), 'with it he goes for it');
  let on = false, t = 0;
  while (!on && t < 3) {
    on = stepVault(pro.m, DT, boardCar);
    stepCarList([pro.c], DT, pro.ctx);
    t += DT;
  }
  assert.ok(on, 'on it');
  assert.equal(driverOf(pro.c), pro.m);
  assert.ok(t >= 1, 'through the vault (its clip)');
  assert.equal(riderAnim(pro.c, pro.c.seats[0], pro.m).anim, 'bikeVault');
  // too far off, or a bike going too fast: no
  const far = bike('motorcycle', { skills: ['bicycle', 'motorcycle', 'stunt'] });
  far.m.p = [-20, 0, 0];
  assert.equal(canVault(far.m, far.c), false);
});

test('firing from the saddle: the spread larger riding than standing, larger the faster, much larger untrained', () => {
  const T = [30, 0, 0];
  const spread = (m) => {
    let s = 0, k = 1;
    const rand = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 600; i++) {
      const p = aimPoint(m, T, rand);
      s += Math.hypot(p[0] - T[0], p[2] - T[2]);
    }
    return s / 600;
  };
  const { c } = bike('motorcycle');
  const stand = { p: [0, 0, 0], skills: null };
  const slow = { p: [0, 0, 0], onBike: { ...c, u: 2 } };
  const fast = { p: [0, 0, 0], onBike: { ...c, u: 14 } };
  const novice = { p: [0, 0, 0], skills: ['firearms', 'bicycle', 'motorcycle'], onBike: { ...c, u: 2 } };
  const s0 = spread(stand), s1 = spread(slow), s2 = spread(fast), s3 = spread(novice);
  assert.ok(s1 > s0 * 1.4, `riding (${s1.toFixed(3)}) wider than standing (${s0.toFixed(3)})`);
  assert.ok(s2 > s1 * 1.5, `faster wider (${s2.toFixed(3)})`);
  assert.ok(s3 > s1 * 2, `untrained wider still (${s3.toFixed(3)})`);
  assert.ok(rideSpread(fast, fast.onBike) > rideSpread(slow, slow.onBike));
  assert.equal(canShootRiding({ skills: ['firearms', 'bicycle', 'motorcycle', 'shootWhileRiding'] }), true);
  assert.equal(canShootRiding({ skills: ['firearms', 'bicycle', 'motorcycle'] }), false);
});

test('a wheelie on the throttle; a jump off a ramp\'s lip, and the landing', () => {
  const { c, m, ctx } = bike('motorcycle');
  boardCar(c, m, 'drive');
  c.player = true;
  c.running = true;
  let wh = 0;
  run(c, ctx, 6, (t) => {
    c.input = { throttle: 0.7, brake: 0, steer: 0, wheelie: t > 2 && t < 4 };
    if (t > 2 && t < 4) wh = Math.max(wh, c.bk.wheelie);
  });
  assert.ok(wh > 0.35, `the front up (${wh.toFixed(2)} rad)`);
  assert.ok(c.bk.wheelie < 0.05 && !c.bk.fallen, 'and down again');
  // a kicker: 1 m up over 3 m at x 40..43, then the flat
  const ramp = (x) => (x > 40 && x < 43 ? (x - 40) / 3 : 0);
  const J = bike('motorcycle', { ground: (x) => ({ y: ramp(x), mu: 0.9, road: true }) });
  boardCar(J.c, J.m, 'drive');
  J.c.player = true;
  J.c.running = true;
  let air = 0, top = 0;
  run(J.c, J.ctx, 9, () => {
    J.c.input = { throttle: J.c.u < 13 ? 0.6 : 0.2, brake: 0, steer: 0 };
    if (J.c.air) air += DT;
    top = Math.max(top, J.c.y);
  });
  assert.ok(air > 0.5, `it flew (${air.toFixed(2)} s)`);
  assert.ok(top > 1.3, `over the lip (${top.toFixed(2)} m)`);
  assert.ok(!J.c.bk.fallen && !J.c.air, 'and landed on its wheels');
  assert.ok(J.c.bk.jumps >= 1);
  // a hop on the flat
  J.c.input = { throttle: 0.2, hop: true };
  stepCarList([J.c], DT, J.ctx);
  assert.ok(J.c.air && J.c.vy > 1, 'Space: a hop');
});

test('a crash throws its rider off (he flies on at its speed: sim/occupants.js), and it lies on its side', () => {
  const { c, m, ctx } = bike('motorcycle');
  boardCar(c, m, 'drive');
  c.player = true;
  c.running = true;
  run(c, ctx, 3, () => (c.input = { throttle: 0.6, steer: 0 }));
  // a lean it cannot hold: thrown to the ground
  c.roll = 1.3;
  stepCarList([c], DT, ctx);
  assert.ok(c.bk.fallen);
  assert.equal(driverOf(c), null);
  assert.ok(m.ejected && Math.hypot(m.ejected.v[0], m.ejected.v[2]) > 3, 'flying on');
  assert.equal(m.anim, 'bikeFall');
});

test('the rider\'s clips: in LABELS, grouped under Vehicles, by skill; their poses', () => {
  const clips = ['bikeMount', 'bikeRide', 'bikeFootDown', 'bikePedal', 'bikeWheelie', 'bikeStand', 'bikeVault', 'bikeFall', 'bikeAim', 'bikeShoot'];
  for (const k of clips) {
    assert.ok(LABELS[k], `${k} labelled`);
    const p = bikeClipPose(k, 0.3, 0.1);
    assert.ok(p && Array.isArray(p.hipsPos) && p.hipsPos.every(Number.isFinite), `${k} posed`);
  }
  const G = animationGroups({ skills: null });
  const veh = G.find((g) => g.group === 'Vehicles').clips.map((c) => c.id);
  for (const k of clips) assert.ok(veh.includes(k), `${k} under Vehicles`);
  // by skill and gear
  assert.equal(clipAllowed('bikeVault', { skills: ['bicycle', 'motorcycle'] }).allowed, false);
  assert.equal(clipAllowed('bikeVault', { skills: ['bicycle', 'motorcycle', 'stunt'] }).allowed, true);
  assert.equal(clipAllowed('bikeAim', { kit: { primary: 'longsword' } }).allowed, false);
  // hands on the grips, which turn with the bars
  const ride = bikeClipPose('bikeRide', 0.5);
  assert.deepEqual(ride.lTW, barGrips(0).l);
  const left = barGrips(0.4);
  assert.ok(left.l[2] < barGrips(0).l[2] && left.r[2] > barGrips(0).r[2], 'turned left: the left grip back, the right forward');
  // one-handed: the left hand on its grip
  const aim = bikeClipPose('bikeAim');
  assert.equal(aim.lW, 1);
  assert.equal(aim.aim, 1);
});

test('the model: a motorcycle and a bicycle of voxels, driven as world.cars on their own dynamics', () => {
  for (const kind of ['motorcycle', 'bicycle']) {
    for (const h of [0.1, 0.25]) {
      const { world } = buildScene({ world: { size: [8, 4, 8], h }, objects: [{ type: 'motorcycle', params: { kind }, x: 4, z: 4 }] });
      let n = 0;
      for (let k = 0; k < world.solidCount; k++) if (world.owner[world.solids[k]] === 0) n++;
      assert.ok(n >= 4, `${kind} at h ${h}: ${n} voxels`);
    }
  }
  assert.ok(MODELS.motorcycle.params.kind.options.includes('bicycle'));
  const sim = createSimulation({ world: { size: [30, 4, 20], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'motorcycle', params: { kind: 'bicycle' }, x: 10, z: 10 }, { type: 'motorcycle', params: {}, x: 20, z: 10 }] });
  for (let t = 0; t < 1; t += sim.dt) sim.step(sim.dt);
  const cars = sim.world.cars;
  assert.equal(cars.length, 2);
  assert.deepEqual(cars.map((c) => c.label), ['bicycle', 'motorcycle']);
  assert.ok(cars.every((c) => c.spec.dyn === 'bike' && !c.bk.fallen && c.body?.hidden), 'standing on their stands, drawn as their meshes');
  assert.equal(cars[0].seats.length, 1);
  assert.equal(cars[1].seats.length, 2, 'a pillion on the motorcycle');
  assert.ok(BIKES.motorcycle.power > BIKES.bicycle.power * 50);
});
