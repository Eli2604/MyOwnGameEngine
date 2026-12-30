// The Rig opens without its long shader wait (WP-RIGLOAD, FEAT-372): the lead's timing of /?mode=rig on D3D11 had the page
// frozen 148 of 150 s in three's first query of each new program, the worst the figure's ~217 k character program, which
// was compiled twice (skinned for his body, unskinned for what hangs on a bone). Here: the programs the default soldier
// asks for at the Rig's open counted without a GPU (render/programVariants.js) under the rules' ceilings
// (src/files/rules/shaderCompile.json rig), his rigid parts sharing his body's skinned program (operator/rigidSkin.js)
// and drawn where they were, the Rig's scene compiled in the background, the shader check by the rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };
import { programVariants, programKey } from '../src/render/programVariants.js';
import { RigidSkinnedMesh, rigidSkin, RIGID_WEIGHT } from '../src/operator/rigidSkin.js';
import { shaderChecksOn, applyShaderChecks } from '../src/render/shaderChecks.js';
import { installAsyncCompile } from '../src/render/asyncCompile.js';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorBody, OperatorFigure } = await import('../src/operator/rig.js');

/** The default soldier as the Rig shows him at its open: his body, then the kit he shows (askKit). */
async function rigSoldier(rigidSkin) {
  const A = await loadOperatorBody({ lod: 'game', sync: true, distant: false, kit: [] });
  const fig = new OperatorFigure(A, { rigidSkin });
  await fig.askKit();
  fig.group.updateMatrixWorld(true);
  return fig;
}

test("the default soldier at the Rig's open: his programs under the rules' ceilings, his own physical program once, his kit's once", async () => {
  const fig = await rigSoldier(RULES.rig.rigidSkin);
  const V = programVariants(fig.group);
  const list = [...V].map(([k, e]) => `${k} (${e.objects.length})`).join('\n');
  const phys = [...V.values()].filter((e) => e.physical);
  assert.ok(phys.length <= RULES.rig.maxFigurePhysical, `his physical programs: ${phys.length} > ${RULES.rig.maxFigurePhysical}\n${list}`);
  assert.ok(V.size <= RULES.rig.maxFigurePrograms, `his programs: ${V.size} > ${RULES.rig.maxFigurePrograms}\n${list}`);
  // (his body's the skinned one; WP-SHADERCOST: his rifle, magazine, carbine, helmet and pack in his kit's own small program
  // (operator/shader.js makeOperatorKitMaterial), skinned as rigid parts, not in his body's)
  const op = [...V].find(([k]) => k.includes('operator-v'));
  assert.ok(op && op[0].includes('|skin|'), 'his program skinned');
  const kit = [...V].find(([k]) => k.includes('operator-kit-'));
  assert.ok(kit && kit[0].includes('|skin|'), 'his kit\'s program skinned (rigid parts)');
  for (const n of ['rifle', 'mag', 'secondary']) assert.ok(kit[1].objects.includes(n) && !op[1].objects.includes(n), `${n} drawn with his kit's program`);
});

test('without the rigid skin: his body\'s program once (skinned), his kit\'s once (unskinned); his whole program never twice', async () => {
  const fig = await rigSoldier(false);
  const V = [...programVariants(fig.group)];
  const phys = V.filter(([, e]) => e.physical);
  assert.equal(phys.length, 2);
  // (WP-SHADERCOST: until then the second was his whole program unskinned, for what hangs on a bone)
  assert.equal(phys.filter(([k]) => k.includes('operator-v')).length, 1, 'his own program once');
  assert.ok(phys.some(([k]) => k.includes('operator-kit-') && !k.includes('|skin|')), 'his kit\'s unskinned');
});

test('a rigid skinned part: every vertex where it is in its own frame, wherever it hangs; its bounds and ray casts its geometry\'s', () => {
  const geo = new THREE.BoxGeometry(0.2, 0.1, 0.6);
  const m = new RigidSkinnedMesh(geo, new THREE.MeshStandardMaterial());
  assert.ok(m.isSkinnedMesh && m.isRigidSkin);
  const n = geo.attributes.position.count;
  assert.equal(geo.attributes.skinIndex.count, n);
  assert.deepEqual([...geo.attributes.skinWeight.array.slice(0, 4)], RIGID_WEIGHT);
  const bone = new THREE.Group();
  bone.position.set(1, 2, 3);
  bone.rotation.set(0.4, -1.1, 0.7);
  bone.add(m);
  m.position.set(0.1, -0.2, 0.05);
  m.quaternion.setFromEuler(new THREE.Euler(0.3, 0.2, -0.5));
  bone.updateMatrixWorld(true);
  m.skeleton.update();
  const v = new THREE.Vector3(), p = new THREE.Vector3();
  for (const i of [0, 3, 7, n - 1]) {
    p.fromBufferAttribute(geo.attributes.position, i);
    v.copy(p);
    THREE.SkinnedMesh.prototype.applyBoneTransform.call(m, i, v);
    assert.ok(v.distanceTo(p) < 1e-5, `vertex ${i} moved by its skin: ${v.toArray()} vs ${p.toArray()}`);
  }
  // (thrown: under another parent, the same)
  const pivot = new THREE.Group();
  pivot.position.set(-4, 0.5, 2);
  pivot.attach(m);
  pivot.updateMatrixWorld(true);
  m.skeleton.update();
  p.fromBufferAttribute(geo.attributes.position, 5);
  v.copy(p);
  THREE.SkinnedMesh.prototype.applyBoneTransform.call(m, 5, v);
  assert.ok(v.distanceTo(p) < 1e-5);
  // (its bounds its geometry's, in its own frame: a Box3 round it where the mesh is)
  const box = new THREE.Box3().setFromObject(m);
  const c = box.getCenter(new THREE.Vector3()), w = m.getWorldPosition(new THREE.Vector3());
  assert.ok(c.distanceTo(w) < 1e-5, 'its box round where it is');
  // (a ray cast hits it as a plain mesh)
  const ray = new THREE.Raycaster(w.clone().add(new THREE.Vector3(0, 5, 0)), new THREE.Vector3(0, -1, 0));
  assert.ok(ray.intersectObject(m).length > 0, 'hit by a ray');
  // (its geometry filled in place with another count, its attributes gone: made again before it is drawn)
  const g2 = new THREE.SphereGeometry(0.1, 6, 4);
  geo.deleteAttribute('skinIndex');
  m.geometry = g2;
  assert.equal(g2.attributes.skinIndex.count, g2.attributes.position.count);
  g2.deleteAttribute('skinWeight');
  m.onBeforeRender();
  assert.equal(g2.attributes.skinWeight.count, g2.attributes.position.count);
  assert.equal(rigidSkin(g2), g2);
  // (a copy its own: not the original's skeleton)
  const cl = m.clone();
  assert.ok(cl.isRigidSkin && cl.skeleton !== m.skeleton && cl.skeleton.bones[0] === cl);
});

