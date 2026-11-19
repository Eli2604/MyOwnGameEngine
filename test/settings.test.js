import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, load, save, rebind, rebindPad, resetControls, keyTable, keyName, padName, ACTIONS, canonical } from '../src/ui/settings.js';

const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('settings kept and read back; nonsense mended to the defaults', () => {
  const S = store();
  const s = defaults();
  s.graphics.fov = 90;
  s.sound.master = 0.3;
  s.controls.invertY = true;
  assert.ok(save(s, S));
  const r = load(S);
  assert.equal(r.graphics.fov, 90);
  assert.equal(r.sound.master, 0.3);
  assert.equal(r.controls.invertY, true);
  S.setItem('fireSim.settings', JSON.stringify({ graphics: { fov: 9999, quality: 'cinematic', worldSurface: 'blobs' }, sound: { master: 'loud' } }));
  const m = load(S);
  assert.equal(m.graphics.fov, 110, 'clamped');
  assert.equal(m.graphics.quality, 'auto', 'unknown preset: the default');
  assert.equal(m.graphics.worldSurface, 'smooth', 'unknown surface: the default');
  assert.equal(m.sound.master, 0.8);
  assert.deepEqual(m.controls.keys.forward, ['KeyW', 'ArrowUp']);
  S.setItem('fireSim.settings', '{broken');
  assert.deepEqual(load(S), defaults());
});

test('a key rebound: the action takes it, one that had it gets the old key (a swap), none does two things', () => {
  const s = defaults();
  const sw = rebind(s, 'forward', 'KeyI');
  assert.equal(sw, null);
  assert.deepEqual(s.controls.keys.forward, ['KeyI', 'ArrowUp']);
  // jump to C: crouch had C, it gets Space
  assert.equal(rebind(s, 'jump', 'KeyC'), 'crawl');
  assert.deepEqual(s.controls.keys.jump, ['KeyC']);
  assert.deepEqual(s.controls.keys.crawl, ['Space', 'ControlLeft']);
  const all = Object.values(s.controls.keys).flat();
  assert.equal(new Set(all).size, all.length, 'no key on two actions');
  // the input layer: I → forward's canonical W; W (no longer bound) swallowed; C → jump's Space
  const T = keyTable(s);
  assert.equal(T.get('KeyI'), 'KeyW');
  assert.equal(T.get('KeyW'), null);
  assert.equal(T.get('KeyC'), 'Space');
  assert.equal(T.get('Space'), canonical('crawl'));
  // a mouse button onto a key and back
  rebind(s, 'use', 'KeyF');
  assert.equal(keyTable(s).get('KeyF'), 'Mouse0');
  resetControls(s);
  assert.deepEqual(s.controls.keys, defaults().controls.keys);
});

test('gamepad buttons rebound with a swap; names for the menu', () => {
  const s = defaults();
  rebindPad(s, 'jump', 1); // B was crouch's
  assert.equal(s.controls.pad.jump, 1);
  assert.equal(s.controls.pad.crawl, 0, 'crouch gets A');
  assert.equal(padName(0), 'A');
  assert.equal(padName('LY-'), 'L stick up');
  assert.equal(keyName('KeyW'), 'W');
  assert.equal(keyName('Mouse2'), 'Right mouse');
  assert.equal(keyName('ArrowLeft'), '←');
  assert.ok(ACTIONS.every((a) => a.keys.length >= 1));
});
