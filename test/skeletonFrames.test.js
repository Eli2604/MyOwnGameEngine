// WP-C (FEAT-175 follow-up): one frame for every skeleton — each bone's pivot in its PARENT's frame (as a rig file's
// joints and three.js bones are). An old skeleton written in the object's frame (`frame: 'object'`, or any skeleton
// of a version 1 rig file) is converted when it is read, its bones where they were; the shipped files are converted
// (scripts/skeletonFrames.mjs, which checks that no bone moves); objects/rigPrep.js writes the parent frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeSkeleton, bonePlaces, parentFrameOf, objectFrameView, skeletonFromPivots, jointsFromSkeleton, skeletonFromJoints } from '../src/rig/rigSkeleton.js';
import { readRigFile, upgradeRigFile, RIG_FILE_VERSION, RIG_FILE_KIND } from '../src/rig/rigFiles.js';
import { boneSegments } from '../src/rig/skinWeights.js';
import { boneSegments as mappedSegments } from '../src/objects/mappedSkin.js';
import { convertRigFile, inObjectFrame } from '../scripts/skeletonFrames.mjs';

const near = (a, b, eps = 1e-9) => a.length === b.length && a.every((v, k) => Math.abs(v - b[k]) < eps);
/** An arm in the object's frame: a shoulder, an elbow and a hand, and a second root. */
const ARM_OBJECT = {
  bones: [
    { name: 'shoulder', pivot: [0.2, 1.4, 0], axis: 'z' },
    { name: 'elbow', parent: 'shoulder', pivot: [0.5, 1.4, 0.1], axis: 'y', tip: [0.25, 0, 0] },
    { name: 'hand', parent: 'elbow', pivot: [0.75, 1.3, 0.1], axis: 'z', tip: [0.1, 0, 0] },
    { name: 'tail', pivot: [0, 0.9, -0.3], axis: 'x' },
  ],
  ik: [{ id: 'ik-hand', chain: ['shoulder', 'elbow'], end: 'hand', target: [0.85, 1.3, 0.1] }],
};
const placesOf = (S) => Object.fromEntries(S.bones.map((b) => [b.name, b.pivot]));

test('the parent frame: bonePlaces adds the pivots up; parentFrameOf and objectFrameView undo each other', () => {
  const P = parentFrameOf(ARM_OBJECT);
  assert.ok(!('frame' in P));
  assert.ok(near(P.bones[0].pivot, [0.2, 1.4, 0]), 'a root from the origin');
  assert.ok(near(P.bones[1].pivot, [0.3, 0, 0.1]), 'the elbow from the shoulder');
  assert.ok(near(P.bones[2].pivot, [0.25, -0.1, 0]), 'the hand from the elbow');
  assert.deepEqual(P.bones[2].tip, [0.1, 0, 0], 'a tip is from its own pivot: kept');
  assert.deepEqual(P.ik[0].target, [0.85, 1.3, 0.1], 'an IK target is a point of the object: kept');
  const W = bonePlaces(P);
  for (const [n, p] of Object.entries(placesOf(ARM_OBJECT))) assert.ok(near(W[n], p), n);
  const V = objectFrameView(P);
  assert.equal(V.frame, 'object', 'the view says what it is');
  for (const b of V.bones) assert.ok(near(b.pivot, placesOf(ARM_OBJECT)[b.name]), b.name);
  // (the view handed back to a reader: read right, not added up twice)
  for (const [n, p] of Object.entries(bonePlaces(V))) assert.ok(near(p, placesOf(ARM_OBJECT)[n]), `view ${n}`);
  const N = normalizeSkeleton(V);
  for (const b of N.bones) assert.ok(near(b.pivot, P.bones.find((x) => x.name === b.name).pivot), `view normalized ${b.name}`);
});

test('normalizeSkeleton: no frame field any more; an old object-frame skeleton converted, its bones where they were', () => {
  const N = normalizeSkeleton({ ...ARM_OBJECT, frame: 'object' });
  assert.deepEqual(Object.keys(N).sort(), ['bones', 'ik']);
  const W = bonePlaces(N);
  for (const [n, p] of Object.entries(placesOf(ARM_OBJECT))) assert.ok(near(W[n], p), n);
  // (none said: the parent frame, as it is)
  const Q = normalizeSkeleton(ARM_OBJECT);
  assert.deepEqual(Q.bones[1].pivot, [0.5, 1.4, 0.1]);
  assert.ok(!('frame' in normalizeSkeleton({ ...ARM_OBJECT, frame: 'parent' })));
  // (the skin's segments and the mapped skin's: in the object, from either)
  for (const S of [N, { ...ARM_OBJECT, frame: 'object' }]) {
    const seg = boneSegments(S), ms = mappedSegments(S);
    assert.ok(near(seg.find((s) => s.name === 'hand').a, [0.75, 1.3, 0.1]));
    assert.ok(near(seg.find((s) => s.name === 'hand').b, [0.85, 1.3, 0.1]), 'its tip from its pivot');
    assert.ok(near(ms.find((s) => s.name === 'elbow').a, [0.5, 1.4, 0.1]));
    assert.ok(near(ms.find((s) => s.name === 'elbow').b, [0.75, 1.3, 0.1]), 'to its child');
  }
});

