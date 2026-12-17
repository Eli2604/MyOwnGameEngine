import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  LOD_RUNGS, rungIndex, lodOn, effectiveLod, normalizeDetail, detailItems, setDetailLod, detailAt, digitFrame, poseCurl, gripCurl, fitCurl, jointTorque, muscleLoad,
  rungAtDistance, digitJointList, HAND_POSES, MUSCLE_SLOTS, rigDetailMethods, rigDetailPlans,
} from '../src/rig/rigDetail.js';
import { builtinRigFile, readRigFile, RIG_EDIT_KEYS } from '../src/rig/rigFiles.js';
import { operatorClips, OperatorFigure, weaponKit, solve, pose0, BONES, BI } from '../src/operator/rig.js';
import { detailStats, forcesNow, DETAIL_COST } from '../src/operator/figureDetail.js';
import { RUNG, people } from '../src/render/people.js';
import { faceView } from '../src/operator/faceAnim.js';

const HUMAN = builtinRigFile('human').rigs.human;

test('the rungs: a lod is the furthest rung an item runs at; the quality can only lower it', () => {
  assert.deepEqual(LOD_RUNGS, ['close', 'near', 'figure', 'crowd']);
  assert.equal(rungIndex('near'), 1);
  assert.equal(rungIndex(7), 3);
  assert.equal(rungIndex('nonsense'), 3, 'unknown: the crowd (always)');
  assert.ok(lodOn('close', 'close') && !lodOn('close', 'near'));
  assert.ok(lodOn('near', 'close') && lodOn('near', 'near') && !lodOn('near', 'figure'));
  assert.ok(lodOn('crowd', 3));
  assert.equal(effectiveLod('crowd', 0), 0, 'a cap at close');
  assert.ok(!lodOn('close', 'close', -1), 'a cap below close: never');
  assert.equal(effectiveLod('close', 3), 0, 'a cap never raises it');
  assert.equal(rungAtDistance(2), RUNG.CLOSE);
  assert.equal(rungAtDistance(5.5), RUNG.NEAR);
  assert.equal(rungAtDistance(12), RUNG.FIGURE);
  assert.equal(rungAtDistance(40), RUNG.CROWD);
});

test('the human\'s rig file holds his digits, chains, poses, muscles and his bones\' lods, the defaults of FEAT-202', () => {
  readRigFile(builtinRigFile('human'));
  for (const k of ['digits', 'chains', 'poses', 'muscles', 'bones']) assert.ok(RIG_EDIT_KEYS.includes(k), `${k} edited with the rig`);
  const D = normalizeDetail(HUMAN);
  assert.equal(Object.keys(D.digits).length, 12, 'five fingers a hand and the toes of each foot');
  assert.equal(digitJointList(HUMAN).length, 32, 'three joints a finger and thumb, a joint at each ball');
  for (const s of ['L', 'R']) for (const r of ['thumb', 'index', 'middle', 'ring', 'little']) {
    const d = D.digits[r + s];
    assert.equal(d.joints.length, 3, `${r}${s} three joints`);
    assert.equal(d.parent, 'hand' + s);
    assert.equal(d.lod, 'close');
  }
  assert.equal(D.digits.toesR.parent, 'footR');
  for (const p of HAND_POSES) assert.ok(D.poses[p], `pose ${p}`);
  for (const m of Object.values(D.muscles)) assert.ok(MUSCLE_SLOTS.includes(m.slot) && m.lod === 'close');
  assert.deepEqual(Object.keys(D.bones).sort(), BONES.map((b) => b[0]).sort(), 'every bone of his skeleton');
  assert.ok(Object.values(D.bones).every((b) => b.lod === 'crowd'), 'the main skeleton at every rung');
  // the defaults: close every digit joint, the muscles and the live face; near the hand's pose whole, no toes, no muscle
  const close = detailAt(HUMAN, 'close'), near = detailAt(HUMAN, 'near'), fig = detailAt(HUMAN, 'figure'), crowd = detailAt(HUMAN, 'crowd');
  assert.equal(close.digits, 12);
  assert.equal(close.joints, 32);
  assert.equal(close.muscles, 9);
  assert.equal(close.chains, 0, 'up close the joints, not the whole');
  assert.equal(near.joints, 0);
  assert.deepEqual(near.ids.chains.sort(), ['handL', 'handR'], 'near: the hands posed whole, the feet not');
  assert.equal(near.muscles, 0);
  for (const R of [fig, crowd]) assert.ok(R.joints === 0 && R.chains === 0 && R.muscles === 0 && R.bones === 22, `${R.name}: the main skeleton only`);
  // the quality lowers it: no digit joints, the whole hand still; nothing at all
  assert.equal(detailAt(HUMAN, 'close', { digits: -1 }).joints, 0);
  assert.equal(detailAt(HUMAN, 'close', { digits: -1 }).chains, 2);
  assert.equal(detailAt(HUMAN, 'close', { digits: -1, chains: -1, muscles: -1 }).muscles, 0);
});

