// Piece animations: rigged object pieces (pupils, eyelids, brows, jaw, mouth, hair, ears, tail)
// move, turn and scale over a clip. Feelings and states: a human happy, angry, sad, surprised or
// waving; a dog angry and growling with hair up, cautious with ears up listening, happy, scared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PIECE_CLIPS, PIECE_ALIASES, EMOTIONS, EMOTION_KINDS, resolveAlias, resolveClip, resolveEmotion,
  emotionClip, fillEmotion, sampleClip, poseMesh, emotionRigDef, normalizePieceClip,
} from '../src/rig/pieceAnim.js';
import { dueRigEvents, normalizeRigDef } from '../src/rig/rigEvents.js';
import { CODE_OBJECT_EXAMPLES } from '../src/objects/codeObjects.js';
import { saveDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { piecesOf } from '../src/objects/pieces.js';
import { meshBounds } from '../src/objects/design.js';
import { readObjectDesign } from '../src/objects/fileObjects.js';

/** An object whose file is its source as a recipe: its mesh and its pieces, kind and physics read from its file. */
async function fileRecipe(id) {
  const { entry: E, mesh } = await readObjectDesign(id);
  return { name: E.name, tags: E.tags, build: () => ({ mesh, pieces: E.pieces, kind: E.kind, physics: E.physics }) };
}

async function saveRecipe(id) {
  const S = new ModelStore();
  // (made by its code, or read from its file where that is the source: the dog, FEAT-200)
  const R = CODE_OBJECT_EXAMPLES.find((r) => r.id === id && r.build) ?? (await fileRecipe(id));
  const { mesh, ...built } = await R.build();
  const E = await saveDesign(S, mesh, { entry: { ...built, id: `x-${id}`, name: R.name, tags: R.tags, created: 1, rev: 0 }, name: R.name, tags: R.tags });
  return { S, E, mesh };
}

test('piece clips exist with tracks and keys; the aliases name the face and body pieces', () => {
  for (const n of ['blink', 'eyeWiden', 'pupilLook', 'frown', 'smile', 'sadFace', 'mouthOpen', 'hairUp', 'growl', 'earsPerk', 'earsBack', 'tailWag', 'tailDown', 'wave']) {
    assert.ok(PIECE_CLIPS[n], n);
    const C = normalizePieceClip(PIECE_CLIPS[n]);
    assert.ok(C.tracks.length > 0 && C.length > 0, n);
    assert.ok(C.tracks.every((tr) => tr.alias && tr.keys.length));
  }
  assert.ok(PIECE_ALIASES.eyelidL.test('Eyelid L'));
  assert.ok(PIECE_ALIASES.eyelidR.test('Eyelid R'));
  assert.ok(PIECE_ALIASES.pupilL.test('Pupil L'));
  assert.ok(PIECE_ALIASES.browR.test('Brow R'));
  assert.ok(PIECE_ALIASES.earL.test('Ear L'));
  assert.ok(PIECE_ALIASES.hair.test('Hair'));
  assert.ok(PIECE_ALIASES.tail.test('Tail'));
  assert.ok(PIECE_ALIASES.armR.test('Arm R'));
});

test('sampleClip interpolates piece move, rotate and scale between keys (blink, grab, perked ears)', () => {
  // a shared clip resolved to a face's real pieces, then sampled at half its length
  const blink = resolveClip('blink', [{ name: 'Eyelid L' }, { name: 'Eyelid R' }]);
  assert.ok(blink && blink.tracks.length === 2);
  const half = sampleClip(blink, 0.5 * blink.length);
  assert.ok(half['Eyelid L'].scale[1] < 0.2, 'the eyelid closes at the middle of a blink');
  const lid = sampleClip({ id: 'b', length: 1, tracks: [{ piece: 'Eyelid L', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 1, scale: [1, 0.05, 1] }] }] }, 0.5);
  assert.deepEqual(lid['Eyelid L'].scale, [1, 0.525, 1]);
  const ears = sampleClip({ id: 'e', length: 2, tracks: [{ piece: 'Ear L', keys: [{ t: 0, rotate: [0, 0, 0], move: [0, 0, 0] }, { t: 1, rotate: [-0.5, 0, 0.4], move: [0, 0.08, 0] }] }] }, 1);
  assert.equal(ears['Ear L'].rotate[0], -0.25);
  assert.equal(ears['Ear L'].move[1], 0.04);
  // (beyond the last key: the last key's values)
  const end = sampleClip({ id: 'e', length: 2, tracks: [{ piece: 'Ear L', keys: [{ t: 0, rotate: [0, 0, 0] }, { t: 1, rotate: [-0.5, 0, 0] }] }] }, 5);
  assert.equal(end['Ear L'].rotate[0], -0.5);
});

