// The climbing gym's people kept in their bodies (FEAT-267): every route of the gym climbed, the figure drawn as the
// game draws it (render/enemies.js climbIK over the operator's clip) and measured: every joint within the human range
// (operator/jointLimits.js, from the human rig file), no bone in the wall, none below the floor; and the people off
// the walls never in one (after a drop or a fall), their feet on the floors as drawn (the mats, the rubber, the
// pavement).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { openScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { readRoute, startAIClimb, stepAIClimb } from '../src/ai/climbAI.js';
import { rockFrame } from '../src/ai/climb.js';
import { floorAt } from '../src/sim/climbGym.js';
import { standClear } from '../src/sim/climbers.js';
import { bodyFloorAt } from '../src/sim/walkBodies.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, HAND_GRIP } from '../src/operator/rig.js';
import { jointReport, jointLimits } from '../src/operator/jointLimits.js';
import { climbIK } from '../src/render/enemies.js';

const LOG = !!process.env.CLIMB_LOG;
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
const gym = (members = 0) => {
  const sc = openScenario('crag');
  const zd = sc.zones.climbGym;
  for (const ob of zd.objects) if (ob.type === 'climbGym') ob.params = { ...ob.params, members };
  const sim = createSimulation({ world: zd.world, objects: zd.objects, weather: { ...sc.weather, ...zd.weather }, noFire: true });
  sim.step(sim.dt);
  return sim;
};
const ELITE = ['vault', 'mantle', 'climbJump', 'rockClimb', 'crimping', 'overhangs', 'dyno'];
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];

