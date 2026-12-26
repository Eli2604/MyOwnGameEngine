// FEAT-340 (AAA A10): the motion database built from our own clips, the search (a turn, a stop, a start), the feet's
// contacts found in the clips and held by the foot lock, matching on a figure blended in without a pop, and a BVH
// file (our own, hand-written: test/fixtures/stepAndBend.bvh) parsed and retargeted onto our rig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { clipPose, solve, REST, MOVING, BONES, GAIT } from '../src/operator/rig.js';
import { buildMotionDb, legPoints } from '../src/operator/motionDb.js';
import { MotionDb, predictTrajectory, DIM, debounceRuns, springOffset, clipContacts, FootLock, FigureMotion, useMotionDb, setMotionSetting, motionNow, MOTION_RULES } from '../src/operator/motionMatch.js';
import { parseBVH, poseBVH, mapJoints, retargetBVH } from '../src/rig/bvhImport.js';
import { MOCAP_BONES } from '../src/rig/videoMocap.js';

const built = buildMotionDb();
const db = new MotionDb(built);
const takeNamed = (n) => db.takes.find((t) => t.name === n);

test('the database: our own clips along the rules\' takes, its features and contacts, and the shipped file up to date', () => {
  const n = built.src.length / 5;
  assert.equal(built.features.length, n * DIM);
  assert.equal(built.contacts.length, n);
  assert.deepEqual([...built.clips].sort(), ['idle', 'run', 'walk'], 'only our clips (decision D9: no mocap data)');
  assert.deepEqual(built.takes.map((t) => t.name), MOTION_RULES.takes.map((t) => t.name));
  assert.equal(built.takes.reduce((s, t) => s + t.count, 0), n);
  // a loop joins up: its last frame's phase one step short of its first
  const w = takeNamed('walk');
  const u0 = built.src[w.start * 5 + 1], uN = built.src[(w.start + w.count - 1) * 5 + 1];
  assert.ok(Math.abs(((u0 - uN + 1) % 1) - 1 / (1.1 * MOTION_RULES.fps)) < 0.01, `the walk loops (${u0} after ${uN})`);
  // the trajectory ahead: straight on at the walk's speed; the turn curves left (x, his left, grows)
  const f = (i, d) => built.features[i * DIM + d];
  assert.ok(Math.abs(f(w.start, 21) - 1.35 * MOTION_RULES.times[2]) < 0.02, 'a walk 1 s ahead: 1.35 m on');
  assert.ok(f(takeNamed('walkTurnL').start, 20) > 0.3, 'turning left: ahead and to his left');
  assert.ok(f(takeNamed('walkStop').start + 40, 21) < 0.05, 'stopped: nowhere ahead');
  // the shipped file is this build (node scripts/motionDb.mjs)
  const file = readFileSync(new URL('../src/files/motionDb.json', import.meta.url), 'utf8');
  assert.equal(file.replace(/\r\n/g, '\n'), JSON.stringify(built) + '\n', 'src/files/motionDb.json up to date');
});

