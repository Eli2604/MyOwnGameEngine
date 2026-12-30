// WP-EMOLANE (FEAT-375; the user's answer 558, the lead's triage of 785): the emotion lane in the Rig's clip timeline. A
// clip's emotion keys (WP-EMOKEYS: clip.emotions) added, picked, moved, copied and deleted by hand, each an emotion, an
// amount, a hold and an ease in and out, the blend they give his face drawn along the clip, a click or a drag on the lane
// scrubbing there; the same keys the clip file and the assistant keep (rig/emotionLane.js, editor/clipEditor.js 'emotions').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { PreviewClock } from '../src/operator/animAdjust.js';
import { normalizeClip } from '../src/ai/customAnims.js';
import { FEEL, normalizeEmotionKeys, emotionTrackAt } from '../src/sim/emotionKeys.js';
import { ClipHistory } from '../src/rig/clipHistory.js';
import {
  EMO_LANE, laneKeys, addEmotionKey, setEmotionKey, moveEmotionKeys, deleteEmotionKeys, copyEmotionKeys, pasteEmotionKeys,
  keySpan, keyWeight, laneBlend, keyNear, emotionColour,
} from '../src/rig/emotionLane.js';

const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

test('the lane\'s numbers are in src/files/rules/emotionLane.json', () => {
  assert.ok(EMO_LANE.height > 0 && EMO_LANE.width > 0 && EMO_LANE.keyR > 0 && EMO_LANE.pickPx > 0 && EMO_LANE.dragPx >= 0 && EMO_LANE.curveSamples > 8);
  const N = EMO_LANE.newKey;
  assert.ok(N.easeIn >= 0 && N.easeOut >= 0 && N.for > 0 && N.amount > 0 && typeof N.emotion === 'string');
  assert.ok(EMO_LANE.colours.length > 1);
  assert.match(emotionColour('anger'), /^#[0-9a-f]{6}$/i);
});

test('keys made, changed, moved, copied, pasted and deleted by hand: the clip keeps them as the file and WP-EMOKEYS do', () => {
  const c = normalizeClip({ name: 'Lane', length: 4 });
  assert.equal(c.emotions, undefined);
  assert.deepEqual(laneKeys(c), []);
  // a key at 0.5: the rules file's new key, written onto it
  const A = addEmotionKey(c, 0.5, { emotion: 'anger' });
  const N = EMO_LANE.newKey;
  assert.deepEqual(A, { u: 0.5, emotion: 'anger', amount: N.amount, for: N.for, easeIn: N.easeIn, easeOut: N.easeOut });
  assert.equal(addEmotionKey(c, 0.2, { emotion: 'no such feeling' }), null, 'an unknown name refused');
  const B = addEmotionKey(c, 0.1);
  assert.equal(B.emotion, N.emotion);
  assert.deepEqual(c.emotions.map((k) => k.u), [0.1, 0.5], 'kept by phase');
  // the same format: normalizeEmotionKeys and normalizeClip keep them as they are
  assert.deepEqual(normalizeEmotionKeys(c.emotions), c.emotions);
  assert.deepEqual(normalizeClip(JSON.parse(JSON.stringify(c))).emotions, c.emotions);
  // a key changed: the same object, checked (amount within the file's range), side and ease cleared with null
  assert.ok(setEmotionKey(c, A, { amount: 9, side: 'left', emotion: 'smirk' }));
  assert.equal(A.amount, FEEL.amount.range[1]);
  assert.equal(A.side, 'left');
  assert.equal(A.emotion, 'smirk');
  assert.ok(setEmotionKey(c, A, { side: null, easeIn: null }));
  assert.equal(A.side, undefined);
  assert.equal(A.easeIn, undefined, 'no ease of its own: the file\'s at play');
  assert.equal(keySpan(A, 4).easeIn, FEEL.easeIn);
  assert.equal(setEmotionKey(c, { u: 0, emotion: 'joy' }, { amount: 1 }), false, 'not one of the clip\'s');
  // moved (within 0..1), the order kept by phase
  moveEmotionKeys(c, [B], 0.6);
  assert.equal(B.u, 0.7);
  assert.deepEqual(c.emotions.map((k) => k.emotion), ['smirk', N.emotion]);
  moveEmotionKeys(c, [B], 5);
  assert.equal(B.u, 1);
  // copied with their spacing and pasted from 0.2 on
  const P = copyEmotionKeys(c, [A, B]);
  assert.deepEqual(P.keys.map((k) => k.du), [0, 0.5]);
  assert.equal(copyEmotionKeys(c, []), null);
  const pasted = pasteEmotionKeys(c, P, 0.2);
  assert.deepEqual(pasted.map((k) => k.u), [0.2, 0.7]);
  assert.equal(c.emotions.length, 4);
  assert.ok(pasted.every((k) => !('du' in k)));
  // deleted; none left: the clip has no emotions (as normalizeClip keeps a clip with none)
  assert.equal(deleteEmotionKeys(c, pasted), 2);
  assert.equal(deleteEmotionKeys(c, [A, B]), 2);
  assert.equal(c.emotions, undefined);
});

test('the blend drawn is what plays: emotionTrackAt\'s answer, each key eased in, held, eased out', () => {
  const L = 10;
  const keys = normalizeEmotionKeys([{ u: 0.1, emotion: 'anger', for: 3, easeIn: 0.4, easeOut: 0.6 }, { u: 0.5, emotion: 'joy', amount: 0.8 }]);
  const B = laneBlend(keys, L, 200);
  assert.equal(B.length, 201);
  for (const s of B) {
    const r = emotionTrackAt(keys, s.u * L, L, {});
    if (!r) assert.equal(s.i, -1);
    else {
      assert.equal(s.name, r.name);
      assert.ok(near(s.w, r.w));
      assert.equal(keys[s.i].emotion, r.name, 'i: the key showing');
    }
  }
  // a key's own weight, as if alone
  assert.equal(keyWeight(keys[0], 0.5, L), 0);
  assert.ok(near(keyWeight(keys[0], 1.2, L), 0.5));
  assert.equal(keyWeight(keys[0], 2, L), 1);
  const S = keySpan(keys[1], L);
  assert.equal(S.from, 5);
  assert.equal(S.until, 5 + FEEL.hold);
  assert.equal(S.end, S.until + FEEL.easeOut);
  assert.equal(keyNear(keys, 0.11, 0.02), keys[0]);
  assert.equal(keyNear(keys, 0.3, 0.02), null);
  assert.deepEqual(laneBlend([], L, 4).map((s) => s.i), [-1, -1, -1, -1, -1]);
});

test('undo and redo: the clip\'s history (rig/clipHistory.js) puts its emotion keys back', () => {
  const c = normalizeClip({ name: 'Undo', length: 2 });
  const H = new ClipHistory(c);
  addEmotionKey(c, 0.25, { emotion: 'fear' });
  H.commit(c, 0);
  H.cut();
  addEmotionKey(c, 0.75, { emotion: 'joy' });
  H.commit(c, 1000);
  assert.equal(c.emotions.length, 2);
  assert.ok(H.undo(c));
  assert.deepEqual(c.emotions.map((k) => k.emotion), ['fear']);
  assert.ok(H.undo(c));
  assert.equal(c.emotions, undefined);
  assert.ok(H.redo(c));
  assert.deepEqual(c.emotions.map((k) => k.emotion), ['fear']);
});

test('the lane in the clip editor: keys from the file shown; added, picked, dragged, set, copied, deleted; a click scrubs', async () => {
  const doc = installFakeDom();
  const { openClipEditor } = await import('../src/rig/overlays.js');
  const body = () => doc.body.querySelector('.ov-body');
  const q = (sel) => body().querySelector(sel);
  const qa = (sel) => body().querySelectorAll(sel);
  // a clip as its file has it (or as the assistant's keyClip left it): two emotion keys
  const c = normalizeClip({ name: 'Grumpy', length: 4, emotions: [{ u: 0.25, emotion: 'anger', for: 1 }, { u: 0.75, emotion: 'joy', amount: 0.8 }] });
  const clock = new PreviewClock();
  const calls = { changed: 0, cut: 0, seek: [] };
  const E = openClipEditor({ name: 'S1' }, c.id, {
    get: () => c,
    clock,
    sections: ['keys', 'emotions'],
    changed: () => calls.changed++,
    cut: () => calls.cut++,
    seek: (u) => (calls.seek.push(u), clock.seek(u, c.length)),
  });
  const lane = q('[data-id="emoLane"]');
  assert.ok(lane, 'the lane');
  assert.equal(qa('[data-emo-key]').length, 2, 'the file\'s keys on the lane');
  assert.ok(qa('[data-blend]').length >= 2, 'the blend drawn, a run per key showing');
  assert.equal(qa('[data-env]').length, 2, 'each key\'s own ease and hold');
  // the fake DOM's box: left 16, 760 wide
  const X = (u) => 16 + u * 760;
  // a click on the lane away from the keys: the time there (his face with it), nothing picked
  lane.dispatch('pointerdown', { clientX: X(0.5) });
  lane.dispatch('pointerup', {});
  assert.ok(near(calls.seek.at(-1), 0.5, 1e-9));
  // a drag on the lane scrubs
  lane.dispatch('pointerdown', { clientX: X(0.1) });
  lane.dispatch('pointermove', { clientX: X(0.4) });
  lane.dispatch('pointerup', {});
  assert.ok(near(calls.seek.at(-1), 0.4, 1e-9));
  assert.equal(calls.cut, 0, 'a scrub is no edit');
  // a key picked by a click on it: its fields shown
  lane.dispatch('pointerdown', { clientX: X(0.25) });
  lane.dispatch('pointerup', {});
  assert.equal(q('[data-emo-key="0"]').dataset.on, '1');
  assert.equal(q('[data-id="emoName"]').value, 'anger');
  // dragged: moved by the drag (0.1 of the clip), one undo step when let go
  lane.dispatch('pointerdown', { clientX: X(0.25) });
  lane.dispatch('pointermove', { clientX: X(0.35) });
  lane.dispatch('pointerup', {});
  assert.ok(near(c.emotions[0].u, 0.35, 1e-3), `moved to ${c.emotions[0].u}`);
  assert.equal(calls.cut, 1);
  assert.ok(calls.changed > 0);
  // its emotion, amount, hold and ease set
  const sel = q('[data-id="emoName"]');
  sel.value = 'fear';
  sel.dispatch('change');
  assert.equal(c.emotions[0].emotion, 'fear');
  const set = (id, v) => {
    const i = q(`[data-id="${id}"]`);
    i.value = String(v);
    i.dispatch('input');
  };
  set('emoAmount', 1.2);
  set('emoFor', 0.5);
  set('emoEaseIn', 0.2);
  set('emoEaseOut', 1);
  assert.deepEqual({ ...c.emotions[0] }, { u: 0.35, emotion: 'fear', amount: 1.2, for: 0.5, easeIn: 0.2, easeOut: 1 });
  // ＋ Key here: at the time shown, like the one picked
  clock.seek(0.6, c.length);
  E.ui.tick(true);
  q('[data-id="emoAdd"]').click();
  assert.equal(c.emotions.length, 3);
  const added = c.emotions.find((k) => near(k.u, 0.6, 2e-3));
  assert.ok(added, 'at the time shown');
  assert.equal(added.emotion, 'fear');
  // a double click on an empty place adds one there
  lane.dispatch('dblclick', { clientX: X(0.05) });
  assert.equal(c.emotions.length, 4);
  // copy the picked (the one just added) and paste at 0.9
  q('[data-id="emoCopy"]').click();
  clock.seek(0.9, c.length);
  E.ui.tick(true);
  q('[data-id="emoPaste"]').click();
  assert.equal(c.emotions.length, 5);
  assert.ok(c.emotions.some((k) => near(k.u, 0.9, 2e-3)));
  // All, then ✕ Delete: none left, the clip with no emotions
  q('[data-id="emoAll"]').click();
  q('[data-id="emoDelete"]').click();
  assert.equal(c.emotions, undefined);
  assert.equal(qa('[data-emo-key]').length, 0);
});

test('the Rig mounts the lane in its Clips folder, scrubbing held, one undo history; the held face gets its time', () => {
  const stage = readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(stage, /sections: \['keys', 'emotions', 'bones', 'root', 'ik'\]/);
  assert.match(stage, /seek: \(u\) => trSeek\(u\)/);
  assert.match(stage, /cut: \(\) => trHistFlush\(true\)/);
  assert.match(stage, /faceHeldDt = e === TR\.e && heldFeel \? dt : 0/);
  const rig = readFileSync(new URL('../src/operator/rig.js', import.meta.url), 'utf8');
  assert.match(rig, /this\.updateFace\(dt > 0 \? dt : this\.faceHeldDt \|\| 0\)/);
});
