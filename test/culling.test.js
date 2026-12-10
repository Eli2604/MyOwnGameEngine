import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World, MAT } from '../src/sim/world.js';
import { QUALITY_PRESETS as QUALITY } from '../src/render/quality.js';
import { cullStatic, cullDynamic, cullFollow, alwaysDrawn, refreshBounds, refreshAllBounds, attributeSphere, opaqueVoxel, occludingFace, rayBlocked, sphereHidden, occlusionStep, occludee, Culling, CULL_SWITCH, cullSwitchFromQuery, cullSkinned, skinReach, boxHidden, occludeeBox, eyeView } from '../src/render/culling.js';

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

// ---- PLAN3 FI: the second pass: skinned things by their bones, the pools' options, particles by their reach, the world's batches hidden

test("a skinned mesh: the sphere round its bones as they stand, grown by the skin's reach and the hair's length", () => {
  // a limb of two bones along y, 2 m long, 0.2 m thick; its hair 0.1 m
  const g = new THREE.CylinderGeometry(0.2, 0.2, 2, 8, 4).translate(0, 1, 0);
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), hair = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    si[i * 4] = g.attributes.position.getY(i) < 1 ? 0 : 1;
    sw[i * 4] = 1;
    hair[i * 2] = 0.1;
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('aHair', new THREE.BufferAttribute(hair, 2));
  const root = new THREE.Group();
  const b0 = new THREE.Bone(), b1 = new THREE.Bone();
  b1.position.y = 1;
  b0.add(b1);
  root.add(b0);
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([b0, b1]), new THREE.Matrix4());
  assert.ok(Math.abs(skinReach(mesh) - Math.hypot(1, 0.2)) < 1e-3, 'the farthest vertex from the bone that carries it');
  cullSkinned(mesh, { pad: 0.05, hair: { attr: 'aHair', k: 2 } });
  assert.equal(mesh.frustumCulled, true);
  refreshBounds(mesh);
  assert.equal(mesh.boundingSphere.radius, Infinity, 'just made: drawn whatever the camera, once');
  refreshBounds(mesh);
  const reach = Math.hypot(1, 0.2) + 0.2 + 0.05;
  assert.ok(Math.abs(mesh.boundingSphere.radius - (0.5 + reach)) < 1e-3 && Math.abs(mesh.boundingSphere.center.y - 0.5) < 1e-6);
  // the creature walks off and bends: the sphere goes with its bones (the mesh's own frame does not move: the bones do)
  b0.position.set(40, 0, 0);
  b1.position.set(1, 0, 0);
  root.updateMatrixWorld(true);
  refreshBounds(mesh);
  refreshBounds(mesh); // (the frame after the jump: what it moved by no longer added)
  const S = mesh.boundingSphere;
  assert.ok(Math.abs(S.center.x - 40.5) < 1e-6 && Math.abs(S.radius - (0.5 + reach)) < 1e-3);
  mesh.updateMatrixWorld(true);
  const F = frustumOf(eyeAt(40, 1, 10, 40, 1, 0));
  assert.equal(F.intersectsObject(mesh), true);
  assert.equal(frustumOf(eyeAt(0, 1, 10, 0, 1, 0)).intersectsObject(mesh), false, 'where it was bound: gone from there');
  // every skinned vertex inside the sphere, whatever the pose
  b1.rotation.z = 1.2;
  b0.rotation.x = -0.7;
  root.updateMatrixWorld(true);
  refreshBounds(mesh);
  mesh.skeleton.update();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    mesh.getVertexPosition(i, v);
    assert.ok(v.distanceTo(S.center) <= S.radius + 1e-6, 'vertex ' + i);
  }
});

