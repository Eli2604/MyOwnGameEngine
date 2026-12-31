// FEAT-306 (WP-GYMCAVE, round 304; the user's answers 379a "Fix it next" and 379b "Bring slopers back"): the 45° cave
// climbed out to its lip (its jugs read as jugs, a start stance that holds: round 212's work, kept), and round slopers back on
// the gym's steep walls (the 16° lead wall, the 25° overhang, the 45° cave, the 40° board) with climbers able to hold them:
// a sloper's top judged against the face's up (models/climbRock.js extractHolds), set by a share per wall angle
// (gymRoutes, src/files/rules/climbSteep.json sloper), held by friction × body tension × the hand's contact angle × a
// straight arm (ai/climb.js sloperHold): only with his hips in and his arm straight below it. The rest of the set is as
// WP-GYM3 set it (the user accepted it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { openScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { GYM_WALLS } from '../src/sim/climbGymLayout.js';
import { rockSpec, faceFrame, sloperShare, SLOPER } from '../src/models/climbRock.js';
import { readRoute, holdsOf, laneStart, startAIClimb, stepAIClimb } from '../src/ai/climbAI.js';
import { newClimber, contactOf, bodyPosition, sloperHold, rockFrame, BODY, CLEAR } from '../src/ai/climb.js';
import { SKILLS, MAX_D } from '../src/sim/climbGym.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { jointReport } from '../src/operator/jointLimits.js';
import { climbIK } from '../src/render/enemies.js';

const wall = (id) => GYM_WALLS.find((W) => W.id === id);
const recOf = (W) => ({ spec: rockSpec({ ...W.p, surface: 'gym', depth: 0.3 }) });
const STEEP_WALLS = GYM_WALLS.filter((W) => W.p.lean > SLOPER.from);
const outOf = (S, p) => (p[2] - p[1] * Math.tan(S.lean)) * Math.cos(S.lean);
/** The lowest level the gym sends up a route of difficulty d. */
const levelFor = (d) => Object.keys(MAX_D).find((l) => d <= MAX_D[l]);
/** The sloper hold found for a sloper feature (its route's, up, near it across and up the face). */
const holdAt = (H, f) => H.holds.find((h) => h.kind === 'sloper' && h.route === f.route && Math.abs(h.p[0] - f.u) < 0.2 && Math.abs(h.p[1] - f.v) < 0.2);

test('the steep walls: the cave, the board, the overhang and the lead wall lean past the sloper rule; the rest do not', () => {
  for (const id of ['lead', 'overhang', 'cave', 'board']) assert.ok(STEEP_WALLS.some((W) => W.id === id), `${id} past ${SLOPER.from}°`);
  for (const id of ['slab', 'vertical', 'comp', 'auto', 'topRope']) assert.ok(!STEEP_WALLS.some((W) => W.id === id), `${id} not`);
  // (the share by the wall's angle: fewer the steeper, the rules' points)
  for (const [lean, k] of SLOPER.share) assert.ok(Math.abs(sloperShare(lean) - k) < 1e-9, `share at ${lean}°`);
  assert.ok(sloperShare(16) >= sloperShare(25) && sloperShare(25) >= sloperShare(45), 'fewer slopers the steeper');
});

test('the cave\'s jugs read as jugs (their shape in the face\'s frame, not the world\'s up)', () => {
  const rec = recOf(wall('cave'));
  const S = rec.spec, H = holdsOf(rec);
  let n = 0;
  for (const f of S.features.filter((q) => q.type === 'jug')) {
    const near = H.holds.filter((h) => h.route === f.route && h.cls === 'up' && Math.abs(h.p[0] - f.u) < 0.15 && Math.abs(h.p[1] - f.v) < 0.1);
    assert.ok(near.length && near.every((h) => h.kind === 'jug' || h.kind === 'ledge'), `the jug at ${f.u}, ${f.v}: ${near.map((h) => h.kind)}`);
    n++;
  }
  assert.ok(n >= 6, `${n} jugs`);
});

