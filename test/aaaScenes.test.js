import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PBR, PBR_LAYERS, PBR_OF_MAT, pbrOfMaterial, bakeSourceOf } from '../src/render/pbr.js';
import { BAKE_FRAG } from '../src/render/pbrBake.js';
import { DetailCull, projectedPx } from '../src/render/detailCull.js';
import { CITY_PROP_FILES } from '../src/render/cityProps.js';
import { fileShape } from '../src/render/fileShapes.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { shadeVoxel, SHADE_OUT } from '../src/render/voxels.js';

// Phase AV, the AAA look on the other scenes: the carrier's deck and paint, the rooms' finishes,
// the armour range's grass, the city's entrance canopies; the cheaper medium and low tiers.

test('the new layers: the carrier deck a non-skid coat, painted steel, floor tiles; each with its own bake', () => {
  for (const n of ['nonSkid', 'paintedSteel', 'floorTiles']) {
    const k = PBR[n];
    assert.ok(k >= 0, n);
    assert.ok(BAKE_FRAG.includes(`#elif LAYER == ${k}\n`), `${n}'s function in the bake`);
    assert.equal(PBR_LAYERS[k].metal, 0, `${n} not bare metal`);
  }
  assert.equal(pbrOfMaterial('deckSteel'), 'nonSkid');
  assert.equal(PBR_OF_MAT[MAT.deckSteel], PBR.nonSkid);
  // (painted markings take the voxel's own colour: white lines stay white)
  assert.ok(PBR_LAYERS[PBR.nonSkid].tintWeight >= 0.85);
});

test("the bake's cache keyed per layer: a layer added or edited leaves the others' keys as they were", () => {
  const keys = PBR_LAYERS.map((_, k) => bakeSourceOf(k));
  assert.equal(new Set(keys).size, keys.length, 'every layer its own source');
  // another layer's function edited: layer 0's source the same
  const k = PBR.paving;
  const edited = BAKE_FRAG.replace(`#elif LAYER == ${k}\n`, `#elif LAYER == ${k}\n// edited\n`);
  assert.notEqual(edited, BAKE_FRAG);
  assert.equal(bakeSourceOf(0, edited), bakeSourceOf(0));
  assert.notEqual(bakeSourceOf(k, edited), bakeSourceOf(k));
  // a layer appended: the others' too
  const more = BAKE_FRAG.replace(/#endif(?![\s\S]*#endif)/, '#elif LAYER == 99\nSurf surf(vec2 uv) { Surf s; return s; }\n#endif');
  assert.equal(bakeSourceOf(5, more), bakeSourceOf(5));
});

test("a prim's mode 'finish' sets only the finish of what is there: the house's rooms plastered, floored and tiled", () => {
  const sim = createSimulation(cloneScene(SCENARIOS.furnishedHouse));
  const w = sim.world;
  const at = (x, y, z) => {
    const i = w.voxelAt(x, y, z);
    return [MATERIALS[w.mat[i]]?.name, w.finish && w.finish[i] ? w.finishNames[w.finish[i] - 1] : null];
  };
  // (the house at x 4..14, z 3..11 on the ground at y 0.1; its walls 0.3 m of brick)
  assert.deepEqual(at(4.25, 1.5, 5.5), ['brick', 'plaster'], 'the brick inside plastered');
  assert.equal(at(4.15, 1.5, 7)[0], 'glass');
  assert.equal(at(4.15, 1.5, 7)[1], null, 'the window pane in it not');
  assert.deepEqual(at(4.05, 1.5, 5.5), ['brick', null], 'its outer face brick');
  assert.deepEqual(at(6, 0.15, 6), ['concrete', 'timberPlanks'], 'the living room floored');
  assert.deepEqual(at(12, 0.15, 6), ['concrete', 'floorTiles'], 'the kitchen tiled');
  // (the house from its file, PLAN3 HI: its ceiling a 1.2 cm plaster board under the joists, its own voxels, not a finish)
  assert.deepEqual(at(9, 2.95, 6), ['plaster', null], 'a ceiling under the joists');
  assert.deepEqual(at(9, 3.05, 6), ['wood', null], 'the boards over them');
  // (nothing made where there was nothing: a finish box over air leaves it air)
  assert.equal(at(9, 1.5, 6)[0], 'air');
});

test("the carrier's island and the camp's doors painted; the flight deck the non-skid coat", () => {
  const sim = createSimulation(cloneScene(SCENARIOS.carrier));
  const w = sim.world;
  assert.ok(w.finishNames?.includes('paintedSteel'), 'painted steel among the finishes');
  let painted = 0, deck = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.mat[i] === MAT.steel && w.finish?.[i] && w.finishNames[w.finish[i] - 1] === 'paintedSteel') painted++;
    if (w.mat[i] === MAT.deckSteel) deck++;
  }
  assert.ok(painted > 100, `${painted} painted steel voxels`);
  assert.ok(deck > 1000, `${deck} deck voxels`);
});

