import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import CRAG_ROCKS from './fixtures/cragRocks.scene.json' with { type: 'json' };
import { faceFrame } from '../src/models/climbRock.js';
import { contactOf, bodyPosition, stepPump, newClimber, rockFrame, CLEAR, BODY } from '../src/ai/climb.js';
import { poseOf } from '../src/ai/climbAI.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { climbIK } from '../src/render/enemies.js';

const UP = [0, 1, 0];
const hold = (kind, p, n = UP) => ({ kind, p, n, foot: n[1] > 0.5, quality: 0.8 });
/** A face leaning leanDeg; a point on it (u across, v up), `out` m in front. */
const face = (leanDeg) => {
  const F = faceFrame((leanDeg * Math.PI) / 180);
  return { F, at: (u, v, out = 0.02) => [u, v + F.N[1] * out, v * F.t + F.N[2] * out] };
};
const outOf = (F, q) => q[1] * F.N[1] + q[2] * F.N[2];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/melee.test.js). */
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
/** Draw him as render/enemies.js does: the group at e.p turned by e.yaw, the climb's IK pose over the clip. */
function draw(f, e) {
  f.group.position.set(e.p[0], e.p[1], e.p[2]);
  f.group.rotation.set(0, e.yaw ?? 0, 0);
  f.setIKPose(e.onRock?.pose ? climbIK(e.onRock.pose) : null);
  f.update(1 / 30);
  f.group.updateMatrixWorld(true);
}
const BODY_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'upperArmR'];
const JOINTS = ['foreArmL', 'foreArmR', 'shinL', 'shinR', 'thighL', 'thighR'];

test('the crag: up each face (the overhang too) with his head and shoulders off the rock, his hips in close under the overhang; drawn, no bone of his body in the rock', () => {
  const sc = CRAG_ROCKS; // (the crag's natural rock: ?scenario=crag is the climbing gym now, PLAN3 DR)
  const sim = createSimulation({ world: sc.world, objects: sc.objects, noFire: true });
  const w = sim.world;
  const f = figure();
  const men = w.enemies.filter((e) => e.climber);
  assert.equal(men.length, 3);
  const seen = men.map(() => new Set());
  const worst = { head: Infinity, shoulders: Infinity, hipsOut: 0, bone: Infinity, joint: Infinity, yaw: 0 };
  let samples = 0, overhangSamples = 0, n = 0;
  while (w.time < 110 && !seen.every((s) => s.has('top'))) {
    sim.step(sim.dt);
    n++;
    men.forEach((e, i) => {
      seen[i].add(e.climber.state);
      const C = e.onRock;
      // (the top-out goes over the lip onto the top, above the face: test/climber.test.js has it)
      if (!C?.pose || C.fall || C.topOut) return;
      const P = C.pose;
      const W = C.frame;
      const F = C.cl.F;
      // (his place and facing: the climb's, nothing else turns or moves him)
      worst.yaw = Math.max(worst.yaw, Math.abs(Math.atan2(Math.sin(e.yaw - P.yaw), Math.cos(e.yaw - P.yaw))));
      assert.ok(Math.abs(e.p[1] - (P.hips[1] - 0.97)) < 1e-6 && Math.hypot(e.p[0] - P.hips[0], e.p[2] - P.hips[2]) < 1e-6, 'his place: under his hips');
      // from the pose: his shoulders and head along his torso
      const hips = W.toLocal(P.hips);
      const tip = W.toLocal(add(P.hips, P.torso));
      const up = [tip[0] - hips[0], tip[1] - hips[1], tip[2] - hips[2]];
      const sh = outOf(F, add(hips, up, 0.6)), hd = outOf(F, add(hips, up, 0.75));
      worst.shoulders = Math.min(worst.shoulders, sh);
      worst.head = Math.min(worst.head, hd);
      samples++;
      if (F.t > 0.05) {
        overhangSamples++;
        if (!P.hang) worst.hipsOut = Math.max(worst.hipsOut, outOf(F, hips));
      }
      // drawn: the operator's bones, every few steps
      if (n % 6 === i * 2) {
        draw(f, e);
        const v = new THREE.Vector3();
        for (const b of [...BODY_BONES, ...JOINTS]) {
          f.bones[b].getWorldPosition(v);
          const o = outOf(F, W.toLocal([v.x, v.y, v.z]));
          if (BODY_BONES.includes(b)) worst.bone = Math.min(worst.bone, o);
          else worst.joint = Math.min(worst.joint, o);
        }
      }
    });
  }
  men.forEach((e, i) => assert.ok(seen[i].has('climb') && seen[i].has('top'), `${['cliff', 'slab', 'overhang'][i]}: up to the top (${[...seen[i]]})`));
  assert.ok(samples > 100 && overhangSamples > 30, `samples: ${samples}, ${overhangSamples} on the overhang`);
  assert.ok(worst.yaw < 1e-6, `facing the rock: ${worst.yaw.toFixed(2)} rad off`);
  assert.ok(worst.shoulders >= 0.05, `his shoulders off the rock: ${worst.shoulders.toFixed(3)} m`);
  assert.ok(worst.head >= 0.05, `his head off the rock: ${worst.head.toFixed(3)} m`);
  assert.ok(worst.hipsOut <= 0.45 + 1e-6, `feet on, under the overhang his hips in close: ${worst.hipsOut.toFixed(2)} m out`);
  assert.ok(worst.bone >= 0.05, `drawn: hips, spine, chest, neck, head and shoulders off the rock: ${worst.bone.toFixed(3)} m`);
  assert.ok(worst.joint >= -0.03, `drawn: elbows and knees not in it: ${worst.joint.toFixed(3)} m`);
});

