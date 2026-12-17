import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, bikeClipPose, barGrips } from '../src/operator/rig.js';
import { newCar, boardCar, stepCarList, SEAT_DROP, placeAboard } from '../src/sim/cars.js';
import { riderAnim, riderPoints, bikeToWorld, worldToBike, gripAt, pedalAt, groundFoot, BIKE_GEO, RIDER_DROP, WRIST_BACK } from '../src/sim/bikeDynamics.js';
import { CarRenderer } from '../src/render/cars.js';
import { buildMotorcycleMesh } from '../src/rig/motorcycleMesh.js';
import { EnemyRenderer, bikeStandIn } from '../src/render/enemies.js';
import { riderIK, dismountPose, DISMOUNT_T } from '../src/render/riderIK.js';
import { CROWD_FIG, FIG_FLAG } from '../src/render/crowdFigures.js';
import { bodyPreset } from '../src/sim/body.js';
import { SCENARIOS } from '../src/scenarios.js';
import { loadObjectFiles, worldObjectFiles } from '../src/render/objectFiles.js';
import '../src/render/cars.js';

// (the vehicles drawn from their library files, FEAT-200: read first, as main.js does before a scene opens)
await loadObjectFiles(worldObjectFiles());

/**
 * Riders sit on their bikes and work with their legs (the report: "the agents aren't sitting and
 * working with their legs but look as object put on top of the other"). Round the motocross lap, as
 * the figure is drawn (render/cars.js pose, render/enemies.js: the clip, then render/riderIK.js over
 * it): his hip joints on the saddle, the balls of his feet on the pegs (his legs either side of the
 * bike, the knees out by the tank), his hands on the grips where the bars have turned; up on the pegs
 * over the kicker and in the air; stopped, his left foot on the ground. The cyclist's feet go round
 * with the pedals. Whatever his body. The stand-ins far off sit astride, not stand on it.
 */

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/carSeat.test.js). */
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
const lapOf = (kind) => SCENARIOS.motocross.objects.find((o) => o.type === 'motorcycle' && o.params.kind === kind && o.params.lap).params.lap;
const DT = 1 / 60;
const wp = (o) => o.getWorldPosition(new THREE.Vector3());
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const pose = CarRenderer.prototype.pose;

/** The figure drawn on seat s of bike c this frame (render/cars.js pose): { hips (his hip joints' middle), feet, hands, knees } in the world. */
function drawn(F, c, s, dt) {
  pose.call({}, F, c, s, dt);
  F.group.updateMatrixWorld(true);
  const b = F.bones;
  return {
    hips: wp(b.thighL).add(wp(b.thighR)).multiplyScalar(0.5),
    feet: { L: wp(b.footL), R: wp(b.footR) }, hands: { L: wp(b.handL), R: wp(b.handR) }, knees: { L: wp(b.shinL), R: wp(b.shinR) },
  };
}

/**
 * A rider round bike c's lap for `seconds` (ground: the ground function), drawn each third step,
 * checked by each(D, T, A) where the targets T (riderPoints, in the world) have held for 0.4 s.
 */
function ride(c, F, seconds, ctx, each) {
  const s = c.seats.find((q) => q.drive);
  let last = null, since = 0;
  for (let i = 0; i < seconds / DT; i++) {
    stepCarList([c], DT, ctx);
    placeAboard(c);
    if (i % 3) continue;
    const A = riderAnim(c, s, s.who);
    since = A.anim === last ? since + 3 * DT : 0;
    last = A.anim;
    const D = drawn(F, c, s, 3 * DT);
    if (since < 0.4) continue;
    const P = riderPoints(c, s, A);
    const w = (l) => (l ? V(bikeToWorld(c, l)) : null);
    each(D, { seat: w(P.seat), feet: { L: w(P.feet.L), R: w(P.feet.R) }, hands: { L: w(P.hands.L), R: w(P.hands.R) } }, A, s);
  }
}
const cm = (v) => (v * 100).toFixed(1) + ' cm';

