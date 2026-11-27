import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ClipHistory, keyTimes, moveKeys, deleteKeys, scaleKeys, copyKeys, pasteKeys } from '../src/rig/clipHistory.js';

/**
 * Editing a clip step by step (rig/clipHistory.js): each edit a step to undo and redo (a drag's
 * run of changes one step, ended by cut()), put back into the very clip object that is played;
 * and the keys several at once: all the channels' keys at the picked phases moved, deleted,
 * scaled in time, copied and pasted.
 */
const clip = () => ({
  id: 'c_edit_walk', length: 1.1, loop: true, base: 'walk',
  bones: { thighL: { amp: 1, keys: [[0.2, 0.1, 0, 0], [0.5, 0.3, 0, 0], [0.8, -0.1, 0, 0]] }, spine: { amp: 1, keys: [[0.5, 0, 0.2, 0]] } },
  root: [[0.5, 0, 0.05, 0, 0, 0, 0]],
  ik: { handL: { keys: [[0.2, 0.1, 1, 0.3, 1]] } },
  events: [],
});

test('undo and redo: each edit a step, in the same clip object; a drag one step; a new edit drops the redo', () => {
  const c = clip();
  const H = new ClipHistory(c);
  assert.equal(H.canUndo, false);
  c.bones.thighL.keys[1][1] = 0.5;
  assert.equal(H.commit(c, 1000), true);
  // a drag: many changes close together, one step
  c.bones.spine.keys[0][2] = 0.3;
  H.commit(c, 2000);
  c.bones.spine.keys[0][2] = 0.4;
  H.commit(c, 2100);
  c.bones.spine.keys[0][2] = 0.5;
  H.commit(c, 2200);
  H.cut();
  assert.equal(H.undoS.length, 2, 'two steps');
  const same = c;
  assert.equal(H.undo(c), true);
  assert.equal(c, same, 'the same object (the one the figure plays)');
  assert.equal(c.bones.spine.keys[0][2], 0.2, 'the whole drag undone at once');
  assert.equal(c.bones.thighL.keys[1][1], 0.5, 'the edit before it kept');
  H.undo(c);
  assert.equal(c.bones.thighL.keys[1][1], 0.3, 'back as it was');
  assert.equal(H.canUndo, false);
  assert.equal(H.redo(c), true);
  assert.equal(c.bones.thighL.keys[1][1], 0.5, 'redone');
  assert.equal(H.canRedo, true);
  c.root[0][2] = 0.1;
  H.commit(c, 5000);
  assert.equal(H.canRedo, false, 'a new edit: nothing to redo');
  // a key added then undone: gone again (lists restored, not merged)
  H.cut();
  c.bones.head = { amp: 1, keys: [[0.4, 0.2, 0, 0]] };
  H.commit(c, 9000);
  H.undo(c);
  assert.equal(c.bones.head, undefined);
  // (a baked clip's base undone too)
  H.cut();
  c.base = '_rest';
  H.commit(c, 12000);
  H.undo(c);
  assert.equal(c.base, 'walk');
});

test('the keys several at once: picked by phase over all channels; moved, deleted, scaled, copied and pasted', () => {
  const c = clip();
  assert.deepEqual(keyTimes(c), [0.2, 0.5, 0.8]);
  // moved a little later: every channel's key at 0.5 together
  let sel = moveKeys(c, [0.5], 0.05);
  assert.deepEqual(sel, [0.55]);
  assert.equal(c.bones.thighL.keys[1][0], 0.55);
  assert.equal(c.bones.spine.keys[0][0], 0.55);
  assert.equal(c.root[0][0], 0.55);
  assert.deepEqual(keyTimes(c), [0.2, 0.55, 0.8]);
  // scaled in time about the first picked: spread out
  sel = scaleKeys(c, [0.2, 0.55, 0.8], 0.5);
  assert.deepEqual(keyTimes(c).map((u) => +u.toFixed(3)), [0.2, 0.375, 0.5]);
  assert.equal(c.ik.handL.keys[0][0], 0.2, 'the pivot stays');
  // copied and pasted later: the values with them
  const P = copyKeys(c, [0.2, 0.375]);
  assert.equal(+P.span.toFixed(3), 0.175);
  const at = pasteKeys(c, P, 0.7);
  assert.deepEqual(at.map((u) => +u.toFixed(3)), [0.7, 0.875]);
  assert.equal(c.bones.thighL.keys.find((k) => Math.abs(k[0] - 0.7) < 1e-6)[1], 0.1, 'the value of the key copied');
  assert.equal(c.ik.handL.keys.length, 2);
  // deleted: every channel's keys there, the lists left empty taken out
  const n = deleteKeys(c, [0.375, 0.875]);
  assert.ok(n >= 3);
  assert.equal(c.bones.spine, undefined, 'its only keys gone: the bone too');
  assert.equal(c.root.length, 0);
  // a key moved onto another's phase: the one moved wins
  const d = clip();
  moveKeys(d, [0.2], 0.3);
  assert.equal(d.bones.thighL.keys.length, 2);
  assert.equal(d.bones.thighL.keys[0][1], 0.1, 'the moved key kept at 0.5');
});