test("a pool's options: the parked left out, quads by the draw range, a draw range's start, a swelling", () => {
  // points parked far under the world until they are used
  const pos = new Float32Array(30).fill(-1e5);
  pos.set([1, 2, 3, 3, 2, 3], 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = cullDynamic(new THREE.Points(g, new THREE.PointsMaterial()), { pad: 0.5, below: -9e4 });
  refreshBounds(p);
  assert.ok(p.boundingSphere.center.distanceTo(new THREE.Vector3(2, 2, 3)) < 1e-9 && p.boundingSphere.radius === 1.5);
  // quads in a row, indexed: only those the range draws (the rest of the buffer is stale)
  const q = new THREE.BufferGeometry();
  const qp = new Float32Array(4 * 3 * 8).fill(500);
  for (let i = 0; i < 8; i++) qp.set([i % 2, 0, i >> 1], i * 3); // two quads' vertices near the origin
  q.setAttribute('position', new THREE.BufferAttribute(qp, 3));
  q.setIndex(Array.from({ length: 48 }, (_, k) => k % 32));
  q.setDrawRange(0, 12);
  const m = cullDynamic(new THREE.Mesh(q, new THREE.MeshBasicMaterial()), { quads: true });
  refreshBounds(m);
  assert.ok(m.boundingSphere.radius < 3, 'the stale quads at 500 m left out');
  q.setDrawRange(0, 0);
  refreshBounds(m);
  assert.ok(m.boundingSphere.radius < 0, 'nothing drawn');
  // a range that does not start at 0 (a point per cell, those with smoke in them)
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 30 }, (_, k) => (k % 3 === 0 ? k / 3 : 0)), 3));
  r.setDrawRange(6, 3);
  const pr = cullDynamic(new THREE.Points(r, new THREE.PointsMaterial()));
  refreshBounds(pr);
  assert.ok(Math.abs(pr.boundingSphere.center.x - 7) < 1e-9 && Math.abs(pr.boundingSphere.radius - 1) < 1e-9);
  r.setDrawRange(2, 3);
  assert.equal(refreshBounds(pr), true, 'the range moved: made again');
  assert.ok(Math.abs(pr.boundingSphere.center.x - 3) < 1e-9);
  // a shape the shader swells by a share of itself; an owner's pad that changes
  const s = cullDynamic(new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6), new THREE.MeshBasicMaterial()), { grow: 1.1 });
  refreshBounds(s);
  const r0 = s.boundingSphere.radius; // (round the box of its vertices: no smaller than the shape)
  assert.ok(r0 >= 2.2 && r0 <= 2 * Math.sqrt(3) * 1.1 + 1e-6);
  s.userData.cullDyn.pad = 1;
  assert.equal(refreshBounds(s), true);
  assert.ok(Math.abs(s.boundingSphere.radius - (r0 + 1.1)) < 1e-6);
});

test("particles moved by the shader: none ever farther from where it began than its pool's reach", async () => {
  const { ParticleSystem, PARTICLE_KINDS } = await import('../src/render/particles.js');
  const fx = new ParticleSystem(new THREE.Scene(), { level: 'high' });
  const wind = [9, 0, -4];
  fx.update(0.016, { wind });
  for (const k of Object.keys(PARTICLE_KINDS)) fx.emit(k, { pos: [5, 2, 5], vel: [3, 6, -2], count: 4, jitter: 2, lod: false, air: [1, 0.5, 0] });
  fx.update(0.016, { wind });
  const W = Math.hypot(...wind);
  for (const P of Object.values(fx.pools)) {
    assert.equal(P.mesh.frustumCulled, true, P.name);
    const reach = P.rA + P.rB * W;
    assert.ok(reach > 0 && P.mesh.userData.cullDyn.pad >= reach, P.name + ': the pad of its bounds');
    const D = P.data;
    let worst = -Infinity;
    for (let i = 0; i < P.n; i++) {
      const o = i * 4, life = D[1][o + 3], k = D[2][o + 2], acc = D[2][o + 3];
      // (the vertex shader's motion: render/particles.js VERT)
      for (let s = 0; s <= 20; s++) {
        const t = (life * s) / 20;
        const drift = [D[4][o] + wind[0] * D[4][o + 3], D[4][o + 1] + wind[1] * D[4][o + 3], D[4][o + 2] + wind[2] * D[4][o + 3]];
        const v = [D[1][o], D[1][o + 1], D[1][o + 2]];
        let d;
        if (k < 1e-3) d = [0, 1, 2].map((c) => (v[c] + drift[c]) * t + (c === 1 ? 0.5 * acc * t * t : 0));
        else {
          const vT = [drift[0], drift[1] + acc / k, drift[2]], e = Math.exp(-k * t);
          d = [0, 1, 2].map((c) => vT[c] * t + ((v[c] - vT[c]) * (1 - e)) / k);
        }
        worst = Math.max(worst, Math.hypot(...d) + Math.max(D[2][o], D[2][o + 1]) * 0.71 - reach);
      }
    }
    assert.ok(worst <= 1e-6, `${P.name}: ${worst.toFixed(3)} m past its reach`);
    refreshBounds(P.mesh);
    assert.ok(P.mesh.boundingSphere.radius >= reach && P.mesh.boundingSphere.center.distanceTo(new THREE.Vector3(5, 2, 5)) < 2);
  }
  for (let i = 0; i < 400; i++) fx.update(0.05, { wind });
  for (const P of Object.values(fx.pools)) assert.equal(P.rA + P.rB, 0, P.name + ': all dead: no reach left');
  fx.dispose();
});

