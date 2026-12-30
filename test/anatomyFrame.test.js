// WP-ANATOMY2 (FEAT-439 stage 2): the anatomy view's framing (the whole body, head included, for any height; a region),
// a creature's skin and x-ray with no anatomy data, and the editors' group (src/operator/anatomyLayers.js anatomyRegionBox,
// frameBox, anatomyFraming; src/ui/anatomyPanel.js; src/ui/anatomyGroup.js). No BodyParts3D needed: nothing here reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import RULES from '../src/files/rules/anatomy.json' with { type: 'json' };

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { AnatomyLayers, anatomyRegionBox, frameBox, anatomyFraming, anatomyScale } = await import('../src/operator/anatomyLayers.js');
const { anatomyPanel, ANATOMY_REGIONS } = await import('../src/ui/anatomyPanel.js');
const { anatomyGroup, orbitTo } = await import('../src/ui/anatomyGroup.js');
const { sexBody } = await import('../src/sim/bodyDesign.js');
const { LIVE } = await import('../src/render/quality.js');

const A0 = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
const man = () => new OperatorFigure(A0, { zones: false, loadout: 'unarmed' });
const notFetched = () => Promise.reject(new Error('not fetched'));

/** Every corner of the box inside the camera's view (NDC within ±1), the camera at the framing. */
function fits(box, F, cam, yaw = 0.3) {
  cam.position.copy(F.centre).add(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(F.dist));
  cam.lookAt(F.centre);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) {
    const p = new THREE.Vector3(x, y, z).project(cam);
    if (Math.abs(p.x) > 1.001 || Math.abs(p.y) > 1.001) return false;
  }
  return true;
}

test('anatomy framing: the rules: every region names the rig\'s bones and its ends, a label each; the species\' notes', () => {
  const F = RULES.frame;
  assert.deepEqual(ANATOMY_REGIONS, Object.keys(F.regions));
  assert.equal(ANATOMY_REGIONS[0], 'whole');
  const fig = man();
  for (const [k, R] of Object.entries(F.regions)) {
    assert.ok(R.label, k);
    for (const b of R.bones) assert.ok(fig.bones[b], `${k}: ${b}`);
    for (const e of R.ends ?? []) assert.ok(['crown', 'soles', 'hands'].includes(e), `${k}: ${e}`);
  }
  assert.match(RULES.species.noData, /\{label\}/);
  assert.ok(RULES.species.noTarget);
});

test('anatomy framing: frameBox fits the height in the vertical field and the widest way across in the horizontal one', () => {
  const box = { min: [-0.3, 0, -0.2], max: [0.3, 1.8, 0.2] };
  const F = frameBox(box, { fov: 24, aspect: 16 / 9, margin: 1, minDist: 0 });
  assert.deepEqual(F.centre, [0, 0.9, 0]);
  assert.ok(Math.abs(F.dist - (0.9 / Math.tan((12 * Math.PI) / 180) + 0.3)) < 1e-9, `${F.dist}`);
  // (a narrow window: the width decides)
  const N = frameBox(box, { fov: 24, aspect: 0.2, margin: 1, minDist: 0 });
  assert.ok(N.dist > F.dist);
  assert.equal(frameBox({ min: [0, 0, 0], max: [0.01, 0.01, 0.01] }, {}).dist, RULES.frame.minDist);
});