test('the geometry: the grips, pegs and pedals the rider is put on are where the mesh draws them', () => {
  for (const kind of ['motorcycle', 'bicycle']) {
    const M = buildMotorcycleMesh({ kind });
    M.group.updateMatrixWorld(true);
    const c = { steer: 0.3, bk: { crank: 1.1 } };
    M.animate(c);
    M.group.updateMatrixWorld(true);
    // (the grips: where the mesh puts the hands on its turned bars; the pedals: the cranks' ends.
    // test/bikeLook.test.js holds the drawn grips, pegs and pedals round these points)
    const grips = M.points.grips.map(wp), pedals = M.points.pedals.map(wp);
    assert.equal(grips.length, 2, `${kind}: its two grips`);
    for (const side of [-1, 1]) {
      const want = V(gripAt(kind, 0.3, side));
      const got = grips.reduce((a, b) => (a.distanceTo(want) < b.distanceTo(want) ? a : b));
      assert.ok(got.distanceTo(want) < 0.01, `${kind}: the grip ${side} at ${got.toArray().map((v) => v.toFixed(3))} (${want.toArray().map((v) => v.toFixed(3))})`);
    }
    if (kind === 'bicycle') {
      assert.equal(pedals.length, 2);
      for (const side of [-1, 1]) {
        const want = V(pedalAt(1.1, side));
        assert.ok(pedals.some((p) => p.distanceTo(want) < 0.01), `the pedal ${side} on the crank`);
      }
    }
  }
  // the clips' grips: the same, in the rider's figure space
  const g = barGrips(0, 'motorcycle');
  assert.ok(g.l[0] > 0.2 && g.r[0] < -0.2 && g.l[1] > 0.5 && g.l[2] > 0.4, 'the bars ahead of him, either side');
  assert.equal(RIDER_DROP, SEAT_DROP);
});

test('motocross: round the lap, over a kicker and stopped, his hips on the saddle, his feet on the pegs, his hands on the grips', () => {
  const lap = lapOf('motorcycle');
  const c = newCar({ lap }, { kind: 'motorcycle', x: 0, z: 0, yaw: 0 });
  const m = { name: 'rider', mass: 80, p: [0, 0, 0] };
  assert.equal(boardCar(c, m, 'drive'), 0);
  // the dirt (not a road: rough at speed, on the pegs), a kicker on the first straight
  const kicker = (x, z) => (Math.abs(z) < 4 && x > 24 && x < 28 ? ((x - 24) / 4) * 0.9 : 0);
  const ctx = { ground: (x, z) => ({ y: kicker(x, z), mu: 0.8, road: false }) };
  const F = figure();
  const seen = new Set();
  let worst = { seat: 0, foot: 0, hand: 0 }, maxLean = 0, n = 0;
  ride(c, F, 40, ctx, (D, T, A) => {
    seen.add(A.anim);
    maxLean = Math.max(maxLean, Math.abs(c.roll));
    n++;
    if (T.seat) worst.seat = Math.max(worst.seat, D.hips.distanceTo(T.seat));
    for (const s of ['L', 'R']) {
      worst.foot = Math.max(worst.foot, D.feet[s].distanceTo(T.feet[s]));
      if (T.hands[s]) worst.hand = Math.max(worst.hand, D.hands[s].distanceTo(T.hands[s]));
      // his legs either side of the bike, the knees outside the tank and the seat
      const k = worldToBike(c, D.knees[s].toArray()), f = worldToBike(c, D.feet[s].toArray());
      const side = s === 'L' ? -1 : 1;
      assert.ok(side * k[2] > 0.14, `${A.anim}: the ${s} knee outside the tank (${cm(side * k[2])} out)`);
      assert.ok(side * f[2] > 0.12, `${A.anim}: the ${s} foot on its side of the bike (${cm(side * f[2])} out)`);
    }
  });
  assert.ok(n > 100);
  for (const a of ['bikeRide', 'bikeStand']) assert.ok(seen.has(a), `${a} seen (${[...seen]})`);
  assert.ok(maxLean > 0.25, `it leant in the bends (${maxLean.toFixed(2)} rad), and he with it`);
  assert.ok(worst.seat < 0.03, `the hips on the saddle (worst ${cm(worst.seat)})`);
  assert.ok(worst.foot < 0.03, `the feet on the pegs (worst ${cm(worst.foot)})`);
  assert.ok(worst.hand < 0.03, `the hands on the grips (worst ${cm(worst.hand)})`);
  // stopped: the left foot down on the ground, the right on its peg
  c.lap = null;
  c.drive = null;
  let D = null;
  for (let i = 0; i < 6 / DT; i++) {
    c.input = { throttle: 0, brake: 1, steer: 0, handbrake: false };
    stepCarList([c], DT, ctx);
    placeAboard(c);
    if (i % 3 === 0) D = drawn(F, c, c.seats[0], 3 * DT);
  }
  const A = riderAnim(c, c.seats[0], m);
  assert.equal(A.anim, 'bikeFootDown');
  const g = ctx.ground(D.feet.L.x, D.feet.L.z).y;
  assert.ok(Math.abs(D.feet.L.y - (g + 0.1)) < 0.05, `stopped: the left foot on the ground (its ankle ${cm(D.feet.L.y - g)} up)`);
  const peg = V(bikeToWorld(c, riderPoints(c, c.seats[0], A).feet.R));
  assert.ok(D.feet.R.distanceTo(peg) < 0.03, 'the right still on its peg');
  assert.ok(D.hips.distanceTo(V(bikeToWorld(c, riderPoints(c, c.seats[0], A).seat))) < 0.03, 'still seated');
});