test('the armour range: grass either side of the firing lane, the lane beaten earth, nothing raised', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  const w = sim.world;
  const name = (x, y, z) => MATERIALS[w.mat[w.voxelAt(x, y, z)]]?.name;
  for (const z of [5, 25, 60, 110]) assert.equal(name(200.5, 0.5, z + 0.5), 'grass', `z ${z}`);
  for (const z of [32, 40, 48]) assert.equal(name(200.5, 0.5, z + 0.5), 'soil', `the lane at z ${z}`);
  // (in the ground's own layer: nothing over it at the field's ends)
  assert.equal(name(1.5, 1.5, 15.5), 'air');
  assert.equal(name(280.5, 1.5, 100.5), 'air');
  assert.equal(SCENARIOS.armourRange.view.edge, 'grass');
});

test("a city block's entrance canopy: a slab 1.4 m out from the wall, its underside 2.8 m up", () => {
  const g = fileShape(CITY_PROP_FILES.canopy, 'Slab'); // (its file: props/city/entrance-canopy)
  g.computeBoundingBox();
  const b = g.boundingBox;
  // (within the model pipeline's quantising step, ~0.05 mm for a 3 m slab: FEAT-330)
  assert.ok(Math.abs(b.min.x) < 1e-4 && Math.abs(b.max.x - 1.4) < 1e-4);
  assert.ok(Math.abs(b.min.y - 2.8) < 1e-4);
  assert.ok(b.max.z - b.min.z >= 2.9);
});

test('detail culling: under detailPx not drawn, under shadowPx no shadow; put back after the frame', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 1000);
  cam.updateMatrixWorld();
  const box = (size, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial());
    m.geometry.computeBoundingSphere();
    m.position.set(0, 0, -z);
    m.castShadow = true;
    m.updateMatrixWorld();
    scene.add(m);
    return m;
  };
  const near = box(1, 10), far = box(0.2, 400), mid = box(0.4, 150), sky = box(0.2, 400);
  sky.frustumCulled = false;
  const H = 700;
  const k = H / (2 * Math.tan(Math.PI / 6));
  assert.ok(projectedPx(0.17, 400, k) < 1 && projectedPx(0.35, 150, k) > 1 && projectedPx(0.35, 150, k) < 3);
  const C = new DetailCull();
  const st = C.apply(scene, cam, H, { detailPx: 1, shadowPx: 3, shadows: true });
  assert.equal(far.visible, false, 'the far speck not drawn');
  assert.equal(sky.visible, true, 'what is not frustum culled left alone');
  assert.equal(near.visible && near.castShadow, true, 'the near box as it was');
  assert.equal(mid.visible, true);
  assert.equal(mid.castShadow, false, 'a few pixels across: no shadow');
  assert.equal(st.hidden, 1);
  assert.equal(st.noCast, 1);
  C.restore();
  assert.ok(far.visible && mid.castShadow, 'put back');
  // off: nothing touched
  C.apply(scene, cam, H, { detailPx: 0, shadowPx: 0 });
  assert.ok(far.visible && mid.castShadow);
});

test('the tiers: high and ultra draw everything; medium and below leave out what is under a pixel or two', () => {
  const P = QUALITY_PRESETS;
  assert.equal(P.ultra.detailPx, 0);
  assert.equal(P.high.detailPx, 0);
  assert.equal(P.high.shadowPx, 0);
  assert.ok(P.medium.detailPx > 0 && P.medium.detailPx <= 1, 'medium: under a pixel only');
  assert.ok(P.medium.shadowPx > 0);
  for (let i = 3; i < QUALITY_LEVELS.length; i++) assert.ok(P[QUALITY_LEVELS[i]].detailPx >= P.medium.detailPx);
});

test("the tank field's tree lines: spots past its long sides, in clumps; a tree copied to a spot about its foot", async () => {
  const { edgeTreeSpots, placedItem } = await import('../src/render/edgeTrees.js');
  const spots = edgeTreeSpots([360, 80], { sides: ['n', 's'], spacing: 8, depth: 16 });
  assert.ok(spots.length > 40 && spots.length < 140, `${spots.length} trees`);
  for (const s of spots) assert.ok(s.z < -3 || s.z > 83, `outside the field (z ${s.z.toFixed(1)})`);
  assert.ok(spots.some((s) => s.z < 0) && spots.some((s) => s.z > 80));
  // (gaps: not one every few metres all along)
  const north = spots.filter((s) => s.z < 0).map((s) => s.x).sort((a, b) => a - b);
  assert.ok(north.some((x, i) => i && x - north[i - 1] > 18), 'a gap in the line');
  // a tree item's instances moved to the spot: its foot there, turned and scaled about it
  const mesh = (n) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), n);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(0.5), 3);
    for (let k = 0; k < n; k++) m.setMatrixAt(k, new THREE.Matrix4().makeTranslation(5, 1 + k, 5));
    return m;
  };
  const it = { t: { species: 'oak' }, segMesh: mesh(2), leafMesh: mesh(3), foot: [5, 0, 5], TU: { uHt: { value: 8 } }, taper: [0.8, 0.7], geo: null };
  const P = placedItem(it, { x: 100, z: -10, yaw: Math.PI / 2, s: 2 }, 1);
  const p = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(P.leafMesh.instanceMatrix.array, 2 * 16));
  assert.ok(p.distanceTo(new THREE.Vector3(100, 1 + 2 * 3, -10)) < 1e-6, `the top card over the spot (${p.toArray()})`);
  assert.deepEqual(P.foot, [100, 1, -10]);
  assert.equal(P.TU.uHt.value, 16);
  assert.equal(P.leafMesh.count, 3);
});

