// WP-EMOKEYS (FEAT-375; the user's answer 558: "when creating a movie or via the game we can key the emotions not?"): an
// emotion keyed over time on a face (sim/emotionKeys.js), eased in, held, eased out, then his state's face again
// (operator/faceAnim.js FaceAnim feel, setFeel, faceStateOf's feel); a film's feel action (cinema/filmScript.js,
// cinema/scriptPlayer.js), a Rig clip's emotion keys (ai/customAnims.js clip.emotions, emotionTrackAt), a game rule's
// world action (logic/rules.js, story/runner.js doAction), and the assistant's tools (keyClip's emotion keys).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEEL, sideOf, ownSide, flipsSide, feelSpec, feelOf, feelWeight, feelDone, feelSample, feelAgent, agentFeelAt, normalizeEmotionKeys, emotionTrackAt } from '../src/sim/emotionKeys.js';
import { FaceAnim, EXPRESSIONS, LIFE, faceStateOf } from '../src/operator/faceAnim.js';
import { faceShapeWeights } from '../src/operator/faceShapes.js';
import { ACTIONS, newAction, actionText, runActions } from '../src/cinema/filmScript.js';
import { ScriptPlayer } from '../src/cinema/scriptPlayer.js';
import { newLogicState, stepRules, checkRules, WORLD_ACTIONS } from '../src/logic/rules.js';
import { doAction, feelAction } from '../src/story/runner.js';
import { CLIP_OPS, toolNamed } from '../src/editor/assistantTools.js';

const DT = 1 / 60;
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
/** A face run for s seconds at level 2; at each of times (s) its brow's inner end (cur.browIn) noted. */
function run(F, s, at = []) {
  const out = {};
  let t = 0;
  const marks = [...at].sort((a, b) => a - b);
  while (t < s - 1e-9) {
    F.update(DT, 2);
    t += DT;
    while (marks.length && t >= marks[0] - 1e-9) out[marks.shift()] = F.cur.browIn;
  }
  return out;
}

test('a feel: eased in, held, eased out; its fields checked and kept in the rules file’s ranges', () => {
  assert.ok(FEEL.easeIn > 0 && FEEL.easeOut > 0 && FEEL.hold > 0 && FEEL.follow > 0, 'the timing in src/files/rules/emotionKeys.json');
  assert.equal(feelSpec({ emotion: 'nosuch' }), null, 'no such emotion');
  assert.equal(feelSpec({ emotion: 'Not a name' }), null);
  const S = feelSpec({ emotion: 'anger', amount: 9, for: '3', side: 'right' });
  assert.deepEqual(S, { name: 'anger', amount: FEEL.amount.range[1], for: 3, side: 'right', easeIn: FEEL.easeIn, easeOut: FEEL.easeOut });
  assert.equal(feelSpec({ emotion: 'anger' }).for, FEEL.hold, 'no for: the rules file’s hold');
  const F = feelOf({ emotion: 'anger', for: 3, easeIn: 0.4, easeOut: 0.6 }, 10);
  assert.deepEqual([F.from, F.until], [10, 13]);
  assert.equal(feelWeight(F, 9.9), 0, 'nothing before it');
  assert.ok(near(feelWeight(F, 10.2), 0.5, 1e-6), 'half way in at half its ease in (smoothstep)');
  assert.equal(feelWeight(F, 11), 1, 'held');
  assert.ok(near(feelWeight(F, 13.3), 0.5, 1e-6), 'half way out');
  assert.equal(feelWeight(F, 13.6), 0, 'gone');
  assert.ok(!feelDone(F, 13.5) && feelDone(F, 13.6));
  assert.equal(feelSample(F, 14), null);
  assert.deepEqual(feelSample(F, 11), { name: 'anger', amount: 1, side: null, flip: false, w: 1 });
  // sides: a smirk is written on his left (faceEmotions.json: cornerL), shown on his right mirrored
  assert.deepEqual([sideOf('left'), sideOf('right'), sideOf('R'), sideOf(null)], [1, -1, -1, 0]);
  assert.equal(ownSide(LIFE.emotions.smirk.pose), 1);
  assert.equal(ownSide(LIFE.emotions.anger.pose), 0);
  assert.ok(flipsSide('smirk', 'right') && !flipsSide('smirk', 'left') && !flipsSide('anger', 'right'));
});

