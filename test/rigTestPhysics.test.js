// FEAT-315: the Rig's Test physics: one pane (hit, push, splat, go limp, a force clip), apart from the Environment;
// where and how hard chosen on the stage (the zone under the cursor lit, a click acts, a drag aims and sets the
// strength: an arrow); the old fields under Advanced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { TEST_TOOLS, TEST_TOOL_IDS, TP, gesture, dragDirection, pickZoneByRay, testAction } from '../src/rig/testPhysics.js';
import { RIG_NAV, RIG_SECTIONS, listZones } from '../src/rig/rigWorkbench.js';
import { defaultZones } from '../src/sim/zoneTables.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';
import { RigBench } from '../src/rig/rigBench.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

test('FEAT-315 / 381: Test physics and the Environment apart, in the sub navigation; its tools are data', () => {
  // (FEAT-381: no longer right-pane groups: the sub navigation's ⚛ Physics and 🌍 Environment buttons, rigLayout.json subnav)
  assert.ok(!RIG_NAV.groups.some((x) => x.sections.includes('hit') || x.sections.includes('physics')), 'not in the right pane’s tabs');
  assert.deepEqual(RIG_NAV.subnav.sections.map((s) => s.id), ['io', 'hit', 'physics']);
  assert.deepEqual(RIG_NAV.zoneMenu.items.map((i) => i.tool), ['hit', 'push', 'splat', 'limp'], 'a zone’s right-click menu');
  assert.equal(RIG_SECTIONS.find((s) => s.id === 'hit').label, 'Test physics');
  assert.equal(RIG_SECTIONS.find((s) => s.id === 'physics').label, 'Environment');
  assert.deepEqual(TEST_TOOL_IDS, ['hit', 'push', 'splat', 'limp', 'force']);
  assert.ok(TEST_TOOLS.every((t) => t.label && t.note));
});

test('FEAT-315: a gesture: a click acts at the click strength, a drag aims along the view plane and sets how hard', () => {
  const c = gesture([100, 100], [102, 101]);
  assert.equal(c.drag, false);
  assert.equal(c.strength, TP.click);
  const d = gesture([100, 100], [100 + TP.fullPx / 2, 100]);
  assert.equal(d.drag, true);
  assert.ok(Math.abs(d.strength - 0.5) < 1e-9);
  assert.equal(gesture([0, 0], [TP.fullPx * 3, 0]).strength, 1, 'at most full');
  const basis = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] };
  assert.deepEqual(dragDirection([10, 0], basis), [1, 0, 0], 'to the right');
  assert.deepEqual(dragDirection([0, -10], basis), [0, 1, 0], 'up the screen: up');
  assert.deepEqual(dragDirection([0, 0], basis), [0, 0, -1], 'a click: into it');
});

