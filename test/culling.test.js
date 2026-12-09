import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World, MAT } from '../src/sim/world.js';
import { QUALITY_PRESETS as QUALITY } from '../src/render/quality.js';
import { cullStatic, cullDynamic, cullFollow, alwaysDrawn, refreshBounds, refreshAllBounds, attributeSphere, opaqueVoxel, occludingFace, rayBlocked, sphereHidden, occlusionStep, occludee, Culling, CULL_SWITCH, cullSwitchFromQuery } from '../src/render/culling.js';

// PLAN3 EY: the engine's culling (render/culling.js): bounds that are right for what moves, and the voxel world hiding things from the eye.

const frustumOf = (cam) => {
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix?.();
  return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
};
const eyeAt = (x, y, z, tx, ty, tz) => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  c.position.set(x, y, z);
  c.lookAt(tx, ty, tz);
  return c;
};

test('an instanced pool: a sphere round its instances, made again when they are written; empty: no pass draws it', () => {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial(), 16);
  m.count = 0;
  cullDynamic(m);
  assert.equal(m.frustumCulled, true);
  refreshBounds(m);
  m.updateMatrixWorld(true);
  const F = frustumOf(eyeAt(0, 1, 0, 0, 1, -10));
  assert.equal(F.intersectsObject(m), false, 'nothing in it: culled wherever it is');
  // two instances in front of the camera, one of no size far behind it
  const M = new THREE.Matrix4();
  m.setMatrixAt(0, M.makeTranslation(-1, 1, -8));
  m.setMatrixAt(1, M.makeTranslation(1, 1, -12));
  m.setMatrixAt(2, M.makeScale(0, 0, 0).setPosition(0, 0, 500));
  m.count = 3;
  m.instanceMatrix.needsUpdate = true;
  assert.equal(refreshBounds(m), true);
  assert.equal(refreshBounds(m), false, 'not made again while nothing was written');
  const S = m.boundingSphere;
  assert.ok(S.center.distanceTo(new THREE.Vector3(0, 1, -10)) < 1e-6, 'the one of no size left out');
  assert.ok(S.radius >= Math.hypot(1, 2) + 0.17 && S.radius < 2.6);
  assert.equal(F.intersectsObject(m), true);
  // moved behind the camera: culled by the eye, seen by a camera that looks there (the sun's, a mirror's)
  m.setMatrixAt(0, M.makeTranslation(0, 1, 30));
  m.count = 1;
  m.instanceMatrix.needsUpdate = true;
  refreshBounds(m);
  assert.equal(F.intersectsObject(m), false);
  assert.equal(frustumOf(eyeAt(0, 20, 30, 0, 0, 30.01)).intersectsObject(m), true, 'per camera');
});

test('points written every frame: the sphere round the drawn range, by the version of the buffer', () => {
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(30), 3);
  g.setAttribute('position', pos);
  g.setDrawRange(0, 0);
  const p = new THREE.Points(g, new THREE.PointsMaterial());
  cullDynamic(p, { pad: 0.5 });
  refreshBounds(p);
  assert.equal(p.boundingSphere.radius, -Infinity);
  pos.setXYZ(0, 5, 0, 0);
  pos.setXYZ(1, 7, 0, 0);
  pos.setXYZ(2, 900, 0, 0); // (past the draw range: not counted)
  pos.needsUpdate = true;
  g.setDrawRange(0, 2);
  refreshBounds(p);
  assert.deepEqual(p.boundingSphere.center.toArray(), [6, 0, 0]);
  assert.equal(p.boundingSphere.radius, 1.5);
  g.setDrawRange(0, 3);
  refreshBounds(p);
  assert.ok(p.boundingSphere.radius > 400, 'the count changed: made again');
  const S = new THREE.Sphere();
  attributeSphere(new THREE.BufferAttribute(new Float32Array([NaN, 0, 0, 1, 1, 1]), 3), 2, S, 0);
  assert.deepEqual(S.center.toArray(), [1, 1, 1]);
});

test('an instanced geometry placed by an attribute; a static mesh a shader moves: grown by the most it moves', () => {
  const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  const at = new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 10, 0, 0]), 3);
  g.setAttribute('aAt', at);
  g.instanceCount = 2;
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  cullDynamic(m, { attr: 'aAt' });
  refreshBounds(m);
  assert.deepEqual(m.boundingSphere.center.toArray(), [5, 0, 0]);
  assert.ok(Math.abs(m.boundingSphere.radius - (5 + Math.SQRT1_2)) < 1e-6);
  g.instanceCount = 0;
  refreshBounds(m);
  assert.equal(m.boundingSphere.radius, -Infinity);

  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.MeshBasicMaterial());
  cullStatic(flag, 0.6);
  assert.ok(Math.abs(flag.boundingSphere.radius - (Math.hypot(1, 0.5) + 0.6)) < 1e-6);
  assert.equal(flag.frustumCulled, true);
  assert.equal(flag.geometry.boundingSphere.radius < flag.boundingSphere.radius, true, 'the sphere of the geometry itself untouched');
  const sky = alwaysDrawn(new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial()), 'the sky: round the camera');
  assert.equal(sky.frustumCulled, false);
  assert.equal(sky.userData.alwaysDrawn, 'the sky: round the camera');
});

