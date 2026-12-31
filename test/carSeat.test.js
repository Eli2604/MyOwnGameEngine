import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { newCar, SEAT_DROP, placeAboard } from '../src/sim/cars.js';
import { DASH } from '../src/sim/carPhysics.js';
import { stepOccupants, boardSequence } from '../src/sim/occupants.js';
import { wheelPhase } from '../src/sim/carPhysics.js';
import { BODY } from '../src/rig/suvMesh.js';
import { steeringWheelFrame } from '../src/render/cars.js';
import { carSeated, carRest, carEntryIK, EnemyRenderer } from '../src/render/enemies.js';
import { CROWD_FIG } from '../src/render/crowdFigures.js';

/**
 * The people in a car's seats inside its cabin (the report: the driver's head out through the SUV's
 * roof, getting in and all the way round the track): the figure posed in each seat as it is drawn
 * (render/cars.js pose, render/enemies.js: his root at the seat less SEAT_DROP, turned with the car),
 * its crown, shoulders and knees inside the cabin with room to spare; getting in, round the car (not
 * through it), ducking under the door frame; the driver's hands on the wheel's rim.
 */

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/overhang.test.js). */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  f.play('idle');
  return f;
}
const F = figure();
const v = new THREE.Vector3();
/** The top of his head (the head bone is at the skull's base; a helmet on it): car frame (the car at the origin, yaw 0). */
const CROWN = 0.26;
const at = (bone, off = [0, 0, 0]) => F.bones[bone].localToWorld(v.set(...off)).toArray();
function draw(p, yaw, anim, phase, ik = null) {
  F.group.position.set(...p);
  F.group.rotation.set(0, yaw, 0);
  if (F.shown !== anim) F.play(anim, { fade: 0 });
  F.setPhase(phase);
  // (getting in step by step: his hands, feet and hips on the car's points, as render/enemies.js puts them: FEAT-328)
  F.setIKPose(ik);
  F.update(1 / 30);
  F.group.updateMatrixWorld(true);
}

/**
 * Each car's cabin (its own frame): the roof's underside over x, the inner half-width at x and height
 * y (doors, glass), the cabin's length.
 */
const CABINS = {
  suv: {
    car: () => newCar({}, { suv: true }),
    roof: (x) => BODY.roof(x) - 0.04,
    half: (x, y) => {
      const belt = BODY.top(x);
      if (y <= belt) return BODY.half(x) - 0.07;
      const k = Math.min(1, (y - belt) / Math.max(0.1, BODY.roof(x) - belt));
      return BODY.gBelt(x) + (BODY.gRoof(x) - BODY.gBelt(x)) * k - 0.04;
    },
    x: [BODY.g1 + 0.1, 2.0],
    floor: 0.36, // (the body's underside along the sills)
  },
  car: {
    car: () => newCar({}),
    // (models/car.js: the roof at H, a voxel thick; the glass inset 6 cm from the body's sides)
    roof: () => 1.45 - 0.05,
    half: () => 1.8 / 2 - 0.06 - 0.05,
    x: [-0.3 * 4.2 + 0.05, 0.2 * 4.2 - 0.05],
    floor: 0.28,
    // (its dashboard a shelf from the firewall back DASH.depth, its underside DASH.under up: models/car.js)
    dash: { x0: 0.2 * 4.2 - DASH.depth, under: DASH.under, firewall: 0.2 * 4.2 },
  },
};
const CLEAR = 0.03; // m: his crown, shoulders, knees this far inside at least

