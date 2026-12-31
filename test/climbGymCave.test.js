// FEAT-306 (WP-GYMCAVE): the gym's 45° cave climbable. Before: its jugs were found as crimps or slopers (a lip's top
// judged against the world's up, on a face turned 45° out: models/climbRock.js extractHolds), no start stance held (the
// hands' grip facing out of the face as much as up: no hand held on it), and none of its routes reached the top (its
// moves spaced in height, 1.4 times a vertical wall's up the face; the feet 0.6 m below the hips in height and the
// planner's next foothold never tried). The rules for faces leaning out that far: src/files/rules/climbSteep.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { openScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { GYM_WALLS } from '../src/sim/climbGymLayout.js';
import { rockSpec } from '../src/models/climbRock.js';
import { readRoute, holdsOf, laneStart, startAIClimb, stepAIClimb } from '../src/ai/climbAI.js';
import { stancesOf } from '../src/ai/climbPlan.js';
import { newClimber, LIMBS, CLEAR, rockFrame } from '../src/ai/climb.js';
import { SKILLS, MAX_D } from '../src/sim/climbGym.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { jointReport } from '../src/operator/jointLimits.js';
import { climbIK } from '../src/render/enemies.js';
import STEEP from '../src/files/rules/climbSteep.json' with { type: 'json' };

const CAVE = GYM_WALLS.find((W) => W.id === 'cave');
const caveRec = () => ({ spec: rockSpec({ ...CAVE.p, surface: 'gym', depth: 0.3 }) });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// (how far a point is out from the face, along its normal)
const outOf = (S, p) => (p[2] - p[1] * Math.tan(S.lean)) * Math.cos(S.lean);

test('the cave: a 45° face, past the steep faces\' rule, its two routes', () => {
  const S = caveRec().spec;
  assert.equal(CAVE.p.lean, 45);
  assert.ok(CAVE.p.lean > STEEP.steep, `the cave (${CAVE.p.lean}°) a steep face (past ${STEEP.steep}°)`);
  assert.equal(S.routes.length, 2);
});

test('the cave\'s jugs found as jugs (or a ledge): none a crimp or a sloper, the start and top holds too', () => {
  const rec = caveRec();
  const S = rec.spec, H = holdsOf(rec);
  let n = 0;
  for (const f of S.features.filter((q) => q.type === 'jug')) {
    const near = H.holds.filter((h) => h.route === f.route && h.cls === 'up' && Math.abs(h.p[0] - f.u) < 0.15 && Math.abs(h.p[1] - f.v) < 0.1);
    assert.ok(near.length, `route ${f.route}: a hold at the jug at ${f.u}, ${f.v}`);
    assert.ok(near.every((h) => h.kind === 'jug' || h.kind === 'ledge'), `route ${f.route}: the jug at ${f.u}, ${f.v} found as ${near.map((h) => h.kind)}`);
    // (its grip facing up the face, as its lip's top does, not out of it: a hand holds on it)
    for (const h of near) assert.ok(h.n[1] > 0.45, `route ${f.route}: the jug at ${f.u}, ${f.v} faces up (${h.n.map((x) => x.toFixed(2))})`);
    n++;
  }
  assert.ok(n >= 6, `${n} jugs`);
});

test('the cave\'s routes: a start stance that holds, by every level that climbs them: the feet on the taped footholds, the body under the overhang', () => {
  const rec = caveRec();
  const S = rec.spec, H = holdsOf(rec);
  let n = 0;
  for (const rt of S.routes)
    for (const level of Object.keys(MAX_D)) {
      if (rt.d > MAX_D[level]) continue;
      const who = `cave ${rt.colour} (${rt.grade}) by a ${level}`;
      const st = laneStart({ skills: SKILLS[level], route: rt.id }, rec, { x: rt.u, ok: true });
      assert.ok(st, `${who}: four holds to start on`);
      assert.ok(st.handL.start && st.handR.start, `${who}: the hands on the taped start holds`);
      assert.ok(st.footL.p[1] < 0.45 && st.footR.p[1] < 0.45 && st.footL.route === rt.id && st.footR.route === rt.id, `${who}: the feet on the route's footholds by the floor`);
      const cl = newClimber(H, st, { level });
      assert.ok(cl.body.ok && !cl.body.cut && !cl.body.hang, `${who}: the stance holds him, feet on (${cl.body.why ?? ''})`);
      const d = outOf(S, cl.body.com);
      assert.ok(d >= CLEAR.hips - 1e-6 && d <= CLEAR.overhang[1] + 1e-6, `${who}: his hips out of the face, under it (${d.toFixed(2)} m)`);
      assert.ok(cl.body.com[1] < Math.min(st.handL.p[1], st.handR.p[1]), `${who}: his hips under his hands`);
      n++;
    }
  assert.ok(n >= 3, `${n} routes and levels`);
});