test('FEAT-315: a hit chosen by a stage point: the zone the ray points at, hit there, pushed along the arrow', () => {
  // (the soldier's zones at their places: a ray from the front at his head picks the head, at his thigh the thigh)
  const zones = defaultZones('human');
  const worldOf = (z) => z.center;
  const head = zones.find((z) => z.id === 'head');
  assert.equal(pickZoneByRay(zones, { origin: [0, head.center[1], 5], dir: [0, 0, -1] }, worldOf).id, 'head');
  const thigh = zones.find((z) => /thigh/i.test(z.id));
  assert.equal(pickZoneByRay(zones, { origin: [thigh.center[0], thigh.center[1], 5], dir: [0, 0, -1] }, worldOf).id, thigh.id);
  assert.equal(pickZoneByRay(zones, { origin: [3, 1, 5], dir: [0, 0, -1] }, worldOf), null, 'beside him: none');
  // (the workbench: the hit tool at that zone along a drag to the right, half strength)
  installFakeDom();
  const dock = document.createElement('div');
  document.body.append(dock);
  const hits = [], pushes = [], splats = [];
  const P = mountRigWorkbenchPanel({
    dock, storage: memStorage(), itemId: 'human', kindOf: () => 'human', zones: () => zones,
    onHit: (r, it, force, aim) => (hits.push({ zone: r.zone.id, force, aim }), null),
    onPush: (dv) => pushes.push(dv),
    onSplat: (q) => (splats.push(q), { hits: 3, readout: 'wet' }),
  });
  P.setItem('human', 'human');
  P.openSection('hit');
  const byAttr = (k, v) => P.panel.querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
  for (const t of TEST_TOOL_IDS) assert.ok(byAttr('data-tool', t), `the ${t} tool`);
  assert.ok(byAttr('data-id', 'wbTestHow'), 'how: on the stage');
  assert.ok(!byAttr('data-id', 'wbTestAdvanced'), 'the old fields folded');
  const before = listZones(P.curItem().entry).find((z) => z.id === 'head').hp;
  const g = gesture([200, 200], [200 + TP.fullPx / 2, 200]);
  const dir = dragDirection(g.screen, { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] });
  P.stageAct({ zone: head, point: head.center, dir, strength: g.strength });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].zone, 'head');
  assert.deepEqual(hits[0].aim.dir, [1, 0, 0], 'along the arrow');
  assert.ok(Math.abs(hits[0].aim.blow - (TP.hit.min + TP.hit.max) / 2) < 1e-3, 'half way');
  assert.ok(listZones(P.curItem().entry).find((z) => z.id === 'head').hp < before, 'the head took it');
  // push: a shove along the arrow, as hard as the drag
  P.setTool('push');
  P.stageAct({ zone: head, point: head.center, dir, strength: 1 });
  assert.deepEqual(pushes.at(-1), [TP.push.max, 0, 0]);
  // splat: thrown from the drag's side, how much by its length
  P.setTool('splat');
  assert.ok(byAttr('data-id', 'wbSplat'), 'what is thrown, in the pane');
  P.stageAct({ zone: head, point: head.center, dir, strength: 0, x: 10, y: 20 });
  assert.deepEqual(splats.at(-1).dir, [1, 0, 0]);
  assert.equal(splats.at(-1).amount, TP.splat.amountMin);
  assert.equal(splats.at(-1).x, 10);
  // a hit with no zone under the cursor: said, nothing done
  P.setTool('hit');
  assert.equal(P.stageAct({ zone: null, dir, strength: 1 }), null);
  assert.equal(hits.length, 1);
  // the old fields: under Advanced
  byAttr('data-id', 'wbTestAdvancedToggle').click();
  assert.ok(byAttr('data-id', 'wbTestAdvanced'));
  assert.ok(P.panel.querySelectorAll('*').some((n) => n.getAttribute('data-zone') === 'head'), 'each zone’s 💥');
  // the environment: no push or limp there now
  P.openSection('physics');
  assert.match(P.panel.textContent, /Environment/);
  assert.ok(!byAttr('data-id', 'wbLimp'), 'going limp is tried in Test physics');
  assert.match(P.panel.textContent, /Test physics/);
});

test('FEAT-315: on the stage: the zone under the cursor lit, the arrow of an aim, the blow along it', () => {
  const was = globalThis.document;
  const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, set fillStyle(v) {} };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.5, 5);
    const bench = new RigBench({ scene, camera, renderer: null });
    const root = new THREE.Group();
    root.position.set(2, 0, 0);
    scene.add(root);
    bench.setTarget({ item: 'human', kind: 'human', mass: 80, root: () => root });
    const z = { id: 'chest', name: 'Chest', shape: 'box', center: [0, 1.3, 0], size: [0.4, 0.4, 0.3], effect: 'bleed' };
    const m = bench.setHover(z);
    assert.ok(m?.isMesh, 'lit');
    m.updateMatrixWorld(true);
    const w = m.getWorldPosition(new THREE.Vector3());
    assert.ok(w.distanceTo(new THREE.Vector3(2, 1.3, 0)) < 1e-6, 'at its place');
    assert.ok(Math.abs(new THREE.Vector3().setFromMatrixScale(m.matrixWorld).x - 0.4) < 1e-6, 'its size');
    bench.setHover(null);
    assert.equal(bench.hover.group.visible, false);
    const a = bench.aim(new THREE.Vector3(2, 1.3, 0), [1, 0, 0], 0.5);
    assert.ok(Math.abs(a.length - TP.arrow.length * 0.5) < 1e-9);
    assert.ok(Math.abs(a.from[0] - (2 - a.length)) < 1e-9, 'into the point from the drag’s side');
    assert.equal(bench.arrow.visible, true);
    bench.aim(null);
    assert.equal(bench.arrow.visible, false);
    bench.hit({ zone: z, effect: 'bleed', amount: 1, damage: 30 }, 'bullet', { dir: [1, 0, 0], blow: 1 });
    for (let i = 0; i < 3; i++) bench.update(1 / 30);
    assert.ok(bench.wrap?.W && bench.wrap.W.position.x > 0, 'pushed along the arrow');
  } finally {
    globalThis.document = was;
  }
});