test('a skinned thing: the sphere follows its anchor', () => {
  const root = new THREE.Group();
  const bone = new THREE.Object3D();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  root.add(bone, mesh);
  root.position.set(100, 0, 0);
  bone.position.set(0, 1, 40);
  cullFollow(mesh, bone, 1.5);
  root.updateMatrixWorld(true);
  refreshAllBounds();
  const w = mesh.boundingSphere.clone().applyMatrix4(mesh.matrixWorld);
  assert.ok(w.center.distanceTo(new THREE.Vector3(100, 1, 40)) < 1e-9);
  assert.equal(w.radius, 1.5);
});

// a 12 × 6 × 12 m world of 0.25 m voxels, a brick wall across x at z = 6 m, 4 m high
function walled({ mat = 'brick', hole = null, height = 4, x0 = 0, x1 = 12 } = {}) {
  const w = new World({ size: [12, 6, 12], h: 0.25 });
  const k = Math.round(6 / w.h);
  for (let x = Math.round(x0 / w.h); x < Math.round(x1 / w.h); x++)
    for (let y = 0; y < Math.round(height / w.h); y++) {
      if (hole && Math.abs((x + 0.5) * w.h - hole[0]) < hole[2] / 2 && Math.abs((y + 0.5) * w.h - hole[1]) < hole[2] / 2) continue;
      w.setVoxel(w.idx(x, y, k), MAT[mat]);
    }
  return w;
}

test('the occluders: voxels that fill their cell and are not seen through, eroded by a voxel', () => {
  const w = walled();
  const k = Math.round(6 / w.h);
  assert.equal(opaqueVoxel(w, 10, 4, k), true);
  assert.equal(opaqueVoxel(w, 10, 4, k + 1), false);
  assert.equal(opaqueVoxel(w, -1, 4, k), false);
  assert.equal(occludingFace(w, 10, 4, k, 2), true, 'the face of the wall, its eight neighbours brick');
  assert.equal(occludingFace(w, 10, 15, k, 2), false, 'the top course: an edge is a voxel shorter');
  assert.equal(occludingFace(w, 10, 4, k, 0), false, 'a wall one voxel thick, met edge on');
  const g = walled({ mat: 'glass' });
  assert.equal(opaqueVoxel(g, 10, 4, k), false, 'glass is seen through');
  // the voxels of a door, a thin part: never an occluder
  w.doorTag[w.idx(20, 4, k)] = 1;
  assert.equal(opaqueVoxel(w, 20, 4, k), false);
  w.dens[w.idx(24, 4, k)] = 0.3;
  assert.equal(opaqueVoxel(w, 24, 4, k), false);
  assert.equal(rayBlocked(w, [6, 1.5, 2], [6, 1.5, 10], 8), true);
  assert.equal(rayBlocked(w, [6, 1.5, 2], [6, 1.5, 10], 3.5), false, 'counted to the near side of the thing only');
  assert.equal(rayBlocked(w, [6, 5, 2], [6, 5, 10], 8), false, 'over the wall');
});

test('a thing behind the wall is hidden; through an opening, past its edge, in front of it or close by it is not', () => {
  const eye = [6, 1.6, 2];
  const man = [6, 1, 9];
  const w = walled();
  for (let f = 0; f < 5; f++) assert.equal(sphereHidden(w, eye, man, 1.2, 10, f), true, 'frame ' + f);
  assert.equal(sphereHidden(w, eye, [6, 1, 4.5], 1.2, 10, 0), false, 'in front of the wall');
  assert.equal(sphereHidden(w, [6, 1.6, 6.9], man, 1.2, 10, 0), false, 'the eye past the wall');
  assert.equal(sphereHidden(w, eye, [6, 5.6, 9], 1.2, 10, 0), false, 'over the wall');
  assert.equal(sphereHidden(walled({ mat: 'glass' }), eye, man, 1.2, 10, 0), false, 'a glass wall');
  assert.equal(sphereHidden(walled({ x1: 6 }), eye, [6.9, 1, 9], 1.2, 10, 0), false, 'half past the end of the wall');
  // a window 0.75 m across on the line to him: found within the frames it takes to hide him (hold × rays points)
  const win = walled({ hole: [6, 1.4, 0.75] });
  let seen = false;
  for (let f = 0; f < 3 && !seen; f++) seen = !sphereHidden(win, eye, man, 1.2, 10, f);
  assert.equal(seen, true, 'seen through the window');
  // within `near` of the eye: never hidden
  assert.equal(sphereHidden(w, [6, 1.6, 4.2], [6, 1, 6.6], 1.2, 10, 0, 1.5), false);
});