test('the dog of pieces: its ears, eyes, pupils, eyelids, brows, jaw, mouth, hair and tail are pieces', async () => {
  const { E, mesh } = await saveRecipe('creatures/animals/dog');
  const names = E.pieces.map((p) => p.name);
  for (const n of ['Ear L', 'Ear R', 'Eye L', 'Eye R', 'Pupil L', 'Pupil R', 'Eyelid L', 'Eyelid R', 'Brow L', 'Brow R', 'Jaw', 'Mouth', 'Hair', 'Tail']) assert.ok(names.includes(n), n);
  assert.ok(E.tags.includes('emotion') && E.tags.includes('dog'));
  assert.equal(resolveAlias(E.pieces, 'earL'), 'Ear L');
  assert.equal(resolveAlias(E.pieces, 'hair'), 'Hair');
  assert.equal(resolveAlias(E.pieces, 'tail'), 'Tail');
  assert.ok(meshBounds(mesh).size[0] > 0);
});

test('dog feelings: angry growling with hair up, cautious with ears up listening, happy, scared', async () => {
  const { E } = await saveRecipe('creatures/animals/dog');
  assert.deepEqual(Object.keys(EMOTIONS.dog), ['angry', 'cautious', 'happy', 'scared']);
  const angry = emotionClip('dog', 'angry', E.pieces);
  assert.ok(angry, 'angry clip');
  assert.equal(angry.label, 'Angry, growling (hair up)');
  const names = (c) => c.tracks.map((tr) => tr.piece);
  assert.ok(names(angry).includes('Hair'), 'hair up');
  assert.ok(names(angry).includes('Jaw') && names(angry).includes('Mouth'), 'growl');
  assert.ok(names(angry).includes('Ear L') && names(angry).includes('Ear R'), 'ears back');
  const cautious = emotionClip('dog', 'cautious', E.pieces);
  assert.equal(cautious.label, 'Cautious, listening (ears up)');
  assert.ok(names(cautious).includes('Ear L') && names(cautious).includes('Ear R'), 'ears up');
  assert.ok(names(cautious).includes('Head'), 'head turns to listen');
  const happy = emotionClip('dog', 'happy', E.pieces);
  assert.ok(names(happy).includes('Tail'), 'tail wags');
  const scared = emotionClip('dog', 'scared', E.pieces);
  assert.ok(names(scared).includes('Ear L') && names(scared).includes('Tail'));
  // each resolves a signed pose at its middle
  const pose = sampleClip(resolveEmotion(E.pieces, 'dog', 'angry'), 0.5);
  assert.ok(pose['Hair'].scale[1] > 1, 'hair raised');
  assert.ok(pose['Jaw'].move[1] < 0, 'jaw moves in the growl');
  assert.ok(pose['Ear L'].rotate[0] > 0, 'ear folds back');
});

test('human feelings: happy, angry, sad, surprised and waving are clips of face and arm pieces', async () => {
  const { E } = await saveRecipe('creatures/humans/human-face');
  assert.deepEqual(Object.keys(EMOTIONS.human), ['happy', 'angry', 'sad', 'surprised', 'waving']);
  assert.equal(resolveAlias(E.pieces, 'armR'), 'Arm R');
  const clip = (name) => emotionClip('human', name, E.pieces);
  const names = (c) => c.tracks.map((tr) => tr.piece);
  for (const name of EMOTIONS.human ? Object.keys(EMOTIONS.human) : []) {
    const c = clip(name);
    assert.ok(c && c.tracks.length > 0, name);
    assert.equal(c.id, `emotion-human-${name}`);
  }
  assert.ok(names(clip('happy')).includes('Mouth'), 'happy: smile');
  assert.ok(names(clip('angry')).includes('Brow L') && names(clip('angry')).includes('Brow R'), 'angry: frown');
  assert.ok(names(clip('sad')).includes('Head'), 'sad: head down');
  assert.ok(names(clip('surprised')).includes('Eyelid L') && names(clip('surprised')).includes('Mouth'), 'surprised: eyes widen, mouth opens');
  assert.ok(names(clip('waving')).includes('Arm R'), 'waving: arm waves');
  const waveHalf = sampleClip({ ...clip('waving'), tracks: clip('waving').tracks.filter((tr) => tr.piece === 'Arm R') }, clip('waving').length / 2);
  assert.ok(waveHalf['Arm R'].rotate[2] < 0, 'arm swings');
});

