import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rockSpec, extractHolds } from '../src/models/climbRock.js';
import { surfaceNets, rockFaceMesh } from '../src/render/climbRock.js';
import { startHolds, nextMove, climbLevel, handAllows, rockFrame } from '../src/walk/rockClimb.js';
import { newClimber, settle } from '../src/ai/climb.js';

test('surface nets: a sphere meshed closely, its triangles facing out', () => {
  const s = surfaceNets((x, y, z) => Math.hypot(x, y, z) - 0.5, (i, j, k) => [-1 + i * 0.1, -1 + j * 0.1, -1 + k * 0.1], 21, 21, 21);
  const P = s.positions, I = s.indices;
  let out = 0;
  for (let v = 0; v < P.length; v += 3) assert.ok(Math.abs(Math.hypot(P[v], P[v + 1], P[v + 2]) - 0.5) < 0.012);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const w = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[0] * P[a] + n[1] * P[a + 1] + n[2] * P[a + 2] > 0) out++;
  }
  assert.equal(out, I.length / 3, 'all facing out');
});

test("a rock's face meshed: the holds stand out of it", () => {
  const S = rockSpec({ lean: 0, width: 1, height: 1, features: [{ type: 'jug', u: 0, v: 0.5 }] });
  const m = rockFaceMesh(S, 0.02);
  let maxOut = 0;
  for (let v = 0; v < m.positions.length; v += 3) if (Math.abs(m.positions[v]) < 0.08 && Math.abs(m.positions[v + 1] - 0.5) < 0.05) maxOut = Math.max(maxOut, m.positions[v + 2]);
  assert.ok(maxOut > 0.035, `the jug out of the face: ${maxOut.toFixed(3)} m`);
  assert.ok(m.indices.length > 1000);
});

test('your level and what your hands may take, from your skills', () => {
  const all = () => true;
  const only = (...acts) => (a) => acts.includes(a);
  assert.equal(climbLevel(only()), null, 'not learnt: you cannot');
  assert.equal(climbLevel(only('rockClimb')), 'regular');
  assert.equal(climbLevel(only('rockClimb', 'crimp')), 'veteran');
  assert.equal(climbLevel(all), 'elite');
  const crimp = { kind: 'crimp' }, jug = { kind: 'jug' };
  assert.equal(handAllows(only('rockClimb'))(crimp, 'handL'), false);
  assert.equal(handAllows(only('rockClimb'))(crimp, 'footL'), true, 'a foot on a crimp: anyone');
  assert.equal(handAllows(only('rockClimb'))(jug, 'handL'), true);
});

test('on from the foot of the face, and up it with W (each limb in turn): hands, then feet', () => {
  const S = rockSpec({ kind: 'cliff', width: 3, height: 5, grade: 'easy', seed: 4 });
  const H = extractHolds(S);
  const st = startHolds(H, [0, 0, 0]);
  assert.ok(st.handL && st.handR && st.footL && st.footR);
  assert.ok(st.handL.p[1] > 1.3 && st.footL.p[1] < 1, 'hands up, feet low');
  const cl = newClimber(H, st);
  const y0 = cl.com[1];
  const moved = [];
  for (let i = 0; i < 10; i++) {
    const m = nextMove(cl, [0, 1, 0], () => true);
    if (!m) break;
    cl.limbs[m.limb] = { hold: m.hold };
    moved.push(m.limb);
    const b = settle(cl);
    assert.ok(b.ok);
  }
  assert.ok(moved.some((l) => l.startsWith('hand')) && moved.some((l) => l.startsWith('foot')), `both: ${moved.join(' ')}`);
  assert.ok(cl.com[1] > y0 + 0.6, 'up');
  // on an overhang the start holds are found on its face (further out higher up)
  const O = rockSpec({ kind: 'overhang', width: 3, height: 4, grade: 'easy', seed: 2 });
  const so = startHolds(extractHolds(O), [0, 0, 0]);
  assert.ok(so.handL && so.handL.p[2] > 0.5, 'a hand hold out on the overhang');
});

test("the rock's frame: local and world, turned", () => {
  const f = rockFrame({ origin: [10, 1, 5], R: [0, 0, 1, 0, 1, 0, -1, 0, 0] });
  const w = f.toWorld([1, 2, 3]);
  assert.deepEqual(w, [13, 3, 4]);
  assert.deepEqual(f.toLocal(w).map((v) => +v.toFixed(9)), [1, 2, 3]);
});