test('a face: the keyed emotion wins over his state’s while it lasts, eased in and out, then his state’s face again', () => {
  const F = new FaceAnim({ seed: 3 });
  F.setState({ afraid: true });
  run(F, 1);
  assert.ok(Math.abs(F.cur.browIn - EXPRESSIONS.fear.browIn) < 0.02, `his state's face first: fear (${F.cur.browIn.toFixed(3)})`);
  F.feel('anger', 1, { for: 3, easeIn: 0.4, easeOut: 0.6 });
  const B = run(F, 5, [0.2, 2, 3.3, 4.5]);
  const A = EXPRESSIONS.anger.browIn, R = EXPRESSIONS.fear.browIn;
  assert.ok(B[0.2] < R - 0.3 && B[0.2] > A + 0.3, `easing in at 0.2 s (${B[0.2].toFixed(3)} between fear ${R} and anger ${A})`);
  assert.ok(Math.abs(B[2] - A) < 0.02, `held: anger (${B[2].toFixed(3)})`);
  assert.ok(B[3.3] > A + 0.3 && B[3.3] < R - 0.3, `easing out at 3.3 s (${B[3.3].toFixed(3)})`);
  assert.ok(Math.abs(B[4.5] - R) < 0.02, `back to his state's face, fear (${B[4.5].toFixed(3)})`);
  assert.equal(F.feelOwn, null, 'the feel done, let go');
  assert.ok(!F.ew.anger, 'anger’s share of the face gone');
  // the amount: half an anger, held
  F.feel('anger', 0.5, { for: 2 });
  run(F, 1.5);
  assert.ok(Math.abs(F.cur.browIn - A * 0.5) < 0.03, `half an anger, his fear's share none while it is held (${F.cur.browIn.toFixed(3)})`);
  // a dead face stays as it is
  F.setState('dead');
  F.feel('anger', 1, { for: 2 });
  run(F, 1);
  assert.ok(Math.abs(F.cur.browIn - EXPRESSIONS.dead.browIn) < 0.05, 'a dead man feels nothing');
});

test('a feel from outside each frame (a clip’s, setFeel) over one of his own; a smirk keyed on his right is mirrored', () => {
  const F = new FaceAnim({ seed: 5 });
  F.setState({});
  F.feel('anger', 1, { for: 10 });
  F.setFeel({ name: 'joy', amount: 1, w: 1 });
  run(F, 1);
  assert.ok(Math.abs(F.cur.corner - EXPRESSIONS.joy.corner) < 0.02, 'setFeel’s wins over feel’s');
  F.setFeel(null);
  run(F, 1);
  assert.ok(Math.abs(F.cur.browIn - EXPRESSIONS.anger.browIn) < 0.02, 'then feel’s');
  // a smirk on his right: its left-side channels on his right (faceShapes.js sidedOf through ewFlip)
  const G = new FaceAnim({ seed: 6 });
  G.setFeel({ name: 'smirk', amount: 1, w: 1, flip: true, side: 'right' });
  run(G, 1);
  assert.equal(G.ewFlip.smirk, 1);
  const names = ['mouthSmile_L', 'mouthSmile_R', 'mouthDimple_L', 'mouthDimple_R'];
  const W = faceShapeWeights(G, names);
  assert.ok(W[1] > W[0] + 0.1, `the smile on his right (${W[1].toFixed(2)} > ${W[0].toFixed(2)})`);
  assert.ok(W[3] > W[2], 'its dimple too');
  G.setFeel({ name: 'smirk', amount: 1, w: 1, flip: false });
  run(G, 1);
  assert.ok(!G.ewFlip.smirk);
  const W2 = faceShapeWeights(G, names);
  assert.ok(W2[0] > W2[1] + 0.1, 'as written: his left');
});

test('a man made to feel (e.feel): his face’s state carries it on his world’s clock; taken off when done', () => {
  const e = { name: 'Bob', p: [0, 0, 0] };
  assert.ok(feelAgent(e, { emotion: 'anger', for: 3 }, 100));
  assert.equal(faceStateOf(e, 99).feel, null, 'not yet');
  assert.equal(faceStateOf(e, 101.5).feel.w, 1);
  assert.equal(faceStateOf(e, 101.5).feel.name, 'anger');
  assert.equal(agentFeelAt(e, 200), null);
  assert.equal(e.feel, null, 'taken off him when it has eased out');
  assert.equal(feelAgent({ dead: true }, { emotion: 'anger' }, 0), null, 'not a dead man');
  // his face from his state: setState takes the feel with the rest
  feelAgent(e, { emotion: 'anger', for: 3, easeIn: 0 }, 0);
  const F = new FaceAnim({ seed: 2 });
  for (let i = 0; i < 60; i++) F.setState(faceStateOf(e, i * DT)), F.update(DT, 2);
  assert.ok(Math.abs(F.cur.browIn - EXPRESSIONS.anger.browIn) < 0.03, `anger from his state (${F.cur.browIn.toFixed(3)})`);
});