test("the water's mirror drawn every mirrorEvery frames on the lower tiers, at once on a cut or a turn", async () => {
  const { WaterMirror } = await import('../src/render/waterMirror.js');
  const due = WaterMirror.prototype.mirrorDue;
  const cam = new THREE.PerspectiveCamera();
  cam.updateMatrixWorld();
  const M = { every: 2, lastOK: true };
  const seq = [];
  for (let k = 0; k < 6; k++) seq.push(due.call(M, cam));
  assert.deepEqual(seq, [true, false, true, false, true, false]);
  cam.position.set(3, 0, 0); // (a cut)
  cam.updateMatrixWorld();
  assert.equal(due.call(M, cam), true);
  cam.rotation.y = 0.2; // (a turn of 11°)
  cam.updateMatrixWorld();
  assert.equal(due.call(M, cam), true);
  assert.equal(due.call(M, cam), false);
  M.lastOK = false; // (the last one failed: again)
  assert.equal(due.call(M, cam), true);
  const H = { every: 1, lastOK: true };
  assert.ok([0, 1, 2].every(() => due.call(H, cam)), 'high: every frame');
  const { QUALITY_PRESETS: P } = await import('../src/render/quality.js');
  assert.equal(P.high.mirrorEvery, 1);
  assert.equal(P.medium.mirrorEvery, 2);
});

test("the armour range's sward is not drawn wet (it read as a glossy blue sheet of water)", () => {
  const sim = createSimulation(cloneScene(SCENARIOS.armourRange));
  const w = sim.world;
  const i = w.voxelAt(200.5, 0.5, 5.5);
  assert.equal(MATERIALS[w.mat[i]].name, 'grass');
  assert.ok(w.moist[i] > 0.5, 'the green sward holds its water (it does not burn)');
  shadeVoxel(w, i, 0, 'realistic', [0, 0, 0], [0, 0, 0], 0);
  assert.equal(SHADE_OUT.wet, 0, 'no wet sheen');
  // rained on, it still looks wet
  w.moist[i] = 1.6;
  shadeVoxel(w, i, 0, 'realistic', [0, 0, 0], [0, 0, 0], 0);
  assert.ok(SHADE_OUT.wet > 0.9);
});

test("the tank field's edge trees keep their trunks: the template shaded against its own small world", async () => {
  const { growTemplate, placedItem } = await import('../src/render/edgeTrees.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const R = new TreeRenderer(new THREE.Scene());
  // the scene's world (another one, empty where the template's voxels are)
  R.world = createSimulation({ world: { size: [20, 4, 20], h: 1, ground: 'soil' }, weather: { ambient: 15 }, objects: [] }).world;
  const sim = createSimulation({ world: { size: [12, 14, 12], h: 0.25 }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: 'oak', height: 11, crownRadius: 4.6, trunkRadius: 0.4, seed: 3 }, x: 6, z: 6 }] });
  const it = growTemplate(R, sim.world, sim.world.trees[0]);
  const P = placedItem(it, { x: 50, z: -10, yaw: 0, s: 1 }, 2);
  const m = P.segMesh.instanceMatrix.array;
  let sized = 0;
  for (let k = 0; k < P.segMesh.count; k++) if (Math.hypot(m[k * 16], m[k * 16 + 1], m[k * 16 + 2]) > 1e-4) sized++;
  assert.ok(sized > P.segMesh.count * 0.9, `${sized} of ${P.segMesh.count} bark segments drawn`);
  assert.equal(R.world.nx, 20, "the view's world put back");
});

test('the carrier deck’s markings a decal of their own (crisp far off), the deck’s voxels under them its grey', async () => {
  // (the flight deck a model file since FEAT-487: library/models/carrierDeck.json)
  const { MODELS } = await import('../src/models/index.js');
  const carrierDeck = MODELS.carrierDeck;
  const p = Object.fromEntries(Object.entries(carrierDeck.params).map(([k, v]) => [k, v.value]));
  const R = carrierDeck.build(p, { h: 0.5 });
  const D = R.props.find((q) => q.type === 'deckMarks');
  assert.ok(D && D.marks.length > 60, `${D?.marks.length} marks`);
  assert.ok(D.marks.some((k) => k.color[0] > 0.7 && k.color[1] < 0.2), 'the foul line’s red');
  assert.ok(D.marks.some((k) => k.disc && !k.clear) && D.marks.some((k) => k.disc && k.clear), 'the spots’ rings: a disc, its middle cleared');
  // (its file's colours 8 bits a channel)
  for (const q of R.prims.filter((q) => q.material === 'deckSteel')) assert.ok(q.color.every((v, i) => Math.abs(v - [0.36, 0.37, 0.38][i]) < 1 / 255), String(q.color));
});