test("a batch of the world's surface behind the wall: its box hidden; not through a window, over the wall, or with the eye in it", () => {
  const w = walled();
  const eye = [6, 1.6, 2];
  const box = [2, 0, 8, 10, 3, 11.5]; // 8 × 3 × 3.5 m behind the wall
  for (let s = 0; s < 6; s++) assert.equal(boxHidden(w, eye, box, 9, s * 9), true, 'look ' + s);
  assert.equal(boxHidden(w, eye, [2, 0, 8, 10, 5, 11.5], 9, 0), false, 'its top over the wall');
  assert.equal(boxHidden(w, eye, [2, 0, 3, 10, 3, 5], 9, 0), false, 'in front of the wall');
  assert.equal(boxHidden(w, eye, [2, 0, 5, 10, 3, 9], 9, 0), false, 'the wall is in it: its own voxels never hide it');
  assert.equal(boxHidden(w, [6, 1.6, 9], box, 9, 0), false, 'the eye in it');
  assert.equal(boxHidden(walled({ x1: 8 }), eye, box, 9, 0) && boxHidden(walled({ x1: 8 }), eye, box, 9, 9), false, 'past the end of the wall');
  // a window 1 m across, low, level or high, to either side: found within the looks it takes to hide it (twice the hold)
  for (const [x, y] of [[6, 1.5], [6, 1], [5, 2], [4.5, 1.2], [7.5, 1.8]]) {
    const win = walled({ hole: [x, y, 1] });
    let seen = false;
    for (let s = 0; s < 6 && !seen; s++) seen = !boxHidden(win, eye, box, 6, 1000 + s * 6);
    assert.equal(seen, true, `seen through the window at ${x}, ${y}`);
  }
  // a window it is not seen through (over where the eye sees the box on the wall): hidden still
  for (let s = 0; s < 6; s++) assert.equal(boxHidden(walled({ hole: [6, 3.4, 0.5] }), eye, box, 6, s * 6), true);
  // the rays into its volume are spread over all of it (each kind of ray its own run of points)
  const open = new World({ size: [12, 6, 12], h: 0.25 });
  assert.equal(boxHidden(open, eye, box, 6, 0), false);
});

