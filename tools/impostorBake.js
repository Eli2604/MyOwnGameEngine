/**
 * The impostor bake's page module (tools/impostorBake.html, FEAT-333; WP-IMPOSTORS): window.impostorBake.bake(entry) →
 * { key, sizeK, centreK, sets: [{ frames, cell, albedo, normal }] } (albedo and normal data URLs) | { key, error }.
 * entry: one of render/impostors.js bakePlan()'s. The tree is grown in a world of its own (the voxel size of the scenes
 * it stands in, crowns.json impostor.h or 0.25 m) and drawn by its near rung (render/trees.js TreeRenderer: every leaf
 * card, its kind's own leaf card as render/trees.js leafCard(t) gives it, its crown's shade, no wind), pictured with an
 * orthographic camera from each frame's direction (frameDir: hemi-octahedral over the upper hemisphere) into its cell,
 * for each set of crowns.json impostor.bakeSets (e.g. 12 × 12 and 8 × 8 frames), twice:
 *
 *   albedo   the leaves' and bark's own colour (diffuseColor after the materials' patches), its cover in alpha (sRGB)
 *   normal   the surface's normal in the tree's frame, octahedral (octEncode) in red and green; its depth towards the
 *            eye against the tree's middle in blue (0.5 + depth / the quad's size); its cover in alpha (linear)
 *
 * Both by one patch on the tree's materials (`impostorBake`, uBakeMode 1 or 2), so the wind, the instancing and the
 * leaf cards' alpha are the same as they are drawn.
 */
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { TreeRenderer } from '../src/render/trees.js';
import { IMPOSTOR, bakePlan, frameDir } from '../src/render/impostors.js';
import { patchShader } from '../src/render/shaderPatch.js';

const log = (t) => (document.getElementById('log').textContent += `${t}\n`);

// the bake's own output, after the material's (mode 0: as drawn; 1: albedo; 2: normal and depth)
const BAKE_U = { uBakeMode: { value: 0 }, uBakeK: { value: new THREE.Vector2(1, 1) } };
const BAKE_FRAG = `#include <dithering_fragment>
if (uBakeMode > 1.5) {
  vec3 bn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  bn /= abs(bn.x) + abs(bn.y) + abs(bn.z);
  vec2 bp = bn.y >= 0.0 ? bn.xz : (1.0 - abs(bn.zx)) * vec2(bn.x >= 0.0 ? 1.0 : -1.0, bn.z >= 0.0 ? 1.0 : -1.0);
  float bd = clamp(0.5 + (uBakeK.x - (-vViewPosition.z)) / uBakeK.y, 0.0, 1.0);
  gl_FragColor = vec4(bp * 0.5 + 0.5, bd, 1.0);
} else if (uBakeMode > 0.5) {
  gl_FragColor = linearToOutputTexel(vec4(diffuseColor.rgb, 1.0));
}`;
function bakePatch(sh) {
  sh.uniforms.uBakeMode = BAKE_U.uBakeMode;
  sh.uniforms.uBakeK = BAKE_U.uBakeK;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBakeMode;\nuniform vec2 uBakeK;').replace('#include <dithering_fragment>', BAKE_FRAG);
}

/** The atlas of one set: frames × frames cells of cell px, by renderer r, the bake's mode set. */
function picture(r, scene, centre, size, N, cell, mode, type, quality) {
  BAKE_U.uBakeMode.value = mode;
  BAKE_U.uBakeK.value.set(size * 2, size);
  r.setSize(N * cell, N * cell, false);
  r.setScissorTest(true);
  r.setScissor(0, 0, N * cell, N * cell);
  r.setViewport(0, 0, N * cell, N * cell);
  r.clear();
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
      r.setViewport(i * cell, j * cell, cell, cell);
      r.setScissor(i * cell, j * cell, cell, cell);
      r.render(scene, cam);
    }
  return r.domElement.toDataURL(type, quality);
}

/** One tree's atlases. */
async function bakeOne(entry) {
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
  R.setGrassDetail?.(0);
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
  // (the bake's patch on every material the tree is drawn with; the impostors' own field drawn none here: near)
  root.traverse((o) => {
    if (!o.isMesh || o.userData?.impostorKey) return;
    for (const m of [].concat(o.material ?? []))
      if (m?.isMeshStandardMaterial) {
        patchShader(m, 'impostorBake', bakePatch);
        m.needsUpdate = true;
      }
  });
  const make = (srgb, aa) => {
    const r = new THREE.WebGLRenderer({ antialias: aa, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
    return r;
  };
  // (the albedo smoothed at its edges; the normals not: an edge's normal is not the mean of a normal and nothing)
  const rA = make(true, true);
  const rN = make(false, false);
  const sets = [];
  try {
    for (const S of IMPOSTOR.bakeSets ?? [{ frames: IMPOSTOR.frames, cell: IMPOSTOR.cell }]) {
      const albedo = picture(rA, scene, centre, size, S.frames, S.cell, 1, 'image/webp', IMPOSTOR.albedoQuality ?? 0.92);
      const normal = picture(rN, scene, centre, size, S.frames, S.cell, 2, 'image/webp', IMPOSTOR.normalQuality ?? 0.96);
      sets.push({ frames: S.frames, cell: S.cell, albedo, normal });
    }
  } finally {
    for (const r of [rA, rN]) {
      r.dispose();
      r.forceContextLoss?.();
    }
  }
  return { key: entry.key, sets, sizeK: +(size / p.height).toFixed(4), centreK: +((tall / 2) / p.height).toFixed(4) };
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

// opened by hand: ?keys=oak-grown,pine-old shows those (each set's albedo, then its normal and depth)
const keys = new URLSearchParams(location.search).get('keys');
if (keys)
  for (const k of keys.split(',')) {
    const e = bakePlan().find((q) => q.key === k);
    if (!e) {
      log(`${k}: not in the plan`);
      continue;
    }
    const r = await window.impostorBake.bake(e);
    for (const S of r.sets ?? [])
      for (const which of ['albedo', 'normal']) {
        const img = document.createElement('img');
        img.src = S[which];
        img.title = `${k} ${S.frames}×${S.frames} ${which}`;
        document.getElementById('shots').append(img);
      }
  }