test('seated, in every seat of the car and the SUV (carSit; the driver carDrive, the wheel turned either way): his crown, shoulders and knees inside the cabin with room to spare', () => {
  for (const [kind, C] of Object.entries(CABINS)) {
    const c = C.car();
    for (const s of c.seats) {
      const clips = s.drive ? [['carDrive', 0.1], ['carDrive', 0.5], ['carDrive', 0.9]] : [['carSit', 0], ['carSit', 0.25], ['carSit', 0.5], ['carSit', 0.75]];
      for (const [anim, ph] of clips) {
        draw([s.at[0], s.at[1] - SEAT_DROP, s.at[2]], Math.PI / 2, anim, ph);
        const pts = { crown: at('head', [0, CROWN, 0]), shoulderL: at('upperArmL'), shoulderR: at('upperArmR'), kneeL: at('shinL'), kneeR: at('shinR') };
        for (const [n, q] of Object.entries(pts)) {
          const where = `${kind} ${s.label} ${anim}@${ph} ${n} at ${q.map((x) => x.toFixed(2))}`;
          assert.ok(q[1] <= C.roof(q[0]) - CLEAR, `${where}: under the roof (${C.roof(q[0]).toFixed(2)})`);
          assert.ok(Math.abs(q[2]) <= C.half(q[0], q[1]) - CLEAR, `${where}: inside the doors (${C.half(q[0], q[1]).toFixed(2)})`);
          assert.ok(q[0] >= C.x[0] && q[0] <= C.x[1], `${where}: inside the cabin's length`);
        }
        // the feet in the footwell: his ankles on the floor (no lower than 3 cm under it), forward of the seat
        for (const b of ['footL', 'footR']) {
          const q = at(b);
          assert.ok(q[1] > C.floor - 0.03 && q[1] < C.floor + 0.25 && q[0] > s.at[0] + 0.2, `${kind} ${s.label} ${b} in the footwell: ${q.map((x) => x.toFixed(2))}`);
        }
        // in the plain car: his knees under the dashboard and his feet (the toes too) short of the firewall
        if (C.dash) {
          for (const [n, q] of [['kneeL', at('shinL')], ['kneeR', at('shinR')], ['ankleL', at('footL')], ['toeL', at('footL', [0, 0, 0.15])], ['toeR', at('footR', [0, 0, 0.15])]]) {
            const where = `${kind} ${s.label} ${anim}@${ph} ${n} at ${q.map((x) => x.toFixed(2))}`;
            assert.ok(!(q[0] > C.dash.x0 - 0.06 && q[1] > C.dash.under - 0.06), `${where}: not in the dashboard`);
            assert.ok(q[0] < C.dash.firewall - 0.03, `${where}: short of the firewall`);
          }
        }
      }
    }
  }
});

test('driving: both hands on the steering wheel where it is drawn, straight ahead and turned', () => {
  for (const [kind, C] of Object.entries(CABINS)) {
    const c = C.car();
    const s = c.seats.find((q) => q.drive);
    const W = steeringWheelFrame(s);
    for (const angle of [0, 1, -1, 2.5]) {
      draw([s.at[0], s.at[1] - SEAT_DROP, s.at[2]], Math.PI / 2, 'carDrive', wheelPhase(angle));
      for (const b of ['handL', 'handR']) {
        const q = at(b);
        // (on the rim: its plane, at its radius from the centre)
        const d = [q[0] - W.c[0], q[1] - W.c[1], q[2] - W.c[2]];
        const along = d[0] * W.z[0] + d[1] * W.z[1] + d[2] * W.z[2];
        const r = Math.hypot(d[0] - along * W.z[0], d[1] - along * W.z[1], d[2] - along * W.z[2]);
        assert.ok(Math.abs(along) < 0.06 && Math.abs(r - 0.185) < 0.07, `${kind} wheel ${angle}: ${b} on the rim (off its plane ${along.toFixed(3)}, radius ${r.toFixed(3)})`);
      }
      // his knees clear of the rim's bottom (under it or behind it)
      const bottom = [W.c[0] - 0.185 * W.y[0], W.c[1] - 0.185 * W.y[1], W.c[2] - 0.185 * W.y[2]];
      for (const b of ['shinL', 'shinR']) {
        const q = at(b);
        assert.ok(Math.hypot(q[0] - bottom[0], q[1] - bottom[1]) > 0.08 || q[1] < bottom[1] - 0.06, `${kind}: his ${b === 'shinL' ? 'left' : 'right'} knee clear of the wheel (${q.map((x) => x.toFixed(2))}, its bottom ${bottom.map((x) => x.toFixed(2))})`);
      }
    }
  }
});