test('the steep walls carry slopers by the rules\' share, each found as a sloper facing up the face; the start and top holds are none', () => {
  let slopers = 0, eligible = 0, expected = 0;
  for (const W of STEEP_WALLS) {
    const rec = recOf(W);
    const S = rec.spec, H = holdsOf(rec), F = faceFrame(S.lean, S);
    const hands = S.features.filter((f) => f.route != null && !f.start && !f.top && f.v >= 1.0 && !(f.type === 'ledge' && f.size < 0.4));
    eligible += hands.length;
    for (const f of hands) expected += sloperShare(W.p.lean) * (SLOPER.byGrade[S.routes[f.route].d] ?? 1);
    for (const f of S.features.filter((q) => q.type === 'sloper')) {
      assert.ok(!f.start && !f.top, `${W.id}: a sloper not a start or top hold`);
      const h = holdAt(H, f);
      assert.ok(h, `${W.id}: the sloper at ${f.u}, ${f.v} found as a sloper`);
      assert.ok(h.n[1] * F.U[1] + h.n[2] * F.U[2] > 0.5, `${W.id}: the sloper at ${f.u}, ${f.v} faces up the face`);
      slopers++;
    }
  }
  assert.ok(slopers >= 3, `${slopers} slopers on the steep walls`);
  assert.ok(slopers >= expected * 0.4 && slopers <= expected * 2.2 + 2, `${slopers} slopers of ${eligible} hand holds, ${expected.toFixed(1)} by the share`);
});

test('a sloper on the 25° overhang holds with the hips in and the arm straight below it, slips with the hips out', () => {
  const rec = recOf(wall('overhang'));
  const S = rec.spec, H = holdsOf(rec), F = faceFrame(S.lean, S);
  const sl = H.holds.filter((h) => h.kind === 'sloper');
  assert.ok(sl.length, 'a sloper on the overhang');
  let held = 0;
  for (const h of sl) {
    const limb = h.p[0] >= 0 ? 'handR' : 'handL';
    const c = contactOf(limb, { hold: h }, F, { level: 'regular' });
    // (his shoulder straight below it up the face, d out from the face: hips in, then out)
    const shoulder = (d) => {
      const along = Math.sqrt(Math.max(0, (BODY.arm * 0.97) ** 2 - (d - outOf(S, h.p)) ** 2));
      return [h.p[0] - F.U[0] * along + F.N[0] * (d - outOf(S, h.p)), h.p[1] - F.U[1] * along + F.N[1] * (d - outOf(S, h.p)), h.p[2] - F.U[2] * along + F.N[2] * (d - outOf(S, h.p))];
    };
    const gIn = sloperHold(c, shoulder(CLEAR.overhang[0]), CLEAR.overhang[0], true, F);
    const gOut = sloperHold(c, shoulder(CLEAR.overhang[1]), CLEAR.overhang[1], true, F);
    const gOff = sloperHold(c, shoulder(CLEAR.overhang[0]), CLEAR.overhang[0], false, F);
    assert.ok(gIn >= 0.8, `the sloper at ${h.p.map((x) => x.toFixed(2))}: hips in, ${gIn.toFixed(2)} of its grip`);
    assert.ok(gOut <= 0.5 && gOut < gIn / 2, `hips out, ${gOut.toFixed(2)} of its grip (in: ${gIn.toFixed(2)})`);
    assert.ok(gOff < gIn, `feet off, ${gOff.toFixed(2)}`);
    // (a stance on it with the other hand and both feet: his body found with the hips in holds it, its grip near full;
    // with the hips held out it is far less)
    const other = H.holds.filter((q) => q !== h && q.kind !== 'sloper' && Math.abs(q.p[1] - h.p[1]) < 0.3 && (q.p[0] - h.p[0]) * (limb === 'handR' ? -1 : 1) > 0.15 && Math.abs(q.p[0] - h.p[0]) < 0.6)[0];
    const feet = H.holds.filter((q) => q.foot && h.p[1] - q.p[1] > 1.1 && h.p[1] - q.p[1] < 1.6 && Math.abs(q.p[0] - h.p[0]) < 0.6).sort((a, b) => a.p[0] - b.p[0]);
    if (!other || feet.length < 2) continue;
    const hands = { [limb]: { hold: h }, [limb === 'handR' ? 'handL' : 'handR']: { hold: other } };
    const limbs = { ...hands, footL: { hold: feet[0] }, footR: { hold: feet[feet.length - 1] } };
    const cs = Object.entries(limbs).map(([l, a]) => contactOf(l, a, F, { level: 'regular' }));
    const bIn = bodyPosition(cs, F, { dRange: [0.2, SLOPER.hipsIn] });
    const bOut = bodyPosition(cs, F, { dRange: [SLOPER.hipsOut - 0.02, SLOPER.hipsOut + 0.01], cut: false });
    if (!bIn.ok) continue;
    held++;
    assert.ok(bIn.slopers?.[limb] >= 0.8, `hips in: ${bIn.slopers?.[limb]}`);
    if (bOut.ok) assert.ok(bOut.slopers[limb] < bIn.slopers[limb] / 2, `hips out: ${bOut.slopers[limb]} of the grip`);
  }
  assert.ok(held >= 1, `${held} of ${sl.length} slopers held in a stance with the hips in`);
});

