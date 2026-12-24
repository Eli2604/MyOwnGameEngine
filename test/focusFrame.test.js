// The editor's ⌖ Focus (FEAT-266): the selected object whole in the view, the camera outside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { getUnderWay, setWay } from '../src/vehicles/ship/frigateWorld.js';
import { liveBounds, frameSphere, focusView, frigateLocalBox, boxMiddle, FOCUS_RULES } from '../src/editor/focusFrame.js';

/** The voxel box of owners [sel, end), as the editor's placeGizmo makes it (null: none). */
function voxelBox(w, sel, end) {
  const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  let n = 0;
  for (let i = 0; i < w.N; i++)
    if (w.mat[i] && w.owner[i] >= sel && w.owner[i] < end) {
      const c = w.center(...w.coords(i));
      for (let k = 0; k < 3; k++) {
        b.min[k] = Math.min(b.min[k], c[k] - w.h / 2);
        b.max[k] = Math.max(b.max[k], c[k] + w.h / 2);
      }
      n++;
    }
  return n ? b : null;
}

/** The object's owner range in the built world (objectTree), by its record's type. */
function range(w, type) {
  const T = w.objectTree ?? [];
  const i = T.findIndex((t) => t.rec?.type === type);
  assert.ok(i >= 0, `a ${type} in the scene`);
  return [i, T[i].end ?? i + 1];
}

/** A three.js-like perspective camera's view test: is a point inside the frustum? */
function inView(f, fovDeg, aspect, p) {
  const t = f.target, c = f.position;
  const fw = norm(sub(t, c));
  const rt = norm(cross(fw, [0, 1, 0]));
  const up = cross(rt, fw);
  const d = sub(p, c);
  const z = dot(d, fw);
  if (!(z > 0)) return false;
  const ty = Math.tan((fovDeg * Math.PI) / 360), tx = ty * aspect;
  return Math.abs(dot(d, rt)) <= z * tx + 1e-6 && Math.abs(dot(d, up)) <= z * ty + 1e-6;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const n = Math.hypot(...a);
  return a.map((v) => v / n);
};
const corners = (B) => [0, 1, 2, 3, 4, 5, 6, 7].map((m) => [m & 1 ? B.max[0] : B.min[0], m & 2 ? B.max[1] : B.min[1], m & 4 ? B.max[2] : B.min[2]]);
const inside = (B, p) => p.every((v, k) => v >= B.min[k] && v <= B.max[k]);

/** Framed from the editor's usual eye and from inside it: every corner seen, the camera outside. */
function assertFramed(B, label) {
  for (const [fov, aspect] of [[50, 16 / 9], [50, 0.6], [75, 1]])
    for (const dir of [[0, 0.2, 1], [1, 1, 0], [0, -1, 0], [0, 0, 0]]) {
      const f = frameSphere(B, dir, fov, aspect);
      assert.ok(!inside(B, f.position), `${label}: the camera outside its bounds`);
      for (const p of corners(B)) assert.ok(inView(f, fov, aspect, p), `${label}: corner ${p.map((v) => v.toFixed(1))} in the view (fov ${fov}, aspect ${aspect.toFixed(2)})`);
    }
}

