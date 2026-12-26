import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { WaterworksRenderer } from '../src/render/waterworks.js';

// FEAT-324. The user, 2026-12-24 (?scenario=waterWorks, after FEAT-298): "The voxels still are visible at the two
// wheels however." Each water wheel drawn as its model (rims, bands, arms, hub, paddles or buckets, axle: from its
// numbers and the library entry's wheel block), turning at the simulation's angle; none of its voxels drawn.

const make = () => createSimulation({ ...JSON.parse(JSON.stringify(diskScene('waterWorks'))), noFire: true });

/** The waterWheel placements' voxels drawn as voxels (not hidden). */
function shownWheelVoxels(w) {
  if (w.listDirty) w.rebuildLists();
  const wheels = new Set(w.mills.map((m) => m.owner));
  let n = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (wheels.has(w.owner[i]) && !(w.flags[i] & F_HIDDEN)) n++;
  }
  return n;
}

test('the water works\' two wheels: drawn as their model, turning with the simulation\'s wheel; no waterWheel voxel drawn', () => {
  const sim = make();
  const w = sim.world;
  const wheels = w.mills.filter((m) => w.objectTree?.[m.owner]?.rec?.type === 'waterWheel');
  assert.equal(wheels.length, 2, 'the undershot and the overshot wheel');
  assert.equal(shownWheelVoxels(w), 0, 'no waterWheel voxel drawn at the start');
  for (const m of wheels) {
    const S = m.drawn?.shapes ?? [];
    const of = (part) => S.filter((s) => s.part === part);
    assert.equal(of('rim').length, 2, `${m.label}: its two rims`);
    assert.equal(of('paddle').length, m.paddles, `${m.label}: a paddle for each`);
    assert.ok(of('arm').length >= 8, `${m.label}: its arms`);
    assert.equal(of('hub').length, 1);
    assert.equal(of('axle').length, 1, `${m.label}: its axle`);
    // (the paddles reach its radius; its rims sit at their roots)
    const p = of('paddle')[0];
    assert.ok(Math.abs(Math.hypot(p.pos[0], p.pos[1]) + p.size[0] / 2 - m.radius) < 1e-9);
    assert.ok(Math.abs(of('rim')[0].outer - (m.radius - m.paddle)) < 1e-9);
    if (m.kind === 'overshot') {
      assert.equal(of('shroud').length, 2, 'an overshot wheel\'s buckets closed by its shrouds');
      assert.equal(of('sole').length, 1, 'and floored by its sole board');
    }
    for (const k of new Set(S.map((s) => s.look))) assert.ok(m.drawn.looks[k]?.kind, `${m.label}: its ${k} a library material`);
  }
  const view = new WaterworksRenderer(new THREE.Group());
  view.setWorld(w);
  assert.equal(view.wheels.length, 2);
  const start = view.wheels.map((wh) => wh.m.angle);
  for (let i = 0; i < 60 * 6; i++) {
    sim.tick(1 / 60, { rate: 1, maxSteps: 1 });
    view.update(1 / 60, w.time);
    for (const wh of view.wheels) assert.equal(wh.spin.rotation.z, wh.m.angle, `${wh.m.label}: drawn at the simulation's angle`);
  }
  view.wheels.forEach((wh, k) => {
    assert.ok(Math.abs(wh.m.angle - start[k]) > 0.3, `${wh.m.label}: turned ${(wh.m.angle - start[k]).toFixed(2)} rad`);
    const names = new Set();
    wh.full.traverse((o) => o.isMesh && names.add(o.name));
    for (const part of ['rim', 'band', 'arm', 'hub', 'paddle', 'axle']) assert.ok(names.has(part), `${wh.m.label}: its ${part} drawn`);
    let far = 0;
    wh.simple.traverse((o) => o.isMesh && far++);
    assert.ok(far > wh.m.paddles, `${wh.m.label}: further off still a wheel (${far} pieces)`);
  });
  assert.equal(shownWheelVoxels(w), 0, 'none drawn after it ran');
  view.clear();
});
