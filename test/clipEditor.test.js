import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { PreviewClock } from '../src/operator/animAdjust.js';
import { newClip, installCustom } from '../src/ai/customAnims.js';
import { DISCIPLINE_KEYS, DISCIPLINES } from '../src/ai/skills.js';

/**
 * "+ New animation" and its editor (editor/clipEditor.js through rig/overlays.js), on a stand-in
 * DOM: the form makes a clip from blank, a duplicate or a recording; the editor keys the body, the
 * root, an IK point, mirrors and copies poses, puts events on the timeline, sets what it needs,
 * places it in the skill tree (a new discipline too), and saves.
 */
const doc = installFakeDom();
const { openAnimsOverlay, openNewClip, openClipEditor } = await import('../src/rig/overlays.js');
const body = () => doc.body.querySelector('.ov-body');
const q = (sel) => body().querySelector(sel);
const input = (sel, v) => {
  const i = q(sel);
  assert.ok(i, sel);
  i.value = String(v);
  i.dispatch('input');
};
const change = (sel, v) => {
  const i = q(sel);
  assert.ok(i, sel);
  if (i.type === 'checkbox') i.checked = v;
  else i.value = String(v);
  i.dispatch('change');
};

test('+ New animation: on the animations overlay; the form makes it from blank, a duplicate or a recording', () => {
  let opened = 0;
  const A = openAnimsOverlay({ name: 'S1', fig: { allows: () => true } }, { agent: () => ({ kind: 'human', skills: null, kit: {} }), play: () => {}, newClip: () => opened++ });
  q('[data-id="newClip"]').click();
  assert.equal(opened, 1);
  A.overlay.close();
  const made = [];
  const N = openNewClip({ name: 'S1' }, { clips: [['walk', 'Walk'], ['jab', 'Jab']], create: (s) => (made.push(s), 'made') });
  q('[data-id="nc_create"]').click();
  assert.equal(made.length, 0, 'a name first');
  input('[data-id="nc_name"]', 'Spin kick');
  change('[data-id="nc_group"]', '+');
  input('[data-id="nc_newGroup"]', 'Capoeira moves');
  input('[data-id="nc_length"]', 1.4);
  change('[data-id="nc_loop"]', 'loop');
  q('[data-id="nc_create"]').click();
  assert.deepEqual(made[0], { name: 'Spin kick', label: 'Spin kick', group: 'Capoeira moves', from: 'blank', source: null, length: 1.4, loop: true });
  change('[data-id="nc_from"]', 'duplicate');
  change('[data-id="nc_source"]', 'jab');
  q('[data-id="nc_create"]').click();
  assert.equal(made[1].from, 'duplicate');
  assert.equal(made[1].source, 'jab');
  change('[data-id="nc_from"]', 'record');
  q('[data-id="nc_create"]').click();
  assert.equal(made[2].from, 'record');
  N.overlay.close();
});

test('+ New animation from a video (FEAT-3): a video first; its options passed; the tracking’s messages shown as it goes', async () => {
  const made = [];
  let progress = null;
  const N = openNewClip({ name: 'S1' }, { clips: [['walk', 'Walk']], create: (s) => (made.push(s), (progress = s.video.onProgress), new Promise((res) => setTimeout(() => res('Made from 40 of 42 frames'), 5))) });
  input('[data-id="nc_name"]', 'Cartwheel');
  change('[data-id="nc_from"]', 'video');
  q('[data-id="nc_create"]').click();
  assert.equal(made.length, 0, 'a video first');
  const f = q('[data-id="nc_video"]');
  assert.ok(f && f.type === 'file');
  f.files = [{ name: 'cartwheel.mp4' }];
  f.dispatch('change');
  change('[data-id="nc_model"]', 'heavy');
  change('[data-id="nc_mirror"]', true);
  q('[data-id="nc_create"]').click();
  assert.equal(made.length, 1);
  assert.equal(made[0].from, 'video');
  assert.equal(made[0].source, null);
  assert.equal(made[0].video.file.name, 'cartwheel.mp4');
  assert.equal(made[0].video.model, 'heavy');
  assert.equal(made[0].video.mirror, true);
  progress(0.5, 'Tracking: frame 21 of 42');
  assert.match(body().textContent, /frame 21 of 42/);
  q('[data-id="nc_create"]').click();
  assert.equal(made.length, 1, 'not again while it runs');
  await new Promise((r) => setTimeout(r, 20));
  assert.match(body().textContent, /Made from 40 of 42 frames/);
  N.overlay.close();
});