test('getting in, to every seat of the car and the SUV, from either side: round the car (not through it), ducking under the door frame, his head never through the roof', () => {
  for (const [kind, C] of Object.entries(CABINS)) {
    for (let k = 0; k < 4; k++)
      for (const from of [[0.5, -5], [-0.5, 5], [6, 0.3]]) {
        const c = C.car();
        c.y = 0;
        const m = { p: [from[0], 0, from[1]], yaw: 0, player: true };
        const sim = { world: { time: 0, events: [], enemies: [m], cars: [c] } };
        assert.ok(boardSequence(c, m, k), 'he goes');
        const hl = c.spec.L / 2, hw = c.spec.W / 2;
        let worst = Infinity, phases = new Set(), n = 0;
        while ((m.boarding || !phases.size) && n++ < 900) {
          stepOccupants(sim, 1 / 30);
          sim.world.time += 1 / 30;
          const ph = m.boarding?.phase ?? 'in';
          phases.add(ph);
          if (ph === 'walk') assert.ok(!(Math.abs(m.p[0]) < hl + 0.2 && Math.abs(m.p[2]) < hw + 0.2), `${kind} seat ${k} from ${from}: walking round it, not through it (${m.p.map((x) => x.toFixed(2))})`);
          draw(m.p, m.yaw, m.anim ?? 'walk', m.anim === 'walk' ? null : m.animPhase ?? null, carEntryIK(m));
          const q = at('head', [0, CROWN, 0]);
          // (over the cabin: inside its doors' line)
          if (Math.abs(q[2]) < hw && q[0] > C.x[0] - 0.2 && q[0] < C.x[1] + 0.2) worst = Math.min(worst, C.roof(q[0]) - q[1]);
        }
        assert.ok(phases.has('close') && c.seats[k].who === m, `${kind} seat ${k} from ${from}: in his seat (${[...phases]})`);
        assert.ok(Number.isFinite(worst), `${kind} seat ${k} from ${from}: his head came in over the cabin`);
        assert.ok(worst >= 0.02, `${kind} seat ${k} from ${from}: his head under the roof all the way in (${worst.toFixed(3)} m)`);
      }
  }
});

test('render/enemies.js draws a man in a car seat with its car clip (not his AI state\'s: standing up in it)', () => {
  const c = newCar({}, { suv: true });
  assert.ok(carSeated({ inCar: c, anim: 'carDrive' }));
  assert.ok(carSeated({ inCar: c, anim: 'carSit' }));
  assert.ok(!carSeated({ inCar: c, anim: 'carDrive', dead: true }));
  assert.ok(!carSeated({ inCar: null, anim: 'carSit' }));
  assert.ok(!carSeated({ inCar: c, anim: 'carEnter', boarding: {} }));
});

/**
 * The stand-ins (what is drawn until the sculpted figures have loaded, a minute in a slow browser,
 * and for those still waiting for theirs after: render/enemies.js): the plain figure and the
 * crowd's instanced one. The report was the soldier's head out through the roof: these stood up in
 * the seat (render/enemies.js restPose left a man in a car out). Their crown: the plain figure's
 * helmet top over its head group; the crowd figure's head cover's top, CROWD_TOP up its frame.
 */
const PLAIN_CROWN = 0.15 + 0.128;
const CROWD_TOP = 1.665 + 0.115 * 1.05;
function standIns() {
  const R = new EnemyRenderer(new THREE.Scene(), null);
  const crowns = (m) => {
    R.update({ enemies: [m], time: 0 }, 0);
    const P = R.figures[0];
    P.g.updateMatrixWorld(true);
    const plain = P.head.localToWorld(new THREE.Vector3(0, PLAIN_CROWN, 0)).toArray();
    R.standIns([m], 0);
    const M = new THREE.Matrix4();
    R.crowd.mesh.getMatrixAt(0, M);
    const crowd = new THREE.Vector3(0, CROWD_TOP, 0).applyMatrix4(M).toArray();
    const hips = new THREE.Vector3(0, CROWD_FIG.hip, 0).applyMatrix4(M).toArray();
    return { plain, crowd, hips, plainHips: P.hips.getWorldPosition(new THREE.Vector3()).toArray() };
  };
  return crowns;
}

