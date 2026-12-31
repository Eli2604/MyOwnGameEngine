// FEAT-457 (WP-TONGUESNEEZE, round 381): two new emotions on the human head, the user's own: sticking out the tongue
// (tongue, and teasing: the eyes squeezed, the head tilted) and a sneeze played once and back (the build-up, the sneeze,
// the recovery; its sound a cue), and the sneeze into the elbow as a body expression in human.html. In faceLife.json's
// one table; the tongue close up only (the face's level 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

const { LIFE, EXPRESSIONS, FaceAnim, FACE_ONCE, expressionOf } = await import('../src/operator/faceAnim.js');
const { faceShapeWeights } = await import('../src/operator/faceShapes.js');
const FE = await import('../src/sim/faceEmotions.js');
const { HUMAN_POSE, ARM_MENU, armId, armIK, armOnce, armOnceAt, armOnceHead } = await import('../src/ui/humanPose.js');
const { emotionMethods } = await import('../src/editor/assistantEmotions.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/** A face run n frames of dt at a level. */
const run = (F, n, level = 2, dt = 1 / 60) => {
  for (let i = 0; i < n; i++) F.update(dt, level);
  return F;
};

test('the table: tongue, teasing and sneeze are emotions (the face test, human.html, the assistant take them by name)', () => {
  for (const n of ['tongue', 'teasing', 'sneeze']) {
    assert.ok(LIFE.emotions[n], n);
    assert.ok(EXPRESSIONS[n], n + ' in EXPRESSIONS');
    assert.ok(FE.emotionNames().includes(n), n + ' listed');
  }
  assert.equal(LIFE.emotions.tongue.tongue.out > 1, true, 'out over the lower lip: past speech\'s 1');
  assert.ok(LIFE.emotions.teasing.head[2] > 0, 'teasing tilts the head');
  assert.ok(FE.onceOf('sneeze'), 'the sneeze is time-based');
  assert.equal(FE.onceOf('tongue'), null);
  // (its keys in time order, its shapes the ICT head's names)
  const K = LIFE.emotions.sneeze.once.keys;
  for (let i = 1; i < K.length; i++) assert.ok(K[i].t > K[i - 1].t, 'keys in order');
  for (const k of K) for (const n of Object.keys(k.shapes ?? {})) assert.ok(FE.SHAPE_CHOICES.includes(n), n);
  // (the numbers in the rules: the play's follow, fade, lean shares)
  assert.ok(FACE_ONCE.follow > 0 && FACE_ONCE.fade.length === 2 && FACE_ONCE.lean.spine + FACE_ONCE.lean.chest > 0.99);
  assert.deepEqual(FE.TONGUE_RANGES.out, [-1, 2]);
});

test('sticking out the tongue: the tongue out past the lips close up, none further out', () => {
  const F = run(new FaceAnim({ seed: 2 }).setState('tongue'), 120);
  assert.ok(F.T[1] > 1.4, 'out over the lower lip: ' + F.T[1]);
  assert.ok(F.T[0] < 0, 'its tip down');
  assert.ok(F.A[0] > 0.4, 'the jaw dropped');
  // (level 1 and 0: no tongue)
  F.update(1 / 60, 1);
  assert.equal(F.T[1], 0, 'blinking only: no tongue');
  F.update(1 / 60, 0);
  assert.equal(F.T[1], 0);
  // (calm again: the tongue back in as the expression eases out)
  F.setState('calm');
  run(F, 240);
  assert.ok(F.T[1] < 0.02, 'back in: ' + F.T[1]);
});

test('teasing: the eyes squeezed, the tongue to the side, the head tilted (close up), let go far off', () => {
  const F = run(new FaceAnim({ seed: 2 }).setState('teasing'), 120);
  assert.ok(F.T[1] > 1.2);
  assert.ok(F.R[2] > 0.2, 'the tip to his left');
  assert.ok(F.G[2] > 0.7, 'the eyes squeezed');
  assert.ok(F.head[2] > 0.15, 'the head tilted');
  F.update(1 / 60, 0);
  assert.deepEqual(F.head, [0, 0, 0], 'far off: the head let go');
});

test('the sneeze: played once over the face, the build-up, the sneeze, the recovery; back to what it was', () => {
  const F = run(new FaceAnim({ seed: 4 }).setState('joy'), 60);
  const corner0 = F.B[2];
  F.setState('sneeze');
  assert.equal(F.acting, 'sneeze');
  assert.equal(F.expr, 'joy', 'his own expression kept under it');
  const at = (t) => {
    while (F.act && F.act.t < t) F.update(1 / 60, 2);
    return F;
  };
  at(1.0);
  assert.ok(F.head[1] > 0.1, 'the head drawn back on the breath in: ' + F.head[1]);
  assert.ok(F.L[0] > 0.5, 'the nostrils flared');
  assert.ok(F.B[0] > 0.3, 'the brows up');
  at(1.32);
  assert.ok(F.head[1] < -0.2, 'the head thrown forward: ' + F.head[1]);
  assert.ok(F.lean > 0.15, 'the trunk forward');
  assert.ok(F.A[1] > 0.8, 'the eyes shut');
  const cue = F.takeCue();
  // (FEAT-468: its own sound, audio/voice.js 'sneeze')
  assert.deepEqual(cue, { vocal: 'sneeze', name: 'sneeze' }, 'its sound as a cue');
  assert.equal(F.takeCue(), null, 'once');
  const W = faceShapeWeights(F, ['noseSneer_L', 'noseSneer_R', 'cheekRaiser_L', 'cheekRaiser_R']);
  assert.ok(W[0] > 0.2, 'the nose wrinkled (the act\'s shapes)');
  at(9);
  assert.equal(F.acting, null, 'done');
  run(F, 120);
  assert.deepEqual(F.head, [0, 0, 0]);
  assert.equal(F.lean, 0);
  assert.ok(Math.abs(F.B[2] - corner0) < 0.05, 'joy again');
});

test('the sneeze from a man\'s state starts as it comes, not again each frame; by name again once done', () => {
  const F = new FaceAnim({ seed: 5 });
  F.setState(expressionOf({ expression: 'sneeze' }) === 'sneeze' ? { expression: 'sneeze' } : 'calm');
  assert.equal(F.acting, 'sneeze');
  for (let i = 0; i < 400; i++) (F.setState({ expression: 'sneeze' }), F.update(1 / 60, 2));
  assert.equal(F.acting, null, 'a held state plays it once');
  F.setState('sneeze');
  assert.equal(F.acting, 'sneeze', 'by name: again');
  // (feel by hand plays it too; level 1 moves the head, not the face's tongue)
  const G = new FaceAnim({ seed: 6 }).feel('sneeze');
  assert.equal(G.acting, 'sneeze');
  while (G.act && G.act.t < 1.3) G.update(1 / 60, 1);
  assert.ok(G.head[1] < 0, 'level 1: the head thrown forward');
  // (dead: none)
  const D = new FaceAnim({ seed: 7 }).setState('dead');
  D.playOnce('sneeze');
  D.update(1 / 60, 2);
  assert.equal(D.acting, null);
});

test('a tweak keeps the tongue, the head and the keys (normalizeEmotion)', () => {
  const T = FE.normalizeEmotion({ pose: { jaw: 0.3 } }, LIFE.emotions.teasing);
  assert.deepEqual(T.tongue, LIFE.emotions.teasing.tongue);
  assert.deepEqual(T.head, LIFE.emotions.teasing.head);
  assert.ok(FE.normalizeEmotion({}, LIFE.emotions.sneeze).once.keys.length > 3);
  assert.equal(FE.normalizeEmotion({ tongue: { out: 9 } }).tongue.out, 2, 'within its range');
  const S = emotionMethods.listEmotions({ name: 'sneeze' });
  assert.equal(S.once, true);
  assert.ok(S.onceKeys > 3 && S.dur > 2);
  assert.ok(emotionMethods.listEmotions({ name: 'tongue' }).tongue.out > 1);
});

test('the sneeze into the elbow: a body expression played once (the arm up, held, down; the head into it)', () => {
  assert.ok(ARM_MENU.some((o) => o.id === 'sneezeR'));
  assert.equal(armId('sneeze'), 'sneezeR');
  const O = armOnce('sneezeR');
  assert.equal(O.emotion, 'sneeze');
  assert.equal(armOnce('raise'), null, 'a held pose');
  assert.equal(armOnceAt('sneezeR', 0), 0);
  assert.equal(armOnceAt('sneezeR', (O.from + O.to) / 2), 1);
  assert.equal(armOnceAt('sneezeR', O.to + O.down + 0.01), null, 'done');
  assert.ok(armOnceHead('sneezeR', (O.from + O.to) / 2)[0] < 0, 'turned to his right, into the right elbow');
  // (the IK pose by its weight)
  const g = new THREE.Group();
  const bone = (x, y, z) => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  const fig = { group: g, bones: { upperArmR: bone(-0.17, 1.42, 0), foreArmR: bone(-0.17, 1.13, 0), handR: bone(-0.17, 0.87, 0) } };
  const P = armIK(fig, 'sneezeR', 0.5);
  assert.equal(P.w.hands, 0.5);
  assert.ok(P.hands.R.x > -0.17, 'the hand across his front');
  assert.ok(P.hands.R.y > 1.42, 'the hand up by his face');
  assert.equal(armIK(fig, 'sneezeR').w, undefined, 'whole: no weight');
  assert.ok(HUMAN_POSE.once_);
});

test('human.html, the rig and the docs: the buttons, the sound cue, the arm played once, the head and the lean', () => {
  const html = read('human.html');
  assert.match(html, /import \{ armOnce, armOnceAt, armOnceHead, handedArm \} from '\.\/src\/ui\/humanPose\.js'/);
  assert.match(html, /lab\.sound = \(kind\) =>/);
  assert.match(html, /f\.face\?\.takeCue\?\.\(\)/);
  assert.match(html, /const id = handedArm\(armNow\.id, f\)/);
  assert.match(html, /f\.setIKPose\(armIK\(f, id, w\)\)/);
  assert.match(html, /&expr=tongue\|teasing\|sneeze/);
  const rig = read('src/operator/rig.js');
  assert.match(rig, /this\.face\.lean/);
  assert.match(rig, /this\.face\.head/);
  assert.match(read('docs/engine/people/hair-and-faces.md'), /### Sticking out the tongue, and a sneeze \(FEAT-457\)/);
  assert.match(read('docs/engine/known-limitations.md'), /A sneeze in the game is heard unplaced/);
});

// FEAT-468 (WP-PEOPLEREAL, the user's 856): the sneeze's own sound, and the elbow by his handedness
test('the sneeze\'s own sound: two breaths in, then the burst; a voice\'s, heard, its mouth', async () => {
  const { VOCALS, VOCAL_LEVEL, vocalRecipe, renderVocal, resolveVoice, recipeDur } = await import('../src/audio/voice.js');
  const { VOCAL_FACE } = await import('../src/operator/faceAnim.js');
  assert.ok(VOCALS.includes('sneeze') && VOCAL_LEVEL.sneeze > 0 && VOCAL_FACE.sneeze);
  const S = vocalRecipe('sneeze', () => 0.5);
  assert.ok(S.length >= 3, 'the build-up and the burst');
  const burst = S.reduce((a, s) => (s.noise >= a.noise && s.level >= a.level ? s : a));
  assert.ok(burst.t > 0.4 && burst.t < 0.7, 'the burst after the breaths in: ' + burst.t);
  const r = renderVocal('sneeze', resolveVoice(null, { seed: 3 }));
  assert.ok(r.data.every(Number.isFinite) && r.data.some((v) => Math.abs(v) > 0.05), 'heard');
  // (its burst on the face's sneeze: the cue's time + the burst's ≈ the key where the head is thrown forward)
  const once = LIFE.emotions.sneeze.once, hit = once.keys.find((k) => k.lean >= 0.2);
  assert.ok(Math.abs(once.sound.at + burst.t - hit.t) < 0.2, `the burst at ${(once.sound.at + burst.t).toFixed(2)} s, the sneeze at ${hit.t} s`);
  assert.ok(recipeDur(S) < once.dur);
});

test('the sneeze into the elbow by his handedness: a left-hander\'s the left arm, the head to his left; the menu as it was', async () => {
  const { handOf, handedArm } = await import('../src/ui/humanPose.js');
  assert.equal(handOf({}), 'R', 'right-handed by default');
  assert.equal(handOf({ kitOwn: { gear: { hand: 'left' } } }), 'L', 'his kit\'s hand');
  assert.equal(handOf({ handed: 'L', kitOwn: { gear: {} } }), 'L');
  assert.equal(handOf({ handed: 'R', kitOwn: { gear: { hand: 'left' } } }), 'R', 'the figure\'s own over his kit');
  assert.equal(handedArm('sneeze', {}), 'sneezeR');
  assert.equal(handedArm('sneeze', { handed: 'L' }), 'sneezeL');
  assert.equal(handedArm('raiseR', { handed: 'L' }), 'raiseR', 'only a handed pose');
  assert.deepEqual(HUMAN_POSE.arms.sneezeL.sides, ['L']);
  assert.ok(!ARM_MENU.some((o) => o.id === 'sneezeL'), 'no button of its own');
  const O = armOnce('sneezeL');
  assert.ok(armOnceHead('sneezeL', (O.from + O.to) / 2)[0] > 0, 'turned to his left, into the left elbow');
  const g = new THREE.Group();
  const bone = (x, y, z) => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  const fig = { group: g, bones: { upperArmL: bone(0.17, 1.42, 0), foreArmL: bone(0.17, 1.13, 0), handL: bone(0.17, 0.87, 0) } };
  const P = armIK(fig, 'sneezeL');
  assert.ok(P.hands.L.x < 0.17, 'the left hand across his front');
  assert.ok(P.hands.L.y > 1.42, 'up by his face');
});