test('the digits are where the sculpt puts them: their axes and bends from their joints (rigDetail digitFrame)', async () => {
  const { SC } = await import('../src/operator/sculpt.js');
  const D = normalizeDetail(HUMAN);
  const F = SC.P.R, fig = (p) => [0, 1, 2].map((k) => F.o[k] + F.x[k] * p[0] + F.y[k] * p[1] + F.z[k] * p[2]);
  const W = fig(SC.HANDS[1].W);
  const d = D.digits.middleL;
  const f = digitFrame(W, d.joints.map((j) => j.at), d.tip);
  f.bind.forEach((b, k) => assert.ok(Math.abs(b - d.bind[k]) < 6e-3, `bend ${k}`));
  assert.ok(d.bind[1] > 0.9, 'the middle joint bent round the foregrip as sculpted');
  // (the joints on the sculpted phalanges: the left middle finger's knuckle at the sculpt's segment start)
  const s0 = fig(SC.HANDS[1].segs[3][0]);
  assert.ok(Math.hypot(...s0.map((v, k) => v - d.joints[0].at[k])) < 1e-3);
});

test('poses map to whatever digits a rig has: by digit, role, kind or *; a grip round the held object\'s radius; a tentacle\'s many joints', () => {
  const fist = poseCurl(HUMAN, 'fist', 'indexR'), open = poseCurl(HUMAN, 'open', 'indexR'), relaxed = poseCurl(HUMAN, 'relaxed', 'indexR');
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  assert.ok(sum(fist) > sum(relaxed) && sum(relaxed) > sum(open));
  assert.ok(sum(poseCurl(HUMAN, 'point', 'indexR')) < 0.1 && sum(poseCurl(HUMAN, 'point', 'middleR')) > 3, 'point: the index out, the rest closed');
  assert.ok(poseCurl(HUMAN, 'crimp', 'ringL')[2] < 0, 'a crimp: the last joint back');
  assert.deepEqual(poseCurl(HUMAN, 'grip', 'middleR', { bindGrip: true }), normalizeDetail(HUMAN).digits.middleR.bind, 'the rifle\'s grip: as sculpted');
  const thin = poseCurl(HUMAN, 'grip', 'middleR', { radius: 0.01 }), thick = poseCurl(HUMAN, 'grip', 'middleR', { radius: 0.04 });
  assert.ok(sum(thin) > sum(thick), 'a thin handle closes the hand more');
  assert.ok(gripCurl(0.01, [0.045, 0.028, 0.02])[1] > gripCurl(0.05, [0.045, 0.028, 0.02])[1]);
  // an alien: three fingers and two thumbs, a tentacle; a pose named on its own rig
  const alien = {
    digits: {
      a: { parent: 'paw', role: 'finger', joints: [{ at: [0, 0, 0] }, { at: [0, -0.05, 0] }], tip: [0, -0.09, 0] },
      b: { parent: 'paw', role: 'finger', joints: [{ at: [0.02, 0, 0] }, { at: [0.02, -0.05, 0] }], tip: [0.02, -0.09, 0] },
      c: { parent: 'paw', role: 'finger', joints: [{ at: [0.04, 0, 0] }, { at: [0.04, -0.05, 0] }], tip: [0.04, -0.09, 0] },
      t1: { parent: 'paw', role: 'thumb', joints: [{ at: [-0.02, 0, 0.01] }, { at: [-0.03, -0.03, 0.02] }], tip: [-0.04, -0.06, 0.03] },
      t2: { parent: 'paw', role: 'thumb', joints: [{ at: [0.06, 0, 0.01] }, { at: [0.07, -0.03, 0.02] }], tip: [0.08, -0.06, 0.03] },
      tentacle: { parent: 'paw', role: 'tentacle', kind: 'finger', joints: Array.from({ length: 8 }, (_, k) => ({ at: [0, -0.02 * k, 0.1] })), tip: [0, -0.16, 0.1], lod: 'near' },
    },
    chains: { paw: { digits: ['a', 'b', 'c', 't1', 't2', 'tentacle'], lod: 'close', whole: 'figure' } },
    poses: { clutch: { curl: { finger: [1.2, 1.0], thumb: [0.8, 0.6] } }, fist: { curl: { '*': [1, 1, 1] } } },
  };
  assert.equal(poseCurl(alien, 'clutch', 't2').length, 2);
  assert.deepEqual(poseCurl(alien, 'clutch', 't1'), [0.8, 0.6], 'both thumbs by their kind');
  const T = poseCurl(alien, 'clutch', 'tentacle');
  assert.equal(T.length, 8, 'a pose of two joints laid on eight');
  assert.ok(Math.abs(sum(T) - 2.2) < 1e-6, 'its whole bend kept');
  assert.equal(detailAt(alien, 'near').joints, 8, 'the tentacle runs out to near (its own lod)');
  assert.equal(detailAt(alien, 'figure').chains, 1, 'the paw posed whole out to the figure rung');
  assert.deepEqual(fitCurl([1], 3), [1, 1, 1]);
});