test('the cyclist: his feet go round with the pedals, at the crank\'s turn; his hands on the bicycle\'s bars', () => {
  const c = newCar({ lap: lapOf('bicycle') }, { kind: 'bicycle', x: 0, z: 0, yaw: 0 });
  const m = { name: 'cyclist', mass: 75, p: [0, 0, 0] };
  assert.equal(boardCar(c, m, 'drive'), 0);
  const F = figure();
  let worst = 0, hand = 0, seat = 0, pedalled = 0;
  const heights = [];
  ride(c, F, 25, {}, (D, T, A) => {
    if (A.anim !== 'bikePedal') return;
    pedalled++;
    for (const s of ['L', 'R']) {
      const want = V(bikeToWorld(c, pedalAt(c.bk.crank, s === 'L' ? -1 : 1)));
      worst = Math.max(worst, D.feet[s].distanceTo(T.feet[s]));
      hand = Math.max(hand, D.hands[s].distanceTo(T.hands[s]));
      assert.ok(D.feet[s].distanceTo(want) < 0.16, 'by its pedal');
    }
    seat = Math.max(seat, D.hips.distanceTo(T.seat));
    heights.push(worldToBike(c, D.feet.R.toArray())[1] - pedalAt(c.bk.crank, 1)[1]);
  });
  assert.ok(pedalled > 50, `pedalling (${pedalled})`);
  assert.ok(worst < 0.03, `the feet on the pedals (worst ${cm(worst)})`);
  assert.ok(hand < 0.03 && seat < 0.03, `the hands on the bars (${cm(hand)}), on the saddle (${cm(seat)})`);
  // (the right foot over its pedal whatever the crank's turn: the same height over it throughout)
  const spread = Math.max(...heights) - Math.min(...heights);
  assert.ok(spread < 0.03, `the foot follows the pedal round (${cm(spread)})`);
});

test('whatever his body: a tall lean man and a short stocky one sit, pedal and steer on the same points', () => {
  for (const k of ['tallLean', 'shortStocky']) {
    const c = newCar({ lap: lapOf('motorcycle') }, { kind: 'motorcycle', x: 0, z: 0, yaw: 0 });
    const m = { name: k, mass: 80, p: [0, 0, 0], body: bodyPreset(k) };
    boardCar(c, m, 'drive');
    const F = figure();
    F.setBody(bodyPreset(k));
    let worst = 0;
    ride(c, F, 12, { ground: () => ({ y: 0, mu: 1, road: true }) }, (D, T) => {
      worst = Math.max(worst, D.hips.distanceTo(T.seat));
      for (const s of ['L', 'R']) worst = Math.max(worst, D.feet[s].distanceTo(T.feet[s]), D.hands[s].distanceTo(T.hands[s]));
    });
    assert.ok(worst < 0.04, `${k}: hips, feet, hands on their points (worst ${cm(worst)})`);
  }
});