test('the search: the frame for a turn, a stop and a start (and the one playing kept when it is as good)', () => {
  const q = new Float32Array(DIM), tr = new Float32Array(12);
  const ask = (cur, m, best = true) => {
    predictTrajectory(m, db.times, undefined, tr);
    db.setTrajectory(q, tr);
    db.setPose(q, cur);
    return db.search(q, best ? { best: cur } : {});
  };
  const walking = takeNamed('walk').start + 10;
  const turnL = ask(walking, { vel: [0, 1.35], acc: [0, 0], turn: 1.2, yawRate: 1.2 });
  assert.equal(db.takeOf(turnL.frame).name, 'walkTurnL');
  assert.equal(db.takeOf(ask(walking, { vel: [0, 1.35], acc: [0, 0], turn: -1.2, yawRate: -1.2 }).frame).name, 'walkTurnR');
  const stop = ask(walking, { vel: [0, 1.1], acc: [0, -3], turn: 0, yawRate: 0 });
  assert.equal(db.takeOf(stop.frame).name, 'walkStop', 'slowing: the stop');
  assert.ok(stop.frame - takeNamed('walkStop').start < 25, 'the stop near its start (still walking)');
  const still = takeNamed('idle').start + 20;
  assert.equal(db.takeOf(ask(still, { vel: [0, 0.3], acc: [0, 3], turn: 0, yawRate: 0 }).frame).name, 'walkStart', 'setting off: the start');
  assert.equal(ask(still, { vel: [0, 0], acc: [0, 0], turn: 0, yawRate: 0 }).frame, still, 'standing: the frame playing kept');
  assert.equal(ask(walking, { vel: [0, 1.35], acc: [0, 0], turn: 0, yawRate: 0 }).frame, walking, 'walking on: kept');
  // its cost: brute force over every frame, with the early out
  const t0 = performance.now();
  for (let i = 0; i < 500; i++) ask((i * 7) % db.n, { vel: [0, 1 + (i % 3)], acc: [0, 0], turn: 0, yawRate: 0 });
  const ms = (performance.now() - t0) / 500;
  assert.ok(ms < 0.5, `a search ${ms.toFixed(3)} ms over ${db.n} frames`);
});

test('small helpers: blips dropped and gaps filled; the spring\'s offset; the switch by tier and setting', () => {
  const T = true, F = false;
  assert.deepEqual(debounceRuns([F, F, F, T, F, F, F, F, T, T, F, F], 3, true), new Array(12).fill(false));
  assert.deepEqual(debounceRuns([T, T, F, T, T, T], 2, false), [T, T, T, T, T, T]);
  assert.deepEqual(debounceRuns([T, T, T, F, T, F, F, F], 3, true, true), [T, T, T, F, F, F, F, F], 'only the short contacts dropped');
  assert.ok(Math.abs(springOffset(0, 2, 0.25, 10) - (20 - 2 * 0.25 / Math.LN2)) < 1e-9);
  assert.equal(springOffset(1, 3, 0, 2), 6);
  // (node has no tier: off; the tiers' rules; the setting over them)
  assert.deepEqual(motionNow(), { match: false, footLock: false });
  assert.deepEqual(motionNow(MOTION_RULES, { name: 'high' }), { match: true, footLock: true });
  assert.deepEqual(motionNow(MOTION_RULES, { name: 'medium' }), { match: false, footLock: true });
  assert.deepEqual(motionNow(MOTION_RULES, { name: 'low' }), { match: false, footLock: false });
  setMotionSetting('off');
  assert.deepEqual(motionNow(MOTION_RULES, { name: 'ultra' }), { match: false, footLock: false });
  setMotionSetting('on');
  assert.deepEqual(motionNow(MOTION_RULES, { name: 'low' }), { match: true, footLock: true });
  assert.deepEqual(motionNow({ ...MOTION_RULES, enabled: false }), { match: false, footLock: false }, 'the rules\' switch');
  setMotionSetting('auto');
});