test('setDetailLod: a bone, chain, digit or muscle; the assistant\'s tools read and change the same tables', () => {
  const R = setDetailLod(HUMAN, 'digit', 'indexR', 'near');
  assert.equal(R.digits.indexR.lod, 'near');
  assert.equal(HUMAN.digits.indexR.lod, 'close', 'the one given is left as it was');
  assert.equal(setDetailLod(HUMAN, 'chain', 'handR', 'close', { whole: 'figure' }).chains.handR.whole, 'figure');
  assert.throws(() => setDetailLod(HUMAN, 'digit', 'nope', 'near'), /No digit/);
  assert.throws(() => setDetailLod(HUMAN, 'wing', 'x', 'near'), /Unknown kind/);
  assert.throws(() => setDetailLod(HUMAN, 'muscle', 'bicepsR', 'far'), /lod/);
  assert.ok(detailItems(HUMAN).some((i) => i.kind === 'muscle' && i.id === 'neck'));
  const T = { lib: {}, o: { storage: null } };
  const r = rigDetailPlans.editRigDetail({ rig: 'human', op: 'setLod', kind: 'muscle', id: 'calfR', lod: 'near' }, T);
  assert.match(r.summary, /calfR/);
  assert.equal(T.lib.human.muscles.calfR.lod, 'near');
  const g = rigDetailMethods.getRigDetail.call({ lib: T.lib, o: T.o }, { rig: 'human', rung: 'near' });
  assert.equal(g.at.muscles, 1, 'the calf now runs at near');
});

test('the torque a joint holds and the load it puts on a muscle', () => {
  assert.ok(Math.abs(jointTorque([0, 0, 0], [{ m: 2, at: [0.3, 0, 0] }]) - 2 * 9.81 * 0.3) < 1e-9, 'weight on a lever');
  assert.ok(jointTorque([0, 0, 0], [{ m: 2, at: [0, -0.3, 0] }]) < 1e-9, 'hanging straight under: none');
  assert.ok(Math.abs(jointTorque([0, 0, 0], [], 9.81, [{ at: [0, 0, 0.5], F: [0, 100, 0] }]) - 50) < 1e-9, 'a force on a lever');
  assert.equal(muscleLoad({ maxTorque: 50 }, 0), 0);
  assert.equal(muscleLoad({ maxTorque: 50 }, 80), 1);
  assert.ok(muscleLoad({ maxTorque: 50 }, 25) > 0.4 && muscleLoad({ maxTorque: 50 }, 25) < 0.55);
});

