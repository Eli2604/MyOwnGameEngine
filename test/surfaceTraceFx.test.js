// FEAT-197 (PLAN3 GT): an object's trace map on its material (operator/surfaceTraceFig.js) and the near
// hanging cloths' maps by the LOD (render/surfaceTraceFx.js): attached, fed by the rain, heavier where wet, freed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { attachSurface, detachSurface, stepSurface } from '../src/operator/surfaceTraceFig.js';
import { SurfaceTraceFx, netUvK } from '../src/render/surfaceTraceFx.js';
import { ClothSheets } from '../src/render/hangingCloth.js';
import { makeCloth } from '../src/sim/lines.js';
import { LIVE } from '../src/render/quality.js';

test('a mesh\'s map on a clone of its material: patched, uploaded when it changes, given back', () => {
  const own = new THREE.MeshStandardMaterial({ color: 0x888888 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 4, 4), own);
  const T = attachSurface(mesh, { N: 32, kind: 'cloth' });
  assert.ok(T && mesh.material !== own, 'its own clone');
  assert.ok(T.map.L.list.length > 900);
  // the patch: the lookups put in where three's chunks are
  const sh = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>\n#include <roughnessmap_fragment>' };
  mesh.material.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /vStUv=uv\*uStK\.xy\+uStK\.zw/);
  assert.match(sh.fragmentShader, /uniform sampler2D uSt/);
  assert.ok(sh.uniforms.uSt.value === T.tex);
  // a splat, a step: uploaded; nothing new: not again
  T.map.splatAt([0, 0, 0], { fluid: 'wine', amount: 1, radius: 0.2 });
  stepSurface(T, 0.2);
  const up = T.uploads;
  assert.ok(up >= 1 && T.data.some((x) => x > 0));
  T.map.clear();
  stepSurface(T, 0.2);
  stepSurface(T, 0.2);
  assert.ok(T.uploads <= up + 1);
  assert.ok(detachSurface(mesh));
  assert.equal(mesh.material, own, 'its own material back');
});

test('the near hanging cloths get maps: rain on them, heavier where wet, freed when far', () => {
  const LQ = { ...LIVE };
  Object.assign(LIVE, { traceN: 64, traceNear: 5, traceMax: 3 });
  try {
    const group = new THREE.Group();
    const sheets = new ClothSheets(group);
    const net = makeCloth({ width: 1.5, height: 1, spacing: 0.1, material: 'cotton', origin: [0, 2, 0] });
    sheets.begin();
    sheets.draw(net, {});
    sheets.end();
    group.updateMatrixWorld(true);
    const C = sheets.cloths.get(net);
    assert.ok(C?.mesh);
    assert.deepEqual(netUvK(net, { uv: 'unit' }), [1, -1, 0, 1]);
    const fx = new SurfaceTraceFx();
    const w0 = net.w0.slice();
    net.splats = [{ uv: [0.5, 0.4], fluid: 'water', amount: 2, radius: 0.3 }];
    fx.update(sheets, { dt: 0.3, cam: new THREE.Vector3(0, 1.6, 3) });
    assert.equal(fx.stats.maps, 1);
    assert.ok(C.mesh.userData.surfTrace, 'its map on its sheet');
    for (let i = 0; i < 5; i++) fx.update(sheets, { dt: 0.2, cam: new THREE.Vector3(0, 1.6, 3) });
    assert.ok(net.w0.some((x, k) => x < w0[k] - 1e-9), 'heavier where wet');
    // far: freed, its points dry again, its own material back
    fx.update(sheets, { dt: 0.2, cam: new THREE.Vector3(0, 1.6, 300) });
    assert.equal(fx.stats.maps, 0);
    assert.ok(!C.mesh.userData.surfTrace);
    for (let k = 0; k < net.n; k++) assert.ok(Math.abs(net.w0[k] - w0[k]) < 1e-9);
  } finally {
    Object.assign(LIVE, LQ);
  }
});
