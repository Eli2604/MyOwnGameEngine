import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { explode } from '../src/sim/explosions.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { SpaceshipDrawing, SPACESHIP_OBJECT } from '../src/render/spaceship.js';
import { countDraws } from '../src/render/mergeStatic.js';

await loadObjectFiles([SPACESHIP_OBJECT]);

const run = (sim, t) => {
  while (sim.world.time < t) sim.step(sim.dt);
};

function ship(params = {}) {
  const scene = cloneScene(SCENARIOS.carrier);
  const z = scene.zones.spaceship;
  z.objects = z.objects.slice(0, 1);
  z.objects[0].params = { fireAfter: 0, ...params };
  return createSimulation({ ...scene, zone: 'spaceship' });
}

const shown = (w, owner) => {
  let n = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] === owner && !(w.flags[i] & F_HIDDEN)) n++;
  }
  return n;
};

test('spaceship drawn from her file: her voxels hidden under it, the file where they are', () => {
  const sim = ship();
  const w = sim.world;
  const pr = w.props.find((p) => p.type === 'spaceship');
  assert.ok(pr, 'her prop');
  const doorCells = w.doors.reduce((n, d) => n + d.voxels.length, 0);
  const before = shown(w, pr.owner);
  assert.ok(before <= doorCells + 400, `her voxels hidden but her doors' and her propellant's (${before} shown)`);
  const d = new SpaceshipDrawing(pr, w);
  assert.ok(d.built, 'drawn from her file');
  assert.equal(shown(w, pr.owner), before, 'none shown again');
  // the file's bounds: her hull's voxels (and her engines and dish beyond them)
  const g = new THREE.Group().add(d.group);
  d.group.position.set(...pr.p);
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] !== pr.owner) continue;
    const c = w.center(...w.coords(i));
    for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], c[a] - w.h / 2)), (hi[a] = Math.max(hi[a], c[a] + w.h / 2));
  }
  assert.ok(Math.abs(box.min.y - lo[1]) < 0.01 && Math.abs(box.max.z - hi[2]) < 0.3, `bounds ${box.min.toArray()} ${box.max.toArray()} vs ${lo} ${hi}`);
  const draws = countDraws(d.group);
  assert.ok(draws <= 24, `${draws} draws`);
  let tris = 0;
  d.group.traverse((o) => o.isMesh && (tris += o.geometry.index.count / 3));
  assert.ok(tris < 40000, `${tris} triangles`);
});

test('spaceship drawn: a breach drops the file where her voxels went and shows what is left of them', () => {
  const sim = ship({ autoSeal: false });
  const w = sim.world;
  const pr = w.props.find((p) => p.type === 'spaceship');
  const d = new SpaceshipDrawing(pr, w);
  const before = shown(w, pr.owner);
  d.update(1);
  assert.equal(d.meshes.reduce((n, m) => n + m.gone.reduce((a, b) => a + b, 0), 0), 0, 'nothing dropped while she is whole');
  explode(sim, [12, 2, 11.2], 2e6, { name: 'rocket' });
  run(sim, 2);
  d.update(1);
  const dropped = d.meshes.reduce((n, m) => n + m.gone.reduce((a, b) => a + b, 0), 0);
  assert.ok(dropped > 0, 'the hull drawn open where it is holed');
  assert.ok(shown(w, pr.owner) > before, 'the edges of the hole shown as voxels');
});

test('spaceship of another size: drawn as her voxels', () => {
  const sim = ship({ length: 24 });
  const w = sim.world;
  assert.ok(!w.props.some((p) => p.type === 'spaceship'), 'no file for her');
  let hidden = 0;
  for (let k = 0; k < w.solidCount; k++) if (w.flags[w.solids[k]] & F_HIDDEN) hidden++;
  assert.ok(hidden < 300, `her voxels shown (${hidden} hidden: her doors')`);
});