test('getting on, the vault, getting off: the clip until he is over the saddle, then on it; off beside it on its left', () => {
  const c = newCar({}, { kind: 'motorcycle', x: 0, z: 0, yaw: 0 });
  const s = c.seats[0];
  // a leg over: his hands on the grips throughout, the saddle and pegs weighed in as he comes down
  for (const [u, seat] of [[0, 0], [0.4, 0], [0.6, 0.5], [0.8, 1]]) {
    const P = riderPoints(c, s, { anim: 'bikeMount', phase: u });
    assert.equal(P.w.hands, 1);
    assert.ok(Math.abs(P.w.seat - seat) < 0.01, `getting on at ${u}: the saddle ${P.w.seat}`);
  }
  assert.ok(riderPoints(c, s, { anim: 'bikeVault', phase: 0.2 }).w.hands === 0 && riderPoints(c, s, { anim: 'bikeVault', phase: 1 }).w.seat === 1, 'the vault: free, then on it');
  assert.equal(riderPoints(c, s, { anim: 'bikeFall', phase: 0.5 }), null, 'thrown: the clip (the ragdoll)');
  // the mount clip itself: from standing beside it (his feet on the ground) to astride (on the pegs)
  const side = bikeClipPose('bikeMount', 0), on = bikeClipPose('bikeMount', 1);
  assert.ok(side.hipsPos[0] > 0.3 && on.lFW === 1 && on.rFW === 1, 'beside it, then the feet put on the pegs');
  // getting off: from the saddle (the figure where the rider's is) to beside it, upright, his hips over where he stands
  const e = { p: bikeToWorld(c, [s.at[0], 0, -0.9]) };
  e.p[1] = c.y;
  const D0 = dismountPose(c, e, 0), D1 = dismountPose(c, e, 1);
  assert.ok(V(D0.p).distanceTo(V(bikeToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]))) < 1e-6 && Math.abs(D0.phase - 0.7) < 1e-6, 'from the saddle');
  assert.ok(D1.phase === 0 && Math.abs(D1.p[1] - (c.y + 0.41)) < 1e-6, 'beside it, on his feet');
  assert.ok(DISMOUNT_T > 0.5 && DISMOUNT_T < 1.5);
});

test('far off and before the figures load: the stand-ins sit astride (hips on the saddle, legs down either side), not stand on the bike', () => {
  const c = newCar({ lap: lapOf('motorcycle') }, { kind: 'motorcycle', x: 5, z: 5, yaw: 0.4 });
  const m = { name: 'rider', mass: 80, p: [0, 0, 0], civilian: true };
  boardCar(c, m, 'drive');
  // (into a bend: it leans)
  for (let i = 0; i < 9 / DT; i++) stepCarList([c], DT, {});
  placeAboard(c);
  assert.ok(Math.abs(c.roll) > 0.05 || Math.abs(c.u) > 3, 'riding');
  const B = bikeStandIn(m);
  assert.ok(B, 'drawn on it');
  const seat = V(bikeToWorld(c, [c.seats[0].at[0], BIKE_GEO.motorcycle.seatTop, 0]));
  assert.ok(Math.abs(V(B.hip).distanceTo(seat) - 0.08) < 0.01, 'his hips on the saddle');
  // the far crowd's instance: astride, tilted with the bike, the feet down either side by the pegs
  const R = new EnemyRenderer(new THREE.Scene(), null);
  R.standIns([m], 0);
  const C = R.crowd;
  assert.equal(C.mesh.count, 1);
  assert.ok(C.walk.array[3] & FIG_FLAG.astride, 'astride');
  const M = new THREE.Matrix4();
  C.mesh.getMatrixAt(0, M);
  const hip = new THREE.Vector3(0, CROWD_FIG.hip, 0).applyMatrix4(M);
  assert.ok(hip.distanceTo(V(B.hip)) < 0.01, 'the instance\'s hips at the saddle');
  for (const [side, sd] of [[1, -1], [-1, 1]]) {
    const foot = V(C.footAt(0, side, 0)).applyMatrix4(M);
    const f = worldToBike(c, foot.toArray());
    assert.ok(sd * f[2] > 0.1, `the ${side > 0 ? 'left' : 'right'} foot on its side of the bike (${cm(sd * f[2])})`);
    assert.ok(f[1] > 0.05 && f[1] < 0.55, `down by the pegs, not on the ground nor on the seat (${cm(f[1])} up the bike)`);
    assert.ok(f[0] > -0.6 && f[0] < 0.4, `under him (${cm(f[0])} along)`);
  }
  // the plain stand-in (the soldiers', before the sculpted figures load): his hips on the saddle, knees bent either side
  const G = { ...m, civilian: false, squad: null, p: m.p, yaw: m.yaw, frame: m.frame, aboard: m.aboard };
  c.seats[0].who = G;
  G.onBike = c;
  R.update({ enemies: [G], time: 0 }, 0);
  const P = R.figures[0];
  P.g.updateMatrixWorld(true);
  const ph = P.hips.getWorldPosition(new THREE.Vector3());
  assert.ok(ph.distanceTo(V(bikeStandIn(G).hip)) < 0.06, `the plain figure's hips on the saddle (${cm(ph.distanceTo(V(bikeStandIn(G).hip)))} off)`);
  for (const [leg, sd] of [[P.legL, 1], [P.legR, -1]]) {
    const knee = worldToBike(c, leg.lower.getWorldPosition(new THREE.Vector3()).toArray());
    assert.ok(sd * knee[2] > 0.1, 'its knees either side');
  }
});