test('each of the cave\'s routes planned to its top by every level that climbs it: feet on all the way, each move within his reach', () => {
  const rec = caveRec();
  const S = rec.spec;
  let n = 0;
  for (const rt of S.routes)
    for (const level of Object.keys(MAX_D)) {
      if (rt.d > MAX_D[level]) continue;
      const who = `cave ${rt.colour} (${rt.grade}) by a ${level}`;
      const R = readRoute({ skills: SKILLS[level], route: rt.id }, rec, { x: rt.u, ok: true });
      assert.ok(R, `${who}: a start`);
      while (!R.done) R.step(1e9);
      const P = R.result;
      const hands = P.steps.filter((s) => s.limb.startsWith('hand')).map((s) => s.hold.p[1]);
      assert.ok(P.ok, `${who}: a way up (${P.why}; to ${Math.max(0, ...hands).toFixed(2)} m)`);
      assert.ok(Math.max(...hands) > S.h - 0.55, `${who}: a hand by the top`);
      assert.ok(P.steps.every((s) => s.hold.route == null || s.hold.route === rt.id), `${who}: on its own colour`);
      // (no foot cut loose to reach on: before, he hung off his hands on a side-pull and fell, pumped, on the next move)
      assert.ok(P.steps.every((s) => !s.cut), `${who}: his feet on (cut at move ${P.steps.findIndex((s) => s.cut) + 1})`);
      const D = newClimber(holdsOf(rec), P.start ? Object.fromEntries(LIMBS.map((l) => [l, P.start[l]?.hold])) : null, { level }).dims;
      const st = stancesOf(P);
      P.steps.forEach((s, i) => {
        for (const l of LIMBS) {
          const a = st[i][l];
          if (!a?.hold) continue;
          const sd = l.endsWith('L') ? -1 : 1;
          const hand = l.startsWith('hand');
          const root = hand ? [s.com[0] + s.up[0] * D.shoulderUp + sd * D.shoulderW, s.com[1] + s.up[1] * D.shoulderUp, s.com[2] + s.up[2] * D.shoulderUp] : [s.com[0] + sd * D.hipW, s.com[1], s.com[2]];
          assert.ok(dist(root, a.hold.p) <= (hand ? D.arm : D.leg) + 0.05, `${who} move ${i + 1}: ${l} in reach (${dist(root, a.hold.p).toFixed(2)} m)`);
        }
        assert.ok(outOf(S, s.com) >= CLEAR.hips - 1e-6, `${who} move ${i + 1}: his hips out of the face`);
      });
      n++;
    }
  assert.ok(n >= 3, `${n} routes and levels`);
});

/** The sculpted operator in node (as test/climbGymBodies.test.js). */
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

test('the cave climbed in the gym: each route to its top hold by every level that climbs it, every joint within its range, nobody in the wall or under the floor', () => {
  const sc = openScenario('crag');
  const zd = sc.zones.climbGym;
  for (const ob of zd.objects) if (ob.type === 'climbGym') ob.params = { ...ob.params, members: 0 };
  const sim = createSimulation({ world: zd.world, objects: zd.objects, weather: { ...sc.weather, ...zd.weather }, noFire: true });
  sim.step(sim.dt);
  const caves = sim.world.climbRocks.filter((r) => r.spec.surface === 'gym' && Math.abs((r.spec.lean * 180) / Math.PI - CAVE.p.lean) < 0.5 && r.spec.routes?.length === CAVE.p.routes);
  assert.equal(caves.length, 1, 'the gym\'s cave');
  const rec = caves[0], S = rec.spec, W = rockFrame(rec);
  const f = figure();
  const v = new THREE.Vector3();
  let sends = 0, climbs = 0, frames = 0, pen = 0, below = 0;
  const over = {};
  for (const rt of S.routes)
    for (const level of Object.keys(MAX_D)) {
      if (rt.d > MAX_D[level]) continue;
      climbs++;
      const who = `cave ${rt.colour} (${rt.grade}) by a ${level}`;
      const e = { p: W.toWorld([rt.u, 0, 0.8]), yaw: 0, side: 'neutral', civilian: true, health: 100, skills: SKILLS[level], route: rt.id, name: 'test' };
      const lane = { x: rt.u, ok: true };
      const R = readRoute(e, rec, lane);
      while (R && !R.step(1e9));
      assert.ok(startAIClimb(e, rec, lane, 0, R?.result), `${who}: started`);
      let t = 0, r = null, k = 0;
      while (t < 90) {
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
        const F = C.cl.F, base = W.toWorld([0, 0, 0])[1];
        for (const b of BONES) {
          f.bones[b].getWorldPosition(v);
          const q = W.toLocal([v.x, v.y, v.z]);
          below = Math.max(below, base - v.y);
          if (Math.abs(q[0]) > S.w / 2 || q[1] < 0 || q[1] > S.h) continue;
          pen = Math.max(pen, -(q[2] * F.N[2] + q[1] * F.N[1]));
        }
      }
      assert.equal(r, 'topHold', `${who}: to the top hold (${r} after ${t.toFixed(1)} s)`);
      sends++;
    }
  assert.ok(climbs >= 3 && sends === climbs && frames > 100, `${sends} of ${climbs} sent, ${frames} frames`);
  for (const [j, x] of Object.entries(over)) assert.ok(x < (j.startsWith('shoulder') ? 1 : 0.5), `${j}: ${x.toFixed(1)}° past its range`);
  assert.ok(pen < 0.03, `no bone in the wall: ${(pen * 100).toFixed(1)} cm`);
  assert.ok(below < 0.02, `none under the floor: ${(below * 100).toFixed(1)} cm`);
});
