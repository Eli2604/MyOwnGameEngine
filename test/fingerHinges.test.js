// The fingers bend as a man's do (WP-HANDS3, FEAT-284). The user, 2026-12-25: "the issue is not boxing position, the
// issue is the fingers are messed up (unreal way of how they are bended)". Each joint turns on its own hinge, square to
// its bone and along the knuckles' line (one axis for the whole digit turned the right index, sculpted along the trigger
// 28° out of the hand's plane, and the thumb sideways as they curled), within a man's range (a finger's knuckle 0–90°, its
// middle joint 0–100°, its last 0–80°, none past straight), the last joint 2/3 of the middle one, a fist's fingers
// closing toward the wrist's thumb side, and no finger crossing its neighbour in any pose or grip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { normalizeDetail, poseCurl, poseOppose, gripOnMesh, digitPoints, HAND_POSES } from '../src/rig/rigDetail.js';

const HUMAN = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human;
const D = normalizeDetail(HUMAN);
const FINGERS = ['index', 'middle', 'ring', 'little'];
const DEG = Math.PI / 180;
// (a man's ranges, rad: the knuckle, the middle joint, the last; the thumb's base, its knuckle, its last)
const MAN = { finger: [[0, 90], [0, 100], [0, 80]], thumb: [[-20, 45], [0, 60], [0, 80]] };
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => a.map((x) => x / (Math.hypot(...a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const knuckleLine = (s) => unit(sub(D.digits['little' + s].joints[0].at, D.digits['index' + s].joints[0].at));

/** A digit posed as operator/figureDetail.js turns its bones (its root swung about axis2 first, then each joint on its own hinge): its points and each joint's hinge, in the bind frame. */
function posed(id, curl, swing) {
  const d = D.digits[id], W = new THREE.Matrix4(), m = new THREE.Matrix4(), P = [], axes = [];
  let prev = null;
  d.joints.forEach((j, k) => {
    W.multiply(m.makeTranslation(...(prev ? sub(j.at, prev) : j.at)));
    if (!k && d.axis2 && swing) W.multiply(m.makeRotationAxis(new THREE.Vector3(...d.axis2), swing));
    axes.push(new THREE.Vector3(...d.axes[k]).transformDirection(W).toArray());
    W.multiply(m.makeRotationAxis(new THREE.Vector3(...d.axes[k]), curl[k] - d.bind[k]));
    P.push(new THREE.Vector3().setFromMatrixPosition(W).toArray());
    prev = j.at;
  });
  P.push(new THREE.Vector3(...sub(d.tip, prev)).applyMatrix4(W).toArray());
  return { P, axes };
}
/** The nearest two segments come (m). */
function segGap(p1, q1, p2, q2) {
  let best = Infinity;
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 12; j++) {
      const a = p1.map((x, k) => x + ((q1[k] - x) * i) / 12), b = p2.map((x, k) => x + ((q2[k] - x) * j) / 12);
      best = Math.min(best, Math.hypot(...sub(a, b)));
    }
  return best;
}
/** A handle (a cylinder's points, r) across a hand's fingers where their middle joints come in a fist: as figureDetail.js warmGripSolve. */
function handle(s, r) {
  const ids = FINGERS.map((f) => f + s), c = [0, 0, 0];
  for (const id of ids) {
    const d = D.digits[id], P = digitPoints(d, poseCurl(D, 'fist', id, { raw: true }));
    for (let k = 0; k < 3; k++) c[k] += (P[1][k] + d.joints[0].at[k]) / 2 / ids.length;
  }
  const ax = knuckleLine(s), u = unit(cross(ax, [0, 1, 0])), v = cross(ax, u), pts = [];
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 24; j++) {
      const t = (i / 15 - 0.5) * 0.12, a = (j / 24) * Math.PI * 2;
      for (let k = 0; k < 3; k++) pts.push(c[k] + ax[k] * t + (u[k] * Math.cos(a) + v[k] * Math.sin(a)) * r);
    }
  return new Float32Array(pts);
}
/** Every pose and grip the hands take: the rig's poses, a handle's grip by its radius (a knife's, a carried thing's, thick), the rifle's grip as sculpted, and grips solved on a handle's mesh. → [{ name, s, curl: { id: [rad] }, swing: { id: rad } }]. */
function allPoses() {
  const out = [];
  for (const s of ['R', 'L']) {
    const ids = Object.keys(D.digits).filter((id) => D.digits[id].parent === 'hand' + s);
    const each = (name, f, g = (id) => poseOppose(D, name, id)) => out.push({ name, s, curl: Object.fromEntries(ids.map((id) => [id, f(id)])), swing: Object.fromEntries(ids.map((id) => [id, g(id)])) });
    for (const p of Object.keys(D.poses)) each(p, (id) => poseCurl(D, p, id, { raw: true }));
    for (const r of [0.008, 0.012, 0.02, 0.035]) each(`grip r ${r * 1000} mm`, (id) => poseCurl(D, 'grip', id, { raw: true, radius: r }), (id) => poseOppose(D, 'grip', id));
    each('the rifle\'s grip', (id) => poseCurl(D, 'grip', id, { raw: true, bindGrip: true }), () => 0);
    for (const r of [0.012, 0.016, 0.025]) {
      const sol = gripOnMesh(D, ids, handle(s, r));
      each(`closed on a ${r * 2000} mm handle`, (id) => sol[id].curl, () => 0);
    }
  }
  return out;
}
const POSES = allPoses();

test('the hand poses are all in the rig (fist, relaxed, open, point, pinch, grip, crimp)', () => {
  for (const p of HAND_POSES) assert.ok(D.poses[p], p);
});

test('each joint turns on its own hinge: square to its bone (the knuckle oblique by its converge only), along the knuckles\' line', () => {
  for (const [id, d] of Object.entries(D.digits)) {
    if (d.kind === 'toe') continue;
    const P = [...d.joints.map((j) => j.at), d.tip];
    d.axes.forEach((a, k) => {
      const b = unit(sub(P[k + 1], P[k])), off = Math.abs(dot(a, b));
      const may = (k === 0 && d.converge ? Math.sin(d.converge) : 0) + 0.01;
      assert.ok(off <= may, `${id} joint ${k + 1}: its hinge ${(Math.asin(off) / DEG).toFixed(1)}° off square to its bone`);
    });
  }
  // (posed open, each finger's hinges within 15° of the knuckles' line: the right index's too, swung in from the trigger)
  for (const s of ['R', 'L']) {
    const kl = knuckleLine(s);
    for (const f of FINGERS) {
      const id = f + s, { axes } = posed(id, poseCurl(D, 'open', id, { raw: true }), poseOppose(D, 'open', id));
      axes.forEach((a, k) => {
        const ang = Math.acos(Math.min(1, Math.abs(dot(unit(a), kl)))) / DEG;
        assert.ok(ang < 15, `${id} joint ${k + 1}: its hinge ${ang.toFixed(0)}° off the knuckles' line`);
      });
    }
  }
});

test('every pose and grip within a man\'s range a joint (a finger 0–90 / 0–100 / 0–80°, none past straight; the thumb −20–45 / 0–60 / 0–80°)', () => {
  for (const [id, d] of Object.entries(D.digits)) {
    if (d.kind === 'toe') continue;
    const man = MAN[d.kind];
    d.min.forEach((v, k) => assert.ok(v >= man[k][0] * DEG - 1e-3 && d.max[k] <= man[k][1] * DEG + 1e-3, `${id} joint ${k + 1}: its range ${(v / DEG).toFixed(0)}–${(d.max[k] / DEG).toFixed(0)}°`));
  }
  let n = 0;
  for (const { name, s, curl } of POSES)
    for (const [id, c] of Object.entries(curl)) {
      const man = MAN[D.digits[id].kind];
      c.forEach((v, k) => {
        n++;
        assert.ok(v >= man[k][0] * DEG - 1e-3 && v <= man[k][1] * DEG + 1e-3, `${name} (${s}): ${id} joint ${k + 1} at ${(v / DEG).toFixed(0)}°`);
      });
    }
  assert.ok(n > 400, `${n} joints checked`);
});

test('a finger\'s last joint follows its middle one (2/3) in the poses (a crimp\'s and a grip\'s are their own)', () => {
  for (const [p, P] of Object.entries(D.poses)) {
    if (P.grip || P.uncouple) continue;
    for (const s of ['R', 'L'])
      for (const f of FINGERS) {
        const id = f + s, c = poseCurl(D, p, id, { raw: true });
        assert.ok(Math.abs(c[2] - D.digits[id].couple * c[1]) < 1e-6 && D.digits[id].couple > 0.6 && D.digits[id].couple < 0.75, `${p}: ${id} ${c.map((x) => (x / DEG).toFixed(0)).join(' / ')}°`);
      }
  }
});

test('a finger bends in one plane: no sideways twist as it curls, in any pose or grip', () => {
  for (const { name, s, curl, swing } of POSES)
    for (const f of FINGERS) {
      const id = f + s, { P } = posed(id, curl[id], swing[id]);
      const b = [0, 1, 2].map((k) => unit(sub(P[k + 1], P[k])));
      // (the middle and the last bones in the plane of the middle joint's hinge: their hinges one line)
      const n = cross(b[1], b[2]);
      if (Math.hypot(...n) < 0.05) continue;
      const off = Math.abs(dot(unit(n), unit(cross(b[0], b[1]))));
      if (Math.hypot(...cross(b[0], b[1])) < 0.05) continue;
      assert.ok(off > Math.cos(6 * DEG), `${name} (${s}): ${id} twisted ${(Math.acos(Math.min(1, off)) / DEG).toFixed(1)}° between its joints`);
    }
});

test('no finger crosses its neighbour in any pose or grip; a fist\'s fingertips close in a row toward the thumb\'s side', () => {
  for (const { name, s, curl, swing } of POSES) {
    const kl = knuckleLine(s), o = D.digits['index' + s].joints[0].at;
    const F = FINGERS.map((f) => posed(f + s, curl[f + s], swing[f + s]).P);
    for (let i = 0; i < 3; i++) {
      let g = Infinity;
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) g = Math.min(g, segGap(F[i][a], F[i][a + 1], F[i + 1][b], F[i + 1][b + 1]) / (D.digits[FINGERS[i] + s].joints[a].r + D.digits[FINGERS[i + 1] + s].joints[b].r));
      assert.ok(g > 0.8, `${name} (${s}): ${FINGERS[i]} into ${FINGERS[i + 1]} (${g.toFixed(2)} of their radii apart)`);
    }
    const tips = F.map((P) => dot(sub(P[3], o), kl));
    for (let i = 0; i < 3; i++) assert.ok(tips[i + 1] > tips[i] + 0.005, `${name} (${s}): the ${FINGERS[i + 1]}'s tip not beyond the ${FINGERS[i]}'s along the knuckles (${tips.map((t) => (t * 100).toFixed(1)).join(' / ')} cm)`);
  }
  for (const s of ['R', 'L']) {
    const kl = knuckleLine(s), span = (P) => dot(sub(P.at(-1), P[0]), kl);
    const knuckles = FINGERS.map((f) => D.digits[f + s].joints[0].at);
    const fist = FINGERS.map((f) => posed(f + s, poseCurl(D, 'fist', f + s, { raw: true }), poseOppose(D, 'fist', f + s)).P[3]);
    assert.ok(span(fist) < span(knuckles) - 0.002, `${s}: the fist's tips ${(span(fist) * 100).toFixed(1)} cm across against the knuckles' ${(span(knuckles) * 100).toFixed(1)}`);
  }
});