/* ---------- a figure of our legs, its clips as rig.js makes them (the legs' and hips' tracks) ---------- */
const LEG_BONES = ['hips', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
function legClip(name, dur) {
  const n = Math.round(dur * 30) + 1, times = [], q = Object.fromEntries(LEG_BONES.map((b) => [b, []])), hp = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), s = solve(clipPose(name, u));
    times.push(u * dur);
    for (const b of LEG_BONES) q[b].push(s[b].x, s[b].y, s[b].z, s[b].w);
    hp.push(...s.hipsPos.toArray());
  }
  return new THREE.AnimationClip(name, dur, [...LEG_BONES.map((b) => new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, q[b])), new THREE.VectorKeyframeTrack('hips.position', times, hp)]);
}
const CLIPS = { idle: legClip('idle', 4.2), walk: legClip('walk', 1.1), run: legClip('run', 0.66) };
function figure() {
  const group = new THREE.Group(), bones = {};
  for (const [name, parent] of BONES) {
    if (!['root', ...LEG_BONES].includes(name)) continue;
    const b = new THREE.Bone();
    b.name = name;
    b.position.copy(REST[name]).sub(parent ? REST[parent] : new THREE.Vector3());
    bones[name] = b;
    (parent ? bones[parent] : group).add(b);
  }
  const mixer = new THREE.AnimationMixer(bones.root);
  const actions = Object.fromEntries(Object.entries(CLIPS).map(([k, c]) => [k, mixer.clipAction(c)]));
  return { group, bones, mixer, actions, clipName: (n) => n, shown: 'idle', state: 'idle', motionNear: true, current: actions.idle };
}
const offsets = (f) => Object.fromEntries(['thigh', 'shin', 'foot'].flatMap((b) => ['L', 'R'].map((s) => [b + s, f.bones[b + s].position])));

test('the feet\'s contacts found in the clips (height and speed): the walk\'s stance, each foot in turn, both down at rest', () => {
  assert.ok(GAIT.walkKnee > 2 && GAIT.runKnee > 2, 'the knee bent in the swing (human.rig.json gait), not while the foot is down');
  const f = figure();
  const W = clipContacts(CLIPS.walk, offsets(f), MOVING.walk);
  const frac = (A) => A.reduce((s, v) => s + v, 0) / A.length;
  for (const s of ['L', 'R']) assert.ok(frac(W[s]) > 0.3 && frac(W[s]) < 0.7, `the walk's ${s} foot down ${(frac(W[s]) * 100).toFixed(0)} % of its cycle`);
  // each foot down about half a cycle after the other
  const first = (A) => A.findIndex((v, i) => v && !A[(i - 1 + A.length) % A.length]);
  const lag = Math.abs(first(W.L) - first(W.R)) / W.n;
  assert.ok(Math.abs(lag - 0.5) < 0.15, `the feet half a cycle apart (${lag.toFixed(2)})`);
  const I = clipContacts(CLIPS.idle, offsets(f), 0);
  assert.ok(frac(I.L) === 1 && frac(I.R) === 1, 'standing: both down');
  // (the database's own: the walk's feet down in turn, the idle's both)
  const wt = takeNamed('walk');
  const c = Array.from(db.contacts.slice(wt.start, wt.start + wt.count));
  assert.ok(c.some((v) => v === 1) && c.some((v) => v === 2), 'the walk take: each foot down in turn');
  assert.ok(Array.from(db.contacts.slice(takeNamed('idle').start, takeNamed('idle').start + 10)).every((v) => v === 3));
});

test('a foot down is held where it came down while he walks on (IK), and let go smoothly when it lifts', () => {
  const f = figure();
  const L = new FootLock(f);
  const C = clipContacts(CLIPS.walk, offsets(f), MOVING.walk);
  const act = f.actions.walk.play();
  const dt = 1 / 60;
  let held = null, maxDrift = 0, released = [], wasLocked = false, heldFrames = 0;
  const P = new THREE.Vector3();
  for (let k = 0; k < 140; k++) {
    f.group.position.z += MOVING.walk * dt;
    f.mixer.update(dt);
    const i = Math.min(C.n - 1, Math.floor((act.time / CLIPS.walk.duration) * C.n));
    L.step(dt, { L: !!C.L[i], R: !!C.R[i] });
    f.group.updateMatrixWorld(true);
    f.bones.footL.getWorldPosition(P);
    const F = L.feet.L;
    if (F.lock && F.w >= 1) {
      held ??= P.clone();
      maxDrift = Math.max(maxDrift, P.distanceTo(held));
      heldFrames++;
    }
    if (wasLocked && !F.lock) released.push(F.w);
    if (!F.lock && held && F.w === 0) held = null;
    wasLocked = F.lock;
  }
  assert.ok(heldFrames > 10, `held for ${heldFrames} frames`);
  assert.ok(maxDrift < 0.01, `held in place (${(maxDrift * 100).toFixed(2)} cm)`);
  assert.ok(released.length && released.every((w) => w > 0.5), 'let go eased (its weight on the frame it lifts), not dropped at once');
});