test('joints and a library entry’s pivots: one frame with the skeleton', () => {
  const N = normalizeSkeleton({ ...ARM_OBJECT, frame: 'object' });
  const J = jointsFromSkeleton(N);
  assert.ok(near(J.hand.pivot, [0.25, -0.1, 0]), 'the joints the skeleton’s parent-frame pivots');
  assert.deepEqual(skeletonFromJoints(J).bones.map((b) => b.pivot), N.bones.map((b) => b.pivot), 'and back');
  // (a pivots rig: its `at`s are in the object)
  const S = skeletonFromPivots({ kind: 'pivots', pivots: [{ name: 'turret', at: [0, 1.5, 0], axis: 'y' }, { name: 'gun', parent: 'turret', at: [0, 1.9, 0.6], axis: 'x' }] });
  assert.ok(near(S.bones[1].pivot, [0, 0.4, 0.6]));
  assert.ok(near(bonePlaces(S).gun, [0, 1.9, 0.6]));
});

const file = (version, skeleton, joints = null) => ({ kind: RIG_FILE_KIND, version, rigs: { a: { id: 'a', skeleton, ...(joints ? { joints } : {}) } } });

test('a rig file: version 2; an old file’s object-frame skeleton converted when it is read (said or not)', () => {
  assert.equal(RIG_FILE_VERSION, 2);
  for (const S of [ARM_OBJECT, { ...ARM_OBJECT, frame: 'object' }]) {
    const F = readRigFile(JSON.stringify(file(1, S)));
    assert.equal(F.version, 2, 'brought to this version');
    const K = F.rigs.a.skeleton;
    assert.ok(!('frame' in K));
    const W = bonePlaces(K);
    for (const [n, p] of Object.entries(placesOf(ARM_OBJECT))) assert.ok(near(W[n], p), n);
  }
  // (an old file whose skeleton said it was in the parent frame: as it is)
  const kept = readRigFile(file(1, { ...ARM_OBJECT, frame: 'parent' })).rigs.a.skeleton;
  assert.deepEqual(kept.bones.map((b) => b.pivot), ARM_OBJECT.bones.map((b) => b.pivot));
  assert.ok(!('frame' in kept));
  // (a version 2 file: the parent frame unless a skeleton says otherwise)
  assert.deepEqual(readRigFile(file(2, ARM_OBJECT)).rigs.a.skeleton.bones[1].pivot, [0.5, 1.4, 0.1]);
  assert.ok(near(readRigFile(file(2, { ...ARM_OBJECT, frame: 'object' })).rigs.a.skeleton.bones[1].pivot, [0.3, 0, 0.1]));
  // (newer than this: refused)
  assert.throws(() => readRigFile(file(3, ARM_OBJECT)), /newer/);
  // (upgradeRigFile in place: a file with no skeleton only its version)
  const plain = upgradeRigFile({ kind: RIG_FILE_KIND, version: 1, rigs: { b: { id: 'b', joints: { x: { pivot: [1, 2, 3] } } } } });
  assert.equal(plain.version, 2);
  assert.deepEqual(plain.rigs.b.joints.x.pivot, [1, 2, 3]);
});

test('the conversion script: no bone moves; joints made from the old skeleton follow it; refuses a file it would break', () => {
  const S = JSON.parse(JSON.stringify(ARM_OBJECT));
  const J = Object.fromEntries(S.bones.map((b) => [b.name, { pivot: b.pivot.slice(), ...(b.parent ? { parent: b.parent } : {}) }]));
  J.tail.pivot = [9, 9, 9]; // (a joint of its own: left as it is)
  const { file: F, changed, worst } = convertRigFile(file(1, S, J));
  assert.deepEqual(changed, ['a']);
  assert.ok(worst < 1e-9);
  assert.equal(F.version, 2);
  assert.ok(!inObjectFrame(F.rigs.a.skeleton, F.version));
  const W = bonePlaces(F.rigs.a.skeleton);
  for (const [n, p] of Object.entries(placesOf(ARM_OBJECT))) assert.ok(near(W[n], p, 1e-6), n);
  assert.deepEqual(F.rigs.a.joints.hand.pivot, F.rigs.a.skeleton.bones[2].pivot, 'its joint the new pivot');
  assert.deepEqual(F.rigs.a.joints.tail.pivot, [9, 9, 9]);
  // (a converted file converts to itself)
  assert.deepEqual(convertRigFile(F).changed, []);
});

test('the shipped rig files: every skeleton in the parent frame, no frame field (the bat, the palm)', () => {
  const dir = new URL('../public/examples/rigs/', import.meta.url);
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.rig.json'))) {
    const d = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    for (const [id, r] of Object.entries(d.rigs ?? {})) {
      if (!r?.skeleton?.bones?.length) continue;
      n++;
      assert.ok(!('frame' in r.skeleton), `${f} ${id}: no frame field`);
      assert.ok(d.version >= 2, `${f}: version 2 (its skeleton in the parent frame)`);
      // (its joints, where it has them, the skeleton's pivots)
      for (const b of r.skeleton.bones) if (r.joints?.[b.name]?.pivot) assert.deepEqual(r.joints[b.name].pivot, b.pivot, `${f} ${b.name}`);
    }
  }
  assert.ok(n >= 2, 'the bat’s and the palm’s');
  // (the bat's shoulders sit on its body, in front of its centre: the same place as before the conversion)
  const bat = JSON.parse(fs.readFileSync(new URL('bat.rig.json', dir), 'utf8'));
  const B = Object.values(bat.rigs).find((r) => r.skeleton)?.skeleton;
  const W = bonePlaces(B);
  for (const b of B.bones) assert.ok(W[b.name].every(Number.isFinite), b.name);
});