test('every route of the gym climbed: every joint within the human range, no bone in the wall or below the floor', () => {
  const sim = gym(0);
  const w = sim.world;
  const f = figure();
  const L = jointLimits();
  assert.ok(L.knee.L && L.elbow.R && L.hip.L && L.ankle.flex[1] > 0, 'the limits read from the human rig file');
  const worst = { knee: 0, kneeOver: 0, kneeSide: 0, elbowOver: 0, elbowSide: 0, ankleOver: 0, ankleRoll: 0, wristOver: 0, wristTwist: 0, shoulderOver: 0, shoulderTwist: 0, hipOver: 0, hipTwist: 0, pen: 0, below: 0 };
  let frames = 0, hipFrames = 0, routes = 0, sends = 0, started = 0, feet = 0, short = 0, worstShort = 0, hands = 0, handShort = 0, worstHand = 0;
  const v = new THREE.Vector3();
  for (const rec of w.climbRocks.filter((r) => r.spec.surface === 'gym')) {
    const S = rec.spec, W = rockFrame(rec);
    for (const rt of S.routes ?? []) {
      routes++;
      const e = { p: W.toWorld([rt.u, 0, 0.8]), yaw: 0, side: 'neutral', civilian: true, health: 100, skills: ELITE, route: rt.id, name: 'test' };
      const lane = { x: rt.u, ok: true };
      const R = readRoute(e, rec, lane);
      while (R && !R.step(1e9));
      if (!startAIClimb(e, rec, lane, 0, R?.result)) continue;
      started++;
      let t = 0, r = null, n = 0;
      while (t < 90) {
        r = stepAIClimb(e, 0.1);
        t += 0.1;
        if (r === 'topHold') sends++;
        if (r === 'topHold' || r === 'up' || r === 'dead' || !e.onRock) break;
        const C = e.onRock;
        if (!C?.pose || C.fall || n++ % 2) continue;
        f.group.position.set(e.p[0], e.p[1], e.p[2]);
        f.group.rotation.set(0, e.yaw ?? 0, 0);
        const ik = climbIK(C.pose);
        f.setIKPose(ik);
        f.update(1 / 30);
        f.group.updateMatrixWorld(true);
        frames++;
        const J = jointReport(f.bones);
        let hip = false;
        for (const s of ['L', 'R']) {
          const k = J['knee' + s], el = J['elbow' + s], an = J['ankle' + s], wr = J['wrist' + s], sh = J['shoulder' + s], hp = J['hip' + s];
          worst.knee = Math.max(worst.knee, k.value);
          worst.kneeOver = Math.max(worst.kneeOver, k.over);
          worst.kneeSide = Math.max(worst.kneeSide, k.side);
          worst.elbowOver = Math.max(worst.elbowOver, el.over);
          worst.elbowSide = Math.max(worst.elbowSide, el.side);
          worst.ankleOver = Math.max(worst.ankleOver, an.over);
          worst.ankleRoll = Math.max(worst.ankleRoll, an.rollOver);
          worst.wristOver = Math.max(worst.wristOver, wr.over);
          worst.wristTwist = Math.max(worst.wristTwist, wr.twistOver);
          worst.shoulderOver = Math.max(worst.shoulderOver, sh.over);
          worst.shoulderTwist = Math.max(worst.shoulderTwist, sh.twistOver);
          worst.hipOver = Math.max(worst.hipOver, hp.over);
          worst.hipTwist = Math.max(worst.hipTwist, hp.twistOver);
          if (hp.over > 0.5 || hp.twistOver > 0.5) hip = true;
        }
        if (hip) hipFrames++;
        // (each foot on its point: its ankle where the pose puts it, back and up from the toes on the hold, WP-CLIMB3)
        for (const s of ['L', 'R']) {
          if (!ik.feet[s]) continue;
          feet++;
          const m = f.bones['foot' + s].getWorldPosition(v).distanceTo(ik.feet[s]);
          if (m > 0.02) short++;
          worstShort = Math.max(worstShort, m);
        }
        // (each hand on its hold: its grip point (the palm and fingers, HAND_GRIP), not the wrist, on the hold; not the
        // hand on its way to one, nor one shaken out, WP-CLIMB4)
        for (const s of ['L', 'R']) {
          const l = 'hand' + s;
          if (!ik.hands[s] || !C.cl.limbs[l]?.hold || C.from?.limb === l || C.rest?.hand === l) continue;
          hands++;
          const m = HAND_GRIP[s].clone().applyMatrix4(f.bones[l].matrixWorld).distanceTo(ik.hands[s]);
          if (m > 0.02) handShort++;
          worstHand = Math.max(worstHand, m);
        }
        // (in the wall: each bone's point against the face, within the wall's width and height; below its foot: the floor)
        const F = C.cl.F, base = W.toWorld([0, 0, 0])[1];
        for (const b of BONES) {
          f.bones[b].getWorldPosition(v);
          const q = W.toLocal([v.x, v.y, v.z]);
          worst.below = Math.max(worst.below, base - v.y);
          if (Math.abs(q[0]) > S.w / 2 || q[1] < 0 || q[1] > S.h) continue;
          worst.pen = Math.max(worst.pen, -(q[2] * F.N[2] + q[1] * F.N[1]));
        }
      }
    }
  }
  const fx = (o) => Object.entries(o).map(([k, x]) => `${k} ${x.toFixed(k === 'pen' || k === 'below' ? 3 : 1)}`).join(', ');
  if (LOG) console.log(`routes ${routes}, started ${started}, sends ${sends}, frames ${frames}, hip frames out ${hipFrames}, feet short over 2 cm ${short} of ${feet} (worst ${(worstShort * 100).toFixed(1)} cm), hands ${handShort} of ${hands} (worst ${(worstHand * 100).toFixed(1)} cm): ${fx(worst)}`);
  assert.ok(routes >= 20 && started >= routes - 2 && sends >= 14 && frames > 1500, `climbed: ${routes} routes, ${started} started, ${sends} sends, ${frames} frames`);
  // (before FEAT-267: knees turned 180° about themselves and bent 179° sideways, ankles 180°, elbows 141° past their range)
  assert.ok(worst.knee <= 138 && worst.kneeOver < 0.5 && worst.kneeSide < 0.5, `knees: flexion at most ${worst.knee.toFixed(0)}°, ${worst.kneeOver.toFixed(1)}° past, ${worst.kneeSide.toFixed(1)}° sideways`);
  assert.ok(worst.elbowOver < 0.5 && worst.elbowSide < 0.5, `elbows: ${worst.elbowOver.toFixed(1)}° past, ${worst.elbowSide.toFixed(1)}° sideways`);
  assert.ok(worst.ankleOver < 0.5 && worst.ankleRoll < 0.5, `ankles: ${worst.ankleOver.toFixed(1)}° past, roll ${worst.ankleRoll.toFixed(1)}° past`);
  assert.ok(worst.wristOver < 0.5 && worst.wristTwist < 0.5, `wrists: ${worst.wristOver.toFixed(1)}°, twist ${worst.wristTwist.toFixed(1)}° past`);
  assert.ok(worst.shoulderOver < 1 && worst.shoulderTwist < 1, `shoulders: ${worst.shoulderOver.toFixed(1)}°, twist ${worst.shoulderTwist.toFixed(1)}° past`);
  // (the hips: within their range in every frame; before WP-CLIMB2, past it in ~3 % of the frames, mostly while a foot
  // moved, swing 33° past at worst: the thigh now turned back within it, the foot short of its point for it)
  assert.ok(hipFrames === 0 && worst.hipOver < 0.5 && worst.hipTwist < 0.5, `hips out of range in ${hipFrames} of ${frames} frames (worst: swing ${worst.hipOver.toFixed(1)}°, twist ${worst.hipTwist.toFixed(1)}° past)`);
  // (before: a forearm 10 cm in the wall; a hand's bone is on its hold, its wrist a little in front of the face)
  // (the feet on their holds: before WP-CLIMB3 a foot more than 2 cm short of its point in 7.8 % of the limb-frames, by
  // up to 60 cm: the planner's leg reaching the hold, the drawn one only its ankle; a heel hook past the hip's range)
  assert.ok(short <= feet * 0.005 && worstShort < 0.1, `feet short of their points by over 2 cm in ${short} of ${feet} limb-frames (worst ${(worstShort * 100).toFixed(1)} cm)`);
  // (the hands on their holds: before WP-CLIMB4 the drawn wrist was put on the hold, the drawn arm (0.56 m to the wrist)
  // shorter than the planner's (0.74 m to the grip): the grip short of its hold in nearly every frame, by 10 cm (median)
  // to 40 cm)
  assert.ok(handShort <= hands * 0.005 && worstHand < 0.1, `hands' grips off their holds by over 2 cm in ${handShort} of ${hands} limb-frames (worst ${(worstHand * 100).toFixed(1)} cm)`);
  assert.ok(worst.pen < 0.03, `no bone in the wall: ${(worst.pen * 100).toFixed(1)} cm`);
  assert.ok(worst.below < 0.02, `none below the floor: ${(worst.below * 100).toFixed(1)} cm`);
});