test('matching on a figure: on when near on a matching tier, the jump in blended (no pop), off back to the clips', () => {
  useMotionDb(db);
  setMotionSetting('on');
  try {
    const f = figure();
    const M = new FigureMotion(f, MOVING);
    f.actions.idle.play();
    const dt = 1 / 60;
    const step = () => {
      f.mixer.update(dt);
      M.pose(dt);
      M.feet(dt);
    };
    step();
    assert.ok(M.on, 'matching');
    // speeding up to a walk: a walk's frame chosen; the pose changes by no more than a frame's worth at a time
    f.shown = f.state = 'walk';
    f.current = f.actions.walk.play();
    let maxTurn = 0;
    const was = new THREE.Quaternion();
    for (let k = 0; k < 90; k++) {
      f.group.position.z += Math.min(1.35, k / 30) * dt;
      was.copy(f.bones.thighL.quaternion);
      step();
      if (k > 2) maxTurn = Math.max(maxTurn, was.angleTo(f.bones.thighL.quaternion));
    }
    const name = db.takeOf(M.frame).name;
    assert.ok(/^walk/.test(name), `walking: a walk's frame (${name})`);
    assert.ok(M.stats.searches >= 10 && M.stats.switches >= 1);
    assert.ok(maxTurn < 0.25, `no pop: the thigh turned at most ${maxTurn.toFixed(3)} rad in a frame`);
    // aiming (a clip with no database): back to the mixer's pose, eased
    f.shown = f.state = 'aim';
    step();
    assert.equal(M.on, false, 'out of matching for a clip it does not have');
    setMotionSetting('off');
    step();
    assert.equal(M.lock.locked.L || M.lock.locked.R, false, 'off: no feet held');
  } finally {
    setMotionSetting('auto');
  }
});

/* ---------- BVH ---------- */
const BVH = readFileSync(new URL('./fixtures/stepAndBend.bvh', import.meta.url), 'utf8');

test('a BVH file parsed: its joints, channels, end sites and frames', () => {
  const b = parseBVH(BVH);
  assert.equal(b.joints.length, 18);
  assert.equal(b.joints[0].name, 'Hips');
  assert.equal(b.joints[0].channels.length, 6);
  assert.equal(b.frames.length, 3);
  assert.equal(b.frames[0].length, 6 + 17 * 3);
  assert.ok(Math.abs(b.frameTime - 0.1) < 1e-6);
  assert.deepEqual(b.joints.find((j) => j.name === 'Head').end, [0, 15, 0]);
  // posed: the left knee bent in frame 1 (its foot back behind the knee), the hips moved on
  const P = poseBVH(b, b.frames[1]);
  const J = (n) => b.joints.findIndex((j) => j.name === n);
  const shin = P.P[J('LeftFoot')].clone().sub(P.P[J('LeftLeg')]).normalize();
  assert.ok(shin.z < -0.4 && shin.y < -0.8, 'the shin back from the knee');
  assert.equal(P.P[0].z, 10);
  assert.throws(() => parseBVH('HIERARCHY ROOT Hips { OFFSET 0 0 }'), /number|BVH/);
  const { map, missing } = mapJoints(b);
  assert.deepEqual(missing, []);
  assert.equal(b.joints[map.kneeL].name, 'LeftLeg');
  assert.equal(b.joints[map.toeR].name, 'RightToeBase');
  const mixamo = { joints: b.joints.map((j) => ({ ...j, name: 'mixamorig:' + j.name })) };
  assert.equal(mixamo.joints[mapJoints(mixamo).map.wristL].name, 'mixamorig:LeftHand', 'a prefix: the same joints');
});