test('a film’s feel action: the man named feels it, timed on the world’s clock (a preview’s on its own)', () => {
  assert.deepEqual(ACTIONS.feel.fields, ['who', 'emotion', 'amount', 'for', 'side']);
  assert.deepEqual(newAction('feel'), { act: 'feel', who: '', emotion: 'anger', amount: 1, for: 3 });
  assert.equal(actionText({ act: 'feel', who: 'Bob', emotion: 'anger', for: 3 }), '😠 Bob: anger for 3 s');
  const bob = { name: 'Bob', id: 'bob', p: [0, 0, 0], yaw: 0 };
  const world = { time: 50, enemies: [bob], events: [] };
  const sim = { world };
  const script = { beats: [{ id: 'b', title: 'B', dur: 10, cues: [{ id: 'c', at: 1, do: [{ act: 'feel', who: 'Bob', emotion: 'anger', amount: 1, for: 3 }] }] }] };
  const P = new ScriptPlayer({ script, getSim: () => sim });
  for (let i = 0; i < 12; i++) (world.time += 0.1), P.update(0.1);
  assert.ok(bob.feel, 'he feels it');
  assert.equal(bob.feel.name, 'anger');
  assert.ok(Math.abs(bob.feel.from - 51) < 0.15, `from the world's time at its cue (${bob.feel.from})`);
  assert.equal(bob.actTask ?? null, null, 'not taken from his AI for it');
  assert.ok(P.saw('feel'), 'on the film’s log');
  assert.equal(faceStateOf(bob, 53).feel.w, 1, 'held at 2 s in');
  assert.equal(faceStateOf(bob, 60).feel, null, 'gone after');
  // a preview: the world stands still, the feel on the preview's clock; taken off when released
  const ann = { name: 'Ann', id: 'ann', p: [0, 0, 0], yaw: 0 };
  const w2 = { time: 7, enemies: [ann], events: [] };
  const V = new ScriptPlayer({ script: { beats: [{ id: 'b', title: 'B', dur: 10, cues: [{ id: 'c', at: 1, do: [{ act: 'feel', who: 'Ann', emotion: 'anger', for: 3 }] }] }] }, getSim: () => ({ world: w2 }), preview: true });
  V.seek(2.5);
  assert.equal(w2.time, 7, 'the world still');
  assert.ok(ann.feel && Math.abs(ann.feelTime - 2.5) < 1e-6, 'his face on the preview’s clock');
  assert.equal(agentFeelAt(ann, w2.time).w, 1);
  V.release();
  assert.equal(ann.feel, null, 'taken off when put back');
  // the director's way (any player I with a world): runActions on the world's man
  const cal = { name: 'Cal', p: [0, 0, 0] };
  const I = { w: { time: 3, enemies: [cal] }, mark() {} };
  runActions(I, [{ act: 'feel', who: 'Cal', emotion: 'fear', for: 2 }]);
  assert.equal(cal.feel.from, 3);
});

test('a clip’s emotion keys: kept with the clip, sampled at its time, eased; on a figure’s face through setFeel', async () => {
  const K = normalizeEmotionKeys([{ u: 0.5, emotion: 'joy' }, { u: 0.1, emotion: 'anger', for: 3, amount: 2, side: 'left' }, { u: 0.2, emotion: 'not a name' }, { emotion: 'fear' }]);
  assert.deepEqual(K, [{ u: 0.1, emotion: 'anger', amount: FEEL.amount.range[1], for: 3, side: 'left' }, { u: 0.5, emotion: 'joy' }]);
  // a 10 s clip: anger from 1 s for 3 s, joy from 5 s for the hold
  const k = [{ u: 0.1, emotion: 'anger', for: 3, easeIn: 0.4, easeOut: 0.6 }, { u: 0.5, emotion: 'joy' }];
  assert.equal(emotionTrackAt(k, 0.5, 10), null);
  assert.ok(near(emotionTrackAt(k, 1.2, 10).w, 0.5, 1e-6));
  assert.equal(emotionTrackAt(k, 2, 10).name, 'anger');
  assert.ok(near(emotionTrackAt(k, 4.3, 10).w, 0.5, 1e-6));
  assert.equal(emotionTrackAt(k, 4.7, 10), null, 'between them: his own face');
  assert.equal(emotionTrackAt(k, 5 + FEEL.easeIn + 0.01, 10).name, 'joy');
  // kept by the clip (ai/customAnims.js normalizeClip)
  const { normalizeClip } = await import('../src/ai/customAnims.js');
  const c = normalizeClip({ name: 'Angry', length: 10, emotions: k });
  assert.equal(c.emotions.length, 2);
  assert.equal(normalizeClip({ name: 'Plain' }).emotions, undefined, 'none: left out');
  // its sample on a face, as operator/rig.js clipEvents gives it
  const F = new FaceAnim({ seed: 9 });
  for (let t = 0; t < 3; t += DT) F.setFeel(emotionTrackAt(c.emotions, t, c.length, {})), F.update(DT, 2);
  assert.ok(Math.abs(F.cur.browIn - EXPRESSIONS.anger.browIn) < 0.03, `anger at 3 s into the clip (${F.cur.browIn.toFixed(3)})`);
});