test("his vertex stage: a rigid skinned part is not cut by his clothes' cover (its negative weight read as not skinned)", () => {
  const src = readFileSync(new URL('../src/operator/shader.js', import.meta.url), 'utf8');
  assert.match(src, /#ifdef USE_SKINNING\\nvSk=skinWeight\.y<-\.5\?0\.:1\.;/);
  assert.ok(RIGID_WEIGHT[1] < -0.5);
});

test("the Rig's scene compiled in the background; the bench shot waits for it", () => {
  const src = readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(src, /editorStage\(\)\.compileAsync\?\.\(scene\)/);
  assert.match(src, /rigidSkin: SHADER_RULES\.rig\.rigidSkin/);
  const bench = readFileSync(new URL('../src/ui/lookBench.js', import.meta.url), 'utf8');
  assert.match(bench, /st\.compileIdle\(500\)/);
});

test("the shadow pass of a scene not held back (a thumbnail on the shared stage) is drawn as three does", () => {
  const drawn = [];
  const props = new Map();
  const R = {
    extensions: { has: () => true },
    getContext: () => ({}),
    target: null,
    getRenderTarget: () => R.target,
    setRenderTarget(t) {
      R.target = t;
    },
    properties: { get: (m) => props.get(m) ?? props.set(m, {}).get(m) },
    renderBufferDirect(cam, scene, geo, mat) {
      drawn.push([scene, mat]);
    },
    compile() {},
    render(scene) {
      // (three: the shadow pass (no scene) first, then the scene)
      for (const o of scene.children) R.renderBufferDirect(null, null, o.geometry, o.material, o, null);
      for (const o of scene.children) R.renderBufferDirect(null, scene, o.geometry, o.material, o, null);
    },
  };
  const rigScene = new THREE.Scene(), thumb = new THREE.Scene();
  const ac = installAsyncCompile(R, { gate: (s) => s === rigScene, now: () => 0 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  rigScene.add(a);
  const shadows = () => drawn.filter(([s]) => s === null).length;
  R.render(rigScene);
  drawn.length = 0;
  R.render(rigScene);
  assert.equal(shadows(), 0, "the Rig's caster held back till its depth program is in");
  const b = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  thumb.add(b);
  R.render(thumb);
  assert.equal(shadows(), 1, "the thumbnail's caster drawn (its program compiled as three does)");
  ac.uninstall();
  assert.equal(typeof R.render, 'function');
});

test('the shader error check by the rules: on under the dev server and in node, off in a built page, ?shaderChecks= for a visit', () => {
  assert.equal(shaderChecksOn({ mode: 'dev', dev: true, search: '' }), true);
  assert.equal(shaderChecksOn({ mode: 'dev', dev: false, search: '' }), false);
  assert.equal(shaderChecksOn({ mode: 'dev', dev: false, search: '?mode=rig&shaderChecks=1' }), true);
  assert.equal(shaderChecksOn({ mode: 'dev', dev: true, search: '?shaderChecks=0' }), false);
  assert.equal(shaderChecksOn({ mode: 'off', dev: true, search: '' }), false);
  assert.equal(shaderChecksOn({ mode: 'on', dev: false, search: '' }), true);
  assert.equal(RULES.checkShaderErrors.mode, 'dev');
  const r = { debug: { checkShaderErrors: true } };
  assert.equal(applyShaderChecks(r, { dev: false, search: '' }), false);
  assert.equal(r.debug.checkShaderErrors, false);
  // (node, the tests: no import.meta.env, so on)
  assert.equal(shaderChecksOn({ search: '' }), true);
});

test('programKey: the physical lobes only when on, skinned apart from plain', () => {
  const g = new THREE.BoxGeometry();
  const p = new THREE.MeshPhysicalMaterial({ sheen: 0, clearcoat: 0 });
  const k0 = programKey(new THREE.Mesh(g, p), p);
  p.sheen = 1;
  assert.notEqual(programKey(new THREE.Mesh(g, p), p), k0);
  assert.notEqual(programKey(new THREE.SkinnedMesh(g, p), p), programKey(new THREE.Mesh(g, p), p));
});
