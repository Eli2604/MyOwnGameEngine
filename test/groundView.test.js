import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GroundBed, PosedContacts, bedSurface, GroundView } from '../src/rig/groundView.js';
import { normalizeGround, groundWhyNot, GROUND_SOILS, normalizeWorkbenchItem } from '../src/rig/rigWorkbench.js';
import { shareLoads, GC } from '../src/sim/contactImage.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { propGround } from '../src/sim/groundProps.js';
// (the cart's wheels' gauge: its rig file's, public/examples/rigs/ground-props.rig.json, FEAT-258)
const GA = propGround('ground-props#cart').parts[0].across;

// FEAT-246: the Rig's View › Ground: a bed of soil under the thing on the stage, its traces previewed live, by the
// same contact image and surfaces' rules as the scenes; not for sky or underwater motions.

test('the soils offered and their depths are the file\'s; the item keeps its ground', () => {
  assert.deepEqual(GROUND_SOILS, ['snow', 'dust', 'mud', 'sand', 'grass', 'wet']);
  assert.deepEqual(normalizeGround({}), { soil: 'snow', depth: GC.soils.snow.depth });
  assert.equal(normalizeGround({ soil: 'mud', depth: 9 }).depth, GC.soils.mud.max, 'its depth in the soil\'s range');
  assert.equal(normalizeGround({ soil: 'lava' }).soil, 'snow');
  assert.deepEqual(normalizeWorkbenchItem({ kind: 'human', ground: { soil: 'sand', depth: 0.2 } }, 'human').ground, { soil: 'sand', depth: 0.2 });
  assert.equal(bedSurface({ soil: 'wet', depth: 0.1 }).kind, 'soilWet');
});

test('not for sky or underwater motions: in the air, on the sea, a fish, a boat, a flyer while it flies', () => {
  assert.equal(groundWhyNot({ item: 'human' }), null);
  assert.equal(groundWhyNot({ item: 'horse', environment: { environment: 'land' } }), null);
  assert.match(groundWhyNot({ item: 'human', environment: { environment: 'air' } }), /air/);
  assert.match(groundWhyNot({ item: 'tank', environment: { environment: 'sea' } }), /water/);
  for (const it of ['fish', 'shark', 'dolphin', 'submarine', 'boat']) assert.match(groundWhyNot({ item: it }), /water/, it);
  assert.match(groundWhyNot({ item: 'jet' }), /flies/);
  assert.equal(groundWhyNot({ item: 'dragon' }), null, 'the dragon walks too');
  assert.match(groundWhyNot({ item: 'dragon', airborne: true }), /flying now/);
});

/** A man's legs as bones: hips, a thigh, a shin and a foot each side, his feet at the floor. */
function legs() {
  const root = new THREE.Group();
  const hips = new THREE.Bone();
  hips.name = 'hips';
  hips.position.set(0, 0.95, 0);
  root.add(hips);
  const feet = {};
  for (const [s, x] of [['L', 0.1], ['R', -0.1]]) {
    const shin = new THREE.Bone();
    shin.name = 'shin' + s;
    shin.position.set(x, -0.5, 0);
    hips.add(shin);
    const foot = new THREE.Bone();
    foot.name = 'foot' + s;
    foot.position.set(0, -0.37, 0);
    shin.add(foot);
    const toe = new THREE.Bone();
    toe.name = 'toes' + s;
    toe.position.set(0, -0.06, 0.15);
    foot.add(toe);
    feet[s] = foot;
  }
  return { root, hips, feet };
}

test('his soles from his rig file on his foot bones: on the ground they press, lifted they do not', () => {
  const { root, feet } = legs();
  const R = rigOf('human');
  const P = new PosedContacts();
  let parts = P.read(root, { top: 0, ground: R.ground, dt: 1 / 60 });
  assert.deepEqual(parts.map((c) => c.id).sort(), ['soleL', 'soleR'], 'both soles on the ground');
  assert.ok(parts.every((c) => c.shape === 'ellipse' && Math.abs(c.L - 0.28) < 1e-6), 'the sole\'s size from his rig file');
  // his right foot lifted
  feet.R.position.y += 0.2;
  parts = P.read(root, { top: 0, ground: R.ground, dt: 1 / 60 });
  assert.deepEqual(parts.map((c) => c.id), ['soleL']);
  shareLoads([{ id: 'him', mass: 80, contacts: parts }]);
  assert.ok(Math.abs(parts[0].load - 80 * 9.81) < 1e-6, 'all his weight on the one foot down');
  // in 30 cm of snow his feet (at the floor) are in it
  assert.equal(P.read(root, { top: 0.3, ground: R.ground }).length, 2);
});

