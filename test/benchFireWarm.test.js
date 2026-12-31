import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PATCH } from '../src/sim/patches.js';
import { warmWorld, warmPatches } from '../src/sim/benchWarm.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { PatchRenderer } from '../src/render/patches.js';
import { View } from '../src/render/view.js';
import { parseBench } from '../src/render/lookBench.js';

// WP-FIREFIX: the look bench's feast-fire shot showed the hall's fire as a dark hood with an orange rim. The bench held
// the world the moment the scene was in, before the wood pile's detail patch had had a frame: the coarse pile (25 cm
// voxels, a smoothed cone) was drawn, the flames inside it. The bench now warms the patches round its camera with the
// world held (main.js warmDetail, ui/lookBench.js).
// WP-FIREFIX2: after that fix the hood was still drawn and the fire's light on the bricks was gone. The world was shot as
// the loading left it: a pile lit at the start has no flames in the air yet, and the fire's light is made from them. The
// patch was warmed one update a frame for at most 20 s, fewer than it needs on a slow renderer. The bench now runs the
// world on for the shot's worldSec, then warms the patches, both within stepMs a frame (sim/benchWarm.js).

// (the bench's camera, lookBench.json feast-fire; the hall's place is the world's frame here)
const EYE = [7.5, 2.2, 8.4];
const SHOT = parseBench('?bench=feast-fire&tier=high');

/** The fire's light as the view makes it (render/view.js updateFireLight) from this world, at 20:30 indoors. */
function fireLight(sim, frames = 5) {
  const w = sim.world;
  const v = Object.create(View.prototype);
  Object.assign(v, { world: w, fireLightOn: true, fireLight: { position: new THREE.Vector3(), intensity: 0 }, diag: Math.hypot(...w.size), time: 0.3, dark: true, sun: { intensity: 0 }, dayF: 0 });
  for (let k = 0; k < frames; k++) v.updateFireLight(sim.stats);
  return v.fireLight;
}

test('a held world: the feast fire\'s patch warms and is shown, its coarse pile hidden, the world\'s clock unmoved', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.feast));
  const w = sim.world;
  const P = sim.patches;
  const f = P.list.find((p) => p.type === 'campfire');
  assert.ok(f, 'the wood pile has a campfire patch');
  const t0 = w.time;
  P.update(EYE, PATCH.work);
  assert.ok(f.awake && !f.live, 'awake, not yet shown after one frame');
  assert.ok(P.warming().includes(f), 'listed as warming');
  assert.ok(f.coarseVoxels().some((i) => !(w.flags[i] & F_HIDDEN)), 'its coarse pile still drawn meanwhile (the hood)');
  let frames = 1;
  while (P.warming().length && frames < 600) {
    P.update(EYE, PATCH.work);
    frames++;
  }
  assert.equal(P.warming().length, 0, `warm in ${frames} frames`);
  assert.ok(f.live, 'shown');
  assert.ok(f.coarseVoxels().every((i) => w.flags[i] & F_HIDDEN), 'its coarse pile not drawn');
  assert.ok(f.sim.world.flame.some((v) => v > 0.04), 'its own flames burn (what its flames are drawn from)');
  assert.equal(w.time, t0, 'the world itself held');
});

