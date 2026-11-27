import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

/**
 * The Rig's transport bar and Save row (rig/clipTransport.js) on a stand-in DOM: its clock holds
 * the exact time it was paused at and steps a frame from there, loops or stops at the end, plays
 * at its speed; the bar plays, pauses (Space), steps (the arrow keys) and scrubs through what it is
 * told, shows the time and frame and the clip's mark (overridden, edited); the Save row saves,
 * saves as (a name and a group) and reverts, each enabled only when it can be.
 */
const doc = installFakeDom();
const { TransportClock, mountTransport, mountSaveRow } = await import('../src/rig/clipTransport.js');

test('the clock: paused it holds the very time, a step is a frame from there; loop or held at the end; its speed', () => {
  const C = new TransportClock();
  assert.equal(C.playing, false);
  C.t = 0.4321;
  assert.equal(C.shown(0.85, false), 0.4321, 'not snapped to a frame');
  C.fps = 30;
  C.step(1, 0.85, false);
  assert.ok(Math.abs(C.t - (0.4321 + 1 / 30)) < 1e-9);
  C.step(-2, 0.85, false);
  assert.ok(Math.abs(C.t - (0.4321 - 1 / 30)) < 1e-9);
  C.step(-100, 0.85, false);
  assert.equal(C.t, 0, 'held at the start (once)');
  C.step(-1, 1, true);
  assert.ok(Math.abs(C.t - (1 - 1 / 30)) < 1e-9, 'round the end (looping)');
  C.t = 0.8;
  C.playing = true;
  C.loop = false;
  C.advance(0.2, 0.85, false);
  assert.equal(C.t, 0.85);
  assert.equal(C.playing, false, 'loop off: stopped on its last frame');
  C.loop = true;
  C.playing = true;
  C.t = 0.8;
  C.advance(0.1, 0.85, false);
  assert.ok(Math.abs(C.t - 0.05) < 1e-9, 'loop on: again from the start');
  C.speed = 0.5;
  C.advance(0.1, 0.85, false);
  assert.ok(Math.abs(C.t - 0.1) < 1e-9, 'at half speed');
  assert.ok(Math.abs(C.u(0.85, false) - 0.1 / 0.85) < 1e-9);
});

test('the bar: play and pause (Space), step (the arrows), scrub; the time, the clip and its mark', () => {
  const C = new TransportClock();
  const calls = [];
  const S = { id: 'vaultStep', label: 'Vault (step-over)', T: 0.85, loops: false, overridden: false, edited: false };
  let state = S;
  // (the keys: the bar's window listener)
  let keydown = null;
  const add = globalThis.window.addEventListener;
  globalThis.window.addEventListener = (t, f) => (t === 'keydown' ? (keydown = f) : add(t, f));
  const el = doc.createElement('div');
  const T = mountTransport(el, {
    clock: C,
    state: () => state,
    pause: () => (calls.push('pause'), (C.playing = false)),
    play: () => (calls.push('play'), (C.playing = true)),
    step: (k) => calls.push('step' + k),
    seek: (u) => calls.push('seek' + u),
    paths: (on) => calls.push('paths' + on),
    active: () => true,
  });
  globalThis.window.addEventListener = add;
  const q = (id) => el.querySelector(`[data-id="${id}"]`);
  assert.ok(q('trPlay') && q('trBack') && q('trFwd') && q('trScrub') && q('trSpeed') && q('trLoop') && q('trPaths'));
  assert.equal(q('trName').textContent, 'Vault (step-over)');
  q('trPlay').click();
  assert.deepEqual(calls, ['play']);
  T.tick();
  assert.equal(q('trPlay').textContent, '⏸');
  keydown({ code: 'Space', target: doc.body, preventDefault() {} });
  assert.equal(calls.at(-1), 'pause');
  keydown({ code: 'ArrowRight', target: doc.body, preventDefault() {} });
  keydown({ code: 'ArrowLeft', target: doc.body, preventDefault() {} });
  assert.deepEqual(calls.slice(-2), ['step1', 'step-1']);
  // (typing in a field: the keys are its)
  keydown({ code: 'Space', target: Object.assign(doc.createElement('input'), { type: 'text' }), preventDefault() {} });
  assert.equal(calls.at(-1), 'step-1');
  q('trFwd').click();
  assert.equal(calls.at(-1), 'step1');
  const s = q('trScrub');
  s.value = '500';
  s.dispatch('input');
  assert.equal(calls.at(-1), 'seek0.5');
  // the time and frame read out
  C.t = 0.5;
  T.tick();
  assert.match(q('trTime').textContent, /0\.50 \/ 0\.85 s · 15\/26/);
  // speed and loop
  const sp = q('trSpeed');
  sp.value = '0.25';
  sp.dispatch('change');
  assert.equal(C.speed, 0.25);
  q('trLoop').click();
  assert.equal(C.loop, false);
  q('trPaths').click();
  assert.equal(calls.at(-1), 'pathsfalse');
  // the marks
  state = { ...S, overridden: true };
  T.tick();
  assert.equal(q('trMark').textContent, '● overridden');
  state = { ...S, edited: true };
  T.tick();
  assert.equal(q('trMark').textContent, '● edited, not saved');
  state = null;
  T.tick();
  assert.equal(T.el.hidden, true, 'nothing played: no bar');
  T.dispose();
});