test('the gym busy: no one off the walls stands in one (dropped off a slab, after a fall), everyone on the floors as drawn', () => {
  const sim = gym(1);
  const w = sim.world;
  const G = w.climbGyms[0];
  // the floors: the concrete, the rope walls' rubber, the street's pavement, the mats; the same under you (walk boxes)
  const node = (k) => G.nodes[k];
  assert.ok(Math.abs(floorAt(G, node('outL')[0] + 6, node('outL')[2]) - (G.floorY + 0.12)) < 1e-9, 'on the pavement');
  assert.ok(Math.abs(floorAt(G, node('rC')[0], node('rC')[2]) - (G.floorY + 0.03)) < 1e-9, 'on the rope walls’ rubber');
  const m = G.mats[0].r;
  const mx = (m[0] + m[2]) / 2, mz = (m[1] + m[3]) / 2;
  assert.ok(Math.abs(floorAt(G, mx, mz) - (G.floorY + G.mats[0].h)) < 1e-9, 'on the mats');
  for (const [x, z] of [[mx, mz], [node('rC')[0], node('rC')[2]], [node('aisleC')[0], node('aisleC')[2]]]) assert.ok(Math.abs(bodyFloorAt(w, x, z, G.floorY + 2) - floorAt(G, x, z)) < 1e-6, `your floor as theirs at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  const walls = w.climbRocks.filter((r) => r.spec.surface === 'gym');
  let inWall = 0, worstIn = 0, below = 0, lands = 0, steps = 0;
  const end = w.time + 150;
  while (w.time < end) {
    sim.step(sim.dt);
    steps++;
    for (const P of G.people) {
      const e = P.e;
      if (e.onRock) continue;
      // (each standing off the walls: no wall would move him; his feet on the floor there or above it)
      const p = e.p.slice();
      if (standClear(walls, p)) {
        inWall++;
        worstIn = Math.max(worstIn, Math.hypot(p[0] - e.p[0], p[2] - e.p[2]));
      }
      const bl = floorAt(G, e.p[0], e.p[2]) - e.p[1];
      if (LOG && bl > below + 0.01) console.log('below', bl.toFixed(2), P.name, P.tasks[0]?.do, P.tasks[0]?.state, e.anim, w.time.toFixed(1), e.p.map((x) => x.toFixed(2)).join(','));
      below = Math.max(below, bl);
    }
  }
  for (const ev of w.events.filter((x) => x.type === 'matLand')) {
    lands++;
    assert.ok(!standClear(walls, ev.pos.slice()), `a landing clear of the walls at ${ev.pos.map((x) => x.toFixed(2))}`);
  }
  if (LOG) console.log(`steps ${steps}, landings ${lands}, standing in a wall ${inWall} (worst ${worstIn.toFixed(2)} m), below the floor ${below.toFixed(3)} m`);
  // (before FEAT-267: dropped off the slab's top hold he landed in its foot, 0.24 m in, and walked off from there; the
  // street's walkers 12 cm under its pavement)
  assert.ok(inWall === 0, `in a wall: ${inWall} times, ${worstIn.toFixed(2)} m`);
  assert.ok(below < 1e-6, `below the floor: ${(below * 100).toFixed(1)} cm`);
  assert.ok(lands >= 1, `someone dropped or fell onto the mats: ${lands}`);
});