test('as loading leaves it the fire has no light; the bench runs the world on, then the shot has its patch drawn and the fire\'s light on', () => {
  assert.ok(SHOT.worldSec > 0, 'the feast-fire shot runs its world on (lookBench.json worldSec)');
  assert.ok(SHOT.settle.stepMs > 0, 'within stepMs a frame');
  const sim = createSimulation(cloneScene(SCENARIOS.feast));
  const w = sim.world;
  const P = sim.patches;
  const f = P.list.find((p) => p.type === 'campfire');
  // the after-fix shot: the world at its start, its pile lit but no flames in the air: the fire's light out
  assert.equal(fireLight(sim).intensity, 0, 'no light from a fire whose flames are not up yet');
  // the bench: the world run on (a few calls, as frames), then the patches warmed
  const t0 = w.time;
  let calls = 0;
  while (!warmWorld(sim, SHOT.worldSec, { ms: Infinity, cam: EYE }) && calls < 50) calls++;
  assert.ok(w.time >= t0 + SHOT.worldSec - 1e-6, `the world ran its ${SHOT.worldSec} s (${w.time.toFixed(2)})`);
  assert.equal(warmWorld(sim, SHOT.worldSec, { ms: Infinity, cam: EYE }), true, 'done: no further step');
  assert.ok(Math.abs(w.time - t0 - SHOT.worldSec) < 0.05, 'and no more than that');
  // (one call, as one slow frame, within its time: not one update a frame)
  assert.equal(warmPatches(P, EYE, { ms: 60e3 }), true, 'the patches warm in one call');
  assert.ok(f.live && f.awake, 'the fire\'s patch shown');
  // the fire's light: from the coarse flame field, which the patch leaves as the scene's fire
  const L = fireLight(sim);
  assert.ok(L.intensity > 1, `the fire's light on (${L.intensity.toFixed(2)})`);
  const d = Math.hypot(L.position.x - f.ht.pos[0], L.position.z - f.ht.pos[2]);
  assert.ok(d < 1, `at the fireplace (${d.toFixed(2)} m off the pile)`);
  // the render side: the patch's meshes in the scene and drawn, its flames, the coarse flames there left to it
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const R = new PatchRenderer(root);
  for (let k = 0; k < 3; k++) R.update(k / 60, P, 'realistic', 1 / 60, 800);
  const it = R.items.get(f);
  assert.ok(it, 'the patch has its renderer item');
  assert.equal(it.group.parent, root, 'its group in the scene');
  assert.ok(it.group.visible, 'and visible');
  let meshes = 0;
  let tris = 0;
  it.group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    meshes++;
    tris += (o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) / 3;
  });
  assert.ok(meshes > 0 && tris > 500, `its fine logs meshed (${meshes} meshes, ${tris} triangles)`);
  assert.ok(it.flames && it.flames.spawned > 0, `its own flames drawn (${it.flames?.spawned} particles)`);
  assert.equal(R.coarseSkip.length, 1, 'the coarse flames in its box not drawn: its own are');
  // no crossfade: the switch is whole at once, the coarse pile hidden while the patch is drawn
  assert.ok(f.coarseVoxels().every((i) => w.flags[i] & F_HIDDEN), 'the coarse pile hidden (no hood)');
  // held: the shot's frames do not move the world, and the light stays
  const t1 = w.time;
  assert.equal(warmPatches(P, EYE, { ms: 0 }), true);
  assert.equal(w.time, t1, 'the world held while the patches warm');
  assert.ok(fireLight(sim, 30).intensity > 1, 'the light still on over the shot\'s frames');
});

test('the bench runs the world on and warms the detail before its shot is ready; the page hands it both', () => {
  const ui = readFileSync(new URL('../src/ui/lookBench.js', import.meta.url), 'utf8');
  const held = ui.indexOf('state.running = false');
  const world = ui.indexOf('ctx.warmWorld(B.worldSec');
  const warm = ui.indexOf('ctx.warmDetail(S.stepMs');
  const ready = ui.indexOf('ready: true');
  assert.ok(held > 0 && world > held && warm > world && ready > warm, 'held, run on, warmed, then ready');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  // one call on one line (its argument object holds a getter, `get editor() { return editor; }`, so no [^;] here)
  assert.match(main, /runBench\([^\n]*warmWorld[^\n]*warmDetail/, 'main.js passes warmWorld and warmDetail');
  assert.match(main, /warmPatches\(P, view\.cameraLocal\(\), \{ ms \}\)/);
  assert.match(main, /benchWarmWorld\(sim, sec, \{ ms, cam: view\.cameraLocal\(\) \}\)/);
});