test('the kraken scene: the frigate as she sails and the kraken, risen or deep, framed whole', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.kraken));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const w = sim.world;
  const [fs, fe] = range(w, 'frigate');
  const F = w.frigates.find((q) => q.owner === fs || q.pr?.owner === fs);
  assert.ok(F, 'her ship');
  // where she lies: her whole frame, a ship's size (not a stand-in at her place)
  let B = liveBounds(w, fs, fe, voxelBox(w, fs, fe));
  const len = Math.max(B.max[0] - B.min[0], B.max[2] - B.min[2]);
  assert.ok(len > 30, `her length in the bounds (${len.toFixed(1)} m)`);
  assertFramed(B, 'the frigate');
  // under way and sailed off: her voxels are gone from the berth; the bounds go with her
  assert.ok(getUnderWay(sim, F) !== false || F.mode === 'underWay', 'under way');
  const o0 = F.ship.toWorld([0, 0, 0]);
  setWay(F.ship, 6);
  for (let k = 0; k < 200; k++) sim.step(sim.dt);
  const vb = voxelBox(w, fs, fe);
  B = liveBounds(w, fs, fe, vb);
  assert.ok(B, 'bounds under way');
  const mid = (Q) => [0, 1, 2].map((k) => (Q.min[k] + Q.max[k]) / 2);
  const o = F.ship.toWorld([0, 0, 0]);
  const m = mid(B);
  assert.ok(Math.hypot(o[0] - o0[0], o[2] - o0[2]) > 2, `she has sailed (${Math.hypot(o[0] - o0[0], o[2] - o0[2]).toFixed(1)} m)`);
  assert.ok(Math.hypot(m[0] - o[0], m[2] - o[2]) < 15, `the bounds round where she is now (${m.map((v) => v.toFixed(1))} by ${o.map((v) => v.toFixed(1))})`);
  assert.ok(Math.max(B.max[0] - B.min[0], B.max[2] - B.min[2]) > 30, 'still her whole length');
  assertFramed(B, 'the frigate under way');

  // the kraken: its body and every arm, deep under the sea or risen
  const [ks, ke] = range(w, 'kraken');
  const pr = w.props.find((p) => p.type === 'kraken' && p.owner === ks);
  assert.ok(pr?.kraken, 'the kraken spawned');
  const K = pr.kraken;
  const KB = liveBounds(w, ks, ke, voxelBox(w, ks, ke));
  assert.ok(inside(KB, K.p), 'its body in the bounds');
  for (const a of K.arms) for (let i = 0; i < a.x.length; i += 3) assert.ok(inside(KB, [a.x[i], a.x[i + 1], a.x[i + 2]]), 'each arm in the bounds');
  assert.ok(KB.max[0] - KB.min[0] > K.size, 'its arms\' reach, not a 1 m stand-in');
  assertFramed(KB, 'the kraken');
});

/** Is a point (the world) inside her drawn hull and rig: her layout's box in her own frame? */
const inHull = (F, p) => inside(frigateLocalBox(), F.ship.toShip(p));

test('FEAT-310: Focus on a ship stands outside her hull, from her drawn frame (not voxels left at her berth, not her origin), and follows her as she sails', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.kraken));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const w = sim.world;
  const [fs, fe] = range(w, 'frigate');
  const F = w.frigates.find((q) => q.owner === fs || q.pr?.owner === fs);
  // (voxels of hers left at her berth, far behind her: not her bounds)
  const berth = { min: [F.berth.x - 300, 0, F.berth.z - 300], max: [F.berth.x - 299, 1, F.berth.z - 299] };
  for (let k = 0; k < 100; k++) sim.step(sim.dt);
  const B = liveBounds(w, fs, fe, berth);
  assert.ok(!inside(B, berth.min), 'what is left at her berth is not her');
  const L = frigateLocalBox();
  for (const q of [L.min, L.max]) assert.ok(inside(B, F.ship.toWorld(q)), 'her drawn frame in the bounds');
  for (const [fov, aspect] of [[50, 16 / 9], [75, 1]])
    for (const dir of [[0, 0.2, 1], [1, 0.1, 0], [-0.3, 0.05, -1], [0, 0, 0]]) {
      const f = focusView(B, dir, fov, aspect, { sea: w.sea.level });
      assert.equal(f.under, false, 'a ship afloat: from over the sea');
      assert.ok(!inHull(F, f.position), `the camera outside her hull (from ${dir})`);
      assert.ok(Math.hypot(...f.position.map((v, k) => v - f.target[k])) > f.radius, 'farther off than her size');
      for (const p of corners(B)) assert.ok(inView(f, fov, aspect, p), 'all of her in the view');
    }
  // (followed as she sails: the camera carried by her middle's step, editor.js followFocus)
  const f = focusView(B, [0, 0.2, 1], 50, 16 / 9, { sea: w.sea.level });
  let mid = boxMiddle(liveBounds(w, fs, fe));
  const cam = f.position.slice();
  for (let k = 0; k < 150; k++) {
    sim.step(sim.dt);
    const m = boxMiddle(liveBounds(w, fs, fe));
    for (let j = 0; j < 3; j++) cam[j] += m[j] - mid[j];
    mid = m;
    assert.ok(!inHull(F, cam), `still outside her as she sails (${(k * sim.dt).toFixed(1)} s)`);
  }
  const d = Math.hypot(...cam.map((v, j) => v - mid[j]));
  assert.ok(Math.abs(d - Math.hypot(...f.position.map((v, j) => v - f.target[j]))) < 6, `at the distance she was framed from (${d.toFixed(1)} m)`);
});

