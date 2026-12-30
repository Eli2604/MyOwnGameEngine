// WP-BARBER (FEAT-419; the user's answer 668, 2026-12-30: "shaving makes the hair fall off as if someone is actually at a
// barber"): the cut hair falls (sim/hairClippings.js ClipSim), slides off his body and clothes, lies on the floor and fades;
// operator/hairClippings.js HairClippings drops it from the hair drawn under the brush, once a vertex a stroke, near the camera only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ClipSim, CLIP } from '../src/sim/hairClippings.js';
import { HairClippings, hairMeshes } from '../src/operator/hairClippings.js';

/** A ball of radius r at c as the collider: p pushed out of it. */
const ball = (c, r) => (p) => {
  const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], l = Math.hypot(...d);
  if (l >= r) return false;
  const k = r / (l || 1e-9);
  for (let i = 0; i < 3; i++) p[i] = c[i] + d[i] * k;
  return true;
};

test('a clipping falls slower than a stone, keeps its length, lands on the floor, lies there, fades and is gone', () => {
  const S = new ClipSim({ seed: 3 });
  S.spawn([0, 1.6, 0], [1, 0, 0], 0.01, [0.2, 0.1, 0.05]);
  const free = 1.6 - 0.5 * CLIP.gravity * 0.25;
  for (let i = 0; i < 30; i++) S.step(1 / 60);
  const c = S.list[0];
  assert.ok(c.a[1] < 1.6, 'it falls');
  assert.ok(c.a[1] > free, 'against the air: slower than a stone');
  assert.ok(Math.abs(Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]) - 0.01) < 1e-3, 'its length kept');
  // on to the floor
  for (let i = 0; i < 60 * 8 && c.rest < 0; i++) S.step(1 / 60);
  assert.ok(c.rest >= 0, 'it lies on the floor');
  assert.ok(Math.abs(c.a[1] - CLIP.floor) < 1e-6 && Math.abs(c.b[1] - CLIP.floor) < 1e-6);
  // fading: its alpha under 1 in its last seconds, gone after its life
  for (let t = 0; t < CLIP.life - CLIP.fade * 0.5; t += 1 / 30) S.step(1 / 30);
  const pos = new Float32Array(6), col = new Float32Array(8);
  assert.equal(S.write(pos, col), 1);
  assert.ok(col[3] > 0 && col[3] < 1, `fading (${col[3]})`);
  for (let t = 0; t < CLIP.fade; t += 1 / 30) S.step(1 / 30);
  assert.equal(S.count, 0, 'gone');
});

test('a clipping falling on his shoulder slides off it (not stuck in it, not through it)', () => {
  const S = new ClipSim({ seed: 5 });
  // (a round shoulder under the clipping, a little to its side)
  const c = [0.03, 1.3, 0], r = 0.1, col = ball(c, r);
  S.spawn([0, 1.45, 0], [0, 0, 1], 0.01, [0, 0, 0]);
  let touched = false;
  for (let i = 0; i < 60 * 4; i++) {
    S.step(1 / 60, (p) => (col(p) ? (touched = true) : false), 0);
    for (const p of [S.list[0]?.a, S.list[0]?.b]) if (p) assert.ok(Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > r - 1e-3, 'never inside');
  }
  assert.ok(touched, 'it met the shoulder');
  const L = S.list[0];
  assert.ok(L && L.a[1] < 1.2, 'and slid off it, down');
});

test('the pool keeps its most; the oldest go first', () => {
  const S = new ClipSim({ rules: { ...CLIP, max: 5 } });
  for (let i = 0; i < 8; i++) S.spawn([i, 1, 0], [0, 1, 0], 0.01, [0, 0, 0]);
  assert.equal(S.count, 5);
  assert.equal(S.list[0].a[0], 3);
});

/** A man's group with "hair": a mesh of vertices on a 5 mm grid round his head (no skinning: drawn where it is). */
function man() {
  const group = new THREE.Group();
  const P = [];
  for (let x = -0.05; x <= 0.05001; x += 0.005) for (let z = -0.05; z <= 0.05001; z += 0.005) P.push(x, 1.7, z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(P.map((_, i) => [0.6, 0.3, 0.1][i % 3]), 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  group.add(m);
  group.updateMatrixWorld(true);
  return { group, hair: { meshes: [m] } };
}

test('HairClippings: the hair under the brush drops, once a vertex a stroke, in its own colour; none far from the camera', () => {
  const fig = man();
  assert.equal(hairMeshes(fig.hair).length, 1);
  const C = new HairClippings(fig, { rules: { ...CLIP, share: 1, perDab: 1000 } });
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 1.7, 0.6);
  cam.updateMatrixWorld(true);
  C.begin();
  const n = C.cut({ bind: [0, 1.7, 0], radius: 0.01, strength: 1, world: [0, 1.7, 0], camera: cam });
  assert.ok(n > 0, 'clippings dropped');
  // (within the brush and its reach only)
  for (const c of C.sim.list) assert.ok(Math.hypot(c.a[0], c.a[2]) <= 0.01 + CLIP.reach + 1e-6, 'under the brush');
  // the same place again in the stroke: nothing more
  assert.equal(C.cut({ bind: [0, 1.7, 0], radius: 0.01, strength: 1, world: [0, 1.7, 0], camera: cam }), 0, 'each hair once a stroke');
  // its colour: the hair's tip (sRGB) as linear
  const lin = new THREE.Color().setRGB(0.6, 0.3, 0.1, THREE.SRGBColorSpace);
  assert.ok(Math.abs(C.sim.list[0].rgb[0] - lin.r) < 1e-4);
  C.end();
  // mirrored: both sides
  C.begin();
  const k0 = C.count;
  C.cut({ bind: [0.03, 1.7, 0], radius: 0.006, strength: 1, world: [0, 1.7, 0], camera: cam, mirror: true });
  const fresh = C.sim.list.slice(k0);
  assert.ok(fresh.some((c) => c.a[0] > 0.02) && fresh.some((c) => c.a[0] < -0.02), 'mirrored across his middle');
  C.end();
  // far from the camera (past clippings.maxDist): nothing falls
  cam.position.set(0, 1.7, CLIP.maxDist + 2);
  cam.updateMatrixWorld(true);
  C.begin();
  assert.equal(C.cut({ bind: [0.04, 1.7, 0.04], radius: 0.01, strength: 1, world: [0, 1.7, 0], camera: cam }), 0, 'the close rungs only');
  C.end();
  // drawn as lines under his group, stepped and faded each frame
  assert.equal(C.lines.parent, fig.group);
  assert.ok(C.tick(1 / 60) > 0);
  assert.equal(C.geo.drawRange.count, C.count * 2);
  C.dispose();
  assert.equal(C.lines.parent, null);
});
