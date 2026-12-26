import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { liningRuns, liningFrames, PathLinings } from '../src/render/pathLinings.js';
import { LINING_RULES } from '../src/models/waterPaths.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_LIQUID } from '../src/sim/world.js';

// FEAT-325, WP-WATER3. The paths' stone and timber linings were the terrain's 0.25 m cubes (the smooth ground smooths only
// earth, grass and sand): drawn now as a mesh of their own along the path, their voxels drawn apart (the render's alone).

const make = () => createSimulation({ ...JSON.parse(JSON.stringify(diskScene('waterWorks'))), noFire: true });

test('the waterWorks races and leat are lined runs: stone and timber, their bank band from the path\'s kind', () => {
  const w = make().world;
  const runs = liningRuns(w);
  const by = Object.fromEntries(runs.map((r) => [r.river.id, r.lining]));
  assert.deepEqual(by, { 'head-race': 'stone', 'tail-race': 'timber', 'wheel-leat': 'stone', 'pond-feed': 'timber' });
  for (const r of runs) assert.ok(r.river.path.bankWidth > 0, `${r.river.id}: its bank band`);
  // (a closed end: its wall, coping and skirt pieces; the pond feed's end at the flume's head is open)
  const feed = runs.find((r) => r.river.id === 'pond-feed');
  const fr = liningFrames(w, feed);
  const last = fr[fr.length - 1];
  assert.ok(Math.abs(last.c[0] - feed.st[feed.st.length - 1].p[0]) < 1e-9, 'the feed race ends open at the flume\'s head (no wall across its water)');
  assert.ok(fr[0].c[0] < feed.st[0].p[0] - feed.st[0].half, 'its spring end closed: carried past its last section');
});

test('a lining\'s mesh: its bed, walls and copings at the path\'s heights, faces out of the stone; its voxels drawn apart, kept in the world', () => {
  const w = make().world;
  const solid0 = w.mat.reduce((n, m) => n + (m ? 1 : 0), 0);
  const L = new PathLinings(new THREE.Group());
  L.setWorld(w);
  assert.deepEqual(L.meshes.map((m) => m.name).sort(), ['stone lining', 'timber lining']);
  // (the world's voxels as they were: the simulation's, the sheet's and the physics' own)
  assert.equal(w.mat.reduce((n, m) => n + (m ? 1 : 0), 0), solid0);
  assert.ok(L.apart.length > 1000, `${L.apart.length} voxels drawn apart`);
  const names = new Set(L.apart.map((i) => MATERIALS[w.mat[i]].name));
  assert.ok(names.has('ashlar') && names.has('oak'), 'the linings\' ashlar and oak');
  for (const i of L.apart) {
    assert.equal(w.flags[i] & F_LIQUID, 0, 'never the water');
    assert.ok(w.owner[i] === 0 || w.owner[i] === 1, 'the terrains\' own voxels only (not a wheel\'s, a flume\'s)');
  }
  // every ashlar or oak voxel of a lined path's band drawn apart, but at its open ends (the flumes take the water there)
  const runs = liningRuns(w);
  for (const r of runs) {
    const s = r.st[Math.floor(r.st.length / 2)];
    const h = w.h, o = s.half + r.river.path.bankWidth * LINING_RULES.coping;
    for (let a = -o + 0.05; a < o; a += h) {
      const x = s.p[0] - s.t[2] * a, z = s.p[2] + s.t[0] * a;
      for (let y = s.bed - 0.4; y < s.p[1] + 1; y += h) {
        const i = w.voxelAt(x, y, z);
        const n = i >= 0 && w.mat[i] ? MATERIALS[w.mat[i]].name : null;
        if (n === 'ashlar' || n === 'oak') assert.equal(w.drawnApart[i], 1, `${r.river.id}: its ${n} at ${a.toFixed(2)} m across, ${y.toFixed(2)} m up drawn apart`);
      }
    }
  }
  // the faces: the flat ones look up (the bed, the copings), none down; the heights the path's
  for (const m of L.meshes) {
    const p = m.geometry.attributes.position.array, ix = m.geometry.index.array;
    let up = 0, down = 0;
    for (let q = 0; q < ix.length; q += 3) {
      const A = new THREE.Vector3().fromArray(p, ix[q] * 3), B = new THREE.Vector3().fromArray(p, ix[q + 1] * 3), C = new THREE.Vector3().fromArray(p, ix[q + 2] * 3);
      assert.ok([A, B, C].every((v) => Number.isFinite(v.x + v.y + v.z)), 'no NaN in it');
      const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
      if (n.length() < 1e-9) continue;
      n.normalize();
      if (n.y > 0.99) up++;
      if (n.y < -0.99) down++;
    }
    assert.ok(up > 50, `${m.name}: ${up} faces looking up`);
    assert.equal(down, 0, `${m.name}: none looking down`);
    assert.ok(m.geometry.attributes.uv.count === m.geometry.attributes.position.count);
  }
  const leat = runs.find((r) => r.river.id === 'wheel-leat');
  const s = leat.st[5];
  const B = L.meshes.find((m) => m.name === 'stone lining').geometry.attributes.position;
  let bed = false, top = false;
  for (let k = 0; k < B.count; k++) {
    if (Math.hypot(B.getX(k) - s.p[0], B.getZ(k) - s.p[2]) > s.half + 0.01) continue;
    if (Math.abs(B.getY(k) - s.bed) < 1e-4) bed = true;
    if (Math.abs(B.getY(k) - (s.p[1] + s.bank)) < 1e-4) top = true;
  }
  assert.ok(bed && top, 'the leat\'s bed at its bed, its walls up to its water level and its bank');
  // cleared: its voxels drawn as voxels again
  L.clear();
  assert.ok(!w.drawnApart.some((v) => v), 'nothing drawn apart once cleared');
});
