import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headSculptWay } from '../src/objects/panel.js';

test('Objects › Head leads to the head sculptor when no head preset is selected (FEAT-383)', () => {
  const w = headSculptWay('head', { id: 'props/containers/crate' });
  assert.ok(w, 'a way from the Head section');
  const q = new URLSearchParams(w.url.slice(1));
  assert.equal(q.get('mode'), 'rig');
  assert.equal(q.get('sculpt'), 'head');
  assert.equal(q.get('head'), 'anatomy/heads/male');
  assert.match(w.label, /Sculpt/);
  assert.equal(headSculptWay('physics', null), null, 'only in the Head section');
  assert.equal(headSculptWay('head', { id: 'anatomy/heads/female' }), null, 'a selected head preset has its own 🗿 Sculpt this head');
});