/* ---------------------------------------------------------------- on a figure */
const clips = operatorClips();
/** A hands mesh as the sculpt has it: points along every finger and over the palm, all on the hand bones. And feet. */
function handsGeometry() {
  const D = normalizeDetail(HUMAN);
  const P = [], SI = [], SW = [];
  for (const d of Object.values(D.digits)) {
    if (d.kind === 'toe') continue;
    const pts = [...d.joints.map((j) => j.at), d.tip];
    for (let k = 0; k < pts.length - 1; k++) for (let t = 0; t <= 1; t += 0.25) {
      const p = pts[k].map((v, i) => v + (pts[k + 1][i] - v) * t);
      P.push(...p);
      SI.push(BI[d.parent], 0, 0, 0);
      SW.push(1, 0, 0, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length).fill(0.577), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(SI), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(SW), 4));
  return g;
}
function feetGeometry() {
  const P = [], SI = [], SW = [];
  for (const s of [-1, 1]) for (let z = -0.05; z <= 0.17; z += 0.01) {
    P.push(s * 0.127, 0.02, z);
    SI.push(BI[s < 0 ? 'footR' : 'footL'], 0, 0, 0);
    SW.push(1, 0, 0, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(SI), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(SW), 4));
  return g;
}
function stubAssets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo(), feetGeometry(), geo(), handsGeometry()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null,
    drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips,
  }, weaponKit());
  A.lo = { ...A, person: A.person.map((g) => g.clone()) };
  return A;
}
const A = stubAssets();
function figure(clip = 'idle', loadout) {
  const f = new OperatorFigure(A, loadout ? { loadout } : {});
  f.play(clip, { fade: 0 });
  return f;
}
function run(f, n = 20, dt = 1 / 60) {
  for (let i = 0; i < n; i++) {
    f.update(dt);
    f.group.updateMatrixWorld(true);
  }
}
const hands = (f) => f.lod.find((r) => r[1] === 'person' && r[2] === 3)[0];
/** A vertex of a skinned mesh where its bones put it (the world). */
function skinned(m, i) {
  m.skeleton.update();
  const v = new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, i);
  m.applyBoneTransform(i, v);
  return v.applyMatrix4(m.matrixWorld);
}
/** The tip of a digit in the hands' mesh: its vertex index (handsGeometry's order: five a bone). */
function tipIndex(id) {
  const D = normalizeDetail(HUMAN);
  let i = 0;
  for (const [k, d] of Object.entries(D.digits)) {
    if (d.kind === 'toe') continue;
    const n = d.joints.length * 5;
    if (k === id) return i + n - 1;
    i += n;
  }
  return -1;
}
const setRung = (r) => {
  people.force = r;
  faceView.on = r != null;
};

test('close: the digit bones are made, the hands skinned to them, the pose bends them; nothing of it at the other rungs', () => {
  setRung(RUNG.CLOSE);
  try {
    const f = figure('idle', 'unarmed');
    run(f, 4);
    const S = detailStats(f);
    assert.equal(f.rung, RUNG.CLOSE);
    assert.equal(S.joints, 32, "30 finger and thumb joints, 2 toes");
    assert.equal(S.bones, BONES.length + 32, 'his meshes on the skeleton with them');
    const H = hands(f);
    assert.ok(Math.max(...H.geometry.attributes.skinIndex.array) >= BONES.length, 'the fingers\' vertices on their joints');
    assert.equal(f.dd.poses.R, 'fist', 'unarmed: fists');
    const wrist = f.bones.handR.getWorldPosition(new THREE.Vector3());
    const tip = tipIndex('indexR');
    const dFist = skinned(H, tip).distanceTo(wrist);
    f.handPose = { R: 'open', L: 'open' };
    run(f, 40);
    const dOpen = skinned(H, tip).distanceTo(f.bones.handR.getWorldPosition(new THREE.Vector3()));
    assert.ok(dOpen > dFist + 0.02, `open reaches further than the fist (${dOpen.toFixed(3)} vs ${dFist.toFixed(3)})`);
    // near: no digit bone, the hands drawn in their pose whole (a bake), the skeleton his own
    setRung(RUNG.NEAR);
    f.handPose = { R: 'fist', L: 'fist' };
    run(f, 3);
    const N = detailStats(f);
    assert.equal(f.rung, RUNG.NEAR);
    assert.equal(N.joints, 0);
    assert.equal(N.bones, BONES.length, 'near: his own skeleton only');
    assert.match(N.whole, /fist/);
    assert.ok(H.geometry.name.includes('@'), 'the hands baked in the pose');
    assert.ok(!f.bones.handR.children.some((c) => c.isBone), 'no digit bone on his hand');
    const bakeN = DETAIL_COST.bakes;
    const g2 = figure('idle', 'unarmed');
    g2.handPose = { R: 'fist', L: 'fist' };
    run(g2, 3);
    assert.equal(DETAIL_COST.bakes, bakeN, 'the bake shared by every figure with that mesh');
    // figure: nothing
    setRung(RUNG.FIGURE);
    f.setDetail(false);
    f.autoDetail = false;
    run(f, 3);
    const Fg = detailStats(f);
    assert.ok(Fg.joints === 0 && Fg.bones === BONES.length && !Fg.whole && !Fg.muscles, 'figure: the main skeleton only');
  } finally {
    setRung(null);
  }
});