test('a game rule’s feel: { agent, feel, for } a world action, checked, done on the named man', () => {
  assert.ok(WORLD_ACTIONS.includes('feel'));
  const rule = { id: 'mad', on: { event: 'hit' }, do: [{ agent: 'Bob', feel: 'anger', for: 4 }] };
  assert.deepEqual(checkRules([rule]), []);
  assert.match(checkRules([{ id: 'x', on: { start: true }, do: [{ agent: 'Bob', feel: 'grumpy' }] }]).join(), /feel: an emotion/);
  assert.match(checkRules([{ id: 'x', on: { start: true }, do: [{ feel: 'anger' }] }]).join(), /feel: whom/);
  const S = newLogicState();
  const fx = stepRules([rule], S, [{ type: 'hit' }], 0.1);
  assert.deepEqual(fx.map((e) => e.kind), ['world']);
  assert.deepEqual(fx[0].action, { agent: 'Bob', feel: 'anger', for: 4 });
  const bob = { name: 'Bob', p: [0, 0, 0] };
  const w = { time: 12, enemies: [bob] };
  doAction(fx[0].action, w, {});
  assert.equal(bob.feel.name, 'anger');
  assert.equal(bob.feel.until, 16);
  // the object form, from a script's act()
  const ann = { name: 'Ann', p: [0, 0, 0] };
  assert.equal(feelAction({ time: 1, enemies: [ann] }, { feel: { who: 'Ann', emotion: 'fear', for: 2, amount: 0.5 } }), 1);
  assert.equal(ann.feel.amount, 0.5);
});

test('the assistant: keyClip takes emotion keys (setKeys) and deletes one; the film and scripts tools name feel', async () => {
  assert.ok(CLIP_OPS.includes('deleteEmotion'));
  const K = toolNamed('keyClip');
  assert.ok(K.input.properties.op.enum.includes('deleteEmotion'));
  assert.match(K.input.properties.keys.items.description, /emotion/);
  assert.match(toolNamed('editFilmScript').description, /feel \{who, emotion, amount, for\}/);
  assert.match(toolNamed('addScriptStep').description, /feel \(who, emotion, amount, for s\)/);
  const { authoringPlans } = await import('../src/editor/assistantAuthoring.js');
  const { newClip } = await import('../src/ai/customAnims.js');
  const c = newClip({ name: 'Glare', length: 4 });
  const T = { clips: { clips: { [c.id]: c } } };
  const r = await authoringPlans.keyClip.call({}, { clip: c.id, op: 'setKeys', keys: [{ t: 1, emotion: 'anger', for: 3 }, { bone: 'head', t: 1, rot: [0, 10, 0] }] }, T);
  assert.match(r.summary, /1 emotion key\(s\), 1 keys on head/);
  assert.deepEqual(T.clips.clips[c.id].emotions, [{ u: 0.25, emotion: 'anger', for: 3 }]);
  await assert.rejects(() => authoringPlans.keyClip.call({}, { clip: c.id, op: 'setKeys', keys: [{ t: 1, emotion: 'grumpy' }] }, T), /An emotion key/);
  const d = await authoringPlans.keyClip.call({}, { clip: c.id, op: 'deleteEmotion', t: 1 }, T);
  assert.match(d.summary, /emotion key at 1 s deleted/);
  assert.equal(T.clips.clips[c.id].emotions, undefined);
});