test('FEAT-310: Focus on the kraken lurking under the sea: the camera under the sea too, at the distance its size needs, the murk thin enough to see it', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.kraken));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const w = sim.world;
  const [ks, ke] = range(w, 'kraken');
  const K = w.props.find((p) => p.type === 'kraken' && p.owner === ks).kraken;
  const KB = liveBounds(w, ks, ke);
  assert.ok(KB.max[1] < w.sea.level, 'all of it under the surface');
  const U = FOCUS_RULES.underwater;
  for (const [fov, aspect] of [[50, 16 / 9], [50, 0.6], [75, 1]])
    for (const dir of [[0, 0.3, 1], [1, 1, 0], [0, -1, 0], [0, 0, 0]]) {
      const f = focusView(KB, dir, fov, aspect, { sea: w.sea.level });
      assert.ok(f.under, 'framed under the sea');
      assert.ok(f.position[1] <= w.sea.level - U.below + 1e-9, `the camera under the surface (${f.position[1].toFixed(1)} m, the sea at ${w.sea.level})`);
      assert.ok(!inside(KB, f.position), 'outside it');
      for (const p of corners(KB)) assert.ok(inView(f, fov, aspect, p), 'all of it in the view');
      assert.ok(Math.hypot(...f.position.map((v, k) => v - K.p[k])) < f.distance + f.radius, 'no farther than its size needs');
      // (the water's murk at the far side of it lets the share of the light the rules say through: render/submarine.js)
      const far = f.distance + f.radius;
      assert.ok(Math.abs(1 - Math.exp(-((far * f.murk) ** 2)) - U.farFog) < 1e-9, 'the murk thinned to see its far side');
    }
  // risen: framed from over the sea, as before
  K.p[1] = w.sea.level - 0.12 * K.size;
  K.go('rise');
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  const RB = liveBounds(w, ks, ke);
  if (RB.max[1] >= w.sea.level) assert.equal(focusView(RB, [0, 0.3, 1], 50, 16 / 9, { sea: w.sea.level }).under, false, 'risen: from over the sea');
});

/** The smallest example scene with an object of one of these types (the quickest to build). */
function sceneWith(types) {
  const all = Object.values(SCENARIOS).filter((sc) => (sc.objects ?? []).some((o) => types.includes(o.type)));
  const size = (sc) => (sc.world?.size ?? [1e3, 1e3, 1e3]).reduce((p, v) => p * v, 1) / (sc.world?.h ?? 0.2) ** 3;
  return all.sort((p, q) => size(p) - size(q))[0];
}

test('a building and a person: framed whole, the camera outside', () => {
  const S = sceneWith(['furnishedHouse', 'officeShell', 'house']);
  assert.ok(S, 'a scene with a building');
  let w = createSimulation(cloneScene(S)).world;
  const bi = w.objectTree.findIndex((t) => ['furnishedHouse', 'officeShell', 'house'].includes(t.rec?.type));
  const HB = liveBounds(w, bi, w.objectTree[bi].end ?? bi + 1, voxelBox(w, bi, w.objectTree[bi].end ?? bi + 1));
  assert.ok(HB.max[1] - HB.min[1] > 2, 'the building its height');
  assertFramed(HB, 'the building');
  const P = sceneWith(['enemy']);
  assert.ok(P, 'a scene with a person');
  w = createSimulation(cloneScene(P)).world;
  const pi = w.objectTree.findIndex((t) => t.rec?.type === 'enemy');
  const end = w.objectTree[pi].end ?? pi + 1;
  const PB = liveBounds(w, pi, end, voxelBox(w, pi, end));
  assert.ok(PB, 'the person\'s bounds');
  const e = w.enemies.find((q) => q.objIndex === pi);
  assert.ok(e, 'the person in the world');
  assert.ok(inside(PB, [e.p[0], e.p[1] + 1, e.p[2]]), 'where the person stands now');
  assertFramed(PB, 'the person');
});
