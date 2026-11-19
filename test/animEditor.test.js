import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { clipInfo } from '../src/operator/rig.js';
import { PreviewClock, defaultAdjust, periodOf } from '../src/operator/animAdjust.js';

/**
 * The Rig's animation editor (editor/animEditor.js in rig/overlays.js openAnimEditor), on a
 * stand-in DOM: ✏️ Edit on an animation's card opens it; its timing, its bones keyed at the time
 * shown, its IK ends, the foot lock, the ghost, the preview's frames, save and reset change the
 * clip's adjustment as they say.
 */
const doc = installFakeDom();
const { openAnimsOverlay, openAnimEditor } = await import('../src/rig/overlays.js');
const body = () => doc.body.querySelector('.ov-body');
const q = (sel) => body().querySelector(sel);
const input = (sel, v) => {
  const i = q(sel);
  assert.ok(i, sel);
  i.value = String(v);
  i.dispatch('input');
};
const tick = (sel, on) => {
  const i = q(sel);
  assert.ok(i, sel);
  i.checked = on;
  i.dispatch('change');
};
const button = (text) => body().querySelectorAll('button').find((b) => b.textContent.startsWith(text));

test('✏️ Edit on an animation card opens the editor on it (the card itself still plays it)', () => {
  const played = [], edited = [];
  const e = { name: 'Soldier 1', play: (a) => played.push(a), fig: { allows: () => true } };
  const A = openAnimsOverlay(e, { agent: () => ({ kind: 'human', skills: null, kit: { primary: 'rifle' } }), play: (id) => played.push(id), edit: (id) => edited.push(id), edited: (id) => id === 'run' });
  const ed = q('[data-edit="walk"]');
  assert.ok(ed, 'on the card');
  assert.match(ed.textContent, /Edit/);
  ed.click();
  assert.deepEqual(edited, ['walk']);
  assert.deepEqual(played, [], 'not played by the edit');
  assert.ok(q('[data-edit="run"]').classList.contains('adj'), 'the adjusted one marked');
  // (none on one he cannot play)
  const aim = q('[data-clip="bowDraw"]');
  assert.equal(aim.disabled, true);
  assert.equal(aim.querySelector('[data-edit]'), null);
  A.overlay.close();
});