test('no pop: hidden after `hold` frames in a row, shown the frame it is not', () => {
  const st = {};
  assert.equal(occlusionStep(st, true, 3), false);
  assert.equal(occlusionStep(st, true, 3), false);
  assert.equal(occlusionStep(st, true, 3), true);
  assert.equal(occlusionStep(st, true, 3), true);
  assert.equal(occlusionStep(st, false, 3), false, 'at once');
  assert.equal(occlusionStep(st, true, 3), false, 'and three frames again');
});

test('only the draws of the eye hide it: the shadow pass and every other camera draw it', () => {
  const w = walled();
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const man = new THREE.Group();
  man.position.set(6, 0, 9);
  const open = new THREE.Group();
  open.position.set(6, 0, 4.5);
  root.add(man, open);
  occludee(man, { center: [0, 1, 0], radius: 1.0, kind: 'figure' });
  occludee(open, { center: [0, 1, 0], radius: 1.0, kind: 'figure' });
  const cam = eyeAt(6, 1.6, 2, 6, 1.6, 9);
  scene.add(cam);
  scene.updateMatrixWorld(true);
  let shadowSaw = null;
  const renderer = { shadowMap: { render: () => (shadowSaw = man.visible) }, info: { render: { frame: 1, calls: 0, triangles: 0 } } };
  const C = new Culling({ renderer });
  const T = { occludeRays: 10, occludeHold: 3, occludeFar: 400 };
  C.hook(scene, renderer, cam);
  for (let f = 0; f < 2; f++) {
    C.update(w, cam, root, T);
    assert.equal(man.userData.occluded, false, 'not before the hold');
  }
  const st = C.update(w, cam, root, T);
  assert.equal(man.userData.occluded, true);
  assert.equal(open.userData.occluded, false);
  assert.deepEqual([st.occludees, st.occluded, st.byKind.figure], [2, 1, 1]);
  assert.equal(man.visible, true, 'the visibility his owner gave him untouched outside the draws');
  scene.onBeforeRender(renderer, scene, cam);
  assert.equal(man.visible, false, 'the draw of the eye');
  renderer.shadowMap.render([{}], scene, cam);
  assert.equal(shadowSaw, true, 'the shadow pass of the same draw');
  scene.onBeforeRender(renderer, scene, cam);
  assert.equal(man.visible, false);
  scene.onBeforeRender(renderer, scene, new THREE.PerspectiveCamera());
  assert.equal(man.visible, true, 'the camera of a mirror');
  scene.onBeforeRender(renderer, scene, cam);
  C.finish();
  assert.equal(man.visible, true);
  // hidden by his owner (the rung of the crowd): left alone
  man.visible = false;
  C.update(w, cam, root, T);
  scene.onBeforeRender(renderer, scene, cam);
  C.finish();
  assert.equal(man.visible, false);
  man.visible = true;
  // the wall knocked down: shown the next frame
  for (let f = 0; f < 3; f++) C.update(w, cam, root, T);
  assert.equal(man.userData.occluded, true);
  for (let i = 0; i < w.N; i++) if (w.mat[i]) w.clearVoxel(i);
  C.update(w, cam, root, T);
  assert.equal(man.userData.occluded, false);
  // the switch of the tier
  assert.equal(C.update(walled(), cam, root, { occludeRays: 0 }).skipped, 'tier');
  assert.ok(C.report().length >= 2);
});

test('the tiers carry the knobs; the switch of the page', () => {
  for (const [name, T] of Object.entries(QUALITY)) {
    assert.ok(T.occludeRays >= 8, name);
    assert.ok(T.occludeHold >= 3, name);
    assert.ok(T.occludeFar >= 250, name);
  }
  assert.equal(cullSwitchFromQuery('?scenario=x'), null);
  assert.deepEqual(CULL_SWITCH, { frustum: true, occlusion: true });
  cullSwitchFromQuery('?cull=0');
  assert.deepEqual(CULL_SWITCH, { frustum: false, occlusion: false });
  const m = cullStatic(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), 1);
  assert.equal(m.frustumCulled, false, 'as before this phase');
  CULL_SWITCH.frustum = CULL_SWITCH.occlusion = true;
});