test('the toes bend up at the ball when the foot is pitched down on it (tiptoe)', async () => {
  setRung(RUNG.CLOSE);
  try {
    const { detailStep } = await import('../src/operator/figureDetail.js');
    const f = figure('idle');
    run(f, 3);
    f.bones.footR.rotation.x = 0.7;
    f.group.updateMatrixWorld(true);
    for (let i = 0; i < 30; i++) detailStep(f, 1 / 60);
    assert.ok(f.dd.cur.toesR[0] < -0.4, `toes up (${f.dd.cur.toesR[0].toFixed(2)})`);
    assert.ok(Math.abs(f.dd.cur.toesL[0]) < 0.05, 'the other foot flat');
    const F = forcesNow(f);
    const ball = F.find((x) => x.kind === 'ground' && /ball/.test(x.label));
    const flat = F.find((x) => x.kind === 'ground' && !/ball/.test(x.label));
    assert.ok(ball && flat && ball.pressure > flat.pressure * 3, 'on the ball: the same weight on a smaller patch');
  } finally {
    setRung(null);
  }
});

test('muscles work under load: swell, harden, the veins rise, the face strains; at the near rung nothing', () => {
  setRung(RUNG.CLOSE);
  try {
    const f = figure('idle');
    run(f, 30);
    const idle = { ...f.musLoad };
    f.loads = [{ bone: 'handR', F: [0, -350, 0] }, { bone: 'handL', F: [0, -350, 0] }];
    run(f, 60);
    const L = f.musLoad;
    assert.ok(L.bicepsR > idle.bicepsR + 0.2, `the biceps work (${idle.bicepsR.toFixed(2)} → ${L.bicepsR.toFixed(2)})`);
    const U = f.mat.userData.uMus.value, V = f.mat.userData.uVn.value;
    assert.ok(U[0] > 0.001 && U[11] === 1, 'the biceps swell');
    assert.ok(V[0] > 0.2, 'the veins up the arm');
    assert.ok(f.musTense.armR > 0.2, 'what is over it hardens');
    assert.ok(L.neck >= 0.85 * L.bicepsR - 1e-6, 'the neck strains with it');
    if (L.neck > 0.5) assert.equal(f.face.vocalExpr?.expr, 'strain', 'and the face');
    setRung(RUNG.NEAR);
    run(f, 2);
    assert.ok(U.every((x) => x === 0), 'near: no muscle work');
    assert.ok(V.every((x) => x === 0));
  } finally {
    setRung(null);
  }
});

test('the quality setting can only lower it: no digit joints, no muscles at the close rung', async () => {
  const { LIVE } = await import('../src/render/quality.js');
  const was = LIVE.figureLadder;
  setRung(RUNG.CLOSE);
  try {
    LIVE.figureLadder = { ...(was ?? {}), digits: 1, muscles: 0 };
    const f = figure('idle', 'unarmed');
    run(f, 3);
    const S = detailStats(f);
    assert.equal(S.joints, 0);
    assert.match(S.whole ?? '', /fist/, 'the whole hand at close instead');
    assert.equal(S.muscles, 0);
  } finally {
    LIVE.figureLadder = was;
    setRung(null);
  }
});