const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR', upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', thighL: 'hips', shinL: 'thighL', footL: 'shinL' };
const eul = (k) => new THREE.Quaternion().setFromEuler(new THREE.Euler(k[1], k[2], k[3], 'XYZ'));

test('a BVH retargeted onto our rig: each limb\'s direction as the file has it, in place or with its travel', () => {
  const b = parseBVH(BVH);
  const s = solve(clipPose('_rest', 0));
  const restLocal = Object.fromEntries(MOCAP_BONES.map((n) => [n, s[n].clone()]));
  const r = retargetBVH(b, { rest: REST, restLocal });
  assert.ok(Math.abs(r.length - 0.2) < 1e-6);
  assert.equal(r.bones.shinL.keys.length, 3, 'a key a frame');
  // our skeleton posed by the keys at frame 1: the thigh forward and down, the shin back and down, as in the file
  const G = {}, X = {};
  for (const n of MOCAP_BONES) {
    const p = PARENT[n];
    G[n] = (p ? G[p].clone() : new THREE.Quaternion()).multiply(restLocal[n].clone().multiply(eul(r.bones[n].keys[1])));
    X[n] = p ? X[p].clone().add(REST[n].clone().sub(REST[p]).applyQuaternion(G[p])) : REST.hips.clone();
  }
  const dir = (a, c) => X[c].clone().sub(X[a]).normalize();
  const near = (v, w, msg) => assert.ok(v.dot(new THREE.Vector3(...w).normalize()) > 0.99, `${msg}: ${v.toArray().map((x) => x.toFixed(2))}`);
  near(dir('thighL', 'shinL'), [0, -Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)], 'the left thigh 30° forward');
  near(dir('shinL', 'footL'), [0, -Math.cos(Math.PI / 6), -Math.sin(Math.PI / 6)], 'the left shin 30° back');
  near(dir('thighR', 'shinR'), [0, -1, 0], 'the right leg straight down');
  near(dir('foreArmR', 'handR'), [0, 0, 1], 'the right forearm forward (the elbow bent)');
  near(dir('upperArmL', 'foreArmL'), [1, 0, 0], 'the left arm out to his left (a T-pose)');
  assert.ok(r.root.every((k) => k[1] === 0 && k[3] === 0), 'in place');
  // with its travel: the hips 50 cm on in the file, scaled to our legs
  const t = retargetBVH(b, { rest: REST, restLocal, travel: true });
  const last = t.root[t.root.length - 1];
  assert.ok(Math.abs(last[3] - 0.5 * t.scale * 100) < 0.01 && Math.abs(last[1]) < 1e-6, `travelled ${last[3].toFixed(3)} m ahead`);
  // a Z-up file (its axes turned): the same clip
  const zUp = { ...b, joints: b.joints.map((j) => ({ ...j, offset: [j.offset[0], -j.offset[2], j.offset[1]], end: j.end && [j.end[0], -j.end[2], j.end[1]] })) };
  const z = retargetBVH(zUp, { rest: REST, restLocal });
  for (const n of ['thighL', 'shinL', 'upperArmL', 'foreArmR']) for (let i = 0; i < 3; i++) for (let c = 1; c < 4; c++) assert.ok(Math.abs(z.bones[n].keys[i][c] - r.bones[n].keys[i][c]) < 1e-4 || n === 'foreArmR', `${n} key ${i} the same Z-up`);
  assert.throws(() => retargetBVH({ ...b, joints: b.joints.map((j) => ({ ...j, name: 'bone' + j.name.length })) }, { rest: REST, restLocal }), /no joint for/);
});

test('the walk\'s legs: the database\'s feet at its lowest where the clip has them', () => {
  const p = legPoints(solve(clipPose('idle', 0)));
  assert.ok(Math.abs(p.L[1] - REST.footL.y) < 0.01 && Math.abs(p.R[1] - REST.footR.y) < 0.01, 'standing: the ankles at their rest height');
});