test('on faces up to the rule\'s angle a sloper\'s grip is not changed', () => {
  const rec = recOf(wall('vertical'));
  const S = rec.spec, H = holdsOf(rec), F = faceFrame(S.lean, S);
  const h = H.holds.find((q) => q.kind === 'sloper') ?? { p: [0, 2, 0], n: [0, 0.7, 0.7], kind: 'sloper' };
  const c = contactOf('handR', { hold: h }, F, { level: 'regular' });
  assert.equal(sloperHold(c, [h.p[0], h.p[1] - 0.7, h.p[2] + 0.45], 0.45, false, F), 1);
});

test('the steep walls\' routes planned to the top by every level that climbs them; a hand moved onto a sloper holds it', () => {
  let n = 0, onSloper = 0;
  for (const W of STEEP_WALLS) {
    const rec = recOf(W);
    const S = rec.spec;
    for (const rt of S.routes)
      for (const level of Object.keys(MAX_D)) {
        if (rt.d > MAX_D[level]) continue;
        const who = `${W.id} ${rt.colour} (${rt.grade}) by a ${level}`;
        const R = readRoute({ skills: SKILLS[level], route: rt.id }, rec, { x: rt.u, ok: true });
        assert.ok(R, `${who}: a start`);
        while (!R.done) R.step(1e9);
        const P = R.result;
        const hands = P.steps.filter((s) => s.limb.startsWith('hand')).map((s) => s.hold.p[1]);
        assert.ok(P.ok, `${who}: a way up (${P.why}; to ${Math.max(0, ...hands).toFixed(2)} m)`);
        for (const [i, s] of P.steps.entries()) {
          if (!s.limb.startsWith('hand') || s.hold.kind !== 'sloper') continue;
          onSloper++;
          const g = s.slopers?.[s.limb];
          assert.ok(g >= 0.5, `${who} move ${i + 1}: the sloper held (${g} of its grip)`);
          assert.ok(outOf(S, s.com) <= SLOPER.hipsOut + 1e-6, `${who} move ${i + 1}: his hips in (${outOf(S, s.com).toFixed(2)} m)`);
        }
        n++;
      }
  }
  assert.ok(n >= 10, `${n} routes and levels`);
  assert.ok(onSloper >= 1, `${onSloper} sloper moves planned on the steep walls`);
});

/** The sculpted operator in node (as test/climbGymCave.test.js). */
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
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
/** Seconds a climber has to get from the cave's start holds to its lip (the top hold). */
const CAVE_T = 90;