test('the Save row: Save when edited, Save as a name and a group, Revert on an overridden built-in', () => {
  let state = { id: 'vaultStep', label: 'Vault (step-over)', builtin: true, overridden: false, edited: false };
  const got = [];
  const el = doc.createElement('div');
  const R = mountSaveRow(el, {
    state: () => state,
    save: () => (got.push('save'), 'Saved'),
    saveAs: (o) => (got.push(o), 'Saved as'),
    revert: () => (got.push('revert'), 'As made'),
    groups: () => ['Moving', 'Other'],
  });
  const q = (id) => el.querySelector(`[data-id="${id}"]`);
  assert.equal(q('clipSave').disabled, true, 'nothing to save');
  assert.equal(q('clipRevert').disabled, true, 'nothing to revert');
  state = { ...state, edited: true };
  R.refresh();
  assert.equal(q('clipSave').disabled, false);
  assert.equal(q('clipRevert').disabled, false, 'an edit not saved can be dropped');
  assert.equal(q('saveMark').textContent, '● edited');
  q('clipSave').click();
  assert.equal(got.at(-1), 'save');
  assert.equal(q('saveMsg').textContent, 'Saved');
  state = { ...state, edited: false, overridden: true };
  R.refresh();
  assert.equal(q('saveMark').textContent, '● overridden');
  q('clipRevert').click();
  assert.equal(got.at(-1), 'revert');
  // Save as: the form, its name (given) and group
  q('clipSaveAs').click();
  assert.equal(R.form.hidden, false);
  assert.equal(q('saveAsName').value, 'Vault (step-over) (edited)');
  q('saveAsName').value = '';
  q('saveAsOk').click();
  assert.equal(q('saveMsg').textContent, 'Give it a name');
  q('saveAsName').value = 'Step onto it';
  const g = q('saveAsGroup');
  g.value = 'Moving';
  g.dispatch('change');
  q('saveAsOk').click();
  assert.deepEqual(got.at(-1), { name: 'Step onto it', group: 'Moving' });
  assert.equal(R.form.hidden, true);
  // a custom clip: no Revert
  state = { id: 'c_x', label: 'X', builtin: false, overridden: false, edited: true };
  R.refresh();
  assert.equal(q('clipRevert').hidden, true);
});

