// FEAT-273: the user's steps in the Rig: Hit it › 💥 Hit, 💥 Hit, then ↺ Reset: the item as it started (its zones and
// hp whole, alive and standing where it stood, the broken parts back, the effects out, the splats washed off).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { listZones } from '../src/rig/rigWorkbench.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';
import { RigBench } from '../src/rig/rigBench.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

test('FEAT-273: the bench on the stage: two hits (bleeding, a part broken off, pushed), then reset: as it started', () => {
  // (the bench's puffs draw a gradient on a canvas: a stand-in canvas, then the fake DOM's document back)
  const was = globalThis.document;
  const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, set fillStyle(v) {} };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 5);
    const bench = new RigBench({ scene, camera, renderer: null });
    const root = new THREE.Group();
    const arm = new THREE.Group();
    arm.name = 'leftArm';
    arm.position.set(0.3, 1.2, 0);
    root.add(arm);
    scene.add(root);
    let hp = 100, resets = 0;
    bench.setTarget({
      item: 'human', kind: 'human', mass: 80, flesh: true, root: () => root,
      hit: (k, f, r) => ((hp -= r.damage), `${hp} hp`),
      kill: () => (hp = 0),
      reset: () => ((hp = 100), resets++),
    });
    const chest = { id: 'chest', name: 'Chest', center: [0, 1.3, 0], size: [0.4, 0.4, 0.3], effect: 'bleed' };
    const armZ = { id: 'arm', name: 'Arm', center: [0.3, 1.2, 0], size: [0.1, 0.5, 0.1], effect: 'break', linkedPart: 'leftArm' };
    bench.hit({ zone: chest, effect: 'bleed', amount: 1, damage: 40 }, 'bullet');
    bench.hit({ zone: armZ, effect: 'break', amount: 1, damage: 40 }, 'shell');
    for (let i = 0; i < 10; i++) bench.update(1 / 30);
    assert.equal(hp, 20, 'both hits reached the figure');
    assert.ok(bench.fires.length > 0, 'it bleeds');
    assert.equal(bench.broken.length, 1, 'the arm came off');
    assert.notEqual(arm.parent, root);
    const W = bench.wrap?.W;
    assert.ok(W && W.position.length() > 1e-4, 'the blows pushed it');
    assert.ok(bench.fx.list.some((s) => s.visible), 'puffs in the air');
    bench.reset();
    assert.equal(resets, 1);
    assert.equal(hp, 100, 'whole: its own reset');
    assert.equal(bench.fires.length, 0, 'no bleeding');
    assert.equal(bench.broken.length, 0);
    assert.equal(arm.parent, root, 'the arm back on');
    assert.deepEqual(arm.position.toArray(), [0.3, 1.2, 0]);
    assert.ok(!bench.fx.list.some((s) => s.visible), 'no puffs');
    assert.equal(bench.stagger, 0);
    assert.equal(W.position.length(), 0, 'where it stood');
    assert.equal(bench.body, null, 'at rest');
  } finally {
    globalThis.document = was;
  }
});

test('FEAT-273: the panel: 💥 Hit, 💥 Hit, then the one ↺ Reset undoes the hits and the splats (no splat-only reset that leaves the hits)', () => {
  installFakeDom();
  const S = memStorage();
  const calls = { hits: 0, resets: 0, splatResets: 0, splats: 0 };
  const host = document.createElement('div');
  document.body.append(host);
  const seed = [{ id: 'head', name: 'Head', center: [0, 1.7, 0], size: [0.25, 0.3, 0.25], multiplier: 2, hp: 100, effect: 'bleed', amount: 1 }];
  const P = mountRigWorkbenchPanel({
    host, storage: S, itemId: 'human',
    zones: () => seed,
    kindOf: (id) => id,
    onHit: () => (calls.hits++, 'Rook: 30 hp.'),
    onReset: () => calls.resets++,
    onSplat: () => (calls.splats++, { hits: 12, readout: 'wine on his chest' }),
    onSplatReset: () => (calls.splatResets++, 'Clean and dry.'),
    splatReadout: () => 'Clean and dry.',
  });
  P.setItem('human', 'human');
  P.show('hit');
  const byId = (v) => P.panel.querySelectorAll('*').find((n) => n.getAttribute('data-id') === v) ?? null;
  P.splat({});
  P.hit('head', 'bullet');
  P.hit('head', 'bullet');
  assert.equal(calls.hits, 2);
  assert.ok(listZones(P.curItem().entry)[0].hp < 100, 'the head took the hits');
  assert.ok(P.last);
  assert.equal(byId('wbSplatReset'), null, 'no reset that only washes, leaving the hits');
  const btn = byId('wbReset');
  assert.ok(btn, 'one reset in Hit it');
  assert.match(btn.textContent, /Reset hits and splats/);
  btn.click();
  assert.equal(calls.resets, 1, 'the stage’s reset: hp, alive, standing, parts back, effects out');
  assert.equal(calls.splatResets, 1, 'and the splats washed off');
  assert.equal(listZones(P.curItem().entry)[0].hp, 100, 'its zones whole');
  assert.equal(P.last, null);
  assert.equal(P.glow, null);
  assert.match(P.status, /As it started/);
  // (the old names do the same: nothing half-reset)
  P.hit('head', 'bullet');
  P.splatReset();
  assert.equal(calls.resets, 2);
  assert.equal(listZones(P.curItem().entry)[0].hp, 100);
});