test("the world's batches: looked at in turns while shown, every frame once hidden; shown the frame the wall goes; only the eye's draws", () => {
  const w = walled();
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const mk = (x0, y0, z0, x1, y1, z1) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    root.add(m);
    return occludeeBox(m, g.boundingBox, { kind: 'chunk' });
  };
  const behind = mk(2, 0, 8, 10, 3, 11.5), front = mk(2, 0, 3.2, 10, 3, 5), close = mk(5, 0, 0.5, 7, 1, 1.5);
  const cam = eyeAt(6, 1.6, 2, 6, 1.6, 9);
  scene.add(cam);
  scene.updateMatrixWorld(true);
  const renderer = { shadowMap: { render: () => {} }, info: { render: { frame: 1, calls: 0, triangles: 0 } } };
  const C = new Culling({ renderer });
  C.hook(scene, renderer, cam);
  const T = { occludeRays: 10, occludeChunks: 9, occludeHold: 3, occludeFar: 400 };
  let frames = 0;
  while (!behind.userData.occluded && frames < 40) (C.update(w, cam, root, T), frames++);
  assert.ok(frames >= 6 && frames <= 16, `hidden after twice the hold of looks, the first within eight frames (${frames})`);
  assert.equal(front.userData.occluded, false);
  assert.equal(close.userData.occluded, false, 'within its `near`: never');
  const st = C.update(w, cam, root, T);
  assert.deepEqual([st.boxes, st.byKind.chunk], [3, 1]);
  assert.ok(st.boxesTested >= 1, 'the hidden one looked at every frame');
  scene.onBeforeRender(renderer, scene, cam);
  assert.equal(behind.visible, false);
  renderer.shadowMap.render([{}], scene, cam);
  assert.equal(behind.visible, true, "it still casts into the sun's map");
  scene.onBeforeRender(renderer, scene, new THREE.PerspectiveCamera());
  assert.equal(behind.visible, true, "a mirror's camera");
  C.finish();
  // the wall knocked down: shown the next frame
  for (let i = 0; i < w.N; i++) if (w.mat[i]) w.clearVoxel(i);
  C.update(w, cam, root, T);
  assert.equal(behind.userData.occluded, false);
  // the tier's switch
  const w2 = walled();
  for (let f = 0; f < 20; f++) C.update(w2, cam, root, { ...T, occludeChunks: 0 });
  assert.equal(behind.userData.occluded, false);
  assert.ok(C.report().some((l) => /world's surface/.test(l)));
  for (const [name, Q] of Object.entries(QUALITY)) assert.ok(Q.occludeChunks >= 0, name);
});

test("the far crowd: those in the eye's view first; the eye's draws take only them, the sun's map and a mirror all", async () => {
  const { CrowdFigures, figureLook } = await import('../src/render/crowdFigures.js');
  const L = figureLook({ outfit: { id: 'civilian', cloth: [0.5, 0.5, 0.5] } });
  const R = figureLook({ outfit: { id: 'civilian', cloth: [0.9, 0.1, 0.1] } });
  const C = new CrowdFigures(16);
  const scene = new THREE.Scene();
  scene.add(C.mesh);
  const cam = eyeAt(0, 1.6, 0, 0, 1.6, -10);
  scene.add(cam);
  scene.updateMatrixWorld(true);
  eyeView(cam);
  C.begin();
  // behind the eye, in front, behind, in front, far to the side, in front
  const at = [[0, 30], [0, -8], [3, 40], [-1, -12], [200, 0], [1, -20]];
  at.forEach(([x, z], k) => C.add(x, 0, z, 0, z < 0 ? R : L, { speed: 1, seed: k }));
  C.end(1);
  assert.equal(C.mesh.count, 6, 'all of them outside the draws (the bounds, the sun)');
  assert.equal(C.nEye, 3);
  const M = C.mesh.instanceMatrix.array, col = C.mesh.instanceColor.array;
  for (let k = 0; k < 6; k++) {
    assert.equal(M[k * 16 + 14] < 0, k < 3, 'those in view first');
    assert.equal(col[k * 3] > col[k * 3 + 1] * 2, k < 3, 'each with its own look still (those in front in red)');
  }
  C.mesh.onBeforeRender(null, scene, cam);
  assert.equal(C.mesh.count, 3, "the eye's draw");
  C.mesh.onAfterRender();
  assert.equal(C.mesh.count, 6);
  C.mesh.onBeforeRender(null, scene, new THREE.PerspectiveCamera());
  assert.equal(C.mesh.count, 6, "a mirror's camera: all");
  // the eye moved since they were written (no beginLod between): all of them
  cam.position.x += 1;
  cam.updateMatrixWorld(true);
  C.mesh.onBeforeRender(null, scene, cam);
  assert.equal(C.mesh.count, 6);
  // the page's switch off: as before
  CULL_SWITCH.frustum = false;
  eyeView(cam);
  C.begin();
  at.forEach(([x, z], k) => C.add(x, 0, z, 0, L, { seed: k }));
  C.end(2);
  C.mesh.onBeforeRender(null, scene, cam);
  assert.equal(C.mesh.count, 6);
  CULL_SWITCH.frustum = true;
  C.dispose?.();
});

test('a skinned thing its owner hid: drawn whatever the camera the frame it is shown again (its bones stand where they were)', () => {
  const g = new THREE.CylinderGeometry(0.2, 0.2, 1, 6, 1);
  const n = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, k) => (k % 4 === 0 ? 1 : 0)), 4));
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  const bone = new THREE.Bone();
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  root.add(bone, mesh);
  scene.add(root);
  scene.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([bone]), new THREE.Matrix4());
  cullSkinned(mesh);
  refreshAllBounds();
  refreshAllBounds();
  assert.ok(mesh.boundingSphere.radius < 2, 'by its bones');
  root.visible = false;
  root.position.set(50, 0, 0); // (moved while hidden: its matrices not worked out)
  refreshAllBounds();
  root.visible = true;
  refreshAllBounds();
  assert.equal(mesh.boundingSphere.radius, Infinity, 'shown again: drawn this once');
  scene.updateMatrixWorld(true);
  refreshAllBounds();
  assert.ok(mesh.boundingSphere.radius < 2);
});