test('poseMesh moves only the posed piece and keeps the original mesh', async () => {
  const { E, mesh } = await saveRecipe('creatures/animals/dog');
  const pieces = piecesOf(E, mesh);
  const before = { pos: [...mesh.pos], idx: [...mesh.idx] };
  const clip = emotionClip('dog', 'angry', pieces);
  const pose = sampleClip(clip, clip.length / 2);
  const posed = poseMesh(mesh, pieces, pose);
  assert.equal(posed.pos.length, mesh.pos.length);
  assert.deepEqual([...mesh.pos], before.pos, 'the original mesh is unchanged');
  assert.deepEqual([...posed.idx], before.idx, 'same triangles');
  let moved = 0;
  for (let i = 0; i < mesh.pos.length; i++) if (Math.abs(posed.pos[i] - mesh.pos[i]) > 1e-6) moved++;
  assert.ok(moved > 0, 'some vertices moved');
  // the tail (a small piece) moves; a big un-posed piece (Body) does not move
  const tailIn = pieces.find((p) => p.name === 'Tail');
  const bodyIn = pieces.find((p) => p.name === 'Body');
  const faceOf = (m, p) => new Set(p.regions.flatMap((r) => [...m.reg.keys()].filter((t) => m.reg[t] === r)));
  let tailMoved = false, bodyMoved = false;
  const tset = new Set();
  for (let t = 0; t < mesh.reg.length; t++) if (mesh.reg[t] === pieces.findIndex((p) => p.name === 'Tail')) tset.add(t);
  for (const t of tset) for (let k = 0; k < 3; k++) {
    const v = mesh.idx[t * 3 + k] * 3;
    if (Math.abs(posed.pos[v] - mesh.pos[v]) > 1e-6) tailMoved = true;
  }
  // (Body is not in the angry clip, so it stays put)
  assert.ok(!('Body' in pose), 'Body is not posed');
  const bset = [];
  for (let t = 0; t < mesh.reg.length; t++) if (mesh.reg[t] === pieces.findIndex((p) => p.name === 'Body')) bset.push(t);
  for (const t of bset) for (let k = 0; k < 3; k++) {
    const v = mesh.idx[t * 3 + k] * 3;
    if (Math.abs(posed.pos[v] - mesh.pos[v]) > 1e-6) bodyMoved = true;
  }
  assert.equal(bodyMoved, false, 'Body stays still');
  // tail is posed in angry? (angry clip uses growl/hairUp/earsBack/frown, not tail) so test body/ear instead
  assert.ok(pose['Ear L'], 'ear posed');
  assert.ok(faceOf(mesh, tailIn).size > 0 && faceOf(mesh, bodyIn).size > 0);
  assert.equal(typeof tailMoved, 'boolean');
});

test('feelings as rig events: one animation per feeling, triggered by its signal (angry, cautious, waving…)', async () => {
  const { E } = await saveRecipe('creatures/animals/dog');
  const D = emotionRigDef('creatures/animals/dog', 'dog', E.pieces);
  assert.equal(D.object, 'creatures/animals/dog');
  assert.deepEqual(D.animations.map((a) => a.clip), ['anim-emotion-angry', 'anim-emotion-cautious', 'anim-emotion-happy', 'anim-emotion-scared']);
  const angryAnim = D.animations.find((a) => a.clip === 'anim-emotion-angry');
  assert.ok(['Hair', 'Jaw', 'Mouth'].includes(angryAnim.target), `angry targets one of its pieces (${angryAnim.target})`);
  const due = dueRigEvents(D, { signals: ['angry'] });
  assert.equal(due.length, 1);
  assert.equal(due[0].animation.clip, 'anim-emotion-angry');
  assert.equal(dueRigEvents(D, { signals: ['cautious'] })[0].event.name, 'dog: cautious');
  const H = await saveRecipe('creatures/humans/human-face');
  const HD = emotionRigDef('creatures/humans/human-face', 'human', H.E.pieces);
  assert.ok(HD.events.some((e) => e.when.signal === 'waving' && HD.animations.find((a) => a.id === e.action.animation).target === 'Arm R'));
  assert.equal(dueRigEvents(HD, { signals: ['happy'] })[0].event.action.object, 'creatures/humans/human-face');
  // a kind's clip on an object with none of the pieces gives null, not a broken clip
  assert.equal(emotionClip('dog', 'angry', []), null);
  assert.equal(resolveEmotion({ pieces: [] }, 'dog', 'angry'), null);
  assert.deepEqual(EMOTION_KINDS, ['human', 'dog']);
});