test('on an overhang, feet on: his body along the face, leaning back with it (not upright into it); a drop knee turns his hips in', () => {
  const o = face(25);
  const F = o.F;
  // (his left is −x in the rock's frame: ai/climb.js sideX)
  const hands = [contactOf('handL', { hold: hold('jug', o.at(-0.25, 2.1)) }, F), contactOf('handR', { hold: hold('jug', o.at(0.25, 2.1)) }, F)];
  const feet = [contactOf('footL', { hold: hold('ledge', o.at(-0.15, 0.7)) }, F), contactOf('footR', { hold: hold('ledge', o.at(0.15, 0.7)) }, F)];
  const b = bodyPosition([...hands, ...feet], F);
  assert.ok(b.ok && !b.hang);
  assert.ok(b.d >= CLEAR.overhang[0] - 1e-6 && b.d <= CLEAR.overhang[1] + 1e-6, `hips ${b.d.toFixed(2)} m out`);
  // (his torso no closer to the face than his hips: it leans back as the rock does)
  const k = b.up[0] * F.N[0] + b.up[1] * F.N[1] + b.up[2] * F.N[2];
  assert.ok(k >= -1e-6 && b.up[2] > 0.3, `leaning back with the rock: out ${k.toFixed(2)}, z ${b.up[2].toFixed(2)}`);
  for (const s of [BODY.shoulderUp, BODY.head]) assert.ok(outOf(F, add(b.com, b.up, s)) >= CLEAR.chest - 0.011);
  // footholds wide apart at knee height: a drop knee on one, that hip turned in (+ the right, - the left),
  // and his hips closer in than they could be square to the wall
  const drop = [contactOf('footL', { hold: hold('ledge', o.at(-0.15, 0.7)) }, F), contactOf('footR', { hold: hold('ledge', o.at(0.6, 1.0)) }, F)];
  const bd = bodyPosition([...hands, ...drop], F);
  assert.ok(bd.ok && !bd.hang);
  const dk = Object.entries(bd.tech).find(([, t]) => t === 'drop')?.[0];
  assert.ok(dk, `a drop knee: ${JSON.stringify(bd.tech)}`);
  assert.ok(Math.abs(bd.twist) > 0.3 && Math.sign(bd.twist) === (dk === 'footR' ? 1 : -1), `pelvis turned for it: ${bd.twist}`);
  assert.ok(bd.d < CLEAR.overhang[0] && bd.d >= CLEAR.drop - 1e-6, `hips in: ${bd.d.toFixed(2)}`);
});