test('anatomy framing: the whole body, head to soles, in view for any height; the head region nearer', () => {
  const cam = new THREE.PerspectiveCamera(24, 16 / 9, 0.05, 50);
  for (const B of [sexBody('male'), sexBody('male', { height: 1.12 }), sexBody('female', { height: 0.9 })]) {
    const fig = man();
    fig.setBody(B);
    fig.group.updateMatrixWorld(true);
    const box = anatomyRegionBox(fig, 'whole');
    const head = fig.bones.head.getWorldPosition(new THREE.Vector3());
    assert.ok(box.max[1] > head.y + 0.1, `the crown above the head joint: ${box.max[1]} > ${head.y}`);
    assert.ok(box.min[1] < 0.02, `the soles on the ground: ${box.min[1]}`);
    const F = anatomyFraming(fig, cam, 'whole');
    assert.equal(F.region, 'whole');
    assert.ok(fits(box, F, cam), 'every corner in view');
    const H = anatomyFraming(fig, cam, 'head');
    assert.ok(H.dist < F.dist * 0.5, `the head nearer: ${H.dist} < ${F.dist}`);
    assert.ok(H.centre.y > F.centre.y + 0.4);
    assert.ok(fits(anatomyRegionBox(fig, 'head'), H, cam));
  }
  // (a taller man: framed further back, by his size)
  const a = man(), b = man();
  b.setBody(sexBody('male', { height: 1.12 }));
  a.group.updateMatrixWorld(true);
  b.group.updateMatrixWorld(true);
  assert.ok(anatomyScale(b) > anatomyScale(a) + 0.05, `${anatomyScale(a)} → ${anatomyScale(b)}`);
  assert.ok(anatomyFraming(b, cam).dist > anatomyFraming(a, cam).dist);
  // (scaled as a whole, moved: the same framing, scaled and moved)
  const c = man();
  c.group.scale.setScalar(2);
  c.group.position.set(3, 0, -1);
  c.group.updateMatrixWorld(true);
  const Fc = anatomyFraming(c, cam), Fa = anatomyFraming(a, cam);
  assert.ok(Math.abs(Fc.dist / Fa.dist - 2) < 0.15, `${Fc.dist} vs ${Fa.dist}`);
  assert.ok(Math.abs(Fc.centre.x - 3) < 0.25, `${Fc.centre.x}`);
  for (const r of ANATOMY_REGIONS) assert.ok(anatomyRegionBox(a, r), r);
});

test('anatomy framing: a creature (no bones of the rig) is framed whole by its meshes\' box', () => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.4), new THREE.MeshStandardMaterial());
  m.position.y = 0.4;
  g.add(m);
  const box = anatomyRegionBox({ group: g }, 'head');
  assert.ok(Math.abs(box.max[1] - 0.8) < 1e-6 && Math.abs(box.min[1]) < 1e-6);
  const F = anatomyFraming({ group: g }, new THREE.PerspectiveCamera(35, 1), 'head');
  assert.equal(F.region, 'whole');
  assert.equal(anatomyRegionBox({ group: new THREE.Group() }), null);
});

test('anatomy view: a creature with no anatomy data: its skin hidden and faded by the x-ray, no meshes of its own, said so', async () => {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  g.add(mesh);
  const L = new AnatomyLayers({ group: g }, null);
  assert.deepEqual(L.meshes, {});
  assert.equal(L.group.parent, null, 'nothing added to it');
  L.update(new THREE.PerspectiveCamera());
  assert.equal(L.rung, null);
  L.set({ xray: 0.5 });
  assert.equal(mat.transparent, true);
  assert.ok(Math.abs(mat.opacity - 0.5) < 1e-6);
  L.set({ skin: false });
  assert.equal(mesh.layers.mask, 0);
  L.dispose();
  assert.equal(mat.transparent, false);
  assert.equal(mat.opacity, 1);
  assert.notEqual(mesh.layers.mask, 0);
  // (the panel: its muscles and skeleton off, its note says there is no data, the parts never read)
  let reads = 0;
  const fig = { group: g, label: 'the wolf' };
  const sss = LIVE.figureLadder?.sss;
  const P = anatomyPanel({ figs: [fig] }, { load: () => (reads++, notFetched()) });
  assert.equal(P.el.querySelector('[data-id="anatomyMuscles"]').disabled, true);
  assert.equal(P.el.querySelector('[data-id="anatomySkeleton"]').disabled, true);
  assert.match(P.el.querySelector('[data-id="anatomyNote"]').textContent, /No anatomy data for the wolf/);
  await P.set({ xray: 0.6 });
  assert.equal(reads, 0, 'no human parts read for a creature');
  assert.ok(Math.abs(mat.opacity - 0.4) < 1e-6);
  assert.equal(P.stats().length, 1);
  P.release();
  assert.equal(mat.opacity, 1);
  assert.equal(LIVE.figureLadder?.sss, sss, 'the SSS given back');
});