test('the editor: timing, a bone keyed at the time shown, its curves, IK, foot lock, ghost, frames, save and reset', () => {
  const info = clipInfo('walk');
  const anim = {};
  let changed = 0;
  const calls = { ghost: [], gizmos: [], bone: [], save: [], reset: [] };
  const clock = new PreviewClock();
  const E = openAnimEditor({ name: 'Knight 1' }, 'walk', {
    info,
    clock,
    get: () => (anim.walk ??= defaultAdjust()),
    changed: () => changed++,
    reading: () => ({ slide: { L: 0.3, R: 0.25 }, locked: { L: true, R: false }, reach: { handL: 0, handR: 0.04, footL: 0, footR: 0 } }),
    setGhost: (on) => calls.ghost.push(on),
    setGizmos: (on) => calls.gizmos.push(on),
    selectBone: (b) => calls.bone.push(b),
    scopes: [['agent', 'him'], ['archetype', 'every knight']],
    save: (s) => (calls.save.push(s), 'Saved'),
    reset: (s) => {
      calls.reset.push(s);
      delete anim.walk;
      return 'As made';
    },
  });
  assert.match(doc.body.querySelector('.ov-head h2').textContent, /Walk · Knight 1/);
  assert.ok(doc.body.querySelector('.ov-back').classList.contains('dock'), 'docked beside the figure');
  // timing: length, speed, loop, ease, blends; the period shown
  input('[data-id="length"]', 2.2);
  assert.equal(anim.walk.length, 2.2);
  input('[data-id="speed"]', 2);
  assert.equal(anim.walk.speed, 2);
  E.ui.tick();
  assert.match(q('[data-id="period"]').textContent, /Period 1\.10 s/);
  const loop = q('[data-id="loop"]');
  loop.value = 'once';
  loop.dispatch('change');
  assert.equal(anim.walk.loop, 'once');
  input('[data-id="ease"]', 0.4);
  input('[data-id="blendIn"]', 0.5);
  input('[data-id="blendOut"]', -0.05);
  assert.equal(anim.walk.ease, 0.4);
  assert.equal(anim.walk.blendIn, 0.5);
  assert.equal(anim.walk.blendOut, null, 'as called');
  assert.ok(changed >= 6);
  // a bone picked: its amplitude, its rotation keyed at the time shown, its curves
  q('[data-bone="chest"]').click();
  assert.deepEqual(calls.bone, ['chest']);
  assert.ok(q('[data-bone="chest"]').classList.contains('on'));
  input('[data-id="amp"]', 1.5);
  assert.equal(anim.walk.bones.chest.amp, 1.5);
  const T = periodOf(anim.walk, info.duration);
  clock.seek(0.5, T);
  E.ui.tick(true);
  input('[data-id="rotx"]', 20);
  const K = anim.walk.bones.chest.keys;
  assert.equal(K.length, 1);
  assert.ok(Math.abs(K[0][0] - clock.phase(anim.walk, info.duration, true)) < 1e-9, 'at the time shown');
  assert.ok(Math.abs(K[0][1] - (20 * Math.PI) / 180) < 1e-9);
  assert.equal(clock.playing, false, 'paused to key');
  const curves = body().querySelectorAll('svg').filter((s) => /°/.test(s.dataset.channel ?? ''));
  assert.equal(curves.length, 3, 'x, y, z');
  assert.equal(curves[0].querySelectorAll('circle').length, 1, 'the key on it');
  assert.ok(q('[data-bone="chest"]').classList.contains('adj'));
  // the root keyed the same way
  input('[data-id="root_height"]', 0.05);
  assert.equal(anim.walk.root.length, 1);
  assert.equal(anim.walk.root[0][1], 0.05);
  // IK: the right hand on, its target moved, its weight; the readout of its reach
  tick('[data-id="ik_handR"]', true);
  assert.deepEqual(anim.walk.ik.handR, { w: 1, off: [0, 0, 0], pole: null, reach: 1 });
  input('[data-id="iko1_handR"]', 10);
  input('[data-id="ikw_handR"]', 0.5);
  assert.deepEqual(anim.walk.ik.handR.off, [0, 0.1, 0]);
  assert.equal(anim.walk.ik.handR.w, 0.5);
  tick('[data-id="ikpole_handR"]', false);
  assert.ok(Array.isArray(anim.walk.ik.handR.pole), 'the elbow pointed');
  input('[data-id="ikr_handR"]', 0.8);
  assert.equal(anim.walk.ik.handR.reach, 0.8);
  E.ui.tick();
  assert.match(body().querySelector('[data-ik="handR"]').textContent, /Out of reach by 4 cm/);
  // the feet locked; the slide shown
  tick('[data-id="footLock"]', true);
  assert.equal(anim.walk.footLock, true);
  E.ui.tick();
  assert.match(q('[data-id="slide"]').textContent, /left 30 cm\/s, right 25 cm\/s · locked: left/);
  // before / after: the ghost; the targets on the figure
  tick('[data-id="ghost"]', true);
  tick('[data-id="gizmos"]', false);
  assert.deepEqual(calls.ghost, [true]);
  assert.deepEqual(calls.gizmos, [false]);
  // the preview: 1/24, stepped ◀ ▶, the scrub
  const rate = q('[data-id="rate"]');
  rate.value = '0';
  rate.dispatch('change');
  assert.equal(clock.fps, 0);
  const f0 = clock.frame(T, false);
  q('[data-id="stepFwd"]').click();
  assert.equal(clock.frame(T, false), f0 + 1);
  q('[data-id="stepBack"]').click();
  q('[data-id="stepBack"]').click();
  assert.equal(clock.frame(T, false), f0 - 1);
  input('[data-id="scrub"]', 250);
  assert.ok(Math.abs(clock.t - 0.25 * T) < 1e-9);
  assert.match(q('[data-id="time"]').textContent, /frame \d+ \/ \d+/);
  // save, for him or every knight; reset
  const scope = q('[data-id="scope"]');
  scope.value = 'archetype';
  scope.dispatch('change');
  button('💾 Save').click();
  assert.deepEqual(calls.save, ['archetype']);
  assert.equal(q('[data-id="msg"]').textContent, 'Saved');
  button('↺ Reset').click();
  assert.deepEqual(calls.reset, ['archetype']);
  assert.equal(anim.walk.length, null, 'as made');
  assert.equal(+q('[data-id="length"]').value, info.duration);
  E.overlay.close();
  assert.equal(doc.body.querySelector('.ov-back'), null);
});
