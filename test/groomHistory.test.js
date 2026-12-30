// WP-BARBER (FEAT-419; the user's answer 685, 2026-12-30): one undo/redo history for the whole groom (sim/groomHistory.js),
// used by the Rig's ✂ Groom tab (rig/groomPanel.js) across every step: a zone painted (🌱 Grow here, 🪒 Shave), the style base
// (the beard, the hair's colour: a dye), a groom brush's stroke, a region's slider. "Beard, scalp, then shave, then dye, then
// undo the dye": one step back at a time, the shave kept; a step that changed nothing is none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { GroomHistory, HISTORY } from '../src/sim/groomHistory.js';
import { normalizeGroom } from '../src/sim/groom.js';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { groomTab } = await import('../src/rig/groomPanel.js');

test('GroomHistory: a step a snapshot; undo and redo one at a time; the same groom is no step; a new step drops what was undone', () => {
  const H = new GroomHistory({ g: 0 });
  assert.equal(H.canUndo, false);
  assert.equal(H.record({ g: 0 }, 'nothing'), false, 'the same groom: no step');
  assert.ok(H.record({ g: 1 }, 'beard'));
  assert.ok(H.record({ g: 2 }, 'scalp'));
  assert.ok(H.record({ g: 3 }, 'shave'));
  assert.ok(H.record({ g: 4 }, 'dye'));
  assert.equal(H.steps, 4);
  assert.equal(H.undoLabel, 'dye');
  assert.deepEqual(H.undo(), { g: 3 }, 'the dye undone, the shave kept');
  assert.equal(H.redoLabel, 'dye');
  assert.deepEqual(H.undo(), { g: 2 });
  assert.deepEqual(H.redo(), { g: 3 });
  assert.equal(H.ahead, 1);
  assert.ok(H.record({ g: 5 }, 'other dye'));
  assert.equal(H.canRedo, false, 'a new step drops the steps undone');
  assert.deepEqual(H.now, { g: 5 });
  // the oldest dropped past max
  const K = new GroomHistory(0, { max: 3 });
  for (let i = 1; i <= 5; i++) K.record(i, 's' + i);
  assert.equal(K.steps, 3);
  assert.ok(HISTORY.max >= 20, 'barber.json history.max');
});

/** A Groom tab on a man (no figure): a fake head under the mouse (the "ray" is the head-local point), his looks' style base. */
const tab = () => {
  const saved = [];
  const looks = { hair: 'short', beard: 'full' };
  const bases = [
    ['beard', 'Beard', ['clean', 'stubble', 'full'], () => looks.beard ?? 'clean'],
    ['hairColour', 'Hair colour', 'colour', () => looks.hairColour ?? '#3a2a1c'],
  ];
  const scene = new THREE.Scene();
  const T = groomTab({
    kind: 'human',
    scene,
    stored: () => null,
    save: (g) => saved.push(g),
    live: () => {},
    pick: (R) => (R?.q ? { p: R.q, n: [0, 1, 0], world: R.q } : null),
    headPick: (R) => (R?.p ? { p: R.p, world: [0, 1.6, 0] } : null),
    weather: () => {},
    ctx: () => looks,
    bases,
    setBase: (k, v) => (v === undefined ? delete looks[k] : (looks[k] = v)),
    baseOf: (k) => looks[k] ?? null,
  });
  return { T, saved, looks, scene };
};

test('the Groom tab: beard, scalp, shave, dye; undo the dye alone, then the shave; redo; the ↶ of every block the same history', () => {
  const { T, saved, looks, scene } = tab();
  const box = doc.createElement('div');
  T.draw(box);
  // the beard (the style base) and the scalp (a region's length); the panel drawn again after each control (a fresh one each time)
  const set = (id, v) => {
    const el = box.querySelector(`[data-id="${id}"]`);
    el.value = v;
    el.dispatch('change');
  };
  set('base-beard', 'stubble');
  assert.equal(looks.beard, 'stubble');
  T.setRegion('scalp', 'len', 0.04);
  // 🪒 Shave: the beard's cheeks
  T.zoneTool('shave', 'beard');
  assert.ok(T.down({ p: [0.055, -0.03, 0.068] }));
  T.up();
  const M = T.zones.maskOf('beard');
  assert.ok(M.sample([0.055, -0.03, 0.068]) < 0, 'shaved');
  // (the user's 699) the brush ring on the stage where it was, its size following [ and ] (a tinted disc in it)
  const ring = scene.getObjectByName('groomBrushRing');
  assert.ok(ring?.visible, 'the ring shown');
  const r0 = T.zones.state.radius;
  T.scaleRadius(1);
  assert.ok(T.zones.state.radius > r0);
  assert.ok(Math.abs(ring.scale.x - T.zones.state.radius) < 1e-9, 'the ring as large as the brush');
  assert.equal(ring.children.length, 1, 'its tinted disc');
  // the dye: his hair's colour
  set('base-hairColour', '#a04020');
  assert.equal(looks.hairColour, '#a04020');
  assert.equal(T.history.steps, 4, 'beard, scalp, shave, dye');
  // Ctrl+Z: the dye undone, the shave kept
  assert.ok(T.undo());
  assert.equal(looks.hairColour, undefined, 'the dye undone (his colour unset again)');
  assert.ok(M.sample([0.055, -0.03, 0.068]) < 0, 'the shave kept');
  assert.equal(T.regions.scalp?.len, 0.04, 'the scalp kept');
  // again: the shave undone (the zone's ↶ is the same history)
  assert.ok(T.zones.undo());
  assert.equal(M.size, 0, 'the shave undone');
  assert.equal(normalizeGroom(saved.at(-1), 'human')?.zones?.beard?.mask, undefined, 'and saved so');
  assert.equal(looks.beard, 'stubble', 'the beard kept');
  // redo: the shave, then the dye
  assert.ok(T.redo());
  assert.ok(M.sample([0.055, -0.03, 0.068]) < 0);
  assert.ok(T.redo());
  assert.equal(looks.hairColour, '#a04020');
  assert.equal(T.redo(), false, 'nothing more forward');
  // all the way back: the beard as it was
  while (T.undo());
  assert.equal(looks.beard, 'full');
  assert.equal(T.regions.scalp?.len, undefined);
  T.close();
});

test('a stroke that changed nothing is no step, and nothing is saved or drawn again for it', () => {
  const { T, saved } = tab();
  T.zoneTool('grow', 'beard');
  // off his head: no stroke at all
  assert.equal(T.down({}), false);
  T.up();
  assert.equal(T.history.steps, 0);
  // Shift on a zone with nothing painted: erase changes nothing
  T.down({ p: [0.03, -0.06, 0.09] }, { shift: true });
  assert.equal(T.up(), 0);
  assert.equal(T.history.steps, 0, 'an erase over nothing: no step');
  assert.equal(saved.length, 0, 'nothing saved');
  // a groom brush stroke beside him (no hit): none either
  T.state.brush.kind = 'cut';
  assert.equal(T.down({}), false);
  assert.equal(T.up(), false);
  assert.equal(T.history.steps, 0);
  // a real one is a step
  T.stroke({ kind: 'grow', radius: 0.03, strength: 0.5 }, [{ p: [0, 1.7, 0.05], n: [0, 1, 0] }]);
  assert.equal(T.history.steps, 1);
  assert.match(T.history.undoLabel, /Grow/);
  T.close();
});