test('a thing with no ground contacts: its meshes\' vertices at the ground; a wheel rolls, a crate slides', () => {
  const root = new THREE.Group();
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 24), new THREE.MeshBasicMaterial());
  wheel.rotation.z = Math.PI / 2; // (its axle along x)
  wheel.position.set(0, 0.35, 0);
  root.add(wheel);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshBasicMaterial());
  crate.position.set(2, 0.3, 0);
  root.add(crate);
  const P = new PosedContacts();
  const dt = 1 / 30, v = 1.2;
  let parts = [];
  for (let k = 0; k < 4; k++) {
    // the wheel rolls along +z (turning about its axle as fast as it goes), the crate is pushed along +z
    wheel.position.z += v * dt;
    wheel.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), (v * dt) / 0.35);
    crate.position.z += v * dt;
    parts = P.read(root, { top: 0, dt });
  }
  const W = parts.find((c) => c.id === wheel.uuid), C = parts.find((c) => c.id === crate.uuid);
  assert.ok(W && C, 'both at the ground');
  assert.equal(W.shape, 'points');
  assert.ok(W.rolling && W.slip === 0, 'the wheel rolls');
  assert.ok(!C.rolling && Math.abs(C.slip - v) < 0.05, `the crate slides (${C.slip.toFixed(2)} m/s)`);
});

test('the bed: snow packed under a boot, a crate\'s drag ploughs; mud pressed with its berms; grass laid flat', () => {
  const boot = (x, z, load = 800) => ({ shape: 'ellipse', x, z, yaw: 0, L: 0.28, W: 0.11, load, touch: true, slip: 0 });
  const snow = new GroundBed({ soil: 'snow', depth: 0.3 });
  const t = (B, x, z) => Math.floor(x / B.cell) - B.ox + B.n * (Math.floor(z / B.cell) - B.oz);
  snow.apply([boot(0.5, 0.5)]);
  const d = snow.depth[t(snow, 0.5, 0.5)];
  assert.ok(d < 0.12 && snow.rho[t(snow, 0.5, 0.5)] > 300, `30 cm of fresh snow packed to ${(d * 100).toFixed(1)} cm under a boot`);
  assert.ok(Math.abs(snow.depth[t(snow, 1.5, 0.5)] - 0.3) < 1e-6, 'beside it as it fell');
  // again as hard: no deeper
  snow.apply([boot(0.5, 0.5)]);
  assert.equal(snow.depth[t(snow, 0.5, 0.5)], d, 'pressed again as hard, no deeper');
  // a crate dragged along +z: a band packed, the snow ploughed up ahead of it
  const drag = new GroundBed({ soil: 'snow', depth: 0.3 });
  for (let z = 0; z < 1; z += 0.05) drag.apply([{ shape: 'box', x: 0.5, z, yaw: 0, L: 0.6, W: 0.6, load: 1200 * 1.4, slip: 1, vx: 0, vz: 1, touch: true }]);
  const front = Math.max(...[1.32, 1.37, 1.42].map((z) => drag.depth[t(drag, 0.5, z)]));
  assert.ok(drag.depth[t(drag, 0.5, 0.5)] < 0.28 && front > 0.3, `the band ${(drag.depth[t(drag, 0.5, 0.5)] * 100).toFixed(1)} cm, ahead of it ${(front * 100).toFixed(1)} cm`);
  const mud = new GroundBed({ soil: 'mud', depth: 0.2 });
  mud.apply([boot(0.5, 0.5, 1000)]);
  let berm = 0;
  for (let k = 0; k < mud.dh.length; k++) if (mud.dh[k] > 0) berm++;
  assert.ok(mud.dh[t(mud, 0.5, 0.5)] < -0.005 && berm > 4, `mud pressed ${(mud.dh[t(mud, 0.5, 0.5)] * 100).toFixed(1)} cm, berm round it`);
  const grass = new GroundBed({ soil: 'grass', depth: 0.06 });
  grass.apply([boot(0.5, 0.5)]);
  assert.ok(grass.crush[t(grass, 0.5, 0.5)] > 100, 'grass laid flat');
  // dust is shallow and firm: a boot's print but shallower than in mud
  const dust = new GroundBed({ soil: 'dust', depth: 0.02 });
  dust.apply([boot(0.5, 0.5, 1000)]);
  assert.ok(dust.dh[t(dust, 0.5, 0.5)] < 0 && dust.dh[t(dust, 0.5, 0.5)] > mud.dh[t(mud, 0.5, 0.5)], 'a shallow print in dust');
});

