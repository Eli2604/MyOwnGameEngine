import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rockSpec, rockSDF, extractHolds, holdsNear, faceFrame } from '../src/models/climbRock.js';
import { buildScene } from '../src/models/voxelizer.js';

/** The holds of a face with one feature (u 0, v 1.5). */
const one = (type, lean = 0, size = 1) => extractHolds(rockSpec({ lean, width: 2, height: 3, features: [{ type, u: 0, v: 1.5, size }] })).holds;
const main = (hs) => hs.filter((h) => h.cls === 'up' || h.kind === 'crack' || h.kind === 'pinch');

test('a jug on a vertical wall is found as a jug, its pull upward (the hand hangs on it), across it', () => {
  const hs = main(one('jug'));
  assert.equal(hs.length, 1);
  const j = hs[0];
  assert.equal(j.kind, 'jug');
  assert.ok(j.pullDir[1] > 0.7, `the hold pushes the hand up: ${j.pullDir[1].toFixed(2)}`);
  assert.ok(Math.abs(j.p[0]) < 0.02 && Math.abs(j.p[1] - 1.52) < 0.04, 'where it is');
  assert.ok(j.size > 0.15 && j.size < 0.3, `as wide as the lip: ${j.size}`);
  assert.ok(j.foot, 'a foot can stand on it too');
  // and its underside: an undercling
  assert.ok(one('jug').some((h) => h.kind === 'undercling' && h.pullDir[1] < -0.7));
});

test('each kind of feature is found as what it is', () => {
  assert.equal(main(one('crimp'))[0]?.kind, 'crimp');
  assert.equal(main(one('ledge'))[0]?.kind, 'ledge');
  assert.equal(main(one('pocket'))[0]?.kind, 'pocket');
  assert.equal(main(one('sloper'))[0]?.kind, 'sloper');
  const crack = main(one('crack'));
  assert.ok(crack.length >= 3 && crack.every((h) => h.kind === 'crack'), 'jams up the crack');
  // deeper is better: a jug is a better hold than a crimp, a crimp than a sloper (for the hand)
  assert.ok(main(one('jug'))[0].cap > main(one('crimp'))[0].cap);
  assert.ok(main(one('crimp'))[0].mu > main(one('sloper'))[0].mu);
});

test('on an overhang a jug is still a jug; on a slab the face itself is no hold', () => {
  assert.equal(main(one('jug', 25))[0]?.kind, 'jug');
  const slab = extractHolds(rockSpec({ lean: -40, width: 2, height: 3, features: [{ type: 'jug', u: 0, v: 1.5 }] })).holds;
  assert.equal(slab.filter((h) => h.cls === 'up').length, 1, 'only the jug, not the slab round it');
});

test('a whole face: holds of every kind, a spatial hash, nearest first; voxelised as stone', () => {
  const S = rockSpec({ kind: 'cliff', width: 3, height: 3, seed: 2, grade: 'medium' });
  const H = extractHolds(S);
  const kinds = new Set(H.holds.map((h) => h.kind));
  for (const k of ['jug', 'crimp', 'sloper', 'pocket']) assert.ok(kinds.has(k), `has ${k}`);
  const p = [0, 1.5, 0];
  const near = holdsNear(H, p, 0.6);
  assert.ok(near.length > 0);
  const d = near.map((h) => Math.hypot(h.p[0] - p[0], h.p[1] - p[1], h.p[2] - p[2]));
  assert.ok(d.every((x, i) => i === 0 || x >= d[i - 1]) && d.at(-1) <= 0.6);
  // the SDF: inside behind the face, outside in front of it
  const sdf = rockSDF(S);
  const F = faceFrame(S.lean);
  assert.ok(sdf(0.05, 2.9, -0.3) < 0 && sdf(0.05, 2.9, 0.3) > 0);
  void F;
  const { world } = buildScene({ world: { size: [6, 5, 6], h: 0.1 }, objects: [{ type: 'climbRock', params: { width: 3, height: 3, seed: 2 }, x: 3, z: 3 }] });
  assert.equal(world.climbRocks.length, 1);
  const o = world.climbRocks[0].origin;
  assert.ok(Math.abs(o[0] - 3) < 0.1 && Math.abs(o[2] - 3) < 0.1, `placed (on the grid): ${o}`);
  let stone = 0;
  for (let i = 0; i < world.mat.length; i++) if (world.mat[i]) stone++;
  assert.ok(stone > 500, `voxels: ${stone}`);
});