test(`in the gym: a climber starts on the cave's start holds and reaches its lip within ${CAVE_T} s; the overhang's routes too, slopers and all; every joint within its range, nobody in the wall`, () => {
  const sc = openScenario('crag');
  const zd = sc.zones.climbGym;
  for (const ob of zd.objects) if (ob.type === 'climbGym') ob.params = { ...ob.params, members: 0 };
  const sim = createSimulation({ world: zd.world, objects: zd.objects, weather: { ...sc.weather, ...zd.weather }, noFire: true });
  sim.step(sim.dt);
  const find = (W) => sim.world.climbRocks.filter((r) => r.spec.surface === 'gym' && Math.abs((r.spec.lean * 180) / Math.PI - W.p.lean) < 0.5 && r.spec.routes?.length === W.p.routes && Math.abs(r.spec.h - W.p.height) < 0.01);
  const f = figure();
  const v = new THREE.Vector3();
  const over = {};
  let frames = 0, pen = 0, sends = 0, climbs = 0;
  for (const id of ['cave', 'overhang']) {
    const rs = find(wall(id));
    assert.equal(rs.length, 1, `the gym's ${id}`);
    const rec = rs[0], S = rec.spec, W = rockFrame(rec);
    for (const rt of S.routes) {
      const level = levelFor(rt.d);
      if (!level) continue;
      climbs++;
      const who = `${id} ${rt.colour} (${rt.grade}) by a ${level}`;
      const e = { p: W.toWorld([rt.u, 0, 0.8]), yaw: 0, side: 'neutral', civilian: true, health: 100, skills: SKILLS[level], route: rt.id, name: 'test' };
      const lane = { x: rt.u, ok: true };
      const st = laneStart(e, rec, lane);
      assert.ok(st?.handL?.start && st?.handR?.start, `${who}: the hands on the taped start holds`);
      const cl = newClimber(holdsOf(rec), st, { level });
      assert.ok(cl.body.ok && !cl.body.hang, `${who}: the start stance holds him, feet on`);
      const R = readRoute(e, rec, lane);
      while (R && !R.step(1e9));
      assert.ok(startAIClimb(e, rec, lane, 0, R?.result), `${who}: started`);
      let t = 0, r = null, k = 0;
      while (t < CAVE_T) {
        r = stepAIClimb(e, 0.1);
        t += 0.1;
        if (r !== 'climbing' || !e.onRock) break;
        const C = e.onRock;
        if (!C.pose || C.fall || k++ % 2) continue;
        f.group.position.set(e.p[0], e.p[1], e.p[2]);
        f.group.rotation.set(0, e.yaw ?? 0, 0);
        f.setIKPose(climbIK(C.pose));
        f.update(1 / 30);
        f.group.updateMatrixWorld(true);
        frames++;
        const J = jointReport(f.bones);
        for (const s of ['L', 'R'])
          for (const [j, keys] of [['knee', ['over', 'side']], ['elbow', ['over', 'side']], ['ankle', ['over', 'rollOver']], ['wrist', ['over', 'twistOver']], ['shoulder', ['over', 'twistOver']], ['hip', ['over', 'twistOver']]])
            for (const q of keys) over[`${j} ${q}`] = Math.max(over[`${j} ${q}`] ?? 0, J[j + s][q]);
        const F = C.cl.F;
        for (const b of BONES) {
          f.bones[b].getWorldPosition(v);
          const q = W.toLocal([v.x, v.y, v.z]);
          if (Math.abs(q[0]) > S.w / 2 || q[1] < 0 || q[1] > S.h) continue;
          pen = Math.max(pen, -(q[2] * F.N[2] + q[1] * F.N[1]));
        }
      }
      assert.equal(r, 'topHold', `${who}: to the lip's top hold within ${CAVE_T} s (${r} after ${t.toFixed(1)} s)`);
      sends++;
    }
  }
  assert.ok(climbs >= 4 && sends === climbs && frames > 100, `${sends} of ${climbs} sent, ${frames} frames`);
  for (const [j, x] of Object.entries(over)) assert.ok(x < (j.startsWith('shoulder') ? 1 : 0.5), `${j}: ${x.toFixed(1)}° past its range`);
  assert.ok(pen < 0.03, `no bone in the wall: ${(pen * 100).toFixed(1)} cm`);
});