test('feet off on an overhang: he hangs straight below his hands, clear of the rock, all on his arms (the pump runs faster); his feet cut loose when they cannot stay', () => {
  const o = face(25);
  const F = o.F;
  const hands = [contactOf('handL', { hold: hold('jug', o.at(0.25, 2.6)) }, F), contactOf('handR', { hold: hold('jug', o.at(-0.25, 2.6)) }, F)];
  const hm = [0, (hands[0].p[1] + hands[1].p[1]) / 2, (hands[0].p[2] + hands[1].p[2]) / 2];
  const hang = bodyPosition(hands, F);
  assert.ok(hang.ok && hang.hang, 'a hang');
  assert.ok(Math.hypot(hang.com[0] - hm[0], hang.com[2] - hm[2]) < 0.1, `plumb below his hands: ${Math.hypot(hang.com[0] - hm[0], hang.com[2] - hm[2]).toFixed(2)} m off`);
  assert.ok(hang.com[1] < hm[1] - 0.8);
  for (const s of [0.6, 0.75]) assert.ok(outOf(F, add(hang.com, hang.up, s)) >= 0.05, `clear of the rock at ${s} m up him`);
  // feet on, the arms do much less
  const feet = [contactOf('footL', { hold: hold('ledge', o.at(0.15, 1.2)) }, F), contactOf('footR', { hold: hold('ledge', o.at(-0.15, 1.2)) }, F)];
  const on = bodyPosition([...hands, ...feet], F);
  assert.ok(on.ok && !on.hang);
  assert.ok(hang.sol.armForce > on.sol.armForce * 1.5, `arms: hanging ${hang.sol.armForce.toFixed(2)}, feet on ${on.sol.armForce.toFixed(2)}`);
  const a = { pump: { handL: 0, handR: 0 } }, b = { pump: { handL: 0, handR: 0 } };
  for (let i = 0; i < 40; i++) {
    stepPump(a, hang.sol, 0.25);
    stepPump(b, on.sol, 0.25);
  }
  assert.ok(a.pump.handL > b.pump.handL + 0.05, `pump: hanging ${a.pump.handL.toFixed(2)}, feet on ${b.pump.handL.toFixed(2)}`);
  // footholds too far below him: they come off, he hangs
  const low = [contactOf('footL', { hold: hold('ledge', o.at(0.15, 0.1)) }, F), contactOf('footR', { hold: hold('ledge', o.at(-0.15, 0.1)) }, F)];
  const cut = bodyPosition([...hands, ...low], F);
  assert.ok(cut.ok && cut.hang && cut.cut?.length === 2, 'cut loose');
});

