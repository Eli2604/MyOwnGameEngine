import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { Crew, ratlineAt } from '../src/ai/crews/crew.js';

/*
 * FEAT-241 (1): the topmen on the ratlines (ai/crews/crew.js climbPose, ratlinePose; render/frigateCrew.js ik): his
 * hands and feet on the rungs as they are drawn (R.y0 and every R.spacing up, render/frigate.js), his left hand on
 * his left on both sides of her, his elbows and knees bent out to his own sides.
 */

const DT = 1 / 30;
const ENV = { wind: { speed: 6, dir: 180 }, floor: () => -10, near: false };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The distance from q to the nearest rung of R as drawn (a straight piece between each pair of neighbouring shrouds). */
function toRung(L, R, q) {
  const k = Math.round((q[1] - R.y0) / R.spacing);
  if (k < 0 || k >= R.rungs) return Infinity;
  const y = R.y0 + k * R.spacing;
  // (the rung's point under him: the shrouds stand along her length, so across it by x)
  const a = ratlineAt(L, R, 0, y), b = ratlineAt(L, R, 1, y);
  const p = ratlineAt(L, R, (q[0] - a[0]) / (b[0] - a[0]), y);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** The topmen of sails set on both sides and all three masts, every frame they are on the ratlines. */
function climbs() {
  const ship = new Frigate({});
  const crew = new Crew(ship, { size: 60, seed: 5, pace: 1 });
  for (let k = 0; k < 60; k++) {
    crew.step(DT);
    ship.step(DT, ENV);
  }
  for (const s of ['mainTopsail', 'foreTopsail', 'mizzenTopsail']) crew.order('setSail', s);
  const out = [];
  for (let k = 0; k < 30 * 80; k++) {
    crew.step(DT);
    ship.step(DT, ENV);
    for (const m of crew.men) {
      const sg = m.aloft?.segs[m.aloft.i];
      if (sg?.kind !== 'ratline' || m.pose?.kind !== 'climb') continue;
      out.push({ m, R: ship.L.ratlines.find((r) => r.id === sg.quad), P: structuredClone(m.pose) });
    }
  }
  return { ship, out };
}

test('on the ratlines: his hands and feet on the rungs as drawn, his left hand on his left on both sides and every mast', () => {
  const { ship, out } = climbs();
  const L = ship.L;
  const seen = new Set(out.map((o) => o.R.id));
  assert.ok(out.length > 300, `${out.length} frames of men on the ratlines`);
  assert.ok([...seen].some((id) => id.includes('port')) && [...seen].some((id) => id.includes('starboard')), `both sides: ${[...seen]}`);
  assert.ok([...seen].some((id) => id.includes('topmastRatlines')), 'up the topmast ratlines too');
  let onH = 0, onF = 0, n = 0;
  for (const { R, P } of out) {
    const up = P.torso;
    const left = cross(P.out, [0, 1, 0]);
    // his left hand and foot to his left (he faces in, his back to `out`)
    // (over the top rung his hands are on the shrouds: perhaps both on one)
    const yTop = R.y0 + (R.rungs - 1) * R.spacing;
    const onRungs = Math.max(P.hands.L[1], P.hands.R[1]) < yTop + 0.1;
    assert.ok(dot(sub(P.hands.L, P.hands.R), left) > (onRungs ? 0.2 : -0.01), `${R.id}: his hands crossed`);
    assert.ok(dot(sub(P.feet.L, P.feet.R), left) > 0.1, `${R.id}: his feet crossed`);
    // his hands over his feet, on the shrouds' outer face (not through them)
    assert.ok(P.hands.L[1] > P.feet.L[1] + 0.8 && P.hands.R[1] > P.feet.R[1] + 0.8, 'his hands above his feet');
    for (const s of ['L', 'R']) {
      const h = P.hands[s].map((v, j) => v - P.out[j] * 0.04);
      const f = P.feet[s].map((v, j) => v - P.out[j] * 0.06 - (j === 1 ? 0.08 : 0));
      if (h[1] > yTop + 0.1) continue;
      if (toRung(L, R, h) < 0.015) onH++;
      if (toRung(L, R, f) < 0.015) onF++;
      n++;
    }
    void up;
  }
  // (a limb at rest is on its rung; one moving to the next is between them: rest is most of the cycle)
  assert.ok(onH / n > 0.4, `the hands on a rung ${((100 * onH) / n).toFixed(0)}% of the time`);
  assert.ok(onF / n > 0.4, `the feet on a rung ${((100 * onF) / n).toFixed(0)}% of the time`);
});

test('drawn on the ratlines: the IK bends his elbows and knees out to his own sides, his palms on the rungs', async () => {
  const { climbLeft, CrewDrawing } = await import('../src/render/frigateCrew.js');
  // (his back to +z, facing in: his left is -x)
  const left = climbLeft(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));
  assert.ok(left.x < -0.99, `his left: ${left.toArray()}`);
  const rig = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await rig.loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const { out } = climbs();
  const d = { group: new THREE.Group() };
  const C = new CrewDrawing(d, { crew: { men: [] } }, { orders: false });
  const LOOK = { shirt: [0.9, 0.9, 0.88], breeches: [0.18, 0.22, 0.38], skin: 'tan', hairColour: '#3b2a1a', hat: 'knit', barefoot: true, height: 1 };
  for (const side of ['port', 'starboard']) {
    const o = out.find((q) => q.R.id === `main.ratlines.${side}` && q.P.hands.L[1] > q.R.y0 + 3);
    assert.ok(o, side);
    const m = { id: 3, name: 'a', p: o.m.p, yaw: o.P.yaw, look: LOOK, pose: o.P };
    m.p = o.P.hips.map((v, j) => v - o.P.torso[j] * 0.88);
    const fig = C.build(S, m);
    for (let k = 0; k < 12; k++) C.pose(fig, m, DT);
    fig.group.updateMatrixWorld(true);
    const B = fig.bones;
    const w = (b) => b.getWorldPosition(new THREE.Vector3());
    const lf = new THREE.Vector3(...cross(o.P.out, [0, 1, 0])).normalize();
    // each elbow out to its own side of the line from its shoulder to its hand; each knee likewise
    for (const s of ['L', 'R']) {
      const sign = s === 'L' ? 1 : -1;
      const sh = w(B['upperArm' + s]), el = w(B['foreArm' + s]), ha = w(B['hand' + s]);
      const mid = sh.clone().add(ha).multiplyScalar(0.5);
      assert.ok(el.clone().sub(mid).dot(lf) * sign > -0.02, `${side}: his ${s} elbow bent across him (${el.clone().sub(mid).dot(lf).toFixed(3)})`);
      const hip = w(B['thigh' + s]), kn = w(B['shin' + s]), ft = w(B['foot' + s]);
      const kmid = hip.clone().add(ft).multiplyScalar(0.5);
      assert.ok(kn.clone().sub(kmid).dot(lf) * sign > -0.02, `${side}: his ${s} knee bent across him`);
      // his hand where the logic put it (within a few cm: the IK reaches it)
      const T = new THREE.Vector3(...o.P.hands[s]);
      assert.ok(ha.distanceTo(T) < 0.15, `${side}: his ${s} hand ${(ha.distanceTo(T) * 100).toFixed(0)} cm from its rung`);
    }
  }
});