test('undo and redo on the bar (↶ ↷, Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z); the skeleton and the flow toggled; the dragon: the skeleton only', async () => {
  const { stackBottom, mountFlowOptions, FLOW0 } = await import('../src/rig/clipTransport.js');
  const C = new TransportClock();
  const calls = [];
  let state = { id: 'walk', label: 'Walk', T: 1.1, loops: true, canUndo: false, canRedo: false };
  let keydown = null;
  const add = globalThis.window.addEventListener;
  globalThis.window.addEventListener = (t, f) => (t === 'keydown' ? (keydown = f) : add(t, f));
  const el = doc.createElement('div');
  const F = FLOW0();
  const T = mountTransport(el, {
    clock: C,
    state: () => state,
    undo: () => calls.push('undo'),
    redo: () => calls.push('redo'),
    skeleton: (m) => calls.push('skel:' + m),
    flow: (f) => calls.push('flow:' + ['trails', 'onion', 'strobe', 'arrows'].filter((k) => f[k]).join()),
    flowState: F,
    active: () => true,
  });
  globalThis.window.addEventListener = add;
  const q = (id) => el.querySelector(`[data-id="${id}"]`);
  T.tick();
  assert.equal(q('trUndo').disabled, true, 'nothing to undo');
  state = { ...state, canUndo: true };
  T.tick();
  assert.equal(q('trUndo').disabled, false);
  assert.equal(q('trRedo').disabled, true);
  q('trUndo').click();
  keydown({ code: 'KeyZ', ctrlKey: true, target: doc.body, preventDefault() {} });
  keydown({ code: 'KeyY', ctrlKey: true, target: doc.body, preventDefault() {} });
  keydown({ code: 'KeyZ', ctrlKey: true, shiftKey: true, target: doc.body, preventDefault() {} });
  assert.deepEqual(calls, ['undo', 'undo', 'redo', 'redo']);
  // (typing in a field: its own undo)
  keydown({ code: 'KeyZ', ctrlKey: true, target: Object.assign(doc.createElement('input'), { type: 'text' }), preventDefault() {} });
  assert.equal(calls.length, 4);
  // the skeleton and the flow
  const s = q('trSkel');
  s.value = 'ghost';
  s.dispatch('change');
  assert.equal(calls.at(-1), 'skel:ghost');
  q('trTrails').click();
  q('trStrobe').click();
  assert.equal(calls.at(-1), 'flow:trails,strobe');
  assert.equal(F.trails && F.strobe, true, 'the options the stage reads');
  assert.equal(q('trOnion').getAttribute('aria-pressed'), 'false');
  // the dragon: no clip, only the skeleton on the bar
  state = { only: 'skeleton', label: '🐉 The dragon' };
  T.tick();
  assert.equal(T.el.hidden, false);
  assert.equal(q('trPlay').hidden, true);
  assert.ok(!q('trSkel').hidden, 'the skeleton shown');
  assert.equal(q('trName').textContent, '🐉 The dragon');
  // the flow's options in the Clips folder
  const box = doc.createElement('div');
  const got = [];
  mountFlowOptions(box, F, (f) => got.push(f.joints.join()));
  const j = box.querySelector('[data-id="fj_muzzle"]');
  j.checked = true;
  j.dispatch('change');
  assert.equal(got.at(-1), 'handL,handR,footL,footR,muzzle');
  const sn = box.querySelector('[data-id="strobeN"]');
  sn.value = '5';
  sn.dispatch('input');
  assert.equal(F.strobeN, 5);
  // above the hint line, however many lines it wraps to
  assert.equal(stackBottom(null, 700), 62, 'no hint: where it was');
  assert.equal(stackBottom({ top: 660, height: 28 }, 700), 62, 'one line: room enough');
  assert.equal(stackBottom({ top: 626, height: 50 }, 700), 82, 'two lines: lifted over them');
  T.dispose();
});

test('the Save row: bake to keys, and to the project (a message, or a promise of one)', async () => {
  let state = { id: 'walk', label: 'Walk', builtin: true, overridden: true, edited: false, baked: false };
  const el = doc.createElement('div');
  const R = mountSaveRow(el, { state: () => state, bake: () => 'Baked', toProject: () => Promise.resolve('Written') });
  const q = (id) => el.querySelector(`[data-id="${id}"]`);
  q('clipBake').click();
  assert.equal(q('saveMsg').textContent, 'Baked');
  q('clipToProject').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(q('saveMsg').textContent, 'Written');
  state = { ...state, baked: true };
  R.refresh();
  assert.equal(q('clipBake').disabled, true, 'baked already');
});