test('the new animation’s editor: keys, root, IK, pose tools, events, needs, the skill tree, save', () => {
  const c = newClip({ name: 'Palm strike', group: 'Close combat', length: 1 });
  installCustom({ clips: {} });
  const clock = new PreviewClock();
  const calls = { changed: 0, onion: [], saved: 0, disc: [] };
  const E = openClipEditor({ name: 'S1' }, c.id, {
    get: () => c,
    clock,
    changed: () => calls.changed++,
    endOf: (t) => (t === 'handR' ? [-0.2, 1.3, 0.45] : [0.1, 0.1, 0]),
    setOnion: (on) => calls.onion.push(on),
    disciplines: () => DISCIPLINE_KEYS.map((k) => [k, DISCIPLINES[k].label, false]),
    nodesOf: (d) => Object.entries(DISCIPLINES[d]?.nodes ?? {}).map(([n, N]) => [n, N.label]),
    makeDiscipline: (D) => (calls.disc.push(D), 'd_capoeira'),
    save: () => (calls.saved++, 'Saved'),
  });
  assert.match(doc.body.querySelector('.ov-head h2').textContent, /New animation: Palm strike/);
  // a bone keyed at the time shown
  q('[data-bone="upperArmR"]').click();
  clock.seek(0.5, c.length);
  E.ui.tick(true);
  input('[data-id="rotz"]', -60);
  assert.equal(c.bones.upperArmR.keys.length, 1);
  assert.ok(Math.abs(c.bones.upperArmR.keys[0][0] - 0.5) < 1e-9);
  assert.ok(Math.abs(c.bones.upperArmR.keys[0][3] + Math.PI / 3) < 1e-9);
  // the root moved forward there
  input('[data-id="root_z"]', 0.4);
  assert.equal(c.root[0][3], 0.4);
  // an IK point pinned where the hand is now
  q('[data-id="pin_handR"]').click();
  assert.deepEqual(c.ik.handR.keys[0], [0.5, -0.2, 1.3, 0.45, 1]);
  // mirror here: the left arm as the right was
  q('[data-id="mirrorHere"]').click();
  assert.ok(Math.abs(c.bones.upperArmL.keys[0][3] - Math.PI / 3) < 1e-9);
  assert.deepEqual(c.ik.handL.keys[0], [0.5, 0.2, 1.3, 0.45, 1]);
  // copy, and paste a frame on
  q('[data-id="copyPose"]').click();
  clock.seek(0.8, c.length);
  q('[data-id="pastePose"]').click();
  assert.equal(c.bones.upperArmL.keys.length, 2);
  // onion skin
  change('[data-id="onion"]', true);
  assert.deepEqual(calls.onion, [true]);
  // an event: a hit window at the time shown, its damage
  change('[data-id="eventType"]', 'hit');
  q('[data-id="addEvent"]').click();
  assert.equal(c.events.length, 1);
  assert.equal(c.events[0].type, 'hit');
  assert.ok(Math.abs(c.events[0].u - 0.8) < 0.02);
  input('[data-id="evdmg0"]', 22);
  assert.equal(c.events[0].damage, 22);
  assert.ok(body().querySelector('[data-event="hit"]'), 'marked on the timeline');
  // what it needs; who plays it
  change('[data-id="hands"]', 'none');
  change('[data-id="kind_dog"]', true);
  assert.equal(c.needs.hands, 'none');
  assert.deepEqual(c.needs.kinds, ['human', 'dog']);
  // the skill tree: kung-fu, tier 2, after strikes
  change('[data-id="discipline"]', 'kungfu');
  assert.equal(c.skill.discipline, 'kungfu');
  change('[data-id="tier"]', 2);
  change('[data-id="req_strikes"]', true);
  assert.equal(c.skill.tier, 2);
  assert.deepEqual(c.skill.requires, ['strikes']);
  // or a new discipline
  change('[data-id="discipline"]', '+');
  input('[data-id="discName"]', 'Capoeira');
  q('[data-id="makeDisc"]').click();
  assert.equal(calls.disc[0].label, 'Capoeira');
  assert.equal(c.skill.discipline, 'd_capoeira');
  q('[data-id="save"]').click();
  assert.equal(calls.saved, 1);
  assert.equal(q('[data-id="msg"]').textContent, 'Saved');
  assert.ok(calls.changed > 5);
  E.overlay.close();
});