test('cost: a frame of the ground view (a man\'s soles read and the bed pressed) is well under a millisecond', () => {
  const { root, hips } = legs();
  const R = rigOf('human');
  const P = new PosedContacts();
  const bed = new GroundBed({ soil: 'snow', depth: 0.3 });
  const n = 300;
  const t0 = performance.now();
  for (let k = 0; k < n; k++) {
    hips.position.z += 0.02;
    const parts = P.read(root, { top: 0.3, ground: R.ground, dt: 1 / 60 });
    shareLoads([{ id: 'him', mass: 80, contacts: parts }]);
    bed.apply(parts);
  }
  const ms = (performance.now() - t0) / n;
  console.log(`View › Ground: ${(ms * 1000).toFixed(0)} µs a frame (a man, snow)`);
  assert.ok(ms < 1, `${ms.toFixed(2)} ms`);
});

test('the workbench\'s View › Ground: offered on land, its soil and depth set and kept, not offered for a fish', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  installFakeDom();
  const m = new Map();
  const S = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const got = [];
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountRigWorkbenchPanel({ host, storage: S, itemId: 'human', onGround: (g) => got.push(g), groundReadout: () => 'Snow 30 cm · 2 parts' });
  P.show('view');
  P.toggleView('ground');
  assert.equal(P.curItem().view.ground, true);
  assert.match(P.panel.textContent, /GroundSnowDustMudSandGrassWet ground25 cm/, 'the soil and its depth offered');
  P.setGround({ soil: 'mud', depth: 0.12 });
  assert.deepEqual(got.at(-1), { soil: 'mud', depth: 0.12 });
  assert.deepEqual(P.curItem().ground, { soil: 'mud', depth: 0.12 }, 'kept with the item');
  P.setId('fish');
  assert.equal(P.id, 'fish');
  P.openSection('view');
  assert.match(P.panel.textContent, /Ground: not here \(it moves in the water/, 'a fish: not offered');
});

test('a scene of ground/traces.json plays on the bed: a horse pulling a cart leaves its hooves\' and its wheels\' traces in the snow', async () => {
  const scene = new THREE.Scene();
  const gv = new GroundView(scene);
  gv.set({ soil: 'snow', depth: 0.3, scene: 'horseCart' });
  assert.equal(gv.bed.n, GC.bed.sceneSize, 'a larger bed for a scene');
  gv.step(null, {}, 1 / 30);
  await gv.loading;
  for (let k = 0; k < 100; k++) gv.step(null, {}, 1 / 30);
  assert.ok(gv.props && gv.props.children.length === 2, 'the horse and the cart drawn as stand-ins');
  const B = gv.bed;
  let packed = 0;
  for (let t = 0; t < B.depth.length; t++) if (B.depth[t] < 0.2) packed++;
  const cart = gv.scn.by.cart;
  const t = (x, z) => Math.floor(x / B.cell) - B.ox + B.n * (Math.floor(z / B.cell) - B.oz);
  const x = cart.p[0] - 1.2;
  assert.ok(B.depth[t(x, cart.p[2] + GA)] < 0.15 && B.depth[t(x, cart.p[2] + GA / 2)] > 0.29, 'a wheel\'s rut, the snow between the wheels untouched');
  assert.ok(packed > 60, `${packed} texels packed`);
  assert.match(gv.text(), /A horse pulling a cart/);
  gv.dispose();
  assert.equal(scene.children.length, 0, 'all gone');
});
