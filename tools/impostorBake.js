/**
 * The impostor bake's page module (tools/impostorBake.html, FEAT-333): window.impostorBake.bake(entry) → { key, url,
 * frames, cell, sizeK, centreK } | { key, error }. entry: one of render/impostors.js bakePlan()'s. The tree is grown in a
 * world of its own (the voxel size of the scenes it stands in, crowns.json impostor.h or 0.25 m), drawn by its near
 * rung (render/trees.js TreeRenderer: every leaf card, no wind), lit by an even white ambient only (its albedo as it
 * is: the impostor is lit again where it stands), and pictured with an orthographic camera from each frame's direction
 * (frameDir: hemi-octahedral over the upper hemisphere) into its cell of the atlas.
 */
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { TreeRenderer } from '../src/render/trees.js';
import { IMPOSTOR, bakePlan, frameDir } from '../src/render/impostors.js';

const log = (t) => (document.getElementById('log').textContent += `${t}\n`);

/** One tree's atlas. */
async function bakeOne(entry) {
  const N = IMPOSTOR.frames;
  const cell = IMPOSTOR.cell;
  const p = entry.params;
  const h = IMPOSTOR.h ?? 0.25;
  const W = Math.ceil(2 * p.crownRadius + 6);
  const H = Math.ceil(p.height + 4);
  const sim = createSimulation({ world: { size: [W, H, W], h, ground: 'soil', fitTrees: false }, weather: { ambient: 15, windSpeed: 0 }, objects: [{ type: 'tree', params: p, x: W / 2, z: W / 2, y: 0 }], noFire: true });
  const w = sim.world;
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1));
  const root = new THREE.Group();
  scene.add(root);
  const R = new TreeRenderer(root);
  R.setWorld(w);
  R.setWind(0, 0);
  const t = R.items.find((it) => !it.grass);
  if (!t) throw new Error('no tree built');
  // (every card: the camera at its foot for the level of detail)
  R.update(0, [t.foot[0], t.foot[1] + 1, t.foot[2]]);
  // its bounds: the batch's meshes' (bark and cards)
  const box = new THREE.Box3();
  for (const b of R.batches) for (const m of [b.bark, b.leaf]) {
    m.computeBoundingBox?.();
    if (m.boundingBox) box.union(m.boundingBox);
  }
  const top = box.max.y;
  const foot = t.foot[1];
  const tall = Math.max(1, top - foot);
  const wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const size = Math.max(tall, wide) * 1.08;
  const centre = new THREE.Vector3(t.foot[0], foot + tall / 2, t.foot[2]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(N * cell, N * cell, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setScissorTest(true);
  renderer.clear();
  const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, size * 4);
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const d = frameDir(i, j, N);
      cam.position.set(centre.x + d[0] * size * 2, centre.y + d[1] * size * 2, centre.z + d[2] * size * 2);
      // (looking straight down its right is +x, as the impostor's quad takes it: render/impostors.js)
      if (Math.hypot(d[0], d[2]) < 1e-3) cam.up.set(0, 0, -1);
      else cam.up.set(0, 1, 0);
      cam.lookAt(centre);
      cam.updateMatrixWorld();
      renderer.setViewport(i * cell, j * cell, cell, cell);
      renderer.setScissor(i * cell, j * cell, cell, cell);
      renderer.render(scene, cam);
    }
  const url = renderer.domElement.toDataURL('image/webp', 0.92);
  renderer.dispose();
  return { key: entry.key, url, frames: N, cell, sizeK: +(size / p.height).toFixed(4), centreK: +((tall / 2) / p.height).toFixed(4) };
}

window.impostorBake = {
  ready: true,
  plan: () => bakePlan(),
  async bake(entry) {
    try {
      const r = await bakeOne(entry);
      log(`${entry.key}: done`);
      return r;
    } catch (e) {
      log(`${entry.key}: ${e.message}`);
      return { key: entry.key, error: e.message };
    }
  },
};

// opened by hand: ?keys=oak-grown,pine-old shows those
const keys = new URLSearchParams(location.search).get('keys');
if (keys)
  for (const k of keys.split(',')) {
    const e = bakePlan().find((q) => q.key === k);
    if (!e) {
      log(`${k}: not in the plan`);
      continue;
    }
    const r = await window.impostorBake.bake(e);
    if (r.url) {
      const img = document.createElement('img');
      img.src = r.url;
      img.title = k;
      document.getElementById('shots').append(img);
    }
  }