test('the stand-ins seated in every seat of the car and the SUV (before the sculpted figures load): crown under the roof, inside the doors, hips on the cushion', () => {
  const crowns = standIns();
  for (const [kind, C] of Object.entries(CABINS)) {
    const c = C.car();
    c.x = c.z = c.y = 0;
    c.yaw = 0;
    for (const s of c.seats) {
      const m = { p: [s.at[0], s.at[1] - SEAT_DROP, s.at[2]], yaw: Math.PI / 2, inCar: c, anim: s.drive ? 'carDrive' : 'carSit', name: 'driver' };
      s.who = m;
      assert.ok(carRest(m), 'drawn seated');
      const q = crowns(m);
      for (const n of ['plain', 'crowd']) {
        const p = q[n];
        const where = `${kind} ${s.label} ${n} crown at ${p.map((x) => x.toFixed(2))}`;
        assert.ok(p[1] <= C.roof(p[0]) - CLEAR, `${where}: under the roof (${C.roof(p[0]).toFixed(2)})`);
        assert.ok(Math.abs(p[2]) <= C.half(p[0], p[1]) - CLEAR, `${where}: inside the doors`);
        assert.ok(p[0] >= C.x[0] && p[0] <= C.x[1], `${where}: inside the cabin's length`);
      }
      for (const n of ['hips', 'plainHips']) assert.ok(Math.abs(q[n][1] - s.at[1]) < 0.12, `${kind} ${s.label} ${n} on the cushion (${q[n][1].toFixed(2)}, its top ${s.at[1]})`);
      s.who = null;
    }
  }
});

test('getting in with the stand-ins, every phase, every seat of the car and the SUV: standing at the door, down into the seat at the door, never with the head through the roof', () => {
  const crowns = standIns();
  for (const [kind, C] of Object.entries(CABINS)) {
    for (let k = 0; k < 4; k++) {
      const c = C.car();
      c.y = 0;
      const m = { p: [0.5, 0, -5], yaw: 0, name: 'driver' };
      const sim = { world: { time: 0, events: [], enemies: [m], cars: [c] } };
      boardSequence(c, m, k);
      const hw = c.spec.W / 2;
      let worst = Infinity, phases = new Set(), n = 0, sat = 0;
      while ((m.boarding || !phases.size) && n++ < 900) {
        stepOccupants(sim, 1 / 30);
        sim.world.time += 1 / 30;
        phases.add(m.boarding?.phase ?? 'in');
        if (m.boarding?.phase === 'walk' || m.boarding?.phase === 'reach') assert.equal(carRest(m), null, 'walking up: standing');
        if (carRest(m)?.k === 1) sat++;
        const q = crowns(m);
        for (const p of [q.plain, q.crowd]) if (Math.abs(p[2]) < hw && p[0] > C.x[0] - 0.2 && p[0] < C.x[1] + 0.2) worst = Math.min(worst, C.roof(p[0]) - p[1]);
      }
      // and on, seated as he drives off (placeAboard every step)
      for (let j = 0; j < 10; j++) {
        placeAboard(c);
        const q = crowns(m);
        for (const p of [q.plain, q.crowd]) worst = Math.min(worst, C.roof(p[0]) - p[1]);
      }
      assert.ok(phases.has('sit') && phases.has('close') && sat > 0, `${kind} seat ${k}: in, seated (${[...phases]})`);
      assert.ok(worst >= 0.02, `${kind} seat ${k}: the stand-ins' heads under the roof all the way in (${worst.toFixed(3)} m)`);
    }
  }
});