test('hanging, drawn: he swings under his hands, the swing dies away, never into the rock', () => {
  const o = face(25);
  const lean = (25 * Math.PI) / 180;
  const H = { spec: { lean, h: 4.5 }, holds: [], hash: new Map() };
  const cl = newClimber(H, { handL: hold('jug', o.at(0.25, 2.6)), handR: hold('jug', o.at(-0.25, 2.6)) });
  assert.ok(cl.body.ok && cl.body.hang);
  const rec = { origin: [5, 0, 5], spec: H.spec };
  const m = { onRock: { rec, frame: rockFrame(rec), cl } };
  const W = m.onRock.frame;
  const hm = W.toWorld([0, o.at(0, 2.6)[1], o.at(0, 2.6)[2]]);
  let maxOff = 0, lateOff = 0, minHead = Infinity;
  for (let i = 0; i < 300; i++) {
    const P = poseOf(m, 1 / 30);
    const off = Math.hypot(P.hips[0] - hm[0], P.hips[2] - hm[2]);
    maxOff = Math.max(maxOff, off);
    if (i > 240) lateOff = Math.max(lateOff, off);
    const hips = W.toLocal(P.hips);
    const tip = W.toLocal(add(P.hips, P.torso));
    const up = [tip[0] - hips[0], tip[1] - hips[1], tip[2] - hips[2]];
    minHead = Math.min(minHead, outOf(cl.F, add(hips, up, 0.75)), outOf(cl.F, add(hips, up, 0.6)), outOf(cl.F, hips));
  }
  assert.ok(maxOff > 0.05 && maxOff < 0.35, `a swing: ${maxOff.toFixed(2)} m`);
  assert.ok(lateOff < maxOff * 0.6, `dying away: ${lateOff.toFixed(2)} m`);
  assert.ok(minHead >= 0.05, `off the rock: ${minHead.toFixed(3)} m`);
});

test('a climber who comes off falls limp (a ragdoll), lands hurt by the height, lies a moment, gets up and goes again', () => {
  const sim = createSimulation({
    world: { size: [14, 9, 14], h: 0.2, ground: 'grass' },
    objects: [
      { type: 'climbRock', params: { kind: 'overhang', width: 4, height: 4.5, grade: 'easy', seed: 7 }, x: 7, z: 6 },
      { type: 'climber', params: { level: 'elite', rest: 2 }, x: 7, z: 8.5 },
    ],
    noFire: true,
  });
  const w = sim.world;
  const e = w.enemies.find((m) => m.climber);
  const h0 = e.health ?? 100;
  let let_go = false, fell = null, limpSeen = false, landed = null, air = 0, gotUp = false, again = false;
  while (w.time < 120) {
    sim.step(sim.dt);
    const C = e.onRock;
    // high enough, at a stance (not mid-move, not reading): his hands give, pumped out (as
    // ai/climbAI.js lets a pumped hand go). Only the pump set was not enough once the planner
    // (WP-GYM3) kept his feet on to the top: on good holds with his feet on, his forearms recover
    // below 1 before the check, and he topped out instead of coming off.
    if (!let_go && C && !C.fall && !C.topOut && !C.from && !C.reading && C.cl.com[1] > 2.78) {
      C.cl.pump.handL = C.cl.pump.handR = 1;
      C.cl.limbs.handL = C.cl.limbs.handR = null;
      let_go = true;
    }
    if (C?.fall && !C.fall.landed) {
      limpSeen ||= !!e.limp?.v;
      fell ??= { y: e.p[1], t: w.time };
      air++;
    }
    if (C?.fall?.landed && !landed) landed = { y: e.p[1], floor: C.fall.floor, from: e.climbFall?.from, health: e.health ?? 100, t: w.time };
    if (landed && e.climber.state === 'getUp') gotUp = true;
    if (gotUp && e.climber.state === 'climb') {
      again = true;
      break;
    }
  }
  assert.ok(let_go && fell, 'came off');
  assert.ok(limpSeen, 'limp as he falls (drawn as a ragdoll), with his speed');
  assert.ok(landed && Math.abs(landed.y - landed.floor) < 1e-6, 'landed on the ground');
  // through the air under gravity (~√(2h/g)), not put down at the foot at once
  const tf = landed.t - fell.t;
  assert.ok(air >= 3 && tf > 0.5 * Math.sqrt((2 * landed.from) / 9.81), `a fall through the air: ${air} steps, ${tf.toFixed(2)} s from ${landed.from.toFixed(1)} m`);
  assert.ok(landed.from > 1.5, `from ${landed.from?.toFixed(1)} m`);
  if (landed.from > 2) assert.ok(landed.health < h0, 'hurt by it');
  assert.ok(!e.dead, 'not killed');
  assert.ok(gotUp && !e.limp, 'up again');
  assert.ok(again, 'and climbing again');
});