test('in the Rig (one transport bar): no preview of its own; the keys several at once; the built-in’s motion under the curves', async () => {
  const { mountClipEditor } = await import('../src/editor/clipEditor.js');
  const { TransportClock } = await import('../src/rig/clipTransport.js');
  const c = newClip({ name: 'Wave', group: 'Other', length: 1 });
  c.bones.upperArmR = { amp: 1, keys: [[0.2, 0.1, 0, 0], [0.5, 0.4, 0, 0], [0.8, 0.1, 0, 0]] };
  c.root = [[0.5, 0, 0.02, 0, 0, 0, 0]];
  const el = doc.createElement('div');
  doc.body.append(el);
  const clock = new TransportClock();
  let changed = 0;
  // (the built-in under it: a swing of 0.6 rad on the arm, a dip of the hips)
  const base = Array.from({ length: 49 }, (_, i) => [0.6 * Math.sin((i / 48) * Math.PI * 2), 0, 0]);
  const keydown = [];
  const add = globalThis.window.addEventListener;
  globalThis.window.addEventListener = (t, f) => (t === 'keydown' ? keydown.push(f) : add(t, f));
  const U = mountClipEditor(el, { get: () => c, clock, transport: true, sections: ['preview', 'keys', 'bones', 'root'], changed: () => changed++, baseOf: (k, name) => (k === 'bone' && name === 'upperArmR' ? base : k === 'root' ? base : null) });
  globalThis.window.addEventListener = add;
  const q2 = (s) => el.querySelector(s);
  assert.equal(keydown.length, 0, 'the transport has the keys');
  assert.equal(q2('[data-id="play"]'), null, 'no play of its own');
  assert.ok(q2('[data-id="time"]') && q2('[data-id="onion"]'));
  // the keys on their line: picked, moved a frame, copied and pasted, scaled, deleted
  const marks = () => q2('[data-id="keyLine"]').children;
  assert.equal(marks().length, 3);
  marks()[1].click();
  marks()[2].dispatch('click', { ctrlKey: true });
  assert.match(q2('[data-id="keyRead"]').textContent, /3 key times · 2 picked/);
  q2('[data-id="keyFwd"]').click();
  assert.ok(Math.abs(c.bones.upperArmR.keys[1][0] - (0.5 + 1 / 30)) < 1e-9, 'a frame later');
  assert.ok(Math.abs(c.root[0][0] - (0.5 + 1 / 30)) < 1e-9, 'every channel with it');
  assert.ok(changed > 0);
  q2('[data-id="keyCopy"]').click();
  clock.seek(0.05, 1);
  q2('[data-id="keyPaste"]').click();
  assert.equal(c.bones.upperArmR.keys.length, 5);
  q2('[data-id="keyAll"]').click();
  q2('[data-id="keyScaleIn"]').click();
  assert.ok(Math.max(...c.bones.upperArmR.keys.map((k) => k[0])) < 0.8, 'drawn together');
  q2('[data-id="keyNone"]').click();
  q2('[data-id="keyDelete"]').click();
  assert.match(q2('[data-id="keyRead"]').textContent, /Pick keys first/);
  // the curves: the built-in's faint line under the keyed one
  q2('[data-bone="upperArmR"]').click();
  const svg = el.querySelector('.ae-curves').children[0];
  const paths = svg.children.filter((x) => x.tagName?.toLowerCase() === 'path');
  assert.equal(paths.length, 2);
  assert.equal(paths[0].dataset.base, '1', 'the built-in’s motion, faint, under the keyed curve');
  U.dispose();
  el.remove?.();
});