test('up on the pegs: the attack position, bent at the hips, the back nearly straight and the head up', () => {
  const c = newCar({ lap: lapOf('motorcycle') }, { kind: 'motorcycle', x: 0, z: 0, yaw: 0 });
  boardCar(c, { name: 'rider', mass: 80, p: [0, 0, 0] }, 'drive');
  const kicker = (x, z) => (Math.abs(z) < 4 && x > 24 && x < 28 ? ((x - 24) / 4) * 0.9 : 0);
  const F = figure();
  const b = F.bones;
  const up = new THREE.Vector3(0, 1, 0);
  const deg = (a) => ((a * 180) / Math.PI).toFixed(0) + '°';
  let n = 0, back = 0, head = 0, lo = Infinity, hi = 0;
  ride(c, F, 40, { ground: (x, z) => ({ y: kicker(x, z), mu: 0.8, road: false }) }, (D, T, A) => {
    if (A.anim !== 'bikeStand') return;
    n++;
    const ch = wp(b.chest), nk = wp(b.neck);
    const torso = nk.clone().sub(D.hips);
    // (the back's bend: between the lower back, hips to chest, and the upper, chest to neck; it was
    // 56°, the spine folded over the bars and the head hanging to the ground)
    back = Math.max(back, ch.clone().sub(D.hips).angleTo(nk.clone().sub(ch)));
    head = Math.max(head, wp(b.head).sub(nk).angleTo(up));
    lo = Math.min(lo, torso.angleTo(up));
    hi = Math.max(hi, torso.angleTo(up));
  });
  assert.ok(n > 20, `${n} frames up on the pegs`);
  assert.ok(back < (35 * Math.PI) / 180, `the back nearly straight (bent ${deg(back)})`);
  assert.ok(head < (40 * Math.PI) / 180, `the head up, looking ahead (${deg(head)} from upright)`);
  assert.ok(lo > (30 * Math.PI) / 180 && hi < (65 * Math.PI) / 180, `leant forward from the hips (${deg(lo)}–${deg(hi)})`);
});

test('the hands stay on the grips every frame round the lap, the bars turning, through every change of clip (motorcycle, bicycle)', () => {
  // (a report: "the hands are not always properly at the steering wheel": eased from where they were at
  // each change of clip, they came off the grips by up to 17 cm for a fifth of a second)
  for (const kind of ['motorcycle', 'bicycle']) {
    const c = newCar({ lap: lapOf(kind) }, { kind, x: 0, z: 0, yaw: 0 });
    const m = { name: 'rider', mass: 80, p: [0, 0, 0] };
    assert.equal(boardCar(c, m, 'drive'), 0);
    const kicker = (x, z) => (Math.abs(z) < 4 && x > 24 && x < 28 ? ((x - 24) / 4) * 0.9 : 0);
    const ctx = { ground: (x, z) => ({ y: kicker(x, z), mu: 0.8, road: false }) };
    const F = figure();
    const s = c.seats.find((q) => q.drive);
    const anims = new Set();
    let worst = 0, at = '', maxSteer = 0, n = 0;
    for (let i = 0; i < 30 / DT; i++) {
      stepCarList([c], DT, ctx);
      placeAboard(c);
      const A = riderAnim(c, s, s.who);
      const D = drawn(F, c, s, DT);
      const P = riderPoints(c, s, A);
      anims.add(A.anim);
      maxSteer = Math.max(maxSteer, Math.abs(c.steer ?? 0));
      for (const sd of ['L', 'R']) {
        if (!P?.hands[sd] || (P.w?.hands ?? 1) < 1) continue;
        const e = D.hands[sd].distanceTo(V(bikeToWorld(c, P.hands[sd])));
        n++;
        if (e > worst) (worst = e), (at = `${A.anim} ${sd}`);
      }
    }
    assert.ok(n > 1000 && anims.size >= 2 && maxSteer > 0.2, `${kind}: ridden, steered (${maxSteer.toFixed(2)} rad), in ${[...anims]}`);
    assert.ok(worst < 0.02, `${kind}: the hands on the grips (worst ${cm(worst)}, ${at})`);
  }
});