test('anatomy view: the panel\'s Frame: a region picked frames it (onFrame); the link\'s &anatomyRegion; a figure no longer listed taken off', async () => {
  const fig = man();
  fig.group.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(24, 1.5);
  const got = [];
  const lab = { figs: [fig] };
  const P = anatomyPanel(lab, { qs: new URLSearchParams('anatomyRegion=legs'), camera: () => cam, onFrame: (F) => got.push(F), load: notFetched });
  assert.equal(P.region(), 'legs');
  const sel = P.el.querySelector('[data-id="anatomyRegion"]');
  sel.value = 'head';
  sel.dispatch('change');
  assert.equal(got.at(-1).region, 'head');
  assert.equal(P.region(), 'head');
  P.el.querySelector('[data-id="anatomyFrame"]').dispatch('click');
  assert.equal(got.length, 2);
  assert.equal(P.frame('whole').region, 'whole');
  // (a creature added with the x-ray on: laid on at once; taken off when it leaves the list)
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
  lab.figs = [{ group: g, label: 'a dog' }];
  await P.set({ xray: 0.5 });
  P.update(cam);
  assert.ok(mat.transparent);
  lab.figs = [];
  P.update(cam);
  assert.equal(P.stats().length, 0);
  assert.equal(mat.transparent, false, 'given back');
  P.release();
});

test('anatomy view: the editors\' group: a toggle; on, the target framed whole (the orbit moved); a creature skin-only; none said so', async () => {
  const fig = man();
  fig.group.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(35, 1.6);
  cam.position.set(4, 1.5, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), minDistance: 1, update() {} };
  let T = { fig };
  const G = anatomyGroup({ target: () => T, camera: () => cam, controls: () => controls, load: notFetched });
  assert.equal(G.on(), false);
  assert.equal(G.panel.el.hidden, true, 'its controls hidden while off');
  const I = G.el.querySelector('[data-id="anatomyOn"]');
  I.checked = true;
  I.dispatch('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(G.on(), true);
  assert.equal(G.panel.el.hidden, false);
  const F = anatomyFraming(fig, cam, 'whole');
  assert.ok(controls.target.distanceTo(F.centre) < 1e-6, 'the orbit on his middle');
  assert.ok(Math.abs(cam.position.distanceTo(F.centre) - F.dist) < 1e-6, 'at the framing\'s distance');
  // (a creature's stand-in: its skin and x-ray only)
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
  T = { group: g, label: 'the horse' };
  await G.panel.set({ xray: 0.5 });
  G.update();
  assert.ok(mat.transparent);
  assert.match(G.el.querySelector('[data-id="anatomyNote"]').textContent, /No anatomy data for the horse/);
  // (nothing it applies to: said so, its controls hidden, its layers taken off)
  T = null;
  G.update();
  assert.equal(G.el.querySelector('[data-id="anatomyNone"]').textContent, RULES.species.noTarget);
  assert.equal(mat.transparent, false);
  await G.toggle(false);
  assert.equal(G.panel.stats().length, 0);
  // (orbitTo with no controls: the camera looks at it)
  const c2 = new THREE.PerspectiveCamera();
  assert.ok(orbitTo(c2, null, { centre: new THREE.Vector3(0, 1, 0), dist: 2 }));
  assert.ok(Math.abs(c2.position.distanceTo(new THREE.Vector3(0, 1, 0)) - 2) < 1e-6);
});

test('anatomy view stage 2: the Rig and the Objects editor show the group; human.html frames by his height', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(read('../src/rig/rigWorkbenchPanel.js'), /o\.anatomyGroup\?\.\(it\)/);
  assert.match(read('../src/rig/stage.js'), /anatomyGroup: \(\) => rigAnat\(\)\.el/);
  assert.match(read('../src/objects/panel.js'), /o\.anatomyGroup\?\.\(D\.entry\)/);
  assert.match(read('../src/objects/stage.js'), /E\?\.design\?\.creature \? objAnat\(\)\.el : null/);
  const H = read('../human.html');
  assert.match(H, /anatomy\.framing\(\)\?\.dist/);
  assert.match(H, /const AF = anatFrame(?: && !CF)? \? anatomy\.framing\(fig, camera\) : null;/);
});
